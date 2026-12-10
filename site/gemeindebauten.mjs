// Wiens Gemeindebauten (docs/gemeindebauten.md): the footprints of every Anlage of Wiener Wohnen, from Stadt Wien's
// open data (scripts/fetch_gembauten.py, scripts/build.py -> site/data/wien/gemeindebauten.json). Drawn as a warm red
// on the ground under the houses, as a blip per Anlage from afar, and in 3D as thin slabs over the roofs of the city's
// own building model (see readRoofs), so the Anlagen show from the overview and from the street. A row in the legend
// and a switch in the settings ("tv-gb", on unless switched off). A tap opens the place card with the Anlage's name,
// address, year, flats and Wiener Wohnen's data sheet (app.js openGemeindebau prepared it). Loaded once the view
// reaches Wien.
//
// The data: "a" one row per Anlage, [name, address, Bezirk, year, flats, data sheet (PDF), a point inside its largest
// building]; "p" one row per footprint, [row in "a", ring, ring ...]: a polygon's outer ring first, then its courtyards,
// each ring delta-coded millionths of a degree in one flat list (the first value of an axis absolute), as bkmDecode in
// app.js reads the building model. On the map every footprint is a feature of its own with the Anlage's row in "i".

const COL = "#E0502F", INK = "#0A121E", SEL = "#FF3D8F";
const WIEN = [16.18, 48.11, 16.58, 48.33];   // the city's box: where the layer loads on the pages of Austria and the world
const FROM_ZOOM = 11;                         // the overview: the whole city's Gemeindebauten at a glance
const H_ZOOM = 14;                             // from here the tiles carry every house (grouped by height): the roofs
// how much of a house must lie in a footprint to count as the Anlage's (a share of its area): the link may try
// another value while the right one is found (#gbo=0.3 or ?gbo=0.3)
let OVERLAP = 0;
{
  const v = (location.hash.match(/(?:^|[#&])gbo=([\d.]+)/) || location.search.match(/[?&]gbo=([\d.]+)/) || [])[1];
  if (v != null && +v >= 0 && +v <= 1) OVERLAP = +v;
}
let C = null, data = null, loading = null, fc = null, sel = -1, hTimer = 0;

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  if (typeof document === "undefined") return;
  C.map.on("idle", readRoofs);
  C.map.on("sourcedata", (e) => { if (e.sourceId === "bkm" && !e.isSourceLoaded) readRoofs(); });
  // (the start flight begins far out: the layer comes when the camera arrives, and on Austria's and the world's
  // pages when the view reaches Wien)
  C.map.on("moveend", update);
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function load() {
  return (loading ??= fetch(C.url).then((r) => (r.ok ? r.json() : null)).then((j) => { data = j && Array.isArray(j.a) ? j : { a: [], p: [] }; return data; })
    .catch(() => { loading = null; return null; }));
}

/* ---------- the layer ---------- */
const ring = (r) => {
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < r.length; i += 2) { x = i ? x + r[i] : r[i]; y = i ? y + r[i + 1] : r[i + 1]; out.push([x / 1e6, y / 1e6]); }
  out.push(out[0]);
  return out;
};
export const LAYERS = ["gembau", "gembau-line", "gembau-sel", "gembau-3d", "gembau-sel3d", "gembau-p", "gembau-name"];
let blipH = new Map();     // Anlage -> the height its blip stands on
let lastHouses = -1;     // the houses there were at the last look: new tiles or cells of the city's model mean another look
export const all = () => data.a;
export const partsOf = (i) => fc.features.filter((f) => f.properties.i === i).map((f) => ({ ring: f.geometry.coordinates[0] }));
export const seenKeys = () => [...roofSeen];
export const debug = () => ({ overlap: OVERLAP, seen: roofSeen.size, groups: roofGroups.size, roofs: roofFeats.size, done: fc ? fc.features.filter((f) => f.properties.done).length : -1, parts: fc?.features.length, sample: [...roofFeats.values()].slice(0, 3).map((f) => [f.properties.i, f.properties.h, f.geometry.type]) });
let roofFeats = new Map();   // the coloured houses: key -> feature (one body per Anlage and height) with the Anlage's row "i" and its height "h"
const roofSeen = new Set();  // the map's houses (by key) that are in a group already, so a house in two tiles counts once
const roofGroups = new Map();   // "i|h" -> { i, h, polys: the houses' polygons, dirty: to unite again }
let lastCity = null;          // whether the bodies were last built from the city's model (else from the map tiles)
const ROOF = ["coalesce", ["get", "h"], 0];
function ensureLayers() {
  const map = C.map;
  if (map.getSource("gembau")) return;
  fc = { type: "FeatureCollection", features: data.p.map((p, n) => ({ type: "Feature", id: n, geometry: { type: "Polygon", coordinates: p.slice(1).map(ring) }, properties: { i: p[0] } })) };
  map.addSource("gembau", { type: "geojson", data: fc });
  // on the ground under the houses (above the streets), like a quarter of its own
  const before = ["haus-3d", "route-casing", "sel-ring"].find((id) => map.getLayer(id));
  map.addLayer({ id: "gembau", type: "fill", source: "gembau", minzoom: FROM_ZOOM, paint: { "fill-color": COL, "fill-opacity": 0.42 } }, before);
  map.addLayer({ id: "gembau-line", type: "line", source: "gembau", minzoom: FROM_ZOOM,
    paint: { "line-color": COL, "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], FROM_ZOOM, 0.6, 15, 1.4, 18, 2.5] } }, before);
  map.addLayer({ id: "gembau-sel", type: "line", source: "gembau", filter: ["==", ["get", "i"], -1], layout: { "line-join": "round" },
    paint: { "line-color": SEL, "line-opacity": 0.95, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2, 16, 4] } }, before);
  // a blip per Anlage from afar, where its footprints are a few pixels: on the biggest building's middle, under the
  // stations where blips collide (their sort keys are negative), over the shops; from street level the areas speak
  const img = new Image(64, 64);
  img.onload = () => { try { map.addImage("gembau", img, { pixelRatio: 2 }); } catch {} };
  img.src = iconUrl;
  map.addSource("gembau-p", { type: "geojson", data: { type: "FeatureCollection", features: data.a.map((a, i) => ({ type: "Feature", id: i, geometry: { type: "Point", coordinates: a[6] }, properties: { i, name: a[0], named: a[1] ? 1 : 0 } })) } });
  map.addLayer({ id: "gembau-p", type: "symbol", source: "gembau-p", minzoom: 8, maxzoom: 15.5,
    layout: { "icon-image": "gembau", "icon-size": ["interpolate", ["linear"], ["zoom"], 8, .34, 12, .46, 15, .6], "icon-allow-overlap": false, "icon-padding": 1,
              "symbol-sort-key": 30, "symbol-height-offset": ["coalesce", ["get", "h"], 0] } },
    ["pois-1", "pois-0", "sel-ring"].find((id) => map.getLayer(id)) || before);
  // the name of an Anlage that has one of its own, on its biggest roof from street level; an Anlage under its address
  // alone stays unnamed (the map's street names say it)
  map.addLayer({ id: "gembau-name", type: "symbol", source: "gembau-p", minzoom: 15, filter: ["==", ["get", "named"], 1],
    layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 15, 11.5, 17, 13],
              "text-anchor": "top", "text-offset": [0, 0.9], "text-optional": true, "text-padding": 3, "symbol-height-offset": ["coalesce", ["get", "h"], 0],
              "symbol-sort-key": 30 },
    paint: { "text-color": "#FFF3ED", "text-halo-color": INK, "text-halo-width": 1.6, "text-halo-blur": 0.2 } },
    ["pois-1", "pois-0", "sel-ring"].find((id) => map.getLayer(id)) || before);
  // the houses of the map tiles that stand in a Gemeindebau (see readRoofs), drawn again in the warm red over the
  // grey ones: the same footprints and heights, 30 cm taller so the roof lies over the grey roof, and translucent so
  // the facade keeps its shading under the colour; it comes in with the houses, which fade in from zoom 14 to 14.4
  const ids = map.getStyle().layers.map((l) => l.id), k = ids.indexOf("haus-3d");
  map.addSource("gembau-roof", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const slab = (id, colour, opacity, selected) => ({ id, type: "fill-extrusion", source: "gembau-roof", minzoom: H_ZOOM, ...(selected ? { filter: ["==", ["get", "i"], -1] } : {}),
    paint: { "fill-extrusion-color": colour, "fill-extrusion-opacity": opacity, "fill-extrusion-vertical-gradient": false,
             "fill-extrusion-base": 0, "fill-extrusion-height": ["+", ROOF, 0.3] } });
  const afterHouses = k >= 0 ? ids[k + 1] : before;   // (undefined: on top, when the houses are the last layer)
  // (solid: translucent boxes of neighbouring houses doubled at their joints and let the grey glass show through)
  map.addLayer(slab("gembau-3d", COL, ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, 1], false), afterHouses);
  map.addLayer(slab("gembau-sel3d", SEL, ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, 1], true), afterHouses);
}
let shownNow = false;
function setShown(on) {
  for (const id of LAYERS) if (C.map.getLayer(id)) C.map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  if (!on) hideModelParts(false);  // (off: the model's parts grey again, as the coloured bodies are gone)
  else if (!shownNow) { lastCity = null; readRoofs(); }   // (on again: the bodies and the hidden parts are built again now)
  shownNow = on;
}
// the model's parts marked as a Gemeindebau's are not drawn while the coloured bodies stand for them (their height
// 0: a filter may not read the feature state, a paint property may); on: so, off: the parts as they were
function hideModelParts(on) {
  if (!C.map.getLayer("haus-wien")) return;
  C.map.setPaintProperty("haus-wien", "fill-extrusion-height", on ? ["case", ["boolean", ["feature-state", "gemeindebau"], false], 0, ["get", "h"]] : ["get", "h"]);
  if (!on && C.map.getSource("bkm")) C.map.removeFeatureState({ source: "bkm" });   // (all of the source: nothing else keeps a state there)
}

// onto the map when the view reaches Wien; how many Anlagen there are goes to the legend (C.count)
export async function update() {
  if (!C) return;
  const map = C.map;
  if (!C.on()) { if (map.getSource("gembau")) setShown(false); C.count?.(null); return; }
  const b = map.getBounds(), view = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  if (!data && !(view[2] > WIEN[0] && view[0] < WIEN[2] && view[3] > WIEN[1] && view[1] < WIEN[3] && map.getZoom() >= FROM_ZOOM - 1)) return;
  await load();
  if (!data || !data.a.length || !C.on() || !map.getStyle()) return;
  ensureLayers();
  setShown(true);
  if (sel >= 0) select(sel);
  C.count?.(data.a.length);
}
// the switch: shown or gone at once
export function apply() { return update(); }
export const anlage = (i) => (data?.a[i] ? { name: data.a[i][0], addr: data.a[i][1], pos: data.a[i][6] } : null);

// A ring moved d metres away from the area it encloses, whatever its winding (a hole's ring with -d: towards the
// hole, so the hole shrinks and the house grows all round): every corner along the bisector of its two edges, the
// miter of the two edge normals; a very sharp corner gets the first edge's normal alone
const OUT = 0.3;
function offsetRing(ring, d) {
  const KX = 74000, KY = 111000, n = ring.length - 1;   // (a closed ring: the last point is the first)
  const P = ring.slice(0, n).map(([x, y]) => [x * KX, y * KY]);
  let area = 0;
  for (let i = 0; i < n; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % n]; area += x1 * y2 - x2 * y1; }
  const s = area > 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = P[i], a = P[(i + n - 1) % n], b = P[(i + 1) % n];
    let e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
    const n1 = [(s * e1[1]) / l1, (-s * e1[0]) / l1], n2 = [(s * e2[1]) / l2, (-s * e2[0]) / l2];
    const dot = n1[0] * n2[0] + n1[1] * n2[1];
    let mx = n1[0] + n2[0], my = n1[1] + n2[1];
    let k = 1 + dot;
    if (k < 0.5) { mx = n1[0]; my = n1[1]; k = 1; }   // sharper than 120 degrees
    out.push([(p[0] + (d * mx) / k) / KX, (p[1] + (d * my) / k) / KY]);
  }
  out.push(out[0]);
  return out;
}
// The Anlage under a tap (a finger looks a little round it), -1 when none. In a tilted view MapLibre tests an
// extrusion by its footprint on the ground, so a tap on a roof lands on the ground far behind the house: the roofs
// are tested by hand, by their silhouette on screen (the footprint on the ground and the same at its height), and
// the nearer house wins where two overlap. Then the blip, then the ground.
export function hit(point, finger = false) {
  if (!C?.on() || !fc || !C.map.getLayer("gembau")) return -1;
  const map = C.map, r = finger ? 6 : 2;   // (a bare point made MapLibre answer with every feature of the tile)
  const box = [[point.x - r, point.y - r], [point.x + r, point.y + r]];
  const layers = ["gembau-p", "gembau"].filter((id) => map.getLayer(id));
  if (map.getPitch() > 8) {
    const i = roofHit(point, r);
    if (i >= 0) return i;
  }
  const f = map.queryRenderedFeatures(box, { layers }).sort((a, b) => layers.indexOf(a.layer.id) - layers.indexOf(b.layer.id))[0];
  return f ? +f.properties.i : -1;
}
// a roof's silhouette on screen: a pinhole camera of MapLibre's vertical field of view, a point at height h over a
// ground point at the screen's y standing y - h·sin(2φ)/(2·mpp·cos θ) with φ the ray's angle from the vertical there
function roofHit(point, r) {
  if (!roofFeats.size) return -1;
  const map = C.map, H = map.getCanvas().clientHeight, fov = ((map.getVerticalFieldOfView?.() ?? 36.87) * Math.PI) / 180;
  const f = (H / 2) / Math.tan(fov / 2);   // the focal length in pixels
  const c = map.getCenter(), mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** (map.getZoom() + 8), theta = (map.getPitch() * Math.PI) / 180;
  let best = -1, near = -Infinity;
  for (const rf of roofFeats.values()) {
    const ring = rf.geometry.coordinates[0], h = rf.properties.h;
    const pts = [];
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (const [lng, lat] of ring) {
      const p = map.project([lng, lat]);
      const phi = theta - Math.atan((p.y - H / 2) / f);
      const up = (h * Math.sin(2 * phi)) / (2 * mpp * Math.cos(theta));
      pts.push([p.x, p.y], [p.x, p.y - up]);
      minY = Math.min(minY, p.y - up); maxY = Math.max(maxY, p.y); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    }
    if (point.x < minX - r || point.x > maxX + r || point.y < minY - r || point.y > maxY + r) continue;
    if (!inHull(point, hull(pts))) continue;
    if (maxY > near) { near = maxY; best = rf.properties.i; }
  }
  return best;
}
// Andrew's monotone chain: the convex hull of points on screen
function hull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}
// do the segments ab and cd cross (the touching cases are left to the corner tests around them)
const orient = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const segX = (a, b, c, d) => { const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b); return o1 && o2 && o3 && o4 && o1 !== o2 && o3 !== o4; };
const inHull = (p, h) => {
  let inside = false;
  for (let i = 0, j = h.length - 1; i < h.length; j = i++) {
    const [xi, yi] = h[i], [xj, yj] = h[j];
    if ((yi > p.y) !== (yj > p.y) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
// the Anlage whose card is open: its outline on the ground and its roofs in the map's pink
export function select(i) {
  sel = i;
  if (!C.map.getLayer("gembau-sel")) return;
  for (const id of ["gembau-sel", "gembau-sel3d"]) C.map.setFilter(id, ["==", ["get", "i"], i]);
}
export function unselect() {
  if (sel < 0) return;
  sel = -1;
  for (const id of ["gembau-sel", "gembau-sel3d"]) if (C.map.getLayer(id)) C.map.setFilter(id, ["==", ["get", "i"], -1]);
}

// the houses that stand in the footprints on screen, once the map is idle: the parts of the city's building model
// when the setting "Detaillierte Gebäude" shows it (site/data/wien/bkm: the same survey as the footprints), else the
// map tiles' houses. From zoom 14 the tiles (OpenMapTiles) group every house of a height into one feature, so a house
// is one ring of a feature. A house belongs to a footprint when half of its corners lie in it; each house becomes a
// roof slab with its own footprint and height (gembau-roof), so every slab lies on the house that is drawn and nothing
// hovers. A footprint in none of the houses stays on the ground only, and is looked at again when more of the city's
// model has come (lastHouses). The blips stand on their Anlage's tallest house in 3D
function readRoofs() {
  clearTimeout(hTimer);
  hTimer = setTimeout(() => {
    const map = C.map;
    if (!fc || !map.getSource("gembau-roof") || map.getZoom() < H_ZOOM) return;
    const city = map.getSource("bkm") && map.getLayoutProperty("haus-wien", "visibility") === "visible";
    if (city !== lastCity) {   // (the city's model came or went: the bodies are built again from the houses shown now)
      lastCity = city;
      roofSeen.clear(); roofGroups.clear(); roofFeats.clear(); lastHouses = -1;
      hideModelParts(false);
      for (const f of fc.features) { f.properties.roofed = false; f.properties.done = false; }
      // the coloured bodies stand in for the model's parts, which are not drawn grey under them: so nothing can
      // flicker between grey and red by the graphics card's depth precision, whatever the angle
      if (city) hideModelParts(true);
    }
    const houses = city ? map.querySourceFeatures("bkm") : map.querySourceFeatures("omt", { sourceLayer: "building" });
    const again = houses.length !== lastHouses;
    lastHouses = houses.length;
    const b = map.getBounds(), w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
    const cell = 0.002, grid = new Map(), todo = [];
    for (const f of fc.features) {
      // (footprints that found a house already are looked at again when more houses came: the model loads in cells)
      if ((f.properties.roofed || f.properties.done) && !again) continue;
      const r = f.geometry.coordinates[0];
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 < w || x0 > e || y1 < s || y0 > n) continue;
      f.box = [x0, y0, x1, y1];
      todo.push(f);
      for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++)
        (grid.get(gx + ":" + gy) || grid.set(gx + ":" + gy, []).get(gx + ":" + gy)).push(f);
    }
    if (!todo.length) return;
    const inRing = (x, y, r) => {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    // a house belongs to a footprint when it touches it in any way: a corner of the house in the footprint, a corner
    // of the footprint in the house, a sample of the house's area in the footprint (a grid of 5 x 5), or an edge of
    // one crossing an edge of the other. So nothing grey ever stands on red ground. With a share in the link
    // (gbo=0.5) a house counts only when that much of its area lies in the footprint, by the same samples
    const belongs = (r, fr, box) => {
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      let inF = 0;
      for (const [x, y] of r) if (x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3] && inRing(x, y, fr)) inF++;
      if (!OVERLAP && inF) return true;
      if (!OVERLAP) for (const [x, y] of fr) if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && inRing(x, y, r)) return true;
      const n = 5;
      let area = 0, both = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / n, y = y0 + ((y1 - y0) * (j + 0.5)) / n;
        if (!inRing(x, y, r)) continue;
        area++;
        if (x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3] && inRing(x, y, fr)) both++;
      }
      if (OVERLAP) return area > 0 && both >= area * OVERLAP;
      if (both) return true;
      for (let i = 0; i < r.length - 1; i++) for (let j = 0; j < fr.length - 1; j++) if (segX(r[i], r[i + 1], fr[j], fr[j + 1])) return true;
      return false;
    };
    const tall = new Map();   // Anlage -> the tallest house in it (for the blips)
    let added = false;
    for (const bf of houses) {
      const h = city ? bf.properties.h : bf.properties.render_height ?? 12;
      if (!(h > 0) || bf.properties.hide_3d) continue;
      const g = bf.geometry;
      const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
      for (const poly of polys) {
        const r = poly[0];
        let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
        for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        const key = (city ? "b" : "t") + bf.id + ":" + x0 + "," + y0;   // (the model's parts have no id)
        if (roofSeen.has(key)) continue;
        const seen = new Set();
        for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++)
          for (const f of grid.get(gx + ":" + gy) || []) {
            if (seen.has(f) || f.box[0] > x1 || f.box[2] < x0 || f.box[1] > y1 || f.box[3] < y0) continue;
            seen.add(f);
            if (!belongs(r, f.geometry.coordinates[0], f.box)) continue;
            const i = f.properties.i;
            // (a house in two footprints, or in two Anlagen: it keeps the first; the slab is the same)
            roofSeen.add(key);
            if (city) map.setFeatureState({ source: "bkm", id: bf.id }, { gemeindebau: true });
            const gk = i + "|" + h;
            const g = roofGroups.get(gk) || roofGroups.set(gk, { i, h, polys: [], dirty: true }).get(gk);
            g.polys.push(poly);
            g.dirty = true;
            added = true;
            f.properties.roofed = true;
            tall.set(i, Math.max(tall.get(i) || 0, h));
            break;
          }
      }
    }
    // the parts that float (a storey over a passage, a bridge between houses: they start above the ground, and the
    // footprint leaves the passage out) belong to the Anlage when they touch one of its parts in plan
    const box = (r) => { let x0 = 180, y0 = 90, x1 = -180, y1 = -90; for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };
    for (const bf of houses) {
      const b = city ? bf.properties.b : bf.properties.render_min_height ?? 0;
      if (!(b > 0)) continue;
      const h = city ? bf.properties.h : bf.properties.render_height ?? 12;
      const g = bf.geometry;
      const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
      for (const poly of polys) {
        const key = (city ? "b" : "t") + bf.id + ":" + poly[0][0][0] + "," + poly[0][0][1];
        if (roofSeen.has(key)) continue;
        let hit = null;
        for (const gr of roofGroups.values()) {
          if (gr.polys.some((p) => belongs(poly[0], p[0], box(p[0])))) { hit = gr; break; }
        }
        if (!hit) continue;
        roofSeen.add(key);
        if (city) map.setFeatureState({ source: "bkm", id: bf.id }, { gemeindebau: true });
        // (a floating part is a body of its own from the ground: it reads as part of the house, not as a slab in the air)
        const gk = hit.i + "|" + h;
        const gr = roofGroups.get(gk) || roofGroups.set(gk, { i: hit.i, h, polys: [], dirty: true }).get(gk);
        gr.polys.push(poly);
        gr.dirty = true;
        added = true;
        tall.set(hit.i, Math.max(tall.get(hit.i) || 0, h));
      }
    }
    for (const f of todo) f.properties.done = true;
    if (added) unite();

    if (tall.size && map.getSource("gembau-p")?.updateData) {
      for (const [i, h] of tall) blipH.set(i, Math.max(blipH.get(i) || 0, h));
      map.getSource("gembau-p").updateData({ update: [...tall].map(([i]) => ({ id: i, addOrUpdateProperties: [{ key: "h", value: blipH.get(i) }] })) });
    }
  }, 300);
}

// the houses of an Anlage that share a height become one body (polygon-clipping, MIT, the library the page loads
// for the size comparison too): neighbouring houses in one outline, so no two coloured roofs overlap at a seam; every
// ring of the outline 30 cm outwards, so the body lies around the grey houses and no two faces coincide (coincident
// faces flicker grey and red by the graphics card's depth precision)
let clipper = null;
function unite() {
  const map = C.map;
  const done = (pc) => {
    for (const [gk, g] of roofGroups) {
      if (!g.dirty) continue;
      for (const k of [...roofFeats.keys()]) if (k.startsWith("u:" + gk + "#")) roofFeats.delete(k);
      let polys;
      try { polys = pc.union(...g.polys); } catch { polys = g.polys; }   // (should the library balk at a ring: the houses apart, as before)
      for (const poly of polys) {
        const k = "u:" + gk + "#" + roofFeats.size;
        roofFeats.set(k, { type: "Feature", id: roofFeats.size, geometry: { type: "Polygon", coordinates: [offsetRing(poly[0], OUT), ...poly.slice(1).map((r) => offsetRing(r, -OUT))] }, properties: { i: g.i, h: g.h } });
      }
      g.dirty = false;
    }
    map.getSource("gembau-roof")?.setData({ type: "FeatureCollection", features: [...roofFeats.values()] });
  };
  if (clipper) return done(clipper);
  if (window.polygonClipping) { clipper = window.polygonClipping; return done(clipper); }
  const sc = document.createElement("script");
  sc.src = C.lib;
  sc.onload = () => { clipper = window.polygonClipping; done(clipper); };
  sc.onerror = () => done({ union: (...polys) => polys.map((p) => p) });   // (without the library: the houses apart, seams and all)
  document.head.append(sc);
}

/* ---------- the card ---------- */
// the badge of the legend's row and the card: a house on a warm red square (Lucide building-2 in white)
const GLYPH = '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>';
export const iconUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" rx="5" fill="${COL}" stroke="${INK}" stroke-width="2.6"/>` +
  `<g transform="translate(7.4 7.4) scale(.72)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${GLYPH}</g></svg>`);
// fills the place card (app.js openGemeindebau prepared it): name, address, the year, the flats and the Bezirk as
// rows, the credit Stadt Wien's licence asks for word for word (never translated), and the data sheet
export function showCard(i) {
  const $ = (id) => document.getElementById(id), t = C.tr, [name, addr, bez, year, flats, pdf] = data.a[i];
  $("cardIcon").src = iconUrl;
  $("cardName").textContent = name;
  $("cardKind").hidden = false; $("cardKind").textContent = t("Gemeindebau");
  if (addr) { $("cardAddr").hidden = false; $("cardAddr").textContent = addr; }
  const num = new Intl.NumberFormat(C.locale);
  const rows = [[t("Baujahr"), year ? String(year) : "–"], [t("Wohnungen"), flats ? num.format(flats) : "–"]];
  if (bez) { const bn = C.bezirkName?.(bez); rows.push([t("Bezirk"), bn ? `${bez}. ${bn}` : `${bez}.`]); }
  $("cardHours").hidden = false;
  $("cardHours").replaceChildren(...rows.flatMap(([k, v]) => [el("span", "h-days", k), el("span", "h-times", v)]));
  $("cardCuisine").hidden = false; $("cardCuisine").textContent = t("Gemeindebau der Stadt Wien (Wiener Wohnen)");
  if (pdf && /^https?:\/\//.test(pdf)) { $("cardWeb").hidden = false; $("cardWeb").href = pdf; $("cardWeb").textContent = t("Datenblatt von Wiener Wohnen (PDF)"); }
  const src = $("cardSrc");
  src.hidden = false;
  src.replaceChildren(el("span", "", "Datenquelle: Stadt Wien – data.wien.gv.at"), document.createElement("br"), t("Nach Angabe der Stadt Wien, ohne Gewähr."));
  const credit = src.firstChild;
  if (credit) credit.lang = "de";
}
