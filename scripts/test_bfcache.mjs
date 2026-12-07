// Does a map page come back from the browser's back/forward cache? Opens each page, waits for the map, goes to
// another page of the site and back, and says whether the page came back as it was (same performance.timeOrigin,
// pageshow persisted) or what kept it out of the cache (Chrome's Page.backForwardCacheNotUsed reasons).
//   node scripts/test_bfcache.mjs <playwright-core index.mjs> <base url> [paths, default /wien / /helsinki]
// (Playwright turns the cache off by default: --disable-back-forward-cache is left out here)
// MQTT_STUB=ws://127.0.0.1:<port>: Helsinki's live positions from a local stand-in broker instead of mqtt.hsl.fi (a
// sandboxed browser reaches only local ports), so the page holds a real open socket when it is left
import { launch } from "./browser.mjs";
const [pw, base, ...paths] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/test_bfcache.mjs <playwright-core index.mjs> <base url> [paths]"); process.exit(2); }
const { chromium } = await import(pw);
const STUB = process.env.MQTT_STUB || "";
const b = await launch(chromium, [Number(new URL(base).port), ...(STUB ? [Number(new URL(STUB).port)] : [])], { ignoreDefaultArgs: ["--disable-back-forward-cache"] });
let bad = 0;
for (const path of paths.length ? paths : ["/wien", "/", "/helsinki"]) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: "de-AT", bypassCSP: !!STUB });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => { addEventListener("pageshow", (e) => { window.__shown = (window.__shown || 0) + 1; window.__persisted = e.persisted; }); });
  if (STUB) await page.addInitScript((stub) => {
    const WS = window.WebSocket;
    window.WebSocket = class extends WS { constructor(url, p) { super(/mqtt\.hsl\.fi/.test(String(url)) ? stub : url, p); } };
    const send = WS.prototype.send;
    WS.prototype.send = function (d) { if (this.url.startsWith(stub)) window.__wsUsed = true; return send.call(this, d); };
  }, STUB);
  await cdp.send("Page.enable");
  let why = null;
  cdp.on("Page.backForwardCacheNotUsed", (e) => { why = e; });
  await page.goto(base + path, { waitUntil: "load" });
  await page.waitForFunction(() => ["ready", "failed"].includes(document.documentElement.dataset.map), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const [origin, used] = await page.evaluate(() => { const u = !!window.__wsUsed; window.__wsUsed = false; return [performance.timeOrigin, u]; });
  await page.goto(base + "/impressum", { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.goBack({ waitUntil: "commit" });
  await page.waitForTimeout(1500);
  const back = await page.evaluate(() => ({ origin: performance.timeOrigin, persisted: window.__persisted, map: document.documentElement.dataset.map }));
  const kept = back.origin === origin && back.persisted === true;
  // (back as it was, the live socket connects again: the stand-in sees the page speak within a few readings)
  const again = used && kept ? await page.waitForFunction(() => window.__wsUsed, null, { timeout: 20000 }).then(() => true, () => false) : null;
  if (again === false) bad++;
  if (!kept) bad++;
  const reasons = why?.notRestoredExplanations?.map((x) => `${x.reason} (${x.type})${x.details?.length ? " " + JSON.stringify(x.details) : ""}`) || [];
  // (a reason in a frame below the page: the tree says which)
  const sub = [];
  const walk = (t) => { for (const c of t?.children || []) { for (const x of c.explanations || []) sub.push(`${c.url}: ${x.reason}`); walk(c); } };
  walk(why?.notRestoredExplanationsTree);
  console.log(`${kept ? "kept" : "NOT KEPT"} ${path}${kept ? ` (map ${back.map})` : ""}${used ? ` [stand-in socket used${again === null ? "" : again ? ", connected again after back" : ", NOT connected again after back"}]` : ""}${reasons.length ? "\n  " + reasons.join("\n  ") : ""}${sub.length ? "\n  " + sub.join("\n  ") : ""}`);
  await ctx.close();
}
await b.close();
process.exit(bad ? 1 : 0);
