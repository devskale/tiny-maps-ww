// Aircraft on the ground, on made-up readings along the real taxiway networks (site/data/taxiways): a taxi from a
// stand to a runway, lining up, a pause, the take-off; and a landing, its roll-out, the exit and the taxi to a stand.
// The readings scatter as ADS-B's do on the ground (a bias of up to 15 m that wanders, and 6 m of noise) and come every
// 2, 10 or 30 s. Measured per run: how far the drawn aircraft is from a taxiway's or runway's centreline, how fast it
// slides sideways, its largest jump, how much it moves while it should stand, the line-up (off the centreline, off
// the runway's heading) and the parking (off the stand, off its heading). With --before: without the network.
//   deno run -A scripts/test_air_ground.mjs [--before] [--frames DIR]
import { ingest, advance, newPlane, prepareRunways, useGround } from "../site/aircraft.mjs";
import { createGround, buildGraph, snap, route } from "../site/ground.mjs";
import RUNWAYS from "../site/runways.mjs";

const R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600;
const args = Deno.args, before = args.includes("--before");
if (Deno.env.get("GRDEBUG")) globalThis.__grDebug = 1;
const apts = prepareRunways(RUNWAYS);
const files = {};
const load = (icao) => (files[icao] ??= JSON.parse(Deno.readTextFileSync(new URL(`../site/data/taxiways/${icao}.json`, import.meta.url))));
const ground = createGround(load);
if (!before) useGround(ground);
let rnd = 12345;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
const pct = (L, q) => { if (!L.length) return 0; const s = [...L].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

// a runway's ends from site/runways.mjs, by its numbers: [threshold x, y, far end x, y] in the graph's metres
function runway(G, ap, ref) {
  for (const [la1, lo1, la2, lo2, , r] of ap.rw) if (r.split("/").includes(ref)) {
    const A = [(lo1 - G.lon) * G.kx, (la1 - G.lat) * 111320], B = [(lo2 - G.lon) * G.kx, (la2 - G.lat) * 111320];
    // (runway 29 starts at the end it points away from: its heading is 290)
    const hd = (Math.atan2(B[0] - A[0], B[1] - A[1]) / R + 360) % 360, want = Number(ref.replace(/\D/g, "")) * 10;
    return Math.abs(((hd - want + 540) % 360) - 180) < 30 ? [A, B] : [B, A];
  }
}
const snapKind = (G, x, y, kind) => { let best = null, bd = Infinity; G.edges.forEach((e, id) => { if (e.k !== kind) return; const ax = G.x[e.a], ay = G.y[e.a], t = Math.max(0, Math.min(1, ((x - ax) * e.ux + (y - ay) * e.uy) / e.len)), qx = ax + e.ux * e.len * t, qy = ay + e.uy * e.len * t, d = Math.hypot(x - qx, y - qy); if (d < bd) { bd = d; best = { e: id, t, x: qx, y: qy, d }; } }); return best; };
function path(pts) { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, cum, len: cum.at(-1) }; }
function at(P, s) { s = Math.max(0, Math.min(P.len, s)); let i = 1; while (i < P.cum.length - 1 && P.cum[i] < s) i++; const a = P.pts[i - 1], b = P.pts[i], f = (s - P.cum[i - 1]) / (P.cum[i] - P.cum[i - 1] || 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
const brg = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) / R + 360) % 360;

// the truth: a list of [t, x, y, h (m), v (m/s), heading] at 10 Hz along a ground path at taxi speed (slower in the
// turns), with stops; then (take-off) the roll along the runway and the climb, or (landing) before it the approach
// (and, holding: a stop for 20 s halfway along the way, as for crossing traffic; its time in hold)
function taxiTruth(P, t0, vmax, stopEnd, hold = null) {
  const out = []; let s = 0, v = 0, t = t0, held = !hold;
  while (s < P.len - 0.3) {
    const h0 = brg(at(P, s), at(P, s + 8)), h1 = brg(at(P, s + 30), at(P, s + 38)), turn = Math.abs(((h1 - h0 + 540) % 360) - 180) * R;
    let vd = turn > 0.05 ? Math.min(vmax, Math.sqrt(1.2 * 30 / turn)) : vmax;
    const end = held ? P.len : P.len / 2;
    vd = Math.min(vd, Math.sqrt(2 * 0.7 * Math.max(0, end - s)) + (held ? 0.5 : 0));
    if (!held && v < 0.05 && end - s < 3) {
      held = true; hold.from = t; v = 0;
      const q = at(P, s); for (let k = 1; k <= 200; k++) out.push([t + k * 0.1, q[0], q[1], 0, 0, out.at(-1)[5]]);
      t += 20; hold.to = t; continue;
    }
    v += Math.max(-1, Math.min(0.6, vd - v)) * 0.1; s += v * 0.1; t += 0.1;
    const q = at(P, s); out.push([t, q[0], q[1], 0, v, brg(q, at(P, s + 6))]);
  }
  const last = out.at(-1); for (let k = 1; k <= stopEnd * 10; k++) out.push([last[0] + k * 0.1, last[1], last[2], 0, 0, last[5]]);
  return out;
}
function scenario(icao, ref, kind) {
  const G = buildGraph(load(icao)), ap = RUNWAYS.find((a) => a.icao === icao), [thr, far] = runway(G, ap, ref);
  const ux = (far[0] - thr[0]) / Math.hypot(far[0] - thr[0], far[1] - thr[1]), uy = (far[1] - thr[1]) / Math.hypot(far[0] - thr[0], far[1] - thr[1]), rhd = (Math.atan2(ux, uy) / R + 360) % 360;
  const stands = [...G.stands].filter(([, h]) => h >= 0);
  let truth = [], meta = {};
  if (kind === "takeoff") {
    const entry = snapKind(G, thr[0] + ux * 150, thr[1] + uy * 150, 2);
    let best = null;
    for (const [n, hd] of stands) {
      const from = snap(G, G.x[n], G.y[n], 3); if (!from) continue;
      const pts = route(G, from, entry, 0); if (!pts) continue;
      const L = path(pts).len; if (L > 1500 && L < 4500) { best = { pts, n, hd }; break; }
    }
    if (!best) throw new Error(icao + " no stand with a way to " + ref);
    // (lined up: the last metres along the runway in its direction, a pause, the roll)
    const lineup = [...best.pts, [entry.x + ux * 60, entry.y + uy * 60]];
    meta.hold = {};
    truth = taxiTruth(path(lineup), 0, 9, 25, meta.hold);
    const t1 = truth.at(-1)[0], x0 = truth.at(-1)[1], y0 = truth.at(-1)[2];
    for (let k = 1, s = 0, v = 0; k < 600; k++) { v += 0.2; s += v * 0.1; const h = v > 75 ? (k / 10 - 37) * 8 : 0; truth.push([t1 + k * 0.1, x0 + ux * s, y0 + uy * s, Math.max(0, h), v, rhd]); }
    meta = { ...meta, lineupAt: t1 - 5, lineupX: x0, lineupY: y0, rhd, thr, ux, uy };
  } else {
    // (on the 3 degree path from 4 km, down 400 m past the threshold, braking at 2 m/s2 to 12 m/s, then the way to a
    // stand from there, in the direction it rolls)
    const v0 = 70;
    for (let k = 0; k <= (4000 + 400) / v0 * 10; k++) { const s = -4000 + v0 * k / 10; truth.push([k / 10, thr[0] + ux * s, thr[1] + uy * s, Math.max(0, (400 - s) * Math.tan(3 * R) * (s < 400 ? 1 : 0) + (s < 0 ? 15 : 15 * (1 - s / 400))), v0, rhd]); }
    let t = truth.at(-1)[0], s = 400, v = v0;
    while (v > 12) { v -= 0.2; s += v * 0.1; t += 0.1; truth.push([t, thr[0] + ux * s, thr[1] + uy * s, 0, v, rhd]); }
    const from = snapKind(G, thr[0] + ux * s, thr[1] + uy * s, 2);
    let best = null;
    for (const [n, hd] of stands) {
      const to = snap(G, G.x[n], G.y[n], 3); if (!to) continue;
      const e = G.edges[from.e], dir = e.ux * ux + e.uy * uy >= 0 ? 1 : -1, pts = route(G, from, to, dir); if (!pts) continue;
      const L = path(pts).len; if (L > 1200 && L < 4500) { best = { pts, n, hd }; break; }
    }
    if (!best) throw new Error(icao + " no stand reachable after landing on " + ref);
    const tx = taxiTruth(path(best.pts), t, 12, 40);
    tx.forEach((r, i) => { if (i < 40) r[4] = Math.max(r[4], 12 - i * 0.05); });
    truth = truth.concat(tx);
    meta = { stand: best.n, standHd: best.hd, standX: G.x[best.n], standY: G.y[best.n], parkFrom: tx.at(-1)[0] - 40 };
  }
  return { G, truth, meta };
}

function run(icao, ref, kind, every) {
  const { G, truth, meta } = scenario(icao, ref, kind);
  const p = newPlane("ab" + icao.slice(2).toLowerCase() + kind[0]);
  const ll = (x, y) => [G.lat + y / 111320, G.lon + x / G.kx];
  let next = 0, bias = [0, 0], biasT = -1, k = 0;
  const off = [], slip = [], frames = [];
  let jump = 0, jumpAt = 0, still = 0, prev = null, prevT = 0, turnBack = 0, win = null, winD = null; const backAt = []; let stillHold = 0;
  const lag = [];
  let liftAt = null, lastH = null, sinkN = 0, gearN = 0, lastGear = null;
  const T0 = truth[0][0], T1 = truth.at(-1)[0];
  for (let i = 0; T0 + i / 30 <= T1; i++) {
    const T = T0 + i / 30, nowMs = i * 1000 / 30;
    while (k + 1 < truth.length && truth[k + 1][0] <= T) k++;
    const tr = truth[k];
    if (T >= next) {
      if (T - biasT > 60) { const a = rand() * 2 * Math.PI, m = rand() * 15; bias = [Math.cos(a) * m, Math.sin(a) * m]; biasT = T; }
      const air = tr[3] > 3, x = tr[1] + (air ? 0 : bias[0] + gauss() * 6), y = tr[2] + (air ? 0 : bias[1] + gauss() * 6), [lat, lon] = ll(x, y);
      ingest(p, [p.hex, "AUA1GR", "A320", "OE-LGR", lat, lon, air ? Math.round((tr[3] + 180) / FT) : null, Math.round(tr[4] / KT), Math.round(tr[5] * 10) / 10, air ? 0 : 0, 0.5, "N", "", 180], T + 0.5, T + 0.5, nowMs, apts);
      next = T + (tr[4] > 25 ? 2 : every);
    }
    advance(p, T, nowMs, 1 / 30);
    // (the graph's own airport needs a moment to load the first time: the checks wait for it)
    if (!p.pose) continue;
    const x = (p.pose.lon - G.lon) * G.kx, y = (p.pose.lat - G.lat) * 111320, onGround = p.pose.h < 0.5 && tr[3] < 0.5;
    if (prev) {
      const dx = x - prev[0], dy = y - prev[1], v = Math.hypot(dx, dy) * 30, hd = p.hdg * R;
      if (onGround && tr[4] < 20) {
        const q = snap(G, x, y, 300); if (q) off.push(q.d);
        if (v > 1) slip.push(Math.abs(dx * Math.cos(hd) - dy * Math.sin(hd)) * 30);
        const j = Math.hypot(dx, dy) - (tr[4] + 3) / 30;
        if (j > jump) { jump = j; jumpAt = T; }
        lag.push(Math.hypot(x - tr[1], y - tr[2]));
        if (tr[4] === 0 && truth[Math.max(0, k - 50)][4] === 0) still += Math.hypot(dx, dy);
        if (meta.hold?.from != null && T > meta.hold.from + 5 && T < meta.hold.to) stillHold += Math.hypot(dx, dy);
      }
    }
    // (after the drawn lift-off: frames going down by over 5 cm in the first 60 s, below 300 m)
    if (p.pose.h >= 0.5 && liftAt == null) liftAt = T;
    if (liftAt != null && T - liftAt < 60 && lastH != null && p.pose.h < 300 && p.pose.h < lastH - 0.05) sinkN++;
    // (the gear commanded down again within 5 minutes after lift-off)
    if (liftAt != null && T - liftAt < 300 && lastGear === false && p.gearDown === true) gearN++;
    lastGear = p.gearDown;
    lastH = p.pose.h;
    prev = [x, y];
    // (back and forth: over each half second on the ground, a move of more than a metre against the one before)
    if (i % 15 === 0 && onGround && tr[4] < 20) {
      if (win) {
        const d = [x - win[0], y - win[1]], m = Math.hypot(d[0], d[1]);
        if (m > 1) { if (winD && (d[0] * winD[0] + d[1] * winD[1]) / (m * Math.hypot(winD[0], winD[1])) < -0.5) { turnBack++; backAt.push(Math.round(T)); } winD = d; }
      }
      win = [x, y];
    }
    if (Deno.env.get("TRACE") === `${icao}-${kind}-${every}` && i % Number(Deno.env.get("EVERY") || 90) === 0 && T >= Number(Deno.env.get("FROM") || 0) && T <= Number(Deno.env.get("TO") || 1e9)) { const g = p.gr; console.log(T.toFixed(0), "truth v", tr[4].toFixed(1), "h", tr[3].toFixed(0), "| drawn h", p.pose.h.toFixed(0), "lag", Math.hypot(x - tr[1], y - tr[2]).toFixed(0), "| gr", g?.active ? `s ${g.s.toFixed(0)}/${g.path.len.toFixed(0)} sTo ${g.sTo.toFixed(0)} v ${g.v.toFixed(1)} gs ${g.gs.toFixed(1)} stop ${g.stop} exit ${!!g.exit}` : "off", "| rw", p.rw ? p.rw.mode + " K" + p.rw.K.toFixed(2) : "-", "| hdg", p.hdg.toFixed(0), "line", p.gr?.lineHd?.toFixed?.(0) ?? "-", "trk", p.base?.trk?.toFixed(0)); }
    if (i % 15 === 0) frames.push({ T, x, y, h: p.pose.h, hdg: p.hdg, tx: tr[1], ty: tr[2], m: i % 150 === 0 });
    if (meta.lineupAt && Math.abs(T - meta.lineupAt) < 1 / 60) {
      const dx = x - meta.thr[0], dy = y - meta.thr[1];
      meta.lineOff = Math.abs(dx * meta.uy - dy * meta.ux); meta.lineHd = Math.abs(((p.hdg - meta.rhd + 540) % 360) - 180);
    }
    prevT = T;
  }
  void prevT;
  let park = "";
  if (meta.stand != null) {
    const x = (p.pose.lon - G.lon) * G.kx, y = (p.pose.lat - G.lat) * 111320;
    park = `, parked ${Math.hypot(x - meta.standX, y - meta.standY).toFixed(1)} m from the stand, ${Math.abs(((p.hdg - meta.standHd + 540) % 360) - 180).toFixed(0)} deg off its heading`;
  }
  const sinkTxt = kind === "takeoff" ? `, sinking frames after lift-off ${sinkN}, gear down again ${gearN}` : "";
  const why = sinkTxt + (meta.hold?.from != null ? `, moved in the 20 s hold (from 5 s in) ${stillHold.toFixed(1)} m ` : "") + JSON.stringify(p.grWhy || {}) + `, back and forth ${turnBack} ${backAt.join(" ")}`;
  const line = meta.lineOff != null ? `, lined up ${meta.lineOff.toFixed(1)} m off the centreline, ${meta.lineHd.toFixed(0)} deg off` : "";
  console.log(`${before ? "before" : "after "} ${icao} ${ref} ${kind.padEnd(7)} every ${String(every).padStart(2)} s: off the centreline p95 ${pct(off, 0.95).toFixed(1)} m max ${Math.max(0, ...off).toFixed(1)} m, sideways p95 ${pct(slip, 0.95).toFixed(2)} max ${Math.max(0, ...slip).toFixed(2)} m/s, jump ${jump.toFixed(1)} m at ${jumpAt.toFixed(0)} s, behind the truth median ${pct(lag, 0.5).toFixed(0)} max ${Math.max(0, ...lag).toFixed(0)} m, moved while standing ${still.toFixed(1)} m${line}${park} ${why}`);
  return { frames, G };
}

// (the networks load asynchronously the first time: once, before the runs)
for (const icao of ["LOWW", "EDDF"]) ground.graphOf(icao);
await new Promise((r) => setTimeout(r, 50));
const out = args.includes("--frames") ? args[args.indexOf("--frames") + 1] : null;
for (const [icao, rw] of [["LOWW", "29"], ["EDDF", "25C"]]) for (const kind of ["takeoff", "landing"]) for (const every of [2, 10, 30]) {
  const { frames } = run(icao, rw, kind, every);
  if (out && every === 10) Deno.writeTextFileSync(`${out}/${before ? "before" : "after"}-${icao}-${kind}.json`, JSON.stringify(frames));
}
