// The look Realistisch at its six moments (docs/realistisch.md, the Bogen page "Realistisch"): from above over the
// city, a bus driver's view, a tram's cab, the 3D cockpit on final approach to Wien-Schwechat, the chase camera over
// the Hohe Tauern, and dusk. Pictures of the real page, on a phone's screen, with the view-only switch on.
//   node scripts/realistisch_shots.mjs <playwright-core index.mjs> <base url> <out dir> [moments: above,bus,tram,dusk,final,alps,chase]
//   LOOK=spiel|mini   the same moments in another look, to compare (default real)
//   WIDE=1            the phone held sideways (844 by 390): the cab's views with more of the street in them
//   DEM_CACHE=<dir>   the heights' tiles answered from this folder, fetched once by this script (the sandboxed test
//                     browser reaches only the hosts on its own list)
// The local server runs with its relay on (no AIR=off): the page asks it for aircraft, and this script answers
// with one aircraft of its own on a fixed course, so the pictures do not depend on who is in the air.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launch } from "./browser.mjs";

const [pw, base, out, only = ""] = process.argv.slice(2);
if (!pw || !base || !out) { console.error("usage: node scripts/realistisch_shots.mjs <playwright-core index.mjs> <base url> <out dir> [moments]"); process.exit(2); }
const want = (m) => !only || only.split(",").includes(m);
const LOOK = process.env.LOOK || "real", WIDE = process.env.WIDE === "1";
const { chromium } = await import(pw);
const browser = await launch(chromium, [Number(new URL(base).port)]);
await mkdir(out, { recursive: true });

// one aircraft on a straight course: where it is t seconds after the page opened. alt in metres over the sea
const FT = 0.3048, KT = 0.5144;
function flight(F, t) {
  const d = F.gs * KT * (t + (F.t0 || 0)), k = (F.trk * Math.PI) / 180, cl = Math.cos((F.lat * Math.PI) / 180);
  const alt = Math.max(F.floor ?? 0, F.alt + (F.vr || 0) * (t + (F.t0 || 0)));
  return [F.hex, F.cs, F.type, F.reg, F.lat + (Math.cos(k) * d) / 111320, F.lon + (Math.sin(k) * d) / (111320 * cl), Math.round(alt / FT), F.gs, F.trk, Math.round(((F.vr || 0) / FT) * 60), 0, "", "", F.ground || 0, 0];
}

async function open({ sun, settings = {}, init = null, plane = null }) {
  const ctx = await browser.newContext({ viewport: WIDE ? { width: 844, height: 390 } : { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "de-AT" });
  await ctx.addInitScript((o) => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { "tv-look": LOOK, ...settings });
  await ctx.addInitScript((s) => { window.__realSun = s; }, sun);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(), kb = { photo: 0, dem: 0, n: 0 };
  page.on("pageerror", (e) => console.log("page error:", String(e).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) console.log("console:", m.text().slice(0, 240)); });
  page.on("response", (r) => {
    const u = r.url(), b = Number(r.headers()["content-length"] || 0) / 1024;
    if (/elevation-tiles-prod/.test(u)) { kb.dem += b; kb.n++; } else if (/mapsneu\.wien\.gv\.at|tiles\.maps\.eox\.at|gibs\.earthdata/.test(u)) { kb.photo += b; kb.n++; }
  });
  if (process.env.DEM_CACHE) await page.route("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**", async (r) => {
    const m = r.request().url().match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/), f = join(process.env.DEM_CACHE, `${m[1]}-${m[2]}-${m[3]}.png`);
    let body = await readFile(f).catch(() => null);
    if (!body) { const res = await fetch(r.request().url()); if (!res.ok) return r.fulfill({ status: res.status, body: "" }); body = Buffer.from(await res.arrayBuffer()); await writeFile(f, body); }
    r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*", "content-length": String(body.length) }, body });
  });
  if (plane) {
    const t0 = Date.now();
    await page.route(/\/air(\?|\/|$)/, (r) => {
      const u = new URL(r.request().url());
      if (u.pathname.replace(/\/$/, "") !== "/air") return r.fulfill({ status: 404, contentType: "application/json", body: "null" });
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ now: Date.now() / 1000, src: [], ac: [flight(plane, (Date.now() - t0) / 1000)] }) });
    });
  }
  return { ctx, page, kb };
}
// (the opening flight draws at one pixel per point: over, and the map sharp and at rest)
const ready = async (page) => { await page.waitForFunction(() => { const m = window.__tv?.map; return document.documentElement.dataset.map === "ready" && m && !m.isMoving() && m.getPixelRatio() >= 2 && m.loaded(); }, null, { timeout: 60000 }); await page.waitForTimeout(1500); };
// the view alone: the switch "Nur Aussicht", as a visitor taps it
const viewOnly = (page) => page.evaluate(() => { if (!document.body.classList.contains("view-only")) [...document.querySelectorAll("#viewOnly, .fly-view-only")].find((b) => b.offsetParent)?.click(); });
const calm = async (page, ms = 6000) => { await page.waitForFunction(() => window.__tv.map.loaded(), null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(ms); };
const shot = async (S, name) => {
  await viewOnly(S.page); await S.page.waitForTimeout(600);
  await S.page.screenshot({ path: join(out, `${name}${WIDE ? "-wide" : ""}.png`) });
  const info = await S.page.evaluate(() => ({ trees: window.__real?.trees ?? null, terrain: window.__real?.terrain ?? null, lift: Math.round(window.__real?.lift ?? 0), zoom: +window.__tv.map.getZoom().toFixed(1), pitch: Math.round(window.__tv.map.getPitch()) }));
  console.log(`${name}: ${JSON.stringify(info)} photos ${(S.kb.photo / 1024).toFixed(1)} MB, heights ${(S.kb.dem / 1024).toFixed(1)} MB in ${S.kb.n} tiles`);
};
// a vehicle near the view's middle tapped, as a visitor does
async function tapVehicle(page, kinds) {
  for (let i = 0; i < 10; i++) {
    const at = await page.evaluate((kinds) => {
      const m = window.__tv.map, c = m.getCenter();
      const l = window.__vehicles().filter((v) => kinds.includes(v.kind) && !v.under && !v.last).map((v) => ({ v, p: m.project([v.x, v.y]) }))
        .filter((o) => o.p.x > 40 && o.p.x < innerWidth - 40 && o.p.y > 90 && o.p.y < innerHeight - Math.min(200, innerHeight * 0.3))
        .sort((a, b) => Math.hypot(a.v.x - c.lng, a.v.y - c.lat) - Math.hypot(b.v.x - c.lng, b.v.y - c.lat) || (a.v.key < b.v.key ? -1 : 1));
      if (!l[0]) return null;
      const c0 = window.__vehPartPx?.(l[0].v.key)?.map((p) => p.c).filter(Boolean), q = c0?.[Math.floor(c0.length / 2)];
      return q && Number.isFinite(q[0]) ? q : [l[0].p.x, l[0].p.y];
    }, kinds);
    if (process.env.DEBUG) console.log("tap", JSON.stringify(at));
    if (at) {
      await page.touchscreen.tap(at[0], at[1]);
      if (await page.waitForFunction(() => !document.getElementById("card").hidden && !document.getElementById("cardRide").hidden, null, { timeout: 2500 }).then(() => true).catch(() => false)) return true;
    }
    await page.waitForTimeout(700);
  }
  return false;
}
// the timetable's clock: a Monday at 7:32, running (the vehicles move, the same on every run)
const clock = () => { const t0 = performance.now(); window.__vehPlanOnly = true; window.__vehClock = { day: 1, get sec() { return 7.5 * 3600 + 120 + (performance.now() - t0) / 1000; } }; };
const DAY = { el: 38, az: 150 }, DUSK = { el: -2.5, az: 240 };

/* from above over the city, by day */
if (want("above")) {
  const S = await open({ sun: DAY, settings: { "tv-air": "off" }, init: clock });
  await S.page.goto(`${base}/wien?test=1`, { waitUntil: "load" }); await ready(S.page);
  await S.page.evaluate(() => window.__tv.map.jumpTo({ center: [16.3712, 48.2068], zoom: 15.9, pitch: 56, bearing: 24 }));
  await calm(S.page, 9000); await shot(S, "above");
  await S.ctx.close();
}
/* a bus driver's view and a tram's cab, by day; the tram's again at dusk */
for (const [name, kinds, at, sun] of [["bus", ["bus"], [16.3725, 48.2085], DAY], ["tram", ["tram"], [16.3655, 48.2035], DAY], ["dusk", ["tram"], [16.3655, 48.2035], DUSK]]) {
  if (!want(name)) continue;
  const S = await open({ sun, settings: { "tv-air": "off" }, init: clock });
  const { page } = S;
  await page.goto(`${base}/wien?test=1`, { waitUntil: "load" }); await ready(page);
  await page.waitForFunction(() => window.__vehicles && window.__vehicles().length > 0, null, { timeout: 60000 });
  await page.waitForTimeout(5000);
  await page.evaluate((c) => window.__tv.map.jumpTo({ center: c, zoom: 16.2, pitch: 50, bearing: -20 }), at);
  await calm(page, 4000);
  if (await tapVehicle(page, kinds)) {
    await page.click("#cardRide"); await calm(page, 3000);
    await page.click("#cardEgo"); await calm(page, 6000);
    // (under way: a vehicle waiting at its stop shows one wall; up to two minutes for it to leave and be 60 m on)
    const at0 = await page.evaluate(() => window.__tv.map.getCenter().toArray());
    await page.waitForFunction((a) => { const c = window.__tv.map.getCenter(); return Math.hypot((c.lng - a[0]) * 74000, (c.lat - a[1]) * 111000) > 60; }, at0, { timeout: 120000 }).catch(() => console.log(`${name}: it stood for two minutes`));
    await shot(S, name);
    // (and a few seconds on: another stretch of the street)
    await page.waitForTimeout(12000); await shot(S, name + "-2");
  } else console.log(`${name}: no vehicle to tap`, await page.evaluate(() => JSON.stringify({ n: window.__vehicles().length, kinds: [...new Set(window.__vehicles().map((v) => v.kind))], card: !document.getElementById("card").hidden, ride: !document.getElementById("cardRide").hidden, z: window.__tv.map.getZoom() })));
  await S.ctx.close();
}
/* the 3D cockpit on final approach to runway 16 of Wien-Schwechat; the chase camera over the Hohe Tauern and behind
   the same approach */
const FINAL = { hex: "440001", cs: "AUA572", type: "A320", reg: "OE-LBX", lat: 48.172, lon: 16.5568, alt: 183 + 330, gs: 140, trk: 163.6, vr: -3.6, floor: 183, ground: 183 };
const ALPS = { hex: "440002", cs: "AUA201", type: "A320", reg: "OE-LBY", lat: 47.13, lon: 13.25, alt: 5200, gs: 300, trk: 262, vr: 0, ground: 0 };
for (const [name, plane, view, sun, wait] of [["final", FINAL, "cockpit", DAY, 14000], ["final-chase", FINAL, "chase", DAY, 12000], ["alps", ALPS, "chase", DAY, 16000], ["alps-cockpit", ALPS, "cockpit", DAY, 16000], ["alps-dusk", ALPS, "chase", DUSK, 16000]]) {
  if (!want(name)) continue;
  const S = await open({ sun, settings: { "tv-veh": "off", "tv-air": "on" }, plane });
  const { page } = S;
  await page.goto(`${base}/wien?test=1`, { waitUntil: "load" }); await ready(page);
  await page.evaluate((p) => window.__tv.map.jumpTo({ center: [p.lon, p.lat], zoom: 9.5, pitch: 0, bearing: 0 }), plane);
  const seen = await page.waitForFunction((h) => window.__aircraft && window.__aircraft().some((a) => a.hex === h), plane.hex, { timeout: 40000 }).then(() => true).catch(() => false);
  if (!seen) { console.log(`${name}: the aircraft never came (is the server's relay on?)`); await S.ctx.close(); continue; }
  await page.waitForTimeout(2500);
  const ok = await page.evaluate(([h, v]) => window.__fly(h, v), [plane.hex, view]);
  if (!ok) console.log(`${name}: could not fly along`);
  await calm(page, wait); await shot(S, name);
  await page.waitForTimeout(8000); await shot(S, name + "-2");
  await S.ctx.close();
}
await browser.close();
