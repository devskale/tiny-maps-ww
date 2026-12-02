// The picture each city page shows before the map starts: the exact first camera of the map, without HUD.
// usage: node posters.mjs <playwright-core dir> <site server base> <out dir>
import { createRequire } from "node:module";
import { launch } from "./browser.mjs";
import fs from "node:fs";
const [pwDir, base, out] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(pwDir);
const b = await launch(chromium, [new URL(base).port]);
const cities = JSON.parse(fs.readFileSync("site/data/cities.json", "utf8"));
for (const c of Object.values(cities)) {
  for (const [kind, vp] of [["m", { width: 412, height: 915, deviceScaleFactor: 2 }], ["d", { width: 1440, height: 900, deviceScaleFactor: 1.5 }]]) {
    const p = await b.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor });
    await p.goto(`${base}/c/${c.slug}.html?poster`, { waitUntil: "load" });
    await p.addStyleTag({ content: "body > #app > :not(#map), .poster { display: none !important; }" });
    await p.waitForFunction(() => window.__tvPosterReady === true, null, { timeout: 60000 }).catch(() => console.log("no ready flag", c.slug));
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}/${c.slug}-${kind}.png` });
    await p.close();
    console.log("poster", c.slug, kind);
  }
}
await b.close();
