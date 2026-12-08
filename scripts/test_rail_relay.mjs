// The train relay (relay/rail.mjs) without the network: a GTFS-Realtime TripUpdate and VehiclePosition made here, a
// Digitraffic answer, read through a made-up fetch; checks the parser (a train 30 s early), the numbers asked for,
// the positions in view, that nothing is read while nobody looks, and the answer's form; the delay at the stop still
// ahead by the update's times, Entur's train numbers from the trip's id; Oslo's whole feed once for every map; London's
// stops once each for every map within TfL's minute, the key on the server only, and the page asking the relay first.
//   DENO_DIR=/tmp/deno deno run -A scripts/test_rail_relay.mjs   (--allow-env alone: all but the key file)
import { createRailRelay, FEEDS, gtfsRt, tflKey } from "../relay/rail.mjs";
import { feedFor as rtFeedFor } from "../site/rt.mjs";

const vint = (n) => { const out = []; let v = BigInt.asUintN(64, BigInt(n)); do { let b = Number(v & 0x7fn); v >>= 7n; if (v) b |= 0x80; out.push(b); } while (v); return out; };
const key = (f, w) => vint(f * 8 + w);
const lenf = (f, bytes) => [...key(f, 2), ...vint(bytes.length), ...bytes];
const strf = (f, s) => lenf(f, [...new TextEncoder().encode(s)]);
const varf = (f, n) => [...key(f, 0), ...vint(n)];
const fl = (f, x) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, x, true); return [...key(f, 5), ...b]; };
const tripUpdate = (id, delays) => lenf(2, [...strf(1, "e" + id), ...lenf(3, [...lenf(1, strf(1, id)), ...delays.flatMap(([stop, d]) => lenf(2, [...lenf(2, varf(1, d)), ...strf(4, stop)])), ...varf(4, 1765000000)])]);
const position = (id, label, x, y) => lenf(2, [...strf(1, "v" + id), ...lenf(4, [...lenf(1, strf(1, id)), ...lenf(2, [...fl(1, y), ...fl(2, x)]), ...varf(5, 1765000001), ...lenf(8, strf(2, label))])]);
const timed = (id, stops) => lenf(2, [...strf(1, "e" + id), ...lenf(3, [...lenf(1, strf(1, id)), ...stops.flatMap(([stop, d, t]) => lenf(2, [...lenf(3, [...varf(1, d), ...varf(2, t)]), ...strf(4, stop)]))])]);
const posTrip = (trip, vid, x, y) => lenf(2, [...strf(1, "v" + vid), ...lenf(4, [...lenf(1, strf(1, trip)), ...lenf(2, [...fl(1, y), ...fl(2, x)]), ...lenf(8, strf(1, vid))])]);
const feed = (ents) => new Uint8Array([...lenf(1, strf(1, "2.0")), ...ents.flat()]);

let ok = true;
const check = (what, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { ok = false; console.log("FAIL", what, g, "want", w); } else console.log("ok", what); };

const tu = gtfsRt(feed([tripUpdate("OCESN6201F1234", [["StopA", 420], ["StopB", 480]]), tripUpdate("OCESN8402X", [["StopC", -30]])]));
check("trip update: trip, stops, delays", tu.map((e) => [e.trip.id, e.stops]), [["OCESN6201F1234", [["StopA", 420], ["StopB", 480]]], ["OCESN8402X", [["StopC", -30]]]]);
const vp = gtfsRt(feed([position("4041", "04041", -3.70, 40.41)]));
check("vehicle position", vp.map((e) => [e.label, +e.x.toFixed(2), +e.y.toFixed(2), e.ts]), [["04041", -3.7, 40.41, 1765000001]]);

// (SNCF names every stop, those passed too: the delay is the one at the first stop still ahead)
const sncf = FEEDS.fr.parse([gtfsRt(feed([timed("OCESN9242F1187", [["A", 0, 1765000000], ["B", 900, 1765003000], ["C", 600, 1765006000]])]))], 1765004000);
check("delay at the stop ahead by time", sncf.map((t) => [t.n, t.d]), [["9242", 600]]);
const done = FEEDS.fr.parse([gtfsRt(feed([timed("OCESN9242F1187", [["A", 0, 1765000000], ["B", 900, 1765003000]])]))], 1765009000);
check("past the last stop its delay", done.map((t) => t.d), [900]);
// (Entur: the number from the trip's id, also where the vehicle id names the unit)
const no = FEEDS.no.parse([gtfsRt(feed([posTrip("FLT:ServiceJourney:1-2614-3742-20261207", "78-08", 11.1, 60.2), posTrip("GOA:ServiceJourney:707-LOD_73724-R", "73-02", 6.0, 58.9), posTrip("VYG:ServiceJourney:2234_905608-R", "2234-2026-12-07", 10.3, 59.7)]))]);
check("Entur numbers from the trip's id", no.map((t) => t.n), ["3742", "707", "2234"]);

let now = 1765000000000, asked = [];
const answers = {
  "https://rata.digitraffic.fi/api/v1/train-locations/latest": () => new Response(JSON.stringify([{ trainNumber: 45, timestamp: "2025-12-06T10:00:00Z", location: { type: "Point", coordinates: [24.94, 60.17] } }, { trainNumber: 9, timestamp: "2025-12-06T10:00:00Z", location: { coordinates: [25.5, 65.0] } }])),
  "https://proxy.transport.data.gouv.fr/resource/sncf-gtfs-rt-trip-updates": () => new Response(feed([tripUpdate("OCESN06201F1234", [["StopA", 420]])])),
};
const relay = createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi,fr", clock: () => now, tick: 5, quiet: true,
  fetch: async (url, init) => { asked.push([url, init.headers["Digitraffic-User"] || ""]); return (answers[url] || (() => new Response("", { status: 404 })))(); } });
const get = async (q) => (await relay.handle(new Request("http://x/?" + q, { headers: { Origin: "https://maps.nenaj.at" } }), {})).json();
await new Promise((r) => setTimeout(r, 30));
check("nobody looking: no request", asked.length, 0);
let a = await get("b=24,60,25.5,60.5&n=fr:6201.9999,fi:45");
check("first answer is empty while the feeds are read", a.t.length, 0);
await new Promise((r) => setTimeout(r, 60));
check("the feeds asked for are read once each, Digitraffic told who asks", asked.map(([u, h]) => [u.split("/")[2], h]).sort(), [["proxy.transport.data.gouv.fr", ""], ["rata.digitraffic.fi", "tiny-maps-relay"]]);
a = await get("b=24,60,25.5,60.5&n=fr:6201.9999,fi:45");
check("asked by number only, numbers without leading zeros", a.t.map((x) => x.slice(0, 5)).sort(), [["fi", "45", null, 24.94, 60.17], ["fr", "6201", 420, null, null]]);
check("sources named", Object.keys(a.src).sort(), ["fi", "fr"]);
const n0 = asked.length;
now += 5000; await new Promise((r) => setTimeout(r, 30));
check("not read again before its interval", asked.length, n0);
now += 200000; await new Promise((r) => setTimeout(r, 30));
check("nobody looking for 90 s: not read", asked.length, n0);
relay.close();

// a whole feed handed on (Oslo, /raw/no-rut): one request to Entur for every map together, its client name sent,
// read again only after its interval and only while maps ask
{
  const rawAsked = [];
  const oslo = feed([tripUpdate("RUT:ServiceJourney:1", [["NSR:Quay:1", 60]])]);
  const raw = createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi", clock: () => now, tick: 5, quiet: true,
    fetch: async (url, init) => { rawAsked.push([url, init.headers["ET-Client-Name"] || ""]); return new Response(oslo); } });
  const ask = (ip) => raw.handle(new Request("http://x/raw/no-rut", { headers: { Origin: "https://maps.nenaj.at", "Accept-Encoding": "gzip" } }), { remoteAddr: { hostname: ip } });
  const many = await Promise.all(Array.from({ length: 20 }, (_, i) => ask("10.9.0." + i)));
  const r0 = many[0], body = new Uint8Array(await new Response(r0.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  check("twenty maps at once: one request to Entur, with its client name", rawAsked.map(([u, h]) => [u.split("?")[0], h]), [["https://api.entur.io/realtime/v1/gtfs-rt/trip-updates", "tiny_maps-relay"]]);
  check("each gets the feed as Entur gave it (gzipped)", [r0.status, r0.headers.get("Content-Encoding"), r0.headers.get("Access-Control-Allow-Origin"), body.length === oslo.length && body.every((b, i) => b === oslo[i])], [200, "gzip", "https://maps.nenaj.at", true]);
  for (const r of many.slice(1)) await r.body?.cancel();
  now += 20000; await new Promise((r) => setTimeout(r, 30));
  check("not read again within 30 s", rawAsked.length, 1);
  now += 15000; await new Promise((r) => setTimeout(r, 30));
  check("read again after 30 s while maps ask", rawAsked.length, 2);
  now += 120000; await new Promise((r) => setTimeout(r, 30));
  const k = rawAsked.length;
  now += 60000; await new Promise((r) => setTimeout(r, 30));
  check("nobody asking for 90 s: not read", rawAsked.length, k);
  const unknown = await raw.handle(new Request("http://x/raw/elsewhere"), { remoteAddr: { hostname: "10.9.1.1" } });
  check("an unknown feed: 404", unknown.status, 404);
  raw.close();
}
// Zagreb (/raw/hr-zet): ZET's reading (trip updates and positions together) once for every map, no header of ours
// beyond the relay's name, read again only after its interval
{
  const rawAsked = [];
  const zet = feed([tripUpdate("0_20_13901_141_10113", [["1877_24", -30]]), posTrip("0_20_13901_141_10113", "242", 15.9501, 45.8209)]);
  const raw = createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi", clock: () => now, tick: 5, quiet: true,
    fetch: async (url, init) => { rawAsked.push([url, Object.keys(init.headers).sort()]); return new Response(zet); } });
  const ask = (ip) => raw.handle(new Request("http://x/raw/hr-zet", { headers: { Origin: "https://maps.nenaj.at" } }), { remoteAddr: { hostname: ip } });
  const many = await Promise.all(Array.from({ length: 10 }, (_, i) => ask("10.9.2." + i)));
  const body = new Uint8Array(await many[0].arrayBuffer());
  check("Zagreb: ten maps at once, one request to ZET, only the relay's name sent", rawAsked, [["https://www.zet.hr/gtfs-rt-protobuf", ["User-Agent"]]]);
  check("Zagreb: each gets ZET's reading as it came", [many[0].status, body.length === zet.length && body.every((b, i) => b === zet[i])], [200, true]);
  for (const r of many.slice(1)) await r.body?.cancel();
  now += 20000; await new Promise((r) => setTimeout(r, 30));
  check("Zagreb: not read again within 30 s", rawAsked.length, 1);
  now += 200000; await new Promise((r) => setTimeout(r, 30));
  const k = rawAsked.length;
  now += 60000; await new Promise((r) => setTimeout(r, 30));
  check("Zagreb: nobody asking for 90 s, not read", rawAsked.length, k);
  raw.close();
}
// the page's side for Zagreb (site/rt.mjs "gtfsrt"): the reading only from the relay, never from ZET; a trip with a
// position drawn there, one with only a delay by its delay; the relay unreachable or without Zagreb: no reading (the
// timetable's vehicles), ZET not asked
{
  const T = { patterns: [{ o: [0, 60, 120] }, { o: [0, 60, 120] }, { o: [0, 60, 120] }] };
  const idx = { sid: ["1_1", "1_2", "1_3"], pre: "0_2", p: [{ s: [0, 1, 2], t: [36000], i: ["0_100_1_10001"] }, { s: [0, 1, 2], t: [37000, 0], i: ["0_100_1_10002", "1_100_1_10002"] }, { s: [0, 1, 2], t: [38000], i: ["0_100_1_10003"] }] };
  const F = (relayUrl) => ({ tz: "Europe/Zagreb", rt: { kind: "gtfsrt", relay: "/raw/hr-zet", relayUrl, every: 30 } });
  const dayStart = 1765065600, stamp = dayStart + 36100;
  const zet = new Uint8Array([...lenf(1, [...strf(1, "2.0"), ...varf(3, stamp)]),
    ...posTrip("0_20_100_1_10001", "242", 15.95, 45.82),
    ...tripUpdate("0_21_100_1_10002", [["1_2", 120], ["1_3", 150]]),
    ...posTrip("0_20_100_1_10003", "243", 15.96, 45.81), ...tripUpdate("0_20_100_1_10003", [["1_2", 60]])]);
  const asked = [{ key: 1, pi: 0, k: 0, start: 36000, dayStart, line: "1" }, { key: 2, pi: 1, k: 0, start: 37000, dayStart, line: "1" }, { key: 3, pi: 2, k: 0, start: 38000, dayStart, line: "1" }];
  const own = globalThis.fetch, OrigWorker = globalThis.Worker;
  globalThis.Worker = undefined;   // (decoded on the page's own thread here)
  const run = async (relay, answer) => {
    const got = [];
    globalThis.fetch = async (url) => { got.push(String(url)); return answer(); };
    try { const fd = rtFeedFor(F(relay), T, idx), out = await fd(asked, {}); return { got, out, none: !!fd.none }; } finally { globalThis.fetch = own; }
  };
  const live = await run("https://rail.example/raw/hr-zet", () => new Response(zet));
  check("Zagreb page: one question to the relay, ZET not asked", live.got, ["https://rail.example/raw/hr-zet"]);
  check("Zagreb page: the first trip where its tram is, the second (another service's id) 120 s late at its next stop, the third both (its delay for a point off its course)",
    live.out.map((x) => (x.at ? [x.key, +x.at[0].toFixed(2), +x.at[1].toFixed(2), x.ts, x.ki ?? null, x.sec ?? null] : [x.key, x.ki, x.sec])), [[1, 15.95, 45.82, stamp, null, null], [2, 1, 120], [3, 15.96, 45.81, stamp, 1, 60]]);
  const down = await run("https://rail.example/raw/hr-zet", () => Promise.reject(new TypeError("unreachable")));
  check("Zagreb page: the relay unreachable, nothing else asked, no reading (not yet the timetable for good)", [down.got.length, down.out, down.none], [1, null, false]);
  const old = await run("https://rail.example/raw/hr-zet", () => new Response("not here", { status: 404 }));
  check("Zagreb page: a relay without Zagreb (404), ZET not asked, the timetable's vehicles at once", [old.got.length, old.out, old.none], [1, null, true]);
  const none = await run(undefined, () => new Response(zet));
  check("Zagreb page: no relay, nothing asked, no reading, the timetable's vehicles at once", [none.got.length, none.out, none.none], [0, null, true]);
  globalThis.Worker = OrigWorker;
}
// Entur refusing: the maps get "no reading" (503), and asking again does not ask Entur more often than the backoff
{
  const rawAsked = [];
  const raw = createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi", clock: () => now, tick: 100000, quiet: true,
    fetch: async (url) => { rawAsked.push(url); return new Response("slow down", { status: 429 }); } });
  const ask = (ip) => raw.handle(new Request("http://x/raw/no-rut", { headers: { Origin: "https://maps.nenaj.at" } }), { remoteAddr: { hostname: ip } });
  const first = await ask("10.8.0.1");
  check("Entur refusing: 503, no reading", first.status, 503);
  for (let i = 0; i < 6; i++) { now += 10000; await (await ask("10.8.0." + (i + 2))).body?.cancel(); }
  // (failed once: the next try after 60 s, not every 30 s)
  check("asked by maps every 10 s for a minute: Entur asked twice, after the backoff", rawAsked.length, 2);
  raw.close();
}
// London through the relay (/tfl): TfL's arrivals per stop, one reading a stop for every map together, within TfL's
// minute, the key (if any) on the server only
{
  const tflAsked = [], logs = [];
  const arrivals = (stop) => [{ naptanId: stop, lineName: "24", vehicleId: "LTZ1001", expectedArrival: new Date(now + 120000).toISOString(), timeToLive: "x" },
    { naptanId: stop, lineName: "88", vehicleId: "LJ09ABC", expectedArrival: new Date(now + 300000).toISOString() }];
  const idOf = (url) => decodeURIComponent(url.split("/StopPoint/")[1].split("/")[0]);
  const mk = (o = {}) => createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi", clock: () => now, tick: 100000, quiet: true, log: (...a) => logs.push(a.join(" ")), tflKey: "",
    fetch: async (url) => { tflAsked.push(url); return new Response(JSON.stringify(arrivals(idOf(url)))); }, ...o });
  const stopsN = (n, from = 0) => Array.from({ length: n }, (_, i) => "4900" + (10000 + from + i) + "S");
  const ask = (r, ids, ip) => r.handle(new Request("http://x/tfl?s=" + ids.join(","), { headers: { Origin: "https://maps.nenaj.at" } }), { remoteAddr: { hostname: ip } });
  const tfl = mk(), eight = stopsN(8);
  const many = await Promise.all(Array.from({ length: 20 }, (_, i) => ask(tfl, eight, "10.7.0." + i)));
  check("London: twenty maps asking the same 8 stops, 8 requests to TfL, one a stop, no key in them", [tflAsked.length, new Set(tflAsked).size, tflAsked.some((u) => u.includes("app_key"))], [8, 8, false]);
  const a0 = await many[0].json();
  check("each map gets every stop's buses, [line, vehicle, arrival]", [many[0].status, many[0].headers.get("Access-Control-Allow-Origin"), Object.keys(a0.s).length, a0.s[eight[0]][1]],
    [200, "https://maps.nenaj.at", 8, [["24", "LTZ1001", now / 1000 + 120], ["88", "LJ09ABC", now / 1000 + 300]]]);
  for (const r of many.slice(1)) await r.body?.cancel();
  now += 20000;
  await (await ask(tfl, eight, "10.7.1.1")).body?.cancel();
  check("asked again within 30 s: no request to TfL", tflAsked.length, 8);
  now += 11000;
  await (await ask(tfl, eight, "10.7.1.2")).body?.cancel();
  check("after 30 s, asked by a map: each stop read again once", tflAsked.length, 16);
  now += 200000; await new Promise((r) => setTimeout(r, 20));
  check("nobody asking: nothing read", tflAsked.length, 16);
  // (made-up stop ids and too many at once)
  const bad = await ask(tfl, ["../x", "abc"], "10.7.1.3");
  check("no stop id: 400", bad.status, 400);
  await bad.body?.cancel();
  tfl.close();
}
// TfL's minute: maps asking many different stops at once never make the relay ask TfL more than 40 times a minute;
// one address alone not more than 24
{
  const tflAsked = [];
  const tfl = createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi", clock: () => now, tick: 100000, quiet: true, tflKey: "",
    fetch: async (url) => { tflAsked.push(now); return new Response("[]"); } });
  const ask = (ids, ip) => tfl.handle(new Request("http://x/tfl?s=" + ids.join(",")), { remoteAddr: { hostname: ip } });
  const ids = (n, from) => Array.from({ length: n }, (_, i) => "4901" + (10000 + from + i) + "N");
  for (let m = 0; m < 10; m++) await (await ask(ids(12, m * 12), "10.6.0." + m)).body?.cancel();
  check("London: 120 stops asked by ten maps in one minute, 40 requests to TfL", tflAsked.length, 40);
  now += 61000;
  for (let m = 0; m < 3; m++) await (await ask(ids(12, 200 + m * 12), "10.6.1." + m)).body?.cancel();
  check("the next minute: more", tflAsked.length, 76);
  now = Math.ceil((now + 61000) / 60000) * 60000 + 1000;
  const n0 = tflAsked.length;
  for (let m = 0; m < 5; m++) { now += 1000; await (await ask(ids(12, 400 + m * 12), "10.6.2.1")).body?.cancel(); }
  check("one address asking 60 made-up stops in a minute: 24 requests", tflAsked.length - n0, 24);
  tfl.close();
}
// TfL refusing (429, Retry-After 120): nobody asks it for two minutes; maps get the last reading while it is under
// three minutes old, then "no reading" (503), which the map keeps to (it does not go to TfL itself)
{
  const tflAsked = [];
  let refuse = false;
  const tfl = createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi", clock: () => now, tick: 100000, quiet: true, tflKey: "",
    fetch: async (url) => { tflAsked.push(url); return refuse ? new Response("Too many", { status: 429, headers: { "Retry-After": "120" } }) : new Response(JSON.stringify([{ naptanId: "490020000S", lineName: "9", vehicleId: "V1", expectedArrival: new Date(now + 60000).toISOString() }])); } });
  const ask = (ip) => tfl.handle(new Request("http://x/tfl?s=490020000S,490020001S"), { remoteAddr: { hostname: ip } });
  await (await ask("10.5.0.1")).body?.cancel();
  refuse = true; now += 31000;
  const r1 = await ask("10.5.0.2");
  const n1 = tflAsked.length;
  check("London: TfL refusing, the last reading handed out", [r1.status, Object.keys((await r1.json()).s)], [200, ["490020000S", "490020001S"]]);
  for (let i = 0; i < 10; i++) { now += 10000; await (await ask("10.5.1." + i)).body?.cancel(); }
  check("for its two minutes TfL not asked again", tflAsked.length, n1);
  now += 120000;
  const r2 = await ask("10.5.2.1");
  check("after three minutes without a reading: 503", r2.status, 503);
  await r2.body?.cancel();
  tfl.close();
}
// the key: in TfL's address only, never in a log line or the health answer; 400 a minute with it; from TFL_APP_KEY
{
  const urls = [], logs = [], KEY = "0123456789abcdef0123456789abcdef";
  const tfl = createRailRelay({ origins: "https://maps.nenaj.at", sources: "fi", clock: () => now, tick: 100000, quiet: true, tflKey: KEY, log: (...a) => logs.push(a.join(" ")),
    fetch: async (url) => { urls.push(url); throw new TypeError("error sending request for url (" + url + ")"); } });
  await (await tfl.handle(new Request("http://x/tfl?s=490030000S"), { remoteAddr: { hostname: "10.4.0.1" } })).body?.cancel();
  const health = await (await tfl.handle(new Request("http://x/health"), { remoteAddr: { hostname: "10.4.0.2" } })).text();
  check("London with a key: sent to TfL as app_key", urls.map((u) => u.split("?")[1]), ["app_key=" + KEY]);
  check("the key in no log line and not in /health", [logs.length > 0, logs.some((l) => l.includes(KEY)), health.includes(KEY)], [true, false, false]);
  check("with a key 400 requests a minute", JSON.parse(health).london.perMin, 400);
  tfl.close();
  Deno.env.set("TFL_APP_KEY", "fromenv123");
  check("the key from TFL_APP_KEY", await tflKey(), "fromenv123");
  Deno.env.delete("TFL_APP_KEY");
  // (as on the VPS: tfl.key among systemd's credentials; needs --allow-read and --allow-write, else skipped)
  if ((await Deno.permissions.query({ name: "write" })).state === "granted" && (await Deno.permissions.query({ name: "read" })).state === "granted") {
    const dir = await Deno.makeTempDir();
    await Deno.writeTextFile(dir + "/tfl.key", "fromcredential456\n");
    Deno.env.set("CREDENTIALS_DIRECTORY", dir);
    check("the key from tfl.key under CREDENTIALS_DIRECTORY", await tflKey(), "fromcredential456");
    Deno.env.delete("CREDENTIALS_DIRECTORY");
    await Deno.remove(dir, { recursive: true });
  } else console.log("skip the key file (run with -A to check it)");
  const off = createRailRelay({ sources: "fi", tick: 100000, quiet: true, tfl: "off" });
  check("RAIL_TFL=off: no London", (await off.handle(new Request("http://x/tfl?s=490030000S"), { remoteAddr: { hostname: "10.4.1.1" } })).status, 404);
  off.close();
}
// the page's side (site/rt.mjs): one question to the relay for the stops ahead (here one: the first covers the trip), TfL itself only when the relay cannot
// be reached or does not know London (404); a refusal of the relay stands
{
  const T = { patterns: [{ o: [0, 60, 120, 180, 240] }] };
  const idx = { sid: ["490040000A", "490040001B", "490040002C", "490040003D", "490040004E"], pre: "", p: [{ s: [0, 1, 2, 3, 4], t: [36000] }] };
  const F = (relayUrl) => ({ tz: "Europe/London", rt: { kind: "tfl", url: "https://api.tfl.gov.uk/StopPoint/{ids}/Arrivals", relayUrl, perCall: 8 } });
  const dayStart = 1765065600, at = dayStart + 36000 + 60 + 90;   // (the bus 90 s late at the trip's second stop)
  const asked = [{ key: 1, pi: 0, k: 0, start: 36000, dayStart, line: "24" }];
  const own = globalThis.fetch;
  const run = async (relay, answer) => {
    const got = [];
    globalThis.fetch = async (url) => {
      got.push(String(url));
      if (String(url).startsWith("https://api.tfl.gov.uk/")) { const id = String(url).split("/StopPoint/")[1].split("/")[0]; return new Response(JSON.stringify(id === "490040001B" ? [{ naptanId: id, lineName: "24", vehicleId: "BUS1", expectedArrival: new Date(at * 1000).toISOString() }] : [])); }
      return answer();
    };
    try { const out = await rtFeedFor(F(relay), T, idx)(asked, {}); return { got, out }; } finally { globalThis.fetch = own; }
  };
  const viaRelay = await run("https://rail.example/tfl", () => new Response(JSON.stringify({ now: 0, s: { "490040001B": [0, [["24", "BUS1", at]]] } })));
  check("page: one question to the relay for the stops ahead, TfL not asked", viaRelay.got, ["https://rail.example/tfl?s=490040001B"]);
  check("page: the bus 90 s late at the second stop", viaRelay.out, [{ key: 1, ki: 1, sec: 90 }]);
  const busy = await run("https://rail.example/tfl", () => new Response(JSON.stringify({ error: "no reading" }), { status: 503 }));
  check("page: the relay has no reading (503), TfL not asked, the reading failed", [busy.got.length, busy.out], [1, null]);
  const down = await run("https://rail.example/tfl", () => Promise.reject(new TypeError("unreachable")));
  check("page: the relay unreachable, TfL asked for each stop", [down.got.length, down.got.slice(1).every((u) => u.startsWith("https://api.tfl.gov.uk/StopPoint/")), down.out], [2, true, [{ key: 1, ki: 1, sec: 90 }]]);
  const old = await run("https://rail.example/tfl", () => new Response("not here", { status: 404 }));
  check("page: a relay without London (404), TfL asked", old.got.length, 2);
  const none = await run(undefined, () => new Response("", { status: 500 }));
  check("page: no relay, TfL asked", none.got.length, 1);
}
console.log(ok ? "all ok" : "FAILED");
if (!ok) Deno.exit(1);
