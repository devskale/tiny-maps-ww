// Aircraft over the map, where the ADS-B receivers saw them a moment ago (relay/air.mjs, one URL: docs/aircraft.md).
// A reading every few seconds; in between each aircraft flies on along its track at its speed (dead reckoning), and a
// new reading is blended in over three seconds, never backwards. Drawn straight onto the map's WebGL canvas:
// - a small model per aircraft (small plane, regional jet, narrow body, wide body, helicopter) at its height above
//   the ground, with its airline's colour on the tail, its shadow on the ground and, in 3D, a line down to it
// - from mid zoom its callsign as a badge, in the airline's colour
// Far out a model keeps a least size on screen, so a jet stays a jet and not a dot.

const R = Math.PI / 180, FT = 0.3048, KT = 1852 / 3600, EARTH = 40075016.686;
// how many pixels long a model is at least (per kind), and how long it really is (metres)
const KIND = { S: { len: 9, px: 20 }, H: { len: 13, px: 22 }, R: { len: 30, px: 28 }, N: { len: 38, px: 32 }, W: { len: 64, px: 40 } };
// the airlines' colours (by the callsign's first three letters): the tail and the badge; white text must stay readable
const AIRLINE = {
  AUA: "#C8102E", DLH: "#05164D", GEC: "#05164D", RYR: "#073590", RUK: "#073590", MAY: "#073590", EZY: "#E05A00", EJU: "#E05A00", EZS: "#E05A00",
  EIN: "#006E4A", SHT: "#1B3A70", WZZ: "#C6007E", WMT: "#C6007E", WUK: "#C6007E", BAW: "#1B3A70", AFR: "#002157", KLM: "#0077B6", SWR: "#D5001F", EDW: "#D5001F", AEE: "#0B3E7B",
  TAP: "#C8102E", IBE: "#C8102E", VLG: "#8A6D00", SAS: "#000F4D", FIN: "#0B1560", LOT: "#1A3B73", CSA: "#B0001A", TRA: "#00804A", TVF: "#00804A",
  TVS: "#0071A4", THY: "#C8102E", UAE: "#B5121B", QTR: "#5C0632", ETD: "#7A5C12", EVA: "#00704A", ELY: "#003F87", CFG: "#8A6500", SXS: "#9A6A00",
  BTI: "#4F6B08", ROT: "#002B7F", ASL: "#1E3C78", CTN: "#00337F", ITY: "#0A3279", EWG: "#8A1550", OCN: "#13294B", BEL: "#B5121B", LDM: "#B5121B",
  ENT: "#B5121B", NOZ: "#B5121B", NAX: "#B5121B", DAL: "#003268", UAL: "#002244", AAL: "#36495A", AIC: "#B5121B", CCA: "#B5121B", SIA: "#0A2E6E",
  ICE: "#003A70", AEA: "#0B2C5F", VOE: "#B00045", AHY: "#3A3A3A", MSR: "#002F6C", RJA: "#7A1F2B", KAL: "#1E5AA8", JAL: "#B5121B", ANA: "#13448F",
  SVA: "#00573F", GWI: "#8A1550", HOP: "#002157", CLH: "#05164D", DLA: "#05164D", WIF: "#9E1B32", NSZ: "#B5121B", SBI: "#4F6B08", PGT: "#B5121B",
  ABY: "#B5121B", LGL: "#B5121B", KZR: "#4A2A6A", UZB: "#0068A8", FDB: "#0A4D8C", OAW: "#00337F", TOM: "#0076B6", EXS: "#B5121B", BBD: "#3A3A3A",
};
const NONE = "#556479";

export function startAircraft(map, maplibregl, { base, fps = "30", paused = () => false, onTap = () => {}, minZoom = 6, beforeId } = {}) {
  let on = true, fpsMode = fps, gl = null;
  const planes = new Map();              // hex -> its state, see take()
  let offset = null;                     // the relay's clock minus ours, in seconds
  let sources = [], lastOk = 0, failing = 0;
  const TEST = new URLSearchParams(location.search).has("test");
  const stats = { frames: 0, ms: 0, max: 0, drawn: 0, readings: 0, back: 0 };
  if (TEST) window.__airStats = stats;

  /* ---------- the readings ---------- */
  let pollTimer = 0, busy = false, lastInput = performance.now(), want = null;
  const relayNow = () => Date.now() / 1000 + (offset ?? 0);
  function every() {
    const z = map.getZoom();
    return z >= 9 ? 2000 : z >= 6 ? 4000 : 8000;
  }
  function schedule(ms = every()) { clearTimeout(pollTimer); pollTimer = setTimeout(poll, ms); }
  async function poll() {
    pollTimer = 0;
    // nothing while hidden, switched off, navigating, too far out, or left alone for a quarter of an hour
    if (!on || document.hidden || paused() || map.getZoom() < minZoom || performance.now() - lastInput > 900000) { clear(); return; }
    if (busy) return schedule();
    busy = true;
    try {
      const b = map.getBounds(), z = Math.round(map.getZoom());
      // the view and a quarter more on each side, on a grid of a quarter degree: the same question for nearby views
      const padX = (b.getEast() - b.getWest()) / 4, padY = (b.getNorth() - b.getSouth()) / 4, q = 4;
      const box = [Math.floor((b.getWest() - padX) * q) / q, Math.floor((b.getSouth() - padY) * q) / q, Math.ceil((b.getEast() + padX) * q) / q, Math.ceil((b.getNorth() + padY) * q) / q];
      box[0] = Math.max(-180, box[0]); box[2] = Math.min(180, box[2]); box[1] = Math.max(-85, box[1]); box[3] = Math.min(85, box[3]);
      want = box;
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(`${base}?b=${box.join(",")}&z=${z}`, { signal: ctl.signal, cache: "no-store" }).finally(() => clearTimeout(t));
      if (!r.ok) throw new Error(r.status);
      take(await r.json(), box);
      lastOk = Date.now(); failing = 0;
    } catch { failing++; }
    finally { busy = false; }
    // (failing: less often, up to once a minute)
    schedule(failing ? Math.min(60000, every() * 2 ** failing) : every());
  }
  function clear() { if (planes.size) { planes.clear(); map.triggerRepaint(); } }
  // a reading: each aircraft's new base (where it was at what time, how fast and which way), and the error between where
  // it is drawn now and where the new base puts it, which fades out over three seconds
  function take(j, box) {
    const localNow = Date.now() / 1000, off = j.now - localNow;
    offset = offset == null || Math.abs(off - offset) > 5 ? off : offset + (off - offset) * 0.2;
    sources = j.src || [];
    stats.readings++;
    const seen = new Set();
    for (const row of j.ac || []) {
      const [hex, cs, t, r, lat, lon, alt, gs, trk, vr, age, cls, st, ground] = row;
      seen.add(hex);
      let p = planes.get(hex);
      const h = alt == null ? 0 : Math.max(0, alt * FT - (ground || 0));
      const b = { lat, lon, h, gs: (gs || 0) * KT, trk: trk ?? p?.base.trk ?? 0, vr: alt == null ? 0 : ((vr || 0) * FT) / 60, t0: j.now - (age || 0), air: alt != null };
      if (!p) {
        p = { hex, pose: null, err: [0, 0, 0], errAt: 0, hdg: b.trk, roll: 0, fade: 0, miss: 0, slot: -1 };
        planes.set(hex, p);
      } else if (p.pose) {
        // where it is drawn now against where the new base has it now: the difference fades out, never jumping back
        const n = predict(b, relayNow());
        const e = enu(n.lat, n.lon, p.pose.lat, p.pose.lon);
        if (Math.hypot(e[0], e[1]) > 3000) p.err = [0, 0, 0];
        else p.err = [e[0], e[1], p.pose.h - n.h];
        p.errAt = performance.now();
      }
      Object.assign(p, { cs, t, r, cls: KIND[cls] ? cls : "N", st, alt, gsKt: gs, vrFpm: vr, base: b, seen: Date.now(), miss: 0, colour: AIRLINE[/^[A-Z]{3}\d/.test(cs) ? cs.slice(0, 3) : ""] || NONE });
      if (p.label !== (cs || r || hex.toUpperCase())) { p.label = cs || r || hex.toUpperCase(); p.slot = -1; }
    }
    // one in the asked box but not in the answer: gone from the readings (landed out of reach, out of range); after
    // two such answers it fades out
    for (const [hex, p] of planes) {
      if (seen.has(hex)) continue;
      const q = p.pose || p.base;
      if (q.lon >= box[0] && q.lon <= box[2] && q.lat >= box[1] && q.lat <= box[3]) p.miss++;
      else p.miss = 9;
    }
    map.triggerRepaint();
  }
  // where a base puts an aircraft at a time (seconds, the relay's clock): on along its track, at most 25 s on
  function predict(b, T) {
    const dt = Math.max(0, Math.min(25, T - b.t0)), d = b.gs * dt, tr = b.trk * R;
    const lat = b.lat + (d * Math.cos(tr)) / 111320, lon = b.lon + (d * Math.sin(tr)) / (111320 * Math.cos(b.lat * R));
    const h = b.air ? Math.max(0, b.h + b.vr * Math.min(dt, 15)) : 0;
    return { lat, lon, h };
  }
  // the metres east and north from one point to another (and nothing up)
  const enu = (lat0, lon0, lat1, lon1) => [(lon1 - lon0) * 111320 * Math.cos(lat0 * R), (lat1 - lat0) * 111320];

  // every frame: each aircraft's pose (place, height, heading, bank), never behind where it was drawn
  let lastPoseAt = performance.now();
  function poses(now) {
    const T = relayNow(), dt = Math.min(0.5, (now - lastPoseAt) / 1000);
    lastPoseAt = now;
    for (const [hex, p] of planes) {
      const stale = Date.now() - p.seen > 30000 || p.miss >= 2;
      p.fade = Math.max(0, Math.min(1, p.fade + (stale ? -dt * 2 : dt * 3)));
      if (stale && p.fade <= 0) { planes.delete(hex); continue; }
      const n = predict(p.base, T);
      const k = Math.max(0, 1 - (now - p.errAt) / 3000), f = k * k * (3 - 2 * k);
      let lat = n.lat + (p.err[1] * f) / 111320, lon = n.lon + (p.err[0] * f) / (111320 * Math.cos(n.lat * R)), h = Math.max(0, n.h + p.err[2] * f);
      if (p.pose && p.base.gs > 2) {
        // (never backwards along its heading: it holds still a moment instead)
        const [e, nn] = enu(p.pose.lat, p.pose.lon, lat, lon), ux = Math.sin(p.base.trk * R), uy = Math.cos(p.base.trk * R);
        const along = e * ux + nn * uy;
        if (along < 0 && along > -3000) {
          lat -= (along * uy) / 111320; lon -= (along * ux) / (111320 * Math.cos(lat * R));
          if (TEST && along < -0.5) stats.back++;
        }
      }
      // the heading turns towards the track, at most 12 degrees a second (a new track by a reading is not a jerk);
      // the turn banks the model
      const want = p.base.trk, diff = ((want - p.hdg + 540) % 360) - 180;
      const turn = Math.abs(diff) > 120 || !p.pose ? diff : Math.max(-12 * dt, Math.min(12 * dt, diff));
      p.hdg = (p.hdg + turn + 360) % 360;
      const rate = dt > 0 ? turn / dt : 0;
      p.roll += (Math.max(-25, Math.min(25, rate * 2.2)) - p.roll) * Math.min(1, dt * 3);
      p.pose = { lat, lon, h };
    }
  }

  /* ---------- drawing ---------- */
  let geo = null, prog = null, progTag = null, vao = null, inst = new Float32Array(16 * 64), instBuf = null, tagBuf = null, tagIdx = null, tagCap = 0;
  let lastMatrix = null, origin = [0, 0], nextFrame = 0, drawn = [];
  const matrixOf = (o) => {
    const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
    const c = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0);
    origin = [c.x, c.y];
    const out = new Float64Array(M);
    for (let i = 0; i < 4; i++) out[12 + i] = M[i] * c.x + M[4 + i] * c.y + M[12 + i];
    return new Float32Array(out);
  };
  const merc = (lon, lat) => [(180 + lon) / 360, (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360];
  // the height drawn: true up to 1000 m, above that 40 % of the rest (a jet at 11 km is drawn at 5 km, still below the
  // camera of a tilted city view; an approach looks as it is)
  const drawnHeight = (h) => (h < 1000 ? h : 1000 + (h - 1000) * 0.4);
  const metresPerPx = (lat, z) => (EARTH * Math.cos(lat * R)) / (512 * 2 ** z);

  const modelLayer = {
    id: "aircraft", type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost, see app.js: what was made in the old one is void, made anew)
    onAdd(_, g) { if (gl) dropGl(false); gl = g; },
    onRemove() { dropGl(true); },
    render(g, o) {
      drawn = [];
      const z = map.getZoom();
      if (!on || z < minZoom || paused() || !planes.size) { pace(0, 0); return; }
      const t0 = TEST ? performance.now() : 0;
      const now = performance.now();
      poses(now);
      const m = matrixOf(o);
      lastMatrix = m;
      if (!prog) setup();
      const pitch = map.getPitch(), c = map.getCenter();
      const mpp = metresPerPx(c.lat, z);
      // per aircraft three instances at most: its model, its shadow, and (tilted) the line down to its shadow
      let n = 0, fastest = 0;
      const need = planes.size * 3 * 16;
      if (inst.length < need) inst = new Float32Array(need * 2);
      const byMesh = [[], [], [], [], [], [], []];   // S R N W H shadow stalk
      const MESH = { S: 0, R: 1, N: 2, W: 3, H: 4 };
      for (const p of planes.values()) {
        if (!p.pose) continue;
        const { lat, lon, h } = p.pose, kd = KIND[p.cls];
        const [mx, my] = merc(lon, lat), mpu = EARTH * Math.cos(lat * R);   // metres per Mercator unit here
        const k = Math.max(1, (kd.px * mpp) / kd.len), s = k / mpu, hz = drawnHeight(h) / mpu;
        // out of sight: behind the camera or well beyond the screen's edges
        const x = mx - origin[0], y = my - origin[1];
        const w = m[3] * x + m[7] * y + m[11] * hz + m[15];
        if (w <= 0) continue;
        const sx = (m[0] * x + m[4] * y + m[8] * hz + m[12]) / w, sy = (m[1] * x + m[5] * y + m[9] * hz + m[13]) / w;
        if (Math.abs(sx) > 1.3 || Math.abs(sy) > 1.3) continue;
        drawn.push({ p, sx, sy, x, y, hz, s });
        fastest = Math.max(fastest, (p.base.gs || 0) / mpp);
        const ux = Math.sin(p.hdg * R), uy = Math.cos(p.hdg * R);
        const climb = p.base.air && p.base.gs > 20 ? Math.max(-0.2, Math.min(0.25, Math.atan2(p.base.vr, p.base.gs))) : 0;
        const [cr, cg, cb] = hex3(p.colour);
        byMesh[MESH[p.cls]].push([x, y, hz, ux, uy, s, climb, p.roll * R, cr, cg, cb, p.fade, 0]);
        // the shadow, fainter the higher it flies
        byMesh[5].push([x, y, 0.15 / mpu, ux, uy, s * kd.len * 0.55, 0, 0, 0, 0, 0, p.fade * Math.max(0.12, 0.42 * (1 - h / 3000)), 0]);
        if (pitch > 20 && h > 30 && z >= 9) byMesh[6].push([x, y, 0, 1, 0, (1.2 * mpp) / mpu, 0, 0, 0.04, 0.07, 0.12, p.fade * 0.55, drawnHeight(h) / mpu]);
      }
      stats.drawn = drawn.length;
      for (let mi = 0; mi < byMesh.length; mi++) for (const a of byMesh[mi]) { inst.set(a, n * 16); n++; }
      if (n) {
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, n * 16), gl.DYNAMIC_DRAW);
        gl.useProgram(prog.p);
        gl.uniformMatrix4fv(prog.u.u_matrix, false, m);
        gl.uniform1f(prog.u.u_dash, (7 * mpp) / (EARTH * Math.cos(c.lat * R)));
        gl.uniform1f(prog.u.u_pxm, mpp / (EARTH * Math.cos(c.lat * R)));
        gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true);
        gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(vao);
        // the shadows and lines first (no depth written), then each model's outline (no depth written), then the models
        const order = [5, 6, -1, 0, 1, 2, 3, 4];
        const starts = []; { let a = 0; for (let mi = 0; mi < byMesh.length; mi++) { starts[mi] = a; a += byMesh[mi].length; } }
        for (const mi of order) {
          if (mi === -1) {
            // the outline: every model a little larger, in ink, behind its own body
            gl.depthMask(false); gl.depthFunc(gl.LEQUAL); gl.uniform1f(prog.u.u_outline, 1);
            for (let k = 0; k < 5; k++) drawMesh(k, starts[k], byMesh[k].length);
            gl.uniform1f(prog.u.u_outline, 0);
            continue;
          }
          const cnt = byMesh[mi].length;
          if (!cnt) continue;
          if (mi >= 5) { gl.depthMask(false); gl.depthFunc(gl.LEQUAL); } else { gl.depthMask(true); gl.depthFunc(gl.LEQUAL); }
          drawMesh(mi, starts[mi], cnt);
        }
        gl.depthMask(true);
        gl.bindVertexArray(null);
      }
      if (TEST) { const dt = performance.now() - t0; stats.frames++; stats.ms += dt; stats.max = Math.max(stats.max, dt); }
      pace(drawn.length, fastest);
    },
  };
  function drawMesh(mi, start, count) {
    if (!count) return;
    const g = geo.meshes[mi];
    const baseOff = start * 16 * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [name, size, off] of INST) {
      const loc = prog.a[name];
      if (loc != null && loc >= 0) gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 64, baseOff + off * 4);
    }
    gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, g.first * 2, count);
  }
  const INST = [["i_pos", 3, 0], ["i_dir", 2, 3], ["i_s", 1, 5], ["i_att", 2, 6], ["i_col", 4, 8], ["i_h", 1, 12]];
  let planeVb = null, planeIb = null;
  // every GL object of the aircraft: deleted when the layer leaves the map, or only forgotten when the context they
  // were made in is lost (then made anew on first use, see setup and the badges' atlas)
  function dropGl(del) {
    if (del && gl) {
      for (const p of [prog, progTag]) if (p) gl.deleteProgram(p.p);
      for (const b of [instBuf, tagBuf, tagIdx, planeVb, planeIb]) if (b) gl.deleteBuffer(b);
      if (vao) gl.deleteVertexArray(vao);
      if (atlasTex) gl.deleteTexture(atlasTex);
    }
    prog = progTag = vao = instBuf = tagBuf = tagIdx = planeVb = planeIb = atlasTex = null;
    tagCap = 0; atlasDirty = true;
  }
  function setup() {
    geo ||= geometry();
    prog = program(gl, PLANE_VS, PLANE_FS);
    progTag = program(gl, TAG_VS, TAG_FS);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = (planeVb = gl.createBuffer()), ib = (planeIb = gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, geo.v, gl.STATIC_DRAW);
    for (const [name, size, off] of [["a_p", 3, 0], ["a_n", 3, 3], ["a_m", 1, 6], ["a_o", 3, 7]]) {
      const loc = prog.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 40, off * 4); gl.vertexAttribDivisor(loc, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.ix, gl.STATIC_DRAW);
    instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [name] of INST) {
      const loc = prog.a[name];
      if (loc == null || loc < 0) continue;
      gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    tagBuf = gl.createBuffer(); tagIdx = gl.createBuffer();
  }

  /* ---------- the badges: the callsign in the airline's colour, above the model, from mid zoom ---------- */
  const SW = 128, SH = 32, COLS = 8, ROWS = 32, slots = new Map();
  let atlas = null, atlasTex = null, atlasDirty = false, tagV = new Float32Array(64 * 32), slotUse = 0;
  function slotFor(p) {
    if (p.slot >= 0 && slots.get(p.slot)?.hex === p.hex && slots.get(p.slot)?.label === p.label) { slots.get(p.slot).seen = ++slotUse; return p.slot; }
    let slot = -1;
    if (slots.size < COLS * ROWS) slot = slots.size;
    else { let old = Infinity; for (const [k, v] of slots) if (v.seen < old) { old = v.seen; slot = k; } }
    slots.set(slot, { hex: p.hex, label: p.label, seen: ++slotUse });
    if (!atlas) { atlas = document.createElement("canvas"); atlas.width = SW * COLS; atlas.height = SH * ROWS; }
    const g = atlas.getContext("2d"), x = (slot % COLS) * SW, y = Math.floor(slot / COLS) * SH;
    g.clearRect(x, y, SW, SH);
    g.font = '700 22px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    const w = Math.min(SW - 2, Math.ceil(g.measureText(p.label).width) + 16);
    p.tagW = w;
    g.fillStyle = "#0A121E"; rr(g, x + 1, y + 1, w, SH - 2, 6); g.fill();
    g.fillStyle = p.colour; rr(g, x + 3.5, y + 3.5, w - 5, SH - 7, 4); g.fill();
    g.fillStyle = "#FFFFFF"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(p.label, x + 1 + w / 2, y + SH / 2 + 1, w - 8);
    atlasDirty = true;
    p.slot = slot;
    return slot;
  }
  const badgeLayer = {
    id: "aircraft-badges", type: "custom", renderingMode: "3d",
    render(g, o) {
      const z = map.getZoom();
      if (!on || z < 9 || !drawn.length || !progTag) return;
      const m = lastMatrix || matrixOf(o);
      // (a badge only where it does not cover another, far out: on screen in a grid of 60 by 24 px)
      const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight, taken = new Set();
      const list = drawn.slice().sort((a, b) => (b.p.base.air - a.p.base.air) || (a.p.hex < b.p.hex ? -1 : 1));
      let n = 0;
      if (tagV.length < list.length * 28) tagV = new Float32Array(list.length * 56);
      for (const d of list) {
        const px = ((d.sx + 1) / 2) * W, py = ((1 - d.sy) / 2) * H;
        if (z < 12) { const k = Math.floor(px / 60) + ":" + Math.floor(py / 24); if (taken.has(k)) continue; taken.add(k); }
        const slot = slotFor(d.p), w = d.p.tagW || 80, sc = z < 11 ? 0.62 : 0.72, hw = (w * sc) / 2, hh = (SH * sc) / 2 - 1, lift = 22;
        const u0 = ((slot % COLS) * SW + 1) / atlas.width, u1 = ((slot % COLS) * SW + 1 + w) / atlas.width;
        const v0 = (Math.floor(slot / COLS) * SH) / atlas.height, v1 = (Math.floor(slot / COLS) * SH + SH) / atlas.height, a = d.p.fade;
        let i = n * 32;
        for (const [ox, oy, u, v] of [[-hw, -hh - lift, u0, v0], [hw, -hh - lift, u1, v0], [hw, hh - lift, u1, v1], [-hw, hh - lift, u0, v1]]) {
          tagV[i] = d.x; tagV[i + 1] = d.y; tagV[i + 2] = d.hz; tagV[i + 3] = ox; tagV[i + 4] = oy; tagV[i + 5] = u; tagV[i + 6] = v; tagV[i + 7] = a; i += 8;
        }
        d.tag = [px - hw, py - hh - lift - hh, px + hw, py + hh - lift + hh];
        n++;
      }
      if (!n) return;
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      if (!atlasTex) {
        atlasTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        atlasDirty = true;
      } else gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      if (atlasDirty) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); atlasDirty = false; }
      gl.useProgram(progTag.p);
      gl.uniformMatrix4fv(progTag.u.u_matrix, false, m);
      gl.uniform2f(progTag.u.u_px, (2 * devicePixelRatio) / gl.drawingBufferWidth, (2 * devicePixelRatio) / gl.drawingBufferHeight);
      gl.uniform1i(progTag.u.u_tex, 0);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, tagBuf); gl.bufferData(gl.ARRAY_BUFFER, tagV.subarray(0, n * 32), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tagIdx);
      if (n > tagCap) {
        tagCap = Math.max(64, n * 2);
        const ix = new Uint16Array(tagCap * 6);
        for (let k = 0; k < tagCap; k++) { const a = k * 4; ix.set([a, a + 1, a + 2, a, a + 2, a + 3], k * 6); }
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      }
      for (const [name, size, off] of [["a_pos", 3, 0], ["a_off", 2, 3], ["a_uv", 2, 5], ["a_alpha", 1, 7]]) {
        const loc = progTag.a[name];
        if (loc == null || loc < 0) continue;
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off * 4);
      }
      gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
    },
  };

  // the next frame: while aircraft are in view about 30 a second (60 if chosen), but never more often than they move a
  // pixel (far out a jet crosses a pixel in a quarter second or more); to save power at most 10 a second. None while
  // none is in view: the readings ask for a frame when they come
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  function pace(count, pxPerSec) {
    if (!count || nextFrame || document.hidden) return;
    let ms = fpsMode === "60" ? 1000 / 60 : 1000 / 30;
    if (pxPerSec > 0) ms = Math.max(ms, Math.min(1000, 1000 / pxPerSec));
    if (fpsMode === "eco" || calm.matches) ms = Math.max(ms, 100);
    nextFrame = setTimeout(() => { nextFrame = 0; if (!document.hidden) map.triggerRepaint(); }, Math.max(0, ms - 4));
  }

  map.addLayer(modelLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer(badgeLayer);

  for (const ev of ["movestart", "click", "touchstart", "mousedown", "wheel"]) map.on(ev, () => { lastInput = performance.now(); if (!pollTimer && !busy) schedule(0); });
  // a view somewhere else (a jump, a search): read at once, not after the pause
  map.on("moveend", () => {
    const b = map.getBounds();
    // (or no reading under way at all: zoomed in from too far out, the readings had stopped)
    if (!want || b.getWest() < want[0] || b.getEast() > want[2] || b.getSouth() < want[1] || b.getNorth() > want[3] || (!pollTimer && !busy)) schedule(150);
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { schedule(0); map.triggerRepaint(); } });
  schedule(0);

  // a tap: the nearest aircraft (its model or its badge) within a finger's width
  function hit(point) {
    if (!on || !drawn.length) return false;
    const reach = matchMedia("(pointer: coarse)").matches ? 28 : 18;
    const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight;
    let best = null, bd = reach;
    for (const d of drawn) {
      const px = ((d.sx + 1) / 2) * W, py = ((1 - d.sy) / 2) * H;
      let dd = Math.hypot(px - point.x, py - point.y);
      if (d.tag && point.x >= d.tag[0] && point.x <= d.tag[2] && point.y >= d.tag[1] && point.y <= d.tag[3]) dd = 0;
      if (dd < bd) { bd = dd; best = d.p; }
    }
    if (best) onTap(best.hex);
    return !!best;
  }
  function get(hex) {
    const p = planes.get(hex);
    if (!p || !p.pose) return null;
    return { hex, cs: p.cs, t: p.t, r: p.r, cls: p.cls, st: p.st, alt: p.alt, gs: p.gsKt, vr: p.vrFpm, trk: p.base.trk, ground: !p.base.air,
      lat: p.pose.lat, lon: p.pose.lon, colour: p.colour, label: p.label, age: Date.now() - p.seen };
  }
  // (?test: every aircraft, and where those drawn are on screen)
  if (TEST) window.__aircraft = () => {
    const W = map.getCanvas().clientWidth, H = map.getCanvas().clientHeight, at = new Map(drawn.map((d) => [d.p.hex, [((d.sx + 1) / 2) * W, ((1 - d.sy) / 2) * H]]));
    return [...planes.values()].map((p) => ({ hex: p.hex, cs: p.cs, cls: p.cls, st: p.st, pose: p.pose, hdg: p.hdg, trk: p.base?.trk, gs: p.base?.gs, screen: at.get(p.hex) || null }));
  };
  return {
    hit, get,
    show(v) { on = v; if (v) schedule(0); else { clearTimeout(pollTimer); pollTimer = 0; clear(); } map.triggerRepaint(); },
    fps(mode) { fpsMode = mode; map.triggerRepaint(); },
    sources: () => sources,
    colour: (cs) => AIRLINE[/^[A-Z]{3}\d/.test(cs || "") ? cs.slice(0, 3) : ""] || NONE,
    ok: () => Date.now() - lastOk < 30000,
  };
}

/* ---------- shaders ---------- */
// one corner of a model: in its own metres (x forward, y left, z up), banked (roll about x), pitched (about y), turned
// to its heading (i_dir: east and north of its nose) and moved to its place (i_pos: Mercator, relative to the middle of
// the view; i_s: Mercator units per model metre, already enlarged far out). The line down to the shadow is a unit box
// stretched to the height (i_h). The outline pass pushes every corner out along its normal and paints it in ink
const PLANE_VS = `#version 300 es
uniform mat4 u_matrix; uniform float u_outline; uniform float u_pxm;
in vec3 a_p; in vec3 a_n; in float a_m; in vec3 a_o;
in vec3 i_pos; in vec2 i_dir; in float i_s; in vec2 i_att; in vec4 i_col; in float i_h;
out vec3 v_n; out vec3 v_c; out float v_a; out float v_m; out float v_z; out vec2 v_uv;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
void main() {
  vec3 p = a_p, n = a_n;
  v_m = a_m; v_uv = a_p.xy;
  if (a_m > 6.5) {
    // the line from the ground up to the aircraft
    vec3 q = vec3(i_pos.xy + vec2(p.x, -p.y) * i_s, p.z * i_h);
    v_z = p.z * i_h; v_n = vec3(0.0, 0.0, 1.0); v_c = i_col.rgb; v_a = i_col.a;
    gl_Position = u_matrix * vec4(q, 1.0);
    return;
  }
  mat3 att = ry(-i_att.x) * rx(i_att.y);
  // (the outline about a pixel and a half wide, whatever the model's size)
  // (along the corner's normal averaged over the faces that meet there, so the outline is one closed hull)
  if (u_outline > 0.5 && a_m < 5.5) p += a_o * 1.5 * u_pxm / i_s;
  p = att * p; n = att * n;
  vec2 f = i_dir, l = vec2(-i_dir.y, i_dir.x);
  vec2 en = f * p.x + l * p.y;
  vec2 ne = f * n.x + l * n.y;
  vec3 q = vec3(i_pos.xy + vec2(en.x, -en.y) * i_s, i_pos.z + p.z * i_s);
  v_n = vec3(ne, n.z); v_c = i_col.rgb; v_a = i_col.a; v_z = 0.0;
  if (u_outline > 0.5) v_m = -1.0;
  gl_Position = u_matrix * vec4(q, 1.0);
}`;
// the paint: white body, the airline's colour on the tail, dark windows, grey engines, a light belly; the sun from
// the north-east and high as on the vehicles; the shadow a soft dark patch, the line dashed
const PLANE_FS = `#version 300 es
precision highp float; uniform float u_dash;
in vec3 v_n; in vec3 v_c; in float v_a; in float v_m; in float v_z; in vec2 v_uv; out vec4 o;
void main() {
  if (v_m < -0.5) { o = vec4(0.04, 0.07, 0.12, 1.0) * v_a; return; }
  int m = int(floor(v_m + 0.5));
  if (m == 5) {
    // the shadow: v_uv in model metres, an ellipse of the model's size
    vec2 q = v_uv / vec2(1.0, 1.0);
    float a = 1.0 - smoothstep(0.55, 1.0, length(q));
    o = vec4(0.04, 0.07, 0.12, 1.0) * a * v_a;
    return;
  }
  if (m == 7) { if (fract(v_z / max(u_dash, 1e-12)) > 0.55) discard; o = vec4(v_c, 1.0) * v_a; return; }
  vec3 c = vec3(0.93, 0.93, 0.92);
  if (m == 1) c = v_c;
  else if (m == 2) c = vec3(0.07, 0.09, 0.12);
  else if (m == 3) c = vec3(0.55, 0.6, 0.67);
  else if (m == 4) c = vec3(0.78, 0.8, 0.83);
  else if (m == 6) c = vec3(0.16, 0.18, 0.2);
  vec3 N = normalize(v_n), L = normalize(vec3(0.45, 0.62, 0.68));
  float lit = 0.58 + 0.42 * max(dot(N, L), 0.0) + 0.08 * N.z;
  o = vec4(c * lit, 1.0) * v_a;
}`;
const TAG_VS = `#version 300 es
uniform mat4 u_matrix; uniform vec2 u_px; in vec3 a_pos; in vec2 a_off; in vec2 a_uv; in float a_alpha; out vec2 v_uv; out float v_alpha;
void main() {
  v_uv = a_uv; v_alpha = a_alpha;
  vec4 c = u_matrix * vec4(a_pos, 1.0);
  c.xy += vec2(a_off.x, -a_off.y) * u_px * c.w;
  gl_Position = c;
}`;
const TAG_FS = `#version 300 es
precision mediump float; uniform sampler2D u_tex; in vec2 v_uv; in float v_alpha; out vec4 o;
void main() { o = texture(u_tex, v_uv) * v_alpha; }`;

/* ---------- the models: a few dozen faces each, in metres, built once (materials: 0 body, 1 tail, 2 windows,
   3 engines, 4 belly, 5 shadow, 6 rotor, 7 the line) ---------- */
function geometry() {
  const v = [], ix = [], meshes = [];
  const vert = (p, n, m) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); return v.length / 7 - 1; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // a flat face (three or four corners), its normal pointing away from `inside`
  function face(pts, m, inside) {
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    const c = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
    if (inside && (n[0] * (c[0] - inside[0]) + n[1] * (c[1] - inside[1]) + n[2] * (c[2] - inside[2])) < 0) n = n.map((x) => -x);
    const i = pts.map((p) => vert(p, n, m));
    ix.push(i[0], i[1], i[2]);
    if (i.length === 4) ix.push(i[0], i[2], i[3]);
  }
  // a body of revolution along x: stations [x, radius, z of its middle], n sides; the ends closed
  function tube(st, n, m, mBelly = null, mFront = null, y0 = 0) {
    const ring = (x, r, z) => Array.from({ length: n }, (_, k) => { const a = (k / n) * 2 * Math.PI; return [x, y0 + r * Math.cos(a), z + r * Math.sin(a) * 0.95]; });
    const rings = st.map(([x, r, z]) => ring(x, r, z));
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % n], c = rings[i + 1][(k + 1) % n], d = rings[i + 1][k];
      const low = a[2] < st[i][2] - st[i][1] * 0.3 && b[2] < st[i][2] - st[i][1] * 0.3;
      const mm = mFront != null && i === rings.length - 2 && a[2] > st[i][2] ? mFront : mBelly != null && low ? mBelly : m;
      const mid = [(st[i][0] + st[i + 1][0]) / 2, y0, (st[i][2] + st[i + 1][2]) / 2];
      face([a, d, c, b], mm, mid);
    }
    for (const [i, out] of [[0, -1], [rings.length - 1, 1]]) {
      const c = [st[i][0], y0, st[i][2]], r = rings[i];
      for (let k = 0; k < n; k++) face([c, r[k], r[(k + 1) % n]], m, [c[0] - out, 0, c[2]]);
    }
  }
  // a wing (or a tailplane): root at x0..x1 by the body, the tip swept back by `sweep` with its chord `tip`, half span
  // `span`, `thick` thick, raised `dz` at the tip (dihedral); both sides
  function wing(x0, x1, z, span, sweep, tip, thick, dz, m) {
    for (const side of [1, -1]) {
      const r0 = [x0, 0, z], r1 = [x1, 0, z], t1 = [x1 - sweep, side * span, z + dz], t0 = [x1 - sweep - tip, side * span, z + dz];
      const up = (p, d) => [p[0], p[1], p[2] + d];
      const top = [r0, r1, t1, t0].map((p) => up(p, thick / 2)), bot = [r0, r1, t1, t0].map((p) => up(p, -thick / 2));
      const mid = [(x0 + x1) / 2 - sweep / 2, (side * span) / 2, z - 5];
      face(top, m, mid);
      face(bot, m, [mid[0], mid[1], z + 5]);
      face([top[1], top[2], bot[2], bot[1]], m, [mid[0] - 5, mid[1], z]);
      face([top[0], top[3], bot[3], bot[0]], m, [mid[0] + 5, mid[1], z]);
      face([top[2], top[3], bot[3], bot[2]], m, [mid[0], 0, z]);
    }
  }
  // the fin: a plate standing on the body's back
  function fin(x0, x1, z, h, sweep, tip, thick, m) {
    const b0 = [x0, 0, z], b1 = [x1, 0, z], t1 = [x1 - sweep, 0, z + h], t0 = [x1 - sweep - tip, 0, z + h];
    for (const side of [1, -1]) face([b0, b1, t1, t0].map((p) => [p[0], side * thick / 2, p[2]]), m, [x0, -side * 5, z + h / 2]);
    face([[x1, thick / 2, z], [x1 - sweep, thick / 2, z + h], [x1 - sweep, -thick / 2, z + h], [x1, -thick / 2, z]], m, [x0, 0, z]);
    face([[x1 - sweep, thick / 2, z + h], [x1 - sweep - tip, thick / 2, z + h], [x1 - sweep - tip, -thick / 2, z + h], [x1 - sweep, -thick / 2, z + h]], m, [x0, 0, z]);
  }
  const start = () => ix.length;
  const done = (first) => meshes.push({ first, count: ix.length - first });
  // a jet: length L, span S, body radius r; engines under the wings (n per side), at y of the span's share
  function jet(L, S, r, eng, er, finH) {
    tube([[-L / 2, r * 0.25, r * 0.55], [-L / 2 + L * 0.12, r * 0.75, r * 0.15], [-L / 2 + L * 0.25, r, 0], [L / 2 - L * 0.14, r, 0], [L / 2 - L * 0.05, r * 0.78, -r * 0.08], [L / 2, r * 0.2, -r * 0.2]], 8, 0, 4, 2);
    // the windscreen band
    face([[L / 2 - L * 0.085, r * 0.62, r * 0.55], [L / 2 - L * 0.045, r * 0.45, r * 0.35], [L / 2 - L * 0.045, -r * 0.45, r * 0.35], [L / 2 - L * 0.085, -r * 0.62, r * 0.55]].map((p) => [p[0], p[1], p[2] + 0.02 * r]), 2, [0, 0, -5]);
    const wx1 = L * 0.1, wx0 = wx1 - L * 0.2;
    wing(wx0, wx1, -r * 0.35, S / 2, S * 0.2, L * 0.07, r * 0.3, S * 0.035, 0);
    wing(-L / 2 + L * 0.02, -L / 2 + L * 0.13, r * 0.35, S * 0.17, S * 0.07, L * 0.04, r * 0.15, S * 0.015, 0);
    fin(-L / 2 + L * 0.02, -L / 2 + L * 0.16, r * 0.6, finH, L * 0.08, L * 0.06, r * 0.18, 1);
    for (const y of eng) for (const side of [1, -1]) {
      const ex = wx1 - y * S * 0.2 + er * 1.5, ey = side * y * (S / 2), ez = -r * 0.35 - er * 1.1;
      tube([[ex - er * 3.4, er * 0.7, ez], [ex - er * 2.8, er, ez], [ex, er, ez], [ex + 0.01, er * 0.8, ez]], 6, 3, null, null, ey);
    }
  }
  let f;
  // S: a high-wing single, propeller at the nose
  f = start();
  tube([[-4.5, 0.25, 0.35], [-2.0, 0.55, 0.15], [1.2, 0.7, 0], [3.4, 0.6, 0], [4.3, 0.35, -0.05]], 6, 0, 4, 2);
  wing(1.6, 3.0, 0.75, 5.5, 0.1, 1.3, 0.18, 0.15, 0);
  wing(-4.4, -3.4, 0.3, 1.8, 0.2, 0.7, 0.1, 0, 0);
  fin(-4.5, -3.3, 0.4, 1.5, 0.6, 0.6, 0.12, 1);
  wing(4.35, 4.45, 0, 1.0, 0, 0.1, 0.12, 0, 6);
  done(f);
  // R: regional jet
  f = start(); jet(30, 27, 1.5, [0.32], 0.65, 6.5); done(f);
  // N: narrow body
  f = start(); jet(38, 35, 2.0, [0.34], 0.95, 8); done(f);
  // W: wide body
  f = start(); jet(64, 62, 3.0, [0.32], 1.5, 12); done(f);
  // H: helicopter: the cabin, the boom, the rotor's blades and its faint disc
  f = start();
  tube([[-1.8, 0.4, 0.9], [-0.6, 1.0, 1.0], [1.6, 1.0, 1.0], [2.8, 0.55, 0.85]], 8, 0, 4, 2);
  tube([[-7.5, 0.12, 1.5], [-1.6, 0.3, 1.2]], 5, 0);
  fin(-7.6, -6.6, 1.5, 1.3, 0.4, 0.5, 0.1, 1);
  wing(0.15, 0.45, 2.25, 5.5, 0, 0.3, 0.06, 0, 6);
  wing(5.65, 5.95, 2.25, 0.1, 0, 0.3, 0.06, 0, 6);
  { const r = 5.5; for (let k = 0; k < 12; k++) { const a = (k / 12) * 2 * Math.PI, b = ((k + 1) / 12) * 2 * Math.PI; face([[0.3, 0, 2.2], [0.3 + r * Math.cos(a), r * Math.sin(a), 2.2], [0.3 + r * Math.cos(b), r * Math.sin(b), 2.2]], 6, [0.3, 0, 0]); } }
  done(f);
  // the shadow: a quad of the model's footprint (its uv: -1..1 across, scaled per kind in the shader by i_s)
  f = start();
  { const n = [0, 0, 1]; const a = vert([-1.1, -1.1, 0], n, 5), b = vert([1.1, -1.1, 0], n, 5), c = vert([1.1, 1.1, 0], n, 5), d = vert([-1.1, 1.1, 0], n, 5); ix.push(a, b, c, a, c, d); }
  done(f);
  // the line: a thin upright box, one unit high
  f = start();
  { const n = [0, 0, 1], b = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]; for (let k = 0; k < 4; k++) { const [x0, y0] = b[k], [x1, y1] = b[(k + 1) % 4]; const i = [vert([x0, y0, 0], n, 7), vert([x1, y1, 0], n, 7), vert([x1, y1, 1], n, 7), vert([x0, y0, 1], n, 7)]; ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); } }
  done(f);
  // per corner a second normal for the outline: the average of every face's at the same place (in the same model), so
  // pushing the corners out leaves no cracks between the faces
  const out = new Float32Array((v.length / 7) * 10);
  for (const m of meshes) {
    const ids = new Set(ix.slice(m.first, m.first + m.count)), at = new Map();
    for (const i of ids) {
      const k = [0, 1, 2].map((j) => Math.round(v[i * 7 + j] * 100)).join(",");
      const s = at.get(k) || at.set(k, [0, 0, 0]).get(k);
      for (let j = 0; j < 3; j++) s[j] += v[i * 7 + 3 + j];
    }
    for (const i of ids) {
      const s = at.get([0, 1, 2].map((j) => Math.round(v[i * 7 + j] * 100)).join(",")), l = Math.hypot(...s) || 1;
      for (let j = 0; j < 7; j++) out[i * 10 + j] = v[i * 7 + j];
      for (let j = 0; j < 3; j++) out[i * 10 + 7 + j] = s[j] / l;
    }
  }
  return { v: out, ix: new Uint16Array(ix), meshes };
}

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  // (the shaders go with the program: deleted with it in onRemove)
  gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn(gl.getProgramInfoLog(p));
  const a = {}, u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, a, u };
}
const hexCache = new Map();
function hex3(h) {
  let c = hexCache.get(h);
  if (!c) { c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); hexCache.set(h, c); }
  return c;
}
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
