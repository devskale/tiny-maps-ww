// Wiens Gemeindebauten (docs/gemeindebauten.md): the footprints of every Anlage of Wiener Wohnen, from Stadt Wien's
// open data (scripts/fetch_gembauten.py, scripts/build.py -> site/data/wien/gemeindebauten.json). Drawn as a clear red
// on the ground under the houses, and in 3D as solid red bodies in place of the city's
// own building model (scripts/gb_roofs.mjs worked the bodies out once at build time), so the Anlagen show from the
// overview and from the street. A row in the legend and a switch in the settings ("tv-gb", on unless switched off).
// A tap opens the place card with the Anlage's name, address, year, flats and Wiener Wohnen's data sheet (app.js
// openGemeindebau prepared it). Loaded once the view reaches Wien.
//
// The data: "a" one row per Anlage, [name, address, Bezirk, year, flats, data sheet (PDF), a point inside its largest
// building]; the Anlagen built since 2019 (scripts/fetch_gembauten_neu.py, not in the city's open data yet) carry four
// values more: OpenStreetMap's height of their houses, which tells the card their source: Wikipedia's lists for the
// row, no data sheet; where the footprint is from ("osm", "bkm": the city's building model, "baustelle": the
// construction site); the status (0 finished, 1 under construction, 2 planned); and 1 when the Gemeindebau is part of
// the building that carries the address. One under construction or planned is purple (PLAN), with the year it is
// finished in in its name; where nothing is captured yet it is a marker on its address point, and its row has no
// footprint. "p" one row per footprint, [row in "a", ring, ring ...]: a polygon's outer ring first, then its courtyards,
// each ring delta-coded millionths of a degree in one flat list (the first value of an axis absolute), as bkmDecode in
// app.js reads the building model. On the map every footprint is a feature of its own with the Anlage's row in "i".
//
// The bodies (gemeindebauten.roofs.json, from zoom 13): "b" one row per body, [row in "a", height, ring, ring ...]:
// the model's parts that stand in the Anlage, united per height and moved 30 cm outwards with mitred corners, so the
// red body lies around the grey part and no two faces coincide (coincident faces flicker by the graphics card's depth
// precision); "c" per cell of the model the ids of its parts that stand in an Anlage: they get the height 0 while the
// bodies are shown, so nothing grey is drawn under a body. The page used to match the parts itself, at every cell that
// came, tens of thousands of parts a time, and to unite and offset them in the browser: that is a build step now.

const COL = "#D81E26", INK = "#0A121E", SEL = "#FF3D8F", PLAN = "#7A3FD9";   // the purple of an Anlage under construction or planned
const WIEN = [16.18, 48.11, 16.58, 48.33];   // the city's box: where the layer loads on the pages of Austria and the world
const FROM_ZOOM = 11;                         // the overview: the whole city's Gemeindebauten at a glance
const ROOF_ZOOM = 13;                         // from here the bodies' file loads (3.6 MB raw, 1.2 MB on the wire)
const H_ZOOM = 14;                            // from here the bodies stand in 3D
let C = null, data = null, loading = null, fc = null, sel = -1;
let roofs = null, roofsLoading = null;        // the bodies' file
let roofFC = null;                            // the bodies as the source's features
let roofFeats = [];                           // the bodies for the hit test and the tiles' houses: { id, i, h, ring, rings, box }
const grid = new Map();                       // the bodies by cell of GRID degrees, to find the body at a point
const GRID = 0.002;
const raised = new Map();                     // body -> the height of the taller grey house of the map tiles in it
let raisedKey = "";
const blipH = new Map();                      // Anlage -> the height its blip stands on
const hiddenCells = new Set();                // the model's cells whose parts got the height 0
let shownNow = false, paintSet = false;

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  if (typeof document === "undefined") return;
  // (the start flight begins far out: the layer comes when the camera arrives, and on Austria's and the world's
  // pages when the view reaches Wien)
  C.map.on("moveend", update);
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function load() {
  return (loading ??= fetch(C.url).then((r) => (r.ok ? r.json() : null)).then((j) => { data = j && Array.isArray(j.a) ? j : { a: [], p: [] }; return data; })
    .catch(() => { loading = null; return null; }));
}
// the bodies' file, once: the source takes them, the names stand on the tallest body of their Anlage, and the model's
// parts in the cells that are in the map already step down
function loadRoofs() {
  return (roofsLoading ??= fetch(C.roofs).then((r) => (r.ok ? r.json() : null)).then((j) => {
    roofs = j && Array.isArray(j.b) ? j : { b: [], c: {} };
    const features = [];
    for (const [i, h, ...rings] of roofs.b) {
      const coords = rings.map(ring);
      features.push({ type: "Feature", id: features.length, geometry: { type: "Polygon", coordinates: coords }, properties: { i, h, s: data?.a[i]?.[9] || 0 } });
      const rf = { id: features.length - 1, i, h, ring: coords[0], rings: coords, box: box(coords[0]) };
      roofFeats.push(rf);
      for (let gx = Math.floor(rf.box[0] / GRID); gx <= Math.floor(rf.box[2] / GRID); gx++)
        for (let gy = Math.floor(rf.box[1] / GRID); gy <= Math.floor(rf.box[3] / GRID); gy++) {
          const k = gx * 100000 + gy;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(rf);
        }
      blipH.set(i, Math.max(blipH.get(i) || 0, h));
    }
    roofFC = { type: "FeatureCollection", features };
    C.map.getSource("gembau-roof")?.setData(roofFC);
    blips();
    if (shownNow) { hideModelParts(true); hideCells(C.cells?.() || []); }
    raisedKey = ""; raise();
    return roofs;
  }).catch(() => { roofsLoading = null; return null; }));
}
const box = (r) => { let x0 = 180, y0 = 90, x1 = -180, y1 = -90; for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };

/* ---------- the layer ---------- */
const ring = (r) => {
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < r.length; i += 2) { x = i ? x + r[i] : r[i]; y = i ? y + r[i + 1] : r[i + 1]; out.push([x / 1e6, y / 1e6]); }
  out.push(out[0]);
  return out;
};
export const LAYERS = ["gembau", "gembau-line", "gembau-mark", "gembau-sel", "gembau-3d", "gembau-sel3d", "gembau-name"];
export const all = () => data.a;
export const partsOf = (i) => fc.features.filter((f) => f.properties.i === i).map((f) => ({ ring: f.geometry.coordinates[0] }));
export const seenKeys = () => [...hiddenCells];
export const debug = () => ({ roofs: roofFeats.length, loaded: !!roofs, cells: roofs ? Object.keys(roofs.c).length : -1, hidden: [...hiddenCells].length, paint: paintSet, sample: roofFeats.slice(0, 3).map((f) => [f.i, f.h]) });
const ROOF = ["coalesce", ["get", "h"], 0];
const status = (i) => data.a[i][9] || 0;         // 0 finished, 1 under construction, 2 planned (the city's rows: 0)
const PLANNED = ["case", [">=", ["get", "s"], 1], PLAN, COL];   // the colour by status, in the ground, the outline and the bodies
const ROMAN = [["M", 1000], ["CM", 900], ["D", 500], ["CD", 400], ["C", 100], ["XC", 90], ["L", 50], ["XL", 40], ["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]];
const roman = (n) => { let s = ""; for (const [r, v] of ROMAN) while (n >= v) { s += r; n -= v; } return s; };
function ensureLayers() {
  const map = C.map;
  if (map.getSource("gembau")) return;
  fc = { type: "FeatureCollection", features: data.p.map((p, n) => ({ type: "Feature", id: n, geometry: { type: "Polygon", coordinates: p.slice(1).map(ring) }, properties: { i: p[0], s: status(p[0]) } })) };
  map.addSource("gembau", { type: "geojson", data: fc });
  // on the ground under the houses (above the streets), like a quarter of its own
  const before = ["haus-3d", "route-casing", "sel-ring"].find((id) => map.getLayer(id));
  map.addLayer({ id: "gembau", type: "fill", source: "gembau", minzoom: FROM_ZOOM, paint: { "fill-color": PLANNED, "fill-opacity": ["case", [">=", ["get", "s"], 1], 0.3, 0.42] } }, before);
  map.addLayer({ id: "gembau-line", type: "line", source: "gembau", minzoom: FROM_ZOOM,
    paint: { "line-color": PLANNED, "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], FROM_ZOOM, 0.6, 15, 1.4, 18, 2.5] } }, before);
  map.addLayer({ id: "gembau-sel", type: "line", source: "gembau", filter: ["==", ["get", "i"], -1], layout: { "line-join": "round" },
    paint: { "line-color": SEL, "line-opacity": 0.95, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2, 16, 4] } }, before);
  // (no blip per Anlage on the map: from afar the badges covered the houses they stand for, and the red speaks for
  // itself; the points stay as the source of the names)
  const t = C.tr, withFootprint = new Set(data.p.map((p) => p[0]));
  const state = (s) => (s === 1 ? ` (${t("in Bau")})` : s === 2 ? ` (${t("geplant")})` : "");
  map.addSource("gembau-p", { type: "geojson", data: { type: "FeatureCollection", features: data.a.map((a, i) => ({ type: "Feature", id: i, geometry: { type: "Point", coordinates: a[6] },
                                                                                                                      properties: { i, s: status(i), named: a[1] ? 1 : 0, mark: withFootprint.has(i) ? 0 : 1, label: roman(a[2]) + ". " + (a[3] || "") + state(status(i)) + "\n" + a[0] } })) } });
  // an Anlage under construction or planned where nothing is captured yet: a purple marker on its address point
  // (after the points' source it reads, and over the houses: under them it stood hidden behind the house in front)
  map.addLayer({ id: "gembau-mark", type: "circle", source: "gembau-p", minzoom: FROM_ZOOM, filter: ["==", ["get", "mark"], 1],
    paint: { "circle-color": PLANNED, "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 3.5, 15, 7, 17, 10], "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 1.5 } },
    ["pois-1", "pois-0", "sel-ring"].find((id) => map.getLayer(id)) || before);
  // every Anlage's name from street level, under its Bezirk in Roman numerals and the year it was built (there is no
  // id of an Anlage that all sources share, so the three say which one it is); an Anlage under its address alone
  // shows the address, after the named ones where the names would overlap
  map.addLayer({ id: "gembau-name", type: "symbol", source: "gembau-p", minzoom: 15,
    layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 15, 11, 17, 12.5],
              "text-line-height": 1.15, "text-max-width": 16, "text-anchor": "top", "text-offset": [0, 0.9], "text-optional": true, "text-padding": 3, "symbol-height-offset": ["coalesce", ["get", "h"], 0],
              "symbol-sort-key": ["case", ["==", ["get", "named"], 1], 10, 20] },
    paint: { "text-color": ["case", [">=", ["get", "s"], 1], "#EFE4FF", "#FFF3ED"], "text-halo-color": INK, "text-halo-width": 1.6, "text-halo-blur": 0.2 } },
    ["pois-1", "pois-0", "sel-ring"].find((id) => map.getLayer(id)) || before);
  // Wiener Wohnen's own houses, which are no Gemeindebauten: the Hausbetreuung's head office, the Service-Center and
  // the Wohnberatung, in the same red with a dark point and their name (site/data/wien/ww_orte.json, kept by hand in
  // scripts/fetch_ww_orte.py: address points from Adressservice Wien, footprints from OpenStreetMap). The body stands
  // a little over the house's own height, so the grey roof does not show through
  fetch(C.roofs.replace("gemeindebauten.roofs.json", "ww_orte.json")).then((r) => (r.ok ? r.json() : [])).then((orte) => {
    if (!orte.length || map.getSource("ww-orte")) return;
    const top = ["pois-1", "pois-0", "sel-ring"].find((id) => map.getLayer(id)) || before;
    map.addSource("ww-haus", { type: "geojson", data: { type: "FeatureCollection", features: orte.filter((o) => o.ring).map((o) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [o.ring] }, properties: { h: (o.h || 20) + 2 } })) } });
    map.addLayer({ id: "ww-haus", type: "fill-extrusion", source: "ww-haus", minzoom: 13,
      paint: { "fill-extrusion-color": COL, "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": 0 } }, map.getLayer("gembau-3d") ? "gembau-3d" : top);
    map.addSource("ww-orte", { type: "geojson", data: { type: "FeatureCollection", features: orte.map((o) => ({ type: "Feature", geometry: { type: "Point", coordinates: o.pos }, properties: { label: o.name + "\n" + o.addr, h: (o.h || 0) + 2 } })) } });
    map.addLayer({ id: "ww-orte", type: "circle", source: "ww-orte", minzoom: 10, maxzoom: 14,
      paint: { "circle-color": "#292929", "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 14, 7], "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2 } }, top);
    map.addLayer({ id: "ww-orte-name", type: "symbol", source: "ww-orte", minzoom: 12.5,
      layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 12.5, 10.5, 17, 13.5], "text-line-height": 1.15, "text-max-width": 9,
                "text-anchor": "top", "text-offset": [0, 0.4], "text-allow-overlap": true, "text-ignore-placement": true, "symbol-height-offset": ["get", "h"] },
      paint: { "text-color": "#292929", "text-halo-color": "#FFFFFF", "text-halo-width": 2 } }, top);
  }).catch(() => {});
  // the bodies: whole houses in the warm red over the grey ones (their parts step down to the height 0), from the
  // ground to 30 cm over the roof; it comes in with the houses, which fade in from zoom 14 to 14.4
  const ids = map.getStyle().layers.map((l) => l.id), k = ids.indexOf("haus-3d");
  map.addSource("gembau-roof", { type: "geojson", data: roofFC || { type: "FeatureCollection", features: [] } });
  const slab = (id, colour, opacity, selected) => ({ id, type: "fill-extrusion", source: "gembau-roof", minzoom: H_ZOOM, ...(selected ? { filter: ["==", ["get", "i"], -1] } : {}),
    paint: { "fill-extrusion-color": selected ? colour : PLANNED, "fill-extrusion-opacity": opacity, "fill-extrusion-vertical-gradient": false,
             "fill-extrusion-base": 0, "fill-extrusion-height": ["+", ["max", ROOF, ["coalesce", ["feature-state", "t"], 0]], 0.3] } });
  const afterHouses = k >= 0 ? ids[k + 1] : before;   // (undefined: on top, when the houses are the last layer)
  // (solid: translucent boxes of neighbouring houses doubled at their joints and let the grey glass show through)
  map.addLayer(slab("gembau-3d", COL, ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, 1], false), afterHouses);
  map.addLayer(slab("gembau-sel3d", SEL, ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, 1], true), afterHouses);
  map.on("idle", raise);
}
// the bodies stand only where the map's houses stand: in the flat view they lie down with them (the footprints speak)
const BODIES = ["gembau-3d", "gembau-sel3d"];
function setShown(on) {
  const up = on && (C.tilted?.() ?? true);
  for (const id of LAYERS) if (C.map.getLayer(id)) C.map.setLayoutProperty(id, "visibility", (BODIES.includes(id) ? up : on) ? "visible" : "none");
  // (Wiener Wohnen's own houses go and come with the Gemeindebauten's switch)
  for (const id of ["ww-haus", "ww-orte", "ww-orte-name"]) if (C.map.getLayer(id)) C.map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  hideModelParts(on && !!roofs);
  if (on && roofs) hideCells(C.cells?.() || []);
  shownNow = on;
}
// the page tells when its houses stand up or lie down (the tilt) and when the city's model takes the tiles' place
export function houses() {
  if (!C || !shownNow || !C.map.getLayer("gembau-3d")) return;
  const up = C.tilted?.() ?? true;
  for (const id of BODIES) C.map.setLayoutProperty(id, "visibility", up ? "visible" : "none");
  if (C.model?.()) lower(); else raisedKey = "";
}
// Where the city's model is not drawn (below its zoom, switched off, not there yet), the grey houses of the map tiles
// stand inside the bodies, with heights of their own (OpenStreetMap's): a taller one stood out of its body with a grey
// roof. The tiles cannot leave single houses out (all houses of one height in a tile are one feature), so each body
// grows to the tallest tile house that stands in its Anlage's bodies, read once the map is idle.
function raise() {
  const map = C.map;
  if (!shownNow || !roofFeats.length || !map.getLayer("gembau-3d")) return;
  if (C.model?.()) { lower(); return; }
  if (!(C.tilted?.() ?? true) || map.getZoom() < H_ZOOM || !map.getSource("omt")) return;
  const c = map.getCenter(), key = [c.lng.toFixed(5), c.lat.toFixed(5), map.getZoom().toFixed(2), Math.round(map.getBearing()), Math.round(map.getPitch())].join();
  if (key === raisedKey) return;
  raisedKey = key;
  for (const f of map.querySourceFeatures("omt", { sourceLayer: "building" })) {
    if (f.properties.hide_3d === true) continue;
    const h = +f.properties.render_height || 12, g = f.geometry;
    for (const poly of g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []) cover(poly[0], h);
  }
}
function lower() {
  if (!raised.size) return;
  raised.clear(); raisedKey = "";
  C.map.removeFeatureState({ source: "gembau-roof" });
}
const inRings = (x, y, rings) => {
  let inside = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const bodyAt = (x, y) => {
  for (const rf of grid.get(Math.floor(x / GRID) * 100000 + Math.floor(y / GRID)) || [])
    if (x >= rf.box[0] && x <= rf.box[2] && y >= rf.box[1] && y <= rf.box[3] && inRings(x, y, rf.rings)) return rf;
  return null;
};
// a tile house belongs to an Anlage when half of its corners, each taken two metres inwards (OpenStreetMap's outline
// and the survey's differ by a metre, and a neighbour's wall touches the body), lie in the Anlage's bodies
function cover(ring, h) {
  const n = ring.length - 1;
  if (n < 3) return;
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90, cx = 0, cy = 0;
  for (let k = 0; k < n; k++) { const [x, y] = ring[k]; cx += x; cy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  let near = false;
  for (let gx = Math.floor(x0 / GRID); gx <= Math.floor(x1 / GRID) && !near; gx++)
    for (let gy = Math.floor(y0 / GRID); gy <= Math.floor(y1 / GRID); gy++) if (grid.has(gx * 100000 + gy)) { near = true; break; }
  if (!near) return;
  cx /= n; cy /= n;
  const step = Math.max(1, Math.ceil(n / 16)), by = new Map();
  let samples = 0;
  for (let k = 0; k < n; k += step) {
    const [x, y] = ring[k], dx = (cx - x) * 0.66, dy = cy - y, d = Math.hypot(dx, dy) * 111000 || 1, m = Math.min(2 / d, 0.5);   // (dx in metres' measure at Wien's latitude)
    const rf = bodyAt(x + (cx - x) * m, y + (cy - y) * m);
    samples++;
    if (!rf) continue;
    if (!by.has(rf.i)) by.set(rf.i, new Set());
    by.get(rf.i).add(rf);
  }
  for (const [i, bodies] of by) {
    let inside = 0;
    for (let k = 0; k < n; k += step) {
      const [x, y] = ring[k], dx = (cx - x) * 0.66, dy = cy - y, d = Math.hypot(dx, dy) * 111000 || 1, m = Math.min(2 / d, 0.5);
      if (bodyAt(x + (cx - x) * m, y + (cy - y) * m)?.i === i) inside++;
    }
    if (inside * 2 < samples) continue;
    for (const rf of bodies) {
      if (h <= rf.h || h <= (raised.get(rf.id) || 0)) continue;
      raised.set(rf.id, h);
      C.map.setFeatureState({ source: "gembau-roof", id: rf.id }, { t: h });
    }
  }
}
// the model's parts marked as a Gemeindebau's are not drawn while the coloured bodies stand for them (their height
// 0: a filter may not read the feature state, a paint property may); off: the parts as they were
function hideModelParts(on) {
  const map = C.map;
  if (!map.getLayer("haus-wien")) return;
  if (on && !paintSet) { map.setPaintProperty("haus-wien", "fill-extrusion-height", ["case", ["boolean", ["feature-state", "gemeindebau"], false], 0, ["get", "h"]]); paintSet = true; }
  if (!on && paintSet) { map.setPaintProperty("haus-wien", "fill-extrusion-height", ["get", "h"]); paintSet = false; hiddenCells.clear(); }
  if (!on && map.getSource("bkm")) map.removeFeatureState({ source: "bkm" });   // (all of the source: nothing else keeps a state there)
}
// the parts of the model's cells that stand in an Anlage get their state (the page tells the cells that came in; the
// file knows their ids: an id is the cell and the part's place in it)
function hideCells(cells) {
  const map = C.map;
  if (!roofs || !map.getSource("bkm") || !shownNow) return;
  for (const k of cells) {
    if (hiddenCells.has(k)) continue;
    const ids = roofs.c[k];
    if (!ids) continue;
    for (const id of ids) map.setFeatureState({ source: "bkm", id }, { gemeindebau: true });
    hiddenCells.add(k);
  }
}
export { hideCells as cellsIn };
// the names stand on their Anlage's tallest body in 3D
function blips() {
  const src = C.map.getSource("gembau-p");
  if (src?.updateData) src.updateData({ update: [...blipH].map(([i, h]) => ({ id: i, addOrUpdateProperties: [{ key: "h", value: h }] })) });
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
  C.count?.(data.a.filter((a, i) => status(i) === 0).length, data.a.filter((a, i) => status(i) !== 0).length);
  if (map.getZoom() >= ROOF_ZOOM && !roofs) loadRoofs();
}
// the switch: shown or gone at once
export function apply() { return update(); }
// an Anlage's key for a link (?gb=, the list at /gb/, scripts/gb_list.py makes the same): "w" and Wiener Wohnen's number
// of the object where the lists have one, else its Bezirk and its name in plain letters
const slug = (t) => String(t).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export function find(key) {
  if (!data) return -1;
  const w = /^w(\d+)$/.exec(key);
  if (w) return data.w && w[1] in data.w ? data.w[w[1]] : -1;
  return data.a.findIndex((a) => `${a[2]}-${slug(a[0])}` === key);
}
export function keyOf(i) {
  const a = data?.a[i]; if (!a) return "";
  const w = data.w && Object.keys(data.w).find((n) => data.w[n] === i);
  return w ? "w" + w : `${a[2]}-${slug(a[0])}`;
}
export const anlage = (i) => (data?.a[i] ? { name: data.a[i][0], addr: data.a[i][1], pos: data.a[i][6] } : null);

// The Anlage under a tap (a finger looks a little round it), -1 when none. In a tilted view MapLibre tests an
// extrusion by its footprint on the ground, so a tap on a roof lands on the ground far behind the house: the bodies
// are tested by hand, by their silhouette on screen (the footprint on the ground and the same at its height), and the
// nearer house wins where two overlap. Then the ground.
export function hit(point, finger = false) {
  if (!C?.on() || !fc || !C.map.getLayer("gembau")) return -1;
  const map = C.map, r = finger ? 6 : 2;   // (a bare point made MapLibre answer with every feature of the tile)
  const around = [[point.x - r, point.y - r], [point.x + r, point.y + r]];
  const layers = ["gembau-mark", "gembau"].filter((id) => map.getLayer(id));
  // (a marker first: it stands for an Anlage without a house of its own, and may lie in front of another's house)
  if (map.getLayer("gembau-mark")) { const m = map.queryRenderedFeatures(around, { layers: ["gembau-mark"] })[0]; if (m) return +m.properties.i; }
  if (map.getPitch() > 8) {
    const i = roofHit(point, r);
    if (i >= 0) return i;
  }
  const f = map.queryRenderedFeatures(around, { layers }).sort((a, b) => layers.indexOf(a.layer.id) - layers.indexOf(b.layer.id))[0];
  return f ? +f.properties.i : -1;
}
// a body's silhouette on screen: a pinhole camera of MapLibre's vertical field of view, a point at height h over a
// ground point at the screen's y standing y - h·sin(2φ)/(2·mpp·cos θ) with φ the ray's angle from the vertical there
function roofHit(point, r) {
  if (!roofFeats.length) return -1;
  const map = C.map, H = map.getCanvas().clientHeight, fov = ((map.getVerticalFieldOfView?.() ?? 36.87) * Math.PI) / 180;
  const f = (H / 2) / Math.tan(fov / 2);   // the focal length in pixels
  const c = map.getCenter(), mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** (map.getZoom() + 8), theta = (map.getPitch() * Math.PI) / 180;
  const ll = map.unproject(point), m = 0.006;   // (a roof's silhouette lies over ground a little behind it: a box of about 400 m around the tap)
  let best = -1, near = -Infinity;
  for (const rf of roofFeats) {
    if (ll.lng < rf.box[0] - m || ll.lng > rf.box[2] + m || ll.lat < rf.box[1] - m || ll.lat > rf.box[3] + m) continue;
    const h = rf.h, pts = [];
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (const [lng, lat] of rf.ring) {
      const p = map.project([lng, lat]);
      const phi = theta - Math.atan((p.y - H / 2) / f);
      const up = (h * Math.sin(2 * phi)) / (2 * mpp * Math.cos(theta));
      pts.push([p.x, p.y], [p.x, p.y - up]);
      minY = Math.min(minY, p.y - up); maxY = Math.max(maxY, p.y); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    }
    if (point.x < minX - r || point.x > maxX + r || point.y < minY - r || point.y > maxY + r) continue;
    if (!inHull(point, hull(pts))) continue;
    if (maxY > near) { near = maxY; best = rf.i; }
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
const inHull = (p, h) => {
  let inside = false;
  for (let i = 0, j = h.length - 1; i < h.length; j = i++) {
    const [xi, yi] = h[i], [xj, yj] = h[j];
    if ((yi > p.y) !== (yj > p.y) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
// the Anlage whose card is open: its outline on the ground and its bodies in the map's pink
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

/* ---------- the card ---------- */
// the badge of the legend's row and the card: a house on a red square (Lucide building-2 in white)
const GLYPH = '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>';
export const iconUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" rx="5" fill="${COL}" stroke="${INK}" stroke-width="2.6"/>` +
  `<g transform="translate(7.4 7.4) scale(.72)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${GLYPH}</g></svg>`);
// fills the place card (app.js openGemeindebau prepared it): name, address, the year, the flats and the Bezirk as
// rows, the credit the data's licence asks for word for word (never translated): Stadt Wien's, or Wikipedia's for an
// Anlage built since 2019, and the data sheet where there is one
export function showCard(i) {
  const $ = (id) => document.getElementById(id), t = C.tr, [name, addr, bez, year, flats, pdf, , osm, quelle, s = 0, teil] = data.a[i];
  $("cardIcon").src = iconUrl;
  $("cardName").textContent = name;
  $("cardKind").hidden = false; $("cardKind").textContent = t("Gemeindebau");
  if (addr) { $("cardAddr").hidden = false; $("cardAddr").textContent = addr; }
  const num = new Intl.NumberFormat(C.locale);
  // an Anlage under construction or planned: the year it will be finished in instead of the year it was, the flats as
  // planned; and when the Gemeindebau is part of the building that carries the address, a line says so
  const rows = s >= 1
    ? [[t("Status"), t(year ? (s === 1 ? "in Bau, Fertigstellung {year}" : "geplant, Fertigstellung {year}") : "geplant", { year })], [t("Wohnungen"), flats ? t("{n} (geplant)", { n: num.format(flats) }) : t("geplant")]]
    : [[t("Baujahr"), year ? String(year) : "–"], [t("Wohnungen"), flats ? num.format(flats) : "–"]];
  if (bez) { const bn = C.bezirkName?.(bez); rows.push([t("Bezirk"), bn ? `${bez}. ${bn}` : `${bez}.`]); }
  if (teil) rows.push([t("Hinweis"), t("Der Gemeindebau ist ein Teil dieses Gebäudes")]);
  // where the footprint is from, for an Anlage the city's open data does not have: OpenStreetMap's building at the
  // address, the city's building model, or the construction site in OpenStreetMap
  if (quelle) rows.push([t("Grundriss"), quelle === "bkm" ? t("Baukörpermodell der Stadt Wien") : quelle === "baustelle" ? t("Baustelle in OpenStreetMap") : quelle === "punkt" ? t("noch nicht erfasst") : "OpenStreetMap"]);
  $("cardHours").hidden = false;
  $("cardHours").replaceChildren(...rows.flatMap(([k, v]) => [el("span", "h-days", k), el("span", "h-times", v)]));
  $("cardCuisine").hidden = false; $("cardCuisine").textContent = t("Gemeindebau der Stadt Wien (Wiener Wohnen)");
  if (pdf && /^https?:\/\//.test(pdf)) { $("cardWeb").hidden = false; $("cardWeb").href = pdf; $("cardWeb").textContent = t("Datenblatt von Wiener Wohnen (PDF)"); }
  const src = $("cardSrc");
  src.hidden = false;
  src.replaceChildren(el("span", "", osm === undefined ? "Datenquelle: Stadt Wien – data.wien.gv.at" : "Datenquelle: Wikipedia – Liste der Wiener Gemeindebauten"),
                      document.createElement("br"), t(osm === undefined ? "Nach Angabe der Stadt Wien, ohne Gewähr." : "Laut Wikipedia, ohne Gewähr."));
  const credit = src.firstChild;
  if (credit) credit.lang = "de";
}
