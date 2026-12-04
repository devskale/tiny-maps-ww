// bridge.js in a browser, as the iOS app runs it. The bundle comes from local/phone/serve.mjs; before the page loads,
// what WebKit refuses a page on tinymaps://app (no secure context) is taken away: crypto.subtle, Cache Storage, the
// service worker, navigator.share, navigator.clipboard and navigator.wakeLock, and navigator.geolocation refuses. A
// stand-in for the app's side of the message handler (Bridge.swift) answers as Core Location and the share sheet do.
// Checks: worker.js still answers the page's /api/ requests inside it, the location button places the arrow (first
// the coarse position, then the precise one), a refused permission shows the page's message, the time limit counts
// from the permission on, watchPosition and clearWatch, the share button shares the website's address, closing the
// share sheet rejects, the wake lock keeps the screen on and ends with a hidden page. No request may reach
// maps.nenaj.at or world.nenaj.at, and the console stays free of errors.
//   node apps/ios/Tests/bridge.mjs <playwright-core/index.mjs> <address of local/phone/serve.mjs>
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS). This checks the page and bridge.js, not
// WebKit: what only a phone can show is listed in docs/apps.md.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch } from "../../../scripts/browser.mjs";

const [pw, base] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(pw.endsWith(".mjs") ? pw : pw + "/index.mjs").href);
const bridge = readFileSync(new URL("../Sources/TinyMaps/bridge.js", import.meta.url), "utf8");
const failed = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed.push(what); };
const website = (u) => { try { return /(^|\.)nenaj\.at$/.test(new URL(u).hostname); } catch { return false; } };
for (let i = 0; i < 60; i++) { if (await fetch(base + "/phone/app.json").then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }

// 1. no secure context, as on tinymaps://app: what WebKit then does not give a page
const insecure = () => {
  const drop = (proto, name) => { try { delete proto[name]; } catch {} };
  for (const name of ["share", "canShare", "clipboard", "wakeLock", "serviceWorker", "storage", "locks"]) drop(Navigator.prototype, name);
  drop(Crypto.prototype, "subtle");
  drop(Crypto.prototype, "randomUUID");
  drop(Window.prototype, "caches");
  drop(window, "caches");
  Object.defineProperty(window, "isSecureContext", { get: () => false, configurable: true });
  // WebKit keeps navigator.geolocation there, and every request fails with PERMISSION_DENIED
  const refuse = (ok, fail) => setTimeout(() => fail?.({ code: 1, message: "Origin does not have permission to use Geolocation service" }));
  Object.defineProperty(Navigator.prototype, "geolocation", { configurable: true, get: () => ({ getCurrentPosition: refuse, watchPosition: (ok, fail) => { refuse(ok, fail); return 1; }, clearWatch() {} }) });
};

// 2. the app's side of the message handler "tinymaps" (Bridge.swift), as a script in the page
const app = () => {
  const state = (window.__app = { sent: [], geo: "allow", grantAfter: 0, share: true, fixes: 0 });
  const answer = (m) => window.__tinymaps.answer(m);
  const fix = (accuracy) => ({ latitude: 48.20850 + state.fixes * 0.0001, longitude: 16.37250, accuracy, altitude: null, altitudeAccuracy: null,
    heading: null, speed: null, timestamp: Date.now() });
  window.webkit = { messageHandlers: { tinymaps: { postMessage(m) {
    state.sent.push(JSON.parse(JSON.stringify(m)));
    setTimeout(() => {
      if (m.op === "geo.start") {
        if (state.geo === "deny") return answer({ kind: "geo.error", ids: [m.id], code: 1 });
        setTimeout(() => {
          answer({ kind: "geo.granted", ids: [m.id] });
          // Core Location: the coarse position first, a precise one when asked for it
          if (state.geo === "allow") setTimeout(() => { state.fixes++; answer({ kind: "geo.position", position: fix(m.high ? 6 : 65) }); }, 150);
        }, state.grantAfter);
      } else if (m.op === "share") answer({ kind: "done", id: m.id, ok: state.share });
      else if (m.op === "copy") answer({ kind: "done", id: m.id, ok: true });
    });
  } } } };
};

const browser = await launch(chromium, [new URL(base).port]);
const requests = [], stopped = [], errors = [];
async function context(options = {}) {
  const c = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1, locale: "de-AT", ...options });
  c.on("request", (r) => requests.push(r.url()));
  await c.route((u) => website(u.href), (route) => { stopped.push(route.request().url()); route.abort(); });
  await c.addInitScript(insecure);
  await c.addInitScript(app);
  await c.addInitScript(bridge);
  return c;
}
const watch = (page) => {
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text() + (m.location()?.url ? ` (${m.location().url})` : "")); });
  page.on("pageerror", (e) => errors.push("pageerror " + e.message));
};
const waitFor = (page, fn, arg, timeout, what) => page.waitForFunction(fn, arg, { timeout, polling: 250 }).then(() => true, () => { console.log(`  (waited ${timeout / 1000} s for ${what})`); return false; });
const sent = (page, op) => page.evaluate((o) => window.__app.sent.filter((m) => !o || m.op === o), op);

const ctx = await context();
const page = await ctx.newPage(); watch(page);
await page.goto(`${base}/wien?test=1#map=15/48.20850/16.37250/0/0`, { waitUntil: "load" });
await waitFor(page, () => window.__tv?.map?.loaded(), null, 60000, "the map");

const env = await page.evaluate(() => ({ secure: isSecureContext, subtle: typeof crypto.subtle, caches: typeof caches, sw: "serviceWorker" in navigator,
  own: ["geolocation", "share", "clipboard", "wakeLock"].filter((k) => Object.getOwnPropertyDescriptor(navigator, k)) }));
check(!env.secure && env.subtle === "undefined" && env.caches === "undefined" && !env.sw,
  `no secure context: isSecureContext ${env.secure}, crypto.subtle ${env.subtle}, caches ${env.caches}, service worker ${env.sw}`);
check(env.own.length === 4, `bridge.js stands in for ${env.own.join(", ")}`);

// worker.js inside the page needs none of them: the live times, an address search
await waitFor(page, () => window.__vehicles && window.__vehicles().some((q) => q.eff != null), null, 90000, "a vehicle on real times");
const live = await page.evaluate(() => ({ vehicles: window.__vehicles().length, real: window.__vehicles().filter((q) => q.eff != null).length,
  answered: window.__phone.answered.filter((a) => a.path === "/api/live2").map((a) => a.status) }));
check(live.real > 0 && live.answered.includes(200), `live vehicles without a secure context: ${live.vehicles}, ${live.real} on real times, /api/live2 ${live.answered.join(",")}`);
const geo = await page.evaluate(() => fetch("/api/geocode?q=Stephansplatz&lang=de").then(async (r) => ({ status: r.status, n: (await r.json()).length })));
check(geo.status === 200 && geo.n > 0, `an address search without a secure context: ${geo.status}, ${geo.n} results`);

// a refused permission: the page says so (code 1) at once, it does not wait for a position
await page.evaluate(() => { window.__app.geo = "deny"; });
await page.click("#locate");
await waitFor(page, () => !document.getElementById("notice").hidden, null, 5000, "the notice");
const denied = await page.evaluate(() => { const n = document.getElementById("notice"), text = n.textContent; n.hidden = true; return text; });
// the apps' own message: the permission is the app's, not a browser's
check(/^Standort ist blockiert\. Erlaube ihn für tiny maps/.test(denied), `refused: "${denied}"`);

// the location button: the coarse position places the arrow, the precise one follows it
const before = await page.evaluate(() => { window.__app.geo = "allow"; return window.__app.sent.length; });
await page.click("#locate");
await waitFor(page, () => window.__tv.player.pos && window.__app.fixes >= 2, null, 10000, "the position");
await page.waitForTimeout(600);
const placed = await page.evaluate((from) => ({ pos: window.__tv.player.pos,
  ops: window.__app.sent.slice(from).filter((m) => m.op.startsWith("geo.")).map((m) => `${m.op}${m.high ? " precise" : ""}`),
  notice: document.getElementById("notice").hidden ? "" : document.getElementById("notice").textContent }), before);
check(placed.pos && Math.abs(placed.pos[0] - 16.3725) < 1e-6 && Math.abs(placed.pos[1] - 48.2087) < 1e-6 && !placed.notice,
  `the location button places the arrow at the precise position ${JSON.stringify(placed.pos)}, asked: ${placed.ops.join(", ")}${placed.notice ? `, notice "${placed.notice}"` : ""}`);
check(placed.ops.join() === "geo.start,geo.stop,geo.start precise,geo.stop", "each request ends once answered, so Core Location stops");

// the time limit counts from the permission on (the prompt may stay open longer), and says TIMEOUT (3)
const timing = await page.evaluate(() => new Promise((resolve) => {
  window.__app.geo = "silent"; window.__app.grantAfter = 700;
  const t0 = performance.now();
  navigator.geolocation.getCurrentPosition(() => resolve({ got: "position" }), (e) => resolve({ code: e.code, ms: Math.round(performance.now() - t0) }), { timeout: 300 });
}));
check(timing.code === 3 && timing.ms >= 950, `no position within the limit: error ${timing.code} after ${timing.ms} ms (permission after 700 ms, limit 300 ms)`);

// watchPosition: every position, a TIMEOUT when none came in time, nothing after clearWatch
const watched = await page.evaluate(async () => {
  window.__app.geo = "allow"; window.__app.grantAfter = 0;
  const seen = [], errs = [];
  const id = navigator.geolocation.watchPosition((p) => seen.push([p.coords.longitude, p.coords.latitude, p.coords.heading, p.coords.speed]), (e) => errs.push(e.code), { enableHighAccuracy: true, maximumAge: 2000, timeout: 400 });
  await new Promise((r) => setTimeout(r, 300));
  const p = (dx) => ({ latitude: 48.21, longitude: 16.37 + dx, accuracy: 5, altitude: 180, altitudeAccuracy: 3, heading: 90, speed: 12.5, timestamp: Date.now() });
  window.__tinymaps.answer({ kind: "geo.position", position: p(0.001) });
  // an old position Core Location kept from before the watch began is not passed on
  window.__tinymaps.answer({ kind: "geo.position", position: { ...p(0.002), timestamp: Date.now() - 60000 } });
  await new Promise((r) => setTimeout(r, 700));
  navigator.geolocation.clearWatch(id);
  window.__tinymaps.answer({ kind: "geo.position", position: p(0.003) });
  return { seen, errs, stop: window.__app.sent.some((m) => m.op === "geo.stop" && m.id === id) };
});
check(watched.seen.length === 2 && watched.seen[1][2] === 90 && watched.seen[1][3] === 12.5 && watched.seen[0][2] === null && watched.errs.includes(3) && watched.stop,
  `watchPosition: ${watched.seen.length} positions (heading ${watched.seen.map((s) => s[2]).join(", ")}), errors ${watched.errs.join(",")}, clearWatch stops it: ${watched.stop}`);

// the wake lock keeps the screen on, and ends when the page is hidden (app.js asks again when it is shown)
const lock = await page.evaluate(async () => {
  const before = window.__app.sent.length;
  const s = await navigator.wakeLock.request("screen");
  let released = 0;
  s.addEventListener("release", () => released++);
  Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
  document.dispatchEvent(new Event("visibilitychange"));
  delete document.hidden;
  const refused = await navigator.wakeLock.request("other").then(() => "granted", (e) => e.name);
  return { ops: window.__app.sent.slice(before).map((m) => `${m.op} ${m.on}`), released, gone: s.released, refused };
});
check(lock.ops.join() === "awake true,awake false" && lock.released === 1 && lock.gone && lock.refused === "TypeError",
  `wake lock: ${lock.ops.join(", ")}, released once when hidden: ${lock.gone}`);

// on a desktop the share button opens the share menu, whose copy button copies (navigator.clipboard): the website's
// address, never the app's own
await page.evaluate(() => window.__tv.map.jumpTo({ center: [16.3725, 48.2085], zoom: 15 }));
await page.click("#share");
await waitFor(page, () => !document.getElementById("shareMenu").hidden, null, 5000, "the share menu");
await page.click("#shareCopy");
await waitFor(page, () => window.__app.sent.some((m) => m.op === "copy") && document.getElementById("shareCopy").dataset.done, null, 5000, "the copy");
const copied = await page.evaluate(() => ({ text: window.__app.sent.find((m) => m.op === "copy").text, done: document.getElementById("shareCopy").dataset.done, shown: document.getElementById("shareUrl").value }));
check(/^https:\/\/maps\.nenaj\.at\/wien[?#]/.test(copied.text) && copied.done === "true" && copied.shown === copied.text, `the share menu shows and copies ${copied.text}`);
await page.close();

// on a phone it opens the share sheet (navigator.share); closing the sheet rejects with AbortError
{
  const phone = await context({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const p = await phone.newPage(); watch(p);
  await p.goto(`${base}/wien?test=1#map=15/48.20850/16.37250/0/0`, { waitUntil: "load" });
  await waitFor(p, () => window.__tv?.map?.loaded(), null, 60000, "the map");
  await p.tap("#share");
  await waitFor(p, () => window.__app.sent.some((m) => m.op === "share"), null, 5000, "the share sheet");
  const shared = await p.evaluate(() => window.__app.sent.find((m) => m.op === "share"));
  const closed = await p.evaluate(() => { window.__app.share = false; return navigator.share({ url: "/wien" }).then(() => "shared", (e) => e.name); });
  check(/^https:\/\/maps\.nenaj\.at\/wien[?#]/.test(shared.url) && closed === "AbortError", `the share sheet gets ${shared.url} ("${shared.title}"); closed: ${closed}`);
  await phone.close();
}
await browser.close();

check(!requests.some(website) && !stopped.length, `no request to maps.nenaj.at or world.nenaj.at (${requests.length} requests, ${stopped.length} stopped)`);
check(!requests.some((u) => new URL(u).origin === new URL(base).origin && new URL(u).pathname.startsWith("/api/")), "no /api/ request left the page");
check(!errors.length, `no console errors${errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""}`);
console.log(failed.length ? `\n${failed.length} failed` : "\nall passed");
process.exit(failed.length ? 1 : 0);
