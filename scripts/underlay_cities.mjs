// A sharper picture of the ground around each of the nine cities (about 55 x 50 km), for zoom 9 to 12:
// site/underlay/<slug>.webp (desktop) and <slug>-m.webp (phone), corners in site/underlay/cities.json.
import { createRequire } from "node:module";
import { launch } from "./browser.mjs";
import fs from "node:fs";
import os from "node:os";
const [pwDir, base] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(pwDir);
const b = await launch(chromium, [new URL(base).port]);
const cities = JSON.parse(fs.readFileSync("site/data/cities.json", "utf8"));
const out = {};
for (const c of Object.values(cities)) {
  if (c.mode === "tiles") continue;
  const [lon, lat] = c.start, dx = 0.36, dy = 0.23;
  const p = await b.newPage({ viewport: { width: 3600, height: 3200 } });
  await p.goto(`${base}/c/${c.slug}.html?test&underlay#map=11/${lat}/${lon}/0/0`, { waitUntil: "load" });
  await p.waitForFunction(() => !!window.__tv?.map, null, { timeout: 60000 });
  const corners = await p.evaluate(async ([w, s, e, n]) => {
    const m = window.__tv.map;
    m.setMinZoom(0); m.setMaxBounds(null);
    m.fitBounds([[w, s], [e, n]], { padding: 0, duration: 0 });
    await new Promise((r) => m.once("idle", r));
    await new Promise((r) => setTimeout(r, 5000));
    await new Promise((r) => (m.areTilesLoaded() ? r() : m.once("idle", r)));
    const bb = m.getBounds();
    return [[bb.getWest(), bb.getNorth()], [bb.getEast(), bb.getNorth()], [bb.getEast(), bb.getSouth()], [bb.getWest(), bb.getSouth()]];
  }, [lon - dx, lat - dy, lon + dx, lat + dy]);
  for (const s of [".legend", ".controls", ".radar", ".where", ".credit", ".credit-toggle", ".tile-bar", ".city-mark", "#poster", ".maplibregl-marker"]) await p.evaluate((s) => document.querySelectorAll(s).forEach((e) => (e.style.display = "none")), s);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${os.tmpdir()}/ul-${c.slug}.png` });
  out[c.slug] = corners.map((x) => x.map((v) => +v.toFixed(5)));
  console.log("underlay", c.slug);
  await p.close();
}
fs.writeFileSync("site/underlay/cities.json", JSON.stringify(out));
await b.close();
