// Do all sheets behave the same? Every sheet-like surface (docs/sheets.md) is driven as a person would, on a phone
// (390 x 844, real touch input through the browser's own gesture pipeline) and on a computer (1280 x 800, a mouse):
// open, drag to each stop, fling down to close, scroll the content and then drag, the keyboard coming and going (as
// the iOS app reports it: --kb), new content loading in place, Esc, the back step, a tap outside. Positions are
// checked after every step; pictures of each step go to the folder given (a heavy folder: not /tmp).
//   node scripts/test_sheets.mjs <playwright-core index.mjs> <base url> [pictures folder] [only: card,report,...]
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS). Needs the local server (README), AIR=off.
import fs from "node:fs";
import { launch } from "./browser.mjs";

const [pwPath, base, out = "", only = ""] = process.argv.slice(2);
if (!pwPath || !base) { console.error("usage: node scripts/test_sheets.mjs <playwright-core index.mjs> <base url> [pictures folder] [only]"); process.exit(2); }
const pw = await import(pwPath), chromium = pw.chromium || pw.default?.chromium;
const port = Number(new URL(base).port);
const browser = await launch(chromium, [port, port + 1]);
const want = only ? only.split(",") : null;
if (out) fs.mkdirSync(out, { recursive: true });
const W = 390, H = 844;
let failed = 0, passed = 0, shots = 0;
const ok = (cond, what, detail = "") => { if (cond) passed++; else failed++; console.log(`${cond ? "ok  " : "FAIL"} ${what}${detail && !cond ? "  [" + detail + "]" : ""}`); return cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, d = 3) => Math.abs(a - b) <= d;

async function open(ctx, path) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { failed++; console.log("FAIL page error", String(e).slice(0, 300)); });
  await page.addInitScript(() => { window.__vehPlanOnly = true; });
  await page.goto(base + path, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.map === "ready" && window.__tv?.map, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  return page;
}
const shot = async (page, name) => { if (out) { await page.screenshot({ path: `${out}/${String(++shots).padStart(3, "0")}-${name}.jpg`, type: "jpeg", quality: 70 }).catch(() => {}); } };
// a short run of pictures while something moves
const burst = async (page, name, n = 6) => { for (let i = 0; i < n; i++) { await shot(page, `${name}-f${i}`); await sleep(40); } };
const at = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  const body = el.querySelector(".sheet-body") || el;
  return { hidden: el.hidden, shown: !el.hidden && cs.display !== "none" && cs.visibility !== "hidden" && r.height > 0, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), h: Math.round(r.height),
    cls: el.className, scroll: Math.round(body.scrollTop), scrolls: body.scrollHeight > body.clientHeight + 4 };
}, sel);
// where it comes to rest (the same place three looks in a row)
async function rest(page, sel, max = 2500) {
  let last = "", same = 0, s = null;
  for (const t0 = Date.now(); Date.now() - t0 < max;) {
    s = await at(page, sel);
    const k = JSON.stringify([s?.hidden, s?.top, s?.bottom, s?.shown]);
    same = k === last ? same + 1 : 0; last = k;
    if (same >= 3) break;
    await sleep(70);
  }
  return s;
}
// a finger: down at (x, y0), to y1 in ms, a hold before lifting (0: a flick), up
async function finger(cdp, x, y0, y1, { ms = 320, hold = 180, steps = 14 } = {}) {
  const p = (y) => [{ x, y: Math.round(y), id: 1, radiusX: 5, radiusY: 5, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: p(y0) });
  for (let i = 1; i <= steps; i++) { await sleep(ms / steps); await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: p(y0 + ((y1 - y0) * i) / steps) }); }
  if (hold) { await sleep(hold); await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: p(y1) }); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
const tap = async (cdp, x, y) => {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1, radiusX: 5, radiusY: 5, force: 1 }] });
  await sleep(60);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
// the keyboard as the iOS app reports it (apps/ios bridge.js): its height in --kb and data-kb-h, body.kb-up, then
// the page's own measure (app.js) takes it from there
const keyboard = (page, px) => page.evaluate((px) => {
  const root = document.documentElement;
  root.dataset.kbNative = "1"; root.dataset.kbH = String(px); root.style.setProperty("--kb", px + "px"); document.body.classList.toggle("kb-up", px > 80);
  window.dispatchEvent(new Event("tinymaps-kb"));
}, px);
// the sheet's top while something happens: every frame for ms (never hidden, never lower than before and after)
const watch = (page, sel, ms, act) => page.evaluate(async ({ sel, ms, act }) => {
  const el = document.querySelector(sel), tops = [], t0 = performance.now();
  let gone = false;
  const look = () => { const r = el.getBoundingClientRect(); tops.push(Math.round(r.top)); if (el.hidden || !r.height) gone = true; };
  look();
  document.querySelector(act)?.click();
  // (looked at after each frame is drawn: inside the frame the page has its new height before the sheet's own motion
  // takes it up, which nobody sees)
  await new Promise((done) => { const f = () => setTimeout(() => { look(); if (performance.now() - t0 < ms) requestAnimationFrame(f); else done(); }, 0); requestAnimationFrame(f); });
  // (turns: how often the top changed direction by more than 2 px, a sheet going down and up again turns)
  let turns = 0, dir = 0, from = tops[0];
  for (const y of tops) { if (Math.abs(y - from) <= 2) continue; const d = Math.sign(y - from); if (dir && d !== dir) turns++; dir = d; from = y; }
  return { first: tops[0], last: tops.at(-1), min: Math.min(...tops), max: Math.max(...tops), turns, gone, n: tops.length };
}, { sel, ms, act });
const inPlace = (w, what) => ok(!w.gone && w.turns === 0 && w.max <= Math.max(w.first, w.last) + 3 && w.min >= Math.min(w.first, w.last) - 3, what, JSON.stringify(w));

// a place on the map to tap: one that opens a place's card (not a station's), away from the edges and the buttons
async function tapPlace(page, cdp, mouse = false) {
  const pts = await page.evaluate(() => {
    const m = window.__tv.map, ids = m.getStyle().layers.map((l) => l.id).filter((id) => /^pois-\d/.test(id));
    const w = innerWidth, h = innerHeight, seen = new Set(), out = [];
    for (const f of m.queryRenderedFeatures({ layers: ids })) {
      const p = m.project(f.geometry.coordinates), k = Math.round(p.x / 30) + ":" + Math.round(p.y / 30);
      if (!f.properties.name || seen.has(k) || p.x < 60 || p.x > w - 70 || p.y < 150 || p.y > Math.min(h * 0.42, 380)) continue;
      seen.add(k); out.push([Math.round(p.x), Math.round(p.y), f.properties.name]);
    }
    return out;
  });
  for (const [x, y, name] of pts.slice(0, 12)) {
    if (mouse) await page.mouse.click(x, y); else await tap(cdp, x, y);
    const good = await page.waitForFunction(() => !document.getElementById("card").hidden && !document.getElementById("cardReport").hidden, null, { timeout: 1800 }).then(() => true, () => false);
    if (good) return { x, y, name };
    await page.evaluate(() => { if (!document.getElementById("card").hidden) document.getElementById("cardClose").click(); if (!document.getElementById("trip").hidden) document.getElementById("tripClose").click(); });
    await sleep(700);
  }
  return null;
}
// the browser's back step; false when it left the page (no step was made for the sheet)
const goBack = async (page) => {
  const before = await page.evaluate(() => location.pathname);
  await page.evaluate(() => history.back()).catch(() => {});
  await sleep(700);
  return page.evaluate((before) => location.pathname === before && document.documentElement.dataset.map === "ready", before).catch(() => false);
};
const run = async (name, fn) => {
  if (want && !want.includes(name)) return;
  console.log(`--- ${name}`);
  try { await fn(); } catch (e) { failed++; console.log(`FAIL ${name}: ${String(e?.stack || e).slice(0, 500)}`); }
};
const phone = () => browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: "de-AT" });
const desk = () => browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: "de-AT" });
const VIEW = "#map=16.2/48.2000/16.3660";   // (Naschmarkt: many places)

// every sheet the page knows (after the sheet system: window.__sheets)
const known = (page) => page.evaluate(() => (window.__sheets?.all || []).map((s) => ({ id: s.el.id || s.el.className, kind: s.kind, states: s.states, open: !s.el.hidden })));

/* ---------- phone: the place's card over its three stops ---------- */
await run("card", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test" + VIEW), cdp = await ctx.newCDPSession(page);
  const place = await tapPlace(page, cdp);
  if (!ok(!!place, "a tap on a place opens its card")) { await ctx.close(); return; }
  let s = await rest(page, "#card");
  await shot(page, "card-half");
  ok(s.shown && near(s.bottom, H) && !/expanded|peek/.test(s.cls), "card opens at half, on the bottom edge", JSON.stringify(s));
  const half = s.top;
  // up to full by the grip
  await finger(cdp, W / 2, s.top + 8, s.top - 320);
  s = await rest(page, "#card");
  await shot(page, "card-full");
  // (a card with little in it is as tall at full as at half: it stays where it is)
  ok(near(s.bottom, H) && s.top >= 68 && (/expanded/.test(s.cls) || (!s.scrolls && near(s.top, half))), "dragged up: full, under the top bar (a short card stays)", JSON.stringify(s));
  // back down to half by the head (a slow drag, to the nearest stop)
  await finger(cdp, W / 2, s.top + 30, s.top + 30 + (half - s.top) - 10);
  s = await rest(page, "#card");
  ok(!/expanded|peek/.test(s.cls) && near(s.top, half, 4), "dragged down: half again", JSON.stringify(s));
  // down to its title
  await finger(cdp, W / 2, s.top + 30, H - 60);
  s = await rest(page, "#card");
  await shot(page, "card-peek");
  ok(/peek/.test(s.cls) && near(s.bottom, H) && s.h < 160, "dragged down: folded to its title", JSON.stringify(s));
  // a tap on the title unfolds it
  await tap(cdp, 120, s.top + 40);
  s = await rest(page, "#card");
  ok(!/peek/.test(s.cls) && near(s.top, half, 4), "a tap on the title: half again", JSON.stringify(s));
  // a flick down goes one stop, a second closes
  await finger(cdp, W / 2, s.top + 30, s.top + 130, { ms: 30, hold: 0, steps: 3 });
  s = await rest(page, "#card");
  ok(/peek/.test(s.cls), "a flick down from half: the title", JSON.stringify(s));
  await finger(cdp, W / 2, s.top + 30, s.top + 110, { ms: 30, hold: 0, steps: 3 });
  await burst(page, "card-fling-close");
  s = await rest(page, "#card");
  ok(s.hidden, "a flick down from the title: closed", JSON.stringify(s));
  // rubber band: pulled far past full, it never leaves the bottom edge by more than 28 px
  await tap(cdp, place.x, place.y);
  s = await rest(page, "#card");
  await finger(cdp, W / 2, s.top + 8, s.top - 320);
  s = await rest(page, "#card");
  const p = [{ x: W / 2, y: s.top + 10, id: 1, radiusX: 5, radiusY: 5, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: p });
  for (let i = 1; i <= 8; i++) { p[0].y -= 8; await sleep(20); await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: p }); }
  await sleep(120);
  const pulled = await at(page, "#card");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const back = await rest(page, "#card");
  ok(pulled.bottom >= H - 29 && pulled.bottom <= H && near(back.bottom, H) && near(back.top, s.top), "pulled past full: gives at most 28 px and springs back", JSON.stringify([pulled, back]));
  // Esc and the back step
  await page.keyboard.press("Escape");
  ok((await rest(page, "#card")).hidden, "Esc closes the card");
  await tap(cdp, place.x, place.y);
  await rest(page, "#card");
  ok((await goBack(page)) && (await rest(page, "#card")).hidden, "the back step closes the card and stays on the page");
  // the map moves while the card is open (its place lives in the address): closed by its X, the address and the map stay
  await tap(cdp, place.x, place.y);
  await rest(page, "#card");
  await page.evaluate(() => { const m = window.__tv.map, c = m.getCenter(); m.jumpTo({ center: [c.lng + 0.004, c.lat + 0.002] }); });
  await sleep(900);
  const before = await page.evaluate(() => ({ hash: location.hash, c: window.__tv.map.getCenter().toArray().map((v) => +v.toFixed(5)) }));
  await page.evaluate(() => document.getElementById("cardClose").click());
  await sleep(1200);
  const after = await page.evaluate(() => ({ hash: location.hash, c: window.__tv.map.getCenter().toArray().map((v) => +v.toFixed(5)), ready: document.documentElement.dataset.map }));
  ok(after.ready === "ready" && after.hash === before.hash && after.c.join() === before.c.join() && (await at(page, "#card")).hidden, "closed by its X after the map moved: the address and the map stay as they are", JSON.stringify([before, after]));
  // Route hierher: the planner takes the card's place; the back step closes the planner, the page stays
  const again = await tapPlace(page, cdp);
  if (again) {
    await page.evaluate(() => document.getElementById("cardRoute").click());
    await sleep(900);
    const tr = await rest(page, "#trip");
    ok(tr.shown && near(tr.bottom, H) && (await at(page, "#card")).hidden, "Route hierher: the planner in the card's place", JSON.stringify(tr));
    await shot(page, "card-route-planner");
    ok((await goBack(page)) && (await rest(page, "#trip")).hidden, "the back step closes the planner and stays on the page");
  }
  // a narrow phone (360 wide): the card from edge to edge on the bottom edge
  await page.setViewportSize({ width: 360, height: 740 });
  await sleep(600);
  const narrow = await tapPlace(page, cdp);
  if (narrow) { s = await rest(page, "#card"); await shot(page, "card-360"); ok(s.left === 0 && near(s.bottom, 740) && (await page.evaluate(() => document.getElementById("card").getBoundingClientRect().width)) === 360, "360 wide: the card from edge to edge, on the bottom edge", JSON.stringify(s)); }
  await ctx.close();
});

/* ---------- phone: "Stimmt etwas nicht?" over the card ---------- */
await run("report", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test" + VIEW), cdp = await ctx.newCDPSession(page);
  const place = await tapPlace(page, cdp);
  if (!ok(!!place, "a place's card is open")) { await ctx.close(); return; }
  const card0 = await rest(page, "#card");
  const openIt = async () => { await page.evaluate(() => { if (document.getElementById("report")?.hidden !== false) document.getElementById("cardReport").click(); }); await page.waitForSelector("#report:not([hidden])", { timeout: 8000 }); return rest(page, "#report"); };
  let s = await openIt();
  await shot(page, "report-open");
  ok(s.shown && near(s.bottom, H), "the report opens from below, on the bottom edge", JSON.stringify(s));
  // THE complaint: it can be swiped down
  await finger(cdp, W / 2, s.top + 30, s.top + 30 + Math.round(s.h * 0.7));
  await burst(page, "report-swipe");
  s = await rest(page, "#report");
  ok(s.hidden || !s.shown, "swiped down: the report closes", JSON.stringify(s));
  let c = await at(page, "#card");
  ok(c.shown && near(c.top, card0.top, 4), "the card under it is where it was", JSON.stringify(c));
  // a flick
  s = await openIt();
  await finger(cdp, W / 2, s.top + 30, s.top + 140, { ms: 30, hold: 0, steps: 3 });
  ok(!(await rest(page, "#report")).shown, "a flick down closes the report");
  // a short drag springs back
  s = await openIt();
  await finger(cdp, W / 2, s.top + 30, s.top + 70);
  const b = await rest(page, "#report");
  ok(b.shown && near(b.top, s.top), "a short drag down springs back", JSON.stringify(b));
  // Esc closes the report only
  await page.keyboard.press("Escape");
  ok(!(await rest(page, "#report")).shown && (await at(page, "#card")).shown, "Esc closes the report, not the card");
  // the back step too
  await openIt();
  if (!ok((await goBack(page)) && !(await rest(page, "#report")).shown && (await at(page, "#card")).shown, "the back step closes the report, not the card")) { await ctx.close(); return; }
  // a tap outside (on the dimmed map): closes it, and sets no destination on the map
  await openIt();
  await tap(cdp, W / 2, 110);
  await sleep(400);
  ok(!(await rest(page, "#report")).shown && (await at(page, "#card")).shown, "a tap outside closes the report, not the card");
  ok(await page.evaluate(() => !window.__tv.waypoint && document.getElementById("trip").hidden), "and the tap sets no destination");
  // the keyboard: the sheet stands on it, the field stays in view
  s = await openIt();
  await page.evaluate(() => document.getElementById("reportText").focus());
  await keyboard(page, 300);
  await sleep(700);
  const k = await rest(page, "#report");
  const field = await page.evaluate(() => { const r = document.getElementById("reportText").getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
  await shot(page, "report-keyboard");
  ok(near(k.bottom, H - 300) && k.top >= 0, "keyboard up: the report stands on it", JSON.stringify(k));
  ok(field.top >= k.top && field.bottom <= H - 300, "and its text field is in view", JSON.stringify(field));
  await keyboard(page, 0);
  ok(near((await rest(page, "#report")).bottom, H), "keyboard down: on the bottom edge again");
  // the largest text size (the sheet is zoomed): still on the bottom edge, inside the screen, and it swipes away
  await page.evaluate(() => { if (document.getElementById("report")?.hidden === false) document.getElementById("cardReport").click(); });
  await sleep(700);
  await page.evaluate(() => { document.body.dataset.text = "xl"; });
  s = await openIt();
  await shot(page, "report-text-xl");
  ok(s.shown && near(s.bottom, H) && s.top >= 0, "largest text: the report on the bottom edge, inside the screen", JSON.stringify(s));
  await finger(cdp, W / 2, s.top + 30, s.top + 30 + Math.round(s.h * 0.7));
  ok(!(await rest(page, "#report")).shown, "largest text: swiped down, it closes");
  await page.evaluate(() => { document.body.dataset.text = ""; });
  s = await openIt();
  // its parts
  ok(await page.evaluate(() => { const r = document.getElementById("report"); return r.getAttribute("role") === "dialog" && r.getAttribute("aria-modal") === "true" && r.contains(document.activeElement); }), "a dialog, modal on a phone, with the focus in it");
  await ctx.close();
});

/* ---------- phone: the route planner, new data in place ---------- */
await run("trip", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test&planner#map=14/48.2000/16.3660&start=16.3725,48.2085&ziel=16.3400,48.1960&mit=oeffi"), cdp = await ctx.newCDPSession(page);
  await page.waitForSelector("#tripOptions .opt", { timeout: 30000 });
  await sleep(800);
  let s = await rest(page, "#trip");
  await shot(page, "trip-oeffi");
  ok(s.shown && near(s.bottom, H), "the planner is a sheet on the bottom edge", JSON.stringify(s));
  // every way the route is asked again: the sheet neither goes away nor down and up again
  for (const [what, sel] of [["Ab", '#tripWhen [data-when="dep"]'], ["An", '#tripWhen [data-when="arr"]'], ["Jetzt", '#tripWhen [data-when="now"]'],
    ["Barrierefrei", "#access"], ["Barrierefrei aus", "#access"], ["Auto", '#tripModes [data-mode="auto"]'], ["Zu Fuß", '#tripModes [data-mode="fuss"]'], ["Öffis", '#tripModes [data-mode="oeffi"]']]) {
    if (!(await page.evaluate((sel) => { const b = document.querySelector(sel); return b && !b.hidden && b.offsetParent; }, sel))) { console.log(`skip ${what} (not shown)`); continue; }
    const w = await watch(page, "#trip", 2600, sel);
    inPlace(w, `${what}: the planner stays, one move at most`);
    await shot(page, `trip-${what.replace(/\W/g, "")}`);
  }
  await page.waitForSelector("#tripOptions .opt", { timeout: 30000 }).catch(() => {});
  // loading in place: the height kept, the content dimmed, then free again
  const lock = await page.evaluate(async () => {
    const el = document.getElementById("trip"), s = el._sheet;
    if (!s?.loading) return null;
    const h0 = el.offsetHeight;
    s.loading(true);
    document.getElementById("tripOptions").hidden = true;
    await new Promise((r) => setTimeout(r, 320));
    const mid = { h: el.offsetHeight, dim: el.classList.contains("is-loading"), busy: el.getAttribute("aria-busy") };
    document.getElementById("tripOptions").hidden = false;
    s.loading(false);
    await new Promise((r) => setTimeout(r, 600));
    return { h0, mid, h1: el.offsetHeight, dim: el.classList.contains("is-loading") };
  });
  if (lock) ok(lock.mid.h === lock.h0 && lock.mid.dim && lock.mid.busy === "true" && !lock.dim && near(lock.h1, lock.h0), "loading: the height is kept and the content dimmed, then as before", JSON.stringify(lock));
  else ok(false, "loading in place is part of the sheet");
  // stops: half, full; a flick down closes from half
  s = await rest(page, "#trip");
  const half = s.top;
  await finger(cdp, W / 2, s.top + 6, 90);
  s = await rest(page, "#trip");
  await shot(page, "trip-full");
  ok(/expanded/.test(s.cls) && near(s.bottom, H) && s.top <= half, "dragged up: the planner at full", JSON.stringify(s));
  await finger(cdp, W / 2, s.top + 6, s.top + 126, { ms: 30, hold: 0, steps: 3 });
  s = await rest(page, "#trip");
  ok(s.shown && !/expanded/.test(s.cls), "a flick down from full: half", JSON.stringify(s));
  // the keyboard
  await page.evaluate(() => document.getElementById("goalInput").focus());
  await keyboard(page, 300);
  await sleep(600);
  const k = await rest(page, "#trip");
  await shot(page, "trip-keyboard");
  ok(near(k.bottom, H - 300) && k.top >= 0, "keyboard up: the planner stands on it", JSON.stringify(k));
  await page.evaluate(() => document.activeElement.blur());
  await keyboard(page, 0);
  s = await rest(page, "#trip");
  ok(near(s.bottom, H), "keyboard down: on the bottom edge again", JSON.stringify(s));
  await finger(cdp, W / 2, s.top + 6, s.top + 126, { ms: 30, hold: 0, steps: 3 });
  ok((await rest(page, "#trip")).hidden, "a flick down from half: closed");
  await ctx.close();
});

/* ---------- phone: the planner on the keyboard, in every state (half, pulled up, typing with its suggestions, the
   voice search's panel and heard list, a larger text size): its top on the screen, its bottom on the keyboard, the
   field with the focus and the first rows under it between the two, also while the keyboard comes ---------- */
await run("trip-keyboard", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test&planner#map=14/48.2000/16.3660&start=16.3725,48.2085&ziel=16.3400,48.1960&mit=oeffi");
  await page.waitForSelector("#tripOptions .opt", { timeout: 30000 });
  await sleep(800);
  const KB = 336;
  // where things are: the planner, the field with the focus, the first rows of its list, the voice panel
  const look = () => page.evaluate(() => {
    const r = (el) => { if (!el || el.hidden || !el.offsetParent) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
    const trip = document.getElementById("trip"), f = document.activeElement?.matches?.("input") ? document.activeElement : null;
    const rows = [...document.querySelectorAll("#suggest > li")].slice(0, 3).map(r).filter(Boolean);
    return { trip: r(trip), field: r(f), rows, panel: r(document.querySelector(".ends .vs-panel")), cls: trip.className, kb: parseFloat(document.documentElement.style.getPropertyValue("--kb")) || 0 };
  });
  const fits = (k, what, { rows = 0, panel = false } = {}) => {
    const t = k.trip, lim = H - k.kb;
    const inside = (b) => b && b.top >= t.top - 1 && b.bottom <= Math.min(t.bottom, lim) + 1;
    ok(t && t.top >= 0 && t.bottom <= lim + 1 && t.bottom >= lim - 3 && (!k.field || inside(k.field)) && k.rows.length >= rows && k.rows.slice(0, rows).every(inside) && (!panel || inside(k.panel)),
      what, JSON.stringify(k));
  };
  // the keyboard coming: in every frame the planner's bottom stays on or above the keyboard's top, its top on screen
  const arrive = (px) => page.evaluate(async (px) => {
    const el = document.getElementById("trip"), out = [], root = document.documentElement;
    root.dataset.kbNative = "1"; root.dataset.kbH = String(px); root.style.setProperty("--kb", px + "px"); document.body.classList.toggle("kb-up", px > 80);
    window.dispatchEvent(new Event("tinymaps-kb"));
    const t0 = performance.now();
    await new Promise((done) => { const f = () => { const b = el.getBoundingClientRect(); out.push([Math.round(b.top), Math.round(b.bottom)]); if (performance.now() - t0 < 900) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
    return { worstBottom: Math.max(...out.map((x) => x[1])), worstTop: Math.min(...out.map((x) => x[0])), n: out.length };
  }, px);
  for (const st of ["half", "full"]) {
    await page.evaluate((st) => { document.activeElement?.blur?.(); document.getElementById("trip")._sheet.go(st); }, st);
    await keyboard(page, 0);
    await rest(page, "#trip");
    await page.evaluate(() => document.getElementById("goalInput").focus());
    const a = await arrive(KB);
    ok(a.worstBottom <= H - KB + 1 && a.worstTop >= 0, `${st}: while the keyboard comes the planner never reaches under it or above the screen`, JSON.stringify(a));
    await rest(page, "#trip");
    await shot(page, `trip-kb-${st}`);
    fits(await look(), `${st}: the planner stands on the keyboard, the goal field inside`);
    // typing: the suggestions under the field, above the keyboard
    await page.fill("#goalInput", "Kärntner");
    await page.waitForFunction(() => !document.getElementById("suggest").hidden && document.querySelectorAll("#suggest button[role=option]").length >= 2, null, { timeout: 15000 }).catch(() => {});
    await sleep(400); await rest(page, "#trip");
    await shot(page, `trip-kb-${st}-typing`);
    fits(await look(), `${st}: typing, the field and the first two suggestions above the keyboard`, { rows: 2 });
    // the voice search's panel (listening) under the fields, then its heard list, as the planner's microphone draws them
    await page.waitForSelector(".ends .vs-panel", { state: "attached", timeout: 15000 });
    await page.evaluate(() => {
      const p = document.querySelector(".ends .vs-panel"); p.hidden = false; p.className = "vs-panel"; p.querySelector(".vs-meter").hidden = false;
      const [a, b] = [p.querySelector(".vs-title"), p.querySelector(".vs-note")];
      a.hidden = b.hidden = false; a.textContent = "Sag einen Ort, eine Adresse oder einen Flug"; b.textContent = "Hört auf, sobald du still bist. Alles bleibt auf diesem Handy.";
      document.getElementById("suggest").hidden = true;
    });
    await sleep(300); await rest(page, "#trip");
    await shot(page, `trip-kb-${st}-listening`);
    fits(await look(), `${st}: the voice panel under the fields, above the keyboard`, { panel: true });
    await page.evaluate(() => {
      document.querySelector(".ends .vs-panel").hidden = true;
      const ul = document.getElementById("suggest"); ul.hidden = false; ul.prepend(Object.assign(document.createElement("li"), { className: "vs-heard", textContent: "Gehört: „Kärntner Straße“. Tippe auf den richtigen Ort." }));
    });
    await sleep(300); await rest(page, "#trip");
    await shot(page, `trip-kb-${st}-heard`);
    fits(await look(), `${st}: the heard list, its note and first row above the keyboard`, { rows: 2 });
    await page.evaluate(() => { document.querySelector("#suggest .vs-heard")?.remove(); document.getElementById("suggest").hidden = true; document.getElementById("goalInput").value = ""; });
  }
  // a larger text size (the settings' L and XL zoom the planner)
  for (const size of ["l", "xl"]) {
    await page.evaluate((size) => { document.body.dataset.text = size; document.getElementById("trip")._sheet.go("half"); document.getElementById("goalInput").focus(); }, size);
    await keyboard(page, KB);
    await sleep(500); await rest(page, "#trip");
    await shot(page, `trip-kb-text-${size}`);
    fits(await look(), `text size ${size.toUpperCase()}: on the keyboard, the field inside`);
  }
  await page.evaluate(() => { delete document.body.dataset.text; document.activeElement?.blur(); });
  await keyboard(page, 0);
  const s = await rest(page, "#trip");
  ok(near(s.bottom, H), "keyboard gone: on the bottom edge again", JSON.stringify(s));
  // an app from before data-kb-h (it sets --kb alone): the page's own measure leaves its value as it is
  const old = await page.evaluate(async () => {
    const root = document.documentElement;
    delete root.dataset.kbH; root.dataset.kbNative = "1"; root.style.setProperty("--kb", "300px"); document.body.classList.add("kb-up");
    visualViewport.dispatchEvent(new Event("resize"));
    await new Promise((r) => setTimeout(r, 100));
    const kb = root.style.getPropertyValue("--kb");
    root.style.setProperty("--kb", "0px"); document.body.classList.remove("kb-up");
    return kb;
  });
  ok(old === "300px", "an older app's keyboard height stands", old);
  await ctx.close();
});

/* ---------- phone: the planner on the keyboard in a browser (Safari, the home-screen app, Android Chrome): no app, the
   visual viewport's shortfall is the keyboard, and a page panned to show the field (offsetTop) leaves less room ---------- */
await run("trip-keyboard-browser", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test&planner#map=14/48.2000/16.3660&start=16.3725,48.2085&ziel=16.3400,48.1960&mit=oeffi");
  await page.waitForSelector("#tripOptions .opt", { timeout: 30000 });
  await sleep(800);
  // the visual viewport as a browser reports it with a keyboard of kb px up and the page panned by top px
  const vv = (kb, top) => page.evaluate(([kb, top]) => {
    Object.defineProperty(visualViewport, "height", { configurable: true, get: () => innerHeight - kb });
    Object.defineProperty(visualViewport, "offsetTop", { configurable: true, get: () => top });
    visualViewport.dispatchEvent(new Event("resize"));
  }, [kb, top]);
  const state = () => page.evaluate(() => ({ kb: document.documentElement.style.getPropertyValue("--kb"), top: document.documentElement.style.getPropertyValue("--kb-top"), up: document.body.classList.contains("kb-up") }));
  for (const st of ["half", "full"]) {
    await page.evaluate((st) => { document.getElementById("trip")._sheet.go(st); document.getElementById("goalInput").focus(); }, st);
    await vv(336, 0);
    await sleep(400);
    let k = await state(), t = await rest(page, "#trip");
    await shot(page, `trip-vv-${st}`);
    ok(k.kb === "336px" && k.top === "0px" && k.up && near(t.bottom, H - 336) && t.top >= 0, `${st}, browser keyboard: --kb from the visual viewport, the planner on it`, JSON.stringify([k, t]));
    // (Safari panned the page 40 px to show the field: the keyboard covers 296 px of the page, 40 px less room above)
    await vv(336, 40);
    await sleep(400);
    k = await state(); t = await rest(page, "#trip");
    ok(k.kb === "296px" && k.top === "40px" && near(t.bottom, H - 296) && t.top >= 40, `${st}, page panned by 40 px: the planner's top inside what is seen`, JSON.stringify([k, t]));
    await vv(0, 0);
    await page.evaluate(() => document.activeElement?.blur());
    await sleep(400);
    k = await state(); t = await rest(page, "#trip");
    ok(k.kb === "0px" && !k.up && near(t.bottom, H), `${st}, keyboard gone: on the bottom edge`, JSON.stringify([k, t]));
  }
  await ctx.close();
});

/* ---------- phone: the planner as Wien runs it, the answer from the network a second late ---------- */
await run("trip-live", async () => {
  const ctx = await phone(), page = await ctx.newPage();
  page.on("pageerror", (e) => { failed++; console.log("FAIL page error", String(e).slice(0, 300)); });
  // (the Öffi answer: made here, sent late; what it says is set per step)
  const hm = (plus) => new Date(Date.now() + plus * 60000).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });
  const trip = (at, line, n = 2) => ({ duration: "0:2" + n, changes: n - 1, legs: [
    { walk: true, line: "", from: { name: "Start", time: hm(at) }, to: { name: "Stephansplatz", time: hm(at + 3) }, path: [[16.3725, 48.2085], [16.3731, 48.2082], [16.3722, 48.2079], [16.3716, 48.2075]] },
    ...Array.from({ length: n }, (_, i) => ({ walk: false, line: i ? "U4" : line, colour: i ? "#319F49" : "#E3000F", from: { name: i ? "Karlsplatz" : "Stephansplatz", time: hm(at + 4 + i * 6) },
      to: { name: i ? "Pilgramgasse" : "Karlsplatz", time: hm(at + 8 + i * 6) }, path: i ? [[16.3690, 48.2010], [16.3540, 48.1920]] : [[16.3716, 48.2075], [16.3690, 48.2010]] })) ] });
  let answer = () => ({ status: 200, body: { trips: [trip(6, "U1"), trip(11, "U1"), trip(16, "U1", 1)] } }), wait = 900, asked = 0;
  await page.route("**/api/trip?*", async (route) => { asked++; const a = answer(); await sleep(wait); await route.fulfill({ status: a.status, contentType: "application/json", body: JSON.stringify(a.body) }).catch(() => {}); });
  await page.goto(base + "/wien?test#map=14/48.2000/16.3660&start=16.3725,48.2085&ziel=16.3400,48.1960&mit=oeffi", { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.map === "ready" && window.__tv?.map, null, { timeout: 90000 });
  await page.waitForSelector("#tripOptions .opt", { timeout: 30000 });
  await sleep(1500);
  const s0 = await rest(page, "#trip");
  ok(s0.shown && near(s0.bottom, H), "the planner with three connections from the network", JSON.stringify(s0));
  // while the answer is on its way: the sheet where it was, the old list still there and dimmed; after: one move
  const mid = (sel) => page.evaluate(async (sel) => {
    const el = document.getElementById("trip"), top0 = Math.round(el.getBoundingClientRect().top);
    document.querySelector(sel).click();
    await new Promise((r) => setTimeout(r, 600));
    const o = document.getElementById("tripOptions");
    return { top0, top: Math.round(el.getBoundingClientRect().top), dim: el.classList.contains("is-loading"), busy: el.getAttribute("aria-busy"), list: o.querySelectorAll(".opt").length, shown: !o.hidden && o.offsetParent !== null,
      opacity: +getComputedStyle(o).opacity, spin: !!el.querySelector(".sheet-spin")?.offsetParent };
  }, sel);
  const calm = () => page.evaluate(() => { const el = document.getElementById("trip"); return { busy: el.getAttribute("aria-busy"), dim: el.classList.contains("is-loading"), h: el.style.height, tr: el.style.translate }; });
  for (const [what, sel] of [["Ab", '#tripWhen [data-when="dep"]'], ["Jetzt", '#tripWhen [data-when="now"]'], ["Barrierefrei", "#access"], ["Barrierefrei aus", "#access"]]) {
    if (!(await page.evaluate((sel) => { const b = document.querySelector(sel); return b && !b.hidden && b.offsetParent; }, sel))) { console.log(`skip ${what} (not shown)`); continue; }
    const n0 = asked, m = await mid(sel);
    // (an answer the page still has from a minute ago comes at once: then nothing dims, and nothing moves)
    if (asked > n0) ok(m.top === m.top0 && m.dim && m.busy === "true" && m.list === 3 && m.shown && m.opacity < 0.6 && m.spin, `${what}, waiting: the sheet where it was, the list still there, dimmed, the spinner on`, JSON.stringify(m));
    else ok(m.top === m.top0 && !m.dim && m.list === 3 && m.shown, `${what}, answer kept from before: at once, nothing dims or moves`, JSON.stringify(m));
    if (what === "Ab") await shot(page, "trip-live-waiting");
    await sleep(wait + 900);
    const c = await calm(), s = await rest(page, "#trip");
    ok(c.busy === null && !c.dim && !c.h && near(s.bottom, H), `${what}, answered: free again, on the bottom edge`, JSON.stringify([c, s]));
  }
  // the whole of it frame by frame: one move at most
  inPlace(await watch(page, "#trip", wait + 1500, '#tripWhen [data-when="arr"]'), "An: from the click to the answer the planner makes one move at most");
  inPlace(await watch(page, "#trip", wait + 1500, '#tripWhen [data-when="now"]'), "Jetzt: from the click to the answer the planner makes one move at most");
  // two taps one after the other: the last one's answer counts, nothing is left locked
  await page.evaluate(() => { document.querySelector('#tripWhen [data-when="dep"]').click(); setTimeout(() => document.querySelector('#tripWhen [data-when="now"]').click(), 100); });
  await sleep(wait * 2 + 1200);
  let c = await calm();
  ok(c.busy === null && !c.dim && !c.h && (await at(page, "#tripOptions")).shown, "two taps in a row: free again, the list shown", JSON.stringify(c));
  // no connection, then no answer at all: said in the summary line, the sheet free and on the bottom edge
  answer = () => ({ status: 200, body: { trips: [] } });
  inPlace(await watch(page, "#trip", wait + 1500, '#tripWhen [data-when="dep"]'), "no connection found: one move at most");
  c = await calm();
  let s = await rest(page, "#trip");
  await shot(page, "trip-live-none");
  ok(c.busy === null && !c.dim && !c.h && near(s.bottom, H) && (await page.evaluate(() => document.getElementById("tripDist").textContent.length > 3)), "no connection found: said in the summary, the sheet free", JSON.stringify([c, s]));
  answer = () => ({ status: 500, body: {} });
  await page.evaluate(() => document.querySelector('#tripWhen [data-when="now"]').click());
  await sleep(wait + 1200);
  c = await calm(); s = await rest(page, "#trip");
  ok(c.busy === null && !c.dim && !c.h && near(s.bottom, H), "the planner does not answer: the sheet free, on the bottom edge", JSON.stringify([c, s]));
  // and back to a list
  answer = () => ({ status: 200, body: { trips: [trip(6, "U1"), trip(11, "U1")] } });
  inPlace(await watch(page, "#trip", wait + 1500, '#tripWhen [data-when="dep"]'), "connections again: one move at most");
  ok((await page.evaluate(() => document.querySelectorAll("#tripOptions .opt").length)) >= 2 && (await at(page, "#tripOptions")).shown, "a list stands again");
  await ctx.close();
});

/* ---------- phone: a vehicle's card, its stop list scrolls, then the sheet moves ---------- */
await run("vehicle", async () => {
  // (a short phone, 390 x 620: the list of stops is longer than the card at full)
  const Hs = 620, ctx = await browser.newContext({ viewport: { width: W, height: Hs }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: "de-AT" });
  const page = await open(ctx, "/wien?test#map=16.6/48.2105/16.3640"), cdp = await ctx.newCDPSession(page);
  await page.waitForFunction(() => window.__vehStep && window.__vehicles, null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(() => { window.__vehClock = { day: 1, sec: 7.5 * 3600 + 120 }; window.__vehFreezeAt = Math.round(performance.now()) + 1000; });
  await sleep(2500);
  let opened = false;
  for (let n = 0; n < 6 && !opened; n++) {
    // (the n-th nearest vehicle on the street: the map goes there, the vehicle in the upper part of the screen)
    const key = await page.evaluate((n) => {
      const m = window.__tv.map, c = m.getCenter();
      // (a tram with a long way: its list of stops scrolls)
      const v = window.__vehicles().filter((x) => !x.under && /^(D|O|1|2|5|6|9|18|31|33|37|38|40|41|42|43|44|46|49|52|60|62|71)$/.test(x.line)).sort((a, b) => Math.hypot(a.x - c.lng, a.y - c.lat) - Math.hypot(b.x - c.lng, b.y - c.lat))[n];
      if (!v) return null;
      m.jumpTo({ center: [v.x, v.y - 0.0005], zoom: 17, pitch: 0, bearing: 0 });
      return v.key;
    }, n);
    if (key == null) break;
    await sleep(1200);
    const pt = await page.evaluate((key) => { const parts = window.__vehPartPx(key); return parts ? parts[Math.floor(parts.length / 2)].c : null; }, key);
    if (!pt || pt[0] < 40 || pt[0] > W - 60 || pt[1] < 130 || pt[1] > 330) { console.log("(vehicle", key, "not in reach at", JSON.stringify(pt), ")"); continue; }
    await tap(cdp, Math.round(pt[0]), Math.round(pt[1]));
    opened = await page.waitForFunction(() => !document.getElementById("card").hidden && document.getElementById("card").dataset.kind === "fahrzeug", null, { timeout: 2500 }).then(() => true, () => false);
    if (!opened) { console.log("(a tap on vehicle", key, "at", JSON.stringify(pt.map(Math.round)), "opened", await page.evaluate(() => document.getElementById("card").hidden ? "nothing" : document.getElementById("card").dataset.kind), ")"); await page.evaluate(() => { if (!document.getElementById("card").hidden) document.getElementById("cardClose").click(); if (!document.getElementById("trip").hidden) document.getElementById("tripClose").click(); }); await sleep(600); }
  }
  if (!ok(opened, "a tap on a vehicle opens its card")) { await ctx.close(); return; }
  let s = await rest(page, "#card");
  await shot(page, "vehicle-half");
  await finger(cdp, W / 2, s.top + 8, 80);
  s = await rest(page, "#card");
  await shot(page, "vehicle-full");
  ok(/expanded/.test(s.cls), "the vehicle's card at full", JSON.stringify(s));
  if (!s.scrolls) { console.log("skip: this vehicle's stop list is too short to scroll"); await ctx.close(); return; }
  const full = s.top;
  // a finger going up in the list scrolls the list, the sheet stays
  await finger(cdp, W / 2, 470, 280);
  await sleep(500);
  s = await at(page, "#card");
  ok(s.scroll > 20 && near(s.top, full), "at full a finger going up scrolls the list, the sheet stays", JSON.stringify(s));
  await shot(page, "vehicle-scrolled");
  // the foot stays on the bottom edge, nothing shows below it
  const foot = await page.evaluate(() => { const f = document.querySelector("#card .sheet-foot, #card .card-ride-row"); const r = f?.getBoundingClientRect(); return r ? { bottom: Math.round(r.bottom), top: Math.round(r.top) } : null; });
  ok(foot && foot.bottom <= Hs + 1 && foot.bottom >= Hs - 40, "the foot (Mitfahren) stays on the bottom edge while the list scrolls", JSON.stringify(foot));
  // going down with the list scrolled: the list first, the sheet stays
  await finger(cdp, W / 2, 300, 370);
  await sleep(400);
  s = await at(page, "#card");
  ok(near(s.top, full) && /expanded/.test(s.cls), "a finger going down scrolls the list back first, the sheet stays", JSON.stringify(s));
  await page.evaluate(() => { const c = document.getElementById("card"); (c.querySelector(".sheet-body") || c).scrollTop = 0; });
  await sleep(200);
  // at its top: the same move takes the sheet
  await finger(cdp, W / 2, 300, 520);
  s = await rest(page, "#card");
  ok(!/expanded/.test(s.cls) && s.top > full + 40, "with the list at its top the same move takes the sheet down", JSON.stringify(s));
  // new content while open (the stop list redraws every 2 s): the sheet stays put
  const w = await watch(page, "#card", 4500, "#nothing");
  inPlace(w, "the list redrawing every 2 s does not move the sheet");
  // riding along: the next stop's sign hangs under the top bar, the card at full ends under it
  if (await page.evaluate(() => { const b = document.getElementById("cardRide"); if (!b || b.hidden) return false; b.click(); return true; })) {
    await page.waitForFunction(() => document.body.classList.contains("riding") && document.querySelector(".ride-sign")?.offsetParent, null, { timeout: 8000 }).catch(() => {});
    await sleep(1500);
    await page.evaluate(() => document.getElementById("card")._sheet?.go("full"));
    s = await rest(page, "#card");
    const sign = await page.evaluate(() => { const r = document.querySelector(".ride-sign")?.getBoundingClientRect(); return r && r.height ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null; });
    await shot(page, "vehicle-riding-full");
    if (sign) ok(/expanded/.test(s.cls) && s.top >= sign.bottom, "riding along: the card at full ends under the next stop's sign", JSON.stringify([s, sign]));
    else console.log("skip: no next stop's sign on this ride");
  }
  await ctx.close();
});

/* ---------- phone: the settings ---------- */
await run("settings", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test" + VIEW), cdp = await ctx.newCDPSession(page);
  const openIt = async () => { await page.evaluate(() => { if (document.getElementById("settings").hidden) document.getElementById("settingsBtn").click(); }); return rest(page, "#settings"); };
  let s = await openIt();
  await shot(page, "settings-open");
  ok(s.shown && near(s.bottom, H), "the settings open from below, on the bottom edge", JSON.stringify(s));
  await finger(cdp, W / 2, s.top + 24, s.top + 24 + Math.round(s.h * 0.7));
  ok((await rest(page, "#settings")).hidden, "swiped down: the settings close");
  await openIt();
  await page.keyboard.press("Escape");
  ok((await rest(page, "#settings")).hidden, "Esc closes the settings");
  await openIt();
  if (!ok((await goBack(page)) && (await rest(page, "#settings")).hidden, "the back step closes the settings")) { await ctx.close(); return; }
  s = await openIt();
  // (a tap on the map above it; on the title bar's own row when the sheet reaches that high)
  await tap(cdp, 150, Math.max(24, s.top - 30)); ok((await rest(page, "#settings")).hidden, "a tap outside closes the settings", JSON.stringify(s));
  // a group unfolding (its own motion): the sheet stays on the bottom edge
  s = await openIt();
  await page.evaluate(() => document.querySelector("#settings details:not([open]) summary")?.click());
  await sleep(900);
  s = await rest(page, "#settings");
  await shot(page, "settings-group");
  ok(s.shown && near(s.bottom, H), "a group unfolded: still on the bottom edge", JSON.stringify(s));
  // the largest text size: inside the screen, under the title bar's row
  await page.evaluate(() => { document.body.dataset.text = "xl"; });
  await sleep(700);
  s = await rest(page, "#settings");
  await shot(page, "settings-text-xl");
  ok(s.shown && near(s.bottom, H) && s.top >= 0, "largest text: the settings on the bottom edge, inside the screen", JSON.stringify(s));
  await ctx.close();
});

/* ---------- phone: every other sheet the page knows, by its own opener where there is one ---------- */
await run("others", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test" + VIEW), cdp = await ctx.newCDPSession(page);
  const list = await known(page);
  console.log("sheets known to the page:", list.map((s) => `${s.id}(${s.kind}: ${s.states.join("/")})`).join(", ") || "none (before the sheet system)");
  const OPENERS = {
    shareMenu: () => page.evaluate(() => { document.getElementById("share").dispatchEvent(new MouseEvent("click", { bubbles: true })); }),
  };
  for (const id of ["shareMenu", "favTake", "navTake", "rideExplain", "chargeSheet"]) {
    const has = await page.evaluate((id) => !!document.getElementById(id), id);
    if (!has) { console.log(`skip ${id} (not built on this page yet)`); continue; }
    const reg = list.find((s) => s.id === id);
    // (opened as the page opens it: the hidden attribute)
    const show = () => page.evaluate((id) => { document.getElementById(id).hidden = false; }, id);
    await show();
    let s = await rest(page, "#" + id);
    await shot(page, `${id}-open`);
    ok(s.shown && near(s.bottom, H), `${id}: opens on the bottom edge`, JSON.stringify(s));
    await finger(cdp, W / 2, s.top + 10, s.top + 10 + Math.round(s.h * 0.75));
    s = await rest(page, "#" + id);
    ok(!s.shown, `${id}: swiped down, it closes`, JSON.stringify(s));
    if (s.shown) { await page.evaluate((id) => { document.getElementById(id).hidden = true; }, id); await sleep(600); continue; }
    await show(); await rest(page, "#" + id);
    await page.keyboard.press("Escape");
    s = await rest(page, "#" + id);
    ok(!s.shown, `${id}: Esc closes it`, JSON.stringify(s));
    if (s.shown) { await page.evaluate((id) => { document.getElementById(id).hidden = true; }, id); await sleep(600); }
    if (reg) ok(reg.kind === "top", `${id}: lies on top of the others`);
  }
  await ctx.close();
});

/* ---------- phone: the charging list from the planner ---------- */
await run("charging", async () => {
  const ctx = await phone(), page = await open(ctx, "/wien?test#map=14/48.2000/16.3660&start=16.3725,48.2085&ziel=16.3400,48.1960"), cdp = await ctx.newCDPSession(page);
  const has = await page.waitForFunction(() => { const b = document.getElementById("tripCharge"); return b && !b.hidden && b.offsetParent; }, null, { timeout: 20000 }).then(() => true, () => false);
  if (!has) { console.log("skip: no charging button in this planner"); await ctx.close(); return; }
  const openIt = async () => { await page.evaluate(() => document.getElementById("tripCharge").click()); await page.waitForSelector("#chargeSheet:not([hidden])", { timeout: 15000 }); await sleep(1200); return rest(page, "#chargeSheet"); };
  let s = await openIt();
  await shot(page, "charging-list");
  ok(s.shown && near(s.bottom, H) && s.top >= 68, "the charging list: a sheet on the bottom edge, under the top bar", JSON.stringify(s));
  await finger(cdp, W / 2, s.top + 28, s.top + 28 + Math.round(s.h * 0.7));
  ok(!(await rest(page, "#chargeSheet")).shown, "swiped down: the charging list closes");
  ok((await at(page, "#trip")).shown, "the planner under it is still there");
  await openIt();
  await page.keyboard.press("Escape");
  ok(!(await rest(page, "#chargeSheet")).shown && (await at(page, "#trip")).shown, "Esc closes the charging list, not the planner");
  await openIt();
  ok((await goBack(page)) && !(await rest(page, "#chargeSheet")).shown, "the back step closes the charging list");
  await ctx.close();
});

/* ---------- a computer: floating panels, Esc, a click outside, nothing jumps ---------- */
await run("desktop", async () => {
  const ctx = await desk(), page = await open(ctx, "/wien?test" + VIEW);
  const place = await tapPlace(page, null, true);
  if (!ok(!!place, "a click on a place opens its card")) { await ctx.close(); return; }
  let c = await rest(page, "#card");
  await shot(page, "desk-card");
  ok(c.shown && c.bottom < 800 && c.h < 700, "the card floats over the map", JSON.stringify(c));
  await page.evaluate(() => document.getElementById("cardReport").click());
  await page.waitForSelector("#report:not([hidden])", { timeout: 8000 });
  let r = await rest(page, "#report");
  await shot(page, "desk-report");
  ok(r.shown && (r.left >= c.left + 300 || r.left + 340 <= c.left + 10), "the report opens beside its card", JSON.stringify([r, c]));
  await page.keyboard.press("Escape");
  ok(!(await rest(page, "#report")).shown && (await at(page, "#card")).shown, "Esc closes the report, not the card");
  await page.evaluate(() => document.getElementById("cardReport").click());
  await rest(page, "#report");
  await page.mouse.click(Math.max(200, c.left - 120), 760);
  await sleep(300);
  ok(!(await rest(page, "#report")).shown, "a click outside closes the report");
  await page.keyboard.press("Escape");
  await sleep(300);
  await page.keyboard.press("Escape");
  ok((await rest(page, "#card")).hidden, "Esc closes the card");
  // other window widths: the card stays a panel inside the window
  await tapPlace(page, null, true);
  for (const w of [641, 1100, 1360]) {
    await page.setViewportSize({ width: w, height: 800 });
    await sleep(500);
    const r = await page.evaluate(() => { const b = document.getElementById("card").getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom) }; });
    await shot(page, `desk-card-${w}`);
    ok(r.left >= 0 && r.right <= w && r.top >= 0 && r.bottom <= 800 && r.bottom < 790, `${w} wide: the card is a panel inside the window`, JSON.stringify(r));
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press("Escape");
  await sleep(400);
  // the settings: moved by their head, Esc closes them
  await page.evaluate(() => document.getElementById("settingsBtn").click());
  let st = await rest(page, "#settings");
  await page.mouse.move(st.left + 80, st.top + 22); await page.mouse.down(); await page.mouse.move(st.left - 120, st.top + 122, { steps: 8 }); await page.mouse.up();
  const st2 = await rest(page, "#settings");
  await shot(page, "desk-settings-moved");
  ok(near(st2.left, st.left - 200, 6) && near(st2.top, st.top + 100, 6), "the settings follow the pointer by their head", JSON.stringify([st, st2]));
  await page.keyboard.press("Escape");
  ok((await rest(page, "#settings")).hidden, "Esc closes the settings");
  // the planner: asking again never moves or hides the panel
  const p2 = await open(ctx, "/wien?test&planner#map=14/48.2000/16.3660&start=16.3725,48.2085&ziel=16.3400,48.1960&mit=oeffi");
  await p2.waitForSelector("#tripOptions .opt", { timeout: 30000 });
  await sleep(800);
  const t0 = await rest(p2, "#trip");
  await shot(p2, "desk-trip");
  for (const [what, sel] of [["Ab", '#tripWhen [data-when="dep"]'], ["Jetzt", '#tripWhen [data-when="now"]'], ["Auto", '#tripModes [data-mode="auto"]'], ["Öffis", '#tripModes [data-mode="oeffi"]']]) {
    const w = await watch(p2, "#trip", 1800, sel);
    ok(!w.gone && w.min === w.max && w.min === t0.top, `${what}: the planner panel stays where it is`, JSON.stringify(w));
  }
  await shot(p2, "desk-trip-after");
  // moved by its head, it stays inside the window
  const moved = await p2.evaluate(() => !!document.getElementById("trip")._sheet?.opts?.drag);
  if (moved) {
    const b = await at(p2, "#trip");
    await p2.mouse.move(b.left + 20, b.top + 6); await p2.mouse.down(); await p2.mouse.move(b.left + 120, b.top + 86, { steps: 6 }); await p2.mouse.move(2000, 2000, { steps: 4 }); await p2.mouse.up();
    const a = await rest(p2, "#trip");
    ok(a.top > b.top && a.top < 800 - 40 && a.left < 1280 - 40, "moved by its head: it follows and stays inside the window", JSON.stringify([b, a]));
  }
  await ctx.close();
});

await browser.close();
console.log(`${passed} ok, ${failed} failed${out ? `, ${shots} pictures in ${out}` : ""}`);
process.exit(failed ? 1 : 0);
