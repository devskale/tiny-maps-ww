// Link preview per city: a fresh 3D view of the city without HUD, the city name set large. Also the icon PNGs.
// The capitals with live public transport (site/data/feeds.json, page "world") get theirs too: the city from the air
// where most of its trams (or, without trams, buses) are at that moment, in their own colours.
//   ONLY=helsinki,oslo   only these
//   REUSE_SHOTS=1        set the text on the views already taken (.og/shot-<slug>.png), without loading the map
//   PICK=<n>             a capital's view: the n-th busiest spot (1 by default; every spot taken is kept as
//                        .og/shot-<slug>-<n>.png, so REUSE_SHOTS=1 PICK=2 takes another one without loading again)
import { createRequire } from "node:module";
import { launch } from "./browser.mjs";
import fs from "node:fs";
const [pwDir, base, out, pageBase] = process.argv.slice(2); // base: repo root server, pageBase: site/ server
const { chromium } = createRequire(import.meta.url)(pwDir);
const b = await launch(chromium, [new URL(base).port, new URL(pageBase).port]);
const cities = JSON.parse(fs.readFileSync("site/data/cities.json", "utf8"));
const feeds = JSON.parse(fs.readFileSync("site/data/feeds.json", "utf8"));
const MODES = ["trams", "metro", "trains", "buses"];   // GTFS route types 0 to 3, as feeds.json lists them
const capitals = Object.entries(feeds).filter(([, f]) => f.page === "world").map(([slug, f]) => ({
  slug, name: f.name, mode: "capital", start: f.start, show: f.modes.includes(0) ? "tram" : "bus",
  kick: "Live " + f.modes.map((m) => MODES[m]).join(", ").replace(/, ([^,]*)$/, " and $1") }));
const HIDE = ".legend,.controls,.radar,.where,.credit,.foot,.trip,.card,.city-mark{display:none!important}";
for (const c of [...Object.values(cities), ...capitals].filter((x) => !process.env.ONLY || process.env.ONLY.split(",").includes(x.slug))) {
  if (c.mode === "capital") {
    if (!process.env.REUSE_SHOTS) await capital(c);
    fs.copyFileSync(`${out}/shot-${c.slug}-${process.env.PICK || 1}.png`, `${out}/shot-${c.slug}.png`);
    await text(c);
    continue;
  }
  if (fs.existsSync(`${out}/shot-${c.slug}.png`) && process.env.REUSE_SHOTS) { await text(c); continue; }
  const m = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const view = c.mode === "tiles" ? `#map=7.2/47.65/13.4/0/0` : c.mode === "world" ? `#map=2.15/28/14/0/0` : `#map=${c.zoom + 0.2}/${c.start[1]}/${c.start[0]}/-28/58`;
  await m.goto(`${pageBase}/c/${c.slug}.html?test${view}`, { waitUntil: "load" });
  await m.waitForFunction(() => document.querySelectorAll(".kind").length > 5, null, { timeout: 40000 }).catch(() => {});
  await m.addStyleTag({ content: HIDE });
  await m.waitForTimeout(9000);
  await m.screenshot({ path: `${out}/shot-${c.slug}.png` });
  await m.close();
  await text(c);
}
// a capital: one load (its live feed is asked once), the vehicles of the city centre counted, and a close view taken
// over each of the three busiest spots
async function capital(c) {
  const m = await b.newPage({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  await m.goto(`${pageBase}/${c.slug}?test#map=14.2/${c.start[1]}/${c.start[0]}/0/0`, { waitUntil: "load" });
  await m.waitForFunction((show) => (window.__vehicles?.() || []).filter((v) => v.kind === show && !v.under).length > 6, c.show, { timeout: 60000 }).catch(() => {});
  await m.addStyleTag({ content: HIDE });
  await m.waitForTimeout(3000);
  const spots = await m.evaluate((show) => {
    const vs = window.__vehicles().filter((v) => v.kind === show && !v.under);
    const kx = Math.cos((vs[0]?.y || 0) * Math.PI / 180), near = (a, b) => Math.hypot((a.x - b.x) * kx, a.y - b.y) < 0.0022;
    const ranked = vs.map((v) => ({ v, n: vs.filter((w) => near(v, w)).length })).sort((a, b) => b.n - a.n), picked = [];
    for (const r of ranked) if (picked.length < 3 && !picked.some((p) => Math.hypot((p.x - r.v.x) * kx, p.y - r.v.y) < 0.006)) {
      const around = vs.filter((w) => near(r.v, w));
      picked.push({ x: around.reduce((s, w) => s + w.x, 0) / around.length, y: around.reduce((s, w) => s + w.y, 0) / around.length, n: r.n });
    }
    return { all: window.__vehicles().length, shown: vs.length, picked };
  }, c.show);
  console.log(c.slug, JSON.stringify(spots));
  for (const [i, s] of spots.picked.entries()) {
    // (a little left of and below the middle: the name sits bottom right, and nearer is larger in the tilted view)
    await m.evaluate(([x, y, z]) => window.__tv.map.easeTo({ center: [x, y], zoom: z, pitch: 58, bearing: -28, offset: [-130, 40], duration: 0 }), [s.x, s.y, Number(process.env.OG_ZOOM) || 16.9]);
    await m.waitForTimeout(9000);
    await m.screenshot({ path: `${out}/shot-${c.slug}-${i + 1}.png` });
  }
  await m.close();
}
async function text(c) {
  const p = await b.newPage({ viewport: { width: 1200, height: 1200 } });
  const kick = c.mode === "capital" ? c.kick : c.mode === "tiles" ? "Ganz Österreich, alle Städte" : c.mode === "world" ? "Every country an island" : "Orte, Routen, 3D";
  const mark = c.mode === "capital" ? "&mark=maps.nenaj.at" : "";
  await p.goto(`${base}/scripts/og.html?shot=/.og/shot-${c.slug}.png&name=${encodeURIComponent(c.mode === "tiles" ? "Österreich" : c.mode === "world" ? "World" : c.name)}&kick=${encodeURIComponent(kick)}&sub=${c.mode === "world" || c.mode === "capital" ? "MAP" : "KARTE"}${mark}`, { waitUntil: "load" });
  await p.waitForFunction(() => document.body.dataset.ready === "1", null, { timeout: 10000 });
  await p.waitForTimeout(300);
  await (await p.$("#og")).screenshot({ path: `${out}/og-${c.slug}.png` });
  await p.close();
  console.log("og", c.slug);
}
await b.close();
