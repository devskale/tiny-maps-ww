// Keeps the map on the device: the page, its code and data, and the map tiles you have looked at.
// - the map pages (/, /wien, /graz ...): from the server first (a home-screen app opens on the newest version),
//   from the device when the server is slow or out of reach
// - code, data, fonts, icons (addresses carry a version): from the device, kept until a new version replaces them
// - map tiles from OpenFreeMap: from the device when there, else fetched and kept (the most recent 2000, about 100 MB)
// - /api/ (routes, departures, search): always live, never kept here
const VERSION = "20261204032002";
const DATA_VERSION = "bee677bc2d43";
// code changes with every deploy; data, pictures and voices only when their content does, so they keep their cache
const SHELL = `shell-${VERSION}`, FILES = `files-${VERSION}`, DATA = `data-${DATA_VERSION}`, TILES = "tiles-1";
const MAX_TILES = 2000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL && k !== FILES && k !== DATA && k !== TILES) await caches.delete(k);
  await self.clients.claim();
})()));

// the page: asked from the server first, so a home-screen app opens on the newest version; when the server takes
// longer than two seconds or there is no network, the kept copy shows. A shared place (?at=) is never kept.
async function page(req, e) {
  const cache = await caches.open(SHELL);
  const key = new URL(req.url); key.search = ""; key.hash = "";
  const shared = new URL(req.url).searchParams.has("at");
  const net = fetch(req).then(async (res) => {
    if (res.ok && res.type === "basic" && !shared) e.waitUntil(cache.put(key.href, res.clone()).catch(() => {}));
    return res;
  });
  const hit = shared ? null : await cache.match(key.href);
  if (!hit) return net;
  // an error from the server (a moment during a deploy, a hiccup, the day's limit of Worker requests reached) shows
  // the kept page, not the error; a redirect (/wien/ to /wien, the city pages are files) is followed
  const good = net.then((res) => (res.ok || res.type === "opaqueredirect" ? res : hit), () => hit);
  const late = new Promise((r) => setTimeout(() => r(hit), 2000));
  return Promise.race([good, late]);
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
    // the list of kept tiles is long: it is trimmed after every fiftieth new one, not after each
    e.waitUntil(cache.put(req, copy).then(() => (limit && ++puts % 50 === 0 ? trim(cache, limit) : null)).catch(() => {}));
  }
  return res;
}
let trimming = false, puts = 0;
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
    // the map pages: all Austria (/), every city (/wien, /graz ...) and the capitals with live Öffis (/helsinki ...)
    if (req.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html" || /^\/(wien|graz|linz|salzburg|innsbruck|klagenfurt|stpoelten|bregenz|eisenstadt|helsinki|oslo|london)\/?$/.test(url.pathname))) return e.respondWith(page(req, e));
    // only this deploy's own versions are kept: any other ?v= (an old page, a made-up address) goes to the network
    const v = url.searchParams.get("v");
    if (v && v !== VERSION && v !== DATA_VERSION) return;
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
