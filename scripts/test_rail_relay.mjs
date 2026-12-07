// The train relay (relay/rail.mjs) without the network: a GTFS-Realtime TripUpdate and VehiclePosition made here, a
// Digitraffic answer, read through a made-up fetch; checks the parser (a train 30 s early), the numbers asked for,
// the positions in view, that nothing is read while nobody looks, and the answer's form; the delay at the stop still
// ahead by the update's times, Entur's train numbers from the trip's id.
//   DENO_DIR=/tmp/deno deno run --allow-env scripts/test_rail_relay.mjs
import { createRailRelay, FEEDS, gtfsRt } from "../relay/rail.mjs";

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
console.log(ok ? "all ok" : "FAILED");
if (!ok) Deno.exit(1);
