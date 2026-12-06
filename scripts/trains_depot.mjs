// The trains' models from the side, at scale, laid over their drawings: each type of site/trains.mjs (and the U-Bahn
// and trams of site/vehicles.mjs) drawn flat from its left side as an SVG, and over it in red the real vehicle as the
// makers' data has it (docs/vehicles.md, "Trains"): each car's length over its couplers, the doors' middles, the roof
// and floor heights. Where the red ticks and the model's edges meet, the model is true to size.
//   node scripts/trains_depot.mjs OUT_DIR [TYPE ...]      (all of REF without types)
// Writes OUT_DIR/<TYPE>.svg, 40 px a metre (a 75 m Cityjet is 3,000 px wide).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const { DEPOT } = await import(pathToFileURL(path.join(ROOT, "site", "vehicles.mjs")).href);
const { TYPES, geometry, MT, VS } = DEPOT;
// the drawings: per type its cars from the front (length over couplers, door middles from the car's front end), the
// height of its roof and of its floor, from the sources in docs/vehicles.md
export const REF = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "trains_ref.json"), "utf8"));
const [out, ...want] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const GEO = { city: geometry(false), trains: geometry(true) };
const PX = 40, PAD = 60;
const hex = (c) => "#" + c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("");
const shade = (c, k) => c.map((x) => x * k);
function colourOf(m, V) {
  const base = Math.floor(m + 0.0005);
  switch (base) {
    case MT.PAINT: return V.c1;
    case MT.PAINT2: return V.c2;
    case MT.PAINT3: case MT.DOOR: case MT.DOORL: return V.c3;
    case MT.WIN: case MT.GLASS: return [0.09, 0.11, 0.13];
    case MT.WINS: return [0.16, 0.18, 0.2];
    case MT.ROOF: return V.c2.map((x) => x * 0.94);
    case MT.METAL: return [0.6, 0.62, 0.64];
    case MT.WHEEL: return [0.12, 0.12, 0.13];
    case MT.REDL: return [0.85, 0.02, 0.09];
    case MT.GRAPH: return [0.16, 0.165, 0.18];
    case MT.MASK: return [0.03, 0.03, 0.035];
    case MT.LAMP: return [1, 0.97, 0.88];
    case MT.SIGN: return [0.9, 0.6, 0.1];
    case MT.SHADOW: return null;
    default: return [0.07, 0.07, 0.08];
  }
}
function render(name) {
  const V = TYPES[name], R = REF[name], geo = V.train ? GEO.trains : GEO.city;
  const tris = [], realLen = R?.cars?.reduce((t, c) => t + c.len, 0) || 0, L = Math.max(V.total, realLen), H = 6;
  // (model and drawing both centred: a vehicle stands by its middle)
  let front = (L + V.total) / 2;
  for (const p of V.parts) {
    const x0 = front - p.len;
    const draw = (mi, flip) => {
      if (mi == null) return;
      const m = geo.meshes[mi];
      for (let i = m.first; i < m.first + m.count; i += 3) {
        const pts = [], ns = [0, 0, 0];
        let s = 0, mat = 0;
        for (let k = 0; k < 3; k++) {
          const o = geo.ix[i + k] * VS, a = geo.v[o], sv = geo.v[o + 1], z = geo.v[o + 2];
          const local = flip ? p.len - a : a;
          pts.push([x0 + local, z]); s += flip ? -sv : sv; ns[0] += geo.v[o + 3]; ns[1] += geo.v[o + 4]; ns[2] += geo.v[o + 5]; mat = geo.v[o + 6];
        }
        const c = colourOf(mat, V);
        if (!c) continue;
        const ny = (flip ? -ns[1] : ns[1]) / 3, nz = ns[2] / 3;
        // seen from its left side (+s): faces turned away are skipped, the light from above and the viewer
        if (ny < -0.2 && nz < 0.5) continue;
        tris.push({ s: s / 3, pts, c: shade(c, 0.62 + 0.3 * Math.max(0, ny) + 0.18 * Math.max(0, nz)) });
      }
    };
    draw(p.mi, p.rev); draw(p.di, p.rev); if (p.ji != null) draw(p.ji, false);
    front = x0 - p.gap;
  }
  tris.sort((a, b) => a.s - b.s);
  const W = L * PX + 2 * PAD, HH = H * PX + 2 * PAD + 40;
  const X = (x) => (PAD + (L - x) * PX).toFixed(1), Y = (z) => (PAD + 20 + (H - z) * PX).toFixed(1);
  const svg = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HH}" viewBox="0 0 ${W} ${HH}">`, `<rect width="100%" height="100%" fill="#F2F1EC"/>`,
    `<line x1="${PAD - 20}" y1="${Y(0)}" x2="${W - PAD + 20}" y2="${Y(0)}" stroke="#555" stroke-width="2"/>`];
  // (the model, front at the left as on most drawings)
  for (const t of tris) svg.push(`<polygon points="${t.pts.map(([x, z]) => X(x) + "," + Y(z)).join(" ")}" fill="${hex(t.c)}" stroke="${hex(t.c)}" stroke-width="0.4"/>`);
  if (R) {
    const red = `stroke="#E0001B" stroke-width="2" fill="none"`;
    let f = (L + realLen) / 2;
    for (const c of R.cars) {
      svg.push(`<line x1="${X(f)}" y1="${Y(-0.3)}" x2="${X(f)}" y2="${Y(R.H + 0.4)}" ${red}/>`);
      for (const d of c.doors || []) svg.push(`<line x1="${X(f - d)}" y1="${Y(R.floor ?? 0.6)}" x2="${X(f - d)}" y2="${Y((R.floor ?? 0.6) + 2.0)}" ${red} stroke-dasharray="6 4"/>`);
      if (c.label) svg.push(`<text x="${X(f - c.len / 2)}" y="${Y(-0.7)}" font-family="sans-serif" font-size="14" fill="#E0001B" text-anchor="middle">${c.label} ${c.len} m</text>`);
      f -= c.len;
    }
    svg.push(`<line x1="${X(f)}" y1="${Y(-0.3)}" x2="${X(f)}" y2="${Y(R.H + 0.4)}" ${red}/>`);
    for (const z of [R.H, R.floor].filter((x) => x != null)) svg.push(`<line x1="${PAD - 20}" y1="${Y(z)}" x2="${W - PAD + 20}" y2="${Y(z)}" ${red} stroke-dasharray="2 6"/>`);
  }
  svg.push(`<text x="${PAD}" y="30" font-family="sans-serif" font-size="22" font-weight="700" fill="#1E252D">${V.label} (${name}): model ${V.total.toFixed(2)} m${R ? `, real ${R.cars.reduce((t, c) => t + c.len, 0).toFixed(2)} m` : ""}</text>`);
  svg.push("</svg>");
  fs.writeFileSync(path.join(out, name + ".svg"), svg.join("\n"));
  return { name, model: V.total, real: R ? R.cars.reduce((t, c) => t + c.len, 0) : null };
}
for (const n of want.length ? want : Object.keys(REF)) if (TYPES[n]) console.log(JSON.stringify(render(n)));
