// Short final with readings thinning out: an A320 on the 3 degree path to VIE 29 and FRA 25C, slowing from 150 to
// 130 kt, touching down 400 m past the threshold and braking; readings every 2 s until 8 km out, then every 10 s,
// every 30 s, or none for 20 s and then every 2 s again. An aircraft in the air must never stand still: its drawn
// speed between readings stays over 40 m/s until it is on the ground, it never goes back, and it gets down.
//   deno run -A scripts/test_air_final.mjs
import { ingest, advance, newPlane, prepareRunways } from "../site/aircraft.mjs";
import RUNWAYS from "../site/runways.mjs";
const R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600, apts = prepareRunways(RUNWAYS);
let fails = 0;
const CASES = [["VIE 29", { lat: 48.109068, lon: 16.575623 }, { lat: 48.122823, lon: 16.533328 }, 183], ["FRA 25C", { lat: 50.045125, lon: 8.586985 }, { lat: 50.032612, lon: 8.534633 }, 111]];
const PATTERNS = { "every 10 s": (t, s) => (s > 8000 ? 2 : 10), "every 30 s": (t, s) => (s > 8000 ? 2 : 30), "none for 20 s": (t, s) => (s > 5600 || s < 4000 ? 2 : 20), "none after 8 km": (t, s) => (s > 8000 ? 2 : 9999) };
for (const [name, thr, far, field] of CASES) for (const [pat, every] of Object.entries(PATTERNS)) {
  const kx = 111320 * Math.cos(thr.lat * R), ux = (thr.lon - far.lon) * kx, uy = (thr.lat - far.lat) * 111320, L = Math.hypot(ux, uy);
  const dir = [ux / L, uy / L], trk = (Math.atan2(-dir[0], -dir[1]) / R + 360) % 360;
  // the real way: s metres before the threshold (negative past it); 150 kt slowing to 130 kt by the threshold, down
  // at 400 m past it, braking at 2 m/s2 to 10 m/s
  const D0 = 16000, v0 = 150 * KT, v1 = 130 * KT, dec = (v0 * v0 - v1 * v1) / (2 * D0);
  const real = (t) => {
    const tThr = (v0 - v1) / dec, tTD = tThr + 400 / v1;
    if (t < tThr) { const s = D0 - (v0 * t - (dec * t * t) / 2), v = v0 - dec * t; return { s, h: s * Math.tan(3 * R) + 15, v, vr: -v * Math.tan(3 * R), air: true }; }
    if (t < tTD) { const u = t - tThr, s = -v1 * u; return { s, h: 15 * (1 - u / (tTD - tThr)), v: v1, vr: -1, air: true }; }
    const u = t - tTD, v = Math.max(10, v1 - 2 * u), s = -400 - (v1 * Math.min(u, (v1 - 10) / 2) - Math.min(u, (v1 - 10) / 2) ** 2) - 10 * Math.max(0, u - (v1 - 10) / 2);
    return { s, h: 0, v, vr: 0, air: false };
  };
  const at = (s) => ({ lat: thr.lat + (dir[1] * s) / 111320, lon: thr.lon + (dir[0] * s) / kx });
  const p = newPlane("fin001");
  let next = 0, prev = null, minAir = Infinity, minAt = 0, back = 0, landed = false, stops = 0;
  for (let i = 0; i <= 30 * 330; i++) {
    const t = i / 30, ms = (i * 1000) / 30, q = real(t);
    if (t >= next) {
      const pos = at(q.s);
      ingest(p, ["fin001", "AUA9FN", "A320", "OE-LBY", pos.lat, pos.lon, q.air ? Math.round((q.h + field) / FT) : null, Math.round(q.v / KT), trk, Math.round((q.vr / FT) * 60), 0.5, "N", "", field], t + 0.5, t + 0.5, ms, apts);
      next = t + every(t, q.s);
    }
    advance(p, t, ms, 1 / 30);
    const P = p.pose;
    if (prev) {
      const e = (P.lon - prev.lon) * kx, n = (P.lat - prev.lat) * 111320, v = Math.hypot(e, n) * 30;
      if (e * -dir[0] + n * -dir[1] < -0.3) back++;
      if (P.h > 3 && t > 2) { if (v < minAir) { minAir = v; minAt = t; } if (v < 1) stops++; }
      if (P.h < 0.5 && !landed && t > 60) landed = true;
    }
    prev = { ...P };
  }
  const ok = minAir > 40 && back === 0 && landed;
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}, readings ${pat}: slowest in the air ${minAir.toFixed(1)} m/s (at ${minAt.toFixed(0)} s), frames standing in the air ${stops}, back ${back}, down ${landed}`);
}
console.log(fails ? `${fails} failed` : "all passed");
if (fails) Deno.exit(1);
