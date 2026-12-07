// An aircraft's day (relay/air.mjs): the trace's flights with their ways for the day's map (/trace?paths=1, from the
// same fetch as the card's /trace, whose answer stays as it was), the ways simplified (dayPath), US registrations to
// their addresses (nToHex), and the search finding an aircraft that left the readings (parked, transponder off).
//   deno run -A scripts/test_air_day.mjs
import { createRelay, dayPath, nToHex } from "../relay/air.mjs";

let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };

// 1. dayPath: a straight line keeps its ends, a turn keeps its corner, the cap holds, [lon, lat]
const line = Array.from({ length: 1000 }, (_, i) => ({ lat: 48 + i * 0.002, lon: 16 + i * 0.003 }));
let p = dayPath(line);
ok(p.length === 2 && p[0][0] === 16 && p[0][1] === 48, `straight line: ${p.length} places, first ${JSON.stringify(p[0])}`);
const corner = [...line.slice(0, 500), ...Array.from({ length: 500 }, (_, i) => ({ lat: 49 - i * 0.002, lon: 17.5 + i * 0.003 }))];
p = dayPath(corner);
ok(p.length === 3, `one turn: ${p.length} places`);
const wiggle = Array.from({ length: 5000 }, (_, i) => ({ lat: 48 + i * 0.001 + (i % 2) * 0.02, lon: 16 + i * 0.001 }));
p = dayPath(wiggle);
ok(p.length <= 300 && p.length >= 2, `5,000 zigzag places capped: ${p.length}`);
// (across 180 degrees: no line round the world)
p = dayPath([{ lat: 60, lon: 179.9 }, { lat: 60.1, lon: -179.95 }, { lat: 60.2, lon: -179.8 }]);
ok(p.length === 2, `across the date line: ${JSON.stringify(p)}`);

// 2. nToHex: pairs adsb.fi sent (2026-12-06), and what is no N-number
const pairs = [["a05646", "N12010"], ["a290d0", "N2644U"], ["a3d127", "N345PA"], ["a49fd4", "N3975C"], ["a4ee82", "N417DX"],
  ["a9823d", "N71108"], ["aab5b7", "N79AL"], ["ab772d", "N838MH"]];
ok(pairs.every(([h, r]) => nToHex(r) === h), `US registrations: ${pairs.map(([h, r]) => `${r}=${nToHex(r)}${nToHex(r) === h ? "" : "!=" + h}`).join(" ")}`);
ok(nToHex("N1") === "a00001" && nToHex("N0123") === null && nToHex("NABC") === null && nToHex("N1234AB") === null && nToHex("OE-LBA") === null && nToHex("N12I") === null,
  "no N-number: null");

// 3. /trace and /trace?paths=1: one fetch; the old answer unchanged; the day's flights with their ways and airports
const D0 = Date.UTC(2026, 11, 7) / 1000, T0 = D0 + 5 * 3600;
let now = (T0 + 6 * 3600) * 1000, asked = 0;
const VIE = { lat: 48.1103, lon: 16.5697 }, FRA = { lat: 50.0333, lon: 8.5706 }, CDG = { lat: 49.0097, lon: 2.5479 };
const pts = [];
const leg = (t, a, b, flag, n = 120) => {
  pts.push([t - T0 - 60, a.lat, a.lon, "ground", 10, 290, 0]);
  for (let i = 0; i <= n; i++) pts.push([t - T0 + i * 40, a.lat + (b.lat - a.lat) * i / n + Math.sin(i / 7) * 0.05, a.lon + (b.lon - a.lon) * i / n, i === 0 || i === n ? 1500 : 35000, 450, 300, i === 0 && flag ? 2 : 0]);
  pts.push([t - T0 + n * 40 + 90, b.lat, b.lon, "ground", 20, 290, 0]);
};
leg(T0, VIE, FRA); leg(T0 + 7200, FRA, VIE, true); leg(T0 + 14400, VIE, CDG, true);
// (under way: from CDG back towards Vienna)
pts.push([T0 + 21000 - T0, CDG.lat, CDG.lon, "ground", 10, 90, 2]);
for (let i = 0; i < 60; i++) pts.push([T0 + 21100 + i * 40 - T0, CDG.lat - i * 0.005, CDG.lon + i * 0.05, 2000 + i * 500, 400, 95, 0]);
const relay = createRelay({ manual: true, clock: () => now, origins: "", noRoutes: true, log: () => {}, source: async () => ({ now: now / 1000, ac: [] }),
  traceSource: async () => { asked++; return { timestamp: T0, r: "OE-LBA", t: "A320", desc: "AIRBUS A-320", trace: pts }; } });
const get = async (q) => (await relay.handle(new Request("http://x" + q), { remoteAddr: { hostname: "1.2.3.4" } })).json();
const old = await get("/trace?hex=440abc");
const full = await get("/trace?hex=440abc&paths=1");
ok(asked === 1, `one fetch for both answers: ${asked}`);
ok(JSON.stringify(Object.keys(old)) === '["hex","legs","src"]' && old.legs.length === 3 && !old.legs.some((l) => l.from?.lat != null),
  `/trace as before: keys ${Object.keys(old).join(",")}, ${old.legs.length} flights done`);
const day = full.day || [];
ok(day.length === 4 && day[3].now && !day[0].now && day[0].from?.iata === "VIE" && day[0].to?.iata === "FRA" && Number.isFinite(day[0].from.lat) && day[2].to?.iata === "CDG",
  `paths=1: ${day.map((l) => `${l.from?.iata ?? "?"}-${l.to?.iata ?? "?"}${l.now ? " (now)" : ""} ${l.path.length}`).join(", ")}`);
const n = day.reduce((s, l) => s + l.path.length, 0);
ok(n <= 2000 && day.every((l) => l.path.length >= 2 && l.path.length <= 300 && l.path.every((q) => Math.abs(q[0]) <= 180 && Math.abs(q[1]) <= 90)), `ways simplified: ${n} places (from ${pts.length})`);
ok(full.last && !full.last.ground && full.r === "OE-LBA" && full.t === "A320" && JSON.stringify(full.legs) === JSON.stringify(old.legs), `last place ${JSON.stringify(full.last)}, ${full.r} ${full.t}`);

// 3b. a trace that ends in the air three hours ago (landed where adsb.lol hears no ground): ended, not under way; low
// near Bergamo: landed there. /trace's legs unchanged
{
  const BGY = { lat: 45.6739, lon: 9.7042 }, T1 = T0 + 2 * 3600, P2 = [[0, VIE.lat, VIE.lon, "ground", 10, 270, 0]];
  for (let i = 0; i <= 60; i++) P2.push([60 + i * 60, VIE.lat + (BGY.lat - VIE.lat) * i / 60, VIE.lon + (BGY.lon - VIE.lon) * i / 60, i < 55 ? 35000 : 2000, 420, 250, 0]);
  const r2 = createRelay({ manual: true, clock: () => (T1 + 3660 + 3 * 3600) * 1000, origins: "", noRoutes: true, log: () => {}, source: async () => ({ now: 0, ac: [] }),
    traceSource: async () => ({ timestamp: T1, trace: P2 }) });
  const j = await (await r2.handle(new Request("http://x/trace?hex=440abd&paths=1"), { remoteAddr: { hostname: "1.2.3.5" } })).json();
  const l = j.day?.[0];
  ok(j.day?.length === 1 && !l.now && l.to?.iata === "BGY" && l.on === l.t1, `ended three hours ago: ${l?.from?.iata}-${l?.to?.iata} now=${l?.now} on=${l?.on === l?.t1}`);
  r2.close();
}

// 4. the search: an aircraft parked at Vienna that left the readings is found by its registration, callsign and
// address (seen, with where it was); a US registration nobody saw by its worked-out address; the old fields unchanged
relay._merge([{ hex: "440abc", r: "OE-LBA", t: "A320", flight: "AUA342  ", lat: 48.1185, lon: 16.5612, alt_baro: "ground", gs: 0, seen_pos: 1 }], now / 1000, "test");
let f = await get("/find?q=OE-LBA");
ok(f.ac.length === 1 && !f.seen, `while in the readings: in ac (${f.ac.length})`);
now += 10 * 60 * 1000;
relay._expire();
f = await get("/find?q=OE-LBA");
ok(f.ac.length === 0 && f.out === true && f.seen?.[0]?.hex === "440abc" && f.seen[0].ground && f.seen[0].near?.iata === "VIE" && f.seen[0].cs === "AUA342",
  `left the readings: seen ${JSON.stringify(f.seen?.[0])}`);
f = await get("/find?q=OELB");
ok(f.seen?.[0]?.hex === "440abc", `by the start of the registration: ${f.seen?.[0]?.r}`);
f = await get("/find?q=AUA342");
ok(f.seen?.[0]?.hex === "440abc", `by its last callsign: ${f.seen?.[0]?.cs}`);
f = await get("/find?q=440ABC");
ok(f.seen?.[0]?.hex === "440abc", "by its address");
f = await get("/find?q=N79AL");
ok(f.seen?.[0]?.hex === "aab5b7" && f.seen[0].seen === null, `a US registration never seen: ${JSON.stringify(f.seen?.[0])}`);
f = await get("/find?q=VIE");
ok(!f.seen, "an airport search lists no parked aircraft");
relay.close();

console.log(fails ? `${fails} FAILED` : "all ok");
if (fails) Deno.exit(1);
