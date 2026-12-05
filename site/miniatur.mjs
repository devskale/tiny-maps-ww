/* ---------- Miniatur: Austria as a painted model city, from open data and on the device ----------
   The ground is the orthophoto of basemap.at (all Austria, 30 cm, CC BY 4.0) and, close up in Wien, the City of
   Vienna's own (to zoom 21, CC BY 4.0). MapLibre draws those tiles as usual (the browser caches them); two layers of
   our own then take the picture that is on the screen at that point and draw it again through a shader:
   - "mini-paint", right over the photo and under every road, label and house: every colour of the photo moves to
     its pot in a small paint box (greens, terracotta, slate, sandstone...), the photo's hard shadows turn soft and
     bluish, flat patches flatten, edges get a fine line. Only the ground is painted, the map's own lines stay as drawn.
   - "mini-lens", over the houses and under the labels, blips and vehicles: the tilt-shift of a photo of a model, a
     sharp band in the middle and a blur above and below (stronger the more the map is tilted), with a warm grade.
     Left out to save power.
   Houses become toy blocks: light plaster walls and a roof of their own in a roof colour. From straight above the
   photo's real roofs are better than any block, so the blocks only grow in when the map is tilted.
   Nothing runs on its own: both passes run only when MapLibre draws a frame. */

const BASEMAP = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg";
const WIEN = "https://mapsneu.wien.gv.at/wmts/lb/farbe/google3857/{z}/{y}/{x}.jpeg";
const AT = [9.4, 46.3, 17.3, 49.1], WB = [16.17, 48.1, 16.58, 48.33];
const WIEN_FROM = 18.6;   // the City's own photo from here (its tiles go to 21, basemap.at's to 19, in Wien 20)

// the paint box (the Bogen page "Miniatur" of the file tiny vienna)
const PAL = { rasen: "#8DB255", tanne: "#3F7A3A", terra: "#C8643C", alt: "#8E4A36", schiefer: "#6F7F8E", patina: "#5DB3A0",
  gelb: "#F2D58A", sand: "#E8D6B0", grau: "#A19C94", see: "#3FA7C4", schatten: "#4B4E6D", licht: "#FFF4DC" };
const vec3 = (h) => `vec3(${[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join(",")})`;

const VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const PAINT = `#version 300 es
precision highp float;
uniform sampler2D src; uniform vec2 px; uniform float r; uniform float cheap; uniform float amount; uniform float city; uniform float dk;
in vec2 uv; out vec4 o;
const vec3 LUMA = vec3(0.299, 0.587, 0.114);
float L(vec3 c) { return dot(c, LUMA); }
vec3 T(vec2 d) { return texture(src, uv + d * px * r).rgb; }
float band(float h, float lo, float hi) { float x = mod(h - lo + 360.0, 360.0); x = x > 180.0 + (hi - lo) * 0.5 ? x - 360.0 : x;
  return clamp(min(x + 12.0, hi - lo + 12.0 - x) / 12.0, 0.0, 1.0); }
void main() {
  vec3 c = texture(src, uv).rgb;
  vec3 a = T(vec2(1, 0)), b = T(vec2(-1, 0)), d = T(vec2(0, 1)), e = T(vec2(0, -1));
  vec3 f = c, g = c, h = c, k = c;
  if (cheap < 0.5) { f = T(vec2(1, 1)); g = T(vec2(-1, 1)); h = T(vec2(1, -1)); k = T(vec2(-1, -1)); }
  vec3 avg = cheap < 0.5 ? (a + b + d + e + f + g + h + k + c) / 9.0 : (a + b + d + e + c) / 5.0;
  // flat patches take their neighbourhood's colour, steps keep their own: the photo's grain goes, its shapes stay
  vec3 s = mix(avg, c, smoothstep(0.02, 0.12, abs(L(c) - L(avg))));
  float gx = L(a) - L(b) + 0.5 * (L(f) - L(g) + L(h) - L(k));
  float gy = L(d) - L(e) + 0.5 * (L(f) - L(h) + L(g) - L(k));
  float edge = sqrt(gx * gx + gy * gy);
  float detail = clamp(L(s) / max(L(avg), 0.03), 0.55, 1.6);
  // hue, saturation, value of the neighbourhood
  float mx = max(avg.r, max(avg.g, avg.b)), mn = min(avg.r, min(avg.g, avg.b)), dd = mx - mn + 1e-5;
  float hue = mx == avg.r ? mod((avg.g - avg.b) / dd, 6.0) : mx == avg.g ? (avg.b - avg.r) / dd + 2.0 : (avg.r - avg.g) / dd + 4.0;
  hue *= 60.0;
  float sat = dd / (mx + 1e-5), v = mx;
  // which pot: greens (but a dark shadow with a green tinge stays a shadow), red and brown roofs, copper patina, the rest by brightness
  float patina = band(hue, 160.0, 200.0) * smoothstep(0.15, 0.3, sat) * smoothstep(0.28, 0.45, v);
  float green = band(hue, 60.0, 165.0) * smoothstep(0.10, 0.22, sat - 0.9 * clamp(0.34 - v, 0.0, 1.0)) * (1.0 - patina);
  float roof = (hue < 38.0 || hue > 345.0 ? 1.0 : 0.0) * smoothstep(0.14, 0.30, sat) * city;
  float neutral = clamp(1.0 - green - roof - patina, 0.0, 1.0);
  float vv = clamp(v * 1.1 + 0.1, 0.0, 1.0);
  vec3 tGreen = mix(${vec3(PAL.tanne)}, ${vec3(PAL.rasen)}, smoothstep(0.22, 0.55, vv)) * (0.8 + 0.4 * smoothstep(0.5, 0.8, vv));
  vec3 tRoof = mix(${vec3(PAL.alt)}, ${vec3(PAL.terra)}, smoothstep(0.30, 0.62, vv));
  vec3 mid = mix(${vec3(PAL.schiefer)}, ${vec3(PAL.grau)}, smoothstep(-0.02, 0.04, avg.r - avg.b));
  vec3 tNeu = vv < 0.45 ? mix(${vec3(PAL.schatten)} * 1.45, mid, smoothstep(0.1, 0.42, vv))
                        : mix(mid, mix(${vec3(PAL.sand)}, ${vec3(PAL.licht)}, smoothstep(0.8, 0.95, vv)), smoothstep(0.45, 0.78, vv));
  vec3 target = (green * tGreen + roof * tRoof + patina * ${vec3(PAL.patina)} + neutral * tNeu) / (green + roof + patina + neutral + 1e-5);
  vec3 col = target * pow(detail, 0.9 * dk);
  col = mix(col, s * 1.15, 0.17);
  col = mix(col, ${vec3(PAL.schatten)} * 0.6, smoothstep(0.10, 0.32, edge) * 0.4);
  o = vec4(mix(c, clamp(col, 0.0, 1.0), amount), 1.0);
}`;

const LENS = `#version 300 es
precision highp float;
uniform sampler2D src; uniform vec2 px; uniform float lod; uniform float band; uniform float focus; uniform float taps;
in vec2 uv; out vec4 o;
void main() {
  float y = uv.y - focus;
  // above the band (further away when tilted) a little more than below
  float b = smoothstep(band, band + 0.32, abs(y)) * (y > 0.0 ? 1.0 : 0.8);
  float l = b * lod;
  vec3 c;
  if (l < 0.05) c = texture(src, uv).rgb;
  else {
    float rr = exp2(l) * 0.9;
    c = textureLod(src, uv, l).rgb * 2.0;
    float n = 2.0;
    for (int i = 0; i < 8; i++) {
      if (float(i) >= taps) break;
      float a = float(i) * 2.39996 + 0.5;
      vec2 off = vec2(cos(a), sin(a)) * rr * sqrt((float(i) + 0.5) / taps) * px;
      c += textureLod(src, uv + off, l).rgb; n += 1.0;
    }
    c /= n;
  }
  // the warm grade of a model photo: a little more colour and contrast, light corners darker
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(lum), c, 1.1);
  c = (c - 0.5) * 1.05 + 0.5;
  c *= vec3(1.03, 1.0, 0.95);
  vec2 q = uv - 0.5;
  c *= 1.0 - 0.22 * smoothstep(0.35, 0.85, dot(q, q) * 2.0);
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/* the lens as a layer of its own: Miniatur has one, and the photo mode puts one over any look. Its settings (p):
   focus and band (parts of the screen's height, from below; null: from the tilt), strength (1: as Miniatur has it)
   and force (on even to save power: the photo mode asks for it) */
export function makeLens(map, { id = "lens", low = () => false, pixelRatio = () => devicePixelRatio || 1 } = {}) {
  let prog;
  const st = {}, p = { focus: null, band: null, strength: 1, force: false };
  return { id, type: "custom", renderingMode: "2d", p,
    onAdd(_, gl) { prog = program(gl, LENS); },
    render(gl) {
      if ((low() && !p.force) || p.strength <= 0) return;
      const [w, h] = grab(gl, st, true);
      quad(gl, prog);
      const t = Math.min(1, map.getPitch() / 60), pr = Math.min(3, pixelRatio()), s = p.strength;
      gl.uniform2f(prog.u.px, 1 / w, 1 / h);
      // the blur's size in the screen's points, whatever its density
      gl.uniform1f(prog.u.lod, ((1.0 + 3.0 * t) * s + Math.log2(pr)) * Math.min(1, s * 4));
      gl.uniform1f(prog.u.band, p.band ?? 0.3 - 0.16 * t);
      gl.uniform1f(prog.u.focus, p.focus ?? 0.5 - 0.04 * t);
      gl.uniform1f(prog.u.taps, 8);
      done(gl);
    },
    onRemove(_, gl) { if (st.tex) gl.deleteTexture(st.tex); st.tex = null; st.w = 0; } };
}

/* the roofs: every roof lid is drawn in a key colour that carries its height (red and blue equal, green = height).
   Here each such pixel finds the point on the ground straight below it (the view's own matrix, solved for the lid's
   height) and takes the painted photo from there: the lids wear the real roofs, also when the map is tilted */
const ROOF = `#version 300 es
precision highp float;
uniform sampler2D src; uniform sampler2D ground; uniform mat4 M; uniform float mz;
in vec2 uv; out vec4 o;
void main() {
  vec3 c = texture(src, uv).rgb;
  float ratio = c.g / max(c.r, 1e-3);
  if (abs(c.r - c.b) > 0.006 || c.r < 0.25 || ratio < 0.32 || ratio > 1.02) discard;
  // (MapLibre adds 0.03 ambient light and then scales all three channels alike: the ratio keeps the height)
  float hm = clamp((ratio * 0.93 - 0.03 - 0.3) / 0.6, 0.0, 1.0) * 300.0;
  float z = hm * mz;
  vec2 n = uv * 2.0 - 1.0;
  vec4 r0 = vec4(M[0][0], M[1][0], M[2][0], M[3][0]), r1 = vec4(M[0][1], M[1][1], M[2][1], M[3][1]), r3 = vec4(M[0][3], M[1][3], M[2][3], M[3][3]);
  vec4 A = r0 - n.x * r3, B = r1 - n.y * r3;
  float ca = -(A.z * z + A.w), cb = -(B.z * z + B.w), det = A.x * B.y - A.y * B.x;
  vec2 p = vec2(ca * B.y - A.y * cb, A.x * cb - ca * B.x) / det;
  vec4 q = M * vec4(p, 0.0, 1.0);
  vec2 g = q.xy / q.w * 0.5 + 0.5;
  vec3 col = g.x < 0.0 || g.y < 0.0 || g.x > 1.0 || g.y > 1.0 ? ${vec3("#7E8A93")} : texture(ground, g).rgb;
  // the lid's thin edge (its walls, lit less than its top) a little darker, as an eave
  o = vec4(col * mix(0.8, 1.0, smoothstep(0.72, 0.9, c.r)), 1.0);
}`;

function program(gl, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("miniatur shader", gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  const u = {};
  for (const n of ["src", "px", "r", "cheap", "amount", "lod", "band", "focus", "taps", "ground", "M", "mz", "city", "dk"]) u[n] = gl.getUniformLocation(p, n);
  return { p, u };
}

// the screen as it is so far, into a texture (with smaller copies for the lens' blur)
function grab(gl, st, mips) {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  gl.activeTexture(gl.TEXTURE0);
  if (!st.tex) st.tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, st.tex);
  if (st.w !== w || st.h !== h) {
    st.w = w; st.h = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  }
  gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  return [w, h];
}
function quad(gl, prog) {
  gl.useProgram(prog.p);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gl.uniform1i(prog.u.src, 0);
}
function done(gl) {
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

// the roof lids' colours, each the photo's colour at its house rounded to one of these (the paint box's roof pots)
const ROOFS = [PAL.terra, PAL.alt, PAL.schiefer, "#A9A39A", PAL.sand, PAL.patina, "#7FA05A", "#59626E"];
function roofOf(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn + 1e-5, s = d / (mx + 1e-5), v = mx / 255;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (s > 0.2 && (h < 38 || h > 340)) return v > 0.5 ? 0 : 1;      // tiles: bright terracotta, old dark brick
  if (s > 0.18 && h >= 150 && h < 205 && v > 0.35) return 5;       // copper patina
  if (s > 0.2 && h >= 60 && h < 150) return 6;                     // a green roof, or trees over a low house
  if (v > 0.72) return 4;                                          // light gravel and new flat roofs
  if (v > 0.5) return r >= b ? 3 : 2;
  return v > 0.3 ? 2 : 7;                                          // tin and slate, dark slate
}

export function startMiniatur(map, { low = () => false, pixelRatio = () => devicePixelRatio || 1 } = {}) {
  let on = false, paint, roof;
  const st1 = {}, st2 = {};
  /* the photo as it lies on the screen, small, read back once the map rests: every house in view takes its roof
     colour from there (feature state), so the lids agree with the photo they cover */
  const sample = { want: false, fbo: null, tex: null, sw: 0, sh: 0, px: null };
  function readBack(gl, w, h) {
    const sw = Math.max(1, Math.round(w / 4)), sh = Math.max(1, Math.round(h / 4));
    if (!sample.fbo) { sample.fbo = gl.createFramebuffer(); sample.tex = gl.createTexture(); }
    gl.bindTexture(gl.TEXTURE_2D, sample.tex);
    if (sample.sw !== sw || sample.sh !== sh) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); sample.sw = sw; sample.sh = sh; sample.px = new Uint8Array(sw * sh * 4); }
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sample.fbo);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sample.tex, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, sw, sh, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sample.fbo);
    gl.readPixels(0, 0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, sample.px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    setTimeout(colourRoofs, 0);
  }
  function colourRoofs() {
    if (!on || !sample.px) return;
    const cv = map.getCanvas(), W = cv.clientWidth, H = cv.clientHeight, { sw, sh, px } = sample;
    const at = (x, y) => { const i = ((sh - 1 - Math.min(sh - 1, Math.max(0, Math.round(y)))) * sw + Math.min(sw - 1, Math.max(0, Math.round(x)))) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    for (const [source, sourceLayer] of [["omt", "building"], ["bkm", undefined]]) {
      if (!map.getSource(source)) continue;
      const seen = new Set();
      for (const f of map.querySourceFeatures(source, sourceLayer ? { sourceLayer } : {})) {
        if (f.id == null || seen.has(f.id)) continue;
        seen.add(f.id);
        const g = f.geometry, ring = g.type === "Polygon" ? g.coordinates[0] : g.type === "MultiPolygon" ? g.coordinates[0][0] : null;
        if (!ring || ring.length < 3) continue;
        let x = 0, y = 0;
        for (let i = 0; i < ring.length - 1; i++) { x += ring[i][0]; y += ring[i][1]; }
        const p = map.project([x / (ring.length - 1), y / (ring.length - 1)]);
        if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
        const sx = (p.x / W) * sw, sy = (p.y / H) * sh;
        let r = 0, gg = 0, b = 0;
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = at(sx + dx, sy + dy); r += c[0]; gg += c[1]; b += c[2]; }
        const k = roofOf(r / 5, gg / 5, b / 5), key = source + f.id;
        if (given.get(key) === k) continue;
        given.set(key, k);
        map.setFeatureState({ source, ...(sourceLayer ? { sourceLayer } : {}), id: f.id }, { r: k });
      }
    }
  }
  // once per rest: the map turns idle again after the lids changed colour, and that must not read again
  const given = new Map();
  let fresh = true;
  const onIdle = () => { if (on && fresh && low() && map.getZoom() >= 14) { fresh = false; sample.want = true; map.triggerRepaint(); } };
  const onMoved = () => { fresh = true; if (given.size > 60000) given.clear(); };
  const st3 = {}, st4 = {};
  const roofsOn = () => !low() && map.getZoom() >= 13.6;
  const paintLayer = { id: "mini-paint", type: "custom", renderingMode: "2d",
    onAdd(_, gl) { paint = program(gl, PAINT); },
    render(gl) {
      if (map.getZoom() < 8) return;   // (all Austria from afar: the map's own picture, nothing to paint)
      const [w, h] = grab(gl, st1, false);
      if (sample.want) { sample.want = false; readBack(gl, w, h); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st1.tex); }
      quad(gl, paint);
      gl.uniform2f(paint.u.px, 1 / w, 1 / h);
      const z = map.getZoom(), pr = Math.min(2, pixelRatio());
      // the brush grows with the screen's density and, past the photo's own finest level, with the zoom: its JPEG blocks stay unseen
      gl.uniform1f(paint.u.r, 1.5 * pr * Math.max(1, 2 ** (z - 18)));
      gl.uniform1f(paint.u.dk, 1 - 0.5 * Math.min(1, Math.max(0, (z - 17.5) / 1.5)));
      // far out (all Austria) the photo is a patchwork of flights: there the map keeps its own picture; red rock is no roof
      gl.uniform1f(paint.u.city, Math.min(1, Math.max(0, (z - 11.5) / 2)));
      gl.uniform1f(paint.u.cheap, low() ? 1 : 0);
      gl.uniform1f(paint.u.amount, Math.min(1, Math.max(0, (z - 8) / 1.5)));
      done(gl);
      // the painted ground, for the roofs to take theirs from
      if (roofsOn()) { grab(gl, st3, false); gl.bindTexture(gl.TEXTURE_2D, null); }
    },
    onRemove(_, gl) { for (const s of [st1, st3]) { if (s.tex) gl.deleteTexture(s.tex); s.tex = null; s.w = 0; } } };
  const roofLayer = { id: "mini-roof", type: "custom", renderingMode: "2d",
    onAdd(_, gl) { roof = program(gl, ROOF); },
    render(gl, o) {
      if (!roofsOn() || !st3.tex) return;
      grab(gl, st4, false);
      quad(gl, roof);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st3.tex);
      gl.uniform1i(roof.u.ground, 1);
      // the view's matrix around the middle of the view (single precision on the GPU: small numbers stay exact)
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o, c = map.getCenter();
      const cx = (c.lng + 180) / 360, cy = (1 - Math.log(Math.tan(Math.PI / 4 + (c.lat * Math.PI) / 360)) / Math.PI) / 2;
      const m = new Float64Array(M);
      for (let i = 0; i < 4; i++) m[12 + i] = M[i] * cx + M[4 + i] * cy + M[12 + i];
      gl.uniformMatrix4fv(roof.u.M, false, new Float32Array(m));
      gl.uniform1f(roof.u.mz, 1 / (40075016.686 * Math.cos((c.lat * Math.PI) / 180)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    },
    onRemove(_, gl) { if (st4.tex) gl.deleteTexture(st4.tex); st4.tex = null; st4.w = 0; } };
  const lensLayer = makeLens(map, { id: "mini-lens", low, pixelRatio });

  /* the map's own layers, as the model shows them; what they were is kept to switch back */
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
  // the photo shows these itself: fields, forest, parks, blocks, flat roofs, small streets, tracks
  const HIDE = ["block", "bahngrund", "acker", "weinberg", "wald", "wiese", "friedhof", "park", "sport", "haus", "ufer", "piste",
    "weg", "gasse", "gleis", "gleis-schwellen", "schienen", "bim-schiene-1", "bim-schiene1", "ubahn-bett", "ubahn-schwellen",
    "ubahn-schiene-1", "ubahn-schiene1", "bezirk-grenze"];
  const fade = (z0, a, z1) => ["interpolate", ["linear"], ["zoom"], z0, a, z1, 0];
  // a toy house: plaster walls in a few tones (picked from the height: the tiles' houses carry nothing else, and
  // neighbours mostly differ in height), and a roof lid that wears the photo's roof
  const pick = (h) => ["%", ["floor", ["*", h, 3.7]], 5];
  const walls = (h) => ["match", pick(h), 0, PAL.gelb, 1, "#EFE3C8", 2, PAL.sand, 3, "#F4ECDD", "#EAD3A2"];
  const keyed = (h) => ["rgb", 229.5, ["+", 76.5, ["*", 0.51, ["min", ["max", h, 0], 300]]], 229.5];
  // (to save power there is no roof pass: then the lid takes the photo's colour under the house, read once at rest,
  // and a quiet slate until then)
  const sampled = () => ["match", ["coalesce", ["feature-state", "r"], -1], ...ROOFS.flatMap((c, i) => [i, c]), "#7E8A93"];
  const HOUSES = { "haus-3d": ["coalesce", ["get", "render_height"], 12], "haus-wien": ["get", "h"] };
  let lidsKeyed = null;
  function restyle() {
    if (!on) return;
    for (const id of HIDE) keep(id, "layout", "visibility", "none");
    keep("bg", "paint", "background-color", "#6E8F55");
    keep("wasser", "paint", "fill-color", PAL.see);
    keep("wasser", "paint", "fill-opacity", 0.5);
    keep("bach", "paint", "line-color", PAL.see);
    keep("bach", "paint", "line-opacity", 0.55);
    // the big roads stay as soft painted lines from afar; up close the photo's own streets are the streets
    keep("strasse", "paint", "line-opacity", fade(13, 0.35, 15.5));
    keep("haupt", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 8, 0.7, 14, 0.4, 16.5, 0]);
    keep("ubahn", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 0.35]);
    lidsKeyed = null;
    for (const [id, h] of Object.entries(HOUSES)) {
      if (!map.getLayer(id)) continue;
      keep(id, "paint", "fill-extrusion-color", walls(h));
      const cap = id + "-dach";
      if (!map.getLayer(cap)) {
        const l = map.getLayer(id), order = map.getLayersOrder();
        // (the lid is opaque from its first zoom on: a key colour must not mix with what lies behind it)
        map.addLayer({ id: cap, type: "fill-extrusion", source: l.source, ...(l.sourceLayer ? { "source-layer": l.sourceLayer } : {}),
          minzoom: (l.minzoom || 0) + (id === "haus-3d" ? 0.6 : 0), ...(map.getFilter(id) ? { filter: map.getFilter(id) } : {}),
          paint: { "fill-extrusion-color": keyed(h), "fill-extrusion-height": ["+", h, 0.05], "fill-extrusion-base": ["max", 0, ["-", h, 0.5]],
                   "fill-extrusion-vertical-gradient": false } }, order[order.indexOf(id) + 1]);
      }
    }
    syncHouses();
  }
  // the lids follow their houses (Wien's own model swaps the tiles' houses out), and wear keys or sampled colours
  function syncHouses() {
    if (!on) return;
    const k = !low();
    for (const id of Object.keys(HOUSES)) {
      const cap = id + "-dach";
      if (!map.getLayer(id) || !map.getLayer(cap)) continue;
      const f = map.getFilter(id), vis = map.getLayoutProperty(id, "visibility") || "visible";
      if (JSON.stringify(map.getFilter(cap) ?? null) !== JSON.stringify(f ?? null)) map.setFilter(cap, f);
      if ((map.getLayoutProperty(cap, "visibility") || "visible") !== vis) map.setLayoutProperty(cap, "visibility", vis);
      if (lidsKeyed !== k) map.setPaintProperty(cap, "fill-extrusion-color", k ? keyed(HOUSES[id]) : sampled());
    }
    lidsKeyed = k;
    // the passes sit right under the route, the labels and the vehicles, also after the city's model came in
    const order = map.getLayersOrder(), rc = order.indexOf("route-casing");
    if (rc > 1 && (order[rc - 1] !== "mini-lens" || order[rc - 2] !== "mini-roof")) { map.moveLayer("mini-roof", "route-casing"); map.moveLayer("mini-lens", "route-casing"); }
  }
  // houses and the city's model arrive later (on demand): they get the same treatment
  const onStyle = () => {
    if (!on) return;
    if (Object.keys(HOUSES).some((id) => map.getLayer(id) && !map.getLayer(id + "-dach"))) restyle(); else syncHouses();
  };
  // in Wien the City's photo takes over close up, so basemap.at's tiles are not fetched under it as well
  const onMove = () => {
    if (!on || !map.getLayer("ortho")) return;
    onMoved();
    const c = map.getCenter(), wien = c.lng > WB[0] && c.lng < WB[2] && c.lat > WB[1] && c.lat < WB[3];
    map.setLayerZoomRange("ortho", 0, wien ? WIEN_FROM + 0.4 : 24);
    syncHouses();
  };

  function add() {
    if (!map.getSource("ortho")) {
      map.addSource("ortho", { type: "raster", tiles: [BASEMAP], tileSize: 256, maxzoom: 19, bounds: AT, attribution: "" });
      map.addSource("ortho-wien", { type: "raster", tiles: [WIEN], tileSize: 256, minzoom: 15, maxzoom: 21, bounds: WB, attribution: "" });
    }
    const before = map.getLayer("block") ? "block" : undefined;
    map.addLayer({ id: "ortho", type: "raster", source: "ortho", minzoom: 7.9, paint: { "raster-fade-duration": 150, "raster-resampling": "linear", "raster-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0, 9.5, 1] } }, before);
    map.addLayer({ id: "ortho-wien", type: "raster", source: "ortho-wien", minzoom: WIEN_FROM, paint: { "raster-fade-duration": 150 } }, before);
    map.addLayer(paintLayer, before);
    const top = map.getLayer("route-casing") ? "route-casing" : undefined;
    map.addLayer(roofLayer, top);
    map.addLayer(lensLayer, top);
    restyle();
    onMove();
    map.on("styledata", onStyle); map.on("moveend", onMove); map.on("idle", onIdle);
  }
  function remove() {
    map.off("styledata", onStyle); map.off("moveend", onMove); map.off("idle", onIdle);
    for (const id of ["mini-lens", "mini-roof", "mini-paint", "ortho-wien", "ortho", "haus-3d-dach", "haus-wien-dach"]) if (map.getLayer(id)) map.removeLayer(id);
    restore();
  }
  return {
    set(v) { if (v === on) return; on = v; if (v) add(); else remove(); map.triggerRepaint(); },
    get on() { return on; },
    lens: lensLayer.p,
    // (the power setting changed: lids and passes follow it)
    refresh() { if (on) { syncHouses(); map.triggerRepaint(); } },
  };
}
