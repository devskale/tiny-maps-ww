// An airport's surface close up: the taxiways and taxilanes of its network paved at their width (23 and 15 m) in the
// map's paving colour (the tiles have the aprons, but many taxiways only as thin lines or not at all, and the grass
// showed through where aircraft taxi), and the yellow lines on it (from zoom 13): the taxiways' and taxilanes' centrelines, the
// stands' lead-in lines, and where a taxiway meets a runway the holding position marking (two solid lines on the
// taxiway's side, two dashed ones on the runway's); and the runways' white edge lines. From the taxiway networks
// site/ground.mjs already loads (site/data/taxiways/<ICAO>.json, OpenStreetMap, ODbL): an airport's file is asked for
// when the map is close to it, nothing else is downloaded. One GeoJSON source and four line layers over the map's
// own paving, at least a pixel or so wide so that they stay visible from the cockpit, fading in from zoom 13.
const R = Math.PI / 180;
const YELLOW = "#F2C230";

// the lines of one airport's network, as GeoJSON features (kind: c centreline, lead a stand's lead-in, hs and hd the
// holding position's solid and dashed lines)
function features(G) {
  const ll = (x, y) => [G.lon + x / G.kx, G.lat + y / 111320], out = [];
  // (a run of edges of one kind as one line: far fewer features than one per edge)
  const used = new Uint8Array(G.edges.length);
  for (let id0 = 0; id0 < G.edges.length; id0++) {
    const e0 = G.edges[id0];
    if (used[id0] || e0.k === 2) continue;
    const kind = e0.k === 3 ? "lead" : "c", line = [e0.a, e0.b];
    used[id0] = 1;
    // (on from either end through nodes where only one other edge of the same kind goes on)
    for (const front of [true, false]) {
      for (let g = 0; g < 4000; g++) {
        const n = front ? line[line.length - 1] : line[0], prev = front ? line[line.length - 2] : line[1];
        const on = G.adj[n].filter(([m, id]) => m !== prev && !used[id] && (G.edges[id].k === 3) === (kind === "lead") && G.edges[id].k !== 2);
        if (on.length !== 1 || G.adj[n].length !== 2) break;
        used[on[0][1]] = 1;
        if (front) line.push(on[0][0]); else line.unshift(on[0][0]);
      }
    }
    out.push({ type: "Feature", properties: { kind, lane: e0.k === 1 }, geometry: { type: "LineString", coordinates: line.map((n) => ll(G.x[n], G.y[n])) } });
  }
  // the holding positions before a runway: across the taxiway, 23 m wide, the dashed lines towards the runway
  const rw = G.edges.filter((e) => e.k === 2), rwDist = (x, y) => {
    let bd = Infinity;
    for (const e of rw) {
      const ax = G.x[e.a], ay = G.y[e.a], t = Math.max(0, Math.min(1, ((x - ax) * e.ux + (y - ay) * e.uy) / e.len));
      bd = Math.min(bd, Math.hypot(x - ax - e.ux * e.len * t, y - ay - e.uy * e.len * t));
    }
    return bd;
  };
  for (const n of G.rwHolds || []) {
    const ed = G.adj[n].map(([, id]) => G.edges[id]).find((e) => e.k < 2);
    if (!ed) continue;
    const x = G.x[n], y = G.y[n];
    // (along the taxiway towards the runway)
    let ux = ed.ux, uy = ed.uy;
    if (rwDist(x + ux * 5, y + uy * 5) > rwDist(x - ux * 5, y - uy * 5)) { ux = -ux; uy = -uy; }
    const vx = -uy, vy = ux, half = 11.5;
    for (const [off, kind] of [[-1.3, "hs"], [-0.5, "hs"], [0.5, "hd"], [1.3, "hd"]]) {
      const cx = x + ux * off, cy = y + uy * off;
      out.push({ type: "Feature", properties: { kind }, geometry: { type: "LineString", coordinates: [ll(cx - vx * half, cy - vy * half), ll(cx + vx * half, cy + vy * half)] } });
    }
  }
  return out;
}

// the paving under the taxiways and taxilanes: their runs again, as lines drawn at their width
function paving(G) {
  return features(G).filter((f) => f.properties.kind === "c").map((f) => ({ ...f, properties: { kind: f.properties.lane ? "lane" : "pave" } }));
}

// apts: site/aircraft.mjs's prepared runways (each airport's icao, lat, lon); ground: site/ground.mjs's instance;
// before: the layer to draw under (the aircraft's)
export function startTaxiMarkings(map, apts, ground, { beforeId, stackBefore = () => undefined } = {}) {
  const byIcao = new Map();          // ICAO -> its features, [] when it has no network file
  let timer = 0;
  const data = () => ({ type: "FeatureCollection", features: [...byIcao.values()].flat() });
  function load() {
    clearTimeout(timer);
    if (map.getZoom() < 12) return;
    const c = map.getCenter();
    let changed = false, waiting = false;
    for (const a of apts) {
      if (byIcao.has(a.icao) || Math.abs(a.lat - c.lat) > 0.15 || Math.abs(a.lon - c.lng) > 0.22) continue;
      const G = ground.graphOf(a.icao);
      if (G) { byIcao.set(a.icao, features(G).concat(paving(G))); changed = true; }
      else if (ground._graphs.get(a.icao) === "loading") waiting = true;
      else if (ground._graphs.has(a.icao)) byIcao.set(a.icao, []);
    }
    if (changed) map.getSource("taxi-markings")?.setData(data());
    if (waiting) timer = setTimeout(load, 700);
  }
  const add = () => {
    if (map.getSource("taxi-markings") || !map.getLayer("piste")) return;
    map.addSource("taxi-markings", { type: "geojson", data: data() });
    // (over the map's own airport paving, the streets and the runways' paving, see site/aircraft.mjs, under its labels)
    const before = stackBefore(map) || beforeId;
    const fade = ["interpolate", ["linear"], ["zoom"], 13, 0, 13.8, 0.95];
    // (about 0.15 m wide on the ground, but never under 0.7 px: from the cockpit, looking along a taxiway, they stay)
    const width = ["interpolate", ["exponential", 2], ["zoom"], 13, 0.7, 16, 1, 18, 1.5, 20, 2.5, 22, 7];
    const layer = (id, kinds, paint, minzoom = 13) => map.addLayer({ id, type: "line", source: "taxi-markings", minzoom, filter: ["in", ["get", "kind"], ["literal", kinds]],
      layout: { "line-join": "round", "line-cap": "butt" }, paint: { "line-color": YELLOW, "line-opacity": fade, "line-width": width, ...paint } }, before);
    // (the paving first, under the lines: its width in metres, at 48 degrees north about 0.1 m a pixel at zoom 20; and
    // under the runway's centreline, which it covered where an exit leaves the runway)
    const colour = map.getPaintProperty("piste", "fill-color") || "#AEB6C3";
    const under = map.getLayer("aircraft-runway-centre") ? "aircraft-runway-centre" : before;
    for (const [id, kind, m] of [["taxi-paving", "pave", 23], ["taxi-paving-lane", "lane", 15]]) {
      map.addLayer({ id, type: "line", source: "taxi-markings", minzoom: 11, filter: ["==", ["get", "kind"], kind], layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": colour, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 11, m / 40, 20, m * 10, 24, m * 160] } }, under);
    }
    layer("taxi-centre", ["c", "lead"], {});
    layer("taxi-hold-solid", ["hs"], { "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 0.8, 18, 1.6, 20, 3, 22, 8] }, 14);
    layer("taxi-hold-dashed", ["hd"], { "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 0.8, 18, 1.6, 20, 3, 22, 8], "line-dasharray": [3, 2] }, 14);
    // the runways' white edge lines (their paving is site/aircraft.mjs's "aircraft-runways" source)
    if (map.getSource("aircraft-runways") && !map.getLayer("runway-edges")) {
      map.addLayer({ id: "runway-edges", type: "line", source: "aircraft-runways", minzoom: 13, filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "line-color": "#FFFFFF", "line-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 13.8, 0.85],
          "line-width": ["interpolate", ["exponential", 2], ["zoom"], 13, 0.7, 16, 1.2, 20, 6, 22, 20] } }, before);
    }
    load();
  };
  add();
  map.on("styledata", add);
  map.on("moveend", load);
  void R;
}
