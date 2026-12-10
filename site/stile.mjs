/* ---------- Drawn map styles: Vektor, Pergament, Aufbau, Kartentisch, Pixel ----------
   Pure vector styles drawn directly by MapLibre from the existing OpenMapTiles and Vienna sources (no aerial photos,
   no extra tile fetches, light on data and GPU). Each style keeps every original paint/layout value it changes and
   restores it cleanly when switching back to Spiel or another look. Palettes follow the Bogen "Kartenstile" sheets. */

const HOUSES = { "haus-3d": ["coalesce", ["get", "render_height"], 12], "haus-wien": ["get", "h"] };
const BASES = { "haus-3d": ["coalesce", ["get", "render_min_height"], 0], "haus-wien": ["get", "b"] };
const lidBase = (id) => ["max", BASES[id], ["-", HOUSES[id], 0.45]];
const capOf = (id) => "stile-" + id + "-dach";
const w = (stops) => ["interpolate", ["exponential", 1.7], ["zoom"], ...stops.flat()];

const AUFBAU_ROOF = (h) => ["step", h, "#EE9A72", 16, "#F3C87A", 22, "#F7E8B8", 28, "#A9CFEE", 32, "#7FC0B4"];
const PIXEL_ROOF = (h) => ["step", h, "#C8583C", 24, "#A84C34"];
const HOLZ_WALL = (h) => ["interpolate", ["linear"], h, 6, "#DFC99C", 24, "#C9AD7C", 60, "#9B7E52"];

const SPECS = {
  vektor: {
    hide: ["u-bild", "block", "bahngrund", "acker", "weinberg", "wald", "wiese", "friedhof", "park", "sport", "ufer",
      "piste", "piste-grund", "piste-saum", "piste-saum-osm", "piste-flaeche", "piste-linie", "taxi-paving", "taxi-paving-lane",
      "flachwasser", "sandstrich", "meer"],
    bg: "#03070A",
    wasser: "#05141F",
    bach: "#4FA8EC",
    aussen: "#020508",
    kueste: "#4FA8EC",
    weg: "#124A35",
    gasse: "#1F8259",
    strasse: "#35D08C",
    haupt: "#9CFFD6",
    autobahn: "#9CFFD6",
    autobahnRand: "#1F8259",
    rail: "#8A5A1E",
    ubahnBett: "#081216",
    ubahnSchwellen: "#5A3C14",
    haus: "#06161C",
    hausOutline: "#28B87A",
    wall: () => "#07181E",
    wallGrad: false,
    roof: () => "#0E372A",
    kirchen: "#165740",
    border: "#35D08C",
    borderHalo: "#03070A",
    bezirk: "#1F8259",
    route: "#FF4FA0",
    routeRad: "#35D08C",
    routeCasing: "#3E0C26",
    text: "#D4FFEE",
    textHalo: "#03070A",
    sky: { "sky-color": "#020508", "horizon-color": "#05141C", "fog-color": "#03070A", "sky-horizon-blend": 0.65, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.72, "atmosphere-blend": 0 },
    globeSky: { "sky-color": "#030A0E", "horizon-color": "#35D08C", "fog-color": "#1F8259", "horizon-fog-blend": 0.6, "sky-horizon-blend": 0.8 },
    light: { anchor: "viewport", color: "#9CFFD6", intensity: 0.16, position: [1.4, 215, 42] },
    waterLine: "#4FA8EC",
    parkLine: "#1F8259",
    hauptGlow: "#35D08C",
    hausLine: ["interpolate", ["linear"], ["zoom"], 13.5, "#124A35", 16, "#1F8259", 18, "#35D08C"],
    radar: { bg: "#03070A", block: "#03070A", wasser: "#05141F", park: "#051510", wald: "#051510", gasse: "#1F8259", strasse: "#35D08C", haupt: "#9CFFD6", gleis: "#8A5A1E", route: "#FF4FA0", routeCasing: "#3E0C26" },
  },
  pergament: {
    hide: ["u-bild", "meer"],
    bg: "#ECDFC0",
    block: "#E6D7B4",
    bahngrund: "#DACB9F",
    acker: "#E4D7AE",
    weinberg: "#CFD09B",
    wald: "#9FB27C",
    wiese: "#BAC58C",
    friedhof: "#C6CD9A",
    park: "#BAC58C",
    sport: "#C5C896",
    piste: "#D7C8A2",
    wasser: "#A9C8C8",
    ufer: "#4C7C83",
    bach: "#6E9BA0",
    aussen: "#9BBBBC",
    kueste: "#4C7C83",
    flachwasser: "#B8D4D4",
    sandstrich: "#DFCF9E",
    weg: "#EFE4C8",
    gasse: "#F6EDD5",
    strasse: "#F5E9C6",
    haupt: "#F3E2A9",
    autobahn: "#F3E2A9",
    autobahnRand: "#5C4432",
    rail: "#3B2A20",
    ubahnBett: "#D5C5A0",
    ubahnSchwellen: "#4A3628",
    haus: "#E2B4A1",
    hausOutline: "#3B2A20",
    wall: () => "#EFE3C7",
    wallGrad: true,
    roof: () => "#DFAC97",
    kirchen: "#BD6352",
    border: "#3B2A20",
    borderHalo: "#F6EDD5",
    bezirk: "#5E4838",
    route: "#A3262A",
    routeRad: "#35557C",
    routeCasing: "#F6EDD5",
    routeDash: [2.8, 1.8],
    text: "#2E2018",
    textHalo: "#F6EDD5",
    sky: { "sky-color": "#DFD1AE", "horizon-color": "#ECDFC0", "fog-color": "#ECDFC0", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.75, "fog-ground-blend": 0.58, "atmosphere-blend": 0 },
    globeSky: { "sky-color": "#D4C196", "horizon-color": "#EFE3C6", "fog-color": "#DFCFA8", "horizon-fog-blend": 0.6, "sky-horizon-blend": 0.8 },
    light: { anchor: "viewport", color: "#FFF4DF", intensity: 0.48, position: [1.4, 215, 42] },
    roadInk: "#5C4534",
    roadInkOpacity: 0.42,
    radar: { bg: "#ECDFC0", block: "#E6D7B4", wasser: "#A9C8C8", park: "#BAC58C", wald: "#9FB27C", gasse: "#F6EDD5", strasse: "#F5E9C6", haupt: "#F3E2A9", gleis: "#3B2A20", route: "#A3262A", routeCasing: "#F6EDD5" },
  },
  aufbau: {
    hide: ["u-bild", "meer"],
    bg: "#E8EAD2",
    block: "#DFE2CA",
    bahngrund: "#C8CBB8",
    acker: "#DCE4B8",
    weinberg: "#B5D98E",
    wald: "#52A24E",
    wiese: "#8FD070",
    friedhof: "#7FC26C",
    park: "#8FD070",
    sport: "#7CC766",
    piste: "#C5C9BA",
    wasser: "#4DB6E6",
    ufer: "#C6EDFA",
    bach: "#4DB6E6",
    aussen: "#3EA4D6",
    kueste: "#C6EDFA",
    flachwasser: "#78CCF0",
    sandstrich: "#F2E6BE",
    weg: "#D4CFBA",
    gasse: "#848D99",
    strasse: "#6C7582",
    haupt: "#5A6370",
    autobahn: "#5A6370",
    autobahnRand: "#D4CFBA",
    rail: "#4D5562",
    ubahnBett: "#A9AEB5",
    ubahnSchwellen: "#5B626E",
    haus: AUFBAU_ROOF(["coalesce", ["get", "render_height"], 12]),
    hausOutline: "#C8C3B0",
    wall: () => "#F3EFE4",
    wallGrad: true,
    roof: AUFBAU_ROOF,
    kirchen: "#E58FB3",
    border: "#4B5563",
    borderHalo: "#FFFFFF",
    bezirk: "#5A6472",
    route: "#F0387F",
    routeRad: "#2B66C4",
    routeCasing: "#FFFFFF",
    text: "#242C36",
    textHalo: "#FFFFFF",
    sky: { "sky-color": "#A9D6F2", "horizon-color": "#DFEEF8", "fog-color": "#E5EFE6", "sky-horizon-blend": 0.62, "horizon-fog-blend": 0.72, "fog-ground-blend": 0.55, "atmosphere-blend": 0 },
    globeSky: { "sky-color": "#7AC4ED", "horizon-color": "#FFFFFF", "fog-color": "#C6EDFA", "horizon-fog-blend": 0.55, "sky-horizon-blend": 0.8 },
    light: { anchor: "viewport", color: "#FFFFFF", intensity: 0.52, position: [1.4, 215, 44] },
    roadInk: "#D4CFBA",
    roadInkOpacity: 0.9,
    radar: { bg: "#E8EAD2", block: "#DFE2CA", wasser: "#4DB6E6", park: "#8FD070", wald: "#52A24E", gasse: "#848D99", strasse: "#6C7582", haupt: "#5A6370", gleis: "#4D5562", route: "#F0387F", routeCasing: "#FFFFFF" },
  },
  kartentisch: {
    hide: ["u-bild", "meer"],
    bg: "#D8DBC8",
    block: "#CFCFB9",
    bahngrund: "#C2C0AE",
    acker: "#DFE1CE",
    weinberg: "#C1D09D",
    wald: "#9CB983",
    wiese: "#B3C894",
    friedhof: "#A8BF8C",
    park: "#B3C894",
    sport: "#B3C894",
    piste: "#C5C3B3",
    wasser: "#9BC0D8",
    ufer: "#3D6E92",
    bach: "#5E93B5",
    aussen: "#8AB3CE",
    kueste: "#3D6E92",
    flachwasser: "#AED0E4",
    sandstrich: "#DDD7B4",
    weg: "#EAE7D5",
    gasse: "#FBFAF1",
    strasse: "#F2DC7C",
    haupt: "#E79A82",
    autobahn: "#E79A82",
    autobahnRand: "#1E1E1C",
    rail: "#1E1E1C",
    ubahnBett: "#BDBAA8",
    ubahnSchwellen: "#1E1E1C",
    haus: "#B9B5A2",
    hausOutline: "#59574D",
    wall: HOLZ_WALL,
    wallGrad: true,
    roof: () => "#E4D1A5",
    kirchen: "#9B7E52",
    border: "#1E1E1C",
    borderHalo: "#FBFAF1",
    bezirk: "#3A3A35",
    route: "#D12F2A",
    routeRad: "#2F62A8",
    routeCasing: "#FBFAF1",
    text: "#1E1E1C",
    textHalo: "#FBFAF1",
    sky: { "sky-color": "#B8C8D2", "horizon-color": "#D8DBC8", "fog-color": "#D8DBC8", "sky-horizon-blend": 0.58, "horizon-fog-blend": 0.72, "fog-ground-blend": 0.55, "atmosphere-blend": 0 },
    globeSky: { "sky-color": "#8CA5B5", "horizon-color": "#ECEBE0", "fog-color": "#C8D5DC", "horizon-fog-blend": 0.6, "sky-horizon-blend": 0.8 },
    light: { anchor: "viewport", color: "#FFF7E8", intensity: 0.5, position: [1.4, 215, 42] },
    roadInk: "#1E1E1C",
    roadInkOpacity: 0.72,
    radar: { bg: "#D8DBC8", block: "#CFCFB9", wasser: "#9BC0D8", park: "#B3C894", wald: "#9CB983", gasse: "#FBFAF1", strasse: "#F2DC7C", haupt: "#E79A82", gleis: "#1E1E1C", route: "#D12F2A", routeCasing: "#FBFAF1" },
  },
  pixel: {
    hide: ["u-bild", "meer"],
    bg: "#E4D8AC",
    block: "#DACB9B",
    bahngrund: "#9B95AD",
    acker: "#C8D86C",
    weinberg: "#78B848",
    wald: "#2C6C34",
    wiese: "#5CAC48",
    friedhof: "#4E9244",
    park: "#5CAC48",
    sport: "#8CD060",
    piste: "#A6A0B8",
    wasser: "#3C8CDC",
    ufer: "#84C8F4",
    bach: "#3C8CDC",
    aussen: "#286CB8",
    kueste: "#84C8F4",
    flachwasser: "#60B0EC",
    sandstrich: "#F0DC90",
    weg: "#CFC5A4",
    gasse: "#B4ACC4",
    strasse: "#C8C0D8",
    haupt: "#D8D0E4",
    autobahn: "#D8D0E4",
    autobahnRand: "#241C2C",
    rail: "#241C2C",
    ubahnBett: "#645C80",
    ubahnSchwellen: "#241C2C",
    haus: "#C8583C",
    hausOutline: "#241C2C",
    wall: () => "#7C3424",
    wallGrad: false,
    roof: PIXEL_ROOF,
    kirchen: "#5878B0",
    border: "#241C2C",
    borderHalo: "#F8D838",
    bezirk: "#241C2C",
    route: "#F8D838",
    routeRad: "#8CD060",
    routeCasing: "#241C2C",
    text: "#FFF8DC",
    textHalo: "#241C2C",
    sky: { "sky-color": "#4C90DC", "horizon-color": "#94CEF6", "fog-color": "#C6E4F8", "sky-horizon-blend": 0.55, "horizon-fog-blend": 0.7, "fog-ground-blend": 0.5, "atmosphere-blend": 0 },
    globeSky: { "sky-color": "#1E1838", "horizon-color": "#84C8F4", "fog-color": "#F8D838", "horizon-fog-blend": 0.55, "sky-horizon-blend": 0.75 },
    light: { anchor: "viewport", color: "#FFFFFF", intensity: 0.4, position: [1.4, 215, 45] },
    roadInk: "#241C2C",
    roadInkOpacity: 0.92,
    hausLine: "#241C2C",
    pixelRatio: 0.55,
    radar: { bg: "#E4D8AC", block: "#DACB9B", wasser: "#3C8CDC", park: "#5CAC48", wald: "#2C6C34", gasse: "#B4ACC4", strasse: "#C8C0D8", haupt: "#D8D0E4", gleis: "#241C2C", route: "#F8D838", routeCasing: "#241C2C" },
  },
};

export const STILE_IDS = Object.keys(SPECS);

export function startStil(map, id, { getRadar = () => null, world = false } = {}) {
  const S = SPECS[id];
  if (!S) throw new Error("unknown style: " + id);
  const kept = new Map();
  const keptRadar = new Map();
  const added = [];
  let on = false, sky0, light0, ratio0 = null, styledRadar = null;

  const keep = (m, store, lid, kind, prop, value) => {
    if (!m?.getLayer(lid)) return;
    const k = `${lid}|${kind}|${prop}`;
    if (!store.has(k)) store.set(k, kind === "paint" ? m.getPaintProperty(lid, prop) : m.getLayoutProperty(lid, prop));
    if (kind === "paint") m.setPaintProperty(lid, prop, value);
    else m.setLayoutProperty(lid, prop, value);
  };
  const restore = (m, store) => {
    if (!m) { store.clear(); return; }
    for (const [k, v] of store) {
      const [lid, kind, prop] = k.split("|");
      if (!m.getLayer(lid)) continue;
      try {
        if (kind === "paint") m.setPaintProperty(lid, prop, v);
        else m.setLayoutProperty(lid, prop, v);
      } catch { /* property may not accept undefined on some layers */ }
    }
    store.clear();
  };
  const put = (layer, before) => {
    if (map.getLayer(layer.id)) return;
    map.addLayer(layer, before && map.getLayer(before) ? before : undefined);
    added.push(layer.id);
  };

  function applyRadar(r) {
    if (!on || !r || !r.isStyleLoaded?.() && !r.getLayer("bg")) return;
    if (styledRadar && styledRadar !== r) restore(styledRadar, keptRadar);
    styledRadar = r;
    const R = S.radar;
    const kr = (lid, prop, val) => keep(r, keptRadar, lid, "paint", prop, val);
    kr("bg", "background-color", R.bg);
    kr("block", "fill-color", R.block);
    kr("bahngrund", "fill-color", R.block);
    kr("acker", "fill-color", R.bg);
    kr("weinberg", "fill-color", R.park);
    kr("wald", "fill-color", R.wald);
    kr("wiese", "fill-color", R.park);
    kr("park", "fill-color", R.park);
    kr("friedhof", "fill-color", R.park);
    kr("sport", "fill-color", R.park);
    kr("wasser", "fill-color", R.wasser);
    kr("bach", "line-color", R.wasser);
    kr("ufer", "line-color", S.ufer || R.wasser);
    kr("gasse", "line-color", R.gasse);
    kr("strasse", "line-color", R.strasse);
    kr("haupt", "line-color", R.haupt);
    kr("gleis", "line-color", R.gleis);
    kr("route-casing", "line-color", R.routeCasing);
    kr("route", "line-color", ["match", ["get", "mode"], "rad", S.routeRad, R.route]);
    if (S.hide) for (const hid of S.hide) if (r.getLayer(hid)) keep(r, keptRadar, hid, "layout", "visibility", "none");
  }

  function applyMain() {
    if (!on) return;
    const km = (lid, kind, prop, val) => keep(map, kept, lid, kind, prop, val);
    for (const hid of S.hide || []) km(hid, "layout", "visibility", "none");
    km("bg", "paint", "background-color", S.bg);
    if (S.block) km("block", "paint", "fill-color", S.block);
    if (S.bahngrund) km("bahngrund", "paint", "fill-color", S.bahngrund);
    if (S.acker) km("acker", "paint", "fill-color", S.acker);
    if (S.weinberg) km("weinberg", "paint", "fill-color", S.weinberg);
    if (S.wald) km("wald", "paint", "fill-color", S.wald);
    if (S.wiese) km("wiese", "paint", "fill-color", S.wiese);
    if (S.friedhof) km("friedhof", "paint", "fill-color", S.friedhof);
    if (S.park) km("park", "paint", "fill-color", S.park);
    if (S.sport) km("sport", "paint", "fill-color", S.sport);
    if (S.piste) {
      for (const pid of ["piste", "piste-grund", "piste-flaeche"]) km(pid, "paint", "fill-color", S.piste);
      for (const pid of ["piste-saum", "piste-saum-osm", "piste-linie"]) km(pid, "paint", "line-color", S.piste);
    }
    km("wasser", "paint", "fill-color", S.wasser);
    if (S.ufer) km("ufer", "paint", "line-color", S.ufer);
    km("bach", "paint", "line-color", S.bach);
    km("aussen", "paint", "fill-color", S.aussen);
    km("kueste", "paint", "line-color", S.kueste);
    if (S.flachwasser) km("flachwasser", "paint", "line-color", S.flachwasser);
    if (S.sandstrich) km("sandstrich", "paint", "line-color", S.sandstrich);
    km("weg", "paint", "line-color", S.weg);
    km("gasse", "paint", "line-color", S.gasse);
    km("strasse", "paint", "line-color", S.strasse);
    km("haupt", "paint", "line-color", S.haupt);
    km("autobahn", "paint", "line-color", S.autobahn);
    km("autobahn-rand", "paint", "line-color", S.autobahnRand);
    for (const rid of ["gleis", "bahn-fern", "schienen", "bim-schiene-1", "bim-schiene1", "ubahn-schiene-1", "ubahn-schiene1"]) {
      km(rid, "paint", "line-color", S.rail);
    }
    km("gleis-schwellen", "paint", "line-color", S.ubahnSchwellen);
    km("ubahn-bett", "paint", "line-color", S.ubahnBett);
    km("ubahn-schwellen", "paint", "line-color", S.ubahnSchwellen);
    km("bezirk-grenze", "paint", "line-color", S.bezirk);
    km("land-grenze", "paint", "line-color", S.border);
    km("staat-grenze", "paint", "line-color", S.border);
    km("staat-grenze-halo", "paint", "line-color", S.borderHalo);
    km("haus", "paint", "fill-color", S.haus);
    km("haus", "paint", "fill-outline-color", S.hausOutline);
    km("kirchen", "paint", "fill-extrusion-color", S.kirchen);
    km("kirchen", "paint", "fill-extrusion-vertical-gradient", S.wallGrad);
    km("route-casing", "paint", "line-color", S.routeCasing);
    km("route", "paint", "line-color", ["match", ["get", "mode"], "rad", S.routeRad, S.route]);
    if (S.routeDash) km("route", "paint", "line-dasharray", S.routeDash);
    for (const lid of map.getLayersOrder()) {
      if (lid.startsWith("sn-") && map.getLayer(lid)?.type === "symbol") {
        km(lid, "paint", "text-color", S.text);
        km(lid, "paint", "text-halo-color", S.textHalo);
      }
    }

    // Extra vector accent layers (water shore lines, park outlines, phosphor glow, ink road casings, building contours)
    if (S.waterLine) {
      put({ id: "stile-water-line", type: "line", source: "omt", "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"],
        paint: { "line-color": S.waterLine, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 14, 1.4, 18, 2.4], "line-opacity": 0.9 } }, "weg");
    }
    if (S.parkLine) {
      put({ id: "stile-park-line", type: "line", source: "omt", "source-layer": "park", minzoom: 11,
        paint: { "line-color": S.parkLine, "line-width": 1, "line-dasharray": [2.5, 2], "line-opacity": 0.65 } }, "weg");
    }
    if (S.roadInk) {
      const roadW = (p, s, m) => ["match", ["get", "class"], ["primary", "trunk", "motorway"], p, ["tertiary", "secondary"], s, m];
      put({ id: "stile-road-ink", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12,
        filter: ["all", ["match", ["get", "class"], ["minor", "service", "tertiary", "secondary", "primary", "trunk", "motorway"], true, false], ["!=", ["get", "brunnel"], "tunnel"]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": S.roadInk, "line-opacity": S.roadInkOpacity ?? 0.6,
          "line-width": ["interpolate", ["exponential", 1.7], ["zoom"],
            12, roadW(4.6, 3.0, 1.2),
            14, roadW(8.0, 6.2, 3.6),
            16, roadW(16.0, 12.0, 8.8),
            18, roadW(31.0, 26.8, 20.4),
          ],
        } }, "gasse");
    }
    if (S.hauptGlow) {
      put({ id: "stile-haupt-glow", type: "line", source: "omt", "source-layer": "transportation",
        filter: ["all", ["match", ["get", "class"], ["primary", "trunk", "motorway"], true, false], ["!=", ["get", "brunnel"], "tunnel"]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": S.hauptGlow, "line-blur": 5, "line-opacity": 0.42, "line-width": w([[8, 3.5], [12, 7.5], [15, 16], [18, 40]]) } }, "haupt");
    }
    if (S.hausLine) {
      put({ id: "stile-haus-line", type: "line", source: "omt", "source-layer": "building", minzoom: 13.5,
        paint: { "line-color": S.hausLine, "line-width": ["interpolate", ["linear"], ["zoom"], 13.5, 0.5, 16.5, 1.1, 18.5, 1.6] } },
        map.getLayer("haus-3d") ? "haus-3d" : "route-casing");
    }

    // 3D buildings and optional roof caps (Pergament carmine, Aufbau height-coded pastel, Kartentisch wood, Pixel brick)
    for (const [hid, h] of Object.entries(HOUSES)) {
      if (!map.getLayer(hid)) continue;
      km(hid, "paint", "fill-extrusion-color", S.wall(h));
      km(hid, "paint", "fill-extrusion-vertical-gradient", S.wallGrad);
      if (S.roof) {
        km(hid, "paint", "fill-extrusion-height", lidBase(hid));
        const cap = capOf(hid);
        if (!map.getLayer(cap)) {
          const l = map.getLayer(hid), order = map.getLayersOrder();
          const at = order[order.indexOf(hid) + 1];
          put({
            id: cap, type: "fill-extrusion", source: l.source, ...(l.sourceLayer ? { "source-layer": l.sourceLayer } : {}),
            minzoom: l.minzoom || 14, ...(map.getFilter(hid) ? { filter: map.getFilter(hid) } : {}),
            paint: { "fill-extrusion-color": S.roof(h), "fill-extrusion-height": h, "fill-extrusion-base": lidBase(hid), "fill-extrusion-vertical-gradient": false },
          }, at);
        }
      }
    }
    syncHouses();
  }

  function syncHouses() {
    if (!on) return;
    if (S.roof) {
      for (const hid of Object.keys(HOUSES)) {
        const cap = capOf(hid);
        if (!map.getLayer(hid) || !map.getLayer(cap)) continue;
        const f = map.getFilter(hid), vis = map.getLayoutProperty(hid, "visibility") || "visible";
        if (JSON.stringify(map.getFilter(cap) ?? null) !== JSON.stringify(f ?? null)) map.setFilter(cap, f);
        if ((map.getLayoutProperty(cap, "visibility") || "visible") !== vis) map.setLayoutProperty(cap, "visibility", vis);
      }
    }
    for (const hid of S.hide || []) {
      if (map.getLayer(hid) && (map.getLayoutProperty(hid, "visibility") || "visible") !== "none") {
        keep(map, kept, hid, "layout", "visibility", "none");
      }
    }
    for (const lid of map.getLayersOrder()) {
      if (lid.startsWith("sn-") && map.getLayer(lid)?.type === "symbol" && !kept.has(`${lid}|paint|text-color`)) {
        keep(map, kept, lid, "paint", "text-color", S.text);
        keep(map, kept, lid, "paint", "text-halo-color", S.textHalo);
      }
    }
  }

  const onStyle = () => {
    if (!on) return;
    if (S.roof && Object.keys(HOUSES).some((hid) => map.getLayer(hid) && !map.getLayer(capOf(hid)))) applyMain();
    else syncHouses();
  };

  function add() {
    sky0 = map.getSky?.() ?? null;
    light0 = map.getLight?.() ?? null;
    if (S.pixelRatio) {
      ratio0 = map.getPixelRatio();
      map.setPixelRatio(Math.min(ratio0, S.pixelRatio));
    }
    applyMain();
    if (world && S.globeSky) {
      try { map.setSky?.({ ...S.globeSky, "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0] }); } catch { /* ok */ }
    } else if (S.sky) {
      try { map.setSky?.(S.sky); } catch { /* ok */ }
    }
    if (S.light) { try { map.setLight(S.light); } catch { /* ok */ } }
    const r = getRadar();
    if (r) applyRadar(r);
    map.off("styledata", onStyle);
    map.on("styledata", onStyle);
  }

  function remove() {
    map.off("styledata", onStyle);
    while (added.length) {
      const lid = added.pop();
      if (map.getLayer(lid)) map.removeLayer(lid);
    }
    restore(map, kept);
    restore(styledRadar, keptRadar);
    styledRadar = null;
    if (sky0 !== undefined) { try { map.setSky?.(sky0 || {}); } catch { /* ok */ } }
    if (light0) { try { map.setLight(light0); } catch { /* ok */ } }
    if (ratio0 !== null) { map.setPixelRatio(ratio0); ratio0 = null; }
  }

  return {
    set(v) {
      if (v === on) return;
      on = v;
      if (v) add(); else remove();
      map.triggerRepaint();
    },
    get on() { return on; },
    styleRadar(r) { if (on && r) applyRadar(r); },
    owns(lid, kind, prop, original) {
      const k = `${lid}|${kind}|${prop}`;
      if (!on || !kept.has(k)) return false;
      if (original !== undefined) kept.set(k, original);
      return true;
    },
    refresh() { if (on) { applyMain(); map.triggerRepaint(); } },
  };
}
