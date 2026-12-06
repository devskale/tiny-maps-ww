// The airports' QNH from METARs in the relay, on a recorded answer: no network.
//   deno run -A scripts/test_air_metar.mjs
// 1. parseMetars on aviationweather.gov's answer of 2026-12-06 20:05 UTC for LOWW, EDDF and KJFK
//    (scripts/test_air_metar.json), and on made-up rows: altim in inches, no altim (Q and A groups), out of range, two
//    reports of one station.
// 2. metarAirport: the start while climbing out, the destination coming down, the nearest airport low, none high.
// 3. The relay's cache on its own clock with a counting source in place of the network: one request for all due
//    airports, none again within 20 minutes, a new airport waits for the 5-minute slot, a failing source neither
//    breaks anything nor asks again early, nothing asked without a ride along, /flight's metar field.
import { parseMetars, metarAirport, createRelay, airportNear } from "../relay/air.mjs";

let fails = 0;
const ok = (cond, what) => { console.log((cond ? "ok   " : "FAIL ") + what); if (!cond) fails++; };
const REC = JSON.parse(await Deno.readTextFile(new URL("./test_air_metar.json", import.meta.url)));

// 1. parsing
const M = parseMetars(REC);
ok(M.size === 3, `recorded answer: ${M.size} stations (${[...M.keys()].join(" ")})`);
ok(M.get("LOWW")?.qnh === 1039 && M.get("LOWW")?.t === 1796586600, `LOWW: QNH ${M.get("LOWW")?.qnh} at ${M.get("LOWW")?.t} (Q1039)`);
ok(M.get("EDDF")?.qnh === 1040, `EDDF: QNH ${M.get("EDDF")?.qnh} (Q1040)`);
ok(M.get("KJFK")?.qnh === 1023.8, `KJFK: QNH ${M.get("KJFK")?.qnh} hPa (A3023 sent as 1023.8 hPa)`);
const X = parseMetars([
  { icaoId: "KXXX", obsTime: 100, altim: 30.23 },
  { icaoId: "LXXX", obsTime: 100, rawOb: "METAR LXXX 061950Z 21004KT 9999 FEW030 05/01 Q1012 NOSIG" },
  { icaoId: "KYYY", obsTime: 100, rawOb: "METAR KYYY 061951Z 09008KT 10SM CLR 09/04 A2992 RMK AO2" },
  { icaoId: "LBAD", obsTime: 100, altim: 1300 },
  { icaoId: "LNON", obsTime: 100, rawOb: "METAR LNON 061950Z NIL" },
  { icaoId: "LTWO", obsTime: 200, altim: 1020 }, { icaoId: "LTWO", obsTime: 100, altim: 1010 },
  { icaoId: "bad id!", obsTime: 100, altim: 1013 }, null, { icaoId: "LNOT" },
]);
ok(Math.abs(X.get("KXXX")?.qnh - 1023.7) < 0.15, `altim in inches (30.23): ${X.get("KXXX")?.qnh} hPa`);
ok(X.get("LXXX")?.qnh === 1012, `no altim, Q1012 in the report: ${X.get("LXXX")?.qnh}`);
ok(Math.abs(X.get("KYYY")?.qnh - 1013.2) < 0.15, `no altim, A2992 in the report: ${X.get("KYYY")?.qnh}`);
ok(!X.has("LBAD") && !X.has("LNON") && !X.has("LNOT") && X.size === 4, `out of range, no pressure, no time, bad id: none (${[...X.keys()].join(" ")})`);
ok(X.get("LTWO")?.qnh === 1020, `two reports: the newer one (${X.get("LTWO")?.qnh})`);
ok(parseMetars(null).size === 0 && parseMetars({ error: "x" }).size === 0, "not a list: nothing");

// 2. which airport
const VIE = airportNear(48.11, 16.57, 8000), FRA = airportNear(50.033, 8.57, 8000);
ok(VIE?.icao === "LOWW" && FRA?.icao === "EDDF", `airports: ${VIE?.icao} ${FRA?.icao}`);
const at = (lat, lon, alt, vr, ground = false) => ({ lat, lon, alt, vr, ground });
ok(metarAirport(at(48.2, 16.3, 6000, 1500), VIE, FRA)?.icao === "LOWW", "climbing out 20 km from VIE to FRA: LOWW");
ok(metarAirport(at(49.5, 11.0, 24000, -1800), VIE, FRA)?.icao === "EDDF", "coming down to FRA from FL240: EDDF");
ok(metarAirport(at(50.1, 8.9, 4000, 0), VIE, FRA)?.icao === "EDDF", "level at 4,000 ft 25 km from FRA: EDDF");
ok(metarAirport(at(48.11, 16.57, null, 0, true), VIE, FRA)?.icao === "LOWW", "on the ground at VIE before take-off: LOWW");
ok(metarAirport(at(48.15, 16.62, 3000, 0), null, null)?.icao === "LOWW", "no route, 3,000 ft near VIE: the nearest, LOWW");
ok(metarAirport(at(47.0, 13.0, 36000, 0), null, null) === null, "no route, cruising: none");
ok(metarAirport(at(47.0, 13.0, 36000, 0), VIE, FRA)?.icao === "EDDF", "cruising between them: the destination (STD shown above 10,000 ft anyway)");

// 3. the relay's cache, its own clock, a counting source
let now = Date.UTC(2026, 11, 6, 20, 10) / 1000 * 1000;
const calls = [];
let failing = false;
const metarSource = async (ids) => { calls.push({ at: now, ids: [...ids] }); if (failing) throw new Error("HTTP 504"); return REC.filter((m) => ids.includes(m.icaoId)); };
const mk = (o = {}) => createRelay({ manual: true, clock: () => now, origins: "", noRoutes: true, grid: "off", log: () => {},
  source: async () => ({ now: now / 1000, ac: [] }), metarSource, ...o });
const row = (hex, cs, lat, lon, alt, rate) => ({ hex, flight: cs, t: "A320", lat, lon, alt_baro: alt, alt_geom: alt + 150, gs: 300, track: 290, baro_rate: rate, seen_pos: 0.5, category: "A3" });
const put = (relay, list) => {
  relay._merge(list.map((r) => r[0]), now / 1000, "adsb.fi");
  for (const [r, from, to] of list) relay._routeCache.set(r.flight, { at: Infinity, pt: relay._store.get(r.hex).pt, route: { from, to } });
};
// (a newer reading of an aircraft: its route stays known, the relay's route cache goes by the reading's time)
const touch = (relay, hex) => { const a = relay._store.get(hex), c = relay._routeCache.get(a.cs); a.pt = now / 1000; if (c) c.pt = a.pt; };
const ask = async (relay, hex, path = "2") => (await (await relay.handle(new Request(`http://x/flight?hex=${hex}${path ? "&path=" + path : ""}`), { remoteAddr: { hostname: "10.0.0." + (now % 250) } })).json());
const BUD = airportNear(47.44, 19.26, 8000), MUC = airportNear(48.35, 11.79, 8000);
let relay = mk();
// nobody rides along: cards only (no path=2), nothing asked
put(relay, [[row("440001", "AUA101", 49.6, 10.5, 20000, -1500), VIE, FRA], [row("440002", "AUA102", 49.0, 10.0, 22000, -1500), VIE, FRA],
  [row("440003", "AUA103", 48.25, 16.2, 7000, 1800), VIE, BUD]]);
await ask(relay, "440001", ""); await ask(relay, "440002", "1");
await relay._metarTick();
ok(calls.length === 0, `cards without a ride along: ${calls.length} requests`);
// two rides to FRA and one out of VIE: one request with all their airports
let j1 = await ask(relay, "440001"); await ask(relay, "440002"); await ask(relay, "440003");
ok(j1.metar === null, `first answer before any request: metar ${JSON.stringify(j1.metar)}`);
await relay._metarTick();
ok(calls.length === 1 && calls[0].ids.slice().sort().join() === "EDDF,LHBP,LOWW", `one request: ${calls.map((c) => c.ids.join(",")).join(" | ")}`);
j1 = await ask(relay, "440001");
const j3 = await ask(relay, "440003");
ok(j1.metar?.icao === "EDDF" && j1.metar?.qnh === 1040 && j1.metar?.t === 1796586600, `descending to FRA: metar ${JSON.stringify(j1.metar)}`);
ok(j3.metar?.icao === "LOWW" && j3.metar?.qnh === 1039, `climbing out of VIE: metar ${JSON.stringify(j3.metar)}`);
// every 30 s for 19 minutes: no new request (LHBP has no METAR in the record: asked again only with the others)
for (let s = 0; s < 19 * 60; s += 30) { now += 30000; for (const h of ["440001", "440002", "440003"]) { touch(relay, h); await ask(relay, h); } await relay._metarTick(); }
ok(calls.length === 1, `19 minutes of rides, every 30 s: ${calls.length} request(s) in all`);
// a new airport a minute after a batch waits for the 5-minute slot
now += 2 * 60000;
for (const h of ["440001", "440002", "440003"]) touch(relay, h);
await ask(relay, "440001"); await relay._metarTick();
ok(calls.length === 2 && calls[1].ids.length === 3, `after 21 minutes: the three again in one request (${calls[1]?.ids.join(",")})`);
now += 60000;
put(relay, [[row("440004", "DLH204", 48.3, 11.9, 3000, -900), FRA, MUC]]);
await ask(relay, "440004"); await relay._metarTick();
ok(calls.length === 2, `a new airport a minute after: waits (${calls.length} requests)`);
now += 4 * 60000; touch(relay, "440004");
await relay._metarTick();
ok(calls.length === 3 && calls[2].ids.join() === MUC.icao, `five minutes after the batch: only the new one (${calls[2]?.ids.join(",")})`);
const j4 = await ask(relay, "440004");
ok(j4.metar === null, `MUC has no METAR in the record: metar ${JSON.stringify(j4.metar)}, no dashes made up`);
// the observation grows old: after two hours it is not handed out
now = (1796586600 + 7300) * 1000;
for (const h of ["440001"]) touch(relay, h);
const jOld = await ask(relay, "440001", "");
ok(jOld.metar === null, `an observation over two hours old: metar ${JSON.stringify(jOld.metar)}`);
relay.close();

// a failing source: no crash, the error kept, no new request before the next slot
calls.length = 0; failing = true; now = Date.UTC(2026, 11, 6, 21) / 1000 * 1000;
relay = mk();
put(relay, [[row("440005", "AUA105", 48.25, 16.2, 7000, 1800), VIE, FRA]]);
await ask(relay, "440005"); await relay._metarTick();
const h1 = await (await relay.handle(new Request("http://x/health"), { remoteAddr: { hostname: "10.0.1.1" } })).json();
ok(calls.length === 1 && /metar: HTTP 504/.test(h1.lastError), `failing source: ${calls.length} request, lastError "${h1.lastError}"`);
for (let s = 0; s < 290; s += 10) { now += 10000; await relay._metarTick(); }
ok(calls.length === 1, `failed: nothing again within 5 minutes (${calls.length})`);
failing = false; now += 20 * 60000; touch(relay, "440005");
await ask(relay, "440005"); await relay._metarTick();
ok(calls.length === 2 && (await ask(relay, "440005")).metar?.icao === "LOWW", `20 minutes later it works again: ${calls.length} requests, LOWW kept`);
relay.close();
// switched off, or made-up traffic with no METAR source: never asks
calls.length = 0;
relay = mk({ metar: "off" });
put(relay, [[row("440006", "AUA106", 48.25, 16.2, 7000, 1800), VIE, FRA]]);
await ask(relay, "440006"); await relay._metarTick();
relay.close();
relay = mk({ metarSource: undefined });
put(relay, [[row("440007", "AUA107", 48.25, 16.2, 7000, 1800), VIE, FRA]]);
await ask(relay, "440007"); await relay._metarTick();
ok(calls.length === 0 && relay._metarWanted.size === 0, `AIR_METAR=off, or a test source without a METAR source: ${calls.length} requests`);
relay.close();

console.log(fails ? `${fails} failed` : "all passed");
if (fails) Deno.exit(1);
