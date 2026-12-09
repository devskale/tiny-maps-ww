// Tests for the API relay (relay/api.mjs, docs/api-relay.md).
//
//   deno run -A scripts/test_api_relay.mjs [seconds]
//     The relay as its own process with the unit's permissions (only the services and its port), against a made-up
//     set of the services in this process: nothing is asked on the internet. Checks the origins, CORS, the per-address
//     limit, the cache, the spacing for Nominatim, one request for the same question at the same moment, the user
//     agent, the world's scope for world.nenaj.at, logs without search text; then a load test on cached answers
//     (requests a second, latency, the relay's memory). [seconds]: the load test's length (default 10).
//
//   deno run -A scripts/test_api_relay.mjs --compare <local server> <relay>
//     The same questions to the Worker's path (local/serve.mjs, which runs worker.js as on Cloudflare) and to a relay,
//     both against the real services: one question per interface each, compared answer by answer (the live ones by
//     their shape). Asks the services about 25 times in all.
const REPO = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const DENO = Deno.execPath();
const args = Deno.args;
let failed = 0;
const check = (ok, what, extra = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${extra ? " " + extra : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (args[0] === "--compare") {
  const [serve, relay] = args.slice(1);
  const Q = [
    ["geocode", "/api/geocode?q=Stephansplatz&vb=16.2,48.1,16.5,48.3&lang=de", "same"],
    ["geocode world", "/api/geocode?q=Alexanderplatz%20Berlin&lang=en&scope=world", "same"],
    ["reverse", "/api/reverse?lon=13.41300&lat=52.52190&scope=world", "same"],
    ["route car", "/api/route?profile=car&from=16.3725,48.2083&to=16.3800,48.2100", "same"],
    ["route foot", "/api/route?profile=foot&from=16.3725,48.2083&to=16.3700,48.2050", "same"],
    ["trip", "/api/trip?from=16.3725,48.2083&to=16.3400,48.1980", "shape"],
    ["departures", "/api/departures?diva=60200657", "shape"],
    ["stoerungen", "/api/stoerungen", "shape"],
    ["raeder", "/api/raeder", "shape"],
    ["baustellen", "/api/baustellen", "same"],
    ["fahrzeug", "/api/fahrzeug?rbl=640,1269", "shape"],
    ["live2", "/api/live2?rbl=640,1269,4603", "shape"],
    ["bad coordinates", "/api/route?from=1,2&to=3", "same"],
  ];
  const shape = (v) => Array.isArray(v) ? (v.length ? [shape(v[0])] : []) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : typeof v;
  const host = new URL(serve).host;
  for (const [name, path, how] of Q) {
    const a = await fetch(serve + path, { headers: { "Sec-Fetch-Site": "same-origin", Host: host } });
    const b = await fetch(relay + path, { headers: { Origin: "https://maps.nenaj.at" } });
    const [ta, tb] = [await a.text(), await b.text()];
    let same;
    try { const [ja, jb] = [JSON.parse(ta), JSON.parse(tb)]; same = how === "same" ? JSON.stringify(ja) === JSON.stringify(jb) : JSON.stringify(shape(ja)) === JSON.stringify(shape(jb)); }
    catch { same = ta === tb; }
    const pace = path.includes("live2") ? ` pace ${a.headers.get("X-Live-Every")}/${b.headers.get("X-Live-Every")}` : "";
    check(a.status === b.status && same, `${name}: Worker path ${a.status}, relay ${b.status}, ${how === "same" ? "same answer" : "same shape"}`, `(${ta.length} / ${tb.length} bytes${pace}, cache ${b.headers.get("Cache-Control")}, cors ${b.headers.get("Access-Control-Allow-Origin")})`);
  }
  Deno.exit(failed ? 1 : 0);
}

/* ---------- made-up services ---------- */
const asked = [];   // { host, path, query, ua, t }
const photonFeature = (name, lon, lat, extra = {}) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { name, street: "Stephansplatz", housenumber: "1", postcode: "1010", city: "Wien", country: "Österreich", countrycode: "AT", type: "house", ...extra } });
function encode6(line) {
  let out = "", plat = 0, plon = 0;
  const put = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [lon, lat] of line) { const a = Math.round(lat * 1e6), o = Math.round(lon * 1e6); put(a - plat); put(o - plon); plat = a; plon = o; }
  return out;
}
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
const fake = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen() {} }, async (req) => {
  const u = new URL(req.url), [, host, ...rest] = u.pathname.split("/"), path = "/" + rest.join("/");
  asked.push({ host, path, query: u.search, ua: req.headers.get("User-Agent") || "", t: Date.now() });
  const q = u.searchParams;
  if (host === "photon.komoot.io" && path === "/api/") {
    if ((q.get("q") || "").includes("nomi")) return json({}, 500);   // Photon down: Nominatim answers
    return json({ features: [photonFeature(q.get("q"), 16.3725, 48.2083, { bbox: q.get("bbox") })] });
  }
  if (host === "photon.komoot.io" && path === "/reverse") return json({ features: [photonFeature("", Number(q.get("lon")), Number(q.get("lat")))] });
  // our own address search (GEOCODER_URL): Photon's answer for /api and /reverse; "nomi..." makes it fail, so komoot's Photon is asked
  if (host === "geocoder" && path === "/api") {
    if ((q.get("q") || "").includes("nomi")) return json({ message: "error" }, 500);
    // (a place beyond the border: marked, the relay asks komoot for it)
    if ((q.get("q") || "").includes("Muenchen")) return new Response(JSON.stringify({ features: [photonFeature("own Muenchen", 11.57, 48.13)] }), { headers: { "Content-Type": "application/json", "X-Geocoder-Abroad": "1" } });
    return json({ features: [photonFeature(q.get("q"), 16.3725, 48.2083, { bbox: q.get("bbox") })] });
  }
  if (host === "geocoder" && path === "/reverse") return json({ features: [photonFeature("", Number(q.get("lon")), Number(q.get("lat")))] });
  if (host === "geocoder" && path === "/health") return json({ ok: true, index: { built: "test", entries: 1 }, ms: { p95: 1 } });
  if (host === "nominatim.openstreetmap.org") return json([{ name: q.get("q"), lon: "16.3725", lat: "48.2083", display_name: "x", address: { road: "Graben", house_number: "1", city: "Wien" } }]);
  if (host === "routing.openstreetmap.de") return json({ code: "Ok", routes: [{ distance: 812.4, duration: 95.2, geometry: { coordinates: [[16.3725, 48.2083], [16.375, 48.209], [16.38, 48.21]] },
    legs: [{ steps: [{ maneuver: { type: "depart", location: [16.3725, 48.2083] }, name: "Graben", distance: 400 }, { maneuver: { type: "arrive", location: [16.38, 48.21] }, name: "", distance: 0 }] }] }] });
  if (host === "valhalla1.openstreetmap.de" && path === "/route") return json({ trip: { legs: [{ shape: encode6([[16.3725, 48.2083], [16.371, 48.207], [16.37, 48.205]]), summary: { time: 300 },
    maneuvers: [{ type: 1, begin_shape_index: 0, street_names: ["Graben"] }, { type: 4, begin_shape_index: 2 }] }] } });
  if (host === "valhalla1.openstreetmap.de" && path === "/trace_attributes") return json({ edges: [{ length: 0.5, speed_limit: 50 }, { length: 0.3, speed_limit: 30 }] });
  if (host === "www.wienerlinien.at" && path === "/ogd_realtime/monitor") {
    if (q.getAll("stopId").includes("9999")) return json({ error: "down" }, 503);   // (a failing service, for the log)
    await sleep(300);   // (slow enough for two questions at the same moment to meet)
    const now = Date.now();
    return json({ data: { monitors: (q.has("diva") ? [q.get("diva")] : q.getAll("stopId")).map((id) => ({ locationStop: { properties: { attributes: { rbl: Number(id) } } },
      lines: [{ name: "U1", towards: "Leopoldau", type: "ptMetro", richtungsId: "1", departures: { departure: [{ departureTime: { countdown: 3, timePlanned: new Date(now + 120000).toISOString(), timeReal: new Date(now + 180000).toISOString() }, vehicle: { name: "U1", towards: "Leopoldau", richtungsId: "1" } }] } }] })) } });
  }
  if (host === "www.wienerlinien.at" && path === "/ogd_routing/XML_DM_REQUEST") return json({ departureList: [{ countdown: "4", servingLine: { symbol: "S7", name: "S-Bahn", direction: "Wolfsthal" } }] });
  if (host === "www.wienerlinien.at" && path === "/ogd_routing/XML_TRIP_REQUEST2") return json({ trips: [{ duration: "00:12", interchange: "0", legs: [{ mode: { type: "1", number: "U1", product: "U-Bahn", destination: "Leopoldau" },
    points: [{ name: "Stephansplatz", dateTime: { time: "10:00" } }, { name: "Karlsplatz", dateTime: { time: "10:02" } }], path: "16.37,48.20 16.36,48.19" }] }] });
  if (host === "www.wienerlinien.at" && path === "/ogd_realtime/trafficInfoList") return json({ data: { trafficInfos: [{ refTrafficInfoCategoryId: 2, relatedLines: ["U1"], title: "Störung", description: "Test" }] } });
  if (host === "gbfs.nextbike.net") {
    if (path.endsWith("station_information.json")) return json({ data: { stations: [{ station_id: "1", lon: 16.37, lat: 48.2, name: "Rathausplatz" }] } });
    if (path.endsWith("station_status.json")) return json({ data: { stations: [{ station_id: "1", num_bikes_available: 3, num_docks_available: 9, vehicle_types_available: [{ vehicle_type_id: "e", count: 1 }] }] } });
    return json({ data: { vehicle_types: [{ vehicle_type_id: "e", propulsion_type: "electric_assist" }] } });
  }
  if (host === "data.wien.gv.at") return json({ features: [{ properties: { BEHINDERUNGSART: "Sperre", BEZEICHNUNG: "Ring", PRESSETEXT: "Test", OBJEKT_ENDE: "2026-12-31" }, geometry: { type: "Point", coordinates: [16.37, 48.2] } }] });
  return new Response("unknown", { status: 404 });
});
const FAKE = `http://127.0.0.1:${fake.addr.port}`;
const HOSTS = ["www.wienerlinien.at", "routing.openstreetmap.de", "valhalla1.openstreetmap.de", "photon.komoot.io", "nominatim.openstreetmap.org", "gbfs.nextbike.net", "data.wien.gv.at"];

/* ---------- the relay, as the unit starts it ---------- */
const PORT = 20000 + Math.floor(Math.random() * 20000), RELAY = `http://127.0.0.1:${PORT}`;
const child = new Deno.Command(DENO, {
  args: ["run", "--no-prompt", `--allow-net=${HOSTS.join(",")},127.0.0.1:${PORT},127.0.0.1:${fake.addr.port}`, "--allow-env", `--allow-read=${REPO}`, `${REPO}/relay/api.mjs`],
  env: { API_PORT: String(PORT), API_TRUST_PROXY: "1", API_ALLOW_LOCAL: "1", API_PER_SEC: "10", API_PER_MIN: "300", LIVE_EVERY: "120", LIVE_FRESH: "25", DENO_NO_UPDATE_CHECK: "1",
    API_UPSTREAM_OVERRIDE: HOSTS.map((h) => `${h}=${FAKE}/${h}`).join(","), GEOCODER_URL: `${FAKE}/geocoder` },
  stdout: "piped", stderr: "piped",
}).spawn();
let logs = "";
(async () => { for await (const c of child.stderr.pipeThrough(new TextDecoderStream())) logs += c; })();
(async () => { for await (const c of child.stdout.pipeThrough(new TextDecoderStream())) logs += c; })();
for (let i = 0; i < 100 && !logs.includes("api relay on"); i++) await sleep(100);
check(logs.includes("api relay on"), "the relay starts with the unit's permissions", logs.trim().slice(0, 200));

let ipN = 0;
const ask = (path, { origin = "https://maps.nenaj.at", ip = `198.51.100.${(ipN++ % 250) + 1}`, method = "GET", headers = {} } = {}) =>
  fetch(RELAY + path, { method, headers: { ...(origin ? { Origin: origin } : {}), "CF-Connecting-IP": ip, ...headers } });

try {
  // origins
  let r = await ask("/api/stoerungen", { origin: "" }); await r.body?.cancel();
  check(r.status === 403, "no Origin: 403", `(${r.status})`);
  r = await ask("/api/stoerungen", { origin: "https://example.com" }); await r.body?.cancel();
  check(r.status === 403 && r.headers.get("Cache-Control") === "no-store", "another site: 403, not cached", `(${r.status})`);
  r = await ask("/api/stoerungen", { method: "OPTIONS", headers: { "Access-Control-Request-Method": "GET" } }); await r.body?.cancel();
  check(r.status === 204 && r.headers.get("Access-Control-Allow-Origin") === "*", "preflight from maps.nenaj.at: 204");
  r = await ask("/nothing"); await r.body?.cancel();
  check(r.status === 404, "a path outside /api/: 404");
  r = await ask("/api/stoerungen", { method: "POST" }); await r.body?.cancel();
  check(r.status === 405, "POST: 405");
  // the city of a visitor's connection is the Worker's alone (Cloudflare's request.cf): none here, even with a country
  r = await ask("/api/where", { headers: { "CF-IPCountry": "AT" } }); await r.body?.cancel();
  check(r.status === 404 && /no-store/.test(r.headers.get("Cache-Control") || ""), "/api/where: 404 on the relay, not cached", `(${r.status})`);

  // every interface
  const n0 = asked.length;
  const E = [
    ["/api/geocode?q=Stephansplatz&vb=16.2,48.1,16.5,48.3&lang=de", (j) => j[0]?.name === "Stephansplatz" && j[0].pos?.length === 2],
    ["/api/geocode?q=nomisearch&lang=de", (j) => j[0]?.name === "nomisearch"],
    ["/api/reverse?lon=13.41300&lat=52.52190&scope=world", (j) => j.street === "Stephansplatz" && j.nr === "1"],
    ["/api/route?profile=car&steps=1&from=16.3725,48.2083&to=16.3800,48.2100", (j) => j.metres === 812 && j.steps?.length === 2 && Array.isArray(j.limits)],
    ["/api/route?profile=foot&from=16.3725,48.2083&to=16.3700,48.2050", (j) => j.line?.length === 3 && j.metres > 0],
    ["/api/trip?from=16.3725,48.2083&to=16.3400,48.1980", (j) => j.trips?.[0]?.legs?.[0]?.line === "U1"],
    ["/api/departures?diva=60200657", (j) => j.lines?.some((l) => l.line === "U1") && j.lines.some((l) => l.line === "S7")],
    ["/api/stoerungen", (j) => j.lines?.[0]?.title === "Störung"],
    ["/api/raeder", (j) => j[0]?.[2] === "Rathausplatz" && j[0][5] === 1],
    ["/api/baustellen", (j) => j[0]?.where === "Ring"],
    ["/api/fahrzeug?rbl=640,1269", (j) => j.length === 2 && j[0].line === "U1"],
    ["/api/live2?rbl=640,1269,4603", (j) => j.length === 3 && j[0].length === 7],
  ];
  for (const [path, ok] of E) {
    const t0 = performance.now();
    const res = await ask(path), j = await res.json().catch(() => null);
    check(res.status === 200 && !!j && ok(j) && res.headers.get("Access-Control-Allow-Origin") === "*" && /max-age=\d+/.test(res.headers.get("Cache-Control") || ""),
      `${path.split("?")[0]} answers`, `(${res.status}, ${res.headers.get("Cache-Control")}, ${Math.round(performance.now() - t0)} ms)`);
    if (path.startsWith("/api/live2")) check(res.headers.get("X-Live-Every") === "120" && res.headers.get("X-Live-Fresh") === "25" && /X-Live-Every/.test(res.headers.get("Access-Control-Expose-Headers") || ""), "live2 tells the pace, readable cross-origin");
  }
  // the search in Austria: our own address search first, komoot's Photon not asked; it failing ("nomi..."): komoot
  const own = asked.slice(n0).filter((a) => a.host === "geocoder" && a.path === "/api");
  const kom = asked.slice(n0).filter((a) => a.host === "photon.komoot.io" && a.path === "/api/");
  check(own.some((a) => a.query.includes("Stephansplatz") && a.query.includes("bbox")) && !kom.some((a) => a.query.includes("Stephansplatz")),
    "a search in Austria: the own geocoder answers, komoot is not asked", `(${own.length} own, ${kom.length} komoot)`);
  check(own.some((a) => a.query.includes("nomisearch")) && kom.some((a) => a.query.includes("nomisearch")), "the own geocoder failing: komoot's Photon instead");
  // the user agent the services see: tiny maps and its source, never beginning with "tiny" (data.wien.gv.at)
  const uas = new Set(asked.slice(n0).map((a) => a.ua));
  check(uas.size === 1 && /^nenaj-maps-api\/1\.0 \(\+https:\/\/github\.com\/marselnenaj\/tiny-maps/.test([...uas][0]), "one user agent naming tiny maps for every service", JSON.stringify([...uas]));
  // the same questions again: from the cache, nothing asked
  const n1 = asked.length;
  for (const [path] of E) { const res = await ask(path); await res.body?.cancel(); }
  check(asked.length === n1, "the same questions again: all from the cache", `(${asked.length - n1} asked)`);

  // bad input: not cached by Cloudflare either
  r = await ask("/api/route?from=1,2&to=3"); await r.body?.cancel();
  check(r.status === 400 && r.headers.get("Cache-Control") === "no-store", "bad coordinates: 400, no-store");
  r = await ask("/api/geocode?q=ab"); await r.body?.cancel();
  check(r.status === 200 && r.headers.get("Cache-Control") === "no-store", "a search of two letters: [] and no-store");

  // world.nenaj.at's tabs search the world (no Austria box), maps.nenaj.at without scope=world only Austria
  const pa = asked.length;
  await (await ask("/api/geocode?q=Times%20Square&lang=en&scope=world", { origin: "https://world.nenaj.at" })).body?.cancel();
  await (await ask("/api/geocode?q=Graben%20Wien&lang=en", { origin: "https://world.nenaj.at" })).body?.cancel();
  // (searches go to the own geocoder, or to komoot while that counts as down after "nomisearch")
  const [w, m] = asked.slice(pa).filter((a) => a.host === "photon.komoot.io" || (a.host === "geocoder" && a.path === "/api"));
  check(w && !w.query.includes("bbox") && m && m.query.includes("bbox"), "scope=world asks the world (no bbox), without it Austria, whichever page asks (one answer per address)");
  // a service failing: one line, without the stop numbers
  for (let k = 0; k < 3; k++) { const x = await ask("/api/live2?rbl=9999", { ip: `192.0.2.${50 + k}` }); await x.body?.cancel(); check(k > 0 || x.status === 502, "a failing service: 502"); }
  await sleep(200);
  check(/a service failed for live3: status 503/.test(logs) && (logs.match(/a service failed for live3/g) || []).length === 1 && !/9999/.test(logs), "a failing service: one line in the log, without the stops");

  // Nominatim: one request a second for everyone together (three searches at once, from three addresses; Photon, which
  // fails for these first, takes one a second too: its queue empty first, so all three get their turn within 2.5 s)
  await sleep(1100);
  const pn = asked.length;
  await Promise.all(["nomione", "nomitwo", "nomithree"].map((q, i) => ask(`/api/geocode?q=${q}&lang=de`, { ip: `203.0.113.${i + 1}` }).then((x) => x.body?.cancel())));
  const nt = asked.slice(pn).filter((a) => a.host === "nominatim.openstreetmap.org").map((a) => a.t);
  const gaps = nt.slice(1).map((t, i) => t - nt[i]);
  check(nt.length === 3 && gaps.every((g) => g >= 990), "Nominatim at most once a second", `(gaps ${gaps.join(", ")} ms)`);

  // the same question at the same moment from five visitors: one request to the service
  const pc = asked.length;
  await Promise.all([1, 2, 3, 4, 5].map((i) => ask("/api/live2?rbl=7001,7002", { ip: `192.0.2.${i}` }).then((x) => x.body?.cancel())));
  const mon = asked.slice(pc).filter((a) => a.path === "/ogd_realtime/monitor").length;
  check(mon === 1, "five visitors, the same live times at once: one request", `(${mon})`);

  // one address asking too fast: 429 {"error":"busy"} (the page shows "busy", not the day's limit)
  const burst = await Promise.all(Array.from({ length: 15 }, () => ask("/api/stoerungen", { ip: "192.0.2.99" }).then(async (x) => [x.status, await x.text()])));
  const busy = burst.filter(([s, t]) => s === 429 && /"busy"/.test(t)).length;
  check(busy >= 4, "15 requests in a second from one address: the rest 429 busy", `(${busy} refused)`);

  // logs: no search text, no coordinates, no address
  check(!/Stephansplatz|nomi|Times|Graben|16\.37|198\.51|203\.0|192\.0|9999/.test(logs), "nothing of the visitors in the log", JSON.stringify(logs.trim().split("\n").slice(-3)));

  // a place beyond the border + worldwide search and reverse on the own geocoder (after the failures above the own geocoder counts as down for 30 s: wait for that)
  await sleep(31000);
  const pb = asked.length;
  const ab = await (await ask("/api/geocode?q=Muenchen&vb=12.9,47.7,13.1,47.9&lang=de")).json().catch(() => null);
  check(ab?.[0]?.name === "Muenchen" && asked.slice(pb).some((a) => a.host === "geocoder") && asked.slice(pb).some((a) => a.host === "photon.komoot.io" && a.query.includes("Muenchen")),
    "a place beyond the border: the own geocoder marks it, komoot answers", JSON.stringify(ab?.[0]?.name));
  const pw = asked.length;
  const aw = await (await ask("/api/geocode?q=Shibuya%20Tokyo&lang=en&scope=world")).json().catch(() => null);
  const ar = await (await ask("/api/reverse?lon=139.70160&lat=35.65950&scope=world")).json().catch(() => null);
  const ownW = asked.slice(pw).filter((a) => a.host === "geocoder");
  const komW = asked.slice(pw).filter((a) => a.host === "photon.komoot.io");
  check(aw?.[0]?.name === "Shibuya Tokyo" && ar?.street === "Stephansplatz" && ownW.some((a) => a.path === "/api" && !a.query.includes("bbox")) && ownW.some((a) => a.path === "/reverse") && komW.length === 0,
    "worldwide search and reverse go to the own geocoder, komoot is not asked", `(${ownW.length} own, ${komW.length} komoot)`);

  // health
  const nothing = await ask("/api/doesnotexist"); await nothing.body?.cancel();
  const h = await (await fetch(RELAY + "/health")).json();
  check(h.ok && h.cache.entries > 5 && h.upstream["nominatim.openstreetmap.org"]?.asked === 4 && h.paths.geocode > 0 && !("doesnotexist" in h.paths), "health: counts (known interfaces only)", JSON.stringify({ requests: h.requests, cache: h.cache.entries, hits: h.cache.hits, memory: h.memory }));
  check(h.geocoder?.answered >= 1 && h.geocoder.failed >= 1 && h.geocoder.toKomoot >= 1 && h.geocoder.last?.ok === true && h.geocoder.last.built === "test", "health: the own geocoder's counts and its index", JSON.stringify(h.geocoder));

  /* ---------- load: cached answers only ---------- */
  const secs = Number(args[0]) || 10, conc = 64;
  // cached answers of several interfaces (each has its own limit per address and minute in worker.js)
  const keys = [...Array.from({ length: 20 }, (_, i) => `/api/geocode?q=Ort${i}&lang=de`), ...Array.from({ length: 10 }, (_, i) => `/api/route?profile=car&from=16.37${i},48.2083&to=16.3800,48.2100`),
    "/api/baustellen", "/api/raeder", ...Array.from({ length: 10 }, (_, i) => `/api/reverse?lon=16.3${i}000&lat=48.20000`)];
  for (const [j, k] of keys.entries()) await (await ask(k, { ip: `10.200.${j}.1` })).body?.cancel();
  const before = asked.length, statuses = {}, lat = [];
  // (addresses from a pool of 4,000, each asking every interface in turn: past their limits per minute (the relay's and
  // worker.js's) the answer is a quick 429 busy, counted apart)
  let n = 0, i = 0;
  const end = performance.now() + secs * 1000;
  const memAt = [];
  const sampler = setInterval(async () => { try { memAt.push((await (await fetch(RELAY + "/health")).json()).memory.rssMB); } catch {} }, 1000);
  await Promise.all(Array.from({ length: conc }, async () => {
    while (performance.now() < end) {
      const k = keys[i % keys.length], ip = `10.${Math.floor(i / 250) % 16}.${i % 250}.1`; i++;
      const t0 = performance.now();
      const res = await ask(k, { ip });
      await res.arrayBuffer();
      lat.push(performance.now() - t0);
      statuses[res.status] = (statuses[res.status] || 0) + 1;
      n++;
    }
  }));
  clearInterval(sampler);
  lat.sort((a, b) => a - b);
  const pct = (p) => lat[Math.min(lat.length - 1, Math.floor(lat.length * p))].toFixed(1);
  const h2 = await (await fetch(RELAY + "/health")).json();
  console.log(`load: ${n} requests in ${secs} s, ${Math.round(n / secs)} a second, ${conc} at once; latency p50 ${pct(0.5)} ms, p99 ${pct(0.99)} ms; status ${JSON.stringify(statuses)}; relay memory ${Math.min(...memAt)}-${Math.max(...memAt, h2.memory.rssMB)} MB rss, heap ${h2.memory.heapMB} MB`);
  // (the relay's own look at whether the geocoder is up, now and then, is no question to a service)
  const askedDuring = asked.slice(before).filter((q) => !(q.host === "geocoder" && q.path === "/health")).length;
  check(askedDuring === 0, "the load test asked no service", `(${askedDuring})`);
  check(Object.keys(statuses).every((s) => s === "200" || s === "429") && statuses[200] > 0, "the load test's answers: cached 200s and 429s past the limits", `(${Math.round((statuses[200] || 0) / secs)} cached answers a second)`);
} finally {
  child.kill("SIGTERM");
  await child.status;
  await fake.shutdown();
}
console.log(failed ? `${failed} failed` : "all passed");
Deno.exit(failed ? 1 : 0);
