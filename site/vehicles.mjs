// Trams, buses and the U-Bahn moving over the map, where the timetable says they are right now. Each trip runs from
// stop to stop along its line's real course (data/<city>/transit.json, cut from the operator's GTFS by
// scripts/transit.py); between two stops it moves at an even pace. Drawn straight onto the map's own WebGL canvas, so
// they glide at the screen's pace without the map placing its symbols again:
// - far out: a small dot in the line's colour
// - in the middle distance: the line's badge riding along (a light HTML tag)
// - close up: a model of the vehicle at its real size, every part following the track, so a tram bends in a curve

const KIND = { 0: "tram", 1: "metro", 2: "rail", 3: "bus" };
// parts and their length in metres, width and height: a U-Bahn train of six cars, a five-part low-floor tram,
// a 12-metre city bus
const BODY = { metro: { parts: 6, len: 18.4, w: 2.8, h: 3.5 }, tram: { parts: 5, len: 6.8, w: 2.4, h: 3.4 },
  rail: { parts: 3, len: 25, w: 2.9, h: 3.9 }, bus: { parts: 1, len: 12, w: 2.55, h: 3.1 } };
const LIVERY = { red: [0.80, 0.09, 0.13], silver: [0.86, 0.88, 0.91], blue: [0.10, 0.26, 0.55] };
const R = Math.PI / 180;
const DOTS_TO = 15.4, MODELS_FROM = 16.6;

export function startVehicles(map, maplibregl, T, { colour, now, onTap, beforeId, solidBefore = "haus-3d" }) {
  const ky = 110540, kx = 111320 * Math.cos(48.2 * R);
  // per pattern: distance along its shape at every shape point and at every stop, and its bounding box
  const P = T.patterns.map((p) => {
    const cum = [0];
    for (let i = 1; i < p.g.length; i++) cum.push(cum[i - 1] + Math.hypot((p.g[i][0] - p.g[i - 1][0]) * kx, (p.g[i][1] - p.g[i - 1][1]) * ky));
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of p.g) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    const route = T.routes[p.r], line = route[0], kind = KIND[route[1]] || "bus";
    const c = hexRgb(colour(line, route[2]));
    // the Wiener Linien colours: trams and buses red, the U-Bahn silver with a band in its line's colour, the Badner Bahn blue
    const body = /^(WLB|BB)$/.test(line) ? LIVERY.blue : kind === "metro" ? LIVERY.silver : LIVERY.red;
    return { ...p, cum, at: p.gi.map((i) => cum[i]), box: [w, s, e, n], kind, line, hex: colour(line, route[2]), c, body,
             stripe: kind === "metro" ? c : [0.95, 0.95, 0.95], starts: p.t.map((t) => t[0]), span: p.o[p.o.length - 1] };
  });
  // which shape points lie in a tunnel: within 15 m of a tunnel way from OpenStreetMap (a grid over their segments)
  const cell = 0.002, grids = {};
  // a vehicle only counts tunnels of its own kind (a tram above a U-Bahn tunnel stays on the street)
  const TUNNEL_KIND = { metro: "subway", tram: "tram", rail: "rail" };
  for (const [kind, ways] of Object.entries(Array.isArray(T.tunnels) ? { subway: T.tunnels } : T.tunnels || {})) {
  const grid = grids[kind] = new Map();
  for (const w of ways) for (let i = 1; i < w.length; i++) {
    const [a, b] = [w[i - 1], w[i]];
    for (let gx = Math.floor(Math.min(a[0], b[0]) / cell); gx <= Math.floor(Math.max(a[0], b[0]) / cell); gx++)
      for (let gy = Math.floor(Math.min(a[1], b[1]) / cell); gy <= Math.floor(Math.max(a[1], b[1]) / cell); gy++) {
        const k = gx + ":" + gy; (grid.get(k) || grid.set(k, []).get(k)).push(a, b);
      }
  }
  }
  const inTunnel = ([x, y], kind) => {
    const segs = grids[TUNNEL_KIND[kind]]?.get(Math.floor(x / cell) + ":" + Math.floor(y / cell));
    if (!segs) return false;
    for (let i = 0; i < segs.length; i += 2) {
      const ax = (segs[i][0] - x) * kx, ay = (segs[i][1] - y) * ky, bx = (segs[i + 1][0] - x) * kx, by = (segs[i + 1][1] - y) * ky;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      if (Math.hypot(ax + dx * t, ay + dy * t) < 30) return true;
    }
    return false;
  };
  // per pattern: the stretches underground as [from, to] in metres along it. The timetable's course does not lie
  // exactly on the tunnels from OpenStreetMap, so gaps under 150 m are closed and stretches under 80 m dropped: a
  // train is either underground or not, and does not flicker between the two
  for (const p of P) {
    if (!TUNNEL_KIND[p.kind]) continue;
    const runs = [];
    p.g.forEach((pt, i) => {
      if (!inTunnel(pt, p.kind)) return;
      const last = runs[runs.length - 1], d = p.cum[i];
      if (last && d - last[1] < 150) last[1] = d; else runs.push([d, d]);
    });
    p.under = runs.filter(([a, b]) => b - a >= 80).map(([a, b]) => [a - 20, b + 20]);
  }
  const underAt = (p, d) => !!p.under?.some(([a, b]) => d >= a && d <= b);
  // a point on a pattern's shape at a distance along it, with the direction of travel there
  function shapeAt(p, d) {
    d = Math.max(0, Math.min(p.cum[p.cum.length - 1], d));
    let lo = 1, hi = p.cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (p.cum[mid] < d) lo = mid + 1; else hi = mid; }
    const a = p.g[lo - 1], b = p.g[lo], u = (d - p.cum[lo - 1]) / Math.max(1e-6, p.cum[lo] - p.cum[lo - 1]);
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, l = Math.hypot(dx, dy) || 1;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, dx / l, dy / l];
  }

  // the clock: the city's time once a second, in between counted on, so the movement is smooth
  let base = null, baseAt = 0;
  function clock() {
    const t = performance.now();
    if (!base || t - baseAt > 1000) { const c = now(); if (!base || c.sec !== base.sec) { base = c; baseAt = t; } }
    return { day: base.day, sec: base.sec + (t - baseAt) / 1000 };
  }

  // every trip on its way inside the view: pattern, trip, the stop it left last and how far along its shape it is
  let live = [];
  function vehicles(view) {
    const { day, sec } = clock();
    const out = [];
    for (let pi = 0; pi < P.length; pi++) {
      const p = P[pi];
      if (p.box[2] < view[0] || p.box[0] > view[2] || p.box[3] < view[1] || p.box[1] > view[3]) continue;
      // trips of today, and of yesterday still running after midnight
      for (const [d, t] of [[day, sec], [(day + 6) % 7, sec + 86400]]) {
        const bit = 1 << d;
        let lo = 0, hi = p.starts.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (p.starts[mid] < t - p.span) lo = mid + 1; else hi = mid; }
        for (let j = lo; j < p.starts.length && p.starts[j] <= t; j++) {
          if (!(p.t[j][1] & bit)) continue;
          const el = t - p.starts[j];
          let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= el) k++;
          const f = Math.min(1, (el - p.o[k]) / Math.max(1, p.o[k + 1] - p.o[k]));
          const along = p.at[k] + (p.at[k + 1] - p.at[k]) * f;
          const [x, y] = shapeAt(p, along), under = underAt(p, along - (BODY[p.kind] || BODY.bus).parts * (BODY[p.kind] || BODY.bus).len / 2);
          if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) continue;
          out.push({ pi, j, k, along, x, y, under, day: d, t0: p.starts[j] - (t - sec) });
        }
      }
    }
    return out;
  }

  /* ---------- drawing: one WebGL layer for the dots and the models ---------- */
  let on = true, gl = null, progDot = null, progBox = null, buf = null, idx = null, nextFrame = 0, frameAt = -1;
  // the vehicles on the street are drawn before the buildings, which then hide what stands behind them; the dots, the
  // outlines in tunnels and the badges come on top of everything, as if seen through the city
  const solidLayer = {
    id: "vehicles", type: "custom", renderingMode: "3d",
    onAdd(_, g) {
      gl = g;
      progDot = program(gl, DOT_VS, DOT_FS);
      progBox = program(gl, BOX_VS, BOX_FS);
      buf = gl.createBuffer(); idx = gl.createBuffer();
    },
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 13) { live = []; return; }
      const b = map.getBounds(), pad = 0.004;
      live = vehicles([b.getWest() - pad, b.getSouth() - pad, b.getEast() + pad, b.getNorth() + pad]);
      frameAt = performance.now();
      if (z >= MODELS_FROM) drawModels(matrixOf(o), "solid");
    },
  };
  const topLayer = {
    id: "vehicles-top", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 13) { badges([]); return; }
      const matrix = matrixOf(o);
      if (z < DOTS_TO) drawDots(matrix, z);
      else if (z >= MODELS_FROM) drawModels(matrix, "ghost");
      badges(z >= DOTS_TO ? live : []);
      // the next frame only as often as the vehicles move a pixel on screen (they run about 10 m/s): a few a second far
      // out, up to 30 close up; nothing while none is in view. Each frame redraws the whole map, so this is the cost
      if (live.length && !nextFrame) {
        const metresPerPx = 40075016.7 * Math.cos(map.getCenter().lat * R) / (512 * 2 ** z);
        const every = Math.min(500, Math.max(33, 1000 / (10 / metresPerPx)));
        nextFrame = setTimeout(() => { nextFrame = 0; if (!document.hidden) map.triggerRepaint(); }, every);
      }
    },
  };
  // positions relative to the middle of the view: the GPU works in single precision, which over whole-world
  // coordinates rounds to a few metres and makes everything shiver while the map moves. The offset of the middle is
  // folded into the matrix here, in double precision, and the vertices stay small numbers
  let origin = [0, 0];
  const matrixOf = (o) => {
    const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
    const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0);
    origin = [c.x, c.y];
    const out = new Float64Array(M);
    for (let i = 0; i < 4; i++) out[12 + i] = M[i] * c.x + M[4 + i] * c.y + M[12 + i];
    return new Float32Array(out);
  };
  map.addLayer(solidLayer, map.getLayer(solidBefore) ? solidBefore : beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer(topLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);

  // the dots: a round disc per vehicle facing the screen, the same size in pixels at any tilt; drawn in a fixed
  // order (by line and trip), so two that overlap never swap places from one frame to the next
  function drawDots(matrix, z) {
    const list = live.slice().sort((a, b) => a.pi - b.pi || a.j - b.j);
    const radius = z < 14 ? 6 : 7.5;
    const v = new Float32Array(list.length * 4 * 7), ix = new Uint32Array(list.length * 6);
    list.forEach((q, n) => {
      const m = maplibregl.MercatorCoordinate.fromLngLat([q.x, q.y], 0), col = q.under ? P[q.pi].c.map((c) => c * 0.45 + 0.42) : P[q.pi].c;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => v.set([m.x - origin[0], m.y - origin[1], a, b, ...col], (n * 4 + i) * 7));
      ix.set([n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3], n * 6);
    });
    gl.useProgram(progDot.p);
    gl.uniformMatrix4fv(progDot.u.u_matrix, false, matrix);
    gl.uniform2f(progDot.u.u_px, 2 * radius * devicePixelRatio / gl.drawingBufferWidth, 2 * radius * devicePixelRatio / gl.drawingBufferHeight);
    upload(v, ix);
    attrib(progDot, "a_pos", 2, 7, 0); attrib(progDot, "a_uv", 2, 7, 2); attrib(progDot, "a_col", 3, 7, 4);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, list.length * 6, gl.UNSIGNED_INT, 0);
  }

  // the models: every part of a vehicle a box on its own piece of track (a gap between, the joints), with its faces
  // told apart so the shader can paint windows, doors, the windscreen and the roof
  function drawModels(matrix, which) {
    const solid = { verts: [], ids: [] }, ghost = { verts: [], ids: [] };
    for (const q of live) {
      const p = P[q.pi], B = BODY[p.kind] || BODY.bus, gap = p.kind === "metro" ? 0.9 : 0.35;
      for (let k = 0; k < B.parts; k++) {
        const front = q.along - k * (B.len + gap), back = front - B.len;
        let [fx, fy] = shapeAt(p, front), [bx, by] = shapeAt(p, back);
        // the whole vehicle is either underground or on the street (decided at its middle, see vehicles())
        const under = q.under, { verts, ids } = under ? ghost : solid;
        // on the street each keeps right: the two directions share one line in the data
        if (!under) {
          const ex = (fx - bx) * kx, ny = (fy - by) * ky, l0 = Math.hypot(ex, ny) || 1, off = p.kind === "bus" ? 1.4 : 1.5;
          const rx = (ny / l0) * off / kx, ry = (-ex / l0) * off / ky;
          fx += rx; fy += ry; bx += rx; by += ry;
        }
        const dx = (fx - bx) * kx, dy = (fy - by) * ky, l = Math.hypot(dx, dy) || 1;
        // across the part, half its width, in metres east and north
        const sx = (-dy / l) * B.w / 2, sy = (dx / l) * B.w / 2;
        const m = (x, y, ex, ny, h) => { const c = maplibregl.MercatorCoordinate.fromLngLat([x + ex / kx, y + ny / ky], h); return [c.x - origin[0], c.y - origin[1], c.z]; };
        const h = under ? 0.05 : B.h;
        const fl = m(fx, fy, sx, sy, 0), fr = m(fx, fy, -sx, -sy, 0), bl = m(bx, by, sx, sy, 0), br = m(bx, by, -sx, -sy, 0);
        const FL = m(fx, fy, sx, sy, h), FR = m(fx, fy, -sx, -sy, h), BL = m(bx, by, sx, sy, h), BR = m(bx, by, -sx, -sy, h);
        // face: 0 roof, 1 side, 2 front, 3 back; uv in metres (along, up) for the painting; the light per face
        const face = (a, b, c, d, f, ua, ub, shade) => {
          const s = verts.length / 14;
          const body = under ? p.c : p.body, extra = under ? [B.len, B.w, 0] : p.stripe;
          for (const [pt, u, w] of [[a, 0, 0], [b, ua, 0], [c, ua, ub], [d, 0, ub]]) verts.push(...pt, u, w, f, p.kind === "metro" ? 1 : 0, ...body, ...extra, shade);
          ids.push(s, s + 1, s + 2, s, s + 2, s + 3);
        };
        const sun = (nx, ny) => 0.72 + 0.28 * Math.max(0, nx * 0.55 + ny * 0.83);
        face(BL, FL, FR, BR, 0, B.len, B.w, 1.08);                                    // roof
        if (under) continue;
        face(bl, fl, FL, BL, 1, B.len, h, sun(sx / (B.w / 2), sy / (B.w / 2)));       // left side
        face(fr, br, BR, FR, 1, B.len, h, sun(-sx / (B.w / 2), -sy / (B.w / 2)));     // right side
        face(fl, fr, FR, FL, k === 0 ? 2 : 3, B.w, h, sun(dx / l, dy / l));           // front of the part
        face(br, bl, BL, BR, k === B.parts - 1 ? 2 : 3, B.w, h, sun(-dx / l, -dy / l)); // back of the part
      }
    }
    gl.useProgram(progBox.p);
    gl.uniformMatrix4fv(progBox.u.u_matrix, false, matrix);
    const pass = ({ verts, ids }, ghostly) => {
      if (!ids.length) return;
      upload(new Float32Array(verts), new Uint32Array(ids));
      attrib(progBox, "a_pos", 3, 14, 0); attrib(progBox, "a_uv", 2, 14, 3); attrib(progBox, "a_face", 2, 14, 5);
      attrib(progBox, "a_body", 3, 14, 7); attrib(progBox, "a_stripe", 3, 14, 10); attrib(progBox, "a_shade", 1, 14, 13);
      gl.uniform1f(progBox.u.u_ghost, ghostly ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, ids.length, gl.UNSIGNED_INT, 0);
    };
    if (which === "ghost") {
      // in a tunnel: faint, through everything
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      pass(ghost, true);
    } else {
      // on the street: solid, sorted among themselves; the buildings drawn after them test against this depth
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
      pass(solid, false);
    }
  }
  function upload(v, ix) {
    // the map may leave face culling and the stencil test on from its own layers: neither applies here
    gl.bindVertexArray?.(null);
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.DYNAMIC_DRAW);
  }
  function attrib(pr, name, size, stride, off) {
    const loc = pr.a[name];
    if (loc < 0) return;
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4);
  }

  /* ---------- the badges: the line riding along, from the middle distance on ---------- */
  const tags = new Map();
  function badges(list) {
    const seen = new Set();
    const z = map.getZoom();
    for (const q of list.slice(0, 80)) {
      const p = P[q.pi], key = q.pi + ":" + q.j + ":" + q.day;
      seen.add(key);
      let t = tags.get(key);
      if (!t) {
        const el = document.createElement("button");
        el.type = "button"; el.className = "veh-tag"; el.textContent = p.line; el.style.background = p.hex;
        el.addEventListener("click", (e) => { e.stopPropagation(); tap(t.q); });
        t = { el, m: new maplibregl.Marker({ element: el, anchor: z >= MODELS_FROM ? "bottom" : "center", subpixelPositioning: true }).setLngLat([q.x, q.y]).addTo(map) };
        tags.set(key, t);
      }
      t.q = q;
      t.m.setLngLat([q.x, q.y]);
      t.el.dataset.close = String(z >= MODELS_FROM);
      t.el.dataset.under = String(q.under);
    }
    for (const [key, t] of tags) if (!seen.has(key)) { t.m.remove(); tags.delete(key); }
  }

  /* ---------- a tap: the trip's stops ahead with their times ---------- */
  function tap(q) {
    const p = P[q.pi];
    const stops = p.s.map((s, i) => ({ name: T.stops[s][0], sec: q.t0 + p.o[i], past: i <= q.k, pos: [T.stops[s][1], T.stops[s][2]] }));
    onTap({ line: p.line, kind: p.kind, colour: p.hex, towards: stops[stops.length - 1].name, stops, shape: p.g, pos: [q.x, q.y] });
  }
  // the dots and models are drawn, not elements: a click finds the nearest one within a finger's width
  function hit(point) {
    if (!on || map.getZoom() < 13) return false;
    let best = null, bd = 22;
    for (const q of live) { const s = map.project([q.x, q.y]); const d = Math.hypot(s.x - point.x, s.y - point.y); if (d < bd) { bd = d; best = q; } }
    if (best) tap(best);
    return !!best;
  }

  // back in front: draw again (no frames are asked for while the page is hidden)
  document.addEventListener("visibilitychange", () => { if (!document.hidden) map.triggerRepaint(); });
  map.triggerRepaint();
  return {
    hit,
    show(v) { on = v; if (!v) badges([]); map.triggerRepaint(); },
  };
}

/* ---------- shaders ---------- */
const DOT_VS = `#version 300 es
uniform mat4 u_matrix; uniform vec2 u_px; in vec2 a_pos; in vec2 a_uv; in vec3 a_col; out vec2 v_uv; out vec3 v_col;
void main() {
  v_uv = a_uv; v_col = a_col;
  vec4 c = u_matrix * vec4(a_pos, 0.0, 1.0);
  c.xy += a_uv * u_px * 0.5 * c.w * 2.0;   // the corner, a fixed number of pixels from the centre on screen
  gl_Position = c;
}`;
const DOT_FS = `#version 300 es
precision mediump float; in vec2 v_uv; in vec3 v_col; out vec4 o;
void main() {
  float d = length(v_uv), aa = fwidth(d);
  float disc = 1.0 - smoothstep(1.0 - aa, 1.0, d), core = 1.0 - smoothstep(0.74 - aa, 0.74, d);
  vec3 c = mix(vec3(0.04, 0.07, 0.12), v_col, core);
  o = vec4(c, 1.0) * disc * 0.92;
}`;
const BOX_VS = `#version 300 es
uniform mat4 u_matrix; in vec3 a_pos; in vec2 a_uv; in vec2 a_face; in vec3 a_body; in vec3 a_stripe; in float a_shade;
out vec2 v_uv; flat out vec2 v_face; out vec3 v_body; out vec3 v_stripe; out float v_shade;
void main() { v_uv = a_uv; v_face = a_face; v_body = a_body; v_stripe = a_stripe; v_shade = a_shade; gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
// the painting, in metres on each face: windows with pillars between them on the sides, a dark skirt, a band in the
// line's colour on the U-Bahn, the windscreen on the front, the roof light with its kit; all edges smoothed, so no
// zoom shows pixels
const BOX_FS = `#version 300 es
precision highp float; uniform float u_ghost;
in vec2 v_uv; flat in vec2 v_face; in vec3 v_body; in vec3 v_stripe; in float v_shade; out vec4 o;
float band(float x, float a, float b) { float w = fwidth(x) * 1.2; return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
void main() {
  vec3 body = v_body, glass = vec3(0.10, 0.14, 0.20), ink = vec3(0.05, 0.07, 0.11);
  vec3 c = body;
  float f = v_face.x, u = v_uv.x, h = v_uv.y;
  if (f < 0.5) {                     // roof: lighter, a darker unit in the middle, an edge
    c = mix(body, vec3(0.93), 0.45);
    float mid = band(u, 1.2, 4.0) * band(h, 0.5, 1.9);
    c = mix(c, vec3(0.55, 0.58, 0.62), mid * 0.8);
  } else if (f < 1.5) {              // a side: skirt, windows between pillars, a band in the line's colour
    float win = band(h, 1.25, 2.55) * (1.0 - band(fract(u / 1.55), 0.0, 0.11));
    c = mix(c, ink, band(h, 0.0, 0.42));
    c = mix(c, v_stripe, v_face.y * band(h, 0.92, 1.2));
    c = mix(c, glass + 0.12 * h / 3.0, win);
  } else if (f < 2.5) {              // the front: a wide windscreen above, the bumper below
    c = mix(c, ink, band(h, 0.0, 0.42));
    c = mix(c, glass + vec3(0.10), band(h, 1.15, 2.85) * band(u, 0.18, 2.6));
  } else {                           // the joint between two parts: a dark bellows
    c = mix(body, ink, 0.75);
  }
  if (u_ghost > 0.5) {
    // in a tunnel: the part's outline in its line's colour over a faint fill, as if seen through the ground
    float len = v_stripe.x, wid = v_stripe.y;
    float d = min(min(u, len - u), min(h, wid - h)), w = fwidth(d) + 0.04;
    float edge = 1.0 - smoothstep(0.32, 0.32 + w, d);
    vec3 col = mix(body, vec3(1.0), 0.25);
    o = vec4(col, 1.0) * mix(0.2, 0.95, edge);
    return;
  }
  o = vec4(c * v_shade, 1.0);
}`;

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn(gl.getProgramInfoLog(p));
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
function hexRgb(h) { return /^#[0-9a-f]{6}$/i.test(h || "") ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) : [0.42, 0.48, 0.56]; }
