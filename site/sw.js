// Keeps the map on the device: the page, its code and data, and the map tiles you have looked at.
// - the map pages (/, /wien, /graz ...): from the server first (a home-screen app opens on the newest version),
//   from the device when the server is slow or out of reach
// - code, data, fonts, icons (addresses carry a version): from the device, kept until a new version replaces them
// - map tiles from OpenFreeMap: from the device when there, else fetched and kept (the most recent 2000, about 100 MB)
// - the Miniatur look's aerial photos (basemap.at and the City of Vienna, both on mapsneu.wien.gv.at) and, on the world
//   map, its satellite pictures (NASA's Blue Marble on gibs.earthdata.nasa.gov, EOX's Sentinel-2 cloudless 2016 on
//   tiles.maps.eox.at): the same, in a cache of their own (the most recent 4000, JPEGs of 12 to 25 KB: about 70 to 80
//   MB), so a view seen before and zooming back out come from the device; nothing fetched ahead (EOX's fair use). Only readable answers are kept (CORS, as the map asks for them: an opaque
//   one could not be drawn and would count as megabytes against the quota)
// - /api/ (routes, departures, search): always live, never kept here
const VERSION = "20261206015553";
const DATA_VERSION = "5f2e385c5e6c";
const VOICE_VERSION = "0";
// code changes with every deploy; data, pictures and voices only when their content does, so they keep their cache
// the voice models only when the models do (see VOICE_VERSION in scripts/stamp.py): new data or a pronunciation fix keeps them
const SHELL = `shell-${VERSION}`, FILES = `files-${VERSION}`, DATA = `data-${DATA_VERSION}`, VOICE = `voice-${VOICE_VERSION}`, TILES = "tiles-1", ORTHO = "ortho-1";
const MAX_TILES = 2000, MAX_ORTHO = 4000;
const NATIONAL_HOSTS = new Set(["wmtsod1.bayernwolke.de", "wmts.geo.admin.ch", "ags.cuzk.gov.cz", "geoservices.buergernetz.bz.it", "service.pdok.nl", "data.geopf.fr", "www.ign.es", "wmts1.geoportail.lu", "geo.api.vlaanderen.be", "geoservices-grid.irisnet.be", "tiles.maaamet.ee", "gdi.berlin.de", "isk.geobasis-bb.de", "geodienste.sachsen.de", "www.geoproxy.geoportal-th.de", "opendata.lgln.niedersachsen.de", "geo4.service24.rlp.de", "geodienste.bremen.de", "geodienste.hamburg.de", "www.wms.nrw.de", "basemap.nationalmap.gov", "cyberjapandata.gsi.go.jp", "mapas.ide.uy"]);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL && k !== FILES && k !== DATA && k !== VOICE && k !== TILES && k !== ORTHO) await caches.delete(k);
  await self.clients.claim();
  // (the kept tiles and photos back under their caps: see kept, the count of new ones lives only as long as this worker)
  for (const [name, limit] of [[TILES, MAX_TILES], [ORTHO, MAX_ORTHO]]) await trim(await caches.open(name), name, limit).catch(() => {});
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
// (readable: only answers that can be read are kept, see ORTHO)
async function kept(req, name, limit, e, readable = false) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (readable ? res.ok && res.type !== "opaque" : res.ok || res.type === "opaque") {
    const copy = res.clone();
    // the list of kept tiles is long: it is trimmed after every fiftieth new one, not after each (counted per cache),
    // and after the first one: the browser stops an idle service worker within a minute and the count starts again
    // with the next, so a visit of fewer than fifty new tiles at a time never reached a trim and the cache grew
    e.waitUntil(cache.put(req, copy).then(() => { if (!limit) return null; const n = (puts[name] = (puts[name] || 0) + 1); return n === 1 || n % 50 === 0 ? trim(cache, name, limit) : null; }).catch(() => {}));
  }
  return res;
}
// a voice model: kept under its address without the version (that follows the data), in the voice's own cache
async function voice(req, e) {
  const cache = await caches.open(VOICE);
  const key = new URL(req.url); key.search = "";
  const hit = await cache.match(key.href);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) e.waitUntil(cache.put(key.href, res.clone()).catch(() => {}));
  return res;
}
const trimming = new Set(), puts = {};
async function trim(cache, name, limit) {
  if (trimming.has(name)) return;
  trimming.add(name);
  try { const keys = await cache.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(k); } finally { trimming.delete(name); }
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
    // the map pages: the world (/), every city (/wien, /graz ...), the capitals (/helsinki ...) and the countries
    // (/deutschland ...), all of them one word at the top. Asked from the server first (see page), so "/" opens over the
    // country the visitor is in now, not the one of the last visit; an address that leads elsewhere (/welt, /germany)
    // is followed and not kept
    if (req.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html" || /^\/[a-z0-9-]+\/?$/.test(url.pathname))) return e.respondWith(page(req, e));
    // only this deploy's own versions are kept: any other ?v= (an old page, a made-up address) goes to the network
    const v = url.searchParams.get("v");
    if (v && v !== VERSION && v !== DATA_VERSION) return;
    if (url.searchParams.has("v") && /^\/tts\/.*\.(onnx|wasm|f32)$/.test(url.pathname)) return e.respondWith(voice(req, e));
    if (url.searchParams.has("v") && /^\/(data|underlay|tts)\//.test(url.pathname)) return e.respondWith(kept(req, DATA, 0, e));
    if (url.searchParams.has("v") || url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/icons/") || url.pathname === "/blips.svg")
      return e.respondWith(kept(req, FILES, 0, e));
    return;
  }
  if (url.hostname === "tiles.openfreemap.org") {
    if (/\/\d+\/\d+\/\d+\.pbf$/.test(url.pathname)) return e.respondWith(kept(req, TILES, MAX_TILES, e));
    if (url.pathname === "/planet") return e.respondWith(described(req, e));
  }
  if (url.hostname === "mapsneu.wien.gv.at" && /^\/(basemap\/bmaporthofoto30cm|wmts\/lb\/farbe)\/.*\/\d+\/\d+\/\d+\.jpe?g$/.test(url.pathname))
    return e.respondWith(kept(req, ORTHO, MAX_ORTHO, e, true));
  // (the countries' own aerial photos, see site/miniatur.mjs NATIONAL: every tile of theirs, WMS answers as well)
  if (NATIONAL_HOSTS.has(url.hostname) && req.method === "GET") return e.respondWith(kept(req, ORTHO, MAX_ORTHO, e, true));
  if ((url.hostname === "gibs.earthdata.nasa.gov" && /^\/wmts\/epsg3857\/best\/BlueMarble_NextGeneration\/.*\/\d+\/\d+\/\d+\.jpeg$/.test(url.pathname))
    || (url.hostname === "tiles.maps.eox.at" && /^\/wmts\/1\.0\.0\/s2cloudless_3857\/.*\/\d+\/\d+\/\d+\.jpg$/.test(url.pathname)))
    return e.respondWith(kept(req, ORTHO, MAX_ORTHO, e, true));
});
