// The picture of all Austria that lies under the live map (site/underlay/at.webp + at.json with its corners).
// usage: node underlay.mjs <playwright-core dir> <site server base>
import { createRequire } from "node:module";
import { launch } from "./browser.mjs";
import fs from "node:fs";
import os from "node:os";
const [pwDir, base] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(pwDir);
const b = await launch(chromium, [new URL(base).port]);
const W = 4400, H = 2400;
const p = await b.newPage({ viewport: { width: W, height: H } });
await p.goto(base + "/c/oesterreich.html?test&underlay#map=7/47.7/13.33/0/0", { waitUntil: "load" });
await p.waitForFunction(() => !!window.__tv?.map, null, { timeout: 60000 });
const bounds = await p.evaluate(async () => {
  const m = window.__tv.map;
  m.setMinZoom(0); m.setMaxBounds(null);
  m.fitBounds([[9.45, 46.33], [17.22, 49.07]], { padding: 0, duration: 0 });
  await new Promise((r) => m.once("idle", r));
  await new Promise((r) => setTimeout(r, 4000));
  await new Promise((r) => (m.areTilesLoaded() ? r() : m.once("idle", r)));
  const bb = m.getBounds();
  return [[bb.getWest(), bb.getNorth()], [bb.getEast(), bb.getNorth()], [bb.getEast(), bb.getSouth()], [bb.getWest(), bb.getSouth()]];
});
for (const s of [".legend", ".controls", ".radar", ".where", ".credit", ".credit-toggle", ".tile-bar", ".city-mark", "#poster"]) await p.evaluate((s) => document.querySelectorAll(s).forEach((e) => (e.style.display = "none")), s);
await p.waitForTimeout(1500);
fs.mkdirSync("site/underlay", { recursive: true });
await p.screenshot({ path: `${os.tmpdir()}/underlay.png` });
fs.writeFileSync("site/underlay/at.json", JSON.stringify({ coordinates: bounds.map((c) => c.map((v) => +v.toFixed(5))) }));
console.log("bounds", JSON.stringify(bounds));
await b.close();
