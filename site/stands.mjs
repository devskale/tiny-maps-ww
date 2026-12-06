// The numbers of the aircraft stands and gates on the apron (OpenStreetMap, site/data/stands, written by
// scripts/fetch_stands.py), at the 46 airports whose runways the map draws. Quiet, from zoom 16: a stand's number in
// ink on the paving (a faint light halo for the aerial look), a gate's in the signs' blue at the building. Under the
// blips and the aircraft, which keep the top. An airport's file loads the first time it is in view close up.
// Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
const FROM = 16;
const LOAD_FROM = 15.5;   // (a little before, so the numbers are there as the zoom reaches them)
const INK = "#0A121E", GATE = "#1E3A5C";   // (a gate in the blue of the map's signs)

// (hidden: while it says so, the layer comes in hidden: flying along, where labels drawn over the houses showed through
// the terminal from the cockpit)
export function startStands(map, { airports, file, before = () => undefined, hidden = () => false }) {
  const feats = [], loaded = new Map();   // icao -> "loading" | "ok" | "none"
  let busy = false;
  const data = () => ({ type: "FeatureCollection", features: feats });

  function add() {
    // (cheap first: this runs on every change of the style)
    // (adding the layer fires styledata at once, which calls this again: busy keeps that call out)
    if (busy || map.getLayer("stands") || !map.isStyleLoaded()) return;
    busy = true;
    // (a style still settling may refuse; the next styledata or idle tries again)
    try {
      if (!map.getSource("stands")) map.addSource("stands", { type: "geojson", data: data() });
      map.addLayer({ id: "stands", type: "symbol", source: "stands", minzoom: FROM,
        layout: { visibility: hidden() ? "none" : "visible", "text-field": ["get", "r"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], FROM, 10, 18, 13], "text-padding": 3 },
        paint: { "text-color": ["match", ["get", "g"], 1, GATE, INK], "text-opacity": 0.72, "text-halo-color": "rgba(255,255,255,0.25)", "text-halo-width": 0.6 } }, before());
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
        if (!j?.p) { loaded.set(a.icao, "none"); return; }
        for (let i = 0; i < j.p.length; i += 4) feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [j.p[i], j.p[i + 1]] }, properties: { r: j.p[i + 2], g: j.p[i + 3] } });
        loaded.set(a.icao, "ok");
        add();
        map.getSource("stands")?.setData(data());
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
