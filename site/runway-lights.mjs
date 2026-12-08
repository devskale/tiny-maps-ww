// The runways' lights, drawn onto the map's WebGL canvas beside the runways of site/runways.mjs (started by
// site/aircraft.mjs once it has the runways; docs/aircraft.md):
// - the PAPI (precision approach path indicator) of both landing directions of every runway: four light units in a
//   row at right angles to the runway on its left, the first 15 m from the edge, 9 m apart, 410 m past the threshold.
//   Each shows white above its angle and red below it, as seen from where the camera stands right now (in the cockpit
//   view the pilot's eye): the ICAO settings for a 3 degree path, 3.5, 3.17, 2.83 and 2.5 degrees from the runway
//   outward. On the path two white (outside) and two red (by the runway), above it all white, below it all red; the
//   change over 0.1 degree, pink in between. Each beam faces its own approach: from behind or far to the side only
//   the unit's box shows
// - at dusk and at night (the sun at the airport under 4 degrees and sinking: the cockpit's sun formula) the edge
//   lights every 60 m, white, and the lights across each end: green seen from before the threshold, red from the runway
// Small bright boxes with a soft glow that keeps a least size on screen (a few pixels), so a PAPI still shows from a
// few kilometres out on final. Only from zoom 12.5 or with the camera under 2.5 km, only for the airports within
// 25 km of the camera (or 8 km of the view's middle); positions and colours worked out here per frame, one instanced
// draw; on the globe (the world map below zoom 12) and while it flattens blended as MapLibre blends its tiles
const R = Math.PI / 180, EARTH = 40075016.686, RU = EARTH / (2 * Math.PI);
// the PAPI: its place past the threshold (the app's glide path crosses the threshold at 15 m and an airliner's
// cockpit eye is about 6 m over its wheels and 16 m ahead of them: that eye's 3 degree line meets the ground here),
// the units' settings from the runway outward, the half width of the change in degrees, the lens height
const PAPI_AT = 410, PAPI_SET = [3.5, 3 + 1 / 6, 3 - 1 / 6, 2.5], PAPI_EDGE = 0.05, LENS = 0.9;
const RED = [1, 0.16, 0.1], WHITE = [1, 0.96, 0.9], GREEN = [0.15, 1, 0.45], EDGE = [1, 0.93, 0.78];
// floats per light: x, y, lens height (Mercator units from the view's middle), Mercator units per metre; r, g, b, glow;
// box (m), least px; on the globe its place on the unit sphere from the view's middle
const NF = 13;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// (the globe as MapLibre draws it, as in site/aircraft.mjs: the unit sphere, up in earth radii)
const sphere = (lon, lat, up) => { const a = lon * R, b = lat * R, k = (1 + up) * Math.cos(b); return [Math.sin(a) * k, Math.sin(b) * (1 + up), Math.cos(a) * k]; };
const merc = (lon, lat) => [(180 + lon) / 360, (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360];

// the sun's height in degrees at a place and time (the same approximation as sunAt in site/cockpit3d.mjs, copied:
// that module brings the whole flight deck with it)
export function sunEl(lat, lon, date = new Date()) {
  const d = date.getTime() / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * R - ra, la = lat * R;
  return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) / R;
}

// how a PAPI unit looks from a camera `el` degrees above it: the share of white (0 red, 1 white)
export const papiWhite = (el, set) => smooth(set - PAPI_EDGE, set + PAPI_EDGE, el);

// per airport its lights in flat metres round its middle (east, north), from prepareRunways in site/aircraft.mjs
export function lightsOf(ap) {
  const papi = [], edges = [], ends = [];
  ap.dirs.forEach((d, i) => {
    // (none on a runway without lights or unpaved: the world's data says which, see site/aircraft.mjs)
    if (d.lit === false) return;
    const at = Math.min(PAPI_AT, d.L * 0.3), side = d.w / 2 + 15;
    // (each unit: where it stands, the approach's direction, its setting)
    for (let k = 0; k < 4; k++) {
      const off = side + 9 * k;
      papi.push({ e: d.ax + d.ux * at + d.vx * off, n: d.ay + d.uy * at + d.vy * off, ux: d.ux, uy: d.uy, set: PAPI_SET[k], dir: d, k });
    }
    // (across this end, every 3 m: outward is against the landing direction)
    const m = Math.max(2, Math.round(d.w / 3));
    for (let j = 0; j <= m; j++) {
      const o = -d.w / 2 + (d.w * j) / m;
      ends.push({ e: d.ax + d.vx * o, n: d.ay + d.vy * o, ox: -d.ux, oy: -d.uy });
    }
    // (the edges once per runway, 1.5 m outside the paving, every 60 m or a little less)
    if (i % 2) return;
    const c = Math.max(1, Math.round(d.L / 60));
    for (let j = 0; j <= c; j++) for (const s of [-1, 1]) {
      const a = (d.L * j) / c, o = s * (d.w / 2 + 1.5);
      edges.push({ e: d.ax + d.ux * a + d.vx * o, n: d.ay + d.uy * a + d.vy * o });
    }
  });
  return { papi, edges, ends };
}

export function startRunwayLights(map, apts, { paused = () => false, beforeId } = {}) {
  const TEST = new URLSearchParams(location.search).has("test");
  // (an airport's lights worked out the first time the camera comes near it: thousands of the world's airports, a few
  // of them ever seen close)
  const one = (ap) => {
    const [mx, my] = merc(ap.lon, ap.lat);
    return { ap, mx, my, k: 1 / (EARTH * Math.cos(ap.lat * R)), L: null, sun: 90, sunAt: -1e9 };
  };
  const all = apts.map(one);
  let gl = null, prog = null, vao = null, meshBuf = null, instBuf = null, inst = new Float32Array(NF * 256);
  const stats = { frames: 0, ms: 0, drawn: 0 };
  let papiNow = [];
  if (TEST) { window.__lightStats = stats; window.__papi = () => papiNow; }

  // the camera's place from the view's matrix (its middle moved into it, as the aircraft do): the point the matrix
  // sends to infinity in x, y and w, in Mercator units from the view's middle
  function cameraOf(M) {
    const I = invert(M);
    if (!I) return null;
    const w = I[11];
    if (Math.abs(w) < 1e-30) return null;
    return [I[8] / w, I[9] / w, I[10] / w];
  }

  const layer = {
    id: "runway-lights", type: "custom", renderingMode: "3d",
    onAdd(_, g) { if (gl) drop(false); gl = g; },
    onRemove() { drop(true); },
    render(g, o) {
      papiNow = [];
      if (paused() || (TEST && window.__lightsOff)) return;
      const pd = o?.defaultProjectionData, gt = pd && pd.projectionTransition > 0 ? Math.min(1, pd.projectionTransition) : 0;
      const t0 = TEST ? performance.now() : 0;
      const z = map.getZoom(), c = map.getCenter(), [ox, oy] = merc(c.lng, c.lat);
      // (flat: the view's matrix; on the globe the flat one MapLibre blends with, for the camera's place and the boxes'
      // shape (the earth's curve over a few kilometres is a few metres), and the globe's for where they are drawn)
      const M = fold((gt ? pd.fallbackMatrix : pd?.mainMatrix) || o?.modelViewProjectionMatrix || o, ox, oy), cam = cameraOf(M);
      const O = gt ? sphere(c.lng, c.lat, 0) : null, MG = gt ? fold(pd.mainMatrix, O[0], O[1], O[2]) : null;
      if (!cam) return;
      const kc = 1 / (EARTH * Math.cos(c.lat * R)), camH = cam[2] / kc;
      if (!(z >= 12.5 || camH < 2500)) return;
      const cx = ox + cam[0], cy = oy + cam[1], now = Date.now();
      let n = 0;
      const put = (A, e, nn, h, col, glow, box, px) => {
        if (n * NF + NF > inst.length) { const b = new Float32Array(inst.length * 2); b.set(inst); inst = b; }
        const i = n++ * NF, k = A.k;
        inst[i] = A.mx - ox + e * k; inst[i + 1] = A.my - oy - nn * k; inst[i + 2] = h * k; inst[i + 3] = k;
        inst[i + 4] = col[0]; inst[i + 5] = col[1]; inst[i + 6] = col[2]; inst[i + 7] = glow; inst[i + 8] = box; inst[i + 9] = px;
        if (gt) { const P = sphere(A.ap.lon + e / A.ap.kx, A.ap.lat + nn / A.ap.ky, h / RU); inst[i + 10] = P[0] - O[0]; inst[i + 11] = P[1] - O[1]; inst[i + 12] = P[2] - O[2]; }
      };
      for (const A of all) {
        const k = A.k, de = (cx - A.mx) / k, dn = -(cy - A.my) / k, dist = Math.hypot(de, dn);
        const dm = Math.hypot((ox - A.mx) / k, (oy - A.my) / k);
        if (dist > 25000 && !(z >= 12.5 && dm < 8000)) continue;
        A.L ||= lightsOf(A.ap);
        // (the camera's place in the airport's flat metres, and its height over the ground: no terrain, the field at 0)
        const ce = de, cn = dn, ch = cam[2] / k;
        if (now - A.sunAt > 60000) { A.sun = sunEl(A.ap.lat, A.ap.lon); A.sunAt = now; }
        const sun = TEST && window.__lightsSun != null ? window.__lightsSun : A.sun, night = smooth(4, -4, sun);
        for (const u of A.L.papi) {
          const ve = ce - u.e, vn = cn - u.n, hd = Math.hypot(ve, vn), el = Math.atan2(ch - LENS, hd) / R;
          // (in front of the unit: towards the approach; the beam about 10 degrees each side, gone by 30, and
          // from up to about 10 degrees high, fading out by 25)
          const ahead = -(ve * u.ux + vn * u.uy), az = Math.atan2(Math.abs(ve * u.uy - vn * u.ux), Math.max(ahead, 1e-6)) / R;
          const beam = ahead <= 0 ? 0 : smooth(30, 10, az) * smooth(25, 10, el) * smooth(-1, 0.5, el);
          const wh = papiWhite(el, u.set), col = [RED[0] + (WHITE[0] - RED[0]) * wh, RED[1] + (WHITE[1] - RED[1]) * wh, RED[2] + (WHITE[2] - RED[2]) * wh];
          // (seen from outside the beam: the lit lens still faintly, in front only)
          const glow = Math.max(beam * (1 + 0.6 * night), ahead > 0 ? 0.3 : 0);
          put(A, u.e, u.n, LENS, col, glow, 1, 2.2);
          if (TEST && hd < 30000) papiNow.push({ icao: A.ap.icao, ref: u.dir.ref, hd: Math.round(u.dir.hd), k: u.k, el, white: wh, beam, dist: hd, camH: ch });
        }
        if (night > 0.01) {
          for (const u of A.L.edges) put(A, u.e, u.n, 0.4, EDGE, 0.75 * night, 0.35, 1.3);
          for (const u of A.L.ends) {
            // (from before the threshold green, from the runway red, changing over a few metres)
            const out = (ce - u.e) * u.ox + (cn - u.n) * u.oy, f = smooth(-3, 3, out);
            put(A, u.e, u.n, 0.3, [RED[0] + (GREEN[0] - RED[0]) * f, RED[1] + (GREEN[1] - RED[1]) * f, RED[2] + (GREEN[2] - RED[2]) * f], 0.85 * night, 0.35, 1.4);
          }
        }
      }
      stats.drawn = n;
      if (n) draw(M, MG, gt, n);
      if (TEST) { stats.frames++; stats.ms += performance.now() - t0; }
    },
  };

  function draw(M, MG, gt, n) {
    if (!prog) setup();
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.u_m, false, new Float32Array(M));
    gl.uniform1f(prog.u.u_t, gt);
    if (gt) gl.uniformMatrix4fv(prog.u.u_g, false, new Float32Array(MG));
    const cv = map.getCanvas();
    gl.uniform2f(prog.u.u_px, 2 / (cv.clientWidth || 1), 2 / (cv.clientHeight || 1));
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, n * NF), gl.DYNAMIC_DRAW);
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
    // (tested against the map's depth, the houses in front hide them; none written: tiny, and the glow is see-through)
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, MESH_N, n);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
  function setup() {
    prog = program(gl, VS, FS);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    meshBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.bufferData(gl.ARRAY_BUFFER, MESH, gl.STATIC_DRAW);
    const a = (name, size, stride, off, div) => {
      const loc = prog.a[name];
      if (loc == null || loc < 0) return;
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div);
    };
    a("a_c", 4, 4, 0, 0);
    instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    a("i_p", 4, NF, 0, 1); a("i_c", 4, NF, 4, 1); a("i_s", 2, NF, 8, 1); a("i_g", 3, NF, 10, 1);
    gl.bindVertexArray(null);
  }
  // (deleted when the layer leaves the map, or only forgotten when the context was lost: made anew on first use)
  function drop(del) {
    if (del && gl) {
      if (prog) gl.deleteProgram(prog.p);
      for (const b of [meshBuf, instBuf]) if (b) gl.deleteBuffer(b);
      if (vao) gl.deleteVertexArray(vao);
    }
    prog = vao = meshBuf = instBuf = null;
  }

  map.addLayer(layer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.triggerRepaint();
  // (more airports: the world's, as their squares come)
  return { layer, add(list) { for (const ap of list) all.push(one(ap)); map.triggerRepaint(); } };
}

// the view's matrix with the middle of the view (Mercator ox, oy; on the globe its place on the sphere) moved into it,
// in doubles
function fold(M, ox, oy, oz = 0) {
  const out = Array.from(M);
  for (let i = 0; i < 4; i++) out[12 + i] = M[i] * ox + M[4 + i] * oy + M[8 + i] * oz + M[12 + i];
  return out;
}
// a 4x4 matrix's inverse (column-major), in doubles
function invert(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  det = 1 / det;
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * det, (a02 * b10 - a01 * b11 - a03 * b09) * det, (a31 * b05 - a32 * b04 + a33 * b03) * det, (a22 * b04 - a21 * b05 - a23 * b03) * det,
    (a12 * b08 - a10 * b11 - a13 * b07) * det, (a00 * b11 - a02 * b08 + a03 * b07) * det, (a32 * b02 - a30 * b05 - a33 * b01) * det, (a20 * b05 - a22 * b02 + a23 * b01) * det,
    (a10 * b10 - a11 * b08 + a13 * b06) * det, (a01 * b08 - a00 * b10 - a03 * b06) * det, (a30 * b04 - a31 * b02 + a33 * b00) * det, (a21 * b02 - a20 * b04 - a23 * b00) * det,
    (a11 * b07 - a10 * b09 - a12 * b06) * det, (a00 * b09 - a01 * b07 + a02 * b06) * det, (a31 * b01 - a30 * b03 - a32 * b00) * det, (a20 * b03 - a21 * b01 + a22 * b00) * det,
  ];
}

// one light's mesh: a box (a_c.w 0: x, y -0.5..0.5, z 0..1, standing on the ground up to the lens) and a square
// facing the screen for its glow (a_c.w 1: x, y -1..1)
const MESH = (() => {
  const v = [], q = (a, b, c, d) => v.push(...a, 0, ...b, 0, ...c, 0, ...a, 0, ...c, 0, ...d, 0);
  const P = (x, y, z) => [x - 0.5, y - 0.5, z];
  q(P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1));
  q(P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)); q(P(1, 1, 0), P(0, 1, 0), P(0, 1, 1), P(1, 1, 1));
  q(P(0, 1, 0), P(0, 0, 0), P(0, 0, 1), P(0, 1, 1)); q(P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1));
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) v.push(x, y, 0, 1);
  return new Float32Array(v);
})();
const MESH_N = MESH.length / 4;

// a box: its corners about the lens's place on the ground (i_p: Mercator from the view's middle, its height and
// Mercator units per metre), i_s.x metres wide; lit by its own colour, the top brightest. The glow: the lens's place on
// the screen, a square of three times the core's radius round it, the core i_s.x * 0.6 metres or i_s.y CSS pixels,
// whichever is bigger (u_px: clip units per CSS pixel). On the globe (u_t over 0) the lens's place is the flat one
// blended with the globe's (i_g, by u_g) as MapLibre blends its tiles, the box's shape and the glow's size the flat ones
const VS = `#version 300 es
uniform mat4 u_m; uniform mat4 u_g; uniform float u_t; uniform vec2 u_px;
in vec4 a_c; in vec4 i_p; in vec4 i_c; in vec2 i_s; in vec3 i_g;
out vec3 v_c; out vec2 v_uv; out float v_g;
void main() {
  float k = i_p.w;
  v_c = i_c.rgb; v_g = i_c.a; v_uv = vec2(0.0);
  vec4 f = u_m * vec4(i_p.xyz, 1.0), c = u_t > 0.0 ? mix(f, u_g * vec4(i_g, 1.0), u_t) : f;
  if (a_c.w < 0.5) {
    // (the box shows from every side, lit or not)
    gl_Position = c + u_m * vec4(i_p.x + a_c.x * i_s.x * k, i_p.y - a_c.y * i_s.x * k, a_c.z * i_p.z, 1.0) - f;
    v_c = i_c.rgb * (0.45 + 0.55 * min(i_c.a * 2.0, 1.0)) * (a_c.z > 0.99 ? 1.0 : 0.75);
    v_g = -1.0;
    return;
  }
  if (i_c.a <= 0.0 || c.w <= 0.0 || f.w <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float rw = i_s.x * 0.6 * k;
  vec4 a = u_m * vec4(i_p.x + rw, i_p.y, i_p.z, 1.0), b = u_m * vec4(i_p.x, i_p.y, i_p.z + rw, 1.0);
  vec2 s = c.xy / c.w, sf = f.xy / f.w;
  float pa = a.w > 0.0 ? length((a.xy / a.w - sf) / u_px) : 0.0, pb = b.w > 0.0 ? length((b.xy / b.w - sf) / u_px) : 0.0;
  float r = max(i_s.y, max(pa, pb)) * 3.0;
  v_uv = a_c.xy * 3.0;
  gl_Position = vec4((s + a_c.xy * r * u_px) * c.w, c.z, c.w);
}`;
// (premultiplied: the core nearly opaque, white-hot in its middle, the halo added onto what lies behind)
const FS = `#version 300 es
precision mediump float;
in vec3 v_c; in vec2 v_uv; in float v_g; out vec4 o;
void main() {
  if (v_g < 0.0) { o = vec4(v_c, 1.0); return; }
  float d = length(v_uv);
  if (d > 3.0) discard;
  float core = 1.0 - smoothstep(0.7, 1.15, d), hot = 1.0 - smoothstep(0.0, 0.6, d), halo = exp(-d * d * 0.7) * 0.5;
  float g = min(v_g, 1.6);
  vec3 col = mix(v_c, vec3(1.0), hot * 0.3) * core + v_c * halo;
  o = vec4(col * min(g, 1.0) * (0.6 + 0.4 * g), core * min(g, 1.0) * 0.9);
}`;

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn(gl.getProgramInfoLog(p));
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
