// What the fly-along strip says the aircraft does (site/app.js airPhase), case by case: on the stand, taxiing, lining
// up, the take-off roll (also with a transponder that says "in the air" on the runway, at the field's height: it said
// "Reiseflug" there), the climb, cruise, descent, approach, the landing roll and a go-around.
//   node scripts/test_fly_phase.mjs
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
const body = /\nfunction airPhase\(s\) \{[\s\S]*?\n\}\n/.exec(src)?.[0];
if (!body) { console.error("airPhase not found in site/app.js"); process.exit(1); }
const airPhase = new Function(`${body}; return airPhase;`)();
let failed = 0;
const check = (want, s, what) => {
  const got = airPhase(s), ok = got === want;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${got}${ok ? "" : ` (want ${want})`}`);
  if (!ok) failed++;
};
check("parked", { ground: true, gs: 0, h: 0 }, "standing at the gate");
check("taxi", { ground: true, gs: 15, h: 0 }, "taxiing");
check("lineup", { ground: true, gs: 6, h: 0, lined: true }, "lining up");
check("takeoff", { ground: true, gs: 60, h: 0, nearFrom: true }, "take-off roll on the ground");
check("takeoff", { ground: true, gs: 25, h: 0, roll: true }, "take-off roll, early, from the ground logic");
check("takeoff", { ground: false, gs: 80, h: 1, vr: 0, nearFrom: true }, "take-off roll, transponder in the air at the field's height");
check("takeoff", { ground: false, gs: 80, h: 0.5, vr: 0 }, "take-off roll, transponder in the air, no route");
check("rollout", { ground: false, gs: 120, h: 0, vr: 0, nearTo: true }, "landing roll at the destination, transponder still in the air");
check("rollout", { ground: true, gs: 100, h: 0, wasAir: true }, "landing roll after flying along");
check("taxi", { ground: true, gs: 20, h: 0, wasAir: true }, "taxiing in after landing");
check("rollout", { ground: true, gs: 90, h: 0, landing: true }, "boarded after touchdown, no route: the map's runway logic says landing");
check("takeoff", { ground: false, gs: 80, h: 0, vr: 0, landing: true, nearFrom: true }, "the runway logic says landing, but it is at its route's start");
check("rollout", { ground: true, gs: 90, h: 0, nearFrom: true, nearTo: true, st: "L" }, "both ends near (a short hop), the relay says landing");
check("takeoff", { ground: true, gs: 90, h: 0, nearFrom: true, nearTo: true }, "both ends near, nothing says landing");
check("climb", { ground: false, gs: 160, h: 8, vr: 2500, nearFrom: true }, "lifting off, climbing fast");
check("climb", { ground: false, gs: 250, h: 2500, vr: 1800 }, "climbing");
check("climb", { ground: false, gs: 250, h: 1500, vr: 0, prev: "climb" }, "levelled off for a while in the climb");
check("cruise", { ground: false, gs: 450, h: 11000, vr: 0, prev: "climb" }, "cruising");
check("descent", { ground: false, gs: 400, h: 9000, vr: -1500 }, "descending");
check("approach", { ground: false, gs: 160, h: 600, vr: -800, nearTo: true }, "descending near the destination");
check("approach", { ground: false, gs: 140, h: 300, vr: -700, st: "L" }, "on final (relay: landing)");
check("approach", { ground: false, gs: 135, h: 8, vr: -400, st: "L" }, "the flare over the threshold");
check("approach", { ground: false, gs: 200, h: 1200, vr: 0, prev: "approach" }, "level on the approach");
check("goaround", { ground: false, gs: 150, h: 200, vr: 1500, goAround: true }, "going around");
check("cruise", { ground: false, gs: 300, h: 3000, vr: 0 }, "level, low, nothing before");
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
