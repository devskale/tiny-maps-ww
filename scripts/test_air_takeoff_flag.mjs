// A take-off roll whose transponder already says "in the air" (some switch over as the roll begins): Vienna's runway 29
// at the field's height, level, 80 kt then faster, played through the page's own code (site/aircraft.mjs), no browser.
// With the route the relay worked out starting at LOWW the runway logic must take it as a take-off ("to"), never a
// landing ("app" or "out"); with LOWW as the route's end, or with no route, the readings decide as before (a landing).
//   deno run -A scripts/test_air_takeoff_flag.mjs
const A = await import(new URL("../site/aircraft.mjs", import.meta.url).href);
const RUNWAYS = (await import(new URL("../site/runways.mjs", import.meta.url).href)).default;
const apts = A.prepareRunways(RUNWAYS), R = Math.PI / 180;
// runway 29: from its threshold (48.109068, 16.575623) towards 11's (48.122823, 16.533328)
const a0 = [48.109068, 16.575623], a1 = [48.122823, 16.533328], kx = 111320 * Math.cos(a0[0] * R), ky = 111320;
const L = Math.hypot((a1[1] - a0[1]) * kx, (a1[0] - a0[0]) * ky), ue = ((a1[1] - a0[1]) * kx) / L, un = ((a1[0] - a0[0]) * ky) / L;
const trk = ((Math.atan2(ue, un) / R) + 360) % 360;
function run(rt) {
  const p = A.newPlane("bc0101"), modes = new Set();
  let s = 100, v = 80 * 0.5144;
  for (let t = 0; t <= 24; t += 1) {
    const lat = a0[0] + (s * un) / ky, lon = a0[1] + (s * ue) / kx;
    const row = ["bc0101", "TVF46MC", "B738", "F-HTVA", lat, lon, 600, Math.round(v / 0.5144), Math.round(trk * 10) / 10, 0, 0.3, "A3", "", 183, 0.3];
    if (rt) p.rt = rt;
    A.ingest(p, row, t, t, t * 1000, apts);
    for (let k = 1; k <= 10; k++) { A.advance(p, t + k / 10, (t + k / 10) * 1000, 0.1); if (p.rw?.target) modes.add(p.rw.mode); }
    s += v; v += 1.2;
  }
  return [...modes];
}
let failed = 0;
const check = (ok, what, detail) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${detail}`); if (!ok) failed++; };
const withRoute = run("LOWW-LFPO"), atEnd = run("LFPO-LOWW"), none = run(null);
check(withRoute.includes("to") && !withRoute.includes("app") && !withRoute.includes("out"), "route from LOWW: a take-off", withRoute.join(","));
check(!atEnd.includes("to"), "route to LOWW: the readings decide (no take-off forced)", atEnd.join(","));
check(!none.includes("to"), "no route: the readings decide as before", none.join(","));
console.log(failed ? `${failed} failed` : "all passed");
Deno.exit(failed ? 1 : 0);
