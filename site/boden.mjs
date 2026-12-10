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

// Realistisch (site/realistisch.mjs): authentic Viennese sandstone, ochre, brick, Jugendstil, limestone, terracotta and
// modern infill tones that harmonize with real aerial orthophoto roofs while giving every street rich architectural variety
PAL.real = { ...PAL.mini,
  asphalt: { motorway: "#55575A", trunk: "#57595C", primary: "#595B5E", secondary: "#5D5F62", tertiary: "#606265", minor: "#646668", service: "#696B6D" },
  mark: "#E9E7DF", kerb: "#B9B6AE", walk: "#A3A09A", bike: "#8E5A52", platform: "#A5A29B", cobble: "#8B8780", cobbleJoint: "#6E6A64", cobbleHi: "#9E9A92",
  sockel: "#C9C0B0", zebra: "#E9E7DF", ballast: "#7C7872", sleeper: "#9C968B", rail: "#3E4046", tramGroove: "#2E3034",
  houses: {
    altbau: [
      // 0: Gründerzeit Klassisch (Schönbrunner Ocker + Dreiecksgiebel)
      { arch: "gruender", wall: "#DCC699", stuck: "#EFE6D2", glass: "#42505E", frame: "#EDE8DD", stone: "#A29B90", shop: "#2F3944", shopFrame: "#4C342B", sign: "#5B2D28", awning: "#6E332C", gate: "#5D422E" },
      // 1: Ringstraßen-Historismus (Kalkstein Warmgrau + Quaderputz + Rundbogen)
      { arch: "historis", wall: "#CFC9BC", stuck: "#E6E1D5", glass: "#3F4C5A", frame: "#3A3F47", stone: "#999389", shop: "#303A45", shopFrame: "#2B4034", sign: "#2F4639", awning: "#2D473A", gate: "#4A3A2E" },
      // 2: Wiener Jugendstil / Secession (Elfenbein + Salbeigrün/Gold-Streifen)
      { arch: "jugend", wall: "#E4DFD2", stuck: "#F3EFE5", accent: "#6F826E", gold: "#B89E68", glass: "#455362", frame: "#EFECE4", stone: "#A49E94", shop: "#2F3843", shopFrame: "#3A443E", sign: "#4A564E", awning: "#4E5F50", gate: "#4E4234" },
      // 3: Biedermeier / Spittelberg (Terrakotta-Ocker + grüne Fensterläden)
      { arch: "bieder", wall: "#D2AC92", stuck: "#ECE0D4", shutter: "#3F5847", glass: "#424F5D", frame: "#EFEAE0", stone: "#9D958B", shop: "#313A45", shopFrame: "#49372C", sign: "#573B2D", awning: "#5A3829", gate: "#543B29" },
      // 4: Spätgründerzeit mit Schmiedeeisen-Balkonen (Taubengrau-Sand)
      { arch: "balkon", wall: "#C4C2BA", stuck: "#E2DFD7", iron: "#32363C", glass: "#404E5C", frame: "#E8E5DC", stone: "#949088", shop: "#2E3843", shopFrame: "#353B44", sign: "#3D444E", awning: "#3E4856", gate: "#453B34" },
      // 5: Wiener Rohziegel / Klinker-Altbau (Gedämpfter Backstein + Sandstein)
      { arch: "klinker", wall: "#A86E58", mortar: "#948474", stuck: "#DCD3C2", glass: "#3E4A57", frame: "#EAE5DA", stone: "#9B9186", shop: "#2E3742", shopFrame: "#3F3530", sign: "#4A3B34", awning: "#4C372E", gate: "#4E382A" },
      // 6: Moderner Lückenbau / Dachgeschoß-Infill (Warmweiß + Anthrazit)
      { arch: "modern", wall: "#DEDCD5", stuck: "#C8C5BC", iron: "#3B4046", glass: "#3B4B5B", frame: "#383D43", stone: "#8F8D88", shop: "#323D48", shopFrame: "#35393F", sign: "#3C4148", awning: "#434952", gate: "#3B3F45" },
      // 7: Palais / Neobarock (Cremegold + kannelierte Pilaster + Bronze)
      { arch: "palais", wall: "#E2D5BC", stuck: "#F2EADF", accent: "#C6B89E", glass: "#3F4B58", frame: "#574B3E", stone: "#A79E90", shop: "#303944", shopFrame: "#46392E", sign: "#524132", awning: "#544130", gate: "#553E2C" },
    ],
    gb20: [
      { arch: "karlmarx", wall: "#D2BA98", accent: "#9F4F3E", glass: "#455260", frame: "#ECE7DC" },
      { arch: "klinker", wall: "#CBB89E", accent: "#834A3C", mortar: "#9C8D7E", glass: "#43505E", frame: "#EAE5DA" },
      { arch: "gruen30", wall: "#C7C4BB", accent: "#435B4D", glass: "#44515F", frame: "#ECEAE2" },
    ],
    nach: [
      { arch: "loggia60", wall: "#D6D3CB", panel: "#B6B0A4", glass: "#465463", frame: "#E8E4DC", loggia: "#615D57" },
      { arch: "platte70", wall: "#CEC1AC", panel: "#9D907F", glass: "#43505E", frame: "#4A4540", loggia: "#5C564E" },
      { arch: "pastell90", wall: "#D6C1B2", panel: "#B09A8C", glass: "#455362", frame: "#EDE8E0", loggia: "#695E57" },
      { arch: "neubau20", wall: "#DCDAD3", panel: "#494E54", wood: "#A87E56", glass: "#3C4C5C", frame: "#3A3F45", loggia: "#56595E" },
    ],
    glas: [
      { arch: "teal", glass: "#527389", glassHi: "#8EB0C4", frame: "#C4CDD3", spandrel: "#445765" },
      { arch: "bronze", glass: "#3E4750", glassHi: "#6D7984", frame: "#8B7A66", spandrel: "#343B42" },
      { arch: "raster", glass: "#6B8292", glassHi: "#9FB5C4", frame: "#D2CFC7", spandrel: "#B5B1A7" },
    ],
    land: [
      { wall: "#E8E4DA", plinth: "#A29C92", glass: "#465361", frame: "#EEEAE0", shutter: "#4A6D44" },
      { wall: "#DFD1A8", plinth: "#A29C92", glass: "#465361", frame: "#EEEAE0", shutter: "#6E4D34" },
      { wall: "#D8D6CF", plinth: "#96928A", glass: "#465361", frame: "#EEEAE0", shutter: "#4B5D6B" },
    ],
    tirol: [
      { wall: "#EBE7DE", plinth: "#A29C92", glass: "#465361", frame: "#EEEAE0", shutter: "#4A6D44", paint: "#CCB087", wood: "#7C5434", woodDark: "#5F3E26", flower: "#C5443C" },
      { wall: "#E5DBC6", plinth: "#9C968B", glass: "#465361", frame: "#EEEAE0", shutter: "#5E4735", paint: "#C8A67A", wood: "#8D633D", woodDark: "#69482A", flower: "#C95268" },
    ],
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
  // Dusk/night glow level (0 by day -> 1 at night) so ALL building styles show varied warm lit interior windows!
  if (base === "real" && f <= 0.65) {
    const glow = Math.min(1, (0.70 - f) / 0.45);
    P._night = glow;
    const mixH = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
    for (const a of P.houses?.altbau || []) a.shop = mixH(a.shop, "#D8A458", 0.78 * glow);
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
  // (the tiles' ids end in a 0: hash with prime multiplier + height so adjacent OSM parcels vary independently!)
  const rawId = ["floor", ["/", ["abs", ["to-number", ["id"], 0]], 10]];
  const id = ["%", rawId, 1000];
  const mix = ["%", ["+", ["*", ["%", rawId, 997], 37], ["floor", ["*", h, 3]]], 997];
  const d10 = ["%", mix, 10], d20 = ["%", mix, 20];
  const style = {
    guertel: ["case",
      [">=", h, 40], "glas",
      ["all", [">=", h, 28], ["==", d20, 19]], "glas",
      ["all", ["<", d20, 3], [">=", h, 10], ["<", h, 32]], "nach",
      ["all", ["==", d20, 3], [">=", h, 11], ["<", h, 28]], "gb20",
      "altbau"],
    wien: ["case", [">=", h, 34], "glas", ["<", h, 8.5], "land", ["<", d10, 4], "altbau", ["<", d10, 7], "gb20", "nach"],
    stadt: ["case", [">=", h, 30], "glas", ["all", ["==", d10, 0], [">=", h, 12]], "nach", [">=", h, 7], "altbau", "land"],
    west: ["case", [">=", h, 30], "glas", [">=", h, 13], "nach", "tirol"],
    land: ["case", [">=", h, 30], "glas", [">=", h, 13], "nach", "land"],
    ausland: ["case", [">=", h, 30], "glas", ["<", h, 8.5], "land", ["<", d10, 5], "altbau", ["<", d10, 8], "nach", "gb20"],
  }[zone];
  const tFor = (s) => {
    const n = PAL[look].houses[s].length;
    return n <= 1 ? 0 : ["%", ["floor", ["/", mix, 7]], n];
  };
  const tone = ["match", style,
    "altbau", tFor("altbau"),
    "gb20", tFor("gb20"),
    "nach", tFor("nach"),
    "glas", tFor("glas"),
    "land", tFor("land"),
    "tirol", tFor("tirol"),
    0];
  return { style, tone, id, d10, mix };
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
// Varied interior room glow palette for dusk/night windows (2300K amber, 2700K gold, 3000K cream, dim hallway, occasional cool TV/desk lamp)
const WARM_ROOMS = ["#E8B660", "#D49240", "#F2D494", "#B87E3C", "#E2A652", "#9AB0C6", "#DDA04E"];
function boxWindow(r, x0, z0, x1, z1, t, transom = true, g = null, X = 0, Y = 0, S = 0, lit = 0, seed = 0) {
  r(x0, z0, x1, z1, t.frame);
  const f = Math.min(0.07, (x1 - x0) * 0.08), mid = (x0 + x1) / 2, tz = z0 + (z1 - z0) * 0.74;
  if (lit > 0.05) {
    const pick = Math.abs(Math.imul(seed | 1, 2654435761) >>> 24);
    // ~10% subtle cool-white/TV glow, ~90% varied warm tungsten/amber interior light
    const roomCol = (pick % 11 === 0) ? WARM_ROOMS[5] : WARM_ROOMS[pick % 5];
    const k = Math.min(1, lit);
    const blind = (pick % 3 === 0); // 1/3 of lit rooms have a half-drawn blind/curtain at top
    if (g && X && Y && S) {
      const gx = (x0 + f) * X, gy = S - (z1 - f) * Y, gw = (x1 - x0 - 2 * f) * X, gh = (z1 - z0 - 2 * f) * Y;
      const gr = g.createLinearGradient(0, gy, 0, gy + gh);
      if (blind) {
        gr.addColorStop(0, shade(roomCol, 0.42 * k + 0.14));
        gr.addColorStop(0.42, shade(roomCol, 0.56 * k + 0.14));
        gr.addColorStop(0.46, shade(roomCol, 0.94 * k + 0.12));
        gr.addColorStop(1, shade(roomCol, 0.72 * k + 0.14));
      } else {
        gr.addColorStop(0, shade(roomCol, 0.74 * k + 0.20));
        gr.addColorStop(0.38, shade(roomCol, 0.98 * k + 0.12));
        gr.addColorStop(1, shade(roomCol, 0.68 * k + 0.16));
      }
      g.fillStyle = gr; g.fillRect(gx, gy, gw, gh);
    } else {
      r(x0 + f, z0 + f, x1 - f, z1 - f, shade(roomCol, 0.85 * k + 0.15));
    }
    const darkMull = shade(t.frame, 0.45);
    r(mid - f / 2, z0, mid + f / 2, transom ? tz : z1, darkMull);
    if (transom) r(x0, tz - f / 2, x1, tz + f / 2, darkMull);
    return;
  }
  if (g && X && Y && S) {
    const gx = (x0 + f) * X, gy = S - (z1 - f) * Y, gw = (x1 - x0 - 2 * f) * X, gh = (z1 - z0 - 2 * f) * Y;
    const gr = g.createLinearGradient(0, gy, 0, gy + gh);
    gr.addColorStop(0, shade(t.glass, 1.24));
    gr.addColorStop(0.42, shade(t.glass, 1.06));
    gr.addColorStop(0.56, shade(t.glass, 0.86));
    gr.addColorStop(1, shade(t.glass, 0.72));
    g.fillStyle = gr;
    g.fillRect(gx, gy, gw, gh);
    g.fillStyle = "rgba(255,255,255,0.09)";
    g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + gw * 0.65, gy); g.lineTo(gx, gy + gh * 0.48); g.closePath(); g.fill();
  } else {
    r(x0 + f, z0 + f, x1 - f, z1 - f, t.glass);
    r(x0 + f, z0 + (z1 - z0) * 0.5, x1 - f, z1 - f, shade(t.glass, 1.15));
  }
  r(x0 + f, z1 - f - 0.11, x1 - f, z1 - f, shade(t.glass, 0.62));
  r(x0 + f, z0 + f, x0 + f + 0.06, z1 - f, shade(t.glass, 0.74));
  r(mid - f / 2, z0, mid + f / 2, transom ? tz : z1, t.frame);
  if (transom) r(x0, tz - f / 2, x1, tz + f / 2, t.frame);
}

// Soft band-limited mineral plaster/stucco variation (broad painterly washes: breaks CAD flatness with zero moiré)
function plasterTex(g, S, seed, alpha = 0.04) {
  const rand = rng(seed);
  for (let k = 0; k < 28; k++) {
    const x = rand() * S, y = rand() * S, rx = S * (0.06 + rand() * 0.14), ry = S * (0.04 + rand() * 0.10);
    const col = rand() < 0.5 ? "255,250,240" : "25,20,16";
    const gr = g.createRadialGradient(x, y, 0, x, y, rx);
    gr.addColorStop(0, `rgba(${col},${(alpha * (0.6 + rand() * 0.8)).toFixed(3)})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      g.beginPath(); g.ellipse(x + dx, y + dy, rx, ry, 0, 0, Math.PI * 2); g.fill();
    }
  }
}
// Authentic Viennese Klinker / Rohziegel running-bond brickwork (soft contrast so it never shimmers from afar)
function brickTex(g, S, wm, hm, baseCol, mortarCol, seed) {
  const X = S / wm, Y = S / hm, rand = rng(seed);
  g.fillStyle = mortarCol; g.fillRect(0, 0, S, S);
  const bh = 0.125, bw = 0.36, m = 0.018;
  const rows = Math.round(hm / bh), cols = Math.round(wm / bw);
  for (let row = 0; row < rows; row++) {
    const off = (row & 1) ? bw * 0.5 : 0, z0 = row * bh;
    for (let col = -1; col <= cols; col++) {
      const x0 = col * bw + off, k = 0.88 + rand() * 0.22;
      g.fillStyle = shade(baseCol, k);
      g.fillRect((x0 + m) * X, S - (z0 + bh - m) * Y, (bw - m * 2) * X, (bh - m * 2) * Y);
    }
  }
}
// the Altbau: 4 bays x 4 storeys (12.72 m x 16 m = 16 independent windows!) across 8 Viennese archetypes,
// with organic irregular apartment light clusters (dark floors, paired living rooms, dim kitchens, blinds) — zero checkerboard!
const ALTBAU_LIT = [
  [0.92, 0.74, 0, 0,   0, 0, 0.48, 0,   0, 0.88, 0.82, 0,   0.42, 0, 0, 0.90],
  [0, 0, 0.84, 0.66,   0.95, 0, 0, 0,   0, 0, 0, 0.52,      0.78, 0.92, 0, 0],
  [0.54, 0, 0, 0.88,   0, 0.90, 0.72, 0, 0, 0, 0.44, 0,     0, 0, 0.86, 0],
  [0, 0.82, 0, 0,      0, 0, 0.94, 0.68, 0.86, 0, 0, 0,     0, 0.46, 0, 0.84],
  [0.86, 0, 0, 0.44,   0, 0, 0, 0.92,   0.74, 0.90, 0, 0,   0, 0, 0.62, 0],
  [0, 0.48, 0.92, 0,   0.80, 0, 0, 0,   0, 0, 0.88, 0.64,   0, 0, 0, 0.42],
  [0, 0, 0, 0.86,      0.94, 0.76, 0, 0, 0, 0.50, 0, 0.82,  0.88, 0, 0, 0],
  [0.78, 0.90, 0, 0,   0, 0, 0.58, 0,   0, 0, 0, 0.92,      0, 0.84, 0.46, 0],
];
function altbau(S, t, night = 0, toneIdx = 0) {
  const W = 12.72, H = 16;
  const { c, g, X, Y, r } = cell(S, W, H);
  const arch = t.arch || "gruender";
  const pat = ALTBAU_LIT[toneIdx % ALTBAU_LIT.length];
  // Base wall material (exposed brick for klinker, mineral plaster gradient + texture for all others)
  if (arch === "klinker") {
    brickTex(g, S, W, H, t.wall, t.mortar || shade(t.wall, 0.78), 101 + toneIdx * 17);
  } else {
    for (let row = 0; row < 4; row++) {
      const z0 = row * 4, yTop = S - (z0 + 4) * Y, hPx = 4 * Y;
      const wallGrad = g.createLinearGradient(0, yTop, 0, yTop + hPx);
      wallGrad.addColorStop(0, shade(t.wall, 0.96));
      wallGrad.addColorStop(0.5, t.wall);
      wallGrad.addColorStop(1, shade(t.wall, 1.03));
      g.fillStyle = wallGrad; g.fillRect(0, yTop, S, hPx);
    }
    plasterTex(g, S, 31 + toneIdx * 29, arch === "modern" ? 0.025 : 0.045);
  }
  for (let row = 0; row < 4; row++) {
    const z0 = row * 4, yTop = S - (z0 + 4) * Y, hPx = 4 * Y;
    // Soft ambient occlusion under floor cornice
    const ao = g.createLinearGradient(0, yTop, 0, yTop + hPx * 0.16);
    ao.addColorStop(0, "rgba(15,18,24,0.19)"); ao.addColorStop(1, "rgba(15,18,24,0)");
    g.fillStyle = ao; g.fillRect(0, yTop, S, hPx * 0.16);
    // Horizontal rustication / Quaderputz for Ringstraßen-Historismus
    if (arch === "historis") {
      for (let q = 0.48; q < 3.6; q += 0.44) {
        r(0, z0 + q, W, z0 + q + 0.035, shade(t.wall, 0.78));
        r(0, z0 + q + 0.035, W, z0 + q + 0.065, shade(t.wall, 1.05));
      }
    }
    // Vertical Secessionist pilasters & frieze for Wiener Jugendstil
    if (arch === "jugend") {
      const acc = t.accent || shade(t.wall, 0.85), gld = t.gold || t.stuck;
      for (const px of [0, 3.06, 6.24, 9.42, 12.60]) r(px, z0 + 0.2, px + 0.12, z0 + 3.7, acc);
      r(0, z0 + 3.68, W, z0 + 3.84, acc);
      for (let fx = 0.18; fx < W - 0.16; fx += 0.36) r(fx, z0 + 3.72, fx + 0.14, z0 + 3.80, gld);
    }
    // Fluted classical pilasters for Palais / Neobarock
    if (arch === "palais") {
      const pil = t.accent || shade(t.wall, 0.90);
      for (const px of [0.02, 2.98, 6.16, 9.34, 12.50]) {
        r(px, z0 + 0.24, px + 0.20, z0 + 3.72, t.stuck);
        r(px + 0.04, z0 + 0.32, px + 0.07, z0 + 3.64, pil);
        r(px + 0.12, z0 + 0.32, px + 0.15, z0 + 3.64, pil);
        r(px - 0.04, z0 + 3.64, px + 0.24, z0 + 3.78, t.stuck);
      }
    }
    // Floor stringcourse / Gesims (minimal flush reveal for modern infill, profiled stucco for historic)
    if (arch === "modern") {
      r(0, z0 + 3.92, W, z0 + 4.0, shade(t.wall, 0.86));
      r(0, z0, W, z0 + 0.08, shade(t.wall, 0.90));
    } else {
      r(0, z0 + 3.92, W, z0 + 4, shade(t.wall, 0.72));
      r(0, z0, W, z0 + 0.22, t.stuck);
      r(0, z0 + 0.22, W, z0 + 0.28, shade(t.wall, 0.82));
    }
    // Four architectural bays per storey
    for (let col = 0; col < 4; col++) {
      const cx = 1.59 + col * 3.18;
      const lit = night * pat[row * 4 + col];
      const wSeed = toneIdx * 37 + row * 11 + col * 5 + 3;
      if (arch === "modern") {
        // Contemporary infill: wide charcoal floor-to-ceiling French windows + dark metal Juliet railing
        const wide = (col % 2 === 0), w0 = wide ? cx - 0.92 : cx - 0.78, w1 = wide ? cx + 0.92 : cx + 0.78;
        r(w0 - 0.06, z0 + 0.34, w1 + 0.06, z0 + 3.42, shade(t.wall, 0.74));
        boxWindow(r, w0, z0 + 0.42, w1, z0 + 3.36, t, false, g, X, Y, S, lit, wSeed);
        const ir = t.iron || "#383D43";
        r(w0 - 0.04, z0 + 1.24, w1 + 0.04, z0 + 1.32, ir);
        for (let bx = w0; bx <= w1; bx += 0.22) r(bx, z0 + 0.42, bx + 0.035, z0 + 1.26, ir);
      } else if (arch === "bieder") {
        // Biedermeier: understated sill + dark bottle-green louvered wooden shutters flanking sleeker windows
        const sh = t.shutter || "#3F5847";
        r(cx - 0.56, z0 + 0.88, cx + 0.56, z0 + 0.98, lit > 0.2 ? shade("#D6AA62", 0.55) : t.stuck);
        for (const [sx0, sx1] of [[cx - 0.96, cx - 0.50], [cx + 0.50, cx + 0.96]]) {
          r(sx0, z0 + 1.00, sx1, z0 + 3.18, sh);
          r(sx0, z0 + 1.00, sx0 + 0.04, z0 + 3.18, shade(sh, 0.72));
          for (let lz = 1.12; lz < 3.10; lz += 0.16) r(sx0 + 0.06, z0 + lz, sx1 - 0.06, z0 + lz + 0.04, shade(sh, 0.78));
        }
        r(cx - 0.50, z0 + 0.98, cx + 0.50, z0 + 3.24, t.stuck);
        boxWindow(r, cx - 0.44, z0 + 1.04, cx + 0.44, z0 + 3.18, t, true, g, X, Y, S, lit, wSeed);
        r(cx - 0.58, z0 + 3.24, cx + 0.58, z0 + 3.36, t.stuck);
      } else if (arch === "historis") {
        // Ringstraße Historismus: arched window head with stone keystone + recessed iron rail
        r(cx - 0.66, z0 + 0.82, cx + 0.66, z0 + 0.96, lit > 0.2 ? shade("#D6AA62", 0.55) : t.stuck);
        r(cx - 0.62, z0 + 0.96, cx + 0.62, z0 + 2.86, t.stuck);
        g.fillStyle = t.stuck; g.beginPath();
        g.ellipse(cx * X, S - (z0 + 2.84) * Y, 0.62 * X, 0.58 * Y, 0, Math.PI, 0); g.fill();
        boxWindow(r, cx - 0.48, z0 + 1.02, cx + 0.48, z0 + 2.86, t, false, g, X, Y, S, lit, wSeed);
        const arcCol = WARM_ROOMS[Math.abs(Math.imul(wSeed, 2654435761) >>> 24) % 5];
        g.fillStyle = lit > 0.05 ? shade(arcCol, 0.78 * Math.min(1, lit) + 0.18) : shade(t.glass, 0.95);
        g.beginPath(); g.ellipse(cx * X, S - (z0 + 2.84) * Y, 0.44 * X, 0.42 * Y, 0, Math.PI, 0); g.fill();
        r(cx - 0.10, z0 + 3.28, cx + 0.10, z0 + 3.54, shade(t.stuck, 1.05));
        r(cx - 0.10, z0 + 3.26, cx + 0.10, z0 + 3.29, shade(t.wall, 0.72));
        r(cx - 0.50, z0 + 1.46, cx + 0.50, z0 + 1.52, t.frame);
        for (let bx = cx - 0.42; bx <= cx + 0.42; bx += 0.16) r(bx, z0 + 1.02, bx + 0.03, z0 + 1.48, t.frame);
      } else if (arch === "balkon") {
        // Spätgründerzeit with wrought-iron balcony on alternating bays!
        const hasBalc = (row + col) % 2 === 1;
        const ir = t.iron || "#32363C";
        r(cx - 0.66, z0 + 0.96, cx + 0.66, z0 + 3.36, t.stuck);
        boxWindow(r, cx - 0.48, z0 + (hasBalc ? 0.54 : 1.04), cx + 0.48, z0 + 3.28, t, true, g, X, Y, S, lit, wSeed);
        r(cx - 0.76, z0 + 3.28, cx + 0.76, z0 + 3.36, shade(t.wall, 0.68));
        r(cx - 0.78, z0 + 3.36, cx + 0.78, z0 + 3.56, t.stuck);
        if (hasBalc) {
          r(cx - 0.96, z0 + 0.24, cx + 0.96, z0 + 0.46, shade(t.wall, 0.62));
          r(cx - 0.98, z0 + 0.44, cx + 0.98, z0 + 0.62, t.stuck);
          r(cx - 0.86, z0 + 0.10, cx - 0.68, z0 + 0.44, shade(t.stuck, 0.86));
          r(cx + 0.68, z0 + 0.10, cx + 0.86, z0 + 0.44, shade(t.stuck, 0.86));
          r(cx - 0.96, z0 + 1.42, cx + 0.96, z0 + 1.50, ir);
          r(cx - 0.96, z0 + 0.62, cx + 0.96, z0 + 0.68, ir);
          for (let bx = cx - 0.92; bx <= cx + 0.92; bx += 0.15) r(bx, z0 + 0.64, bx + 0.035, z0 + 1.46, ir);
        } else {
          r(cx - 0.70, z0 + 0.84, cx + 0.70, z0 + 0.98, lit > 0.2 ? shade("#D6AA62", 0.55) : t.stuck);
        }
      } else if (arch === "klinker") {
        // Viennese Rohziegel / Klinker: sandstone quoins & heavy lintel framing windows against brick
        r(cx - 0.68, z0 + 0.82, cx + 0.68, z0 + 0.98, lit > 0.2 ? shade("#D6AA62", 0.55) : t.stuck);
        r(cx - 0.62, z0 + 0.98, cx + 0.62, z0 + 3.32, t.stuck);
        for (let qz = 1.08; qz < 3.16; qz += 0.48) {
          r(cx - 0.74, z0 + qz, cx - 0.62, z0 + qz + 0.22, t.stuck);
          r(cx + 0.62, z0 + qz, cx + 0.74, z0 + qz + 0.22, t.stuck);
        }
        boxWindow(r, cx - 0.48, z0 + 1.04, cx + 0.48, z0 + 3.24, t, true, g, X, Y, S, lit, wSeed);
        r(cx - 0.76, z0 + 3.28, cx + 0.76, z0 + 3.56, t.stuck);
        r(cx - 0.12, z0 + 3.28, cx + 0.12, z0 + 3.64, shade(t.stuck, 1.06));
      } else if (arch === "jugend") {
        // Jugendstil: tall clean surrounds + multi-pane upper transom grid + decorative sill medallion
        const acc = t.accent || shade(t.wall, 0.85);
        r(cx - 0.60, z0 + 0.40, cx + 0.60, z0 + 0.76, acc);
        r(cx - 0.48, z0 + 0.48, cx + 0.48, z0 + 0.68, t.stuck);
        r(cx - 0.66, z0 + 0.84, cx + 0.66, z0 + 0.98, lit > 0.2 ? shade("#D6AA62", 0.55) : t.stuck);
        r(cx - 0.60, z0 + 0.98, cx + 0.60, z0 + 3.36, t.stuck);
        boxWindow(r, cx - 0.50, z0 + 1.04, cx + 0.50, z0 + 3.28, t, true, g, X, Y, S, lit, wSeed);
        const mCol = lit > 0.05 ? shade(t.frame, 0.48) : t.frame;
        for (const mx of [cx - 0.25, cx, cx + 0.25]) r(mx - 0.025, z0 + 2.70, mx + 0.025, z0 + 3.26, mCol);
        r(cx - 0.72, z0 + 3.36, cx + 0.72, z0 + 3.52, acc);
      } else {
        // gruender (0) & palais (7): classic Viennese stucco pediments + triangular gable hood on Piano Nobile!
        r(cx - 0.56, z0 + 0.32, cx + 0.56, z0 + 0.82, shade(t.wall, 0.93));
        r(cx - 0.56, z0 + 0.32, cx + 0.56, z0 + 0.36, t.stuck);
        r(cx - 0.72, z0 + 0.78, cx + 0.72, z0 + 0.86, shade(t.wall, 0.76));
        r(cx - 0.72, z0 + 0.86, cx + 0.72, z0 + 0.98, lit > 0.2 ? shade("#D6AA62", 0.55) : t.stuck);
        r(cx - 0.66, z0 + 0.98, cx + 0.66, z0 + 3.34, t.stuck);
        r(cx - 0.66, z0 + 0.98, cx - 0.62, z0 + 3.34, shade(t.wall, 0.86));
        boxWindow(r, cx - 0.48, z0 + 1.04, cx + 0.48, z0 + 3.26, t, true, g, X, Y, S, lit, wSeed);
        if (lit <= 0.05) r(cx - 0.50, z0 + 1.04, cx + 0.50, z0 + 1.10, shade(t.glass, 0.72));
        r(cx - 0.78, z0 + 3.26, cx + 0.78, z0 + 3.34, shade(t.wall, 0.68));
        r(cx - 0.82, z0 + 3.34, cx + 0.82, z0 + 3.52, t.stuck);
        if (((row === 0 || row === 2) && arch === "gruender") || arch === "palais") {
          g.fillStyle = t.stuck;
          g.beginPath();
          g.moveTo((cx - 0.84) * X, S - (z0 + 3.50) * Y);
          g.lineTo(cx * X, S - (z0 + 3.84) * Y);
          g.lineTo((cx + 0.84) * X, S - (z0 + 3.50) * Y);
          g.closePath(); g.fill();
          g.strokeStyle = shade(t.wall, 0.76); g.lineWidth = Math.max(1, 0.05 * X); g.stroke();
        }
        r(cx - 0.74, z0 + 3.10, cx - 0.64, z0 + 3.34, t.stuck);
        r(cx + 0.64, z0 + 3.10, cx + 0.74, z0 + 3.34, t.stuck);
      }
    }
  }
  return c;
}
// the Altbau's ground floor, two bays (6.36 m) by 4 m: 4 varied street-level looks (coffeehouse with awning,
// green-stone boutique, warm sandstone carriage gate, dark slate portal) with glowing night shops & hall lamps
function altbauEG(Sw, Sh, t, kind, variant = 0, night = 0) {
  const c = canvas(Sw, Sh), g = c.getContext("2d"), X = Sw / 6.36, Y = Sh / 4;
  const r = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(x0 * X, Sh - z1 * Y, (x1 - x0) * X, (z1 - z0) * Y); };
  const base = variant === 1 ? shade(t.stone, 0.96) : shade(t.wall, 0.94);
  r(0, 0, 6.36, 4, base);
  plasterTex(g, Math.min(Sw, Sh), 71 + variant * 19, 0.035);
  for (let z = 0.72; z < 3.5; z += 0.44) {
    r(0, z, 6.36, z + 0.04, shade(base, 0.76));
    r(0, z + 0.04, 6.36, z + 0.075, shade(base, 1.04));
  }
  r(0, 0, 6.36, 0.44, shade(t.stone, variant === 1 ? 0.82 : 1.0));
  r(0, 0.44, 6.36, 0.49, shade(t.stone, 0.72));
  r(0, 3.53, 6.36, 3.62, shade(base, 0.68));
  r(0, 3.62, 6.36, 3.88, t.stuck);
  r(0, 3.88, 6.36, 4, shade(t.stuck, 0.86));
  if (kind === "laden") {
    for (const x0 of [0.22, 3.4]) {
      r(x0, 0.3, x0 + 2.74, 3.34, t.shopFrame);
      r(x0 + 0.12, 2.72, x0 + 2.62, 3.22, t.sign);
      r(x0 + 0.12, 2.66, x0 + 2.62, 2.72, shade(t.shopFrame, 0.65));
      const sx = (x0 + 0.12) * X, sy = Sh - 2.66 * Y, sw = 2.50 * X, sh = 2.24 * Y;
      const sg = g.createLinearGradient(0, sy, 0, sy + sh);
      sg.addColorStop(0, shade(t.shop, 0.88)); sg.addColorStop(0.55, shade(t.shop, 1.28)); sg.addColorStop(1, shade(t.shop, 0.74));
      g.fillStyle = sg; g.fillRect(sx, sy, sw, sh);
      g.fillStyle = night > 0.1 ? "rgba(255,214,138,0.24)" : "rgba(255,228,175,0.12)";
      g.fillRect(sx + sw * 0.12, sy + sh * 0.22, sw * 0.76, sh * 0.52);
      g.fillStyle = "rgba(255,255,255,0.10)";
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + sw * 0.55, sy); g.lineTo(sx, sy + sh * 0.55); g.closePath(); g.fill();
      r(x0 + 0.12, 0.42, x0 + 2.62, 0.62, t.shopFrame);
      // Variant 0: classic striped café/shop fabric awning (Markise)
      if (variant === 0 && t.awning) {
        r(x0 + 0.08, 2.40, x0 + 2.66, 2.72, t.awning);
        for (let ax = x0 + 0.24; ax < x0 + 2.60; ax += 0.34) r(ax, 2.40, ax + 0.14, 2.72, shade(t.stuck, 0.92));
        r(x0 + 0.08, 2.34, x0 + 2.66, 2.40, "rgba(15,15,18,0.34)");
      }
    }
    r(5.1, 0.3, 5.96, 2.6, t.shopFrame);
    r(5.2, 0.32, 5.86, 2.5, shade(t.shop, 1.08));
  } else {
    const wx = 1.59, litWin = night > 0.1 && variant === 1 ? 0.78 * night : 0;
    g.fillStyle = t.stuck; g.beginPath(); g.rect((wx - 0.72) * X, Sh - 2.75 * Y, 1.44 * X, 1.8 * Y); g.ellipse(wx * X, Sh - 2.75 * Y, 0.72 * X, 0.6 * Y, 0, Math.PI, 0); g.fill();
    g.fillStyle = litWin > 0 ? shade("#E5B460", 0.85) : t.glass; g.beginPath(); g.rect((wx - 0.56) * X, Sh - 2.75 * Y, 1.12 * X, 1.68 * Y); g.ellipse(wx * X, Sh - 2.75 * Y, 0.56 * X, 0.46 * Y, 0, Math.PI, 0); g.fill();
    r(wx - 0.035, 1.07, wx + 0.035, 3.2, t.frame);
    r(wx - 0.56, 2.2, wx + 0.56, 2.26, t.frame);
    const gx = 4.77;
    g.fillStyle = t.stuck; g.beginPath(); g.rect((gx - 1.25) * X, Sh - 2.45 * Y, 2.5 * X, 2.45 * Y); g.ellipse(gx * X, Sh - 2.45 * Y, 1.25 * X, 1.05 * Y, 0, Math.PI, 0); g.fill();
    g.fillStyle = t.gate; g.beginPath(); g.rect((gx - 1.05) * X, Sh - 2.45 * Y, 2.1 * X, 2.45 * Y); g.ellipse(gx * X, Sh - 2.45 * Y, 1.05 * X, 0.88 * Y, 0, Math.PI, 0); g.fill();
    // glass fanlight in the arch top (warm hallway lamp glow at night!)
    g.fillStyle = night > 0.1 ? shade("#E8B866", 0.82 * night + 0.18) : shade(t.glass, 0.9);
    g.beginPath(); g.ellipse(gx * X, Sh - 2.48 * Y, 0.88 * X, 0.68 * Y, 0, Math.PI, 0); g.fill();
    r(gx - 0.03, 0, gx + 0.03, 2.45, shade(t.gate, 0.58));
    for (const s of [-1, 1]) for (const [z0, z1] of [[0.25, 1.15], [1.35, 2.25]]) r(gx + s * 0.18 - (s < 0 ? 0.72 : 0), z0, gx + s * 0.18 + (s > 0 ? 0.72 : 0), z1, shade(t.gate, 0.80));
    r(gx - 1.05, 2.45, gx + 1.05, 2.52, shade(t.gate, 0.58));
  }
  return c;
}
// Irregular seeded night occupancy helper for multi-storey blocks (clustered apartments, dark floors, varied brightness)
function blockLit(seed, row, col) {
  const r = rng(seed + row * 97 + col * 31 + 11);
  const v = r();
  if (v < 0.64) return 0;
  return 0.40 + r() * 0.56;
}
// the Gemeindebau of the 1920s/30s: 16 m (6 storeys) by 4 bays across 3 Red Vienna archetypes (24 unique windows!)
function gb20(S, t, night = 0, toneIdx = 0) {
  const W = 12.72, H = 16;
  const { c, g, X, Y, r } = cell(S, W, H);
  const arch = t.arch || "karlmarx";
  r(0, 0, W, H, t.wall);
  plasterTex(g, S, 131 + toneIdx * 23, 0.04);
  for (let s = 0; s < 6; s++) {
    const z = s * 8 / 3;
    r(0, z, W, z + 0.12, shade(t.wall, 0.88));
    if (arch === "klinker") {
      r(0, z + 0.56, W, z + 0.90, t.accent);
      for (let bx = 0; bx < W; bx += 0.34) r(bx, z + 0.58, bx + 0.03, z + 0.88, shade(t.accent, 0.78));
    }
    for (let b = 0; b < 4; b++) {
      const cx = 1.59 + b * 3.18;
      const lit = night * blockLit(307 + toneIdx * 53, s, b);
      const wSeed = 307 + toneIdx * 53 + s * 13 + b * 7;
      if (arch === "gruen30") {
        r(cx - 0.72, z + 0.76, cx + 0.72, z + 2.38, t.accent);
        boxWindow(r, cx - 0.58, z + 0.88, cx + 0.58, z + 2.28, t, false, g, X, Y, S, lit, wSeed);
      } else {
        r(cx - 0.68, z + 0.78, cx + 0.68, z + 0.88, (b % 2) ? t.accent : shade(t.wall, 1.06));
        boxWindow(r, cx - 0.58, z + 0.88, cx + 0.58, z + 2.30, t, false, g, X, Y, S, lit, wSeed);
      }
    }
  }
  for (const px of [5.84, 12.20]) { r(px, 0, px + 0.52, H, t.accent); r(px, 0, px + 0.06, H, shade(t.accent, 0.74)); }
  return c;
}
// post-war & contemporary apartment buildings: 16 m (6 storeys) by 4 bays across 4 distinct eras (60s/70s/90s/2020s)
function nach(S, t, night = 0, toneIdx = 0) {
  const W = 12.72, H = 16;
  const { c, g, X, Y, r } = cell(S, W, H);
  const arch = t.arch || "loggia60";
  r(0, 0, W, H, t.wall);
  plasterTex(g, S, 181 + toneIdx * 19, 0.03);
  for (let s = 0; s < 6; s++) {
    const z = s * 8 / 3;
    for (let half = 0; half < 2; half++) {
      const ox = half * 6.36;
      const litL = night * blockLit(503 + toneIdx * 61, s, half * 2);
      const litR = night * blockLit(503 + toneIdx * 61, s, half * 2 + 1);
      const sL = 503 + toneIdx * 61 + s * 17 + half * 5, sR = sL + 3;
      if (arch === "neubau20") {
        r(ox, z + 2.52, ox + 6.36, z + 2.66, shade(t.wall, 0.86));
        r(ox + 0.28, z + 0.72, ox + 3.04, z + 2.36, t.panel);
        boxWindow(r, ox + 0.40, z + 0.84, ox + 2.92, z + 2.26, t, false, g, X, Y, S, litL, sL);
        r(ox + 3.46, z + 0.12, ox + 6.08, z + 2.46, t.wood || "#A87E56");
        r(ox + 4.12, z + 0.62, ox + 5.46, z + 2.26, litR > 0.05 ? shade("#E8B764", 0.85 * litR + 0.15) : shade(t.glass, 0.84));
        r(ox + 3.46, z + 0.12, ox + 6.08, z + 1.06, t.panel);
        r(ox + 3.46, z + 1.04, ox + 6.08, z + 1.12, shade(t.panel, 1.35));
      } else if (arch === "platte70") {
        r(ox, z + 2.48, ox + 6.36, z + 2.66, shade(t.wall, 0.82));
        r(ox + 0.32, z + 0.10, ox + 6.04, z + 0.96, t.panel);
        boxWindow(r, ox + 0.47, z + 1.02, ox + 2.71, z + 2.28, t, false, g, X, Y, S, litL, sL);
        boxWindow(r, ox + 3.65, z + 1.02, ox + 5.89, z + 2.28, t, false, g, X, Y, S, litR, sR);
        r(ox + 3.38, z + 0.94, ox + 6.12, z + 1.04, t.frame);
        for (let x = ox + 3.50; x < ox + 6.06; x += 0.28) r(x, z + 0.14, x + 0.05, z + 0.96, shade(t.panel, 0.78));
      } else if (arch === "pastell90") {
        r(ox, z, ox + 6.36, z + 0.10, shade(t.wall, 0.90));
        for (const [b, cx, l, ws] of [[0, ox + 1.59, litL, sL], [1, ox + 4.77, litR, sR]]) {
          r(cx - 0.96, z + 0.78, cx + 0.96, z + 2.34, shade(t.wall, 0.92));
          boxWindow(r, cx - 0.88, z + 0.84, cx - 0.06, z + 2.26, t, false, g, X, Y, S, l, ws);
          boxWindow(r, cx + 0.06, z + 0.84, cx + 0.88, z + 2.26, t, false, g, X, Y, S, l * 0.82, ws + 1);
          r(cx - 0.92, z + 1.24, cx + 0.92, z + 1.30, t.frame);
        }
      } else {
        const cx = ox + 1.59;
        r(cx - 0.85, z + 0.12, cx + 0.85, z + 0.86, t.panel);
        boxWindow(r, cx - 0.78, z + 0.9, cx + 0.78, z + 2.25, t, false, g, X, Y, S, litL, sL);
        r(ox + 3.5, z + 0.05, ox + 6.06, z + 2.5, t.loggia);
        r(ox + 4.2, z + 0.9, ox + 5.4, z + 2.25, litR > 0.05 ? shade("#E5B460", 0.82 * litR + 0.18) : shade(t.loggia, 0.8));
        r(ox + 3.5, z + 0.05, ox + 6.06, z + 1.05, t.panel);
        for (let x = ox + 3.62; x < ox + 6.0; x += 0.24) r(x, z + 0.12, x + 0.05, z + 1.0, shade(t.panel, 0.82));
        r(ox + 3.5, z + 1.0, ox + 6.06, z + 1.08, t.frame);
      }
    }
  }
  return c;
}
// glass offices: 4 bays x 4 storeys (12.72 m x 16 m) with realistic clustered late-night office floors!
const GLAS_LIT = [
  [0.86, 0.82, 0.74, 0,   0, 0, 0, 0,           0, 0.88, 0, 0.56,      0, 0, 0.80, 0.84],
  [0, 0, 0.78, 0.86,      0.84, 0.62, 0, 0,     0, 0, 0, 0,            0, 0.82, 0.86, 0],
  [0.72, 0, 0, 0,         0, 0.84, 0.88, 0.76,  0.54, 0, 0, 0.82,      0, 0, 0, 0],
];
function glas(S, t, night = 0, toneIdx = 0) {
  const W = 12.72, H = 16;
  const { c, g, X, Y, r } = cell(S, W, H);
  const arch = t.arch || "teal";
  const pat = GLAS_LIT[toneIdx % GLAS_LIT.length];
  r(0, 0, W, H, t.glass);
  for (let row = 0; row < 4; row++) {
    const z0 = row * 4, yTop = S - (z0 + 4) * Y, paneH = 3.05 * Y;
    const gr = g.createLinearGradient(0, yTop, 0, yTop + paneH);
    gr.addColorStop(0, shade(t.glassHi, 1.10)); gr.addColorStop(0.5, t.glass); gr.addColorStop(1, shade(t.glass, 0.78));
    g.fillStyle = gr; g.fillRect(0, yTop, S, paneH);
    for (let col = 0; col < 4; col++) {
      const lit = night * pat[row * 4 + col];
      if (lit > 0.05) {
        const bx = col * 3.18;
        const officeCol = (row + col * 2) % 3 === 0 ? "#EED49B" : "#DCE2CE";
        r(bx + 0.10, z0 + 1.02, bx + 3.08, z0 + 3.74, shade(officeCol, 0.76 * lit + 0.20));
      }
    }
    const sheen = g.createLinearGradient(0, yTop, S, yTop + paneH * 0.8);
    sheen.addColorStop(0, "rgba(255,255,255,0.12)"); sheen.addColorStop(0.45, "rgba(255,255,255,0.03)"); sheen.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = sheen; g.fillRect(0, yTop, S, paneH);
    r(0, z0, W, z0 + (arch === "raster" ? 1.08 : 0.94), t.spandrel);
    r(0, z0 + (arch === "raster" ? 1.04 : 0.90), W, z0 + (arch === "raster" ? 1.12 : 0.98), t.frame);
  }
  const mw = arch === "raster" ? 0.24 : arch === "bronze" ? 0.12 : 0.09;
  for (let x = 0; x < W - 0.1; x += 1.59) r(x, 0, x + mw, H, t.frame);
  return c;
}
// the country: 8 m by two bays; a grey plinth, two storeys of windows with shutters & warm night rooms, the gable over them
function land(S, t, night = 0, toneIdx = 0) {
  const { c, g, X, Y, r } = cell(S, 6.36, 8);
  r(0, 0, 6.36, 8, t.wall);
  plasterTex(g, S, 211 + toneIdx * 17, 0.035);
  r(0, 0, 6.36, 0.45, t.plinth);
  const zs = [0, 2.8], cxs = [1.59, 4.77];
  zs.forEach((z, row) => cxs.forEach((cx, col) => {
    const lit = night * (((row + col + toneIdx) % 2 === 0) ? 0.85 : 0);
    r(cx - 1.08, z + 0.92, cx - 0.56, z + 2.3, t.shutter);
    r(cx + 0.56, z + 0.92, cx + 1.08, z + 2.3, t.shutter);
    for (let k = 0; k < 6; k++) { r(cx - 1.06, z + 1.0 + k * 0.22, cx - 0.58, z + 1.04 + k * 0.22, shade(t.shutter, 0.8)); r(cx + 0.58, z + 1.0 + k * 0.22, cx + 1.06, z + 1.04 + k * 0.22, shade(t.shutter, 0.8)); }
    boxWindow(r, cx - 0.52, z + 0.95, cx + 0.52, z + 2.25, t, false, g, X, Y, S, lit);
  }));
  r(1.29, 6.5, 1.89, 7.3, t.frame);
  r(1.35, 6.56, 1.83, 7.24, night > 0.1 && toneIdx % 2 === 0 ? shade("#E5B460", 0.7 * night + 0.2) : t.glass);
  return c;
}
// Tyrol: masonry ground floor with painted window frames & shutters, wooden balcony with geraniums, warm night rooms
function tirol(S, t, night = 0, toneIdx = 0) {
  const { c, g, X, Y, r } = cell(S, 6.36, 8);
  r(0, 0, 6.36, 8, t.wall);
  plasterTex(g, S, 241 + toneIdx * 17, 0.035);
  r(0, 0, 6.36, 0.45, t.plinth);
  [[0, 2.3], [3.1, 5.0]].forEach(([z, top], row) => [1.59, 4.77].forEach((cx, col) => {
    const lit = night * (((row + col + toneIdx) % 2 === 0) ? 0.86 : 0);
    r(cx - 0.68, z + 0.82, cx + 0.68, z + top - z + 0.08, t.paint);
    r(cx - 1.1, z + 0.92, cx - 0.62, z + top - z, t.shutter);
    r(cx + 0.62, z + 0.92, cx + 1.1, z + top - z, t.shutter);
    boxWindow(r, cx - 0.55, z + 0.95, cx + 0.55, z + top - z - 0.05, t, false, g, X, Y, S, lit);
  }));
  // the balcony: its floor, the boards of its railing, the flower boxes
  r(0, 2.72, 6.36, 2.92, t.woodDark);
  for (let x = 0; x < 6.36; x += 0.2) { r(x, 2.92, x + 0.15, 3.95, t.wood); r(x + 0.15, 2.92, x + 0.2, 3.95, t.woodDark); }
  r(0, 3.95, 6.36, 4.05, t.woodDark);
  r(0, 4.05, 6.36, 4.25, t.wood);
  const rand = rng(7 + toneIdx * 13);
  for (let x = 0.05; x < 6.3; x += 0.13) { const z = 4.25 + rand() * 0.18; r(x, 4.2, x + 0.1, z, "#4E7A2E"); r(x, z - 0.06, x + 0.1, z + 0.08, t.flower); }
  // the gable's boards
  r(0, 5.55, 6.36, 8, t.woodDark);
  for (let z = 5.75; z < 8; z += 0.28) r(0, z, 6.36, z + 0.04, shade(t.woodDark, 0.75));
  r(2.6, 6.2, 3.76, 7.2, t.paint);
  r(2.7, 6.3, 3.66, 7.1, night > 0.1 ? shade("#E5B460", 0.68 * night + 0.2) : t.glass);
  r(3.17, 6.3, 3.19, 7.1, t.frame);
  return c;
}
const DRAW = { altbau, gb20, nach, glas, land, tirol };
const PERIOD = { altbau: 16, glas: 16, gb20: 16, nach: 16, land: 8, tirol: 8 };

/* the facade images, one point a pixel (MapLibre takes no pixel ratio under 1 for patterns). Two sets, each laid out
   once: near (zoom 20 and closer, the driver's view) 128 pixels a side for the 4 m styles and 256 for the 8 m ones,
   so at zoom 21 the image is one cell, a storey of 4 m being 4 * 2^(z - 16) points tall (and a bay of 3.18 m as
   wide); far (to zoom 19) a quarter of that, one cell at 19. Within a set the image holds 2^(21 - z) (2^(19 - z))
   cells a side, and the master cell, drawn once at 256 pixels, is scaled down into them: the far levels get the
   cell's averaged colours, as a mipmap would, and never a pixel pattern that crawls. Every tile keeps its own copy
   of the patterns it uses, so the far set keeps the overview's memory small. (At zoom 22, on very tall screens, a
   cell is drawn at half its size: the image cannot grow without being laid out again) */
// Unified single-band facade atlas (exact 8 m = 2-storey periods across z=14..21 with zero band swaps or reloads):
// High-res 512px masters supersampled down into compact 256x256 (pixelRatio 1) patterns (4x smaller per-tile GPU atlas
// than 512x512, eliminating 300+ ms ImageAtlas upload stalls across zoom boundaries while keeping crisp anti-aliased detail!)
const RATIO = 1;
const MASTER_SIZE = 512;
const facadeSizeOf = () => 256;
const facadeRatioOf = () => 1;
const ZONE_STYLES = {
  guertel: new Set(["altbau", "gb20", "nach", "glas"]),
  wien: new Set(["altbau", "gb20", "nach", "glas", "land"]),
  stadt: new Set(["altbau", "nach", "glas", "land"]),
  west: new Set(["tirol", "nach", "glas"]),
  land: new Set(["land", "nach", "glas"]),
  ausland: new Set(["altbau", "gb20", "nach", "glas", "land"]),
};
const cellsAt = (z, period = 8) => 2 ** ((period === 16 ? 20 : 21) - Math.max(14, Math.min(21, z)));
function tile(master, n, W, H, cw = W / n, ch = H / n) {
  const c = canvas(W, H), g = c.getContext("2d");
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  // At z=21 for 16 m (4-storey) masters, n=0.5: crop the bottom-left 2x2 quadrant (exact 8 m = 2 storeys starting at z=0!)
  if (n < 1) {
    const sw = master.width * n, sh = master.height * n;
    g.drawImage(master, 0, master.height - sh, sw, sh, 0, 0, W, H);
    return g.getImageData(0, 0, W, H);
  }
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

// every facade image of a look at whole zoom z: name -> { data, pixelRatio, style }
const masters = new Map();
function facadeImages(look, z) {
  const out = new Map(), night = PAL[look]._night || 0;
  const n8 = cellsAt(z, 8);
  for (const [style, tones] of Object.entries(PAL[look].houses)) {
    const S = facadeSizeOf(style), pr = facadeRatioOf(style), n = cellsAt(z, PERIOD[style]);
    tones.forEach((t, i) => {
      const key = `${look}-${style}-${i}`;
      if (!masters.has(key)) masters.set(key, DRAW[style](MASTER_SIZE, t, night, i));
      out.set(`fas-${style}-${i}`, { data: tile(masters.get(key), n, S, S), pixelRatio: pr, style });
      if (style === "altbau" && i === 0) for (const kind of ["laden", "tor"]) {
        for (let v = 0; v < 2; v++) {
          const srcTone = tones[v % tones.length];
          const k2 = `${key}-${kind}-${v}`;
          if (!masters.has(k2)) masters.set(k2, altbauEG(512, 256, { ...srcTone, wall: v === 0 ? PAL[look].sockel : srcTone.wall }, kind, v, night));
          const name = v === 0 ? `eg-${kind}` : `eg-${kind}-${v}`;
          out.set(name, { data: tile(masters.get(k2), n8, 256, 128, 256 / n8, 128 / n8), pixelRatio: 1, style: "altbau" });
        }
      }
    });
  }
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
      const active = ZONE_STYLES[zone];
      for (const [n, img] of fList) {
        if (!force && active && img.style && !active.has(img.style) && map.hasImage(n)) continue;
        setImage(n, img);
      }
    }
  }
  function prewarmCache(lookName) {
    const zs = [18, 17, 19, 16, 20, 21, 15, 14];
    const sched = (fn, ms) => (typeof requestIdleCallback === "function" ? requestIdleCallback(fn) : setTimeout(fn, ms));
    const step = (i) => {
      if (!on || curLook !== lookName || i >= zs.length) return;
      if (map.isMoving()) { setTimeout(() => step(i), 250); return; }
      const z = zs[i];
      if (!facadesOnly() && !imgCache.has(`g:${lookName}:${z}`)) imgCache.set(`g:${lookName}:${z}`, [...groundFills(lookName, z)]);
      if (facadesOn && !imgCache.has(`f:${lookName}:${z}`)) imgCache.set(`f:${lookName}:${z}`, [...facadeImages(lookName, z)]);
      sched(() => step(i + 1), 120);
    };
    sched(() => step(0), 250);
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
        // -1e9 guarantees crossFadingFactor() === 1.0 even right after startup, preventing double-layer window crossfade
        this.lastIntegerZoomTime = -1e9;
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
    const pick = (arr, field = "wall", k = 0.92) => {
      if (arr.length <= 1) return field === "spandrel" ? arr[0][field] : shade(arr[0][field], k);
      const pairs = [];
      for (let i = 0; i < arr.length - 1; i++) pairs.push(i, field === "spandrel" ? arr[i][field] : shade(arr[i][field], k));
      const last = arr[arr.length - 1];
      return ["match", tone, ...pairs, field === "spandrel" ? last[field] : shade(last[field], k)];
    };
    return ["match", style,
      "altbau", pick(H.altbau),
      "gb20", pick(H.gb20),
      "nach", pick(H.nach),
      "glas", pick(H.glas, "spandrel", 1),
      "tirol", pick(H.tirol),
      pick(H.land)];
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
      const { style, tone, d10, mix } = styleOf(x.h, curLook, zone);
      const top = lidBase(x), patTop = real ? wholeTop(top) : top;
      map.setPaintProperty(x.id, "fill-extrusion-pattern", ["concat", "fas-", style, "-", ["to-string", tone]]);
      map.setPaintProperty(x.id, "fill-extrusion-base", ["min", ["max", x.b, EG], patTop]);
      if (!mini || real) map.setPaintProperty(x.id, "fill-extrusion-height", patTop);
      // the ground floor: 4 distinct Altbau street-level storefronts/portals (striped awning café, stone boutique, carriage gate, dark portal)
      const egVar = ["%", ["floor", ["/", mix, 11]], 2];
      const egImage = ["case", ["==", style, "altbau"],
        ["case", ["<", d10, zone === "guertel" ? 7 : 5],
          ["case", ["==", egVar, 0], "eg-laden", "eg-laden-1"],
          ["case", ["==", egVar, 0], "eg-tor", "eg-tor-1"]],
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
  // Note: zoomImages() is driven EXCLUSIVELY by zh.update(renderedZoom) so cellsAt(z) and MapLibre's tileZoom
  // can never get 1 frame out of sync during rapid wheel/pinch zooming!
  const onMoveEnd = () => {
    if (!on) return;
    if (wantFacades() !== facadesOn) updateFacades();
    // throttle zone/sync/crossings checks when a follow camera fires moveend every frame (60 fps tram rides)
    const now = performance.now();
    if (now - lastMove < 350) return;
    lastMove = now;
    // (into another zone: the streets' markings and the houses' styles of that zone)
    const zn = here();
    if (zn !== zone) {
      zone = zn;
      if (facadesOn) { zoomImages(true); facades(true); }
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
      map.off("moveend", onMoveEnd); map.off("styledata", onStyle);
      map.on("moveend", onMoveEnd); map.on("styledata", onStyle);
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
      map.off("moveend", onMoveEnd); map.off("styledata", onStyle);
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
