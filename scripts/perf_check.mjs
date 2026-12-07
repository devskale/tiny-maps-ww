// How much work the map does per view on a phone: frames drawn a second (and how many of them differ from the one
// before), pixels shaded, draw calls and triangles per frame, the script's time, timers, requests, memory, and what
// still runs with the page hidden. Run before deploying anything that draws or polls; the budgets per view are in
// docs/performance.md, and a view over its budget fails (exit 1).
//   node scripts/perf_check.mjs <playwright-core index.mjs> <base url, e.g. http://127.0.0.1:9871> [out dir]
//   SETTINGS='{"tv-look":"real"}'  saved settings for every view, here the map look Realistisch (docs/realistisch.md)
//   DEM_CACHE=<folder>  the heights' tiles (Realistisch) answered from this folder, fetched once by this script: the
//                       sandboxed test browser reaches only the hosts on its own list
//   AIR_FAKE="lat,lon,metres over the sea,knots,course[,metres a second up]"  one aircraft on a straight course answered
//                       by this script in place of the relay's live readings (the server still runs with its relay on):
//                       the aircraft views the same on every run, e.g. over the Alps "47.13,13.25,5200,300,262"
//   VIEWS=idle,home,vehicles,follow,ride,ego,air,airfollow,chase,cockpit,nav (default: all but those needing live aircraft;
//         the aircraft views need the local server with its relay on, i.e. without AIR=off)
//   SECS=6          seconds measured per view
//   CPU=1           the processor slowed by this factor while measuring (Chromium's own throttle)
//   SHOTS=1         only the pictures: the clock stopped, the same on every run (for a pixel comparison before/after)
//   BUDGET=off      measure only, fail on nothing
//   COOL=1          as on a warm phone or a low battery: the led cameras at twenty frames a second
// A phone's screen (390x844, 3 device pixels per CSS pixel, touch only). The counts (frames, pixels, draw calls,
// triangles, timers, requests) are what the page asks of any device; the milliseconds are this computer's.
// The browser comes from scripts/browser.mjs (CHROMIUM, CHROMIUM_ARGS), with its own sandbox on.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launch } from "./browser.mjs";

const [pw, base, out = ""] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/perf_check.mjs <playwright-core index.mjs> <base url> [out dir]"); process.exit(2); }
const SECS = Number(process.env.SECS) || 6, CPU = Number(process.env.CPU) || 1, SHOTS = process.env.SHOTS === "1";
const VIEWS = (process.env.VIEWS || "idle,home,vehicles,follow,ride,ego,nav").split(",").filter(Boolean);
const want = (v) => VIEWS.includes(v);

// the most a view may ask for (docs/performance.md): frames a second, megapixels shaded a second, draw calls and
// triangles per frame, timer wakeups a second
const BUDGET = {
  idle: { fps: 1, mpx: 2, timers: 6 },
  home: { fps: 20, mpx: 27, calls: 300, tris: 500000 },
  vehicles: { fps: 32, mpx: 45, calls: 400, tris: 400000 },
  follow: { fps: 32, mpx: 45, calls: 400, tris: 400000 },
  ride: { fps: 32, mpx: 45, calls: 400, tris: 400000 },
  ego: { fps: 32, mpx: 95, calls: 500, tris: 600000 },
  air: { fps: 16, mpx: 21, calls: 300, tris: 400000 },
  airfollow: { fps: 32, mpx: 45, calls: 400, tris: 650000 },
  chase: { fps: 32, mpx: 25, calls: 550, tris: 500000 },
  cockpit: { fps: 32, mpx: 25, calls: 1100, tris: 1100000 },
  nav: { fps: 32, mpx: 45, calls: 500, tris: 400000 },
  hidden: { fps: 0.5, timers: 3, requests: 4 },
};

// in the page before its own code: every WebGL context's draw calls and triangles counted per canvas, the display's
// frames, timers and long tasks
function instrument() {
  const P = (window.__perf = { gl: [], raf: 0, timers: 0, display: 0, long: 0, longMs: 0, hidden: false, held: [], stamps: [] });
  const tri = (mode, n) => (mode === 4 ? n / 3 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0);
  const getCtx = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const gl = getCtx.call(this, type, ...a);
    if (gl && /webgl/.test(type) && !gl.__perf) {
      const rec = { canvas: this, calls: 0, tris: 0, frames: 0, dirty: false };
      gl.__perf = rec; P.gl.push(rec);
      for (const [name, ci, inst] of [["drawElements", 1, -1], ["drawArrays", 2, -1], ["drawElementsInstanced", 1, 4], ["drawArraysInstanced", 2, 3]]) {
        const own = gl[name];
        if (!own) continue;
        gl[name] = function (...args) {
          rec.calls++; rec.tris += tri(args[0], args[ci]) * (inst >= 0 ? args[inst] : 1);
          if (!rec.dirty) { rec.dirty = true; rec.frames++; if (this.canvas?.classList?.contains("maplibregl-canvas") && !this.canvas.closest("#radarMap")) P.stamps.push(performance.now()); }
          return own.apply(this, args);
        };
      }
    }
    return gl;
  };
  const raf = window.requestAnimationFrame.bind(window);
  let lastTs = -1;
  const frame = (ts) => { if (ts !== lastTs) { lastTs = ts; P.display++; for (const r of P.gl) r.dirty = false; } };
  // (hidden, as the test makes the page: a browser gives a hidden page no frames; the callbacks wait until it is shown)
  window.requestAnimationFrame = (cb) => raf((ts) => { frame(ts); if (P.hidden) { P.held.push(cb); return; } P.raf++; cb(ts); });
  const tick = (ts) => { frame(ts); raf(tick); };
  raf(tick);
  for (const name of ["setTimeout", "setInterval"]) {
    const own = window[name];
    window[name] = (cb, ms, ...a) => own(typeof cb === "function" ? (...b) => { P.timers++; return cb(...b); } : cb, ms, ...a);
  }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { P.long++; P.longMs += e.duration; } }).observe({ entryTypes: ["longtask"] }); } catch {}
}
// in the page once the map is there: the map's own drawing timed, and (while P.sample is on) each frame's pixels compared with
// those of the one before
function hookMap() {
  const P = window.__perf, map = window.__tv.map;
  if (P.map === map) return;
  P.map = map; P.renderMs = 0; P.renderN = 0; P.renderMax = 0; P.changed = 0; P.sampled = 0; P.gpuMs = 0; P.gpuN = 0;
  const gl = map.painter.context.gl, ext = gl.getExtension?.("EXT_disjoint_timer_query_webgl2");
  const own = map._render.bind(map), waiting = [];
  let prev = 0, buf = null;
  map._render = function (...a) {
    const q = ext && waiting.length < 8 ? gl.createQuery() : null;
    if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    const t = performance.now(), r = own(...a), dt = performance.now() - t;
    if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); waiting.push(q); }
    while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
      const done = waiting.shift();
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { P.gpuMs += gl.getQueryParameter(done, gl.QUERY_RESULT) / 1e6; P.gpuN++; }
      gl.deleteQuery(done);
    }
    P.renderMs += dt; P.renderN++; P.renderMax = Math.max(P.renderMax, dt);
    if (P.sample) {
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      if (!buf || buf.length !== W * H * 4) buf = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const px = new Uint32Array(buf.buffer);
      let h = 2166136261;
      for (let k = 0; k < px.length; k++) h = Math.imul(h ^ px[k], 16777619);
      P.sampled++; if (h !== prev) P.changed++; prev = h;
    }
    return r;
  };
}
function snapshot() {
  const P = window.__perf, map = window.__tv.map, c = map.getCanvas();
  const main = P.gl.find((r) => r.canvas === c) || { calls: 0, tris: 0, frames: 0 };
  const other = P.gl.filter((r) => r.canvas !== c && r.canvas.isConnected);
  const tiles = Object.values(map.style?.tileManagers || map.style?.sourceCaches || {}).reduce((n, m) => n + (m.getVisibleCoordinates?.().length || 0), 0);
  return { t: performance.now(), frames: main.frames, calls: main.calls, tris: main.tris, otherFrames: other.reduce((n, r) => n + r.frames, 0), otherCalls: other.reduce((n, r) => n + r.calls, 0),
    display: P.display, raf: P.raf, timers: P.timers, long: P.long, longMs: P.longMs, renderMs: P.renderMs, renderN: P.renderN, renderMax: P.renderMax, gpuMs: P.gpuMs, gpuN: P.gpuN,
    changed: P.changed, sampled: P.sampled, stamps: P.stamps.length, w: c.width, h: c.height, ratio: map.getPixelRatio(), zoom: +map.getZoom().toFixed(2), pitch: Math.round(map.getPitch()), tiles,
    layers: map.getStyle().layers.length, heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0, every: window.__follow?.()?.every ?? null };
}

const { chromium } = await import(pw);
const port = Number(new URL(base).port);
const browser = await launch(chromium, [port]);
const results = {};
let bad = 0;
if (out) await mkdir(out, { recursive: true });

async function open(settings, init = null) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "de-AT",
    geolocation: { latitude: 48.2082, longitude: 16.3738, accuracy: 5 }, permissions: ["geolocation"] });
  await ctx.addInitScript((o) => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { ...settings, ...JSON.parse(process.env.SETTINGS || "{}") });
  // (SUN="35,160": the sun's height and bearing for the look Realistisch, else the hour the check runs at)
  if (process.env.SUN) await ctx.addInitScript((v) => { const [el, az] = v.split(",").map(Number); window.__realSun = { el, az }; }, process.env.SUN);
  await ctx.addInitScript(instrument);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const req = { tiles: 0, air: 0, api: 0, other: 0, photoKB: 0, demKB: 0 };
  // (the photos' and the heights' tiles by their size, as the servers state it)
  page.on("response", (r) => {
    const u = r.url(), kb = Number(r.headers()["content-length"] || 0) / 1024;
    if (/elevation-tiles-prod/.test(u)) req.demKB += kb;
    else if (/mapsneu\.wien\.gv\.at|tiles\.maps\.eox\.at|gibs\.earthdata/.test(u)) req.photoKB += kb;
  });
  if (process.env.AIR_FAKE) {
    const [lat, lon, alt, gs, trk, vr = 0] = process.env.AIR_FAKE.split(",").map(Number), t0 = Date.now();
    await page.route(/\/air(\?|\/|$)/, (r) => {
      if (new URL(r.request().url()).pathname.replace(/\/$/, "") !== "/air") return r.fulfill({ status: 404, contentType: "application/json", body: "null" });
      const t = (Date.now() - t0) / 1000, d = gs * 0.5144 * t, k = (trk * Math.PI) / 180;
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ now: Date.now() / 1000, src: [], ac: [["440001", "AUA572", "A320", "OE-LBX",
        lat + (Math.cos(k) * d) / 111320, lon + (Math.sin(k) * d) / (111320 * Math.cos((lat * Math.PI) / 180)), Math.round((alt + vr * t) / 0.3048), gs, trk, Math.round((vr / 0.3048) * 60), 0, "", "", 0, 0]] }) });
    });
  }
  if (process.env.DEM_CACHE) await page.route("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**", async (r) => {
    const m = r.request().url().match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/), f = join(process.env.DEM_CACHE, `${m[1]}-${m[2]}-${m[3]}.png`);
    let body = await readFile(f).catch(() => null);
    if (!body) { const res = await fetch(r.request().url()); if (!res.ok) return r.fulfill({ status: res.status, body: "" }); body = Buffer.from(await res.arrayBuffer()); await writeFile(f, body); }
    r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*", "content-length": String(body.length) }, body });
  });
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol === "data:" || u.protocol === "blob:") return;
    if (/\.(pbf|mvt|png|webp|jpe?g)$/.test(u.pathname) && !(u.port === String(port) && /^\/(icons|img)\//.test(u.pathname))) req.tiles++;
    else if (u.pathname.startsWith("/air") || u.hostname.startsWith("air.")) req.air++;
    else if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/rail") || u.pathname.startsWith("/ev")) req.api++;
    else req.other++;
  });
  page.on("pageerror", (e) => console.log("page error:", String(e).slice(0, 300)));
  await page.goto(`${base}/wien?test=1`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.map === "ready", null, { timeout: 60000 });
  // (the opening flight draws at one pixel per point: over, and the map sharp and at rest)
  await page.waitForFunction(() => { const m = window.__tv?.map; return m && !m.isMoving() && m.getPixelRatio() >= 2 && m.loaded(); }, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(hookMap);
  // (COOL=1: as the app says when the phone is warm, see cool() in site/app.js)
  if (process.env.COOL === "1") await page.evaluate(() => dispatchEvent(new CustomEvent("tinymaps", { detail: { kind: "device.heat", cool: true } })));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Performance.enable");
  return { ctx, page, req, cdp };
}
const metrics = async (cdp) => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

async function measure(S, name, { secs = SECS, shot = true } = {}) {
  const { page, req, cdp } = S;
  if (SHOTS) { if (out) await page.screenshot({ path: join(out, `${name}.png`) }); return null; }
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  const r0 = { ...req }, m0 = await metrics(cdp), a = await page.evaluate(snapshot);
  await page.waitForTimeout(secs * 1000);
  const b = await page.evaluate(snapshot), m1 = await metrics(cdp), r1 = { ...req };
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  // (which frames differ from the one before: read back from the graphics chip, so in a pass of its own)
  await page.evaluate(() => { window.__perf.sample = true; });
  const c0 = await page.evaluate(snapshot);
  await page.waitForTimeout(Math.min(3000, secs * 1000));
  const c1 = await page.evaluate(snapshot);
  await page.evaluate(() => { window.__perf.sample = false; });
  const s = (b.t - a.t) / 1000, n = Math.max(1, b.frames - a.frames), per = (k) => (b[k] - a[k]) / s;
  const stamps = await page.evaluate((from) => window.__perf.stamps.slice(from), a.stamps);
  const gaps = stamps.slice(1).map((t, i) => t - stamps[i]).sort((x, y) => x - y);
  const R = {
    view: name, canvas: `${b.w}x${b.h}`, ratio: +b.ratio.toFixed(2), zoom: b.zoom, pitch: b.pitch, layers: b.layers, tiles: b.tiles,
    fps: +per("frames").toFixed(1), display: +per("display").toFixed(1), changed: c1.sampled > c0.sampled ? +((c1.changed - c0.changed) / (c1.sampled - c0.sampled)).toFixed(2) : null,
    mpx: +((per("frames") * b.w * b.h) / 1e6).toFixed(1), calls: Math.round((b.calls - a.calls) / n), tris: Math.round((b.tris - a.tris) / n),
    renderMs: +((b.renderMs - a.renderMs) / Math.max(1, b.renderN - a.renderN)).toFixed(2), renderMax: +b.renderMax.toFixed(1),
    gpuMs: b.gpuN > a.gpuN ? +((b.gpuMs - a.gpuMs) / (b.gpuN - a.gpuN)).toFixed(2) : null,
    scriptMsPerS: Math.round(((m1.ScriptDuration - m0.ScriptDuration) * 1000) / s), taskMsPerS: Math.round(((m1.TaskDuration - m0.TaskDuration) * 1000) / s),
    layouts: +((m1.LayoutCount - m0.LayoutCount) / s).toFixed(1), styles: +((m1.RecalcStyleCount - m0.RecalcStyleCount) / s).toFixed(1),
    gapP50: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)]) : null, gapP95: gaps.length ? Math.round(gaps[Math.floor(gaps.length * 0.95)]) : null,
    raf: +per("raf").toFixed(1), timers: +per("timers").toFixed(1), long: b.long - a.long, longMs: Math.round(b.longMs - a.longMs),
    otherFps: +per("otherFrames").toFixed(1), requestsPerMin: Object.fromEntries(Object.keys(r0).filter((k) => !k.endsWith("KB")).map((k) => [k, Math.round(((r1[k] - r0[k]) * 60) / s)])),
    // (the photos and heights loaded for this view since the page opened, MB)
    photoMB: +(r1.photoKB / 1024).toFixed(1), demMB: +(r1.demKB / 1024).toFixed(1),
    heapMB: Math.round(b.heap), every: b.every,
  };
  results[name] = R;
  const lim = process.env.BUDGET === "off" ? null : BUDGET[name.endsWith("-hidden") ? "hidden" : name], over = [];
  if (lim) {
    for (const k of ["fps", "mpx", "calls", "tris", "timers"]) if (lim[k] != null && R[k] > lim[k]) over.push(`${k} ${R[k]} > ${lim[k]}`);
    if (lim.requests != null && Object.values(R.requestsPerMin).reduce((x, y) => x + y, 0) > lim.requests) over.push(`requests ${JSON.stringify(R.requestsPerMin)} > ${lim.requests}/min`);
  }
  if (over.length) bad++;
  console.log(`${over.length ? "OVER" : "ok  "} ${name.padEnd(13)} ${String(R.fps).padStart(5)} fps (${R.changed == null ? "?" : Math.round(R.changed * 100) + "%"} changed, screen ${R.display})  ${R.canvas} = ${String(R.mpx).padStart(5)} Mpx/s  ` +
    `${String(R.calls).padStart(4)} calls ${String(R.tris).padStart(7)} tris  draw ${R.renderMs} ms${R.gpuMs != null ? " gpu " + R.gpuMs + " ms" : ""}  script ${R.scriptMsPerS} ms/s  timers ${R.timers}/s  ` +
    `req/min ${JSON.stringify(R.requestsPerMin)}${R.photoMB || R.demMB ? `  photos ${R.photoMB} MB heights ${R.demMB} MB so far` : ""}  heap ${R.heapMB} MB${R.otherFps ? "  other canvases " + R.otherFps + " fps" : ""}${R.every != null ? "  follow every " + R.every : ""}${over.length ? "  [" + over.join(", ") + "]" : ""}`);
  if (out && shot) await page.screenshot({ path: join(out, `${name}.png`) }).catch(() => {});
  return R;
}
// the page hidden, as a phone's is with the app in the background or the screen locked: what the page itself still does
// (a real browser also slows a hidden page's timers; here only the page's own behaviour is seen)
async function hidden(S, name) {
  if (SHOTS) return;
  await S.page.evaluate(() => {
    window.__perf.hidden = true;
    Object.defineProperty(document, "hidden", { get: () => true, configurable: true });
    Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await S.page.waitForTimeout(1500);
  const R = await measure(S, name, { shot: false });
  await S.page.evaluate(() => {
    const P = window.__perf;
    P.hidden = false;
    delete document.hidden; delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
    for (const cb of P.held.splice(0)) requestAnimationFrame(cb);
  });
  return R;
}
// a vehicle's card opened by a tap on it, as a visitor does
async function tapVehicle(page, kinds) {
  for (let i = 0; i < 8; i++) {
    const at = await page.evaluate((kinds) => {
      const m = window.__tv.map, c = m.getCenter();
      const list = window.__vehicles().filter((v) => kinds.includes(v.kind) && !v.under && !v.last).map((v) => ({ v, p: m.project([v.x, v.y]) }))
        .filter((o) => o.p.x > 40 && o.p.x < innerWidth - 40 && o.p.y > 120 && o.p.y < innerHeight - 320)
        .sort((a, b) => Math.hypot(a.v.x - c.lng, a.v.y - c.lat) - Math.hypot(b.v.x - c.lng, b.v.y - c.lat) || (a.v.key < b.v.key ? -1 : 1));
      if (!list[0]) return null;
      const c0 = window.__vehPartPx?.(list[0].v.key)?.map((p) => p.c).filter(Boolean), q = c0?.[Math.floor(c0.length / 2)];
      return q && Number.isFinite(q[0]) ? q : [list[0].p.x, list[0].p.y];
    }, kinds);
    if (at) {
      await page.touchscreen.tap(at[0], at[1]);
      const ok = await page.waitForFunction(() => !document.getElementById("card").hidden && !document.getElementById("cardRide").hidden, null, { timeout: 2500 }).then(() => true).catch(() => false);
      if (ok) return true;
    }
    await page.waitForTimeout(700);
  }
  return false;
}
const settle = (page, ms = 3500) => page.waitForTimeout(SHOTS ? Math.max(6000, ms) : ms);

/* ---------- the map alone, nothing moving ---------- */
if (want("idle")) {
  const S = await open({ "tv-veh": "off", "tv-air": "off" });
  // (the trains' layers and the tiles around the view still come in during the first seconds)
  await settle(S.page, 10000);
  await measure(S, "idle");
  await hidden(S, "idle-hidden");
  await S.ctx.close();
}
/* ---------- the city's vehicles (by the timetable, a Monday at 7:32, the same on every run), following one, riding along ---------- */
if (["home", "vehicles", "follow", "ride", "ego"].some(want)) {
  // (the timetable's clock from 7:32 on, running as the page's own; stopped there for the pictures)
  const S = await open({ "tv-air": "off" }, SHOTS ? () => { window.__vehPlanOnly = true; window.__vehClock = { day: 1, sec: 7.5 * 3600 + 120 }; window.__vehFreezeAt = 1; }
    : () => { const t0 = performance.now(); window.__vehPlanOnly = true; window.__vehClock = { day: 1, get sec() { return 7.5 * 3600 + 120 + (performance.now() - t0) / 1000; } }; });
  const { page } = S;
  await page.waitForFunction(() => window.__vehicles && window.__vehicles().length > 0, null, { timeout: 60000 });
  // (as the page opens: the whole inner city from above, where most visits stay)
  await settle(page, 6000);
  if (want("home")) await measure(S, "home");
  await page.evaluate(() => window.__tv.map.jumpTo({ center: [16.3725, 48.2085], zoom: 16.2, pitch: 50, bearing: -20 }));
  await page.waitForFunction(() => window.__tv.map.loaded(), null, { timeout: 30000 }).catch(() => {});
  await settle(page);
  if (want("vehicles")) await measure(S, "vehicles");
  if (["follow", "ride", "ego"].some(want) && await tapVehicle(page, ["tram", "bus"])) {
    if (want("follow")) {
      await page.click("#cardFollow");
      await settle(page);
      await measure(S, "follow");
      await hidden(S, "follow-hidden");
      await page.click("#cardFollow");
      await page.waitForTimeout(500);
    }
    if (want("ride") || want("ego")) {
      await page.click("#cardRide");
      await settle(page);
      if (want("ride")) await measure(S, "ride");
      if (want("ego")) {
        await page.click("#cardEgo");
        await settle(page, 5000);
        await measure(S, "ego");
        await hidden(S, "ego-hidden");
      }
    }
  } else if (["follow", "ride", "ego"].some(want)) { console.log("FAIL no vehicle to tap"); bad++; }
  await S.ctx.close();
}
/* ---------- aircraft (the local relay's live readings: start the server without AIR=off) ---------- */
if (["air", "airfollow", "chase", "cockpit"].some(want)) {
  const S = await open({ "tv-veh": "off" });
  const { page } = S;
  await page.evaluate((c) => window.__tv.map.jumpTo({ center: c, zoom: 9.2, pitch: 0, bearing: 0 }), process.env.AIR_FAKE ? process.env.AIR_FAKE.split(",").slice(0, 2).map(Number).reverse() : [16.5, 48.12]);
  const some = await page.waitForFunction(() => window.__aircraft && window.__aircraft().some((a) => a.air && a.screen && a.gs > 120), null, { timeout: 40000 }).then(() => true).catch(() => false);
  if (!some) { console.log("FAIL no aircraft in the air around Vienna (is the relay on?)"); bad++; }
  else {
    await settle(page);
    if (want("air")) await measure(S, "air");
    const pick = () => page.evaluate(() => { const l = window.__aircraft().filter((a) => a.air && a.screen && a.gs > 120 && a.screen[0] > 30 && a.screen[0] < innerWidth - 30 && a.screen[1] > 110 && a.screen[1] < innerHeight - 300); return l[0] ? { hex: l[0].hex, at: l[0].screen } : null; });
    if (want("airfollow")) {
      const a = await pick();
      if (a) {
        await page.touchscreen.tap(a.at[0], a.at[1]);
        const ok = await page.waitForFunction(() => !document.getElementById("cardFollow").hidden, null, { timeout: 4000 }).then(() => true).catch(() => false);
        if (ok) { await page.click("#cardFollow"); await settle(page, 5000); await measure(S, "airfollow"); await page.click("#cardFollow").catch(() => {}); }
        else console.log("skip airfollow: the tap opened no card");
      }
    }
    if (want("chase") || want("cockpit")) {
      const hex = await page.evaluate(() => window.__aircraft().filter((a) => a.air && a.gs > 120).sort((a, b) => (a.hex < b.hex ? -1 : 1))[0]?.hex);
      if (hex && await page.evaluate((h) => window.__fly(h, "chase"), hex)) {
        await settle(page, 6000);
        if (want("chase")) await measure(S, "chase");
        if (want("cockpit")) {
          await page.evaluate((h) => window.__fly(h, "cockpit"), hex);
          await settle(page, 8000);
          await measure(S, "cockpit");
          await hidden(S, "cockpit-hidden");
        }
      } else console.log("skip chase/cockpit: no aircraft to fly along with");
    }
  }
  await S.ctx.close();
}
/* ---------- navigation: a short route through the city, the position walking along it ---------- */
if (want("nav")) {
  const S = await open({ "tv-air": "off", "tv-voice": "off", "tv-nav-ok": "1" }, () => { window.__vehPlanOnly = true; window.__vehClock = { day: 1, sec: 7.5 * 3600 + 120 }; });
  // (as a visitor does: the own position, a goal 4 km away, the route shown, then "Los")
  const { page } = S;
  const ready = () => page.waitForFunction(() => { const m = window.__tv?.map; return document.documentElement.dataset.map === "ready" && m && !m.isMoving() && m.getPixelRatio() >= 2 && m.loaded(); }, null, { timeout: 60000 });
  await page.evaluate(() => { location.hash = location.hash + "&ziel=16.3476,48.1967"; });
  await page.reload({ waitUntil: "load" });
  await ready();
  if (process.env.COOL === "1") await page.evaluate(() => dispatchEvent(new CustomEvent("tinymaps", { detail: { kind: "device.heat", cool: true } })));
  await page.click("#locate").catch(() => {});
  const started = await page.waitForFunction(() => !document.getElementById("navGo").hidden && document.getElementById("navGo").offsetParent, null, { timeout: 30000 })
    .then(() => page.click("#navGo")).then(() => page.evaluate(hookMap)).then(() => true).catch(() => false);
  if (started) {
    // (the position moves on every second, as a phone's does)
    let k = 0;
    const walk = setInterval(() => { k++; S.ctx.setGeolocation({ latitude: 48.2082 - k * 0.00004, longitude: 16.3738 + k * 0.00011, accuracy: 5 }).catch(() => {}); }, 1000);
    await settle(S.page, 6000);
    await measure(S, "nav");
    await hidden(S, "nav-hidden");
    clearInterval(walk);
  } else console.log("skip nav: no route could be started here");
  await S.ctx.close();
}

await browser.close();
if (out && !SHOTS) await writeFile(join(out, "result.json"), JSON.stringify({ at: new Date().toISOString(), secs: SECS, cpu: CPU, results }, null, 1));
if (bad) { console.error(`${bad} view(s) over their budget (docs/performance.md)`); process.exit(1); }
if (!SHOTS) console.log("every view within its budget");
