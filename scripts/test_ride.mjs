// Does riding along (Mitfahren) last through a wait at a stop and the departure after it? On a phone (touch), Wien,
// timetable only (window.__vehPlanOnly) with the vehicles' clock running three times as fast from Monday 7:32: a tram
// or bus that left its first stop a few seconds ago is tapped and ridden. Then a reading says it is still standing
// there (window.__vehLate: later than the time it has been on its way, as a real time does for a vehicle that waits at
// its first stop, or a trip a vehicle turned into at its terminus), and later that it left. The ride must go on all
// the time: the vehicle drawn, standing at its first stop, never gone for a frame's worth of rounds, and riding on
// after it leaves there and after it leaves the next stop. (Before: the vehicle was taken off the map until its
// late time came, and the ride ended 3 s later.)
//   node scripts/test_ride.mjs <playwright-core index.mjs> <base url, e.g. http://127.0.0.1:9871>
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS).
import { launch } from "./browser.mjs";

const [pwPath, base] = process.argv.slice(2);
if (!pwPath || !base) { console.error("usage: node scripts/test_ride.mjs <playwright-core index.mjs> <base url>"); process.exit(2); }
const pw = await import(pwPath), chromium = pw.chromium || pw.default?.chromium;
const port = Number(new URL(base).port);
const browser = await launch(chromium, [port, port + 1]);
const SPEED = 3, WAIT = 45;   // (the clock's pace; how many seconds of its clock the reading has it stand at its first stop)
let failed = 0;
const check = (ok, what, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? "  " + detail : ""}`); if (!ok) failed++; };

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: "de-AT" });
await ctx.addInitScript((speed) => {
  localStorage.setItem("tv-air", "off");
  window.__vehPlanOnly = true;
  const t0 = performance.now();
  window.__vehClock = { day: 1, get sec() { return 7.5 * 3600 + 120 + ((performance.now() - t0) / 1000) * speed; } };
}, SPEED);
const page = await ctx.newPage();
page.on("pageerror", (e) => { console.log("pageerror", e.message); failed++; });
await page.goto(base + "/wien?test", { waitUntil: "load" });
await page.waitForFunction(() => window.__tv?.map && window.__vehicles && window.__vehicles().length > 0, null, { timeout: 60000 });

// a tram or bus (on the street) that left its first stop 4 to 25 s ago, and its trip ridden
const fresh = () => page.evaluate(() => {
  const sec = window.__vehClock.sec;
  return window.__vehicles().filter((v) => (v.kind === "tram" || v.kind === "bus") && !v.under && v.k === 0 && !v.last && sec - v.t0 >= 4 && sec - v.t0 <= 25)
    .map((v) => ({ key: v.key, line: v.line, x: v.x, y: v.y }));
});
let ride = null;
for (let tries = 0; tries < 12 && !ride; tries++) {
  await page.evaluate(() => window.__tv.map.jumpTo({ center: [16.3725, 48.2085], zoom: 14, pitch: 0, bearing: 0 }));
  await page.waitForTimeout(1500);
  for (const c of (await fresh()).slice(0, 3)) {
    await page.evaluate(([x, y]) => window.__tv.map.jumpTo({ center: [x, y], zoom: 17, pitch: 30, bearing: 0 }), [c.x, c.y]);
    await page.waitForTimeout(400);
    const at = await page.evaluate((key) => {
      const p = window.__vehPartPx?.(key)?.map((q) => q.c).filter(Boolean), q = p?.[Math.floor(p.length / 2)];
      return q && Number.isFinite(q[0]) ? q : null;
    }, c.key);
    if (!at) continue;
    await page.touchscreen.tap(at[0], at[1]);
    if (!(await page.waitForFunction(() => !document.getElementById("card").hidden && !document.getElementById("cardRide").hidden, null, { timeout: 2500 }).then(() => true).catch(() => false))) continue;
    await page.click("#cardRide");
    const key = await page.waitForFunction(() => window.__tv.ride?.key, null, { timeout: 3000 }).then((h) => h.jsonValue()).catch(() => null);
    if (key === c.key) { ride = c; break; }
    // (another vehicle's card came up: off again, the next one)
    await page.evaluate(() => document.getElementById("cardRide").click());
  }
  if (!ride) await page.waitForTimeout(2000);
}
check(!!ride, "a vehicle that just left its first stop, ridden", ride ? `${ride.line} ${ride.key}` : "");
if (!ride) { await browser.close(); process.exit(1); }

// how the ride is, every 100 ms of wall time: riding still, the trip, its vehicle drawn and where on its course
const watch = (ms) => page.evaluate(async ([ms, key]) => {
  const out = [], end = performance.now() + ms;
  while (performance.now() < end) {
    const r = window.__tv.ride, v = r && window.__vehicles().find((x) => x.key === r.key);
    out.push({ riding: !!r, key: r?.key ?? null, lost: !!r?.lostAt, drawn: !!v, k: v?.k ?? null, along: v ? v.along : null, sec: window.__vehClock.sec });
    await new Promise((res) => setTimeout(res, 100));
  }
  return out;
}, [ms, ride.key]);

// the reading: still at its first stop, WAIT seconds of its clock more
const late = await page.evaluate(([key, wait]) => {
  const v = window.__vehicles().find((x) => x.key === key), run = window.__vehClock.sec - v.t0;
  window.__vehLate(key, Math.round(run + wait));
  return { run: Math.round(run), along: Math.round(v.along) };
}, [ride.key, WAIT]);
const waiting = await watch((WAIT / SPEED - 2) * 1000);
check(waiting.every((s) => s.riding), "still riding while it waits at its first stop (a reading says it has not left)", `${waiting.length} looks`);
check(waiting.filter((s) => !s.drawn).length <= 3, "its vehicle drawn while it waits", `${waiting.filter((s) => !s.drawn).length} looks without it`);
const standing = waiting.filter((s) => s.drawn).slice(5);
check(standing.length > 0 && Math.max(...standing.map((s) => s.along)) - Math.min(...standing.map((s) => s.along)) < 1 && standing[0].along <= late.along + 0.5,
  "it stands (where it was drawn, not ahead of it) until its time", JSON.stringify({ was: late.along, from: standing[0]?.along, to: standing.at(-1)?.along }));
// its time comes: it leaves, and later the next stop too
const after = await watch(40000);
const all = [...waiting, ...after];
check(all.every((s) => s.riding), "still riding after it left its first stop and on", `${all.filter((s) => !s.riding).length} looks without the ride`);
check(after.filter((s) => !s.drawn).length <= 3, "its vehicle drawn after it left", `${after.filter((s) => !s.drawn).length} looks without it`);
const moved = after.filter((s) => s.drawn);
check(moved.length && moved.at(-1).along - moved[0].along > 50, "it moved on", moved.length ? `${Math.round(moved[0].along)} m to ${Math.round(moved.at(-1).along)} m` : "");
check(moved.some((s) => s.k >= 1), "it passed its next stop with the ride on", `stops ${[...new Set(moved.map((s) => s.k))].join(",")}`);
check(all.every((s) => s.key === ride.key), "the same trip all along");

await browser.close();
console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
