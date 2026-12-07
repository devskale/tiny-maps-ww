// The page's side of the Dynamic Island (docs/apps.md, "Dynamic Island and Live Activities"), in a browser as the iOS
// app runs it: the website from local/serve.mjs marked as the phone app, bridge.js, and a stand-in for the app that
// records what the page posts. Checks: a station's board has a pin on every departure still ahead; the pin hands the
// app the departure (live.start: line, colour, times), a second press takes it back (live.end), the island's button
// (live.ended) clears the pin; the navigation tells the destination's name and follows the island's "Ansagen"
// button; and a plain browser, or an app without Live Activities (Android), shows no pin and posts nothing.
//   node apps/ios/Tests/live.mjs <playwright-core/index.mjs> <address of local/serve.mjs>
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch } from "../../../scripts/browser.mjs";

const [pw, base] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(pw.endsWith(".mjs") ? pw : pw + "/index.mjs").href);
const bridge = readFileSync(new URL("../Sources/TinyMaps/bridge.js", import.meta.url), "utf8");
const failed = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed.push(what); };

// the page as the apps' bundle marks it (html data-app="phone"), before its own scripts run
const phone = () => {
  const mark = () => { if (document.documentElement) document.documentElement.dataset.app = "phone"; return !!document.documentElement; };
  if (!mark()) new MutationObserver((_, o) => { if (mark()) o.disconnect(); }).observe(document, { childList: true });
};
// the app: every message kept; the position from "Core Location" at the Karlsplatz
const app = () => {
  const state = (window.__app = { sent: [] });
  const answer = (m) => window.__tinymaps.answer(m);
  window.webkit = { messageHandlers: { tinymaps: { postMessage(m) {
    state.sent.push(JSON.parse(JSON.stringify(m)));
    if (m.op === "nav.start") setTimeout(() => answer({ kind: "nav.started" }));
    if (m.op === "geo.start") setTimeout(() => {
      answer({ kind: "geo.granted", ids: [m.id] });
      setTimeout(() => answer({ kind: "geo.position", position: { latitude: 48.2005, longitude: 16.3700, accuracy: 8, altitude: null,
        altitudeAccuracy: null, heading: null, speed: null, timestamp: Date.now() } }), 100);
    });
  } } } };
  localStorage.setItem("tv-saved", JSON.stringify([{ kind: "star", name: "Lieblingscafé", pos: [16.3655, 48.2104] }]));
};
// a board as /api/departures answers: one departure leaving now, the others ahead
const board = { lines: [
  { line: "U1", kind: "U-Bahn", towards: "Oberlaa", mins: [3, 7, 11], late: 0, live: true },
  { line: "2", kind: "Straßenbahn", towards: "Dornbach", mins: [0, 6], late: 3, live: true },
  { line: "1A", kind: "Bus", towards: "Schottentor", mins: [0], late: 0, live: false },
] };

const browser = await launch(chromium, [new URL(base).port]);
async function open(withApp, hash) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "de-AT" });
  await ctx.route((u) => /(^|\.)nenaj\.at$/.test(u.hostname), (r) => r.abort());
  await ctx.route((u) => u.pathname === "/api/departures", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(board) }));
  if (withApp) { await ctx.addInitScript(phone); await ctx.addInitScript(app); await ctx.addInitScript(bridge); }
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/wien?test=1&go=1${hash}`, { waitUntil: "load" });
  const waitFor = (fn, timeout, what) => page.waitForFunction(fn, null, { timeout, polling: 250 }).then(() => true, () => { console.log(`  (waited ${timeout / 1000} s for ${what})`); return false; });
  await waitFor(() => window.__tv?.map?.loaded(), 60000, "the map");
  return { ctx, page, errors, waitFor, sent: (op) => page.evaluate((o) => window.__app.sent.filter((m) => m.op === o), op) };
}
// A station's card with its board: a stop of the map tapped (one in the middle of the screen, clear of the buttons; a
// tap that met a vehicle driving over the stop closes that card and tries the next stop)
async function board0(page, waitFor) {
  const find = () => page.evaluate(() => {
    const m = window.__tv.map;
    return m.queryRenderedFeatures().filter((f) => ["ubahn", "tram", "bus"].includes(f.properties?.k) && f.geometry.type === "Point")
      .map((f) => m.project(f.geometry.coordinates)).filter((p) => p.x > 30 && p.x < 360 && p.y > 140 && p.y < 640).slice(0, 8);
  });
  // (a part of the inner city with stops close together; set again whenever the page's own start moved the map since)
  const there = () => page.evaluate(() => {
    const m = window.__tv.map, c = m.getCenter();
    if (Math.abs(c.lng - 16.3745) < 1e-4 && Math.abs(c.lat - 48.2045) < 1e-4 && Math.abs(m.getZoom() - 16.4) < 0.05) return true;
    m.jumpTo({ center: [16.3745, 48.2045], zoom: 16.4, pitch: 0, bearing: 0 });
    return false;
  });
  // (the stops are drawn a moment after the map says it is loaded; each is looked up again right before its tap,
  // since the map may still be settling)
  for (let i = 0, k = 0; i < 60 && k < 8; i++) {
    if (!(await there())) { await page.waitForTimeout(800); continue; }
    const stops = await find();
    if (!stops.length) { await page.waitForTimeout(500); continue; }
    const p = stops[k++ % stops.length];
    await page.touchscreen.tap(p.x, p.y);
    if (await waitFor(() => document.querySelectorAll("#cardDeps .dep").length >= 3, 8000, "a board")) return true;
    await page.evaluate(() => document.getElementById("cardClose").click());
    await page.waitForTimeout(400);
  }
  return false;
}

/* ---------- the iOS app ---------- */
{
  const { ctx, page, errors, waitFor, sent } = await open(true, "");
  const shown = await board0(page, waitFor);
  check(shown, "a station's card shows its board");
  const pins = await page.evaluate(() => [...document.querySelectorAll("#cardDeps .dep")].map((r) => [r.querySelector(".line")?.textContent, !!r.querySelector(".dep-pin")]));
  // (the kind of stop tapped comes first on the board, so the order is the stop's)
  const has = Object.fromEntries(pins);
  check(pins.length === 3 && has.U1 === true && has["2"] === true && has["1A"] === false, `a pin on every departure still ahead, none on one leaving now: ${JSON.stringify(pins)}`);
  const pinOf = (line) => page.locator(`#cardDeps .dep:has(.line:text-is("${line}")) .dep-pin`);
  const pin = pinOf("U1"), tramPin = pinOf("2");
  check((await pin.getAttribute("aria-label")) === "In der Dynamic Island mitzählen" && (await pin.getAttribute("aria-pressed")) === "false", "the pin is named and not pressed");
  const t0 = Date.now();
  await pin.click();
  const start = (await sent("live.start"))[0];
  check(start?.kind === "departure" && start.line === "U1" && start.towards === "Oberlaa" && start.vehicle === "rail" && /^#[0-9a-f]{6}$/i.test(start.colour) && start.live === true,
    `live.start: ${JSON.stringify(start && { kind: start.kind, line: start.line, colour: start.colour, vehicle: start.vehicle, station: start.station })}`);
  check(start && Math.abs(start.at - (t0 + 3 * 60000)) < 5000 && start.later.length === 2 && Math.abs(start.later[0] - (t0 + 7 * 60000)) < 5000,
    `its times: in ${Math.round((start?.at - t0) / 1000)} s, then ${start?.later.map((x) => Math.round((x - t0) / 1000))} s`);
  check((await pin.getAttribute("aria-pressed")) === "true" && (await pin.getAttribute("aria-label")) === "Aus der Dynamic Island lösen", "the pin is pressed");
  // the tram runs late and leaves now and in 6 min: the one in 6 min is pinned, the U1 let go
  await tramPin.click();
  const tram = (await sent("live.start"))[1];
  check(tram?.line === "2" && tram.vehicle === "tram" && tram.late === 3 && tram.later.length === 0 && Math.abs(tram.at - (Date.now() + 6 * 60000)) < 5000, `another departure takes the pin: ${tram?.line}, ${tram?.vehicle}, ${tram?.late} min late`);
  check((await pin.getAttribute("aria-pressed")) === "false", "one pin at a time");
  // pressed again: taken back
  await tramPin.click();
  check((await sent("live.end")).length === 1 && (await sent("live.end"))[0].kind === "departure", "a second press ends it (live.end)");
  // ended by the island's button
  await pin.click();
  await page.evaluate(() => window.__tinymaps.answer({ kind: "live.ended", which: "departure" }));
  check((await pin.getAttribute("aria-pressed")) === "false" && (await sent("live.end")).length === 1, "the island's button clears the pin, no live.end back");
  // back in front: the app says nothing runs any more
  await pin.click();
  await page.evaluate(() => window.__tinymaps.answer({ kind: "live.state", running: [], ended: [] }));
  check((await pin.getAttribute("aria-pressed")) === "false", "live.state without the departure clears the pin");
  check(!errors.length, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  await ctx.close();
}

/* ---------- the navigation: the destination's name, and the island's "Ansagen" button ---------- */
{
  const { ctx, page, errors, waitFor, sent } = await open(true, `#suche=${encodeURIComponent("Lieblingscafé")}&navi&los`);
  await waitFor(() => window.__app.sent.some((m) => m.op === "nav.start"), 60000, "nav.start");
  const start = (await sent("nav.start"))[0];
  check(start?.name === "Lieblingscafé", `nav.start names the destination: "${start?.name}"`);
  const was = await page.evaluate(() => document.getElementById("navVoice").getAttribute("aria-pressed"));
  await page.evaluate((on) => window.__tinymaps.answer({ kind: "nav.voice", on }), was !== "true");
  const now = await page.evaluate(() => document.getElementById("navVoice").getAttribute("aria-pressed"));
  check(was !== now, `the island's button switches the page's announcements: ${was} to ${now}`);
  await page.evaluate((on) => window.__tinymaps.answer({ kind: "nav.voice", on }), was === "true");
  check(!errors.length, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  await ctx.close();
}

/* ---------- a plain browser: no pin, nothing of the app ---------- */
{
  const { ctx, page, errors, waitFor } = await open(false, "");
  await board0(page, waitFor);
  const n = await page.evaluate(() => [document.querySelectorAll("#cardDeps .dep").length, document.querySelectorAll(".dep-pin").length]);
  check(n[0] >= 3 && n[1] === 0, `a browser's board has no pin: ${n[0]} departures, ${n[1]} pins`);
  check(!errors.length, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  await ctx.close();
}

await browser.close();
console.log(failed.length ? `\n${failed.length} failed` : "\nall passed");
process.exit(failed.length ? 1 : 0);
