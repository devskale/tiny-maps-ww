// The landing gear as crews move it, on made-up readings played through the page's own code (site/aircraft.mjs), no
// browser: an A320 on the 3 degree path from 3,000 ft above the field to touchdown on VIE 29 (a reading every 2 s and
// every 15 s), the same approach to a field the map has no runway for (500 m up, the readings' height over it), one
// first seen already low on final (800 ft), a Cessna 172 (fixed gear), and a take-off from VIE 29 climbing at
// 2,000 ft a minute; and the approaches with one reading climbing at 400 ft a minute below 200 ft. Checks: on the approach the gear is commanded down between 2,300 and 1,300 ft over the field, is
// fully down by 1,000 ft and stays down to the touchdown; first seen low on final it is down at once; after the
// take-off it goes up with a positive climb between 30 and 200 ft and never comes down again in the climb; the blip on
// final leaves it down.
//   deno run -A scripts/test_air_gear.mjs
const A = await import(new URL("../site/aircraft.mjs", import.meta.url).href);
const RUNWAYS = (await import(new URL("../site/runways.mjs", import.meta.url).href)).default;
const apts = A.prepareRunways(RUNWAYS), R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600;
let failed = 0;
const check = (ok, what, detail) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${detail}`); if (!ok) failed++; };
const ft = (m) => (m == null ? "-" : Math.round(m / FT) + " ft");

// a runway: its threshold, the direction along it (east, north) and its course
function runway(thr, far) {
  const kx = 111320 * Math.cos(thr[0] * R), ue = (far[1] - thr[1]) * kx, un = (far[0] - thr[0]) * 111320, L = Math.hypot(ue, un);
  const u = [ue / L, un / L];
  return { thr, kx, u, trk: (Math.atan2(u[0], u[1]) / R + 360) % 360, at: (s) => [thr[0] + (s * u[1]) / 111320, thr[1] + (s * u[0]) / kx] };
}
const VIE29 = runway([48.109068, 16.575623], [48.122823, 16.533328]);
// (over the Black Sea: no runway of the map's within reach, so no airport near and no runway logic)
const NOWHERE = runway([43.5, 33.0], [43.5, 33.05]);

// an approach: s metres before the threshold at 70 m/s down the 3 degree path (15 m over the threshold), touchdown,
// rolled out; readings every `every` s from h0 metres over the field. Returns the heights (over the field, drawn) where
// the gear was commanded down, fully down, and whether it was up anywhere below 1,000 ft before the touchdown
function approach({ rw, field, every, h0, type = "A320", cls = "A3", hex = "ge0001", blip = false }) {
  const p = A.newPlane(hex), v = 70, gam = Math.tan(3 * R);
  const s0 = (h0 - 15) / gam, tTd = s0 / v + 15 / (v * gam);
  let cmdH = null, fullH = null, upLow = false, firstGear = null, td = false, gearAtTd = null, blipped = false, raised = false;
  for (let i = 0; i <= 30 * (tTd + 45); i++) {
    const t = i / 30, ms = (i * 1000) / 30;
    if (i % (30 * every) === 0) {
      const s = s0 - v * t, air = s > -400, h = air ? Math.max(0, s * gam + 15) : 0, [lat, lon] = rw.at(-s);
      const row = [hex, "TST1", type, "OE-TST", lat, lon, air && h > 1 ? Math.round((h + field) / FT) : null, Math.round((air ? v : Math.max(10, v - 2 * (t - tTd))) / KT),
        Math.round(rw.trk * 10) / 10, air && h > 1 ? Math.round(((-v * gam) / FT) * 60) : 0, 0.3, cls, "", field, 0.3];
      // (one reading up at 400 ft a minute, the first below 200 ft: a blip in the flare's barometric heights)
      if (blip && air && h < 200 * FT && h > 1 && !blipped) { row[9] = 400; blipped = true; }
      A.ingest(p, row, t, t, ms, apts);
    }
    A.advance(p, t, ms, 1 / 30);
    if (!p.pose) continue;
    const h = p.pose.h;
    if (firstGear == null) firstGear = p.gear;
    if (!td && h < 0.5 && i > 30) { td = true; gearAtTd = p.gear; }
    if (td) continue;
    if (cmdH == null && p.gearDown) cmdH = h;
    if (cmdH != null && p.gearDown === false) raised = true;
    if (fullH == null && p.gear >= 0.999) fullH = h;
    if (h < 1000 * FT && p.gear < 0.999) upLow = true;
  }
  return { cmdH, fullH, upLow, firstGear, gearAtTd, raised, blipped, model: p.model };
}

for (const [name, rw, field] of [["VIE 29", VIE29, 183], ["a field without runway data", NOWHERE, 500]]) for (const every of [2, 15]) {
  const r = approach({ rw, field, every, h0: 3000 * FT });
  check(r.cmdH != null && r.cmdH <= 2300 * FT && r.cmdH >= 1300 * FT, `approach to ${name}, reading every ${every} s: commanded down`, `at ${ft(r.cmdH)}`);
  check(r.fullH != null && r.fullH >= 1000 * FT && !r.upLow && r.gearAtTd >= 0.999, `approach to ${name}, every ${every} s: down by 1,000 ft and at touchdown`,
    `fully down at ${ft(r.fullH)}, at touchdown ${r.gearAtTd?.toFixed(2)}`);
}
for (const [name, rw, field] of [["VIE 29", VIE29, 183], ["the field without runway data", NOWHERE, 500]]) for (const every of [2, 15]) {
  const r = approach({ rw, field, every, h0: 3000 * FT, blip: true, hex: "ge0004" });
  check(r.blipped && !r.raised && !r.upLow && r.gearAtTd >= 0.999, `one reading climbing 400 ft/min below 200 ft on final to ${name}, every ${every} s: stays down`,
    r.raised ? "raised" : `stayed down, at touchdown ${r.gearAtTd?.toFixed(2)}`);
}
{
  const r = approach({ rw: VIE29, field: 183, every: 2, h0: 800 * FT });
  check(r.firstGear >= 0.999, "first seen at 800 ft on final: down at once", `gear ${r.firstGear?.toFixed(2)} on its first frame`);
}
{
  const r = approach({ rw: VIE29, field: 183, every: 2, h0: 3000 * FT, type: "C172", cls: "A1", hex: "ge0002" });
  check(r.firstGear === 1 && !r.upLow && r.gearAtTd === 1, "Cessna 172 (fixed gear)", `${r.model}: always down`);
}

// a take-off from VIE 29: on the ground, rolling from 100 m at 2 m/s^2, airborne at 75 m/s, then climbing at 2,000 ft a
// minute; a reading a second (the transponder says "in the air" from the lift-off)
{
  const hex = "ge0003", p = A.newPlane(hex), field = 183, vr = (2000 * FT) / 60;
  let upH = null, downAgain = false, lifted = false, v = 5, s = 100, h = 0;
  for (let i = 0; i <= 30 * 120; i++) {
    const t = i / 30, ms = (i * 1000) / 30, dt = 1 / 30;
    if (h <= 0 && v < 75) v += 2 * dt; else { h += vr * dt; v = Math.min(90, v + 0.5 * dt); }
    s += v * dt;
    if (i % 30 === 0) {
      const [lat, lon] = VIE29.at(s);
      A.ingest(p, [hex, "TST3", "A320", "OE-TST", lat, lon, h > 0 ? Math.round((h + field) / FT) : null, Math.round(v / KT), Math.round(VIE29.trk * 10) / 10, h > 0 ? Math.round((vr / FT) * 60) : 0, 0.3, "A3", "", field, 0.3], t, t, ms, apts);
    }
    A.advance(p, t, ms, dt);
    if (!p.pose) continue;
    if (p.pose.h > 0.5) lifted = true;
    if (lifted && upH == null && p.gearDown === false) upH = p.pose.h;
    if (upH != null && p.gearDown === true) downAgain = true;
  }
  check(upH != null && upH >= 30 * FT && upH <= 200 * FT, "take-off: gear up with a positive climb", `at ${ft(upH)}`);
  check(!downAgain, "take-off: not down again in the climb", downAgain ? "came down" : "stayed up");
}
console.log(failed ? `${failed} failed` : "all passed");
Deno.exit(failed ? 1 : 0);
