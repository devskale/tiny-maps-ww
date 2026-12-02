// Keeps the map on the device: the page, its code and data, and the map tiles you have looked at.
// - the map pages (/, /wien, /graz ...): from the device at once; asked from the server again at most every hour,
//   so a returning visitor within the hour costs no Worker request and the map opens without a network
// - code, data, fonts, icons (addresses carry a version): from the device, kept until a new version replaces them
// - map tiles from OpenFreeMap: from the device when there, else fetched and kept (the most recent 2000, about 100 MB)
// - /api/ (routes, departures, search): always live, never kept here
const VERSION = "20261202180049";
const DATA_VERSION = "60e45d5da9df";
// code changes with every deploy; data, pictures and voices only when their content does, so they keep their cache
const SHELL = `shell-${VERSION}`, FILES = `files-${VERSION}`, DATA = `data-${DATA_VERSION}`, TILES = "tiles-1";
const PAGE_AGE = 3600 * 1000, MAX_TILES = 2000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL && k !== FILES && k !== DATA && k !== TILES) await caches.delete(k);
  await self.clients.claim();
})()));

// the page: from the device when kept; asked from the server only when missing or older than an hour (then in the
// background, the kept one shows at once). A shared place (?at=) is the page with another title: never kept.
async function page(req, e) {
  const cache = await caches.open(SHELL);
  const key = new URL(req.url); key.search = ""; key.hash = "";
  const shared = new URL(req.url).searchParams.has("at");
  const hit = shared ? null : await cache.match(key.href);
  const age = hit ? Date.now() - Number(hit.headers.get("x-kept") || 0) : Infinity;
  if (hit && age < PAGE_AGE) return hit;
  const refresh = fetch(req).then(async (res) => {
    if (res.ok && res.type === "basic" && !shared) {
      const body = await res.clone().blob(), headers = new Headers(res.headers);
      headers.set("x-kept", String(Date.now()));
      await cache.put(key.href, new Response(body, { status: res.status, headers }));
    }
    return res;
  });
  if (hit) { e.waitUntil(refresh.catch(() => {})); return hit; }
  return refresh;
}

// versioned files and tiles: from the device when there; else from the network, handed over at once and kept in
// the background (a failed write, such as a full quota on iOS, never fails the request)
async function kept(req, name, limit, e) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") {
    const copy = res.clone();
    e.waitUntil(cache.put(req, copy).then(() => (limit ? trim(cache, limit) : null)).catch(() => {}));
  }
  return res;
}
let trimming = false;
async function trim(cache, limit) {
  if (trimming) return;
  trimming = true;
  try { const keys = await cache.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(k); } finally { trimming = false; }
}

// the description of the tile set (which addresses the tiles have): served from the device, refreshed behind it,
// so the map also starts offline once the tiles are kept
async function described(req, e) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(req);
  const refresh = fetch(req).then((res) => { if (res.ok) e.waitUntil(cache.put(req, res.clone()).catch(() => {})); return res; });
  if (hit) { e.waitUntil(refresh.catch(() => {})); return hit; }
  return refresh;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // sound files go straight to the network: Safari asks for byte ranges there and gives up on a whole cached file
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/sfx/") || req.headers.has("range") || url.searchParams.has("test") || url.searchParams.has("fresh")) return;
    // the map pages: all Austria (/) and every city (/wien, /graz ...)
    if (req.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html" || /^\/(wien|graz|linz|salzburg|innsbruck|klagenfurt|stpoelten|bregenz|eisenstadt)\/?$/.test(url.pathname))) return e.respondWith(page(req, e));
    if (url.searchParams.has("v") && /^\/(data|underlay|tts)\//.test(url.pathname)) return e.respondWith(kept(req, DATA, 0, e));
    if (url.searchParams.has("v") || url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/icons/") || url.pathname === "/blips.svg")
      return e.respondWith(kept(req, FILES, 0, e));
    return;
  }
  if (url.hostname === "tiles.openfreemap.org") {
    if (/\/\d+\/\d+\/\d+\.pbf$/.test(url.pathname)) return e.respondWith(kept(req, TILES, MAX_TILES, e));
    if (url.pathname === "/planet") return e.respondWith(described(req, e));
  }
});
