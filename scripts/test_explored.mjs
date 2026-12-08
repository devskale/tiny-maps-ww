// Entdeckt (site/explored.mjs, docs/explored.md) in a phone's browser on a local stamped server: the opt-in from the
// settings (the sheet, the location asked only from its button), a simulated walk through the Innere Stadt fed
// through the test hook as the app's positions would come (bad fixes, a jump, a train at speed among them), the fog,
// the panel folded and unfolded, the picture to share, the file saved and loaded, "Alles löschen", and the cost:
// long tasks with the processor slowed down four times while the view opens and the map moves, the time per frame
// with the fog and without, and the size of the kept data after a year of walking (every day new streets, and a year
// of the same ways to work with a new walk each week).
//   node scripts/test_explored.mjs <playwright-core index.mjs> <base url> <folder for pictures>
// The browser comes from scripts/browser.mjs (CHROMIUM, CHROMIUM_ARGS), with its own sandbox on.
import fs from "node:fs";
import { launch } from "./browser.mjs";

const [pw, base, out = "."] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/test_explored.mjs <playwright-core index.mjs> <base url> [folder]"); process.exit(2); }
const { chromium } = await import(pw);
const root = new URL("..", import.meta.url).pathname;
let ok = true;
const check = (what, cond, info = "") => { if (!cond) ok = false; console.log(cond ? "ok  " : "FAIL", what, info === "" ? "" : typeof info === "string" ? info : JSON.stringify(info)); };

/* a walk along Vienna's street graph that prefers streets it has not walked yet (how someone exploring walks) */
const raw = JSON.parse(fs.readFileSync(`${root}/site/data/wien/roads.json`, "utf8"));
const G = (() => {
  const n = raw.n.length / 2, lon = new Float64Array(n), lat = new Float64Array(n);
  for (let i = 0, x = 0, y = 0; i < n; i++) { x += raw.n[2 * i]; y += raw.n[2 * i + 1]; lon[i] = x / 1e5; lat[i] = y / 1e5; }
  const gp = raw.g.length / 2, glon = new Float64Array(gp), glat = new Float64Array(gp);
  for (let i = 0, x = 0, y = 0; i < gp; i++) { x += raw.g[2 * i]; y += raw.g[2 * i + 1]; glon[i] = x / 1e5; glat[i] = y / 1e5; }
  const m = raw.e.length / 5, adj = Array.from({ length: n }, () => []);
  for (let e = 0; e < m; e++) { if (raw.e[5 * e + 3] <= 1) continue; adj[raw.e[5 * e]].push([raw.e[5 * e + 1], e, 0]); adj[raw.e[5 * e + 1]].push([raw.e[5 * e], e, 1]); }
  return { n, lon, lat, glon, glat, adj, walked: new Uint16Array(m) };
})();
const KX = 111320 * Math.cos(48.2 * Math.PI / 180), KY = 110540;
let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
function nearestNode(lon0, lat0) { let best = 0, bd = Infinity; for (let i = 0; i < G.n; i++) { if (!G.adj[i].length) continue; const d = Math.hypot((G.lon[i] - lon0) * KX, (G.lat[i] - lat0) * KY); if (d < bd) { bd = d; best = i; } } return best; }
// fixes every 4 s at walking pace from a node for so many metres; fresh: prefer unwalked streets (else wander at random)
function walk(from, metres, t0, fresh = true, speed = 1.4) {
  const fixes = []; let cur = from, done = 0, carry = 0, t = t0;
  while (done < metres) {
    const opts = G.adj[cur]; if (!opts.length) break;
    let best = null, bs = Infinity;
    for (const o of opts) { const sc = (fresh ? G.walked[o[1]] * 10 : 0) + rnd() * 3; if (sc < bs) { bs = sc; best = o; } }
    const [nx, e, rev] = best; G.walked[e]++;
    const pts = [[G.lon[raw.e[5 * e]], G.lat[raw.e[5 * e]]]];
    for (let q = raw.go[e]; q < raw.go[e + 1]; q++) pts.push([G.glon[q], G.glat[q]]);
    pts.push([G.lon[raw.e[5 * e + 1]], G.lat[raw.e[5 * e + 1]]]);
    if (rev) pts.reverse();
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], d = Math.hypot((bx - ax) * KX, (by - ay) * KY);
      let at = carry;
      while (at < d) { const f = at / d; fixes.push({ lon: ax + (bx - ax) * f, lat: ay + (by - ay) * f, acc: 6 + rnd() * 10, t }); t += 4000; at += speed * 4; }
      carry = at - d; done += d;
    }
    cur = nx;
  }
  return { fixes, end: cur, t };
}

/* every word of it in English and in all the other languages, the placeholders kept */
{
  const code = fs.readFileSync(`${root}/site/explored.mjs`, "utf8"), html = fs.readFileSync(`${root}/site/index.html`, "utf8");
  const keys = new Set([...code.matchAll(/tr\("((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)));
  for (const m of code.matchAll(/\[\s*\d,\s*"([^"]+)"\s*\]/g)) keys.add(m[1]);
  for (const k of ["Bleibt nur auf diesem Gerät. Kein Server, keine Statistik.", "Gespeichert werden Felder von etwa 30 Metern, nicht dein Weg.",
    "Nur solange die Karte offen ist. In den Einstellungen sicherst oder löschst du alles.", "Als Bild teilen", "Schließen", "Bezirk", "Stadtteil", "Stadtteile"]) keys.add(k);
  const group = html.slice(html.indexOf('id="grpExplored"'), html.indexOf('id="grpOffline"'));
  for (const m of group.matchAll(/>([^<>]*[a-zäöü][^<>]*)</g)) if (m[1].trim()) keys.add(m[1].trim());
  const ph = (s) => (s.match(/\{[a-z]+\}/g) || []).sort().join();
  const src = JSON.parse(fs.readFileSync(`${root}/scripts/i18n/source.json`, "utf8")).ui, en = fs.readFileSync(`${root}/site/i18n.js`, "utf8");
  const miss = [];
  for (const k of keys) {
    if (!(k in src)) miss.push(`source.json: ${k}`);
    if (!en.includes(JSON.stringify(k) + ":")) miss.push(`i18n.js EN: ${k}`);
  }
  const langs = fs.readdirSync(`${root}/site/i18n`).filter((f) => f.endsWith(".json"));
  for (const f of langs) {
    const ui = JSON.parse(fs.readFileSync(`${root}/site/i18n/${f}`, "utf8")).ui;
    for (const k of keys) if (!ui[k] || ph(ui[k]) !== ph(k)) miss.push(`${f}: ${k}`);
  }
  check(`words: ${keys.size} in English and ${langs.length} more languages`, !miss.length, miss.slice(0, 8));
}

const b = await launch(chromium, [Number(new URL(base).port)]);
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "de-AT", hasTouch: true, isMobile: true });
await ctx.grantPermissions(["geolocation"], { origin: base });
// (the pause after standing still and the look whether you moved on, shortened from 2 and 3 minutes for the test)
await ctx.addInitScript(() => { window.__exploredTiming = { still: 5000, check: 6000, checkAge: 0 }; });
await ctx.setGeolocation({ latitude: 48.2085, longitude: 16.3725, accuracy: 12 });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") { const t = m.text(); if (/explored/i.test(t)) errs.push(t.slice(0, 300)); } });
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
await page.goto(`${base}/wien?test=1#map=15.6/48.2082/16.3700/0/0`, { waitUntil: "load" });
await page.waitForFunction(() => document.documentElement.dataset.map === "ready", null, { timeout: 90000 });
await page.waitForTimeout(3000);

/* off: nothing of it on the page */
check("off: no button, no module", await page.evaluate(() => document.getElementById("exploredBtn").hidden && !window.__explored && !document.getElementById("exploredCss")));

/* the opt-in from the settings */
await page.click("#settingsBtn");
await page.click("#grpExplored > summary");
await page.waitForTimeout(500);
await shot("01-settings-off");
await page.click("#rowExplored");
await page.waitForSelector(".ex-sheet", { timeout: 10000 });
await page.waitForTimeout(600);
await shot("02-opt-in-sheet");
check("sheet: not yet on before the button", await page.evaluate(() => localStorage.getItem("tv-explored") !== "on"));
await page.click(".ex-sheet .ex-no");
await page.waitForTimeout(300);
check("sheet: Nicht jetzt leaves it off", await page.evaluate(() => localStorage.getItem("tv-explored") !== "on" && !document.getElementById("setExplored").checked));
await page.click("#rowExplored");
await page.waitForSelector(".ex-sheet");
await page.click(".ex-sheet .ex-yes");
await page.waitForTimeout(1500);
check("on: switch, button, view", await page.evaluate(() => localStorage.getItem("tv-explored") === "on" && !document.getElementById("exploredBtn").hidden && document.body.classList.contains("explored-on")));
check("on: the fog layer, blips hidden", await page.evaluate(() => { const m = window.__tv.map; return !!m.getLayer("explored-fog") && m.getLayoutProperty("pois-0", "visibility") === "none"; }));
check("on: the first square from the position the map shows, no watch of its own", await page.evaluate(() => window.__explored.cells >= 1 && !window.__explored.watching), await page.evaluate(() => [window.__explored.cells, window.__explored.watching]));

/* a walk of 6 km through the Innere Stadt, fed as the app hands positions over, with bad ones among them */
await page.evaluate(() => window.__explored.reset());
const start = nearestNode(16.3725, 48.2085);
const t0 = Date.now() + 60000;
const w1 = walk(start, 6000, t0);
const noisy = [...w1.fixes];
noisy.splice(200, 0, { lon: 16.40, lat: 48.25, acc: 8, t: noisy[199].t + 2000 });            // one wild fix: a jump, never confirmed
noisy.splice(400, 0, { lon: noisy[400].lon + 0.003, lat: noisy[400].lat, acc: 80, t: noisy[399].t + 1000 }); // too inaccurate
const before = await page.evaluate(() => window.__explored.cells);
const fed = await page.evaluate((f) => window.__explored.feed(f), noisy);
const after = await page.evaluate(() => window.__explored.cells);
check("walk: fixes taken, the bad two left out", fed === w1.fixes.length, `${fed} of ${noisy.length}`);
check("walk: cells marked", after - before > 150, `${after - before} cells`);
const wildCell = await page.evaluate(() => { const N = 2 ** 20, x = Math.floor((16.40 + 180) / 360 * N), s = Math.sin(48.25 * Math.PI / 180), y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N); return window.__explored.has?.(x * N + y) ?? null; });
check("walk: the wild fix marked nothing", wildCell === false, wildCell);
const st1 = await page.evaluate(() => window.__explored.stats);
check("walk: about 6 km on foot", Math.abs(st1.m[0] - 6000) < 400, Math.round(st1.m[0]));
// a train at 60 m/s: no cells, no kilometres
const lastFix = w1.fixes[w1.fixes.length - 1];
const train = Array.from({ length: 30 }, (_, i) => ({ lon: lastFix.lon + 0.0008 * (i + 1), lat: lastFix.lat, acc: 10, t: lastFix.t + 1000 * (i + 1) }));
const c0 = await page.evaluate(() => window.__explored.cells);
await page.evaluate((f) => window.__explored.feed(f), train);
const st2 = await page.evaluate(() => window.__explored.stats);
check("train at speed: nothing marked or counted", (await page.evaluate(() => window.__explored.cells)) - c0 <= 2 && st2.m.reduce((a, v) => a + v) - st1.m.reduce((a, v) => a + v) < 1, `${(await page.evaluate(() => window.__explored.cells)) - c0} cells`);
await page.evaluate(() => window.__explored.reset());
await page.evaluate(() => window.__explored.progress());
await page.waitForFunction(() => window.__explored.cur, null, { timeout: 60000 });
const cur = await page.evaluate(() => window.__explored.cur);
check("progress: Wien's streets, some walked", cur.slug === "wien" && cur.got > 3000 && cur.all > 2e6, cur);
// (a walk along the streets counts about as many metres of street as it walked: not every street beside it)
check("progress: streets walked near the distance walked", cur.got > 0.8 * st1.m[0] && cur.got < 1.3 * st1.m[0], { walked: Math.round(st1.m[0]), streets: Math.round(cur.got) });
await page.waitForTimeout(3500);
await shot("03-fog-peek");
const peek = await page.evaluate(() => ({ name: document.querySelector(".ex-name").textContent, pct: document.querySelector(".ex-big b").textContent, a: document.querySelector(".ex-a").textContent }));
check("peek: the district in the middle and its share", peek.name === "Innere Stadt" && Number(peek.pct) > 0, peek);
await page.click(".ex-grip");
await page.waitForTimeout(500);
await shot("04-panel-full");
check("panel: districts listed", await page.evaluate(() => document.querySelectorAll(".ex-list li").length >= 3));
await page.click(".ex-grip");
await page.evaluate(() => window.__tv.map.jumpTo({ zoom: 13.2, center: [16.368, 48.205] }));
await page.waitForTimeout(2500);
await shot("05-fog-city");

/* the picture to share */
await page.evaluate(async () => { const b = await window.__explored.poster(); window.__posterUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); });
const poster = await page.evaluate(() => window.__posterUrl);
fs.writeFileSync(`${out}/06-share.png`, Buffer.from(poster.split(",")[1], "base64"));
check("share: a picture 1080 x 1350", poster.length > 50000, `${Math.round(poster.length / 1024)} KB as data URL`);

/* the file: saved, deleted, loaded back */
await page.click("#exploredBtn");   // (the view closes)
await page.click("#settingsBtn");
const opened = await page.evaluate(() => document.getElementById("grpExplored").open);
if (!opened) await page.click("#grpExplored > summary");
await page.waitForTimeout(400);
await shot("07-settings-on");
// (the download caught in the page: the sandboxed browser keeps its downloads to itself)
await page.evaluate(() => {
  const make = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (b) => { window.__blob = b; return make(b); };
  HTMLAnchorElement.prototype.click = function () { if (this.download && window.__blob) window.__blob.text().then((t) => { window.__download = { name: this.download, text: t }; }); else click.call(this); };
});
await page.click("#exExport");
await page.waitForFunction(() => window.__download, null, { timeout: 10000 }).catch(() => null);
const dl = await page.evaluate(() => window.__download);
let file = null;
if (dl) { file = `${out}/${dl.name}`; fs.writeFileSync(file, dl.text); }
check("file: saved", !!file && JSON.parse(fs.readFileSync(file, "utf8")).kind === "explored");
const n0 = await page.evaluate(() => window.__explored.cells);
await page.click("#exDelete");
check("delete: asks once more first", (await page.textContent("#exDelete")).includes("?") && (await page.evaluate(() => window.__explored.cells)) === n0);
await page.click("#exDelete");
await page.waitForTimeout(300);
check("delete: all gone", (await page.evaluate(() => window.__explored.cells)) === 0);
if (file) {
  // (as bytes: the sandboxed browser cannot read a path on this computer)
  await page.setInputFiles("#exFile", { name: "explored.json", mimeType: "application/json", buffer: fs.readFileSync(file) });
  await page.waitForTimeout(800);
  check("file: loaded back", (await page.evaluate(() => window.__explored.cells)) === n0, `${await page.evaluate(() => window.__explored.cells)} of ${n0}: ${await page.textContent("#notice")}`);
}
await page.click("#settingsClose");

/* kept across a reload (IndexedDB) */
await page.evaluate(() => window.__explored.save());
await page.reload({ waitUntil: "load" });
await page.waitForFunction(() => document.documentElement.dataset.map === "ready", null, { timeout: 90000 });
await page.waitForFunction(() => window.__explored, null, { timeout: 30000 });
await page.evaluate(() => window.__explored.loaded);
check("reload: the cells are still there", (await page.evaluate(() => window.__explored.cells)) === n0);

/* "Unterwegs aufzeichnen": a watch of its own, wakeups counted; standing still pauses it, moving on brings it back */
{
  await ctx.setGeolocation({ latitude: 48.2300, longitude: 16.3600, accuracy: 12 });
  await page.click("#exploredBtn");
  await page.click(".ex-grip");
  await page.waitForTimeout(300);
  await page.click(".ex-own");
  await page.waitForTimeout(800);
  check("own: the switch starts a watch", await page.evaluate(() => window.__explored.watching && localStorage.getItem("tv-explored-own") === "on"));
  await shot("08-panel-own");
  const w0 = await page.evaluate(() => window.__explored.wake), c0 = await page.evaluate(() => window.__explored.cells);
  // 20 s east at 3 m/s through streets not walked yet, a position a second
  for (let i = 1; i <= 20; i++) { await ctx.setGeolocation({ latitude: 48.2300, longitude: 16.3600 + i * 0.00004, accuracy: 12 }); await page.waitForTimeout(1000); }
  const w1 = await page.evaluate(() => window.__explored.wake), c1 = await page.evaluate(() => window.__explored.cells);
  console.log(`own watch while walking: ${w1 - w0} wakeups in 20 s (${Math.round((w1 - w0) * 3)} a minute: one per position the browser hands over), ${c1 - c0} new cells`);
  check("own: walking marks cells", c1 > c0, c1 - c0);
  await page.waitForTimeout(9000);
  check("own: standing still pauses the watch", await page.evaluate(() => !window.__explored.watching && window.__explored.paused));
  const w2 = await page.evaluate(() => window.__explored.wake);
  await page.waitForTimeout(12500);
  const w3 = await page.evaluate(() => window.__explored.wake);
  console.log(`own watch paused: ${w3 - w2} wakeups in 12.5 s with the look every 6 s (every 3 min in use: ${(1 / 3).toFixed(2)} a minute)`);
  check("own: paused, only the look now and then (and one write of the data)", w3 - w2 <= 4, w3 - w2);
  await ctx.setGeolocation({ latitude: 48.2300, longitude: 16.3650, accuracy: 12 });
  await page.waitForTimeout(7500);
  check("own: moved on, the watch is back", await page.evaluate(() => window.__explored.watching));
  await page.click(".ex-own");
  await page.waitForTimeout(300);
  check("own: off again, no watch", await page.evaluate(() => !window.__explored.watching && localStorage.getItem("tv-explored-own") === "off"));
  await page.click(".ex-close");
}

/* cost: four times slower processor, the view opening and the map moving; frames with and without the fog */
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
await page.evaluate(() => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: "longtask" }); });
const frames = async () => page.evaluate(() => new Promise((res) => {
  const m = window.__tv.map, ts = []; let n = 0;
  const tick = (t) => { ts.push(t); if (++n < 90) { m.panBy([6, 3], { duration: 0 }); requestAnimationFrame(tick); } else res(ts); };
  requestAnimationFrame(tick);
}));
const stats = (ts) => { const d = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b); return { median: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1) }; };
await page.evaluate(() => window.__tv.map.jumpTo({ zoom: 15.6, center: [16.37, 48.2082] }));
await page.waitForTimeout(2000);
const renders = () => page.evaluate(() => new Promise((res) => { const m = window.__tv.map; let n = 0; const f = () => n++; m.on("render", f); setTimeout(() => { m.off("render", f); res(n); }, 4000); }));
// (the vehicles and trains off for this: they keep the map drawing by themselves, and with the blips put away a frame
// is cheaper, so more of them fit in; standing still with nothing moving, the fog may draw nothing either)
await page.evaluate(() => { for (const id of ["setVehicles", "setTrains"]) { const c = document.getElementById(id); if (c?.checked) c.click(); } });
await page.waitForTimeout(3000);
const idleOff = await renders();
const off = stats(await frames());
await page.evaluate(() => { window.__long = []; });
await page.click("#exploredBtn");
await page.waitForFunction(() => window.__explored.cur, null, { timeout: 60000 });
await page.waitForTimeout(3000);
const openLong = await page.evaluate(() => window.__long.slice());
await page.evaluate(() => { window.__long = []; });
await page.waitForTimeout(5000);
const idleOn = await renders();
const onF = stats(await frames());
const panLong = await page.evaluate(() => window.__long.slice());
console.log("frames (ms), fog off:", off, "fog on:", onF, "long tasks opening:", openLong, "while moving:", panLong, "map renders in 4 s standing still, fog off:", idleOff, "on:", idleOn);
// (the map keeps drawing for the vehicles either way; the fog may not add a loop of its own: within a tenth)
check("cost: standing still, the fog draws no frames of its own", idleOn <= idleOff * 1.1 + 5, { idleOff, idleOn });
check("cost: opening the view, no task over 200 ms at 4x slower", openLong.every((d) => d < 200), openLong);
// (frame times here are held to the display's 60 Hz: the cost of the fog itself is measured with a year loaded below)
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

/* a year: every day 5 km of new streets (worst case), then a year of the same ways to work plus a new walk a week */
const year = async (fresh) => {
  await page.evaluate(() => window.__explored.reset());
  G.walked.fill(0);
  let node = nearestNode(16.3725, 48.2085);
  const home = nearestNode(16.3400, 48.1950), work = nearestNode(16.3780, 48.2120);
  for (let d = 0; d < 365; d++) {
    const t = Date.UTC(2026, 0, 1 + d, 7, 0, 0);
    let w;
    if (fresh) { w = walk(node, 5000, t, true); node = w.end; }
    else {
      seed = 1000 + (d % 3); // the same three ways to work, again and again
      w = walk(d % 2 ? work : home, 2500, t, false);
      if (d % 7 === 0) { seed = 5000 + d; const x = walk(home, 4000, w.t + 3600e3, true); w.fixes.push(...x.fixes); }
    }
    for (let i = 0; i < w.fixes.length; i += 4000) await page.evaluate((f) => window.__explored.feed(f), w.fixes.slice(i, i + 4000));
    await page.evaluate(() => window.__explored.reset());
  }
  return page.evaluate(() => ({ cells: window.__explored.cells, bytes: window.__explored.pack().byteLength, stats: JSON.stringify(window.__explored.stats).length }));
};
await page.evaluate(() => { window.__explored.view(false); window.__explored.wipe(); });
const worst = await year(true);
console.log("a year of new streets every day:", worst);
check("a year, new streets every day: under 1 MB", worst.bytes + worst.stats < 1e6, worst);

/* cost with the worst year loaded (50,000 squares): the view opening, a new square while it is open, moving around;
   and the time to draw a frame (the render call and the graphics chip finishing it) with the fog and without */
{
  await page.evaluate(() => { window.__explored.view(false); window.__tv.map.jumpTo({ zoom: 13.2, center: [16.368, 48.205], pitch: 0, bearing: 0 }); });
  await page.waitForTimeout(2500);
  const drawMs = () => page.evaluate(async () => {
    const m = window.__tv.map, gl = m.getCanvas().getContext("webgl2"), orig = m._render;
    let t = 0, n = 0;
    m._render = function (...a) { const s = performance.now(); const r = orig.apply(this, a); gl.finish(); t += performance.now() - s; n++; return r; };
    for (let i = 0; i < 60; i++) { m.panBy([5, 2], { duration: 0 }); await new Promise((r) => requestAnimationFrame(r)); }
    m._render = orig;
    return +(t / Math.max(1, n)).toFixed(2);
  });
  const offMs = await drawMs();
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => { window.__long = []; });
  await page.click("#exploredBtn");
  await page.waitForFunction(() => window.__explored.cur, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  const open50 = await page.evaluate(() => window.__long.slice());
  const pointsFar = await page.evaluate(() => window.__exploredPoints);
  await page.evaluate(() => { window.__long = []; window.__explored.reset(); });
  await page.evaluate(() => window.__explored.feed([{ lon: 16.3001, lat: 48.2501, acc: 8, t: Date.now() + 9e8 }]));
  await page.waitForTimeout(4000);
  const fresh50 = await page.evaluate(() => window.__long.slice());
  await page.evaluate(() => { window.__long = []; window.__tv.map.jumpTo({ zoom: 16, center: [16.3725, 48.2085] }); });
  await page.waitForTimeout(2500);
  const pointsNear = await page.evaluate(() => window.__exploredPoints);
  const zoom50 = await page.evaluate(() => window.__long.slice());
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await page.evaluate(() => window.__tv.map.jumpTo({ zoom: 13.2, center: [16.368, 48.205] }));
  await page.waitForTimeout(2500);
  const onMs = await drawMs();
  console.log(`a year loaded: points in the source far out ${pointsFar}, close up ${pointsNear}; long tasks at 4x: opening ${JSON.stringify(open50)}, a new square ${JSON.stringify(fresh50)}, zooming in ${JSON.stringify(zoom50)}; a frame drawn (render + finish) without the fog ${offMs} ms, with it ${onMs} ms`);
  check("a year loaded: the source holds only what the view needs", pointsFar < 15000 && pointsNear < 15000, { pointsFar, pointsNear });
  check("a year loaded: no task over 250 ms at 4x", [...open50, ...fresh50, ...zoom50].every((d) => d < 250), { open50, fresh50, zoom50 });
  check("a year loaded: the fog costs at most a few ms a frame", onMs - offMs < 4, { offMs, onMs });
  await page.evaluate(() => window.__explored.view(false));
}
await page.evaluate(() => window.__explored.wipe?.());
const usual = await year(false);
console.log("a year of the same ways plus a new walk a week:", usual);
check("a year, usual ways: under 1 MB", usual.bytes + usual.stats < 1e6, usual);

check("no page errors", !errs.length, errs);
await b.close();
console.log(ok ? "all ok" : "FAILED");
process.exit(ok ? 0 : 1);
