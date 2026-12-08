// Austria's live data on the map (docs/live-at.md): GeoSphere's weather warnings, eHYD's river gauges, the public
// holidays of OpenHolidays. No network: the services and the relay are made up in this process.
//   DENO_DIR=/tmp/deno deno run -A scripts/test_live_at.mjs
// 1. worker.js: the areas turned from Austria Lambert (EPSG:31287) to WGS84 as PROJ does (reference pairs below,
//    made with proj4 and EPSG:31287's towgs84), warnings already over left out, the gauges as eHYD gives them, the
//    holidays nationwide only; each answer once for every map (cached), a failing service a 502, never cached.
// 2. The relay (relay/api.mjs): the three services spaced a second apart, one at a time, for everyone together.
// 3. The Worker on Cloudflare: an older relay that does not know an interface yet (404) does not leave the layer dark:
//    the Worker asks the service itself, and the relay stays first for everything else.
import { createApiRelay, upstreamFetch, memoryCache, SERVICES } from "../relay/api.mjs";

let fails = 0;
const ok = (cond, what, extra = "") => { console.log((cond ? "ok   " : "FAIL ") + what + (extra ? " " + extra : "")); if (!cond) fails++; };
const json = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json", ...headers } });
const asked = [];
const now = Math.round(Date.now() / 1000);
let failing = false;

// (one square area by Tulln in Austria Lambert, a warning over, one still to come)
const square = [[[[620000, 470000], [630000, 470000], [630000, 480000], [620000, 480000], [620000, 470000]]]];
async function service(u) {
  const url = new URL(u), host = url.hostname;
  asked.push({ host, path: url.pathname, query: url.search, t: Date.now() });
  if (failing) return json({ error: "down" }, 500);
  if (host === "warnungen.zamg.at") return new Response(JSON.stringify({ type: "FeatureCollection", features: [
    { type: "Feature", geometry: { type: "MultiPolygon", coordinates: square }, properties: { warnid: "w1", wtype: 4, wlevel: 2, start: now - 3600, end: now + 3600, gemeinden: ["31901"] } },
    { type: "Feature", geometry: { type: "MultiPolygon", coordinates: square }, properties: { warnid: "w2", wtype: 1, wlevel: 1, start: now - 7200, end: now - 60, gemeinden: ["31901"] } },
    { type: "Feature", geometry: { type: "MultiPolygon", coordinates: square }, properties: { warnid: "w3", wtype: 3, wlevel: 3, start: now + 86400, end: now + 90000, gemeinden: ["31901"] } },
    { type: "Feature", geometry: { type: "MultiPolygon", coordinates: square }, properties: { warnid: "w4", wtype: 9, wlevel: 1, start: now, end: now + 60 } },
  ] }), { headers: { "Content-Type": "text/html; charset=UTF-8" } });
  if (host === "gis.lfrz.gv.at") return json({ type: "FeatureCollection", features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [15.62455123, 48.20915456] }, properties: { hzbnr: 1, messstelle: "St. Pölten", wert: 12.3, einheit: "m³/s", zeitpunkt: "2026-12-08T20:30:00+01:00", hydrodienst: "Niederösterreich", gewaesser: "Traisen", parameter: "Q", gesamtcode: 410, internet: "https://www.noe.gv.at/wasserstand/#/de/Messstellen/Details/1" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [9.7, 47.4] }, properties: { hzbnr: 2, messstelle: "Rohr", wert: 138, einheit: "cm", zeitpunkt: "2026-12-08T20:30:00+01:00", hydrodienst: "VHP", gewaesser: "Gerlosbach", parameter: "W", gesamtcode: 320, internet: "javascript:alert(1)" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [12.0, 47.3] }, properties: { hzbnr: 3, messstelle: "Wald", wert: null, einheit: "", zeitpunkt: null, hydrodienst: "Salzburg AG", gewaesser: "Salzach", parameter: "Q", gesamtcode: 930, internet: "" } },
    { type: "Feature", geometry: null, properties: { hzbnr: 4 } },
  ] });
  if (host === "openholidaysapi.org") {
    const q = url.searchParams;
    if (q.get("countryIsoCode") !== "AT") return json([]);
    return json([
      { startDate: "2026-12-08", endDate: "2026-12-08", type: "Public", nationwide: true, temporalScope: "FullDay", name: [{ language: "DE", text: "Mariä Empfängnis" }] },
      { startDate: "2026-12-25", endDate: "2026-12-26", type: "Public", nationwide: true, temporalScope: "FullDay", name: [{ language: "DE", text: "Weihnachten" }] },
      { startDate: "2026-11-15", endDate: "2026-11-15", type: "Public", nationwide: false, subdivisions: [{ code: "AT-9" }], name: [{ language: "DE", text: "Leopold" }] },
    ]);
  }
  return new Response("unknown", { status: 404 });
}

/* ---------- 1. worker.js on its own (as on your own computer) ---------- */
const store = new Map();
const cache = {
  async match(r) { const e = store.get(r.url); return e && e.until > Date.now() ? new Response(e.body, e.init) : undefined; },
  async put(r, res) { const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1] || 0); if (age) store.set(r.url, { body: await res.text(), init: { status: res.status, headers: [...res.headers] }, until: Date.now() + age * 1000 }); },
};
Object.defineProperty(globalThis.caches, "default", { value: cache, configurable: true });
let relayMode = "none";
const relayAsked = [];
const fakeFetch = async (input, init) => {
  const u = new URL(input instanceof Request ? input.url : String(input));
  if (u.hostname === "relay.test") {
    relayAsked.push(u.pathname + u.search);
    // (an older relay: its worker.js does not know the new interfaces, its files answer 404)
    if (relayMode === "old" && /^\/api\/(warnungen|pegel|feiertage)$/.test(u.pathname)) return new Response("not here", { status: 404, headers: { "X-Api": "relay", "Cache-Control": "no-store" } });
    return json([{ name: "from the relay" }], 200, { "X-Api": "relay", "Cache-Control": "public, max-age=60" });
  }
  return service(u);
};
globalThis.fetch = fakeFetch;
const { default: worker } = await import("../worker.js?live-at");
const waits = [];
const ctx = { waitUntil(p) { waits.push(p); } };
let ipN = 0;
const askWorker = async (path, env = {}) => {
  const res = await worker.fetch(new Request("https://maps.nenaj.at" + path, { headers: { "Sec-Fetch-Site": "same-origin", "CF-Connecting-IP": `203.0.113.${++ipN}` } }), env, ctx);
  await Promise.all(waits.splice(0));
  return res;
};
{
  // the reprojection against PROJ (proj4 with "+proj=lcc +lat_0=47.5 +lon_0=13.3333333333333 +lat_1=49 +lat_2=46
  // +x_0=400000 +y_0=400000 +ellps=bessel +towgs84=577.326,90.129,463.919,5.137,1.474,5.297,2.4232")
  const REF = [[[570869, 461385], [15.62455, 48.02915]], [[585459, 434655], [15.80872, 47.78477]], [[183502, 410279], [10.45444, 47.5558]],
    [[640566, 472707], [16.56483, 48.10869]], [[400000, 400000], [13.33259, 47.49948]], [[120000, 300000], [9.68028, 46.54037]],
    [[700000, 500000], [17.38118, 48.32893]], [[300000, 350000], [12.01631, 47.04194]]];
  const f = globalThis[Symbol.for("tiny-maps.lambertToWgs")];
  const off = REF.map(([[x, y], [lon, lat]]) => { const [a, b] = f(x, y); return Math.hypot((a - lon) * 111320 * Math.cos((lat * Math.PI) / 180), (b - lat) * 110540); });
  ok(Math.max(...off) < 8, "Austria Lambert to WGS84 as PROJ, the datum shift included: within the rounding to 4 decimals", `(worst ${Math.max(...off).toFixed(1)} m)`);

  let n0 = asked.length;
  let r = await askWorker("/api/warnungen"), j = await r.json();
  ok(r.status === 200 && /max-age=600/.test(r.headers.get("Cache-Control")), "warnings: answered, kept ten minutes");
  ok(j.w.length === 2 && j.w.every((w) => w[3] > now) && j.w.map((w) => w[0]).join() === "4,3", "warnings already over and of unknown type left out, one to come kept", JSON.stringify(j.w.map((w) => w.slice(0, 4))));
  const ring = j.w[0][4][0][0];
  ok(ring.length === 5 && ring.every(([lon, lat]) => lon > 16.2 && lon < 16.5 && lat > 48.0 && lat < 48.2), "the area in longitude and latitude, by Tulln", JSON.stringify(ring[0]));
  r = await askWorker("/api/warnungen"); await r.body?.cancel();
  ok(asked.slice(n0).filter((a) => a.host === "warnungen.zamg.at").length === 1, "asked again: from the cache, GeoSphere asked once");

  r = await askWorker("/api/pegel"); j = await r.json();
  ok(r.status === 200 && /max-age=900/.test(r.headers.get("Cache-Control")) && j.length === 3, "gauges: three with a position, kept 15 minutes", `(${j.length})`);
  ok(JSON.stringify(j[0]) === JSON.stringify([15.62455, 48.20915, "St. Pölten", "Traisen", 12.3, "m³/s", "Q", 410, Date.parse("2026-12-08T20:30:00+01:00") / 1000, "Niederösterreich", "https://www.noe.gv.at/wasserstand/#/de/Messstellen/Details/1"]),
    "a gauge as eHYD gives it: name, river, value, unit, Q, status, time, service, its page", JSON.stringify(j[0]));
  ok(j[1][6] === "W" && j[1][10] === "", "a level in cm stays W; a link that is no https address is dropped");
  ok(j[2][4] === null && j[2][7] === 930 && j[2][8] === null, "a gauge without a reading: no value, no time, status 930");

  r = await askWorker("/api/feiertage?land=AT"); j = await r.json();
  ok(r.status === 200 && JSON.stringify(j.days) === JSON.stringify(["2026-12-08", "2026-12-25", "2026-12-26"]) && /max-age=86400/.test(r.headers.get("Cache-Control")),
    "holidays: nationwide only, a two-day one as both days, kept a day", JSON.stringify(j.days));
  const hq = new URLSearchParams(asked.findLast((a) => a.host === "openholidaysapi.org").query);
  const y = new Date().getUTCFullYear();
  ok(hq.get("validFrom") === `${y}-01-01` && hq.get("validTo") === `${y + 1}-12-31`, "this year's and next year's asked at once");
  r = await askWorker("/api/feiertage?land=DE"); await r.body?.cancel();
  ok(r.status === 400, "a country without a timetable of ours: 400, nothing asked");

  failing = true;
  store.clear();
  r = await askWorker("/api/pegel"); await r.body?.cancel();
  ok(r.status === 502 && !store.size, "a failing service: 502, and nothing kept");
  failing = false;
}

/* ---------- 2. the relay ---------- */
{
  const services = { ...SERVICES };
  ok(["warnungen.zamg.at", "gis.lfrz.gv.at", "openholidaysapi.org"].every((h) => services[h]?.gap >= 1000 && services[h]?.conc === 1), "the relay spaces all three a second apart, one at a time");
  const unit = await Deno.readTextFile(new URL("../relay/api-relay.service", import.meta.url));
  ok(["warnungen.zamg.at", "gis.lfrz.gv.at", "openholidaysapi.org"].every((h) => new RegExp(`--allow-net=[^ ]*${h.replace(/\./g, "\\.")}`).test(unit)), "the unit lets Deno reach the three hosts");
  const upstream = upstreamFetch({ realFetch: (u) => service(u), services, log() {} });
  const relay = createApiRelay({ fetch: upstream, cache: memoryCache(), origins: "https://maps.nenaj.at", log() {}, trustProxy: false });
  let n = 0;
  const ask = (path) => relay.handle(new Request("http://127.0.0.1" + path, { headers: { Origin: "https://maps.nenaj.at" } }), { remoteAddr: { hostname: `198.51.100.${++n}` } });
  const n0 = asked.length;
  const many = await Promise.all(Array.from({ length: 12 }, () => ask("/api/warnungen")));
  ok(many.every((x) => x.status === 200 && x.headers.get("Access-Control-Allow-Origin") === "*"), "twelve maps at once: all answered, with CORS");
  for (const x of many) await x.body?.cancel();
  const w = asked.slice(n0).filter((a) => a.host === "warnungen.zamg.at");
  ok(w.length <= 2, "GeoSphere asked once or twice for all twelve", `(${w.length})`);
  const p = await ask("/api/pegel"); await p.body?.cancel();
  const h = await ask("/api/feiertage?land=AT"); await h.body?.cancel();
  ok(p.status === 200 && h.status === 200, "gauges and holidays through the relay");
  relay.close();
}

/* ---------- 3. the Worker on Cloudflare, with an older relay ---------- */
{
  // (the relay above put its own fetch and cache in place for worker.js: back to the made-up ones)
  globalThis.fetch = fakeFetch;
  Object.defineProperty(globalThis.caches, "default", { value: cache, configurable: true });
  store.clear();
  const env = { API_GATE: "edge", API_RELAY: "https://relay.test", LIVE_EVERY: "120", LIVE_FRESH: "25" };
  relayMode = "old";
  let n0 = asked.length;
  let r = await askWorker("/api/warnungen", env), j = await r.json();
  ok(r.status === 200 && Array.isArray(j.w) && asked.slice(n0).some((a) => a.host === "warnungen.zamg.at"), "an older relay answers 404: the Worker asks GeoSphere itself");
  r = await askWorker("/api/stoerungen", env); j = await r.json();
  ok(j[0]?.name === "from the relay", "and the relay stays first for what it knows");
  relayMode = "new";
  store.clear();
  n0 = asked.length;
  r = await askWorker("/api/pegel", env); await r.body?.cancel();
  ok(relayAsked.at(-1) === "/api/pegel" && !asked.slice(n0).length, "a newer relay: asked first, no service asked from the Worker");
}

console.log(fails ? `${fails} failed` : "all passed");
Deno.exit(fails ? 1 : 0);
