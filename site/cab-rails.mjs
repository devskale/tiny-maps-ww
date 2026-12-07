/* ---------- the trams' rails seen from the cab and from beside the vehicle (site/app.js, the driver's and the side view) ----------
   The map draws the rails (bim-schiene, app.js style) as lines whose width and gap in pixels hold for the middle of
   the picture, at the view's zoom. Seen from an eye 2 m over the street that is a few metres ahead; further out the
   lines shrink with the distance until a rail is thinner than a pixel, and a line that thin comes out as loose dots
   wherever it happens to cover a pixel's centre: toward the horizon the rails crawled, broke up and shimmered from
   frame to frame, worst on phones, which draw without MSAA. (Their gap, in metres up to zoom 21 only, also stayed
   at that zoom's 0.55 m in the cab.)
   Here the same tracks (the map's "bim" source) are drawn as ribbons of their real size lying on the street: two
   rails 1.5 m apart (the rail heads' middles at 1.435 m gauge), each 5 cm wide. Every pixel takes as much of a rail
   as covers it, worked out per pixel: close up the rails' edges stay sharp; where a rail becomes thinner than a
   pixel it is drawn a pixel wide and as much fainter as it is thinner, so it thins into the street toward the
   horizon instead of breaking up, and two rails that come closer than a pixel add up to one faint line. In a curve,
   where the track turns across the view and the street foreshortens a rail's width, the same.
   One draw a frame from a buffer kept on the GPU; the ribbons are made anew (on the CPU, from the source's points
   within 900 m) only when the view has moved 150 m. Shown only while riding in the cab or beside the vehicle; the
   map's own rail lines come back as they were when it ends, and stay if anything here fails. */

const ID = "bim-nah";
const BELOW = "bim-schiene-1";             // (the map's rails, which these stand in for: hidden while these are drawn)
const MAP_RAILS = ["bim-schiene-1", "bim-schiene1"];
const HALF = 0.75, WIDTH = 0.05;           // metres: a rail head's middle from the track's middle, its width
const RADIUS = 900, REBUILD = 150;        // metres

const VS = `#version 300 es
uniform mat4 u_m; uniform vec2 u_vp; uniform float u_hw;
in vec2 a_p; in vec2 a_n; in vec2 a_t; in float a_u;
out float v_u; out float v_a;
const float MINPX = 1.0, PAD = 1.0;
vec2 px(vec4 c) { return c.xy / c.w * 0.5 * u_vp; }
void main() {
  vec4 c0 = u_m * vec4(a_p, 0.0, 1.0);
  // the ribbon's half width in metres: the rail's own, close up
  float k = u_hw, a = 1.0;
  if (c0.w > 1e-4) {
    vec4 cn = u_m * vec4(a_p + a_n, 0.0, 1.0), ct = u_m * vec4(a_p + a_t, 0.0, 1.0);
    if (cn.w > 1e-4 && ct.w > 1e-4) {
      // (how many pixels a metre across the rail comes to here: the part of a metre sideways that stands across
      // the rail's direction on the screen)
      vec2 s0 = px(c0), sn = px(cn) - s0, st = px(ct) - s0;
      float lt = length(st);
      vec2 d = lt > 1e-6 ? st / lt : vec2(1.0, 0.0);
      float per = max(abs(d.x * sn.y - d.y * sn.x), 1e-6);
      float w = 2.0 * u_hw * per, drawn = max(w, MINPX);
      // thinner than a pixel: a pixel wide and as much fainter; a pixel either side for the smoothed edge
      a = w / drawn;
      k = (0.5 * drawn + PAD) / per;
    }
  }
  v_u = a_u; v_a = a;
  gl_Position = u_m * vec4(a_p + a_n * k * a_u, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
uniform vec4 u_col;
in float v_u; in float v_a; out vec4 o;
const float PAD = 1.0;
void main() {
  // the pixel's distance from the ribbon's edge in pixels (u runs -1..1 across it), the rail's edge a pixel inside
  float g = max(length(vec2(dFdx(v_u), dFdy(v_u))), 1e-6);
  float cov = clamp((1.0 - abs(v_u)) / g - PAD + 0.5, 0.0, 1.0) * v_a * u_col.a;
  o = vec4(u_col.rgb * cov, cov);
}`;

export function startRails(map, maplibregl) {
  let on = false, runs = null, gl = null, prog = null, vao = null, vbo = null, ibo = null, count = 0, anchor = null;
  let V = new Float32Array(0), I = new Uint32Array(0);
  let loc = null, col = [0.3, 0.33, 0.36, 0.95], swapped = false, failed = false, tramOpacity;

  // the source's runs once, in Mercator coordinates with their boxes
  async function load() {
    const d = await map.getSource("bim")?.getData?.().catch(() => null);
    const lines = d?.geometry?.coordinates || d?.features?.flatMap((f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates)) || [];
    runs = lines.map((r) => {
      const m = new Float64Array(r.length * 2), box = [Infinity, Infinity, -Infinity, -Infinity];
      r.forEach(([lng, lat], i) => {
        const c = maplibregl.MercatorCoordinate.fromLngLat({ lng, lat });
        m[i * 2] = c.x; m[i * 2 + 1] = c.y;
        box[0] = Math.min(box[0], c.x); box[1] = Math.min(box[1], c.y); box[2] = Math.max(box[2], c.x); box[3] = Math.max(box[3], c.y);
      });
      return { m, box };
    });
    anchor = null;
    map.triggerRepaint();
  }

  // the ribbons around a point: per rail per point two corners (its middle, the way across it, its direction, the side)
  function build(cx, cy) {
    const s = maplibregl.MercatorCoordinate.fromLngLat(new maplibregl.MercatorCoordinate(cx, cy).toLngLat()).meterInMercatorCoordinateUnits();
    const r = RADIUS * s, r2 = r * r, pieces = [];
    let pts = 0, segs = 0;
    for (const { m, box } of runs) {
      if (box[0] > cx + r || box[2] < cx - r || box[1] > cy + r || box[3] < cy - r) continue;
      let P = [];
      const n = m.length / 2, near = (i) => i >= 0 && i < n && (m[i * 2] - cx) ** 2 + (m[i * 2 + 1] - cy) ** 2 < r2;
      const end = () => { if (P.length >= 4) { pieces.push(P); pts += P.length / 2; segs += P.length / 2 - 1; } P = []; };
      for (let i = 0; i < n; i++) {
        // (a point counts while it or a neighbour is within reach: the piece reaches just past the circle)
        if (near(i) || near(i - 1) || near(i + 1)) P.push((m[i * 2] - cx) / s, (m[i * 2 + 1] - cy) / s);
        else end();
      }
      end();
    }
    // (the arrays kept from build to build, grown when too small: no garbage every 150 m)
    if (V.length < pts * 28) V = new Float32Array(Math.ceil(pts * 28 * 1.3));
    if (I.length < segs * 12) I = new Uint32Array(Math.ceil(segs * 12 * 1.3));
    let v = 0, k = 0;
    for (const P of pieces) {
      const n = P.length / 2;
      for (const side of [-1, 1]) {
        const base = v / 7;
        for (let i = 0; i < n; i++) {
          const x = P[i * 2], y = P[i * 2 + 1];
          const pi = Math.max(0, i - 1), ni = Math.min(n - 1, i + 1);
          let tx = P[ni * 2] - P[pi * 2], ty = P[ni * 2 + 1] - P[pi * 2 + 1];
          const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
          // the way across: mitred where the track bends (the two pieces' normals halved), so the rails stay whole
          let mx = -ty, my = tx;
          if (i > 0 && i < n - 1) {
            const ax = x - P[pi * 2], ay = y - P[pi * 2 + 1], al = Math.hypot(ax, ay) || 1;
            const nx = -ay / al, ny = ax / al, f = Math.max(0.5, mx * nx + my * ny);
            mx /= f; my /= f;
          }
          const px = x + mx * HALF * side, py = y + my * HALF * side;
          for (const u of [-1, 1]) { V[v++] = px; V[v++] = py; V[v++] = mx; V[v++] = my; V[v++] = tx; V[v++] = ty; V[v++] = u; }
          if (i < n - 1) { const b = base + i * 2; I[k++] = b; I[k++] = b + 1; I[k++] = b + 2; I[k++] = b + 1; I[k++] = b + 3; I[k++] = b + 2; }
        }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, V.subarray(0, v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I.subarray(0, k), gl.STATIC_DRAW);
    count = k;
    anchor = { x: cx, y: cy, s };
  }

  const shader = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const layer = {
    id: ID, type: "custom", renderingMode: "2d",
    // (added again after a lost WebGL context, see app.js: made anew in the new one)
    onAdd(_, g) {
      gl = g; anchor = null;
      try {
        if (!(gl instanceof WebGL2RenderingContext)) throw new Error("no WebGL2");
        prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        loc = Object.fromEntries(["u_m", "u_vp", "u_hw", "u_col"].map((n) => [n, gl.getUniformLocation(prog, n)]));
        vao = gl.createVertexArray(); vbo = gl.createBuffer(); ibo = gl.createBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        [["a_p", 2, 0], ["a_n", 2, 2], ["a_t", 2, 4], ["a_u", 1, 6]].forEach(([n, size, off]) => {
          const at = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 28, off * 4);
        });
        gl.bindVertexArray(null);
      } catch (e) { console.warn("rails", e); fail(); }
    },
    onRemove() {
      if (gl) { gl.deleteProgram(prog); gl.deleteVertexArray(vao); gl.deleteBuffer(vbo); gl.deleteBuffer(ibo); }
      prog = vao = vbo = ibo = null; gl = null; anchor = null; count = 0;
    },
    render(g, o) {
      if (!on || !prog || !runs) return;
      const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
      if (!anchor || Math.hypot(c.x - anchor.x, c.y - anchor.y) > REBUILD * anchor.s) build(c.x, c.y);
      // (no track of these within reach, a train ridden on into another city: the map's own rails back there)
      if (!count) { if (swapped) { swapped = false; setTimeout(restore, 0); } return; }
      // (the anchor folded into the matrix in double precision: the vertices stay small numbers, metres from it)
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o, s = anchor.s, m = new Float32Array(16);
      for (let i = 0; i < 4; i++) { m[i] = M[i] * s; m[4 + i] = M[4 + i] * s; m[8 + i] = M[8 + i]; m[12 + i] = M[i] * anchor.x + M[4 + i] * anchor.y + M[12 + i]; }
      gl.useProgram(prog);
      gl.uniformMatrix4fv(loc.u_m, false, m);
      gl.uniform2f(loc.u_vp, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(loc.u_hw, WIDTH / 2);
      gl.uniform4fv(loc.u_col, col);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
      // drawn: the map's own rails step aside (after this frame, not while the map draws it)
      if (!swapped) { swapped = true; setTimeout(sync, 0); }
    },
  };

  // the map's rails hidden while these are drawn, and the tiles' tram tracks with them (in Wien drawn from the
  // same lines, slightly beside them: boden.mjs filters them out when it is on, here they go to no opacity so its
  // filter stays its own). Again after the style changed (another look: the rails' colour too)
  function sync() {
    if (!on || !swapped || failed) return;
    try {
      const c = map.getLayer(MAP_RAILS[1]) && map.getPaintProperty(MAP_RAILS[1], "line-color");
      const hex = typeof c === "string" && /^#([0-9a-f]{6})$/i.exec(c);
      if (hex) { const v = parseInt(hex[1], 16); col = [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, 0.95]; }
      for (const id of MAP_RAILS) if (map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none") map.setLayoutProperty(id, "visibility", "none");
      if (map.getLayer("schienen") && tramOpacity === undefined) {
        tramOpacity = map.getPaintProperty("schienen", "line-opacity") ?? 1;
        const tram = ["==", ["get", "subclass"], "tram"], out = (v) => ["case", tram, 0, v];
        map.setPaintProperty("schienen", "line-opacity", Array.isArray(tramOpacity) && tramOpacity[0] === "interpolate"
          ? [...tramOpacity.slice(0, 3), ...tramOpacity.slice(3).map((v, i) => (i % 2 ? out(v) : v))] : out(tramOpacity));
      }
      map.triggerRepaint();
    } catch (e) { console.warn("rails", e); }
  }
  function restore() {
    try {
      for (const id of MAP_RAILS) if (map.getLayer(id) && map.getLayoutProperty(id, "visibility") === "none") map.setLayoutProperty(id, "visibility", "visible");
      if (tramOpacity !== undefined && map.getLayer("schienen")) map.setPaintProperty("schienen", "line-opacity", tramOpacity);
    } catch { /* the style is being replaced */ }
    tramOpacity = undefined;
  }
  function fail() { failed = true; on = false; restore(); setTimeout(() => { try { if (map.getLayer(ID)) map.removeLayer(ID); } catch {} }, 0); }
  // (a style replaced while shown: the layer is put back, the map's rails stepped aside again)
  const onStyle = () => {
    if (!on) return;
    if (!map.getLayer(ID) && map.getLayer(BELOW)) { swapped = false; tramOpacity = undefined; try { map.addLayer(layer, BELOW); } catch {} }
    else sync();
  };

  return {
    async show(v) {
      if (v === on || (v && failed)) return;
      on = v;
      if (v) {
        if (!runs) await load();
        if (!on || !map.getLayer(BELOW)) { on = false; return; }
        swapped = false;
        if (!map.getLayer(ID)) map.addLayer(layer, BELOW);
        map.on("styledata", onStyle);
      } else {
        map.off("styledata", onStyle);
        restore();
        swapped = false;
        try { if (map.getLayer(ID)) map.removeLayer(ID); } catch {}
      }
      map.triggerRepaint();
    },
    // (the Öffis' tram tracks came anew, see app.js ubahnFromTracks)
    refresh() { if (runs) load(); },
  };
}
