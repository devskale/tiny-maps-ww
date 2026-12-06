// Aircraft over the map, where the ADS-B receivers saw them a moment ago (relay/air.mjs, one URL: docs/aircraft.md).
// A reading every few seconds; in between each aircraft flies on along its track (dead reckoning): on round the turn
// it is in, faster or slower as it was getting, and a new reading is blended in over three seconds, never backwards.
// Near an airport an aircraft on a runway's line is put onto the runway (site/runways.mjs, from OpenStreetMap): down
// the 3 degree glide path, the flare, the touchdown, the roll-out down to taxiing speed; the take-off roll, rotation,
// lift-off and the climb out on the runway's heading. Drawn straight onto the map's WebGL canvas:
// - a model per type (A320 family, 737, E-jets, CRJ, turboprops with turning propellers, wide bodies, business jets,
//   small single and twin propeller planes, helicopters with their rotor) at its height above the ground, with its
//   airline's colour on the tail, the gear down near the ground, its shadow and, in 3D, a line down to it
// - from mid zoom its callsign as a badge, in the airline's colour
// Far out a model keeps a least size on screen, so a jet stays a jet and not a dot.

const R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600, EARTH = 40075016.686, G = 9.81;
// the globe as MapLibre draws it: the unit sphere (y to the north pole, z to 0 degrees east on the equator, x to 90
// degrees east), one unit the earth's radius RU; up: the height over the ground in those units
const RU = EARTH / (2 * Math.PI);
const sphere = (lon, lat, up) => { const a = lon * R, b = lat * R, k = (1 + up) * Math.cos(b); return [Math.sin(a) * k, Math.sin(b) * (1 + up), Math.cos(a) * k]; };
const ST = 20;   // floats per drawn instance (see INST)
// how many pixels long a model is at least, by its class from the relay (on the world map further out than zoom 6
// less, down to 60 % at 2: the whole globe is then only a few hundred pixels wide)
const MIN_PX = { S: 20, H: 22, R: 28, N: 32, W: 40 };
const farScale = (z) => Math.min(1, Math.max(0.6, 0.6 + (z - 2) * 0.1));
// the airlines' colours (by the callsign's first three letters), their livery's own: the tail, the badge over the map
// and the head of the aircraft's card. The text on them is white or ink, whichever reads (inkOn)
const AIRLINE = {
  AUA: "#C8102E", DLH: "#05164D", GEC: "#05164D", RYR: "#073590", RUK: "#073590", MAY: "#073590", LDM: "#D81E05", EZY: "#FF6600", EJU: "#FF6600", EZS: "#FF6600",
  EIN: "#006E4A", SHT: "#1B3A70", WZZ: "#C6007E", WMT: "#C6007E", WUK: "#C6007E", BAW: "#075AAA", AFR: "#002157", KLM: "#00A1DE", SWR: "#E2001A", EDW: "#E2001A", AEE: "#0B3E7B",
  TAP: "#C8102E", IBE: "#D7192D", VLG: "#FFCC00", SAS: "#000F4D", FIN: "#0B1560", LOT: "#1A3B73", CSA: "#B0001A", TRA: "#00D66C", TVF: "#00D66C",
  TVS: "#0071A4", THY: "#C70A0C", UAE: "#D71921", QTR: "#5C0632", ETD: "#BD8B13", EVA: "#00704A", ELY: "#003F87", CFG: "#FFCC00", SXS: "#FBB900",
  BTI: "#4F6B08", ROT: "#002B7F", ASL: "#1E3C78", CTN: "#00337F", ITY: "#0A3279", EWG: "#A6005B", OCN: "#13294B", BEL: "#B5121B", NOZ: "#D81939", NAX: "#D81939",
  ENT: "#B5121B", DAL: "#003268", UAL: "#002244", AAL: "#36495A", AIC: "#B5121B", CCA: "#B5121B", SIA: "#0A2E6E",
  ICE: "#003A70", AEA: "#0B2C5F", VOE: "#B00045", AHY: "#3A3A3A", MSR: "#002F6C", RJA: "#7A1F2B", KAL: "#1E5AA8", JAL: "#B5121B", ANA: "#13448F",
  SVA: "#00573F", GWI: "#A6005B", HOP: "#002157", CLH: "#05164D", DLA: "#05164D", WIF: "#9E1B32", NSZ: "#D81939", SBI: "#4F6B08", PGT: "#FDC400",
  ABY: "#B5121B", LGL: "#B5121B", KZR: "#4A2A6A", UZB: "#0068A8", FDB: "#0A4D8C", OAW: "#00337F", TOM: "#0076B6", EXS: "#B5121B", BBD: "#3A3A3A",
  // cargo: FedEx, DHL (its airlines: DHL Air UK, European Air Transport Leipzig, Aero Express, DHL Aviation), UPS
  FDX: "#4D148C", DHK: "#FFCC00", BCS: "#FFCC00", DAE: "#FFCC00", DHX: "#FFCC00", DHL: "#FFCC00", UPS: "#644117",
};
const NONE = "#556479";
// an airline's colour by a callsign (an airline's: three letters and a number), else the slate of no airline
export const airlineColour = (cs) => AIRLINE[/^[A-Z]{3}\d/.test(cs || "") ? cs.slice(0, 3) : ""] || NONE;
// the text on a colour: white where it reads at WCAG AA (4.5:1), else ink
export function inkOn(hex) {
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const n = parseInt(hex.slice(1), 16), L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return 1.05 / (L + 0.05) >= 4.5 ? "#FFFFFF" : "#0A121E";
}

/* ---------- the models: real dimensions per type (metres), built procedurally in geometry() ----------
   L length, S span, D fuselage diameter; eng: wing (n under the wings at the span shares ey), rear (two on the tail),
   prop (turboprops on the wings), nose (one propeller); ed, el the nacelle's diameter and length; tt T-tail; wl the
   winglets' height; sw the wings' sweep (degrees); hb the belly's height over the ground with the gear down; high a
   high wing; lof lift-off speed (m/s); props the propeller's blades, pd its diameter; fixed: the gear never folds */
const JET = (o) => ({ kind: "jet", eng: "wing", ey: [0.33], tt: false, wl: 0, sw: 25, ...o });
export const SPEC = {
  a319: JET({ cls: "N", L: 33.8, S: 35.8, D: 3.95, ed: 2.1, el: 4.6, ey: [0.32], wl: 2.4, hb: 1.9, lof: 68 }),
  a320: JET({ cls: "N", L: 37.6, S: 35.8, D: 3.95, ed: 2.1, el: 4.6, ey: [0.32], wl: 2.4, hb: 1.9, lof: 70 }),
  a321: JET({ cls: "N", L: 44.5, S: 35.8, D: 3.95, ed: 2.2, el: 4.8, ey: [0.32], wl: 2.4, hb: 1.9, lof: 75 }),
  b737: JET({ cls: "N", L: 33.6, S: 35.8, D: 3.76, ed: 2.0, el: 4.3, ey: [0.3], wl: 2.5, hb: 1.2, lof: 68 }),
  b738: JET({ cls: "N", L: 39.5, S: 35.8, D: 3.76, ed: 2.0, el: 4.4, ey: [0.3], wl: 2.5, hb: 1.2, lof: 73 }),
  b739: JET({ cls: "N", L: 42.1, S: 35.8, D: 3.76, ed: 2.0, el: 4.4, ey: [0.3], wl: 2.5, hb: 1.2, lof: 76 }),
  a220: JET({ cls: "N", L: 38.7, S: 35.1, D: 3.7, ed: 2.2, el: 4.9, ey: [0.31], hb: 1.6, lof: 66 }),
  e175: JET({ cls: "R", L: 31.7, S: 26.0, D: 3.0, ed: 1.6, el: 3.6, ey: [0.32], wl: 1.5, sw: 23, hb: 1.3, lof: 64 }),
  e190: JET({ cls: "R", L: 36.2, S: 28.7, D: 3.0, ed: 1.8, el: 4.0, ey: [0.32], wl: 1.5, sw: 23, hb: 1.4, lof: 66 }),
  e195: JET({ cls: "R", L: 38.7, S: 28.7, D: 3.0, ed: 1.8, el: 4.0, ey: [0.32], wl: 1.5, sw: 23, hb: 1.4, lof: 68 }),
  crj: JET({ cls: "R", L: 32.5, S: 23.2, D: 2.7, eng: "rear", ed: 1.4, el: 3.6, tt: true, wl: 1.2, sw: 26, hb: 1.0, lof: 70 }),
  f100: JET({ cls: "R", L: 35.5, S: 28.1, D: 3.3, eng: "rear", ed: 1.6, el: 4.5, tt: true, sw: 17, hb: 1.1, lof: 68 }),
  a332: JET({ cls: "W", L: 58.8, S: 60.3, D: 5.64, ed: 3.0, el: 6.6, ey: [0.34], wl: 2.7, sw: 30, hb: 2.6, lof: 80 }),
  a333: JET({ cls: "W", L: 63.7, S: 60.3, D: 5.64, ed: 3.0, el: 6.6, ey: [0.34], wl: 2.7, sw: 30, hb: 2.6, lof: 80 }),
  a359: JET({ cls: "W", L: 66.8, S: 64.75, D: 5.96, ed: 3.5, el: 7.0, ey: [0.33], wl: 1.6, sw: 31.9, hb: 2.7, lof: 82 }),
  a35k: JET({ cls: "W", L: 73.8, S: 64.75, D: 5.96, ed: 3.5, el: 7.0, ey: [0.33], wl: 1.6, sw: 31.9, hb: 2.7, lof: 85 }),
  b772: JET({ cls: "W", L: 63.7, S: 64.8, D: 6.2, ed: 3.9, el: 7.3, ey: [0.31], sw: 31.6, hb: 2.9, lof: 82 }),
  b77w: JET({ cls: "W", L: 73.9, S: 64.8, D: 6.2, ed: 3.9, el: 7.3, ey: [0.31], sw: 31.6, hb: 2.9, lof: 86 }),
  b788: JET({ cls: "W", L: 56.7, S: 60.1, D: 5.77, ed: 3.3, el: 7.0, ey: [0.32], sw: 32.2, hb: 2.6, lof: 78 }),
  b789: JET({ cls: "W", L: 62.8, S: 60.1, D: 5.77, ed: 3.3, el: 7.0, ey: [0.32], sw: 32.2, hb: 2.6, lof: 80 }),
  b78x: JET({ cls: "W", L: 68.3, S: 60.1, D: 5.77, ed: 3.3, el: 7.0, ey: [0.32], sw: 32.2, hb: 2.6, lof: 83 }),
  b763: JET({ cls: "W", L: 54.9, S: 47.6, D: 5.03, ed: 2.9, el: 6.2, ey: [0.33], wl: 3.4, sw: 31.5, hb: 2.3, lof: 78 }),
  b744: JET({ cls: "W", L: 70.7, S: 64.4, D: 6.5, ed: 2.7, el: 6.0, ey: [0.37, 0.66], wl: 1.8, sw: 37.5, hb: 2.9, hump: true, lof: 85 }),
  a343: JET({ cls: "W", L: 63.6, S: 60.3, D: 5.64, ed: 2.4, el: 5.6, ey: [0.34, 0.6], wl: 2.7, sw: 30, hb: 2.6, lof: 80 }),
  a388: JET({ cls: "W", L: 72.7, S: 79.75, D: 7.14, ed: 3.0, el: 6.8, ey: [0.32, 0.6], wl: 1.0, sw: 33.5, hb: 3.0, deck: true, lof: 85 }),
  bizS: JET({ cls: "S", L: 15.9, S: 16.3, D: 1.7, eng: "rear", ed: 0.9, el: 2.6, tt: true, wl: 0.8, sw: 20, hb: 0.7, lof: 55 }),
  bizM: JET({ cls: "S", L: 21.0, S: 19.6, D: 2.5, eng: "rear", ed: 1.3, el: 3.3, tt: true, wl: 1.0, sw: 25, hb: 0.8, lof: 60 }),
  bizL: JET({ cls: "S", L: 30.0, S: 30.0, D: 2.6, eng: "rear", ed: 1.5, el: 4.2, tt: true, wl: 1.8, sw: 33, hb: 1.0, lof: 65 }),
  dh8d: { kind: "prop", cls: "R", L: 32.8, S: 28.4, D: 2.69, eng: "prop", ey: [0.3], ed: 1.3, el: 6.5, tt: true, high: true, props: 6, pd: 4.1, sw: 3, hb: 1.0, lof: 62 },
  atr72: { kind: "prop", cls: "R", L: 27.2, S: 27.05, D: 2.8, eng: "prop", ey: [0.3], ed: 1.2, el: 5.2, tt: true, high: true, props: 6, pd: 3.93, sw: 2, hb: 0.6, lof: 58 },
  atr42: { kind: "prop", cls: "R", L: 22.7, S: 24.6, D: 2.8, eng: "prop", ey: [0.3], ed: 1.2, el: 4.8, tt: true, high: true, props: 6, pd: 3.93, sw: 2, hb: 0.6, lof: 55 },
  kingair: { kind: "prop", cls: "S", L: 14.2, S: 17.7, D: 1.6, eng: "prop", ey: [0.27], ed: 0.85, el: 3.8, tt: true, props: 4, pd: 2.4, sw: 3, hb: 0.6, lof: 50 },
  twin: { kind: "prop", cls: "S", L: 8.6, S: 13.4, D: 1.2, eng: "prop", ey: [0.27], ed: 0.65, el: 2.3, tt: true, props: 3, pd: 1.9, sw: 2, hb: 0.4, lof: 36 },
  c208: { kind: "single", cls: "S", L: 11.5, S: 15.9, D: 1.6, eng: "nose", high: true, props: 3, pd: 2.7, sw: 0, hb: 0.5, fixed: true, lof: 36 },
  c172: { kind: "single", cls: "S", L: 8.3, S: 11.0, D: 1.15, eng: "nose", high: true, props: 2, pd: 1.9, sw: 0, hb: 0.4, fixed: true, lof: 28 },
  pa28: { kind: "single", cls: "S", L: 7.3, S: 10.7, D: 1.15, eng: "nose", props: 2, pd: 1.9, sw: 0, hb: 0.35, fixed: true, lof: 28 },
  da40: { kind: "single", cls: "S", L: 8.1, S: 11.9, D: 1.15, eng: "nose", tt: true, props: 3, pd: 1.8, sw: 0, hb: 0.35, fixed: true, lof: 30 },
  pc12: { kind: "single", cls: "S", L: 14.4, S: 16.3, D: 1.6, eng: "nose", tt: true, props: 4, pd: 2.67, sw: 2, hb: 0.5, lof: 45 },
  tbm: { kind: "single", cls: "S", L: 10.7, S: 12.8, D: 1.4, eng: "nose", props: 4, pd: 2.3, sw: 2, hb: 0.45, lof: 42 },
  heliS: { kind: "heli", cls: "H", L: 10.2, S: 10.2, D: 1.6, rotor: 4, fixed: true, lof: 0 },
  heliM: { kind: "heli", cls: "H", L: 13.8, S: 13.8, D: 2.1, rotor: 5, fixed: true, lof: 0 },
};
// ICAO type codes to models (types not listed fall back by the relay's class)
const BY_TYPE = {};
for (const [id, list] of Object.entries({
  a319: "A318 A319 A19N", a320: "A320 A20N", a321: "A321 A21N B752 B753", b737: "B731 B732 B733 B734 B735 B736 B737 B37M",
  b738: "B738 B38M", b739: "B739 B39M B3XM", a220: "BCS1 BCS3", e175: "E170 E175 E75L E75S", e190: "E190 E290 RJ70 RJ85 RJ1H B461 B462 B463",
  e195: "E195 E295", crj: "CRJ1 CRJ2 CRJ7 CRJ9 CRJX E135 E145", f100: "F70 F100 MD81 MD82 MD83 MD87 MD88 MD90 B712 DC93",
  a332: "A332 A338 A306 A30B A310", a333: "A333 A339", a359: "A359", a35k: "A35K", b772: "B772 B77L MD11 DC10", b77w: "B773 B77W B778 B779",
  b788: "B788", b789: "B789", b78x: "B78X", b763: "B762 B763 B764", b744: "B741 B742 B743 B744 B748 B74S BLCF", a343: "A342 A343 A345 A346", a388: "A388",
  bizS: "C25A C25B C25C C25M C501 C510 C525 C550 C551 C55B C560 C56X C650 E50P E55P LJ31 LJ35 LJ40 LJ45 LJ55 LJ60 LJ70 LJ75 PC24 HDJT PRM1 BE40 H25B H25C SF50 EA50",
  bizM: "C680 C68A C700 C750 CL30 CL35 CL60 F2TH FA50 FA7X FA8X F900 FA6X G280 GALX E545 E550 GLF4 ASTR",
  bizL: "GLF5 GLF6 GLEX GL5T GL6T GL7T GLF7 G700 E35L",
  dh8d: "DH8D", atr72: "AT72 AT73 AT75 AT76", atr42: "AT43 AT44 AT45 AT46 DH8A DH8B DH8C SF34 D328 J328 SB20 L410 AN24 AN26",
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
  // (the Cessnas by their full code, C150 to C185: "C17" is the four-engined C-17 transport, no Cessna)
  if (/^(P28|PA2|C1[5-8]\d)/.test(t || "")) return /^C/.test(t) ? "c172" : "pa28";
  return BY_CLASS[cls] || "a320";
}

/* ---------- the motion (exported for scripts/test_air_motion.mjs: no DOM in here) ---------- */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => ((((a % 360) + 540) % 360) - 180);
const TAXI = 8;                         // m/s: rolled out, taxiing
const GS = Math.tan(3 * R), TCH = 15, TD = 400;   // the glide path: 3 degrees, over the threshold at 15 m, down 400 m on
// the height of a landing aircraft s metres past the threshold (before it: negative): the glide path, then the flare
// (a smooth curve from the path to the ground, level at touchdown), then on the ground
export function glide(s) {
  if (s <= 0) return TCH - s * GS;
  if (s >= TD) return 0;
  const u = s / TD;
  return (2 * u ** 3 - 3 * u * u + 1) * TCH + (u ** 3 - 2 * u * u + u) * (-TD * GS);
}
// the height of a departing aircraft d metres past its lift-off: the rotation's curve, then a steady climb
function climb(d, small) {
  const g = small ? 0.09 : 0.11, Dr = small ? 150 : 250;
  if (d <= 0) return 0;
  return d < Dr ? (g * d * d) / (2 * Dr) : g * (d - Dr / 2);
}
// the runways, ready for use: per airport flat metres around its middle, per runway both directions (from the end
// it starts at: unit vectors along and to the left, length, width, heading)
// aircraft on the ground along the taxiway network (site/ground.mjs, loaded with the runways; the checks set it)
let GROUND = null;
export function useGround(g) { GROUND = g; }

export function prepareRunways(list) {
  return (list || []).map((a) => {
    const kx = 111320 * Math.cos(a.lat * R), ky = 111320, dirs = [];
    const ap = { icao: a.icao, lat: a.lat, lon: a.lon, kx, ky, m: a.m, dirs };
    for (const [la1, lo1, la2, lo2, w, ref, e1 = 0, e2 = 0] of a.rw) {
      const A = [(lo1 - a.lon) * kx, (la1 - a.lat) * ky], B = [(lo2 - a.lon) * kx, (la2 - a.lat) * ky], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      // (pre: paving before the threshold it starts at, post: beyond the far end)
      for (const [P, Q, pre, post] of [[A, B, e1, e2], [B, A, e2, e1]]) {
        const ux = (Q[0] - P[0]) / L, uy = (Q[1] - P[1]) / L;
        dirs.push({ ap, ref, ax: P[0], ay: P[1], ux, uy, vx: -uy, vy: ux, L, w, pre, post, hd: (Math.atan2(ux, uy) / R + 360) % 360 });
      }
    }
    return ap;
  });
}

// a new aircraft's state
export function newPlane(hex) {
  return { hex, base: null, err: { at: -1e9, hDur: 3 }, old: null, free: null, pose: null, hdg: 0, pitch: 0, roll: 0, gear: 1,
    vz: 0, vh: 0, om: 0, aoaW: 0, fade: 0, miss: 0, slot: -1, rw: null, fol: null, near: null, spec: SPEC.a320, model: "a320" };
}

// where a reading puts an aircraft at a time T (seconds, the relay's clock): on along its track at most 25 s, round
// the turn it was in (for at most 10 s, at most 60 degrees), faster or slower as it was getting (15 s at most); a
// roll-out slows to taxiing speed, a take-off roll gathers speed. Returns place, height, heading and speed
export function predict(b, T, mode = null) {
  // (25 s on at most, coming to that limit gently: no stop from one frame to the next. On a runway's approach
  // ("app") on for two and a half minutes, still coming down: low on final the readings thin out, and an aircraft
  // there must fly on to the runway, not stand in the air until the next one)
  // (on the ground, not on a runway's roll: a few seconds on, easing to a stop. Ground readings are sparse and aircraft
  // there stop often: run on along a stale heading, one ended up on the grass beside a taxiway at FRA)
  const ground = !b.air && mode !== "out" && mode !== "to";
  const raw = Math.max(0, T - b.t0), dt = ground ? 5 * (1 - Math.exp(-raw / 5)) : mode === "app" ? Math.min(raw, 150) : raw < 18 ? raw : 18 + 7 * (1 - Math.exp(-(raw - 18) / 7));
  let acc = b.acc;
  if (mode === "out" && b.gs > TAXI) acc = Math.min(acc, b.air ? -1.2 : -1.5);
  if (!b.air && mode === "to") acc = Math.max(acc, 1.8);
  const lo = acc < 0 ? (b.air && mode !== "out" ? b.gs * 0.85 : Math.min(b.gs, TAXI)) : b.gs, hi = acc > 0 ? (b.air ? b.gs * 1.15 : Math.max(b.gs, 90)) : b.gs;
  const tt = b.om ? Math.min(dt, b.air ? 10 : 3, 60 / Math.abs(b.om)) : 0;
  const h = b.air ? Math.max(0, b.h + b.vr * (mode === "app" ? dt : Math.min(dt, 15))) : 0;
  const speed = (t) => clamp(b.gs + acc * Math.min(t, 15), lo, hi);
  let e = 0, n = 0;
  if (!b.om && !acc) { const d = b.gs * dt; e = d * Math.sin(b.trk * R); n = d * Math.cos(b.trk * R); }
  else {
    // (in eight steps, each at its middle's speed and heading: smooth in T, and close enough over 25 s)
    const N = 8, ds = dt / N;
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) * ds, v = speed(t), hd = (b.trk + b.om * Math.min(t, tt)) * R;
      e += v * Math.sin(hd) * ds; n += v * Math.cos(hd) * ds;
    }
  }
  const lat = b.lat + n / 111320, lon = b.lon + e / (111320 * Math.cos(b.lat * R));
  return { lat, lon, h, hdg: b.trk + b.om * tt, v: speed(dt) };
}

// a reading for an aircraft: its new base, the turn rate and the change of speed from the reading before, the error
// to where it is drawn (fading out, see advance), and whether it is on a runway's line
// (Tans: the answer's time, its rows' ages count back from it; T: now, both on the relay's clock)
export function ingest(p, row, Tans, T, nowMs, apts = []) {
  const [hex, cs, t, r, lat, lon, alt, gs, trk, vr, age, cls, st, ground, real] = row;
  const t0 = Tans - (age || 0), was = p.base;
  // (how old the real reading behind this row is: the relay moves an aircraft on along its way when its reading is
  // older than 15 s, the world's grid comes round every few minutes; an older relay sends no such column)
  const prevReal = p.real ?? 0;
  p.real = real ?? age ?? 0;
  // (the same reading again: compared with what came, not with the base the noise filter below made of it)
  if (was && Math.abs(was.t0 - t0) < 0.05 && was.rlat === lat && was.rlon === lon) return false;
  if (was && t0 < was.t0 - 0.05) return false;   // (older than the one it has: from a lagging source, left out)
  const air = alt != null;
  const b = { lat, lon, h: air ? Math.max(0, alt * FT - (ground || 0)) : 0, gs: (gs || 0) * KT, trk: trk ?? was?.trk ?? p.hdg ?? 0,
    vr: air ? ((vr || 0) * FT) / 60 : 0, t0, air, om: 0, acc: 0, rlat: lat, rlon: lon };
  // (on the ground: where it went since the last reading tells its course better than a track that may be stale)
  // (and standing, or barely moving, its heading stays as it was: a stale track or the scatter of positions is no turn)
  if (!air && was && !was.air) {
    const de = (lon - was.lon) * 111320 * Math.cos(lat * R), dn = (lat - was.lat) * 111320;
    if (b.gs > 3 && Math.hypot(de, dn) > 20 && t0 - was.t0 > 0.8) { const c = (Math.atan2(de, dn) / R + 360) % 360; if (Math.abs(wrap(c - b.trk)) > 25) b.trk = c; }
    if (b.gs < 2) b.trk = was.trk;
  }
  if (p.cls !== cls || p.t !== t) { p.cls = cls; p.t = t; p.model = modelOf(t, cls); p.spec = SPEC[p.model]; }
  if (was) {
    const dt = t0 - was.t0;
    if (dt > 0.8 && dt < 30) {
      // (turn rate and change of speed between two readings, a little smoothed; the noise of a reading is no turn)
      const heli = p.spec.kind === "heli", lim = air ? (heli ? 8 : 4) : 8;
      let om = trk != null && b.gs > (air ? 20 : 3) && was.gs > (air ? 20 : 3) ? clamp(wrap(b.trk - was.trk) / dt, -lim, lim) : 0;
      if (Math.abs(om) < 0.25) om = 0;
      b.om = om && Math.sign(om) === Math.sign(was.om) ? 0.7 * om + 0.3 * was.om : om;
      let acc = clamp((b.gs - was.gs) / dt, air ? -1.5 : -3.5, air ? 1.5 : 3.5);
      if (Math.abs(acc) < 0.15) acc = 0;
      b.acc = 0.7 * acc + 0.3 * was.acc;
    } else if (dt > -0.05) { b.om = was.om; b.acc = was.acc; }
    // (a reading close to where the one before says it should be is noise as much as news: a third of the difference
    // taken, more the larger it is; ADS-B positions scatter by 10 to 20 m along the way, heights step by 25 ft)
    if (dt > 0.8 && dt < 10 && b.air === was.air) {
      const q = predict(was, t0), de = (b.lon - q.lon) * 111320 * Math.cos(b.lat * R), dn = (b.lat - q.lat) * 111320, d = Math.hypot(de, dn);
      if (d < 70) { const k = 0.3 + d / 100; b.lat = q.lat + (b.lat - q.lat) * k; b.lon = q.lon + (b.lon - q.lon) * k; }
      if (b.air && Math.abs(b.h - q.h) < 30) b.h = q.h + (b.h - q.h) * (0.5 + Math.abs(b.h - q.h) / 60);
    }
  }
  near(p, b, apts);
  assoc(p, b, apts, nowMs);
  // (how this reading is carried on: chosen now and kept until the next, so the way never changes under it)
  b.mode = rollMode(p);
  if (p.free && was) {
    // from where it is drawn, the old way on (where the old reading takes it, plus the difference it had when this one
    // came) gives way to the new one over three seconds: no jump and no kink, never back (see advance). A height
    // difference gives way the slower the larger it is (a ground to air switch, a corrected altitude). (Compared at the
    // time it was last drawn: the frame after this one goes on from there without a stop)
    const Ts = p.free.T ?? T, n = predict(b, Ts, b.mode), F = p.free;
    const off = Math.hypot((F.lon - n.lon) * 111320 * Math.cos(n.lat * R), (F.lat - n.lat) * 111320);
    // (where the relay had moved it on for minutes, the new place can be kilometres from where it is drawn: then it is
    // blended in slowly, so slowly that the drawn aircraft never goes back nor stands: the error a smooth step takes
    // away at most 1.5 times its share a second, kept under 60 % of the speed. Else as before: over 3 km taken at once)
    // (also while such a slow blend is still under way: the next reading takes over from where it is drawn, as slowly)
    const slow = p.err.pDur > 3 && nowMs - p.err.at < p.err.pDur * 1000;
    // (on a runway's line the runway follower draws it, not the free prediction this compares: a reading after a gap there
    // (it went on down the approach and landed meanwhile) is blended in as well, never taken at once)
    const onRw = !!p.fol && p.rw?.K > 0.5 && off < 20000;
    const soft = (b.air && was.air && (Math.max(prevReal, p.real) > 15 || slow) && off < 150000) || onRw;
    const pDur = soft && off > 300 ? clamp((2.5 * off) / Math.max(b.gs, 50), 3, 120) : 3;
    if (off > 3000 && !soft) { p.old = null; p.free = null; p.rw = null; p.fol = null; }
    else {
      // (the old way: on from where it is drawn, at the speed, climb and turn it is drawn with; a runway's line and
      // profile come on top, see onRunway)
      p.old = { lat: F.lat, lon: F.lon, h: F.h, hdg: F.hdg, ve: F.ve || 0, vn: F.vn || 0, vz: F.vz || 0, om: F.om || 0, T: Ts };
      // (lifting off from a runway: the height from where it is drawn climbing, not from the ground the last reading
      // had it on)
      if (b.air && !was.air && p.pose && (p.rw?.mode === "to" || p.rw?.mode === "climb")) Object.assign(p.old, { h: p.pose.h, vz: p.vz });
      const dh = Math.abs(p.old.h - n.h);
      p.err = { at: nowMs, hDur: Math.max(pDur, clamp(dh / 4, 3, Math.max(10, dh / 12))), pDur };
    }
  }
  // (on the ground at an airport with its network: where along the taxiways it heads, see site/ground.mjs)
  GROUND?.reading(p, b, nowMs);
  p.base = b;
  // (its way as read, a place every 4 s at most, half an hour: the flown part of its route on the map)
  const tr = p.trail || (p.trail = []), lt = tr[tr.length - 1];
  if (!lt || b.t0 - lt[0] >= 4) { tr.push([b.t0, b.lat, b.lon, b.air ? b.h : 0]); while (tr.length > 450) tr.shift(); }
  p.gnd = ground || 0;
  return true;
}

// the nearest airport with runways within 15 km (for the gear), and per runway direction close by whether the aircraft
// is on it or on its line: landing ("app", in the air, on the extended centreline, below the glide path plus a margin,
// not climbing), rolling on it ("out" after a landing, "to" taking off) or climbing out after lift-off ("climb").
// Kept with looser limits once taken (parallel runways do not swap); none: the runway lets go of it (see advance)
function near(p, b, apts) {
  p.near = null;
  for (const ap of apts) if (Math.abs(ap.lat - b.lat) < 0.14 && Math.abs(ap.lon - b.lon) < 0.2) { p.near = ap; break; }
}
function assoc(p, b, apts, nowMs) {
  const cur = p.rw?.target ? p.rw : null, was = p.base;
  // (going around: in the air and, against the reading before, climbing, higher or faster; on short final that lets
  // go of the runway at once: no touchdown drawn, the climb-out followed as read)
  const up = b.air && was?.air && (b.vr > 0.5 || b.h > was.h + 8 || (b.acc > 0.3 && b.vr > -1));
  if (p.spec.kind === "heli") { if (p.rw) p.rw.target = 0; return; }
  let best = null, bs = Infinity, bm = null;
  for (const ap of apts) {
    if (Math.abs(ap.lat - b.lat) > 0.2 || Math.abs(ap.lon - b.lon) > 0.3) continue;
    const e = (b.lon - ap.lon) * ap.kx, n = (b.lat - ap.lat) * ap.ky;
    for (const r of ap.dirs) {
      const dx = e - r.ax, dy = n - r.ay, s = dx * r.ux + dy * r.uy, x = Math.abs(dx * r.vx + dy * r.vy);
      const same = cur && cur.r === r, k = same ? 1.6 : 1, off = Math.abs(wrap(b.trk - r.hd)), before = Math.max(0, -s), past = Math.max(0, s - r.L);
      let mode = null;
      if (b.air) {
        const wasGround = same && (cur.mode === "to" || cur.mode === "climb");
        if (!wasGround && s > -16000 * k && s < r.L - 200 && off < 22 * k && x < (r.w / 2 + 40 + 0.09 * before) * k &&
          b.h < (TCH + GS * before + 180 + 0.03 * before) * k && (b.vr < 2.5 || (same && b.vr < 3.5 && s < -4000)) && (b.gs > 25 || p.spec.kind === "single") &&
          !(up && before < 4000)) mode = "app";
        else if ((wasGround || (!cur && b.vr > 2 && b.h < 400 && s > 0)) && s < r.L + 6000 && off < (wasGround ? 35 : 15) && b.h < 900 &&
          x < r.w / 2 + 60 + 0.1 * past) mode = "climb";
      } else if (x < (r.w / 2 + 20) * k && s > -150 - r.pre && s < r.L + 150 + r.post) {
        if (b.gs > 14 && off < 25 * k) mode = same && (cur.mode === "to" || cur.mode === "climb") ? "to" : same ? "out" : !(nowMs - (p.landedAt ?? -1e9) < 120000) && (b.acc > 0.3 || (b.gs < 40 && s < r.L * 0.5)) ? "to" : "out";
        else if (same && off < 30 && x < r.w / 2 + 15) mode = cur.mode === "app" ? "out" : cur.mode;
        else if (b.gs <= 14 && off < 25 && s < r.L * 0.35 && !(nowMs - (p.landedAt ?? -1e9) < 120000)) mode = "to";   // (lined up, or about to roll)
      }
      if (!mode) continue;
      const score = x - (same ? 60 : 0);
      if (score < bs) { bs = score; best = r; bm = mode; }
    }
  }
  if (cur?.mode === "app" && up && bm !== "app") p.goAround = nowMs;
  if (!best) { if (p.rw) p.rw.target = 0; return; }
  if (p.rw && p.rw.r === best) {
    const w = p.rw;
    if (!w.target && w.K <= 0) Object.assign(w, { K: 0, cap: b.air ? 5000 : 0 });
    w.target = 1; w.mode = bm === "out" && w.mode === "app" ? "out" : bm;
    if (b.air && w.airAt == null && (bm === "climb" || bm === "to")) w.airAt = -1;
    return;
  }
  const fresh = { r: best, mode: bm, K: 0, target: 1, sLof: null, cap: b.air ? 5000 : 0, airAt: null };
  if (p.rw && p.rw.K > 0) { p.rw.target = 0; p.rw.next = fresh; }   // (another runway: the old lets go first)
  else { p.rw = fresh; p.fol = null; }
}

// how the runway has it for the prediction: rolling out once it is drawn on the ground past the touchdown (the readings
// often say "in the air" for another ten seconds), taking off, or nothing
const rollMode = (p) => (!(p.rw?.K > 0) ? null : p.rw.mode === "app" ? (p.fol && p.fol.s >= TD ? "out" : null) : p.rw.mode);

// every frame: an aircraft's pose (place, height, heading, pitch, bank, gear) at the relay's time T; nowMs is a
// steady clock in ms, dt the seconds since the last frame
export function advance(p, T, nowMs, dt, stats = null) {
  const b = p.base, w = p.rw;
  const n = predict(b, T, b.mode ?? (b.air && w?.target && w.mode === "app" ? "app" : null));
  let lat = n.lat, lon = n.lon, h = n.h, hdg = n.hdg;
  if (p.old) {
    const g = smooth(0, (p.err.pDur || 3) * 1000, nowMs - p.err.at), gh = smooth(0, p.err.hDur * 1000, nowMs - p.err.at), O = p.old, t = Math.max(0, T - O.T);
    // (the old way's velocity itself turning into the new one's as the blend goes on: what a blend added to the
    // speed is not carried into the next)
    const ve = O.ve + (n.v * Math.sin(n.hdg * R) - O.ve) * g, vn = O.vn + (n.v * Math.cos(n.hdg * R) - O.vn) * g;
    const vz = O.vz + ((b.air && T - b.t0 < 15 ? b.vr : 0) - O.vz) * gh;
    const oLat = O.lat + (vn * t) / 111320, oLon = O.lon + (ve * t) / (111320 * Math.cos(O.lat * R)), oH = Math.max(0, O.h + vz * t), oHdg = O.hdg + O.om * Math.min(t, 3);
    // (the heading the short way round, but keeping to the side it took: no flip when the two are near opposite)
    let dh = wrap(n.hdg - oHdg);
    if (O.dh != null && Math.abs(dh - O.dh) > 180) dh += 360 * Math.round((O.dh - dh) / 360);
    O.dh = dh;
    lat = oLat + (n.lat - oLat) * g; lon = oLon + (n.lon - oLon) * g; h = Math.max(0, oH + (n.h - oH) * gh); hdg = oHdg + dh * g;
    if (g >= 1 && gh >= 1) p.old = null;
  }
  const cl = Math.cos(lat * R);
  if (p.free && b.gs > 2 && !(p.fol && p.rw?.K > 0.95)) {
    // (never backwards along its way: it holds still a moment instead; on a runway the follower sees to that)
    const e = (lon - p.free.lon) * 111320 * cl, nn = (lat - p.free.lat) * 111320, ux = Math.sin(n.hdg * R), uy = Math.cos(n.hdg * R);
    const along = e * ux + nn * uy;
    if (along < 0 && along > -3000) {
      // (in the air it creeps on at a third of its speed instead: an aircraft never stands still in the air)
      const cut = along - (b.air ? Math.max(0, n.v) * dt * 0.35 : 0);
      lat -= (cut * uy) / 111320; lon -= (cut * ux) / (111320 * cl);
      if (stats && along < -0.5) stats.back++;
    }
  }
  const F = p.free, ft = F ? T - F.T : 0;
  p.free = { lat, lon, h, hdg, v: n.v, T };
  if (F && ft > 1e-4) Object.assign(p.free, { ve: ((lon - F.lon) * 111320 * cl) / ft, vn: ((lat - F.lat) * 111320) / ft, vz: (h - F.h) / ft, om: wrap(hdg - F.hdg) / ft });
  else if (F) Object.assign(p.free, { ve: F.ve, vn: F.vn, vz: F.vz, om: F.om });
  let P = { lat, lon, h, hdg, v: n.v };
  // (the runway logic, unless the taxiway network has it on the ground: then it waits, and starts afresh from where
  // the aircraft is drawn when it takes over)
  if (p.rw && !p.gr?.active) P = onRunway(p, P, n, dt, nowMs);
  if (GROUND) P = GROUND.step(p, P, b, T, nowMs, dt);
  // (the height drawn never moves faster than the reading's own climb or descent and 15 m/s more, except on a
  // runway's line held fully: letting go of a glide path, a go-around seen late climbs away, it does not jump)
  if (p.pose && dt > 0 && !(p.rw?.target && p.rw.K > 0.99)) {
    const lim = (Math.abs(b.vr || 0) + 15) * dt, dh = P.h - p.pose.h;
    if (Math.abs(dh) > lim) P = { ...P, h: p.pose.h + Math.sign(dh) * lim };
  }
  attitude(p, P, dt);
}

// on (or on the line of) a runway: the pose drawn moves from the free one onto the runway's, by a weight that grows
// and shrinks smoothly in time (taken, let go) and with the distance from the runway; along the runway a follower of
// bounded acceleration carries it (no stop and go when a reading lags, no overshoot after touchdown)
function onRunway(p, P, n, dt, nowMs) {
  let w = p.rw;
  // (taken or let go in a second and a quarter; slower the further that moves it: at most about 40 m a second)
  w.K = clamp(w.K + (w.target ? 1 : -1) * dt * clamp((0.4 * (p.free?.v || 0) + 6) / Math.max(1, w.D || 0), 0.06, 0.8), 0, 1);
  if (w.K <= 0 && !w.target) {
    p.rw = w.next || null; p.fol = null;
    if (!p.rw) return P;
    w = p.rw;
  }
  const r = w.r, ap = r.ap, K = smooth(0, 1, w.K), b = p.base;
  const dx = (P.lon - ap.lon) * ap.kx - r.ax, dy = (P.lat - ap.lat) * ap.ky - r.ay;
  const s = dx * r.ux + dy * r.uy, x = dx * r.vx + dy * r.vy;
  const along = Math.max(0, n.v * Math.cos((n.hdg - r.hd) * R));
  // (started where it is now, a frame back: it moves on below in this same frame)
  if (!p.fol && (w.mode !== "app" || s > -1500)) p.fol = { s: s - along * dt, v: along };
  let sR = s;
  if (p.fol) {
    const F = p.fol, landed = w.mode === "out" || (w.mode === "app" && F.s >= TD), flying = (w.mode === "app" && !landed) || w.mode === "climb";
    // (in steps of at most 50 ms: far out frames come a second apart, and one long step would overshoot; the target
    // moves on at its own speed within the frame)
    const n = Math.ceil(dt / 0.05), h = dt / n, s0 = s - along * dt;
    for (let i = 1; i <= n; i++) {
      const lagging = s0 + along * h * i - F.s;
      const a = clamp(0.5 * lagging + 1.4 * (along - F.v), flying ? -1.2 : -2.5, landed ? (lagging > 100 ? 2 : 1) : flying ? 2 : 3);
      F.v = Math.max(0, F.v + a * h);
      if (i < n) F.s += F.v * h;
    }
    // (on the ground with no fresh reading: slowing down as a roll-out does, never running on at landing speed)
    if (landed) F.v = Math.min(F.v, Math.max(TAXI, Math.min(along, 18), b.gs - 1.6 * Math.max(0, (p.free?.T ?? 0) - b.t0 - 2), F.v - 3 * dt));
    F.s += F.v * h;
    sR = F.s;
  }
  // how much the centreline and the profile take over: along the approach the closer the more, on the runway all, on
  // the climb out less and less past the runway's end
  let wl = 1, hT = P.h;
  if (w.mode === "app") {
    wl = smooth(-15000, -4000, sR);
    hT = P.h + (glide(sR) - P.h) * smooth(-12000, -3000, sR);
  } else if (w.mode === "to" || w.mode === "climb") {
    const F = p.fol, small = p.spec.cls === "S";
    if (F && w.sLof == null && F.v >= p.spec.lof && w.mode === "to") w.sLof = F.s;
    if (w.mode === "to" && P.v < 25 && !b.air) wl = 1 - smooth(6, 22, Math.abs(wrap(P.hdg - r.hd)));
    if (b.air && w.airAt == null) w.airAt = nowMs; else if (w.airAt === -1) w.airAt = nowMs;
    // (lifted off before the readings say so: at most 25 m up; then on up with them, the profile fading in 10 s)
    // (no reading for a while after rotation: no reason to hold it down)
    const capT = b.air ? 5000 : F && F.v >= p.spec.lof * 0.97 ? (p.free.T - b.t0 > 4 ? 5000 : 25) : 0;
    w.cap += clamp(capT - w.cap, -12 * dt, (b.air ? 25 : 12) * dt);
    const fadeP = w.airAt != null && w.airAt >= 0 ? 1 - smooth(w.airAt + 3000, w.airAt + 12000, nowMs) : 1;
    const hp = w.sLof != null ? climb(sR - w.sLof, small) * fadeP : 0;
    // (the height drawn follows that with bounded acceleration: no step in the climb when the readings switch to
    // "in the air", when the profile gives way to them)
    const H = Math.min(w.cap, Math.max(P.h, hp)), Hv = w.hPrev == null ? 0 : clamp((H - w.hPrev) / Math.max(dt, 1e-3), -30, 30);
    w.hPrev = H;
    if (w.y == null) { w.y = H; w.yv = 0; }
    const n = Math.ceil(dt / 0.05), h = dt / n, H0 = H - Hv * dt;
    for (let i = 1; i <= n; i++) {
      w.yv = clamp(w.yv + clamp(1.2 * (H0 + Hv * h * i - w.y) + 2.2 * (Hv - w.yv), -4, 4) * h, -20, 30);
      w.y = Math.max(0, w.y + w.yv * h);
      if (w.y === 0 && w.yv < 0) w.yv = 0;
    }
    hT = w.y;
    // (on the runway's heading until it turns: then the line lets go)
    if (w.mode === "climb") { wl = (1 - smooth(r.L + 1500, r.L + 5000, sR)) * (1 - smooth(5, 20, Math.abs(wrap(P.hdg - r.hd)))); if (sR > r.L + 5000 || P.h > 900 || wl <= 0) w.target = 0; }
  } else {
    hT = 0;
    // (slow on the runway, turning off onto a taxiway or lining up: the line lets go as the heading turns away)
    if (P.v < 25) { wl = 1 - smooth(6, 22, Math.abs(wrap(P.hdg - r.hd))); if (wl <= 0 && w.mode === "out") w.target = 0; }
  }
  // (the line's weight never changes faster than it can move the aircraft sideways at 40 % of its speed plus 6 m/s)
  w.wl = w.wl == null ? wl : w.wl + clamp(wl - w.wl, -1, 1) * Math.min(1, (dt * (0.4 * (P.v || 0) + 6)) / Math.max(1, Math.abs(x) * Math.abs(wl - w.wl)));
  wl = w.wl;
  const s2 = s + (sR - s) * K, x2 = x * (1 - K * wl);
  w.D = Math.abs(sR - s) + Math.abs(x * wl) + Math.abs(hT - P.h);
  const e = r.ax + r.ux * s2 + r.vx * x2, nn = r.ay + r.uy * s2 + r.vy * x2;
  p.onRw = { s: s2, x: x2, r, mode: w.mode, K, wl, sf: s, xf: x };
  if (w.mode === "out") p.landedAt = nowMs;
  return { lat: ap.lat + nn / ap.ky, lon: ap.lon + e / ap.kx, h: P.h + (hT - P.h) * K, hdg: P.hdg + wrap(r.hd - P.hdg) * K * wl, v: P.v };
}

// pitch, bank and gear from the motion drawn: the path's angle plus the wing's angle of attack in the air (more when
// slow: nose up on the approach and more in the flare), the nose raised at rotation, lowered after touchdown; the
// bank of the turn being flown; the gear down near an airport below 300 m and on the ground, up after take-off
function attitude(p, P, dt) {
  const prev = p.pose;
  if (prev && dt > 0) {
    const cl = Math.cos(P.lat * R), e = (P.lon - prev.lon) * 111320 * cl, n = (P.lat - prev.lat) * 111320;
    const vh = Math.hypot(e, n) / dt, vz = (P.h - prev.h) / dt, om = wrap(P.hdg - p.hdg) / dt, a = Math.min(1, dt / 0.35);
    p.vh += (Math.min(vh, 400) - p.vh) * a; p.vz += (clamp(vz, -40, 40) - p.vz) * a; p.om += (clamp(om, -30, 30) - p.om) * Math.min(1, dt / 0.5);
  }
  const up = P.h > 0.3, sp = p.spec;
  p.aoaW = clamp(p.aoaW + (up ? 2 : -0.7) * dt, 0, 1);
  let pitch, roll;
  if (sp.kind === "heli") { pitch = -clamp(p.vh / 12, 0, 7); roll = clamp(Math.atan((p.vh * p.om * R) / G) / R, -20, 20) * (up ? 1 : 0); }
  else {
    const gam = Math.atan2(p.vz, Math.max(p.vh, 15)) / R, aoa = clamp(6 - p.vh / 35, 1.5, 5) * p.aoaW;
    const rot = p.rw?.mode === "to" && p.fol ? smooth(sp.lof * 0.88, sp.lof, p.fol.v) * 8 * smooth(0, 1, p.rw.K) : 0;
    pitch = clamp(Math.max(gam + aoa, rot), -8, 18);
    // the bank of a coordinated turn, from the turn the readings show (their track rate, not the drawn heading's, which
    // also carries the small corrections as each reading is blended in and set the wings rocking), none under a slow
    // drift of the track, at most 25 degrees as airliners fly, and rolled in and out at an airliner's pace
    const turn = Math.abs(p.base?.om ?? p.om) < 0.4 ? 0 : (p.base?.om ?? p.om);
    roll = up ? clamp(Math.atan((Math.max(p.vh, 30) * turn * R) / G) / R, -25, 25) * smooth(0.3, 8, P.h) : 0;
  }
  if (!prev) { p.pitch = pitch; p.roll = roll; }
  p.pitch += (pitch - p.pitch) * Math.min(1, dt / 0.4);
  p.roll += clamp((roll - p.roll) * Math.min(1, dt / 1.5), -6 * dt, 6 * dt);
  const down = sp.fixed || !up || (P.h < 300 && (p.near || p.rw) && !(p.vz > 2 && P.h > 40 && p.rw?.mode !== "app"));
  p.gear = clamp(p.gear + (down ? 1 : -1) * dt * 0.22, 0, 1);
  p.hdg = P.hdg;
  p.pose = { lat: P.lat, lon: P.lon, h: P.h };
}

// keep(lon, lat): which aircraft to show at all (the Austria map: only those over Austria, the land around is sea there);
// one that leaves that area fades out like one gone from the readings
export function startAircraft(map, maplibregl, { base, fps = "30", paused = () => false, onTap = () => {}, onHover = () => {}, minZoom = 6, beforeId, keep = null } = {}) {
  let on = true, fpsMode = fps, gl = null;
  const planes = new Map();              // hex -> its state, see newPlane()
  let offset = null;                     // the relay's clock minus ours, in seconds
  let sources = [], lastOk = 0, failing = 0, apts = [];
  const apInfo = new Map(), alInfo = new Map();   // ICAO -> { iata, city, name, lat, lon }; airline code -> its name
  const TEST = new URLSearchParams(location.search).has("test");
  const stats = { frames: 0, ms: 0, max: 0, drawn: 0, readings: 0, back: 0, verts: 0 };
  if (TEST) window.__airStats = stats;
  // the runways (OpenStreetMap, site/runways.mjs), with the same version as this file
  import(new URL("./runways.mjs" + new URL(import.meta.url).search, import.meta.url).href).then((m) => { apts = prepareRunways(m.default); pavement(m.default); }).catch(() => {});
  // the taxiway networks (OpenStreetMap, site/data/taxiways), an airport's when an aircraft is on the ground there
  const ver = new URL(import.meta.url).search;
  import(new URL("./ground.mjs" + ver, import.meta.url).href).then((m) => useGround(m.createGround((icao) =>
    fetch(new URL(`./data/taxiways/${icao}.json${ver}`, import.meta.url)).then((r) => (r.ok ? r.json() : null))))).catch(() => {});
  // the runways drawn on the map (the tiles have their aprons and taxiways but not the runways at most airports): the
  // paving in the aprons' colour under the labels, and close up the dashed centreline the aircraft land on
  function pavement(list) {
    const fs = [];
    for (const a of list) for (let [la1, lo1, la2, lo2, w, , e1 = 0, e2 = 0] of a.rw) {
      const kx = 111320 * Math.cos(a.lat * R), dx = (lo2 - lo1) * kx, dy = (la2 - la1) * 111320, L = Math.hypot(dx, dy);
      const ox = ((-dy / L) * w) / 2 / kx, oy = ((dx / L) * w) / 2 / 111320;
      // (the paving beyond the thresholds too)
      lo1 -= ((dx / L) * e1) / kx; la1 -= ((dy / L) * e1) / 111320; lo2 += ((dx / L) * e2) / kx; la2 += ((dy / L) * e2) / 111320;
      fs.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[lo1 + ox, la1 + oy], [lo2 + ox, la2 + oy], [lo2 - ox, la2 - oy], [lo1 - ox, la1 - oy], [lo1 + ox, la1 + oy]]] } });
      fs.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[lo1, la1], [lo2, la2]] } });
    }
    const add = () => {
      // (cheap first: this runs on every change of the style, and reading the whole style is not)
      if (map.getSource("aircraft-runways") || !map.getLayer("piste")) return;
      const st = map.getStyle();
      map.addSource("aircraft-runways", { type: "geojson", data: { type: "FeatureCollection", features: fs } });
      // (over the map's own airport paving, runways and taxiways, under everything else)
      let i = -1;
      st.layers.forEach((l, k) => { if (/^piste/.test(l.id)) i = k; });
      const before = (i >= 0 ? st.layers[i + 1] : st.layers.find((l) => l.type === "symbol"))?.id;
      const colour = (map.getLayer("piste") && map.getPaintProperty("piste", "fill-color")) || "#AEB6C3";
      map.addLayer({ id: "aircraft-runways", type: "fill", source: "aircraft-runways", minzoom: 9, filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": colour } }, before);
      map.addLayer({ id: "aircraft-runway-centre", type: "line", source: "aircraft-runways", minzoom: 14, filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": "#FFFFFF", "line-opacity": 0.85, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 14, 0.6, 20, 18], "line-dasharray": [3, 2] } }, before);
    };
    add();
    map.on("styledata", add);
  }

  /* ---------- the readings ---------- */
  let pollTimer = 0, busy = false, lastInput = performance.now(), want = null, rideHex = null;
  const km = (la1, lo1, la2, lo2) => {
    const a = Math.sin(((la2 - la1) * R) / 2) ** 2 + Math.cos(la1 * R) * Math.cos(la2 * R) * Math.sin(((lo2 - lo1) * R) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
  };
  const relayNow = () => Date.now() / 1000 + (offset ?? 0);
  function every() {
    const z = map.getZoom();
    return z >= 9 ? 2000 : z >= 6 ? 4000 : 8000;
  }
  function schedule(ms = every()) { clearTimeout(pollTimer); pollTimer = setTimeout(poll, ms); }
  async function poll() {
    pollTimer = 0;
    // nothing while hidden, switched off, navigating, too far out, or left alone for a quarter of an hour
    if (!on || document.hidden || paused() || map.getZoom() < minZoom || performance.now() - lastInput > 900000) { clear(); return; }
    if (busy) return schedule();
    busy = true;
    try {
      const z = Math.round(map.getZoom());
      // the view and a quarter more on each side, on a grid of a quarter degree: the same question for nearby views
      const q = 4, v = viewBox(0.25);
      const box = [Math.floor(v[0] * q) / q, Math.floor(v[1] * q) / q, Math.ceil(v[2] * q) / q, Math.ceil(v[3] * q) / q];
      want = box;
      // (and the view's middle and how far its corners lie from it, in km: on the globe the box can be the whole world
      // while only the side turned to us is seen; the relay reads the world's grid by these. Rounded, so that nearby
      // views still ask the same question. ride=: the aircraft flown along with, its area read more often)
      const c = map.getCenter(), b = map.getBounds(), clon = ((((c.lng + 180) % 360) + 360) % 360) - 180;
      const far = Math.max(...[[b.getWest(), b.getSouth()], [b.getWest(), b.getNorth()], [b.getEast(), b.getSouth()], [b.getEast(), b.getNorth()]].map(([x, y]) => km(c.lat, c.lng, y, x)));
      const rk = Math.min(9000, Math.ceil((far * 1.25) / 50) * 50);
      const extra = `&c=${Math.round(clon * 2) / 2},${Math.round(c.lat * 2) / 2}&r=${rk}${rideHex ? "&ride=" + rideHex : ""}`;
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(`${base}?b=${box.join(",")}&z=${z}${extra}`, { signal: ctl.signal, cache: "no-store" }).finally(() => clearTimeout(t));
      if (!r.ok) throw new Error(r.status);
      take(await r.json(), box);
      lastOk = Date.now(); failing = 0;
    } catch { failing++; }
    finally { busy = false; }
    // (failing: less often, up to once a minute)
    schedule(failing ? Math.min(60000, every() * 2 ** failing) : every());
  }
  function clear() { if (planes.size) { planes.clear(); map.triggerRepaint(); } }
  // the view as one box west, south, east, north (and pad of its size more on each side) within -180..180 and -85..85.
  // On the globe the bounds can run past 180 degrees (a view across the date line, or turned round the world) or
  // span it whole: a view across the date line asks for the whole width, still one question (the relay thins it)
  function viewBox(pad = 0) {
    const b = map.getBounds();
    let w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
    if (e < w) e += 360;
    const px = (e - w) * pad, py = (n - s) * pad;
    w -= px; e += px; s = Math.max(-85, s - py); n = Math.min(85, n + py);
    const k = Math.floor((w + 180) / 360) * 360;
    w -= k; e -= k;
    if (e > 180) { w = -180; e = 180; }
    return [w, s, e, n];
  }
  // a reading: each aircraft's new base and the error to where it is drawn (see ingest)
  function take(j, box) {
    const localNow = Date.now() / 1000, off = j.now - localNow;
    offset = offset == null || Math.abs(off - offset) > 5 ? off : offset + (off - offset) * 0.2;
    sources = j.src || [];
    // (the airports and airlines the rows name: kept, a card needs them at once)
    for (const [k, v] of Object.entries(j.ap || {})) apInfo.set(k, v);
    for (const [k, v] of Object.entries(j.al || {})) alInfo.set(k, v);
    if (apInfo.size > 3000) apInfo.clear();
    stats.readings++;
    const seen = new Set(), T = relayNow(), nowMs = performance.now();
    for (const row of j.ac || []) {
      if (keep && !keep(row[5], row[4])) continue;
      const [hex, cs, t, r, , , alt, gs, , vr, , cls, st] = row;
      seen.add(hex);
      let p = planes.get(hex);
      if (!p) { p = newPlane(hex); planes.set(hex, p); }
      ingest(p, row, j.now, T, nowMs, apts);
      Object.assign(p, { cs, r, st, alt, gsKt: gs, vrFpm: vr, seen: Date.now(), miss: 0, colour: airlineColour(cs) });
      // (the route the relay worked out ahead, its take-off and landing: an older relay sends none of these)
      if (row.length > 15) { p.rt = row[15]; p.dep = row[16]; p.depEst = row[17]; p.eta = row[18]; p.usual = row[19] ?? null; p.lastCs = row[20] || null; p.lastCsT = row[21] || null; p.owner = row[22] || null; p.sq = row[23] || null; }
      // (no callsign now, parked: the airline's colour by the airframe's own airline, else by the last callsign)
      if (!cs && (p.owner || p.lastCs)) p.colour = airlineColour(p.owner || p.lastCs);
      if (p.label !== (cs || r || hex.toUpperCase())) { p.label = cs || r || hex.toUpperCase(); p.slot = -1; }
    }
    // one in the asked box but not in the answer: gone from the readings (landed out of reach, out of range); after
    // two such answers it fades out
    for (const [hex, p] of planes) {
      if (seen.has(hex)) continue;
      const q = p.pose || p.base;
      if (q.lon >= box[0] && q.lon <= box[2] && q.lat >= box[1] && q.lat <= box[3]) p.miss++;
      else p.miss = 9;
    }
    map.triggerRepaint();
  }

  // every frame: each aircraft's pose (see advance)
  let lastPoseAt = performance.now();
  function poses(now) {
    const T = relayNow(), dt = Math.min(2, (now - lastPoseAt) / 1000);
    lastPoseAt = now;
    for (const [hex, p] of planes) {
      const stale = Date.now() - p.seen > 30000 || p.miss >= 2;
      p.fade = Math.max(0, Math.min(1, p.fade + (stale ? -dt * 2 : dt * 3)));
      if (stale && p.fade <= 0) { planes.delete(hex); continue; }
      // (the older its real reading, the fainter: full for half a minute, then down to 40 % at about four and a half
      // minutes, when the relay lets it go; eased both ways, so a new reading brings it back without a flash)
      const old = p.real + (Date.now() - p.seen) / 1000, ageA = old > 30 ? Math.max(0.4, 1 - (old - 30) / 300) : 1;
      p.ageA = p.ageA == null ? ageA : p.ageA + (ageA - p.ageA) * Math.min(1, dt * 0.7);
      p.alpha = p.fade * p.ageA;
      advance(p, T, now, dt, TEST ? stats : null);
    }
  }

  /* ---------- an aircraft's route over the map ---------- */
  // The flown part: its way as the relay kept it (half an hour, /flight's trail) and as this page read it since, at the
  // heights flown, a ribbon in the airline's colour four pixels wide with a line down to the ground now and then, up to
  // where it is drawn now. The rest, when its destination is known: the great circle on to it, dashed, rising to a
  // cruise level when it is climbing and coming down on a 3 degree path into the field. Nothing guessed beyond that
  let routeSel = null, routeMpp = 1, hidden = null;
  const lastScale = new Map();
  function showRoute(sel) {
    routeSel = sel && sel.hex ? { hex: sel.hex, trail: sel.trail || [], to: sel.to || null } : null;
    map.triggerRepaint();
  }
  const NONE_ROUTE = { pieces: [], drops: [] };
  function routePieces(gt, V) {
    const p = routeSel && planes.get(routeSel.hex);
    if (!p || !p.pose) return NONE_ROUTE;
    const col = hex3(p.colour || NONE), pieces = [], drops = [], gnd = p.gnd || 0;
    // (the flown part: the relay's older places, then this page's, then where it is drawn now)
    const mine = p.trail || [], first = mine.length ? mine[0][0] : Infinity;
    const pts = routeSel.trail.filter((q) => q[0] < first - 2).map((q) => ({ t: q[0], lat: q[1], lon: q[2], h: q[3] ? Math.max(0, q[3] * FT - gnd) : 0 }));
    for (const q of mine) pts.push({ t: q[0], lat: q[1], lon: q[2], h: q[3] });
    pts.push({ lat: p.pose.lat, lon: p.pose.lon, h: p.pose.h });
    const seg = (a, b, w, alpha, dash, along) => {
      const e = (b.lon - a.lon) * 111320 * Math.cos(a.lat * R), nn = (b.lat - a.lat) * 111320, len = Math.hypot(e, nn);
      if (len < 0.5) return 0;
      pieces.push({ lat: a.lat, lon: a.lon, h: a.h, h2: b.h, e: e / len, n: nn / len, len, w, col, a: alpha, dash, at: along });
      return len;
    };
    // (a place close to the one before is left out, at today's scale: no more than a piece every 3 px)
    let last = pts[0], along = 0, every = 0;
    const minM = routeMpp * 3, dropEvery = Math.max(6, Math.round(pts.length / 14));
    for (let i = 1; i < pts.length; i++) {
      const q = pts[i];
      if (i < pts.length - 1 && Math.hypot((q.lon - last.lon) * 111320 * Math.cos(q.lat * R), (q.lat - last.lat) * 111320) < minM) continue;
      along += seg(last, q, 4, 0.92 * (p.alpha ?? 1), false, along);
      if (++every % dropEvery === 0 && q.h > 30) drops.push({ lat: q.lat, lon: q.lon, h: q.h, col });
      last = q;
    }
    // the rest: the great circle to the destination in pieces of at most 60 km, the height along a plausible profile
    const to = routeSel.to;
    if (to && Number.isFinite(to.lat) && !(p.base && !p.base.air && Math.hypot((to.lon - p.pose.lon) * 111320 * Math.cos(to.lat * R), (to.lat - p.pose.lat) * 111320) < 5000)) {
      const a = { lat: p.pose.lat, lon: p.pose.lon }, d = gcDist(a, to), n = Math.min(120, Math.max(4, Math.ceil(d / 60000)));
      const h0 = p.pose.h, climbing = (p.base?.vr || 0) > 2.5 && h0 < 9000, cruise = climbing ? Math.min(11000, Math.max(h0, 3000 + d / 40)) : h0;
      let prev = { lat: a.lat, lon: a.lon, h: h0 }, at2 = 0;
      for (let k = 1; k <= n; k++) {
        const f = k / n, q = gcAt(a, to, f, d), flown = f * d, left = d - flown;
        // (climbing at about 2,000 ft a minute at its speed, cruising, then 3 degrees down: whichever is lowest)
        const up = climbing ? h0 + (flown * 10) / Math.max(60, p.base?.gs || 200) : Infinity;
        const h = Math.max(0, Math.min(cruise, up, left * Math.tan(3 * R)));
        const next = { lat: q[0], lon: q[1], h };
        at2 += seg(prev, next, 2.5, 0.85 * (p.alpha ?? 1), true, at2);
        prev = next;
      }
    }
    return { pieces, drops };
  }
  const gcDist = (a, b) => {
    const h = Math.sin(((b.lat - a.lat) * R) / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin(((b.lon - a.lon) * R) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const gcAt = (a, b, f, d) => {
    const k = d / 6371000;
    if (k < 1e-9) return [a.lat, a.lon];
    const A = Math.sin((1 - f) * k) / Math.sin(k), B = Math.sin(f * k) / Math.sin(k);
    const x = A * Math.cos(a.lat * R) * Math.cos(a.lon * R) + B * Math.cos(b.lat * R) * Math.cos(b.lon * R);
    const y = A * Math.cos(a.lat * R) * Math.sin(a.lon * R) + B * Math.cos(b.lat * R) * Math.sin(b.lon * R);
    const zz = A * Math.sin(a.lat * R) + B * Math.sin(b.lat * R);
    return [Math.atan2(zz, Math.hypot(x, y)) / R, Math.atan2(y, x) / R];
  };

  /* ---------- drawing ---------- */
  let geo = null, prog = null, progTag = null, vao = null, inst = new Float32Array(ST * 64), instBuf = null, tagBuf = null, tagIdx = null, tagCap = 0;
  let origin = [0, 0], nextFrame = 0, drawn = [], counts = null, starts = null;
  const t0Clock = performance.now();
  // the view's matrices, each with the middle of the view moved into it (the positions are written relative to it:
  // float32 is too coarse for whole coordinates close up). Flat (Mercator): m takes Mercator units. On the globe (the
  // world map below zoom 12, MapLibre's "globe": the sphere up to 11, blended into the flat map by 12) g takes the unit
  // sphere, t is the globe's share (1 the sphere, 0 flat; in between both are blended as MapLibre blends its tiles), m is
  // then the flat one to blend with, and plane the horizon: what lies behind it is on the far side
  const view = { t: 0, m: null, g: null, O: [0, 0, 0], plane: null };
  const fold = (M, c) => {
    const out = new Float64Array(M);
    for (let i = 0; i < 4; i++) out[12 + i] = M[i] * c[0] + M[4 + i] * c[1] + M[8 + i] * c[2] + M[12 + i];
    return new Float32Array(out);
  };
  const viewOf = (o) => {
    const pd = o?.defaultProjectionData, t = pd && pd.projectionTransition > 0 ? Math.min(1, pd.projectionTransition) : 0;
    const ctr = map.getCenter(), c = maplibregl.MercatorCoordinate.fromLngLat(ctr, 0);
    origin = [c.x, c.y];
    view.t = t;
    view.m = fold((t ? pd.fallbackMatrix : pd?.mainMatrix) || o?.modelViewProjectionMatrix || o, [c.x, c.y, 0]);
    if (t) { view.O = sphere(ctr.lng, ctr.lat, 0); view.g = fold(pd.mainMatrix, view.O); view.plane = pd.clippingPlane || null; }
    return view;
  };
  const merc = (lon, lat) => [(180 + lon) / 360, (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360];
  // (the clip coordinates x, y, w of a point by a matrix)
  const clip = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[3] * x + m[7] * y + m[11] * z + m[15]];
  // the height drawn: true up to 1000 m, above that 40 % of the rest (a jet at 11 km is drawn at 5 km, still below the
  // camera of a tilted city view; an approach looks as it is)
  const drawnHeight = (h) => (h < 1000 ? h : 1000 + (h - 1000) * 0.4);
  const metresPerPx = (lat, z) => (EARTH * Math.cos(lat * R)) / (512 * 2 ** z);

  const modelLayer = {
    id: "aircraft", type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost, see app.js: what was made in the old one is void, made anew)
    onAdd(_, g) { if (gl) dropGl(false); gl = g; },
    onRemove() { dropGl(true); },
    render(g, o) {
      drawn = [];
      const z = map.getZoom();
      if (!on || z < minZoom || paused() || (!planes.size && !routeSel)) { pace(0, 0); return; }
      const t0 = TEST ? performance.now() : 0;
      const now = performance.now();
      poses(now);
      const V = viewOf(o), m = V.m, gt = V.t, gm = V.g, O = V.O, pl = V.plane;
      if (!prog) setup();
      const pitch = map.getPitch(), c = map.getCenter();
      const mpp = metresPerPx(c.lat, z), far = farScale(z), NM = geo.meshes.length, SHADOW = geo.shadow, STALK = geo.stalk, SH = geo.shadowOf, ROUTE = geo.route;
      routeMpp = mpp;
      // first which mesh each aircraft takes (its model, in detail once it is 70 px long or more), then the instances
      // written straight into one buffer, grouped by mesh: per aircraft its model, its shadow, and (tilted) the line
      counts.fill(0);
      let fastest = 0;
      const stalks = pitch > 20 && z >= 9;
      // (far out a shadow is a smudge of a pixel or two under the plane and only costs: none below zoom 9)
      const shadows = z >= 9;
      // (and up to zoom 13, before the houses stand up, the planes, drawn many times their size, lie in layers of their
      // own instead of the map's depth: neighbours cut through each other there too)
      const sep = z < 13;
      for (const p of planes.values()) {
        if (!p.pose) continue;
        const { lat, lon, h } = p.pose, sp = p.spec;
        const [mx, my] = merc(lon, lat), mpu = EARTH * Math.cos(lat * R);   // metres per Mercator unit here
        const k = Math.max(1, ((MIN_PX[sp.cls] || 28) * far * mpp) / sp.L);
        // flat: in Mercator units from the middle of the view; on the globe on the unit sphere from the view's middle
        let x = mx - origin[0], y = my - origin[1], hz = drawnHeight(h) / mpu, s = k / mpu, u = 0;
        let [cx, cy, cw] = clip(m, x, y, hz);
        if (gt) {
          u = drawnHeight(h) / RU;
          const P = sphere(lon, lat, u);
          // (on the far side of the globe: behind the horizon)
          if (pl && P[0] * pl[0] + P[1] * pl[1] + P[2] * pl[2] + pl[3] < 0) continue;
          const [gx, gy, gw] = clip(gm, P[0] - O[0], P[1] - O[1], P[2] - O[2]);
          cx += (gx - cx) * gt; cy += (gy - cy) * gt; cw += (gw - cw) * gt;
          s = k / RU;
        }
        // out of sight: behind the camera or well beyond the screen's edges
        if (cw <= 0) continue;
        const sx = cx / cw, sy = cy / cw;
        if (Math.abs(sx) > 1.3 || Math.abs(sy) > 1.3) continue;
        const mi = sp.L / mpp >= 70 ? geo.detail[p.model] : geo.low[p.model];
        if (p.hex === hidden) continue;
        if (routeSel?.hex === p.hex || rideHex === p.hex) lastScale.set(p.hex, k);
        drawn.push({ p, sx, sy, x, y, hz, s, mi, mpu, u });
        counts[mi]++; if (shadows) counts[SH[p.model]] += 2;
        if (stalks && h > 30) counts[STALK]++;
        fastest = Math.max(fastest, (p.base.gs || 0) / mpp);
      }
      stats.drawn = drawn.length;
      // the route of the aircraft whose card is open or that one flies along with (see showRoute): its pieces, and the
      // lines down to the ground from the flown part
      const rt = routePieces(gt, V);
      counts[ROUTE] += rt.pieces.length; counts[STALK] += rt.drops.length;
      let n = 0;
      for (let i = 0; i < NM; i++) { starts[i] = n; n += counts[i]; }
      if (inst.length < n * ST) inst = new Float32Array(n * ST * 2);
      const at = starts.slice();
      const tm = (now - t0Clock) / 1000;
      // (the unit of the positions: Mercator units flat, the earth's radius on the globe)
      const unit = gt ? RU : EARTH * Math.cos(c.lat * R);
      for (const d of drawn) {
        const { p, x, y, hz, s, mi, mpu, u } = d, sp = p.spec, h = p.pose.h, lon = p.pose.lon * R, lat = p.pose.lat * R;
        const ux = Math.sin(p.hdg * R), uy = Math.cos(p.hdg * R), [cr, cg, cb] = hex3(p.colour);
        // (on the globe: the place on the sphere at that height from the view's middle, and per instance its longitude,
        // latitude and that height, for the frame of east, north and up there and the flat map it is blended with)
        const put = (i, up) => {
          if (gt) { const P = sphere(p.pose.lon, p.pose.lat, up); inst[i] = P[0] - O[0]; inst[i + 1] = P[1] - O[1]; inst[i + 2] = P[2] - O[2]; }
          inst[i + 16] = lon; inst[i + 17] = lat; inst[i + 18] = up;
        };
        let i = at[mi]++ * ST;
        inst[i] = x; inst[i + 1] = y; inst[i + 2] = hz; put(i, u);
        inst[i + 3] = ux; inst[i + 4] = uy; inst[i + 5] = s;
        inst[i + 6] = p.pitch * R; inst[i + 7] = p.roll * R; inst[i + 8] = cr; inst[i + 9] = cg; inst[i + 10] = cb; inst[i + 11] = p.alpha;
        inst[i + 12] = sp.fixed ? 1 : p.gear; inst[i + 13] = ((parseInt(p.hex, 16) || 0) % 9973) / 9973 * 7;
        // the shadow straight under it (from zoom 9: further out it is too small to see): its own outline from above
        // (wings, tail, engines), turned with its heading. Drawn twice: the core, darker, and a little wider and
        // fainter for a soft edge; the higher it flies the more of it is edge (the core fades out by 3 km)
        if (shadows) {
          const kh = Math.min(1, h / 3000), si = SH[p.model];
          for (const [spread, a] of [[1, 0.3 * (1 - kh)], [1.07 + 0.28 * kh, 0.1 + 0.05 * (1 - kh)]]) {
            i = at[si]++ * ST;
            inst[i] = x; inst[i + 1] = y; inst[i + 2] = 0.15 / mpu; put(i, 0.15 / RU);
            inst[i + 3] = ux; inst[i + 4] = uy; inst[i + 5] = s;
            inst[i + 6] = spread; inst[i + 7] = 0; inst[i + 8] = 0; inst[i + 9] = 0; inst[i + 10] = 0;
            inst[i + 11] = p.alpha * a; inst[i + 12] = 0; inst[i + 13] = 0;
          }
        }
        if (stalks && h > 30) {
          i = at[STALK]++ * ST;
          inst[i] = x; inst[i + 1] = y; inst[i + 2] = 0; put(i, 0);
          inst[i + 3] = 1; inst[i + 4] = 0; inst[i + 5] = (1.2 * mpp) / (gt ? RU : mpu);
          inst[i + 6] = 0; inst[i + 7] = 0; inst[i + 8] = 0.04; inst[i + 9] = 0.07; inst[i + 10] = 0.12; inst[i + 11] = p.alpha * 0.55; inst[i + 12] = gt ? u : hz; inst[i + 13] = 0;
        }
      }
      // (the route's pieces: from a place along its way east and north for a length, rising, so wide; dashed beyond
      // the aircraft; and the lines down from the flown part)
      for (const q of rt.pieces) {
        const i = at[ROUTE]++ * ST, k = gt ? 1 / RU : 1 / (EARTH * Math.cos(q.lat * R)), up = drawnHeight(q.h);
        if (gt) { const P = sphere(q.lon, q.lat, up / RU); inst[i] = P[0] - O[0]; inst[i + 1] = P[1] - O[1]; inst[i + 2] = P[2] - O[2]; }
        else { const [mx, my] = merc(q.lon, q.lat); inst[i] = mx - origin[0]; inst[i + 1] = my - origin[1]; inst[i + 2] = up * k; }
        inst[i + 3] = q.e; inst[i + 4] = q.n; inst[i + 5] = q.len * k;
        inst[i + 6] = q.w * mpp * k; inst[i + 7] = (drawnHeight(q.h2) - up) * k; inst[i + 8] = q.col[0]; inst[i + 9] = q.col[1]; inst[i + 10] = q.col[2]; inst[i + 11] = q.a;
        inst[i + 12] = q.dash ? 1 : 0; inst[i + 13] = q.at * k;
        inst[i + 16] = q.lon * R; inst[i + 17] = q.lat * R; inst[i + 18] = gt ? up / RU : up * k;
      }
      for (const q of rt.drops) {
        const i = at[STALK]++ * ST, k = gt ? 1 / RU : 1 / (EARTH * Math.cos(q.lat * R)), up = drawnHeight(q.h);
        if (gt) { const P = sphere(q.lon, q.lat, 0); inst[i] = P[0] - O[0]; inst[i + 1] = P[1] - O[1]; inst[i + 2] = P[2] - O[2]; }
        else { const [mx, my] = merc(q.lon, q.lat); inst[i] = mx - origin[0]; inst[i + 1] = my - origin[1]; inst[i + 2] = 0; }
        inst[i + 3] = 1; inst[i + 4] = 0; inst[i + 5] = 1.2 * mpp * k;
        inst[i + 6] = 0; inst[i + 7] = 0; inst[i + 8] = q.col[0]; inst[i + 9] = q.col[1]; inst[i + 10] = q.col[2]; inst[i + 11] = 0.4; inst[i + 12] = up * k; inst[i + 13] = 0;
        inst[i + 16] = q.lon * R; inst[i + 17] = q.lat * R; inst[i + 18] = 0;
      }
      if (n) {
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, n * ST), gl.DYNAMIC_DRAW);
        gl.useProgram(prog.p);
        gl.uniformMatrix4fv(prog.u.u_matrix, false, gt ? gm : m);
        gl.uniform1f(prog.u.u_globe, gt);
        if (gt) { gl.uniformMatrix4fv(prog.u.u_flat, false, m); gl.uniform2f(prog.u.u_morg, origin[0], origin[1]); }
        gl.uniform1f(prog.u.u_dash, (7 * mpp) / unit);
        gl.uniform1f(prog.u.u_pxm, mpp / unit);
        // (far out a turning propeller only strobes at that size: it stands still there)
        if (prog.u.u_time) gl.uniform1f(prog.u.u_time, shadows ? tm % 600 : 0);
        gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
        gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(vao);
        // each model's outline first (no depth written), then the models (depth written), and only then the shadows and
        // lines (tested against that depth, none written): an aircraft is nearer than the ground under it, so its shadow
        // and line never lie on the aircraft itself (drawn before it, the soft shadow darkened the model as it moved)
        gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
        // (far out, below zoom 9, the planes are tested only against each other, not the map: a few pixels high over a
        // ground hundreds of kilometres away, their depth and the map's fought from frame to frame and every plane
        // flickered; up there nothing on the map stands in front of them (no houses that far out), and the far side of
        // the globe is left out before. Each plane still hides its own far wing)
        if (sep) { gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthMask(false); }
        // (far out the outline is layered too, so it writes its depth: a lower plane's body then stays under it)
        gl.uniform1f(prog.u.u_sep, sep ? 1 : 0);
        // (the map gives each of its layers a thin slice of the depth range; far out the planes take all of it, the
        // depth already cleared, so their layers stay apart)
        const range = sep ? gl.getParameter(gl.DEPTH_RANGE) : null;
        if (sep) { gl.depthRange(0, 1); gl.depthMask(true); }
        gl.uniform1f(prog.u.u_outline, 1);
        for (let mi = 0; mi < SHADOW; mi++) drawMesh(mi, starts[mi], counts[mi]);
        gl.uniform1f(prog.u.u_outline, 0);
        gl.depthMask(true);
        for (let mi = 0; mi < SHADOW; mi++) drawMesh(mi, starts[mi], counts[mi]);
        gl.depthMask(false);
        for (let mi = SHADOW; mi < STALK; mi++) drawMesh(mi, starts[mi], counts[mi]);
        drawMesh(STALK, starts[STALK], counts[STALK]);
        drawMesh(ROUTE, starts[ROUTE], counts[ROUTE]);
        if (range) gl.depthRange(range[0], range[1]);
        gl.depthMask(true);
        gl.bindVertexArray(null);
      }
      if (TEST) { const dt = performance.now() - t0; stats.frames++; stats.ms += dt; stats.max = Math.max(stats.max, dt); }
      // (the fastest moves its pixels; a propeller or rotor close up turns: frames then as the setting allows)
      pace(drawn.length, shadows && drawn.some((d) => d.mi < SHADOW && geo.spins[d.mi]) ? Infinity : fastest);
    },
  };
  function drawMesh(mi, start, count) {
    if (!count) return;
    const g = geo.meshes[mi];
    const baseOff = start * ST * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [name, size, off] of INST) {
      const loc = prog.a[name];
      if (loc != null && loc >= 0) gl.vertexAttribPointer(loc, size, gl.FLOAT, false, ST * 4, baseOff + off * 4);
    }
    gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, g.first * 2, count);
  }
  const INST = [["i_pos", 3, 0], ["i_dir", 2, 3], ["i_s", 1, 5], ["i_att", 2, 6], ["i_col", 4, 8], ["i_h", 1, 12], ["i_ph", 1, 13], ["i_ll", 3, 16]];
  let planeVb = null, planeIb = null;
  // every GL object of the aircraft: deleted when the layer leaves the map, or only forgotten when the context they
  // were made in is lost (then made anew on first use, see setup and the badges' atlas)
  function dropGl(del) {
    if (del && gl) {
      for (const p of [prog, progTag]) if (p) gl.deleteProgram(p.p);
      for (const b of [instBuf, tagBuf, tagIdx, planeVb, planeIb]) if (b) gl.deleteBuffer(b);
      if (vao) gl.deleteVertexArray(vao);
      if (atlasTex) gl.deleteTexture(atlasTex);
    }
    prog = progTag = vao = instBuf = tagBuf = tagIdx = planeVb = planeIb = atlasTex = null;
    tagCap = 0; atlasDirty = true;
  }
  function setup() {
    geo ||= geometry();
    stats.verts = geo.v.length / 10;
    counts ||= new Int32Array(geo.meshes.length); starts ||= new Int32Array(geo.meshes.length);
    prog = program(gl, PLANE_VS, PLANE_FS);
    progTag = program(gl, TAG_VS, TAG_FS);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = (planeVb = gl.createBuffer()), ib = (planeIb = gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, geo.v, gl.STATIC_DRAW);
    for (const [name, size, off] of [["a_p", 3, 0], ["a_n", 3, 3], ["a_m", 1, 6], ["a_o", 3, 7]]) {
      const loc = prog.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 40, off * 4); gl.vertexAttribDivisor(loc, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.ix, gl.STATIC_DRAW);
    instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [name] of INST) {
      const loc = prog.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    tagBuf = gl.createBuffer(); tagIdx = gl.createBuffer();
  }

  /* ---------- the badges: the callsign in the airline's colour, above the model, from mid zoom ---------- */
  const SW = 128, SH = 32, COLS = 8, ROWS = 32, slots = new Map();
  let atlas = null, atlasTex = null, atlasDirty = false, tagV = new Float32Array(64 * 32), slotUse = 0;
  function slotFor(p) {
    const sos = p.sq === "7700";
    if (p.slot >= 0 && slots.get(p.slot)?.hex === p.hex && slots.get(p.slot)?.label === p.label && slots.get(p.slot)?.sos === sos) { slots.get(p.slot).seen = ++slotUse; return p.slot; }
    let slot = -1;
    if (slots.size < COLS * ROWS) slot = slots.size;
    else { let old = Infinity; for (const [k, v] of slots) if (v.seen < old) { old = v.seen; slot = k; } }
    slots.set(slot, { hex: p.hex, label: p.label, seen: ++slotUse, sos });
    if (!atlas) { atlas = document.createElement("canvas"); atlas.width = SW * COLS; atlas.height = SH * ROWS; }
    const g = atlas.getContext("2d"), x = (slot % COLS) * SW, y = Math.floor(slot / COLS) * SH;
    g.clearRect(x, y, SW, SH);
    g.font = '700 22px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    const w = Math.min(SW - 2, Math.ceil(g.measureText(p.label).width) + 16);
    p.tagW = w;
    // (squawking 7700, a general emergency: the rim red)
    g.fillStyle = sos ? "#E0242B" : "#0A121E"; rr(g, x + 1, y + 1, w, SH - 2, 6); g.fill();
    g.fillStyle = p.colour; rr(g, x + 3.5, y + 3.5, w - 5, SH - 7, 4); g.fill();
    g.fillStyle = inkOn(p.colour); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(p.label, x + 1 + w / 2, y + SH / 2 + 1, w - 8);
    atlasDirty = true;
    p.slot = slot;
    return slot;
  }
  const badgeLayer = {
    id: "aircraft-badges", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 9 || !drawn.length || !progTag) return;
      // (a badge only where it does not cover another, far out: on screen in a grid of 60 by 24 px)
      const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight, taken = new Set();
      const list = drawn.slice().sort((a, b) => (b.p.base.air - a.p.base.air) || (a.p.hex < b.p.hex ? -1 : 1));
      let n = 0;
      if (tagV.length < list.length * 28) tagV = new Float32Array(list.length * 56);
      for (const d of list) {
        const px = ((d.sx + 1) / 2) * W, py = ((1 - d.sy) / 2) * H;
        // (none on the aircraft flown along with: the camera is right behind it)
        if (d.p.hex === rideHex) continue;
        if (z < 12) { const k = Math.floor(px / 60) + ":" + Math.floor(py / 24); if (taken.has(k)) continue; taken.add(k); }
        const slot = slotFor(d.p), w = d.p.tagW || 80, sc = z < 11 ? 0.62 : 0.72, hw = (w * sc) / 2, hh = (SH * sc) / 2 - 1, lift = 22;
        const u0 = ((slot % COLS) * SW + 1) / atlas.width, u1 = ((slot % COLS) * SW + 1 + w) / atlas.width;
        const v0 = (Math.floor(slot / COLS) * SH) / atlas.height, v1 = (Math.floor(slot / COLS) * SH + SH) / atlas.height, a = d.p.alpha;
        let i = n * 32;
        for (const [ox, oy, u, v] of [[-hw, -hh - lift, u0, v0], [hw, -hh - lift, u1, v0], [hw, hh - lift, u1, v1], [-hw, hh - lift, u0, v1]]) {
          tagV[i] = d.sx; tagV[i + 1] = d.sy; tagV[i + 2] = 0; tagV[i + 3] = ox; tagV[i + 4] = oy; tagV[i + 5] = u; tagV[i + 6] = v; tagV[i + 7] = a; i += 8;
        }
        d.tag = [px - hw, py - hh - lift - hh, px + hw, py + hh - lift + hh];
        n++;
      }
      if (!n) return;
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      if (!atlasTex) {
        atlasTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        atlasDirty = true;
      } else gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      if (atlasDirty) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); atlasDirty = false; }
      gl.useProgram(progTag.p);
      gl.uniform2f(progTag.u.u_px, (2 * devicePixelRatio) / gl.drawingBufferWidth, (2 * devicePixelRatio) / gl.drawingBufferHeight);
      gl.uniform1i(progTag.u.u_tex, 0);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, tagBuf); gl.bufferData(gl.ARRAY_BUFFER, tagV.subarray(0, n * 32), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tagIdx);
      if (n > tagCap) {
        tagCap = Math.max(64, n * 2);
        const ix = new Uint16Array(tagCap * 6);
        for (let k = 0; k < tagCap; k++) { const a = k * 4; ix.set([a, a + 1, a + 2, a, a + 2, a + 3], k * 6); }
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      }
      for (const [name, size, off] of [["a_pos", 3, 0], ["a_off", 2, 3], ["a_uv", 2, 5], ["a_alpha", 1, 7]]) {
        const loc = progTag.a[name];
        if (loc == null || loc < 0) continue;
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off * 4);
      }
      gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
    },
  };

  // the next frame: while aircraft are in view about 30 a second (60 if chosen), but never more often than they move a
  // pixel (far out a jet crosses a pixel in a quarter second or more); to save power at most 10 a second. None while
  // none is in view: the readings ask for a frame when they come
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  function pace(count, pxPerSec) {
    if (!count || nextFrame || document.hidden) return;
    let ms = fpsMode === "60" ? 1000 / 60 : 1000 / 30;
    // (slow on screen, far out: fewer frames, but never under 10 a second, so they still glide instead of stepping)
    if (pxPerSec > 0) ms = Math.max(ms, Math.min(100, 1000 / pxPerSec));
    if (fpsMode === "eco" || calm.matches) ms = Math.max(ms, 100);
    nextFrame = setTimeout(() => { nextFrame = 0; if (!document.hidden) map.triggerRepaint(); }, Math.max(0, ms - 4));
  }

  map.addLayer(modelLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer(badgeLayer);

  for (const ev of ["movestart", "click", "touchstart", "mousedown", "wheel"]) map.on(ev, () => { lastInput = performance.now(); if (!pollTimer && !busy) schedule(0); });
  // a view somewhere else (a jump, a search): read at once, not after the pause
  map.on("moveend", () => {
    const b = viewBox();
    // (or no reading under way at all: zoomed in from too far out, the readings had stopped)
    if (!want || b[0] < want[0] || b[2] > want[2] || b[1] < want[1] || b[3] > want[3] || (!pollTimer && !busy)) schedule(150);
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { schedule(0); map.triggerRepaint(); } });
  schedule(0);

  // a tap: the nearest aircraft (its model or its badge) within a finger's width
  function nearest(point) {
    if (!on || !drawn.length) return null;
    const reach = matchMedia("(pointer: coarse)").matches ? 28 : 18;
    const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight;
    let best = null, bd = reach;
    for (const d of drawn) {
      const px = ((d.sx + 1) / 2) * W, py = ((1 - d.sy) / 2) * H;
      let dd = Math.hypot(px - point.x, py - point.y);
      if (d.tag && point.x >= d.tag[0] && point.x <= d.tag[2] && point.y >= d.tag[1] && point.y <= d.tag[3]) dd = 0;
      if (dd < bd) { bd = dd; best = d.p; }
    }
    return best;
  }
  function hit(point) {
    const best = nearest(point);
    if (best) onTap(best.hex);
    return !!best;
  }
  // the pointer resting on an aircraft (a mouse, not a finger): its details asked for ahead of a click
  let hoverAt = 0, hovered = null;
  map.on("mousemove", (e) => {
    const now = performance.now();
    if (now - hoverAt < 150) return;
    hoverAt = now;
    const p = nearest(e.point);
    if (p && p.hex !== hovered) onHover(p.hex);
    hovered = p?.hex ?? null;
  });
  function get(hex) {
    const p = planes.get(hex);
    if (!p || !p.pose) return null;
    // (its route as the relay worked it out ahead: both airports with their places, or none that fits ("-"), or not
    // known yet (""); its take-off as seen by the relay and the landing it expects, in the relay's seconds)
    const [f, t] = p.rt && p.rt !== "-" ? p.rt.split("-") : [];
    const place = (icao) => (apInfo.has(icao) ? { icao, ...apInfo.get(icao) } : null);
    const route = f && place(f) && place(t) ? { from: place(f), to: place(t) } : null;
    return { hex, cs: p.cs, t: p.t, r: p.r, cls: p.cls, model: p.model, st: p.st, alt: p.alt, gs: p.gsKt, vr: p.vrFpm, trk: p.base.trk, ground: !p.base.air,
      lat: p.pose.lat, lon: p.pose.lon, colour: p.colour, label: p.label, age: Date.now() - p.seen, real: p.real,
      route, routeKnown: p.rt === "-" || !!route, airline: (p.cs || p.owner || p.lastCs) ? alInfo.get((p.cs || p.owner || p.lastCs).slice(0, 3)) || null : null,
      lastCs: p.cs ? null : p.lastCs || null, lastCsT: p.cs ? null : p.lastCsT || null, owner: p.owner || null, squawk: p.sq || null,
      // (another airline flying the airframe: a wet lease, whose aircraft it is)
      operator: p.owner && /^[A-Z]{3}\d/.test(p.cs || "") && p.cs.slice(0, 3) !== p.owner ? alInfo.get(p.owner) || p.owner : null, prop: p.spec.eng === "prop" || p.spec.kind !== "jet",
      dep: p.dep ? { t: p.dep, est: !!p.depEst } : null, eta: p.eta || null, usual: p.usual || null, relayOffset: offset ?? 0,
      goAround: performance.now() - (p.goAround ?? -1e9) < 90000 };
  }
  // (?test: every aircraft, and where those drawn are on screen)
  if (TEST) window.__aircraft = () => {
    const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight, at = new Map(drawn.map((d) => [d.p.hex, [((d.sx + 1) / 2) * W, ((1 - d.sy) / 2) * H]]));
    return [...planes.values()].map((p) => ({ hex: p.hex, cs: p.cs, cls: p.cls, t: p.t, model: p.model, st: p.st, pose: p.pose, hdg: p.hdg, trk: p.base?.trk, gs: p.base?.gs,
      pitch: p.pitch, roll: p.roll, gear: p.gear, air: p.base?.air, rw: p.rw ? { ref: p.rw.r.ref, icao: p.rw.r.ap.icao, hd: p.rw.r.hd, mode: p.rw.mode, K: p.rw.K, s: p.onRw?.s, x: p.onRw?.x } : null,
      screen: at.get(p.hex) || null }));
  };
  return {
    hit, get,
    show(v) { on = v; if (v) schedule(0); else { clearTimeout(pollTimer); pollTimer = 0; clear(); } map.triggerRepaint(); },
    fps(mode) { fpsMode = mode; map.triggerRepaint(); },
    // (flying along with an aircraft: the relay reads its area before others; null ends it)
    ride(hex) { rideHex = hex || null; schedule(0); },
    // (an aircraft's route over the map: { hex, trail (the relay's), to: { lat, lon } or null }; null takes it away)
    showRoute,
    // (where an aircraft is drawn right now, moved on from the last frame by the speed it is drawn with: for a camera
    // that follows it without lagging a frame behind; heading, pitch, height drawn, length)
    poseNow(hex) {
      const p = planes.get(hex);
      if (!p?.pose || !p.free) return null;
      const dt = Math.min(0.1, (performance.now() - lastPoseAt) / 1000), F = p.free, cl = Math.cos(p.pose.lat * R);
      return { lat: p.pose.lat + ((F.vn || 0) * dt) / 111320, lon: p.pose.lon + ((F.ve || 0) * dt) / (111320 * cl), h: p.pose.h + (F.vz || 0) * dt,
        drawnH: drawnHeight(p.pose.h + (F.vz || 0) * dt), hdg: p.hdg + (F.om || 0) * dt, pitch: p.pitch, roll: p.roll, v: Math.hypot(F.ve || 0, F.vn || 0), L: p.spec.L,
        scale: lastScale.get(hex) || 1, alpha: p.alpha ?? 1, air: !!p.base?.air };
    },
    // (the aircraft flown along with in the cockpit view: not drawn, the camera is inside it)
    hide(hex) { hidden = hex || null; map.triggerRepaint(); },
    sources: () => sources,
    colour: airlineColour, ink: inkOn,
    ok: () => Date.now() - lastOk < 30000,
  };
}

/* ---------- shaders ---------- */
// one corner of a model: in its own metres (x forward, y left, z up; the origin on the ground under the main gear),
// banked (roll about x), pitched (about y), turned to its heading (i_dir: east and north of its nose) and moved to its
// place (i_pos: Mercator, relative to the middle of the view; i_s: Mercator units per model metre, already enlarged far
// out; on the globe i_pos is on the unit sphere, i_s in its units, and east, north and up are those at i_ll, its
// longitude and latitude, see place()). The gear (material 8) folds to its bay (a_o) as i_h goes to 0; a propeller or rotor disc (9) carries its own
// flat coordinates and blade count in a_o. The shadow is a quad stretched to the wings' width (i_att.x); the line down
// to the shadow a unit box stretched to the height (i_h). The outline pass pushes every corner out along its normal and
// paints it in ink (not the gear, not the discs)
const PLANE_VS = `#version 300 es
uniform mat4 u_matrix; uniform float u_outline; uniform float u_pxm; uniform float u_sep;
uniform float u_globe; uniform mat4 u_flat; uniform vec2 u_morg;
in vec3 a_p; in vec3 a_n; in float a_m; in vec3 a_o;
in vec3 i_pos; in vec2 i_dir; in float i_s; in vec2 i_att; in vec4 i_col; in float i_h; in float i_ph; in vec3 i_ll;
out vec3 v_n; out vec3 v_c; out float v_a; out float v_m; out float v_z; out vec2 v_uv; out float v_bl;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
// a point L east, north and up of i_pos (in i_pos's units) on the screen. Flat: Mercator (y to the south). On the
// globe: along east, north and up at i_ll on the unit sphere; while the globe turns into the flat map (u_globe between
// 0 and 1) blended with the same point on the flat map (Mercator units are the sphere's over 2 pi cos(latitude); i_ll.z
// the height of i_pos), as MapLibre blends its tiles
vec4 place(vec3 L) {
  if (u_globe <= 0.0) return u_matrix * vec4(i_pos.x + L.x, i_pos.y - L.y, i_pos.z + L.z, 1.0);
  float co = cos(i_ll.x), so = sin(i_ll.x), cl = cos(i_ll.y), sl = sin(i_ll.y);
  vec3 E = vec3(co, 0.0, -so), N = vec3(-sl * so, cl, -sl * co), U = vec3(so * cl, sl, co * cl);
  vec4 g = u_matrix * vec4(i_pos + E * L.x + N * L.y + U * L.z, 1.0);
  if (u_globe >= 0.999) return g;
  float k = 1.0 / (6.2831853 * cl);
  vec2 m = vec2(i_ll.x / 6.2831853 + 0.5, 0.5 - log(tan(0.78539816 + i_ll.y * 0.5)) / 6.2831853) - u_morg;
  vec4 f = u_flat * vec4(m.x + L.x * k, m.y - L.y * k, (i_ll.z + L.z) * k, 1.0);
  return mix(f, g, u_globe);
}
void main() {
  vec3 p = a_p, n = a_n;
  v_m = a_m; v_uv = a_p.xy; v_bl = 0.0; v_z = 0.0;
  v_c = i_col.rgb; v_a = i_col.a;
  vec2 f = i_dir, l = vec2(-i_dir.y, i_dir.x);
  if (a_m > 9.5 && a_m < 10.5) {
    // a piece of a route: from i_pos along i_dir for i_s, i_att.x wide, rising i_att.y; dashed when i_h is 1, its
    // length so far i_ph (for the dashes to run on from piece to piece)
    vec2 side = vec2(-i_dir.y, i_dir.x);
    v_z = i_ph + p.x * i_s; v_bl = i_h; v_n = vec3(0.0, 0.0, 1.0); v_m = 10.0;
    gl_Position = place(vec3(i_dir * (p.x * i_s) + side * (p.y * i_att.x), i_att.y * p.x));
    return;
  }
  if (a_m > 6.5 && a_m < 7.5) {
    // the line from the ground up to the aircraft
    v_z = p.z * i_h; v_n = vec3(0.0, 0.0, 1.0);
    gl_Position = place(vec3(p.x * i_s, p.y * i_s, p.z * i_h));
    if (u_sep > 0.5) gl_Position.z = 0.97 * gl_Position.w;
    return;
  }
  if (a_m > 4.5 && a_m < 5.5) {
    // (the shadow: the model's outline from above, in its own metres on the ground, spread by i_att.x; a_n.z its
    // strength there: a rotor's disc is fainter than the body)
    vec2 en = (f * p.x + l * p.y) * i_att.x;
    v_n = a_n;
    gl_Position = place(vec3(en * i_s, 0.0));
    // (layered: under every plane)
    if (u_sep > 0.5) gl_Position.z = 0.97 * gl_Position.w;
    return;
  }
  if (u_outline > 0.5 && a_m > 7.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  if (a_m > 7.5 && a_m < 8.5) p = mix(a_o, p, i_h);
  if (a_m > 8.5) { v_uv = a_o.xy; v_bl = a_o.z; v_z = i_ph; }
  mat3 att = ry(-i_att.x) * rx(i_att.y);
  // (the outline about a pixel and a half wide, whatever the model's size, along the corner's normal averaged over
  // the faces that meet there, so the outline is one closed hull)
  if (u_outline > 0.5) p += a_o * 1.5 * u_pxm / i_s;
  p = att * p; n = att * n;
  vec2 en = f * p.x + l * p.y;
  vec2 ne = f * n.x + l * n.y;
  v_n = vec3(ne, n.z);
  if (u_outline > 0.5) v_m = -1.0;
  // (close in, two planes standing over each other at a gate (drawn larger than they are, and their positions a
  // little off) have their wings at the same height, and the two fought over those pixels: each is lifted by its own
  // fraction of a metre, so one is always above)
  float lift = u_sep > 0.5 ? 0.0 : fract(i_ph * 0.142857) * 1.5;
  gl_Position = place(vec3(en * i_s, (p.z + lift) * i_s));
  // (far out each plane is drawn many times its size, and two near each other then cut through one another in space,
  // a different part of each missing every frame as they move: there every plane gets its own thin layer of depth,
  // the higher one in front (a little spread for the same height), its own shape kept inside it, the outline just behind)
  if (u_sep > 0.5) {
    // (by height in steps of 300 m, and within a step by a number fixed per aircraft: two planes at the same flight
    // level keep their order, where a number from their positions swapped it as they moved and they flickered)
    float hm = floor(i_ll.z * 6378137.0 / 300.0) * 300.0 + fract(i_ph * 0.142857) * 299.0;
    float d = 0.9 - clamp(hm / 16000.0, 0.0, 1.0) * 0.8 - clamp(p.z / 40.0, -0.5, 0.5) * 4e-5 + (u_outline > 0.5 ? 4e-5 : 0.0);
    gl_Position.z = d * gl_Position.w;
  }
}`;
// the paint: white body, the airline's colour on the tail and the winglets, dark windows and intakes, grey engines, a
// light belly, dark grey gear; the sun from the north-east and high as on the vehicles; the shadow a soft dark patch,
// the line dashed; a propeller or rotor: its blades turning over a faint disc
const PLANE_FS = `#version 300 es
precision highp float; uniform float u_dash; uniform float u_time;
in vec3 v_n; in vec3 v_c; in float v_a; in float v_m; in float v_z; in vec2 v_uv; in float v_bl; out vec4 o;
void main() {
  if (v_m < -0.5) { o = vec4(0.04, 0.07, 0.12, 1.0) * v_a; return; }
  int m = int(floor(v_m + 0.5));
  if (m == 5) { o = vec4(0.04, 0.07, 0.12, 1.0) * v_a * v_n.z; return; }
  if (m == 7) { if (fract(v_z / max(u_dash, 1e-12)) > 0.55) discard; o = vec4(v_c, 1.0) * v_a; return; }
  if (m == 10) { if (v_bl > 0.5 && fract(v_z / max(u_dash * 1.8, 1e-12)) > 0.55) discard; o = vec4(v_c, 1.0) * v_a; return; }
  if (m == 9) {
    float r = length(v_uv);
    if (r > 1.0) discard;
    float nb = abs(v_bl), turn = v_bl > 0.0 ? 9.0 : 3.5;
    float a = atan(v_uv.y, v_uv.x) + u_time * turn + v_z;
    float fr = fract(a * nb / 6.2831853), d = min(fr, 1.0 - fr);
    if (d < 0.035 + 0.09 * (1.0 - r) || r < 0.12) { o = vec4(0.11, 0.12, 0.14, 1.0) * 0.9 * v_a; return; }
    o = vec4(0.5, 0.52, 0.55, 1.0) * 0.14 * v_a;
    return;
  }
  vec3 c = vec3(0.93, 0.93, 0.92);
  if (m == 1) c = v_c;
  else if (m == 2) c = vec3(0.07, 0.09, 0.12);
  else if (m == 3) c = vec3(0.55, 0.6, 0.67);
  else if (m == 4) c = vec3(0.78, 0.8, 0.83);
  else if (m == 6) c = vec3(0.16, 0.18, 0.2);
  else if (m == 8) c = vec3(0.24, 0.26, 0.29);
  vec3 N = normalize(v_n), L = normalize(vec3(0.45, 0.62, 0.68));
  float lit = 0.58 + 0.42 * max(dot(N, L), 0.0) + 0.08 * N.z;
  o = vec4(c * lit, 1.0) * v_a;
}`;
// (a badge: at its aircraft's place on the screen as the models' frame projected it, flat or on the globe)
const TAG_VS = `#version 300 es
uniform vec2 u_px; in vec3 a_pos; in vec2 a_off; in vec2 a_uv; in float a_alpha; out vec2 v_uv; out float v_alpha;
void main() {
  v_uv = a_uv; v_alpha = a_alpha;
  gl_Position = vec4(a_pos.xy + vec2(a_off.x, -a_off.y) * u_px, 0.0, 1.0);
}`;
const TAG_FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; in vec2 v_uv; in float v_alpha; out vec4 o;
void main() { o = texture(u_tex, v_uv) * v_alpha; }`;

/* ---------- the models: built once from SPEC, in metres, each in detail and plain (for far out); materials: 0 body,
   1 tail, 2 windows and intakes, 3 engines, 4 belly, 5 shadow, 6 dark parts, 7 the line, 8 gear, 9 propeller disc.
   Exported for the checks ---------- */
export function geometry() {
  const v = [], ix = [], extra = [], meshes = [], detail = {}, low = {}, spins = [];
  // the outline from above of the model being built (in detail), for its shadow: convex pieces that do not overlap
  // (the fuselage in strips, the wings and tailplanes from its sides out, the engines' parts ahead of the wing), so the
  // shadow is the same darkness everywhere; [x, y] in model metres, each piece with its strength
  let plan = null;
  const piece = (pts, k = 1) => { if (plan) plan.push({ pts, k }); };
  const both = (pts, k = 1) => { piece(pts, k); piece(pts.map(([x, y]) => [x, -y]), k); };
  // (the fuselage's half width at x, from its stations [x, half width])
  const widthAt = (fus, x) => { for (let i = 0; i + 1 < fus.length; i++) if (x >= fus[i][0] && x <= fus[i + 1][0]) return fus[i][1] + ((fus[i + 1][1] - fus[i][1]) * (x - fus[i][0])) / (fus[i + 1][0] - fus[i][0] || 1); return 0; };
  const strip = (fus) => { for (let i = 0; i + 1 < fus.length; i++) piece([[fus[i][0], -fus[i][1]], [fus[i + 1][0], -fus[i + 1][1]], [fus[i + 1][0], fus[i + 1][1]], [fus[i][0], fus[i][1]]]); };
  // a wing or tailplane from the fuselage's side out: trailing edge x0 and leading edge x1 at the middle, half span,
  // the tip's leading edge `sweep` further back with chord `tip`
  const planWing = (fus, x0, x1, span, sweep, tip) => {
    // (at the fuselage's side, a share k of the half span out: the leading edge swept back by that share, the chord
    // between the root's and the tip's)
    const y0 = Math.min(span * 0.9, widthAt(fus, (x0 + x1) / 2)), k = y0 / span, lk = x1 - sweep * k, ck = (x1 - x0) + (tip - (x1 - x0)) * k;
    both([[lk, y0], [x1 - sweep, span], [x1 - sweep - tip, span], [lk - ck, y0]]);
  };
  const vert = (p, n, m, o) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); extra.push(o || null); return v.length / 7 - 1; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // a flat face (three or four corners), its normal pointing away from `inside`; o: the gear's bay or a disc's own
  // coordinates (a function of the corner), else nothing
  function face(pts, m, inside, o = null) {
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    const c = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
    if (inside && (n[0] * (c[0] - inside[0]) + n[1] * (c[1] - inside[1]) + n[2] * (c[2] - inside[2])) < 0) n = n.map((x) => -x);
    const i = pts.map((p) => vert(p, n, m, typeof o === "function" ? o(p) : o));
    ix.push(i[0], i[1], i[2]);
    if (i.length === 4) ix.push(i[0], i[2], i[3]);
  }
  // a body of revolution along x: stations [x, half width, z of its middle, half height], n sides; the ends closed (the
  // front one in `front`'s material: an intake). Faces low on it in `belly`'s material
  function tube(st, n, m, { belly = null, front = null, y0 = 0 } = {}) {
    const ring = ([x, r, z, rz]) => Array.from({ length: n }, (_, k) => { const a = (k / n) * 2 * Math.PI; return [x, y0 + r * Math.cos(a), z + (rz ?? r * 0.97) * Math.sin(a)]; });
    const rings = st.map(ring);
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % n], c = rings[i + 1][(k + 1) % n], d = rings[i + 1][k];
      const lo = st[i][2] - (st[i][3] ?? st[i][1]) * 0.3, mm = belly != null && a[2] < lo && b[2] < lo ? belly : m;
      face([a, d, c, b], mm, [(st[i][0] + st[i + 1][0]) / 2, y0, (st[i][2] + st[i + 1][2]) / 2]);
    }
    for (const [i, out, mm] of [[0, -1, m], [rings.length - 1, 1, front ?? m]]) {
      const c = [st[i][0], y0, st[i][2]], r = rings[i];
      for (let k = 0; k < n; k++) face([c, r[k], r[(k + 1) % n]], mm, [c[0] - out, y0, c[2]]);
    }
  }
  // a wing (or tailplane): root from x0 (trailing edge) to x1 (leading edge) at height z, half span `span`, the tip's
  // leading edge `sweep` further back with chord `tip`, `thick` thick at the root (less at the tip), the tip `dz` higher
  function wing(x0, x1, z, span, sweep, tip, thick, dz, m) {
    for (const side of [1, -1]) {
      const r0 = [x0, 0, z], r1 = [x1, 0, z], t1 = [x1 - sweep, side * span, z + dz], t0 = [x1 - sweep - tip, side * span, z + dz];
      const top = [[r0, 1], [r1, 1], [t1, 0.4], [t0, 0.4]].map(([p, k]) => [p[0], p[1], p[2] + (thick / 2) * k]);
      const bot = [[r0, 1], [r1, 1], [t1, 0.4], [t0, 0.4]].map(([p, k]) => [p[0], p[1], p[2] - (thick / 2) * k]);
      const mid = [(x0 + x1) / 2 - sweep / 2, (side * span) / 2, z + dz / 2];
      face(top, m, [mid[0], mid[1], mid[2] - 50]);
      face(bot, m, [mid[0], mid[1], mid[2] + 50]);
      face([top[1], top[2], bot[2], bot[1]], m, [mid[0] - 50, mid[1], mid[2]]);
      face([top[0], top[3], bot[3], bot[0]], m, [mid[0] + 50, mid[1], mid[2]]);
      face([top[2], top[3], bot[3], bot[2]], m, [mid[0], 0, mid[2]]);
    }
  }
  // an upright plate (the fin; at y a winglet): base from x0 to x1 at height z, height h, its top `sweep` back with chord
  // `tip`, `thick` thick, the top leaning `lean` sideways
  function fin(x0, x1, z, h, sweep, tip, thick, m, y = 0, lean = 0) {
    const b0 = [x0, y, z], b1 = [x1, y, z], t1 = [x1 - sweep, y + lean, z + h], t0 = [x1 - sweep - tip, y + lean, z + h];
    const side = (s) => [b0, b1, t1, t0].map((p) => [p[0], p[1] + (s * thick) / 2, p[2]]);
    const L = side(1), Rt = side(-1), mid = [(x0 + x1) / 2, y, z + h / 2];
    face(L, m, [mid[0], y - 50, mid[2]]);
    face(Rt, m, [mid[0], y + 50, mid[2]]);
    face([L[1], L[2], Rt[2], Rt[1]], m, [mid[0] - 50, y, mid[2]]);
    face([L[2], L[3], Rt[3], Rt[2]], m, [mid[0], y, mid[2] - 50]);
    face([L[0], L[3], Rt[3], Rt[0]], m, [mid[0] + 50, y, mid[2]]);
  }
  // a box between two corners, o as in face()
  function box(a, b, m, o = null) {
    const [x0, y0, z0] = a, [x1, y1, z1] = b, c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    for (const q of [[P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)], [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)],
      [P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)], [P(0, 0, 0), P(0, 1, 0), P(0, 1, 1), P(0, 0, 1)], [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)]]) face(q, m, c, o);
  }
  // a gear leg with its wheels: from its bay at height `top` down to the ground (z0), wheels of radius wr, the bogie
  // `bogie` wheel radii long and `wide` wide; folds up into the bay
  function gear(x, y, top, z0, wr, bogie, wide) {
    const bay = [x, y, top];
    box([x - 0.12, y - 0.1, z0 + wr], [x + 0.12, y + 0.1, top], 8, bay);
    box([x - wr * bogie, y - wr * wide, z0], [x + wr * bogie, y + wr * wide, z0 + 2 * wr], 8, bay);
  }
  // a propeller (axis x, facing forward), a rotor (axis z) or a tail rotor (axis y): a disc whose blades the fragment
  // shader turns (blades < 0: a rotor, turning slower)
  function disc(c, rad, blades, axis, sides) {
    const P = (a) => (axis === "x" ? [c[0], c[1] + rad * Math.cos(a), c[2] + rad * Math.sin(a)] : axis === "y" ? [c[0] + rad * Math.cos(a), c[1], c[2] + rad * Math.sin(a)] : [c[0] + rad * Math.cos(a), c[1] + rad * Math.sin(a), c[2]]);
    const local = (p) => (axis === "x" ? [(p[1] - c[1]) / rad, (p[2] - c[2]) / rad, blades] : axis === "y" ? [(p[0] - c[0]) / rad, (p[2] - c[2]) / rad, blades] : [(p[0] - c[0]) / rad, (p[1] - c[1]) / rad, blades]);
    const back = axis === "x" ? [c[0] - 1, c[1], c[2]] : axis === "y" ? [c[0], c[1] - 1, c[2]] : [c[0], c[1], c[2] - 1];
    for (let k = 0; k < sides; k++) face([c, P((k / sides) * 2 * Math.PI), P(((k + 1) / sides) * 2 * Math.PI)], 9, back, local);
  }

  // an airliner, a business jet or a turboprop: fuselage, wings, tail, engines, gear. Built about the middle of the
  // fuselage; returns how to move it so that the main gear stands at the origin on the ground
  function airliner(sp, hi) {
    const { L, S, D } = sp, r = D / 2, rz = sp.deck ? r * 1.18 : r * 0.97, n = hi ? 10 : 6, prop = sp.eng === "prop";
    const nose = prop ? 0.1 : 0.13, tail = prop ? 0.3 : 0.24;
    const st = [[-L / 2, r * 0.12, rz * 0.62, rz * 0.12], [-L / 2 + L * 0.1, r * 0.5, rz * 0.35, rz * 0.55], [-L / 2 + L * tail, r, 0, rz], [L / 2 - L * nose, r, 0, rz],
      [L / 2 - L * nose * 0.45, r * 0.82, -rz * 0.1, rz * 0.8], [L / 2 - L * 0.012, r * 0.36, -rz * 0.3, rz * 0.36], [L / 2, r * 0.05, -rz * 0.34, rz * 0.05]];
    tube(st, n, 0, { belly: 4 });
    if (sp.hump) tube([[L / 2 - L * 0.38, r * 0.2, rz * 0.82, rz * 0.1], [L / 2 - L * 0.32, r * 0.52, rz * 0.62, rz * 0.48], [L / 2 - L * 0.16, r * 0.55, rz * 0.62, rz * 0.5], [L / 2 - L * 0.08, r * 0.3, rz * 0.62, rz * 0.3]], hi ? 8 : 5, 0);
    // (the windscreen, and in detail the cabin's windows on both sides: a point on the fuselage at x, angle a)
    const at = (x, a, out = 1.02) => {
      let i = 0; while (i + 2 < st.length && st[i + 1][0] < x) i++;
      const [x0, r0, z0, h0] = st[i], [x1, r1, z1, h1] = st[i + 1], u = (x - x0) / (x1 - x0);
      return [x, (r0 + (r1 - r0) * u) * Math.cos(a) * out, z0 + (z1 - z0) * u + (h0 + (h1 - h0) * u) * Math.sin(a) * out];
    };
    const w0 = L / 2 - L * nose * 0.62, w1 = L / 2 - L * nose * 0.3;
    if (hi) {
      for (const [a0, a1] of [[0.45, 1.25], [1.89, 2.69]]) face([at(w0, a0), at(w1, a0 + 0.05), at(w1, a1 - 0.05), at(w0, a1)], 2, [0, 0, 0]);
      const [xa, xb, a0, a1] = prop ? [-L / 2 + L * 0.32, L / 2 - L * 0.14, 0.12, 0.3] : [-L / 2 + L * 0.26, L / 2 - L * 0.16, 0.2, 0.36];
      for (const s of [1, -1]) face([at(xa, a0, 1.01), at(xb, a0, 1.01), at(xb, a1, 1.01), at(xa, a1, 1.01)].map((p) => [p[0], s * p[1], p[2]]), 2, [0, 0, 0]);
    }
    // the wing: chord at the root about 17 % of the length (turboprops: a straight one, a tenth of the span deep), its
    // leading edge a little ahead of the middle; low (jets) or on top (turboprops)
    const cr = prop ? S * 0.095 : Math.min(L * 0.19, S * 0.2), ct = prop ? cr * 0.55 : cr * 0.26, xw = prop ? L * 0.06 : L * 0.09 + cr * 0.35;
    const zw = sp.high ? rz * 0.88 : -rz * 0.5, sweepX = (S / 2) * Math.tan(sp.sw * R), dz = sp.high ? -S * 0.004 : S * 0.028;
    wing(xw - cr, xw, zw, S / 2, sweepX, ct, sp.high ? r * 0.22 : r * 0.3, dz, 0);
    const lead = (y) => xw - (y / (S / 2)) * sweepX, chord = (y) => cr + (ct - cr) * (y / (S / 2)), zAt = (y) => zw + dz * (y / (S / 2));
    if (sp.wl && hi) for (const s of [1, -1]) fin(lead(S / 2) - ct, lead(S / 2), zAt(S / 2), sp.wl, sp.wl * 0.55, ct * 0.45, Math.max(0.08, r * 0.05), 1, s * (S / 2 - 0.05), s * sp.wl * 0.12);
    // the tail: the fin in the airline's colour; the tailplane low at the back, or on top of the fin (T-tail)
    const finH = (sp.tt ? L * 0.15 : L * 0.155) * (S < 20 ? 1.1 : 1), fc = L * (prop ? 0.16 : 0.17), fx0 = -L / 2 + L * 0.02, fx1 = fx0 + fc, fSweep = finH * Math.tan((prop ? 32 : 40) * R);
    fin(fx0, fx1, rz * 0.45, finH, fSweep, fc * (sp.tt ? 0.7 : 0.42), Math.max(0.12, r * 0.1), 1);
    const tSpan = (S * (sp.tt ? 0.27 : 0.34)) / 2, tc = L * 0.085;
    if (sp.tt) wing(fx1 - fSweep - tc * 0.9, fx1 - fSweep + tc * 0.1, rz * 0.45 + finH - 0.15, tSpan, tSpan * 0.4, tc * 0.55, r * 0.12, 0, 0);
    else wing(-L / 2 + L * 0.04, -L / 2 + L * 0.04 + tc, rz * 0.32, tSpan, tSpan * Math.tan(32 * R), tc * 0.4, r * 0.14, tSpan * 0.06, 0);
    // the engines
    const en = hi ? 8 : 4, ed = sp.ed, el = sp.el;
    const nacelle = (xf, y, z) => tube(hi ? [[xf - el, ed * 0.28, z], [xf - el * 0.8, ed * 0.42, z], [xf - el * 0.3, ed * 0.5, z], [xf - 0.03 * el, ed * 0.5, z], [xf, ed * 0.43, z]]
      : [[xf - el, ed * 0.3, z], [xf - el * 0.3, ed * 0.5, z], [xf, ed * 0.45, z]], en, 3, { y0: y, front: 2 });
    let mainY = Math.max(r * 0.95, S * 0.095), mainTop = zw;
    const mainX = prop ? xw - cr * 0.5 : xw - cr * 0.55;
    if (sp.eng === "wing") for (const f of sp.ey) for (const s of [1, -1]) {
      const y = f * (S / 2), xf = lead(y) + el * 0.55, z = zAt(y) - ed * 0.62 - r * 0.08;
      nacelle(xf, s * y, z);
      if (hi) box([lead(y) - chord(y) * 0.4, s * y - 0.12, z + ed * 0.3], [xf - el * 0.3, s * y + 0.12, zAt(y)], 3);
    }
    if (sp.eng === "rear") for (const s of [1, -1]) {
      const y = s * (r + ed * 0.6 + 0.15), xf = -L / 2 + L * 0.36, z = rz * 0.3;
      nacelle(xf, y, z);
      box([xf - el * 0.75, Math.min(0, y), z - 0.1], [xf - el * 0.3, Math.max(0, y), z + 0.1], 3);
    }
    if (prop) for (const s of [1, -1]) {
      const y = sp.ey[0] * (S / 2), xf = lead(y) + el * 0.42, z = sp.high ? zw - ed * 0.35 : zw + ed * 0.1;
      tube(hi ? [[xf - el, ed * 0.15, z - ed * 0.05], [xf - el * 0.6, ed * 0.48, z], [xf - el * 0.15, ed * 0.5, z], [xf, ed * 0.32, z], [xf + ed * 0.45, ed * 0.05, z]]
        : [[xf - el, ed * 0.15, z - ed * 0.05], [xf - el * 0.4, ed * 0.5, z], [xf + ed * 0.45, ed * 0.05, z]], en, 3, { y0: s * y });
      disc([xf + ed * 0.2, s * y, z], sp.pd / 2, sp.props, "x", hi ? 16 : 10);
      if (sp.high) { mainY = y; mainTop = z - ed * 0.4; }
    }
    // the outline from above, for the shadow
    if (plan) {
      const fus = st.map((q) => [q[0], q[1]]);
      strip(fus);
      planWing(fus, xw - cr, xw, S / 2, sweepX, ct);
      if (sp.tt) planWing(fus, fx1 - fSweep - tc * 0.9, fx1 - fSweep + tc * 0.1, tSpan, tSpan * 0.4, tc * 0.55);
      else planWing(fus, -L / 2 + L * 0.04, -L / 2 + L * 0.04 + tc, tSpan, tSpan * Math.tan(32 * R), tc * 0.4);
      // (the engines: on the wing the part ahead of its leading edge; on the tail beside the fuselage)
      if (sp.eng === "wing" || prop) for (const f of sp.ey) {
        const y = f * (S / 2), front = sp.eng === "wing" ? lead(y) + el * 0.55 : lead(y) + el * 0.42 + ed * 0.45, x0 = lead(Math.max(0, y - ed / 2));
        if (front > x0) both([[x0, y - ed / 2], [front, y - ed * 0.35], [front, y + ed * 0.35], [x0, y + ed / 2]]);
      }
      if (sp.eng === "rear") { const y = r + ed * 0.6 + 0.15, xf = -L / 2 + L * 0.36; both([[xf - el, y - ed / 2], [xf, y - ed / 2], [xf, y + ed / 2], [xf - el, y + ed / 2]]); }
    }
    // the gear: nose gear under the cockpit, main gear under the wing (high-winged turboprops: under the nacelles)
    const ground = -(rz + sp.hb), wr = clamp(D * 0.16, 0.28, 0.65), wide = S > 50;
    if (hi) {
      gear(L / 2 - L * 0.11, 0, -rz * 0.7, ground, wr * 0.8, 1, 0.5);
      for (const s of [1, -1]) gear(mainX, s * mainY, mainTop, ground, wr, wide ? 2.2 : 1, wide ? 0.9 : 0.75);
      if (sp.deck || sp.hump) for (const s of [1, -1]) gear(mainX - wr * 2.5, s * r * 0.55, -rz * 0.7, ground, wr, 2.2, 0.8);
    }
    return { dx: -mainX, dz: -ground };
  }
  // a small single-engined aeroplane: a cabin narrowing to the tail, a straight wing high or low, the propeller at the
  // nose, fixed or folding gear
  function single(sp, hi) {
    const { L, S, D } = sp, r = D / 2, n = hi ? 8 : 6;
    tube([[-L / 2, r * 0.18, r * 0.35], [-L / 2 + L * 0.35, r * 0.6, r * 0.18], [-L / 2 + L * 0.6, r, r * 0.05], [L / 2 - L * 0.2, r, 0], [L / 2 - L * 0.06, r * 0.75, -r * 0.1], [L / 2, r * 0.3, -r * 0.1]], n, 0, { belly: 4 });
    const cw = Math.max(1.3, S * 0.13), xw = L / 2 - L * 0.28, zw = sp.high ? r * 1.0 : -r * 0.6;
    face([[xw + 0.15, r * 0.7, r * 0.75], [xw + 0.85, r * 0.6, r * 0.45], [xw + 0.85, -r * 0.6, r * 0.45], [xw + 0.15, -r * 0.7, r * 0.75]].map((p) => [p[0] + (sp.high ? 0.2 : -0.4), p[1], p[2] + 0.03]), 2, [0, 0, -5]);
    wing(xw - cw, xw, zw, S / 2, 0.15, cw * 0.75, 0.16, sp.high ? 0 : S * 0.03, 0);
    const finH = L * 0.2, fc = L * 0.16;
    fin(-L / 2 + 0.05, -L / 2 + fc, r * 0.3, finH, finH * 0.5, fc * (sp.tt ? 0.75 : 0.45), 0.1, 1);
    if (sp.tt) wing(-L / 2 + fc - finH * 0.5 - L * 0.09, -L / 2 + fc - finH * 0.5, r * 0.3 + finH, S * 0.18, 0.15, L * 0.07, 0.08, 0, 0);
    else wing(-L / 2 + 0.05, -L / 2 + 0.05 + L * 0.11, r * 0.3, S * 0.18, 0.15, L * 0.08, 0.08, 0, 0);
    tube([[L / 2, r * 0.3, -r * 0.1], [L / 2 + 0.25, r * 0.06, -r * 0.1]], n, 6);
    disc([L / 2 + 0.06, 0, -r * 0.1], sp.pd / 2, sp.props, "x", hi ? 14 : 10);
    if (plan) {
      const fus = [[-L / 2, r * 0.18], [-L / 2 + L * 0.35, r * 0.6], [-L / 2 + L * 0.6, r], [L / 2 - L * 0.2, r], [L / 2 - L * 0.06, r * 0.75], [L / 2, r * 0.3]];
      strip(fus);
      planWing(fus, xw - cw, xw, S / 2, 0.15, cw * 0.75);
      if (sp.tt) planWing(fus, -L / 2 + fc - finH * 0.5 - L * 0.09, -L / 2 + fc - finH * 0.5, S * 0.18, 0.15, L * 0.07);
      else planWing(fus, -L / 2 + 0.05, -L / 2 + 0.05 + L * 0.11, S * 0.18, 0.15, L * 0.08);
    }
    const ground = -(r + sp.hb), wr = 0.22 * Math.max(1, D / 1.2), mainX = xw - cw * 0.8;
    if (hi) {
      gear(L / 2 - L * 0.1, 0, -r * 0.5, ground, wr * 0.85, 1, 0.4);
      for (const s of [1, -1]) gear(mainX, s * Math.max(r * 1.2, S * 0.12), sp.high ? -r * 0.6 : zw, ground, wr, 1, 0.4);
    }
    return { dx: -mainX, dz: -ground };
  }
  // a helicopter: the cabin, the tail boom, the fin, the skids, the main rotor and the tail rotor turning
  function heli(sp, hi) {
    const { L, D } = sp, r = D / 2, n = hi ? 8 : 6, body = L * 0.42;
    tube([[-body * 0.45, r * 0.45, r * 0.15], [-body * 0.2, r * 0.95, 0], [body * 0.25, r, 0], [body * 0.45, r * 0.75, -r * 0.15], [body * 0.55, r * 0.25, -r * 0.25]], n, 0, { belly: 4 });
    face([[body * 0.3, r * 0.75, r * 0.45], [body * 0.5, r * 0.6, -r * 0.05], [body * 0.5, -r * 0.6, -r * 0.05], [body * 0.3, -r * 0.75, r * 0.45]].map((p) => [p[0], p[1], p[2] + 0.03]), 2, [0, 0, -5]);
    tube([[-L * 0.62, 0.12, r * 0.5], [-body * 0.4, r * 0.32, r * 0.3]], hi ? 6 : 4, 0);
    fin(-L * 0.63, -L * 0.53, r * 0.4, r * 1.6, r * 0.5, L * 0.05, 0.08, 1);
    wing(-L * 0.58, -L * 0.53, r * 0.5, r * 1.1, 0, L * 0.04, 0.06, 0, 0);
    tube([[-0.5, r * 0.25, r + 0.1], [0.6, r * 0.25, r + 0.1]], 5, 6);
    if (plan) {
      const fus = [[-body * 0.45, r * 0.45], [-body * 0.2, r * 0.95], [body * 0.25, r], [body * 0.45, r * 0.75], [body * 0.55, r * 0.25]];
      strip(fus);
      // (the tail boom up to the cabin, and the main rotor's disc, faint; over the cabin a little darker, as a real one)
      piece([[-L * 0.62, -0.12], [-body * 0.45, -r * 0.3], [-body * 0.45, r * 0.3], [-L * 0.62, 0.12]]);
      const ri = 0.01, ro = sp.S / 2, n = 20;
      if (ro > ri) for (let k = 0; k < n; k++) {
        const a0 = (k / n) * 2 * Math.PI, a1 = ((k + 1) / n) * 2 * Math.PI;
        if (Math.cos((a0 + a1) / 2) < -0.92 && ro > L * 0.3) continue;   // (where the boom runs through it)
        piece([[ri * Math.cos(a0), ri * Math.sin(a0)], [ro * Math.cos(a0), ro * Math.sin(a0)], [ro * Math.cos(a1), ro * Math.sin(a1)], [ri * Math.cos(a1), ri * Math.sin(a1)]], 0.35);
      }
    }
    const ground = -(r + 0.55);
    for (const s of [1, -1]) {
      box([-body * 0.4, s * r * 0.9 - 0.05, ground], [body * 0.45, s * r * 0.9 + 0.05, ground + 0.1], 8);
      if (hi) for (const x of [-body * 0.2, body * 0.25]) box([x - 0.05, s * r * 0.75 - 0.04, ground], [x + 0.05, s * r * 0.75 + 0.04, -r * 0.6], 8);
    }
    disc([0, 0, r + 0.35], sp.S / 2, -sp.rotor, "z", hi ? 20 : 12);
    disc([-L * 0.6, r * 0.12 + 0.08, r * 1.2], L * 0.08, -2, "y", 8);
    return { dx: 0, dz: -ground };
  }

  // each model twice: in detail (windows, pylons, gear) and plain; then the shadow and the line
  const plans = {};
  for (const [id, sp] of Object.entries(SPEC)) for (const hi of [true, false]) {
    const first = ix.length, v0 = v.length / 7;
    plan = hi ? [] : null;
    const { dx, dz } = (sp.kind === "heli" ? heli : sp.kind === "single" ? single : airliner)(sp, hi);
    if (hi) plans[id] = plan.map((q) => ({ k: q.k, pts: q.pts.map(([x, y]) => [x + dx, y]) }));
    plan = null;
    // (moved so that the main gear stands at the origin; the discs last, drawn over what is behind them)
    for (let i = v0; i < v.length / 7; i++) {
      v[i * 7] += dx; v[i * 7 + 2] += dz;
      if (v[i * 7 + 6] === 8 && extra[i]) extra[i] = [extra[i][0] + dx, extra[i][1], extra[i][2] + dz];
    }
    const tris = [];
    for (let i = first; i < ix.length; i += 3) tris.push(ix.slice(i, i + 3));
    tris.sort((a, b) => (v[a[0] * 7 + 6] === 9) - (v[b[0] * 7 + 6] === 9));
    ix.length = first; for (const t of tris) ix.push(...t);
    (hi ? detail : low)[id] = meshes.length;
    spins.push(hi && sp.kind !== "jet");
    meshes.push({ id, hi, first, count: ix.length - first, verts: v.length / 7 - v0 });
  }
  // each model's shadow: its outline from above as flat triangles (the normal's z: the strength), one mesh a model
  const shadow = meshes.length, shadowOf = {};
  for (const [id, pieces] of Object.entries(plans)) {
    const first = ix.length;
    for (const { pts, k } of pieces) {
      const i = pts.map(([x, y]) => vert([x, y, 0], [0, 0, k], 5));
      for (let j = 1; j + 1 < i.length; j++) ix.push(i[0], i[j], i[j + 1]);
    }
    shadowOf[id] = meshes.length;
    meshes.push({ first, count: ix.length - first }); spins.push(false);
  }
  let first = ix.length;
  { const n = [0, 0, 1], b = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]; for (let k = 0; k < 4; k++) { const [x0, y0] = b[k], [x1, y1] = b[(k + 1) % 4]; const i = [vert([x0, y0, 0], n, 7), vert([x1, y1, 0], n, 7), vert([x1, y1, 1], n, 7), vert([x0, y0, 1], n, 7)]; ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); } }
  const stalk = meshes.length; meshes.push({ first, count: ix.length - first }); spins.push(false);
  // a route's piece: a flat strip from 0 to 1 along, half a unit to each side
  first = ix.length;
  { const n = [0, 0, 1], a = vert([0, -0.5, 0], n, 10), b = vert([1, -0.5, 0], n, 10), c = vert([1, 0.5, 0], n, 10), d = vert([0, 0.5, 0], n, 10); ix.push(a, b, c, a, c, d); }
  const route = meshes.length; meshes.push({ first, count: ix.length - first }); spins.push(false);
  if (v.length / 7 > 65535) throw new Error("aircraft models: too many corners for 16-bit indices");
  // per corner a second vector: for the outline the average of every face's normal at the same place (in the same
  // model), so pushing the corners out leaves no cracks; for the gear its bay, for a disc its own coordinates
  const out = new Float32Array((v.length / 7) * 10);
  for (const m of meshes) {
    const ids = new Set(ix.slice(m.first, m.first + m.count)), at = new Map();
    const key = (i) => [0, 1, 2].map((j) => Math.round(v[i * 7 + j] * 100)).join(",");
    for (const i of ids) {
      if (extra[i]) continue;
      const k = key(i), s = at.get(k) || at.set(k, [0, 0, 0]).get(k);
      for (let j = 0; j < 3; j++) s[j] += v[i * 7 + 3 + j];
    }
    for (const i of ids) {
      for (let j = 0; j < 7; j++) out[i * 10 + j] = v[i * 7 + j];
      if (extra[i]) { for (let j = 0; j < 3; j++) out[i * 10 + 7 + j] = extra[i][j]; continue; }
      const s = at.get(key(i)), l = Math.hypot(...s) || 1;
      for (let j = 0; j < 3; j++) out[i * 10 + 7 + j] = s[j] / l;
    }
  }
  return { v: out, ix: new Uint16Array(ix), meshes, detail, low, shadow, shadowOf, stalk, route, spins, plans };
}

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  // (the shaders go with the program: deleted with it in onRemove)
  gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn(gl.getProgramInfoLog(p));
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
const hexCache = new Map();
function hex3(h) {
  let c = hexCache.get(h);
  if (!c) { c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); hexCache.set(h, c); }
  return c;
}
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
