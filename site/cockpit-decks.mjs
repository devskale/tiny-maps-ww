// The flight decks for site/cockpit3d.mjs: per family the numbers its deck is built from, and the builder that makes
// the geometry from them with site/cockpit-kit.mjs. Metres, in the aircraft's frame: x forward of the pilots' eyes,
// y left, z up; the origin on the centreline at the eyes' height and station, the captain left (+y). Studied from
// photos of the real decks (docs/aircraft.md, "Cockpits in 3D"): window posts and their rake, the glareshield and its
// autopilot panel, the screens' sizes and places, the pedestal, the overhead panel, sidesticks or yokes, the seats,
// the colours. Proportions from the photos and the types' published cabin widths; no drawing or model is copied.

// (each part asked for with this module's own version (?v=): unversioned, a browser kept the part of an older
// deploy for a year and the cockpit failed with "does not provide an export")
const { R, clamp, mix, add, sub, mul, cross, norm, lerp3, frame, at, panelFrame, col, rrect, Mesh } = await import(new URL("./cockpit-kit.mjs" + new URL(import.meta.url).search, import.meta.url).href);
const { AP, EFIS, styleOf } = await import(new URL("./cockpit-panels.mjs" + new URL(import.meta.url).search, import.meta.url).href);

/* ---------- the families. Per family:
     eyeY      the captain's eye, left of the centreline (the first officer's mirrored)
     posts     the window posts on the captain's side from the middle out: [bottom [x, y, z], top [x, y, z], width]
               (the first the windscreen's middle post; the right side mirrored; windows between them)
     roof      the ceiling over the eyes (z) and how far in its edge comes (k, a share of the posts' y)
     floor, rear, wall   the floor's height, the rear wall's x, the side walls' y
     glare     the glareshield's lip from the middle out [y, x, z], its face's height (h), the autopilot panel (ap:
               width, height, depth) and the EFIS panels' middle (efis) and width
     panel     the main panel: its x at its top, top and bottom, tilt (degrees back), half width
     displays  [page, y, z, width, height, mirrored]: each screen on the main panel (pages: pfd, nd, ewd, sd; pfdw, ndw,
               ewdw, sdw the landscape ones; oit a side screen; six a small aircraft's round instruments)
     standby   round standby instruments [y, z]
     pedestal  width, front (x0) and back (x1), top (z), the forward slope's length, levers, kind (airbus, boeing,
               turboprop), the flight computers (mcdu), keyboards (kccu), touch screens (touch), trim wheels
     console   the side consoles' top and width; overhead: front (x0, z0) to back (x1, z1), half width
     sidestick / yoke / ga: the controls; tables (Airbus pull-out tables), hud (the 787's folded head-up displays)
   th the colours: the lining round the windows, the panels, the glareshield, the autopilot panel, the seats, and the
   atlas's tiles (name, size, painter, seed) ---------- */
const AIRBUS = { style: "airbus", panel: "#61717F", lining: "#A7B2BC", frame: "#6E7B87", glare: "#2B3239", ap: "#52616E", floor: "#24282C", seat: "#3B4652", seat2: "#2E3640",
  legend: "#C7D0D8", glowLegend: "#E4ECF4", knob: "#20252B", knobHi: "#8E979F", digits: "#FF9A1F", lever: "#1E2226" };
const BOEING = { style: "boeing", panel: "#34393E", lining: "#6B7278", frame: "#555C62", glare: "#1C1F22", ap: "#41474D", floor: "#26292C", seat: "#4A5058", seat2: "#383D43",
  legend: "#E6E9EC", glowLegend: "#F2F2EE", knob: "#25292E", knobHi: "#A0A7AE", digits: "#F4F1E8", screws: 1, lever: "#E9E6DF" };
const TILES = (oh, extra = []) => [["main", 2048, 560, "mainReal", 3], ["oh", 900, 1300, "overheadReal", 7], ["fcu", 1100, 150, "apReal", 5], ["efis", 420, 150, "efisReal", 9],
  ["ped", 420, 500, "pedestal", 11], ["mcdu", 420, 340, "mcduPad", 13], ["side", 300, 180, "side", 17], ["plain", 128, 128, "fill", 2], ["thr", 300, 120, "thrGate", 31], ["eng", 420, 200, "engMaster", 37], ["flapg", 200, 160, "flapGate", 41], ["glface", 2048, 72, "glface", 43], ...extra];

// a family from another with some numbers changed (objects merged one level deep)
const like = (base, o) => {
  const s = { ...base };
  for (const [k, v] of Object.entries(o)) s[k] = v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object" && !Array.isArray(base[k]) ? { ...base[k], ...v } : v;
  return s;
};

const F = {};
// A320 family: six windows (the windscreen's two panes, a sliding window and a fixed one a side), six square screens
// (the pilot's flight display outboard, the navigation display inboard, the engine display over the systems display
// in the middle), the FCU across the glareshield with the EFIS panels a side, sidesticks on the side consoles, pull-out
// tables where a yoke would be, two thrust levers between the flight computers; the Airbus blue-grey
F.a320 = {
  th: { ...AIRBUS, tiles: TILES("overheadAirbus") }, eyeY: 0.53, sidestick: true, tables: true,
  posts: [[[1.22, 0, -0.3], [0.82, 0, 0.31], 0.07], [[0.98, 1.0, -0.26], [0.56, 0.86, 0.31], 0.11], [[0.22, 1.22, -0.2], [0.12, 1.08, 0.29], 0.075], [[-0.55, 1.26, -0.14], [-0.5, 1.12, 0.22], 0.12]],
  roof: { z: 0.66, k: 0.5 }, floor: -1.12, rear: -1.55, wall: 1.28,
  // (measured against photos from behind the seats: the screens' tops some 9 cm under the glareshield's lip, the
  // pilots' screens bezel to bezel, the lower ECAM right under the upper; the outer panels end just under the screens,
  // the knee recess dark below them; the pedestal's slope with the flight computers hangs from the panel's bottom
  // down to the levers' flat; the FCU and the EFIS panels together some 0.78 m across)
  glare: { lip: [[0, 0.8, -0.25], [0.5, 0.8, -0.25], [0.84, 0.77, -0.265], [1.0, 0.68, -0.31]], h: 0.085, ap: { w: 0.38, h: 0.085, d: 0.03 }, efis: 0.29, efisW: 0.2 },
  panel: { x: 0.95, zTop: -0.33, zBot: -0.84, tilt: 14, half: 1.02, outerBot: -0.585, drop: 0.112 },
  displays: [["pfd", 0.635, -0.43, 0.185, 0.185, 1], ["nd", 0.415, -0.43, 0.185, 0.185, 1], ["ewd", 0, -0.43, 0.185, 0.185], ["sd", 0, -0.645, 0.185, 0.185]],
  standby: [[0.17, -0.41, "isis"]],
  pedestal: { w: 0.56, x0: 0.8, x1: -0.6, z: -0.86, zf: -0.765, slope: 0.32, levers: 2, kind: "airbus", mcdu: 2 },
  console: { z: -0.62, w: 0.3 },
  overhead: { x0: 0.5, z0: 0.46, x1: -0.9, z1: 0.74, w: 0.47 },
};
// A330/A340: the A320's layout, a wider deck, lighter blue-grey (the A340 with four levers, from its engines)
F.a330 = like(F.a320, { th: { ...AIRBUS, panel: "#46525E", lining: "#9AA5B0", tiles: TILES("overheadAirbus") }, eyeY: 0.56,
  posts: [[[1.12, 0, -0.27], [0.72, 0, 0.32], 0.065], [[0.9, 1.04, -0.23], [0.5, 0.9, 0.32], 0.1], [[0.18, 1.3, -0.19], [0.08, 1.15, 0.3], 0.07], [[-0.62, 1.34, -0.13], [-0.58, 1.2, 0.22], 0.12]],
  wall: 1.36, panel: { half: 1.1, drop: 0.113 }, overhead: { w: 0.5 },
  // (the A320's arrangement, measured the same way: the screens high under the glareshield, bezel to bezel)
  displays: [["pfd", 0.655, -0.43, 0.19, 0.19, 1], ["nd", 0.43, -0.43, 0.19, 0.19, 1], ["ewd", 0, -0.43, 0.19, 0.19], ["sd", 0, -0.65, 0.19, 0.19]] });
// A350: six large landscape screens (the outer ones the side displays), a lighter lining, the deep "mask" of the
// windscreen's frame; sidesticks; keyboards with trackballs on the pedestal
F.a350 = like(F.a320, { th: { ...AIRBUS, panel: "#25292E", lining: "#A9B3BD", frame: "#2E353C", glare: "#1E2226", ap: "#4A5663", tiles: TILES("overheadAirbus", [["kccu", 512, 256, "kccu", 19]]) }, eyeY: 0.56,
  posts: [[[1.12, 0, -0.27], [0.7, 0, 0.36], 0.09], [[0.9, 1.04, -0.24], [0.48, 0.9, 0.36], 0.13], [[0.12, 1.3, -0.2], [0.04, 1.16, 0.32], 0.08], [[-0.56, 1.34, -0.14], [-0.52, 1.2, 0.24], 0.14]],
  wall: 1.36, panel: { half: 1.18, zBot: -0.86, drop: 0.17 },
  // (from photos: the six large screens, the engine display in the middle of the row, the systems display under it on
  // the pedestal's top, the side screens outboard; the gear lever right of the lower display)
  displays: [["oit", 1.065, -0.47, 0.22, 0.17, 1], ["pfdw", 0.75, -0.47, 0.34, 0.22, 1], ["ndw", 0.38, -0.47, 0.34, 0.22, 1], ["ewdw", 0, -0.47, 0.34, 0.22], ["sdw", 0, -0.71, 0.34, 0.22]], gear: [-0.225, -0.66],
  standby: [], pedestal: { w: 0.62, kind: "airbus", mcdu: 0, kccu: 1 }, overhead: { w: 0.5 } });
// A380: eight screens across, the keyboards on pull-out tables, four levers
F.a380 = like(F.a320, { th: { ...AIRBUS, panel: "#5C6976", lining: "#C6CDD3", tiles: TILES("overheadAirbus", [["kccu", 512, 256, "kccu", 19]]) }, eyeY: 0.6,
  posts: [[[1.16, 0, -0.27], [0.76, 0, 0.33], 0.07], [[0.94, 1.08, -0.23], [0.54, 0.94, 0.33], 0.11], [[0.2, 1.36, -0.19], [0.1, 1.2, 0.3], 0.08], [[-0.6, 1.42, -0.13], [-0.56, 1.28, 0.22], 0.13]],
  // (from photos: the engine display alone in the middle of the upper row with the standby display left of it and the
  // gear lever right, each pilot's flight and navigation displays, the side screens outboard; the systems display
  // between the two multi-function displays on the pedestal's front)
  wall: 1.44, panel: { half: 1.24, drop: 0.15 }, gear: [-0.175, -0.45],
  displays: [["oit", 0.9, -0.44, 0.2, 0.15, 1], ["pfd", 0.62, -0.43, 0.2, 0.2, 1], ["nd", 0.395, -0.43, 0.2, 0.2, 1], ["ewd", 0, -0.43, 0.2, 0.2],
    ["mfd", 0.215, -0.66, 0.19, 0.18, 1], ["sd", 0, -0.66, 0.19, 0.18]],
  standby: [[0.17, -0.4, "isis"]], pedestal: { w: 0.62, kccu: 1, mcdu: 2 }, overhead: { w: 0.52 } });
// the A220: five large landscape screens, light grey lining and seats, sidesticks
F.a220 = like(F.a320, { th: { ...AIRBUS, style: "bombardier", panel: "#535C66", lining: "#C2C7CC", frame: "#A7AEB5", glare: "#2F3439", seat: "#8C9399", seat2: "#6B7278", tiles: TILES("overheadAirbus") }, eyeY: 0.52,
  posts: [[[1.0, 0, -0.26], [0.64, 0, 0.3], 0.07], [[0.8, 0.94, -0.22], [0.42, 0.8, 0.3], 0.11], [[0.06, 1.14, -0.18], [0.0, 1.02, 0.27], 0.12], [[-0.55, 1.17, -0.12], [-0.5, 1.06, 0.2], 0.12]],
  wall: 1.18, panel: { half: 1.0, drop: 0.08 }, tables: false,
  displays: [["pfdw", 0.68, -0.47, 0.3, 0.2, 1], ["ndw", 0.35, -0.47, 0.3, 0.2, 1], ["ewdw", 0, -0.47, 0.3, 0.2]], standby: [], gear: [-0.24, -0.63], pedestal: { mcdu: 0, kccu: 0, touch: 2 } });
// the 737 NG: six screens, the glareshield's hood with its ears down to the side windows, light Boeing grey, yokes,
// the pedestal's trim wheels; the MAX: four large screens
// (measured against photos from behind the seats: the MCP some 0.6 m across with its two narrow EFIS panels butted at
// its ends; the six screens bezel to bezel high under the deep hood, the ISFD and the standby RMI left of the upper
// screen, the gear lever right of it, the lower screen on the pedestal's top between the CDUs; the lining and the posts
// light grey, the panels dark; the tiller's wheel on the captain's side wall)
F.b737 = {
  th: { ...BOEING, lining: "#A4AAB0", frame: "#8A9097", tiles: TILES("overheadBoeing") }, eyeY: 0.52, yoke: true, tiller: 1,
  posts: [[[1.0, 0, -0.24], [0.66, 0, 0.27], 0.085], [[0.8, 0.86, -0.2], [0.46, 0.74, 0.27], 0.12], [[0.18, 1.12, -0.16], [0.1, 1.0, 0.26], 0.1], [[-0.5, 1.18, -0.1], [-0.46, 1.08, 0.18], 0.13]],
  roof: { z: 0.6, k: 0.5 }, floor: -1.1, rear: -1.45, wall: 1.2,
  glare: { lip: [[0, 0.62, -0.2], [0.5, 0.62, -0.2], [0.76, 0.57, -0.225], [0.88, 0.48, -0.3], [0.97, 0.38, -0.42]], h: 0.12, ap: { w: 0.6, h: 0.085, d: 0.03 }, efis: 0.38, efisW: 0.16 },
  panel: { x: 0.74, zTop: -0.33, zBot: -0.88, tilt: 10, half: 0.98, drop: 0.074 },
  displays: [["pfd", 0.55, -0.45, 0.19, 0.175, 1], ["nd", 0.33, -0.45, 0.19, 0.175, 1], ["ewd", 0, -0.45, 0.19, 0.175], ["sd", 0, -0.68, 0.17, 0.15]],
  standby: [[0.165, -0.405, "isis"]], gear: [-0.165, -0.47],
  pedestal: { w: 0.5, x0: 0.62, x1: -0.66, z: -0.7, slope: 0.3, levers: 2, kind: "boeing", mcdu: 2, trim: 1 },
  console: { z: -0.6, w: 0.26 }, overhead: { x0: 0.36, z0: 0.36, x1: -0.9, z1: 0.68, w: 0.45 },
};
// the MAX: four 15-inch landscape screens bezel to bezel, the ISFD between the inboard pair, the gear lever under it
F.b737max = like(F.b737, { panel: { drop: 0.105 }, displays: [["pfdw", 0.565, -0.465, 0.307, 0.23, 1], ["ndw", 0.24, -0.465, 0.307, 0.23, 1]], standby: [[0.0, -0.405, "isis"]], gear: [0, -0.535] });
// 757 and 767: the classic Boeing layout (EFIS screens, round standby gauges), brown-grey
F.b767 = like(F.b737, { th: { ...BOEING, panel: "#5C5750", lining: "#A39C92", frame: "#8A8379", ap: "#776F64", tiles: TILES("overheadBoeing") }, eyeY: 0.56,
  posts: [[[1.06, 0, -0.24], [0.7, 0, 0.28], 0.085], [[0.86, 0.94, -0.2], [0.5, 0.8, 0.28], 0.12], [[0.18, 1.22, -0.16], [0.1, 1.08, 0.26], 0.1], [[-0.52, 1.28, -0.1], [-0.48, 1.16, 0.18], 0.13]],
  wall: 1.3, panel: { half: 1.06, outerBot: null, drop: 0.04 }, tiller: 1,
  glare: { lip: [[0, 0.66, -0.2], [0.5, 0.66, -0.2], [0.8, 0.6, -0.22], [0.96, 0.46, -0.3]], h: 0.1, ap: { w: 0.66, h: 0.085, d: 0.03 }, efis: 0.52, efisW: 0.22 },
  // (the classic EFIS deck from photos: each pilot's attitude screen over the compass screen, the round airspeed
  // indicator and altimeter beside the attitude, the two EICAS screens stacked in the middle, the standby horizon,
  // airspeed indicator and altimeter left of them, the gear lever right)
  displays: [["pfd", 0.6, -0.42, 0.15, 0.13, 1], ["nd", 0.6, -0.58, 0.15, 0.13, 1], ["ewd", 0.0, -0.43, 0.17, 0.15], ["sd", 0.0, -0.61, 0.17, 0.15]], gear: [-0.17, -0.47],
  standby: [[0.77, -0.42, "asi"], [0.43, -0.42, "alt"], [-0.43, -0.42, "asi"], [-0.77, -0.42, "alt"], [0.17, -0.4, "att"], [0.17, -0.5, "asi"], [0.17, -0.6, "alt"]], pedestal: { trim: 0, mcdu: 2 } });
// the 777: six large square screens, the MCP in beige-grey, brown-grey panels, three flight computers, yokes
F.b777 = like(F.b767, { th: { ...BOEING, panel: "#383C40", lining: "#7A8086", frame: "#5E646A", ap: "#4C5258", tiles: TILES("overheadBoeing") }, eyeY: 0.58,
  posts: [[[1.12, 0, -0.24], [0.74, 0, 0.3], 0.1], [[0.9, 1.0, -0.2], [0.52, 0.86, 0.3], 0.13], [[0.2, 1.3, -0.16], [0.12, 1.16, 0.27], 0.1], [[-0.54, 1.36, -0.1], [-0.5, 1.24, 0.18], 0.13]],
  // (from photos: the six square screens closer together than drawn before, the standby instruments' column left of
  // the EICAS and the gear lever right of it, the lower display on the pedestal's top between the CDUs; the MCP with
  // its EFIS and display select panels some 0.92 m across; the knee recess under the outer panels)
  wall: 1.38, panel: { half: 1.12, zTop: -0.33, outerBot: -0.6, drop: 0.045 }, gear: [-0.175, -0.45],
  glare: { ap: { w: 0.56, h: 0.085, d: 0.03 }, efis: 0.37, efisW: 0.18 },
  displays: [["pfd", 0.575, -0.45, 0.2, 0.2, 1], ["nd", 0.335, -0.45, 0.2, 0.2, 1], ["ewd", 0.0, -0.45, 0.2, 0.2], ["sd", 0.0, -0.7, 0.2, 0.19]],
  standby: [[0.17, -0.385, "att"], [0.17, -0.475, "asi"], [0.17, -0.565, "alt"]], pedestal: { w: 0.62, mcdu: 3 } });
// the 747-400 and -8: six screens, the brown-tan panels, four levers, a wide deck high over the ground
F.b747 = like(F.b767, { th: { ...BOEING, panel: "#64584B", lining: "#A79C8D", frame: "#8B7F70", ap: "#7D7062", tiles: TILES("overheadBoeing") }, eyeY: 0.6,
  posts: [[[1.1, 0, -0.24], [0.74, 0, 0.28], 0.09], [[0.88, 1.0, -0.2], [0.5, 0.86, 0.28], 0.12], [[0.2, 1.3, -0.16], [0.12, 1.16, 0.26], 0.1], [[-0.54, 1.36, -0.1], [-0.5, 1.24, 0.18], 0.13]],
  // (the 747-400's six square screens as the 777's: the upper EICAS in the middle, the standby instruments left of it,
  // the gear lever right, the lower EICAS under it)
  wall: 1.38, panel: { half: 1.14, outerBot: -0.6, drop: 0.045 }, gear: [-0.175, -0.45],
  glare: { ap: { w: 0.56, h: 0.085, d: 0.03 }, efis: 0.37, efisW: 0.18 },
  displays: [["pfd", 0.575, -0.45, 0.2, 0.2, 1], ["nd", 0.335, -0.45, 0.2, 0.2, 1], ["ewd", 0.0, -0.45, 0.2, 0.2], ["sd", 0.0, -0.7, 0.2, 0.19]],
  standby: [[0.17, -0.385, "att"], [0.17, -0.475, "asi"], [0.17, -0.565, "alt"]], pedestal: { w: 0.62, mcdu: 3, levers: 4 } });
// the 787: two windows a side (the windscreen and one large side window), five large landscape screens, dark panels in
// a light grey lining, the head-up displays folded up over the pilots, yokes
F.b787 = like(F.b737, { th: { ...BOEING, panel: "#34383D", lining: "#C2C6CA", frame: "#A2A8AE", glare: "#1E2124", ap: "#3C4046", seat: "#4E545A", tiles: TILES("overheadBoeing") }, eyeY: 0.58,
  posts: [[[1.12, 0, -0.26], [0.7, 0, 0.36], 0.07], [[0.86, 1.04, -0.22], [0.42, 0.9, 0.36], 0.12], [[-0.36, 1.36, -0.12], [-0.32, 1.22, 0.24], 0.16]],
  // (from photos: four large screens across, the inboard pair close together, the fifth low in the middle over the
  // pedestal; the gear lever between the first officer's two)
  wall: 1.38, panel: { half: 1.14, outerBot: null, drop: 0.05 }, gear: [-0.364, -0.47], hud: true,
  glare: { lip: [[0, 0.66, -0.22], [0.5, 0.66, -0.22], [0.86, 0.6, -0.24], [1.04, 0.48, -0.3]], h: 0.09 },
  displays: [["pfdw", 0.56, -0.47, 0.307, 0.23, 1], ["ndw", 0.17, -0.47, 0.307, 0.23, 1], ["ewdw", 0, -0.72, 0.28, 0.2]],
  standby: [], pedestal: { w: 0.62, mcdu: 2, trim: 0 } });
// the E-jets: five screens a row, grey-blue, yokes
F.ejet = like(F.b737, { th: { ...BOEING, style: "embraer", panel: "#4F5A65", lining: "#A3ADB6", frame: "#8893A0", ap: "#4D5864", screws: 0, lever: "#2A2E33", tiles: TILES("overheadAirbus") }, eyeY: 0.5,
  posts: [[[0.96, 0, -0.24], [0.62, 0, 0.28], 0.08], [[0.76, 0.84, -0.2], [0.42, 0.72, 0.28], 0.11], [[0.06, 1.06, -0.16], [0.0, 0.96, 0.25], 0.1], [[-0.5, 1.1, -0.1], [-0.46, 1.0, 0.18], 0.12]],
  wall: 1.12, panel: { half: 0.94, outerBot: null, drop: 0.07 },
  glare: { lip: [[0, 0.62, -0.22], [0.5, 0.62, -0.22], [0.8, 0.58, -0.24], [0.94, 0.46, -0.3]], h: 0.08 },
  displays: [["pfdw", 0.53, -0.46, 0.29, 0.22, 1], ["ndw", 0.215, -0.46, 0.29, 0.22, 1]], standby: [[0, -0.41, "isis"]], gear: [0, -0.53], pedestal: { trim: 0, w: 0.46 } });
// the CRJ: a narrow, low deck; six small screens; teal grey; yokes with horns
F.crj = like(F.b737, { th: { ...BOEING, style: "crj", dstyle: "rose", panel: "#465A63", lining: "#8F9EA5", frame: "#7A8A91", ap: "#4A5D66", screws: 0, lever: "#2A2E33", tiles: TILES("overheadBoeing") }, eyeY: 0.46,
  posts: [[[0.86, 0, -0.22], [0.58, 0, 0.22], 0.09], [[0.68, 0.76, -0.18], [0.4, 0.66, 0.22], 0.11], [[0.02, 0.96, -0.14], [-0.02, 0.88, 0.22], 0.1], [[-0.46, 1.0, -0.1], [-0.44, 0.92, 0.16], 0.12]],
  roof: { z: 0.5, k: 0.5 }, wall: 1.02, panel: { half: 0.86, x: 0.7, outerBot: null, drop: 0.035 },
  glare: { lip: [[0, 0.6, -0.2], [0.45, 0.6, -0.2], [0.72, 0.54, -0.22], [0.84, 0.44, -0.28]], h: 0.08, ap: { w: 0.5, h: 0.08, d: 0.03 } },
  // (from photos: each pilot's flight and multi-function displays, the two EICAS screens stacked in the middle, the
  // standby display left of them, the gear lever right)
  displays: [["pfd", 0.48, -0.44, 0.15, 0.17, 1], ["nd", 0.3, -0.44, 0.15, 0.17, 1], ["ewd", 0, -0.44, 0.15, 0.17], ["sd", 0, -0.64, 0.15, 0.17]], standby: [[0.15, -0.41, "isis"]], gear: [-0.15, -0.46],
  pedestal: { w: 0.42, trim: 0 }, overhead: { x0: 0.3, z0: 0.32, x1: -0.7, z1: 0.5, w: 0.4 } });
// ATR 72-600 and Dash 8 Q400: five screens, power and condition levers on a broad pedestal, yokes with horns
F.atr = like(F.crj, { th: { ...BOEING, style: "turboprop", dstyle: "airbus", panel: "#5B7180", lining: "#A3B5BF", frame: "#80939E", ap: "#4F6371", screws: 0, lever: "#2A2E33", tiles: TILES("overheadAirbus") }, eyeY: 0.48,
  displays: [["pfd", 0.56, -0.46, 0.16, 0.2, 1], ["nd", 0.37, -0.46, 0.16, 0.2, 1], ["ewd", 0, -0.46, 0.16, 0.2]], standby: [[0.2, -0.41, "isis"]], gear: [-0.2, -0.46],
  pedestal: { w: 0.5, levers: 2, kind: "turboprop", mcdu: 2 } });
// (the Q400 from photos: five portrait screens, the engine display in the middle with the standby display's column
// left of it and the gear lever's right, light grey panels, the attitude over the compass rose on the flight displays)
F.dh8 = like(F.atr, { panel: { drop: 0.038 }, th: { ...F.atr.th, dstyle: "rose", panel: "#6F777F", lining: "#AEB4B9", frame: "#8E959B", ap: "#5A636B" }, eyeY: 0.5,
  displays: [["pfd", 0.45, -0.45, 0.15, 0.2, 1], ["nd", 0.27, -0.45, 0.15, 0.2, 1], ["ewd", 0, -0.45, 0.15, 0.2]], standby: [[0.135, -0.39, "isis"]], gear: [-0.135, -0.46] });
// a business jet: three large screens, dark panels, a light headliner, deep side windows, yokes
F.biz = like(F.crj, { th: { ...BOEING, style: "biz", panel: "#2A2D31", lining: "#D6CDBE", frame: "#BFB5A5", glare: "#17191B", ap: "#26292D", seat: "#D9D2C4", seat2: "#BCB4A5", screws: 0, lever: "#C9CCD0", tiles: TILES("overheadBoeing") }, eyeY: 0.42,
  posts: [[[0.78, 0, -0.2], [0.52, 0, 0.22], 0.07], [[0.62, 0.68, -0.16], [0.36, 0.6, 0.22], 0.12], [[-0.06, 0.86, -0.12], [-0.08, 0.8, 0.18], 0.14]],
  roof: { z: 0.42, k: 0.55 }, wall: 0.9, panel: { half: 0.78, x: 0.66, drop: 0.038 }, gear: [-0.3, -0.61],
  glare: { lip: [[0, 0.56, -0.2], [0.4, 0.56, -0.2], [0.66, 0.5, -0.24], [0.76, 0.42, -0.28]], h: 0.07, ap: { w: 0.42, h: 0.07, d: 0.03 } },
  displays: [["pfdw", 0.6, -0.47, 0.21, 0.15, 1], ["sdw", 0.37, -0.47, 0.21, 0.15, 1], ["ndw", 0.125, -0.47, 0.21, 0.15, 1]], standby: [[0, -0.64, "isis"]],
  pedestal: { w: 0.4, levers: 2, kind: "boeing", mcdu: 3, x0: 0.58, x1: -0.55 }, overhead: { x0: 0.26, z0: 0.3, x1: -0.5, z1: 0.42, w: 0.3 } });
// a small aircraft (a Cessna single): a broad windshield, the wing's roots overhead, the six round instruments, the
// yokes out of the panel, the throttle; no pedestal
F.ga = { th: { ...BOEING, style: "ga", panel: "#202224", lining: "#9C9890", frame: "#8A867E", glare: "#151617", seat: "#4E4A44", seat2: "#3E3A35", screws: 0, tiles: TILES("overheadBoeing", [["ga", 1024, 340, "ga", 23]]) }, eyeY: 0.3, ga: true,
  posts: [[[0.82, 0, -0.16], [0.4, 0, 0.3], 0.004], [[0.62, 0.56, -0.12], [0.18, 0.52, 0.3], 0.07], [[-0.18, 0.58, -0.1], [-0.2, 0.56, 0.24], 0.08]],
  roof: { z: 0.34, k: 0.7 }, floor: -0.85, rear: -1.1, wall: 0.58,
  glare: { lip: [[0, 0.52, -0.16], [0.3, 0.52, -0.16], [0.5, 0.48, -0.18], [0.58, 0.42, -0.22]], h: 0.05, ap: null },
  panel: { x: 0.56, zTop: -0.2, zBot: -0.56, tilt: 4, half: 0.58, drop: 0.06 },
  displays: [["six", 0.3, -0.33, 0.33, 0.21]], standby: [],
  pedestal: null, console: null, overhead: null };
// each family's screens, standby instruments, gear lever and knee recess lowered by its panel's drop (the numbers above
// are where photos from behind the seats put them; from the captain's eye the glareshield would hide their tops); the
// panel's bottom and the pedestal's front made room for the lower screens
for (const f of Object.values(F)) {
  const d = f.panel.drop || 0;
  if (!d) continue;
  f.displays = f.displays.map(([p, y, z, ...r]) => [p, y, z - d, ...r]);
  f.standby = (f.standby || []).map(([y, z, k]) => [y, z - d, k]);
  if (f.gear) f.gear = [f.gear[0], f.gear[1] - d];
  const low = Math.min(...f.displays.map(([, , z, , h]) => z - h / 2 - 0.02), ...f.standby.map(([, z]) => z - 0.06));
  f.panel = { ...f.panel, outerBot: f.panel.outerBot != null ? f.panel.outerBot - d : f.panel.outerBot, zBot: Math.min(f.panel.zBot, low - 0.03) };
  if (f.pedestal) {
    const zf = Math.min(f.pedestal.zf ?? f.panel.zBot + 0.02, low - 0.015);
    f.pedestal = { ...f.pedestal, zf, z: f.pedestal.zf != null ? Math.min(f.pedestal.z, zf - 0.08) : f.pedestal.z };
  }
}
export const FAMILIES = F;

// the family of a model (its family in site/aircraft-shapes.mjs: SPEC[model].fam), the 737 MAX its own
export function familyOf(model, fam) {
  if (/^b(3[789]|3x)m$/.test(model || "")) return "b737max";
  return { a320: "a320", b737: "b737", md80: "b737", b707: "b737", a220: "a220", ejet: "ejet", crj: "crj", erj: "crj", rj85: "crj",
    b757: "b767", b767: "b767", md11: "b777", b777: "b777", mil4: "b777", b787: "b787", b747: "b747", a330: "a330", a340: "a330", a350: "a350", a380: "a380",
    dh8: "dh8", atr: "atr", milprop: "atr", biz: "biz", twin: "ga", ga: "ga", heli: "ga" }[fam] || "a320";
}

/* ---------- the hull round the windows, for the parts that meet it: on the captain's side (y unsigned) the windows'
   lower edge from the middle out (the windscreen's foot, then the side windows' sills); the windscreen's pane over its
   foot (the glass's lower triangle as drawn: its direction up the glass from the foot and the one into the cabin); and
   the side wall's y at an x (forward of the windscreen's corner post the corner's, aft of the last post flaring out
   to the rear wall as the wall does) ---------- */
function hullOf(spec) {
  const L = spec.posts, feet = L.map(([b]) => b), tops = L.map(([, t]) => t), side = feet.slice(1);
  const along = (pts, a) => {
    for (let i = 0; i + 1 < pts.length; i++) if (a <= pts[i + 1][1]) return lerp3(pts[i], pts[i + 1], clamp((a - pts[i][1]) / (pts[i + 1][1] - pts[i][1] || 1), 0, 1));
    return pts[pts.length - 1];
  };
  const last = side[side.length - 1];
  return {
    corner: side[0],
    footAt: (y) => along(feet, Math.abs(y)),
    // (the side windows' sill at an x: aft of the corner post along the posts' feet)
    sillAtX(x) {
      for (let i = 0; i + 1 < side.length; i++) if (x >= side[i + 1][0]) return lerp3(side[i], side[i + 1], clamp((side[i][0] - x) / (side[i][0] - side[i + 1][0] || 1), 0, 1));
      return last;
    },
    pane: (() => {
      const a = feet[0], b = feet[1], n = norm(cross(sub(b, a), sub(tops[1], a))), inn = n[0] > 0 ? mul(n, -1) : n, up = norm(cross(inn, sub(b, a)));
      return { up: up[2] < 0 ? mul(up, -1) : up, inn };
    })(),
    wallY(x) {
      if (x >= side[0][0]) return side[0][1];
      for (let i = 0; i + 1 < side.length; i++) if (x >= side[i + 1][0]) return mix(side[i][1], side[i + 1][1], (side[i][0] - x) / (side[i][0] - side[i + 1][0] || 1));
      return mix(last[1], last[1] * 1.03, clamp((last[0] - x) / (last[0] - spec.rear || 1), 0, 1));
    },
  };
}

/* ---------- the builder: one deck as a mesh, the displays' places (for their pages and the light they cast), the
   moving parts' places (the levers) ---------- */
export function build(spec, o = {}) {
  const m = new Mesh(), th = spec.th, tiles = o.tiles || {}, C = (k, f = 1) => col(th[k] || k, f);
  const S = { displays: [], lights: [], levers: [], spec };
  const centre = [0.1, 0, -0.05];
  const tile = (n) => tiles[n] || tiles.plain || [0, 0, 1, 1];

  /* the window ring: the posts from the captain's aft post round to the first officer's, each [bottom, top, width] */
  const L = spec.posts, mir = (p) => [p[0], -p[1], p[2]];
  const ring = [...L.slice(1).reverse(), L[0], ...L.slice(1).map(([b, t, w]) => [mir(b), mir(t), w])];
  const n = ring.length;
  const inward = (p) => norm(sub(centre, p));
  // a bar between two points, w wide on the glass's side and set d into the cabin, its face toward the cabin; run on
  // by e past its ends ([at P, at Q]), so where bars meet at a post (a sill and the next, a post and its sill) they
  // overlap and leave no wedge open between them
  const bar = (P0, Q0, w, d, c, occ = 1, e = [0, 0]) => {
    const mid = lerp3(P0, Q0, 0.5), inn = inward(mid), a = norm(cross(sub(Q0, P0), inn)), dir = norm(sub(Q0, P0));
    const P = sub(P0, mul(dir, e[0])), Q = add(Q0, mul(dir, e[1]));
    const o1 = mul(a, w / 2), o2 = mul(a, w * 0.34), dd = mul(inn, d);
    const P1 = add(P, o1), P2 = sub(P, o1), Q1 = add(Q, o1), Q2 = sub(Q, o1);
    const p1 = add(add(P, o2), dd), p2 = add(sub(P, o2), dd), q1 = add(add(Q, o2), dd), q2 = add(sub(Q, o2), dd);
    m.face([p1, q1, q2, p2], c, { n: inn, occ });
    const sc = lerp3(c, [0.09, 0.1, 0.11], 0.55);
    m.face([P1, Q1, q1, p1], sc, { n: norm(add(a, inn)), occ });
    m.face([P2, p2, q2, Q2], sc, { n: norm(sub(inn, a)), occ });
  };
  const lining = C("lining"), frameC = C("frame");
  // the posts
  for (const [b, t, w] of ring) if (w > 0.01) bar(b, t, w, 0.06, frameC, 0.9, [0.03, 0.03]);
  // the windows' glass (faint, tinted; at night it carries the dark outside) and their top and bottom frames
  for (let i = 0; i + 1 < n; i++) {
    const [b0, t0] = ring[i], [b1, t1] = ring[i + 1];
    m.face([b0, b1, t1, t0], [0.5, 0.6, 0.7], { m: 3, n: mul(inward(lerp3(b0, t1, 0.5)), -1) });
    bar(t0, t1, 0.07, 0.05, frameC, 0.85, [0.02, 0.02]);
    // (the side windows' sills; the windscreen's lower edge is the glareshield's)
    // (run on past the posts between two side windows, not past the corner posts into the windscreen's corner)
    const corner = (p) => Math.abs(Math.abs(p[1]) - Math.abs(L[1][0][1])) < 1e-6 ? 0 : 0.02;
    if (Math.abs(b0[1]) > 0.3 || Math.abs(b1[1]) > 0.3) if (!(Math.abs(b0[1]) < 0.01 || Math.abs(b1[1]) < 0.01)) bar(b0, b1, 0.06, 0.07, frameC, 0.85, [corner(b0), corner(b1)]);
  }
  /* the roof: from the windows' top edge up and in to the ceiling's edge, then the ceiling back to the rear wall */
  const rz = spec.roof.z, rk = spec.roof.k, rear = spec.rear, fl = spec.floor;
  const edge = ring.map(([, t]) => [t[0] - 0.12, t[1] * rk, rz]);
  const rows = [ring.map(([, t]) => add(t, [0, 0, 0.03])), ring.map(([, t], i) => { const e = edge[i]; return [mix(t[0], e[0], 0.45) + 0.02, mix(t[1], e[1], 0.35), mix(t[2], e[2], 0.75)]; }), edge];
  // (behind the aft posts the roof runs on to the rear wall)
  // (its outer edge there on the side wall's top, which flares out a little to the rear: one edge, no slit between)
  const flare = Math.abs(L[L.length - 1][0][1]) * 1.03, zAft = L[L.length - 1][1][2] + 0.03;
  rows.forEach((r, i) => { const a = r[0], b = r[r.length - 1]; r.unshift([rear, i ? a[1] : flare, a[2]]); r.push([rear, i ? b[1] : -flare, b[2]]); });
  m.grid(rows, lining, { occ: 0.75 });
  // the ceiling between the edges: a fan over the edge line and the rear
  {
    const pts = [[rear, edge[0][1] * 1.0], ...edge.map((e) => [e[0], e[1]]), [rear, edge[n - 1][1]]];
    const zAt = (x, y) => rz + 0.04 * (1 - (y * y) / 1.2);
    // (its rim on the roof's inner edge exactly, the crown only in the middle: a rim lifted by the crown left a slit)
    const ids = pts.map(([x, y]) => m.vert([x, y, rz], [0, 0, -1], C("lining", 0.85), 0.6, null, 0));
    // (a simple fan from the rear middle: the edge line is convex enough seen from there)
    const c0 = m.vert([rear, 0, zAt(rear, 0)], [0, 0, -1], C("lining", 0.85), 0.6, null, 0);
    for (let i = 0; i + 1 < ids.length; i++) m.tri(c0, ids[i], ids[i + 1]);
  }
  /* the side walls: under the side windows' sills down to the floor, and aft of the windows up to the roof */
  for (const s of [1, -1]) {
    const side = L.slice(1).map(([b]) => [b[0], b[1] * s, b[2]]);
    const last = side[side.length - 1], lastTop = mir(L[L.length - 1][1]);
    const xs = [], tops = [], ys = [];
    for (let i = 0; i < side.length; i++) { xs.push(side[i][0]); tops.push(side[i][2] - 0.02); ys.push(side[i][1]); }
    xs.push(rear); tops.push(zAft + 0.015); ys.push(last[1] * 1.03);
    const grid = [];
    for (const z of [0, 0.5, 1]) grid.push(xs.map((x, i) => [x, ys[i] + Math.sign(s) * 0.02 * (1 - z), mix(fl, tops[i], z)]));
    // (aft of the last post the wall rises to the roof's outer edge, a little over it)
    grid.push(xs.map((x, i) => [x, ys[i], tops[i]]));
    m.grid(grid, (i) => C("lining", i < 1 ? 0.45 : i < 2 ? 0.62 : 0.85), { occ: 0.6, flip: s < 0 });
    // (between the last post's top and the roof, aft: a panel)
    const lt = [lastTop[0], lastTop[1] * -s * -1, lastTop[2]];
    lt[1] = Math.abs(lt[1]) * s;
    // (its lower edge a little under the wall's top, which rises from the last sill to the roof's edge: they overlap)
    m.face([[last[0], last[1], last[2] - 0.03], [rear, last[1] * 1.03, last[2] - 0.03], [rear, last[1] * 1.03, zAft + 0.015], [lt[0], lt[1], lt[2] + 0.045]], C("lining", 0.88), { occ: 0.6, n: [0, -s, 0] });
    // the side console along the wall, its top painted
    if (spec.console) {
      // (it starts about at the knees, the tiller at its front; forward of it the outboard panel down to the floor)
      // (against the side wall where the pilot sits, at the sliding window's post; the first officer's mirrored: ys are
      // signed, so its own side, not a second console beside the captain's reaching into the seat)
      const cz = spec.console.z, cw = spec.console.w, y0 = Math.abs(ys[Math.min(1, side.length - 1)]) * 0.99, x0 = Math.min(side[0][0] - 0.12, spec.console.x0 ?? 0.55);
      const Fc = frame([mix(x0, rear + 0.2, 0.5), s * (y0 - cw / 2), cz], [0, -s, 0], [1, 0, 0], [0, 0, 1]);
      const half = (x0 - rear - 0.2) / 2;
      m.prism(Fc, [[-cw / 2, -half], [cw / 2, -half], [cw / 2, half], [-cw / 2, half]], fl - cz, 0, C("panel", 0.95), { uv: tile("side"), occ: 0.42, bevel: 0.012, side: C("lining", 0.6) });
    }
  }
  /* on each side: a sun visor folded up over the first side window, the sliding window's handle */
  if (!spec.ga) for (const s of [1, -1]) {
    const [b1, t1] = L[1], [b2, t2] = L[2];
    const top = lerp3([t1[0], t1[1] * s, t1[2]], [t2[0], t2[1] * s, t2[2]], 0.5), inn = norm(sub(centre, top));
    const Fv = frame(add(top, add(mul(inn, 0.07), [0, 0, -0.06])), norm([t2[0] - t1[0], (t2[1] - t1[1]) * s, 0]), [0, 0, 1], inn);
    m.box(Fv, 0, 0, 0, Math.min(0.2, Math.abs(t2[0] - t1[0]) * 0.4), 0.05, 0.004, C("frame", 0.8), { r: 0.015, bevel: 0.003, occ: 0.55 });
    const bot = lerp3([b1[0], b1[1] * s, b1[2]], [b2[0], b2[1] * s, b2[2]], 0.75), ib = norm(sub(centre, bot));
    const Fh = frame(add(bot, add(mul(ib, 0.08), [0, 0, 0.07])), [1, 0, 0], [0, 0, 1], ib);
    m.box(Fh, 0, 0, 0.02, 0.07, 0.016, 0.02, col("#1E2226"), { r: 0.012, bevel: 0.006, occ: 0.7, m: 5 });
  }
  /* the rear wall with the door: closed, as wide as the side walls reach at the back and as high as the ceiling's
     crown (narrower or lower, slits showed the outside at the corners, along the floor and under the ceiling) */
  const back = Math.max(spec.wall, Math.abs(L[L.length - 1][0][1]) * 1.03 + 0.06), crown = rz + 0.08;
  m.face([[rear, back, fl - 0.02], [rear, -back, fl - 0.02], [rear, -back, crown], [rear, back, crown]], C("lining", 0.7), { n: [1, 0, 0], occ: 0.45 });
  // (the circuit breaker panels on the rear wall either side of the door: dark, their rows of breakers painted as dots)
  for (const s of [1, -1]) {
    const Fb = frame([rear + 0.008, s * (back * 0.62), fl + 1.05], [0, -s, 0], [0, 0, 1], [1, 0, 0]);
    m.box(Fb, 0, 0, 0.006, back * 0.22, 0.32, 0.006, col("#2C3136"), { bevel: 0.004, occ: 0.4 });
  }
  {
    const Fd = frame([rear + 0.005, 0, fl + 0.95], [0, -1, 0], [0, 0, 1], [1, 0, 0]);
    m.box(Fd, 0, 0, 0.01, 0.4, 0.95, 0.012, C("lining", 0.55), { bevel: 0.01, occ: 0.45 });
    m.cyl(Fd, 0.3, 0.05, 0.02, 0.06, 0.018, 0.018, col("#8A9096"), { occ: 0.5, m: 5 });
  }
  /* the nose under the windscreen, closed: its sides the side walls run on forward of the corner posts, below the
     windscreen's line of sight, down to the floor (the panel's and the glareshield's ends, wider on some decks, go
     into them); its front from just under the windscreen's foot down to the floor, a backing (material 7) that the
     glareshield, the panel and the knee panels stand in front of, there only so that no slit between them can ever
     open to the outside */
  const hull = hullOf(spec), Pn = spec.panel, [cX, cY, cZ] = hull.corner, tn = Pn.tilt * R;
  // (the sides in line with the side walls' front edge, which leans out 2 cm toward the floor, a hair inboard of it)
  const feet = L.map(([b]) => b), knee = Pn.x - Math.tan(tn) * (Pn.zTop - Pn.zBot) + 0.25;
  const yS = (z) => cY - 0.003 + 0.02 * clamp(1 - (z - fl) / (cZ - 0.02 - fl), 0, 1);
  const xN = Math.max(feet[0][0], Pn.x + 0.1, knee + 0.05, (spec.pedestal?.x0 ?? 0) + 0.06) + 0.02;
  const z1 = Math.min(Pn.zTop - 0.02, Math.min(...feet.slice(0, 2).map((b) => b[2])) - 0.05);
  {
    // (per row the corner and the middle, x forward of the panel's top and of the knee panels' foot)
    const rows = [feet.slice(0, 2).map((b) => [b[0] - 0.008, b[1], b[2] - 0.02]), feet.slice(0, 2).map((b, i) => [Math.max(b[0], Pn.x + 0.06), i ? yS(z1) : 0, z1]),
      feet.slice(0, 2).map((b, i) => [xN, i ? yS(fl) : 0, fl - 0.03])];
    m.grid(rows.map(([mid, cor]) => [cor, mid, mir(cor)]), C("lining", 0.4), { occ: 0.3, m: 7 });
    for (const s of [1, -1]) {
      const side = rows.map(([, cor]) => [[cX - 0.01, s * yS(cor[2]), cor[2]], [cor[0], s * cor[1], cor[2]]]);
      m.grid(side, C("lining", 0.55), { occ: 0.5, flip: s < 0 });
    }
  }
  /* the floor, forward under the nose */
  m.face([[rear, back, fl], [xN + 0.05, back, fl], [xN + 0.05, -back, fl], [rear, -back, fl]], C("floor"), { n: [0, 0, 1], occ: 0.3 });

  glareshield(m, spec, S, C, tile, hull);
  mainPanel(m, spec, S, C, tile, hull);
  if (spec.pedestal) pedestal(m, spec, S, C, tile, o);
  if (spec.overhead) overhead(m, spec, C, tile);
  controls(m, spec, S, C, tile);
  seats(m, spec, C);
  return { mesh: m, S };
}

/* the glareshield: its top from the windscreen's lower edge back to the lip, the lip's face (the autopilot panel in
   its middle, the EFIS panels a side), the hood's underside down to the main panel */
function glareshield(m, spec, S, C, tile, hull) {
  const g = spec.glare, P = spec.panel, cY = hull.corner[1];
  // (the lip with a point at the corner posts' y too, where it reaches past them: the windows' lower edge turns there)
  const lipL = g.lip.slice(), k = lipL.findIndex(([y]) => y > cY + 0.01);
  if (k > 0 && cY - lipL[k - 1][0] > 0.01) { const [y0, x0, z0] = lipL[k - 1], [y1, x1, z1] = lipL[k], f = (cY - y0) / (y1 - y0); lipL.splice(k, 0, [cY, mix(x0, x1, f), mix(z0, z1, f)]); }
  // (a column on the middle too: the windscreen's foot has its corner there, at the middle post)
  const lip = [...lipL.slice(1).reverse().map(([y, x, z]) => [x, y, z]), ...lipL.map(([y, x, z]) => [x, y ? -y : 0, z])], r = 0.03, round = [];
  // (its front edge along the windows' lower edge at the lip's y: tucked behind the windscreen's glass and a little
  // over its foot, so no slit opens between the glass and the glareshield from the eye above; outboard of the corner
  // posts (the ears) under the side windows' sills, never behind the lip (the top folded over itself there))
  const footOf = (xl, y) => {
    const e = hull.footAt(y);
    if (Math.abs(y) <= cY) return e;
    return hull.sillAtX(Math.max(e[0], xl + r + 0.02));
  };
  const frontAt = (xl, y) => {
    const e = footOf(xl, y);
    if (Math.abs(y) > cY) return [e[0], Math.sign(y) * (e[1] - 0.01), e[2] - 0.012];
    const { up, inn } = hull.pane;
    const o = add(mul(up, 0.012), mul(inn, 0.006));
    return [e[0] + o[0], y + (y ? Math.sign(y) * o[1] : 0), e[2] + o[2]];
  };
  for (let k = 0; k <= 4; k++) { const a = (90 + k * 22.5) * R; round.push(lip.map(([x, y, z]) => [x + r + Math.cos(a) * r, y, z - r + Math.sin(a) * r])); }
  // (each surface run on at both ends to the side wall and a little into it, at the same height: the glareshield
  // meets the wall and the corner post instead of ending in the air beside them)
  const toWall = (row) => row.map((p, j) => (j === 0 || j === row.length - 1 ? [p[0], Math.sign(p[1]) * Math.max(Math.abs(p[1]), hull.wallY(p[0]) + 0.015), p[2]] : p));
  const ends = (rows) => rows.map((row) => toWall([row[0], ...row, row[row.length - 1]]));
  const top = ends([lip.map(([x, y]) => frontAt(x, y)),
    lip.map(([x, y, z]) => { const e = footOf(x, y); return [mix(e[0], x + r, 0.55), y, mix(e[2], z, 0.8) + 0.008]; }),
    ...round]);
  m.grid(top, C("glare"), { occ: 0.72 });
  // (the lip's face and the hood's underside down to the panel's top)
  const face = ends([lip.map(([x, y, z]) => [x, y, z - r]), lip.map(([x, y, z]) => [x - 0.004, y, z - g.h]), lip.map(([x, y, z]) => [x + 0.03, y, z - g.h - 0.012])]);
  const ymax = Math.abs(lipL[lipL.length - 1][0]) || 1, gt = tile("glface");
  m.grid(face, C("glare", 1.15), { occ: 0.75, flip: true, m: 1, uv: (i, j) => [mix(gt[0], gt[2], (ymax - clamp(face[0][j][1], -ymax, ymax)) / (2 * ymax)), i === 0 ? gt[3] : gt[1]] });
  // (the underside from a line on the face's lowest strip, so the two overlap, into the panel's slab under its top:
  // ending over it, it left a slit over the panel's top down to the nose)
  const under = ends([lip.map(([x, y, z]) => [x + 0.02, y, z - g.h - 0.0084]), lip.map(([x, y, z]) => [P.x + 0.03, y * 0.98, P.zTop - 0.01])]);
  m.grid(under, C("glare", 0.6), { occ: 0.25, flip: true });
  // the autopilot panel (Airbus FCU, Boeing MCP) in the lip's middle and the EFIS panels a side
  if (g.ap) {
    const x = lipL[0][1] - 0.006, z = lipL[0][2] - g.h / 2 - 0.004;
    const Fa = panelFrame([x, 0, z], 4);
    m.box(Fa, 0, 0, g.ap.d / 2, g.ap.w / 2, g.ap.h / 2, g.ap.d / 2, C("ap"), { uv: tile("fcu"), bevel: 0.006, occ: 0.85 });
    // (its knobs and the windows over them, where the layout has them: site/cockpit-panels.mjs)
    const L = AP[styleOf(spec.th)], U = (f) => (f - 0.5) * g.ap.w, V = (f) => (0.5 - f) * g.ap.h, d = g.ap.d;
    for (const f of L.knobs) {
      m.cyl(Fa, U(f), V(L.ky), d, d + 0.016, 0.0165, 0.0155, C("knob"), { capC: C("knob", 1.5), occ: 0.9, m: 5, seg: 24, knurl: 0.07 });
      m.cyl(Fa, U(f), V(L.ky), d + 0.016, d + 0.026, 0.0115, 0.0105, C("knob", 1.25), { capC: C("knob", 1.8), occ: 0.9, m: 5, seg: 20, knurl: 0.06 });
    }
    if (L.wheel) m.box(Fa, U(L.wheel), V(L.ky), d + 0.006, 0.008, 0.016, 0.006, col("#202326"), { r: 0.006, bevel: 0.003, occ: 0.9, m: 5 });
    L.windows.forEach((f, i) => S.displays.push({ page: "lcd", sub: [i, 0, L.windows.length, 1], F: Fa, x: U(f), y: V(L.wy), z: d + 0.001, w: g.ap.w * L.ww, h: g.ap.h * L.wh }));
    // (the buttons whose lights follow the flight: their lit bars, one share each of the "apl" page)
    const airbusAp = styleOf(spec.th) === "airbus", LIVE = airbusAp ? { AP1: "ap", AP2: "ap2", "A/THR": "athr", LOC: "loc", APPR: "appr", FD: "fd", LS: "ls" } : { "CMD A": "ap", VNAV: "vnav", LNAV: "lnav", "ALT HLD": "alt", APP: "appr", "VOR LOC": "loc" };
    S.apl = []; const apd = [];
    const live = (Fr, x, y, z, w, h, key) => { const dd = { page: "apl", F: Fr, x, y, z, w, h }; S.apl.push(key); apd.push(dd); S.displays.push(dd); };
    const bw = (airbusAp ? 0.05 : 0.042) * g.ap.w, bh = 0.2 * g.ap.h;
    for (const [u, v, t] of L.buttons) if (LIVE[t]) live(Fa, U(u), V(v + 0.056), d + 0.0012, bw * 0.62, bh * 0.16, LIVE[t]);
    if (g.efis) for (const s of [1, -1]) {
      const yy = g.efis * s, xx = lipL[0][1] - 0.004 - Math.max(0, Math.abs(yy) - 0.5) * 0.1;
      const Fe = panelFrame([xx, yy, z], 4), E = EFIS[styleOf(spec.th)], ew = g.efisW, eh = g.ap.h * 0.95;
      m.box(Fe, 0, 0, 0.015, ew / 2, eh / 2, 0.015, C("ap"), { uv: tile("efis"), bevel: 0.005, occ: 0.85 });
      for (const f of E.knobs) m.cyl(Fe, (f - 0.5) * ew, (0.5 - E.ky) * eh, 0.03, 0.046, 0.015, 0.0135, C("knob"), { capC: C("knob", 1.6), occ: 0.9, m: 5, seg: 20, knurl: 0.07 });
      if (E.window) S.displays.push({ page: "baro", F: Fe, x: (E.window[0] - 0.5) * ew, y: (0.5 - E.window[1]) * eh, z: 0.0305, w: E.window[2] * ew, h: E.window[3] * eh });
      for (const [u, v, t] of E.buttons) if (LIVE[t]) live(Fe, (u - 0.5) * ew, (0.5 - (v + 0.05)) * eh, 0.0306, 0.085 * ew * 0.62, 0.18 * eh * 0.16, LIVE[t]);
    }
    apd.forEach((dd, i) => { dd.sub = [i, 0, apd.length, 1]; });
  }
}

/* the main panel: a slab tilted back, painted, with each screen in its bezel and the round standby instruments */
function mainPanel(m, spec, S, C, tile, hull) {
  const P = spec.panel, t = P.tilt * R, zc = (P.zTop + P.zBot) / 2, hh = (P.zTop - P.zBot) / 2 / Math.cos(t);
  const xc = P.x - Math.tan(t) * (P.zTop - zc);
  const Fp = panelFrame([xc, 0, zc], P.tilt);
  m.prism(Fp, [[-P.half, -hh], [P.half, -hh], [P.half, hh], [-P.half, hh]], -0.06, 0, C("panel"), { uv: tile(spec.ga ? "ga" : "main"), bevel: 0.01, occ: 0.42 });
  // (where the side wall lies further out than the panel's ends, the panel runs on plain to the wall and into it,
  // past the 2 cm the wall leans out toward the floor, a hair behind its painted face)
  const xTop = P.x, xBot = P.x - Math.tan(t) * (P.zTop - P.zBot), reach = Math.max(hull.wallY(xTop), hull.wallY(xBot)) + 0.03;
  if (reach > P.half + 0.004) for (const s of [1, -1]) {
    const a = s * (P.half - 0.012), b = s * reach;
    m.prism(Fp, s > 0 ? [[a, -hh], [b, -hh], [b, hh], [a, hh]] : [[b, -hh], [a, -hh], [a, hh], [b, hh]], -0.06, -0.002, C("panel", 0.8), { bevel: 0.004, occ: 0.42 });
  }
  const place = (y, z) => [-y, (z - zc) / Math.cos(t)];
  for (const [page, y0, z, w, h, mirrored] of spec.displays) {
    for (const y of mirrored ? [y0, -y0] : [y0]) {
      const [u, v] = place(y, z);
      // (the bezel, a frame a little proud of the panel, the screen set into it)
      m.prism(Fp, rrect(u - w / 2 - 0.018, v - h / 2 - 0.018, u + w / 2 + 0.018, v + h / 2 + 0.018, 0.012), 0, 0.016, col("#1A1D21"), { bevel: 0.005, occ: 0.45, side: col("#121417") });
      if (page === "six") {
        // (the six round instruments: their rims, each a share of the page)
        for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
          const cu = u - w / 2 + (w / 3) * (j + 0.5), cv = v + h / 2 - (h / 2) * (i + 0.5), r = Math.min(w / 3, h / 2) * 0.47;
          m.cyl(Fp, cu, cv, 0.016, 0.03, r * 1.08, r * 1.04, col("#141517"), { occ: 0.5, cap: false, seg: 24 });
          S.displays.push({ page: "six", sub: [j, i, 3, 2], F: Fp, x: cu, y: cv, z: 0.017, w: r * 2, h: r * 2, round: r });
        }
        S.lights.push([...at(Fp, u, v, 0.1), 0.6]);
        continue;
      }
      S.displays.push({ page, F: Fp, x: u, y: v, z: 0.0175, w, h });
      S.lights.push([...at(Fp, u, v, 0.12), w * h * 20]);
    }
  }
  // the gear lever: right of the middle screens, its wheel-shaped knob, down
  if (!spec.ga) {
    const [u, v] = spec.gear ? place(...spec.gear) : styleOf(spec.th) === "airbus" ? place(-0.16, -0.6) : [(0.7 - 0.5) * 2 * P.half, hh - (0.42 * 2 * hh)];
    // (its slot; the lever itself moves with the gear, made with the other levers: site/cockpit3d.mjs)
    m.box(Fp, u, v, 0.004, 0.012, 0.07, 0.004, col("#0E1012"), { bevel: 0.002, occ: 0.4 });
    S.levers.push({ kind: "gear", F: Fp, u, v });
  }
  // the standby instruments, live: the integrated standby display (isis: Airbus ISIS, Boeing ISFD), a square screen in
  // its bezel; or the round standby horizon (att), airspeed indicator (asi) and altimeter (alt) of the older decks
  for (const [y, z, kind = "att"] of spec.standby || []) {
    const [u, v] = place(y, z);
    if (kind === "isis") {
      m.prism(Fp, rrect(u - 0.052, v - 0.052, u + 0.052, v + 0.052, 0.008), 0, 0.02, col("#1A1D21"), { bevel: 0.004, occ: 0.45, side: col("#121417") });
      S.displays.push({ page: "isis", F: Fp, x: u, y: v, z: 0.0205, w: 0.078, h: 0.078 });
      continue;
    }
    m.cyl(Fp, u, v, 0, 0.02, 0.045, 0.043, col("#1A1D21"), { occ: 0.45, cap: false, seg: 20 });
    S.displays.push({ page: kind === "asi" ? "sasi" : kind === "alt" ? "salt" : "stby", F: Fp, x: u, y: v, z: 0.012, w: 0.078, h: 0.078, round: 0.039 });
  }
  // (under the panel: the knee panels, dark, down to the floor)
  // (from wall to wall, their top edge inside the panel's slab, a little over its lower edge: no slit under the panel)
  const yb = P.zBot, xb = P.x - Math.tan(t) * (P.zTop - yb), kw = Math.max(P.half, hull.wallY(xb) + 0.03, hull.wallY(xb + 0.25) + 0.03);
  m.face([[xb + 0.02, kw, yb + 0.015], [xb + 0.02, -kw, yb + 0.015], [xb + 0.25, -kw, spec.floor], [xb + 0.25, kw, spec.floor]], C("panel", 0.45), { n: [-1, 0, 0.3], occ: 0.2 });
  // (the panel's top edge: a dark strip where it meets the hood)
}

/* the pedestal: its forward slope with the flight computers (or keyboards), the top with the levers, the radio panels
   aft; Boeing's trim wheels a side, the turboprops' power and condition levers */
function pedestal(m, spec, S, C, tile, o) {
  const p = spec.pedestal, w = p.w / 2, fl = spec.floor, P = spec.panel;
  const xf = p.x0, zf = p.zf ?? P.zBot + 0.02, xs = p.x0 - p.slope, zs = p.z, xa = p.x1;
  // (its outline from the side: the front under the panel, the slope, the top, the back)
  const prof = [[xf + 0.02, fl], [xf + 0.02, zf], [xs, zs], [xa, zs - 0.03], [xa, fl]];
  for (const s of [1, -1]) m.face(prof.map(([x, z]) => [x, w * s, z]), C("panel", 0.8), { n: [0, s, 0], occ: 0.5 });
  m.face([[xa, w, fl], [xa, -w, fl], [xa, -w, zs - 0.03], [xa, w, zs - 0.03]], C("panel", 0.6), { n: [-1, 0, 0], occ: 0.4 });
  // the forward slope: the flight computers' faces (or the keyboards) on it
  const ang = Math.atan2(zs - zf, xf - xs) / R, Fs = frame(lerp3([xf, 0, zf], [xs, 0, zs], 0.5), [0, -1, 0], norm([xf - xs, 0, zf - zs]), norm([Math.sin(ang * R), 0, Math.cos(ang * R)]));
  const sl = Math.hypot(xf - xs, zf - zs) / 2;
  m.prism(Fs, [[-w, -sl], [w, -sl], [w, sl], [-w, sl]], -0.03, 0, C("panel", 0.95), { uv: tile(p.kccu ? "kccu" : "mcdu"), bevel: 0.006, occ: 0.42 });
  const nm = p.mcdu || 0;
  for (let i = 0; i < nm; i++) {
    const u = nm === 1 ? 0 : (-0.5 + i / (nm - 1)) * w * (nm === 3 ? 1.3 : 1.0), sw = Math.min(0.11, (w * 2) / nm - 0.04);
    m.prism(Fs, rrect(u - sw / 2 - 0.01, sl * 0.25, u + sw / 2 + 0.01, sl * 0.95, 0.008), 0, 0.01, col("#1A1D21"), { bevel: 0.003, occ: 0.55 });
    S.displays.push({ page: "mcdu", F: Fs, x: u, y: sl * 0.6, z: 0.0115, w: sw, h: sl * 0.62 });
  }
  if (p.touch) for (let i = 0; i < p.touch; i++) {
    const u = (i - (p.touch - 1) / 2) * w * 0.9;
    m.prism(Fs, rrect(u - 0.07, -sl * 0.6, u + 0.07, sl * 0.8, 0.01), 0, 0.012, col("#15171A"), { bevel: 0.003, occ: 0.55 });
    S.displays.push({ page: "mfd", F: Fs, x: u, y: sl * 0.1, z: 0.0135, w: 0.12, h: sl * 1.25 });
  }
  // the top: the levers' quadrant forward, the radio panels aft
  const Ft = frame([mix(xs, xa, 0.5), 0, mix(zs, zs - 0.03, 0.5)], [0, -1, 0], norm([xs - xa, 0, 0.03]), [0.02, 0, 1]);
  const tl = Math.hypot(xs - xa, 0.03) / 2;
  m.prism(Ft, [[-w, -tl], [w, -tl], [w, tl], [-w, tl]], -0.02, 0, C("panel", 0.95), { uv: tile("ped"), bevel: 0.008, occ: 0.42 });
  // (the transponder's window aft on the pedestal, its code live)
  m.prism(Ft, rrect(-0.06, -tl * 0.62, 0.06, -tl * 0.62 + 0.04, 0.004), 0, 0.006, col("#121417"), { bevel: 0.002, occ: 0.6 });
  S.displays.push({ page: "xpdr", F: Ft, x: 0, y: -tl * 0.62 + 0.02, z: 0.0065, w: 0.1, h: 0.025 });
  // (the quadrant: a raised block on the forward third of the top, the levers in its slots)
  const qx = xs - 0.18, qz = zs + 0.02, n = Math.max(1, o.levers || p.levers || 2), qw = p.kind === "turboprop" ? w * 0.8 : Math.min(w * 0.7, 0.07 * n + 0.08);
  const Fq = frame([qx, 0, qz], [0, -1, 0], [1, 0, 0], [0, 0, 1]);
  m.box(Fq, 0, 0, -0.01, qw, 0.13, 0.05, C("panel", 0.75), { bevel: 0.02, occ: 0.42, uv: tile("plain") });
  const lever = (y, len, handle, c, kind, idx) => {
    const base = [qx - 0.02, y, qz + 0.02];
    S.levers.push({ base, y, len, handle, c, kind, idx });
  };
  if (p.kind === "turboprop") {
    for (let i = 0; i < 2; i++) lever(w * 0.5 - i * w * 0.32, 0.17, "power", col("#2B2F34"), "power", i);
    for (let i = 0; i < 2; i++) lever(-w * 0.18 - i * w * 0.32, 0.13, "cond", col("#8A2A22"), "cond", i);
  } else for (let i = 0; i < n; i++) lever((i - (n - 1) / 2) * (p.kind === "airbus" ? -0.06 : -0.07), p.kind === "airbus" ? 0.16 : 0.18, p.kind, C("lever"), "thrust", i);
  // (the speed brake lever left, the flaps' right on the Boeing and its like; Airbus: the trim wheels a side of the quadrant)
  if (p.kind !== "turboprop") {
    const by = p.kind === "airbus" ? 0.075 + 0.12 : qw + 0.035;
    S.levers.push({ base: [qx - 0.03, by, qz + 0.02], y: by, len: 0.13, handle: "brake", c: col("#5A6067"), kind: "brake" });
    S.levers.push({ base: [qx - 0.05, -by, qz + 0.02], y: -by, len: 0.12, handle: "flap", c: col("#E8E8E2"), kind: "flap" });
  }
  // the Airbus quadrant: its gate plates a side of the levers (TOGA, FLX MCT, CL, IDLE, REV), the pitch trim wheels
  // outboard of them with their white stripes, the engine masters and the ENG MODE knob aft, the flaps' gate right
  if (p.kind === "airbus") {
    const gw = 0.075;
    for (const s of [1, -1]) {
      const Fg = frame([qx, s * gw, qz + 0.05], [s > 0 ? -1 : 1, 0, 0], [0, 0, 1], [0, s, 0]);
      m.box(Fg, 0, 0, 0.003, 0.12, 0.045, 0.003, C("panel", 0.7), { uv: tile("thr"), bevel: 0.002, occ: 0.7, back: true, side: C("panel", 0.5) });
      const Fw = frame([qx - 0.02, s * (gw + 0.05), qz - 0.01], [1, 0, 0], [0, 0, 1], [0, s, 0]);
      m.cyl(Fw, 0, 0, -0.016, 0.016, 0.095, 0.095, col("#17191C"), { seg: 32, occ: 0.6, capC: col("#1E2125") });
      m.cyl(Fw, 0, 0, -0.004, 0.004, 0.0965, 0.0965, col("#E2E2DC"), { seg: 32, occ: 0.6, cap: false });
    }
    // (the engine masters: two levers in their guarded panel, the mode knob between)
    const xe = qx - 0.24, Fe = frame([xe, 0, zs - 0.005], [0, -1, 0], [1, 0, 0], [0.03, 0, 1]);
    m.box(Fe, 0, 0, 0.004, 0.13, 0.06, 0.004, C("panel", 0.85), { uv: tile("eng"), bevel: 0.003, occ: 0.6 });
    for (const s of [1, -1]) {
      m.box(Fe, s * 0.07, 0, 0.018, 0.004, 0.035, 0.012, col("#8E1B1B"), { bevel: 0.002, occ: 0.6 });
      m.box(Fe, s * 0.04, 0, 0.018, 0.004, 0.035, 0.012, col("#8E1B1B"), { bevel: 0.002, occ: 0.6 });
      m.cyl(Fe, s * 0.055, 0.0, 0.008, 0.016, 0.009, 0.009, col("#2A2D31"), { occ: 0.6 });
      m.tube([at(Fe, s * 0.055, 0, 0.014), at(Fe, s * 0.055, -0.012, 0.05)], 0.0045, col("#B9BEC3"), { occ: 0.7, m: 5, seg: 8 });
      m.cyl(frame(at(Fe, s * 0.055, -0.013, 0.052), Fe.u, Fe.v, Fe.w), 0, 0, -0.008, 0.008, 0.009, 0.009, col("#1C1F23"), { occ: 0.7, seg: 12 });
    }
    m.cyl(Fe, 0, -0.01, 0.008, 0.024, 0.016, 0.014, col("#23272C"), { capC: col("#3A3F45"), occ: 0.7, m: 5, seg: 16 });
    // (the flaps' gate, right of the quadrant)
    const Ff = frame([qx - 0.06, -(gw + 0.12), zs + 0.004], [0, -1, 0], [1, 0, 0], [0.03, 0, 1]);
    m.box(Ff, 0, 0, 0.003, 0.035, 0.06, 0.003, C("panel", 0.8), { uv: tile("flapg"), bevel: 0.002, occ: 0.6 });
  }
  if (p.trim) {
    const r = 0.14;
    for (const s of [1, -1]) {
      const Fw = frame([qx - (p.trim ? 0.06 : 0), s * (w + (p.trim ? 0.012 : -0.0)), zs - (p.trim ? 0.1 : 0.02)], [1, 0, 0], [0, 0, 1], [0, s, 0]);
      const Fw2 = Fw;
      m.cyl(Fw2, 0, 0, -0.02, 0.02, r, r, col("#1A1C1F"), { seg: 28, occ: 0.6, capC: col("#202326") });
      // (the white stripe round the wheel)
      m.cyl(Fw2, 0, 0, 0.0, 0.021, r * 1.004, r * 1.004, col("#D8D8D2"), { seg: 28, occ: 0.6, cap: false });
    }
  }
}

/* the overhead panel: a slab under the ceiling, its front low over the windscreen, painted */
function overhead(m, spec, C, tile) {
  const o = spec.overhead, mid = [(o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2];
  const v = norm([o.x1 - o.x0, 0, o.z1 - o.z0]), u = [0, -1, 0], w = norm(cross(u, v));
  const Fo = frame(mid, u, v, w), hl = Math.hypot(o.x1 - o.x0, o.z1 - o.z0) / 2;
  m.prism(Fo, [[-o.w, -hl], [o.w, -hl], [o.w, hl], [-o.w, hl]], -0.12, 0, C("panel"), { uv: tile("oh"), bevel: 0.015, occ: 0.5, side: C("lining", 0.7) });
  // (its frame: a lip round it in the lining's colour)
  m.prism(Fo, [[-o.w - 0.04, -hl - 0.04], [o.w + 0.04, -hl - 0.04], [o.w + 0.04, hl + 0.02], [-o.w - 0.04, hl + 0.02]], -0.16, -0.02, C("lining", 0.75), { occ: 0.5, bevel: 0.02 });
}

/* the controls: sidesticks on the side consoles or yokes on their columns; the Airbus tables */
function controls(m, spec, S, C, tile) {
  const P = spec.panel, eyeY = spec.eyeY;
  for (const s of [1, -1]) {
    if (spec.sidestick && spec.console) {
      const cz = spec.console.z, y = s * (spec.wall - spec.console.w * 0.55), x = 0.22;
      const Fb = frame([x, y, cz], [0, -1, 0], [1, 0, 0], [0, 0, 1]);
      m.box(Fb, 0, 0, 0.002, 0.065, 0.085, 0.003, col("#1A1C1F"), { r: 0.012, bevel: 0.002, occ: 0.8 });
      for (let k = 0; k < 4; k++) m.cyl(Fb, 0, 0, 0.004 + k * 0.011, 0.004 + (k + 1) * 0.011, 0.05 - k * 0.0065, 0.046 - k * 0.0065, col(k % 2 ? "#1D1F22" : "#131517"), { seg: 20, occ: 0.8, cap: k === 3 });
      const P0 = [[0, 0, 0.044], [0.006, 0.003, 0.08], [0.014, 0.007, 0.12], [0.02, 0.009, 0.15], [0.024, 0.01, 0.172], [0.026, 0.01, 0.186]].map(([a, b, c]) => [x + a, y + s * b, cz + c]);
      m.tube(P0, [0.012, 0.018, 0.023, 0.024, 0.02, 0.008], col("#1E2125"), { occ: 0.9, seg: 16, m: 5 });
      m.cyl(frame([x + 0.022, y - s * 0.004, cz + 0.184], [0, -1, 0], [1, 0, 0], [0.15, 0, 1]), 0, 0, -0.004, 0.005, 0.0075, 0.007, col("#C21F26"), { occ: 0.9, seg: 12 });
      m.box(frame([x + 0.042, y + s * 0.008, cz + 0.135], [0, -1, 0], [0, 0, 1], [1, 0, 0]), 0, 0, 0, 0.007, 0.012, 0.005, col("#3A3E43"), { r: 0.003, bevel: 0.002, occ: 0.85, m: 5 });
      const Ft = frame([x + 0.2, y + s * 0.02, cz + 0.004], [0, -1, 0], [1, 0, 0], [0, 0, 1]);
      m.cyl(Ft, 0, 0, 0, 0.014, 0.048, 0.046, col("#202326"), { seg: 24, occ: 0.8, capC: col("#2A2E33") });
      m.cyl(Ft, 0.03, 0.0, 0.014, 0.04, 0.007, 0.006, col("#2A2E33"), { occ: 0.85, m: 5 });
      // (the armrest beside it, inboard)
      const Fa = frame([x - 0.25, y - s * 0.12, cz + 0.12], [0, -1, 0], [1, 0, 0], [0, 0, 1]);
      m.box(Fa, 0, 0, 0, 0.035, 0.14, 0.025, C("seat2"), { r: 0.03, bevel: 0.015, occ: 0.6, m: 6 });
    }
    if (spec.tables) {
      // (stowed: only its front edge shows under the outer panel)
      const tz = P.outerBot ?? P.zBot, Ft = frame([P.x - Math.tan(P.tilt * R) * (P.zTop - tz) + 0.2, s * eyeY, tz - 0.015], [0, -1, 0], [1, 0, 0], [0, 0, 1]);
      m.box(Ft, 0, 0, -0.012, 0.24, 0.08, 0.012, col("#262B31"), { r: 0.02, bevel: 0.006, occ: 0.3, side: col("#4A535C") });
    }
    // (the nose wheel's tiller: a black wheel low on the side wall ahead of the captain, the Boeings and their kin)
    if (spec.tiller && s > 0) {
      const Ft = frame([0.38, spec.wall - 0.13, (spec.console?.z ?? -0.6) + 0.1], [1, 0, 0], [0, 0.35, 1], [0, -1, 0.35]);
      m.cyl(Ft, 0, 0, 0, 0.014, 0.085, 0.085, col("#16181B"), { seg: 22, occ: 0.5, cap: false });
      m.cyl(Ft, 0, 0, 0, 0.03, 0.018, 0.016, col("#2A2D31"), { seg: 12, occ: 0.5 });
      m.tube([at(Ft, 0.07, 0.04, 0.012), at(Ft, 0.07, 0.04, 0.06)], 0.008, col("#16181B"), { occ: 0.55, seg: 8 });
    }
    if (spec.yoke || spec.ga) {
      const y = s * eyeY, ga = spec.ga;
      // (the column from the floor, or out of the panel on a small aircraft)
      const hub = ga ? [P.x - 0.24, y, -0.4] : [P.x - 0.26, y, P.zBot + 0.36];
      if (ga) m.tube([[P.x + 0.02, y, -0.4], hub], 0.012, col("#9DA2A7"), { occ: 0.5, m: 5 });
      else m.tube([[P.x - 0.12, y, spec.floor], [P.x - 0.17, y, P.zBot - 0.1], add(hub, [0.03, 0, -0.06])], 0.038, C("panel", 1.15), { occ: 0.55, m: 5 });
      // (the wheel: a hub and two horns, ram's horns on the Boeing and the regionals, a W on the small aircraft)
      const H = frame(hub, [0, -1, 0], [0, 0, 1], [-1, 0, 0.25]);
      m.box(H, 0, 0, 0, ga ? 0.05 : 0.07, ga ? 0.03 : 0.045, 0.03, col(ga ? "#26282B" : "#2A2E33"), { r: 0.015, bevel: 0.01, occ: 0.6 });
      for (const k of [1, -1]) {
        const pts = ga ? [[0.04, 0.0], [0.11, -0.01], [0.15, 0.04], [0.14, 0.08]] : [[0.05, -0.01], [0.13, -0.04], [0.19, 0.0], [0.2, 0.06], [0.18, 0.11]];
        m.tube(pts.map(([a, b]) => at(H, a * k, b, 0)), ga ? 0.014 : 0.017, col("#1C1F23"), { occ: 0.65, seg: 10 });
      }
      // (the 737's and its kin's checklist clip on the hub)
      if (!ga) m.box(H, 0, 0.0, 0.033, 0.05, 0.038, 0.004, col("#B9BDB8"), { occ: 0.6, bevel: 0.002 });
    }
  }
  // the 787's head-up displays folded up under the roof over each pilot
  if (spec.hud) for (const s of [1, -1]) {
    const Fh = frame([0.12, s * eyeY, spec.roof.z - 0.14], [0, -1, 0], [1, 0, 0.15], [0, 0, -1]);
    m.box(Fh, 0, 0, 0, 0.11, 0.08, 0.04, C("panel", 0.9), { r: 0.04, bevel: 0.015, occ: 0.5 });
    m.face([at(Fh, -0.09, 0.08, -0.04), at(Fh, 0.09, 0.08, -0.04), at(Fh, 0.09, 0.18, -0.06), at(Fh, -0.09, 0.18, -0.06)], [0.4, 0.5, 0.45], { m: 3 });
  }
  // the standby compass on the windscreen's middle post
  const cp = spec.posts[0][1];
  const Fc = frame([cp[0] - 0.08, 0, cp[2] - 0.05], [0, -1, 0], [0, 0, 1], [-1, 0, 0]);
  m.box(Fc, 0, 0, 0, 0.035, 0.03, 0.03, col("#202326"), { r: 0.01, bevel: 0.008, occ: 0.8 });
}

/* the seats: the first officer's beside, the captain's under the eye (seen looking down or round) */
function seats(m, spec, C) {
  const s0 = C("seat"), s1 = C("seat2"), fl = spec.floor, k = spec.ga ? 0.8 : 1;
  for (const s of [1, -1]) {
    const y = s * spec.eyeY, x = -0.3 * k;
    const Fs = frame([x, y, 0], [0, -1, 0], [1, 0, 0], [0, 0, 1]);
    // (the base, the cushion, the back, the headrest, the armrests)
    m.box(Fs, 0, 0, fl + 0.2, 0.18, 0.2, 0.2, col("#1E2125"), { bevel: 0.02, occ: 0.3 });
    m.box(Fs, 0, 0.02, -0.66 * k, 0.24 * k, 0.24 * k, 0.06, s0, { r: 0.06, bevel: 0.03, occ: 0.5, m: 6 });
    const Fb = frame([x - 0.3 * k, y, -0.34 * k], [0, -1, 0], [0.25, 0, 1], [1, 0, -0.25]);
    m.box(Fb, 0, 0, 0, 0.23 * k, 0.34 * k, 0.06, s0, { r: 0.08, bevel: 0.035, occ: 0.55, m: 6 });
    m.box(Fb, 0, 0.42 * k, 0.01, 0.13, 0.08, 0.05, s1, { r: 0.04, bevel: 0.025, occ: 0.6, m: 6 });
    for (const a of [1, -1]) m.box(Fs, a * 0.27 * k, -0.02, -0.5 * k, 0.03, 0.2, 0.025, s1, { r: 0.02, bevel: 0.012, occ: 0.55, m: 6 });
  }
}
