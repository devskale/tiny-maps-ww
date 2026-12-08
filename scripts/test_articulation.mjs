// Do the articulated vehicles move as real ones do? Each type of site/vehicles.mjs driven through Wien's tightest
// curves (its own network's: the trams', the articulated buses', the U-Bahn's, found on the smoothed courses) and
// through drawn arcs at the tightest radii a real one takes (tram 18 and 15 m, bus 10 and 8 m on its course), every
// 10 cm, placed by DEPOT.articulate on the course the map draws them on (DEPOT.smoothCourse). Per frame:
//   - neighbours meet in their joint (where each one's end puts the joint's middle; the ULF's modules: their pivots on
//     their portal's);
//   - no two parts overlap: each part's outline from above (the convex hull of its built shape, without its shadow:
//     its real end shape, rounded where it meets a joint); the ULF's portals from their own poses: a module's end
//     under a portal's shell stays within the shell's sides (each end's last metre in slices of 10 cm, clipped to the
//     shell's length: nothing shows through it), the shells overlap nothing else;
//   - no bellows folds inside out (its inner side shorter than nothing);
//   - every bogie, axle and portal on the drawn course (rail; within the smoothing's few centimetres, more only where
//     the data turns tighter than a tram can);
//   - no part turns by more than a little per 5 cm of travel (no snapping at the course's points);
//   - nothing NaN, also past the course's ends and at its worst points;
//   - the smoothed courses stay on the drawn ones (all of Wien's tram and bus courses, every metre).
// With an old copy of site/vehicles.mjs (and its trains.mjs) given, the same frames as the models stood before (the
// old placement, copied here, on the old shapes), for comparison: it does not fail on those.
//   node scripts/test_articulation.mjs [old vehicles.mjs]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const NEW = (await import(pathToFileURL(path.join(ROOT, "site", "vehicles.mjs")).href)).DEPOT;
const OLD = process.argv[2] ? (await import(pathToFileURL(path.resolve(process.argv[2])).href)).DEPOT : null;
const STEP = 0.1;

// ---- the courses ----
const R = Math.PI / 180, ky = 110540, kx = 111320 * Math.cos(48.2 * R);
const TT = JSON.parse(fs.readFileSync(path.join(ROOT, "site/data/wien/transit2.json"), "utf8"));
// (in metres from the course's first point, as the map's smoothOf has them: the course is kept in 32-bit floats)
const decode = (p) => { const g = []; for (let i = 0, x = 0, y = 0; i < p.g.length; i += 2) { x = i ? x + p.g[i] : p.g[i]; y = i ? y + p.g[i + 1] : p.g[i + 1]; g.push([(x - p.g[0]) / 1e6 * kx, (y - p.g[1]) / 1e6 * ky]); } return g; };
function resample(g) {
  const cum = [0];
  for (let i = 1; i < g.length; i++) cum.push(cum[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
  const total = cum[cum.length - 1], n = Math.max(2, Math.floor(total) + 1), rx = new Float64Array(n), ry = new Float64Array(n);
  for (let i = 0, seg = 1; i < n; i++) {
    const d = Math.min(i, total);
    while (seg < cum.length - 1 && cum[seg] < d) seg++;
    const a = g[seg - 1], b = g[seg], u = (d - cum[seg - 1]) / Math.max(1e-6, cum[seg] - cum[seg - 1]);
    rx[i] = a[0] + (b[0] - a[0]) * u; ry[i] = a[1] + (b[1] - a[1]) * u;
  }
  return { g, cum, total, rx, ry };
}
const sampler = (S) => (d, out) => { const i = Math.max(0, Math.min(S.n - 2, Math.floor(d))), u = d - i; out[0] = S.x[i] + (S.x[i + 1] - S.x[i]) * u; out[1] = S.y[i] + (S.y[i + 1] - S.y[i]) * u; return out; };
const rawSampler = (C) => (d, out) => {
  const { g, cum, total } = C, c = Math.max(0, Math.min(total, d));
  let lo = 1, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < c) lo = m + 1; else hi = m; }
  const a = g[lo - 1], b = g[lo], L = Math.max(1e-6, cum[lo] - cum[lo - 1]), u = (c - cum[lo - 1]) / L + (d - c) / L;
  out[0] = a[0] + (b[0] - a[0]) * u; out[1] = a[1] + (b[1] - a[1]) * u; return out;
};
// the old bus course (a bell 2.5 m wide over 6 m each way)
function oldSmooth(rx, ry) {
  const K = 6, W = Array.from({ length: K + 1 }, (_, j) => Math.exp(-(j * j) / (2 * 2.5 * 2.5))), n = rx.length, x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { const k = Math.min(K, i, n - 1 - i); let sx = rx[i] * W[0], sy = ry[i] * W[0], sw = W[0]; for (let j = 1; j <= k; j++) { sx += (rx[i - j] + rx[i + j]) * W[j]; sy += (ry[i - j] + ry[i + j]) * W[j]; sw += 2 * W[j]; } x[i] = sx / sw; y[i] = sy / sw; }
  return { x, y, n };
}
// an arc of radius r through `turn` radians between two straights of 80 m
function arc(r, turn = Math.PI / 2) {
  const g = [];
  for (let s = 0; s <= 80; s += 2) g.push([s, 0]);
  for (let t = 0.05; t <= turn; t += 0.05) g.push([80 + r * Math.sin(t), r - r * Math.cos(t)]);
  const e = g[g.length - 1];
  for (let s = 2; s <= 80; s += 2) g.push([e[0] + Math.cos(turn) * s, e[1] + Math.sin(turn) * s]);
  return g;
}
// the drawn course turns back on itself within 40 m of s (more than 90 degrees over 4 m: a tram on it would turn in 2.5 m)
function stub(C, s) {
  for (let i = Math.max(2, s - 40); i <= Math.min(C.rx.length - 3, s + 40); i++) {
    const ax = C.rx[i] - C.rx[i - 2], ay = C.ry[i] - C.ry[i - 2], bx = C.rx[i + 2] - C.rx[i], by = C.ry[i + 2] - C.ry[i];
    if (Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) > 1.6) return true;
  }
  return false;
}
// the tightest curves of a kind's courses (on the smoothed course: over 8 m), each at least 60 m from the others
function tightest(match, kind, n) {
  const found = [];
  TT.patterns.forEach((p, pi) => {
    const route = TT.routes[+p.r];
    if (!match(route)) return;
    const C = resample(decode(p)), S = NEW.smoothCourse(C.rx, C.ry, kind), P = (i) => [S.x[i], S.y[i]];
    for (let i = 4; i < S.n - 4; i += 2) {
      const a = P(i - 4), b = P(i), c = P(i + 4), h1 = Math.atan2(b[1] - a[1], b[0] - a[0]), h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
      const dh = Math.abs(((h2 - h1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      // (a course turning back on itself, a stub at a terminus: no vehicle drives that, see ends())
      if (dh > 1e-3 && !stub(C, i)) found.push({ r: 4 / dh, pi, at: i, pt: b, line: route[0] });
    }
  });
  found.sort((a, b) => a.r - b.r);
  const out = [];
  for (const f of found) { if (out.some((o) => Math.hypot(o.pt[0] - f.pt[0], o.pt[1] - f.pt[1]) < 60)) continue; out.push(f); if (out.length >= n) break; }
  return out.map((f) => ({ name: `${f.line} @${f.at} m (r ${f.r.toFixed(1)})`, C: resample(decode(TT.patterns[f.pi])), at: f.at }));
}
const BUSG_LINES = new Set("7A 10A 11A 13A 14A 15A 24A 26A 29A 29B 31A 32A 34A 35A 40A 48A 62A 63A 66A 68A 68B 69A 73A 74A 92A 92B".split(" "));
const synth = (r, t) => { const C = resample(arc(r, t)); return { name: `arc r ${r} m, ${Math.round(t / R)} deg`, C, at: 80 + (r * t) / 2 }; };
// (each type on the curves of the lines it runs, docs/vehicles.md "Line assignment": the ULF and the Flexity on
// every tram line's, the E2 on its seven lines', the Badner Bahn on its own; the U6's T1 on every U-Bahn line's)
const E2_LINES = new Set(["6", "11", "71", "25", "26", "27", "30"]);
const COURSES = {
  tram: [synth(18, Math.PI / 2), synth(15, Math.PI), ...tightest((r) => r[1] === 0, "rail", 20)],
  e2: [synth(18, Math.PI / 2), synth(15, Math.PI), ...tightest((r) => r[1] === 0 && E2_LINES.has(r[0]), "rail", 12)],
  wlb: [synth(18, Math.PI / 2), synth(15, Math.PI), ...tightest((r) => r[0] === "BB", "rail", 8)],
  bus: [synth(10, Math.PI / 2), synth(8, Math.PI / 2), ...tightest((r) => BUSG_LINES.has(r[0]), "bus", 20)],
  metro: [synth(90, Math.PI / 2), ...tightest((r) => r[1] === 1, "rail", 6)],
  // (trains on their tracks as drawn, see placeParts: drawn arcs of a station throat and a main line)
  train: [synth(150, Math.PI / 2), synth(300, Math.PI / 3)],
};
const RUNS = { ULFA: "tram", ULFB: "tram", FLEX: "tram", E2C5: "e2", TW500: "wlb", TW400: "wlb", BUSG: "bus", X: "metro", V: "metro", U11: "metro", T1: "metro",
  rlTAL4: "train", rlRJ: "train", rlFLIRT: "train", rlTGVD: "train", rlCJ46x2: "train", rlICE4: "train" };

// ---- the old placement (site/vehicles.mjs until December 2026), for the comparison ----
function legacy(V, at, along) {
  const out = [], A = [0, 0], B = [0, 0];
  if (!V.trails) {
    let front = along + V.total / 2;
    for (const part of V.parts) {
      const l = part.len, mid = front - l / 2, axle = l * (0.5 - part.axle);
      at(mid + axle + part.shift, A); at(mid - axle + part.shift, B);
      const dx = A[0] - B[0], dy = A[1] - B[1], c = Math.hypot(dx, dy) || 1, ux = dx / c, uy = dy / c;
      out.push({ X: (A[0] + B[0]) / 2 - ux * part.shift - ux * l / 2, Y: (A[1] + B[1]) / 2 - uy * part.shift - uy * l / 2, ux, uy, bend: 0, sups: [[A[0], A[1]], [B[0], B[1]]] });
      front -= l + part.gap;
    }
    return out;
  }
  const Rr = [];
  const step = (s0, start) => {
    let front = s0 + V.total / 2;
    for (let k = 0; k < V.parts.length; k++) {
      const part = V.parts[k], l = part.len, o = out[k] ||= {};
      o.bend = 0;
      if (k && part.trail != null) {
        const prev = out[k - 1], h = V.parts[k - 1].gap / 2, reach = h + part.trail, r = Rr[k] ||= [0, 0];
        const jx = prev.X - prev.ux * h, jy = prev.Y - prev.uy * h;
        if (start) { r[0] = jx - prev.ux * reach; r[1] = jy - prev.uy * reach; }
        const d = Math.hypot(jx - r[0], jy - r[1]) || 1, ux = (jx - r[0]) / d, uy = (jy - r[1]) / d;
        r[0] = jx - ux * reach; r[1] = jy - uy * reach;
        o.ux = ux; o.uy = uy; o.X = jx - ux * (h + l); o.Y = jy - uy * (h + l);
        prev.bend = Math.atan2(prev.ux * uy - prev.uy * ux, prev.ux * ux + prev.uy * uy);
      } else {
        const mid = front - l / 2, axle = l * (0.5 - part.axle);
        at(mid + axle + part.shift, A); at(mid - axle + part.shift, B);
        const c = Math.hypot(A[0] - B[0], A[1] - B[1]) || 1, ux = (A[0] - B[0]) / c, uy = (A[1] - B[1]) / c;
        o.ux = ux; o.uy = uy; o.X = (A[0] + B[0]) / 2 - ux * (part.shift + l / 2); o.Y = (A[1] + B[1]) / 2 - uy * (part.shift + l / 2);
      }
      front -= l + part.gap;
    }
  };
  step(Math.floor((along - 24) / 0.5) * 0.5, true);
  for (let s = Math.floor((along - 24) / 0.5) * 0.5 + 0.5; s < along; s += 0.5) step(s, false);
  step(along, false);
  return out;
}

// ---- the parts' outlines from their built shapes ----
function hull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function outlines(D, trains = false) {
  const geo = D.geometry(trains), { MT, VS } = D, byName = new Map();
  for (const m of geo.meshes) if (!byName.has(m.name)) byName.set(m.name, m);
  const verts = (name, keep) => {
    const m = byName.get(name), out = [];
    if (!m) return out;
    for (let i = m.first; i < m.first + m.count; i++) {
      const o = geo.ix[i] * VS, a = geo.v[o], s = geo.v[o + 1], z = geo.v[o + 2], mat = Math.floor(geo.v[o + 6] + 0.0005);
      if (mat === MT.SHADOW || z < 0.12) continue;
      if (keep(a, s, z, mat)) out.push([a, s]);
    }
    return out;
  };
  // (a shape's faces as points every 5 cm along their edges: its slices' outlines then follow its steps)
  const dense = (name) => {
    const m = byName.get(name), out = [];
    if (!m) return out;
    for (let i = m.first; i + 2 < m.first + m.count; i += 3) {
      const P = [0, 1, 2].map((k) => { const o = geo.ix[i + k] * VS; return [geo.v[o], geo.v[o + 1], geo.v[o + 2], Math.floor(geo.v[o + 6] + 0.0005)]; });
      if (P.some((q) => q[3] === MT.SHADOW || q[2] < 0.12)) continue;
      for (let k = 0; k < 3; k++) {
        const a = P[k], b = P[(k + 1) % 3], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
        for (let j = 0; j < n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
      }
    }
    return out;
  };
  const cache = new Map();
  return (part, pivot = false) => {
    if (cache.has(part)) return cache.get(part);
    const body = hull(verts(part.mesh, (a) => a >= -0.001 && a <= part.len + 0.001)).map(([a, s]) => (part.rev ? [part.len - a, -s] : [a, s]));
    const J = part.joint && D.SHAPES?.get(part.joint), half = J?.half || 0;
    // (a portal: its rigid middle, everything between its two seals, its ends on their edges included (a seal's
    // own corners there make it no smaller); the bellows: their width)
    const jv = part.joint ? verts(part.joint, () => true) : [];
    const portal = half ? hull(jv.filter(([a]) => -a > half - 0.001 && -a < part.gap - half + 0.001)) : null;
    const bel = part.joint ? verts(part.joint, (a, s, z, mat) => (mat === MT.BELLOWS || mat === MT.BELLOWG) && z > 0.15) : [];
    const hwb = bel.length ? Math.max(...bel.map(([, s]) => Math.abs(s))) : 0;
    // (a portal drawn apart, the ULF's shell over the modules' ends: its outline about its own middle, how far it
    // reaches along and to the sides)
    const shell = J?.apart ? hull(jv.map(([a, s]) => [a + part.gap / 2, s])) : null;
    // (and each end's last metre as the outlines of slices 10 cm long: the whole body's outline would bridge a step
    // in its side, a side sign's, with a slant)
    let ends = null;
    if (pivot) {
      const pts = dense(part.mesh).map(([a, s]) => (part.rev ? [part.len - a, -s] : [a, s]));
      const slices = (a0, a1) => { const out = []; for (let a = a0; a < a1 - 1e-6; a += 0.1) { const q = pts.filter(([x]) => x >= a - 1e-6 && x <= a + 0.1 + 1e-6); if (q.length > 2) out.push(hull(q)); } return out; };
      ends = { back: slices(-0.05, 1), front: slices(part.len - 1, part.len + 0.05) };
    }
    const r = { body, portal, half, hwb, shell, ends, E: shell ? Math.max(...shell.map(([a]) => Math.abs(a))) : 0, W: shell ? Math.max(...shell.map(([, s]) => Math.abs(s))) : 0 };
    cache.set(part, r);
    return r;
  };
}
// ---- convex polygons: placed, and how deep they overlap (by separating axes) ----
// how far a convex polygon (in a frame: x along, y across) reaches to either side within |x| <= E (clipped to that
// slab, its edges included)
function reachIn(Pl, E) {
  let m = -Infinity;
  for (let i = 0; i < Pl.length; i++) {
    const p = Pl[i], q = Pl[(i + 1) % Pl.length];
    if (Math.abs(p[0]) <= E) m = Math.max(m, Math.abs(p[1]));
    for (const x of [E, -E]) if ((p[0] - x) * (q[0] - x) < 0) { const t = (x - p[0]) / (q[0] - p[0]); m = Math.max(m, Math.abs(p[1] + (q[1] - p[1]) * t)); }
  }
  return m;
}
const place = (poly, X, Y, ux, uy) => poly.map(([a, s]) => [X + ux * a - uy * s, Y + uy * a + ux * s]);
function depth(A, B) {
  let best = Infinity;
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], nx = q[1] - p[1], ny = p[0] - q[0], l = Math.hypot(nx, ny);
    if (l < 1e-9) continue;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of A) { const d = (v[0] * nx + v[1] * ny) / l; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const v of B) { const d = (v[0] * nx + v[1] * ny) / l; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return 0;
    best = Math.min(best, o);
  }
  return best;
}
const ccw = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - a[1] * b[0]; } return s < 0 ? P.slice().reverse() : P; };
function distTo(C, x, y) {
  let best = Infinity;
  for (let i = 1; i < C.g.length; i++) {
    const [ax, ay] = C.g[i - 1], [bx, by] = C.g[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (x < Math.min(ax, bx) - 30 || x > Math.max(ax, bx) + 30 || y < Math.min(ay, by) - 30 || y > Math.max(ay, by) + 30) continue;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}

// ---- one type through its courses ----
function drive(D, name, old) {
  const V = D.TYPES[name], kind = RUNS[name], O = outlines(D, !!V.train), parts = V.parts.map((p) => O(p, !!V.pivot)), n = V.parts.length;
  const st = { frames: 0, bad: 0, apart: 0, depth: 0, where: "", bend: 0, folds: 0, fold: Infinity, dev: 0, devAt: "", yaw: 0, yawAt: "", nan: 0, out: 0, clear: Infinity, clearAt: "" };
  const pv = old ? 0 : V.pivot || 0;
  for (const course of COURSES[kind]) {
    const { C } = course;
    const at = old ? (V.kind === "bus" ? sampler(oldSmooth(C.rx, C.ry)) : rawSampler(C)) : V.train ? rawSampler(C) : sampler(D.smoothCourse(Float32Array.from(C.rx), Float32Array.from(C.ry), V.kind === "bus" ? "bus" : "rail"));
    const prev = new Float64Array(2 * n).fill(NaN);
    // (the whole vehicle on the course: past its ends it runs straight on, see ends())
    const s0 = Math.max(V.total / 2 + 1, course.at - V.total - 25), s1 = Math.min(C.total - V.total / 2 - 1, course.at + V.total + 25);
    for (let along = s0; along <= s1; along += STEP) {
      const ps = old ? legacy(V, at, along) : D.articulate(V, at, along);
      st.frames++;
      if (ps.slice(0, n).some((o) => !Number.isFinite(o.X + o.Y + o.ux + o.uy))) { st.nan++; continue; }
      // the outlines, and the portals (turned half the bend, about the joint's middle)
      const polys = [];
      for (let k = 0; k < n; k++) {
        const o = ps[k], part = V.parts[k];
        polys.push({ k, P: ccw(place(parts[k].body, o.X, o.Y, o.ux, o.uy)) });
        if (!old && parts[k].portal && k < n - 1) {
          const b = o.bend / 2, c = Math.cos(b), s = Math.sin(b), ux = o.ux * c - o.uy * s, uy = o.ux * s + o.uy * c;
          const jx = o.X - o.ux * part.gap / 2, jy = o.Y - o.uy * part.gap / 2;
          polys.push({ k: k + 0.5, P: ccw(parts[k].portal.map(([a, sv]) => { const aa = a + part.gap / 2; return [jx + ux * aa - uy * sv, jy + uy * aa + ux * sv]; })) });
        }
        if (part.joint && k < n - 1) st.bend = Math.max(st.bend, Math.abs(ps[k].bend) / R);
      }
      // (the ULF: its portals' shells from their own poses; the modules' ends under them must stay within the shell
      // to its sides (nothing showing through it), the modules' pivots on the portal's)
      if (pv) for (let k = 0; k < n - 1; k++) {
        const o = ps[k], sh = parts[k], cx = o.pX, cy = o.pY, ux = o.pux, uy = o.puy;
        polys.push({ k: k + 0.5, P: ccw(place(sh.shell, cx, cy, ux, uy)) });
        for (const m of [k, k + 1]) {
          const q = ps[m];
          let reach = -Infinity;
          for (const e of parts[m].ends[m === k ? "back" : "front"]) reach = Math.max(reach, reachIn(place(e, q.X, q.Y, q.ux, q.uy).map(([x, y]) => [(x - cx) * ux + (y - cy) * uy, -(x - cx) * uy + (y - cy) * ux]), sh.E));
          const clear = sh.W - reach;
          if (clear < st.clear) { st.clear = clear; st.clearAt = `module ${m} under portal ${k}, ${course.name}`; }
          if (clear < 0.005) st.out++;
        }
        const a = ps[k], b = ps[k + 1], ga = V.parts[k].gap, lb = V.parts[k + 1].len;
        const bk = [a.X + a.ux * (pv - ga / 2), a.Y + a.uy * (pv - ga / 2)], fk = [b.X + b.ux * (lb + ga / 2 - pv), b.Y + b.uy * (lb + ga / 2 - pv)];
        st.apart = Math.max(st.apart, Math.hypot(bk[0] - cx - pv * ux, bk[1] - cy - pv * uy), Math.hypot(fk[0] - cx + pv * ux, fk[1] - cy + pv * uy));
      }
      let worst = 0, pair = "";
      for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
        // (a module and the shell over its end: checked above)
        if (pv && Math.abs(polys[i].k - polys[j].k) === 0.5) continue;
        const d = depth(polys[i].P, polys[j].P);
        if (d > 0.005 && d > worst) { worst = d; pair = `parts ${polys[i].k} and ${polys[j].k}`; }
      }
      if (worst > 0) { st.bad++; if (worst > st.depth) { st.depth = worst; st.where = `${pair}, ${course.name}`; } }
      // (two parts at a joint (a bellows between them): where each one's end says the joint's middle is)
      for (let k = 0; k < n - 1; k++) if (V.parts[k].joint && !pv) {
        const a = ps[k], b = ps[k + 1], g = V.parts[k].gap, lb = V.parts[k + 1].len;
        st.apart = Math.max(st.apart, Math.hypot(a.X - a.ux * g / 2 - (b.X + b.ux * (lb + g / 2)), a.Y - a.uy * g / 2 - (b.Y + b.uy * (lb + g / 2))));
      }
      // the bellows' inner side: its two ends' distance along the joint's middle way (the fan of CAR_VS)
      if (!old) for (let k = 0; k < n - 1; k++) {
        const part = V.parts[k], hw = parts[k].hwb;
        if (!part.joint || !hw) continue;
        const g = part.gap, th = ps[k].bend, e = parts[k].half || g / 2;
        // (in the front part's frame, its joint's middle at the origin: a bellows segment from t0 to t1 behind the
        // front part's back, turned by f(t) about the middle)
        const f = (t) => (0.5 * Math.min(1, Math.max(0, t / e)) + 0.5 * Math.min(1, Math.max(0, (t - (g - e)) / e))) * th;
        const pt = (t, s) => { const a = g / 2 - t, c = Math.cos(f(t)), sn = Math.sin(f(t)); return [c * a - sn * s, sn * a + c * s]; };
        for (const [t0, t1] of parts[k].half ? [[0, e], [g - e, g]] : [[0, g]]) for (const s of [hw, -hw]) {
          const A = pt(t0, s), B = pt(t1, s), mid = (f(t0) + f(t1)) / 2, len = (A[0] - B[0]) * Math.cos(mid) + (A[1] - B[1]) * Math.sin(mid);
          st.fold = Math.min(st.fold, len);
          if (len < -0.01) st.folds++;
        }
      }
      // the supports on the drawn course (rail): before, the axles were on it by construction
      if (pv) for (let k = 0; k < n - 1; k++) {
        const d = distTo(C, ps[k].pX, ps[k].pY);
        if (d > st.dev) { st.dev = d; st.devAt = course.name; }
      } else if (!old && V.kind !== "bus") for (let k = 0; k < n; k++) {
        const o = ps[k], part = V.parts[k];
        const sups = part.run === "hung" || part.run === "trail" ? [] : part.run === "end" ? [part.sup[0] > part.len ? part.len + part.gp / 2 : -part.gap / 2] : part.sup;
        for (const a of sups) {
          const d = distTo(C, o.X + o.ux * a, o.Y + o.uy * a);
          if (d > st.dev) { st.dev = d; st.devAt = course.name; }
        }
      }
      for (let k = 0; k < (pv ? 2 * n - 1 : n); k++) {
        const h = k < n ? Math.atan2(ps[k].uy, ps[k].ux) : Math.atan2(ps[k - n].puy, ps[k - n].pux);
        if (Number.isFinite(prev[k])) { const dy = Math.abs(((h - prev[k] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) / R * (0.05 / STEP); if (dy > st.yaw) { st.yaw = dy; st.yawAt = course.name; } }
        prev[k] = h;
      }
    }
  }
  return st;
}
// past the ends of real courses and at their worst points (line 18's 88 degree kink, 87A's turn back on itself)
function ends(D) {
  let bad = 0, n = 0;
  for (const [line, name] of [["18", "FLEX"], ["18", "ULFB"], ["87A", "BUSG"], ["87A", "BUS12"], ["U2", "X"], ["6", "E2C5"]]) {
    const pats = TT.patterns.filter((p) => TT.routes[+p.r][0] === line).slice(0, 4);
    for (const p of pats) {
      const C = resample(decode(p)), V = D.TYPES[name], at = sampler(D.smoothCourse(Float32Array.from(C.rx), Float32Array.from(C.ry), V.kind === "bus" ? "bus" : "rail"));
      for (let s = -V.total; s <= C.total + V.total; s += 0.5) { n++; if (D.articulate(V, at, s).slice(0, V.parts.length).some((o) => !Number.isFinite(o.X + o.Y + o.ux + o.uy))) bad++; }
    }
  }
  return { bad, n };
}

const fmt = (st) => `frames ${st.frames}, overlapping ${st.bad} (deepest ${st.depth.toFixed(3)} m${st.where ? " in " + st.where : ""}), joints apart up to ${st.apart.toFixed(2)} m, joint bend up to ${st.bend.toFixed(1)}°, `
  + (st.fold < Infinity ? `bellows inner side at least ${st.fold.toFixed(3)} m (${st.folds} inside out), ` : "")
  + (st.clear < Infinity ? `the modules' ends under the portals' shells at least ${st.clear.toFixed(3)} m from their sides (${st.out} out, ${st.clearAt}), ` : "")
  + `yaw step up to ${st.yaw.toFixed(2)}°/5 cm (${st.yawAt}), ` + (st.dev ? `supports off the drawn course up to ${st.dev.toFixed(2)} m (${st.devAt}), ` : "") + `NaN ${st.nan}`;
let failed = 0;
const LIMIT = { depth: 0.01, yaw: 1.5 };
for (const name of Object.keys(RUNS)) {
  if (OLD) console.log(`${name} before: ${fmt(drive(OLD, name, true))}`);
  const st = drive(NEW, name, false);
  const ok = st.bad === 0 && st.folds === 0 && st.nan === 0 && st.out === 0 && st.yaw <= LIMIT.yaw;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name} after:  ${fmt(st)}`);
}
const e = ends(NEW);
console.log(`${e.bad ? "FAIL" : "ok  "} past the ends and at the worst points: ${e.n} placements, ${e.bad} not finite`);
if (e.bad) failed++;
// the smoothed courses against the drawn ones, every metre of every tram and bus course: how much of it moves more
// than 25 cm (the rails' own width is 7 cm, a lane is 3 m), and the places moved more than a metre (corners cut short
// in the data, eased to a radius a vehicle can drive)
for (const [kind, label, limit] of [[0, "tram", 0.001], [3, "bus", 0.01]]) {
  let n = 0, far = 0, max = 0;
  const spots = [];
  for (const p of TT.patterns) {
    if (TT.routes[+p.r][1] !== kind) continue;
    const C = resample(decode(p)), S = NEW.smoothCourse(Float32Array.from(C.rx), Float32Array.from(C.ry), kind === 3 ? "bus" : "rail");
    for (let i = 0; i < S.n; i++) {
      const d = Math.hypot(S.x[i] - C.rx[i], S.y[i] - C.ry[i]);
      n++; if (d > 0.25) far++; max = Math.max(max, d);
      if (d > 1) {
        const x = C.rx[i] + p.g[0] / 1e6 * kx, y = C.ry[i] + p.g[1] / 1e6 * ky, s = spots.find((o) => Math.hypot(o.x - x, o.y - y) < 80);
        if (s) s.d = Math.max(s.d, d); else spots.push({ x, y, d, line: TT.routes[+p.r][0] });
      }
    }
  }
  const ok = far / n <= limit;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label} courses: ${n} m, ${(100 * far / n).toFixed(3)} % moved more than 25 cm, at most ${max.toFixed(2)} m; moved more than 1 m at ${spots.length} places`
    + (kind === 0 ? ": " + spots.sort((a, b) => b.d - a.d).map((o) => `${o.line} ${(o.x / kx).toFixed(4)}, ${(o.y / ky).toFixed(4)} ${o.d.toFixed(1)} m`).join("; ") : ""));
}
process.exit(failed ? 1 : 0);
