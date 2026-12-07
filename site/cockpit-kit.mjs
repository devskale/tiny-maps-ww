// The geometry kit for the 3D flight decks (site/cockpit-decks.mjs, drawn by site/cockpit3d.mjs): small vector maths,
// frames to build parts in, colours kept linear, a seeded random for the panels' layouts, ear-clipping for outlines,
// and the mesh with its parts: flat faces, smoothed grids, bevelled prisms over any outline, boxes, cylinders and
// tubes. Per corner its place, normal, colour, how open it is to the light through the windows, a texture coordinate
// and its material. No DOM in here: the checks import it too.

const R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- small vector maths ---------- */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
// a frame: an origin and three axes (u, v, w); a point (x, y, z) in it is o + u x + v y + w z
const frame = (o, u, v, w) => ({ o, u, v, w });
const at = (F, x, y, z) => [F.o[0] + F.u[0] * x + F.v[0] * y + F.w[0] * z, F.o[1] + F.u[1] * x + F.v[1] * y + F.w[1] * z, F.o[2] + F.u[2] * x + F.v[2] * y + F.w[2] * z];
const dir = (F, x, y, z) => norm([F.u[0] * x + F.v[0] * y + F.w[0] * z, F.u[1] * x + F.v[1] * y + F.w[1] * z, F.u[2] * x + F.v[2] * y + F.w[2] * z]);
// a panel's frame: its middle at o, facing back toward the pilots (w), u to the right as they see it (-y), v up
// along the panel, tilted back by `tilt` degrees from upright (and turned by `yaw` to face inboard)
function panelFrame(o, tilt = 0, yaw = 0) {
  const t = tilt * R, y = yaw * R;
  const w = [-Math.cos(t) * Math.cos(y), -Math.cos(t) * Math.sin(y), Math.sin(t)];
  const u = norm([Math.sin(y), -Math.cos(y), 0]);
  const v = norm(cross(w, u));
  return frame(o, u, v, w);
}
// a flat frame lying on a surface (its w up), u to the right (-y), v forward (x), tilted down toward the back by tilt
function flatFrame(o, tilt = 0) {
  const t = tilt * R;
  return frame(o, [0, -1, 0], [Math.cos(t), 0, Math.sin(t)], [-Math.sin(t), 0, Math.cos(t)]);
}

/* ---------- colours: given as sRGB hex, kept linear ---------- */
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const cache = new Map();
function col(hex, k = 1) {
  let c = cache.get(hex);
  if (!c) { const n = parseInt(hex.slice(1), 16); c = [lin((n >> 16) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; cache.set(hex, c); }
  return k === 1 ? c : [c[0] * k, c[1] * k, c[2] * k];
}

/* ---------- a seeded random (the panels' layouts stay the same every time) ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------- triangulating a simple polygon (ear clipping; the outlines here have a few dozen points at most) ---------- */
function triangulate(pts) {
  const n = pts.length, idx = [...Array(n).keys()], out = [];
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) idx.reverse();
  const inside = (p, a, b, c) => {
    const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
    const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
    const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = pts[ia], b = pts[ib], c = pts[ic];
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 1e-12) continue;
      let ok = true;
      for (const j of idx) if (j !== ia && j !== ib && j !== ic && inside(pts[j], a, b, c)) { ok = false; break; }
      if (!ok) continue;
      out.push([ia, ib, ic]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}
// a polygon moved inward by d (each corner along its bisector; for the bevels' inner edge)
function inset(pts, d) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const e1 = norm([p[0] - a[0], p[1] - a[1], 0]), e2 = norm([b[0] - p[0], b[1] - p[1], 0]);
    const n1 = [-e1[1] * s, e1[0] * s], n2 = [-e2[1] * s, e2[0] * s];
    const m = norm([n1[0] + n2[0], n1[1] + n2[1], 0]), k = 1 / Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]);
    return [p[0] + m[0] * d * k, p[1] + m[1] * d * k];
  });
}
// a rounded rectangle's outline (x0..x1, y0..y1, corner radius r)
function rrect(x0, y0, x1, y1, r, seg = 3) {
  const out = [], c = [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]];
  for (const [cx, cy, a0] of c) for (let i = 0; i <= seg; i++) { const a = (a0 + (90 * i) / seg) * R; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}

/* ---------- the mesh: per corner its place, normal, colour, how open it is to the light through the windows (occ),
   a texture coordinate and its material:
     0 matte, 1 a painted panel face (the atlas, with its backlit legends), 2 a display (lit by itself),
     3 glass, 4 a lamp (lit by itself, its colour), 5 metal or lacquer (a sharper sheen), 6 cloth, 7 the backing
     behind the parts (matte; never seen where they meet, orange in scripts/cockpit-gaps.html) ---------- */
const STRIDE = 13;
class Mesh {
  constructor() { this.v = []; this.ix = []; this.glass = []; this.n = 0; }
  vert(p, n, c, occ, uv, m) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], occ, uv ? uv[0] : 0, uv ? uv[1] : 0, m);
    return this.n++;
  }
  tri(a, b, c, list = this.ix) { list.push(a, b, c); }
  // a flat face: corners in order (counter-clockwise seen from the side it faces), its own normal
  face(ps, c, o = {}) {
    const n = o.n || norm(cross(sub(ps[1], ps[0]), sub(ps[ps.length - 1], ps[0])));
    const occ = o.occ ?? 1, m = o.m ?? 0, list = m === 3 ? this.glass : this.ix;
    const ids = ps.map((p, i) => this.vert(p, n, o.cs ? o.cs[i] : c, occ, o.uv ? o.uv[i] : null, m));
    for (let i = 1; i + 1 < ids.length; i++) this.tri(ids[0], ids[i], ids[i + 1], list);
  }
  // a surface from a grid of points (rows along, columns across), its normals smoothed; uvs optional per point
  grid(P, c, o = {}) {
    const rows = P.length, cols = P[0].length, base = this.n, occ = o.occ ?? 1, m = o.m ?? 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = P[Math.max(0, i - 1)][j], b = P[Math.min(rows - 1, i + 1)][j], d = P[i][Math.max(0, j - 1)], e = P[i][Math.min(cols - 1, j + 1)];
      let n = norm(cross(sub(e, d), sub(b, a)));
      if (o.flip) n = mul(n, -1);
      const cc = typeof c === "function" ? c(i, j, P[i][j]) : c;
      this.vert(P[i][j], n, cc, typeof occ === "function" ? occ(i, j, P[i][j]) : occ, o.uv ? o.uv(i, j) : null, m);
    }
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
      const a = base + i * cols + j, b = a + 1, d = a + cols, e = d + 1;
      if (o.flip) { this.tri(a, d, b); this.tri(b, d, e); } else { this.tri(a, b, d); this.tri(b, e, d); }
    }
  }
  // a prism: a polygon in a frame's u-v plane, from w = z0 to w = z1, its front (z1) bevelled by b; the front face
  // painted from the atlas (uv: [u0, v0, u1, v1] over the polygon's bounds) or plain
  prism(F, pts, z0, z1, c, o = {}) {
    const b = Math.min(o.bevel ?? 0.004, (z1 - z0) * 0.45), occ = o.occ ?? 1, m = o.m ?? 0, side = o.side || c;
    const inner = b > 0 ? inset(pts, b) : pts;
    // the front, with its texture over the outline's bounds
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const uvOf = (x, y) => o.uv ? [mix(o.uv[0], o.uv[2], (x - x0) / (x1 - x0 || 1)), mix(o.uv[1], o.uv[3], (y - y0) / (y1 - y0 || 1))] : null;
    const n = F.w, ids = inner.map(([x, y]) => this.vert(at(F, x, y, z1), n, c, occ, uvOf(x, y), o.uv ? (o.fm ?? 1) : m));
    for (const [a, bb, cc] of triangulate(inner)) this.tri(ids[a], ids[bb], ids[cc]);
    if (o.front === "only") return;
    // the bevel and the sides
    const N = pts.length;
    let area = 0;
    for (let i = 0; i < N; i++) { const p = pts[i], q = pts[(i + 1) % N]; area += p[0] * q[1] - q[0] * p[1]; }
    for (let i = 0; i < N; i++) {
      let i0 = i, i1 = (i + 1) % N;
      if (area < 0) [i0, i1] = [i1, i0];
      const p0 = pts[i0], p1 = pts[i1], q0 = inner[i0], q1 = inner[i1];
      if (b > 0) this.face([at(F, p0[0], p0[1], z1 - b), at(F, p1[0], p1[1], z1 - b), at(F, q1[0], q1[1], z1), at(F, q0[0], q0[1], z1)], col("#000000").map((_, k) => mix(c[k], side[k], 0.5) * 1.15), { occ, m: m === 2 ? 0 : m });
      if (z1 - b > z0) this.face([at(F, p0[0], p0[1], z0), at(F, p1[0], p1[1], z0), at(F, p1[0], p1[1], z1 - b), at(F, p0[0], p0[1], z1 - b)], side, { occ: occ * 0.8, m: m === 2 ? 0 : m });
    }
  }
  // a box in a frame: its middle (x, y, z), half sizes (a, b, d), bevelled; the front (+w) face optionally painted
  box(F, x, y, z, a, bh, d, c, o = {}) {
    const pts = o.r ? rrect(x - a, y - bh, x + a, y + bh, Math.min(o.r, a, bh), 2) : [[x - a, y - bh], [x + a, y - bh], [x + a, y + bh], [x - a, y + bh]];
    this.prism(F, pts, z - d, z + d, c, o);
    if (o.back) this.face([at(F, x - a, y - bh, z - d), at(F, x - a, y + bh, z - d), at(F, x + a, y + bh, z - d), at(F, x + a, y - bh, z - d)], o.side || c, { occ: (o.occ ?? 1) * 0.7, m: o.m ?? 0 });
  }
  // a cylinder along a frame's w from z0 to z1 at (x, y), radius r0 at z0 and r1 at z1 (a knob, a column, a lever),
  // its front cap flat
  cyl(F, x, y, z0, z1, r0, r1, c, o = {}) {
    const seg = o.seg || 14, occ = o.occ ?? 1, m = o.m ?? 0, P = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const kn = o.knurl && i % 2 ? 1 - o.knurl : 1;
      P.push([at(F, x + ca * r0 * kn, y + sa * r0 * kn, z0), at(F, x + ca * r1 * kn, y + sa * r1 * kn, z1)]);
    }
    const base = this.n;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, n = dir(F, Math.cos(a), Math.sin(a), (r0 - r1) / Math.max(1e-4, z1 - z0));
      this.vert(P[i][0], n, o.c0 || c, occ * 0.85, null, m); this.vert(P[i][1], n, c, occ, null, m);
    }
    for (let i = 0; i < seg; i++) { const a = base + i * 2; this.tri(a, a + 2, a + 1); this.tri(a + 1, a + 2, a + 3); }
    if (o.cap !== false) {
      const cap = o.capC || c, ids = [];
      for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; ids.push(this.vert(at(F, x + Math.cos(a) * r1, y + Math.sin(a) * r1, z1), F.w, cap, occ, null, m)); }
      for (let i = 1; i + 1 < seg; i++) this.tri(ids[0], ids[i], ids[i + 1]);
    }
  }
  // a tube along a path of points (a yoke's horns, a handle), radius r
  tube(path, r, c, o = {}) {
    const seg = o.seg || 10, occ = o.occ ?? 1, m = o.m ?? 0, base = this.n;
    let ref = [0, 0, 1];
    for (let i = 0; i < path.length; i++) {
      const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      if (Math.abs(dot(t, ref)) > 0.95) ref = [0, 1, 0];
      const nx = norm(cross(t, ref)), ny = cross(t, nx);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, n = add(mul(nx, Math.cos(a)), mul(ny, Math.sin(a)));
        this.vert(add(path[i], mul(n, Array.isArray(r) ? r[i] : r)), n, c, occ, null, m);
      }
    }
    for (let i = 0; i + 1 < path.length; i++) for (let j = 0; j < seg; j++) {
      const a = base + i * (seg + 1) + j, b = a + seg + 1;
      this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1);
    }
  }
  // (the triangles last made first: the decks build the shell first and the near parts after it, so drawn this way
  // round the panel, the controls and the seats fill the depth before the walls behind them, which are then not
  // shaded at all where hidden)
  data() {
    const op = new Uint32Array(this.ix.length);
    for (let i = 0, n = this.ix.length / 3; i < n; i++) op.set(this.ix.slice((n - 1 - i) * 3, (n - i) * 3), i * 3);
    return { v: new Float32Array(this.v), ix: new Uint32Array([...op, ...this.glass]), opaque: this.ix.length, glass: this.glass.length };
  }
}

export { R, clamp, mix, smooth, add, sub, mul, dot, cross, norm, len, lerp3, frame, at, dir, panelFrame, flatFrame, col, rng, triangulate, inset, rrect, Mesh, STRIDE };

