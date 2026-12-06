// The aircraft's shapes and paint for site/aircraft.mjs: per type its published dimensions (length, span, height,
// fuselage width and height, wing area and sweep, engines, wing tips, tail, gear), the models built from them, the
// airlines' liveries as colour zones, and the paint the shader puts on them (windows, doors, cockpit windows,
// cheatlines, tails). Built here from numbers only: no model, drawing or photo is copied, and no logo, wordmark,
// emblem or portrait is drawn. Also the cockpit frames per family for the fly-along view (cockpit()).
// No DOM in here: scripts and the checks import it too.

const R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- engines: nacelle diameter d and length l (metres, the cowl without the core), the core and plug behind
   it (core: its length; 0 a long duct with a mixed nozzle), a flattened intake (flat: the lower half's height),
   chevrons on the nozzle ---------- */
const ENG = {
  cfm56_5: { d: 2.0, l: 3.9, core: 0.9 }, v2500: { d: 2.1, l: 4.9, core: 0 },
  leap1a: { d: 2.4, l: 4.3, core: 0.9 }, pw1100: { d: 2.45, l: 4.6, core: 0.7 },
  cfm56_3: { d: 1.75, l: 3.3, core: 0.8, flat: 0.78 }, cfm56_7: { d: 1.9, l: 3.5, core: 1.0, flat: 0.8 },
  leap1b: { d: 2.1, l: 3.8, core: 1.0, flat: 0.9, chev: 1 }, pw1500: { d: 2.15, l: 4.0, core: 0.7 },
  cf34_8e: { d: 1.5, l: 3.2, core: 0.5 }, cf34_10e: { d: 1.65, l: 3.6, core: 0.6 }, pw1900: { d: 2.0, l: 3.9, core: 0.6 },
  cf34_3: { d: 1.3, l: 3.1, core: 0.35 }, cf34_8c: { d: 1.45, l: 3.4, core: 0.4 }, ae3007: { d: 1.25, l: 3.0, core: 0 },
  tay: { d: 1.45, l: 3.6, core: 0 }, jt8d: { d: 1.4, l: 4.6, core: 0 }, br715: { d: 1.6, l: 4.2, core: 0 },
  rb211: { d: 2.3, l: 4.4, core: 0 }, cf6: { d: 2.8, l: 4.8, core: 1.5 }, cf6_50: { d: 2.75, l: 4.9, core: 1.6 },
  trent700: { d: 3.0, l: 5.2, core: 1.5 }, trent7000: { d: 3.4, l: 5.5, core: 1.4 },
  cfm56_5c: { d: 2.2, l: 5.0, core: 0 }, trent500: { d: 2.7, l: 5.5, core: 0 },
  trentxwb: { d: 3.6, l: 6.0, core: 1.5 }, ge90_94: { d: 3.6, l: 5.9, core: 1.8 }, ge90: { d: 3.95, l: 6.2, core: 1.9 },
  ge9x: { d: 4.4, l: 6.6, core: 1.8 }, genx1b: { d: 3.4, l: 5.5, core: 1.6, chev: 1 }, genx2b: { d: 3.2, l: 5.3, core: 1.5, chev: 1 },
  trent900: { d: 3.4, l: 5.7, core: 1.5 }, lf507: { d: 1.35, l: 3.1, core: 0 },
  fj44: { d: 0.9, l: 2.3, core: 0 }, pw300: { d: 1.25, l: 3.0, core: 0 }, br710: { d: 1.55, l: 4.2, core: 0 },
};

/* ---------- the families: what types of one family share (shapes, cockpit, windows, doors); a type adds its own
   numbers. L length, S span, H height over the ground, D fuselage width, Dh its height, hb the belly over the ground
   (gear down), A wing area, sw the wing's sweep (quarter chord), taper tip to root chord, dih dihedral, ey the
   engines along the half span, tip the wing tip (fence, sharklet, blended, at (737 MAX split), raked, curved (A350),
   canted, none), tail conv / T / cross (ATR: the tailplane high on the fin), main the main gear from the nose (share
   of L), wheels per main leg, body gear legs; nose the nose's form; cockpit the cockpit windows and frame family;
   pitch, winZ, winH, winW the cabin windows (spacing, the middle's height on the fuselage as a share of its half
   height, height, width), doors the cabin doors (from the nose, share of L), door width and height ---------- */
const FAM = {
  a320: { nose: "airbus", cockpit: "a320", D: 3.95, Dh: 4.14, hb: 1.85, H: 11.76, sw: 25, A: 122.6, taper: 0.24, dih: 5.1, ey: [0.34], tip: "fence", eng: "wing", engT: "cfm56_5", tail: "conv", finSw: 37, tpS: 12.45, main: 0.47, wheels: 2, pitch: 0.533, winZ: 0.22, winH: 0.33, winW: 0.23, doorW: 0.81, doorH: 1.85, doors: [0.135, 0.8], exits: [0.43, 0.46], lt: 0.27, ln: 1.45 },
  b737: { nose: "boeing", cockpit: "b737", D: 3.76, Dh: 4.01, hb: 1.15, H: 12.55, sw: 25, A: 124.6, taper: 0.24, dih: 6, ey: [0.28], tip: "blended", eng: "wing", engT: "cfm56_7", tail: "conv", dorsal: 0.32, finSw: 35, tpS: 14.35, main: 0.48, wheels: 2, pitch: 0.508, winZ: 0.24, winH: 0.36, winW: 0.25, doorW: 0.86, doorH: 1.83, doors: [0.11, 0.84], exits: [0.42, 0.45], lt: 0.28, ln: 1.55 },
  a220: { nose: "a220", cockpit: "ejet", D: 3.7, Dh: 3.7, hb: 1.55, H: 11.5, sw: 25, A: 112.3, taper: 0.26, dih: 5, ey: [0.31], tip: "blended", wl: 1.6, eng: "wing", engT: "pw1500", tail: "conv", finSw: 40, tpS: 11.5, main: 0.49, wheels: 2, pitch: 0.53, winZ: 0.18, winH: 0.4, winW: 0.3, doorW: 0.86, doorH: 1.83, doors: [0.12, 0.85], exits: [0.45], lt: 0.28, ln: 1.5 },
  ejet: { nose: "regional", cockpit: "ejet", D: 3.01, Dh: 3.35, hb: 1.3, H: 10.55, sw: 23, A: 92.5, taper: 0.28, dih: 5, ey: [0.32], tip: "blended", wl: 1.4, eng: "wing", engT: "cf34_10e", tail: "conv", finSw: 40, tpS: 10.0, main: 0.48, wheels: 2, pitch: 0.53, winZ: 0.18, winH: 0.33, winW: 0.24, doorW: 0.84, doorH: 1.83, doors: [0.12, 0.85], exits: [0.44], lt: 0.27, ln: 1.6 },
  crj: { nose: "crj", cockpit: "crj", D: 2.69, Dh: 2.69, hb: 0.95, H: 7.5, sw: 26, A: 71, taper: 0.3, dih: 3, tip: "blended", wl: 1.1, eng: "rear", engT: "cf34_8c", tail: "T", finSw: 45, tpS: 8.5, main: 0.5, wheels: 2, pitch: 0.5, winZ: 0.05, winH: 0.27, winW: 0.2, doorW: 0.8, doorH: 1.75, doors: [0.12], exits: [0.42], lt: 0.32, ln: 1.9 },
  erj: { nose: "crj", cockpit: "crj", D: 2.28, Dh: 2.28, hb: 0.95, H: 6.76, sw: 22, A: 51.2, taper: 0.3, dih: 4, tip: "blended", wl: 0.8, eng: "rear", engT: "ae3007", tail: "T", finSw: 42, tpS: 7.6, main: 0.5, wheels: 2, pitch: 0.55, winZ: 0.12, winH: 0.27, winW: 0.2, doorW: 0.72, doorH: 1.7, doors: [0.11], exits: [0.43], lt: 0.33, ln: 1.9 },
  md80: { nose: "boeing", cockpit: "b737", D: 3.34, Dh: 3.6, hb: 1.0, H: 9.05, sw: 24.5, A: 112.3, taper: 0.25, dih: 3, tip: "none", eng: "rear", engT: "jt8d", tail: "T", finSw: 45, tpS: 12.2, main: 0.56, wheels: 2, pitch: 0.508, winZ: 0.2, winH: 0.33, winW: 0.24, doorW: 0.86, doorH: 1.83, doors: [0.11], exits: [0.45], lt: 0.27, ln: 1.6 },
  b757: { nose: "boeing", cockpit: "b757", D: 3.76, Dh: 4.1, hb: 1.6, H: 13.56, sw: 25, A: 185.25, taper: 0.22, dih: 5, ey: [0.32], tip: "blended", wl: 2.2, eng: "wing", engT: "rb211", tail: "conv", finSw: 38, tpS: 15.2, main: 0.5, wheels: 4, pitch: 0.508, winZ: 0.24, winH: 0.36, winW: 0.25, doorW: 0.86, doorH: 1.83, doors: [0.1, 0.28, 0.58, 0.86], exits: [], lt: 0.25, ln: 1.4 },
  b767: { nose: "boeing", cockpit: "b767", D: 5.03, Dh: 5.41, hb: 2.1, H: 15.85, sw: 31.5, A: 283.3, taper: 0.22, dih: 6, ey: [0.32], tip: "blended", wl: 3.4, eng: "wing", engT: "cf6", tail: "conv", finSw: 40, tpS: 18.6, main: 0.5, wheels: 4, pitch: 0.508, winZ: 0.22, winH: 0.36, winW: 0.25, doorW: 1.07, doorH: 1.88, doors: [0.1, 0.42, 0.86], exits: [0.47], lt: 0.25, ln: 1.25 },
  a330: { nose: "airbus", cockpit: "a330", D: 5.64, Dh: 5.64, hb: 2.35, H: 16.79, sw: 30, A: 361.6, taper: 0.22, dih: 5.5, ey: [0.31], tip: "canted", wl: 2.7, eng: "wing", engT: "trent700", tail: "conv", finSw: 40, tpS: 19.4, main: 0.5, wheels: 4, pitch: 0.533, winZ: 0.2, winH: 0.33, winW: 0.23, doorW: 1.07, doorH: 1.93, doors: [0.11, 0.3, 0.62, 0.86], exits: [], lt: 0.24, ln: 1.2 },
  a340: { nose: "airbus", cockpit: "a330", D: 5.64, Dh: 5.64, hb: 2.35, H: 16.85, sw: 30, A: 361.6, taper: 0.22, dih: 5.5, ey: [0.36, 0.64], tip: "canted", wl: 2.7, eng: "wing", engT: "cfm56_5c", tail: "conv", finSw: 40, tpS: 19.4, main: 0.5, wheels: 4, body: [2], pitch: 0.533, winZ: 0.2, winH: 0.33, winW: 0.23, doorW: 1.07, doorH: 1.93, doors: [0.11, 0.3, 0.62, 0.86], exits: [], lt: 0.24, ln: 1.2 },
  a350: { nose: "a350", cockpit: "a350", D: 5.96, Dh: 6.09, hb: 2.45, H: 17.05, sw: 31.9, A: 442, taper: 0.2, dih: 5.5, ey: [0.33], tip: "curved", wl: 3.2, eng: "wing", engT: "trentxwb", tail: "conv", finSw: 42, tpS: 18.6, main: 0.5, wheels: 4, pitch: 0.635, winZ: 0.22, winH: 0.42, winW: 0.3, doorW: 1.07, doorH: 1.93, doors: [0.1, 0.3, 0.64, 0.87], exits: [], lt: 0.25, ln: 1.2 },
  b777: { nose: "b777", cockpit: "b777", D: 6.2, Dh: 6.2, hb: 2.5, H: 18.5, sw: 31.6, A: 436.8, taper: 0.2, dih: 6, ey: [0.31], tip: "raked", eng: "wing", engT: "ge90", tail: "conv", finSw: 42, tpS: 21.5, main: 0.49, wheels: 6, pitch: 0.635, winZ: 0.22, winH: 0.38, winW: 0.25, doorW: 1.07, doorH: 1.88, doors: [0.09, 0.27, 0.48, 0.66, 0.86], exits: [], lt: 0.24, ln: 1.15 },
  b787: { nose: "b787", cockpit: "b787", D: 5.77, Dh: 5.97, hb: 2.4, H: 17.0, sw: 32.2, A: 377, taper: 0.2, dih: 6, ey: [0.32], tip: "raked", eng: "wing", engT: "genx1b", tail: "conv", finSw: 42, tpS: 19.5, main: 0.5, wheels: 4, pitch: 0.61, winZ: 0.24, winH: 0.47, winW: 0.27, doorW: 1.07, doorH: 1.88, doors: [0.1, 0.3, 0.62, 0.87], exits: [], lt: 0.25, ln: 1.25 },
  b747: { nose: "b747", cockpit: "b747", D: 6.5, Dh: 6.5, hb: 2.55, H: 19.4, sw: 37.5, A: 524.9, taper: 0.22, dih: 7, ey: [0.37, 0.66], tip: "canted", wl: 1.8, eng: "wing", engT: "cf6", tail: "conv", finSw: 45, tpS: 22.2, main: 0.52, wheels: 4, body: [4, 4], pitch: 0.508, winZ: 0.18, winH: 0.36, winW: 0.25, doorW: 1.07, doorH: 1.93, doors: [0.1, 0.3, 0.5, 0.66, 0.86], exits: [], lt: 0.24, ln: 1.05, hump: 0.34 },
  a380: { nose: "a380", cockpit: "a380", D: 7.14, Dh: 8.41, hb: 2.7, H: 24.09, sw: 33.5, A: 845, taper: 0.2, dih: 5.6, ey: [0.38, 0.64], tip: "fence", wl: 1.6, eng: "wing", engT: "trent900", tail: "conv", finSw: 42, tpS: 30.4, main: 0.52, wheels: 4, body: [6, 6], pitch: 0.533, winZ: -0.28, winH: 0.36, winW: 0.25, deck: 0.47, doorW: 1.07, doorH: 1.93, doors: [0.12, 0.3, 0.5, 0.66, 0.84], upDoors: [0.2, 0.52, 0.82], exits: [], lt: 0.24, ln: 1.0 },
  md11: { nose: "b777", cockpit: "b767", D: 6.02, Dh: 6.02, hb: 2.3, H: 17.6, sw: 35, A: 338.9, taper: 0.22, dih: 6, ey: [0.32], tip: "canted", wl: 2.2, eng: "wing", engT: "cf6_50", tail: "conv", trijet: 1, finSw: 42, tpS: 18.0, main: 0.51, wheels: 4, body: [2], pitch: 0.508, winZ: 0.2, winH: 0.36, winW: 0.25, doorW: 1.07, doorH: 1.93, doors: [0.1, 0.32, 0.6, 0.82], exits: [], lt: 0.22, ln: 1.15 },
  rj85: { nose: "regional", cockpit: "crj", D: 3.56, Dh: 3.56, hb: 0.9, H: 8.6, sw: 15, A: 77.3, taper: 0.36, dih: -3, high: true, ey: [0.24, 0.42], tip: "none", eng: "wing", engT: "lf507", tail: "T", finSw: 38, tpS: 11.1, main: 0.52, wheels: 2, pitch: 0.53, winZ: 0.15, winH: 0.33, winW: 0.24, doorW: 0.8, doorH: 1.83, doors: [0.12, 0.85], exits: [], lt: 0.27, ln: 1.4 },
  dh8: { kind: "prop", nose: "turbo", cockpit: "dh8", D: 2.69, Dh: 2.69, hb: 1.0, H: 8.34, sw: 3, A: 63.1, taper: 0.5, dih: 0, high: true, ey: [0.29], tip: "none", eng: "prop", engT: { d: 1.25, l: 7.2 }, tail: "T", dorsal: 0.4, finSw: 33, tpS: 8.8, main: 0.5, wheels: 2, pitch: 0.6, winZ: 0.12, winH: 0.32, winW: 0.25, doorW: 0.76, doorH: 1.65, doors: [0.12, 0.86], exits: [], lt: 0.3, ln: 1.6, props: 6, pd: 4.11 },
  atr: { kind: "prop", nose: "turbo", cockpit: "atr", D: 2.87, Dh: 2.87, hb: 0.55, H: 7.65, sw: 2, A: 61, taper: 0.55, dih: 0, high: true, ey: [0.29], tip: "none", eng: "prop", engT: { d: 1.15, l: 5.0 }, tail: "cross", dorsal: 0.6, finSw: 30, tpS: 7.3, main: 0.52, wheels: 2, sponson: 1, pitch: 0.65, winZ: 0.15, winH: 0.32, winW: 0.26, doorW: 0.72, doorH: 1.75, doors: [0.86], exits: [], lt: 0.3, ln: 1.4, props: 6, pd: 3.93 },
  // military: the C-17 and C-5 (high wing, T-tail, four engines, the gear in fairings), the C-130 and A400M (four
  // turboprops), the KC-135 and E-3 (the 707's shape); painted grey when no livery is known, no cabin windows
  mil4: { nose: "boeing", cockpit: "b737", D: 6.85, Dh: 6.85, hb: 1.1, H: 16.8, sw: 25, A: 353, taper: 0.3, dih: -3, high: true, ey: [0.3, 0.52], tip: "blended", wl: 2.9, eng: "wing", engT: { d: 2.7, l: 5.0, core: 0 }, tail: "T", finSw: 40, tpS: 19.8, main: 0.5, wheels: 2, sponson: 1, pitch: 1.2, winZ: 0.3, winH: 0.3, winW: 0.3, doorW: 0.9, doorH: 1.8, doors: [0.12], exits: [], lt: 0.3, ln: 1.1, mil: 1, nowin: 1 },
  milprop: { kind: "prop", nose: "turbo", cockpit: "atr", D: 4.3, Dh: 4.6, hb: 0.9, H: 11.6, sw: 3, A: 162, taper: 0.5, dih: 0, high: true, ey: [0.27, 0.52], tip: "none", eng: "prop", engT: { d: 1.4, l: 5.6 }, tail: "conv", dorsal: 0.5, finSw: 32, tpS: 16, main: 0.5, wheels: 2, sponson: 1, pitch: 1.2, winZ: 0.3, winH: 0.3, winW: 0.3, doorW: 0.9, doorH: 1.8, doors: [0.14], exits: [], lt: 0.3, ln: 1.2, props: 6, pd: 4.11, mil: 1, nowin: 1 },
  b707: { nose: "boeing", cockpit: "b737", D: 3.76, Dh: 4.0, hb: 1.3, H: 12.7, sw: 35, A: 226, taper: 0.25, dih: 7, ey: [0.36, 0.64], tip: "none", eng: "wing", engT: { d: 2.0, l: 4.0, core: 0.6 }, tail: "conv", finSw: 35, tpS: 13.4, main: 0.52, wheels: 4, pitch: 0.508, winZ: 0.22, winH: 0.33, winW: 0.24, doorW: 0.86, doorH: 1.83, doors: [0.1], exits: [], lt: 0.26, ln: 1.5, mil: 1 },
  biz: { nose: "biz", cockpit: "biz", D: 2.0, Dh: 2.0, hb: 0.75, sw: 25, taper: 0.35, dih: 3, tip: "blended", eng: "rear", engT: "pw300", tail: "T", finSw: 45, main: 0.6, wheels: 1, pitch: 0.9, winZ: 0.1, winH: 0.32, winW: 0.32, oval: 1, doorW: 0.65, doorH: 1.6, doors: [0.2], exits: [], lt: 0.3, ln: 1.7 },
};
// the types: model id -> family and its own numbers (Wikipedia's figures for the variant)
const TYPES = {
  a319: ["a320", { L: 33.84, S: 34.1, A: 122.6, main: 0.45, doors: [0.15, 0.78], exits: [0.45] }],
  a320: ["a320", { L: 37.57, S: 34.1 }],
  a321: ["a320", { L: 44.51, S: 34.1, main: 0.5, doors: [0.11, 0.33, 0.66, 0.84], exits: [] }],
  a19n: ["a320", { L: 33.84, S: 35.8, tip: "sharklet", wl: 2.4, engT: "leap1a", main: 0.45, doors: [0.15, 0.78], exits: [0.45] }],
  a20n: ["a320", { L: 37.57, S: 35.8, tip: "sharklet", wl: 2.4, engT: "leap1a" }],
  a21n: ["a320", { L: 44.51, S: 35.8, tip: "sharklet", wl: 2.4, engT: "pw1100", main: 0.5, doors: [0.11, 0.33, 0.66, 0.84], exits: [] }],
  b733: ["b737", { L: 33.4, S: 28.88, H: 11.13, A: 91, tip: "none", engT: "cfm56_3", exits: [0.44] }],
  b737: ["b737", { L: 33.63, S: 35.79, H: 12.57, exits: [0.44] }],
  b738: ["b737", { L: 39.47, S: 35.79 }],
  b739: ["b737", { L: 42.11, S: 35.79, doors: [0.1, 0.62, 0.86] }],
  b37m: ["b737", { L: 35.56, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.3, cockpit: "b737max", exits: [0.44] }],
  b38m: ["b737", { L: 39.52, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.3, cockpit: "b737max" }],
  b39m: ["b737", { L: 42.16, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.3, cockpit: "b737max", doors: [0.1, 0.62, 0.86] }],
  b3xm: ["b737", { L: 43.8, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.35, cockpit: "b737max", doors: [0.1, 0.62, 0.86] }],
  a221: ["a220", { L: 35.0, S: 35.1, main: 0.48 }],
  a223: ["a220", { L: 38.7, S: 35.1 }],
  e170: ["ejet", { L: 29.9, S: 26.0, H: 9.67, A: 72.7, engT: "cf34_8e", main: 0.47 }],
  e175: ["ejet", { L: 31.68, S: 26.0, H: 9.73, A: 72.7, engT: "cf34_8e", main: 0.47 }],
  e190: ["ejet", { L: 36.24, S: 28.72, H: 10.57 }],
  e195: ["ejet", { L: 38.65, S: 28.72 }],
  e290: ["ejet", { L: 36.25, S: 33.72, H: 10.96, A: 103, engT: "pw1900", tip: "raked", wl: 0, cockpit: "ejet" }],
  e295: ["ejet", { L: 41.5, S: 35.12, H: 10.91, A: 110, engT: "pw1900", tip: "raked", wl: 0 }],
  crj2: ["crj", { L: 26.77, S: 21.21, H: 6.22, A: 48.35, engT: "cf34_3", main: 0.5, wl: 0.9 }],
  crj7: ["crj", { L: 32.51, S: 23.24, H: 7.57, A: 70.6, doors: [0.11] }],
  crj9: ["crj", { L: 36.2, S: 24.85, H: 7.51, A: 71.1, doors: [0.1] }],
  crjx: ["crj", { L: 39.1, S: 26.2, H: 7.5, A: 77.4, doors: [0.1] }],
  e145: ["erj", { L: 29.87, S: 20.04 }],
  f100: ["md80", { L: 35.53, S: 28.08, H: 8.5, A: 93.5, D: 3.3, Dh: 3.4, engT: "tay", sw: 17.5, cockpit: "b737" }],
  md80: ["md80", { L: 45.06, S: 32.87 }],
  b712: ["md80", { L: 37.8, S: 28.45, H: 8.92, A: 92.97, engT: "br715" }],
  rj85: ["rj85", { L: 28.6, S: 26.21 }],
  b752: ["b757", { L: 47.32, S: 41.1 }],
  b763: ["b767", { L: 54.94, S: 50.88 }],
  a332: ["a330", { L: 58.82, S: 60.3, H: 17.39, main: 0.49 }],
  a333: ["a330", { L: 63.66, S: 60.3 }],
  a338: ["a330", { L: 58.82, S: 64.0, H: 17.39, engT: "trent7000", tip: "sharklet", wl: 3.6, main: 0.49 }],
  a339: ["a330", { L: 63.66, S: 64.0, engT: "trent7000", tip: "sharklet", wl: 3.6 }],
  a343: ["a340", { L: 63.69, S: 60.3 }],
  a346: ["a340", { L: 75.36, S: 63.45, A: 439.4, engT: "trent500", sw: 31.1, body: [4], doors: [0.1, 0.28, 0.5, 0.68, 0.87] }],
  a359: ["a350", { L: 66.8, S: 64.75 }],
  a35k: ["a350", { L: 73.79, S: 64.75, H: 17.08, A: 464.3, wheels: 6, doors: [0.09, 0.28, 0.6, 0.72, 0.88] }],
  b772: ["b777", { L: 63.73, S: 60.93, A: 427.8, tip: "none", engT: "ge90_94", doors: [0.1, 0.3, 0.62, 0.86] }],
  b77l: ["b777", { L: 63.73, S: 64.8, doors: [0.1, 0.3, 0.62, 0.86] }],
  b773: ["b777", { L: 73.86, S: 60.93, A: 427.8, tip: "none", engT: "ge90_94" }],
  b77w: ["b777", { L: 73.86, S: 64.8 }],
  b779: ["b777", { L: 76.72, S: 71.75, H: 19.68, A: 516.7, engT: "ge9x", sw: 32, cockpit: "b777", winH: 0.42 }],
  b788: ["b787", { L: 56.72, S: 60.12, H: 16.92, A: 360, doors: [0.11, 0.33, 0.66, 0.87] }],
  b789: ["b787", { L: 62.81, S: 60.12 }],
  b78x: ["b787", { L: 68.28, S: 60.12, doors: [0.1, 0.28, 0.6, 0.72, 0.88] }],
  b744: ["b747", { L: 70.66, S: 64.44 }],
  b748: ["b747", { L: 76.25, S: 68.4, A: 554, tip: "raked", engT: "genx2b", hump: 0.33 }],
  a388: ["a380", { L: 72.72, S: 79.75 }],
  md11: ["md11", { L: 61.6, S: 51.97 }],
  dh8d: ["dh8", { L: 32.83, S: 28.42 }],
  dh8c: ["dh8", { L: 25.68, S: 27.43, H: 7.49, A: 56.2, props: 4, pd: 3.96, engT: { d: 1.15, l: 6.2 } }],
  atr72: ["atr", { L: 27.17, S: 27.05 }],
  atr42: ["atr", { L: 22.67, S: 24.57, H: 7.59, A: 54.5, doors: [0.84] }],
  c17: ["mil4", { L: 53.04, S: 51.75 }],
  c5m: ["mil4", { L: 75.31, S: 67.89, H: 19.84, D: 7.0, Dh: 7.0, A: 576, engT: { d: 3.0, l: 5.6, core: 1.2 }, tpS: 20.5, wl: 0, tip: "none" }],
  c130: ["milprop", { L: 29.79, S: 40.41, A: 162.1 }],
  a400: ["milprop", { L: 45.1, S: 42.4, H: 14.7, D: 5.64, Dh: 5.64, A: 221.5, tail: "T", props: 8, pd: 5.33, engT: { d: 1.8, l: 6.4 }, finSw: 35, tpS: 19.0, dorsal: 0.3 }],
  k35r: ["b707", { L: 41.53, S: 39.88 }],
  bizS: ["biz", { L: 15.9, S: 16.3, H: 4.6, D: 1.7, Dh: 1.75, A: 30, hb: 0.6, engT: "fj44", wl: 0.8, tpS: 6.0 }],
  bizM: ["biz", { L: 21.0, S: 20.9, H: 6.1, D: 2.5, Dh: 2.5, A: 48.5, engT: "pw300", wl: 1.0, tpS: 7.6 }],
  bizL: ["biz", { L: 30.3, S: 28.65, H: 7.7, D: 2.7, Dh: 2.7, A: 94.95, sw: 33, engT: "br710", wl: 1.8, tpS: 10.5, hb: 0.95 }],
};
// speeds and classes the motion uses (lift-off speed in m/s, the relay's class)
const LOF = { c17: 60, c5m: 70, c130: 50, a400: 55, k35r: 75, a319: 68, a320: 70, a321: 75, a19n: 68, a20n: 70, a21n: 75, b733: 66, b737: 68, b738: 73, b739: 76, b37m: 68, b38m: 73, b39m: 76, b3xm: 77,
  a221: 64, a223: 66, e170: 62, e175: 64, e190: 66, e195: 68, e290: 66, e295: 69, crj2: 68, crj7: 70, crj9: 70, crjx: 72, e145: 66, f100: 68, md80: 72, b712: 68,
  rj85: 60, b752: 74, b763: 78, a332: 80, a333: 80, a338: 80, a339: 80, a343: 80, a346: 84, a359: 82, a35k: 85, b772: 82, b77l: 84, b773: 85, b77w: 86, b779: 86,
  b788: 78, b789: 80, b78x: 83, b744: 85, b748: 86, a388: 85, md11: 84, dh8d: 62, dh8c: 56, atr72: 58, atr42: 55, bizS: 55, bizM: 60, bizL: 65 };
const CLS = (id, f) => (f === "biz" ? "S" : ["a330", "a340", "a350", "b777", "b787", "b747", "a380", "b767", "md11", "mil4"].includes(f) ? "W" : ["ejet", "crj", "erj", "dh8", "atr", "rj85"].includes(f) || id === "f100" ? "R" : "N");

/* ---------- SPEC: per model the numbers the motion and the drawing use. The motion reads kind, cls, L, S, sw, lof,
   fixed; the rest is for the shapes ---------- */
export const SPEC = {};
for (const [id, [fam, own]] of Object.entries(TYPES)) {
  const f = FAM[fam], sp = { kind: f.kind || "jet", fam, ...f, ...own };
  sp.cls = CLS(id, fam); sp.lof = LOF[id] || 70;
  sp.H ||= sp.hb + sp.Dh + 0.42 * sp.L * 0.3; sp.A ||= sp.S * sp.S / 8; sp.tpS ||= sp.S * 0.33;
  sp.engT = typeof sp.engT === "string" ? ENG[sp.engT] : sp.engT;
  sp.ed = sp.engT.d; sp.el = sp.engT.l; sp.tt = sp.tail === "T";
  sp.wl ??= { fence: 0.9, sharklet: 2.4, blended: 2.4, at: 2.0, canted: 2.7, curved: 3.0 }[sp.tip] || 0;
  if (sp.tip === "fence" && fam === "a380") sp.wl = 2.3;
  SPEC[id] = sp;
}
// the small aircraft keep their older plainer shapes (built in single() and heli())
Object.assign(SPEC, {
  kingair: { kind: "prop", fam: "twin", cls: "S", L: 14.2, S: 17.7, D: 1.6, eng: "prop", ey: [0.27], ed: 0.85, el: 3.8, tt: true, props: 4, pd: 2.4, sw: 3, hb: 0.6, lof: 50 },
  twin: { kind: "prop", fam: "twin", cls: "S", L: 8.6, S: 13.4, D: 1.2, eng: "prop", ey: [0.27], ed: 0.65, el: 2.3, tt: true, props: 3, pd: 1.9, sw: 2, hb: 0.4, lof: 36 },
  c208: { kind: "single", fam: "ga", cls: "S", L: 11.5, S: 15.9, D: 1.6, eng: "nose", high: true, props: 3, pd: 2.7, sw: 0, hb: 0.5, fixed: true, lof: 36 },
  c172: { kind: "single", fam: "ga", cls: "S", L: 8.3, S: 11.0, D: 1.15, eng: "nose", high: true, props: 2, pd: 1.9, sw: 0, hb: 0.4, fixed: true, lof: 28 },
  pa28: { kind: "single", fam: "ga", cls: "S", L: 7.3, S: 10.7, D: 1.15, eng: "nose", props: 2, pd: 1.9, sw: 0, hb: 0.35, fixed: true, lof: 28 },
  da40: { kind: "single", fam: "ga", cls: "S", L: 8.1, S: 11.9, D: 1.15, eng: "nose", tt: true, props: 3, pd: 1.8, sw: 0, hb: 0.35, fixed: true, lof: 30 },
  pc12: { kind: "single", fam: "ga", cls: "S", L: 14.4, S: 16.3, D: 1.6, eng: "nose", tt: true, props: 4, pd: 2.67, sw: 2, hb: 0.5, lof: 45 },
  tbm: { kind: "single", fam: "ga", cls: "S", L: 10.7, S: 12.8, D: 1.4, eng: "nose", props: 4, pd: 2.3, sw: 2, hb: 0.45, lof: 42 },
  heliS: { kind: "heli", fam: "heli", cls: "H", L: 10.2, S: 10.2, D: 1.6, rotor: 4, fixed: true, lof: 0 },
  heliM: { kind: "heli", fam: "heli", cls: "H", L: 13.8, S: 13.8, D: 2.1, rotor: 5, fixed: true, lof: 0 },
});
// far out, close variants share one plain model (fewer draws)
const LOW_OF = { a19n: "a319", a20n: "a320", a21n: "a321", b37m: "b737", b38m: "b738", b39m: "b739", b3xm: "b739", e170: "e175", e290: "e190", e295: "e195",
  crj7: "crj9", crjx: "crj9", a338: "a332", a339: "a333", b77l: "b772", b773: "b77w", b748: "b744", a221: "a223", dh8c: "dh8d" };

// ICAO type codes to models (types not listed fall back by the relay's class)
const BY_TYPE = {};
for (const [id, list] of Object.entries({
  a319: "A318 A319", a19n: "A19N", a320: "A320", a20n: "A20N", a321: "A321", a21n: "A21N",
  b733: "B731 B732 B733 B734 B735", b737: "B736 B737", b738: "B738", b739: "B739", b37m: "B37M", b38m: "B38M", b39m: "B39M", b3xm: "B3XM",
  a221: "BCS1", a223: "BCS3", e170: "E170", e175: "E175 E75L E75S", e190: "E190", e195: "E195", e290: "E290", e295: "E295",
  crj2: "CRJ1 CRJ2", crj7: "CRJ7", crj9: "CRJ9", crjx: "CRJX", e145: "E135 E145 E45X", f100: "F70 F100", md80: "MD81 MD82 MD83 MD87 MD88 MD90 DC93", b712: "B712",
  rj85: "RJ70 RJ85 RJ1H B461 B462 B463", b752: "B752 B753", b763: "B762 B763 B764",
  a332: "A332 A306 A30B A310", a333: "A333", a338: "A338", a339: "A339", a343: "A342 A343", a346: "A345 A346", a359: "A359", a35k: "A35K",
  b772: "B772", b77l: "B77L", b773: "B773", b77w: "B77W", b779: "B778 B779", b788: "B788", b789: "B789", b78x: "B78X",
  b744: "B741 B742 B743 B744 B74S BLCF A124", b748: "B748", a388: "A388", md11: "MD11 DC10",
  c17: "C17", c5m: "C5 C5M", c130: "C130 C30J L100 C160", a400: "A400", k35r: "K35R K35E KC35 C135 R135 E3TF E3CF E6 B703 B701", b738: "B738 P8",
  bizS: "C25A C25B C25C C25M C501 C510 C525 C550 C551 C55B C560 C56X C650 E50P E55P LJ31 LJ35 LJ40 LJ45 LJ55 LJ60 LJ70 LJ75 PC24 HDJT PRM1 BE40 H25B H25C SF50 EA50",
  bizM: "C680 C68A C700 C750 CL30 CL35 CL60 F2TH FA50 FA7X FA8X F900 FA6X G280 GALX E545 E550 GLF4 ASTR",
  bizL: "GLF5 GLF6 GLEX GL5T GL6T GL7T GLF7 G700 E35L",
  dh8d: "DH8D", dh8c: "DH8A DH8B DH8C", atr72: "AT72 AT73 AT75 AT76", atr42: "AT43 AT44 AT45 AT46 SF34 D328 J328 SB20 L410 AN24 AN26",
  kingair: "BE20 B350 BE9L BE9T BE10 BE30 C441 C425 C404 P180 PAY1 PAY2 PAY3 PAY4 MU2 E110 DHC6 BE99 C212 D228",
  twin: "DA42 DA62 PA34 PA44 PA31 BE58 BE55 BE76 BE95 C310 C340 C414 C421 P68 TWEN",
  c208: "C208 PC6T KODI", c172: "C150 C152 C170 C172 C175 C177 C180 C182 C185 C206 C207 C210 P210 C195 CH60 CH70",
  pa28: "P28A P28B P28R P28T P28U PA28 P32R P32T PA32 SR20 SR22 S22T BE33 BE35 BE36 M20P M20T M20J G115 WT9 C42 DR40 ZLIN Z42 Z43 TB9 TB10 TB20 TB21 RV6 RV7 RV8 RV9 RV10 RV12 EV97 CRUZ SIRA BRIS TOBA DV20 DA20 AA5 SAVG GLID ULAC",
  da40: "DA40 DA50", pc12: "PC12 PC21 PC7 PC9", tbm: "TBM7 TBM8 TBM9 P46T PA46 M600 M500 EPIC",
  heliS: "R22 R44 R66 EC20 EC30 H125 H130 AS50 AS55 AS35 B06 B407 B505 EC35 H135 EC45 H145 BK17 A109 A119 MD52 MD60 H500 H269 S300 G2CA CABR",
  heliM: "A139 A169 A189 AW139 EC75 H160 H175 S76 S92 NH90 AS32 AS65 EC55 EC25 MI8 H47 UH1 B412 B429 H215 H225",
})) for (const t of list.split(" ")) BY_TYPE[t] = id;
const BY_CLASS = { S: "c172", H: "heliS", R: "e190", N: "a320", W: "a333" };
export function modelOf(t, cls) {
  if (BY_TYPE[t]) return BY_TYPE[t];
  if (/^(C25|C5[0-9]|LJ|PRM|E5[05]P)/.test(t || "")) return "bizS";
  if (/^(GLF|GL[0-9X])/.test(t || "")) return "bizL";
  if (/^(P28|PA2|C1[5-8]\d)/.test(t || "")) return /^C/.test(t) ? "c172" : "pa28";
  return BY_CLASS[cls] || "a320";
}
// the cockpit family of a model, for the fly-along view (see cockpit())
export function cockpitFamily(model) {
  const sp = SPEC[model] || SPEC.a320;
  return { a320: "a320", b737: "b737", a220: "embraer", ejet: "embraer", crj: "crj", erj: "crj", rj85: "crj", md80: "b737", b757: "b737",
    b767: "b777", md11: "b777", b777: "b777", b787: "b787", b747: "b777", a330: "a330", a340: "a330", a350: "a350", a380: "a330",
    dh8: "dash8", atr: "atr", milprop: "atr", mil4: "b777", b707: "b737", biz: "crj", twin: "cessna", ga: "cessna", heli: "cessna" }[sp.fam] || "a320";
}

/* ---------- liveries: per airline its colour zones; no logos, names or emblems, only colours and simple shapes.
   top, belly (below `at`, a share of the half height, rising `rise` toward the nose), cheat: lines along the
   fuselage [colour, height, half width, from (share of L), rise toward the tail], tail: [pattern, A, B, C, D, p1,
   p2, p3] (patterns below at tailPaint), eng the nacelles, wl the winglets, nose [colour, length m, slope], wrap the
   tail's colour on the rear fuselage [colour, from (share of L at the top), slope, edge colour, edge width], acc a
   belly accent (1: red-white-red), stripes (Condor: n bands over the whole fuselage), cargo: no cabin windows ---------- */
const W = "#FFFFFF", GREY = "#D6DAE0", ENGW = "#E4E7EB";
const LIVERIES = {
  "": { tail: [0, null] },
  AUA: { tail: [1, "#C8102E", W, null, null, 0.5, 0.16], eng: "#C8102E", wl: "#C8102E", acc: [1, "#C8102E", W] },
  DLH: { belly: [GREY, -0.3, 0], tail: [0, "#05164D"], eng: "#05164D", wl: "#05164D" },
  GEC: { belly: [GREY, -0.3, 0], tail: [0, "#05164D"], eng: "#05164D", wl: "#05164D", cargo: 1 },
  RYR: { belly: ["#073590", -0.3, 0.3], tail: [3, "#073590", "#073590", "#F1C933", null, 0.16, 0.5, 0.25], eng: "#073590", wl: "#073590" },
  WZZ: { tail: [3, "#2D2A73", "#C6007E", W, null, 0.42, -0.7, 0.4], eng: "#2D2A73", wl: "#C6007E", wrap: ["#2D2A73", 0.86, 0.12, "#C6007E", 0.022] },
  EZY: { tail: [0, "#FF6600"], eng: "#FF6600", wl: "#FF6600", wrap: ["#FF6600", 0.93, 0.05, null, 0] },
  EWG: { tail: [3, "#A6005B", "#6B0039", null, null, 0.3, 0.45, 0.3], eng: "#A6005B", wl: "#A6005B", belly: ["#F0F1F3", -0.55, 0] },
  THY: { tail: [0, "#C70A0C"], eng: GREY, wl: "#C70A0C" },
  UAE: { top: "#FBFBFA", tail: [4, "#00843D", W, "#111111", "#D71921", 0.24], eng: "#C9CCD1", wl: "#D71921" },
  QTR: { top: "#ECEDEF", tail: [0, "#5C0632"], eng: "#ECEDEF", wl: "#5C0632", wrap: ["#5C0632", 0.84, 0.07, null, 0] },
  KLM: { top: "#00A1DE", belly: [W, -0.05, 0], cheat: [[W, 0.04, 0.05, 0.0, 0], ["#003D8F", -0.06, 0.03, 0.0, 0]], tail: [0, "#00A1DE"], eng: "#00A1DE", wl: "#00A1DE" },
  AFR: { tail: [2, W, "#002157", "#E4002B", null, 0.42, 0.11, 0.35], eng: ENGW, wl: "#002157" },
  SWR: { tail: [0, "#E2001A"], eng: GREY, wl: "#E2001A" },
  BAW: { belly: ["#1B2E5C", -0.35, 0], cheat: [["#C8102E", -0.31, 0.025, 0.0, 0]], tail: [6, "#1B2E5C", "#C8102E", W, null, 0.18, 0.5, 0.09], eng: "#BFC5CE", wl: "#1B2E5C" },
  SXS: { tail: [3, "#FBB900", "#F07D00", null, null, 0.4, 0.55, 0.3], eng: "#FBB900", wl: "#FBB900", belly: ["#EFF0F2", -0.5, 0] },
  PGT: { belly: ["#5A5A5A", -0.6, 0], tail: [3, "#FDC400", "#E2231A", "#7B2D8E", null, 0.3, 0.6, 0.2], eng: "#FDC400", wl: "#FDC400" },
  VLG: { belly: [GREY, -0.4, 0], tail: [0, "#FFCC00"], eng: "#FFCC00", wl: "#FFCC00" },
  IBE: { tail: [3, "#D7192D", "#FDB913", null, null, 0.38, 0.8, 0.4], eng: "#D7192D", wl: "#D7192D" },
  LOT: { belly: [GREY, -0.45, 0], tail: [0, "#11255C"], eng: "#11255C", wl: "#11255C" },
  FIN: { tail: [5, W, "#0B1560", null, null, 0.72, 0, 0], eng: ENGW, wl: "#0B1560", cheat: [["#0B1560", -0.5, 0.0, 0.0, 0]] },
  SAS: { belly: ["#6D8FC7", -0.42, 0], tail: [0, "#000F4D"], eng: "#000F4D", wl: "#000F4D" },
  NOZ: { nose: ["#D81939", 7.2, 1.4], tail: [5, "#0B2C5F", "#D81939", null, null, 0.08, 0, 0], eng: GREY, wl: "#D81939" },
  CFG: { stripes: ["#FFCC00", 9], tail: [7, W, "#FFCC00", null, null, 7, 0, 0], eng: "#FFCC00", wl: "#FFCC00" },
  TRA: { tail: [3, "#00D66C", "#0B3D2E", null, null, 0.22, 0.4, 0.2], eng: "#00D66C", wl: "#00D66C" },
  AEE: { belly: ["#0B3E7B", -0.55, 0], tail: [6, "#0B3E7B", "#4DA3E0", W, null, 0.25, 0.55, 0.07], eng: "#0B3E7B", wl: "#0B3E7B" },
  CTN: { tail: [5, "#00337F", "#D6001C", W, null, 0.78, 0, 0], eng: "#00337F", wl: "#00337F" },
  ASL: { tail: [1, "#1E3C78", "#D6001C", null, null, 0.22, 0.07], eng: "#1E3C78", wl: "#1E3C78", belly: [GREY, -0.5, 0] },
  ITY: { top: "#0A3A8C", belly: ["#0A3A8C", -2, 0], tail: [8, "#0A3A8C", "#009246", W, "#CE2B37", 0.1, 0, 0], eng: "#0A3A8C", wl: "#0A3A8C", nose: [W, 4.2, 0.8] },
  TAP: { tail: [3, "#C8102E", "#00843D", null, null, 0.3, 0.5, 0.25], eng: GREY, wl: "#C8102E", cheat: [["#00843D", -0.35, 0.03, 0.55, 0.3]] },
  BEL: { tail: [5, W, "#B5121B", null, null, 0.35, 0, 0], eng: "#B5121B", wl: "#B5121B", belly: [GREY, -0.55, 0] },
  FDX: { belly: [GREY, -0.35, 0], tail: [0, "#4D148C"], eng: GREY, wl: "#4D148C", cargo: 1 },
  DHL: { top: "#FFCC00", belly: ["#FFCC00", -2, 0], cheat: [["#D40511", -0.15, 0.06, 0.62, 0.0], ["#D40511", -0.42, 0.06, 0.66, 0.0]], tail: [1, "#FFCC00", "#D40511", null, null, 0.45, 0.17], eng: "#FFCC00", wl: "#D40511", cargo: 1 },
  UPS: { belly: ["#4B2E1E", -0.3, 0], tail: [5, "#4B2E1E", "#FFB500", null, null, 0.86, 0, 0], eng: GREY, wl: "#4B2E1E", cargo: 1 },
  CLX: { belly: [GREY, -0.45, 0], tail: [3, "#1C3A6E", "#E30613", null, null, 0.35, 0.7, 0.2], eng: GREY, wl: "#1C3A6E", cargo: 1 },
  ETD: { top: "#F3EEE6", tail: [3, "#BD8B13", "#8C6A2F", null, null, 0.3, 0.6, 0.3], eng: "#BD8B13", wl: "#BD8B13", belly: ["#D9C9A8", -0.55, 0] },
  EIN: { tail: [0, "#006E4A"], eng: GREY, wl: "#006E4A", belly: ["#E8F0EC", -0.45, 0] },
  LDM: { tail: [3, "#D81E05", "#8E1203", null, null, 0.35, 0.5, 0.25], eng: "#D81E05", wl: "#D81E05" },
  ICE: { tail: [5, "#003A70", "#F7A600", null, null, 0.8, 0, 0], eng: "#003A70", wl: "#003A70" },
  BTI: { tail: [3, "#4F6B08", "#9DB22B", null, null, 0.35, 0.5, 0.3], eng: "#4F6B08", wl: "#9DB22B" },
  ROT: { tail: [0, "#002B7F"], eng: GREY, wl: "#002B7F", cheat: [["#002B7F", -0.25, 0.04, 0.0, 0]] },
};
// subsidiaries and brands that fly the same colours
const LIVERY_ALIAS = { CLH: "DLH", DLA: "DLH", RUK: "RYR", MAY: "RYR", RYS: "RYR", WMT: "WZZ", WUK: "WZZ", WAZ: "WZZ", EJU: "EZY", EZS: "EZY",
  GWI: "EWG", EWE: "EWG", OCN: "DLH", NOZ: "NOZ", NAX: "NOZ", NSZ: "NOZ", IBK: "NOZ", TVF: "TRA", SHT: "BAW", CFE: "BAW", EFW: "BAW",
  BCS: "DHL", DAE: "DHL", DHK: "DHL", DHX: "DHL", BCY: "DHL", SXD: "SXS", LGL: "LGL", HOP: "AFR", AFR: "AFR", KLC: "KLM", IBS: "IBE",
  SAS: "SAS", SZS: "SAS", CFG: "CFG", CLX: "CLX", CKS: "CLX", FDX: "FDX", UPS: "UPS", QTR: "QTR", UAE: "UAE", THY: "THY", TKJ: "THY",
  VLG: "VLG", LOT: "LOT", FIN: "FIN", SWR: "SWR", AEE: "AEE", OAL: "AEE", CTN: "CTN", ASL: "ASL", ITY: "ITY", TAP: "TAP", TPA: "TAP", BEL: "BEL", PGT: "PGT" };
export const LIVERY_IDS = Object.keys(LIVERIES);
const LV_INDEX = Object.fromEntries(LIVERY_IDS.map((k, i) => [k, i]));
// a livery's row by a callsign (an airline's three letters and a number), 0 the plain one (the tail in the airline's colour)
const lvCache = new Map();
export function liveryOf(cs) {
  let r = lvCache.get(cs);
  if (r == null) {
    const k = /^[A-Z]{3}\d/.test(cs || "") ? cs.slice(0, 3) : "";
    r = LV_INDEX[LIVERY_ALIAS[k] || k] ?? 0;
    if (lvCache.size > 4000) lvCache.clear();
    lvCache.set(cs, r);
  }
  return r;
}
export const liveryCode = (i) => LIVERY_IDS[i] || "";

/* ---------- the table the shader reads (one RGBA float texture, 16 texels a row): first a row per livery, then a row
   per model (its windows, doors, cockpit windows). See paint() in PAINT_GLSL for what each texel holds ---------- */
const hx = (h) => (h ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) : [-1, -1, -1]);
function liveryRow(L) {
  const r = new Float32Array(64), put = (i, rgb, a = 0) => { r.set(rgb, i * 4); r[i * 4 + 3] = a; };
  const belly = L.belly || [L.top || W, -2, 0], c1 = L.cheat?.[0], c2 = L.cheat?.[1], t = L.tail || [0, null];
  put(0, hx(L.top || W), belly[1]);
  put(1, hx(belly[0]), belly[2]);
  put(2, hx(c1?.[0] || W), c1 ? c1[1] : -9);
  put(3, hx(c2?.[0] || W), c2 ? c2[1] : -9);
  r.set([c1?.[2] || 0, c2?.[2] || 0, c1?.[3] || 0, c1?.[4] || 0], 16);
  put(5, hx(t[1]), t[0]); put(6, hx(t[2] || t[1]), t[5] || 0); put(7, hx(t[3]), t[6] || 0); put(8, hx(t[4]), t[7] || 0);
  put(9, hx(L.eng || ENGW), L.eng ? 1 : 0);
  put(10, hx(L.wl || null), 0);
  put(11, hx(L.nose?.[0] || W), L.nose?.[1] || 0);
  put(12, hx(L.wrap?.[0] || W), L.wrap?.[1] || 0);
  put(13, hx(L.wrap?.[3] || null), L.wrap?.[4] || 0);
  put(14, hx(L.acc?.[1] || W), L.acc?.[0] || 0);
  r.set([L.wrap?.[2] || 0, L.nose?.[2] || 0, L.stripes?.[1] || 0, L.cargo ? 1 : 0], 60);
  if (L.stripes) put(2, hx(L.stripes[0]), -9);
  if (c2) r[17] = c2[2];
  r[56 + 3] = c2 ? c2[3] : 0;   // (texel 14's spare: the second line's start)
  if (L.acc) r.set(hx(L.acc[2] || W), 52);
  return r;
}
export const LIVERY_ROWS = LIVERY_IDS.length;

/* ---------- cockpit windows on the fuselage, per family, in shares of the fuselage's width D back from the nose tip:
   the windscreen from xf to xt (two panes, a post in the middle, wrapping round to the angle pf from the top), the
   first side window to x1, the second to x2 (none when x2 is x1); their lower edge at hb of the local half height
   (rising hbs per metre aft), the side windows' upper edge at ht (hts per metre), the windscreen's at htf, the second
   side window's upper edge dropping by `drop` to its rear; post the frames' width (metres), cpost the middle post's
   (radians). mask: dark paint round them (A350). The 747's on its upper deck ---------- */
const CPW = {
  airbus: { xf: 0.36, xt: 0.6, x1: 0.78, x2: 0.92, hb: 0.44, hbs: 0, ht: 0.8, hts: 0, htf: 0.93, pf: 0.95, post: 0.07, cpost: 0.045, drop: 0.32 },
  boeing: { xf: 0.38, xt: 0.62, x1: 0.8, x2: 0.94, hb: 0.48, hbs: 0.05, ht: 0.84, hts: -0.07, htf: 0.95, pf: 0.9, post: 0.07, cpost: 0.03, drop: 0.38 },
  a220: { xf: 0.38, xt: 0.64, x1: 0.88, x2: 0.88, hb: 0.44, hbs: 0.03, ht: 0.82, hts: -0.04, htf: 0.93, pf: 0.95, post: 0.07, cpost: 0.04, drop: 0 },
  regional: { xf: 0.38, xt: 0.62, x1: 0.86, x2: 0.86, hb: 0.46, hbs: 0.03, ht: 0.84, hts: -0.05, htf: 0.94, pf: 0.95, post: 0.06, cpost: 0.035, drop: 0 },
  crj: { xf: 0.48, xt: 0.74, x1: 0.95, x2: 0.95, hb: 0.48, hbs: 0.06, ht: 0.86, hts: -0.08, htf: 0.95, pf: 0.92, post: 0.06, cpost: 0.03, drop: 0 },
  b777: { xf: 0.32, xt: 0.53, x1: 0.69, x2: 0.82, hb: 0.48, hbs: 0.03, ht: 0.83, hts: -0.04, htf: 0.95, pf: 0.92, post: 0.09, cpost: 0.03, drop: 0.32 },
  b787: { xf: 0.3, xt: 0.56, x1: 0.78, x2: 0.78, hb: 0.42, hbs: 0.03, ht: 0.84, hts: -0.05, htf: 0.95, pf: 1.0, post: 0.1, cpost: 0.03, drop: 0 },
  a350: { xf: 0.32, xt: 0.54, x1: 0.71, x2: 0.84, hb: 0.44, hbs: 0, ht: 0.82, hts: 0, htf: 0.93, pf: 0.95, post: 0.09, cpost: 0.04, drop: 0.3, mask: 1 },
  a380: { xf: 0.34, xt: 0.52, x1: 0.64, x2: 0.74, hb: 0.06, hbs: 0, ht: 0.4, hts: 0, htf: 0.42, pf: 1.25, post: 0.1, cpost: 0.03, drop: 0.12 },
  b747: { xf: 0.2, xt: 0.36, x1: 0.5, x2: 0.62, hb: 0.3, hbs: 0, ht: 0.8, hts: -0.03, htf: 0.95, pf: 0.95, post: 0.09, cpost: 0.04, drop: 0.3 },
  turbo: { xf: 0.34, xt: 0.6, x1: 0.82, x2: 1.0, hb: 0.42, hbs: 0.02, ht: 0.86, hts: -0.04, htf: 0.95, pf: 0.95, post: 0.06, cpost: 0.035, drop: 0.35 },
  biz: { xf: 0.44, xt: 0.72, x1: 0.92, x2: 0.92, hb: 0.48, hbs: 0.05, ht: 0.88, hts: -0.08, htf: 0.95, pf: 0.92, post: 0.05, cpost: 0.03, drop: 0 },
};
const NOSE = {
  // the nose's form: its length (to the full section) a share of D, the tip's height (share of the half height), and
  // the curves of its top, bottom and sides (bigger first numbers: blunter)
  airbus: { tip: -0.3, top: [2.1, 0.55], bot: [2.2, 0.5], side: [2.2, 0.52] },
  boeing: { tip: -0.34, top: [1.55, 0.78], bot: [2.1, 0.56], side: [1.8, 0.62] },
  a220: { tip: -0.32, top: [1.8, 0.62], bot: [2.1, 0.55], side: [2.0, 0.56] },
  regional: { tip: -0.34, top: [1.65, 0.72], bot: [2.1, 0.56], side: [1.9, 0.6] },
  crj: { tip: -0.3, top: [1.5, 0.82], bot: [2.0, 0.6], side: [1.7, 0.66] },
  b777: { tip: -0.3, top: [1.9, 0.62], bot: [2.2, 0.52], side: [2.1, 0.54] },
  b787: { tip: -0.26, top: [2.0, 0.66], bot: [2.3, 0.5], side: [2.2, 0.52] },
  a350: { tip: -0.3, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52] },
  a380: { tip: -0.42, top: [2.0, 0.66], bot: [2.4, 0.46], side: [2.3, 0.5] },
  b747: { tip: -0.3, top: [2.3, 0.52], bot: [2.3, 0.5], side: [2.3, 0.5] },
  turbo: { tip: -0.28, top: [1.7, 0.7], bot: [2.1, 0.56], side: [1.9, 0.6] },
  biz: { tip: -0.25, top: [1.5, 0.85], bot: [1.9, 0.6], side: [1.6, 0.68] },
};
function modelRow(sp) {
  const r = new Float32Array(64), L = sp.L, Rr = sp.D / 2, Rz = sp.Dh / 2, ln = sp.ln * sp.D;
  // windows: from behind the front door to before the rear one (or to the tail cone), at winZ of the half height
  const doors = (sp.doors || []).map((d) => d * L), front = doors.filter((d) => d < L * 0.3), rear = doors.filter((d) => d > L * 0.6);
  const w0 = front.length ? front[0] + sp.doorW * 0.5 + 0.5 : ln + 1.4, w1 = rear.length ? rear[rear.length - 1] - sp.doorW * 0.5 - 0.45 : L * (1 - sp.lt) + 0.6;
  const phiC = Math.acos(clamp(sp.winZ, -0.95, 0.95)), phiH = sp.winH / 2 / Rz;
  r.set([L, ln, Rr, Rz], 0);
  r.set([w0, w1, phiC, phiH], 4);
  // the second row: the A380's upper deck on the fuselage, the 747's in its hump (on its own surface, 1; its half
  // height for the windows' size)
  const humpH = sp.D * 0.3;
  if (sp.deck) r.set([L * 0.13, L * (1 - sp.lt) - 0.5, Math.acos(sp.deck), phiH * 0.95], 8);
  else if (sp.hump) r.set([ln * 0.6 + 2.4, L * sp.hump - 3.5, 1.2, sp.winH / 2 / humpH], 8);
  r.set([sp.pitch, sp.winW / sp.pitch, sp.hump ? 1 : 0, sp.hump ? humpH : Rz], 12);
  r.set([0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => doors[i] || 0), 16);
  r.set([sp.doorW, Math.acos(clamp(sp.winZ - 0.12, -0.95, 0.95)), sp.doorH / 2 / Rz, 0], 24);
  r.set([0, 0, 0].map((_, i) => (sp.upDoors?.[i] || 0) * L).concat([sp.deck ? Math.acos(sp.deck - 0.05) : 0]), 28);
  r.set([0, 0].map((_, i) => (sp.exits?.[i] || 0) * L).concat([0.5, 0.95 / Rz]), 32);
  const c = CPW[sp.nose] || CPW.airbus, D = sp.D;
  r.set([c.xf * D, c.xt * D, c.x1 * D, c.x2 * D], 36);
  r.set([c.hb, c.hbs, c.ht, c.hts], 40);
  r.set([c.pf, c.post, c.cpost, c.drop], 44);
  r.set([c.htf, 0, c.mask || 0, sp.hump ? 1 : 0], 48);
  if (sp.nowin) r.set([0, 0], 4);
  r.set([L * (1 - sp.lt), sp.D, sp.mil ? 1 : 0, 0], 52);
  return r;
}

/* ---------- the models: built once, in metres (x forward, y left, z up; the origin on the ground under the main
   gear), each in detail and plain (far out). Per corner: position, normal, material, a second vector (the outline's
   averaged normal, the gear's bay, a disc's own coordinates) and the paint's coordinates (z: on the fuselage metres
   back from the nose, the angle round it from the top, the surface (1 the 747's upper deck); on the fin the share of
   the chord and of the height; on a nacelle the share of its length and the angle) and the model's row in the table.
   Materials: 0 fuselage, 1 fin, 2 dark (intakes, a small aircraft's windows), 3 nacelle, 4 wings and tailplane, 5
   shadow, 6 dark metal, 7 the line, 8 gear, 9 propeller or rotor disc, 11 the core and exhaust, 12 winglets (10 is
   left free). plans: per model its outline from above in convex pieces, for an outline shadow ---------- */
export const STRIDE = 14;
export function geometry() {
  const v = [], ix = [], extra = [], zs = [], meshes = [], detail = {}, low = {}, spins = [], rowOf = {};
  let ROW = 0;
  // the outline from above of the model being built (in detail), for its shadow: convex pieces that do not overlap
  // (the fuselage in strips, the wings and tailplanes from its sides out, the engines' parts ahead of the wing), so
  // the shadow is the same darkness everywhere; [x, y] in model metres, each piece with its strength
  let plan = null;
  const piece = (pts, k = 1) => { if (plan) plan.push({ pts, k }); };
  const both = (pts, k = 1) => { piece(pts, k); piece(pts.map(([x, y]) => [x, -y]), k); };
  const strip = (fus) => { for (let i = 0; i + 1 < fus.length; i++) piece([[fus[i][0], -fus[i][1]], [fus[i + 1][0], -fus[i + 1][1]], [fus[i + 1][0], fus[i + 1][1]], [fus[i][0], fus[i][1]]]); };
  const vert = (p, n, m, o = null, z = null) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); extra.push(o); zs.push(z ? [z[0], z[1], z[2], ROW] : [0, 0, 0, ROW]); return v.length / 7 - 1; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // a flat face (three or four corners), its normal away from `inside`; o as above (a function of the corner, or one)
  function face(pts, m, inside, o = null, z = null) {
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    const c = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
    if (inside && dot(n, sub(c, inside)) < 0) n = n.map((x) => -x);
    const i = pts.map((p) => vert(p, n, m, typeof o === "function" ? o(p) : o, typeof z === "function" ? z(p) : z));
    ix.push(i[0], i[1], i[2]);
    if (i.length === 4) ix.push(i[0], i[2], i[3]);
  }
  // a smooth surface through rings of corners (each ring the same number; a closed ring repeats its first corner at
  // the end): normals from the neighbours, turned away from each ring's middle. z(i, k) the paint's coordinates.
  // caps: close the first or last ring with a flat fan in that material
  function loft(rings, m, { z = null, o = null, cap0 = -1, cap1 = -1, out = null } = {}) {
    const I = rings.length, K = rings[0].length, closed = Math.hypot(...sub(rings[0][0], rings[0][K - 1])) < 1e-6 && Math.hypot(...sub(rings[I - 1][0], rings[I - 1][K - 1])) < 1e-6;
    const mid = rings.map((r) => { const n = closed ? K - 1 : K; return [0, 1, 2].map((j) => r.slice(0, n).reduce((s, p) => s + p[j], 0) / n); });
    const ids = [];
    for (let i = 0; i < I; i++) {
      const row = [];
      for (let k = 0; k < K; k++) {
        const kp = k + 1 < K ? k + 1 : closed ? 1 : k, km = k > 0 ? k - 1 : closed ? K - 2 : k;
        const ip = Math.min(I - 1, i + 1), im = Math.max(0, i - 1);
        const dk = sub(rings[i][kp], rings[i][km]), di = sub(rings[ip][k], rings[im][k]);
        let n = cross(di, dk);
        if (Math.hypot(...n) < 1e-9) n = i === 0 ? sub(mid[0], mid[1]) : sub(mid[I - 1], mid[I - 2]);
        n = norm(n);
        const away = out ? out(i, k, rings[i][k]) : sub(rings[i][k], mid[i]);
        if (dot(n, away) < 0) n = n.map((x) => -x);
        row.push(vert(rings[i][k], n, m, typeof o === "function" ? o(rings[i][k]) : o, z ? z(i, k, rings[i][k]) : null));
      }
      ids.push(row);
    }
    for (let i = 0; i + 1 < I; i++) for (let k = 0; k + 1 < K; k++) ix.push(ids[i][k], ids[i + 1][k], ids[i + 1][k + 1], ids[i][k], ids[i + 1][k + 1], ids[i][k + 1]);
    for (const [i, cm, j] of [[0, cap0, 1], [I - 1, cap1, I - 2]]) {
      if (cm < 0) continue;
      const n = norm(sub(mid[i], mid[j])), c = vert(mid[i], n, cm, typeof o === "function" ? o(mid[i]) : o, z ? z(i, -1, mid[i]) : null);
      const rim = rings[i].map((p, k) => vert(p, n, cm, typeof o === "function" ? o(p) : o, z ? z(i, k, p) : null));
      for (let k = 0; k + 1 < K; k++) ix.push(c, rim[k], rim[k + 1]);
    }
  }
  // a ring round an axis along x: [x, half width, middle z, half height] at y0, k+1 corners from the bottom round the
  // left side over the top (angle from the top, -pi..pi); shape(a) can squash it: [ky, kz]
  const ring = (x, w, zc, hh, n, y0 = 0, shape = null) => Array.from({ length: n + 1 }, (_, k) => {
    const a = -Math.PI + (2 * Math.PI * k) / n, [ky, kz] = shape ? shape(a) : [1, 1];
    return [x, y0 + w * Math.sin(a) * ky, zc + hh * Math.cos(a) * kz];
  });
  const angleOf = (n) => (k) => -Math.PI + (2 * Math.PI * k) / n;
  // a box between two corners, o as in face()
  function box(a, b, m, o = null) {
    const [x0, y0, z0] = a, [x1, y1, z1] = b, c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    for (const q of [[P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)], [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)],
      [P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)], [P(0, 0, 0), P(0, 1, 0), P(0, 1, 1), P(0, 0, 1)], [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)]]) face(q, m, c, o);
  }
  // a wheel: a short cylinder across (axis y) at c, radius r, width w; folds to `bay`
  function wheel(c, r, w, bay, n) {
    const rings = [-w / 2, -w / 2, w / 2, w / 2].map((dy, j) => Array.from({ length: n + 1 }, (_, k) => {
      const a = (2 * Math.PI * k) / n, rr = j === 0 || j === 3 ? r * 0.55 : r;
      return [c[0] + rr * Math.cos(a), c[1] + dy, c[2] + rr * Math.sin(a)];
    }));
    loft(rings, 8, { o: bay, out: (i, k, p) => [p[0] - c[0], 0, p[2] - c[2]], cap0: 8, cap1: 8 });
  }
  // a propeller (axis x, facing forward), a rotor (axis z) or a tail rotor (axis y): a disc whose blades the shader
  // turns (blades < 0: a rotor, turning slower)
  function disc(c, rad, blades, axis, sides) {
    const P = (a) => (axis === "x" ? [c[0], c[1] + rad * Math.cos(a), c[2] + rad * Math.sin(a)] : axis === "y" ? [c[0] + rad * Math.cos(a), c[1], c[2] + rad * Math.sin(a)] : [c[0] + rad * Math.cos(a), c[1] + rad * Math.sin(a), c[2]]);
    const local = (p) => (axis === "x" ? [(p[1] - c[1]) / rad, (p[2] - c[2]) / rad, blades] : axis === "y" ? [(p[0] - c[0]) / rad, (p[2] - c[2]) / rad, blades] : [(p[0] - c[0]) / rad, (p[1] - c[1]) / rad, blades]);
    const back = axis === "x" ? [c[0] - 1, c[1], c[2]] : axis === "y" ? [c[0], c[1] - 1, c[2]] : [c[0], c[1], c[2] - 1];
    for (let k = 0; k < sides; k++) face([c, P((k / sides) * 2 * Math.PI), P(((k + 1) / sides) * 2 * Math.PI)], 9, back, local);
  }
  // an airfoil section as a loop (from the trailing edge over the top to the leading edge and back under it): chord
  // c from x0 (leading edge) back, t thick; along `span` (y for a wing, z for a fin). The paint's chord share per corner
  const AF_HI = [[1, 0.02], [0.6, 0.42], [0.25, 0.5], [0.08, 0.38], [0, 0], [0.08, -0.3], [0.3, -0.36], [0.7, -0.2], [1, -0.02]];
  const AF_LO = [[1, 0.02], [0.3, 0.5], [0, 0], [0.4, -0.3], [1, -0.02]];
  // a lifting surface (wing, tailplane, fin, winglet, pylon) through sections [leading edge x, y, z, chord, thickness]
  // along y (vertical: along z, the thickness across y); material m; z for paint: [chord share, span share, 0]
  function surface(secs, m, hi, vertical = false, zf = null) {
    const af = hi ? AF_HI : AF_LO;
    const rings = secs.map(([x, y, z, c, t]) => af.map(([u, h]) => (vertical ? [x - u * c, y + h * t, z] : [x - u * c, y, z + h * t])));
    const n = secs.length;
    loft(rings, m, { z: (i, k) => (k < 0 ? [0.5, i / Math.max(1, n - 1), 0] : zf ? zf(i, k) : [af[k][0], i / Math.max(1, n - 1), 0]),
      out: (i, k, p) => { const [x, y, z, c] = secs[i]; const u = af[k][0]; return vertical ? [u < 0.05 ? 1 : 0, p[1] - y, 0] : [u < 0.05 ? 1 : 0, 0, p[2] - z]; },
      cap0: -1, cap1: m });
  }

  // an airliner, a regional, a business jet or a turboprop
  function airliner(sp, hi) {
    const { L, S } = sp, Rr = sp.D / 2, Rz = sp.Dh / 2, ln = sp.ln * sp.D, lt = sp.lt * L, prop = sp.eng === "prop";
    const NS = hi ? 24 : 8, nf = NOSE[sp.nose] || NOSE.airbus, x0 = L / 2;   // (x0: the nose tip; xm = x0 - x)
    const curve = ([a, b], t) => Math.pow(1 - Math.pow(1 - t, a), b);
    // the fuselage's section at xm metres back from the nose: [half width, middle z, half height]
    const zTip = nf.tip * Rz, zEnd = Rz * 0.42, rEnd = Rr * 0.09;
    const sec = (xm) => {
      if (xm < ln) {
        const t = clamp(xm / ln, 0.002, 1), top = zTip + (Rz - zTip) * curve(nf.top, t), bot = zTip - (Rz + zTip) * curve(nf.bot, t);
        return [Rr * curve(nf.side, t), (top + bot) / 2, (top - bot) / 2];
      }
      if (xm > L - lt) {
        const s = clamp((xm - (L - lt)) / lt, 0, 1), top = Rz - (Rz - zEnd - rEnd) * Math.pow(s, 2.0), bot = -Rz + (Rz + zEnd - rEnd) * Math.pow(s, 1.15);
        return [Rr - (Rr - rEnd) * Math.pow(s, 1.35), (top + bot) / 2, (top - bot) / 2];
      }
      return [Rr, 0, Rz];
    };
    const topAt = (xm) => { const [, zc, hh] = sec(xm); return zc + hh; }, botAt = (xm) => { const [, zc, hh] = sec(xm); return zc - hh; };
    const noseT = hi ? [0, 0.012, 0.04, 0.09, 0.16, 0.25, 0.36, 0.49, 0.63, 0.78, 0.9, 1] : [0, 0.08, 0.3, 0.62, 1];
    const tailT = hi ? [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.96, 1] : [0, 0.4, 0.8, 1];
    const xs = [...noseT.map((t) => Math.max(0.01, t * ln)), ...(hi ? [L * 0.3, L * 0.5] : []), ...tailT.map((t) => L - lt + t * lt)];
    const shapeF = sp.fam === "a380" ? (a) => [1 + 0.05 * Math.cos(2 * a), 1] : null;
    const fusW = (xm) => sec(xm)[0];
    strip(xs.map((xm) => [x0 - xm, fusW(xm)]));
    loft(xs.map((xm) => { const [w, zc, hh] = sec(xm); return ring(x0 - xm, w, zc, hh, NS, 0, shapeF); }), 0,
      { z: (i, k) => [xs[i], k < 0 ? 0 : angleOf(NS)(k), 0], out: (i, k, p) => [i === 0 ? 1 : 0, p[1], p[2] - sec(xs[i])[1]], cap1: 6 });
    // the 747's upper deck: a hump over the front third, its own surface for the paint (its windows)
    if (sp.hump) {
      // (its top rises from the nose to the upper deck's height, runs level, and fairs down into the fuselage over its
      // last ten metres; its lower half buried in the fuselage)
      const hl = L * sp.hump, hw = Rr * 0.7, top = Rz + sp.D * 0.24, fair = 10;
      const hs = hi ? [0.3, 0.7, 1.4, 2.4, 3.6, 5, 7, hl - fair - 1, hl - fair * 0.75, hl - fair * 0.5, hl - fair * 0.25, hl] : [0.5, 3, hl - fair, hl - fair / 2, hl];
      const prof = (xm) => {
        const a = clamp(xm / 7.5, 0, 1), up = Math.sqrt(Math.max(0, 1 - (1 - a) ** 2)), b = xm < hl - fair ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (xm - (hl - fair))) / fair);
        const base = topAt(xm), t = base + (top - base) * up * b + 0.02, bot = base - Rz * 0.5;
        const w = hw * (0.25 + 0.75 * Math.min(1, Math.sqrt(a) * 1.15)) * (0.45 + 0.55 * b);
        return [w, (t + bot) / 2, (t - bot) / 2];
      };
      loft(hs.map((xm) => { const [w, zc, hh] = prof(xm); return ring(x0 - xm, w, zc, hh, hi ? 18 : 6); }), 0,
        { z: (i, k) => [hs[i], k < 0 ? 0 : angleOf(hi ? 18 : 6)(k), 1], out: (i, k, p) => [0, p[1], p[2] - prof(hs[i])[1]], cap0: 0, cap1: 0 });
    }
    // ATR: the gear's fairings low on the sides
    if (sp.sponson) for (const s of [1, -1]) {
      const xa = L * (sp.main - 0.08), xb = L * (sp.main + 0.12), z = -Rz * 0.62, ps = hi ? [0, 0.15, 0.5, 0.85, 1] : [0, 0.5, 1];
      loft(ps.map((t) => ring(x0 - (xa + (xb - xa) * t), Rr * 0.28 * Math.sin(Math.PI * clamp(t, 0.06, 0.94)) ** 0.5, z, Rz * 0.3 * Math.sin(Math.PI * clamp(t, 0.06, 0.94)) ** 0.5, hi ? 10 : 5, s * Rr * 0.82)), 0,
        { z: (i, k, p) => [x0 - p[0], -2.6, 0] });
    }

    // the wing: chord at the side of the fuselage from the area, a straight trailing edge inboard (jets), its
    // leading edge swept; low (jets) or on top (turboprops, the RJ)
    const half = S / 2, tipC = (sp.A / S) * 2 * sp.taper / (1 + sp.taper), sideC = (sp.A / S) * 2 / (1 + sp.taper) * (prop ? 1 : 1.08);
    const sweepLE = Math.atan(Math.tan(sp.sw * R) + (sideC - tipC) / (4 * half)), xMain = x0 - sp.main * L;
    const xLEside = xMain + sideC * (prop ? 0.72 : 0.68), ySide = Rr * 0.85;
    const lead = (y) => xLEside - Math.max(0, y - ySide) * Math.tan(sweepLE);
    const yk = prop ? ySide : half * 0.36, xTEin = xLEside - sideC;
    // (the trailing edge: straight across inboard to the kink, then on to the tip's chord)
    const trail = (y) => (y <= yk ? xTEin : xTEin + ((lead(half) - tipC) - xTEin) * ((y - yk) / (half - yk)));
    const chord = (y) => (prop ? sideC + (tipC - sideC) * clamp((y - ySide) / (half - ySide), 0, 1) : lead(y) - trail(y));
    const zW = sp.high ? Rz * 1.04 : -Rz * 0.56, dihT = Math.tan(sp.dih * R);
    const zAt = (y) => zW + Math.max(0, y - ySide) * dihT, tc = (y) => (0.15 - 0.05 * (y / half)) * chord(y);
    const wy = prop ? [0, ySide, half] : hi ? [0, ySide, yk, half * 0.7, half] : [0, ySide, yk, half];
    const tipDy = sp.tip === "raked" ? half * 0.08 : 0;
    for (const s of [1, -1]) {
      const secs = wy.map((y) => { const yy = y === half ? half - tipDy : y, c = y === half && tipDy ? tipC * 1.5 : chord(yy); return [lead(yy), s * yy, zAt(yy), c, (0.15 - 0.05 * (yy / half)) * c]; });
      if (tipDy) secs.push([lead(half - tipDy) - (tipC * 1.5) * 0.85 + 0.1, s * half, zAt(half) + 0.15, tipC * 0.35, tipC * 0.04]);
      surface(secs, 4, hi, false, (i, k) => [(hi ? AF_HI : AF_LO)[k]?.[0] ?? 0, i / secs.length, 0]);
      // (its outline from above: from the fuselage's side out)
      if (s > 0) for (let j = 1; j + 1 <= secs.length - 1; j++) {
        const [a, b] = [secs[j], secs[j + 1]];
        both([[a[0], Math.abs(a[1])], [b[0], Math.abs(b[1])], [b[0] - b[3], Math.abs(b[1])], [a[0] - a[3], Math.abs(a[1])]]);
      }
      // wing tip devices (material 12): a sequence of segments out and up from the tip
      const t0 = secs[secs.length - 1], segs = tipDevice(sp, [t0[0], Math.abs(t0[1]), t0[2], t0[3]]);
      for (const seg of segs) surface(seg.map((q) => [q[0], s * q[1], q[2], q[3], q[4]]), 12, hi, false, (i, k) => [(hi ? AF_HI : AF_LO)[k]?.[0] ?? 0, i, 0]);
      // flap track fairings under the wing (detail)
      if (hi && !prop) for (const f of (S > 45 ? [0.22, 0.42, 0.6, 0.76] : [0.25, 0.48, 0.7])) {
        const y = half * f, xe = lead(y) - chord(y), z = zAt(y) - tc(y) * 0.3, len = chord(y) * 0.55, rr = Math.max(0.12, chord(y) * 0.045);
        const ps = [0, 0.3, 0.75, 1];
        loft(ps.map((t) => ring(xe + chord(y) * 0.28 - len * t, rr * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)) ** 0.6, z - rr * 0.6 * Math.sin(Math.PI * t), rr * 1.2 * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)) ** 0.6, 6, s * y)), 4,
          { z: () => [0.5, 0.5, 0] });
      }
    }

    // the tail: fin from the fuselage's top over the tail cone (paint: chord and height shares), tailplane low at the
    // back, on top of the fin (T-tail) or high on it (ATR)
    const finTop = sp.H - sp.hb - Rz, xmFin = L - lt * (sp.tail === "T" ? 0.92 : 0.86);
    const finRootZ = sp.trijet ? topAt(xmFin) + sp.engT.d * 0.75 : topAt(xmFin + 1.0) - 0.2;
    const finH = Math.max(1.2, finTop - finRootZ), finC = finH * (sp.tail === "T" ? 1.15 : sp.fam === "atr" || sp.fam === "dh8" ? 1.05 : 1.12) * (L < 20 ? 1.1 : 1);
    const finTip = finC * (sp.tail === "T" ? 0.62 : 0.36), finSw = Math.tan(sp.finSw * R) * finH;
    const xFinLE = x0 - xmFin, finT = Math.max(0.1, finC * 0.1);
    const fh = hi ? [0, 0.35, 0.7, 1] : [0, 1];
    const finSecs = fh.map((h) => [xFinLE - finSw * h, 0, finRootZ + finH * h, finC + (finTip - finC) * h, finT * (1 - 0.4 * h)]);
    surface(finSecs, 1, hi, true, (i, k) => [(hi ? AF_HI : AF_LO)[k][0], fh[i], 0]);
    if (sp.dorsal) {
      const dl = finC * sp.dorsal * 1.2, dh = finH * 0.22, ds = hi ? [0, 0.5, 1] : [0, 1];
      surface(ds.map((t) => [xFinLE + dl * (1 - t) - finSw * 0.02, 0, finRootZ + dh * t * 0.9, dl * (1 - t) + finC * 0.4 * t + 0.3, finT * 0.8]), 1, hi, true, (i, k) => [0, 0, 9]);
    }
    const tpHalf = sp.tpS / 2, tpC = finC * (sp.tail === "T" ? 0.62 : 0.72), tpSw = Math.tan((sp.tail === "T" ? 28 : sp.fam === "atr" || sp.fam === "dh8" ? 8 : 33) * R);
    let tpX, tpZ;
    if (sp.tail === "T") { tpX = xFinLE - finSw + finTip * 0.05; tpZ = finRootZ + finH - 0.05; }
    else if (sp.tail === "cross") { tpX = xFinLE - finSw * 0.42 - 0.1; tpZ = finRootZ + finH * 0.42; }
    else { tpX = x0 - (L - lt * 0.72); tpZ = sec(L - lt * 0.6)[1] + 0.1; }
    for (const s of [1, -1]) {
      const ts = hi ? [0, 0.3, 1] : [0, 1];
      const tsec = ts.map((t) => { const y = 0.05 + (tpHalf - 0.05) * t, c = tpC * (1 - 0.6 * t); return [tpX - y * tpSw, s * y, tpZ + (sp.tail === "conv" ? y * Math.tan(6 * R) : 0), c, c * 0.1]; });
      surface(tsec, 4, hi);
      if (s > 0) {
        // (from the fuselage's side, or the fin's for a T-tail)
        const xa = tsec[0][0], y0 = sp.tail === "conv" ? Math.min(tpHalf * 0.8, fusW(x0 - (xa - tpC / 2))) : 0.1, k0 = (y0 - 0.05) / (tpHalf - 0.05), c0 = tpC * (1 - 0.6 * k0), b = tsec[tsec.length - 1];
        both([[tpX - y0 * tpSw, y0], [b[0], tpHalf], [b[0] - b[3], tpHalf], [tpX - y0 * tpSw - c0, y0]]);
      }
    }

    // the engines: nacelles under the wings, on the rear fuselage, in the fin (MD-11), or turboprops
    const E = sp.engT, en = hi ? 18 : 6;
    function nacelle(xf, y, z, eT, chevSide = 1) {
      const d = eT.d, l = eT.l, flat = eT.flat || 0, shp = flat ? (a) => [1, Math.cos(a) < 0 ? flat : 1] : null;
      const cw = hi ? [[0.2, 0.36], [0.0, 0.43], [0.02, 0.48], [0.1, 0.5], [0.35, 0.5], [0.7, 0.45], [1, eT.core ? 0.38 : 0.33]] : [[0, 0.43], [0.3, 0.5], [1, eT.core ? 0.38 : 0.33]];
      loft(cw.map(([u, r]) => ring(xf - u * l, r * d, z, r * d, en, y, u < 0.5 ? shp : null)), 3,
        { z: (i, k) => [cw[i][0], k < 0 ? 0 : angleOf(en)(k), i === 0 ? -1 : 0], out: (i, k, p) => [0, p[1] - y, p[2] - z].map((q) => (i === 0 ? -q : q)), cap0: 2 });
      // the spinner in the fan, then the core and its plug behind the cowl
      if (hi) loft([0, 0.5, 1].map((t) => ring(xf - 0.2 * l - 0.05 + d * 0.12 * (1 - t), d * 0.13 * Math.sqrt(t) + 0.01, z, d * 0.13 * Math.sqrt(t) + 0.01, 8, y)), 6);
      const core = eT.core ? [[1, 0.3], [1 + eT.core / l * 0.5, 0.27], [1 + eT.core / l, 0.2], [1 + eT.core / l + 0.001, 0.13], [1 + (eT.core + d * 0.35) / l, 0.01]]
        : [[1, 0.31], [1.02, 0.22], [1 + d * 0.25 / l, 0.01]];
      loft(core.map(([u, r]) => ring(xf - u * l, r * d, z, r * d, hi ? 12 : 5, y)), 11, { z: (i) => [core[i][0], 0, eT.chev ? chevSide : 0] });
      return { d, l };
    }
    const yMainDefault = Math.max(Rr * 0.95, S * 0.085);
    let mainY = yMainDefault, mainTop = zW;
    if (sp.eng === "wing") for (const f of sp.ey) for (const s of [1, -1]) {
      const y = f * half, high = sp.high, fwd = sp.fam === "b737" ? (E.flat === 0.9 ? 0.75 : 0.62) : 0.55;
      const xf = lead(y) + E.l * fwd + (sp.fam === "b737" ? 0.3 : 0), zt = zAt(y) - tc(y) * 0.45;
      const z = high ? zt - E.d * 0.55 : sp.fam === "b737" ? zt - E.d * 0.42 : zt - E.d * 0.58 - 0.12;
      nacelle(xf, s * y, z, E);
      if (s > 0 && xf > lead(y)) both([[lead(Math.max(0, y - E.d / 2)), y - E.d / 2], [xf, y - E.d * 0.38], [xf, y + E.d * 0.38], [lead(y + E.d / 2), y + E.d / 2]]);
      // the pylon from the nacelle's top to under the wing
      const pc = E.l * (sp.fam === "b737" ? 0.9 : 1.0), pt = Math.max(0.15, E.d * 0.1);
      surface([[xf - E.l * 0.15, s * y, z + E.d * 0.3], [lead(y) + 0.2, s * y, zt + tc(y) * 0.2]].map(([x, yy, zz], i) => [x, yy, zz, i ? chord(y) * 0.55 : pc, pt]), 4, hi, true);
    }
    if (sp.eng === "rear") for (const s of [1, -1]) {
      const xm = L - lt * 0.98 + E.l * 0.1, rz = sec(xm)[1] + sec(xm)[2] * 0.3, y = s * (sec(xm)[0] + E.d * 0.55 + 0.12), xf = x0 - xm + E.l * 0.45;
      nacelle(xf, y, rz, E);
      if (s > 0) both([[xf - E.l * 1.1, Math.abs(y) - E.d / 2], [xf, Math.abs(y) - E.d / 2], [xf, Math.abs(y) + E.d / 2], [xf - E.l * 1.1, Math.abs(y) + E.d / 2]]);
      surface([[xf - E.l * 0.25, s * (Math.abs(y) - E.d * 0.3), rz], [xf - E.l * 0.25, s * sec(xm)[0] * 0.5, rz]].map(([x, yy, zz]) => [x, yy, zz, E.l * 0.5, 0.2]), 4, hi, false);
    }
    if (sp.trijet) {
      // (the MD-11's third engine in the fin's root, its nacelle through it)
      const xf = xFinLE + E.l * 0.4, z = finRootZ - E.d * 0.35;
      nacelle(xf, 0, z, E);
    }
    if (prop) for (const f of sp.ey) for (const s of [1, -1]) {
      const y = f * half, xf = lead(y) + E.d * 1.15, z = zW - E.d * 0.28;
      const cw = hi ? [[0, 0.08], [0.06, 0.38], [0.16, 0.5], [0.5, 0.52], [0.8, 0.42], [1, 0.12]] : [[0, 0.1], [0.2, 0.5], [1, 0.15]];
      loft(cw.map(([u, r]) => ring(xf - u * E.l, r * E.d, z - (u > 0.3 ? (u - 0.3) * E.d * 0.25 : 0), r * E.d * 1.15, en, s * y)), 3,
        { z: (i, k) => [0.5, k < 0 ? 0 : angleOf(en)(k), 0], out: (i, k, p) => [0, p[1] - s * y, p[2] - z] });
      if (hi) loft([0, 0.6, 1].map((t) => ring(xf + E.d * 0.55 * (1 - t), E.d * 0.2 * Math.sqrt(t) + 0.01, z, E.d * 0.2 * Math.sqrt(t) + 0.01, 8, s * y)), 6);
      disc([xf + E.d * 0.25, s * y, z], sp.pd / 2, sp.props, "x", hi ? 18 : 10);
      if (s > 0 && xf > lead(y)) both([[lead(y), y - E.d / 2], [xf, y - E.d * 0.4], [xf, y + E.d * 0.4], [lead(y), y + E.d / 2]]);
      if (sp.fam === "dh8" && f === sp.ey[0]) { mainY = y; mainTop = z - E.d * 0.4; }
    }
    if (sp.sponson) { mainY = Rr * 0.85; mainTop = -Rz * 0.6; }

    // the gear: the nose gear under the cockpit, the main legs under the wing (wide bodies: bogies of four or six;
    // the 747 and A380 more legs under the fuselage); folds up into its bay
    const ground = -(Rz + sp.hb), wr = clamp(sp.D * 0.155, 0.28, 0.66), ww = wr * 0.75;
    const legs = (x, y, top, n, r) => {
      const bay = [x, y, top - 0.2];
      box([x - 0.1, y - 0.1, ground + r], [x + 0.1, y + 0.1, top], 8, bay);
      const rows = n <= 2 ? [0] : n === 4 ? [-1.1, 1.1] : [-2.2, 0, 2.2];
      if (rows.length > 1) box([x - r * (rows.length + 0.2), y - 0.07, ground + r - 0.07], [x + r * (rows.length + 0.2), y + 0.07, ground + r + 0.07], 8, bay);
      for (const dx of rows) for (const dy of n === 1 ? [0] : [-1, 1]) wheel([x + dx * r, y + dy * (ww * 0.62 + 0.07), ground + r], r, ww, bay, hi ? 10 : 6);
    };
    if (hi) {
      const xn = x0 - Math.max(ln * 0.55, 2.0), nr = wr * 0.72;
      legs(xn, 0, botAt(x0 - xn) + 0.1, 2, nr);
      const mx = xMain;
      for (const s of [1, -1]) legs(mx, s * mainY, mainTop, sp.wheels, wr);
      if (sp.body) sp.body.forEach((n, j) => { const bx = mx + (sp.fam === "a380" ? -2.8 : sp.fam === "b747" ? 2.6 : -1.5); for (const s of n === 2 ? [0] : [1, -1]) legs(bx, s * Rr * 0.36, -Rz * 0.7, n, wr); });
    }
    return { dx: -xMain, dz: -ground };
  }
  // the wing tip devices: segments of [leading edge x, y, z, chord, thickness], from the tip section t0
  function tipDevice(sp, t0) {
    const [x, y, z, c] = t0, h = sp.wl || 0, ss = [];
    const up = (pts) => pts.map(([dx, dy, dz, k]) => [x + dx, y + dy, z + dz, c * k, c * k * 0.08]);
    if (!h) return ss;
    switch (sp.tip) {
      case "fence": ss.push(up([[0.3, 0, -h * 0.4, 1.0], [-c * 0.3, 0, h * 0.6, 0.5]])); break;
      case "sharklet": ss.push(up([[0, 0, 0, 1], [-c * 0.35, h * 0.12, h * 0.25, 0.62], [-c * 0.7, h * 0.18, h * 0.6, 0.42], [-c * 1.15, h * 0.2, h, 0.25]])); break;
      case "blended": case "canted": {
        const cant = sp.tip === "canted" ? 0.18 : 0.12;
        ss.push(up([[0, 0, 0, 1], [-c * 0.25, h * 0.14, h * 0.2, 0.6], [-c * 0.55, h * (cant + 0.08), h * 0.55, 0.42], [-c * 0.95, h * (cant + 0.1), h, 0.24]])); break;
      }
      case "at": ss.push(up([[0, 0, 0, 1], [-c * 0.3, h * 0.12, h * 0.25, 0.55], [-c * 1.0, h * 0.18, h, 0.22]]), up([[-c * 0.1, 0, 0, 0.7], [-c * 0.45, h * 0.12, -h * 0.38, 0.28]])); break;
      case "curved": ss.push(up([[0, 0, 0, 1], [-c * 0.2, h * 0.18, h * 0.1, 0.8], [-c * 0.45, h * 0.28, h * 0.35, 0.6], [-c * 0.75, h * 0.3, h * 0.7, 0.42], [-c * 1.05, h * 0.3, h, 0.22]])); break;
    }
    return ss;
  }
  // a small single-engined aeroplane or a twin: a cabin narrowing to the tail, a straight wing high or low, the
  // propeller at the nose (or two on the wings), fixed or folding gear
  function single(sp, hi) {
    const { L, S, D } = sp, r = D / 2, n = hi ? 12 : 6, twin = sp.eng === "prop";
    const st = [[-L / 2, r * 0.18, r * 0.35], [-L / 2 + L * 0.35, r * 0.6, r * 0.18], [-L / 2 + L * 0.6, r, r * 0.05], [L / 2 - L * 0.2, r, 0], [L / 2 - L * 0.06, r * 0.75, -r * 0.1], [L / 2, r * 0.3, -r * 0.1]];
    loft(st.map(([x, w, zc]) => ring(x, w, zc, w * 0.97, n)), 0, { z: (i, k) => [L / 2 - st[i][0], k < 0 ? 0 : angleOf(n)(k), 2], cap0: 0, cap1: 6 });
    const cw = Math.max(1.3, S * 0.13), xw = L / 2 - L * (twin ? 0.42 : 0.28), zw = sp.high ? r * 1.0 : -r * 0.6;
    strip(st.map(([x, w]) => [x, w]));
    both([[xw, r * 0.9], [xw - 0.15, S / 2], [xw - 0.15 - cw * 0.75, S / 2], [xw - cw, r * 0.9]]);
    face([[xw + 0.15, r * 0.7, r * 0.75], [xw + 0.85, r * 0.6, r * 0.45], [xw + 0.85, -r * 0.6, r * 0.45], [xw + 0.15, -r * 0.7, r * 0.75]].map((p) => [p[0] + (sp.high ? 0.2 : twin ? 2.0 : -0.4), p[1], p[2] + 0.03]), 2, [0, 0, -5]);
    for (const s of [1, -1]) surface([[xw, s * 0.1, zw, cw, 0.18], [xw - 0.15, s * S / 2, zw + (sp.high ? 0 : S * 0.03), cw * 0.75, 0.12]], 4, hi);
    const finH = L * 0.2, fc = L * 0.16;
    surface([[-L / 2 + fc, 0, r * 0.3, fc, 0.1], [-L / 2 + fc - finH * 0.5, 0, r * 0.3 + finH, fc * (sp.tt ? 0.75 : 0.45), 0.08]], 1, hi, true, (i, k) => [(hi ? AF_HI : AF_LO)[k][0], i, 0]);
    const tz = sp.tt ? r * 0.3 + finH : r * 0.3, tx = sp.tt ? -L / 2 + fc - finH * 0.5 : -L / 2 + 0.05 + L * 0.11;
    for (const s of [1, -1]) surface([[tx, s * 0.05, tz, L * 0.1, 0.08], [tx - 0.1, s * S * 0.18, tz, L * 0.07, 0.06]], 4, hi);
    both([[tx, r * 0.3], [tx - 0.1, S * 0.18], [tx - 0.1 - L * 0.07, S * 0.18], [tx - L * 0.1, r * 0.3]]);
    if (twin) for (const s of [1, -1]) {
      const y = sp.ey[0] * S / 2, xf = xw + sp.ed * 1.2, z = zw;
      loft([[0, 0.1], [0.15, 0.5], [0.7, 0.45], [1, 0.1]].map(([u, rr]) => ring(xf - u * sp.el, rr * sp.ed, z, rr * sp.ed, hi ? 10 : 5, s * y)), 3, { z: () => [0.5, 0, 0] });
      disc([xf + 0.1, s * y, z], sp.pd / 2, sp.props, "x", hi ? 14 : 10);
    } else {
      loft([[L / 2, r * 0.3], [L / 2 + 0.25, r * 0.06]].map(([x, w]) => ring(x, w, -r * 0.1, w, n)), 6);
      disc([L / 2 + 0.06, 0, -r * 0.1], sp.pd / 2, sp.props, "x", hi ? 14 : 10);
    }
    const ground = -(r + sp.hb), wr = 0.22 * Math.max(1, D / 1.2), mainX = xw - cw * 0.8;
    if (hi) {
      const g = (x, y, top, rr) => { const bay = [x, y, top]; box([x - 0.06, y - 0.05, ground + rr], [x + 0.06, y + 0.05, top], 8, bay); wheel([x, y, ground + rr], rr, rr * 0.7, bay, 8); };
      g(L / 2 - L * 0.1, 0, -r * 0.5, wr * 0.85);
      for (const s of [1, -1]) g(mainX, s * Math.max(r * 1.2, S * 0.12), sp.high ? -r * 0.6 : zw, wr);
    }
    return { dx: -mainX, dz: -ground };
  }
  // a helicopter: the cabin, the tail boom, the fin, the skids, the main rotor and the tail rotor turning
  function heli(sp, hi) {
    const { L, D } = sp, r = D / 2, n = hi ? 12 : 6, body = L * 0.42;
    const st = [[-body * 0.45, r * 0.45, r * 0.15], [-body * 0.2, r * 0.95, 0], [body * 0.25, r, 0], [body * 0.45, r * 0.75, -r * 0.15], [body * 0.55, r * 0.25, -r * 0.25]];
    loft(st.map(([x, w, zc]) => ring(x, w, zc, w, n)), 0, { z: (i, k) => [body * 0.55 - st[i][0], k < 0 ? 0 : angleOf(n)(k), 2], cap0: 0, cap1: 0 });
    if (plan) {
      strip(st.map(([x, w]) => [x, w]));
      // (the tail boom up to the cabin, and the main rotor's disc, faint)
      piece([[-L * 0.62, -0.12], [-body * 0.45, -r * 0.3], [-body * 0.45, r * 0.3], [-L * 0.62, 0.12]]);
      const ro = sp.S / 2, nn = 20;
      for (let k = 0; k < nn; k++) {
        const a0 = (k / nn) * 2 * Math.PI, a1 = ((k + 1) / nn) * 2 * Math.PI;
        if (Math.cos((a0 + a1) / 2) < -0.92 && ro > L * 0.3) continue;
        piece([[0.01 * Math.cos(a0), 0.01 * Math.sin(a0)], [ro * Math.cos(a0), ro * Math.sin(a0)], [ro * Math.cos(a1), ro * Math.sin(a1)], [0.01 * Math.cos(a1), 0.01 * Math.sin(a1)]], 0.35);
      }
    }
    face([[body * 0.3, r * 0.75, r * 0.45], [body * 0.5, r * 0.6, -r * 0.05], [body * 0.5, -r * 0.6, -r * 0.05], [body * 0.3, -r * 0.75, r * 0.45]].map((p) => [p[0], p[1], p[2] + 0.03]), 2, [0, 0, -5]);
    loft([[-L * 0.62, 0.12, r * 0.5], [-body * 0.4, r * 0.32, r * 0.3]].map(([x, w, zc]) => ring(x, w, zc, w, hi ? 6 : 4)), 0, { z: () => [L, 0, 2] });
    surface([[-L * 0.53, 0, r * 0.4, L * 0.1, 0.08], [-L * 0.53 - r * 0.5, 0, r * 0.4 + r * 1.6, L * 0.05, 0.06]], 1, hi, true, (i, k) => [(hi ? AF_HI : AF_LO)[k][0], i, 0]);
    for (const s of [1, -1]) surface([[-L * 0.53, s * 0.05, r * 0.5, L * 0.05, 0.06], [-L * 0.53, s * r * 1.1, r * 0.5, L * 0.04, 0.05]], 4, hi);
    box([-0.5, -r * 0.25, r + 0.0], [0.6, r * 0.25, r + 0.3], 6);
    const ground = -(r + 0.55);
    for (const s of [1, -1]) {
      box([-body * 0.4, s * r * 0.9 - 0.05, ground], [body * 0.45, s * r * 0.9 + 0.05, ground + 0.1], 8);
      if (hi) for (const x of [-body * 0.2, body * 0.25]) box([x - 0.05, s * r * 0.75 - 0.04, ground], [x + 0.05, s * r * 0.75 + 0.04, -r * 0.6], 8);
    }
    disc([0, 0, r + 0.35], sp.S / 2, -sp.rotor, "z", hi ? 20 : 12);
    disc([-L * 0.6, r * 0.12 + 0.08, r * 1.2], L * 0.08, -2, "y", 8);
    return { dx: 0, dz: -ground };
  }

  // each model twice: in detail and plain (plain shared by close variants); then the shadow and the line
  const rows = [], ids = Object.keys(SPEC);
  ids.forEach((id, i) => { rowOf[id] = LIVERY_ROWS + i; rows.push(SPEC[id].fam && FAM[SPEC[id].fam] ? modelRow(SPEC[id]) : new Float32Array(64)); });
  const plans = {};
  for (const id of ids) for (const hi of [true, false]) {
    if (!hi && LOW_OF[id]) continue;
    const sp = SPEC[id], first = ix.length, v0 = v.length / 7;
    ROW = rowOf[id];
    plan = hi ? [] : null;
    const { dx, dz } = (sp.kind === "heli" ? heli : sp.kind === "single" || sp.fam === "twin" ? single : airliner)(sp, hi);
    if (hi) plans[id] = plan.map((q) => ({ k: q.k, pts: q.pts.map(([x, y]) => [x + dx, y]) }));
    plan = null;
    // (moved so that the main gear stands at the origin; the discs last, drawn over what is behind them)
    for (let i = v0; i < v.length / 7; i++) {
      v[i * 7] += dx; v[i * 7 + 2] += dz;
      if (v[i * 7 + 6] === 8 && extra[i]) extra[i] = [extra[i][0] + dx, extra[i][1], extra[i][2] + dz];
    }
    const solid = [], discs = [];
    for (let i = first; i < ix.length; i += 3) (v[ix[i] * 7 + 6] === 9 ? discs : solid).push(ix[i], ix[i + 1], ix[i + 2]);
    ix.length = first; for (const t of solid) ix.push(t); for (const t of discs) ix.push(t);
    (hi ? detail : low)[id] = meshes.length;
    spins.push(hi && sp.kind !== "jet");
    meshes.push({ vEnd: v.length / 7, id, hi, first, count: ix.length - first, verts: v.length / 7 - v0 });
  }
  for (const [id, to] of Object.entries(LOW_OF)) low[id] = low[to];
  // the shadow (a quad the shader cuts to the aircraft's outline from above, see aircraft.mjs) and the line down to it
  let first = ix.length;
  { const n = [0, 0, 1]; const a = vert([-1.1, -1.1, 0], n, 5), b = vert([1.1, -1.1, 0], n, 5), c = vert([1.1, 1.1, 0], n, 5), d = vert([-1.1, 1.1, 0], n, 5); ix.push(a, b, c, a, c, d); }
  const shadow = meshes.length; meshes.push({ vEnd: v.length / 7, first, count: ix.length - first }); spins.push(false);
  first = ix.length;
  { const n = [0, 0, 1], b = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]; for (let k = 0; k < 4; k++) { const [x0, y0] = b[k], [x1, y1] = b[(k + 1) % 4]; const i = [vert([x0, y0, 0], n, 7), vert([x1, y1, 0], n, 7), vert([x1, y1, 1], n, 7), vert([x0, y0, 1], n, 7)]; ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); } }
  const stalk = meshes.length; meshes.push({ vEnd: v.length / 7, first, count: ix.length - first }); spins.push(false);
  // per corner the second vector: for the outline the average of every face's normal at the same place (in the same
  // model), so pushing the corners out leaves no cracks; for the gear its bay, for a disc its own coordinates
  const N = v.length / 7, out = new Float32Array(N * STRIDE);
  let vs = 0;
  for (const m of meshes) {
    const at = new Map(), keys = [];
    for (let i = vs; i < m.vEnd; i++) {
      if (extra[i]) { keys.push(null); continue; }
      const k = Math.round(v[i * 7] * 50) + "," + Math.round(v[i * 7 + 1] * 50) + "," + Math.round(v[i * 7 + 2] * 50);
      keys.push(k);
      let s = at.get(k);
      if (!s) at.set(k, (s = [0, 0, 0]));
      s[0] += v[i * 7 + 3]; s[1] += v[i * 7 + 4]; s[2] += v[i * 7 + 5];
    }
    for (let i = vs; i < m.vEnd; i++) {
      const o = i * STRIDE, z = zs[i];
      for (let j = 0; j < 7; j++) out[o + j] = v[i * 7 + j];
      out[o + 10] = z[0]; out[o + 11] = z[1]; out[o + 12] = z[2]; out[o + 13] = z[3] || 0;
      if (extra[i]) { for (let j = 0; j < 3; j++) out[o + 7 + j] = extra[i][j]; continue; }
      const s = at.get(keys[i - vs]), l = Math.hypot(s[0], s[1], s[2]) || 1;
      out[o + 7] = s[0] / l; out[o + 8] = s[1] / l; out[o + 9] = s[2] / l;
    }
    vs = m.vEnd;
  }
  // the table: liveries, then models
  const H = LIVERY_ROWS + rows.length, table = new Float32Array(16 * 4 * H);
  LIVERY_IDS.forEach((k, i) => table.set(liveryRow(LIVERIES[k]), i * 64));
  rows.forEach((r, i) => table.set(r, (LIVERY_ROWS + i) * 64));
  return { v: out, ix: new Uint32Array(ix), stride: STRIDE, meshes, detail, low, shadow, stalk, spins, plans, table: { w: 16, h: H, data: table }, rowOf,
    attribs: [["a_p", 3, 0], ["a_n", 3, 3], ["a_m", 1, 6], ["a_o", 3, 7], ["a_z", 4, 10]] };
}

/* ---------- the paint, in GLSL (put into the model shader of site/aircraft.mjs and the hangar page): the colour of
   a model's corner from its material, its paint coordinates z, its livery's row and the airline's colour (i_col), lit
   by the sun as the map's other models. u_pal: the table above (RGBA float, 16 texels a row) ---------- */
export const PAINT_GLSL = `
uniform highp sampler2D u_pal;
vec4 T(int row, int i) { return texelFetch(u_pal, ivec2(i, row), 0); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// how much of a pixel lies past an edge (d: signed distance, w: its change per pixel)
float cov(float d, float w) { return clamp(0.5 + d / max(w, 1e-6), 0.0, 1.0); }
vec3 tailPaint(int lv, float u, float h, vec3 icol) {
  vec4 A = T(lv, 5), B = T(lv, 6), C = T(lv, 7), D = T(lv, 8);
  vec3 a = A.r < -0.5 ? icol : A.rgb, b = B.r < -0.5 ? a : B.rgb;
  int p = int(A.a + 0.5);
  float fu = fwidth(u) + 1e-4, fh = fwidth(h) + 1e-4;
  vec3 c = a;
  if (p == 1) { float d = B.a + C.a * 0.0 - abs(h - B.a); c = mix(a, b, cov(C.a - abs(h - B.a), fh)); }
  else if (p == 2) {
    // stripes along the leading edge's sweep in the rear part (C the last one's colour)
    float q = u + (h - 0.5) * D.a;
    for (int i = 0; i < 4; i++) {
      float s0 = B.a + float(i) * C.a, w = C.a * 0.55;
      float k = cov(min(q - s0, s0 + w - q), fu);
      c = mix(c, i == 3 && C.r > -0.5 ? C.rgb : b, k);
    }
  } else if (p == 3) {
    // a sweeping split: below the curve B, a thin C line along it
    float x = u - 0.5, hb = B.a + C.a * x + D.a * x * x * 2.0, d = hb - h;
    c = mix(a, b, cov(d, fh));
    if (C.r > -0.5) c = mix(c, C.rgb, cov(0.035 - abs(d), fh));
  } else if (p == 4) {
    // a flag: a band at the leading edge (D), three bands across (A, B, C)
    c = h > 0.66 ? a : h > 0.33 ? b : C.rgb;
    c = mix(c, D.rgb, cov(B.a - u, fu));
  } else if (p == 5) {
    // a cap: above p1 B (with a C line under it)
    c = mix(a, b, cov(h - B.a, fh));
    if (C.r > -0.5) c = mix(c, C.rgb, cov(0.04 - abs(h - B.a + 0.06), fh));
  } else if (p == 6) {
    // a band rising to the trailing edge, bordered (B with C)
    float q = h - B.a - C.a * u;
    if (C.r > -0.5) c = mix(c, C.rgb, cov(D.a * 1.9 - abs(q), fh));
    c = mix(c, b, cov(D.a - abs(q), fh));
  } else if (p == 7) {
    // stripes across the whole fin (B on A), n of them
    float s = fract(h * B.a * 0.5);
    c = mix(a, b, cov(min(s, 0.5 - s) * 2.0 - 0.0, fh * B.a) * step(0.0001, s) );
    c = mix(a, b, step(0.5, fract(h * B.a * 0.5 + 0.25)));
  } else if (p == 8) {
    // a tricolour band low on the fin (B, C, D side by side)
    float k = cov(B.a - h + 0.02, fh) * cov(h - 0.02, fh);
    vec3 t3 = u < 0.33 ? b : u < 0.66 ? C.rgb : D.rgb;
    c = mix(a, t3, k * cov(0.85 - u, fu));
  }
  return c;
}
// the fuselage: xm metres back from the nose, phi the angle from the top, surf 1 the 747's upper deck, 2 a small
// aircraft's (no windows painted)
vec3 bodyPaint(int lv, int mr, float xm, float phi, float surf, vec3 icol, out float glass) {
  glass = 0.0;
  vec4 G = T(mr, 0);
  float L = G.x, xn = xm / max(L, 1.0), hgt = surf > 0.5 && surf < 1.5 ? 1.0 : cos(phi), ap = abs(phi);
  float fx = fwidth(xm) + 1e-4, fp = fwidth(phi) + 1e-4, fh = fwidth(hgt) + 1e-4;
  vec4 T0 = T(lv, 0), T1 = T(lv, 1), T2 = T(lv, 2), T3 = T(lv, 3), T4 = T(lv, 4), T15 = T(lv, 15);
  vec3 c = T0.rgb;
  // the belly, its line rising toward the nose
  c = mix(c, T1.rgb, cov(T0.a + T1.a * (0.5 - xn) - hgt, fh));
  // stripes over the whole fuselage (Condor)
  if (T15.z > 0.5) c = mix(c, T2.rgb, step(0.5, fract(hgt * T15.z * 0.5 + 0.25)));
  // cheatlines
  if (T2.a > -5.0 && T15.z < 0.5) { float y = T2.a + T4.w * (xn - T4.z); c = mix(c, T2.rgb, cov(T4.x - abs(hgt - y), fh) * cov(xn - T4.z, fx / L)); }
  if (T3.a > -5.0) { float y = T3.a; c = mix(c, T3.rgb, cov(T4.y - abs(hgt - y), fh) * cov(xn - T(lv, 14).a * 0.0 - 0.0, fx / L) * cov(xn - T(lv, 14).w, fx / L)); }
  // the tail's colour wrapping onto the rear fuselage, along a slanted line, with an edge in another colour
  vec4 T12 = T(lv, 12), T13 = T(lv, 13);
  if (T12.a > 0.0) {
    float d = xn - (T12.a + T15.x * (1.0 - hgt));
    if (T13.r > -0.5 && T13.a > 0.0) c = mix(c, T13.rgb, cov(d + T13.a, fx / L));
    c = mix(c, T12.r < -0.5 ? icol : T12.rgb, cov(d, fx / L));
  }
  // the nose in a colour, back along a slanted line
  vec4 T11 = T(lv, 11);
  if (T11.a > 0.0) c = mix(c, T11.rgb, cov(T11.a - T15.y * (1.0 - hgt) - xm, fx));
  // a belly accent: red, white, red along the lower rear fuselage
  vec4 T14 = T(lv, 14);
  if (T14.a > 0.5 && T14.a < 1.5) {
    float k = cov(xn - 0.52, fx / L) * cov(0.86 - xn, fx / L), b = (hgt + 0.78) / 0.3;
    vec3 s = b < 0.33 ? T14.rgb : b < 0.66 ? vec3(1.0) : T14.rgb;
    c = mix(c, s, k * cov(b, fh / 0.3) * cov(1.0 - b, fh / 0.3));
  }
  if (surf > 1.5) return c;
  // the cabin's windows and doors (a row of dark panes, a band far out; none on a freighter), in a colour that reads
  // on the paint: dark glass on light paint, light on dark
  vec3 body = c;
  vec3 dark = vec3(0.06, 0.08, 0.11), light = vec3(0.62, 0.68, 0.76), gl = lum(body) < 0.33 ? light : dark;
  vec4 W1 = T(mr, 1), W2 = T(mr, 2), W3 = T(mr, 3), D1 = T(mr, 4), D2 = T(mr, 5), D3 = T(mr, 6), UD = T(mr, 7), EX = T(mr, 8);
  bool cargo = T15.w > 0.5;
  float pitch = W3.x, ww = W3.y;
  // the doors: their outlines, and the windows kept clear of them
  float doorK = 0.0, gap = 1.0;
  float dw = D3.x * 0.5, dph = D3.z, dpc = D3.y;
  for (int i = 0; i < 8; i++) {
    float dx = i < 4 ? D1[i] : D2[i - 4];
    if (dx <= 0.0 || surf > 0.5) continue;
    if (cargo && i > 0) continue;
    float ex = abs(xm - dx), ey = abs(ap - dpc);
    float inside = max(ex - dw, ey * G.w - dph * G.w);
    doorK = max(doorK, cov(0.035 - abs(inside + 0.02), max(fx, fp * G.w)));
    gap = min(gap, cov(ex - dw - 0.35, fx));
  }
  for (int i = 0; i < 3; i++) {
    float dx = UD[i];
    if (dx <= 0.0 || cargo) continue;
    float ex = abs(xm - dx), ey = abs(ap - UD.w);
    float inside = max(ex - dw, ey * G.w - dph * G.w * 0.95);
    doorK = max(doorK, cov(0.035 - abs(inside + 0.02), max(fx, fp * G.w)));
  }
  // the over-wing exits: smaller outlines in the row
  for (int i = 0; i < 2; i++) {
    float dx = EX[i];
    if (dx <= 0.0 || surf > 0.5 || cargo) continue;
    float ex = abs(xm - dx), ey = abs(ap - W1.z);
    float inside = max(ex - 0.26, ey * G.w - 0.5);
    doorK = max(doorK, cov(0.03 - abs(inside + 0.015), max(fx, fp * G.w)));
  }
  // (far out the thin outlines would twinkle: they fade out from 12 cm a pixel)
  float det = 1.0 - smoothstep(0.12, 0.35, fx);
  c = mix(c, mix(body, gl, 0.55), doorK * 0.9 * det);
  // the rows: the main deck's (on the fuselage), the A380's upper deck (on the fuselage) or the 747's (on its hump)
  if (!cargo) for (int r = 0; r < 2; r++) {
    vec4 Wr = r == 0 ? W1 : W2;
    bool onIt = r == 0 ? surf < 0.5 : (W3.z > 0.5 ? surf > 0.5 : surf < 0.5);
    if (!onIt || Wr.y <= Wr.x) continue;
    float rowK = cov(xm - Wr.x, fx) * cov(Wr.y - xm, fx) * (r == 0 ? gap : 1.0);
    float hpx = (Wr.w * 2.0) / fp;     // (the row's height in pixels)
    float vy = (ap - Wr.z) / Wr.w;     // (-1..1 across the row)
    float ppx = pitch / fx;            // (the windows' spacing in pixels)
    // the panes: rounded, ww of the spacing wide
    float q = fract((xm - Wr.x) / pitch + 0.5) - 0.5;
    float Rw = r == 1 && W3.z > 0.5 ? W3.w : G.w;
    float hw = ww * 0.5, rx = abs(q) * pitch / (Rw * Wr.w), ry = abs(vy), rr = hw * pitch / (Rw * Wr.w);
    vec2 e = vec2(max(rx - rr + 0.45, 0.0), max(ry - 0.55, 0.0));
    float sdf = (length(e) - 0.45) * Rw * Wr.w;   // (metres, negative inside)
    float pane = cov(-sdf, max(fx, fp * Rw)) * rowK;
    // far out the panes become one band, as dark as they are on average, and fade when it is thinner than a pixel
    float band = cov(1.0 - abs(vy), fp / Wr.w) * rowK * ww * 0.9;
    float k = mix(band, pane, smoothstep(2.5, 6.0, ppx)) * smoothstep(0.35, 1.2, hpx);
    c = mix(c, gl, k);
    glass = max(glass, k);
  }
  // the cockpit's windows: the windscreen (two panes over the nose, a post between them), one or two side windows
  // behind it, thin frames between them (A350: in a dark mask). On the 747 on its upper deck
  vec4 C0 = T(mr, 9), C1 = T(mr, 10), C2 = T(mr, 11), C3 = T(mr, 12);
  bool deckNose = C3.w > 0.5;
  if ((deckNose && surf > 0.5 && surf < 1.5) || (!deckNose && surf < 0.5)) {
    float hc = cos(phi), R = deckNose ? W3.w : G.w, fw = max(fx, fp * R) * 1.2;
    float hb = C1.x + C1.y * (xm - C0.y), ht = C1.z + C1.w * (xm - C0.y);
    float dB = (hc - hb) * R, post = C2.y * 0.5;
    // (signed distances in metres, positive inside)
    float front = min(min(xm - C0.x, C0.y - xm - post), min(dB, (C3.x - hc) * R));
    front = min(front, min((ap - C2.z) * R, (C2.x - ap) * R));
    float side1 = min(min(xm - C0.y - post, C0.z - xm - post), min(dB, (ht - hc) * R));
    float drop = C2.w * clamp((xm - C0.z) / max(C0.w - C0.z, 0.01), 0.0, 1.0);
    float side2 = min(min(xm - C0.z - post, C0.w - xm), min(dB, (ht - drop - hc) * R));
    if (C0.w <= C0.z + 0.01) side2 = -1.0;
    float inside = max(front, max(side1, side2));
    float cp = cov(inside, fw) * (1.0 - smoothstep(0.5, 1.2, fx));
    if (C3.z > 0.5) { float region = min(min(xm - C0.x + 0.25, C0.w - xm + 0.3), min(dB + 0.22, (C3.x + 0.05 - hc) * R)); c = mix(c, vec3(0.05, 0.06, 0.08), cov(region, fw)); }
    vec3 cg = lum(body) < 0.33 ? light : vec3(0.05, 0.07, 0.1);
    c = mix(c, cg, cp);
    glass = max(glass, cp);
  }
  return c;
}
vec3 paint(int m, vec4 z, int lv, vec3 icol, vec3 N, out float gloss) {
  int mr = int(z.w + 0.5);
  gloss = 0.35;
  vec3 c = vec3(0.93, 0.93, 0.92);
  float glass = 0.0;
  // (a military type with no livery known: grey all over)
  bool mil = lv == 0 && T(mr, 13).z > 0.5;
  if (m == 0) { c = bodyPaint(lv, mr, z.x, z.y, z.z, icol, glass); if (mil) c = mix(vec3(0.5, 0.54, 0.57), c, glass); }
  else if (m == 1 && mil) c = vec3(0.47, 0.51, 0.54);
  else if (m == 1) c = z.z > 8.5 ? (T(lv, 5).r < -0.5 ? icol : T(lv, 5).rgb) : tailPaint(lv, z.x, z.y, icol);
  else if (m == 2) { c = vec3(0.06, 0.08, 0.11); glass = 1.0; }
  else if (m == 3) {
    // the nacelle: the livery's colour, a polished lip unless painted, chevrons at the nozzle
    vec4 E = T(lv, 9);
    c = mil ? vec3(0.47, 0.51, 0.54) : E.rgb;
    if (z.z < -0.5) c = vec3(0.2, 0.22, 0.25);
    else if (E.a < 0.5 || z.x < 0.04) c = mix(c, vec3(0.78, 0.8, 0.83), cov(0.045 - z.x, fwidth(z.x)));
  }
  else if (m == 4) c = mil ? vec3(0.5, 0.54, 0.57) : vec3(0.8, 0.82, 0.85);
  else if (m == 6) c = vec3(0.16, 0.18, 0.2);
  else if (m == 8) c = vec3(0.24, 0.26, 0.29);
  else if (m == 12 && mil) c = vec3(0.47, 0.51, 0.54);
  else if (m == 12) { vec4 Wl = T(lv, 10); c = Wl.r < -0.5 ? (T(lv, 5).r < -0.5 ? icol : T(lv, 5).rgb) : Wl.rgb; }
  else if (m == 11) {
    // the core and plug: dark metal; chevrons, a saw edge at the fan nozzle
    c = vec3(0.56, 0.58, 0.61);
    if (z.z > 0.5) { float s = fract(z.y * 0.0); }
  }
  gloss = glass > 0.5 ? 1.0 : m == 0 || m == 1 || m == 3 || m == 12 ? 0.4 : 0.15;
  vec3 L = normalize(vec3(0.45, 0.62, 0.68));
  float d = max(dot(N, L), 0.0), sky = 0.5 + 0.5 * N.z;
  vec3 lit = c * (0.5 + 0.42 * d + 0.12 * sky);
  // the sky in the glass, and a little shine on the paint
  if (glass > 0.0) lit = mix(lit, lit + vec3(0.16, 0.2, 0.26) * sky, glass * 0.8);
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  lit += vec3(1.0) * pow(max(dot(N, H), 0.0), 28.0) * 0.18 * gloss;
  return lit;
}
`;

/* ---------- the cockpit frames for the fly-along view, per family: an SVG (viewBox 0 0 1600 900, the view from the
   captain's seat ahead) with the window frames, the glareshield, the panel with its screens or dials, the sidestick or
   yoke, the throttles and the overhead panel's edge, and the spots where live values go (pfd, nd: rectangles in the
   viewBox's units). Drawn here from the layout of each family; no photo or simulator art is traced, no logo drawn ---------- */
export function cockpit(family) {
  const F = COCKPITS[family] || COCKPITS.a320;
  return F();
}
const INK = "#14181D", FRAME = "#2A3038", PANEL = "#3A4149", PANEL2 = "#323840", SCREEN = "#05070A", EDGE = "#4C545E";
const rect = (x, y, w, h, f, r = 6, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"${extra}/>`;
const poly = (pts, f, extra = "") => `<path d="M${pts.map((p) => p.join(" ")).join(" L")} Z" fill="${f}"${extra}/>`;
// the screens of a glass panel: [x, y, w, h] each, the first two the PFD and ND (captain's side)
function panel({ top = 610, screens, sidestick = false, yoke = false, throttles = 2, overhead = true, glare = [190, 1410], dials = 0, sky = true, posts }) {
  const parts = [];
  // the windows: the frame drawn over the view, posts between the panes
  if (overhead) parts.push(poly([[0, 0], [1600, 0], [1600, 70], [1240, 110], [360, 110], [0, 70]], FRAME));
  for (const p of posts) parts.push(poly(p, FRAME));
  // the glareshield over the panel, the panel below it
  parts.push(poly([[0, top - 40], [glare[0], top - 70], [glare[1], top - 70], [1600, top - 40], [1600, top + 10], [0, top + 10]], INK));
  parts.push(poly([[0, top], [1600, top], [1600, 900], [0, 900]], PANEL));
  parts.push(rect(glare[0] + 40, top - 58, glare[1] - glare[0] - 80, 26, "#20252B", 4));
  for (const [x, y, w, h] of screens) parts.push(rect(x - 6, y - 6, w + 12, h + 12, EDGE, 8), rect(x, y, w, h, SCREEN, 4));
  for (let i = 0; i < dials; i++) { const x = 330 + i * 120, y = top + 90; parts.push(`<circle cx="${x}" cy="${y}" r="46" fill="${EDGE}"/><circle cx="${x}" cy="${y}" r="40" fill="${SCREEN}"/>`); }
  // the pedestal with the throttles in the middle
  parts.push(poly([[700, 900], [730, top + 150], [870, top + 150], [900, 900]], PANEL2));
  for (let i = 0; i < throttles; i++) { const x = 760 + (i * 80) / Math.max(1, throttles - 1) - (throttles === 1 ? -40 : 0); parts.push(rect(x - 8, top + 170, 16, 70, "#1B1F24", 3), rect(x - 16, top + 160, 32, 18, "#C9CDD2", 4)); }
  if (sidestick) parts.push(rect(40, 790, 60, 110, PANEL2, 14), `<path d="M62 800 q10 -60 4 -90 h24 q-6 30 4 90 Z" fill="#1B1F24"/>`);
  if (yoke) parts.push(`<path d="M300 900 L320 ${top + 200} L420 ${top + 200} L440 900 Z" fill="${PANEL2}"/>`, `<path d="M250 ${top + 150} h240 v40 h-30 v-20 h-180 v20 h-30 Z" fill="#1B1F24"/>`);
  return parts.join("");
}
const vb = (inner, spots) => ({ svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${inner}</svg>`, spots });
const COCKPITS = {
  // A320: six panes, the windscreen two wide flat panes over a straight glareshield; six screens in a row (two
  // a side, two in the middle), sidesticks at the sides, the thrust levers on the pedestal
  a320: () => {
    const scr = [[150, 640, 190, 190], [360, 640, 190, 190], [640, 640, 150, 150], [810, 640, 150, 150], [1050, 640, 190, 190], [1260, 640, 190, 190]];
    return vb(panel({ screens: scr, sidestick: true, posts: [[[770, 110], [830, 110], [826, 540], [774, 540]], [[0, 70], [140, 100], [160, 540], [0, 560]], [[1600, 70], [1460, 100], [1440, 540], [1600, 560]]] }),
      { pfd: scr[0], nd: scr[1], ecam: scr[2], view: [140, 110, 1320, 430] });
  },
  // 737: the windscreen split by a narrow post, six panes, the upper screens five a row (NG and MAX), yokes, the
  // throttles in the pedestal's top
  b737: () => {
    const scr = [[150, 640, 170, 170], [335, 640, 170, 170], [700, 640, 200, 160], [1095, 640, 170, 170], [1280, 640, 170, 170]];
    return vb(panel({ screens: scr, yoke: true, posts: [[[780, 110], [820, 110], [818, 530], [782, 530]], [[0, 70], [170, 100], [190, 545], [0, 560]], [[1600, 70], [1430, 100], [1410, 545], [1600, 560]]] }),
      { pfd: scr[0], nd: scr[1], eicas: scr[2], view: [170, 110, 1260, 430] });
  },
  // 777 and 787: the 787 two large panes, the 777 six; screens: 777 six, 787 five large ones
  b777: () => {
    const scr = [[140, 640, 190, 190], [345, 640, 190, 190], [700, 640, 200, 190], [1065, 640, 190, 190], [1270, 640, 190, 190]];
    return vb(panel({ screens: scr, yoke: true, throttles: 2, posts: [[[778, 110], [822, 110], [820, 535], [780, 535]], [[0, 70], [150, 100], [175, 545], [0, 560]], [[1600, 70], [1450, 100], [1425, 545], [1600, 560]]] }),
      { pfd: scr[0], nd: scr[1], eicas: scr[2], view: [150, 110, 1300, 430] });
  },
  b787: () => {
    const scr = [[130, 630, 250, 200], [400, 630, 250, 200], [675, 630, 250, 200], [950, 630, 250, 200], [1220, 630, 250, 200]];
    return vb(panel({ screens: scr, yoke: true, posts: [[[785, 110], [815, 110], [813, 540], [787, 540]], [[0, 70], [110, 100], [130, 550], [0, 565]], [[1600, 70], [1490, 100], [1470, 550], [1600, 565]]] }),
      { pfd: scr[0], nd: scr[1], eicas: scr[2], view: [110, 110, 1380, 440] });
  },
  // A330 and A350: as the A320 (A330), the A350 six large screens in a row
  a330: () => {
    const scr = [[150, 640, 200, 200], [370, 640, 200, 200], [640, 640, 150, 150], [810, 640, 150, 150], [1030, 640, 200, 200], [1250, 640, 200, 200]];
    return vb(panel({ screens: scr, sidestick: true, throttles: 2, posts: [[[772, 110], [828, 110], [824, 540], [776, 540]], [[0, 70], [140, 100], [160, 540], [0, 560]], [[1600, 70], [1460, 100], [1440, 540], [1600, 560]]] }),
      { pfd: scr[0], nd: scr[1], ecam: scr[2], view: [140, 110, 1320, 430] });
  },
  a350: () => {
    const scr = [[120, 625, 210, 230], [345, 625, 210, 230], [580, 625, 210, 230], [810, 625, 210, 230], [1045, 625, 210, 230], [1270, 625, 210, 230]];
    return vb(panel({ screens: scr, sidestick: true, posts: [[[775, 110], [825, 110], [822, 535], [778, 535]], [[0, 70], [130, 100], [150, 540], [0, 560]], [[1600, 70], [1470, 100], [1450, 540], [1600, 560]]] }),
      { pfd: scr[0], nd: scr[1], ecam: scr[2], view: [130, 110, 1340, 430] });
  },
  // E-jets and the A220: five screens (the A220 five large), yokes (E-jet) or sidesticks (A220)
  embraer: () => {
    const scr = [[150, 640, 200, 220], [380, 640, 200, 220], [700, 640, 200, 220], [1020, 640, 200, 220], [1250, 640, 200, 220]];
    return vb(panel({ screens: scr, yoke: true, posts: [[[778, 115], [822, 115], [818, 540], [782, 540]], [[0, 75], [160, 105], [185, 545], [0, 560]], [[1600, 75], [1440, 105], [1415, 545], [1600, 560]]] }),
      { pfd: scr[0], nd: scr[1], eicas: scr[2], view: [160, 115, 1280, 425] });
  },
  // CRJ: six screens a row, a lower glareshield, yokes, the two thrust levers
  crj: () => {
    const scr = [[150, 660, 170, 170], [335, 660, 170, 170], [620, 660, 170, 170], [810, 660, 170, 170], [1095, 660, 170, 170], [1280, 660, 170, 170]];
    return vb(panel({ top: 630, screens: scr, yoke: true, posts: [[[780, 120], [820, 120], [818, 560], [782, 560]], [[0, 80], [170, 110], [200, 565], [0, 580]], [[1600, 80], [1430, 110], [1400, 565], [1600, 580]]] }),
      { pfd: scr[0], nd: scr[1], eicas: scr[2], view: [170, 120, 1260, 445] });
  },
  // Dash 8 and ATR: a high panel under three panes a side, five screens (Q400) or four with the dials beside
  // (ATR 72-600: six screens), the power and condition levers in the middle
  dash8: () => {
    const scr = [[140, 650, 190, 190], [350, 650, 190, 190], [705, 650, 190, 190], [1060, 650, 190, 190], [1270, 650, 190, 190]];
    return vb(panel({ top: 620, screens: scr, yoke: true, throttles: 4, posts: [[[780, 120], [820, 120], [818, 555], [782, 555]], [[0, 80], [180, 110], [215, 560], [0, 575]], [[1600, 80], [1420, 110], [1385, 560], [1600, 575]]] }),
      { pfd: scr[0], nd: scr[1], ed: scr[2], view: [180, 120, 1240, 440] });
  },
  atr: () => {
    const scr = [[150, 650, 180, 180], [345, 650, 180, 180], [620, 650, 170, 170], [810, 650, 170, 170], [1075, 650, 180, 180], [1270, 650, 180, 180]];
    return vb(panel({ top: 620, screens: scr, yoke: true, throttles: 4, posts: [[[780, 120], [820, 120], [818, 555], [782, 555]], [[0, 80], [185, 110], [220, 560], [0, 575]], [[1600, 80], [1415, 110], [1380, 560], [1600, 575]]] }),
      { pfd: scr[0], nd: scr[1], ed: scr[2], view: [185, 120, 1230, 440] });
  },
  // a Cessna single: a high wing's root over the side windows, the six round instruments (or two screens), a yoke,
  // the throttle knob
  cessna: () => {
    const inner = panel({ top: 600, screens: [[230, 640, 260, 190], [520, 640, 260, 190]], yoke: true, throttles: 1, overhead: false, glare: [120, 1480],
      posts: [[[760, 0], [840, 0], [830, 560], [770, 560]], [[0, 0], [300, 0], [130, 560], [0, 570]], [[1600, 0], [1300, 0], [1470, 560], [1600, 570]], [[0, 0], [1600, 0], [1600, 40], [0, 40]]] });
    return vb(inner, { pfd: [230, 640, 260, 190], nd: [520, 640, 260, 190], view: [130, 40, 1340, 520] });
  },
};
export const COCKPIT_FAMILIES = Object.keys(COCKPITS);
