// The driver's cab and the passenger room in 3D for riding along (site/app.js, the driver's view): the family's cab
// (site/cab-decks.mjs) drawn as the top layer of the map's own WebGL context from the driver's eye, with its own near
// projection and depth (the map's near plane lies far beyond a cab), the windows open so the map shows through. The
// map's camera stands at the same eye (vehicles.cabAt), turned by the vehicle's way and the head's look; the cab is
// drawn from the angles the map got. Its screens show what the ride knows: the speed from the vehicle as drawn, the
// line, the destination and the next stop from the timetable, the doors open while it stands at a stop, the time.
// Light from the sun where the vehicle is; at night the panel's own light, the screens' glow and the dome light.
//
// Cheap on a phone: the cab is a few thousand triangles. It is drawn into a cached texture only once the look, the
// zoom, the light and the size have stayed the same for a moment (CACHE_SETTLE); while the head turns or the zoom
// changes it is drawn straight each frame (never more than once a frame, never from an input event), and every
// frame only the live screens and one copy of the cache. The cache is at most about two million pixels. Loaded only
// when someone takes the driver's view of a vehicle that has a cab; nothing of it costs anyone else.

// (each part asked for with this module's own version (?v=), as the aircraft's cockpit does)
const { R, clamp, mix, smooth, norm, cross, dot, sub, lerp3, STRIDE } = await import(new URL("./cockpit-kit.mjs" + new URL(import.meta.url).search, import.meta.url).href);
const { FAMILIES, familyOf, build, buildRoom } = await import(new URL("./cab-decks.mjs" + new URL(import.meta.url).search, import.meta.url).href);
export { FAMILIES, familyOf };

/* ---------- the sun: its height and bearing at a place and time (the usual approximation, as site/cockpit3d.mjs) ---------- */
export function sunAt(lat, lon, date = new Date()) {
  const d = date.getTime() / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = ((gmst * 15 + lon) * R - ra);
  const la = lat * R, el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { el: el / R, az: ((az / R) + 360) % 360 };
}
// the light in the cab from the sun's height (degrees) and its direction in the vehicle's frame: by day the sky
// through the windows and the sun on what faces it; at dusk warmer; at night the dome light's warm fill, the panels'
// own dim light, the screens' glow on what is near them
function lighting(el, dirA) {
  const day = smooth(-4, 10, el), dusk = smooth(-10, 0, el) * (1 - smooth(4, 18, el)), night = 1 - smooth(-9, 2, el);
  const sunCol = lerp3([1.0, 0.62, 0.38], [1.0, 0.96, 0.9], smooth(2, 25, el)).map((v) => v * 2.0 * day * smooth(-2, 6, el));
  const skyCol = lerp3([0.006, 0.007, 0.012], lerp3([0.55, 0.45, 0.5], [0.62, 0.7, 0.82], smooth(4, 20, el)), smooth(-9, 6, el));
  return {
    sunCol, sunDir: dirA, skyCol, skyDir: norm([0.3, 0, 1]),
    amb: [0.26, 0.27, 0.29].map((v) => v * day + 0.0015),
    // (the dome light and the panel's light: a dim warm fill from above at night)
    flood: [0.05, 0.042, 0.032].map((v) => v * (night + dusk * 0.4)),
    spill: [0.3, 0.38, 0.5].map((v) => v * (0.08 + night * 0.7)),
    glassRefl: day, expo: 1.5 - night * 0.2, disp: 1.0 - night * 0.3, night,
  };
}

/* ---------- shaders (as the aircraft's deck's: materials 0 matte, 1 painted from the atlas, 2 a live screen, 3 glass,
   4 a lamp, 5 metal, 6 cloth) ---------- */
const VS = `#version 300 es
uniform mat4 u_pv; uniform mat4 u_model; uniform float u_doors;
in vec3 a_p; in vec3 a_n; in vec4 a_c; in vec2 a_t; in float a_m;
out vec3 v_p; out vec3 v_n; out vec4 v_c; out vec2 v_t; flat out int v_m;
// (in the passenger room each module has its own place and turn (u_model); the door leaves (material 7) slide open
// along their module by the doors' opening times their u)
void main() {
  v_m = int(a_m + 0.5); vec3 p = a_p; if (v_m == 7) p.x += u_doors * a_t.x;
  vec4 w = u_model * vec4(p, 1.0); v_p = w.xyz; v_n = mat3(u_model) * a_n; v_c = a_c; v_t = a_t; gl_Position = u_pv * w;
}`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D u_atlas; uniform sampler2D u_disp;
uniform vec3 u_eye; uniform vec3 u_skyCol; uniform vec3 u_skyDir; uniform vec3 u_sunCol; uniform vec3 u_sunDir; uniform vec3 u_amb; uniform vec3 u_flood;
uniform vec3 u_spill; uniform float u_hole; uniform vec4 u_lights[6]; uniform int u_nl; uniform float u_dispK; uniform float u_refl; uniform float u_expo; uniform float u_night;
in vec3 v_p; in vec3 v_n; in vec4 v_c; in vec2 v_t; flat in int v_m; out vec4 o;
vec3 lin(vec3 c) { return c * c * (c * 0.3 + 0.7); }
vec3 tone(vec3 c) { c = 1.0 - exp(-c * u_expo); return pow(c, vec3(1.0 / 2.2)); }
void main() {
  vec3 n = normalize(v_n), V = normalize(u_eye - v_p);
  if (dot(n, V) < 0.0) n = -n;
  float occ = v_c.a, fr = pow(1.0 - max(dot(n, V), 0.0), 5.0);
  if (v_m == 3) {
    float refl = 0.035 * u_refl * smoothstep(0.35, 1.0, fr * 4.0);
    o = vec4(min(u_skyCol, vec3(1.0)) * refl, refl); return;
  }
  if (v_m == 2) {
    if (u_hole > 0.5) { o = vec4(0.0); return; }
    vec3 e = lin(texture(u_disp, v_t).rgb) * u_dispK * 1.25;
    o = vec4(tone(e + u_skyCol * (0.012 + 0.04 * fr) * occ), 1.0); return;
  }
  vec3 base = v_m == 1 ? lin(texture(u_atlas, v_t).rgb) : v_c.rgb;
  if (v_m == 4) { o = vec4(tone(base * (1.2 + 1.8 * u_night)), 1.0); return; }
  float hemi = 0.5 + 0.5 * dot(n, u_skyDir);
  vec3 L = u_amb * (0.6 + 0.4 * occ) + u_skyCol * hemi * occ * 0.8 + u_sunCol * max(dot(n, u_sunDir), 0.0) * occ * occ;
  L += u_flood * (0.5 + 0.5 * max(-n.z, 0.0) + 0.4 * max(n.z, 0.0)) * (0.5 + 0.5 * occ);
  for (int i = 0; i < 6; i++) {
    if (i >= u_nl) break;
    vec3 d = u_lights[i].xyz - v_p; float dd = dot(d, d);
    L += u_spill * u_lights[i].w * max(dot(n, d * inversesqrt(dd)), 0.0) / (1.0 + dd * 18.0);
  }
  vec3 c = base * L;
  float k = v_m == 5 ? 0.5 : v_m == 6 ? 0.0 : 0.1, p = v_m == 5 ? 50.0 : 12.0;
  vec3 H = normalize(u_skyDir + V);
  c += (u_skyCol + u_sunCol * 0.3) * pow(max(dot(n, H), 0.0), p) * k * occ + u_skyCol * fr * 0.035 * occ;
  o = vec4(tone(c), 1.0);
}`;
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

/* ---------- the painted panels (the atlas): plain shapes, legends as bars of light, no words, no maker's art ---------- */
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const legend = (g, x, y, w, h) => { g.fillStyle = "#3F444B"; rr(g, x - 3, y - 3, w + 6, h + 6, 4); g.fill(); g.fillStyle = "#B8BDC3"; g.fillRect(x + w * 0.15, y + h * 0.35, w * 0.7, h * 0.3); };
const PAINT = {
  // the on-board computer's panel: grey, the display's black surround upper left, the switches' grey legend plates
  ibisPanel(g, w, h) {
    g.fillStyle = "#5F646B"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1A1C1F"; rr(g, w * 0.07, h * 0.08, w * 0.4, h * 0.55, 10); g.fill();
    for (const [x, y] of [[0.62, 0.12], [0.75, 0.1], [0.88, 0.12], [0.62, 0.42], [0.78, 0.46], [0.9, 0.46], [0.1, 0.72], [0.24, 0.72], [0.36, 0.72], [0.5, 0.72], [0.62, 0.7], [0.75, 0.75], [0.88, 0.75]]) legend(g, x * w - 22, y * h, 44, 12);
    g.fillStyle = "#C9CDD1"; for (const [x, y] of [[0.02, 0.04], [0.97, 0.04], [0.02, 0.93], [0.97, 0.93]]) { g.beginPath(); g.arc(x * w, y * h, 5, 0, 7); g.fill(); }
  },
  // the fuse board: rows of small breakers, light, with their dark levers
  fuseBoard(g, w, h) {
    g.fillStyle = "#8E9399"; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
      const x = 22 + i * 24, y = 24 + r * 90;
      g.fillStyle = "#F0EFEA"; g.fillRect(x, y, 18, 58); g.fillStyle = "#E4C93A"; g.fillRect(x, y, 18, 8);
      g.fillStyle = "#2A2D31"; g.fillRect(x + 5, y + 22, 8, 16);
    }
  },
  // a column of rotary switches and push buttons beside the seat
  knobColumn(g, w, h) {
    g.fillStyle = "#4A4F56"; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 6; r++) for (let i = 0; i < 2; i++) {
      const x = 48 + i * 96, y = 36 + r * 58, c = ["#2A2D31", "#C93A3A", "#2F66C9", "#2A2D31"][(r + i) % 4];
      g.fillStyle = "#C9CDD1"; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill();
    }
  },
  // the floor's chequer plate
  chequer(g, w, h) {
    g.fillStyle = "#4B4F54"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#5F646A"; g.lineWidth = 4;
    for (let y = 8; y < h; y += 32) for (let x = 8; x < w; x += 32) { const o = ((y / 32) | 0) % 2 ? 16 : 0; g.beginPath(); g.moveTo(x + o, y); g.lineTo(x + o + 12, y + 12); g.stroke(); }
  },
  parkBox(g, w, h) { g.fillStyle = "#6A6F76"; g.fillRect(0, 0, w, h); legend(g, w * 0.2, h * 0.86, w * 0.6, 10); },
  // the U-Bahn V's middle panel (photo 7, its plate 743 x 324 px there): anthracite, an orange-on-black legend plate
  // over every push button (the buttons themselves stand out of it in 3D), the small pressure gauge top left, the
  // speedometer's black square round its dial, screws in the corners
  ubMid(g, w, h) {
    g.fillStyle = "#2A2C30"; g.fillRect(0, 0, w, h);
    const P = (px, py) => [((px - 392) / 743) * w, ((py - 243) / 324) * h];
    for (const [px, py] of [[518, 308], [572, 305], [628, 305], [695, 293], [752, 293], [810, 292], [879, 301], [937, 301], [996, 299], [1059, 299], [488, 390], [627, 377], [1029, 384],
      [486, 457], [535, 490], [484, 523], [624, 452], [625, 525], [694, 525], [753, 525], [812, 525], [883, 525], [881, 375], [882, 450], [979, 490], [1031, 455], [1034, 523]]) {
      const [x, y] = P(px, py - 33);
      g.fillStyle = "#0E0F11"; g.fillRect(x - 17, y - 6, 34, 12); g.fillStyle = "#E89A3A"; g.fillRect(x - 11, y - 1.5, 22, 3);
    }
    const [gx, gy] = P(453, 308); g.fillStyle = "#E9E6DD"; g.fillRect(gx - 14, gy - 16, 28, 32); g.strokeStyle = "#1A1B1D"; g.lineWidth = 2; g.beginPath(); g.moveTo(gx, gy + 8); g.lineTo(gx + 6, gy - 8); g.stroke();
    const [dx, dy] = P(757, 399); g.fillStyle = "#121315"; g.fillRect(dx - 52, dy - 52, 104, 104);
    g.fillStyle = "#6C7076"; for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
  },
  // its right panel (photo 2): the line table over the radio's display (four coloured heads, U1 to U4, and a light
  // grid), the keys round the display, a red key at its foot
  ubRight(g, w, h) {
    g.fillStyle = "#2A2C30"; g.fillRect(0, 0, w, h);
    const tx = w * 0.3, tw = w * 0.5, ty = h * 0.05, th = h * 0.24;
    g.fillStyle = "#ECECE8"; g.fillRect(tx, ty, tw, th);
    ["#E3000F", "#A862A4", "#EF7C00", "#00963F"].forEach((c, i) => { g.fillStyle = c; g.fillRect(tx + (tw / 4) * i, ty, tw / 4 - 1, th * 0.2); });
    g.strokeStyle = "#9DA1A6"; g.lineWidth = 1; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(tx, ty + th * 0.2 + (th * 0.8 * i) / 4); g.lineTo(tx + tw, ty + th * 0.2 + (th * 0.8 * i) / 4); g.stroke(); }
    g.fillStyle = "#16171A"; g.fillRect(w * 0.29, h * 0.29, w * 0.42, h * 0.33);
    for (let r = 0; r < 4; r++) { g.fillStyle = "#C9CCCF"; g.fillRect(w * 0.24, h * (0.31 + r * 0.075), 14, 11); g.fillRect(w * 0.73, h * (0.31 + r * 0.075), 14, 11); }
    for (let c = 0; c < 7; c++) { g.fillStyle = "#C9CCCF"; g.fillRect(w * (0.3 + c * 0.058), h * 0.66, 14, 11); }
    g.fillStyle = "#B3262B"; g.fillRect(w * 0.24, h * 0.66, 14, 11);
    for (const [x, y] of [[0.22, 0.12], [0.2, 0.5], [0.12, 0.78], [0.52, 0.86], [0.82, 0.16], [0.82, 0.42], [0.8, 0.68]]) legend(g, w * x - 18, h * y, 36, 8);
  },
  // its left panel (photo 7): the vehicle's display among its keys, the light instruction plate under it, the dimmer's
  // legend
  ubLeft(g, w, h) {
    g.fillStyle = "#2A2C30"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#121315"; g.fillRect(w * 0.06, h * 0.08, w * 0.75, h * 0.5);
    for (let r = 0; r < 5; r++) { g.fillStyle = "#AEB2B7"; g.fillRect(w * 0.08, h * (0.13 + r * 0.085), 12, 10); g.fillRect(w * 0.7, h * (0.13 + r * 0.085), 12, 10); }
    g.fillStyle = "#E6E7E3"; g.fillRect(w * 0.05, h * 0.64, w * 0.62, h * 0.3);
    g.fillStyle = "#5A5E64"; for (let i = 0; i < 6; i++) g.fillRect(w * 0.08, h * (0.68 + i * 0.04), w * (0.3 + (i % 3) * 0.08), 3);
    legend(g, w * 0.82, h * 0.62, 34, 8);
  },
  // the Citaro's switch panel (photo 5 through the solved camera; u, v on the panel give x = (u / 0.36 + 0.5) w,
  // y = (0.5 - v / 0.32) h): the strip of rocker switches top left, the note card and the vent's darker round top
  // right, the plate behind the drive's keys, light legends by the keys and the round buttons
  citaroRight(g, w, h) {
    const X = (u) => (u / 0.36 + 0.5) * w, Y = (v) => (0.5 - v / 0.32) * h;
    g.fillStyle = "#5A5E64"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#4C5056"; g.fillRect(0, Y(-0.1), w, h - Y(-0.1));
    g.fillStyle = "#1C1E22"; rr(g, X(-0.18), Y(0.135), X(0.0) - X(-0.18), Y(0.065) - Y(0.135), 6); g.fill();
    for (let i = 0; i < 6; i++) { g.fillStyle = "#2E3135"; g.fillRect(X(-0.175 + i * 0.029) + 2, Y(0.128), X(0.025) - X(0) - 5, Y(0.072) - Y(0.128)); }
    g.fillStyle = "#ECEDEA"; g.fillRect(X(-0.012), Y(0.125), X(0.046) - X(0), Y(0.07) - Y(0.125));
    g.fillStyle = "#6A6E74"; for (let i = 0; i < 5; i++) g.fillRect(X(-0.006), Y(0.115) + i * 9, X(0.034) - X(0), 2);
    g.fillStyle = "#3E4248"; g.beginPath(); g.arc(X(0.079), Y(0.096), (X(0.066) - X(0)), 0, 7); g.fill();
    g.fillStyle = "#16181B"; rr(g, X(-0.078), Y(0.04), X(0.096) - X(0), Y(0.0) - Y(0.04), 5); g.fill();
    g.fillStyle = "#DDE1E5"; for (const u of [-0.06, -0.03, 0.0]) g.fillRect(X(u) - 3, Y(0.022) - 5, 6, 10);
    for (const [u, v] of [[-0.096, -0.002], [-0.07, -0.002], [0.014, 0.004], [0.051, 0.004], [-0.07, -0.098], [-0.028, -0.095], [0.016, -0.091], [0.061, -0.089]]) legend(g, X(u) - 12, Y(v) - 4, 24, 7);
    g.fillStyle = "#8E9297"; for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  },
  // the left console's keys: two rows of dark keys with light symbols, a small knob and a switch's plate
  citaroKeys(g, w, h) {
    g.fillStyle = "#4C5056"; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const x = 150 + i * 36, y = 18 + r * 36; g.fillStyle = "#1C1E22"; rr(g, x, y, 30, 28, 4); g.fill(); g.fillStyle = "#C9CDD1"; g.fillRect(x + 10, y + 12, 10, 4); }
    g.fillStyle = "#1C1E22"; g.beginPath(); g.arc(80, 48, 16, 0, 7); g.fill(); g.fillStyle = "#9EA3A8"; g.beginPath(); g.arc(80, 48, 7, 0, 7); g.fill();
    legend(g, 20, 70, 36, 8);
  },
  // the Cityjet's middle panel (1.0 x 0.29 m; u across from its middle, x = (u + 0.5) w): blue, the DMI's dark housing
  // with a row of keys over and under the screen, the vehicle display's housing right of the middle, the light plates
  // by the round buttons, the brake gauge's dark ring
  cjMid(g, w, h) {
    const X = (u) => (u + 0.5) * w, Y = (v) => (0.5 - v / 0.29) * h;
    g.fillStyle = "#2C82C9"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1D1F23"; rr(g, X(-0.32), Y(0.13), X(0.3) - X(0), Y(-0.13) - Y(0.13), 6); g.fill();
    g.fillStyle = "#C9CDD1"; for (let i = 0; i < 9; i++) { g.fillRect(X(-0.29 + i * 0.026) - 4, Y(0.112) - 4, 8, 8); g.fillRect(X(-0.29 + i * 0.026) - 4, Y(-0.112) - 4, 8, 8); }
    g.fillStyle = "#1D1F23"; rr(g, X(0.13), Y(0.13), X(0.23) - X(0), Y(-0.05) - Y(0.13), 6); g.fill();
    for (let i = 0; i < 4; i++) legend(g, X(-0.39), Y(0.085 - i * 0.042) - 4, 20, 8);
    g.fillStyle = "#2A2C30"; g.beginPath(); g.arc(X(0.46), Y(0.075), 18, 0, 7); g.fill();
  },
  // its left panel (0.56 x 0.26 m, turned toward the driver): the radio's dark unit with its keypad, the key matrix's
  // dark block with its keys in red, yellow, green, white, blue and orange (photo: 5 by 4), the blue covers of the
  // sockets under it
  cjLeft(g, w, h) {
    const X = (u) => (u / 0.56 + 0.5) * w, Y = (v) => (0.5 - v / 0.26) * h;
    g.fillStyle = "#2C82C9"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1D1F23"; rr(g, X(-0.265), Y(0.05), X(0.2) - X(0), Y(-0.06) - Y(0.05), 5); g.fill();
    g.fillStyle = "#AEB4B0"; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) g.fillRect(X(-0.1 + c * 0.014) - 3, Y(0.035 - r * 0.022) - 3, 7, 6);
    g.fillStyle = "#1D1F23"; rr(g, X(0.06), Y(0.11), X(0.19) - X(0), Y(-0.1) - Y(0.11), 6); g.fill();
    const K = ["#D42A2A", "#E8C21C", "#3FA45A", "#E9EBEC", "#2F66C9", "#F08A1E"];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) { g.fillStyle = (r + c) % 3 === 2 ? "#3A3D42" : K[(r * 4 + c * 3) % 6]; g.fillRect(X(0.08 + c * 0.038), Y(0.095 - r * 0.033), 13, 11); }
    g.fillStyle = "#2E6FD0"; for (const u of [0.1, 0.15]) { g.beginPath(); g.arc(X(u), Y(-0.085), 10, 0, 7); g.fill(); }
  },
  // its right panel (0.46 x 0.28 m): the large screen's dark frame, the rotary switch's dark panel with light legend
  // bars round the knob
  cjRight(g, w, h) {
    const X = (u) => (u / 0.46 + 0.5) * w, Y = (v) => (0.5 - v / 0.28) * h;
    g.fillStyle = "#2C82C9"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1D1F23"; rr(g, X(-0.18), Y(0.1), X(0.24) - X(0), Y(-0.1) - Y(0.1), 6); g.fill();
    g.fillStyle = "#1D1F23"; rr(g, X(0.075), Y(0.09), X(0.115) - X(0), Y(-0.11) - Y(0.09), 5); g.fill();
    g.fillStyle = "#C9CDD1"; for (const [u, v] of [[0.1, 0.06], [0.13, 0.065], [0.16, 0.06], [0.1, 0.03], [0.16, 0.03]]) g.fillRect(X(u) - 5, Y(v) - 2, 10, 4);
  },
  // the slope under the left panel: blue, the second display's dark frame with a row of keys under it
  cjLow(g, w, h) {
    g.fillStyle = "#2C82C9"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1D1F23"; rr(g, w * 0.08, h * 0.08, w * 0.8, h * 0.84, 6); g.fill();
    g.fillStyle = "#C9CDD1"; for (let i = 0; i < 8; i++) g.fillRect(w * (0.16 + i * 0.075), h * 0.8, 10, 8);
  },
  // the Taurus's instrument panel (0.48 x 0.175 m; u across from its middle, v up): anthracite, the brake gauge's
  // small white dial far left, the two rows of round lamp buttons under the dials (pale white, grey, yellow, blue,
  // cyan, pink, green and red caps as in the photo), the brake's and the drive's symbols as light bars at the rows' ends
  taurusMid(g, w, h) {
    const X = (u) => (u / 0.48 + 0.5) * w, Y = (v) => (0.5 - v / 0.175) * h;
    g.fillStyle = "#2B2D31"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#E9E7E0"; g.beginPath(); g.arc(X(-0.172), Y(0.03), 20, 0, 7); g.fill(); g.strokeStyle = "#1A1B1D"; g.lineWidth = 2; g.beginPath(); g.moveTo(X(-0.172), Y(0.03)); g.lineTo(X(-0.172) + 9, Y(0.03) - 13); g.stroke();
    const caps = ["#E9EBEC", "#9DA3A9", "#E9EBEC", "#9DA3A9", "#E8D84A", "#9DA3A9", "#8FB9E8", "#B9DDF0", "#9FD7E6", "#E9C1D9", "#C9E6B9", "#E9EBEC", "#E9C1D9", "#8FB9E8", "#8FB9E8"];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 15; i++) { g.fillStyle = "#151618"; g.beginPath(); g.arc(X(-0.105 + i * 0.015), Y(-0.046 - r * 0.017), 8, 0, 7); g.fill(); g.fillStyle = r && i % 4 === 1 ? "#D0563C" : caps[(i + r * 5) % 15]; g.beginPath(); g.arc(X(-0.105 + i * 0.015), Y(-0.046 - r * 0.017), 6, 0, 7); g.fill(); }
    g.fillStyle = "#C9CDD1"; for (const u of [-0.15, 0.15]) { g.fillRect(X(u) - 5, Y(-0.035), 10, 18); g.beginPath(); g.arc(X(u), Y(-0.03), 9, 0, 7); g.fill(); }
    for (const u of [0.05, 0.065, 0.08]) { g.fillStyle = "#151618"; g.beginPath(); g.arc(X(u), Y(-0.08), 7, 0, 7); g.fill(); }
  },
  // the large display's housing (0.30 x 0.24 m): dark, a row of keys over and under the screen, a column each side
  taurusDisp(g, w, h) {
    g.fillStyle = "#1E2023"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#3A3D42"; for (let i = 0; i < 9; i++) { g.fillRect(w * (0.12 + i * 0.09), h * 0.04, 22, 14); g.fillRect(w * (0.12 + i * 0.09), h * 0.9, 22, 14); }
    for (let i = 0; i < 6; i++) { g.fillRect(w * 0.025, h * (0.18 + i * 0.11), 14, 20); g.fillRect(w * 0.93, h * (0.18 + i * 0.11), 14, 20); }
  },
  // the levers' plates and the switches' strip: black, white scale marks
  taurusLev(g, w, h) {
    g.fillStyle = "#141517"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#D8DBDE"; for (let i = 0; i < 9; i++) g.fillRect(w * 0.08, h * (0.1 + i * 0.09), w * (i % 2 ? 0.08 : 0.14), 3);
    for (let i = 0; i < 9; i++) g.fillRect(w * 0.84, h * (0.1 + i * 0.09), w * (i % 2 ? 0.06 : 0.1), 3);
  },
  // the Talent's instrument band (0.74 x 0.24 m, turned and tilted as its display): dark, the gauges' black rings,
  // the row of coloured lamp buttons under them (red, orange, yellow, blue, white and green caps as in the photo), the
  // keys' grey plates at its foot
  talentBand(g, w, h) {
    const X = (u) => (u / 0.74 + 0.5) * w, Y = (v) => (0.5 - v / 0.24) * h;
    g.fillStyle = "#2A2C30"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#16171A"; for (const [u, v, r] of [[-0.051, 0.047, 30], [0.085, 0.062, 26], [0.188, 0.067, 26]]) { g.beginPath(); g.arc(X(u), Y(v), r, 0, 7); g.fill(); }
    const caps = ["#D7262B", "#F08A1E", "#E8C21C", "#2F66C9", "#E9EBEC", "#3FA45A", "#D7262B", "#E9EBEC", "#F08A1E", "#2F66C9", "#E8C21C", "#E9EBEC", "#D7262B", "#3FA45A", "#E9EBEC", "#F08A1E"];
    caps.forEach((c, i) => { const x = X(-0.29 + i * 0.034); g.fillStyle = "#101113"; g.fillRect(x - 9, Y(-0.07) - 7, 18, 14); g.fillStyle = c; g.fillRect(x - 7, Y(-0.07) - 5, 14, 10); });
    g.fillStyle = "#4A4E54"; g.fillRect(X(-0.33), Y(0.06), X(-0.12) - X(-0.33), Y(-0.02) - Y(0.06));
    g.fillStyle = "#9DA3A9"; for (let i = 0; i < 6; i++) g.fillRect(X(-0.32 + i * 0.033), Y(0.04), 12, 9);
  },
  // the grey console's face on the left: grey, the two buttons' dark rings, a legend bar under each
  talentLeft(g, w, h) {
    g.fillStyle = "#8E959C"; g.fillRect(0, 0, w, h);
    legend(g, w * 0.22, h * 0.8, w * 0.2, 9); legend(g, w * 0.62, h * 0.8, w * 0.2, 9);
  },
  // the E2's black panel (the E1's pattern): the battery's voltmeter upper left, a legend bar under each lamp and key,
  // the rotary switch's grey plate, the dead man's lamp's frame
  e2Panel(g, w, h) {
    const X = (u) => (u / 0.62 + 0.5) * w, Y = (v) => (0.5 - v / 0.22) * h;
    g.fillStyle = "#1C1D1F"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#E9E6DA"; g.beginPath(); g.arc(X(-0.24), Y(0.055), 20, 0, 7); g.fill(); g.fillStyle = "#1C1D1F"; g.fillRect(X(-0.24) - 1, Y(0.055) - 16, 2, 16);
    g.fillStyle = "#8E9399"; rr(g, X(-0.27), Y(-0.005), X(-0.21) - X(-0.27), Y(-0.06) - Y(-0.005), 4); g.fill();
    for (const [u, v] of [[-0.12, 0.022], [-0.07, 0.022], [0.0, 0.022], [0.05, 0.022], [0.12, 0.022], [0.17, 0.022], [-0.14, -0.065], [-0.08, -0.065], [-0.02, -0.065], [0.04, -0.065], [0.1, -0.065]]) legend(g, X(u) - 12, Y(v), 24, 7);
    g.fillStyle = "#3A3C40"; g.fillRect(X(0.13), Y(-0.045), X(0.19) - X(0.13), Y(-0.075) - Y(-0.045));
  },
  // the IBIS keypad: dark, its display's black window upper left, rows of light keys with a few coloured ones
  e2Keypad(g, w, h) {
    g.fillStyle = "#26282B"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#0E0F10"; g.fillRect(w * 0.08, h * 0.08, w * 0.45, h * 0.3);
    const cs = ["#D8D9D4", "#D8D9D4", "#E3C23A", "#E3C23A", "#3FA45A", "#D8D9D4", "#C93A3A", "#D8D9D4"];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { g.fillStyle = i > 3 ? "#D8D9D4" : cs[(r * 3 + i) % cs.length]; g.fillRect(w * (0.08 + i * 0.145), h * (0.5 + r * 0.15), w * 0.1, h * 0.1); }
    for (let r = 0; r < 2; r++) for (let i = 0; i < 2; i++) { g.fillStyle = "#D8D9D4"; g.fillRect(w * (0.66 + i * 0.15), h * (0.1 + r * 0.17), w * 0.1, h * 0.1); }
  },
  // the X's panel right of the screens' hood: dark, a row of keys under its display
  xPanel(g, w, h) {
    g.fillStyle = "#33363B"; g.fillRect(0, 0, w, h);
    for (let c = 0; c < 6; c++) { g.fillStyle = "#9EA3A9"; g.fillRect(w * (0.06 + c * 0.075), h * 0.84, 18, 12); }
    legend(g, w * 0.72, h * 0.12, 44, 10);
  },
};
function atlas(tiles, size) {
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  const g = cv.getContext("2d"), out = {};
  let x = 0, y = 0, row = 0;
  for (const [id, w0, h0, painter] of tiles) {
    const k = size / 1024, w = Math.round(w0 * k), h = Math.round(h0 * k);
    if (x + w > size) { x = 0; y += row + 2; row = 0; }
    g.save(); g.translate(x, y); g.scale(k, k); PAINT[painter]?.(g, w0, h0); g.restore();
    // (v from the bottom, as the texture is uploaded flipped)
    out[id] = [(x + 1) / size, 1 - (y + h - 1) / size, (x + w - 1) / size, 1 - (y + 1) / size];
    x += w + 2; row = Math.max(row, h);
  }
  return { canvas: cv, tiles: out };
}

/* ---------- the screens' pages: per page its canvas size and how often at most it is painted (ms); painted again only
   when what it shows changes ---------- */
const PAGES = { speed: [384, 288, 100], doors: [384, 288, 200], ibis: [320, 192, 250], mirror: [192, 128, 5000], pax: [512, 128, 250],
  dial: [256, 256, 100], ubDiag: [352, 224, 200], ubAtc: [384, 200, 250], busSpeed: [256, 256, 100], busRev: [256, 256, 150], busMid: [256, 192, 250], busPax: [512, 128, 250],
  etcs: [480, 360, 100], cjTrain: [320, 200, 200], gsmr: [192, 96, 1000], cjInfo: [320, 152, 500], cjGauge: [128, 128, 250], cjPax: [512, 128, 250],
  tSpeed: [256, 256, 100], tForce: [256, 256, 150], tLzb: [64, 288, 250], tDiag: [480, 360, 250], rjPax: [512, 128, 250] };
// the ETCS DMI's colours (ERA's: dark blue ground, grey, medium and dark grey, yellow, orange, red)
const DMI = { bg: "#031122", grey: "#C3C3C3", mid: "#969696", dark: "#555555", yellow: "#DFDF00", orange: "#EA9100", red: "#BF0002", white: "#FFFFFF", shadow: "#08182F" };
// the planning area's distance scale (metres): straight to 100, then halving up to 4000, as ERA's
const dmiY = (d) => { d = Math.max(0, d); const y0 = 285, y100 = 205; return d <= 100 ? y0 - (d / 100) * (y0 - y100) : y100 - (Math.log2(d / 100) / Math.log2(40)) * (y100 - 25); };
// the U-Bahn lines' own colours (the line table, the radio's display)
const LINE_COL = { U1: "#E3000F", U2: "#A862A4", U3: "#EF7C00", U4: "#00963F", U5: "#4FB3BF", U6: "#9D6930" };
const FONT = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const fit = (g, text, max, size, weight = 700) => { let s = size; g.font = `${weight} ${s}px ${FONT}`; while (s > 10 && g.measureText(text).width > max) { s -= 1; g.font = `${weight} ${s}px ${FONT}`; } return text; };
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
function paintPage(name, g, w, h, s) {
  const night = s.night > 0.5;
  if (name === "speed") {
    // (the vehicle's screen: the speed large, a bar under it to 70 km/h, the line and the time, the state of the
    // drive in small fields)
    g.fillStyle = "#0E1A24"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#18303F"; g.fillRect(0, 0, w, 34);
    g.fillStyle = "#CFE3EE"; g.font = `700 22px ${FONT}`; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText(s.line ? `${s.line}` : "", 12, 18);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 12, 18);
    const v = Math.max(0, Math.round(s.kmh || 0));
    g.textAlign = "right"; g.fillStyle = "#F2F6F8"; g.font = `700 118px ${FONT}`; g.fillText(String(v), w * 0.66, h * 0.46);
    g.textAlign = "left"; g.fillStyle = "#8FB3C6"; g.font = `600 30px ${FONT}`; g.fillText("km/h", w * 0.69, h * 0.52);
    const bx = 18, bw = w - 36, by = h * 0.74;
    g.fillStyle = "#1F3646"; g.fillRect(bx, by, bw, 16);
    g.fillStyle = v > (s.limit || 70) ? "#E2563B" : "#4FC38A"; g.fillRect(bx, by, bw * clamp(v / 80, 0, 1), 16);
    g.fillStyle = "#8FB3C6"; for (let i = 0; i <= 8; i++) g.fillRect(bx + (bw * i) / 8 - 1, by + 18, 2, i % 2 ? 6 : 10);
    // (the fields: doors, brake, pantograph up)
    const f = [[s.doors > 0.05 ? "#E2A93B" : "#2E4B5C"], [v < 1 ? "#E2563B" : "#2E4B5C"], ["#4FC38A"]];
    f.forEach(([c], i) => { g.fillStyle = c; g.fillRect(18 + i * 60, h - 34, 50, 18); });
    return;
  }
  if (name === "doors") {
    // (the doors' screen: the tram from above, its doors on the right side, green closed, amber open; under it the
    // next stop)
    g.fillStyle = "#101418"; g.fillRect(0, 0, w, h);
    const n = s.doorCount || 6, x0 = 26, x1 = w - 26, y = h * 0.3, hh = 46;
    g.fillStyle = "#2A3138"; rr(g, x0, y, x1 - x0, hh, 18); g.fill();
    g.strokeStyle = "#596570"; g.lineWidth = 2; rr(g, x0, y, x1 - x0, hh, 18); g.stroke();
    for (let i = 0; i < n; i++) {
      const dx = x0 + 30 + ((x1 - x0 - 60) * i) / Math.max(1, n - 1);
      g.fillStyle = s.doors > 0.05 ? "#F0A830" : "#3CC07A"; g.fillRect(dx - 12, y + hh - 2, 24, 10);
    }
    g.fillStyle = "#AEB8C1"; g.font = `600 20px ${FONT}`; g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText(s.doors > 0.05 ? s.t.open : s.t.closed, x0, y - 14);
    g.fillStyle = "#F2F4F6"; g.fillText(fit(g, s.next || "", w - 52, 30), x0, h * 0.8);
    g.fillStyle = "#7F8A94"; g.font = `600 16px ${FONT}`; g.fillText(s.t.next, x0, h * 0.8 - 30);
    return;
  }
  if (name === "ibis") {
    // (the on-board computer: a pale display with dark text: the direction, line and route, the next stops, the date
    // and time; buttons in a grid along its foot)
    g.fillStyle = night ? "#7C8A86" : "#C9D3CF"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#18201E"; g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.font = `700 22px "DejaVu Sans Mono", monospace`; g.fillText(fit(g, `${s.t.dir}: ${s.dest || ""}`, w - 20, 22, 700), 10, 26);
    g.font = `700 20px "DejaVu Sans Mono", monospace`; g.fillText(`${s.line || ""}  ${String(s.run ?? 1).padStart(2, "0")}`, 10, 52);
    g.font = `600 13px "DejaVu Sans Mono", monospace`; g.textAlign = "right";
    const d = s.now; g.fillText(`${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`, w - 10, 50); g.fillText(hhmm(d), w - 10, 66);
    g.textAlign = "left"; g.font = `600 14px "DejaVu Sans Mono", monospace`;
    (s.ahead || []).slice(0, 3).forEach((x, i) => g.fillText(fit(g, x, w * 0.5, 14, 600), 18, 84 + i * 16));
    g.strokeStyle = "#18201E"; g.lineWidth = 1.5;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const bx = w * 0.53 + c * 36, by = 76 + r * 28; g.strokeRect(bx, by, 32, 24); if (r === 2 && c === 1) { g.fillStyle = "#3A7BE0"; g.fillRect(bx + 1, by + 1, 30, 22); } }
    for (let c = 0; c < 5; c++) g.strokeRect(10 + c * 30, h - 34, 26, 26);
    return;
  }
  if (name === "pax") {
    // (the passenger display: the line's badge, the destination, the next stop large, the time; amber on black as the
    // displays in the cars, the stop in white)
    g.fillStyle = "#06080A"; g.fillRect(0, 0, w, h);
    g.fillStyle = LINE_COL[s.line] || "#C3202A"; g.fillRect(10, 12, 70, 44);
    g.fillStyle = "#FFFFFF"; g.font = `700 32px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(fit(g, s.line || "", 64, 32), 45, 35);
    g.textAlign = "left"; g.fillStyle = "#FFB238"; g.font = `600 26px ${FONT}`; g.fillText(fit(g, s.dest || "", w - 190, 26, 600), 92, 35);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 12, 35);
    g.textAlign = "left"; g.fillStyle = "#F4F4F0"; g.font = `700 40px ${FONT}`; g.fillText(fit(g, s.next || "", w - 24, 40), 12, 92);
    return;
  }
  if (name === "dial") {
    // (the analogue speedometer in the U-Bahn V's desk: a white face in its black square, 0 to 100 km/h over 270
    // degrees, a tick every 5, figures every 20, the needle at the speed, the red mark at 80)
    const cx = w / 2, cy = h / 2, r = w * 0.44, a = (v) => (135 + (v / 100) * 270) * (Math.PI / 180);
    g.fillStyle = "#121315"; g.fillRect(0, 0, w, h);
    g.fillStyle = night ? "#C9C6B8" : "#F2F0E8"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = "#1A1B1D"; g.fillStyle = "#1A1B1D"; g.textAlign = "center"; g.textBaseline = "middle";
    for (let v = 0; v <= 100; v += 5) {
      const k = v % 20 === 0 ? 0.13 : v % 10 === 0 ? 0.09 : 0.05, c = Math.cos(a(v)), sn = Math.sin(a(v));
      g.lineWidth = v % 10 === 0 ? 3 : 1.5; g.beginPath(); g.moveTo(cx + c * r * 0.93, cy + sn * r * 0.93); g.lineTo(cx + c * r * (0.93 - k), cy + sn * r * (0.93 - k)); g.stroke();
      if (v % 20 === 0) { g.font = `600 22px ${FONT}`; g.fillText(String(v), cx + c * r * 0.66, cy + sn * r * 0.66); }
    }
    g.strokeStyle = "#D2262B"; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, r * 0.9, a(79), a(81)); g.stroke();
    g.font = `600 16px ${FONT}`; g.fillStyle = "#3A3C40"; g.fillText("km/h", cx, cy - r * 0.38);
    const va = a(clamp(s.kmh || 0, 0, 100));
    g.strokeStyle = "#1A1B1D"; g.lineWidth = 4; g.beginPath(); g.moveTo(cx - Math.cos(va) * r * 0.12, cy - Math.sin(va) * r * 0.12); g.lineTo(cx + Math.cos(va) * r * 0.82, cy + Math.sin(va) * r * 0.82); g.stroke();
    g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill();
    return;
  }
  if (name === "ubDiag") {
    // (the vehicle's display: the six cars from above with their doors each side (green closed, amber open), the
    // speed as a bar, the line, the next stop and the time; black, as the display in photo 7)
    g.fillStyle = "#07080A"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#D8DCE0"; g.font = `700 26px ${FONT}`; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText(s.line || "", 14, 22);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 14, 22);
    const n = 6, x0 = 16, cw = (w - 32) / n, y = h * 0.36, hh = 34, open = s.doors > 0.05;
    for (let i = 0; i < n; i++) {
      g.strokeStyle = "#AEB4BA"; g.lineWidth = 2; g.strokeRect(x0 + i * cw + 3, y, cw - 6, hh);
      for (let d = 0; d < 3; d++) { const dx = x0 + i * cw + 3 + ((cw - 6) * (d + 0.5)) / 3; g.fillStyle = open ? "#F0A830" : "#3CC07A"; g.fillRect(dx - 5, y - 6, 10, 5); g.fillRect(dx - 5, y + hh + 1, 10, 5); }
    }
    const v = Math.max(0, Math.round(s.kmh || 0));
    g.fillStyle = "#1E2A33"; g.fillRect(16, h * 0.66, w - 32, 14); g.fillStyle = "#4FC38A"; g.fillRect(16, h * 0.66, (w - 32) * clamp(v / 80, 0, 1), 14);
    g.fillStyle = "#F2F4F6"; g.font = `600 22px ${FONT}`; g.textAlign = "left"; g.fillText(fit(g, s.next || "", w - 110, 22, 600), 14, h - 22);
    g.textAlign = "right"; g.fillText(`${v} km/h`, w - 14, h - 22);
    return;
  }
  if (name === "ubAtc") {
    // (the train radio's display: the line in its colour, the destination, the next stop large, the time)
    g.fillStyle = "#0B0D10"; g.fillRect(0, 0, w, h);
    g.fillStyle = LINE_COL[s.line] || "#C3202A"; g.fillRect(12, 12, 74, 44);
    g.fillStyle = "#FFFFFF"; g.font = `700 32px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(fit(g, s.line || "", 66, 32), 49, 35);
    g.textAlign = "left"; g.fillStyle = "#C9D2DA"; g.font = `600 24px ${FONT}`; g.fillText(fit(g, s.dest || "", w - 180, 24, 600), 98, 35);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 12, 35);
    g.textAlign = "left"; g.fillStyle = "#8C98A3"; g.font = `600 17px ${FONT}`; g.fillText(s.t.next, 12, 86);
    g.fillStyle = "#F4F4F0"; g.font = `700 38px ${FONT}`; g.fillText(fit(g, s.next || "", w - 24, 38), 12, 124);
    (s.ahead || []).slice(1, 3).forEach((x, i) => { g.fillStyle = "#8C98A3"; g.font = `600 18px ${FONT}`; g.fillText(fit(g, x, w - 24, 18, 600), 12, 160 + i * 22); });
    return;
  }
  if (name === "busSpeed" || name === "busRev") {
    // (the Citaro's cluster: black faces, white ticks and figures, an orange needle. The speedometer 0 to 120 km/h
    // over 240 degrees; the second dial the engine's turns, 0 to 25 hundred a minute, a green band where it runs
    // most, its needle from the speed (an automatic gearbox: idling at 6, up with the speed in each gear))
    const speed = name === "busSpeed", top = speed ? 120 : 25, kmh = clamp(s.kmh || 0, 0, 120);
    const val = speed ? kmh : kmh < 0.5 ? 6 : 9 + ((kmh % 22) / 22) * 9 + Math.min(4, kmh / 25);
    const cx = w / 2, cy = h / 2, r = w * 0.46, a = (v) => (150 + (v / top) * 240) * (Math.PI / 180);
    g.fillStyle = "#08090A"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#111214"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = night ? "#C8CDD2" : "#E6EAEE"; g.fillStyle = g.strokeStyle; g.textAlign = "center"; g.textBaseline = "middle";
    if (!speed) { g.strokeStyle = "#3FA45A"; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, r * 0.86, a(10), a(16)); g.stroke(); g.strokeStyle = g.fillStyle; }
    const step = speed ? 10 : 1, big = speed ? 20 : 5;
    for (let v = 0; v <= top; v += step) {
      const c = Math.cos(a(v)), sn = Math.sin(a(v)), k = v % big === 0 ? 0.14 : 0.07;
      g.lineWidth = v % big === 0 ? 3 : 1.5; g.beginPath(); g.moveTo(cx + c * r * 0.95, cy + sn * r * 0.95); g.lineTo(cx + c * r * (0.95 - k), cy + sn * r * (0.95 - k)); g.stroke();
      if (v % big === 0) { g.font = `600 ${speed ? 24 : 26}px ${FONT}`; g.fillText(String(v), cx + c * r * 0.64, cy + sn * r * 0.64); }
    }
    g.font = `600 15px ${FONT}`; g.fillStyle = "#9AA0A6"; g.fillText(speed ? "km/h" : "x100", cx, cy + r * 0.42);
    const va = a(clamp(val, 0, top));
    g.strokeStyle = "#F07A1E"; g.lineWidth = 5; g.beginPath(); g.moveTo(cx - Math.cos(va) * r * 0.14, cy - Math.sin(va) * r * 0.14); g.lineTo(cx + Math.cos(va) * r * 0.86, cy + Math.sin(va) * r * 0.86); g.stroke();
    g.fillStyle = "#2A2C30"; g.beginPath(); g.arc(cx, cy, 13, 0, 7); g.fill();
    return;
  }
  if (name === "busMid") {
    // (the small display between the dials: the line and the time, the next stop, the doors (amber open), the stop
    // asked for (a red lamp))
    g.fillStyle = "#06080A"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#D7DEE4"; g.font = `700 28px ${FONT}`; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText(fit(g, s.line || "", 110, 28), 12, 26);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 12, 26);
    g.textAlign = "left"; g.fillStyle = "#F2F4F6"; g.font = `600 26px ${FONT}`; g.fillText(fit(g, s.next || "", w - 24, 26, 600), 12, 84);
    const open = s.doors > 0.05;
    g.fillStyle = open ? "#F0A830" : "#2E3B44"; for (let i = 0; i < 4; i++) g.fillRect(14 + i * 34, h - 52, 24, 34);
    g.fillStyle = s.req ? "#FF3B30" : "#3A1C1E"; g.beginPath(); g.arc(w - 40, h - 35, 18, 0, 7); g.fill();
    return;
  }
  if (name === "busPax") {
    // (Wiener Linien's display in the bus (Innenanzeige NG265): a light face in a red frame, the line and the
    // destination on top, the stops after the next one, the next stop white on red at the foot; on the right the red
    // field whose stop sign lights when someone has asked the bus to stop (a sign, not the words))
    g.fillStyle = "#C21F2A"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#EEF3F6"; g.fillRect(6, 6, 392, 88);
    g.fillStyle = "#D9E6EF"; g.fillRect(6, 6, 392, 26);
    g.fillStyle = "#FFFFFF"; g.fillRect(10, 9, 52, 20); g.fillStyle = "#1D4F91"; g.font = `700 19px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(fit(g, s.line || "", 48, 19), 36, 20);
    g.fillStyle = "#1E2A36"; g.font = `700 21px ${FONT}`; g.fillText(fit(g, s.dest || "", 320, 21), 230, 20);
    g.fillStyle = "#C21F2A"; g.fillRect(22, 36, 3, 56);
    g.textAlign = "left"; g.font = `600 19px ${FONT}`; g.fillStyle = "#1E2A36";
    (s.ahead || []).slice(1, 3).reverse().forEach((x, i) => { g.fillRect(22, 46 + i * 26, 10, 3); g.fillText(fit(g, x, 350, 19, 600), 40, 48 + i * 26); });
    g.fillStyle = "#FFFFFF"; g.font = `700 24px ${FONT}`; g.fillText(fit(g, s.next || "", 380, 24), 14, 110);
    const on = !!s.req, cx = 456, cy = 64;
    g.fillStyle = on ? "#FF4A3A" : "#8E1720"; g.fillRect(404, 6, 102, 116);
    g.strokeStyle = on ? "#FFFFFF" : "#C98C90"; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy - 12, 24, 0, 7); g.stroke();
    g.fillStyle = g.strokeStyle; g.fillRect(cx - 3, cy + 12, 6, 34); g.fillRect(cx - 14, cy - 15, 28, 6);
    return;
  }
  if (name === "etcs") {
    // (the ETCS DMI after ERA's layout, drawn on 640 x 480: area A the target's distance (digits and bar) with the
    // target speed over it, B the circular speed gauge (0 to 180 km/h over 288 degrees, the needle at the speed, the
    // speed in its hub, the permitted speed's band and hook on the rim, yellow from the target speed up while the
    // braking curve to the target is watched, the needle orange over the permitted speed), C the mode fields, D the
    // planning area (the distance scale to 4,000 m, the permitted speed ahead as a grey profile, the next stop as the
    // target where it falls to zero), E the next stop as a text line, F the soft keys, G the time. The target: the
    // next stop, where the train stops (as if its authority ended there; nothing in the data gives signals)
    g.save(); g.scale(w / 640, h / 480);
    g.fillStyle = DMI.bg; g.fillRect(0, 0, 640, 480);
    g.strokeStyle = DMI.shadow; g.lineWidth = 2;
    for (const [x, y, ww, hh] of [[0, 15, 54, 300], [54, 15, 280, 300], [334, 15, 246, 300], [54, 315, 280, 50], [0, 365, 334, 100], [334, 315, 246, 150], [580, 15, 60, 450]]) g.strokeRect(x + 1, y + 1, ww - 2, hh - 2);
    // (the dial to 180 km/h, or for a faster train a linear one to 250, numbered every 50 (ERA's own 250 km/h dial not
    // checked))
    const V = s.dialMax || 180, step = V > 200 ? 50 : 20, cx = 194, cy = 165, R0 = 125, ang = (v) => ((-144 + (288 * clamp(v, 0, V)) / V) - 90) * (Math.PI / 180);
    const kmh = Math.max(0, s.kmh || 0), vp = s.vperm ?? 160, tsm = s.tsm && s.toStop != null, over = kmh > vp + 0.5;
    // (the rim: the permitted speed's band, yellow from the target in target speed monitoring; the hook at it)
    g.lineWidth = 10;
    g.strokeStyle = DMI.dark; g.beginPath(); g.arc(cx, cy, R0 - 5, ang(0), ang(vp)); g.stroke();
    if (tsm) { g.strokeStyle = DMI.yellow; g.beginPath(); g.arc(cx, cy, R0 - 5, ang(s.vtarget || 0), ang(vp)); g.stroke(); }
    g.lineWidth = 6; g.strokeStyle = tsm ? DMI.yellow : DMI.dark;
    g.beginPath(); g.moveTo(cx + Math.cos(ang(vp)) * (R0 - 10), cy + Math.sin(ang(vp)) * (R0 - 10)); g.lineTo(cx + Math.cos(ang(vp)) * (R0 + 14), cy + Math.sin(ang(vp)) * (R0 + 14)); g.stroke();
    // (the ticks: every 10 km/h, longer and numbered every 20)
    g.strokeStyle = DMI.white; g.fillStyle = DMI.white; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `600 17px ${FONT}`;
    for (let v = 0; v <= V; v += 10) {
      const a = ang(v), c = Math.cos(a), sn = Math.sin(a), L2 = v % step ? 10 : 18;
      g.lineWidth = v % step ? 1.5 : 2.5; g.beginPath(); g.moveTo(cx + c * (R0 - 12), cy + sn * (R0 - 12)); g.lineTo(cx + c * (R0 - 12 - L2), cy + sn * (R0 - 12 - L2)); g.stroke();
      if (v % step === 0) g.fillText(String(v), cx + c * (R0 - 46), cy + sn * (R0 - 46));
    }
    // (the needle and its hub with the speed)
    const nc = over ? DMI.orange : tsm && kmh > (s.vtarget || 0) + 1 ? DMI.yellow : DMI.grey, a = ang(kmh);
    g.strokeStyle = nc; g.lineWidth = 7; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (R0 - 22), cy + Math.sin(a) * (R0 - 22)); g.stroke();
    g.fillStyle = nc; g.beginPath(); g.arc(cx, cy, 25, 0, 7); g.fill();
    g.fillStyle = "#000000"; g.font = `700 24px ${FONT}`; g.fillText(String(Math.round(kmh)), cx, cy + 1);
    // (A: the target speed over the target's distance, digits and the bar on a scale to 1,000 m)
    if (tsm) {
      const d = Math.max(0, s.toStop);
      g.fillStyle = DMI.yellow; g.font = `700 22px ${FONT}`; g.fillText(String(Math.round(s.vtarget || 0)), 27, 34);
      g.fillStyle = DMI.grey; g.font = `600 16px ${FONT}`; g.fillText(d >= 10000 ? "" : String(Math.round(d / 10) * 10), 27, 62);
      g.strokeStyle = DMI.grey; g.lineWidth = 1;
      for (const t of [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]) { const y = 300 - (t <= 100 ? t * 0.6 : 60 + Math.log10(t / 100) * 165); g.beginPath(); g.moveTo(t % 500 ? 30 : 26, y); g.lineTo(38, y); g.stroke(); }
      const yd = 300 - (d <= 100 ? d * 0.6 : 60 + Math.log10(Math.min(1000, d) / 100) * 165);
      g.fillStyle = DMI.grey; g.fillRect(40, yd, 10, 300 - yd);
    }
    // (C: the mode and level fields)
    g.strokeStyle = DMI.dark; g.lineWidth = 2; for (let i = 0; i < 5; i++) g.strokeRect(60 + i * 54, 322, 46, 36);
    g.fillStyle = DMI.grey; g.fillRect(70, 332, 26, 16); g.fillRect(124, 334, 26, 12);
    // (D: the planning area: the distance lines, the permitted speed ahead as a grey profile, the target)
    g.strokeStyle = DMI.dark; g.lineWidth = 1; g.fillStyle = DMI.grey; g.font = `600 14px ${FONT}`; g.textAlign = "right";
    for (const [d, lab] of [[0, "0"], [25], [50], [75], [100], [250], [500, "500"], [1000, "1000"], [2000, "2000"], [4000, "4000"]]) {
      const y = dmiY(d); g.beginPath(); g.moveTo(374, y); g.lineTo(574, y); g.stroke(); if (lab) g.fillText(lab, 370, y);
    }
    const dEnd = s.toStop != null ? Math.max(0, s.toStop) : 4000, wSp = 70 + (130 * Math.min(vp, 200)) / 200;
    g.fillStyle = "#2B3446"; g.fillRect(380, dmiY(Math.min(4000, dEnd)), wSp, dmiY(0) - dmiY(Math.min(4000, dEnd)));
    if (s.toStop != null && s.toStop < 4000) {
      const y = dmiY(s.toStop);
      g.strokeStyle = DMI.yellow; g.lineWidth = 3; g.beginPath(); g.moveTo(380, y); g.lineTo(540, y); g.stroke();
      g.fillStyle = DMI.yellow; g.beginPath(); g.moveTo(548, y); g.lineTo(560, y - 7); g.lineTo(560, y + 7); g.fill();
    }
    // (E: the next stop as a message; G: the time; F: the soft keys)
    g.textAlign = "left"; g.fillStyle = DMI.grey; g.font = `600 17px ${FONT}`;
    g.fillText(hhmm(s.now), 8, 385); g.fillStyle = DMI.white; g.fillText(fit(g, s.next || "", 270, 17, 600), 56, 385);
    if (s.ahead?.[1]) { g.fillStyle = DMI.mid; g.fillText(fit(g, s.ahead[1], 270, 17, 600), 56, 409); }
    g.textAlign = "right"; g.fillStyle = DMI.grey; g.font = `600 22px ${FONT}`;
    g.fillText(`${hhmm(s.now)}:${String(s.now.getSeconds()).padStart(2, "0")}`, 572, 450);
    g.strokeStyle = DMI.dark; g.lineWidth = 2; for (let i = 0; i < 5; i++) g.strokeRect(586, 22 + i * 64, 48, 56);
    g.restore();
    return;
  }
  if (name === "cjTrain") {
    // (the vehicle's display (the second screen): the unit from above, its cars and their doors each side (green
    // closed, amber open), the line and the time, the speed, the next stop)
    g.fillStyle = "#0A0E14"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1C2A3A"; g.fillRect(0, 0, w, 30);
    g.fillStyle = "#D8DCE0"; g.font = `700 20px ${FONT}`; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText(s.line || "", 10, 16);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 10, 16);
    const n = s.cars || 3, x0 = 14, cw = (w - 28) / n, y = 70, hh = 30, open = s.doors > 0.05;
    for (let i = 0; i < n; i++) {
      g.strokeStyle = "#AEB4BA"; g.lineWidth = 2; g.strokeRect(x0 + i * cw + 3, y, cw - 6, hh);
      for (let d = 0; d < 2; d++) { const dx = x0 + i * cw + 3 + ((cw - 6) * (d + 0.5)) / 2; g.fillStyle = open ? "#F0A830" : "#3CC07A"; g.fillRect(dx - 6, y - 7, 12, 5); g.fillRect(dx - 6, y + hh + 2, 12, 5); }
    }
    const v = Math.max(0, Math.round(s.kmh || 0));
    g.fillStyle = "#F2F4F6"; g.font = `700 34px ${FONT}`; g.textAlign = "left"; g.fillText(`${v}`, 14, 146); g.font = `600 16px ${FONT}`; g.fillStyle = "#8FA3B6"; g.fillText("km/h", 74, 150);
    g.fillStyle = "#F2F4F6"; g.font = `600 18px ${FONT}`; g.fillText(fit(g, s.next || "", w - 28, 18, 600), 14, 182);
    return;
  }
  if (name === "gsmr") {
    // (the radio's small display: green, the line and the trip's number, the time)
    g.fillStyle = night ? "#5F7A58" : "#A9C79E"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#16201A"; g.font = `700 26px "DejaVu Sans Mono", monospace`; g.textBaseline = "middle"; g.textAlign = "left";
    g.fillText(fit(g, `${s.line || ""} ${String(s.run ?? 1).padStart(3, "0")}`, w - 16, 26, 700), 8, 30);
    g.font = `600 22px "DejaVu Sans Mono", monospace`; g.fillText(hhmm(s.now), 8, 70);
    return;
  }
  if (name === "cjInfo") {
    // (the second display on the slope: a pale screen with the stops ahead, the next one first, and the time)
    g.fillStyle = night ? "#8C9390" : "#CDD3D0"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1C2220"; g.fillRect(0, 0, w, 26);
    g.fillStyle = "#E4E8E6"; g.font = `700 17px ${FONT}`; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText(fit(g, `${s.line || ""}  ${s.dest || ""}`, w - 80, 17), 8, 14);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 8, 14);
    g.textAlign = "left"; g.fillStyle = "#1C2220";
    (s.ahead || []).slice(0, 3).forEach((x, i) => { g.font = `${i ? 600 : 700} ${i ? 18 : 22}px ${FONT}`; g.fillText(fit(g, x, w - 20, i ? 18 : 22, i ? 600 : 700), 10, 48 + i * 34); });
    return;
  }
  if (name === "cjGauge") {
    // (the brake gauge: a white dial 0 to 10 bar, the main reservoir's needle at 9, the brake cylinder's at 3.5 bar
    // while it stands, else released)
    const cx = w / 2, cy = h / 2, r = w * 0.45, a = (v) => (135 + v * 27) * (Math.PI / 180);
    g.fillStyle = "#151618"; g.fillRect(0, 0, w, h);
    g.fillStyle = night ? "#C9C6B8" : "#F2F0E8"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = "#1A1B1D"; for (let v = 0; v <= 10; v++) { const c = Math.cos(a(v)), sn = Math.sin(a(v)); g.lineWidth = 2; g.beginPath(); g.moveTo(cx + c * r * 0.92, cy + sn * r * 0.92); g.lineTo(cx + c * r * 0.75, cy + sn * r * 0.75); g.stroke(); }
    for (const [v, c] of [[9, "#C8202A"], [(s.kmh || 0) < 1 ? 3.5 : 0, "#1A1B1D"]]) { g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a(v)) * r * 0.8, cy + Math.sin(a(v)) * r * 0.8); g.stroke(); }
    return;
  }
  if (name === "cjPax") {
    // (the Cityjet's passenger screen: blue, the line and the destination large, the time, the next stops under it
    // each with its dot on a line, the next one's dot green)
    g.fillStyle = "#1F25C8"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#FFFFFF"; g.textBaseline = "middle"; g.textAlign = "left"; g.font = `700 22px ${FONT}`; g.fillText(fit(g, s.line || "", 60, 22), 10, 16);
    g.font = `700 20px ${FONT}`; g.fillText(fit(g, s.dest || "", w - 140, 20), 10, 38);
    g.textAlign = "right"; g.font = `700 22px ${FONT}`; g.fillText(hhmm(s.now), w - 10, 16);
    g.fillRect(10, 52, w - 20, 2);
    g.textAlign = "left"; g.font = `600 15px ${FONT}`;
    (s.ahead || []).slice(0, 3).forEach((x, i) => { const y = 68 + i * 19; g.fillStyle = i ? "#DDE1F6" : "#3CD070"; g.beginPath(); g.arc(18, y, 5, 0, 7); g.fill(); g.fillStyle = "#FFFFFF"; g.fillText(fit(g, x, w - 50, 15, 600), 32, y); });
    g.fillRect(16, 68, 2, 38);
    return;
  }
  if (name === "tSpeed" || name === "tForce") {
    // (the Taurus's dials: white faces, black ticks and figures. The speed 0 to 240 km/h, from the train's top speed
    // up marked red; the traction force -150 to 300 kN (braking under zero), from the train's mass (about 440 t) times
    // its acceleration and the running resistance)
    const speed = name === "tSpeed", lo = speed ? 0 : -150, hi = speed ? s.gaugeTop || 240 : 300, val = speed ? clamp(s.kmh || 0, 0, hi) : clamp(s.kn || 0, -150, 300);
    const cx = w / 2, cy = h / 2, r = w * 0.46, a = (v) => (135 + ((v - lo) / (hi - lo)) * 270) * (Math.PI / 180);
    g.fillStyle = "#151618"; g.fillRect(0, 0, w, h);
    g.fillStyle = night ? "#C9C6B8" : "#F2F0E8"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = "#1A1B1D"; g.fillStyle = "#1A1B1D"; g.textAlign = "center"; g.textBaseline = "middle";
    const minor = speed ? 10 : 25, major = speed ? 40 : 50;
    for (let v = lo; v <= hi; v += minor) {
      const c = Math.cos(a(v)), sn = Math.sin(a(v)), big = v % major === 0;
      g.lineWidth = big ? 3 : 1.5; g.beginPath(); g.moveTo(cx + c * r * 0.93, cy + sn * r * 0.93); g.lineTo(cx + c * r * (big ? 0.8 : 0.86), cy + sn * r * (big ? 0.8 : 0.86)); g.stroke();
      if (big && (speed ? hi > 200 || v % 40 === 0 : v % 100 === 0)) { g.font = `600 22px ${FONT}`; g.fillText(String(v), cx + c * r * 0.64, cy + sn * r * 0.64); }
    }
    if (speed && s.vmax) { g.strokeStyle = "#D2262B"; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, r * 0.9, a(s.vmax), a(hi)); g.stroke(); }
    g.font = `600 15px ${FONT}`; g.fillStyle = "#3A3C40"; g.fillText(speed ? "km/h" : "kN", cx, cy + r * 0.4);
    const va = a(val); g.strokeStyle = "#1A1B1D"; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(va) * r * 0.82, cy + Math.sin(va) * r * 0.82); g.stroke();
    g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill();
    return;
  }
  if (name === "tLzb") {
    // (the distance bar between the dials: its scale to 4,000 m, the distance to the next stop lit from the foot)
    g.fillStyle = "#1A1B1D"; g.fillRect(0, 0, w, h);
    const y = (d) => h - 10 - (Math.log10(1 + Math.max(0, d) / 50) / Math.log10(81)) * (h - 20);
    g.fillStyle = "#9DA3A9"; for (const d of [0, 250, 500, 750, 1000, 1500, 2000, 3000, 4000]) g.fillRect(4, y(d), d % 1000 ? 8 : 14, 2);
    if (s.toStop != null) { const d = Math.min(4000, s.toStop); g.fillStyle = "#E8D84A"; g.fillRect(26, y(d), w - 32, h - 10 - y(d)); }
    return;
  }
  if (name === "tDiag") {
    // (the large display: pale, the four traction motors' force as bars, the time, the train's number, the speed and
    // the force in the right column, a row of soft keys' fields at the foot)
    g.fillStyle = night ? "#8E9AA0" : "#CFD9DE"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#2F4F7A"; g.fillRect(0, 0, w, 26);
    g.fillStyle = "#FFFFFF"; g.font = `700 18px ${FONT}`; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText(fit(g, `${s.line || ""} ${s.dest || ""}`, w - 20, 18), 8, 14);
    const kn = s.kn || 0, bw = 46;
    for (let i = 0; i < 4; i++) {
      const x = 16 + i * 66, y0 = 40, y1 = 250;
      g.fillStyle = "#EEF2F4"; g.fillRect(x, y0, bw, y1 - y0);
      g.fillStyle = "#5C6B78"; for (let t = 0; t <= 10; t++) g.fillRect(x - 6, y0 + ((y1 - y0) * t) / 10, 5, 1.5);
      const f = clamp(Math.abs(kn) / 4 / 80, 0, 1); g.fillStyle = kn < 0 ? "#D9A21E" : "#3E8FD8"; g.fillRect(x + 8, y1 - (y1 - y0) * f, bw - 16, (y1 - y0) * f);
    }
    g.fillStyle = "#1C2A36"; g.textAlign = "right"; g.font = `700 34px ${FONT}`; g.fillText(hhmm(s.now), w - 12, 70);
    g.font = `600 20px ${FONT}`; g.fillText(String(s.run ?? ""), w - 12, 110); g.fillText(`${Math.round(s.kmh || 0)} km/h`, w - 12, 140); g.fillText(`${Math.round(kn)} kN`, w - 12, 170);
    g.fillStyle = "#2F4F7A"; for (let i = 0; i < 7; i++) g.fillRect(8 + i * 67, h - 44, 60, 36);
    return;
  }
  if (name === "rjPax") {
    // (the Railjet's display over the car's end door: blue, the train and its destination on top, the next stop and
    // the ones after it, the time)
    g.fillStyle = "#1C4FA8"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#0E2F6E"; g.fillRect(0, 0, w, 34);
    g.fillStyle = "#FFFFFF"; g.textBaseline = "middle"; g.textAlign = "left"; g.font = `700 22px ${FONT}`; g.fillText(fit(g, `${s.line || ""}  ${s.dest || ""}`, w - 90, 22), 10, 18);
    g.textAlign = "right"; g.fillText(hhmm(s.now), w - 10, 18);
    g.textAlign = "left"; g.font = `700 26px ${FONT}`; g.fillText(fit(g, s.next || "", w - 24, 26), 12, 56);
    g.font = `600 17px ${FONT}`; g.fillStyle = "#DDE6F6"; (s.ahead || []).slice(1, 3).forEach((x, i) => g.fillText(fit(g, x, w - 24, 17, 600), 12, 86 + i * 22));
    return;
  }
  if (name === "mirror") {
    // (the camera monitor: the side of the tram and the street behind, as a soft picture)
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, night ? "#141820" : "#8FA4B8"); gr.addColorStop(0.55, night ? "#1C1F24" : "#7D8186"); gr.addColorStop(1, night ? "#0D0F12" : "#55595E");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = night ? "#3A2224" : "#A33A33"; g.beginPath(); g.moveTo(0, h * 0.25); g.lineTo(w * 0.35, h * 0.5); g.lineTo(w * 0.35, h * 0.7); g.lineTo(0, h); g.fill();
  }
}

/* ---------- one cab: made for a family, drawn into the given WebGL2 context ---------- */
const CACHE_SETTLE = 180, CACHE_PIXELS = 2.1e6, ID4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function createCab(gl, { family, small = false } = {}) {
  const spec = FAMILIES[family];
  if (!spec) throw new Error("no cab for " + family);
  const t0 = performance.now();
  const A = atlas(spec.tiles || [], small ? 512 : 1024);
  const { mesh, screens, lights } = build(spec, { tiles: A.tiles });
  // the pages: one canvas each, packed into one texture; each screen a quad with its page's place
  const k = small ? 0.75 : 1, pages = {}, TW = 1024;
  let px = 0, py = 0, rowH = 0;
  for (const name of new Set(screens.map((s) => s.page))) {
    const [w0, h0, every] = PAGES[name], w = Math.round(w0 * k), h = Math.round(h0 * k);
    if (px + w > TW) { px = 0; py += rowH + 2; rowH = 0; }
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const g = cv.getContext("2d"); g.scale(k, k);
    pages[name] = { cv, g, x: px, y: py, w, h, w0, h0, every, at: -1e9, key: null };
    px += w + 2; rowH = Math.max(rowH, h);
  }
  const TH = Math.max(64, 2 ** Math.ceil(Math.log2(py + rowH + 2)));
  const dispFirst = mesh.ix.length;
  for (const d of screens) {
    const pg = pages[d.page], [u0, v0, u1, v1] = [pg.x / TW, 1 - (pg.y + pg.h) / TH, (pg.x + pg.w) / TW, 1 - pg.y / TH];
    const F = d.F, hw = d.w / 2, hh = d.h / 2;
    const P = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => [F.o[0] + F.u[0] * (d.x + a) + F.v[0] * (d.y + b) + F.w[0] * d.z, F.o[1] + F.u[1] * (d.x + a) + F.v[1] * (d.y + b) + F.w[1] * d.z, F.o[2] + F.u[2] * (d.x + a) + F.v[2] * (d.y + b) + F.w[2] * d.z]);
    mesh.face(P, [0, 0, 0], { n: F.w, m: 2, occ: 0.6, uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
  }
  const dispCount = mesh.ix.length - dispFirst, data = mesh.data();

  /* GL objects */
  const prog = program(gl, VS, FS), blit = program(gl, BLIT_VS, BLIT_FS);
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.v, gl.STATIC_DRAW);
  const attrib = (i, size, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, off * 4); };
  attrib(0, 3, 0); attrib(1, 3, 3); attrib(2, 4, 6); attrib(3, 2, 10); attrib(4, 1, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.ix, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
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
  const tAtlas = tex(A.canvas, 0, 0, true), tDisp = tex(null, TW, TH, false);
  const bvao = gl.createVertexArray(), bvbo = gl.createBuffer();
  gl.bindVertexArray(bvao); gl.bindBuffer(gl.ARRAY_BUFFER, bvbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.bindVertexArray(null);
  const stats = { buildMs: performance.now() - t0, tris: data.ix.length / 3, frames: 0, direct: 0, cached: 0, blits: 0, ms: 0, pagePaints: 0 };

  /* the values the screens show */
  const vals = { kmh: 0, line: "", dest: "", next: "", ahead: [], doors: 0, now: new Date(), night: 0, t: { dir: "Richtung", next: "Nächste Haltestelle", open: "Türen frei", closed: "Türen zu" } };
  const keyOf = (name, s) => {
    const m = Math.floor(s.now.getTime() / 60000);
    if (name === "speed") return [Math.round(s.kmh), s.line, m, s.doors > 0.05, s.night > 0.5].join();
    if (name === "doors") return [s.doors > 0.05, s.next, s.doorCount].join();
    if (name === "ibis") return [s.dest, s.line, m, ...(s.ahead || []).slice(0, 3), s.night > 0.5].join();
    if (name === "dial") return [Math.round((s.kmh || 0) * 2) / 2, s.night > 0.5].join();
    if (name === "ubDiag") return [Math.round(s.kmh), s.line, m, s.doors > 0.05, s.next].join();
    if (name === "ubAtc") return [s.line, s.dest, m, ...(s.ahead || []).slice(0, 3)].join();
    if (name === "busSpeed" || name === "busRev") return [Math.round((s.kmh || 0) * 2) / 2, s.night > 0.5].join();
    if (name === "busMid") return [s.line, s.next, m, s.doors > 0.05, !!s.req].join();
    if (name === "busPax") return [s.line, s.dest, m, !!s.req, ...(s.ahead || []).slice(0, 3)].join();
    // (the DMI: its clock shows seconds, so it is painted at most every 100 ms anyway; the distance to the tenth of
    // the bar's metre)
    if (name === "etcs") return [Math.round(s.kmh || 0), Math.round(s.vperm || 0), !!s.tsm, Math.round((s.toStop ?? -1) / 10), s.next, s.ahead?.[1], Math.floor(s.now.getTime() / 1000)].join();
    if (name === "cjTrain") return [Math.round(s.kmh), s.line, m, s.doors > 0.05, s.next, s.cars].join();
    if (name === "gsmr") return [s.line, s.run, m, s.night > 0.5].join();
    if (name === "cjInfo") return [s.line, s.dest, m, ...(s.ahead || []).slice(0, 3), s.night > 0.5].join();
    if (name === "cjGauge") return [(s.kmh || 0) < 1, s.night > 0.5].join();
    if (name === "cjPax") return [s.line, s.dest, m, ...(s.ahead || []).slice(0, 3)].join();
    if (name === "tSpeed") return [Math.round((s.kmh || 0) * 2) / 2, s.night > 0.5].join();
    if (name === "tForce") return [Math.round((s.kn || 0) / 2), s.night > 0.5].join();
    if (name === "tLzb") return [Math.round((s.toStop ?? -1) / 10)].join();
    if (name === "tDiag") return [s.line, s.dest, s.run, m, Math.round(s.kmh || 0), Math.round((s.kn || 0) / 2), s.night > 0.5].join();
    return String(s.night > 0.5);
  };
  function paint(now, force) {
    gl.bindTexture(gl.TEXTURE_2D, tDisp);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const [name, p] of Object.entries(pages)) {
      if (!force && now - p.at < p.every) continue;
      const key = keyOf(name, vals);
      if (!force && key === p.key) continue;
      p.key = key; p.at = now; stats.pagePaints++;
      paintPage(name, p.g, p.w0, p.h0, vals);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, p.x, TH - p.y - p.h, gl.RGBA, gl.UNSIGNED_BYTE, p.cv);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  // the projection and view: the map's field of view and middle, a near plane 2 cm out
  const pv = new Float32Array(16);
  function matrices(ax, eye, fovy, aspect) {
    const f = 1 / Math.tan(fovy / 2), n = 0.02, fa = 40;
    const P = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0];
    const { r, u, d } = ax;
    const V = [r[0], u[0], -d[0], 0, r[1], u[1], -d[1], 0, r[2], u[2], -d[2], 0, -dot(r, eye), -dot(u, eye), dot(d, eye), 1];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let q = 0; q < 4; q++) s += P[q * 4 + j] * V[i * 4 + q]; pv[i * 4 + j] = s; }
  }
  // the view's axes in the vehicle's frame from the look (yaw right, pitch up, degrees); the eye turned about the
  // neck 10 cm behind it, leaning a little toward a side window when looking out of it
  const axesOf = (yaw, pitch) => {
    const y = yaw * R, e = pitch * R, d = [Math.cos(e) * Math.cos(y), -Math.cos(e) * Math.sin(y), Math.sin(e)], r = [-Math.sin(y), -Math.cos(y), 0];
    return { r, u: cross(r, d), d };
  };
  const eyeOf = (ax) => { const d = ax.d, yaw = Math.atan2(-d[1], d[0]); return [0.1 * (d[0] - 1), 0.1 * d[1] - smooth(0.7, 1.5, Math.abs(yaw)) * 0.07 * Math.sign(yaw), 0.08 * d[2]]; };

  let L = lighting(30, norm([0.4, 0.3, 0.8])), lightV = 0, lastPaint = 0;
  const lightArr = new Float32Array(lights.slice(0, 6).flat());
  const cache = { fb: null, tex: null, depth: null, w: 0, h: 0, look: null };
  let noCache = false, last = null, movedAt = -1e9, sunWas = null;
  function cacheSize(w, h) {
    if (cache.w === w && cache.h === h && cache.fb) return;
    if (cache.fb) { gl.deleteFramebuffer(cache.fb); gl.deleteTexture(cache.tex); gl.deleteRenderbuffer(cache.depth); }
    cache.w = w; cache.h = h; cache.look = null;
    gl.activeTexture(gl.TEXTURE3);
    cache.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, cache.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    cache.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, cache.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    cache.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, cache.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cache.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, cache.depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("cab cache incomplete");
  }
  const uniforms = (eye) => {
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.u_pv, false, pv); gl.uniformMatrix4fv(prog.u.u_model, false, ID4); gl.uniform1f(prog.u.u_doors, 0);
    gl.uniform3fv(prog.u.u_eye, eye);
    gl.uniform3fv(prog.u.u_skyCol, L.skyCol); gl.uniform3fv(prog.u.u_skyDir, L.skyDir);
    gl.uniform3fv(prog.u.u_sunCol, L.sunCol); gl.uniform3fv(prog.u.u_sunDir, L.sunDir);
    gl.uniform3fv(prog.u.u_amb, L.amb); gl.uniform3fv(prog.u.u_flood, L.flood); gl.uniform3fv(prog.u.u_spill, L.spill);
    gl.uniform1f(prog.u.u_dispK, L.disp); gl.uniform1f(prog.u.u_expo, L.expo); gl.uniform1f(prog.u.u_refl, L.glassRefl); gl.uniform1f(prog.u.u_night, L.night);
    const nl = L.spill[2] > 0.06 ? Math.min(6, lights.length) : 0;
    gl.uniform1i(prog.u.u_nl, nl);
    if (nl) gl.uniform4fv(prog.u.u_lights, lightArr.subarray(0, nl * 4));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tAtlas); gl.uniform1i(prog.u.u_atlas, 0);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tDisp); gl.uniform1i(prog.u.u_disp, 2);
  };
  // (the whole cab with depth: opaque near to far, then the glass blended over)
  const drawAll = (hole) => {
    gl.depthRange(0, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.uniform1f(prog.u.u_hole, hole ? 1 : 0);
    gl.bindVertexArray(vao);
    gl.drawElements(gl.TRIANGLES, data.opaque, gl.UNSIGNED_INT, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES, data.glass, gl.UNSIGNED_INT, data.opaque * 4);
    gl.depthMask(true); gl.bindVertexArray(null);
  };
  return {
    family, spec, stats,
    // what the screens show: { kmh, line, dest, next, ahead: [names], doors (0 to 1), now (Date) }
    values(v) { Object.assign(vals, v); },
    get shown() { return vals; },
    get pages() { return pages; },
    // the sun: its height (degrees) and its bearing from the vehicle's nose (degrees, right positive)
    // (made anew, and so the cached cab, only when the sun has moved enough to be seen: a quarter of a degree up or
    // down, five round as the vehicle turns; the cockpit's lesson: light made anew every few seconds redrew the deck)
    sun(el, azRel) {
      if (sunWas && Math.abs(el - sunWas[0]) < 0.25 && Math.abs((((azRel - sunWas[1]) % 360) + 540) % 360 - 180) < 5) return;
      sunWas = [el, azRel];
      const a = azRel * R, c = Math.cos(el * R); L = lighting(el, norm([c * Math.cos(a), -c * Math.sin(a), Math.max(-0.2, Math.sin(el * R))])); vals.night = L.night; lightV++;
    },
    // draw: the look (yaw, pitch: degrees, in the vehicle's frame), the vertical field of view in radians, the aspect
    draw(yaw, pitch, fovy, aspect, now = performance.now(), eyeAt = null) {
      const t = performance.now();
      paint(now, !lastPaint); lastPaint = now;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      // (moving: the look or the zoom changed beyond a hair since the last frame (0.01 degree, a fifth of a pixel))
      const near = (a, b, e) => Math.abs(a - b) < e, base = `${aspect.toFixed(4)}|${lightV}|${W}x${H}|${eyeAt}`;
      if (!last || !near(yaw, last.yaw, 0.01) || !near(pitch, last.pitch, 0.01) || !near(fovy, last.fovy, 1e-4) || base !== last.base) movedAt = now;
      last = { yaw, pitch, fovy, base };
      // (the cached cab still fits this look within the hair: drawn from the cache's own angles, so the screens sit in
      // its holes)
      const fits = cache.look && cache.look.base === base && near(yaw, cache.look.yaw, 0.01) && near(pitch, cache.look.pitch, 0.01) && near(fovy, cache.look.fovy, 1e-4);
      const look = fits ? cache.look : { yaw, pitch, fovy, base };
      const ax = axesOf(look.yaw, look.pitch), eye = eyeAt || eyeOf(ax);
      matrices(ax, eye, look.fovy, aspect);
      uniforms(eye);
      gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true);
      // (straight, one pass, while the look or the zoom moves and where no cache can be made; into the cache once
      // they have rested CACHE_SETTLE ms: never a cache pass per frame of a drag)
      const settled = now - movedAt >= CACHE_SETTLE || globalThis.__cabSettleNow;
      if (noCache || globalThis.__cabNoCache || (!fits && !settled)) {
        gl.clear(gl.DEPTH_BUFFER_BIT); drawAll(false); gl.activeTexture(gl.TEXTURE0);
        stats.direct++; stats.ms += performance.now() - t; stats.frames++;
        return;
      }
      let was = null, vp = null;
      try {
        if (!fits) {
          // (the cab into the cache, its screens left as holes; at most about two million pixels, then scaled up)
          was = gl.getParameter(gl.FRAMEBUFFER_BINDING); vp = gl.getParameter(gl.VIEWPORT);
          const s = Math.min(1, Math.sqrt(CACHE_PIXELS / (W * H))), cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(H * s));
          cacheSize(cw, ch);
          gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, cache.fb); gl.viewport(0, 0, cw, ch);
          gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          drawAll(true);
          gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.viewport(vp[0], vp[1], vp[2], vp[3]); was = vp = null;
          cache.look = look; stats.cached++;
        }
        // (every frame: the screens, then the cached cab over them and the map, its holes showing the screens)
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
        gl.uniform1f(prog.u.u_hole, 0);
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, dispCount, gl.UNSIGNED_INT, 0);
        gl.useProgram(blit.p);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, cache.tex); gl.uniform1i(blit.u.u_tex, 3);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(bvao); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.depthMask(true); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
        stats.blits++;
      } catch (e) {
        console.warn("cab cache off:", e);
        stats.cacheError = String(e?.message || e); noCache = true;
        try { if (vp) { gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.viewport(vp[0], vp[1], vp[2], vp[3]); } } catch {}
        uniforms(eye); gl.clear(gl.DEPTH_BUFFER_BIT); drawAll(false);
      }
      stats.ms += performance.now() - t; stats.frames++;
    },
    dispose() {
      for (const b of [vbo, ibo, bvbo]) gl.deleteBuffer(b);
      gl.deleteVertexArray(vao); gl.deleteVertexArray(bvao);
      for (const tt of [tAtlas, tDisp]) gl.deleteTexture(tt);
      gl.deleteProgram(prog.p); gl.deleteProgram(blit.p);
      if (cache.fb) { gl.deleteFramebuffer(cache.fb); gl.deleteTexture(cache.tex); gl.deleteRenderbuffer(cache.depth); }
    },
  };
}

/* ---------- the passenger room: every module of the vehicle drawn in its own place and turn, as the vehicle bends
   (vehicles.cabAt gives each part's middle from the eye and its way), straight every frame (the bends move with every
   metre of a curve, so there is nothing to cache; about 4,500 triangles for a Flexity), the displays live, the doors
   sliding open at the stops ---------- */
export function createRoom(gl, { family, parts }) {
  const spec = FAMILIES[family];
  if (!spec?.inside) throw new Error("no room for " + family);
  const t0 = performance.now(), TW = 512, TH = 128;
  const page = { cv: document.createElement("canvas"), key: null, at: -1e9 };
  page.cv.width = TW; page.cv.height = TH; page.g = page.cv.getContext("2d");
  const { mesh, sections } = buildRoom(spec, parts, { uvOf: () => [0.002, 0.004, 0.998, 0.996] });
  const data = mesh.data(), opaque = data.opaque;
  // (the triangles come out last made first: a section's range from the end)
  const ranges = sections.map((s) => [opaque - s.first - s.count, s.count]);
  const prog = program(gl, VS, FS);
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.v, gl.STATIC_DRAW);
  const attrib = (i, size, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, off * 4); };
  attrib(0, 3, 0); attrib(1, 3, 3); attrib(2, 4, 6); attrib(3, 2, 10); attrib(4, 1, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.ix, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const tDisp = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tDisp);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TW, TH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const stats = { buildMs: performance.now() - t0, tris: data.ix.length / 3, frames: 0, ms: 0, pagePaints: 0 };
  const vals = { line: "", dest: "", next: "", now: new Date(), doors: 0, night: 0 };
  let L = lighting(30, norm([0.4, 0.3, 0.8])), sunWas = null;
  const pv = new Float32Array(16), model = new Float32Array(16);
  const axesOf = (yaw, pitch) => { const y = yaw * R, e = pitch * R, d = [Math.cos(e) * Math.cos(y), -Math.cos(e) * Math.sin(y), Math.sin(e)], r = [-Math.sin(y), -Math.cos(y), 0]; return { r, u: cross(r, d), d }; };
  return {
    family, spec, stats, get shown() { return vals; },
    values(v) { Object.assign(vals, v); },
    sun(el, azRel) {
      if (sunWas && Math.abs(el - sunWas[0]) < 0.25 && Math.abs((((azRel - sunWas[1]) % 360) + 540) % 360 - 180) < 5) return;
      sunWas = [el, azRel];
      const a = azRel * R, c = Math.cos(el * R); L = lighting(el, norm([c * Math.cos(a), -c * Math.sin(a), Math.max(-0.2, Math.sin(el * R))])); vals.night = L.night;
    },
    // draw: the camera's heading (degrees, its turn on the map), the look in its frame (yaw, pitch), the field of view
    // (radians) and aspect, the parts as vehicles.cabAt gives them, the eye's height over the track
    draw(heading, yaw, pitch, fovy, aspect, parts, eyeH, now = performance.now()) {
      const t = performance.now();
      if (now - page.at > 250) {
        const key = [vals.line, vals.dest, vals.next, Math.floor(vals.now.getTime() / 60000), !!vals.req, ...(vals.ahead || []).slice(0, 3)].join();
        if (key !== page.key) { page.key = key; page.at = now; stats.pagePaints++; paintPage(spec.inside.page || "pax", page.g, TW, TH, vals); gl.bindTexture(gl.TEXTURE_2D, tDisp); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page.cv); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }
      }
      const ax = axesOf(yaw, pitch), d = ax.d, eye = [0.1 * (d[0] - 1), 0.1 * d[1], 0.08 * d[2]];
      // (the projection, as the cab's: the map's field of view, a near plane 2 cm out)
      // (far enough for a whole U-Bahn train, 111 m)
      const f = 1 / Math.tan(fovy / 2), n = 0.02, fa = 130, P =[f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0];
      const { r, u } = ax, V = [r[0], u[0], -d[0], 0, r[1], u[1], -d[1], 0, r[2], u[2], -d[2], 0, -dot(r, eye), -dot(u, eye), dot(d, eye), 1];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let q = 0; q < 4; q++) s += P[q * 4 + j] * V[i * 4 + q]; pv[i * 4 + j] = s; }
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.u_pv, false, pv);
      gl.uniform3fv(prog.u.u_eye, eye);
      gl.uniform3fv(prog.u.u_skyCol, L.skyCol); gl.uniform3fv(prog.u.u_skyDir, L.skyDir);
      gl.uniform3fv(prog.u.u_sunCol, L.sunCol); gl.uniform3fv(prog.u.u_sunDir, L.sunDir);
      // (the room's own lights are on in service, day and night: a steady fill from the ceiling)
      gl.uniform3fv(prog.u.u_amb, L.amb.map((v) => v * 0.8 + 0.05)); gl.uniform3fv(prog.u.u_flood, [0.16, 0.16, 0.15]); gl.uniform3fv(prog.u.u_spill, [0, 0, 0]);
      gl.uniform1f(prog.u.u_dispK, L.disp); gl.uniform1f(prog.u.u_expo, L.expo); gl.uniform1f(prog.u.u_refl, 0); gl.uniform1f(prog.u.u_night, L.night);
      gl.uniform1i(prog.u.u_nl, 0); gl.uniform1f(prog.u.u_hole, 0); gl.uniform1f(prog.u.u_doors, clamp(vals.doors, 0, 1));
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tDisp); gl.uniform1i(prog.u.u_disp, 2);
      gl.uniform1i(prog.u.u_atlas, 2);
      gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true);
      gl.depthRange(0, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(vao);
      // (each module: its middle from the eye, east and north, into the camera's frame, turned by its way against
      // the camera's heading; its floor under the eye)
      // (a module wholly outside the view (its bounding sphere beyond a side of the frustum or behind the eye) is not
      // drawn: looking ahead in a six-car train, the cars behind cost nothing)
      const hc = heading * R, sh = Math.sin(hc), ch = Math.cos(hc), z = spec.inside.floor - eyeH;
      const tv = Math.tan(fovy / 2), th0 = tv * aspect, kv = Math.hypot(1, tv), kh = Math.hypot(1, th0);
      let drawn = 0;
      parts.forEach((p, i) => {
        if (!ranges[i]?.[1]) return;
        const tx = p.x * sh + p.y * ch, ty = -p.x * ch + p.y * sh, q = [tx - eye[0], ty - eye[1], z + 1.1 - eye[2]], rad = p.len / 2 + 1.8;
        const fw = dot(d, q), rt = dot(r, q), up = dot(u, q);
        if (fw < -rad || Math.abs(rt) - fw * th0 > rad * kh || Math.abs(up) - fw * tv > rad * kv) { stats.culled = (stats.culled || 0) + 1; return; }
        const th = -((p.bearing - heading) * R), c = Math.cos(th), s = Math.sin(th);
        model.set([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, tx, ty, z, 1]);
        gl.uniformMatrix4fv(prog.u.u_model, false, model);
        gl.drawElements(gl.TRIANGLES, ranges[i][1], gl.UNSIGNED_INT, ranges[i][0] * 4); drawn += ranges[i][1] / 3;
      });
      gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
      stats.drawn = drawn; stats.ms += performance.now() - t; stats.frames++;
    },
    dispose() { gl.deleteBuffer(vbo); gl.deleteBuffer(ibo); gl.deleteVertexArray(vao); gl.deleteTexture(tDisp); gl.deleteProgram(prog.p); },
  };
}

/* ---------- riding along (site/app.js): the cab hooked into the driver's view. attach() is called when the driver's
   view is taken; it returns null when the vehicle's type has no cab (the view stays as it was). Then, every frame of
   the ride: pose() gives the eye's place for the camera (vehicles.cabAt), frame() hands over what the screens show
   and turns the cab on or off (off in a tunnel, where the view is from above); the cab draws itself as the map's top
   layer. While it is on, the ridden vehicle is not drawn (the camera is inside it), the field of view is wider (a
   wheel or a pinch narrows it, as a zoom), and all is put back by detach() ---------- */
// the field of view in the cab: about 58 degrees high on a wide screen, wider on an upright one so the windscreen keeps
// some 75 degrees across, at most 84 (as the cockpit: wider costs the map more than it shows)
const cabFov = (k) => Math.min(84, Math.max(58, (2 * Math.atan(Math.tan(37.5 * R) / k)) / R));
export function attach({ map, ride, vehicles, tr = (s) => s, test = false }) {
  const r0 = ride(), V0 = vehicles();
  const probe = V0?.cabAt?.(r0.key, { part: 0, back: 1, h: 2 });
  // (a family only for Wien's own vehicles (local): not for another city's tram that runs as a ULF B)
  const famOf = (p) => { const f = familyOf(p?.type); return f && FAMILIES[f] && !(FAMILIES[f].local && p.local === false) ? f : null; };
  let fam = famOf(probe);
  if (!fam) return null;
  const small = Math.min(innerWidth, innerHeight) < 600;
  const st = { cab: null, dead: false, on: false, at: null, fov0: map.getVerticalFieldOfView(), zoom: 1, sunAt: 0, last: null, kmh: 0, acc: 0, still: 0, doors: 0, hiddenKey: null };
  const ctl = {
    mode: "cab",
    get family() { return fam; },
    // (the look's rest under the horizon: lower on an upright screen, where the ride's card covers the screen's foot)
    // (in the passenger room the look rests straight ahead along the aisle)
    get rest() { if (!st.on) return 0; if (ctl.mode === "inside") return 0; const cv = map.getCanvas(), sp = FAMILIES[fam]; return cv.clientWidth < cv.clientHeight * 0.8 ? sp.restUpright ?? -18 : sp.rest ?? -10; },
    get stats() { return st.cab?.stats || null; },
    // the eye's place for the camera: at the driver's eye in the cab (or a passenger's), on the vehicle's course
    pose(veh) {
      // (a cab that failed to draw: the driver's view as before, the camera ahead of the front)
      if (st.dead) return null;
      const r = ride(), spec = FAMILIES[fam];
      const p = r && veh?.cabAt?.(r.key, ctl.mode === "inside" && spec.inside ? spec.inside.eye : spec.eye);
      if (!p) return null;
      const f = famOf(p);
      // (the vehicle turned at its terminus into a trip of a type without a cab: the view as before)
      if (!f) return null;
      if (f !== fam) { fam = f; st.rebuild = true; }
      st.at = p;
      return p;
    },
    // every frame of the ride, after the pose: on in the driver's view above ground, the screens' values, the sun
    frame(at, now = performance.now()) {
      const r = ride(), on = !!(r && r.ego && at && at === st.at && !at.under && !st.dead);
      if (on !== st.on) turn(on);
      if (!on) return;
      // (the vehicle turned at its terminus into its next trip, another key: that one hidden instead)
      const key = r.key; if (key !== st.hiddenKey) { const veh = vehicles(); veh?.hide?.(key); st.hiddenKey = key; }
      // (the speed from the eye's own way, eased; standing still a moment at a stop the doors open, they close as it
      // pulls away)
      if (st.last) {
        const dt = (now - st.last.t) / 1000;
        if (dt > 0.02) {
          const kx = 111320 * Math.cos(at.lat * R), d = Math.hypot((at.lng - st.last.lng) * kx, (at.lat - st.last.lat) * 110540), k0 = st.kmh;
          st.kmh += (Math.min(260, (d / dt) * 3.6) - st.kmh) * Math.min(1, dt * 2.5);
          // (the acceleration, eased: for a locomotive's traction force)
          // (held at zero for 3 s after the cab comes on, while the eased speed climbs from nothing to the train's)
          st.acc = now - (st.onAt || 0) < 3000 ? 0 : st.acc + ((st.kmh - k0) / 3.6 / dt - st.acc) * Math.min(1, dt * 1.5);
          st.still = st.kmh < 0.8 ? st.still + dt : 0;
          const want = at.stop < 4 && st.still > 1.2 ? 1 : 0;
          st.doors += Math.max(-dt / 1.2, Math.min(dt / 1.6, want - st.doors));
          // (a stop asked for: nothing in the data says whether anyone pressed, and the timetable's buses call at every
          // stop, so it lights from 250 m before each stop the vehicle nears until its doors open there)
          if (st.doors > 0.5) st.req = false;
          else if (st.lastStop != null && at.stop < st.lastStop - 0.05 && at.stop < 250 && st.kmh > 2) st.req = true;
          st.lastStop = at.stop;
          st.last = { lng: at.lng, lat: at.lat, t: now };
        }
      } else st.last = { lng: at.lng, lat: at.lat, t: now };
      const v = r.v || {}, k = r.k ?? -1, stops = v.stops || [], sp = FAMILIES[fam];
      // (a train's DMI: the next stop as the target, where it stops (metres from where the cab will stand there:
      // vehicles.cabAt's ahead, the vehicle's middle to the stop's place); the permitted speed the type's top speed,
      // falling along a braking curve of 0.6 m/s² to the target, watched (yellow) once that curve is under the top
      // speed and 20 km/h more)
      const toStop = at.ahead != null && at.ahead > -5 ? Math.max(0, at.ahead) : null;
      let vperm = sp.vmax || 120, tsm = false;
      if (sp.vmax && toStop != null) { const curve = Math.sqrt(2 * 0.6 * toStop) * 3.6; tsm = curve < vperm + 20; vperm = Math.min(vperm, Math.round(curve / 5) * 5); }
      // (a locomotive's traction force: about 440 t (a Taurus and seven Railjet cars) times the acceleration, and the
      // running resistance while it moves; under zero braking)
      const kn = st.kmh > 0.5 ? 440 * st.acc + 2 + 0.0045 * st.kmh * st.kmh : 0;
      st.vals = { kmh: st.kmh, kn, vmax: sp.vmax, gaugeTop: sp.gauge, dialMax: (sp.vmax || 0) > 180 ? 250 : 180, toStop, vperm, vtarget: 0, tsm, cars: at.parts?.length || 3, line: v.line || "", dest: v.towards || "", next: stops[k + 1]?.name || "", ahead: stops.slice(k + 1, k + 4).map((s) => s.name), doors: st.doors, req: !!st.req, now: new Date(),
        doorCount: FAMILIES[fam].doorCount || 6, t: { dir: tr("Richtung"), next: tr("Nächste Haltestelle"), open: tr("Türen frei"), closed: tr("Türen zu") } };
      // (the sun where the vehicle is, every five seconds; the cab takes it only when it has moved enough to be seen)
      if (now - st.sunAt > 5000) { st.sunAt = now; const s = sunAt(at.lat, at.lng, new Date(Date.now() + (globalThis.__cabSun || 0))); st.sun = [s.el, s.az - (r.bear ?? at.bearing)]; }
      // (the field of view: wider in the cab, narrowed by the zoom)
      const cv = map.getCanvas(), fov = Math.max(14, cabFov(cv.clientWidth / Math.max(1, cv.clientHeight)) / st.zoom);
      if (Math.abs(map.getVerticalFieldOfView() - fov) > 0.05) map.setVerticalFieldOfView(fov);
    },
    // the driver's cab or the passenger room
    setMode(m) {
      if (m === ctl.mode || (m === "inside" && !FAMILIES[fam].inside)) return;
      ctl.mode = m;
      for (const b of chip.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.mode === m));
      paintChip();
      map.triggerRepaint();
    },
    detach() {
      turn(false);
      chip.remove(); removeEventListener("resize", paintChip);
      try { if (map.getLayer(LAYER)) map.removeLayer(LAYER); } catch {}
      map.off("styledata", top);
      box.removeEventListener("wheel", wheel, true);
      for (const [ev, f] of ptr) (ev === "pointerdown" ? box : window).removeEventListener(ev, f, true);
    },
  };
  // on: the ridden vehicle hidden, the wider view; off: all as it was
  function turn(on) {
    st.on = on;
    const veh = vehicles(), key = ride()?.key;
    if (on) { st.hiddenKey = key; veh?.hide?.(key); st.fov0 = map.getVerticalFieldOfView(); st.last = null; st.onAt = performance.now(); st.acc = 0; }
    else {
      if (st.hiddenKey != null) veh?.hide?.(null);
      st.hiddenKey = null;
      try { map.setVerticalFieldOfView(st.fov0); } catch {}
    }
    fold(on);
    chip.hidden = !on || !FAMILIES[fam].inside; paintChip();
    map.triggerRepaint();
  }
  // the switch between the driver's cab and the passenger room (designed in Bogen, "Fahrerstände und Innenräume"):
  // two pressed-or-not buttons under the ride's sign, in the app's own type and dark glass, shown while the cab is on.
  // Styled through the CSSOM (the pages' content security policy allows no style elements of their own); on a phone
  // at the left under the sign, else in the middle under it
  const chip = document.createElement("div");
  chip.className = "cab-switch"; chip.hidden = true; chip.setAttribute("role", "group");
  Object.assign(chip.style, { position: "absolute", zIndex: "6", display: "flex", background: "var(--hud-solid, rgb(9 15 26 / .94))", boxShadow: "0 6px 18px rgb(10 18 30 / .4)" });
  const paintChip = () => {
    const phone = innerWidth <= 700;
    Object.assign(chip.style, phone ? { top: "calc(env(safe-area-inset-top, 0px) + 196px)", left: "12px", transform: "none" } : { top: "calc(max(14px, env(safe-area-inset-top, 0px)) + 84px)", left: "50%", transform: "translateX(-50%)" });
    chip.style.display = chip.hidden ? "none" : "flex";
    for (const b of chip.children) Object.assign(b.style, { border: "0", margin: "0", padding: phone ? "10px 12px" : "11px 16px", color: "var(--fg, #E8ECF0)", font: `700 ${phone ? 14 : 15}px/1 var(--font-ui, "Barlow Condensed", sans-serif)`, letterSpacing: ".08em", textTransform: "uppercase", cursor: "pointer", background: b.getAttribute("aria-pressed") === "true" ? "rgb(255 255 255 / .16)" : "transparent" });
  };
  for (const [m, label] of [["cab", "Führerstand"], ["inside", "Fahrgastraum"]]) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.mode = m; b.textContent = tr(label); b.setAttribute("aria-pressed", String(m === ctl.mode));
    b.addEventListener("click", (e) => { e.stopPropagation(); ctl.setMode(m); });
    chip.append(b);
  }
  paintChip();
  addEventListener("resize", paintChip);
  (document.getElementById("app") || document.body).append(chip);
  // on a phone the ride's card folds to its head while the cab is on, as the cockpit's strip does (the desk is in the
  // screen's lower half), and unfolds after; the person's own choice for the card is kept as it was
  function fold(on) {
    const b = document.getElementById("cardFold"), card = document.getElementById("card");
    if (!b || !card) return;
    const keep = () => { const was = localStorage.getItem("tv-ride-fold"); b.click(); if (was == null) localStorage.removeItem("tv-ride-fold"); else localStorage.setItem("tv-ride-fold", was); };
    if (on && innerWidth < 700 && !card.classList.contains("ride-fold")) { keep(); st.folded = true; }
    else if (!on && st.folded) { if (card.classList.contains("ride-fold")) keep(); st.folded = false; }
  }
  // the layer: made in its first frame inside the map's drawing (the map puts its state back after a layer's frame)
  const LAYER = "cab3d";
  map.addLayer({ id: LAYER, type: "custom", renderingMode: "3d",
    render(gl) {
      if (!st.on || st.dead) return;
      try {
        if (st.rebuild) { st.cab?.dispose(); st.room?.dispose(); st.cab = st.room = null; }
        st.rebuild = false;
        const r = ride(), cv = map.getCanvas(), fovy = (map.getVerticalFieldOfView() * Math.PI) / 180, k = cv.clientWidth / Math.max(1, cv.clientHeight);
        // (the look the camera was given: its turn, and its tilt from the horizon with the rest)
        const yaw = r.lookB || 0, pitch = (r.lookP || 0) + ctl.rest - 6;
        if (ctl.mode === "inside" && st.at?.parts) {
          // (the room made for the vehicle's parts as they are; made anew if their count changes)
          if (st.room && st.room.n !== st.at.parts.length) { st.room.dispose(); st.room = null; }
          if (!st.room) { st.room = createRoom(gl, { family: fam, parts: st.at.parts }); st.room.n = st.at.parts.length; if (test) globalThis.__cabRoom = st.room; }
          if (st.sun) st.room.sun(...st.sun);
          if (st.vals) st.room.values(st.vals);
          st.room.draw(r.bear ?? st.at.bearing, yaw, pitch, fovy, k, st.at.parts, FAMILIES[fam].inside.eye.h);
          return;
        }
        if (!st.cab) { st.cab = createCab(gl, { family: fam, small }); if (test) globalThis.__cab = st.cab; }
        if (st.sun) { st.cab.sun(...st.sun); }
        if (st.vals) st.cab.values(st.vals);
        st.cab.draw(yaw, pitch, fovy, k);
      } catch (e) {
        console.warn("cab 3D", e);
        st.dead = true;
        setTimeout(() => turn(false));
      }
    },
    onRemove() { try { st.cab?.dispose(); st.room?.dispose(); } catch {} st.cab = st.room = null; } });
  // (the cab stays the top layer: other layers move themselves to the top on their own events)
  const top = () => { try { if (map.getLayer(LAYER) && map.getLayersOrder().at(-1) !== LAYER) map.moveLayer(LAYER); } catch {} };
  map.on("styledata", top);
  // the zoom: a wheel or a pinch narrows the field of view (1 to 3 times), the eye stays where it is; the drag to look
  // round is app.js's own
  const box = map.getCanvasContainer(), touches = new Map();
  let pinch = null;
  const wheel = (e) => { if (!st.on) return; e.preventDefault(); e.stopPropagation(); st.zoom = clamp(st.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), 1, 3); };
  const spread = () => { const [p, q] = [...touches.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
  const ptr = [
    ["pointerdown", (e) => { if (!st.on) return; touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.size === 2) pinch = { d: spread(), z: st.zoom }; }],
    ["pointermove", (e) => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pinch && touches.size === 2) st.zoom = clamp((pinch.z * spread()) / Math.max(10, pinch.d), 1, 3); }],
    ["pointerup", (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; }],
    ["pointercancel", (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; }],
  ];
  box.addEventListener("wheel", wheel, { capture: true, passive: false });
  for (const [ev, f] of ptr) (ev === "pointerdown" ? box : window).addEventListener(ev, f, true);
  return ctl;
}
