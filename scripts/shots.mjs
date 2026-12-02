// Render the page in the sandboxed browser at several widths and save screenshots.
// usage: node shots.mjs <playwright-core dir> <url> <out dir> [widths...]
import { createRequire } from "node:module";
import { launch } from "./browser.mjs";
const [pwDir, url, out, ...ws] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(pwDir);
const widths = ws.length ? ws.map(Number) : [360, 768, 1100, 1360, 1440];
const browser = await launch(chromium, new URL(url).hostname === "127.0.0.1" ? [new URL(url).port] : []);
for (const width of widths) {
  const height = width < 700 ? 780 : 900;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const logs = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(m.text()); });
  page.on("pageerror", (e) => logs.push("pageerror " + e.message));
  await page.goto(url + (url.includes("?") ? "&" : "?") + "test", { waitUntil: "load" });
  try {
    await page.waitForFunction(() => document.querySelectorAll(".kind").length > 5, null, { timeout: 30000 });
  } catch { logs.push("legend never built"); }
  await page.waitForTimeout(9000);
  const info = await page.evaluate(() => ({
    bezirk: document.getElementById("bezirk").textContent,
    sign: document.getElementById("sign").hidden ? "" : document.getElementById("sign").textContent,
    overflowX: document.documentElement.scrollWidth > innerWidth,
  }));
  await page.screenshot({ path: `${out}/w${width}.png` });
  console.log(width, JSON.stringify(info), logs.slice(0, 6).join(" | "));
  if (width === 1440) {
    // drag the player arrow 160 px to the right: it moves, the map does not, no waypoint appears
    const before = await page.evaluate(() => { const m = window.__tv.map, p = m.project(window.__tv.player.pos), c = m.getCenter(); return { x: p.x, y: p.y, c: [c.lng, c.lat], pos: window.__tv.player.pos.slice() }; });
    await page.mouse.move(before.x, before.y);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(before.x + k * 20, before.y + k * 6);
    await page.mouse.up();
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => { const c = window.__tv.map.getCenter(); return { c: [c.lng, c.lat], pos: window.__tv.player.pos.slice(), wp: !!window.__tv.waypoint }; });
    console.log("drag:", JSON.stringify({ moved: after.pos[0] !== before.pos[0], mapStill: Math.abs(after.c[0] - before.c[0]) < 1e-7, waypoint: after.wp }));
    await page.screenshot({ path: `${out}/w1440-drag.png` });
    await page.mouse.move(740, 450);
    await page.waitForTimeout(500);
    console.log("hover tip:", await page.evaluate(() => document.getElementById("tip").hidden ? "(hidden)" : document.getElementById("tip").textContent));
    await page.screenshot({ path: `${out}/w1440-tip.png`, clip: { x: 560, y: 340, width: 360, height: 160 } });
    await page.mouse.click(1080, 640);
    await page.waitForTimeout(3500);
    console.log("trip:", await page.evaluate(() => document.getElementById("trip").hidden ? "(none)" : document.getElementById("trip").innerText.replace(/\s+/g, " ")));
    await page.screenshot({ path: `${out}/w1440-route.png` });
    if (await page.$('#tripModes:not([hidden]) [data-mode="oeffi"]')) {
      await page.click('[data-mode="oeffi"]');
      await page.waitForTimeout(7000);
      console.log("oeffi:", await page.evaluate(() => document.getElementById("tripDist").textContent + " | " + document.getElementById("tripLegs").innerText.replace(/\s+/g, " ").slice(0, 220)));
      await page.screenshot({ path: `${out}/w1440-oeffi.png` });
      await page.click('[data-mode="auto"]');
    }
    await page.click("#mode");
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${out}/w1440-flat.png` });
    await page.click("#mode");
    await page.waitForTimeout(3500);
    // open the card of a blip near the middle
    const hit = await page.evaluate(() => {
      const m = window.__tv?.map; if (!m) return null;
      const f = m.queryRenderedFeatures({ layers: ["pois-0", "pois-1"] }).filter((x) => x.properties.d >= 0 && x.properties.name)
        .map((x) => [m.project(x.geometry.coordinates), x]).filter(([p]) => p.x > 450 && p.x < 1000 && p.y > 250 && p.y < 650)
        .sort((a, b) => (b[1].properties.k === "ubahn") - (a[1].properties.k === "ubahn"))[0];
      if (!f) return null;
      return [f[0].x, f[0].y, f[1].properties.name];
    });
    if (hit) {
      await page.mouse.move(hit[0], hit[1]);
      await page.waitForTimeout(300);
      await page.mouse.click(hit[0], hit[1]);
      await page.waitForTimeout(3500);
      console.log("card:", hit[2], "|", await page.evaluate(() => document.getElementById("card").hidden ? "(hidden)" : document.getElementById("card").innerText.replace(/\s+/g, " ").slice(0, 200)));
      await page.screenshot({ path: `${out}/w1440-card.png` });
      await page.keyboard.press("Escape");
    } else console.log("card: no blip found");
    await page.click('.kind[data-key="trafik"]');
    await page.click('.kind[data-key="heuriger"]');
    console.log("hash:", await page.evaluate(() => location.hash));
    await page.evaluate(() => { location.hash = "#12.4/48.245/16.33"; });
    await page.waitForTimeout(7000);
    await page.screenshot({ path: `${out}/w1440-heurige.png` });
  }
  if (width < 700) {
    const hit = await page.evaluate(() => {
      const m = window.__tv?.map; if (!m) return null;
      const f = m.queryRenderedFeatures({ layers: ["pois-0", "pois-1", "pois-2"] }).filter((x) => x.properties.d >= 0 && x.properties.name)
        .map((x) => [m.project(x.geometry.coordinates), x]).find(([p]) => p.x > 60 && p.x < 280 && p.y > 200 && p.y < 500);
      return f ? [f[0].x, f[0].y] : null;
    });
    if (hit) { await page.mouse.click(hit[0], hit[1]); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/w${width}-card.png` }); console.log("phone card opened"); }
  }
  await page.close();
}
await browser.close();
