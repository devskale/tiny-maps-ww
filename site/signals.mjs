// Traffic lights (and the fixed speed cameras, with their own picture), drawn by the map's own GPU pass instead of as map symbols: a symbol is always painted over the houses,
// so on a tilted map a light behind a block showed through it. Here each light is its picture standing upright at its
// place on the street, at that place's depth: a house in front hides it, or the part of it the house covers.
// Lights too close together on screen show one, the same one every frame (fixed order, no flicker while panning).

// metres: the picture's real height (from its foot to its top). From above it keeps the size sizeOf gives (a few
// pixels more than real far out, so it is still seen); in the low, steep driver's view (pitch past the map's usual 62)
// each one takes its real height at its own distance instead, so a light reads as street furniture next to the houses
// (a light 3.5 m, a house 15 to 25 m), never smaller than a few pixels. Close by never larger than from above (the
// lights stand on the street's middle line, where the camera rides through them): they fade out as they come within
// a few metres, instead of filling the screen
export function startSignals(map, maplibregl, points, image, { beforeId, from = 15.3, id = "ampeln", size: sizeOf = null, ratio = 2, metres = 3.5 }) {
  const R = Math.PI / 180;
  // places once in map units; a grid of 0.01 degrees to take only those near the view
  const cell = 0.01, grid = new Map();
  points.forEach(([x, y], i) => {
    const m = maplibregl.MercatorCoordinate.fromLngLat([x, y], 0), k = Math.floor(x / cell) + ":" + Math.floor(y / cell);
    (grid.get(k) || grid.set(k, []).get(k)).push([i, m.x, m.y]);
  });
  let gl = null, prog = null, buf = null, idx = null, tex = null;
  const W = image.width / ratio, H = image.height / ratio;   // the picture is drawn at (ratio) times its size in CSS pixels
  // The lights to draw are worked out again only when the view changed, and while the map moves at most every 100 ms
  // (then with a margin of a quarter view around it, so lights coming in at an edge are there already). In between
  // a frame only sets the matrix and draws: the lights' places are kept relative to a fixed point (o), the view's
  // middle when they were worked out, and their size on screen comes as a number per frame. Before, every frame
  // walked the grid, sorted, projected and uploaded all of it again, for both layers (lights and speed cameras)
  let cw = 0, ch = 0;   // (the canvas in CSS pixels, read once and on every resize: reading it in a frame makes the browser lay out)
  const measure = () => { const cv = map.getCanvas(); cw = cv.clientWidth; ch = cv.clientHeight; };
  let ox = 0, oy = 0, count = 0, builtAt = -1e9, bz = NaN, bb = NaN, bp = NaN, bcx = NaN, bcy = NaN, bw = 0, bh = 0, stale = true;
  let verts = new Float32Array(256 * 24), ids = new Uint16Array(256 * 6);
  const taken = new Map(), m64 = new Float64Array(16), m32 = new Float32Array(16);
  const mx = (lng) => (180 + lng) / 360, my = (lat) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
  map.on("resize", () => { measure(); stale = true; });
  // once more as it is now when the camera stops, always: the last rebuild while moving had a margin and may be up to
  // 100 ms old, and the last moving frame may have been within the tolerance above (not held back by the 100 ms either,
  // should the next ease start in the same frame)
  map.on("moveend", () => { stale = true; builtAt = -1e9; if (map.getLayer(id)) map.triggerRepaint(); });
  // (how far towards real size: 0 up to the map's usual tilt, 1 in the driver's view)
  const povOf = (pitch) => Math.min(1, Math.max(0, (pitch - 62) / 14));
  // the picture's height on screen in CSS pixels, held between lo and hi (from above both the same, as sizeOf says),
  // and its real height in the map's units
  let lo = 0, hi = 0, hz = 0;
  function rebuild(M, z, w, h, moving) {
    const c = map.getCenter();
    ox = mx(c.lng); oy = my(c.lat);
    // the matrix with the fixed point folded in, in double precision (no shiver while the map moves)
    for (let i = 0; i < 16; i++) m64[i] = M[i];
    for (let i = 0; i < 4; i++) m64[12 + i] = M[i] * ox + M[4 + i] * oy + M[12 + i];
    const m = m64, b = map.getBounds();
    const padX = moving ? (b.getEast() - b.getWest()) / 4 : 0, padY = moving ? (b.getNorth() - b.getSouth()) / 4 : 0;
    const marginX = moving ? cw / 4 : 0, marginY = moving ? ch / 4 : 0;
    const near = [];
    for (let gx = Math.floor((b.getWest() - padX) / cell); gx <= Math.floor((b.getEast() + padX) / cell); gx++)
      for (let gy = Math.floor((b.getSouth() - padY) / cell); gy <= Math.floor((b.getNorth() + padY) / cell); gy++) {
        const l = grid.get(gx + ":" + gy); if (l) for (const p of l) near.push(p);
      }
    near.sort((a, b2) => a[0] - b2[0]);
    // (in the driver's view the nearest first: there a near one is large and a far one small, and a far one that came
    // first in the list took the room of the light right ahead)
    if (lo !== hi) {
      const depth = (p) => m[3] * (p[1] - ox) + m[7] * (p[2] - oy) + m[15];
      for (const p of near) p[3] = depth(p);
      near.sort((a, b2) => a[3] - b2[3] || a[0] - b2[0]);
    }
    taken.clear();
    let n = 0;
    for (const [, px, py] of near) {
      const x = px - ox, y = py - oy;
      const cx = m[0] * x + m[4] * y + m[12], cy = m[1] * x + m[5] * y + m[13], cwv = m[3] * x + m[7] * y + m[15];
      if (cwv <= 0) continue;
      const sx = (cx / cwv * 0.5 + 0.5) * cw, sy = (0.5 - cy / cwv * 0.5) * ch;
      // (its height here as the vertex shader works it out, for the room it takes)
      if (lo !== hi) {
        const tw = cwv + m[11] * hz, ty = cy + m[9] * hz, real = tw > 0 ? (ty / tw - cy / cwv) * 0.5 * ch : hi;
        h = Math.min(hi, Math.max(lo, real)); w = h * W / H;
      }
      if (sx < -w - marginX || sx > cw + w + marginX || sy < -marginY || sy > ch + h + marginY) continue;
      // the box it takes on screen, one pixel apart from the others (looked up in a grid of 32 px cells)
      const bx0 = sx - w / 2 - 1, bx1 = sx + w / 2 + 1, by0 = sy - h - 1, by1 = sy + 1;
      const gx0 = Math.floor(bx0 / 32), gx1 = Math.floor(bx1 / 32), gy0 = Math.floor(by0 / 32), gy1 = Math.floor(by1 / 32);
      let hit = false;
      for (let gx = gx0; gx <= gx1 && !hit; gx++) for (let gy = gy0; gy <= gy1 && !hit; gy++)
        for (const t of taken.get(gx * 65536 + gy) || []) if (bx0 < t[2] && bx1 > t[0] && by0 < t[3] && by1 > t[1]) { hit = true; break; }
      if (hit) continue;
      const box = [bx0, by0, bx1, by1];
      for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) { const k = gx * 65536 + gy; (taken.get(k) || taken.set(k, []).get(k)).push(box); }
      if ((n + 1) * 24 > verts.length) { const v = new Float32Array(verts.length * 2); v.set(verts); verts = v; const ix = new Uint16Array(ids.length * 2); ix.set(ids); ids = ix; }
      // four corners: its place, its corner around the foot (in parts of its size, see u_wh) and the picture's corner
      let i = n * 24;
      for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 0]]) { verts[i] = x; verts[i + 1] = y; verts[i + 2] = u - 0.5; verts[i + 3] = 1 - v; verts[i + 4] = u; verts[i + 5] = v; i += 6; }
      const a = n * 4, j = n * 6;
      ids[j] = a; ids[j + 1] = a + 1; ids[j + 2] = a + 2; ids[j + 3] = a; ids[j + 4] = a + 2; ids[j + 5] = a + 3;
      n++;
      if (n >= 600) break;
    }
    count = n;
    if (count) {
      gl.bindVertexArray?.(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, count * 24), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ids.subarray(0, count * 6), gl.DYNAMIC_DRAW);
    }
  }
  const layer = {
    id, type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost, see app.js: everything made anew, the lights uploaded again)
    onAdd(_, g) {
      gl = g; stale = true; count = 0;
      prog = program(gl, VS, FS);
      buf = gl.createBuffer(); idx = gl.createBuffer();
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      // (smaller than drawn far out: from its own smaller copies, so it does not shimmer)
      let mip = false;
      try { gl.generateMipmap(gl.TEXTURE_2D); mip = true; } catch {}
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
    render(g, o) {
      const z = map.getZoom();
      if (z < from) return;
      if (!cw) measure();
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
      const size = sizeOf ? sizeOf(z) : z < 17 ? 0.8 + (z - 15.3) / 1.7 * 0.35 : Math.min(1.5, 1.15 + (z - 17) / 2 * 0.35);
      const pov = povOf(map.getPitch());
      lo = H * size + (H * 0.3 - H * size) * pov; hi = H * size;
      hz = metres / (40075016.686 * Math.cos(map.getCenter().lat * Math.PI / 180));
      const w = W * size, h = H * size;
      // worked out again when the view changed (moved by half a pixel, zoomed, turned, tilted), while moving at most
      // every 100 ms
      const c = map.getCenter(), cx = mx(c.lng), cy = my(c.lat), ws = 512 * 2 ** z, now = performance.now();
      const changed = stale || Math.abs(z - bz) > 0.001 || Math.hypot((cx - bcx) * ws, (cy - bcy) * ws) > 0.5
        || Math.abs(map.getBearing() - bb) > 0.01 || Math.abs(map.getPitch() - bp) > 0.01 || Math.abs(w - bw) > 0.5 || Math.abs(h - bh) > 0.5;
      if (changed) {
        const moving = map.isMoving();
        if (!moving || now - builtAt >= 100) {
          rebuild(M, z, w, h, moving);
          builtAt = now; bz = z; bcx = cx; bcy = cy; bb = map.getBearing(); bp = map.getPitch(); bw = w; bh = h; stale = false;
        } else stale = true;
      }
      if (!count) return;
      for (let i = 0; i < 16; i++) m64[i] = M[i];
      for (let i = 0; i < 4; i++) m64[12 + i] = M[i] * ox + M[4 + i] * oy + M[12 + i];
      m32.set(m64);
      gl.bindVertexArray?.(null);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.u_matrix, false, m32);
      gl.uniform2f(prog.u.u_px, 2 / cw, 2 / ch);
      gl.uniform2f(prog.u.u_lim, lo, hi); gl.uniform1f(prog.u.u_near, pov); gl.uniform1f(prog.u.u_hz, hz); gl.uniform1f(prog.u.u_aspect, W / H);
      gl.uniform1f(prog.u.u_alpha, Math.min(1, (z - from) / 0.5));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u.u_tex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
      const a = (name, size, off) => { const l = prog.a[name]; if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 24, off * 4); } };
      a("a_pos", 2, 0); a("a_off", 2, 2); a("a_uv", 2, 4);
      // tested against the houses' depth, writing none itself (the clear corners of one picture hide nothing)
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, 0);
    },
    onRemove() {
      if (prog) gl.deleteProgram(prog.p);
      for (const b of [buf, idx]) if (b) gl.deleteBuffer(b);
      if (tex) gl.deleteTexture(tex);
      prog = buf = idx = tex = null; count = 0;
    },
  };
  map.addLayer(layer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  // (below its zoom the map skips the layer altogether)
  map.setLayerZoomRange(id, from, 24);
  return layer;
}

const VS = `#version 300 es
uniform mat4 u_matrix; uniform vec2 u_px; uniform vec2 u_lim; uniform float u_hz; uniform float u_aspect; uniform float u_near;
in vec2 a_pos; in vec2 a_off; in vec2 a_uv; out vec2 v_uv; out float v_fade;
void main() {
  vec4 p = u_matrix * vec4(a_pos, 0.0, 1.0);
  // its real height on screen here: the foot and a point its height above it, projected (u_hz: that height in the
  // map's units), held between u_lim (from above both the same: the size from sizeOf, in CSS pixels)
  vec4 q = u_matrix * vec4(a_pos, u_hz, 1.0);
  float hp = q.w > 0.0 && p.w > 0.0 ? (q.y / q.w - p.y / p.w) / u_px.y : u_lim.y;
  // (in the driver's view one right ahead, its real height three to five times the largest, fades out)
  v_fade = 1.0 - u_near * smoothstep(u_lim.y * 3.0, u_lim.y * 5.0, hp);
  hp = clamp(hp, u_lim.x, u_lim.y);
  // upright on screen from its foot, the foot's depth for the whole picture
  p.xy += a_off * vec2(hp * u_aspect, hp) * u_px * p.w;
  gl_Position = p; v_uv = a_uv;
}`;
const FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; uniform float u_alpha; in vec2 v_uv; in float v_fade; out vec4 o;
void main() { o = texture(u_tex, v_uv) * u_alpha * v_fade; if (o.a < 0.01) discard; }`;
function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  // (the shaders go with the program: deleted with it in onRemove)
  gl.deleteShader(v); gl.deleteShader(f);
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
