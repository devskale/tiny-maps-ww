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
  rb211: { d: 2.3, l: 4.4, core: 0 }, cf6: { d: 2.6, l: 4.6, core: 1.4 }, cf6_50: { d: 2.75, l: 4.9, core: 1.6 },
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
   engines along the half span, eg the nacelles' lowest point over the ground as the makers' airport planning documents
   print it (inboard, outboard; standing at a usual weight: the middle of Boeing's minimum and maximum, of Airbus's MRW
   and light figures; null: placed by the rule or the measured ez), tip the wing tip (fence, sharklet, blended, at (737 MAX split), raked, curved (A350),
   canted, none), tail conv / T / cross (ATR: the tailplane high on the fin), tilt the bogies' tilt in flight and as stowed (degrees, front wheels up
   positive; as described for each type: the 777 13 up and 5 down to stow, the 787 up to land and down to stow, the 767 down,
   the 757 and 747 up, the A330's and A340's up and level to stow, the A340's centre gear, A350 and A380 down), main the main gear from the nose (share
   of L), wheels per main leg, body gear legs; nose the nose's form; cockpit the cockpit windows and frame family;
   pitch, winZ, winH, winW the cabin windows (spacing, the middle's height on the fuselage as a share of its half
   height, height, width), doors the cabin doors (from the nose, share of L), door width and height ---------- */
const FAM = {
  // (the A320 family as drawn in Airbus's "A320 Aircraft Characteristics, Airport and Maintenance Planning" (2-2-0):
  // ngx the nose gear from the nose, exm the engines' inlets ahead of the main gear, ltm the tail cone's length and
  // tailZ its end (height share, half height, half width), finE the fin from the fuselage's end (root leading edge,
  // root chord, tip leading edge, tip chord, top over the centre line), tpE the tailplane's root from the end and its
  // height share, tipZ the nose tip's height share, doorZ the doors' middle)
  a320: { nose: "a320", cpw: "airbus", cockpit: "a320", D: 3.95, Dh: 4.14, hb: 1.85, H: 11.76, sw: 25, A: 122.6, taper: 0.24, dih: 5.1, ey: [0.34], tip: "fence", eng: "wing", eg: [0.62], engT: "cfm56_5", tail: "conv", finSw: 37, tpS: 12.45, main: 0.4714, wheels: 2, pitch: 0.533, winZ: 0.32, winH: 0.33, winW: 0.23, doorW: 0.81, doorH: 1.85, doors: [0.135, 0.788], exits: [0.386, 0.41], lt: 0.27, ln: 1.45,
    ngx: 5.07, exm: 6.05, ltm: 14.0, tailZ: [0.66, 0.37, 0.3], finE: [8.57, 6.6, 2.52, 1.75, 7.92], tpE: [5.5, 0.45], tipZ: -0.36, doorZ: 0.25 },
  // (the 737 as drawn in Boeing's D6-58325-7 (2.2.6, the -800): the fuselage ends 1.45 m short of the overall length,
  // its tail cone 12.2 m long and upswept to a high end)
  b737: { nose: "b737", cockpit: "b737", D: 3.76, Dh: 3.88, hb: 1.4, H: 12.55, sw: 25, A: 124.6, taper: 0.24, dih: 6, ey: [0.28], tip: "blended", eng: "wing", eg: [0.56], engT: "cfm56_7", tail: "conv", dorsal: 0.32, finSw: 35, tpS: 14.35, main: 0.4989, wheels: 2, pitch: 0.508, winZ: 0.24, winH: 0.36, winW: 0.25, doorW: 0.86, doorH: 1.83, doors: [0.13, 0.807], exits: [0.425, 0.452], lt: 0.28, ln: 1.55,
    ngx: 4.09, exm: 6.33, fusOver: 1.45, ltm: 12.2, tailZ: [0.62, 0.68, 0.3], finE: [6.17, 5.05, 1.02, 1.56, 9.61], tpE: [3.6, 0.68], tipZ: -0.24 },
  // (the A220's proportions as drawn in the A220 ACP issue 014-01: gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  a220: { nose: "a220", cockpit: "ejet", D: 3.51, Dh: 3.72, hb: 1.67, H: 11.5, sw: 25, A: 112.3, taper: 0.26, dih: 6.0, ey: [0.311], tip: "blended", wl: 1.6, eng: "wing", eg: [0.62], engT: {d: 2.47, l: 3.46, core: 0.0}, tail: "conv", finSw: 40, tpS: 12.264, main: 0.49, wheels: 2, pitch: 0.53, winZ: 0.18, winH: 0.4, winW: 0.3, doorW: 0.86, doorH: 1.83, doors: [0.12, 0.85], exits: [0.45], lt: 0.28, ln: 1.712, fusOver: 0.22, ltm: 11.74, tailZ: [0.508, 0.435, 0.2], ngx: 3.402, wd: 1.067, nwd: 0.686, ez: [-1.83], exm: 6.467, finE: [7.52, 5.76, 2.46, 1.81, 7.79], tpE: [5.59, 0.457], tpDih: 7.1 },
  // (the E-Jets' proportions as drawn in Embraer's E190 APM-1901: gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  ejet: { nose: "ejet", cockpit: "ejet", D: 3.01, Dh: 3.35, hb: 1.72, H: 10.55, sw: 23, A: 92.5, taper: 0.28, dih: 4.1, ey: [0.3134], tip: "blended", wl: 1.4, eng: "wing", engT: {d: 1.85, l: 2.71, core: 1.133}, tail: "conv", finSw: 40, tpS: 12.08, main: 0.48, wheels: 2, pitch: 0.53, winZ: 0.18, winH: 0.33, winW: 0.24, doorW: 0.85, doorH: 1.89, doors: [0.12, 0.85], exits: [0.44], lt: 0.27, ln: 1.827, ltm: 11.77, tailZ: [0.552, 0.195, 0.19], ngx: 4.13, wd: 1.07, nwd: 0.65, ez: [-1.79], exm: 5.88, finE: [6.42, 4.63, 1.97, 1.46, 6.78], tpE: [4.59, 0.49], tpDih: 7.0, doorZ: 0.29 },
  // (the CRJ's proportions as drawn in the CRJ900 APM CSP C-020: gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  crj: { nose: "crj", cockpit: "crj", D: 2.69, Dh: 2.69, hb: 1.46, H: 7.5, sw: 26, A: 71, taper: 0.3, dih: 1.2, tip: "blended", wl: 1.1, eng: "rear", engT: {d: 1.55, l: 2.26, core: 1.098}, tail: "T", finSw: 45, tpS: 8.54, main: 0.5, wheels: 2, pitch: 0.5, winZ: 0.05, winH: 0.27, winW: 0.2, doorW: 0.91, doorH: 1.78, doors: [0.12], exits: [0.42], lt: 0.32, ln: 1.487, fusOver: 2.74, ltm: 7.13, tailZ: [0.286, 0.195, 0.2], ngx: 2.15, wd: 0.91, nwd: 0.52, ez: [0.72], ery: 2.29, finE: [3.91, 3.29, 1.74, 2.65, 4.3], tpE: [1.27, 2.818], tpDih: -5.2, doorZ: 0.149 },
  erj: { nose: "regional", cockpit: "crj", D: 2.28, Dh: 2.28, hb: 0.95, H: 6.76, sw: 22, A: 51.2, taper: 0.3, dih: 4, tip: "blended", wl: 0.8, eng: "rear", engT: "ae3007", tail: "T", finSw: 42, tpS: 7.6, main: 0.5, wheels: 2, pitch: 0.55, winZ: 0.12, winH: 0.27, winW: 0.2, doorW: 0.72, doorH: 1.7, doors: [0.11], exits: [0.43], lt: 0.33, ln: 1.9 },
  md80: { nose: "boeing", cockpit: "b737", D: 3.34, Dh: 3.6, hb: 1.0, H: 9.05, sw: 24.5, A: 112.3, taper: 0.25, dih: 3, tip: "none", eng: "rear", engT: "jt8d", tail: "T", finSw: 45, tpS: 12.2, main: 0.56, wheels: 2, pitch: 0.508, winZ: 0.2, winH: 0.33, winW: 0.24, doorW: 0.86, doorH: 1.83, doors: [0.11], exits: [0.45], lt: 0.27, ln: 1.6 },
  // (the 757's proportions as drawn in Boeing's 757 airport planning document: gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  b757: { tilt: [10, 10], nose: "b757", cockpit: "b757", D: 3.76, Dh: 4.1, hb: 2.34, H: 13.56, sw: 25, A: 185.25, taper: 0.22, dih: 5.2, ey: [0.3406], tip: "blended", wl: 2.2, eng: "wing", engT: {d: 2.69, l: 4.26, core: 0.0}, tail: "conv", finSw: 38, tpS: 15.21, main: 0.5, wheels: 4, pitch: 0.508, winZ: 0.24, winH: 0.36, winW: 0.25, doorW: 0.84, doorH: 1.83, doors: [0.1, 0.28, 0.58, 0.86], exits: [], lt: 0.25, ln: 2.128, fusOver: 0.35, ltm: 13.47, tailZ: [0.401, 0.225, 0.26], ngx: 5.89, wd: 1.016, nwd: 0.787, ez: [-2.33], exm: 7.57, finE: [9.19, 6.63, 2.12, 2.45, 9.36], tpE: [6.67, 0.289], tpDih: 7.9, doorZ: 0.232 },
  // (the 767's proportions as drawn in Boeing's 767 ACAP: nose gear, engines, tail cone, fin and tailplane; the -300ER's stations in its own entry)
  b767: { tilt: [-8, -8], nose: "b767", cockpit: "b767", D: 5.03, Dh: 5.41, hb: 1.93, H: 15.85, sw: 31.5, A: 283.3, taper: 0.22, dih: 5.3, ey: [0.333], tip: "blended", wl: 3.4, eng: "wing", engT: {d: 2.79, l: 3.37, core: 1.823}, tail: "conv", finSw: 40, tpS: 18.62, main: 0.5, wheels: 4, pitch: 0.508, winZ: 0.22, winH: 0.36, winW: 0.25, doorW: 1.07, doorH: 1.88, doors: [0.1, 0.42, 0.86], exits: [0.47], lt: 0.25, ln: 1.392, fusOver: 1.29, ltm: 14.15, tailZ: [0.299, 0.49, 0.22], ngx: 4.55, wd: 1.168, nwd: 0.94, ez: [-2.33], exm: 8.77, finE: [9.54, 7.14, 1.22, 2.5, 11.35], tpE: [6.98, 0.251], tpDih: 9.0, doorZ: 0.222 },
  // (the A330's proportions as drawn in Airbus AC A330 rev 35: nose gear, engines ahead of the main gear, the tail cone, fin and tailplane from the fuselage's end; the -300's stations in its own entry)
  a330: { tilt: [10, 0], nose: "a330", cpw: "a330", cockpit: "a330", D: 5.64, Dh: 5.64, hb: 2.4, H: 16.79, sw: 30, A: 361.6, taper: 0.22, dih: 4.9, ey: [0.3108], tip: "canted", wl: 2.7, eng: "wing", eg: [0.79], engT: {d: 3.1, l: 7.07, core: 0.025}, tail: "conv", finSw: 40, tpS: 19.4, main: 0.5, wheels: 4, pitch: 0.533, winZ: 0.2, winH: 0.33, winW: 0.23, doorW: 1.07, doorH: 1.93, doors: [0.11, 0.3, 0.62, 0.86], exits: [], lt: 0.24, ln: 1.592, fusOver: 0.78, ltm: 19.39, tailZ: [0.768, 0.285, 0.42], ngx: 6.67, wd: 1.4, nwd: 1.05, ez: [-2.76], exm: 10.77, finE: [10.46, 7.79, 2.32, 3.1, 11.12], tpE: [6.64, 0.585], tpDih: 6.1 },
  a340: { tilt: [10, 0], tiltB: [-6, 0], nose: "a330", cpw: "a330", cockpit: "a330", D: 5.64, Dh: 5.64, hb: 2.35, H: 16.85, sw: 30, A: 361.6, taper: 0.22, dih: 5.5, ey: [0.36, 0.64], tip: "canted", wl: 2.7, eng: "wing", eg: [1.34, 2.47], engT: "cfm56_5c", tail: "conv", finSw: 40, tpS: 19.4, main: 0.5, wheels: 4, body: [2], pitch: 0.533, winZ: 0.2, winH: 0.33, winW: 0.23, doorW: 1.07, doorH: 1.93, doors: [0.11, 0.3, 0.62, 0.86], exits: [], lt: 0.24, ln: 1.592 },
  // (the A350's proportions as drawn in Airbus AC A350 rev 17: gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  a350: { tilt: [-5, -5], nose: "a350", cockpit: "a350", D: 5.96, Dh: 6.09, hb: 2.53, H: 17.05, sw: 31.9, A: 442, taper: 0.2, dih: 5.1, ey: [0.3243], tip: "curved", wl: 3.2, eng: "wing", engT: {d: 3.96, l: 5.99, core: 0.814}, tail: "conv", finSw: 42, tpS: 18.79, main: 0.5, wheels: 4, pitch: 0.635, winZ: 0.22, winH: 0.42, winW: 0.3, doorW: 1.07, doorH: 1.93, doors: [0.1, 0.3, 0.64, 0.87], exits: [], lt: 0.25, ln: 1.513, fusOver: 1.35, ltm: 19.76, tailZ: [0.417, 0.3, 0.28], ngx: 4.63, wd: 1.4, nwd: 1.05, ez: [-2.77], exm: 11.32, finE: [10.78, 7.79, 1.69, 3.04, 11.53], tpE: [6.97, 0.378], tpDih: 6.4 },
  // (the 777's proportions as drawn in Boeing D6-58329-2 (777-300ER): gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  b777: { tilt: [13, -5], nose: "b777", cockpit: "b777", D: 6.2, Dh: 6.2, hb: 2.42, H: 18.5, sw: 31.6, A: 436.8, taper: 0.2, dih: 6.2, ey: [0.2966], tip: "raked", eng: "wing", engT: {d: 3.96, l: 5.15, core: 1.284}, tail: "conv", finSw: 42, tpS: 21.53, main: 0.49, wheels: 6, pitch: 0.635, winZ: 0.22, winH: 0.38, winW: 0.25, doorW: 1.07, doorH: 1.88, doors: [0.09, 0.27, 0.48, 0.66, 0.86], exits: [], lt: 0.24, ln: 1.613, fusOver: 0.78, ltm: 18.28, tailZ: [0.389, 0.585, 0.19], ngx: 5.89, wd: 1.321, nwd: 1.092, ez: [-2.79], exm: 11.35, finE: [11.84, 8.03, 2.15, 2.39, 12.84], tpE: [8.6, 0.31], tpDih: 7.7, doorZ: 0.135 },
  // (the 787's proportions as drawn in Boeing's 787 ACAP (787-9): gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  b787: { tilt: [12, -8], nose: "b787", cockpit: "b787", D: 5.77, Dh: 5.94, hb: 1.8, H: 17.0, sw: 32.2, A: 377, taper: 0.2, dih: 7.4, ey: [0.3297], tip: "raked", eng: "wing", engT: {d: 3.55, l: 5.58, core: 0.727}, tail: "conv", finSw: 42, tpS: 19.81, main: 0.5, wheels: 4, pitch: 0.61, winZ: 0.24, winH: 0.47, winW: 0.27, doorW: 1.05, doorH: 1.84, doors: [0.1, 0.3, 0.62, 0.87], exits: [], lt: 0.25, ln: 1.56, fusOver: 0.81, ltm: 16.7, tailZ: [0.258, 0.275, 0.37], ngx: 5.41, wd: 1.372, nwd: 1.016, ez: [-2.28], exm: 10.44, finE: [11.07, 7.27, 2.42, 2.34, 11.49], tpE: [7.52, 0.242], tpDih: 7.6, doorZ: 0.195 },
  // (the 747: its fuselage, wing, engines, tail and gear from Boeing's drawings, see G747; wg the wing: root leading edge
  // at the fuselage's side and its chord, the tip's leading edge and chord, the trailing edge's kink (span, x); ex, ez
  // the engines' inlets (x) and centre heights; fin: root leading edge, root chord, tip leading edge, tip chord, top;
  // tp the tailplane: root leading edge, root chord, tip leading edge, tip chord, root height, root's span; gx, gy the
  // nose, wing and body gear's stations and the wing and body gear's track halves; all metres from the nose)
  b747: { tilt: [12, 12], tiltB: [8, 8], nose: "b747", cockpit: "b747", prof: 1, D: 6.5, Dh: 7.22, hb: 1.95, H: 19.4, sw: 37.5, A: 524.9, taper: 0.26, dih: 7, ey: [0.3625, 0.652], tip: "canted", wl: 1.8, eng: "wing", engT: { d: 2.75, l: 4.6, core: 1.4 }, tail: "conv", finSw: 50, tpS: 22.17, main: 0.48, wheels: 4, body: [4, 4], pitch: 0.508, winZ: 0.03, winH: 0.36, winW: 0.25, doorW: 1.07, doorH: 1.93, doors: [0.134, 0.266, 0.433, 0.6, 0.78], exits: [], lt: 0.24, ln: 1.05,
    deck747: [20.5, 29.8], upWin: [9.6, 21.0], upDoors: [0.216], wg: [21.1, 15.0, 46.4, 3.9, 12.8, 38.9], ex: [23.0, 32.2], ez: [-3.13, -2.1], fin: [54.6, 12.0, 66.6, 4.05, 13.66], tp: [58.8, 10.0, 67.2, 2.6, 2.1, 1.8], gx: [7.75, 33.35, 36.42], gy: [5.5, 1.92] },
  // (the A380's proportions as drawn in Airbus AC A380 rev 21: gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  a380: { tilt: [-10, 0], tiltB: [-6, 90], nose: "a380", cockpit: "a380", D: 7.14, Dh: 8.41, hb: 2.44, H: 24.09, sw: 33.5, A: 845, taper: 0.2, dih: 4.5, ey: [0.3712, 0.6445], tip: "fence", wl: 1.6, eng: "wing", eg: [1.18, 2.08], engT: {d: 3.89, l: 6.31, core: 0.759}, tail: "conv", finSw: 42, tpS: 30.37, main: 0.52, wheels: 4, body: [6, 6], pitch: 0.64, winZ: -0.1, winH: 0.36, winW: 0.25, deck: 0.56, doorZ: -0.12, doorW: 1.07, doorH: 1.93, doors: [0.0869, 0.2269, 0.4493, 0.6152, 0.7374], upDoors: [0.2879, 0.5541, 0.6763], exits: [], lt: 0.24, ln: 1.96, fusOver: 2.33, ltm: 24.4, tailZ: [0.419, 0.705, 0.3], ngx: 4.97, wd: 1.4, nwd: 1.27, ez: [-3.46, -2.27], exm: 11.35, finE: [16.46, 12.06, 2.38, 4.7, 17.55], tpE: [11.39, 0.241], tpDih: 6.1 },
  md11: { tilt: [8, 0], nose: "md11", cockpit: "b767", D: 6.02, Dh: 6.02, hb: 2.3, H: 17.6, sw: 35, A: 338.9, taper: 0.22, dih: 6, ey: [0.32], tip: "canted", wl: 2.2, eng: "wing", engT: "cf6_50", tail: "conv", trijet: 1, finSw: 42, tpS: 18.0, main: 0.51, wheels: 4, body: [2], pitch: 0.508, winZ: 0.2, winH: 0.36, winW: 0.25, doorW: 1.07, doorH: 1.93, doors: [0.1, 0.32, 0.6, 0.82], exits: [], lt: 0.22, ln: 1.15 },
  rj85: { nose: "regional", cockpit: "crj", D: 3.56, Dh: 3.56, hb: 0.9, H: 8.6, sw: 15, A: 77.3, taper: 0.36, dih: -3, high: true, sponson: 1, ey: [0.24, 0.42], tip: "none", eng: "wing", engT: "lf507", tail: "T", finSw: 38, tpS: 11.1, main: 0.52, wheels: 2, pitch: 0.53, winZ: 0.15, winH: 0.33, winW: 0.24, doorW: 0.8, doorH: 1.83, doors: [0.12, 0.85], exits: [], lt: 0.27, ln: 1.4 },
  // (the Dash 8-400's proportions as drawn in De Havilland's specification sheet (coarse): gear, engines, tail cone, fin and tailplane; the measured variant's stations in its own entry)
  dh8: { kind: "prop", nose: "dh8", cockpit: "dh8", D: 2.69, Dh: 2.69, hb: 0.87, H: 8.34, sw: 3, A: 63.1, taper: 0.5, dih: 0, high: true, ey: [0.3132], tip: "none", eng: "prop", engT: {d: 1.0, l: 8.1}, tail: "T", dorsal: 0.4, finSw: 33, tpS: 9.06, main: 0.5, wheels: 2, pitch: 0.6, winZ: 0.12, winH: 0.32, winW: 0.25, doorW: 0.77, doorH: 1.71, doors: [0.12, 0.86], exits: [], lt: 0.3, ln: 1.673, props: 6, pd: 3.97, fusOver: 1.2, ltm: 9.2, tailZ: [0.546, 0.08, 0.1], ngx: 1.91, wd: 0.79, nwd: 0.48, ez: [0.91], finE: [4.25, 4.27, 1.87, 2.78, 5.84], tpE: [1.6, 4.185], doorZ: 0.05 },
  // (the ATR 72's proportions as drawn in ATR's dimensioned three-view: nose gear, nacelles and propellers, the tail cone, the fin and the tailplane high on it; the -72's stations in its own entry)
  atr: { kind: "prop", nose: "atr", cockpit: "atr", D: 2.85, Dh: 2.64, hb: 0.79, H: 7.65, sw: 2, A: 61, taper: 0.55, dih: 2.0, high: true, ey: [0.2994], tip: "none", eng: "prop", engT: {d: 1.03, l: 3.98}, tail: "cross", dorsal: 0.6, finSw: 30, tpS: 7.28, main: 0.52, wheels: 2, sponson: 1, pitch: 0.65, winZ: 0.15, winH: 0.32, winW: 0.26, doorW: 1.38, doorH: 1.81, doors: [0.86], exits: [], lt: 0.3, ln: 1.25, props: 6, pd: 3.93, ltm: 8.45, tailZ: [0.424, 0.25, 0.25], ngx: 2.08, wd: 0.88, nwd: 0.58, ez: [1.1], finE: [4.51, 3.41, 1.9, 2.08, 5.37], tpE: [2.35, 3.561], tpDih: 0.0, doorZ: -0.004 },
  // military: the C-17 and C-5 (high wing, T-tail, four engines, the gear in fairings), the C-130 and A400M (four
  // turboprops), the KC-135 and E-3 (the 707's shape); painted grey when no livery is known, no cabin windows
  mil4: { nose: "boeing", cockpit: "b737", D: 6.85, Dh: 6.85, hb: 1.1, H: 16.8, sw: 25, A: 353, taper: 0.3, dih: -3, high: true, ey: [0.3, 0.52], tip: "blended", wl: 2.9, eng: "wing", engT: { d: 2.7, l: 5.0, core: 0 }, tail: "T", finSw: 40, tpS: 19.8, main: 0.5, wheels: 2, sponson: 1, pitch: 1.2, winZ: 0.3, winH: 0.3, winW: 0.3, doorW: 0.9, doorH: 1.8, doors: [0.12], exits: [], lt: 0.3, ln: 1.1, mil: 1, nowin: 1 },
  milprop: { kind: "prop", nose: "turbo", cockpit: "atr", D: 4.3, Dh: 4.6, hb: 0.9, H: 11.6, sw: 3, A: 162, taper: 0.5, dih: 0, high: true, ey: [0.27, 0.52], tip: "none", eng: "prop", engT: { d: 1.4, l: 5.6 }, tail: "conv", dorsal: 0.5, finSw: 32, tpS: 16, main: 0.5, wheels: 2, sponson: 1, pitch: 1.2, winZ: 0.3, winH: 0.3, winW: 0.3, doorW: 0.9, doorH: 1.8, doors: [0.14], exits: [], lt: 0.3, ln: 1.2, props: 6, pd: 4.11, mil: 1, nowin: 1 },
  b707: { nose: "boeing", cockpit: "b737", D: 3.76, Dh: 4.0, hb: 1.3, H: 12.7, sw: 35, A: 226, taper: 0.25, dih: 7, ey: [0.36, 0.64], tip: "none", eng: "wing", engT: { d: 2.0, l: 4.0, core: 0.6 }, tail: "conv", finSw: 35, tpS: 13.4, main: 0.52, wheels: 4, pitch: 0.508, winZ: 0.22, winH: 0.33, winW: 0.24, doorW: 0.86, doorH: 1.83, doors: [0.1], exits: [], lt: 0.26, ln: 1.5, mil: 1 },
  biz: { nose: "biz", cockpit: "biz", D: 2.0, Dh: 2.0, hb: 0.75, sw: 25, taper: 0.35, dih: 3, tip: "blended", eng: "rear", engT: "pw300", tail: "T", finSw: 45, main: 0.6, wheels: 1, pitch: 0.9, winZ: 0.1, winH: 0.32, winW: 0.32, oval: 1, doorW: 0.65, doorH: 1.6, doors: [0.2], exits: [], lt: 0.3, ln: 1.7 },
};
// the types: model id -> family and its own numbers (the variant's published figures, as remembered: worth checking
// against the manufacturers' airport planning documents)
const TYPES = {
  a319: ["a320", { L: 33.84, S: 34.1, A: 122.6, main: 0.45, doors: [0.15, 0.78], exits: [0.45] }],
  a320: ["a320", { L: 37.57, S: 34.1 }],
  a321: ["a320", { L: 44.51, S: 34.1, main: 0.5, doors: [0.11, 0.33, 0.66, 0.84], exits: [] }],
  a19n: ["a320", { eg: [0.5], L: 33.84, S: 35.8, tip: "sharklet", wl: 2.4, engT: "leap1a", main: 0.45, doors: [0.15, 0.78], exits: [0.45] }],
  a20n: ["a320", { eg: [0.5], L: 37.57, S: 35.8, tip: "sharklet", wl: 2.4, engT: "leap1a" }],
  a21n: ["a320", { eg: [0.5], L: 44.51, S: 35.8, tip: "sharklet", wl: 2.4, engT: "pw1100", main: 0.5, doors: [0.11, 0.33, 0.66, 0.84], exits: [] }],
  b733: ["b737", { eg: null, hb: 1.15, L: 33.4, S: 28.88, H: 11.13, A: 91, tip: "none", engT: "cfm56_3", exits: [0.44] }],
  b737: ["b737", { eg: [0.535], L: 33.63, S: 35.79, H: 12.57, exits: [0.44] }],
  b738: ["b737", { L: 39.47, S: 35.79 }],
  b739: ["b737", { L: 42.11, S: 35.79, doors: [0.1, 0.62, 0.86] }],
  b37m: ["b737", { eg: [0.5], L: 35.56, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.4, cockpit: "b737max", exits: [0.44] }],
  b38m: ["b737", { eg: [0.5], L: 39.52, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.4, cockpit: "b737max" }],
  b39m: ["b737", { eg: [0.5], L: 42.16, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.4, cockpit: "b737max", doors: [0.1, 0.62, 0.86] }],
  b3xm: ["b737", { eg: [0.5], L: 43.8, S: 35.92, H: 12.3, A: 127, tip: "at", engT: "leap1b", hb: 1.45, cockpit: "b737max", doors: [0.1, 0.62, 0.86] }],
  a221: ["a220", { eg: [0.555], L: 35.0, S: 35.1, main: 0.48 }],
  a223: ["a220", { L: 38.7, S: 35.1, tcT: [[26.73, 1.86], [29.73, 1.85], [31.73, 1.8], [32.73, 1.78], [33.73, 1.75], [34.73, 1.7], [35.73, 1.65], [36.73, 1.57], [37.73, 1.47], [38.47, 1.38]], tcB: [[26.73, -1.87], [27.73, -1.79], [28.73, -1.64], [29.73, -1.47], [30.73, -1.27], [31.73, -1.07], [32.73, -0.86], [33.73, -0.63], [34.73, -0.41], [35.73, -0.17], [36.73, 0.08], [37.73, 0.34], [38.47, 0.51]], gx: [3.402, 18.634], gy: [3.366], wg: [13.038, 6.807, 21.79, 1.6, 6.29, 19.893], ex: [12.167], tp: [32.88, 3.28, 36.41, 1.42, 0.85, 1.3], doors: [0.1372, 0.3944, 0.7736], Hp: 11.58 }],
  e170: ["ejet", { L: 29.9, S: 26.0, H: 9.67, A: 72.7, engT: "cf34_8e", main: 0.47 }],
  e175: ["ejet", { L: 31.68, S: 26.0, H: 9.73, A: 72.7, engT: "cf34_8e", main: 0.47 }],
  e190: ["ejet", { eg: [0.5], L: 36.24, S: 28.72, H: 10.57, tcT: [[26.64, 1.67], [28.6, 1.62], [30.07, 1.55], [31.53, 1.49], [33.0, 1.4], [34.4, 1.32], [35.26, 1.23], [36.18, 1.12], [36.21, 1.12]], tcB: [[24.44, -1.67], [25.67, -1.57], [27.13, -1.36], [28.6, -1.1], [30.07, -0.81], [31.53, -0.49], [33.0, -0.17], [34.47, 0.15], [35.93, 0.58], [36.21, 0.73]], gx: [4.13, 17.96], gy: [2.97], wg: [13.8, 5.43, 19.81, 1.57, 5.05, 19.23], ex: [12.08], tp: [31.62, 2.99, 35.15, 0.82, 0.82, 0.95], doors: [0.1429, 0.1289, 0.7729, 0.7729], Hp: 10.57 }],
  e195: ["ejet", { eg: [0.5], L: 38.65, S: 28.72 }],
  e290: ["ejet", { eg: [0.385], L: 36.25, S: 33.72, H: 10.96, A: 103, engT: "pw1900", tip: "raked", wl: 0, cockpit: "ejet" }],
  e295: ["ejet", { eg: [0.385], L: 41.5, S: 35.12, H: 10.91, A: 110, engT: "pw1900", tip: "raked", wl: 0 }],
  crj2: ["crj", { L: 26.77, S: 21.21, H: 6.22, A: 48.35, engT: "cf34_3", main: 0.5, wl: 0.9 }],
  crj7: ["crj", { L: 32.51, S: 23.24, H: 7.57, A: 70.6, doors: [0.11] }],
  crj9: ["crj", { L: 36.2, S: 24.85, H: 7.51, A: 71.1, doors: [0.13], tcT: [[27.61, 1.4], [28.6, 1.28], [29.6, 1.1], [30.84, 0.96], [32.08, 0.82], [32.7, 0.76], [33.32, 0.63], [33.57, 0.58]], tcB: [[26.12, -1.35], [27.12, -1.27], [28.11, -1.15], [29.1, -1.0], [29.6, -0.89], [30.53, -0.69], [31.46, -0.48], [32.08, -0.33], [32.7, -0.16], [33.32, 0.06], [33.57, 0.19]], gx: [2.15, 19.51], gy: [2.04], wg: [15.62, 4.85, 21.7, 1.08, 4.67, 20.76], ex: [25.51], tp: [32.23, 2.62, 35.05, 1.11, 3.79, 0.0], Hp: 7.35 }],
  crjx: ["crj", { L: 39.1, S: 26.2, H: 7.5, A: 77.4, doors: [0.1] }],
  e145: ["erj", { L: 29.87, S: 20.04 }],
  f100: ["md80", { L: 35.53, S: 28.08, H: 8.5, A: 93.5, D: 3.3, Dh: 3.4, engT: "tay", sw: 17.5, cockpit: "b737" }],
  md80: ["md80", { L: 45.06, S: 32.87 }],
  b712: ["md80", { L: 37.8, S: 28.45, H: 8.92, A: 92.97, engT: "br715" }],
  rj85: ["rj85", { L: 28.6, S: 26.21 }],
  b752: ["b757", { eg: [0.8], L: 47.32, S: 41.1, tcT: [[33.5, 2.005], [37.2, 2.005], [38.5, 1.952], [40.0, 1.867], [41.5, 1.772], [43.0, 1.644], [44.5, 1.517], [46.75, 1.029], [46.92, 1.029], [46.97, 1.03]], tcB: [[33.5, -2.016], [35.0, -1.91], [36.5, -1.75], [38.0, -1.559], [39.5, -1.326], [41.0, -1.05], [42.5, -0.732], [44.0, -0.371], [45.5, 0.032], [46.75, 0.541], [46.92, 0.583], [46.97, 0.58]], gx: [5.89, 24.18], gy: [3.66], wg: [18.06, 8.28, 27.21, 1.85, 7.48, 26.34], ex: [16.61], tp: [40.3, 4.29, 44.74, 1.72, 0.58, 1.64], doors: [0.1067, 0.2956, 0.8079], Hp: 13.62 }],
  b763: ["b767", { eg: [0.84], L: 54.94, S: 50.88, tcT: [[39.5, 2.716], [43.3, 2.716], [44.5, 2.62], [46.0, 2.471], [47.5, 2.311], [49.0, 2.119], [50.5, 1.896], [51.0, 1.821], [53.65, 1.299]], tcB: [[39.5, -2.662], [41.0, -2.449], [42.5, -2.109], [44.0, -1.789], [45.5, -1.47], [47.0, -1.15], [48.5, -0.852], [50.0, -0.532], [51.5, -0.213], [53.0, 0.106], [53.65, 0.319]], gx: [4.55, 27.31], gy: [4.65], wg: [18.92, 10.36, 32.87, 2.29, 8.51, 30.05], ex: [18.54], tp: [46.67, 5.7, 52.53, 1.72, 0.68, 1.74], doors: [0.1037, 0.2905, 0.7745], Hp: 15.71 }],
  a332: ["a330", { L: 58.82, S: 60.3, H: 17.39, main: 0.49 }],
  a333: ["a330", { L: 63.66, S: 60.3, tcT: [[43.5, 2.84], [46.0, 2.85], [48.0, 2.84], [50.0, 2.85], [52.0, 2.87], [54.0, 2.89], [56.0, 2.88], [58.0, 2.83], [60.0, 2.74], [62.0, 2.65], [62.89, 2.45]], tcB: [[43.5, -2.8], [46.0, -2.6], [48.0, -2.34], [50.0, -2.0], [52.0, -1.54], [54.0, -1.01], [56.0, -0.41], [58.0, 0.29], [60.0, 0.91], [62.0, 1.47], [62.89, 1.88]], gx: [6.67, 32.05], gy: [5.34], wg: [22.84, 10.56, 39.1, 2.51, 9.04, 34.08], ex: [21.28], tp: [56.25, 4.82, 61.67, 2.03, 1.65, 1.53], doors: [0.0919, 0.2786, 0.5648, 0.8004], Hp: 16.94 }],
  a338: ["a330", { eg: [0.75], L: 58.82, S: 64.0, H: 17.39, engT: "trent7000", tip: "sharklet", wl: 3.6, main: 0.49 }],
  a339: ["a330", { eg: [0.75], L: 63.66, S: 64.0, engT: "trent7000", tip: "sharklet", wl: 3.6 }],
  a343: ["a340", { L: 63.69, S: 60.3 }],
  a346: ["a340", { eg: null, L: 75.36, S: 63.45, A: 439.4, engT: "trent500", sw: 31.1, body: [4], doors: [0.1, 0.28, 0.5, 0.68, 0.87] }],
  a359: ["a350", { L: 66.8, S: 64.75, tcT: [[45.5, 3.02], [48.0, 3.05], [50.0, 2.98], [52.0, 2.91], [54.0, 2.8], [56.0, 2.62], [58.0, 2.46], [60.0, 2.27], [62.0, 2.1], [65.26, 1.57]], tcB: [[45.5, -3.02], [48.0, -2.79], [50.0, -2.53], [52.0, -2.17], [54.0, -1.73], [56.0, -1.26], [58.0, -0.78], [60.0, -0.3], [62.0, 0.25], [64.0, 0.66], [65.26, 0.97]], gx: [4.63, 33.29], gy: [5.3], wg: [22.34, 13.47, 41.5, 1.88, 11.07, 36.31], ex: [21.97], tp: [58.29, 5.62, 64.34, 2.46, 1.15, 1.43], doors: [0.1024, 0.2831, 0.5694, 0.7889], Hp: 17.26 }],
  a35k: ["a350", { tilt: [3, 0], L: 73.79, S: 64.75, H: 17.08, A: 464.3, wheels: 6, doors: [0.09, 0.28, 0.6, 0.72, 0.88] }],
  b772: ["b777", { L: 63.73, S: 60.93, A: 427.8, tip: "none", engT: "ge90_94", doors: [0.1, 0.3, 0.62, 0.86] }],
  b77l: ["b777", { eg: [0.79], L: 63.73, S: 64.8, doors: [0.1, 0.3, 0.62, 0.86], freighter: 1 }],
  b773: ["b777", { L: 73.86, S: 60.93, A: 427.8, tip: "none", engT: "ge90_94" }],
  b77w: ["b777", { eg: [0.86], L: 73.86, S: 64.8, tcT: [[54.8, 3.107], [59.0, 3.121], [60.5, 3.021], [62.0, 2.964], [63.5, 2.878], [65.0, 2.721], [66.5, 2.52], [68.0, 2.348], [70.0, 2.105], [73.08, 1.79]], tcB: [[54.8, -3.107], [57.0, -2.892], [59.0, -2.534], [61.0, -2.105], [63.0, -1.647], [65.0, -1.217], [67.0, -0.759], [69.0, -0.315], [71.0, 0.129], [72.5, 0.473], [73.08, 0.616]], gx: [5.89, 37.11], gy: [5.485], wg: [26.89, 13.29, 45.64, 1.8, 10.21, 40.18], ex: [25.76], tp: [64.48, 6.26, 71.61, 2.42, 0.96, 2.03], doors: [0.0913, 0.2311, 0.4457, 0.629, 0.8079], Hp: 18.55 }],
  b779: ["b777", { eg: [0.85], L: 76.72, S: 71.75, H: 19.68, A: 516.7, engT: "ge9x", sw: 32, cockpit: "b777", winH: 0.42 }],
  b788: ["b787", { eg: [0.89], L: 56.72, S: 60.12, H: 16.92, A: 360, doors: [0.11, 0.33, 0.66, 0.87] }],
  b789: ["b787", { L: 62.81, S: 60.12, tcT: [[45.3, 2.97], [46.5, 2.97], [48.0, 2.905], [49.5, 2.872], [51.0, 2.774], [52.5, 2.644], [54.0, 2.48], [55.5, 2.285], [57.0, 2.04], [58.0, 1.86], [62.0, 1.044]], tcB: [[45.25, -2.97], [47.0, -2.872], [48.5, -2.644], [50.0, -2.383], [51.5, -2.121], [53.0, -1.828], [54.5, -1.518], [56.0, -1.175], [57.5, -0.783], [59.0, -0.375], [60.5, 0.065], [62.0, 0.49]], gx: [5.41, 31.24], gy: [4.9], wg: [21.93, 12.0, 38.84, 2.24, 10.58, 33.93], ex: [20.8], tp: [54.48, 5.39, 61.26, 1.57, 0.72, 1.87], doors: [0.1003, 0.2923, 0.5641, 0.7906], Hp: 17.02 }],
  b78x: ["b787", { eg: [0.86], L: 68.28, S: 60.12, doors: [0.1, 0.28, 0.6, 0.72, 0.88] }],
  b744: ["b747", { eg: [0.82, 1.56], L: 70.66, S: 64.44 }],
  // (the -8: 4.1 m longer ahead of the wing, 1.48 m behind it, the upper deck 6.5 m longer; D6-58326-3, 2.2.2)
  b748: ["b747", { eg: [0.85, 1.98], L: 76.25, S: 68.4, A: 554, tip: "raked", engT: "genx2b", plug: [4.1, 1.48], deck747: [27, 38], upWin: [10.0, 28.0], upDoors: [0.2], wg: [25.2, 15.2, 51.9, 2.6, 12.8, 43.0], ex: [27.25, 35.86], ey: [0.349, 0.619], fin: [60.2, 12.0, 72.2, 4.05, 13.66], tp: [64.4, 10.0, 72.8, 2.6, 2.1, 1.8], tpS: 21.99, gx: [7.74, 37.4, 40.47], doors: [0.125, 0.3, 0.455, 0.631, 0.796] }],
  // (the freighters, -400F and -8F: the short upper deck, no cabin windows, the main deck's side cargo door aft of the
  // wing; told apart from the passenger ones by their operator, see freighterOf)
  b74f: ["b747", { eg: [0.82, 1.56], L: 70.66, S: 64.44, deck747: [13, 23], freighter: 1, doors: [0.134], cargoDoor: 0.74 }],
  b48f: ["b747", { eg: [0.85, 1.98], L: 76.25, S: 68.4, A: 554, tip: "raked", engT: "genx2b", plug: [4.1, 1.48], deck747: [13, 23], wg: [25.2, 15.2, 51.9, 2.6, 12.8, 43.0], ex: [27.25, 35.86], ey: [0.349, 0.619], fin: [60.2, 12.0, 72.2, 4.05, 13.66], tp: [64.4, 10.0, 72.8, 2.6, 2.1, 1.8], tpS: 21.99, gx: [7.74, 37.4, 40.47], freighter: 1, doors: [0.125], cargoDoor: 0.75 }],
  a388: ["a380", { L: 72.72, S: 79.75, tcT: [[46.0, 4.29], [51.0, 4.26], [53.0, 4.22], [55.0, 4.12], [57.0, 3.93], [59.0, 3.72], [61.0, 3.51], [63.0, 3.3], [65.0, 3.06], [67.0, 2.85], [69.0, 2.57], [70.4, 2.5]], tcB: [[46.0, -4.25], [48.0, -4.03], [50.0, -3.7], [52.0, -3.33], [54.0, -2.96], [56.0, -2.59], [58.0, -2.15], [60.0, -1.71], [62.0, -1.29], [64.0, -0.8], [66.0, -0.25], [68.0, 0.34], [70.0, 0.93], [70.4, 1.09]], gx: [4.97, 33.58, 36.85], gy: [6.228, 2.632], wg: [19.21, 17.67, 46.97, 3.98, 11.86, 39.05], ex: [22.23, 29.94], tp: [59.01, 8.87, 68.85, 3.72, 1.03, 2.19], rowH: [[7.94, 52.1, -0.41], [13.02, 53.32, 2.355]], doorM: [-0.51, 2.235],
    wf: [[3.57, -1.52, -4.0], [8, -1.04, -2.75], [11.86, -0.58, -1.8], [20, 0.14, -0.75], [28, 0.42, -0.25], [39.78, 0.26, -0.05]],
    bf: [[15.65, -3.25, -3.25, -3.25, 0], [16.4, -2.55, -3.2, -3.85, 2.95], [17.5, -2.05, -3.15, -4.05, 3.25], [19, -1.75, -3.2, -4.2, 3.5], [21, -1.5, -3.4, -4.45, 4.0], [24, -1.35, -3.5, -4.7, 4.27],
      [28.7, -1.55, -3.5, -4.83, 4.27], [34, -1.55, -3.5, -4.8, 4.27], [38, -1.55, -3.5, -4.7, 4.23], [40, -1.75, -3.5, -4.55, 4.04], [42.3, -2.0, -3.5, -4.3, 3.7],
      [44, -2.3, -3.5, -4.1, 3.2], [45.5, -2.7, -3.45, -3.85, 2.95], [46.4, -3.0, -3.4, -3.6, 2.65], [47.0, -3.3, -3.3, -3.3, 0]], Hp: 24.17 }],
  md11: ["md11", { L: 61.6, S: 51.97, freighter: 1 }],
  dh8d: ["dh8", { L: 32.83, S: 28.42, tcT: [[22.83, 1.3], [30.92, 1.0], [31.24, 0.91], [31.56, 0.79], [31.63, 0.79]], tcB: [[22.43, -1.27], [23.62, -1.17], [24.41, -1.03], [25.21, -0.88], [26.0, -0.74], [26.79, -0.59], [27.59, -0.37], [28.38, -0.23], [29.17, -0.08], [29.97, 0.06], [30.76, 0.32], [31.56, 0.63], [31.63, 0.63]], gx: [1.91, 15.72], gy: [4.45], wg: [13.63, 2.56, 14.66, 1.25, 1.43, 16.19], ex: [11.24], tp: [30.03, 2.06, 30.81, 1.28, 5.44, 0.4], doors: [0.1517, 0.6735, 0.728], Hp: 8.34 }],
  dh8c: ["dh8", { L: 25.68, S: 27.43, H: 7.49, A: 56.2, props: 4, pd: 3.96, engT: { d: 1.15, l: 6.2 } }],
  atr72: ["atr", { L: 27.17, S: 27.05, tcT: [[19.54, 1.32], [20.12, 1.3], [21.27, 1.24], [22.42, 1.16], [24.72, 1.01], [25.87, 0.92], [26.44, 0.85], [26.9, 0.82], [27.11, 0.81], [27.13, 0.81]], tcB: [[18.68, -1.32], [19.54, -1.27], [20.12, -1.19], [21.27, -0.98], [22.42, -0.72], [23.57, -0.46], [24.72, -0.21], [25.87, 0.05], [26.44, 0.19], [26.9, 0.28], [27.11, 0.31], [27.13, 0.31]], gx: [2.08, 12.85], gy: [2.05], wg: [11.15, 2.63, 11.81, 1.56, 4.81, 13.78], ex: [9.06], tp: [24.78, 1.99, 25.36, 1.24, 4.7, 0.27], doors: [0.1612, 0.7365], Hp: 7.65 }],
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
  b788: 78, b789: 80, b78x: 83, b744: 85, b748: 86, b74f: 85, b48f: 86, a388: 85, md11: 84, dh8d: 62, dh8c: 56, atr72: 58, atr42: 55, bizS: 55, bizM: 60, bizL: 65 };
const CLS = (id, f) => (f === "biz" ? "S" : ["a330", "a340", "a350", "b777", "b787", "b747", "a380", "b767", "md11", "mil4"].includes(f) ? "W" : ["ejet", "crj", "erj", "dh8", "atr", "rj85"].includes(f) || id === "f100" ? "R" : "N");

// the flap lever's detents per phase, as the crews set them: [clean, first on the approach (and last in the climb),
// take-off, second, third, landing]; each [the lever's label, the flaps' share of their travel, the slats' share]
const DETENTS = {
  airbus: [["0", 0, 0], ["1", 0, 0.7], ["1+F", 0.29, 0.7], ["2", 0.43, 0.7], ["3", 0.57, 0.85], ["FULL", 1, 1]],
  b737: [["UP", 0, 0], ["1", 0.025, 0.5], ["5", 0.125, 0.5], ["15", 0.375, 1], ["25", 0.625, 1], ["30", 0.75, 1]],
  boeing: [["UP", 0, 0], ["1", 0.033, 0.6], ["5", 0.167, 0.6], ["15", 0.5, 1], ["25", 0.833, 1], ["30", 1, 1]],
  b747: [["UP", 0, 0], ["1", 0.033, 0.6], ["10", 0.333, 1], ["20", 0.667, 1], ["25", 0.833, 1], ["30", 1, 1]],
  ejet: [["0", 0, 0], ["1", 0.15, 0.6], ["2", 0.3, 0.6], ["3", 0.45, 0.8], ["5", 0.75, 1], ["FULL", 1, 1]],
  crj: [["0", 0, 0], ["1", 0.02, 0], ["8", 0.18, 0], ["20", 0.44, 0], ["30", 0.67, 0], ["45", 1, 0]],
  atr: [["0", 0, 0], ["0", 0, 0], ["15", 0.5, 0], ["15", 0.5, 0], ["30", 1, 0], ["30", 1, 0]],
  dh8: [["0", 0, 0], ["5", 0.14, 0], ["10", 0.29, 0], ["15", 0.43, 0], ["35", 1, 0], ["35", 1, 0]],
  plain: [["0", 0, 0], ["1", 0.1, 0], ["2", 0.3, 0], ["3", 0.5, 0], ["4", 0.8, 0], ["FULL", 1, 0]],
};
const DET_OF = { b737: "b737", md80: "b737", b747: "b747", ejet: "ejet", crj: "crj", erj: "crj", rj85: "crj", atr: "atr", milprop: "atr", dh8: "dh8", biz: "plain" };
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
  // (a measured variant stands as tall as printed (Hp): the drawings stand a little pitched, so the fin's top measured
  // on them left the level model up to 0.6 m short; the fin's top is set from the printed height, a T-tail's
  // tailplane moved up with it)
  // (their siblings to their own published height, sp.H)
  const Ht = sp.Hp ?? (["a330", "a350", "a380", "a220", "b737", "b757", "b767", "b777", "b787", "ejet", "crj", "atr", "dh8"].includes(fam) ? sp.H : null);
  if (Ht && (sp.fin || sp.finE)) {
    const k = sp.fin ? "fin" : "finE", top = Ht - sp.hb - sp.Dh / 2, d = top - sp[k][4];
    sp[k] = [...sp[k].slice(0, 4), top];
    if (sp.tp && sp.tail === "T") sp.tp = [...sp.tp.slice(0, 4), sp.tp[4] + d, sp.tp[5]];
  }
  // (the wheelbase, for the nose wheel's steering angle in a turn; the tiller's limit, degrees)
  sp.wb = sp.gx ? sp.gx[1] - sp.gx[0] : sp.main * sp.L - (sp.ngx ?? Math.max(sp.ln * sp.D * 0.55, 2.0));
  // (steered rear axles: the 777's main bogies' aft axle up to 8 degrees, the A380's body gear's aft axle up to 15; the
  // largest angle and the axle's distance behind the line the turn's centre lies on, see aftSteer)
  const wrr = sp.wd ? sp.wd / 2 : clamp(sp.D * 0.155, 0.28, 0.66);
  if (fam === "b777") sp.aftSt = [8, 2.2 * wrr, "main"];
  if (fam === "a380") sp.aftSt = [15, (sp.gx ? (sp.gx[2] - sp.gx[1]) / 2 : 1.4) + 2.2 * wrr, "body"];
  sp.steerMax ??= { a320: 75, b737: 78, b777: 70, b747: 70, a380: 70, b787: 70, a350: 70, a330: 72, a340: 72, b767: 65, b757: 65 }[fam] || 60;
  // (the wing's moving parts: the flaps' largest angle, slats, spoilers, reversers; the flap lever's detents per phase)
  const ab = ["a320", "a330", "a340", "a350", "a380", "a220"].includes(fam), jet = sp.kind === "jet" && fam !== "biz";
  sp.flapDeg ??= ab ? 35 : fam === "b737" ? 40 : fam === "dh8" ? 35 : 30;
  sp.slats ??= jet && !["crj", "erj", "md80", "rj85", "b707", "mil4"].includes(fam);
  sp.spoil ??= jet || fam === "dh8";
  sp.rev ??= jet && fam !== "mil4";
  sp.det = DETENTS[ab ? "airbus" : DET_OF[fam] || (jet ? "boeing" : "plain")];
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
const LOW_OF = { a19n: "a319", a20n: "a320", a21n: "a321", b37m: "b737", b38m: "b738", b39m: "b739", b3xm: "b739", e170: "e175", e290: "e190",
  a338: "a332", a339: "a333", b77l: "b772", b773: "b77w" };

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
// the freighter of a passenger model, for a cargo airline's callsign (ADS-B gives the -8F and -8I one type code)
const FREIGHT = /^(CLX|CLU|CKS|GTI|ABW|NCA|CAO|CKK|SQC|MPH|AZG|SOO|UPS|BCS|ATG|PAC|ETH7)/;
export function freighterOf(model, cs) {
  if (!FREIGHT.test(cs || "")) return model;
  return { b744: "b74f", b748: "b48f" }[model] || model;
}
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
  // (Lufthansa: the dark blue of the tail running down over the rear fuselage)
  DLH: { belly: [GREY, -0.3, 0], tail: [0, "#05164D"], eng: "#05164D", wl: "#05164D", wrap: ["#05164D", 0.8, 0.12, null, 0] },
  GEC: { belly: [GREY, -0.3, 0], tail: [0, "#05164D"], eng: "#05164D", wl: "#05164D", cargo: 1 },
  // (Ryanair: from afar the dark blue lower half up to under the windows, blue engines, the blue tail with its yellow)
  RYR: { belly: ["#073590", -0.06, 0.18], tail: [3, "#073590", "#073590", "#F1C933", null, 0.16, 0.5, 0.25], eng: "#073590", wl: "#073590" },
  // (Wizz Air: from afar the purple and pink tail, the purple over the rear fuselage with its pink edge, magenta engines)
  WZZ: { tail: [3, "#2D2A73", "#C6007E", W, null, 0.42, -0.7, 0.4], eng: "#C6007E", wl: "#C6007E", wrap: ["#2D2A73", 0.78, 0.14, "#C6007E", 0.035] },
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
  NOZ: { nose: ["#D81939", 7.2, 1.4], tail: [0, "#0B2C5F"], eng: GREY, wl: "#D81939" },
  CFG: { stripes: ["#FFCC00", 5], tail: [7, W, "#FFCC00", null, null, 7, 0, 0], eng: "#FFCC00", wl: "#FFCC00" },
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
// the angle of a steered rear axle (the 777's main gear, the A380's body gear; 0 for the rest) for the nose wheel's
// angle steerDeg (right positive): turned the other way, so its wheels roll along the turn's arc (atan of its distance
// behind the turn's centre over the radius), up to its limit. Degrees, LEFT positive, as the gear shader takes it
export function aftSteer(sp, steerDeg) {
  const A = sp?.aftSt;
  if (!A || !steerDeg) return 0;
  const a = Math.atan(A[1] * Math.tan(Math.min(80, Math.abs(steerDeg)) * Math.PI / 180) / Math.max(5, sp.wb)) * 180 / Math.PI;
  return Math.sign(steerDeg) * Math.min(A[0], a);
}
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
  put(10, hx(L.wl || null), c2 ? c2[3] : 0);   // (alpha: the second line's start)
  put(11, hx(L.nose?.[0] || W), L.nose?.[1] || 0);
  put(12, hx(L.wrap?.[0] || W), L.wrap?.[1] || 0);
  put(13, hx(L.wrap?.[3] || null), L.wrap?.[4] || 0);
  put(14, hx(L.acc?.[1] || W), L.acc?.[0] || 0);
  r.set([L.wrap?.[2] || 0, L.nose?.[2] || 0, L.stripes?.[1] || 0, L.cargo ? 1 : 0], 60);
  if (L.stripes) put(2, hx(L.stripes[0]), -9);
  if (c2) r[17] = c2[2];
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
  // (the A320's as drawn, in metres (m: 1): the windscreen from 1.33 m at its lower front corner, its post leaning back
  // to 1.85-2.22 m, the side windows to 2.65 and 3.27 m; the band 0.31-0.43 to 0.86 m over the centre line, its top
  // level, so the two front panes meet at the centre post below the crown; rl the metres a radian round the nose)
  airbus: { m: 1, rl: 1.2, xf: 1.33, xt: 1.85, x1: 2.65, x2: 3.27, hb: 0.41, hbs: -0.08, ht: 0.86, hts: 0, htf: 1.15, pf: 0.9, post: 0.06, cpost: 0.04, drop: 0.1, lean: [0.5, 0.37, 0, -0.1], rad: 0.06, rim: 0.045, sag: 0 },
  boeing: { xf: 0.38, xt: 0.62, x1: 0.8, x2: 0.94, hb: 0.42, hbs: 0.05, ht: 0.78, hts: -0.07, htf: 0.9, pf: 0.9, post: 0.07, cpost: 0.03, drop: 0.38, lean: [0.3, 0.3, 0.24, 0.2], rad: 0.05, rim: 0.045, sag: 0 },
  // (the 737's as drawn, in metres: the windscreen 1.35 to 1.8 m, the side windows to 2.25 and 2.9 m, the lower edge
  // falling aft from 0.43 to 0.22 m, the top from 0.9 to 0.7 m)
  b737: { m: 1, rl: 1.1, xf: 1.35, xt: 1.8, x1: 2.25, x2: 2.9, hb: 0.38, hbs: -0.25, ht: 0.82, hts: -0.15, htf: 0.9, pf: 0.95, post: 0.06, cpost: 0.03, drop: 0.15, lean: [0.45, 0.3, -0.1, -0.15], rad: 0.05, rim: 0.04, sag: 0 },
  // (Airbus A220 ACP issue 014-01: one large windscreen pane a side with its post leaning from 2.05 to 2.40 m, one rounded side window to 3.11 m; the band from 0.31 to 0.89 m)
  a220: { m: 1, rl: 1.08, xf: 1.286, xt: 2.09, x1: 3.156, x2: 3.156, hb: 0.4, hbs: -0.04, ht: 0.88, hts: 0, htf: 0.86, pf: 1.3, post: 0.1, cpost: 0.03, drop: 0, lean: [0.65, 0.42, 0, 0], rad: 0.12, rim: 0.05, sag: 0 },
  regional: { xf: 0.38, xt: 0.62, x1: 0.86, x2: 0.86, hb: 0.46, hbs: 0.03, ht: 0.84, hts: -0.05, htf: 0.94, pf: 0.95, post: 0.06, cpost: 0.035, drop: 0, lean: [0.26, 0.32, 0.24, 0.2], rad: 0.06, rim: 0.045, sag: 0 },
  crj: { m: 1, rl: 0.792, xf: 1.632, xt: 2.252, x1: 3.412, x2: 3.412, hb: 0.386, hbs: 0.006, ht: 0.751, hts: 0.0, htf: 0.751, pf: 1.3, post: 0.099, cpost: 0.03, drop: 0.0, lean: [0.569, 0.392, 0.0, 0.0], rad: 0.06, rim: 0.045, sag: 0 },
  // (Airbus AC A330 rev 35, 2-2-0: the windscreen from 0.92 m, its post leaning from 1.52 to 1.80 m, the side windows to 2.28 and 2.98 m with the last one's chamfered top; the band 0.72 m over the centre line under the windscreen falling aft, its top level at 1.16 m; the A340's the same)
  a330: { m: 1, rl: 1.07, xf: 0.917, xt: 1.615, x1: 2.334, x2: 2.978, hb: 0.7, hbs: -0.06, ht: 1.16, hts: 0, htf: 1.16, pf: 1.3, post: 0.15, cpost: 0.03, drop: 0.2, lean: [0.54, 0.29, 0, 0], rad: 0.07, rim: 0.05, sag: 0 },
  md11: { xf: 0.32, xt: 0.53, x1: 0.69, x2: 0.82, hb: 0.48, hbs: 0.03, ht: 0.83, hts: -0.04, htf: 0.95, pf: 0.92, post: 0.09, cpost: 0.03, drop: 0.32, lean: [0.3, 0.32, 0.24, 0.14], rad: 0.07, rim: 0.05, sag: 0 },
  // (Airbus AC A350 rev 17, 2-7-0's larger nose: the windscreen from 1.86 m, its post leaning from 2.42 to 2.73 m, the side windows to 3.17 m and the D-shaped one to 3.77 m, rounded, in the dark mask)
  a350: { m: 1, rl: 1.34, xf: 1.86, xt: 2.465, x1: 3.21, x2: 3.77, hb: 0.45, hbs: -0.08, ht: 1.12, hts: 0, htf: 1.09, pf: 1.3, post: 0.1, cpost: 0.03, drop: 0.4, mask: 1, lean: [0.63, 0.45, 0, 0], rad: 0.12, rim: 0.08, sag: 0.04 },
  // (Airbus AC A380 rev 21, the door figure 2-7-0 fitted to 2-2-0: the windows between the decks, 0.3 to 0.89 m over the centre line, the windscreen from 1.73 m, the side windows to 3.08 and 3.61 m)
  a380: { m: 1, rl: 1.878, xf: 1.728, xt: 2.243, x1: 3.114, x2: 3.614, hb: 0.325, hbs: 0.006, ht: 0.894, hts: 0.0, htf: 0.877, pf: 1.3, post: 0.08, cpost: 0.03, drop: 0.025, lean: [0.567, 0.481, 0.0, -0.284], rad: 0.06, rim: 0.045, sag: 0 },
  // (the 747 in metres: the windscreen from 4.55 m, the two side windows to 6.35 m, their lower edge level at 2.78 m)
  b747: { m: 1, xf: 4.55, xt: 5.25, x1: 5.85, x2: 6.35, hb: 2.78, hbs: 0, ht: 3.32, hts: -0.06, htf: 3.5, pf: 1.05, post: 0.09, cpost: 0.05, drop: 0.14, lean: [0.25, 0.3, 0.22, 0.12], rad: 0.06, rim: 0.045, sag: 0 },
  turbo: { xf: 0.34, xt: 0.6, x1: 0.82, x2: 1.0, hb: 0.42, hbs: 0.02, ht: 0.86, hts: -0.04, htf: 0.95, pf: 0.95, post: 0.06, cpost: 0.035, drop: 0.35, lean: [0.24, 0.3, 0.2, 0.1], rad: 0.06, rim: 0.045, sag: 0 },
  // (measured off the makers' dimensioned drawings, in metres as the A320's: see docs/aircraft.md)
  // (Boeing D6-58329-2 rev G (777-300ER, 2.3.2 and 2.2.2))
  b777: { m: 1, rl: 1.224, xf: 1.166, xt: 1.79, x1: 2.393, x2: 2.915, hb: 0.494, hbs: -0.09, ht: 0.987, hts: 0.0, htf: 0.958, pf: 1.3, post: 0.147, cpost: 0.12, drop: 0.036, lean: [0.517, 0.301, 0.123, 0.056], rad: 0.06, rim: 0.045, sag: 0 },
  // (Boeing 787 airport planning (787-9))
  b787: { m: 1, rl: 1.395, xf: 1.461, xt: 2.152, x1: 3.5, x2: 3.5, hb: 0.496, hbs: 0.089, ht: 1.231, hts: -0.23, htf: 1.059, pf: 1.3, post: 0.187, cpost: 0.065, drop: 0.0, lean: [0.714, 0.603, -0.125, 0.0], rad: 0.06, rim: 0.045, sag: 0.06 },
  // (Boeing 767 airport planning (767-300ER))
  b767: { m: 1, rl: 1.304, xf: 1.294, xt: 1.845, x1: 2.363, x2: 2.988, hb: 0.623, hbs: -0.099, ht: 1.023, hts: 0.138, htf: 1.116, pf: 1.3, post: 0.068, cpost: 0.015, drop: 0.091, lean: [0.393, 0.239, 0.105, -0.048], rad: 0.06, rim: 0.045, sag: 0 },
  // (Embraer 190 Airport Planning Manual APM-1901)
  ejet: { m: 1, rl: 0.776, xf: 1.712, xt: 2.297, x1: 3.273, x2: 3.273, hb: 0.481, hbs: -0.049, ht: 0.951, hts: -0.023, htf: 0.951, pf: 1.3, post: 0.141, cpost: 0.03, drop: 0.0, lean: [0.639, 0.388, 0.0, 0.0], rad: 0.06, rim: 0.045, sag: 0 },
  // (CRJ900 Airport Planning Manual CSP C-020)
  crj: { m: 1, rl: 0.807, xf: 1.632, xt: 2.252, x1: 3.412, x2: 3.412, hb: 0.386, hbs: 0.006, ht: 0.751, hts: 0.0, htf: 0.751, pf: 1.3, post: 0.099, cpost: 0.03, drop: 0.0, lean: [0.569, 0.392, 0.0, 0.0], rad: 0.06, rim: 0.045, sag: 0 },
  // (ATR 72 three-view with dimensions (ATR's brochure; no airport planning manual is free))
  atr: { m: 1, rl: 0.855, xf: 1.251, xt: 1.665, x1: 2.29, x2: 2.742, hb: 0.452, hbs: -0.038, ht: 0.939, hts: 0.0, htf: 0.939, pf: 1.3, post: 0.067, cpost: 0.03, drop: 0.0, lean: [0.494, 0.391, 0.0, -0.226], rad: 0.06, rim: 0.045, sag: 0 },
  // (Dash 8-400 specification sheet (a small drawing: the least sure of these))
  dh8: { m: 1, rl: 0.807, xf: 1.63, xt: 2.32, x1: 3.585, x2: 3.585, hb: 0.29, hbs: -0.016, ht: 0.816, hts: -0.053, htf: 0.795, pf: 1.3, post: 0.05, cpost: 0.03, drop: 0.0, lean: [0.748, 0.495, 0.0, 0.0], rad: 0.06, rim: 0.045, sag: 0 },
  biz: { xf: 0.44, xt: 0.72, x1: 0.92, x2: 0.92, hb: 0.48, hbs: 0.05, ht: 0.88, hts: -0.08, htf: 0.95, pf: 0.92, post: 0.05, cpost: 0.03, drop: 0, lean: [0.24, 0.36, 0.3, 0], rad: 0.12, rim: 0.05, sag: 0 },
  // (Boeing 757 airport planning (757-200), the drooped nose's windows low on it; heights scaled to the printed fuselage)
  b757: { m: 1, rl: 0.962, xf: 0.993, xt: 1.72, x1: 2.322, x2: 2.978, hb: 0.04, hbs: 0.028, ht: 0.612, hts: -0.073, htf: 0.549, pf: 1.3, post: 0.05, cpost: 0.046, drop: 0.0, lean: [0.449, 0.274, 0.09, -0.091], rad: 0.06, rim: 0.045, sag: 0 },
};
const NOSE = {
  // the nose's form: its length (to the full section) a share of D, the tip's height (share of the half height), and
  // the curves of its top, bottom and sides (bigger first numbers: blunter)
  airbus: { tip: -0.3, top: [2.1, 0.55], bot: [2.2, 0.5], side: [2.2, 0.52] },
  // (the A320's as drawn by Airbus (2-2-0): top and bottom per station, metres from the tip and shares of the half
  // height; the top climbing gently to the windscreen, steeply over it (1.33 to 1.83 m), then rounding into the crown)
  a320: { tip: -0.362, top: [2.1, 0.55], bot: [2.2, 0.5], side: [2.2, 0.52],
    ptop: [[0, -0.362], [0.1, -0.203], [0.25, -0.111], [0.5, -0.019], [0.75, 0.053], [1, 0.111], [1.33, 0.184], [1.6, 0.324], [1.83, 0.430], [2.2, 0.575], [2.6, 0.667], [3, 0.749], [3.5, 0.826], [4, 0.894], [4.5, 0.937], [5, 0.966], [5.7, 1.000]],
    pbot: [[0, -0.362], [0.1, -0.522], [0.25, -0.604], [0.5, -0.681], [0.75, -0.739], [1, -0.783], [1.33, -0.836], [1.6, -0.870], [2.2, -0.918], [3, -0.957], [4, -0.981], [5.7, -1.000]] },
  boeing: { tip: -0.34, top: [1.55, 0.78], bot: [2.1, 0.56], side: [1.8, 0.62] },
  b737: { tip: -0.24, top: [1.55, 0.78], bot: [2.1, 0.56], side: [1.8, 0.62] },
  // (as drawn: A220)
  a220: { tip: -0.427, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.427], [0.1, -0.303], [0.25, -0.217], [0.5, -0.106], [0.75, -0.01], [1, 0.083], [1.25, 0.166], [1.5, 0.259], [1.75, 0.349], [2, 0.437], [2.5, 0.602], [3, 0.719], [3.5, 0.805], [4, 0.872], [4.5, 0.922], [5, 0.96], [5.5, 0.984], [6, 0.997]], pbot: [[0, -0.427], [0.1, -0.545], [0.25, -0.613], [0.5, -0.687], [0.75, -0.741], [1, -0.784], [1.25, -0.817], [1.5, -0.848], [1.75, -0.873], [2, -0.894], [2.5, -0.925], [3, -0.948], [3.5, -0.959], [4, -0.978], [4.5, -0.987], [5, -0.994], [5.5, -0.999], [6, -1.0]], phw: [[0, 0.0], [0.1, 0.145], [0.25, 0.232], [0.5, 0.337], [0.75, 0.419], [1, 0.488], [1.25, 0.547], [1.5, 0.6], [1.75, 0.647], [2, 0.689], [2.5, 0.762], [3, 0.824], [3.5, 0.873], [4, 0.915], [4.5, 0.947], [5, 0.973], [5.5, 0.989], [6, 0.999]] },
  regional: { tip: -0.34, top: [1.65, 0.72], bot: [2.1, 0.56], side: [1.9, 0.6] },
  crj: { tip: -0.51, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.51], [0.1, -0.397], [0.25, -0.316], [0.5, -0.188], [0.75, -0.079], [1, 0.026], [1.25, 0.13], [1.5, 0.224], [1.75, 0.342], [2, 0.461], [2.5, 0.694], [3, 0.853], [3.5, 0.949], [4, 0.995]], pbot: [[0, -0.51], [0.1, -0.613], [0.25, -0.659], [0.5, -0.728], [0.75, -0.788], [1, -0.837], [1.25, -0.874], [1.5, -0.91], [1.75, -0.938], [2, -0.956], [2.5, -0.979], [3, -0.988], [3.5, -0.993], [4, -0.997]], phw: [[0, 0.0], [0.1, 0.091], [0.25, 0.155], [0.5, 0.248], [0.75, 0.328], [1.0, 0.401], [1.5, 0.518], [2.0, 0.603], [2.5, 0.665], [3.0, 0.707], [3.5, 0.732], [4.0, 0.743]] },
  md11: { tip: -0.3, top: [1.9, 0.62], bot: [2.2, 0.52], side: [2.1, 0.54] },
  b787: { tip: -0.434, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.434], [0.1, -0.332], [0.25, -0.248], [0.5, -0.153], [0.75, -0.069], [1, 0.015], [1.5, 0.149], [2, 0.294], [2.5, 0.432], [3, 0.542], [3.5, 0.622], [4, 0.691], [5, 0.792], [6, 0.868], [7, 0.923], [8, 0.956], [9, 0.984], [10, 0.989], [11, 1.0]], pbot: [[0, -0.434], [0.1, -0.519], [0.25, -0.566], [0.5, -0.628], [0.75, -0.672], [1, -0.709], [1.5, -0.767], [2, -0.804], [2.5, -0.84], [3, -0.868], [3.5, -0.89], [4, -0.912], [5, -0.969], [6, -0.967], [7, -0.989], [8, -1.0], [9, -1.0], [10, -1.0], [11, -1.0]], phw: [[0, 0.0], [0.1, 0.125], [0.25, 0.161], [0.5, 0.246], [0.75, 0.295], [1, 0.355], [1.5, 0.44], [2, 0.51], [2.5, 0.577], [3, 0.626], [3.5, 0.689], [4, 0.73], [5, 0.813], [6, 0.875], [7, 0.938], [8, 0.979], [9, 0.984], [10, 1], [11, 1]] },
  // (as drawn: A350)
  a350: { tip: -0.477, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.477], [0.1, -0.376], [0.25, -0.307], [0.5, -0.218], [0.75, -0.143], [1, -0.074], [1.25, -0.007], [1.5, 0.058], [1.75, 0.121], [2, 0.204], [2.5, 0.379], [3, 0.519], [3.5, 0.617], [4, 0.695], [4.5, 0.756], [5, 0.807], [5.5, 0.851], [6, 0.887], [6.5, 0.917], [7, 0.943], [7.5, 0.962], [8, 0.976], [8.5, 0.989], [9, 0.997]], pbot: [[0, -0.477], [0.1, -0.574], [0.25, -0.628], [0.5, -0.685], [0.75, -0.728], [1, -0.763], [1.25, -0.793], [1.5, -0.819], [1.75, -0.842], [2, -0.863], [2.5, -0.897], [3, -0.925], [3.5, -0.948], [4, -0.966], [4.5, -0.98], [5, -0.989], [5.5, -0.997], [6, -1.0], [6.5, -1.0], [7, -1.0], [7.5, -1.0], [8, -1.0], [8.5, -1.0], [9, -1.0]], phw: [[0, 0.0], [0.1, 0.098], [0.25, 0.154], [0.5, 0.216], [0.75, 0.275], [1, 0.314], [1.25, 0.36], [1.5, 0.393], [1.75, 0.432], [2, 0.462], [2.5, 0.524], [3, 0.576], [3.5, 0.629], [4, 0.671], [4.5, 0.717], [5, 0.756], [6, 0.828], [7, 0.887], [8, 0.933], [9, 0.969]] },
  // (as drawn: A380)
  a380: { tip: -0.404, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.404], [0.1, -0.302], [0.25, -0.237], [0.5, -0.152], [0.75, -0.09], [1, -0.037], [1.25, 0.009], [1.5, 0.046], [1.75, 0.088], [2, 0.139], [2.5, 0.243], [3, 0.348], [3.5, 0.439], [4, 0.517], [4.5, 0.585], [5, 0.643], [6, 0.737], [7, 0.804], [8, 0.854], [9, 0.896], [10, 0.931], [11, 0.959], [12, 0.979], [13, 0.993], [14, 0.999]], pbot: [[0, -0.404], [0.1, -0.506], [0.25, -0.562], [0.5, -0.617], [0.75, -0.659], [1, -0.694], [1.25, -0.721], [1.5, -0.746], [1.75, -0.768], [2, -0.787], [2.5, -0.817], [3, -0.841], [3.5, -0.862], [4, -0.881], [4.5, -0.899], [5, -0.913], [6, -0.932], [7, -0.95], [8, -0.964], [9, -0.977], [10, -0.986], [11, -0.993], [12, -0.998], [13, -0.999], [14, -1.0]], phw: [[0, 0.0], [0.1, 0.136], [0.25, 0.215], [0.5, 0.291], [0.75, 0.348], [1, 0.394], [1.25, 0.433], [1.5, 0.468], [1.75, 0.499], [2, 0.527], [2.5, 0.579], [3, 0.624], [3.5, 0.664], [4, 0.701], [4.5, 0.733], [5, 0.764], [6, 0.817], [7, 0.862], [8, 0.9], [9, 0.932], [10, 0.957], [11, 0.976], [12, 0.99], [13, 0.998], [14, 1]] },
  // (the 747's from Boeing's drawings: G747)
  turbo: { tip: -0.28, top: [1.7, 0.7], bot: [2.1, 0.56], side: [1.9, 0.6] },
  // (measured per station off the makers' dimensioned drawings: top and bottom as shares of the half height, phw the half
  // width as a share of the fuselage's; see docs/aircraft.md)
  b777: { tip: -0.208, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.208], [0.1, -0.09], [0.25, -0.032], [0.5, 0.046], [0.75, 0.1], [1, 0.145], [1.5, 0.277], [2, 0.414], [2.5, 0.503], [3, 0.572], [3.5, 0.636], [4, 0.693], [5, 0.783], [6, 0.85], [7, 0.906], [8, 0.957], [9, 0.99], [10, 1.0]], pbot: [[0, -0.208], [0.1, -0.29], [0.25, -0.358], [0.5, -0.425], [0.75, -0.477], [1, -0.52], [1.5, -0.583], [2, -0.639], [2.5, -0.692], [3, -0.739], [3.5, -0.781], [4, -0.821], [5, -0.89], [6, -0.942], [7, -0.972], [8, -0.992], [9, -0.995], [10, -1.0]], phw: [[0, 0.0], [0.1, 0.078], [0.25, 0.136], [0.5, 0.204], [0.75, 0.263], [1, 0.313], [1.5, 0.394], [2, 0.467], [2.5, 0.526], [3, 0.588], [3.5, 0.64], [4, 0.694], [5, 0.782], [6, 0.856], [7, 0.916], [8, 0.962], [9, 0.996], [10, 1]] },
  b787: { tip: -0.434, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.434], [0.1, -0.332], [0.25, -0.248], [0.5, -0.153], [0.75, -0.069], [1, 0.015], [1.5, 0.149], [2, 0.294], [2.5, 0.432], [3, 0.542], [3.5, 0.622], [4, 0.691], [5, 0.792], [6, 0.868], [7, 0.923], [8, 0.956], [9, 1.0]], pbot: [[0, -0.434], [0.1, -0.519], [0.25, -0.566], [0.5, -0.628], [0.75, -0.672], [1, -0.709], [1.5, -0.767], [2, -0.804], [2.5, -0.84], [3, -0.868], [3.5, -0.89], [4, -0.912], [5, -0.969], [6, -0.967], [7, -0.989], [8, -1.0], [9, -1.0]], phw: [[0, 0.0], [0.1, 0.125], [0.25, 0.161], [0.5, 0.246], [0.75, 0.295], [1, 0.355], [1.5, 0.44], [2, 0.51], [2.5, 0.577], [3, 0.626], [3.5, 0.689], [4, 0.73], [5, 0.813], [6, 0.875], [7, 0.938], [8, 0.979], [9, 0.984]] },
  b767: { tip: -0.174, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.174], [0.1, -0.082], [0.25, -0.003], [0.5, 0.091], [0.75, 0.163], [1, 0.216], [1.5, 0.366], [2, 0.544], [2.5, 0.644], [3, 0.723], [3.5, 0.793], [4, 0.851], [5, 0.939], [6, 0.988], [7, 1.0]], pbot: [[0, -0.174], [0.1, -0.263], [0.25, -0.33], [0.5, -0.408], [0.75, -0.456], [1, -0.499], [1.5, -0.573], [2, -0.643], [2.5, -0.707], [3, -0.764], [3.5, -0.814], [4, -0.856], [5, -0.927], [6, -0.974], [7, -0.997]], phw: [[0, 0.0], [0.1, 0.104], [0.25, 0.186], [0.5, 0.29], [0.75, 0.363], [1, 0.418], [1.5, 0.51], [2, 0.594], [2.5, 0.669], [3, 0.737], [3.5, 0.795], [4, 0.847], [5, 0.927], [6, 0.979], [7, 1]] },
  ejet: { tip: -0.53, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.53], [0.1, -0.397], [0.25, -0.297], [0.5, -0.165], [0.75, -0.053], [1.0, 0.05], [1.25, 0.144], [1.5, 0.231], [1.75, 0.325], [2.0, 0.43], [2.5, 0.638], [3.0, 0.794], [3.5, 0.889], [4.0, 0.945], [4.5, 0.977], [5.0, 0.993], [5.5, 1.0]], pbot: [[0, -0.53], [0.1, -0.632], [0.25, -0.69], [0.5, -0.752], [0.75, -0.798], [1.0, -0.833], [1.25, -0.861], [1.5, -0.883], [1.75, -0.903], [2.0, -0.919], [2.5, -0.945], [3.0, -0.965], [3.5, -0.978], [4.0, -0.989], [4.5, -0.995], [5.0, -0.998], [5.5, -1.0]], phw: [[0, 0.0], [0.1, 0.094], [0.25, 0.173], [0.5, 0.266], [0.75, 0.325], [1.0, 0.375], [1.5, 0.456], [2.0, 0.52], [2.5, 0.561], [3.0, 0.595], [3.5, 0.621], [4.0, 0.638], [4.5, 0.651], [5.0, 0.66], [5.5, 0.664]] },
  crj: { tip: -0.51, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.51], [0.1, -0.397], [0.25, -0.316], [0.5, -0.188], [0.75, -0.079], [1, 0.026], [1.25, 0.13], [1.5, 0.224], [1.75, 0.342], [2, 0.461], [2.5, 0.694], [3, 0.853], [3.5, 0.949], [4, 0.995]], pbot: [[0, -0.51], [0.1, -0.613], [0.25, -0.659], [0.5, -0.728], [0.75, -0.788], [1, -0.837], [1.25, -0.874], [1.5, -0.91], [1.75, -0.938], [2, -0.956], [2.5, -0.979], [3, -0.988], [3.5, -0.993], [4, -0.997]] },
  atr: { tip: -0.33, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.33], [0.1, -0.178], [0.25, -0.086], [0.5, 0.04], [0.75, 0.149], [1.0, 0.252], [1.25, 0.372], [1.5, 0.564], [1.75, 0.74], [2.0, 0.847], [2.5, 0.952], [3.0, 0.991], [3.5, 1.0]], pbot: [[0, -0.33], [0.1, -0.487], [0.25, -0.577], [0.5, -0.686], [0.75, -0.76], [1.0, -0.821], [1.25, -0.865], [1.5, -0.908], [1.75, -0.935], [2.0, -0.956], [2.5, -0.985], [3.0, -1.0], [3.5, -1.0]] },
  dh8: { tip: -0.63, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.63], [0.25, -0.38], [0.5, -0.27], [0.75, -0.09], [1.0, 0.03], [1.25, 0.09], [1.5, 0.21], [1.75, 0.33], [2.0, 0.51], [2.5, 0.74], [3.0, 0.92], [3.5, 0.97], [4.0, 1.0]], pbot: [[0, -0.63], [0.25, -0.83], [0.5, -0.86], [0.75, -0.9], [1.0, -0.92], [1.25, -0.93], [1.5, -0.95], [1.75, -1.0], [2.0, -1.0], [2.5, -0.99], [3.0, -1.0], [4.0, -1.0]] },
  biz: { tip: -0.25, top: [1.5, 0.85], bot: [1.9, 0.6], side: [1.6, 0.68] },
  // (as drawn: A330 and A340)
  a330: { tip: -0.07, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.07], [0.1, 0.042], [0.25, 0.107], [0.5, 0.171], [0.75, 0.216], [1, 0.268], [1.25, 0.357], [1.5, 0.426], [1.75, 0.511], [2, 0.565], [2.5, 0.649], [3, 0.712], [3.5, 0.764], [4, 0.808], [4.5, 0.845], [5, 0.877], [6, 0.931], [7, 0.968], [8, 0.991], [9, 1.001]], pbot: [[0, -0.07], [0.1, -0.188], [0.25, -0.263], [0.5, -0.343], [0.75, -0.405], [1, -0.459], [1.25, -0.505], [1.5, -0.545], [1.75, -0.585], [2, -0.619], [2.5, -0.679], [3, -0.732], [3.5, -0.778], [4, -0.814], [4.5, -0.848], [5, -0.878], [6, -0.928], [7, -0.966], [8, -0.991], [9, -1.0]], phw: [[0, 0.0], [0.1, 0.133], [0.25, 0.179], [0.5, 0.245], [0.75, 0.298], [1, 0.342], [1.25, 0.384], [1.5, 0.423], [1.75, 0.46], [2, 0.497], [2.5, 0.565], [3, 0.627], [3.5, 0.683], [4, 0.733], [4.5, 0.777], [5, 0.818], [6, 0.886], [7, 0.938], [8, 0.975], [9, 0.996]] },
  // (as drawn: 757)
  b757: { tip: -0.458, top: [2.0, 0.6], bot: [2.2, 0.5], side: [2.2, 0.52], ptop: [[0, -0.458], [0.1, -0.302], [0.25, -0.23], [0.5, -0.163], [0.75, -0.081], [1, 0.024], [1.5, 0.293], [2, 0.482], [2.5, 0.625], [3, 0.732], [3.5, 0.808], [4, 0.852], [5, 0.918], [6, 0.966], [7, 0.992], [8, 1.0]], pbot: [[0, -0.458], [0.1, -0.615], [0.25, -0.693], [0.5, -0.75], [0.75, -0.787], [1, -0.821], [1.5, -0.877], [2, -0.921], [2.5, -0.951], [3, -0.968], [3.5, -0.974], [4, -0.976], [5, -0.983], [6, -0.989], [7, -0.995], [8, -0.997]], phw: [[0, 0.0], [0.1, 0.071], [0.25, 0.136], [0.5, 0.239], [0.75, 0.33], [1, 0.415], [1.5, 0.561], [2, 0.678], [2.5, 0.772], [3, 0.842], [3.5, 0.891], [4, 0.919], [5, 0.951], [6, 0.98], [7, 0.998], [8, 1]] },
};
/* ---------- the 747 from Boeing's dimensioned drawings ("747-400 Airplane Characteristics for Airport Planning",
   D6-58326-1 rev F: 2.2.1 the general dimensions, 2.3.1 the ground clearances, 2.5.1 the cabin cross-sections; the 747-8
   from D6-58326-3 rev E, 2.2.2), measured off the drawings at their scale (numbers only, nothing traced into the product).
   Metres back from the nose tip; heights over the main fuselage's centre line (the fuselage 6.5 m wide, 7.22 m high).
   The nose: per station its top, bottom and half width from above; then the upper deck level at 4.46 m (0.85 m over
   the main deck's top) and fairing down into it, the cylinder, and the tail cone with its straight upswept underside.
   Sections: below their widest height half an ellipse; above it narrowing toward the top (k: the forward cabin's section
   at 5.5 m is an egg pointed at the top, the upper deck's a tall rounded arch) ---------- */
const G747 = {
  x: [0, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 8, 9, 10, 11, 12, 13, 14],
  top: [-0.26, 0.09, 0.24, 0.4, 0.53, 0.72, 0.87, 1.15, 1.4, 1.68, 1.93, 2.18, 2.46, 2.84, 3.21, 3.58, 3.8, 3.96, 4.05, 4.21, 4.3, 4.39, 4.44, 4.46, 4.46, 4.46],
  bot: [-0.26, -0.61, -0.76, -0.92, -1.03, -1.22, -1.4, -1.62, -1.84, -2.06, -2.21, -2.37, -2.52, -2.65, -2.77, -2.87, -2.96, -3.05, -3.12, -3.24, -3.33, -3.43, -3.49, -3.52, -3.58, -3.61],
  hw: [0, 0.35, 0.5, 0.66, 0.77, 0.97, 1.12, 1.32, 1.46, 1.6, 1.73, 1.87, 1.98, 2.09, 2.21, 2.32, 2.41, 2.51, 2.59, 2.74, 2.9, 3.01, 3.08, 3.15, 3.19, 3.23],
  // the tail cone (the -400's stations; the fuselage ends at 68.7 m, the fin's tip overhangs to 70.67)
  tx: [38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 62, 63, 64, 65, 66, 66.5, 67, 67.5, 68, 68.4, 68.7],
  ttop: [3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.61, 3.6, 3.57, 3.52, 3.45, 3.4, 3.34, 3.27, 3.18, 3.08, 2.95],
  tbot: [-3.61, -3.57, -3.5, -3.39, -3.24, -2.96, -2.52, -2.09, -1.65, -1.22, -0.81, -0.34, 0.06, 0.28, 0.5, 0.72, 0.93, 1.04, 1.15, 1.29, 1.43, 1.62, 2.1],
  thw: [3.25, 3.25, 3.25, 3.24, 3.23, 3.19, 3.12, 2.99, 2.77, 2.52, 2.18, 1.82, 1.46, 1.29, 1.12, 0.94, 0.75, 0.66, 0.56, 0.46, 0.36, 0.26, 0.17],
  R: 3.61, W: 3.25, deck: 4.46,
};
// a variant's fuselage: the -8's plugs (4.1 m ahead of the wing, 1.48 m behind it), the upper deck's level end and the end
// of its fairing (the -400 20.5 and 29.8 m, the -8 27 and 38 m, the freighters' short one 13 and 23 m)
function body747(sp) {
  const G = G747, p1 = sp.plug?.[0] || 0, p2 = sp.plug?.[1] || 0, [h0, h1] = sp.deck747;
  // (a station of this variant to the -400's: inside a plug the cylinder)
  const toBase = (x) => (x < 16 ? x : x < 16 + p1 ? 16 : x < 46 + p1 ? x - p1 : x < 46 + p1 + p2 ? 46 : x - p1 - p2);
  const lerpT = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1]; };
  // (the radome's first metre: its distance from the tip's point squared read between the stations, so the tip is
  // round as drawn (about 0.7 m across) and not a cone with a corner at its point)
  const tipT = (ys, x) => {
    if (x >= 1) return lerpT(G.x, ys, x);
    const y0 = ys[0], dsq = G.x.map((_, i) => (ys[i] - y0) ** 2 * Math.sign(ys[i] - y0 || 1));
    const q = lerpT(G.x, dsq, x);
    return y0 + Math.sign(q) * Math.sqrt(Math.abs(q));
  };
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const end = 68.7 + p1 + p2;
  // the upper deck's top: the nose's own up to 11 m, level, then fairing down (slowly at first, as drawn)
  const deckTop = (x) => {
    if (x <= h0) return x < 11 ? lerpT(G.x, G.top, x) : G.deck;
    const t = clamp((x - h0) / (h1 - h0), 0, 1), u = Math.pow(t, 1.4);
    return G.deck - (G.deck - G.R) * u * u * (3 - 2 * u);
  };
  const at = (x) => {
    const b = toBase(x);
    let t, bo, w;
    if (b <= 14) { t = tipT(G.top, b); bo = tipT(G.bot, b); w = tipT(G.hw, b); }
    else if (b < 38) { t = G.R; bo = -G.R; w = G.W; }
    else { t = lerpT(G.tx, G.ttop, b); bo = lerpT(G.tx, G.tbot, b); w = lerpT(G.tx, G.thw, b); }
    t = Math.max(t, x < h1 ? deckTop(x) : t);
    // (the widest height: the nose's egg at 45 % of its height, the cabin's middle, the tail cone's middle)
    const zw = (bo + 0.45 * (t - bo)) * (1 - sm(7, 12, b)) + ((t + bo) / 2) * sm(38, 48, b);
    // (how much the section narrows above it: the nose's egg most, the upper deck's arch less, none behind it)
    const kn = b < 5.5 ? 0.12 + 0.31 * sm(0, 5.5, b) : 0.43 - 0.19 * sm(5.5, 12, b);
    const k = x < h0 ? kn : kn * (1 - sm(h0, h1, x));
    return { t, b: bo, w, zw, k };
  };
  // the stations: dense round the nose and the fairing, a few along the cylinder, the tail cone's
  const all = [0.004, ...G.x.slice(1), 16, 18, h0 - 2, h0, h1 + 1.5, 32 + p1, 36 + p1, ...G.tx.map((x) => x + p1 + p2)];
  for (let i = 1; i <= 10; i++) all.push(h0 + (h1 - h0) * i / 10);
  const xs0 = [];
  for (const x of all.sort((a, b) => a - b)) if (!xs0.length || x > xs0[xs0.length - 1] + 0.08) xs0.push(x);
  // (in detail three more at the tip, where the section grows fastest, the first closer to the point; xs0, every
  // fourth of them, the far model's)
  const xs = [0.002, 0.012, 0.03, 0.06, ...xs0.slice(1)];
  return { at, xs, xs0, end };
}
function modelRow(sp) {
  const r = new Float32Array(64), L = sp.L, Rr = sp.D / 2, Rz = sp.Dh / 2, ln = sp.ln * sp.D;
  // windows: from behind the front door to before the rear one (or to the tail cone), at winZ of the half height
  // (the aft door kept ahead of the tailplane's root, where the tail cone narrows: drawn further aft it shrank and ran
  // under the tail)
  const aftMost = L * (1 - sp.lt * 0.62) - sp.doorW / 2 - 0.5;
  const doors = (sp.doors || []).map((d) => Math.min(d * L, aftMost)), front = doors.filter((d) => d < L * 0.3), rear = doors.filter((d) => d > L * 0.6);
  const w0 = front.length ? front[0] + sp.doorW * 0.5 + 0.5 : ln + 1.4, w1 = rear.length ? rear[rear.length - 1] - sp.doorW * 0.5 - 0.45 : L * (1 - sp.lt) + 0.6;
  const phiC = Math.acos(clamp(sp.winZ, -0.95, 0.95)), phiH = sp.winH / 2 / Rz;
  r.set([L, ln, Rr, Rz], 0);
  r.set([w0, w1, phiC, phiH], 4);
  // the second row: the A380's upper deck, the 747's (both on the fuselage; the 747's angle from the top where its
  // section reaches the windows' height, 2.79 m, and the row's half height in that angle)
  if (sp.deck) r.set([L * 0.13, L * (1 - sp.lt) - 0.5, Math.acos(sp.deck), phiH * 0.95], 8);
  // (the 747's rows by height as drawn: the main deck's from 2 m behind the nose at 0.11 m, the upper deck's at 2.79 m;
  // W3.w the metres a radian round its cockpit, for the cockpit windows' corners)
  else if (sp.prof) { r.set([2.0, w1, 0.11, sp.winH / 2], 4); r.set([sp.upWin?.[0] || 0, sp.upWin?.[1] || 0, 2.79, sp.winH / 2], 8); }
  // (the A380's rows by height as drawn, rowH: each row's first and last pane's middle and its height in metres; whole
  // panes at both ends, W3.z 3)
  if (sp.rowH) sp.rowH.forEach(([a, b, z], i) => r.set([a, b, z, sp.winH / 2], 4 + 4 * i));
  r.set([sp.pitch, sp.winW / sp.pitch, sp.prof ? 2 : sp.rowH ? 3 : 0, sp.prof ? 1.4 : CPW[sp.cpw || sp.nose]?.rl || Rz], 12);
  r.set([0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => doors[i] || 0), 16);
  r.set([sp.doorW, Math.acos(clamp(sp.doorZ ?? sp.winZ - 0.12, -0.95, 0.95)), sp.doorH / 2 / Rz, (sp.cargoDoor || 0) * L], 24);
  r.set([0, 0, 0].map((_, i) => (sp.upDoors?.[i] || 0) * L).concat([sp.doorM ? sp.doorM[1] : sp.deck ? Math.acos(sp.deck - 0.05) : sp.prof ? 2.75 : 0]), 28);
  r.set([0, 0].map((_, i) => (sp.exits?.[i] || 0) * L).concat([0.5, 0.95 / Rz]), 32);
  // (the 747's in metres: from the nose, heights over the centre line; the others in shares of D and of the half height,
  // the band a little slimmer than the numbers: the real windows are small and slim)
  const c = CPW[sp.cpw || sp.nose] || CPW.airbus, D = c.m ? 1 : sp.D, th = c.m ? 0 : 0.04;
  r.set([c.xf * D, c.xt * D, c.x1 * D, c.x2 * D], 36);
  r.set([c.hb + th, c.hbs, c.ht - th, c.hts], 40);
  r.set([c.pf, c.post, c.cpost, c.drop], 44);
  r.set([c.htf - th, 0, c.mask || 0, c.m ? 1 : 0], 48);
  r.set(c.lean || [0, 0, 0, 0], 56);
  r.set([c.rad || 0, c.rim || 0, c.sag || 0, 0], 60);
  // (doorM: the main and upper doors' middles in metres over the centre line, the upper ones as tall as the main ones)
  if (sp.doorM) { r[50] = sp.doorM[0]; r[63] = sp.doorH / 2; }
  if (sp.nowin) r.set([0, 0], 4);
  r.set([L * (1 - sp.lt), sp.D, sp.mil ? 1 : 0, sp.freighter ? 1 : 0], 52);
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
  const vert = (p, n, m, o = null, z = null) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); extra.push(o); zs.push(z ? [z[0], z[1], z[2], z.length > 3 ? z[3] : ROW] : [0, 0, 0, ROW]); return v.length / 7 - 1; };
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
  function box(a, b, m, o = null, z = null) {
    const [x0, y0, z0] = a, [x1, y1, z1] = b, c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    for (const q of [[P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)], [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)],
      [P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)], [P(0, 0, 0), P(0, 1, 0), P(0, 1, 1), P(0, 0, 1)], [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)]]) face(q, m, c, o, z);
  }
  // a wheel: a short cylinder across (axis y) at c, radius r, width w; folds to `bay`
  function wheel(c, r, w, bay, n, z = null, m = 8) {
    const rings = [-w / 2, -w / 2, w / 2, w / 2].map((dy, j) => Array.from({ length: n + 1 }, (_, k) => {
      const a = (2 * Math.PI * k) / n, rr = j === 0 || j === 3 ? r * 0.55 : r;
      return [c[0] + rr * Math.cos(a), c[1] + dy, c[2] + rr * Math.sin(a)];
    }));
    loft(rings, m, { o: bay, z: z && (() => z), out: (i, k, p) => [p[0] - c[0], 0, p[2] - c[2]], cap0: m, cap1: m });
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
  // along y (vertical: along z, the thickness across y; a sixth entry [y, z]: the thickness along that direction, for a
  // winglet turning up); material m; z for paint: [chord share, span share, 0]; cap: close the last section
  function surface(secs, m, hi, vertical = false, zf = null, o = null, cap = true) {
    const af = hi ? AF_HI : AF_LO;
    const rings = secs.map(([x, y, z, c, t, d]) => af.map(([u, h]) => (vertical ? [x - u * c, y + h * t, z] : d ? [x - u * c, y + h * t * d[0], z + h * t * d[1]] : [x - u * c, y, z + h * t])));
    const n = secs.length;
    loft(rings, m, { o, z: (i, k) => (k < 0 && !o ? [0.5, i / Math.max(1, n - 1), 0] : zf ? zf(i, k) : [af[k][0], i / Math.max(1, n - 1), 0]),
      out: (i, k, p) => { const [x, y, z, c, , d] = secs[i]; const u = af[k][0]; return vertical ? [u < 0.05 ? 1 : 0, p[1] - y, 0] : d ? [u < 0.05 ? 1 : 0, p[1] - y, p[2] - z] : [u < 0.05 ? 1 : 0, 0, p[2] - z]; },
      cap0: -1, cap1: cap ? m : -1 });
  }

  // an airliner, a regional, a business jet or a turboprop
  function airliner(sp, hi) {
    const { S } = sp, L0 = sp.L, Rr = sp.D / 2, Rz = sp.Dh / 2, ln = sp.ln * sp.D, prop = sp.eng === "prop";
    // (L the fuselage's length here: shorter than the overall one where the fin or tailplane overhangs; lt the tail cone's)
    const L = L0 - (sp.fusOver || 0), lt = sp.ltm || sp.lt * L0;
    const NS = hi ? 24 : 8, nf = NOSE[sp.nose] || NOSE.airbus, x0 = L0 / 2;   // (x0: the nose tip; xm = x0 - x)
    const curve = ([a, b], t) => Math.pow(1 - Math.pow(1 - t, a), b);
    // (a table [metres from the nose, value] read at xm)
    const nfAt = (T, xm) => { let i = 1; while (i < T.length - 1 && T[i][0] < xm) i++; const [a, b] = [T[i - 1], T[i]]; return a[1] + (b[1] - a[1]) * clamp((xm - a[0]) / (b[0] - a[0]), 0, 1); };
    // the fuselage's section at xm metres back from the nose: [half width, middle z, half height]
    const zTip = (sp.tipZ ?? nf.tip) * Rz, zEnd = Rz * (sp.tailZ?.[0] ?? 0.42), rEnd = sp.tailZ?.[1] ?? Rr * 0.09, wEnd = sp.tailZ?.[2] ?? Rr * 0.09;
    // (the 747: from the drawings, G747)
    const B = sp.prof ? body747(sp) : null;
    const sec = (xm) => {
      if (B) { const q = B.at(Math.min(xm, B.end)); return [q.w, (q.t + q.b) / 2, (q.t - q.b) / 2]; }
      if (xm < ln) {
        const t = clamp(xm / ln, 0.002, 1);
        let top = zTip + (Rz - zTip) * curve(nf.top, t), bot = zTip - (Rz + zTip) * curve(nf.bot, t);
        // (a nose measured per station: its drawn top and bottom)
        if (nf.ptop) { top = nfAt(nf.ptop, xm) * Rz; bot = nfAt(nf.pbot, xm) * Rz; }
        return [Rr * (nf.phw ? clamp(nfAt(nf.phw, xm), 0.002, 1) : curve(nf.side, t)), (top + bot) / 2, (top - bot) / 2];
      }
      if (xm > L - lt) {
        const s = clamp((xm - (L - lt)) / lt, 0, 1);
        let top = Rz - (Rz - zEnd - rEnd) * Math.pow(s, 2.0), bot = -Rz + (Rz + zEnd - rEnd) * Math.pow(s, 1.15);
        // (measured: the drawn top and bottom per station)
        if (sp.tcT) { top = nfAt(sp.tcT, xm); bot = nfAt(sp.tcB, xm); }
        return [Rr - (Rr - wEnd) * Math.pow(s, 1.35), (top + bot) / 2, (top - bot) / 2];
      }
      return [Rr, 0, Rz];
    };
    const topAt = (xm) => { const [, zc, hh] = sec(xm); return zc + hh; }, botAt = (xm) => { const [, zc, hh] = sec(xm); return zc - hh; };
    const noseT = hi ? [0, 0.012, 0.04, 0.09, 0.16, 0.25, 0.36, 0.49, 0.63, 0.78, 0.9, 1] : [0, 0.12, 0.45, 1];
    const tailT = hi ? [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.96, 1] : [0, 0.6, 1];
    const noseX = nf.ptop && hi ? [0.01, ...nf.ptop.slice(1).map((q) => q[0]).filter((x) => x < ln - 0.05), ln] : noseT.map((t) => Math.max(0.01, t * ln));
    const tailX = sp.tcT && hi ? [...new Set([L - lt, ...sp.tcT.map((q) => q[0]).filter((x) => x > L - lt && x < L), L])].sort((a, b) => a - b) : tailT.map((t) => L - lt + t * lt);
    const xs = [...noseX, ...(hi ? [L * 0.3, L * 0.5] : []), ...tailX];
    // (the A380's sections ellipses, 7.14 by 8.41 m as on the front view; a shaping that narrowed them to 6.78 m is gone)
    const shapeF = null;
    const fusW = (xm) => sec(xm)[0];
    if (B) {
      // (the 747: each section half an ellipse below its widest height and narrowing above it; the paint's angle the
      // ring's, the height in its surface number for the cockpit windows, see bodyPaint)
      const bx = hi ? B.xs : B.xs0.filter((x, i) => i % 4 === 0 || i === B.xs0.length - 1), n = hi ? 36 : 8;
      const ring747 = (xm) => {
        const q = B.at(xm);
        return Array.from({ length: n + 1 }, (_, k) => {
          const a = -Math.PI + (2 * Math.PI * k) / n, c = Math.cos(a), up = c >= 0;
          return [x0 - xm, q.w * Math.sin(a) * (up ? 1 - q.k * Math.pow(c, 1.5) : 1), q.zw + (up ? q.t - q.zw : q.zw - q.b) * c];
        });
      };
      strip(bx.map((xm) => [x0 - xm, fusW(xm)]));
      loft(bx.map(ring747), 0, { z: (i, k, p) => [bx[i], k < 0 ? 0 : angleOf(n)(k), 4 + (p[2] + 10) / 40],
        out: (i, k, p) => [i === 0 ? 1 : 0, p[1], p[2] - sec(bx[i])[1]], cap1: 6 });
    } else {
    strip(xs.map((xm) => [x0 - xm, fusW(xm)]));
    loft(xs.map((xm) => { const [w, zc, hh] = sec(xm); return ring(x0 - xm, w, zc, hh, NS, 0, shapeF); }), 0,
      { z: (i, k, p) => [xs[i], k < 0 ? 0 : angleOf(NS)(k), CPW[sp.cpw || sp.nose]?.m ? 4 + (p[2] + 10) / 40 : 0], out: (i, k, p) => [i === 0 ? 1 : 0, p[1], p[2] - sec(xs[i])[1]], cap1: 6 });
    }
    // ATR: the gear's fairings low on the sides
    if (sp.sponson) for (const s of [1, -1]) {
      const xa = L * (sp.main - 0.08), xb = L * (sp.main + 0.12), z = -Rz * 0.62, ps = hi ? [0, 0.15, 0.5, 0.85, 1] : [0, 0.5, 1];
      loft(ps.map((t) => ring(x0 - (xa + (xb - xa) * t), Rr * 0.28 * Math.sin(Math.PI * clamp(t, 0.06, 0.94)) ** 0.5, z, Rz * 0.3 * Math.sin(Math.PI * clamp(t, 0.06, 0.94)) ** 0.5, hi ? 10 : 5, s * Rr * 0.82)), 0,
        { z: (i, k, p) => [x0 - p[0], -2.6, 0] });
    }
    // the belly fairing (detail; the A380's, bf as drawn: per station [metres from the nose, its top edge on the
    // fuselage's side, the height of its widest, its bottom, its half width there], heights over the centre line; the
    // first and last stations its points, inside the fuselage). Each section from inside the fuselage over its top
    // edge out to its widest and round under the belly; painted as the fuselage by height, without windows (surface 2)
    const bfAt = sp.bf && hi ? (xm) => {
      const B = sp.bf; if (xm <= B[0][0] || xm >= B[B.length - 1][0]) return null;
      let i = 1; while (B[i][0] < xm) i++;
      const [a, b] = [B[i - 1], B[i]], k = (xm - a[0]) / (b[0] - a[0]);
      return a.map((v, j) => v + (b[j] - v) * k);
    } : null;
    const yFus = (z) => Rr * Math.sqrt(Math.max(0, 1 - (z / Rz) ** 2));
    const bfSide = ([, zt, zw, zb, bw], end) => {
      if (end) { const y1 = yFus(zt) * 0.9; return [0.1, 0.2, 0.3, 0.45, 0.6, 0.72, 0.84, 0.94, 1].map((t) => [y1 * (1 - t), zt]); }
      const yc = yFus(zt);
      return [[yc - 0.3, zt + 0.5], [yc, zt], [yc + (bw - yc) * 0.55, zt - (zt - zw) * 0.3], [yc + (bw - yc) * 0.88, zt - (zt - zw) * 0.68], [bw, zw],
        [bw * 0.97, zw - (zw - zb) * 0.45], [bw * 0.84, zw - (zw - zb) * 0.8], [bw * 0.55, zb + (zw - zb) * 0.05], [0, zb]];
    };
    if (bfAt) {
      const B = sp.bf, rings = B.map((q, i) => { const side = bfSide(q, i === 0 || i === B.length - 1); return [...side.map(([y, z]) => [x0 - q[0], y, z]), ...side.slice(0, -1).reverse().map(([y, z]) => [x0 - q[0], -y, z])]; });
      loft(rings, 0, { z: (i, k, p) => [B[i][0], k < 0 ? 0 : Math.sign(p[1] || 1) * Math.acos(clamp(p[2] / Rz, -1, 1)), 2] });
    }
    // (the fairing's underside at y, where there is one: the gear's bays and doors lie in it)
    const bfUnder = (xm, y) => {
      const q = bfAt?.(xm); if (!q) return Infinity;
      const side = bfSide(q, false).slice(4), ay = Math.abs(y);
      for (let i = side.length - 1; i > 0; i--) { const [a, b] = [side[i], side[i - 1]]; if (ay >= a[0] && ay <= b[0]) return a[1] + (b[1] - a[1]) * (ay - a[0]) / (b[0] - a[0]); }
      return Infinity;
    };

    // the wing: chord at the side of the fuselage from the area, a straight trailing edge inboard (jets), its
    // leading edge swept; low (jets) or on top (turboprops, the RJ)
    const WG = sp.wg, half = S / 2, tipC = WG ? WG[3] : (sp.A / S) * 2 * sp.taper / (1 + sp.taper), sideC = (sp.A / S) * 2 / (1 + sp.taper) * (prop ? 1 : 1.08);
    const sweepLE = Math.atan(Math.tan(sp.sw * R) + (sideC - tipC) / (4 * half)), xMain = sp.gx ? x0 - sp.gx[1] : x0 - sp.main * L0;
    const xLEside = xMain + sideC * (prop ? 0.72 : 0.68), ySide = Rr * 0.85;
    const yk = WG ? WG[4] : prop ? ySide : half * 0.36, xTEin = xLEside - sideC;
    // (the trailing edge: straight across inboard to the kink, then on to the tip's chord; the 747's as drawn: the
    // leading edge straight from the root to the tip, the trailing edge swept a little to its kink and on to the tip)
    const lead = WG ? (y) => x0 - (WG[0] + (WG[2] - WG[0]) * clamp((y - ySide) / (half - ySide), 0, 1)) : (y) => xLEside - Math.max(0, y - ySide) * Math.tan(sweepLE);
    const trail = WG ? (y) => x0 - (y <= yk ? WG[0] + WG[1] + (WG[5] - WG[0] - WG[1]) * clamp((y - ySide) / (yk - ySide), 0, 1) : WG[5] + (WG[2] + WG[3] - WG[5]) * (y - yk) / (half - yk))
      : (y) => (y <= yk ? xTEin : xTEin + ((lead(half) - tipC) - xTEin) * ((y - yk) / (half - yk)));
    const chord = (y) => (prop ? sideC + (tipC - sideC) * clamp((y - ySide) / (half - ySide), 0, 1) : lead(y) - trail(y));
    // (wf, measured: the wing's upper and lower outline on the front view per span station [y, top, bottom], metres over
    // the centre line, standing at a usual weight; the chord line and thickness from them, as the airfoil has its top
    // 0.5 and its bottom 0.36 of the thickness off the chord line)
    const WF = sp.wf, wfAt = (y) => { let i = 1; while (i < WF.length - 1 && WF[i][0] < y) i++; const [a, b] = [WF[i - 1], WF[i]], k = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
    const tW = (y) => { const [a, b] = wfAt(y); return (a - b) / 0.86; };
    const zW = WF ? wfAt(ySide)[0] - 0.5 * tW(ySide) : sp.high ? Rz * 1.04 : -Rz * 0.56, dihT = Math.tan(sp.dih * R);
    const zAt = WF ? (y) => wfAt(y)[0] - 0.5 * tW(y) : (y) => zW + Math.max(0, y - ySide) * dihT, tc = WF ? tW : (y) => (0.15 - 0.05 * (y / half)) * chord(y);
    // (a wing tip fence: the wing ends in the fence's middle plane, tf/2 inside the span, so its end lies inside the fence)
    const tf = sp.tip === "fence" ? clamp(0.05 * tipC, 0.06, 0.2) : 0, yEnd = half - tf / 2;
    // (in detail the ailerons are the wing's trailing edge from yA to yB: the wing ends at 78 % of its chord there)
    const yA = Math.max(yk + 0.6, half * 0.72), yB = half * 0.96, ail = hi && yB - yA > 1;
    // (and the measured outline's stations, where no other lies within 0.8 m)
    const wfY = (lo) => (WF ? WF.map((q) => q[0]).filter((y) => y > ySide + 0.8 && y < half - 0.8 && (!lo || (y > yk + 3 && y < half - 3))) : []);
    let wy = !hi ? [0, yk, ...wfY(true).slice(0, 1), half] : [...new Set([0, ySide, yk, ...(ail ? [yA, yA + 0.02, yB - 0.02, yB] : prop ? [] : [half * 0.7]), half])].sort((a, b) => a - b);
    if (hi) wy = [...wy, ...wfY().filter((y) => wy.every((q) => Math.abs(q - y) > 0.8))].sort((a, b) => a - b);
    if (hi) wy = wy.map((y) => (y === half ? yEnd : y));
    const kc = (y) => (ail && y > yA + 0.01 && y < yB - 0.01 ? 0.78 : 1);
    const tipDy = sp.tip === "raked" && !WG ? half * 0.08 : 0;
    for (const s of [1, -1]) {
      const secs = wy.map((y) => { const yy = y === half ? half - tipDy : y, c = y === half && tipDy ? tipC * 1.5 : chord(yy); return [lead(yy), s * yy, zAt(yy), c * kc(yy), WF ? tc(yy) : (0.15 - 0.05 * (yy / half)) * c]; });
      if (tipDy) secs.push([lead(half - tipDy) - (tipC * 1.5) * 0.85 + 0.1, s * half, zAt(half) + 0.15, tipC * 0.35, tipC * 0.04]);
      // (with a tip device the wing's end stays open: the device starts on the same corners, or (a fence) round it)
      const dev = hi && sp.wl > 0 && ["fence", "sharklet", "blended", "canted", "at", "curved"].includes(sp.tip);
      surface(secs, 4, hi, false, (i, k) => [(hi ? AF_HI : AF_LO)[k]?.[0] ?? 0, i / secs.length, 0], null, !dev);
      // (its outline from above: from the fuselage's side out)
      if (s > 0) for (let j = 1; j + 1 <= secs.length - 1; j++) {
        const [a, b] = [secs[j], secs[j + 1]];
        both([[a[0], Math.abs(a[1])], [b[0], Math.abs(b[1])], [b[0] - b[3], Math.abs(b[1])], [a[0] - a[3], Math.abs(a[1])]]);
      }
      // wing tip devices (material 12): a sequence of segments out and up from the tip
      // (far out, a pixel or two, none)
      const t0 = secs[secs.length - 1], segs = hi ? tipDevice(sp, [t0[0], Math.abs(t0[1]), t0[2], t0[3], t0[4]], tf) : [];
      for (const seg of segs) {
        if (seg.vertical) { surface(seg.map((q) => [q[0], s * q[1], q[2], q[3], q[4]]), 12, hi, true, (i, k) => [(hi ? AF_HI : AF_LO)[k]?.[0] ?? 0, i, 0]); continue; }
        // (each section's thickness across the device's own span, so it keeps its thickness as it turns up)
        const dir = seg.map((q, i) => { const a = seg[Math.max(0, i - 1)], b = seg[Math.min(seg.length - 1, i + 1)], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dy, dz) || 1; return i === 0 && !seg.lower ? [0, 1] : [-dz / l, dy / l]; });
        surface(seg.map((q, i) => [q[0], s * q[1], q[2], q[3], q[4], [s * dir[i][0], dir[i][1]]]), 12, hi, false, (i, k) => [(hi ? AF_HI : AF_LO)[k]?.[0] ?? 0, i, 0]);
      }
      // the moving parts (detail): each panel between two spans, x0 its leading edge's share of the chord back from the
      // wing's, cc its chord's share, its thickness's share of the wing's there, dz its middle over the wing's; m, the
      // largest angle (degrees, trailing edge down positive), the slide (share of the chord), hinge at its leading edge or
      // (slats) its trailing edge
      const flaps = [];
      if (hi) {
        const panel = (y0, y1, x0, cc, th, dz, m, deg, slide, back = false) => {
          if (y1 - y0 < 0.4) return;
          // (on a measured wing, a panel each between its stations: straight, each about its own hinge, as the wing bends)
          const cut = WF ? wy.find((y) => y > y0 + 0.3 && y < y1 - 0.3) : null;
          if (cut) { panel(y0, cut - 0.05, x0, cc, th, dz, m, deg, slide, back); panel(cut + 0.05, y1, x0, cc, th, dz, m, deg, slide, back); return; }
          const sec = (y) => [lead(y) - x0 * chord(y), s * y, zAt(y) + dz * tc(y), cc * chord(y), th * tc(y)];
          const a = sec(y0), b = sec(y1), hx = back ? (p) => p[0] - p[3] : (p) => p[0];
          const o = [(hx(a) + hx(b)) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          let dx = hx(b) - hx(a), dy = b[1] - a[1], dzz = b[2] - a[2];
          const L = Math.hypot(dx, dy, dzz), k = (dy > 0 ? -1 : 1) * deg * R / L, sl = slide * chord((y0 + y1) / 2);
          surface([a, b], m, false, false, () => [dx * k, dy * k, dzz * k, sl], o);
          if (m === 14) flaps.push({ y0, y1, o, z: [dx * k, dy * k, dzz * k, sl] });
        };
        const f0 = ySide + 0.15, f1 = yA - 0.1;
        // (Fowler flaps, in two parts at the trailing edge's kink: lying in the wing, sliding out aft and down)
        for (const [y0, y1] of yk - f0 > 1 ? [[f0, yk - 0.05], [yk + 0.05, f1]] : [[f0, f1]]) panel(y0, y1, 0.7, 0.3, 0.3, -0.05, 14, sp.flapDeg, 0.3);
        if (ail) panel(yA + 0.02, yB - 0.02, 0.78, 0.22, 0.48, 0.05, 15, 18, 0);
        if (sp.slats) panel(ySide + 0.4, yB, 0, 0.14, 0.55, 0.1, 17, 22, 0.08, true);
        if (sp.spoil) for (const [y0, y1] of yk - f0 > 1.5 ? [[f0 + 0.2, yk - 0.1], [yk + 0.1, yA - 0.3]] : [[f0 + 0.2, yA - 0.3]]) panel(y0, y1, 0.56, 0.18, 0.08, 0.47, 16, 50, 0);
      }
      // flap track fairings under the wing (detail); the part behind the trailing edge goes aft and down with the flap
      // over it (14.2, see SURF_GLSL: fixed, it stood up through the flap set out and down behind the wing)
      if (hi && !prop) for (const f of (S > 45 ? [0.22, 0.42, 0.6, 0.76] : [0.25, 0.48, 0.7])) {
        const y = half * f, xe = lead(y) - chord(y), z = zAt(y) - tc(y) * 0.3, len = chord(y) * 0.55, rr = Math.min(Math.max(0.12, chord(y) * 0.045), tc(y) * (WF ? 0.34 : 0.4));
        const ps = [0, 0.3, 0.75, 1], fp = flaps.find((q) => y > q.y0 - 0.3 && y < q.y1 + 0.3);
        loft(ps.map((t) => ring(xe + chord(y) * 0.28 - len * t, rr * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)) ** 0.6, z - rr * 0.6 * Math.sin(Math.PI * t), rr * 1.2 * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)) ** 0.6, 6, s * y)), fp ? 14.2 : 4,
          fp ? { o: fp.o, z: (i) => (ps[i] > 0.5 ? fp.z : [0, 0, 0, 0]) } : { z: () => [0.5, 0.5, 0] });
      }
    }

    // the tail: fin from the fuselage's top over the tail cone (paint: chord and height shares), tailplane low at the
    // back, on top of the fin (T-tail) or high on it (ATR)
    // (the 747's as drawn: its root's leading edge and chord, its tip's, its top)
    const FN = sp.fin || (sp.finE && [L - sp.finE[0], sp.finE[1], L - sp.finE[2], sp.finE[3], sp.finE[4]]), finTop = FN ? FN[4] : sp.H - sp.hb - Rz, xmFin = FN ? FN[0] : L - lt * (sp.tail === "T" ? 0.92 : 0.86);
    const finRootZ = sp.trijet ? topAt(xmFin) + sp.engT.d * 0.75 : topAt(xmFin + 1.0) - 0.2;
    const finH = Math.max(1.2, finTop - finRootZ), finC = FN ? FN[1] : finH * (sp.finCk ?? (sp.tail === "T" ? 1.15 : sp.fam === "atr" || sp.fam === "dh8" ? 1.05 : 1.12)) * (L < 20 ? 1.1 : 1);
    const finTip = FN ? FN[3] : finC * (sp.tail === "T" ? 0.62 : 0.36), finSw = FN ? FN[2] - FN[0] : Math.tan(sp.finSw * R) * finH;
    const xFinLE = x0 - xmFin, finT = Math.max(0.1, finC * 0.1);
    // (in detail the rudder is the fin's rear 30 % from hR0 to hR1 of its height (above the MD-11's engine, the ATR's
    // tailplane, under a T-tail's): material 20, turning about its hinge line through a_o, the line's lean aft in a_z.z,
    // painted as the fin by its chord and height shares, see SURF_GLSL)
    const RC = 0.7, hR0 = sp.trijet ? 0.32 : sp.tail === "cross" ? 0.47 : 0.04, hR1 = sp.tail === "T" ? 0.94 : 0.97, rud = hi && finH > 1.5;
    const kF = (h) => (rud && h > hR0 - 1e-6 && h < hR1 + 1e-6 ? RC : 1);
    const fh = !hi ? [0, 1] : rud ? [...new Set([0, hR0 - 0.02, hR0, 0.35, 0.7, hR1, hR1 + 0.02, 1])].filter((h) => h >= 0 && h <= 1).sort((a, b) => a - b) : [0, 0.35, 0.7, 1];
    const finAt = (h) => [xFinLE - finSw * h, 0, finRootZ + finH * h, finC + (finTip - finC) * h, finT * (1 - 0.4 * h)];
    const finSecs = fh.map((h) => { const q = finAt(h); q[3] *= kF(h); return q; });
    surface(finSecs, 1, hi, true, (i, k) => [((hi ? AF_HI : AF_LO)[k]?.[0] ?? 0.5) * kF(fh[i]), fh[i], 0]);
    if (rud) {
      const rs = [hR0, hR1].map((h) => { const q = finAt(h); return [q[0] - RC * q[3], 0, q[2], (1 - RC) * q[3], q[4] * 0.6]; });
      const lean = (rs[0][0] - rs[1][0]) / (rs[1][2] - rs[0][2]);
      surface(rs, 20, true, true, (i, k) => [RC + (1 - RC) * (AF_HI[k]?.[0] ?? 0.5), [hR0, hR1][i], lean], [(rs[0][0] + rs[1][0]) / 2, 0, (rs[0][2] + rs[1][2]) / 2]);
    }
    if (sp.dorsal) {
      const dl = finC * sp.dorsal * 1.2, dh = finH * 0.22, ds = hi ? [0, 0.5, 1] : [0, 1];
      surface(ds.map((t) => [xFinLE + dl * (1 - t) - finSw * 0.02, 0, finRootZ + dh * t * 0.9, dl * (1 - t) + finC * 0.4 * t + 0.3, finT * 0.8]), 1, hi, true, (i, k) => [0, 0, 9]);
    }
    const tpHalf = sp.tpS / 2, tpC = finC * (sp.tail === "T" ? 0.62 : 0.72), tpSw = Math.tan((sp.tail === "T" ? 28 : sp.fam === "atr" || sp.fam === "dh8" ? 8 : 33) * R);
    let tpX, tpZ;
    if (sp.tail === "T") { tpX = xFinLE - finSw + finTip * 0.05; tpZ = finRootZ + finH - 0.05; }
    else if (sp.tail === "cross") { tpX = xFinLE - finSw * 0.42 - 0.1; tpZ = finRootZ + finH * 0.42; }
    else if (sp.tpE) { tpX = x0 - (L - sp.tpE[0]); tpZ = Rz * sp.tpE[1]; }
    else { tpX = x0 - (L - lt * 0.72); tpZ = sec(L - lt * 0.6)[1] + 0.1; }
    for (const s of [1, -1]) {
      const TP = sp.tp, tAt = (y) => {
        // (the 747's as drawn: from its root at the fuselage's side to its tip, 7 degrees of dihedral)
        if (TP) { const u = (y - TP[5]) / (tpHalf - TP[5]), c = TP[1] + (TP[3] - TP[1]) * u; return [x0 - (TP[0] + (TP[2] - TP[0]) * u), s * y, TP[4] + (y - TP[5]) * Math.tan((sp.tpDih ?? 7) * R), c, c * 0.1]; }
        const t = (y - 0.05) / (tpHalf - 0.05), c = tpC * (1 - 0.6 * t); return [tpX - y * tpSw, s * y, tpZ + (sp.tail === "conv" ? y * Math.tan(6 * R) : 0), c, c * 0.1];
      };
      // (in detail the elevator is the tailplane's rear 30 % from the fuselage's side (a T-tail's fin) out: material 19,
      // turning about its hinge line, up for the nose up, see SURF_GLSL)
      const yE0 = sp.tail === "conv" ? Math.min(tpHalf * 0.8, fusW(x0 - (tAt(0.05)[0] - tpC / 2)) + 0.05) : finT * 0.6 + 0.05, elev = hi && tpHalf - yE0 > 0.8;
      const kE = (y) => (elev && y > yE0 - 1e-6 ? RC : 1);
      const ys = !hi ? [0.05, tpHalf] : [...new Set([0.05, ...(elev && yE0 - 0.02 > 0.06 ? [yE0 - 0.02, yE0] : []), 0.05 + (tpHalf - 0.05) * 0.3, tpHalf])].sort((a, b) => a - b);
      const tsec = ys.map((y) => { const q = tAt(y); q[3] *= kE(y); return q; });
      surface(tsec, 4, hi);
      if (elev) {
        const es = [yE0, tpHalf].map((y) => { const q = tAt(y); return [q[0] - RC * q[3], q[1], q[2], (1 - RC) * q[3], q[4] * 0.6]; });
        const [a, b] = es, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], k = (dy > 0 ? -1 : 1) * 20 * R / Math.hypot(dx, dy, dz);
        surface(es, 19, true, false, () => [dx * k, dy * k, dz * k, 0], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
      }
      if (s > 0) {
        const tsec = [tAt(0.05), tAt(tpHalf)];
        // (from the fuselage's side, or the fin's for a T-tail)
        const xa = tsec[0][0], y0 = sp.tail === "conv" ? Math.min(tpHalf * 0.8, fusW(x0 - (xa - tpC / 2))) : 0.1, k0 = (y0 - 0.05) / (tpHalf - 0.05), c0 = tpC * (1 - 0.6 * k0), b = tsec[tsec.length - 1];
        if (TP) { const u = (y0 - TP[5]) / (tpHalf - TP[5]), xl = x0 - (TP[0] + (TP[2] - TP[0]) * u), c = TP[1] + (TP[3] - TP[1]) * u; both([[xl, y0], [b[0], tpHalf], [b[0] - b[3], tpHalf], [xl - c, y0]]); }
        else both([[tpX - y0 * tpSw, y0], [b[0], tpHalf], [b[0] - b[3], tpHalf], [tpX - y0 * tpSw - c0, y0]]);
      }
    }

    // the engines: nacelles under the wings, on the rear fuselage, in the fin (MD-11), or turboprops
    const E = sp.engT, en = hi ? 18 : 6;
    function nacelle(xf, y, z, eT) {
      const d = eT.d, l = eT.l, flat = eT.flat || 0, shp = flat ? (a) => [1, Math.cos(a) < 0 ? flat : 1] : null;
      const cw = hi ? [[0.2, 0.36], [0.0, 0.43], [0.02, 0.48], [0.1, 0.5], [0.35, 0.5], [0.7, 0.45], [1, eT.core ? 0.38 : 0.33]] : [[0, 0.47], [1, 0.42]];
      loft(cw.map(([u, r]) => ring(xf - u * l, r * d, z, r * d, en, y, u < 0.5 ? shp : null)), 3,
        { z: (i, k) => [cw[i][0], k < 0 ? 0 : angleOf(en)(k), i === 0 ? -1 : eT.chev && hi ? 2 : 0], out: (i, k, p) => [0, p[1] - y, p[2] - z].map((q) => (i === 0 ? -q : q)), cap0: 2, cap1: hi ? -1 : 11 });
      // the spinner in the fan, then the core and its plug behind the cowl
      if (hi) loft([0, 0.5, 1].map((t) => ring(xf - 0.2 * l - 0.05 + d * 0.12 * (1 - t), d * 0.13 * Math.sqrt(t) + 0.01, z, d * 0.13 * Math.sqrt(t) + 0.01, 8, y)), 6);
      const core = eT.core ? [[1, 0.3], [1 + eT.core / l * 0.5, 0.27], [1 + eT.core / l, 0.2], [1 + eT.core / l + 0.001, 0.13], [1 + (eT.core + d * 0.35) / l, 0.01]]
        : [[1, 0.31], [1.02, 0.22], [1 + d * 0.25 / l, 0.01]];
      if (hi) loft(core.map(([u, r]) => ring(xf - u * l, r * d, z, r * d, 12, y)), 11, { z: (i) => [core[i][0], 0, 0] });
      // (a jet's reverser: the sleeve slides aft by 16 % of the cowl's length, the cascades under it dark)
      if (hi && sp.rev) {
        const rAt = (u) => { for (let i = 1; i < cw.length; i++) if (u <= cw[i][0]) return cw[i - 1][1] + (cw[i][1] - cw[i - 1][1]) * (u - cw[i - 1][0]) / (cw[i][0] - cw[i - 1][0]); return cw.at(-1)[1]; };
        const sl = 0.16 * l, us = [0.45, 0.6, 0.78];
        loft([0.45, 0.45 + sl / l].map((u) => ring(xf - u * l, rAt(u) * d * 1.006, z, rAt(u) * d * 1.006, en, y)), 2, { z: () => [0.5, 0, 0] });
        loft(us.map((u) => ring(xf - u * l, rAt(u) * d * 1.014, z, rAt(u) * d * 1.014, en, y)), 18, { o: [sl, 0, 0], z: (i, k) => [us[i], k < 0 ? 0 : angleOf(en)(k), 0], out: (i, k, p) => [0, p[1] - y, p[2] - z] });
      }
      return { d, l };
    }
    const yMainDefault = sp.gy ? sp.gy[0] : Math.max(Rr * 0.95, S * 0.085);
    let mainY = yMainDefault, mainTop = zW;
    if (sp.eng === "wing") for (const f of sp.ey) for (const s of [1, -1]) {
      const y = f * half, high = sp.high, fwd = sp.efwd ?? (sp.fam === "b737" ? (E.flat === 0.9 ? 0.75 : 0.62) : 0.55), j = sp.ey.indexOf(f);
      // (the 747's inlets and heights as drawn)
      const xf = sp.ex ? x0 - sp.ex[j] : sp.exm ? xMain + sp.exm : lead(y) + E.l * fwd + (sp.fam === "b737" ? 0.3 : 0), zt = zAt(y) - tc(y) * 0.45;
      // (eg: the nacelle's lowest point over the ground as the maker prints it, standing at a usual weight: the axis that
      // far plus the cowl's largest radius under it (a flattened inlet's, or the reverser's sleeve just behind it))
      const z = sp.eg?.[j] != null ? -(Rz + sp.hb) + sp.eg[j] + E.d * Math.max(0.5 * (E.flat || 1), 0.493)
        : sp.ez ? sp.ez[j] : high ? zt - E.d * 0.55 : sp.fam === "b737" ? zt - E.d * 0.42 : zt - E.d * 0.58 - 0.12;
      nacelle(xf, s * y, z, E);
      if (s > 0 && xf > lead(y)) both([[lead(Math.max(0, y - E.d / 2)), y - E.d / 2], [xf, y - E.d * 0.38], [xf, y + E.d * 0.38], [lead(y + E.d / 2), y + E.d / 2]]);
      // the pylon from the nacelle's top to under the wing
      const pc = E.l * (sp.fam === "b737" ? 0.9 : 1.0), pt = Math.max(0.15, E.d * 0.1);
      if (hi) surface([[xf - E.l * 0.15, s * y, z + E.d * 0.3], [lead(y) + 0.2, s * y, zt + tc(y) * 0.2]].map(([x, yy, zz], i) => [x, yy, zz, i ? chord(y) * 0.55 : pc, pt]), 4, hi, true);
    }
    if (sp.eng === "rear") for (const s of [1, -1]) {
      let xm = L - lt * 0.98 + E.l * 0.1, rz = sec(xm)[1] + sec(xm)[2] * 0.3, y = s * (sec(xm)[0] + E.d * 0.55 + 0.12), xf = x0 - xm + E.l * 0.45;
      if (sp.ex) { xf = x0 - sp.ex[0]; xm = sp.ex[0] + E.l * 0.45; rz = sp.ez[0]; y = s * sp.ery; }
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
      const j = sp.ey.indexOf(f), y = f * half, xf = sp.ex ? x0 - sp.ex[j] : lead(y) + E.d * 1.15, z = sp.ez ? sp.ez[j] : zW - E.d * 0.28;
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
    // the 747 and A380 more legs under the fuselage). Each leg swings up about its hinge at the top (a_o) as the
    // aircraft retracts it, its axis and angle in the paint's coordinates (fold): the nose gear forward, the wing gear
    // inward into the belly, the body gear and the Dash 8's (into its nacelles) aft; see the model shader
    const ground = -(Rz + sp.hb), wr = sp.wd ? sp.wd / 2 : clamp(sp.D * 0.155, 0.28, 0.66), ww = wr * 0.75, Q = Math.PI / 2;
    // (a bogie's tilt in degrees, toe up (the front wheels higher) positive: in flight with the gear down and as it is
    // stowed, sp.tilt, the body gear's sp.tiltB; packed for GEAR_GLSL)
    // (a stowing tilt over 45 degrees turns with the leg as it folds: 90 lays a bogie folding aft flat in its bay)
    const tiltOf = (body) => { const [a, b] = (body ? sp.tiltB ?? sp.tilt : sp.tilt) || [0, 0]; return Math.round(a) + 50 + 100 * (Math.round(b) + 100); };
    // a leg: the strut, a door on its outer side (a strut door: o the side it faces, its share of the leg), the wheels;
    // four or six on a bogie that tilts about its pivot at the strut's foot
    const bellyZ = (xm, y) => { const [w, zc, hh] = sec(xm), k = clamp(Math.abs(y) / w, 0, 0.97); return Math.min(zc - hh * Math.sqrt(1 - k * k), bfUnder(xm, y)) - 0.03; };
    const jet = !prop && sp.kind !== "prop";
    // (a jet's leg hinged high enough that its wheels, folded (and drawn in by 0.84, see GEAR_GLSL), lie inside the
    // belly: the bays' doors close over them, nothing hangs out)
    const stowNeed = (x, y, top, n, r, fold, flat = false) => {
      const rmax = n <= 2 || flat ? 1 : n === 4 ? 2.1 : 3.2, side = n === 1 ? ww / 2 : ww * 1.12 + 0.07;
      const len = top - (ground + r), k = 0.84, inward = Math.abs(fold[0]) > 0.1;
      const xs = inward ? x : x + (fold[1] < 0 ? 1 : -1) * k * len, ys = inward ? Math.max(0, Math.abs(y) - k * len) + r : Math.abs(y) + side;
      return bellyZ(x0 - xs, ys) + k * (inward ? side : r * rmax) + 0.1;
    };
    const stowTop = (x, y, top, n, r, fold, flat = false) => {
      if (!jet) return top;
      for (let it = 0; it < 5; it++) { const need = stowNeed(x, y, top, n, r, fold, flat); if (need <= top + 0.01) break; top = need; }
      return top;
    };
    // (the wing's upper skin over (x, y) as the mesh has it, the airfoil's top between its corners; none off the wing)
    const AFU = AF_HI.slice(0, 5);
    const upperAt = (x, y) => {
      const c = chord(y), u = (lead(y) - x) / c;
      if (!(u >= 0 && u <= 1)) return Infinity;
      let i = 1; while (i < AFU.length - 1 && AFU[i][0] > u) i++;
      const [a, b] = [AFU[i - 1], AFU[i]];
      return zAt(y) + (a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0])) * tc(y);
    };
    // (a wing leg's hinge in the wing box, under its upper skin: down, its top and its strut door's under the skin
    // there; folded, the leg lies across to the fuselage at the hinge's height, 0.1 m thick each way. Hinged that low
    // its wheels would stow under the belly and short of it: the part of the leg inside the fuselage moves up by the
    // hinge's drop L and in by 0.84 L as it folds (L packed in a_z.w, see GEAR_GLSL), so the wheels lie in the bay
    // where the high hinge put them and nothing shows through the wing. Hinged above the skin, as before, the top of the
    // leg and its light strut door stood out of the wing's upper side)
    const wingCap = (x, y, sw) => {
      let cap = Infinity;
      for (const dx of [-sw / 2, 0, sw / 2]) cap = Math.min(cap, upperAt(x + dx, Math.abs(y) + 0.16) - 0.06);
      for (let yy = 0; yy <= Math.abs(y) + 0.1; yy += 0.1) for (const dx of [-0.12, 0.12]) cap = Math.min(cap, upperAt(x + dx, yy) - 0.16);
      return cap;
    };
    const smooth = (a, b, t) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    const liftW = (l) => 10050 + 20000 * Math.round(Math.max(0, l) * 100);
    const legs = (x, y, top0, n, r, fold, { tilt = 0, sdoor = 0, sw = 0.9, steer = false, cap = Infinity, aft = false } = {}) => {
      let top = stowTop(x, y, top0, n, r, fold, tilt > 0 && Math.abs(Math.floor(tilt / 100) - 100) > 45), L = 0, d0 = 0, d1 = 0;
      if (top > cap) {
        L = top - cap; top = cap;
        // (the folded leg enters the fuselage where its side is at the hinge's height; it rises from just inside it)
        const [w, zc, hh] = sec(x0 - x), kz = clamp((top - zc) / hh, -1, 1);
        d0 = (Math.abs(y) - w * Math.sqrt(1 - kz * kz)) / 0.84 + 0.25; d1 = d0 + 0.35;
      }
      const hinge = [x, y, top], len = top - (ground + r);
      const lz = (p) => (L > 0 ? [...fold, liftW(L * smooth(d0, d1, top - p[2]))] : fold);
      // (the strut and its door in pieces at d0 and d1, so that only the part inside the fuselage rises)
      const cuts = (za, zb) => [za, ...(L > 0 ? [top - d1, top - d0].filter((q) => q > za + 0.01 && q < zb - 0.01) : []), zb];
      const zl = cuts(ground + r, top);
      for (let i = 0; i + 1 < zl.length; i++) box([x - 0.1, y - 0.1, zl[i]], [x + 0.1, y + 0.1, zl[i + 1]], 8, hinge, lz);
      if (sdoor) {
        const o = Math.sign(sdoor), zd = cuts(top - len * Math.abs(sdoor), top);
        for (let i = 0; i + 1 < zd.length; i++) box([x - sw / 2, y + o * 0.12, zd[i]], [x + sw / 2, y + o * 0.16, zd[i + 1]], 8.06, hinge, lz);
      }
      const rows = n <= 2 ? [0] : n === 4 ? [-1.1, 1.1] : [-2.2, 0, 2.2], bog = rows.length > 1;
      const bm = bog ? 8.2 + clamp(len, 0, 9.9) * 0.002 : steer ? 8.3 : 8, bo = bog ? [x, y, ground + r] : hinge;
      const bz = bog ? [...fold, tilt + 20000 * Math.round(Math.max(0, L) * 100)] : L > 0 ? [...fold, liftW(L)] : fold;
      // (a steered leg: the axle across under the strut and the torque links behind it turn with the wheels)
      if (steer) { box([x - 0.06, y - ww * 0.75 - 0.07, ground + r - 0.06], [x + 0.06, y + ww * 0.75 + 0.07, ground + r + 0.06], 8.3, hinge, fold); box([x - r * 0.9, y - 0.05, ground + r + 0.05], [x - 0.08, y + 0.05, ground + r + r * 0.9], 8.3, hinge, fold); }
      if (bog) box([x - r * (rows.length + 0.2), y - 0.07, ground + r - 0.07], [x + r * (rows.length + 0.2), y + 0.07, ground + r + 0.07], bm, bo, bz);
      // (a steered rear axle's wheels: flagged by 5e6 in a_z.w, see GEAR_GLSL)
      for (const dx of rows) for (const dy of n === 1 ? [0] : [-1, 1]) wheel([x + dx * r, y + dy * (ww * 0.62 + 0.07), ground + r], r, ww, bo, hi ? 10 : 6, aft && bog && dx < -2 ? [bz[0], bz[1], bz[2], bz[3] + 5e6] : bz, bm);
      return { len, top, half: bog ? r * (Math.abs(rows[0]) + 1.15) : r * 1.1, wy: ww * 1.3 + 0.14 };
    };
    // a door of a gear bay in the belly, from xm0 to xm1 metres back from the nose, hinged along y = yh, its free edge at
    // y = yf; opening down by `open` radians (the inside 8.1, the outside 8.15; closed it is not drawn)
    const door = (xm0, xm1, yh, yf, open = 1.45) => {
      const P = (xm, y) => [x0 - xm, y, bellyZ(xm, y)], xmM = (xm0 + xm1) / 2, hinge = [x0 - xmM, yh, bellyZ(xmM, yh)], ax = [-Math.sign(yf - yh) * open, 0, 0];
      const out = [P(xm0, yh), P(xm1, yh), P(xm1, yf), P(xm0, yf)];
      face(out, 8.15, [hinge[0], hinge[1], hinge[2] + 5], hinge, ax);
      face(out.map((q) => [q[0], q[1], q[2] + 0.05]), 8.1, [hinge[0], hinge[1], hinge[2] - 5], hinge, ax);
    };
    if (hi) {
      const xn = sp.gx ? x0 - sp.gx[0] : sp.ngx ? x0 - sp.ngx : x0 - Math.max(ln * 0.55, 2.0), nr = sp.nwd ? sp.nwd / 2 : wr * 0.72;
      // (the nose gear forward into its bay: the doors ahead of the strut open and close again, the aft ones ride on it)
      const N = legs(xn, 0, botAt(x0 - xn) + 0.1, 2, nr, [0, -Q, 0], { steer: true }), nxm = x0 - xn;
      if (jet) {
        box([xn - 0.16, -N.wy * 0.9, botAt(nxm) - Math.min(0.8, N.len * 0.4)], [xn - 0.12, N.wy * 0.9, botAt(nxm) + 0.02], 8.06, [xn, 0, N.top], [0, -Q, 0]);
        for (const s of [1, -1]) door(nxm - N.len - nr * 1.2, nxm - N.len * 0.42, s * N.wy, s * 0.02);
      }
      const mx = xMain;
      for (const s of [1, -1]) {
        const msw = Math.min(1.1, wr * 1.6);
        const M = legs(mx, s * mainY, mainTop, sp.wheels, wr, sp.fam === "dh8" ? [0, Q, 0] : [-s * Q * (sp.sponson ? 0.6 : 1), 0, 0],
          { tilt: tiltOf(0), sdoor: jet ? s * 0.72 : 0, sw: msw, cap: jet && !sp.high ? wingCap(mx, mainY, msw) : Infinity, aft: sp.aftSt?.[2] === "main" });
        // (a wide body's wheel well in the belly: doors hinged near the keel, over the stowed bogie)
        if (jet && sp.wheels >= 4) { const xm = x0 - mx, yo = clamp(mainY - M.len + wr * 1.5, 0.8, Rr * 0.85); door(xm - M.half - 0.3, xm + M.half + 0.3, s * 0.2, s * yo); }
      }
      // (the 747's body gear 3.07 m behind the wing gear, 3.84 m apart: as drawn; folding aft into the belly)
      if (sp.body) sp.body.forEach((n, j) => {
        const bx = sp.gx ? x0 - sp.gx[2] : mx + (sp.fam === "a380" ? -2.8 : -1.5), by = sp.gy ? sp.gy[1] : Rr * 0.36;
        for (const s of n === 2 ? [0] : [1, -1]) {
          const B = legs(bx, s * by, -Rz * 0.7, n, wr, [0, Q, 0], { tilt: tiltOf(1), aft: sp.aftSt?.[2] === "body" }), xm = x0 - bx;
          // (the door's hinge on the belly, under the fuselage's widest part: further out it stood on the side, above
          // the wing's root, and swung out under it)
          const yh = Math.min(Math.abs(s * by) + B.wy * 0.6 + 0.2, sec(xm)[0] * 0.8);
          for (const d of n === 2 ? [1, -1] : [s]) door(xm, xm + B.len + B.half + 0.4, d * yh, d * Math.min(yh - 0.4, Math.max(0.15, Math.abs(s * by) - B.wy * 0.6 - 0.2)));
        }
      });
    }
    return { dx: -xMain, dz: -ground };
  }
  // the wing tip devices: segments of [leading edge x, y, z, chord, thickness], from the tip section t0 [x, y, z, chord,
  // thickness]: each starts on the wing's end section itself (its chord and thickness), so the two share their corners
  // and nothing of the wing's end shows or lies in the device's faces (the end's flat cap flickered through them). A
  // fence is a vertical plate tf thick round the wing's end: an arrowhead from the leading edge to its two tips behind
  // the trailing edge (the A380's from 1.15 m under the chord line to 1.2 m over it, its aft point 1.12 m behind the
  // trailing edge, Airbus AC A380 2-2-0 and 2-3-0)
  function tipDevice(sp, t0, tf = 0) {
    const [x, y, z, c, t] = t0, h = sp.wl || 0, ss = [];
    const up = (pts) => pts.map(([dx, dy, dz, k], i) => [x + dx, y + dy, z + dz, c * k, i === 0 && dx === 0 && dy === 0 && dz === 0 ? t : c * k * 0.08]);
    if (!h) return ss;
    switch (sp.tip) {
      case "fence": {
        const lo = h * (sp.fam === "a380" ? 0.49 : 0.4), hiF = h - lo, aft = c * 1.28, mid = t * 0.6, lean = h * 0.04;
        const f = [[x - aft + c * 0.17, y + lean * 0.7, z - lo, c * 0.17, 0.02], [x + 0.05, y, z - mid, c * 1.28 + 0.05, tf], [x + 0.05, y, z + mid, c * 1.28 + 0.05, tf], [x - aft + c * 0.2, y + lean, z + hiF, c * 0.2, 0.02]];
        f.vertical = true; ss.push(f); break;
      }
      case "sharklet": ss.push(up([[0, 0, 0, 1], [-c * 0.35, h * 0.12, h * 0.25, 0.62], [-c * 0.7, h * 0.18, h * 0.6, 0.42], [-c * 1.15, h * 0.2, h, 0.25]])); break;
      case "blended": case "canted": {
        const cant = sp.tip === "canted" ? 0.18 : 0.12;
        ss.push(up([[0, 0, 0, 1], [-c * 0.25, h * 0.14, h * 0.2, 0.6], [-c * 0.55, h * (cant + 0.08), h * 0.55, 0.42], [-c * 0.95, h * (cant + 0.1), h, 0.24]])); break;
      }
      case "at": { const lower = up([[-c * 0.1, 0, 0, 0.7], [-c * 0.45, h * 0.12, -h * 0.38, 0.28]]); lower.lower = true; ss.push(up([[0, 0, 0, 1], [-c * 0.3, h * 0.12, h * 0.25, 0.55], [-c * 1.0, h * 0.18, h, 0.22]]), lower); break; }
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
      if ((v[i * 7 + 6] > 7.5 && v[i * 7 + 6] < 8.5 || v[i * 7 + 6] > 13.5 && v[i * 7 + 6] < 17.5 || v[i * 7 + 6] > 18.5 && v[i * 7 + 6] < 20.5) && extra[i]) extra[i] = [extra[i][0] + dx, extra[i][1], extra[i][2] + dz];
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
/* ---------- the landing gear's motion (material 8, see legs() in geometry), for the vertex shaders of the map and the
   hangar page. g: the gear's state, 0 up to 1 down, linear in time over the sequence, plus 2 while it is coming up;
   air: 0 on the ground to 1 in the air (the bogies tilt once off the ground). The parts (a_m): 8 a leg (strut, small
   wheels), 8.06 a door fixed to a leg (its outside painted), 8.1 and 8.15 a door of the bay (inside and outside) that
   opens and closes again, 8.3 the nose wheels, axle and torque links (turned by the steering about the strut), 8.2 + 0.002 x
   the leg's length a bogie (beam and wheels: tilts about its pivot a_o, then
   folds with the leg about the hinge above it). A leg folds about its hinge a_o by its axis times angle (a_z.xyz); a
   door opens about its hinge line a_o by a_z.xyz; a bogie's tilt in flight and as stowed (degrees, packed) is in a_z.w.
   Coming up: the doors open (the first 13 % of the time), the legs fold in with an easing in and out, the doors close
   (the last 14 %). Going down: the doors open, the legs fall free (speeding up as they drop, the dampers slowing the
   last part), the doors close again ---------- */
/* ---------- the wing's moving parts and the reversers (materials 14 to 18, see airliner() in geometry), for the vertex
   shaders: s.x the flaps' share (0 to 1) plus 2 x the slats' share in fiftieths, s.y the spoilers (1 the ground spoilers
   up, 0.4 the speed brake) plus 2 x the elevator in fiftieths (-1 to 1, nose up positive), s.z the ailerons (-1 to 1,
   rolling right positive), s.w the reversers (0 stowed to 1) plus 2 x the rudder in fiftieths (-1 to 1, nose right
   positive). 19 an elevator (as an aileron, both up for the nose up, 20 degrees), 20 the rudder (about the fin's hinge
   line through a_o, leaning aft by a_z.z, 25 degrees; a_z keeps the fin's paint coordinates).
   A panel turns about its hinge line through a_o (a_z.xyz: the line's direction, pointing to the right, times the
   largest angle; a positive angle puts the trailing edge down) and slides by a_z.w metres: 14 a flap (aft and down, then
   turning down; not drawn retracted, it lies in the wing; 14.2 a flap track fairing, its corners behind the wing
   moving with its flap, drawn always), 15 an aileron (the wing's trailing edge out there; the left
   one down rolling right), 16 a spoiler (up; the ones on the wing whose aileron is up rise a little in a roll; not drawn
   closed), 17 a slat (forward and drooping), 18 a reverser's sleeve (aft by a_o.x) ---------- */
export const SURF_GLSL = `
void surfMove(inout vec3 p, inout vec3 n, inout float m, vec3 o, vec4 z, vec4 s) {
  float hs = floor(s.x * 0.5 + 0.001), sl = hs / 50.0, fl = s.x - 2.0 * hs;
  float he = floor(s.y * 0.5 + 0.001), el = he / 50.0, spo = s.y - 2.0 * he;
  float hr = floor(s.w * 0.5 + 0.001), ru = hr / 50.0, rv = s.w - 2.0 * hr;
  int k = int(m + 0.5);
  if (k == 18) { p.x -= o.x * rv; m = 3.0; return; }
  if (k == 20) { vec3 rx = normalize(vec3(-z.z, 0.0, 1.0)); p = o + gearRot(p - o, rx, ru * 0.44); n = gearRot(n, rx, ru * 0.44); m = 1.0; return; }
  float fa = length(z.xyz), side = o.y > 0.0 ? 1.0 : -1.0, an = 0.0;
  vec3 ax = fa > 1e-5 ? z.xyz / fa : vec3(0.0, -1.0, 0.0), mv = vec3(0.0);
  if (k == 14) { if (fl < 0.003) { if (m > 14.1) { m = 4.0; return; } p = o; return; } an = fa * fl * fl; mv = vec3(-z.w * min(1.0, fl * 1.5), 0.0, -0.15 * z.w * fl); }
  else if (k == 15) an = fa * side * s.z;
  else if (k == 19) an = -fa * el;
  else if (k == 16) { float sp = max(spo, max(0.0, -side * s.z) * 0.4); if (sp < 0.003) { p = o; return; } an = -fa * sp; }
  else if (k == 17) { if (sl < 0.003) { p = o; return; } an = -fa * sl; mv = vec3(z.w * sl, 0.0, -0.4 * z.w * sl); }
  p = o + gearRot(p - o, ax, an) + mv; n = gearRot(n, ax, an);
  m = 4.0;
}`;
export const GEAR_GLSL = `
vec3 gearRot(vec3 d, vec3 ax, float an) { float c = cos(an), s = sin(an); return d * c + cross(ax, d) * s + ax * dot(ax, d) * (1.0 - c); }
void gearMove(inout vec3 p, inout vec3 n, inout float m, vec3 o, vec4 z, float g, float air, float steer) {
  // (air: the share off the ground plus 2 x a steered rear axle's angle in tenths of a degree, left positive; z.w over
  // 4.5e6: a wheel of that axle, the rest of z.w as below)
  float ha = floor(air * 0.5 + 0.001), aft = ha * 0.0017453293;
  air -= 2.0 * ha;
  bool sa = z.w > 4.5e6;
  float zw = sa ? z.w - 5e6 : z.w;
  bool up = g > 1.5;
  float t = up ? 3.0 - g : g, fold, door;
  if (up) { fold = smoothstep(0.14, 0.86, t); door = smoothstep(0.0, 0.13, t) * (1.0 - smoothstep(0.86, 1.0, t)); }
  else {
    float s = clamp((t - 0.12) / 0.5, 0.0, 1.0);
    fold = 1.0 - (s < 0.8 ? 0.85 * (s / 0.8) * (s / 0.8) : 0.85 + 0.15 * sin((s - 0.8) / 0.2 * 1.5707963));
    door = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.78, 0.98, t));
  }
  float k = m - 8.0;
  if (k > 0.08 && k < 0.18) {
    // (a door of the bay: closed it is the fuselage's own skin, so not drawn)
    float fa = length(z.xyz);
    if (door < 0.004 || fa < 1e-4) { p = o; return; }
    vec3 ax = z.xyz / fa; p = o + gearRot(p - o, ax, fa * door); n = gearRot(n, ax, fa * door);
    m = k > 0.13 ? 13.0 : 8.0;
    return;
  }
  vec3 h = o;
  // (the nose wheels, their axle and torque links: turned about the strut by the steering angle, radians, left positive)
  if (k > 0.27) {
    float c = cos(steer), s = sin(steer);
    vec2 q = p.xy - o.xy; p.xy = o.xy + vec2(c * q.x - s * q.y, s * q.x + c * q.y); n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
    k = 0.0;
  }
  else if (k > 0.18) {
    // (a bogie: tilted about its pivot in the air, level on the ground; to its stowing angle as the gear comes up and
    // back to its flying one once down; a stowing angle over 45 degrees (a bogie laid flat as its leg folds aft) turns
    // with the leg. z.w: degrees + 50, the stowing one's + 100 times 100)
    // (a steered rear axle's wheels turn about the axle's middle, 2.2 wheel radii behind the pivot (o.z, the pivot's
    // height over the ground, is the radius))
    if (sa) {
      vec2 c = vec2(o.x - 2.2 * o.z, o.y), q = p.xy - c; float ca = cos(aft), sn = sin(aft);
      p.xy = c + vec2(ca * q.x - sn * q.y, sn * q.x + ca * q.y); n.xy = vec2(ca * n.x - sn * n.y, sn * n.x + ca * n.y);
    }
    float tw = mod(zw, 20000.0), ta = mod(tw, 100.0) - 50.0, ts = floor(tw / 100.0 + 0.001) - 100.0;
    float tl = -0.017453293 * air * mix(ta, ts, abs(ts) > 45.0 ? fold : up ? smoothstep(0.0, 0.14, t) : 1.0 - smoothstep(0.6, 0.78, t));
    p = o + gearRot(p - o, vec3(0.0, 1.0, 0.0), tl); n = gearRot(n, vec3(0.0, 1.0, 0.0), tl);
    h = o + vec3(0.0, 0.0, (k - 0.2) / 0.002);
  }
  m = k > 0.04 && k < 0.08 ? 13.0 : 8.0;
  float fa = length(z.xyz);
  if (fa < 1e-4) { p = mix(p, h, fold); return; }
  vec3 ax = z.xyz / fa;
  // (and a little in toward the hinge as it folds, so the stowed wheels sit inside the bay)
  p = h + gearRot((p - h) * mix(1.0, 0.84, fold), ax, fa * fold); n = gearRot(n, ax, fa * fold);
  // (a wing leg hinged in the wing box: its part inside the fuselage moves up and in to the bay as it folds, by
  // z.w / 20000 cm up and 0.84 of it in)
  p += vec3(0.0, 0.84 * ax.x, 1.0) * (floor(zw / 20000.0 + 0.0001) * 0.01 * smoothstep(0.5, 1.0, fold));
}`;
export const PAINT_GLSL = `
// a pane's signed distance (metres, positive inside) from the distance to its nearest side (a) and to its top or bottom
// (b), its corners rounded by r
float rpane(float a, float b, float r) {
  if (a < r && b < r) return r - length(vec2(r - a, r - b));
  return min(a, b);
}
uniform highp sampler2D u_pal;
vec4 T(int row, int i) { return texelFetch(u_pal, ivec2(i, row), 0); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// how much of a pixel lies past an edge (d: signed distance, w: its change per pixel)
float cov(float d, float w) { return clamp(0.5 + d / max(w, 1e-6), 0.0, 1.0); }
#ifndef FAR
vec3 tailPaint(int lv, float u, float h, vec3 icol) {
  vec4 A = T(lv, 5);
  vec3 a = A.r < -0.5 ? icol : A.rgb;
  float fu = fwidth(u) + 1e-4, fh = fwidth(h) + 1e-4;
  // (a fin a few pixels high: its main colour)
  if (fh > 0.15) return a;
  vec4 B = T(lv, 6), C = T(lv, 7), D = T(lv, 8);
  vec3 b = B.r < -0.5 ? a : B.rgb;
  int p = int(A.a + 0.5);
  vec3 c = a;
  if (p == 1) c = mix(a, b, cov(C.a - abs(h - B.a), fh));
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
    c = mix(a, b, step(0.5, fract(h * B.a * 0.5 + 0.25)));
  } else if (p == 8) {
    // a tricolour band low on the fin (B, C, D side by side)
    float k = cov(B.a - h + 0.02, fh) * cov(h - 0.02, fh);
    vec3 t3 = u < 0.33 ? b : u < 0.66 ? C.rgb : D.rgb;
    c = mix(a, t3, k * cov(0.85 - u, fu));
  }
  return c;
}
// the fuselage: xm metres back from the nose, phi the angle from the top, surf 2 a small aircraft's (no windows
// painted); 4 and more the 747's, its height in it (hz, metres over the centre line: its cockpit windows by height)
vec3 bodyPaint(int lv, int mr, float xm, float phi, float surf, vec3 icol, out float glass) {
  glass = 0.0;
  float hz = -99.0;
  if (surf > 3.5) { hz = (surf - 4.0) * 40.0 - 10.0; surf = 0.0; }
  vec4 G = T(mr, 0);
  float L = G.x, xn = xm / max(L, 1.0), hgt = surf > 0.5 && surf < 1.5 ? 1.0 : cos(phi), ap = abs(phi);
  float fx = fwidth(xm) + 1e-4, fp = fwidth(phi) + 1e-4, fh = fwidth(hgt) + 1e-4;
  vec4 T0 = T(lv, 0), T1 = T(lv, 1);
  // (far out, two metres a pixel and more, a plane is a few dozen pixels: its top and belly colours only)
  if (fx > 2.0) return mix(T0.rgb, T1.rgb, step(hgt, T0.a));
  vec4 T2 = T(lv, 2), T3 = T(lv, 3), T4 = T(lv, 4), T15 = T(lv, 15);
  vec3 c = T0.rgb;
  // the belly, its line rising toward the nose
  c = mix(c, T1.rgb, cov(T0.a + T1.a * (0.5 - xn) - hgt, fh));
  // stripes over the whole fuselage (Condor)
  if (T15.z > 0.5) c = mix(c, T2.rgb, step(0.5, fract(hgt * T15.z * 0.5 + 0.25)));
  // cheatlines
  if (T2.a > -5.0 && T15.z < 0.5) { float y = T2.a + T4.w * (xn - T4.z); c = mix(c, T2.rgb, cov(T4.x - abs(hgt - y), fh) * cov(xn - T4.z, fx / L)); }
  if (T3.a > -5.0) { float y = T3.a; c = mix(c, T3.rgb, cov(T4.y - abs(hgt - y), fh) * cov(xn - T(lv, 10).a, fx / L)); }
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
  // (far out, from 60 cm a pixel, the windows would hardly show: the paint only; the windows' rows have faded by
  // then, the cockpit's windows fade out up to it)
  if (surf > 1.5 || fx > 0.6) return c;
  // the cabin's windows and doors (a row of dark panes, a band far out; none on a freighter), in a colour that reads
  // on the paint: dark glass on light paint, light on dark
  vec3 body = c;
  vec3 dark = vec3(0.06, 0.08, 0.11), light = vec3(0.62, 0.68, 0.76), gl = lum(body) < 0.33 ? light : dark;
  vec4 W1 = T(mr, 1), W2 = T(mr, 2), W3 = T(mr, 3);
  bool cargo = T15.w > 0.5 || T(mr, 13).w > 0.5;
  float pitch = W3.x, ww = W3.y;
  // the doors: their outlines, and the windows kept clear of them
  // (only close up: from 35 cm a pixel they are gone)
  float doorK = 0.0, gap = 1.0, upGap = 1.0;
  if (fx < 0.35) {
  vec4 D1 = T(mr, 4), D2 = T(mr, 5), D3 = T(mr, 6), UD = T(mr, 7), EX = T(mr, 8);
  float dw = D3.x * 0.5, dph = D3.z, dpc = D3.y;
  // (the A380's by height, W3.z 3: the main doors' middle in metres over the centre line (T12.y), the upper doors'
  // half height (T15.w), the windows kept 0.75 m clear of the doors' sides as drawn)
  float dzm = T(mr, 12).y, uh = T(mr, 15).w, gm = W3.z > 2.5 ? 0.75 : 0.35;
  for (int i = 0; i < 8; i++) {
    float dx = i < 4 ? D1[i] : D2[i - 4];
    if (dx <= 0.0 || surf > 0.5) continue;
    if (cargo && i > 0) continue;
    float ex = abs(xm - dx), ey = dzm != 0.0 && hz > -90.0 ? abs(hz - dzm) / G.w : abs(ap - dpc);
    float inside = max(ex - dw, ey * G.w - dph * G.w);
    doorK = max(doorK, cov(0.035 - abs(inside + 0.02), max(fx, fp * G.w)));
    gap = min(gap, cov(ex - dw - gm, fx));
  }
  if (D3.w > 0.0 && surf < 0.5) {
    float ex = abs(xm - D3.w), ey = abs(ap - (dpc + 0.12));
    float inside = max(ex - 1.7, ey * G.w - 1.55);
    doorK = max(doorK, cov(0.05 - abs(inside + 0.03), max(fx, fp * G.w)));
  }
  for (int i = 0; i < 3; i++) {
    float dx = UD[i];
    if (dx <= 0.0 || cargo) continue;
    // (the 747's upper deck exit by height, UD.w its middle's height)
    float ex = abs(xm - dx), ey = hz > -90.0 ? abs(hz - UD.w) / G.w : abs(ap - UD.w);
    float inside = max(ex - dw, ey * G.w - (uh > 0.0 ? uh : dph * G.w * 0.8));
    doorK = max(doorK, cov(0.035 - abs(inside + 0.02), max(fx, fp * G.w)));
    upGap = min(upGap, cov(ex - dw - gm, fx));
  }
  // the over-wing exits: smaller outlines in the row
  for (int i = 0; i < 2; i++) {
    float dx = EX[i];
    if (dx <= 0.0 || surf > 0.5 || cargo) continue;
    float ex = abs(xm - dx), ey = abs(ap - W1.z);
    float inside = max(ex - 0.26, ey * G.w - 0.5);
    doorK = max(doorK, cov(0.03 - abs(inside + 0.015), max(fx, fp * G.w)));
  }
  }
  // (far out the thin outlines would twinkle: they fade out from 12 cm a pixel)
  float det = 1.0 - smoothstep(0.12, 0.35, fx);
  c = mix(c, mix(body, gl, 0.55), doorK * 0.9 * det);
  // the rows: the main deck's, the A380's upper deck, the 747's two by height
  if (!cargo) for (int r = 0; r < 2; r++) {
    vec4 Wr = r == 0 ? W1 : W2;
    // (the 747's rows by height, W3.z 2: Wr.z the row's middle and Wr.w its half height in metres)
    bool hrow = W3.z > 1.5 && hz > -90.0;
    float vc = hrow ? hz : ap, fv = hrow ? fwidth(hz) + 1e-4 : fp;
    if (surf > 0.5 || Wr.y <= Wr.x) continue;
    // (W3.z 3: Wr.x and Wr.y the first and last panes' middles, so both are whole)
    float e0 = W3.z > 2.5 ? 0.5 * pitch : 0.0;
    float rowK = cov(xm - Wr.x + e0, fx) * cov(Wr.y + e0 - xm, fx) * (r == 0 ? gap : upGap);
    float hpx = (Wr.w * 2.0) / fv;     // (the row's height in pixels)
    float vy = (vc - Wr.z) / Wr.w;     // (-1..1 across the row)
    float ppx = pitch / fx;            // (the windows' spacing in pixels)
    // the panes: rounded, ww of the spacing wide
    float q = fract((xm - Wr.x) / pitch + 0.5) - 0.5;
    float Rw = hrow ? 1.0 : G.w;
    float hw = ww * 0.5, rx = abs(q) * pitch / (Rw * Wr.w), ry = abs(vy), rr = hw * pitch / (Rw * Wr.w);
    vec2 e = vec2(max(rx - rr + 0.45, 0.0), max(ry - 0.55, 0.0));
    float sdf = (length(e) - 0.45) * Rw * Wr.w;   // (metres, negative inside)
    float pane = cov(-sdf, max(fx, fv * Rw)) * rowK;
    // far out the panes become one band, as dark as they are on average, and fade when it is thinner than a pixel
    float band = cov(1.0 - abs(vy), fv / Wr.w) * rowK * ww * 0.9;
    float k = mix(band, pane, smoothstep(2.5, 6.0, ppx)) * smoothstep(0.35, 1.2, hpx) * (1.0 - smoothstep(0.45, 0.6, fx));
    c = mix(c, gl, k);
    glass = max(glass, k);
  }
  // the cockpit's windows: the windscreen (two panes over the nose, a post between them), one or two side windows
  // behind it, thin frames between them (A350: in a dark mask). The 747's by height
  vec4 C0 = T(mr, 9), C1 = T(mr, 10), C2 = T(mr, 11), C3 = T(mr, 12);
  bool deckNose = C3.w > 0.5;
  if (surf < 0.5 && (!deckNose || hz > -90.0)) {
    // (the 747's: heights in metres, Rv 1; across, the metres a radian round its cockpit)
    float hc = deckNose ? hz : cos(phi), R = deckNose ? 1.0 : G.w, Rl = deckNose ? W3.w : G.w;
    float fw = max(fx, max(fp * Rl, fwidth(hc) * R)) * 0.85;
    vec4 C4 = T(mr, 14), C5 = T(mr, 15);
    float hb = C1.x + C1.y * (xm - C0.y), ht = C1.z + C1.w * (xm - C0.y);
    // (the posts lean aft toward the top: each edge's place along the length at this height in the band)
    float tb = clamp((hc - hb) / max(C3.x - hb, 0.05), 0.0, 1.0);
    float xf = C0.x + C4.x * tb, xt = C0.y + C4.y * tb, x1 = C0.z + C4.z * tb, x2 = C0.w + C4.w * tb;
    float post = C2.y * 0.5, rad = C5.x;
    // (the windscreen's lower edge sags in its middle: the 787's curve)
    float sag = C5.z * sin(3.14159 * clamp((xm - xf) / max(xt - xf, 0.01), 0.0, 1.0));
    float dB = (hc - hb) * R, dBf = (hc - hb + sag) * R;
    // (signed distances in metres, positive inside, each pane's corners rounded)
    float front = rpane(min(min(xm - xf, xt - xm - post), min((ap - C2.z) * Rl, (C2.x - ap) * Rl)), min(dBf, (C3.x - hc) * R), rad);
    float side1 = rpane(min(xm - xt - post, x1 - xm - post), min(dB, (ht - hc) * R), rad);
    float drop = C2.w * clamp((xm - x1) / max(x2 - x1, 0.01), 0.0, 1.0);
    float side2 = rpane(min(xm - x1 - post, x2 - xm), min(dB, (ht - drop - hc) * R), rad);
    if (C0.w <= C0.z + 0.01) side2 = -1.0;
    float inside = max(front, max(side1, side2));
    float closeK = 1.0 - smoothstep(0.35, 0.6, fx);
    float cp = cov(inside, fw) * closeK;
    // (the dark rim round each pane: the seal and the frame's edge)
    float rimK = (cov(inside + C5.y, fw) - cov(inside, fw)) * closeK;
    c = mix(c, vec3(0.11, 0.12, 0.14), rimK * 0.85);
    if (C3.z > 0.5) { float region = min(min(xm - C0.x + 0.25, C0.w - xm + 0.3), min(dB + 0.22, (C3.x + 0.05 - hc) * R)); c = mix(c, vec3(0.05, 0.06, 0.08), cov(region, fw)); }
    vec3 cg = lum(body) < 0.33 ? light : vec3(0.05, 0.07, 0.1);
    c = mix(c, cg, cp);
    glass = max(glass, cp);
  }
  return c;
}
#endif
// the light on a paint colour c: the sky from all round, a little cool (a white fuselage's shaded side 0.84 to 0.89, so it
// reads as white in the shade and not as grey paint beside the map's light ground; its belly 0.79 to 0.84) and the sun
// from the north-east and high, a little warm; then a soft shoulder from 0.85 so white in the sun stays just under one
// (no flat burnt patch) and colours below it keep their value
vec3 shoulder(vec3 x) { return mix(x, 0.85 + 0.15 * (1.0 - exp(-(x - 0.85) / 0.15)), step(0.85, x)); }
vec3 sunLit(vec3 c, vec3 N, out float d, out float sky) {
  vec3 L = normalize(vec3(0.45, 0.62, 0.68));
  d = max(dot(N, L), 0.0); sky = 0.5 + 0.5 * N.z;
  return c * (vec3(0.79, 0.81, 0.84) + 0.1 * sky + vec3(1.0, 0.96, 0.88) * 0.36 * d);
}
// far out: the fuselage's top and belly, its nose and the tail's colour on it, the fin's main colour, the engines'
// and winglets' colours; none of the windows or lines, no shine
vec3 farPaint(int m, vec4 z, int lv, vec3 icol, vec3 N) {
  float d, sky;
  vec3 c = vec3(0.8, 0.82, 0.85);
  vec4 A = T(lv, 5);
  vec3 tail = A.r < -0.5 ? icol : A.rgb;
  if (lv == 0 && T(int(z.w + 0.5), 13).z > 0.5) return shoulder(sunLit(vec3(0.5, 0.54, 0.57), N, d, sky));
  if (m == 0) {
    vec4 T0 = T(lv, 0), T1 = T(lv, 1), T11 = T(lv, 11), T12 = T(lv, 12);
    float hgt = z.z > 0.5 && z.z < 1.5 ? 1.0 : cos(z.y), xn = z.x / max(T(int(z.w + 0.5), 0).x, 1.0);
    c = hgt < T0.a ? T1.rgb : T0.rgb;
    if (T12.a > 0.0 && xn > T12.a + 0.1 * (1.0 - hgt)) c = T12.r < -0.5 ? icol : T12.rgb;
    if (T11.a > 0.0 && z.x < T11.a) c = T11.rgb;
  }
  else if (m == 1 || m == 12) c = tail;
  else if (m == 3) c = T(lv, 9).rgb;
  else if (m == 2 || m == 6 || m == 8 || m == 11) c = vec3(0.2, 0.22, 0.25);
  return shoulder(sunLit(c, N, d, sky));
}
// (FAR defined: the program for far out, below zoom 9, where each aircraft is a few dozen pixels: the plain paint
// only, a short shader)
#ifdef FAR
vec3 paint(int m, vec4 z, int lv, vec3 icol, vec3 N, out float gloss) { gloss = 0.0; return farPaint(m, z, lv, icol, N); }
#else
vec3 paint(int m, vec4 z, int lv, vec3 icol, vec3 N, out float gloss) {
  gloss = 0.0;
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
    // (chevrons: the nozzle's edge cut in teeth, the core showing between them)
    if (z.z > 1.5) { float t = fract(z.y * 1.9099), tooth = 0.07 * (1.0 - abs(2.0 * t - 1.0)); c = mix(c, vec3(0.3, 0.32, 0.35), cov(z.x - (1.0 - tooth), fwidth(z.x))); }
  }
  else if (m == 4) c = mil ? vec3(0.5, 0.54, 0.57) : vec3(0.8, 0.82, 0.85);
  else if (m == 6) c = vec3(0.16, 0.18, 0.2);
  else if (m == 8) c = vec3(0.24, 0.26, 0.29);
  // (the outside of a gear door: light grey, as most bellies)
  else if (m == 13) c = vec3(0.8, 0.81, 0.83);
  else if (m == 12 && mil) c = vec3(0.47, 0.51, 0.54);
  else if (m == 12) { vec4 Wl = T(lv, 10); c = Wl.r < -0.5 ? (T(lv, 5).r < -0.5 ? icol : T(lv, 5).rgb) : Wl.rgb; }
  else if (m == 11) c = vec3(0.56, 0.58, 0.61);   // (the core and plug: metal)
  gloss = glass > 0.5 ? 1.0 : m == 0 || m == 1 || m == 3 || m == 12 ? 0.4 : 0.15;
  float d, sky;
  vec3 lit = sunLit(c, N, d, sky);
  // the sky in the glass, and a little shine on the paint
  if (glass > 0.0) lit = mix(lit, lit + vec3(0.16, 0.2, 0.26) * sky, glass * 0.8);
  vec3 H = normalize(normalize(vec3(0.45, 0.62, 0.68)) + vec3(0.0, 0.0, 1.0));
  lit += vec3(1.0) * pow(max(dot(N, H), 0.0), 28.0) * 0.18 * gloss;
  return shoulder(lit);
}
#endif
`;

/* ---------- the cockpit frames for the fly-along view, per family: an SVG (viewBox 0 0 1600 900) of the view from
   the captain's seat, ahead: the window frames (the aircraft's middle, and with it the windscreen's middle post, right
   of the view's middle, the captain sitting left of it), the glareshield with the autopilot's panel, the main panel
   with its screens (or dials) where each family has them, the sidestick or the yoke, the pedestal with the thrust or
   power levers, and the overhead panel's edge. Returned with the spots where live values go: pfd, nd (and eicas or
   ecam), view (the open windscreen), each [x, y, w, h] in the viewBox's units. Drawn here from each family's layout;
   no photo or simulator art is traced, no logo drawn ---------- */
export function cockpit(family) {
  const F = COCKPITS[family] || COCKPITS.a320;
  return F(family);
}
const C = { frame: "#262B31", frame2: "#30363D", glare: "#15181C", panel: "#3B424A", panel2: "#343A41", edge: "#4D555E", screen: "#05070A", knob: "#9AA1A9", lever: "#C9CDD2" };
const P = (pts) => "M" + pts.map((p) => p.map((v) => Math.round(v)).join(" ")).join(" L") + " Z";
// one cockpit from its numbers:
//   cx      the aircraft's middle (the middle post) in the view; top: the windscreen's upper edge over it, topS at the
//           sides; glare: the glareshield's edge (the windscreen's lower edge); posts: per side the window posts
//           [x at the bottom, x at the top, width], from the middle out (left side negative offsets from cx)
//   screens [x, y, w, h] each; dials: round instruments [x, y, r]; stick: "side" or "yoke"; levers: how many on the
//           pedestal; mcp: the autopilot panel's width on the glareshield; sill: the side windows' sill height
function build(id, o) {
  const { cx = 1000, top = 120, topS = 175, glare = 560, posts = [], screens = [], dials = [], stick = "yoke", levers = 2, mcp = 520, panelTop = 600, sill = 600, overhead = true, wingRoot = false, centrePost = 26 } = o;
  const g = [];
  const defs = `<defs><linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.panel}"/><stop offset="1" stop-color="${C.panel2}"/></linearGradient>` +
    `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22272D"/><stop offset="1" stop-color="${C.glare}"/></linearGradient></defs>`;
  // the frame round the windows: the roof (the overhead panel's edge) and the window posts
  const roof = [[0, 0], [1600, 0], [1600, topS], [cx + (1600 - cx) * 0.55, top + (topS - top) * 0.35], [cx, top], [cx * 0.45, top + (topS - top) * 0.35], [0, topS]];
  g.push(`<path d="${P(roof)}" fill="${C.frame}"/>`);
  if (overhead) g.push(`<path d="${P([[0, 0], [1600, 0], [1600, topS * 0.5], [cx, top * 0.42], [0, topS * 0.5]])}" fill="#1D2126"/>`);
  if (wingRoot) g.push(`<path d="${P([[0, 0], [430, 0], [300, 70], [0, 130]])}" fill="#D9DCE0"/><path d="${P([[1600, 0], [1170, 0], [1300, 70], [1600, 130]])}" fill="#D9DCE0"/>`);
  // the middle post
  g.push(`<path d="${P([[cx - centrePost / 2, top - 4], [cx + centrePost / 2, top - 4], [cx + centrePost * 0.7, glare], [cx - centrePost * 0.7, glare]])}" fill="${C.frame}"/>`);
  for (const [xb, xt, w] of posts) {
    // (a post at an offset from the middle: negative to the captain's side; the far side's posts look narrower)
    const k = xb < 0 ? 1 : 0.7, ww = w * k;
    const yb = xb < 0 ? sill : glare + 10, yt = top + (topS - top) * Math.min(1, Math.abs(xt) / 900) - 6;
    g.push(`<path d="${P([[cx + xt - ww * 0.4, yt], [cx + xt + ww * 0.4, yt], [cx + xb + ww / 2, yb], [cx + xb - ww / 2, yb]])}" fill="${C.frame2}"/>`);
  }
  // the side walls below the side windows' sills
  g.push(`<path d="${P([[0, sill], [cx + (posts[0]?.[0] ?? -800), sill], [cx + (posts[0]?.[0] ?? -800), 900], [0, 900]])}" fill="${C.frame}"/>`);
  // the glareshield and the autopilot's panel on it, the main panel under it
  g.push(`<path d="${P([[0, glare - 10], [cx - 900, glare - 46], [cx + 700, glare - 46], [1600, glare - 10], [1600, panelTop], [0, panelTop]])}" fill="url(#${id}g)"/>`);
  g.push(`<rect x="${cx - mcp / 2}" y="${glare - 38}" width="${mcp}" height="30" rx="4" fill="#2A3037"/>`);
  for (let i = 0; i < 9; i++) g.push(`<circle cx="${cx - mcp / 2 + 30 + (i * (mcp - 60)) / 8}" cy="${glare - 23}" r="7" fill="${C.knob}"/>`);
  g.push(`<path d="${P([[0, panelTop], [1600, panelTop], [1600, 900], [0, 900]])}" fill="url(#${id}p)"/>`);
  for (const [x, y, w, h] of screens) g.push(`<rect x="${x - 7}" y="${y - 7}" width="${w + 14}" height="${h + 14}" rx="7" fill="${C.edge}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${C.screen}"/>`);
  for (const [x, y, r] of dials) g.push(`<circle cx="${x}" cy="${y}" r="${r + 6}" fill="${C.edge}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${C.screen}"/><circle cx="${x}" cy="${y}" r="${r * 0.12}" fill="${C.knob}"/>`);
  // the pedestal in the middle with the levers
  const pw = 150;
  g.push(`<path d="${P([[cx - pw - 40, 900], [cx - pw, panelTop + 200], [cx + pw, panelTop + 200], [cx + pw + 40, 900]])}" fill="${C.panel2}"/>`);
  for (let i = 0; i < levers; i++) {
    const x = cx - (levers - 1) * 26 + i * 52;
    g.push(`<rect x="${x - 7}" y="${panelTop + 220}" width="14" height="80" rx="3" fill="#1B1F24"/><rect x="${x - 20}" y="${panelTop + 208}" width="40" height="22" rx="6" fill="${i >= 2 && levers === 4 ? "#3E7CC0" : C.lever}"/>`);
  }
  // the captain's sidestick at the left console, or the yoke in front of the captain
  if (stick === "side") g.push(`<rect x="10" y="780" width="110" height="120" rx="16" fill="${C.panel2}"/><path d="M48 790 q8 -70 2 -100 h30 q-6 30 2 100 Z" fill="#1B1F24"/><rect x="44" y="672" width="40" height="28" rx="8" fill="#22272D"/>`);
  if (stick === "yoke") {
    const yx = 330, yy = 835;
    g.push(`<rect x="${yx - 26}" y="${yy + 20}" width="52" height="${900 - yy - 20}" fill="#22272D"/>`);
    g.push(`<path d="M${yx - 170} ${yy - 40} q0 60 40 60 h260 q40 0 40 -60 h-34 q0 26 -20 26 h-232 q-20 0 -20 -26 Z" fill="#1B1F24"/><rect x="${yx - 36}" y="${yy - 4}" width="72" height="40" rx="10" fill="#2A3037"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${defs}${g.join("")}</svg>`;
}
const COCKPITS = {
  // A320: six panes; the captain's PFD outboard, the ND inboard, the engine screen in the middle with the systems
  // screen under it, the first officer's ND and PFD; the sidestick at the left console; two thrust levers
  a320: (id) => {
    const s = [[140, 640, 170, 165], [330, 640, 170, 165], [915, 625, 170, 150], [915, 790, 170, 110], [1310, 640, 170, 165], [1500, 640, 170, 165]];
    return { svg: build(id, { cx: 1000, top: 120, topS: 190, glare: 560, posts: [[-830, -700, 70], [-1020, -930, 60], [560, 450, 60]], screens: s, stick: "side", levers: 2, mcp: 560 }),
      spots: { pfd: s[0], nd: s[1], ecam: s[2], view: [170, 130, 1400, 420] } };
  },
  // A330: as the A320, larger
  a330: (id) => {
    const s = [[130, 635, 180, 175], [325, 635, 180, 175], [910, 620, 180, 160], [910, 790, 180, 110], [1305, 635, 180, 175], [1500, 635, 180, 175]];
    return { svg: build(id, { cx: 1000, top: 112, topS: 185, glare: 560, posts: [[-840, -705, 74], [-1030, -940, 62], [560, 455, 62]], screens: s, stick: "side", levers: 2, mcp: 600 }),
      spots: { pfd: s[0], nd: s[1], ecam: s[2], view: [160, 120, 1420, 430] } };
  },
  // A350: six large screens in a row (the outer two the pilots' side screens), the windscreen taller, sidesticks
  a350: (id) => {
    const s = [[120, 625, 210, 230], [350, 625, 210, 230], [895, 625, 210, 230], [1380, 625, 210, 230]];
    return { svg: build(id, { cx: 1000, top: 100, topS: 165, glare: 555, posts: [[-850, -720, 80], [-1060, -980, 64], [575, 470, 64]], screens: s, stick: "side", levers: 2, mcp: 640 }),
      spots: { pfd: s[0], nd: s[1], ecam: s[2], view: [150, 110, 1440, 440] } };
  },
  // 737: six panes, square; PFD and ND a side, the engine screens in the middle one over the other; yoke
  b737: (id) => {
    const s = [[150, 640, 175, 160], [340, 640, 175, 160], [912, 625, 176, 150], [912, 790, 176, 110], [1290, 640, 175, 160], [1480, 640, 175, 160]];
    return { svg: build(id, { cx: 1000, top: 135, topS: 175, glare: 565, posts: [[-800, -720, 86], [-1000, -930, 70], [540, 470, 70]], screens: s, stick: "yoke", levers: 2, mcp: 600 }),
      spots: { pfd: s[0], nd: s[1], eicas: s[2], view: [200, 145, 1340, 410] } };
  },
  // 777: six panes; PFD and ND a side, the engine screen in the middle and the multi-function screen under it; yoke
  b777: (id) => {
    const s = [[130, 630, 190, 180], [335, 630, 190, 180], [905, 620, 190, 170], [905, 800, 190, 100], [1275, 630, 190, 180], [1480, 630, 190, 180]];
    return { svg: build(id, { cx: 1000, top: 118, topS: 178, glare: 560, posts: [[-820, -710, 90], [-1010, -940, 72], [550, 460, 72]], screens: s, stick: "yoke", levers: 2, mcp: 640 }),
      spots: { pfd: s[0], nd: s[1], eicas: s[2], view: [180, 128, 1380, 420] } };
  },
  // 787: four large panes (no second side window), five large screens; yoke
  b787: (id) => {
    const s = [[110, 625, 245, 215], [375, 625, 245, 215], [878, 625, 245, 215], [1385, 625, 245, 215]];
    return { svg: build(id, { cx: 1000, top: 104, topS: 160, glare: 555, posts: [[-870, -760, 92], [580, 485, 70]], screens: s, stick: "yoke", levers: 2, mcp: 640, centrePost: 18 }),
      spots: { pfd: s[0], nd: s[1], eicas: s[2], view: [140, 112, 1440, 440] } };
  },
  // E-jets and the A220: five screens in a row (PFD, MFD a side, the engine screen in the middle); yoke
  embraer: (id) => {
    const s = [[150, 635, 190, 210], [365, 635, 190, 210], [905, 635, 190, 210], [1235, 635, 190, 210], [1450, 635, 190, 210]];
    return { svg: build(id, { cx: 1000, top: 140, topS: 205, glare: 565, posts: [[-790, -690, 78], [580, 490, 64]], screens: s, stick: "yoke", levers: 2, mcp: 520, sill: 590 }),
      spots: { pfd: s[0], nd: s[1], eicas: s[2], view: [220, 150, 1300, 400] } };
  },
  // CRJ: a lower, narrower windscreen; PFD and MFD a side, two engine screens side by side in the middle; yoke
  crj: (id) => {
    const s = [[160, 650, 170, 165], [345, 650, 170, 165], [820, 650, 170, 165], [1010, 650, 170, 165], [1295, 650, 170, 165], [1480, 650, 170, 165]];
    return { svg: build(id, { cx: 1000, top: 165, topS: 225, glare: 575, panelTop: 610, posts: [[-770, -660, 82], [-960, -880, 66], [560, 470, 66]], screens: s, stick: "yoke", levers: 2, mcp: 500, sill: 585 }),
      spots: { pfd: s[0], nd: s[1], eicas: s[2], view: [240, 175, 1240, 395] } };
  },
  // Dash 8 Q400: a wide windscreen, five screens in a row; power and condition levers
  dash8: (id) => {
    const s = [[150, 640, 185, 185], [355, 640, 185, 185], [908, 640, 185, 185], [1255, 640, 185, 185], [1460, 640, 185, 185]];
    return { svg: build(id, { cx: 1000, top: 150, topS: 215, glare: 570, posts: [[-800, -700, 80], [-990, -910, 64], [560, 470, 64]], screens: s, stick: "yoke", levers: 4, mcp: 520, sill: 600 }),
      spots: { pfd: s[0], nd: s[1], ed: s[2], view: [210, 160, 1330, 405] } };
  },
  // ATR 72-600: as the Dash 8 with its own panes; power and condition levers
  atr: (id) => {
    const s = [[165, 645, 175, 175], [360, 645, 175, 175], [912, 645, 175, 175], [1265, 645, 175, 175], [1460, 645, 175, 175]];
    return { svg: build(id, { cx: 1000, top: 158, topS: 222, glare: 572, posts: [[-790, -690, 84], [-980, -905, 66], [555, 470, 66]], screens: s, stick: "yoke", levers: 4, mcp: 480, sill: 600 }),
      spots: { pfd: s[0], nd: s[1], ed: s[2], view: [220, 170, 1320, 395] } };
  },
  // a Cessna single: the wing's root over the doors, one wide windshield, the six round instruments, a yoke, the
  // throttle knob
  cessna: (id) => {
    const d = [[300, 670, 50], [425, 670, 50], [550, 670, 50], [300, 780, 50], [425, 780, 50], [550, 780, 50]];
    return { svg: build(id, { cx: 820, top: 60, topS: 110, glare: 590, panelTop: 615, posts: [[-760, -560, 70], [700, 520, 60]], dials: d, stick: "yoke", levers: 1, mcp: 0, sill: 560, overhead: false, wingRoot: true, centrePost: 10 }),
      spots: { pfd: [250, 620, 100, 100], nd: [500, 620, 100, 100], view: [90, 70, 1440, 500] } };
  },
};
