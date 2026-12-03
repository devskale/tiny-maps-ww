// Polar view of the world: land from site/data/welt/polar.json (scripts/polar.py), drawn by MapLibre,
// with a few WebGL layers around it. Loaded on demand.

const R_DEG = 12;                          // radius in the map's own degrees (small, so Mercator stays true)
let open = null;

const fake = (x, y) => [(x * R_DEG) / 1000, (-y * R_DEG) / 1000];
const polar = ([lon, lat]) => { const r = ((90 - lat) / 180) * 1000, a = (lon * Math.PI) / 180; return fake(r * Math.sin(a), r * Math.cos(a)); };
const ring = (r, n = 192) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [r * Math.sin(a), -r * Math.cos(a)]; });
// the Arctic sea ice, an irregular cap around the pole (in units of the radius: 0.1 is 72 degrees north)
const ICE = (() => {
  let seed = 41; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const w = Array.from({ length: 7 }, () => [2 + Math.floor(rnd() * 9), rnd() * 6.283, 0.3 + rnd() * 0.7]);
  return Array.from({ length: 241 }, (_, i) => {
    const a = (i % 240) / 240 * 2 * Math.PI, n = w.reduce((t, [f, ph, amp]) => t + amp * Math.sin(f * a + ph), 0) / 2.6;
    const r = 0.095 + 0.03 * n;
    return [r * Math.sin(a), r * Math.cos(a)];
  });
})();
const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; };

export async function openPolar({ maplibregl, data, css, countries, cities, label, title, close, reduceMotion = false, back, onCity, audio, sound, onOpen, onClose }) {
  if (open) return;
  if (!document.getElementById("polarCss")) {
    const link = Object.assign(document.createElement("link"), { id: "polarCss", rel: "stylesheet", href: css });
    document.head.append(link);
    await new Promise((ok, fail) => { link.onload = ok; link.onerror = () => { link.remove(); fail(new Error("polar.css")); }; });
  }
  const [json, landList, cityList] = await Promise.all([fetch(data).then((r) => { if (!r.ok) throw new Error(`polar.json: ${r.status}`); return r.json(); }), countries, cities]);
  if (open) return;
  open = true;

  const el = (cls, tag = "div") => Object.assign(document.createElement(tag), { className: cls });
  const root = el("polar");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", title);
  const stars = el("polar-stars", "canvas");
  const box = el("polar-map");
  const lights = el("polar-lights");
  const shut = el("polar-close", "button");
  shut.type = "button";
  shut.setAttribute("aria-label", close);
  shut.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  const toast = el("polar-toast", "p");
  toast.textContent = title;
  root.append(stars, box, lights, shut, toast);
  document.body.append(root);
  paintStars(stars);
  // opened from a link there was no tap yet: the tune starts with the first one
  let music = audio ? tune(audio) : null;
  if (!music && sound) root.addEventListener("pointerdown", () => { const c = open && sound(); if (c) music = tune(c); }, { once: true });
  onOpen?.();

  const fitZoom = Math.log2((Math.min(innerWidth * 0.86, innerHeight * 0.62) * 360) / (2 * R_DEG * 512));
  const land = { type: "FeatureCollection", features: json.land.map((r, i) => {
    const pts = []; for (let k = 0; k < r.length; k += 2) pts.push(fake(r[k], r[k + 1]));
    pts.push(pts[0]);
    return { type: "Feature", properties: { id: json.ids[i] }, geometry: { type: "Polygon", coordinates: [pts] } };
  }) };
  const grat = { type: "FeatureCollection", features: [
    ...[60, 30, 0, -30, -60].map((lat) => ({ type: "Feature", properties: { eq: lat === 0 }, geometry: { type: "LineString", coordinates: ring(((90 - lat) / 180) * R_DEG) } })),
    ...Array.from({ length: 12 }, (_, i) => ({ type: "Feature", properties: { eq: false }, geometry: { type: "LineString", coordinates: [[0, 0], polar([i * 30, -90])] } })),
  ] };
  // the map's own layers stay invisible until the opening has played
  const on = reduceMotion ? 1 : 0;
  const FADE = [["sea", "fill-opacity", 0.999], ["ice", "fill-opacity", 0.999], ["ice-edge", "line-opacity", 1], ["grat", "line-opacity", 1], ["shallow", "line-opacity", 1], ["sand", "line-opacity", 1], ["land", "fill-opacity", 0.999], ["borders", "line-opacity", 0.2]];
  const map = new maplibregl.Map({
    container: box, attributionControl: false, fadeDuration: 0, renderWorldCopies: false, maxPitch: 70, minZoom: fitZoom - 1, maxZoom: fitZoom + 5,
    maxBounds: [[-R_DEG * 2.2, -R_DEG * 2.2], [R_DEG * 2.2, R_DEG * 2.2]],
    center: reduceMotion ? [0, -R_DEG * 0.12] : [0, 0.56 * R_DEG * Math.tan((40 * Math.PI) / 180)], zoom: fitZoom, pitch: reduceMotion ? 56 : 40, bearing: 0,
    style: { version: 8, transition: { duration: 900, delay: 0 }, sources: {
      disc: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring(R_DEG)] } } },
      grat: { type: "geojson", data: grat },
      land: { type: "geojson", data: land, tolerance: 0.2 },
      ice: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ICE.map(([x, y]) => fake(x * 1000, y * 1000))] } } },
    }, layers: [
      // opacity just under 1: MapLibre draws fully opaque fills before everything else, this keeps the order as listed
      { id: "sea", type: "fill", source: "disc", paint: { "fill-color": "#2E91B0", "fill-opacity": 0.999 * on } },
      { id: "grat", type: "line", source: "grat", paint: { "line-color": ["case", ["get", "eq"], "rgba(255,255,255,0.34)", "rgba(255,255,255,0.15)"], "line-width": ["case", ["get", "eq"], 1.6, 1], "line-opacity": on } },
      { id: "ice", type: "fill", source: "ice", paint: { "fill-color": "#E4EFF3", "fill-opacity": 0.999 * on } },
      { id: "ice-edge", type: "line", source: "ice", paint: { "line-color": "#FFFFFF", "line-width": 1.5, "line-blur": 1, "line-opacity": on } },
      { id: "shallow", type: "line", source: "land", layout: { "line-join": "round" },
        paint: { "line-color": "#45A9C6", "line-blur": 3, "line-width": ["interpolate", ["linear"], ["zoom"], fitZoom, 8, fitZoom + 4, 22], "line-opacity": on } },
      { id: "sand", type: "line", source: "land", layout: { "line-join": "round" },
        paint: { "line-color": "#D4C69A", "line-width": ["interpolate", ["linear"], ["zoom"], fitZoom, 2, fitZoom + 4, 4], "line-opacity": on } },
      { id: "land", type: "fill", source: "land", paint: { "fill-color": ["match", ["get", "id"], ["ATA", "GRL"], "#E4EFF3", "#82A38D"], "fill-opacity": 0.999 * on } },
      { id: "borders", type: "line", source: "land", paint: { "line-color": "#0A121E", "line-opacity": 0.2 * on, "line-width": ["interpolate", ["linear"], ["zoom"], fitZoom, 0.6, fitZoom + 4, 1.4] } },
    ] },
  });

  // the opening: the globe unrolls into this map, then the ground and the ice come up and the camera tilts
  const t0 = performance.now();
  const anim = { morph: reduceMotion ? 1 : 0, grow: reduceMotion ? 1 : 0, cover: reduceMotion ? 0 : 1, spin: 0, time: 0 };
  let idleSince = t0, raf = 0, tilted = reduceMotion, shown = reduceMotion, ready = reduceMotion, touched = false;
  map.on("load", () => {
    const texture = paintTexture(json, innerWidth < 700 ? 1024 : 2048);
    map.addLayer(hazeLayer(maplibregl, anim), "sea");
    map.addLayer(rockLayer(maplibregl, anim), "sea");
    map.addLayer(cloudLayer(maplibregl, anim));
    map.addLayer(iceLayer(maplibregl, anim));
    map.addLayer(globeLayer(maplibregl, anim, texture));
  });
  for (const ev of ["mousedown", "touchstart", "wheel"]) box.addEventListener(ev, () => { idleSince = performance.now() + 4000; touched = true; }, { passive: true });

  const marks = [];
  for (const c of landList) {
    const b = el("map-county", "button");
    b.type = "button"; b.textContent = label(c);
    b.addEventListener("click", (e) => { e.stopPropagation(); map.flyTo({ center: polar(c.at), zoom: Math.max(map.getZoom(), Math.min(fitZoom + 4, fitZoom + c.z - 1.5)), duration: reduceMotion ? 0 : 1400 }); });
    marks.push({ el: b, from: fitZoom + Math.max(0, c.z - 2.9), rank: 1, z: c.z, m: new maplibregl.Marker({ element: b, anchor: "center" }).setLngLat(polar(c.at)) });
  }
  for (const c of cityList) {
    const b = el("city-mark" + (c.cap ? "" : " minor"), "button");
    b.type = "button";
    b.innerHTML = '<span class="city-pin"></span><span class="city-name"></span>';
    b.querySelector(".city-name").textContent = label(c);
    b.addEventListener("click", (e) => { e.stopPropagation(); shutDown(); onCity?.(c); });
    marks.push({ el: b, from: fitZoom + Math.max(0, c.cap ? c.z - 3.4 : c.z - 1.9), rank: c.cap ? 0 : 2, z: c.z, m: new maplibregl.Marker({ element: b, anchor: "center" }).setLngLat(polar(c.at)) });
  }
  marks.sort((a, b) => a.rank - b.rank || a.z - b.z);
  let placing = 0;
  function place() {
    placing = 0;
    const z = map.getZoom(), taken = [], w = box.clientWidth, h = box.clientHeight;
    for (const k of marks) {
      let show = ready && z >= k.from;
      const q = show ? map.project(k.m.getLngLat()) : null;
      if (show && (q.x < -40 || q.y < -40 || q.x > w + 40 || q.y > h + 40)) show = false;
      if (show) {
        const tw = k.el.textContent.length * (k.rank === 1 ? 10 : 9) + 22;
        const r = k.rank === 1 ? [q.x - tw / 2, q.y - 12, q.x + tw / 2, q.y + 12] : [q.x - tw / 2, q.y - 34, q.x + tw / 2, q.y + 12];
        if (taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) show = false;
        else taken.push(r);
      }
      if (show && !k.el.isConnected) k.m.addTo(map);
      if (!show && k.el.isConnected) k.m.remove();
    }
  }
  map.on("move", () => { if (!placing) placing = requestAnimationFrame(place); });
  map.on("load", place);

  function frame(now) {
    const e = now - t0;
    anim.time = e / 1000;
    if (!reduceMotion) {
      anim.morph = ease((e - 700) / 2200);
      anim.spin = (1 - anim.morph) * 1.6;
      // the camera follows the opening: the globe stands above the middle, so the view looks that much further north,
      // and it tilts down as the ground comes up; once touched, the hand takes over
      if (!tilted && map.loaded()) {
        const pitch = 40 + 16 * ease((e - 2500) / 2200);
        const lift = 0.56 * R_DEG * (1 - anim.morph) * Math.tan((pitch * Math.PI) / 180);
        map.jumpTo({ center: [0, lift - 0.12 * R_DEG * anim.morph], pitch });
        if (e > 4700 || touched) tilted = true;
      }
      anim.grow = ease((e - 2600) / 2000);
      if (!shown && e > 2900 && map.loaded()) { shown = true; for (const [id, prop, v] of FADE) map.setPaintProperty(id, prop, v); }
      anim.cover = 1 - ease((e - 3100) / 900);
      if (!ready && e > 4000) { ready = true; place(); }
      if (now - idleSince > 2500 && e > 4600 && map.loaded() && !map.isMoving()) map.setBearing(map.getBearing() + 0.05);
    }
    map.triggerRepaint();
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  requestAnimationFrame(() => root.classList.add("is-open"));
  setTimeout(() => document.documentElement.classList.add("polar-on"), reduceMotion ? 0 : 500);
  setTimeout(() => toast.classList.add("is-gone"), 3200);

  const onKey = (e) => { if (e.key === "Escape") shutDown(); };
  function shutDown() {
    if (!open) return;
    open = null;
    removeEventListener("keydown", onKey);
    cancelAnimationFrame(raf);
    music?.stop();
    onClose?.();
    root.classList.remove("is-open");
    document.documentElement.classList.remove("polar-on");
    setTimeout(() => { map.remove(); root.remove(); }, reduceMotion ? 0 : 450);
    back?.focus();
  }
  shut.addEventListener("click", shutDown);
  addEventListener("keydown", onKey);
  shut.focus();
}

// the land painted once into a square picture (pole in the middle), for the opening
function paintTexture(json, T) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = T;
  const ctx = cv.getContext("2d"), c = T / 2, k = c / 1000, px = T / 1024;
  ctx.fillStyle = "#2E91B0"; ctx.fillRect(0, 0, T, T);
  ctx.fillStyle = "#E4EFF3"; ctx.beginPath(); ICE.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](c + x * c, c + y * c)); ctx.fill();
  const path = (r) => { ctx.beginPath(); ctx.moveTo(c + r[0] * k, c + r[1] * k); for (let i = 2; i < r.length; i += 2) ctx.lineTo(c + r[i] * k, c + r[i + 1] * k); ctx.closePath(); };
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#45A9C6"; ctx.lineWidth = 8 * px; ctx.globalAlpha = 0.6;
  for (const r of json.land) { path(r); ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.strokeStyle = "#D4C69A"; ctx.lineWidth = 2.4 * px;
  for (const r of json.land) { path(r); ctx.stroke(); }
  json.land.forEach((r, i) => { ctx.fillStyle = json.ids[i] === "ATA" || json.ids[i] === "GRL" ? "#E4EFF3" : "#82A38D"; path(r); ctx.fill(); });
  return cv;
}

/* ---------- the tune: a slow dark pad, a whistling lead with vibrato that echoes, and far-off bells. ---------- */
function tune(ctx) {
  ctx.resume?.();
  const out = ctx.createGain();
  out.gain.value = 0;
  out.gain.setTargetAtTime(0.55, ctx.currentTime, 1.2);
  out.connect(ctx.destination);
  // the echo: a long delay that feeds back through a filter, so every note trails off into the dark
  const echo = ctx.createDelay(2), fb = ctx.createGain(), tone = ctx.createBiquadFilter(), wet = ctx.createGain();
  echo.delayTime.value = 0.42; fb.gain.value = 0.48; tone.type = "lowpass"; tone.frequency.value = 2200; wet.gain.value = 0.5;
  echo.connect(tone).connect(fb).connect(echo); tone.connect(wet).connect(out);
  const nodes = [];
  // the pad: three detuned saws through a slowly breathing low-pass
  const padF = ctx.createBiquadFilter(), padG = ctx.createGain(), lfo = ctx.createOscillator(), lfoG = ctx.createGain();
  padF.type = "lowpass"; padF.frequency.value = 520; padF.Q.value = 4; padG.gain.value = 0.05;
  lfo.frequency.value = 0.07; lfoG.gain.value = 260; lfo.connect(lfoG).connect(padF.frequency); lfo.start();
  padF.connect(padG).connect(out); padG.connect(echo);
  const pad = [110, 164.81, 130.81].map((f, i) => { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = (i - 1) * 9; o.connect(padF); o.start(); return o; });
  nodes.push(lfo, ...pad);
  // the bars: [note as semitones from A4, beats]; the pad chord changes with them (Am, F, Dm, E)
  const BEAT = 0.6;
  const LEAD = [[-12, 2], [3, 1], [2, 1], [7, 3], [null, 1], [5, 1], [3, 1], [2, 1], [-1, 3], [null, 2],
    [-9, 2], [0, 1], [-2, 1], [5, 3], [null, 1], [3, 1], [2, 1], [0, 1], [-4, 4], [null, 2]];
  const CHORDS = [[110, 164.81, 130.81], [87.31, 130.81, 110], [73.42, 110, 87.31], [82.41, 123.47, 103.83]];
  const bar = LEAD.reduce((s, [, b]) => s + b, 0) * BEAT;
  let next = ctx.currentTime + 0.4, stopped = false;
  function play(at) {
    let t = at;
    for (const [n, beats] of LEAD) {
      const len = beats * BEAT;
      if (n !== null) note(440 * 2 ** (n / 12), t, len);
      t += len;
    }
    CHORDS.forEach((ch, i) => pad.forEach((o, k) => o.frequency.setTargetAtTime(ch[k], at + (i * bar) / 4, 0.4)));
    // a few far-off bells, high up and quiet
    for (let i = 0; i < 3; i++) bell(at + bar * (0.15 + i * 0.3 + Math.random() * 0.1), 880 * 2 ** ([0, 3, 7, 10][Math.floor(Math.random() * 4)] / 12));
  }
  function note(f, at, len) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), vib = ctx.createOscillator(), vg = ctx.createGain(), g = ctx.createGain();
    o.type = "sine"; o2.type = "triangle"; o.frequency.value = f; o2.frequency.value = f * 2; o2.detune.value = 4;
    vib.frequency.value = 5.2; vg.gain.value = f * 0.006; vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    const g2 = ctx.createGain(); g2.gain.value = 0.12;
    o.connect(g); o2.connect(g2).connect(g); g.connect(out); g.connect(echo);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.16, at + 0.12);
    g.gain.setTargetAtTime(0.11, at + 0.2, 0.3);
    g.gain.setTargetAtTime(0, at + len - 0.05, 0.12);
    // a little slide up into each note, like a whistle
    o.frequency.setValueAtTime(f * 0.97, at); o.frequency.linearRampToValueAtTime(f, at + 0.09);
    for (const x of [o, o2, vib]) { x.start(at); x.stop(at + len + 1); }
  }
  function bell(at, f) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.05, at + 0.01); g.gain.setTargetAtTime(0, at + 0.02, 0.7);
    o.connect(g); g.connect(out); g.connect(echo);
    o.start(at); o.stop(at + 4);
  }
  const tick = setInterval(() => { if (!stopped && next - ctx.currentTime < 2) { play(next); next += bar; } }, 400);
  play(next); next += bar;
  return { stop() {
    stopped = true; clearInterval(tick);
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    setTimeout(() => { for (const n of nodes) try { n.stop(); } catch {} out.disconnect(); }, 2000);
  } };
}


/* ---------- WebGL layers. Positions in units of the radius: x east, y south (as the map's y), z up. ---------- */

const NOISE = `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }`;
const PRECISION = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n";
const TO_CLIP = "uniform mat4 m; uniform vec3 C; vec4 toClip(vec3 l) { return m * vec4(C.x + l.x * C.z, C.y + l.y * C.z, l.z * C.z, 1.0); }";
const LIGHT = "const vec3 L = vec3(-0.42, 0.52, 0.74);";

function program(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("shader", gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, PRECISION + fs)); gl.linkProgram(p);
  return p;
}
const matrixOf = (o) => new Float32Array(o.defaultProjectionData?.mainMatrix || o.modelViewProjectionMatrix || o);
function centre(maplibregl) {
  const c = maplibregl.MercatorCoordinate.fromLngLat([0, 0], 0), e = maplibregl.MercatorCoordinate.fromLngLat([R_DEG, 0], 0);
  return [c.x, c.y, e.x - c.x];
}
// attribute layout: name -> size, in that order, interleaved floats
function attribs(gl, prog, buf, layout) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const stride = layout.reduce((s, [, n]) => s + n, 0) * 4;
  let off = 0;
  for (const [name, n] of layout) { const loc = gl.getAttribLocation(prog, name); if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); } off += n * 4; }
}
function begin(gl, prog, o, C) {
  gl.useProgram(prog);
  gl.uniformMatrix4fv(gl.getUniformLocation(prog, "m"), false, matrixOf(o));
  gl.uniform3f(gl.getUniformLocation(prog, "C"), ...C);
}
// 3D pieces test depth among themselves only: the map's flat layers keep their own order
function depthOn(gl) { gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); }
function depthOff(gl) { gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); }
function smoothNormals(grid, rows, cols, out) {
  // grid[row][col] = [x, y, z]; columns wrap around; normals point away from the axis
  const n = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const p = grid[r][c], a = grid[r][(c + 1) % cols], b = grid[r][(c - 1 + cols) % cols];
      const u = grid[Math.max(0, r - 1)][c], d = grid[Math.min(rows - 1, r + 1)][c];
      const t1 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], t2 = [d[0] - u[0], d[1] - u[1], d[2] - u[2]];
      let x = t1[1] * t2[2] - t1[2] * t2[1], y = t1[2] * t2[0] - t1[0] * t2[2], z = t1[0] * t2[1] - t1[1] * t2[0];
      const len = Math.hypot(x, y, z) || 1; x /= len; y /= len; z /= len;
      if (x * p[0] + y * p[1] - z * 0.3 < 0) { x = -x; y = -y; z = -z; }
      row.push([x, y, z]);
    }
    n.push(row);
  }
  return n;
}
function seeded(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
// smooth, periodic bumps around the circle
function waves(rnd, count, maxFreq) {
  const w = Array.from({ length: count }, () => [1 + Math.floor(rnd() * maxFreq), rnd() * 6.283, 0.4 + rnd() * 0.6]);
  const norm = w.reduce((s, [, , a]) => s + a, 0);
  return (a, k = 0) => w.reduce((s, [f, ph, amp]) => s + amp * Math.sin(f * a + ph + k * f * 0.37), 0) / norm;
}

// the ground under the map: a cliff right under the edge, then rock that narrows to a point
function rockLayer(maplibregl, anim) {
  let prog, buf, count = 0, C;
  const VS = `attribute vec3 p; attribute vec3 n; attribute float k; ${TO_CLIP} uniform float grow;
    varying vec3 vP; varying vec3 vN; varying float vK;
    void main() { vec3 l = vec3(p.xy, p.z * grow); vP = p; vN = n; vK = k; gl_Position = toClip(l); }`;
  const FS = `varying vec3 vP; varying vec3 vN; varying float vK; ${NOISE} ${LIGHT}
    void main() {
      vec3 nn = normalize(vN);
      float g = fbm(vP * 18.0), fine = noise(vP * 90.0);
      nn = normalize(nn + (vec3(g, fine, g * fine) - 0.5) * 0.5);
      float diff = max(dot(nn, normalize(L)), 0.0);
      float band = sin(vK * 140.0 + g * 9.0) * 0.5 + 0.5;
      vec3 grass = vec3(0.33, 0.47, 0.27), soil = vec3(0.45, 0.32, 0.2), clay = vec3(0.56, 0.42, 0.29), stone = vec3(0.4, 0.36, 0.33), deep = vec3(0.17, 0.15, 0.15);
      vec3 col = mix(grass, soil, smoothstep(0.004, 0.012, vK));
      col = mix(col, mix(clay, soil, band), smoothstep(0.012, 0.03, vK) * (1.0 - smoothstep(0.1, 0.16, vK)));
      col = mix(col, stone, smoothstep(0.1, 0.22, vK));
      col = mix(col, deep, smoothstep(0.35, 1.0, vK));
      col *= 0.72 + 0.5 * g;
      float rim = pow(1.0 - max(dot(nn, vec3(0.0, 0.6, 0.8)), 0.0), 3.0);
      gl_FragColor = vec4(col * (0.32 + 0.9 * diff) + vec3(1.0, 0.37, 0.66) * rim * 0.18, 1.0);
    }`;
  return { id: "polar-rock", type: "custom", renderingMode: "3d",
    onAdd(_, gl) {
      prog = program(gl, VS, FS); C = centre(maplibregl);
      const rnd = seeded(23), NT = 200, NK = 40, DEPTH = 0.62;
      const wr = waves(rnd, 9, 14), wz = waves(rnd, 7, 9), wt = waves(rnd, 5, 4);
      const spikes = Array.from({ length: 11 }, () => [rnd() * 6.283, 0.08 + rnd() * 0.12, 0.08 + rnd() * 0.14]);
      const grid = [], ks = [];
      for (let i = 0; i <= NK; i++) {
        const kk = i / NK, row = [];
        // a near vertical cliff for the top 12 %, then the underside
        const u = Math.max(0, (kk - 0.12) / 0.88);
        const base = kk < 0.12 ? 1 - 0.02 * (kk / 0.12) : 0.98 * Math.pow(1 - Math.pow(u, 1.5), 0.62);
        const amp = kk === 0 ? 0 : kk < 0.12 ? 0.008 : 0.05 + 0.16 * u;
        const tip = [0.06 * u * u, -0.04 * u * u];
        for (let j = 0; j < NT; j++) {
          const a = (j / NT) * 2 * Math.PI;
          let r = base * (1 + amp * (wr(a, kk * 6) + 0.35 * Math.sin(37 * a + kk * 20) * u));
          let z = -kk * DEPTH;
          if (kk > 0.12) z -= DEPTH * 0.12 * u * (wz(a, kk * 3) + 1) * 0.5;
          for (const [a0, w, d] of spikes) { const da = Math.atan2(Math.sin(a - a0), Math.cos(a - a0)); z -= DEPTH * d * Math.exp(-((da / w) ** 2)) * u * u * (1 + 0.3 * wt(a)); }
          if (i === NK) r = 0;
          row.push([tip[0] + r * Math.sin(a), tip[1] + r * Math.cos(a), z]);
        }
        grid.push(row); ks.push(kk);
      }
      const nrm = smoothNormals(grid, NK + 1, NT);
      const out = [];
      const v = (i, j) => { const p = grid[i][j % NT], n = nrm[i][j % NT]; out.push(...p, ...n, ks[i]); };
      for (let i = 0; i < NK; i++) for (let j = 0; j < NT; j++) { v(i, j); v(i, j + 1); v(i + 1, j); v(i, j + 1); v(i + 1, j + 1); v(i + 1, j); }
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
      count = out.length / 7;
    },
    render(gl, o) {
      if (anim.grow <= 0) return;
      begin(gl, prog, o, C);
      gl.uniform1f(gl.getUniformLocation(prog, "grow"), anim.grow);
      attribs(gl, prog, buf, [["p", 3], ["n", 3], ["k", 1]]);
      depthOn(gl); gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      depthOff(gl);
    } };
}

// the ice around the edge: jagged, faceted, glinting
function iceLayer(maplibregl, anim) {
  let prog, buf, count = 0, C;
  const VS = `attribute vec3 p; attribute vec3 n; ${TO_CLIP} uniform float grow; varying vec3 vP; varying vec3 vN;
    void main() { vP = p; vN = n; gl_Position = toClip(vec3(p.xy, p.z * grow)); }`;
  const FS = `varying vec3 vP; varying vec3 vN; ${NOISE} ${LIGHT}
    void main() {
      vec3 nn = normalize(vN);
      float g = fbm(vP * 60.0);
      float diff = max(dot(nn, normalize(L)), 0.0);
      vec3 col = mix(vec3(0.46, 0.68, 0.82), vec3(0.96, 0.99, 1.0), clamp(diff * 0.85 + nn.z * 0.35 + g * 0.25, 0.0, 1.0));
      col = mix(col, vec3(0.62, 0.82, 0.93), smoothstep(0.55, 0.8, g) * 0.5);
      float spec = pow(max(dot(reflect(-normalize(L), nn), vec3(0.0, 0.6, 0.8)), 0.0), 18.0) * 0.45;
      float glint = step(0.992, hash(floor(vP * 700.0))) * diff;
      gl_FragColor = vec4(col + spec + glint * 0.8, 1.0);
    }`;
  return { id: "polar-ice", type: "custom", renderingMode: "3d",
    onAdd(_, gl) {
      prog = program(gl, VS, FS); C = centre(maplibregl);
      const rnd = seeded(5), NT = 480, H = 0.034;
      const wh = waves(rnd, 10, 40), wc = waves(rnd, 6, 120);
      const h = Array.from({ length: NT + 1 }, (_, j) => {
        const a = (j / NT) * 2 * Math.PI;
        const crag = Math.max(0, wc(a)) ** 2 * 1.6;
        return H * Math.max(0.25, 0.55 + 0.35 * wh(a) + crag + (rnd() - 0.5) * 0.25);
      });
      h[NT] = h[0];
      const out = [];
      const quad = (A, B, Cq, D) => {
        // one flat facet: two triangles with the facet's own normal, so the ice breaks the light in planes
        const t1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], t2 = [Cq[0] - A[0], Cq[1] - A[1], Cq[2] - A[2]];
        let nx = t1[1] * t2[2] - t1[2] * t2[1], ny = t1[2] * t2[0] - t1[0] * t2[2], nz = t1[0] * t2[1] - t1[1] * t2[0];
        const mx = (A[0] + D[0]) / 2, my = (A[1] + D[1]) / 2, len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        return { A, B, Cq, D, n: [nx, ny, nz], mx, my };
      };
      const push = (f, outward) => {
        let [nx, ny, nz] = f.n;
        const r = Math.hypot(f.mx, f.my) || 1, dot = (nx * f.mx + ny * f.my) / r;
        if ((outward > 0 && dot < 0) || (outward < 0 && dot > 0) || (outward === 0 && nz < 0)) { nx = -nx; ny = -ny; nz = -nz; }
        for (const P of [f.A, f.B, f.Cq, f.B, f.D, f.Cq]) out.push(...P, nx, ny, nz);
      };
      for (let j = 0; j < NT; j++) {
        const a1 = (j / NT) * 2 * Math.PI, a2 = ((j + 1) / NT) * 2 * Math.PI;
        const at = (a, r, z) => [r * Math.sin(a), r * Math.cos(a), z];
        const ri = 0.993, rt = 1.004, rto = 1.016, ro = 1.032;
        // inner face, top, outer face down to just under the edge (no seam with the ground)
        push(quad(at(a1, ri, 0), at(a2, ri, 0), at(a1, rt, h[j]), at(a2, rt, h[j + 1])), -1);
        push(quad(at(a1, rt, h[j]), at(a2, rt, h[j + 1]), at(a1, rto, h[j] * 0.93), at(a2, rto, h[j + 1] * 0.93)), 0);
        push(quad(at(a1, rto, h[j] * 0.93), at(a2, rto, h[j + 1] * 0.93), at(a1, ro, -0.012), at(a2, ro, -0.012)), 1);
      }
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
      count = out.length / 6;
    },
    render(gl, o) {
      if (anim.grow <= 0) return;
      begin(gl, prog, o, C);
      gl.uniform1f(gl.getUniformLocation(prog, "grow"), anim.grow);
      attribs(gl, prog, buf, [["p", 3], ["n", 3]]);
      depthOn(gl); gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      depthOff(gl);
    } };
}

// clouds drifting slowly over the land, with their shadows below
function cloudLayer(maplibregl, anim) {
  let prog, buf, count = 0, C;
  const VS = `attribute vec2 p; ${TO_CLIP} uniform float lift; varying vec2 vP; void main() { vP = p; gl_Position = toClip(vec3(p, lift)); }`;
  const FS = `varying vec2 vP; uniform float t; uniform float shade; uniform float alpha; ${NOISE}
    void main() {
      float d = length(vP);
      vec2 q = vP + vec2(0.012, 0.016) * shade;
      float c = fbm(vec3(q * 5.5 + vec2(t * 0.012, t * 0.005), t * 0.015));
      c = smoothstep(0.56, 0.8, c) * (1.0 - smoothstep(0.86, 0.985, d)) * alpha;
      vec3 col = mix(vec3(1.0), vec3(0.03, 0.06, 0.1), shade);
      float a = c * mix(0.62, 0.22, shade);
      gl_FragColor = vec4(col * a, a);
    }`;
  return { id: "polar-clouds", type: "custom", renderingMode: "2d",
    onAdd(_, gl) {
      prog = program(gl, VS, FS); C = centre(maplibregl);
      const pts = [], n = 160;
      for (let i = 0; i < n; i++) {
        const a1 = (i / n) * 2 * Math.PI, a2 = ((i + 1) / n) * 2 * Math.PI;
        pts.push(0, 0, Math.sin(a1), Math.cos(a1), Math.sin(a2), Math.cos(a2));
      }
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
      count = pts.length / 2;
    },
    render(gl, o) {
      if (anim.grow <= 0) return;
      begin(gl, prog, o, C);
      attribs(gl, prog, buf, [["p", 2]]);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(gl.getUniformLocation(prog, "t"), anim.time);
      gl.uniform1f(gl.getUniformLocation(prog, "alpha"), anim.grow);
      for (const [shade, lift] of [[1, 0.001], [0, 0.03]]) {
        gl.uniform1f(gl.getUniformLocation(prog, "shade"), shade);
        gl.uniform1f(gl.getUniformLocation(prog, "lift"), lift);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      }
    } };
}

// the pink haze of the globe, lying around the edge and breathing slowly
function hazeLayer(maplibregl, anim) {
  let prog, buf, count = 0, C;
  const VS = `attribute vec2 p; attribute float q; ${TO_CLIP} varying float v; void main() { v = q; gl_Position = toClip(vec3(p, 0.0)); }`;
  const FS = `varying float v; uniform float t; uniform float alpha;
    void main() { float a = (1.0 - smoothstep(0.0, 1.0, v)) * (0.62 + 0.18 * sin(t * 1.3)); a *= a * alpha;
      gl_FragColor = vec4(vec3(1.0, 0.37, 0.66) * a, a); }`;
  return { id: "polar-haze", type: "custom", renderingMode: "2d",
    onAdd(_, gl) {
      prog = program(gl, VS, FS); C = centre(maplibregl);
      const n = 192, pts = [];
      const at = (a, r, q) => [r * Math.sin(a), r * Math.cos(a), q];
      for (let i = 0; i < n; i++) {
        const a1 = (i / n) * 2 * Math.PI, a2 = ((i + 1) / n) * 2 * Math.PI;
        pts.push(...at(a1, 0.99, 0), ...at(a2, 0.99, 0), ...at(a1, 1.5, 1), ...at(a2, 0.99, 0), ...at(a2, 1.5, 1), ...at(a1, 1.5, 1));
      }
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
      count = pts.length / 3;
    },
    render(gl, o) {
      begin(gl, prog, o, C);
      gl.uniform1f(gl.getUniformLocation(prog, "t"), anim.time);
      gl.uniform1f(gl.getUniformLocation(prog, "alpha"), anim.grow);
      attribs(gl, prog, buf, [["p", 2], ["q", 1]]);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    } };
}

// the opening: a globe that opens from the north and unrolls into the polar map
function globeLayer(maplibregl, anim, picture) {
  let prog, buf, tex, count = 0, C;
  const VS = `attribute vec2 rt; ${TO_CLIP} uniform float t; uniform float spin; varying vec2 uv; varying vec3 vN;
    void main() {
      float phi = rt.x * 3.14159265, th = rt.y + spin * (1.0 - t);
      float s = sin(th), c = cos(th);
      vec3 sn = vec3(sin(phi) * s, sin(phi) * c, cos(phi));
      float k = clamp(t * 1.7 - rt.x * 0.7, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
      vec3 pos = mix(sn * 0.56 + vec3(0.0, 0.0, 0.56), vec3(rt.x * s, rt.x * c, 0.0), k);
      vN = normalize(mix(sn, vec3(0.0, 0.0, 1.0), k));
      uv = vec2(0.5 + 0.5 * rt.x * sin(rt.y), 0.5 + 0.5 * rt.x * cos(rt.y));
      gl_Position = toClip(pos);
    }`;
  const FS = `varying vec2 uv; varying vec3 vN; uniform sampler2D tex; uniform float alpha; uniform float t; ${LIGHT}
    void main() {
      vec3 col = texture2D(tex, uv).rgb;
      float diff = max(dot(normalize(vN), normalize(L)), 0.0);
      float edge = pow(1.0 - max(normalize(vN).z, 0.0), 3.0);
      col = col * (0.5 + 0.6 * diff) + vec3(1.0, 0.37, 0.66) * edge * 0.55 * (1.0 - t);
      gl_FragColor = vec4(col * alpha, alpha);
    }`;
  return { id: "polar-globe", type: "custom", renderingMode: "3d",
    onAdd(_, gl) {
      prog = program(gl, VS, FS); C = centre(maplibregl);
      const NR = 56, NT = 180, out = [];
      const v = (i, j) => out.push(i / NR, (j / NT) * 2 * Math.PI);
      for (let i = 0; i < NR; i++) for (let j = 0; j < NT; j++) { v(i, j); v(i, j + 1); v(i + 1, j); v(i, j + 1); v(i + 1, j + 1); v(i + 1, j); }
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
      count = out.length / 2;
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
    render(gl, o) {
      if (anim.cover <= 0) return;
      begin(gl, prog, o, C);
      gl.uniform1f(gl.getUniformLocation(prog, "t"), anim.morph);
      gl.uniform1f(gl.getUniformLocation(prog, "spin"), anim.spin);
      gl.uniform1f(gl.getUniformLocation(prog, "alpha"), anim.cover);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(prog, "tex"), 0);
      attribs(gl, prog, buf, [["rt", 2]]);
      depthOn(gl); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      depthOff(gl);
    },
    onRemove(_, gl) { gl.deleteTexture(tex); } };
}

function paintStars(cv) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  const ctx = cv.getContext("2d");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const r = rnd() < 0.9 ? 0.7 : 1.4;
    ctx.globalAlpha = 0.25 + rnd() * 0.65;
    ctx.fillStyle = rnd() < 0.15 ? "#FFB8E0" : "#FFFFFF";
    ctx.beginPath(); ctx.arc(rnd() * cv.width, rnd() * cv.height, r * dpr, 0, 2 * Math.PI); ctx.fill();
  }
}
