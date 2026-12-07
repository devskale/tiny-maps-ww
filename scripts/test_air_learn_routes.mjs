// The routes learnt from adsb.lol's history (relay/air-learn.mjs) and how the relay uses them. Made-up archives in
// adsb.lol's form (a tar of gzipped readsb traces, split in parts), no network.
//   deno run -A scripts/test_air_learn_routes.mjs
// (Measured against real days: scripts/air_route_eval.mjs with EVAL_LEARNT and EVAL_TRUTH, see docs/aircraft.md.)
import { gzipSync } from "node:zlib";
import { readTar, flightsOf, run, aggregate, plausible } from "../relay/air-learn.mjs";
import { createRelay, dist, bearing, travel, WORLD, GUESS } from "../relay/air.mjs";

let fails = 0;
const ok = (cond, what) => { console.log((cond ? "ok   " : "FAIL ") + what); if (!cond) fails++; };
const AP = new Map(WORLD.map((a) => [a.icao, a]));
const enc = new TextEncoder();

// a tar entry (ustar), or a GNU long name before it
function entry(name, data, type = "0") {
  const h = new Uint8Array(512), oct = (v, n) => enc.encode(v.toString(8).padStart(n - 1, "0") + "\0");
  h.set(enc.encode(name).subarray(0, 100), 0); h.set(oct(0o644, 8), 100); h.set(oct(0, 8), 108); h.set(oct(0, 8), 116);
  h.set(oct(data.length, 12), 124); h.set(oct(0, 12), 136); h[156] = type.charCodeAt(0); h.set(enc.encode("ustar\0"), 257); h.set(enc.encode("00"), 263);
  h.fill(32, 148, 156); let sum = 0; for (const b of h) sum += b; h.set(enc.encode(sum.toString(8).padStart(6, "0") + "\0 "), 148);
  const out = new Uint8Array(512 + Math.ceil(data.length / 512) * 512);
  out.set(h, 0); out.set(data, 512);
  return out;
}
const longEntry = (name, data) => { const n = enc.encode(name + "\0"); return [entry("././@LongLink", n, "L"), entry(name.slice(0, 99), data)]; };
const tarOf = (entries) => { const all = entries.flat(), n = all.reduce((s, x) => s + x.length, 1024), out = new Uint8Array(n); let p = 0; for (const x of all) { out.set(x, p); p += x.length; } return out; };

// a readsb trace: on the ground at A, the flight to B (a place a minute), on the ground at B; t in s after the day's start
function flight(A, B, t0, cs, { airAtStart = false, endInAir = false } = {}) {
  const P = [], len = dist(A.lat, A.lon, B.lat, B.lon), dur = len / 220, brg = bearing(A.lat, A.lon, B.lat, B.lon);
  if (!airAtStart) for (let i = 0; i < 5; i++) P.push([t0 - 300 + i * 60, A.lat, A.lon, "ground", 10, brg, 0, 0, i ? null : { flight: cs.padEnd(8) }]);
  for (let s = airAtStart ? 0.3 : 0; s <= (endInAir ? 0.5 : 1); s += 60 / dur) {
    const q = travel(A.lat, A.lon, brg, s * len), alt = Math.round(Math.min(36000, 30000 * Math.min(s, 1 - s) * 10 + 500));
    P.push([t0 + (s - (airAtStart ? 0.3 : 0)) * dur, q.lat, q.lon, alt, 440, brg, 0, 0, P.length % 10 ? null : { flight: cs.padEnd(8) }]);
  }
  if (!endInAir) for (let i = 0; i < 5; i++) P.push([t0 + dur + 60 + i * 60, B.lat, B.lon, "ground", 10, brg, 0, 0, null]);
  return P;
}
const trace = (icao, pts) => gzipSync(enc.encode(JSON.stringify({ icao, timestamp: 0, trace: pts })));
const traceDay = (icao, day, pts) => gzipSync(enc.encode(JSON.stringify({ icao, timestamp: Date.parse(day + "T00:00:00Z") / 1000, trace: pts })));

// 1. the tar reader: parts split anywhere, long names, files skipped
{
  const tar = tarOf([entry("./heatmap/16.bin.ttf", new Uint8Array(3000).fill(7)), longEntry("./traces/02/trace_full_347302.json" + "x".repeat(80), enc.encode("long")),
    entry("./traces/02/trace_full_347255.json", enc.encode("short")), entry("./acas/acas.csv.gz", new Uint8Array(10))]);
  async function* chunks() { for (let i = 0; i < tar.length; i += 777) yield tar.subarray(i, i + 777); }
  const seen = [];
  const n = await readTar(chunks(), (name) => name.includes("trace_full_"), (name, b) => { seen.push(name.split("/").pop() + "=" + new TextDecoder().decode(b)); });
  ok(n === 2 && seen[0].endsWith("=long") && seen[0].length > 100 && seen[1] === "trace_full_347255.json=short", `tar: ${n} files, ${seen.map((x) => x.slice(0, 30) + "..." + x.slice(-6)).join(", ")}`);
  let threw = false;
  async function* cut() { yield tar.subarray(0, 1500); }
  try { await readTar(cut(), () => true, () => {}); } catch { threw = true; }
  ok(threw, "tar cut short: an error, not a quiet half");
  // (cut exactly between two entries, as when the second part is not there yet: an error too)
  threw = false;
  const cut2 = tar.subarray(0, 512 + 3072);
  async function* between() { yield cut2; }
  try { await readTar(between(), () => true, () => {}); } catch (e) { threw = /incomplete/.test(e.message); }
  ok(threw, "tar cut between two entries: incomplete, not a day with half the traces");
}

// 2. a trace's flights: the callsign during each, both ends, the one in the air at the end
{
  const LPPR = AP.get("LPPR"), LOWL = AP.get("LOWL"), EDDK = AP.get("EDDK");
  const pts = [...flight(LPPR, LOWL, 25000, "BCS238P"), ...flight(LOWL, EDDK, 70000, "BCS238P", { endInAir: true })];
  const f = flightsOf({ icao: "341446", timestamp: Date.parse("2026-11-30T00:00:00Z") / 1000, trace: pts });
  ok(f.legs.length === 1 && f.legs[0][1] === "BCS238P" && f.legs[0][2] === "LPPR" && f.legs[0][3] === "LOWL", `flights: ${JSON.stringify(f.legs.map((l) => l.slice(1, 4)))}`);
  ok(f.open?.[2] === "LOWL" && f.open[1] === "BCS238P", `in the air at the end: from ${f.open?.[2]}`);
  const g = flightsOf({ icao: "3c0000", timestamp: 0, trace: flight(LPPR, LOWL, 2000, "DEABC") });
  ok(g.legs.length === 0 && !g.open, "no airline callsign: nothing");
  // (a time for the way that no aircraft flies: a gap in the trace taken for one flight)
  ok(plausible("LPPR", "LOWL", 0, 3 * 3600) && !plausible("LPPR", "LOWL", 0, 30 * 60) && !plausible("LPPR", "LOWL", 0, 15 * 3600), "Porto to Linz in 3 h yes, in 30 min or 15 h no");
}

// 3. a run: two days, the second only on staging, a flight over midnight finished from the day before; the table;
// then a broken download: the status says so, the table stays
const dir = await Deno.makeTempDir({ prefix: "air-learn-" });
{
  const LPPR = AP.get("LPPR"), LOWL = AP.get("LOWL"), EIDW = AP.get("EIDW"), LEPA = AP.get("LEPA");
  const filler = Array.from({ length: 1000 }, (_, i) => entry(`./traces/${i % 100}/trace_full_aa${String(i).padStart(4, "0")}.json`, trace("aa" + i, [[0, 50, 10, 30000, 400, 90, 0]])));
  const d1 = tarOf([entry("./heatmap/12.bin.ttf", new Uint8Array(5000)), ...filler,
    entry("./traces/46/trace_full_341446.json", traceDay("341446", "2026-11-30", flight(LPPR, LOWL, 25000, "BCS238P"))),
    entry("./traces/00/trace_full_4ca000.json", traceDay("4ca000", "2026-11-30", flight(EIDW, LEPA, 84000, "RYR1AB", { endInAir: true })))]);
  const d2 = tarOf([...filler, entry("./traces/00/trace_full_4ca000.json", traceDay("4ca000", "2026-12-01", flight(EIDW, LEPA, 0, "RYR1AB", { airAtStart: true })))]);
  const parts = new Map();
  const split = (url, tar) => { const k = Math.floor(tar.length / 2) + 13; parts.set(url + ".aa", tar.subarray(0, k)); parts.set(url + ".ab", tar.subarray(k)); };
  split("https://github.com/adsblol/globe_history_2026/releases/download/v2026.11.30-planes-readsb-prod-0/v2026.11.30-planes-readsb-prod-0.tar", d1);
  split("https://github.com/adsblol/globe_history_2026/releases/download/v2026.12.01-planes-readsb-staging-0/v2026.12.01-planes-readsb-staging-0.tar", d2);
  const asked = [];
  const fetchPart = async (url) => { asked.push(url.split("/").pop()); const b = parts.get(url); return b ? new Response(b) : new Response("nope", { status: 404 }); };
  const now = Date.parse("2026-12-02T06:15:00Z");
  const s = await run(dir, { back: 2, now, fetchPart, log: () => {} });
  ok(s.ok && s.days.join() === "2026-11-30,2026-12-01" && s.callsigns === 2, `run: ${JSON.stringify(s)}`);
  ok(asked.includes("v2026.12.01-planes-readsb-staging-0.tar.aa"), "prod missing: staging read");
  const tab = JSON.parse(await Deno.readTextFile(`${dir}/learnt-routes.json`));
  const b = tab.cs.BCS238P?.[0], r = tab.cs.RYR1AB?.[0];
  ok(b?.[0] === "LPPR" && b[1] === "LOWL" && b[2] === 1 && b[4] === 1 << 1, `table: BCS238P ${JSON.stringify(b)} (Monday bit)`);
  ok(r?.[0] === "EIDW" && r[1] === "LEPA", `over midnight, finished from the day before: RYR1AB ${JSON.stringify(r)}`);
  // (the next run: nothing missing, nothing fetched)
  asked.length = 0;
  await run(dir, { back: 2, now, fetchPart, log: () => {} });
  ok(asked.length === 0, "days already there: nothing fetched");
  // (a broken download the day after: a stream that fails halfway)
  const before = await Deno.readTextFile(`${dir}/learnt-routes.json`);
  const broken = async () => new Response(new ReadableStream({ start(c) { c.enqueue(d1.subarray(0, 40000)); c.error(new Error("reset")); } }));
  const s2 = await run(dir, { back: 1, now: now + 86400000, fetchPart: broken, log: () => {} });
  const st = JSON.parse(await Deno.readTextFile(`${dir}/learnt-status.json`));
  ok(!s2.ok && st.ok === false && /2026-12-02/.test(st.error) && st.callsigns === 2, `broken download: status ${JSON.stringify(st.error)}, table kept (${st.callsigns} callsigns)`);
  ok(JSON.parse(await Deno.readTextFile(`${dir}/learnt-routes.json`)).days.join() === JSON.parse(before).days.join(), "the table's days unchanged");
  let names = []; for await (const f of Deno.readDir(`${dir}/learnt`)) names.push(f.name);
  ok(!names.some((n) => n.includes("2026-12-02")) && !names.some((n) => n.endsWith(".tmp")), `no half day file: ${names.sort().join(", ")}`);
  // (no archive yet for the day: an error in the status, nothing else)
  const s3 = await run(dir, { back: 1, now: now + 86400000, fetchPart: async () => new Response("", { status: 404 }), log: () => {} });
  ok(!s3.ok && /no archive/.test(s3.error), `not published yet: ${s3.error}`);
  // (days older than 21 before the newest go)
  await Deno.writeTextFile(`${dir}/learnt/2026-11-01.json`, JSON.stringify({ legs: [["x", "OLD1", "LOWW", "LEPA", 1, 2]], open: [] }));
  const ag = await aggregate(dir);
  ok(!ag.days.includes("2026-11-01"), `older than 21 days dropped: ${ag.days.join(", ")}`);
}

// 4. the relay: a learnt route before standing data, today's weekday first, where it fits, not from another start;
// /flight says so; /health tells the table and the last run; the learnt leg in the guess
{
  const LPPR = AP.get("LPPR"), LOWL = AP.get("LOWL"), EDDP = AP.get("EDDP"), LOWW = AP.get("LOWW"), LEPA = AP.get("LEPA"), LEBL = AP.get("LEBL");
  const MON = Date.parse("2026-12-07T08:40:00Z") / 1000, FRI = Date.parse("2026-12-04T08:40:00Z") / 1000;
  const table = { days: ["2026-11-30", "2026-12-06"], built: MON - 20000, cs: {
    BCS238P: [["LPPR", "LOWL", 2, MON - 7 * 86400, 1 << 1]],
    TST100: [["LOWW", "LEPA", 1, MON - 3 * 86400, 1 << 5], ["LOWW", "LEBL", 1, MON - 7 * 86400, 1 << 1]],
    TST200: [["EDDM", "LEPA", 3, MON - 86400, 127]],
  } };
  let now = MON * 1000;
  // (standing data: BCS238P listed as Porto to Leipzig; the airports' files from the world list)
  const sdSource = async (p) => {
    if (p === "routes/schema-01/B/BCS-all.csv") return "Callsign,Code,Number,AirlineCode,AirportCodes\nBCS238P,BCS,238P,BCS,LPPR-EDDP\n";
    const m = /^airports\/schema-01\/.\/(..)\.csv$/.exec(p);
    if (m) return "Code,Name,ICAO,IATA,Location,CountryISO2,Latitude,Longitude,AltitudeFeet\n" + WORLD.filter((x) => x.icao.startsWith(m[1])).map((x) => [x.icao, x.name.replaceAll(",", " "), x.icao, x.iata, x.city.replaceAll(",", " "), "", x.lat, x.lon, x.ft].join(",")).join("\n") + "\n";
    return null;
  };
  const mk = (learntRoutes) => createRelay({ manual: true, clock: () => now, origins: "", log: () => {}, grid: "off", sdSource, learntRoutes, metar: "off" });
  const row = (hex, cs, q, alt, vr, trk) => ({ hex, flight: cs, lat: q.lat, lon: q.lon, alt_baro: alt, gs: 440, track: trk, baro_rate: vr, t: "B738", category: "A3", seen_pos: 0 });
  // (BCS238P an hour out of Porto, well north of the great circle to Linz, heading north-east as on 2026-12-07)
  const pos = { lat: 44.5, lon: -4.2 }, trk = 36;
  let relay = mk(table);
  relay._merge([row("347302", "BCS238P", pos, 36000, 0, trk)], MON, "test", null);
  let rt = await relay._route(relay._store.get("347302"), 2);
  ok(rt?.from?.icao === "LPPR" && rt?.to?.icao === "LOWL" && rt.src === "learnt", `BCS238P: ${rt?.from?.icao}-${rt?.to?.icao} (${rt?.src}), standing data says LPPR-EDDP`);
  const ask = async (path) => (await relay.handle(new Request("http://x" + path), { remoteAddr: { hostname: "t" } })).json();
  const j = await ask("/flight?hex=347302");
  ok(j.route?.to?.icao === "LOWL" && j.routeSrc === "learnt" && j.routeSeen === false, `/flight: to ${j.route?.to?.icao}, routeSrc ${j.routeSrc}`);
  now += 1000;
  const h = await ask("/health");
  ok(h.learntRoutes?.callsigns === 3 && h.learntRoutes.to === "2026-12-06", `/health: ${JSON.stringify(h.learntRoutes)}`);
  relay.close();
  // (no table: standing data's route as before)
  relay = mk(undefined);
  relay._merge([row("347302", "BCS238P", pos, 36000, 0, trk)], MON, "test", null);
  rt = await relay._route(relay._store.get("347302"), 2);
  ok(rt?.to?.icao === "EDDP" && !rt.src, `without the table: standing data's ${rt?.from?.icao}-${rt?.to?.icao}`);
  relay.close();
  // (both of TST100's legs fit just out of Vienna towards Spain: Monday's on a Monday, Friday's on a Friday)
  const q = travel(LOWW.lat, LOWW.lon, bearing(LOWW.lat, LOWW.lon, LEBL.lat, LEBL.lon), 300000), tk = bearing(q.lat, q.lon, LEBL.lat, LEBL.lon);
  relay = mk(table);
  relay._merge([row("4b1a10", "TST100", q, 36000, 0, tk)], MON, "test", null);
  rt = await relay._route(relay._store.get("4b1a10"), 2);
  ok(rt?.to?.icao === "LEBL", `Monday: TST100 to ${rt?.to?.icao} (Monday's leg, though Friday's is newer)`);
  relay.close();
  now = FRI * 1000;
  relay = mk(table);
  relay._merge([row("4b1a10", "TST100", q, 36000, 0, tk)], FRI, "test", null);
  rt = await relay._route(relay._store.get("4b1a10"), 2);
  ok(rt?.to?.icao === "LEPA", `Friday: TST100 to ${rt?.to?.icao}`);
  // (seen taking off in Vienna: TST200's learnt Munich to Palma is not this flight)
  relay._deps.set("4b1a11", { icao: "LOWW", t: FRI - 1200, how: "D", cs: "TST200", air: true });
  relay._merge([row("4b1a11", "TST200", q, 36000, 0, bearing(q.lat, q.lon, LEPA.lat, LEPA.lon))], FRI, "test", null);
  rt = await relay._route(relay._store.get("4b1a11"), 2);
  ok(rt === null, `started in Vienna: no learnt Munich-Palma (${rt?.from?.icao}-${rt?.to?.icao})`);
  relay.close();
  // (the guess: the start known (as from a trace), the learnt leg weighs in when its position did not fit it as a route)
  now = MON * 1000;
  const far = travel(LPPR.lat, LPPR.lon, 57, 900000), A = { hex: "347303", cs: "BCS238P", lat: far.lat, lon: far.lon, alt: 36000, gs: 440, trk: bearing(far.lat, far.lon, LOWL.lat, LOWL.lon), vr: 0, cls: "N", pt: MON, trail: [] };
  relay = mk(table);
  const gW = await relay._guess({ ...A }, { fromIcao: "LPPR", wait: true });
  relay.close();
  relay = mk({ cs: {} });
  const g0 = await relay._guess({ ...A }, { fromIcao: "LPPR", wait: true });
  relay.close();
  ok(gW.best?.icao === "LOWL" && gW.p >= GUESS.show && (g0.best?.icao !== "LOWL" || g0.p < gW.p), `guess with the learnt leg: ${gW.best?.icao} p ${gW.p} (without: ${g0.best?.icao ?? "none"} p ${g0.p})`);
}

// 5. the table read from the state directory at start, as on the server
{
  const LPPR = AP.get("LPPR");
  let now = Date.parse("2026-12-07T08:40:00Z");
  const relay = createRelay({ manual: true, clock: () => now, origins: "", log: () => {}, grid: "off", noRoutes: true, stateDir: dir, metar: "off" });
  await relay._stateReady;
  const L = relay._learntOf("BCS238P");
  ok(L.length === 1 && L[0].from === "LPPR" && L[0].same === 1, `read from ${dir.split("/").pop()}: ${JSON.stringify(L)}`);
  relay.close();
}
await Deno.remove(dir, { recursive: true });
console.log(fails ? `${fails} FAILED` : "all ok");
if (fails) Deno.exit(1);
