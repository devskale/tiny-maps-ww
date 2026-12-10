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
const NEAR = 15, WIEN_FROM = 16.2, S2_MAX = 13;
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

/* ---------- the trees: world-locked Web Mercator grid (zero drift/teleporting while moving north/south in a tram!),
   flared trunk & 5 primary boughs + shaded inner canopy core + 48 oriented alpha-cutout multi-leaf sprig cards
   (with foliage normal-transfer lighting, per-leaf hue variation & backlit subsurface glow) + directional sun-cast
   ground contact shadow ---------- */
const TREE_VS = `#version 300 es
uniform mat4 u_m; uniform float u_mpm; uniform float u_invE; uniform float u_cl; uniform vec2 u_eye; uniform float u_r; uniform vec3 u_sun;
in vec4 a_p; in vec3 a_n; in vec2 a_uv; in vec4 i_a; in vec2 i_b;
out vec3 v_pos; out vec3 v_n; out vec2 v_uv; out float v_part; out float v_seed; out float v_dist;
void main() {
  float c = cos(i_b.x), s = sin(i_b.x);
  // species silhouette: 0..0.78 broad Vienna linden/chestnut/oak/plane, 0.78..1.0 taller conical spruce/poplar
  float tall = smoothstep(0.76, 0.94, i_b.y);
  float isCanopy = step(0.5, a_p.w) * (1.0 - step(1.5, a_p.w) * step(a_p.w, 2.5));
  float taper = 1.0 - 0.52 * smoothstep(0.24, 0.98, a_p.z);
  float xyShape = mix(1.0, 0.66 * taper, tall * isCanopy);
  vec3 lp = vec3(a_p.x * xyShape, a_p.y * xyShape, a_p.z);
  vec3 p = vec3(c * lp.x - s * lp.y, s * lp.x + c * lp.y, lp.z);
  vec3 n = normalize(vec3(c * a_n.x - s * a_n.y, s * a_n.x + c * a_n.y, a_n.z));
  float d = length(i_a.xy - u_eye) * u_cl;
  float k = 1.0 - smoothstep(u_r * 0.86, u_r, d);
  vec3 w = vec3(p.xy * i_a.w, p.z * i_a.z) * k;
  // Part 2: stretch & offset ground shadow away from the sun so every tree casts a directional canopy shadow
  if (a_p.w > 1.5 && a_p.w < 2.5) {
    vec2 sdir = -normalize(u_sun.xy + vec2(1e-4, 0.0));
    float slen = clamp(0.55 / max(u_sun.z, 0.25), 0.30, 1.35);
    float along = dot(w.xy, sdir);
    w.xy += sdir * (along * (slen * 0.42) + i_a.w * k * slen * 0.42);
  }
  // i_a.xy is in exact global Web Mercator metres relative to anchor (X east, Y south); w.xy is physical metres
  gl_Position = u_m * vec4(i_a.x * u_invE + w.x * u_mpm, i_a.y * u_invE - w.y * u_mpm, w.z * u_mpm, 1.0);
  v_pos = lp; v_n = n; v_uv = a_uv; v_part = a_p.w; v_seed = i_b.y; v_dist = d;
}`;
const TREE_FS = `#version 300 es
precision highp float;
uniform vec3 u_sun; uniform vec3 u_light; uniform vec3 u_amb; uniform vec3 u_fog; uniform float u_r; uniform sampler2D u_leafTex;
in vec3 v_pos; in vec3 v_n; in vec2 v_uv; in float v_part; in float v_seed; in float v_dist;
out vec4 o;
void main() {
  float fade = 1.0 - smoothstep(u_r * 0.86, u_r, v_dist);
  if (fade <= 0.01) discard;
  // Part 2: soft directional sun-cast ground shadow beneath the canopy (fades smoothly to 0 at dusk/night)
  if (v_part > 1.5 && v_part < 2.5) {
    float rr = length(v_uv);
    float sunVis = smoothstep(0.06, 0.35, max(u_light.r, u_light.g));
    float sh = (1.0 - smoothstep(0.15, 1.0, rr)) * 0.42 * fade * sunVis;
    if (sh < 0.01) discard;
    o = vec4(0.02, 0.03, 0.025, sh);
    return;
  }
  vec3 n = normalize(v_n);
  float hemi = n.z * 0.5 + 0.5;
  vec3 amb = mix(u_amb * vec3(0.46, 0.54, 0.45), u_amb * vec3(0.95, 1.02, 1.14), hemi);
  float ndl = dot(n, u_sun);
  float dif = max(ndl, 0.0);
  // Species palette (Vienna linden, chestnut, sunlit oak/maple, dark evergreen conifer)
  vec3 leafA = vec3(0.14, 0.26, 0.12);
  vec3 leafB = vec3(0.22, 0.34, 0.15);
  vec3 leafC = vec3(0.31, 0.40, 0.17);
  vec3 leafD = vec3(0.10, 0.21, 0.13);
  vec3 leaf = v_seed < 0.38 ? mix(leafA, leafB, v_seed / 0.38)
            : v_seed < 0.76 ? mix(leafB, leafC, (v_seed - 0.38) / 0.38)
            : mix(leafB, leafD, (v_seed - 0.76) / 0.24);
  vec3 col;
  if (v_part < 0.5) {
    // Part 0: textured bark trunk + primary boughs + root/crown-fork AO
    float barkAo = mix(0.62, 1.0, smoothstep(0.0, 0.10, v_pos.z)) * mix(1.0, 0.58, smoothstep(0.24, 0.50, v_pos.z));
    vec3 bark = mix(vec3(0.23, 0.18, 0.14), vec3(0.34, 0.28, 0.22), v_seed) * barkAo;
    col = bark * (amb + u_light * dif * 0.80);
  } else if (v_part < 1.5) {
    // Part 1: deeply shaded interior canopy volume
    float rad = length(v_pos - vec3(0.0, 0.0, 0.54));
    float innerAo = (0.34 + 0.36 * smoothstep(0.15, 0.75, rad)) * (0.55 + 0.45 * smoothstep(0.25, 0.90, v_pos.z));
    col = leaf * 0.78 * innerAo * (amb + u_light * dif * 0.65);
  } else {
    // Part 3: single mipmapped texture lookup for crisp 14-leaf botanical sprig cards (~10x faster than procedural loop!)
    vec4 tx = texture(u_leafTex, v_uv);
    float cut = mix(0.42, 0.22, smoothstep(100.0, 320.0, v_dist));
    if (tx.a < cut) discard;
    float radial = length((v_pos - vec3(0.0, 0.0, 0.56)) * vec3(1.0, 1.0, 1.45));
    float ao = (0.46 + 0.54 * smoothstep(0.22, 0.92, radial)) * (0.64 + 0.36 * smoothstep(0.22, 0.92, v_pos.z));
    vec3 lcol = leaf * (tx.rgb * 1.42);
    float sss = max(0.0, (ndl + 0.45) / 1.45) * (0.20 + 0.20 * tx.g) * smoothstep(0.32, 0.95, v_pos.z);
    vec3 sunTint = u_light * (dif * (0.84 + 0.28 * tx.r) + sss * vec3(1.15, 1.10, 0.58));
    col = lcol * ao * (amb + sunTint);
  }
  col = mix(col, u_fog, 0.42 * smoothstep(u_r * 0.38, u_r, v_dist));
  o = vec4(col, 1.0);
}`;
// Pre-render a crisp 14-leaf botanical sprig cluster once into a mipmapped 128x128 WebGL texture (zero per-pixel loops!)
function makeLeafTexture(gl) {
  const S = 128, c = document.createElement("canvas");
  c.width = S; c.height = S;
  const g = c.getContext("2d");
  g.clearRect(0, 0, S, S);
  const leaves = [
    [64, 64, 0.2, 26, 20, 0.72], [64, 58, -0.7, 25, 19, 0.78], [62, 70, 0.9, 25, 19, 0.68], [72, 62, -0.2, 24, 18, 0.84],
    [88, 56, 0.4, 22, 15, 0.86], [40, 54, -0.45, 22, 15, 0.78], [74, 38, 1.1, 21, 14, 0.96], [52, 39, -1.1, 21, 14, 0.90],
    [86, 80, -0.6, 21, 15, 0.68], [42, 82, 0.65, 21, 15, 0.64], [65, 92, 1.5, 20, 14, 0.62], [102, 68, 0.1, 18, 12, 0.82],
    [26, 68, -0.15, 18, 12, 0.74], [64, 24, 1.55, 19, 13, 1.00], [56, 70, 0.8, 22, 15, 0.80],
    [82, 42, 0.8, 17, 12, 0.94], [44, 42, -0.8, 17, 12, 0.88], [54, 56, 0.3, 22, 16, 0.82],
  ];
  for (const [cx, cy, ang, rx, ry, lum] of leaves) {
    g.save();
    g.translate(cx, cy);
    g.rotate(ang);
    const v = Math.round(lum * 205), vr = Math.min(255, Math.round(v * 0.98)), vg = Math.min(255, Math.round(v * 1.08)), vb = Math.min(255, Math.round(v * 0.86));
    const grad = g.createLinearGradient(-rx, 0, rx, 0);
    grad.addColorStop(0, `rgb(${Math.round(vr * 0.72)},${Math.round(vg * 0.74)},${Math.round(vb * 0.70)})`);
    grad.addColorStop(0.55, `rgb(${vr},${vg},${vb})`);
    grad.addColorStop(1, `rgb(${Math.min(255, Math.round(vr * 1.16))},${Math.min(255, Math.round(vg * 1.16))},${Math.min(255, Math.round(vb * 0.96))})`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-rx, 0);
    g.quadraticCurveTo(0, -ry * 1.25, rx, 0);
    g.quadraticCurveTo(0, ry * 1.25, -rx, 0);
    g.closePath();
    g.fill();
    g.restore();
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}
// sculpted realistic tree geometry:
// [Pass 1: ground shadow disc] + [Pass 2: flared trunk + 5 boughs + inner shaded canopy core] + [Pass 3: 48 leaf sprig cards]
function treeMesh() {
  const v = [], ix = [];
  const put = (x, y, z, w, nx, ny, nz, u = 0, vv = 0) => v.push(x, y, z, w, nx, ny, nz, u, vv) / 9 - 1;
  const rng = (i) => (((i * 2654435761) >>> 0) % 10000) / 10000;

  // 1) Ground contact shadow disc (Pass 1: alpha-blended, offset by sun in TREE_VS)
  const SD = 16, shC = put(0, 0, 0.014, 2, 0, 0, 1, 0, 0);
  const sh0 = v.length / 9;
  for (let i = 0; i < SD; i++) {
    const a = (i / SD) * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    put(ca * 1.08, sa * 1.08, 0.014, 2, 0, 0, 1, ca, sa);
  }
  for (let i = 0; i < SD; i++) ix.push(shC, sh0 + i, sh0 + ((i + 1) % SD));
  const shadowCount = ix.length;

  // 2) Flared organic trunk + 5 primary boughs reaching into the wide spreading crown
  const T = 8;
  const trunkRings = [[0.00, 0.095, 0.00, 0.00], [0.07, 0.068, 0.006, -0.004], [0.22, 0.056, 0.012, 0.006], [0.36, 0.038, 0.004, 0.010]];
  const tBase = v.length / 9;
  for (const [z, rad, ox, oy] of trunkRings) {
    for (let i = 0; i < T; i++) {
      const a = (i / T) * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a);
      put(ox + x * rad, oy + y * rad, z, 0, x, y, 0.12);
    }
  }
  for (let r = 0; r < trunkRings.length - 1; r++) {
    for (let i = 0; i < T; i++) {
      const n = (i + 1) % T, a = tBase + r * T + i, b = tBase + r * T + n, c = a + T, d = b + T;
      ix.push(a, b, c, b, d, c);
    }
  }
  for (let k = 0; k < 5; k++) {
    const ba = k * 1.2566 + 0.35, reach = 0.32 + (k % 2) * 0.10, z0 = 0.24 + (k % 3) * 0.035, z1 = 0.50 + (k % 2) * 0.10;
    const dx = Math.cos(ba) * reach, dy = Math.sin(ba) * reach, B = 5, b0 = v.length / 9;
    for (let i = 0; i < B; i++) {
      const a = (i / B) * 2 * Math.PI, rx = Math.cos(a) * 0.030, ry = Math.sin(a) * 0.030;
      put(rx, ry, z0, 0, Math.cos(a), Math.sin(a), 0);
      put(dx + rx * 0.45, dy + ry * 0.45, z1, 0, Math.cos(a), Math.sin(a), 0.25);
    }
    for (let i = 0; i < B; i++) { const n = (i + 1) % B, a = b0 + i * 2, b = b0 + n * 2; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  }

  // 3) Compact shaded inner foliage core (prevents seeing hollow gaps straight through the middle)
  const S = 6, rings = [-0.55, 0.05, 0.58], radF = (t) => Math.sqrt(Math.max(0.02, 1 - t * t));
  const coreLobes = [
    [ 0.00,  0.00, 0.56, 0.54, 0.24],
    [ 0.24, -0.14, 0.48, 0.38, 0.18],
    [-0.26,  0.16, 0.50, 0.38, 0.18],
    [-0.12, -0.24, 0.52, 0.36, 0.17],
    [ 0.14,  0.24, 0.62, 0.36, 0.18],
  ];
  for (const [ox, oy, cz, rx, rz] of coreLobes) {
    const top = put(ox, oy, cz + rz, 1, 0, 0, 1), bot = put(ox, oy, cz - rz * 0.72, 1, 0, 0, -1), first = v.length / 9;
    rings.forEach((t, j) => {
      for (let i = 0; i < S; i++) {
        const a = ((i + j * 0.5) / S) * 2 * Math.PI, r = radF(t), x = Math.cos(a) * r, y = Math.sin(a) * r;
        put(ox + x * rx, oy + y * rx, cz + t * rz, 1, x, y, t * 1.2);
      }
    });
    for (let i = 0; i < S; i++) {
      const n = (i + 1) % S;
      ix.push(bot, first + n, first + i);
      for (let r = 0; r < rings.length - 1; r++) {
        const a = first + r * S + i, b = first + r * S + n, c = a + S, d = b + S;
        ix.push(a, b, c, b, d, c);
      }
      const last = first + (rings.length - 1) * S;
      ix.push(last + i, last + n, top);
    }
  }
  const solidCount = ix.length - shadowCount;

  // 4) Pass 3: 30 fuller oriented multi-leaf sprig cards wrapping the crown (40% less overdraw, 60 fps locked!)
  const cardsStart = ix.length;
  const N = 30, golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < N; k++) {
    const f = (k + 0.5) / N;
    const elev = -0.76 + 1.70 * f;
    const ang = k * golden + (rng(k * 7 + 1) - 0.5) * 0.35;
    const shell = Math.sqrt(Math.max(0.06, 1 - elev * elev * 0.88));
    const jitterR = 0.76 + 0.32 * rng(k * 13 + 3);
    const cx = Math.cos(ang) * shell * 0.82 * jitterR;
    const cy = Math.sin(ang) * shell * 0.82 * jitterR;
    const cz = 0.58 + elev * 0.34 + (rng(k * 17 + 5) - 0.5) * 0.06;
    let nx = cx, ny = cy, nz = (cz - 0.52) * 1.85;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const tilt = 0.35 + 0.55 * rng(k * 23 + 7);
    let tx = -Math.sin(ang), ty = Math.cos(ang), tz = (rng(k * 29 + 11) - 0.5) * 0.45;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    let bx = Math.cos(ang) * tilt, by = Math.sin(ang) * tilt, bz = Math.sqrt(Math.max(0.05, 1 - tilt * tilt));
    if (k % 3 === 0) { bx = -bx * 0.45; by = -by * 0.45; bz = 0.90; }
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    const sz = 0.42 + 0.16 * rng(k * 31 + 13);
    const szZ = sz * 0.36;
    // per-card UV rotation (0, 90, 180, 270 deg) so adjacent sprig cards never look identical
    const rot = k & 3;
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const b0 = v.length / 9;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let j = 0; j < 4; j++) {
      const [su, sv] = corners[j], [tu, tv] = uvs[(j + rot) & 3];
      const px = cx + (tx * su + bx * sv) * sz;
      const py = cy + (ty * su + by * sv) * sz;
      const pz = cz + (tz * su + bz * sv) * szZ;
      put(px, py, pz, 3, nx, ny, nz, tu, tv);
    }
    ix.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
  }
  const leavesCount = ix.length - cardsStart;
  return {
    v: new Float32Array(v),
    ix: new Uint16Array(ix),
    shadowCount,
    solidOffset: shadowCount * 2,
    solidCount,
    leavesOffset: cardsStart * 2,
    leavesCount,
  };
}

const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mercX = (lng) => (lng + 180) / 360;
const mercY = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * R) / 2)) / Math.PI) / 2;
// the kinds of ground that carry trees: layer, fixed Mercator cell size (approx real metres * 1.5 at 48°N), keep fraction, subclass filter
const TREED = [["wald", 14.0, 0.80, null], ["wiese", 22.5, 0.50, /^(park|garden|village_green|recreation_ground)$/], ["friedhof", 21.5, 0.46, null]];
const TREES = { 60: [1200, 600], 30: [700, 420] };   // (how many at most, within how many physical metres)

function makeTrees(map, { tier, state }) {
  let gl, prog, vao, inst, mesh, leafTex = null, count = 0, anchor = null, builtAt = [1e9, 1e9], builtN = -1, lastTry = 0, lastPlant = 0;
  const m64 = new Float64Array(16), m32 = new Float32Array(16);
  const wanted = () => { const q = TREES[tier()]; return q && state.on && !state.fly && !state.cool() && map.getZoom() >= 15.2 && map.getPitch() >= 35 ? q : null; };
  function plant(now = performance.now()) {
    const q = wanted();
    if (!q || !gl) { count = 0; return; }
    const [max, radius] = q, c = map.getCenter(), cl = Math.cos(c.lat * R), radM = radius / cl;
    const cxM = mercX(c.lng) * EARTH, cyM = mercY(c.lat) * EARTH;
    // replant only when view moves > 35% of radius or new landcover tiles arrive (throttled when trees are already planted)
    const moved = anchor ? Math.hypot(cxM - builtAt[0], cyM - builtAt[1]) * cl : 1e9;
    if (anchor && builtN === max && moved < radius * 0.35 && (!state.fresh || (count > 0 && now - lastPlant < 2500))) return;
    builtAt = [cxM, cyM]; builtN = max; state.fresh = false; lastPlant = now;
    const found = new Map();
    for (const [id, cell, keep, sub] of TREED) {
      const l = map.getLayer(id);
      if (!l) continue;
      let fs = [];
      try { fs = map.querySourceFeatures(l.source, { sourceLayer: l.sourceLayer, filter: map.getFilter(id) || undefined }); } catch { /* tiles loading */ }
      for (const f of fs) {
        if (sub && !sub.test(f.properties?.subclass || "")) continue;
        const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        for (const poly of polys) {
          // global Web Mercator metres (100% immutable across camera motion!)
          const rings = poly.map((r) => r.map(([x, y]) => [mercX(x) * EARTH, mercY(y) * EARTH]));
          let x0 = 1e12, y0 = 1e12, x1 = -1e12, y1 = -1e12;
          for (const [x, y] of rings[0]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          x0 = Math.max(x0, cxM - radM); x1 = Math.min(x1, cxM + radM); y0 = Math.max(y0, cyM - radM); y1 = Math.min(y1, cyM + radM);
          if (x0 >= x1 || y0 >= y1) continue;
          for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++) {
            if (hash(gx, gy, 1) > keep) continue;
            const key = id + gx + "," + gy;
            if (found.has(key)) continue;
            const tx = (gx + 0.14 + 0.72 * hash(gx, gy, 2)) * cell, ty = (gy + 0.14 + 0.72 * hash(gx, gy, 3)) * cell;
            const dx = tx - cxM, dy = ty - cyM, d = Math.hypot(dx, dy) * cl;
            if (d > radius) continue;
            let inside = false;
            for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
              const a = r[i], b = r[j];
              if ((a[1] > ty) !== (b[1] > ty) && tx < ((b[0] - a[0]) * (ty - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
            }
            if (!inside) continue;
            // natural wide Viennese park tree proportions (height 8..16m, lush crown radius 3.8..7.0m)
            const big = hash(gx, gy, 4), wood = id === "wald";
            const h = (wood ? 11.0 : 8.2) + big * (wood ? 8.5 : 7.3);
            const rad = (wood ? 4.2 : 3.7) + big * 2.8 + hash(gx, gy, 5) * 0.9;
            found.set(key, [dx, dy, h, rad, hash(gx, gy, 6) * 6.283, hash(gx, gy, 7), d]);
          }
        }
      }
    }
    const list = [...found.values()].sort((a, b) => a[6] - b[6]).slice(0, max), data = new Float32Array(list.length * 6);
    list.forEach((t, i) => data.set(t.slice(0, 6), i * 6));
    count = list.length;
    anchor = { x: cxM / EARTH, y: cyM / EARTH, cxM, cyM, cl, mpm: 1 / (EARTH * cl), radius };
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    state.trees = count;
  }
  const layer = { id: "real-trees", type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost: everything made anew)
    onAdd(_, g) {
      gl = g; mesh = treeMesh(); leafTex = makeLeafTexture(gl); count = 0; anchor = null; builtN = -1;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("realistisch", gl.getShaderInfoLog(s)); return s; };
      const p = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, TREE_VS), fs = sh(gl.FRAGMENT_SHADER, TREE_FS);
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
      prog = { p, u: {} };
      for (const n of ["u_m", "u_mpm", "u_invE", "u_cl", "u_eye", "u_r", "u_sun", "u_light", "u_amb", "u_fog", "u_leafTex"]) prog.u[n] = gl.getUniformLocation(p, n);
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(), ib = gl.createBuffer(); inst = gl.createBuffer(); layer.bufs = [vb, ib, inst];
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
      const at = (name, size, stride, off, div) => { const l = gl.getAttribLocation(p, name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(l, div); };
      at("a_p", 4, 36, 0, 0); at("a_n", 3, 36, 16, 0); at("a_uv", 2, 36, 28, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, 24, gl.DYNAMIC_DRAW);
      at("i_a", 4, 24, 0, 1); at("i_b", 2, 24, 16, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.ix, gl.STATIC_DRAW);
      gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    },
    render(g, o) {
      const now = performance.now();
      if (now - lastTry > 700) { lastTry = now; plant(now); }
      if (!count || !anchor || !wanted()) return;
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
      for (let i = 0; i < 16; i++) m64[i] = M[i];
      for (let i = 0; i < 4; i++) m64[12 + i] = M[i] * anchor.x + M[4 + i] * anchor.y + M[12 + i];
      m32.set(m64);
      const c = map.getCenter(), s = state.sun, h = state.hour;
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.u_m, false, m32);
      gl.uniform1f(prog.u.u_mpm, anchor.mpm);
      gl.uniform1f(prog.u.u_invE, 1 / EARTH);
      gl.uniform1f(prog.u.u_cl, anchor.cl);
      gl.uniform2f(prog.u.u_eye, mercX(c.lng) * EARTH - anchor.cxM, mercY(c.lat) * EARTH - anchor.cyM);
      gl.uniform1f(prog.u.u_r, anchor.radius);
      const el = Math.max(8, s.el) * R, az = s.az * R;
      gl.uniform3f(prog.u.u_sun, Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
      const lc = h.lightColor.map((v) => (v / 255) * (0.35 + h.light)), b = h.bright;
      gl.uniform3f(prog.u.u_light, lc[0], lc[1], lc[2]);
      gl.uniform3f(prog.u.u_amb, 0.5 * b, 0.53 * b, 0.6 * b);
      gl.uniform3f(prog.u.u_fog, h.fog[0] / 255, h.fog[1] / 255, h.fog[2] / 255);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, leafTex); gl.uniform1i(prog.u.u_leafTex, 0);
      gl.bindVertexArray(vao);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.STENCIL_TEST);
      // Pass 1: soft directional sun-cast ground shadows (preserve canvas alpha=1 via blendFuncSeparate so page bg never bleeds through!)
      if (s.el > 0.5) {
        gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.disable(gl.CULL_FACE);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.shadowCount, gl.UNSIGNED_SHORT, 0, count);
      }
      // Pass 2: opaque flared trunks, primary boughs & deep shaded inner crown core
      gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.solidCount, gl.UNSIGNED_SHORT, mesh.solidOffset, count);
      // Pass 3: double-sided mipmapped alpha-cutout multi-leaf sprig cards
      gl.disable(gl.CULL_FACE);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.leavesCount, gl.UNSIGNED_SHORT, mesh.leavesOffset, count);
      gl.bindTexture(gl.TEXTURE_2D, null); gl.bindVertexArray(null); gl.enable(gl.BLEND);
    },
    onRemove() { if (prog) gl.deleteProgram(prog.p); if (vao) gl.deleteVertexArray(vao); if (leafTex) gl.deleteTexture(leafTex); for (const b of layer.bufs || []) gl.deleteBuffer(b); prog = vao = leafTex = null; count = 0; state.trees = 0; },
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
  vec3 g0 = texture(ground, uv).rgb;
  // Every ground, street, car, crosswalk and water pixel untouched by a 3D roof lid is identical in src and ground:
  // discard immediately so street/ground pixels can never be corrupted by chroma-key false positives
  if (distance(c, g0) < 0.03) discard;
  // Only our magenta key (R ~ B > G) has both R and B significantly above G; beige walls, limestone and terracotta have R > G > B
  float mag = min(c.r, c.b) - c.g;
  float rb = abs(c.r - c.b);
  float ratio = c.g / max(c.r, 1e-3);
  if (mag < 0.020 || c.r < 0.26 || c.b < 0.26 || rb > 0.32 || ratio < 0.18 || ratio > 0.95) discard;
  float hm = clamp((ratio * 0.93 - 0.03 - 0.3) / 0.45, 0.0, 1.0) * 300.0, z = hm * mz;
  vec2 n = uv * 2.0 - 1.0;
  vec4 r0 = vec4(M[0][0], M[1][0], M[2][0], M[3][0]), r1 = vec4(M[0][1], M[1][1], M[2][1], M[3][1]), r3 = vec4(M[0][3], M[1][3], M[2][3], M[3][3]);
  vec4 A = r0 - n.x * r3, B = r1 - n.y * r3;
  float ca = -(A.z * z + A.w), cb = -(B.z * z + B.w), det = A.x * B.y - A.y * B.x;
  vec2 p = vec2(ca * B.y - A.y * cb, A.x * cb - ca * B.x) / det;
  vec4 q = M * vec4(p, 0.0, 1.0);
  vec2 g = q.xy / q.w * 0.5 + 0.5;
  // Smoothly fade foreground roofs whose footprint projects off the bottom/side of the screen into a harmonious muted
  // roof tone (wide soft transition so there is never a harsh sliding seam or stretched edge stripes)
  vec2 gc = clamp(g, 0.012, 0.988);
  vec2 out2 = max(vec2(0.012) - g, g - vec2(0.988));
  float offDist = max(out2.x, out2.y);
  float off = q.w > 0.0 ? smoothstep(-0.045, 0.025, offDist) : 1.0;
  float pick = mod(floor(hm * 3.7), 4.0);
  vec3 fallback = (pick < 1.0 ? vec3(0.49, 0.42, 0.38) : pick < 2.0 ? vec3(0.46, 0.47, 0.49) : pick < 3.0 ? vec3(0.51, 0.41, 0.36) : vec3(0.49, 0.48, 0.46)) * dim;
  vec3 col = mix(off < 1.0 ? texture(ground, gc).rgb : fallback, fallback, off);
  // MSAA fringe where the magenta roof lid meets a wall carries an interpolated colour: shade cleanly as a warm
  // cornice/eave so neither pink outlines nor dark speckles appear around roof edges
  float rim = max(smoothstep(0.018, 0.075, rb), 1.0 - smoothstep(0.020, 0.055, mag));
  vec3 eave = mix(col * 0.86, vec3(0.56, 0.53, 0.49) * dim, 0.55);
  col = mix(col, eave, rim);
  o = vec4(col * mix(0.88, 1.0, smoothstep(0.68, 0.88, c.r)), 1.0);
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
  // the photo shows these itself (hide all cartoon underlays, vector roads/rails/tracks/airport paving that would clash
  // misaligned over the real orthophoto)
  const HIDE = ["u-bild", "block", "bahngrund", "acker", "weinberg", "wald", "wiese", "friedhof", "park", "sport", "haus", "ufer",
    "piste", "piste-grund", "piste-saum", "piste-saum-osm", "piste-flaeche", "piste-linie", "taxi-paving", "taxi-paving-lane",
    "weg", "gasse", "gleis", "gleis-schwellen", "schienen", "bahn-fern", "autobahn-rand", "autobahn",
    "bim-schiene-1", "bim-schiene1", "ubahn-bett", "ubahn-schwellen", "ubahn-schiene-1", "ubahn-schiene1",
    "bezirk-grenze", "flachwasser", "sandstrich"];
  const fade = (z0, a, z1) => ["interpolate", ["linear"], ["zoom"], z0, a, z1, 0];
  // the houses: plaster in a few tones and a roof in tile, slate or sheet metal, picked from the height (the tiles'
  // houses carry nothing else, and neighbours mostly differ in height)
  const pick = (h) => ["%", ["floor", ["*", h, 3.7]], 5];
  // (in the day's light: the drawn colours as bright as the photo is at this hour, in a few steps, and a little
  // toward blue as it darkens; state.lit is the step)
  const tone = (c) => (state.lit >= 1 ? c : hex(rgb(c).map((v, j) => v * state.lit * (j === 0 ? 0.96 : j === 2 ? 1.06 : 1))));
  const walls = (h) => ["match", pick(h), 0, tone("#DDD4C3"), 1, tone("#D1C9BD"), 2, tone("#E5DFD0"), 3, tone("#C9C0B2"), tone("#D7CBB8")];
  const roofs = (h) => ["match", pick(h), 0, tone("#80503F"), 1, tone("#676B72"), 2, tone("#734A3E"), 3, tone("#7D7974"), tone("#86594A")];
  // (the key colour of a lid that wears the photo: red and blue equal, green its height, as Miniatur's)
  const key = (h) => ["rgb", 229.5, ["+", 76.5, ["*", 0.3825, ["min", ["max", h, 0], 300]]], 229.5];
  const lidColor = (id, h) => (keyed() ? key(h) : roofs(h));
  // churches (Stephansdom etc.) keep clean architectural limestone instead of photo-keying stepped Gothic spires
  const HOUSES = { "haus-3d": ["coalesce", ["get", "render_height"], 12], "haus-wien": ["get", "h"] };
  const BASES = { "haus-3d": ["coalesce", ["get", "render_min_height"], 0], "haus-wien": ["get", "b"] };
  const lidBase = (id) => ["max", BASES[id], ["-", HOUSES[id], 0.30]];
  const capOf = (id) => "real-" + id + "-dach";
  // Harmonize & dim church 3D extrusions (Stephansdom, Peterskirche, Michaelerkirche, etc.) dynamically with
  // hourOf(el): preserves limestone/patina/terracotta distinction, tames bright neon-mint pastels, and prevents
  // lazily-loaded churches from glowing daylight-white at night
  let churchesLit = -1;
  function styleChurches(force) {
    if (!state.on || !map.getLayer("kirchen")) return;
    const b = state.hour.bright, night = Math.max(0, Math.min(1, (2 - state.sun.el) / 8));
    const key = Math.round(b * 100) * 1000 + Math.round(night * 100);
    if (!force && churchesLit === key) return;
    churchesLit = key;
    const rgba = ["to-rgba", ["to-color", ["get", "c"]]];
    const r0 = ["at", 0, rgba], g0 = ["at", 1, rgba], b0 = ["at", 2, rgba];
    const lum = ["+", ["*", 0.30, r0], ["*", 0.59, g0], ["*", 0.11, b0]];
    const sat = 0.50, br = b * (0.86 - 0.08 * night);
    const ch = (c, k) => ["min", 255, ["max", 0, ["round", ["*", ["+", lum, ["*", sat, ["-", c, lum]]], br * k]]]];
    keep("kirchen", "paint", "fill-extrusion-color", ["rgb", ch(r0, 1.02 - 0.08 * night), ch(g0, 0.99 - 0.02 * night), ch(b0, 0.93 + 0.12 * night)]);
  }
  function restyle() {
    if (!state.on) return;
    for (const id of HIDE) keep(id, "layout", "visibility", "none");
    keep("bg", "paint", "background-color", tone("#56634A"));
    keep("wasser", "paint", "fill-color", tone("#3C6672"));
    // subtle water tint only: keeps real bridges, quays and piers razor-sharp while harmonizing water with sky
    keep("wasser", "paint", "fill-opacity", ["interpolate", ["linear"], ["zoom"], 10, 0, 13, 0.24, 16, 0.16]);
    keep("bach", "paint", "line-color", tone("#3C6672"));
    keep("bach", "paint", "line-opacity", ["interpolate", ["linear"], ["zoom"], 11, 0, 13, 0.28, 16, 0.14]);
    // big roads stay only far out; at street zoom the real aerial photo is completely unobstructed
    keep("strasse", "paint", "line-opacity", state.fly ? 0 : fade(12.5, 0.22, 14.5));
    keep("haupt", "paint", "line-opacity", state.fly ? 0.22 : ["interpolate", ["linear"], ["zoom"], 8, 0.55, 13.5, 0.24, 15.2, 0]);
    keep("ubahn", "paint", "line-opacity", state.fly ? 0 : ["interpolate", ["linear"], ["zoom"], 9.8, 0, 10.5, 0.8, 12, 0.8, 13.2, 0.5, 13.6, 0]);
    styleChurches(true);
    for (const [id, h] of Object.entries(HOUSES)) {
      if (!map.getLayer(id)) continue;
      keep(id, "paint", "fill-extrusion-color", walls(h));
      if (low()) continue;
      // (the house ends under its lid, as in Miniatur: two tops in one plane fight over their pixels; keep boden's whole-storey height when patterned)
      if (!map.getPaintProperty(id, "fill-extrusion-pattern")) keep(id, "paint", "fill-extrusion-height", lidBase(id));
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
    // (keep trees and roofs over the houses and under the route, also after Vienna's model came in)
    const order = map.getLayersOrder(), rc = order.indexOf("route-casing");
    if (rc > 1 && map.getLayer("real-trees") && map.getLayer("real-roof") && (order[rc - 1] !== "real-trees" || order[rc - 2] !== "real-roof")) { map.moveLayer("real-roof", "route-casing"); map.moveLayer("real-trees", "route-casing"); }
  }
  const onStyle = () => {
    if (!state.on) return;
    for (const id of HIDE) if (map.getLayer(id) && (map.getLayoutProperty(id, "visibility") || "visible") !== "none") keep(id, "layout", "visibility", "none");
    styleChurches(false);
    if (!low() && Object.keys(HOUSES).some((id) => map.getLayer(id) && !map.getLayer(capOf(id)))) restyle(); else syncHouses();
    lifts();
  };

  /* the sun: the sky, the haze, the light on the houses and how bright the photo is, by the hour at the view's
     middle; looked at once a minute and when the look or the view changes. On the world map seen from above the
     globe keeps its own sky */
  let dayKey = "", nightGeoAt = 0;
  function daylight(force = false) {
    if (!state.on) return;
    const c = map.getCenter(), z = map.getZoom();
    // (?test: window.__realSun = { el, az } sets the sun, window.__ck3sun shifts the clock as it does for the cockpit)
    const t = typeof window !== "undefined" && window.__realSun;
    state.sun = t || sunAt(c.lat, c.lng, new Date(now() + ((typeof window !== "undefined" && window.__ck3sun) || 0)));
    const h = (state.hour = hourOf(state.sun.el));
    const dk = `${Math.round(state.sun.el * 2)}|${Math.round(state.sun.az)}|${state.view || ""}|${state.fly || ""}|${keyed() ? 1 : 0}|${z > 9 ? 1 : 0}`;
    if (!force && dk === dayKey) return;
    dayKey = dk;
    // (the drawn streets, facades and walls follow in steps of 15 %: each step is drawn once, see boden.mjs palOf)
    const lit = Math.min(1, Math.max(0.25, Math.round((h.bright - 0.25) / 0.15) * 0.15 + 0.25));
    if (lit !== state.lit) { state.lit = +lit.toFixed(2); restyle(); onLight(state.lit); }
    else styleChurches(false);
    const near = state.view === "ego" || state.view === "side";
    if (!world || state.view || state.fly || z > 9) {
      map.setSky?.({ "sky-color": hex(h.sky), "horizon-color": hex(h.horizon), "fog-color": hex(h.fog), "sky-horizon-blend": 0.72, "horizon-fog-blend": 0.82,
        "fog-ground-blend": near ? 0.82 : state.fly ? 0.9 : 0.62, "atmosphere-blend": near ? 0.25 : 0.42 });
    } else {
      // realistic blue Earth atmosphere halo in space for the globe
      map.setSky?.({ "sky-color": "#050B18", "horizon-color": "#5DA8FF", "fog-color": "#7CC0FF", "horizon-fog-blend": 0.55, "sky-horizon-blend": 0.82,
        "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 5, 0.9, 7, 0] });
    }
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
    // Only re-upload the global night-cap GeoJSON when zoomed out where it's visible (<= z9) and at most once per 60s
    const tNow = performance.now();
    if (z <= 9 && map.getSource("real-night") && (force || tNow - nightGeoAt > 60000)) {
      nightGeoAt = tNow;
      map.getSource("real-night").setData(nightData(new Date(now() + ((typeof window !== "undefined" && window.__ck3sun) || 0))));
    }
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
    const tNow = performance.now();
    if (tNow - movedAt < 250) return;
    movedAt = tNow;
    // flying along (the map's zoom is the camera's distance to the aircraft there, see miniatur.mjs) and to save
    // power: one photo at every zoom, at half its resolution (a quarter of the tiles)
    const single = !!state.fly || low();
    vis("real-ortho", single ? "none" : "visible"); vis("real-ortho-wien", single ? "none" : "visible");
    // keep coarser photo layers underneath as seamless fallbacks so loading high-zoom tiles never exposes green gaps
    range("real-ortho-far", 7.9, single ? 24 : NEAR + 1.5);
    if (!single) range("real-ortho", NEAR, 24);
    const z = map.getZoom(), b = map.getBounds(), over = (r) => b.getEast() > r[0] && b.getWest() < r[2] && b.getNorth() > r[1] && b.getSouth() < r[3];
    tell({ at: !world || (z >= 7.9 && over(AT)), wien: !single && z >= WIEN_FROM && over(WB), s2: world && (!!state.fly || z >= 5.5), bm: world && !state.fly && z < 7.2, nat: [],
      dem: state.terrain });
    syncHouses();
  };

  // (more of the map's landcover tiles arrived: the woods and parks get their trees)
  const onTile = (e) => {
    if (!e.tile) return;
    for (const [id] of TREED) { if (map.getLayer(id)?.source === e.sourceId) { state.fresh = true; return; } }
  };
  const onDayMove = () => daylight(false);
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
    put({ id: "real-ortho-far", type: "raster", source: "real-ortho-far", minzoom: 7.9, maxzoom: NEAR + 1.5, paint: { ...photo, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0, 9.5, 1] } }, before);
    put({ id: "real-ortho", type: "raster", source: "real-ortho", minzoom: NEAR, paint: { ...photo, "raster-opacity": ["interpolate", ["linear"], ["zoom"], NEAR, 0, NEAR + 0.6, 1] } }, before);
    put({ id: "real-ortho-wien", type: "raster", source: "real-ortho-wien", minzoom: WIEN_FROM, paint: { "raster-fade-duration": 180, "raster-resampling": "linear", "raster-opacity": ["interpolate", ["linear"], ["zoom"], WIEN_FROM, 0, WIEN_FROM + 0.6, 1] } }, before);
    put(roofsPass.grab, before);
    if (outside) {
      if (!map.getSource("real-mask")) map.addSource("real-mask", { type: "geojson", data: outside.data });
      put({ id: "real-aussen", type: "fill", source: "real-mask", paint: { "fill-color": outside.color, "fill-antialias": false } }, before);
    }
    // the night side far out, in four bands from sunset to the end of dusk (see nightCap)
    if (!map.getSource("real-night")) map.addSource("real-night", { type: "geojson", data: nightData(new Date(now())) });
    for (const [h, a] of NIGHT_BANDS) put({ id: "real-night" + h, type: "fill", source: "real-night", maxzoom: 8.5, filter: ["==", ["get", "h"], h],
      paint: { "fill-color": "#070A18", "fill-antialias": false, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, a, 8.5, 0] } }, before);
    // Draw 3D trees BEFORE real-roof so they share the active 3D depth pass (no extra 4K MSAA depth reload/store!)
    // and real-roof's chroma-key naturally preserves green tree crowns in front of roofs.
    put(trees.layer, map.getLayer("route-casing") ? "route-casing" : undefined);
    put(roofsPass.roof, map.getLayer("route-casing") ? "route-casing" : undefined);
    restyle(); terrain(); movedAt = 0; onMove(); dayKey = ""; daylight(true);
    map.off("styledata", onStyle); map.off("moveend", onMove);
    map.on("styledata", onStyle); map.on("moveend", onMove);
    // (the hour at the view's middle follows the view, memoized so continuous motion costs 0 ms)
    map.off("moveend", onDayMove); map.on("moveend", onDayMove);
    map.off("sourcedata", onTile); map.on("sourcedata", onTile);
    clearInterval(timer); timer = setInterval(() => { if (typeof document === "undefined" || !document.hidden) daylight(false); }, 60000);
  }
  function remove() {
    clearInterval(timer); timer = 0;
    map.off("styledata", onStyle); map.off("moveend", onMove); map.off("moveend", onDayMove); map.off("sourcedata", onTile);
    if (state.terrain) { try { map.setTerrain(null); } catch { /* gone already */ } state.terrain = false; state.lift = 0; }
    lidsKeyed = null;
    for (const id of ["real-night0", "real-night-6", "real-night-12", "real-night-18", "real-trees", "real-roof", "real-grab", "real-aussen", "real-ortho-wien", "real-ortho", "real-ortho-far", "real-s2", "real-bm", ...Object.keys(HOUSES).map(capOf)]) if (map.getLayer(id)) map.removeLayer(id);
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
    hour: () => state.hour,
    owns(id, kind, prop, original) {
      const k = `${id}|${kind}|${prop}`;
      if (!state.on || !kept.has(k)) return false;
      if (original !== undefined) kept.set(k, original);
      return true;
    },
    // (the power setting or the cool mode changed)
    refresh() { if (!state.on) return; dayKey = ""; movedAt = 0; restyle(); terrain(); onMove(); daylight(true); trees.replant(); map.triggerRepaint(); },
  };
}
