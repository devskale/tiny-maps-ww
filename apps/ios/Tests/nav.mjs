// The page's side of Siri, other apps and navigation with the screen locked (docs/apps.md), in a browser as the iOS
// app runs it: the bundle from local/phone/serve.mjs, bridge.js, and a stand-in for the app that records what the
// page posts and answers the position. Checks: the saved places go to the app; #suche=<words>&navi&los takes a clear
// match and starts the navigation by itself after the count; the navigation hands the app the route and the page's
// words (nav.start); the app's request for sentences is answered; the end goes to the app (nav.stop).
//   node apps/ios/Tests/nav.mjs <playwright-core/index.mjs> <address of local/phone/serve.mjs>
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch } from "../../../scripts/browser.mjs";

const [pw, base] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(pw.endsWith(".mjs") ? pw : pw + "/index.mjs").href);
const bridge = readFileSync(new URL("../Sources/TinyMaps/bridge.js", import.meta.url), "utf8");
const failed = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed.push(what); };

// the app: every message kept; the position from "Core Location" at the Karlsplatz, a few hundred metres from the goal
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
  // a saved place, as a person would have one
  localStorage.setItem("tv-saved", JSON.stringify([{ kind: "home", name: "Daheim", pos: [16.3590, 48.2080] }, { kind: "star", name: "Lieblingscafé", pos: [16.3655, 48.2104] }]));
};

const browser = await launch(chromium, [new URL(base).port]);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "de-AT" });
await ctx.route((u) => /(^|\.)nenaj\.at$/.test(u.hostname), (r) => r.abort());
await ctx.addInitScript(app);
await ctx.addInitScript(bridge);
const errors = [];
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
const waitFor = (fn, timeout, what) => page.waitForFunction(fn, null, { timeout, polling: 250 }).then(() => true, () => { console.log(`  (waited ${timeout / 1000} s for ${what})`); return false; });
const sent = (op) => page.evaluate((o) => window.__app.sent.filter((m) => m.op === o), op);

await page.goto(`${base}/wien?test=1&go=1#suche=${encodeURIComponent("Lieblingscafé")}&navi&los`, { waitUntil: "load" });
await waitFor(() => window.__tv?.map?.loaded(), 60000, "the map");
await waitFor(() => window.__app.sent.some((m) => m.op === "favs"), 10000, "the saved places");
const favs = (await sent("favs")).at(-1);
check(favs?.list?.length === 2 && favs.list[0].kind === "home", `the saved places go to the app: ${JSON.stringify(favs?.list?.map((x) => x.name))}`);

// the clear match: the start sheet counts down and starts by itself
const counted = await waitFor(() => /\d/.test(document.getElementById("navTakeGo").textContent) && !document.getElementById("navTake").hidden, 15000, "the count");
const label = await page.evaluate(() => document.getElementById("navTakeGo").textContent);
check(counted, `the start sheet counts down: "${label}"`);
await waitFor(() => document.body.classList.contains("navigating"), 10000, "the navigation");
await waitFor(() => window.__app.sent.some((m) => m.op === "nav.start"), 30000, "nav.start");
const start = (await sent("nav.start"))[0];
check(start && start.route.line.length > 1 && start.route.steps.length > 0 && start.profile && start.goal?.length === 2,
  `nav.start: ${start?.route.line.length} points, ${start?.route.steps.length} steps, ${start?.profile}, goal ${start?.goal}`);
check(start?.phrases?.ahead === "In {d} {what}{then}." && start.phrases.moves["turn|right"] === "Rechts abbiegen" && start.phrases.dist["200"] === "200 Metern",
  `the page's words: "${start?.phrases?.ahead}", "${start?.phrases?.moves["turn|right"]}", "${start?.phrases?.dist["200"]}"`);

// the app took it: the page leaves the moves to it (no nav.say for a move from the page after 4 s)
await page.waitForTimeout(4000);
check(!(await sent("nav.say")).some((m) => /abbiegen/.test(m.text)), "the moves are the app's once it took the navigation");
// the app asks for sentences: with the voice the page renders them (a WAV each), without it nothing breaks
await page.evaluate(() => window.__tinymaps.answer({ kind: "nav.need", texts: ["Jetzt rechts abbiegen."] }));
await waitFor(() => window.__app.sent.some((m) => m.op === "nav.clip"), 90000, "nav.clip");
const clip = (await sent("nav.clip"))[0];
check(clip?.text === "Jetzt rechts abbiegen." && clip.wav.length > 1000, `nav.clip: "${clip?.text}", ${clip?.wav.length} characters of WAV`);

// the app ends it (Siri, arrived): the page stops without telling the app again
await page.evaluate(() => window.__tinymaps.answer({ kind: "nav.ended", reason: "siri" }));
await waitFor(() => !document.body.classList.contains("navigating"), 5000, "the end");
check(!(await page.evaluate(() => document.body.classList.contains("navigating"))) && !(await sent("nav.stop")).length, "nav.ended stops the page's navigation, no nav.stop back");
check(!errors.length, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
await browser.close();
console.log(failed.length ? `\n${failed.length} failed` : "\nall passed");
process.exit(failed.length ? 1 : 0);
