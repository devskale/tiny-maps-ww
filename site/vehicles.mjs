// Trams, buses and the U-Bahn moving over the map, where the timetable says they are right now. Each trip runs from
// stop to stop along its line's real course (data/<city>/transit.json, cut from the operator's GTFS by
// scripts/transit.py); between two stops it moves at an even pace. Seen from above at their real length.

const KIND = { 0: "tram", 1: "metro", 2: "rail", 3: "bus" };
// length in metres and the number of parts, as seen from above
const BODY = { metro: [111, 6], tram: [34, 5], rail: [75, 3], bus: [18, 2] };
const PX_PER_M = 0.5;                       // image size: half a pixel per metre at icon-size 1
const R = Math.PI / 180;

export function startVehicles(map, T, { colour, now, onTap }) {
  const ky = 110540, kx = 111320 * Math.cos(48.2 * R);
  // per pattern: distance along its shape at every shape point and at every stop, and its bounding box
  const P = T.patterns.map((p) => {
    const cum = [0];
    for (let i = 1; i < p.g.length; i++) cum.push(cum[i - 1] + Math.hypot((p.g[i][0] - p.g[i - 1][0]) * kx, (p.g[i][1] - p.g[i - 1][1]) * ky));
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of p.g) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    const route = T.routes[p.r];
    return { ...p, cum, at: p.gi.map((i) => cum[i]), box: [w, s, e, n], kind: KIND[route[1]] || "bus", line: route[0], c: colour(route[0], route[2]),
             starts: p.t.map((t) => t[0]), span: p.o[p.o.length - 1] };
  });

  // one image per kind and colour, drawn on first use: a body in the line's colour, darker joints, a light roof band
  map.on("styleimagemissing", (ev) => {
    const m = /^veh\|(\w+)\|(#[0-9a-fA-F]{6})$/.exec(ev.id);
    if (!m || map.hasImage(ev.id)) return;
    const [len, parts] = BODY[m[1]] || BODY.bus, scale = 2;
    // drawn a little wider than life (about 3.5 times), so it reads as a vehicle and not as a line
    const L = Math.round(len * PX_PER_M * scale) + 4, W = Math.max(14, Math.round(2.6 * 3.5 * PX_PER_M * scale)) + 4;
    const c = document.createElement("canvas"); c.width = W; c.height = L;
    const g = c.getContext("2d"), seg = (L - 4) / parts;
    // one body with an ink outline, the line's colour, a light roof band and dark joints between its parts
    g.fillStyle = "#0A121E"; roundRect(g, 1, 1, W - 2, L - 2, W / 3); g.fill();
    g.fillStyle = m[2]; roundRect(g, 2.6, 2.6, W - 5.2, L - 5.2, W / 3.6); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; roundRect(g, W / 2 - W / 7, 6, W / 3.5, L - 12, 2); g.fill();
    g.fillStyle = "rgba(10,18,30,.85)";
    for (let k = 1; k < parts; k++) g.fillRect(2.6, 2 + k * seg - 0.9, W - 5.2, 1.8);
    // the front: a light windscreen, so you see which way it goes
    g.fillStyle = "#E8F1FF"; roundRect(g, 4, 4, W - 8, Math.max(3, W / 4), 2); g.fill();
    map.addImage(ev.id, g.getImageData(0, 0, W, L), { pixelRatio: scale });
  });

  const empty = { type: "FeatureCollection", features: [] };
  // a shallow tile index: points need no detail levels, and each update re-cuts it
  map.addSource("vehicles", { type: "geojson", data: empty, maxzoom: 14, buffer: 32 });
  const z = ["zoom"];
  map.addLayer({ id: "vehicles", type: "symbol", source: "vehicles", minzoom: 13,
    layout: { "icon-image": ["concat", "veh|", ["get", "k"], "|", ["get", "c"]], "icon-rotate": ["get", "b"], "icon-rotation-alignment": "map",
              "icon-pitch-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true,
              // real length from close up; a little larger further out, so a bus does not shrink to a dot
              "icon-size": ["interpolate", ["exponential", 2], z, 13, 0.55, 15, 0.9, 16, 1.26, 19, 10],
              "symbol-sort-key": ["match", ["get", "k"], "metro", 3, "tram", 2, 1],
              "text-field": ["step", z, "", 15.2, ["get", "l"]], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, -1.3],
              "text-optional": true, "text-allow-overlap": false },
    paint: { "text-color": "#F5F8FC", "text-halo-color": "#0A121E", "text-halo-width": 1.6 } });

  let lastAt = 0, raf = 0, on = true;
  const live = [];
  function positions() {
    const { day, sec } = now();
    const b = map.getBounds(), pad = 0.01;
    const view = [b.getWest() - pad, b.getSouth() - pad, b.getEast() + pad, b.getNorth() + pad];
    const feats = [];
    live.length = 0;
    for (let pi = 0; pi < P.length; pi++) {
      const p = P[pi];
      if (p.box[2] < view[0] || p.box[0] > view[2] || p.box[3] < view[1] || p.box[1] > view[3]) continue;
      // trips of today, and of yesterday still running after midnight
      for (const [d, t] of [[day, sec], [(day + 6) % 7, sec + 86400]]) {
        const bit = 1 << d;
        // first departures between now minus the trip's length and now: binary search on the sorted list
        let lo = 0, hi = p.starts.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (p.starts[mid] < t - p.span) lo = mid + 1; else hi = mid; }
        for (let j = lo; j < p.starts.length && p.starts[j] <= t; j++) {
          if (!(p.t[j][1] & bit)) continue;
          const el = t - p.starts[j];
          let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= el) k++;
          const f = Math.min(1, (el - p.o[k]) / Math.max(1, p.o[k + 1] - p.o[k]));
          const along = p.at[k] + (p.at[k + 1] - p.at[k]) * f;
          let i = Math.max(1, p.gi[k]); while (i < p.cum.length - 1 && p.cum[i] < along) i++;
          const a = p.g[i - 1], c = p.g[i], u = (along - p.cum[i - 1]) / Math.max(1e-6, p.cum[i] - p.cum[i - 1]);
          const x = a[0] + (c[0] - a[0]) * u, y = a[1] + (c[1] - a[1]) * u;
          if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) continue;
          const bearing = Math.atan2((c[0] - a[0]) * kx, (c[1] - a[1]) * ky) / R;
          live.push({ pi, j, k });
          feats.push({ type: "Feature", id: live.length - 1, geometry: { type: "Point", coordinates: [x, y] }, properties: { k: p.kind, c: p.c, l: p.line, b: bearing } });
        }
      }
    }
    return { type: "FeatureCollection", features: feats };
  }
  // four updates a second while the map stands still and shows them; none while it is dragged or zoomed (each update
  // makes the map place its symbols again, which would make the drag stutter), hidden or zoomed far out
  function tick(ts) {
    raf = requestAnimationFrame(tick);
    if (!on || document.hidden || map.getZoom() < 13 || map.isMoving() || ts - lastAt < 250) return;
    lastAt = ts;
    map.getSource("vehicles")?.setData(positions());
  }
  raf = requestAnimationFrame(tick);

  map.on("click", "vehicles", (e) => {
    const f = e.features?.[0];
    const v = f && live[f.id];
    if (!v) return;
    e.preventDefault?.();
    const p = P[v.pi], next = T.stops[p.s[Math.min(p.s.length - 1, v.k + 1)]]?.[0], end = T.stops[p.s[p.s.length - 1]]?.[0];
    onTap({ line: p.line, kind: p.kind, towards: end, next, pos: f.geometry.coordinates });
  });
  map.on("mouseenter", "vehicles", () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", "vehicles", () => { map.getCanvas().style.cursor = ""; });

  return {
    show(v) { on = v; map.setLayoutProperty("vehicles", "visibility", v ? "visible" : "none"); if (!v) map.getSource("vehicles")?.setData(empty); },
    stop() { cancelAnimationFrame(raf); },
  };
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
