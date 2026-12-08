// Landings at airports beyond the 46 of site/runways.mjs (the world's, site/data/runways, OurAirports): an A320 on
// the 3 degree path from 16 km out to a runway at fields from sea level to 1,655 m, readings every 2 s as the relay
// sends them there (its ground column 0: it knows only the 46), its altitude the field's height plus the path's,
// touching down 400 m past the threshold, the transponder saying "on the ground" 3 s later, braking to taxi speed.
// Per airport: the drawn height over the threshold and at the touchdown point, where it is first drawn on the ground,
// whether the runway logic took the approach, and the runway known to the map at all.
//   deno run -A scripts/test_air_world.mjs           the map's runways and the world's (as the page loads them)
//   WORLD=0 deno run -A scripts/test_air_world.mjs   only site/runways.mjs (as before the world's runways)
//   LATE=60 deno run -A scripts/test_air_world.mjs   the world's square coming only 60 s before the threshold (a page
//                                                    zoomed in from far out): the aircraft put on its ground then
import * as AIR from "../site/aircraft.mjs";
import RUNWAYS from "../site/runways.mjs";
const { ingest, advance, newPlane, prepareRunways } = AIR;
const R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600;
const DIR = new URL("../site/data/runways/", import.meta.url);
const world = [];
for await (const f of Deno.readDir(DIR)) if (/^-?\d+_-?\d+\.json$/.test(f.name)) world.push(...JSON.parse(await Deno.readTextFile(new URL(f.name, DIR))));
const WORLD = Deno.env.get("WORLD") !== "0", LATE = Number(Deno.env.get("LATE") || 0);
let apts = prepareRunways(RUNWAYS);
if (WORLD) { if (AIR.addRunways) AIR.addRunways(apts, world); else apts = prepareRunways([...RUNWAYS, ...world]); }
const known = new Set(apts.map((a) => a.icao));
// airport, the runway's numbers, the end landed at (0: the first of the record, 1: the second)
const CASES = [["EDDS", "07/25", 0], ["LSGG", "04/22", 1], ["EDDH", "05/23", 1], ["LEPA", "06L/24R", 1], ["KDEN", "16R/34L", 0], ["VHHH", "07R/25L", 0], ["SKBO", "14L/32R", 0]];
const all = [...RUNWAYS, ...world];
let fails = 0;
console.log(`runways: ${WORLD ? "site/runways.mjs and the world's" + (LATE ? `, those coming ${LATE} s before the threshold` : "") : "site/runways.mjs only"}; relay ground 0 (as it sends beyond the 46)`);
for (const [icao, ref, end] of CASES) {
  const ap = all.find((a) => a.icao === icao), rw = ap?.rw.find((r) => r[5] === ref);
  if (!rw) { console.log(`skip ${icao} ${ref}: not in the data`); continue; }
  const thr = end ? { lat: rw[2], lon: rw[3] } : { lat: rw[0], lon: rw[1] }, far = end ? { lat: rw[0], lon: rw[1] } : { lat: rw[2], lon: rw[3] };
  const field = ap.m, kx = 111320 * Math.cos(thr.lat * R);
  const ux = (far.lon - thr.lon) * kx, uy = (far.lat - thr.lat) * 111320, L = Math.hypot(ux, uy), dir = [ux / L, uy / L];
  const trk = (Math.atan2(dir[0], dir[1]) / R + 360) % 360;
  // the real way: s metres past the threshold (negative before it); 150 kt slowing to 130 kt by the threshold, down
  // 400 m past it, then braking at 2 m/s2 to 10 m/s
  const D0 = 16000, v0 = 150 * KT, v1 = 130 * KT, dec = (v0 * v0 - v1 * v1) / (2 * D0), tThr = (v0 - v1) / dec, tTD = tThr + 400 / v1;
  const real = (t) => {
    if (t < tThr) { const d = D0 - (v0 * t - (dec * t * t) / 2), v = v0 - dec * t; return { s: -d, h: d * Math.tan(3 * R) + 15, v, vr: -v * Math.tan(3 * R), air: true }; }
    if (t < tTD) { const u = t - tThr; return { s: v1 * u, h: 15 * (1 - u / (tTD - tThr)), v: v1, vr: -1, air: true }; }
    const u = t - tTD, ub = Math.min(u, (v1 - 10) / 2), v = Math.max(10, v1 - 2 * u);
    return { s: 400 + v1 * ub - ub * ub + 10 * Math.max(0, u - (v1 - 10) / 2), h: 0, v, vr: 0, air: false };
  };
  const at = (s) => ({ lat: thr.lat + (dir[1] * s) / 111320, lon: thr.lon + (dir[0] * s) / kx });
  const p = newPlane("wld001"), A = LATE && WORLD ? prepareRunways(RUNWAYS) : apts;
  let added = !(LATE && WORLD), moved = 0, after1 = null, next = 0, prev = null, hThr = null, hTD = null, sDown = null, app = false, maxOver = 0;
  for (let i = 0; i <= 30 * 420; i++) {
    const t = i / 30, ms = (i * 1000) / 30, q = real(t);
    // (the transponder says "on the ground" 3 s after the touchdown)
    const air = t < tTD + 3;
    if (!added && t >= tThr - LATE) { added = true; AIR.addRunways(A, world); moved = Deno.env.get("NOREGROUND") ? 0 : AIR.reground(p, A); after1 = { at: t + 1 }; }
    // (a second after the square came: the drawn height against the real one over the field)
    if (after1 && after1.h == null && t >= after1.at && p.pose) { after1.h = p.pose.h; after1.real = q.h; }
    if (t >= next) {
      const pos = at(q.s);
      ingest(p, ["wld001", "TST123", "A320", "D-ATST", pos.lat, pos.lon, air ? Math.round((q.h + field) / FT) : null, Math.round(q.v / KT), trk, air ? Math.round((q.vr / FT) * 60) : 0, 0.5, "N", "", 0, 0.5],
        t + 0.5, t + 0.5, ms, A);
      next = t + 2;
    }
    advance(p, t, ms, 1 / 30);
    const P = p.pose;
    if (!P) continue;
    if (p.rw?.mode === "app" && p.rw.K > 0.5) app = true;
    const s = ((P.lon - thr.lon) * kx) * dir[0] + ((P.lat - thr.lat) * 111320) * dir[1];
    if (prev) {
      if (prev.s < 0 && s >= 0) hThr = prev.h + ((P.h - prev.h) * (0 - prev.s)) / (s - prev.s);
      if (prev.s < 400 && s >= 400) hTD = prev.h + ((P.h - prev.h) * (400 - prev.s)) / (s - prev.s);
      if (sDown == null && P.h < 0.5 && s > -500) sDown = s;
      // (over the runway, past the touchdown point: how high it is still drawn)
      if (s > 400 && s < L) maxOver = Math.max(maxOver, P.h);
    }
    prev = { s, h: P.h };
  }
  const ok = hThr != null && Math.abs(hThr - 15) < 10 && hTD != null && hTD < 3 && sDown != null && sDown < 900;
  if (!ok) fails++;
  const f = (x) => (x == null ? "never" : x.toFixed(1) + " m");
  console.log(`${ok ? "ok  " : "FAIL"} ${icao} ${ref.split("/")[end]} (field ${field} m, runway ${known.has(icao) ? "known" : "unknown"}): over the threshold ${f(hThr)}, ` +
    `at the touchdown point ${f(hTD)}, highest past it ${f(maxOver)}, first on the ground ${sDown == null ? "never" : Math.round(sDown) + " m past the threshold"}, approach taken ${app ? "yes" : "no"}${moved ? `, put ${Math.round(moved)} m lower when its square came` : ""}${after1?.h != null ? `, a second later drawn ${after1.h.toFixed(0)} m up, really ${after1.real.toFixed(0)} m` : ""}`);
}
console.log(fails ? `${fails} failed` : "all passed");
if (fails) Deno.exit(1);
