// Does the map start? Run by scripts/deploy.sh on the stamped site before anything is uploaded: a deploy whose map
// does not start never goes out. Each page is opened fresh with a few settings a visitor may have saved, and counts
// as started only when boot.js has marked it "ready" (an exception in app.js's own code is caught there and shown as
// "the map could not start" without any page error, so page errors alone are not enough).
//   node scripts/smoke_start.mjs <playwright-core index.mjs> <base url, e.g. http://127.0.0.1:9871>
// The browser comes from scripts/browser.mjs (CHROMIUM, CHROMIUM_ARGS), with its own sandbox on.
import { launch } from "./browser.mjs";

const [pw, base] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/smoke_start.mjs <playwright-core index.mjs> <base url>"); process.exit(2); }
const { chromium } = await import(pw);
const port = Number(new URL(base).port);
const b = await launch(chromium, [port]);

// (saved settings that change what the page runs while it starts)
const SETTINGS = [
  {},
  { "tv-bkm": "on", "tv-boden": "on", "tv-look": "mini" },
  // (a visitor whose last update is long ago: what's new comes as a pill, site/neu.mjs)
  { "tv-look": "real", "tv-neu": '{"d":"2026-12-01","n":0}' },
  { "tv-radar": "off", "tv-veh": "on", "tv-air": "on", "tv-fps": "60", "tv-explored": "on" },
];
// (and the cities with live Öffis of their own timetable and real time loading as the page starts: Zagreb, Krefeld, Berlin)
const PAGES = ["/wien", "/oesterreich", "/", "/zagreb", "/krefeld", "/berlin"];
let bad = 0;
for (const ls of SETTINGS) for (const path of PAGES) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "de-AT" });
  await ctx.addInitScript((o) => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, ls);
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(`${base}${path}?test=1`, { waitUntil: "load" }).catch((e) => errs.push(String(e).slice(0, 200)));
  // ready, failed, or still loading after a minute (a slow machine is fine, a hang is not)
  const state = await page.waitForFunction(() => document.documentElement.dataset.map === "ready" || document.documentElement.dataset.map === "failed",
    null, { timeout: 60000 }).then(() => page.evaluate(() => document.documentElement.dataset.map)).catch(() => "timeout");
  // (and a few seconds more: code that runs once the map is up)
  if (state === "ready") await page.waitForTimeout(4000);
  const ok = state === "ready" && !errs.length;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${path} ${JSON.stringify(ls)} ${state}${errs.length ? " " + JSON.stringify(errs) : ""}`);
  await ctx.close();
}
await b.close();
if (bad) { console.error(`the map did not start on ${bad} page(s): not deployed`); process.exit(1); }
console.log("the map starts on every page");
