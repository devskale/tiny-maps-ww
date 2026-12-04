// Traffic lights (and the fixed speed cameras, with their own picture), drawn by the map's own GPU pass instead of as map symbols: a symbol is always painted over the houses,
// so on a tilted map a light behind a block showed through it. Here each light is its picture standing upright at its
// place on the street, at that place's depth: a house in front hides it, or the part of it the house covers.
// Lights too close together on screen show one, the same one every frame (fixed order, no flicker while panning).

export function startSignals(map, maplibregl, points, image, { beforeId, from = 15.3, id = "ampeln", size: sizeOf = null, ratio = 2 }) {
  const R = Math.PI / 180;
  // places once in map units; a grid of 0.01 degrees to take only those near the view
  const cell = 0.01, grid = new Map();
  points.forEach(([x, y], i) => {
    const m = maplibregl.MercatorCoordinate.fromLngLat([x, y], 0), k = Math.floor(x / cell) + ":" + Math.floor(y / cell);
    (grid.get(k) || grid.set(k, []).get(k)).push([i, m.x, m.y]);
  });
  let gl = null, prog = null, buf = null, idx = null, tex = null;
  const W = image.width / ratio, H = image.height / ratio;   // the picture is drawn at (ratio) times its size in CSS pixels
  const layer = {
    id, type: "custom", renderingMode: "3d",
    onAdd(_, g) {
      gl = g;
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
      const b = map.getBounds(), near = [];
      for (let gx = Math.floor(b.getWest() / cell); gx <= Math.floor(b.getEast() / cell); gx++)
        for (let gy = Math.floor(b.getSouth() / cell); gy <= Math.floor(b.getNorth() / cell); gy++) {
          const l = grid.get(gx + ":" + gy); if (l) for (const p of l) near.push(p);
        }
      if (!near.length) return;
      near.sort((a, b) => a[0] - b[0]);
      // the matrix with the middle of the view folded in, in double precision (no shiver while the map moves)
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
      const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0), m = new Float64Array(M);
      for (let i = 0; i < 4; i++) m[12 + i] = M[i] * c.x + M[4 + i] * c.y + M[12 + i];
      const cw = map.getCanvas().clientWidth, ch = map.getCanvas().clientHeight;
      const size = sizeOf ? sizeOf(z) : z < 17 ? 0.8 + (z - 15.3) / 1.7 * 0.35 : Math.min(1.5, 1.15 + (z - 17) / 2 * 0.35);
      const w = W * size, h = H * size, taken = [], verts = [], ids = [];
      for (const [, mx, my] of near) {
        const x = mx - c.x, y = my - c.y;
        const cx = m[0] * x + m[4] * y + m[12], cy = m[1] * x + m[5] * y + m[13], cwv = m[3] * x + m[7] * y + m[15];
        if (cwv <= 0) continue;
        const sx = (cx / cwv * 0.5 + 0.5) * cw, sy = (0.5 - cy / cwv * 0.5) * ch;
        if (sx < -w || sx > cw + w || sy < 0 || sy > ch + h) continue;
        // the box it takes on screen, one pixel apart from the others
        const bx0 = sx - w / 2 - 1, bx1 = sx + w / 2 + 1, by0 = sy - h - 1, by1 = sy + 1;
        if (taken.some((t) => bx0 < t[2] && bx1 > t[0] && by0 < t[3] && by1 > t[1])) continue;
        taken.push([bx0, by0, bx1, by1]);
        const n = verts.length / 6;
        for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 0]]) verts.push(x, y, (u - 0.5) * w, (1 - v) * h, u, v);
        ids.push(n, n + 1, n + 2, n, n + 2, n + 3);
        if (taken.length >= 300) break;
      }
      if (!ids.length) return;
      gl.bindVertexArray?.(null);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.u_matrix, false, new Float32Array(m));
      gl.uniform2f(prog.u.u_px, 2 / cw, 2 / ch);
      gl.uniform1f(prog.u.u_alpha, Math.min(1, (z - from) / 0.5));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u.u_tex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ids), gl.DYNAMIC_DRAW);
      const a = (name, size, off) => { const l = prog.a[name]; if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 24, off * 4); } };
      a("a_pos", 2, 0); a("a_off", 2, 2); a("a_uv", 2, 4);
      // tested against the houses' depth, writing none itself (the clear corners of one picture hide nothing)
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawElements(gl.TRIANGLES, ids.length, gl.UNSIGNED_SHORT, 0);
    },
  };
  map.addLayer(layer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  return layer;
}

const VS = `#version 300 es
uniform mat4 u_matrix; uniform vec2 u_px; in vec2 a_pos; in vec2 a_off; in vec2 a_uv; out vec2 v_uv;
void main() {
  vec4 p = u_matrix * vec4(a_pos, 0.0, 1.0);
  // upright on screen from its foot, the foot's depth for the whole picture
  p.xy += a_off * u_px * p.w;
  gl_Position = p; v_uv = a_uv;
}`;
const FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; uniform float u_alpha; in vec2 v_uv; out vec4 o;
void main() { o = texture(u_tex, v_uv) * u_alpha; if (o.a < 0.01) discard; }`;
function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
