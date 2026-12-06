// Do the trams, buses and U-Bahn trains keep apart? Steps the vehicles' own clock in the browser (no frames drawn,
// ?test hooks of site/vehicles.mjs) over a stretch of the timetable at a few busy places and checks every step:
// the parts of two vehicles at one level (both in a tunnel or both on the street, at the same height) overlapping,
// by class (same direction, opposite, at a terminus, crossing, and at a junction: merge where one comes onto the
// other's track, split where one turns off it) and by kind pair; a vehicle drawn backwards; a step
// faster than its line may go; braking harder than 1.5 m/s² while it waits behind another; how long one waits;
// a bus pulled out to pass that does not come back within 30 s. Then 20 s frame by frame (33 ms) for the gliding
// between the rounds, and two trips of one course put on one spot (a reading) that must not jump onto each other.
// Timetable only (window.__vehPlanOnly): no readings, the same on every run.
//   node scripts/test_spacing.mjs <playwright-core index.mjs> <base url, e.g. http://127.0.0.1:9871> [options]
//     --places wien|london|helsinki|oslo|all or a place's name, comma separated (default wien; the capitals on
//              the world page, port + 1)
//     --minutes 30   sim minutes per place          --step 0.25   seconds per step
//     --json <file>  the full result
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS).
import { launch } from "./browser.mjs";
import { writeFileSync } from "node:fs";

const [pwPath, base, ...rest] = process.argv.slice(2);
const opt = (name, dflt) => { const i = rest.indexOf("--" + name); return i >= 0 ? rest[i + 1] : dflt; };
const minutes = Number(opt("minutes", 30)), step = Number(opt("step", 0.25)), which = opt("places", "wien"), jsonOut = opt("json", null);
const pw = await import(pwPath), chromium = pw.chromium || pw.default?.chromium;
const port = Number(new URL(base).port), world = base.replace(/:(\d+)/, `:${port + 1}`);
// (Wien: the Ring at Schottentor, Praterstern, the bus hub at Floridsdorf; the capitals: their busiest corner. And
// junctions where trams of two lines join one track or cross it: the 1 coming onto the 2's track on the Ring at the
// Parlament (in the afternoon), the 1 crossing the Ring at Schwarzenbergplatz where the 2, D and 71 turn off it; in
// Helsinki the 1, 2, 9 and 10 crossing at Lasipalatsi (the 12 leaving its loop onto the 6's track by the Ateneum is in
// the view at Rautatientori).
// A fourth value: the hour to start at, else 7:30)
const PLACES = {
  wien: [["Schottentor", "/wien", [16.3614, 48.2152]], ["Praterstern", "/wien", [16.3920, 48.2186]], ["Floridsdorf", "/wien", [16.4006, 48.2566]],
         ["Parlament", "/wien", [16.3600, 48.2086], 16.25], ["Schwarzenbergplatz", "/wien", [16.3713, 48.2019]]],
  london: [["Oxford Circus", world + "/london", [-0.1417, 51.5152]]],
  helsinki: [["Rautatientori", world + "/helsinki", [24.9441, 60.1712]], ["Lasipalatsi", world + "/helsinki", [24.9387, 60.1698]]],
  oslo: [["Jernbanetorget", world + "/oslo", [10.7514, 59.9115]]],
};
const places = which === "all" ? Object.values(PLACES).flat() : which.split(",").flatMap((w) => PLACES[w] || Object.values(PLACES).flat().filter(([n]) => n === w));

const browser = await launch(chromium, [port, port + 1]);
const out = { minutes, step, places: [] };
let page = null;
for (const [name, path, centre, hour = 7.5] of places) {
  const url = (path.startsWith("http") ? path : base + path) + "?test";
  // (a page of its own per place: the clock starts at 7:30 again, and a vehicle's clock never runs back)
  {
    await page?.close();
    page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => console.log("pageerror", e.message));
    await page.addInitScript(() => { window.__vehPlanOnly = true; });
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => window.__tv?.map, null, { timeout: 60000 });
  }
  await page.evaluate(([c]) => window.__tv.map.jumpTo({ center: c, zoom: 16, pitch: 0, bearing: 0 }), [centre]);
  await page.waitForFunction(() => window.__vehStep && window.__vehicles, null, { timeout: 60000 });
  // (Monday 7:30, the morning's dense service; the drawing clock on whole milliseconds, so every step of 250 ms is a
  // round: on fractions a step came out a hair short now and then, and a round was skipped)
  await page.evaluate((hour) => { window.__vehClock = { day: 1, sec: hour * 3600 }; window.__vehFreezeAt = Math.round(performance.now()) + 1000; }, hour);
  const t0 = Date.now();
  const r = { name };
  r.main = await run(page, { seconds: minutes * 60, step, warm: 20 });
  r.frames = await run(page, { seconds: 20, step: 0.033, warm: 1, jitter: true });
  r.late = await page.evaluate(lateCase);
  r.wall = Math.round((Date.now() - t0) / 1000);
  r.stats = await page.evaluate(() => { const s = window.__vehStats; return { vehMs: +(s.vehMs / Math.max(1, s.vehN)).toFixed(3), vehMax: +s.vehMax.toFixed(2), rounds: s.vehN, released: s.released, laneMs: window.__vehLaneMs == null ? null : +window.__vehLaneMs.toFixed(1) }; });
  out.places.push(r);
  report(r);
}
await browser.close();
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(out, null, 1));

// the steps, a sim minute per call into the page (each call keeps its state in window.__sp)
async function run(page, o) {
  await page.evaluate((o) => { window.__sp = { o, n: 0, t: 0 }; }, o);
  for (let done = 0; done < o.seconds + o.warm; done += 60) await page.evaluate(simulate, Math.min(60, o.seconds + o.warm - done));
  return page.evaluate(() => window.__sp.res);
}

function simulate(secs) {
  const S = window.__sp, o = S.o;
  const DWELL = { bus: 15, tram: 15, metro: 25, rail: 40 };
  if (!S.res) {
    const c = window.__tv.map.getCenter();
    S.c = [c.lng, c.lat]; S.cam = { center: S.c, zoom: window.__tv.map.getZoom(), pitch: 0, bearing: 0 }; S.kx = 111320 * Math.cos((c.lat * Math.PI) / 180); S.ky = 110540;
    S.prev = new Map(); S.hold = new Map(); S.sideAt = new Map(); S.pat = new Map(); S.seen = new Set();
    S.res = { steps: 0, vehicles: 0, overlap: {}, pairs: {}, examples: {}, back: 0, backMax: 0, fast: 0, fastMax: 0, jumps: 0, decel: 0, decelMax: 0, holdMax: 0, holdMaxKey: null, holdEndMax: 0, decelEx: [], moved: 0, sideLong: 0, jitter: 0, jitterN: 0, maxN: 0 };
    S.pairSet = {};
  }
  const R = S.res, kx = S.kx, ky = S.ky, dt = o.step;
  const pace = (pi, along, kind) => {
    let p = S.pat.get(pi);
    if (!p) S.pat.set(pi, (p = window.__vehPattern(pi)));
    let k = 0; while (k < p.at.length - 2 && p.at[k + 1] <= along) k++;
    const T = p.o[k + 1] - p.o[k], D = k + 1 < p.o.length - 1 ? Math.min(DWELL[kind] || 15, T / 3) : 0;
    return { v: (p.at[k + 1] - p.at[k]) / Math.max(1, T - D), k };
  };
  for (let i = 0; i < secs / dt; i++) {
    // (the map held where it was put: something of the page that moves it, after a quarter of an hour, would make
    // the rounds a second long and the place another)
    const m = window.__tv.map;
    if (m.isMoving() || Math.abs(m.getZoom() - S.cam.zoom) > 0.01 || Math.abs(m.getCenter().lng - S.c[0]) > 1e-6) { m.stop(); m.jumpTo(S.cam); R.moved++; }
    window.__vehClock.sec += dt;
    window.__vehStep(window.__vehFreezeAt + dt * 1000);
    S.t += dt; S.n++;
    if (S.t < o.warm) continue;
    const list = window.__vehicles();
    R.steps++; R.maxN = Math.max(R.maxN, list.length);
    // every part as a box in metres around the place: its middle, its direction, half its length and width
    const boxes = [], grid = new Map();
    list.forEach((v, vi) => {
      if (!S.seen.has(v.key)) { S.seen.add(v.key); R.vehicles++; }
      const parts = window.__vehParts(v.pi, v.key, v.along, v.side);
      for (const p of parts) {
        const bx = (p.bx - S.c[0]) * kx, by = (p.by - S.c[1]) * ky, hl = p.len / 2 - 0.15, hw = p.w / 2 - 0.15;
        const b = { vi, x: bx + p.ux * p.len / 2, y: by + p.uy * p.len / 2, ux: p.ux, uy: p.uy, hl, hw };
        boxes.push(b);
        const g = Math.floor(b.x / 30) + ":" + Math.floor(b.y / 30);
        (grid.get(g) || grid.set(g, []).get(g)).push(b);
      }
    });
    const sat = (a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      for (const [ax, ay] of [[a.ux, a.uy], [-a.uy, a.ux], [b.ux, b.uy], [-b.uy, b.ux]]) {
        const ra = a.hl * Math.abs(a.ux * ax + a.uy * ay) + a.hw * Math.abs(-a.uy * ax + a.ux * ay);
        const rb = b.hl * Math.abs(b.ux * ax + b.uy * ay) + b.hw * Math.abs(-b.uy * ax + b.ux * ay);
        if (Math.abs(dx * ax + dy * ay) > ra + rb) return false;
      }
      return true;
    };
    // two of different courses where one of them is not on the other's course yet (or no more), by the courses, not
    // by the way they point at that moment (one turning in points across the other): "merge" where their courses run
    // on together 30 m ahead of the fronts (one coming onto the other's track, or both onto one), "split" where they
    // came together 30 m behind the rears (one turning off it), else as they point
    const junction = (A, B, dot) => {
      if (A.pi === B.pi || dot < -0.7) return null;
      const on = (V, W, d) => { const [x, y] = window.__vehShape(V.pi, d); return window.__vehOff(W.pi, x, y) < 2.5; };
      if ([-0.5, 0, 0.5].every((f) => on(A, B, A.along + f * A.total) && on(B, A, B.along + f * B.total))) return null;
      if (on(A, B, A.along + A.total / 2 + 30) || on(B, A, B.along + B.total / 2 + 30)) return "merge";
      if (on(A, B, A.along - A.total / 2 - 30) || on(B, A, B.along - B.total / 2 - 30)) return "split";
      return null;
    };
    const hitPairs = new Set();
    for (const a of boxes) {
      const gx = Math.floor(a.x / 30), gy = Math.floor(a.y / 30);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (const b of grid.get(gx + ox + ":" + (gy + oy)) || []) {
        if (b.vi <= a.vi) continue;
        const A = list[a.vi], B = list[b.vi], pk = a.vi + ":" + b.vi;
        if (hitPairs.has(pk) || A.under !== B.under || Math.abs(A.lift - B.lift) > 2) continue;
        if (!sat(a, b)) continue;
        hitPairs.add(pk);
        const dot = A.hd[0] * B.hd[0] + A.hd[1] * B.hd[1];
        const end = (v) => v.along >= v.len - 1 || v.along <= 1;
        const cls = end(A) || end(B) ? "terminus" : junction(A, B, dot) || (dot > 0.7 ? "same" : dot < -0.7 ? "opposite" : "crossing");
        const kinds = [A.kind, B.kind].sort().join("-"), id = cls + " " + kinds;
        R.overlap[id] = (R.overlap[id] || 0) + 1;
        const set = (S.pairSet[id] ||= new Set()), pair = Math.min(A.key, B.key) + "|" + Math.max(A.key, B.key);
        if (!set.has(pair)) {
          set.add(pair); R.pairs[id] = set.size;
          const ex = (R.examples[id] ||= []);
          if (ex.length < 4) ex.push({ t: +S.t.toFixed(2), a: [A.line, A.key, +A.along.toFixed(1), A.raw == null ? null : +A.raw.toFixed(1)], b: [B.line, B.key, +B.along.toFixed(1), B.raw == null ? null : +B.raw.toFixed(1)], at: [+A.x.toFixed(5), +A.y.toFixed(5)] });
        }
      }
    }
    // per vehicle: backwards, too fast, braking while it waits, how long it waits, a bus pulled out to pass
    const now = new Set();
    for (const v of list) {
      now.add(v.key);
      const pr = S.prev.get(v.key);
      // (held back behind another: its round's place short of its own, and the one in front the reason)
      const held = v.capped ?? (v.raw != null && (v.glideTo ?? v.along) < v.raw - 0.5);
      if (pr && pr.pi === v.pi && pr.n === S.n - 1) {
        const d = v.along - pr.along, sp = d / dt;
        if (d < -0.01) { R.back++; R.backMax = Math.max(R.backMax, -d); }
        if (Math.abs(d) >= 60) R.jumps++;
        else {
          const { v: lim, k } = pace(v.pi, v.along, v.kind), over = sp - (1.5 * lim + 2);
          if (over > 0.5) { R.fast++; R.fastMax = Math.max(R.fastMax, +over.toFixed(2)); }
          const vt = v.glideTo != null && pr.to != null ? (v.glideTo - pr.to) / dt : sp;
          if (pr.held && pr.vt != null) { const a = (pr.vt - vt) / dt; if (a > 1.5 + 0.05) { R.decel++; R.decelMax = Math.max(R.decelMax, +a.toFixed(2)); R.decelEx.push([+S.t.toFixed(2), v.line, v.key, +v.along.toFixed(1), +(v.glideTo ?? 0).toFixed(1), +v.raw.toFixed(1), +pr.vt.toFixed(2), +vt.toFixed(2)]); R.decelEx.sort((x, y) => (y[6] - y[7]) - (x[6] - x[7])); R.decelEx.length = Math.min(R.decelEx.length, 6); } }
          if (o.jitter && !held && !pr.held && pr.sp != null && sp > 0.5 && pr.sp > 0.5 && pr.k === k) { R.jitterN++; if (Math.abs(sp - pr.sp) > 1) R.jitter++; }
          S.prev.set(v.key, { pi: v.pi, along: v.along, n: S.n, sp, held, k, to: v.glideTo, vt });
        }
        if (Math.abs(d) >= 60) S.prev.set(v.key, { pi: v.pi, along: v.along, n: S.n, sp: null, held, to: v.glideTo });
      } else S.prev.set(v.key, { pi: v.pi, along: v.along, n: S.n, sp: null, held, to: v.glideTo });
      // (waiting at its terminus or in the queue before it, its own place within 200 m of the end of its course: apart)
      if (held) {
        const h = S.hold.get(v.key) ?? S.t, w = S.t - h, end = v.raw >= v.len - 200;
        S.hold.set(v.key, h);
        if (end && w > R.holdEndMax) R.holdEndMax = +w.toFixed(2);
        if (!end && w > R.holdMax) { R.holdMax = +w.toFixed(2); R.holdMaxKey = v.line + " " + v.key; }
      }
      else S.hold.delete(v.key);
      if (v.side) { const s = S.sideAt.get(v.key) ?? S.t; S.sideAt.set(v.key, s); if (S.t - s > 30) R.sideLong++; }
      else S.sideAt.delete(v.key);
    }
    for (const k of S.hold.keys()) if (!now.has(k)) S.hold.delete(k);
  }
  return R.steps;
}

// two trips of one course, the one behind put (by a reading) on the place of the one ahead: it waits behind it
// instead of jumping onto it
function lateCase() {
  const list = window.__vehicles().filter((v) => !v.under && v.along > 50 && v.along < v.len - 400);
  let pair = null;
  for (const a of list) for (const b of list) if (!pair && a.pi === b.pi && a.key !== b.key && a.along - b.along > 60 && a.along - b.along < 400) pair = [a, b];
  if (!pair) return { skipped: "no two trips of one course in view" };
  const [A, B] = pair, p = window.__vehPattern(A.pi), jA = Math.floor((A.key % 1e6) / 8), jB = Math.floor((B.key % 1e6) / 8);
  window.__vehLate(B.key, p.starts[jA] - p.starts[jB]);
  let overlapSteps = 0, minGap = Infinity, back = 0, last = null, jumped = 0;
  const need = (A.total + B.total) / 2;
  for (let i = 0; i < 80; i++) {
    window.__vehClock.sec += 0.25;
    window.__vehStep(window.__vehFreezeAt + 250);
    const v = window.__vehicles(), a = v.find((x) => x.key === A.key), b = v.find((x) => x.key === B.key);
    if (!a || !b) continue;
    const gap = a.along - b.along - need;
    minGap = Math.min(minGap, gap);
    if (gap < -0.3) overlapSteps++;
    if (last != null && b.along < last - 0.01) back++;
    if (last != null && b.along - last > 20) jumped++;
    last = b.along;
  }
  return { line: A.line, gapBefore: +(A.along - B.along - need).toFixed(1), minGap: +minGap.toFixed(2), overlapSteps, back, jumped };
}

function report(r) {
  const m = r.main;
  console.log(`\n== ${r.name}: ${m.steps} steps, ${m.vehicles} vehicles (at most ${m.maxN} at once), ${r.wall} s`);
  const ids = Object.keys(m.overlap).sort();
  if (!ids.length) console.log("  overlaps: none");
  for (const id of ids) console.log(`  overlap ${id.padEnd(26)} ${String(m.overlap[id]).padStart(6)} pair-steps, ${m.pairs[id]} pairs  e.g. ${JSON.stringify(m.examples[id][0])}`);
  console.log(`  backwards ${m.back} (max ${m.backMax.toFixed(2)} m), too fast ${m.fast} (max +${m.fastMax} m/s), jumps ${m.jumps}, braking > 1.5 m/s² ${m.decel} (max ${m.decelMax}), longest wait ${m.holdMax} s (${m.holdMaxKey}), at a terminus ${m.holdEndMax} s, pulled out > 30 s ${m.sideLong}${m.moved ? `, map put back ${m.moved} times` : ""}`);
  if (m.decelEx.length) console.log(`  hardest braking [t, line, key, along, to, raw, speed before, after] ${JSON.stringify(m.decelEx)}`);
  const f = r.frames, fo = Object.entries(f.overlap).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
  console.log(`  33 ms frames: overlaps ${fo}; backwards ${f.back}; speed steps > 1 m/s ${f.jitter} of ${f.jitterN}`);
  console.log(`  reading puts one on another: ${JSON.stringify(r.late)}`);
  console.log(`  vehicles() ${r.stats.vehMs} ms a round on average (max ${r.stats.vehMax}, ${r.stats.rounds} rounds); released after waiting ${r.stats.released ?? "-"}; lane grid ${r.stats.laneMs ?? "-"} ms`);
}
