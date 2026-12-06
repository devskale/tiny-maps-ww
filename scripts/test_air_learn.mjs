// The relay's usual times, earlier legs and Avinor's feed, on made-up data: no network.
//   deno run -A scripts/test_air_learn.mjs
// 1. usualTime over three weeks of one flight: a steady landing time with scatter, a one-off late day, a new schedule,
//    a different route, too few days, too much spread.
// 2. The relay itself learning take-offs and landings from replayed readings over several days (its own clock), keeping
//    them in a state directory and reading them back after a restart.
// 3. legsOf on a readsb trace of three flights; parseAvinor on a sample of the feed.
import { usualTime, legsOf, parseAvinor, createRelay, airportNear, ownerFrom } from "../relay/air.mjs";

let fails = 0;
const ok = (cond, what) => { console.log((cond ? "ok   " : "FAIL ") + what); if (!cond) fails++; };
const day = 86400, D0 = Date.UTC(2026, 10, 2) / 1000;   // a Monday
const hm = (t) => new Date(t * 1000).toISOString().slice(11, 16);
const ev = (d, h, m, f = "EDDF", o = "LOWW") => ({ t: D0 + d * day + h * 3600 + m * 60, f, o });
const jitter = [0, 3, -2, 5, -4, 1, -3, 2, 4, -1, 0, -2, 3, -5, 2, 1];

// 1. steady 10:30 with a few minutes' scatter, days 0..12; asked on day 13 at 9:00
let E = jitter.slice(0, 13).map((j, d) => ev(d, 10, 30 + j));
let u = usualTime(E, "EDDF", "LOWW", D0 + 13 * day + 9 * 3600);
ok(u && hm(u.t) === "10:30" && u.n >= 3, `steady: usual ${u && hm(u.t)} from ${u?.n} days, spread ${u?.mad} s`);
// a one-off: day 9 two hours late
E[9] = ev(9, 12, 40);
u = usualTime(E, "EDDF", "LOWW", D0 + 13 * day + 9 * 3600);
ok(u && Math.abs((u.t % day) - (10 * 3600 + 30 * 60)) <= 120, `one late day changes nothing: ${u && hm(u.t)}`);
// the newest day late on its own: still the usual
E.push(ev(13, 12, 10));
u = usualTime(E, "EDDF", "LOWW", D0 + 14 * day + 9 * 3600);
ok(u && Math.abs((u.t % day) - (10 * 3600 + 30 * 60)) <= 120, `yesterday late on its own: still ${u && hm(u.t)}`);
// a new schedule from day 14: 11:15. Two days of it: not clear yet; three: the new time
E.pop();
const two = [...E, ev(13, 11, 14), ev(14, 11, 17)];
u = usualTime(two, "EDDF", "LOWW", D0 + 15 * day + 9 * 3600);
ok(u === null, `two days on a new time: none yet (${u && hm(u.t)})`);
const three = [...two, ev(15, 11, 15)];
u = usualTime(three, "EDDF", "LOWW", D0 + 16 * day + 9 * 3600);
ok(u && hm(u.t) === "11:15", `three days on a new time: ${u && hm(u.t)}`);
// another route for the same callsign does not count
u = usualTime(E.map((e) => ({ ...e, o: "LOWS" })), "EDDF", "LOWW", D0 + 13 * day + 9 * 3600);
ok(u === null, "a different route: none");
// too few, too old, too scattered
ok(usualTime(E.slice(0, 2), "EDDF", "LOWW", D0 + 3 * day) === null, "two days only: none");
ok(usualTime(E, "EDDF", "LOWW", D0 + 40 * day) === null, "three weeks later: none");
const wild = [0, 1, 2, 3, 4, 5].map((d) => ev(d, 10, [0, 50, 15, 70, 30, 90][d]));
ok(usualTime(wild, "EDDF", "LOWW", D0 + 6 * day) === null, "spread over 15 minutes: none");
// round midnight: 23:55 and 00:05 belong together
const night = [0, 1, 2, 3].map((d) => ev(d, d % 2 ? 0 : 23, d % 2 ? 5 : 55));
u = usualTime(night, "EDDF", "LOWW", D0 + 4 * day + 20 * 3600, D0 + 4 * day + 23 * 3600 + 50 * 60);
ok(u && ["23:55", "00:00", "00:05"].includes(hm(u.t)), `round midnight: ${u && hm(u.t)}`);

// 2. the relay learning from readings over several days: an A320 landing at VIE each day (a little later on day 4),
// rows as adsb.fi gives them; the relay's own clock. Then a restart reads the state back
const dir = await Deno.makeTempDir({ prefix: "air-state-" });
let now = (D0 + 5 * 60) * 1000;
const mk = () => createRelay({ manual: true, clock: () => now, origins: "", always: "wien", noRoutes: true, stateDir: dir, log: () => {},
  source: async (g) => ({ now: now / 1000, ac: frame(now / 1000) }) });
// a landing on 29 at VIE: from 9 km out at 1,500 ft down to the ground and rolling out, 10:28 + the day's offset
let landAt = 0;
function frame(t) {
  const s = t - landAt;
  if (s < -200 || s > 120) return [];
  const air = s < 0, dkm = air ? -s * 0.07 : 0;   // 70 m a second
  const lat = 48.1103 + (air ? 0.004 : 0), lon = 16.5697 + (air ? dkm / 74 : -s * 0.0003);
  return [{ hex: "440123", flight: "AUA123  ", t: "A320", lat, lon, alt_baro: air ? Math.max(100, 600 + dkm * 1000 / 0.3048 * Math.tan(3 * Math.PI / 180)) : "ground",
    gs: air ? 140 : Math.max(10, 120 - s), track: 290, baro_rate: air ? -700 : 0, seen_pos: 0.3, category: "A3" }];
}
let relay = mk();
await relay._stateReady;
for (let d = 0; d < 5; d++) {
  landAt = D0 + d * day + 10 * 3600 + (d === 4 ? 55 : 28) * 60;
  relay._routeCache.set("AUA123", { at: Infinity, pt: 0, route: { from: { icao: "EDDF", lat: 50.03, lon: 8.57 }, to: { icao: "LOWW", lat: 48.11, lon: 16.57 } } });
  for (now = (landAt - 400) * 1000; now < (landAt + 200) * 1000; now += 2000) {
    await relay.handle(new Request("http://x/?b=16,47.8,17,48.4&z=11"), { remoteAddr: { hostname: "1.1.1." + (now % 200) } });
    await relay._tick();
  }
}
const L = relay._learnt.get("AUA123") || [];
ok(L.filter((e) => e.k === "L" && e.a === "LOWW").length === 5, `learnt ${L.length} landings at LOWW: ${L.map((e) => hm(e.t)).join(" ")}`);
await relay._flushState();
relay.close();
const files = [...Deno.readDirSync(dir)].map((f) => f.name).sort();
ok(files.filter((f) => f.startsWith("events-")).length === 5 && files.includes("owners.json") && files.includes("callsigns.json"), `state files: ${files.join(" ")}`);
now = (D0 + 5 * day + 9 * 3600) * 1000;
relay = mk();
await relay._stateReady;
const back = relay._learnt.get("AUA123") || [];
ok(back.length === 5, `read back after a restart: ${back.length}`);
const r = { from: { icao: "EDDF", lat: 50.03, lon: 8.57 }, to: { icao: "LOWW", lat: 48.11, lon: 16.57 } };
u = relay._usualOf({ cs: "AUA123", lat: 48.5, lon: 15, gs: 400 }, r);
ok(u && hm(u.t) === "10:28", `the usual landing on day 6: ${u && hm(u.t)} (day 5 was late, one day alone)`);
relay.close();
await Deno.remove(dir, { recursive: true });

// 3. a trace of three flights: VIE-FRA, FRA-VIE (with the new-leg flag), and one under way to FRA
const T0 = D0 + 6 * 3600, pts = [];
const leg = (t, a, b, flag) => {
  pts.push([t - T0 - 60, a.lat, a.lon, "ground", 10, 290, 0]);
  for (let i = 0; i <= 10; i++) pts.push([t - T0 + i * 480, a.lat + (b.lat - a.lat) * i / 10, a.lon + (b.lon - a.lon) * i / 10, i === 0 || i === 10 ? 1500 : 35000, 450, 300, i === 0 && flag ? 2 : 0]);
  pts.push([t - T0 + 10 * 480 + 90, b.lat, b.lon, "ground", 20, 290, 0]);
};
const VIE = { lat: 48.1103, lon: 16.5697 }, FRA = { lat: 50.0333, lon: 8.5706 };
leg(T0, VIE, FRA); leg(T0 + 7200, FRA, VIE, true);
pts.push([T0 + 14400 - T0, VIE.lat, VIE.lon, "ground", 10, 290, 2], [T0 + 14500 - T0, VIE.lat + 0.1, VIE.lon - 0.3, 5000, 250, 290, 0], [T0 + 14800 - T0, VIE.lat + 0.3, VIE.lon - 1, 20000, 400, 290, 0]);
const legs = legsOf({ timestamp: T0, trace: pts });
ok(legs.length === 3 && legs[0].from?.iata === "VIE" && legs[0].to?.iata === "FRA" && legs[1].from?.iata === "FRA" && legs[1].to?.iata === "VIE" && legs[2].now,
  `trace legs: ${legs.map((l) => `${l.from?.iata ?? "?"}-${l.to?.iata ?? "?"} ${l.off ? hm(l.off) : "?"}-${l.on ? hm(l.on) : "?"}${l.now ? " (under way)" : ""}`).join(", ")}`);
ok(airportNear(60.19, 11.1)?.iata === "OSL", "nearest airport to Gardermoen: OSL");

const xml = `<?xml version="1.0" encoding="ISO-8859-1"?><airport name="OSL"><flights lastUpdate="2026-12-06T03:21:49Z">
<flight uniqueID="1"><airline>SK</airline><flight_id>SK4035</flight_id><dom_int>D</dom_int><schedule_time>2026-12-06T12:40:00Z</schedule_time><arr_dep>A</arr_dep><airport>BGO</airport><status code="E" time="2026-12-06T12:58:00Z"/></flight>
<flight uniqueID="2"><airline>DY</airline><flight_id>DY1302</flight_id><dom_int>I</dom_int><schedule_time>2026-12-06T12:50:00Z</schedule_time><arr_dep>D</arr_dep><airport>LGW</airport></flight>
<flight uniqueID="3"><airline>SK</airline><flight_id>SK1475</flight_id><dom_int>S</dom_int><schedule_time>2026-12-06T13:05:00Z</schedule_time><arr_dep>A</arr_dep><airport>CPH</airport><status code="C" time="2026-12-06T09:00:00Z"/></flight>
</flights></airport>`;
const F = parseAvinor(xml);
ok(F.length === 3 && F[0].id === "SK4035" && F[0].st === "E" && hm(F[0].at) === "12:58" && F[1].dir === "D" && F[1].st === "" && F[2].st === "C",
  `Avinor: ${F.map((f) => `${f.id} ${f.dir} ${hm(f.sched)} ${f.st}${f.at ? " " + hm(f.at) : ""}`).join(", ")}`);

// 4. an airframe's airline: sightings [prefix, t], a few a day
const sight = (k, days, perDay = 3, from = 0) => Array.from({ length: days * perDay }, (_, i) => [k, D0 + (from + Math.floor(i / perDay)) * day + 3600 * (6 + (i % perDay) * 4)]);
// Austrian for three weeks, then one day under Lufthansa (a wet lease): still Austrian
let S = [...sight("AUA", 20), ...sight("DLH", 1, 3, 20)];
let o = ownerFrom(S, D0 + 21 * day + 3600);
ok(o?.owner === "AUA", `a day's wet lease keeps the owner: ${o?.owner}`);
// sold: Eurowings for two weeks, then Lufthansa on three days: Lufthansa, once Eurowings
S = [...sight("EWG", 14), ...sight("DLH", 3, 2, 14)];
o = ownerFrom(S, D0 + 17 * day);
ok(o?.owner === "DLH" && o.was === "EWG", `a new owner after three days: ${o?.owner}, was ${o?.was}`);
// two sightings on one day only: not yet
S = [...sight("EWG", 14), ...sight("DLH", 1, 3, 14)];
o = ownerFrom(S, D0 + 15 * day);
ok(o?.owner === "EWG", `three sightings on one day do not switch: ${o?.owner}`);
// a merger: Lauda (LDM) for a month, then Ryanair (RYR) every day: Ryanair from the second day on
S = [...sight("LDM", 30), ...sight("RYR", 2, 2, 30)];
o = ownerFrom(S, D0 + 32 * day);
ok(o?.owner === "RYR" && o.was === "LDM", `the merger: ${o?.owner}, was ${o?.was}`);
// a single sighting: no owner
ok(ownerFrom([["AFR", D0]], D0 + 3600) === null, "one sighting: none");

console.log(fails ? `${fails} failed` : "all passed");
if (fails) Deno.exit(1);
