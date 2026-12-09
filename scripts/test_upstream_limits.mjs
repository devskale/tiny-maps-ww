// The limits towards the open services, for every visitor together (docs/upstream-limits.md). No network: the
// services and the relay are made up in this process, and everything asked of them is written down.
//   DENO_DIR=/tmp/deno deno run -A scripts/test_upstream_limits.mjs
// 1. The API relay (relay/api.mjs with worker.js in it, API_GATE=relay): a full queue for Nominatim is "busy" (429),
//    never a 502 that would send the map to the Worker; a 429 of a service pauses it for as long as it says, and its
//    load does not move onto another service; the Wiener Linien's "Abfragelimit erreicht" (316) counts as one; a
//    stop platform that failed is not asked again within 20 s (their fair use: not more often than every 15 s).
// 2. The Worker on Cloudflare (MODE edge): every question to the relay first, whatever the relay answers is the
//    answer (also 429 and 502); the services only while the relay cannot be reached, then wide apart and never
//    Nominatim.
import { createApiRelay, upstreamFetch, memoryCache, SERVICES } from "../relay/api.mjs";

let fails = 0;
const ok = (cond, what, extra = "") => { console.log((cond ? "ok   " : "FAIL ") + what + (extra ? " " + extra : "")); if (!cond) fails++; };
const json = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json", ...headers } });
const asked = [];
const photonFeature = (name) => ({ geometry: { coordinates: [16.3725, 48.2083] }, properties: { name, street: "Graben", housenumber: "1", city: "Wien", postcode: "1010" } });

/* ---------- the made-up services ---------- */
async function service(u) {
  const url = new URL(u), q = url.searchParams, host = url.hostname;
  asked.push({ host, path: url.pathname, query: url.search, t: Date.now() });
  if (host === "photon.komoot.io") {
    const s = q.get("q") || "";
    if (s.startsWith("nomi")) return json({}, 500);                              // Photon failing: Nominatim's turn
    if (s.startsWith("limit")) return json({ message: "slow down" }, 429, { "Retry-After": "30" });
    return json({ features: [photonFeature(s)] });
  }
  if (host === "nominatim.openstreetmap.org") return json([{ name: q.get("q"), lon: "16.3725", lat: "48.2083", display_name: "x", address: { road: "Graben", house_number: "1", city: "Wien" } }]);
  if (host === "www.wienerlinien.at" && url.pathname === "/ogd_realtime/monitor") {
    const ids = q.getAll("stopId");
    if (ids.includes("500")) return json({ error: "down" }, 500);
    if (ids.includes("316")) return json({ message: { value: "Abfragelimit erreicht", messageCode: 316, serverTime: "x" } });
    return json({ data: { monitors: [] }, message: { value: "OK", messageCode: 1 } });
  }
  return new Response("unknown", { status: 404 });
}

/* ---------- 1. the relay ---------- */
{
  // (the search's own service spaced not at all here, so the queue in front of Nominatim is what is tested)
  const services = { ...SERVICES, "photon.komoot.io": { gap: 0, conc: 8, wait: 1000 } };
  const upstream = upstreamFetch({ realFetch: (u) => service(u), services, log() {} });
  const relay = createApiRelay({ fetch: upstream, cache: memoryCache(), origins: "https://maps.nenaj.at", log() {}, trustProxy: false });
  let ipN = 0;
  const ask = (path) => relay.handle(new Request("http://127.0.0.1" + path, { headers: { Origin: "https://maps.nenaj.at" } }), { remoteAddr: { hostname: `198.51.100.${++ipN}` } });
  const of = (host, from) => asked.slice(from).filter((a) => a.host === host);

  // a full queue for Nominatim: busy, not a failure
  let n0 = asked.length;
  const five = await Promise.all(["nomia", "nomib", "nomic", "nomid", "nomie"].map((q) => ask(`/api/geocode?q=${q}&lang=de`)));
  const st = five.map((r) => r.status).sort();
  const nt = of("nominatim.openstreetmap.org", n0).map((a) => a.t), gaps = nt.slice(1).map((t, i) => t - nt[i]);
  ok(st.filter((s) => s === 200).length === 3 && st.filter((s) => s === 429).length === 2 && !st.includes(502),
    "five searches on Enter while Photon fails: three found, two busy (429), none a 502", JSON.stringify(st));
  ok(nt.length === 3 && gaps.every((g) => g >= 1090), "Nominatim asked at most once in 1.1 s", `(gaps ${gaps.join(", ")} ms)`);
  const body = await five.find((r) => r.status === 429).json();
  ok(body.error === "busy" && five.find((r) => r.status === 429).headers.get("Cache-Control") === "no-store", "busy says so, and is not cached");

  // Photon asks us to wait: busy at once, Photon not asked again meanwhile, and Nominatim not asked in its place
  n0 = asked.length;
  let r = await ask("/api/geocode?q=limitone&lang=de");
  ok(r.status === 429 && (await r.json()).error === "busy", "Photon's 429: the visitor gets 429 busy");
  r = await ask("/api/geocode?q=another&lang=de"); await r.body?.cancel();
  ok(r.status === 429, "another search right after: busy too", `(${r.status})`);
  ok(of("photon.komoot.io", n0).length === 1, "Photon asked once in all while it asked us to wait", `(${of("photon.komoot.io", n0).length})`);
  ok(of("nominatim.openstreetmap.org", n0).length === 0, "its load did not move onto Nominatim");
  ok(upstream.counts["photon.komoot.io"]?.paused === 1, "the pause is counted for /health");

  // the Wiener Linien: a failing answer is not asked again at once (no stop more often than every 20 s, worker.js
  // wlStops); "Abfragelimit erreicht" is busy, not asked again
  n0 = asked.length;
  r = await ask("/api/live2?rbl=500"); await r.body?.cancel();
  ok(r.status === 502 && of("www.wienerlinien.at", n0).length === 1, "a failing service: 502, asked once", `(${r.status}, ${of("www.wienerlinien.at", n0).length} asked)`);
  r = await ask("/api/live2?rbl=500,501"); await r.body?.cancel();
  ok(of("www.wienerlinien.at", n0).length === 2 && asked[asked.length - 1].query === "?stopId=501", "its stop is not asked again within 20 s, a new one is, alone", `(${asked[asked.length - 1].query})`);
  n0 = asked.length;
  r = await ask("/api/live2?rbl=316");
  ok(r.status === 429 && (await r.json()).error === "busy", "messageCode 316: busy", `(${r.status})`);
  r = await ask("/api/live2?rbl=1,2"); await r.body?.cancel();
  ok(r.status === 429 && of("www.wienerlinien.at", n0).length === 1, "then the Wiener Linien rest: asked once in all, not retried", `(${of("www.wienerlinien.at", n0).length})`);
  relay.close();
}

/* ---------- 2. the Worker on Cloudflare ---------- */
{
  const store = new Map();
  const cache = {
    async match(r) { const e = store.get(r.url); return e && e.until > Date.now() ? new Response(e.body, e.init) : undefined; },
    async put(r, res) { const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1] || 0); if (age) store.set(r.url, { body: await res.text(), init: { status: res.status, headers: [...res.headers] }, until: Date.now() + age * 1000 }); },
  };
  Object.defineProperty(globalThis.caches, "default", { value: cache, configurable: true });
  let relayMode = "up";
  const relayAsked = [];
  globalThis.fetch = async (input, init) => {
    const u = new URL(input instanceof Request ? input.url : String(input));
    if (u.hostname === "relay.test") {
      relayAsked.push({ path: u.pathname + u.search, origin: new Headers(init?.headers).get("Origin") });
      if (relayMode === "gone") throw new TypeError("connection refused");
      if (relayMode === "tunnel") return new Response("<html>error 1033</html>", { status: 530 });
      if (relayMode === "busy") return json({ error: "busy" }, 429, { "X-Api": "relay", "Cache-Control": "no-store", "Retry-After": "10" });
      if (relayMode === "502") return json([], 502, { "X-Api": "relay", "Cache-Control": "no-store" });
      if (u.pathname === "/api/live2") return json([], 200, { "X-Api": "relay", "Cache-Control": "public, max-age=20", "X-Live-Every": "60", "X-Live-Fresh": "10" });
      return json([{ name: "from the relay", pos: [16.37, 48.2] }], 200, { "X-Api": "relay", "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" });
    }
    return service(u);
  };
  const { default: worker } = await import("../worker.js?edge");
  const env = { API_GATE: "edge", API_RELAY: "https://relay.test", LIVE_EVERY: "120", LIVE_FRESH: "25" };
  const waits = [];
  const ctx = { waitUntil(p) { waits.push(p); } };
  let ipN = 0;
  const ask = async (path) => {
    const res = await worker.fetch(new Request("https://maps.nenaj.at" + path, { headers: { "Sec-Fetch-Site": "same-origin", "CF-Connecting-IP": `203.0.113.${++ipN}` } }), env, ctx);
    await Promise.all(waits.splice(0));
    return res;
  };
  const direct = (from) => asked.slice(from);

  let n0 = asked.length;
  let r = await ask("/api/geocode?q=Graben&lang=de");
  let j = await r.json();
  ok(r.status === 200 && j[0]?.name === "from the relay" && direct(n0).length === 0, "a question goes to the relay, no service asked from the Worker");
  ok(relayAsked[0]?.origin === "https://maps.nenaj.at" && !r.headers.get("Access-Control-Allow-Origin"), "asked as the map, its CORS header not passed on");
  r = await ask("/api/geocode?q=Graben&lang=de"); await r.body?.cancel();
  ok(relayAsked.length === 1, "the same question again: from this data centre's cache");
  // the live times from the relay carry the Worker's own pace (wrangler.jsonc), not the relay's
  r = await ask("/api/live2?rbl=1,2"); await r.body?.cancel();
  ok(r.status === 200 && r.headers.get("X-Live-Every") === "120" && r.headers.get("X-Live-Fresh") === "25", "live times through the relay: the Worker's pace", `(${r.headers.get("X-Live-Every")}/${r.headers.get("X-Live-Fresh")})`);
  // world.nenaj.at's tabs: the relay hears scope=world
  await (await worker.fetch(new Request("https://world.nenaj.at/api/geocode?q=Times&lang=en", { headers: { "Sec-Fetch-Site": "same-origin" } }), env, ctx)).body?.cancel();
  ok(/scope=world/.test(relayAsked.at(-1).path), "a question from world.nenaj.at reaches the relay with scope=world", relayAsked.at(-1).path);

  relayMode = "busy";
  r = await ask("/api/geocode?q=Stephansplatz&lang=de"); await r.body?.cancel();
  ok(r.status === 429 && direct(n0).length === 0, "the relay says busy: busy, the services are not asked instead", `(${r.status})`);
  relayMode = "502";
  r = await ask("/api/geocode?q=Karlsplatz&lang=de"); await r.body?.cancel();
  ok(r.status === 502 && direct(n0).length === 0, "the relay's service fails: that answer, the services are not asked instead", `(${r.status})`);

  // the tunnel's own error page: the relay cannot be reached; the Worker asks Photon itself, and not the relay for a minute
  relayMode = "tunnel";
  const rk = relayAsked.length;
  r = await ask("/api/geocode?q=Schwedenplatz&lang=de"); j = await r.json();
  ok(r.status === 200 && j[0]?.name === "Schwedenplatz" && direct(n0).some((a) => a.host === "photon.komoot.io"), "the relay unreachable (tunnel error): Photon asked from the Worker");
  relayMode = "gone";
  n0 = asked.length;
  r = await ask("/api/geocode?q=nomisearch&lang=de"); await r.body?.cancel();
  ok(r.status === 429 && !direct(n0).some((a) => a.host === "nominatim.openstreetmap.org"), "Photon failing on the Worker: busy, never Nominatim from Cloudflare", `(${r.status})`);
  ok(relayAsked.length === rk + 1, "the relay not asked again within the minute", `(${relayAsked.length - rk})`);

  // asking Photon itself: a second apart at least, a queue of more than 2.5 s is busy
  n0 = asked.length;
  const many = await Promise.all(["Aa", "Bb", "Cc", "Dd", "Ee"].map((q) => ask(`/api/geocode?q=${q}rstrasse&lang=de`)));
  const pt = direct(n0).filter((a) => a.host === "photon.komoot.io").map((a) => a.t), pg = pt.slice(1).map((t, i) => t - pt[i]);
  const ms = many.map((x) => x.status);
  ok(pg.every((g) => g >= 990) && ms.includes(429) && !ms.includes(502), "Photon from the Worker: a second apart, the rest busy", `(gaps ${pg.join(", ")} ms, ${JSON.stringify(ms)})`);
  for (const x of many) await x.body?.cancel();
}

console.log(fails ? `${fails} failed` : "all passed");
Deno.exit(fails ? 1 : 0);
