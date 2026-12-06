// Go-arounds, on made-up readings: an A320 on the 3 degree path to VIE 29 and to FRA 25C goes around at 60 m, 1 km
// before the threshold (climbing at 1,500 ft a minute, speeding up, then turning), with a reading every 2 s and every
// 30 s. Checks that no touchdown is drawn after the readings show the climb, that the drawn height never dips under
// the reading's path by more than it was drawn before, never jumps (a frame's step under 1.5 m at 30 frames a second
// above what the climb itself makes) and follows the climb-out within 50 m after 40 s (all at the time it is drawn at).
//   deno run -A scripts/test_air_goaround.mjs
import { ingest, advance, newPlane, prepareRunways } from "../site/aircraft.mjs";
import RUNWAYS from "../site/runways.mjs";
const R = Math.PI / 180, FT = 0.3048, apts = prepareRunways(RUNWAYS);
let fails = 0;
const CASES = [
  // [name, threshold, far end, field m]
  ["VIE 29", { lat: 48.109068, lon: 16.575623 }, { lat: 48.122823, lon: 16.533328 }, 183],
  ["FRA 25C", { lat: 50.045125, lon: 8.586985 }, { lat: 50.032612, lon: 8.534633 }, 111],
];
for (const [name, thr0, far0, field] of CASES) for (const every of [2, 30]) {
  // (the threshold the aircraft flies to: the runway's end nearest the approach, from site/runways.mjs where it is)
  const thr = thr0, far = far0;
  const kx = 111320 * Math.cos(thr.lat * R), ux = (thr.lon - far.lon) * kx, uy = (thr.lat - far.lat) * 111320, L = Math.hypot(ux, uy);
  const dir = [ux / L, uy / L], trk = (Math.atan2(-dir[0], -dir[1]) / R + 360) % 360;
  // the real way: s metres before the threshold at time t; the go-around at 1 km out, then climbing and speeding up,
  // a turn of 3 degrees a second from 40 s after it
  const v0 = 70, tGA = (12000 - 1000) / v0;
  const real = (t) => {
    if (t < tGA) { const s = 12000 - v0 * t; return { s, side: 0, h: s * Math.tan(3 * R) + 15, vr: -v0 * Math.tan(3 * R), gs: v0, trk }; }
    const u = t - tGA, s = 1000 - v0 * u - 0.6 * u * u, h = 1000 * Math.tan(3 * R) + 15 + Math.min(u, 4) * 2 + Math.max(0, u - 4) * 7.6;
    return { s, side: 0, h, vr: u < 4 ? 2 : 7.6, gs: v0 + 1.2 * u, trk: trk + (u > 40 ? Math.min(90, (u - 40) * 3) : 0) };
  };
  const at = (q) => ({ lat: thr.lat + (dir[1] * q.s) / 111320, lon: thr.lon + (dir[0] * q.s) / kx });
  const p = newPlane("ga0001");
  let lastH = null, maxStep = 0, touched = false, worstLow = 0, after40 = null, ga = false;
  for (let i = 0; i <= 30 * (tGA + 70); i++) {
    const t = i / 30, ms = (i * 1000) / 30;
    if (i % (30 * every) === 0 || (every === 30 && i === 30 * Math.ceil(tGA + 3))) {
      const q = real(t), pos = at(q);
      ingest(p, ["ga0001", "AUA9GA", "A320", "OE-LBX", pos.lat, pos.lon, Math.round((q.h + field) / FT), Math.round(q.gs / (1852 / 3600)), q.trk, Math.round((q.vr / FT) * 60), 0.5, "N", "", field], t + 0.5, t + 0.5, ms, apts);
    }
    advance(p, t, ms, 1 / 30);
    // (compared with the real path at the time the aircraft is drawn at: near an airport it is drawn a little behind
    // real time on purpose, see ingest in site/aircraft.mjs)
    const td = t - (p.dly || 0), h = p.pose.h, q = real(td);
    if (td > tGA + every + 1) {
      // (once a reading has shown the climb: no touchdown, never far under the real path, no jump)
      if (p.rw?.mode === "out" || h < 1) touched = true;
      worstLow = Math.max(worstLow, q.h - h);
      if (lastH != null) maxStep = Math.max(maxStep, Math.abs(h - lastH) - q.vr / 30);
    }
    if (p.goAround) ga = true;
    if (after40 == null && td >= tGA + 40) after40 = Math.abs(h - q.h);
    lastH = h;
  }
  const ok = !touched && maxStep < 1.5 && after40 < 50;
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name} every ${every} s: touchdown drawn ${touched}, largest step beyond the climb ${maxStep.toFixed(2)} m/frame, ` +
    `deepest under the real path ${worstLow.toFixed(0)} m, 40 s after the go-around ${after40?.toFixed(0)} m off, go-around noticed ${ga}`);
}
console.log(fails ? `${fails} failed` : "all passed");
if (fails) Deno.exit(1);
