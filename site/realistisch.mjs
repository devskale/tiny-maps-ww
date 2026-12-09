/* ---------- Realistisch: the map as it looks out of a window ----------
   A third look beside the game map and Miniatur (docs/realistisch.md, the Bogen page "Realistisch" of the file tiny
   vienna). Made for the views near the ground and in the air (the driver's cab, riding along, the chase camera, the
   3D cockpit) and still a map from above:
   - the ground is the aerial photo as it is: basemap.at's orthophoto (all Austria, CC BY 4.0), close up in Wien the
     City of Vienna's, on the world map NASA's Blue Marble and EOX's Sentinel-2 cloudless of 2016. The same tiles and
     the same hosts as Miniatur (their addresses come from site/miniatur.mjs, handed in as src), not painted over:
     no pass over the whole picture, so it costs less per frame than Miniatur does;
   - the land has its height while flying along (MapLibre's terrain from the open Terrain Tiles on AWS, see DEM), and
     only then are its tiles fetched. In the streets and from above the map stays flat: the vehicles, the rails and
     the cabs stand at height 0 there (their heights on the land are a later phase);
   - the sky, the haze and the light on the houses follow the sun at the place and the hour (sunAt), the photo
     darkens toward the night;
   - the houses stand in plaster tones with roofs in tile and slate (a lid per house, as Miniatur's);
   - trees stand in the woods and parks near the camera (one instanced call, see TREES).
   How much of it runs follows the power setting (tier): "60" and "30" all of it (fewer trees on "30"), "eco" (or
   data saving, or the cool mode) the photo at half its resolution, no trees, no roof lids, coarser heights. */

// the heights: Terrain Tiles (Mapzen's, kept as open data on AWS; Terrarium PNGs, 256 px, to zoom 15; in Austria from
// the country's 10 m model). No key, CORS for everyone. Their sources ask to be named, see CREDIT and docs/realistisch.md
export const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const DEM_MAX = 12, DEM_MAX_ECO = 10;   // about 30 m a pixel in Austria; coarser to save power
const AT = [9.4, 46.3, 17.3, 49.1], WB = [16.17, 48.1, 16.58, 48.33];
const NEAR = 15, WIEN_FROM = 18.6, S2_MAX = 13;
const R = Math.PI / 180, EARTH = 40075016.686;

/* where the sun stands: its height over the horizon and its bearing from north, degrees (the low-precision formulas
   of the Astronomical Almanac, good to a tenth of a degree) */
export function sunAt(lat, lon, date = new Date()) {
  const d = date.getTime() / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * R, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ha = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + lon) * R - ra, la = lat * R;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(ha));
  return { el: el / R, az: ((az / R) + 360) % 360 };
}

/* the night side of the earth, for the view far out (several time zones at once): where the sun stands lower than h
   degrees, a cap round the point opposite the sun, ring of [lon, lat]; a cap over a pole is closed along it (the
   longitudes unwrapped, MapLibre draws past 180 in the next copy of the world) */
export function nightCap(h, date = new Date()) {
  const d = date.getTime() / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * R, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  // (the sun stands overhead where the hour angle is 0)
  const subLon = ((ra / R - ((18.697374558 + 24.06570982441908 * d) % 24) * 15) % 360 + 540) % 360 - 180;
  const cLat = -dec, cLon = subLon + 180, rho = (90 + h) * R, out = [];
  let prev = null;
  for (let i = 0; i <= 180; i++) {
    const b = (i / 180) * 2 * Math.PI;
    const lat = Math.asin(Math.sin(cLat) * Math.cos(rho) + Math.cos(cLat) * Math.sin(rho) * Math.cos(b));
    let lon = cLon + Math.atan2(Math.sin(b) * Math.sin(rho) * Math.cos(cLat), Math.cos(rho) - Math.sin(cLat) * Math.sin(lat)) / R;
    if (prev != null) while (lon - prev > 180) lon -= 360; while (prev != null && prev - lon > 180) lon += 360;
    prev = lon; out.push([lon, lat / R]);
  }
  // (the ring went once round in longitude: the cap holds a pole, the one on the side of its middle)
  if (Math.abs(out[out.length - 1][0] - out[0][0]) > 180) {
    const pole = cLat > 0 ? 90 : -90, a = out[0][0], z = out[out.length - 1][0];
    out.push([z, pole], [a, pole], out[0]);
  }
  return out;
}
const NIGHT_BANDS = [[0, 0.18], [-6, 0.22], [-12, 0.2], [-18, 0.18]];
const nightData = (date) => ({ type: "FeatureCollection", features: NIGHT_BANDS.map(([h]) => ({ type: "Feature", properties: { h }, geometry: { type: "Polygon", coordinates: [nightCap(h, date)] } })) });

// the hours of the day by the sun's height: sky above, horizon, haze, photo brightness & saturation, directional light
// strength, sun colour, and water colour (reflecting sky & sun angle)
const HOURS = [
  [-18, "#070B1A", "#111A34", "#0E152B", 0.24, -0.45, 0.18, "#8CA6DE", "#142238"],
  [-6, "#1B284E", "#5F4B6C", "#3E3854", 0.42, -0.28, 0.28, "#B4BFE6", "#22344D"],
  [-1, "#3A5EA4", "#F09B68", "#C49184", 0.68, -0.06, 0.44, "#FFC896", "#46586A"],
  [6, "#5892DC", "#F5CFA4", "#E0CAB5", 0.90, 0.02, 0.56, "#FFE6C4", "#3E6B7E"],
  [20, "#639DE0", "#D1E0EE", "#D3DFEC", 1.0, 0.03, 0.66, "#FFFDF6", "#315D72"],
];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export function hourOf(el) {
  let i = 0;
  while (i < HOURS.length - 2 && el > HOURS[i + 1][0]) i++;
  const a = HOURS[i], b = HOURS[i + 1], t = Math.max(0, Math.min(1, (el - a[0]) / (b[0] - a[0])));
  const mixc = (k) => { const x = rgb(a[k]), y = rgb(b[k]); return x.map((v, j) => v + (y[j] - v) * t); };
  const num = (k) => a[k] + (b[k] - a[k]) * t;
  return { sky: mixc(1), horizon: mixc(2), fog: mixc(3), bright: num(4), sat: num(5), light: num(6), lightColor: mixc(7), water: mixc(8) };
}

/* ---------- the trees: one multi-cluster organic tree (trunk + 3 overlapping canopy lobes) drawn for every tree in
   one instanced call. Hemispheric sky/ground ambient + directional sun + sunlit crown rim translucency ---------- */
const TREE_VS = `#version 300 es
uniform mat4 u_m; uniform float u_mpm; uniform vec2 u_eye; uniform float u_r; uniform vec3 u_sun; uniform vec3 u_light; uniform vec3 u_amb; uniform vec3 u_fog;
in vec4 a_p; in vec3 a_n; in vec4 i_a; in vec2 i_b; out vec3 v_c;
void main() {
  float c = cos(i_b.x), s = sin(i_b.x);
  vec3 p = vec3(c * a_p.x - s * a_p.y, s * a_p.x + c * a_p.y, a_p.z), n = normalize(vec3(c * a_n.x - s * a_n.y, s * a_n.x + c * a_n.y, a_n.z));
  float d = length(i_a.xy - u_eye), k = 1.0 - smoothstep(u_r * 0.80, u_r, d);
  vec3 w = vec3(p.xy * i_a.w, p.z * i_a.z) * k;
  gl_Position = u_m * vec4((i_a.x + w.x) * u_mpm, -(i_a.y + w.y) * u_mpm, w.z * u_mpm, 1.0);
  // three natural Central-European foliage tones (deep linden, warm oak, bright chestnut)
  vec3 leafA = vec3(0.16, 0.28, 0.14), leafB = vec3(0.28, 0.40, 0.18), leafC = vec3(0.36, 0.46, 0.22);
  vec3 leaf = i_b.y < 0.5 ? mix(leafA, leafB, i_b.y * 2.0) : mix(leafB, leafC, (i_b.y - 0.5) * 2.0);
  // crown AO: darker interior/underside, sunlit upper foliage
  float ao = 0.58 + 0.42 * smoothstep(0.26, 0.98, a_p.z);
  vec3 base = mix(vec3(0.27, 0.21, 0.16), leaf * ao, a_p.w);
  float hemi = n.z * 0.5 + 0.5;
  vec3 amb = mix(u_amb * vec3(0.58, 0.62, 0.55), u_amb * vec3(0.95, 1.02, 1.15), hemi);
  float dif = max(dot(n, u_sun), 0.0);
  // warm translucent wrap-lighting on foliage edges facing the sun
  float wrap = max(0.0, (dot(n, u_sun) + 0.35) / 1.35) * a_p.w * 0.28;
  v_c = mix(base * (amb + u_light * (dif * 0.95 + wrap)), u_fog, 0.42 * smoothstep(u_r * 0.38, u_r, d));
}`;
const TREE_FS = `#version 300 es
precision mediump float; in vec3 v_c; out vec4 o; void main() { o = vec4(v_c, 1.0); }`;
// the one tree: x, y in crown radii, z in tree heights, w: 0 trunk, 1 crown; then its normal
function treeMesh() {
  const v = [], ix = [], put = (x, y, z, w, nx, ny, nz) => v.push(x, y, z, w, nx, ny, nz) / 7 - 1;
  const T = 6, tr = 0.075, th = 0.42;
  for (let i = 0; i < T; i++) { const a = (i / T) * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a); put(x * tr, y * tr, 0, 0, x, y, 0); put(x * tr * 0.65, y * tr * 0.65, th, 0, x, y, 0); }
  for (let i = 0; i < T; i++) { const a = i * 2, b = ((i + 1) % T) * 2; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  // 3 overlapping organic foliage lobes (lower wide cluster, upper crown, side bough)
  const S = 6, rings = [-0.55, 0.08, 0.66], rad = (t) => Math.sqrt(1 - t * t);
  const wob = (i, j, s) => 0.85 + 0.30 * (((i * 7 + j * 13 + s * 31) * 2654435761 >>> 0) % 1000) / 1000;
  const lobes = [[0, 0, 0.60, 0.92, 0.28, 1], [0.22, -0.14, 0.74, 0.66, 0.24, 2], [-0.20, 0.18, 0.70, 0.62, 0.22, 3]];
  for (const [ox, oy, cz, rx, rz, seed] of lobes) {
    const top = put(ox, oy, cz + rz, 1, 0, 0, 1), bot = put(ox, oy, cz - rz * 0.78, 1, 0, 0, -1), first = v.length / 7;
    rings.forEach((t, j) => {
      for (let i = 0; i < S; i++) {
        const a = ((i + j * 0.5) / S) * 2 * Math.PI, r = rad(t) * wob(i, j, seed), x = Math.cos(a) * r, y = Math.sin(a) * r;
        put(ox + x * rx, oy + y * rx, cz + t * rz, 1, x, y, t * 1.35);
      }
    });
    for (let i = 0; i < S; i++) {
      const n = (i + 1) % S, r0 = first, r1 = first + S, r2 = first + 2 * S;
      ix.push(bot, r0 + n, r0 + i, r0 + i, r0 + n, r1 + i, r0 + n, r1 + n, r1 + i, r1 + i, r1 + n, r2 + i, r1 + n, r2 + n, r2 + i, r2 + i, r2 + n, top);
    }
  }
  return { v: new Float32Array(v), ix: new Uint16Array(ix) };
}

/* ---------- real-time directional sun shadows on streets & plazas: 1 batched WebGL2 draw call projecting nearby
   building silhouettes along the sun vector onto flat ground, using Early-Z (depthFunc LESS at z=0.008 m) so
   overlapping shadows never double-darken and MapLibre's stencil masks are untouched ---------- */
const SHAD_VS = `#version 300 es
uniform mat4 u_m; uniform float u_mpm; uniform vec2 u_eye; uniform float u_r; uniform float u_z;
in vec2 a_p; out float v_fade;
void main() {
  float d = length(a_p - u_eye);
  v_fade = 1.0 - smoothstep(u_r * 0.62, u_r, d);
  gl_Position = u_m * vec4(a_p.x * u_mpm, -a_p.y * u_mpm, u_z * u_mpm, 1.0);
}`;
const SHAD_FS = `#version 300 es
precision mediump float; uniform vec4 u_col; in float v_fade; out vec4 o;
void main() { o = vec4(u_col.rgb, u_col.a * v_fade); }`;
const SHAD_R = { 60: 340, 30: 230 };
function makeShadows(map, { tier, state }) {
  let gl, prog, vao, vbo, count = 0, anchor = null, builtAt = [1e9, 1e9], builtSun = -999, builtR = 0, lastTry = 0;
  const m64 = new Float64Array(16), m32 = new Float32Array(16);
  const wanted = () => { const r = SHAD_R[tier()]; return r && state.on && !state.fly && !state.cool() && state.sun.el > 5 && map.getZoom() >= 14.5 && map.getPitch() >= 12 ? r : 0; };
  function rebuild() {
    const radius = wanted();
    if (!radius || !gl) { count = 0; return; }
    const c = map.getCenter(), cl = Math.cos(c.lat * R), kx = 111320 * cl, ky = 110540;
    const sunKey = Math.round(state.sun.az) * 100 + Math.round(state.sun.el);
    if (anchor && builtR === radius && builtSun === sunKey && !state.freshShad && Math.hypot((c.lng - builtAt[0]) * kx, (c.lat - builtAt[1]) * ky) < radius * 0.25) return;
    builtAt = [c.lng, c.lat]; builtSun = sunKey; builtR = radius; state.freshShad = false;
    const el = Math.max(14, state.sun.el) * R, az = state.sun.az * R;
    const scale = 1 / Math.tan(el), sxU = -Math.sin(az) * scale, syU = -Math.cos(az) * scale;
    let fs = [];
    try { fs = map.querySourceFeatures("omt", { sourceLayer: "building" }); } catch {}
    const verts = [];
    const seen = new Set();
    for (const f of fs) {
      if (f.id != null) { if (seen.has(f.id)) continue; seen.add(f.id); }
      const h = Math.max(3, Math.min(80, Number(f.properties?.render_height ?? 12)));
      const len = Math.min(42, h * scale), k = len / (h * scale || 1);
      const dx = sxU * h * k, dy = syU * h * k;
      const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
      for (const poly of polys) {
        const ring = poly[0];
        if (!ring || ring.length < 4) continue;
        const p0x = (ring[0][0] - c.lng) * kx, p0y = (ring[0][1] - c.lat) * ky;
        if (Math.abs(p0x) > radius + 50 || Math.abs(p0y) > radius + 50) continue;
        for (let i = 1; i < ring.length; i++) {
          const ax = (ring[i - 1][0] - c.lng) * kx, ay = (ring[i - 1][1] - c.lat) * ky;
          const bx = (ring[i][0] - c.lng) * kx, by = (ring[i][1] - c.lat) * ky;
          verts.push(ax, ay, bx, by, bx + dx, by + dy, ax, ay, bx + dx, by + dy, ax + dx, ay + dy);
        }
      }
      if (verts.length > 260000) break;
    }
    count = verts.length / 2;
    anchor = { x: (c.lng + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + (c.lat * R) / 2)) / Math.PI) / 2, lng: c.lng, lat: c.lat, mpm: 1 / (EARTH * cl), kx, ky, radius };
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
  const layer = { id: "real-shadows", type: "custom", renderingMode: "3d",
    onAdd(_, g) {
      gl = g; count = 0; anchor = null; builtR = 0;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("realistisch shadow", gl.getShaderInfoLog(s)); return s; };
      const p = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, SHAD_VS), fs = sh(gl.FRAGMENT_SHADER, SHAD_FS);
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
      prog = { p, u: Object.fromEntries(["u_m", "u_mpm", "u_eye", "u_r", "u_z", "u_col"].map((n) => [n, gl.getUniformLocation(p, n)])) };
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, 16, gl.DYNAMIC_DRAW);
      const loc = gl.getAttribLocation(p, "a_p");
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    },
    render(g, o) {
      const now = performance.now();
      if (now - lastTry > 360) { lastTry = now; rebuild(); }
      if (!count || !anchor || !wanted()) return;
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
      for (let i = 0; i < 16; i++) m64[i] = M[i];
      for (let i = 0; i < 4; i++) m64[12 + i] = M[i] * anchor.x + M[4 + i] * anchor.y + M[12 + i];
      m32.set(m64);
      const c = map.getCenter(), a = Math.min(0.32, Math.max(0, (state.sun.el - 4) / 14) * 0.32);
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.u_m, false, m32);
      gl.uniform1f(prog.u.u_mpm, anchor.mpm);
      gl.uniform2f(prog.u.u_eye, (c.lng - anchor.lng) * anchor.kx, (c.lat - anchor.lat) * anchor.ky);
      gl.uniform1f(prog.u.u_r, anchor.radius);
      gl.uniform1f(prog.u.u_z, 0.008);
      gl.uniform4f(prog.u.u_col, 0.05, 0.09, 0.19, a);
      gl.bindVertexArray(vao);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.bindVertexArray(null); gl.depthFunc(gl.LEQUAL);
    },
    onRemove() { if (prog) gl.deleteProgram(prog.p); if (vao) gl.deleteVertexArray(vao); if (vbo) gl.deleteBuffer(vbo); prog = vao = vbo = null; count = 0; },
  };
  return { layer, rebuild() { builtR = 0; } };
}
const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// the kinds of ground that carry trees: the map's layer, the grid's cell in metres, how many cells keep their tree
const TREED = [["wald", 8.5, 0.8, null], ["wiese", 15, 0.5, /^(park|garden|village_green|recreation_ground)$/], ["friedhof", 14, 0.45, null]];
const TREES = { 60: [1400, 500], 30: [800, 350] };   // (how many at most, within how many metres)

function makeTrees(map, { tier, state }) {
  let gl, prog, vao, inst, mesh, count = 0, anchor = null, builtAt = [1e9, 1e9], builtN = -1, lastTry = 0;
  const m64 = new Float64Array(16), m32 = new Float32Array(16);
  const wanted = () => { const q = TREES[tier()]; return q && state.on && !state.fly && !state.cool() && map.getZoom() >= 15.2 && map.getPitch() >= 35 ? q : null; };
  function plant() {
    const q = wanted();
    if (!q || !gl) { count = 0; return; }
    const [max, radius] = q, c = map.getCenter(), cl = Math.cos(c.lat * R), kx = 111320 * cl, ky = 110540;
    // (worked out again when the view's middle moved a quarter of the radius, or more of the map's tiles arrived)
    if (anchor && builtN === max && !state.fresh && Math.hypot((c.lng - builtAt[0]) * kx, (c.lat - builtAt[1]) * ky) < radius * 0.25) return;
    builtAt = [c.lng, c.lat]; builtN = max; state.fresh = false;
    const found = new Map();
    for (const [id, cell, keep, sub] of TREED) {
      const l = map.getLayer(id);
      if (!l) continue;
      let fs = [];
      try { fs = map.querySourceFeatures(l.source, { sourceLayer: l.sourceLayer, filter: map.getFilter(id) || undefined }); } catch { /* the tiles not there yet */ }
      for (const f of fs) {
        if (sub && !sub.test(f.properties?.subclass || "")) continue;
        const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        for (const poly of polys) {
          // in metres from the view's middle, east and north; its box cut to the radius
          const rings = poly.map((r) => r.map(([x, y]) => [(x - c.lng) * kx, (y - c.lat) * ky]));
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
          for (const [x, y] of rings[0]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          x0 = Math.max(x0, -radius); x1 = Math.min(x1, radius); y0 = Math.max(y0, -radius); y1 = Math.min(y1, radius);
          if (x0 >= x1 || y0 >= y1) continue;
          // (the grid is fixed to the earth, not to the view: whole cells from a corner of the world in metres)
          const ox = c.lng * kx, oy = c.lat * ky;
          for (let gx = Math.floor((x0 + ox) / cell); gx <= Math.floor((x1 + ox) / cell); gx++) for (let gy = Math.floor((y0 + oy) / cell); gy <= Math.floor((y1 + oy) / cell); gy++) {
            if (hash(gx, gy, 1) > keep) continue;
            const key = id + gx + "," + gy;
            if (found.has(key)) continue;
            const x = (gx + 0.15 + 0.7 * hash(gx, gy, 2)) * cell - ox, y = (gy + 0.15 + 0.7 * hash(gx, gy, 3)) * cell - oy, d = Math.hypot(x, y);
            if (d > radius) continue;
            let inside = false;
            for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
              const a = r[i], b = r[j];
              if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
            }
            if (!inside) continue;
            const big = hash(gx, gy, 4), wood = id === "wald";
            found.set(key, [x, y, (wood ? 11 : 8) + big * (wood ? 9 : 8), 2.6 + big * 2.6 + hash(gx, gy, 5), hash(gx, gy, 6) * 6.283, hash(gx, gy, 7), d]);
          }
        }
      }
    }
    const list = [...found.values()].sort((a, b) => a[6] - b[6]).slice(0, max), data = new Float32Array(list.length * 6);
    list.forEach((t, i) => data.set(t.slice(0, 6), i * 6));
    count = list.length;
    anchor = { x: (c.lng + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + (c.lat * R) / 2)) / Math.PI) / 2, lng: c.lng, lat: c.lat, mpm: 1 / (EARTH * cl), kx, ky, radius };
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    state.trees = count;
  }
  const layer = { id: "real-trees", type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost: everything made anew)
    onAdd(_, g) {
      gl = g; mesh = treeMesh(); count = 0; anchor = null; builtN = -1;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("realistisch", gl.getShaderInfoLog(s)); return s; };
      const p = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, TREE_VS), fs = sh(gl.FRAGMENT_SHADER, TREE_FS);
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
      prog = { p, u: {} };
      for (const n of ["u_m", "u_mpm", "u_eye", "u_r", "u_sun", "u_light", "u_amb", "u_fog"]) prog.u[n] = gl.getUniformLocation(p, n);
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(), ib = gl.createBuffer(); inst = gl.createBuffer(); layer.bufs = [vb, ib, inst];
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
      const at = (name, size, stride, off, div) => { const l = gl.getAttribLocation(p, name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(l, div); };
      at("a_p", 4, 28, 0, 0); at("a_n", 3, 28, 16, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, 24, gl.DYNAMIC_DRAW);
      at("i_a", 4, 24, 0, 1); at("i_b", 2, 24, 16, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.ix, gl.STATIC_DRAW);
      gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    },
    render(g, o) {
      // (planted between frames at most three times a second: while a camera is led, the view's end never comes)
      const now = performance.now();
      if (now - lastTry > 330) { lastTry = now; plant(); }
      if (!count || !anchor || !wanted()) return;
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
      for (let i = 0; i < 16; i++) m64[i] = M[i];
      for (let i = 0; i < 4; i++) m64[12 + i] = M[i] * anchor.x + M[4 + i] * anchor.y + M[12 + i];
      m32.set(m64);
      const c = map.getCenter(), s = state.sun, h = state.hour;
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.u_m, false, m32);
      gl.uniform1f(prog.u.u_mpm, anchor.mpm);
      gl.uniform2f(prog.u.u_eye, (c.lng - anchor.lng) * anchor.kx, (c.lat - anchor.lat) * anchor.ky);
      gl.uniform1f(prog.u.u_r, anchor.radius);
      const el = Math.max(8, s.el) * R, az = s.az * R;
      gl.uniform3f(prog.u.u_sun, Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
      const lc = h.lightColor.map((v) => (v / 255) * (0.35 + h.light)), b = h.bright;
      gl.uniform3f(prog.u.u_light, lc[0], lc[1], lc[2]);
      gl.uniform3f(prog.u.u_amb, 0.5 * b, 0.53 * b, 0.6 * b);
      gl.uniform3f(prog.u.u_fog, h.fog[0] / 255, h.fog[1] / 255, h.fog[2] / 255);
      gl.bindVertexArray(vao);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.ix.length, gl.UNSIGNED_SHORT, 0, count);
      gl.bindVertexArray(null); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);
    },
    onRemove() { if (prog) gl.deleteProgram(prog.p); if (vao) gl.deleteVertexArray(vao); for (const b of layer.bufs || []) gl.deleteBuffer(b); prog = vao = null; count = 0; state.trees = 0; },
  };
  return { layer, replant() { builtN = -1; } };
}

/* ---------- the roofs: from above every house wears the photo of its own roof. As in Miniatur (site/miniatur.mjs
   ROOF): the lids are drawn in a key colour that carries their height, the photo on the screen is kept before the
   streets and houses are drawn over it (real-grab), and one pass after the houses gives every key pixel the photo's
   colour at the point on the ground straight below it (real-roof). Only from above: in the cab and beside a vehicle
   no roof top is in sight, and while flying along the land is not flat; there the lids have plain roof colours and
   neither pass runs ---------- */
const QUAD_VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const ROOF_FS = `#version 300 es
precision highp float;
uniform sampler2D src; uniform sampler2D ground; uniform mat4 M; uniform float mz; uniform float dim;
in vec2 uv; out vec4 o;
void main() {
  vec3 c = texture(src, uv).rgb;
  float ratio = c.g / max(c.r, 1e-3);
  if (abs(c.r - c.b) > 0.12 || c.r < 0.3 || ratio < 0.33 || ratio > 0.86) discard;
  float hm = clamp((ratio * 0.93 - 0.03 - 0.3) / 0.45, 0.0, 1.0) * 300.0, z = hm * mz;
  vec2 n = uv * 2.0 - 1.0;
  vec4 r0 = vec4(M[0][0], M[1][0], M[2][0], M[3][0]), r1 = vec4(M[0][1], M[1][1], M[2][1], M[3][1]), r3 = vec4(M[0][3], M[1][3], M[2][3], M[3][3]);
  vec4 A = r0 - n.x * r3, B = r1 - n.y * r3;
  float ca = -(A.z * z + A.w), cb = -(B.z * z + B.w), det = A.x * B.y - A.y * B.x;
  vec2 p = vec2(ca * B.y - A.y * cb, A.x * cb - ca * B.x) / det;
  vec4 q = M * vec4(p, 0.0, 1.0);
  vec2 g = q.xy / q.w * 0.5 + 0.5;
  // (the ground under a near roof can lie off the screen: such a roof keeps a plain tone, tile, slate or sheet by its height)
  vec2 out2 = max(-g, g - 1.0);
  float off = q.w > 0.0 ? smoothstep(0.0, 0.04, max(out2.x, out2.y)) : 1.0;
  float pick = mod(floor(hm * 3.7), 4.0);
  vec3 own = (pick < 1.0 ? vec3(0.50, 0.30, 0.24) : pick < 2.0 ? vec3(0.40, 0.42, 0.45) : pick < 3.0 ? vec3(0.45, 0.28, 0.23) : vec3(0.49, 0.47, 0.45)) * dim;
  vec3 col = mix(off < 1.0 ? texture(ground, clamp(g, 0.0, 1.0)).rgb : own, own, off);
  // a pixel on a roof's rim, mixed with the wall beside it in the smoothed edges (red and blue apart: the key has them
  // equal), carries a wrong height, so the photo "under" it came from somewhere else (red and green specks along the
  // landmarks' roofs): the rim is a dark eave, as in Miniatur
  col = mix(col, vec3(0.32, 0.31, 0.3) * dim, smoothstep(0.012, 0.05, abs(c.r - c.b)));
  // (the lid's thin edge, lit less than its top, a little darker: an eave)
  o = vec4(col * mix(0.82, 1.0, smoothstep(0.72, 0.9, c.r)), 1.0);
}`;
function grabScreen(gl, st) {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  gl.activeTexture(gl.TEXTURE0);
  if (!st.tex) st.tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, st.tex);
  if (st.w !== w || st.h !== h) {
    st.w = w; st.h = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
}
function makeRoofs(map, { state, keyedNow }) {
  const st1 = {}, st2 = {};
  let prog = null;
  const forget = (st) => { st.tex = null; st.w = 0; st.h = 0; };
  const grab = { id: "real-grab", type: "custom", renderingMode: "2d",
    onAdd() { forget(st1); },
    render(gl) { if (!keyedNow()) return; grabScreen(gl, st1); gl.bindTexture(gl.TEXTURE_2D, null); },
    onRemove(_, gl) { if (st1.tex) gl.deleteTexture(st1.tex); forget(st1); } };
  const roof = { id: "real-roof", type: "custom", renderingMode: "2d",
    onAdd(_, gl) {
      forget(st2);
      const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.warn("realistisch", gl.getShaderInfoLog(x)); return x; };
      const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, QUAD_VS), f = sh(gl.FRAGMENT_SHADER, ROOF_FS);
      gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p); gl.deleteShader(v); gl.deleteShader(f);
      prog = { p, u: Object.fromEntries(["src", "ground", "M", "mz", "dim"].map((n) => [n, gl.getUniformLocation(p, n)])) };
    },
    render(gl, o) {
      if (!keyedNow() || !st1.tex) return;
      grabScreen(gl, st2);
      gl.bindVertexArray(null);
      gl.useProgram(prog.p);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.uniform1i(prog.u.src, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st1.tex); gl.uniform1i(prog.u.ground, 1);
      // the view's matrix around the middle of the view (single precision on the GPU: small numbers stay exact)
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o, c = map.getCenter();
      const cx = (c.lng + 180) / 360, cy = (1 - Math.log(Math.tan(Math.PI / 4 + (c.lat * Math.PI) / 360)) / Math.PI) / 2, m = new Float64Array(M);
      for (let i = 0; i < 4; i++) m[12 + i] = M[i] * cx + M[4 + i] * cy + M[12 + i];
      gl.uniformMatrix4fv(prog.u.M, false, new Float32Array(m));
      gl.uniform1f(prog.u.mz, 1 / (EARTH * Math.cos(c.lat * R)));
      gl.uniform1f(prog.u.dim, state.hour.bright);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    },
    onRemove(_, gl) { if (prog) gl.deleteProgram(prog.p); if (st2.tex) gl.deleteTexture(st2.tex); forget(st2); prog = null; } };
  return { grab, roof };
}

/* ---------- the look ----------
   src: site/miniatur.mjs (the photos' addresses, the cut along Austria's border on the world map); tier, cool: the
   power setting and the cool mode; now: the clock (ms); onSources: which sources are on the screen, for their credits */
export function startRealistisch(map, { src, tier = () => "30", cool = () => false, now = () => Date.now(), onSources = () => {}, onLight = () => {}, onTerrain = () => {}, outside = null, world = false, addProtocol = null, border = null } = {}) {
  const clip = world && border && src.clipProtocol?.(addProtocol);
  const AT_TILES = clip ? src.region("at", src.BASEMAP, border) : src.BASEMAP;
  const low = () => tier() === "eco" || cool();
  const state = { on: false, fly: false, view: null, cool, sun: { el: 45, az: 180 }, hour: hourOf(45), lit: 1, trees: 0, terrain: false, lift: 0 };
  const trees = makeTrees(map, { tier: () => (low() ? "eco" : tier()), state });
  const shadows = makeShadows(map, { tier: () => (low() ? "eco" : tier()), state });
  // the roofs wear the photo from above (see makeRoofs): not in the cab or beside a vehicle, not while flying along,
  // not to save power; and only while lids are on the screen
  const keyed = () => !state.fly && state.view !== "ego" && state.view !== "side" && !low();
  const shown = (id) => map.getLayer(id) && (map.getLayoutProperty(id, "visibility") || "visible") === "visible";
  const roofsPass = makeRoofs(map, { state, keyedNow: () => state.on && keyed() && map.getZoom() >= 13.6 && Object.keys(HOUSES).some((id) => shown(capOf(id))) });
  let sky0, light0, demMax = 0, timer = 0, lidsKeyed = null, litDone = null;

  /* the map's own layers as this look shows them; what they were is kept to switch back (as Miniatur does) */
  const kept = new Map();
  const keep = (id, kind, prop, value) => {
    if (!map.getLayer(id)) return;
    const k = `${id}|${kind}|${prop}`;
    if (!kept.has(k)) kept.set(k, kind === "paint" ? map.getPaintProperty(id, prop) : map.getLayoutProperty(id, prop));
    if (kind === "paint") map.setPaintProperty(id, prop, value); else map.setLayoutProperty(id, prop, value);
  };
  const restore = () => {
    for (const [k, v] of kept) {
      const [id, kind, prop] = k.split("|");
      if (!map.getLayer(id)) continue;
      if (kind === "paint") map.setPaintProperty(id, prop, v); else map.setLayoutProperty(id, prop, v);
    }
    kept.clear();
  };
  // the photo shows these itself
  // (the world's game-island band of shallow water and sand along the coasts too: over the photo it is a blue seam)
  const HIDE = ["block", "bahngrund", "acker", "weinberg", "wald", "wiese", "friedhof", "park", "sport", "haus", "ufer", "piste", "taxi-paving", "taxi-paving-lane",
    "weg", "gasse", "gleis", "bezirk-grenze", "flachwasser", "sandstrich"];
  const fade = (z0, a, z1) => ["interpolate", ["linear"], ["zoom"], z0, a, z1, 0];
  // the houses: plaster in a few tones and a roof in tile, slate or sheet metal, picked from the height (the tiles'
  // houses carry nothing else, and neighbours mostly differ in height)
  const pick = (h) => ["%", ["floor", ["*", h, 3.7]], 5];
  // (in the day's light: the drawn colours as bright as the photo is at this hour, in a few steps, and a little
  // toward blue as it darkens; state.lit is the step)
  const tone = (c) => (state.lit >= 1 ? c : hex(rgb(c).map((v, j) => v * state.lit * (j === 0 ? 0.96 : j === 2 ? 1.06 : 1))));
  const walls = (h) => ["match", pick(h), 0, tone("#E2D5B8"), 1, tone("#D8CDBC"), 2, tone("#E9E2D2"), 3, tone("#CDBFA6"), tone("#DCC7A8")];
  const roofs = (h) => ["match", pick(h), 0, tone("#80503F"), 1, tone("#676B72"), 2, tone("#734A3E"), 3, tone("#7D7974"), tone("#86594A")];
  // (the key colour of a lid that wears the photo: red and blue equal, green its height, as Miniatur's)
  const key = (h) => ["rgb", 229.5, ["+", 76.5, ["*", 0.3825, ["min", ["max", h, 0], 300]]], 229.5];
  const lidColor = (id, h) => (keyed() ? key(h) : id === "kirchen" ? tone("#6E7A74") : roofs(h));
  const HOUSES = { "haus-3d": ["coalesce", ["get", "render_height"], 12], "haus-wien": ["get", "h"], kirchen: ["get", "h"] };
  const BASES = { "haus-3d": ["coalesce", ["get", "render_min_height"], 0], "haus-wien": ["get", "b"], kirchen: ["get", "b"] };
  const lidBase = (id) => ["max", BASES[id], ["-", HOUSES[id], 0.5]];
  const capOf = (id) => "real-" + id + "-dach";
  function restyle() {
    if (!state.on) return;
    for (const id of HIDE) keep(id, "layout", "visibility", "none");
    keep("bg", "paint", "background-color", tone("#56634A"));
    keep("wasser", "paint", "fill-color", tone("#3C6672"));
    // (only close up: far out the map's simplified coasts lie beside the photo's, a blue seam round the land)
    keep("wasser", "paint", "fill-opacity", ["interpolate", ["linear"], ["zoom"], 10, 0, 13, 0.45]);
    keep("bach", "paint", "line-color", tone("#3C6672"));
    keep("bach", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 11, 0, 13, 0.5]);
    // the big roads stay as soft lines from afar; close up the photo's own streets are the streets
    keep("strasse", "paint", "line-opacity", state.fly ? 0 : fade(13, 0.25, 15.5));
    keep("haupt", "paint", "line-opacity", state.fly ? 0.25 : ["interpolate", ["linear"], ["zoom"], 8, 0.6, 14, 0.3, 16.5, 0]);
    keep("ubahn", "paint", "line-opacity", state.fly ? 0 : ["interpolate", ["linear"], ["zoom"], 9.8, 0, 10.5, 0.8, 12, 0.8, 13.2, 0.5, 13.6, 0]);
    const og = ["==", ["get", "og"], 1];
    keep("ubahn-bett", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 16, 0, 16.8, ["case", og, 0.9, 0]]);
    keep("ubahn-schwellen", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17.3, ["case", og, 0.9, 0]]);
    for (const s of ["-1", "1"]) keep("ubahn-schiene" + s, "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17.3, ["case", og, 1, 0]]);
    for (const [id, h] of Object.entries(HOUSES)) {
      if (!map.getLayer(id)) continue;
      if (id !== "kirchen") keep(id, "paint", "fill-extrusion-color", walls(h));
      if (low()) continue;
      // (the house ends under its lid, as in Miniatur: two tops in one plane fight over their pixels)
      keep(id, "paint", "fill-extrusion-height", lidBase(id));
      const cap = capOf(id);
      if (!map.getLayer(cap)) {
        const l = map.getLayer(id), order = map.getLayersOrder();
        map.addLayer({ id: cap, type: "fill-extrusion", source: l.source, ...(l.sourceLayer ? { "source-layer": l.sourceLayer } : {}),
          minzoom: (l.minzoom || 0) + (id === "haus-3d" ? 0.6 : 0), ...(map.getFilter(id) ? { filter: map.getFilter(id) } : {}),
          paint: { "fill-extrusion-color": lidColor(id, h), "fill-extrusion-height": h, "fill-extrusion-base": lidBase(id), "fill-extrusion-vertical-gradient": false } }, order[order.indexOf(id) + 1]);
      } else if (lidsKeyed !== keyed() || litDone !== state.lit) map.setPaintProperty(cap, "fill-extrusion-color", lidColor(id, h));
    }
    lidsKeyed = keyed(); litDone = state.lit;
    syncHouses();
  }
  // the lids follow their houses (Wien's own model swaps the tiles' houses out, the flat view puts them away)
  function syncHouses() {
    if (!state.on) return;
    for (const id of Object.keys(HOUSES)) {
      const cap = capOf(id);
      if (!map.getLayer(id) || !map.getLayer(cap)) continue;
      const f = map.getFilter(id), vis = map.getLayoutProperty(id, "visibility") || "visible";
      if (JSON.stringify(map.getFilter(cap) ?? null) !== JSON.stringify(f ?? null)) map.setFilter(cap, f);
      if ((map.getLayoutProperty(cap, "visibility") || "visible") !== vis) map.setLayoutProperty(cap, "visibility", vis);
    }
    // (keep real-shadows directly under the 3D houses so it sits above boden streets/sidewalks and under walls;
    // keep trees and roofs over the houses and under the route, also after Vienna's model or boden came in)
    const order = map.getLayersOrder(), rc = order.indexOf("route-casing");
    const firstHouse = ["haus-wien-eg", "haus-wien", "haus-3d-eg", "haus-3d"].find((id) => map.getLayer(id));
    if (firstHouse && map.getLayer("real-shadows") && order.indexOf("real-shadows") !== order.indexOf(firstHouse) - 1) map.moveLayer("real-shadows", firstHouse);
    if (rc > 1 && map.getLayer("real-trees") && map.getLayer("real-roof") && (order[rc - 1] !== "real-trees" || order[rc - 2] !== "real-roof")) { map.moveLayer("real-roof", "route-casing"); map.moveLayer("real-trees", "route-casing"); }
  }
  const onStyle = () => {
    if (!state.on) return;
    if (!low() && Object.keys(HOUSES).some((id) => map.getLayer(id) && !map.getLayer(capOf(id)))) restyle(); else syncHouses();
    lifts();
  };

  /* the sun: the sky, the haze, the light on the houses and how bright the photo is, by the hour at the view's
     middle; looked at once a minute and when the look or the view changes. On the world map seen from above the
     globe keeps its own sky */
  function daylight() {
    if (!state.on) return;
    const c = map.getCenter();
    // (?test: window.__realSun = { el, az } sets the sun, window.__ck3sun shifts the clock as it does for the cockpit)
    const t = typeof window !== "undefined" && window.__realSun;
    state.sun = t || sunAt(c.lat, c.lng, new Date(now() + ((typeof window !== "undefined" && window.__ck3sun) || 0)));
    const h = (state.hour = hourOf(state.sun.el));
    // (the drawn streets, facades and walls follow in steps of 15 %: each step is drawn once, see boden.mjs palOf)
    const lit = Math.min(1, Math.max(0.25, Math.round((h.bright - 0.25) / 0.15) * 0.15 + 0.25));
    if (lit !== state.lit) { state.lit = +lit.toFixed(2); restyle(); onLight(state.lit); }
    const near = state.view === "ego" || state.view === "side";
    if (!world || state.view || state.fly || map.getZoom() > 9) {
      map.setSky?.({ "sky-color": hex(h.sky), "horizon-color": hex(h.horizon), "fog-color": hex(h.fog), "sky-horizon-blend": 0.72, "horizon-fog-blend": 0.82,
        "fog-ground-blend": near ? 0.82 : state.fly ? 0.9 : 0.62, "atmosphere-blend": near ? 0.25 : 0.42 });
    } else if (sky0 !== undefined) map.setSky?.(sky0 || {});
    // keep directional light neutral white while photo roof keying is active (ROOF_FS checks c.r == c.b on the magenta
    // key colour; a coloured directional light shifts R away from B during golden hour)
    try { map.setLight({ anchor: "map", color: keyed() ? "#FFFFFF" : hex(h.lightColor), intensity: h.light, position: [1.5, state.sun.az, Math.max(15, Math.min(72, 90 - state.sun.el))] }); } catch { /* as it was */ }
    // water reflects sky and sun angle
    if (h.water) {
      const wc = hex(h.water);
      if (map.getLayer("wasser")) map.setPaintProperty("wasser", "fill-color", wc);
      if (map.getLayer("bach")) map.setPaintProperty("bach", "line-color", wc);
    }
    // (far out, where one view holds day and night, the photo is in daylight and the night side is drawn over it:
    // the hour at the view's middle takes over from zoom 7 to 8.5)
    const byZoom = (far, here) => (far === here ? here : ["interpolate", ["linear"], ["zoom"], 7, far, 8.5, here]);
    for (const id of ["real-ortho-far", "real-ortho", "real-ortho-wien", "real-s2", "real-bm"]) if (map.getLayer(id)) {
      map.setPaintProperty(id, "raster-brightness-max", byZoom(1, h.bright)); map.setPaintProperty(id, "raster-saturation", byZoom(0, h.sat));
    }
    if (map.getSource("real-night")) map.getSource("real-night").setData(nightData(new Date(now() + ((typeof window !== "undefined" && window.__ck3sun) || 0))));
    if (map.getLayer("real-aussen")) map.setPaintProperty("real-aussen", "fill-color", hex(rgb(outside.color).map((v) => v * h.bright)));
  }

  /* the land's height: MapLibre's terrain while flying along, off in every other view. Everything of the map's own
     that is drawn in layers of ours (the aircraft, the runways' lights, ...) is placed over height 0, so while the
     terrain is on those layers are handed the view lifted by state.lift metres (lifts), the height the camera is
     lifted by too (flyLift, app.js flyStep): the land's height under the aircraft near the ground, eased over a few
     seconds higher up so it does not go up and down with every ridge below */
  function terrain() {
    const want = state.on && !!state.fly, max = low() ? DEM_MAX_ECO : DEM_MAX;
    if (state.on && map.getSource("real-dem") && demMax !== max) {
      if (state.terrain) { map.setTerrain(null); state.terrain = false; }
      map.removeSource("real-dem");
    }
    // (the heights only for a flight: their tiles are 100 KB and more each)
    if (want && !map.getSource("real-dem")) {
      demMax = max;
      // (drawn as tiles of 512 points: a quarter of the tiles, each about 100 KB)
      map.addSource("real-dem", { type: "raster-dem", tiles: [DEM], encoding: "terrarium", tileSize: 512, maxzoom: max, attribution: "" });
    }
    if (want === state.terrain) return;
    state.terrain = want;
    try { map.setTerrain(want ? { source: "real-dem", exaggeration: 1 } : null); } catch (e) { console.warn("realistisch terrain", e); state.terrain = false; }
    // (the land's mesh: MapLibre's own has 128 by 128 squares a tile, 32,768 triangles, and a cockpit's view to the
    // horizon holds 70 tiles: 2.3 million triangles. A quarter of that shows the same mountains from the air, a
    // sixteenth to save power)
    if (state.terrain) { const t = map.terrain || map.style?.terrain || map.painter?.terrain; if (t && "meshSize" in t) { t.meshSize = low() ? 32 : 64; state.mesh = t.meshSize; } }
    state.lifted = false;
    if (!want) state.lift = 0;
    lifts();
    onTerrain(state.terrain);
  }
  function lifts() {
    for (const id of map.getLayersOrder()) {
      const l = map.getLayer(id), impl = l?.type === "custom" && (l.implementation || l);
      if (!impl || impl.realLift || id.startsWith("real-") || typeof impl.render !== "function") continue;
      const own = impl.render;
      impl.realLift = true;
      impl.render = function (gl, o) {
        const pd = o?.defaultProjectionData;
        if (!state.terrain || !state.lift || !pd?.mainMatrix) return own.call(this, gl, o);
        const dz = state.lift / (EARTH * Math.cos(map.getCenter().lat * R));
        const up = (M) => { if (!M) return M; const m = Float64Array.from(M); for (let i = 0; i < 4; i++) m[12 + i] += m[8 + i] * dz; return m; };
        const m = up(pd.mainMatrix), o2 = Object.create(o);
        Object.defineProperty(o2, "defaultProjectionData", { value: { ...pd, mainMatrix: m, fallbackMatrix: up(pd.fallbackMatrix) } });
        Object.defineProperty(o2, "modelViewProjectionMatrix", { value: m });
        return own.call(this, gl, o2);
      };
    }
  }

  const vis = (id, v) => { if (map.getLayer(id) && (map.getLayoutProperty(id, "visibility") || "visible") !== v) map.setLayoutProperty(id, "visibility", v); };
  const range = (id, lo, hi) => { const l = map.getLayer(id); if (l && (l.minzoom !== lo || l.maxzoom !== hi)) map.setLayerZoomRange(id, lo, hi); };
  let told = "", movedAt = 0;
  const tell = (s) => { const k = JSON.stringify(s); if (k !== told) { told = k; onSources(s); } };
  const onMove = () => {
    if (!state.on || !map.getLayer("real-ortho")) return;
    // flying along (the map's zoom is the camera's distance to the aircraft there, see miniatur.mjs) and to save
    // power: one photo at every zoom, at half its resolution (a quarter of the tiles)
    const single = !!state.fly || low();
    vis("real-ortho", single ? "none" : "visible"); vis("real-ortho-wien", single ? "none" : "visible");
    range("real-ortho-far", 7.9, single ? 24 : NEAR + 0.5);
    if (!single) { const c = map.getCenter(), wien = c.lng > WB[0] && c.lng < WB[2] && c.lat > WB[1] && c.lat < WB[3]; range("real-ortho", NEAR, wien ? WIEN_FROM + 0.4 : 24); }
    if (state.fly && performance.now() - movedAt < 500) return;
    movedAt = performance.now();
    const z = map.getZoom(), b = map.getBounds(), over = (r) => b.getEast() > r[0] && b.getWest() < r[2] && b.getNorth() > r[1] && b.getSouth() < r[3];
    tell({ at: !world || (z >= 7.9 && over(AT)), wien: !single && z >= WIEN_FROM && over(WB), s2: world && (!!state.fly || z >= 5.5), bm: world && !state.fly && z < 7.2, nat: [],
      dem: state.terrain });
    syncHouses();
  };

  // (more of the map's tiles arrived: the woods and parks get their trees, buildings get their sun shadows)
  const onTile = (e) => { if (e.tile && e.sourceId !== "real-dem" && !String(e.sourceId).startsWith("real-")) { state.fresh = true; state.freshShad = true; } };
  function add() {
    sky0 = map.getSky?.() ?? null; light0 = map.getLight?.() ?? null;
    if (world && !map.getSource("real-bm")) {
      map.addSource("real-bm", { type: "raster", tiles: [src.BLUE_MARBLE], tileSize: 256, maxzoom: 8, attribution: "" });
      map.addSource("real-s2", { type: "raster", tiles: [src.S2], tileSize: 256, maxzoom: S2_MAX, attribution: "" });
    }
    if (!map.getSource("real-ortho")) {
      map.addSource("real-ortho", { type: "raster", tiles: [AT_TILES], tileSize: 256, maxzoom: 19, bounds: AT, attribution: "" });
      map.addSource("real-ortho-far", { type: "raster", tiles: [AT_TILES], tileSize: 512, maxzoom: 19, bounds: AT, attribution: "" });
      map.addSource("real-ortho-wien", { type: "raster", tiles: [src.WIEN], tileSize: 256, minzoom: 15, maxzoom: 21, bounds: WB, attribution: "" });
    }
    const before = map.getLayer("block") ? "block" : undefined;
    const put = (layer, at) => { if (!map.getLayer(layer.id)) map.addLayer(layer, at); };
    const photo = { "raster-fade-duration": 0, "raster-resampling": "linear" };
    if (world) {
      put({ id: "real-bm", type: "raster", source: "real-bm", maxzoom: 7.2, paint: photo }, before);
      put({ id: "real-s2", type: "raster", source: "real-s2", minzoom: 5.5, paint: { ...photo, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 5.5, 0, 7, 1] } }, before);
    }
    put({ id: "real-ortho-far", type: "raster", source: "real-ortho-far", minzoom: 7.9, maxzoom: NEAR + 0.5, paint: { ...photo, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0, 9.5, 1] } }, before);
    put({ id: "real-ortho", type: "raster", source: "real-ortho", minzoom: NEAR, paint: photo }, before);
    put({ id: "real-ortho-wien", type: "raster", source: "real-ortho-wien", minzoom: WIEN_FROM, paint: { "raster-fade-duration": 0 } }, before);
    put(roofsPass.grab, before);
    if (outside) {
      if (!map.getSource("real-mask")) map.addSource("real-mask", { type: "geojson", data: outside.data });
      put({ id: "real-aussen", type: "fill", source: "real-mask", paint: { "fill-color": outside.color, "fill-antialias": false } }, before);
    }
    // the night side far out, in four bands from sunset to the end of dusk (see nightCap)
    if (!map.getSource("real-night")) map.addSource("real-night", { type: "geojson", data: nightData(new Date(now())) });
    for (const [h, a] of NIGHT_BANDS) put({ id: "real-night" + h, type: "fill", source: "real-night", maxzoom: 8.5, filter: ["==", ["get", "h"], h],
      paint: { "fill-color": "#070A18", "fill-antialias": false, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, a, 8.5, 0] } }, before);
    put(shadows.layer, map.getLayer("haus-3d") ? "haus-3d" : map.getLayer("route-casing") ? "route-casing" : undefined);
    put(roofsPass.roof, map.getLayer("route-casing") ? "route-casing" : undefined);
    put(trees.layer, map.getLayer("route-casing") ? "route-casing" : undefined);
    restyle(); terrain(); onMove(); daylight();
    map.off("styledata", onStyle); map.off("moveend", onMove);
    map.on("styledata", onStyle); map.on("moveend", onMove);
    // (the hour at the view's middle follows the view, not only once a minute)
    map.off("moveend", daylight); map.on("moveend", daylight);
    map.off("sourcedata", onTile); map.on("sourcedata", onTile);
    clearInterval(timer); timer = setInterval(() => { if (typeof document === "undefined" || !document.hidden) daylight(); }, 60000);
  }
  function remove() {
    clearInterval(timer); timer = 0;
    map.off("styledata", onStyle); map.off("moveend", onMove); map.off("moveend", daylight); map.off("sourcedata", onTile);
    if (state.terrain) { try { map.setTerrain(null); } catch { /* gone already */ } state.terrain = false; state.lift = 0; }
    lidsKeyed = null;
    for (const id of ["real-night0", "real-night-6", "real-night-12", "real-night-18", "real-shadows", "real-trees", "real-roof", "real-grab", "real-aussen", "real-ortho-wien", "real-ortho", "real-ortho-far", "real-s2", "real-bm", ...Object.keys(HOUSES).map(capOf)]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource("real-dem")) map.removeSource("real-dem");
    if (map.getSource("real-night")) map.removeSource("real-night");
    restore();
    if (sky0 !== undefined) { try { map.setSky?.(sky0 || {}); } catch { /* as it is */ } }
    if (light0) { try { map.setLight(light0); } catch { /* as it is */ } }
    tell({ at: false, wien: false, s2: false, bm: false, nat: [], dem: false });
  }
  return {
    // (on again while on: what a lost WebGL context took is put back, see add)
    set(v) { if (v === state.on && !(v && !map.getLayer("real-ortho"))) return; state.on = v; if (v) add(); else remove(); map.triggerRepaint(); },
    get on() { return state.on; },
    // whether the roof pass gives key-coloured pixels the photo's roof in this frame (see Miniatur's), and the drawn
    // colours' brightness at this hour (1 by day, down to 0.25 at night: tone)
    get keyed() { return state.on && keyed() && map.getZoom() >= 13.6 && Object.keys(HOUSES).some((id) => shown(capOf(id))); },
    get lit() { return state.lit; },
    national: [],
    // which view the camera is in: "ego" (a driver's cab or the vehicle's front), "side", or none; and whether it
    // flies along with an aircraft (false, "chase", "cockpit"): the sky's haze, the photos' layers and the terrain follow
    view(v) { v = v || null; if (v === state.view) return; state.view = v; if (state.on) { if (lidsKeyed !== keyed()) restyle(); daylight(); } },
    fly(v) { v = v || false; if (v === state.fly) return; const was = !!state.fly; state.fly = v; if (state.on) { if (was !== !!v) { restyle(); terrain(); } onMove(); daylight(); map.triggerRepaint(); } },
    // how many metres the camera and the aircraft are lifted by while the terrain is on (0 otherwise): the land's height
    // under the aircraft, followed at once on the ground and eased higher up (h: its height over the ground, dt: seconds)
    flyLift(lng, lat, h, dt) {
      if (!state.terrain) return (state.lift = 0);
      let e = null;
      try { e = map.queryTerrainElevation([lng, lat]); } catch { /* no tile there yet */ }
      if (e == null || !Number.isFinite(e)) return state.lift;
      // (asked for relative to the view's middle where MapLibre says so: here the middle is up at the aircraft)
      const tau = h < 50 ? 0.12 : h < 600 ? 0.12 + ((h - 50) / 550) * 2.9 : 3;
      // (the first height of a flight at once: eased in from 0, the camera began under the land)
      if (!state.lifted) { state.lifted = true; state.lift = e; }
      state.lift += (e - state.lift) * Math.min(1, Math.max(0, dt) / tau);
      return state.lift;
    },
    get lift() { return state.terrain ? state.lift : 0; },
    // how far out the land is drawn from a cockpit while it has its height, metres: the haze has closed the view by
    // then, and every tile out to the horizon is a mesh and a picture of its own to draw (at cruise 70 of them)
    get far() { return state.terrain ? (low() ? 45000 : 70000) : Infinity; },
    get terrain() { return state.terrain; },
    get trees() { return state.trees; },
    // the streets' and facades' palette at this hour (site/boden.mjs: "real", or "real@0.55" toward the night)
    boden: () => (state.lit >= 1 ? "real" : "real@" + state.lit),
    sun: () => state.sun,
    owns(id, kind, prop, original) {
      const k = `${id}|${kind}|${prop}`;
      if (!state.on || !kept.has(k)) return false;
      if (original !== undefined) kept.set(k, original);
      return true;
    },
    // (the power setting or the cool mode changed)
    refresh() { if (!state.on) return; restyle(); terrain(); onMove(); trees.replant(); shadows.rebuild(); map.triggerRepaint(); },
  };
}
