#!/usr/bin/env node
// The coloured bodies of Wien's Gemeindebauten and the parts of the city's building model under them, worked out once
// at build time: site/gemeindebauten.mjs used to do it in the browser at every cell that came, tens of thousands of
// parts a time. The matching is a cheap sampling (as the page did it); the uniting and the mitred offsetting of the
// matched parts is Clipper2 (Angus Johnson's polygon library) compiled to WebAssembly (clipper2-wasm): integer
// arithmetic, so the hairline gaps between the model's parts are no problem, and a thousand polygons in milliseconds.
// Reads site/data/wien/gemeindebauten.json (scripts/build.py) and the building model site/data/wien/bkm/<x>_<y>.json
// (scripts/fetch_bkm.py), writes site/data/wien/gemeindebauten.roofs.json:
//   "b" the bodies, [[row of the Anlage, height, ring, ring ...], ...]: the model's parts that stand in an Anlage,
//       united per height and moved 30 cm outwards with mitred corners (holes inwards), every ring delta-coded as
//       the footprints are
//   "c" per cell of the model, the ids of its parts that stand in an Anlage (the page gives them the height 0, so
//       nothing grey is drawn under a body): the ids as the page gives them, from the cell and the part's place in it
// A part belongs to an Anlage when it touches a footprint in any way (a corner, a sample of its area), so nothing
// grey stands on red ground; a part that floats above the ground (a storey over a passage, which the footprint
// leaves out) belongs when it touches a part that belongs, in plan.
// The Anlagen built since 2019 (scripts/fetch_gembauten_neu.py) have their footprints from OpenStreetMap, one per
// house, and their row an eighth value, OpenStreetMap's height of their houses. The model has most of them by now; a
// house it does not have, or has only in part (its survey lags behind), is a body of its own: the footprint at
// OpenStreetMap's height (15 m where it has none), beside whatever the model has there.
// usage: node scripts/gb_roofs.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const C = await require("clipper2-wasm/dist/umd/clipper2z.js")({ locateFile: (f) => require.resolve("clipper2-wasm/dist/umd/" + f) });
const OUT = 0.3, PREC = 2;   // the offset in metres; the coordinates in metres to centimetres
const KX = 74000, KY = 111000;   // metres per degree in Vienna

// rings as the files keep them: delta-coded micro-degrees -> [lon, lat] closed; and back
const decode = (r) => { const out = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x = i ? x + r[i] : r[i]; y = i ? y + r[i + 1] : r[i + 1]; out.push([x / 1e6, y / 1e6]); } out.push(out[0]); return out; };
const encode = (pts) => { const out = []; let px = 0, py = 0; for (const [x, y] of pts) { const a = Math.round(x * 1e6), b = Math.round(y * 1e6); out.push(a - px, b - py); px = a; py = b; } return out; };
// a local plane in metres (the geometry library works on doubles; metres keep its tolerances sane)
const inRing = (x, y, r) => { let inside = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; };
const boxOfRing = (r) => { let x0 = 180, y0 = 90, x1 = -180, y1 = -90; for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };
// a part touches a footprint when a corner of the part lies in the footprint, a corner of the footprint in the part,
// or a sample of the part's area does (a grid of 5 x 5): as the page's belongs, cheap enough for 667,000 parts
const belongs = (r, rb, fr, fb) => {
  for (const [x, y] of r) if (x >= fb[0] && x <= fb[2] && y >= fb[1] && y <= fb[3] && inRing(x, y, fr)) return true;
  for (const [x, y] of fr) if (x >= rb[0] && x <= rb[2] && y >= rb[1] && y <= rb[3] && inRing(x, y, r)) return true;
  const n = 5;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = rb[0] + ((rb[2] - rb[0]) * (i + 0.5)) / n, y = rb[1] + ((rb[3] - rb[1]) * (j + 0.5)) / n; if (inRing(x, y, r) && x >= fb[0] && x <= fb[2] && y >= fb[1] && y <= fb[3] && inRing(x, y, fr)) return true; }
  return false;
};
// a local plane in metres: Clipper2's paths are [x, y, z] triplets, the outer rings anticlockwise and the holes clockwise
const toPath = (ring) => C.MakePathD(ring.slice(0, -1).flatMap(([x, y]) => [x * KX, y * KY]));
const toLL = (path) => { const v = path.view(), out = []; for (let k = 0; k < v.length; k += 3) out.push([v[k] / KX, v[k + 1] / KY]); return out; };
const t0 = Date.now();
const gb = JSON.parse(readFileSync(join(ROOT, "site", "data", "wien", "gemeindebauten.json"), "utf8"));
// the footprints in a grid of about 150 m for the many questions
const G = 0.002, grid = new Map();
const foot = gb.p.map((p, n) => {
  const rings = p.slice(1).map(decode);
  const f = { n, i: p[0], rings, parts: [], box: boxOfRing(rings[0]) };
  for (let gx = Math.floor(f.box[0] / G); gx <= Math.floor(f.box[2] / G); gx++) for (let gy = Math.floor(f.box[1] / G); gy <= Math.floor(f.box[3] / G); gy++)
    (grid.get(gx + ":" + gy) || grid.set(gx + ":" + gy, []).get(gx + ":" + gy)).push(f);
  return f;
});
const near = (b) => { const out = new Set(); for (let gx = Math.floor(b[0] / G); gx <= Math.floor(b[2] / G); gx++) for (let gy = Math.floor(b[1] / G); gy <= Math.floor(b[3] / G); gy++) for (const f of grid.get(gx + ":" + gy) || []) if (f.box[0] <= b[2] && f.box[2] >= b[0] && f.box[1] <= b[3] && f.box[3] >= b[1]) out.add(f); return out; };
const boxOf = (b) => { const out = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of b) { out[0] = Math.min(out[0], x); out[2] = Math.max(out[2], x); out[1] = Math.min(out[1], y); out[3] = Math.max(out[3], y); } return out; };
console.log("footprints", foot.length, (Date.now() - t0) + " ms");

const hidden = {};          // cell -> ids
const dir = join(ROOT, "site", "data", "wien", "bkm");
const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json");
let parts = 0, matched = 0;
const floating = [];   // parts above the ground, to place after the others
for (const name of files) {
  const cell = name.replace(".json", ""), [cx, cy] = cell.split("_").map(Number), base = ((cx - 1500) * 1000 + (cy - 4700)) * 100000;
  const pack = JSON.parse(readFileSync(join(dir, name), "utf8"));
  pack.p.forEach((part, n) => {
    parts++;
    const [h, b] = part, rings = part.slice(2).map(decode);
    if (!(h > 0) || !rings.length || rings[0].length < 4) return;
    const rb = boxOfRing(rings[0]);
    // a part belongs to one Anlage only: of the footprints it touches, the one latest in the list (the Anlagen built
    // since 2019 follow the city's) wins, so no part is a body of an old Anlage's and a new one's at the same time
    let hit = null;
    for (const f of near(rb)) if (f.i > (hit?.i ?? -1)) { let touches = false; for (const fr of f.rings) { const fb = boxOfRing(fr); if (belongs(rings[0], rb, fr, fb)) { touches = true; break; } } if (touches) hit = f; }
    if (!hit) { if (b > 0) floating.push({ cell, id: base + n, rings, h, box: rb }); return; }
    // (a part of an Anlage under construction or planned: a house from five metres, not the foundations of its site)
    if ((gb.a[hit.i][9] || 0) >= 1 && h < 5) return;
    matched++;
    (hidden[cell] || (hidden[cell] = [])).push(base + n);
    hit.parts.push({ h, rings });
  });
}
console.log("parts", parts, "matched", matched, "floating to place", floating.length, (Date.now() - t0) + " ms");
// each Anlage's parts by height; a floating part (a storey over a passage) belongs when it touches one of them in plan
const byAnlage = new Map();
for (const f of foot) for (const p of f.parts) { const g = byAnlage.get(f.i) || byAnlage.set(f.i, { i: f.i, byH: new Map() }).get(f.i); (g.byH.get(p.h) || g.byH.set(p.h, []).get(p.h)).push(p.rings); }
// the parts in the grid too, so a floating part asks only what lies near it
const pgrid = new Map();
const indexPart = (g, rings) => { const pb = boxOfRing(rings[0]), q = { g, rings, box: pb }; for (let gx = Math.floor(pb[0] / G); gx <= Math.floor(pb[2] / G); gx++) for (let gy = Math.floor(pb[1] / G); gy <= Math.floor(pb[3] / G); gy++) (pgrid.get(gx + ":" + gy) || pgrid.set(gx + ":" + gy, []).get(gx + ":" + gy)).push(q); return q; };
for (const g of byAnlage.values()) for (const rings of [...g.byH.values()].flat()) indexPart(g, rings);
let placed = 0;
for (const fp of floating) {
  const seen = new Set();
  let done = false;
  for (let gx = Math.floor(fp.box[0] / G); gx <= Math.floor(fp.box[2] / G) && !done; gx++) for (let gy = Math.floor(fp.box[1] / G); gy <= Math.floor(fp.box[3] / G) && !done; gy++)
    for (const q of pgrid.get(gx + ":" + gy) || []) {
      if (seen.has(q.g) || fp.box[0] > q.box[2] || fp.box[2] < q.box[0] || fp.box[1] > q.box[3] || fp.box[3] < q.box[1] || !belongs(fp.rings[0], fp.box, q.rings[0], q.box)) continue;
      seen.add(q.g);
      (hidden[fp.cell] || (hidden[fp.cell] = [])).push(fp.id);
      (q.g.byH.get(fp.h) || q.g.byH.set(fp.h, []).get(fp.h)).push(fp.rings);
      indexPart(q.g, fp.rings);
      placed++;
      done = true;
      break;
    }
}
console.log("floating placed", placed, (Date.now() - t0) + " ms");
// the houses from OpenStreetMap that the model lacks (COVERED: the share of a footprint the model's parts must cover)
const pathsOf = (groups) => { const ps = new C.PathsD(); for (const rings of groups) rings.forEach((ring, k) => { const p = toPath(ring); if (C.IsPositiveD(p) !== (k === 0)) C.ReversePathD(p); ps.push_back(p); }); return ps; };
const COVERED = 0.9, DEFAULT_H = 15;
let own = 0;
for (const f of foot) {
  const height = gb.a[f.i][7];
  if (height === undefined) continue;
  let share = 0;
  if (f.parts.length) {
    const a = C.AreaPathsD(pathsOf([f.rings]));
    share = a > 0 ? C.AreaPathsD(C.IntersectD(pathsOf([f.rings]), pathsOf(f.parts.map((p) => p.rings)), C.FillRule.NonZero, PREC)) / a : 1;
  }
  if (COVERED > 0) console.log("  ", f.i, gb.a[f.i][1] || gb.a[f.i][0], "model covers", share.toFixed(2), "of the house;", f.parts.length, "parts, OSM", height, "m");
  if (share >= COVERED) continue;
  const g = byAnlage.get(f.i) || byAnlage.set(f.i, { i: f.i, byH: new Map() }).get(f.i), h = height || ((gb.a[f.i][9] || 0) >= 1 ? 0 : DEFAULT_H);   // (no stand-in height for a house under construction: it stays flat)
  if (h < 5) continue;
  (g.byH.get(h) || g.byH.set(h, []).get(h)).push(f.rings);
  own++;
}
console.log("houses from OpenStreetMap as bodies of their own", own, "of", foot.filter((f) => gb.a[f.i].length > 7).length, "houses", (Date.now() - t0) + " ms");
// the bodies: per Anlage and height united, 30 cm outwards with mitred corners (a hole inwards), delta-coded
const bodies = [];
let orphans = 0;   // holes without an outer ring around them: not expected
for (const g of byAnlage.values()) for (const [h, parts] of g.byH) {
  const ps = new C.PathsD();
  for (const rings of parts) rings.forEach((ring, k) => { const p = toPath(ring); if (C.IsPositiveD(p) !== (k === 0)) C.ReversePathD(p); ps.push_back(p); });
  const u = C.UnionSelfD(ps, C.FillRule.Positive, PREC);
  const off = C.InflatePathsD(u, OUT, C.JoinType.Miter, C.EndType.Polygon, 3, PREC, 0);
  // each hole to the outer ring around it
  const outers = [], holes = [];
  for (let k = 0; k < off.size(); k++) { const path = off.get(k); (C.IsPositiveD(path) ? outers : holes).push(toLL(path)); }
  const bodiesHere = outers.map((r) => [r]);
  for (const hole of holes) { const [x, y] = hole[0]; const owner = outers.findIndex((r) => inRing(x, y, r)); if (owner >= 0) bodiesHere[owner].push(hole); else orphans++; }
  for (const rings of bodiesHere) bodies.push([g.i, h, ...rings.map((r) => encode([...r, r[0]]))]);
}
const out = { b: bodies, c: hidden };
// the check: no body of an Anlage built since 2019 lies in a body of one of the city's list (two red bodies at one
// place flickered, and a tap could open the old Anlage's card)
const isNew = (i) => gb.a[i].length > 7;
const olds = bodies.filter((b) => !isNew(b[0])).map((b) => ({ rings: b.slice(2).map(decode) })).map((o) => ({ ...o, box: boxOf(o.rings[0]) }));
let twins = 0;
// (by area, a grid of samples in the body: neighbouring bodies overlap by their 30 cm rims, which is no twin, a quarter of a
// narrow body's area: a body counts when half of it lies in old ones)
for (const b of bodies) {
  if (!isNew(b[0])) continue;
  const rings = b.slice(2).map(decode), bb = boxOf(rings[0]), n = 12;
  let inside = 0, all = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = bb[0] + ((bb[2] - bb[0]) * (i + 0.5)) / n, y = bb[1] + ((bb[3] - bb[1]) * (j + 0.5)) / n;
    if (!inRing(x, y, rings[0]) || rings.slice(1).some((h) => inRing(x, y, h))) continue;
    all++;
    if (olds.some((o) => x >= o.box[0] && x <= o.box[2] && y >= o.box[1] && y <= o.box[3] && inRing(x, y, o.rings[0]) && !o.rings.slice(1).some((h) => inRing(x, y, h)))) inside++;
  }
  if (all && inside / all >= 0.5) { twins++; console.log("  a new body in an old one:", b[0], gb.a[b[0]][0], inside + "/" + all); }
}
console.log("bodies of new Anlagen in bodies of old ones:", twins, "(0 expected)");
writeFileSync(join(ROOT, "site", "data", "wien", "gemeindebauten.roofs.json"), JSON.stringify(out));
console.log("bodies", bodies.length, "orphan holes", orphans, "cells with hidden parts", Object.keys(hidden).length, "hidden ids", Object.values(hidden).reduce((s, a) => s + a.length, 0), "size", (JSON.stringify(out).length / 1024 / 1024).toFixed(1), "MB", (Date.now() - t0) + " ms");
