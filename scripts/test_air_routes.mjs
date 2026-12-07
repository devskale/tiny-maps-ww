// The routes the relay works out without a callsign's route file: the destination guessed from the course, height and
// the airline's network, the start it saw, and the flights it saw whole learnt as routes. Made-up data, no network.
//   deno run -A scripts/test_air_routes.mjs
// (Measured against a real recording: scripts/air_route_eval.mjs.)
import { guessRoute, createRelay, dist, bearing, travel, WORLD, GUESS } from "../relay/air.mjs";

let fails = 0;
const ok = (cond, what) => { console.log((cond ? "ok   " : "FAIL ") + what); if (!cond) fails++; };
const AP = new Map(WORLD.map((a) => [a.icao, a]));
const at = (from, to, share) => { const A = AP.get(from), B = AP.get(to); return travel(A.lat, A.lon, bearing(A.lat, A.lon, B.lat, B.lon), share * dist(A.lat, A.lon, B.lat, B.lon)); };
const plane = (p, trk, alt, vr, extra = {}) => ({ lat: p.lat, lon: p.lon, trk, alt, vr, gs: 440, cls: "N", ground: false, pt: 1000, trail: [], ...extra });
const VIE0 = AP.get("LOWW");
const toward = (p, icao) => bearing(p.lat, p.lon, AP.get(icao).lat, AP.get(icao).lon);

// 1. guessRoute on a small network: Vienna and Budapest to Palma, Rome, Barcelona, London
const pairs = new Map([["LOWW-LEPA", 3], ["LOWW-LIRF", 2], ["LOWW-EGKK", 2], ["LHBP-LEPA", 1], ["LHBP-LEBL", 2], ["LOWW-LEBL", 1]]);
const ports = new Map();
for (const [k, c] of pairs) for (const x of k.split("-")) ports.set(x, (ports.get(x) || 0) + c);
// cruising halfway from Vienna to Palma, on course
let p = at("LOWW", "LEPA", 0.5), g = guessRoute(plane(p, toward(p, "LEPA"), 37000, 0), { pairs, ports });
ok(g?.to?.icao === "LEPA" && g.from?.icao === "LOWW", `cruise VIE-PMI halfway: ${g?.from?.icao}-${g?.to?.icao} p ${g?.p?.toFixed(2)} pf ${g?.pf?.toFixed(2)}`);
// coming down 100 nautical miles before Palma (FL300, sinking): Palma, sure
p = at("LOWW", "LEPA", 0.85);
g = guessRoute(plane(p, toward(p, "LEPA"), 30000, -2000), { pairs, ports });
ok(g?.to?.icao === "LEPA" && g.p >= GUESS.show, `descent into PMI: ${g?.to?.icao} p ${g?.p?.toFixed(2)}`);
// the start seen in Budapest: only its legs (Palma, Barcelona lie close together on that course): not sure enough
p = at("LHBP", "LEBL", 0.3);
g = guessRoute(plane(p, toward(p, "LEBL"), 37000, 0), { pairs, ports, from: AP.get("LHBP") });
ok(g && g.from.icao === "LHBP" && g.pf === 1, `start known: from ${g?.from?.icao}`);
ok(g && (g.to.icao === "LEBL" || g.p < GUESS.show), `start known, BUD towards BCN or PMI: ${g?.to?.icao} p ${g?.p?.toFixed(2)} (not shown under GUESS.show)`);
// flying away from every airport of the network (north over Germany): nothing sure
p = at("LOWW", "EDDH", 0.4);
g = guessRoute(plane(p, toward(p, "EDDH"), 37000, 0), { pairs, ports });
ok(!g || g.p < GUESS.show, `off the network: ${g?.to?.icao ?? "none"} p ${g?.p?.toFixed(2) ?? "-"}`);
// level at FL370 only 120 km before Rome: too close to be its destination at that height
p = at("LOWW", "LIRF", 0.86);
g = guessRoute(plane(p, toward(p, "LIRF"), 37000, 0), { pairs, ports: new Map([["LIRF", 5], ["LOWW", 5]]), world: false });
ok(!g || g.to.icao !== "LIRF" || g.p < GUESS.show, `level FL370 120 km before FCO: not sure of FCO (p ${g?.p?.toFixed(2) ?? "-"})`);
// still climbing out under 10,000 ft: no destination yet (departures turn away from their course)
p = at("LOWW", "LEPA", 0.02);
g = guessRoute(plane(p, toward(p, "LEPA"), 6000, 2500), { pairs, ports, from: VIE0 });
ok(g && g.p === 0 && g.from.icao === "LOWW", `climbing out at 6,000 ft: no destination (p ${g?.p})`);
// on the ground, too slow, no track: none
ok(guessRoute({ ...plane(p, 90, 0, 0), ground: true }, { pairs, ports }) === null, "on the ground: none");
// a wide body is not guessed onto a 300 km hop
p = at("LOWW", "LIRF", 0.2);
const wide = guessRoute(plane(p, toward(p, "LIRF"), 37000, 0, { cls: "W" }), { pairs: new Map([["LOWW-LIRF", 3], ["LOWW-FAOR", 1]]), ports: new Map() });
const narrow = guessRoute(plane(p, toward(p, "LIRF"), 37000, 0), { pairs: new Map([["LOWW-LIRF", 3], ["LOWW-FAOR", 1]]), ports: new Map() });
ok(wide && narrow && wide.p < narrow.p, `wide body less sure of a short hop: ${wide?.p?.toFixed(2)} < ${narrow?.p?.toFixed(2)}`);

// 2. the relay: an aircraft seen taking off in Vienna and on the ground in Palma is a flight seen whole; the next day
// the same callsign, without any route file, gets that route where it fits; the start is kept; all of it read back
// from the state directory after a restart
const dir = await Deno.makeTempDir({ prefix: "air-routes-" });
const D0 = Date.UTC(2026, 11, 1, 9) / 1000;
let now = D0 * 1000;
const mk = () => createRelay({ manual: true, clock: () => now, origins: "", noRoutes: true, stateDir: dir, log: () => {}, grid: "off" });
let relay = mk();
await relay._stateReady;
const VIE = AP.get("LOWW"), PMI = AP.get("LEPA");
const row = (hex, cs, q, ground, alt, vr, trk) => ({ hex, flight: cs, lat: q.lat, lon: q.lon, alt_baro: ground ? "ground" : alt, gs: ground ? 140 : 300, track: trk, baro_rate: vr, t: "A321", category: "A3", seen_pos: 0 });
const feed = (t, list) => { now = t * 1000; relay._merge(list, t, "test", null); relay._track(); };
const away = (A, km, b) => travel(A.lat, A.lon, b, km * 1000);
const out = bearing(VIE.lat, VIE.lon, PMI.lat, PMI.lon);
// rolling on the runway, then in the air 30 s later, climbing away
feed(D0, [row("4b1a01", "WZZ7EH", away(VIE, 0.5, out), true, 0, 0, out)]);
feed(D0 + 30, [row("4b1a01", "WZZ7EH", away(VIE, 3, out), false, 1200, 2500, out)]);
let d = relay._depOf(relay._store.get("4b1a01"));
ok(d?.icao === "LOWW" && d.how === "D", `take-off seen at ${d?.icao} (${d?.how})`);
// two hours later on the ground in Palma
feed(D0 + 7200, [row("4b1a01", "WZZ7EH", away(PMI, 1, 0), true, 0, 0, 240)]);
const flown = relay._flownOf("WZZ7EH");
ok(flown.length === 1 && flown[0].f === "LOWW" && flown[0].o === "LEPA", `flight seen whole: ${flown.map((e) => e.f + "-" + e.o).join(", ")}`);
await relay._flushState(); await relay._saveCallsigns();
relay.close();
// the next day, after a restart: the same callsign over northern Italy on that course
now = (D0 + 86400) * 1000;
relay = mk();
await relay._stateReady;
const mid = at("LOWW", "LEPA", 0.45);
feed(D0 + 86400, [row("4b1a02", "WZZ7EH", mid, false, 37000, 0, toward(mid, "LEPA"))]);
let rt = await relay._route(relay._store.get("4b1a02"));
ok(rt?.from?.icao === "LOWW" && rt?.to?.icao === "LEPA" && rt.src === "seen", `next day, read back: route ${rt?.from?.icao}-${rt?.to?.icao} (${rt?.src})`);
// the other way round it does not fit
feed(D0 + 86410, [row("4b1a03", "WZZ7EH", { lat: mid.lat + 0.01, lon: mid.lon }, false, 37000, 0, (toward(mid, "LEPA") + 180) % 360)]);
rt = await relay._route(relay._store.get("4b1a03"));
ok(rt === null, `heading back to Vienna: no route (${rt?.from?.icao}-${rt?.to?.icao})`);
// /flight for an aircraft seen on the ground in Vienna and now in the air: its start, a guess field (null or one)
feed(D0 + 86420, [row("4b1a04", "WZZ1AB", away(VIE, 0.8, out), true, 0, 0, out)]);
feed(D0 + 86520, [row("4b1a04", "WZZ1AB", away(VIE, 25, out), false, 9000, 2200, out)]);
const res = await relay.handle(new Request("http://x/flight?hex=4b1a04"), { remoteAddr: { hostname: "t" } });
const j = await res.json();
ok(j.route === null && j.seenFrom?.icao === "LOWW" && "guess" in j, `/flight: no route, seen from ${j.seenFrom?.icao} (est ${j.seenFrom?.est}), guess ${JSON.stringify(j.guess)}`);
// the old answer's fields are all still there
ok(["hex", "cs", "route", "dep", "eta", "usual", "hist", "trail", "pending", "owner"].every((k) => k in j), "/flight keeps its old fields");
relay.close();
await Deno.remove(dir, { recursive: true });

// 3. the start from the aircraft's trace (adsb.lol, asked for by the card): standing in Vienna, then in the air; the
// card asks /trace and /flight, and /flight then says where it started (not the take-off itself: est)
const T0 = D0 + 3 * 86400;
now = (T0 + 3000) * 1000;
relay = createRelay({ manual: true, clock: () => now, origins: "", noRoutes: true, log: () => {}, grid: "off",
  traceSource: async () => ({ timestamp: T0, trace: [[0, VIE.lat, VIE.lon, "ground", 5, 0, 0], [60, VIE.lat + 0.01, VIE.lon - 0.02, 1500, 160, 250, 0],
    [2900, mid.lat, mid.lon, 37000, 440, toward(mid, "LEPA"), 0]] }) });
relay._merge([row("4b1a05", "WZZ9XY", mid, false, 37000, 0, toward(mid, "LEPA"))], T0 + 3000, "test", null);
const ask = async (path) => (await relay.handle(new Request("http://x" + path), { remoteAddr: { hostname: "t" } })).json();
const [, fl] = await Promise.all([ask("/trace?hex=4b1a05"), ask("/flight?hex=4b1a05")]);
ok(fl.seenFrom?.icao === "LOWW" && fl.seenFrom.est === true, `trace: started in ${fl.seenFrom?.icao} (est ${fl.seenFrom?.est}), guess ${fl.guess?.to?.icao ?? "none"}`);
relay.close();
// 4. the map's search (/find): only what the relay holds, by flight number, callsign, registration, address, airport
now = (T0 + 4000) * 1000;
relay = createRelay({ manual: true, clock: () => now, origins: "", noRoutes: true, log: () => {}, grid: "off" });
const reg = (hex, cs, r, q, ground = false) => ({ ...row(hex, cs, q, ground, 30000, 0, 90), r });
relay._merge([reg("440a01", "AUA123", "OE-LBA", mid), reg("4b1a06", "WZZ7EH", "HA-LXA", at("LOWW", "LEPA", 0.3)),
  reg("4b1a07", "WZZ1AB", "HA-LXB", at("LOWW", "LEPA", 0.6)), reg("3c0001", "DLH400", "D-AIMA", away(VIE, 1, 0), true)], T0 + 4000, "test", null);
// (a second apart: ten questions a second from one address are the most)
const find = (q) => { now += 1000; return ask(`/find?q=${encodeURIComponent(q)}&c=16.5,48.1`); };
let f = await find("OS 123");
ok(f.kind === "flight" && f.ac[0]?.cs === "AUA123", `"OS 123": ${f.ac.map((x) => x.cs).join(",")} (${f.kind})`);
f = await find("os123");
ok(f.ac[0]?.cs === "AUA123", `"os123": ${f.ac.map((x) => x.cs).join(",")}`);
f = await find("LH 0400");
ok(f.ac[0]?.cs === "DLH400" && f.ac[0].ground, `"LH 0400": ${f.ac.map((x) => x.cs).join(",")} on the ground ${f.ac[0]?.ground}`);
f = await find("WZZ7EH");
ok(f.kind === "callsign" && f.ac.length === 1 && f.ac[0].hex === "4b1a06", `"WZZ7EH": ${f.ac.map((x) => x.cs).join(",")}`);
f = await find("W6 2345");
ok(f.note === "callsigns" && f.ac.length === 2 && f.ac[0].hex === "4b1a06", `"W6 2345": no such number, Wizz Air's aircraft nearest instead: ${f.ac.map((x) => x.cs).join(",")} (${f.note})`);
f = await find("oe-lba");
ok(f.kind === "reg" && f.ac[0]?.r === "OE-LBA", `"oe-lba": ${f.ac.map((x) => x.r).join(",")}`);
f = await find("OELBA");
ok(f.ac[0]?.r === "OE-LBA", `"OELBA": ${f.ac.map((x) => x.r).join(",")}`);
f = await find("440a01");
ok(f.kind === "hex" && f.ac[0]?.cs === "AUA123", `"440a01": ${f.ac.map((x) => x.cs).join(",")}`);
f = await find("VIE");
ok(f.kind === "airport" && f.ac.some((x) => x.cs === "DLH400"), `"VIE": ${f.ac.map((x) => x.cs).join(",")} (on the ground there)`);
f = await find("LH 999");
ok(f.out === true && !f.ac.length, `"LH 999": not in range (${f.out})`);
f = await find("Stephansplatz");
ok(!f.out && !f.ac.length, `"Stephansplatz": nothing, no note (${f.kind || "none"})`);
relay.close();
// 5. the way before the relay's trail: a flight from Bangkok to Frankfurt, its trace from the take-off (a place a
// minute, eleven hours), the relay reading it only since Budapest; /flight?path=1 asks nothing upstream, path=2 (a ride
// along) asks the trace once and sends its way before the trail; a second ask uses the kept one
const BKK = AP.get("VTBS"), FRA = AP.get("EDDF"), dBF = dist(BKK.lat, BKK.lon, FRA.lat, FRA.lon), bBF = bearing(BKK.lat, BKK.lon, FRA.lat, FRA.lon);
const T5 = T0 + 86400, offT = T5 - 11 * 3600;
let asked = 0;
const ptsBF = [[0, BKK.lat, BKK.lon, "ground", 10, 0, 0]];
for (let m = 1; m <= 600; m++) { const q = travel(BKK.lat, BKK.lon, bBF, Math.min(0.97, (m * 60 * 245) / dBF) * dBF); ptsBF.push([m * 60, q.lat, q.lon, Math.min(38000, m * 2000), 470, bBF, 0]); }
now = T5 * 1000;
relay = createRelay({ manual: true, clock: () => now, origins: "", noRoutes: true, log: () => {}, grid: "off",
  traceSource: async () => { asked++; return { timestamp: offT, trace: ptsBF }; } });
const BUD = AP.get("LHBP");
// (the relay's own readings: from near Budapest on, every 30 s for 20 minutes, then over Vienna)
for (let k = 0; k <= 40; k++) {
  const q = travel(BUD.lat, BUD.lon, bearing(BUD.lat, BUD.lon, FRA.lat, FRA.lon), k * 30 * 245);
  relay._merge([{ ...row("8841a1", "THA920", q, false, 37000, 0, bearing(q.lat, q.lon, FRA.lat, FRA.lon)), t: "B77W" }], T5 - 1200 + k * 30, "test", null);
}
now = (T5 + 1) * 1000;
const first = relay._store.get("8841a1").trail[0];
let j5 = await ask("/flight?hex=8841a1&path=1");
ok(!j5.before && asked === 0, `path=1 with no trace asked: nothing before, nothing asked upstream (${asked})`);
now += 1000;
j5 = await ask("/flight?hex=8841a1&path=2");
const b0 = j5.before?.[0];
ok(j5.before?.length > 100 && b0 && dist(b0[1], b0[2], BKK.lat, BKK.lon) < 30000 && j5.before.at(-1)[0] < first[0], `path=2: ${j5.before?.length} places before the trail, the first ${b0 ? Math.round(dist(b0[1], b0[2], BKK.lat, BKK.lon) / 1000) : "-"} km from BKK, all before the trail's first`);
now += 1000;
j5 = await ask("/flight?hex=8841a1&path=2");
ok(asked === 1 && j5.before?.length > 100, `asked again: the kept way, adsb.lol asked ${asked} time`);
ok(JSON.stringify(j5).length < 40000, `answer size with it: ${Math.round(JSON.stringify(j5).length / 1000)} kB`);
relay.close();
console.log(fails ? `${fails} failed` : "all passed");
if (fails) Deno.exit(1);
