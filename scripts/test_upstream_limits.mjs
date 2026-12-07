// The limits towards the open services, for every visitor together (docs/upstream-limits.md). No network: the
// services and the relay are made up in this process, and everything asked of them is written down.
//   DENO_DIR=/tmp/deno deno run -A scripts/test_upstream_limits.mjs
// 1. The API relay (relay/api.mjs with worker.js in it, API_GATE=relay): a full queue for Nominatim is "busy" (429),
//    never a 502 that would send the map to the Worker; a 429 of a service pauses it for as long as it says, and its
//    load does not move onto another service; the Wiener Linien's "Abfragelimit erreicht" (316) counts as one; a
//    failing service is asked once more, a refusing one is not.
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

  // the Wiener Linien: a failing answer is asked once more; "Abfragelimit erreicht" is busy, not asked again
  n0 = asked.length;
  r = await ask("/api/live2?rbl=500"); await r.body?.cancel();
  ok(r.status === 502 && of("www.wienerlinien.at", n0).length === 2, "a failing service: asked once more, then 502", `(${r.status}, ${of("www.wienerlinien.at", n0).length} asked)`);
  n0 = asked.length;
  r = await ask("/api/live2?rbl=316");
  ok(r.status === 429 && (await r.json()).error === "busy", "messageCode 316: busy", `(${r.status})`);
  r = await ask("/api/live2?rbl=1,2"); await r.body?.cancel();
  ok(r.status === 429 && of("www.wienerlinien.at", n0).length === 1, "then the Wiener Linien rest: asked once in all, not retried", `(${of("www.wienerlinien.at", n0).length})`);
  relay.close();
}

console.log(fails ? `${fails} failed` : "all passed");
Deno.exit(fails ? 1 : 0);
