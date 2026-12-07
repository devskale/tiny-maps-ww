// The app bundle in a browser, served by local/phone/serve.mjs the way the phone apps serve it. On /wien: vehicles
// moving by their live times, a station's departures, an address search, a walking route, an Öffi trip and a car
// route with speed limits, each answered by the shared API (api.nenaj.at, asked through /__up/ with the website's Origin)
// or, where it does not answer, by worker.js inside the page through /__up/; on /welt the links stay in the
// app and the search covers the planet. No request may reach maps.nenaj.at or world.nenaj.at (each is stopped before
// it leaves and fails the test), no /api/ request may leave the page, the console stays free of errors, and no
// service worker registers.
//   node local/phone/test.mjs <playwright-core/index.mjs> <address of local/phone/serve.mjs> [its output]
// Chromium as scripts/browser.mjs starts it (CHROMIUM, CHROMIUM_ARGS); the services are asked a few times each.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch } from "../../scripts/browser.mjs";

const [pw, base, serverLog] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(pw.endsWith(".mjs") ? pw : pw + "/index.mjs").href);
const failed = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed.push(what); };
const website = (u) => { try { return /(^|\.)nenaj\.at$/.test(new URL(u).hostname); } catch { return false; } };

// the server is started beside this test: wait for it
for (let i = 0; i < 60; i++) { if (await fetch(base + "/phone/app.json").then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
const app = await (await fetch(base + "/phone/app.json")).json();

// the native side's rules, asked directly (none of these leaves this computer)
{
  const get = (p, init) => fetch(base + p, init).then(async (r) => ({ status: r.status, type: r.headers.get("Content-Type") || "", text: await r.text() }));
  const [wien, austria, world, none, layer, refused, other, post] = await Promise.all([get("/wien"), get("/"), get("/welt/"), get("/nothing-here"),
    get("/phone/layer.mjs"), get("/__up/maps.nenaj.at/api/live2?rbl=1"), get("/__up/example.com/"), get("/__up/photon.komoot.io/api/?q=Wien", { method: "POST" })]);
  check(wien.status === 200 && /data-city="wien" data-app="phone"/.test(wien.text) && wien.text.includes('src="/phone/layer.mjs"'), "/wien is the Wien page, marked as the app's, with the layer");
  check(austria.status === 200 && austria.text.includes('data-city="welt"') && world.text.includes('data-city="welt"'), "/ and /welt/ are the world");
  check(wien.text.includes('data-api="/__up/api.nenaj.at"') && app.upstream.origins?.["api.nenaj.at"] === "https://maps.nenaj.at", "the pages ask the shared API through /__up/, with the website's Origin");
  check(none.status === 404 && none.type.startsWith("text/html"), "an unknown path is the not-found page with 404");
  check(layer.type.startsWith("text/javascript"), "module scripts are served as JavaScript");
  check(refused.status === 403 && other.status === 403 && post.status === 405, "/__up/ refuses hosts off the list (403) and anything but GET (405)");
}

const browser = await launch(chromium, [new URL(base).port]);
const context = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1, locale: "de-AT" });
const requests = [], stopped = [], errors = [];
context.on("request", (r) => requests.push(r.url()));
// anything for the website is stopped here, before it leaves, and counted
await context.route((u) => website(u.href), (route) => { stopped.push(route.request().url()); route.abort(); });
// every call to register a service worker, whatever the page asks for
await context.addInitScript(() => {
  window.__swCalls = [];
  const sw = navigator.serviceWorker;
  if (sw) { const register = sw.register.bind(sw); sw.register = (...a) => { window.__swCalls.push(String(a[0])); return register(...a); }; }
});
// (a service's error answer through /__up/ counts too: the browser logs it as a failed load)
const watch = (page) => {
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text() + (m.location()?.url ? ` (${m.location().url})` : "")); });
  page.on("pageerror", (e) => errors.push("pageerror " + e.message));
};
// an /api/ answer: from the shared API through /__up/api.nenaj.at, or from worker.js inside the page (the fallback)
const relayAnswers = [];
context.on("response", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/__up/api.nenaj.at/api/")) relayAnswers.push({ path: u.pathname.slice("/__up/api.nenaj.at".length), query: u.search.slice(1), status: r.status() }); });
const answered = async (page, path) => [...relayAnswers.filter((a) => a.path === path), ...(await page.evaluate((p) => window.__phone.answered.filter((a) => a.path === p), path))];
const waitFor = (page, fn, arg, timeout, what) => page.waitForFunction(fn, arg, { timeout, polling: 500 }).then(() => true, () => { console.log(`  (waited ${timeout / 1000} s for ${what})`); return false; });

// 1. as the app opens it: the map starts at once, and four seconds after the page has loaded no service worker registers
{
  const page = await context.newPage(); watch(page);
  await page.goto(`${base}/wien`, { waitUntil: "domcontentloaded" });
  const started = await page.evaluate(() => document.documentElement.dataset.map || "");
  check(started === "loading" || started === "ready", `the map starts by itself at once (data-map "${started}" when the page is read)`);
  await page.waitForLoadState("load");
  await page.waitForTimeout(6000);
  const sw = await page.evaluate(async () => ({ calls: window.__swCalls, regs: ((await navigator.serviceWorker?.getRegistrations()) || []).length }));
  check(sw.calls.length === 0 && sw.regs === 0, `no service worker (register called ${sw.calls.length} times, ${sw.regs} registered)`);
  await page.close();
}

// 2. Wien at zoom 15 by Stephansplatz, the U-Bahn stations shown
const page = await context.newPage(); watch(page);
await page.goto(`${base}/wien?test=1#map=15/48.20850/16.37250/0/0&show=ubahn`, { waitUntil: "load" });
await waitFor(page, () => window.__tv?.map?.loaded(), null, 60000, "the map");

// live vehicles: drawn by the timetable, each one's lateness from the real times of /api/live2 (through the layer
// and /__up/ from the Wiener Linien)
await waitFor(page, () => window.__vehicles && window.__vehicles().length > 0, null, 90000, "vehicles");
await waitFor(page, () => window.__vehicles().some((q) => q.eff != null), null, 30000, "a vehicle on real times");
const veh = await page.evaluate(() => { const v = window.__vehicles?.() || []; return { n: v.length, real: v.filter((q) => q.eff != null).length, lines: [...new Set(v.map((q) => q.line))].slice(0, 8) }; });
const live2 = await answered(page, "/api/live2");
check(veh.n > 0 && veh.real > 0 && live2.some((a) => a.status === 200), `live vehicles near Stephansplatz: ${veh.n}, ${veh.real} of them on real times (lines ${veh.lines.join(" ")}), /api/live2 answered ${live2.map((a) => a.status).join(",")}`);

// a station's departures: a click on a U-Bahn station's symbol opens its card. A train under the finger wins the
// click (its own card opens): then the card is closed and the click tried again, at most three times
let deps = { card: "", rows: [] }, station = null;
for (let tries = 0; tries < 3 && !deps.rows.length; tries++) {
  await page.evaluate(() => window.__tv.map.jumpTo({ center: [16.3725, 48.2085], zoom: 16.5, bearing: 0, pitch: 0 }));
  await waitFor(page, () => window.__tv.map.loaded(), null, 30000, "the map at 16.5");
  await page.waitForTimeout(1500);
  station = await page.evaluate(() => {
    const m = window.__tv.map, layers = m.getStyle().layers.filter((l) => /^pois-/.test(l.id)).map((l) => l.id);
    const c = m.project(m.getCenter());
    // the station nearest the middle with no vehicle close by (a train is about 100 px long here)
    const vs = (window.__vehicles?.() || []).map((q) => m.project([q.x, q.y]));
    const fs = m.queryRenderedFeatures({ layers }).map((f) => ({ name: f.properties.name, at: m.project(f.geometry.coordinates) }))
      .filter((f) => f.at.x > 40 && f.at.x < innerWidth - 40 && f.at.y > 120 && f.at.y < innerHeight - 200)
      .map((f) => ({ ...f, free: Math.min(1e9, ...vs.map((v) => Math.hypot(v.x - f.at.x, v.y - f.at.y))) > 130 }));
    fs.sort((a, b) => b.free - a.free || Math.hypot(a.at.x - c.x, a.at.y - c.y) - Math.hypot(b.at.x - c.x, b.at.y - c.y));
    return fs[0] && { name: fs[0].name, x: fs[0].at.x, y: fs[0].at.y };
  });
  if (!station) break;
  await page.mouse.click(station.x, station.y);
  await page.waitForTimeout(800);
  if ((await page.evaluate(() => document.getElementById("card").dataset.kind)) !== "ubahn") {
    console.log(`  (the click at ${station.name} opened another card, tried again)`);
    await page.click("#cardClose").catch(() => {});
    await page.waitForTimeout(4000);
    continue;
  }
  await waitFor(page, () => document.querySelectorAll("#cardDeps .dep").length > 0, null, 30000, "departures");
  deps = await page.evaluate(() => ({ card: document.getElementById("cardName").textContent, rows: [...document.querySelectorAll("#cardDeps .dep")].slice(0, 3).map((d) => d.textContent.replace(/\s+/g, " ").trim()) }));
}
const depAnswers = await answered(page, "/api/departures");
check(deps.rows.length > 0 && depAnswers.some((a) => a.status === 200), `departures at ${deps.card || station?.name || "(no station found)"}: ${deps.rows.join(" | ")}`);
await page.click("#cardClose").catch(() => {});

// an address search: the address search answers while typing, through the layer and Photon
await page.click("#findBtn");
await page.fill("#findInput", "Mariahilfer Straße 120");
await waitFor(page, () => [...document.querySelectorAll("#findList [role=option]")].some((b) => /Mariahilfer/.test(b.textContent)), null, 30000, "search results");
const found = await page.evaluate(() => [...document.querySelectorAll("#findList [role=option]")].map((b) => b.textContent.replace(/\s+/g, " ").trim()).slice(0, 4));
const geo = await answered(page, "/api/geocode");
check(geo.some((a) => a.status === 200) && found.some((t) => /Mariahilfer/.test(t)), `search "Mariahilfer Straße 120": ${found.join(" | ")}`);

// a walking route from Stephansplatz to that address (Valhalla through the layer), then by Öffis (Wiener Linien)
await page.evaluate(() => window.__tv.setPos([16.3725, 48.2085]));
const pick = await page.evaluate(() => [...document.querySelectorAll("#findList [role=option]")].findIndex((b) => /Mariahilfer/.test(b.textContent)));
await page.click(`#findList li:nth-child(${pick + 1}) [role=option]`);
await page.click("#cardRoute");
await page.click('#tripModes [data-mode="fuss"]');
await waitFor(page, () => /min/.test(document.getElementById("tripDist").textContent), null, 30000, "the walking route");
const walk = await page.evaluate(() => document.getElementById("tripDist").textContent);
const routeAnswers = await answered(page, "/api/route");
check(routeAnswers.some((a) => a.status === 200 && /profile=foot/.test(a.query)) && /min/.test(walk), `walking route: ${walk}`);
await page.click('#tripModes [data-mode="oeffi"]');
await waitFor(page, () => !document.getElementById("tripLegs").hidden && document.getElementById("tripLegs").textContent.trim(), null, 30000, "the Öffi trip");
const trip = await page.evaluate(() => document.getElementById("tripLegs").textContent.replace(/\s+/g, " ").trim().slice(0, 120));
const tripAnswers = await answered(page, "/api/trip");
check(tripAnswers.some((a) => a.status === 200) && trip.length > 0, `Öffi trip: ${trip}`);

// a car route for navigation carries its speed limits: Valhalla's POST asked as a GET through /__up/
const car = await page.evaluate(() => fetch("/api/route?profile=car&steps=1&from=16.37250,48.20850&to=16.34900,48.19650").then((r) => r.json()));
check(Array.isArray(car.limits) && car.limits.length > 0, `car route with ${car.steps?.length} steps and speed limits ${JSON.stringify(car.limits?.slice(0, 4))}`);

// the layer itself refuses what worker.js may not ask: a host off the list, plain http, a POST other than Valhalla's,
// a Valhalla POST too long for a GET. None of them may leave the page
const refusals = await page.evaluate(async () => {
  const { fetch: up } = await import("/phone/layer.mjs");
  const tries = [["https://example.com/refused-host", {}], ["http://www.wienerlinien.at/refused-http", {}],
    ["https://photon.komoot.io/refused-post", { method: "POST", body: "{}" }],
    ["https://valhalla1.openstreetmap.de/refused-long", { method: "POST", body: JSON.stringify({ shape: "a".repeat(8000) }) }]];
  const out = [];
  for (const [u, init] of tries) out.push(await up(u, init).then((r) => `answered ${r.status}`, (e) => `refused: ${e.message}`));
  return out;
});
check(refusals.every((r) => r.startsWith("refused")) && !requests.some((u) => /refused-/.test(u)),
  `the layer refuses what worker.js may not ask, before it leaves the page: ${refusals.map((r) => r.replace(/^refused: tiny maps app: /, "")).join(" | ")}`);

await page.screenshot({ path: (process.env.SHOT_DIR || ".") + "/phone-wien.png" }).catch(() => {});
console.log("answered in the page:", JSON.stringify(await page.evaluate(() => window.__phone.answered.map((a) => `${a.path} ${a.status} ${a.ms}ms`))));
const toWorld = await page.evaluate(() => document.querySelector('a.city-link[href="/welt/"]') !== null);
check(toWorld, "the Wien page links the world at /welt/ in the app");

// 3. the world page: its links to Austria and the cities stay in the app, and its address search covers the planet
{
  const w = await context.newPage(); watch(w);
  await w.goto(`${base}/welt?test=1`, { waitUntil: "load" });
  await waitFor(w, () => window.__tv?.map?.loaded() && document.querySelectorAll("a.city-link").length > 0, null, 60000, "the world");
  const links = await w.evaluate(() => [...document.querySelectorAll("a.city-link")].map((a) => a.getAttribute("href")));
  const far = await w.evaluate(() => fetch("/api/geocode?q=Eiffelturm&lang=de").then((r) => r.json()).catch(() => []));
  check(links.includes("/wien") && links.includes("/") && far.some((x) => x.pos[0] < 9), `world page: links ${links.join(" ")}, "Eiffelturm" at ${JSON.stringify(far[0]?.pos)}`);
  await w.close();
}
await browser.close();

// what went over the network (the log sees the map's own worker too: its tile requests are in it)
check(requests.some((u) => /^https:\/\/tiles\.openfreemap\.org\/.+\.pbf/.test(u)), `the request log has the map worker's tile requests (${requests.filter((u) => /\.pbf/.test(u)).length})`);
const upHosts = [...new Set(requests.filter((u) => new URL(u).pathname.startsWith("/__up/")).map((u) => new URL(u).pathname.split("/")[2]))];
check(!requests.some(website) && !stopped.length, `no request to maps.nenaj.at or world.nenaj.at (${requests.length} requests, ${stopped.length} stopped${stopped.length ? ": " + stopped.slice(0, 3).join(" ") : ""})`);
check(!requests.some((u) => new URL(u).origin === new URL(base).origin && new URL(u).pathname.startsWith("/api/")), "no /api/ request left the page");
check(upHosts.length > 0 && upHosts.every((h) => app.upstream.hosts.includes(h)), `the page asked the services through /__up/ only on the list: ${upHosts.join(", ")}`);
if (serverLog) {
  const lines = readFileSync(serverLog, "utf8").split("\n").filter((l) => l.startsWith("up "));
  const hosts = new Set(lines.map((l) => l.split(" ")[2]));
  check([...hosts].every((h) => app.upstream.hosts.includes(h)), `the server asked only hosts on the list: ${[...hosts].join(", ")} (${lines.length} requests, statuses ${[...new Set(lines.map((l) => l.split(" ")[1]))].join(",")})`);
}
check(!errors.length, `no console errors${errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""}`);
console.log(failed.length ? `\n${failed.length} failed` : "\nall passed");
process.exit(failed.length ? 1 : 0);
