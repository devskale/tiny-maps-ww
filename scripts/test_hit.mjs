// Is the whole model clickable? With the vehicles' clock stood still (?test hooks of site/vehicles.mjs), in several
// views of Wien: for every vehicle drawn as a model, every part's middle at roof height and both its ends at half
// height are projected with the frame's own matrix and looked up as a click would (__vehHitKey): its own key, another
// vehicle's (one in front of it on screen) or nothing. And 40 px beside its middle must not find it. Then a real
// mouse click on the last part of a tram in a bend opens its card, and on a phone (touch) a tap 10 px outside a body
// still finds it. Timetable only (window.__vehPlanOnly).
//   node scripts/test_hit.mjs <playwright-core index.mjs> <base url, e.g. http://127.0.0.1:9871>
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS).
import { launch } from "./browser.mjs";

const [pwPath, base] = process.argv.slice(2);
const pw = await import(pwPath), chromium = pw.chromium || pw.default?.chromium;
const port = Number(new URL(base).port);
const browser = await launch(chromium, [port, port + 1]);
const RING = [16.3640, 48.2105];   // (the Ring at the university: trams, a bus, the U2 below)
let failed = 0;

// (in the page: the outline of a vehicle on screen, the hull of its parts' boxes, and a point that many pixels
// outside it, from its middle part across its way)
const HELPERS = `
window.__hull = (parts) => {
  const pts = parts.flatMap((p) => p.box).filter(Boolean).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return null;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.slice().reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
};
window.__outside = (hull, c, dir, D) => {
  const dist = (p) => {
    let inside = false, best = Infinity;
    for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) {
      const a = hull[j], b = hull[i];
      if ((b[1] > p[1]) !== (a[1] > p[1]) && p[0] < ((a[0] - b[0]) * (p[1] - b[1])) / (a[1] - b[1]) + b[0]) inside = !inside;
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]));
    }
    return inside ? -best : best;
  };
  for (let k = 0; k < 2000; k++) { const p = [c[0] + dir[0] * k, c[1] + dir[1] * k]; if (dist(p) >= D) return p; }
  return null;
};`;

async function open(ctx, init = () => {}) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.addInitScript(init);
  await page.addInitScript(() => { window.__vehPlanOnly = true; });
  await page.addInitScript(HELPERS);
  await page.goto(base + "/wien?test", { waitUntil: "load" });
  await page.waitForFunction(() => window.__tv?.map, null, { timeout: 60000 });
  await page.evaluate((c) => window.__tv.map.jumpTo({ center: c, zoom: 16, pitch: 0, bearing: 0 }), RING);
  await page.waitForFunction(() => window.__vehStep && window.__vehicles, null, { timeout: 60000 });
  await page.evaluate(() => { window.__vehClock = { day: 1, sec: 7.5 * 3600 + 120 }; window.__vehFreezeAt = Math.round(performance.now()) + 1000; });
  return page;
}
// a frame drawn with the clock still (the models, the badges and the matrix a click goes by)
const frame = (page) => page.evaluate(() => new Promise((r) => { const m = window.__tv.map; m.once("render", () => requestAnimationFrame(() => r())); m.triggerRepaint(); }));
async function view(page, cam) {
  await page.evaluate((cam) => window.__tv.map.jumpTo(cam), cam);
  for (let i = 0; i < 3; i++) await frame(page);
  await page.waitForTimeout(300);
  await frame(page);
}
// every model in view, its parts' points looked up
const check = (page, name) => page.evaluate((name) => {
  const W = innerWidth, H = innerHeight, inside = (s) => s && s[0] > 2 && s[1] > 2 && s[0] < W - 2 && s[1] < H - 2;
  const r = { name, vehicles: 0, points: 0, own: 0, front: 0, badge: 0, wrong: 0, none: 0, beside: 0, besideOwn: 0, misses: [], wrongs: [], ms: 0 };
  for (const v of window.__vehicles()) {
    const parts = window.__vehPartPx(v.key);
    if (!parts || !parts.some((p) => inside(p.c))) continue;
    r.vehicles++;
    for (const p of parts) for (const [what, s] of [["middle", p.c], ["back", p.b], ["front", p.f]]) {
      if (!inside(s)) continue;
      const t0 = performance.now(), k = window.__vehHitKey({ x: s[0], y: s[1] });
      r.ms = Math.max(r.ms, performance.now() - t0);
      r.points++;
      if (k === v.key) r.own++;
      else if (k == null) { r.none++; if (r.misses.length < 4) r.misses.push([v.line, v.key, what, s.map(Math.round)]); }
      else {
        // another: its badge (drawn on top of everything), or its box nearer along the ray than this one's
        const w = window.__vehHitWhy({ x: s[0], y: s[1] }, v.key);
        if (w.via === "badge") r.badge++;
        else if (w.own == null || w.t <= w.own + 1e-9) r.front++;
        else { r.wrong++; if (r.wrongs.length < 4) r.wrongs.push([v.line, what, w]); }
      }
    }
    // 40 px outside its outline on screen, from its middle part across its way
    const m = parts[Math.floor(parts.length / 2)], hull = window.__hull(parts);
    if (inside(m.c) && m.n && hull) {
      const dx = m.n[0] - m.c[0], dy = m.n[1] - m.c[1], l = Math.hypot(dx, dy) || 1;
      for (const sgn of [1, -1]) {
        const s = window.__outside(hull, m.c, [(sgn * dx) / l, (sgn * dy) / l], 40);
        if (!s || !inside(s)) continue;
        r.beside++;
        if (window.__vehHitKey({ x: s[0], y: s[1] }) === v.key) r.besideOwn++;
      }
    }
  }
  r.ms = +r.ms.toFixed(2);
  return r;
}, name);
const show = (r) => {
  const bad = !r.vehicles || r.none > 0 || r.wrong > 0 || r.besideOwn > 0;
  if (bad) failed++;
  console.log(`${bad ? "FAIL" : "ok  "} ${r.name.padEnd(22)} ${r.vehicles} models, ${r.points} points: own ${r.own}, another in front ${r.front}, another's badge ${r.badge}, wrongly another ${r.wrong}, none ${r.none}; 40 px outside it found it ${r.besideOwn} of ${r.beside}; slowest look-up ${r.ms} ms${r.misses.length ? "  missed e.g. " + JSON.stringify(r.misses) : ""}${r.wrongs.length ? "  wrong e.g. " + JSON.stringify(r.wrongs) : ""}`);
};

// the desktop: a mouse
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await open(ctx);
  await view(page, { center: RING, zoom: 16, pitch: 0, bearing: 0 });
  const near = await page.evaluate((c) => { const v = window.__vehicles().filter((x) => !x.under).sort((a, b) => Math.hypot(a.x - c[0], a.y - c[1]) - Math.hypot(b.x - c[0], b.y - c[1]))[0]; return v ? [v.x, v.y] : c; }, RING);
  for (const [name, cam] of [["z17 from above", { center: near, zoom: 17, pitch: 0, bearing: 0 }],
    ["z17.5 tilted 60", { center: near, zoom: 17.5, pitch: 60, bearing: -30 }],
    ["z18.5 tilted 60", { center: near, zoom: 18.5, pitch: 60, bearing: 40 }]]) {
    await view(page, cam);
    show(await check(page, name));
  }
  // the driver's view: behind a vehicle on the street, at a driver's eyes, looking along its way
  const cam = await page.evaluate(() => {
    const m = window.__tv.map, c = m.getCenter(), v = window.__vehicles().filter((x) => !x.under).sort((a, b) => Math.hypot(a.x - c.lng, a.y - c.lat) - Math.hypot(b.x - c.lng, b.y - c.lat))[0];
    if (!v) return null;
    const kx = 111320 * Math.cos((v.y * Math.PI) / 180), back = v.total / 2 + 25;
    return { at: [v.x - (v.hd[0] * back) / kx, v.y - (v.hd[1] * back) / 110540], bearing: (Math.atan2(v.hd[0], v.hd[1]) * 180) / Math.PI, key: v.key };
  });
  if (cam) {
    await page.evaluate((cam) => { const m = window.__tv.map; m.jumpTo(m.calculateCameraOptionsFromCameraLngLatAltRotation(cam.at, 3, cam.bearing, 84)); }, cam);
    for (let i = 0; i < 3; i++) await frame(page);
    show(await check(page, "driver's view"));
  }
  // a real click on the last part of a tram in a bend opens its card
  let bend = null;
  for (const c of [RING, [16.3693, 48.2155], [16.3577, 48.2063], [16.3727, 48.2028]]) {
    await view(page, { center: c, zoom: 15.5, pitch: 0, bearing: 0 });
    const t = await page.evaluate(() => {
      let best = null;
      for (const v of window.__vehicles()) {
        if (v.kind !== "tram" || v.under) continue;
        const p = window.__vehParts(v.pi, v.key, v.along, v.side);
        const a = p[0], z = p[p.length - 1], turn = Math.acos(Math.max(-1, Math.min(1, a.ux * z.ux + a.uy * z.uy)));
        if (turn > 0.17 && (!best || turn > best.turn)) best = { key: v.key, at: [v.x, v.y], turn };
      }
      return best;
    });
    if (!t) continue;
    await view(page, { center: t.at, zoom: 18, pitch: 0, bearing: 0 });
    bend = await page.evaluate((key) => {
      const W = innerWidth, H = innerHeight, v = window.__vehicles().find((x) => x.key === key), p = v && window.__vehPartPx(key);
      if (!p) return null;
      const a = p[0], z = p[p.length - 1], turn = Math.acos(Math.max(-1, Math.min(1, a.ux * z.ux + a.uy * z.uy)));
      const ins = (s) => s && s[0] > 10 && s[1] > 10 && s[0] < W - 10 && s[1] < H - 10;
      const at = [z.c, z.f, z.b].find((s) => ins(s) && window.__vehHitKey({ x: s[0], y: s[1] }) === key);
      if (!at) return ins(z.c) ? { key, line: v.line, covered: window.__vehHitWhy({ x: z.c[0], y: z.c[1] }, key) } : null;
      return { key, line: v.line, at, turn: +(turn * 57.3).toFixed(0) };
    }, t.key);
    if (bend?.covered) { console.log("      (last part of tram " + bend.line + " covered: " + JSON.stringify(bend.covered) + ")"); bend = null; }
    if (bend) break;
  }
  if (!bend) console.log("skip  click in a bend: no tram in a bend in view");
  else {
    await page.mouse.click(bend.at[0], bend.at[1]);
    await page.waitForTimeout(800);
    const card = await page.evaluate(() => { const c = document.getElementById("card"); return { open: !c.hidden, kind: c.dataset.kind, text: c.querySelector(".card-head")?.textContent || "" }; });
    const ok = card.open && card.kind === "fahrzeug" && card.text.includes(bend.line);
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} click on the last part of tram ${bend.line} in a bend (${bend.turn}°): card ${JSON.stringify(card).slice(0, 120)}`);
  }
  await ctx.close();
}
// the U6 up on its viaduct (the models lifted: the setting for the buildings on)
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await open(ctx, () => localStorage.setItem("tv-bkm", "on"));
  let r = null;
  for (const c of [[16.3402, 48.2085], [16.3395, 48.2025], [16.3431, 48.2149], [16.3416, 48.1955]]) {
    await view(page, { center: c, zoom: 17.5, pitch: 60, bearing: 20 });
    const up = await page.evaluate(() => window.__vehicles().filter((v) => v.line === "U6" && v.lift > 3).length);
    if (!up) continue;
    r = await check(page, "U6 on its viaduct");
    break;
  }
  if (r) show(r); else console.log("skip  U6 on its viaduct: none up there in view");
  await ctx.close();
}
// a phone: touch, a sharper canvas
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await open(ctx);
  console.log("      (touch: pointer coarse " + (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) + ")");
  await view(page, { center: RING, zoom: 17.5, pitch: 60, bearing: -30 });
  show(await check(page, "phone z17.5 tilted 60"));
  // a finger 15 px beside a body still finds it
  const near = await page.evaluate(() => {
    let n = 0, found = 0, other = 0;
    for (const v of window.__vehicles()) {
      const p = window.__vehPartPx(v.key), m = p?.[Math.floor(p.length / 2)], hull = p && window.__hull(p);
      if (!m?.c || !m.n || !hull || m.c[0] < 20 || m.c[1] < 20 || m.c[0] > innerWidth - 20 || m.c[1] > innerHeight - 20) continue;
      const dx = m.n[0] - m.c[0], dy = m.n[1] - m.c[1], l = Math.hypot(dx, dy) || 1;
      for (const sgn of [1, -1]) {
        const s = window.__outside(hull, m.c, [(sgn * dx) / l, (sgn * dy) / l], 10);
        if (!s || s[0] < 0 || s[1] < 0 || s[0] > innerWidth || s[1] > innerHeight) continue;
        n++;
        const k = window.__vehHitKey({ x: s[0], y: s[1] });
        if (k === v.key) found++; else if (k != null) other++;
      }
    }
    return { n, found, other };
  });
  const ok = near.n > 0 && near.found + near.other >= 0.9 * near.n;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} finger 10 px outside a body finds it: ${near.found} of ${near.n} (another one there ${near.other})`);
  await ctx.close();
}
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
