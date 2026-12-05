/* ---------- ground and facades close up (the Bogen page "Boden und Fassaden" of the file tiny vienna) ----------
   From about zoom 16 the streets are streets: asphalt with Austrian markings (white, dashed centre lines, edge lines
   out in the country), pavements with a granite kerb in towns, zebra crossings, cobbles on pedestrian streets and
   squares, sandy gravel on park paths, grass with a grain. From zoom 17 the houses get facades: the Viennese Altbau
   (stucco window surrounds, tall box windows, a banded ground floor with shops or a gate), the Gemeindebau of the
   1920s and of the post-war years, glass offices, plain houses out in the country and, in the west, Tyrolean ones with
   a wooden balcony and gable.
   All of it is drawn once on canvases here and given to MapLibre as a handful of images (patterns), shared by every
   street and house; nothing per building. Both looks have their own colours: the game map's (lavender, light), and
   Miniatur's (warm plaster, model railway), where the clean streets also cover the cars on the aerial photo.

   How MapLibre draws patterns sets a few rules (worked out on the map, see the Bogen page):
   - a line pattern is stretched across the line's width and keeps its proportions along it, so a street's picture
     is its cross-section (lanes, markings) at its real width in metres;
   - a fill or wall pattern keeps one size in pixels for the whole map at one whole zoom level (the size it has at
     floor(zoom)), on near and far tiles alike. So the facade and ground pictures are drawn again for each whole zoom
     level, at their size in metres there, into the same images (updateImage, no new layout): a storey is always 4 m.
     They always repeat in whole storeys from the ground (the pattern starts at a fixed place on every tile, and
     storeys of a power of two pixels keep it in step across tiles);
   - a wall pattern covers the roof too: the wall ends half a metre under the top and a plain lid closes it (the game
     look here, Miniatur its own key-coloured lid, see miniatur.mjs);
   - the ground floor is a band of its own (a second extrusion from the ground to 4 m), the upper storeys start there.
   The power setting "Sparsam" (or data saving) draws the streets at their width in plain colours and no facades. */

// a width in metres as a line width in pixels at every zoom (as app.js's M: 1.2 px a metre at zoom 16)
const M = (m) => ["interpolate", ["exponential", 2], ["zoom"], 15, typeof m === "number" ? m * 0.6 : ["*", m, 0.6], 24, typeof m === "number" ? m * 307.2 : ["*", m, 307.2]];
const STOREY = 4;           // the Altbau's storey (and the cell every facade picture is drawn in), metres
const EG = 4;               // the ground floor band, metres
const LID = 0.5;            // the plain lid on top of a patterned house, metres
const FACADES_FROM = 17, FACADES_OFF = 16.8;   // (a little lower going out, so a zoom around 17 does not lay out the houses again and again)
const GROUND_FROM = 16;
const HOUSE = ["#AEBACB", "#A6B4C7", "#9FAFC4"];   // (app.js's houses, for the game look's lids)

/* ---------- the palettes ---------- */
const PAL = {
  // the game map: light streets on lavender blocks, as from above; markings white
  spiel: {
    asphalt: { motorway: "#BDB8A6", trunk: "#C2BDA9", primary: "#C6C1AE", secondary: "#C3C6CB", tertiary: "#C6C9CE", minor: "#CBCED3", service: "#CDD0D4" },
    mark: "#FFFFFF", kerb: "#EEF0F2", walk: "#DCDFE4", walkEdge: "#CDD1D8", bike: "#C99A92", gravel: "#D9CDAA", gravelDot: "#BBAE8A",
    platform: "#D3D6DB", cobble: "#BFC2C8", cobbleJoint: "#A2A7AF", cobbleHi: "#CED1D6", grass: "#8AAE94", grassDark: "#7FA48A", grassLight: "#95B79E",
    zebra: "#FFFFFF", ballast: "#A3A19C", sleeper: "#C9C6BE", sleeperWood: "#8B7A68", rail: "#5E6570", railHead: "#C6CCD3", tramGroove: "#4C535C",
    // the houses: nearly one lavender as the map's, the windows a deeper blue-grey, stucco lighter
    houses: {
      altbau: [{ wall: "#B3BDCC", stuck: "#CDD5E0", glass: "#5D6B82", frame: "#E2E7EE", stone: "#9AA3B2", shop: "#56647A", shopFrame: "#7F8BA0", sign: "#8E9AAF", gate: "#7D879A" }],
      gb20: [{ wall: "#B6BDCB", accent: "#B9A3A3", glass: "#5D6B82", frame: "#E2E7EE" }],
      nach: [{ wall: "#C0C6D1", panel: "#A9B2C1", glass: "#5D6B82", frame: "#D9DEE6", loggia: "#7D889A" }],
      glas: [{ glass: "#7E95B3", glassHi: "#A9BCD4", frame: "#C9D2DE", spandrel: "#8C9AB0" }],
      land: [{ wall: "#C6CCD6", plinth: "#A3ABB8", glass: "#5D6B82", frame: "#E2E7EE", shutter: "#7B8FA0" }],
      tirol: [{ wall: "#C6CCD6", plinth: "#A3ABB8", glass: "#5D6B82", frame: "#E2E7EE", shutter: "#7B8FA0", paint: "#AEB6C3", wood: "#8E8A92", woodDark: "#7C7884", flower: "#C88E9A" }],
    },
    lid: null,   // (the house's own colour ramp)
  },
  // Miniatur: the paint box of miniatur.mjs; the streets clean asphalt in a warm grey, the plaster in Viennese tones
  mini: {
    asphalt: { motorway: "#7A7773", trunk: "#7B7874", primary: "#7C7976", secondary: "#7F7C7B", tertiary: "#817E7D", minor: "#84817F", service: "#878482" },
    mark: "#F4EFE2", kerb: "#D6CFC1", walk: "#B9B1A3", walkEdge: "#A9A193", bike: "#B5675A", gravel: "#D9C9A0", gravelDot: "#BCA97E",
    platform: "#B4AC9F", cobble: "#9C9387", cobbleJoint: "#7C746A", cobbleHi: "#B0A79A", grass: "#8DB255", grassDark: "#7BA048", grassLight: "#9CC060",
    zebra: "#F4EFE2", ballast: "#8E8A84", sleeper: "#B5AEA2", sleeperWood: "#6B4F3A", rail: "#45474D", railHead: "#C3C7CC", tramGroove: "#34373C",
    houses: {
      // Schönbrunn yellow, ochre, cream, soft pink; white stucco
      altbau: [
        { wall: "#EDCB78", stuck: "#FAF3E3", glass: "#56616F", frame: "#F7F2E8", stone: "#A7A096", shop: "#3E4652", shopFrame: "#4F3B2C", sign: "#5C4632", gate: "#6E4B32" },
        { wall: "#D9AF6C", stuck: "#F6ECD8", glass: "#56616F", frame: "#F7F2E8", stone: "#A39C90", shop: "#3E4652", shopFrame: "#2F4A3B", sign: "#33503F", gate: "#5F4029" },
        { wall: "#EFE2C4", stuck: "#FBF6EA", glass: "#56616F", frame: "#F7F2E8", stone: "#A7A096", shop: "#3E4652", shopFrame: "#4F3B2C", sign: "#6B2F2A", gate: "#6E4B32" },
        { wall: "#E6C2AE", stuck: "#FAF1E6", glass: "#56616F", frame: "#F7F2E8", stone: "#A39C90", shop: "#3E4652", shopFrame: "#2F4A3B", sign: "#33503F", gate: "#5F4029" },
      ],
      // the red Vienna of the 1920s: ochre plaster, rust-red accents (as the Karl-Marx-Hof)
      gb20: [{ wall: "#E3BE85", accent: "#B8533A", glass: "#56616F", frame: "#F7F2E8" }],
      nach: [{ wall: "#E6E2D9", panel: "#C9C3B6", glass: "#56616F", frame: "#EFECE6", loggia: "#6F6A64" }],
      glas: [{ glass: "#6F93A8", glassHi: "#A9C7D4", frame: "#D5DCE0", spandrel: "#5D7180" }],
      // the country: white or pale yellow plaster, green or brown shutters
      land: [{ wall: "#F4F1E8", plinth: "#A9A39A", glass: "#56616F", frame: "#F7F2E8", shutter: "#4E7A46" },
             { wall: "#F1DFA6", plinth: "#A9A39A", glass: "#56616F", frame: "#F7F2E8", shutter: "#7A5234" }],
      tirol: [{ wall: "#F5F2EA", plinth: "#A9A39A", glass: "#56616F", frame: "#F7F2E8", shutter: "#4E7A46", paint: "#D9B98A", wood: "#8A5A36", woodDark: "#6A4429", flower: "#D8433C" }],
    },
  },
};

/* ---------- where which kind of house stands. The tiles carry a house's height and nothing of its age or use, so
   the style comes from its height and where it stands: inside the Gürtel (and the Leopoldstadt and Brigittenau)
   the Altbau, the rest of Vienna a mix with the Gemeindebauten, old town centres Altbau, the country plain houses
   and in the west (Tyrol, Vorarlberg, Salzburg's mountains) Tyrolean ones; tall ones glass.
   Where: the zone of the view's middle (MapLibre's "distance" works in a layer's filter but not in a pattern's
   expression), so the houses are laid out again only when the view moves into another zone ---------- */
const GUERTEL = [[16.3375, 48.1965], [16.338, 48.205], [16.3395, 48.213], [16.343, 48.2215], [16.35, 48.231], [16.357, 48.236],
  [16.362, 48.2445], [16.374, 48.2475], [16.39, 48.24], [16.405, 48.228], [16.412, 48.221], [16.405, 48.205], [16.408, 48.193], [16.4, 48.188], [16.388, 48.188],
  [16.375, 48.185], [16.357, 48.18], [16.347, 48.183], [16.338, 48.19], [16.3375, 48.1965]];
const WIEN = [16.3725, 48.2085];
const TOWNS = [[15.4386, 47.0706], [14.2858, 48.3064], [13.045, 47.8], [11.394, 47.268], [14.308, 46.624], [13.847, 46.614], [14.027, 48.157],
  [15.625, 48.205], [14.419, 48.039], [16.244, 47.813], [15.604, 48.41], [16.233, 48.007], [9.747, 47.503], [9.6, 47.237], [9.744, 47.414], [15.092, 47.382], [16.525, 47.846],
  [11.507, 47.283], [12.17, 47.583], [15.269, 47.411], [16.287, 48.086], [13.798, 47.918], [13.62, 47.711], [13.649, 47.562], [12.796, 47.325], [12.392, 47.446], [12.769, 46.829],
  [13.495, 46.798], [14.504, 48.511], [15.333, 48.228], [16.056, 48.33], [16.333, 48.344], [14.872, 48.123], [11.709, 47.345], [14.844, 46.841], [14.66, 47.172], [13.035, 48.257],
  [13.49, 48.21], [13.432, 48.456]];
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110540);
const inRing = ([x, y], r) => { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) o = !o; } return o; };
// guertel, wien, stadt (an old town centre), west (the Alps from Tyrol to Salzburg's mountains), land
function zoneAt(p) {
  if (inRing(p, GUERTEL)) return "guertel";
  if (metres(p, WIEN) < 9000) return "wien";
  if (TOWNS.some((t) => metres(p, t) < 900)) return "stadt";
  if (p[0] < 13.9 && p[1] > 46.6 && p[1] < 47.75) return "west";
  return "land";
}
const townZone = (zone) => zone === "guertel" || zone === "wien" || zone === "stadt";
// (the pavements: in a layer's filter "distance" works, so each street knows whether it is in a town)
const inTown = ["any", ["<", ["distance", { type: "Point", coordinates: WIEN }], 12000], ["<", ["distance", { type: "MultiPoint", coordinates: TOWNS }], 2500]];

// a house's style and tone (an expression over its height h and its id) in a zone
function styleOf(h, look, zone) {
  // (the tiles' ids end in a 0: the digits above it)
  const id = ["%", ["floor", ["/", ["abs", ["to-number", ["id"], 0]], 10]], 1000], d10 = ["%", id, 10];
  const style = {
    guertel: ["case", [">=", h, 45], "glas", ["all", ["==", d10, 0], [">=", h, 12], ["<", h, 30]], "nach", "altbau"],
    wien: ["case", [">=", h, 35], "glas", ["<", h, 9], "land", ["<", d10, 4], "altbau", ["<", d10, 7], "gb20", "nach"],
    stadt: ["case", [">=", h, 30], "glas", [">=", h, 7], "altbau", "land"],
    west: ["case", [">=", h, 30], "glas", [">=", h, 13], "nach", "tirol"],
    land: ["case", [">=", h, 30], "glas", [">=", h, 13], "nach", "land"],
  }[zone];
  const tones = (s) => PAL[look].houses[s].length;
  // the tone: the id picks one of the style's (Miniatur has four for the Altbau, two for the country)
  const tone = ["match", style, "altbau", ["%", ["floor", ["/", id, 10]], tones("altbau")], "land", ["%", ["floor", ["/", id, 10]], tones("land")], 0];
  return { style, tone, id, d10 };
}

/* ---------- drawing ---------- */
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const rng = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };

// a facade cell in metres: w wide, h tall, at S x S pixels; r(x0, z0, x1, z1, colour) with z upwards from the floor
function cell(S, wm, hm) {
  const c = canvas(S, S), g = c.getContext("2d"), X = S / wm, Y = S / hm;
  const r = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(x0 * X, S - z1 * Y, (x1 - x0) * X, (z1 - z0) * Y); };
  return { c, g, X, Y, r };
}
// a box window: glass with a white frame, a mullion and (tall ones) a transom with the fanlight over it
function boxWindow(r, x0, z0, x1, z1, t, transom = true) {
  r(x0, z0, x1, z1, t.frame);
  const f = Math.min(0.07, (x1 - x0) * 0.08), mid = (x0 + x1) / 2, tz = z0 + (z1 - z0) * 0.74;
  r(x0 + f, z0 + f, x1 - f, z1 - f, t.glass);
  // (the sky in the upper panes, a little lighter)
  r(x0 + f, z0 + (z1 - z0) * 0.5, x1 - f, z1 - f, shade(t.glass, 1.12));
  r(mid - f / 2, z0, mid + f / 2, transom ? tz : z1, t.frame);
  if (transom) r(x0, tz - f / 2, x1, tz + f / 2, t.frame);
}

// the Altbau: one bay (3.18 m) of one storey (4 m): storey band, parapet field, sill, stucco surround, box window, hood
function altbau(S, t) {
  const { c, r } = cell(S, 3.18, 4), cx = 1.59;
  r(0, 0, 3.18, 4, t.wall);
  r(0, 3.93, 3.18, 4, shade(t.wall, 0.78));          // (the shadow under the next storey's band)
  r(0, 0, 3.18, 0.2, t.stuck);                        // the storey band
  r(0, 0.2, 3.18, 0.25, shade(t.wall, 0.86));
  r(cx - 0.62, 0.32, cx + 0.62, 0.82, shade(t.wall, 0.94));   // the parapet field
  r(cx - 0.62, 0.32, cx + 0.62, 0.36, t.stuck);
  r(cx - 0.82, 0.8, cx + 0.82, 0.86, shade(t.wall, 0.8));      // the sill and its shadow
  r(cx - 0.82, 0.86, cx + 0.82, 0.98, t.stuck);
  r(cx - 0.78, 0.98, cx + 0.78, 3.36, t.stuck);                // the surround
  boxWindow(r, cx - 0.6, 1.04, cx + 0.6, 3.28, t);
  r(cx - 0.62, 1.04, cx + 0.62, 1.1, shade(t.glass, 0.75));
  r(cx - 0.92, 3.3, cx + 0.92, 3.36, shade(t.wall, 0.72));     // the hood's shadow, the hood, its top edge
  r(cx - 0.95, 3.36, cx + 0.95, 3.56, t.stuck);
  r(cx - 0.95, 3.56, cx + 0.95, 3.6, shade(t.stuck, 0.86));
  r(cx - 0.9, 3.14, cx - 0.78, 3.36, t.stuck);                 // its two brackets
  r(cx + 0.78, 3.14, cx + 0.9, 3.36, t.stuck);
  return c;
}
// the Altbau's ground floor, two bays (6.36 m) by 4 m: a granite plinth, banded plaster (rustication), the cordon
// cornice; "laden" two shop fronts in wooden frames with a fascia, "tor" a round-headed window and the arched gate
function altbauEG(Sw, Sh, t, kind) {
  const c = canvas(Sw, Sh), g = c.getContext("2d"), X = Sw / 6.36, Y = Sh / 4;
  const r = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(x0 * X, Sh - z1 * Y, (x1 - x0) * X, (z1 - z0) * Y); };
  const base = shade(t.wall, 0.95);
  r(0, 0, 6.36, 4, base);
  for (let z = 0.85; z < 3.5; z += 0.45) r(0, z, 6.36, z + 0.035, shade(t.wall, 0.74));
  r(0, 0, 6.36, 0.42, t.stone);
  r(0, 0.42, 6.36, 0.46, shade(t.stone, 0.8));
  r(0, 3.55, 6.36, 3.62, shade(t.wall, 0.7));
  r(0, 3.62, 6.36, 3.88, t.stuck);
  r(0, 3.88, 6.36, 4, shade(t.stuck, 0.88));
  if (kind === "laden") {
    for (const x0 of [0.22, 3.4]) {
      r(x0, 0.3, x0 + 2.74, 3.3, t.shopFrame);
      r(x0 + 0.12, 2.72, x0 + 2.62, 3.18, t.sign);                 // the fascia
      r(x0 + 0.12, 2.72, x0 + 2.62, 2.76, shade(t.sign, 1.35));
      r(x0 + 0.12, 0.42, x0 + 2.62, 2.6, t.shop);                  // the window
      r(x0 + 0.12, 1.6, x0 + 2.62, 2.6, shade(t.shop, 1.18));
      r(x0 + 0.12, 0.42, x0 + 2.62, 0.62, t.shopFrame);
    }
    // a door in the second
    r(5.1, 0.3, 5.96, 2.6, t.shopFrame);
    r(5.2, 0.32, 5.86, 2.5, shade(t.shop, 1.08));
  } else {
    // a round-headed window
    const wx = 1.59;
    g.fillStyle = t.stuck; g.beginPath(); g.rect((wx - 0.72) * X, Sh - 2.75 * Y, 1.44 * X, 1.8 * Y); g.ellipse(wx * X, Sh - 2.75 * Y, 0.72 * X, 0.6 * Y, 0, Math.PI, 0); g.fill();
    g.fillStyle = t.glass; g.beginPath(); g.rect((wx - 0.56) * X, Sh - 2.75 * Y, 1.12 * X, 1.68 * Y); g.ellipse(wx * X, Sh - 2.75 * Y, 0.56 * X, 0.46 * Y, 0, Math.PI, 0); g.fill();
    r(wx - 0.035, 1.07, wx + 0.035, 3.2, t.frame);
    r(wx - 0.56, 2.2, wx + 0.56, 2.26, t.frame);
    // the gate: a stucco surround, two wooden leaves with panels, the arch
    const gx = 4.77;
    g.fillStyle = t.stuck; g.beginPath(); g.rect((gx - 1.25) * X, Sh - 2.45 * Y, 2.5 * X, 2.45 * Y); g.ellipse(gx * X, Sh - 2.45 * Y, 1.25 * X, 1.05 * Y, 0, Math.PI, 0); g.fill();
    g.fillStyle = t.gate; g.beginPath(); g.rect((gx - 1.05) * X, Sh - 2.45 * Y, 2.1 * X, 2.45 * Y); g.ellipse(gx * X, Sh - 2.45 * Y, 1.05 * X, 0.88 * Y, 0, Math.PI, 0); g.fill();
    r(gx - 0.03, 0, gx + 0.03, 2.45, shade(t.gate, 0.6));
    for (const s of [-1, 1]) for (const [z0, z1] of [[0.25, 1.15], [1.35, 2.25]]) r(gx + s * 0.18 - (s < 0 ? 0.72 : 0), z0, gx + s * 0.18 + (s > 0 ? 0.72 : 0), z1, shade(t.gate, 0.82));
    r(gx - 1.05, 2.45, gx + 1.05, 2.52, shade(t.gate, 0.6));
  }
  return c;
}
// the Gemeindebau of the 1920s: 8 m (three storeys) by two bays; plain plaster, windows in white frames, a rust-red
// pilaster at the second bay and the sills of its windows
function gb20(S, t) {
  const { c, r } = cell(S, 6.36, 8);
  r(0, 0, 6.36, 8, t.wall);
  for (let s = 0; s < 3; s++) {
    const z = s * 8 / 3;
    r(0, z, 6.36, z + 0.1, shade(t.wall, 0.9));
    for (const b of [0, 1]) {
      const cx = 1.59 + b * 3.18;
      r(cx - 0.68, z + 0.78, cx + 0.68, z + 0.88, b ? t.accent : shade(t.wall, 1.06));
      boxWindow(r, cx - 0.58, z + 0.88, cx + 0.58, z + 2.3, t, false);
    }
  }
  r(5.86, 0, 6.36, 8, t.accent);
  r(5.86, 0, 5.9, 8, shade(t.accent, 0.75));
  return c;
}
// the post-war Gemeindebau: 8 m (three storeys) by two bays; light plaster, wide windows over grey panels, a loggia
// with its railing in the second bay
function nach(S, t) {
  const { c, r } = cell(S, 6.36, 8);
  r(0, 0, 6.36, 8, t.wall);
  for (let s = 0; s < 3; s++) {
    const z = s * 8 / 3;
    const cx = 1.59;
    r(cx - 0.85, z + 0.12, cx + 0.85, z + 0.86, t.panel);
    boxWindow(r, cx - 0.78, z + 0.9, cx + 0.78, z + 2.25, t, false);
    // the loggia: dark inside, a window at the back, its railing
    r(3.5, z + 0.05, 6.06, z + 2.5, t.loggia);
    r(4.2, z + 0.9, 5.4, z + 2.25, shade(t.loggia, 0.8));
    r(3.5, z + 0.05, 6.06, z + 1.05, t.panel);
    for (let x = 3.62; x < 6.0; x += 0.24) r(x, z + 0.12, x + 0.05, z + 1.0, shade(t.panel, 0.82));
    r(3.5, z + 1.0, 6.06, z + 1.08, t.frame);
  }
  return c;
}
// glass offices: one bay (3.18 m, two panes) of one storey (4 m): a dark spandrel at the floor, glass with the sky in it
function glas(S, t) {
  const { c, g, r } = cell(S, 3.18, 4);
  r(0, 0, 3.18, 4, t.glass);
  const gr = g.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, t.glassHi); gr.addColorStop(0.55, t.glass); gr.addColorStop(1, shade(t.glass, 0.85));
  g.fillStyle = gr; g.fillRect(0, 0, S, S * (3.05 / 4));
  r(0, 0, 3.18, 0.95, t.spandrel);
  r(0, 0.92, 3.18, 0.98, t.frame);
  for (const x of [0, 1.59]) r(x, 0, x + 0.07, 4, t.frame);
  return c;
}
// the country: 8 m by two bays; a grey plinth, two storeys of windows with shutters, the gable wall over them
function land(S, t) {
  const { c, r } = cell(S, 6.36, 8);
  r(0, 0, 6.36, 8, t.wall);
  r(0, 0, 6.36, 0.45, t.plinth);
  for (const z of [0, 2.8]) for (const cx of [1.59, 4.77]) {
    r(cx - 1.08, z + 0.92, cx - 0.56, z + 2.3, t.shutter);
    r(cx + 0.56, z + 0.92, cx + 1.08, z + 2.3, t.shutter);
    for (let k = 0; k < 6; k++) { r(cx - 1.06, z + 1.0 + k * 0.22, cx - 0.58, z + 1.04 + k * 0.22, shade(t.shutter, 0.8)); r(cx + 0.58, z + 1.0 + k * 0.22, cx + 1.06, z + 1.04 + k * 0.22, shade(t.shutter, 0.8)); }
    boxWindow(r, cx - 0.52, z + 0.95, cx + 0.52, z + 2.25, t, false);
  }
  r(1.29, 6.5, 1.89, 7.3, t.frame);
  r(1.35, 6.56, 1.83, 7.24, t.glass);
  return c;
}
// Tyrol: the masonry ground floor with painted window frames and shutters, the wooden balcony with red geraniums
// along the first floor, the gable in dark boards
function tirol(S, t) {
  const { c, r } = cell(S, 6.36, 8);
  r(0, 0, 6.36, 8, t.wall);
  r(0, 0, 6.36, 0.45, t.plinth);
  for (const [z, top] of [[0, 2.3], [3.1, 5.0]]) for (const cx of [1.59, 4.77]) {
    r(cx - 0.68, z + 0.82, cx + 0.68, z + top - z + 0.08, t.paint);
    r(cx - 1.1, z + 0.92, cx - 0.62, z + top - z, t.shutter);
    r(cx + 0.62, z + 0.92, cx + 1.1, z + top - z, t.shutter);
    boxWindow(r, cx - 0.55, z + 0.95, cx + 0.55, z + top - z - 0.05, t, false);
  }
  // the balcony: its floor, the boards of its railing, the flower boxes
  r(0, 2.72, 6.36, 2.92, t.woodDark);
  for (let x = 0; x < 6.36; x += 0.2) { r(x, 2.92, x + 0.15, 3.95, t.wood); r(x + 0.15, 2.92, x + 0.2, 3.95, t.woodDark); }
  r(0, 3.95, 6.36, 4.05, t.woodDark);
  r(0, 4.05, 6.36, 4.25, t.wood);
  const rand = rng(7);
  for (let x = 0.05; x < 6.3; x += 0.13) { const z = 4.25 + rand() * 0.18; r(x, 4.2, x + 0.1, z, "#4E7A2E"); r(x, z - 0.06, x + 0.1, z + 0.08, t.flower); }
  // the gable's boards
  r(0, 5.55, 6.36, 8, t.woodDark);
  for (let z = 5.75; z < 8; z += 0.28) r(0, z, 6.36, z + 0.04, shade(t.woodDark, 0.75));
  r(2.6, 6.2, 3.76, 7.2, t.paint);
  r(2.7, 6.3, 3.66, 7.1, t.glass);
  r(3.17, 6.3, 3.19, 7.1, t.frame);
  return c;
}
const DRAW = { altbau, gb20, nach, glas, land, tirol };
const PERIOD = { altbau: 4, glas: 4, gb20: 8, nach: 8, land: 8, tirol: 8 };

/* the facade images, one point a pixel (MapLibre takes no pixel ratio under 1 for patterns): the 4 m styles 128
   pixels a side, the 8 m styles 256, so at zoom 21 (the driver's view) the image is one cell, a storey of 4 m being
   4 * 2^(z - 16) points tall (and a bay of 3.18 m as wide). Further out it holds 2^(21 - z) cells a side, and the
   master cell, drawn once at 256 pixels, is scaled down into them: the far levels get the cell's averaged colours, as
   a mipmap would, and never a pixel pattern that crawls. (At zoom 22, on very tall screens, a cell is drawn at
   half its size: the image cannot grow without being laid out again) */
const TEX = 128, RATIO = 1;
const sizeOf = (style) => (PERIOD[style] === 8 ? 2 * TEX : TEX);
function tile(master, n, W = TEX, H = TEX, cw = W / n, ch = H / n) {
  const c = canvas(W, H), g = c.getContext("2d");
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  // (scaled in halves: one big step down skips pixels)
  let src = master;
  while (src.width / 2 >= cw * 1.5) { const h = canvas(Math.ceil(src.width / 2), Math.ceil(src.height / 2)); const hg = h.getContext("2d"); hg.imageSmoothingQuality = "high"; hg.drawImage(src, 0, 0, h.width, h.height); src = h; }
  for (let x = 0; x < W; x += cw) for (let y = 0; y < H; y += ch) g.drawImage(src, x, y, cw, ch);
  return g.getImageData(0, 0, W, H);
}
const cellsAt = (z) => Math.max(1, 2 ** (21 - Math.max(14, Math.min(21, z))));

// every facade image of a look at whole zoom z: name -> ImageData
const masters = new Map();
function facadeImages(look, z) {
  const out = new Map();
  for (const [style, tones] of Object.entries(PAL[look].houses)) tones.forEach((t, i) => {
    const key = `${look}-${style}-${i}`;
    if (!masters.has(key)) masters.set(key, DRAW[style](256, t));
    out.set(`fas-${style}-${i}`, tile(masters.get(key), cellsAt(z), sizeOf(style), sizeOf(style)));
    if (style === "altbau") for (const kind of ["laden", "tor"]) {
      const k2 = `${key}-${kind}`;
      if (!masters.has(k2)) masters.set(k2, altbauEG(512, 256, t, kind));
      // (two bays by one storey: twice as wide as tall)
      const n = cellsAt(z);
      out.set(`eg-${kind}-${i}`, tile(masters.get(k2), n, TEX * 2, TEX, (TEX * 2) / n, TEX / n));
    }
  });
  return out;
}

/* ---------- the ground's pictures ---------- */
// a street's cross-section: H pixels across its width w (metres), as long as one round of its dashes (period, metres).
// lines: [position from the left edge, width, dash on, dash off] (metres; no dash: solid)
function street(P, cls, w, period, lines, seed) {
  const H = 128, W = Math.max(8, Math.round((H * period) / w)), c = canvas(W, H), g = c.getContext("2d"), s = H / w;
  g.fillStyle = P.asphalt[cls]; g.fillRect(0, 0, W, H);
  // a few soft patches of newer and older asphalt, large and faint (nothing fine enough to crawl seen flat), drawn
  // three times so the picture joins its own ends
  const rand = rng(seed);
  for (let k = 0; k < 5; k++) {
    const x = rand() * W, y = rand() * H, rx = (3 + rand() * 5) * s, ry = (0.4 + rand() * 0.8) * s, light = rand() < 0.5;
    g.fillStyle = light ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.022)";
    for (const dx of [-W, 0, W]) { g.beginPath(); g.ellipse(x + dx, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); }
  }
  for (const [pos, lw, on, off] of lines) {
    g.fillStyle = P.mark;
    const y = pos * s, h = Math.max(1.2, lw * s);
    if (!on) g.fillRect(0, y - h / 2, W, h);
    else g.fillRect(0, y - h / 2, (on / (on + off)) * W, h);
  }
  return { data: g.getImageData(0, 0, W, H), pixelRatio: 1 };
}
// the pavement either side, from the street's edge out: w the carriageway, 2.6 m of pavement each side, the granite
// kerb (22 cm) along the street; along it all the same (4 pixels long)
const WALK = 2.6;
function pavement(P, w) {
  const H = 128, W = 4, c = canvas(W, H), g = c.getContext("2d"), all = w + 2 * WALK, s = H / all;
  g.fillStyle = P.walk; g.fillRect(0, 0, W, H);
  g.fillStyle = P.walkEdge; g.fillRect(0, 0, W, 0.25 * s); g.fillRect(0, H - 0.25 * s, W, 0.25 * s);
  g.fillStyle = P.kerb;
  g.fillRect(0, (WALK - 0.24) * s, W, 0.24 * s); g.fillRect(0, H - WALK * s, W, 0.24 * s);
  return { data: g.getImageData(0, 0, W, H), pixelRatio: 1 };
}
// gravel (the Viennese parks' sandy paths), across a path's width, a fine but soft grain
function gravel(P, seed) {
  const N = 64, c = canvas(N, N), g = c.getContext("2d"), rand = rng(seed);
  g.fillStyle = P.gravel; g.fillRect(0, 0, N, N);
  for (let k = 0; k < 220; k++) { g.fillStyle = rand() < 0.5 ? P.gravelDot : shade(P.gravel, 1.06); g.globalAlpha = 0.35; g.fillRect(Math.floor(rand() * N), Math.floor(rand() * N), 1.5, 1.5); }
  g.globalAlpha = 1;
  // a darker edge either side
  g.fillStyle = "rgba(0,0,0,0.06)"; g.fillRect(0, 0, N, 3); g.fillRect(0, N - 3, N, 3);
  return { data: g.getImageData(0, 0, N, N), pixelRatio: 1 };
}
// a pedestrian street across its 9 m: granite slabs (as on the Graben and the Kärntner Straße) in staggered rows,
// large enough to stay calm seen flat; 256 pixels across, 9 m along
function slabs(P) {
  const H = 256, W = 256, c = canvas(W, H), g = c.getContext("2d"), s = H / 9, rand = rng(13);
  g.fillStyle = P.cobbleJoint; g.fillRect(0, 0, W, H);
  const rowH = 0.6 * s, len = 0.9 * s;
  for (let j = 0, y = 0; y < H; j++, y += rowH) for (let x = -((j * 0.37) % 1) * len; x < W; x += len) {
    const k = rand();
    g.fillStyle = k < 0.4 ? P.cobble : k < 0.75 ? shade(P.cobble, 1.04) : P.cobbleHi;
    g.fillRect(Math.round(x) + 1, Math.round(y) + 1, Math.round(len) - 1, Math.round(rowH) - 1);
  }
  return { data: g.getImageData(0, 0, W, H), pixelRatio: 1 };
}
// granite setts (Granitwürfel), the master: 3.18 m square at 256 pixels, stones of about 18 cm in rows
function setts(P) {
  const S = 256, c = canvas(S, S), g = c.getContext("2d"), rand = rng(11), st = S / 3.18 * 0.18;
  g.fillStyle = P.cobbleJoint; g.fillRect(0, 0, S, S);
  const rows = Math.round(S / st), cols = rows, h = S / rows, w = S / cols;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols + 1; i++) {
    const off = (j % 2) * w * 0.5, x = i * w - off, k = rand();
    g.fillStyle = k < 0.33 ? P.cobble : k < 0.66 ? shade(P.cobble, 0.95) : P.cobbleHi;
    g.fillRect(x + 1, j * h + 1, w - 2, h - 2);
  }
  return c;
}
// grass: the park's colour with blades and patches, soft (3.18 m square at 256 pixels)
function grass(P) {
  const S = 256, c = canvas(S, S), g = c.getContext("2d"), rand = rng(5);
  g.fillStyle = P.grass; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 18; k++) { g.fillStyle = rand() < 0.5 ? P.grassDark : P.grassLight; g.globalAlpha = 0.25; const x = rand() * S, y = rand() * S, r = 10 + rand() * 30;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.7, rand(), 0, Math.PI * 2); g.fill(); } }
  g.globalAlpha = 0.4;
  for (let k = 0; k < 1400; k++) { g.fillStyle = rand() < 0.5 ? P.grassDark : P.grassLight; g.fillRect(rand() * S, rand() * S, 1.5, 3); }
  g.globalAlpha = 1;
  return c;
}

/* the streets' cross-sections (Austrian markings: in town a dashed centre line of 3 m strokes and 6 m gaps on the
   bigger streets and none on the small ones; out in the country 6 m and 12 m, with edge lines; motorways lanes and
   a hard shoulder). [class, oneway, carriageway width in metres] */
const WIDTH = { motorway: [22, 11], trunk: [14, 8], primary: [10, 7.5], secondary: [8.5, 6.5], tertiary: [7.5, 6], minor: [6.5, 5.5], service: [4, 3.6], busway: [6.5, 6] };
function streetImages(P) {
  const out = new Map();
  const add = (name, cls, w, period, lines, seed) => out.set(name, street(P, cls, w, period, lines, seed));
  const [mw2, mw1] = WIDTH.motorway, [tr2, tr1] = WIDTH.trunk, [pr2, pr1] = WIDTH.primary, [se2, se1] = WIDTH.secondary, [te2, te1] = WIDTH.tertiary;
  add("str-motorway-1", "motorway", mw1, 18, [[0.6, 0.25], [4.35, 0.15, 6, 12], [8.1, 0.25]], 1);
  add("str-motorway-2", "motorway", mw2, 18, [[0.6, 0.25], [4.35, 0.15, 6, 12], [10.85, 0.15], [11.15, 0.15], [17.65, 0.15, 6, 12], [21.4, 0.25]], 2);
  add("str-trunk-1", "trunk", tr1, 18, [[0.45, 0.2], [tr1 / 2, 0.15, 6, 12], [tr1 - 0.45, 0.2]], 3);
  add("str-trunk-2", "trunk", tr2, 18, [[0.45, 0.2], [tr2 / 4 + 0.2, 0.15, 6, 12], [tr2 / 2, 0.15], [tr2 * 3 / 4 - 0.2, 0.15, 6, 12], [tr2 - 0.45, 0.2]], 4);
  // in town
  add("str-primary-1", "primary", pr1, 9, [[pr1 / 2, 0.12, 3, 6]], 5);
  add("str-primary-2", "primary", pr2, 9, [[pr2 / 2, 0.12, 3, 6]], 6);
  add("str-secondary-2", "secondary", se2, 9, [[se2 / 2, 0.12, 3, 6]], 7);
  add("str-tertiary-2", "tertiary", te2, 9, [[te2 / 2, 0.12, 3, 6]], 8);
  add("str-secondary-1", "secondary", se1, se1, [], 9);
  add("str-tertiary-1", "tertiary", te1, te1, [], 10);
  add("str-minor", "minor", 6, 6, [], 11);
  add("str-service", "service", 4, 4, [], 12);
  // out in the country: edge lines and longer dashes
  add("str-primary-2-land", "primary", pr2, 18, [[0.35, 0.15], [pr2 / 2, 0.15, 6, 12], [pr2 - 0.35, 0.15]], 13);
  add("str-primary-1-land", "primary", pr1, 18, [[0.35, 0.15], [pr1 / 2, 0.15, 6, 12], [pr1 - 0.35, 0.15]], 14);
  add("str-secondary-2-land", "secondary", se2, 18, [[0.3, 0.12], [se2 / 2, 0.12, 6, 12], [se2 - 0.3, 0.12]], 15);
  add("str-tertiary-2-land", "tertiary", te2, 18, [[0.3, 0.12], [te2 / 2, 0.12, 6, 12], [te2 - 0.3, 0.12]], 16);
  for (const cls of ["trunk", "primary", "secondary", "tertiary", "minor"]) for (const dir of [1, 2]) {
    const w = WIDTH[cls][dir === 2 ? 0 : 1];
    out.set(`geh-${cls}-${dir}`, pavement(P, w));
  }
  out.set("weg-kies", gravel(P, 3));
  return out;
}
// the pictures of the ground that keep a size in metres (setts, grass): drawn again for each whole zoom level, as the
// facades; 3.18 m a cell at zoom 21, so the cells are a power of two pixels and tiles join
function groundFills(look, z) {
  const out = new Map(), P = PAL[look], n = cellsAt(z);
  if (!masters.has(look + "-setts")) masters.set(look + "-setts", setts(P));
  if (!masters.has(look + "-grass")) masters.set(look + "-grass", grass(P));
  out.set("flaeche-pflaster", tile(masters.get(look + "-setts"), n));
  out.set("flaeche-gras", tile(masters.get(look + "-grass"), n));
  return out;
}

/* ---------- the layers ---------- */
const ROAD_CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "busway"];
const oneway = ["==", ["get", "oneway"], 1];
const notTunnel = ["!=", ["get", "brunnel"], "tunnel"];
// the carriageway's width in metres, per class and direction
const carriageway = ["match", ["get", "class"], ...ROAD_CLASSES.flatMap((c) => [c, ["case", oneway, WIDTH[c][1], WIDTH[c][0]]]), 6];
const roadFilter = ["all", ["match", ["get", "class"], ROAD_CLASSES, true, false], notTunnel, ["!=", ["get", "ramp"], 1]];
const rampFilter = ["all", ["match", ["get", "class"], ROAD_CLASSES, true, false], notTunnel, ["==", ["get", "ramp"], 1]];
const walkFilter = ["all", ["match", ["get", "class"], ["trunk", "primary", "secondary", "tertiary", "minor"], true, false], notTunnel, ["!=", ["get", "brunnel"], "bridge"], inTown];
const RANKS = ["service", "minor", "busway", "tertiary", "secondary", "primary", "trunk", "motorway"];
const sortKey = ["match", ["get", "class"], ...RANKS.flatMap((c, i) => [c, i]), 0];
function roadPattern(zone) {
  const dir = ["case", oneway, "1", "2"], town = townZone(zone);
  return ["match", ["get", "class"],
    "motorway", ["concat", "str-motorway-", dir],
    "trunk", ["concat", "str-trunk-", dir],
    "primary", ["case", town, ["concat", "str-primary-", dir], ["concat", "str-primary-", dir, "-land"]],
    "secondary", ["case", oneway, "str-secondary-1", town, "str-secondary-2", "str-secondary-2-land"],
    "tertiary", ["case", oneway, "str-tertiary-1", town, "str-tertiary-2", "str-tertiary-2-land"],
    "service", "str-service",
    "str-minor"];
}
const fade = (z) => ["interpolate", ["linear"], ["zoom"], z, 0, z + 0.6, 1];

export function startBoden(map, { look = () => "spiel", tier = () => "30" } = {}) {
  let on = false, curLook = null, curTier = null, facadesOn = false, z0 = -1, zone = "land";
  const here = () => { const c = map.getCenter(); return zoneAt([c.lng, c.lat]); };
  const added = new Set();
  const houses = [];   // { id, h, b, filterOf }
  const lowPower = () => tier() === "eco";

  function setImage(name, img) {
    const data = img.data || img, pr = img.pixelRatio || RATIO;
    if (map.hasImage(name)) map.updateImage(name, data); else map.addImage(name, data, { pixelRatio: pr });
  }
  function images() {
    const P = PAL[curLook];
    for (const [n, img] of streetImages(P)) setImage(n, img);
  }
  // the pictures that hold metres at a whole zoom level, drawn again when it changes
  function zoomImages(force) {
    const z = Math.floor(map.getZoom());
    if (!force && z === z0) return;
    z0 = z;
    for (const [n, d] of groundFills(curLook, z)) setImage(n, { data: d, pixelRatio: RATIO });
    if (facadesOn) for (const [n, d] of facadeImages(curLook, z)) setImage(n, { data: d, pixelRatio: RATIO });
  }

  const put = (layer, before) => { if (!map.getLayer(layer.id)) { map.addLayer(layer, before); added.add(layer.id); } };
  function groundLayers() {
    const P = PAL[curLook], mini = curLook === "mini", eco = lowPower();
    // (just above the old streets, under the tracks: the tracks are moved above, see below)
    const order = map.getLayersOrder(), at = order[order.indexOf("haupt") + 1];
    const L = [];
    // grass with a grain (the game look; Miniatur has the photo's own)
    if (!mini && !eco) {
      L.push({ id: "boden-gras", type: "fill", source: "omt", "source-layer": "park", minzoom: GROUND_FROM, paint: { "fill-pattern": "flaeche-gras", "fill-opacity": fade(GROUND_FROM) } });
      L.push({ id: "boden-wiese", type: "fill", source: "omt", "source-layer": "landcover", minzoom: GROUND_FROM, filter: ["==", ["get", "class"], "grass"], paint: { "fill-pattern": "flaeche-gras", "fill-opacity": fade(GROUND_FROM) } });
    }
    // squares and pedestrian areas: granite setts; platforms concrete
    L.push({ id: "boden-platz", type: "fill", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM,
      filter: ["all", ["==", ["geometry-type"], "Polygon"], ["match", ["get", "subclass"], ["pedestrian", "platform"], true, false], notTunnel, ["!=", ["get", "indoor"], 1]],
      paint: { ...(eco ? { "fill-color": ["match", ["get", "subclass"], "platform", P.platform, P.cobble] } : { "fill-pattern": "flaeche-pflaster" }),
               "fill-opacity": fade(GROUND_FROM) } });
    // paths: paved ones as the pavement, gravel in the parks and on tracks, cycle paths red; pedestrian streets setts
    const pathW = ["match", ["get", "subclass"], "pedestrian", 9, "cycleway", 2, "steps", 2, "platform", 3, 2.2];
    L.push({ id: "boden-weg", type: "line", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM,
      filter: ["all", ["match", ["get", "class"], ["path", "track"], true, false], ["==", ["geometry-type"], "LineString"], notTunnel, ["!=", ["get", "indoor"], 1]],
      layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["match", ["get", "subclass"], "pedestrian", 1, 0] },
      paint: { "line-width": M(["case", ["==", ["get", "class"], "track"], 3, pathW]), "line-opacity": fade(GROUND_FROM),
        ...(mini ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 0.5, 20, 3] } : {}),
        ...(eco ? { "line-color": ["case", ["==", ["get", "surface"], "unpaved"], P.gravel, ["==", ["get", "class"], "track"], P.gravel, ["==", ["get", "subclass"], "cycleway"], P.bike, P.walk] }
          : { "line-pattern": ["case", ["==", ["get", "subclass"], "pedestrian"], "str-pflaster", ["==", ["get", "surface"], "unpaved"], "weg-kies", ["==", ["get", "class"], "track"], "weg-kies",
                ["==", ["get", "subclass"], "cycleway"], "weg-rad", "weg-geh"] }) } });
    // the pavements (in towns), the kerb at the street's edge
    L.push({ id: "boden-gehsteig", type: "line", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM, filter: walkFilter,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-width": M(["+", carriageway, 2 * WALK]), "line-opacity": fade(GROUND_FROM),
        ...(mini ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 1, 20, 6] } : {}),
        ...(eco ? { "line-color": P.walk } : { "line-pattern": ["concat", "geh-", ["get", "class"], "-", ["case", oneway, "1", "2"]] }) } });
    // the streets (bigger classes over smaller ones where they meet), ramps first
    for (const [id, filter] of [["boden-rampe", rampFilter], ["boden-strasse", roadFilter]]) {
      L.push({ id, type: "line", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM, filter,
        layout: { "line-cap": "round", "line-join": "round", "line-sort-key": sortKey },
        paint: { "line-width": M(carriageway), "line-opacity": fade(GROUND_FROM),
          ...(mini ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 0.5, 20, 2] } : {}),
          ...(eco ? { "line-color": ["match", ["get", "class"], ...Object.entries(P.asphalt).flat(), P.asphalt.minor] } : { "line-pattern": roadPattern(zone) }) } });
    }
    // zebra crossings (see crossings below): white bars of 50 cm with gaps of 50 cm, 4 m wide
    if (!map.getSource("boden-zebra")) map.addSource("boden-zebra", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    L.push({ id: "boden-zebra", type: "line", source: "boden-zebra", minzoom: 16.5, layout: { "line-cap": "butt" },
      paint: { "line-color": P.zebra, "line-width": M(4), "line-dasharray": [0.125, 0.125], "line-opacity": ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17, 0.92] } });
    // the railway's ballast bed under its sleepers
    L.push({ id: "boden-schotter", type: "line", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM,
      filter: ["all", ["==", ["get", "class"], "rail"], notTunnel], layout: { "line-join": "round" },
      paint: { "line-color": P.ballast, "line-width": M(3.8), "line-opacity": ["interpolate", ["linear"], ["zoom"], 16, 0, 16.8, mini ? 0.9 : 0.8],
        ...(mini ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 0.5, 20, 3] } : {}) } });
    for (const l of L) put(l, at);
    // the tracks above the streets (level crossings show their rails)
    const after = map.getLayersOrder();
    const top = after[after.indexOf("boden-schotter") + 1];
    for (const id of ["gleis", "gleis-schwellen", "schienen"]) if (map.getLayer(id)) map.moveLayer(id, top);
  }
  function groundImages() {
    const P = PAL[curLook];
    images();
    // the plain paths: the pavement's colour, the cycle path's red
    const plain = (col) => { const c = canvas(4, 16), g = c.getContext("2d"); g.fillStyle = col; g.fillRect(0, 0, 4, 16); g.fillStyle = "rgba(0,0,0,0.07)"; g.fillRect(0, 0, 4, 1); g.fillRect(0, 15, 4, 1); return { data: g.getImageData(0, 0, 4, 16), pixelRatio: 1 }; };
    setImage("weg-geh", plain(P.walk));
    setImage("weg-rad", plain(P.bike));
    setImage("str-pflaster", slabs(P));
  }
  // the rails' colours per look: Wiener Linien grooved rails in the street, ÖBB concrete sleepers on ballast
  // (wooden ones on narrow gauge and sidings); Miniatur as a model railway
  function rails() {
    const P = PAL[curLook];
    const paint = (id, prop, v) => { if (map.getLayer(id)) map.setPaintProperty(id, prop, v); };
    paint("gleis-schwellen", "line-color", ["case", ["any", ["==", ["get", "subclass"], "narrow_gauge"], ["has", "service"]], P.sleeperWood, P.sleeper]);
    paint("gleis-schwellen", "line-width", M(2.6));
    paint("gleis-schwellen", "line-dasharray", [0.11, 0.12]);
    paint("schienen", "line-color", P.rail);
    // (the two rails 1.435 m apart at every zoom: their gap in metres, the rails themselves never thinner than a hair)
    paint("schienen", "line-gap-width", M(1.36));
    paint("schienen", "line-width", ["interpolate", ["exponential", 2], ["zoom"], 15, 0.6, 19, 1.8, 22, 7]);
    for (const s of ["-1", "1"]) { paint("bim-schiene" + s, "line-color", P.tramGroove); paint("ubahn-schiene" + s, "line-color", P.rail); }
    paint("ubahn-schwellen", "line-color", P.sleeper);
    paint("ubahn-bett", "line-color", ["case", ["==", ["get", "og"], 1], P.ballast, "#7D7A74"]);
    // the rail heads, light, on the rails
    if (!map.getLayer("boden-schienenkopf") && map.getLayer("schienen")) {
      const order = map.getLayersOrder();
      map.addLayer({ id: "boden-schienenkopf", type: "line", source: "omt", "source-layer": "transportation", minzoom: 17,
        filter: map.getFilter("schienen"), layout: { "line-join": "round" },
        paint: { "line-color": P.railHead, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 17, 0.4, 21, 1.6, 22, 3], "line-gap-width": M(1.36),
                 "line-opacity": ["interpolate", ["linear"], ["zoom"], 17, 0, 17.6, 0.9] } }, order[order.indexOf("schienen") + 1]);
      added.add("boden-schienenkopf");
    } else paint("boden-schienenkopf", "line-color", P.railHead);
  }

  /* ---------- facades ---------- */
  function houseList() {
    houses.length = 0;
    if (map.getLayer("haus-3d")) houses.push({ id: "haus-3d", h: ["coalesce", ["get", "render_height"], 12], b: ["coalesce", ["get", "render_min_height"], 0] });
    if (map.getLayer("haus-wien")) houses.push({ id: "haus-wien", h: ["get", "h"], b: ["get", "b"] });
  }
  const lidBase = (x) => ["max", x.b, ["-", x.h, LID]];
  function facades(want) {
    houseList();
    const mini = curLook === "mini";
    for (const x of houses) {
      const eg = x.id + "-eg", lid = x.id + "-deckel";
      if (!want) {
        map.setPaintProperty(x.id, "fill-extrusion-pattern", undefined);
        map.setPaintProperty(x.id, "fill-extrusion-base", x.b);
        // (Miniatur keeps the height its lids need)
        if (!mini) map.setPaintProperty(x.id, "fill-extrusion-height", x.h);
        for (const id of [eg, lid]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
        continue;
      }
      const { style, tone, d10 } = styleOf(x.h, curLook, zone);
      const top = lidBase(x);
      map.setPaintProperty(x.id, "fill-extrusion-pattern", ["concat", "fas-", style, "-", ["to-string", tone]]);
      map.setPaintProperty(x.id, "fill-extrusion-base", ["min", ["max", x.b, EG], top]);
      if (!mini) map.setPaintProperty(x.id, "fill-extrusion-height", top);
      // the ground floor: the Altbau's own band (shops mostly, inside the Gürtel even more), the others go on as above
      const egImage = ["case", ["==", style, "altbau"], ["concat", ["case", ["<", d10, zone === "guertel" ? 7 : 5], "eg-laden-", "eg-tor-"], ["to-string", tone]],
        ["concat", "fas-", style, "-", ["to-string", tone]]];
      const order = map.getLayersOrder();
      if (!map.getLayer(eg)) {
        const L = map.getLayer(x.id);
        map.addLayer({ id: eg, type: "fill-extrusion", source: L.source, ...(L.sourceLayer ? { "source-layer": L.sourceLayer } : {}), minzoom: 14,
          paint: { "fill-extrusion-vertical-gradient": true } }, x.id);
        added.add(eg);
      }
      map.setPaintProperty(eg, "fill-extrusion-pattern", egImage);
      map.setPaintProperty(eg, "fill-extrusion-base", x.b);
      map.setPaintProperty(eg, "fill-extrusion-height", ["min", EG, top]);
      map.setLayoutProperty(eg, "visibility", "visible");
      // the plain lid (the game look; Miniatur has its own)
      if (!mini) {
        if (!map.getLayer(lid)) {
          const L = map.getLayer(x.id);
          map.addLayer({ id: lid, type: "fill-extrusion", source: L.source, ...(L.sourceLayer ? { "source-layer": L.sourceLayer } : {}), minzoom: 14,
            paint: { "fill-extrusion-color": ["interpolate", ["linear"], x.h, 4, HOUSE[0], 30, HOUSE[1], 90, HOUSE[2]], "fill-extrusion-base": top, "fill-extrusion-height": x.h, "fill-extrusion-vertical-gradient": true } }, order[order.indexOf(x.id) + 1]);
          added.add(lid);
        }
        map.setLayoutProperty(lid, "visibility", "visible");
      } else if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", "none");
    }
    sync();
  }
  // the ground floor and the lid follow their house: its filter (Wien's own model swaps the tiles' houses out, the
  // churches' parts are left out) and whether it is shown (the flat view puts the houses away)
  function sync() {
    if (!facadesOn) return;
    for (const x of houses) {
      if (!map.getLayer(x.id)) continue;
      const f = map.getFilter(x.id), vis = map.getLayoutProperty(x.id, "visibility") || "visible";
      const own = [[x.id + "-eg", ["<", x.b, EG - 0.1]]];
      if (curLook !== "mini") own.push([x.id + "-deckel", null]);
      for (const [id, extra] of own) {
        if (!map.getLayer(id)) continue;
        const want = extra ? (f ? ["all", f, extra] : extra) : f;
        if (JSON.stringify(map.getFilter(id) ?? null) !== JSON.stringify(want ?? null)) map.setFilter(id, want);
        if ((map.getLayoutProperty(id, "visibility") || "visible") !== vis) map.setLayoutProperty(id, "visibility", vis);
      }
    }
  }

  /* ---------- zebra crossings: the tiles have no crossings, so they are where a footway crosses a street (in Wien
     the pavements are mostly drawn as footways of their own, crossing the side streets at the corners), worked out
     for the tiles in view: a 4 m wide band along the footway, as long as the street is wide ---------- */
  let zebraKey = "";
  function crossings() {
    if (!on || map.getZoom() < 16.5 || !map.getSource("boden-zebra")) return;
    const c = map.getCenter(), key = `${c.lng.toFixed(3)},${c.lat.toFixed(3)}`;
    if (key === zebraKey) return;
    zebraKey = key;
    const kx = 111320 * Math.cos((c.lat * Math.PI) / 180), ky = 110540, R = 600;
    const near = ([x, y]) => Math.abs((x - c.lng) * kx) < R && Math.abs((y - c.lat) * ky) < R;
    const roads = [], walks = [], G = 0.0006, grid = new Map();
    const lines = (f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : []);
    for (const f of map.querySourceFeatures("omt", { sourceLayer: "transportation" })) {
      const p = f.properties;
      if (p.brunnel === "tunnel" || p.brunnel === "bridge" || p.indoor === 1) continue;
      const road = ["primary", "secondary", "tertiary", "minor"].includes(p.class) && p.ramp !== 1;
      const walk = p.class === "path" && p.subclass === "footway";
      if (!road && !walk) continue;
      const w = road ? WIDTH[p.class][p.oneway === 1 ? 1 : 0] : 0;
      for (const l of lines(f)) for (let i = 1; i < l.length; i++) {
        const a = l[i - 1], b = l[i];
        if (!near(a) && !near(b)) continue;
        if (road) { const s = [a, b, w]; roads.push(s);
          for (let gx = Math.floor(Math.min(a[0], b[0]) / G); gx <= Math.floor(Math.max(a[0], b[0]) / G); gx++)
            for (let gy = Math.floor(Math.min(a[1], b[1]) / G); gy <= Math.floor(Math.max(a[1], b[1]) / G); gy++) { const k = gx + ":" + gy; (grid.get(k) || grid.set(k, []).get(k)).push(s); } }
        else walks.push([a, b]);
      }
    }
    const seen = new Set(), out = [];
    for (const [a, b] of walks) {
      const ax = a[0] * kx, ay = a[1] * ky, bx = b[0] * kx, by = b[1] * ky, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 0.5) continue;
      const cand = new Set();
      for (let gx = Math.floor(Math.min(a[0], b[0]) / G); gx <= Math.floor(Math.max(a[0], b[0]) / G); gx++)
        for (let gy = Math.floor(Math.min(a[1], b[1]) / G); gy <= Math.floor(Math.max(a[1], b[1]) / G); gy++) for (const s of grid.get(gx + ":" + gy) || []) cand.add(s);
      for (const [p, q, w] of cand) {
        const px = p[0] * kx, py = p[1] * ky, ex = q[0] * kx - px, ey = q[1] * ky - py, den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((px - ax) * ey - (py - ay) * ex) / den, u = ((px - ax) * dy - (py - ay) * dx) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        // (across the street, not along it)
        if (Math.abs(den) / (L * Math.hypot(ex, ey)) < 0.6) continue;
        const ix = ax + t * dx, iy = ay + t * dy, k = Math.round(ix / 3) + ":" + Math.round(iy / 3);
        if (seen.has(k)) continue;
        seen.add(k);
        const ux = dx / L, uy = dy / L, h = w / 2 - 0.3;
        out.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[(ix - ux * h) / kx, (iy - uy * h) / ky], [(ix + ux * h) / kx, (iy + uy * h) / ky]] } });
      }
    }
    map.getSource("boden-zebra").setData({ type: "FeatureCollection", features: out });
  }

  // the old streets give way where the new ones are drawn (they stay under them as they fade in)
  function oldStreets(v) {
    for (const id of ["gasse", "strasse", "haupt", "weg"]) if (map.getLayer(id)) map.setLayerZoomRange(id, map.getLayer(id).minzoom || 0, v ? 16.7 : 24);
  }
  function removeAll() {
    for (const id of [...added]) if (map.getLayer(id)) map.removeLayer(id);
    added.clear();
    if (map.getSource("boden-zebra")) map.removeSource("boden-zebra");
    zebraKey = "";
  }

  // the facades come in and go with the zoom (and the power setting)
  function updateFacades() {
    if (!on) return;
    const z = map.getZoom(), want = !lowPower() && (facadesOn ? z >= FACADES_OFF : z >= FACADES_FROM);
    if (want === facadesOn) { if (want) sync(); return; }
    facadesOn = want;
    if (want) zoomImages(true);
    facades(want);
  }
  const onZoom = () => { if (on) zoomImages(false); };
  const onMoveEnd = () => {
    if (!on) return;
    // (into another zone: the streets' markings and the houses' styles of that zone)
    const zn = here();
    if (zn !== zone) {
      zone = zn;
      if (!lowPower()) for (const id of ["boden-rampe", "boden-strasse"]) if (map.getLayer(id)) map.setPaintProperty(id, "line-pattern", roadPattern(zone));
      if (facadesOn) facades(true);
    }
    updateFacades(); crossings();
  };
  const onStyle = () => { if (on) { houseList(); if (facadesOn && houses.some((x) => !map.getLayer(x.id + "-eg"))) facades(true); else sync(); } };

  return {
    // (again whenever the look or the power setting changes)
    apply() {
      const L = look(), T = tier();
      if (on && L === curLook && T === curTier) { updateFacades(); return; }
      // (the houses given back under the new look's rules: Miniatur, switched on just before, owns their height)
      curLook = L; curTier = T; z0 = -1; zone = here();
      if (on) { if (facadesOn) { facades(false); facadesOn = false; } removeAll(); }
      on = true;
      groundImages();
      zoomImages(true);
      groundLayers();
      rails();
      oldStreets(true);
      map.off("zoom", onZoom); map.off("moveend", onMoveEnd); map.off("styledata", onStyle);
      map.on("zoom", onZoom); map.on("moveend", onMoveEnd); map.on("styledata", onStyle);
      facadesOn = false;
      updateFacades();
      crossings();
    },
    // all of it put away, the map as before (apply brings it back)
    off() {
      if (!on) return;
      if (facadesOn) { facades(false); facadesOn = false; }
      removeAll(); oldStreets(false);
      map.off("zoom", onZoom); map.off("moveend", onMoveEnd); map.off("styledata", onStyle);
      on = false; curLook = null;
    },
    get facades() { return facadesOn; },
    get level() { return z0; },
    get zone() { return zone; },
  };
}

// for the Bogen page and the tests: the pictures as canvases (the street sections, the facade cells, the fills)
export function swatches(look) {
  const P = PAL[look], out = {};
  for (const [n, img] of streetImages(P)) { const c = canvas(img.data.width, img.data.height); c.getContext("2d").putImageData(img.data, 0, 0); out[n] = c; }
  for (const [style, tones] of Object.entries(P.houses)) tones.forEach((t, i) => {
    out[`fas-${style}-${i}`] = DRAW[style](256, t);
    if (style === "altbau") for (const kind of ["laden", "tor"]) out[`eg-${kind}-${i}`] = altbauEG(512, 256, t, kind);
  });
  out.setts = setts(P); out.grass = grass(P);
  return out;
}
