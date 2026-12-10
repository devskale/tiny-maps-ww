/* ---------- ground and facades close up (the Bogen page "Boden und Fassaden" of the file tiny vienna) ----------
   From about zoom 16 the streets are streets: asphalt with Austrian markings (white, dashed centre lines, edge lines
   out in the country), pavements with a granite kerb in towns, zebra crossings, cobbles on pedestrian streets and
   squares, sandy gravel on park paths, grass with a grain. From zoom 17 the houses get facades: the Viennese Altbau
   (stucco window surrounds, tall box windows, a banded ground floor with shops or a gate), the Gemeindebau of the
   1920s and of the post-war years, glass offices, plain houses out in the country and, in the west, Tyrolean ones with
   a wooden balcony and gable.
   The streets, pavements, kerbs, markings and zebra crossings are lines at their width in metres (the markings
   dashed in their real lengths): sharp at any distance, nothing to keep in memory. The surfaces with a grain (setts,
   slabs, gravel, grass) and the facades are drawn once on canvases here and given to MapLibre as a handful of
   images (patterns), shared by every street and house; nothing per building. Both looks have their own colours: the
   game map's (lavender, light), and Miniatur's (warm plaster, model railway), where the clean streets also cover the
   cars on the aerial photo.

   How MapLibre draws patterns sets a few rules (worked out on the map, see the Bogen page):
   - a fill or wall pattern keeps one size in pixels for the whole map at one whole zoom level (the size it has at
     floor(zoom)), on near and far tiles alike. So the facade and ground pictures are drawn again for each whole zoom
     level, at their size in metres there, into the same images (updateImage, no new layout): a storey is always 4 m.
     They always repeat in whole storeys from the ground (the pattern starts at a fixed place on every tile, and
     storeys of a power of two pixels keep it in step across tiles);
   - every tile keeps its own copy of the patterns it uses: a far set of small pictures to zoom 19, a near one from 20;
   - a wall pattern covers the roof too: the wall ends half a metre under the top and a plain lid closes it (the game
     look here, Miniatur its own key-coloured lid, see miniatur.mjs);
   - the ground floor is a band of its own (a second extrusion from the ground to 4 m), the upper storeys start there;
   - a line pattern is stretched across the line's width (the pedestrian streets' slabs, the gravel paths).
   The power setting "Sparsam" (or data saving) keeps the streets and their markings, in plain colours, and no facades. */

// a width in metres as a line width in pixels at every zoom (as app.js's M: 1.2 px a metre at zoom 16)
const M = (m) => ["interpolate", ["exponential", 2], ["zoom"], 15, typeof m === "number" ? m * 0.6 : ["*", m, 0.6], 24, typeof m === "number" ? m * 307.2 : ["*", m, 307.2]];
const EG = 4;               // the ground floor band, metres
const LID = 0.5;            // the plain lid on top of a patterned house, metres
const FACADES_FROM = 17, FACADES_OFF = 16.8;   // (a little lower going out, so a zoom around 17 does not lay out the houses again and again)
const GROUND_FROM = 16;
const HOUSE = ["#AEBACB", "#A6B4C7", "#9FAFC4"];   // (app.js's houses, for the game look's lids)

/* ---------- the palettes ---------- */
const PAL = {
  // the game map: light streets on lavender blocks, as from above; markings white
  spiel: {
    asphalt: { motorway: "#B3AF9F", trunk: "#B7B3A3", primary: "#BAB6A6", secondary: "#B7BBC2", tertiary: "#BBBFC5", minor: "#C0C4CA", service: "#C3C6CC" },
    mark: "#FFFFFF", kerb: "#EEF0F2", walk: "#DCDFE4", bike: "#C99A92", gravel: "#D9CDAA", gravelDot: "#BBAE8A",
    platform: "#D3D6DB", cobble: "#BFC2C8", cobbleJoint: "#A2A7AF", cobbleHi: "#CED1D6", grass: "#8AAE94", grassDark: "#7FA48A", grassLight: "#95B79E",
    sockel: "#B3BDCC", zebra: "#FFFFFF", ballast: "#A3A19C", sleeper: "#C9C6BE", sleeperWood: "#8B7A68", rail: "#5E6570", railHead: "#C6CCD3", tramGroove: "#4C535C",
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
    mark: "#F4EFE2", kerb: "#D6CFC1", walk: "#B9B1A3", bike: "#B5675A", gravel: "#D9C9A0", gravelDot: "#BCA97E",
    platform: "#B4AC9F", cobble: "#9C9387", cobbleJoint: "#7C746A", cobbleHi: "#B0A79A", grass: "#8DB255", grassDark: "#7BA048", grassLight: "#9CC060",
    sockel: "#DCCFB6", zebra: "#F4EFE2", ballast: "#8E8A84", sleeper: "#B5AEA2", sleeperWood: "#6B4F3A", rail: "#45474D", railHead: "#C3C7CC", tramGroove: "#34373C",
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

// Realistisch (site/realistisch.mjs): authentic Viennese sandstone, ochre, warm grey and muted plaster tones that
// harmonize naturally with the real aerial orthophoto roofs and streets (less saturated than Miniatur's toy paint box)
PAL.real = { ...PAL.mini,
  asphalt: { motorway: "#55575A", trunk: "#57595C", primary: "#595B5E", secondary: "#5D5F62", tertiary: "#606265", minor: "#646668", service: "#696B6D" },
  mark: "#E9E7DF", kerb: "#B9B6AE", walk: "#A3A09A", bike: "#8E5A52", platform: "#A5A29B", cobble: "#8B8780", cobbleJoint: "#6E6A64", cobbleHi: "#9E9A92",
  sockel: "#C9C0B0", zebra: "#E9E7DF", ballast: "#7C7872", sleeper: "#9C968B", rail: "#3E4046", tramGroove: "#2E3034",
  houses: {
    altbau: [
      { wall: "#DECBA4", stuck: "#EFE7D5", glass: "#455260", frame: "#EDE8DD", stone: "#A29B90", shop: "#2F3944", shopFrame: "#47372B", sign: "#4A3A2E", gate: "#5D422E" },
      { wall: "#D2C3AA", stuck: "#EAE2D2", glass: "#44515F", frame: "#EBE6DB", stone: "#9D978C", shop: "#313B46", shopFrame: "#2E4337", sign: "#32493C", gate: "#553B28" },
      { wall: "#E2DCD0", stuck: "#F3EFE6", glass: "#465463", frame: "#F1ECE2", stone: "#A49E94", shop: "#2F3843", shopFrame: "#48372C", sign: "#5B2E29", gate: "#5F432E" },
      { wall: "#D6BDB0", stuck: "#EDE4DB", glass: "#44515F", frame: "#EFEAE0", stone: "#9F988E", shop: "#313A45", shopFrame: "#373D47", sign: "#39404A", gate: "#543B29" },
    ],
    gb20: [{ wall: "#D4BEA0", accent: "#A35642", glass: "#465361", frame: "#ECE7DC" }],
    nach: [{ wall: "#D8D4CC", panel: "#BEB8AC", glass: "#485564", frame: "#E8E4DC", loggia: "#635E58" }],
    glas: [{ glass: "#58788E", glassHi: "#91B2C6", frame: "#C8D0D6", spandrel: "#495B69" }],
    land: [
      { wall: "#E8E4DA", plinth: "#A29C92", glass: "#465361", frame: "#EEEAE0", shutter: "#4A6D44" },
      { wall: "#DFD1A8", plinth: "#A29C92", glass: "#465361", frame: "#EEEAE0", shutter: "#6E4D34" },
    ],
    tirol: [{ wall: "#EBE7DE", plinth: "#A29C92", glass: "#465361", frame: "#EEEAE0", shutter: "#4A6D44", paint: "#CCB087", wood: "#7C5434", woodDark: "#5F3E26", flower: "#C5443C" }],
  },
};

// a look in the day's light: "real@0.55" is PAL.real with every colour at 55 % and a little toward blue (the look
// Realistisch toward dusk and by night, in a few steps: each step's pictures are drawn once)
function palOf(name) {
  if (PAL[name] || !name.includes("@")) return;
  const [base, k] = name.split("@"), f = Number(k) || 1;
  const dim = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)
    ? "#" + [1, 3, 5].map((i, j) => Math.round(Math.min(255, parseInt(v.slice(i, i + 2), 16) * f * (j === 0 ? 0.96 : j === 2 ? 1.06 : 1))).toString(16).padStart(2, "0")).join("")
    : Array.isArray(v) ? v.map(dim) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, dim(b)])) : v);
  const P = dim(PAL[base] || PAL.spiel);
  // Subtle warm evening/night interior glow on shopfronts & ~25% of upper Altbau bays when dusk/night dims Realistisch
  if (base === "real" && f <= 0.60 && P.houses?.altbau?.length >= 4) {
    const glow = Math.min(1, (0.65 - f) / 0.40);
    const mixH = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
    P.houses.altbau[1].glass = mixH(P.houses.altbau[1].glass, "#7D5E38", 0.55 * glow);
    for (const a of P.houses.altbau) a.shop = mixH(a.shop, "#9C7542", 0.65 * glow);
  }
  PAL[name] = P;
}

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
// guertel, wien, stadt (an old town centre), west (the Alps from Vorarlberg to Salzburg's mountains), land; abroad
// (the world map, London, Oslo, Helsinki) neither Viennese nor Tyrolean
function zoneAt(p) {
  if (p[0] < 9.5 || p[0] > 17.2 || p[1] < 46.35 || p[1] > 49.05) return "ausland";
  if (inRing(p, GUERTEL)) return "guertel";
  if (metres(p, WIEN) < 9000) return "wien";
  if (TOWNS.some((t) => metres(p, t) < 900)) return "stadt";
  if (p[0] >= 9.5 && p[0] < 13.9 && p[1] > 46.6 && p[1] < 47.75) return "west";
  return "land";
}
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
    ausland: ["case", [">=", h, 30], "glas", [">=", h, 10], "nach", "land"],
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
// a box window: glass with a white frame, recessed reveal shadow, sky reflection gradient, mullion and transom
function boxWindow(r, x0, z0, x1, z1, t, transom = true, g = null, X = 0, Y = 0, S = 0) {
  r(x0, z0, x1, z1, t.frame);
  const f = Math.min(0.07, (x1 - x0) * 0.08), mid = (x0 + x1) / 2, tz = z0 + (z1 - z0) * 0.74;
  if (g && X && Y && S) {
    const gx = (x0 + f) * X, gy = S - (z1 - f) * Y, gw = (x1 - x0 - 2 * f) * X, gh = (z1 - z0 - 2 * f) * Y;
    const gr = g.createLinearGradient(0, gy, 0, gy + gh);
    gr.addColorStop(0, shade(t.glass, 1.24));
    gr.addColorStop(0.42, shade(t.glass, 1.06));
    gr.addColorStop(0.56, shade(t.glass, 0.86));
    gr.addColorStop(1, shade(t.glass, 0.72));
    g.fillStyle = gr;
    g.fillRect(gx, gy, gw, gh);
    // subtle diagonal sky glint across the upper glass
    g.fillStyle = "rgba(255,255,255,0.09)";
    g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + gw * 0.65, gy); g.lineTo(gx, gy + gh * 0.48); g.closePath(); g.fill();
  } else {
    r(x0 + f, z0 + f, x1 - f, z1 - f, t.glass);
    r(x0 + f, z0 + (z1 - z0) * 0.5, x1 - f, z1 - f, shade(t.glass, 1.15));
  }
  // recessed reveal shadow at top & left inside the frame
  r(x0 + f, z1 - f - 0.11, x1 - f, z1 - f, shade(t.glass, 0.62));
  r(x0 + f, z0 + f, x0 + f + 0.06, z1 - f, shade(t.glass, 0.74));
  r(mid - f / 2, z0, mid + f / 2, transom ? tz : z1, t.frame);
  if (transom) r(x0, tz - f / 2, x1, tz + f / 2, t.frame);
}

// the Altbau: one bay (3.18 m) of one storey (4 m): subtle plaster wash, storey cornice, parapet field, sill, stucco
// surround, recessed box window with sky reflection and soft hood shadow
function altbau(S, t) {
  const { c, g, X, Y, r } = cell(S, 3.18, 4), cx = 1.59;
  const wallGrad = g.createLinearGradient(0, 0, 0, S);
  wallGrad.addColorStop(0, shade(t.wall, 0.96));
  wallGrad.addColorStop(0.5, t.wall);
  wallGrad.addColorStop(1, shade(t.wall, 1.03));
  g.fillStyle = wallGrad; g.fillRect(0, 0, S, S);
  // subtle vertical ambient occlusion shading from cornice down
  const ao = g.createLinearGradient(0, 0, 0, S * 0.18);
  ao.addColorStop(0, "rgba(15,18,24,0.20)"); ao.addColorStop(1, "rgba(15,18,24,0)");
  g.fillStyle = ao; g.fillRect(0, 0, S, S * 0.18);
  r(0, 3.92, 3.18, 4, shade(t.wall, 0.74));            // shadow under the next storey's cornice
  r(0, 0, 3.18, 0.22, t.stuck);                        // the storey band
  r(0, 0.22, 3.18, 0.28, shade(t.wall, 0.84));
  r(cx - 0.56, 0.32, cx + 0.56, 0.82, shade(t.wall, 0.93));   // recessed parapet field
  r(cx - 0.56, 0.32, cx + 0.56, 0.36, t.stuck);
  r(cx - 0.72, 0.78, cx + 0.72, 0.86, shade(t.wall, 0.76));   // sill drop shadow
  r(cx - 0.72, 0.86, cx + 0.72, 0.98, t.stuck);
  r(cx - 0.68, 0.98, cx + 0.68, 3.36, t.stuck);               // stucco surround (wider solid masonry piers -> cleaner corners)
  r(cx - 0.68, 0.98, cx - 0.64, 3.36, shade(t.wall, 0.86));   // subtle relief edge
  boxWindow(r, cx - 0.50, 1.04, cx + 0.50, 3.28, t, true, g, X, Y, S);
  r(cx - 0.52, 1.04, cx + 0.52, 1.1, shade(t.glass, 0.72));
  r(cx - 0.80, 3.27, cx + 0.80, 3.36, shade(t.wall, 0.68));   // hood drop shadow
  r(cx - 0.82, 3.36, cx + 0.82, 3.57, t.stuck);
  r(cx - 0.82, 3.57, cx + 0.82, 3.62, shade(t.stuck, 0.88));
  r(cx - 0.76, 3.12, cx - 0.66, 3.36, t.stuck);               // sculpted brackets
  r(cx + 0.66, 3.12, cx + 0.76, 3.36, t.stuck);
  return c;
}
// the Altbau's ground floor, two bays (6.36 m) by 4 m: granite plinth, ashlar rustication with soft bevels, cordon
// cornice; "laden" warm lit shop fronts with fascia shadow & glass sheen, "tor" round-headed window & arched wood gate
function altbauEG(Sw, Sh, t, kind) {
  const c = canvas(Sw, Sh), g = c.getContext("2d"), X = Sw / 6.36, Y = Sh / 4;
  const r = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(x0 * X, Sh - z1 * Y, (x1 - x0) * X, (z1 - z0) * Y); };
  const base = shade(t.wall, 0.94);
  r(0, 0, 6.36, 4, base);
  for (let z = 0.72; z < 3.5; z += 0.44) {
    r(0, z, 6.36, z + 0.04, shade(t.wall, 0.74));
    r(0, z + 0.04, 6.36, z + 0.075, shade(t.wall, 1.03));
  }
  r(0, 0, 6.36, 0.44, t.stone);
  r(0, 0.44, 6.36, 0.49, shade(t.stone, 0.76));
  r(0, 3.53, 6.36, 3.62, shade(t.wall, 0.68));
  r(0, 3.62, 6.36, 3.88, t.stuck);
  r(0, 3.88, 6.36, 4, shade(t.stuck, 0.86));
  if (kind === "laden") {
    for (const x0 of [0.22, 3.4]) {
      r(x0, 0.3, x0 + 2.74, 3.32, t.shopFrame);
      r(x0 + 0.12, 2.72, x0 + 2.62, 3.20, t.sign);
      r(x0 + 0.12, 2.66, x0 + 2.62, 2.72, shade(t.shopFrame, 0.65));
      // warm interior gradient behind shop glass
      const sx = (x0 + 0.12) * X, sy = Sh - 2.66 * Y, sw = 2.50 * X, sh = 2.24 * Y;
      const sg = g.createLinearGradient(0, sy, 0, sy + sh);
      sg.addColorStop(0, shade(t.shop, 0.85)); sg.addColorStop(0.55, shade(t.shop, 1.25)); sg.addColorStop(1, shade(t.shop, 0.72));
      g.fillStyle = sg; g.fillRect(sx, sy, sw, sh);
      g.fillStyle = "rgba(255,228,175,0.12)";
      g.fillRect(sx + sw * 0.12, sy + sh * 0.22, sw * 0.76, sh * 0.52);
      g.fillStyle = "rgba(255,255,255,0.10)";
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + sw * 0.55, sy); g.lineTo(sx, sy + sh * 0.55); g.closePath(); g.fill();
      r(x0 + 0.12, 0.42, x0 + 2.62, 0.62, t.shopFrame);
    }
    r(5.1, 0.3, 5.96, 2.6, t.shopFrame);
    r(5.2, 0.32, 5.86, 2.5, shade(t.shop, 1.08));
  } else {
    const wx = 1.59;
    g.fillStyle = t.stuck; g.beginPath(); g.rect((wx - 0.72) * X, Sh - 2.75 * Y, 1.44 * X, 1.8 * Y); g.ellipse(wx * X, Sh - 2.75 * Y, 0.72 * X, 0.6 * Y, 0, Math.PI, 0); g.fill();
    g.fillStyle = t.glass; g.beginPath(); g.rect((wx - 0.56) * X, Sh - 2.75 * Y, 1.12 * X, 1.68 * Y); g.ellipse(wx * X, Sh - 2.75 * Y, 0.56 * X, 0.46 * Y, 0, Math.PI, 0); g.fill();
    r(wx - 0.035, 1.07, wx + 0.035, 3.2, t.frame);
    r(wx - 0.56, 2.2, wx + 0.56, 2.26, t.frame);
    const gx = 4.77;
    g.fillStyle = t.stuck; g.beginPath(); g.rect((gx - 1.25) * X, Sh - 2.45 * Y, 2.5 * X, 2.45 * Y); g.ellipse(gx * X, Sh - 2.45 * Y, 1.25 * X, 1.05 * Y, 0, Math.PI, 0); g.fill();
    g.fillStyle = t.gate; g.beginPath(); g.rect((gx - 1.05) * X, Sh - 2.45 * Y, 2.1 * X, 2.45 * Y); g.ellipse(gx * X, Sh - 2.45 * Y, 1.05 * X, 0.88 * Y, 0, Math.PI, 0); g.fill();
    // glass fanlight in the arch top
    g.fillStyle = shade(t.glass, 0.9); g.beginPath(); g.ellipse(gx * X, Sh - 2.48 * Y, 0.88 * X, 0.68 * Y, 0, Math.PI, 0); g.fill();
    r(gx - 0.03, 0, gx + 0.03, 2.45, shade(t.gate, 0.58));
    for (const s of [-1, 1]) for (const [z0, z1] of [[0.25, 1.15], [1.35, 2.25]]) r(gx + s * 0.18 - (s < 0 ? 0.72 : 0), z0, gx + s * 0.18 + (s > 0 ? 0.72 : 0), z1, shade(t.gate, 0.80));
    r(gx - 1.05, 2.45, gx + 1.05, 2.52, shade(t.gate, 0.58));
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
// glass offices: one bay (3.18 m, two panes) of one storey (4 m): a dark spandrel at the floor, sky reflection glint
function glas(S, t) {
  const { c, g, r } = cell(S, 3.18, 4);
  r(0, 0, 3.18, 4, t.glass);
  const gr = g.createLinearGradient(0, 0, 0, S * (3.05 / 4));
  gr.addColorStop(0, shade(t.glassHi, 1.12)); gr.addColorStop(0.48, t.glass); gr.addColorStop(1, shade(t.glass, 0.78));
  g.fillStyle = gr; g.fillRect(0, 0, S, S * (3.05 / 4));
  // diagonal sky reflection sheen across curtain-wall panes
  const sheen = g.createLinearGradient(0, 0, S, S * 0.7);
  sheen.addColorStop(0, "rgba(255,255,255,0.14)"); sheen.addColorStop(0.45, "rgba(255,255,255,0.03)"); sheen.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = sheen; g.fillRect(0, 0, S, S * (3.05 / 4));
  r(0, 0, 3.18, 0.95, t.spandrel);
  r(0, 0.92, 3.18, 0.98, t.frame);
  for (const x of [0, 1.59]) r(x, 0, x + 0.08, 4, t.frame);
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

/* the facade images, one point a pixel (MapLibre takes no pixel ratio under 1 for patterns). Two sets, each laid out
   once: near (zoom 20 and closer, the driver's view) 128 pixels a side for the 4 m styles and 256 for the 8 m ones,
   so at zoom 21 the image is one cell, a storey of 4 m being 4 * 2^(z - 16) points tall (and a bay of 3.18 m as
   wide); far (to zoom 19) a quarter of that, one cell at 19. Within a set the image holds 2^(21 - z) (2^(19 - z))
   cells a side, and the master cell, drawn once at 256 pixels, is scaled down into them: the far levels get the
   cell's averaged colours, as a mipmap would, and never a pixel pattern that crawls. Every tile keeps its own copy
   of the patterns it uses, so the far set keeps the overview's memory small. (At zoom 22, on very tall screens, a
   cell is drawn at half its size: the image cannot grow without being laid out again) */
// Unified single-band facade atlas (exact 4 m / 8 m storeys across z=14..21 with zero band swaps or tile reloads):
// 4 m styles: 256x256 physical @ pixelRatio 2 (128x128 display); 8 m styles: 256x256 physical @ pixelRatio 1 (256x256 display)
const RATIO = 1;
const facadeRatioOf = (style) => (PERIOD[style] === 8 ? 1 : 2);
const cellsAt = (z) => 2 ** (21 - Math.max(14, Math.min(21, z)));
function tile(master, n, W, H, cw = W / n, ch = H / n) {
  const c = canvas(W, H), g = c.getContext("2d");
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  // (scaled in halves: one big step down skips pixels)
  let src = master;
  while (src.width / 2 >= cw * 1.5 && src.height / 2 >= ch * 1.5) {
    const h = canvas(Math.max(1, Math.ceil(src.width / 2)), Math.max(1, Math.ceil(src.height / 2)));
    const hg = h.getContext("2d"); hg.imageSmoothingQuality = "high"; hg.drawImage(src, 0, 0, h.width, h.height); src = h;
  }
  // O(log n) power-of-two doubling: 14 draws even at n=128 instead of 16,384
  g.drawImage(src, 0, 0, cw, ch);
  for (let x = cw; x < W; x *= 2) g.drawImage(c, 0, 0, x, ch, x, 0, x, ch);
  for (let y = ch; y < H; y *= 2) g.drawImage(c, 0, 0, W, y, 0, y, W, y);
  return g.getImageData(0, 0, W, H);
}

// every facade image of a look at whole zoom z: name -> { data, pixelRatio }
const masters = new Map();
function facadeImages(look, z) {
  const out = new Map(), n = cellsAt(z);
  for (const [style, tones] of Object.entries(PAL[look].houses)) tones.forEach((t, i) => {
    const key = `${look}-${style}-${i}`;
    if (!masters.has(key)) masters.set(key, DRAW[style](256, t));
    const pr = facadeRatioOf(style);
    out.set(`fas-${style}-${i}`, { data: tile(masters.get(key), n, 256, 256), pixelRatio: pr });
    if (style === "altbau" && i === 0) for (const kind of ["laden", "tor"]) {
      const k2 = `${key}-${kind}`;
      if (!masters.has(k2)) masters.set(k2, altbauEG(512, 256, { ...t, wall: PAL[look].sockel }, kind));
      // (two bays by one storey: twice as wide as tall, 512x256 @ pixelRatio 2 = 256x128 display)
      out.set(`eg-${kind}`, { data: tile(masters.get(k2), n, 512, 256, 512 / n, 256 / n), pixelRatio: 2 });
    }
  });
  return out;
}

/* ---------- the ground's pictures ---------- */
const WALK = 2.6;   // the pavement either side, metres
// a grain of its own on every pixel, as faint as k (a picture's ImageData, changed in place)
function grain(img, rand, k) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const f = 1 + (rand() - 0.5) * k; d[i] = Math.min(255, d[i] * f); d[i + 1] = Math.min(255, d[i + 1] * f); d[i + 2] = Math.min(255, d[i + 2] * f); }
  return img;
}
// gravel (the Viennese parks' sandy paths), band-limited soft variation so tilted cameras never shimmer
function gravel(P, seed) {
  const N = 64, c = canvas(N, N), g = c.getContext("2d"), rand = rng(seed);
  g.fillStyle = P.gravel; g.fillRect(0, 0, N, N);
  for (let k = 0; k < 48; k++) {
    const t = rand(), rad = 2.4 + rand() * 3.2;
    g.fillStyle = t < 0.5 ? P.gravelDot : shade(P.gravel, 1.05);
    g.globalAlpha = 0.14;
    const x = rand() * N, y = rand() * N;
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.beginPath(); g.arc(x + dx, y + dy, rad, 0, Math.PI * 2); g.fill(); }
  }
  g.globalAlpha = 1;
  const edgeT = g.createLinearGradient(0, 0, 0, 6);
  edgeT.addColorStop(0, "rgba(0,0,0,0.08)"); edgeT.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = edgeT; g.fillRect(0, 0, N, 6);
  const edgeB = g.createLinearGradient(0, N - 6, 0, N);
  edgeB.addColorStop(0, "rgba(0,0,0,0)"); edgeB.addColorStop(1, "rgba(0,0,0,0.08)");
  g.fillStyle = edgeB; g.fillRect(0, N - 6, N, 6);
  return { data: g.getImageData(0, 0, N, N), pixelRatio: 1 };
}
// asphalt, band-limited smooth surface: soft wheel-track shading, subtle gutter edge AO and broad tonal variation
// (no 1 px noise or sub-pixel cracks, which moiré-flicker in unmipped MapLibre line-pattern sampling when tilted)
function asphalt(P, base, seed) {
  const H = 64, W = 192, c = canvas(W, H), g = c.getContext("2d"), rand = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // smooth subtle crown/gutter lighting across the carriageway width
  const cross = g.createLinearGradient(0, 0, 0, H);
  cross.addColorStop(0, "rgba(0,0,0,0.10)");
  cross.addColorStop(0.08, "rgba(0,0,0,0.02)");
  cross.addColorStop(0.27, "rgba(0,0,0,0.055)");
  cross.addColorStop(0.5, "rgba(255,255,255,0.03)");
  cross.addColorStop(0.73, "rgba(0,0,0,0.055)");
  cross.addColorStop(0.92, "rgba(0,0,0,0.02)");
  cross.addColorStop(1, "rgba(0,0,0,0.10)");
  g.fillStyle = cross; g.fillRect(0, 0, W, H);
  // broad, soft longitudinal tonal variation (no sharp edges to alias)
  for (let k = 0; k < 4; k++) {
    const x = rand() * W, rw = 28 + rand() * 34, y = 10 + rand() * (H - 20);
    const rg = g.createRadialGradient(x, y, 2, x, y, rw);
    const col = rand() < 0.5 ? "255,255,255" : "0,0,0";
    rg.addColorStop(0, `rgba(${col},0.035)`); rg.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = rg;
    for (const dx of [-W, 0, W]) { g.beginPath(); g.arc(x + dx, y, rw, 0, Math.PI * 2); g.fill(); }
  }
  return { data: g.getImageData(0, 0, W, H), pixelRatio: 1 };
}
// a pedestrian street across its 9 m: smooth anti-aliased granite slabs with soft low-contrast joints (zero moiré)
function slabs(P) {
  const H = 256, W = 256, c = canvas(W, H), g = c.getContext("2d"), s = H / 9, rand = rng(13);
  g.fillStyle = P.cobble; g.fillRect(0, 0, W, H);
  const rowH = 0.55 * s, len = 0.85 * s;
  for (let j = 0, y = 0; y < H; j++, y += rowH) {
    for (let x = -((j * 0.41) % 1) * len; x < W; x += len) {
      const k = rand();
      g.fillStyle = k < 0.4 ? P.cobble : k < 0.75 ? shade(P.cobble, 1.03) : P.cobbleHi;
      g.fillRect(x, y, len, rowH);
      g.fillStyle = "rgba(0,0,0,0.065)";
      g.fillRect(x, y, len, 1.5);
      g.fillRect(x, y, 1.5, rowH);
    }
  }
  return { data: g.getImageData(0, 0, W, H), pixelRatio: 1 };
}
// granite setts (Granitwürfel) laid in segmental arcs (Bogenpflaster), as on Vienna's old squares and streets: the
// master is 3.18 m square at 256 pixels, two arcs of 1.59 m across, four rows down, stones of about 9 cm with sand
// in the joints; each row of arcs over the one above, so the scales overlap as laid
function setts(P) {
  const S = 256, c = canvas(S, S), g = c.getContext("2d"), rand = rng(11), m = S / 3.18, A = 1.59, Hr = A / 2, st = 0.09;
  g.fillStyle = P.cobbleJoint; g.fillRect(0, 0, S, S);
  const tones = [P.cobble, shade(P.cobble, 0.93), P.cobbleHi, shade(P.cobble, 1.06), shade(P.cobbleHi, 0.95)];
  for (let j = -1; j <= 5; j++) for (let i = -1; i <= 2; i++) {
    const cx = (i * A + (j & 1 ? A / 2 : 0)) * m, cy = (j * Hr + Hr) * m;
    // (a radius of A / sqrt(2): each row of arcs reaches up over the corners the row above leaves)
    for (let r = A * 0.7071; r > st; r -= st * 1.12) {
      const n = Math.max(3, Math.round((Math.PI * r) / (st * 1.1)));
      for (let k = 0; k < n; k++) {
        const a = Math.PI + (Math.PI * (k + 0.5)) / n;
        g.save(); g.translate(cx + Math.cos(a) * r * m, cy + Math.sin(a) * r * m); g.rotate(a + Math.PI / 2);
        g.fillStyle = tones[Math.floor(rand() * tones.length)];
        g.fillRect((-st / 2) * m * 0.92, (-st / 2) * m * 0.92, st * m * 0.92, st * m * 0.92);
        g.restore();
      }
    }
  }
  return c;
}
// grass: the park's colour with fine blades in lighter and darker greens and a faint mowing pattern
// (3.18 m square at 256 pixels)
function grass(P) {
  const S = 256, c = canvas(S, S), g = c.getContext("2d"), rand = rng(5);
  g.fillStyle = P.grass; g.fillRect(0, 0, S, S);
  g.globalAlpha = 0.12;
  for (let k = 0; k < 14; k++) { g.fillStyle = rand() < 0.5 ? P.grassDark : P.grassLight; const x = rand() * S, y = rand() * S, r = 14 + rand() * 30;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.7, rand(), 0, Math.PI * 2); g.fill(); } }
  g.globalAlpha = 0.05; g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, S / 2, S);
  g.globalAlpha = 0.5;
  for (let k = 0; k < 3200; k++) { g.fillStyle = rand() < 0.5 ? P.grassDark : P.grassLight; g.fillRect(rand() * S, rand() * S, 1, 2 + rand() * 2); }
  g.globalAlpha = 1;
  return c;
}

/* the streets: the carriageway's width in metres per class, two-way and one-way */
const WIDTH = { motorway: [22, 11], trunk: [14, 8], primary: [10, 7.5], secondary: [8.5, 6.5], tertiary: [7.5, 6], minor: [6.5, 5.5], service: [4, 3.6], busway: [6.5, 6] };
// the pictures of the ground that keep a size in metres (setts, grass): single unified 128x128 image across z=14..21
function groundFills(look, z) {
  const out = new Map(), P = PAL[look], n = cellsAt(z);
  if (!masters.has(look + "-setts")) masters.set(look + "-setts", setts(P));
  if (!masters.has(look + "-grass")) masters.set(look + "-grass", grass(P));
  out.set("flaeche-pflaster", tile(masters.get(look + "-setts"), n, 128, 128));
  out.set("flaeche-gras", tile(masters.get(look + "-grass"), n, 128, 128));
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
// the markings: Austrian, white. In town a dashed centre line of 3 m strokes and 6 m gaps on the bigger streets
// (none on the small ones, none on a one-way street but the big ones' lane line); out in the country 6 m and 12 m
// with edge lines. Drawn as lines (dashes in units of the line's width), not as pictures: sharp at any distance and
// nothing for the tiles to keep
const centred = ["any", ["match", ["get", "class"], ["primary", "trunk", "motorway"], true, false], ["all", ["match", ["get", "class"], ["secondary", "tertiary"], true, false], ["!", oneway]]];
const marked = ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary", "tertiary"], true, false];
const fade = (z) => ["interpolate", ["linear"], ["zoom"], z, 0, z + 0.6, 1];

export function startBoden(map, { look = () => "spiel", tier = () => "30", bimRails = () => false } = {}) {
  let on = false, curLook = null, curTier = null, facadesOn = false, z0 = -1, zone = "land";
  const here = () => { const c = map.getCenter(); return zoneAt([c.lng, c.lat]); };
  const added = new Set();
  const houses = [];   // { id, h, b, filterOf }
  const lowPower = () => tier() === "eco";
  // Realistisch keeps the real aerial photo as the ground without overlaying vector roads/tracks, while still painting
  // architectural facades (windows, stucco, ground-floor shops & gates) onto 3D building walls close up
  const facadesOnly = () => !!curLook?.startsWith("real");

  function setImage(name, img) {
    const data = img.data || img, pr = img.pixelRatio || RATIO;
    if (map.hasImage(name)) map.updateImage(name, data); else map.addImage(name, data, { pixelRatio: pr });
  }
  const imgCache = new Map();
  // Synchronously update the cached atlas mip level whenever floor(zoom) changes (called directly from MapLibre's
  // pre-render zoomHistory hook so the GPU texture is patched on the exact same frame: 100% locked 4 m storeys!)
  function zoomImages(force, exactZoom) {
    const z = Math.max(14, Math.min(21, Math.floor(exactZoom ?? map.getZoom())));
    if (!force && z === z0) return;
    z0 = z;
    if (!facadesOnly()) {
      const gKey = `g:${curLook}:${z}`;
      let gList = imgCache.get(gKey);
      if (!gList) { gList = [...groundFills(curLook, z)]; imgCache.set(gKey, gList); }
      for (const [n, d] of gList) setImage(n, { data: d, pixelRatio: RATIO });
    }
    if (facadesOn) {
      const fKey = `f:${curLook}:${z}`;
      let fList = imgCache.get(fKey);
      if (!fList) { fList = [...facadeImages(curLook, z)]; imgCache.set(fKey, fList); }
      for (const [n, img] of fList) setImage(n, img);
    }
  }
  function prewarmCache(lookName) {
    const zs = [16, 17, 18, 19, 20, 21, 15, 14];
    const step = (i) => {
      if (!on || curLook !== lookName || i >= zs.length) return;
      const z = zs[i];
      if (!facadesOnly() && !imgCache.has(`g:${lookName}:${z}`)) imgCache.set(`g:${lookName}:${z}`, [...groundFills(lookName, z)]);
      if (facadesOn && !imgCache.has(`f:${lookName}:${z}`)) imgCache.set(`f:${lookName}:${z}`, [...facadeImages(lookName, z)]);
      setTimeout(() => step(i + 1), 30);
    };
    setTimeout(() => step(0), 60);
  }
  // Hook MapLibre's zoomHistory.update (runs right before style.update & painter.render on every frame):
  // 1) zeros lastIntegerZoomTime so MapLibre never crossfades fromScale=2/0.5 (which doubled/halved window rows!)
  // 2) synchronously swaps the pre-cached mip level via updateImage before patchUpdatedImages runs on this frame
  function hookZoomHistory() {
    const zh = map.style?.zoomHistory;
    if (!zh || zh._bodenOrig) return;
    const orig = zh.update;
    zh._bodenOrig = orig;
    zh.update = function (z, t) {
      const r = orig.call(this, z, t);
      if (on && (facadesOn || !facadesOnly())) {
        this.lastIntegerZoomTime = 0;
        zoomImages(false, z);
      }
      return r;
    };
  }
  function unhookZoomHistory() {
    const zh = map.style?.zoomHistory;
    if (zh?._bodenOrig) { zh.update = zh._bodenOrig; delete zh._bodenOrig; }
  }

  const put = (layer, before) => { if (!map.getLayer(layer.id)) { map.addLayer(layer, before); added.add(layer.id); } };
  function groundLayers() {
    const P = PAL[curLook], mini = curLook !== "spiel", soft = mini && !curLook.startsWith("real"), eco = lowPower();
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
        ...(soft ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 0.5, 20, 3] } : {}),
        ...(eco ? { "line-color": ["case", ["==", ["get", "surface"], "unpaved"], P.gravel, ["==", ["get", "class"], "track"], P.gravel, ["==", ["get", "subclass"], "cycleway"], P.bike, P.walk] }
          : { "line-pattern": ["case", ["==", ["get", "subclass"], "pedestrian"], "str-pflaster", ["==", ["get", "surface"], "unpaved"], "weg-kies", ["==", ["get", "class"], "track"], "weg-kies",
                ["==", ["get", "subclass"], "cycleway"], "weg-rad", "weg-geh"] }) } });
    // the pavements (in towns), and the granite kerb along the street's edge (a line either side of a gap as wide as
    // the street)
    L.push({ id: "boden-gehsteig", type: "line", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM, filter: walkFilter,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": P.walk, "line-width": M(["+", carriageway, 2 * WALK]), "line-opacity": fade(GROUND_FROM),
        ...(soft ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 1, 20, 6] } : {}) } });
    L.push({ id: "boden-randstein", type: "line", source: "omt", "source-layer": "transportation", minzoom: 16.5, filter: walkFilter,
      layout: { "line-join": "round" },
      paint: { "line-color": P.kerb, "line-width": M(0.24), "line-gap-width": M(carriageway), "line-opacity": fade(16.5) } });
    // the streets (bigger classes over smaller ones where they meet), ramps first
    for (const [id, filter] of [["boden-rampe", rampFilter], ["boden-strasse", roadFilter]]) {
      L.push({ id, type: "line", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM, filter,
        layout: { "line-cap": "round", "line-join": "round", "line-sort-key": sortKey },
        paint: { "line-width": M(carriageway), "line-opacity": fade(GROUND_FROM),
          ...(eco ? { "line-color": ["match", ["get", "class"], ...Object.entries(P.asphalt).flat(), P.asphalt.minor] }
            : { "line-pattern": ["match", ["get", "class"], ["motorway", "trunk", "primary"], "belag-haupt", ["secondary", "tertiary"], "belag-strasse", "belag-gasse"] }),
          ...(soft ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 0.5, 20, 2] } : {}) } });
    }
    // the markings: in town the centre line in 3 m strokes; out in the country 6 m strokes and the edge lines
    const mark = (id, filter, paint) => L.push({ id, type: "line", source: "omt", "source-layer": "transportation", minzoom: 16.5,
      filter: ["all", roadFilter, filter], layout: { "line-join": "round" }, paint: { "line-color": P.mark, "line-opacity": fade(16.5), ...paint } });
    mark("boden-mitte", ["all", centred, inTown], { "line-width": M(0.12), "line-dasharray": [25, 50] });
    mark("boden-mitte-land", ["all", centred, ["!", inTown]], { "line-width": M(0.15), "line-dasharray": [40, 80] });
    mark("boden-randlinie", ["all", marked, ["!", inTown]], { "line-width": M(0.15), "line-gap-width": M(["-", carriageway, 0.7]) });
    // zebra crossings (see crossings below): white bars of 50 cm with gaps of 50 cm, 4 m wide
    if (!map.getSource("boden-zebra")) map.addSource("boden-zebra", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    L.push({ id: "boden-zebra", type: "line", source: "boden-zebra", minzoom: 16.5, layout: { "line-cap": "butt" },
      paint: { "line-color": P.zebra, "line-width": M(4), "line-dasharray": [0.125, 0.125], "line-opacity": ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17, 0.92] } });
    // the railway's ballast bed under its sleepers
    L.push({ id: "boden-schotter", type: "line", source: "omt", "source-layer": "transportation", minzoom: GROUND_FROM,
      filter: ["all", ["==", ["get", "class"], "rail"], notTunnel], layout: { "line-join": "round" },
      paint: { "line-color": P.ballast, "line-width": M(3.8), "line-opacity": ["interpolate", ["linear"], ["zoom"], 16, 0, 16.8, mini ? 0.9 : 0.8],
        ...(mini ? { "line-blur": ["interpolate", ["linear"], ["zoom"], 16, 0.5, 20, 3] } : {}) } });
    // (the grass right over the map's own grass and parks, under the pitches, the water and an airport's paving: over
    // the streets it covered the aprons and taxiways where the tiles' grass reaches under them)
    for (const l of L) put(l, /^boden-(gras|wiese)$/.test(l.id) && map.getLayer("sport") ? "sport" : at);
    // the tracks above the streets (level crossings show their rails)
    const after = map.getLayersOrder();
    const top = after[after.indexOf("boden-schotter") + 1];
    for (const id of ["gleis", "gleis-schwellen", "schienen"]) if (map.getLayer(id)) map.moveLayer(id, top);
  }
  function groundImages() {
    const P = PAL[curLook];
    setImage("weg-kies", gravel(P, 3));
    setImage("belag-haupt", asphalt(P, P.asphalt.primary, 21));
    setImage("belag-strasse", asphalt(P, P.asphalt.secondary, 22));
    setImage("belag-gasse", asphalt(P, P.asphalt.minor, 23));
    // the plain paths: the pavement's colour, the cycle path's red
    const plain = (col) => { const c = canvas(4, 16), g = c.getContext("2d"); g.fillStyle = col; g.fillRect(0, 0, 4, 16); g.fillStyle = "rgba(0,0,0,0.07)"; g.fillRect(0, 0, 4, 1); g.fillRect(0, 15, 4, 1); return { data: g.getImageData(0, 0, 4, 16), pixelRatio: 1 }; };
    setImage("weg-geh", plain(P.walk));
    setImage("weg-rad", plain(P.bike));
    setImage("str-pflaster", slabs(P));
  }
  // the rails' colours per look: Wiener Linien grooved rails in the street, ÖBB concrete sleepers on ballast
  // (wooden ones on narrow gauge and sidings); Miniatur as a model railway
  // the tram tracks once: where the Öffis' own tram tracks are drawn (in Wien, "bim-schiene" from the lines the trams
  // run on, which the ridden tram follows), the tiles' tram tracks there step aside; the other cities keep the tiles'
  let railFilter = null;
  function trams() {
    if (!map.getLayer("schienen")) return;
    railFilter ??= map.getFilter("schienen");
    const f = on && bimRails() ? ["all", railFilter, ["!", ["all", ["==", ["get", "subclass"], "tram"], ["<", ["distance", { type: "Point", coordinates: WIEN }], 20000]]]] : railFilter;
    for (const id of ["schienen", "boden-schienenkopf"]) if (map.getLayer(id) && JSON.stringify(map.getFilter(id)) !== JSON.stringify(f)) map.setFilter(id, f);
  }
  function rails() {
    const P = PAL[curLook];
    const paint = (id, prop, v) => { if (map.getLayer(id)) map.setPaintProperty(id, prop, v); };
    // (a crossover is part of the main tracks it links, on their concrete sleepers: in wood it showed in a station's
    // throat as a loose brown piece laid over them)
    paint("gleis-schwellen", "line-color", ["case", ["any", ["==", ["get", "subclass"], "narrow_gauge"], ["in", ["get", "service"], ["literal", ["siding", "yard", "spur"]]]], P.sleeperWood, P.sleeper]);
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
  const lidBase = (x) => ["max", x.b, ["-", x.h, facadesOnly() ? 0.30 : LID]];
  // End patterned walls on exact whole 4 m storeys (with 0.38 m allowance for the top cornice band) and close the
  // remaining 0..3.6 m up to the roof with a clean plaster parapet (Attika) so no top window is ever sliced in half!
  const wholeTop = (top) => ["max", ["min", EG, top], ["min", top, ["*", 4, ["floor", ["/", ["+", top, 0.38], 4]]]]];
  function attikaColor(style, tone) {
    const H = PAL[curLook].houses;
    const alt = H.altbau;
    return ["match", style,
      "altbau", ["match", tone, 0, shade(alt[0].wall, 0.92), 1, shade(alt[1 % alt.length].wall, 0.92), 2, shade(alt[2 % alt.length].wall, 0.92), shade(alt[3 % alt.length].wall, 0.92)],
      "gb20", shade(H.gb20[0].wall, 0.92),
      "nach", shade(H.nach[0].wall, 0.92),
      "glas", H.glas[0].spandrel,
      "tirol", shade(H.tirol[0].wall, 0.92),
      shade(H.land[0].wall, 0.92)];
  }
  function facades(want) {
    houseList();
    const mini = curLook !== "spiel", real = facadesOnly();
    for (const x of houses) {
      const eg = x.id + "-eg", lid = x.id + "-deckel", att = x.id + "-attika";
      if (!want) {
        map.setPaintProperty(x.id, "fill-extrusion-pattern", undefined);
        map.setPaintProperty(x.id, "fill-extrusion-base", x.b);
        // (Miniatur keeps the height its lids need)
        if (!mini) map.setPaintProperty(x.id, "fill-extrusion-height", x.h);
        for (const id of [eg, lid, att]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
        continue;
      }
      const { style, tone, d10 } = styleOf(x.h, curLook, zone);
      const top = lidBase(x), patTop = real ? wholeTop(top) : top;
      map.setPaintProperty(x.id, "fill-extrusion-pattern", ["concat", "fas-", style, "-", ["to-string", tone]]);
      map.setPaintProperty(x.id, "fill-extrusion-base", ["min", ["max", x.b, EG], patTop]);
      if (!mini || real) map.setPaintProperty(x.id, "fill-extrusion-height", patTop);
      // the ground floor: the Altbau's own band (shops mostly, inside the Gürtel even more), the others go on as above
      const egImage = ["case", ["==", style, "altbau"], ["case", ["<", d10, zone === "guertel" ? 7 : 5], "eg-laden", "eg-tor"],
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
      map.setPaintProperty(eg, "fill-extrusion-height", ["min", EG, patTop]);
      map.setLayoutProperty(eg, "visibility", "visible");
      // clean solid plaster parapet / Attika closing the gap between whole storeys and the roof lid in Realistisch
      if (real) {
        if (!map.getLayer(att)) {
          const L = map.getLayer(x.id);
          map.addLayer({ id: att, type: "fill-extrusion", source: L.source, ...(L.sourceLayer ? { "source-layer": L.sourceLayer } : {}), minzoom: 14,
            paint: { "fill-extrusion-vertical-gradient": true } }, order[order.indexOf(x.id) + 1]);
          added.add(att);
        }
        map.setPaintProperty(att, "fill-extrusion-color", attikaColor(style, tone));
        map.setPaintProperty(att, "fill-extrusion-base", patTop);
        map.setPaintProperty(att, "fill-extrusion-height", top);
        map.setLayoutProperty(att, "visibility", "visible");
      } else if (map.getLayer(att)) map.setLayoutProperty(att, "visibility", "none");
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
    const real = facadesOnly();
    for (const x of houses) {
      if (!map.getLayer(x.id)) continue;
      const f = map.getFilter(x.id), vis = map.getLayoutProperty(x.id, "visibility") || "visible";
      const own = [[x.id + "-eg", ["<", x.b, EG - 0.1]]];
      if (real) own.push([x.id + "-attika", null]);
      if (curLook === "spiel") own.push([x.id + "-deckel", null]);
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

  // the facades stay permanently on across all 3D zoom levels in Realistisch (zero loading/unloading while zooming!)
  function wantFacades() {
    if (lowPower()) return false;
    if (facadesOnly()) return true;
    const z = map.getZoom();
    return facadesOn ? z >= FACADES_OFF : z >= FACADES_FROM;
  }
  function updateFacades() {
    if (!on) return;
    const want = wantFacades();
    if (want === facadesOn) { if (want) sync(); return; }
    facadesOn = want;
    if (want) zoomImages(true);
    facades(want);
  }
  let lastMove = 0;
  const onZoom = () => { if (on) zoomImages(false); };
  const onMoveEnd = () => {
    if (!on) return;
    zoomImages(false);
    if (wantFacades() !== facadesOn) updateFacades();
    // throttle zone/sync/crossings checks when a follow camera fires moveend every frame (60 fps tram rides)
    const now = performance.now();
    if (now - lastMove < 350) return;
    lastMove = now;
    // (into another zone: the streets' markings and the houses' styles of that zone)
    const zn = here();
    if (zn !== zone) {
      zone = zn;
      if (facadesOn) facades(true);
    }
    updateFacades(); crossings();
  };
  const onStyle = () => { if (on) { hookZoomHistory(); houseList(); if (facadesOn && houses.some((x) => !map.getLayer(x.id + "-eg"))) facades(true); else sync(); } };

  return {
    // (again whenever the look or the power setting changes)
    apply() {
      const L = look(), T = tier();
      palOf(L);
      if (on && L === curLook && T === curTier) { hookZoomHistory(); updateFacades(); return; }
      // (the houses given back under the new look's rules: Miniatur, switched on just before, owns their height)
      curLook = L; curTier = T; z0 = -1; zone = here();
      if (on) { if (facadesOn) { facades(false); facadesOn = false; } removeAll(); oldStreets(false); }
      on = true;
      hookZoomHistory();
      facadesOn = wantFacades();
      if (!facadesOnly()) {
        groundImages();
        zoomImages(true);
        groundLayers();
        rails();
        oldStreets(true);
        trams();
      } else {
        zoomImages(true);
      }
      if (facadesOn) facades(true);
      prewarmCache(curLook);
      map.off("zoom", onZoom); map.off("moveend", onMoveEnd); map.off("styledata", onStyle);
      map.on("zoom", onZoom); map.on("moveend", onMoveEnd); map.on("styledata", onStyle);
      if (!facadesOnly()) crossings();
    },
    // all of it put away, the map as before (apply brings it back)
    off() {
      if (!on) return;
      unhookZoomHistory();
      if (facadesOn) { facades(false); facadesOn = false; }
      const wasOnly = facadesOnly();
      on = false;
      if (!wasOnly) trams();
      removeAll();
      if (!wasOnly) oldStreets(false);
      map.off("zoom", onZoom); map.off("moveend", onMoveEnd); map.off("styledata", onStyle);
      on = false; curLook = null;
    },
    // (the Öffis' tram tracks came or went)
    trams,
    get facades() { return facadesOn; },
    get level() { return z0; },
    get zone() { return zone; },
  };
}

// for the Bogen page and the tests: the pictures as canvases (the street sections, the facade cells, the fills)
export function swatches(look) {
  const P = PAL[look], out = {};
  for (const [n, img] of [["weg-kies", gravel(P, 3)], ["str-pflaster", slabs(P)], ["belag-strasse", asphalt(P, P.asphalt.secondary, 22)]]) { const c = canvas(img.data.width, img.data.height); c.getContext("2d").putImageData(img.data, 0, 0); out[n] = c; }
  for (const [style, tones] of Object.entries(P.houses)) tones.forEach((t, i) => {
    out[`fas-${style}-${i}`] = DRAW[style](256, t);
    if (style === "altbau" && i === 0) for (const kind of ["laden", "tor"]) out[`eg-${kind}`] = altbauEG(512, 256, { ...t, wall: P.sockel }, kind);
  });
  out.setts = setts(P); out.grass = grass(P);
  return out;
}
