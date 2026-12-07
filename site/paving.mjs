// The paved ground of the airports whose runways the map draws (the 46 of site/runways.mjs), from OpenStreetMap
// (site/data/paving/<ICAO>.json, written by scripts/fetch_paving.py), in the map's paving colour:
// - "piste-grund": the ground inside the airport's fence (its aeroway=aerodrome polygon), under the blocks, fields and
//   grass: what OpenStreetMap maps there (grass, fields, buildings, roads) is drawn over it as anywhere, the rest is
//   paving. Checked against basemap.at's orthophoto at the Austrian airports and Munich: of the ground inside the fence
//   that the map left to the plain land colour, about nine tenths is paved (aprons mapped in pieces, the lanes beside
//   them, the shoulders along runways and taxiways, car parks), a twentieth grass;
// - "piste-saum-osm": the ground along the taxiways, runways, stopways and aprons, a little wider than they are (their
//   paved shoulders), under the grass and fields: where OpenStreetMap has grass mapped, the grass keeps its own edge.
//   app.js's "piste-saum" does the same from the tiles at every other airport;
// - "piste-flaeche": what is mapped as an area: the aprons (also those the tiles leave out or keep only in part),
//   taxiway and runway areas (area:aeroway), helipads, the car parks and road areas inside the fence. Over the grass
//   and fields, under the roads, as the tiles' own aprons ("piste" in app.js).
// An airport's file loads the first time the map is near it from zoom 11, nothing else is downloaded.
// Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
const LOAD_FROM = 11;

// a file (see the script): { icao, g: the fence's polygons, s: how much wider the ground along a line or around an area
// of a is drawn, metres each side (ICAO's shoulders), a: the airport's own areas and b: the other paved areas inside its
// fence, as polygons [[outline], [hole]...], l: the lines [width (m), ...centre]; places as flat lon, lat lists in
// millionths of a degree }
function features(j) {
  const out = [], pt = (r) => { const c = []; for (let i = 0; i + 1 < r.length; i += 2) c.push([r[i] / 1e6, r[i + 1] / 1e6]); return c; };
  for (const [k, h] of [["g", 0], ["a", 1], ["b", 0]]) for (const p of j[k] || []) out.push({ type: "Feature", properties: { k, h, s: j.s }, geometry: { type: "Polygon", coordinates: p.map(pt) } });
  for (const [w, ...r] of j.l || []) out.push({ type: "Feature", properties: { k: "l", w, s: j.s }, geometry: { type: "LineString", coordinates: pt(r) } });
  return out;
}

// a width in metres as a line width in pixels at every zoom (as boden.mjs's M: 0.6 px a metre at zoom 15, at about
// 48 degrees north), the expression m may read the feature's properties
const M = (m) => ["interpolate", ["exponential", 2], ["zoom"], 10, ["*", m, 0.01875], 24, ["*", m, 307.2]];

export function startPaving(map, { airports, file, colour = () => "#AEB6C3" }) {
  const feats = [], loaded = new Map();   // icao -> "loading" | "ok" | "none"
  let busy = false;
  const data = () => ({ type: "FeatureCollection", features: feats });

  function add() {
    // (cheap first: this runs on every change of the style; adding a layer fires styledata at once, busy keeps that out)
    if (busy || map.getLayer("piste-flaeche") || !map.isStyleLoaded() || !map.getLayer("piste")) return;
    busy = true;
    try {
      if (!map.getSource("airport-paving")) map.addSource("airport-paving", { type: "geojson", data: data(), tolerance: 0.2 });
      const order = map.getLayersOrder(), c = colour(), at = (id, d = 0) => (order.includes(id) ? order[order.indexOf(id) + d] : undefined);
      // (the fence's ground under the blocks and fields; the halo right over the tiles' own, under the grass; the areas
      // right over the tiles' aprons)
      map.addLayer({ id: "piste-grund", type: "fill", source: "airport-paving", minzoom: LOAD_FROM, filter: ["==", ["get", "k"], "g"],
        paint: { "fill-color": c } }, at("block") || at("piste-saum") || at("acker"));
      map.addLayer({ id: "piste-saum-osm", type: "line", source: "airport-paving", minzoom: LOAD_FROM,
        filter: ["any", ["==", ["get", "k"], "l"], ["==", ["get", "h"], 1]], layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": c, "line-width": M(["case", ["==", ["get", "k"], "l"], ["+", ["get", "w"], ["*", 2, ["get", "s"]]], ["*", 2, ["get", "s"]]]) } },
        at("piste-saum", 1) || at("acker"));
      map.addLayer({ id: "piste-flaeche", type: "fill", source: "airport-paving", minzoom: LOAD_FROM, filter: ["in", ["get", "k"], ["literal", ["a", "b"]]],
        paint: { "fill-color": c } }, at("piste", 1));
    } catch {} finally { busy = false; }
  }

  function load() {
    if (map.getZoom() < LOAD_FROM) return;
    const b = map.getBounds();
    for (const a of airports) {
      if (loaded.has(a.icao)) continue;
      // (in view or within about 5 km of it)
      if (a.lon < b.getWest() - 0.07 || a.lon > b.getEast() + 0.07 || a.lat < b.getSouth() - 0.05 || a.lat > b.getNorth() + 0.05) continue;
      loaded.set(a.icao, "loading");
      fetch(file(a.icao)).then((r) => (r.ok ? r.json() : null)).then((j) => {
        if (!j) { loaded.set(a.icao, "none"); return; }
        feats.push(...features(j));
        loaded.set(a.icao, "ok");
        add();
        map.getSource("airport-paving")?.setData(data());
      }).catch(() => loaded.delete(a.icao));
    }
  }

  add();
  // (a new style, the other map look: the source and layers again, once it has loaded)
  map.on("styledata", add);
  map.on("idle", add);
  map.on("moveend", load);
  load();
}
