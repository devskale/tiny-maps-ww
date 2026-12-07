// The cockpit in 3D for the fly-along view (site/app.js): the family's flight deck (site/cockpit-decks.mjs) drawn as
// the top layer of the map's own WebGL context, from the captain's eye, with its own near projection and depth (the
// map's near plane lies far beyond a cockpit), the windows open so the map shows through. Looking round turns the head
// about the neck, so the near frames move against the far panel. The displays are drawn every frame from the pose the
// map draws the aircraft at (attitude, speed, height, climb, heading: smooth, not in the readings' steps), the engine
// and systems pages a few times a second (site/cockpit-paint.mjs). The light follows the sun at the aircraft's place:
// day through the windows, dusk, night with the screens' glow, the backlit legends and the panel floods; the glass
// clear at every hour (the map has no night of its own). Loaded only when someone takes the cockpit; nothing of it
// costs anyone else.

// (each part asked for with this module's own version (?v=): unversioned, a browser kept the part of an older
// deploy for a year and the cockpit failed with "does not provide an export")
const { R, clamp, mix, smooth, norm, cross, dot, sub, add, mul, at, col, Mesh, STRIDE, frame, lerp3 } = await import(new URL("./cockpit-kit.mjs" + new URL(import.meta.url).search, import.meta.url).href);
const { FAMILIES, familyOf, build } = await import(new URL("./cockpit-decks.mjs" + new URL(import.meta.url).search, import.meta.url).href);
const { atlas, pfd, pfdAux, pfdAuxKey, pfdWidth, nd, ndRange, ewd, sd, mcdu, lcd, six, xpdr, baro, standby, approach, airData } = await import(new URL("./cockpit-paint.mjs" + new URL(import.meta.url).search, import.meta.url).href);

export { FAMILIES, familyOf };
export const FAMILY_IDS = Object.keys(FAMILIES);
// (the aircraft's shapes, loaded with this file's version as site/aircraft.mjs loads them: one copy)
const SHAPES = await import(new URL("./aircraft-shapes.mjs" + new URL(import.meta.url).search, import.meta.url).href).catch(() => null);
// a model's deck: its family, and its engines (the levers on the pedestal: four on the four-engined)
export function cockpitFor(model) {
  const sp = SHAPES?.SPEC?.[model] || null, fam = sp?.fam || "a320";
  const engines = (sp?.ey?.length || 1) * 2 + (sp?.trijet ? 1 : 0);
  return { model, fam, engines };
}

/* ---------- the camera: the aircraft's attitude (heading, pitch, bank, degrees) and where the pilot looks relative
   to it (yaw right, pitch up) as MapLibre's bearing, pitch and roll; and back from what the map drew to the view's
   axes in the aircraft's frame (x forward, y left, z up) ---------- */
function attAxes({ hdg, pitch = 0, roll = 0 }) {
  const h = hdg * R, p = pitch * R, b = roll * R;
  const f0 = [Math.sin(h), Math.cos(h), 0], r0 = [Math.cos(h), -Math.sin(h), 0], u0 = [0, 0, 1];
  const f1 = add(mul(f0, Math.cos(p)), mul(u0, Math.sin(p))), u1 = sub(mul(u0, Math.cos(p)), mul(f0, Math.sin(p)));
  const r2 = sub(mul(r0, Math.cos(b)), mul(u1, Math.sin(b))), u2 = add(mul(u1, Math.cos(b)), mul(r0, Math.sin(b)));
  return { F: f1, Rt: r2, U: u2 };
}
// the map's camera (bearing, pitch, roll) for the attitude and the look
export function camOrient(att, look) {
  const { F, Rt, U } = attAxes(att), y = look.yaw * R, p = look.pitch * R;
  const d = add(add(mul(F, Math.cos(p) * Math.cos(y)), mul(Rt, Math.cos(p) * Math.sin(y))), mul(U, Math.sin(p)));
  const r = sub(mul(Rt, Math.cos(y)), mul(F, Math.sin(y)));
  const bearing = Math.atan2(d[0], d[1]) / R, pitch = 90 + Math.asin(clamp(d[2], -1, 1)) / R;
  const b = bearing * R, r0 = [Math.cos(b), -Math.sin(b), 0], u0 = cross(r0, d);
  // (MapLibre rolls the other way round: its positive roll is a bank to the left)
  const roll = -Math.atan2(dot(r, u0), dot(r, r0)) / R;
  return { bearing, pitch, roll };
}
// the view's axes in the aircraft's frame from the map's bearing, pitch and roll (the inverse of camOrient)
export function viewAxes(att, bearing, pitch, roll) {
  const b = bearing * R, e = (pitch - 90) * R, q = -roll * R;
  const d = [Math.sin(b) * Math.cos(e), Math.cos(b) * Math.cos(e), Math.sin(e)];
  const r0 = [Math.cos(b), -Math.sin(b), 0], u0 = cross(r0, d);
  const r = add(mul(r0, Math.cos(q)), mul(u0, Math.sin(q))), u = cross(r, d);
  const { F, Rt, U } = attAxes(att), toA = (v) => [dot(v, F), -dot(v, Rt), dot(v, U)];
  return { r: toA(r), u: toA(u), d: toA(d) };
}

/* ---------- the sun: its height and bearing at a place and time (the usual approximation, good to a fraction of a
   degree), for the light in the cockpit ---------- */
export function sunAt(lat, lon, date = new Date()) {
  const d = date.getTime() / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = ((gmst * 15 + lon) * R - ra);
  const la = lat * R, el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { el: el / R, az: ((az / R) + 360) % 360 };
}
// the light in the cockpit from the sun's height (degrees) and its direction in the aircraft's frame
function lighting(el, dirA) {
  const day = smooth(-4, 10, el), dusk = smooth(-10, 0, el) * (1 - smooth(4, 18, el)), night = 1 - smooth(-9, 2, el);
  const warm = [1.0, 0.62, 0.38], white = [1.0, 0.96, 0.9];
  const sunCol = lerp3(warm, white, smooth(2, 25, el)).map((v) => v * 2.2 * day * smooth(-2, 6, el));
  const skyCol = lerp3([0.006, 0.007, 0.012], lerp3([0.55, 0.45, 0.5], [0.62, 0.7, 0.82], smooth(4, 20, el)), smooth(-9, 6, el));
  return {
    sunCol, sunDir: dirA, skyCol, skyDir: norm([1, 0, 0.7]),
    amb: [0.24, 0.255, 0.28].map((v) => v * day + 0.0008),
    flood: [0.03, 0.022, 0.014].map((v) => v * (night + dusk * 0.5)),
    spill: [0.3, 0.38, 0.5].map((v) => v * (0.08 + night * 0.6)),
    backlit: 0.12 + 0.88 * Math.max(night, dusk * 0.7),
    disp: 1.0 - night * 0.25,
    // (the world outside through the glass: clear at every hour, neither darkened nor lifted (the map has no night of its
    // own, so any filter reads as tinted glass); the night lives inside, in the floods, the legends and the screens.
    // Only the sky's faint reflection at grazing angles, by day)
    glass: { k: 1, c: [0, 0, 0], refl: day },
    expo: 1.6 - night * 0.25,
  };
}

/* ---------- shaders ---------- */
const VS = `#version 300 es
uniform mat4 u_pv;
in vec3 a_p; in vec3 a_n; in vec4 a_c; in vec2 a_t; in float a_m;
out vec3 v_p; out vec3 v_n; out vec4 v_c; out vec2 v_t; flat out int v_m;
void main() { v_p = a_p; v_n = a_n; v_c = a_c; v_t = a_t; v_m = int(a_m + 0.5); gl_Position = u_pv * vec4(a_p, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D u_atlas; uniform sampler2D u_glow; uniform sampler2D u_disp;
uniform vec3 u_eye; uniform vec3 u_skyCol; uniform vec3 u_skyDir; uniform vec3 u_sunCol; uniform vec3 u_sunDir; uniform vec3 u_amb; uniform vec3 u_flood;
uniform vec3 u_spill; uniform vec3 u_hood; uniform float u_hole; uniform vec4 u_lights[8]; uniform int u_nl; uniform float u_backlit; uniform float u_dispK; uniform vec4 u_glass; uniform float u_expo;
in vec3 v_p; in vec3 v_n; in vec4 v_c; in vec2 v_t; flat in int v_m; out vec4 o;
vec3 lin(vec3 c) { return c * c * (c * 0.3 + 0.7); }
vec3 tone(vec3 c) { c = 1.0 - exp(-c * u_expo); return pow(c, vec3(1.0 / 2.2)); }
void main() {
  vec3 n = normalize(v_n), V = normalize(u_eye - v_p);
  if (dot(n, V) < 0.0) n = -n;
  float occ = v_c.a, fr = pow(1.0 - max(dot(n, V), 0.0), 5.0);
  // (under the glareshield's hood the panel lies in its shade, darkest just under the lip)
  if (v_p.x > u_hood.x - 0.12 && v_p.z < u_hood.y && abs(v_p.y) < u_hood.z) occ *= mix(0.42, 1.0, smoothstep(0.0, 0.26, u_hood.y - v_p.z) * 0.85 + 0.15 * step(v_p.x, u_hood.x - 0.06));
  // (the glass, premultiplied over the map: clear, only the sky's reflection at grazing angles where the sky is behind
  // the pane, at most 4 per cent, by day (u_glass.a))
  if (v_m == 3) {
    // (the gaps' check, scripts/cockpit-gaps.html, u_glass.a below 0: the glass adds its colour, so the open window
    // turns white over the outside's magenta and anything outside seen through it gets the glass's full green)
    if (u_glass.a < 0.0) { o = vec4(u_glass.rgb, 0.0); return; }
    float refl = 0.04 * u_glass.a * smoothstep(0.35, 1.0, fr * 4.0) * smoothstep(-0.05, 0.15, -V.z);
    o = vec4(min(u_skyCol, vec3(1.0)) * refl, refl); return;
  }
  if (v_m == 2) {
    if (u_hole > 0.5) { o = vec4(0.0); return; }
    vec3 e = lin(texture(u_disp, v_t).rgb) * u_dispK * 1.3;
    o = vec4(tone(e + u_skyCol * (0.015 + 0.05 * fr) * occ), 1.0); return;
  }
  // (the backing behind the deck's parts (7): never seen where they meet; orange in the gaps' check)
  if (v_m == 7 && u_glass.a < 0.0) { o = vec4(1.0, 0.5, 0.0, 1.0); return; }
  vec3 base = v_m == 1 ? lin(texture(u_atlas, v_t).rgb) : v_c.rgb;
  if (v_m == 4) { o = vec4(tone(base * 3.0), 1.0); return; }
  // (the sky through the windows, the sun on what faces it, a little fill; at night the floods and the screens' glow)
  float hemi = 0.5 + 0.5 * dot(n, u_skyDir);
  vec3 L = u_amb * (0.6 + 0.4 * occ) + u_skyCol * hemi * occ * 0.8 + u_sunCol * max(dot(n, u_sunDir), 0.0) * occ * occ;
  L += u_flood * (0.55 + 0.45 * max(n.z, 0.0) + 0.3 * max(-n.x, 0.0)) * (0.4 + 0.6 * occ);
  for (int i = 0; i < 8; i++) {
    if (i >= u_nl) break;
    vec3 d = u_lights[i].xyz - v_p; float dd = dot(d, d);
    L += u_spill * u_lights[i].w * max(dot(n, d * inversesqrt(dd)), 0.0) / (1.0 + dd * 24.0);
  }
  vec3 c = base * L;
  // (a sheen: sharper on metal and lacquer, none on cloth)
  float k = v_m == 5 ? 0.6 : v_m == 6 ? 0.0 : 0.12, p = v_m == 5 ? 60.0 : 14.0;
  vec3 H = normalize(u_skyDir + V);
  c += (u_skyCol + u_sunCol * 0.3) * pow(max(dot(n, H), 0.0), p) * k * occ + u_skyCol * fr * 0.04 * occ;
  if (v_m == 1) c += lin(texture(u_glow, v_t).rgb) * u_backlit * 0.5;
  o = vec4(tone(c), 1.0);
}`;

// (the cached deck put over the map and the screens: one texture over the whole view, its alpha premultiplied)
const BLIT_VS = `#version 300 es
in vec3 a_p; out vec2 v_t;
void main() { v_t = a_p.xy * 0.5 + 0.5; gl_Position = vec4(a_p.xy, 0.0, 1.0); }`;
const BLIT_FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; in vec2 v_t; out vec4 o;
void main() { o = texture(u_tex, v_t); }`;
function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f);
  ["a_p", "a_n", "a_c", "a_t", "a_m"].forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.linkProgram(p); gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ""); u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}

/* ---------- the display pages: per page its canvas size, what draws it and how often (every frame: the flight
   displays and the round instruments; the rest a few times a second) ---------- */
// (the navigation displays at most ten times a second, as the real ones: their map turns with the heading, which moves a
// little in nearly every frame of an approach, and each repaint is a whole page sent to the graphics chip)
const PAGES = {
  pfd: [512, 512, 0], nd: [512, 512, 100], ewd: [512, 512, 400], sd: [512, 512, 900],
  pfdw: [768, 512, 0], ndw: [768, 512, 100], ewdw: [768, 512, 400], sdw: [768, 512, 900], oit: [512, 384, 900],
  mcdu: [256, 256, 1500], mfd: [384, 384, 1500], lcd: [512, 64, 300], stby: [128, 128, 0], isis: [256, 256, 0], sasi: [128, 128, 0], salt: [128, 128, 0], six: [768, 512, 0], xpdr: [256, 64, 1000], baro: [160, 64, 1000], apl: [256, 16, 0],
};
function paintPage(name, g, w, h, s, style) {
  if (name === "pfd" || name === "pfdw") return pfd(g, w, h, s, style);
  if (name === "nd" || name === "ndw") return nd(g, w, h, s, style);
  if (name === "ewd" || name === "ewdw") return ewd(g, w, h, s, style);
  if (name === "sd" || name === "sdw") return sd(g, w, h, s, style);
  if (name === "mcdu" || name === "mfd" || name === "oit") return mcdu(g, w, h, s);
  if (name === "lcd") return lcd(g, w, h, s, style);
  if (name === "xpdr") return xpdr(g, w, h, s, style);
  if (name === "baro") return baro(g, w, h, s, style);
  if (name === "six") return six(g, w, h, s);
  if (name === "isis" || name === "sasi" || name === "salt") return standby(g, w, h, s, name);
  if (name === "stby") {
    // (the standby attitude: a small ball)
    g.fillStyle = "#050607"; g.fillRect(0, 0, w, h);
    g.save(); g.beginPath(); g.arc(w / 2, h / 2, w * 0.46, 0, Math.PI * 2); g.clip();
    g.translate(w / 2, h / 2); g.rotate(-(s.roll || 0) * R); g.translate(0, (s.pitch || 0) * h * 0.012);
    g.fillStyle = "#2B7FD3"; g.fillRect(-w, -h * 2, w * 2, h * 2); g.fillStyle = "#7A4E24"; g.fillRect(-w, 0, w * 2, h * 2);
    g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(-w, 0); g.lineTo(w, 0); g.stroke();
    g.restore();
    g.strokeStyle = "#FFD21F"; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.25, h / 2); g.lineTo(w * 0.42, h / 2); g.moveTo(w * 0.58, h / 2); g.lineTo(w * 0.75, h / 2); g.stroke();
  }
}

/* ---------- the values the displays show, smoothed from the pose every frame: for a family's deck (also the drawn
   2D cockpit's screens, which have no WebGL of their own) ---------- */
export function deckValues(id, spec, engines = 2) {
  const vals = { pitch: 0, roll: 0, gs: 0, ias: null, alt: 0, vs: 0, hdg: 0, trk: 0, ground: true, phase: "parked", engines, n1: 0.2, t: 0, to: null, from: null };
  let lastT = 0, n1 = 0.2;
  // the flaps' detents as the crew sees them (Airbus by the lever's names, Boeing in degrees: the 737 to 40, the rest
  // to 30) and their share of full travel; from the pose (flapDetent, flap) where it gives them, else from the phase
  // and the speed as crews set them
  const airbusDeck = spec.pedestal?.kind === "airbus" || spec.th.style === "airbus";
  const DETENTS = airbusDeck ? ["0", "1", "1+F", "2", "3", "FULL"] : id.startsWith("b737") ? ["UP", "1", "2", "5", "10", "15", "25", "30", "40"]
    : id === "atr" ? ["0", "15", "30"] : id === "dh8" ? ["0", "5", "10", "15", "35"] : id === "crj" ? ["0", "1", "8", "20", "30", "45"] : ["UP", "1", "5", "15", "20", "25", "30"];
  const fmax = id.startsWith("b737") ? 40 : id === "crj" ? 45 : id === "dh8" ? 35 : 30, AB_SHARE = { 0: 0, 1: 0.2, "1+F": 0.3, 2: 0.5, 3: 0.75, FULL: 1 };
  const shareOf = (d) => (airbusDeck ? AB_SHARE[d] ?? 0 : d === "UP" || d === "0" ? 0 : clamp(Number(d) / fmax, 0, 1));
  // (a detent named in another type's terms: the one of this type nearest its share of travel)
  const nearest = (sh) => DETENTS.reduce((b, d) => (Math.abs(shareOf(d) - sh) < Math.abs(shareOf(b) - sh) ? d : b), DETENTS[0]);
  function flapsFor(v, ias) {
    const ph = v.phase, gr = v.ground;
    if (airbusDeck) {
      if (gr) return ph === "taxi" || ph === "takeoff" ? "1+F" : ph === "rollout" ? "FULL" : "0";
      if (ph === "approach") return ias < 150 ? "FULL" : ias < 165 ? "3" : ias < 185 ? "2" : ias < 210 ? "1" : "0";
      if (ph === "goaround") return "3";
      if (ph === "takeoff" || ph === "climb") return ias < 200 ? "1+F" : ias < 225 ? "1" : "0";
      return "0";
    }
    if (gr) return ph === "taxi" || ph === "takeoff" ? "5" : ph === "rollout" ? "30" : "UP";
    if (ph === "approach") return ias < 155 ? "30" : ias < 170 ? "15" : ias < 190 ? "5" : ias < 210 ? "1" : "UP";
    if (ph === "goaround") return "15";
    if (ph === "takeoff" || ph === "climb") return ias < 190 ? "5" : ias < 215 ? "1" : "UP";
    return "UP";
  }
  function update(v, now) {
    const dt = lastT ? Math.min(0.2, (now - lastT) / 1000) : 0;
    Object.assign(vals, v);
    // (the climb as the aircraft reports it, eased so the needle moves and does not jump)
    if (v.vsReported != null) vals.vs = lastT ? vals.vs + (v.vsReported - vals.vs) * Math.min(1, dt * 1.2) : v.vsReported;
    lastT = now;
    // (the approach from the geometry, the flaps, the gear lever; the radio altitude is the pose's height over the
    // ground, as the callouts hear it)
    vals.app = approach(vals);
    const ias = airData(vals).ias;
    const fd = v.flapDetent ?? flapsFor(vals, ias);
    vals.flapDetent = DETENTS.includes(fd) ? fd : nearest(v.flap ?? (fd === "UP" || fd === "0" ? 0 : (AB_SHARE[fd] ?? Number(fd) / 30) || 0));
    vals.flap = v.flap ?? shareOf(vals.flapDetent); vals.flapUp = DETENTS[0];
    vals.gearDown = v.gearDown ?? (v.gear ?? 1) > 0.5;
    // (the fan speed the phase needs, eased: the engines' own readings are not in the data)
    const want = { parked: 0.2, taxi: 0.24, takeoff: 0.93, climb: 0.89, cruise: 0.84, descent: 0.33, approach: 0.55, goaround: 0.93, rollout: 0.35 }[vals.phase] ?? 0.6;
    n1 += (want - n1) * Math.min(1, dt * 0.6); vals.n1 = n1; vals.t = now / 1000;
  }
  return { vals, DETENTS, update };
}

// the drawn (2D) cockpit's part of a deck: the family's colours, its readings smoothed as the 3D deck's, and its pages
// painted as the 3D deck paints them (pfd, nd, ewd ...), no WebGL
export function flatDeck(model) {
  const { fam, engines } = cockpitFor(model), id = familyOf(model, fam), spec = FAMILIES[id] || FAMILIES.a320;
  const style = spec.th.dstyle || (spec.th.style === "airbus" ? "airbus" : "boeing"), V = deckValues(id, spec, engines);
  return { id, th: spec.th, values: (v, now = performance.now()) => V.update(v, now), paint: (name, g, w, h) => paintPage(name, g, w, h, V.vals, style), drawing: flatDrawing(spec) };
}

// the drawn deck itself, from the 3D deck's own numbers seen from the captain's eye (a picture 1600 by 900, the eye
// looking ahead at 800 across, the horizon at 360 down, about 70 degrees high): the window posts and the windows
// between them, the roof and walls round them, the glareshield with the autopilot and EFIS panels on its face, the
// main panel with each screen in its bezel and the standby instruments, the pedestal; in the family's colours as the
// 3D deck lights them by day. spots: the captain's flight, navigation and engine displays [x, y, w, h] for the live pages
function flatDrawing(spec) {
  const th = spec.th, E = [0, spec.eyeY, 0], Fo = 643, H0 = 360;
  const pr = (p) => { const r = sub(p, E), x = Math.max(0.05, r[0]); return [800 - (Fo * r[1]) / x, H0 - (Fo * r[2]) / x]; };
  const P = (pts) => "M" + pts.map((q) => pr(q).map((v) => Math.round(v)).join(" ")).join(" L") + " Z";
  const sh = (hex, k) => "#" + [1, 3, 5].map((i) => Math.round(Math.min(255, parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, "0")).join("");
  const g = [], mir = (q) => [q[0], -q[1], q[2]];
  // (the roof and the walls: one surface round the windows, the windows cut out of it)
  const L = spec.posts, ring = [...L.slice(1).reverse(), L[0], ...L.slice(1).map(([b, t, w]) => [mir(b), mir(t), w])];
  const wins = [];
  for (let i = 0; i + 1 < ring.length; i++) wins.push(P([ring[i][0], ring[i + 1][0], ring[i + 1][1], ring[i][1]]));
  g.push(`<path fill-rule="evenodd" d="M-2400 -400 H4000 V1400 H-2400 Z ${wins.join(" ")}" fill="${sh(th.lining, 0.62)}"/>`);
  // (the window posts, each as wide as the deck has it, along the ring)
  for (let i = 0; i < ring.length; i++) {
    const [b, t, w] = ring[i], nb = ring[Math.min(ring.length - 1, i + 1)][0], pb = ring[Math.max(0, i - 1)][0];
    const d = norm(sub(nb, pb)), o = mul(d, w / 2);
    g.push(`<path d="${P([sub(b, o), add(b, o), add(t, o), sub(t, o)])}" fill="${sh(th.frame, 0.78)}"/>`);
  }
  // (the glareshield: its top from the windscreen's foot to the lip, its face down from the lip)
  const G = spec.glare, lip = [...G.lip.slice(1).reverse().map(([y, x, z]) => [x, -y, z]), ...G.lip.map(([y, x, z]) => [x, y, z])];
  const foot = ring.filter(([b]) => Math.abs(b[1]) <= Math.abs(L[1][0][1]) + 1e-6).map(([b]) => b);
  g.push(`<path d="${P([...lip, ...foot.slice().reverse()])}" fill="${sh(th.glare, 1.15)}"/>`);
  g.push(`<path d="${P([...lip, ...lip.slice().reverse().map((q) => [q[0], q[1], q[2] - G.h])])}" fill="${sh(th.glare, 0.85)}"/>`);
  // (the autopilot panel in the middle of the face, the EFIS panels either side)
  const lx = G.lip[0][1], lz = G.lip[0][2], face = (y0, w, h) => P([[lx - 0.01, y0 - w / 2, lz - 0.008], [lx - 0.01, y0 + w / 2, lz - 0.008], [lx - 0.01, y0 + w / 2, lz - 0.008 - h], [lx - 0.01, y0 - w / 2, lz - 0.008 - h]]);
  if (G.ap) g.push(`<path d="${face(0, G.ap.w, G.ap.h * 0.85)}" fill="${sh(th.ap, 0.95)}"/>`);
  if (G.efis) for (const y of [G.efis, -G.efis]) g.push(`<path d="${face(y, G.efisW || 0.18, G.h * 0.8)}" fill="${sh(th.ap, 0.95)}"/>`);
  // (the main panel, tilted back; on it the screens in their bezels and the standby instruments)
  const Pn = spec.panel, t = (Pn.tilt * Math.PI) / 180, onP = (y, z) => [Pn.x - Math.tan(t) * (Pn.zTop - z), y, z];
  g.push(`<path d="${P([onP(Pn.half, Pn.zTop), onP(-Pn.half, Pn.zTop), onP(-Pn.half, Pn.zBot - 0.3), onP(Pn.half, Pn.zBot - 0.3)])}" fill="${sh(th.panel, 0.78)}"/>`);
  const rect = (y, z, w, h) => { const a = pr(onP(y + w / 2, z + h / 2)), b = pr(onP(y - w / 2, z - h / 2)); return [a[0], a[1], b[0] - a[0], b[1] - a[1]].map((v) => Math.round(v)); };
  const spots = {};
  for (const [page, y0, z, w, h, mirrored] of spec.displays) for (const y of mirrored ? [y0, -y0] : [y0]) {
    const [x, yy, ww, hh] = rect(y, z, w, h), [bx, by, bw, bh] = rect(y, z, w + 0.036, h + 0.036);
    g.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${Math.round(bw * 0.06)}" fill="#1A1D21"/><rect x="${x}" y="${yy}" width="${ww}" height="${hh}" rx="2" fill="#05070A"/>`);
    const cap = y >= 0, base = page.replace(/w$/, "");
    if (cap && base === "pfd" && !spots.pfd) spots.pfd = [x, yy, ww, hh];
    if (cap && base === "nd" && !spots.nd) spots.nd = [x, yy, ww, hh];
    if (base === "ewd" && !spots.ecam) spots.ecam = [x, yy, ww, hh];
  }
  for (const [y, z] of spec.standby || []) { const [x, yy, ww] = rect(y, z, 0.075, 0.075); g.push(`<circle cx="${x + ww / 2}" cy="${yy + ww / 2}" r="${ww / 2 + 3}" fill="#1A1D21"/><circle cx="${x + ww / 2}" cy="${yy + ww / 2}" r="${ww / 2 - 2}" fill="#05070A"/>`); }
  // (the pedestal between the seats, its top from the panel back)
  const Pd = spec.pedestal;
  if (Pd) { const w = (Pd.w || 0.5) / 2, z = Pd.zf ?? Pd.z ?? -0.8; g.push(`<path d="${P([[Pd.x0 ?? 0.8, w, z], [Pd.x0 ?? 0.8, -w, z], [0.25, -w, (Pd.z ?? z) - 0.02], [0.25, w, (Pd.z ?? z) - 0.02]])}" fill="${sh(th.panel, 0.6)}"/>`); }
  spots.pfd ||= spots.nd; spots.nd ||= spots.pfd;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${g.join("")}</svg>`, spots, below: sh(th.panel, 0.78) };
}

/* ---------- one cockpit: made for a model, drawn into the given WebGL2 context ---------- */
export function createCockpit(gl, { model = "a320", fam = "a320", engines = 2, small = false, family = null, phone = false } = {}) {
  const id = family || familyOf(model, fam), spec = FAMILIES[id] || FAMILIES.a320, style = spec.th.dstyle || (spec.th.style === "airbus" ? "airbus" : "boeing");
  const t0 = performance.now();
  const Pn = spec.panel, rects = [];
  for (const [, y0, z, w, h, mir] of spec.displays) for (const y of mir ? [y0, -y0] : [y0]) rects.push([(Pn.half - y) / (2 * Pn.half), (Pn.zTop - z) / (Pn.zTop - Pn.zBot), w / (2 * Pn.half), h / (Pn.zTop - Pn.zBot)]);
  const A = atlas({ ...spec.th, panelRects: rects, panelHalf: Pn.half, panelZ: [Pn.zTop, Pn.zBot, Pn.outerBot], panelDrop: Pn.drop || 0, glareHalf: spec.glare.lip.at(-1)[0] }, small ? 1024 : 2048);
  const { mesh, S } = build(spec, { tiles: A.tiles, levers: spec.pedestal?.kind === "turboprop" ? 2 : engines >= 4 ? 4 : spec.pedestal?.levers || 2 });
  // the pages: one canvas each, packed into one texture
  const k = small ? 0.75 : 1, need = [...new Set(S.displays.map((d) => d.page))];
  const pages = {}, parts = [], TW = small ? 1024 : 2048;
  let px = 0, py = 0, rowH = 0;
  for (const name of need) {
    const [w0, h0, every0] = PAGES[name] || PAGES.mcdu, w = Math.round(w0 * k), h = Math.round(h0 * k);
    // (on a phone the flight displays and round instruments twenty times a second, not thirty: each is a page sent to
    // the graphics chip, and the phone ran hot)
    const every = phone ? Math.max(50, every0) : every0;
    if (px + w > TW) { px = 0; py += rowH + 2; rowH = 0; }
    const part = (kind, dx, pw, ev) => {
      const cv = document.createElement("canvas"); cv.width = pw; cv.height = h;
      const pt = { kind, cv, g: cv.getContext("2d"), x: px + dx, y: py, w: pw, h, every: ev, at: -1e9 };
      parts.push(pt); return pt;
    };
    // (the wide flight display (A350, 787, ...): the flight display and the auxiliary strip beside it painted and sent
    // as two parts, the strip when its lines change; as one page the whole of it went out with every frame)
    const split = name === "pfdw" && pfdWidth(w, h, style) < w ? pfdWidth(w, h, style) : 0;
    const first = split ? part("pfdL", 0, split, every) : part(name, 0, w, every);
    if (split) part("pfdR", split, w - split, Math.max(1000, every));
    pages[name] = { cv: first.cv, x: px, y: py, w, h };
    px += w + 2; rowH = Math.max(rowH, h);
  }
  const TH = Math.max(256, 2 ** Math.ceil(Math.log2(py + rowH + 2)));
  // each display a quad on its panel, its texture the page's place (or a share of it); made last, so drawn first (the
  // triangles go out last made first): their range is the start of the list
  const dispFirst = mesh.ix.length;
  for (const d of S.displays) {
    const pg = pages[d.page];
    let [u0, v0, u1, v1] = [pg.x / TW, 1 - (pg.y + pg.h) / TH, (pg.x + pg.w) / TW, 1 - pg.y / TH];
    if (d.sub) {
      const [i, j, ni, nj] = d.sub, du = (u1 - u0) / ni, dv = (v1 - v0) / nj;
      [u0, v0, u1, v1] = [u0 + du * i, v1 - dv * (j + 1), u0 + du * (i + 1), v1 - dv * j];
    }
    const F = d.F, n = F.w, hw = d.w / 2, hh = d.h / 2;
    const P = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => at(F, d.x + a, d.y + b, d.z));
    mesh.face(P, [0, 0, 0], { n, m: 2, occ: 0.6, uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
  }
  const dispCount = mesh.ix.length - dispFirst;
  const data = mesh.data();

  /* GL objects */
  const prog = program(gl, VS, FS);
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.v, gl.STATIC_DRAW);
  const attrib = (i, size, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, off * 4); };
  attrib(0, 3, 0); attrib(1, 3, 3); attrib(2, 4, 6); attrib(3, 2, 10); attrib(4, 1, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.ix, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  // (the levers: a small mesh of their own, made again when they move)
  const lvao = gl.createVertexArray(), lvbo = gl.createBuffer(), libo = gl.createBuffer();
  gl.bindVertexArray(lvao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lvbo);
  attrib(0, 3, 0); attrib(1, 3, 3); attrib(2, 4, 6); attrib(3, 2, 10); attrib(4, 1, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, libo);
  gl.bindVertexArray(null);
  let leverCount = 0, leverKey = "";
  const tex = (src, w, h, mip) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const tAtlas = tex(A.canvas, 0, 0, true), tGlow = tex(A.glow, 0, 0, true), tDisp = tex(null, TW, TH, false);
  const anis = gl.getExtension("EXT_texture_filter_anisotropic");
  if (anis) for (const t of [tAtlas, tGlow]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameterf(gl.TEXTURE_2D, anis.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
  const buildMs = performance.now() - t0;

  const { vals, DETENTS, update } = deckValues(id, spec, engines);
  // the autopilot and EFIS panels' lights that follow the flight, from the modes the aircraft sends (the autopilot, the
  // approach, VNAV, LNAV, altitude hold); the autothrust taken as on whenever the autopilot flies in the air (it is not
  // in the data), the flight directors on, LS pressed on an approach the geometry finds
  const lightOn = () => {
    const md = new Set(vals.modes || []), ap = md.has("autopilot"), appr = md.has("approach");
    const st = { ap, ap2: ap && appr, athr: ap && !vals.ground, loc: appr, appr, fd: true, ls: !!vals.app, vnav: md.has("vnav"), lnav: md.has("lnav"), alt: md.has("althold") };
    return (S.apl || []).map((k) => (st[k] ? 1 : 0));
  };
  function paintLights(g, w, h) {
    const on = lightOn(), n = on.length || 1;
    g.fillStyle = "#101214"; g.fillRect(0, 0, w, h);
    on.forEach((o, i) => { g.fillStyle = o ? "#3BE36B" : "#1E2326"; g.fillRect((i * w) / n + 2, 2, w / n - 4, h - 4); });
  }
  // what each page shows, rounded to about a quarter of its pixels: a page is painted and uploaded again only when
  // that changes, at most 30 times a second (a quiet cruise repaints almost nothing)
  const q = (v, s) => Math.round((v || 0) / s);
  function keyOf(name, s) {
    // (the map moves with the aircraft: its places by bearing and by distance in steps of a 300th of the range)
    const hd = s.hdg ?? 0, rg = ndRange(s), to = s.to ? [s.to.id, rg, q(s.to.brg - hd, 0.1), q(s.to.dist, rg / 300)].join() : "";
    const sel = [s.selAlt, s.selHdg, s.qnh, s.std, s.modes?.join("+")].join();
    const ndk = [q(hd, phone ? 0.25 : 0.08), q((s.trk ?? hd) - hd, phone ? 0.25 : 0.1), Math.round(s.gs || 0), to, s.selHdg, s.app ? q(s.app.dist, 0.05) : ""].join();
    const A = airData(s), ap = s.app ? [s.app.rwy, q(s.app.locDots, 0.02), q(s.app.gsDots, 0.02), q(s.app.dist, 0.1)].join() : "";
    // (on a phone in the steps a small screen shows: the attitude to a quarter of a degree, the speed tape to half a
    // knot, the altitude tape to five feet, the heading to a quarter of a degree; a page repainted only when one moves)
    const [qa, qr, qs, qh, qh2] = phone ? [0.25, 0.25, 0.5, 5, 0.25] : [0.04, 0.1, 0.1, 1, 0.06];
    const pf = [q(s.pitch, qa), q(s.roll, qr), q(A.ias, qs), q(A.mach, 0.001), q(s.alt, qh), q(s.vs, 25), q(hd, qh2), q(s.trk, phone ? 0.5 : 0.2), s.phase, s.ground, sel, ap, s.ra < 2500 ? q(s.ra, phone ? 5 : 1) : ""].join();
    switch (name) {
      case "pfd": return pf;
      case "pfdw": return pf;
      case "aux": return pfdAuxKey(s);
      case "nd": case "ndw": return ndk + "|" + (s.app ? [s.app.rwy, q(s.app.dist, 0.05)].join() : "") + "|" + Math.round(s.tas ?? -1);
      case "stby": return [q(s.pitch, 0.2), q(s.roll, 0.3)].join();
      case "isis": return [q(s.pitch, 0.25), q(s.roll, 0.5), q(airData(s).ias, 1), q(s.alt, 10), s.std, s.qnh].join();
      case "sasi": return String(q(airData(s).ias, 1));
      case "salt": return String(q(s.alt, 10));
      case "six": return [q(s.pitch, 0.1), q(s.roll, 0.1), q(s.ias ?? s.gs, 0.2), q(s.alt, 1), q(s.vs, 10), q(hd, 0.1)].join();
      case "apl": return lightOn().join("");
      case "lcd": { const A = airData(s); return [sel, s.ground, (s.alt ?? 0) > 28000, Math.round(A.ias), A.mach.toFixed(3)].join(); }
      case "baro": return [s.std, s.qnh].join();
      case "xpdr": return s.squawk || "";
      case "ewd": case "ewdw": return [q(s.n1, 0.002), s.gear > 0.5, s.phase, s.ground, q(s.alt, 500), s.flapDetent, q(s.flap, 0.01)].join();
      case "sd": case "sdw": return [s.ground, q(s.alt, 50), q(s.vs, 50), Math.floor((s.t || 0) / 30), Math.floor(Date.now() / 60000)].join();
      default: return [s.from?.id, s.to?.id, q(s.to?.dist, 1)].join();
    }
  }
  function paint(now, force) {
    gl.bindTexture(gl.TEXTURE_2D, tDisp);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const p of parts) {
      const name = p.kind;
      if (!force && now - p.at < Math.max(33, p.every)) continue;
      const key = keyOf(name === "pfdL" ? "pfd" : name === "pfdR" ? "aux" : name, vals);
      if (!force && key === p.key) continue;
      p.key = key; p.at = now;
      if (name === "apl") paintLights(p.g, p.w, p.h);
      else if (name === "pfdL") pfd(p.g, p.w, p.h, vals, style);
      else if (name === "pfdR") pfdAux(p.g, p.w, p.h, vals, style);
      else paintPage(name, p.g, p.w, p.h, vals, style);
      // (the page into its place: WebGL's rows run bottom up, the texture's v from the bottom as the quads take it)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, p.x, TH - p.y - p.h, gl.RGBA, gl.UNSIGNED_BYTE, p.cv);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }
  // the levers where the phase has them: thrust (Airbus in its detents: FLX MCT on the take-off, TOGA on a go-around,
  // CL in flight with the autothrust, IDLE on the ground, reverse after landing; the others by the fan speed), the flap
  // lever in its gate step, the speed brake lever pulled with the spoilers, the gear lever. Each handle shaped as its
  // maker's: the Airbus thrust levers' grey paddles with the red A/THR buttons and the reverse latches, the flap lever's
  // grip, the speed brake's; the Boeing T-handles with the TO/GA and A/T disconnect switches, the piggyback reverse
  // levers, the flap lever's handle; their slots in the pedestal's top
  function levers() {
    const ph = vals.phase, airbus = spec.pedestal?.kind === "airbus";
    const rev = (vals.rev ?? (ph === "rollout" ? 1 : 0)) > 0.2;
    const th = rev ? -34 : airbus ? ({ takeoff: 19, goaround: 26, taxi: -24, parked: -24, rollout: -24 }[ph] ?? 2) : Math.round(mix(-24, 26, clamp((vals.n1 - 0.2) / 0.75, 0, 1)) / 3) * 3;
    // (the speed brake lever in its three places, retracted, flight detent half way, full (ground spoilers): the
    // surfaces' eased travel in tenths rebuilt the levers' mesh, and with it the cached deck, five times a deployment)
    const spv = clamp(vals.spoiler ?? 0, 0, 1), sp = spv > 0.7 ? 1 : spv > 0.15 ? 0.4 : 0;
    const fi = Math.max(0, DETENTS.indexOf(vals.flapDetent)) / (DETENTS.length - 1);
    const key = Math.round(th) + ":" + fi.toFixed(3) + ":" + sp + ":" + !!vals.gearDown + ":" + rev;
    if (key === leverKey || !S.levers) return;
    leverKey = key;
    const m = new Mesh(), grey = col("#BFC4C9"), dark = col("#1E2125"), ivory = col("#DCD7CA"), metal = col("#8E959C");
    for (const L of S.levers) {
      if (L.kind === "gear") {
        // (the gear lever on the panel: its knob, a wheel, up or down in its slot)
        const dn = vals.gearDown, base = at(L.F, L.u, L.v, 0.0), tip = at(L.F, L.u, L.v + (dn ? -0.055 : 0.055), 0.075);
        m.tube([base, tip], 0.007, col("#B9BEC3"), { occ: 0.6, m: 5, seg: 8 });
        m.cyl(frame(tip, L.F.u, L.F.v, L.F.w), 0, 0, -0.008, 0.008, 0.024, 0.024, col("#E4E6E8"), { occ: 0.7, seg: 20, capC: col("#CFD3D6") });
        m.cyl(frame(tip, L.F.u, L.F.v, L.F.w), 0, 0, -0.0085, 0.0085, 0.0245, 0.0245, col("#9AA0A6"), { occ: 0.7, seg: 20, cap: false });
        continue;
      }
      const a = (L.kind === "thrust" || L.kind === "power" ? th : L.kind === "flap" ? -6 - fi * 38 : L.kind === "cond" ? 18 : L.kind === "brake" ? -8 - sp * 36 : -20) * R;
      const tip = [L.base[0] + Math.sin(a) * L.len, L.base[1], L.base[2] + Math.cos(a) * L.len];
      // (the slot the lever runs in: dark, along its travel, in the quadrant's top)
      const sl = L.kind === "thrust" || L.kind === "power" ? 0.11 : 0.07;
      m.box(frame([L.base[0], L.base[1], L.base[2] + 0.001], [0, -1, 0], [1, 0, 0], [0, 0, 1]), 0, 0, 0, 0.006, sl, 0.002, col("#08090A"), { occ: 0.4 });
      m.tube([L.base, tip], L.kind === "thrust" ? 0.0075 : 0.006, airbus ? metal : dark, { occ: 0.7, m: 5, seg: 8 });
      const Fh = frame(tip, [0, -1, 0], [Math.cos(a), 0, -Math.sin(a)], [Math.sin(a), 0, Math.cos(a)]), s = Math.sign(L.y) || 1;
      if (L.handle === "airbus") {
        // (the paddle: light grey, rounded, a darker band where the hand grips, the A/THR button outboard, the latch ahead)
        m.box(Fh, 0, 0, 0.004, 0.025, 0.016, 0.03, grey, { r: 0.012, bevel: 0.007, occ: 0.85, m: 5 });
        m.box(Fh, 0, 0, -0.024, 0.0255, 0.0165, 0.006, col("#3A3F45"), { r: 0.012, bevel: 0.003, occ: 0.85 });
        m.box(Fh, 0, 0.001, 0.034, 0.018, 0.002, 0.0015, col("#F2F2EE"), { occ: 0.9 });
        m.cyl(frame(at(Fh, -s * 0.026, -0.004, 0.01), [0, 0, 1], [1, 0, 0], [0, s, 0]), 0, 0, -0.003, 0.004, 0.0065, 0.0065, col("#C21F26"), { occ: 0.9, seg: 12 });
        m.box(Fh, 0, 0.02, -0.012, 0.012, 0.004, 0.012, dark, { r: 0.003, bevel: 0.002, occ: 0.8 });
      } else if (L.handle === "boeing") {
        // (the T-handle across the lever, the TO/GA switch on its front, the A/T disconnect at its outboard end: the 737's
        // ivory, the 777's and 747's larger and grey, the 787's a rounded block)
        const Fb = frame(tip, [0, 0, 1], [1, 0, 0], [0, 1, 0]), big = id === "b777" || id === "b747";
        if (id === "b787") m.box(Fh, 0, 0, 0.008, 0.034, 0.016, 0.014, ivory, { r: 0.012, bevel: 0.006, occ: 0.85, m: 5 });
        else m.cyl(Fb, 0, 0, big ? -0.04 : -0.032, big ? 0.04 : 0.032, big ? 0.014 : 0.0115, big ? 0.014 : 0.0115, big ? col("#C8CCD0") : ivory, { occ: 0.85, m: 5, seg: 14, capC: big ? col("#B5BABF") : col("#C9C4B6") });
        m.cyl(frame(at(Fb, -0.012, 0, 0.0), [0, 1, 0], [0, 0, 1], [1, 0, 0]), 0, 0, 0, 0.005, 0.004, 0.004, dark, { occ: 0.9, seg: 8 });
        m.cyl(Fb, 0, 0, s * 0.032, s * 0.036, 0.006, 0.006, dark, { occ: 0.9, seg: 10 });
        // (the reverse lever riding on the front of the thrust lever: up when reverse is selected)
        const ra = (rev ? 40 : 0) * R, rb = at(Fh, 0, 0.012, -0.05), rt = add(rb, [Math.cos(a) * 0.01 - Math.sin(ra) * 0.0, 0, 0.035 + (rev ? 0.02 : 0)]);
        m.tube([rb, rt], 0.004, dark, { occ: 0.8, seg: 6 });
        m.box(frame(rt, [0, -1, 0], [1, 0, 0], [0, 0, 1]), 0, 0, 0, 0.012, 0.006, 0.005, dark, { r: 0.003, bevel: 0.002, occ: 0.8 });
      } else if (L.handle === "power") {
        // (the turboprops' power levers: a black T-handle across, its number on a white band round the grip)
        const Fb = frame(tip, [0, 0, 1], [1, 0, 0], [0, 1, 0]);
        m.cyl(Fb, 0, 0, -0.03, 0.03, 0.016, 0.016, col("#1C1E21"), { occ: 0.85, m: 5, seg: 14, capC: col("#2A2D31") });
        m.cyl(Fb, 0, 0, -0.006, 0.006, 0.0165, 0.0165, col("#E6E8EA"), { occ: 0.9, seg: 14, cap: false });
      } else if (L.handle === "cond") {
        // (the condition levers: the ATR's red block, the Q400's dark handle with its white band)
        if (id === "atr") m.box(Fh, 0, 0, 0.004, 0.018, 0.014, 0.016, col("#A5221B"), { r: 0.006, bevel: 0.005, occ: 0.85, m: 5 });
        else { m.box(Fh, 0, 0, 0.004, 0.02, 0.013, 0.016, col("#2A2D31"), { r: 0.006, bevel: 0.005, occ: 0.85, m: 5 }); m.box(Fh, 0, 0, 0.004, 0.0205, 0.0135, 0.003, col("#E6E8EA"), { occ: 0.9 }); }
      }
      else if (L.handle === "flap") {
        if (airbus) {
          // (the Airbus flap lever: a grey grip across, its trigger under it)
          m.box(Fh, 0, 0, 0.006, 0.03, 0.011, 0.016, grey, { r: 0.008, bevel: 0.005, occ: 0.85, m: 5 });
          m.box(Fh, 0, -0.012, -0.004, 0.014, 0.003, 0.008, dark, { occ: 0.85 });
        } else {
          // (the Boeing flap handle: shaped like a flap, light grey, across the lever)
          m.box(Fh, 0, 0.006, 0.004, 0.028, 0.02, 0.006, col("#D5D7D9"), { r: 0.006, bevel: 0.004, occ: 0.85, m: 5 });
          m.box(Fh, 0, -0.012, 0.004, 0.028, 0.004, 0.009, col("#AEB2B6"), { r: 0.003, bevel: 0.002, occ: 0.85 });
        }
      } else if (L.kind === "brake") {
        if (airbus) {
          // (the speed brake lever: a dark grip, ARM when pulled up on the ground)
          m.box(Fh, 0, 0, 0.004, 0.012, 0.022, 0.014, col("#2C3035"), { r: 0.008, bevel: 0.005, occ: 0.85, m: 5 });
          m.box(Fh, 0, 0, 0.019, 0.009, 0.016, 0.002, col("#D8DCE0"), { occ: 0.9 });
        } else {
          const Fb = frame(tip, [0, 0, 1], [1, 0, 0], [0, 1, 0]);
          m.cyl(Fb, 0, 0, -0.026, 0.026, 0.009, 0.009, col("#C9CDD1"), { occ: 0.85, m: 5, seg: 12 });
        }
      } else m.box(Fh, 0, 0, 0, 0.018, 0.03, 0.014, L.c, { r: 0.01, bevel: 0.006, occ: 0.85, m: 5 });
    }
    const d = m.data();
    gl.bindBuffer(gl.ARRAY_BUFFER, lvbo); gl.bufferData(gl.ARRAY_BUFFER, d.v, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(lvao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, libo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.ix, gl.DYNAMIC_DRAW); gl.bindVertexArray(null);
    leverCount = d.ix.length; stats.leverTris = leverCount / 3;
  }

  // the projection and view: the map's field of view and middle, a near plane a few centimetres out
  const pv = new Float32Array(16);
  function matrices(ax, eye, fovy, aspect, off) {
    const f = 1 / Math.tan(fovy / 2), n = 0.02, fa = 20;
    const P = [f / aspect, 0, 0, 0, 0, f, 0, 0, off[0], off[1], (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0];
    const { r, u, d } = ax;
    const V = [r[0], u[0], -d[0], 0, r[1], u[1], -d[1], 0, r[2], u[2], -d[2], 0, -dot(r, eye), -dot(u, eye), dot(d, eye), 1];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k2 = 0; k2 < 4; k2++) s += P[k2 * 4 + j] * V[i * 4 + k2]; pv[i * 4 + j] = s; }
  }
  // the eye: turned about the neck (10 cm behind it), leaning a little toward a side window when looking out of it
  function eyeOf(ax) {
    const d = ax.d, yaw = Math.atan2(d[1], d[0]);
    const lean = smooth(0.6, 1.4, Math.abs(yaw)) * 0.09 * Math.sign(yaw);
    return [0.1 * (d[0] - 1) - smooth(1.2, 2.2, Math.abs(yaw)) * 0.05, spec.eyeY + 0.1 * d[1] + lean, 0.08 * d[2]];
  }

  let L = lighting(30, norm([0.4, 0.3, 0.8])), lastPaint = 0, lightV = 0, sunWas = null;
  // (the screens' glow: their places once, in one array)
  const lightArr = new Float32Array(S.lights.slice(0, 8).flat());
  /* the cache: the deck drawn into a texture only when what it shows changes (the look, the light, a lever, the size);
     every frame only the screens and one copy of the texture over the whole view. The deck is fixed to the camera,
     so a quiet cockpit costs a fraction of drawing it */
  const blit = program(gl, BLIT_VS, BLIT_FS), bvao = gl.createVertexArray(), bvbo = gl.createBuffer();
  gl.bindVertexArray(bvao); gl.bindBuffer(gl.ARRAY_BUFFER, bvbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.bindVertexArray(null);
  const cache = { fb: null, tex: null, depth: null, w: 0, h: 0, key: "", ax: null, eye: null, fovy: 0 };
  let noCache = false;
  // (the look as last drawn and when it last moved: while the head turns or the view zooms the deck is drawn straight,
  // one pass; into the cache only once the look has held still a moment. Redrawn into the cache every frame of a drag,
  // a pinch or a turn of the head, it cost a whole extra pass and a full-screen copy per frame: the phone froze)
  let lastAx = null, lastFov = 0, movedAt = -1e9;
  // (the same look within a hair: 0.0003 of a radian, a third of a pixel; the angles read back from the map wobble by
  // about that every frame, and the eye's place printed to the last digit never matched: the cache was drawn anew in
  // every frame, also with the head still)
  const near = (a, b, e = 3e-4) => Math.abs(a - b) < e;
  const sameAx = (a, b) => !!(a && b) && [0, 1, 2].every((i) => near(a.r[i], b.r[i]) && near(a.u[i], b.u[i]) && near(a.d[i], b.d[i]));
  function cacheSize(w, h) {
    if (cache.w === w && cache.h === h && cache.fb) return;
    if (cache.fb) { gl.deleteFramebuffer(cache.fb); gl.deleteTexture(cache.tex); gl.deleteRenderbuffer(cache.depth); }
    cache.w = w; cache.h = h; cache.key = "";
    gl.activeTexture(gl.TEXTURE3);
    cache.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, cache.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    cache.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, cache.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    cache.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, cache.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cache.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, cache.depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("cockpit cache incomplete");
  }
  const stats = { buildMs, tris: data.ix.length / 3, draws: 3, ms: 0, frames: 0 };
  // the windows as quads (the ring of posts as the deck builds it), sampled on a grid: is any of the outside in view?
  const Lp = spec.posts, mirP = (p) => [p[0], -p[1], p[2]];
  const ringP = [...Lp.slice(1).reverse(), Lp[0], ...Lp.slice(1).map(([b, t]) => [mirP(b), mirP(t)])];
  const winPts = [];
  for (let i = 0; i + 1 < ringP.length; i++) {
    const [b0, t0] = ringP[i], [b1, t1] = ringP[i + 1];
    for (let a = 0; a <= 4; a++) for (let c = 0; c <= 4; c++) winPts.push(lerp3(lerp3(b0, b1, a / 4), lerp3(t0, t1, a / 4), c / 4));
  }
  function outside(ax, fovy, aspect) {
    const tv = Math.tan(fovy / 2) * 1.15, th = tv * aspect, eye = [0, spec.eyeY, 0];
    for (const p of winPts) {
      const v = sub(p, eye), z = dot(v, ax.d);
      if (z > 0.01 && Math.abs(dot(v, ax.r) / z) < th && Math.abs(dot(v, ax.u) / z) < tv) return true;
    }
    return false;
  }
  return {
    id, spec, stats,
    // the flight's values this frame (smoothed into the displays) and where the sun is (degrees over the horizon,
    // its bearing): v = { pitch, roll, gs, alt (ft), hdg, trk, ground, phase, to, from, vsReported }
    values(v, now = performance.now()) { update(v, now); },
    // (what the displays show now, for the checks)
    get shown() { return vals; },
    // (the display pages' canvases by name, for the checks)
    get pages() { return pages; },
    // whether any window is in the view of these axes (fovy in radians): when none is, the map behind need not be drawn
    // looking that way (app.js turns its camera to look straight down meanwhile, a few tiles)
    outside,
    // (the light made anew, and so the cached deck, only when the sun has moved enough to be seen: a quarter of a degree
    // up or down, two round (a turn); asked every five seconds, it drew the whole deck again each time)
    sun(el, azRel) {
      if (sunWas && Math.abs(el - sunWas[0]) < 0.25 && Math.abs((((azRel - sunWas[1]) % 360) + 540) % 360 - 180) < 2) return;
      sunWas = [el, azRel];
      const a = azRel * R, c = Math.cos(el * R); L = lighting(el, norm([c * Math.cos(a), -c * Math.sin(a), Math.max(-0.2, Math.sin(el * R))])); lightV++;
    },
    // draw: ax the view's axes in the aircraft's frame (viewAxes), fovy in radians, aspect, the middle's offset
    draw(ax, fovy, aspect, off = [0, 0], now = performance.now(), eyeAt = null) {
      const t = performance.now();
      paint(now, !lastPaint); lastPaint = now; levers();
      // (moving: the look or the zoom changed since the last frame beyond a hair)
      if (!sameAx(ax, lastAx) || !near(fovy, lastFov, 1e-4)) movedAt = t;
      lastAx = ax; lastFov = fovy;
      // (the cached deck still fits this look: drawn from the cache's own angles, so the screens sit in its holes)
      const W0 = gl.drawingBufferWidth, H0 = gl.drawingBufferHeight;
      const fits = !eyeAt && cache.ax && cache.key === `${aspect.toFixed(4)}|${off}|${lightV}|${leverKey}|${W0}x${H0}` && near(fovy, cache.fovy, 1e-4) && sameAx(ax, cache.ax);
      if (fits) { ax = cache.ax; fovy = cache.fovy; }
      const eye = fits ? cache.eye : eyeAt || eyeOf(ax);
      matrices(ax, eye, fovy, aspect, off);
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.u_pv, false, pv);
      gl.uniform3fv(prog.u.u_eye, eye);
      gl.uniform3fv(prog.u.u_skyCol, L.skyCol); gl.uniform3fv(prog.u.u_skyDir, L.skyDir);
      gl.uniform3fv(prog.u.u_sunCol, L.sunCol); gl.uniform3fv(prog.u.u_sunDir, L.sunDir);
      gl.uniform3fv(prog.u.u_amb, L.amb); gl.uniform3fv(prog.u.u_flood, L.flood); gl.uniform3fv(prog.u.u_spill, L.spill);
      gl.uniform3f(prog.u.u_hood, spec.glare.lip[0][1], spec.glare.lip[0][2] - spec.glare.h, spec.panel.half + 0.05);
      gl.uniform1f(prog.u.u_backlit, L.backlit); gl.uniform1f(prog.u.u_dispK, L.disp); gl.uniform1f(prog.u.u_expo, L.expo);
      if (globalThis.__ck3gaps) gl.uniform4f(prog.u.u_glass, 0, 1, 0, -1); else gl.uniform4f(prog.u.u_glass, 0, 0, 0, L.glass.refl);
      const nl = L.spill[2] > 0.06 ? Math.min(8, S.lights.length) : 0;
      gl.uniform1i(prog.u.u_nl, nl);
      if (nl) gl.uniform4fv(prog.u.u_lights, lightArr.subarray(0, nl * 4));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tAtlas); gl.uniform1i(prog.u.u_atlas, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tGlow); gl.uniform1i(prog.u.u_glow, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tDisp); gl.uniform1i(prog.u.u_disp, 2);
      gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true);
      // (drawn straight, every frame, as at first: when the cache cannot be made or drawn on this GPU)
      const direct = () => {
        gl.depthRange(0, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND);
        gl.uniform1f(prog.u.u_hole, 0);
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, data.opaque, gl.UNSIGNED_INT, 0);
        if (leverCount) { gl.bindVertexArray(lvao); gl.drawElements(gl.TRIANGLES, leverCount, gl.UNSIGNED_INT, 0); gl.bindVertexArray(vao); }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        gl.drawElements(gl.TRIANGLES, data.glass, gl.UNSIGNED_INT, data.opaque * 4);
        gl.depthMask(true); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
      };
      // (straight while the look moves (a drag, a pinch: one pass, not a pass into the cache and a copy), for a look given
      // with its own eye, and where the cache cannot be made)
      if (noCache || globalThis.__ck3nocache || eyeAt || (!fits && t - movedAt < 200)) { direct(); stats.direct = (stats.direct || 0) + 1; stats.ms += performance.now() - t; stats.frames++; return; }
      let was = null, vp = null;
      try {
      const W = W0, H = H0;
      if (!fits) {
        // (the deck into the cache: the screens left as holes, the glass blended in; then back to the map's own target)
        was = gl.getParameter(gl.FRAMEBUFFER_BINDING); vp = gl.getParameter(gl.VIEWPORT);
        cacheSize(W, H);
        // (the cache's texture off every unit the deck's program reads while drawing into it)
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, cache.fb); gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.depthRange(0, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND);
        gl.uniform1f(prog.u.u_hole, 1);
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, data.opaque, gl.UNSIGNED_INT, 0);
        if (leverCount) { gl.bindVertexArray(lvao); gl.drawElements(gl.TRIANGLES, leverCount, gl.UNSIGNED_INT, 0); gl.bindVertexArray(vao); }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        gl.drawElements(gl.TRIANGLES, data.glass, gl.UNSIGNED_INT, data.opaque * 4);
        gl.depthMask(true);
        gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.viewport(vp[0], vp[1], vp[2], vp[3]); was = vp = null;
        cache.key = `${aspect.toFixed(4)}|${off}|${lightV}|${leverKey}|${W}x${H}`; cache.ax = ax; cache.eye = eye; cache.fovy = fovy;
        stats.cached = (stats.cached || 0) + 1;
      }
      // (every frame: the screens, then the cached deck over them and the map, its holes showing the screens)
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
      gl.uniform1f(prog.u.u_hole, 0);
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, dispCount, gl.UNSIGNED_INT, 0);
      gl.useProgram(blit.p);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, cache.tex); gl.uniform1i(blit.u.u_tex, 3);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(bvao); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
      } catch (e) {
        // (the cache failed here: back to the map's target, and from now on the deck drawn straight each frame)
        console.warn("cockpit cache off:", e);
        stats.cacheError = String(e?.message || e); noCache = true;
        try { if (vp) { gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.viewport(vp[0], vp[1], vp[2], vp[3]); } } catch {}
        gl.useProgram(prog.p);
        direct();
      }
      stats.ms += performance.now() - t; stats.frames++;
    },
    dispose() {
      for (const b of [vbo, ibo, lvbo, libo]) gl.deleteBuffer(b);
      gl.deleteVertexArray(vao); gl.deleteVertexArray(lvao);
      for (const t of [tAtlas, tGlow, tDisp]) gl.deleteTexture(t);
      gl.deleteProgram(prog.p); gl.deleteProgram(blit.p); gl.deleteBuffer(bvbo); gl.deleteVertexArray(bvao);
      if (cache.fb) { gl.deleteFramebuffer(cache.fb); gl.deleteTexture(cache.tex); gl.deleteRenderbuffer(cache.depth); }
    },
  };
}
