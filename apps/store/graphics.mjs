// The store graphics from the apps' icon drawing (scripts/icons.mjs): Google Play's feature graphic (1024 x 500, Austria
// as an island in the sea with a pin on every state capital, no text) and the 512 px icon Play Console asks for.
//   node apps/store/graphics.mjs <playwright-core> <address serving site/> <folder for the PNGs>
// Chromium as scripts/browser.mjs starts it, with its sandbox on (CHROMIUM, CHROMIUM_ARGS).
import { createRequire } from "node:module";
import fs from "node:fs";
import { launch } from "../../scripts/browser.mjs";
const [pwDir, base, out] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(pwDir);
const cities = JSON.parse(fs.readFileSync("site/data/cities.json", "utf8"));
const ring = JSON.parse(fs.readFileSync("site/data/at/outline.json", "utf8")).features[0].geometry.coordinates[0];
const W0 = 9.45, E0 = 17.25, N0 = 49.1, S0 = 46.3, WIDTH = 1024, HEIGHT = 500;
const my = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
// the island 780 px wide in the middle of the picture
const w = 780, kx = w / (E0 - W0), h = (my(N0) - my(S0)) * (180 / Math.PI) * kx, mx = (WIDTH - w) / 2, top = (HEIGHT - h) / 2;
const px = ([lon, lat]) => [mx + (lon - W0) * kx, top + (my(N0) - my(lat)) * (180 / Math.PI) * kx];
const d = "M" + ring.filter((_, i) => i % 2 === 0).map((c) => px(c).map((v) => v.toFixed(1)).join(",")).join("L") + "Z";
const pins = Object.values(cities).filter((x) => !x.mode).map((x) => px(x.start));
const b = await launch(chromium, [new URL(base).port]);
const p = await b.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
await p.goto(base + "/404.html");
await p.setContent(`<!doctype html><html><head><style>html,body{margin:0}
  .i{position:relative;width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;background:radial-gradient(90% 120% at 50% 40%, #45A9C6 0%, #2E91B0 55%, #26809D 100%)}
  svg{position:absolute;inset:0}</style></head><body><div class="i"><svg viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs><filter id="b"><feGaussianBlur stdDeviation="14"/></filter></defs>
  <path d="${d}" fill="none" stroke="#5DB9D3" stroke-width="60" stroke-linejoin="round" filter="url(#b)" opacity=".9"/>
  <path d="${d}" fill="#82A38D" stroke="#E2D4A6" stroke-width="6" stroke-linejoin="round"/>
  ${pins.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="#FF3D8F" stroke="#fff" stroke-width="5"/>`).join("")}
  </svg></div></body></html>`);
await p.waitForTimeout(150);
fs.mkdirSync(out, { recursive: true });
await p.screenshot({ path: `${out}/play-feature-graphic-1024x500.png`, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
// the 512 px icon: the 1024 px one, scaled in the browser
await p.setViewportSize({ width: 512, height: 512 });
await p.setContent(`<!doctype html><html><body style="margin:0"><img src="data:image/png;base64,${fs.readFileSync("apps/icon-1024.png").toString("base64")}" width="512" height="512" style="display:block"></body></html>`);
await p.screenshot({ path: `${out}/play-icon-512.png`, clip: { x: 0, y: 0, width: 512, height: 512 } });
await b.close();
console.log(`${out}/play-feature-graphic-1024x500.png, ${out}/play-icon-512.png`);
