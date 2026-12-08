// Link preview per city: a fresh 3D view of the city without HUD, the city name set large. Also the icon PNGs.
// The capitals with live public transport (site/data/feeds.json, page "world") get theirs too: the city from the air
// where most of its trams (or, without trams, buses) are at that moment, in their own colours.
//   ONLY=helsinki,oslo   only these
//   REUSE_SHOTS=1        set the text on the views already taken (.og/shot-<slug>.png), without loading the map
//   PICK=<n>             a capital's view: the n-th one taken, two per spot, the busiest spot first (1 by default;
//                        every view is kept as .og/shot-<slug>-<n>.png, so REUSE_SHOTS=1 PICK=3 takes another one
//                        without loading the map again)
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
const HIDE = ".legend,.controls,.radar,.where,.credit,.foot,.trip,.card{display:none!important}";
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
  // (the cities' markers are drawn into the map, not page elements: their layers hidden)
  await m.evaluate(() => { const mp = window.__tv?.map; for (const id of mp?.getLayersOrder?.() || []) if (id.startsWith("cm-")) mp.setLayoutProperty(id, "visibility", "none"); });
  await m.waitForTimeout(500);
  await m.screenshot({ path: `${out}/shot-${c.slug}.png` });
  await m.close();
  await text(c);
}
// a capital: one load (its live feed is asked once), the clock stopped there (a ?test hook of vehicles.mjs, so every
// vehicle stays where it is while the close views load), and close views over the four busiest spots
async function capital(c) {
  const m = await b.newPage({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  await m.goto(`${pageBase}/${c.slug}?test#map=14.2/${c.start[1]}/${c.start[0]}/0/0`, { waitUntil: "load" });
  await m.waitForFunction((show) => (window.__vehicles?.() || []).filter((v) => v.kind === show && !v.under).length > 6, c.show, { timeout: 60000 }).catch(() => {});
  await m.addStyleTag({ content: HIDE });
  await m.waitForTimeout(3000);
  const spots = await m.evaluate((show) => {
    window.__vehFreezeAt = performance.now();
    const vs = window.__vehicles().filter((v) => v.kind === show && !v.under);
    const kx = Math.cos((vs[0]?.y || 0) * Math.PI / 180), dist = (a, b) => Math.hypot((a.x - b.x) * kx, a.y - b.y);
    const ranked = vs.map((v) => ({ v, n: vs.filter((w) => dist(v, w) < 0.0011).length })).sort((a, b) => b.n - a.n), picked = [];
    for (const r of ranked) if (picked.length < 4 && !picked.some((p) => dist(p, r.v) < 0.003)) {
      const around = vs.filter((w) => dist(r.v, w) < 0.0011);
      picked.push({ x: around.reduce((s, w) => s + w.x, 0) / around.length, y: around.reduce((s, w) => s + w.y, 0) / around.length, n: r.n, lx: r.v.x, ly: r.v.y,
        heading: Math.atan2(r.v.hd[0], r.v.hd[1]) * 180 / Math.PI, line: r.v.line });
    }
    return { all: window.__vehicles().length, shown: vs.length, picked };
  }, c.show);
  console.log(c.slug, JSON.stringify(spots));
  // two views of each spot: looking along the street a little from the side (buildings stand beside the vehicles
  // then, not in front of them), and closer from the other end
  const views = [{ z: 17.6, pitch: 52, turn: -20 }, { z: 18.2, pitch: 50, turn: 160 }];
  let n = 0;
  for (const s of spots.picked.slice(0, 4)) for (const v of views) {
    n++;
    await m.evaluate(([x, y, z, pitch, bearing]) => window.__tv.map.jumpTo({ center: [x, y], zoom: z, pitch, bearing }), [s.x, s.y, v.z, v.pitch, ((s.heading + v.turn + 540) % 360) - 180]);
    await m.waitForTimeout(1500);
    // then by where the leading vehicle is drawn: a little left of and above the centre (the name sits bottom right)
    console.log(c.slug, n, await m.evaluate(([x, y]) => {
      const map = window.__tv.map, p = map.project([x, y]);
      map.panBy([p.x - 520, p.y - 330], { duration: 0 });
      return `moved by ${Math.round(p.x - 520)},${Math.round(p.y - 330)}`;
    }, [s.lx, s.ly]));
    await m.waitForTimeout(9000);
    await m.screenshot({ path: `${out}/shot-${c.slug}-${n}.png` });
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
