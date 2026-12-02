// App icons per city: Austria as an island in the sea, a pin on the city, the name in the loading-screen script.
// Full-bleed squares (iOS and Android cut the corners themselves). usage: node icons.mjs <playwright-core> <site base>
import { createRequire } from "node:module";
import { launch } from "./browser.mjs";
import fs from "node:fs";
import os from "node:os";
const [pwDir, base] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(pwDir);
const cities = JSON.parse(fs.readFileSync("site/data/cities.json", "utf8"));
const ring = JSON.parse(fs.readFileSync("site/data/at/outline.json", "utf8")).features[0].geometry.coordinates[0];
const W0 = 9.45, E0 = 17.25, N0 = 49.1, S0 = 46.3;
const my = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const S = 1024, mx = 110, w = S - 2 * mx, kx = w / (E0 - W0), h = (my(N0) - my(S0)) * (180 / Math.PI) * kx, top = 250;
const px = ([lon, lat]) => [mx + (lon - W0) * kx, top + (my(N0) - my(lat)) * (180 / Math.PI) * kx];
const d = "M" + ring.filter((_, i) => i % 2 === 0).map((c) => px(c).map((v) => v.toFixed(1)).join(",")).join("L") + "Z";
const b = await launch(chromium, [new URL(base).port]);
const p = await b.newPage({ viewport: { width: S, height: S } });
await p.goto(base + "/404.html");
for (const [slug, c] of Object.entries(cities)) {
  const all = c.mode === "tiles";
  const name = all ? "Österreich" : c.name;
  const size = name.length > 8 ? 190 : name.length > 5 ? 240 : 290;
  const pins = (all ? Object.values(cities).filter((x) => x.mode !== "tiles") : [c]).map((x) => px(x.start));
  const html = `<!doctype html><html><head><style>
    @font-face { font-family: Y; src: url(${base}/fonts/yellowtail.woff2); }
    html,body{margin:0}
    .i{position:relative;width:${S}px;height:${S}px;overflow:hidden;background:radial-gradient(120% 90% at 50% 35%, #45A9C6 0%, #2E91B0 55%, #26809D 100%)}
    svg{position:absolute;inset:0}
    .n{position:absolute;left:0;right:0;bottom:120px;text-align:center;font:400 ${size}px/1 Y;color:#fff;-webkit-text-stroke:${Math.round(size / 9)}px #0A121E;paint-order:stroke fill;transform:rotate(-6deg);text-shadow:10px 14px 0 rgba(10,18,30,.35)}
  </style></head><body><div class="i">
    <svg viewBox="0 0 ${S} ${S}">
      <defs><filter id="b"><feGaussianBlur stdDeviation="16"/></filter></defs>
      ${c.mode === "world" ? `<circle cx="512" cy="430" r="300" fill="#3FA2C0" stroke="#E2D4A6" stroke-width="7"/>
      <g fill="none" stroke="#9ED6E6" stroke-width="5" opacity=".7"><ellipse cx="512" cy="430" rx="120" ry="300"/><ellipse cx="512" cy="430" rx="230" ry="300"/>
      <path d="M212 430h600M240 300h544M240 560h544"/></g>
      <path d="M380 220c60-30 140-20 170 30s-10 90 30 120 90 10 100 70-60 90-120 80-80 40-130 10-40-90-90-110-60-60-30-110 40-70 70-90z" fill="#82A38D" stroke="#E2D4A6" stroke-width="6"/>` : `
      <path d="${d}" fill="none" stroke="#5DB9D3" stroke-width="70" stroke-linejoin="round" filter="url(#b)" opacity=".9"/>
      <path d="${d}" fill="#82A38D" stroke="#E2D4A6" stroke-width="7" stroke-linejoin="round"/>`}
      ${c.mode === "world" ? "" : pins.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${all ? 17 : 30}" fill="#FF3D8F" stroke="#fff" stroke-width="${all ? 7 : 11}"/>`).join("")}
    </svg>
    <div class="n">${name}</div></div></body></html>`;
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(150);
  await p.screenshot({ path: `${os.tmpdir()}/icon-${slug}.png`, clip: { x: 0, y: 0, width: S, height: S } });
  console.log("icon", slug);
}
await b.close();
