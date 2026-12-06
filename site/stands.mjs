// The numbers of the aircraft stands and gates on the apron (OpenStreetMap, site/data/stands, written by
// scripts/fetch_stands.py), at the 46 airports whose runways the map draws. Quiet, from zoom 16: a stand's number in
// ink on the paving (a faint light halo for the aerial look), a gate's in a small ink tag at the building. Under the
// blips and the aircraft, which keep the top. An airport's file loads the first time it is in view close up.
// Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
const FROM = 16;
const LOAD_FROM = 15.5;   // (a little before, so the numbers are there as the zoom reaches them)
const INK = "#0A121E";

export function startStands(map, { airports, file, before = () => undefined }) {
  const feats = [], loaded = new Map();   // icao -> "loading" | "ok" | "none"
  let busy = false;
  const data = () => ({ type: "FeatureCollection", features: feats });

  // the gate's tag: a small rounded box the number sits in (stretched to fit it)
  function tagImage() {
    const s = 2, w = 12 * s, h = 12 * s, r = 3 * s;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.fillStyle = INK;
    g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
    return { img: g.getImageData(0, 0, w, h), opts: { pixelRatio: s, stretchX: [[r, w - r]], stretchY: [[r, h - r]], content: [r, r / 2, w - r, h - r / 2] } };
  }

  function add() {
    // (cheap first: this runs on every change of the style)
    // (adding a layer fires styledata at once, which calls this again: busy keeps that call out)
    if (busy || map.getLayer("stands-gate") || !map.isStyleLoaded()) return;
    busy = true;
    // (a style still settling may refuse; the next styledata or idle tries again)
    try {
      if (!map.hasImage("stand-tag")) { const t = tagImage(); map.addImage("stand-tag", t.img, t.opts); }
      if (!map.getSource("stands")) map.addSource("stands", { type: "geojson", data: data() });
      const size = ["interpolate", ["linear"], ["zoom"], FROM, 10, 18, 13];
      const at = before();
      if (!map.getLayer("stands")) map.addLayer({ id: "stands", type: "symbol", source: "stands", minzoom: FROM, filter: ["==", ["get", "g"], 0],
        layout: { "text-field": ["get", "r"], "text-font": ["Noto Sans Bold"], "text-size": size, "text-padding": 3 },
        paint: { "text-color": INK, "text-opacity": 0.72, "text-halo-color": "rgba(255,255,255,0.25)", "text-halo-width": 0.6 } }, at);
      map.addLayer({ id: "stands-gate", type: "symbol", source: "stands", minzoom: FROM, filter: ["==", ["get", "g"], 1],
        layout: { "text-field": ["get", "r"], "text-font": ["Noto Sans Bold"], "text-size": size, "text-padding": 3,
          "icon-image": "stand-tag", "icon-text-fit": "both", "icon-text-fit-padding": [1, 3, 1, 3] },
        paint: { "text-color": "#F5F8FC", "icon-opacity": 0.72 } }, at);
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
