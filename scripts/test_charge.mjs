// The charging relay (relay/charge.mjs) against a made-up E-Control (scripts/fake_econtrol.mjs) on this computer: the
// parser in the forms the API may use, the grid read cell by cell within the hourly budget (a cut-off cell split),
// the answers for a view and for EVSE ids (a station-level id takes its points "*1", "*2"), only for our two pages,
// limits per address, the health without data, the key never printed (not even when an error page repeats it), the
// key refused (a pause), the state file across a restart, and --probe.
//   DENO_DIR=/tmp/deno deno run --allow-net=127.0.0.1 --allow-read --allow-write --allow-env scripts/test_charge.mjs
import { createChargeRelay, stationsOf, probe } from "../relay/charge.mjs";
import { startFake, fakeStations, FAKE_KEY } from "./fake_econtrol.mjs";
import { makeMatcher, stationOf, setup } from "../site/charging.mjs";
import { coverage } from "./charge_coverage.mjs";

let ok = true;
const check = (what, cond, info = "") => { if (!cond) { ok = false; console.log("FAIL", what, info); } else console.log("ok", what); };

/* the parser */
{
  const a = stationsOf([{ location: { latitude: 48.2, longitude: 16.3 }, points: [{ evseId: "AT*X*E1", status: "AVAILABLE", capacityKw: 22, connectorType: [{ key: "IEC_62196_T2", consumerName: "TYPE_2_AC" }], priceCentKwh: 49.99, priceCentMin: null, freeOfCharge: false }] }]);
  check("parser: station with points", JSON.stringify(a) === JSON.stringify([{ pos: [16.3, 48.2], meta: { id: null, name: null, op: null, addr: null }, points: [{ evse: "AT*X*E1", pos: [16.3, 48.2], rec: { p: [["type2", 22, "AVAILABLE"]], ct: 49.99, free: false } }] }]), JSON.stringify(a));
  const b = stationsOf({ content: [{ lat: "48.1", lng: "16.2", chargePoints: [{ evseId: "AT*X*E2", status: { value: "OUTOFORDER" }, powerKw: "150", connectorType: ["COMBO2_CCS_DC", "CHADEMO_DC"] }] }] });
  check("parser: wrapped, strings, status object, two plugs", JSON.stringify(b[0].points[0].rec) === JSON.stringify({ p: [["ccs+chademo", 150, "OUTOFORDER"]] }) && b[0].pos[0] === 16.2, JSON.stringify(b));
  const c = stationsOf([{ evseId: "AT*X*E3", location: { type: "Point", coordinates: [16.4, 48.3] }, status: "CHARGING" }, { nothing: 1 }, null]);
  check("parser: a flat list of points, GeoJSON, junk skipped", c.length === 1 && c[0].pos[1] === 48.3 && c[0].points[0].rec.p[0][2] === "CHARGING");
  check("parser: status kept exactly, unknown values too", stationsOf([{ points: [{ evseId: "A*B*E1", status: "Something_New" }] }])[0].points[0].rec.p[0][2] === "Something_New");
}

const stations = await fakeStations();
check("fake: Vienna's chargers with EVSE ids", stations.length > 400, stations.length);
let now = 1765100000000;
const clock = () => now;
const fake = startFake({ stations, clock });
const api = `http://127.0.0.1:${fake.port}`;
const dir = await Deno.makeTempDir({ prefix: "charge-test-" });
const logs = [];
const realErr = console.error, realLog = console.log;
console.error = (...a) => logs.push(a.join(" "));
const mk = () => createChargeRelay({ api, key: FAKE_KEY, origins: "https://maps.nenaj.at,https://world.nenaj.at", area: "16.18,48.11,16.58,48.33", cell: "0.1,0.15", perHour: 2400, clock, tick: 0, stateDir: dir });
let relay = mk();
await relay.loaded;
const settle = async () => { for (let i = 0; i < 50 && relay._busy?.(); i++) await new Promise((r) => setTimeout(r, 10)); await new Promise((r) => setTimeout(r, 30)); };
// one step: time on by the least gap, one tick, the request answered
async function step(ms = 1500) { now += ms; relay.tick(); await new Promise((r) => setTimeout(r, 25)); for (let i = 0; i < 40 && fake.state.inflight; i++) await new Promise((r) => setTimeout(r, 10)); await settle(); }
const get = async (q, origin = "https://maps.nenaj.at", ip = "1.2.3.4") => {
  const r = await relay.handle(new Request("http://x/charge" + q, { headers: origin ? { Origin: origin } : {} }), { remoteAddr: { hostname: ip } });
  return { r, j: await r.json().catch(() => null) };
};

/* nothing asked yet: a view gets an empty answer that says a reading is coming */
{
  const { r, j } = await get("?bbox=16.30,48.17,16.33,48.19");
  check("first view: 200, CORS for maps.nenaj.at, max-age 5 while a reading is coming", r.status === 200 && r.headers.get("Access-Control-Allow-Origin") === "https://maps.nenaj.at" && r.headers.get("Cache-Control") === "public, max-age=5");
  check("first view: no data yet, wait", j.t === null && j.wait === 1 && Object.keys(j.s).length === 0, JSON.stringify(j));
}
/* the grid: the cell looked at first, within the hour's budget, cut-off cells split */
const before = fake.state.requests;
for (let i = 0; i < 40; i++) await step();
check("reads went out, one per tick at most", fake.state.requests - before > 0 && fake.state.requests - before <= 40, fake.state.requests - before);
check("cells cut off at 50 stations were split", [...relay._leaves.keys()].some((id) => id.includes("/")), [...relay._leaves.keys()].join(" "));
check("points known", relay._points.size > 300, relay._points.size);
{
  const { r, j } = await get("?bbox=16.30,48.17,16.33,48.19");
  const ids = Object.keys(j.s);
  check("view: the points in it", ids.length > 5 && j.t > 0, ids.length);
  check("view read: max-age 30, no wait", r.headers.get("Cache-Control") === "public, max-age=30" && !j.wait, JSON.stringify([r.headers.get("Cache-Control"), j.wait]));
  // (points with UNKNOWN pass as given: the map counts them apart, not as occupied)
  check("view: UNKNOWN statuses kept as given", Object.values(relay._points).length === 0 && [...relay._points.values()].some((q) => q.rec.p[0][2] === "UNKNOWN"));
  check("view: the form {p: [[plug, kw, status]]}", ids.every((id) => Array.isArray(j.s[id].p) && typeof j.s[id].p[0][0] === "string" && j.s[id].p[0][2]));
  check("view: a point outside is not in it", !ids.includes("AT*VIE*E5250"));
}
{
  const { j } = await get("?evse=" + encodeURIComponent("AT*VNA*E1120570008") + "&at=16.3156,48.1767");
  const ids = Object.keys(j.s);
  check("evse: Hohenbergstraße 58's points, both free (the fake keeps them free)", ids.length >= 1 && ids.every((id) => id.startsWith("AT*VNA*E1120570008") && j.s[id].p[0][2] === "AVAILABLE"), JSON.stringify(j));
  check("evse: price unchanged", ids.every((id) => j.s[id].ct === undefined || [49, 52.5, 69.9].includes(j.s[id].ct)));
}
/* the matching by position: near=1 names E-Control's stations with where they are; the map matches them to its own */
{
  for (let i = 0; i < 800 && [...relay._leaves.values()].some((c) => !c.at); i++) await step();
  check("near: every cell read", ![...relay._leaves.values()].some((c) => !c.at));
  let ipn = 0;
  const ip = () => "3.3.3." + (++ipn % 250);
  // (an older map's questions get exactly the answers they got before: no "st")
  const plain = await get("?bbox=16.30,48.17,16.33,48.19", "https://maps.nenaj.at", ip());
  const withSt = await get("?bbox=16.30,48.17,16.33,48.19&near=1", "https://maps.nenaj.at", ip());
  check("near: without near=1 the view's answer is as before (no st)", plain.r.status === 200 && !("st" in plain.j));
  check("near: with near=1 the same points and their stations", JSON.stringify(Object.keys(plain.j.s).sort()) === JSON.stringify(Object.keys(withSt.j.s).sort())
    && Array.isArray(withSt.j.st) && withSt.j.st.length > 3 && withSt.j.st.every((g) => g.length === 6 && Number.isFinite(g[0]) && Array.isArray(g[5]) && g[5].every((id) => id in withSt.j.s)), JSON.stringify(withSt.j.st?.[0]));
  check("near: the station's name, operator and address as the fake gave them", withSt.j.st.some((g) => g[2] && g[3] && /, \d{4} /.test(g[4])), JSON.stringify(withSt.j.st.slice(0, 2)));
  check("near: at= alone without near=1 is 400, as before", (await get("?at=16.3,48.2", "https://maps.nenaj.at", ip())).r.status === 400);
  const evOld = await get("?evse=" + encodeURIComponent("AT*VNA*E1120570008") + "&at=16.3156,48.1767", "https://maps.nenaj.at", ip());
  check("near: an id question without near=1 as before (no st, only its points)", !("st" in evOld.j) && Object.keys(evOld.j.s).every((id) => id.startsWith("AT*VNA*E1120570008")));

  const rows = JSON.parse(await Deno.readTextFile(new URL("../site/data/at/laden.json", import.meta.url))).s;
  const list = rows.map(stationOf), m = makeMatcher(list), byOsm = new Map(list.map((st) => [st.osm, st]));
  // a station of ours without an EVSE id, asked by where it is: the made-up E-Control station 5 to 35 m off comes back
  const target = stations.find((f) => f.id.startsWith("fake-p")), ours = byOsm.get(target.truth);
  const a = await get(`?at=${ours.pos[0]},${ours.pos[1]}&near=1`, "https://maps.nenaj.at", ip());
  const g = a.j.st?.find((x) => x[5].includes(target.ids[0]));
  check("near: at= alone with near=1, the points within 60 m and their station", a.r.status === 200 && !!g && target.ids.every((id) => id in a.j.s), JSON.stringify(a.j).slice(0, 300));
  check("near: that station matched to ours by position", g && m.match(g).st === ours, JSON.stringify(g));
  // all of Vienna in views of 0.2 by 0.11 degrees: every E-Control station once
  const groups = new Map();
  for (const [w, s] of [[16.18, 48.11], [16.38, 48.11], [16.18, 48.22], [16.38, 48.22]]) {
    const r = await get(`?bbox=${w},${s},${(w + 0.2).toFixed(2)},${(s + 0.11).toFixed(2)}&near=1`, "https://maps.nenaj.at", ip());
    for (const x of r.j.st || []) groups.set([...x[5]].sort().join(","), x);
  }
  const fakeOf = new Map(stations.flatMap((f) => f.ids.map((id) => [id, f])));
  const owners = new Map();   // EVSE id -> stations of ours it went to
  const give = (id, st) => (owners.get(id) || owners.set(id, new Set()).get(id)).add(st);
  let posOk = 0, posExact = 0, posAll = 0, onlyOk = 0, onlyAll = 0, otherOk = 0, otherAll = 0, twoOk = 0, twoAll = 0;
  for (const x of groups.values()) {
    for (const id of x[5]) { const o = m.owner(id); if (o) give(id, o); }
    const r = m.match(x), f = fakeOf.get(x[5][0]);
    for (const id of r.ids) if (r.st) give(id, r.st);
    if (!f) continue;
    // (right: the station it stands for, or one of ours that is nearer still: the nearest wins, by design)
    const right = () => { const t = byOsm.get(f.truth), at = [x[0], x[1]], dd = (st) => Math.hypot((st.pos[0] - at[0]) * 74200, (st.pos[1] - at[1]) * 110540); return r.st === t || (r.st && dd(r.st) <= dd(t) + 0.5); };
    if (f.id.startsWith("fake-p")) { posAll++; posOk += right(); posExact += r.st?.osm === f.truth; }
    if (f.id.startsWith("fake-q")) { twoAll++; twoOk += right(); }
    if (f.id.startsWith("fake-o")) { onlyAll++; onlyOk += !r.st; }
    // (another operator's station 12 m beside a charger that has its own ids: never given to that charger)
    if (f.id.startsWith("fake-t")) { otherAll++; const beside = list.find((st) => st.evse.length && Math.hypot((st.pos[0] - f.lon) * 74000, (st.pos[1] - f.lat) * 110540) < 13); otherOk += !beside || r.st !== beside; }
  }
  check("match: stations 5 to 35 m off, operator spelled otherwise: each to its station or a nearer one of ours", posAll > 100 && posOk === posAll, `${posOk} of ${posAll}`);
  check("match: two E-Control stations where OSM has one: both to it (or a nearer one)", twoAll > 5 && twoOk === twoAll, `${twoOk} of ${twoAll}`);
  check("match: stations OSM does not have stay apart", onlyAll >= 30 && onlyOk === onlyAll, `${onlyOk} of ${onlyAll}`);
  check("match: another operator's station beside a charger with its own ids is not given to it", otherAll > 5 && otherOk === otherAll, `${otherOk} of ${otherAll}`);
  check("match: no E-Control point goes to two stations of ours", [...owners.values()].every((s) => s.size === 1), [...owners].filter(([, s]) => s.size > 1).slice(0, 3).map(([id]) => id).join(" "));
  check("match: the points of a station with its own ids are its own (by id), not matched again", [...groups.values()].filter((x) => x[5].every((id) => m.owner(id))).every((x) => m.match(x).st === null && m.match(x).how === "id"));
  realLog(`  (matching on the fake: ${posExact}/${posAll} by position to the very station it was made from (the rest to a nearer one), ${twoOk}/${twoAll} split stations, ${onlyOk}/${onlyAll} E-Control only, ${otherOk}/${otherAll} other operator)`);

  // the map's own questions (site/charging.mjs liveFor) against this relay, and against one that does not know near=1
  // (deployed in the other order): a station without ids gets its status by position, or "nothing reported"
  let old = false;
  const page = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen() {} }, (req) => {
    const u = new URL(req.url);
    if (old) u.searchParams.delete("near");
    return relay.handle(new Request("http://x" + u.pathname + u.search, { headers: { Origin: "https://maps.nenaj.at" } }), { remoteAddr: { hostname: ip() } });
  });
  setup({ live: `http://127.0.0.1:${page.addr.port}`, data: new URL("../site/data/at/laden.json", import.meta.url).href });
  // (liveFor works on the module's own station objects: ours found among them by the OSM id)
  const mod = await import("../site/charging.mjs");
  const got = await mod.liveFor([await mod._station(target.truth)]);
  const s = got && [...got.values()][0];
  check("map: a station without an EVSE id gets its points by position", !!s && !s.none && s.pts.length >= target.ids.length, JSON.stringify(s)?.slice(0, 200));
  old = true;
  const st2 = await mod._station(stations.find((f) => f.id.startsWith("fake-p") && f !== target).truth);
  const got2 = await mod.liveFor([st2]);
  check("map with a relay before near=1: no error, 'nothing reported' for a station without ids", !!got2 && [...got2.values()][0]?.none === true, JSON.stringify(got2 && [...got2.values()][0]));
  const withId = await mod._station(list.find((st) => st.evse.includes("AT*VNA*E1120570008")).osm);
  const got3 = await mod.liveFor([withId]);
  check("map with a relay before near=1: a station with ids still by id", !!got3 && [...got3.values()][0]?.pts?.length >= 1);
  old = false;
  // (the same E-Control station seen in part under another key, e.g. cut by a view's edge, beside another station of
  // ours: a point already given to one station stays there)
  {
    const A = await mod._station(target.truth), B = await mod._station(list.find((st) => !st.evse.length && !st.flag && Math.hypot((st.pos[0] - A.pos[0]) * 74200, (st.pos[1] - A.pos[1]) * 110540) > 500).osm);
    mod._assign([[A.pos[0], A.pos[1], "Teil", "", "", ["AT*PRT*E1*1", "AT*PRT*E1*2"]]]);
    mod._assign([[B.pos[0], B.pos[1], "Teil", "", "", ["AT*PRT*E1*2", "AT*PRT*E1*3"]]]);
    check("match: a point seen again in a partial group stays with its first station", A.ex.has("AT*PRT*E1*2") && !B.ex?.has("AT*PRT*E1*2") && B.ex?.has("AT*PRT*E1*3"));
  }
  await page.shutdown();

  // the coverage count (scripts/charge_coverage.mjs) on this relay's state file
  await relay.save();
  const state = JSON.parse(await Deno.readTextFile(dir + "/state.json"));
  check("state file: the points' stations with name, operator, address", state.stations?.length > 100 && state.points.every((p) => typeof p[4] === "string") && state.stations.some((x) => x[3] && x[4] && x[5]));
  const cov = coverage(rows, state);
  check("coverage: more stations of ours with a status by position than by id only", cov.wien.after > cov.wien.before && cov.wien.before > 300, JSON.stringify(cov.wien));
  // (a state file of the relay deployed before near=1: points without their station, no station fields)
  const oldCov = coverage(rows, { ...state, points: state.points.map((p) => p.slice(0, 4)), stations: undefined });
  check("coverage: a state file of the older relay works too (by position, without names)", oldCov.wien.before === cov.wien.before && oldCov.wien.after > oldCov.wien.before, JSON.stringify(oldCov.wien));
  realLog(`  (coverage on the fake, Vienna: by id ${cov.wien.before} of ${cov.wien.stations}, with position ${cov.wien.after}; E-Control only ${cov.wien.ecOnly})`);
}

/* only our pages, sizes, limits */
check("no Origin: 403", (await get("?bbox=16.30,48.17,16.33,48.19", "")).r.status === 403);
check("another site: 403, no CORS", await get("?bbox=16.30,48.17,16.33,48.19", "https://example.com").then(({ r }) => r.status === 403 && !r.headers.get("Access-Control-Allow-Origin")));
check("world.nenaj.at allowed", (await get("?bbox=16.30,48.17,16.33,48.19", "https://world.nenaj.at")).r.headers.get("Access-Control-Allow-Origin") === "https://world.nenaj.at");
check("a view over 0.2 degrees: 400", (await get("?bbox=16.1,48.1,16.5,48.2", "https://maps.nenaj.at", "5.5.5.5")).r.status === 400);
// (an id's beginning is not an id: it would name a whole operator's or the whole country's points at once)
for (const short of ["AT", "AT*VNA", "AT*VNA*", "AT**E1120570008"])
  check(`a part of an id (${short}): 400`, (await get("?evse=" + encodeURIComponent(short), "https://maps.nenaj.at", "5.5.5.7")).r.status === 400);
check("31 ids: 400", (await get("?evse=" + Array.from({ length: 31 }, (_, i) => "AT*A*E" + i).join(","), "https://maps.nenaj.at", "5.5.5.6")).r.status === 400);
{
  let last = 0;
  for (let i = 0; i < 8; i++) last = (await get("?bbox=16.30,48.17,16.31,48.18", "https://maps.nenaj.at", "9.9.9.9")).r.status;
  check("more than 6 a second from one address: 429", last === 429);
}
{
  const r = await relay.handle(new Request("http://x/health"), { remoteAddr: { hostname: "7.7.7.7" } });
  const t = await r.text();
  check("health: counts, no ids, no data, no key", r.status === 200 && !t.includes("AT*") && !t.includes(FAKE_KEY) && JSON.parse(t).key === true && JSON.parse(t).points > 0, t);
}
/* the budget: never more than perHour an hour */
{
  const r2 = createChargeRelay({ api, key: FAKE_KEY, origins: "https://maps.nenaj.at", area: "16.18,48.11,16.58,48.33", perHour: 5, clock, tick: 0, quiet: true });
  const n0 = fake.state.requests;
  for (let i = 0; i < 30; i++) { now += 1000; r2.tick(); await new Promise((r) => setTimeout(r, 15)); }
  check("budget: 5 an hour, paced: one in half a minute", fake.state.requests - n0 === 1, fake.state.requests - n0);
  for (let i = 0; i < 118; i++) { now += 30000; r2.tick(); await new Promise((r) => setTimeout(r, 15)); }
  check("budget: 5 an hour, at most 5 in the hour", fake.state.requests - n0 === 5, fake.state.requests - n0);
  r2.close();
}
/* the key: an error page that repeats it is never printed; refused: a pause */
{
  fake.state.mode = "500";
  for (const c of relay._leaves.values()) c.at = 0;
  for (let i = 0; i < 3; i++) await step(70000);
  check("errors logged", logs.some((l) => l.includes("500")), logs.slice(-3).join(" | "));
  check("the key in no log line", !logs.some((l) => l.includes(FAKE_KEY)));
  fake.state.mode = "401";
  for (const c of relay._leaves.values()) c.retry = 0;
  await step(70000);
  const n0 = fake.state.requests;
  for (let i = 0; i < 5; i++) await step(60000);
  check("refused: no request for a quarter of an hour", fake.state.requests === n0, fake.state.requests - n0);
  fake.state.mode = "ok";
  // (after the pause it reads again)
  now += 16 * 60e3;
  const n1 = fake.state.requests;
  for (let i = 0; i < 10; i++) await step();
  check("after the pause: reads again", fake.state.requests > n1);
}
/* the state file: a restart keeps the points */
{
  await relay.save();
  const n = relay._points.size;
  relay.close();
  relay = mk();
  await relay.loaded;
  check("restart: points back from the state file", relay._points.size > 0 && relay._points.size <= n, relay._points.size + " of " + n);
  check("restart: split cells back", [...relay._leaves.keys()].some((id) => id.includes("/")));
  const st = await Deno.readTextFile(dir + "/state.json");
  check("state file: no key in it", !st.includes(FAKE_KEY));
}
/* --probe: the structure, never the key */
{
  const out = [];
  console.log = (...a) => out.push(a.join(" "));
  fake.state.mode = "500";
  await probe(["/search?latitude=48.2&longitude=16.37"], { key: FAKE_KEY, api });
  fake.state.mode = "ok";
  const okCode = await probe(["/search?latitude=48.2&longitude=16.37"], { key: FAKE_KEY, api });
  // (a short key that E-Control refuses, and whose 401 page repeats it: the verdict and their text, never the key)
  const short = "Ab3x9Qz";
  const refused = startFake({ stations, key: short });
  refused.state.mode = "500";
  const refusedOut = out.length;
  const badCode = await probe(["/search?latitude=48.2&longitude=16.37"], { key: short, api: `http://127.0.0.1:${refused.port}`, referer: "https://example.org/" });
  await refused.close();
  console.log = realLog;
  const text = out.join("\n"), bad = out.slice(refusedOut).join("\n");
  check("probe: structure, counts, two records", text.includes("structure:") && /parsed: 50 stations/.test(text) && /farthest \d+ m/.test(text) && text.includes("two records as given:") && text.includes("evseId"), text.slice(0, 400));
  check("probe: accepted said plainly, exit 0", text.includes("KEY ACCEPTED") && text.includes("ACCEPTED by E-Control") && okCode === 0);
  check("probe: refused said plainly with E-Control's text, exit 3", bad.includes("KEY REFUSED: E-Control answered 401") && bad.includes("Registrierung") && bad.includes("REFUSED by E-Control") && badCode === 3, bad);
  check("probe: a 7-character key: its length and form, never the key", bad.includes("key: 7 characters, not in the form of a UUID") && !bad.includes(short), bad);
  check("probe: the key never printed (an error page repeating it is not shown)", !text.includes(FAKE_KEY));
  check("probe: without a key it says so", await probe([], { key: "" }) === 1);
}
relay.close();
await fake.close();
console.error = realErr;
await Deno.remove(dir, { recursive: true });
console.log(ok ? "all ok" : "SOME FAILED");
if (!ok) Deno.exit(1);
