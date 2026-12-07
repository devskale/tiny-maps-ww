// Flying along, a landing whose readings stop (the transponder to standby on the runway, or out of the receivers'
// reach low on the ground): one aircraft's readings cut from a moment on in a recording (adsb.fi's answers, one a
// line), played through the page's code (site/aircraft.mjs, site/ground.mjs) as the one flown along with, at 60
// frames a second, the relay's carried rows as relay/air.mjs sends them (its reading over 15 s old: in the air moved
// on along its way, on the ground kept; gone after 25 s low near an airport, 90 s on the ground, else 60 s). Printed
// every second: speed, height, what draws it, reversers, spoilers, how far from the runway's centreline; and what
// must hold: no jump (a frame's step against the speed drawn), the acceleration and the heading's turn bounded, the
// landing played on to a stop clear of the runway (with the airport's network), a real reading again taken smoothly.
//   deno run --allow-read scripts/test_air_coast.mjs REC.jsonl ICAO HEX CUT [RESUME] [--fps 60]
// CUT: seconds into the recording from which the aircraft's readings are left out; RESUME: from when they come again
import { ingest, advance, newPlane, prepareRunways, useGround, useRide, rideState } from "../site/aircraft.mjs";
import { createGround, buildGraph } from "../site/ground.mjs";
import RUNWAYS from "../site/runways.mjs";
import AIRPORTS from "../relay/airports.json" with { type: "json" };
import { normalise, moveOn, airportNear } from "../relay/air.mjs";

const args = Deno.args, [REC, ICAO, HEX] = args, CUT = Number(args[3]), RESUME = args[4] && !args[4].startsWith("--") ? Number(args[4]) : Infinity;
const opt = (k, d) => { const i = args.indexOf(k); return i > 0 ? args[i + 1] : d; };
const fps = Number(opt("--fps", "60")), dt = 1 / fps, R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600;
const AP = AIRPORTS.find((a) => a.icao === ICAO), fieldM = Math.round(AP.ft * FT);
const json = JSON.parse(Deno.readTextFileSync(new URL(`../site/data/taxiways/${ICAO}.json`, import.meta.url)));
const net = opt("--no-net", null) == null && !args.includes("--no-net");
const ground = createGround(() => (net ? json : null));
useGround(ground);
ground.graphOf(ICAO);
await new Promise((r) => setTimeout(r, 20));
if (!args.includes("--no-ride")) useRide(HEX);
const TR = opt("--trace", null)?.split(":").map(Number);
const G = buildGraph(json), xy = (lat, lon) => [(lon - G.lon) * G.kx, (lat - G.lat) * 111320];
// (how far a place is from the nearest runway centreline of the network)
function rwDist(x, y) {
  let bd = 1e9;
  for (const e of G.edges) {
    if (e.k !== 2) continue;
    const ax = G.x[e.a], ay = G.y[e.a], t = Math.max(0, Math.min(1, ((x - ax) * e.ux + (y - ay) * e.uy) / e.len));
    bd = Math.min(bd, Math.hypot(x - ax - e.ux * e.len * t, y - ay - e.uy * e.len * t));
  }
  return bd;
}
const frames = Deno.readTextFileSync(REC).split("\n").filter(Boolean).map((l) => JSON.parse(l))
  .map((j) => ({ t: Number(j.now) > 1e12 ? Number(j.now) / 1000 : Number(j.now), ac: j.ac || j.aircraft || [] })).sort((a, b) => a.t - b.t);
const T0 = frames[0].t, apts = prepareRunways(RUNWAYS);
const p = newPlane(HEX);
const store = new Map();
let accAt = 0, T = T0, fi = 0, last = null, prevV = null, maxJump = 0, maxAcc = 0, maxTurn = 0, coastAt = null, doneAt = null, lastRealAt = null, worst = "";
const hist = [];
const tEnd = Math.min(frames.at(-1).t, T0 + CUT + 240);
while (T < tEnd) {
  // (the relay's answers, every 2 s as the recording has them)
  while (fi < frames.length && frames[fi].t <= T) {
    const f = frames[fi++];
    for (const raw of f.ac) {
      if (raw.hex !== HEX) continue;
      if (f.t - T0 >= CUT && f.t - T0 < RESUME) continue;
      const a = normalise(raw, f.t, "adsbfi");
      if (a && !(store.get(a.hex)?.pt > a.pt)) store.set(a.hex, a);
    }
    const a = store.get(HEX);
    if (!a) continue;
    const age = f.t - a.pt, low = !a.ground && a.alt != null && a.alt < 3000 && airportNear(a.lat, a.lon, 15000);
    if (age > (a.ground ? 90 : low ? 25 : 60)) continue;
    const q = age > 15 ? moveOn(a, age) : a, carried = age > 15;
    const row = [a.hex, a.cs, a.t, a.r, Math.round(q.lat * 1e5) / 1e5, Math.round(q.lon * 1e5) / 1e5, a.ground ? null : q.alt == null ? null : Math.round(q.alt),
      a.gs == null ? null : Math.round(a.gs), q.trk == null ? null : Math.round(q.trk * 10) / 10, a.vr == null ? null : Math.round(a.vr), carried ? 0 : Math.round(age * 100) / 100,
      a.cls, "", fieldM, Math.round(age * 10) / 10];
    if (ingest(p, row, f.t, f.t, (f.t - T0) * 1000, apts) && !carried) lastRealAt = a.pt - T0;
  }
  T += dt;
  advance(p, T, (T - T0) * 1000, dt);
  if (!p.pose) continue;
  const [x, y] = xy(p.pose.lat, p.pose.lon), rs = rideState(p, T), co = ground.coastOf(p) || p.coastRw;
  if (co && coastAt == null) coastAt = T - T0;
  if (co?.done && doneAt == null) doneAt = T - T0;
  if (last) {
    const step = Math.hypot(x - last.x, y - last.y), v = step / dt;
    // (a jump: a frame's step over its speed a frame before by more than 25 m/s2's worth and 5 cm)
    if (prevV != null && T - T0 > CUT - 30) {
      const jump = Math.abs(v - prevV) * dt;
      if (jump > maxJump) { maxJump = jump; worst = `${(T - T0).toFixed(2)} s: ${step.toFixed(3)} m after ${(prevV * dt).toFixed(3)}`; }
    }
    hist.push([T - T0, x, y, p.hdg]);
    prevV = v;
  }
  if (TR && T - T0 >= TR[0] && T - T0 <= TR[1]) console.log("tr", (T - T0).toFixed(3), x.toFixed(2), y.toFixed(2), (Math.hypot(x - (last?.x ?? x), y - (last?.y ?? y)) / dt).toFixed(2), p.gr?.active ? `net tau ${(p.gr.tau - T0).toFixed(2)} s ${p.gr.s.toFixed(1)} keys ${p.gr.keys.slice(0, Number(opt("--keys", 3))).map((k) => `${(k.t - T0).toFixed(1)}/${k.s.toFixed(0)}/${k.v.toFixed(1)}${k.soft ? "s" : ""}`).join(" ")} oAt ${p.gr.oAt != null}` : `rw ${p.rw?.mode} K ${p.rw?.K?.toFixed(2)} fol ${p.fol?.v?.toFixed(1)}`);
  last = { x, y };
  // (every second: printed; acceleration and heading rate over a second's means)
  if (hist.length > 2 * fps) {
    const a0 = hist[hist.length - 1 - 2 * fps], a1 = hist[hist.length - 1 - fps], a2 = hist[hist.length - 1];
    const v1 = Math.hypot(a1[1] - a0[1], a1[2] - a0[2]), v2 = Math.hypot(a2[1] - a1[1], a2[2] - a1[2]);
    if (T - T0 > CUT - 30 && Math.abs(v2 - v1) > maxAcc) { maxAcc = Math.abs(v2 - v1); accAt = T - T0; }
    maxTurn = Math.max(maxTurn, Math.abs(((a2[3] - a1[3] + 540) % 360) - 180));
  }
  if (Math.round((T - T0) * fps) % fps === 0 && T - T0 > Number(opt("--from", CUT - 40)) && !(doneAt != null && T - T0 > doneAt + 3)) {
    console.log([(T - T0).toFixed(0), `v ${(p.vh / KT).toFixed(0)} kt`, `h ${p.pose.h.toFixed(1)}`, `hdg ${p.hdg.toFixed(0)}`, p.gr?.active ? "net" : p.rw ? `rw:${p.rw.mode}` : "free",
      co ? (co.done ? "coast-done" : "coast") : "", `rev ${(p.rev ?? 0).toFixed(2)} spl ${(p.spoiler ?? 0).toFixed(2)} flap ${p.flapDetent ?? "-"}`, `rwy ${rwDist(x, y).toFixed(0)} m`,
      `ahead ${rs.ahead.toFixed(1)}`, rs.landing ? "landing" : "", `dly ${(p.gr?.active ? T - p.gr.tau : p.dly || 0).toFixed(1)}`, `steer ${(p.steer ?? 0).toFixed(0)}`].join("  "));
  }
}
const [x, y] = xy(p.pose.lat, p.pose.lon);
console.log("grWhy", JSON.stringify(p.grWhy || {}));
console.log(`\nlast real reading ${lastRealAt?.toFixed(1)} s; coast from ${coastAt?.toFixed(1)} s, stopped ${doneAt?.toFixed(1)} s; exit ${ground.coastOf(p)?.exit ?? "-"}; end ${rwDist(x, y).toFixed(0)} m from a runway centreline`);
console.log(`largest jump ${maxJump.toFixed(3)} m (${worst}); largest change of speed over a second ${maxAcc.toFixed(2)} m/s2 (${accAt.toFixed(0)} s); heading ${maxTurn.toFixed(1)} deg/s`);
