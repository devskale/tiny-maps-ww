// Aircraft on the ground at a real airport, on a real recording of adsb.fi answers (one JSON answer a line, as
// scripts record them: { now, ac }), played through the page's own code (site/aircraft.mjs and site/ground.mjs) at
// 10 frames a second, no browser. Measured against the readings themselves, not against the code's own guesses:
// - off the network: how far a drawn aircraft on the ground is from the nearest taxiway, taxilane or runway line
// - per new ground reading (moving), where the aircraft was drawn at that reading's time: within 30 m of it, or
//   behind it on its way (it gets there later), or past it (it was there earlier: an overshoot), or neither (it took
//   a way the reading contradicts: a wrong branch)
// - stopping: the first standing reading after moving; how far the drawn aircraft rolls past that place
// - back and forth: a half second's move against the one before on the ground
// - its taxi speed and how fast its heading turns; pushback (moving against the reported heading at a stand)
// - the route ribbon (the flown part, see site/aircraft.mjs flown()): how far its points lie from where the aircraft
//   was drawn, sideways and in height, and whether any lies ahead of it
//   deno run -A scripts/test_air_real.mjs REC.jsonl ICAO [--site DIR] [--sheets DIR] [--label NAME]
import { normalise } from "../relay/air.mjs";
import AIRPORTS from "../relay/airports.json" with { type: "json" };

const args = Deno.args, opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const [REC, ICAO] = args, TRACE = Deno.env.get("TRACE");
if (TRACE) globalThis.__grDebug = 1;
const RENEW = Number(Deno.env.get("RENEW") || 0);
const SITE = new URL(opt("--site", new URL("../site/", import.meta.url).pathname).replace(/\/?$/, "/"), "file:///");
const A = await import(new URL("aircraft.mjs", SITE).href), GR = await import(new URL("ground.mjs", SITE).href);
const RUNWAYS = (await import(new URL("runways.mjs", SITE).href)).default;
const R = Math.PI / 180, FT = 0.3048, label = opt("--label", "");
const apts = A.prepareRunways(RUNWAYS), AP = AIRPORTS.find((a) => a.icao === ICAO), fieldM = Math.round(AP.ft * FT);
const json = JSON.parse(Deno.readTextFileSync(new URL(`taxiways/${ICAO}.json`, new URL("data/", SITE))));
const ground = GR.createGround(() => json);
A.useGround(ground);
ground.graphOf(ICAO);
await new Promise((r) => setTimeout(r, 20));
// (the network as this checkout reads it, with what each edge is, for judging either version)
const G = (await import("../site/ground.mjs")).buildGraph(json);
const xy = (lat, lon) => [(lon - G.lon) * G.kx, (lat - G.lat) * 111320];
const mx = (L) => L.reduce((a, b) => Math.max(a, b), 0);
const f1 = (v) => v.toFixed(1);
let corners = 0;
const cornerAt = [];
const crab = [], radD = [], radR = [];
let cruiseDly = 0, airJumps = 0, gearFlips = 0;
const airJumpAt = [], gearAt = [];
const pct = (L, q) => { if (!L.length) return 0; const s = [...L].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
function nearestEdge(x, y) {
  let bd = Infinity;
  for (let i = Math.floor((x - 200) / G.C); i <= Math.floor((x + 200) / G.C); i++) for (let k = Math.floor((y - 200) / G.C); k <= Math.floor((y + 200) / G.C); k++)
    for (const id of G.grid.get(i + ":" + k) || []) {
      const e = G.edges[id], ax = G.x[e.a], ay = G.y[e.a], t = Math.max(0, Math.min(1, ((x - ax) * e.ux + (y - ay) * e.uy) / e.len));
      const d = Math.hypot(x - ax - e.ux * e.len * t, y - ay - e.uy * e.len * t);
      if (d < bd) { bd = d; nearestEdge.id = id; }
    }
  return bd;
}

const frames = Deno.readTextFileSync(REC).split("\n").filter(Boolean).map((l) => JSON.parse(l)).map((j) => ({ t: j.now / 1000, ac: j.ac || [] })).sort((a, b) => a.t - b.t);
const T0 = frames[0].t, planes = new Map(), D = new Map();
// (per aircraft: its drawn way [T, x, y, h, hdg, v, on the network], its ground readings [t0, x, y, gs (m/s), heading],
// the relay's trail as the relay keeps it)
const data = (hex) => D.get(hex) || D.set(hex, { hist: [], reads: [], trail: [], ribbon: [], pushes: 0 }).get(hex);
let T = T0, frames10 = 0;
const step = 0.1;
function stepTo(Tf) {
  while (T + step <= Tf + 1e-9) {
    T += step; frames10++;
    for (const [hex, p] of planes) {
      A.advance(p, T, (T - T0) * 1000, step);
      if (!p.pose) continue;
      if (p.pose.h > 3000) cruiseDly = Math.max(cruiseDly, p.dly || 0);
      // (in the air: a frame's step over twice its speed and 30 m more, a jump; the gear going down again while
      // climbing after it had gone up)
      {
        const pv = p.__prev, [x1, y1] = xy(p.pose.lat, p.pose.lon);
        if (pv && p.pose.h > 3 && Math.hypot(x1 - pv[0], y1 - pv[1], p.pose.h - pv[2]) > 2 * Math.max(p.vh || 0, 30) * step + 30) { airJumps++; airJumpAt.push(`${hex}@${(T - T0).toFixed(0)}`); }
        if (pv && pv[3] === false && p.gearDown === true && p.pose.h > 30 && (p.vz ?? 0) > -1) { gearFlips++; gearAt.push(`${hex}@${(T - T0).toFixed(0)}`); }
        p.__prev = [x1, y1, p.pose.h, p.gearDown];
      }
      if (Deno.env.get("PEEK") === hex + "@" + Math.round((T - T0) * 10)) { const g = p.gr, [x, y] = xy(p.pose.lat, p.pose.lon); console.log("peek", x.toFixed(0), y.toFixed(0), JSON.stringify({ why: p.grWhy, rw: p.rw && { mode: p.rw.mode, K: p.rw.K, lnd: p.rw.landed, x: p.fol?.x, s: p.fol?.s, v: p.fol?.v }, dly: p.dly, h: p.pose?.h, gt: p.grTouch && p.grTouch - T0, gr: g?.active && { pts: g.path.pts.map((q) => q.map(Math.round)), keys: g.keys.map((k) => [+(k.t - T0).toFixed(1), Math.round(k.s), +k.v.toFixed(1), k.rev ? 1 : 0]), tau: g.tau - T0, ox: g.ox, oy: g.oy, oAt: g.oAt, s: g.s, x: g.x, y: g.y } })); }
      if (TRACE === hex && frames10 % 10 === 0 && p.gr?.active && p.gr.dbg) { const g = p.gr; console.log("   ", (T - T0).toFixed(0), `s ${g.s.toFixed(0)} sT ${g.dbg.sT.toFixed(0)} sTo ${g.sTo.toFixed(0)} v ${g.v.toFixed(1)} gs ${g.gs.toFixed(1)} fork ${g.dbg.fork < 1e9 ? g.dbg.fork.toFixed(0) : "-"} stop ${g.dbg.stopAt < 1e9 ? g.dbg.stopAt.toFixed(0) : "-"} len ${g.path.len.toFixed(0)}`); }
      const [x, y] = xy(p.pose.lat, p.pose.lon);
      if (Math.hypot(x, y) > 25000 || p.pose.h > 1500) continue;
      const d = data(hex);
      // (pushed back: the drawn segment's key, or the older version's flag; the delay the newer version keeps)
      const rev = p.gr?.active ? (p.gr.reverse || p.gr.keys?.[Math.min(p.gr.keys.length - 1, (p.gr.ki ?? 0) + 1)]?.rev) : false;
      d.hist.push([T, x, y, p.pose.h, p.hdg, p.gr?.active ? p.gr.v : p.vh, p.gr?.active ? 1 : 0, rev ? 1 : 0, (p.dly || 0) + (ground.delay ? ground.delay(p, T) : 0), p.gearDown, p.vzS ?? 0, p.rw?.target ? p.rw.mode : "-"]);
      // (the ribbon every 5 s while low near the airport)
      if (frames10 % 50 === 0 && p.pose.h < 400) d.ribbon.push({ T, pts: ribbonOf(p, d.trail) });
    }
  }
}
// the flown part of the route as the page draws it: site/aircraft.mjs flown() when it has one, else as before (the
// relay's trail, then this page's readings, then where it is drawn)
function ribbonOf(p, trail) {
  if (A.flown) return A.flown(p, trail).map((q) => [...xy(q.lat, q.lon), q.h]);
  const mine = p.trail || [], first = mine.length ? mine[0][0] : Infinity;
  const pts = trail.filter((q) => q[0] < first - 2).map((q) => [...xy(q[1], q[2]), q[3] ? Math.max(0, q[3] * FT - fieldM) : 0]);
  for (const q of mine) pts.push([...xy(q[1], q[2]), q[3]]);
  pts.push([...xy(p.pose.lat, p.pose.lon), p.pose.h]);
  return pts;
}
// (the page opens a little after the recording starts: the relay's trail from before is what it gets then)
const pageOpen = T0 + 120;
// (the relay's store: an aircraft's last reading, kept 90 s on the ground; one older than 15 s is sent as the relay
// sends it, "moved on" to now: the same place, the age 0, its real age in the last column)
const store = new Map();
for (const f of frames) {
  stepTo(f.t);
  for (const raw of f.ac) {
    const a = normalise(raw, f.t, "adsbfi");
    if (a && !(store.get(a.hex)?.pt > a.pt)) store.set(a.hex, a);
  }
  for (const [hex0, a] of store) {
    const age = f.t - a.pt, d = data(a.hex);
    if (age > (a.ground ? 90 : 15)) { if (age > 300) store.delete(hex0); continue; }
    const carried = age > 15;
    // (the relay's trail, as relay/air.mjs keeps it)
    const lt = d.trail.at(-1);
    if ((!lt || a.pt - lt[0] >= 8) && (!lt || lt[1] !== a.lat || lt[2] !== a.lon)) d.trail.push([Math.round(a.pt), Math.round(a.lat * 1e5) / 1e5, Math.round(a.lon * 1e5) / 1e5, a.ground ? 0 : Math.round(a.alt ?? 0)]);
    if (f.t < pageOpen) continue;
    let p = planes.get(a.hex);
    if (!p) { p = A.newPlane(a.hex); planes.set(a.hex, p); }
    // (RENEW=s: the aircraft dropped and taken in afresh s seconds after its lift-off, as the page does after misses)
    if (RENEW && d.liftR && !d.renewed && a.pt - d.liftR[0] > RENEW) { d.renewed = true; p = A.newPlane(a.hex); planes.set(a.hex, p); }
    const row = [a.hex, a.cs, a.t, a.r, Math.round(a.lat * 1e5) / 1e5, Math.round(a.lon * 1e5) / 1e5, a.ground ? null : a.alt == null ? null : Math.round(a.alt),
      a.gs == null ? null : Math.round(a.gs), a.trk == null ? null : Math.round(a.trk * 10) / 10, a.vr == null ? null : Math.round(a.vr), carried ? 0 : Math.round(age * 100) / 100, a.cls, "", fieldM, Math.round(age * 10) / 10];
    // (where the readings first say "in the air" after the ground: the real lift-off, give or take a reading)
    if (!a.ground && d.lastGround && !d.liftR) { const [x, y] = xy(a.lat, a.lon); d.liftR = [a.pt, x, y]; }
    if (a.ground) d.lastGround = true;
    const fresh = A.ingest(p, row, f.t, f.t, (f.t - T0) * 1000, apts);
    if (fresh && !carried) { const [x, y] = xy(a.lat, a.lon); (d.allReads ||= []).push([a.pt, x, y]); }
    if (fresh && a.ground && !carried) { const [x, y] = xy(a.lat, a.lon); d.reads.push([a.pt, x, y, (a.gs || 0) * 0.5144, a.trk]); }
    if (fresh && TRACE === a.hex && p.pose) {
      const g = p.gr, [x, y] = xy(a.lat, a.lon), [px, py] = xy(p.pose.lat, p.pose.lon), lk = g?.keys?.at(-1);
      console.log((f.t - T0).toFixed(1), "age", age.toFixed(1), "gs", ((a.gs || 0) * 0.5144).toFixed(1), "trk", a.trk, a.ground ? "ground" : "air", "| drawn off", Math.hypot(x - px, y - py).toFixed(0), "| gr", g?.active ? `s ${g.s.toFixed(0)}/${g.path.len.toFixed(0)} v ${g.v.toFixed(1)} delay ${(f.t - g.tau).toFixed(1)} keys ${g.keys.length} last ${(lk.t - T0).toFixed(1)} s ${lk.s.toFixed(0)} v ${lk.v.toFixed(1)} roll ${!!g.roll} catch ${!!g.catchUp}` : "off", "rw", p.rw?.mode ?? "-", JSON.stringify(p.grWhy || {}));
    }
  }
}

// the drawn place at time t (from the history), or null
function drawnAt(h, t) {
  if (!h.length || t < h[0][0] || t > h.at(-1)[0]) return null;
  let lo = 0, hi = h.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (h[m][0] <= t) lo = m; else hi = m; }
  return h[lo];
}
// the nearest point of the drawn way between t0 and t1 to (x, y): its distance and index
function nearestOn(h, x, y, t0, t1) {
  let best = { d: Infinity, i: -1 };
  for (let i = 0; i < h.length; i++) { if (h[i][0] < t0 || h[i][0] > t1) continue; const d = Math.hypot(h[i][1] - x, h[i][2] - y); if (d < best.d) best = { d, i }; }
  return best;
}
const off = [], spd = [], turnRate = [], stopOver = [], lagD = [], wrong = [], past = [], ribbonSide = [], ribbonUp = [], sheets = [];
const tkoLines = [], tkoX = [], tkoSink = [];
const rollLines = [], exitDiff = [], delayLines = [], finalLines = [], finX = [], finH = [], finC = [], finO = [], finCr = [];

// (how far a place is from the nearest runway)
const rwOff = (x, y) => { let bd = Infinity; for (const e of G.edges) if (e.k === 2) { const ax = G.x[e.a], ay = G.y[e.a], t = Math.max(0, Math.min(1, ((x - ax) * e.ux + (y - ay) * e.uy) / e.len)); bd = Math.min(bd, Math.hypot(x - ax - e.ux * e.len * t, y - ay - e.uy * e.len * t)); } return bd; };
const bfAt = [], allD = [], landAt = [], passD = [], unshownAt = [], liftA = [], touchA = [];
let unshown = 0, holds = 0, maxDelay = 0, netMax = 0, netAt = "";
const holdAt = [], delays = [];
let landings = 0, landUturn = 0, landBack = 0;
let groundM = 0, exitM = 0, unconfirmedM = 0, rwM = 0, unconfirmedRw = 0;
let nOk = 0, nBehind = 0, nPast = 0, nWrong = 0, backForth = 0, ribbonAhead = 0, ribbonN = 0, pushes = 0, pushDrawn = 0, nStops = 0;
const spins = [], gearAfterLift = [], gearUpTouch = [];
let liftN = 0, touchN = 0;
for (const [hex, d] of D) {
  const h = d.hist;
  if (Deno.env.get("DUMP")?.startsWith(hex)) { const [, a0, a1] = Deno.env.get("DUMP").split(":").map(Number); for (let i = 0; i < h.length; i += Number(Deno.env.get("DSTEP") || 5)) if (h[i][0] - T0 >= a0 && h[i][0] - T0 <= a1) console.log("  dump", (h[i][0] - T0).toFixed(1), h[i][1].toFixed(1), h[i][2].toFixed(1), "v", (h[i][5] || 0).toFixed(1), "h", h[i][3].toFixed(0), "hdg", h[i][4].toFixed(0), "gr", h[i][6], "delay", (h[i][8] || 0).toFixed(1), "gear", h[i][9], h[i][11]); }
  if (h.length < 20) continue;
  // the gear after lift-off: commands down (up to down) within 5 minutes of a drawn lift-off (on the ground before,
  // over 0.5 m after), with the height, smoothed climb and runway mode at that moment
  for (let i = 1; i < h.length; i++) {
    // (and at a drawn touchdown the gear down)
    if (h[i][3] <= 0.5 && h[i - 1][3] > 0.5) { touchN++; if (h[i - 1][9] !== true) gearUpTouch.push(`${hex}@${(h[i][0] - T0).toFixed(0)}`); }
    if (!(h[i][3] > 0.5 && h[i - 1][3] <= 0.5)) continue;
    liftN++;
    for (let k = i + 1; k < h.length && h[k][0] - h[i][0] < 300; k++) {
      if (h[k][3] <= 0.5) break;
      if (h[k][9] === true && h[k - 1][9] === false) gearAfterLift.push(`${hex}@${(h[k][0] - T0).toFixed(0)}:h${Math.round(h[k][3])}:vz${h[k][10].toFixed(1)}:${h[k][11]}`);
    }
  }
  // spinning on the ground: the drawn heading turning over 270 degrees within 60 s while the place moves under 30 m
  // net (start to end of the minute), on the ground; counted once a minute per aircraft
  {
    const tc = [0];
    for (let i = 1; i < h.length; i++) tc.push(tc[i - 1] + (h[i][3] < 0.5 && h[i - 1][3] < 0.5 ? Math.abs(wrap(h[i][4] - h[i - 1][4])) : 0));
    let j = 0, lastAt = -1e9;
    for (let i = 1; i < h.length; i++) {
      while (h[i][0] - h[j][0] > 60) j++;
      if (h[i][0] - lastAt < 60) continue;
      if (tc[i] - tc[j] > 270 && Math.hypot(h[i][1] - h[j][1], h[i][2] - h[j][2]) < 30) { spins.push(`${hex}@${(h[j][0] - T0).toFixed(0)}:${Math.round(tc[i] - tc[j])}`); lastAt = h[i][0]; }
    }
  }
  const cum = [0];
  for (let i = 1; i < h.length; i++) cum.push(cum[i - 1] + Math.hypot(h[i][1] - h[i - 1][1], h[i][2] - h[i - 1][2]));
  let moved = 0;
  for (let i = 1; i < h.length; i++) {
    const q = h[i], o = h[i - 1];
    if (q[3] > 0.5) continue;
    off.push(nearestEdge(q[1], q[2]));
    const v = Math.hypot(q[1] - o[1], q[2] - o[2]) / step;
    // (on a way off or onto a runway, or on a runway, where no reading within 20 s lies within 30 m: a way it took
    // that the readings do not show)
    if (v > 0.5 && v < 25) {
      groundM += v * step;
      const c = G.cls[nearestEdge.id];
      if (c === 2 || c === 3) {
        if (c === 2) exitM += v * step; else rwM += v * step;
        // (readings lie further apart the faster it goes)
        if (!d.reads.some((r) => Math.abs(r[0] - q[0]) < 20 && Math.hypot(r[1] - q[1], r[2] - q[2]) < 30 + 2.5 * v)) { if (c === 2) unconfirmedM += v * step; else unconfirmedRw += v * step; }
      }
    }
    if (q[6] && i >= 5 && h[i - 5][6]) { const vv = Math.hypot(q[1] - h[i - 5][1], q[2] - h[i - 5][2]) / (5 * step); if (vv > netMax) { netMax = vv; netAt = `${hex}@${(q[0] - T0).toFixed(1)}`; } }
    if (v > 1 && v < 25) { spd.push(v); turnRate.push(Math.abs(wrap(q[4] - o[4])) / step); moved += v * step; }
    // (on the network, moving: the way's corners (its direction over one step against the step before, over 10
    // degrees), the nose against the way it moves (crab), and the radius of the turn it is drawn in)
    if (q[6] && o[6] && i >= 2 && h[i - 2][6] && v > 1 && v < 25) {
      const p2 = h[i - 2], d1 = Math.atan2(o[1] - p2[1], o[2] - p2[2]) / R, d2 = Math.atan2(q[1] - o[1], q[2] - o[2]) / R, turn = Math.abs(wrap(d2 - d1));
      if (Math.hypot(o[1] - p2[1], o[2] - p2[2]) > 0.05) {
        if (turn > 10) { corners++; if (cornerAt.length < 400) cornerAt.push(`${hex}@${(q[0] - T0).toFixed(1)}:${Math.round(turn)}:${v.toFixed(0)}${q[7] ? "r" : ""}`); }
        if (!q[7]) { crab.push(Math.abs(wrap(q[4] - d2))); if (Deno.env.get("CRAB") && Math.abs(wrap(q[4] - d2)) > 30) console.log("  crab", hex, (q[0] - T0).toFixed(1), Math.round(wrap(q[4] - d2)), v.toFixed(1)); }
        if (i >= 10 && h[i - 10][6]) {
          const a0 = h[i - 10], a1 = h[i - 9], ang = Math.abs(wrap(d2 - Math.atan2(a1[1] - a0[1], a1[2] - a0[2]) / R));
          if (ang > 3) radD.push((v * 0.9) / (ang * R));
        }
      }
    }
    if (TRACE === "turns" && v > 1 && v < 25 && Math.abs(wrap(q[4] - o[4])) / step > 100) console.log("   turn", hex, (q[0] - T0).toFixed(1), o[4].toFixed(0), "->", q[4].toFixed(0), "v", v.toFixed(1), "gr", q[6], "rev", q[7]);
  }
  // back and forth: every half second on the ground, a move of over a metre against the one before
  let win = null, winD = null;
  for (let i = 0; i < h.length; i += 5) {
    const q = h[i];
    if (q[3] > 0.5) { win = null; winD = null; continue; }
    if (win) {
      const dx = q[1] - win[1], dy = q[2] - win[2], m = Math.hypot(dx, dy);
      if (m > 1) { if (winD && (dx * winD[0] + dy * winD[1]) / (m * Math.hypot(winD[0], winD[1])) < -0.5 && !q[7]) { backForth++; bfAt.push(`${hex}@${(q[0] - T0).toFixed(0)}`); } winD = [dx, dy]; }
    }
    win = q;
  }
  // every moving ground reading: how near the drawn way (over 30 s before to 90 s after it) comes to it; and the
  // drawn way's stretches over 30 m long that no reading within 60 s lies near (a way the data does not show)
  for (const r of d.reads) {
    if (r[3] < 1.5 || r[3] > 18 || r[0] < h[0][0] + 20 || r[0] > h.at(-1)[0] - 90) continue;
    passD.push(nearestOn(h, r[1], r[2], r[0] - 30, r[0] + 90).d);
  }
  let run = 0;
  for (let i = 1; i < h.length; i++) {
    const q = h[i], o = h[i - 1], v = Math.hypot(q[1] - o[1], q[2] - o[2]) / step;
    if (q[3] > 0.5 || v < 0.5 || v > 25) { run = 0; continue; }
    const tq = q[0] - (q[8] || 0);
    const near = d.reads.some((r) => Math.abs(r[0] - tq) < 60 && Math.hypot(r[1] - q[1], r[2] - q[2]) < 30 + 2.5 * v);
    if (near) { run = 0; continue; }
    run += v * step;
    if (run >= 30 && run - v * step < 30) { unshown++; unshownAt.push(`${hex}@${(q[0] - T0).toFixed(0)}`); }
  }
  // holds: drawn standing for a second or more while the readings at the drawn time show it moving
  for (let i = 10, held = 0; i < h.length; i++) {
    const q = h[i], o = h[i - 10], v = Math.hypot(q[1] - o[1], q[2] - o[2]);
    if (q[3] > 0.5) { held = 0; continue; }
    const tq = q[0] - (q[8] || 0), mv = d.reads.some((r) => Math.abs(r[0] - tq) < 6 && r[3] > 2);
    if (v < 0.3 && mv) { if (!held) { holds++; holdAt.push(`${hex}@${(q[0] - T0).toFixed(0)}`); } held = 1; } else held = 0;
    if (v > 0.05) { maxDelay = Math.max(maxDelay, q[8] || 0); delays.push(q[8] || 0); }
  }
  // the switches between air and ground: the largest acceleration drawn (over half seconds, height too) within 15 s
  for (let i = 1; i < h.length; i++) {
    if ((h[i][3] > 0.5) === (h[i - 1][3] > 0.5)) continue;
    const kind = h[i][3] > 0.5 ? "lift" : "touch";
    let amax = 0, amaxAt = null;
    for (let k = i - 150; k <= i + 150; k++) {
      if (k < 10 || k + 5 >= h.length) continue;
      const a = h[k - 5], b0 = h[k], c = h[k + 5], va = [(b0[1] - a[1]) / 0.5, (b0[2] - a[2]) / 0.5, (b0[3] - a[3]) / 0.5], vc = [(c[1] - b0[1]) / 0.5, (c[2] - b0[2]) / 0.5, (c[3] - b0[3]) / 0.5];
      const acc2 = Math.hypot(vc[0] - va[0], vc[1] - va[1], vc[2] - va[2]) / 0.5;
      if (acc2 > amax) { amax = acc2; amaxAt = [(b0[0] - T0).toFixed(1), (vc[0] - va[0]).toFixed(1), (vc[1] - va[1]).toFixed(1), (vc[2] - va[2]).toFixed(1)]; }
    }
    (kind === "lift" ? liftA : touchA).push(amax);
    if (Deno.env.get("ACC") && amax > +(Deno.env.get("ACCMIN") || 10)) console.log("  acc", kind, hex, amax.toFixed(1), amaxAt?.join(" "));
    const dl = h[i][8] || 0, later = (s) => h.find((q) => q[0] >= h[i][0] + s)?.[8];
    if (kind === "lift") {
      // the take-off: on the runway it lifted off from, the drawn place's distance off the centreline from 50 m after
      // it came onto the runway to the lift-off, and where it stood lined up
      const toLL = (q) => [G.lat + q[2] / 111320, G.lon + q[1] / G.kx];
      let rw = null;
      const [la0, lo0] = toLL(h[i]);
      for (const ap of apts) for (const r of ap.dirs) {
        const e = (lo0 - ap.lon) * ap.kx - r.ax, n = (la0 - ap.lat) * ap.ky - r.ay, sA = e * r.ux + n * r.uy, xA = e * r.vx + n * r.vy;
        if (Math.abs(xA) < r.w / 2 + 40 && sA > 0 && sA < r.L + 500 && Math.abs(wrap(h[i][4] - r.hd)) < 30) rw = { ap, r };
      }
      if (rw) {
        const { ap, r } = rw, fr = (q) => { const [la, lo] = toLL(q), e = (lo - ap.lon) * ap.kx - r.ax, n = (la - ap.lat) * ap.ky - r.ay; return [e * r.ux + n * r.uy, e * r.vx + n * r.vy]; };
        let k0 = i;
        while (k0 > 0 && h[k0 - 1][3] < 0.5) { const [, xA] = fr(h[k0 - 1]); if (Math.abs(xA) > r.w / 2 + 5) break; k0--; }
        const sIn = fr(h[k0])[0];
        let mxX = 0, lineX = null;
        for (let k = k0; k < i; k++) {
          const [sA, xA] = fr(h[k]);
          if (sA - sIn > 50) mxX = Math.max(mxX, Math.abs(xA));
          if (lineX == null && k > k0 + 5 && Math.hypot(h[k][1] - h[k - 5][1], h[k][2] - h[k - 5][2]) < 0.2 && sA - sIn > 10) lineX = xA;
        }
        tkoX.push(mxX);
        // (sinking after lift-off: frames in the first 60 s where the drawn height goes down by over 5 cm, until it is
        // 300 m up or on an approach again)
        let sink = 0, deep = 0;
        for (let k = i + 1; k < h.length && h[k][0] < h[i][0] + 60 && h[k][3] < 300; k++) if (h[k][3] < h[k - 1][3] - 0.05) { sink++; deep = Math.max(deep, h[k - 1][3] - h[k][3]); }
        tkoSink.push(sink);
        if (Deno.env.get("TKO") === hex) for (let k = k0; k < i; k += 5) { const [sA, xA] = fr(h[k]); console.log("  tko", (h[k][0] - T0).toFixed(1), Math.round(sA - sIn), xA.toFixed(1), "hdg-rw", wrap(h[k][4] - r.hd).toFixed(1), "gr", h[k][6], "v", Math.hypot(h[k][1] - h[Math.max(0, k - 5)][1], h[k][2] - h[Math.max(0, k - 5)][2]).toFixed(1)); }
        tkoLines.push(`   take-off ${hex} ${ap.icao} ${r.ref} at ${(h[i][0] - T0).toFixed(0)} s: onto the runway ${Math.round(sIn)} m past its start, off the centreline from 50 m on max ${mxX.toFixed(1)} m${lineX == null ? "" : ", lined up " + lineX.toFixed(1) + " m off"}, sinking frames after lift-off ${sink} (deepest step ${deep.toFixed(2)} m)`);
      }
      const lr = d.liftR, off = lr ? Math.hypot(h[i][1] - lr[1], h[i][2] - lr[2]) : null;
      delayLines.push(`   lift-off ${hex} at ${(h[i][0] - T0).toFixed(0)} s: delay ${f1(dl)} s, 30 s on ${f1(later(30) ?? NaN)}, 60 s on ${f1(later(60) ?? NaN)}; ${off == null ? "" : "drawn lift-off " + Math.round(off) + " m from the readings' first in the air"}`);
    } else delayLines.push(`   touchdown ${hex} at ${(h[i][0] - T0).toFixed(0)} s: delay ${f1(dl)} s, 30 s on ${f1(later(30) ?? NaN)}, 60 s on ${f1(later(60) ?? NaN)}`);
  }
  // the readings, judged against the drawn way
  // (not the first 10 s it is drawn, nor the last 90 s: what comes after a reading decides how it is judged)
  const R_ = d.reads.filter((r) => r[0] > h[0][0] + 10 && r[0] < h.at(-1)[0] - 90);
  for (let k = 0; k < R_.length; k++) {
    const [t0, x, y, gs] = R_[k], q = drawnAt(h, t0);
    if (!q || q[3] > 0.5) continue;
    const dd = Math.hypot(q[1] - x, q[2] - y);
    if (gs > 1.5 && gs < 18) {
      allD.push(dd);
      if (TRACE === hex) console.log("  at", (t0 - T0).toFixed(1), "drawn", dd.toFixed(0), "m from the reading", gs.toFixed(1), "m/s", (q[0] - T0).toFixed(1), q[1].toFixed(0), q[2].toFixed(0), x.toFixed(0), y.toFixed(0));
      if (dd <= 30) { nOk++; continue; }
      const fut = nearestOn(h, x, y, t0, t0 + 90), was = nearestOn(h, x, y, t0 - 120, t0 - 0.5);
      if (fut.d < 30 && (was.d >= 30 || fut.d <= was.d)) { nBehind++; lagD.push(cum[fut.i] - cum[h.indexOf(q)]); }
      else if (was.d < 30) { nPast++; past.push(cum[h.indexOf(q)] - cum[was.i]); }
      else { nWrong++; wrong.push({ hex, t: t0 - T0, d: dd }); }
    }
    // stopping: the first standing reading after moving ones
    if (gs < 0.6 && k > 0 && R_[k - 1][3] > 2) {
      const next = R_.slice(k + 1).find((r) => r[3] > 1.5), tEnd = next ? next[0] : t0 + 60;
      const at = nearestOn(h, x, y, t0 - 120, tEnd);
      if (at.d > 40) continue;
      let over = 0;
      for (let i = at.i; i < h.length && h[i][0] <= tEnd; i++) over = Math.max(over, cum[i] - cum[at.i]);
      stopOver.push(over); nStops++;
      if (over > 60) sheets.push({ hex, why: `overshoot ${over.toFixed(0)} m at ${(t0 - T0).toFixed(0)} s`, t: t0 });
    }
  }
  // pushback in the readings: slow, moving against the heading it reports, from standing
  for (let k = 1; k < R_.length; k++) {
    const [t0, x, y, gs, hd] = R_[k], [, x0, y0, gs0] = R_[k - 1], m = Math.hypot(x - x0, y - y0);
    if (gs > 0.4 && gs < 4 && gs0 < 0.6 && m > 4 && hd != null && Math.abs(wrap((Math.atan2(x - x0, y - y0) / R) - hd)) > 120) {
      pushes++;
      const q = drawnAt(h, t0 + 10);
      if (q?.[7]) pushDrawn++;
      sheets.push({ hex, why: `pushback at ${(t0 - T0).toFixed(0)} s${q?.[7] ? " (drawn tail first)" : ""}`, t: t0 });
      if (args.includes("--wrong")) console.log("   pushback", hex, (t0 - T0).toFixed(0), q?.[7] ? "drawn tail first" : "drawn nose first");
      break;
    }
  }
  for (const w of wrong.filter((w) => w.hex === hex).slice(0, 1)) sheets.push({ hex, why: `wrong way at ${w.t.toFixed(0)} s, ${w.d.toFixed(0)} m off`, t: w.t + T0 });
  // the ribbon: each of its points against the drawn way (sideways: to the nearest drawn place; up: against the drawn
  // height there); "ahead": a point over 15 m from anywhere the aircraft was drawn before that moment
  for (const rb of d.ribbon) {
    const hs = h.filter((q) => q[0] <= rb.T + 1e-6);
    if (hs.length < 50) continue;
    const t0 = hs[0][0];
    for (const [x, y, hh] of rb.pts) {
      if (Math.hypot(x, y) > 7000 || hh > 600) continue;
      let bd = Infinity, bh = 0, bi = 0;
      for (let i = 0; i < hs.length; i += 2) { const q = hs[i], dd = Math.hypot(q[1] - x, q[2] - y); if (dd < bd) { bd = dd; bh = q[3]; bi = i; } }
      // (points from before the page drew it are not judged: nearest to its first drawn place)
      if (bi < 4) continue;
      ribbonN++;
      ribbonSide.push(bd); ribbonUp.push(Math.abs(hh - bh));
      if (bd > 15) { ribbonAhead++; if (Deno.env.get("RIB") && bd > 100) console.log("  rib", hex, (rb.T - T0).toFixed(0), bd.toFixed(0), x.toFixed(0), y.toFixed(0), hh.toFixed(0)); }
    }
    void t0;
  }
  // after a landing (drawn in the air near the airport, then on the ground), its first 5 minutes: a U-turn (its way
  // over a second against its way one to six seconds before, both over 1.5 m/s), and back onto a runway once it has
  // left it (20 m on taxiways) where no reading near a runway lies within 20 s and 40 m
  let air = false;
  for (let i = 0; i < h.length; i++) {
    if (h[i][3] > 20) { air = true; continue; }
    if (!air || h[i][3] > 0.5) continue;
    air = false; landings++;
    const td = h[i][0];
    {
      // the final approach: on the runway it touched down on, the drawn way's distance off the centreline and its
      // heading against the runway's 3, 2, 1 and 0.5 NM before the threshold and at it; the largest from 2 NM in;
      // how often it crosses the centreline (3 m either side) once it was within 15 m of it
      const toR = (q) => { const lat = G.lat + q[2] / 111320, lon = G.lon + q[1] / G.kx; return [lat, lon]; };
      let rw = null;
      const [la0, lo0] = toR(h[i]);
      for (const ap of apts) for (const r of ap.dirs) {
        const e = (lo0 - ap.lon) * ap.kx - r.ax, n = (la0 - ap.lat) * ap.ky - r.ay, sA = e * r.ux + n * r.uy, xA = e * r.vx + n * r.vy;
        if (Math.abs(xA) < r.w / 2 + 30 && sA > -200 && sA < r.L && Math.abs(wrap(h[i][4] - r.hd)) < 30) rw = { ap, r };
      }
      if (rw) {
        const { ap, r } = rw, fr = (q) => { const [la, lo] = toR(q), e = (lo - ap.lon) * ap.kx - r.ax, n = (la - ap.lat) * ap.ky - r.ay; return [e * r.ux + n * r.uy, e * r.vx + n * r.vy]; };
        const app = [];
        for (let k = Math.max(0, i - 6000); k <= i; k++) { const [sA, xA] = fr(h[k]); if (sA > -20000 && sA <= 0) { const o = h[k - 5] ? fr(h[k - 5]) : null, crabH = o && Math.hypot(sA - o[0], xA - o[1]) > 5 ? Math.abs(wrap(h[k][4] - r.hd - Math.atan2(xA - o[1], sA - o[0]) / R)) : 0; app.push([sA, xA, Math.abs(wrap(h[k][4] - r.hd)), crabH]); } }
        const atS = (S) => app.reduce((b2, q) => (Math.abs(q[0] - S) < Math.abs((b2?.[0] ?? 1e9) - S) ? q : b2), null);
        const cols = [14816, 11112, 9260, 7408, 5556, 3704, 1852, 926, 0].map((D) => { const q = atS(-D); return q && Math.abs(q[0] + D) < 300 ? `${(D / 1852).toFixed(1)}: ${Math.round(q[1])} m ${q[2].toFixed(1)}deg` : `${(D / 1852).toFixed(1)}: -`; });
        let mxX = 0, mxH = 0, cross = 0, captured = false, side = 0, over = 0, crabM = 0, inN = 0;
        for (const q of app) {
          if (q[0] >= -3704) { mxX = Math.max(mxX, Math.abs(q[1])); mxH = Math.max(mxH, q[2]); }
          if (captured) over = Math.max(over, Math.abs(q[1]));
          if (q[0] > -15000) crabM = Math.max(crabM, q[3]);
          // (captured: within 15 m for 10 s on end, not passing through on an intercept the real one overshot too)
          inN = Math.abs(q[1]) < 15 ? inN + 1 : 0;
          if (!captured && inN >= 100) captured = true;
          if (captured && Math.abs(q[1]) > 3) { const sg = Math.sign(q[1]); if (side && sg !== side) cross++; side = sg; }
        }
        if (Deno.env.get("FINAL") === hex) {
          for (let k = Math.max(0, i - 6000); k <= i; k += 20) { const [sA, xA] = fr(h[k]); if (sA > -20000) console.log("  drawn", (h[k][0] - T0).toFixed(0), Math.round(sA), Math.round(xA), "h", Math.round(h[k][3]), "hdg-rw", wrap(h[k][4] - r.hd).toFixed(1), "delay", (h[k][8] || 0).toFixed(1)); }
          for (const rd of (d.allReads || []).filter((q) => q[0] < td + 5 && q[0] > td - 600)) { const [sA, xA] = fr([0, rd[1], rd[2]]); if (sA > -20000 && sA < 0) console.log("  read", (rd[0] - T0).toFixed(0), Math.round(sA), Math.round(xA)); }
        }
        // (the readings' own: crossings and the largest distance off once within 15 m)
        let rc = 0, rcap = false, rside = 0, rover = 0, rin = 0;
        for (const rd of (d.allReads || []).filter((q) => q[0] < td + 5 && q[0] > td - 600)) {
          const [sA, xA] = fr([0, rd[1], rd[2]]);
          if (sA < -20000 || sA > 0) continue;
          rin = Math.abs(xA) < 15 ? rin + 1 : 0;
          if (!rcap && rin >= 3) rcap = true;
          if (rcap) { rover = Math.max(rover, Math.abs(xA)); if (Math.abs(xA) > 3) { const sg = Math.sign(xA); if (rside && sg !== rside) rc++; rside = sg; } }
        }
        finalLines[finalLines.length] = `     readings: crossings ${rc}, off again after capture ${Math.round(rover)} m`;
        if (app.length && app[0][0] < -3000) { finX.push(mxX); finH.push(mxH); finC.push(cross); finO.push(over); finCr.push(crabM); }
        finalLines.push(`   final ${hex} to ${ap.icao} ${r.ref} at ${(td - T0).toFixed(0)} s: ${cols.join(", ")}; from 2 NM max ${Math.round(mxX)} m ${mxH.toFixed(1)}deg; crossings ${cross}, off again after capture ${Math.round(over)} m, nose against the way moved max ${crabM.toFixed(1)}deg${app.length && app[0][0] < -3000 ? "" : " (seen from " + Math.round(-(app[0]?.[0] ?? 0)) + " m only)"}`);
      }
    }
    {
      // the roll-out: where the drawn aircraft leaves the runway (three samples running nearer a taxiway than a runway)
      // and where the readings do (the first ground reading after touchdown over 25 m from every runway), both from
      // the drawn touchdown; the drawn speed and the readings' speed 500, 1000, 1500 and 2000 m on
      const x0 = h[i][1], y0 = h[i][2], far = (q) => Math.hypot(q[1] - x0, q[2] - y0);
      let dEx = null, vEx = null, run2 = 0;
      for (let k = i + 1; k < h.length && h[k][0] < td + 240 && dEx == null; k++) {
        const de = nearestEdge(h[k][1], h[k][2]);
        run2 = de < 15 && G.cls[nearestEdge.id] !== 3 && rwOff(h[k][1], h[k][2]) > 12 ? run2 + 1 : 0;
        if (run2 >= 3) { dEx = far(h[k - 2]); vEx = Math.hypot(h[k][1] - h[k - 5][1], h[k][2] - h[k - 5][2]) / (5 * step); }
      }
      const rr = d.reads.filter((r) => r[0] > td - 30 && r[0] < td + 240);
      const rEx = rr.find((r) => rwOff(r[1], r[2]) > 25), dR = rEx ? Math.hypot(rEx[1] - x0, rEx[2] - y0) : null;
      const prof = [500, 1000, 1500, 2000].map((D) => {
        const k = h.findIndex((q, j) => j > i + 5 && q[0] < td + 240 && far(q) >= D);
        const vd = k > 5 ? Math.hypot(h[k][1] - h[k - 5][1], h[k][2] - h[k - 5][2]) / (5 * step) : null;
        const r = rr.find((q) => Math.hypot(q[1] - x0, q[2] - y0) >= D);
        return `${D}: ${vd == null ? "-" : Math.round(vd)}/${r ? Math.round(r[3]) : "-"}`;
      });
      rollLines.push(`   roll-out ${hex} at ${(td - T0).toFixed(0)} s: drawn exit ${dEx == null ? "-" : Math.round(dEx) + " m at " + Math.round(vEx) + " m/s"}, readings' exit ${dR == null ? "-" : Math.round(dR) + " m"}; speed drawn/read m/s at ${prof.join(", ")}`);
      if (dEx != null && dR != null) exitDiff.push(dEx - dR);
    }
    let off = 0, uturn = null, back = null;
    for (let k = i + 10; k < h.length && h[k][0] < td + 300; k++) {
      if (h[k][3] > 0.5) break;
      const q = h[k], o = h[k - 10], v = Math.hypot(q[1] - o[1], q[2] - o[2]);
      const de = nearestEdge(q[1], q[2]), onRw = de < 8 && G.cls[nearestEdge.id] === 3;
      if (!onRw && de < 15) off += Math.hypot(q[1] - h[k - 1][1], q[2] - h[k - 1][2]);
      if (onRw && off > 20 && v > 1 && !back && !d.reads.some((r) => Math.abs(r[0] - q[0]) < 20 && Math.hypot(r[1] - q[1], r[2] - q[2]) < 40)) back = q[0];
      if (v > 1.5 && !uturn) for (let j = k - 60; j <= k - 10; j += 10) {
        if (j < 10 || h[j][0] < td) continue;
        const a = h[j], a0 = h[j - 10], w = Math.hypot(a[1] - a0[1], a[2] - a0[2]);
        if (w > 1.5 && ((q[1] - o[1]) * (a[1] - a0[1]) + (q[2] - o[2]) * (a[2] - a0[2])) / (v * w) < Math.cos(150 * R)) { uturn = q[0]; break; }
      }
    }
    if (uturn) { landUturn++; landAt.push(`${hex}@${(uturn - T0).toFixed(0)} U-turn`); sheets.unshift({ hex, why: `U-turn after landing at ${(uturn - T0).toFixed(0)} s`, t: uturn }); }
    if (back) { landBack++; landAt.push(`${hex}@${(back - T0).toFixed(0)} back on the runway`); sheets.unshift({ hex, why: `back on the runway after landing at ${(back - T0).toFixed(0)} s`, t: back }); }
  }
  if (moved > 600 && sheets.filter((s) => s.hex === hex).length === 0 && sheets.length < 40) sheets.push({ hex, why: `taxi ${moved.toFixed(0)} m`, t: null });
}
console.log(`${label || SITE.pathname} ${ICAO} ${((frames.at(-1).t - T0) / 60).toFixed(1)} min, ${planes.size} aircraft`);
console.log(`  off the network on the ground: p95 ${f1(pct(off, 0.95))} m, max ${f1(mx(off))} m; driven ${(groundM / 1000).toFixed(1)} km, on ways off or onto runways ${(exitM / 1000).toFixed(1)} km (no reading near ${Math.round(unconfirmedM)} m), on runways ${(rwM / 1000).toFixed(1)} km (no reading near ${Math.round(unconfirmedRw)} m)`);
console.log(`  taxiing readings (1.5 to 18 m/s): drawn from the reading at its time p50 ${f1(pct(allD, 0.5))} p90 ${f1(pct(allD, 0.9))} m; ${nOk} within 30 m, ${nBehind} behind (lag p50 ${f1(pct(lagD, 0.5))} p95 ${f1(pct(lagD, 0.95))} m), ${nPast} past (p50 ${f1(pct(past, 0.5))} max ${f1(mx(past))} m), ${nWrong} wrong way`);
console.log(`  stops: ${nStops}, rolled past the stop p50 ${f1(pct(stopOver, 0.5))} p95 ${f1(pct(stopOver, 0.95))} max ${f1(mx(stopOver))} m`);
// (the readings' own turns: a change of track over 15 degrees between readings 1 to 6 s apart, moving)
for (const [, d] of D) for (let k = 1; k < d.reads.length; k++) {
  const r0 = d.reads[k - 1], r1 = d.reads[k], dt2 = r1[0] - r0[0], ang = Math.abs(wrap((r1[4] ?? 0) - (r0[4] ?? 0)));
  if (dt2 > 1 && dt2 < 6 && r1[3] > 2 && r0[3] > 2 && ang > 15 && r0[4] != null && r1[4] != null) radR.push((((r0[3] + r1[3]) / 2) * dt2) / (ang * R));
}
if (args.includes("--wrong")) console.log("   corners", cornerAt.join(" "));
console.log(`  turns on the network: corners over 10 degrees in 0.1 s ${corners}, nose off the way p95 ${f1(pct(crab, 0.95))} max ${f1(mx(crab))} deg, radius drawn p10 ${f1(pct(radD, 0.1))} p50 ${f1(pct(radD, 0.5))} m, read p10 ${f1(pct(radR, 0.1))} p50 ${f1(pct(radR, 0.5))} m`);
console.log(`  gear down again within 5 min of a lift-off (${liftN} lift-offs): ${gearAfterLift.length} ${gearAfterLift.slice(0, 12).join(" ")}; not down at a drawn touchdown (${touchN}): ${gearUpTouch.length} ${gearUpTouch.slice(0, 8).join(" ")}`);
console.log(`  spinning on the ground (over 270 deg in 60 s, under 30 m net) ${spins.length} ${spins.slice(0, 12).join(" ")}`);
console.log(`  back and forth ${backForth}; taxi speed p50 ${f1(pct(spd, 0.5))} p95 ${f1(pct(spd, 0.95))} m/s, fastest drawn on the network ${f1(netMax)} m/s ${netAt}; heading rate p99 ${f1(pct(turnRate, 0.99))} max ${f1(mx(turnRate))} deg/s`);
console.log(`  pushbacks in the readings ${pushes}, drawn tail first ${pushDrawn}`);
console.log(`  landings ${landings}: U-turns ${landUturn}, back onto the runway ${landBack} ${landAt.join(" ")}`);
console.log(`  roll-outs: drawn exit minus the readings' exit p50 ${f1(pct(exitDiff, 0.5))} min ${f1(Math.min(0, ...exitDiff))} max ${f1(mx(exitDiff))} m (${exitDiff.length} with both)`);
if (args.includes("--roll")) for (const l of rollLines.concat(delayLines)) console.log(l);
if (args.includes("--final")) for (const l of finalLines.concat(tkoLines)) console.log(l);
console.log(`  take-offs (${tkoX.length}): off the centreline from 50 m onto the runway, max per take-off p50 ${f1(pct(tkoX, 0.5))} max ${f1(mx(tkoX))} m; frames sinking in the first 60 s after lift-off ${tkoSink.reduce((a, b) => a + b, 0)} (in ${tkoSink.filter((x) => x > 0).length} take-offs)`);
console.log(`  finals (${finX.length} seen from 3 NM): off the centreline from 2 NM in max p50 ${f1(pct(finX, 0.5))} max ${f1(mx(finX))} m, heading off p50 ${f1(pct(finH, 0.5))} max ${f1(mx(finH))} deg, centreline crossings ${finC.reduce((a, b) => a + b, 0)}, off again after capture max ${f1(mx(finO))} m, nose against the way moved p50 ${f1(pct(finCr, 0.5))} max ${f1(mx(finCr))} deg`);
console.log(`  largest delay above 3000 m (cruise): ${f1(cruiseDly)} s; jumps in the air ${airJumps} ${airJumpAt.slice(0, 12).join(" ")}; gear down again while not descending ${gearFlips} ${gearAt.slice(0, 12).join(" ")}`);
console.log(`  the drawn way to each taxiing reading: p50 ${f1(pct(passD, 0.5))} p95 ${f1(pct(passD, 0.95))} max ${f1(mx(passD))} m, ${passD.filter((x) => x > 30).length} of ${passD.length} over 30 m; stretches no reading shows ${unshown} ${args.includes("--wrong") ? unshownAt.join(" ") : ""}`);
if (args.includes("--wrong")) console.log("   holds", holdAt.join(" "));
console.log(`  holds ${holds}, delay while moving p50 ${f1(pct(delays, 0.5))} p95 ${f1(pct(delays, 0.95))} max ${f1(maxDelay)} s; largest acceleration within 15 s of touchdown p50 ${f1(pct(touchA, 0.5))} max ${f1(mx(touchA))}, of lift-off p50 ${f1(pct(liftA, 0.5))} max ${f1(mx(liftA))} m/s2`);
console.log(`  ribbon: ${ribbonN} points, off the drawn way p95 ${f1(pct(ribbonSide, 0.95))} max ${f1(mx(ribbonSide))} m, height off p95 ${f1(pct(ribbonUp, 0.95))} max ${f1(mx(ribbonUp))} m, ${ribbonAhead} over 15 m off`);
if (args.includes("--wrong")) { for (const w of wrong) console.log("   wrong", w.hex, w.t.toFixed(0), w.d.toFixed(0)); console.log("   back and forth", bfAt.join(" ")); }

// sheets: per aircraft of interest, the network around its way (taxiways grey, runways dark, exits to a runway
// orange when the network knows them, stands' lead-ins faint), its readings (dots, red when standing) and the drawn
// way (blue, darker later), as SVG and PNG
const out = opt("--sheets");
// (SHEET=hex@seconds,...: those as well, first)
for (const w of (Deno.env.get("SHEET") || "").split(",").filter(Boolean).reverse()) { const [hex, t] = w.split("@"); sheets.unshift({ hex, why: "asked", t: t === "all" ? null : T0 + Number(t) }); }
if (out) {
  Deno.mkdirSync(out, { recursive: true });
  for (const s of sheets.slice(0, 30)) {
    const d = D.get(s.hex);
    if (!d) continue;
    const h = d.hist.filter((q) => q[3] < 1 && (s.t == null || Math.abs(q[0] - s.t) < 35));
    if (h.length < 5) continue;
    const rs = d.reads.filter((r) => s.t == null || Math.abs(r[0] - s.t) < 35);
    const x0 = Math.min(...h.map((q) => q[1]), ...rs.map((r) => r[1])) - 80, x1 = Math.max(...h.map((q) => q[1]), ...rs.map((r) => r[1])) + 80;
    const y0 = Math.min(...h.map((q) => q[2]), ...rs.map((r) => r[2])) - 80, y1 = Math.max(...h.map((q) => q[2]), ...rs.map((r) => r[2])) + 80;
    const W = 1000, k = W / Math.max(x1 - x0, y1 - y0), H = W;
    const X = (x) => ((x - x0) * k).toFixed(1), Y = (y) => (H - (y - y0) * k).toFixed(1);
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 30}" viewBox="0 0 ${W} ${H + 30}"><rect width="100%" height="100%" fill="#f4f1ea"/>`;
    G.edges.forEach((e, id) => {
      const ax = G.x[e.a], ay = G.y[e.a], bx = G.x[e.b], by = G.y[e.b];
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return;
      const c = G.cls?.[id], col = e.k === 2 ? "#333" : e.k === 3 ? "#ddd" : c === 2 ? "#f0a050" : c === 1 ? "#b8b0a0" : e.k === 1 ? "#c8c0b0" : "#8a8070";
      svg += `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="${col}" stroke-width="${e.k === 2 ? 6 : c === 0 || (c == null && e.k === 0) ? 3 : 2}"/>`;
    });
    for (let i = 1; i < h.length; i++) {
      const f = i / h.length, col = `rgb(${Math.round(40 + 0 * f)},${Math.round(110 - 80 * f)},${Math.round(230 - 100 * f)})`;
      svg += `<line x1="${X(h[i - 1][1])}" y1="${Y(h[i - 1][2])}" x2="${X(h[i][1])}" y2="${Y(h[i][2])}" stroke="${h[i][7] ? "#b03080" : col}" stroke-width="2.5"/>`;
    }
    for (let i = 0; i < h.length; i += 50) svg += `<circle cx="${X(h[i][1])}" cy="${Y(h[i][2])}" r="2" fill="#123"/>`;
    rs.forEach((r, i) => { svg += `<circle cx="${X(r[1])}" cy="${Y(r[2])}" r="4" fill="${r[3] < 0.6 ? "#d22" : "#2a2"}" fill-opacity="0.8"/><text x="${+X(r[1]) + 5}" y="${+Y(r[2]) - 4}" font-size="10" fill="#353">${(r[0] - T0).toFixed(0)}</text>`; void i; });
    svg += `<text x="10" y="${H + 20}" font-family="sans-serif" font-size="15">${label} ${ICAO} ${s.hex}: ${s.why}; ${(100 / k).toFixed(0)} m per 100 px; green readings moving, red standing, line drawn (magenta pushed back)</text></svg>`;
    const name = `${out}/${label || "run"}-${ICAO}-${s.hex}-${(s.t ?? 0) ? Math.round(s.t - T0) : "all"}`;
    Deno.writeTextFileSync(name + ".svg", svg);
    new Deno.Command("rsvg-convert", { args: ["-o", name + ".png", name + ".svg"] }).outputSync();
  }
  console.log(`  ${Math.min(30, sheets.length)} sheets in ${out}`);
}
