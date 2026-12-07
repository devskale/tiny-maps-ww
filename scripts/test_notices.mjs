// The notices (Bogen "tiny vienna", page "Hinweise") against a local server: the notice before the first navigation
// comes once and starts the navigation from "Verstanden" (Abbrechen starts none); the speed camera announcements are
// off by default, switching them on asks first (Abbrechen leaves them off, an old "on" without the answer announces
// nothing); a simulated drive past a camera announces it in Wien and says nothing in München or Zürich, where the
// camera symbols also leave the map while driving; where the announcements may speak at all (deepInAustria). The
// route API is answered here with a straight line and the camera list with one camera on it, so nothing leaves this
// computer. Pictures of the sheets (phone and computer, German and English) go to SHOTS (a folder), when it is set.
//   [SHOTS=folder] node scripts/test_notices.mjs <playwright-core index.mjs> <base url>
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/test_notices.mjs <playwright-core index.mjs> <base url>"); process.exit(2); }
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let bad = 0;
// (ONLY=1,3 runs those parts; ONLY=5:München one drive)
const ONLY = process.env.ONLY || "", part = (n) => !ONLY || ONLY.split(",").some((x) => x.split(":")[0] === n);
const check = (what, ok, info = "") => { if (!ok) { bad++; console.log("FAIL", what, info); } else console.log("ok  ", what); };

// the route API: a straight line from "from" to "to", a corner every 40 m
function route(url) {
  const q = new URL(url).searchParams, f = q.get("from").split(",").map(Number), t = q.get("to").split(",").map(Number);
  const kx = 111320 * Math.cos((f[1] * Math.PI) / 180), ky = 110540, m = Math.hypot((t[0] - f[0]) * kx, (t[1] - f[1]) * ky), n = Math.max(2, Math.round(m / 40));
  const line = Array.from({ length: n + 1 }, (_, i) => [f[0] + ((t[0] - f[0]) * i) / n, f[1] + ((t[1] - f[1]) * i) / n]);
  return { line, metres: Math.round(m), seconds: Math.round(m / 8),
    steps: [{ type: "depart", mod: "straight", name: "", loc: line[0] }, { type: "arrive", mod: "", name: "", loc: line[n] }] };
}
const along = (a, z, k) => [a[0] + (z[0] - a[0]) * k, a[1] + (z[1] - a[1]) * k];

async function open({ lang = "de", phone = true, at, settings = {}, cam = null, path = "/wien", hash = "" }) {
  const ctx = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, locale: lang === "en" ? "en-GB" : "de-AT",
    geolocation: { longitude: at[0], latitude: at[1], accuracy: 5 }, permissions: ["geolocation"], hasTouch: phone, isMobile: phone });
  await ctx.addInitScript((o) => {
    if (!sessionStorage.getItem("tv-test-seeded")) { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); sessionStorage.setItem("tv-test-seeded", "1"); }
    // (every note the map shows, in order)
    window.__notes = [];
    addEventListener("DOMContentLoaded", () => {
      const n = document.getElementById("notice");
      if (n) new MutationObserver(() => { if (!n.hidden && n.textContent) window.__notes.push(n.textContent); }).observe(n, { childList: true, attributes: true, subtree: true });
    });
  }, { "tv-voice": "off", "tv-veh": "off", "tv-air": "off", "tv-wake": "off", ...settings });
  await ctx.route("**/api/route*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(route(r.request().url())) }));
  if (cam) await ctx.route("**/data/at/blitzer.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ stand: "2026-12-06", pts: [[cam[0], cam[1], 50, 0]], sections: [] }) }));
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`${base}${path}?test${lang === "en" ? "&lang=en" : ""}${hash}`);
  await page.waitForFunction(() => !!window.__tv?.map && document.documentElement.dataset.map === "ready", null, { timeout: 90000 });
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const shown = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); return !!e && !e.hidden && e.getBoundingClientRect().height > 0; }, id);
const navOn = (page) => page.evaluate(() => window.__tv.nav.on);
const takeGo = async (page) => { await page.waitForSelector("#navTake:not([hidden]) #navTakeGo", { timeout: 30000 }); await page.click("#navTakeGo"); };

/* ---------- 1. the notice before the first navigation (phone, German) ---------- */
if (part("1")) {
  const START = [16.3725, 48.2010], GOAL = [16.3390, 48.1955];
  const link = `#ziel=${GOAL[0]},${GOAL[1]}&zn=Westbahnhof&navi`;
  const { ctx, page, errors } = await open({ at: START, hash: link });
  await takeGo(page);
  await page.waitForSelector("#navNotice:not([hidden])", { timeout: 10000 });
  await page.waitForTimeout(700);
  check("first navigation: the notice comes before it starts", (await shown(page, "navNotice")) && !(await navOn(page)));
  check("the notice: five points and its link to the legal page", await page.evaluate(() => document.querySelectorAll("#navNotice li").length === 5 && /\/impressum#nutzung$/.test(document.getElementById("navNoticeMore").href)));
  await shot(page, "nav-notice-phone-de");
  await page.click("#navNoticeNo");
  await page.waitForTimeout(600);
  check("Abbrechen: no navigation, nothing remembered", !(await navOn(page)) && !(await shown(page, "navNotice")) && (await page.evaluate(() => localStorage.getItem("tv-nav-ok"))) === null);
  // (the next try asks again; Esc answers as Abbrechen does)
  const again = async () => {
    await page.goto(`${base}/wien?test&r=${Date.now()}${link}`);
    await page.waitForFunction(() => !!window.__tv?.map && document.documentElement.dataset.map === "ready", null, { timeout: 90000 });
    await takeGo(page);
    await page.waitForSelector("#navNotice:not([hidden])", { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);
  };
  await again();
  check("next try after Abbrechen: the notice again", await shown(page, "navNotice"));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  check("Esc: no navigation", !(await navOn(page)) && !(await shown(page, "navNotice")));
  await again();
  await page.click("#navNoticeOk");
  await page.waitForFunction(() => window.__tv.nav.on, null, { timeout: 15000 }).catch(() => {});
  check("Verstanden: the navigation starts and the answer is kept", (await navOn(page)) && (await page.evaluate(() => localStorage.getItem("tv-nav-ok"))) === "1");
  await page.click("#navEnd").catch(() => page.evaluate(() => document.getElementById("navEnd").click()));
  await page.waitForTimeout(800);
  // (a new navigation, after a reload: no notice any more)
  await page.goto(`${base}/wien?test&r=${Date.now()}${link}`);
  await page.waitForFunction(() => !!window.__tv?.map && document.documentElement.dataset.map === "ready", null, { timeout: 90000 });
  await takeGo(page);
  await page.waitForFunction(() => window.__tv.nav.on, null, { timeout: 15000 }).catch(() => {});
  check("second navigation: starts at once, no notice", (await navOn(page)) && !(await shown(page, "navNotice")));
  await shot(page, "nav-settings-line-phone-de-before");
  check("no page errors (notice)", !errors.length, JSON.stringify(errors));
  await ctx.close();
}

/* ---------- 2. the notice in English on a computer, and both sheets' pictures ---------- */
for (const [lang, phone] of part("2") ? [["en", false], ["de", false], ["en", true], ["de", true]] : []) {
  const START = [16.3725, 48.2010], GOAL = [16.3390, 48.1955];
  const { ctx, page } = await open({ lang, phone, at: START, hash: `#ziel=${GOAL[0]},${GOAL[1]}&zn=Westbahnhof&navi` });
  await takeGo(page);
  await page.waitForSelector("#navNotice:not([hidden])", { timeout: 10000 });
  await page.waitForTimeout(700);
  const t = await page.evaluate(() => document.getElementById("navNoticeTitle").textContent);
  check(`notice title in ${lang}`, lang === "en" ? t === "Before you set off" : t === "Bevor du losfährst", t);
  if (lang === "en") check("English notice links the English legal page", await page.evaluate(() => /\/legal#terms$/.test(document.getElementById("navNoticeMore").href)));
  await shot(page, `nav-notice-${phone ? "phone" : "desktop"}-${lang}`);
  await page.click("#navNoticeNo");
  await page.waitForTimeout(400);
  // the settings: the line under "Navigation", and the question for the speed cameras
  await page.evaluate(() => document.getElementById("settingsBtn").click());
  await page.waitForTimeout(500);
  await page.evaluate(() => { const g = document.getElementById("grpNav"); g.open = true; });
  await page.waitForTimeout(500);
  await page.evaluate(() => document.getElementById("noteNav").scrollIntoView({ block: "start" }));
  await shot(page, `nav-settings-${phone ? "phone" : "desktop"}-${lang}`);
  await page.evaluate(() => document.getElementById("setBlitzer").click());
  await page.waitForSelector("#camAsk:not([hidden])", { timeout: 10000 });
  await page.waitForTimeout(700);
  await shot(page, `cam-ask-${phone ? "phone" : "desktop"}-${lang}`);
  await page.click("#camAskNo");
  await ctx.close();
}

/* ---------- 3. speed camera announcements: off by default, asked before on ---------- */
if (part("3")) {
  const { ctx, page, errors } = await open({ at: [16.3725, 48.2010] });
  const state = () => page.evaluate(() => ({ on: document.getElementById("setBlitzer").checked, v: localStorage.getItem("tv-blitzer"), ok: localStorage.getItem("tv-blitzer-ok"), ask: !document.getElementById("camAsk").hidden }));
  check("speed camera announcements off by default", !(await state()).on);
  await page.evaluate(() => document.getElementById("settingsBtn").click());
  await page.waitForTimeout(400);
  await page.evaluate(() => { document.getElementById("grpNav").open = true; });
  await page.waitForTimeout(400);
  await page.click("#setBlitzer", { force: true });
  await page.waitForTimeout(500);
  let s = await state();
  check("switching on asks first, the switch stays off", s.ask && !s.on && s.v !== "on", JSON.stringify(s));
  await page.click("#camAskNo");
  await page.waitForTimeout(500);
  s = await state();
  check("Abbrechen: still off", !s.ask && !s.on && s.v !== "on" && !s.ok, JSON.stringify(s));
  await page.click("#setBlitzer", { force: true });
  await page.waitForSelector("#camAsk:not([hidden])", { timeout: 5000 });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  s = await state();
  check("Esc: still off", !s.ask && !s.on && !s.ok, JSON.stringify(s));
  await page.click("#setBlitzer", { force: true });
  await page.waitForSelector("#camAsk:not([hidden])", { timeout: 5000 });
  await page.click("#camAskOk");
  await page.waitForTimeout(500);
  s = await state();
  check("Einschalten: on, the answer kept", !s.ask && s.on && s.v === "on" && s.ok === "1", JSON.stringify(s));
  await page.click("#setBlitzer", { force: true });
  await page.waitForTimeout(400);
  s = await state();
  check("switched off: off, the answer kept", !s.on && s.v === "off" && s.ok === "1", JSON.stringify(s));
  await page.click("#setBlitzer", { force: true });
  await page.waitForTimeout(500);
  s = await state();
  check("switched on again: on at once, no second question", !s.ask && s.on && s.v === "on", JSON.stringify(s));
  check("no page errors (question)", !errors.length, JSON.stringify(errors));
  await ctx.close();
  // an old "on" without the answer (from before the question, or carried over) announces nothing
  const o = await open({ at: [16.3725, 48.2010], settings: { "tv-blitzer": "on" } });
  check("old \"on\" without the answer: shown and treated as off", !(await o.page.evaluate(() => document.getElementById("setBlitzer").checked)));
  await o.ctx.close();
}

/* ---------- 4. where the announcements may speak ---------- */
if (part("4")) {
  const { ctx, page } = await open({ at: [16.3725, 48.2010] });
  await page.waitForFunction(() => window.__tv.deepInAustria([16.37, 48.2]), null, { timeout: 20000 }).catch(() => {});
  const P = {
    "Wien, Karlsplatz": [[16.3725, 48.2010], true],
    "Salzburg, Mirabellplatz": [[13.0432, 47.8057], true],
    "Graz": [[15.4395, 47.0707], true],
    "Innsbruck": [[11.3933, 47.2654], true],
    "Freilassing (Germany, by Salzburg)": [[12.9770, 47.8400], false],
    "München": [[11.5755, 48.1374], false],
    "Lindau (Germany)": [[9.6840, 47.5460], false],
    "Kiefersfelden (Germany)": [[12.1900, 47.6150], false],
    "St. Margrethen (Switzerland)": [[9.6400, 47.4520], false],
    "Zürich": [[8.5417, 47.3769], false],
    "Bratislava": [[17.1077, 48.1486], false],
  };
  for (const [name, [p, want]] of Object.entries(P)) {
    const got = await page.evaluate((x) => window.__tv.deepInAustria(x), p);
    check(`announcements ${want ? "may" : "never"} speak: ${name}`, got === want, String(got));
  }
  // the kilometre by the border: from the outline's corner nearest to Salzburg, 500 m into Austria (towards
  // Mirabellplatz), each checked as inside Austria against the full outline here
  const ring = (await page.evaluate(() => fetch("/data/at/outline.json").then((r) => r.json()))).features[0].geometry.coordinates[0];
  const inRing = ([x, y]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const M = [13.0432, 47.8057], kx = 111320 * Math.cos((47.8 * Math.PI) / 180), ky = 110540;
  const corner = ring.reduce((b, q) => (Math.hypot((q[0] - M[0]) * kx, (q[1] - M[1]) * ky) < Math.hypot((b[0] - M[0]) * kx, (b[1] - M[1]) * ky) ? q : b));
  const L = Math.hypot((M[0] - corner[0]) * kx, (M[1] - corner[1]) * ky);
  for (const [m, want] of [[500, false]]) {
    const p = along(corner, M, m / L), inside = inRing(p);
    const got = await page.evaluate((x) => window.__tv.deepInAustria(x), p);
    check(`${m} m inside Austria by Salzburg's border: ${want ? "may" : "never"} speak`, inside && got === want, JSON.stringify({ inside, got, p }));
  }
  await ctx.close();
}

/* ---------- 5. a drive past a camera: announced in Wien, silent in München and Zürich ---------- */
for (const [name, path, START, GOAL, want, camAt = 0.6, end = 0.62] of [
  ["Wien", "/wien", [16.3725, 48.2010], [16.3390, 48.1955], true],
  ["München", "/oesterreich", [11.5755, 48.1374], [11.5400, 48.1430], false],
  ["Zürich", "/oesterreich", [8.5417, 47.3769], [8.5100, 47.3900], false],
  // (across the border: from Salzburg's Mirabellplatz past Freilassing, the camera in Germany at 85 % of the way)
  ["Salzburg to Freilassing", "/oesterreich", [13.0432, 47.8057], [12.9400, 47.8600], false, 0.85, 0.88],
]) {
  if (!part("5") || (ONLY.includes("5:") && !ONLY.split(",").includes(`5:${name}`))) continue;
  const cam = along(START, GOAL, camAt);
  const { ctx, page, errors } = await open({ path, at: START, cam, settings: { "tv-nav-ok": "1", "tv-blitzer": "on", "tv-blitzer-ok": "1" },
    hash: `#ziel=${GOAL[0]},${GOAL[1]}&zn=Ziel&navi&mit=auto` });
  await takeGo(page);
  await page.waitForFunction(() => window.__tv.nav.on && !!window.__tv.nav.route && window.__tv.nav.done != null, null, { timeout: 30000 }).catch(() => {});
  const car = await page.evaluate(() => window.__tv.nav.profile);
  // (the position moves towards the camera, as a phone's does, a fix a second)
  // (and two fixes just before the camera, under 400 m from it, on a long route too)
  const ks = [...Array.from({ length: Math.floor(end / 0.05) }, (_, i) => (i + 1) * 0.05), camAt - 0.02, camAt - 0.01].sort((a, b) => a - b);
  for (const k of ks) {
    const p = along(START, GOAL, k);
    await ctx.setGeolocation({ longitude: p[0], latitude: p[1], accuracy: 5 });
    await page.waitForTimeout(1100);
  }
  await page.waitForTimeout(1500);
  const notes = await page.evaluate(() => window.__notes);
  const warned = notes.some((n) => /Radarbox|Speed camera/.test(n));
  check(`${name}: ${want ? "the camera is announced" : "no announcement"} (profile ${car})`, car === "car" && warned === want, JSON.stringify(notes));
  const layer = await page.evaluate(() => { const m = window.__tv.map; return m.getLayer("blitzer") ? m.getLayoutProperty("blitzer", "visibility") || "visible" : "none (no layer)"; });
  if (!want) check(`${name}: no camera symbols while driving`, layer !== "visible", layer);
  check(`no page errors (${name})`, !errors.length, JSON.stringify(errors));
  await ctx.close();
}

await b.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
