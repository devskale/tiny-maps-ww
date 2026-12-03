// Trams, buses and the U-Bahn moving over the map, where the timetable says they are right now. Each trip runs from
// stop to stop along its line's real course (data/<city>/transit.json, cut from the operator's GTFS by
// scripts/transit.py); between two stops it moves at an even pace. Drawn straight onto the map's own WebGL canvas, so
// they glide at the screen's pace without the map placing its symbols again:
// - at every distance: the line's badge riding along (71, D, U3), thinned out far away
// - close up also: a model of the vehicle at its real size, every part following the track, so a tram bends in a curve

const KIND = { 0: "tram", 1: "metro", 2: "rail", 3: "bus" };
// parts and their length in metres, width and height: a U-Bahn train of six cars, a five-part low-floor tram,
// a 12-metre city bus
const BODY = { metro: { parts: 6, len: 18.4, w: 2.8, h: 3.5 }, tram: { parts: 5, len: 6.8, w: 2.4, h: 3.4 },
  rail: { parts: 3, len: 25, w: 2.9, h: 3.9 }, bus: { parts: 1, len: 12, w: 2.55, h: 3.1 } };
const LIVERY = { red: [0.80, 0.09, 0.13], silver: [0.86, 0.88, 0.91], blue: [0.10, 0.26, 0.55] };
const R = Math.PI / 180;
const MODELS_FROM = 16.6;

export function startVehicles(map, maplibregl, T, { colour, now, onTap, beforeId, paused, liveFor }) {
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
  // real time: per trip the delay the stop ahead reports (seconds; from the Wiener Linien monitor, see refreshLive)
  const delays = new Map(), MAX_LATE = 900;
  const tripKey = (pi, j, d) => pi * 1e6 + j * 8 + d;
  // a delay is never a jump, not even the first one: a vehicle found to be later slows down (never backwards), one
  // found earlier goes at most half as fast again, until it stands where it really is; one no stop has confirmed for ten minutes glides back
  // to the timetable the same way
  function appliedLag(e) {
    if (!e) return 0;
    const now = performance.now(), dt = Math.min(1, (now - e.t) / 1000);
    e.t = now;
    const diff = e.s - e.cur;
    e.cur += Math.max(-0.5 * dt, Math.min(0.85 * dt, diff));
    return e.cur;
  }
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
        // a late trip runs past its timetable's end: look a quarter of an hour further back
        while (lo < hi) { const mid = (lo + hi) >> 1; if (p.starts[mid] < t - p.span - MAX_LATE) lo = mid + 1; else hi = mid; }
        for (let j = lo; j < p.starts.length && p.starts[j] <= t + 120; j++) {
          if (!(p.t[j][1] & bit)) continue;
          const key = tripKey(pi, j, d), lag = appliedLag(delays.get(key));
          // where it is: the timetable's place for now minus the delay
          // a trip that has set off by the timetable never vanishes for a delay: at most it waits at its first stop
          let el = t - lag - p.starts[j];
          if (el < 0 && lag > 0 && t >= p.starts[j]) el = 0;
          if (el < 0 || el > p.span) continue;
          let k = 0; while (k < p.o.length - 2 && p.o[k + 1] <= el) k++;
          const f = Math.min(1, (el - p.o[k]) / Math.max(1, p.o[k + 1] - p.o[k]));
          const along = p.at[k] + (p.at[k + 1] - p.at[k]) * f;
          const [x, y] = shapeAt(p, along), under = underAt(p, along - (BODY[p.kind] || BODY.bus).parts * (BODY[p.kind] || BODY.bus).len / 2);
          if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) continue;
          out.push({ pi, j, k, along, x, y, under, day: d, key, live: !!delays.get(key)?.s || delays.get(key)?.at > Date.now() - 600000, lag: delays.get(key)?.s ?? 0, t0: p.starts[j] - (t - sec) });
        }
      }
    }
    return queue(out);
  }
  // every 30 s, while you look at the street and have touched the map in the last three minutes: the real times at the
  // stops ahead of the vehicles in view (one request for up to 30 platforms), matched to each trip by line and planned
  // time; the difference moves the vehicle to where it really is
  let liveAt = 0, liveBusy = false;
  async function refreshLive() {
    if (!liveFor || liveBusy || performance.now() - liveAt < 30000 || document.hidden || performance.now() - lastInput > 180000 || map.getZoom() < 15) return;
    liveBusy = true; liveAt = performance.now();
    try {
      const c = map.getCenter(), near = live.slice().sort((a, b) => Math.hypot(a.x - c.lng, a.y - c.lat) - Math.hypot(b.x - c.lng, b.y - c.lat)).slice(0, 40);
      const want = near.map((q) => { const p = P[q.pi], n = Math.min(p.s.length - 1, q.k + 1); return { q, stop: p.s[n], at: q.t0 + p.o[n] }; });
      const rows = await liveFor([...new Set(want.map((w) => w.stop))]);
      if (!rows?.length) return;
      const midnight = Date.now() / 1000 - clock().sec;
      const byStop = new Map();
      for (const [stop, line, planned, real] of rows) (byStop.get(stop) || byStop.set(stop, []).get(stop)).push([line, planned, real]);
      for (const w of want) {
        const line = P[w.q.pi].line, sched = midnight + w.at;
        let best = null, bd = 100;
        for (const [l, planned, real] of byStop.get(w.stop) || []) if (l === line && Math.abs(planned - sched) < bd) { bd = Math.abs(planned - sched); best = real - planned; }
        if (best === null) continue;
        // more than two minutes early is nearly always a departure matched to the wrong trip: no more than that, and a
        // reading far off the last one counts only once the next reading says the same
        const target = Math.max(-120, Math.min(MAX_LATE, best)), e = delays.get(w.q.key);
        if (e && Math.abs(target - e.s) > 240 && !(e.odd !== undefined && Math.abs(target - e.odd) < 60)) { e.odd = target; continue; }
        if (e) { e.s = target; e.at = Date.now(); e.odd = undefined; }
        else delays.set(w.q.key, { s: target, cur: 0, t: performance.now(), at: Date.now() });
      }
      // what nobody confirmed for ten minutes goes back to the timetable
      for (const [k, v] of delays) if (Date.now() - v.at > 600000) { v.s = 0; if (Math.abs(v.cur) < 1) delays.delete(k); }
    } catch {} finally { liveBusy = false; }
  }

  // vehicles of different lines on the same street, in the same direction (two trams at one stop): the timetable
  // puts them on the same spot, the street has them one behind the other. The one further back waits behind the
  // one in front, moved back along its own course
  function queue(list) {
    const lenOf = (q) => { const B = BODY[P[q.pi].kind] || BODY.bus; return B.parts * B.len; };
    const info = list.map((q) => {
      const p = P[q.pi], L = lenOf(q), [mx, my, dx, dy] = shapeAt(p, q.along - L / 2);
      return { q, L, x: mx * kx, y: my * ky, dx, dy };
    });
    const cell = 60, grid = new Map();
    info.forEach((a, i) => { const k = Math.floor(a.x / cell) + ":" + Math.floor(a.y / cell); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
    for (const [key, idx] of grid) {
      const [gx, gy] = key.split(":").map(Number);
      const near = [];
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) near.push(...(grid.get(gx + ox + ":" + (gy + oy)) || []));
      for (const i of idx) for (const j of near) {
        if (j <= i) continue;
        const a = info[i], b = info[j];
        if (a.q.under !== b.q.under || a.dx * b.dx + a.dy * b.dy < 0.7) continue;   // only the same direction meets
        const rx = b.x - a.x, ry = b.y - a.y, along = rx * a.dx + ry * a.dy, side = Math.abs(rx * a.dy - ry * a.dx);
        const need = (a.L + b.L) / 2 + 3;
        if (side > 3.5 || Math.abs(along) >= need) continue;
        const back = along >= 0 ? a : b, by = need - Math.abs(along);
        back.q.along -= by;
        const [nx, ny] = shapeAt(P[back.q.pi], back.q.along);
        back.q.x = nx; back.q.y = ny;
        const [mx, my] = shapeAt(P[back.q.pi], back.q.along - back.L / 2);
        back.x = mx * kx; back.y = my * ky;
      }
    }
    return list;
  }

  /* ---------- drawing: one WebGL layer for the dots and the models ---------- */
  let on = true, gl = null, progTag = null, progBox = null, buf = null, idx = null, nextFrame = 0, frameAt = -1;
  // the vehicles on the street are drawn after the buildings, tested against their depth, so a house hides a tram
  // behind it; the outlines in tunnels and the badges come on top of everything, as if seen through the city
  const solidLayer = {
    id: "vehicles", type: "custom", renderingMode: "3d",
    onAdd(_, g) {
      gl = g;
      progTag = program(gl, TAG_VS, TAG_FS);
      progBox = program(gl, BOX_VS, BOX_FS);
      buf = gl.createBuffer(); idx = gl.createBuffer();
    },
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 13 || paused?.()) { live = []; return; }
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
      if (!on || z < 13 || paused?.()) return;
      const matrix = matrixOf(o);
      if (z >= MODELS_FROM) drawModels(matrix, "ghost");
      drawBadges(matrix, z);
      refreshLive();
      // the next frame only as often as the vehicles move a pixel on screen (they run about 10 m/s): a few a second far
      // out, up to 30 close up; nothing while none is in view. Each frame redraws the whole map, so this is the cost
      if (live.length && !nextFrame) {
        const metresPerPx = 40075016.7 * Math.cos(map.getCenter().lat * R) / (512 * 2 ** z);
        let every = Math.min(500, Math.max(33, 1000 / (10 / metresPerPx)));
        // nobody touching the map for half a minute: two frames a second; with reduced motion asked for, one
        if (performance.now() - lastInput > 30000) every = Math.max(every, 500);
        if (calm.matches) every = Math.max(every, 1000);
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
  map.addLayer(solidLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer(topLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);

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
          const s = verts.length / 16;
          const body = under ? p.c : p.body, extra = under ? [B.len, B.w, 0] : p.stripe;
          const flags = (p.kind === "metro" ? 1 : 0) + (k === 0 ? 2 : 0) + (k === B.parts - 1 ? 4 : 0) + ((p.kind === "tram" || p.kind === "rail") && k % 2 === 1 ? 8 : 0);
          for (const [pt, u, w] of [[a, 0, 0], [b, ua, 0], [c, ua, ub], [d, 0, ub]]) verts.push(...pt, u, w, f, flags, B.len, B.w, ...body, ...extra, shade);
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
      attrib(progBox, "a_pos", 3, 16, 0); attrib(progBox, "a_uv", 2, 16, 3); attrib(progBox, "a_face", 4, 16, 5);
      attrib(progBox, "a_body", 3, 16, 9); attrib(progBox, "a_stripe", 3, 16, 12); attrib(progBox, "a_shade", 1, 16, 15);
      gl.uniform1f(progBox.u.u_ghost, ghostly ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, ids.length, gl.UNSIGNED_INT, 0);
    };
    if (which === "ghost") {
      // in a tunnel: faint, through everything
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      pass(ghost, true);
    } else {
      // on the street: solid, tested against the depth the buildings left, so a house in front hides them
      gl.depthMask(true);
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

  /* ---------- the badges: every vehicle as its line's badge (71, D, U3, 13A), drawn on the GPU from one picture of all
     badges, so hundreds cost no more than a few. Far out, where they would pile up, a badge only takes a free spot,
     the U-Bahn first, then trams, then buses ---------- */
  const ATLAS_H = 40, atlas = new Map();
  let atlasTex = null, atlasW = 1, atlasH = 1;
  function buildAtlas() {
    const lines = [...new Set(P.map((p) => p.line + "|" + p.hex))];
    const c = document.createElement("canvas"), g = c.getContext("2d");
    const font = '700 26px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    g.font = font;
    const W = 2048;
    let x = 0, y = 0;
    const place = lines.map((key) => {
      const [line] = key.split("|"), w = Math.max(ATLAS_H, Math.ceil(g.measureText(line).width) + 18);
      if (x + w > W) { x = 0; y += ATLAS_H + 2; }
      const at = { x, y, w }; x += w + 2; return [key, at];
    });
    c.width = W; c.height = y + ATLAS_H + 2;
    g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
    for (const [key, at] of place) {
      const [line, hex] = key.split("|");
      g.fillStyle = "#0A121E"; rr(g, at.x, at.y, at.w, ATLAS_H, 8); g.fill();
      g.fillStyle = hex; rr(g, at.x + 3, at.y + 3, at.w - 6, ATLAS_H - 6, 6); g.fill();
      g.fillStyle = "#FFFFFF"; g.fillText(line, at.x + at.w / 2, at.y + ATLAS_H / 2 + 1);
      atlas.set(key, at);
    }
    atlasW = c.width; atlasH = c.height;
    atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  let shown = [];
  // each badge fades in and out over a quarter second instead of popping: when a crowd hides it, when it comes free,
  // and at the end of its trip (it stays a moment where it stopped). A badge on screen keeps its place against a
  // newcomer, so two vehicles passing each other do not make badges flicker
  const fade = new Map();
  let fadeAt = performance.now();
  function drawBadges(matrix, z) {
    if (!atlasTex) buildAtlas();
    const now = performance.now(), dt = Math.min(0.25, (now - fadeAt) / 1000); fadeAt = now;
    const scale = z < 14 ? 0.42 : z < 15.5 ? 0.48 : 0.52, lift = z >= MODELS_FROM ? 20 : 0;
    const rank = { metro: 0, rail: 1, tram: 2, bus: 3 };
    const vis = (q) => (fade.get(q.key)?.a || 0) > 0.5 ? 0 : 1;
    const list = live.slice().sort((a, b) => vis(a) - vis(b) || rank[P[a.pi].kind] - rank[P[b.pi].kind] || a.pi - b.pi || a.j - b.j);
    // far out: a badge only where it does not cover another one (screen boxes, in a 40 px grid)
    const placed = new Map(), W = 30, H = 17, keep = new Set();
    for (const q of list) {
      if (z < 15.5) {
        const s = map.project([q.x, q.y]), gx = Math.floor(s.x / 40), gy = Math.floor(s.y / 40);
        let hit = false;
        for (let ox = -1; ox <= 1 && !hit; ox++) for (let oy = -1; oy <= 1 && !hit; oy++)
          for (const o of placed.get(gx + ox + ":" + (gy + oy)) || []) if (Math.abs(o[0] - s.x) < W && Math.abs(o[1] - s.y) < H) { hit = true; break; }
        if (hit) continue;
        const k = gx + ":" + gy; (placed.get(k) || placed.set(k, []).get(k)).push([s.x, s.y]);
      }
      keep.add(q.key);
    }
    const byKey = new Map(live.map((q) => [q.key, q]));
    for (const q of live) if (!fade.has(q.key)) fade.set(q.key, { a: 0, q });
    shown = [];
    for (const [key, f] of fade) {
      const q = byKey.get(key);
      if (q) f.q = q;
      const target = q && keep.has(key) ? 1 : 0;
      f.a += Math.max(-dt * 4, Math.min(dt * 4, target - f.a));
      if (f.a <= 0.01 && !q) { fade.delete(key); continue; }
      if (f.a > 0.01) shown.push(f);
    }
    if (shown.some((f) => f.a < 0.99 && f.a > 0.01)) map.triggerRepaint();
    const v = new Float32Array(shown.length * 4 * 7), ix = new Uint32Array(shown.length * 6);
    shown.forEach((f, n) => {
      const q = f.q, p = P[q.pi], at = atlas.get(p.line + "|" + p.hex);
      const m = maplibregl.MercatorCoordinate.fromLngLat([q.x, q.y], 0);
      const hw = at.w * scale / 2, hh = ATLAS_H * scale / 2, alpha = (q.under ? 0.6 : 1) * f.a;
      const u0 = at.x / atlasW, u1 = (at.x + at.w) / atlasW, v0 = at.y / atlasH, v1 = (at.y + ATLAS_H) / atlasH;
      [[-hw, -hh - lift, u0, v0], [hw, -hh - lift, u1, v0], [hw, hh - lift, u1, v1], [-hw, hh - lift, u0, v1]]
        .forEach(([ox, oy, u, w], i) => v.set([m.x - origin[0], m.y - origin[1], ox, oy, u, w, alpha], (n * 4 + i) * 7));
      ix.set([n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3], n * 6);
    });
    gl.useProgram(progTag.p);
    gl.uniformMatrix4fv(progTag.u.u_matrix, false, matrix);
    gl.uniform2f(progTag.u.u_px, 2 * devicePixelRatio / gl.drawingBufferWidth, 2 * devicePixelRatio / gl.drawingBufferHeight);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex); gl.uniform1i(progTag.u.u_tex, 0);
    upload(v, ix);
    attrib(progTag, "a_pos", 2, 7, 0); attrib(progTag, "a_off", 2, 7, 2); attrib(progTag, "a_uv", 2, 7, 4); attrib(progTag, "a_alpha", 1, 7, 6);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, shown.length * 6, gl.UNSIGNED_INT, 0);
  }

  /* ---------- a tap: the trip's stops ahead with their times ---------- */
  function tap(q) {
    const p = P[q.pi];
    const stops = p.s.map((s, i) => ({ id: s, name: T.stops[s][0], sec: q.t0 + p.o[i] + (q.lag || 0), past: i <= q.k, pos: [T.stops[s][1], T.stops[s][2]] }));
    onTap({ line: p.line, kind: p.kind, colour: p.hex, towards: stops[stops.length - 1].name, stops, shape: p.g, pos: [q.x, q.y], live: q.live, lag: q.lag });
  }
  // the dots and models are drawn, not elements: a click finds the nearest one within a finger's width
  // a tap counts anywhere on a vehicle: on its badge (where it is drawn, lifted above a model close up) or anywhere along
  // its body from front to back, with a finger's width around it
  function hit(point) {
    const z = map.getZoom();
    if (!on || z < 13) return false;
    const reach = matchMedia("(pointer: coarse)").matches ? 26 : 16, lift = z >= MODELS_FROM ? 20 : 0;
    let best = null, bd = reach;
    for (const q of z < 15.5 ? shown.filter((f) => f.a > 0.5 && live.includes(f.q)).map((f) => f.q) : live) {
      const p = P[q.pi], B = BODY[p.kind] || BODY.bus, f = map.project([q.x, q.y]);
      // the badge
      let d = Math.hypot(f.x - point.x, f.y - lift - point.y);
      // the body: the line from its front back along the track
      if (z >= 15) {
        const [bx, by] = shapeAt(p, q.along - B.parts * B.len), b = map.project([bx, by]);
        const dx = b.x - f.x, dy = b.y - f.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((point.x - f.x) * dx + (point.y - f.y) * dy) / l2)) : 0;
        d = Math.min(d, Math.hypot(f.x + dx * t - point.x, f.y + dy * t - point.y));
      }
      if (d < bd) { bd = d; best = q; }
    }
    if (best) tap(best);
    return !!best;
  }

  let lastInput = performance.now();
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  for (const ev of ["movestart", "click", "touchstart", "mousedown", "wheel"]) map.on(ev, () => { lastInput = performance.now(); map.triggerRepaint(); });
  // back in front: draw again (no frames are asked for while the page is hidden)
  document.addEventListener("visibilitychange", () => { if (!document.hidden) map.triggerRepaint(); });
  // for the browser tests (?test): where the vehicles in view are
  if (new URLSearchParams(location.search).has("test")) window.__vehicles = () => live.map((q) => ({ x: q.x, y: q.y, line: P[q.pi].line, under: q.under, live: q.live, lag: q.lag, key: q.key, last: q.k >= P[q.pi].s.length - 2, kind: P[q.pi].kind, under: q.under }));
  map.triggerRepaint();
  return {
    hit,
    show(v) { on = v; map.triggerRepaint(); },
  };
}

/* ---------- shaders ---------- */
const TAG_VS = `#version 300 es
uniform mat4 u_matrix; uniform vec2 u_px; in vec2 a_pos; in vec2 a_off; in vec2 a_uv; in float a_alpha; out vec2 v_uv; out float v_alpha;
void main() {
  v_uv = a_uv; v_alpha = a_alpha;
  vec4 c = u_matrix * vec4(a_pos, 0.0, 1.0);
  c.xy += vec2(a_off.x, -a_off.y) * u_px * c.w;   // a fixed number of pixels around the point on screen
  gl_Position = c;
}`;
const TAG_FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; in vec2 v_uv; in float v_alpha; out vec4 o;
void main() { o = texture(u_tex, v_uv) * v_alpha; }`;
const BOX_VS = `#version 300 es
uniform mat4 u_matrix; in vec3 a_pos; in vec2 a_uv; in vec4 a_face; in vec3 a_body; in vec3 a_stripe; in float a_shade;
out vec2 v_uv; flat out vec4 v_face; out vec3 v_body; out vec3 v_stripe; out float v_shade;
void main() { v_uv = a_uv; v_face = a_face; v_body = a_body; v_stripe = a_stripe; v_shade = a_shade; gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
// the painting, in metres on each face: windows with pillars between them on the sides, a dark skirt, a band in the
// line's colour on the U-Bahn, the windscreen on the front, the roof light with its kit; all edges smoothed, so no
// zoom shows pixels
const BOX_FS = `#version 300 es
precision highp float; uniform float u_ghost;
in vec2 v_uv; flat in vec4 v_face; in vec3 v_body; in vec3 v_stripe; in float v_shade; out vec4 o;
float band(float x, float a, float b) { float w = fwidth(x) * 1.2; return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
void main() {
  vec3 body = v_body, glass = vec3(0.10, 0.14, 0.20), ink = vec3(0.05, 0.07, 0.11);
  vec3 c = body;
  float f = v_face.x, u = v_uv.x, h = v_uv.y;
  float flags = v_face.y, len = v_face.z, wid = v_face.w;
  bool front = mod(floor(flags / 2.0), 2.0) > 0.5, back = mod(floor(flags / 4.0), 2.0) > 0.5, panto = flags >= 8.0;
  if (f < 0.5) {
    // the roof, as seen from above: the body's colour a little deeper, a dark rim, grey kit on it (an air unit on
    // every part, a pantograph on every other part of a tram), the windscreen sloping away at the front
    c = body * 0.9;
    float rim = 1.0 - band(u, 0.22, len - 0.22) * band(h, 0.2, wid - 0.2);
    c = mix(c, ink, rim * 0.85);
    float unit = band(u, len * 0.5 - 1.1, len * 0.5 + 1.1) * band(h, wid * 0.22, wid * 0.78);
    c = mix(c, vec3(0.70, 0.72, 0.75), unit);
    c = mix(c, vec3(0.45, 0.47, 0.50), unit * band(fract(u * 2.5), 0.0, 0.12));
    if (panto) {
      float arm = band(u, len * 0.22 - 0.06, len * 0.22 + 0.06) + band(u, len * 0.22 + 1.1, len * 0.22 + 1.22);
      float bar = band(h, wid * 0.15, wid * 0.85) * band(u, len * 0.22, len * 0.22 + 1.2);
      c = mix(c, vec3(0.16, 0.18, 0.21), clamp(arm * band(h, wid * 0.15, wid * 0.85) + bar * band(fract(h * 3.0), 0.0, 0.25), 0.0, 1.0));
    }
    if (front) c = mix(c, glass + vec3(0.08), band(u, len - 0.9, len - 0.22) * band(h, 0.2, wid - 0.2));
    if (back) c = mix(c, glass + vec3(0.04), band(u, 0.22, 0.6) * band(h, 0.35, wid - 0.35));
  } else if (f < 1.5) {              // a side: skirt, windows between pillars, a band in the line's colour
    float win = band(h, 1.25, 2.55) * (1.0 - band(fract(u / 1.55), 0.0, 0.11));
    c = mix(c, ink, band(h, 0.0, 0.42));
    c = mix(c, v_stripe, mod(flags, 2.0) * band(h, 0.92, 1.2));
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
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
