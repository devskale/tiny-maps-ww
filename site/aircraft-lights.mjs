// The aircraft's exterior lights, drawn by site/aircraft.mjs over its models (docs/aircraft.md): per type family at
// the places the real ones have them, switched as crews switch them, one instanced draw for all.
// - Navigation (position) lights: steady red on the left wingtip, green on the right, white aft (the tail cone; on
//   Boeings the wingtips' trailing edges), whenever the aircraft is powered (always here). Each shines into its own
//   sector as the rules have it: red and green from dead ahead to 110 degrees out to their side (a few degrees across the nose, softly), white 70 degrees
//   either side of dead astern; seen from steeply above or below all of them show
// - Anti-collision beacons, red: on top of the fuselage over the wing and under its belly (on T-tailed turboprops,
//   regional and business jets, light aircraft and helicopters on top of the fin), on from the first movement
//   (push-back, taxiing out) until three minutes after the aircraft has come to a stop on the ground: the engines are
//   off by then. One pulse per cycle, alternating top and bottom, a soft rotating pulse
// - Strobes, white, on the wingtips (and the tail cone of airliners): on from entering the runway, in the air, off once
//   the aircraft has left the runway after landing; Airbus a double flash, the others a single one
// - Landing lights (the wing roots, on light aircraft and helicopters the nose) on the runway and in the air below
//   10,000 ft; taxi and runway turn-off lights on the nose gear while taxiing and on the runway (only with the gear
//   down); a bright cone straight ahead, from the side the lit fixture only
// - Logo lights: the fin lit at night, below 10,000 ft and with the engines running (airliners only)
// The flash budget: per aircraft and cycle (1.1 to 1.25 s, its phase and length from its address) at most three
// pulses (the strobes' two, the beacon's one), so no area of the screen flashes more than three times a second, far
// out where one aircraft's lights share a few pixels too. A pulse that began and ended between two frames (the layer
// draws 10 a second when little moves) is still shown in the next. With reduced motion the strobes and beacons glow
// steadily instead. Brighter at dusk and night (the sun at the aircraft under 4 degrees, fully night at -6), subtle
// by day; the positions from the models' own corners (wingtips, tail cone, fin, fuselage), worked out once
// No DOM in here but matchMedia and the ?test hooks.

const R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// a point L east, north and up of i_pos on the screen (flat, on the globe, or blended between): shared with the
// models' vertex shader in site/aircraft.mjs, so the lights sit exactly on the model
export const PLACE_GLSL = `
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
}`;

// colours (linear-ish, the core goes white-hot in its middle)
const RED = [1, 0.1, 0.07], GREEN = [0.1, 1, 0.4], WHITE = [1, 0.98, 0.94], BEACON = [1, 0.12, 0.06], STROBE = [0.92, 0.96, 1], LAMP = [1, 0.93, 0.8], LOGO = [1, 0.96, 0.88];
// the kinds the vertex shader tells apart: all round, a sector in the horizontal (nav), a beam ahead (landing, taxi),
// seen from above (top beacon), from below (belly beacon), a soft wash (the lit fin)
const OMNI = 0, SECTOR = 1, BEAM = 2, TOP = 3, BOTTOM = 4, WASH = 5;
// floats per light: i_pos (3) i_ll (3) i_off (3) i_col (4: rgb, intensity) i_aim (3) i_cone (2: kind, cos of the half
// angle) i_sz (3: core metres in i_pos units, least core px, glow radius in cores)
const NF = 21;
const AIRBUS = new Set(["a320", "a330", "a340", "a350", "a380", "a220"]);
const BOEING_AFT = new Set(["b737", "b757", "b767", "b777", "b787", "b747"]);
const FIN_BEACON = new Set(["atr", "dh8", "crj", "erj", "rj85", "biz", "ga", "twin", "heli", "milprop"]);
const NO_BELLY = new Set(["ga", "twin", "heli"]);
const LOGO_FAM = new Set(["a320", "a330", "a340", "a350", "a380", "a220", "b737", "b757", "b767", "b777", "b787", "b747", "ejet", "crj", "md80", "md11", "rj85"]);

// per model its lights' places in its own metres (x forward, y left, z up, the origin on the ground under the main
// gear), read off the detail model's corners by material: 0 the fuselage, 1 the fin, 4 wings and tailplanes, 8 the gear
export function anchorsOf(geo, SPEC) {
  const out = {}, v = geo.v, S = geo.stride, ix = geo.ix;
  for (const [id, mi] of Object.entries(geo.detail)) {
    const sp = SPEC[id], mesh = geo.meshes[mi];
    if (!sp || !mesh) continue;
    let tipY = 0, finTop = -1e9, finX = 0, finZ0 = 1e9, finXs = 0, finN = 0, tailX = 1e9, noseX = -1e9, gearX = -1e9, gearZ = 0, gearZ0 = 1e9;
    const hw = (sp.D || 3) / 2;
    // (first pass: the extremes)
    for (let k = mesh.first; k < mesh.first + mesh.count; k++) {
      const o = ix[k] * S, x = v[o], y = v[o + 1], z = v[o + 2], m = v[o + 6];
      if (m === 4) tipY = Math.max(tipY, Math.abs(y));
      else if (m === 1) { if (z > finTop) { finTop = z; finX = x; } finZ0 = Math.min(finZ0, z); finXs += x; finN++; }
      else if (m === 0) { tailX = Math.min(tailX, x); noseX = Math.max(noseX, x); }
      else if (m > 7.5 && m < 8.5 && x > gearX) gearX = x;
    }
    // (second pass: the wingtip's leading and trailing edge and height, the tail cone's height, the wing root's
    // leading edge, the nose gear's foot)
    let tipLE = -1e9, tipTE = 1e9, tipZ = 0, tipN = 0, tailZ = 0, tailN = 0;
    for (let k = mesh.first; k < mesh.first + mesh.count; k++) {
      const o = ix[k] * S, x = v[o], y = Math.abs(v[o + 1]), z = v[o + 2], m = v[o + 6];
      if (m === 4 && y > tipY * 0.97) { tipLE = Math.max(tipLE, x); tipTE = Math.min(tipTE, x); tipZ += z; tipN++; }
      if (m === 0 && x < tailX + 0.4) { tailZ += z; tailN++; }
      if (m > 7.5 && m < 8.5 && x > gearX - 1.2) { gearZ0 = Math.min(gearZ0, z); gearZ = Math.max(gearZ, z); }
    }
    tipZ = tipN ? tipZ / tipN : 1; tailZ = tailN ? tailZ / tailN : 2;
    // (the wing root's leading edge, a metre out from the fuselage: from the tip's along the sweep and down the dihedral;
    // the model has corners only at the wing's stations)
    const yL = hw + 0.9, inb = Math.max(0, tipY - yL);
    const rootLE = tipLE + inb * Math.tan(((sp.sw || 0) + 3) * R), rootZ = tipZ - inb * Math.tan((sp.dih ?? (sp.high ? 0 : 5)) * R);
    // (the beacons over and under the fuselage a few metres behind the wing root's leading edge)
    const bx = rootLE - Math.min(4, sp.L * 0.08);
    // (along the fuselage's top and belly line close by: it has corners only at its stations, the A380's few and far
    // between, with the belly fairing's in between)
    let top = -1e9, bot = 1e9;
    for (let k = mesh.first; k < mesh.first + mesh.count; k++) {
      const o = ix[k] * S, x = v[o], z = v[o + 2];
      if (v[o + 6] !== 0 || Math.abs(v[o + 1]) > hw * 0.5) continue;
      if (Math.abs(x - bx) < 6) top = Math.max(top, z);
      if (Math.abs(x - bx) < 3) bot = Math.min(bot, z);
    }
    if (bot > 1e8) bot = sp.hb || 0.5;
    if (top < -1e8) { top = (sp.hb || 1) + (sp.Dh || sp.D || 2); bot = sp.hb || 0.5; }
    const fam = sp.fam, heli = sp.kind === "heli", small = fam === "ga" || fam === "twin" || heli;
    const finH = finTop > -1e8 ? finTop - finZ0 : 0;
    out[id] = {
      tip: [tipLE - 0.15, tipY, tipZ], tipTE: [tipTE + 0.1, tipY, tipZ],
      tail: [tailX - 0.1, 0, tailZ],
      top: FIN_BEACON.has(fam) && finTop > -1e8 ? [finX, 0, finTop + 0.15] : [bx, 0, top + 0.12],
      bot: [bx, 0, bot - 0.12],
      fin: finN ? [finXs / finN, 0, finZ0 + finH * 0.55] : null, finH,
      // (landing lights: the wing roots' leading edge, a light aircraft's or a helicopter's nose)
      land: small ? [noseX - 0.2, sp.kind === "single" ? 0.25 : 0, sp.kind === "single" ? (sp.hb || 0.4) + (sp.D || 1.2) * 0.35 : Math.max(0.4, bot + 0.1)] : [rootLE + 0.1, yL, rootZ],
      gear: !sp.fixed && gearX > -1e8 ? [gearX + 0.1, 0, Math.max(0.6, gearZ0 + (gearZ - gearZ0) * 0.45)] : null,
      double: AIRBUS.has(fam), aftTips: BOEING_AFT.has(fam), belly: !NO_BELLY.has(fam), strobes: !heli,
      tailStrobe: sp.kind === "jet" && fam !== "biz", logo: LOGO_FAM.has(fam), small,
    };
  }
  return out;
}

// the sun's height in degrees at a place and time (as sunEl in site/runway-lights.mjs, copied: that module comes later)
function sunEl(lat, lon, ms) {
  const d = ms / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * R - ra, la = lat * R;
  return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) / R;
}

const ease = (v, want, k) => { v += ((want ? 1 : 0) - v) * k; return v < 0.002 ? 0 : v > 0.998 ? 1 : v; };
// a pulse at `o` seconds into every cycle of P (phase ph): rising over `rise`, held `hold`, fading with `fall`; a pulse
// that began after the frame before (tp) and is already fading still shows at its peak (the frame would miss it). Returns its level;
// LAST.k the cycle it belongs to (for the beacons' alternation)
const LAST = { k: 0 };
function pulse(t, tp, P, ph, o, rise, hold, fall) {
  const k = Math.floor((t + ph - o) / P), e = k * P + o - ph, age = t - e;
  LAST.k = k;
  let v = age < rise ? age / rise : age < rise + hold ? 1 : Math.exp(-(age - rise - hold) / fall);
  if (v < 0.03) v = 0;
  if (age > rise + hold && v < 0.6 && e > tp) v = 0.85;
  return v;
}

export function createAircraftLights(geo, SPEC, { TEST = false } = {}) {
  const A = anchorsOf(geo, SPEC);
  const calm = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  let gl = null, prog = null, vao = null, quadBuf = null, instBuf = null, data = new Float32Array(NF * 2048), cap = 0;
  let tPrev = -1, lastMs = 0;
  const stats = { frames: 0, ms: 0, max: 0, lights: 0, planes: 0 };
  if (TEST && typeof window !== "undefined") { window.__airLightStats = stats; window.__airLightsOf = (hex) => states.get(hex) || null; }
  const states = new Map();   // (?test: the last frame's levels per aircraft)

  // what is switched on, eased over a quarter second (no light pops on or off), on p.lt
  function levels(p, t, dt, nowMs) {
    const L = p.lt || (p.lt = { run: null, nav: 1, bcn: 0, strb: 0, land: 0, taxi: 0, logo: 0, sun: 90, sunAt: -1e9, P: 0, ph: 0 });
    if (!L.P) { const h = parseInt(p.hex, 16) || 0; L.P = 1.1 + ((h % 97) / 97) * 0.15; L.ph = ((h % 1013) / 1013) * L.P; L.sunAt = -1e9 - (h % 60000); }
    const b = p.base, sp = p.spec, air = !!b?.air && p.pose.h > 0.5, gs = b?.gs || 0, moving = air || gs > 0.5;
    // (the engines running: from the first movement until three minutes standing on the ground; one first seen
    // standing is taken as parked, its engines off)
    if (moving) L.run = t;
    const run = L.run != null && t - L.run < 180;
    const rw = p.rw, onRw = !air && (!!(rw?.target && rw.K > 0.3 && (rw.mode === "to" || rw.mode === "out" || rw.mode === "app")) || p.gr?.rwS != null);
    const ftLow = air ? (p.alt == null || p.alt < 10000) : true;
    if (nowMs - L.sunAt > 60000) { L.sun = sunEl(p.pose.lat, p.pose.lon, Date.now()); L.sunAt = nowMs; }
    const sun = TEST && window.__lightsSun != null ? window.__lightsSun : L.sun, night = smooth(4, -6, sun);
    const taxiing = !air && run && gs > 1.5;
    const k = Math.min(1, dt * 5);
    L.bcn = ease(L.bcn, run, k);
    L.strb = ease(L.strb, air || onRw, k);
    L.land = ease(L.land, (air && ftLow) || (onRw && run), k);
    L.taxi = ease(L.taxi, taxiing || (onRw && run && gs > 1.5), k);
    L.logo = ease(L.logo, night > 0.05 && run && ftLow, k);
    L.night = night; L.onRw = onRw; L.air = air;
    return L;
  }

  // one light into the buffer: a point of the model (its metres) turned with the aircraft (R: the frame's turn), its
  // aim turned the same way
  let n = 0, nFlash = 0;
  const T = { ux: 0, uy: 1, cp: 1, spn: 0, cr: 1, sr: 0, s: 1, lift: 0, i0: 0, inst: null, pk: 1 };
  function put(x, y, z, ax, ay, az, col, int, kind, cosH, size, px, glow) {
    if (int < 0.01) return;
    if ((n + 1) * NF > data.length) { const b = new Float32Array(data.length * 2); b.set(data); data = b; }
    const o = n++ * NF, I = T.inst, i0 = T.i0;
    data[o] = I[i0]; data[o + 1] = I[i0 + 1]; data[o + 2] = I[i0 + 2];
    data[o + 3] = I[i0 + 16]; data[o + 4] = I[i0 + 17]; data[o + 5] = I[i0 + 18];
    // (roll about x, then pitch about y (nose up positive), then the heading: as the models' att in the shader)
    let y1 = T.cr * y - T.sr * z, z1 = T.sr * y + T.cr * z, x2 = T.cp * x - T.spn * z1, z2 = T.spn * x + T.cp * z1;
    data[o + 6] = (T.ux * x2 - T.uy * y1) * T.s; data[o + 7] = (T.uy * x2 + T.ux * y1) * T.s; data[o + 8] = (z2 + T.lift) * T.s;
    data[o + 9] = col[0]; data[o + 10] = col[1]; data[o + 11] = col[2]; data[o + 12] = int;
    y1 = T.cr * ay - T.sr * az; z1 = T.sr * ay + T.cr * az; x2 = T.cp * ax - T.spn * z1; z2 = T.spn * ax + T.cp * z1;
    data[o + 13] = T.ux * x2 - T.uy * y1; data[o + 14] = T.uy * x2 + T.ux * y1; data[o + 15] = z2;
    data[o + 16] = kind; data[o + 17] = cosH; data[o + 18] = size * T.s; data[o + 19] = px * T.pk; data[o + 20] = glow;
  }
  const C55 = Math.cos(50 * R), S55 = Math.sin(50 * R), COS55 = Math.cos(62 * R), COS70 = Math.cos(70 * R), DOWN = Math.sin(3 * R), DC = Math.cos(3 * R);

  // the frame: every drawn aircraft's lights (d.ii its instance in `inst`, see aircraft.mjs), then one draw
  // ctx: { drawn, inst, view (V: t, m, g, O), sep, z, origin, cssW, cssH }
  function frame(g, ctx) {
    gl = g;
    const t0 = TEST ? performance.now() : 0, nowMs = performance.now();
    let t = nowMs / 1000;
    if (TEST && window.__lightsT != null) t = window.__lightsT;
    if (TEST && window.__airLightsOff) { tPrev = t; return; }
    // (after a pause, or the clock set anew, no pulse is taken as missed)
    const dt = tPrev < 0 ? 0 : clamp(t - tPrev, 0, 0.5), tp = tPrev < 0 || t - tPrev > 0.5 || t < tPrev ? t : tPrev;
    tPrev = t; lastMs = nowMs;
    const { drawn, inst, view, sep, z } = ctx, steady = calm.matches;
    // (far out the lights fade: from zoom 9 down to 4.5 all of them, and the flashing ones sooner, from 10.5 down to
    // 6.5, so a sky full of aircraft over a country or a continent is not a field of red and white blinks)
    const far = smooth(4.5, 9, z), flashK = smooth(6.5, 10.5, z);
    // (the camera, flat map only: which beacon an aircraft shows, see below)
    const cam = !view.t && camera(view.m);
    n = 0; nFlash = 0;
    if (TEST) states.clear();
    for (const d of drawn) {
      const p = d.p, mk = d.mk || 0, a = A[p.model];
      if (mk >= 1 || !a || d.ii == null || !p.pose) continue;
      const L = levels(p, t, dt, nowMs), al = (p.alpha ?? 1) * (1 - mk) * far, night = L.night;
      if (al < 0.02) continue;
      const i0 = d.ii;
      T.inst = inst; T.i0 = i0; T.ux = inst[i0 + 3]; T.uy = inst[i0 + 4]; T.s = inst[i0 + 5];
      const pit = inst[i0 + 6], rol = inst[i0 + 7];
      T.cp = Math.cos(pit); T.spn = Math.sin(pit); T.cr = Math.cos(rol); T.sr = Math.sin(rol);
      // (the little lift the shader gives each aircraft in the air close up, so the lights stay on it)
      T.lift = sep || inst[i0 + 18] * 6378137 < 5 ? 0 : ((inst[i0 + 13] * 0.142857) % 1) * 1.5;
      // brightness: by night full, by day the strobes still bright, the rest subtle
      const kNav = al * (0.4 + 0.6 * night), kB = al * (0.7 + 0.3 * night), kS = al * (0.9 + 0.1 * night), kL = al * (0.45 + 0.75 * night);
      const glow = 2.4 + 2.6 * night;
      // (the least size on screen: the map stays light at night, a light must still read as one)
      T.pk = 1.35 + 0.35 * night;
      // the flashes
      if (!steady && flashK > 0.02 && (L.bcn > 0 || (L.strb > 0 && a.strobes))) nFlash++;
      let st = 0, bt = 0, bb = 0;
      if (steady) { st = L.strb > 0 ? 0.45 : 0; bt = bb = L.bcn > 0 ? 0.6 : 0; }
      else if (flashK > 0.02) {
        if (L.strb > 0) {
          st = pulse(t, tp, L.P, L.ph, 0, 0.001, 0.045, 0.035);
          if (a.double) st = Math.max(st, pulse(t, tp, L.P, L.ph, 0.13, 0.001, 0.045, 0.035));
        }
        if (L.bcn > 0) {
          const v = pulse(t, tp, L.P, L.ph, L.P * 0.5, 0.07, 0.09, 0.13);
          // (alternating top and bottom, where both are seen (from the side); seen from well above only the top one is,
          // from well below only the belly's: every pulse on that one, so the beacon seen still flashes once a cycle.
          // Far out, the planes layered and seen from above, on the top one)
          const el = sep || !a.belly || !cam ? 1 : elev(inst, d.ii);
          if (el > 0.35) bt = v; else if (el < -0.35) bb = v; else if (LAST.k & 1) bb = v; else bt = v;
        }
      }
      // navigation: red left (y positive), green right, white aft
      const tx = a.tip[0], ty = a.tip[1], tz = a.tip[2];
      put(tx, ty, tz, C55, S55, 0, RED, kNav * L.nav, SECTOR, COS55, 0.3, 1.25, glow);
      put(tx, -ty, tz, C55, -S55, 0, GREEN, kNav * L.nav, SECTOR, COS55, 0.3, 1.25, glow);
      if (a.aftTips) { const ax = a.tipTE[0], ay = a.tipTE[1], az = a.tipTE[2]; put(ax, ay, az, -1, 0, 0, WHITE, kNav * 0.9, SECTOR, COS70, 0.25, 1.1, glow); put(ax, -ay, az, -1, 0, 0, WHITE, kNav * 0.9, SECTOR, COS70, 0.25, 1.1, glow); }
      else { const ax = a.tail[0], az = a.tail[2]; put(ax, 0, az, -1, 0, 0, WHITE, kNav * 0.9, SECTOR, COS70, 0.25, 1.1, glow); }
      // strobes on the wingtips (a little behind the nav lights), the tail cone's in step with them
      if (st > 0 && L.strb > 0 && a.strobes) {
        const k = st * L.strb * kS * 1.35 * (steady ? 1 : flashK), sg = 3 + 3 * night;
        put(tx - 0.35, ty, tz + 0.05, 1, 0, 0, STROBE, k, OMNI, 0, 0.35, 1.9, sg);
        put(tx - 0.35, -ty, tz + 0.05, 1, 0, 0, STROBE, k, OMNI, 0, 0.35, 1.9, sg);
        if (a.tailStrobe) { const ax = a.tail[0], az = a.tail[2]; put(ax - 0.1, 0, az + 0.15, 1, 0, 0, STROBE, k * 0.9, OMNI, 0, 0.3, 1.7, sg); }
      }
      // the beacons
      if (L.bcn > 0) {
        // (a step below the first version, which read too bright: intensity 1.5 to 1.1, halo and least size smaller)
        const bg = 2.3 + 2.3 * night;
        if (bt > 0) put(a.top[0], 0, a.top[2], 0, 0, 1, BEACON, bt * L.bcn * kB * 1.1 * (steady ? 1 : flashK), sep ? OMNI : TOP, 0, 0.4, 1.8, bg);
        if (bb > 0 && a.belly && !sep) put(a.bot[0], 0, a.bot[2], 0, 0, -1, BEACON, bb * L.bcn * kB * 1.1 * (steady ? 1 : flashK), BOTTOM, 0, 0.4, 1.8, bg);
      }
      // landing lights (both wing roots, or the nose), taxi and runway turn-off lights on the nose gear (gear down)
      if (L.land > 0) {
        const lx = a.land[0], ly = a.land[1], lz = a.land[2], k = L.land * kL;
        if (ly > 0) { put(lx, ly, lz, DC, 0, -DOWN, LAMP, k, BEAM, 0, 0.45, 1.6, glow); put(lx, -ly, lz, DC, 0, -DOWN, LAMP, k, BEAM, 0, 0.45, 1.6, glow); }
        else put(lx, 0, lz, DC, 0, -DOWN, LAMP, k, BEAM, 0, 0.45, 1.6, glow);
      }
      if (L.taxi > 0 && a.gear && (p.gear ?? 1) > 0.95) {
        const gx = a.gear[0], gz = a.gear[2], k = L.taxi * kL * 0.85;
        put(gx, 0, gz, 0.996, 0, -0.087, LAMP, k, BEAM, 0, 0.35, 1.4, glow);
        // (turn-off lights: angled out about 30 degrees each side)
        put(gx - 0.05, 0.25, gz + 0.05, 0.866, 0.5, -0.05, LAMP, k * 0.7, BEAM, 0, 0.3, 1.2, glow);
        put(gx - 0.05, -0.25, gz + 0.05, 0.866, -0.5, -0.05, LAMP, k * 0.7, BEAM, 0, 0.3, 1.2, glow);
      }
      // the fin washed with light (close in only: far out it would be a blob over the model)
      if (L.logo > 0 && a.logo && a.fin && !sep && z >= 13) put(a.fin[0], 0, a.fin[2], 0, 0, 1, LOGO, L.logo * al * night * 0.5, WASH, 0, a.finH * 0.42, 0, 1.25);
      if (TEST) states.set(p.hex, { bcn: L.bcn, strb: L.strb, land: L.land, taxi: L.taxi, logo: L.logo, night, onRw: L.onRw, air: L.air, st, bt, bb, P: L.P });
    }
    stats.lights = n; stats.planes = drawn.length;
    if (n) draw(ctx);
    if (TEST) { const dt2 = performance.now() - t0; stats.frames++; stats.ms += dt2; stats.max = Math.max(stats.max, dt2); }
  }

  // the camera's place from the flat view's matrix (its middle moved into it): the point it sends to infinity
  const camV = new Float64Array(3);
  // (the sine of the camera's height angle seen from an aircraft (its place in inst at i), flat map)
  function elev(inst, i) {
    const dx = camV[0] - inst[i], dy = camV[1] - inst[i + 1], dz = camV[2] - inst[i + 2];
    return dz / (Math.hypot(dx, dy, dz) || 1);
  }
  function camera(M) {
    const I = invert(M);
    if (!I || Math.abs(I[11]) < 1e-30) return false;
    camV[0] = I[8] / I[11]; camV[1] = I[9] / I[11]; camV[2] = I[10] / I[11];
    return true;
  }
  function draw(ctx) {
    if (!prog) setup();
    const V = ctx.view, gt = V.t;
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.u_matrix, false, gt ? V.g : V.m);
    gl.uniform1f(prog.u.u_globe, gt);
    if (gt) { gl.uniformMatrix4fv(prog.u.u_flat, false, V.m); gl.uniform2f(prog.u.u_morg, ctx.origin[0], ctx.origin[1]); }
    gl.uniform2f(prog.u.u_px, 2 / (ctx.cssW || 1), 2 / (ctx.cssH || 1));
    const dirs = !gt && camera(V.m);
    gl.uniform1f(prog.u.u_dirs, dirs ? 1 : 0);
    gl.uniform1f(prog.u.u_cap, ctx.z < 9 ? 3 + 4 * smooth(5, 9, ctx.z) : ctx.z < 13 ? 7 + (ctx.z - 9) * 4 : 70);
    if (dirs) gl.uniform3f(prog.u.u_cam, camV[0], camV[1], camV[2]);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    if (n * NF > cap) { cap = data.length; gl.bufferData(gl.ARRAY_BUFFER, cap * 4, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * NF);
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
    // (close up tested against the models and the map (a belly beacon behind the fuselage, a light behind a hangar);
    // far out, where the planes are layered in depth of their own, on top of them)
    if (ctx.sep) gl.disable(gl.DEPTH_TEST); else { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
    gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
  function setup() {
    prog = program(gl, VS, FS);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const at = (name, size, stride, off, div) => {
      const loc = prog.a[name];
      if (loc == null || loc < 0) return;
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div);
    };
    at("a_c", 2, 2, 0, 0);
    instBuf = gl.createBuffer(); cap = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    cap = data.length; gl.bufferData(gl.ARRAY_BUFFER, cap * 4, gl.DYNAMIC_DRAW);
    at("i_pos", 3, NF, 0, 1); at("i_ll", 3, NF, 3, 1); at("i_off", 3, NF, 6, 1); at("i_col", 4, NF, 9, 1);
    at("i_aim", 3, NF, 13, 1); at("i_cone", 2, NF, 16, 1); at("i_sz", 3, NF, 18, 1);
    gl.bindVertexArray(null);
  }
  // (deleted when the layer leaves the map, or only forgotten when the context was lost: made anew on first use)
  function drop(del) {
    if (del && gl) {
      if (prog) gl.deleteProgram(prog.p);
      for (const b of [quadBuf, instBuf]) if (b) gl.deleteBuffer(b);
      if (vao) gl.deleteVertexArray(vao);
    }
    prog = vao = quadBuf = instBuf = null; cap = 0;
  }
  // (whether a beacon or strobe flashes on screen right now (not with reduced motion): close up the layer then draws
  // at least 15 frames a second)
  const blinking = () => nFlash > 0 && performance.now() - lastMs < 1000;
  return { frame, drop, blinking, anchors: A };
}

// a light: a square facing the screen round its place on the model (a_c: -1..1), its core i_sz.x (metres in i_pos's
// units) or i_sz.y CSS pixels, whichever is bigger, the square i_sz.z cores wide each way. Facing (u_dirs, the flat map,
// u_cam the camera in Mercator from the view's middle): a sector light only into its sector, a beam (landing, taxi)
// bright and wide straight ahead and only its lit fixture from the side, a beacon on top only from above and the side,
// one on the belly only from below and the side. Close up moved a little towards the camera, so the surface it sits
// on does not cut it
const VS = `#version 300 es
uniform mat4 u_matrix; uniform float u_globe; uniform mat4 u_flat; uniform vec2 u_morg; uniform vec2 u_px; uniform vec3 u_cam; uniform float u_dirs; uniform float u_cap;
in vec2 a_c; in vec3 i_pos; in vec3 i_ll; in vec3 i_off; in vec4 i_col; in vec3 i_aim; in vec2 i_cone; in vec3 i_sz;
out vec2 v_uv; out vec3 v_c; out float v_i; out float v_g; out float v_soft;
${PLACE_GLSL}
void main() {
  float I = i_col.a, G = i_sz.z, kind = i_cone.x;
  vec3 L = i_off;
  v_soft = kind > 4.5 ? 1.0 : 0.0;
  if (u_dirs > 0.5) {
    vec3 W = vec3(i_pos.x + L.x, i_pos.y - L.y, i_pos.z + L.z), d = u_cam - W;
    vec3 v = normalize(vec3(d.x, -d.y, d.z));
    if (kind > 0.5 && kind < 1.5) {
      vec2 h = v.xy, a = i_aim.xy;
      float lh = length(h), la = length(a), c = lh > 1e-4 && la > 1e-4 ? dot(h / lh, a / la) : 1.0;
      float f = smoothstep(i_cone.y - 0.12, i_cone.y + 0.04, c);
      I *= mix(f, 1.0, smoothstep(0.55, 0.92, abs(v.z)));
    } else if (kind > 1.5 && kind < 2.5) {
      float f = pow(max(dot(v, i_aim), 0.0), 6.0);
      I *= 0.3 + 1.5 * f; G *= 1.0 + 3.5 * f;
    } else if (kind > 2.5 && kind < 3.5) I *= smoothstep(-0.35, 0.05, v.z);
    else if (kind > 3.5 && kind < 4.5) I *= smoothstep(0.35, -0.05, v.z);
    L += v * i_sz.x * 2.0;
  } else if (kind > 1.5 && kind < 2.5) I *= 0.45;
  v_i = I; v_c = i_col.rgb; v_g = G;
  vec4 c = place(L);
  if (I < 0.01 || c.w <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vec2 s = c.xy / c.w;
  vec4 a = place(L + vec3(i_sz.x, 0.0, 0.0)), b = place(L + vec3(0.0, 0.0, i_sz.x));
  float pa = a.w > 0.0 ? length((a.xy / a.w - s) / u_px) : 0.0, pb = b.w > 0.0 ? length((b.xy / b.w - s) / u_px) : 0.0;
  float r = max(i_sz.y, max(pa, pb));
  // (the glow at most u_cap px round: far out a point with a small halo, not a blob over the model)
  float q = min(r * G, max(u_cap, r * 1.6));
  v_uv = a_c * (q / r);
  v_g = q / r;
  gl_Position = vec4((s + a_c * q * u_px) * c.w, c.z, c.w);
}`;
// (premultiplied: the core nearly opaque and white-hot in its middle, so it shows on the light map by day; the halo
// added onto what lies behind; a wash soft all the way)
const FS = `#version 300 es
precision mediump float;
in vec2 v_uv; in vec3 v_c; in float v_i; in float v_g; in float v_soft; out vec4 o;
void main() {
  float d = length(v_uv);
  if (d > v_g) discard;
  float e = d / v_g;
  if (v_soft > 0.5) { float w = (1.0 - smoothstep(0.0, 1.0, e)) * min(v_i, 1.0); o = vec4(v_c * w * 0.9, w * 0.35); return; }
  float core = 1.0 - smoothstep(0.7, 1.15, d), hot = 1.0 - smoothstep(0.0, 0.6, d);
  float halo = (exp(-e * e * 4.0) - 0.018) * 0.75;
  float i = min(v_i, 1.6);
  float hl = max(halo, 0.0) * min(i, 1.2);
  vec3 col = mix(v_c, vec3(1.0), hot * 0.55) * core * min(i, 1.0) + v_c * hl * (1.0 - core);
  // (the halo tints what lies behind as well as adding to it: on the light map a glow, not nothing)
  o = vec4(col, (core * min(i, 1.0) * 0.92 + hl * 0.45 * (1.0 - core)));
}`;

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn(gl.getProgramInfoLog(p));
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const nm = gl.getActiveAttrib(p, i).name; a[nm] = gl.getAttribLocation(p, nm); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  return { p, a, u };
}
// a 4x4 matrix's inverse (column-major), in doubles (as in site/runway-lights.mjs)
function invert(m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  det = 1 / det;
  INV[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; INV[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  INV[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; INV[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  return INV;
}
const INV = new Float64Array(16);
