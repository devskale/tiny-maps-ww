// tiny maps: the real world as an open-world game map. MapLibre GL, OpenFreeMap vector tiles (OpenMapTiles schema),
// blips from OpenStreetMap, Bezirke from Stadt Wien, routes over an OSM street graph.
import * as maplibregl from "./maplibre-gl.mjs?v=20261211200638";
import { LANG, LANGS, LOCALE, RTL, HAS_VOICE, NAME_KEYS, nav as navText, voiceText as vt, voiceCount, continent, t as tr, catLabel, catEn, cuisineText, placeName, translatePage } from "./i18n.js?v=20261211200638";
import { ICONS, BADGES, CAT_ICON, TINTS } from "./icons.js?v=20261211200638";
import { SHEET_EASE, sheetPhone, sheetStill, sheetMs, makeSheet, sheets } from "./sheet.mjs?v=20261211200638";
const V = "20261211200638"; // build stamp, set by scripts/stamp.py so a new deploy never mixes with cached code
// data, pictures, sounds and voices carry their own version (a hash of their content): a deploy that only changes
// code leaves them in every cache
const DV = "51288afd5d7c";
// this device was here before this visit (a service worker from an earlier visit, or a setting of the map): what's new
// after an update is never shown on a first visit (site/neu.mjs). Read before the page writes anything of its own
const BEEN_HERE = (() => { try { return !!navigator.serviceWorker?.controller || Object.keys(localStorage).some((k) => k.startsWith("tv-")); } catch { return false; } })();
// The time now, as the server has it (milliseconds since 1970): every "what time is it" of the map (the timetables'
// clock, the live readings' moment, opening hours, the trip planner's now) goes through here. A device whose clock is
// off (by an hour, or by minutes) matched the Wiener Linien real times against the wrong moment and drew no vehicles.
// The difference is measured at the start and every half hour from the Date header of a request no cache answers (a
// HEAD of a static file: no Worker request, and the service worker only handles GET), and used only past 30 s, so a
// device whose clock is right keeps its own (nowMs.off 0). How long something took (timeouts, a reading's age) stays
// on Date.now(). (A function declaration with its state on itself: callable from any start-up code)
function nowMs() { return Date.now() + (nowMs.off || 0); }
async function syncClock() {
  try {
    const t0 = Date.now(), r = await fetch("/favicon.svg", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout?.(4000) });
    const t1 = Date.now(), at = Date.parse(r.headers.get("date") || "");
    // (the header counts whole seconds: its middle, against the middle of the request)
    if (Number.isFinite(at) && t1 - t0 < 4000) { const off = at + 500 - (t0 + t1) / 2; nowMs.off = Math.abs(off) > 30000 ? Math.round(off) : 0; }
  } catch {}
}
// (the vehicles and trains wait for the first measurement before they start, at most 4 s)
nowMs.ready = Promise.race([syncClock(), new Promise((done) => setTimeout(done, 4000))]);
setInterval(syncClock, 30 * 60000);
if (new URLSearchParams(location.search).has("test")) window.__nowMsOff = () => nowMs.off || 0;

const TILES = "https://tiles.openfreemap.org/planet";
const IN_APP = navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
// the status bar test page (maps.nenaj.at/pwa-test, scripts/pages.py) keeps its address, so its home-screen app reopens there
const TEST_PAGE = location.pathname === "/pwa-test";
// inside the Android and iOS apps (docs/apps.md): the page comes from the app, its /api/ requests are answered in the
// page (local/phone/layer.mjs), and every map lives on the app's one address, as on maps.nenaj.at
const PHONE_APP = document.documentElement.dataset.app === "phone";
// MapLibre looks for its worker next to its own file only on http and https: inside the iOS app the page comes
// through a scheme of the app's own, so it is told where the worker is
if (!/^https?:$/.test(location.protocol)) maplibregl.setWorkerUrl(new URL(`./maplibre-gl-worker.mjs?v=${V}`, import.meta.url).href);
// One app on one address, maps.nenaj.at: the whole world (/, opening over the visitor's country), every Austrian city
// (/wien, /graz ...) and the capitals with live Öffis (/helsinki ...), with one list of favourites and one set of
// settings. The world's former addresses, maps.nenaj.at/welt and world.nenaj.at, lead to / (world.nenaj.at hands
// over, site/move.js). The cities change in the page (enterCity); the world is a page of its own on the same address
// (another map style: a globe).
// (run on your own computer, local/serve.mjs names its addresses on the page: OLD_WORLD is its second port)
const OLD_WORLD = document.documentElement.dataset.world || "https://world.nenaj.at";
const cityUrl = (c, hash = "") => (c.mode === "world" ? "/" : c.mode === "tiles" ? "/oesterreich" : `/${c.slug}`) + hash;
// which map: the page says so (data-city), else the path (maps.nenaj.at/linz), else the world
// (FEEDS: the cities whose public transport moves on the map, with their timetable and real-time sources,
// site/data/feeds.json; the capitals among them are the world page opening on the city, maps.nenaj.at/helsinki)
// the world's countries, asked for at once when the page names its visitor's country (the Worker adds it on
// maps.nenaj.at/, see "where the world map starts" below): the map is made fitted to that country
const COUNTRY_LIST = document.documentElement.dataset.country ? fetch(`/data/welt/laender.json?v=${DV}`).then((r) => r.json()).catch(() => []) : null;
const [CITIES, FEEDS] = await Promise.all([fetch(`/data/cities.json?v=${DV}`).then((r) => r.json()), fetch(`/data/feeds.json?v=${DV}`).then((r) => r.json()).catch(() => ({}))]);
const CITY = CITIES[document.documentElement.dataset.city]
  || CITIES[location.pathname.match(/^\/([a-z]+)\/?$/)?.[1]] || CITIES.welt;
// a capital's page (maps.nenaj.at/london, /rom): the world page opening over the city. One with live Öffis has its
// view in feeds.json; any other capital names its place and German name in the page (data-at, data-name: scripts/pages.py)
const FOCUS = (() => {
  const el = document.documentElement, id = el.dataset.focus;
  if (!id || CITY.mode !== "world") return null;
  if (FEEDS[id]?.page === "world") return { slug: id, ...FEEDS[id] };
  const at = (el.dataset.at || "").split(",").map(Number);
  return at.length === 2 && at.every(Number.isFinite) ? { slug: id, name: el.dataset.name || id, start: at, zoom: 12.5, cap: true } : null;
})();
// place names in the page's language where they have one (Vienna, Vienne, ウィーン); the rest follows the language tables
if (LANG !== "de") for (const c of Object.values(CITIES)) c.name = placeName(c.name);
// (also in German: the world's pages are written with an English title for link previews, "World, Map")
document.title = `${FOCUS ? placeName(FOCUS.name) : CITY.name}, ${tr("Karte")} – Wiener Wohnen Hausbetreuung`;
translatePage();
document.documentElement.lang = LANG === "de" ? "de-AT" : LANG;
// the page itself never scrolls: if focus or a script moves it anyway, it goes straight back
{ const app = document.getElementById("app"); app.addEventListener("scroll", () => { app.scrollTop = 0; app.scrollLeft = 0; }); }
// right-to-left languages: each text runs from the right, the map's panels keep their places
if (RTL) document.body.dir = "auto";
{ // the language, chosen in the settings: every language under its own name; the choice lives in the address
  const sel = document.getElementById("langSelect");
  for (const [code, name] of LANGS) sel.append(Object.assign(document.createElement("option"), { value: code, textContent: name, lang: code, selected: code === LANG }));
  sel.addEventListener("change", () => { try { localStorage.setItem("tv-lang", sel.value); } catch {} const u = new URL(location.href); u.searchParams.set("lang", sel.value); location.href = u.toString(); });
  // the legal pages in English for every language but German
  if (LANG !== "de") {
    for (const l of document.querySelectorAll('a[href="/datenschutz"]')) l.href = "/privacy";
    for (const l of document.querySelectorAll('a[href="/impressum"]')) l.href = "/legal";
  }
}
document.getElementById("navVoice").dataset.loading = tr("Stimme lädt");
document.getElementById("navVoice").dataset.error = tr("Nochmal versuchen");
// spoken directions exist in German and English; other languages show the moves only
if (!HAS_VOICE) document.getElementById("navVoice").hidden = true;
// a page kept on this device from an older deploy can show another map than the address names (maps.nenaj.at/
// showing Austria from before the world moved there): then throw away what is kept here and load fresh, once
// (the apps keep no page that way)
if (!PHONE_APP) {
  const sub = location.hostname.split(".")[0], path = location.pathname.match(/^\/([a-z]+)\/?$/)?.[1];
  // (the world at "/" and the capitals are world pages: data-city "welt")
  // (not on the status bar test page, maps.nenaj.at/pwa-test: the Wien page at an address that names no map)
  const expected = sub === "maps" && !TEST_PAGE ? (CITIES[path] && !CITIES[path].mode ? path : "welt") : null;
  // (twice at most: the first reload can still be answered by the old service worker, which keeps the page it controls
  // even after it is unregistered and knows nothing of "fresh"; by the second it is gone. Never more, so never a loop)
  const tries = Number(new URLSearchParams(location.search).get("fresh") || 0);
  if (expected && expected !== document.documentElement.dataset.city && tries < 2) {
    (async () => {
      try { for (const r of (await navigator.serviceWorker?.getRegistrations()) || []) await r.unregister(); } catch {}
      try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
      const u = new URL(location.href); u.searchParams.set("fresh", String(tries + 1)); location.replace(u.toString());
    })();
  }
}
// The move from world.nenaj.at (site/move.js): the settings kept there fill what is not set here yet, before anything
// reads them (the favourites follow once the map is up, see "the move from world.nenaj.at" below). Only when the visit
// really comes from that page: a link from anyone else with these parts brings no settings, and its favourites are
// asked about as any favourites link's are.
// (the ground and facades module, see "ground and facades close up" below: declared here, before any code that the
// starting page runs can reach it)
let boden = null, bodenLoading = false, bimRails = false;
let nearRails = null;   // (the rails from the cab, see railsNear)
// (Entdeckt, site/explored.mjs: the module once it is loaded, see "Entdeckt" below; every position the map gets is
// handed to it through exploredFix, so it never needs a GPS of its own)
let exploredMod = null;
function exploredFix(pos) { exploredMod?.then((m) => m?.fromMap(pos)); }
// (Realistisch automatically gets procedural architectural facades from boden.mjs without vector road overlays;
// Spiel and Miniatur load full ground+facades when the user enables tv-boden; the 5 drawn styles stay pure vector)
function bodenOn() {
  const l = localStorage.getItem("tv-look") || "spiel";
  return l === "real" || (localStorage.getItem("tv-boden") === "on" && (l === "spiel" || l === "mini"));
}
// (asked before the looks' list below is made: by the setting's own word)
function bodenApply() { if (bodenOn()) boden?.apply(); }
const SETTING_KEYS = ["tv-cool", "tv-lang", "tv-look", "tv-voice", "tv-voice-pick", "tv-voice-rate", "tv-chime", "tv-veh", "tv-blitzer", "tv-radar", "tv-boden", "tv-bkm", "tv-air", "tv-names", "tv-text", "tv-fps", "tv-orbit", "tv-favs", "tv-keys", "tv-charge", "tv-nav-ok", "tv-events", "tv-gb", "tv-legend-more"];
// (its parts: umzug, wfav= the favourites as a favourites link packs them, wset= the settings; ?von=world, see
// site/move.js, only keeps the address apart from the one browsers may still redirect, and goes at once)
const MOVED_IN = (() => {
  const q = location.search.slice(1).split("&").filter((x) => x && !/^von(=|$)/.test(x)), search = q.length ? "?" + q.join("&") : "";
  const parts = location.hash.slice(1).split("&");
  if (!parts.includes("umzug")) {
    if (search !== location.search) history.replaceState(history.state, "", location.pathname + search + location.hash);
    return false;
  }
  let ok = false;
  try { ok = new URL(document.referrer).origin === new URL(OLD_WORLD).origin; } catch {}
  const set = parts.find((x) => x.startsWith("wset="));
  if (ok && set) {
    try {
      const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(set.slice(5).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
      for (const k of SETTING_KEYS) if (typeof o?.[k] === "string" && o[k].length <= 2000 && localStorage.getItem(k) === null) localStorage.setItem(k, o[k]);
    } catch {}
  }
  const rest = parts.filter((x) => !x.startsWith("wset=") && (ok || x !== "umzug"));
  history.replaceState(history.state, "", location.pathname + search + (rest.length ? "#" + rest.join("&") : ""));
  return ok;
})();
// the city whose own data (districts, lines, street graph) is loaded: on a city page that city, on maps.nenaj.at the
// one you fly into (no page change, see enterCity)
let AC = CITY.mode ? null : CITY;
// the timetable of the capital whose Öffis run on the map, kept for its stops' departures where it has them (feeds.json
// "deps": Zagreb, Krefeld; see capitalVehicles and capitalDepartures)
let capTT = null;
const OG = ["==", ["get", "og"], 1];
// the U-Bahn's coloured line; close up the track takes its place, all along the line
// the coloured U-Bahn lines come in with the U-Bahn blips (zoom 10.5), not on the map of all Austria or the world
const UBAHN_OPACITY = ["interpolate", ["linear"], ["zoom"], 9.8, 0, 10.5, .85, 16, .85, 16.8, ["case", OG, 0, .5]];
const D = (name) => `/data/${(AC || CITY).slug}/${name}.json?v=${DV}`;
const START = FOCUS?.start || CITY.start;
const FLAT = CITY.mode === "tiles" || CITY.mode === "world";
// phones land flat, seen from above (3D houses come with the 3D button): a tilted city with every house is the
// heaviest picture there is, and a phone should get the map fast
// (a capital's page opens on the city as a city page does, tilted on a large screen)
const HOME = { center: START, zoom: innerWidth < 640 ? (FOCUS || CITY).zoom - 1 : (FOCUS || CITY).zoom, pitch: (FLAT && !FOCUS) || innerWidth < 640 ? 0 : 56, bearing: (FLAT && !FOCUS) || innerWidth < 640 ? 0 : -22 };
const AT_BOX = [[9.53, 46.37], [17.16, 49.02]];
const fitPad = () => (innerWidth <= 640 ? { top: 70, bottom: 170, left: 14, right: 14 } : { top: 60, bottom: 150, left: 60, right: 60 });
// one map for all of Austria: every page may roam the whole country, it only starts in its own city
// a generous frame of sea around Austria, so a tall phone screen can show the whole island
const TILE_MODE = CITY.mode === "tiles"; // all of Austria as an island (its former page; the world's country pages now)
// only Austria's own map ends at the border, as a game map does (sea around it, no tiles beyond); a city's page (/wien,
// /linz ...) lies in the world around it, as the world map shows it
const ISLE = TILE_MODE;
const BOUNDS = ISLE ? [[5.5, 41.5], [21.2, 53.5]] : null;
// the world page asks the route and address services for the whole world, also inside an installed city app (/s/welt)
const SCOPE = CITY.mode === "world" ? "&scope=world" : "";
// world.nenaj.at: the whole world, blips straight from the map tiles (no island, no data of our own)
const WORLD = CITY.mode === "world";
const ISLAND = new Set(); // world: the countries picked as an island
const COMPARE = { on: false }; // world: the picked countries moved side by side to compare their sizes
const BASE_FILTER = {};
const LABEL_BOXES = [];   // world: screen boxes the city markers took, the country names keep out of them   // world: the tag layers' filters before an island narrows them
// OpenMapTiles poi subclass (or class) -> our kind; what has no kind here gets no blip
const WORLD_KIND = ["match", ["coalesce", ["get", "subclass"], ""],
  "restaurant", "restaurant", "cafe", "kaffeehaus", "fast_food", "fastfood", "bar", "bar", "pub", "bar", "biergarten", "bar", "nightclub", "club",
  "ice_cream", "eis", "bakery", "baeckerei", "theatre", "theater", "cinema", "kino", "museum", "museum", "library", "bibliothek",
  "place_of_worship", "kirche", "marketplace", "markt", "supermarket", "supermarkt", "tobacco", "trafik", "books", "buch", "clothes", "mode",
  "hairdresser", "friseur", "tattoo", "tattoo", "hotel", "hotel", "hostel", "hotel", "drinking_water", "trinkbrunnen", "toilets", "wc",
  "atm", "bankomat", "pharmacy", "apotheke", "post_office", "post", "bicycle_rental", "citybike", "charging_station", "laden", "fuel", "tanke",
  "car_repair", "werkstatt", "car_wash", "waschanlage", "hospital", "spital", "police", "polizei", "university", "uni", "college", "uni",
  "swimming_pool", "bad", "water_park", "bad", "playground", "spielplatz", "dog_park", "hundezone", "fitness_centre", "fitness", "stadium", "stadion",
  "attraction", "sehenswert", "viewpoint", "aussicht", "station", "bahnhof", "halt", "bahnhof", "tram_stop", "tram", "subway", "ubahn",
  ""];
// The map palette (after tiny.london): green land, darker forest, lavender towns, near-white roads, a petrol sea.
const C = {
  land: "#82A38D", block: "#B4BCCB", low: "#A3B6CE", mid: "#8FA9C5", tall: "#7391B6", edge: "#98ABC4",
  gasse: "#D9DCE0", strasse: "#E6E6E2", gelb: "#E8E2C8", wasser: "#449FB9", ufer: "#5DB2CB",
  park: "#8AAE94", wald: "#6C9580", wein: "#9DAA7A", acker: "#93A585", friedhof: "#86A893", sport: "#7FA98C",
  bahn: "#AEB6C3", gleis: "#8D98AA", ink: "#0A121E", route: "#FF3D8F",
};
// glyph colour per blip; U-Bahn keeps its blue square, S-Bahn its blue disc
const GLYPH = {
  sehenswert: "#FFFFFF", kaffeehaus: "#F6D9A8", heuriger: "#BCE66C", wuerstel: "#FFCC3D", museum: "#FFFFFF",
  theater: "#FF86B0", kino: "#FFFFFF", bar: "#FFB45E", club: "#DDA6FF", eis: "#FFB8CC", markt: "#FFA95E",
  bad: "#7EDCFF", aussicht: "#FFFFFF", stadion: "#FFFFFF", trafik: "#FF6B5E", baeckerei: "#F6D9A8",
  spital: "#FFFFFF", polizei: "#8FB8FF", restaurant: "#FFFFFF", wirtshaus: "#F6D9A8", kebab: "#FFB45E", pizza: "#FFB45E",
  vegan: "#9BE67A", vegetarisch: "#9BE67A", koscher: "#8FB8FF", halal: "#7FE0B0", bibliothek: "#FFFFFF", kirche: "#FFFFFF",
  buch: "#FFFFFF", hotel: "#8FB8FF", trinkbrunnen: "#7EDCFF", wc: "#FFFFFF", bankomat: "#9BE67A", post: "#FFCC3D",
  laden: "#9BE67A", uni: "#FFFFFF", spielplatz: "#FFCC3D", hundezone: "#F6D9A8", fastfood: "#FFB45E",
  werkstatt: "#FF86B0", waschanlage: "#7EDCFF", taxi: "#FFCC3D",
};
// diet kinds repeat places that already have a blip, so they only show when picked in the legend
const DIETS = new Set(["vegan", "vegetarisch", "koscher", "halal"]);

const $ = (id) => document.getElementById(id);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fmt = (n) => n.toLocaleString(LOCALE);
const fmtDist = (m) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`);

/* ---------- where /api/ is asked (docs/api-relay.md): online first api.nenaj.at, my own server running the same
   worker.js (relay/api.mjs), so the Worker's daily limit is left to the pages; the Worker's own /api/ when api.nenaj.at
   cannot be reached (then for three minutes), or is slow or fails at one interface (then that one for three
   minutes); and api.nenaj.at again when the Worker answers with its limit. In the apps the page names its way there
   (data-api, through the app's /__up/) and the app's own /api/ (worker.js on the phone, asking the services from the
   phone itself) is the fallback, only while api.nenaj.at cannot be reached: an error the relay itself answers (a
   service behind it failing) is the answer there, and the Google import's lookups (bulk=1) never leave the relay. On
   your own computer the program answers /api/ itself unless API= names a server. A declaration keeping its state on
   itself: safe at any moment of the start ---------- */
// (in the apps: whether an error answer through /__up/ comes from the app itself or from Cloudflare in front of the
// relay, so the relay was not reached. The app's /__up/ answers 504 when its time is up and 502 "upstream unreachable"
// or "redirected off the list" when it got no answer, docs/apps.md; Cloudflare's own error pages are HTML (502 to 530),
// the relay never answers HTML)
async function relayUnreached(r) {
  if (r.status === 504 || r.status >= 520 || /html/i.test(r.headers.get("Content-Type") || "")) return true;
  if (r.status !== 502) return false;
  const text = (await r.clone().text().catch(() => "")).trim();
  return text === "upstream unreachable" || text === "redirected off the list";
}
async function apiFetch(path) {
  const API_ONLINE = "https://api.nenaj.at";
  const s = apiFetch.s || (apiFetch.s = { base: document.documentElement.dataset.api ?? (/(^|\.)nenaj\.at$/.test(location.hostname) ? API_ONLINE : ""),
    app: PHONE_APP, down: 0, off: {} });
  if (!s.base || !path.startsWith("/api/")) return fetch(path);
  const name = path.slice(5).split("?")[0], now = Date.now();
  // (an answer comes only when the server is done: a route with turns may take its time upstream)
  const relay = () => fetch(s.base + path, { signal: AbortSignal.timeout?.(/^(route|trip)$/.test(name) ? 12000 : 4000) });
  // (the apps: the Google import's lookups go to the relay or nowhere; without it the import waits and tries again)
  if (s.app && /[?&]bulk=1(&|$)/.test(path)) return relay().catch(() => new Response(null, { status: 503 }));
  if (now >= s.down && !(s.off[name] > now)) {
    try {
      const r = await relay();
      // a refusal of this visitor (429, 400) is passed on; a server error, a refusal of the page or an interface it
      // does not know yet sends this one question to the Worker. In the apps a server error the relay gave itself is
      // its answer too: going round it would only ask the failing service once more, from the phone
      if (r.status < 500 && r.status !== 403 && r.status !== 404) return r;
      if (s.app && r.status >= 500 && !(await relayUnreached(r))) return r;
      s.off[name] = now + 180000;
    } catch (e) {
      // (slow: one service behind this interface is, not the server; no connection at all: the server)
      if (e?.name === "TimeoutError") s.off[name] = now + 180000; else s.down = now + 180000;
    }
    return fetch(path);
  }
  const r = await fetch(path).catch(() => null);
  // the Worker's limit (Cloudflare's 429 or 503: error 1027 for the day, 1015 for a rule of the zone) or no answer
  if (r && r.status !== 429 && r.status !== 503) return r;
  const again = await relay().catch(() => null);
  if (again && again.status < 500 && again.status !== 403) { s.down = 0; delete s.off[name]; return again; }
  if (r) return r;
  throw new TypeError("no answer");
}
if (new URLSearchParams(location.search).has("test")) window.__apiFetch = apiFetch;

/* ---------- the server's answers, remembered for a while: the same question asked again costs nothing ---------- */
const apiMemo = new Map();
async function api(path, ttl = 120000, quiet = false) {
  const hit = apiMemo.get(path);
  if (hit && Date.now() - hit.t < ttl) return hit.r.clone();
  // the day's limit is reached (see dayLimit below): what the map would ask by itself waits until it is lifted
  if (quiet && dayLimited()) return new Response(null, { status: 429 });
  const r = await apiFetch(path);
  // (only what you asked for says so; what the map fetches by itself in the background stays quiet)
  if ((r.status === 429 || r.status === 503) && await isDayLimit(r)) reachDayLimit();
  else if ((r.status === 429 || r.status === 503) && !quiet) busy();
  if (r.ok) { apiMemo.set(path, { t: Date.now(), r: r.clone() }); if (apiMemo.size > 80) apiMemo.delete(apiMemo.keys().next().value); }
  // (an answer comes through again: whatever the refusal was, it is over, and the map asks by itself again)
  if (r.ok && dayLimited() && path.startsWith("/api/")) { clearTimeout(dayLimit.timer); dayLimit.until = 0; dayLimit.note?.remove(); dayLimit.note = null; }
  return r;
}
let busyT = 0;
function busy() {
  if (Date.now() - busyT < 15000) return;
  busyT = Date.now();
  setTimeout(() => flash(tr("Gerade ist sehr viel los. Bitte gleich nochmal probieren.")), 0);
}

/* ---------- the day's limit: every visitor of the Worker shares one number of requests a day (Cloudflare's free
   plan, for the whole account, counted from 00:00 UTC). Past it, Cloudflare answers every /api/ request itself with a
   429 and a short text of its own (error 1027), while the map's own files keep coming. The page then says so in a
   note at the top until the limit is lifted, and what it would ask by itself (live readings, departures, disruptions,
   bikes) waits until then instead of asking again and again. What you ask for (a search, a route) is still sent: a
   refusal costs nothing ---------- */
const dayLimit = { at: 0, until: 0, timer: 0, note: null };
const dayLimited = () => nowMs() < dayLimit.until;
// Cloudflare's error 1027, whatever the status; else a 429 that is neither the Worker's own answer to one visitor
// asking too fast ({"error":"busy"}) nor a rate limiting rule of the zone holding back one address for a few seconds
// (error 1015)
async function isDayLimit(r) {
  const text = await r.clone().text().catch(() => "");
  if (/\b1027\b/.test(text)) return true;
  if (r.status !== 429 || /\b1015\b/.test(text)) return false;
  try { return JSON.parse(text)?.error !== "busy"; } catch { return true; }
}
// when it is lifted: the next 00:00 UTC, as a time of day where the visitor is, in the page's language
const dayLimitTime = () => new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" }).format(dayLimit.at);
const dayLimitText = () => tr("Suche, Routen und Live-Daten pausieren bis {time}", { time: dayLimitTime() });
const dayLimitShort = () => tr("pausiert bis {time}", { time: dayLimitTime() });   // (in a row with no room)
function reachDayLimit() {
  const now = new Date(nowMs()), at = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  if (dayLimit.at === at && dayLimit.note) return;
  // (each page waits up to two minutes more, so the open pages do not all ask in the same second)
  dayLimit.at = at; dayLimit.until = at + Math.random() * 120000;
  clearTimeout(dayLimit.timer);
  dayLimit.timer = setTimeout(() => { dayLimit.until = 0; dayLimit.note?.remove(); dayLimit.note = null; }, dayLimit.until - nowMs());
  showDayLimit();
}
// the note: one line that says what is paused and until when, a tap on it shows or folds away why, and that tiny maps
// also runs on your own computer. In the look of the update pill; any panel that opens at the top covers it
function showDayLimit() {
  dayLimit.note?.remove();
  const note = document.createElement("section");
  note.className = "limit-note"; note.setAttribute("role", "status");
  const head = document.createElement("button");
  head.type = "button"; head.className = "limit-head"; head.setAttribute("aria-expanded", "true"); head.setAttribute("aria-controls", "limitBody");
  head.innerHTML = '<svg class="limit-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 7v6M12 7v6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  head.append(Object.assign(document.createElement("span"), { textContent: dayLimitText() }));
  head.insertAdjacentHTML("beforeend", '<svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 3.5 6 8.5l4.5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>');
  const body = document.createElement("div");
  body.className = "limit-body"; body.id = "limitBody";
  body.append(Object.assign(document.createElement("p"), { textContent: tr("Heute waren so viele Leute hier, dass der Server sein Tageslimit erreicht hat. Die Karte selbst funktioniert weiter.") }),
    Object.assign(document.createElement("a"), { href: "https://github.com/devskale/tiny-maps-ww#run-it-yourself", target: "_blank", rel: "noopener", textContent: tr("tiny maps läuft auch auf deinem eigenen Computer") }));
  head.addEventListener("click", () => {
    const open = head.getAttribute("aria-expanded") !== "true";
    head.setAttribute("aria-expanded", String(open)); body.hidden = !open;
  });
  note.append(head, body);
  $("app").append(note);
  dayLimit.note = note;
}

/* ---------- blip pictures ---------- */
const DOT_STOPS = { tram: "#E2001A", bus: "#1C3F94" };
const dotSvg = (col) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><circle cx="16" cy="16" r="5.2" fill="${col}" stroke="#FFFFFF" stroke-width="2.2"/></svg>`;
function iconSvg(cat) {
  const icon = CAT_ICON[cat.key];
  let body;
  // stations and airports wear a badge, the rest an outlined pictogram
  if (BADGES[icon]) body = BADGES[icon];
  else {
    const col = GLYPH[cat.key] || "#FFFFFF";
    const g = (stroke, width, extra = "", inner = ICONS[icon]) => `<g transform="translate(4 4)" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}>${inner}</g>`;
    // (a pictogram with colour layers, the Würstelstand's hot dog or the kebab shop's spit: each drawn over the rest in
    // its own colour, the kind's colour where it has none; a fill in it takes that colour as currentColor)
    body = icon === "star"
      ? g(C.ink, 6.4) + `<g transform="translate(4 4)" fill="${col}" stroke="${col}" stroke-width="2.2" stroke-linejoin="round">${ICONS[icon]}</g>`
      : g(C.ink, 6.4) + g(col, 2.4) + (TINTS[icon] || []).map(([m, c, w]) => g(c || col, w || 2.4, ` color="${c || col}"`, m)).join("");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">${body}</svg>`;
}
const svgUrl = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

/* ---------- style ---------- */
const w = (stops) => ["interpolate", ["exponential", 1.6], ["zoom"], ...stops.flat()];
// houses nearly one colour, a little darker the taller they are: the light (strong, from the side) gives them their
// shape, lit roofs over shaded walls, not a colour per height
// (this map is about Wien's Gemeindebauten: the other houses stand back in a pale, almost flat grey, so the coloured
// ones are the only bodies on the map; the looks of site/stile.mjs give the houses colours of their own again)
const HOUSE = ["#C4CBD8", "#C1C9D6", "#BEC7D5"];
const heightRamp = ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 12], 4, HOUSE[0], 30, HOUSE[1], 90, HOUSE[2]];
function layers({ radar = false } = {}) {
  const fill = (id, layer, filter, color, extra = {}) => ({ id, type: "fill", source: "omt", "source-layer": layer, ...(filter ? { filter } : {}), paint: { "fill-color": color }, ...extra });
  const off = { visibility: "none" };
  const under = radar || UNDERLAY_MODE || WORLD ? [] : [
    { id: "u-bild", type: "raster", source: "underlay", paint: { "raster-fade-duration": 0, "raster-resampling": "linear" } },
    // abroad: the plain ground and the big roads, drawn only while a route goes there (see showAbroad; on Austria's
    // own map, the cities' pages show the land beyond the border anyway)
    ...(!ISLE ? [] : [{ id: "x-land", type: "background", layout: off, paint: { "background-color": C.land } },
    { id: "x-block", type: "fill", source: "out", "source-layer": "landuse", layout: off, filter: ["match", ["get", "class"], ["residential", "commercial", "industrial", "retail"], true, false], paint: { "fill-color": C.block } },
    { id: "x-wald", type: "fill", source: "out", "source-layer": "landcover", layout: off, filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": C.wald } },
    { id: "x-wasser", type: "fill", source: "out", "source-layer": "water", layout: off, paint: { "fill-color": C.wasser } },
    { id: "x-strasse", type: "line", source: "out", "source-layer": "transportation", layout: { ...off, "line-cap": "round", "line-join": "round" },
      filter: ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary"], true, false],
      paint: { "line-color": C.gelb, "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 6, 1, 12, 3, 16, 10] } }]),
  ];
  const L = [
    { id: "bg", type: "background", paint: { "background-color": radar ? C.block : C.land } },
    ...under,
    fill("block", "landuse", ["match", ["get", "class"], ["residential", "commercial", "retail", "industrial", "neighbourhood", "quarter", "suburb", "school", "university", "college", "hospital", "kindergarten", "garages"], true, false], C.block),
    fill("bahngrund", "landuse", ["==", ["get", "class"], "railway"], C.bahn),
    // the ground along an airport's taxiways and around its aprons, a little wider than they are (the paved shoulders,
    // the lanes beside an apron), under the grass and fields: where OpenStreetMap maps grass, the grass keeps its edge;
    // where it maps nothing (the land's plain green), the paving shows, as on the aerial photo. The 46 airports with
    // their own data add their runways and the rest (site/paving.mjs, "piste-saum-osm" right above this)
    ...(radar ? [] : [{ id: "piste-saum", type: "line", source: "omt", "source-layer": "aeroway", minzoom: 11,
      filter: ["any", ["all", ["==", ["geometry-type"], "Polygon"], ["==", ["get", "class"], "apron"]], ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "taxiway"]]],
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": C.bahn, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 11, ["case", ["==", ["geometry-type"], "Polygon"], 15 * 0.0375, 38 * 0.0375], 24, ["case", ["==", ["geometry-type"], "Polygon"], 15 * 307.2, 38 * 307.2]] } }]),
    fill("acker", "landcover", ["all", ["==", ["get", "class"], "farmland"], ["!=", ["get", "subclass"], "vineyard"]], C.acker),
    fill("weinberg", "landcover", ["==", ["get", "subclass"], "vineyard"], C.wein),
    fill("wald", "landcover", ["==", ["get", "class"], "wood"], C.wald),
    fill("wiese", "landcover", ["match", ["get", "class"], ["grass", "wetland"], true, false], C.park),
    fill("friedhof", "landuse", ["==", ["get", "class"], "cemetery"], C.friedhof),
    fill("park", "park", null, C.park),
    fill("sport", "landuse", ["match", ["get", "class"], ["stadium", "pitch", "playground", "track"], true, false], C.sport),
    { id: "ufer", type: "line", source: "omt", "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"],
      paint: { "line-color": C.ufer, "line-width": w([[10, 1.5], [14, 5], [18, 12]]) } },
    fill("wasser", "water", ["!=", ["get", "brunnel"], "tunnel"], WORLD ? ["match", ["get", "class"], "ocean", "#2E91B0", C.wasser] : C.wasser),
    // Antarctica from Natural Earth over the tiles' water: tiles end at 85 degrees south and the globe stretches their edge
    // to the pole, so a sliver of water there became a wedge reaching the pole
    ...(WORLD && !radar ? [{ id: "antarktis", type: "fill", source: "ata", maxzoom: 8, paint: { "fill-color": C.land, "fill-antialias": false } }] : []),
    // the world drawn like a game island: a band of shallow water along every coast and a thin line of sand,
    // drawn from one coastline (Natural Earth, public domain) so tile edges leave no seams; up close the map's own water takes over
    ...(WORLD && !radar ? [
      { id: "flachwasser", type: "line", source: "coast", maxzoom: 8, layout: { "line-join": "round" },
        paint: { "line-color": "#45A9C6", "line-blur": ["interpolate", ["linear"], ["zoom"], 1, 3, 7, 10],
                 "line-width": ["interpolate", ["linear"], ["zoom"], 1, 5, 4, 12, 7, 24], "line-offset": ["interpolate", ["linear"], ["zoom"], 1, 2.5, 4, 6, 7, 12],
                 "line-opacity": ["interpolate", ["linear"], ["zoom"], 6, 1, 8, 0] } },
      { id: "sandstrich", type: "line", source: "coast", maxzoom: 8, layout: { "line-join": "round" },
        paint: { "line-color": "#D4C69A", "line-width": ["interpolate", ["linear"], ["zoom"], 1, .7, 7, 1.6], "line-opacity": ["interpolate", ["linear"], ["zoom"], 6, 1, 8, 0] } },
    ] : []),
    { id: "bach", type: "line", source: "omt", "source-layer": "waterway", filter: ["!=", ["get", "brunnel"], "tunnel"],
      paint: { "line-color": C.wasser, "line-width": w([[11, .8], [15, 3], [18, 7]]) } },
    fill("piste", "aeroway", ["match", ["get", "class"], ["runway", "taxiway", "apron"], true, false], C.bahn),
    // (taxiways mapped as lines, at about their width, 23 m; the runways the aircraft use are paved by site/aircraft.mjs:
    // the tiles' runway lines have no surface, a grass strip would be drawn as paving)
    { id: "piste-linie", type: "line", source: "omt", "source-layer": "aeroway", minzoom: 12, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "taxiway"]], layout: { "line-cap": "butt" }, paint: { "line-color": C.bahn, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 12, 1.8, 20, 460] } },
  ];
  if (!radar) {
    L.push({ id: "haus", type: "fill", source: "omt", "source-layer": "building", minzoom: 13,
      paint: { "fill-color": heightRamp, "fill-outline-color": C.edge, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 14, 1] } });
  }
  // a layer that starts at a zoom fades in over half a step, instead of switching on at once
  const fadeIn = (z) => ["interpolate", ["linear"], ["zoom"], z, 0, z + 0.6, 1];
  const road = (id, classes, color, stops, extra = {}) => ({
    id, type: "line", source: "omt", "source-layer": "transportation", ...extra,
    filter: ["all", ["match", ["get", "class"], classes, true, false], ["!=", ["get", "brunnel"], "tunnel"]],
    layout: { "line-cap": "round", "line-join": "round" },
    // the radar is a road map: its streets are drawn broader so they read at that small size; far out they fade
    paint: { "line-color": color, "line-width": w(radar ? stops.map(([z, v]) => [z, v * 1.7]) : stops),
             "line-opacity": radar ? 1 : extra.minzoom ? fadeIn(extra.minzoom) : ["interpolate", ["linear"], ["zoom"], 7, 0.35, 10, 1] },
  });
  if (!radar) L.push(road("weg", ["path", "track"], C.gasse, [[14, .5], [16, 1.6], [18, 3.5]], { minzoom: 14 }));
  L.push(
    road("gasse", ["minor", "service"], C.gasse, [[12, .5], [14, 2.4], [16, 7], [18, 18]], { minzoom: 11.5 }),
    road("strasse", ["tertiary", "secondary"], C.strasse, [[10, .8], [13, 3], [16, 10], [18, 24]]),
    // (gone from 16.8, where the sleepers and rails have taken over: the map then skips it instead of drawing it at
    // no opacity in every frame; the radar keeps it at all zooms)
    { id: "gleis", type: "line", source: "omt", "source-layer": "transportation", minzoom: 11, ...(radar ? {} : { maxzoom: 16.8 }),
      filter: ["all", ["==", ["get", "class"], "rail"], ["!=", ["get", "brunnel"], "tunnel"]],
      paint: { "line-color": C.gleis, "line-width": w([[11, .6], [15, 1.6], [18, 3.2]]), "line-opacity": radar ? 1 : ["interpolate", ["linear"], ["zoom"], 16, 1, 16.8, 0] } },
    // close up, tracks look like tracks: under a train line the sleepers (a wide dashed band), then two rails (a line
    // drawn on both sides of a gap); tram tracks lie in the street, so they get the rails only
    ...(radar ? [] : [
      { id: "gleis-schwellen", type: "line", source: "omt", "source-layer": "transportation", minzoom: 16,
        filter: ["all", ["==", ["get", "class"], "rail"], ["!=", ["get", "brunnel"], "tunnel"]],
        paint: { "line-color": "#6E6A66", "line-opacity": ["interpolate", ["linear"], ["zoom"], 16, 0, 16.8, 0.75],
                 "line-width": ["interpolate", ["exponential", 2], ["zoom"], 16, 2.4, 19, 14], "line-dasharray": [0.3, 0.45] } },
      { id: "schienen", type: "line", source: "omt", "source-layer": "transportation", minzoom: 15,
        filter: ["all", ["in", ["get", "class"], ["literal", ["rail", "transit"]]], ["in", ["coalesce", ["get", "subclass"], "rail"], ["literal", ["rail", "tram", "light_rail", "narrow_gauge"]]],
                 ["!=", ["get", "brunnel"], "tunnel"]],
        layout: { "line-cap": "butt", "line-join": "round" },
        paint: { "line-color": "#8F9AA8", "line-opacity": ["interpolate", ["linear"], ["zoom"], 15, 0, 15.8, 0.95],
                 "line-width": ["interpolate", ["exponential", 2], ["zoom"], 15, 0.6, 19, 2.2],
                 "line-gap-width": ["interpolate", ["exponential", 2], ["zoom"], 15, 0.9, 19, 7.5] } },
    ]),
    road("haupt", ["primary", "trunk", "motorway"], C.gelb, [[8, 1], [12, 3], [15, 9], [18, 28]]),
  );
  // far out: motorways and railways tie the cities together; they step back as you zoom into a city
  if (!radar) {
    L.splice(L.findIndex((l) => l.id === "gasse"), 0,
      { id: "bahn-fern", type: "line", source: "omt", "source-layer": "transportation", minzoom: 5, maxzoom: 11.5,
        filter: ["all", ["==", ["get", "class"], "rail"], ["!=", ["get", "brunnel"], "tunnel"], ["!", ["has", "service"]]],
        paint: { "line-color": "#7C8CA3", "line-opacity": ["interpolate", ["linear"], ["zoom"], 10.5, 0.9, 11.5, 0], "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.8, 8, 1.3, 11, 1.8] } });
    L.push(
      // (from zoom 6: the tiles below that call far more roads "motorway", and the whole web lit up as autobahn when
      // zooming out; there only the thin main roads are drawn, and the motorways fade in from 6)
      { id: "autobahn-rand", type: "line", source: "omt", "source-layer": "transportation", minzoom: 6, maxzoom: 11,
        filter: ["all", ["==", ["get", "class"], "motorway"], ["!=", ["get", "ramp"], 1]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#C9C2A6", "line-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0, 6.6, 0.9, 10, 0.9, 11, 0], "line-width": ["interpolate", ["linear"], ["zoom"], 5, 2.6, 8, 4.2, 11, 6.4] } },
      { id: "autobahn", type: "line", source: "omt", "source-layer": "transportation", minzoom: 6, maxzoom: 11,
        filter: ["all", ["==", ["get", "class"], "motorway"], ["!=", ["get", "ramp"], 1]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C.gelb, "line-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0, 6.6, 1, 10, 1, 11, 0], "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1.8, 8, 3, 11, 4.6] } });
  }
  // borders: the country as a bold line, the Bundesländer finer (those mostly matter on maps.nenaj.at); the world has none, as on a game map
  if (!WORLD) L.push({ id: "land-grenze", type: "line", source: "omt", "source-layer": "boundary", maxzoom: 14,
    filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
    layout: { "line-join": "round" },
    paint: { "line-color": C.ink, "line-opacity": .45, "line-dasharray": [4, 2.5], "line-width": ["interpolate", ["linear"], ["zoom"], 6, .8, 12, 2] } });
  if (!WORLD) L.push({ id: "staat-grenze-halo", type: "line", source: "omt", "source-layer": "boundary",
    filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
    layout: { "line-join": "round" },
    paint: { "line-color": "#FFFFFF", "line-opacity": .7, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 4, 12, 9] } });
  if (!WORLD) L.push({ id: "staat-grenze", type: "line", source: "omt", "source-layer": "boundary",
    filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": C.ink, "line-opacity": .85, "line-dasharray": [3, 1.6], "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1.8, 12, 4] } });
  if (!radar) {
    L.push({ id: "bezirk-grenze", type: "line", source: "bezirke",
      paint: { "line-color": C.ink, "line-opacity": .32, "line-dasharray": [3, 2], "line-width": ["interpolate", ["linear"], ["zoom"], 10, .8, 16, 2] } });
  }
  // outside Austria: open water, the coast drawn as a soft bright line (on Austria's own map)
  if (ISLE) L.push({ id: "aussen", type: "fill", source: "mask", paint: { "fill-color": "#2E91B0" } },
    // shallow water along the coast and a darker channel further out, worked out from the distance to the border (scripts/sea.py)
    // the coarse sea picture only from afar; up close the exact border line does the work, so no haze spills onto land
    ...(UNDERLAY_MODE ? [] : [{ id: "meer", type: "raster", source: "meer", maxzoom: 11, paint: { "raster-fade-duration": 0, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 8.5, 1, 10.5, 0] } }]),
    { id: "kueste", type: "line", source: "outline", layout: { "line-join": "round" }, paint: { "line-color": "#D4C69A", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1, 10, 3] } });
  // (track only under lines that run on rails: Salzburg's lines are trolleybuses, on the street under their wires)
  const ON_RAILS = ["!=", ["coalesce", ["get", "kind"], ""], "trolleybus"];
  // close up the U-Bahn is track: a bed of grey ballast (darker in a tunnel), sleepers and two rails
  // (in metres: the bed 3.4 m, the sleepers 2.6 m long every 0.6 m, the rails 1.435 m apart)
  const M = (m) => ["interpolate", ["exponential", 2], ["zoom"], 15, m * 0.6, 21, m * 38.4];
  // the trams' rails, close up: two rails 1.435 m apart, set into the street (Wien, from the lines the trams run on).
  // From the zoom the tiles' rails ("schienen") come in: in Wien those step aside for these (boden.mjs trams), and
  // starting later left the trams without rails between 15 and 16.3 while the railways had theirs
  if (!radar) L.push(...[-1, 1].map((side) => ({ id: `bim-schiene${side}`, type: "line", source: "bim", minzoom: 15, layout: { "line-join": "round" },
    paint: { "line-color": "#4C535C", "line-opacity": ["interpolate", ["linear"], ["zoom"], 15, 0, 15.8, .95], "line-width": ["interpolate", ["exponential", 2], ["zoom"], 15, 0.6, 16.3, 0.85, 21, 4],
             "line-offset": M(side * 0.72) } })));
  L.push({ id: "ubahn", type: "line", source: "ubahn", layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": ["get", "colour"], "line-opacity": radar ? .9 : UBAHN_OPACITY,
             "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.8, 14, 3.2, 16, 3.6, 18, 4.5] } });
  if (!radar) L.push(
    { id: "ubahn-bett", type: "line", source: "ubahn", filter: ["all", ["!=", ["get", "via"], 1], ON_RAILS], minzoom: 16, layout: { "line-cap": "butt", "line-join": "round" },
      paint: { "line-color": ["case", OG, "#A9A69F", "#7D7A74"], "line-opacity": ["interpolate", ["linear"], ["zoom"], 16, 0, 16.8, ["case", OG, .9, .16]], "line-width": M(3.4) } },
    // one track all along the line; in a tunnel only faint, as seen through the ground (the line's colour shows there)
    { id: "ubahn-schwellen", type: "line", source: "ubahn", filter: ["all", ["!=", ["get", "via"], 1], ON_RAILS], minzoom: 16.5, layout: { "line-cap": "butt", "line-join": "round" },
      paint: { "line-color": "#5F5850", "line-opacity": ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17.3, ["case", OG, .9, .12]], "line-width": M(2.6), "line-dasharray": [0.1, 0.13] } },
    ...[-1, 1].map((side) => ({ id: `ubahn-schiene${side}`, type: "line", source: "ubahn", minzoom: 16.5, filter: ["all", ["!=", ["get", "via"], 1], ON_RAILS], layout: { "line-join": "round" },
      paint: { "line-color": "#3F4650", "line-opacity": ["interpolate", ["linear"], ["zoom"], 16.5, 0, 17.3, ["case", OG, 1, .25]], "line-width": ["interpolate", ["exponential", 2], ["zoom"], 16.5, 0.8, 21, 4],
               "line-offset": M(side * 0.72) } })));
  L.push({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#FFFFFF", "line-width": radar ? 7 : ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 11] } },
  { id: "route", type: "line", source: "route", filter: ["!=", ["get", "mode"], "fuss"], layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": ["match", ["get", "mode"], "rad", "#1FA37A", C.route], "line-width": radar ? 4 : ["interpolate", ["linear"], ["zoom"], 10, 3, 16, 7] } },
  // on foot: round dots at an even step along the way (a dashed line bunches its dots up in every bend)
  { id: "route-fuss", type: "symbol", source: "route", filter: ["==", ["get", "mode"], "fuss"],
    layout: { "symbol-placement": "line", "symbol-spacing": radar ? 9 : ["interpolate", ["linear"], ["zoom"], 10, 9, 16, 17], "icon-image": "route-dot",
              "icon-size": radar ? .32 : ["interpolate", ["linear"], ["zoom"], 10, .34, 16, .66], "icon-allow-overlap": true, "icon-ignore-placement": true,
              "icon-rotation-alignment": "map", "icon-pitch-alignment": "map", "icon-padding": 0 } });
  return L;
}
const empty = { type: "FeatureCollection", features: [] };
function style({ radar = false } = {}) {
  return {
    version: 8,
    // the world as a globe in space; zooming in flattens it into the usual map by itself
    ...(WORLD && !radar ? { projection: { type: "globe" }, sky: { "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0],
      // a pink haze around the globe
      "sky-color": "#2A0F3D", "horizon-color": "#FF5FA8", "fog-color": "#FF5FA8", "horizon-fog-blend": 0.6, "sky-horizon-blend": 0.8 } } : {}),
    sources: {
      // like a game map the world ends at the border: no tiles are fetched outside Austria at all
      omt: !ISLE ? { type: "vector", url: TILES, attribution: "" } : { type: "vector", url: TILES, attribution: "", bounds: [9.4, 46.3, 17.3, 49.1] },
      ...(!ISLE ? {} : {
        mask: { type: "geojson", data: `/data/at/mask.json?v=${DV}` },
        // the same tiles without the border, only switched on while a route leaves Austria
        ...(radar ? {} : { out: { type: "vector", url: TILES, attribution: "" } }),
        meer: { type: "image", url: `/underlay/sea.webp?v=${DV}`, coordinates: [[8.3, 49.8], [18.4, 49.8], [18.4, 45.6], [8.3, 45.6]] },
        outline: { type: "geojson", data: `/data/at/outline.json?v=${DV}` },
      }),
      // the same tiles, but never finer than zoom 7: a coarse picture of all Austria that is always there underneath,
      // so a detail tile that is still on its way never leaves an empty patch
      // one finished picture of all Austria under everything (scripts/underlay.mjs): always complete at any zoom,
      // so zooming out never shows an empty patch while tiles are still on their way
      ...(radar || UNDERLAY_MODE || WORLD ? {} : { underlay: { type: "image", url: `/underlay/${innerWidth <= 640 ? "at-m" : "at"}.webp?v=${DV}`, coordinates: [[9.45, 49.12422], [17.22, 49.12422], [17.22, 46.27279], [9.45, 46.27279]] } }),
      bezirke: { type: "geojson", data: D("districts") },
      ...(WORLD && !radar ? { coast: { type: "geojson", data: `/data/welt/coast.json?v=${DV}` }, ata: { type: "geojson", data: { type: "FeatureCollection", features: [] } } } : {}),
      ubahn: { type: "geojson", data: D("lines") },
      bim: { type: "geojson", data: empty },
      route: { type: "geojson", data: empty },
    },
    ...(radar ? {} : { glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf" }),
    layers: layers({ radar }),
    light: { anchor: "viewport", color: "#FFFFFF", intensity: .5, position: [1.4, 215, 42] },
    // the far edge of the tilted city melts into a pale haze instead of stopping hard
    sky: { "sky-color": "#8DBBE8", "horizon-color": "#C6CFDA", "fog-color": "#C6CFDA",
      "sky-horizon-blend": .6, "horizon-fog-blend": .7, "fog-ground-blend": .55, "atmosphere-blend": 0 },
  };
}

/* ---------- main map ---------- */
const hashParams = () => new URLSearchParams(location.hash.slice(1));
// the part after # as one readable string: commas and slashes plain, a key without a value (polar, mitfahren) bare,
// everything else encoded, so a name with "&", "#" or "+" in it ("H&M") stays one value. Every writer of the hash
// goes through here (MapLibre's own too, see below: it used to decode the whole hash and split such a name)
const FLAGS = ["polar", "mitfahren", "fahrersicht", "navi", "mitfliegen", "cockpit"];
// flying along with an aircraft, see "Mitfliegen" below (here: read by closeCard and camLimits from the start)
let flying = null;
let shareFor = null;   // the share menu's link and the button it opened from (see share())
function hashString(p) {
  return p.toString().replace(/%2C/gi, ",").replace(/%2F/gi, "/").replace(/%3A/gi, ":")
    .replace(new RegExp(`(^|&)(${FLAGS.join("|")})=(?=&|$)`, "g"), "$1$2");
}
// "16.36531,48.21043" from a link: [lon, lat], or null
function lonLat(s) {
  const [x, y] = String(s || "").split(",").map(Number);
  return s && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90 ? [x, y] : null;
}
function writeHash(p) {
  const h = hashString(p);
  // (nothing to write when the address has it already: a camera led by the code asks every frame)
  if (h ? location.hash === "#" + h : !location.hash && !location.href.endsWith("#")) return;
  history.replaceState(history.state, "", h ? "#" + h : location.pathname + location.search);
}
const hadHash = hashParams().has("map");
const UNDERLAY_MODE = new URLSearchParams(location.search).has("underlay");
const intro = !hadHash && !reduceMotion && CITY.mode !== "tiles" && !WORLD;
/* where the world map starts (maps.nenaj.at/; the Bogen page "Die ganze Welt"): a link with a view of its own goes there
   (#map=, the countries of an island #land=, a capital's page); else the country the visitor is in, fitted to the
   screen (Cloudflare names it, the Worker writes it into the page: data-country, two letters; laender.json "a2");
   a position this browser already allowed then takes over (see "your real position"); else the whole world */
// a country's own page (maps.nenaj.at/deutschland, scripts/pages.py) starts fitted to its island: data-land names it,
// data-box is its main land (as the island picker fits it, below)
const LAND_PAGE = WORLD ? document.documentElement.dataset.land || "" : "";
const LAND_BOX = LAND_PAGE && !hadHash && !hashParams().has("land") ? (document.documentElement.dataset.box || "").split(",").map(Number) : null;
const landPad = () => (innerWidth < 900 || innerHeight <= 500 ? 40 : { top: 60, bottom: 60, left: 300, right: 80 });
// the world's countries by their id, once the island picker has them (laender.json); a country's name in the page's language
let LAND_INFO = null;
// the capitals with an address of their own (staedte.json "s", loaded with the world's cities below), for worldPlace
let CAPS = null;
// the island's outlines with their boxes, while countries are picked (and not moved to compare): what is on it
let ISLAND_RINGS = null;
const onIsland = (p) => ISLAND_RINGS.some(({ r, b }) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3] && inRing(p, r));
const landName = (x) => (LANG === "de" ? x.de : x.n?.[LANG] ?? x.en);
// one country alone as an island: its name (else null)
const islandName = () => { const x = ISLAND.size === 1 ? LAND_INFO?.get([...ISLAND][0]) : null; return x ? landName(x) : null; };
const VISIT_COUNTRY = WORLD && !FOCUS && !LAND_PAGE && !hadHash && !hashParams().has("land") ? document.documentElement.dataset.country || "" : "";
const COUNTRY_BOX = VISIT_COUNTRY && COUNTRY_LIST ? (await COUNTRY_LIST).find((c) => c.a2 === VISIT_COUNTRY)?.mb || null : null;
// unpack tiles on more cores (all but one, at most six), so a new zoom level is ready sooner
try { maplibregl.setWorkerCount(Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))); } catch {}
const hashAtStart = location.hash;   // (before MapLibre first writes it, see below)
// smoothed edges (the settings, "tv-aa"): unset, on computers and off on phones. Fixed when the WebGL context is made,
// so a change applies after a reload
const AA = (() => { let v = null; try { v = localStorage.getItem("tv-aa"); } catch {}
  return v === "on" ? true : v === "off" ? false : matchMedia("(any-pointer: fine)").matches && !matchMedia("(any-pointer: coarse)").matches; })();
let map;
try {
  map = new maplibregl.Map({
    container: "map", style: style(),
    // the start: all Austria as an island, fitted to the screen, then a flight down into the city
    ...(intro ? { bounds: AT_BOX, fitBoundsOptions: { padding: fitPad() } }
      // (a small country is not shown closer than a region: Monaco or Malta with what is around them)
      // (clear of the legend on the left on a large screen, as Austria's page fitted Austria)
      : COUNTRY_BOX ? { bounds: [[COUNTRY_BOX[0], COUNTRY_BOX[1]], [COUNTRY_BOX[2], COUNTRY_BOX[3]]], fitBoundsOptions: { maxZoom: 7.5,
        padding: innerWidth > 640 ? { left: 260, right: 70, top: 40, bottom: 40 } : { left: 16, right: 60, top: 40, bottom: 90 } } }
      : LAND_BOX?.length === 4 && LAND_BOX.every(Number.isFinite) ? { bounds: [[LAND_BOX[0], LAND_BOX[1]], [LAND_BOX[2], LAND_BOX[3]]], fitBoundsOptions: { padding: landPad(), maxZoom: 8 } }
      : HOME),
    // (the world on a phone a little further out: at 1.2 the whole globe ran under the buttons on the right)
    maxBounds: BOUNDS, minZoom: WORLD ? (innerWidth <= 640 ? 1 : 1.2) : 4.3, maxZoom: 21, maxPitch: 62,
    hash: "map", attributionControl: false, fadeDuration: 100,
    // sharp enough on any phone, without drawing 3x3 pixels per point; generous multi-zoom tile cache so aggressive
    // zoom-in / zoom-out keeps parent and child zoom levels resident without blank tiles
    pixelRatio: Math.min(devicePixelRatio || 1, 2),
    maxTileCacheSize: innerWidth <= 640 ? 600 : 1400,
    maxTileCacheZoomLevels: 12,
    // smoothed edges on computers (the planes' and houses' edges shimmered as they moved); phones, sharp at their
    // pixel density anyway, keep the cheaper plain edges
    canvasContextAttributes: { antialias: AA },
    // keep tile requests streaming during aggressive zooms instead of aborting in-flight tiles
    cancelPendingTileRequestsWhileZooming: false,
  });
} catch (err) {
  showNotice(tr("Dein Browser kann die Karte nicht zeichnen (WebGL fehlt)."));
  throw err;
}
// The Austria island: zoomed out all the way, its frame of sea fills the screen. Smaller than the screen, the map pins
// a too-small frame to one side and the island slid off-centre to the left; so the farthest zoom out is the one at
// which the frame just covers the screen, worked out for each size of window (MapLibre's world is 512 px wide at 0)
if (ISLE && BOUNDS) {
  const fitMin = () => {
    const c = map.getCanvas(), W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    const [[w, s], [e, n]] = BOUNDS, my = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const zw = Math.log2((W * 360) / (512 * (e - w))), zh = Math.log2(H / ((512 * (my(n) - my(s))) / (2 * Math.PI)));
    map.setMinZoom(Math.max(4.3, Math.min(zw, zh) > 0 ? Math.max(zw, zh) + 0.02 : 4.3));
  };
  fitMin();
  map.on("resize", fitMin);
}
// MapLibre writes #map=... after every move and decodes the rest of the hash on the way: it keeps its number, the
// rest is written by writeHash's rules
if (map._hash && typeof map._hash.getHashString === "function") {
  const own = map._hash.getHashString.bind(map._hash);
  map._hash.getHashString = (mercator) => {
    const at = own(mercator).match(/(?:#|&)map=([^&]*)/)?.[1];
    const p = hashParams(); if (at) p.set("map", at);
    return "#" + hashString(p);
  };
}
// (its first write comes from inside the constructor, before the lines above: the hash as the page was opened, with
// MapLibre's number)
if (hashAtStart && location.hash !== hashAtStart) {
  const p = new URLSearchParams(hashAtStart.slice(1)), at = hashParams().get("map");
  if (at) p.set("map", at);
  writeHash(p);
}
if (new URLSearchParams(location.search).has("test")) window.__tv = { get map() { return map; }, svcBit, openNow, get liveAt() { return liveAt.m; }, deepInAustria, camAllowedHere, get boden() { return boden; }, get landmarks() { return landmarks; }, get player() { return player; }, get waypoint() { return waypoint; }, get nav() { return nav; }, get vc() { return voiceCmd; }, get navAfter() { return navAfter; }, stopsAlong, navAddStop, get sug() { return [suggestFor, suggestSel, suggestItems.length]; }, get bg() { return { queue: bg.queue.length, done: bg.done.size, bytes: bg.bytes, visit: bg.visit, tpl: !!bg.tpl, running: bg.running }; },
  get nav() { return nav; }, get voice() { return voice; }, get glide() { return glide; }, get gb() { return gbM; }, navShown: () => (nav.on && !glide.hidden ? glide.pos : null), warnCams, routeCams, setPos: (p) => { player.pos = p; },
  // (riding along: the trip ridden and since when its vehicle is not found, see startRide)
  get ride() { return riding ? { key: riding.key, lostAt: riding.lostAt || 0, k: riding.k } : null; } };
// (the loading screen goes: only a drawn map took it away, and without one the notice sat under its spinner for good)
function showNotice(text) { const n = $("notice"); n.textContent = text; n.hidden = false; $("poster")?.remove(); }

/* ---------- blips ---------- */
// when blips collide the airport keeps the spot, then long-distance stations, U-Bahn, S-Bahn, tram, bus, taxi rank, then legend order
const SORT_KEY = ["match", ["get", "k"], "flughafen", -6, "fernbahnhof", -5, "ubahn", -3, "bahnhof", -2, "tram", -1, "bus", -0.5, "taxi", -0.4, ["get", "c"]];
let CATS = [], GROUPS = [], poiFC = null;
const IMAGES = new Map();
// The zoom at which a kind comes into view while many kinds are on: rare ones from far away, everyday shops close up.
const FROM = {
  sehenswert: 0,
  fernbahnhof: 0, flughafen: 0, ubahn: 12.4, bahnhof: 12.4, heuriger: 12.4, wuerstel: 12.4, museum: 12.4, theater: 12.4, markt: 12.4, bad: 12.4, stadion: 12.4, kino: 12.4, aussicht: 12.4, spital: 12.4,
  koscher: 12.4, halal: 12.4, uni: 12.4, apotheke: 15, werkstatt: 15,
  kaffeehaus: 15, bar: 15, club: 15, eis: 15, trafik: 15, polizei: 15, tanke: 15, wirtshaus: 15, kebab: 15, pizza: 15,
  vegan: 15, hotel: 15, bibliothek: 15, kirche: 15, buch: 15, post: 15, restaurant: 15, tram: 15, fastfood: 15,
  taxi: 15,
  bus: 15,   // (in the tram's layer, so it wins over shops as the tram does, but only from street level: see BUS_FROM)
};
// thousands of bus stops would cover the district view: they wait for this zoom (a filter sees whole zooms only)
const BUS_FROM = 15;
// the same tiers for the map tiles' points (the world outside Austria): 0 sights, 1 stations, museums, viewpoints,
// 2 cafés, restaurants, bars, 3 everyday shops. A "college" in the tiles is mostly a school (a French collège), not a university
const WORLD_TIER = (() => {
  const keys = [...new Set(WORLD_KIND.slice(2).filter((_, i) => i % 2 === 1))].filter(Boolean), by = [[], [], [], []];
  for (const k of keys) by[{ 0: 0, 12.4: 1, 15: 2 }[FROM[k]] ?? 3].push(k);
  return ["case", ["==", ["get", "subclass"], "college"], 2, ["match", WORLD_KIND, by[0], 0, by[1], 1, by[2], 2, 3]];
})();
// at zoom 14, where a tapped city lands, the first three tiers as Austria shows them there; the everyday shops from 15
// (the tiles' own "rank", 1 the most important point in a small square of the tile, orders them within a tier)
const WORLD_RANK = ["coalesce", ["get", "rank"], 99];
const WORLD_THIN = ["any", [">=", ["zoom"], 15], ["<=", WORLD_TIER, 2]];
// landmarks and stations from the whole-city view, everyday places soon after; where blips would overlap the rarer
// kind keeps the spot, so a far view stays readable. A phone screen shows less ground, so every tier comes in earlier
const LEVELS = innerWidth <= 640 ? [9.5, 10, 12.3, 13.6] : [10, 10.5, 12.8, 14.2];
// the world adds one more: the map tiles' own points, for everywhere outside Austria
// (a city page lies in the world as well: a world city tapped there gets them too, see "pois-w")
const POI_LAYERS = LEVELS.map((_, i) => "pois-" + i).concat(!ISLE ? ["pois-w", "flughafen-w"] : []);
// Which kinds are shown lives in the link (#...&show=trafik,heuriger), so a filtered view can be shared.
// This map is Wiener Wohnen's (Hausbetreuung): the public transport and the Gemeindebauten (site/gemeindebauten.mjs)
// are on by default; the shops, cafés and the rest wait for a click in the legend, and the link carries the choice
const PUBLIC_KINDS = ["ubahn", "fernbahnhof", "bahnhof", "tram", "bus", "flughafen", "taxi"];
const NONE = ["==", ["get", "i"], -2];
let shown = new Set(PUBLIC_KINDS); // null: all kinds; empty Set: none; else a Set of kind keys
{
  const p = hashParams().get("show");
  if (p === "none") shown = new Set();
  else if (p === "all") shown = null;
  else if (p) shown = new Set(p.split(",").filter(Boolean));
}
// places come in cells of about 19 x 28 km, loaded for what is on screen; the overview kinds are always there
const AT = (name) => `/data/at/${name}.json?v=${DV}`;
const poiData = WORLD
  // the world: inside Austria the same places as on the city pages (hours, departures, Öffi lines), no overview set
  ? fetch(AT("meta")).then((r) => r.json()).then((meta) => ({ ...meta, top: { p: [], d: [] }, cats: meta.cats.map((c) => ({ ...c, n: -1 })) }))
  : Promise.all([fetch(AT("meta")).then((r) => r.json()), fetch(AT("top")).then((r) => r.json())]).then(([meta, top]) => ({ ...meta, top }));
const DET = new Map();     // feature index -> its detail row, for the info card
const FEATS = [];          // every loaded blip
const CELLS = new Map();   // cell key -> "loading" | "ok"
let META = null, nextI = 0, levelOf = () => 3;
// a cell's details (hours, address, lines) live in their own file, fetched the first time a card in that cell opens
const DREF = new Map();    // feature index -> [cell, row in its details file]
const CELL_DET = new Map(); // cell -> promise of its details
const cellDetails = (cell) => CELL_DET.get(cell) || CELL_DET.set(cell, fetch(`/data/at/d/${cell}.json?v=${DV}`).then((r) => r.json()).catch(() => { CELL_DET.delete(cell); return null; })).get(cell);
// each blip's OpenStreetMap element ("n123", "w123", "r123") lives apart again, in o/ (the same order as the cell's
// points): fetched only for "Stimmt etwas nicht?" (site/report.mjs)
const OREF = new Map();     // feature index -> [cell or "top", its row in the cell]
const CELL_OSM = new Map(); // cell -> promise of its elements
const cellOsm = (cell) => CELL_OSM.get(cell) || CELL_OSM.set(cell, fetch(`/data/at/o/${cell}.json?v=${DV}`).then((r) => r.json()).catch(() => { CELL_OSM.delete(cell); return null; })).get(cell);
function osmRefOf(f) {
  if (f.properties.osm) return Promise.resolve(f.properties.osm);
  const at = OREF.get(f.properties.i);
  return at ? cellOsm(at[0]).then((list) => list?.[at[1]] || null) : Promise.resolve(null);
}
// a feature of the map tiles (OpenMapTiles, built by Planetiler): its id is the OSM id times 10 plus 1 for a node,
// 2 for a way, 3 for a relation
const tileRef = (id) => (Number.isSafeInteger(id) && id > 10 && "nwr"[(id % 10) - 1] ? "nwr"[(id % 10) - 1] + Math.floor(id / 10) : null);
function addPlaces(pack, cell) {
  let row = 0;
  for (const [c, lon, lat, name, d] of pack.p) {
    const i = nextI++;
    OREF.set(i, [cell || "top", row++]);
    if (d >= 0) { if (pack.d) DET.set(i, pack.d[d]); else DREF.set(i, [cell, d]); }
    FEATS.push({ type: "Feature", id: i, geometry: { type: "Point", coordinates: [lon, lat] }, properties: { i, c, d: d >= 0 ? i : -1, k: CATS[c].key, t: levelOf(CATS[c].key), name } });
  }
}
// new places are added to what is drawn, not swapped in: blips already on screen stay as they are, no blink
let refreshT = 0, pushed = 0;
function refreshPlaces() {
  clearTimeout(refreshT);
  refreshT = setTimeout(() => {
    const add = FEATS.slice(pushed); pushed = FEATS.length;
    if (!add.length) return;
    poiFC = { type: "FeatureCollection", features: FEATS };
    for (const src of [map.getSource("pois"), radar?.getSource("pois")]) {
      if (!src) continue;
      if (src.updateData) src.updateData({ add }); else src.setData(poiFC);
    }
  }, 60);
}
/* ---------- detailed buildings in Wien (a setting, off unless chosen): the city's own building body model, every part
   of a building with its real height (towers, courtyard wings, roof steps, arcades), instead of the map tiles' one
   height per house. Loaded from street level in cells of about 1 km around the view (scripts/fetch_bkm.py) ---------- */
let bkmOn = localStorage.getItem("tv-bkm") !== "off";   // (Wiener Wohnen's map: the city's own building model is the standard, see bkmReady)
// the city's model is shown only once it is all there: scripts/fetch_bkm.py writes bkm/index.json at the end of its
// run, and a checkout or a run without it keeps the map tiles' houses (otherwise whole districts stood without houses)
let bkmReady = false;
fetch(D("bkm/index")).then((r) => (r.ok ? r.json() : null)).then((j) => { bkmReady = !!j?.cells; bkmUpdate?.(); }).catch(() => {});
const BKM_CELL = 0.01, bkmCells = new Map();
let bkmShown = "", bkmSeq = 0;
function bkmDecode(pack) {
  const out = [];
  for (const [h, b, ...rings] of pack.p || []) {
    const coords = rings.map((r) => {
      const ring = [];
      let x = 0, y = 0;
      for (let i = 0; i < r.length; i += 2) { x = i ? x + r[i] : r[i]; y = i ? y + r[i + 1] : r[i + 1]; ring.push([x / 1e6, y / 1e6]); }
      ring.push(ring[0]);
      return ring;
    });
    out.push({ type: "Feature", geometry: { type: "Polygon", coordinates: coords }, properties: { h, b } });
  }
  return out;
}
// a part of the city's model whose middle lies in a church model's footprint (a grid over the churches, rebuilt
// when more of them load)
let churchGrid = null, churchN = -1;
function inChurch(f) {
  if (churchN !== churches.feats.length) {
    churchN = churches.feats.length; churchGrid = new Map();
    for (const c of churches.feats) {
      const ring = c.geometry.type === "Polygon" ? c.geometry.coordinates[0] : c.geometry.coordinates[0]?.[0];
      if (!ring) continue;
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      for (const [x, y] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const e = { ring, x0, y0, x1, y1 };
      for (let gx = Math.floor(x0 / 0.002); gx <= Math.floor(x1 / 0.002); gx++) for (let gy = Math.floor(y0 / 0.002); gy <= Math.floor(y1 / 0.002); gy++)
        (churchGrid.get(gx + ":" + gy) || churchGrid.set(gx + ":" + gy, []).get(gx + ":" + gy)).push(e);
    }
  }
  const r = f.geometry.coordinates[0], n = r.length - 1;
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; }
  x /= n; y /= n;
  for (const e of churchGrid.get(Math.floor(x / 0.002) + ":" + Math.floor(y / 0.002)) || []) {
    if (x < e.x0 || x > e.x1 || y < e.y0 || y > e.y1) continue;
    let inside = false;
    for (let i = 0, j = e.ring.length - 1; i < e.ring.length; j = i++) {
      const [xi, yi] = e.ring[i], [xj, yj] = e.ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}
// one cell's file, loaded once: while it loads the cache holds its promise (every update waits for it, so one that
// comes while another's cells still load shows them too), then its features
function loadCell(cache, k, url, decode) {
  if (!cache.has(k)) cache.set(k, fetch(url).then((r) => (r.ok ? r.json() : { p: [] })).then(decode)
    .then((f) => { cache.set(k, f); return f; }).catch(() => { cache.delete(k); return []; }));
  return cache.get(k);
}
// the cells of 0.01 degrees to load close up: those in view and not more than a few hundred metres to a few km from
// the middle (a tilted view reaches to the horizon, where no detail shows anyway)
function nearCells(pad = 0) {
  const b = map.getBounds(), c = map.getCenter(), z = map.getZoom();
  const r = Math.max(500, Math.min(2000, 1800 * 2 ** (15.5 - z)));
  const kx = 111320 * Math.cos(c.lat * Math.PI / 180), ky = 110540;
  const w = Math.max(b.getWest(), c.lng - r / kx), e = Math.min(b.getEast(), c.lng + r / kx);
  const s = Math.max(b.getSouth(), c.lat - r / ky), n = Math.min(b.getNorth(), c.lat + r / ky);
  const out = [];
  for (let cx = Math.floor(w / BKM_CELL) - pad; cx <= Math.floor(e / BKM_CELL) + pad; cx++)
    for (let cy = Math.floor(s / BKM_CELL) - pad; cy <= Math.floor(n / BKM_CELL) + pad; cy++) out.push(cx + "_" + cy);
  // (at most the 64 nearest the middle)
  const mx = c.lng / BKM_CELL, my = c.lat / BKM_CELL, d = (k) => { const [x, y] = k.split("_").map(Number); return (x + 0.5 - mx) ** 2 + (y + 0.5 - my) ** 2; };
  return out.length > 64 ? out.sort((a, b) => d(a) - d(b)).slice(0, 64) : out;
}
// (declared before the buildings' code that uses them: bkmUpdate can run while the page is still starting)
const churches = { loaded: new Set(), hide: [], feats: [] };
// (the landmarks' models, site/landmarks.mjs: started further down, see maybeLandmarks; declared here, as houseFilter
// reads them from the start)
let landmarks = null, lmLoading = false;
// the tiles' houses: all but those a church model or a landmark's model stands in for (and none where the city's model
// is shown)
function houseFilter() {
  const hide = landmarks ? [...new Set([...churches.hide, ...landmarks.hide()])] : churches.hide;
  return ["all", ["!=", ["get", "hide_3d"], true], ...(hide.length ? [["match", ["id"], hide, false, true]] : [])];
}
let bkmActive = false;
const bkmIn = new Map();   // the cells now in the map's source, with their parts' ids
function bkmUpdate() {
  const z = map.getZoom(), c = map.getCenter(), on = bkmOn && bkmReady && z >= 14.5 && inWien([c.lng, c.lat]);
  bkmActive = on;
  gbM?.houses?.();   // (the Gemeindebauten's bodies: over the model as it is, over the tiles' houses grown to their height)
  // the tiles' houses step aside where the city's model stands; the church models stay (with roofs and spires, finer
  // than the model's blocks), and the model's parts inside a church are left out
  if (map.getLayer("haus-3d")) map.setFilter("haus-3d", on ? ["<", ["zoom"], 0] : houseFilter());
  if (!map.getSource("bkm")) {
    if (!on) return;
    map.addSource("bkm", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "haus-wien", type: "fill-extrusion", source: "bkm", minzoom: 14,
      paint: { "fill-extrusion-color": ["interpolate", ["linear"], ["get", "h"], 4, HOUSE[0], 30, HOUSE[1], 90, HOUSE[2]],
               "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "b"], "fill-extrusion-vertical-gradient": true } },
      map.getLayer("route-casing") ? "route-casing" : undefined);
  }
  map.setLayoutProperty("haus-wien", "visibility", on && (navTilt || map.getPitch() > 8) ? "visible" : "none");
  if (!on) return;
  // the cells in view and one around it; far ones leave memory once there are many
  const want = nearCells(1);
  if (want.length > 64) return;
  const seq = ++bkmSeq;
  // only what changed goes to the map: the cells come and go as a whole (by their parts' ids), instead of all the
  // parts in view sent again at every move (tens of thousands, a stutter each time)
  const show = () => {
    if (seq !== bkmSeq) return;
    const ready = want.filter((k) => Array.isArray(bkmCells.get(k)));
    const key = ready.join(",");
    if (key === bkmShown) return;
    const src = map.getSource("bkm");
    if (bkmShown === "" && bkmIn.size) { src.setData({ type: "FeatureCollection", features: [] }); bkmIn.clear(); }   // (all again: the churches changed)
    bkmShown = key;
    const add = [], remove = [];
    for (const [k, ids] of bkmIn) if (!ready.includes(k)) { remove.push(...ids); bkmIn.delete(k); }
    for (const k of ready) if (!bkmIn.has(k)) { const fs = bkmCells.get(k).filter((f) => !inChurch(f) && !landmarks?.covers(f)); add.push(...fs); bkmIn.set(k, fs.map((f) => f.id)); }
    if (add.length || remove.length) { src.updateData({ add, remove }); gbM?.cellsIn?.(ready); }
    if (bkmCells.size > 120) for (const k of bkmCells.keys()) if (!want.includes(k) && !bkmIn.has(k) && Array.isArray(bkmCells.get(k))) bkmCells.delete(k);
  };
  // (each part an id from its cell and its place in it)
  const withIds = (k) => (pack) => { const [x, y] = k.split("_").map(Number), base = ((x - 1500) * 1000 + (y - 4700)) * 100000; return bkmDecode(pack).map((f, i) => ((f.id = base + i), f)); };
  Promise.all(want.map((k) => loadCell(bkmCells, k, `/data/wien/bkm/${k}.json?v=${DV}`, withIds(k)))).then(show);
  show();
}
// (a camera of its own ends a move with every frame: then once a second)
map.on("moveend", () => { if (camLed()) { const t = performance.now(); if (t - (bkmUpdate.at || 0) < 1000) return; bkmUpdate.at = t; } bkmUpdate(); });
map.once("idle", bkmUpdate);

/* ---------- the U-Bahn's viaducts (the Gürtel's Stadtbahnbögen and the others): deck, piers and arches as blocks,
   from scripts/viaducts.py, per cell of 0.01 degrees, loaded close up in a tilted view in Wien. The trains run on
   top of them (see vehicles.mjs) */
// the viaducts (and the trains up on them) belong to the detailed view of Wien (the setting for the city's building model)
const VIADUCTS = true, viaOn = () => bkmOn;
const viaCells = new Map();
let viaShown = "", viaSeq = 0;
let viaIndex = null, viaGroundWas = null;
// the U-Bahn's track on the ground leaves out the stretches up on a viaduct or ramp while those are shown
const ON_RAILS_F = ["!=", ["coalesce", ["get", "kind"], ""], "trolleybus"];
function viaGround(up) {
  if (up === viaGroundWas || !map.getLayer("ubahn-bett")) return;
  viaGroundWas = up;
  for (const id of ["ubahn-bett", "ubahn-schwellen", "ubahn-schiene-1", "ubahn-schiene1"]) if (map.getLayer(id)) map.setFilter(id, up ? ["all", ["!=", ["get", "via"], 1], ON_RAILS_F] : ON_RAILS_F);
}
async function viaUpdate() {
  const z = map.getZoom(), c = map.getCenter(), on = VIADUCTS && viaOn() && z >= 14.5 && map.getPitch() > 8 && inWien([c.lng, c.lat]);
  viaGround(on);   // (only while the viaducts are drawn: flat from above the track stays on the ground)
  if (!map.getSource("viadukt")) {
    if (!on) return;
    map.addSource("viadukt", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "viadukt", type: "fill-extrusion", source: "viadukt", minzoom: 14.5,
      // (the arches in a light ochre as the Stadtbahn's, the bed grey, the rails steel, the railings green, the
      // cornice lighter, the ramps and embankments a little darker, the Donau bridges' girders and piers concrete;
      // the other lines' newer viaducts: decks and walls of light concrete, their piers darker, parapets of pale steel)
      paint: { "fill-extrusion-color": ["match", ["get", "k"], 1, "#8F8B84", 2, "#3A4048", 3, "#3E5E4C", 4, "#F2EDE0", 5, "#D6CBB0", 6, "#B9BDBF", 7, "#CDCEC9", 8, "#A9ADAD", 9, "#9BA5AB", "#E3D7BB"], "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "b"],
               "fill-extrusion-vertical-gradient": true, "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.2, 1] } },
      map.getLayer("haus-3d") ? "haus-3d" : undefined);
  }
  map.setLayoutProperty("viadukt", "visibility", on ? "visible" : "none");
  if (!on) return;
  const have = await (viaIndex ??= fetch(`/data/wien/viaducts.json?v=${DV}`).then((r) => (r.ok ? r.json() : {})).then((j) => new Set(j.cells || [])).catch(() => new Set()));
  const want = nearCells(0).filter((k) => have.has(k));
  if (want.length > 64) return;
  const seq = ++viaSeq;
  const show = () => {
    if (seq !== viaSeq) return;
    const ready = want.filter((k) => Array.isArray(viaCells.get(k)));
    const key = ready.join(",");
    if (key === viaShown) return;
    viaShown = key;
    map.getSource("viadukt").setData({ type: "FeatureCollection", features: ready.flatMap((k) => viaCells.get(k)) });
  };
  const decode = (pack) => (pack.p || []).map(([base, top, ring, kind]) => { const f = bkmDecode({ p: [[top, base, ring]] })[0]; f.properties.k = kind || 0; return f; });
  Promise.all(want.map((k) => loadCell(viaCells, k, `/data/wien/viaducts/${k}.json?v=${DV}`, decode))).then(show);
  show();
}
map.on("moveend", viaUpdate);
map.on("pitchend", viaUpdate);
map.once("idle", viaUpdate);

/* ---------- blips on the roofs: a blip is drawn over everything, so one standing on the ground inside a house
   shines through the walls in front of it when the map is tilted. In 3D each blip in a building sits on its roof
   instead. The heights come from the map's own building tiles, for the places in view, worked out once each ---------- */
let roofT = 0;
function roofBlips() {
  clearTimeout(roofT);
  roofT = setTimeout(() => {
    // (while a camera of its own leads, the navigation's too, at most every 3 s: it reads every house in view)
    if (camLed()) { const t = performance.now(); if (t - (roofBlips.at || 0) < 3000) return; roofBlips.at = t; }
    const src = map.getSource("pois");
    if (!src?.updateData || map.getZoom() < 15 || map.getPitch() < 8) return;
    const b = map.getBounds(), w = b.getWest(), e = b.getEast(), so = b.getSouth(), no = b.getNorth();
    const cell = 0.0005, grid = new Map(), todo = [];
    // (the saved places' hearts as well: they stand on the same roofs)
    for (const f of [...FEATS, ...FAV_FEATS]) {
      if (f.properties.h !== undefined) continue;
      const [x, y] = f.geometry.coordinates;
      if (x < w || x > e || y < so || y > no) continue;
      todo.push(f);
      const k = Math.floor(x / cell) + ":" + Math.floor(y / cell);
      (grid.get(k) || grid.set(k, []).get(k)).push(f);
    }
    if (!todo.length) return;
    const inRing = (x, y, r) => {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    const roof = new Map();
    const city = map.getSource("bkm") && map.getLayoutProperty("haus-wien", "visibility") === "visible";
    for (const bf of city ? map.querySourceFeatures("bkm") : map.querySourceFeatures("omt", { sourceLayer: "building" })) {
      const h = city ? bf.properties.h : bf.properties.render_height;
      if (!(h > 0) || bf.properties.hide_3d) continue;
      const polys = bf.geometry.type === "Polygon" ? [bf.geometry.coordinates] : bf.geometry.type === "MultiPolygon" ? bf.geometry.coordinates : [];
      for (const poly of polys) {
        const ring = poly[0];
        let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
        for (const [x, y] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++)
          for (const f of grid.get(gx + ":" + gy) || []) {
            const [x, y] = f.geometry.coordinates;
            if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && h > (roof.get(f) || 0) && inRing(x, y, ring)) roof.set(f, h);
          }
      }
    }
    // the tiles in view are all there once the map is idle: a place in none of their buildings stands outside
    const update = [];
    let favRoof = false;
    for (const f of todo) {
      const h = Math.round(roof.get(f) || 0);
      f.properties.h = h;
      if (f.id === undefined) { favRoof ||= h > 0; continue; }
      if (h) update.push({ id: f.id, addOrUpdateProperties: [{ key: "h", value: h }] });
    }
    if (update.length) src.updateData({ update });
    if (favRoof) map.getSource("favs")?.setData(favData());
  }, 250);
}
map.on("idle", roofBlips);
let introMoving = false;
// box: [west, south, east, north] to load an area other than the screen (the landing spot of the start flight)
async function loadCells(box) {
  // (none while flying along: the camera crosses a cell every few seconds, and the blips are hidden then anyway)
  if (flying || inFlight()) return;
  if (introMoving && !box) return;
  if (!META || (!box && map.getZoom() < LEVELS[1] - 0.6)) return;
  const bb = map.getBounds();
  const b = box ? { getWest: () => box[0], getSouth: () => box[1], getEast: () => box[2], getNorth: () => box[3] } : bb;
  // the world takes Austria's overview places (stations, sights) only once someone zooms in there
  if (WORLD && !CELLS.has("top")) {
    const c = map.getCenter();
    if (c.lng > 9.4 && c.lng < 17.3 && c.lat > 46.3 && c.lat < 49.1) {
      CELLS.set("top", "loading");
      fetch(AT("top")).then((r) => r.json()).then((top) => { CELLS.set("top", "ok"); addPlaces(top); refreshPlaces(); }).catch(() => CELLS.delete("top"));
    }
  }
  const C = META.cell, have = META.have;
  // half a screen extra on every side, so panning and zooming out find the places already there
  const mx = (b.getEast() - b.getWest()) / 2, my = (b.getNorth() - b.getSouth()) / 2;
  const want = [];
  for (let x = Math.floor((b.getWest() - mx) / C); x <= Math.floor((b.getEast() + mx) / C); x++)
    for (let y = Math.floor((b.getSouth() - my) / C); y <= Math.floor((b.getNorth() + my) / C); y++) {
      const k = `${x}_${y}`;
      if (have.has(k) && !CELLS.has(k)) want.push(k);
    }
  for (const k of want.slice(0, 16)) {
    CELLS.set(k, "loading");
    fetch(`/data/at/c/${k}.json?v=${DV}`).then((r) => r.json()).then((pack) => { CELLS.set(k, "ok"); addPlaces(pack, k); refreshPlaces(); })
      .catch(() => CELLS.delete(k));
  }
}

// Austria's border for the world page: the tiles' own points only outside it, so nothing shows twice
let AT_AREA = null;
if (!ISLE) fetch(`/data/at/outline.json?v=${DV}`).then((r) => r.json()).then((fc) => {
  const ring = fc.features[0].geometry.coordinates[0].filter((_, i) => i % 4 === 0);
  ring.push(ring[0]);
  AT_AREA = { type: "Polygon", coordinates: [ring] };
  applyFilters();
}).catch(() => {});
// navigating by car or by bike: only what helps on the road. By car the fuel and charging stations, by bike none (the
// saved places, the traffic lights and the speed cameras have their own layers and stay); on foot all as before.
// Set by startNav and stopNav; the legend's choice (shown) and the link stay as they are
let navKinds = null;
function poiFilter(i) {
  if (navKinds) {
    if (POI_LAYERS[i] === "pois-w") return navKinds.length && AT_AREA ? ["all", ["in", WORLD_KIND, ["literal", navKinds]], ["!", ["within", AT_AREA]]] : NONE;
    if (POI_LAYERS[i] === "flughafen-w") return NONE;
    return i === 0 && navKinds.length ? ["in", ["get", "k"], ["literal", navKinds]] : NONE;
  }
  // airports of the world from the tiles (those in Austria come with our own data): the ones with an IATA code
  if (POI_LAYERS[i] === "flughafen-w") {
    if (!AT_AREA || (shown && !shown.has("flughafen"))) return NONE;
    return ["all", ["has", "iata"], ["match", ["get", "class"], ["international", "public", "regional"], true, false], ["!", ["within", AT_AREA]]];
  }
  if (POI_LAYERS[i] === "pois-w") {
    if (!AT_AREA || (shown && !shown.size)) return NONE;
    const kinds = shown ? ["in", WORLD_KIND, ["literal", [...shown]]] : ["all", ["!=", WORLD_KIND, ""], ["!", ["in", WORLD_KIND, ["literal", [...DIETS]]]]];
    // a swimming pool in the tiles is mostly someone's garden pool: only named ones (public baths) get a blip
    const notPrivatePool = ["any", ["!=", ["get", "subclass"], "swimming_pool"], ["has", "name"]];
    return ["all", kinds, notPrivatePool, ...(shown ? [] : [WORLD_THIN]), ["!", ["within", AT_AREA]]];
  }
  if (!shown) return ["all", ["==", ["get", "t"], i], ["!", ["in", ["get", "k"], ["literal", [...DIETS]]]], ["any", ["!=", ["get", "k"], "bus"], [">=", ["zoom"], BUS_FROM]]];
  if (!shown.size) return NONE;
  const pick = ["in", ["get", "k"], ["literal", [...shown]]];
  // with only a few kinds chosen there is room to show them from any distance, all in the top layer
  if (shown.size <= 3) return i === 0 ? pick : NONE;
  return ["all", ["==", ["get", "t"], i], pick];
}
function writeShowToLink() {
  const p = hashParams();
  // (the map's own default, the public kinds alone, is not written: the link stays short)
  const isDefault = shown && shown.size === PUBLIC_KINDS.length && PUBLIC_KINDS.every((k) => shown.has(k));
  if (shown && !isDefault) p.set("show", shown.size ? [...shown].join(",") : "none"); else p.delete("show");
  writeHash(p);
}
map.on("moveend", () => { if (shown) setTimeout(writeShowToLink, 0); });
function applyFilters() {
  if (!map.getLayer("pois-0")) return;
  // a kind you picked on purpose shows from regional zoom; everything else waits for city zoom
  map.setLayerZoomRange("pois-0", shown ? 8.5 : LEVELS[0], 24);
  if (map.getLayer("pois-w")) map.setLayerZoomRange("pois-w", shown ? 8.5 : LEVELS[0], 24);
  POI_LAYERS.forEach((id, i) => map.setFilter(id, poiFilter(i)));
  if (radar?.getLayer("pois-0")) POI_LAYERS.forEach((id, i) => { if (radar.getLayer(id)) radar.setFilter(id, poiFilter(i)); });
  writeShowToLink();
  let count = 0;
  for (const c of CATS) if (shown ? shown.has(c.key) : !DIETS.has(c.key)) count += c.n;
  $("legendTotal").textContent = WORLD ? "" : fmt(count);
  const allN = document.querySelector(".list-all .n");
  if (allN) allN.textContent = WORLD ? "" : fmt(CATS.reduce((s, c) => s + (DIETS.has(c.key) ? 0 : c.n), 0));
  for (const b of document.querySelectorAll(".kind[data-key]")) {
    const k = b.dataset.key;
    b.setAttribute("aria-pressed", String(k ? (shown ? shown.has(k) : !DIETS.has(k)) : !shown));
  }
  chargeBlips();
}

const AT_COUNTS = {};
document.querySelector(".legend-title").textContent = FOCUS ? placeName(FOCUS.name) : CITY.name;
$("bezirk").textContent = FOCUS ? placeName(FOCUS.name) : CITY.name;
map.on("load", async () => {
  const data = await poiData;
  META = data;
  // (the cells' names as a set, made once: asked for on every move of the map)
  META.have = new Set(data.cells);
  CATS = data.cats;
  GROUPS = data.groups.map((g) => tr(g));
  for (const c of CATS) c.label = catLabel(c.key, c.label);
  for (const c of CATS) AT_COUNTS[c.key] = c.n;
  // a city page counts the places of its own city, not those of all Austria
  if (!TILE_MODE && !WORLD && CITY.kinds) for (const c of CATS) c.n = CITY.kinds[c.key] || 0;
  await Promise.all(CATS.map((cat) => new Promise((done) => {
    const img = new Image(64, 64);
    img.onload = () => { try { map.addImage("cat-" + cat.key, img, { pixelRatio: 2 }); IMAGES.set(cat.key, img); } catch (err) { console.warn(err); } done(); };
    img.onerror = () => { console.warn("icon failed", cat.key); done(); };
    // (tram and bus stops: a dot on the map, the pictogram only in the legend and the card. There are over two
    // thousand of them in Wien, and their signs papered over the streets and the Gemeindebauten)
    img.src = svgUrl(DOT_STOPS[cat.key] ? dotSvg(DOT_STOPS[cat.key]) : iconSvg(cat));
  })));
  // FROM is written in desktop zooms; the tier index is what counts, so phones (other LEVELS) work the same way
  const DESK = [0, 12.4, 15, 16.3];
  levelOf = (k) => { const i = DESK.indexOf(FROM[k] ?? 16.3); return i < 0 ? 3 : i; };
  addPlaces(data.top);
  map.addSource("pois", { type: "geojson", data: poiFC = { type: "FeatureCollection", features: FEATS.slice() } });
  pushed = FEATS.length;
  // the places where the start flight lands come right away, so the blips are there when the camera arrives
  loadCells([HOME.center[0] - 0.07, HOME.center[1] - 0.045, HOME.center[0] + 0.07, HOME.center[1] + 0.045]);
  map.on("moveend", () => loadCells());
  let cellT = 0;
  map.on("move", () => { const now = performance.now(); if (now - cellT > 400) { cellT = now; loadCells(); } });
  map.addLayer({ id: "names", type: "line", source: "omt", "source-layer": "transportation_name",
    filter: ["has", "name"], paint: { "line-opacity": 0, "line-width": 14 } });
  setupStreetNames();   // (the setting "Straßennamen", see there)
  map.addLayer({ id: "haus-3d", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 14,
    filter: ["!=", ["get", "hide_3d"], true],
    paint: { "fill-extrusion-color": heightRamp, "fill-extrusion-height": ["coalesce", ["get", "render_height"], 12],
             "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-vertical-gradient": true,
             // (solid, pale: translucent extrusions are drawn and blended tile by tile in MapLibre, which draws a seam
             // along every tile edge across the houses in a tilted view; the pale colour alone makes them stand back)
             "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, 1] } }, "route-casing");
  // one layer per distance, the close-up kinds at the bottom: where blips would overlap, the rarer kind keeps the spot
  if (!ISLE) {
    // the world outside Austria: one layer of blips from the tiles' own points of interest, from street level
    // airports come in with the other far-view blips (as in Austria), not across a whole continent
    map.addLayer({ id: "flughafen-w", type: "symbol", source: "omt", "source-layer": "aerodrome_label", minzoom: LEVELS[0], filter: NONE,
      layout: { "icon-image": "cat-flughafen", "icon-size": ["interpolate", ["linear"], ["zoom"], LEVELS[0], .6, 13, .72], "icon-allow-overlap": false,
                "text-field": ["get", "iata"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.25], "text-anchor": "top", "text-optional": true },
      paint: { "text-color": "#F5F8FC", "text-halo-color": C.ink, "text-halo-width": 1.4 } });
    map.addLayer({ id: "pois-w", type: "symbol", source: "omt", "source-layer": "poi", minzoom: 14, filter: NONE,
      layout: { "icon-image": ["concat", "cat-", WORLD_KIND], "icon-size": ["interpolate", ["linear"], ["zoom"], 14, .64, 16, .78],
                // (where blips collide the rarer tier keeps the spot, as with Austria's own: sights, then stations and museums)
                "symbol-sort-key": ["+", ["*", 100, WORLD_TIER], ["min", WORLD_RANK, 99]], // (a wide screen at zoom 14 keeps more room round each: some 300 blips instead of 700, about as many as
                // a phone's 150 to 200 for its size; closer in the room shrinks as usual)
                "icon-padding": ["interpolate", ["linear"], ["zoom"], 14, innerWidth > 900 ? 10 : 2, 15.5, 2], "icon-allow-overlap": false } });
  }
  // (on a city page only while the middle of the view lies outside Austria: Vienna's own blips never wait for the
  // tiles' points to be sorted out, inside Austria they are never shown anyway)
  if (!WORLD && !ISLE) {
    let was = null;
    const sync = () => {
      const c = map.getCenter(), out = c.lng < AT_BOX[0][0] || c.lng > AT_BOX[1][0] || c.lat < AT_BOX[0][1] || c.lat > AT_BOX[1][1];
      if (out === was) return;
      was = out;
      for (const id of ["pois-w", "flughafen-w"]) map.setLayoutProperty(id, "visibility", out ? "visible" : "none");
    };
    sync(); map.on("moveend", sync);
  }
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    map.addLayer({ id: POI_LAYERS[i], type: "symbol", source: "pois", minzoom: LEVELS[i], filter: NONE,
      layout: { "icon-image": ["concat", "cat-", ["get", "k"]], "icon-size": ["interpolate", ["linear"], ["zoom"], 10, .52, 13, .64, 16, .78],
                // stations win when blips collide: U-Bahn, S-Bahn and tram first, then the rest in legend order
                "symbol-sort-key": SORT_KEY,
                "icon-padding": ["interpolate", ["linear"], ["zoom"], 14, 1, 18, 5], "icon-allow-overlap": false,
                // on its building's roof in 3D (see roofBlips)
                "symbol-height-offset": ["coalesce", ["get", "h"], 0] } });
  }
  if (map.getLayer("player")) { map.moveLayer("player-shadow"); map.moveLayer("player"); }
  setupFavs();   // the saved places over the blips (see "the saved places on the map")
  startEvents();   // the events over them (see "events")
  // a link to one Anlage (?gb=<key>, from the list at /gb/): the map goes there and opens its card
  const gbKey = new URLSearchParams(location.search).get("gb");
  if (gbKey) gemeindebauten().then(async (m) => {
    if (!m) return;
    // (a link to an Anlage shows the Gemeindebauten, also where they were switched off)
    if (!gemeindebautenOn()) setGemeindebauten(true);
    await m.load();
    const i = m.find(gbKey), a = i >= 0 ? m.anlage(i) : null;
    if (!a) return;
    // (a link from the list names the view itself, #map=: the map started there. A bare ?gb= goes there now)
    if (!/(^|[#&])map=/.test(hashAtStart)) map.jumpTo({ center: a.pos, zoom: 16.6 });
    await m.update();
    openGemeindebau(i);
  });
  startGemeindebauten();   // Wien's Gemeindebauten on the ground and over the roofs (see "gemeindebauten")
  // place names from the map tiles, for the readout outside the city districts we know
  map.addLayer({ id: "places-q", type: "circle", source: "omt", "source-layer": "place",
    filter: ["match", ["get", "class"], WORLD ? ["country", "state", "city", "town", "village", "suburb", "quarter", "neighbourhood", "hamlet"] : ["city", "town", "village", "suburb", "quarter", "neighbourhood", "hamlet"], true, false],
    paint: { "circle-radius": 1, "circle-opacity": 0 } });
  // (the blip under the pointer, drawn larger: one feature in a source of its own. A filter on "pois" made MapLibre lay
  // out every blip of the city again on each new blip under the pointer, and on a phone after every tap)
  map.addSource("hover-blip", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({ id: "pois-hover", type: "symbol", source: "hover-blip",
    layout: { "icon-image": ["concat", "cat-", ["get", "k"]], "icon-size": 1.12, "icon-allow-overlap": true, "icon-ignore-placement": true,
              "symbol-height-offset": ["coalesce", ["get", "h"], 0] } });
  if (shown) {
    const had = shown.size;
    for (const k of [...shown]) if (!CATS.some((c) => c.key === k)) shown.delete(k);
    if (had && !shown.size) shown = null;
  }
  buildLegend();
  setupRadarBlips();
  applyFilters();
  setBuildings();
  updateWhere();
  loadCells();
  // (and where the same is said in words: the list "In der Nähe", site/near.mjs)
  map.getCanvas().setAttribute("aria-label", tr("Karte von {city}. Ziehen zum Verschieben, Mausrad zum Zoomen, rechte Maustaste zum Drehen und Kippen. Klick setzt einen Wegpunkt.", { city: CITY.name })
    + " " + tr("Als Text: die Liste „In der Nähe“, Taste {key}.", { key: keyName(keyBinds().near || "i") }));
  // the loading screen steps aside once the live map has drawn its first full frame
  map.once("idle", () => {
    const poster = $("poster");
    if (poster) { poster.classList.add("gone"); setTimeout(() => poster.remove(), 500); }
    // a short, calm move over ground that is already loaded: no new tiles, nothing reloads on the way
    if (intro) setTimeout(() => {
      introMoving = true;
      // during the flight only the ground is drawn, at one pixel per point: houses, churches and blips come in when
      // it lands, and the screen goes sharp again. Each frame of the flight stays light, also on a slow phone.
      const heavy = ["haus-3d", "kirchen", ...POI_LAYERS].filter((id) => map.getLayer(id));
      for (const id of heavy) map.setLayoutProperty(id, "visibility", "none");
      map.once("moveend", () => {
        for (const id of heavy) if (id !== "haus-3d" || map.getPitch() > 8) map.setLayoutProperty(id, "visibility", "visible");
        setBuildings();
      });
      map.flyTo({ ...HOME, duration: innerWidth <= 640 ? 2800 : 3600, curve: 1.25, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), essential: true });
      map.once("moveend", () => { introMoving = false; loadCells(); syncRadar(); });
    }, 350);
  });
  if (TILE_MODE && !hadHash) {
    const wide = innerWidth > 640;
    map.fitBounds([[9.53, 46.37], [17.16, 49.02]], { padding: { left: wide ? 260 : 16, right: wide ? 70 : 60, top: 40, bottom: wide ? 40 : 90 }, duration: 0 });
  }
});

/* ---------- legend ---------- */
function buildLegend() {
  const list = $("legendList");
  const row = (key, label, n, src) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button"; b.className = "kind"; b.dataset.key = key ?? "";
    if (src) { const i = document.createElement("img"); i.src = src; i.alt = ""; b.append(i); } else { const s = document.createElement("span"); s.className = "dot"; b.append(s); }
    const t = document.createElement("span"); t.className = "label"; t.textContent = label;
    const c = document.createElement("span"); c.className = "n"; c.textContent = n >= 0 ? fmt(n) : "";
    b.append(t, c);
    // with everything on, "Alle" hides all blips (empty Set) and clicking "Alle" again brings them all back;
    // clicking a single kind picks just that kind (later clicks add or drop kinds)
    b.addEventListener("click", () => {
      if (!key) shown = shown === null ? new Set() : null;
      else if (!shown) shown = new Set([key]);
      else if (shown.has(key)) shown.delete(key);
      else { shown.add(key); if (shown.size === CATS.length) shown = null; }
      applyFilters();
    });
    li.append(b);
    return li;
  };
  const all = row(null, tr("Alle"), 0, null);
  all.className = "list-all";
  list.append(all, favLegend(), eventsLegend(), gemeindebautenLegend());
  renderFavList();
  const cityLinks = () => {
    const h = document.createElement("li"); h.className = "group is-more"; h.textContent = tr(TILE_MODE ? "Städte mit allen Details" : "Andere Städte");
    const ORDER = ["welt", "oesterreich", "wien", "graz", "linz", "salzburg", "innsbruck", "klagenfurt", "villach", "wels", "stpoelten", "bregenz", "eisenstadt"];
    const items = Object.values(CITIES).filter((c) => c.slug !== CITY.slug).sort((a, b) => ORDER.indexOf(a.slug) - ORDER.indexOf(b.slug)).map((c) => {
      const li = document.createElement("li"), a = document.createElement("a");
      a.className = "kind city-link"; a.href = cityUrl(c);
      // (the link stays a real link for search engines; on Austria's pages a click flies there instead of loading a
      // page; the world is a page of its own, and from the world every city's link opens its page)
      if (!WORLD && c.mode !== "world") a.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        e.preventDefault();
        if (c.mode === "tiles") map.fitBounds([[9.53, 46.37], [17.16, 49.02]], { padding: 40, pitch: 0, bearing: 0, duration: reduceMotion ? 0 : 2400 });
        else enterCity(c);
      });
      const dot = document.createElement("span"); dot.className = "dot";
      const t = document.createElement("span"); t.className = "label"; t.textContent = c.mode === "tiles" ? tr("Ganz Österreich") : c.mode === "world" ? tr("Ganze Welt") : c.name;
      a.append(dot, t); li.append(a); li.className = "is-more"; return li;
    });
    list.append(h, ...items);
    // the capitals whose Öffis move live (feeds.json): each on maps.nenaj.at/<city>, its dot in its operator's
    // colour, the source's name where the other rows have their counts; on the world page a click flies there
    const live = Object.entries(FEEDS).filter(([, f]) => f.page === "world");
    if (!live.length) return;
    const lh = document.createElement("li"); lh.className = "group is-live is-more"; lh.textContent = tr("Öffis in Europa");
    list.append(lh, ...live.map(([slug, f]) => {
      const li = document.createElement("li"), a = document.createElement("a"); li.className = "is-more";
      a.className = "kind city-link is-live"; a.href = `/${slug}`;
      if (FOCUS?.slug === slug) a.dataset.here = "1";
      if (WORLD) a.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
        e.preventDefault();
        map.flyTo({ center: f.start, zoom: innerWidth < 640 ? f.zoom - 1 : f.zoom, pitch: innerWidth < 640 ? 0 : 56, bearing: innerWidth < 640 ? 0 : -22, duration: reduceMotion ? 0 : 3200, curve: 1.4, essential: true });
        history.replaceState(history.state, "", `/${slug}${location.search}${location.hash}`);
        for (const x of list.querySelectorAll(".city-link.is-live")) x.dataset.here = x === a ? "1" : "";
      });
      const dot = document.createElement("span"); dot.className = "dot"; dot.style.setProperty("--op", f.colours?.bus || "#FF3D8F");
      const t = document.createElement("span"); t.className = "label"; t.textContent = placeName(f.name);
      const n = document.createElement("span"); n.className = "n"; n.textContent = f.source || "";
      a.append(dot, t, n); li.append(a); return li;
    }));
  };
  if (TILE_MODE) cityLinks();
  // (this map shows the public transport and the Gemeindebauten by default: the other kinds wait behind the fold
  // "Weitere Orte", site/app.css .is-more, opened once and kept open)
  const more = (c) => !PUBLIC_KINDS.includes(c.key);
  GROUPS.forEach((g, gi) => {
    const h = document.createElement("li");
    h.className = "group"; h.textContent = g;
    const kinds = CATS.filter((c) => c.group === gi && c.n !== 0);
    if (!kinds.length) return;
    if (kinds.every(more)) h.classList.add("is-more");
    list.append(h, ...kinds.map((c) => { const li = row(c.key, c.label, c.n, svgUrl(iconSvg(c))); if (more(c)) li.classList.add("is-more"); return li; }));
  });
  if (!TILE_MODE) cityLinks();
  {
    let open = false;
    try { open = localStorage.getItem("tv-legend-more") === "on"; } catch {}
    const li = document.createElement("li"); li.className = "legend-fold";
    const b = document.createElement("button"); b.type = "button"; b.className = "kind fold"; b.setAttribute("aria-expanded", String(open));
    b.append(Object.assign(document.createElement("span"), { className: "chev", "aria-hidden": "true", textContent: "▸" }),
      Object.assign(document.createElement("span"), { className: "label", textContent: tr("Weitere Orte") }));
    b.addEventListener("click", () => {
      open = !open;
      list.classList.toggle("show-more", open);
      b.setAttribute("aria-expanded", String(open));
      try { localStorage.setItem("tv-legend-more", open ? "on" : "off"); } catch {}
    });
    li.append(b);
    list.append(li);
    list.classList.toggle("show-more", open);
  }
}
const legend = $("legend");
legend.dataset.open = innerWidth < 900 ? "false" : "true";
$("legendToggle").setAttribute("aria-expanded", legend.dataset.open);
$("legendToggle").addEventListener("click", () => {
  const open = legend.dataset.open !== "true";
  legend.dataset.open = String(open);
  $("legendToggle").setAttribute("aria-expanded", String(open));
  // (on a phone the list and the search bar share the top of the screen: one at a time)
  if (open && innerWidth < 900 && !$("find").hidden) closeFind();
});

/* ---------- the blip under the pointer: drawn larger, named ---------- */
// finger: a tap on a touch screen. It looks round the finger's spot (a fingertip covers more than a blip), never at the
// mouse's enlarged blip, which stays on after a tap (no mouseout on a touch screen) and covered the blips beside it.
// Where several blips are under the finger the named one wins, then the one nearest the spot
function blipAt(point, finger = false) {
  if (!map.getLayer("pois-0")) return null;
  let f;
  if (finger) {
    const near = (box) => map.queryRenderedFeatures(box, { layers: POI_LAYERS });
    let hits = near(point);
    if (!hits.length) hits = near([[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]]);
    const far = (g) => { if (g.geometry.type !== "Point") return 0; const p = map.project(g.geometry.coordinates); return Math.hypot(p.x - point.x, p.y - point.y); };
    const named = (g) => !!(g.properties.name || g.properties["name:de"] || g.properties["name:latin"]);
    f = hits.map((g) => [g, far(g)]).sort((a, b) => named(b[0]) - named(a[0]) || a[1] - b[1])[0]?.[0];
  } else {
    // (a box of a few pixels, as the events' hit test does: a bare point made MapLibre answer with every blip of the tile)
    const near = map.queryRenderedFeatures([[point.x - 3, point.y - 3], [point.x + 3, point.y + 3]], { layers: [...POI_LAYERS, "pois-hover"] });
    f = near.sort((a, b) => a.layer.id.localeCompare(b.layer.id))[0];
  }
  if (f && (f.layer.id === "pois-w" || f.layer.id === "flughafen-w")) {
    const key = f.layer.id === "flughafen-w" ? "flughafen" : worldKind(f.properties), c = CATS.findIndex((x) => x.key === key);
    if (c < 0) return null;
    return { geometry: f.geometry, layer: f.layer, properties: { c, k: key, d: -1, i: -1, osm: tileRef(f.id), name: f.properties["name:de"] || f.properties["name:latin"] || f.properties.name || "" } };
  }
  return f || null;
}
const tip = $("tip");
let hoverI = -1, tipTimer;
function showTip(f, point) {
  if (!$("card").hidden && cardPlace?.pos && f.geometry?.coordinates
      && Math.abs(cardPlace.pos[0] - f.geometry.coordinates[0]) < 1e-6
      && Math.abs(cardPlace.pos[1] - f.geometry.coordinates[1]) < 1e-6) {
    tip.hidden = true; return;
  }
  const cat = CATS[f.properties.c];
  tip.replaceChildren(document.createTextNode(f.properties.name || cat.label));
  if (f.properties.name) { const s = document.createElement("small"); s.textContent = cat.label; tip.append(s); }
  tip.style.left = point.x + "px"; tip.style.top = point.y + "px";
  tip.hidden = false;
}
function setHover(f) {
  const i = f ? f.properties.i : -1;
  if (i === hoverI) return;
  hoverI = i;
  map.getSource("hover-blip")?.setData({ type: "FeatureCollection", features: i < 0 ? [] : [{ type: "Feature", geometry: f.geometry, properties: { ...f.properties } }] });
}
// while the map is dragged, zoomed or turned no blip is looked up: the name comes once the pointer rests on a blip
// for a moment (looked up at most once a frame), so sweeping across the map shows no flicker of names
let hoverAt = null, hoverRaf = 0;
const clearHover = () => { clearTimeout(tipTimer); setHover(null); tip.hidden = true; };
map.on("dragstart", () => { dragging = true; clearHover(); });
map.on("dragend", () => { dragging = false; });
map.on("zoomstart", clearHover);
map.on("rotatestart", clearHover);
// a finger has no hover: the mouse events a phone sends after a tap (Safari and Chrome both do) look up no blip, draw
// none larger and show no name. Before, the name came up over the card the tap had just opened and the enlarged blip
// stayed (there is no mouseout) over its neighbours; and Safari may skip the click of a tap whose mouse events change
// what is shown
let moveBy = "";
for (const ev of ["pointerdown", "pointermove"]) map.getCanvasContainer().addEventListener(ev, (e) => {
  moveBy = e.pointerType;
  if (moveBy === "touch" && (hoverI >= 0 || !tip.hidden)) clearHover();
}, { capture: true, passive: true });
map.on("mousemove", (e) => {
  pointer = e.lngLat;
  queueWhere();
  if (moveBy === "touch" || dragging || map.isMoving() || e.originalEvent.buttons) return;
  hoverAt = e.point;
  if (hoverRaf) return;
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0;
    const point = hoverAt;
    clearTimeout(tipTimer);
    // a city's marker (far out, drawn over the rest): its tag lights up, a click flies in
    const town = cityTagAt(point);
    cmHover(town);
    if (town) { setHover(null); tip.hidden = true; map.getCanvas().style.cursor = "pointer"; return; }
    // a station dot of a tapped line: its name and the vehicle's time there
    const st = map.getLayer("veh-stops") && map.queryRenderedFeatures([[point.x - 8, point.y - 8], [point.x + 8, point.y + 8]], { layers: ["veh-stops"] })[0];
    if (st) {
      setHover(null); map.getCanvas().style.cursor = "";
      tip.replaceChildren(document.createTextNode(st.properties.name), Object.assign(document.createElement("small"), { textContent: st.properties.t }));
      tip.style.left = point.x + "px"; tip.style.top = point.y + "px"; tip.hidden = false;
      return;
    }
    const fav = favAt(point);
    if (fav) {
      setHover(null); map.getCanvas().style.cursor = "pointer";
      tip.replaceChildren(document.createTextNode(fav.properties.name), Object.assign(document.createElement("small"), { textContent: tr(fav.properties.kind === "star" ? "Favorit" : "Gespeichert") }));
      tip.style.left = point.x + "px"; tip.style.top = point.y + "px"; tip.hidden = false;
      return;
    }
    const f = blipAt(point);
    if (f) {
      map.getCanvas().style.cursor = "pointer";
      // the same blip again: the name follows the pointer; a new one shows after a short rest
      if (f.properties.i === hoverI && !tip.hidden) { showTip(f, point); return; }
      tip.hidden = true;
      tipTimer = setTimeout(() => { if (!dragging && !map.isMoving()) { setHover(f); showTip(f, point); } }, 140);
    // (a tram, bus or U-Bahn under the pointer: a click opens it, see vehicles.mjs pick. Not on the world page)
    } else { map.getCanvas().style.cursor = onPlayer(point) ? "grab" : !WORLD && (vehicles?.pick?.(point) || trains?.veh.pick(point)) ? "pointer" : ""; setHover(null); tip.hidden = true; }
  });
});
map.on("mouseout", () => { setHover(null); cmHover(null); tip.hidden = true; pointer = null; queueWhere(); });

/* ---------- street graph and routes ---------- */
const SPEED = [25, 19, 14, 12, 11, 9, 8, 4, 12]; // m/s by class, in the order of roads.json "classes"
let G = null;
// loaded the first time a route is asked for, not with the page (about 400 KB and a long parse)
let graphLoad = null;
const graphReady = () => graphLoad ??= fetch(D("roads")).then((r) => r.json()).then((raw) => {
  const n = raw.n.length / 2, lon = new Float64Array(n), lat = new Float64Array(n);
  for (let i = 0, x = 0, y = 0; i < n; i++) { x += raw.n[2 * i]; y += raw.n[2 * i + 1]; lon[i] = x / 1e5; lat[i] = y / 1e5; }
  const gp = raw.g.length / 2, glon = new Float64Array(gp), glat = new Float64Array(gp);
  for (let i = 0, x = 0, y = 0; i < gp; i++) { x += raw.g[2 * i]; y += raw.g[2 * i + 1]; glon[i] = x / 1e5; glat[i] = y / 1e5; }
  const m = raw.e.length / 5, adj = Array.from({ length: n }, () => []);
  for (let e = 0; e < m; e++) {
    const a = raw.e[5 * e], b = raw.e[5 * e + 1], len = raw.e[5 * e + 2], cls = raw.e[5 * e + 3], flag = raw.e[5 * e + 4];
    const cost = len / SPEED[cls];
    if (flag !== 2) adj[a].push(b, cost, e, 0);
    if (flag !== 1) adj[b].push(a, cost, e, 1);
  }
  // a grid over the junctions, for the one nearest a point
  const cell = 0.004, grid = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.floor(lon[i] / cell) + ":" + Math.floor(lat[i] / cell);
    (grid.get(k) || grid.set(k, []).get(k)).push(i);
  }
  G = { n, lon, lat, glon, glat, go: raw.go, e: raw.e, adj, grid, cell };
  return G;
});
const KX = 111320 * Math.cos((START[1] * Math.PI) / 180), KY = 110540;
const dist = (ax, ay, bx, by) => Math.hypot((bx - ax) * KX, (by - ay) * KY);
function nearestNode(p) {
  const { grid, cell, lon, lat } = G;
  const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
  let best = -1, bd = Infinity;
  for (let r = 1; r <= 3 && best < 0; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      for (const i of grid.get(cx + dx + ":" + (cy + dy)) || []) {
        const d = dist(p[0], p[1], lon[i], lat[i]);
        if (d < bd) { bd = d; best = i; }
      }
    }
  }
  return best;
}
function route(from, to) {
  const { n, lon, lat, adj } = G;
  const s = nearestNode(from), t = nearestNode(to);
  if (s < 0 || t < 0) return null;
  const g = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), via = new Int32Array(n).fill(-1), rev = new Uint8Array(n);
  const heap = [[0, s]];
  g[s] = 0;
  const push = (item) => { heap.push(item); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const h = (i) => dist(lon[i], lat[i], lon[t], lat[t]) / 25;
  while (heap.length) {
    const [, u] = pop();
    if (u === t) break;
    const a = adj[u];
    for (let k = 0; k < a.length; k += 4) {
      const v = a[k], ng = g[u] + a[k + 1];
      if (ng < g[v]) { g[v] = ng; prev[v] = u; via[v] = a[k + 2]; rev[v] = a[k + 3]; push([ng + h(v), v]); }
    }
  }
  if (g[t] === Infinity) return null;
  const parts = [];
  let metres = 0;
  for (let v = t; v !== s; v = prev[v]) {
    const e = via[v], a = G.e[5 * e], b = G.e[5 * e + 1];
    metres += G.e[5 * e + 2];
    const pts = [[lon[a], lat[a]]];
    for (let q = G.go[e]; q < G.go[e + 1]; q++) pts.push([G.glon[q], G.glat[q]]);
    pts.push([lon[b], lat[b]]);
    parts.push(rev[v] ? pts.reverse() : pts);
  }
  const line = [from];
  for (const p of parts.reverse()) line.push(...p);
  line.push(to);
  const snapA = dist(from[0], from[1], lon[s], lat[s]), snapB = dist(to[0], to[1], lon[t], lat[t]);
  return { line, metres: metres + snapA + snapB, seconds: g[t] + (snapA + snapB) / 1.4, snapA, snapB };
}

/* ---------- you: only your real position (after you allow it), never a made-up one ---------- */
const player = { pos: null, heading: 0 };
// a start you chose yourself (search, map, a blip); used when there is no real position or you prefer another start
let startPick = null; // { pos, name }
const origin = () => startPick?.pos || player.pos;
// "you are here": a round puck with a white rim and a soft cone for the way you face
const PLAYER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">
  <defs><radialGradient id="c" cx="24" cy="24" r="22" gradientUnits="userSpaceOnUse"><stop offset=".25" stop-color="#FF3F9B" stop-opacity=".55"/><stop offset="1" stop-color="#FF3F9B" stop-opacity="0"/></radialGradient></defs>
  <path d="M24 24 L12.5 3.5 A22 22 0 0 1 35.5 3.5 Z" fill="url(#c)"/>
  <circle cx="24" cy="24" r="9.5" fill="#0A121E" opacity=".25"/>
  <circle cx="24" cy="24" r="8" fill="#FF3F9B" stroke="#fff" stroke-width="3.2"/>
</svg>`;
function playerData() {
  return player.pos ? { type: "Feature", geometry: { type: "Point", coordinates: player.pos }, properties: { h: player.heading } } : empty;
}
function showPlayer() { map.getSource("player")?.setData(playerData()); syncRadar(); }
function addPlayerLayer() {
  const img = new Image(96, 96);
  img.onload = () => {
    if (!map.hasImage("player")) map.addImage("player", img, { pixelRatio: 3 });
    map.addSource("player", { type: "geojson", data: playerData() });
    map.addLayer({ id: "player-shadow", type: "circle", source: "player",
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 10, 17, 22], "circle-color": "#FF3F9B", "circle-opacity": 0.16, "circle-pitch-alignment": "map" } });
    map.addLayer({ id: "player", type: "symbol", source: "player",
      layout: { "icon-image": "player", "icon-rotate": ["get", "h"], "icon-rotation-alignment": "map", "icon-pitch-alignment": "map",
                "icon-allow-overlap": true, "icon-ignore-placement": true,
                // grows with the city when you zoom in, like a thing on the street, not a sticker on the glass
                "icon-size": ["interpolate", ["exponential", 1.6], ["zoom"], 11, .75, 15, 1.05, 17, 1.7, 19, 3.2] } });
  };
  img.src = svgUrl(PLAYER_SVG);
}
map.on("load", addPlayerLayer);
function onPlayer() { return false; }
let dragging = false;
function setHeading(deg) { player.heading = deg; showPlayer(); }
const bearingOf = (a, b) => (Math.atan2((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) * 180) / Math.PI;

/* ---------- waypoint ---------- */
let waypoint = null; // { pos, name, marker }
const wpEl = document.createElement("div");
wpEl.className = "waypoint";
// the destination: a round marker with a flag, a ring of four arcs turning slowly around it, the distance below and
// the place's name beside it
wpEl.innerHTML = '<svg class="wp-ring" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3a17 17 0 0 1 14.7 8.5M37 20a17 17 0 0 1-8.5 14.7M20 37a17 17 0 0 1-14.7-8.5M3 20a17 17 0 0 1 8.5-14.7"/></svg>' +
  '<svg class="wp-core" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5"/><path d="M9 17.5V6.5m0 0.4c2.6-1.4 4.4 1.2 7 0v5.6c-2.6 1.2-4.4-1.4-7 0"/></svg>' +
  '<span class="wp-label"></span><span class="wp-name"></span>';
wpEl.title = "Wegpunkt. Klicken zum Entfernen";
// subpixel placement: a marker rounded to whole pixels shivers while a tilted map turns and glides under it
const wpMarker = new maplibregl.Marker({ element: wpEl, anchor: "center", subpixelPositioning: true });
wpEl.addEventListener("click", (e) => { e.stopPropagation(); clearWaypoint(); });
// the goal and how you go live in the link, so a reload (or a shared link) brings the route back
function linkParam(key, value) {
  const p = hashParams();
  if (value == null || value === "") p.delete(key); else p.set(key, value);
  writeHash(p);
}
function clearWaypoint() {
  $("trip")._sheet?.leaving();   // (on a phone it slides out at the height it shows now)
  // (the goal's own marker clicked while navigating: the navigation ends with it)
  if (nav.on) stopNav();
  waypoint = null;
  gpsWarm(false);
  linkParam("ziel"); linkParam("zn");
  $("tripShare").hidden = true; if (shareFor?.btn === $("tripShare")) closeShare();
  $("goalInput").value = "";
  $("tripDist").textContent = "";   // (or the last route's time and length waits for the next planner)
  $("tripOptions").hidden = true; $("tripAsk").hidden = true;
  transitSeq++;
  tripBusy(false);
  clearTransit();
  $("tripLegs").hidden = true;
  wpMarker.remove();
  setRoute(null);
  $("trip").hidden = true;
  $("trip").classList.remove("peek", "expanded");
  syncTripFold();
  syncRadar();
}
async function setWaypoint(pos, name) {
  // (another goal than the link's: a destination kept behind a charger stop no longer applies)
  const was = lonLat(hashParams().get("ziel"));
  if (!was || dist(was[0], was[1], pos[0], pos[1]) > 30) { linkParam("weiter"); linkParam("wn"); }
  waypoint = { pos, name };
  $("tripShare").hidden = false;
  linkParam("ziel", `${pos[0].toFixed(5)},${pos[1].toFixed(5)}`); linkParam("zn", name || null);
  wpEl.querySelector(".wp-name").textContent = name || "";
  wpEl.querySelector(".wp-label").textContent = "";
  wpMarker.setLngLat(pos).addTo(map);
  await graphReady().catch(() => {});
  updateRoute();
}
// a route as drawn: where many short straight pieces turn (a roundabout, a tight bend, which the map data draws as a
// polygon) the corners are cut round, twice; long straights and single sharp turns keep their corners. Only the
// drawing: directions and navigation use the route as it is
function rounded(line) {
  const kx = 111320 * Math.cos(48 * Math.PI / 180), ky = 110540;
  let pts = line;
  for (let it = 0; it < 2; it++) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
      const ux = (b[0] - a[0]) * kx, uy = (b[1] - a[1]) * ky, vx = (c[0] - b[0]) * kx, vy = (c[1] - b[1]) * ky;
      const la = Math.hypot(ux, uy), lb = Math.hypot(vx, vy);
      const turn = la && lb ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (la * lb)))) * 180 / Math.PI : 0;
      if (la > 0.5 && lb > 0.5 && la < 35 && lb < 35 && turn > 6 && turn < 120)
        out.push([a[0] + (b[0] - a[0]) * 0.75, a[1] + (b[1] - a[1]) * 0.75], [b[0] + (c[0] - b[0]) * 0.25, b[1] + (c[1] - b[1]) * 0.25]);
      else out.push(b);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}
let routeLine = null;   // the route on screen, for the chargers on the way
let routeFacts = null;  // its length and time, for a shared link's preview
function setRoute(r) {
  routeLine = r?.line || null;
  routeFacts = r ? { metres: r.metres || 0, seconds: r.seconds || 0 } : null;
  showAbroad(!!r && leavesAustria([r.line, ...(r.walk || [])]));
  const mode = r?.profile === "foot" ? "fuss" : r?.profile === "bike" ? "rad" : "auto";
  const fc = r ? { type: "FeatureCollection", features: [
    { type: "Feature", geometry: { type: "LineString", coordinates: rounded(r.line) }, properties: { mode } },
    ...(r.walk || []).map((w) => ({ type: "Feature", geometry: { type: "LineString", coordinates: rounded(w) }, properties: { mode: "fuss" } })),
  ] } : empty;
  map.getSource("route")?.setData(fc);
  // (the minimap is hidden while navigating: its copy of the route after the flight in, not a second map drawn in it)
  whenLanded(() => radar?.getSource("route")?.setData(fc));
  // (the roadworks: some tens of milliseconds on a phone for a long route, after the flight in)
  const line = r && mode === "auto" ? r.line : null;
  worksReady = new Promise((done) => whenLanded(() => showRoadworks(line).catch(() => {}).then(done)));
  // (a weather warning on the way, every way of travelling: site/live-at.mjs)
  whenLanded(() => liveAtRoute(r));
}
let worksReady = Promise.resolve();   // (the roadworks on the route on screen are looked up)
// Car routes: the city's own street graph when both ends lie on it; otherwise (all of maps.nenaj.at, a point
// far from any street in the graph, or no way found) the FOSSGIS OSRM server through our Worker. Never a straight line.
let carSeq = 0;
async function osrmRoute(from, to, profile = "car") {
  const r = await api(`/api/route?profile=${profile}&from=${fmtCoord(from)}&to=${fmtCoord(to)}${SCOPE}${accessQuery(profile)}`, 600000);
  if (!r.ok) return null;
  const d = await r.json();
  return d.line?.length > 1 ? { line: d.line, metres: d.metres, seconds: d.seconds, walk: d.walk || [], profile } : null;
}
const fmtTime = (sec) => { const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
// the planner asks again (another time, mode, start or goal, the half-minute refresh): what it shows stays where it
// is, dimmed, and the sheet keeps its height until the answer is in; then the new content stands at once and the
// sheet moves once (site/sheet.mjs loading). Never hidden first and shown again: that was the sheet closing and opening
function tripBusy(on) { if (!on || (waypoint && !nav.on)) $("trip")._sheet?.loading(on); }
// the world and all Austria: Öffis where the Wiener Linien planner answers (Wien). Without GPS/origin yet, show the
// Öffis tab whenever the chosen goal, start or map centre lies in Wien so visitors without GPS can pick Öffis right away
function syncOeffiMode() {
  if (!(WORLD || TILE_MODE)) return;
  const wb = CITIES.wien.bounds, inW = (p) => p && p[0] > wb[0][0] && p[0] < wb[1][0] && p[1] > wb[0][1] && p[1] < wb[1][1];
  const o = origin(), g = waypoint?.pos;
  const ok = o && g ? inW(o) && inW(g) : g ? inW(g) : o ? inW(o) : inW(map.getCenter().toArray());
  const ob = modeBox.querySelector('[data-mode="oeffi"]');
  ob.hidden = !ok;
  if (!ok && tripMode === "oeffi") modeBox.querySelector('[data-mode="auto"]')?.click();
  syncAccess();
  syncWhen();
}
async function updateRoute() {
  if (!waypoint || nav.on) return;
  tripBusy(true);
  clearTransit(true);
  $("trip").hidden = false;
  setGoalField(waypoint.name || tr("Punkt auf der Karte"));
  $("tripCharge").hidden = WORLD || tripMode !== "auto";
  syncOeffiMode();
  if (!origin()) { askStart(); return; }
  $("tripAsk").hidden = true;
  $("navGo").hidden = true;
  if (tripMode === "oeffi") { transitRoute(); return; }
  const seq = ++carSeq, wp = waypoint;
  const label = wpEl.querySelector(".wp-label");
  await graphReady().catch(() => {});
  const profile = tripMode === "rad" ? "bike" : tripMode === "fuss" ? "foot" : "car";
  // the built-in street graph is for cars; bikes and feet always ask the FOSSGIS servers
  const from = origin();
  if (!from) { askStart(); return; }
  let r = profile === "car" && G?.n ? route(from, wp.pos) : null;
  if (r && (r.snapA > 60 || r.snapB > 60)) r = null; // more than a few steps off the graph: ask OSRM, it snaps to the real street
  if (!r) {
    $("tripDist").textContent = tr("suche...");
    r = await osrmRoute(from, wp.pos, profile).catch(() => null);
  }
  if (seq !== carSeq || waypoint !== wp) return;
  setRoute(r || null);
  // (the line about roadworks on the way comes with the route when it is quick: the sheet moves once, not twice)
  if (r) { await Promise.race([worksReady, new Promise((ok) => setTimeout(ok, 400))]); if (seq !== carSeq || waypoint !== wp) return; }
  // (the answer is in: an Öffi list and its legs from before go now, in the frame the new route stands)
  $("tripOptions").hidden = true; $("tripLegs").hidden = true;
  tripList = [];
  if (!r) { label.textContent = tr("kein Weg"); $("tripDist").textContent = dayLimited() ? dayLimitShort() : tr("keine Route gefunden"); tripBusy(false); return; }
  $("navGo").hidden = !!startPick || !player.pos;
  if (!$("navGo").hidden) gpsWarm(true);
  label.textContent = fmtDist(r.metres);
  $("tripDist").textContent = `${fmtTime(r.seconds)}, ${fmtDist(r.metres)}` + (r.walk?.length ? tr(", letztes Stück schieben") : "");
  if (r.line.length > 2) setHeading(bearingOf(r.line[0], r.line[Math.min(2, r.line.length - 1)]));
  // a route that leaves the screen: show all of it
  const cvs = map.getCanvas(), w = cvs.clientWidth, h = cvs.clientHeight;
  if (r.line.some((c) => { const q = map.project(c); return q.x < 0 || q.y < 0 || q.x > w || q.y > h; })) {
    const xs = r.line.map((c) => c[0]), ys = r.line.map((c) => c[1]), phone = innerWidth <= 640;
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]],
      { padding: phone ? { top: 70, bottom: 240, left: 30, right: 60 } : { top: 90, bottom: 80, left: 280, right: 80 }, duration: reduceMotion ? 0 : 1000, maxZoom: 16 });
  }
  syncRadar();
  tripBusy(false);
}
// a click on a blip sets the waypoint there; a click anywhere else sets it on that spot
// the world: a click on a city tag flies down into that city, like a game map zooming in (see cmGo)
// where a tapped city lands: the map tiles carry their sights, cafés and shops only from zoom 14 (below it only the
// stations), so the flight ends just past it, with the blips already there (see "pois-w")
const CITY_LAND_Z = 14.1;
// the flight there: the landing view's tiles are asked for with the tap (in the browser's cache by the time the
// camera arrives), and through the middle of the flight the map asks for no tiles of the levels it only passes
// (held as the navigation's flight in holds them, see navTiles)
// (tilted 45 degrees rather than 55: the far part of a tilted view is what costs, about a sixth of the tiles)
// (a wide screen lands half a step closer: it still shows several kilometres, and half the tiles to work through)
// (the flight takes 1.6 to 2.4 s by how far it zooms, not 3.2 s always: the map settles 0.5 to 1.3 s sooner, in Paris
// on a phone about as soon as before, as its tiles are the largest. A phone landing closer, at 14.3, loaded as many
// bytes there and showed fewer blips: it stays at 14.1)
const LAND = { z: CITY_LAND_Z + (innerWidth > 900 ? 0.4 : 0), pitch: 45, ms: 2400 };
function warmCity(at) {
  try {
    if (!bg.tpl || saveData()) return;
    // what the landing view shows, all asked for now so it is in by the time the camera arrives (the flight takes
    // 3.2 s): zoom 14 under the middle, one tile behind and two ahead (north, tilted), one to each side (two on a wide
    // screen); the far part of the tilted view comes from zoom 13, two rows of three ahead
    const wide = innerWidth > 900;
    for (const [z, x0, x1, y0, y1] of [[14, wide ? -2 : -1, wide ? 2 : 1, -2, 1], [13, -1, 1, -1, 0]]) {
      const [cx, cy] = lonLatToTile(z, at[0], at[1]);
      for (let dx = x0; dx <= x1; dx++) for (let dy = y0; dy <= y1; dy++) {
        const id = `t${z}/${cx + dx}/${cy + dy}`;
        if (bg.done.has(id)) continue;
        bg.done.add(id);
        fetch(bg.tpl.replace("{z}", z).replace("{x}", cx + dx).replace("{y}", cy + dy), { mode: "cors", credentials: "same-origin" })
          .then((res) => res.arrayBuffer()).then((b) => { bg.bytes += b.byteLength; }).catch(() => bg.done.delete(id));
      }
    }
  } catch { /* the map is still starting */ }
}
let landHold = 0;
function holdLandTiles(on) {
  if (!!landHold === on) return;
  clearTimeout(landHold); landHold = 0;
  try { for (const m of Object.values(map.style?.tileManagers || {})) on ? m.pause?.() : m.resume?.(); } catch { /* another MapLibre: as before */ }
  if (on) landHold = setTimeout(() => holdLandTiles(false), 3000);
}
function flyToCity(at) {
  warmCity(at);
  const ms = reduceMotion ? 0 : Math.round(Math.max(1600, Math.min(LAND.ms, 1000 + 160 * Math.abs(LAND.z - map.getZoom()))));
  map.flyTo({ center: at, zoom: LAND.z, pitch: LAND.pitch, bearing: -20, duration: ms, curve: 1.5, essential: true });
  if (!ms) return;
  // from a tenth of the way to two thirds: then the map loads the tiles of where it lands (or as soon as the flight
  // ends or a hand takes the map)
  const t = setTimeout(() => holdLandTiles(true), ms * 0.1);
  setTimeout(() => holdLandTiles(false), ms * 0.68);
  map.once("moveend", () => { clearTimeout(t); holdLandTiles(false); });
}
// (the marker under the pointer: cityTagAt, with the city markers)
// what the last press on the map was made with (mouse, touch, pen): a click event alone does not tell it in Safari
let lastPointer = "";
map.getCanvasContainer().addEventListener("pointerdown", (e) => { lastPointer = e.pointerType; }, true);
map.on("click", (e) => {
  if (pressRelease()) return;   // (the finger lifting after a long press, see the menu below)
  // (flying along, a tap or a drag on the map looks round: no destination, no card)
  if (flying) return;
  // (navigating, a tap on the map does not touch the route: no new destination, no card (the cards are hidden then);
  // a stop is added on purpose, by a long press and "Als Stopp hinzufügen")
  if (nav.on) return;
  // (a click while the menu is open only closes it, see below: it must not also set a destination)
  if (!$("ctx").hidden) return;
  // (an aircraft's day open: a tap on one of its flights comes first, over the towns it passes, see dayHit)
  if (dayHit(e.point)) return;
  const town = cityTagAt(e.point);
  if (town) {
    // (an aircraft drawn over the marker is on top, so it comes first)
    if (air?.hit(e.point)) { cardTapCam(); return; }
    cmGo(town);
    return;
  }
  // (right on a river gauge's dot: its sheet, before a blip beside it, see site/live-at.mjs hit)
  if (liveAt.m?.hit(e.point, false, true)) return;
  const f = blipAt(e.point, lastPointer === "touch");
  tip.hidden = true;
  if (pickingStart) { pickingStart = false; map.getCanvas().style.cursor = ""; setStart([e.lngLat.lng, e.lngLat.lat], f?.properties.name || "Punkt auf der Karte"); return; }
  // a tram, bus or U-Bahn under the finger comes first: they move, and a blip nearby would win otherwise
  // (each: the map eases it into the part the card leaves free, see cardTapCam)
  if (vehicles?.hit(e.point) || trains?.veh.hit(e.point)) { cardTapCam(); return; }
  // (an aircraft too, over the blips: it may fly right over an airport)
  if (air?.hit(e.point)) { cardTapCam(); return; }
  // an event's diamond sits over the blips and the saved places (site/events.mjs)
  const ev = evM?.hit(e.point, lastPointer === "touch");
  if (ev) { openEvent(ev); cardTapCam(); return; }
  // a saved place's heart sits over the blips, so it comes first
  const fav = favAt(e.point);
  if (fav) { const x = savedList().filter((y) => samePlace(y.pos, fav.geometry.coordinates)).sort((a, b) => (a.kind === "star") - (b.kind === "star"))[0]; if (x) { openFav(x); cardTapCam(); return; } }
  // a landmark's model (the Parlament, the Rathaus...): its card, unless a blip was tapped
  if (!f && landmarks?.hit(e.point)) { cardTapCam(); return; }
  // a Gemeindebau's footprint (site/gemeindebauten.mjs): its card, unless a blip was tapped
  const gb = f ? -1 : gbM?.hit(e.point, lastPointer === "touch") ?? -1;
  if (gb >= 0) { openGemeindebau(gb); cardTapCam(); return; }
  // a river gauge's dot (site/live-at.mjs): its sheet, unless a blip was tapped
  if (!f && liveAt.m?.hit(e.point, lastPointer === "touch")) return;
  if (f) { if (CATS[f.properties.c]?.key !== "polizei") poke(f); openCard(f); cardTapCam(); }
  else if (!$("card").hidden) closeCard();
  else if (nearCity(e.point)) cmGo(nearCity(e.point)); // a click just beside a city pin means the city
  // a tap with the finger on a free spot sets the destination there (a new tap moves it): on a phone there is no
  // right-click, and a long press is not what anyone tries first. A mouse click is for looking around, as before: a
  // destination only while the route planner waits for one (otherwise right-click). Far out never, only from city zoom
  else if (map.getZoom() >= 11 && (lastPointer !== "mouse" || (!$("trip").hidden && !waypoint))) {
    // named by its address as soon as that is found (in Austria from the register's files, no request)
    const at = [e.lngLat.lng, e.lngLat.lat];
    setWaypoint(at, null);
    addressAt(e.point, e.lngLat).then((a) => {
      if (!a || waypoint?.pos !== at) return;
      waypoint.name = a.name; linkParam("zn", a.name);
      wpEl.querySelector(".wp-name").textContent = a.name;
      setGoalField(a.name);
    }).catch(() => {});
  }
});
// (Esc closes the card, then the planner: the sheets' own key, site/sheet.mjs. Left here: a route whose planner is
// not on screen, as while navigating: Esc ends it, as before)
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.sheetHandled) return;
  if (waypoint) clearWaypoint();
});
// the x closes the planner in one tap, route and all (a field empties with its own clear button or the keyboard)
$("tripClear").addEventListener("click", clearWaypoint);
$("tripClose").addEventListener("click", clearWaypoint);
// tapping a filled field marks its text, so typing replaces it at once
for (const id of ["startInput", "goalInput"]) $(id).addEventListener("focus", (e) => { const el = e.target; if (el.value) setTimeout(() => el.setSelectionRange(0, el.value.length)); });

/* ---------- where am I: Bezirk and street under the crosshair ---------- */
let bezirke = [];
const loadDistricts = () => fetch(D("districts")).then((r) => r.json()).then((fc) => {
  bezirke = fc.features.map((f) => {
    let minX = 180, minY = 90, maxX = -180, maxY = -90;
    for (const poly of f.geometry.coordinates) for (const [x, y] of poly[0]) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    return { ...f.properties, polys: f.geometry.coordinates, box: [minX, minY, maxX, maxY] };
  });
  updateWhere();
}).catch(() => {});
loadDistricts();
function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function bezirkAt(p) {
  for (const b of bezirke) {
    const [a, c, d, e] = b.box;
    if (p[0] < a || p[0] > d || p[1] < c || p[1] > e) continue;
    for (const poly of b.polys) if (inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h))) return b;
  }
  return null;
}
const RANK = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, minor: 5, service: 6 };
let lastBezirk = CITY.name;
// the readout follows the mouse pointer where there is one, else the middle of the screen
let pointer = null;
let LAENDER = [];
fetch(`/data/at/laender.json?v=${DV}`).then((r) => r.json()).then((fc) => {
  LAENDER = fc.features.map((f) => ({ name: f.properties.name, polys: f.geometry.coordinates }));
}).catch(() => {});
function landAt(p) {
  for (const l of LAENDER) for (const poly of l.polys) if (inRing(p, poly[0])) return l.name;
  return null;
}
function updateWhere() {
  const center = pointer || map.getCenter();
  const b = bezirke.length ? bezirkAt([center.lng, center.lat]) : null;
  // outside this page's districts: the city whose area you are in, else the Bundesland (never just this page's name)
  const here = [center.lng, center.lat];
  const inCity = Object.values(CITIES).find((c) => c.mode !== "tiles" && c.bounds && here[0] >= c.bounds[0][0] && here[0] <= c.bounds[1][0] && here[1] >= c.bounds[0][1] && here[1] <= c.bounds[1][1]);
  // (on an island: the country's name where no place of it is near, never one from the sea around it, see below)
  let name = b?.name || inCity?.name || (WORLD ? islandName() || CITY.name : placeName(landAt(here) || "Österreich"));
  // far out the readout names the Bundesland, as a game map names its regions
  const farOut = map.getZoom() < 9;
  if (farOut && !WORLD) name = placeName(landAt(here) || "Österreich");
  if (WORLD && map.getZoom() < 3.2) name = islandName() || CITY.name;
  // comparing sizes the map lies on made-up ground: no place names from under it
  if (COMPARE.on) name = tr("Größen vergleichen");
  if (!b && !COMPARE.on && (!farOut || WORLD) && !(WORLD && map.getZoom() < 3.2) && map.getLayer("places-q")) {
    const c = map.project(center), cv = map.getCanvas(), r = Math.max(120, Math.min(cv.clientWidth, cv.clientHeight) / 2);
    // (on an island only a place on it: worked out here, the map's own test for that, "within", misses names of the
    // tiles at some zooms)
    const near = map.queryRenderedFeatures([[c.x - r, c.y - r], [c.x + r, c.y + r]], { layers: ["places-q"] })
      .filter((f) => !ISLAND_RINGS || onIsland(f.geometry.coordinates)).map((f) => [map.project(f.geometry.coordinates), f]).sort((a, b2) => Math.hypot(a[0].x - c.x, a[0].y - c.y) - Math.hypot(b2[0].x - c.x, b2[0].y - c.y))[0];
    const pr = near?.[1].properties;
    if (near) name = (LANG === "de" ? pr["name:de"] : NAME_KEYS.map((k) => pr[k]).find(Boolean) || pr["name:en"]) || pr["name:latin"] || pr.name || name;
  }
  if (name !== lastBezirk) {
    lastBezirk = name;
    const el = $("bezirk");
    if (reduceMotion) el.textContent = name;
    else { el.classList.add("is-changing"); setTimeout(() => { el.textContent = name; el.classList.remove("is-changing"); }, 220); }
  }
  let street = "";
  if (map.getLayer("names") && map.getZoom() >= 13) {
    const c = map.project(center), r = pointer ? 8 : 14;
    const hits = map.queryRenderedFeatures([[c.x - r, c.y - r], [c.x + r, c.y + r]], { layers: ["names"] });
    hits.sort((x, y) => (RANK[x.properties.class] ?? 9) - (RANK[y.properties.class] ?? 9));
    street = hits[0]?.properties["name:de"] || hits[0]?.properties.name || "";
  }
  // (written only when it changed: each write makes the browser lay the HUD out again)
  const sign = $("sign"), nr = b?.nr ? b.nr + ".," : "";
  if (sign.hidden !== !street) sign.hidden = !street;
  if ($("signNr").textContent !== nr) $("signNr").textContent = nr;
  if ($("signStreet").textContent !== street) $("signStreet").textContent = street;
}
let whereQueued = false, handZoom = false;
// (a zoom of one's own: a pinch, the wheel, a double tap. The map's own eases, such as following the GPS while
// navigating, carry no input event and keep the sign and district up to date)
map.on("zoomstart", (e) => { handZoom = !!e.originalEvent; });
map.on("zoomend", () => { handZoom = false; });
function queueWhere() {
  // not while zooming by hand: the place under the cross barely changes then, and each look-up of the street under it
  // costs a millisecond or more on a phone, four times a second in the middle of a pinch. Read again when the camera
  // stops
  if (whereQueued || (handZoom && map.isZooming())) return;
  whereQueued = true;
  // (a camera of its own moves the map every frame without end: the look-up every second and a half then)
  setTimeout(() => { whereQueued = false; updateWhere(); }, camLed() ? 1500 : map.isMoving() ? 260 : 100);
}
map.on("move", queueWhere);
map.on("moveend", queueWhere);
// "idle" fires after every frame the map draws, also those the moving Öffis ask for several times a second: work
// that belongs to a new view runs only when the view changed since its last run
const viewKey = () => { const c = map.getCenter(); return `${c.lng.toFixed(6)},${c.lat.toFixed(6)},${map.getZoom().toFixed(3)},${map.getBearing().toFixed(1)},${map.getPitch().toFixed(1)}`; };
// (while a camera of its own leads (flying along, riding along, following a vehicle) the view changes with every frame
// and "idle" came after each: the street under the cross, the roofs' heights, the churches, the background loading
// all ran 30 times a second, a fifth of a phone's time in the chase view. Then once a second and a half)
function onViewIdle(fn) {
  let last = "", at = 0;
  map.on("idle", () => {
    const k = viewKey();
    if (k === last) return;
    const t = performance.now();
    if (camLed() && t - at < 1500) return;
    last = k; at = t; fn();
  });
}
// whether a camera of its own moves the map every frame (read safely: the map starts before these are set up). The
// navigation's camera too while it follows you: its jumpTo ends a move about 30 times a second, and the street under
// the cross, the place tags and the work on "idle" ran with each (a phone's zoom while driving stuttered)
function camLed() { try { return !!(flying || riding || following || (nav.on && nav.follow)); } catch { return false; } }
onViewIdle(updateWhere);

/* ---------- the camera above the roofs: zoomed in all the way and tilted, the camera came down among the houses
   (at zoom 21 and a tilt of 60 degrees it stands about 15 m up, under the eaves of a Gründerzeit street, and about
   30 m looking straight down), and the picture showed a house from inside or the ground through it, in Miniatur a
   wall of window or a grey plaster box. So the camera keeps 4 m above the tallest house near the spot it stands over:
   zooming in further stops there, tilting further moves it back. The heights are those of the houses in view (the
   tiles', Wien's own model, the churches), gathered once a view. Not while a vehicle's camera leads (following one,
   riding along, the cab): that camera sets its own place ---------- */
const ROOF_CELL = 0.0002;   // (degrees, about 15 m)
const roofGrid = new Map();
let roofGridKey = "";
function roofHeights() {
  if (map.getZoom() < 17 || map.getPitch() < 8) return;
  const c = map.getCenter(), key = `${c.lng.toFixed(4)},${c.lat.toFixed(4)},${Math.round(map.getZoom())},${bkmActive}`;
  if (key === roofGridKey) return;
  roofGridKey = key;
  roofGrid.clear();
  const add = (fs, heightOf) => {
    for (const f of fs) {
      const h = heightOf(f.properties);
      if (!(h > 0)) continue;
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
      for (const poly of polys) {
        let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
        for (const [x, y] of poly[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        // (a house bigger than a few hundred metres is a site, not a house)
        if (x1 - x0 > 0.008 || y1 - y0 > 0.005) continue;
        for (let gx = Math.floor(x0 / ROOF_CELL); gx <= Math.floor(x1 / ROOF_CELL); gx++) for (let gy = Math.floor(y0 / ROOF_CELL); gy <= Math.floor(y1 / ROOF_CELL); gy++) {
          const k = gx + ":" + gy;
          if (h > (roofGrid.get(k) || 0)) roofGrid.set(k, h);
        }
      }
    }
  };
  add(map.querySourceFeatures("omt", { sourceLayer: "building" }), (p) => (p.hide_3d ? 0 : p.render_height ?? 12));
  if (bkmActive && map.getSource("bkm")) add(map.querySourceFeatures("bkm"), (p) => p.h);
  if (map.getSource("kirchen")) add(map.querySourceFeatures("kirchen"), (p) => p.h);
}
// the zoom at most for a view (center, pitch, bearing as asked): the camera at least 4 m over the roofs within a few
// metres of the point under it (MapLibre's camera stands 1.5 screen heights from the centre, along the tilt). A tower
// further off is only seen from close by, not entered: the Stephansdom's spire does not keep the whole square far
function roofZoom(center, zoom, pitch, bearing) {
  // (a vehicle's or an aircraft's camera leads; read safely: the camera moves before those are set up. Flying along
  // the map's middle is up at the aircraft, not on the ground this reckons from: over the houses of a town below, a
  // cruising aircraft's camera was pushed out by up to five times its distance and back as each roof passed, the
  // aircraft jumping between a large and a small size in the side, chase and cockpit views)
  let lead = false;
  try { lead = !!(following || riding || flying); } catch {}
  if (lead || !roofGrid.size || pitch < 8 || zoom < 17) return zoom;
  const lat = center.lat, kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110540;
  const k = (1.5 * map.getCanvasContainer().clientHeight * 40075016.686 * Math.cos((lat * Math.PI) / 180)) / 512;
  const p = (pitch * Math.PI) / 180, b = (bearing * Math.PI) / 180;
  let z = zoom;
  for (let i = 0; i < 3; i++) {
    const dist = k / 2 ** z, alt = dist * Math.cos(p), back = dist * Math.sin(p);
    const gx = center.lng - (Math.sin(b) * back) / kx, gy = center.lat - (Math.cos(b) * back) / ky;
    let h = 0;
    const r = 6, cx0 = Math.floor((gx - r / kx) / ROOF_CELL), cx1 = Math.floor((gx + r / kx) / ROOF_CELL), cy0 = Math.floor((gy - r / ky) / ROOF_CELL), cy1 = Math.floor((gy + r / ky) / ROOF_CELL);
    for (let x = cx0; x <= cx1; x++) for (let y = cy0; y <= cy1; y++) h = Math.max(h, roofGrid.get(x + ":" + y) || 0);
    const need = h + 4;
    if (alt >= need - 0.01) break;
    z = Math.log2((k * Math.cos(p)) / need);
  }
  return Math.min(zoom, z);
}
{
  // (MapLibre 6 takes it through setTransformCameraUpdate; one set before stays in front of this one)
  const before = map._camera?.transformCameraUpdate ?? map.transformCameraUpdate;
  const clamp = (s) => {
    const a = (before && before(s)) || {};
    const zoom = a.zoom ?? s.zoom, z = roofZoom(a.center ?? s.center, zoom, a.pitch ?? s.pitch, a.bearing ?? s.bearing);
    return z < zoom - 1e-6 ? { ...a, zoom: z } : a;
  };
  if (map.setTransformCameraUpdate) map.setTransformCameraUpdate(clamp); else map.transformCameraUpdate = clamp;
}
// (a view that arrives too low, from a link or after the houses came in, goes up once they are known)
onViewIdle(() => { roofHeights(); const z = roofZoom(map.getCenter(), map.getZoom(), map.getPitch(), map.getBearing()); if (z < map.getZoom() - 0.01) map.jumpTo({ zoom: z }); });

/* ---------- camera: tilting brings the buildings up ---------- */
const mode = $("mode"), orbit = $("orbit");
// (navTilt: a navigation is starting and will tilt the map. The houses stand up with the tap, not as the tilt passes
// eight degrees a fifth of a second into the flight: showing a layer makes the map work every tile through again,
// and that came in the middle of the move)
let navTilt = false;
function setBuildings() {
  const tilted = navTilt || map.getPitch() > 8;
  mode.setAttribute("aria-pressed", String(tilted));
  if (!map.getLayer("haus-3d")) return;
  map.setLayoutProperty("haus-3d", "visibility", tilted ? "visible" : "none");
  if (map.getLayer("haus-wien")) map.setLayoutProperty("haus-wien", "visibility", tilted && bkmActive ? "visible" : "none");
  gbM?.houses?.();   // (the Gemeindebauten's bodies stand and lie with the houses)
  if (map.getLayer("kirchen")) map.setLayoutProperty("kirchen", "visibility", tilted ? "visible" : "none");
  // (Miniatur: the photo shows the flat roofs itself)
  map.setLayoutProperty("haus", "visibility", tilted || document.body.classList.contains("look-photo") ? "none" : "visible");
}
map.on("pitch", setBuildings);
mode.addEventListener("click", () => {
  const tilt = map.getPitch() <= 8;
  map.easeTo({ pitch: tilt ? 56 : 0, zoom: tilt ? Math.max(map.getZoom(), 15) : map.getZoom(), duration: reduceMotion ? 0 : 900 });
});
let orbiting = false, raf = 0;
// the orbit's speed in degrees a second ("tv-orbit": slow, normal, fast), by the clock: the same on a 60 and a 120 Hz screen
const ORBIT = { slow: 2.4, normal: 4.8, fast: 10 };
const orbitSpeed = () => { const k = localStorage.getItem("tv-orbit"); return Object.hasOwn(ORBIT, k) ? ORBIT[k] : ORBIT.normal; };
let spunAt = 0;
function spin(t) { if (!orbiting) return; if (t && spunAt) map.setBearing(map.getBearing() + orbitSpeed() * Math.min(0.1, (t - spunAt) / 1000)); spunAt = t || 0; raf = requestAnimationFrame(spin); }
function setOrbit(on) { orbiting = on; orbit.setAttribute("aria-pressed", String(on)); cancelAnimationFrame(raf); spunAt = 0; if (on) spin(); }
{ const sel = $("setOrbit"); if (sel) { sel.value = localStorage.getItem("tv-orbit") || "normal"; sel.addEventListener("change", () => localStorage.setItem("tv-orbit", sel.value)); } }
orbit.addEventListener("click", () => setOrbit(!orbiting));
for (const ev of ["mousedown", "touchstart", "wheel"]) map.getCanvasContainer().addEventListener(ev, () => orbiting && setOrbit(false), { passive: true });
// The world zoomed out to the whole globe: it lies flat and north up in the middle of the free space, whole, wherever
// the 3D button left the camera (tilted, the globe slid down behind the bar and the footer). Tilt and turn follow the
// zoom, no animation of their own, so nothing pulls against a hand: from globeTilt out the tilt may be at most a
// shrinking share of the steepest and the turn of a half turn, none at all from where the flat globe just fits the free
// space (globeFlat). Zooming in again brings back the tilt and the turn you had; tilting or turning by hand on the way
// changes what comes back (as far as it can be drawn: tilting up against the limit keeps the tilt you had). The zoom is
// read as it would be at the equator: the globe is drawn the same size at every latitude, so over Europe the same globe
// has a lower zoom. (Not while a vehicle, an aircraft or a navigation leads the camera, nor for the flat comparison; the
// orbit keeps turning.) Out there the radar, a street map of the middle, fades out and rests until you come back in.
if (WORLD) {
  // the zoom (at the equator) at which the flat globe fills 85 % of the free space: its radius on screen r for a radius
  // R in pixels, seen from 1.5 screen heights D, is r = D R / sqrt(D^2 + 2 D R); solved for R
  const globeFlat = () => {
    const c = map.getCanvas(), p = map.getPadding(), H = c.clientHeight, D = 1.5 * H;
    const r = 0.425 * Math.min(c.clientWidth - p.left - p.right, H - p.top - p.bottom);
    const R = (r * r + r * Math.sqrt(r * r + D * D)) / D;
    return r > 0 ? Math.max(1.35, Math.log2((R * 2 * Math.PI) / 512)) : 1.35;
  };
  const globeTilt = (flat) => Math.max(4, flat + 1.5);
  const before = map._camera?.transformCameraUpdate ?? map.transformCameraUpdate;
  const turn = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
  const far = (zoom, lat) => zoom - Math.log2(Math.cos((lat * Math.PI) / 180));
  const led = () => { try { return !!(flying || COMPARE.on || following || riding || nav.on); } catch { return false; } };
  // (seen: what was drawn since the camera last stood still. A zoom or a flight keeps asking for the tilt it started
  // from, not for the one drawn since: only a value never drawn is a change. So the tilt you had is let go only once
  // the camera stands still in close again, not in the middle of the zoom that brought it back)
  let held = null, last = null, seen = [];
  const known = (v, key) => seen.some((o) => Math.abs(turn(v - o[key])) <= 0.01);
  map.on("moveend", () => {
    if (held && far(map.getZoom(), map.getCenter().lat) >= globeTilt(globeFlat())) held = null;
    seen = held && last ? [last] : [];
  });
  const globeCam = (s) => {
    const a = (before && before(s)) || {};
    if (led()) { held = null; return a; }
    const zoom = a.zoom ?? s.zoom, pitch = a.pitch ?? s.pitch, bearing = a.bearing ?? s.bearing;
    const flat = globeFlat(), t = Math.min(1, Math.max(0, (far(zoom, (a.center ?? s.center).lat) - flat) / (globeTilt(flat) - flat))), k = t * t * (3 - 2 * t);
    if (k >= 1 && !held) return a;
    const capP = map.getMaxPitch() * k, cap = 180 * k * k;
    if (!held) held = { pitch, bearing };
    else {
      // (beyond what can be drawn here, a hand only presses against the limit: what you had stays)
      if (!known(pitch, "pitch")) held.pitch = pitch <= capP ? pitch : Math.max(held.pitch, pitch);
      if (!known(bearing, "bearing") && (orbiting || Math.abs(turn(bearing)) <= cap)) held.bearing = bearing;
    }
    const b = turn(held.bearing);
    last = { pitch: Math.min(held.pitch, capP), bearing: orbiting ? bearing : Math.sign(b) * Math.min(Math.abs(b), cap) };
    seen.push(last);
    return { ...a, ...last };
  };
  map.setTransformCameraUpdate(globeCam);
  // (a link that opens tilted far out)
  map.jumpTo({ pitch: map.getPitch() });
  let away = false;
  const radarRest = () => {
    const z = far(map.getZoom(), map.getCenter().lat), tilt = globeTilt(globeFlat()), now = !led() && (away ? z < tilt + 0.1 : z < tilt - 0.1);
    if (now === away) return;
    away = now; document.body.classList.toggle("globe-far", away);
    if (!away) try { syncRadar(); } catch {}
  };
  map.on("move", radarRest); radarRest();
  // (the 3D button shows the tilt as drawn: MapLibre tells only of the tilt it was asked for)
  map.on("move", () => { if (!navTilt && (map.getPitch() > 8) !== (mode.getAttribute("aria-pressed") === "true")) setBuildings(); });
}
$("zin").addEventListener("click", () => map.zoomIn());
$("zout").addEventListener("click", () => map.zoomOut());
let northTaps = [];
$("north").addEventListener("click", () => {
  setOrbit(false); map.easeTo({ bearing: 0 });
  const now = performance.now();
  northTaps = northTaps.filter((t) => now - t < 3000).concat(now);
  if (northTaps.length < 5 || document.body.classList.contains("navigating")) return;
  northTaps = [];
  openPolarView(true);
});
// the sound context: made inside a tap (Safari wants that), and only when the sound is on
const polarSound = () => { if (!voice.on) return null; const c = (sirenState.ctx ??= new (window.AudioContext || window.webkitAudioContext)()); c.resume?.(); return c; };
// #polar in the link opens it as well; while it is open the link carries it, so it can be shared
function openPolarView(tapped) {
  const setHash = (on) => { const p = hashParams(); if (on) p.set("polar", ""); else p.delete("polar"); writeHash(p); };
  import(`./polar.mjs?v=${V}`).then((m) => m.openPolar({ maplibregl, data: `/data/welt/polar.json?v=${DV}`, css: `/polar.css?v=${V}`,
    countries: fetchWorld("laender.json", "countries"), cities: fetchWorld("staedte.json", "cities"),
    label: (c) => (LANG === "de" ? c.de : c.n?.[LANG] ?? c.en), title: tr("Die Erde ist flach"), close: tr("Schließen"),
    reduceMotion, back: $("north"), audio: tapped ? polarSound() : null, sound: polarSound,
    onOpen: () => setHash(true), onClose: () => setHash(false),
    // a city pin: the big map flies there (outside Austria the Austria map hands over to the world map)
    onCity: (c) => {
      const [x, y] = c.at;
      if (!WORLD && !(x > 9.4 && x < 17.3 && y > 46.3 && y < 49.1)) { location.href = `/${location.search}#map=${CITY_LAND_Z}/${y}/${x}/-20/${LAND.pitch}`; return; }
      flyToCity(c.at);
    } })).catch((err) => console.warn("polar", err));
}
if (hashParams().has("polar")) map.once("idle", () => openPolarView(false));
// a goal in the link (after a reload or from a shared link): the same route again. With &navi a navigation: one tap
// starts it from this device's own position (or carries on with it, after a reload of the window that navigated)
{
  const h = hashParams(), [x, y] = (h.get("ziel") || "").split(",").map(Number), name = h.get("zn"), mode = h.get("mit");
  const start = lonLat(h.get("start")), sn = h.get("sn"), navi = h.has("navi"), los = navi && h.has("los") && PHONE_APP;
  // (navi and los belong to a search from the app when there is no goal: #suche=, below)
  if (navi && h.has("ziel")) { h.delete("navi"); h.delete("los"); writeHash(h); }
  if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90) map.once("idle", () => {
    if (mode) modeBox.querySelector(`[data-mode="${CSS.escape(mode)}"]:not([hidden])`)?.click();
    if (name) $("goalInput").value = name;
    // the start the link names (quietly: the route is asked for once, by setWaypoint)
    if (start && !navi) { startPick = { pos: start, name: sn || tr("Punkt auf der Karte") }; startMarker.setLngLat(start).addTo(map); setStartField(startPick.name); }
    setWaypoint([x, y], name || null);
    if (navi) {
      let here = null;
      try { here = sessionStorage.getItem("tv-nav-here"); } catch {}
      const resume = here === `${r5(x)},${r5(y)}`;
      openTake({ resume: resume || los, other: resume || los ? null : navElsewhere(), auto: los });
    }
  });
}
// the iOS app's own sheets from the settings (group "iPhone", Bogen page "iOS App"): Siri's sentences, and tiny maps
// as the default navigation app where iOS offers it (the EU: the app marks the page, data-eu)
if (PHONE_APP && window.webkit?.messageHandlers?.tinymaps) {
  $("grpPhone").hidden = false;
  $("rowNavApp").hidden = document.documentElement.dataset.eu !== "1";
  $("rowSiri").addEventListener("click", () => window.__tinymaps?.post({ op: "app.sheet", which: "siri" }));
  // the voice: the page's own (tiny voca) unless the person picks Apple's here
  $("setSysVoice").checked = appSystemVoice();
  window.__tinymaps?.post({ op: "voice.kind", kind: appSystemVoice() ? "system" : "page" });
  window.__tinymaps?.post({ op: "nav.voice", on: localStorage.getItem("tv-voice") !== "off" });
  $("setSysVoice").addEventListener("change", (e) => {
    try { localStorage.setItem("tv-voice-kind", e.target.checked ? "system" : "page"); } catch {}
    window.__tinymaps?.post({ op: "voice.kind", kind: e.target.checked ? "system" : "page" });
  });
  $("rowNavApp").addEventListener("click", () => window.__tinymaps?.post({ op: "app.sheet", which: "navigation" }));
}
/* ---------- a destination by its words, from the app (Siri, other apps through the default navigation app; docs/apps.md):
   #suche=<words>, with &navi a navigation, with &los it starts by itself after three seconds (the app opens the page
   for it, nobody tapped). One clear match is taken at once: a saved place of that name (home and work by their own
   words), else the only place of this map with exactly that name, else the address search's answer when it gives one.
   More than one: the planner's list, the nearest first; picking one goes on the same way ---------- */
let appGo = null;
{
  const h = hashParams(), q = (h.get("suche") || "").trim().slice(0, 200), navi = h.has("navi"), los = h.has("los");
  if (q) {
    for (const k of ["suche", "navi", "los"]) h.delete(k);
    writeHash(h);
    map.once("idle", () => { appSearch(q, { navi, los }).catch((e) => console.warn("app search", e)); });
  }
}
async function appSearch(q, how) {
  const same = (it) => norm(it.real || it.name) === norm(q);
  const saved = savedMatches(q), local = localMatches(q);
  let pick = saved.find(same) || (saved.length === 1 ? saved[0] : null);
  if (!pick) {
    const exact = local.filter(same);
    pick = exact.length === 1 ? exact[0] : null;
  }
  let list = [...saved, ...local];
  if (!pick && !list.length) {
    list = await geocodeList(q, false).catch(() => []);
    if (list.length === 1) pick = list[0];
  }
  if (pick) { appTake(pick, how); return; }
  appGo = how;
  openPlanner("goal");
  $("goalInput").value = q;
  $("goalInput").blur();
  showSuggest("goal", list, list.length ? "" : tr("Nichts gefunden."));
}
function appTake(it, how) {
  $("goalInput").value = it.name;
  setWaypoint(it.pos, it.real || it.name);
  if (how?.navi) openTake({ resume: true, auto: !!how.los });
  else map.flyTo({ center: it.pos, zoom: Math.max(map.getZoom(), 15), duration: reduceMotion ? 0 : 900 });
}
/* ---------- sharing: one link for what is open, made from this page's own address (maps.nenaj.at, world.nenaj.at,
   the portable app on localhost alike), no request to the server, nothing about the person in it. The kinds:
   view      #map=...&show=...                        (and the route, if one is shown)
   place     #map=...&ort=lon,lat&name=Café+Central   (a station's card the same: its departures come with it)
   route     #map=...&start=lon,lat&sn=...&ziel=lon,lat&zn=...&mit=oeffi&bf=1   (never your own position as start)
   vehicle   #map=...&linie=U6&nach=Siebenhirten&bei=lon,lat&fahrt=7140213
   ride      the same and &mitfahren (&fahrersicht)
   bei is the stop the vehicle was heading for, so a link opened tomorrow still finds the next U6 towards
   Siebenhirten there; fahrt (the trip's number in today's timetable) is only a hint.
   The link preview (docs/link-previews.md): what it needs goes into the query as well, where a server sees it (the hash
   never reaches one): the kind, the name, the point, for a route its line simplified to 32 points, but only from a
   start someone chose, never from your own position. The cities' pages are files without the Worker, so their links
   go through /s/<page>, which sends a visitor straight on to the page and its hash; "/" stays "/". ---------- */
const coarsePointer = matchMedia("(pointer: coarse)");
const r5 = (n) => (+n).toFixed(5);
// a line for a preview: at most 32 points (Douglas-Peucker, the tolerance grown until it fits), as an encoded polyline
function previewLine(line) {
  if (!line || line.length < 2) return "";
  const kx = Math.cos(line[0][1] * Math.PI / 180);
  let keep, tol = 0.00002;
  for (let round = 0; round < 40; round++, tol *= 1.6) {
    keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
    const todo = [[0, line.length - 1]];
    while (todo.length) {
      const [a, b] = todo.pop(), [ax, ay] = line[a], [bx, by] = line[b], dx = (bx - ax) * kx, dy = by - ay, l = dx * dx + dy * dy;
      let best = -1, at = 0;
      for (let i = a + 1; i < b; i++) {
        const px = (line[i][0] - ax) * kx, py = line[i][1] - ay, t = l ? Math.max(0, Math.min(1, (px * dx + py * dy) / l)) : 0, d = Math.hypot(px - t * dx, py - t * dy);
        if (d > best) { best = d; at = i; }
      }
      if (best > tol) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    if (keep.reduce((n, k) => n + k, 0) <= 32) break;
  }
  let out = "", pa = 0, po = 0;
  const one = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  line.forEach(([lon, lat], i) => { if (!keep[i]) return; const a = Math.round(lat * 1e5), o = Math.round(lon * 1e5); one(a - pa); one(o - po); pa = a; po = o; });
  return out.length <= 400 ? out : "";
}
function shareKind() {
  if (flying) return "flight";
  if (nav.on && waypoint) return "nav";
  if (riding) return "ride";
  const kind = $("card").hidden ? "" : $("card").dataset.kind;
  if (kind === "fahrzeug" && shownVehicle) return "vehicle";
  // (an aircraft's card: its place is gone by the time a link is opened, so the view instead)
  if (kind === "flugzeug") return "view";
  if (kind && cardPlace) return "place";
  if (waypoint) return "route";
  return "view";
}
// your own position never goes into a link. A view that tells it: its middle within a kilometre of where you are (the
// map following you, or just brought there by the location button), or framed on a route from your own position
// with you in it (its edges and the goal would give the start away). Such a view goes in rounded to two decimals
// (about a kilometre) and from no closer than zoom 14 (viewAwayFromMe: null for any other view); a place or a route
// shared from it looks at the place or the goal instead
function nearMe(lon, lat) { return !!player.pos && Number.isFinite(lon) && Number.isFinite(lat) && dist(lon, lat, player.pos[0], player.pos[1]) < 1000; }
function viewAwayFromMe() {
  const c = map.getCenter();
  const routeFromMe = !!(waypoint && !startPick && player.pos && map.getBounds().contains(player.pos));
  if (!nearMe(c.lng, c.lat) && !routeFromMe) return null;
  return `${Math.min(14, map.getZoom()).toFixed(1)}/${c.lat.toFixed(2)}/${c.lng.toFixed(2)}/${Math.round(map.getBearing())}/${Math.round(map.getPitch())}`;
}
function shareLink(kind) {
  // (inside the apps the page's own address means nothing to anyone else: the link names the same view on the website)
  const own = sheets.mapPath().replace(/\/index\.html$/, "/");
  const u = new URL(own, PHONE_APP ? "https://maps.nenaj.at" : location.origin);
  // (only what chooses the page: ?city= picks the map where no host does, as on localhost; not ?lang, ?test, ?fresh,
  // ?source: the person who opens it gets their own language)
  const q = new URLSearchParams(location.search);
  for (const k of ["city", "planner"]) if (q.has(k)) u.searchParams.set(k, q.get(k));
  const now = hashParams(), p = new URLSearchParams(), pv = new URLSearchParams();
  const mine = viewAwayFromMe();
  if (now.get("map")) p.set("map", mine || now.get("map"));
  if (shown && kind !== "vehicle" && kind !== "ride") p.set("show", shown.size ? [...shown].join(",") : "none");
  let title = document.title, text = "", at = "";
  if (kind === "place") {
    const name = cardPlace.real || cardPlace.name || "", [x, y] = cardPlace.pos;
    // (a Gemeindebau's card: the link names the Anlage too, ?gb=, and opens its card again)
    if ($("card").dataset.kind === "gemeindebau" && gbOpen >= 0 && gbM?.keyOf) u.searchParams.set("gb", gbM.keyOf(gbOpen));
    p.set("ort", `${r5(x)},${r5(y)}`);
    if (name) p.set("name", name);
    // (a card can stay open while the map moves on: the link then looks at the place; so it does when the view is
    // around you, see viewAwayFromMe: the place is what is shared, not where you stand)
    if (mine || !map.getBounds().contains([x, y])) p.set("map", `${Math.max(16, map.getZoom()).toFixed(1)}/${r5(y)}/${r5(x)}/${Math.round(map.getBearing())}/${Math.round(map.getPitch())}`);
    title = name || title; text = tr("{place} auf der Karte", { place: name || CITY.name }); at = name;
    pv.set("s", "place"); pv.set("n", name.slice(0, 60)); pv.set("p", `${r5(x)},${r5(y)}`);
    if (cardPlace.report?.kind) pv.set("c", cardPlace.report.kind);
  } else if (kind === "route") {
    p.set("ziel", `${r5(waypoint.pos[0])},${r5(waypoint.pos[1])}`);
    const goal = waypoint.name || $("goalInput").value.trim();
    if (goal) p.set("zn", goal);
    if (tripMode !== "auto") p.set("mit", tripMode);
    if (access) p.set("bf", "1");
    if (startPick) { p.set("start", `${r5(startPick.pos[0])},${r5(startPick.pos[1])}`); if (startPick.name) p.set("sn", startPick.name); }
    // (a view around you or framed on the route from you: the link looks at the goal, as a navigation's does)
    if (mine) p.set("map", `15/${r5(waypoint.pos[1])}/${r5(waypoint.pos[0])}/0/0`);
    title = text = tr("Route nach {goal}", { goal: goal || tr("Punkt auf der Karte") }); at = goal;
    pv.set("s", "route"); pv.set("n", goal.slice(0, 60)); pv.set("p", p.get("ziel")); pv.set("m", tripMode);
    // (the line, its length and time only from a chosen start: from your own position they would tell where you are)
    if (startPick) {
      pv.set("fp", p.get("start")); if (startPick.name) pv.set("f", startPick.name.slice(0, 60));
      if (routeLine && tripMode !== "oeffi") { const r = previewLine(routeLine); if (r) pv.set("r", r); }
      if (routeFacts?.metres > 0) pv.set("km", String(Math.round(routeFacts.metres / 100) / 10));
      if (routeFacts?.seconds > 0) pv.set("min", String(Math.max(1, Math.round(routeFacts.seconds / 60))));
    }
  } else if (kind === "nav") {
    // a running navigation: the goal, the way and step-free, opened on another device it starts from that device's
    // own position. Never this one's: the map looks at the goal, not at where the camera follows you
    p.delete("show");
    p.set("map", `15/${r5(waypoint.pos[1])}/${r5(waypoint.pos[0])}/0/0`);
    p.set("ziel", `${r5(waypoint.pos[0])},${r5(waypoint.pos[1])}`);
    const goal = waypoint.name || $("goalInput").value.trim();
    if (goal) p.set("zn", goal);
    if (tripMode !== "auto") p.set("mit", tripMode);
    if (access) p.set("bf", "1");
    p.set("navi", "");
    title = text = tr("Navigation nach {goal}", { goal: goal || tr("Punkt auf der Karte") }); at = goal;
    pv.set("s", "nav"); pv.set("n", goal.slice(0, 60)); pv.set("p", p.get("ziel")); pv.set("m", tripMode);
  } else if (kind === "flight") {
    // flying along: the aircraft's hex and where it is, the view (chase or cockpit); opened elsewhere it flies along too
    const a = air?.get(flying.hex);
    p.delete("show");
    if (a) p.set("map", `10/${r5(a.lat)}/${r5(a.lon)}/0/0`);
    p.set("flug", flying.hex); p.set("mitfliegen", "");
    if (flying.view === "cockpit") p.set("cockpit", "");
    const to = flying.info?.route?.to;
    title = text = to ? tr("Mitfliegen: {cs} nach {to}", { cs: flying.label, to: placeName(to.city || to.name || to.icao) }) : tr("Mitfliegen: {cs}", { cs: flying.label });
    at = flying.label;
    const from = flying.info?.route?.from, ll = (x) => (Number.isFinite(x?.lat) && Number.isFinite(x?.lon) ? `${r5(x.lon)},${r5(x.lat)}` : "");
    if (a) {
      pv.set("s", "flight"); pv.set("l", String(flying.label || "").slice(0, 12)); pv.set("p", `${r5(a.lon)},${r5(a.lat)}`);
      if (Number.isFinite(a.trk)) pv.set("h", String(Math.round(a.trk) % 360));
      if (from && ll(from)) { pv.set("fp", ll(from)); pv.set("f", placeName(from.city || from.name || from.icao || "").slice(0, 60)); }
      if (to && ll(to)) { pv.set("dp", ll(to)); pv.set("d", placeName(to.city || to.name || to.icao || "").slice(0, 60)); }
    }
  } else if (kind === "vehicle" || kind === "ride") {
    const v = shownVehicle, key = riding?.key ?? v.key, k = vehOf(key)?.state(key)?.k ?? v.k;
    // the stop it is heading for (at the end of the line its last one), on the line where the vehicle stops
    const stop = v.stops[Math.min(v.stops.length - 1, Math.max(0, k + 1))];
    p.set("map", `16.5/${r5(stop.pos[1])}/${r5(stop.pos[0])}/0/50`);
    p.set("linie", v.line); p.set("nach", v.towards); p.set("bei", `${r5(stop.pos[0])},${r5(stop.pos[1])}`); p.set("fahrt", String(key));
    const what = `${v.line} ${tr("Richtung {to}", { to: v.towards })}`;
    if (kind === "ride") {
      p.set("mitfahren", "");
      if (riding?.ego) p.set("fahrersicht", "");
      title = text = tr("Mitfahren: {line} Richtung {to}, ab {stop}", { line: v.line, to: v.towards, stop: stop.name });
    } else title = text = what;
    at = what;
    pv.set("s", kind === "ride" ? "ride" : "veh"); pv.set("l", String(v.line).slice(0, 12)); pv.set("d", String(v.towards || "").slice(0, 60));
    pv.set("n", String(stop.name || "").slice(0, 60)); pv.set("p", `${r5(stop.pos[0])},${r5(stop.pos[1])}`);
  } else {
    // the view: as the address has it, with the route if one is shown
    // (a start from an earlier route stays in the address: in a link only with a goal)
    for (const k of ["ziel", "zn", "mit", "bf", "start", "sn", "polar", "land", "vgl"]) if (now.has(k) && (waypoint || !["ziel", "zn", "mit", "bf", "start", "sn"].includes(k))) p.set(k, now.get(k));
    const here = $("bezirk").textContent.trim() || CITY.name;
    text = tr("{place} auf der Karte", { place: here }); at = here !== CITY.name ? here : "";
    const c = map.getCenter();
    // (a view that tells where you are: its middle rounded, as in the address above)
    pv.set("s", "view"); if (at) pv.set("n", at.slice(0, 60));
    pv.set("p", mine ? `${c.lng.toFixed(2)},${c.lat.toFixed(2)}` : `${r5(c.lng)},${r5(c.lat)}`);
    pv.set("z", (mine ? Math.min(14, map.getZoom()) : map.getZoom()).toFixed(1));
  }
  // (empty values out; the language the link was shared in, for the preview's words)
  for (const [k, v] of [...pv]) if (!v) pv.delete(k);
  if (pv.has("s") && pv.has("p")) {
    pv.set("hl", LANG);
    if (own !== "/" && /^\/[a-z0-9-]+$/.test(own)) u.pathname = "/s" + own;
    for (const [k, v] of pv) u.searchParams.set(k, v);
  } else if (own === "/" && at) u.searchParams.set("at", at.slice(0, 60));
  u.hash = hashString(p);
  return { url: u.href, title, text };
}
// on a phone the system's own share sheet, with the title and text in the page's language; anywhere else (and where
// the phone has none) the menu: the link, copy it, a QR code to go on on the phone
function share(kind, btn) {
  if (!$("shareMenu").hidden && shareFor?.btn === btn) { closeShare(); return; }
  const s = shareLink(kind);
  if (navigator.share && coarsePointer.matches) {
    // (called in the tap itself, as Safari wants; closed by the person: nothing more)
    navigator.share({ title: s.title, text: s.text, url: s.url }).catch((e) => { if (e?.name !== "AbortError") openShare(s, btn); });
    return;
  }
  openShare(s, btn);
}
function openShare(s, btn) {
  closeShare();
  shareFor = { ...s, btn };
  const menu = $("shareMenu");
  $("shareTitle").textContent = s.text || s.title;
  $("shareUrl").value = s.url; $("shareUrl").title = s.url;
  setCopied(false);
  $("shareMore").hidden = !navigator.share;
  // the QR code only on a computer: from the desk to the phone (drawn here, see qr.mjs)
  // (not for the favourites' link: their sheet has a code made for a long list, see renderFavTakeQr)
  const code = !s.noQr && !coarsePointer.matches && innerWidth > 640;
  $("shareQr").hidden = true;
  if (code) import(`./qr.mjs?v=${V}`).then(({ qr, qrArt }) => {
    if (shareFor?.url !== s.url) return;
    const m = qr(s.url); if (!m) return;
    const svg = $("shareQrCode");
    svg.setAttribute("viewBox", `-2 -2 ${m.length + 4} ${m.length + 4}`);
    // (built from the encoder's own modules: no text from the link goes into the markup)
    svg.innerHTML = qrArt(m); svg.setAttribute("shape-rendering", "geometricPrecision");
    $("shareQr").hidden = false;
    placeShare();
  }).catch(() => {});
  menu.hidden = false;
  btn?.setAttribute("aria-expanded", "true");
  placeShare();
  $("shareCopy").focus({ preventScroll: true });
}
function closeShare() {
  if ($("shareMenu").hidden) return;
  $("shareMenu").hidden = true;
  shareFor?.btn?.setAttribute("aria-expanded", "false");
  shareFor = null;
}
// beside what it belongs to: right of a card or the route panel when there is room, else left of it; under the
// buttons on the right. On a phone a sheet from below (app.css)
function placeShare() {
  const menu = $("shareMenu"), btn = shareFor?.btn;
  menu.style.left = menu.style.top = "";
  if (menu.hidden || !btn || innerWidth <= 640) return;
  const owner = btn.closest(".card, .trip, .nav-bottom") || btn, o = owner.getBoundingClientRect(), b = btn.getBoundingClientRect();
  const w = menu.offsetWidth, h = menu.offsetHeight, gap = 10;
  // (right of it, left of it, under it, over it; with room for none, over it at the button)
  const side = owner === btn ? b.top : o.top, across = Math.min(innerWidth - 12 - w, Math.max(12, b.right - w));
  const spots = [[o.right + gap, side], [o.left - gap - w, side], [across, o.bottom + gap], [across, o.top - gap - h]];
  let [left, top] = spots.find(([x, y], i) => x >= 12 && x + w <= innerWidth - 12 && (i < 2 || (y >= 12 && y + h <= innerHeight - 12))) || [across, b.bottom + gap];
  menu.style.left = Math.round(left) + "px";
  menu.style.top = Math.round(Math.max(12, Math.min(innerHeight - 12 - h, top))) + "px";
}
addEventListener("resize", placeShare);
function setCopied(on) {
  const b = $("shareCopy");
  b.dataset.done = on ? "true" : "";
  b.querySelector("span").textContent = tr(on ? "Link kopiert" : "Link kopieren");
  clearTimeout(setCopied.t);
  if (on) setCopied.t = setTimeout(() => setCopied(false), 2000);
}
$("shareCopy").addEventListener("click", async () => {
  if (!shareFor) return;
  const url = shareFor.url, field = $("shareUrl");
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {}
  // (no clipboard here, as on a page without https: the old way, else the link stays marked in its field)
  if (!ok) { field.focus(); field.select(); try { ok = document.execCommand("copy"); } catch {} }
  if (ok) setCopied(true); else field.select();
});
$("shareUrl").addEventListener("focus", (e) => e.target.select());
$("shareMore").addEventListener("click", () => {
  if (!shareFor) return;
  navigator.share?.({ title: shareFor.title, text: shareFor.text, url: shareFor.url }).catch(() => {});
  closeShare();
});
$("shareClose").addEventListener("click", closeShare);
// (a tap outside, Esc, the back step and a swipe down close it: one of the sheets, on top of the others, site/sheet.mjs)
$("share").addEventListener("click", () => share(shareKind(), $("share")));
$("cardShare").addEventListener("click", () => share(riding ? "ride" : $("card").dataset.kind === "fahrzeug" ? "vehicle" : "place", $("cardShare")));
$("tripShare").addEventListener("click", () => { if (waypoint) share("route", $("tripShare")); });

/* ---------- a shared link opened: the place's card, the vehicle followed or ridden ---------- */
// (the link's own keys leave the address once read: a reload shows the view, as after any card)
{
  const h = hashParams(), ort = lonLat(h.get("ort")), bei = lonLat(h.get("bei")), line = h.get("linie");
  const trip = bei && line ? { line, to: h.get("nach") || "", bei, hint: Number(h.get("fahrt")), ride: h.has("mitfahren"), ego: h.has("fahrersicht") } : null;
  const place = !trip && ort ? { pos: ort, name: h.get("name") || "" } : null;
  // (an aircraft: its card, or flying along with it, once the aircraft layer has it)
  const flug = /^[0-9a-f]{6}$/.test(h.get("flug") || "") ? { hex: h.get("flug"), ride: h.has("mitfliegen"), view: h.has("cockpit") ? "cockpit" : "chase" } : null;
  if (flug) {
    for (const k of ["flug", "mitfliegen", "cockpit"]) h.delete(k);
    writeHash(h);
    map.once("idle", () => openSharedFlight(flug));
  }
  if (trip || place) {
    for (const k of ["ort", "name", "linie", "nach", "bei", "fahrt", "mitfahren", "fahrersicht"]) h.delete(k);
    writeHash(h);
    map.once("idle", () => (trip ? openSharedTrip(trip) : openSharedPlace(place)));
  }
}
// the place by where it is and its name, once its part of the map has loaded; gone from the map since: a card for
// the spot itself, with the route there
function openSharedPlace({ pos, name }) {
  const until = Date.now() + 12000, seq = goSeq;
  const look = () => {
    if (seq !== goSeq || !$("card").hidden) return;   // (something else opened meanwhile)
    let best = null, bd = 40;
    for (const f of FEATS) {
      const [x, y] = f.geometry.coordinates, d = dist(x, y, pos[0], pos[1]);
      if (d >= bd) continue;
      const fn = f.properties.name || CATS[f.properties.c]?.label;
      if (fn === name || d < 5) { best = f; bd = d; }
    }
    // the world outside Austria: the blips of the map's own tiles, at that point
    if (!best && map.loaded()) { const f = blipAt(map.project(pos)); if (f && (!name || f.properties.name === name)) best = f; }
    if (best) { openCard(best); cardTapCam(); return; }
    // an event shared from its card: its card again, as long as the list has it (site/events.mjs)
    const ev = name ? evM?.at(pos, name) : null;
    if (ev) { openEvent(ev); cardTapCam(); return; }
    if (Date.now() < until) { setTimeout(look, 400); return; }
    showAddress({ pos, name: name || tr("Punkt auf der Karte") }); cardTapCam();
  };
  look();
}
// that trip if it is still on its way; else the next vehicle of the line in that direction at the stop, said in one
// line; none within the hour: said so, the map stays at the stop
function openSharedTrip(o) {
  const until = Date.now() + 20000;
  let seq = goSeq;
  // (a train's trip: the trains' set, whose region is loaded once the map is there, so it is waited for a while)
  const train = o.hint >= RAIL_KEYS;
  if (train) openTrains();
  const waitForVehicles = (hint = true) => {
    if (seq !== goSeq) return;
    const vehicles = train ? trains?.veh : vehiclesNow();
    if (!vehicles) { if ((train ? trainsOn() : vehOn()) && Date.now() < until) setTimeout(() => waitForVehicles(hint), 300); return; }
    let key = null, other = false, leaves = 0, first = null;
    if (hint && vehicles.isTrip?.(o.hint, o.line, o.to) && vehicles.where(o.hint)) key = o.hint;
    else {
      const hit = vehicles.nextAt(o.line, o.to, o.bei);
      if (hit) { key = hit.key; other = true; leaves = hit.leaves || 0; first = [hit.x, hit.y]; }
    }
    if (new URLSearchParams(location.search).has("test")) window.__shared = { ...o, key, other, leaves };
    if (key == null && train && Date.now() < until) { setTimeout(() => waitForVehicles(hint), 500); return; }
    if (key == null) { flash(tr("Gerade fährt keine {line} Richtung {to}.", { line: o.line, to: o.to })); return; }
    const note = o.ride && other ? tr("Die geteilte Fahrt ist vorbei. Du fährst in der nächsten mit.") : "";
    // (said at once: the next one may still wait at its first stop, where the map goes to meet it)
    if (note) flash(note);
    vehicles.want(key);
    const at = vehicles.where(key) || first;
    if (at) map.jumpTo({ center: at, zoom: Math.max(map.getZoom(), 16.4) });
    const go = ++goSeq, stop = Date.now() + 15000 + Math.max(0, Math.min(900, leaves - 120)) * 1000;
    seq = goSeq;
    const tryOpen = () => {
      if (go !== goSeq) return;
      if (vehicles.open(key)) {
        if (o.ride && vehicles.ride) {
          startRide(shownVehicle);
          if (o.ego) setEgo(true);
          if (note) flashUnderSign(note);
        } else followVehicle(key);
        return;
      }
      if (Date.now() < stop) setTimeout(tryOpen, 300);
      // (the shared trip never came onto the map: once more without it, the next one from the stop)
      else if (!other) { seq = goSeq; waitForVehicles(false); }
    };
    tryOpen();
  };
  waitForVehicles();
}
// a note while riding: under the next stop's sign at the top, where the eyes are, not over the vehicle
function flashUnderSign(text) {
  flash(text);
  const sign = riding?.sign, n = $("notice");
  if (!sign) return;
  n.classList.add("under-sign");
  // (the sign grows when the next stop's name comes in: the note moves down with it)
  const put = () => { if (!n.classList.contains("under-sign") || n.hidden) { seen.disconnect(); return; } n.style.top = Math.round(sign.getBoundingClientRect().bottom + 8) + "px"; };
  const seen = new ResizeObserver(put);
  seen.observe(sign); put();
}
$("home").addEventListener("click", () => { setOrbit(false); if (player.pos) map.flyTo({ ...HOME, center: player.pos, duration: reduceMotion ? 0 : 1600 }); else $("locate").click(); });
const needle = $("needle");
map.on("rotate", () => { needle.style.transform = `rotate(${-map.getBearing()}deg)`; });

// the walking route's dot, drawn once for whichever map asks for it
function routeDot(m) {
  m.on("styleimagemissing", (e) => {
    if (e.id !== "route-dot" || m.hasImage("route-dot")) return;
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const g = c.getContext("2d"); g.fillStyle = C.route; g.beginPath(); g.arc(16, 16, 12, 0, Math.PI * 2); g.fill();
    m.addImage("route-dot", g.getImageData(0, 0, 32, 32), { pixelRatio: 2 });
  });
}
routeDot(map);
/* ---------- radar: centred on the player, turning with the camera ---------- */
// made after the main map has drawn its first full frame, so the two never compete for the start
let radar = null;
if (matchMedia("(min-width: 641px) and (pointer: fine)").matches) map.once("idle", () => {
  try {
    radar = new maplibregl.Map({ container: "radarMap", style: style({ radar: true }), interactive: false, attributionControl: false, pixelRatio: Math.min(devicePixelRatio || 1, 1.5),
      center: map.getCenter(), zoom: 15, bearing: 0, fadeDuration: 0 });
    routeDot(radar);
    radar.on("load", () => { updateRoute(); syncRadar(); lookNow()?.styleRadar?.(radar); });
    setupRadarBlips();
  } catch { radar = null; }
});
const radarN = $("radarN"), radarMe = $("radarMe"), radarWp = $("radarWp"), radarBox = radarN.parentNode, RW = 232, RH = 150;
function pinToFrame(dx, dy, pad) {
  const rx = RW / 2 - pad, ry = RH / 2 - pad;
  const k = Math.min(1, rx / Math.abs(dx || 1e-6), ry / Math.abs(dy || 1e-6));
  return [dx * k, dy * k, k < 1];
}
// The radar follows the player arrow, closer in than the big map, flat, as a plain road map.
function syncRadar() {
  if (!radar || document.body.classList.contains("navigating") || document.body.classList.contains("globe-far")) return;
  // (flying along the camera moves every frame, each a move and a moveend: the radar five times a second is enough, and
  // not at all where it is hidden)
  if (flying) {
    const t = performance.now();
    if (!radarBox.offsetParent || document.body.classList.contains("in-cockpit") || t - (syncRadar.at || 0) < 200) return;
    syncRadar.at = t;
  }
  const bearing = map.getBearing();
  // (flying along: round the aircraft, as far out as its height asks, the airport whole on the ground (zoom 13), the
  // country at cruise; its mark the aircraft's heading. The map's own zoom is the camera's, close up behind the
  // aircraft: the radar showed a few metres of runway, a grey box)
  const fp = flying ? air?.poseNow?.(flying.hex, performance.now()) : null;
  const here = fp ? [fp.lon, fp.lat] : player.pos || [map.getCenter().lng, map.getCenter().lat];
  const zoom = fp ? Math.max(7, Math.min(13, 13 - Math.log2(Math.max(1, (fp.h || 0) / 150)))) : Math.max(12, Math.min(18, map.getZoom() + 0.6));
  radar.jumpTo({ center: here, zoom, bearing });
  if (fp) {
    radarMe.style.display = ""; radarMe.classList.remove("is-edge");
    radarMe.style.transform = `translate(0px, 0px) rotate(${fp.hdg - bearing}deg)`;
    const a = (-bearing * Math.PI) / 180, [nx, ny] = pinToFrame(Math.sin(a) * 999, -Math.cos(a) * 999, 12);
    radarN.style.transform = `translate(${nx}px, ${ny}px)`;
    radarWp.hidden = true;
    return;
  }
  const c = radar.project(here);
  const mark = (el, pos, pad) => {
    const p = radar.project(pos);
    const [x, y, edge] = pinToFrame(p.x - c.x, p.y - c.y, pad);
    el.classList.toggle("is-edge", edge);
    return `translate(${x}px, ${y}px)`;
  };
  radarMe.style.display = player.pos ? "" : "none";
  if (player.pos) radarMe.style.transform = mark(radarMe, player.pos, 12) + ` rotate(${player.heading - bearing}deg)`;
  const a = (-bearing * Math.PI) / 180;
  const [nx, ny] = pinToFrame(Math.sin(a) * 999, -Math.cos(a) * 999, 12);
  radarN.style.transform = `translate(${nx}px, ${ny}px)`;
  if (waypoint) { radarWp.hidden = false; radarWp.style.transform = mark(radarWp, waypoint.pos, 10); }
  else radarWp.hidden = true;
}
// the radar is a second map: it follows every frame the map draws while it moves (at most once a frame), and exactly at the end
let radarRaf = 0;
map.on("move", () => { if (introMoving || radarRaf) return; radarRaf = requestAnimationFrame(() => { radarRaf = 0; syncRadar(); }); });
map.on("moveend", syncRadar);
syncRadar();

/* ---------- info card: what a place is, whether it is open now, how to get there ---------- */
const DAY = { Mo: 0, Tu: 1, We: 2, Th: 3, Fr: 4, Sa: 5, Su: 6 };
function viennaNow() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(nowMs()));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return { day: DAY[get("weekday").slice(0, 2)], min: +get("hour") * 60 + +get("minute") };
}
/* ---------- public holidays (worker.js /api/feiertage, from the OpenHolidays API, docs/live-at.md). The timetables in
   the browser know weekdays only (each trip's mask from one ordinary week, scripts/transit.py), and on a public holiday
   kept nationwide the operators run a Sunday's trips: Wiener Linien's GTFS for 2026-12-08, Mariä Empfängnis, takes
   its weekday services off (64,217 trips) and puts its Sunday services on. So on such a day a trip must have Sunday's
   bit. For the timetables' countries OpenHolidays covers: Austria (every Austrian page) and Croatia (Zagreb); Helsinki,
   Oslo and London keep their weekdays. The list stays on this device for a week; until it is there, the weekday.
   Opening hours read it too: "PH off" on a holiday in Austria. Declarations: safe at any moment of the start ---------- */
const HOLIDAY_LAND = { "Europe/Vienna": "AT", "Europe/Zagreb": "HR" };
function holidaySet(land) {
  const H = (holidaySet.h ||= {});
  if (H[land]) return H[land].days;
  H[land] = { days: null };
  const key = "tv-feiertage-" + land, y = new Date(nowMs()).getUTCFullYear();
  try { const c = JSON.parse(localStorage.getItem(key) || "null"); if (c?.y === y && Date.now() - c.t < 7 * 864e5 && Array.isArray(c.days)) H[land].days = new Set(c.days); } catch {}
  if (!H[land].days) api(`/api/feiertage?land=${land}`, 864e5, true).then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (!Array.isArray(j?.days) || !j.days.length) return;
    H[land].days = new Set(j.days);
    try { localStorage.setItem(key, JSON.stringify({ y, t: Date.now(), days: j.days })); } catch {}
  }).catch(() => {});
  return H[land].days;
}
function holidaysUsed() { return !!holidaySet.h && Object.values(holidaySet.h).some((x) => x.days?.size); }
// today's and yesterday's date where tz is, and today's weekday (0 Monday): worked out once a minute
function svcDates(tz) {
  const m = Math.floor(nowMs() / 60000), c = (svcDates.c ||= {});
  if (c[tz]?.m !== m) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date(nowMs()));
    const g = (t) => parts.find((x) => x.type === t)?.value;
    const today = `${g("year")}-${g("month")}-${g("day")}`;
    c[tz] = { m, wd: DAY[g("weekday").slice(0, 2)], today, yday: new Date(Date.parse(today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10) };
  }
  return c[tz];
}
// the bit a trip's mask must have on the day d (0 Monday .. 6 Sunday, today's or yesterday's weekday where tz is):
// Sunday's when that day is a public holiday there
function svcBit(d, tz = "Europe/Vienna") {
  const land = HOLIDAY_LAND[tz], days = land ? holidaySet(land) : null;
  if (!days?.size) return 1 << d;
  const k = svcDates(tz), date = d === k.wd ? k.today : d === (k.wd + 6) % 7 ? k.yday : null;
  return date && days.has(date) ? 1 << 6 : 1 << d;
}
// is today a public holiday in Austria (for opening hours' "PH")
function holidayToday() { const days = holidaySet("AT"); return !!days?.has(svcDates("Europe/Vienna").today); }
// Reads the common forms of OSM opening_hours ("Mo-Fr 08:00-18:00; Sa 09:00-13:00", "24/7", "off") into the week:
// for every day Monday to Sunday its spans in minutes [[from, to]], "to" past 1440 when it runs over midnight.
// null when the rule is beyond this small reader (then the card shows the text as it is).
function parseWeek(spec) {
  const s = spec.trim();
  if (s === "24/7") return Array.from({ length: 7 }, () => [[0, 1440]]);
  const week = Array.from({ length: 7 }, () => []);
  // (week.ph: the spans of a rule naming PH, the public holidays; undefined when none does)
  // rules are split by ";" and also by "," when a new day range follows ("Mo-Fr 08:00-18:00, Sa 09:00-12:00")
  for (const rule of s.replace(/(\d|off),\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)\b)/g, "$1;").split(/\s*;\s*/)) {
    if (!rule) continue;
    const m = rule.match(/^((?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH))*)?\s*(.*)$/s);
    if (!m) return null;
    const rest = m[2].trim();
    let days = [0, 1, 2, 3, 4, 5, 6];
    if (m[1]) {
      days = [];
      let ph = false;
      for (const chunk of m[1].split(/\s*,\s*/)) {
        const [a, b] = chunk.split(/\s*-\s*/);
        if (a === "PH" || b === "PH") { ph = true; continue; }
        if (b) { for (let d = DAY[a]; ; d = (d + 1) % 7) { days.push(d); if (d === DAY[b]) break; } } else days.push(DAY[a]);
      }
      if (ph) days.ph = true;
      if (!days.length && !ph) continue;
    }
    const off = /^(off|closed)$/i.test(rest);
    if (!off && !/^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\+?(\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\+?)*$/.test(rest)) {
      // (a holiday rule beyond this small reader is left out, as before, not the whole week)
      if (days.ph && !days.length) continue;
      return null;
    }
    const spans = off ? [] : rest.split(/\s*,\s*/).map((span) => {
      const [a, b] = span.replace("+", "").split(/\s*-\s*/).map((t) => { const [h, mm] = t.split(":"); return +h * 60 + +mm; });
      return [a, b <= a ? b + 1440 : b];
    });
    for (const d of days) week[d] = spans; // a later rule for the same day replaces an earlier one, as in OSM
    if (days.ph) week.ph = spans;
  }
  return week;
}
// true or false for open now, null when the hours cannot be read
function openNow(spec) {
  const week = parseWeek(spec);
  if (!week) return null;
  const { day, min } = viennaNow(), yday = (day + 6) % 7;
  // (a public holiday in Austria with a rule for it: that rule's hours today; the world's places keep their weekday)
  if (!WORLD && week.ph && holidayToday()) return week.ph.some(([a, e]) => min >= a && min < e) || week[yday].some(([, e]) => e > 1440 && min < e - 1440);
  return week[day].some(([a, e]) => min >= a && min < e) || week[yday].some(([, e]) => e > 1440 && min < e - 1440);
}
// within the next hour: closing ("closes", while open) or opening ("opens", while closed), with the time as the card
// says it; null otherwise. A span that runs straight on into the next (24/7, a night that goes on after midnight) does not close
function openSoon(spec, within = 60) {
  const week = parseWeek(spec);
  if (!week) return null;
  const { day, min } = viennaNow(), yday = (day + 6) % 7, tday = (day + 1) % 7;
  const today = !WORLD && week.ph && holidayToday() ? week.ph : week[day];
  // (every span as minutes from today's midnight: yesterday's that run past midnight, today's, tomorrow's)
  const spans = [...week[yday].filter(([, e]) => e > 1440).map(([a, e]) => [a - 1440, e - 1440]), ...today, ...week[tday].map(([a, e]) => [a + 1440, e + 1440])];
  const cur = spans.find(([a, e]) => min >= a && min < e);
  if (cur) {
    let end = cur[1];
    // (spans that meet run on: the end is where the last of them stops)
    for (let next; (next = spans.find(([a]) => a === end)); ) end = next[1];
    return end - min <= within ? { kind: "closes", at: fmtMin(((end % 1440) + 1440) % 1440 || (end > 0 ? 1440 : 0)) } : null;
  }
  const start = spans.map(([a]) => a).filter((a) => a > min).sort((x, y) => x - y)[0];
  return start != null && start - min <= within ? { kind: "opens", at: fmtMin(((start % 1440) + 1440) % 1440) } : null;
}
// the week as rows for the card: days with the same hours together ("Mon–Thu", "14:00–01:00"), day names in the
// page's language, today marked; closed days get a dash
const fmtMin = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`.replace(/^00:00$/, m >= 1440 ? "24:00" : "00:00");
const dayName = (d) => new Intl.DateTimeFormat(LOCALE, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + d))).replace(/\.$/, "");
function hoursRows(spec) {
  const week = parseWeek(spec);
  if (!week) return null;
  const key = (sp) => sp.map(([a, b]) => a + "-" + b).join(","), today = viennaNow().day, rows = [];
  for (let d = 0; d < 7; d++) {
    const last = rows[rows.length - 1];
    if (last && last.key === key(week[d])) { last.to = d; last.today ||= d === today; continue; }
    rows.push({ from: d, to: d, key: key(week[d]), spans: week[d], today: d === today });
  }
  return rows.map((r) => ({
    days: r.from === r.to ? dayName(r.from) : r.from === 0 && r.to === 6 ? `${dayName(0)}–${dayName(6)}` : `${dayName(r.from)}–${dayName(r.to)}`,
    times: r.spans.length ? r.spans.map(([a, b]) => `${fmtMin(a)}–${fmtMin(b)}`) : ["–"],
    today: r.today,
  }));
}
const LINE_COLOUR = {};
const loadLineColours = () => fetch(D("lines")).then((r) => r.json()).then((fc) => { for (const f of fc.features) LINE_COLOUR[f.properties.ref] = f.properties.colour; }).catch(() => {});
loadLineColours();
// every line's own colour (U-Bahn, trams, buses, S-Bahn around Wien) from OpenStreetMap, scripts/line_colours.py;
// on every page, so a departure shows the U6 brown on the Austria and world maps too
const ALL_LINE_COLOURS = {};
fetch(`/data/line-colours.json?v=${DV}`).then((r) => r.json()).then((c) => Object.assign(ALL_LINE_COLOURS, c)).catch(() => {});
let cardPlace = null;
let reportMod = null;   // site/report.mjs once "Stimmt etwas nicht?" was used
let goSeq = 0;   // (a vehicle asked for from a station's departures is still waited for: see goToVehicle)
// a place's card has its kind's icon at the head, a vehicle's card the line's badge (see showVehicle)
function plainCardHead() {
  // (an aircraft's day open: another card in its place takes its lines off the map, see showDay)
  if ($("card").dataset.kind === "tagesverlauf") dayClear();
  $("card").querySelector(".card-badge")?.remove(); $("cardIcon").hidden = false; $("cardStatus").className = "card-status";
  $("card").classList.remove("is-livery"); $("card").style.removeProperty("--livery"); $("card").style.removeProperty("--livery-ink");
  // (riding along belongs to a vehicle's card only: a place opened from it ends the ride and has no such button)
  if (typeof riding !== "undefined" && riding) stopRide();
  if (typeof following !== "undefined" && following) stopFollow();
  goSeq++;   // (another card, or this one closed: a vehicle still waited for does not open over it later)
  chargeMod?.cardOff();
  // (an event's card marks the source's German words as German: not a place's)
  $("cardAccess").removeAttribute("lang"); $("cardCuisine").removeAttribute("lang");
  $("cardRide").hidden = true; $("cardEgo").hidden = true; $("cardSide").hidden = true; $("cardShare").hidden = false;
  $("cardFollow").hidden = true; $("cardFollow").setAttribute("aria-pressed", "false");
  $("cardReport").hidden = true; reportMod?.close();
}
// The card's title never splits a word: each word (a hyphenated name counts as one) is kept whole, a line may break
// only at a space or after a slash ("Parlament/ Volkstheater"), and a word wider than the card makes the title a
// little smaller instead of being cut in two
{
  const el = $("cardName");
  let busy = false;
  const keep = () => {
    busy = true;
    for (const node of [...el.childNodes]) {
      if (node.nodeType !== 3 || !node.data.trim()) continue;
      const frag = document.createDocumentFragment();
      for (const part of node.data.split(/(\s+|\/)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) frag.append(" ");
        else if (part === "/") frag.append("/\u200B");
        else frag.append(Object.assign(document.createElement("span"), { className: "nb", textContent: part }));
      }
      node.replaceWith(frag);
    }
    obs.takeRecords();
    busy = false;
    requestAnimationFrame(fit);
  };
  const fit = () => {
    el.style.fontSize = ""; el.classList.remove("loose");
    // compare in viewport pixels on both sides: under data-text="l"/"xl" (.card has CSS zoom), clientWidth is
    // unzoomed while getBoundingClientRect() is zoomed
    const w = el.getBoundingClientRect().width;
    if (!w) return;
    let size = parseFloat(getComputedStyle(el).fontSize);
    const widest = () => Math.max(0, ...[...el.querySelectorAll(".nb")].map((n) => n.getBoundingClientRect().width));
    while (size > 15 && widest() > w + 0.5) { size -= 1; el.style.fontSize = size + "px"; }
    // (still too wide at 15 px, a very long compound: then it may break after one of its own hyphens, never inside a word)
    if (widest() > w + 0.5) el.classList.add("loose");
  };
  const obs = new MutationObserver(() => { if (!busy) keep(); });
  obs.observe(el, { childList: true, characterData: true, subtree: true });
}
// the place whose card is open, marked on the map: a pink ring under it and its blip drawn on top, a little larger,
// also where the blips' collision would hide it (a shop among the cafés); gone when the card closes
function selMark(f) {
  const data = { type: "FeatureCollection", features: f ? [{ type: "Feature", geometry: f.geometry, properties: { k: f.properties.k } }] : [] };
  if (!map.getSource("sel-place")) {
    if (!f) return;
    map.addSource("sel-place", { type: "geojson", data });
    map.addLayer({ id: "sel-ring", type: "circle", source: "sel-place",
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 13, 16, 19, 18, 23], "circle-color": "#FF3D8F", "circle-opacity": 0.22,
               "circle-stroke-color": "#FF3D8F", "circle-stroke-width": 3, "circle-pitch-alignment": "map" } });
    map.addLayer({ id: "sel-icon", type: "symbol", source: "sel-place",
      layout: { "icon-image": ["concat", "cat-", ["get", "k"]], "icon-size": ["interpolate", ["linear"], ["zoom"], 10, .66, 13, .8, 16, .96],
                "icon-allow-overlap": true, "icon-ignore-placement": true } });
    return;
  }
  map.getSource("sel-place").setData(data);
}
async function openCard(f) {
  liveAt.m?.closeSheet();
  plainCardHead();
  selMark(f);
  const cat = CATS[f.properties.c], card = $("card");
  card.dataset.kind = cat.key;
  // quick taps on a blip are for the blip (the wanted level at a police station, the pokes on any other), not for
  // zooming in: no double-tap zoom while its card is open (closeCard gives it back)
  if (cat.key === "polizei") copTap(f.geometry.coordinates);
  map.doubleClickZoom.disable();
  const me = cardPlace = { pos: f.geometry.coordinates.slice(), name: f.properties.name || cat.label, report: { kind: cat.key, kindLabel: cat.label, named: !!f.properties.name, ref: () => osmRefOf(f) } };
  $("cardReport").hidden = false;
  $("cardIcon").src = svgUrl(iconSvg(cat));
  $("cardName").textContent = f.properties.name || cat.label;
  $("cardKind").textContent = f.properties.name ? cat.label : "";
  $("cardKind").hidden = !f.properties.name;
  for (const id of ["cardStatus", "cardHours", "cardAddr", "cardWeb", "cardPhone", "cardLines", "cardCuisine", "cardAccess", "cardSrc", "cardDeps", "cardAir"]) $(id).hidden = true;
  clearInterval(depTimer); clearInterval(airTimer);
  card.hidden = false;
  placeCard();
  renderSave();
  document.body.classList.add("card-open");
  if (cat.key === "citybike") showBikes(cardPlace);
  // an airport: its arrivals and departures, as the aircraft relay saw them
  if (cat.key === "flughafen") showAirBoard(cardPlace);
  // a charger: its plugs and power, and how many points are free when there is a live reading (site/charging.mjs)
  if (cat.key === "laden") charging().then((m) => m.showCard(me, f.properties.name)).catch(() => {});
  // a stop of a capital whose departures come from its own timetable (Zagreb, Krefeld: feeds.json "deps")
  if (f.properties.d < 0 && (cat.key === "tram" || cat.key === "bahnhof" || cat.key === "bus")) capitalDepartures(me, cat.key);
  if (f.properties.d < 0) return;
  let det = DET.get(f.properties.d);
  if (!det && DREF.has(f.properties.d)) {
    const [cell, row] = DREF.get(f.properties.d), place = cardPlace;
    det = (await cellDetails(cell))?.[row];
    if (det) DET.set(f.properties.d, det);
    if (cardPlace !== place) return; // another card opened meanwhile
  }
  if (!det || cardPlace !== me) return;
  // (a stop's bus lines apart, at 8: their names alone do not say bus, "62" is a tram in Wien and a bus in Graz)
  // (a taxi rank's operator and number of places at 9 and 10)
  const [hours, addr, web, phone, cuisine, wheel, lines, diva, buses, operator, places] = det;
  if (diva) showDepartures(diva, cardPlace, f.properties.k);
  if (hours) {
    const open = openNow(hours);
    if (open !== null) {
      const soon = openSoon(hours);
      $("cardStatus").hidden = false;
      $("cardStatus").textContent = soon ? tr(soon.kind === "closes" ? "Schließt um {time}" : "Öffnet um {time}", { time: soon.at }) : tr(open ? "Jetzt offen" : "Jetzt geschlossen");
      $("cardStatus").dataset.open = soon ? "soon" : String(open);
    }
    $("cardHours").hidden = false;
    const rows = hoursRows(hours);
    if (rows) $("cardHours").replaceChildren(...rows.flatMap((r) => [
      Object.assign(document.createElement("span"), { className: "h-days" + (r.today ? " is-today" : ""), textContent: r.days }),
      Object.assign(document.createElement("span"), { className: "h-times" + (r.today ? " is-today" : ""), textContent: r.times.join("\n") })]));
    else $("cardHours").replaceChildren(Object.assign(document.createElement("span"), { className: "h-raw", textContent: hours.replace(/\s*;\s*/g, "\n") }));
  }
  if (addr) { $("cardAddr").hidden = false; $("cardAddr").textContent = addr; }
  // (OpenStreetMap's words, "german" or "italian, pizza": each in the page's language)
  if (cuisine && !/^(coffee shop|ice cream)$/.test(cuisine)) { $("cardCuisine").hidden = false; $("cardCuisine").textContent = tr("Küche: ") + [...new Set(cuisine.split(/\s*[,;]\s*/).filter(Boolean).map(cuisineText))].join(", "); }
  // OpenStreetMap's wheelchair tag, in words: yes (or designated), limited, no; nothing where it is not recorded
  const wheelText = { yes: "Mit dem Rollstuhl zugänglich", designated: "Mit dem Rollstuhl zugänglich", limited: "Mit dem Rollstuhl teilweise zugänglich", no: "Mit dem Rollstuhl nicht zugänglich" }[wheel];
  if (wheelText) { $("cardAccess").hidden = false; $("cardAccess").textContent = tr(wheelText); }
  // (where the hours and the access come from, in one quiet line under them)
  if (hours || wheelText) { $("cardSrc").hidden = false; $("cardSrc").textContent = tr("Laut OpenStreetMap, ohne Gewähr."); }
  if (operator || places) { $("cardCuisine").hidden = false; $("cardCuisine").textContent = [places && (+places === 1 ? tr("Platz für ein Taxi") : tr("Platz für {n} Taxis", { n: fmt(+places) })), operator && tr("Betreiber: ") + operator].filter(Boolean).join(", "); }
  if (web && /^https?:\/\//.test(web)) { $("cardWeb").hidden = false; $("cardWeb").href = web; $("cardWeb").textContent = web.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""); }
  if (phone) { $("cardPhone").hidden = false; $("cardPhone").href = "tel:" + phone.replace(/[^\d+]/g, ""); $("cardPhone").textContent = phone; }
  if (lines || buses) {
    $("cardLines").hidden = false;
    $("cardLines").replaceChildren(...(lines ? lines.split(" ").map((l) => badge(l)) : []), ...(buses ? buses.split(" ").map((l) => badge(l, KIND_COLOUR.bus)) : []));
  }
}
function closeCard() {
  selMark(null);
  gbM?.unselect();   // (the Gemeindebau whose card was open: its outline and roofs in the map's pink, see "gemeindebauten")
  $("card")._sheet?.leaving();   // (on a phone it slides out at the height it shows now, its content cleared below)
  if (shareFor?.btn === $("cardShare")) closeShare();
  if (riding) stopRide();
  // (an aircraft's card: its route leaves the map with it, unless one flies along; the ride buttons are a vehicle's again)
  if ($("card").dataset.kind === "tagesverlauf") dayClear();
  if ($("card").dataset.kind === "flugzeug") {
    air?.select?.(null);
    if (!flying) air?.showRoute(null);
    $("cardEgo").hidden = true; $("cardSide").hidden = true;
    if ($("cardSide").dataset.tram) $("cardSide").innerHTML = $("cardSide").dataset.tram;
    $("cardEgo").textContent = tr("Fahrersicht");
  }
  $("cardRide").hidden = true;
  $("card").hidden = true; $("card").dataset.kind = ""; $("cardSave").hidden = true; $("cardFav").hidden = true; plainCardHead();
  // (kept since following ended, see stopFollow, or since a tap eased the map to the card's free part, see cardTapCam)
  cardTapCam.on = false;
  if (followPad) { restorePadding(followPad); followPad = null; }
  vehicles?.follow(null); trains?.veh.follow(null); $("card").classList.remove("expanded"); map.doubleClickZoom.enable(); cardPlace = null; clearInterval(depTimer); clearInterval(airTimer); $("cardAir").hidden = true; document.body.classList.remove("card-open");
  $("cardRoute").hidden = false;
  map.getSource("veh-route")?.setData({ type: "FeatureCollection", features: [] });
  map.getSource("veh-stops")?.setData({ type: "FeatureCollection", features: [] });
  markStop(null);
  if (map.getLayer("ubahn")) map.setFilter("ubahn", null);
  queueMicrotask(camLimits);   // (after whatever opens next: another card, or the ride going on with its next trip)
}
$("cardClose").addEventListener("click", closeCard);
// on a computer the card opens right beside the clicked blip by default (right side when room, else left), leaving
// the map still; moving it by its head with the mouse stores the preferred spot (tv-card-at, as a share of the free
// room so it fits another window size too), and a double click on the head returns to "beside the blip". Live
// vehicle/station/aircraft cards keep docking at the right edge unless moved.
const cardDesk = matchMedia("(min-width: 641px) and (pointer: fine)");
const SIDE_DOCK_KINDS = new Set(["fahrzeug", "ubahn", "tram", "bahnhof", "fernbahnhof", "bus", "flugzeug", "flughafen", "tagesverlauf"]);
function deskBounds(box) {
  const seen = (el) => { const r = el && !el.hidden ? el.getBoundingClientRect() : null; return r && r.width > 0 && r.height > 0 ? r : null; };
  let minX = 12, maxX = box.width - 12, minY = 12, maxY = box.height - 44;
  const leg = seen($("legend"));
  if (leg && leg.height > box.height * 0.35) minX = Math.max(minX, leg.right - box.left + 12);
  const ctrl = seen(document.querySelector(".controls"));
  if (ctrl) maxX = Math.min(maxX, ctrl.left - box.left - 12);
  const trip = seen($("trip"));
  if (trip && trip.top - box.top < 80) minY = Math.max(minY, trip.bottom - box.top + 12);
  return { minX, maxX, minY, maxY };
}
function placeCard() {
  const card = $("card");
  card.classList.remove("peek", "near-blip");
  clearTimeout(tipTimer); $("tip").hidden = true;   // a place's name under the pointer would show through the card
  card.classList.remove("placed"); card.style.left = card.style.top = card.style.right = card.style.bottom = "";
  if (!cardDesk.matches || card.hidden) return;
  const box = card.offsetParent?.getBoundingClientRect(); if (!box) return;
  let at = null;
  try { at = JSON.parse(localStorage.getItem("tv-card-at")); } catch {}
  if (at && at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1) {
    card.classList.add("placed");
    // put down nearer the right or the bottom: it keeps that distance to that edge (a taller card, or one whose
    // departures come in after it opened, grows upwards and stays on screen); else the distance to the left and top
    if (at.r != null) { card.style.right = Math.max(0, Math.round(at.r)) + "px"; card.style.left = "auto"; }
    else { card.style.left = Math.round(at.x * Math.max(0, box.width - card.offsetWidth)) + "px"; card.style.right = "auto"; }
    if (at.b != null) { card.style.bottom = Math.max(0, Math.round(at.b)) + "px"; card.style.top = "auto"; }
    else { card.style.top = Math.round(at.y * Math.max(0, box.height - card.offsetHeight)) + "px"; card.style.bottom = "auto"; }
    if (typeof riding !== "undefined" && riding) rideSignFit();
    return;
  }
  // default on desktop for place/event/landmark cards: anchor right beside the clicked blip
  if (!SIDE_DOCK_KINDS.has(card.dataset.kind) && cardPlace?.pos && typeof map !== "undefined") {
    const pt = map.project(cardPlace.pos);
    const { minX, maxX, minY, maxY } = deskBounds(box);
    const w = card.offsetWidth || Math.min(340, box.width - 140), h = card.offsetHeight || 200, gap = 34;
    let x;
    if (pt.x + gap + w <= maxX) x = Math.max(minX, pt.x + gap);
    else if (pt.x - gap - w >= minX) x = Math.min(maxX - w, pt.x - gap - w);
    else x = Math.max(minX, Math.min(maxX - w, pt.x + gap));
    const y = Math.max(minY, Math.min(Math.max(minY, maxY - h), pt.y - Math.min(h * 0.35, 96)));
    card.classList.add("placed", "near-blip");
    card.style.left = Math.round(x) + "px";
    card.style.top = Math.round(y) + "px";
    card.style.right = card.style.bottom = "auto";
  }
  if (typeof riding !== "undefined" && riding) rideSignFit();
}
addEventListener("resize", placeCard);
{
  const head = $("card").querySelector(".card-head");
  let drag = null;
  head.addEventListener("pointerdown", (e) => {
    if (!cardDesk.matches || e.pointerType !== "mouse" || e.button !== 0 || e.target.closest("button")) return;
    const card = $("card"), r = card.getBoundingClientRect(), box = card.offsetParent.getBoundingClientRect();
    // moving the card by hand on desktop must never shift the map camera
    cardTapCam.on = false;
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, box, w: r.width, h: r.height };
    card.classList.add("placed", "dragging"); card.style.left = r.left - box.left + "px"; card.style.top = r.top - box.top + "px"; card.style.right = card.style.bottom = "auto";
    head.setPointerCapture(e.pointerId); e.preventDefault();
  });
  head.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const { box, w, h } = drag, card = $("card");
    card.style.left = Math.max(0, Math.min(box.width - w, e.clientX - box.left - drag.dx)) + "px";
    card.style.top = Math.max(0, Math.min(box.height - h, e.clientY - box.top - drag.dy)) + "px";
  });
  const drop = () => {
    if (!drag) return;
    const { box, w, h } = drag, card = $("card");
    drag = null; card.classList.remove("dragging");
    const left = parseFloat(card.style.left), top = parseFloat(card.style.top);
    const x = left / Math.max(1, box.width - w), y = top / Math.max(1, box.height - h);
    const r = box.width - w - left, b = box.height - h - top;
    try { localStorage.setItem("tv-card-at", JSON.stringify({ x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)), ...(r < left ? { r } : {}), ...(b < top ? { b } : {}) })); } catch {}
    placeCard();
  };
  head.addEventListener("pointerup", drop);
  head.addEventListener("pointercancel", drop);
  head.addEventListener("dblclick", (e) => {
    if (!cardDesk.matches || e.target.closest("button")) return;
    try { localStorage.removeItem("tv-card-at"); } catch {}
    placeCard();
  });
}
$("cardRoute").addEventListener("click", () => { if (cardPlace) setWaypoint(cardPlace.pos, cardPlace.name); closeCard(); });

/* ---------- "Stimmt etwas nicht?": an anonymous note to OpenStreetMap about the place (site/report.mjs) ---------- */
function report() {
  return import(`./report.mjs?v=${V}`).then((m) => {
    m.setup({ makeSheet, tr, locale: LOCALE, lang: LANG, css: `/report.css?v=${V}`, card: () => $("card"), opener: () => $("cardReport"),
      host: /(^|\.)nenaj\.at$/.test(location.hostname) ? location.hostname : "maps.nenaj.at" });
    reportMod = m;
    return m;
  });
}
$("cardReport").addEventListener("click", () => {
  const p = cardPlace?.report;
  if (!p) return;
  if (reportMod?.isOpen()) { reportMod.close(); return; }
  report().then((m) => m.open({ pos: cardPlace.pos, name: p.named ? cardPlace.name : "", kind: p.kind, kindLabel: p.kindLabel, kindEn: catEn(p.kind), ref: p.ref() })).catch(() => {});
});

/* ---------- Impressum, Datenschutz (Legal notice, Privacy) in a sheet over the map: the map stays as it is, back
   closes it (site/legal-sheet.mjs; Bogen "tiny vienna", page "Rechtliches im Kärtchen"). Every link to one of the four
   pages on the map's page (the footer, the sources); a page that cannot be had opens as a page, as before ---------- */
const LEGAL_PATH = /^\/(impressum|datenschutz|legal|privacy)(?:\.html|\/)?$/;
const legalSheet = () => import(`./legal-sheet.mjs?v=${V}`).then((m) => {
  m.setup({ makeSheet, tr, css: `/legal-sheet.css?v=${V}`, app: PHONE_APP });
  return m;
});
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self") || a.closest("#legal")) return;
  let u;
  try { u = new URL(a.href); } catch { return; }
  const m = u.protocol === location.protocol && u.host === location.host ? LEGAL_PATH.exec(u.pathname) : null;
  if (!m) return;
  e.preventDefault();
  const away = () => { location.href = a.href; };
  legalSheet().then((mod) => mod.open(m[1], { anchor: u.hash.slice(1) || null, opener: a })).then((ok) => { if (!ok) away(); }, away);
});

/* ---------- the radar shows the blips too, as a game radar does ---------- */
function setupRadarBlips() {
  if (!radar || !poiFC) return;
  const go = () => {
    for (const [k, img] of IMAGES) if (!radar.hasImage("cat-" + k)) radar.addImage("cat-" + k, img, { pixelRatio: 2 });
    radar.addSource("pois", { type: "geojson", data: poiFC });
    for (let i = LEVELS.length - 1; i >= 0; i--) {
      radar.addLayer({ id: "pois-" + i, type: "symbol", source: "pois", minzoom: LEVELS[i], filter: poiFilter(i),
        layout: { "icon-image": ["concat", "cat-", ["get", "k"]], "icon-size": .5, "symbol-sort-key": SORT_KEY, "icon-padding": 0 } });
    }
    favImages(radar).then(() => {
      if (radar.getSource("favs")) return;
      radar.addSource("favs", { type: "geojson", data: favData() });
      radar.addLayer({ id: "favs", type: "symbol", source: "favs", layout: { visibility: favsOn() ? "visible" : "none", "icon-image": ["concat", "fav-", ["get", "kind"]],
        "icon-size": .56, "icon-allow-overlap": true, "symbol-sort-key": ["get", "r"] } });
    });
  };
  if (radar.isStyleLoaded()) go(); else radar.once("load", go);
}

/* ---------- charging stations (site/charging.mjs, docs/charging.md): the charger card, "Freie Ladestation in der Nähe"
   in the planner (car) and while driving, as a stop or the new destination. The live status comes from E-Control
   through the charging relay (relay/charge.mjs) at CHARGE_ONLINE (also in the pages' connect-src); local/serve.mjs or a
   test may name one on the page (data-charge). It answers only maps.nenaj.at and world.nenaj.at: elsewhere (a copy on
   another computer) no live status, nothing is asked, the status says unknown */
function chargeBase() {
  const CHARGE_ONLINE = "https://charge.nenaj.at";
  return document.documentElement.dataset.charge || (/(^|\.)nenaj\.at$/.test(location.hostname) ? CHARGE_ONLINE : "");
}
let chargeMod = null;
function charging() {
  return import(`./charging.mjs?v=${V}`).then((m) => {
    m.setup({ makeSheet, map, tr, locale: LOCALE, fmtDist, live: chargeBase(), css: `/charging.css?v=${V}`, data: `/data/at/laden.json?v=${DV}`,
      cardPlace: () => cardPlace, here: () => player.pos || origin(), center: () => map.getCenter().toArray(), goal: () => waypoint,
      route: () => (nav.on ? (nav.route ? { line: nav.route.line, done: nav.done || 0 } : null) : routeLine ? { line: routeLine, done: 0 } : null),
      navOn: () => nav.on, setGoal: (pos, name) => setWaypoint(pos, name), navGoal: navNewGoal,
      // (a station only E-Control knows: the map's own card, draggable like every other, its blip a charger)
      openCharger: (pos, name) => { const c = CATS.findIndex((k) => k.key === "laden"); if (c >= 0) openCard({ geometry: { type: "Point", coordinates: pos.slice() }, properties: { c, name: name || "", d: -1 } }); return c >= 0; },
      linkAfter: (a) => { linkParam("weiter", a ? fmtCoord(a.pos) : null); linkParam("wn", a?.name || null); },
      say: (de, en) => { if (nav.on) speak(LANG !== "de" ? vt(en) : de, true); } });
    chargeMod = m;
    return m;
  });
}
/* ---------- "In der Nähe": the map as a list, for screen readers, the keyboard and anyone who wants it (site/near.mjs,
   docs/accessibility-plan.md item 1). The button beside the search, the key I and the skip link open it ---------- */
let nearMod = null;
function nearLoad() {
  return import(`./near.mjs?v=${V}`).then((m) => {
    m.setup({ makeSheet, map, tr, locale: LOCALE, fmtDist, openNow, openSoon, badge, css: `/near.css?v=${V}`,
      cats: () => CATS, feats: () => FEATS, here: () => player.pos, world: WORLD,
      locate: () => locBtn.click(),
      // (Austria roughly, as loadCells reads it)
      austria: (p) => p[0] > 9.4 && p[0] < 17.3 && p[1] > 46.3 && p[1] < 49.1, phone: () => innerWidth <= 640, button: () => $("nearBtn"),
      busy: () => nav.on || !!riding || !!following || !!flying,
      loadAround: (box) => loadCells(box), loading: () => [...CELLS.values()].includes("loading"),
      details: async (f) => {
        const d = f.properties.d;
        if (d < 0) return null;
        if (!DET.has(d) && DREF.has(d)) { const [cell, row] = DREF.get(d), det = (await cellDetails(cell))?.[row]; if (det) DET.set(d, det); }
        return DET.get(d) || null;
      },
      // (the card takes the focus from the row at once: the row stays on screen beside it on a computer)
      open: (f) => { if (f.ev) openEvent(f.ev); else openCard(f); cardTapCam(true); $("card").focus({ preventScroll: true }); },
      // (the events shown now within reach, site/events.mjs: a group of their own at the top)
      events: (pos, reach) => (evM && eventsOn() ? evM.near(pos, reach).map(({ e, s, d }) => ({ e, s, d, kind: evM.kindLabel(e), icon: evM.iconUrl(e.k, s.st) })) : []),
      departures: (diva) => api(`/api/departures?diva=${diva}`, 45000, true).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      nowWord: () => (LANG === "de" ? "jetzt" : navText("now")),
      chargers: (items) => (chargeBase() && !WORLD ? charging().then((m) => m.statusAt(items)) : Promise.resolve(null)),
      chargeSource: (at) => chargeMod?.sourceLine(at) || null });
    nearMod = m;
    return m;
  });
}
const toggleNear = () => nearLoad().then((m) => m.toggle()).catch((e) => console.warn("near", e));
$("nearBtn").addEventListener("click", toggleNear);
$("nearSkip").addEventListener("click", (e) => { e.preventDefault(); nearLoad().then((m) => m.open()).catch(() => {}); });
// a destination kept behind a charger stop, from the link (a reload on the way to the charger)
const afterFromLink = () => { const h = hashParams(), p = lonLat(h.get("weiter")); return p ? { pos: p, name: h.get("wn") || "" } : null; };
// navigating: another destination (a charger). The goal changes only once there is a route to it: without one (no
// connection, the day's limit) the drive goes on to the old goal and says so. Resolves true when it changed
async function navNewGoal(pos, name) {
  const old = waypoint, use = () => {
    wpEl.querySelector(".wp-name").textContent = name || "";
    wpMarker.setLngLat(pos);
    $("goalInput").value = name || "";
    navSave();
  };
  waypoint = { pos, name };
  if (!player.pos) { use(); return true; }   // (no position yet: the route is planned to it once there is one)
  nav.reroute = "busy"; nav.lastReroute = Date.now();
  const ok = await navRoute();
  if (!nav.on) return false;
  nav.reroute = null;
  if (!ok) { waypoint = old; flash(tr("keine Route gefunden")); navUpdate(); return false; }
  use(); voice.said.clear(); navUpdate();
  return true;
}
/* ---------- comfort while navigating (site/voice-command.mjs; Bogen "tiny vienna", page "Komfort"): a stop on the way
   (fuel, a supermarket, a pharmacy, a toilet, a cash machine) from the places this page has loaded, the ones with the
   smallest detour first; the destination is kept behind the stop (in the address too: nach, nn) and comes next when
   the stop is reached. And what the voice commands ask of the navigation: how long, where am I, the next move again,
   another way to travel, home and work ---------- */
let navAfter = null, voiceCmd = null, voiceCmdLoad = null;
const navAfterFromLink = () => { const h = hashParams(), p = lonLat(h.get("nach")); return p ? { pos: p, name: h.get("nn") || "" } : null; };
function navSetAfter(a) {
  navAfter = a;
  linkParam("nach", a ? fmtCoord(a.pos) : null); linkParam("nn", a?.name || null);
}
function navTakeAfter() { const a = navAfter; if (a) navSetAfter(null); return a; }
const STOP_KINDS = ["tanke", "laden", "supermarkt", "apotheke", "wc", "bankomat"];
// the places of a kind along the rest of the route: how far ahead, how far off it, and about how long the detour
// takes (there and back at a side street's pace, by car a little for stopping and starting). At most three
function stopsAlong(kind) {
  if (!nav.on || !nav.route || !player.pos) return [];
  const L = nav.route.line, C = nav.cum, done = nav.done || 0, total = C[C.length - 1];
  const car = nav.profile === "car", pace = nav.profile === "foot" ? 1.3 : nav.profile === "bike" ? 4.2 : 8.3;
  const reach = car ? 1500 : nav.profile === "bike" ? 600 : 300, c = CATS.findIndex((k) => k.key === kind);
  if (c < 0) return [];
  // (the rest of the route as a box, for a first cut)
  let i0 = 0; while (i0 < C.length - 2 && C[i0 + 1] < done) i0++;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = i0; i < L.length; i++) { x0 = Math.min(x0, L[i][0]); x1 = Math.max(x1, L[i][0]); y0 = Math.min(y0, L[i][1]); y1 = Math.max(y1, L[i][1]); }
  const mx = reach / KX, my = reach / KY, out = [], goal = waypoint?.pos;
  for (const f of FEATS) {
    if (f.properties.c !== c) continue;
    const p = f.geometry.coordinates;
    if (p[0] < x0 - mx || p[0] > x1 + mx || p[1] < y0 - my || p[1] > y1 + my) continue;
    if (goal && dist(p[0], p[1], goal[0], goal[1]) < 40) continue;
    let off = Infinity, at = 0;
    for (let i = i0; i < L.length - 1; i++) {
      const ax = (L[i][0] - p[0]) * KX, ay = (L[i][1] - p[1]) * KY, dx = (L[i + 1][0] - L[i][0]) * KX, dy = (L[i + 1][1] - L[i][1]) * KY, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0, d = Math.hypot(ax + dx * t, ay + dy * t);
      if (d < off) { off = d; at = C[i] + (C[i + 1] - C[i]) * t; }
    }
    const ahead = at - done;
    // (behind you, or so close ahead by car that the turn is already missed)
    if (off > reach || ahead < (car ? 120 : -20)) continue;
    const secs = (2 * off * 1.35) / pace + (car ? 45 : 0);
    out.push({ name: f.properties.name || catLabel(CATS[c].key, CATS[c].label), pos: p.slice(), off, ahead: Math.max(0, ahead), secs, min: Math.max(1, Math.round(secs / 60)), f });
  }
  // (the smallest detour first; of two alike the one that comes sooner)
  const speed = total > 0 && nav.route.seconds ? total / nav.route.seconds : pace;
  out.sort((a, b) => a.secs + (0.1 * a.ahead) / speed - (b.secs + (0.1 * b.ahead) / speed));
  // (one chain's two pumps side by side are one row)
  const pick = [];
  for (const it of out) { if (!pick.some((q) => q.name === it.name && dist(q.pos[0], q.pos[1], it.pos[0], it.pos[1]) < 150)) pick.push(it); if (pick.length === 3) break; }
  return pick;
}
// this place as a stop: the navigation goes there first, the destination it had comes after it. Resolves the name of
// what comes after, or null when no route to the stop was found (the drive goes on as before)
async function navAddStop(pos, name) {
  if (!nav.on || !waypoint) return null;
  // (one stop at a time: a new one replaces the stop before it, a charger stop too, whose kept destination comes after)
  const final = navAfter || afterFromLink() || { pos: waypoint.pos.slice(), name: waypoint.name || $("goalInput").value.trim() };
  if (!(await navNewGoal(pos.slice(), name))) return null;
  navSetAfter(final);
  navUpdate();
  return final.name || tr("Ziel");
}
async function navSkipStop() {
  if (!nav.on || !navAfter) return null;
  const a = navAfter;
  if (!(await navNewGoal(a.pos, a.name))) return null;
  navSetAfter(null); navUpdate();
  return a.name || tr("Ziel");
}
let stopPins = [];
function showStops(items) {
  for (const m of stopPins) m.remove();
  stopPins = (items || []).map((it, i) => new maplibregl.Marker({ element: Object.assign(document.createElement("div"), { className: "vc-pin", textContent: String(i + 1) }) }).setLngLat(it.pos).addTo(map));
}
function navEta() {
  if (!nav.route || nav.reroute || nav.done == null) return null;
  const total = nav.cum[nav.cum.length - 1], left = Math.max(0, total - nav.done), secs = nav.route.seconds * (left / Math.max(1, total));
  const eta = new Date(nowMs() + secs * 1000), h = eta.getHours(), m = eta.getMinutes();
  return { time: fmtTime(secs), timeSay: sayTime(secs), at: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, h: String(h),
    m: LANG === "de" ? (m ? String(m) : "") : m === 0 ? "o'clock" : m < 10 ? `oh ${m}` : String(m) };
}
// the street you are on: the address register's nearest house where the page has it, else the street of the route
async function navWhere() {
  const p = glide.pos || player.pos;
  if (!p) return null;
  const a = map.getZoom() >= ADDR_ZOOM ? await addressAt(map.project(p), { lng: p[0], lat: p[1] }).catch(() => null) : null;
  if (a?.line1) return [a.line1, a.line2].filter(Boolean).join(", ");
  if (!nav.route) return null;
  let name = "";
  for (const st of nav.steps) { if (st.name && nearestOnRoute(st.loc).at <= (nav.done || 0) + 5) name = st.name; }
  return name || null;
}
function navRepeat() {
  const next = nav.next;
  if (!nav.route || nav.reroute) return null;
  const en = LANG !== "de", st = next?.st || { type: "arrive" }, m = next ? next.metres : Math.max(0, nav.cum[nav.cum.length - 1] - (nav.done || 0));
  const move = en ? sayEn(st) : say(st), low = (x) => x.charAt(0).toLowerCase() + x.slice(1);
  const what = st.type === "arrive" ? (en ? `${sayEn(st)}: ${goalName()}` : `Ziel: ${goalName()}`) : st.name ? (en ? vt("{what} onto {street}", { what: move, street: st.name }) : `${move} in ${st.name}`) : move;
  return { shown: `${fmtDist(m)}: ${st.type === "arrive" ? goalName() : sayShown(st) + (st.name ? " " + tr("in") + " " + st.name : "")}`,
    said: en ? `In ${sayDist(m)}, ${low(what)}.` : `In ${sayDist(m)} ${st.type === "arrive" ? what : low(what)}.` };
}
// another way to travel from here on: the same destination, planned anew
async function navSwitchMode(m) {
  const b = modeBox.querySelector(`[data-mode="${CSS.escape(m)}"]:not([hidden])`), was = tripMode;
  if (!b || m === "oeffi" || !nav.on || !waypoint) return false;
  if (was === m) return true;
  b.click(); nav.profile = navProfile();
  if (!(await navNewGoal(waypoint.pos, waypoint.name))) { modeBox.querySelector(`[data-mode="${CSS.escape(was)}"]`)?.click(); nav.profile = navProfile(); return false; }
  navKinds = nav.profile === "car" ? ["tanke", "laden"] : nav.profile === "bike" ? [] : null; applyFilters();
  $("navCharge").hidden = nav.profile !== "car" || WORLD;
  navSave();
  return true;
}
// home or work as the new destination: null when none is saved, false when no route was found
async function navToSaved(kind) {
  const x = savedList().find((q) => q.kind === kind);
  if (!x) return null;
  if (!(await navNewGoal(x.pos.slice(), tr(SAVE_KINDS[kind])))) return false;
  navSetAfter(null); navUpdate();
  return true;
}
function voiceCommands() {
  return voiceCmdLoad ??= import(new URL("./voice-command.mjs" + new URL(import.meta.url).search, import.meta.url).href).then((m) => {
    // (the microphone only where the map has both a speech model and a voice for the language: German and English)
    const hears = (LANG === "de" || LANG === "en") && HAS_VOICE && !!asrModel();
    voiceCmd = m.setup({ lang: LANG, bar: $("navBottom"), before: $("navVoice"), fmtDist, test: new URLSearchParams(location.search).has("test"),
      asr: hears ? () => voiceSearch().then(({ api }) => api) : null,
      say: (text) => speakThen(String(text || "").replace(/\s+([.,?])/g, "$1")), hold: voiceHold,
      unlock: () => { if (voice.on) { unlockAudio(); loadVoice(); } },
      // (in the app without a spotter of its own there is one microphone: the wake word lets go of it for a command)
      onOpen: () => { navMenu(false); if (window.__tinymaps?.mic && !window.__tinymaps?.kws) wakeMod?.stop(); }, quiet: voiceQuiet, onStyle: () => { if (nav.on) navFit(true); },
      onClose: () => { if (nav.on && localStorage.getItem("tv-wake") === "on" && wakeMod && !wakeMod.on) wakeWord(true); },
      nav: { eta: navEta, where: navWhere, repeat: navRepeat, end: () => stopNav(), setVoice, volume: voiceVolume,
        // (the share button may be folded into "Mehr": the menu then opens at the microphone)
        share: () => { if (nav.on && waypoint) share("nav", $("navShare").offsetParent ? $("navShare") : $("navMic")); },
        mode: navSwitchMode, saved: navToSaved, skipStop: navSkipStop, // (none at first may mean the page is still loading its places, after a new route or a change of filters: asked again for up to 4 s)
        stops: async (kind) => { let l = stopsAlong(kind); for (let i = 0; !l.length && i < 8 && nav.on; i++) { await new Promise((r) => setTimeout(r, 500)); l = stopsAlong(kind); } return l; }, showStops,
        addStop: (it) => navAddStop(it.pos, it.name),
        kinds: () => STOP_KINDS.filter((k) => CATS.some((c) => c.key === k) && (nav.profile === "car" || (k !== "tanke" && k !== "laden"))),
        // (by car where the live charger list answers: that list, with what is free, instead of plain places)
        chargers: () => { if (nav.profile !== "car" || !chargeBase() || WORLD) return false; charging().then((c) => c.openList("route")).catch(() => {}); return true; } } });
    const b = $("navStop");
    b.setAttribute("aria-label", voiceCmd.text.kinds); b.title = voiceCmd.text.kinds; b.querySelector(".nav-label").textContent = voiceCmd.text.kinds;
    b.hidden = false;
    if (nav.on) navFit(true);
    return voiceCmd;
  }).catch((err) => { voiceCmdLoad = null; throw err; });
}
{
  const b = document.createElement("button");
  b.type = "button"; b.id = "navStop"; b.className = "nav-charge nav-stop"; b.hidden = true;
  b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18s5.5-5.2 5.5-9.5a5.5 5.5 0 0 0-11 0C4.5 12.8 10 18 10 18z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M10 6v5M7.5 8.5h5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
  b.append(Object.assign(document.createElement("span"), { className: "nav-label" }));
  b.addEventListener("click", () => voiceCommands().then((v) => v.kinds()).catch(() => {}));
  $("navExtra").append(b);
}
/* ---------- "Hey Maps" (site/wake-word.mjs, docs/wake-word.md): an experiment, off until switched on in the
   settings. On: the microphone is open only while a
   navigation runs and the page is in front; a tiny model on the audio thread waits for the word, nothing is recorded
   or sent. Heard: a short tone, then one command as after a tap on the microphone ---------- */
let wakeMod = null, wakeLoad = null;
function wakeSetup() {
  return wakeLoad ??= import(new URL("./wake-word.mjs" + new URL(import.meta.url).search, import.meta.url).href).then((m) => (wakeMod = m.setup({
    model: `/kws/hey-maps.json?v=${DV}`, threshold: Number(localStorage.getItem("tv-wake-thr")) || undefined,
    // (not while the map speaks, a command is being heard, or the page is in the background)
    muted: () => voiceTalking() || !!voiceCmd?.open || document.hidden,
    onState: (on) => { voiceCmd?.micOpen(on); document.body.classList.toggle("wake-open", on); },
    onHit: (score) => {
      if (!nav.on || !voiceCmd || voiceCmd.open) return;
      document.body.dataset.wakeHits = String(Number(document.body.dataset.wakeHits || 0) + 1);
      // (in the app without a spotter of its own there is one microphone: the wake word lets go of it for the command)
      if (window.__tinymaps?.mic && !window.__tinymaps?.kws) wakeMod.stop();
      try { const c = voice.ctx; if (c && c.state === "running") { const d = c.createBufferSource(); d.buffer = chime(c); d.connect(c.destination); d.start(); } } catch {}
      voiceCmd.wake(true);
    } }))).catch((err) => { wakeLoad = null; throw err; });
}
async function wakeWord(on) {
  if (!on) { wakeMod?.stop(); return; }
  if (!nav.on || !voiceCmd?.hears || document.hidden) return;
  // (only when switched on in the settings: the map never offers it by itself)
  if (localStorage.getItem("tv-wake") !== "on") return;
  const w = await wakeSetup().catch(() => null);
  if (!w || w.on || !(await w.available())) return;
  w.start().catch((err) => {
    console.warn("wake word", err);
    if (err?.name === "NotAllowedError" || err?.name === "SecurityError") flash(tr("Das Mikrofon ist für diese Seite gesperrt."));
  });
}
// (in the background the microphone is shut; back in front it opens again)
document.addEventListener("visibilitychange", () => { if (document.hidden) wakeMod?.stop(); else if (nav.on && localStorage.getItem("tv-wake") === "on") wakeWord(true); });
function chargeBlips() {
  if (!chargeBase() || WORLD) return;
  const on = !!shown?.has("laden");
  if (on || chargeMod) charging().then((m) => m.showBlips(on)).catch(() => {});
}
map.on("moveend", chargeBlips);
{
  const bolt = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 5 14h6l-1 8 8-12h-6z" fill="#9BE67A"/></svg>';
  const t = document.createElement("button");
  t.type = "button"; t.id = "tripCharge"; t.className = "trip-charge"; t.hidden = true;
  t.innerHTML = bolt; t.append(tr("Freie Ladestation in der Nähe"));
  t.addEventListener("click", () => charging().then((m) => m.openList()));
  $("navGo").before(t);
  const n = document.createElement("button");
  n.type = "button"; n.id = "navCharge"; n.className = "nav-charge"; n.hidden = true; n.innerHTML = bolt;
  n.setAttribute("aria-label", tr("Freie Ladestation in der Nähe")); n.title = tr("Freie Ladestation in der Nähe");
  n.append(Object.assign(document.createElement("span"), { className: "nav-label", textContent: tr("Freie Ladestation in der Nähe") }));
  n.addEventListener("click", () => charging().then((m) => (m.listOpen() ? m.closeList() : m.openList(waypoint ? "route" : "me"))));
  $("navExtra").append(n);
}

/* ---------- events (site/events.mjs, docs/events.md, Bogen "tiny vienna", page "Events"): markets, festivals and big
   dates as diamonds on the map while they are on or about to begin. A layer of its own with a switch in the settings
   and a row in the legend ("tv-events", on unless switched off); the card is the place card. Function declarations
   and a var: the map's start calls them ---------- */
var evM = null, evLoad = null;
function eventsOn() { try { return localStorage.getItem("tv-events") === "on"; } catch { return false; } }
function events() {
  return evLoad ??= import(`./events.mjs?v=${V}`).then((m) => {
    m.setup({ map, tr, locale: LOCALE, nowMs, url: `/data/events.json?v=${V}`, on: eventsOn, count: eventsCount });
    evM = m;
    return m;
  }).catch(() => { evLoad = null; return null; });
}
function startEvents() { if (eventsOn() && !ISLE) events().then((m) => m?.update()); }
function eventsCount(n) { const c = $("evCount"); if (c) c.textContent = n == null ? "" : fmt(n); }
function setEvents(on) {
  try { localStorage.setItem("tv-events", on ? "on" : "off"); } catch {}
  $("setEvents").checked = on;
  $("evHead")?.setAttribute("aria-pressed", String(on));
  if (!on && $("card").dataset.kind === "event") closeCard();
  if (on || evM) events().then((m) => m?.apply());
}
// the calendar icon of the legend's row (Lucide calendar-days, same 2-pass outline style as iconSvg)
const EV_ICON = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><g transform="translate(4 4)" fill="none" stroke="#0A121E" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v3"/><path d="M16 2v3"/><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/></g><g transform="translate(4 4)" fill="none" stroke="#FFCC3D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v3"/><path d="M16 2v3"/><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/></g></svg>');
function eventsLegend() {
  const li = document.createElement("li"), b = document.createElement("button");
  b.type = "button"; b.className = "kind ev-head"; b.id = "evHead";
  b.setAttribute("aria-pressed", String(eventsOn()));
  b.append(Object.assign(document.createElement("img"), { src: EV_ICON, alt: "" }),
    Object.assign(document.createElement("span"), { className: "label", textContent: tr("Events") }),
    Object.assign(document.createElement("span"), { className: "n", id: "evCount" }));
  b.addEventListener("click", () => setEvents(!eventsOn()));
  li.append(b);
  return li;
}
// an event's card: the place card with its dates and today's hours (events.mjs showCard), the route there and sharing
function openEvent(ev) {
  if (!evM || !ev) return;
  liveAt.m?.closeSheet();
  plainCardHead();
  const card = $("card");
  card.dataset.kind = "event";
  map.doubleClickZoom.disable();
  cardPlace = { pos: ev.p.slice(), name: ev.n, ev: ev.id };
  for (const id of ["cardStatus", "cardHours", "cardAddr", "cardWeb", "cardPhone", "cardLines", "cardCuisine", "cardAccess", "cardSrc", "cardDeps", "cardAir"]) $(id).hidden = true;
  clearInterval(depTimer); clearInterval(airTimer);
  evM.showCard(ev);
  // (the selected marker as for a place: the pink ring and the diamond on top)
  evM.selIcon(ev.k).then(() => { if (cardPlace?.ev === ev.id) selMark({ geometry: { type: "Point", coordinates: ev.p.slice() }, properties: { k: "ev-" + ev.k } }); });
  $("cardRoute").hidden = false;
  card.hidden = false;
  placeCard();
  renderSave();
  document.body.classList.add("card-open");
}

/* ---------- Wiens Gemeindebauten (site/gemeindebauten.mjs, docs/gemeindebauten.md): the footprints of every Anlage
   from Stadt Wien's open data, a warm red on the ground under the houses and as a slab over the roofs in 3D. A layer
   of its own with a switch in the settings and a row in the legend ("tv-gb", on unless switched off); the card is
   the place card. Function declarations and a var: the map's start calls them ---------- */
var gbM = null, gbLoad = null, gbOpen = -1;   // (gbOpen: the Anlage whose card is open, for its link)
function gemeindebautenOn() { try { return localStorage.getItem("tv-gb") !== "off"; } catch { return true; } }
function gemeindebauten() {
  return gbLoad ??= import(`./gemeindebauten.mjs?v=${V}`).then((m) => {
    m.setup({ map, tr, locale: LOCALE, url: `/data/wien/gemeindebauten.json?v=${DV}`, roofs: `/data/wien/gemeindebauten.roofs.json?v=${DV}`, on: gemeindebautenOn, count: gemeindebautenCount,
              tilted: () => navTilt || map.getPitch() > 8, model: () => bkmActive,
              cells: () => [...bkmIn.keys()],   // the model's cells in the map: their parts in an Anlage step down under the bodies
              bezirkName: (nr) => bezirke.find((b) => b.nr === nr)?.name || "" });
    gbM = m;
    return m;
  }).catch((e) => { console.warn("gemeindebauten", e); gbLoad = null; return null; });
}
// on Wien's page at the start, elsewhere once the view reaches the city
function startGemeindebauten() {
  if (!gemeindebautenOn()) return;
  const reach = () => { const b = map.getBounds(); return map.getZoom() >= 10 && b.getEast() > 16.18 && b.getWest() < 16.58 && b.getNorth() > 48.11 && b.getSouth() < 48.33; };
  if (CITY.slug === "wien" || reach()) gemeindebauten().then((m) => m?.update());
  else map.on("moveend", function seen() { if (!reach()) return; map.off("moveend", seen); gemeindebauten().then((m) => m?.update()); });
}
// the legend's count is that of the finished Anlagen; the ones under construction or planned have a line of their own
function gemeindebautenCount(n, planned) {
  const c = $("gbCount"); if (c) c.textContent = n == null ? "" : fmt(n);
  const row = $("gbPlan"); if (row) row.hidden = !planned;
  const p = $("gbPlanCount"); if (p) p.textContent = planned ? fmt(planned) : "";
}
function setGemeindebauten(on) {
  try { localStorage.setItem("tv-gb", on ? "on" : "off"); } catch {}
  $("setGembauten").checked = on;
  $("gbHead")?.setAttribute("aria-pressed", String(on));
  if (!on && $("card").dataset.kind === "gemeindebau") closeCard();
  if (on || gbM) gemeindebauten().then((m) => m?.apply());
}
// the badge of the legend's row (the module's iconUrl, the same picture, which is not loaded yet at this point)
const GB_ICON = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" rx="5" fill="#D81E26" stroke="#0A121E" stroke-width="2.6"/><g transform="translate(7.4 7.4) scale(.72)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></g></svg>');
function gemeindebautenLegend() {
  const li = document.createElement("li"), b = document.createElement("button");
  // (the row where the layer loads: Wien's page and Austria's; on the world's page nothing loads, so no row)
  if (CITY.slug !== "wien" && !TILE_MODE) return document.createDocumentFragment();
  b.type = "button"; b.className = "kind gb-head"; b.id = "gbHead";
  b.setAttribute("aria-pressed", String(gemeindebautenOn()));
  b.append(Object.assign(document.createElement("img"), { src: GB_ICON, alt: "" }),
    Object.assign(document.createElement("span"), { className: "label", textContent: tr("Gemeindebauten") }),
    Object.assign(document.createElement("span"), { className: "n", id: "gbCount" }));
  b.addEventListener("click", () => setGemeindebauten(!gemeindebautenOn()));
  li.append(b);
  // under the row: the Anlagen under construction or planned, in the purple of the map, with their own count
  const plan = document.createElement("div");
  plan.id = "gbPlan"; plan.className = "gb-plan"; plan.hidden = true;
  plan.append(Object.assign(document.createElement("i"), { ariaHidden: "true" }),
    Object.assign(document.createElement("span"), { textContent: tr("in Bau / geplant") }),
    Object.assign(document.createElement("span"), { className: "n", id: "gbPlanCount" }));
  li.append(plan);
  return li;
}
// a Gemeindebau's card: the place card with the Anlage's rows (gemeindebauten.mjs showCard), the route there and sharing
function openGemeindebau(i) {
  const a = gbM?.anlage(i);
  if (!a) return;
  liveAt.m?.closeSheet();
  plainCardHead();
  const card = $("card");
  card.dataset.kind = "gemeindebau";
  gbOpen = i;
  map.doubleClickZoom.disable();
  cardPlace = { pos: a.pos.slice(), name: a.name, report: null };
  $("cardReport").hidden = true;
  for (const id of ["cardStatus", "cardHours", "cardAddr", "cardWeb", "cardPhone", "cardLines", "cardCuisine", "cardAccess", "cardSrc", "cardDeps", "cardAir"]) $(id).hidden = true;
  clearInterval(depTimer); clearInterval(airTimer);
  gbM.showCard(i);
  gbM.select(i);
  selMark(null);
  $("cardRoute").hidden = false;
  card.hidden = false;
  placeCard();
  renderSave();
  document.body.classList.add("card-open");
}
let depTimer = 0;
// The aircraft relay's address (see the aircraft further down). On your own computer local/serve.mjs names it on the
// page (data-air); online the relay runs outside Cloudflare, and its address goes here (and into the pages'
// connect-src, see docs/aircraft.md). Empty: no aircraft, no setting, nothing is asked
const AIR_ONLINE = "https://air.nenaj.at";
// (the online relay answers only maps.nenaj.at and world.nenaj.at: elsewhere, a copy run on another computer without its
// own relay, there are no aircraft rather than failed requests)
const AIR_BASE = document.documentElement.dataset.air || (/(^|\.)nenaj\.at$/.test(location.hostname) ? AIR_ONLINE : "");
// the train relay (relay/rail.mjs, docs/trains-europe.md "Real time"): online at rail.nenaj.at, inside the portable app under /rail
const RAIL_RT = document.documentElement.dataset.rail || (/(^|\.)nenaj\.at$/.test(location.hostname) ? "https://rail.nenaj.at" : "");
let air = null, airLoading = false, airTimer = 0;
const airOn = () => localStorage.getItem("tv-air") === "on";
const KIND_COLOUR = { tram: "#D7263D", bus: "#1E88E5", sbahn: "#0072BC", other: "#6B7A90" };
function lineColour(name) {
  if (/^U\d$/.test(name) && ALL_LINE_COLOURS[name]) return ALL_LINE_COLOURS[name];   // the Wiener Linien's own U-Bahn colours
  if (LINE_COLOUR[name]) return LINE_COLOUR[name];       // this city's lines (Graz, Linz ... have their own tram 1)
  if (ALL_LINE_COLOURS[name]) return ALL_LINE_COLOURS[name];
  if (/^U\d/.test(name)) return "#1D4E9E";
  if (/^S\d/.test(name) || /^(REX|R|CJX|RJ)/.test(name)) return KIND_COLOUR.sbahn;
  if (/^\d+[AB]$|^N\d/.test(name)) return KIND_COLOUR.bus;
  if (/^(\d+|D|O|WLB)$/.test(name)) return KIND_COLOUR.tram;
  return KIND_COLOUR.other;
}
function badge(name, colour) {
  const b = document.createElement("span");
  b.className = "line"; b.textContent = name; b.style.background = colour || lineColour(name);
  return b;
}
const kindOf = (k) => (/S-Bahn/.test(k) ? "S-Bahn" : /U-Bahn/.test(k) ? "U-Bahn" : /Straßenbahn|Badner/.test(k) ? "Straßenbahn" : /bus/i.test(k) ? "Bus" : /zug|REX|Railjet|Bahn/i.test(k) ? "Zug" : k || "Andere");
async function showDepartures(diva, place, tapped) {
  const box = $("cardDeps");
  // the kind you tapped comes first: trains at an S-Bahn symbol, the U-Bahn at a U symbol
  const first = tapped === "fernbahnhof" ? ["Zug", "S-Bahn"] : tapped === "bahnhof" ? ["S-Bahn", "Zug"] : tapped === "ubahn" ? ["U-Bahn"] : tapped === "tram" ? ["Straßenbahn"] : tapped === "bus" ? ["Bus"] : [];
  const rank = (k) => (first.includes(k) ? -10 + first.indexOf(k) : ({ "S-Bahn": 0, "Zug": 1, "U-Bahn": 2, "Straßenbahn": 3, "Bus": 4 }[k] ?? 5));
  // (a refresh is the map asking by itself: quiet, and not while the day's limit is reached)
  const load = async (again = false) => {
    try {
      const r = await api(`/api/departures?diva=${diva}`, 45000, again);
      if (!r.ok) throw new Error(r.status);
      const data = await r.json();
      if (cardPlace !== place) return;
      const groups = new Map();
      for (const l of data.lines || []) { const k = kindOf(l.kind); (groups.get(k) || groups.set(k, []).get(k)).push(l); }
      const order = [...groups.keys()].sort((a, b) => rank(a) - rank(b));
      // every line at this station as a badge, grouped the same way
      const badges = [];
      for (const k of order) for (const name of [...new Set(groups.get(k).map((l) => l.line))].sort((a, b) => a.localeCompare(b, "de", { numeric: true }))) badges.push(badge(name));
      if (badges.length) { $("cardLines").replaceChildren(...badges); $("cardLines").hidden = false; }
      const kids = [];
      for (const k of order) {
        kids.push(Object.assign(document.createElement("div"), { className: "deps-head", textContent: tr(k) }));
        for (const x of groups.get(k).sort((a, b) => a.mins[0] - b.mins[0]).slice(0, 8)) {
          const row = document.createElement("div"); row.className = "dep";
          const to = document.createElement("span"); to.className = "dep-to"; to.textContent = x.towards;
          // real-time minutes in green, and how late the next one runs
          const t = document.createElement("span"); t.className = "dep-min" + (x.live ? " is-live" : ""); t.textContent = x.mins.map((m) => (m <= 0 ? (LANG === "de" ? "jetzt" : navText("now")) : m)).join(", ") + (x.mins.some((m) => m > 0) ? " min" : "");
          // (how late the next one runs, said in words under its destination: a bare "+9" before the minutes read as
          // part of them)
          if (x.late >= 2) { to.append(Object.assign(document.createElement("small"), { className: "dep-late", textContent: tr("{n} min später", { n: x.late }) })); to.title = tr("Die nächste fährt {n} Minuten später als geplant.", { n: x.late }); }
          row.append(badge(x.line), to, t);
          // (the iOS app: this departure counted down in the Dynamic Island, see liveApp)
          if (liveApp() && x.mins.some((m) => m > 0)) row.append(livePinButton(diva, place.name, x));
          // in Wien a row leads to its next vehicle: the map goes there and its card opens
          if (vehicles?.nextAt && inWien(place.pos) && vehicles.hasLine?.(x.line)) {
            row.classList.add("is-link"); row.tabIndex = 0; row.setAttribute("role", "button");
            const go = () => goToVehicle(x.line, x.towards, place.pos);
            row.addEventListener("click", go);
            row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
          }
          kids.push(row);
        }
      }
      // (the departures' source under them: the Wiener Linien's real time, without guarantee)
      if (kids.length) kids.push(Object.assign(document.createElement("p"), { className: "dep-src", textContent: tr("{src}, ohne Gewähr.", { src: "Wiener Linien" }) }));
      box.replaceChildren(...(kids.length ? kids : [Object.assign(document.createElement("div"), { className: "dep-none", textContent: tr("Gerade keine Abfahrten.") })]));
      box.hidden = false;
      livePinPaint(); livePinSeen(diva, place.name, data.lines || []);
      noteDisruptions(box, data.lines || [], place);
    } catch {
      box.replaceChildren(Object.assign(document.createElement("div"), { className: "dep-none", textContent: dayLimited() ? dayLimitText() : tr("Abfahrten gerade nicht abrufbar, gleich nochmal probieren.") }));
      box.hidden = false;
    }
  };
  await load();
  if (cardPlace !== place) return; // another card opened meanwhile: no timer for this one
  clearInterval(depTimer);
  // refresh every minute while the tab is visible, for three minutes: each refresh is one Worker request
  const until = Date.now() + 3 * 60000;
  depTimer = setInterval(() => {
    if (Date.now() > until) { clearInterval(depTimer); return; }
    if (!document.hidden && !dayLimited()) load(true);
  }, 60000);
}

/* ---------- a capital's departures at a stop, from its own timetable (feeds.json "deps": Zagreb, Krefeld) ----------
   The world page's stops are the tiles' points (a tram stop, a station), without a card of their own: here the
   timetable's stops at the tapped one (the nearest within 80 m and those of its name within 200 m of it, its platforms)
   give the next hour's departures per line and destination, each shifted by how late its trip runs where the map has
   a real-time reading of it (then in green, as Wien's live ones). Worked out on the page, no request; again every 30 s
   for three minutes while the card is open. Only while the capital's vehicles run (its timetable loaded) */
function capitalDepartures(place, tapped) {
  const C = capTT, p = place.pos;
  if (!C || !vehicles || vehCity !== C.slug) return;
  const [[w, s], [e, n]] = C.F.bounds;
  if (!(p[0] > w && p[0] < e && p[1] > s && p[1] < n)) return;
  const T = C.T, kx = 111320 * Math.cos((p[1] * Math.PI) / 180), m = (a, b) => Math.hypot((a[1] - b[0]) * kx, (a[2] - b[1]) * 110540);
  // (per stop of the timetable the patterns calling there and where: [pattern, stop number, ...], made once)
  if (!C.at) { C.at = T.stops.map(() => []); T.patterns.forEach((q, pi) => q.s.forEach((st, k) => { if (k < q.s.length - 1) C.at[st].push(pi, k); })); }
  let near = -1, nd = 80;
  T.stops.forEach((st, i) => { const d = m(st, p); if (d < nd) { nd = d; near = i; } });
  if (near < 0) return;
  const here = T.stops.map((st, i) => i).filter((i) => i === near || (T.stops[i][0] === T.stops[near][0] && m(T.stops[i], T.stops[near].slice(1)) < 200));
  // (a Stadtbahn, Krefeld's U70 and U76, counts with the trams, in its own colour)
  const box = $("cardDeps"), colour = (kind) => C.F.colours?.[kind === 0 ? "tram" : kind === 1 ? "metro" : "bus"] || C.F.colours?.bus;
  // (the stop by the operator's own name, as on its signs: "Trg bana J. Jelačića", not the tiles' German one)
  $("cardName").textContent = T.stops[near][0];
  const render = () => {
    if (cardPlace !== place || !vehicles || vehCity !== C.slug) return false;
    const { day, sec } = cityClock(C.F.tz), rows = new Map();
    // (today's trips, and yesterday's still out after midnight)
    for (const st of here) for (let x = 0; x < C.at[st].length; x += 2) {
      const pi = C.at[st][x], k = C.at[st][x + 1], q = T.patterns[pi], [line, kind] = T.routes[q.r];
      const dest = T.stops[q.s[q.s.length - 1]][0];
      if (T.stops[q.s[k]][0] === dest) continue;
      for (const [d, now] of [[day, sec], [(day + 6) % 7, sec + 86400]]) q.t.forEach(([start, mask], j) => {
        if (!(mask & svcBit(d, C.F.tz))) return;
        const plan = start + q.o[k] - now;
        if (plan < -600 || plan > 3600) return;
        const late = vehicles.late?.((pi) * 1e6 + j * 8 + d), at = plan + (late ?? 0);
        if (at < -30 || at > 3600) return;
        const id = kind + "|" + line + "|" + dest, r = rows.get(id) || rows.set(id, { line, kind, dest, list: [] }).get(id);
        r.list.push({ at, late, live: late != null });
      });
    }
    const groups = [[0, "Straßenbahn"], [3, "Bus"]].map(([kind, head]) => [head, [...rows.values()].filter((r) => (kind === 0 ? r.kind <= 1 : r.kind > 1))]).filter(([, list]) => list.length);
    // the kind tapped first: a tram stop's trams, then the buses
    if (tapped === "bus") groups.reverse();
    const kids = [];
    for (const [head, list] of groups) {
      kids.push(Object.assign(document.createElement("div"), { className: "deps-head", textContent: tr(head) }));
      for (const r of list.map((r) => ({ ...r, list: r.list.sort((a, b) => a.at - b.at).slice(0, 3) })).sort((a, b) => a.list[0].at - b.list[0].at).slice(0, 8)) {
        const row = document.createElement("div"); row.className = "dep";
        const to = document.createElement("span"); to.className = "dep-to"; to.textContent = r.dest;
        const mins = r.list.map((x) => Math.max(0, Math.round(x.at / 60)));
        const t = document.createElement("span"); t.className = "dep-min" + (r.list[0].live ? " is-live" : "");
        t.textContent = mins.map((v) => (v <= 0 ? (LANG === "de" ? "jetzt" : navText("now")) : v)).join(", ") + (mins.some((v) => v > 0) ? " min" : "");
        const lateMin = r.list[0].live ? Math.round(r.list[0].late / 60) : 0;
        if (lateMin >= 2) { to.append(Object.assign(document.createElement("small"), { className: "dep-late", textContent: tr("{n} min später", { n: lateMin }) })); to.title = tr("Die nächste fährt {n} Minuten später als geplant.", { n: lateMin }); }
        row.append(badge(r.line, colour(r.kind)), to, t);
        // (a row leads to its next vehicle, as in Wien: the map goes there and its card opens)
        if (vehicles?.nextAt) {
          row.classList.add("is-link"); row.tabIndex = 0; row.setAttribute("role", "button");
          const go = () => goToVehicle(r.line, r.dest, place.pos);
          row.addEventListener("click", go);
          row.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } });
        }
        kids.push(row);
      }
    }
    const lines = [...new Map([...rows.values()].map((r) => [r.line, r.kind])).entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], "de", { numeric: true }));
    if (lines.length) { $("cardLines").replaceChildren(...lines.map(([l, kind]) => badge(l, colour(kind)))); $("cardLines").hidden = false; }
    // (the source under them: the operator's timetable and real time, without guarantee)
    if (kids.length) kids.push(Object.assign(document.createElement("p"), { className: "dep-src", textContent: tr("{src}, ohne Gewähr.", { src: C.F.source || C.F.name }) }));
    box.replaceChildren(...(kids.length ? kids : [Object.assign(document.createElement("div"), { className: "dep-none", textContent: tr("Gerade keine Abfahrten.") })]));
    box.hidden = false;
    return true;
  };
  if (!render()) return;
  clearInterval(depTimer);
  const until = Date.now() + 3 * 60000;
  depTimer = setInterval(() => { if (Date.now() > until || !render()) clearInterval(depTimer); }, 30000);
}

/* ---------- live from Vienna: disruptions and lifts out of order (Wiener Linien), free bikes (WienMobil Rad), roadworks
   (Stadt Wien). Each comes through the Worker, a minute old at most (roadworks half an hour), and only for places in Wien. */
const inWien = (p) => { const b = CITIES.wien?.bounds; return !!(b && p && p[0] > b[0][0] && p[0] < b[1][0] && p[1] > b[0][1] && p[1] < b[1][1]); };
const liveJson = (name, ttl) => api(`/api/${name}`, ttl, true).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const plainName = (n) => (n || "").toLowerCase().replace(/\b(s\+u|u|s|bahnhof|bhf|station)\b/g, "").replace(/[^a-zäöüß]/g, "");
function liveNote(kind, lines, text) {
  const el = document.createElement("div"); el.className = "live-note"; el.dataset.kind = kind;
  const head = document.createElement("span"); head.className = "live-head"; head.textContent = tr(kind === "lift" ? "Aufzug außer Betrieb" : kind === "works" ? "Baustelle" : "Störung");
  el.append(head, ...lines.slice(0, 4).map((l) => badge(l)), Object.assign(document.createElement("p"), { textContent: text }));
  return el;
}
// at a station: what is wrong today on its lines, and its lifts that are out of order
async function noteDisruptions(box, lines, place) {
  if (!inWien(place.pos)) return;
  const d = await liveJson("stoerungen", 60000);
  if (!d || cardPlace !== place) return;
  const here = new Set(lines.map((l) => l.line)), name = plainName(place.name);
  const notes = [
    ...d.lifts.filter((l) => name && plainName(l.station) === name).map((l) => liveNote("lift", l.lines, l.where)),
    ...d.lines.filter((x) => x.lines.some((l) => here.has(l))).map((x) => liveNote("line", x.lines, x.text || x.title)),
  ];
  box.querySelectorAll(".live-note, .live-notes").forEach((n) => n.remove());
  if (!notes.length) return;
  // folded away by default: one line with the count, a tap shows them
  const fold = document.createElement("details"); fold.className = "live-notes";
  const head = document.createElement("summary");
  head.textContent = `${tr(d.lifts.some((l) => name && plainName(l.station) === name) && notes.length === 1 ? "Aufzug außer Betrieb" : "Störung")} (${notes.length})`;
  // (their source: the departures' line under them, "Wiener Linien, ohne Gewähr.", stands for both)
  fold.append(head, ...notes);
  box.prepend(fold);
}
// on an Öffi trip: a note under every ride whose line has a disruption
async function noteTripDisruptions(t, legs) {
  const d = await liveJson("stoerungen", 60000);
  if (!d || $("tripLegs") !== legs || legs.hidden) return;
  const rides = t.legs.filter((l) => l.from.name !== l.to.name || (l.walk && l.path.length > 3));
  [...legs.children].forEach((el, i) => {
    const l = rides[i];
    if (!l || l.walk) return;
    for (const x of d.lines.filter((x) => x.lines.includes(l.line))) el.after(liveNote("line", x.lines, x.text || x.title));
    // barrier-free: a lift out of order where this ride starts or ends
    if (access) for (const name of [l.from.name, l.to.name]) for (const x of d.lifts.filter((x) => plainName(x.station) && plainName(name).includes(plainName(x.station)))) el.after(liveNote("lift", x.lines, `${x.station}: ${x.where}`));
  });
}
// a bike share station: how many bikes and free docks it has right now
async function showBikes(place) {
  if (!inWien(place.pos)) return;
  const list = await liveJson("raeder", 60000);
  if (!list || cardPlace !== place) return;
  let best = null, bd = 80;
  for (const s of list) { const d = dist(place.pos[0], place.pos[1], s[0], s[1]); if (d < bd) { bd = d; best = s; } }
  if (!best || best[3] == null) return;
  // three tiles, a large number each with its label under it: free bikes, how many of them e-bikes, free docks
  const st = $("cardStatus");
  st.hidden = false; st.dataset.open = String(best[3] > 0);
  const label = (key) => tr(key, { n: "\u0000" }).split("\u0000").map((x) => x.replace(/^[\s:：·]+|[\s:：·]+$/g, "")).filter(Boolean).join(" ");
  const tile = (n, key) => { const t = document.createElement("span"); t.className = "bike-stat" + (n > 0 ? " has" : "");
    t.append(Object.assign(document.createElement("b"), { textContent: n }), Object.assign(document.createElement("span"), { textContent: label(key) })); return t; };
  st.className = "card-status bike-stats";
  st.replaceChildren(tile(best[3], "Freie Räder: {n}"), ...(best[5] != null ? [tile(best[5], "davon E-Bikes: {n}")] : []), ...(best[4] != null ? [tile(best[4], "Freie Plätze: {n}")] : []));
}
// a car route through Wien: the roadworks along it, as cones on the map and a count in the planner
let worksMarks = [], worksSeq = 0;
async function showRoadworks(line) {
  const seq = ++worksSeq;
  for (const m of worksMarks) m.remove();
  worksMarks = [];
  $("tripWorks")?.remove();
  if (!line || !line.some(inWien)) return;
  const list = await liveJson("baustellen", 1800000);
  if (!list || seq !== worksSeq) return;
  // the route every 25 m, then every roadwork with a point within 25 m of it
  const pts = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], n = Math.max(1, Math.ceil(dist(a[0], a[1], b[0], b[1]) / 25));
    for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  const near = (c) => pts.some((p) => Math.abs(p[1] - c[1]) < 0.0004 && dist(p[0], p[1], c[0], c[1]) < 25);
  const hits = list.filter((w) => w.at.some(near));
  for (const w of hits) {
    const el = document.createElement("button");
    el.type = "button"; el.className = "works-mark"; el.title = w.where;
    el.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5 17.5 17h-15z" fill="#F2A31B" stroke="#0A121E" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 7.5v4.5" stroke="#0A121E" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="14.6" r="1.1" fill="#0A121E"/></svg>';
    el.addEventListener("click", (e) => { e.stopPropagation(); flash([w.what, w.where, w.text].filter(Boolean).join(": ")); });
    worksMarks.push(new maplibregl.Marker({ element: el, subpixelPositioning: true }).setLngLat(w.at[Math.floor(w.at.length / 2)]).addTo(map));
  }
  if (hits.length) {
    const p = Object.assign(document.createElement("span"), { id: "tripWorks", className: "trip-works", textContent: tr("Baustellen auf dem Weg: {n}", { n: hits.length }) });
    $("tripDist").after(p);
  }
}

/* ---------- a new version while the map is open (a home-screen app may stay open for days): it is never reloaded
   in front of you. Once a new version has taken over, the page reloads the next time it comes back to the front after
   being away for a few minutes (the view lives in the address), and not during a navigation or a planned route ---------- */
if ("serviceWorker" in navigator) {
  let had = !!navigator.serviceWorker.controller, fresh = false, awaySince = 0;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (had && !fresh) {
      fresh = true;
      // a small note at the top: the new version is there, one tap takes it (the view stays, it lives in the address)
      const b = document.createElement("button");
      b.type = "button"; b.className = "update-pill";
      b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.2 10a6.2 6.2 0 1 1-2.1-4.65" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11.4 5.6h3.4V2.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
      b.append(Object.assign(document.createElement("span"), { textContent: tr("Neue Version da") }), Object.assign(document.createElement("b"), { textContent: tr("Neu laden") }));
      b.addEventListener("click", () => location.reload());
      $("app").append(b);
    }
    had = true;
  });
  // the open page asks for a new version at most every ten minutes: while it is in front, or when it comes back
  let asked = Date.now();
  const ask = async () => { asked = Date.now(); try { await (await navigator.serviceWorker.getRegistration())?.update(); } catch {} };
  setInterval(() => { if (!document.hidden) ask(); }, 10 * 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { awaySince = Date.now(); return; }
    if (fresh && Date.now() - awaySince >= 5 * 60000 && !nav.on && $("trip").hidden && $("card").hidden) { location.reload(); return; }
    if (Date.now() - asked > 10 * 60000) ask();
  });
}

/* ---------- what's new after an update (site/neu.mjs, docs/whats-new.md, Bogen "tiny vienna", page "Neu in dieser
   Version"): a few seconds after the map has started, a small pill once when a big highlight of CHANGELOG.md is new for
   this device (never on a first visit, never while navigating, riding or flying along); "Was ist neu" in the settings
   lists the recent days. The state on the function itself (a declaration: safe at any moment of the start) ---------- */
function neu() {
  return (neu.p ??= import(`./neu.mjs?v=${V}`).then((m) => {
    m.setup({ makeSheet, tr, lang: LANG, locale: LOCALE, css: `/neu.css?v=${V}`, app: $("app"), been: BEEN_HERE,
      // (with the code's stamp: a new highlight leaves the map data's version as it is, scripts/stamp.py)
      data: `/data/whats-new.json?v=${V}`, changelog: "https://github.com/devskale/tiny-maps-ww/blob/wiener-wohnen/CHANGELOG.md",
      moving: () => nav.on || !!riding || !!flying,
      busy: () => nav.on || !!riding || !!flying || sheets.open.some((s) => s.kind === "top" && !s.el.hidden),
      focusMap: () => map.getCanvas().focus({ preventScroll: true }) });
    return m;
  }).catch((e) => { neu.p = null; console.warn("neu", e); return null; }));
}
function neuOn() { try { return JSON.parse(localStorage.getItem("tv-neu") || "{}")?.off !== 1; } catch { return true; } }
map.once("idle", () => setTimeout(() => neu().then((m) => m?.check()), 3000));

/* ---------- traffic lights: every one in Austria from OpenStreetMap, a small signal from street level on. Drawn by
   the map itself as a symbol layer (no page elements), so they sit still on the street; loaded the first time you
   come that close, about 200 KB. Their real phases are not published, so they show no colour of their own ---------- */
let signalsLoading = false;
function maybeSignals() {
  // (not while flying along: they would stand up in the cockpit's view; added once back on the map, see flyBlips)
  if (signalsLoading || flying || map.getZoom() < 15.3) return;
  const c = map.getCenter();
  if (c.lng < AT_BOX[0][0] || c.lng > AT_BOX[1][0] || c.lat < AT_BOX[0][1] || c.lat > AT_BOX[1][1]) return;
  signalsLoading = true;
  fetch(`/data/at/signals.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).then((pts) => {
    if (!pts || map.getLayer("ampeln")) return;
    // the picture, drawn once at four times its size (so it stays sharp close up, where it grows to its real size):
    // a grey pole, the signal head in a black backboard with a white rim, three lamps under their visors
    const S4 = 4, W = 15 * S4, H = 36 * S4, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.scale(S4, S4);
    const pole = g.createLinearGradient(6.2, 0, 8.8, 0); pole.addColorStop(0, "#8A929C"); pole.addColorStop(0.55, "#5C646E"); pole.addColorStop(1, "#3C434C");
    g.fillStyle = pole; g.fillRect(6.3, 20, 2.4, 15.2);
    g.fillStyle = "#30363E"; g.fillRect(5.7, 34.6, 3.6, 1.4);                                    // its foot
    g.fillStyle = "#F2F2EE"; g.beginPath(); g.roundRect(0.6, 0.6, 13.8, 21.4, 2.2); g.fill();     // the backboard's rim
    g.fillStyle = "#14171B"; g.beginPath(); g.roundRect(1.5, 1.5, 12, 19.6, 1.6); g.fill();       // the backboard
    g.fillStyle = "#23282E"; g.beginPath(); g.roundRect(3.6, 2.2, 7.8, 18.2, 1.4); g.fill();      // the head
    for (const [y, col, glow] of [[5.4, "#FF4A3D", "rgba(255,74,61,.35)"], [11.3, "#FFB52E", "rgba(255,181,46,.3)"], [17.2, "#2EE08A", "rgba(46,224,138,.35)"]]) {
      g.fillStyle = glow; g.beginPath(); g.arc(7.5, y, 3.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = col; g.beginPath(); g.arc(7.5, y, 2.25, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.arc(6.9, y - 0.7, 0.7, 0, Math.PI * 2); g.fill();   // a glint
      g.fillStyle = "#0B0D10"; g.beginPath(); g.ellipse(7.5, y - 2.35, 3.0, 0.9, 0, Math.PI, 0); g.fill();         // the visor
    }
    // its size: about 4 m from the foot to the top of the board, from close up at that real size; further out never
    // smaller than a few pixels, so it is still seen
    // (at most 1.6 times its size, about 58 px: very close in a real 4 m would fill the screen)
    const lightSize = (z) => {
      const mpp = (40075016.7 * Math.cos(map.getCenter().lat * Math.PI / 180)) / (512 * 2 ** z);
      return Math.min(1.6, Math.max(z < 17 ? 0.72 + ((z - 15.3) / 1.7) * 0.3 : 1.02, 4.0 / mpp / 36));
    };
    // below the blips, so places stay in front
    const before = map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id;
    // drawn with the houses' depth, so a building in front hides it (site/signals.mjs); the plain symbol if that fails
    return import(`./signals.mjs?v=${V}`).then((mod) => mod.startSignals(map, maplibregl, pts, c, { beforeId: before, ratio: S4, size: lightSize })).catch(() => {
      if (map.getLayer("ampeln")) return;
      map.addImage("ampel", g.getImageData(0, 0, W, H), { pixelRatio: S4 });
      map.addSource("ampeln", { type: "geojson", data: { type: "FeatureCollection", features: pts.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p }, properties: {} })) } });
      map.addLayer({ id: "ampeln", type: "symbol", source: "ampeln", minzoom: 15.3,
        layout: { "icon-image": "ampel", "icon-anchor": "bottom", "icon-size": ["interpolate", ["linear"], ["zoom"], 15.3, 0.8, 17, 1.15, 19, 1.5],
                  "icon-allow-overlap": false, "icon-padding": 1, "icon-pitch-alignment": "viewport", "icon-rotation-alignment": "viewport" },
        paint: { "icon-opacity": ["interpolate", ["linear"], ["zoom"], 15.3, 0, 15.8, 1] } }, before);
    });
  }).catch(() => { signalsLoading = false; });
}
map.on("moveend", maybeSignals);
map.once("idle", maybeSignals);

/* ---------- fixed speed cameras (OpenStreetMap highway=speed_camera, scripts/fetch_speedcams.py, about 1,500 in
   Austria, 32 KB): a small box on a pole on the map from zoom 12.5, and, only if switched on in the settings, a warning
   while navigating by car. Places that stand still only, no mobile checks: the app compares your position with this
   list and detects nothing ---------- */
let blitzer = null;
// the announcements: off unless switched on in the settings AND confirmed in the question about the law (camAsk). The
// answer has a key of its own that only the question's button writes: an old "on" (from before the question, or carried
// over from world.nenaj.at) announces nothing
const CAM_OK = "tv-blitzer-ok";
const camOk = () => { try { return localStorage.getItem(CAM_OK) === "1"; } catch { return false; } };
const blitzerWarn = () => { try { return localStorage.getItem("tv-blitzer") === "on" && camOk(); } catch { return false; } };
let blitzerStand = "", blitzerSections = [];
const loadBlitzer = () => (blitzer ??= fetch(`/data/at/blitzer.json?v=${DV}`).then((r) => (r.ok ? r.json() : {})).then((d) => { blitzerStand = d.stand || ""; blitzerSections = d.sections || []; return d.pts || []; }).catch(() => []));
let blitzerShown = false;
// (the speed cameras on the map can be switched off in the settings, "Radarstandorte"; the warning is apart)
const radarShown = () => localStorage.getItem("tv-radar") === "on";
function maybeBlitzer() {
  if (blitzerShown || flying || !radarShown() || map.getZoom() < 12.5) return;
  const c = map.getCenter();
  if (c.lng < AT_BOX[0][0] || c.lng > AT_BOX[1][0] || c.lat < AT_BOX[0][1] || c.lat > AT_BOX[1][1]) return;
  blitzerShown = true;
  Promise.all([loadBlitzer(), import(`./signals.mjs?v=${V}`)]).then(([pts, mod]) => {
    if (!pts.length || map.getLayer("blitzer")) return;
    // the picture: a grey box with its round lens and a yellow flash, on a pole, drawn once at twice its size
    const W = 30, H = 60, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#0A121E"; g.fillRect(W / 2 - 2, 34, 4, 24);
    g.beginPath(); g.roundRect(2, 4, W - 4, 32, 5); g.fillStyle = "#3A4656"; g.fill();
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.5; g.stroke();
    g.beginPath(); g.arc(W / 2, 20, 8, 0, Math.PI * 2); g.fillStyle = "#0A121E"; g.fill();
    g.beginPath(); g.arc(W / 2, 20, 4.5, 0, Math.PI * 2); g.fillStyle = "#8FB8E8"; g.fill();
    g.beginPath(); g.moveTo(W - 9, 7); g.lineTo(W - 4, 7); g.lineTo(W - 7, 13); g.lineTo(W - 4, 13); g.lineTo(W - 11, 22); g.lineTo(W - 9, 15); g.lineTo(W - 12, 15); g.closePath();
    g.fillStyle = "#FFC233"; g.fill();
    const before = map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id;
    const all = [...pts, ...blitzerSections.flatMap(([fx, fy, tx, ty]) => [[fx, fy], [tx, ty]])];
    // its size: as before further out; close up it grows like the traffic lights to its real height (a box on a pole,
    // about 3.5 m), at most about 58 px, so both stand at the same scale side by side
    const camSize = (z) => {
      const mpp = (40075016.7 * Math.cos(map.getCenter().lat * Math.PI / 180)) / (512 * 2 ** z);
      return Math.min(1.9, Math.max(Math.min(1.25, 0.75 + (z - 12.5) * 0.12), 3.5 / mpp / 30));
    };
    mod.startSignals(map, maplibregl, all, cv, { beforeId: before, from: 12.5, id: "blitzer", size: camSize });
    blitzerLayer();
  }).catch(() => { blitzerShown = false; });
}
map.on("moveend", maybeBlitzer);
map.once("idle", maybeBlitzer);

/* ---------- Austria's live data (site/live-at.mjs, docs/live-at.md): GeoSphere's weather warnings (the areas, a pill
   while the view's middle lies in one, a line in the route planner) and eHYD's river gauges (dots, a sheet). Both from
   our API, never from the services themselves. Loaded the first time the view reaches Austria with a switch on; the
   state on the function itself (a declaration: safe at any moment of the start) ---------- */
function warnOn() { try { return localStorage.getItem("tv-warn") === "on"; } catch { return false; } }
function gaugeOn() { try { return localStorage.getItem("tv-pegel") === "on"; } catch { return false; } }
function liveAt() {
  return (liveAt.p ??= import(`./live-at.mjs?v=${V}`).then((m) => {
    m.setup({ map, tr, locale: LOCALE, makeSheet, css: `/live-at.css?v=${V}`, app: $("app"), nowMs, warnOn, gaugeOn,
      navOn: () => nav.on, still: () => reduceMotion,
      // (the answers through the API and its memo: asked again only when older than the server keeps them)
      json: async (path, ttl) => { try { const r = await api(path, ttl, true); return r.ok ? await r.json() : null; } catch { return null; } },
      cardOff: () => { if (!$("card").hidden) closeCard(); },
      credit: (kind, on) => { const a = $(kind === "warn" ? "warnCredit" : "pegelCredit"); if (a) a.hidden = !on; } });
    liveAt.m = m;
    return m;
  }).catch((e) => { liveAt.p = null; console.warn("live-at", e); return null; }));
}
function maybeLiveAt() {
  if (flying || (!warnOn() && !gaugeOn() && !liveAt.m)) return;
  const b = map.getBounds();
  if (map.getZoom() < 5 || b.getEast() < AT_BOX[0][0] || b.getWest() > AT_BOX[1][0] || b.getNorth() < AT_BOX[0][1] || b.getSouth() > AT_BOX[1][1]) {
    if (liveAt.m) liveAt.m.update();
    return;
  }
  liveAt().then((m) => m?.update());
}
map.on("moveend", maybeLiveAt);
map.once("idle", maybeLiveAt);
// (the public holidays, for the opening hours' PH rules on Austria's pages: once a day at most, kept a week)
map.once("idle", () => { if (!WORLD) holidaySet("AT"); });
// (back on the page after a while: the warnings and levels may have changed)
document.addEventListener("visibilitychange", () => { if (!document.hidden && liveAt.m) maybeLiveAt(); });
// a route on screen: the warning it meets before it arrives, as a line under its length and time (after the flight in)
function liveAtRoute(r) {
  if (!r || !warnOn()) { liveAt.m?.routeNote(null); return; }
  const out = r.line.every(([x, y]) => x < AT_BOX[0][0] || x > AT_BOX[1][0] || y < AT_BOX[0][1] || y > AT_BOX[1][1]);
  if (out) { liveAt.m?.routeNote(null); return; }
  const line = r.line, seconds = r.seconds || 0;
  liveAt().then(async (m) => {
    if (!m || routeLine !== line) return;
    await m.update();
    if (routeLine === line) m.routeNote({ line, seconds }, $("tripDist"));
  });
}
// the cameras along the planned route: those within 25 m of its line, by their distance from the start; a section
// control where both its ends lie on the route, start before end
async function routeCams() {
  const pts = await loadBlitzer(), line = nav.route?.line;
  if (!line?.length) return [];
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
  for (const [x, y] of line) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const near = (x, y) => !(x < x0 - 0.001 || x > x1 + 0.001 || y < y0 - 0.001 || y > y1 + 0.001);
  const out = [];
  for (const [x, y, limit, kind] of pts) {
    if (!near(x, y)) continue;
    const n = nearestOnRoute([x, y]);
    if (n.d < 25) out.push({ at: n.at, limit, red: kind === 1, said: false });
  }
  for (const [fx, fy, tx, ty, limit] of blitzerSections) {
    if (!near(fx, fy) || !near(tx, ty)) continue;
    const a = nearestOnRoute([fx, fy]), b = nearestOnRoute([tx, ty]);
    if (a.d < 30 && b.d < 30 && b.at > a.at + 200) out.push({ at: a.at, end: b.at, limit, section: true, said: false, ended: false });
  }
  return out.sort((a, b) => a.at - b.at);
}
// once per camera, 400 m ahead by car (with the cue), and on the screen; a section control at its start and its end
// Where the announcements may speak: inside Austria by its full outline and at least 1 km from its border (the
// outline's corners lie a few hundred metres apart; a position near the border may be in Germany or Switzerland, where
// such warnings are forbidden while driving: § 23 Abs. 1c StVO, Art. 98a SVG). No outline or no position: nowhere.
// Asked once a second at most while navigating
const CAM_MARGIN = 1000;
function deepInAustria(p) {
  if (!AT_RING || !p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return false;
  const [x, y] = p;
  if (x < 9.4 || x > 17.2 || y < 46.3 || y > 49.1 || !inRing(p, AT_RING)) return false;
  const kx = 111320 * Math.cos(y * Math.PI / 180), ky = 110540, dx = CAM_MARGIN / kx, dy = CAM_MARGIN / ky;
  for (let i = 1; i < AT_RING.length; i++) {
    const [ax, ay] = AT_RING[i - 1], [bx, by] = AT_RING[i];
    if (Math.min(ax, bx) > x + dx || Math.max(ax, bx) < x - dx || Math.min(ay, by) > y + dy || Math.max(ay, by) < y - dy) continue;
    const ux = (bx - ax) * kx, uy = (by - ay) * ky, px = (x - ax) * kx, py = (y - ay) * ky, L = ux * ux + uy * uy;
    const t = L ? Math.max(0, Math.min(1, (px * ux + py * uy) / L)) : 0;
    if (Math.hypot(px - t * ux, py - t * uy) < CAM_MARGIN) return false;
  }
  return true;
}
const camHere = { at: 0, ok: false };
function camAllowedHere() {
  const now = Date.now();
  if (now - camHere.at > 1000) { camHere.at = now; camHere.ok = deepInAustria(player.pos); }
  return camHere.ok;
}
// the cameras on the map: as set in the settings ("Radarstandorte"), and while navigating by car only where the
// announcements could speak (in Austria, away from the border): never on the screen of a car in Germany or Switzerland
function blitzerLayer() {
  if (!map.getLayer("blitzer")) return;
  const show = radarShown() && !(nav.on && nav.profile === "car" && !camAllowedHere());
  // (one custom layer, site/signals.mjs: getStyle() does not list custom layers, so it is named here)
  const vis = show ? "visible" : "none";
  if ((map.getLayoutProperty("blitzer", "visibility") || "visible") !== vis) map.setLayoutProperty("blitzer", "visibility", vis);
}
function warnCams(done) {
  // only by car, only if switched on and confirmed, and only while you are in Austria, away from the border
  nav.section = null;
  blitzerLayer();
  if (nav.profile !== "car" || !blitzerWarn() || !camAllowedHere()) return;
  if (nav.camsFor !== nav.route) { nav.camsFor = nav.route; nav.cams = []; routeCams().then((c) => { if (nav.camsFor === nav.route) nav.cams = c; }); return; }
  const en = LANG !== "de";
  for (const c of nav.cams || []) {
    if (c.section && done >= c.at && done < c.end) nav.section = c;
    if (c.section && !c.ended && c.said && done >= c.end) {
      c.ended = true;
      speak(en ? vt("End of the average speed check.") : "Ende der Abschnittskontrolle.", true, true);
      flash(tr("Ende der Abschnittskontrolle"));
    }
    const ahead = c.at - done;
    if (c.said || ahead < 0 || ahead > 400) continue;
    // two boxes close together (one each way, or a section start) are one warning
    for (const o of nav.cams) if (!o.section && !c.section && o.at >= c.at && o.at - c.at < 150) o.said = true;
    c.said = true;
    const m = Math.max(50, Math.round(ahead / 50) * 50), lim = c.limit ? (en ? vt(", limit {n}", { n: c.limit }) : `, erlaubt sind ${c.limit}`) : "";
    const what = en ? vt(c.section ? "Average speed check" : c.red ? "Red light camera" : "Speed camera") : c.section ? "Abschnittskontrolle" : c.red ? "Rotlichtkamera" : "Radarbox";
    const km = c.section ? Math.round((c.end - c.at) / 100) / 10 : 0;
    speak(en ? vt("{what} in {d}{limit}{over}.", { what, d: sayDist(m), limit: lim, over: c.section ? vt(", over {d}", { d: LANG === "en" ? `${km} kilometres` : voiceCount("{n} kilometres", km) }) : "" })
      : `${what} in ${sayDist(m)}${lim}${c.section ? `, auf ${km.toLocaleString("de-AT")} Kilometern` : ""}.`, true, true);
    flash(tr(c.section ? "Abschnittskontrolle in {d}" : c.red ? "Rotlichtkamera in {d}" : "Radarbox in {d}", { d: fmtDist(m) }) + (c.limit ? ` (${c.limit} km/h)` : ""));
  }
}
// the speed you go and the limit where you are, at the bottom left while navigating: by car both (the limit from the
// route's streets, or a section control's), by bike only the speed. The speed from the GPS where it gives one,
// otherwise from the last two fixes; smoothed, so the number does not flicker
const speedo = { kmh: 0, at: 0, prev: null };
function trackSpeed(pos) {
  const now = pos.timestamp || Date.now(), p = [pos.coords.longitude, pos.coords.latitude];
  let v = Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0 ? pos.coords.speed * 3.6 : null;
  if (v === null && speedo.prev && now > speedo.at) v = dist(speedo.prev[0], speedo.prev[1], p[0], p[1]) / ((now - speedo.at) / 1000) * 3.6;
  speedo.prev = p; speedo.at = now;
  if (v !== null && v < 250) speedo.kmh = speedo.kmh * 0.4 + v * 0.6;
}
function limitAt(done) {
  const L = nav.route?.limits;
  if (!L?.length) return 0;
  let lo = 0, hi = L.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (L[mid][0] <= done) lo = mid; else hi = mid - 1; }
  return L[lo][1];
}
function showSpeed(done) {
  const box = $("navSpeed"), show = nav.on && (nav.profile === "car" || nav.profile === "bike");
  box.hidden = !show;
  if (!show) return;
  const kmh = Math.round(speedo.kmh < 2 ? 0 : speedo.kmh);
  const limit = nav.profile === "car" ? (nav.section?.limit || limitAt(done)) : 0;
  $("navKmh").textContent = String(kmh);
  $("navLimit").hidden = !limit;
  $("navLimit").textContent = limit ? String(limit) : "";
  $("navLimit").classList.toggle("section", !!nav.section);
  box.classList.toggle("over", !!limit && kmh > limit + 3);
}

/* ---------- the Öffis moving over the map, where the timetable has them now (site/vehicles.mjs): loaded once you are
   close enough to a city that has a timetable file, switched off in the settings ---------- */
let vehicles = null, vehLoading = false, vehCity = null;
const vehOn = () => localStorage.getItem("tv-veh") !== "off";
// the city with moving Öffis under the map's middle: Wien, or one of the capitals of feeds.json (on the world page)
const transitAt = (p) => (inWien(p) ? "wien" : Object.keys(FEEDS).find((k) => {
  const b = FEEDS[k].bounds;
  return FEEDS[k].page === "world" && WORLD && b && p[0] > b[0][0] && p[0] < b[1][0] && p[1] > b[0][1] && p[1] < b[1][1];
}) || null);
// (on every map: Austria, a city page or the world, as soon as you are close above Wien or a capital)
async function maybeVehicles() {
  // (no city's Öffis swapped in while flying along: the camera's middle crosses cities at cruise, and each swap is a
  // city's timetable loaded and decoded mid-flight; the city under the aircraft's end comes after it)
  if (vehLoading || !vehOn() || flying || map.getZoom() < 12.5) return;
  const at = transitAt(map.getCenter().toArray());
  if (!at || at === vehCity) return;
  // another city's Öffis: the ones before leave the map (their card, a ride along with them end)
  if (vehicles) { if (riding && !trains?.owns(riding.key)) stopRide(); if ($("card").dataset.kind === "fahrzeug" && !trains?.owns(shownVehicle?.key)) closeCard(); vehicles.remove(); vehicles = null; }
  vehCity = at;
  if (at !== "wien") return capitalVehicles(at);
  vehLoading = true;
  // (this year's public holidays asked for alongside the timetable: on one the trips are a Sunday's, see svcBit)
  holidaySet("AT");
  const [T, mod] = await Promise.all([wienTransit(),
    import(`./vehicles.mjs?v=${V}`).catch(() => null), nowMs.ready]);
  vehLoading = false;
  // (switched off in the settings while it loaded: nothing starts, and switching on again loads it anew)
  if (!T || !mod || vehicles || vehCity !== "wien" || !vehOn()) { if (!vehicles && vehCity === "wien") vehCity = null; return; }
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : "#6B7A90");
  [T.tunnels, T.viaducts] = await Promise.all([fetch(`/data/wien/tunnels.json?v=${DV}`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    !VIADUCTS ? null : fetch(`/data/wien/viaducts.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
  if (vehicles || vehCity !== "wien" || !vehOn()) { if (!vehicles && vehCity === "wien") vehCity = null; return; }
  vehicles = mod.startVehicles(map, maplibregl, T, {
    colour: (line, own) => hex(lineColour(line) || own),
    now: viennaClock, nowMs, dayBit: (d) => svcBit(d),
    // below the blips: the first of the map's own symbol layers for places
    beforeId: map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id,
    // none while navigating: the road ahead matters then, and the phone's battery
    paused: () => nav.on,
    // real times at the stops in view (platform numbers per timetable stop from rbl.json)
    liveFor: async (stops) => {
      const table = await (rblList ??= fetch(`/data/wien/rbl.json?v=${DV}`).then((r) => (r.ok ? r.json() : [])).catch(() => []));
      const ids = [], back = new Map();
      for (const st of stops) for (const r of table[st] || []) {
        if (!back.has(r)) { if (ids.length >= 120) continue; ids.push(r); back.set(r, []); }
        back.get(r).push(st);
      }
      if (!ids.length) return [];
      // (live2: the address of this version; the old one is answered without the Worker, so tabs still open on an
      // older version do not count against the day's limit)
      const r = await api(`/api/live2?rbl=${ids.join(",")}`, 20000, true).catch(() => null);
      if (!r?.ok) return null;   // no answer (no network, the service busy): not the same as no vehicles
      // the pace the Worker asks for (worker.js paced(): the day's requests are shared by every visitor)
      // (none in the apps when the relay answered: /__up/ hands on no headers, and the vehicles keep their own pace)
      vehicles?.pace?.(Number(r.headers.get("X-Live-Every") ?? NaN), Number(r.headers.get("X-Live-Fresh") ?? NaN));
      const list = await r.json().catch(() => null);
      if (!list) return null;
      return list.flatMap(([rbl, line, planned, real, dir, towards, isReal]) => (back.get(rbl) || []).map((st) => [st, line, planned, real, dir, towards, isReal]));
    },
    // the day's limit of the server reached: no readings, the timetable's vehicles until it is lifted
    byTimetable: dayLimited,
    onTap: showVehicle,
    fps: localStorage.getItem("tv-fps") || "30",
    lifted: () => viaOn(),
  });
  ubahnFromTracks(T);
}
// a capital's Öffis (feeds.json): its timetable (transit2.json), which trip is which in its operator's words
// (rt-index.json) and the real time the browser fetches from the operator itself (site/rt.mjs), no request of ours
async function capitalVehicles(slug) {
  const F = FEEDS[slug];
  vehLoading = true;
  if (HOLIDAY_LAND[F.tz]) holidaySet(HOLIDAY_LAND[F.tz]);
  const get = (name) => fetch(`/data/${slug}/${name}.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // (and where its metro and trams run underground, where the city has that: F.tunnels, scripts/fetch_tunnels.py)
  const [T, idx, mod, rt, tunnels] = await Promise.all([get("transit2").then((raw) => raw && decodeLines(raw)), get("rt-index"),
    import(`./vehicles.mjs?v=${V}`).catch(() => null), import(`./rt.mjs?v=${V}`).catch(() => null), F.tunnels ? get("tunnels") : null, nowMs.ready]);
  vehLoading = false;
  if (!T || !idx || !mod || !rt || vehicles || vehCity !== slug || !vehOn()) { if (vehCity === slug && !vehicles) vehCity = null; return; }
  T.tunnels = tunnels;
  // (its timetable kept for a stop's departures, where the city has them: F.deps, see capitalDepartures)
  capTT = F.deps ? { slug, F, T, at: null } : null;
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : "#6B7A90");
  // (a city whose whole feed the train relay reads for every map together: read there, see site/rt.mjs)
  const feed = rt.feedFor(F.rt?.relay && RAIL_RT ? { ...F, rt: { ...F.rt, relayUrl: RAIL_RT + F.rt.relay } } : F, T, idx, `?v=${V}`);
  vehicles = mod.startVehicles(map, maplibregl, T, {
    // (the operator's own line colour when its timetable has one, else the colour of the kind in that city)
    colour: (line, own, kind) => hex(own || F.colours?.[kind] || F.colours?.bus),
    now: () => cityClock(F.tz), nowMs, dayBit: (d) => svcBit(d, F.tz),
    beforeId: map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id,
    paused: () => nav.on,
    feed,
    // (a city whose real time comes only through the relay, Zagreb and Krefeld, while the relay does not have it (or
    // Krefeld's day budget is spent): its timetable's
    // vehicles at once, not after the three minutes a failing source waits; asked again after ten)
    byTimetable: () => !!feed?.none && Date.now() - feed.none < 600000,
    lat: (F.bounds[0][1] + F.bounds[1][1]) / 2, anyLine: true,
    // (its fleet in its own colours and models: vehicles.mjs, LIVERY)
    city: slug,
    paceEvery: F.rt.every * 1000, paceFresh: F.rt.fresh * 1000, paceMin: Math.min(30000, F.rt.every * 1000),
    onTap: showVehicle,
    fps: localStorage.getItem("tv-fps") || "30",
    lifted: () => viaOn(),
  });
}
map.on("moveend", maybeVehicles);
map.once("idle", maybeVehicles);
/* ---------- Austria's trains by timetable (site/rail.mjs, the ÖBB timetable): a second set of moving vehicles beside
   the city's, anywhere over Austria from zoom 10 (12 on the world page; the long-distance trains from 6.5, there
   4.5), switched off in the settings ("Züge auf der Karte"). Only between the timetable's first and last day: after
   its last, none (a quiet note) until the next year's is built ---------- */
let trains = null, trainsLoading = false, trainsNone = false;
const RAIL_KEYS = 50000 * 1e6;
const trainsOn = () => localStorage.getItem("tv-rail") !== "off";
// (the set a trip's key belongs to: a train's, else the city's)
const vehOf = (key) => (key >= RAIL_KEYS ? trains?.veh : vehicles) || null;
const vehiclesNow = () => vehicles;
// the day in Austria as YYYYMMDD (?test: window.__railToday)
// (the trains ask for it per timetable on every move of the map, with every frame while flying along: a new
// Intl.DateTimeFormat each time was a twentieth of a phone's time there. One, the day read again after 20 s)
function austriaDay() {
  austriaDay.test ??= new URLSearchParams(location.search).has("test");
  if (austriaDay.test && window.__railToday) return window.__railToday;
  const now = nowMs();
  if (!austriaDay.day || now - austriaDay.at > 20000) {
    austriaDay.fmt ??= new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna" });
    austriaDay.day = austriaDay.fmt.format(new Date(now)).replaceAll("-", ""); austriaDay.at = now;
  }
  return austriaDay.day;
}
// (the long-distance trains, RJ, RJX, ICE, EC, IC, Nightjet, D, as small badges from further out: they run between
// the large cities, see rail.mjs farZoom; the regional trains and the S-Bahn from TRAINS_Z)
const TRAINS_Z = WORLD ? 12 : 10, TRAINS_FAR = WORLD ? 4.5 : 6.5;
// (where trains may be at all, west, south, east, north: Europe; the timetables' index names the regions with trains)
const RAIL_AREA = [-11, 34, 42, 72];
// (never while the page loads: the trains' code and data, about 700 KB with the network's tracks, come only after the
// first touch of the map (a drag, a zoom, a tap) or five seconds after the map's first idle, whichever is first; a
// shared train's link opens them at once)
let trainsGate = false;
const openTrains = () => { if (trainsGate) return; trainsGate = true; maybeTrains(); };
map.once("idle", () => setTimeout(openTrains, 5000));
for (const ev of ["dragstart", "zoomstart", "rotatestart", "pitchstart"]) map.on(ev, (e) => { if (e.originalEvent) openTrains(); });
map.on("click", openTrains);
// (on an island the trains on it only, none over the sea around it: a train one stop past the border shows only where
// that neighbour is part of the island; the countries lined up to compare their sizes: none, they lie elsewhere. Per
// half a kilometre, looked up once)
const trainKeepAt = new Map();
let trainKeepFor = null;
function trainKeep(lon, lat) {
  if (WORLD && ISLAND.size && COMPARE.on) return false;
  const src = ISLE ? AT_RING : WORLD ? ISLAND_RINGS : null;
  if (!src) return true;
  if (trainKeepFor !== src || trainKeepAt.size > 50000) { trainKeepFor = src; trainKeepAt.clear(); }
  const k = Math.round(lon * 200) * 1e5 + Math.round(lat * 200);
  let v = trainKeepAt.get(k);
  if (v === undefined) trainKeepAt.set(k, (v = ISLE ? inRing([lon, lat], AT_RING) : onIsland([lon, lat])));
  return v;
}
async function maybeTrains() {
  // (not started while flying along: the trains' code, index and first files decoded mid-flight; they come after it)
  if (!trainsGate || trains || trainsLoading || trainsNone || !trainsOn() || flying || map.getZoom() < TRAINS_FAR) return;
  // (the view over Europe, where the timetables lie (scripts/rail_feeds.py; the index says which regions have trains):
  // its middle close up, any part of it far out)
  const c = map.getCenter(), b = map.getBounds();
  if (map.getZoom() >= TRAINS_Z ? c.lng < RAIL_AREA[0] || c.lng > RAIL_AREA[2] || c.lat < RAIL_AREA[1] || c.lat > RAIL_AREA[3]
    : b.getEast() < RAIL_AREA[0] || b.getWest() > RAIL_AREA[2] || b.getNorth() < RAIL_AREA[1] || b.getSouth() > RAIL_AREA[3]) return;
  trainsLoading = true;
  const [rail, mod] = await Promise.all([import(`./rail.mjs?v=${V}`).catch(() => null), import(`./vehicles.mjs?v=${V}`).catch(() => null), nowMs.ready]);
  const start = (base) => rail.startRail(map, maplibregl, {
    vehicles: mod, base, v: DV, today: austriaDay, minZoom: TRAINS_Z, farZoom: TRAINS_FAR, rt: RAIL_RT || null,
    onNone: () => { if (!trainsNone) { trainsNone = true; flash(tr("Heute gibt es keinen Zugfahrplan.")); } },
    // (hold: no train files loaded or worked through while flying along or navigating: the trains are not drawn then,
    // and their regions' courses came in just before the end of the navigation's flight in, 60 to 80 ms frames there)
    now: viennaClock, nowMs, onTap: showVehicle, paused: () => nav.on, hold: () => !!flying || nav.on, fps: localStorage.getItem("tv-fps") || "30", keep: trainKeep,
    beforeId: map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id,
  }).catch(() => null);
  // (Europe's trains where the deploy has them, site/data/rail-eu; else Austria's alone, from the repository)
  const t = rail && mod ? (await start("/data/rail-eu")) || (trainsNone ? null : await start("/data/rail")) : null;
  trainsLoading = false;
  if (!t) return;
  if (!trainsOn()) { t.remove(); return; }
  trains = t;
}
map.on("moveend", maybeTrains);
// the U-Bahn drawn on the track of each direction (OpenStreetMap's, the same the trains run on): two tracks per line,
// each train in the middle of its own. A line without such a course keeps the network's one line
// how smoothly the vehicles move (the settings): about 30 frames a second, 60, or fewer far out to save power
{
  const sel = $("setFps");
  if (sel) {
    sel.value = ["eco", "30", "60"].includes(localStorage.getItem("tv-fps")) ? localStorage.getItem("tv-fps") : "30";
    sel.addEventListener("change", () => { localStorage.setItem("tv-fps", sel.value); vehicles?.fps(sel.value); air?.fps(sel.value); nav.fps = sel.value; mini?.refresh(); real?.refresh(); bodenApply(); egoSharp(!!(riding?.ego || riding?.side)); });
  }
}

/* ---------- aircraft over the map (site/aircraft.mjs), from the aircraft relay (relay/air.mjs, docs/aircraft.md) ---------- */
// (all Austria and the cities from zoom 6, the whole country in view; the world at every zoom, from its least (1.2),
// thinned by the relay)
const AIR_MIN = WORLD ? 1 : 6;
async function maybeAircraft() {
  if (air || airLoading || !AIR_BASE || !airOn() || map.getZoom() < AIR_MIN) return;
  airLoading = true;
  const mod = await import(`./aircraft.mjs?v=${V}`).catch(() => null);
  airLoading = false;
  if (!mod || air) return;
  air = mod.startAircraft(map, maplibregl, { base: AIR_BASE, fps: localStorage.getItem("tv-fps") || "30", paused: () => nav.on, onTap: showAircraft, minZoom: AIR_MIN,
    onHover: (hex) => flightInfo(hex, true),
    // (on the Austria island page only the aircraft over Austria: around it is sea, as for the place names; the cities' pages lie in the world)
    keep: !ISLE ? null : (lon, lat) => !AT_RING || (lon > 9.4 && lon < 17.2 && lat > 46.3 && lat < 49.1 && inRing([lon, lat], AT_RING)) });
}
map.on("moveend", maybeAircraft);
// (the aircraft fly above everything drawn on the ground: place blips, viewpoints and their names added after the aircraft
// layer, a kind picked in the legend or a city's blips loading later, came on top of them; kept last whenever the layers
// change. Right under them the cities' markers (cmOrder), over everything else, so an aircraft flies over a city's pin)
map.on("styledata", airOnTop);
function airOnTop() {
  if (airOnTop.busy) return;
  const order = map.getLayersOrder?.();
  if (!order) return;
  const want = [...cmOrder(), ...(air ? ["aircraft", "aircraft-badges"].filter((id) => map.getLayer(id)) : [])];
  if (!want.length || want.every((id, i) => order[order.length - want.length + i] === id)) return;
  airOnTop.busy = true;
  try { for (const id of want) map.moveLayer(id); } catch {} finally { airOnTop.busy = false; }
}
// the stand and gate numbers on the aprons of the airports whose runways are drawn (site/stands.mjs), close up
let standsOn = false;
function maybeStands() {
  if (standsOn || map.getZoom() < 15.5) return;
  standsOn = true;
  Promise.all([import(`./stands.mjs?v=${V}`), import(`./runways.mjs?v=${V}`)]).then(([m, r]) => m.startStands(map, { airports: r.default,
    file: (icao) => `/data/stands/${icao}.json?v=${V}`, before: () => map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id, hidden: () => !!flying }))
    .catch(() => { standsOn = false; });
}
map.on("moveend", maybeStands);
map.once("idle", maybeStands);
// the paved ground of those airports from OpenStreetMap (site/paving.mjs): their aprons in full and the paving along
// the taxiways and runways, where the tiles left the land's green; with or without the aircraft
let pavingOn = false;
function maybePaving() {
  if (pavingOn || map.getZoom() < 11) return;
  pavingOn = true;
  Promise.all([import(`./paving.mjs?v=${V}`), import(`./runways.mjs?v=${V}`)]).then(([m, r]) => m.startPaving(map, { airports: r.default,
    file: (icao) => `/data/paving/${icao}.json?v=${V}`, colour: () => map.getPaintProperty("piste", "fill-color") || C.bahn }))
    .catch(() => { pavingOn = false; });
}
map.on("moveend", maybePaving);
map.once("idle", maybePaving);
map.once("idle", maybeAircraft);
if (AIR_BASE) {
  $("rowAircraft").hidden = false;
  $("airCredit").hidden = false;
  $("setAircraft").checked = airOn();
  $("setAircraft").addEventListener("change", (e) => { localStorage.setItem("tv-air", e.target.checked ? "on" : "off"); if (air) air.show(e.target.checked); else maybeAircraft(); });
}
const airJson = (path) => fetch(AIR_BASE + path, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const airPlace = (p) => (p ? (p.city || p.name || p.icao) + (p.iata ? ` (${p.iata})` : "") : "");
// who reads the positions, linked as their terms ask (adsb.fi: cite it with a link; adsb.lol: ODbL), and where the
// routes come from
function airCredit(src) {
  const p = el("p", "air-credit", tr("Daten") + ": ");
  const links = { "adsb.fi": "https://adsb.fi", "adsb.lol": "https://adsb.lol" };
  const parts = (src?.length ? src : ["adsb.fi"]).filter((s) => links[s]).map((s) => Object.assign(el("a", "", s === "adsb.lol" ? "adsb.lol (ODbL)" : s), { href: links[s], target: "_blank", rel: "noopener" }));
  parts.push(Object.assign(el("a", "", "standing data (CC0)"), { href: "https://github.com/vradarserver/standing-data", target: "_blank", rel: "noopener" }));
  parts.forEach((a, i) => { if (i) p.append(", "); p.append(a); });
  return airNote(p);
}
// (every flight's data: received by volunteers, not for flying; Bogen "tiny vienna", page "Hinweise")
const AIR_NOTE = "Von Freiwilligen empfangen, ohne Gewähr, nicht für die Luftfahrt.";
function airNote(p) { p.append(". ", el("span", "air-disc", tr(AIR_NOTE))); return p; }
// an aircraft's card: its airline's livery as the head (the airline, its callsign, type and registration, in white or
// ink, whichever reads on that colour), where from and where to (when the route fits where it flies) with the take-off
// and the landing and how far along it is, landing or taking off nearby, its height, speed, climb and course every
// second, and folded away its height and speed over the last half hour (from the relay, see /flight in relay/air.mjs)
const KN = 1852 / 3600;
const gcm = (a, b) => {   // (metres between two places on the earth)
  const R = Math.PI / 180, dLat = (b.lat - a.lat) * R, dLon = (b.lon - a.lon) * R;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
};
// (the bearing from one place to another, degrees from north)
const brgTo = (a, b) => {
  const R = Math.PI / 180, y = Math.sin((b.lon - a.lon) * R) * Math.cos(b.lat * R);
  const x = Math.cos(a.lat * R) * Math.sin(b.lat * R) - Math.sin(a.lat * R) * Math.cos(b.lat * R) * Math.cos((b.lon - a.lon) * R);
  return ((Math.atan2(y, x) / R) + 360) % 360;
};
const clockAt = (ms) => new Date(ms).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
// when it took off, not seen by the relay (the fly-along strip; the card does the same in drawTrip): the way flown at
// a typical block speed for the kind, plus 15 minutes for taxi and climb, after the first 50 km, and only when it
// is plausible
function takeoffGuess(a, flown, left, now) {
  const block = { W: 235, N: 215, R: 190, S: 120, H: 60 }[a.cls || "N"] || 215;
  const t = flown > 50000 ? now - (flown / block + 900) * 1000 : null;
  return t && now - t < ((flown + left) / (block * 0.6) + 1800) * 1000 ? t : null;
}
const PLANE_SVG = '<svg class="air-plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 12c0-.8-.7-1.3-1.5-1.3h-5.2L10 3.5H8l2.4 7.2H5.8L4 8.4H2.5l1.2 3.6-1.2 3.6H4l1.8-2.3h4.6L8 20.5h2l4.8-7.2H20c.8 0 1.5-.5 1.5-1.3z"/></svg>';
// a small chart of one value over time: a line with a faint fill under it, as wide as the card
function airChart(points, label, unit, conv) {
  const box = el("div", "air-chart"), head = el("div", "air-chart-head");
  const pts = points.filter((p) => p[1] != null);
  // (the range it went through in that time; the value now is in the tiles above)
  const r = pts.map((p) => Math.round(conv(p[1]))), rlo = Math.min(...r), rhi = Math.max(...r);
  head.append(el("span", "", label), el("b", "", !r.length ? "–" : (rlo === rhi ? fmt(rhi) : `${fmt(rlo)}–${fmt(rhi)}`) + " " + unit));
  box.append(head);
  if (pts.length > 1) {
    // (from a little under the lowest to the highest: a climb fills the height, level flight is a line near the top)
    const W = 300, H = 56, t0 = pts[0][0], t1 = pts[pts.length - 1][0], ys = pts.map((p) => p[1]);
    const top = Math.max(1, ...ys), low = Math.min(...ys), lo = Math.max(0, low - Math.max((top - low) * 0.3, top * 0.08)), hi = top + (top - low) * 0.05;
    const xy = pts.map((p) => [((p[0] - t0) / Math.max(1, t1 - t0)) * W, H - 2 - ((p[1] - lo) / Math.max(1e-9, hi - lo)) * (H - 8)]);
    const line = xy.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
    box.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="air-chart-fill" d="${line} L${W} ${H} L0 ${H} Z"/><path class="air-chart-line" d="${line}"/></svg>`);
    const axis = el("div", "air-chart-axis");
    axis.append(el("span", "", tr("vor {n} min", { n: Math.max(1, Math.round((t1 - t0) / 60)) })), el("span", "", tr("Jetzt")));
    box.append(axis);
  }
  return box;
}
// /flight asked ahead: when the pointer rests on an aircraft (and by the tap itself), kept ten seconds, so the card's
// extras come with it or soon after
const flightAhead = new Map();
// (path: "1" brings the way before the relay's trail when the relay has it from the flight's trace, "2" (a ride
// along) lets the relay ask for that trace; a hover asks neither)
function flightInfo(hex, ahead = false, path = "") {
  const k = flightAhead.get(hex);
  if (k && Date.now() - k.at < 10000 && !path) { if (!ahead) flightAhead.delete(hex); return k.p; }
  const p = airJson(`/flight?hex=${hex}${path ? "&path=" + path : ""}`);
  if (ahead) { flightAhead.set(hex, { at: Date.now(), p }); if (flightAhead.size > 20) flightAhead.delete(flightAhead.keys().next().value); }
  return p;
}
const airRouteOn = () => localStorage.getItem("tv-air-route") !== "off";
// an aircraft's route for the map (air.showRoute): the way before the relay's trail (from its trace), the trail, the
// destination, and the airport it started at (checked route, else where the relay saw it start); `guessed` when the
// flown part begins over 50 km from that airport: the map draws that stretch dashed, the card says it is estimated
function airRouteSel(hex, inf) {
  const trail = [...(inf?.before || []), ...(inf?.trail || [])], from = inf?.route?.from || inf?.seenFrom || null;
  const ok = from && Number.isFinite(from.lat) && Number.isFinite(from.lon);
  const guessed = !!(ok && trail.length && gcm(from, { lat: trail[0][1], lon: trail[0][2] }) > 50000);
  return { hex, trail, to: inf?.route?.to || null, from: ok ? { lat: from.lat, lon: from.lon } : null, guessed };
}
const PLANE_SIDE_SVG = '<svg viewBox="0 0 24 14" aria-hidden="true"><path d="M2 8 L19 8 C 22 8, 23 7, 22 6 L19 5 L5 5 L3 1 L1 1 L2 8 Z"/><path d="M9 8 L12 12 L14 12 L13 8"/></svg>';
function showAircraft(hex) {
  const a = air?.get(hex);
  if (!a) return;
  closeCard();
  const card = $("card");
  card.dataset.kind = "flugzeug"; selMark(null);
  air.select?.(hex);
  cardPlace = { pos: [a.lon, a.lat], name: a.label };
  $("cardIcon").hidden = true;
  // (no link to share: by the time it is opened the aircraft is elsewhere)
  $("cardShare").hidden = true;
  // the head in the airline's colour (no airline known: the slate the map's badge has too)
  card.classList.add("is-livery");
  card.style.setProperty("--livery", a.colour);
  card.style.setProperty("--livery-ink", air.ink?.(a.colour) || "#FFFFFF");
  $("cardName").textContent = a.label;
  const kindLine = (type) => {
    // (the registration with a hyphen that never breaks: "G-JZEB" wrapped after "G-" on a narrow phone)
    const k = [a.label !== $("cardName").textContent ? a.label : "", type, a.r?.replace(/-/g, "\u2011")].filter(Boolean);
    $("cardKind").hidden = !k.length; $("cardKind").textContent = k.join(" · ");
    // (no callsign now, parked: the airline from the last one it sent, said so)
    const s0 = air?.get(hex);
    if (s0?.lastCs && s0.airline) $("cardKind").append(el("small", "air-infer", tr("laut letztem Flug ({cs}, {time})", { cs: s0.lastCs, time: clockAt((s0.lastCsT - (s0.relayOffset || 0)) * 1000) })));
    else if (!s0?.cs && s0?.owner && s0.airline) $("cardKind").append(el("small", "air-infer", tr("laut früheren Flügen dieses Flugzeugs")));
    // (a wet lease: the flight is the callsign's airline, the aircraft another's)
    if (s0?.operator) $("cardKind").append(el("small", "air-infer", tr("betrieben von {airline}", { airline: s0.operator })));
  };
  kindLine(a.t);
  for (const id of ["cardHours", "cardAddr", "cardWeb", "cardPhone", "cardLines", "cardCuisine", "cardAccess", "cardSrc", "cardDeps", "cardStatus"]) $(id).hidden = true;
  $("cardRoute").hidden = true;
  const box = $("cardAir"), trip = el("div", "air-trip"), vals = el("dl", "air-vals"), prof = el("details", "air-prof"), credit = el("div");
  // (the profiles' line keeps its place while /flight is on its way: no jump when it comes)
  trip.hidden = true; prof.classList.add("is-wait");
  const sum = el("summary", "air-prof-sum", tr("Höhe und Tempo, letzte {n} min", { n: 30 })), profBody = el("div", "air-prof-body");
  prof.append(sum, profBody);
  const tile = (label) => { const d = el("div", "air-val"), dt = el("dt", "", label), dd = el("dd"); d.append(dt, dd); vals.append(d); return { dt, dd }; };
  const T = { h: tile(tr("Höhe")), v: tile(tr("Tempo")), c: tile(tr("Steigt")), k: tile(tr("Kurs")), l: tile(tr("Zuletzt gelandet")) };
  T.l.dt.parentNode.hidden = true;
  let lastLanding = null, lastEta = null;
  const put = (t, big, small) => { t.dd.replaceChildren(document.createTextNode(big), ...(small ? [" ", el("small", "", small)] : [])); };
  // the usual time (learnt by the relay from earlier days; quietly left out when it is not sure) with its "?", and the
  // flights this aircraft already flew today (adsb.lol's trace, asked once per card)
  const usual = el("div", "air-usual"), usualText = el("span", "air-usual-text"), why = el("button", "air-usual-why", "?"), whyText = el("p", "air-usual-note",
    tr("Üblich: die mittlere Landezeit dieses Flugs an den letzten Tagen, wie dieser Dienst sie selbst gesehen hat (mindestens drei Mal in zwei Wochen, gleiche Strecke)."));
  why.type = "button"; why.setAttribute("aria-label", tr("Wie das Übliche entsteht")); why.setAttribute("aria-expanded", "false");
  whyText.hidden = true; usual.hidden = true;
  why.addEventListener("click", () => { whyText.hidden = !whyText.hidden; why.setAttribute("aria-expanded", String(!whyText.hidden)); });
  usual.append(usualText, why);
  const today = el("section", "air-today");
  today.hidden = true;
  // the route on the map (the flown part and on to the destination): shown or not, kept for the next aircraft too
  const rtRow = el("label", "air-route-row"), rtText = el("span", "air-route-text"), rtSub = el("span", "", tr("Der geflogene Weg")), rtSw = document.createElement("input");
  rtSw.type = "checkbox"; rtSw.className = "air-switch"; rtSw.setAttribute("role", "switch"); rtSw.checked = airRouteOn();
  rtText.append(el("b", "", tr("Route auf der Karte")), rtSub);
  rtRow.append(rtText, rtSw);
  const applyRoute = () => {
    const to = info?.route?.to;
    const sel = airRouteSel(hex, info);
    rtSub.textContent = (to ? tr("Geflogen und weiter bis {place}", { place: placeName(to.city || to.name || to.icao) }) : tr("Der geflogene Weg"))
      + (sel.guessed && air?.get(hex)?.ground === false ? " · " + tr("Strecke davor geschätzt") : "");
    air?.showRoute(rtSw.checked ? sel : null);
  };
  rtSw.addEventListener("change", () => { localStorage.setItem("tv-air-route", rtSw.checked ? "on" : "off"); applyRoute(); });
  // what it does now (large, first), and how fresh the reading is, ticking
  const stateEl = el("div", "air-state"), stateBig = el("b"), fresh = el("span", "air-fresh"), freshText = el("span");
  fresh.append(el("i"), freshText); stateEl.append(stateBig, fresh);
  const timesBox = el("div", "air-times-box");
  // its transponder code (only while current) and its Mode-S address, in a quiet row; the three special codes said plainly
  const ids = el("p", "air-ids"), idsText = el("span"), sqNote = el("span", "air-sq");
  ids.append(idsText, sqNote);
  // (the route switch right under what it does now: above everything that comes in later (the trip, the usual time),
  // so it shows in the half open card from the start and nothing pushes it down)
  box.replaceChildren(stateEl, rtRow, trip, usual, whyText, vals, timesBox, ids, today, prof, credit);
  // flying along: the same row of buttons as a vehicle's ride (Mitfliegen, the cockpit, the side view)
  $("cardRide").textContent = tr("Mitfliegen"); $("cardRide").hidden = false; $("cardRide").onclick = () => startFly(hex, { info });
  $("cardEgo").textContent = tr("Cockpit"); $("cardEgo").hidden = false; $("cardEgo").onclick = () => startFly(hex, { info, view: "cockpit" });
  const side = $("cardSide");
  side.dataset.tram ??= side.innerHTML;
  side.innerHTML = PLANE_SIDE_SVG; side.hidden = false; side.setAttribute("aria-pressed", "false");
  side.setAttribute("aria-label", tr("Seitenansicht")); side.title = tr("Seitenansicht"); side.onclick = () => startFly(hex, { info, view: "side" });
  airJson(`/trace?hex=${hex}`).then((j) => {
    if (cardPlace?.name !== a.label || card.dataset.kind !== "flugzeug") return;
    // (today's only, as the viewer's day goes: the trace can reach back into yesterday; nothing at all from a relay
    // without /trace yet)
    const day = new Date(nowMs()).toDateString(), legs = (j?.legs || []).filter((l) => new Date(((l.on || l.off) || 0) * 1000).toDateString() === day);
    // (/flight asked again soon: the trace has told the relay where this flight started and the way before its trail)
    if (j?.legs) infoAt = Math.min(infoAt, Date.now() - 29000);
    if (!j || j.unavailable === "offline" || (!j.unavailable && !legs.length)) return;
    // (the head with the way to the day's map: all of today's flights drawn, see showDay)
    const head = el("div", "air-today-top"), dayBtn = el("button", "air-today-day", tr("Tagesverlauf"));
    dayBtn.type = "button";
    const toDay = (sel) => showDay(hex, { name: a.r || a.label, colour: a.colour, sel });
    dayBtn.addEventListener("click", () => toDay(0));
    head.append(el("h3", "air-today-head", tr("Heute schon geflogen")), dayBtn);
    if (j.unavailable) { today.replaceChildren(el("p", "air-today-none", tr("Heute schon geflogen: gerade nicht abrufbar"))); today.hidden = false; return; }
    const done = legs.filter((l) => l.on && l.to).at(-1);
    if (done) { lastLanding = done; put(T.l, clockAt(done.on * 1000), done.from ? tr("aus {place}", { place: placeName(done.from.city || done.from.iata) }) : ""); }
    // (a row tapped: the day's map with that flight highlighted)
    const list = el("ol", "air-today-list"), span = (t) => (t ? clockAt(t * 1000) : "?");
    for (const l of legs) {
      const li = el("li"), b = el("button", "air-today-leg");
      b.type = "button";
      b.append(el("b", "", `${span(l.off)}–${span(l.on)}`), el("span", "", `${l.from ? airPlace(l.from) : "?"} – ${l.to ? airPlace(l.to) : "?"}`));
      b.addEventListener("click", () => toDay(l.off || 0));
      li.append(b); list.append(li);
    }
    const c = el("p", "air-credit", tr("Daten") + ": ");
    c.append(Object.assign(el("a", "", "adsb.lol (ODbL)"), { href: "https://adsb.lol", target: "_blank", rel: "noopener" }));
    today.replaceChildren(head, list, airNote(c));
    today.hidden = false;
  });
  box.hidden = false;
  let info = null, infoAt = 0, tries = 0, off = 0, tripSig = "", asked = false;
  const phMem = {};
  // what the map's own reading already says (the relay works routes out ahead and sends them with every aircraft):
  // the airline, the route, the take-off it saw and the landing it expects, so the card is whole at once. /flight
  // brings the rest (the profiles, the type's full name) and corrects it
  const fromRow = (s) => {
    if (!s?.routeKnown && !s?.airline) return;
    const r = { hex, cs: s.cs, t: s.t, airline: s.airline ? { name: s.airline } : info?.airline || null, route: s.route || info?.route || null,
      dep: s.dep || info?.dep || null, eta: s.eta ?? info?.eta ?? null, at: info?.at || {}, first: info?.first, hist: info?.hist || [], src: info?.src, pending: !s.routeKnown,
      usual: s.usual ? { t: s.usual } : info?.usual || null };
    info = { ...info, ...r };
    if (!infoAt) off = s.relayOffset || 0;
    if (s.airline) $("cardName").textContent = s.airline;
  };
  fromRow(a);
  applyRoute();
  const status = (s) => {
    // what it does now: parked or rolling (at which airport), landing (in how many minutes), going around, climbing
    // after the take-off, climbing, descending (to where) or cruising
    const m = /^([LDG]):([A-Z0-9]{4})$/.exec(s.st || ""), r = info?.route || s.route, city = (q) => placeName(q.city || q.name || q.icao);
    const at = (icao) => (info?.at?.[icao] ? placeName(info.at[icao]) : r?.to?.icao === icao ? city(r.to) : r?.from?.icao === icao ? city(r.from) : icao);
    let text, cls = "";
    // (the phase as the fly-along strip has it, see airPhaseNow: a transponder that says "in the air" on the runway
    // rolls here too, it no longer cruises; the words with the places the card knows)
    const ph = airPhaseNow(s, r, phMem);
    if (ON_GROUND.has(ph)) {
      const near = r?.to && gcm(s, r.to) < 8000 ? r.to : r?.from && gcm(s, r.from) < 8000 ? r.from : null;
      text = ph === "parked" ? (near ? tr("Parkt in {place}", { place: city(near) }) : tr("Parkt")) : ph === "taxi" ? (near ? tr("Rollt in {place}", { place: city(near) }) : tr("Rollt"))
        : tr(PHASE_TEXT[ph]);
    } else if (ph === "goaround") { text = m ? tr("Startet durch in {place}", { place: at(m[2]) }) : tr("Durchstarten"); cls = " is-late"; }
    else if (m?.[1] === "L") {
      const n = lastEta ? Math.round((lastEta - Date.now()) / 60000) : null;
      text = n != null && n >= 1 && n < 30 ? tr("Landet in {place} in {n} min", { place: at(m[2]), n }) : tr("Landet in {place}", { place: at(m[2]) });
    } else if (m?.[1] === "D") text = tr("Steigt nach dem Start in {place}", { place: at(m[2]) });
    else if (ph === "climb") text = r?.to ? tr("Steigflug nach {place}", { place: city(r.to) }) : tr("Steigflug");
    else if (ph === "approach") text = tr("Landeanflug");
    else if (ph === "descent") text = r?.to ? tr("Sinkflug nach {place}", { place: city(r.to) }) : tr("Sinkflug");
    else text = tr("Reiseflug");
    stateBig.textContent = text; stateBig.className = cls.trim();
    // how fresh: the real reading's age (the relay's, and since this page got it); amber over 20 s, none past 2 min
    const old = Math.round((s.real || 0) + (s.age || 0) / 1000);
    fresh.className = "air-fresh" + (old > 120 ? " is-none" : old > 20 ? " is-old" : "");
    freshText.textContent = old > 120 ? tr("keine aktuellen Daten") : old > 20 ? tr("vor {d}, letzte Messung", { d: old < 90 ? `${old} s` : fmtTime(old) }) : tr("aktualisiert vor {n} s", { n: Math.max(1, old) });
    // (parked: no climb, no course; the last landing when the trace has it)
    const parked = ph === "parked";
    T.c.dt.parentNode.hidden = parked; T.k.dt.parentNode.hidden = parked;
    T.l.dt.parentNode.hidden = !(parked && lastLanding);
  };
  // the route: both ends, how far along (the share of the way flown along the great circle), the take-off (seen by
  // the relay, else worked out from the way flown at about 85 % of today's speed: climbing out is slower) and the
  // landing (the relay's, or the way left at that speed); every estimate says so ("ca.")
  const end = (p, to) => {
    const d = el("div", "air-end" + (to ? " is-to" : ""));
    d.append(el("b", "air-code", p.iata || p.icao), el("span", "air-city", placeName(p.city || p.name || p.icao)));
    if (p.name && p.name !== p.city) d.append(el("span", "air-apt", p.name));
    return d;
  };
  const when = (cls, big, small) => { const d = el("div", "air-when" + cls); d.append(el("b", "", big), el("span", "", small)); return d; };
  const drawTrip = (s) => {
    const j = info;
    if (!j) return;
    if (!j.route) {
      // (no route: said so for an airline's flight, once the relay has had its time to look it up and /flight has
      // answered (it may bring a guess); nothing for others. What the relay saw or guessed instead: where it took off,
      // the destination it most likely flies to, marked as estimated; a relay from before sends neither)
      const sure = !j.pending && asked && (j.airline || tries >= 2);
      trip.hidden = !(sure && /^[A-Z]{3}\d/.test(j.cs || ""));
      const g = j.guess, sf = j.seenFrom, sig = "none" + (g?.to?.icao || "") + (g?.from?.icao || "") + (sf?.icao || "");
      if (trip.hidden || tripSig === sig) return;
      tripSig = sig;
      trip.className = "air-trip is-unknown";
      const p = el("p", "air-unknown"), city = (q) => placeName(q.city || q.name || q.icao);
      const est = el("span", "air-est", tr("geschätzt"));
      const head = g?.to ? el("b", "", tr("Ziel vermutlich {place}", { place: city(g.to) }) + " ") : el("b", "", tr("Route nicht bekannt"));
      if (g?.to) head.append(est);
      // (the time only when the relay saw the take-off itself)
      const from = sf ? tr("Gestartet in {place}", { place: city(sf) }) + (sf.t && !sf.est ? " · " + clockAt((sf.t - off) * 1000) : "")
        : g?.from ? tr("vermutlich aus {place}", { place: city(g.from) }) : "";
      p.append(head, el("span", "", from || tr("Für {cs} steht keine Route im Flugplan, die zu seinem Kurs passt.", { cs: j.cs }) + (j.first ? " " + tr("Seit {time} im Empfang", { time: clockAt((j.first - off) * 1000) }) + "." : "")));
      trip.replaceChildren(p);
      return;
    }
    const { from, to } = j.route, here = { lat: s.lat, lon: s.lon };
    // (a relay from before 2026-12-06 sends the airports without their places: only the two ends then)
    const placed = [from.lat, from.lon, to.lat, to.lon].every(Number.isFinite);
    const flown = gcm(from, here), left = gcm(here, to), v = (s.gs || 0) * KN, now = Date.now();
    const atStart = s.ground && flown < 8000, landed = s.ground && left < 8000;
    const share = landed ? 1 : atStart ? 0 : Math.max(0, Math.min(1, flown / Math.max(1, flown + left)));
    let a1, a2, b1, b2;
    if (atStart) { a1 = tr("Noch am Boden"); a2 = ""; }
    else {
      // (not seen by the relay: worked out from the way flown at a typical block speed for the kind of aircraft, not
      // today's speed, which on the approach is a third of the cruise and made a 2 h 30 flight look 7 h 50 long;
      // shown only when it is plausible: after the first 50 km, and never longer than the whole way at a slow pace)
      const kind = s.cls || j.cls || "N", block = { W: 235, N: 215, R: 190, S: 120, H: 60 }[kind] || 215;
      const guess = flown > 50000 ? now - (flown / block + 900) * 1000 : null;
      const plausible = (t) => t && now - t < ((flown + left) / (block * 0.6) + 1800) * 1000;
      // (a take-off the relay saw counts only if it fits this flight too: the relay can still hold the same aircraft's
      // earlier take-off from that airport, hours before, which made Budapest to Tel Aviv look 8 h long)
      const seen = j.dep && !j.dep.est ? (j.dep.t - off) * 1000 : null;
      const dep = plausible(seen) ? seen : plausible(guess) ? guess : null, est = dep !== seen || !j.dep || j.dep.est;
      if (dep) {
        a1 = tr(est ? "Start ca. {time}" : "Start {time}", { time: clockAt(dep) });
        a2 = tr(est ? "vor ca. {d}" : "vor {d}", { d: fmtTime((now - dep) / 1000) });
      }
    }
    if (landed) { b1 = tr("gelandet"); b2 = ""; }
    else if (!atStart) {
      // (the relay's, while it is still ahead (its runway logic, near the field); else the way left at today's speed,
      // plus the slower descent and approach: the last 150 km at about two thirds of it)
      const seen = j.eta && (j.eta - off) * 1000 > now ? (j.eta - off) * 1000 : null;
      const eta = seen || (v > 30 ? now + ((left + Math.min(left, 150000) * 0.5) / v) * 1000 : null);
      if (eta && eta > now) { b1 = tr("Landung ca. {time}", { time: clockAt(eta) }); b2 = tr("noch ca. {d}", { d: fmtTime((eta - now) / 1000) }); }
      lastEta = eta && eta > now ? eta : null;
      // (against the usual landing time: only within the relay's checks, else nothing)
      const ut = j.usual?.t ? (j.usual.t - off) * 1000 : null;
      if (eta && eta > now && ut && !s.ground) {
        const d = Math.round((eta - ut) / 60000);
        usualText.replaceChildren(document.createTextNode(tr("voraussichtlich {time}", { time: clockAt(eta) }) + " · "),
          el("span", Math.abs(d) <= 5 ? "is-ok" : "is-late", Math.abs(d) <= 5 ? tr("pünktlich wie üblich") : tr(d > 0 ? "ca. {n} min später als üblich" : "ca. {n} min früher als üblich", { n: Math.abs(d) })));
        usual.hidden = false;
      } else { usual.hidden = true; whyText.hidden = true; }
    } else { usual.hidden = true; whyText.hidden = true; }
    trip.hidden = false;
    if (tripSig !== j.route.from.icao + j.route.to.icao) {
      tripSig = j.route.from.icao + j.route.to.icao;
      trip.className = "air-trip";
      const ends = el("div", "air-ends"), track = el("div", "air-track"), times = el("div", "air-times");
      ends.append(end(from, false), end(to, true));
      track.append(el("span", "air-done"));
      track.insertAdjacentHTML("beforeend", PLANE_SVG);
      trip.replaceChildren(ends, track);
      timesBox.replaceChildren(times);
    }
    const track = trip.querySelector(".air-track"), pct = (share * 100).toFixed(1) + "%";
    track.hidden = !placed; timesBox.querySelector(".air-times").hidden = !placed;
    if (!placed) return;
    track.querySelector(".air-done").style.width = pct;
    track.querySelector(".air-plane").style.insetInlineStart = pct;
    timesBox.querySelector(".air-times").replaceChildren(when("", a1 || "", a2 || ""), when(" is-to", b1 || "", b2 || ""));
  };
  // the profiles: height (m) and speed (km/h) since the relay has the aircraft, half an hour at most
  const drawProfiles = (j) => {
    const h = j.hist || [];
    prof.hidden = h.length < 3;
    if (prof.hidden) return;
    const span = Math.max(1, Math.round((h[h.length - 1][0] - h[0][0]) / 60));
    sum.textContent = tr("Höhe und Tempo, letzte {n} min", { n: span });
    profBody.replaceChildren(airChart(h.map((p) => [p[0], p[1]]), tr("Höhe"), "m", (ft) => ft * 0.3048), airChart(h.map((p) => [p[0], p[2]]), tr("Tempo"), "km/h", (kn) => kn * 1.852));
  };
  const draw = async () => {
    const s = air?.get(hex);
    if (!s || card.dataset.kind !== "flugzeug" || cardPlace?.name !== a.label) { if (!s) status({ age: 1e9 }); return; }
    cardPlace.pos = [s.lon, s.lat];
    if (s.ground) put(T.h, tr("Am Boden"));
    else if (s.alt != null) put(T.h, fmt(Math.round(s.alt * 0.3048)) + " m", fmt(Math.round(s.alt)) + " ft");
    if (s.gs != null) put(T.v, fmt(Math.round(s.gs * 1.852)) + " km/h", fmt(Math.round(s.gs)) + " kn");
    const vr = s.vr ?? 0;
    T.c.dt.textContent = tr(vr < -50 ? "Sinkt" : "Steigt");
    put(T.c, (Math.abs(vr) * 0.00508).toLocaleString(LOCALE, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + " m/s", fmt(Math.round(Math.abs(vr))) + " ft/min");
    if (s.trk != null) put(T.k, Math.round(s.trk) + "°");
    const sq = s.squawk, SQ = { 7700: [tr("allgemeiner Notfall"), "is-sos"], 7600: [tr("Funkausfall"), "is-late"], 7500: [tr("widerrechtlicher Eingriff"), ""] }[sq];
    idsText.textContent = [sq ? tr("Transponder {code}", { code: sq }) : "", tr("Kennung {hex}", { hex: hex.toUpperCase() })].filter(Boolean).join(" · ");
    sqNote.textContent = SQ ? `${sq}: ${SQ[0]}` : ""; sqNote.className = "air-sq " + (SQ?.[1] || ""); sqNote.hidden = !SQ;
    if (!info?.route && s.route) fromRow(s);
    status(s);
    drawTrip(s);
    // the flight's details (airline, route, take-off, the airport it lands at or leaves, the profiles): now and then again
    if (Date.now() - infoAt > 30000) {
      infoAt = Date.now();
      const j = await flightInfo(hex, false, "1");
      // (no answer from the relay: the row's "no route" is said as before)
      if (!j) asked = true;
      if (!j || cardPlace?.name !== a.label || card.dataset.kind !== "flugzeug") return;
      // (what the row said stays where /flight has nothing yet: a route still being looked up there is no "no route")
      asked = true;
      info = { ...j, route: j.route || info?.route || null, before: j.before || info?.before || null, dep: j.dep || info?.dep || null, eta: j.eta ?? info?.eta ?? null, airline: j.airline || info?.airline || null,
        usual: j.usual || info?.usual || null, pending: j.pending && !info?.route }; if (!j.pending) tries++;
      // (the relay's clock against ours, for its times)
      if (j.now) off = j.now - Date.now() / 1000;
      // (the relay still looking its route or airline up: asked again in five seconds)
      if (j.pending || (j.cs && !j.airline && !j.route)) infoAt = Date.now() - 25000;
      if (j.airline?.name) $("cardName").textContent = j.airline.name;
      kindLine(typeName(j.desc, j.t, air?.get(hex)?.model));
      // (a route learnt from adsb.lol's history credits adsb.lol (ODbL) too)
      const srcs = j.src === "replay" ? air.sources() : [j.src];
      credit.replaceChildren(airCredit(j.routeSrc === "learnt" ? [...new Set([...(srcs?.length ? srcs : ["adsb.fi"]), "adsb.lol"])] : srcs));
      drawProfiles(j);
      prof.classList.remove("is-wait");
      applyRoute();
      status(s);
      drawTrip(s);
    }
  };
  draw();
  clearInterval(airTimer);
  airTimer = setInterval(draw, 1000);
  card.hidden = false;
  placeCard();
  document.body.classList.add("card-open");
  // (following: the fourth button of the row, see followButton)
  $("cardFollow").dataset.hex = hex; followButton();
}
/* ---------- an aircraft's day ("Tagesverlauf"): all its flights today on the map from its trace (relay /trace with
   paths=1, adsb.lol, ODbL; the same fetch as the card's earlier flights, one per aircraft per ten minutes for all
   visitors), the earlier ones muted, the one under way in its airline's colour, the airports as dots with their times;
   the map fits them. In the card: one row per flight, a tap highlights it (and the flight under way opens the live
   card); a tap on a line on the map does the same. Opened from the search (also for an aircraft parked or out of
   view) and from the card's earlier flights. Its state on the function itself: startup code may call dayClear ---------- */
function dayView() { return dayView.s || (dayView.s = { hex: null, legs: [], sel: -1, seq: 0, info: null }); }
function dayClear() {
  const s = dayView();
  s.hex = null; s.legs = []; s.sel = -1; s.seq++;
  map.getSource("air-day-lines")?.setData({ type: "FeatureCollection", features: [] });
  map.getSource("air-day-ports")?.setData({ type: "FeatureCollection", features: [] });
}
// (the flights of the viewer's day: those that ended today or are under way; the trace can reach back into yesterday)
function dayLegs(j) {
  const day = new Date(nowMs()).toDateString();
  return (j?.day || []).filter((l) => Array.isArray(l.path) && l.path.length > 1 && (l.now || new Date(((l.on || l.t1) || 0) * 1000).toDateString() === day));
}
// the lines and dots: longitudes unwrapped along the day (a flight over 180 degrees stays one line, the next one
// starts where it ended), the flight under way on to where the map draws the aircraft now
function dayData() {
  const s = dayView(), lines = [], ports = new Map(), a = air?.get(s.hex);
  let ref = null;
  const near = (lon) => { if (ref == null) return lon; while (lon - ref > 180) lon -= 360; while (lon - ref < -180) lon += 360; return lon; };
  s.legs.forEach((l, i) => {
    const pts = l.path.map((q) => { const p = [near(q[0]), q[1]]; ref = p[0]; return p; });
    if (l.now && a && Number.isFinite(a.lon)) pts.push([near(a.lon), a.lat]);
    const shift = pts[0][0] - l.path[0][0];
    lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts },
      properties: { i, now: !!l.now, sel: s.sel === i, dim: s.sel >= 0 && s.sel !== i } });
    // (its airports: where they are (or where the way begins and ends), each with the times there)
    for (const [p, t, end] of [[l.from, l.off, pts[0]], [l.to, l.on, pts.at(-1)]]) {
      if (!p) continue;
      const at = ports.get(p.icao) || { pos: Number.isFinite(p.lat) ? [p.lon + Math.round(shift / 360) * 360, p.lat] : end, code: p.iata || p.icao || "", times: [], on: false };
      if (t) at.times.push({ t, i });
      if (s.sel < 0 || s.sel === i) at.on = true;
      ports.set(p.icao, at);
    }
  });
  const portF = [...ports.values()].filter((p) => p.code).map((p) => {
    const times = p.times.filter((x) => s.sel < 0 || x.i === s.sel).sort((x, y) => x.t - y.t).map((x) => clockAt(x.t * 1000));
    return { type: "Feature", geometry: { type: "Point", coordinates: p.pos }, properties: { label: p.code + (times.length ? "\n" + times.join(" · ") : ""), on: p.on } };
  });
  return { lines: { type: "FeatureCollection", features: lines }, ports: { type: "FeatureCollection", features: portF } };
}
function dayDraw() {
  const s = dayView(), { lines, ports } = dayData(), colour = air?.get(s.hex)?.colour || s.info?.colour || "#FF3D8F";
  if (!map.getSource("air-day-lines")) {
    map.addSource("air-day-lines", { type: "geojson", data: lines });
    map.addSource("air-day-ports", { type: "geojson", data: ports });
    // (on the ground under the aircraft and their badges; a dark edge so the lines read on every map style)
    const before = map.getLayer("aircraft") ? "aircraft" : undefined;
    map.addLayer({ id: "air-day-edge", type: "line", source: "air-day-lines", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#0A121E", "line-opacity": ["case", ["get", "dim"], 0.15, 0.4], "line-width": ["case", ["get", "sel"], 9, ["get", "now"], 8, 5] } }, before);
    map.addLayer({ id: "air-day-lines", type: "line", source: "air-day-lines", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["case", ["get", "sel"], "#F5F8FC", ["get", "now"], colour, "rgba(245, 248, 252, 0.6)"],
        "line-opacity": ["case", ["get", "dim"], 0.45, 1], "line-width": ["case", ["get", "sel"], 5, ["get", "now"], 4.5, 2.5] } }, before);
    map.addLayer({ id: "air-day-ports", type: "circle", source: "air-day-ports",
      paint: { "circle-radius": ["case", ["get", "on"], 6, 4], "circle-color": "#F5F8FC", "circle-opacity": ["case", ["get", "on"], 1, 0.6],
        "circle-stroke-color": "#0A121E", "circle-stroke-width": 2, "circle-pitch-alignment": "map" } }, before);
    map.addLayer({ id: "air-day-labels", type: "symbol", source: "air-day-ports",
      layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 0.9], "text-anchor": "top", "text-line-height": 1.25, "text-allow-overlap": true, "text-ignore-placement": true },
      paint: { "text-color": "#F5F8FC", "text-halo-color": "#0A121E", "text-halo-width": 1.6, "text-opacity": ["case", ["get", "on"], 1, 0.6] } }, before);
  } else {
    map.setPaintProperty("air-day-lines", "line-color", ["case", ["get", "sel"], "#F5F8FC", ["get", "now"], colour, "rgba(245, 248, 252, 0.6)"]);
    map.getSource("air-day-lines").setData(lines);
    map.getSource("air-day-ports").setData(ports);
  }
}
// the map fits the day (or the flight tapped), above the card on a phone, beside it on a computer
function dayFit(only = -1) {
  const s = dayView(), { lines } = dayData();
  let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
  for (const f of lines.features) if (only < 0 || f.properties.i === only) for (const [x, y] of f.geometry.coordinates) { w = Math.min(w, x); e = Math.max(e, x); so = Math.min(so, y); n = Math.max(n, y); }
  if (!Number.isFinite(w) || !s.hex) return;
  // (room for the labels under the dots; on a phone for the map's buttons on the right and the card below, on a
  // computer for the card at the right edge (or over the middle) and the list of places on the left)
  const phone = innerWidth <= 640, card = $("card"), box = map.getContainer().getBoundingClientRect();
  const r = !phone && !card.hidden ? card.getBoundingClientRect() : null;
  const right = phone ? 80 : r && r.left > box.left + box.width / 2 ? box.right - r.left + 24 : 60 + deskPad();
  const left = !phone && innerWidth >= 900 && box.width - right > 700 ? 280 : 60;
  const pad = { top: phone ? 80 : 90, left, right, bottom: (phone ? cardPad() : 0) + 70 };
  try { map.fitBounds([[w, so], [e, n]], { padding: pad, maxZoom: 10, pitch: 0, bearing: 0, duration: reduceMotion ? 0 : 1200, essential: true }); } catch { /* the card too high for the map: stays */ }
}
function dayDur(a, b) { return a && b && b > a ? fmtTime(b - a) : ""; }
// a flight chosen in the list or on the map: highlighted, the others muted, the map on it; the flight under way opens
// the live card (its route, its readings), flying there when the map does not draw it yet
function daySelect(i) {
  const s = dayView(), l = s.legs[i];
  if (!l) return;
  if (l.now) { dayLive(); return; }
  s.sel = s.sel === i ? -1 : i;
  dayDraw(); dayCard(); dayFit(s.sel);
}
function dayLive() {
  const s = dayView(), hex = s.hex, a = air?.get(hex), live = s.legs.find((l) => l.now), end = live?.path.at(-1);
  if (a) { map.flyTo({ center: [a.lon, a.lat], zoom: Math.max(map.getZoom(), 8), duration: reduceMotion ? 0 : 1200, essential: true }); showAircraft(hex); return; }
  if (end) map.flyTo({ center: end, zoom: Math.max(map.getZoom(), 8), duration: reduceMotion ? 0 : 1400, essential: true });
  openSharedFlight({ hex, ride: false, view: "chase" });
}
// the card: the aircraft, what it flew today, the flight tapped in large
function dayCard() {
  const s = dayView(), box = $("cardAir"), legs = s.legs, live = legs.find((l) => l.now);
  const flown = legs.reduce((t, l) => t + Math.max(0, (l.on || (l.now ? nowMs() / 1000 : l.t1)) - (l.off || l.t0)), 0);
  const parts = [];
  if (legs.length) parts.push(el("p", "day-sum", tr(legs.length === 1 ? "1 Flug, {time} in der Luft" : "{n} Flüge, {time} in der Luft", { n: legs.length, time: fmtTime(flown) })));
  const sel = legs[s.sel];
  if (sel) {
    const d = el("div", "day-detail"), route = el("div", "day-route"), times = el("div", "day-times");
    const end = (p, cls) => { const x = el("div", cls); x.append(el("b", "", p?.iata || p?.icao || "?"), el("span", "", p ? placeName(p.city || p.iata || p.icao) : "")); return x; };
    route.append(end(sel.from, ""), el("span", "day-dur", dayDur(sel.off || sel.t0, sel.on || sel.t1)), end(sel.to, "is-end"));
    const t1 = el("div"), t2 = el("div", "is-end");
    t1.append(el("b", "", sel.off ? tr("Start {time}", { time: clockAt(sel.off * 1000) }) : tr("Start")));
    t2.append(el("b", "", sel.on ? tr("Landung {time}", { time: clockAt(sel.on * 1000) }) : ""), el("span", "", sel.on ? tr("gelandet") : ""));
    times.append(t1, t2); d.append(route, times); parts.push(d);
  }
  if (legs.length) {
    const list = el("ol", "day-list");
    legs.forEach((l, i) => {
      const li = el("li"), b = el("button", "day-leg" + (l.now ? " is-live" : "") + (s.sel === i ? " is-sel" : ""));
      b.type = "button"; b.setAttribute("aria-pressed", String(s.sel === i));
      const tc = el("span", "day-t"), mc = el("span", "day-m");
      tc.append(el("b", "", l.off ? clockAt(l.off * 1000) : "?"), el("span", "", l.now ? tr("Jetzt") : l.on ? clockAt(l.on * 1000) : "?"));
      const city = (p) => (p ? placeName(p.city || p.iata || p.icao) : "?"), code = (p) => p?.iata || p?.icao || "?";
      mc.append(el("b", "", `${city(l.from)} – ${l.now && !l.to ? "?" : city(l.to)}`), el("span", "", [`${code(l.from)} – ${code(l.to)}`, l.now ? "" : dayDur(l.off || l.t0, l.on || l.t1)].filter(Boolean).join(" · ")));
      const st = el("span", "day-st", l.now ? tr("In der Luft") : l.on ? tr("gelandet") : "");
      b.append(tc, mc, st);
      b.addEventListener("click", () => daySelect(i));
      li.append(b); list.append(li);
    });
    parts.push(list);
  } else {
    // (nothing flown today: where the trace saw it last)
    const L = s.info?.last, place = L?.near ? placeName(L.near.city || L.near.iata) : "";
    parts.push(el("p", "air-today-none", tr("Heute noch kein Flug gesehen.") + (L?.ground && place ? " " + tr("Parkt in {place}", { place }) + " · " + tr("zuletzt {time}", { time: clockAt(L.t * 1000) }) : "")));
  }
  const c = el("p", "air-credit", tr("Daten") + ": ");
  c.append(Object.assign(el("a", "", "adsb.lol (ODbL)"), { href: "https://adsb.lol", target: "_blank", rel: "noopener" }));
  parts.push(airNote(c));
  box.replaceChildren(...parts);
  box.hidden = false;
  // (the flight under way: the live card, as the row does)
  $("cardRide").hidden = !live;
  $("cardRide").textContent = tr("Live verfolgen"); $("cardRide").onclick = dayLive;
}
// opens the day of the aircraft hex; o.name: what to call it until its trace says (registration, callsign);
// o.sel: the take-off time (s) of a flight to highlight at once (from the card's list)
async function showDay(hex, o = {}) {
  if (!AIR_BASE || !/^[0-9a-f]{6}$/.test(hex || "")) return;
  closeCard();
  const s = dayView(), seq = ++s.seq, a = air?.get(hex);
  s.hex = hex; s.legs = []; s.sel = -1; s.info = { colour: a?.colour || o.colour || null };
  const card = $("card");
  plainCardHead();
  card.dataset.kind = "tagesverlauf"; selMark(null);
  cardPlace = { pos: a ? [a.lon, a.lat] : o.pos || null, name: o.name || a?.r || hex.toUpperCase() };
  $("cardIcon").hidden = true; $("cardShare").hidden = true;
  if (a?.colour || o.colour) { card.classList.add("is-livery"); card.style.setProperty("--livery", a?.colour || o.colour); card.style.setProperty("--livery-ink", air?.ink?.(a?.colour || o.colour) || "#FFFFFF"); }
  $("cardName").textContent = o.name || a?.r || a?.label || hex.toUpperCase();
  $("cardKind").textContent = tr("Tagesverlauf"); $("cardKind").hidden = false;
  for (const id of ["cardHours", "cardAddr", "cardWeb", "cardPhone", "cardLines", "cardCuisine", "cardAccess", "cardSrc", "cardDeps", "cardStatus", "cardRoute"]) $(id).hidden = true;
  $("cardAir").replaceChildren(el("p", "day-sum is-wait", tr("Tagesverlauf")));
  $("cardAir").hidden = false;
  card.hidden = false; placeCard(); document.body.classList.add("card-open");
  const j = await airJson(`/trace?hex=${hex}&paths=1`);
  if (seq !== s.seq || card.dataset.kind !== "tagesverlauf") return;
  // (nothing from the relay, its budget spent, or a relay from before without the day's ways)
  if (!j || j.unavailable || !Array.isArray(j.day)) {
    $("cardAir").replaceChildren(el("p", "air-today-none", tr("Tagesverlauf: gerade nicht abrufbar")));
    return;
  }
  // (where it was last: the trace's last place, else where the relay last saw it, as the search said)
  const sn = o.seen, seenLast = sn && Number.isFinite(sn.lat) && sn.seen ? { t: sn.seen, lat: sn.lat, lon: sn.lon, ground: !!sn.ground, near: sn.near || null } : null;
  s.legs = dayLegs(j); s.info = { ...s.info, last: j.last || seenLast };
  // (under way only while the trace is fresh or the map draws it in the air: a relay from before marked a trace that
  // ended in the air hours ago as under way)
  for (const l of s.legs) if (l.now && nowMs() / 1000 - (l.t1 || 0) > 1800 && !(a && a.ground === false)) l.now = false;
  // (the flight under way: its destination from the route the map knows, when the trace cannot know it yet)
  const rt = a?.route, live = s.legs.find((l) => l.now);
  if (live && !live.to && rt?.to && (!live.from || !rt.from || rt.from.icao === live.from.icao)) live.to = rt.to;
  const name = j.r || o.name || hex.toUpperCase();
  $("cardName").textContent = name; cardPlace.name = name;
  const kind = [a?.airline, typeName(j.desc, j.t, a?.model) || j.t].filter(Boolean).join(" · ");
  $("cardKind").textContent = [kind, tr("Tagesverlauf")].filter(Boolean).join(" · ");
  if (o.sel) s.sel = s.legs.findIndex((l) => !l.now && Math.abs((l.off || l.t0) - o.sel) < 120);
  dayCard(); dayDraw();
  requestAnimationFrame(() => dayFit(s.sel));
  // (parked, nothing today: the map shows where)
  const L = s.info.last;
  if (!s.legs.length && L) map.flyTo({ center: [L.lon, L.lat], zoom: Math.max(map.getZoom(), 12), duration: reduceMotion ? 0 : 1200, essential: true });
}
// a tap on one of the day's lines (the click handler asks before the blips): that flight, as from the list
function dayHit(point) {
  // (another card opened over it without closing it: the lines go, taps are the map's again)
  if (dayView().hex && ($("card").hidden || $("card").dataset.kind !== "tagesverlauf")) dayClear();
  if (!dayView().hex || !map.getLayer("air-day-lines")) return false;
  const f = map.queryRenderedFeatures([[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]], { layers: ["air-day-lines"] })[0];
  if (!f) return false;
  daySelect(f.properties.i);
  return true;
}
// an airport's card: its arrivals and departures as the relay saw them come down and go up (no timetable: the
// times are estimates, the callsign not always the flight number), every ten seconds for ten minutes
async function showAirBoard(place) {
  if (!AIR_BASE || !airOn()) return;
  const box = $("cardAir");
  let tz = "Europe/Vienna";
  const time = (sec) => new Date(sec * 1000).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit", timeZone: tz });
  const load = async () => {
    const j = await airJson(`/board?lat=${place.pos[1].toFixed(5)}&lon=${place.pos[0].toFixed(5)}`);
    if (cardPlace !== place) return;
    if (!j) { box.replaceChildren(el("div", "dep-none", tr("Flugdaten gerade nicht abrufbar."))); box.hidden = false; return; }
    if (!j.apt) { box.hidden = true; return; }
    tz = j.apt.tz || tz;
    const now = j.now, kids = [];
    // Norway's airports: Avinor's own times (planned, new, cancelled) with what the relay saw of each flight
    if (j.avinor && (j.avinor.arr.length || j.avinor.dep.length)) {
      for (const [rows, head] of [[j.avinor.arr, "Ankünfte"], [j.avinor.dep, "Abflüge"]]) {
        if (!rows.length) continue;
        kids.push(el("div", "deps-head", tr(head)));
        const grid = el("div", "air-board");
        for (const r of rows) {
          const moved = r.at && Math.abs(r.at - r.sched) >= 60 && r.st !== "C", done = r.st === "A" || r.st === "D" || r.seen === "landed" || r.seen === "departed";
          const t = el("span", "air-time" + (done ? " is-past" : ""));
          if (moved || r.st === "C") { t.classList.add("is-moved"); t.append(el("s", "", time(r.sched)), el("b", r.st === "C" ? "is-off" : "", r.st === "C" ? "–" : time(r.at))); }
          else t.textContent = time(r.sched);
          const st = r.st === "C" ? [tr("gestrichen"), " is-off"] : r.st === "A" || r.seen === "landed" ? [tr("gelandet"), " is-past"] : r.st === "D" || r.seen === "departed" ? [tr("gestartet"), " is-past"]
            : r.seen === "approach" ? [tr("im Anflug"), " is-soon"] : r.st === "E" ? [tr("neue Zeit"), " is-moved"] : [tr("planmäßig"), ""];
          const b = badge(r.flight, null);
          b.style.background = AIRLINE_BADGE(r.cs); b.style.color = air?.ink?.(AIRLINE_BADGE(r.cs)) || "#FFFFFF";
          grid.append(t, b, el("span", "air-place", airPlace(r.place)), el("span", "air-st" + st[1], st[0]));
        }
        kids.push(grid);
      }
      const p = el("p", "air-note", tr("Gelandet und gestartet aus den Positionen der Flugzeuge.") + " ");
      // (Avinor's terms: every page with its data says "Flydata fra Avinor", in those words, linked to avinor.no)
      p.append(Object.assign(el("a", "", "Flydata fra Avinor"), { href: /^https?:\/\//.test(j.avinor.credit.href || "") ? j.avinor.credit.href : "#", target: "_blank", rel: "noopener" }));
      kids.push(p, airCredit(air?.sources()));
      box.replaceChildren(...kids);
      box.hidden = false;
      return;
    }
    for (const [rows, head, none] of [[j.arr, "Ankünfte", "Herkunft offen"], [j.dep, "Abflüge", "Ziel offen"]]) {
      if (!rows.length) continue;
      kids.push(el("div", "deps-head", tr(head)));
      const grid = el("div", "air-board");
      for (const r of rows) {
        const past = r.st === "landed" || (r.st === "departed" && now - r.time > 600);
        const st = r.st === "approach" ? tr("in {n} min", { n: Math.max(1, Math.round((r.time - now) / 60)) })
          : r.st === "taxi" ? tr("rollt") : r.st === "landed" ? tr("gelandet")
          : now - r.time <= 600 ? tr("vor {n} min", { n: Math.max(1, Math.round((now - r.time) / 60)) }) : tr("gestartet");
        const cells = [el("span", "air-time" + (past ? " is-past" : ""), time(r.time)),
          badge(r.cs || r.hex.toUpperCase(), null), el("span", "air-place" + (r.place ? "" : " is-none"), r.place ? airPlace(r.place) : tr(none)),
          el("span", "air-st" + (past ? " is-past" : r.st === "taxi" ? "" : " is-soon"), st)];
        cells[1].style.background = AIRLINE_BADGE(r.cs); cells[1].style.color = air?.ink?.(AIRLINE_BADGE(r.cs)) || "#FFFFFF";
        // one still in the air or on the field: a tap goes to it and opens its card
        if (air?.get(r.hex)) for (const c of cells) { c.classList.add("is-link"); c.addEventListener("click", () => { const s = air.get(r.hex); if (!s) return; map.easeTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 11), duration: reduceMotion ? 0 : 900 }); showAircraft(r.hex); }); }
        grid.append(...cells);
      }
      kids.push(grid);
    }
    if (!kids.length) kids.push(el("div", "dep-none", tr("Gerade keine Flüge in der Nähe.")));
    kids.push(el("p", "air-note", tr("Aus den Positionen der Flugzeuge berechnet, kein Flugplan: Zeiten sind geschätzt, Rufzeichen sind nicht immer die Flugnummer.")));
    kids.push(airCredit(air?.sources()));
    box.replaceChildren(...kids);
    box.hidden = false;
  };
  await load();
  if (cardPlace !== place) return;
  clearInterval(airTimer);
  const until = Date.now() + 600000;
  airTimer = setInterval(() => { if (Date.now() > until || cardPlace !== place) { clearInterval(airTimer); return; } if (!document.hidden) load(); }, 10000);
}
// a badge's colour for a callsign on the board (the same as over the map, see aircraft.mjs)
const AIRLINE_BADGE = (cs) => (air?.colour?.(cs)) || "#556479";
let ubahnTracks = null;
// the tracks drawn so far, on a grid of about 7 by 11 m, and the stretches of a line that are not near one of them
const trackGrid = new Set(), TG = 0.0001, TKX = 111320 * Math.cos(48.2 * Math.PI / 180), TKY = 110540;
const along3 = (g, fn) => {
  for (let i = 1; i < g.length; i++) {
    const [ax, ay] = g[i - 1], [bx, by] = g[i], n = Math.max(1, Math.ceil(Math.hypot((bx - ax) * TKX, (by - ay) * TKY) / 3));
    for (let t = i === 1 ? 0 : 1; t <= n; t++) fn(ax + ((bx - ax) * t) / n, ay + ((by - ay) * t) / n);
  }
};
const markTrack = (g) => along3(g, (x, y) => trackGrid.add(Math.floor(x / TG) + ":" + Math.floor(y / TG)));
const nearTrack = (x, y) => {
  const cx = Math.floor(x / TG), cy = Math.floor(y / TG);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (trackGrid.has(cx + dx + ":" + (cy + dy))) return true;
  return false;
};
const ownStretches = (g) => {
  const runs = [];
  let run = [], prev = null;
  // (each stretch begins and ends at the point where it leaves and joins a drawn track, so it meets it)
  along3(g, (x, y) => {
    if (nearTrack(x, y)) { if (run.length) { run.push([x, y]); if (run.length >= 5) runs.push(run); } run = []; }
    else { if (!run.length && prev) run.push(prev); run.push([x, y]); }
    prev = [x, y];
  });
  if (run.length >= 4) runs.push(run);
  runs.forEach(markTrack);
  return runs;
};
async function ubahnFromTracks(T) {
  trackGrid.clear();
  const own = new Map();
  for (const p of T.patterns) {
    const r = T.routes[p.r];
    if (String(r[1]) !== "1" || !p.m) continue;
    (own.get(r[0]) || own.set(r[0], []).get(r[0])).push(p);
  }
  if (!own.size) return;
  const net = await fetch(`/data/wien/lines.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const colourOf = (ref) => net?.features.find((f) => f.properties.ref === ref)?.properties.colour || lineColour(ref) || "#6B7A90";
  const features = (net?.features || []).filter((f) => !own.has(f.properties.ref));
  for (const [ref, ps] of own) {
    // the longest course each way, and any other that reaches where those do not (a branch, a short turn's siding)
    ps.sort((a, b) => b.s.length - a.s.length);
    const pick = [ps[0]], ends = (p) => [p.s[0], p.s[p.s.length - 1]];
    const back = ps.find((p) => ends(p)[0] !== ends(ps[0])[0] && ends(p)[1] !== ends(ps[0])[1]);
    if (back) pick.push(back);
    const stops = new Set(pick.flatMap((p) => p.s)), main = pick.length;
    for (const p of ps) if (!pick.includes(p) && p.s.some((st) => !stops.has(st))) { pick.push(p); p.s.forEach((st) => stops.add(st)); }
    // cut where it goes underground (in a tunnel the track's bed is darker). The longest course each way is drawn
    // whole; another only where it runs on a track of its own (a branch, a siding): drawn twice on one track, its
    // sleepers would lie over each other out of step
    pick.forEach((p, n) => {
      for (const [g, og, high] of vehicles?.pieces(T.patterns.indexOf(p)) || [[p.g, false, false]]) {
        const runs = n < main ? [g] : ownStretches(g);
        for (const r of runs) features.push({ type: "Feature", properties: { ref, colour: colourOf(ref), og: og ? 1 : 0, via: high ? 1 : 0 }, geometry: { type: "LineString", coordinates: r } });
      }
      if (n === main - 1 || (main === 1 && n === 0)) for (const f of features) if (f.properties.ref === ref) markTrack(f.geometry.coordinates);
    });
  }
  ubahnTracks = { type: "FeatureCollection", features };
  // the trams' rails above ground: every track once (where lines share one, the first draws it), in steps of 6 m.
  // A track counts as drawn only where one runs within 3 m in the same direction: the other direction's track a
  // few metres beside it is a track of its own
  {
    const RG = 0.00004, railGrid = new Map();
    // A stretch of its own begins and ends at the switch where it leaves or joins a drawn track: from where it is
    // 3 m off, it reaches back (and ahead) along its own course while that comes nearer the drawn track, at most
    // 24 m, and meets it there. So the rails of a junction's curve, a turnout and a crossover run into the track
    // they leave instead of ending 3 m beside it. A short stretch is kept when it links tracks that run different
    // ways (the curve of a junction, often under 15 m where it is more than 3 m from both); a short one between
    // tracks running the same way is the same track drawn a little apart by another line, and is left out
    const ownRails = (g) => {
      const pts = [];
      along3(g, (x, y) => pts.push([x, y]));
      const n = pts.length, near = new Uint8Array(n), dir = [];
      // a drawn point in the same direction within 3 m (all: the nearest, with the distance across the drawn track,
      // which does not jump with where the two courses' points lie along it, and the foot of the point on that track)
      const nearest = (i, all) => {
        const [x, y] = pts[i], [hx, hy] = dir[i], cx = Math.floor(x / RG), cy = Math.floor(y / RG);
        let best = 3, at = null;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
          for (const o of railGrid.get(cx + dx + ":" + (cy + dy)) || []) {
            const d = Math.hypot((o[0] - x) * TKX, (o[1] - y) * TKY);
            if (d < best && o[2] * hx + o[3] * hy > 0.8) { best = d; at = o; if (!all) return [d, o]; }
          }
        if (!at) return [3, null];
        const mx = (x - at[0]) * TKX, my = (y - at[1]) * TKY, s = mx * at[2] + my * at[3];
        return [Math.abs(mx * at[3] - my * at[2]), [at[0] + (s * at[2]) / TKX, at[1] + (s * at[3]) / TKY, at[2], at[3]]];
      };
      for (let i = 0; i < n; i++) {
        const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n - 1, i + 1)];
        const hx = (bx - ax) * TKX, hy = (by - ay) * TKY, hl = Math.hypot(hx, hy) || 1;
        dir.push([hx / hl, hy / hl]);
      }
      for (let i = 0; i < n; i++) near[i] = nearest(i, false)[1] ? 1 : 0;
      // (a track of its own that comes within 3 m of a drawn one for a point or three without running on it, a
      // metre or more beside it all the way, stays a track of its own: split there, both halves bent onto the
      // drawn track made a notch)
      for (let i = 1; i < n - 1; i++) {
        if (!near[i] || near[i - 1]) continue;
        let j = i;
        while (j + 1 < n && near[j + 1]) j++;
        if (j < n - 1 && j - i < 3) { let on = false; for (let k = i; k <= j && !on; k++) on = nearest(k, true)[0] < 1; if (!on) near.fill(0, i, j + 1); }
        i = j;
      }
      const runs = [];
      for (let i = 0; i < n; i++) {
        if (near[i]) continue;
        let j = i;
        while (j + 1 < n && !near[j + 1]) j++;
        const q = (k) => [pts[k][0], pts[k][1], dir[k][0], dir[k][1]];
        const run = [];
        for (let k = i; k <= j; k++) run.push(q(k));
        // reach to the drawn track at either end (onto: that track's direction there)
        const onto = [];
        for (const [from, step] of [[i, -1], [j, 1]]) {
          let k = from + step, [d, at] = k >= 0 && k < n ? nearest(k, true) : [3, null];
          if (!at) continue;
          const ext = [];
          for (let m = 0; m < 8; m++) {
            ext.push([q(k), at]);
            const k2 = k + step;
            if (d < 0.25 || k2 < 0 || k2 >= n) break;
            const [d2, at2] = nearest(k2, true);
            if (!at2 || !near[k2] || d2 > d + 0.05) break;
            k = k2; d = d2; at = at2;
          }
          // (still beside it: the reach bends across onto the drawn track, a little more at each point, so it
          // meets it without a kink)
          if (d >= 0.25) ext.forEach(([p, f], e) => { const t = (e + 1) / ext.length; p[0] += (f[0] - p[0]) * t; p[1] += (f[1] - p[1]) * t; });
          for (const [p] of ext) step < 0 ? run.unshift(p) : run.push(p);
          onto.push(at);
        }
        const [a, b] = onto;
        if (run.length >= 2 && (j - i >= 4 || !a || !b || a[2] * b[2] + a[3] * b[3] < 0.9)) runs.push(run);
        i = j;
      }
      for (const r of runs) for (const q of r) { const k = Math.floor(q[0] / RG) + ":" + Math.floor(q[1] / RG); (railGrid.get(k) || railGrid.set(k, []).get(k)).push(q); }
      return runs.map((r) => r.map((q) => [q[0], q[1]]));
    };
    const byLine = new Map(), rails = [];
    for (const p of T.patterns) { const r = T.routes[p.r]; if (String(r[1]) === "0" && p.m) (byLine.get(r[0]) || byLine.set(r[0], []).get(r[0])).push(p); }
    for (const ps of [...byLine.values()].sort((a, b) => b.reduce((n, p) => n + p.t.length, 0) - a.reduce((n, p) => n + p.t.length, 0))) {
      ps.sort((a, b) => b.s.length - a.s.length);
      for (const p of ps) for (const [g, og] of vehicles?.pieces(T.patterns.indexOf(p)) || [[p.g, true]]) {
        if (!og) continue;
        for (const run of ownRails(g)) rails.push(run.filter((_, i) => i % 2 === 0 || i === run.length - 1));
      }
    }
    // (all of them one feature: they carry nothing of their own, and the map tiles one feature for less than hundreds)
    map.getSource("bim")?.setData({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: rails } });
    bimRails = rails.length > 0; boden?.trams(); nearRails?.then((r) => r?.refresh());
    // (a ride that went into the cab before the tracks were there, from a shared link: its rails now)
    if (riding?.ego || riding?.side) railsNear(true);
  }

  if ((AC || CITY)?.slug === "wien") map.getSource("ubahn")?.setData(ubahnTracks);
}
// what the Wiener Linien say about the tapped vehicle: asked at the stop ahead, the departure of its line nearest to its
// time there by the timetable. Shown as a line under the title: air-conditioned, low-floor, ramp, and how late it runs
let rblList = null;
async function vehicleLive(v, next) {
  $("cardStatus").hidden = true;
  if (!next || !inWien(next.pos)) return;
  rblList ??= fetch(`/data/wien/rbl.json?v=${DV}`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const ids = (await rblList)[next.id];
  if (!ids?.length) return;
  const list = await liveJson(`fahrzeug?rbl=${ids.join(",")}`, 20000);
  if (!list || cardPlace?.name !== v.line) return;
  // a live vehicle's time at its next stop is the real one, a timetable vehicle's the planned one
  const { sec } = viennaClock(), dayStart = nowMs() - sec * 1000, at = dayStart + next.sec * 1000;
  let best = null, bd = 5 * 60000;
  for (const d of list) {
    if (d.line !== v.line || !d.planned) continue;
    const diff = Math.abs(Date.parse(v.live ? d.real || d.planned : d.planned) - at);
    if (diff < bd) { bd = diff; best = d; }
  }
  if (!best) return;
  const late = best.real ? Math.round((Date.parse(best.real) - Date.parse(best.planned)) / 60000) : null;
  // a vehicle drawn by the timetable is moved to where it really is
  // (where it is drawn comes from the readings, measured against the map's own timetable; this is only the line under the title)
  const lateSec = best.real ? Math.round((Date.parse(best.real) - Date.parse(best.planned)) / 1000) : null;
  const bits = [];
  if (late !== null) bits.push(late >= 2 ? tr("{n} min später", { n: late }) : late <= -2 ? tr("{n} min früher", { n: -late }) : tr("pünktlich"));
  if (best.cooling) bits.push(tr("klimatisiert"));
  if (best.lowFloor) bits.push(tr("Niederflur"));
  if (best.ramp) bits.push(tr("Rampe"));
  if (best.jam) bits.push(tr("im Stau"));
  if (!bits.length) return lateSec;
  const st = $("cardStatus");
  st.hidden = false; st.dataset.open = String(late === null || late < 2);
  st.replaceChildren(...bits.map((b, i) => Object.assign(document.createElement("span"), { className: "chip" + (i === 0 && late !== null ? (late >= 2 ? " is-late" : " is-ok") : ""), textContent: b })));
  return lateSec;
}
// a tapped vehicle: its line and direction, the stops still ahead with their times by the timetable, its course on the map
// one station of a vehicle's course marked on the map: a pink dot with a ring that pulses out from it (a page element
// with a CSS animation, so the map does not redraw for it)
let stopMark = null;
function markStop(pos) {
  if (!pos) { stopMark?.remove(); return; }
  if (!stopMark) {
    const el = document.createElement("div");
    el.className = "stop-mark"; el.innerHTML = "<i></i><b></b>";
    stopMark = new maplibregl.Marker({ element: el, anchor: "center", subpixelPositioning: true });
  }
  stopMark.setLngLat(pos).addTo(map);
}
let shownVehicle = null;   // the vehicle whose card is open (riding along takes it over when the vehicle turns)
let stopTapAt = 0;         // when a finger last picked a stop to get off at (its click after it does nothing)
let cardRedraw = null;     // draws that card's list again at once (the apps: the stop to get off at was chosen)
function showVehicle(v) {
  closeCard();
  shownVehicle = v;
  const card = $("card");
  card.dataset.kind = "fahrzeug"; selMark(null);
  cardPlace = { pos: v.pos, name: v.line };
  $("cardIcon").src = svgUrl(iconSvg(CATS.find((c) => c.key === (v.kind === "metro" ? "ubahn" : v.kind === "rail" ? "bahnhof" : "tram")) || CATS[0]));
  // the line's badge in the icon's place, large; beside it "towards" small over the destination, then the kind
  $("cardIcon").hidden = true;
  const head = card.querySelector(".card-head"), big = badge(v.line, v.colour);
  big.classList.add("card-badge");
  head.insertBefore(big, head.querySelector(".card-title"));
  const [pre, post] = tr("Richtung {to}", { to: "\u0000" }).split("\u0000");
  $("cardName").replaceChildren(Object.assign(document.createElement("small"), { className: "card-to", textContent: (pre || post || "").trim() }), document.createTextNode(v.towards));
  const kindName = { metro: "U-Bahn", tram: "Straßenbahn", rail: "Zug", bus: "Bus" }[v.kind] || "";
  // (a train of the ÖBB timetable: its number and type, and that it is drawn by the timetable, not live)
  const veh = vehOf(v.key), train = v.train;
  for (const id of ["cardStatus", "cardHours", "cardAddr", "cardWeb", "cardPhone", "cardLines", "cardCuisine", "cardAccess", "cardSrc"]) $(id).hidden = true;
  $("cardRoute").hidden = true;
  // the course as a line in the line's colour: the last two stops behind it faint, the next one marked, then every
  // stop still ahead, the time on the right; at the end of the line it says so. It runs on with the vehicle: every
  // few seconds the stop it passed, its times (a live vehicle's from its real place) and whether it is live
  const offs = v.stops.map((x) => x.sec - v.t0);
  let shown = "", asked = -1, liveLate = 0;
  const draw = (st) => {
    $("cardKind").hidden = false;
    // (a train with real time from the train relay: its live position, or how late it runs, and whose reading it is)
    const rt = train && st.wl != null ? trains?.rtOf?.(v.key) : null;
    const rtText = rt && (rt.live ? tr("Live-Position") : Math.round(st.wl / 60) >= 2 ? tr("{n} min später", { n: Math.round(st.wl / 60) }) : tr("pünktlich"));
    $("cardKind").textContent = (train ? [train.num, train.type, rt ? rtText + " · " + rt.credit : tr("Nach Fahrplan, nicht live")] : [tr(kindName), tr(st.live ? "Live-Position" : "Nach Fahrplan")]).filter(Boolean).join(" · ");
    // a stop twice in a row (the last one's two platforms at a loop) is shown once
    // the times as the vehicle really runs; when it runs late, the timetable's time beside them, struck through
    // late as the Wiener Linien count it (the same as the line under the title), known from the reading at once
    const lateSec = st.wl ?? ((st.live && liveLate) || 0);
    // (from two minutes on, as the Wiener Linien call anything less on time)
    const stops = v.stops.map((x, i) => ({ ...x, i, sec: st.t0 + offs[i], plan: Math.abs(lateSec) >= 120 ? st.t0 + offs[i] - lateSec : null, past: i <= st.k })).filter((x, i, all) => all[i + 1]?.name !== x.name);
    const ahead = stops.filter((x) => !x.past), behind = stops.filter((x) => x.past).slice(-2);
    // in the apps, while the app rides along with this vehicle: the stop to get off at is chosen in the list
    const choosing = appRideFor(v);
    const sig = [st.live, lateSec, choosing && `${appRide.exit}/${appRide.every}`, ...behind, ...ahead].map((x) => (typeof x === "object" ? x.name + hhmm(x.sec) : x)).join("|");
    if (sig !== shown) {
      shown = sig;
      const row = (x, cls) => {
        const r = document.createElement("div"); r.className = "stop " + cls;
        // pointed at in the list with a mouse: the station marked on the map; clicked: the map goes there. (Only a
        // mouse: on an iPhone a marker added by the hover a tap first makes ate that tap's click, so a stop's name
        // took two taps)
        r.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") markStop(x.pos); });
        r.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") markStop(null); });
        const exit = choosing && !x.past && appRide.exit === x.i;
        if (choosing && !x.past) {
          // (a tap anywhere on the row, its dot, name or time, picks it as the stop to get off at, a second tap takes
          // the choice back. A finger's tap is taken as it lifts, within 10 px and 600 ms, so a sheet that moved a
          // pixel under it, or a click the phone never sends, loses no tap; its click after it then does nothing)
          r.classList.add("is-choice"); r.tabIndex = 0; r.setAttribute("role", "button"); r.setAttribute("aria-pressed", String(exit));
          let down = null;
          const pick = () => setRideExit(exit ? null : x.i);
          r.addEventListener("pointerdown", (e) => { down = e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
          r.addEventListener("pointerup", (e) => {
            const d = down; down = null;
            if (!d || d.id !== e.pointerId || performance.now() - d.t > 600 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return;
            stopTapAt = performance.now(); pick();
          });
          r.addEventListener("pointercancel", () => { down = null; });
          // (the list is drawn anew by the pick: the click that follows the tap, wherever it lands, is the same tap)
          r.addEventListener("click", () => { if (performance.now() - stopTapAt > 800) pick(); });
          r.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
        } else r.addEventListener("click", () => { stopFollow(); if (riding) stopRide(); map.easeTo({ center: x.pos, zoom: Math.max(map.getZoom(), 15.5), duration: reduceMotion ? 0 : 700 }); });
        if (exit) r.classList.add("is-exit");
        r.append(Object.assign(document.createElement("span"), { className: "stop-dot" }),
          Object.assign(document.createElement("span"), { className: "stop-name", textContent: x.name }));
        if (exit) r.append(Object.assign(document.createElement("span"), { className: "stop-exit", textContent: tr("Hier aussteigen") }));
        r.append(Object.assign(document.createElement("span"), { className: "stop-time" + (x.plan != null ? (x.sec > x.plan ? " is-late" : " is-early") : ""), textContent: hhmm(x.sec) }));
        if (x.plan != null && hhmm(x.plan) !== hhmm(x.sec)) r.lastChild.prepend(Object.assign(document.createElement("s"), { className: "stop-plan", textContent: hhmm(x.plan) }));
        return r;
      };
      const list = document.createElement("div"); list.className = "stops"; list.style.setProperty("--lc", v.colour);
      list.append(...behind.map((x) => row(x, "is-past")), ...ahead.map((x, i) => row(x, i === 0 ? "is-next" : "")));
      const notes = [];
      // (a train running in two portions, coupled for part of the way, see scripts/rail.py coupled: where they part,
      // said until it has left there; where they join, always)
      for (const [kind, a, b, at] of (train?.parts || []).slice(0, 2)) {
        const si = v.stops.findIndex((x) => x.name === at);
        if (kind === "s" && si >= 0 && si < st.k) continue;
        notes.push(Object.assign(document.createElement("p"), { className: "stop-parts",
          textContent: tr(kind === "s" ? "Teil nach {a} und Teil nach {b}, Trennung in {at}" : "Teil aus {a} und Teil aus {b}, vereint in {at}", { a, b, at }) }));
      }
      // (a train going on abroad has no terminus here: its last stop in Austria, or one past the border, is not its end)
      if (ahead.length <= 1 && !v.beyond) notes.push(Object.assign(document.createElement("p"), { className: "stop-end", textContent: tr("Endstation {stop}", { stop: v.towards }) }));
      else {
        // (the terminus and its arrival always in view at the top, also when the list is long and the card half open;
        // not for one going on abroad, whose end is not in this timetable)
        const end = stops[stops.length - 1];
        if (!v.beyond && end && !end.past) notes.push(Object.assign(document.createElement("p"), { className: "stop-end", textContent: tr("Endstation {stop}", { stop: end.name }) + " · " + hhmm(end.sec) }));
        if (choosing) notes.push(Object.assign(document.createElement("p"), { className: "ride-hint", textContent: tr("Wo steigst du aus? Tippe auf deine Haltestelle.") }));
      }
      // (a train: whose timetable it is, as its licence asks)
      const src = [];
      if (train && trains) {
        // (each timetable it comes from: a train running through two countries is in two feeds)
        const p = Object.assign(document.createElement("p"), { className: "stop-src" });
        const [pre, post] = tr("Fahrplan: {source}", { source: "\u0000" }).split("\u0000");
        // (an address from the timetables' index: http(s) only, as for a place's website)
        const link = (href, text) => Object.assign(document.createElement("a"), { href: /^https?:\/\//.test(href || "") ? href : "#", target: "_blank", rel: "noopener", textContent: text });
        const parts = (train.src || [0]).map((i) => trains.sources[i]).filter(Boolean).flatMap((s, i) => [...(i ? ["; "] : []), link(s.source, s.credit), ", ", link(s.licence_url, s.licence)]);
        p.append(pre, ...parts, post || "");
        src.push(p);
        // (its timetable has ended and the next is not out yet: the last one's week runs on, and the card says so)
        const week = trains.staleOf?.(train.src);
        if (week) {
          const date = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
            .format(new Date(Date.UTC(+week.slice(0, 4), +week.slice(4, 6) - 1, +week.slice(6, 8))));
          src.push(Object.assign(document.createElement("p"), { className: "stop-src", textContent: tr("Fahrplan vom {date}, der neue ist noch nicht veröffentlicht", { date }) }));
        }
      }
      src.push(Object.assign(document.createElement("p"), { className: "stop-src", textContent: tr("Zeiten ohne Gewähr.") }));
      $("cardDeps").replaceChildren(...notes, list, ...src, ...(choosing ? [rideEverySwitch()] : []));
    }
    if (choosing) appRideTimes(v, st);
    // the Wiener Linien's word on it (late, air-conditioned, low-floor), asked again at each next stop
    if (ahead[0] && st.k !== asked && !train) { asked = st.k; vehicleLive({ ...v, live: st.live }, st.late ? { ...ahead[0], sec: ahead[0].sec - st.late } : ahead[0]).then((sec) => { if (sec != null) { liveLate = sec; shown = ""; } }); }
  };
  draw(veh?.state(v.key) || { k: v.k, t0: v.t0, live: v.live });
  cardRedraw = () => { shown = ""; draw(veh?.state(v.key) || { k: v.k, t0: v.t0, live: v.live }); };
  $("cardDeps").hidden = false;
  $("cardRide").hidden = !veh?.ride;
  $("cardRide").textContent = tr(appRideFor(v) ? "Fahrt beenden" : "Mitfahren");
  // (in the apps the button ends the announcements too; a drag only ends the camera's ride)
  $("cardRide").onclick = () => { if (appRideFor(v)) { appRideEnd(); if (riding) stopRide(); return; } riding ? stopRide() : startRide(v); };
  card.hidden = false;
  placeCard();
  renderSave();
  document.body.classList.add("card-open");
  queueMicrotask(camLimits);
  followButton();
  veh?.follow(v.key);
  // the network's own line of this U-Bahn steps aside while its train is shown: one line, the train's, not two side by side
  if (map.getLayer("ubahn")) map.setFilter("ubahn", v.kind === "metro" ? ["!=", ["get", "ref"], v.line] : null);
  depTimer = setInterval(() => {
    const st = veh?.state(v.key);
    if (st && $("card").dataset.kind === "fahrzeug") draw(st);
    // turned at its terminus: the card goes on with the trip it became (unless following or riding takes care of it)
    else if (!st && $("card").dataset.kind === "fahrzeug" && !following && !riding) { const next = veh?.turnedInto?.(v.key); if (next != null) veh.open(next); }
  }, 2000);
  const src = map.getSource("veh-route");
  const data = { type: "Feature", geometry: { type: "LineString", coordinates: v.shape }, properties: { c: v.colour } };
  // its stations as white dots along the line, ringed in the line's colour
  const stops = { type: "FeatureCollection", features: v.stops.map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: x.pos }, properties: { c: v.colour, name: x.name, t: hhmm(x.sec) } })) };
  if (src) { src.setData(data); map.getSource("veh-stops")?.setData(stops); }
  else {
    map.addSource("veh-route", { type: "geojson", data });
    map.addLayer({ id: "veh-route", type: "line", source: "veh-route", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["get", "c"], "line-width": ["interpolate", ["linear"], ["zoom"], 12, 3, 17, 8], "line-opacity": 0.75 } },
      // on the street under the houses, so a house in front hides it in 3D; under the U-Bahn's viaducts too (added
      // after them it was drawn over their deck, a line in the train's colour down the middle of the driver's view)
      map.getLayer("viadukt") ? "viadukt" : map.getLayer("haus-3d") ? "haus-3d" : map.getLayer("vehicles") ? "vehicles" : map.getLayer("trains") ? "trains" : undefined);
    map.addSource("veh-stops", { type: "geojson", data: stops });
    map.addLayer({ id: "veh-stops", type: "circle", source: "veh-stops",
      paint: { "circle-color": "#FFFFFF", "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 3.5, 14, 4.5, 17, 7], "circle-stroke-color": ["get", "c"],
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 12, 2, 17, 3.5], "circle-pitch-alignment": "map" } },
      // above the places' icons (the stations must show), below the vehicles' badges
      map.getLayer("vehicles-badges") ? "vehicles-badges" : map.getLayer("trains-badges") ? "trains-badges" : undefined);
  }
}

// from a station's departures to the vehicle: the map flies to where it is now, its card opens once it is drawn
// there (its real time may still be asked for: tried for ten seconds), and the map follows it from then on
function goToVehicle(line, towards, pos) {
  const hit = vehicles?.nextAt(line, towards, pos);
  if (new URLSearchParams(location.search).has("test")) window.__lastGo = { line, towards, pos, hit };
  if (!hit) { flash(tr("Gerade keine Abfahrten.")); return; }
  // drawn from now on (by the timetable until its real time comes), the map with it from the first moment
  vehicles.want(hit.key);
  map.easeTo({ center: [hit.x, hit.y], zoom: Math.max(map.getZoom(), 16.4), duration: reduceMotion ? 0 : 900 });
  // (one still to leave is drawn from two minutes before it does: waited for until then, unless another card is
  // opened or the map is dragged meanwhile)
  const seq = ++goSeq;
  const until = Date.now() + 15000 + Math.max(0, Math.min(900, (hit.leaves || 0) - 120)) * 1000;
  const tryOpen = () => { if (seq !== goSeq) return; if (vehicles.open(hit.key)) { followVehicle(hit.key); return; } if (Date.now() < until) setTimeout(tryOpen, 300); };
  setTimeout(tryOpen, reduceMotion ? 50 : 950);
}
// following a vehicle: it stays in the middle of the map (zoom and direction as you set them) until the map is
// dragged, its card closed or another opened; on the phone in the middle of the map above the card
let following = null;
// on a phone the card covers the lower part of the map: how much, as the camera's bottom padding. Measured from the
// card's place: while a finger moves it the place it had (the sheet's _sheetTop; a card pulled below the screen gave a
// negative padding, MapLibre's camera broke on it and the map stood still), while it glides where it is on screen,
// so a followed vehicle moves with it; never below 0 or above 60 % of the screen
function cardPad() {
  const card = $("card");
  if (card.hidden || innerWidth > 640 || document.body.classList.contains("view-only")) return 0;
  const top = card._sheetTop ?? card.getBoundingClientRect().top;
  return Math.max(0, Math.round(Math.min(innerHeight * 0.6, innerHeight - top)));
}
// the room the card leaves on a computer: a card over the middle of the map (moved there, or a narrow window) pushes the
// followed vehicle into the free part on its left
function deskPad() {
  const card = $("card");
  if (card.hidden || innerWidth <= 640 || document.body.classList.contains("view-only")) return 0;
  const box = map.getContainer().getBoundingClientRect(), r = card.getBoundingClientRect();
  if (r.left > box.left + box.width / 2 + 40 || r.right < box.left + box.width / 2) return 0;
  return Math.max(0, Math.round(Math.min(box.width * 0.6, box.right - r.left + 16)));
}
// the part of the map an open card leaves free, as the camera's padding on all four sides: on a phone above the card
// (cardPad; rest: where the sheet comes to rest, not where its glide in is now), on a computer beside it (on its side
// with more room, wherever it was put), and off the bar at the top and the buttons down the side (a column taller than 40 % of the free
// height is a side, anything else near the top a band). Never so much that less than 140 px stay free either way.
// bare: only the bar and the buttons, without the card
function cardRoom(rest = false, bare = false) {
  const room = { top: 0, bottom: 0, left: 0, right: 0 }, card = $("card");
  if (card.hidden || document.body.classList.contains("view-only")) return room;
  const box = map.getContainer().getBoundingClientRect(), W = box.width, H = box.height;
  const seen = (el) => { const r = el && !el.hidden ? el.getBoundingClientRect() : null; return r && r.width > 0 && r.height > 0 ? r : null; };
  const r = bare ? null : seen(card);
  if (innerWidth <= 640 && !bare) {
    if (rest && r && card._sheetTop == null) {
      const m = /\S+\s+(-?[\d.]+)px/.exec(getComputedStyle(card).translate || ""), k = r.height / (card.offsetHeight || 1) || 1;
      room.bottom = Math.max(0, Math.round(Math.min(innerHeight * 0.65, innerHeight - (r.top - (m ? +m[1] : 0) * k) + 16)));
    } else room.bottom = cardPad();
  }
  const top = box.top, bottom = box.bottom - room.bottom;
  for (const el of [$("legend"), document.querySelector(".controls"), $("wanted")]) {
    const q = seen(el);
    if (!q) continue;
    if (Math.min(q.bottom, bottom) - Math.max(q.top, top) > 0.4 * (bottom - top)) {
      if (q.left + q.width / 2 < box.left + W / 2) room.left = Math.max(room.left, q.right - box.left + 8); else room.right = Math.max(room.right, box.right - q.left + 8);
    } else if (q.top - top < 80) room.top = Math.max(room.top, q.bottom - top + 8);
  }
  // on a computer: a bottom-centred place card leaves the whole upper map free (pad bottom, not 800 px on one side);
  // a side-docked card (vehicle, station, or dragged aside) leaves the opposite side free
  if (innerWidth > 640 && r) {
    const bottomCentred = r.top > box.top + H * 0.35 && r.bottom > box.bottom - 90 && Math.abs((r.left + r.right) / 2 - (box.left + W / 2)) < W * 0.22;
    if (bottomCentred) room.bottom = Math.max(room.bottom, box.bottom - r.top + 24);
    else if (r.left - box.left - room.left >= box.right - room.right - r.right) room.right = Math.max(room.right, box.right - r.left + 16);
    else room.left = Math.max(room.left, r.right - box.left + 16);
  }
  for (const [a, b, size] of [["left", "right", W], ["top", "bottom", H]]) {
    const over = room[a] + room[b] - Math.max(0, size - 140);
    if (over > 0) { const s = Math.max(0, 1 - over / (room[a] + room[b])); room[a] *= s; room[b] *= s; }
    room[a] = Math.round(room[a]); room[b] = Math.round(room[b]);
  }
  return room;
}
// a tap on the map that opened a card (see the map's click): the thing tapped eases to the middle of what the card
// leaves free, in one move, zoom, tilt and turn as they are. An aircraft (where it is drawn, the line of sight to its
// height as following has it, and where it will be when the move ends) or a vehicle always; a place only when the card
// or the buttons hide it. The padding stays while the card is open (Folgen goes on from it, see followStep) and follows
// the card once when it comes to rest at another height (cardCamCheck); closing the card puts back the one from before
// (followPad). Nothing while following, riding along, flying along or navigating. Its state on the function itself
// (on: the padding is the card's), closeCard may run before this line
// (centre: the place always to the middle of the free part, also when it is in view already: a row of "In der Nähe")
function cardTapCam(centre = false) {
  const card = $("card");
  if (card.hidden || following || riding || flying || nav.on) return;
  const kind = card.dataset.kind, ms = reduceMotion ? 0 : 500;
  let at = null, h = 0;
  if (kind === "flugzeug") {
    const P = air?.poseNow?.($("cardFollow").dataset.hex, performance.now());
    if (P && Number.isFinite(P.lat)) {
      const R = Math.PI / 180, d = (P.v || 0) * (ms / 1000);
      at = [P.lon + (Math.sin(P.hdg * R) * d) / (111320 * Math.cos(P.lat * R)), P.lat + (Math.cos(P.hdg * R) * d) / 111320]; h = Math.max(0, P.drawnH || 0);
    } else at = cardPlace?.pos;
  } else if (kind === "fahrzeug") at = (shownVehicle && vehOf(shownVehicle.key)?.where(shownVehicle.key)) || shownVehicle?.pos;
  else at = cardPlace?.pos;
  if (!at) return;
  // on desktop when the card opened directly beside the clicked blip (default, no saved custom position): keep the
  // camera completely still if the blip and its card already sit cleanly in the unobstructed map area; only pan when
  // opened from a list (centre) or when the blip sits under the legend/buttons/card
  if (cardDesk.matches && card.classList.contains("near-blip") && !centre) {
    const box = map.getContainer().getBoundingClientRect(), pt = map.project(at), cr = card.getBoundingClientRect();
    const { minX, maxX, minY, maxY } = deskBounds(box);
    const inView = pt.x >= minX + 16 && pt.x <= maxX - 16 && pt.y >= minY + 16 && pt.y <= maxY - 16;
    const clearOfCard = pt.x < cr.left - box.left - 12 || pt.x > cr.right - box.left + 12 || pt.y < cr.top - box.top - 12 || pt.y > cr.bottom - box.top + 12;
    if (inView && clearOfCard) return;
  }
  const room = cardRoom(true);
  // always ease the tapped blip cleanly into the middle of the unobstructed map area, so it never lands behind or
  // right against the card edge (and cardCamCheck keeps it centred as async details grow the card)
  followPad ??= map.getPadding();
  cardTapCam.on = true;
  map.easeTo({ center: followSight(at[0], at[1], h, map.getPitch(), map.getBearing()), padding: room, duration: ms });
  if (cardDesk.matches && card.classList.contains("near-blip")) {
    map.once("moveend", () => { if (!$("card").hidden && $("card").classList.contains("near-blip")) placeCard(); });
  }
}
// the card come to rest at another height (another snap, content that changed its size, a card put elsewhere on a
// computer, the window resized): the padding eases to the new room once, keeping the middle where it is, when a side
// changed by more than 10 px. Not after the map was moved by hand (cardTapCam.on is cleared then)
let cardCamT = 0;
function cardCamCheck() {
  clearTimeout(cardCamT);
  if (!cardTapCam.on) return;
  cardCamT = setTimeout(() => {
    const card = $("card"), s = card._sheet;
    if (!cardTapCam.on || card.hidden || card.classList.contains("dragging") || following || riding || flying || nav.on) return;
    if (map.isMoving() || (s && (s.busy || s.dragging || s.frozen || s.anims.length))) { cardCamCheck(); return; }
    const room = cardRoom(true), cur = map.getPadding();
    if (Object.keys(room).some((k) => Math.abs(room[k] - (cur[k] || 0)) > 10)) map.easeTo({ padding: room, duration: reduceMotion ? 0 : 450 });
  }, 150);
}
new MutationObserver(cardCamCheck).observe($("card"), { attributes: true, attributeFilter: ["class", "style"] });
new ResizeObserver(() => {
  const card = $("card");
  // keep a near-blip desktop card clamped inside the viewport if async details (hours, address) make it taller
  if (cardDesk.matches && !card.hidden && card.classList.contains("near-blip") && !card.classList.contains("dragging")) {
    const box = card.offsetParent?.getBoundingClientRect();
    if (box) {
      const { minY, maxY } = deskBounds(box), top = parseFloat(card.style.top) || 0, h = card.offsetHeight || 0;
      const clamped = Math.max(minY, Math.min(Math.max(minY, maxY - h), top));
      if (Math.abs(clamped - top) > 1) card.style.top = Math.round(clamped) + "px";
    }
  }
  cardCamCheck();
}).observe($("card"));
addEventListener("resize", cardCamCheck);
/* ---------- following ("Folgen"): a vehicle or an aircraft stays in the middle of the map, drawn where the layers draw
   it, while the zoom, the tilt and the turn stay the person's own. Started from its card's button (or the key, or a
   departure's vehicle, see goToVehicle); ended by the button, a drag or the moving keys ("Folgen beendet"), the card
   closed or another opened, riding or flying along, or the vehicle gone from the map (a note). Nothing runs while
   not following; while following one camera step per frame at the frame rate chosen in the settings ---------- */
// (a vehicle: key; an aircraft: hex)
function startFollow(what) {
  stopFollow();
  if (riding || flying) return false;
  const now = performance.now(), cur = map.getPadding();
  following = { key: what.key ?? null, hex: what.hex || null, name: what.name || "", raf: 0, lostAt: 0, stepAt: 0, t0: now, from: null,
    pad: followPad ?? cur, padB: cur.bottom || 0, padR: cur.right || 0, padT: cur.top || 0, padL: cur.left || 0, want: null, sent: null, drawnAt: 0, lag: [null, null], stepT: 0 };
  followPad = null;
  // (when the map draws: the vehicles are moved on then, see followAhead; and how long after a step its camera is drawn,
  // at every frame and at 30 a second, where the gate draws it a frame later)
  const f = following;
  f.drawn = () => {
    const t = performance.now();
    if (f.stepT) { const k = f.stepGated ? 1 : 0, d = t - f.stepT; if (d >= 0 && d < 120) f.lag[k] = f.lag[k] == null ? d : f.lag[k] + (d - f.lag[k]) * 0.25; f.stepT = 0; }
    f.drawnAt = t;
  };
  map.on("render", f.drawn);
  // (seen through the houses that hide it, see vehicles.mjs xray)
  if (f.key != null) vehOf(f.key)?.xray?.(f.key); else if (f.hex) air?.xray?.(f.hex);
  // (a wheel or a pinch zooms round the middle, where the vehicle is; any move by hand or by an ease (the + and -
  // keys, north) keeps the vehicle there through MapLibre's own camera, see followHold)
  try { map.scrollZoom.enable({ around: "center" }); map.touchZoomRotate.enable({ around: "center" }); } catch {}
  // (the camera's own rule, the roof clamp, put back when following ends: set to none, it was gone for good after the
  // first follow and a tilted camera went down between the houses again)
  following.camWas = map._camera?.transformCameraUpdate ?? null;
  map.setTransformCameraUpdate?.(followHold);
  followGate(true);
  followButton();
  following.raf = requestAnimationFrame(followStep);
  if (f.hex) liveFlightSend(f.hex);
  return true;
}
// At 30 a second (or Sparsam) the map's other frames (the vehicles' and the aircraft's own, tiles coming in) are held for
// the camera's next step and drawn with it: drawn between two steps, the vehicle had moved on and the camera not, a jerk
// every other frame. As flyGate does when flying along, a copy of its own; a timer in case no step comes
function followGate(on) {
  const g = followGate;
  if (!on) {
    if (!g.own) return;
    const own = g.own;
    map.triggerRepaint = own; clearTimeout(g.timer); g.own = null; g.timer = 0;
    if (g.held) { g.held = false; own.call(map); }
    return;
  }
  if (g.own) return;
  const own = (g.own = map.triggerRepaint);
  map.triggerRepaint = function () {
    // (riding along too, see startRide's step; and a navigation's camera, see navFrame)
    const every = following ? following.every : riding ? riding.every : nav.on ? nav.every : 0;
    if (!(every > 0)) return own.call(map);
    g.held = true;
    g.timer ||= setTimeout(() => { g.timer = 0; g.held = false; own.call(map); }, every + 100);
  };
}
function followPaint() {
  const g = followGate;
  if (!g.own) return;
  clearTimeout(g.timer); g.timer = 0; g.held = false;
  g.own.call(map);
}
// a vehicle asked for from a station's departures (goToVehicle): followed as from its card's button
function followVehicle(key) { return startFollow({ key, name: shownVehicle?.key === key ? followName(shownVehicle) : "" }); }
// (its name in the note when it is gone: "D Richtung Nußdorf")
const followName = (v) => (v ? `${v.line} ${tr("Richtung {to}", { to: v.towards })}` : "");
// (the padding from before following, kept while the card stays open after following ended: put back at once, a tilted
// picture moved by tens of pixels as it was let go; closeCard puts it back)
let followPad = null;
// the map's middle that shows a point h metres up in the middle of the screen: where the line of sight through it meets
// the ground, h·tan(pitch) further on along the bearing (an aircraft at the height it is drawn, not its shadow; the map's
// middle stays on the ground, so letting go moves nothing and every zoom keeps the aircraft in the middle)
function followSight(lng, lat, h, pitch, bearing) {
  if (!(h > 0.5)) return [lng, lat];
  const R = Math.PI / 180, d = h * Math.tan(Math.min(85, pitch) * R);
  return [lng + (Math.sin(bearing * R) * d) / (111320 * Math.cos(lat * R)), lat + (Math.cos(bearing * R) * d) / 111320];
}
// (MapLibre's camera asks for the middle while a hand or an ease moves it: at the pitch and bearing it is about to draw.
// It wants { lng, lat }: an array made it throw inside its frame, and the map stood still)
function followHold(s) {
  const w = following?.want;
  if (!w) return {};
  const pitch = s?.pitch ?? map.getPitch(), [lng, lat] = followSight(w.lng, w.lat, w.h, pitch, s?.bearing ?? map.getBearing());
  // (a wheel, a pinch or the + key stops at the aircraft's closest zoom, see followZoomMax)
  const zMax = followZoomMax(w, pitch);
  return { center: { lng: lng + w.off[0], lat: lat + w.off[1] }, ...(s?.zoom > zMax ? { zoom: zMax } : {}) };
}
// the closest zoom for an aircraft followed up high. The camera stands 1.5 screen heights from the map's middle along
// the line of sight, the aircraft h/cos(tilt) up the same line: zoomed in past it (a cruising aircraft at a tilt of 45
// degrees from about 13.2) the aircraft swelled over the screen and was gone, at the camera or behind it. At least three
// of its lengths stay between them, and half its way up the line: zoomed out it is drawn many times its size (seen from
// three of its own lengths a cruising aircraft's tail filled the screen), so it grows to three times the size it has
// from far away at most. As it climbs the camera eases back (a vehicle on the ground: no limit)
function followZoomMax(w, pitch) {
  if (!(w?.h > 0.5)) return Infinity;
  const s = w.h / Math.cos((Math.min(85, pitch) * Math.PI) / 180), m = Math.max(3 * (w.L || 40), s / 2);
  const C = (40075016.686 * Math.cos((w.lat * Math.PI) / 180)) / 512;
  return Math.log2((1.5 * map.getCanvasContainer().clientHeight * C) / (s + m));
}
/* ---------- following: the houses kept out of the way, as a game's camera does. Where a house stands between the
   camera and the followed vehicle (in the old town's lanes at the 3D button's tilt of 56 degrees, most of the way), the
   camera tilts less, by at most 20 degrees, or turns by at most 10 if that alone clears it; what that cannot clear the
   vehicle's x-ray shows (vehicles.mjs xray). Raised at once, let go only after 3 s and when the view the person chose is
   clear also where the vehicle will be in 1.5 and 3 s (a bus along a lane otherwise pumped the camera down and up eight
   to seventeen times a minute). A hand on the map makes its view the chosen one. Zooming in cannot help: the line from
   the camera rises at cot(tilt) at any zoom ---------- */
const SIGHT = { every: 200, most: 20, floor: 10, turn: 10, hold: 3000, ahead: [1500, 3000], margin: 2, eye: 1.5, refresh: 3000, moved: 15, quiet: 1500 };
// (the candidates, least change first: tilting less in steps of 5 degrees, then a turn of 5 or 10 degrees alone)
const SIGHT_TRY = [...Array.from({ length: SIGHT.most / 5 + 1 }, (_, i) => [i * 5, 0]), [0, 5], [0, -5], [0, 10], [0, -10]];
// the houses near the vehicle as drawn, in metres from a point beside it: those it can stand behind for a tilt 20
// degrees less or a small turn, now and a few seconds on, a box round it reaching down to the camera's side of the
// screen (1 to 3 ms on a computer, 3 to 8 at a phone's pace: asked again only after 15 m, a zoom by half a step or 3 s;
// each check against them takes under 0.1 ms)
function sightHouses(f, T, now) {
  const H = f.sight.houses;
  if (H && now - H.at < SIGHT.refresh && Math.abs(map.getZoom() - H.zoom) < 0.5 && Math.hypot((T.lng - H.lng) * H.kx, (T.lat - H.lat) * H.ky) < SIGHT.moved) return H;
  const t0 = performance.now(), R = Math.PI / 180, kx = 111320 * Math.cos(T.lat * R), ky = 110540;
  const layers = ["haus-3d", "haus-wien", "kirchen"].filter((id) => map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none");
  const pt = map.project([T.lng, T.lat]), r = Math.min(300, 45 / ((40075016.686 * Math.cos(T.lat * R)) / 512 / 2 ** map.getZoom()));
  const out = [];
  if (layers.length) for (const ft of map.queryRenderedFeatures([[pt.x - r * 0.75, pt.y - r / 2], [pt.x + r * 0.75, pt.y + r]], { layers })) {
    const q = ft.properties, h = q.render_height ?? q.h ?? 12, base = q.render_min_height ?? q.b ?? 0;
    const polys = ft.geometry.type === "Polygon" ? [ft.geometry.coordinates] : ft.geometry.type === "MultiPolygon" ? ft.geometry.coordinates : [];
    for (const poly of polys) {
      const ring = poly[0].map(([x, y]) => [(x - T.lng) * kx, (y - T.lat) * ky]);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      out.push({ ring, h, base, box: [x0, y0, x1, y1] });
    }
  }
  f.sight.houses = { at: now, lng: T.lng, lat: T.lat, kx, ky, polys: out, zoom: map.getZoom() };
  f.sight.qms = performance.now() - t0;
  return f.sight.houses;
}
// whether a house stands on the line from the camera (for a zoom, tilt and turn; 1.5 screen heights from the map's
// middle along the line of sight) to the vehicle at (vx, vy) metres from the houses' point, 1.5 m up; margin: the
// houses that much taller (to let go only with room to spare)
function sightBlocked(H, vx, vy, zoom, pitch, bearing, margin) {
  const R = Math.PI / 180, D = (1.5 * map.getCanvasContainer().clientHeight * 40075016.686 * Math.cos(H.lat * R)) / 512 / 2 ** zoom;
  const back = D * Math.sin(pitch * R), cx = -Math.sin(bearing * R) * back, cy = -Math.cos(bearing * R) * back, cz = D * Math.cos(pitch * R), hv = SIGHT.eye;
  const sx0 = Math.min(vx, vx + cx), sx1 = Math.max(vx, vx + cx), sy0 = Math.min(vy, vy + cy), sy1 = Math.max(vy, vy + cy);
  for (const P of H.polys) {
    const b = P.box;
    if (b[2] < sx0 || b[0] > sx1 || b[3] < sy0 || b[1] > sy1) continue;
    const r = P.ring;
    // (a house round the vehicle itself, a hall or a passage: nothing to do about it)
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > vy) !== (r[j][1] > vy) && vx < ((r[j][0] - r[i][0]) * (vy - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
    if (inside) continue;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = r[j][0] - vx, ay = r[j][1] - vy, ex = r[i][0] - r[j][0], ey = r[i][1] - r[j][1], den = cx * ey - cy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ey - ay * ex) / den, u = (ax * cy - ay * cx) / den;
      if (t <= 0 || t >= 1 || u < 0 || u > 1) continue;
      const z = hv + (cz - hv) * t;
      if (z >= P.base && z <= P.h + margin) return true;
    }
  }
  return false;
}
// the least change of the chosen view that clears the line at every one of the vehicle's places, or null
function sightSolve(H, at, zoom, view, margin) {
  for (const [dp, db] of SIGHT_TRY) {
    // (never under 10 degrees: from 8 the houses are not drawn at all, see setBuildings)
    if (dp && view.pitch - dp < SIGHT.floor) continue;
    if (at.every(([x, y]) => !sightBlocked(H, x, y, zoom, view.pitch - dp, view.bearing + db, margin))) return { dp, db };
  }
  return null;
}
// one step: the tilt and turn to draw now, or null (as the person left them)
function sightStep(f, T, now, dt, moving) {
  const S = (f.sight ||= { view: null, cor: { dp: 0, db: 0 }, target: { dp: 0, db: 0 }, setAt: -1e9, checkAt: 0, quiet: 0, sent: null });
  const pitch = map.getPitch(), bearing = map.getBearing();
  // (a hand, a key or an ease on the map: its tilt and turn are the chosen ones from then on, nothing changed meanwhile)
  if (moving) { S.quiet = now + SIGHT.quiet; return null; }
  // (each on its own: a turn by hand while the tilt is eased keeps the person's tilt, and the other way round)
  if (!S.view) { S.view = { pitch, bearing }; S.sent = [pitch, bearing]; }
  else if (S.sent) {
    const tilted = Math.abs(pitch - S.sent[0]) > 0.01, turned = Math.abs(((bearing - S.sent[1] + 540) % 360) - 180) > 0.01;
    if (tilted) { S.view.pitch = pitch; S.cor.dp = S.target.dp = 0; }
    if (turned) { S.view.bearing = bearing; S.cor.db = S.target.db = 0; }
    if (tilted || turned) { S.quiet = now + SIGHT.quiet; S.sent = [pitch, bearing]; }
  }
  const cost = (c) => c.dp + 2 * Math.abs(c.db), cur = S.cor, zoom = map.getZoom();
  // (only on the ground and above it (not an aircraft aloft, not a U-Bahn in its tunnel), close enough for the houses,
  // tilted; nothing new right after a hand)
  if (zoom < 15 || S.view.pitch < 12 || T.h > 0.5) S.target = { dp: 0, db: 0 };
  else if (now >= S.quiet && now - S.checkAt >= SIGHT.every) {
    S.checkAt = now;
    if (f.key != null && vehOf(f.key)?.state?.(f.key)?.under) S.target = { dp: 0, db: 0 };
    else {
      const t1 = performance.now(), tg = S.target;
      const qAt = f.sight.houses?.at, H = sightHouses(f, T, now);
      const vx = (T.lng - H.lng) * H.kx, vy = (T.lat - H.lat) * H.ky;
      // (where it will be: on at the pace of its last two drawn frames, see followAhead)
      const a = f.p0, b = f.p1, ms = a && b ? b[2] - a[2] : 0;
      const ahead = SIGHT.ahead.map((s) => (ms > 4 && ms < 150 ? [vx + ((b[0] - a[0]) * H.kx * s) / ms, vy + ((b[1] - a[1]) * H.ky * s) / ms] : [vx, vy]));
      if (sightBlocked(H, vx, vy, zoom, S.view.pitch - tg.dp, S.view.bearing + tg.db, 0)) {
        // hidden: at once to the least change that clears it now and 1.5 s on, if that is more; less, or none within
        // the limits (the x-ray shows it then), only once the last change has held
        const t = sightSolve(H, [[vx, vy], ahead[0]], zoom, S.view, 0) || { dp: 0, db: 0 };
        if ((t.dp !== tg.dp || t.db !== tg.db) && (cost(t) > cost(tg) || now - S.setAt >= SIGHT.hold)) { S.target = t; S.setAt = now; }
      } else if (cost(tg) > 0 && now - S.setAt >= SIGHT.hold) {
        // clear: less change once it has held, if that is clear with room to spare now and ahead
        const t = sightSolve(H, [[vx, vy], ...ahead], zoom, S.view, SIGHT.margin);
        if (t && cost(t) < cost(tg)) { S.target = t; S.setAt = now; }
      }
      // (the check's own time, without looking the houses up again: that is qms)
      S.ms = performance.now() - t1 - (H.at !== qAt ? S.qms : 0);
    }
  }
  // (eased, in about half a second)
  const k = reduceMotion ? 1 : Math.min(1, dt * 2.5);
  cur.dp += (S.target.dp - cur.dp) * k; cur.db += (S.target.db - cur.db) * k;
  if (Math.abs(cur.dp - S.target.dp) < 0.01) cur.dp = S.target.dp;
  if (Math.abs(cur.db - S.target.db) < 0.01) cur.db = S.target.db;
  const want = [S.view.pitch - cur.dp, S.view.bearing + cur.db];
  if (Math.abs(want[0] - pitch) < 0.005 && Math.abs(((want[1] - bearing + 540) % 360) - 180) < 0.005) return null;
  return want;
}
// where the followed one is drawn at this frame's moment, or null: an aircraft moved on to the frame's time first, so the
// camera and the layer agree (as when flying along); a vehicle where its layer drew it last
function followAt(f, now) {
  if (f.hex) {
    const a = air?.get(f.hex);
    if (!a || a.age > 45000) return null;
    air.step?.(now);
    const P = air.poseNow?.(f.hex, now);
    return P && Number.isFinite(P.lat) ? { lng: P.lon, lat: P.lat, h: Math.max(0, P.drawnH || 0), L: P.L } : null;
  }
  // (turned at its terminus and gone on as its line's next trip: on with that one, its card too; only once its card
  // has opened, the trip is drawn then)
  const vehicles = vehOf(f.key), next = vehicles?.turnedInto?.(f.key);
  if (next != null) { following = null; const ok = vehicles.open(next); following = f; if (ok) { f.key = next; vehicles.xray?.(next); f.name = followName(shownVehicle) || f.name; followButton(); } }
  // (its next trip not drawn yet: where the timetable has that one, as before)
  const at = vehicles?.where(f.key) || (next != null ? vehicles.where(next) : null);
  return at ? followAhead(f, at) : null;
}
// (a vehicle where its layer will draw it in the frame this camera is drawn in. Its layer moves it on as it draws, and
// where() has it as drawn the frame before: the camera was a frame behind, 16 ms at 60 a second and 33 at 30, and as
// following went from one to the other around a zoom step the vehicle moved by the difference, 1 to 2 px for a train
// at 15 m/s at zoom 18. On along its way at the pace of its last two frames, to when the step's camera is drawn)
function followAhead(f, at) {
  if (f.drawnAt !== f.seenAt) { f.seenAt = f.drawnAt; f.p0 = f.p1; f.p1 = [at[0], at[1], f.drawnAt]; }
  const a = f.p0, b = f.p1, dt = a && b ? b[2] - a[2] : 0, ahead = performance.now() + (f.lag[f.gated ? 1 : 0] ?? 0) - (b?.[2] ?? 0);
  if (!(dt > 4 && dt < 150) || !(ahead > 0 && ahead < 100) || b[0] !== at[0] || b[1] !== at[1]) return { lng: at[0], lat: at[1], h: 0 };
  return { lng: at[0] + ((b[0] - a[0]) * ahead) / dt, lat: at[1] + ((b[1] - a[1]) * ahead) / dt, h: 0 };
}
function followStep(ts) {
  const f = following;
  if (!f) return;
  f.raf = requestAnimationFrame(followStep);
  // (the display frame's own time, as flyStep takes it: evenly spaced as the frames are shown)
  const now = Number.isFinite(ts) && ts > 0 ? Math.max(ts, f.stepAt || 0) : performance.now();
  // (at the frame rate chosen in the settings; every frame while a hand or an ease moves the map)
  const fps = localStorage.getItem("tv-fps"), moving = map.isMoving();
  if (moving) f.handAt = now;
  // (held by the gate only from the second such frame: the first is drawn by a frame the map had asked for before)
  const was = f.every > 0;
  f.every = fps === "60" || now - (f.handAt || -1e9) < 600 ? 0 : fps === "eco" || cool() ? 50 : 33;
  f.gated = was && f.every > 0;
  if (f.stepAt && now - f.stepAt < f.every - 4) return;
  const dt = f.stepAt ? Math.min(0.25, (now - f.stepAt) / 1000) : 0;
  f.stepAt = now;
  const T = followAt(f, now);
  if (following !== f) return;
  if (f.hex && liveFlight.hex) liveFlightSend(f.hex);
  if (!T) {
    // (gone from the map, its trip ended or out of range: out after three seconds, with a note)
    f.lostAt ||= now;
    if (now - f.lostAt > 3000) stopFollow(f.name ? tr("{name} ist nicht mehr auf der Karte. Folgen beendet.", { name: f.name }) : tr("Folgen beendet"));
    return;
  }
  f.lostAt = 0;
  // (from where the map was to the vehicle in 0.6 s: the distance still to go shrinks to nothing, so once there the
  // middle is exactly where it is drawn, at any speed)
  const pitch = map.getPitch(), bearing = map.getBearing(), G = followSight(T.lng, T.lat, T.h, pitch, bearing);
  if (!f.from) { const c = map.getCenter(); f.from = [c.lng - G[0], c.lat - G[1]]; }
  const u = reduceMotion ? 1 : Math.min(1, (now - f.t0) / 600), k = 1 - u * u * (3 - 2 * u), off = [f.from[0] * k, f.from[1] * k];
  const center = [G[0] + off[0], G[1] + off[1]];
  // (in the middle of the part of the map the card leaves free, see cardRoom: on a phone above the card, wherever it is
  // pulled; on a computer beside it; off the bar and the buttons. Eased over a quarter second, as riding does: the card
  // grows as its lines change)
  const ease = (x, y) => (x == null || Math.abs(y - x) < 0.5 ? y : x + (y - x) * Math.min(1, dt * 8)), room = cardRoom();
  f.padB = ease(f.padB, room.bottom); f.padR = ease(f.padR, room.right); f.padT = ease(f.padT, room.top); f.padL = ease(f.padL, room.left);
  f.want = { lng: T.lng, lat: T.lat, h: T.h, L: T.L, off };
  f.stepT = performance.now(); f.stepGated = f.gated;
  // (the closest zoom as the map's own limit too, never under the zoom it has: a wheel or a pinch past it kept turning
  // in, and the first notches back out did nothing until the gesture's own zoom came back under it)
  if (f.hex) { const zl = followZoomMax(f.want, pitch); if (Number.isFinite(zl)) { const mz = Math.max(zl, map.getZoom()); if (Math.abs(map.getMaxZoom() - mz) > 0.005) map.setMaxZoom(mz); f.capped = true; } else if (f.capped) { f.capped = false; camLimits(); } }
  // (a hand or an ease moving the camera: MapLibre places it itself, with followHold's middle, asked again every frame.
  // MapLibre asks only when the hand or the ease changes the camera, and a wheel's zoom stays "moving" for 0.2 s after
  // its last change: the camera stood still that long while the vehicle went on, then jumped to it as the zoom ended
  // (an aircraft at 210 m/s seen at zoom 12.5: 8 to 14 px). And the frame the gate held for this step drawn now: a
  // + or - started at 30 a second was held until the gate's timer, 0.13 s without a frame, then the zoom half done
  // and the vehicle a step on in one frame)
  if (moving) { sightStep(f, T, now, dt, true); try { map._camera?._adjustMovement?.(); } catch {} if (followGate.held) followPaint(); return; }
  // (an aircraft closer than its closest zoom, as it climbs or as following began: eased out to it in a quarter second)
  const zMax = followZoomMax(f.want, pitch), z = map.getZoom();
  let zoom = null;
  if (z > zMax + 1e-4) { zoom = z - (z - zMax) * Math.min(1, dt * 4); if (zoom - zMax < 0.002) zoom = zMax; }
  // (a house in the way: the tilt and the turn that clear it, see sightStep)
  const sight = sightStep(f, T, now, dt, false);
  // (nothing changed, a tram at a stop or a parked aircraft: no new frame of the whole map, only what the gate held)
  const last = f.sent, same = (x, y) => Math.abs(x - y) < 1e-9;
  if (zoom != null || sight || !(last && same(last[0], center[0]) && same(last[1], center[1]) && Math.abs(last[2] - f.padB) < 0.05 && Math.abs(last[3] - f.padR) < 0.05 && Math.abs(last[4] - f.padT) < 0.05 && Math.abs(last[5] - f.padL) < 0.05)) {
    f.sent = [center[0], center[1], f.padB, f.padR, f.padT, f.padL];
    try { map.jumpTo({ center, padding: { top: f.padT, left: f.padL, bottom: f.padB, right: f.padR }, ...(zoom != null ? { zoom } : {}), ...(sight ? { pitch: sight[0], bearing: sight[1] } : {}) }); } catch {}
    if (f.sight) f.sight.sent = [map.getPitch(), map.getBearing()];
  }
  if (followGate.held) followPaint();
}
function stopFollow(note = "") {
  const f = following;
  if (!f) return;
  cancelAnimationFrame(f.raf);
  map.off("render", f.drawn);
  if (f.key != null) vehOf(f.key)?.xray?.(null); else if (f.hex) air?.xray?.(null);
  if (f.hex) liveFlightEnd();
  if (f.capped) camLimits();
  following = null;
  followGate(false);
  map.setTransformCameraUpdate?.(f.camWas ?? null);
  if (!riding) try { map.scrollZoom.enable(); map.touchZoomRotate.enable(); } catch {}
  // (the card still open: the picture stays as it is, the padding from before goes back when the card closes)
  if (!$("card").hidden) followPad = f.pad;
  else restorePadding(f.pad);
  followButton();
  if (note) flash(note);
}
// the card's Folgen button: shown on a vehicle's or an aircraft's card (not while riding along), pressed while following
// the one the card shows; its word left out when the row has no room for it (an aircraft's four buttons on a phone)
function followButton() {
  const b = $("cardFollow"), card = $("card"), kind = card.dataset.kind;
  if (!b) return;
  const show = !card.hidden && !riding && !document.body.classList.contains("riding") && (kind === "flugzeug" ? !!b.dataset.hex : kind === "fahrzeug" && !!shownVehicle && !!vehOf(shownVehicle.key));
  b.hidden = !show;
  b.parentElement.classList.remove("snug", "wrap");
  if (!show) return;
  const on = !!following && (kind === "flugzeug" ? following.hex === b.dataset.hex : following.key === shownVehicle.key);
  b.setAttribute("aria-pressed", String(on));
  const label = tr("Folgen");
  b.querySelector("span").textContent = label; b.setAttribute("aria-label", label); b.title = `${label} (${keyName(keyBinds().follow || "v")})`;
  // (still no room, a long word for Mitfliegen on a narrow phone: the row's words a little smaller, then on two lines
  // at their spaces, never broken inside a word)
  b.classList.remove("tight");
  const row = b.parentElement, r = row.getBoundingClientRect();
  if (!r.width) return;
  const over = () => b.getBoundingClientRect().right > r.right - parseFloat(getComputedStyle(row).paddingRight || 0) + 0.5
    || [...row.children].some((x) => !x.hidden && x.scrollWidth > x.clientWidth + 1);
  if (over()) { b.classList.add("tight"); if (over()) { row.classList.add("snug"); if (over()) row.classList.add("wrap"); } }
}
if (new URLSearchParams(location.search).has("test")) window.__followFit = followButton;
function toggleFollow() {
  const b = $("cardFollow");
  if (!b || b.hidden) return;
  if (b.getAttribute("aria-pressed") === "true") { stopFollow(); return; }
  if ($("card").dataset.kind === "flugzeug") { const hex = b.dataset.hex, a = air?.get(hex); if (a) startFollow({ hex, name: a.label }); }
  else if (shownVehicle) startFollow({ key: shownVehicle.key, name: followName(shownVehicle) });
}
$("cardFollow")?.addEventListener("click", toggleFollow);
addEventListener("resize", () => { if (!$("card").hidden) followButton(); });
if (new URLSearchParams(location.search).has("test")) window.__follow = () => following && { key: following.key, hex: following.hex, want: following.want, center: following.sent?.slice(0, 2) || null, padB: following.padB, padR: following.padR, every: following.every, lag: following.lag, sight: following.sight && { view: following.sight.view, cor: following.sight.cor, target: following.sight.target, ms: following.sight.ms, qms: following.sight.qms } };
// (?test: a key that is drawn nowhere, as a trip that has left the map)
if (new URLSearchParams(location.search).has("test")) window.__followLose = () => { if (following && !following.hex) following.key = -1; };
// back to the padding from before following or riding, the picture where it is (the point in the middle of the
// screen stays there)
function restorePadding(pad) {
  const box = map.getContainer();
  try { map.jumpTo({ center: map.unproject([box.clientWidth / 2, box.clientHeight / 2]), padding: pad || { top: 0, bottom: 0, left: 0, right: 0 } }); } catch {}
}
// a drag by hand ends following (one finger or the mouse; two fingers only zoom, turn and tilt round the vehicle. A
// pinch begins with one finger: a drag with one finger down ends it only if no second one follows within 150 ms)
// (a quick flick, the finger already lifted when the 150 ms are up, ends it too: what counts is that no second finger came)
let touchN = 0, twoAt = -1e9;
for (const ev of ["touchstart", "touchend", "touchcancel"]) map.getCanvasContainer().addEventListener(ev, (e) => { touchN = e.touches.length; if (touchN >= 2) twoAt = performance.now(); }, { capture: true, passive: true });
map.on("dragstart", (e) => {
  if (e.originalEvent) { goSeq++; cardTapCam.on = false; }
  if (!following || !e.originalEvent) return;
  const f = following;
  if (!(typeof TouchEvent !== "undefined" && e.originalEvent instanceof TouchEvent)) { stopFollow(tr("Folgen beendet")); return; }
  if (touchN >= 2) return;
  const at = performance.now();
  setTimeout(() => { if (following === f && twoAt < at && touchN < 2) stopFollow(tr("Folgen beendet")); }, 150);
});
/* ---------- riding along: the camera in the driver's seat of a tapped vehicle, looking down the line, until the
   map is touched, Escape is pressed or the card is closed ---------- */
let riding = null;
// the U-Bahn lines at each stop's name (for "change for the U2" in the announcements)
let metroAt = null;
const metroLinesAt = async () => metroAt ??= wienTransit().then((T) => {
  const m = new Map();
  for (const p of T?.patterns || []) if (String(T.routes[p.r][1]) === "1") for (const i of p.s) {
    const name = T.stops[i][0]; (m.get(name) || m.set(name, new Set()).get(name)).add(T.routes[p.r][0]);
  }
  return m;
}).catch(() => new Map());
// riding along: the next stop announced as on board, on a sign at the top and (with spoken announcements on) aloud,
// with the U-Bahn lines to change to there; at the end of the line, everybody off
function announceStop(v, k) {
  const stops = v.stops, next = stops[k + 1];
  const sign = riding?.sign; if (!sign) return;
  const nameOf = (x) => x?.name || "";
  metroLinesAt().then((m) => {
    if (!riding) return;
    const say = LANG === "de" ? (t) => t.de : (t) => t.en;
    // (a train going on abroad: past its last stop here nothing is said, it is not its terminus)
    if (!next && v.beyond) return;
    if (!next) {
      sign.querySelector("small").textContent = tr("Endstation {stop}", { stop: nameOf(stops[stops.length - 1]) });
      sign.querySelector("b").textContent = tr("Bitte alle aussteigen.");
      sign.querySelector(".ride-text span").textContent = "";
      // (in the apps the last stop was announced as such on the way there)
      if (appRideFor(v)) return;
      speak(say({ de: "Endstation. Bitte alle aussteigen.", en: vt("Terminus. Please all get off.") }), true, true);
      return;
    }
    const last = k + 1 === stops.length - 1 && !v.beyond, train = !!v.train;
    const change = [...new Set([...(m.get(next.name) || []), ...(train ? m.get(next.name.replace(/^Wien /, "")) || [] : [])])].filter((l) => l !== v.line).sort();
    const list = (arr, and) => (arr.length < 2 ? arr[0] : arr.slice(0, -1).join(", ") + ` ${and} ` + arr[arr.length - 1]);
    sign.querySelector("small").textContent = last ? tr("Endstation {stop}", { stop: next.name }) : tr(train ? "Nächster Halt" : "Nächste Haltestelle");
    sign.querySelector("b").textContent = next.name;
    sign.querySelector(".ride-text span").textContent = change.length ? tr("Umsteigen zu {lines}", { lines: change.join(", ") }) : "";
    // in the apps the app says it, over the music and only once, also when the page is not in front (see appRide)
    const exit = appRideFor(v) && appRide.exit === k + 1;
    sign.classList.toggle("is-exit", exit);
    if (exit) sign.querySelector("small").textContent = tr("Nächste Haltestelle: aussteigen");
    if (appRideFor(v)) { APP.post({ op: "ride.say", i: k + 1 }); return; }
    speak(say({
      de: `${train ? "Nächster Halt" : "Nächste Haltestelle"}: ${next.name}.${last ? " Endstation." : ""}${change.length ? (change.length === 1 ? ` Umsteigen zur ${change[0]}.` : ` Umsteigen zu den Linien ${list(change, "und")}.`) : ""}`,
      en: vt("Next stop: {stop}.", { stop: next.name }) + (last ? vt(" This is the last stop.") : "")
        + (change.length ? vt(change.length === 1 ? " Change for the {line}." : " Change for the {lines}.", { line: change[0], lines: list(change, vt("and")) }) : ""),
    }), true, true);
  });
}
function startRide(v) {
  if (riding || !vehOf(v.key)?.ride) return;
  stopFollow();
  // the announcements need sound: opened inside the tap on Mitfahren (iOS plays nothing that a tap did not open, and
  // only as playback also with the ringer switch on silent), the voice loaded at once instead of at the first stop.
  // Started from a shared link there was no tap yet: the first touch anywhere opens it
  if (voice.on) {
    unlockAudio(); loadVoice();
    if (voice.ctx?.state !== "running") addEventListener("pointerdown", () => { if (riding && voice.on) unlockAudio(); }, { once: true, capture: true });
  }
  const key = v.key;
  const sign = document.createElement("div");
  sign.className = "ride-sign"; sign.setAttribute("role", "status");
  const b = badge(v.line, v.colour); b.classList.add("ride-line");
  sign.append(b, Object.assign(document.createElement("div"), { className: "ride-text" }));
  sign.lastChild.append(document.createElement("small"), document.createElement("b"), document.createElement("span"));
  $("app").append(sign);
  // in the apps the app rides along too: it announces the stops over the person's music, also with the app closed
  if (APP && !appRideFor(v)) appRideAsk(v);
  // (the camera follows from above and behind, turning gently with the line; the wheel or two fingers change how
  // close, a drag gets off)
  riding = { key, v, sign, k: null, kAt: 0, lost: 0, raf: 0, zoom: Math.max(17.6, Math.min(19.5, map.getZoom())), zoom0: Math.max(17.6, Math.min(19.5, map.getZoom())), bear: null, t: performance.now(), pad: map.getPadding() };
  document.body.classList.add("riding");
  viewOnlyFor();
  hashQuiet(true);
  followButton();
  // (a wheel or a pinch zooms round the middle, where the vehicle is, not round the pointer: the vehicle stays put)
  try { map.scrollZoom.enable({ around: "center" }); map.touchZoomRotate.enable({ around: "center" }); } catch {}
  rideFoldButton();
  // (the sign and the card kept apart, as either changes its size, see rideSignFit)
  riding.fit = new ResizeObserver(() => rideSignFit());
  riding.fit.observe(sign); riding.fit.observe($("card"));
  $("cardRide").textContent = tr(APP ? "Fahrt beenden" : "Aussteigen");
  $("cardEgo").hidden = false; $("cardSide").hidden = false; rideLabels();
  $("cardEgo").onclick = () => setView(riding?.ego ? "top" : "ego");
  $("cardSide").onclick = () => setView(riding?.side ? "top" : "side");
  camLimits();
  const step = (ts) => {
    if (!riding) return;
    // (on a phone thirty frames a second, as flying along keeps to, and twenty on Sparsam anywhere; every frame the
    // screen has with "60 fps" chosen, on a computer, and while a hand looks round or zooms (and half a second after).
    // Before, a phone drew the whole map on every screen frame, in the driver's view at one and a half times the
    // pixels' side. The gate holds the vehicles' own frames for the camera's next step, see followGate)
    const at0 = Number.isFinite(ts) && ts > 0 ? Math.max(ts, riding.stepAt || 0) : performance.now(), fps = localStorage.getItem("tv-fps");
    if (map.isMoving() || at0 - (riding.pinchAt || -1e9) < 250) riding.handAt = at0;
    // (cool or no longer: the driver's and the side view drawn finer or not from now, see egoSharp)
    const cold = cool();
    if (cold !== riding.cold) { riding.cold = cold; if (riding.ego || riding.side) egoSharp(true); }
    riding.every = fps === "60" || at0 - (riding.handAt ?? -1e9) < 600 ? 0 : fps === "eco" || cold ? 50 : PHONE_COOL ? 33 : 0;
    if (riding.stepAt && at0 - riding.stepAt < riding.every - 4) { riding.raf = requestAnimationFrame(step); return; }
    riding.stepAt = at0;
    followGate(true);
    const vehicles = vehOf(riding.key);
    const turned = vehicles.turnedInto?.(riding.key);
    if (turned != null && vehicles.ride(turned)) {
      const was = riding; riding = null; vehicles.open(turned); riding = was;
      riding.key = turned; riding.k = null; riding.v = shownVehicle || riding.v;
      $("cardRide").textContent = tr("Aussteigen"); $("cardEgo").hidden = false; $("cardSide").hidden = false; rideLabels();
      if (!riding.sign.isConnected) $("app").append(riding.sign);
    }
    // (in the 3D cab or the passenger room: the camera at the eye inside, see rideCab)
    const at = (riding.ego && riding.cab?.pose(vehicles)) || vehicles.ride(riding.key);
    // the stop it left last, looked at twice a second: a new one, the next stop is announced
    if (performance.now() - riding.kAt > 500) {
      riding.kAt = performance.now();
      const st = vehicles.state(riding.key);
      if (st && st.k !== riding.k) {
        // (a stop listed twice in a row, the two platforms of a loop: announced once)
        const same = riding.k != null && riding.v.stops[st.k + 1]?.name === riding.v.stops[riding.k + 1]?.name;
        riding.k = st.k;
        if (!same) announceStop(riding.v, st.k);
      }
    }
    if (at) {
      riding.lostAt = 0;
      const now = performance.now(), dt = Math.min(0.1, (now - riding.t) / 1000); riding.t = now;
      if (riding.bear == null) riding.bear = at.bearing;
      else { const d = ((at.bearing - riding.bear + 540) % 360) - 180; riding.bear += d * Math.min(1, dt * 1.5); }
      const to = rideGlide(riding, at, dt);
      riding.cab?.frame(at, now);
      // the driver's view, if chosen: just ahead of the front at a driver's eye height, looking down the line (in a
      // tunnel from above all the same: there is nothing to see from the cab)
      // (looking around: the camera stays where the person put it; a pinch in progress keeps its own zoom)
      // (from above the camera keeps following while zooming too: the zoom goes round the middle, see startRide)
      const pinching = performance.now() - (riding.pinchAt || 0) < 250;
      if (riding.free || (pinching && (riding.ego || riding.side))) { riding.sent = null; }
      else if (riding.side && !at.under) sideCam(riding, now, dt);
      else if (riding.ego && !at.under) {
        const c = egoSmooth(riding, to, now);
        // (the eye at 3 m at least: lower down, MapLibre's choice of tiles for a view that flat sometimes left the
        // ground in front empty, the picture's own colour under the houses; not in a driver's cab, whose eye is the driver's)
        const alt = riding.cab ? c.alt : Math.max(3, c.alt), cb = riding.bear + (riding.lookB || 0), cp = 84 + (riding.lookP || 0) + (riding.cab?.rest || 0);
        rideCam(riding, [c.lng, c.lat, alt, cb, cp], () => map.jumpTo(map.calculateCameraOptionsFromCameraLngLatAltRotation([c.lng, c.lat], alt, cb, cp)));
      } else {
        riding.cam = null;
        // (on the phone the card covers the lower part of the map: the vehicle in the middle of the part above it. The
        // card grows and shrinks as its lines change, a reading's first delay, the stop list: the picture moves up or
        // down by that over a quarter second, not in one frame)
        const want = cardPad();
        riding.padS = riding.padS == null || Math.abs(want - riding.padS) < 0.5 ? want : riding.padS + (want - riding.padS) * Math.min(1, dt * 8);
        // (coming back from looking around: 0.7 s from where the camera was to the vehicle at the ride's own zoom)
        const back = riding.back, f = back ? Math.min(1, (now - back.t) / 700) : 1, e = f * f * (3 - 2 * f);
        if (back && f >= 1) riding.back = null;
        const center = back ? [back.c.lng + (to.lng - back.c.lng) * e, back.c.lat + (to.lat - back.c.lat) * e] : [to.lng, to.lat];
        const zoom = back ? back.z + (riding.zoom - back.z) * e : pinching ? map.getZoom() : riding.zoom, pitch = back ? back.p + (55 - back.p) * e : 55;
        if (pinching) riding.sent = null;
        rideCam(riding, [center[0], center[1], zoom, pitch, riding.bear, riding.padS], () => map.jumpTo({ center, zoom, pitch, bearing: riding.bear, padding: { top: 0, bottom: riding.padS, left: 0, right: 0 } }));
      }
    // the trip has ended (or left the map): out after 3 s. In the apps, while the app announces this ride, the camera
    // waits for the vehicle instead (after the page slept it takes a moment to be drawn again); the app says when
    // the ride is over
    } else if (at0 - (riding.lostAt ||= at0) > 3000 && !appRideFor(riding.v)) { stopRide(); return; }
    // (this step's frame, and what the gate held for it)
    if (followGate.held) followPaint();
    riding.raf = requestAnimationFrame(step);
  };
  riding.raf = requestAnimationFrame(step);
}
/* the side view: the camera beside the vehicle on its right (on its left where that side has clearly more room),
   SIDE_D metres from its middle, at a person's eye height (2 m above its track, on a viaduct up there too), looking
   straight at its middle, far enough away for the whole of it to fit in the picture. Where a house stands closer it
   goes up and looks down at the vehicle over the roofs rather than coming nearer (see sideRoom); on a phone, where the
   card covers the lower part of the screen, further, so the vehicle fits above it; the wheel sets it (5 to 40 m). The way the vehicle points comes from its whole length (steady through a curve)
   and turns the camera round it gently; the place rides on the driver's view's smoothed path (egoSmooth), the
   distance eases to a new one. On the phone the camera also looks down a little more, so the vehicle stands in the
   middle of the part of the screen above the card */
const SIDE_D = 11;
function sideCam(r, now, dt) {
  const H = map.getContainer().clientHeight || 1, pad = cardPad(), f = (H / 2) / Math.tan(((map.getVerticalFieldOfView?.() ?? 36.87) * Math.PI) / 360);
  // (above the card at least 5.5 m from top to bottom: the vehicle and some street)
  // (and the whole vehicle across the width the card leaves free, a tram 34 m long too, up to 70 m away; the houses
  // beside it lift the camera over their roofs, see sideRoom)
  const W = map.getContainer().clientWidth || 1, cardEl = $("card"), cw = !cardEl.hidden && innerWidth > 640 ? cardEl.offsetWidth + 24 : 0;
  const lenW = r.len ? ((r.len / 2 + 2) * f) / Math.max(80, (W - cw) / 2 - 16) : 0;
  const want = r.sideD || Math.max(SIDE_D, Math.min(70, Math.max((5.5 * f) / Math.max(1, H - pad), lenW)));
  r.sideAt = want;
  const s = vehOf(r.key)?.side?.(r.key, want, !!r.room?.flip);
  if (!s) return;
  r.len = s.len;
  if (r.sbear == null) r.sbear = s.bearing;
  else { const d = ((s.bearing - r.sbear + 540) % 360) - 180; r.sbear += d * Math.min(1, dt * 2); }
  const h = (r.sbear * Math.PI) / 180, kx = 111320 * Math.cos((s.lat * Math.PI) / 180), room = sideRoom(r, s, h, kx, want, now);
  // (on its left: the same turned round; to the other side in a cut, not round the vehicle's end through the houses)
  const flip = !!r.room?.flip, g = flip ? -1 : 1;
  if (flip !== !!r.sideFlip) { r.sideFlip = flip; r.sideNow = r.sideEye = null; r.cam = null; }
  // (eased over about a second: up over the roofs as a house comes, see sideRoom, not in one jump)
  const k = Math.min(1, dt * 1.5), eye = r.room?.eye ?? 2;
  r.sideNow = r.sideNow == null ? room : r.sideNow + (room - r.sideNow) * k;
  r.sideEye = r.sideEye == null ? eye : r.sideEye + (eye - r.sideEye) * k;
  const D = r.sideNow, E = r.sideEye;
  const c = egoSmooth(r, { lng: s.lng + (g * Math.cos(h) * D) / kx, lat: s.lat - (g * Math.sin(h) * D) / 110540, alt: s.alt + E }, now);
  // (towards the vehicle's middle, 1.6 m up)
  const pitch = Math.max(0, Math.min(89, 90 - ((Math.atan2(E - 1.6, D) + Math.atan2(pad / 2, f)) * 180) / Math.PI + (r.lookP || 0)));
  const sb = r.sbear - 90 * g + (r.lookB || 0);
  rideCam(r, [c.lng, c.lat, c.alt, sb, pitch], () => map.jumpTo({ ...map.calculateCameraOptionsFromCameraLngLatAltRotation([c.lng, c.lat], c.alt, sb, pitch), padding: { top: 0, bottom: 0, left: 0, right: 0 } }));
}
// (the room beside it: the houses on either side, along lines from its middle out to where the camera would stand,
// there and from 16 m behind to 32 m ahead (the camera moves on with it: a house coming up lifts it in time, a cross
// street does not let it down and up again), looked for every second or 6 m. Where the camera stands, how high and on
// which side, in r.room (returned: how far out): never nearer than 5.5 m to the vehicle, a metre and a half in front of
// a house; a house on pillars above the camera's eyes does not count. The houses: the city's model where it is shown,
// else the map's own, only those of the tiles the lines cross)
const SIDE_AHEAD = [-16, -8, 0, 8, 16, 24, 32], TEST_SIDE = new URLSearchParams(location.search).has("test");
function sideRoom(r, s, h, kx, want, now) {
  const R = r.room;
  if (R && R.want === want && now - R.t < 1000 && Math.hypot((s.lng - R.x) * kx, (s.lat - R.y) * 110540) < 6) return R.d;
  const nx = Math.cos(h) / kx, ny = -Math.sin(h) / 110540, ax = Math.sin(h) / kx, ay = Math.cos(h) / 110540;
  const xs = [], ys = [];
  for (const o of [SIDE_AHEAD[0], SIDE_AHEAD[SIDE_AHEAD.length - 1]]) for (const t of [-want - 2, want + 2]) { xs.push(s.lng + ax * o + nx * t); ys.push(s.lat + ay * o + ny * t); }
  const w = Math.min(...xs) - 1e-5, e = Math.max(...xs) + 1e-5, so = Math.min(...ys) - 1e-5, no = Math.max(...ys) + 1e-5;
  const rings = [], box = (ring) => { let a = 180, b = 90, c = -180, d = -90; for (const [x, y] of ring) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
  // (only houses: a footprint under 30 m², an advertising column, a shaft, a kiosk, is passed by)
  const area = (ring) => { let A = 0; for (let i = 1; i < ring.length; i++) A += (ring[i - 1][0] - ring[i][0]) * (ring[i - 1][1] + ring[i][1]); return Math.abs(A / 2) * kx * 110540; };
  const keep = (ring, b, top) => { if (b[0] <= e && b[2] >= w && b[1] <= no && b[3] >= so && area(ring) >= 30) rings.push([ring, b, top]); };
  try {
    if (bkmActive) {
      for (const k of bkmIn.keys()) for (const f of bkmCells.get(k) || []) if (!(f.properties.b > 2.5)) keep(f.geometry.coordinates[0], (f.bb ||= box(f.geometry.coordinates[0])), f.properties.h);
    } else {
      const lat = (t, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / 2 ** z))) * 180) / Math.PI;
      for (const f of map.querySourceFeatures("omt", { sourceLayer: "building" })) {
        // (its tile from the feature itself, before its shape is worked out: most lie in tiles far from the line)
        if (f._z != null) { const n = 2 ** f._z; if ((f._x / n) * 360 - 180 > e || ((f._x + 1) / n) * 360 - 180 < w || lat(f._y + 1, f._z) > no || lat(f._y, f._z) < so) continue; }
        if (f.properties?.render_min_height > 2.5) continue;
        const g = f.geometry, ring = g.type === "Polygon" ? g.coordinates[0] : g.type === "MultiPolygon" ? g.coordinates[0][0] : null;
        if (ring) keep(ring, box(ring), f.properties?.render_height ?? 10);
      }
    }
  } catch {}
  // one side (1 its right, -1 its left): the houses out from it, at every half metre (from 12 m on every metre) the
  // highest one standing there on any of the lines, over its track (a low one, a shelter or a kiosk under 4.5 m, is
  // looked over instead: the eyes a metre above its roof). Then where the camera goes: a house in the way, it goes up
  // and looks down at the vehicle before it comes nearer (nearer, only part of a 34 m tram fits in the picture). Along
  // a line from the vehicle's lower body up and out at an angle, from level to 80 degrees, it stands as far as the first
  // house that line meets lets it (1.5 m in front of it), or the whole way where the line clears every roof by a metre.
  // The lowest angle that lets it stand the whole way (a narrow street built up high: from above), else the one that
  // lets it stand furthest away
  const side = (sg) => {
    const ts = [], tops = [];
    let low = 0;
    for (let t = 2; t <= want + 1.5; t += t < 12 ? 0.5 : 1) {
      let top = 0;
      if (rings.length) for (const o of SIDE_AHEAD) {
        const x = s.lng + ax * o + nx * t * sg, y = s.lat + ay * o + ny * t * sg;
        for (const [ring, b, z] of rings) {
          if (x < b[0] || x > b[2] || y < b[1] || y > b[3] || !inRing([x, y], ring)) continue;
          if ((z || 10) < 4.5) low = Math.max(low, z || 10); else top = Math.max(top, (z || 10) - s.alt);
        }
      }
      ts.push(t); tops.push(top);
    }
    const eye0 = Math.max(2, low + 1);
    let best = null;
    for (let deg = 0; deg <= 80; deg += 5) {
      const a = (deg * Math.PI) / 180, tan = Math.tan(a), cos = Math.cos(a);
      let reach = want;
      for (let i = 0; i < ts.length && ts[i] <= want * cos + 1.5; i++) {
        if (tops[i] && tops[i] + (deg ? 1 : 0) > (deg ? 1 + ts[i] * tan : eye0)) { reach = Math.max(5.5, ts[i] - 1.5) / cos; break; }
      }
      if (!best || reach > best.reach + 0.5) best = { reach, a, deg };
      if (reach >= want) break;
    }
    // (how it ranks: the angle it looks down at, whole; part of it only, after any whole one)
    return { d: best.reach * Math.cos(best.a), eye: best.a ? Math.max(eye0, 1.6 + best.reach * Math.sin(best.a)) : eye0,
             rank: best.reach >= want ? best.deg : 100 + 100 * (1 - best.reach / want) };
  };
  // the side: its right, unless its left has clearly more room (on the Ring the houses on one side, the park on the
  // other), chosen as the side view starts (in its first 3 s: the houses' tiles may still be coming); on the way only
  // to leave a side where it would look down steeply for one with a far freer view, at most every 20 s (a cut, see
  // sideCam)
  r.sideT0 ??= now;
  const right = side(1), left = side(-1), was = !!R?.flip;
  let flip = was;
  if (now - r.sideT0 < 3000) flip = left.rank + 10 <= right.rank;
  else if (now - (r.sideFlipAt || 0) > 20000) { const mine = was ? left : right, other = was ? right : left; if (mine.rank > 30 && other.rank + 25 <= mine.rank) flip = !was; }
  if (flip !== was) r.sideFlipAt = now;
  const pick = flip ? left : right;
  r.room = { t: now, want, d: pick.d, eye: pick.eye, flip, x: s.lng, y: s.lat, h };
  if (TEST_SIDE) window.__sideRoom = { right, left, flip: r.room.flip, ms: performance.now() - now };
  return pick.d;
}
map.getCanvasContainer().addEventListener("wheel", (e) => {
  if (!riding?.side) return;
  e.preventDefault();
  riding.sideD = Math.max(5, Math.min(40, (riding.sideD || riding.sideAt || SIDE_D) * Math.exp(e.deltaY * 0.0012)));
}, { passive: false });
/* a jump of the ridden vehicle is no cut of the camera. A reading that moves it a long way at once (the first one
   after it ran by the timetable, one over five minutes off), or a frame in which it is not drawn and its place comes
   from the timetable, moved the picture by metres to hundreds of metres in one frame, and back. The camera keeps
   where it was and glides over to the vehicle in about a second (a critically damped spring on the gap: no
   overshoot, starting and ending gently). Driving, braking and pulling away pass straight through: only a step of
   more than 3 m beyond where the vehicle's last speed would have taken it counts as a jump. In the cab a jump of
   more than 30 m is a cut (gliding there would fly the seat through the houses), and from above one of over 500 m
   (somewhere else altogether: a glide that long would race across the screen) */
function rideGlide(r, at, dt) {
  const kx = 111320 * Math.cos(at.lat * Math.PI / 180), ky = 110540, g = r.glide;
  if (!g || dt <= 0) { if (!g) r.glide = { lng: at.lng, lat: at.lat, vx: 0, vy: 0, ox: 0, oy: 0, wx: 0, wy: 0 }; return at; }
  const mx = (at.lng - g.lng) * kx, my = (at.lat - g.lat) * ky, jx = mx - g.vx * dt, jy = my - g.vy * dt, j = Math.hypot(jx, jy);
  g.lng = at.lng; g.lat = at.lat;
  if (j > 3) {
    // (its speed stays the one from before the jump)
    if (j > ((r.ego || r.side) && !at.under ? 30 : 500)) { g.ox = g.oy = g.wx = g.wy = 0; return at; }
    // (in the cab a jump ahead is a cut too: the seat left behind while gliding after it sat inside its own train, the
    // view one grey and black wall of the cab's inside, for as long as the glide took; a train 13 m/s fast steps more
    // than 3 m between the frames of a video's preview at 3 a second, every frame)
    if (r.ego && !at.under) { const b = (at.bearing * Math.PI) / 180; if (jx * Math.sin(b) + jy * Math.cos(b) > 0) { g.ox = g.oy = g.wx = g.wy = 0; return at; } }
    g.ox -= jx; g.oy -= jy;
  } else { g.vx = mx / dt; g.vy = my / dt; }
  if (!g.ox && !g.oy) return at;
  // (the spring's exact step: x' = (x + (w + x/T) t) e^(-t/T), w' = (w - (w + x/T) t/T) e^(-t/T))
  const T = 0.3, e = Math.exp(-dt / T), cx = g.wx + g.ox / T, cy = g.wy + g.oy / T;
  g.ox = (g.ox + cx * dt) * e; g.oy = (g.oy + cy * dt) * e;
  g.wx = (g.wx - (cx * dt) / T) * e; g.wy = (g.wy - (cy * dt) / T) * e;
  if (Math.hypot(g.ox, g.oy) < 0.01 && Math.hypot(g.wx, g.wy) < 0.05) { g.ox = g.oy = g.wx = g.wy = 0; return at; }
  return { ...at, lng: at.lng + g.ox / kx, lat: at.lat + g.oy / ky };
}
/* the driver's view rides on a smoothed path. The vehicle's place is read from its last drawn frame and shown in the
   next, so every unevenly timed frame moves the camera a bit too far or too short. From high above nobody sees that;
   at a driver's eyes, with the street right in front, it read as a shiver (with vehicles.mjs's uneven rounds). An alpha-beta
   filter (place and speed, in metres) follows it at an even pace without falling behind; it never strays more than
   half a metre from the vehicle's own place (the cab is just behind), and starts afresh after a jump (another trip,
   back from looking around) */
function egoSmooth(r, at, now) {
  const kx = 111320 * Math.cos(at.lat * Math.PI / 180), ky = 110540, s = r.cam;
  if (!s || now - s.t > 300 || Math.hypot((at.lng - s.lng) * kx, (at.lat - s.lat) * ky) > 30) {
    r.cam = { lng: at.lng, lat: at.lat, alt: at.alt, vx: 0, vy: 0, va: 0, t: now, fresh: true, raw: at };
    return r.cam;
  }
  const dt = (now - s.t) / 1000;
  if (dt <= 0) return s;
  s.t = now;
  const zx = (at.lng - s.lng) * kx, zy = (at.lat - s.lat) * ky, za = at.alt - s.alt;
  // the vehicle's own speed since the last frame
  const ux = ((at.lng - s.raw.lng) * kx) / dt, uy = ((at.lat - s.raw.lat) * ky) / dt, ua = (at.alt - s.raw.alt) / dt;
  s.raw = at;
  // (the second frame gives the speed to start from; so does a real change of speed, braking into a stop or pulling
  // away, which the gliding makes within a quarter second: followed at once, the camera neither runs on past the
  // stop and swings back nor lags behind when it starts. Uneven frames change it by well under 1.5 m/s)
  if (s.fresh) { s.fresh = false; s.vx = ux; s.vy = uy; s.va = ua; s.lng = at.lng; s.lat = at.lat; s.alt = at.alt; return s; }
  if (Math.hypot(ux - s.vx, uy - s.vy) > 1.5) { s.vx = ux; s.vy = uy; s.va = ua; }
  // (a time constant of 0.12 s: what is left after the even gliding is a frame or two of uneven timing)
  const a = 1 - Math.exp(-dt / 0.12), b = (a * a) / (2 - a);
  const px = s.vx * dt, py = s.vy * dt, pa = s.va * dt, rx = zx - px, ry = zy - py, ra = za - pa;
  let x = px + a * rx, y = py + a * ry;
  s.vx += (b / dt) * rx; s.vy += (b / dt) * ry; s.va += (b / dt) * ra;
  s.alt += pa + a * ra;
  const off = Math.hypot(x - zx, y - zy);
  if (off > 0.5) { x = zx + ((x - zx) * 0.5) / off; y = zy + ((y - zy) * 0.5) / off; }
  s.lng += x / kx; s.lat += y / ky;
  return s;
}
// the ride's camera, placed only where it changed: at a stop the vehicle stands and so does the camera, and placing it
// again drew the whole map anew for the same picture (as following leaves it, see followStep). A hand or an ease
// moving the map: placed as before. sig: where and how it looks, the first two in degrees
function rideCam(r, sig, place) {
  const was = r.sent;
  if (was && !map.isMoving() && was.length === sig.length && sig.every((x, i) => Math.abs(x - was[i]) < (i < 2 ? 1e-9 : 1e-3))) return;
  r.sent = sig;
  try { place(); } catch {}
}
/* the driver's view drawn finer than the screen and scaled down by the browser: seen that flat, the far roof lines,
   kerbs and window rows are thinner than a pixel and crawled from frame to frame. Real antialiasing (MSAA) would mix
   Miniatur's roof key colours at every lid's edge into colours no lid has; drawn finer, each pixel stays one colour
   and the scaling down averages them. 1.5x the pixels' side (2x crawled no less and cost twice as much again), none
   when saving power, and never more than about 8 million pixels */
let egoRatio = 0;
function egoSharp(on) {
  const want = on && localStorage.getItem("tv-fps") !== "eco" && !saveData() && !cool();
  if (!want) { if (egoRatio) { try { map.setPixelRatio(egoRatio); } catch {} egoRatio = 0; } return; }
  const base = egoRatio || map.getPixelRatio(), c = map.getCanvasContainer();
  const r = Math.min(base * 1.5, 3, Math.sqrt(8.3e6 / Math.max(1, c.clientWidth * c.clientHeight)));
  if (r <= base * 1.05) { if (egoRatio) { try { map.setPixelRatio(egoRatio); } catch {} egoRatio = 0; } return; }
  if (!egoRatio) egoRatio = base;
  if (Math.abs(map.getPixelRatio() - r) > 0.01) try { map.setPixelRatio(r); } catch {}
}
// the trams' rails from the cab and beside the vehicle (site/cab-rails.mjs): at their real size and smoothed per pixel,
// in place of the map's rail lines, which crawled and flickered toward the horizon. Loaded the first time, in Wien
async function railsNear(on) {
  if (on && !nearRails && bimRails) nearRails = import(`./cab-rails.mjs?v=${V}`).then((m) => m.startRails(map, maplibregl)).catch((e) => { console.warn("rails", e); return null; });
  (await nearRails)?.show(on);
}
if (new URLSearchParams(location.search).has("test")) window.__railsNear = railsNear;
function setEgo(on) { setView(on ? "ego" : "top"); }
if (new URLSearchParams(location.search).has("test")) window.__ride = () => riding && { key: riding.key, lost: riding.lost, ego: !!riding.ego, at: vehOf(riding.key)?.ride(riding.key) || null, st: vehOf(riding.key)?.state(riding.key) || null, turned: vehOf(riding.key)?.turnedInto?.(riding.key) ?? null };
// the driver's cab in 3D (site/cabs.mjs): loaded when the driver's view is taken of a vehicle whose type has a cab; it
// draws itself as the map's top layer, puts the camera at the driver's eye inside the vehicle (riding.cab.pose) and
// hands back the look's rest (riding.cab.rest). Without one, or on any failure, the driver's view stays as it was
async function rideCab(on) {
  if (!on) { riding?.cab?.detach(); if (riding) riding.cab = null; roomButton(null); return; }
  if (!riding || riding.cab || rideCab.failed) return;
  const r = riding, m = await import(`./cabs.mjs?v=${V}`).catch((e) => { console.warn("cab", e); return null; });
  if (!m || riding !== r || !r.ego || r.cab) return;
  try {
    if (!(map.getCanvas().getContext("webgl2") instanceof WebGL2RenderingContext)) throw new Error("no WebGL2");
    r.cab = m.attach({ map, ride: () => riding, vehicles: () => vehOf(riding?.key ?? r.key), tr, test: CK3_TEST, onMode: roomButton });
  } catch (e) { console.warn("cab", e); rideCab.failed = true; }
}
/* the views while riding along: from above ("top"), from the driver's seat ("ego") or from the side ("side": standing
   beside the vehicle, see sideCam). Fahrersicht says where it leads (in the cab: Von oben); the side view's square (a
   tram drawn from the side) is pressed while it is on and leads back up */
function rideLabels() {
  $("cardEgo").textContent = tr(riding?.ego ? "Von oben" : "Fahrersicht");
  const sv = $("cardSide");
  sv.setAttribute("aria-pressed", String(!!riding?.side)); sv.setAttribute("aria-label", tr("Seitenansicht"));
  sv.title = tr(riding?.side ? "Von oben" : "Seitenansicht");
  rideRowFit();
}
// the driver's cab or the passenger room: a square with a seat in the ride's row of buttons, beside the side view's,
// pressed while the passenger room is shown; only while the 3D cab is on and its family has a room (site/cabs.mjs
// tells, see rideCab). It was a switch of two words under the stop sign, in the middle of a phone's screen
function roomButton(o) {
  const b = $("cardRoom");
  if (!b) return;
  const show = !!(o?.on && o.inside && riding?.ego);
  b.setAttribute("aria-pressed", String(show && o.mode === "inside"));
  b.setAttribute("aria-label", tr("Fahrgastraum")); b.title = tr(show && o.mode === "inside" ? "Führerstand" : "Fahrgastraum");
  b.onclick = () => riding?.cab?.setMode(riding.cab.mode === "inside" ? "cab" : "inside");
  if (b.hidden === !show) return;
  b.hidden = !show;
  rideRowFit();
}
// riding along the row holds up to four buttons (Aussteigen, the view, the room, the side view): on a narrow phone, or
// in a language with longer words, the words a little smaller, then on two lines at their spaces (as followButton)
function rideRowFit() {
  const row = $("cardRide").parentElement;
  if (!riding) return;
  row.classList.remove("snug", "wrap");
  const r = row.getBoundingClientRect();
  if (!r.width) return;
  const right = r.right - parseFloat(getComputedStyle(row).paddingRight || 0) + 0.5;
  const over = () => [...row.children].some((x) => !x.hidden && (x.getBoundingClientRect().right > right || x.scrollWidth > x.clientWidth + 1));
  if (over()) { row.classList.add("snug"); if (over()) row.classList.add("wrap"); }
}
// the driver's view folds the ride's card to its head and its buttons on a phone-sized screen, for every vehicle (with
// a 3D cab or without one, the U6's): the view is free, the buttons stay at hand. Leaving the seat unfolds it again,
// unless the person folded or unfolded it by hand meanwhile; their own choice for the card (tv-ride-fold) stays as it was
function egoFold(on) {
  const card = $("card"), b = $("cardFold");
  if (!riding || !b?._set) return;
  const folded = card.classList.contains("ride-fold"), small = Math.min(innerWidth, innerHeight) < 600;
  const set = (k) => (card._sheet ? card._sheet.change(() => b._set(k)) : b._set(k));
  if (on && small && !folded) { set(true); riding.egoFolded = true; }
  else if (!on && riding.egoFolded) { riding.egoFolded = false; if (folded) set(false); }
}
function setView(view) {
  if (!riding) return;
  const was = riding.ego ? "ego" : riding.side ? "side" : "top";
  if (was === view) return;
  riding.ego = view === "ego"; riding.side = view === "side";
  rideBlips(view !== "top");
  if (!riding.side) vehOf(riding.key)?.side?.(riding.key, -1);
  const low = view !== "top";
  egoSharp(low);
  railsNear(low);
  rideCab(view === "ego");
  egoFold(view === "ego");
  rideLabels();
  // in the cab and beside the vehicle the camera stays with it: dragging turns the head (see "looking around from
  // the cab"), nothing moves or zooms the camera away from the vehicle (the wheel moves the side view nearer or
  // further); "Von oben" or getting off gives the map back
  riding.free = false; riding.lookB = 0; riding.lookP = 0; riding.cam = null; riding.sbear = null; riding.room = null; riding.sideNow = null; riding.sideEye = null; riding.sideFlip = false; riding.sideT0 = null; $("rideRecenter").hidden = true;
  if (low !== (was !== "top")) for (const h of ["dragPan", "dragRotate", "scrollZoom", "touchZoomRotate", "touchPitch", "doubleClickZoom", "boxZoom"]) {
    // (back from the cab or the side: the zoom round the middle again, see startRide)
    if (low) map[h]?.disable(); else map[h]?.enable(h === "scrollZoom" || h === "touchZoomRotate" ? { around: "center" } : undefined);
  }
  real?.view(low ? view : null);
  if (low) {
    // (Realistisch has the sky in hand: the sun's, in every view)
    if (was === "top" && !real?.on) {
      riding.sky = map.getSky?.();
      map.setSky?.({ "sky-color": "#9DB8D8", "horizon-color": "#DCE6F0", "fog-color": "#DCE6F0", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.7, "fog-ground-blend": 0.85, "atmosphere-blend": 0 });
    }
    camLimits();
  } else {
    map.jumpTo({ pitch: 55, zoom: riding.zoom });
    camLimits();
    if (riding.sky !== undefined && !real?.on) try { map.setSky(riding.sky); } catch {}
  }
}
/* how close the map may come: zoom 21 and a tilt of 62 degrees as a rule. With a vehicle's card open (followed or
   ridden along with) zoom 23, close enough to read the ads on a tram's side (see vehicles.mjs ADS); in the cab and
   beside the vehicle the camera's own place decides (zoom 24, up to the horizon) */
const ZOOM_MAX = 21, ZOOM_CLOSE = 23;
// how far out the camera behind an aircraft may go: from its own length to some thousands of kilometres
const FLY_FAR = 30000;
function camLimits() {
  // (flying along: the camera behind, in or beside the aircraft, looking out to the horizon)
  // (in the 3D cockpit up past the horizon: the overhead panel)
  if (flying) { const mp = flying.ck3 || (flying.view === "cockpit" && flying.cockpit) ? 150 : 89; if (map.getMaxPitch() !== mp) map.setMaxPitch(mp); if (map.getMaxZoom() !== 24) map.setMaxZoom(24); return; }
  const view = riding?.ego ? "ego" : riding?.side ? "side" : null;
  const close = !!riding || $("card").dataset.kind === "fahrzeug";
  const z = view ? 24 : close ? ZOOM_CLOSE : ZOOM_MAX, p = view === "side" ? 89 : view ? 85 : 62;
  if (map.getMaxPitch() !== p) map.setMaxPitch(p);
  if (map.getMaxZoom() !== z) map.setMaxZoom(z);
}
// the stop sign and the ride's card never lie over each other (Bogen "Mitfahren: Fahrersicht und nur Aussicht"). On a
// phone the sign's foot is --ride-sign-b, and the card pulled up to its full height ends 8 px under it (app.css); on a
// computer, where both stand at the top, a card that would reach under the sign moves down below it (below-sign),
// moved there by hand too. Run as either changes its size, the window its size, or the card is put down
function rideSignFit() {
  const sign = riding?.sign, card = $("card");
  if (!sign?.isConnected) return;
  const s = sign.getBoundingClientRect(), top = $("app").getBoundingClientRect().top;
  document.documentElement.style.setProperty("--ride-sign-b", Math.round(s.bottom - top) + "px");
  card.classList.remove("below-sign");
  let hit = false;
  if (innerWidth > 640 && !card.hidden) {
    const c = card.getBoundingClientRect();
    hit = c.left < s.right + 8 && c.right > s.left - 8 && c.top < s.bottom + 8 && c.bottom > s.top - 8;
  }
  card.classList.toggle("below-sign", hit);
}
addEventListener("resize", () => { if (riding) rideSignFit(); });
// riding along: the card's list of stops folds away with a tap on the chevron in its head (kept), so the view is free
function rideFoldButton() {
  const card = $("card");
  let b = $("cardFold");
  if (!b) {
    b = document.createElement("button"); b.id = "cardFold"; b.type = "button"; b.className = "card-fold";
    b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
    b.addEventListener("click", () => { const k = !card.classList.contains("ride-fold"); localStorage.setItem("tv-ride-fold", k ? "on" : "off"); if (riding) riding.egoFolded = false; card._sheet ? card._sheet.change(() => b._set(k)) : b._set(k); });
    $("cardClose").before(b);
  }
  const setFold = b._set = (k) => { card.classList.toggle("ride-fold", k); b.setAttribute("aria-expanded", String(!k)); b.setAttribute("aria-label", tr(k ? "Streifen ausklappen" : "Streifen einklappen")); b.title = b.getAttribute("aria-label"); };
  setFold(localStorage.getItem("tv-ride-fold") === "on");
}
// riding in the driver's or the side view: the blips and saved places off the map (drawn over everything, they shone
// through the tram and the houses); back as they were after
function rideBlips(on) {
  try {
    if (on && !rideBlips.was) {
      rideBlips.was = new Map();
      for (const l of map.getStyle().layers) if (l.type === "symbol" && ["pois", "favs", "transit-stops", "events"].includes(l.source)) {
        rideBlips.was.set(l.id, map.getLayoutProperty(l.id, "visibility") || "visible");
        map.setLayoutProperty(l.id, "visibility", "none");
      }
    } else if (!on && rideBlips.was) {
      for (const [id, v] of rideBlips.was) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v);
      rideBlips.was = null;
    }
  } catch { /* the style is being replaced */ }
}
function stopRide() {
  if (!riding) return;
  // (getting off ends what the ride was saying, the next stop or the line's notes; a navigation's voice stays)
  if (!nav.on) stopVoice();
  setView("top");
  $("cardEgo").hidden = true; $("cardSide").hidden = true; if ($("cardRoom")) $("cardRoom").hidden = true;
  $("cardRide").parentElement.classList.remove("snug", "wrap");
  cancelAnimationFrame(riding.raf);
  riding.sign?.remove();
  riding.fit?.disconnect(); $("card").classList.remove("below-sign"); document.documentElement.style.removeProperty("--ride-sign-b");
  $("rideRecenter").hidden = true;
  const pad = riding.pad;
  riding = null;
  if (!following) followGate(false);
  document.body.classList.remove("riding");
  viewOnlyFor();
  hashQuiet(false);
  try { map.scrollZoom.enable(); map.touchZoomRotate.enable(); } catch {}
  rideBlips(false);
  // (in the apps the announcements go on after the camera's ride: the button still ends them)
  $("cardRide").textContent = tr(appRideFor(shownVehicle) ? "Fahrt beenden" : "Mitfahren");
  restorePadding(pad);
  camLimits();
  followButton();
}
// a drag, a turn or a tilt by hand lets the camera go: the person looks around, the ride and its announcements go on,
// and "Zurück zum Fahrzeug" brings the camera back (the camera's own moves have no original event). Getting off is
// the button or closing the card. A pinch or the wheel only changes how close: a pinch turns a little too, which
// must not count as a turn while the fingers are zooming
for (const ev of ["dragstart", "rotatestart", "pitchstart"]) map.on(ev, (e) => {
  if (!riding || !e.originalEvent || riding.free) return;
  if (ev !== "dragstart" && performance.now() - (riding.pinchAt || 0) < 400) return;
  riding.free = true; $("rideRecenter").hidden = false;
});
map.on("zoom", (e) => { if (riding && e.originalEvent) { riding.pinchAt = performance.now(); riding.zoom = Math.max(13.5, Math.min(ZOOM_CLOSE - 0.5, map.getZoom())); } });
$("rideRecenter").addEventListener("click", () => {
  if (!riding) return;
  // back to the ride's own view: its first zoom (a pinch or the wheel while looking around changed riding.zoom), eased
  if (!riding.ego && !riding.side) riding.back = { t: performance.now(), c: map.getCenter(), z: map.getZoom(), p: map.getPitch() };
  riding.zoom = riding.zoom0 ?? riding.zoom;
  riding.free = false; riding.bear = null; riding.lookB = 0; riding.lookP = 0; $("rideRecenter").hidden = true;
});
// looking around from the cab: a drag (mouse or finger) turns the head, left and right all the way, up and down a little;
// the seat stays where it is, and the button brings the view back to the road ahead
{
  let look = null;
  const box = map.getCanvasContainer();
  box.addEventListener("pointerdown", (e) => { if (!(riding?.ego || riding?.side) || !e.isPrimary) return; look = { x: e.clientX, y: e.clientY, b: riding.lookB || 0, p: riding.lookP || 0 }; });
  box.addEventListener("pointermove", (e) => {
    if (!look || !(riding?.ego || riding?.side) || !e.isPrimary) return;
    // (from the cab as turning one's head: a drag right looks right, as in the cockpit; beside it the view is pulled round)
    riding.handAt = performance.now();
    riding.lookB = look.b + (riding.ego ? 1 : -1) * (e.clientX - look.x) * 0.25;
    riding.lookP = Math.max(-34, Math.min(1 - (riding.cab?.rest || 0), look.p - (e.clientY - look.y) * 0.15));
    if (Math.abs(riding.lookB) > 2 || riding.lookP < -2) $("rideRecenter").hidden = false;
  });
  for (const ev of ["pointerup", "pointercancel"]) box.addEventListener(ev, () => { look = null; });
}
addEventListener("keydown", (e) => { if (riding && e.key === "Escape") stopRide(); if (flying && e.key === "Escape") stopFly(); });

/* ---------- only the view ("Nur Aussicht", Bogen "Mitfahren: Fahrersicht und nur Aussicht"): riding or flying along,
   one small button top right (riding: the first of the camera's buttons; flying: in the strip, beside its fold)
   hides everything over the view, the card, the stop sign, the strips, the buttons, the radar and the footer, and
   stays as the one way back, pressed. A tap on the view (not a drag, which looks round, nor a pinch) or Escape brings
   it all back. Kept for the session: the next ride or flight starts the way the last one was left ---------- */
const VIEW_ONLY_KEY = "tv-view-only";
let viewOnlyTold = false;
function setViewOnly(on, quiet = false) {
  on = !!on && !!(riding || flying);
  const was = document.body.classList.contains("view-only");
  document.body.classList.toggle("view-only", on);
  const label = tr(on ? "Alles wieder zeigen" : "Nur Aussicht");
  for (const b of document.querySelectorAll("#viewOnly, .fly-view-only")) { b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", label); b.title = label; }
  if (quiet) return;
  try { sessionStorage.setItem(VIEW_ONLY_KEY, on ? "on" : "off"); } catch {}
  // (once a session, the way back said; the note itself goes after its few seconds)
  // (small at the bottom edge and gone after two seconds: in the middle of the picture it hid the view it spoke of)
  if (on && !was && !viewOnlyTold) {
    viewOnlyTold = true;
    let told = false;
    try { told = sessionStorage.getItem("tv-view-only-told") === "1"; sessionStorage.setItem("tv-view-only-told", "1"); } catch {}
    if (!told) {
      flash(tr("Nur die Aussicht. Tippe auf die Ansicht, um alles wieder zu zeigen."));
      const n = $("notice"); n.classList.add("notice-low");
      clearTimeout(flash.t); flash.t = setTimeout(() => { n.hidden = true; n.classList.remove("notice-low"); }, 2400);
    }
  }
  if (!on && was) followButton();
}
// a ride or a flight begins (as the session left it) or ends (all shown again, the session's choice kept)
function viewOnlyFor() {
  let keep = false;
  try { keep = sessionStorage.getItem(VIEW_ONLY_KEY) === "on"; } catch {}
  if (riding || flying) { viewOnlyTold ||= keep; setViewOnly(keep, true); } else setViewOnly(false, true);
}
$("viewOnly")?.addEventListener("click", () => setViewOnly(!document.body.classList.contains("view-only")));
{
  // (on the map's own box, before MapLibre's: the tap that brings the buttons back opens nothing under it)
  const box = map.getContainer(), downs = new Map();
  let tap = null, swallow = 0;
  box.addEventListener("pointerdown", (e) => {
    downs.set(e.pointerId, e);
    tap = document.body.classList.contains("view-only") && downs.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  }, true);
  box.addEventListener("pointermove", (e) => { if (tap?.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null; }, true);
  const up = (e) => {
    downs.delete(e.pointerId);
    if (e.type !== "pointerup" || tap?.id !== e.pointerId || performance.now() - tap.t > 600) { if (tap?.id === e.pointerId) tap = null; return; }
    tap = null; swallow = performance.now();
    setViewOnly(false);
  };
  box.addEventListener("pointerup", up, true); box.addEventListener("pointercancel", up, true);
  box.addEventListener("click", (e) => { if (performance.now() - swallow < 800) { swallow = 0; e.stopPropagation(); e.preventDefault(); } }, true);
}
// (Escape leaves the view on its own first; a second Escape ends the ride or the flight)
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !document.body.classList.contains("view-only")) return;
  e.stopImmediatePropagation(); setViewOnly(false);
}, true);

/* ---------- flying along with an aircraft ("Mitfliegen") ----------
   As riding along with a tram: the camera follows the aircraft where it is drawn (air.poseNow: the same dead-reckoned
   pose as the model, a frame ahead so it never lags), smoothed in its turns. Three views: behind and a little above it
   (Verfolger, the default; the further back the faster and higher it flies, so in cruise the ground reads below), in
   the cockpit (the model itself not drawn), or beside it. A drag looks round without moving the camera; "zurück"
   brings the view back. A strip at the top in the ride's style (callsign in the airline's colour, the route with its
   progress and times, height, speed and course), the views, the route on the map and Aussteigen at the bottom. The
   relay reads the aircraft's area first while one flies along (air.ride). Gone from the readings: it fades, and the
   ride ends with a short note; landing, the readings still to come are played first (it is drawn behind them near the
   ground), and a landing whose readings stopped on the runway rolls on, turns off and stops before the ride ends (see
   flyStep). The link (&flug=hex&mitfliegen) opens the same ride */
// (flying: declared at the top, see below)
function startFly(hex, { info = null, view = "chase" } = {}) {
  const a = air?.get(hex);
  if (!a) return false;
  if (riding) stopRide();
  if (flying) stopFly(true);
  closeCard();
  flying = { hex, view, info, label: a.label, colour: a.colour, bear: null, lookB: 0, lookP: 0, t: performance.now(), lostAt: 0, cam: null, raf: 0,
    pad: map.getPadding(), route: airRouteOn(), infoAt: 0, clamp: map.getCenterClampedToGround?.() ?? true };
  document.body.classList.add("flying");
  // (the cabin's sound starts only inside a tap on iPhones, and its own AudioContext comes a moment later, after the
  // tap that started the flight: the audio opened now, as playback (also with the ring switch on silent), and the
  // cabin woken by the next touch if it still sleeps)
  if (flySound()) unlockAudio();
  addEventListener("pointerdown", wakeCabin, true);
  flyQuiet(true);
  // (the camera looks at the aircraft where it flies, its centre up there: MapLibre pulls the centre down to the
  // ground unless told not to, and the chase camera then aimed at the ground under the aircraft, the cockpit's sat a
  // few metres over the fields)
  map.setCenterClampedToGround?.(false);
  air.ride(hex);
  // (the map's own dragging, turning and zooming off while flying along: a drag looks round instead, see below)
  flying.handlers = ["dragPan", "dragRotate", "scrollZoom", "touchZoomRotate", "touchPitch", "keyboard", "doubleClickZoom"].filter((k) => map[k]?.isEnabled?.());
  for (const k of flying.handlers) map[k].disable();
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  buildFlyHud();
  camLimits();
  flyInfo();
  // the cabin's sound (site/cabin.mjs): only with the map's sound on (the voice switch) and the strip's own on
  import(`./cabin.mjs?v=${V}`).then((m) => {
    if (flying?.hex !== hex) return;
    flying.cabin = m.createCabin();
    wakeCabin();
    flying.cabin.setKind(m.engineKind(a.model, a.cls, a.t));
    flying.cabin.mute(!flySound());
  }).catch(() => {});
  flyView(view);
  viewOnlyFor();
  flying.raf = requestAnimationFrame(flyStep);
  return true;
}
// flying along, quieter work for the phone: (1) the map's tiles no finer than the view's own zoom. The camera's middle is
// up at the aircraft, so MapLibre took the ground for tens of metres away and asked for levels 15 to 21 of tiles that end
// at 14: the same tile fetched and parsed again for every level as the camera neared it (at cruise 784 fetches in ten
// seconds, with this 84, the picture the same). (2) The address bar not rewritten three times a second (the view is
// written once the flight ends). Every source is wrapped, also those added during the flight
function flyQuiet(on) {
  // (MapLibre's own defaults put in place once, on entry: called again they replaced every wrapped function with a fresh
  // default, and the cap was gone within the first second of a flight. After that only what is not wrapped yet)
  const wrap = (reset) => {
    try {
      if (reset) map.setSourceTileLodParams?.(9.314, 3);
      let changed = false;
      for (const id of Object.keys(map.style?.tileManagers || {})) {
        const src = map.getSource(id);
        if (!src || typeof src.calculateTileZoom !== "function" || src.calculateTileZoom.fly) continue;
        // (the map's own GeoJSON (districts, lines, stops, runways, ...) no finer than 14 either: cut at 18 by default, each
        // of ten such sources had some 25 tiles in the cockpit's view at its tilt, mostly empty, each one cut by the worker,
        // masked and drawn per layer. At 14 their lines are as sharp)
        const own = src.calculateTileZoom, M = src.type === "geojson" ? Math.min(14, src.maxzoom ?? 14) : src.maxzoom ?? 14;
        src.flyLod = own;
        // (never finer than the source's own tiles: zoomed in close to the aircraft the view's zoom is 19 or 20, and every
        // level above 14 was the same tile parsed again: the chase view lagged as one zoomed in)
        // (and no finer than the ground nearest the camera needs, see flyTileCap: n is the view's zoom in the source's tiles)
        // (in the 3D cockpit from the eye's real height over the ground, see ckTileZoom; until the first step has placed
        // the eye, a quarter of the middle's distance, about the resting tilt's)
        src.calculateTileZoom = (n, r, i, a, fov) => {
          const ck = flying?.ck3 && flying.view === "cockpit" ? flying.ck3 : null;
          const E = ck?.eye && !(CK3_TEST && window.__ckOldLod) ? ckTileZoom(ck.eye, n, r, a, fov) : own(n, r, ck ? a * 0.25 : i, a, fov), C = Math.min(M, n + flyTileCap());
          return E > C ? C : E === E ? E : Math.min(M, n);
        };
        src.calculateTileZoom.fly = true; changed = true;
      }
      if (changed) map._update?.(true);
    } catch { /* an older MapLibre: everything as before */ }
  };
  const unwrap = () => {
    try {
      for (const id of Object.keys(map.style?.tileManagers || {})) { const src = map.getSource(id); if (src?.flyLod) { src.calculateTileZoom = src.flyLod; delete src.flyLod; } }
      map._update?.(true);
    } catch { /* as above */ }
  };
  // (and the map's own limits, Austria's box and the least zoom of a city page, lifted while flying along: a long
  // flight leaves them, and far out the whole route is the point; put back after)
  try {
    if (on) { flyQuiet.lim = { b: map.getMaxBounds(), z: map.getMinZoom() }; map.setMaxBounds(null); map.setMinZoom(1.2); air?.setMinZoom?.(1); }
    else if (flyQuiet.lim) { const l = flyQuiet.lim; flyQuiet.lim = null; air?.setMinZoom?.(null); map.setMinZoom(l.z); if (l.b) map.setMaxBounds(l.b); }
  } catch { /* as before */ }
  if (on) {
    wrap(true); map.on("sourcedata", flyQuiet.more = () => { if (flying) wrap(false); });
    flyGate(true); flyPixels(true); flyBlips(true); mini?.fly(true); real?.fly(flying?.view || "chase");
    hashQuiet(true);
  } else {
    unwrap(); if (flyQuiet.more) map.off("sourcedata", flyQuiet.more);
    flyGate(false); flyPixels(false); flyBlips(false); mini?.fly(false); real?.fly(false);
    hashQuiet(false);
  }
}
/* the 3D cockpit's tiles, how fine each one is: from where the eye really is. MapLibre takes the ground for the plane of
   the map's middle, and the cockpit's middle floats 300 m along the line of sight (see flyStep), some 90 m under the eye
   at the resting look. Before, the eye was taken for a quarter of that distance (75 m) over the ground at any height:
   at cruise MapLibre took the land ahead for seen almost edge-on, and its tilt term made it about two zoom levels
   coarser than its own sum with the real height (an eye 4.8 km up: z 9.3, 7.2 and 5.9 for 10, 30 and 60 km ahead
   against 11.1, 9.2 and 7.9), and the ground under the aircraft as fine as the source goes (Miniatur's photo at z 19,
   4.8 km below: 11 MB fetched for one view): the fields and forests as blocks with steps, the photo smeared, the
   villages on final without their houses (z 12 has none). Here MapLibre's own sum with the eye's real height h: the tile's
   distance m from the eye, the zoom at which its texels are as large as a CSS pixel there (the map's zoom n is that
   for the middle, at distance a), MapLibre's own tilt term for this field of view (s / 2 times log2 of the cosine,
   s 0.66 at a phone's 84 degrees), and on top `bias` levels (ckSharp): the drawn picture has two device pixels per
   CSS pixel. On the runway (h 6 m) the ground ahead is truly edge-on: there the tilt may take no more than 1.5
   levels, or the taxiways a kilometre off went to z 12. eye: { h, D, bias } metres, the eye over the ground and the
   middle's distance (their ratio gives the world's units per metre); r, a in world units, fov in degrees */
function ckTileZoom(eye, n, r, a, fov) {
  const H = (a * Math.max(1, eye.h)) / eye.D, m = Math.hypot(r, H), R = Math.PI / 180;
  if (!(m > 0)) return n;
  const s = 2 * ((9.314 - 1) / Math.log2(Math.cos((89.25 - fov) * R) / Math.cos(89.25 * R)) - 1);
  return n + Math.log2(a / m / Math.max(0.5, Math.cos((fov / 2) * R))) + Math.max(-1.5, (s / 2) * Math.log2(H / m)) + eye.bias;
}
// how many levels finer than MapLibre's own sum (see ckTileZoom): half a level, none when saving power. Not by the
// ratio drawn now: that moves by quarter steps when frames come late (flyPace), and every tile would be chosen anew
// just then
const ckSharp = () => (CK3_TEST && window.__ckBias != null ? window.__ckBias : flySaving() ? 0 : 0.5);
// flying along, how many zoom levels the tiles may lie below the view's zoom: the view's zoom belongs to its middle,
// which the cockpit puts 300 m along the line of sight and the chase camera on the aircraft, both up in the air. The
// ground is nowhere nearer than the camera's height over it, so no tile needs to be finer than there. Looking down from
// a cruising aircraft (the map's tilt about 35 degrees, its zoom 16 for the middle 300 m away) MapLibre took the whole
// ground in view at zoom 14, over 1,100 tiles per source and 10,000 in all, and removing them on the next look round
// took one task of 14 seconds on a 4x slowed phone: the hang "looking down". Read once per frame of the camera
// (MapLibre 6 has neither map.transform nor getFreeCameraOptions: there it caps nothing, and what keeps that hang away
// is the cockpit's middle going down to the ground looking down, see flyStep)
// Realistisch, while the land has its height (site/realistisch.mjs): how many metres the camera stands higher, with
// the aircraft, than over a flat map
const flyLift = (P, dt) => (real?.on ? real.flyLift(P.lon, P.lat, P.h ?? 0, dt) : 0);
function flyTileCap() {
  const t = map.transform, key = t ? `${t.zoom}|${t.pitch}|${t.bearing}|${t.elevation}|${t.center?.lng}|${t.center?.lat}` : "";
  if (key === flyTileCap.key) return flyTileCap.v;
  flyTileCap.key = key; flyTileCap.v = 99;
  try {
    // (the camera's height over the ground and its distance to the middle, metres; the cap half a level finer than the
    // ground right under the camera needs)
    const h = map.getFreeCameraOptions().position.toAltitude() - (real?.lift || 0), d = t.cameraToCenterDistance / t.pixelsPerMeter;
    if (Number.isFinite(h) && Number.isFinite(d) && d > 0 && h > d) flyTileCap.v = 0.5 - Math.log2(h / d);
  } catch { /* an older MapLibre: no cap */ }
  return flyTileCap.v;
}
// the 3D cockpit's far plane, how far out the map is drawn: MapLibre puts it from the map's middle, by how far its
// horizon lies above the middle, and the cockpit's middle floats 300 m along the line of sight (see flyStep), so it went
// with the look. Over the ground straight ahead: on the runway 3 km looking a little down, 18.5 km level, 39 km up; on
// final 0.9 to 70 km; at cruise 15 to 940 km: the map ended in a line well under the horizon, sky in between, as the
// head went down. In the cockpit
// it ends at a fixed distance over the ground instead, from the eye's height h alone: MapLibre's own looking level (178
// times the height and 700 m), at least that of 200 m up (36 km on the runway: the city and the hills round the
// airport). The far plane at that ground's depth along the look. MapLibre 6 has no call for it: written into its
// camera's state (nearFarZOverride, in pixels at the map's zoom, so again after every jumpTo); h null clears it
function flyFar(h) {
  try {
    const s = map._camera?._store, cam = s?.getState?.()?.camera, v = cam?.view;
    if (!v || !("nearFarZOverride" in v)) return;
    let o = null;
    // (the world page's globe only once it is drawn flat, as it is this close: while it is round the field also feeds the
    // globe's camera, in units of its own)
    if (h != null && (cam.projection === "mercator" || cam.projectionTransition === 0)) {
      const R = Math.PI / 180, p = v.pitchInRadians ?? map.getPitch() * R, ppm = (v.tileSize * 2 ** v.zoom) / (40075016.686 * Math.cos(v.center.lat * R));
      const X = Math.min(178 * Math.max(h, 200) + 700, real?.far ?? Infinity), nearZ = v.height / 50, farZ = (X * Math.sin(p) + h * Math.cos(p)) * ppm;
      if (Number.isFinite(farZ) && Number.isFinite(nearZ)) o = { nearZ, farZ: Math.max(nearZ * 4, farZ) };
    }
    const w = v.nearFarZOverride;
    if (o ? w && w.nearZ === o.nearZ && Math.abs(w.farZ - o.farZ) <= o.farZ * 1e-6 : !w) return;
    s.setState({ camera: { ...cam, view: { ...v, nearFarZOverride: o } } });
  } catch { /* another MapLibre: its own far plane */ }
}
// the address bar not rewritten with every frame while a camera of its own moves the map (flying, riding along: the
// map's hash wrote it three times a second, each a history.replaceState, 1.4 % of a 4x slowed phone's time in the
// tram's cab); written once when it ends
function hashQuiet(on) {
  const hash = map._hash;
  try {
    if (!hash?._updateHash || !on === !hashQuiet.off) return;
    hashQuiet.off = on;
    if (on) map.off("moveend", hash._updateHash);
    else { map.on("moveend", hash._updateHash); hash._updateHash(); }
  } catch { /* an older MapLibre: as before */ }
}
function stopFly(quiet = false, note = "") {
  if (!flying) return;
  const f = flying;
  // (a sentence still being said goes with the flight, unless a navigation runs: its voice is its own)
  if (!nav.on) stopVoice();
  cancelAnimationFrame(f.raf);
  // (where the aircraft is drawn now, before flying along lets go of it: the view afterwards is aimed at it)
  let pose = null; try { pose = air?.poseNow?.(f.hex, performance.now()) || null; } catch {}
  flying = null;
  f.ctlSize?.disconnect();
  f.over?.remove();
  f.hud?.remove(); f.ctl?.remove(); f.dep?.stop(); f.arr?.stop(); f.cabin?.close(); f.cockpit?.remove(); inCockpit(false);
  if (f.cockpit?.fit) removeEventListener("resize", f.cockpit.fit);
  cockpit3dOff(f);
  cockpitSky(f, false);
  air?.ride(null); air?.hide(null); air?.showRoute(null);
  for (const k of f.handlers || []) map[k]?.enable();
  document.body.classList.remove("flying");
  viewOnlyFor();
  removeEventListener("pointerdown", wakeCabin, true);
  flyQuiet(false);
  try { map.jumpTo({ elevation: 0 }); } catch {}
  map.setCenterClampedToGround?.(f.clamp);
  camLimits();
  map.setPadding(f.pad || { top: 0, bottom: 0, left: 0, right: 0 });
  // (getting off: the aircraft stays in sight. Its drawn height sets how far out the view goes (zoom 14 near the ground,
  // about 10 at cruise height, where a view at 14 had it far above the top of the screen), and the middle is put where
  // the aircraft is seen, as following it does)
  if (!quiet) {
    const pitch = Math.min(50, map.getPitch()), bearing = map.getBearing();
    const h = pose && Number.isFinite(pose.lat) ? Math.max(0, pose.drawnH ?? pose.h ?? 0) : 0;
    const zoom = Math.min(map.getZoom(), 14, Math.max(8.5, 14 - Math.log2(Math.max(1, h / 500))));
    const center = pose && Number.isFinite(pose.lat) ? followSight(pose.lon, pose.lat, h, pitch, bearing) : map.getCenter();
    map.easeTo({ center, pitch, zoom, bearing, duration: reduceMotion ? 0 : 900 });
  }
  if (note) flash(note);
}
// the flight's details for the strip: the route and the times (/flight, now and every 30 s), and the route on the map
async function flyInfo() {
  const f = flying;
  if (!f) return;
  f.infoAt = Date.now();
  const j = await flightInfo(f.hex, false, "2");
  if (flying !== f || !j) return;
  f.info = { ...f.info, ...j, route: j.route || f.info?.route || null, before: j.before || f.info?.before || null };
  if (j.now) f.off = j.now - Date.now() / 1000;
  flyRoute();
}
function flyRoute() {
  const f = flying;
  if (!f) return;
  air.showRoute(f.route ? airRouteSel(f.hex, f.info) : null);
  f.routeBtn?.setAttribute("aria-pressed", String(f.route));
}
function buildFlyHud() {
  const f = flying;
  const hud = el("header", "fly-strip"), head = el("div", "fly-head"), cs = el("span", "fly-cs", f.label), text = el("div", "fly-text");
  f.phase = el("small", "", tr("Mitfliegen")); f.title = el("b", "", f.label); f.over = el("div", "fly-over"); f.over.hidden = true;
  text.append(f.phase, f.title); head.append(cs, text);
  // (a tap on the strip folds it to one slim line, the windscreen free; again opens it. Remembered; with nothing
  // remembered it starts folded in the cockpit on a phone)
  const fold = el("button", "fly-fold"); fold.type = "button"; fold.setAttribute("aria-label", tr("Streifen einklappen"));
  fold.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 9 L7 5 L11 9"/></svg>';
  // (only the view: the same as the camera's first button while riding along, see setViewOnly; a tap on it does not fold
  // the strip)
  const only = el("button", "fly-view-only"); only.type = "button";
  only.innerHTML = $("viewOnly")?.innerHTML || "";
  only.addEventListener("click", (e) => { e.stopPropagation(); setViewOnly(!document.body.classList.contains("view-only")); });
  head.append(only, fold);
  hud.addEventListener("click", () => { const k = !hud.classList.contains("folded"); localStorage.setItem("tv-fly-strip", k ? "folded" : "open"); flyFold(k, true); });
  f.fold = fold;
  cs.style.background = f.colour; cs.style.color = air.ink?.(f.colour) || "#FFFFFF";
  const prog = el("div", "fly-prog"); f.from = el("span", "fly-code"); f.to = el("span", "fly-code"); const bar = el("span", "fly-bar"); f.done = el("span");
  bar.append(f.done); prog.append(f.from, bar, f.to);
  f.times = el("div", "fly-times"); f.t1 = el("span"); f.t2 = el("span"); f.times.append(f.t1, f.t2);
  const vals = el("dl", "fly-vals"), tile = (label) => { const d = el("div"), dd = el("dd"); d.append(el("dt", "", label), dd); vals.append(d); return dd; };
  f.vh = tile(tr("Höhe")); f.vv = tile(tr("Tempo")); f.vk = tile(tr("Kurs"));
  // (the aircraft's data and its licence, while the footer's Quellen step aside: small, in the open strip only; a tap on
  // a link opens it and does not fold the strip)
  const credit = el("p", "fly-credit", tr("Daten") + ": "), link = (t, href) => Object.assign(el("a", "", t), { href, target: "_blank", rel: "noopener" });
  credit.append(link("adsb.fi", "https://adsb.fi"), ", ", link("adsb.lol", "https://adsb.lol"), " (", link("ODbL", "https://opendatacommons.org/licenses/odbl/"), ")");
  credit.addEventListener("click", (e) => e.stopPropagation());
  // (and, in the same line, that the data come from volunteers and are not for flying)
  hud.append(head, prog, f.times, vals, airNote(credit));
  const ctl = el("nav", "fly-ctl"), views = el("div", "fly-views");
  views.setAttribute("role", "group");
  f.viewBtns = {};
  for (const [v, label] of [["chase", "Verfolger"], ["cockpit", "Cockpit"], ["side", "Seite"]]) {
    const b = el("button", "", tr(label)); b.type = "button"; b.addEventListener("click", () => flyView(v)); views.append(b); f.viewBtns[v] = b;
  }
  // (the cockpit's deck in 3D or the drawn frame: shown while the cockpit is chosen, remembered)
  const deck = el("div", "fly-deck"); deck.setAttribute("role", "group"); deck.setAttribute("aria-label", tr("Cockpit"));
  f.deckBtns = {};
  for (const k of ["3d", "2d"]) {
    const b = el("button", "", k.toUpperCase()); b.type = "button";
    b.addEventListener("click", () => { localStorage.setItem("tv-cockpit", k); flyDeckButtons(); cockpitOverlay(f); });
    deck.append(b); f.deckBtns[k] = b;
  }
  // (the map's labels in the cockpit, the reader's choice, kept: off by default, the view out of the windows clean)
  const lab = el("button", "fly-lab", "Aa"); lab.type = "button"; lab.title = tr("Beschriftung"); lab.setAttribute("aria-label", tr("Beschriftung"));
  lab.setAttribute("aria-pressed", String(localStorage.getItem("tv-ck-labels") === "on"));
  lab.addEventListener("click", () => {
    const on = localStorage.getItem("tv-ck-labels") !== "on";
    localStorage.setItem("tv-ck-labels", on ? "on" : "off"); lab.setAttribute("aria-pressed", String(on));
    if (document.body.classList.contains("in-cockpit")) { inCockpit(false); inCockpit(true); }
  });
  deck.append(lab);
  f.deck = deck;
  // (its word in a span of its own: on a narrow phone in the cockpit, beside the 3D/2D switch, only the dot shows)
  const rb = el("button", "fly-route"); rb.type = "button"; rb.setAttribute("aria-label", tr("Route")); rb.append(el("span", "fly-dot"), el("span", "fly-word", tr("Route")));
  rb.querySelector(".fly-dot").style.background = f.colour;
  rb.addEventListener("click", () => { f.route = !f.route; localStorage.setItem("tv-air-route", f.route ? "on" : "off"); flyRoute(); });
  f.routeBtn = rb;
  const out = el("button", "fly-out", tr("Aussteigen")); out.type = "button"; out.addEventListener("click", () => stopFly());
  // the sound in the aircraft: on or off (remembered; and nothing at all while the map's sound is off)
  const snd = el("button", "fly-sound"); snd.type = "button"; snd.setAttribute("aria-label", tr("Ton im Flugzeug"));
  snd.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9 H8 L13 5 V19 L8 15 H4 Z"/><path class="w" d="M16.5 9 C 18 10.5, 18 13.5, 16.5 15"/><path class="w" d="M19 6.5 C 22 9.5, 22 14.5, 19 17.5"/></svg>';
  snd.setAttribute("aria-pressed", String(flySound()));
  snd.addEventListener("click", () => { localStorage.setItem("tv-fly-sound", flySound() ? "off" : "on"); snd.setAttribute("aria-pressed", String(flySound())); f.cabin?.mute(!flySound()); if (flySound()) wakeCabin(); });
  const back = el("button", "fly-back", tr("Ansicht zurücksetzen")); back.type = "button"; back.hidden = true;
  back.addEventListener("click", () => { f.lookB = 0; f.lookP = 0; f.ckZoom = 1; f.far = 1; back.hidden = true; });
  f.back = back;
  ctl.append(back, el("div", "fly-row"), out);
  ctl.querySelector(".fly-row").append(views, deck, rb, snd);
  // (the place below, in the cockpit only: a calm line of its own in the sky under the strip, not in the strip)
  $("app").append(hud, ctl, f.over);
  // (the place's name, bottom right, stands above the buttons while flying along: see app.css .flying .where)
  f.ctlSize = new ResizeObserver(() => document.documentElement.style.setProperty("--fly-ctl-h", ctl.offsetHeight + "px"));
  f.ctlSize.observe(ctl);
  f.hud = hud; f.ctl = ctl;
}
const flySound = () => voice.on && localStorage.getItem("tv-fly-sound") !== "off";
function wakeCabin() {
  const c = flying?.cabin?.ctx;
  if (!c || !flySound()) return;
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
  if (c.state !== "running") c.resume?.().catch(() => {});
}
// the cabin's announcements, at the real phases, with what is known and nothing made up: the airline, the
// destination, the flight time left, the height, the local time there where its time zone is known. German or
// English as the page is, the words from site/cabin.mjs (cabinWords: numbers and times written out, the places' and
// airlines' names as a crew says them); in other languages the chime only. Said by the map's own voice through the
// cabin's PA: the chime rings when the sentence is ready, the voice comes in as it fades
// (who says it: the captain from the flight deck, else the cabin crew; with the seat belt sign's single chime; an
// Austrian or German carrier says it in German and then in English when the page is German)
const CAPTAIN = new Set(["welcome", "descent", "goaround"]), SIGN = new Set(["belts", "descent"]), DACH = /^(AUA|DLH|EWG|SWR|CFG|EDW|OCN|CLH)/;
function cabinSay(f, key, facts) {
  if (!f.cabin || f.said?.has(key)) return;
  (f.said ??= new Set()).add(key);
  (f.saidAt ??= {})[key] = f.paAt = Date.now();
  if (!flySound()) return;
  const capt = CAPTAIN.has(key), opts = { sign: SIGN.has(key) };
  const langs = LANG === "de" && DACH.test(facts.cs || "") ? ["de", "en"] : [LANG];
  const lines = voice.on && HAS_VOICE ? langs.map((l) => [l, f.cabin.words(l, key, facts)]).filter(([, t]) => t) : [];
  if (!lines.length) { f.cabin.announce(null, 0, undefined, opts); return; }
  // (German: the German voice, DE-M for the captain, DE-F for the crew; English: the English voice's male "M2" or female
  // "F2", the names tts/en.mjs maps to its voices, or the voice picked in the settings when it is the role's: see roleVoice)
  const make = ([l, text]) => (l === "de"
    ? loadVoice()?.then(() => voice.engine?.synthesize(text, capt ? 1 : 0))
    : enVoice().then((e) => e?.synthesize(text, { voice: roleVoice(capt), speed: 0.95, pitchShift: capt ? -0.15 : 0 })));
  // (a voice that fails, or takes more than 15 s for the sentence once it is loaded: the chime alone. The first load
  // may take a minute on a phone; the announcement waits for it)
  let rung = false;
  const ring = (rs) => {
    if (rung || flying !== f || !flySound()) return;
    rung = true;
    const ok = (rs || []).filter((r) => r?.audio?.length && r.rate === rs[0].rate);
    if (!ok.length) { f.cabin.announce(null, 0, undefined, opts); return; }
    // (the languages one after the other, 0.7 s apart)
    const gap = Math.round(ok[0].rate * 0.7), out = new Float32Array(ok.reduce((t, r) => t + r.audio.length, 0) + gap * (ok.length - 1));
    let at = 0; for (const r of ok) { out.set(r.audio, at); at += r.audio.length + gap; }
    f.cabin.announce(out, ok[0].rate, undefined, opts);
  };
  setTimeout(() => ring(null), 75000);
  Promise.all(lines.map(make)).then(ring, () => ring(null));
}
// the phase it is in, for the engines' sound and the announcements; the cockpit's cues on final
function flyPhase(f, a, P) {
  const r = f.info?.route || a.route, ft = a.alt ?? 0, st = /^([LDG]):/.exec(a.st || "")?.[1];
  let ph;
  if (a.ground) ph = (a.gs ?? 0) > 40 ? (f.wasAir ? "rollout" : "takeoff") : (a.gs ?? 0) > 3 ? "taxi" : "parked";
  else if (st === "G" || a.goAround) ph = "goaround";
  else if ((a.vr ?? 0) > 500) ph = ft < 3000 ? "takeoff" : "climb";
  else if ((a.vr ?? 0) < -500) ph = st === "L" || ft < 8000 ? "approach" : "descent";
  else ph = ft > 20000 ? "cruise" : (f.phase0 || "cruise");
  // (on the runway with a transponder that already says "in the air": the strip's roll (airPhaseNow), the take-off's or
  // the landing's sounds, not the cruise's; and it has not flown yet)
  const rolling = !a.ground && ON_GROUND.has(f.stripPh);
  if (rolling) ph = f.stripPh === "lineup" ? "taxi" : f.stripPh;
  f.phase0 = ph;
  f.cabin?.phase(ph, { ground: a.ground || rolling, gs: a.gs, h: P?.h, gear: P?.gear, gearDown: P?.gearDown, gearT: P?.gearT });
  if (!a.ground && !rolling) f.wasAir = true;
  // (the announcements: what is known, put in words by cabinWords)
  const city = r?.to ? r.to.city || r.to.name || r.to.icao : "";
  const leftS = r?.to && (a.gs ?? 0) > 60 ? (gcm(a, r.to) * 1.25) / ((a.gs ?? 0) * KN) : 0;
  const vars = { airline: a.airline || f.info?.airline?.name || "", city, tz: f.info?.route?.to?.tz, left: leftS, ft };
  // (the cabin's announcements due now: site/cabin.mjs cabinNext, from what the flight shows)
  vars.cs = a.cs || "";
  for (const key of f.cabin?.next?.(f, { now: Date.now(), ground: a.ground, ft, vr: a.vr ?? 0, gs: a.gs ?? 0, ph, landing: st === "L", h: P?.h ?? 0, left: leftS,
    near: !!(r?.to && gcm(a, r.to) < 60000), city: !!city }) || []) cabinSay(f, key, vars);
  // (in the cockpit: the autopilot let go once per flight, as crews do. A hand-flown landing: on final somewhere between
  // 1,000 and 500 ft above the field, each flight its own height; after an autoland (one flight in six) only on the
  // runway, once slowed below 60 kt. Its cue by type: site/cabin.mjs apDisconnect)
  if (f.view === "cockpit" && f.cabin && flySound() && !f.apOff) {
    f.apAt ??= Math.random() < 1 / 6 ? 0 : 500 + Math.random() * 500;
    const agl = (P?.h ?? 0) / 0.3048;
    if (f.apAt ? !a.ground && (st === "L" || ph === "approach") && agl < f.apAt && agl > f.apAt - 300 : a.ground && f.wasAir && (a.gs ?? 0) < 60) {
      f.apOff = true; f.cabin.apDisconnect(flyFamily(a), a.t || "");
    }
  }
  // (the departure: opened on the ground at the stand or rolling to the runway, never after flying in to land; see
  // site/departure.mjs. Once, the voices for it made ahead now)
  if (!f.depTried && f.cabin && flySound()) {
    f.depTried = true;
    if (a.ground && !f.wasAir && (a.gs ?? 0) < 40 && !/^L:/.test(a.st || "")) import(`./departure.mjs?v=${V}`).then((m) => {
      if (flying !== f) return;
      const g = air.groundOf?.(f.hex), names = f.cabin.names(LANG, a.airline || f.info?.airline?.name || "", r?.to ? r.to.city || r.to.name || "" : "");
      const say = (opts) => (text) => enVoice().then((e) => e?.synthesize(text, opts));
      f.dep = m.departureSound({ cabin: f.cabin, cs: a.cs || "", lang: LANG, airline: names.airline, city: names.city, ends: g?.ends || [], arrived: !!(r?.to?.icao && r.to.icao === g?.icao), quiet: () => !flySound(),
        cabinSynth: (LANG === "de" || LANG === "en") && HAS_VOICE ? (text) => loadVoice()?.then(() => voice.engine?.synthesize(text, 0)) : null,
        ctrlSynth: say({ voice: "F2", speed: 1.12, pitchRange: 0.8 }), crewSynth: say({ voice: "M2", speed: 1.15, pitchShift: -0.1, pitchRange: 0.7 }),
        onSaid: (id) => { if (id === "cabin-boarding") (f.said ??= new Set()).add("climb"); } });
    }).catch(() => {});
  }
  // (the arrival: once it has landed while flown along, or it is seen arriving on the ground; see site/departure.mjs)
  if (!f.arr && f.cabin && a.ground && (f.wasAir || /^L:/.test(a.st || ""))) import(`./departure.mjs?v=${V}`).then((m) => {
    if (flying !== f || f.arr) return;
    f.arr = m.createArrival({ cabin: f.cabin, quiet: () => !flySound(), say: (key) => cabinSay(f, key, { airline: a.airline || f.info?.airline?.name || "", city, cs: a.cs || "" }) });
  }).catch(() => {});
  if (f.arr) { const g = air.groundOf?.(f.hex); f.arr.step({ t: performance.now() / 1000, ground: a.ground, gs: a.gs ?? 0, v: P.v ?? 0, here: g?.here ?? null, landed: true }); }
  if (f.dep) {
    const g = air.groundOf?.(f.hex);
    f.dep.step({ t: performance.now() / 1000, ground: a.ground, gs: a.gs ?? 0, v: P.v ?? 0, ft: (P.h ?? 0) / 0.3048, push: !!g?.push, lined: !!g?.lined, roll: !!g?.roll,
      here: g?.here || null, ahead: g?.ahead || null, rwAhead: g?.rwAhead || "" });
  }
  // (the take-off's calls made ahead, in the cockpit on the ground: the crew's own voices, the V1 in the synthetic one)
  if (f.view === "cockpit" && a.ground && f.cabin && flySound() && a.cls !== "H" && !f.toWords) {
    f.toWords = true;
    const fam = flyFamily(a), V1 = { airbus: [0.659, -0.237], boeing: [0.665, 0.026] }[fam] || [0.665, 0.026];
    // (each call: [words, who, speed, pitch shift]; the pilot monitoring's and the pilot flying's at the pitch and
    // length the voice before gave them, see RA_VOICE)
    const W = { speed: fam === "airbus" ? ["one hundred knots", "pm", 1.081, 0.16] : ["eighty knots", "pm", 1.07, 0.062], v1: ["vee one", "auto", ...V1],
      rotate: ["rotate", "pm", 1.025, 0.358], positive: ["positive rate", "pm", 0.872, 0.087], gearup: ["gear up", "pf", 1.147, 0.634] };
    enVoice().then((e) => e && f.cabin?.prepareTakeoff((k) => {
      const [text, who, speed, pitchShift] = W[k];
      return e.synthesize(text, { voice: "M2", speed, pitchShift, pitchRange: who === "auto" ? 0 : 1 });
    }));
  }
  // (the height callouts' words made ahead, once the approach starts or the cockpit is open, said in flyStep)
  if ((f.view === "cockpit" || ph === "approach" || st === "L") && f.cabin && flySound() && a.cls !== "H") calloutWords(f, flyFamily(a));
}
const flyFamily = (a) => (/^A[0-9]/.test(a.t || "") || /^BCS/.test(a.t || "") ? "airbus" : /^B[0-9]/.test(a.t || "") ? "boeing" : "other");
// the radio altimeter's callouts ("five hundred", "fifty", "retard"): the English voice's male voice, flat and a
// little low as a flight deck's synthetic voice, in a worker of its own (tts/en.mjs without the German voice); each
// word made once a page and kept, handed to the cabin as samples (site/cabin.mjs prepareCallouts, radioAlt). Without
// the voice the cabin plays a tone for each
let raVoice = null;
const raMade = new Map();
const enVoice = () => (raVoice ??= voiceEngine(new URL(`/tts/en.mjs?v=${DV}&de=0`, location.href).href).catch(() => { raVoice = null; return null; }));
function calloutWords(f, family) {
  if (f.raFor === family) return;
  f.raFor = family;
  const set = RA_VOICE[family] || RA_VOICE.boeing;
  enVoice().then((e) => e && f.cabin?.prepareCallouts(family, (w) => {
    const k = family + ":" + w, [speed, pitchShift] = set[w] || [1, -0.3];
    return raMade.get(k) ?? e.synthesize(w, { voice: "M2", speed, pitchShift, pitchRange: 0 }).then((r) => (raMade.set(k, r), r));
  }));
}
// per word: [speed, pitch shift] of the English voice's male voice, flat (pitchRange 0), so that each word comes out at
// the flight deck voice's pitch and length as measured on recordings of real callouts (YIN pitch tracker, the length
// above -30 dB of the word's peak): Airbus about 115 Hz, 50 to 20 about 0.35 s, ten 0.30 s, retard 0.5 s; Boeing the
// same lengths at about 150 Hz. Found by making, measuring and correcting each word three times (the voice says a
// short word higher than a long one: one shift for all left fifty at 205 Hz and one hundred at 145 Hz). Fitted again
// for tiny-voca-english's male voice (asked for as "M2", tts/en.mjs): each word, the V1 and the take-off calls at the
// pitch (within 4 Hz) and length (within 0.04 s) the voice before gave them
const RA_VOICE = {
  airbus: { "two thousand five hundred": [1.067, -0.25], "one thousand": [0.92, -0.243], "five hundred": [0.88, -0.292], minimums: [0.71, -0.189],
    "one hundred": [1.023, -0.277], fifty: [0.73, -0.221], forty: [0.68, -0.161], thirty: [0.667, -0.187], twenty: [0.826, -0.261], ten: [0.688, -0.199],
    retard: [0.746, -0.197] },
  boeing: { "five hundred": [0.899, -0.034], minimums: [0.723, 0.07], "one hundred": [1.009, -0.022], fifty: [0.816, 0.036], forty: [0.64, 0.084],
    thirty: [0.695, 0.069], twenty: [0.807, 0.023], ten: [0.729, 0.082] },
};
// the cockpit in 3D (site/cockpit3d.mjs): the family's flight deck as the map's top layer, drawn from the captain's eye
// with the map's own camera there (its field of view wider in the cockpit, the map turned as the head turns), the
// displays live from the drawn pose every frame, the light from the sun where the aircraft is. Loaded only here; on
// any failure (no WebGL2, a shader that does not compile) the drawn frame of before (cockpitOverlay below) instead
const CK3_TEST = new URLSearchParams(location.search).has("test");
if (CK3_TEST) window.__fly = (hex, view) => startFly(hex, { view });
// (the look and the aircraft's smoothed heading, for the checks)
if (CK3_TEST) window.__flyState = () => flying && { lookB: flying.lookB, lookP: flying.lookP, bear: flying.bear ?? 0, back: !flying.back?.hidden, view: flying.view };
async function cockpit3d(f) {
  if (cockpit3d.failed || deckWanted() === "2d") return false;
  const m = await import(`./cockpit3d.mjs?v=${V}`).catch((e) => { ck3Note(e); return null; }), a = air?.get(f.hex);
  if (!m || !a || flying !== f || f.view !== "cockpit") return false;
  try {
    if (!(map.getCanvas().getContext("webgl2") instanceof WebGL2RenderingContext)) throw new Error("no WebGL2");
    const small = Math.min(innerWidth, innerHeight) < 600, which = m.cockpitFor(a.model);
    f.ck3 = { m, ck: null, fov0: map.getVerticalFieldOfView(), sunAt: 0 };
    // (made in the layer's first frame, inside the map's drawing, as the aircraft's layer does: the map puts its own
    // state back after a layer's frame. Failing there: the drawn frame instead)
    map.addLayer({ id: "cockpit3d", type: "custom", renderingMode: "3d",
      render(gl) {
        const c = flying?.ck3;
        if (!c || !flying.att || c.dead || (CK3_TEST && window.__ck3skip)) return;
        try {
          if (!c.ck) { c.ck = m.createCockpit(gl, { ...which, small, phone: PHONE_COOL }); c.sunAt = 0; if (CK3_TEST) { window.__ck3info = { id: c.ck.id, ...c.ck.stats }; window.__ck3ck = c.ck; } }
          const cv = map.getCanvas(), t = performance.now();
          c.ck.draw(c.ax || m.viewAxes(flying.att, map.getBearing(), map.getPitch(), map.getRoll?.() || 0), (map.getVerticalFieldOfView() * Math.PI) / 180, cv.clientWidth / Math.max(1, cv.clientHeight));
          if (CK3_TEST) (window.__ck3 ??= { ms: 0, n: 0, max: 0 }), window.__ck3.ms += performance.now() - t, window.__ck3.n++, window.__ck3.max = Math.max(window.__ck3.max, performance.now() - t);
        } catch (e) {
          console.warn("cockpit 3D", e);
          ck3Note(e);
          c.dead = true; cockpit3d.failed = true;
          const fl = flying;
          setTimeout(() => { if (flying === fl && fl.view === "cockpit") cockpitOverlay(fl); });
        }
      },
      // (its GL objects let go as the layer goes, inside the map's own call)
      onRemove() { try { f.ck3?.ck?.dispose(); } catch {} } });
    // (the deck stays the top layer: the world map's places and pins move themselves to the top on their own events)
    f.ck3.top = () => { try { if (map.getLayer("cockpit3d") && map.getLayersOrder().at(-1) !== "cockpit3d") map.moveLayer("cockpit3d"); } catch {} };
    map.on("styledata", f.ck3.top);
  } catch (e) {
    console.warn("cockpit 3D", e);
    ck3Note(e);
    cockpit3d.failed = true;
    cockpit3dOff(f);
    return false;
  }
  inCockpit(true);
  camLimits();
  return true;
}
// (why the 3D deck could not start on this device, said once, so it can be reported: the drawn frame shows instead)
function ck3Note(e) {
  if (ck3Note.done) return;
  ck3Note.done = true;
  flash(`3D cockpit: ${String(e?.message || e).slice(0, 140)}`);
}
// in the cockpit: no labels of the map at all, blips, saved places, street and place names (they stood up in the
// windscreen like signs); back as they were after
function inCockpit(on) {
  document.body.classList.toggle("in-cockpit", on);
  try {
    if (on && !inCockpit.was && localStorage.getItem("tv-ck-labels") !== "on") {
      inCockpit.was = new Map();
      // (every label of the map: blips, street and place names; the aircraft's own badges are drawn apart and stay)
      for (const l of map.getStyle().layers) if (l.type === "symbol") {
        inCockpit.was.set(l.id, map.getLayoutProperty(l.id, "visibility") || "visible");
        map.setLayoutProperty(l.id, "visibility", "none");
      }
    } else if (!on && inCockpit.was) {
      for (const [id, v] of inCockpit.was) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v);
      inCockpit.was = null;
    }
  } catch { /* the style is being replaced */ }
}
// the drawn deck's field of view given back (see flyStep)
function fov2dOff(f) {
  if (f?.fov2d0 == null) return;
  try { map.setVerticalFieldOfView(f.fov2d0); } catch { /* the map is going */ }
  f.fov2d0 = null;
}
function cockpit3dOff(f) {
  fov2dOff(f);
  flyFar(null);
  if (!f.ck3) return;
  if (f.ck3.top) map.off("styledata", f.ck3.top);
  try { if (map.getLayer("cockpit3d")) map.removeLayer("cockpit3d"); } catch {}
  try { map.setVerticalFieldOfView(f.ck3.fov0); } catch {}
  f.ck3 = null;
  camLimits();
}
// the field of view in the 3D cockpit: about 62 degrees high on a wide screen, up to 84 on an upright one so the
// windscreen keeps some 45 degrees across (wider costs the map more than it shows); the eye rests a little down
const ck3Fov = (k) => (CK3_TEST && window.__ck3fov) || Math.min(84, Math.max(62, (2 * Math.atan(Math.tan(26 * Math.PI / 180) / k) * 180) / Math.PI));
const ck3Rest = (k) => (k < 0.8 ? -17 : -12);
// the cockpit around the view (site/aircraft-shapes.mjs: per family its window frames, glareshield, panel, screens,
// sidestick or yoke, drawn there): the windscreen open, live values on the flight display and the navigation display.
// On a narrow or upright screen cropped round the captain's windscreen, its lower edge kept
// the sky seen from the cockpit: a day's sky and haze over the horizon. The world map's own is a deep purple with a
// pink horizon, blended in by the zoom; from the cockpit the zoom changes as one looks up and down, and the purple
// came and went over the map. Put back when the cockpit is left
function cockpitSky(f, on) {
  // (Realistisch has the sky in hand: the sun's, in every view)
  if (real?.on) { real.fly(f.view || "chase"); return; }
  try {
    if (on && f.sky0 === undefined) {
      f.sky0 = map.getSky?.() ?? null;
      map.setSky?.({ "sky-color": "#8DB6E2", "horizon-color": "#D3DEEA", "fog-color": "#D3DEEA", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.75, "fog-ground-blend": 0.9, "atmosphere-blend": 0 });
    } else if (!on && f.sky0 !== undefined) { map.setSky?.(f.sky0 || {}); f.sky0 = undefined; }
  } catch {}
}
async function cockpitOverlay(f) {
  if (f.cockpit) { f.cockpit.remove(); removeEventListener("resize", f.cockpit.fit); f.cockpit = null; f.pfd = null; }
  cockpit3dOff(f);
  inCockpit(false); camLimits();
  cockpitSky(f, f.view === "cockpit");
  if (f.view !== "cockpit") return;
  if (await cockpit3d(f)) return;
  const m = await import(`./aircraft-shapes.mjs?v=${V}`).catch(() => null), a = air?.get(f.hex);
  if (!m || !a || flying !== f || f.view !== "cockpit") return;
  // (the 3D deck's part without WebGL: its family's colours and its screens' pages, painted as there)
  const m3 = await import(`./cockpit3d.mjs?v=${V}`).catch(() => null);
  if (flying !== f || f.view !== "cockpit") return;
  let flat = null;
  try { flat = m3?.flatDeck?.(a.model) || null; } catch { flat = null; }
  // (the drawing: from the 3D deck's own numbers where its module is here, else the hand-drawn one of before)
  const c = flat?.drawing?.spots?.pfd ? flat.drawing : m.cockpit(m.cockpitFamily(a.model)), box = el("div", "fly-cockpit");
  box.innerHTML = c.svg;
  const svg = box.querySelector("svg"), NS = "http://www.w3.org/2000/svg";
  svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
  // (the live values: on the flight display speed, height, heading, climb; on the navigation display where to)
  const text = (x, y, size, anchor = "middle") => { const t = document.createElementNS(NS, "text"); Object.entries({ x, y, "font-size": size, "text-anchor": anchor, fill: "#7CE6A2", "font-family": "Barlow Condensed, Arial Narrow, sans-serif", "font-weight": 700 }).forEach(([k, v]) => t.setAttribute(k, v)); svg.append(t); return t; };
  const [px, py, pw, ph] = c.spots.pfd, [nx, ny, nw, nh] = c.spots.nd;
  // (with the 3D deck's pages: the flight display, the navigation display and the engine display live on their screens,
  // canvases laid over the drawing's screens, painted a few times a second each (the flight display fifteen))
  if (flat) {
    const dpr = Math.min(2, devicePixelRatio || 1);
    box.flat = { deck: flat, screens: [["pfd", c.spots.pfd, 66], ["nd", c.spots.nd, 150], ["ewd", c.spots.ecam || c.spots.eicas || c.spots.ed, 500]].filter(([, r]) => r).map(([page, r, every]) => {
      const cv = document.createElement("canvas");
      cv.className = "fly-screen"; cv.style.cssText = "position: absolute; border-radius: 2px"; box.append(cv);
      return { page, r, every, at: -1e9, cv, g: cv.getContext("2d"), dpr };
    }) };
  }
  // (the screens' canvases over the drawing's screens, where the drawing's window puts them)
  box.place = () => {
    const m2 = svg.getScreenCTM(), o = box.getBoundingClientRect();
    if (!m2 || !box.flat) return;
    for (const sc of box.flat.screens) {
      const [x, y, w, h] = sc.r, l = m2.a * x + m2.e - o.left, t = m2.d * y + m2.f - o.top, cw = m2.a * w, ch = m2.d * h;
      Object.assign(sc.cv.style, { left: `${l.toFixed(1)}px`, top: `${t.toFixed(1)}px`, width: `${cw.toFixed(1)}px`, height: `${ch.toFixed(1)}px` });
      const W = Math.max(64, Math.min(512, Math.round(cw * sc.dpr))), H = Math.max(64, Math.min(512, Math.round(ch * sc.dpr)));
      if (sc.cv.width !== W || sc.cv.height !== H) { sc.cv.width = W; sc.cv.height = H; sc.at = -1e9; }
    }
  };
  if (!flat) f.pfd = { spd: text(px + pw * 0.18, py + ph * 0.55, ph * 0.16), alt: text(px + pw * 0.82, py + ph * 0.55, ph * 0.16), hdg: text(px + pw / 2, py + ph * 0.92, ph * 0.13), vs: text(px + pw / 2, py + ph * 0.22, ph * 0.11),
    to: text(nx + nw / 2, ny + nh * 0.3, nh * 0.15), dist: text(nx + nw / 2, ny + nh * 0.55, nh * 0.13), trk: text(nx + nw / 2, ny + nh * 0.85, nh * 0.12) };
  // (below the panel, where the buttons sit across the whole width on a phone: more panel, so the displays end above them)
  const below = document.createElementNS(NS, "rect");
  Object.entries({ x: -2000, y: 899, width: 6000, height: 0, fill: c.below || "#343A41" }).forEach(([k, v]) => below.setAttribute(k, v));
  svg.prepend(below);
  const fit = () => {
    const W = innerWidth, H = innerHeight, r = f.ctl?.getBoundingClientRect();
    const hc = r && r.width > W * 0.8 ? Math.max(0, H - r.top + 8) : 0, e = hc ? (900 * hc) / Math.max(1, H - hc) : 0, vh = 900 + e, k = W / H;
    below.setAttribute("height", String(e + 2));
    // (narrower than the drawing: only as much of its width as fits, round the captain's two displays, the flight
    // display and the navigation display, the left window post beside them)
    if (k < 1600 / vh) {
      const w = vh * k, mid = (px + nx + nw) / 2;
      box.vb = [Math.max(0, Math.min(1600 - w, mid - w / 2)), w, vh];
    } else box.vb = [0, 1600, vh];
    box.look = null; box.turn(0, 0);
  };
  // (the head turned: the drawing's window moved over it by as many pixels as the view turned, dx to the right, dy up)
  box.turn = (dx, dy) => {
    const [x0, w, vh] = box.vb, s = Math.min(innerWidth / w, innerHeight / vh), key = `${Math.round(dx)},${Math.round(dy)}`;
    if (box.look === key) return;
    box.look = key;
    svg.setAttribute("viewBox", `${(x0 + dx / s).toFixed(1)} ${(-dy / s).toFixed(1)} ${w} ${vh}`);
    box.place();
  };
  fit(); addEventListener("resize", fit);
  box.fit = fit;
  f.cockpit = box;
  $("app").append(box);
  box.place();
  camLimits();
  inCockpit(true);
  f.ctl && $("app").append(f.ctl);
}
function cockpitValues(f, a) {
  const P = f.pfd;
  if (!P || !f.cockpit) return;
  const r = f.info?.route || a.route;
  P.spd.textContent = a.gs != null ? `${Math.round(a.gs)}` : "";
  P.alt.textContent = a.ground ? "0" : a.alt != null ? `${Math.round(a.alt / 10) * 10}` : "";
  P.hdg.textContent = a.trk != null ? String(Math.round(a.trk) % 360).padStart(3, "0") : "";
  P.vs.textContent = a.vr ? `${a.vr > 0 ? "+" : ""}${Math.round(a.vr / 100) * 100}` : "";
  P.to.textContent = r?.to ? r.to.icao || r.to.iata : "";
  P.dist.textContent = r?.to ? `${Math.round(gcm(a, r.to) / 1852)} NM` : "";
  P.trk.textContent = a.trk != null ? `TRK ${String(Math.round(a.trk) % 360).padStart(3, "0")}` : "";
}
// the strip folded or open; the deck's switch (3D or the drawn frame) as chosen. Tapped on a phone it moves (Bogen
// "Sheets motion"): opening, the strip is revealed down to its new lower edge as its rows fade in; folding, the slim
// line fades in where the strip was. Only clip and opacity, the layout changes once
function flyFold(k, tapped) {
  const f = flying;
  if (!f?.hud) return;
  const hud = f.hud, move = tapped && sheetPhone.matches && !sheetStill.matches && hud.animate && hud.classList.contains("folded") !== k;
  const h0 = move ? hud.offsetHeight : 0;
  hud.classList.toggle("folded", k);
  if (move) {
    const h1 = hud.offsetHeight, r = getComputedStyle(hud).borderTopLeftRadius, opt = { duration: sheetMs(Math.abs(h1 - h0)), easing: SHEET_EASE };
    if (h1 > h0) hud.animate([{ clipPath: `inset(0 0 ${h1 - h0}px 0 round ${r})` }, { clipPath: `inset(0 0 0 0 round ${r})` }], opt);
    for (const x of hud.children) if (x.offsetParent) x.animate([{ opacity: 0.2, translate: k ? "0 4px" : "0 -6px" }, { opacity: 1, translate: "0 0" }], opt);
  }
  f.fold?.setAttribute("aria-label", tr(k ? "Streifen ausklappen" : "Streifen einklappen"));
  f.fold?.setAttribute("aria-expanded", String(!k));
}
const deckWanted = () => (/[?&]cockpit=2d/.test(location.search) || localStorage.getItem("tv-cockpit") === "2d" ? "2d" : "3d");
function flyDeckButtons() {
  const f = flying;
  if (!f?.deck) return;
  f.deck.hidden = f.view !== "cockpit";
  for (const [k, b] of Object.entries(f.deckBtns)) b.setAttribute("aria-pressed", String(k === deckWanted()));
}
function flyView(v) {
  const f = flying;
  if (!f) return;
  f.view = v; f.lookB = 0; f.lookP = 0; f.cam = null; f.back.hidden = true;
  for (const [k, b] of Object.entries(f.viewBtns)) b.setAttribute("aria-pressed", String(k === v));
  flyDeckButtons();
  const kept = localStorage.getItem("tv-fly-strip");
  flyFold(kept ? kept === "folded" : v === "cockpit" && innerWidth < 700);
  f.over.hidden = v !== "cockpit" || !f.over.textContent;
  air.hide(v === "cockpit" ? f.hex : null);
  cockpitOverlay(f);
}
// the strip: what it does now, the route and how far along, the times, height, speed, course
// the type as the relay names it ("BOEING 747-8" made "Boeing 747-8"), an F added where the map draws the freighter
// (a cargo airline's 747: Cargolux, Kalitta, Atlas... fly the F, the type code says only 747-8)
function typeName(desc, code, model) {
  let t = desc ? desc.replace(/\b([A-Z])([A-Z-]+)\b/g, (w, c, r) => (w.length <= 3 ? w : c + r.toLowerCase())) : code || "";
  if (t && /^(b74f|b48f)$/.test(model || "") && !/F$|freighter/i.test(t)) t += "F";
  return t;
}
// what the aircraft flown along with does now, for the strip: from its ground flag, speed (kt), height over the ground
// as drawn (h, m), climb (ft/min), the relay's state at an airport, the ground logic's take-off roll and lining up, and
// which end of its route is near. A transponder that says "in the air" on the runway (some switch over as the take-off
// roll begins), at the field's height and level, is on the runway: it rolls, it does not cruise. Which roll: one that
// flew or comes in at its destination lands, else it takes off. Level and low it keeps what it did before (a climb or
// a descent levelling off for a while); cruising only from 6 km up or with nothing before. Pure: tested in node
// (scripts/test_fly_phase.mjs)
const PHASE_TEXT = { parked: "Parkt", taxi: "Rollt", lineup: "Rollt auf die Startbahn", takeoff: "Startlauf", rollout: "Ausrollen", climb: "Steigflug",
  cruise: "Reiseflug", descent: "Sinkflug", approach: "Landeanflug", goaround: "Durchstarten" };
function airPhase(s) {
  const gs = s.gs ?? 0, vr = s.vr ?? 0, h = s.h, low = h != null && h < 15;
  if (s.ground || (low && Math.abs(vr) < 600 && !(s.st === "L" && vr < -150))) {
    if (s.wasAir) return gs > 40 ? "rollout" : gs < 3 ? "parked" : "taxi";
    if (s.roll) return "takeoff";
    // (which roll: the route's end it is at first, then the map's own runway logic (landing, or rolling out after its
    // readings stopped), else a take-off)
    if (gs > 40) return s.nearFrom !== s.nearTo ? (s.nearTo ? "rollout" : "takeoff") : s.landing || s.st === "L" ? "rollout" : "takeoff";
    if (s.lined) return "lineup";
    return gs < 3 ? "parked" : "taxi";
  }
  if (s.st === "G" || s.goAround) return "goaround";
  if (s.st === "L") return "approach";
  if (vr > 500) return "climb";
  if (vr < -500) return s.nearTo && h != null && h < 3000 ? "approach" : "descent";
  if (h != null && h > 6000) return "cruise";
  return ["climb", "descent", "approach"].includes(s.prev) ? s.prev : "cruise";
}
// the same for any aircraft, the one whose card is open and the one flown along with (one function for both): its
// height as drawn, the ground logic's take-off roll and lining up, the runway logic's landing or roll-out, which end of
// its route is near. mem keeps, per card or flight, what it did before and whether it was seen clear of the ground
// (flew: drawn over 15 m once; the transponder's own "in the air" is not enough)
const ON_GROUND = new Set(["parked", "taxi", "lineup", "takeoff", "rollout"]);
function airPhaseNow(a, route, mem = {}, P = air?.poseNow?.(a.hex, performance.now())) {
  if ((P?.h ?? 0) > 15) mem.flew = true;
  const g = a.hex ? air?.groundOf?.(a.hex) : null, rs = a.hex ? air?.rideState?.(a.hex) : null;
  const near = (q) => !!(q && Number.isFinite(q.lat) && Number.isFinite(a.lat) && gcm(a, q) < 8000);
  return (mem.prev = airPhase({ ground: a.ground, gs: a.gs, vr: a.vr, h: P?.h, st: /^([LDG]):/.exec(a.st || "")?.[1], goAround: a.goAround, roll: g?.roll,
    lined: g?.lined, wasAir: mem.flew, landing: !!(rs?.landing || a.coast || a.rwMode === "app" || a.rwMode === "out"),
    nearFrom: near(route?.from), nearTo: near(route?.to), prev: mem.prev }));
}
function flyStrip(a, P) {
  const f = flying, j = f.info || {}, r = j.route || a.route, off = f.off ?? a.relayOffset ?? 0, now = Date.now();
  // (and the aircraft: its type as the relay names it, "Boeing 747-8F", else the type code)
  const type = typeName(j.desc, a.t, a.model);
  const ph = f.stripPh = airPhaseNow(a, r, f.phMem ??= {}, P);
  const onGround = ON_GROUND.has(ph);
  f.phase.textContent = tr("Mitfliegen") + " · " + tr(PHASE_TEXT[ph]) + (type ? " · " + type : "");
  const city = (q) => placeName(q.city || q.name || q.icao);
  // (no route known: the airline and the type, so a freighter's callsign such as CLX8S says who flies it)
  const airline = j.airline?.name || j.airline || a.airline;
  f.title.textContent = r ? `${city(r.from)} – ${city(r.to)}` : (typeof airline === "string" && airline) || a.label;
  f.from.textContent = r ? r.from.iata || r.from.icao : ""; f.to.textContent = r ? r.to.iata || r.to.icao : "";
  f.from.parentNode.hidden = !r; f.times.hidden = !r;
  if (r) {
    const here = { lat: a.lat, lon: a.lon }, flown = gcm(r.from, here), left = gcm(here, r.to), v = (a.gs || 0) * KN;
    f.done.style.width = (Math.max(0, Math.min(1, flown / Math.max(1, flown + left))) * 100).toFixed(1) + "%";
    const dep = j.dep || a.dep, depMs = dep ? (dep.t - off) * 1000 : takeoffGuess(a, flown, left, now);
    const seen = (j.eta ?? a.eta) && ((j.eta ?? a.eta) - off) * 1000 > now ? ((j.eta ?? a.eta) - off) * 1000 : null;
    const eta = seen || (v > 30 && !a.ground ? now + ((left + Math.min(left, 150000) * 0.5) / v) * 1000 : null);
    f.t1.textContent = depMs ? tr(dep && !dep.est ? "Start {time}" : "Start ca. {time}", { time: clockAt(depMs) }) : "";
    f.t2.textContent = eta ? tr("Landung ca. {time}", { time: clockAt(eta) }) + " · " + tr("noch ca. {d}", { d: fmtTime((eta - now) / 1000) }) : "";
  }
  // (the map's place name; over open country it falls back to the map's own name, "World": then none)
  const shown = $("bezirk")?.textContent.trim() || "", below = shown && ![CITY.name, placeName(CITY.name), tr(CITY.name), "Welt", placeName("Welt"), tr("Welt")].includes(shown) ? shown : "";
  if (f.overText !== below) {
    f.overText = below;
    f.over.classList.remove("on"); void f.over.offsetWidth;
    f.over.replaceChildren(...(below ? [el("small", "", tr("über")), el("span", "", below)] : []));
    if (below) f.over.classList.add("on");
  }
  f.over.hidden = f.view !== "cockpit" || !below;
  if (!f.over.hidden) f.over.style.top = Math.round(f.hud.getBoundingClientRect().bottom + 10) + "px";
  // (as pilots read them: feet and knots, the metres and km/h small under them)
  const two = (big, small) => [document.createTextNode(big), el("small", "fly-sub", small)];
  if (a.ground || onGround) f.vh.replaceChildren(tr("Am Boden"));
  else if (a.alt != null) f.vh.replaceChildren(...two(fmt(Math.round(a.alt / 10) * 10) + " ft", fmt(Math.round(a.alt * 0.3048)) + " m"));
  else f.vh.replaceChildren("–");
  // (in cruise, as the crew flies it: the Mach number the aircraft reports, from about FL 250 up; the ground speed small)
  const mach = f.info?.nav?.mach;
  if (mach != null && !a.ground && (a.alt ?? 0) >= 25000) f.vv.replaceChildren(...two("M " + mach.toFixed(2).replace(/^0/, ""), fmt(Math.round(a.gs ?? 0)) + " kt · " + fmt(Math.round((a.gs ?? 0) * 1.852)) + " km/h"));
  else if (a.gs != null) f.vv.replaceChildren(...two(fmt(Math.round(a.gs)) + " kt", fmt(Math.round(a.gs * 1.852)) + " km/h"));
  else f.vv.replaceChildren("–");
  f.vk.textContent = a.trk != null ? Math.round(a.trk) + "°" : "–";
}
// flying along, frames as the view needs them: every display frame while looking round (and a second after), in turns,
// low over the ground (take-off, landing, taxiing); else thirty a second, where nothing on screen moves fast. The same
// gate holds every other request for a frame (the aircraft layer's own timer, tiles coming in), or those drew the
// whole map again in between. (A phone at 120 Hz drew everything 120 times a second before: the heat)
/* "cool": the camera led by the map (following, riding or flying along, navigating) steps twenty times a second
   instead of thirty, as on Sparsam, and the driver's view is not drawn finer, while
   - the battery is low (under 20 % and not charging, where the browser tells: Chrome on Android; Safari does not), or
   - the app says the phone is warm or in its power saving mode (the page's "tinymaps" message { kind: "device.heat",
     cool: true }; the apps can send it from the system's thermal state), or
   - on a phone one of these has run without a break for ten minutes: heat builds up over a long ride.
   "60 fps" chosen in the settings is the visitor's word and stays, and so is the setting "Hitzeschutz" (tv-cool):
   Automatisch as above, "Nach 30 Min." the same with half an hour instead of ten minutes, Aus never. docs/performance.md */
function cool() {
  const now = performance.now(), when = localStorage.getItem("tv-cool") || "auto";
  // (asked with every step of such a camera: more than five seconds without one starts the count again)
  if (now - (cool.seen || 0) > 5000) cool.since = now;
  cool.seen = now;
  if (when === "off") return false;
  return !!(cool.app || cool.low || (PHONE_COOL && now - cool.since > (when === "late" ? 1800000 : 600000)));
}
{
  const sel = $("setCool");
  if (sel) {
    sel.value = ["auto", "late", "off"].includes(localStorage.getItem("tv-cool")) ? localStorage.getItem("tv-cool") : "auto";
    sel.addEventListener("change", () => { if (sel.value === "auto") localStorage.removeItem("tv-cool"); else localStorage.setItem("tv-cool", sel.value); });
  }
}
try {
  navigator.getBattery?.().then((b) => {
    const set = () => { cool.low = !b.charging && b.level <= 0.2; };
    set(); b.addEventListener("levelchange", set); b.addEventListener("chargingchange", set);
  }).catch(() => {});
} catch { /* not told */ }
addEventListener("tinymaps", (e) => { if (e.detail?.kind === "device.heat") cool.app = !!e.detail.cool; });
const PHONE_COOL = matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
/* flying along, the map's device pixels per CSS pixel. Behind and beside the aircraft a phone (touch only) draws one
   and a half instead of two (44 % fewer pixels for the graphics chip, hardly seen while everything moves). In the 3D
   cockpit that was the pixelated world: the land lies flat and thin at the top of the windscreen, and its edges stood
   in steps of pixels a third larger than the map's, the deck's lettering blurred. There the map's full ratio, two, as
   long as the frames keep up (flyPace lowers it by quarter steps to one and a half, and raises it again while the
   camera is calm); one and a half when saving power and in the cool mode if Hitzeschutz is left on Automatisch.
   A computer keeps its full ratio, lowered by the same steps only when its frames come late */
const flyPx = { cap: Infinity, frames: 0, t0: 0, prev: 0, wait: 10000, lowAt: -1e9, count: null };
const flyRatios = () => {
  const full = Math.min(devicePixelRatio || 1, 2), f = flying, ck = f?.view === "cockpit" && !!f.ck3;
  if (CK3_TEST && window.__flyRatio) return { full, lo: window.__flyRatio, hi: window.__flyRatio };
  const lo = PHONE_COOL ? Math.min(full, 1.5) : Math.max(1, full - 0.5);
  return { full, lo, hi: ck && !flySaving() ? full : PHONE_COOL ? lo : full };
};
// the cockpit's finer picture given up: "Sparsam", the browser's data saver, or the cool mode while Hitzeschutz is left
// on Automatisch (a choice of "Nach 30 Min." or "Aus" keeps the cockpit as fine; cool itself still slows the camera's
// steps as before)
const flySaving = () => localStorage.getItem("tv-fps") === "eco" || saveData() || ((localStorage.getItem("tv-cool") || "auto") === "auto" && cool());
function flyPixels(on) {
  try {
    if (!map.setPixelRatio) return;
    let want;
    if (on && flying) {
      // (another view: its own ratio, counted afresh)
      if (flyPx.view !== flying.view) { flyPx.view = flying.view; flyPx.cap = Infinity; flyPx.t0 = 0; }
      const { lo, hi } = flyRatios();
      want = Math.max(lo, Math.min(hi, flyPx.cap));
    }
    else {
      want = Math.min(devicePixelRatio || 1, 2);
      if (flyPx.count) map.off("render", flyPx.count);
      Object.assign(flyPx, { cap: Infinity, frames: 0, t0: 0, prev: 0, wait: 10000, lowAt: -1e9, count: null, view: null });
    }
    if (Math.abs(map.getPixelRatio() - want) > 0.01) {
      map.setPixelRatio(want);
      // (the change itself costs a frame or two: not counted as slow)
      if (flyPx.t0) flyPx.t0 = performance.now() + 1500;
    }
  } catch { /* an older MapLibre: as before */ }
}
// the 3D cockpit's frames, whether they keep up (see flyPixels): the map's frames drawn a second against its camera's
// pace (thirty, twenty when saving), counted over three seconds. Under four fifths of it lowers the ratio a quarter
// step; at the pace it rises a quarter again after a wait (ten seconds, doubled after every lowering, so it does not
// swing to and fro), with the camera calm. Only while the camera keeps a pace (not with "60 fps" or under a finger),
// not in the first four seconds of the view (its tiles come in), and a pause of half a second (a hidden page, a hang)
// starts the count again. (The gaps between the camera's steps told nothing: a phone that drew 16 frames a second
// still stepped the camera 25 times)
function flyPace(f, now) {
  const P = flyPx, gap = now - (P.prev || now);
  P.prev = now;
  if (!P.count) map.on("render", (P.count = () => { P.frames++; }));
  if (!(f.every > 0) || gap > 500 || document.hidden) { P.t0 = 0; return; }
  if (!P.t0) P.t0 = now + 4000;
  if (now <= P.t0) { P.frames = 0; return; }
  if (now - P.t0 < 3000) return;
  const { lo, hi } = flyRatios(), cur = map.getPixelRatio(), share = (P.frames * f.every) / (now - P.t0);
  if (share < 0.8 && cur > lo + 0.01) { P.cap = Math.max(lo, cur - 0.25); P.lowAt = now; P.wait = Math.min(120000, P.wait * 2); }
  else if (share > 0.95 && cur < hi - 0.01 && now - P.lowAt > P.wait && now - (f.dragAt || 0) > 2000) P.cap = cur + 0.25 >= hi - 0.01 ? Infinity : cur + 0.25;
  P.t0 = now; P.frames = 0;
  if (CK3_TEST) (window.__flyPace ??= []).push({ t: Math.round(now), share: +share.toFixed(2), ratio: cur });
}
// flying along: the blips, saved places, traffic lights and the stands' numbers (labels are drawn over the houses, so
// from the cockpit they showed through the terminal) off the map in every view (they stood up in the side and
// chase views and loading them as the camera crossed the land made the flight lag); back as they were after
function flyBlips(on) {
  try {
    if (on && !flyBlips.was) {
      flyBlips.was = new Map();
      for (const l of map.getStyle().layers) if (["pois", "favs", "transit-stops", "ampeln", "events"].includes(l.source) || /^(ampel|signals|blitzer|stands$|at-pegel)/.test(l.id)) {
        flyBlips.was.set(l.id, map.getLayoutProperty(l.id, "visibility") || "visible");
        map.setLayoutProperty(l.id, "visibility", "none");
      }
    } else if (!on && flyBlips.was) {
      for (const [id, v] of flyBlips.was) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v);
      flyBlips.was = null;
      // (the stands' numbers may have come in hidden while flying: back, as the other labels are)
      if (map.getLayer("stands")) map.setLayoutProperty("stands", "visibility", "visible");
      loadCells(); maybeSignals(); maybeBlitzer();
    }
  } catch { /* the style is being replaced */ }
}
function flyGate(on) {
  if (!on) {
    if (flyGate.own) {
      const own = flyGate.own;
      map.triggerRepaint = own; clearTimeout(flyGate.timer); flyGate.own = null; flyGate.timer = 0;
      if (flyGate.held) { flyGate.held = false; own.call(map); }
    }
    return;
  }
  if (flyGate.own) return;
  const own = (flyGate.own = map.triggerRepaint);
  map.triggerRepaint = function () {
    if (!(flying?.every > 0)) return own.call(map);
    // (held for the camera's next step, which draws it with its own frame (see flyPaint). Let through or drawn by a
    // timer of its own, it came between the camera's frames: the camera's next frame then came a display frame early
    // and the one after a frame late, a jerk each time (in the 3D cockpit, whose deck asks for a frame as it is drawn,
    // every other frame). The timer only in case no step comes)
    flyGate.held = true;
    flyGate.timer ||= setTimeout(() => { flyGate.timer = 0; flyGate.held = false; own.call(map); }, flying.every + 100);
  };
}
// the camera's own frame: drawn at the next display frame, past the gate (it holds the other requests between the
// camera's steps until the next step, not the steps themselves). Held there too, at thirty a second its frame waited
// for a timer and came a display frame late every other time: twenty frames a second, the aircraft moved on 67 and 33
// ms by turns, and the ground beside it jerked to and fro by pixels (on a phone always, it keeps to thirty a second)
function flyPaint() {
  if (!flyGate.own) return;
  clearTimeout(flyGate.timer); flyGate.timer = 0; flyGate.held = false;
  flyGate.own.call(map);
}
// the cockpit's readings for its displays this frame (the 3D deck's and the drawn deck's screens): att its pitch and roll
function deckReadings(f, a, P, dt, att) {
  // (the height: the drawn pose is over the ground; the reported altitude minus it, eased, put back on top)
  if (a.alt != null && !a.ground) { const off = a.alt * 0.3048 - (P.h || 0); f.altOff = f.altOff == null ? off : f.altOff + (off - f.altOff) * Math.min(1, dt * 0.5); }
  const r = f.info?.route || a.route, to = r?.to ? { id: r.to.icao || r.to.iata, brg: brgTo(P, r.to), dist: gcm(P, r.to) / 1852, lat: r.to.lat, lon: r.to.lon } : null;
  // (the instruments with what the aircraft sends and nothing made up: the altimeter as it reads, from the standard
  // pressure above 10,000 ft (the barometric altitude's difference to the height, kept from the last reading that
  // had both); the autopilot's selected altitude and heading, the pressure set and its modes where they are sent;
  // the squawk; the gear as drawn). Without a pressure from the aircraft, below 10,000 ft the airport's QNH from its
  // METAR (the relay's metar, see /flight)
  const nav = f.info?.nav || null, msl = ((P.h || 0) + (a.ground ? 0 : f.altOff || 0)) / 0.3048;
  if (nav?.baro != null && a.alt != null) f.baroOff = nav.baro - a.alt;
  const std = !a.ground && msl > 10000 && f.baroOff != null;
  return { pitch: att.pitch, roll: att.roll, gs: P.v / KN, alt: msl + (std ? f.baroOff : 0), std, hdg: ((P.hdg % 360) + 360) % 360, trk: a.trk ?? P.hdg,
    ground: !P.air, phase: f.phase0 || (P.air ? "cruise" : "parked"), to, from: r?.from ? { id: r.from.icao || r.from.iata, lat: r.from.lat, lon: r.from.lon } : null, pos: { lat: P.lat, lon: P.lon }, vsReported: a.vr ?? 0,
    selAlt: nav?.alt ?? null, selHdg: nav?.hdg ?? null, qnh: nav?.qnh ?? (a.ground || msl <= 10000 ? f.info?.metar?.qnh : null) ?? null, modes: nav?.modes ?? null, squawk: a.squawk || null, gear: P.gear ?? (a.ground ? 1 : 0),
    ias: nav?.ias ?? null, tas: nav?.tas ?? null, mach: nav?.mach ?? null,
    // (the radio altitude: the drawn height over the ground, as the callouts hear it; the gear lever, flaps, spoilers and
    // reversers as the pose has them, null where it does not)
    ra: P.air ? (P.h || 0) / 0.3048 : 0, gearDown: P.gearDown ?? null, flap: P.flap ?? null, flapDetent: P.flapDetent ?? null, spoiler: P.spoiler ?? null, rev: P.rev ?? null };
}
function flyStep(ts) {
  const f = flying;
  if (!f) return;
  f.raf = requestAnimationFrame(flyStep);
  // (the display frame's own time, not the clock's reading now: the same for every frame's work and evenly spaced as
  // the frames are shown, so the aircraft moves on by the same distance in each; the clock read here runs late by
  // whatever ran before in the frame, a millisecond or two, a few centimetres more or less each frame)
  const now = Number.isFinite(ts) && ts > 0 ? Math.max(ts, f.stepAt || 0) : performance.now();
  // (with "60 fps" chosen in the settings: every frame the screen has, also on a phone, the choice is the visitor's.
  // Otherwise, on a phone to keep it cool: thirty a second also in turns and low over the ground, faster only under a
  // finger; on "eco" twenty)
  const fps = localStorage.getItem("tv-fps");
  f.every = fps === "60" || now - (f.dragAt || 0) < 1000 || (f.busy && !PHONE_COOL) ? 0 : fps === "eco" || cool() ? 50 : 33;
  if (now - (f.stepAt || 0) < f.every - 4) return;
  f.stepAt = now;
  // (the 3D cockpit's pixels, by how its frames keep up; see flyPixels)
  if (f.view === "cockpit" && f.ck3) flyPace(f, now);
  flyPixels(true);
  // (what the gate held since the last step (tiles come in, the aircraft layer's own timer) drawn with this step's frame)
  if (flyGate.held) flyPaint();
  const dt = Math.max(0, Math.min(0.25, (now - f.t) / 1000));
  f.t = now;
  // (every aircraft moved on to this moment before the camera is placed, so the camera and the drawn model agree)
  air?.step?.(now);
  const P = air?.poseNow(f.hex, now), a = air?.get(f.hex);
  if (P) { const turn = f.prevHdg == null ? 0 : Math.abs(((P.hdg - f.prevHdg + 540) % 360) - 180) / Math.max(dt, 0.001); f.prevHdg = P.hdg; f.busy = P.h < 300 || turn > 2 || Math.abs(P.roll || 0) > 3; }
  // (the landing played on after its readings stopped, the transponder switched to standby on the runway or the aircraft
  // below the receivers' reach (site/aircraft.mjs rideCoast): come to its stop clear of the runway, the arrival's sounds
  // as at a stand (engines down, the seat belt sign, the door), then out with a note)
  const rs = P && a ? air?.rideState?.(f.hex) : null;
  if (rs?.done) {
    f.coastEnd ||= now;
    if (now - f.coastEnd > 2000 && f.arr && !f.arr.started && flySound()) f.arr.start();
    if (now - f.coastEnd > 4000 && !(f.arr?.busy() && now - f.coastEnd < 170000)) { stopFly(false, tr("{cs} ist gelandet, der Transponder ist jetzt aus. Mitfliegen beendet.", { cs: f.label })); return; }
  } else f.coastEnd = 0;
  // gone from the readings: out after a few seconds, with a note (the aircraft fades meanwhile). Not while the aircraft
  // is drawn behind the readings and some are still to be played, nor while its landing is played on to its end
  if (!P || !a || (a.age > 45000 && !(rs && (rs.ahead > 0 || rs.coast || rs.landing)))) {
    // (gone counts only from fresh answers: after the page stood still (a busy phone, a tab in the background) its
    // readings are old because none were asked for, not because the aircraft left; the relay always sends the aircraft
    // flown along with, so two answers without it are the sign)
    if (!f.lostAt) { f.lostAt = now; f.lostAns = air?.answers?.() ?? 0; }
    if ((air?.answers?.() ?? 1e9) - (f.lostAns ?? 0) < 2) { f.lostAt = Math.max(f.lostAt, now - 4000); return; }
    // (gone while standing or rolling slowly on the ground: it reached its stand and the crew switched the transponder
    // off, the usual end of a flight, said so; gone in the air: out of range)
    const parked = f.last?.ground && (f.last.gs ?? 0) < 30;
    // (parked at the gate: the arrival's sounds may still be running; they end first, two and a half minutes at most)
    if (parked && now - f.lostAt > 4000 && f.arr && !f.arr.started && flySound()) f.arr.start();
    if (now - f.lostAt > 4000 && !(parked && f.arr?.busy() && now - f.lostAt < 170000)) stopFly(false, tr(parked ? "{cs} steht an seiner Parkposition, der Transponder ist aus. Mitfliegen beendet." : "{cs} ist nicht mehr im Empfang. Mitfliegen beendet.", { cs: f.label }));
    return;
  }
  f.lostAt = 0;
  f.last = { ground: a.ground, gs: a.gs };
  // (the height callouts: every frame against the drawn height, in the cockpit and the chase view)
  if (f.cabin && (f.view === "cockpit" || f.view === "chase") && flySound() && a.cls !== "H") f.cabin.radioAlt(P.h, { ground: a.ground, phase: f.phase0 || "", gearDown: P.gearDown });
  // (the take-off's speed calls: in the cockpit only, from the drawn roll; see site/cabin.mjs takeoffCalls)
  if (f.cabin && f.view === "cockpit" && flySound() && a.cls !== "H") f.cabin.takeoffCalls({ ground: (P.h ?? 0) < 0.5, kt: (P.v ?? 0) / 0.5144, pitch: P.pitch, h: P.h ?? 0, family: flyFamily(a), type: a.t || "" });
  // (where the sound is heard from, twelve times a second: in the cockpit, or outside at the camera, f.ear from the last
  // frame's camera, turned as it looks)
  if (f.cabin && now - (f.sndAt || 0) > 80) {
    f.sndAt = now;
    f.cabin.listen({ view: f.view, ear: f.ear, hdg: P.hdg, bearing: (f.cam?.bearing ?? f.bear) + f.lookB, pitch: Math.max(0, Math.min(89, (f.cam?.pitch ?? 70) + f.lookP)), v: P.v, size: P.L });
  }
  if (now - (f.stripAt || 0) > 500) { f.stripAt = now; flyStrip(a, P); flyPhase(f, a, P); cockpitValues(f, a); }
  if (Date.now() - f.infoAt > (f.view === "cockpit" ? 10000 : 30000)) flyInfo();
  // (its heading smoothed: no swing with every small turn the readings make)
  if (f.bear == null) f.bear = P.hdg;
  else f.bear += ((((P.hdg - f.bear) % 360) + 540) % 360 - 180) * Math.min(1, dt * 1.2);
  // (its true length: the length it is drawn with far out comes from the zoom, which comes from this distance; taken
  // from that, the camera chased its own tail and the aircraft rocked to and fro, or stayed 80 times too big)
  const S = P.L, off = (lat, lon, b, d) => {
    const k = b * Math.PI / 180;
    return [lon + (Math.sin(k) * d) / (111320 * Math.cos(lat * Math.PI / 180)), lat + (Math.cos(k) * d) / 111320];
  };
  // (the camera at `from` looking at `to`, both [lon, lat, metres up]: the map's middle at `to` at its height, the zoom
  // from the distance between them, as MapLibre's camera stands 1.5 screen heights from the middle)
  const lookAt = (from, to) => {
    const cl = Math.cos(to[1] * Math.PI / 180), e = (to[0] - from[0]) * 111320 * cl, n = (to[1] - from[1]) * 111320, dh = Math.hypot(e, n), dz = to[2] - from[2];
    const d = Math.max(1, Math.hypot(dh, dz)), H = map.getCanvas().clientHeight || 800, cd = 0.5 / Math.tan(((map.getVerticalFieldOfView?.() || 36.87) * Math.PI) / 360);
    return { center: [to[0], to[1]], elevation: Math.max(0, to[2]), zoom: Math.log2((cd * H * 40075016.686 * cl) / (512 * d)),
      pitch: 90 - (Math.atan2(-dz, dh) * 180) / Math.PI, bearing: (Math.atan2(e, n) * 180) / Math.PI };
  };
  let cam = null;
  if (f.view === "cockpit" && f.ck3) {
    // (in the 3D cockpit: the camera at the captain's eye, turned with the aircraft's attitude and the head's look;
    // the deck drawn from the same angles the map was given, so the two never part)
    // (zoomed as in a flight simulator: a wheel or a pinch narrows the field of view, the eye stays where it is)
    const cv = map.getCanvas(), k = cv.clientWidth / Math.max(1, cv.clientHeight), fov = Math.max(14, ck3Fov(k) / (f.ckZoom || 1));
    if (Math.abs(map.getVerticalFieldOfView() - fov) > 0.05) map.setVerticalFieldOfView(fov);
    f.att = { hdg: f.bear, pitch: Number.isFinite(P.pitch) ? P.pitch : 0, roll: Number.isFinite(P.roll) ? P.roll : 0 };
    if (CK3_TEST && window.__ck3att) Object.assign(f.att, window.__ck3att);
    if (CK3_TEST && window.__ck3look) { f.lookB = window.__ck3look.yaw ?? f.lookB; f.lookP = window.__ck3look.pitch ?? f.lookP; }
    const o0 = f.ck3.m.camOrient(f.att, { yaw: f.lookB, pitch: ck3Rest(k) + f.lookP });
    // (looking where no window is, back at the closed rear wall: the map's camera left where it was meanwhile, no tiles
    // behind the aircraft to load for a view nobody sees, and the deck drawn from the look itself)
    const axL = f.ck3.m.viewAxes(f.att, o0.bearing, o0.pitch, o0.roll), blind = !!f.ck3.ck?.outside && !(CK3_TEST && window.__ck3noblind) && !f.ck3.ck.outside(axL, (fov * Math.PI) / 180, k);
    f.ck3.ax = blind ? axL : null;
    const o = o0;
    const [lon, lat] = off(P.lat, P.lon, P.hdg, S * 0.42);
    const eyeH = P.drawnH + S * 0.12 + 1.5;
    const c = map.calculateCameraOptionsFromCameraLngLatAltRotation({ lng: lon, lat }, eyeH, o.bearing, o.pitch, o.roll);
    // (the map's middle a fixed 300 m along the line of sight, up in the air if need be: from the ground where the look
    // met it, its distance and so the map's zoom changed as the head went up and down, and the tiles, the runway and
    // the aircraft with them. Same camera, same angles; only the middle and the zoom that goes with it)
    try {
      const cc = Array.isArray(c.center) ? { lng: c.center[0], lat: c.center[1] } : c.center;
      const cl = Math.cos(lat * Math.PI / 180), dx = (cc.lng - lon) * 111320 * cl, dy = (cc.lat - lat) * 111320, dz = (c.elevation ?? 0) - eyeH;
      const d0 = Math.hypot(dx, dy, dz), pr = (o.pitch * Math.PI) / 180;
      // (looking down: below a tilt of 78.5 degrees less half the field of view (36 at 84 degrees) MapLibre takes every
      // tile at the one zoom of the middle, and with the middle 300 m out at cruise height that was the whole ground in
      // view at zoom 14: over 10,000 tiles, the hang "looking down". There the middle goes where the look meets the
      // ground, eased in over the 15 degrees above, so the zoom fits the ground's distance)
      const thr = Math.min(60, Math.max(0, 78.5 - fov / 2)), sg = Math.min(1, Math.max(0, (thr + 15 - o.pitch) / 15)), s2 = sg * sg * (3 - 2 * sg);
      const Dg = o.pitch < 89 ? Math.max(20, eyeH / Math.max(0.02, Math.cos(pr))) : 300;
      const D = s2 > 0 ? 300 * (Dg / 300) ** s2 : 300;
      if (d0 > 1 && Number.isFinite(c.zoom)) {
        const [tl, tt] = off(lat, lon, o.bearing, D * Math.sin(pr));
        c.center = [tl, tt]; c.elevation = eyeH - D * Math.cos(pr); c.zoom += Math.log2(d0 / D);
        // (the tiles chosen from the eye's real height, see ckTileZoom; not while the map's camera is left where it was)
        if (!blind) f.ck3.eye = { h: eyeH, D, bias: ckSharp() };
      }
    } catch { /* as MapLibre gave it */ }
    c.padding = { top: 0, bottom: 0, left: 0, right: 0 }; f.padded = true; f.cam = null;
    // (the displays: the pose this frame, the route's end where it lies; the sun every few seconds)
    f.ck3.ck?.values(deckReadings(f, a, P, dt, f.att), now);
    if (f.ck3.ck && now - f.ck3.sunAt > 5000) { f.ck3.sunAt = now; const sun = f.ck3.m.sunAt(P.lat, P.lon, new Date(Date.now() + (window.__ck3sun || 0))); f.ck3.ck.sun(sun.el, sun.az - P.hdg); }
    c.elevation = (c.elevation ?? 0) + flyLift(P, dt);
    if (!blind) { try { map.jumpTo(c); } catch {} flyFar(eyeH); }
    flyPaint();
    return;
  }
  if (f.view === "cockpit") {
    // (from the cockpit, looking along its heading, level as the drawn deck's eye looks; where it looks: 300 m ahead. The
    // map's field of view the drawing's (its 900 high units some 70 degrees, more where the phone's controls lengthen it),
    // so the world outside is as large as the deck's windows say and as in the 3D cockpit, not twice as large)
    // (the head turns back ahead on its own, three seconds after the last drag, in about a second)
    if (f.cockpit && !f.holding && (f.lookB || f.lookP) && now - (f.dragAt || 0) > 3000) {
      const k = Math.min(1, dt * 3);
      f.lookB -= f.lookB * k; f.lookP -= f.lookP * k;
      if (Math.abs(f.lookB) < 0.1 && Math.abs(f.lookP) < 0.1) { f.lookB = 0; f.lookP = 0; if ((f.ckZoom || 1) <= 1.05) f.back.hidden = true; }
    }
    const vh = f.cockpit?.vb?.[2] || 900, fv = (2 * Math.atan(vh / 1286) * 180) / Math.PI;
    if (f.cockpit && Math.abs(map.getVerticalFieldOfView() - fv) > 0.05) { f.fov2d0 ??= map.getVerticalFieldOfView(); map.setVerticalFieldOfView(fv); }
    const [lon, lat] = off(P.lat, P.lon, P.hdg, S * 0.42), alt = P.drawnH + S * 0.12 + 1.5, look = f.bear + f.lookB, down = (f.cockpit ? 0 : 4) - f.lookP;
    const [tl, tt] = off(lat, lon, look, 300);
    cam = lookAt([lon, lat, alt], [tl, tt, Math.max(0, alt - 300 * Math.tan((Math.max(-20, down) * Math.PI) / 180))]);
  } else {
    // (behind it, further the faster and the higher it flies; beside it on its right, four lengths away and a little
    // above. Beside it the camera's place round the aircraft is eased slowly, over about three seconds: turned with
    // every small swing of the heading, the aircraft seemed to rock to and fro in the frame)
    // (the distance eased too: the speed it grows with changes with every reading)
    // (from its true length: the length drawn grows with the distance far out, and the distance would grow with it.
    // A wheel or a pinch moves the camera nearer or further, the aircraft staying in the middle: f.far)
    const want = f.view === "side" ? P.L * 4 : P.L * 3 + Math.min(P.v, 260) * 0.45 + P.drawnH * 0.015;
    f.D = f.D == null ? want : f.D + (want - f.D) * Math.min(1, dt / 2);
    const D = f.D * (f.far || 1);
    let b = f.view === "side" ? f.bear + 90 : f.bear + 180;
    const up = f.view === "side" ? S * 0.45 : D * 0.2 + S * 0.15;
    if (f.view === "side") {
      const k = Math.min(1, dt / 3), want = [Math.sin(b * Math.PI / 180), Math.cos(b * Math.PI / 180)];
      f.sideDir = f.sideDir ? [f.sideDir[0] + (want[0] - f.sideDir[0]) * k, f.sideDir[1] + (want[1] - f.sideDir[1]) * k] : want;
      b = (Math.atan2(f.sideDir[0], f.sideDir[1]) * 180) / Math.PI;
    } else f.sideDir = null;
    const [lon, lat] = off(P.lat, P.lon, b, D);
    cam = lookAt([lon, lat, P.drawnH + up], [P.lon, P.lat, P.drawnH + S * 0.1]);
    // (the aircraft as heard from the camera: metres east, north and up)
    f.ear = [-Math.sin(b * Math.PI / 180) * D, -Math.cos(b * Math.PI / 180) * D, S * 0.1 - up];
    // (zoomed far out, on a long flight to see its whole route: the camera turns from behind the aircraft to above it,
    // over a factor of 40 to 4,000 of the distance, the aircraft staying in the middle)
    if ((f.far || 1) > 40) { const t = Math.min(1, Math.log(f.far / 40) / Math.log(100)); cam.pitch = cam.pitch + (20 - cam.pitch) * t; }
  }
  if (!cam) return;
  // (the camera itself eased a little: the aircraft's pose is smooth, its heading's turns are not quite)
  if (f.cam) {
    const k = Math.min(1, dt * 8), w = (x, y) => ((((y - x) % 360) + 540) % 360) - 180;
    cam.zoom = f.cam.zoom + (cam.zoom - f.cam.zoom) * k;
    cam.pitch = f.cam.pitch + (cam.pitch - f.cam.pitch) * k;
    cam.bearing = f.cam.bearing + w(f.cam.bearing, cam.bearing) * k;
  }
  if (f.view !== "side" && Number.isFinite(P.roll)) cam.roll = -P.roll * 0.35;
  // (in the cockpit the view's middle moves up into the windscreen, above the glareshield; out of it the padding from before)
  // (the view's middle where the drawing has its horizon, 360 of its units down)
  if (f.view === "cockpit" && f.cockpit) { const H = map.getCanvas().clientHeight; cam.padding = { top: 0, left: 0, right: 0, bottom: Math.round(H * Math.max(0, 1 - 720 / (f.cockpit.vb?.[2] || 900))) }; f.padded = true; }
  else if (f.padded) { cam.padding = f.pad || { top: 0, bottom: 0, left: 0, right: 0 }; f.padded = false; }
  f.cam = { zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing };
  // (the drawn cockpit turns with the head: the panel moved against the look by as much as the view turned (its
  // bearing from the aircraft's, its pitch from the resting 86 degrees, as far as the map tilts), so a drag looks round
  // in the cockpit; with the panel left standing the world swung round behind it, as if the aircraft turned)
  if (f.view === "cockpit" && f.cockpit) {
    const fl = (map.getCanvas().clientHeight || 800) / 2 / Math.tan(((map.getVerticalFieldOfView?.() || 36.87) * Math.PI) / 360);
    const yaw = ((((cam.bearing - f.bear) % 360) + 540) % 360) - 180, up = Math.min(cam.pitch, map.getMaxPitch()) - 90;
    const sh = (a) => fl * Math.tan((Math.max(-75, Math.min(75, a)) * Math.PI) / 180);
    f.cockpit.turn?.(sh(yaw), sh(up));
    const fd = f.cockpit.flat;
    if (fd) {
      fd.deck.values(deckReadings(f, a, P, dt, { pitch: Number.isFinite(P.pitch) ? P.pitch : 0, roll: Number.isFinite(P.roll) ? P.roll : 0 }), now);
      for (const sc of fd.screens) if (now - sc.at >= sc.every) { sc.at = now; try { fd.deck.paint(sc.page, sc.g, sc.cv.width, sc.cv.height); } catch { /* as before */ } }
    }
  }
  // (looking round by a drag outside the cockpit: at once, not eased, or the view drags behind the finger)
  if (f.view !== "cockpit") { cam.bearing += f.lookB; cam.pitch = Math.max(0, Math.min(89, cam.pitch + f.lookP)); }
  cam.elevation = (cam.elevation ?? 0) + flyLift(P, dt);
  // (nothing changed, a parked aircraft: no new frame of the whole map)
  const last = f.sent, same = (x, y) => Math.abs((x ?? 0) - (y ?? 0)) < 1e-7;
  if (last && same(last.center[0], cam.center[0]) && same(last.center[1], cam.center[1]) && Math.abs((last.elevation ?? 0) - (cam.elevation ?? 0)) < 0.01
    && same(last.zoom, cam.zoom) && same(last.pitch, cam.pitch) && same(last.bearing, cam.bearing) && same(last.roll, cam.roll) && !cam.padding) return;
  f.sent = { center: cam.center.slice(), elevation: cam.elevation, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing, roll: cam.roll };
  try { map.jumpTo(cam); } catch {}
  flyPaint();
}
// a drag while flying along looks round without moving the camera (as in the tram's cab); a click on the map does not end it
{
  const box = map.getCanvasContainer();
  let look = null;
  // (two fingers: a pinch moves the camera nearer or further instead, outside the cockpit)
  const touches = new Map();
  let pinch = null;
  const spread = () => { const [p, q] = [...touches.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
  box.addEventListener("pointerdown", (e) => {
    if (!flying) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { look = null; pinch = { d: spread(), far: flying.far || 1, zoom: flying.ckZoom || 1 }; e.stopPropagation(); return; }
    if (!e.isPrimary) return;
    look = { x: e.clientX, y: e.clientY, b: flying.lookB, p: flying.lookP }; flying.holding = true; e.stopPropagation();
  }, true);
  const lift = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; if (e.isPrimary) { look = null; if (flying) { flying.holding = false; flying.dragAt = performance.now(); } } };
  addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
  box.addEventListener("wheel", (e) => {
    if (!flying) return;
    e.preventDefault(); e.stopPropagation();
    flying.dragAt = performance.now();
    if (flying.view === "cockpit") { flying.ckZoom = Math.max(1, Math.min(4, (flying.ckZoom || 1) * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)))); if (flying.ckZoom > 1.05) flying.back.hidden = false; return; }
    flying.far = Math.max(0.6, Math.min(FLY_FAR, (flying.far || 1) * Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015) * (flying.far > 40 ? 1.6 : 1))));
  }, { capture: true, passive: false });
  addEventListener("pointermove", (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && flying && touches.size === 2) {
      flying.dragAt = performance.now();
      if (flying.view === "cockpit") flying.ckZoom = Math.max(1, Math.min(4, pinch.zoom * spread() / Math.max(10, pinch.d)));
      else flying.far = Math.max(0.6, Math.min(FLY_FAR, pinch.far * pinch.d / Math.max(10, spread())));
      return;
    }
    if (!look || !flying || !e.isPrimary) return;
    // (in the cockpit as turning one's head: a drag right looks right; behind or beside the aircraft the view is
    // pulled round with the finger, as before)
    flying.dragAt = performance.now();
    // (zoomed in, the head turns as much less as the view is narrower)
    // (the drawn cockpit's view is half as wide as the 3D one's: the head turns half as fast, so the panel moving against
    // the look keeps near the finger)
    const zk = flying.view === "cockpit" ? (flying.ckZoom || 1) * (flying.ck3 ? 1 : 2) : 1;
    // (in the cockpit the head turns up to 150 degrees either way, over the shoulder; outside the view goes all round)
    const lb = look.b + (flying.view === "cockpit" ? 1 : -1) * (e.clientX - look.x) * 0.25 / zk;
    flying.lookB = flying.view === "cockpit" ? Math.max(-150, Math.min(150, lb)) : lb;
    // (held at the stop: the way back starts at once, not after the finger has come back past it)
    if (flying.lookB !== lb) { look.x = e.clientX; look.b = flying.lookB; }
    flying.lookP = Math.max(-40, Math.min(flying.ck3 ? 62 : 20, look.p - (e.clientY - look.y) * 0.15 / zk));
    if (Math.abs(flying.lookB) > 2 || Math.abs(flying.lookP) > 2) flying.back.hidden = false;
  });
  addEventListener("pointerup", () => { look = null; });
}
// a shared link to an aircraft: its card, or flying along, once the aircraft layer has it (it has moved meanwhile:
// the link's view is where it was; the relay is asked for that area)
function openSharedFlight(fl) {
  const until = Date.now() + 30000;
  const tryOpen = () => {
    maybeAircraft();
    if (air?.get(fl.hex)) { if (fl.ride) startFly(fl.hex, { view: fl.view }); else showAircraft(fl.hex); return; }
    if (Date.now() > until) { flash(tr("Dieser Flug ist gerade nicht im Empfang.")); return; }
    setTimeout(tryOpen, 700);
  };
  tryOpen();
}

/* ---------- riding along in the Android and iOS apps (docs/apps.md, "Riding along"): close the app, listen to music,
   and before each stop (or only before the one to get off at) the music goes quieter for the announcement. The page
   hands the app the trip (its stops, where they are, when the vehicle gets there by its real time, their platforms
   for the app's own real-time readings) and the announcements, rendered here with the page's own voice, the stop to
   get off at first; the app says them at the right stop with the music ducked, also while the page sleeps, and never
   twice. While the page is in front it tells the app when the vehicle leaves a stop. ---------- */
const APP = PHONE_APP && window.__tinymaps?.post ? window.__tinymaps : null;
const appRide = { key: null, v: null, exit: null, every: localStorage.getItem("tv-ride-every") !== "off", gen: 0, sent: new Map(), sentAt: 0 };
const appRideFor = (v) => !!(APP && v && appRide.key != null && appRide.key === v.key);
// the text said before stop i (the page's own words for the next stop, the stop to get off at and the last one)
async function rideText(v, i) {
  const m = await metroLinesAt(), next = v.stops[i], last = i >= v.stops.length - 1, exit = appRide.exit === i;
  const change = [...(m.get(next.name) || [])].filter((l) => l !== v.line).sort();
  const list = (arr, and) => (arr.length < 2 ? arr[0] : arr.slice(0, -1).join(", ") + ` ${and} ` + arr[arr.length - 1]);
  // (German in German, English in every other language: the phone's speech says it there, see labels.lang)
  if (LANG !== "de") return `Next stop: ${next.name}.${exit ? " Please get off here." : last ? " This is the last stop." : ""}${change.length ? ` Change for the ${list(change, "and")}.` : ""}`;
  return `Nächste Haltestelle: ${next.name}.${exit ? " Hier aussteigen." : last ? " Endstation." : ""}${change.length ? (change.length === 1 ? ` Umsteigen zur ${change[0]}.` : ` Umsteigen zu den Linien ${list(change, "und")}.`) : ""}`;
}
// when the vehicle is at each stop, as milliseconds since 1970 (its real time where the map knows it)
function rideEtas(v, st) {
  const dayStart = Date.now() - viennaClock().sec * 1000;
  return v.stops.map((x) => dayStart + (st.t0 + (x.sec - v.t0)) * 1000);
}
// the first ride in an app explains why the location is asked for, then asks; later rides start at once
function appRideAsk(v) {
  if (localStorage.getItem("tv-ride-asked")) { appRideStart(v); return; }
  const box = $("rideExplain");
  const done = (allow) => {
    box._later = null;
    box.hidden = true;
    localStorage.setItem("tv-ride-asked", allow ? "yes" : "no");
    if (allow) APP.post({ op: "ride.permission" });
    appRideStart(v);
  };
  $("rideAllow").onclick = () => done(true);
  $("rideNoLocation").onclick = () => done(false);
  // (put away unanswered, by a swipe, Esc or the back step: this ride goes on without the location, asked again next time)
  box._later = () => { box._later = null; box.hidden = true; appRideStart(v); };
  box.hidden = false;
  $("rideAllow").focus({ preventScroll: true });
}
async function appRideStart(v) {
  const st = vehOf(v.key)?.state(v.key) || { k: v.k, t0: v.t0 };
  appRide.key = v.key; appRide.v = v; appRide.exit = null; appRide.gen++; appRide.sent = new Map();
  const table = await (rblList ??= fetch(`/data/wien/rbl.json?v=${DV}`).then((r) => (r.ok ? r.json() : [])).catch(() => []));
  const etas = rideEtas(v, st), by = v.kind === "bus" ? "Du fährst mit dem {line} Richtung {to}" : "Du fährst mit der {line} Richtung {to}";
  APP.post({ op: "ride.start", ride: {
    key: v.key, line: v.line, towards: v.towards, colour: v.colour, kind: v.kind, next: Math.min(v.stops.length - 1, (st.k ?? 0) + 1),
    exit: null, every: appRide.every, live: !!st.live,
    stops: v.stops.map((x, i) => ({ name: x.name, lon: x.pos[0], lat: x.pos[1], eta: etas[i], rbl: table[x.id] || [] })),
    // the app's own words: the notification on Android, the spoken text when a clip is not ready
    labels: { title: tr(by, { line: v.line, to: v.towards }), next: tr("Nächste Haltestelle: {stop}"), exit: tr("Du steigst aus: {stop}, {time}"),
      end: tr("Fahrt beenden"), exitOnly: tr("Nur Ausstieg ansagen"), everyStop: tr("Jede Haltestelle ansagen"), channel: tr("Mitfahren"),
      done: tr("Du bist in {stop} ausgestiegen."), terminus: tr("Endstation {stop}"), lang: LANG === "de" ? "de-AT" : "en-GB" },
  } });
  if (shownVehicle?.key === v.key) { $("cardRide").textContent = tr("Fahrt beenden"); showVehicleAgain(); }
  rideClips();
}
function appRideEnd() {
  if (appRide.key == null) return;
  APP?.post({ op: "ride.stop" });
  appRideGone();
}
function appRideGone() {
  appRide.key = null; appRide.v = null; appRide.exit = null; appRide.gen++;
  if (!riding) $("cardRide").textContent = tr("Mitfahren");
  showVehicleAgain();
}
// the card of the vehicle drawn again (its list shows the choice of the stop to get off at, or no longer)
function showVehicleAgain() { if ($("card").dataset.kind === "fahrzeug") cardRedraw?.(); }
function setRideExit(i) {
  appRide.exit = i;
  APP?.post({ op: "ride.exit", exit: i, every: appRide.every });
  showVehicleAgain();
  // the stop that was or is now the one to get off at says so in its announcement: rendered again, it first
  rideClips();
}
function rideEverySwitch() {
  const row = document.createElement("label"); row.className = "ride-every";
  const text = document.createElement("span");
  text.append(Object.assign(document.createElement("b"), { textContent: tr("Jede Haltestelle ansagen") }),
    Object.assign(document.createElement("small"), { textContent: tr("Aus: nur die Haltestelle vor deiner") }));
  const box = Object.assign(document.createElement("input"), { type: "checkbox", className: "switch", checked: appRide.every });
  box.addEventListener("change", () => {
    appRide.every = box.checked; localStorage.setItem("tv-ride-every", box.checked ? "on" : "off");
    APP?.post({ op: "ride.exit", exit: appRide.exit, every: appRide.every });
    rideClips();
  });
  row.append(text, box);
  return row;
}
// the vehicle's times as the map has them now, to the app every 10 s while the page is in front
function appRideTimes(v, st) {
  if (Date.now() - appRide.sentAt < 10000) return;
  appRide.sentAt = Date.now();
  APP.post({ op: "ride.times", next: Math.min(v.stops.length - 1, st.k + 1), etas: rideEtas(v, st), live: !!st.live });
}
// The announcements as sound for the app: the stop to get off at first, then the next stops in order (twelve at most),
// each with the chime before it when the chime is on; rendered one by one while the page is in front. A clip that is
// not ready when its stop comes is said by the phone's own speech, from the text that comes with each one
async function rideClips() {
  const gen = appRide.gen, v = appRide.v;
  if (!v) return;
  const st = vehOf(v.key)?.state(v.key) || { k: v.k }, from = Math.min(v.stops.length - 1, (st.k ?? 0) + 1);
  // (the next stop first: the app says it at once and waits a few seconds for its clip; then the stop to get off at)
  const order = [...new Set([from, appRide.exit, ...v.stops.map((_, i) => i).filter((i) => i > from && i < from + 12)].filter((i) => i != null))];
  for (const i of order) {
    if (gen !== appRide.gen) return;
    const text = await rideText(v, i);
    if (appRide.sent.get(i) === text) continue;
    appRide.sent.set(i, text);
    let wav = "";
    // (also with spoken directions off in the settings: these announcements are what riding along in the app is for)
    if (HAS_VOICE) {
      try {
        await loadVoice();
        const { audio, rate } = await sayVoice(text);
        wav = wavBase64(audio, rate, voice.chime);
      } catch (err) { console.warn("ride voice", err); }
    }
    if (gen !== appRide.gen) return;
    APP.post({ op: "ride.clip", i, text, wav });
    await new Promise((r) => setTimeout(r, 30));
  }
}
// mono 16-bit WAV as base64, the chime first when wanted (two bell notes, as navigation rings them)
function wavBase64(audio, rate, withChime) {
  const pre = withChime ? Math.round(rate * 0.42) : 0, n = pre + audio.length;
  const buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, "data"); d.setUint32(40, n * 2, true);
  const mix = new Float32Array(n);
  if (withChime) {
    for (const [f, t0] of [[1318.5, 0], [1760, 0.13]]) {
      const i0 = Math.round(t0 * rate);
      for (let i = i0; i < Math.min(n, Math.round(rate * 0.62)); i++) {
        const t = (i - i0) / rate, env = Math.min(1, t / 0.004) * Math.exp(-t / 0.11);
        mix[i] += 0.3 * env * (Math.sin(2 * Math.PI * f * t) + 0.22 * Math.sin(4 * Math.PI * f * t) + 0.08 * Math.sin(6 * Math.PI * f * t));
      }
    }
  }
  for (let i = 0; i < audio.length; i++) mix[pre + i] += audio[i];
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mix[i])) * 32767, true);
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// what the app says back: an announcement made (the sign follows it when the page is in front again), the ride over
// (the stop to get off at passed, the last stop, ended from the notification), the stop chosen in the notification
addEventListener("tinymaps", (e) => {
  const m = e.detail || {};
  if (m.kind === "ride.ended" && appRide.key != null && (m.key == null || m.key === appRide.key)) appRideGone();
  if (m.kind === "ride.exit" && appRide.key != null) { appRide.every = !!m.every; localStorage.setItem("tv-ride-every", m.every ? "on" : "off"); showVehicleAgain(); }
});
// the card closed by its cross ends the announcements too (another card opening over it does not)
$("cardClose").addEventListener("click", () => { if (appRide.key != null && shownVehicle?.key === appRide.key) appRideEnd(); });
// the app's words while the page was asleep: the announcements made are its, the page goes on from there
document.addEventListener("visibilitychange", () => { if (!document.hidden && appRide.key != null) { appRide.sentAt = 0; APP.post({ op: "ride.hello" }); } });

/* ---------- the iPhone's Dynamic Island and lock screen (the iOS app only; docs/apps.md, "Dynamic Island and Live
   Activities"). A navigation and a ride along are shown there by the app itself. The page adds two more: a departure
   pinned on a station's board, whose countdown then runs on the phone by itself, and an aircraft followed. In a
   browser and in the Android app liveApp() is null and none of this runs. ---------- */
function liveApp() { return PHONE_APP && window.__tinymaps?.live ? window.__tinymaps : null; }
const livePin = { key: null };
const liveKey = (diva, x) => `${diva}|${x.line}|${x.towards}`;
function liveDeparture(op, diva, station, x) {
  const now = Date.now(), at = x.mins.filter((m) => m > 0).map((m) => now + m * 60000);
  if (!at.length) return false;
  const k = kindOf(x.kind);
  liveApp()?.post({ op, kind: "departure", line: x.line, colour: lineColour(x.line), vehicle: k === "Straßenbahn" ? "tram" : k === "Bus" ? "bus" : "rail",
    towards: x.towards, station: station || "", at: at[0], later: at.slice(1, 3), live: !!x.live, late: Math.max(0, x.late || 0) });
  return true;
}
function livePinPaint() {
  for (const b of document.querySelectorAll(".dep-pin")) {
    const on = b.dataset.key === livePin.key;
    b.setAttribute("aria-pressed", String(on));
    b.title = on ? tr("Aus der Dynamic Island lösen") : tr("In der Dynamic Island mitzählen");
    b.setAttribute("aria-label", b.title);
  }
}
function livePinButton(diva, station, x) {
  const b = document.createElement("button"); b.type = "button"; b.className = "dep-pin"; b.dataset.key = liveKey(diva, x);
  b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    if (livePin.key === b.dataset.key) { livePin.key = null; liveApp()?.post({ op: "live.end", kind: "departure" }); }
    else if (liveDeparture("live.start", diva, station, x)) livePin.key = b.dataset.key;
    livePinPaint();
  });
  b.addEventListener("keydown", (e) => e.stopPropagation());
  return b;
}
// the board loaded again: the pinned departure gets its new times
function livePinSeen(diva, station, lines) {
  if (!liveApp() || livePin.key == null) return;
  const x = lines.find((l) => liveKey(diva, l) === livePin.key);
  if (x) liveDeparture("live.update", diva, station, x);
}
// an aircraft followed: who it is, where from and to, how far, how high and fast, every ten seconds while the page runs.
// The island's bar runs from a take-off time that fits the share flown to the landing as estimated now
const liveFlight = { hex: null, sentAt: 0, wasAir: false };
function liveFlightSend(hex, now = Date.now()) {
  const app = liveApp(), a = air?.get(hex);
  if (!app || !a) return;
  const first = liveFlight.hex !== hex;
  if (first) { liveFlight.hex = hex; liveFlight.wasAir = false; liveFlight.sentAt = 0; }
  if (now - liveFlight.sentAt < 10000) return;
  liveFlight.sentAt = now;
  const gs = a.gs ?? 0, ft = a.alt ?? 0, vr = a.vr ?? 0, r = a.route;
  const phase = a.ground ? (liveFlight.wasAir ? "landed" : gs > 40 ? "takeoff" : "taxi")
    : vr > 500 ? (ft < 3000 ? "takeoff" : "climb") : vr < -500 ? (ft < 8000 ? "approach" : "descent") : "cruise";
  if (!a.ground) liveFlight.wasAir = true;
  const code = (p) => p?.iata || p?.icao || "", city = (p) => (p ? placeName(p.city || p.name || p.icao || "") : "");
  let progress = 0, lands = null, departed = null;
  if (r?.from && r?.to) {
    const done = gcm(r.from, a), left = gcm(a, r.to);
    progress = done + left > 0 ? done / (done + left) : 0;
    if (!a.ground && gs > 60) {
      const leftS = (left * 1.25) / (gs * KN);
      lands = now + leftS * 1000;
      if (progress > 0.02 && progress < 0.98) departed = now - (progress / (1 - progress)) * leftS * 1000;
    }
  }
  app.post({ op: first ? "live.start" : "live.update", kind: "flight", callsign: a.cs || a.label || "", type: a.t || "", from: code(r?.from), to: code(r?.to),
    fromCity: city(r?.from), toCity: city(r?.to), departed, lands, phase, altitude: ft * 0.3048, speed: gs * 1.852, progress });
}
function liveFlightEnd() {
  if (liveFlight.hex == null) return;
  liveFlight.hex = null;
  liveApp()?.post({ op: "live.end", kind: "flight" });
}
// what the app says back: an activity ended by its button in the island, and, when the page comes to the front again,
// which ones still run
addEventListener("tinymaps", (e) => {
  const m = e.detail || {};
  const ended = m.kind === "live.ended" ? [m.which] : m.kind === "live.state" ? m.ended || [] : [];
  if (ended.includes("departure") || (m.kind === "live.state" && !(m.running || []).includes("departure"))) { livePin.key = null; livePinPaint(); }
  if (ended.includes("flight") && following?.hex) { liveFlight.hex = null; stopFollow(); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && (livePin.key != null || liveFlight.hex != null)) liveApp()?.post({ op: "live.hello" }); });

/* ---------- Öffi trips in Wien: the Wiener Linien / VOR route planner, drawn leg by leg ---------- */
let tripMode = "auto";
const modeBox = $("tripModes");
// Öffi trips come from the Wiener Linien planner, which answers for Wien
// Öffis where there is a planner: the Wiener Linien one for Wien, our own wherever the city has a timetable file
if (!(CITY.slug === "wien" || CITY.transit)) modeBox.querySelector('[data-mode="oeffi"]').hidden = true;
// barrier-free: wheelchair routes on foot (no steps, gentle ramps) and Öffi trips with lifts and low-floor vehicles only
let access = hashParams().get("bf") === "1";
function syncAccess() {
  $("access").hidden = !(tripMode === "fuss" || (tripMode === "oeffi" && !OWN_PLANNER));
  $("access").setAttribute("aria-pressed", String(access));
}
$("access").addEventListener("click", () => { tripBusy(true); access = !access; linkParam("bf", access ? "1" : null); syncAccess(); updateRoute(); });
const accessQuery = (profile) => (access && profile === "foot" ? "&rollstuhl=1" : "");
for (const b of modeBox.querySelectorAll("button")) b.addEventListener("click", () => {
  if (waypoint) tripBusy(true);   // (before the row of buttons changes: the sheet moves once, with the answer)
  tripMode = b.dataset.mode;
  linkParam("mit", tripMode === "auto" ? null : tripMode);
  for (const x of modeBox.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
  syncAccess();
  updateRoute();
});
const fmtCoord = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
let transitSeq = 0;
// Which planner: Wien asks the Wiener Linien (it knows delays); every other city with a timetable uses our own.
const OWN_PLANNER = CITY.transit && (CITY.slug !== "wien" || new URLSearchParams(location.search).has("planner"));
let tripList = [];
async function transitRoute(later) {
  const seq = ++transitSeq;
  tripBusy(true);
  // (the list on screen and the chosen connection's legs stay, dimmed, until the new ones are in)
  if (!later) tripList = []; else $("tripLegs").hidden = true;
  $("tripDist").textContent = tr("suche...");
  setRoute(null);
  let found = [];
  try {
    if (OWN_PLANNER) {
      const T = await ttReady();
      const { day, sec } = viennaClock();
      let dep = later ? later.sec : sec;
      for (let n = 0; T && n < 3; n++) {   // three connections, each leaving after the one before
        const res = plan(T, origin(), waypoint.pos, dep, day);
        if (!res) break;
        const t = ownTrip(T, res, origin(), waypoint.pos, dep);
        found.push(t);
        const firstRide = res.legs.find((l) => !l.walk);
        dep = (firstRide ? firstRide.t0 : dep) + 60 - (firstRide ? res.legs[0].t1 - res.legs[0].t0 : 0);
      }
    } else {
      const r = await api(`/api/trip?from=${fmtCoord(origin())}&to=${fmtCoord(waypoint.pos)}${whenQuery(later)}${access ? "&rollstuhl=1" : ""}`, 60000);
      if (!r.ok) throw new Error(r.status);
      found = (await r.json()).trips || [];
    }
  } catch { found = []; }
  if (seq !== transitSeq || !waypoint) return;
  // "now": the Wiener Linien planner also answers with trips that already began (the walk to the stop started earlier)
  if (whenMode === "now") found = found.filter((t) => !begun(t));
  tripList = later ? tripList.concat(found.filter((t) => !tripList.some((x) => tripKey(x) === tripKey(t)))) : found;
  if (!tripList.length) { $("tripOptions").hidden = true; $("tripLegs").hidden = true; $("tripDist").textContent = dayLimited() && !OWN_PLANNER ? dayLimitShort() : tr("keine Öffi-Verbindung"); tripBusy(false); return; }
  renderOptions(later ? tripList.length - found.length : 0);
  if (!later) { drawTrip(tripList[0], true); if (OWN_PLANNER) realWalks(tripList[0], seq); }
  tripBusy(false);
}
const tripKey = (t) => t.legs.map((l) => l.line + l.from.time).join("|");
// an open list for "now" drops what can no longer be reached: once a trip has begun, ask again (not while the day's
// limit is reached: the answer would be a refusal)
setInterval(() => {
  if (whenMode === "now" && tripMode === "oeffi" && waypoint && !$("tripOptions").hidden && tripList.some(begun) && !dayLimited()) transitRoute();
}, 30000);
// a trip whose first step lies before this minute (Vienna time; times are HH:MM, a day wraps at midnight)
function begun(t) {
  const [h, m] = firstTime(t).split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return false;
  let d = h * 60 + m - Math.floor(viennaClock().sec / 60);
  if (d < -720) d += 1440; else if (d > 720) d -= 1440;
  return d < 0;
}
const firstTime = (t) => t.legs[0]?.from.time || "";
const lastTime = (t) => t.legs[t.legs.length - 1]?.to.time || "";
let chosen = 0;
function renderOptions(select = 0) {
  const box = $("tripOptions");
  chosen = select;
  // (the legs live under the chosen connection: back in their own place before the list is made anew)
  if ($("tripLegs").parentNode === box) box.after($("tripLegs"));
  box.replaceChildren(...tripList.map((t, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "opt"; b.setAttribute("aria-pressed", String(i === chosen));
    const [h, m] = (t.duration || "0:0").split(":").map(Number);
    b.append(Object.assign(document.createElement("span"), { className: "opt-times", textContent: tr("{a} bis {b}", { a: firstTime(t), b: lastTime(t) }) }));
    const lines = document.createElement("span"); lines.className = "opt-lines";
    for (const l of t.legs) if (!l.walk && l.line) lines.append(badge(l.line, l.colour));
    b.append(lines, Object.assign(document.createElement("span"), { className: "opt-dur", textContent: `${h ? h + " h " : ""}${m} min` }));
    b.addEventListener("click", () => {
      chosen = i;
      for (const x of box.querySelectorAll(".opt")) x.setAttribute("aria-pressed", String(x === b));
      clearTransit(); drawTrip(t, true); if (OWN_PLANNER) realWalks(t, transitSeq);
    });
    return b;
  }));
  const more = document.createElement("button");
  more.type = "button"; more.className = "opt-more"; more.textContent = tr("Spätere Verbindungen");
  more.addEventListener("click", () => {
    const last = tripList[tripList.length - 1], [hh, mm] = firstTime(last).split(":").map(Number);
    const mins = hh * 60 + mm + 1;
    const d = new Date(nowMs()); const day = $("whenInput").value && whenMode !== "now" ? $("whenInput").value.slice(0, 10).replace(/-/g, "") : `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    transitRoute({ date: day, time: String(Math.floor(mins / 60) % 24).padStart(2, "0") + String(mins % 60).padStart(2, "0"), sec: mins * 60 });
  });
  box.append(more);
  box.hidden = false;
  if (select) box.querySelectorAll(".opt")[select]?.scrollIntoView({ block: "nearest" });
}
function drawTrip(t, first = false) {
  const [h, m] = (t.duration || "0:0").split(":").map(Number);
  $("tripDist").textContent = `${h ? h + " h " : ""}${m} min` + (t.changes ? (LANG === "de" ? `, ${t.changes}x umsteigen` : ", " + navText(t.changes > 1 ? "{n} changes" : "{n} change", { n: t.changes })) : "");
  const legs = $("tripLegs");
  legs.replaceChildren(...t.legs.filter((l) => l.from.name !== l.to.name || (l.walk && l.path.length > 3)).map((l) => {
    const el = document.createElement("div"); el.className = "leg";
    const time = document.createElement("span"); time.className = "leg-time"; time.textContent = l.from.time;
    if (l.walk) { el.append(time, Object.assign(document.createElement("span"), { className: "leg-walk", textContent: tr("zu Fuß") }), Object.assign(document.createElement("span"), { className: "leg-to", textContent: l.to.name })); }
    else el.append(time, badge(l.line, l.colour), Object.assign(document.createElement("span"), { className: "leg-to", textContent: tr("{a} bis {b}", { a: l.from.name, b: l.to.name }) }));
    return el;
  }));
  legs.hidden = false;
  // one column: the chosen connection's legs open right under it in the list, not as a second panel below the list
  const opts = $("tripOptions"), at = opts.hidden ? null : opts.querySelectorAll(".opt")[chosen];
  if (at) { if (at.nextSibling !== legs) at.after(legs); } else if (legs.parentNode === opts) opts.after(legs);
  noteTripDisruptions(t, legs);
  const features = t.legs.filter((l) => l.path.length > 1).map((l) => ({ type: "Feature", geometry: { type: "LineString", coordinates: l.path },
    properties: { walk: l.walk, colour: l.walk ? "#FFFFFF" : (l.colour || lineColour(l.line)) } }));
  map.getSource("transit")?.setData({ type: "FeatureCollection", features });
  showAbroad(leavesAustria(t.legs.map((l) => l.path)));
  const rides = t.legs.filter((l) => !l.walk && l.path.length > 1);
  const stopFeats = [];
  rides.forEach((l, i) => {
    const start = l.path[0], end = l.path[l.path.length - 1];
    const prevEnd = i > 0 ? rides[i - 1].path[rides[i - 1].path.length - 1] : null;
    const isTransferHere = prevEnd && dist(prevEnd[0], prevEnd[1], start[0], start[1]) < 80;
    if (isTransferHere) {
      // upgrade the previous ride's alighting dot into one clean transfer ring
      const prev = stopFeats[stopFeats.length - 1];
      if (prev) prev.properties.change = 1;
    } else {
      stopFeats.push({ type: "Feature", geometry: { type: "Point", coordinates: start }, properties: { change: i > 0 ? 1 : 0, colour: l.colour || lineColour(l.line) } });
    }
    stopFeats.push({ type: "Feature", geometry: { type: "Point", coordinates: end }, properties: { change: 0, colour: l.colour || lineColour(l.line) } });
  });
  map.getSource("transit-stops")?.setData({ type: "FeatureCollection", features: stopFeats });
  if (first) setTransitBadges(rides);
  dimForTrip(true);
  const all = t.legs.flatMap((l) => l.path);
  if (first && all.length > 1) {
    const xs = all.map((c) => c[0]), ys = all.map((c) => c[1]);
    const phone = innerWidth <= 640;
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]],
      { padding: phone ? { top: 70, bottom: Math.min(innerHeight * 0.55, 420), left: 30, right: 60 } : { top: 200, bottom: 80, left: 280, right: 80 },
        pitch: 40, duration: reduceMotion ? 0 : 1200, maxZoom: 16.5 });
  }
  radar?.getSource("route")?.setData(all.length > 1 ? { type: "Feature", geometry: { type: "LineString", coordinates: all }, properties: {} } : empty);
  wpEl.querySelector(".wp-label").textContent = `${h ? h + " h " : ""}${m} min`;
}
map.on("load", () => {
  map.addSource("transit", { type: "geojson", data: empty });
  const round = { "line-cap": "round", "line-join": "round" };
  const wz = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 16, b];
  // ink outline, white band, then the line colour: reads above every other line on the map
  // zoom must be the outer expression; the walk/ride choice goes inside each stop
  const wzc = (wa, wb, ra, rb) => ["interpolate", ["linear"], ["zoom"], 10, ["case", ["get", "walk"], wa, ra], 16, ["case", ["get", "walk"], wb, rb]];
  map.addLayer({ id: "transit-ink", type: "line", source: "transit", layout: round, paint: { "line-color": "#0A121E", "line-width": wzc(6, 10, 10, 19) } });
  map.addLayer({ id: "transit-casing", type: "line", source: "transit", layout: round, paint: { "line-color": "#FFFFFF", "line-width": wzc(3.5, 6.5, 7.5, 14) } });
  map.addLayer({ id: "transit-ride", type: "line", source: "transit", filter: ["!", ["get", "walk"]], layout: round,
    paint: { "line-color": ["get", "colour"], "line-width": wz(4.5, 9) } });
  map.addLayer({ id: "transit-walk", type: "line", source: "transit", filter: ["get", "walk"], layout: round,
    paint: { "line-color": "#0A121E", "line-width": wz(2, 3.5), "line-dasharray": [0.4, 1.4] } });
  map.addSource("transit-stops", { type: "geojson", data: empty });
  map.addLayer({ id: "transit-stops", type: "circle", source: "transit-stops",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, ["case", ["==", ["get", "change"], 1], 6, 4.5], 16, ["case", ["==", ["get", "change"], 1], 10, 8]],
      "circle-color": "#FFFFFF",
      "circle-stroke-color": "#0A121E",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, ["case", ["==", ["get", "change"], 1], 3.5, 2.5], 16, ["case", ["==", ["get", "change"], 1], 4.5, 3.5]],
      "circle-pitch-alignment": "map",
    } });
});

/* ---------- your real position: asked for only when you press the button, kept in this browser ----------
   The position is never sent anywhere or stored. It only moves the player arrow; the map then loads the
   tiles around it from OpenFreeMap, as for any other place you look at. */
const locBtn = $("locate");
if (!("geolocation" in navigator)) locBtn.hidden = true;
function inside(p) { if (!BOUNDS) return true; const [[w, s], [e, n]] = BOUNDS; return p[0] > w && p[0] < e && p[1] > s && p[1] < n; }
function flash(text, href, linkText) {
  const n = $("notice"); n.replaceChildren(document.createTextNode(text));
  n.classList.remove("under-sign", "notice-low"); n.style.top = "";
  if (href) { const a = document.createElement("a"); a.href = href; a.textContent = linkText || tr("Öffnen"); a.className = "notice-link"; n.append(" ", a); }
  n.hidden = false;
  // as long as it takes to read: a short confirmation ("Gespeichert, nur auf diesem Gerät") about 2.5 s, a long note
  // up to 5.2 s, one with a link 8 s; a tap on it closes it at once
  const read = Math.min(5200, Math.max(2200, 1200 + text.length * 40));
  clearTimeout(flash.t); flash.t = setTimeout(() => { n.hidden = true; }, href ? 8000 : read);
  n.onclick = (e) => { if (!e.target.closest("a")) { clearTimeout(flash.t); n.hidden = true; } };
}
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function placeMe(p) {
  if (!inside(p)) {
    const inAT = p[0] > 9.3 && p[0] < 17.3 && p[1] > 46.3 && p[1] < 49.1;
    if (inAT && CITY.mode !== "tiles") {
      flash(tr("Du bist gerade nicht in {city}. Auf maps.nenaj.at siehst du dich überall in Österreich.", { city: CITY.name }), cityUrl(CITIES.welt, `#map=15/${p[1].toFixed(5)}/${p[0].toFixed(5)}/0/40`), tr("Dorthin"));
    } else flash(tr("Du bist gerade nicht in {city}. Der Pfeil bleibt, wo er ist.", { city: placeName("Österreich") }));
    return;
  }
  {
    player.pos = p;
    showPlayer();
    map.flyTo({ center: player.pos, zoom: Math.max(map.getZoom(), 16), duration: reduceMotion ? 0 : 1400 });
    setTimeout(() => offlinePack(p, true), 4000); // what is around you stays on the device
    if (!startPick) setStartField(tr("Mein Standort"));
    updateRoute();
  }
}
// opened on maps.nenaj.at/ with no place of its own in the link, and the position already allowed in this browser:
// the map goes there once it stands, as the button would. Never asked for here: the question only comes with a tap
if (WORLD && !FOCUS && !LAND_PAGE && !hadHash && !hashParams().has("land") && navigator.permissions?.query) {
  navigator.permissions.query({ name: "geolocation" }).then((st) => { if (st.state === "granted") map.once("idle", () => { locBtn.noRough = true; locBtn.click(); }); }).catch(() => {});
}
/* no position from the browser (a computer without GPS or Wi-Fi positioning, the position not allowed, no answer in
   time): only after a press of the button, the map asks its own Worker which city your internet connection belongs to
   (worker.js /api/where, Cloudflare's own data, to a tenth of a degree) and flies there. That is not your position: no
   arrow moves, no route or navigation starts from it, and the note says where it comes from. Asked of the Worker on
   this address itself, never of api.nenaj.at (which has no such data); where there is none (the apps, the program on
   your own computer, offline) the answer is not ok and the map says, as before, that there is no position */
async function roughPlace(denied) {
  let w = null;
  try {
    const r = await fetch("/api/where", { cache: "no-store", signal: AbortSignal.timeout?.(4000) });
    if (r.ok && (r.headers.get("Content-Type") || "").includes("json")) w = await r.json();
  } catch {}
  const lat = Number(w?.lat), lon = Number(w?.lon), cc = /^[A-Z]{2}$/.test(w?.country || "") ? w.country : "";
  // (a point only with its city's name: else the country)
  const p = w && typeof w.city === "string" && w.city && Number.isFinite(lat) && Number.isFinite(lon) && w.lat != null && w.lon != null ? [lon, lat] : null;
  // the country, for its name and its box (laender.json "a2", "mb"), also on the pages that do not load it at the start
  let land = null;
  if (cc) land = ((await (COUNTRY_LIST || fetch(`/data/welt/laender.json?v=${DV}`).then((r) => r.json())).catch(() => [])) || []).find((c) => c.a2 === cc) || null;
  const box = land?.mb?.length === 4 && land.mb.every(Number.isFinite) ? land.mb : null;
  if (!p && !box) return false;
  const city = typeof w.city === "string" ? w.city.slice(0, 60) : "";
  const place = (p && city) || (land ? landName(land) : "") || city;
  // (a city: if the rough point falls inside a known city's bounds, frame that city cleanly centered in the free
  // viewport area; otherwise fly to the rough point with viewport padding so the legend and buttons never push it off)
  const zoom = innerWidth < 640 ? 10 : 11;
  const leg = document.querySelector(".legend"), legR = innerWidth > 640 && leg?.dataset.open === "true" ? Math.round(leg.getBoundingClientRect().right) + 16 : 40;
  const pad = innerWidth > 640 ? { left: legR, right: 76, top: 48, bottom: 56 } : { left: 16, right: 64, top: 64, bottom: 88 };
  const inBox = (pt, b) => b && pt[0] >= b[0][0] && pt[0] <= b[1][0] && pt[1] >= b[0][1] && pt[1] <= b[1][1];
  const known = p && (Object.values(CITIES).find((c) => !c.mode && inBox(p, c.bounds))
    || Object.values(FEEDS).find((f) => inBox(p, f.bounds))) || null;
  const bounds = box && [[box[0], box[1]], [box[2], box[3]]];
  // outside Austria from one of Austria's pages, or off the island of a country's page (/oesterreich, /deutschland):
  // on the world map as a whole, which says the same there (see roughNote below)
  const at = known?.start || p || [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const away = WORLD ? ISLAND.size > 0 && !(ISLAND_RINGS && onIsland(at)) : cc ? cc !== "AT" : !!BOUNDS && !inside(at);
  const cityMaxZoom = innerWidth < 640 ? 11.2 : 11.8;
  const cam = away && (known ? map.cameraForBounds(known.bounds, { maxZoom: cityMaxZoom, padding: pad })
    : p ? { center: { lng: lon, lat }, zoom } : map.cameraForBounds(bounds, { maxZoom: 7.5, padding: pad }));
  if (cam) {
    const c = cam.center, cl = Array.isArray(c) ? { lng: c[0], lat: c[1] } : c, world = cityUrl(CITIES.welt), same = location.pathname === world;
    location.assign(world + location.search + `#map=${(+cam.zoom).toFixed(2)}/${(+cl.lat).toFixed(4)}/${(+cl.lng).toFixed(4)}&ungefaehr=${denied ? 2 : 1}:${encodeURIComponent(place)}`);
    // (the world's own address with an island picked: only the part after # changes, so the page loads anew)
    if (same) location.reload();
    return true;
  }
  const dur = reduceMotion ? 0 : 2400;
  if (known) map.fitBounds(known.bounds, { maxZoom: cityMaxZoom, padding: pad, pitch: 0, bearing: 0, duration: dur, essential: true });
  else if (p) map.flyTo({ center: p, zoom, padding: pad, pitch: 0, bearing: 0, duration: dur, essential: true });
  else map.fitBounds(bounds, { maxZoom: 7.5, padding: pad, pitch: 0, bearing: 0, duration: dur });
  roughNote(denied, place);
  return true;
}
const roughNote = (denied, place) => flash(tr(denied ? "Standort nicht freigegeben. Ungefährer Standort über deine Internetverbindung: {place}." : "Ungefährer Standort über deine Internetverbindung: {place}.", { place }));
// arrived on the world map from one of Austria's pages (above): the note there, and the part goes from the address
{
  const r = WORLD ? /^([12]):(.*)$/.exec(new URLSearchParams(hashAtStart.slice(1)).get("ungefaehr") || "") : null;
  if (new URLSearchParams(location.hash.slice(1)).has("ungefaehr")) linkParam("ungefaehr");
  if (r) map.once("idle", () => roughNote(r[1] === "2", r[2].replace(/[\u0000-\u001f]/g, "").slice(0, 60)));
}
locBtn.addEventListener("click", () => {
  locBtn.dataset.busy = "true";
  // (not for the press the page makes itself at the start, when the position is already allowed, nor for "Mein
  // Standort" in the route planner, which needs your real position: there the note as before)
  const rough = !locBtn.noRough; locBtn.noRough = false;
  const fail = async (err) => {
    if (rough && await roughPlace(err.code === 1)) { delete locBtn.dataset.busy; return; }
    delete locBtn.dataset.busy;
    // inside the apps the permission belongs to the app, not to a browser, and the phone asks only once
    const locMsg = (k) => { const s = tr(k); return player.pos ? s : s.replace(/ oder zieh den Pfeil(?=\.)| Den Pfeil kannst du auch ziehen\./g, ""); };
    if (err.code === 1) flash(PHONE_APP
      ? locMsg("Standort ist blockiert. Erlaube ihn für tiny maps in den Einstellungen deines Telefons oder zieh den Pfeil.")
      : isIOS
      ? locMsg("Standort ist blockiert. Am iPhone: Einstellungen, dann Chrome bzw. Safari, dann Standort auf „Beim Verwenden“ und die Seite neu laden. Den Pfeil kannst du auch ziehen.")
      : locMsg("Standort nicht freigegeben. Erlaube ihn in den Website-Einstellungen deines Browsers oder zieh den Pfeil."));
    else flash(locMsg("Standort gerade nicht verfügbar. Versuch es draußen noch einmal oder zieh den Pfeil."));
  };
  // a quick coarse fix first, then the precise one if it arrives
  let got = false;
  navigator.geolocation.getCurrentPosition((pos) => {
    got = true; delete locBtn.dataset.busy;
    exploredFix(pos);
    placeMe([pos.coords.longitude, pos.coords.latitude]);
    navigator.geolocation.getCurrentPosition((fine) => {
      exploredFix(fine);
      if (fine.coords.accuracy < pos.coords.accuracy && inside([fine.coords.longitude, fine.coords.latitude])) { player.pos = [fine.coords.longitude, fine.coords.latitude]; showPlayer(); updateRoute(); }
    }, () => {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }, (err) => { if (!got) fail(err); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
});


/* ---------- the cities' markers, drawn into the map ----------
   Austria's cities far out (on the cities' pages), the world's capitals and big cities (every page) and the compared
   countries' capitals: a pink pin with a dark name tag in the HUD's type. The map's own glyphs are only Noto Sans, so
   each marker is a picture, drawn once the type is in, at the screen's pixels, and shown by symbol layers just under
   the aircraft: an aircraft flies over a city's pin, the map's own collision keeps the markers apart (the more
   important first), and the tiles' place names keep out from under them. A pointer over one shows its tag in the
   route colour, a click flies in; the ones on the map are buttons in a list for the keyboard and screen readers (cmKeys).
   (Until 2026-12 they were HTML laid over the map: they hid the aircraft under them, and the map moved every one of
   them in every frame.) */
// (state on the function, not a const: the map's events and the startup code reach it before or after this line)
function cmS() {
  return (cmS.s ??= {
    src: { "cm-at": [], "cm-w": [], "cm-cmp": [] },   // the markers of each source, by the features' "i"
    layers: new Set(), ready: null, hover: null, keys: null, keysKey: "", favs: {},
    // (the style's load, waited for from the start: map.isStyleLoaded() is false again while tiles load, and "load"
    // comes only once)
    style: new Promise((ok) => (map.style?._loaded ? ok() : map.once("load", ok))),
    g: document.createElement("canvas").getContext("2d"),
    // (two device pixels on any sharp screen: the map draws at most two, see pixelRatio)
    R: (devicePixelRatio || 1) > 1 ? 2 : 1,
    phone: matchMedia("(max-width: 640px)"),
  });
}
cmS();   // (made at once: its wait for the style's load listens before "load" fires)
// the marker's measures, as the stylesheet had them (.city-mark, .city-pin, .city-name, the .minor ones and phones):
// the pin with a white and an ink ring, the tag in bold condensed capitals, letter-spaced, 7 px over the pin (8 px
// beside it). (On a phone a big city's name is larger than a capital's, 13 to 10 px, as it was)
function cmLook(minor, phone) {
  const small = phone || minor;
  return { pin: small ? 11 : 16, ring: small ? 2 : 3, edge: small ? 1 : 1.5, font: minor ? 13 : phone ? 10 : 16,
    pt: phone ? 2 : 3, px: phone ? 4 : 8, pb: phone ? 3 : 4, ls: phone ? 0.05 : 0.08 };
}
function cmFont(px) { return `700 ${px}px "Barlow Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; }
// (as text-transform: uppercase does it for the page's language)
function cmUpper(s) { try { return s.toLocaleUpperCase(document.documentElement.lang || undefined); } catch { return s.toUpperCase(); } }
// where the tag and the pin lie round the pin's middle, in CSS pixels, and the picture's box round both. The picture
// hangs from the pin's outer edge (its bottom edge for a tag above, its right edge for a tag on the left ...), and
// across that it is even round the pin: so the map puts the pin's middle on the city with one anchor and one offset
// per side and pin size (a feature's own numbers cannot make an offset), and the tag's edges fall on whole pixels
function cmGeom(name, minor, side, fav, phone) {
  const L = cmLook(minor, phone), g = cmS().g, text = cmUpper(name), ft = fav ? fmt(fav) : "";
  g.font = cmFont(L.font);
  const tw = g.measureText(text).width + [...text].length * L.font * L.ls;
  const fw = ft ? 6 + L.font + 3 + g.measureText(ft).width + ft.length * L.font * 0.02 : 0;
  const bw = 2 * Math.ceil((2 * L.px + tw + fw) / 2), bh = L.pt + L.font + L.pb, h = L.pin / 2, R = Math.ceil(h + L.ring + L.edge);
  const across = side === "left" || side === "right";
  const bx = Math.round(side === "left" ? -h - 8 - bw : side === "right" ? h + 8 : -bw / 2);
  const by = Math.round(side === "below" ? h + 7 : across ? -bh / 2 : -h - 7 - bh);
  let x0, y0, W, H;
  if (across) { H = 2 * Math.max(R, Math.ceil(bh / 2) + 1); y0 = -H / 2; x0 = side === "left" ? bx : -R; W = (side === "left" ? R : bx + bw) - x0; }
  else { W = Math.max(bw, 2 * R); x0 = -W / 2; y0 = side === "below" ? -R : by; H = (side === "below" ? by + bh : R) - y0; }
  return { L, text, ft, tw, bw, bh, bx, by, x0, y0, W, H, R };
}
// the anchor and offset for each side, by the pin's outer radius (13 px, 9 px for the small pins)
const CM_ANCHOR = { above: "bottom", below: "top", left: "right", right: "left" };
function cmOffset() {
  const m = ["match", ["get", "o"]];
  for (const R of [13, 9]) m.push(`above${R}`, ["literal", [0, R]], `below${R}`, ["literal", [0, -R]], `left${R}`, ["literal", [R, 0]], `right${R}`, ["literal", [-R, 0]]);
  return [...m, ["literal", [0, 0]]];
}
// a picture's name says all it shows: cm/<p|d>/<minor>/<side>/<favourites>/<hover>/<name>
function cmId(it, hover) { return `cm/${cmS().phone.matches ? "p" : "d"}/${it.minor ? 1 : 0}/${it.side || "above"}/${it.fav || 0}/${hover ? 1 : 0}/${it.name}`; }
function cmText(g, text, x, y, ls) {
  if ("letterSpacing" in g) { g.letterSpacing = `${ls}px`; g.fillText(text, x, y); g.letterSpacing = "0px"; return; }
  for (const ch of text) { g.fillText(ch, x, y); x += g.measureText(ch).width + ls; }
}
function cmDraw(id) {
  const [, p, minor, side, fav, hover, ...rest] = id.split("/");
  const G = cmGeom(rest.join("/"), minor === "1", side, +fav, p === "p"), L = G.L, R = cmS().R;
  const css = getComputedStyle(document.documentElement), v = (n, d) => css.getPropertyValue(n).trim() || d;
  const c = document.createElement("canvas"); c.width = G.W * R; c.height = G.H * R;
  const g = c.getContext("2d");
  g.scale(R, R); g.translate(-G.x0, -G.y0);
  g.fillStyle = hover === "1" ? v("--route", "#FF3D8F") : v("--hud-solid", "rgb(9 15 26 / .94)");
  g.fillRect(G.bx, G.by, G.bw, G.bh);
  // the line box is the font size high (line-height 1), the letters set in it as the browser sets them
  g.font = cmFont(L.font); g.fillStyle = v("--fg", "#F5F8FC"); g.textBaseline = "alphabetic";
  const m = g.measureText(G.text), asc = m.fontBoundingBoxAscent ?? L.font * 0.8, desc = m.fontBoundingBoxDescent ?? L.font * 0.2;
  const y = G.by + L.pt + (L.font - asc - desc) / 2 + asc;
  cmText(g, G.text, G.bx + L.px, y, L.font * L.ls);
  // the favourites in the city: a star and their count after the name (far out the pin covers their hearts)
  if (G.ft) {
    const x = G.bx + L.px + G.tw + 6, star = cmS().star;
    if (star?.complete && star.naturalWidth) g.drawImage(star, x, G.by + L.pt, L.font, L.font);
    cmText(g, G.ft, x + L.font + 3, y, L.font * 0.02);
  }
  const ink = v("--ink", "#0A121E"), pin = (r, col) => { g.beginPath(); g.arc(0, 0, r, 0, 2 * Math.PI); g.fillStyle = col; g.fill(); };
  pin(L.pin / 2 + L.ring + L.edge, ink); pin(L.pin / 2 + L.ring, "#fff"); pin(L.pin / 2, v("--route", "#FF3D8F"));
  return g.getImageData(0, 0, c.width, c.height);
}
// the pictures are made when the map first asks for one (only the markers it shows), and so are the empty boxes
// that keep the tiles' names off the country names and the compared countries' tags (ob-<w>-<h>, see frei)
map.setMissingStyleImageResolver?.((id) => {
  if (map.hasImage(id)) return;
  const ob = /^ob-(\d+)-(\d+)$/.exec(id);
  if (ob) map.addImage(id, { width: +ob[1], height: +ob[2], data: new Uint8Array(+ob[1] * +ob[2] * 4) });
  else if (id.startsWith("cm/")) { try { map.addImage(id, cmDraw(id), { pixelRatio: cmS().R }); } catch (err) { console.warn("city marker", err); } }
});
// the type first (a picture drawn before it would keep the fallback's letters), and the star for the favourites
function cmReady() {
  const s = cmS();
  return (s.ready ??= Promise.race([document.fonts?.load(cmFont(16), "WIENÖSTERREICH") ?? Promise.resolve(), new Promise((ok) => setTimeout(ok, 3000))])
    .catch(() => {})
    .then(() => new Promise((ok) => { s.star = Object.assign(new Image(), { onload: ok, onerror: ok, src: savedIcon("star") }); setTimeout(ok, 1500); }))
    .then(() => s.style));
}
// a source's markers as features: the picture, and how it hangs from the pin (see cmGeom)
function cmData(src, list) {
  const s = cmS();
  if (list) s.src[src] = list;
  const feats = s.src[src].map((it, i) => {
    const side = it.side || "above", G = cmGeom(it.name, it.minor, side, it.fav || 0, s.phone.matches);
    it.box = [G.x0, G.y0, G.W, G.H]; it.a = CM_ANCHOR[side]; it.o = side + G.R;
    return { type: "Feature", properties: { i, img: cmId(it, false), a: it.a, o: it.o, g: it.g ?? 0, r: it.rank ?? 0, c: it.c || "" }, geometry: { type: "Point", coordinates: it.at } };
  });
  const fc = { type: "FeatureCollection", features: feats };
  if (map.getSource(src)) map.getSource(src).setData(fc); else map.addSource(src, { type: "geojson", data: fc });
  cmSoon(600);
}
// the layers' order from the bottom: the world's (the least important lowest, so the most important is placed first),
// Austria's, the compared capitals with the boxes of their countries' tags over them, the hovered one; then the aircraft
function cmRank(id) { return id.startsWith("cm-w-") ? -Number(id.slice(5)) : { "cm-at": 1, "cm-cmp": 2, "cm-cmp-frei": 3, "cm-hover": 4 }[id] ?? 0; }
function cmOrder() { return [...cmS().layers].filter((id) => map.getLayer(id)).sort((a, b) => cmRank(a) - cmRank(b)); }
// (the air round a marker as the hand-made placing kept it: 2 px over the tag, 3 px beside it, 1.5 px under the pin's
// ring; with more, at the globe view Paris gave way to Rome)
function cmLayer(id, source, { overlap = false, ignore = false, pad = [2, 3, 1, 3], min, max, filter, paint, offset } = {}) {
  // (none on the pictures of the map made for the underlay, scripts/underlay.mjs)
  if (map.getLayer(id) || UNDERLAY_MODE) return;
  map.addLayer({ id, type: "symbol", source, ...(min != null ? { minzoom: min } : {}), ...(max != null ? { maxzoom: max } : {}), ...(filter ? { filter } : {}),
    layout: { "icon-image": ["get", "img"], "icon-anchor": ["get", "a"], "icon-offset": offset || cmOffset(), "icon-padding": pad,
      "icon-allow-overlap": overlap, "icon-ignore-placement": ignore, "symbol-sort-key": ["get", "r"],
      "icon-rotation-alignment": "viewport", "icon-pitch-alignment": "viewport" },
    paint: paint || {} });
  cmS().layers.add(id);
  airOnTop();
}
// the layers a click or the pointer means (the compared capitals only show where they are)
function cmHitLayers() { return cmOrder().filter((id) => id === "cm-at" || id.startsWith("cm-w-")); }
// the markers the map shows just now (placed, not pushed out by a more important one)
function cmPlaced(box) {
  const layers = cmHitLayers(), s = cmS(), seen = new Set(), out = [];
  if (!layers.length) return out;
  for (const f of box ? map.queryRenderedFeatures(box, { layers }) : map.queryRenderedFeatures({ layers })) {
    const k = f.source + "/" + f.properties.i;
    if (seen.has(k)) continue;
    seen.add(k);
    const it = s.src[f.source]?.[f.properties.i];
    if (it) out.push(it);
  }
  return out;
}
// the marker under a point (its tag or its pin; of several, the one whose pin is nearest)
function cityTagAt(point) { return cmNearest(point, 3, Infinity); }
// the nearest pin within reach of a click (44 px, 56 on touch screens): a click just beside a small pin means the city
function nearCity(point) { const r = matchMedia("(pointer: coarse)").matches ? 56 : 44; return cmNearest(point, r, r); }
function cmNearest(point, box, reach) {
  let best = null, bd = reach;
  for (const it of cmPlaced([[point.x - box, point.y - box], [point.x + box, point.y + box]])) {
    const q = map.project(it.at), d = Math.hypot(q.x - point.x, q.y - point.y);
    if (d <= bd) { bd = d; best = it; }
  }
  return best;
}
function cmGo(it) {
  if (it.k === "at") enterCity(CITIES[it.slug]);
  else flyToCity(it.at);
}
// the pointer's (or the keyboard's) marker: its tag in the route colour, over the others, and its title as the tip
function cmHover(it) {
  const s = cmS();
  if (s.hover === it) return;
  s.hover = it;
  if (it) map.getCanvas().title = it.title || ""; else map.getCanvas().removeAttribute("title");
  if (!map.getSource("cm-hover")) {
    if (!it) return;
    map.addSource("cm-hover", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    cmLayer("cm-hover", "cm-hover", { overlap: true, ignore: true, pad: 0 });
  }
  map.getSource("cm-hover").setData({ type: "FeatureCollection", features: it ? [{ type: "Feature", properties: { img: cmId(it, true), a: it.a, o: it.o, r: 0 }, geometry: { type: "Point", coordinates: it.at } }] : [] });
}
map.on("movestart", () => { if (!cmS().keys?.contains(document.activeElement)) cmHover(null); });
// the keyboard's way to the markers: the ones on the map as buttons, hidden from sight, in the map's own place in the
// tab order (where the HTML markers were); a focused one shows its tag in the route colour. Built again when the map
// rests, never while the focus is in it
function cmKeys() {
  const s = cmS();
  if (!s.keys) {
    s.keys = document.createElement("div"); s.keys.className = "sr-only";
    map.getCanvasContainer().append(s.keys);
  }
  if (s.keys.contains(document.activeElement)) return;
  const list = cmPlaced();
  const key = list.map((it) => it.k + it.name + (it.fav || "")).join("|");
  if (key === s.keysKey) return;
  s.keysKey = key;
  s.keys.replaceChildren(...list.map((it) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = it.fav ? `${it.name}, ${tr("Favoriten")} ${fmt(it.fav)}` : it.name; if (it.title) b.title = it.title;
    // (the focus goes to the map, which flies in: the list is built again for where it lands)
    b.addEventListener("click", () => { map.getCanvas().focus({ preventScroll: true }); cmGo(it); });
    b.addEventListener("focus", () => cmHover(it));
    b.addEventListener("blur", () => cmHover(null));
    return b;
  }));
}
// the screen boxes of the markers shown, which the country names keep out of (LABEL_BOXES), with a little air
function cmLabels() {
  const boxes = cmPlaced().map((it) => { const q = map.project(it.at), [x0, y0, w, h] = it.box;
    return [q.x + x0 - 4, q.y + y0 - 4, q.x + x0 + w + 4, q.y + y0 + h + 4]; });
  LABEL_BOXES.length = 0; LABEL_BOXES.push(...boxes);
  document.dispatchEvent(new Event("labels"));
}
// both looked at again once the map has moved and placed its symbols, and after new markers or an island (not on
// "idle": with aircraft on the map that comes with nearly every frame); while tiles still load, a little later
function cmSoon(ms = 400, tries = 5) {
  clearTimeout(cmSoon.t);
  cmSoon.t = setTimeout(() => { if (!map.areTilesLoaded() && tries > 0) { cmSoon(400, tries - 1); return; } cmLabels(); cmKeys(); }, ms);
}
map.on("moveend", () => cmSoon());
// a phone turned past 640 px wide (or a window made narrow): the smaller markers
cmS().phone.addEventListener?.("change", () => { for (const src of ["cm-at", "cm-w", "cm-cmp"]) if (map.getSource(src)) cmData(src); });

/* ---------- far out: the cities as big markers (the cities' pages, which reach all of Austria) ---------- */
// (in the map, see cmS; up to the zoom where the first blips come in, so names and blips never share the screen)
if (!WORLD) cmReady().then(cmAtData);
function cmAtData() {
  const list = [];
  for (const c of Object.values(CITIES)) {
    if (c.mode === "tiles" || c.mode === "world") continue;
    // neighbours that sit close together get their names on different sides: St. Pölten left, Wien right, Eisenstadt below
    const side = { stpoelten: "left", wien: "right", eisenstadt: "below", bregenz: "right", innsbruck: "below" }[c.slug] || "above";
    // (a click flies into the city on the same page, see cmGo)
    list.push({ k: "at", slug: c.slug, name: c.name, at: c.start, side, fav: cmS().favs[c.slug] || 0, title: tr("{city} mit allen Details öffnen", { city: c.name }) });
  }
  cmData("cm-at", list);
  // (always shown; the world's markers keep clear of them)
  cmLayer("cm-at", "cm-at", { overlap: true, max: LEVELS[0] });
}

/* ---------- one address for Austria and its cities: into a city without a page change ----------
   Every page already roams all Austria. Flying into a city (a pin, a legend link or just zooming in) loads that
   city's districts, U-Bahn lines, street graph and timetable, and the title, legend counts and address follow:
   maps.nenaj.at/graz. Zooming far out again makes it maps.nenaj.at/, all Austria. No page loads. */
let shownPlace = WORLD ? null : CITY;
function enterCity(c, fly = true) {
  if (fly) map.flyTo({ center: c.start, zoom: innerWidth < 640 ? c.zoom - 1 : c.zoom, pitch: 56, bearing: -22, duration: reduceMotion ? 0 : 3200, curve: 1.4, essential: true });
  showPlace(c);
  if (AC?.slug === c.slug) return;
  AC = c;
  graphLoad = null; G = null; TT = null; // the next route asks for this city's street graph
  for (const k in LINE_COLOUR) delete LINE_COLOUR[k];
  map.getSource("bezirke")?.setData(D("districts"));
  map.getSource("ubahn")?.setData(c.slug === "wien" && ubahnTracks ? ubahnTracks : D("lines"));
  loadDistricts(); loadLineColours();
}
function showPlace(c) {
  if (WORLD || shownPlace === c) return;
  shownPlace = c;
  const all = c.mode === "tiles";
  document.title = `${c.name}, ${tr("Karte")}`;
  document.querySelector(".legend-title").textContent = c.name;
  if (CATS.length) {
    for (const cat of CATS) cat.n = all ? AT_COUNTS[cat.key] ?? cat.n : c.kinds?.[cat.key] || 0;
    for (const b of document.querySelectorAll(".kind[data-key]")) {
      const cat = CATS.find((x) => x.key === b.dataset.key), n = b.querySelector(".n");
      if (cat && n) n.textContent = cat.n >= 0 ? fmt(cat.n) : "";
    }
    applyFilters();
  }
  // (all of Austria is /oesterreich since the world became "/": with "/" here, a city page zoomed out wrote the world's
  // address over the Austria view, and anything that reloaded it, or shared it, showed something else)
  history.replaceState(history.state, "", (TEST_PAGE ? "/pwa-test" : all ? "/oesterreich" : `/${c.slug}`) + location.search + location.hash);
}
// zooming into a city by hand counts the same; far out it is all Austria again
if (!WORLD) map.on("moveend", () => {
  const z = map.getZoom(), p = map.getCenter();
  if (z < 8.5) return showPlace(CITIES.oesterreich);
  if (z < 10.5) return;
  const c = Object.values(CITIES).find((x) => !x.mode && x.bounds && p.lng > x.bounds[0][0] && p.lng < x.bounds[1][0] && p.lat > x.bounds[0][1] && p.lat < x.bounds[1][1]);
  if (c && c.slug !== shownPlace?.slug) enterCity(c, false);
});

/* ---------- the world page follows where the view is: a country alone as an island (/deutschland), a capital with live
   Öffis (/london), an Austrian city (/wien), Austria or the world (both /) names the legend, the tab and the address,
   so a reload or a shared link opens the
   page for that place. (The Öffis already follow the view, see the vehicles' city below, and so does Miniatur.) A new
   place counts once the middle of the view has stayed in it for a second, at a zoom where it means something: no
   flapping at a border, and a flight that only passes over a city changes nothing ---------- */
function worldPlace() {
  const z = map.getZoom(), c = map.getCenter(), p = [c.lng, c.lat];
  const inB = (b) => b && p[0] > b[0][0] && p[0] < b[1][0] && p[1] > b[0][1] && p[1] < b[1][1];
  // one country as an island: its own address (maps.nenaj.at/deutschland), which opens it so again
  if (ISLAND.size === 1) {
    const x = LAND_INFO?.get([...ISLAND][0]);
    if (x?.s) return { slug: "land-" + x.id, name: landName(x), path: `/${x.s}` };
  }
  // (a country's page before the island is drawn: still that country, so the address stays; a capital's the same
  // before the list of capitals is there)
  if (LAND_PAGE && !LAND_INFO) return { slug: "land-" + LAND_PAGE, name: CITY.name, path: sheets.mapPath() };
  if (FOCUS?.cap && !CAPS) return { slug: FOCUS.slug, name: placeName(FOCUS.name), path: sheets.mapPath() };
  if (z >= 9) {
    for (const [slug, F] of Object.entries(FEEDS)) if (F.page === "world" && inB(F.bounds)) return { slug, name: placeName(F.name), path: `/${slug}` };
    for (const x of Object.values(CITIES)) if (!x.mode && inB(x.bounds)) return { slug: x.slug, name: x.name, path: `/${x.slug}` };
    // any other capital: the nearest one within about 30 km of the middle of the view (maps.nenaj.at/rom)
    const k = Math.cos((p[1] * Math.PI) / 180);
    let best = null, bd = 0.3;
    for (const x of CAPS || []) { const d = Math.hypot((x.at[0] - p[0]) * k, x.at[1] - p[1]); if (d < bd) { bd = d; best = x; } }
    if (best) return { slug: best.s, name: landName(best), path: `/${best.s}` };
  }
  if (z >= 6 && inAustria(p)) return { slug: "oesterreich", name: CITIES.oesterreich.name, path: "/" };
  return { slug: "welt", name: CITY.name, path: "/" };
}
// (Austria's border once it is loaded on the world page, else the box around it)
const inAustria = (p) => (AT_AREA ? inRing(p, AT_AREA.coordinates[0]) : p[0] > AT_BOX[0][0] && p[0] < AT_BOX[1][0] && p[1] > AT_BOX[0][1] && p[1] < AT_BOX[1][1]);
let worldHere = WORLD ? (FOCUS?.slug || (LAND_PAGE ? "land-" + LAND_PAGE : "welt")) : null;
if (WORLD) {
  let timer = 0, pending = null;
  const apply = (pl) => {
    worldHere = pl.slug;
    document.title = `${pl.name}, ${tr("Karte")}`;
    document.querySelector(".legend-title").textContent = pl.name;
    for (const a of document.querySelectorAll(".city-link.is-live")) a.dataset.here = a.getAttribute("href") === pl.path ? "1" : "";
    if (sheets.mapPath() !== pl.path) history.replaceState(history.state, "", pl.path + location.search + location.hash);
  };
  const follow = () => {
    const pl = worldPlace();
    if (pl.slug === worldHere) { clearTimeout(timer); pending = null; return; }
    if (pending === pl.slug) return;
    pending = pl.slug; clearTimeout(timer);
    timer = setTimeout(() => { pending = null; const now = worldPlace(); if (now.slug === pl.slug && now.slug !== worldHere) apply(now); }, 1000);
  };
  map.on("moveend", follow);
  // (and once the map is up: opened as /#map=15/48.2/16.37 it is in Wien from the start; and when an island is picked
  // or let go of, also without the view moving)
  map.once("idle", follow);
  // (a country picked or let go of is a choice, not a passing view: its address and name come at once)
  // (once the capitals are there, a capital's page takes its name in the page's language: Rome, not Rom)
  document.addEventListener("capitals", () => { const pl = worldPlace(); if (pl.slug === worldHere && FOCUS?.cap) apply(pl); });
  document.addEventListener("island", () => setTimeout(() => {
    const pl = worldPlace();
    if (pl.slug.startsWith("land-") || worldHere?.startsWith("land-")) { clearTimeout(timer); pending = null; apply(pl); } else follow();
  }, 0));
}

/* ---------- the phone keyboard: browsers lay it over the page instead of shrinking it, so the route planner's fields
   would sit under it. The keyboard's height goes into --kb (0 without one), the planner stands on top of it ---------- */
/* (the iOS app reports the keyboard's height over its view itself, bridge.js: html data-kb-h. Either way the page takes
   what covers its layout viewport: the visual viewport's shortfall, or the app's height less what the layout viewport
   itself already gave up to the keyboard, whichever is more. --kb-top: how far the browser panned the page to show a
   field, the room above the planner is that much less. "kbchange" on document tells the sheets, site/sheet.mjs) */
{
  const vv = window.visualViewport, root = document.documentElement;
  let full = innerHeight, last = "";
  const fit = () => {
    // (an app from before 2026-12-08 sets --kb itself and no data-kb-h: its value stands)
    if (root.dataset.kbNative && root.dataset.kbH == null) return;
    const app = root.dataset.kbNative ? Math.max(0, Number(root.dataset.kbH) || 0) : null;
    const seen = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
    const kb = Math.max(seen, app == null ? 0 : Math.round(app - Math.max(0, full - innerHeight)));
    const up = kb > 80, top = up && vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
    if (!up && (app == null || app === 0)) full = innerHeight;
    root.style.setProperty("--kb", (up ? kb : 0) + "px");
    root.style.setProperty("--kb-top", top + "px");
    document.body.classList.toggle("kb-up", up);
    const now = `${up ? kb : 0}/${top}`;
    if (now !== last) { last = now; document.dispatchEvent(new Event("kbchange")); }
  };
  vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit);
  addEventListener("tinymaps-kb", fit);
  if (root.dataset.kbNative) fit();
}
/* ---------- phone sheets: site/sheet.mjs moves them (docs/sheets.md; Bogen "tiny vienna", page "Karten-System") ---------- */
const cardSheet = makeSheet($("card"), {
  states: ["full", "half", "peek"], close: () => closeCard(), rank: 1,
  get: () => ($("card").classList.contains("peek") ? "peek" : $("card").classList.contains("expanded") ? "full" : "half"),
  set: (st) => { const c = $("card"); if (st === "peek" && !c.classList.contains("peek")) peekSize(); c.classList.toggle("peek", st === "peek"); c.classList.toggle("expanded", st === "full"); },
});
// (folded down like a place's card: only the row with the ways and the time stays, the map above is free; a tap on it
// unfolds it again. keepPeek keeps a downward swipe from full/half on peek instead of clearing the route. --peek is
// measured after resetting scrollTop so scrolled transit legs never produce a negative height)
function syncTripFold() {
  const folded = $("trip").classList.contains("peek"), b = $("tripFold");
  if (!b) return;
  b.setAttribute("aria-expanded", String(!folded));
  const lab = tr(folded ? "Details" : "Nur die Route ansehen");
  b.setAttribute("aria-label", lab); b.title = lab;
}
const tripSheet = makeSheet($("trip"), {
  states: ["full", "half", "peek"], keepPeek: true, close: () => clearWaypoint(), scrollers: ".trip-legs",
  get: () => ($("trip").classList.contains("peek") ? "peek" : $("trip").classList.contains("expanded") ? "full" : "half"),
  set: (st) => {
    const t = $("trip");
    if (st === "peek" && !t.classList.contains("peek")) { document.activeElement?.blur?.(); t.classList.add("peek"); tripPeekSize(); }
    else if (st !== "peek") t.classList.remove("peek");
    t.classList.toggle("expanded", st === "full");
    syncTripFold();
  },
});
function tripPeekSize() {
  const t = $("trip"), row = t.querySelector(".trip-row");
  t.scrollTop = 0;
  if (row) {
    const h = Math.ceil((row.getBoundingClientRect().bottom - t.getBoundingClientRect().top) / (tripSheet?.k?.() || 1));
    t.style.setProperty("--peek", Math.max(88, h) + "px");
  }
}
$("tripFold")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const folded = $("trip").classList.contains("peek");
  tripSheet.go(folded ? "half" : "peek");
});
$("trip").addEventListener("click", (e) => {
  // (the ways switch where they are: folded, a tap on Auto or Öffis changes the route and the row's time, nothing more)
  if (!$("trip").classList.contains("peek") || e.target.closest("#tripClose, #tripFold, #tripModes button")) return;
  e.preventDefault(); e.stopPropagation();
  tripSheet.go("half");
}, true);
// (the settings grow and shrink with their groups' folds, which move the sheet themselves)
makeSheet($("settings"), { close: () => $("settingsClose").click(), fixed: true, outside: true, drag: true, opener: () => $("settingsBtn") });
// the sheets on top of the others: a tap outside, Esc, the back step and a swipe down close them (site/sheet.mjs)
makeSheet($("shareMenu"), { kind: "top", outside: true, opener: () => shareFor?.btn, close: () => closeShare() });
makeSheet($("favTake"), { kind: "top", outside: true, head: ".take-head", scrollers: ".gi-list", opener: () => ftk.btn, close: () => closeFavTake() });
// (the question before a navigation starts: Esc, the back step and a swipe down answer it as its second button does)
makeSheet($("navTake"), { kind: "top", close: () => $("navTakeClose").click() });
// (the question before the first ride in the app: Esc, the back step and a swipe down put it away unanswered: the
// ride goes on without the location and it is asked again next time, see appRideAsk)
makeSheet($("rideExplain"), { kind: "top", head: "h2", close: () => { const b = $("rideExplain"); if (b._later) b._later(); else b.hidden = true; } });
/* ---------- the notice before the first navigation, and the question before speed camera announcements (Bogen "tiny
   vienna", page "Hinweise"; the same words stand in the legal pages, "Nutzungshinweise und Haftung") ----------
   The notice comes once, before the first navigation of any kind on this device (startNav waits for it): "Verstanden"
   starts the navigation from that tap (sound and the position may start inside it) and is remembered; Abbrechen, Esc,
   the back step or a swipe start nothing and it comes again next time. The question comes the first time the speed
   camera announcements are switched on on this device: only "Einschalten" switches them on and is remembered; anything
   else leaves the switch off. Each comes once: the card's own lines stay one short line each */
const NAV_OK = "tv-nav-ok", NAV_NOTICE = "1";   // (a new version of the notice's words would ask once more)
let navNoticeSeen = false, navNoticeThen = null;
const navNoticeOk = () => { if (navNoticeSeen) return true; try { return localStorage.getItem(NAV_OK) === NAV_NOTICE; } catch { return false; } };
// the link to the legal pages' section in both sheets, in the page's language; an instance without its own legal pages
// has no such link in its footer either (scripts/pages.py): none in the sheets then
function legalLinks() {
  const has = !!document.querySelector('a[href="/impressum"], a[href="/legal"]');
  for (const a of document.querySelectorAll(".legal-ask-more a")) { a.href = LANG === "de" ? "/impressum#nutzung" : "/legal#terms"; a.parentElement.hidden = !has; }
}
function navNotice(then) {
  navNoticeThen = then;
  legalLinks();
  $("navNotice").hidden = false;
  $("navNoticeOk").focus({ preventScroll: true, focusVisible: false });
}
function navNoticeClose(ok) {
  const then = navNoticeThen;
  navNoticeThen = null;
  $("navNotice").hidden = true;
  if (!ok) return;
  navNoticeSeen = true;
  try { localStorage.setItem(NAV_OK, NAV_NOTICE); } catch {}
  then?.();
}
$("navNoticeOk").addEventListener("click", () => navNoticeClose(true));
$("navNoticeNo").addEventListener("click", () => navNoticeClose(false));
makeSheet($("navNotice"), { kind: "top", head: ".legal-ask-head", scrollers: ".legal-ask-body", foot: ".legal-ask-acts", close: () => navNoticeClose(false) });
function camAsk() {
  legalLinks();
  $("camAsk").hidden = false;
  $("camAskNo").focus({ preventScroll: true, focusVisible: false });
}
function camAskClose(ok) {
  $("camAsk").hidden = true;
  if (ok) {
    try { localStorage.setItem("tv-blitzer", "on"); localStorage.setItem(CAM_OK, "1"); } catch {}
    loadBlitzer();
  }
  $("setBlitzer").checked = blitzerWarn();
}
$("camAskOk").addEventListener("click", () => camAskClose(true));
$("camAskNo").addEventListener("click", () => camAskClose(false));
makeSheet($("camAsk"), { kind: "top", head: ".legal-ask-head", scrollers: ".legal-ask-body", foot: ".legal-ask-acts", opener: () => $("setBlitzer"), close: () => camAskClose(false) });
// folded to its title: as tall as its head (measured: the head grows with a long name)
function peekSize() {
  const card = $("card"), head = card.querySelector(".card-head");
  // (to the head's bottom edge; the room under it is the stylesheet's: as much as the grip takes above, or the home bar's)
  card.style.setProperty("--peek", Math.ceil((head.getBoundingClientRect().bottom - card.getBoundingClientRect().top) / cardSheet.k()) + "px");
}
$("card").addEventListener("click", (e) => {
  if (!$("card").classList.contains("peek") || e.target.closest("#cardClose")) return;
  e.preventDefault(); e.stopPropagation();
  cardSheet.go("half");
}, true);
/* ---------- phone sheets: the page knows which one is open, and the sources fold away ---------- */
// (one search field at a time: the planner closes the search bar)
new MutationObserver(() => {
  document.body.classList.toggle("trip-open", !$("trip").hidden);
  if (!$("trip").hidden && !$("find").hidden) closeFind();
}).observe($("trip"), { attributes: true, attributeFilter: ["hidden"] });
// "Quellen" opens the sources panel (toggleSources, below); the old line of sources only where that cannot load
$("creditToggle").addEventListener("click", () => toggleSources());
// the footer wraps to a second row in long languages: the place name and the source list sit above it
new ResizeObserver(() => { const h = Math.ceil($("foot").getBoundingClientRect().height); if (h) document.documentElement.style.setProperty("--foot-h", h + "px"); }).observe($("foot"));

/* ---------- while an Öffi trip is shown, the rest of the map steps back ---------- */
let badges = [];
function setTransitBadges(rides) {
  for (const m of badges) m.remove();
  badges = [];
  const make = (pos, { line, colour, time, stop, end = false, below = false }) => {
    const el = document.createElement("div");
    el.className = "ride-badge" + (end ? " is-end" : "");
    if (line) el.append(badge(line, colour));
    if (time) el.append(Object.assign(document.createElement("span"), { className: "ride-time", textContent: time }));
    if (stop) el.append(Object.assign(document.createElement("span"), { className: "ride-stop", textContent: stop }));
    badges.push(new maplibregl.Marker({ element: el, anchor: below ? "top" : "bottom", offset: [0, below ? 12 : -12] }).setLngLat(pos).addTo(map));
  };
  rides.forEach((l, i) => {
    const start = l.path[0], end = l.path[l.path.length - 1];
    // boarding or transfer stop
    make(start, { line: l.line, colour: l.colour, time: l.from?.time || "", stop: l.from?.name || "", below: i % 2 === 1 });
    // if the next ride boards more than 80 m away (walk transfer), also label this ride's alighting stop
    const nextStart = i + 1 < rides.length ? rides[i + 1].path[0] : null;
    if (!nextStart || dist(end[0], end[1], nextStart[0], nextStart[1]) >= 80) {
      make(end, { time: l.to?.time || "", stop: l.to?.name || "", end: true, below: i % 2 === 0 });
    }
  });
}
function dimForTrip(on) {
  if (!map.getLayer("ubahn")) return;
  // (with Miniatur on, the U-Bahn's line and tracks are its own: it fades and hides them close up. Then they are not
  // set here; coming back from a trip only tells Miniatur what they are once the look is switched off, see owns())
  const set = (id, kind, prop, v) => {
    if (!map.getLayer(id) || lookNow()?.owns(id, kind, prop, on ? undefined : v)) return;
    if (kind === "paint") map.setPaintProperty(id, prop, v); else map.setLayoutProperty(id, prop, v);
  };
  set("ubahn", "paint", "line-opacity", on ? 0.18 : UBAHN_OPACITY);
  for (const id of ["ubahn-bett", "ubahn-schwellen", "ubahn-schiene-1", "ubahn-schiene1"]) set(id, "layout", "visibility", on ? "none" : "visible");
  if (map.getLayer("bezirk-grenze")) map.setPaintProperty("bezirk-grenze", "line-opacity", on ? 0.08 : 0.32);
  for (const id of [...POI_LAYERS, "pois-hover", "favs", "events", "events-l"]) if (map.getLayer(id)) map.setPaintProperty(id, "icon-opacity", on ? 0.28 : 1);
  if (map.getLayer("route")) map.setPaintProperty("route", "line-opacity", on ? 0 : 1);
  if (map.getLayer("route-fuss")) map.setPaintProperty("route-fuss", "icon-opacity", on ? 0 : 1);
}
function clearTransit(keepLegs) {
  map.getSource("transit")?.setData(empty);
  map.getSource("transit-stops")?.setData(empty);
  for (const m of badges) m.remove();
  badges = [];
  dimForTrip(false);
  if (!keepLegs) $("tripLegs").hidden = true;   // (kept while the planner asks again: they stay, dimmed, until the answer)
}

/* ---------- own Öffi planner (RAPTOR) over the city's timetable from the Mobilitätsverbünde / Wiener Linien GTFS ---------- */
let TT = null;
// Wien's timetable is fetched once, for the planner and the moving Öffis alike
let wienTT = null;
// (the lines come compact, steps in micro-degrees in one flat list: turned back into points here; and the trips
// per set of days as [days, first start, step, step ...]: turned back into [start, days], in order of start)
const decodeLines = (raw) => {
  if (raw?.enc) for (const p of raw.patterns) {
    const f = p.g, g = [];
    let x = 0, y = 0;
    for (let i = 0; i < f.length; i += 2) { x = i ? x + f[i] : f[i]; y = i ? y + f[i + 1] : f[i + 1]; g.push([x / 1e6, y / 1e6]); }
    p.g = g;
    if (raw.enc >= 2) {
      const t = [];
      for (const row of p.t) { let s = 0; for (let i = 1; i < row.length; i++) { s += row[i]; t.push([s, row[0]]); } }
      p.t = t.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    }
  }
  return raw;
};
const wienTransit = () => wienTT ??= fetch(`/data/wien/transit2.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).then(decodeLines).catch(() => null);
// (another city's timetable in the new form, or as it was built before)
const cityTransit = () => fetch(D("transit2")).then((r) => (r.ok ? r : fetch(D("transit")))).then((r) => (r.ok ? r.json() : null)).then(decodeLines);
const ttReady = () => TT || (TT = ((AC || CITY).slug === "wien" ? wienTransit() : cityTransit()).then((raw) => raw && prepTT({ ...raw })).catch(() => null));
function prepTT(raw) {
  const n = raw.stops.length;
  const at = Array.from({ length: n }, () => []);
  raw.patterns.forEach((p, pi) => p.s.forEach((s, k) => at[s].push(pi, k)));
  const foot = Array.from({ length: n }, () => []);
  for (const [a, b, t] of raw.foot) { foot[a].push(b, t); foot[b].push(a, t); }
  const grid = new Map(), cell = 0.01;
  raw.stops.forEach(([, x, y], i) => { const k = Math.floor(x / cell) + ":" + Math.floor(y / cell); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
  return { ...raw, at, footAt: foot, grid, cell };
}
function stopsNear(T, p, max) {
  const out = [], cx = Math.floor(p[0] / T.cell), cy = Math.floor(p[1] / T.cell);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of T.grid.get(cx + dx + ":" + (cy + dy)) || []) {
    const d = dist(p[0], p[1], T.stops[i][1], T.stops[i][2]);
    if (d <= max) out.push([i, Math.round((d * 1.3) / 1.25)]);
  }
  return out;
}
// the day of the week and the seconds since midnight in a city's own time zone (the capitals' timetables)
function cityClock(tz) {
  const fmt = (cityClock[tz] ||= new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }));
  const parts = fmt.formatToParts(new Date(nowMs()));
  const g = (t) => parts.find((x) => x.type === t)?.value;
  return { day: DAY[g("weekday").slice(0, 2)], sec: (+g("hour") % 24) * 3600 + +g("minute") * 60 + +g("second") };
}
function viennaClock() {
  // (one formatter for all calls: making one costs about a millisecond on a phone)
  const fmt = (viennaClock.fmt ||= new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }));
  const parts = fmt.formatToParts(new Date(nowMs()));
  const g = (t) => parts.find((x) => x.type === t)?.value;
  return { day: DAY[g("weekday").slice(0, 2)], sec: +g("hour") * 3600 + +g("minute") * 60 + +g("second") };
}
const hhmm = (sec) => { const m = ((Math.floor(sec / 60) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
function plan(T, from, to, dep, day) {
  const n = T.stops.length, K = 5, INF = 1e9, bit = svcBit(day), CHANGE = 60;
  const best = new Float64Array(n).fill(INF);
  const arr = [], parent = [];
  const access = stopsNear(T, from, 1000), egress = stopsNear(T, to, 1000);
  if (!access.length || !egress.length) return null;
  arr[0] = new Float64Array(n).fill(INF); parent[0] = new Array(n);
  let marked = new Set();
  for (const [s, w] of access) { if (dep + w < arr[0][s]) { arr[0][s] = best[s] = dep + w; parent[0][s] = { walkFrom: from, secs: w }; marked.add(s); } }
  const relaxFoot = (k) => {
    for (const s of [...marked]) {
      const fa = T.footAt[s];
      for (let j = 0; j < fa.length; j += 2) {
        const t = arr[k][s] + fa[j + 1], q = fa[j];
        if (t < arr[k][q] && t < best[q]) { arr[k][q] = best[q] = t; parent[k][q] = { foot: s, secs: fa[j + 1] }; marked.add(q); }
      }
    }
  };
  relaxFoot(0);
  for (let k = 1; k < K && marked.size; k++) {
    arr[k] = new Float64Array(arr[k - 1]); parent[k] = new Array(n);
    const queue = new Map();
    for (const s of marked) { const a = T.at[s]; for (let j = 0; j < a.length; j += 2) { const pi = a[j], pos = a[j + 1]; if (!queue.has(pi) || queue.get(pi) > pos) queue.set(pi, pos); } }
    marked = new Set();
    for (const [pi, start] of queue) {
      const p = T.patterns[pi];
      let trip = -1, board = -1;
      for (let i = start; i < p.s.length; i++) {
        const s = p.s[i];
        if (trip >= 0) {
          const t = p.t[trip][0] + p.o[i];
          if (t < arr[k][s] && t < best[s]) { arr[k][s] = best[s] = t; parent[k][s] = { pi, trip, board, alight: i }; marked.add(s); }
        }
        // can an earlier trip of this pattern be caught here?
        const ready = arr[k - 1][s] + (k > 1 ? CHANGE : 0);
        if (ready < INF && (trip < 0 || ready <= p.t[trip][0] + p.o[i])) {
          let lo = 0, hi = p.t.length;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (p.t[mid][0] + p.o[i] < ready) lo = mid + 1; else hi = mid; }
          let f = lo; while (f < p.t.length && !(p.t[f][1] & bit)) f++;
          if (f < p.t.length && (trip < 0 || f < trip)) { trip = f; board = i; }
        }
      }
    }
    relaxFoot(k);
  }
  // best arrival at the goal, preferring fewer changes when it costs under three minutes
  let pick = null;
  for (let k = 0; k < arr.length; k++) for (const [s, w] of egress) {
    const t = arr[k][s] + w;
    if (t < INF && (!pick || t < pick.t - 180 || (t < pick.t && k <= pick.k))) pick = { t, k, s, w };
  }
  if (!pick || pick.k === 0) return null;
  // walk the parents back into legs
  const legs = [];
  let k = pick.k, s = pick.s;
  legs.unshift({ walk: true, from: s, to: "goal", t0: arr[k][s], t1: pick.t });
  while (true) {
    const pa = parent[k]?.[s];
    if (!pa) { k--; if (k < 0) break; continue; }
    if (pa.walkFrom) { legs.unshift({ walk: true, from: "start", to: s, t0: dep, t1: arr[0][s] }); break; }
    if (pa.foot !== undefined) { legs.unshift({ walk: true, from: pa.foot, to: s, t0: arr[k][s] - pa.secs, t1: arr[k][s] }); s = pa.foot; continue; }
    const p = T.patterns[pa.pi], t0 = p.t[pa.trip][0];
    legs.unshift({ walk: false, pi: pa.pi, board: pa.board, alight: pa.alight, t0: t0 + p.o[pa.board], t1: t0 + p.o[pa.alight] });
    s = p.s[pa.board]; k--;
  }
  return { arrive: pick.t, changes: legs.filter((l) => !l.walk).length - 1, legs };
}
// legs in the shape the trip panel already draws (the Wiener Linien format)
function ownTrip(T, res, from, to, dep) {
  const name = (s) => (s === "start" ? tr("Start") : s === "goal" ? (waypoint?.name || tr("Ziel")) : T.stops[s][0]);
  const pos = (s) => (s === "start" ? from : s === "goal" ? to : [T.stops[s][1], T.stops[s][2]]);
  const legs = res.legs.filter((l) => !(l.walk && l.from !== "start" && l.to !== "goal" && l.t1 - l.t0 < 45)).map((l) => {
    if (l.walk) return { walk: true, line: "", from: { name: name(l.from), time: hhmm(l.t0), pos: pos(l.from) }, to: { name: name(l.to), time: hhmm(l.t1), pos: pos(l.to) }, path: [pos(l.from), pos(l.to)], pending: true };
    const p = T.patterns[l.pi], r = T.routes[p.r];
    return { walk: false, line: r[0], colour: r[2], towards: T.stops[p.s[p.s.length - 1]][0],
      from: { name: T.stops[p.s[l.board]][0], time: hhmm(l.t0) }, to: { name: T.stops[p.s[l.alight]][0], time: hhmm(l.t1) },
      path: p.g.slice(p.gi[l.board], p.gi[l.alight] + 1) };
  });
  const mins = Math.round((res.arrive - dep) / 60);
  return { duration: `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}`, changes: Math.max(0, res.changes), legs };
}
// the walks: real footpaths from the foot router, filled in after the trip is on screen
async function realWalks(trip, seq) {
  for (const l of trip.legs) {
    if (!l.walk || !l.pending) continue;
    if (dist(l.from.pos[0], l.from.pos[1], l.to.pos[0], l.to.pos[1]) < 40) { l.pending = false; continue; }
    const r = await osrmRoute(l.from.pos, l.to.pos, "foot").catch(() => null);
    if (seq !== transitSeq) return;
    if (r) { l.path = [l.from.pos, ...r.line, l.to.pos]; l.pending = false; drawTrip(trip); }
  }
}

/* ---------- route planner panel: start and goal fields with suggestions, Öffi time and options ---------- */
let pickingStart = false;
const startMarkerEl = document.createElement("div");
startMarkerEl.className = "start-mark";
// the start can be dragged to a new place
const startMarker = new maplibregl.Marker({ element: startMarkerEl, draggable: true, subpixelPositioning: true });
startMarker.on("dragend", () => { const ll = startMarker.getLngLat(); setStart([ll.lng, ll.lat], "Punkt auf der Karte"); });
function setStartField(text) { $("startInput").value = text; }
function setGoalField(text) { if (document.activeElement !== $("goalInput")) $("goalInput").value = text; }
// a start chosen on the map or by name is in the link like the goal (start=, sn=); your own position never is
function startToLink() {
  linkParam("start", startPick ? `${(+startPick.pos[0]).toFixed(5)},${(+startPick.pos[1]).toFixed(5)}` : null);
  linkParam("sn", startPick?.name || null);
}
function setStart(pos, name) {
  startPick = { pos, name };
  startToLink();
  startMarker.setLngLat(pos).addTo(map);
  setStartField(name);
  $("tripAsk").hidden = true;
  if (waypoint) updateRoute(); else openPlanner("goal");
}
function useMyPosition() {
  startPick = null; startMarker.remove(); startToLink();
  if (player.pos) { setStartField("Mein Standort"); $("tripAsk").hidden = true; if (waypoint) updateRoute(); }
  else { locBtn.noRough = true; locBtn.click(); }
}
function askStart() {
  $("trip").hidden = false;
  $("tripLegs").hidden = true;
  tripBusy(false);
  $("tripAsk").hidden = false;
  $("tripDist").textContent = "";
  setRoute(null);
}
function openPlanner(focus) {
  graphReady().catch(() => {}); // the street graph comes while you type
  $("trip").hidden = false;
  if (!origin()) $("startInput").value = "";
  if (!waypoint) $("tripDist").textContent = "";
  syncOeffiMode();
  syncWhen();
  (focus === "start" ? $("startInput") : $("goalInput")).focus({ preventScroll: true });
}
// the same button closes the planner again (with its route), as the x and Escape do
$("plan").addEventListener("click", () => { if (!$("trip").hidden) clearWaypoint(); else openPlanner(origin() ? "goal" : "start"); });
$("startHere").addEventListener("click", useMyPosition);
$("askHere").addEventListener("click", useMyPosition);
$("askMap").addEventListener("click", () => { pickingStart = true; map.getCanvas().style.cursor = "crosshair"; flash(tr("Tipp auf die Karte, wo du losgehst.")); });

/* ---------- saved places: home, work and the favourites (the hearts), kept only in this browser (localStorage
   "tv-saved"), never sent. One list for the whole map: Austria, every city, the world and the capitals share one
   address (the world's former own address handed its list over, site/move.js). A link carries it to another device
   (see the end of this part); nothing leaves the device unless the person shares that link. A favourite is kind "star" (it was "Merken" before the heart), so lists saved earlier load as
   they are ---------- */
const SAVE_KINDS = { home: "Zuhause", work: "Arbeit", star: "Favorit" };
const SAVE_MAX = 200;
function savedList() {
  try {
    const l = JSON.parse(localStorage.getItem("tv-saved") || "[]");
    return Array.isArray(l) ? l.filter((x) => x && Object.hasOwn(SAVE_KINDS, x.kind) && Array.isArray(x.pos) && x.pos.length === 2 && x.pos.every(Number.isFinite))
      .map((x) => ({ kind: x.kind, name: typeof x.name === "string" ? x.name.slice(0, 120) : "", pos: x.pos, ...(typeof x.k === "string" ? { k: x.k } : {}) })).slice(0, SAVE_MAX) : [];
  } catch { return []; }
}
function savedWrite(l) {
  try { localStorage.setItem("tv-saved", JSON.stringify(l)); } catch {}
  // the browser is asked once to keep this site's storage for good: without it a browser may clear it when the disk
  // runs full, and Safari clears it after seven days without a visit (not in the app on the home screen)
  if (l.length && !savedWrite.asked) { savedWrite.asked = true; navigator.storage?.persist?.().catch(() => {}); }
  favsChanged();
}
const samePlace = (a, b) => Math.abs(a[0] - b[0]) < 0.00005 && Math.abs(a[1] - b[1]) < 0.00005;
// the pictures, in the blips' own language: the shape with a dark outline, here filled in the pink that means
// "yours" (the player, the route), with a white rim between, so a saved place reads as one you put there yourself
const HEART = "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5z";
const FAV_SHAPE = {
  star: `<path d="${HEART}"/>`,
  home: '<path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  work: '<path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" fill="none"/><rect x="2" y="7" width="20" height="13" rx="2"/>',
};
const FAV_INNER = { star: "", home: '<path d="M10 21v-5.5h4V21" fill="#fff"/>', work: '<path d="M2.5 12.5h19" stroke="#fff" stroke-width="1.6"/>' };
const favSvg = (kind) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><g transform="translate(4 4)" stroke-linecap="round" stroke-linejoin="round">`
  + `<g fill="none" stroke="${C.ink}" stroke-width="6.4">${FAV_SHAPE[kind]}</g><g fill="#FF3F9B" stroke="#fff" stroke-width="2.6">${FAV_SHAPE[kind]}</g>${FAV_INNER[kind]}</g></svg>`;
const savedIcon = (kind) => svgUrl(favSvg(kind));
// as suggestions: home and work first, then the favourites nearest first; typing "zu" or a part of the name finds them
function savedMatches(q) {
  const n = norm(q), ref = player.pos || [map.getCenter().lng, map.getCenter().lat], order = { home: 0, work: 1, star: 2 };
  return savedList()
    .filter((x) => !n || norm(tr(SAVE_KINDS[x.kind])).startsWith(n) || norm(x.name || "").includes(n))
    .map((x) => ({ x, d: dist(ref[0], ref[1], x.pos[0], x.pos[1]) }))
    .sort((a, b) => order[a.x.kind] - order[b.x.kind] || a.d - b.d)
    .map(({ x, d }) => ({ name: x.kind === "star" ? x.name : tr(SAVE_KINDS[x.kind]), sub: [fmtDist(d), x.kind === "star" ? "" : x.name].filter(Boolean).join(", "),
      pos: x.pos, icon: savedIcon(x.kind), real: x.name, saved: x }));
}
// on a place's card: the heart in its head, and below two buttons that make it home or work (once each)
function renderSave() {
  const box = $("cardSave"), fav = $("cardFav");
  if (!cardPlace || $("card").dataset.kind === "fahrzeug" || $("card").dataset.kind === "flugzeug") { box.hidden = true; fav.hidden = true; return; }
  const l = savedList(), has = (kind) => l.some((x) => x.kind === kind && samePlace(x.pos, cardPlace.pos));
  const on = has("star");
  fav.hidden = false;
  fav.setAttribute("aria-pressed", String(on));
  fav.title = tr(on ? "Aus den Favoriten nehmen" : "Als Favorit speichern");
  box.replaceChildren(...["home", "work"].map((kind) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "save-btn";
    b.setAttribute("aria-pressed", String(has(kind)));
    b.append(Object.assign(document.createElement("img"), { src: savedIcon(kind), alt: "" }), document.createTextNode(tr(SAVE_KINDS[kind])));
    b.addEventListener("click", () => toggleSave(kind));
    return b;
  }));
  box.hidden = false;
}
function toggleSave(kind) {
  if (!cardPlace) return;
  let l = savedList();
  const on = l.some((x) => x.kind === kind && samePlace(x.pos, cardPlace.pos));
  if (on) l = l.filter((x) => !(x.kind === kind && samePlace(x.pos, cardPlace.pos)));
  else {
    if (kind !== "star") l = l.filter((x) => x.kind !== kind);
    // (the list has room for 200: one more is refused with a word, never dropped later without one)
    if (l.length >= SAVE_MAX) { flash(tr("Höchstens {n} gespeicherte Orte. Nimm zuerst einen heraus.", { n: fmt(SAVE_MAX) })); return; }
    // the place's kind goes with it, so its card opens as before also where the blip comes from the map tiles (the world)
    const k = $("card").dataset.kind, x = { kind, name: (cardPlace.real || cardPlace.name || "").slice(0, 120), pos: cardPlace.pos.map((v) => +(+v).toFixed(6)) };
    if (CATS.some((c) => c.key === k)) x.k = k;
    l.push(x);
  }
  savedWrite(l);
  flash(tr(on ? "Nicht mehr gespeichert" : "Gespeichert, nur auf diesem Gerät"));
}
$("cardFav").addEventListener("click", () => toggleSave("star"));

/* ---------- the saved places on the map: a heart (home and work their own pictures) at every zoom, over the other
   blips (they take the spot: the place's own blip under it steps aside), with the name from street level on. A setting
   hides them ("tv-favs"). One small source, so 200 of them cost nothing per frame ---------- */
const favsOn = () => localStorage.getItem("tv-favs") !== "off";
// the saved places to the app, for Siri ("Navigiere mit tiny maps nach Hause"): on every change and once at the start
function favsToApp() {
  if (!PHONE_APP) return;
  try { window.__tinymaps?.post({ op: "favs", list: savedList().map((x) => ({ kind: x.kind, name: x.name, pos: x.pos })) }); } catch {}
}
favsToApp();
let FAV_FEATS = [];
function favFeatures() {
  // one picture per spot: home over work over a heart
  const rank = { home: 0, work: 1, star: 2 }, out = [];
  for (const x of savedList().sort((a, b) => rank[a.kind] - rank[b.kind])) {
    if (out.some((f) => samePlace(f.geometry.coordinates, x.pos))) continue;
    const old = FAV_FEATS.find((f) => samePlace(f.geometry.coordinates, x.pos));
    out.push({ type: "Feature", geometry: { type: "Point", coordinates: x.pos.slice() },
      properties: { kind: x.kind, r: rank[x.kind], name: x.kind === "star" ? x.name : tr(SAVE_KINDS[x.kind]), ...(old?.properties.h !== undefined ? { h: old.properties.h } : {}) } });
  }
  return (FAV_FEATS = out);
}
const favData = () => ({ type: "FeatureCollection", features: FAV_FEATS });
function favImages(m) {
  return Promise.all(Object.keys(SAVE_KINDS).map((kind) => new Promise((done) => {
    if (m.hasImage("fav-" + kind)) return done();
    const img = new Image(64, 64);
    img.onload = () => { try { if (!m.hasImage("fav-" + kind)) m.addImage("fav-" + kind, img, { pixelRatio: 2 }); } catch (err) { console.warn(err); } done(); };
    img.onerror = () => done();
    img.src = savedIcon(kind);
  })));
}
// (called once the blips are on the map: see map.on("load"))
async function setupFavs() {
  await favImages(map);
  favFeatures();
  map.addSource("favs", { type: "geojson", data: favData() });
  map.addLayer({ id: "favs", type: "symbol", source: "favs", layout: {
    visibility: favsOn() ? "visible" : "none",
    "icon-image": ["concat", "fav-", ["get", "kind"]],
    // a little larger than a blip, more so far out, where they stand among the many
    "icon-size": ["interpolate", ["linear"], ["zoom"], 5, .5, 10, .74, 13, .84, 16, .94],
    "icon-allow-overlap": true, "symbol-sort-key": ["get", "r"],
    "text-field": ["step", ["zoom"], "", 15, ["get", "name"]], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-max-width": 9,
    "text-offset": [0, 1.35], "text-anchor": "top", "text-optional": true,
    // on its building's roof in 3D, like the blips (see roofBlips)
    "symbol-height-offset": ["coalesce", ["get", "h"], 0] },
    paint: { "text-color": "#FFFFFF", "text-halo-color": C.ink, "text-halo-width": 1.5 } }, map.getLayer("player-shadow") ? "player-shadow" : undefined);
}
// far out the cities are pins over the map (see cmAtData), drawn over a heart in the middle of town: the hearts in
// a city show as a star and a count on its name (drawn into its picture, see cmDraw)
function favCityCounts() {
  if (WORLD) return;
  const l = favsOn() ? savedList() : [], favs = {};
  for (const c of Object.values(CITIES)) {
    const b = c.bounds;
    if (c.mode || !b) continue;
    const n = l.filter((x) => x.pos[0] > b[0][0] && x.pos[0] < b[1][0] && x.pos[1] > b[0][1] && x.pos[1] < b[1][1]).length;
    if (n) favs[c.slug] = n;
  }
  const s = cmS();
  if (JSON.stringify(favs) === JSON.stringify(s.favs)) return;
  s.favs = favs;
  if (map.getSource("cm-at")) cmAtData();
}
favCityCounts();
function favsChanged() {
  favsToApp();
  favCityCounts();
  favFeatures();
  map.getSource("favs")?.setData(favData());
  radar?.getSource("favs")?.setData(favData());
  if (cardPlace && !$("card").hidden) renderSave();
  renderFavList();
}
function favAt(point) {
  if (!map.getLayer("favs") || !favsOn()) return null;
  return map.queryRenderedFeatures(point, { layers: ["favs"] })[0] || null;
}
// a tap on one: the place's card as for any blip. The place's own blip when this part of the map has it (with its
// hours and departures), else a card from what was saved; when its blip comes in later (the flight from the list), the
// card fills in
let favOpening = null;
function openFav(x) {
  const tok = favOpening = {};
  const find = () => {
    let best = null, bd = 40;
    for (const f of FEATS) {
      const [fx, fy] = f.geometry.coordinates, d = dist(fx, fy, x.pos[0], x.pos[1]);
      if (d >= bd) continue;
      if (d < 5 || (f.properties.name || CATS[f.properties.c]?.label) === x.name) { best = f; bd = d; }
    }
    return best;
  };
  const hit = find();
  if (hit) { openCard(hit); return; }
  const c = x.k ? CATS.findIndex((k) => k.key === x.k) : -1;
  if (c >= 0) openCard({ geometry: { type: "Point", coordinates: x.pos.slice() }, properties: { c, k: x.k, d: -1, i: -1, name: x.name } });
  else showAddress({ pos: x.pos.slice(), name: x.name || tr(SAVE_KINDS[x.kind]), real: x.name });
  const t0 = Date.now();
  const again = () => {
    if (favOpening !== tok || $("card").hidden || !cardPlace || !samePlace(cardPlace.pos, x.pos)) return;
    const f = find();
    if (f) { openCard(f); return; }
    if (Date.now() - t0 < 10000) setTimeout(again, 500);
  };
  setTimeout(again, 500);
}
{
  const set = $("setFavs");
  set.checked = favsOn();
  set.addEventListener("change", (e) => {
    localStorage.setItem("tv-favs", e.target.checked ? "on" : "off");
    favCityCounts();
    for (const m of [map, radar]) if (m?.getLayer("favs")) m.setLayoutProperty("favs", "visibility", e.target.checked ? "visible" : "none");
  });
}
// the events' switch, the same as their row in the legend (see "events")
{
  const set = $("setEvents");
  set.checked = eventsOn();
  set.addEventListener("change", (e) => setEvents(e.target.checked));
}

// the Gemeindebauten's switch, the same as their row in the legend (see "gemeindebauten")
{
  const set = $("setGembauten");
  set.checked = gemeindebautenOn();
  set.addEventListener("change", (e) => setGemeindebauten(e.target.checked));
}

/* ---------- street names, a setting ("tv-names", off: the map stays as clean as it was). From the map tiles: the
   streets and squares along their line (the big roads from 13.5, the rest from street level), the parks in their
   middle, rivers, canals and the big lakes along the water. The map's own type (Noto Sans Bold, light with a dark rim, the names'
   spacing), in upper and lower case like the place names; capitals stay the tags'. They lie under the blips, the
   saved places and the vehicles, which win every spot: a name that does not fit is left out. Turning with the street
   and standing up to the eye, so they still read in the driver view. Not on the radar (no glyphs there) */
const namesOn = () => localStorage.getItem("tv-names") === "on";
const NAME_LAYERS = ["sn-fluss", "sn-see", "sn-park", "sn-strasse"];
function setupStreetNames() {
  if (map.getLayer("sn-strasse")) return;
  // the name as the place names have it: in the page's language where the tiles have it, else the local name in
  // Latin letters (scripts MapLibre cannot join read Latin), else as it is
  const shaped = !["ar", "fa", "ur", "he", "hi", "bn", "si", "ta", "th"].includes(LANG);
  const nm = ["coalesce", ...(shaped ? NAME_KEYS.map((k) => ["get", k]) : []), ["get", "name:latin"], ["get", "name"]];
  const cls = ["get", "class"], major = ["motorway", "trunk", "primary", "secondary"];
  const vis = namesOn() ? "visible" : "none";
  const rim = (fill, halo) => ({ "text-color": fill, "text-halo-color": halo, "text-halo-width": 1.6, "text-halo-blur": 0.4 });
  // (no padding, a bend of up to 45 degrees and an anchor every 160 px at first: among the blips of a busy centre a
  // name needs every chance at a free stretch of street)
  const along = { "symbol-placement": "line", "text-letter-spacing": 0.08, "text-max-angle": 45, "text-padding": 0,
    // turning with the street but standing up to the eye: lying flat, a name smears into a grey band at the driver
    // view's grazing angle; this way it reads like a street sign along the road
    "text-pitch-alignment": "viewport", "text-rotation-alignment": "map" };
  // under the hit layer for the readout, so above the route and (in Miniatur) above its painted passes, which sit
  // right under the route; blips, saved places and vehicles come later and stay on top
  const before = map.getLayer("names") ? "names" : undefined;
  map.addLayer({ id: "sn-fluss", type: "symbol", source: "omt", "source-layer": "waterway", minzoom: 12,
    filter: ["all", ["match", cls, ["river", "canal"], true, false], ["has", "name"], ["!=", ["get", "brunnel"], "tunnel"]],
    layout: { ...along, visibility: vis, "text-field": nm, "text-font": ["Noto Sans Italic"], "symbol-spacing": 300, "text-max-angle": 30,
              "text-size": ["interpolate", ["linear"], ["zoom"], 12, 11.5, 15, 12.5, 17, 14, 19, 15] },
    paint: rim("#CDEFFA", "#06283A") }, before);
  // the big lakes along their middle line (Wörthersee, Neusiedler See); the tiles' other water names are mostly
  // fountains and the river's own banks, so those are left out
  map.addLayer({ id: "sn-see", type: "symbol", source: "omt", "source-layer": "water_name", minzoom: 11,
    filter: ["all", ["==", ["geometry-type"], "LineString"], ["has", "name"]],
    layout: { ...along, visibility: vis, "text-field": nm, "text-font": ["Noto Sans Italic"], "symbol-spacing": 600,
              "text-size": ["interpolate", ["linear"], ["zoom"], 11, 12, 15, 14] },
    paint: rim("#CDEFFA", "#06283A") }, before);
  // (the tiles' parks are points of interest with a rank: the big, known ones first)
  map.addLayer({ id: "sn-park", type: "symbol", source: "omt", "source-layer": "poi", minzoom: 15,
    filter: ["all", ["==", cls, "park"], ["has", "name"]],
    layout: { visibility: vis, "text-field": nm, "text-font": ["Noto Sans Bold"], "text-letter-spacing": 0.08, "text-max-width": 8,
              "text-size": ["interpolate", ["linear"], ["zoom"], 15, 11, 17, 12, 19, 13], "text-padding": 6,
              // (beside a park's own blip rather than gone)
              "text-variable-anchor": ["center", "top", "bottom"], "text-radial-offset": 1.3, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] },
    paint: rim("#DCF2D6", "#10261A") }, before);
  // streets, and the squares and pedestrian zones (Stephansplatz, Graben), which come as lines too; not the footways,
  // steps and passages
  map.addLayer({ id: "sn-strasse", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 13.5,
    filter: ["all", ["has", "name"], ["any",
      ["match", cls, major, true, false],
      ["all", [">=", ["zoom"], 15], ["any", ["match", cls, ["tertiary", "minor"], true, false],
        ["all", ["==", cls, "path"], ["==", ["get", "subclass"], "pedestrian"]]]]]],
    layout: { ...along, visibility: vis, "text-field": nm, "text-font": ["Noto Sans Bold"],
              // (past 17 a street is long enough that one name per 400 px will do: steeply tilted it repeats less)
              "symbol-spacing": ["interpolate", ["linear"], ["zoom"], 17, 160, 18.5, 400],
              "text-size": ["interpolate", ["linear"], ["zoom"], 13.5, 10.5, 15, ["match", cls, major, 12, 11], 17, ["match", cls, major, 14, 13], 19, ["match", cls, major, 16, 15]],
              "symbol-sort-key": ["match", cls, ["motorway", "trunk"], 0, "primary", 1, "secondary", 2, "tertiary", 3, 4] },
    paint: rim("#F5F8FC", C.ink) }, before);
}
{
  const set = $("setNames");
  set.checked = namesOn();
  set.addEventListener("change", (e) => {
    localStorage.setItem("tv-names", e.target.checked ? "on" : "off");
    for (const id of NAME_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", e.target.checked ? "visible" : "none");
  });
}

/* ---------- the saved places in the legend: "Favoriten" under "Alle", with their number; open, it lists them (home
   and work first, then the nearest), a tap flies there and opens the card. Under the list one button to take them
   along or keep them safe (the sheet after this part) ---------- */
let favListOpen = false;
function favLegend() {
  const li = document.createElement("li"); li.className = "fav-group";
  const b = document.createElement("button");
  b.type = "button"; b.className = "kind fav-head"; b.id = "favHead";
  b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-controls", "favList");
  b.append(Object.assign(document.createElement("img"), { src: savedIcon("star"), alt: "" }),
    Object.assign(document.createElement("span"), { className: "label", textContent: tr("Favoriten") }),
    Object.assign(document.createElement("span"), { className: "n", id: "favCount" }));
  b.insertAdjacentHTML("beforeend", '<svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 3.5 6 8.5l4.5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>');
  b.addEventListener("click", () => { favListOpen = !favListOpen; renderFavList(); });
  const ul = Object.assign(document.createElement("ul"), { className: "fav-list", id: "favList", hidden: true });
  li.append(b, ul);
  return li;
}
function renderFavList() {
  const head = $("favHead"), ul = $("favList");
  if (!head || !ul) return;
  const l = savedList();
  $("favCount").textContent = fmt(l.length);
  head.setAttribute("aria-expanded", String(favListOpen));
  ul.hidden = !favListOpen;
  if (!favListOpen) return;
  const c = map.getCenter(), order = { home: 0, work: 1, star: 2 };
  const rows = l.map((x) => ({ x, d: dist(c.lng, c.lat, x.pos[0], x.pos[1]) })).sort((a, b) => order[a.x.kind] - order[b.x.kind] || a.d - b.d).map(({ x, d }) => {
    const li = document.createElement("li"), b = document.createElement("button");
    const name = x.kind === "star" ? x.name || tr("Favorit") : tr(SAVE_KINDS[x.kind]);
    b.type = "button"; b.className = "fav-item"; b.title = x.kind === "star" ? name : `${name}: ${x.name}`;
    b.append(Object.assign(document.createElement("img"), { src: savedIcon(x.kind), alt: "" }),
      Object.assign(document.createElement("span"), { className: "label", textContent: name, dir: "auto" }),
      Object.assign(document.createElement("span"), { className: "n", textContent: fmtDist(d) }));
    b.addEventListener("click", () => {
      map.flyTo({ center: x.pos, zoom: Math.max(map.getZoom(), 16.5), duration: reduceMotion ? 0 : 1400, essential: true });
      // a phone has no room for the legend and the card at once
      if (innerWidth < 900 && legend.dataset.open === "true") $("legendToggle").click();
      openFav(x);
    });
    li.append(b); return li;
  });
  const note = (t) => Object.assign(document.createElement("li"), { className: "fav-note", textContent: t });
  // under the list one way out: the sheet with the QR code, the file and the link (also with none yet: a saved file
  // comes back from there)
  const acts = document.createElement("li"); acts.className = "fav-acts";
  const take = el("button", "fav-take-btn"); take.type = "button"; take.id = "favTakeBtn";
  take.setAttribute("aria-haspopup", "dialog"); take.setAttribute("aria-controls", "favTake"); take.setAttribute("aria-expanded", String(!$("favTake").hidden));
  take.append(svgIcon("qr"), el("span", "", tr("Mitnehmen und sichern")));
  take.addEventListener("click", () => { if (!$("favTake").hidden) closeFavTake(); else openFavTake(take); });
  acts.append(take, el("span", "fav-take-hint", tr("QR-Code, Datei oder Link")));
  if (ftk.btn && !$("favTake").hidden) ftk.btn = take;
  if (!l.length) { ul.replaceChildren(note(tr("Noch keine Favoriten. Tippe im Kärtchen eines Ortes auf das Herz.")), acts); return; }
  ul.replaceChildren(...rows, note(tr("Gespeichert, nur auf diesem Gerät")), acts);
}
map.on("moveend", () => { if (favListOpen) renderFavList(); });

/* ---------- taking them along and keeping them safe: one sheet, "Mitnehmen und sichern", from the list in the legend.
   A QR code for another phone, a file to keep (and to load back here or anywhere), the link, the other address. The
   list is packed on this device (favpack.mjs) and goes nowhere unless the person sends it: a QR code or a link carries
   it in the part after #, which a browser keeps to itself. Home and work go along only when the switch says so (off
   each time the sheet opens); to this person's own other address they always do ---------- */
// The largest QR code a phone reads reliably off another screen: version 20 (97 modules). Measured on screenshots of
// this sheet (phone and computer), then as a camera sees them (turned 2 to 7 degrees, 340 to 520 px across, blurred,
// with noise, as a JPEG; ten tries each) and read back with zbar: version 20 was read in 58 of 60 tries, 21 in 53,
// with the misses in the far view. That is about 40 to 45 favourites with names of usual length
const QR_MAX = 20;
const favMods = () => Promise.all([import(`./favpack.mjs?v=${V}`), import(`./qr.mjs?v=${V}`)]).then(([p, q]) => ({ ...p, ...q }));
const ftk = { mods: null, roles: false, view: "main", btn: null, link: null, gen: 0 };
const takeList = () => savedList().filter((x) => ftk.roles || x.kind === "star");
// this map's own address (with its city), the base of a link or a QR code
function favBase() {
  const u = new URL(sheets.mapPath().replace(/\/index\.html$/, "/"), location.origin), q = new URLSearchParams(location.search);
  if (q.has("city")) u.searchParams.set("city", q.get("city"));
  return u.href;
}
async function openFavTake(btn) {
  if (!ftk.mods) { try { ftk.mods = await favMods(); } catch { flash(tr("Gerade nicht verfügbar. Lade die Seite neu.")); return; } }
  closeShare();
  Object.assign(ftk, { btn, view: "main", roles: false });
  $("favTake").hidden = false;
  btn?.setAttribute("aria-expanded", "true");
  renderFavTake();
}
function closeFavTake() {
  if ($("favTake").hidden) return;
  giStop();
  $("favTake").hidden = true; ftk.gen++;
  ftk.btn?.setAttribute("aria-expanded", "false");
}
// next to the legend on a computer, a sheet from below on a phone (app.css)
function placeFavTake() {
  const s = $("favTake");
  s.style.left = s.style.top = s.style.maxHeight = "";
  if (s.hidden || innerWidth <= 640) return;
  const r = legend.getBoundingClientRect(), w = s.offsetWidth, left = r.right + 10 + w <= innerWidth - 12 ? r.right + 10 : Math.max(12, innerWidth - 12 - w);
  const top = Math.max(12, Math.min(r.top, innerHeight - 12 - Math.min(s.offsetHeight, innerHeight - 24)));
  s.style.left = Math.round(left) + "px"; s.style.top = Math.round(top) + "px"; s.style.maxHeight = Math.round(innerHeight - 12 - top) + "px";
}
addEventListener("resize", placeFavTake);
const TAKE_ICON = {
  qr: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></g><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 19h2M19 14h2" fill="none" stroke="currentColor" stroke-width="2"/>',
  save: '<path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  load: '<path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  link: '<path d="M10.2 13.8a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1.2 1.2M13.8 10.2a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1.2-1.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  google: '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 7v6m0 0-2.5-2.5M12 13l2.5-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" fill="none"/>',
};
const svgIcon = (k) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = TAKE_ICON[k]; return s; };
// one way to take them along: an icon, what it does, and in a line when to use it
function takeWay(icon, title, hint, fn, primary) {
  const b = el("button", "take-way" + (primary ? " is-main" : ""));
  b.type = "button";
  const text = el("span", "take-text");
  text.append(el("span", "take-title", title), el("span", "take-hint", hint));
  b.append(svgIcon(icon), text);
  b.addEventListener("click", () => fn(b));
  return b;
}
function takeHead(title, back) {
  const head = el("header", "take-head sheet-head");
  if (back) {
    const b = el("button", "take-icon-btn"); b.type = "button"; b.setAttribute("aria-label", tr("Zurück")); b.title = tr("Zurück");
    // (back to the main view, or to the one named: from the Google list back to how to get the files)
    b.append(svgIcon("back")); b.addEventListener("click", () => { giStop(); ftk.view = typeof back === "string" ? back : "main"; renderFavTake(); });
    head.append(b);
  }
  const h = el("h2", "", title); h.id = "favTakeTitle"; h.dir = "auto";
  const x = el("button", "take-icon-btn take-close"); x.type = "button"; x.setAttribute("aria-label", tr("Schließen")); x.title = tr("Schließen");
  x.dataset.sheetX = "";
  x.append(svgIcon("close")); x.addEventListener("click", () => { const btn = ftk.btn; closeFavTake(); btn?.focus(); });
  head.append(h, x);
  return head;
}
// the switch for home and work, shown only where there are some
function takeRoles() {
  if (!savedList().some((x) => x.kind !== "star")) return null;
  const row = el("label", "take-roles"), text = el("span", "take-text"), sw = el("input", "switch");
  sw.type = "checkbox"; sw.checked = ftk.roles;
  text.append(el("span", "take-title", tr("Zuhause und Arbeit mitnehmen")), el("span", "take-hint", tr(ftk.roles ? "An: Zuhause und Arbeit gehen mit." : "Aus: nur die Herzen gehen mit.")));
  sw.addEventListener("change", () => { ftk.roles = sw.checked; renderFavTake(); $("favTake").querySelector(".take-roles .switch")?.focus(); });
  row.append(text, sw);
  return row;
}
function renderFavTake() {
  const s = $("favTake");
  if (s.hidden) return;
  const gen = ++ftk.gen, all = savedList(), l = takeList(), empty = !l.length;
  ftk.link = null;
  s.classList.toggle("is-qr", ftk.view === "qr" && !empty);
  s.classList.toggle("is-google", ftk.view === "google-list");
  if (ftk.view === "qr" && !empty) { renderFavTakeQr(gen, l); return; }
  if (ftk.view === "google") { renderGoogle(); return; }
  if (ftk.view === "google-list" && gi.items) { renderGoogleList(); return; }
  const lead = el("p", "take-lead", all.length ? tr("Favoriten: {n}. Sie sind nur auf diesem Gerät gespeichert. So kommen sie auf ein anderes Handy oder in eine Datei.", { n: fmt(all.length) })
    : tr("Noch keine Favoriten auf diesem Gerät. Eine gesicherte Liste kannst du hier laden."));
  const ways = el("div", "take-ways");
  const qrWay = takeWay("qr", tr("QR-Code zeigen"), tr("Das andere Handy scannt ihn mit der Kamera."), () => { ftk.view = "qr"; renderFavTake(); }, true);
  const saveWay = takeWay("save", tr("Als Datei sichern"), tr("Zum Aufheben, auch für einen Computer."), saveFavFile);
  const loadWay = takeWay("load", tr("Datei laden"), tr("Eine gesicherte Liste hier dazunehmen."), () => $("favFile").click(), empty);
  const linkWay = takeWay("link", tr("Link senden"), tr("Per Nachricht, an dich oder an andere."), shareFavs);
  const googleWay = takeWay("google", tr("Aus Google Maps laden"), tr("Gespeicherte Orte und Listen aus Google Takeout."), () => { ftk.view = gi.items ? "google-list" : "google"; renderFavTake(); });
  qrWay.disabled = saveWay.disabled = empty;
  linkWay.disabled = true;
  ways.append(...(empty ? [loadWay, googleWay, qrWay, saveWay, linkWay] : [qrWay, saveWay, loadWay, googleWay, linkWay]));
  s.replaceChildren(takeHead(tr("Mitnehmen und sichern")), lead, ...[takeRoles()].filter(Boolean), ways);
  placeFavTake();
  // the link is packed now, so the system's share sheet opens in the tap itself (Safari wants that)
  if (!empty) favTakeLink(gen, l).then(() => { if (gen === ftk.gen) linkWay.disabled = false; });
}
async function favTakeLink(gen, l) {
  const { packBytes, toBase64url } = ftk.mods, url = favBase() + "#fav=" + toBase64url(await packBytes(l));
  if (gen === ftk.gen) ftk.link = { url, n: l.length };
}
async function renderFavTakeQr(gen, l) {
  const s = $("favTake"), { packBytes, toDigits, qr, qrArt, qrVersion } = ftk.mods, prefix = favBase() + "#favq=";
  const m = qr(prefix, { digits: toDigits(await packBytes(l)), ecc: "L", max: QR_MAX });
  if (gen !== ftk.gen) return;
  if (m) {
    const fig = el("figure", "take-code"), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `-2 -2 ${m.length + 4} ${m.length + 4}`); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", tr("QR-Code mit deinen Favoriten")); svg.setAttribute("shape-rendering", "crispEdges");
    // (built from the encoder's own modules: no text from the list goes into the markup. Square modules: a dense
    // code reads better with them, see qrArt)
    svg.innerHTML = qrArt(m, { round: false });
    fig.append(svg);
    s.replaceChildren(takeHead(tr("QR-Code für deine Favoriten"), true), fig,
      el("p", "take-lead take-how", tr("Am anderen Handy die Kamera öffnen und auf den Code halten. Dort wird zuerst gefragt; was schon da ist, bleibt.")), ...[takeRoles()].filter(Boolean));
    placeFavTake();
    return;
  }
  // too many for one code: how many would fit (the first ones of the list), and the two ways that carry all of them
  let lo = 0, hi = l.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (qrVersion(prefix, { digits: toDigits(await packBytes(l.slice(0, mid))), ecc: "L", max: QR_MAX })) lo = mid; else hi = mid - 1;
  }
  if (gen !== ftk.gen) return;
  const gauge = el("div", "take-gauge"), top = el("div", "take-gauge-top"), bar = el("div", "take-bar"), fill = el("span");
  fill.style.width = Math.round(100 * lo / l.length) + "%"; bar.append(fill);
  top.append(el("b", "", fmt(l.length)), el("span", "", tr("Favoriten in deiner Liste")));
  gauge.append(top, bar, el("span", "take-fit", tr("Ein Code, den ein Handy sicher liest, fasst hier etwa {n}.", { n: fmt(lo) })));
  const ways = el("div", "take-ways"), linkWay = takeWay("link", tr("Link senden"), tr("Per Nachricht, an dich oder an andere."), shareFavs);
  linkWay.disabled = true;
  ways.append(takeWay("save", tr("Als Datei sichern"), tr("Zum Aufheben, auch für einen Computer."), saveFavFile, true), linkWay);
  s.replaceChildren(takeHead(tr("Zu viele für einen QR-Code"), true), gauge,
    el("p", "take-lead take-how", tr("Die Datei und der Link tragen die ganze Liste. Auf dem anderen Gerät öffnen, dort wird zuerst gefragt.")), ...[takeRoles()].filter(Boolean), ways);
  placeFavTake();
  favTakeLink(gen, l).then(() => { if (gen === ftk.gen) linkWay.disabled = false; });
}
// the link: the system's share sheet on a phone, else the share menu (with its QR code on a computer)
function shareFavs() {
  if (!ftk.link) return;
  const s = { url: ftk.link.url, title: tr("Meine Favoriten"), text: tr("Favoriten zum Übernehmen: {n}", { n: fmt(ftk.link.n) }), noQr: true }, btn = ftk.btn;
  closeFavTake();
  if (navigator.share && coarsePointer.matches) {
    navigator.share({ url: s.url, title: s.title, text: s.text }).catch((e) => { if (e?.name !== "AbortError") openShare(s, btn); });
    return;
  }
  openShare(s, btn);
}
// the file: on a phone through the share sheet (Save to Files, AirDrop, a message), else as a download
function saveFavFile() {
  const l = takeList();
  if (!l.length) return;
  const d = new Date(nowMs()), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const name = `tiny-maps-favoriten-${day}.json`, file = new File([ftk.mods.toFile(l, location.origin)], name, { type: "application/json" });
  const done = () => flash(tr("Gesichert als {name}. Mit „Datei laden“ kommt die Liste zurück, auch auf einem anderen Gerät.", { name }));
  const download = () => {
    const a = el("a"); a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    done();
  };
  closeFavTake();
  if (navigator.share && coarsePointer.matches && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: tr("Meine Favoriten") }).then(done, (e) => { if (e?.name !== "AbortError") download(); });
    return;
  }
  download();
}
$("favFile").addEventListener("change", async (e) => {
  const f = e.target.files?.[0];
  e.target.value = "";
  if (!f) return;
  const { fromFile } = ftk.mods || (ftk.mods = await favMods());
  const l = f.size < 2e6 ? fromFile(await f.text().catch(() => "")) : null;
  closeFavTake();
  if (!l) { flash(tr("Diese Datei ist keine Favoriten-Liste von tiny maps.")); return; }
  if (!l.length) { flash(tr("In dieser Datei sind keine Favoriten.")); return; }
  askImport(l, "file");
});
/* ---------- from Google Maps: the saved places of a Google Takeout export ("Saved Places.json" and the lists' CSV
   files), read on this device by site/gimport.mjs; nothing is uploaded. First a list to tick, then saved as
   favourites (hearts), up to SAVE_MAX. Places without a position in the file (most list rows: their link names the
   place by Google's id only) can be looked up by the map's own address search (/api/geocode with bulk=1: Photon only,
   never Nominatim, over the whole world; in the apps through api.nenaj.at only, see apiFetch and worker.js geocode),
   only when the person asks: one at a time, two seconds apart, so a long list
   stays well under the search's limit (40 a minute for one address, shared with typing in the search field) and
   fair to the open services. Only the place's address, or its name where the file has no address, goes there. A
   busy answer waits and tries again; a place is "not found" only when the search answered with nothing. The Bogen
   page "Google-Import" of the file tiny vienna shows the views. ---------- */
const gi = { items: null, run: null };
const GI_GAP = 2000;
function giStop() { if (gi.run) gi.run.stop = true; }
const giSaved = (x) => savedList().some((y) => y.kind === "star" && samePlace(y.pos, x.pos));
// how to get the files, and the button that picks them
function renderGoogle() {
  const s = $("favTake"), steps = el("ol", "gi-steps");
  const texts = [tr("Bei takeout.google.com nur „Gespeichert“ und „Maps (meine Orte)“ auswählen und exportieren."),
    tr("Die ZIP-Datei öffnen: deine Listen liegen dort als .csv, die gespeicherten Orte als .json."),
    tr("Die Dateien hier wählen. Du siehst zuerst alle Orte und hakst ab, was mitkommt.")];
  texts.forEach((t, i) => {
    const li = el("li", "gi-step"), p = el("span", "gi-step-t");
    p.dir = "auto";
    // (the address stays as it is in every language: it becomes the link)
    const at = t.indexOf("takeout.google.com");
    if (at >= 0) {
      const a = el("a", "", "takeout.google.com"); a.href = "https://takeout.google.com/"; a.target = "_blank"; a.rel = "noopener";
      p.append(t.slice(0, at), a, t.slice(at + 18));
    } else p.textContent = t;
    li.append(el("span", "gi-step-n", tr("Schritt {n}", { n: fmt(i + 1) })), p);
    steps.append(li);
  });
  const pick = el("button", "take-way is-main gi-pick"); pick.type = "button";
  pick.append(svgIcon("load"), el("span", "take-title", tr("Dateien wählen")));
  pick.addEventListener("click", () => $("gFile").click());
  s.replaceChildren(takeHead(tr("Aus Google Maps"), true), steps, pick,
    el("p", "take-lead gi-note", tr("Die Dateien werden nur auf diesem Gerät gelesen. Nichts davon wird hochgeladen.")));
  placeFavTake();
}
// the places to tick, the lookup for those without a position, and saving
function renderGoogleList() {
  const s = $("favTake");
  if (s.hidden || ftk.view !== "google-list" || !gi.items) return;
  const items = gi.items, run = gi.run, keep = s.querySelector(".gi-list")?.scrollTop || 0;
  const withPos = items.filter((x) => x.pos).length, open = items.filter((x) => !x.pos && x.state !== "miss").length;
  const count = el("div", "gi-count"), ct = el("span", "gi-count-t");
  ct.append(el("span", "", tr("Orte von Google Maps")), el("span", "", [tr("Mit Position: {n}", { n: fmt(withPos) }), tr("Ohne Position: {n}", { n: fmt(items.length - withPos) })].join(" · ")));
  count.append(el("b", "", fmt(items.length)), ct);
  const parts = [takeHead(tr("Aus Google Maps"), "google"), count];
  if (run) {
    const box = el("div", "gi-run"); box.setAttribute("role", "status");
    const now = el("span", "gi-run-now", tr("Suche {i} von {n}: {name}", { i: fmt(run.i), n: fmt(run.n), name: run.cur?.name || "" })); now.dir = "auto";
    const bar = el("div", "take-bar"), fill = el("span"); fill.style.width = Math.round(100 * Math.max(0, run.i - 1) / Math.max(1, run.n)) + "%"; bar.append(fill);
    const detail = el("span", "gi-run-detail", run.wait ? tr("Die Adresssuche ist gerade ausgelastet. Es geht gleich weiter.")
      : [tr("Gefunden: {n}", { n: fmt(run.found) }), tr("Nicht gefunden: {n}", { n: fmt(run.miss) })].join(" · "));
    const acts = el("div", "gi-run-acts"), skip = el("button", "gi-skip", tr("Überspringen")), stop = el("button", "gi-stop", tr("Anhalten"));
    skip.type = stop.type = "button";
    skip.addEventListener("click", () => { run.skip = true; });
    stop.addEventListener("click", () => { run.stop = true; });
    acts.append(skip, stop);
    box.append(now, bar, detail, acts);
    parts.push(box);
  } else if (open) {
    const b = takeWay("search", tr("Ohne Position suchen: {n}", { n: fmt(open) }), tr("Fragt die Adresssuche der Karte, einen Ort nach dem anderen. Nur Name und Adresse gehen dorthin."), giSearch);
    b.classList.add("gi-search");
    parts.push(b);
  }
  const pickable = items.filter((x) => x.pos && x.state !== "dupe"), sel = pickable.filter((x) => x.on);
  const all = el("label", "gi-all"), allBox = el("input");
  allBox.type = "checkbox"; allBox.checked = !!pickable.length && sel.length === pickable.length; allBox.indeterminate = sel.length > 0 && sel.length < pickable.length;
  allBox.disabled = !pickable.length;
  allBox.addEventListener("change", () => { for (const x of pickable) x.on = allBox.checked; renderGoogleList(); s.querySelector(".gi-all input")?.focus(); });
  all.append(allBox, el("span", "gi-all-t", tr("Alle auswählen")), el("span", "gi-all-n", tr("Ausgewählt: {n}", { n: fmt(sel.length) })));
  const TAG = { dupe: "Schon da", none: "Ohne Position", miss: "Nicht gefunden", busy: "Sucht", wait: "Wartet" };
  const list = el("ul", "gi-list");
  list.replaceChildren(...items.map((x, i) => {
    const li = el("li", "gi-row" + (x.state === "busy" ? " is-now" : "")), box = el("input"), t = el("label", "gi-t");
    box.type = "checkbox"; box.id = "gi" + i; box.checked = !!x.on && !!x.pos; box.disabled = !x.pos || x.state === "dupe";
    box.addEventListener("change", () => { x.on = box.checked; renderGoogleList(); $("gi" + i)?.focus(); });
    t.htmlFor = box.id;
    const n = el("span", "gi-n", x.name), sub = el("span", "gi-s", [x.found || x.sub, x.list].filter(Boolean).join(" · "));
    n.dir = sub.dir = "auto";
    t.append(n, sub);
    li.append(box, t);
    const tag = run && x.state === "none" && run.todo.indexOf(x) >= run.i ? "wait" : x.state;
    if (TAG[tag]) li.append(el("span", "gi-tag" + (tag === "busy" ? " is-now" : ""), tr(TAG[tag])));
    return li;
  }));
  // what fits: SAVE_MAX saved places in all (home and work count too); the last ticked ones are left out
  const room = Math.max(0, SAVE_MAX - savedList().length), fits = Math.min(sel.length, room), over = sel.length - fits;
  const foot = el("div", "gi-foot");
  if (over) foot.append(el("p", "gi-cap", tr("Höchstens {max} gespeicherte Orte: {n} davon passen nicht mehr dazu.", { max: fmt(SAVE_MAX), n: fmt(over) })));
  const save = el("button", "gi-save", tr("{n} übernehmen", { n: fmt(fits) })); save.type = "button"; save.disabled = !fits;
  save.addEventListener("click", () => {
    giStop();
    const add = sel.slice(0, fits).map((x) => ({ kind: "star", name: x.name.slice(0, 120), pos: x.pos.map((v) => +(+v).toFixed(6)) }));
    const plan = favPlan(add);
    savedWrite([...savedList(), ...plan.add]);
    gi.items = null; ftk.view = "main";
    const btn = ftk.btn; closeFavTake(); btn?.focus();
    flash(tr("Favoriten übernommen: {n}. Sie bleiben nur auf diesem Gerät.", { n: fmt(plan.add.length) })
      + (over ? " " + tr("Höchstens {max} gespeicherte Orte: {n} davon passen nicht mehr dazu.", { max: fmt(SAVE_MAX), n: fmt(over) }) : ""));
  });
  foot.append(save, el("p", "gi-small", tr("Alles bleibt nur auf diesem Gerät.")));
  s.replaceChildren(...parts, all, list, foot);
  list.scrollTop = keep;
  placeFavTake();
}
// the files picked: read here, one list of their places
$("gFile").addEventListener("change", async (e) => {
  const files = [...(e.target.files || [])].slice(0, 20);
  e.target.value = "";
  if (!files.length) return;
  const m = await import(`./gimport.mjs?v=${V}`).catch(() => null);
  if (!m) { flash(tr("Gerade nicht verfügbar. Lade die Seite neu.")); return; }
  const lists = [];
  for (const f of files) if (f.size < 20e6) lists.push(m.parseFile(f.name, await f.text().catch(() => "")));
  const items = m.mergePlaces(lists.filter(Boolean));
  if (!items.length) { flash(tr("In diesen Dateien sind keine Orte von Google Maps.")); return; }
  giStop();
  gi.items = items.map((x) => { const dupe = !!x.pos && giSaved(x); return { ...x, state: dupe ? "dupe" : x.pos ? "pos" : "none", on: !!x.pos && !dupe }; });
  if ($("favTake").hidden) await openFavTake(ftk.btn || $("favTakeBtn"));
  ftk.view = "google-list";
  renderFavTake();
});
// the lookup, one place after another (see above); Skip and Stop act at once, also while it waits
const giPause = (ms, run) => new Promise((done) => { const t0 = Date.now(); const tick = () => (run.skip || run.stop || Date.now() - t0 >= ms ? done() : setTimeout(tick, 150)); tick(); });
async function giSearch() {
  if (gi.run || !gi.items) return;
  const todo = gi.items.filter((x) => !x.pos && x.state !== "miss");
  if (!todo.length) return;
  const run = gi.run = { todo, n: todo.length, i: 0, found: 0, miss: 0, skip: false, stop: false, wait: false, cur: null };
  for (const x of todo) {
    if (run.stop) break;
    run.i++; run.cur = x; x.state = "busy";
    renderGoogleList();
    // ranked near the other places of the same Google list (a list "Rom" lies in Rome), else near the view
    const b = map.getBounds(), clamp = (v, m) => Math.max(-m, Math.min(m, v));
    const mates = gi.items.filter((y) => y.pos && y.list === x.list && y.state !== "found"), mid = (i) => mates.map((y) => y.pos[i]).sort((p, q) => p - q)[mates.length >> 1];
    const box = mates.length ? [mid(0) - 0.3, mid(1) - 0.2, mid(0) + 0.3, mid(1) + 0.2] : [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    const vb = box.map((v, i) => clamp(v, i % 2 ? 85 : 180).toFixed(1)).join(",");
    let list = null;
    for (let tries = 0; tries < 4 && !run.stop && !run.skip && !list; tries++) {
      const r = await api(`/api/geocode?q=${encodeURIComponent(x.q.slice(0, 120))}&vb=${vb}&lang=${LANG === "de" ? "de" : "en"}&scope=world&bulk=1`, 3600000, true).catch(() => null);
      if (dayLimited()) { run.stop = true; flash(dayLimitText()); break; }
      if (r?.ok) { list = await r.json().catch(() => []); break; }
      // busy (this address asked too often, or the services behind are slow): wait, then the same place again
      run.wait = true; renderGoogleList();
      await giPause(r?.status === 429 ? 30000 : 8000, run);
      run.wait = false;
    }
    if (run.skip) { run.skip = false; x.state = "none"; }
    else if (list?.length) {
      // (what the search found, said as found: the person sees where it is before it is saved)
      x.pos = list[0].pos; x.found = tr("Gefunden: {n}", { n: [list[0].name, list[0].sub].filter(Boolean).join(", ") });
      const dupe = giSaved(x); x.state = dupe ? "dupe" : "found"; x.on = !dupe; run.found++;
    } else if (list) { x.state = "miss"; run.miss++; }
    else x.state = "none";
    renderGoogleList();
    if (!run.stop) await giPause(GI_GAP, run);
    run.skip = false;
  }
  for (const x of gi.items || []) if (x.state === "busy") x.state = "none";
  gi.run = null;
  renderGoogleList();
}
// (a tap outside, Esc, the back step and a swipe down close it: one of the sheets, on top of the others, site/sheet.mjs)

/* ---------- favourites coming in (a QR code, a link, a file): first a question with what is new, then added.
   Nothing is replaced: a place already saved stays as it is, home and work only where this device has none ---------- */
function favPlan(incoming) {
  const l = savedList(), add = [], plan = { n: incoming.length, dupes: 0, roles: 0, full: 0, add };
  const same = (x) => (y) => y.kind === x.kind && samePlace(y.pos, x.pos);
  for (const x of incoming) {
    if (l.some(same(x)) || add.some(same(x))) plan.dupes++;
    else if (x.kind !== "star" && (l.some((y) => y.kind === x.kind) || add.some((y) => y.kind === x.kind))) plan.roles++;
    else if (l.length + add.length >= SAVE_MAX) plan.full++;
    else add.push(x);
  }
  return plan;
}
function askImport(incoming, from) {
  const plan = favPlan(incoming), n = $("notice");
  clearTimeout(flash.t);
  n.classList.remove("under-sign"); n.style.top = "";
  const line = (t, cls = "notice-line") => el("span", cls, t);
  const names = plan.add.filter((x) => x.name).map((x) => x.kind === "star" ? x.name : tr(SAVE_KINDS[x.kind])), shown = names.slice(0, 3);
  const parts = [...(plan.add.length ? [line(tr("Favoriten übernehmen?"), "notice-title")] : []),
    line(tr({ qr: "Favoriten im QR-Code: {n}", link: "Favoriten im Link: {n}", file: "Favoriten in der Datei: {n}" }[from], { n: fmt(plan.n) }))];
  if (plan.add.length && plan.add.length < plan.n) {
    // (two counts side by side, without punctuation of their own: a full stop is not every language's)
    const pair = line(null, "notice-line notice-pair");
    pair.append(el("span", "", tr("Neu für dieses Gerät: {n}", { n: fmt(plan.add.length) })), el("span", "", tr("Schon da: {n}", { n: fmt(plan.dupes + plan.roles) })));
    parts.push(pair);
  }
  if (shown.length) {
    const t = names.length > shown.length ? tr("{names} und {n} mehr", { names: shown.join(", "), n: fmt(names.length - shown.length) }) : shown.join(", ");
    const nm = line(t, "notice-line notice-dim"); nm.dir = "auto"; parts.push(nm);
  }
  if (plan.roles) parts.push(line(tr("Zuhause und Arbeit bleiben, wie sie sind."), "notice-line notice-dim"));
  if (plan.full) parts.push(line(tr("Höchstens {n} gespeicherte Orte. Nimm zuerst einen heraus.", { n: fmt(SAVE_MAX) }), "notice-line notice-dim"));
  if (!plan.add.length && !plan.full) parts.push(line(tr("Nichts Neues: alle sind schon da."), "notice-line"));
  else if (plan.add.length) parts.push(line(tr("Alles bleibt nur auf diesem Gerät."), "notice-line notice-dim"));
  const acts = el("span", "notice-acts");
  const no = el("button", "notice-no", tr(plan.add.length ? "Abbrechen" : "OK")); no.type = "button";
  no.addEventListener("click", () => { n.hidden = true; n.classList.remove("notice-ask"); });
  if (plan.add.length) {
    const yes = el("button", "notice-yes", tr("{n} übernehmen", { n: fmt(plan.add.length) })); yes.type = "button";
    yes.addEventListener("click", () => {
      // (counted again: the list may have changed meanwhile, in another tab)
      const now = favPlan(incoming);
      n.classList.remove("notice-ask");
      savedWrite([...savedList(), ...now.add]);
      flash(tr("Favoriten übernommen: {n}. Sie bleiben nur auf diesem Gerät.", { n: fmt(now.add.length) }));
    });
    acts.append(yes);
  }
  acts.append(no);
  n.replaceChildren(...parts, acts);
  n.classList.add("notice-ask");
  n.hidden = false;
  acts.firstChild.focus({ preventScroll: true });
}
// the list in a link from before (#favoriten=, JSON in base64)
function favUnpack(t) {
  try {
    const bin = atob(t.replace(/-/g, "+").replace(/_/g, "/")), bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const a = JSON.parse(new TextDecoder().decode(bytes)), KIND = ["home", "work", "star"];
    if (!Array.isArray(a)) return [];
    return a.slice(0, SAVE_MAX).filter((r) => Array.isArray(r) && Number.isInteger(r[0]) && KIND[r[0]] && Number.isFinite(r[1]) && Number.isFinite(r[2]) && Math.abs(r[1]) <= 180 && Math.abs(r[2]) <= 90)
      .map((r) => ({ kind: KIND[r[0]], pos: [+(+r[1]).toFixed(6), +(+r[2]).toFixed(6)], name: typeof r[3] === "string" ? r[3].slice(0, 120) : "", ...(typeof r[4] === "string" && /^[a-z]{1,20}$/.test(r[4]) ? { k: r[4] } : {}) }));
  } catch { return []; }
}
// a link or a scanned QR code opened: #favq= (digits, from a QR code), #fav= (base64url) or #favoriten= (before)
{
  // (the move's own favourites, wfav, are added below without a question; only when the move did not come from the
  // old address are they asked about as a link's are)
  const h = hashParams(), key = ["favq", "fav", "favoriten", ...(MOVED_IN ? [] : ["wfav"])].find((k) => h.has(k));
  if (key) {
    const packed = h.get(key), idle = new Promise((done) => map.once("idle", done));
    h.delete(key); writeHash(h);
    (key === "favoriten" ? Promise.resolve(favUnpack(packed))
      : favMods().then((m) => { ftk.mods = m; return m.unpackBytes(key === "favq" ? m.fromDigits(packed) : m.fromBase64url(packed)); }))
      .catch(() => null)
      .then((l) => idle.then(() => {
        if (l?.length) askImport(l, key === "favq" ? "qr" : "link");
        else if (!l) flash(tr("Die Favoriten in diesem Link lassen sich nicht lesen. Ist er vollständig?"));
      }));
  }
}

// the move from world.nenaj.at (see MOVED_IN at the start): its favourites are this person's own from the old address,
// so they are added without a question, as any list is added here: places already saved stay as they are, home and
// work only where this device has none, up to SAVE_MAX
if (MOVED_IN) {
  // (the list as move.js wrote it: the last "wfav=" of the address as it stands, not the first by its decoded name,
  // which a link could have put in front as "%77fav=" to have its own places added without the question)
  const h = hashParams(), packed = location.hash.slice(1).split("&").filter((x) => x.startsWith("wfav=")).pop()?.slice(5) || null, idle = new Promise((done) => map.once("idle", done));
  h.delete("umzug"); h.delete("wfav"); writeHash(h);
  (packed ? favMods().then((m) => { ftk.mods = m; return m.unpackBytes(m.fromBase64url(packed)); }).catch(() => null) : Promise.resolve([]))
    .then((l) => idle.then(() => {
      const plan = favPlan(l || []);
      if (plan.add.length) savedWrite([...savedList(), ...plan.add]);
      const said = plan.add.length ? tr("Die Weltkarte ist jetzt hier. Favoriten von dort übernommen: {n}", { n: fmt(plan.add.length) })
        : tr("Die Weltkarte ist jetzt hier. Deine Favoriten und Einstellungen sind mitgekommen.");
      flash(plan.full ? `${said} ${tr("Höchstens {n} gespeicherte Orte. Nimm zuerst einen heraus.", { n: fmt(SAVE_MAX) })}` : said);
    }));
}

// suggestions while typing come only from what this page already has: places, stops, cities
const norm = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
let suggestFor = null, suggestItems = [], suggestSel = -1;
// Names match from the start of a word, and also without spaces and apostrophes ("losteria" finds L'Osteria).
// Places with the same name stay apart (every L'Osteria is its own row, one row per place even when it is a restaurant and a pizzeria), nearest first: from you, else from the middle of the map.
// nearest from where you are, when that is on the map you look at; looking at another city, from its middle
function searchRef() {
  const c = map.getCenter();
  return player.pos && map.getBounds().contains(player.pos) ? player.pos : [c.lng, c.lat];
}
function localMatches(q) {
  const n = norm(q);
  if (n.length < 2) return [];
  const nc = n.replace(/ /g, "");
  const ref = searchRef(), out = [], seen = new Set();
  for (const city of Object.values(CITIES)) if (city.mode !== "tiles" && norm(city.name).startsWith(n)) out.push({ name: city.name, sub: "Stadt", pos: city.start, city, score: -1e9 });
  for (const f of FEATS) {
    const nm = f.properties.name;
    if (!nm || DIETS.has(f.properties.k)) continue; // the diet kinds repeat places that have a blip of their own
    const k = f.properties.nn ??= norm(nm), at = k.indexOf(n);
    let pen;
    if (at === 0) pen = 0;
    else if (at > 0 && k[at - 1] === " ") pen = 2000;
    else {
      if (nc.length < 3) continue;
      const kc = k.replace(/ /g, ""), j = kc.indexOf(nc);
      if (j < 0) continue;
      pen = j === 0 ? 0 : 4000;
    }
    const [x, y] = f.geometry.coordinates;
    const key = nm + "|" + Math.round(x * 400) + "|" + Math.round(y * 600);
    if (seen.has(key)) continue;
    seen.add(key);
    const d = dist(ref[0], ref[1], x, y), addr = f.properties.d >= 0 ? DET.get(f.properties.d)?.[1] : "";
    out.push({ name: nm, sub: [fmtDist(d), addr ? addr.split(",")[0] : CATS[f.properties.c].label].join(", "), pos: [x, y], cat: CATS[f.properties.c], f, score: d + pen });
  }
  return out.sort((a, b) => a.score - b.score).slice(0, 8);
}
const listOf = (field) => $(field === "find" ? "findList" : "suggest");
function showSuggest(field, items, note) {
  if (suggestFor && suggestFor !== field) listOf(suggestFor).hidden = true;
  const ul = listOf(field);
  suggestFor = field; suggestItems = items; suggestSel = -1;
  ul.replaceChildren(...items.map((it, i) => {
    const li = document.createElement("li"), b = document.createElement("button");
    // (a listbox owns its options directly: the list item between them is layout only; the id is what the field
    // names as its active row while the arrow keys move through the list)
    li.setAttribute("role", "presentation");
    b.type = "button"; b.setAttribute("role", "option"); b.id = `sug-${field}-${i}`; b.setAttribute("aria-selected", "false");
    if (it.cat || it.icon) { const im = document.createElement("img"); im.src = it.icon || svgUrl(iconSvg(it.cat)); im.alt = ""; b.append(im); } else { const d = document.createElement("span"); d.className = "dot-s"; b.append(d); }
    b.append(Object.assign(document.createElement("span"), { className: "s-name", textContent: it.name }), Object.assign(document.createElement("span"), { className: "s-sub", textContent: it.sub || "" }));
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => choose(i));
    li.append(b);
    // (an aircraft in the flight search: its day beside it, see showDay)
    if (it.day && it.plane) {
      const d = Object.assign(document.createElement("button"), { type: "button", className: "s-day", textContent: tr("Tagesverlauf") });
      d.addEventListener("mousedown", (e) => e.preventDefault());
      d.addEventListener("click", () => { hideSuggest(); closeFind(); showDay(it.day, { name: it.dayName, pos: it.pos }); });
      li.classList.add("has-day"); li.append(d);
    }
    return li;
  }));
  if (note) { const li = Object.assign(document.createElement("li"), { className: "s-note", textContent: note }); li.setAttribute("role", "option"); li.setAttribute("aria-disabled", "true"); li.setAttribute("aria-selected", "false"); ul.append(li); }
  ul.hidden = !items.length && !note;
  // (named like its field, by the words, not by reference: a reference to a field reads out what is typed in it)
  if (field !== "find") ul.setAttribute("aria-label", $(field === "start" ? "startInput" : "goalInput").getAttribute("aria-label"));
  suggestAria();
  // said to a screen reader once the typing pauses: how many rows there are, or the note alone ("Nichts gefunden.")
  clearTimeout(showSuggest.say);
  showSuggest.say = setTimeout(() => { $(field === "find" ? "findStatus" : "suggestStatus").textContent = ul.hidden ? "" : [items.length ? tr("Treffer: {n}", { n: items.length }) : "", note || ""].filter(Boolean).join(". "); }, 600);
}
function hideSuggest() { $("suggest").hidden = true; $("findList").hidden = true; suggestItems = []; suggestAria(); }
// the three fields tell assistive technology whether their list is open and which row the arrow keys are on
function suggestAria() {
  for (const [id, field] of [["startInput", "start"], ["goalInput", "goal"], ["findInput", "find"]]) {
    const ul = $(field === "find" ? "findList" : "suggest"), open = suggestFor === field && !ul.hidden, on = open && suggestSel >= 0 ? ul.querySelectorAll('button[role="option"]')[suggestSel] : null;
    $(id).setAttribute("aria-expanded", String(open));
    if (on) $(id).setAttribute("aria-activedescendant", on.id); else $(id).removeAttribute("aria-activedescendant");
  }
}
function choose(i) {
  const it = suggestItems[i]; if (!it) return;
  hideSuggest();
  if (suggestFor === "find") { found(it); return; }
  if (suggestFor === "start") { $("startInput").blur(); setStart(it.pos, it.name); }
  else if (appGo) { const how = appGo; appGo = null; $("goalInput").blur(); appTake(it, how); }
  else { $("goalInput").value = it.name; $("goalInput").blur(); setWaypoint(it.pos, it.name); map.flyTo({ center: it.pos, zoom: Math.max(map.getZoom(), 15), duration: reduceMotion ? 0 : 900 }); }
}
// the address search on the server (Photon, Nominatim as reserve); its order is kept, the distance is shown
async function geocodeList(q, typing) {
  // the view you look at steers it (the city you are in comes first, see the Worker), wherever the page started
  const b = map.getBounds(), vb = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  const r = await api(`/api/geocode?q=${encodeURIComponent(q)}&vb=${vb.map((v) => v.toFixed(1)).join(",")}&lang=${LANG === "de" ? "de" : "en"}${typing ? "&ac=1" : ""}${SCOPE}`, 3600000)
    .catch(() => null);
  const ref = searchRef();
  // without the server (no network, the day's limit): the places of the downloaded offline maps, if there are any
  if (!r?.ok) { const own = await offlineFind(q, ref); if (own) return own; }
  // (no answer from the service is not the same as nothing found: the caller says which)
  if (!r) throw new Error("offline");
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).map((x) => ({ name: x.name, sub: [fmtDist(dist(ref[0], ref[1], x.pos[0], x.pos[1])), x.sub].filter(Boolean).join(", "), pos: x.pos }));
}
// the downloaded places (site/offline.mjs searchPlaces), as suggestions: null when no offline map is on the device
async function offlineFind(q, ref) {
  if (!("caches" in self) || !(await caches.keys().catch(() => [])).some((k) => k.startsWith("pack-"))) return null;
  const m = await import(new URL("./offline.mjs" + new URL(import.meta.url).search, import.meta.url).href).catch(() => null);
  const hits = m ? await m.searchPlaces(norm(q), norm, ref).catch(() => []) : [];
  return hits.map(([name, lon, lat, c]) => ({ name, sub: [fmtDist(dist(ref[0], ref[1], lon, lat)), CATS?.[c]?.label].filter(Boolean).join(", "), pos: [lon, lat], cat: CATS?.[c] }));
}
async function remoteSearch(field, q) {
  showSuggest(field, [], tr("Suche Adresse..."));
  try {
    const list = await geocodeList(q, false);
    showSuggest(field, list, list.length ? "" : tr("Nichts gefunden."));
  } catch { showSuggest(field, [], dayLimited() ? dayLimitText() : tr("Suche gerade nicht erreichbar.")); }
}
// the aircraft the relay holds now (by flight number, callsign, registration, transponder address or airport): in the
// search field above the places, a tap flies there and opens its card. Only what the relay already has: a search
// asks no aircraft source (relay/air.mjs, find)
const AIR_ICON = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#F5F8FC" d="M21.5 12c0-.8-.7-1.3-1.5-1.3h-5.2L10 3.5H8l2.4 7.2H5.8L4 8.4H2.5l1.2 3.6-1.2 3.6H4l1.8-2.3h4.6L8 20.5h2l4.8-7.2H20c.8 0 1.5-.5 1.5-1.3z"/></svg>');
async function airFind(q) {
  if (!AIR_BASE || !airOn() || q.length < 3) return { items: [], note: "" };
  const c = map.getCenter(), j = await airJson(`/find?q=${encodeURIComponent(q)}&c=${c.lng.toFixed(2)},${c.lat.toFixed(2)}`);
  if (!j?.ac) return { items: [], note: "" };
  const items = j.ac.slice(0, 6).map((x) => ({ name: [x.flight, x.cs || x.last || x.r || x.hex.toUpperCase()].filter(Boolean).join(" · "),
    sub: [x.t, x.route ? x.route.join("–") : "", x.ground ? tr("Am Boden") : x.alt != null ? fmt(Math.round(x.alt * 0.3048)) + " m" : ""].filter(Boolean).join(" · "),
    pos: [x.lon, x.lat], icon: AIR_ICON, plane: x.hex, day: x.hex, dayName: x.r || x.cs || x.last || "" }));
  // (and those the readings no longer hold: parked with the transponder off or out of every view, where the relay last
  // saw them; a US registration nobody saw by its address. A tap opens their day: showDay)
  for (const x of (j.seen || []).slice(0, Math.max(0, 6 - items.length))) {
    const where = x.ground && x.near ? tr("Parkt in {place}", { place: placeName(x.near.city || x.near.iata) }) : "";
    items.push({ name: [x.r, x.cs].filter(Boolean).join(" · ") || x.hex.toUpperCase(),
      sub: [x.t, where, x.seen ? tr("zuletzt {time}", { time: clockAt(x.seen * 1000) }) : tr("Tagesverlauf")].filter(Boolean).join(" · "),
      pos: Number.isFinite(x.lon) ? [x.lon, x.lat] : null, icon: AIR_ICON, day: x.hex, dayName: x.r || x.cs || "", seen: x });
  }
  // (none found for a flight, callsign, registration or address: not in range; a flight number of an airline whose
  // callsigns are no flight numbers: its aircraft nearest the view, said so)
  const note = j.out && !j.seen?.length ? tr("Nicht in Reichweite: die Karte kennt nur Flugzeuge dort, wo gerade jemand hinsieht.")
    : j.note === "callsigns" ? tr("Bei {airline} sind Rufzeichen keine Flugnummern: hier seine Flugzeuge in der Nähe.", { airline: j.ac[0]?.airline || q.split(" ")[0] }) : "";
  return { items, note };
}
// while typing: the places this page has at once, addresses from the search after a short pause below them
let typeTimer = 0, typeSeq = 0;
/* ---------- the empty search (Bogen "tiny vienna", page "Komfort"): kinds of place as quick choices (the nearest
   five of a kind), the parking spot kept when a drive ended, the saved places and the five places chosen last. The
   last places and the parking spot are kept only in this browser ("tv-recent", "tv-parked") ---------- */
const QUICK = ["tanke", "laden", "supermarkt", "apotheke", "bankomat", "wc"];
function recentList() {
  try { const l = JSON.parse(localStorage.getItem("tv-recent") || "[]"); return Array.isArray(l) ? l.filter((x) => x && typeof x.name === "string" && Array.isArray(x.pos) && x.pos.length === 2 && x.pos.every(Number.isFinite)).slice(0, 5) : []; } catch { return []; }
}
function recentAdd(it) {
  if (!it?.pos || !it.name || it.plane || it.day || it.city || it.saved || it.parked || it.ev) return;
  const x = { name: String(it.real || it.name).slice(0, 120), pos: it.pos.map((v) => +(+v).toFixed(6)) };
  if (it.cat?.key) x.k = it.cat.key;
  try { localStorage.setItem("tv-recent", JSON.stringify([x, ...recentList().filter((q) => !(q.name === x.name && samePlace(q.pos, x.pos)))].slice(0, 5))); } catch {}
}
// (offered for a day; after that, or when it cannot be read, it is deleted, not only left unused, also as the map opens)
function parkedSpot() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem("tv-parked") || "null"); } catch {}
  if (p && Array.isArray(p.pos) && p.pos.length === 2 && p.pos.every(Number.isFinite) && Number.isFinite(p.at) && Date.now() - p.at < 24 * 3600000) return p;
  try { localStorage.removeItem("tv-parked"); } catch {}
  return null;
}
// (and in a tab left open, at the end of its day)
function parkedExpire() { const p = parkedSpot(); if (p) { clearTimeout(parkedExpire.t); parkedExpire.t = setTimeout(parkedExpire, Math.max(1000, p.at + 24 * 3600000 - Date.now() + 1000)); } }
parkedExpire();
function findEmpty() {
  const ref = searchRef(), last = recentList().map((x) => {
    const cat = CATS.find((c) => c.key === x.k), f = cat ? FEATS.find((q) => q.properties.name === x.name && samePlace(q.geometry.coordinates, x.pos)) : null;
    return { name: x.name, sub: [fmtDist(dist(ref[0], ref[1], x.pos[0], x.pos[1])), tr("zuletzt")].join(", "), pos: x.pos, cat, f };
  });
  showSuggest("find", [...savedMatches(""), ...last], "");
  const ul = $("findList"), li = document.createElement("li"), chip = (text, go) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "s-chip", textContent: text });
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", go);
    li.append(b);
  };
  li.className = "s-chips"; li.setAttribute("role", "presentation");
  const parked = parkedSpot();
  if (parked) chip(tr("Parkplatz von {t}", { t: new Date(parked.at).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" }) }),
    () => { hideSuggest(); found({ name: tr("Mein Parkplatz"), pos: parked.pos, parked: true }); });
  for (const k of QUICK) {
    const c = CATS.findIndex((x) => x.key === k);
    if (c < 0 || !FEATS.some((f) => f.properties.c === c)) continue;
    chip(catLabel(k, CATS[c].label), () => {
      const near = FEATS.filter((f) => f.properties.c === c).map((f) => [f, dist(ref[0], ref[1], ...f.geometry.coordinates)]).sort((a, b) => a[1] - b[1]).slice(0, 5);
      showSuggest("find", near.map(([f, d]) => ({ name: f.properties.name || catLabel(k, CATS[c].label), sub: [fmtDist(d), catLabel(k, CATS[c].label)].join(", "), pos: f.geometry.coordinates, cat: CATS[c], f })), near.length ? "" : tr("Nichts gefunden."));
    });
  }
  if (li.firstChild) { ul.prepend(li); ul.hidden = false; }
  if (last.length) {
    const end = document.createElement("li"), b = Object.assign(document.createElement("button"), { type: "button", className: "s-clear", textContent: tr("Zuletzt gewählte Orte löschen") });
    end.setAttribute("role", "presentation");
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => { try { localStorage.removeItem("tv-recent"); } catch {} findEmpty(); });
    end.append(b); ul.append(end);
  }
}
function suggestWhileTyping(el, field) {
  if (field === "find" && !el.value.trim()) { clearTimeout(typeTimer); typeSeq++; findEmpty(); return; }
  const q = el.value.trim(), mine = savedMatches(q), local = [...mine, ...(evM ? evM.find(q, norm) : []), ...localMatches(el.value)].slice(0, 8);
  clearTimeout(typeTimer);
  const seq = ++typeSeq;
  if (q.length < 3) { showSuggest(field, local, ""); return; }
  showSuggest(field, local, local.length ? "" : tr("Suche Adresse..."));
  typeTimer = setTimeout(async () => {
    let remote = [], lost = false;
    const planes = field === "find" ? airFind(q).catch(() => ({ items: [], note: "" })) : { items: [], note: "" };
    // (a misspelt or misheard name of this city: "Weiringergasse" is the Weyringergasse; only when the page itself
    // has few names that begin so, see site/match.mjs)
    const close = local.length < 3 && q.length >= 4 ? fuzzyItems(q).catch(() => []) : [];
    try { remote = await geocodeList(q, true); } catch { lost = true; }
    const air = await planes, fz = await close;
    // (a heard phrase put into the field by the voice search counts as the field's own, without the keyboard)
    if (seq !== typeSeq || (document.activeElement !== el && !el.dataset.voice)) return;
    const near = (a, b) => Math.abs(a.pos[0] - b.pos[0]) < 0.0005 && Math.abs(a.pos[1] - b.pos[1]) < 0.0005 && norm(a.name) === norm(b.name);
    const top = [...local, ...fz.filter((f) => !local.some((l) => near(l, f) || (l.name === f.name && f.street)))].slice(0, remote.length ? Math.max(4, mine.length) : 8);
    const items = [...air.items, ...[...top, ...remote.filter((r) => !top.some((l) => near(l, r)))].slice(0, 8)];
    // (the day's limit: said under the places this page has too, so it is clear why no address comes)
    showSuggest(field, items, air.note || (lost && dayLimited() ? dayLimitText() : items.length ? "" : tr("Nichts gefunden.")));
    // (addresses worldwide come from our own search Tachyon, answered in a few milliseconds: 150 ms after a key)
  }, 150);
}
for (const [id, field] of [["startInput", "start"], ["goalInput", "goal"], ["findInput", "find"]]) {
  const el = $(id);
  el.addEventListener("input", () => { delete el.dataset.voice; suggestWhileTyping(el, field); });
  el.addEventListener("focus", () => {
    if (field === "start" && el.value === "Mein Standort") el.select();
    // an empty field offers the saved places (home, work, marked) at once
    if (!el.value.trim()) { if (field === "find") findEmpty(); else { const mine = savedMatches(""); if (mine.length) showSuggest(field, mine, ""); } }
  });
  // leaving a field closes its own list only, not the one the other field just opened
  el.addEventListener("blur", () => setTimeout(() => { if (suggestFor === field && document.activeElement !== el) { listOf(field).hidden = true; suggestAria(); } }, 150));
  el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = suggestItems.length; if (!n) return;
      listOf(field).hidden = false;
      suggestSel = (suggestSel + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      [...listOf(field).querySelectorAll('button[role="option"]')].forEach((b, i) => b.setAttribute("aria-selected", String(i === suggestSel)));
      suggestAria();
    } else if (e.key === "Tab" && !e.shiftKey && suggestItems.length && !listOf(field).hidden) {
      e.preventDefault();
      choose(suggestSel >= 0 ? suggestSel : 0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Enter takes the highlighted row, or the nearest place that matches; only without one it asks the address search
      if (suggestSel >= 0) choose(suggestSel);
      else if (suggestItems.length && suggestFor === field) choose(0);
      else if (el.value.trim().length >= 3) remoteSearch(field, el.value.trim());
    } else if (e.key === "Escape" && !listOf(field).hidden) { hideSuggest(); e.stopPropagation(); } // a second Escape closes the planner
    else if (e.key === "Escape" && field === "find") { closeFind(); e.stopPropagation(); }
  });
}

/* ---------- search: a place, an address or a street, without planning a route. The map flies there and shows its card;
   a route starts only from the card's own button ---------- */
function openFind() {
  closeCard(); $("trip").hidden || clearWaypoint();
  if (innerWidth < 900 && legend.dataset.open === "true") { legend.dataset.open = "false"; $("legendToggle").setAttribute("aria-expanded", "false"); }
  $("find").hidden = false; $("findBtn").setAttribute("aria-expanded", "true");
  $("findInput").value = ""; delete $("findInput").dataset.voice; $("findInput").focus({ preventScroll: true });
  // (the voice search's code ready before its microphone is tapped: Safari starts sound only within the tap)
  if (asrModel()) voiceSearch().catch(() => {});
}
// a result picked in the search: the focus goes to the card that opens for it (it was on the field, which is gone)
function focusCardSoon() {
  const t0 = performance.now();
  const tick = () => {
    if (!$("card").hidden) { if (document.activeElement === document.body) $("card").focus({ preventScroll: true }); }
    else if (performance.now() - t0 < 4000) setTimeout(tick, 150);
  };
  setTimeout(tick, 150);
}
function closeFind() { $("find").hidden = true; $("findBtn").setAttribute("aria-expanded", "false"); $("findList").hidden = true; $("findInput").blur(); suggestAria(); }
$("findBtn").addEventListener("click", () => ($("find").hidden ? openFind() : closeFind()));
$("findClose").addEventListener("click", closeFind);

/* ---------- the names of this city on the device (scripts/names.py), matched by letters and sounds (site/match.mjs):
   a misspelt or misheard name still finds its place. And the voice search (site/voice-search.mjs, docs/voice-search.md):
   a microphone in the search field for the languages with a speech model on the device; what was heard becomes a
   short list to tap, never a jump. Everything here is loaded on first use. ---------- */
// (var: openFind may run before this line has; no temporal dead zone)
var nameIx = null, vsLoad = null, vsLoaded = false, vsText = null;
function nameIndex() {
  return nameIx ??= Promise.all([import(new URL("./match.mjs" + new URL(import.meta.url).search, import.meta.url).href),
    !WORLD && CITY.slug && CITY.mode !== "tiles" ? fetch(`/data/${CITY.slug}/names.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null])
    .then(([m, names]) => ({ m, ix: m.makeIndex(names, Object.values(CITIES).filter((c) => c.name && c.start && c.mode !== "world").map((c) => [c.name, "city", null, c.start[0], c.start[1]])) }))
    .catch(() => { nameIx = null; return null; });
}
// the kind words of the list ("Haltestelle", "Straße") from the voice search's own table of words
function kindWords() {
  return vsText ??= import(new URL("./voice-search-text.mjs" + new URL(import.meta.url).search, import.meta.url).href)
    .then((m) => m.TEXT[LANG] || m.TEXT.en).catch(() => { vsText = null; return []; });
}
// a name of the index as a row of the list: a place opens its card (when the page has it loaded), a street with a
// house number goes to that house (the address register's files, scripts/addresses.py), a city flies there
async function nameItem(e, nr) {
  const ref = searchRef(), words = await kindWords(), d = fmtDist(dist(ref[0], ref[1], e.x, e.y));
  if (e.k === "city") return { name: e.n, sub: [d, tr("Stadt")].join(", "), pos: [e.x, e.y], city: Object.values(CITIES).find((c) => c.name === e.n) };
  if (e.k === "place") {
    const nn = norm(e.n), f = FEATS.find((x) => x.properties.name && Math.abs(x.geometry.coordinates[0] - e.x) < 0.0015 && Math.abs(x.geometry.coordinates[1] - e.y) < 0.001 && (x.properties.nn ??= norm(x.properties.name)) === nn);
    const cat = CATS.find((c) => c.key === e.c);
    return { name: e.n, sub: [d, cat ? catLabel(cat.key, cat.label) : ""].filter(Boolean).join(", "), pos: f ? f.geometry.coordinates : [e.x, e.y], cat, f };
  }
  if (e.k === "street" && nr) {
    // (the house itself, in the files around the street's first address; a number not found there is no row: the
    // words then go to the normal address search)
    const idx = await adrLoadIndex().catch(() => null);
    if (!idx) return null;
    const keys = new Set();
    for (const dx of [-0.04, 0, 0.04]) for (const dy of [-0.03, 0, 0.03]) { const k = adrCell(idx, [e.x + dx, e.y + dy]); if (k) keys.add(k); }
    // (a name the index made unique with its place, "Kirchengasse Neubau", is plain "Kirchengasse" in the register)
    const plain = [e.n, e.n.replace(/\s+\S+$/, ""), e.n.replace(/(\s+\S+){2}$/, "")];
    // (the house nearest the street's point: two streets of one name in neighbouring places each find their own)
    let best = null, bd = Infinity;
    for (const key of keys) {
      const cell = await adrLoad(key);
      const si = cell ? plain.map((s) => cell.streets.indexOf(s)).find((x) => x >= 0) ?? -1 : -1;
      for (let i = 0; si >= 0 && i < cell.n; i++) if (cell.s[i] === si && String(cell.nr[i]).split("-")[0].toLowerCase() === nr) {
        const dd = dist(e.x, e.y, cell.x[i], cell.y[i]);
        if (dd < bd) { bd = dd; best = { name: `${e.n} ${nr}`, sub: fmtDist(dist(ref[0], ref[1], cell.x[i], cell.y[i])), pos: [cell.x[i], cell.y[i]], place: cell.places[cell.p[i]] }; }
      }
    }
    return best;
  }
  return { name: e.n, sub: [d, e.k === "stop" ? words[21] : words[22]].filter(Boolean).join(", "), pos: [e.x, e.y] };
}
// typed: the names that come close, for the list under the ones that begin with what was typed
async function fuzzyItems(q) {
  const n = await nameIndex();
  if (!n) return [];
  const am = /^(.*\D)\s+(\d{1,4}[a-z]?)$/i.exec(norm(q)), hits = n.m.bestNames(am ? am[1] : q, n.ix, searchRef(), am ? am[2] : null, 3);
  // (a street of the same sound spelt otherwise, "Aignerstraße" and "Eignerstraße", comes along)
  if (hits[0]) for (const x of n.m.soundsLike(hits[0].e, n.ix, 2)) if (x.same && !hits.some((h) => h.e === x.e)) hits.push({ e: x.e, score: hits[0].score });
  return (await Promise.all(hits.map((h) => nameItem(h.e, am && h.e.k === "street" ? am[2] : null)))).filter(Boolean);
}
// heard: the speech model's readings, the best one the map understands, as a list to tap. (again: a second try's
// prior, see bestReading in site/match.mjs; b: what was understood, for the spoken follow-up in site/voice-dialog.mjs)
async function heardItems(nbest, again = {}) {
  const n = await nameIndex();
  if (!n) return { text: nbest[0] || "", items: [] };
  const catWords = {};
  for (const c of CATS) if (c.key) (catWords[c.key] ??= []).push(norm(c.label), norm(catLabel(c.key, c.label)));
  // (names that sound alike weighed against the recording where the page's model heard it, again.score; site/match.mjs refine)
  const ref = searchRef(), b = await n.m.refine(n.m.bestReading(nbest, n.ix, { here: ref, catWords, ...again }), n.ix, { here: ref, score: again.score, not: again.not }), { u, text } = b;
  const out = await heardList(n, u, text, ref);
  return out.nothing ? out : { ...out, b };
}
async function heardList(n, u, text, ref) {
  if (u.kind === "none") return { nothing: true };
  if (u.kind === "flight") return { text: u.text, items: (await airFind(u.text).catch(() => ({ items: [] }))).items };
  if (u.kind === "near") {
    const fit = u.cat ? (f) => f.properties.k === u.cat : (f) => f.properties.name && (f.properties.nn ??= norm(f.properties.name)) === u.chain;
    const near = FEATS.filter(fit).map((f) => [f, dist(ref[0], ref[1], ...f.geometry.coordinates)]).sort((a, b) => a[1] - b[1]).slice(0, 5);
    if (near.length) return { text: text.trim(), items: near.map(([f, d]) => ({ name: f.properties.name || CATS[f.properties.c].label, sub: [fmtDist(d), catLabel(CATS[f.properties.c].key, CATS[f.properties.c].label)].join(", "), pos: f.geometry.coordinates, cat: CATS[f.properties.c], f })) };
    if (u.chain) return { text: u.chain, items: await Promise.all(n.ix.list.filter((e) => e.k === "place" && e.f === u.chain).sort((a, b) => dist(ref[0], ref[1], a.x, a.y) - dist(ref[0], ref[1], b.x, b.y)).slice(0, 5).map((e) => nameItem(e))) };
  }
  if (u.kind === "names") {
    const items = (await Promise.all(u.hits.map(async (h) => { const it = await nameItem(h.e, u.nr); return it && { ...it, e: h.e, n: h.e.n, k: h.e.k, c: h.e.c, score: h.score, label: (it.sub || "").split(", ").slice(1).join(", ") }; }))).filter(Boolean);
    // (a street whose house number the files do not hold: its corrected name and the number, to the address search)
    return items.length || !u.nr ? { text: text.trim(), items } : { text: `${u.hits[0].e.n} ${u.nr}`, items: [] };
  }
  return { text: (u.text || text).trim(), items: [] };
}
// the page's languages with a speech model (scripts/asr_models.json app_langs); ?asrtest&asrlang= tries another
function asrModel() {
  const q = new URLSearchParams(location.search), own = { de: "de", en: "en", "es-MX": "es", ja: "ja", "zh-CN": "zh", "zh-TW": "zh", vi: "vi", ar: "ar", fil: "tl" }[LANG];
  const want = q.has("asrtest") && /^[a-z]{2}$/.test(q.get("asrlang") || "") ? q.get("asrlang") : own;
  // (in the iOS app the app records: window.__tinymaps.mic, see site/voice-search.mjs listen)
  return want && typeof WebAssembly === "object" && typeof Worker === "function" && (navigator.mediaDevices?.getUserMedia || window.__tinymaps?.mic) ? want : null;
}
function voiceSearch() {
  return vsLoad ??= import(new URL("./voice-search.mjs" + new URL(import.meta.url).search, import.meta.url).href).then((m) => {
    const input = $("findInput"), o = { lang: LANG, locale: LOCALE, model: asrModel(), dv: DV, input, mic: $("findMic"), find: $("find"), placeholder: input.placeholder,
      show: (items, note) => { showSuggest("find", items, ""); const ul = $("findList"); ul.prepend(Object.assign(document.createElement("li"), { className: "vs-heard", textContent: note })); ul.hidden = false; },
      typed: (text) => { input.dataset.voice = "1"; input.value = text; suggestWhileTyping(input, "find"); },
      heard: heardItems, list: $("findList"), city: CITY.slug,
      // (the names near the map, for the phone's own recogniser to expect)
      context: () => nameIndex().then((n) => (n ? n.m.nearNames(n.ix, searchRef()) : null)),
      // the spoken follow-up (site/voice-dialog.mjs): the navigation's own voice, German and English, only when it is
      // switched on and already on this device (never downloaded for this); a row as if tapped; a route as if planned
      talk: HAS_VOICE && (LANG === "de" || LANG === "en") ? { on: () => voice.on, loaded: () => !!voice.engine,
        files: [...(LANG === "en" ? [`/tts/en/tiny-voca-english.gguf?v=${DV}`] : []), "/tts/tiny-voca-de.onnx", "/tts/vocos-de.onnx"],
        engine: () => (voice.engine ? Promise.resolve() : loadVoice()).then(() => voice.engine && { synthesize: (text) => sayVoice(text) }),
        audio: () => { try { voice.ctx ??= new AudioContext(); if (voice.ctx.state === "suspended") voice.ctx.resume().catch(() => {}); } catch {} return voice.ctx; } } : null,
      pick: (it) => { hideSuggest(); found(it); },
      route: (it, mode) => {
        hideSuggest(); closeFind();
        if (mode) modeBox.querySelector(`[data-mode="${CSS.escape(mode)}"]:not([hidden])`)?.click();
        $("goalInput").value = it.name; setWaypoint(it.pos, it.name);
        map.flyTo({ center: it.pos, zoom: Math.max(map.getZoom(), 15), duration: reduceMotion ? 0 : 900 });
      },
      modes: () => [...modeBox.querySelectorAll("[data-mode]")].filter((b) => !b.hidden).map((b) => b.dataset.mode) };
    o.makeSheet = makeSheet;
    const api = m.setup(o);
    // the route planner's start and goal (Bogen "Spracheingabe", "Routenplaner"): the same recogniser, its panel under
    // the two fields, what was heard as the field's list; a row tapped sets that end of the route as a typed suggestion
    // does (choose). No spoken follow-up there: the mode and the end are chosen already
    api.turns = {};
    for (const field of ["start", "goal"]) {
      const input = $(field + "Input");
      api.turns[field] = api.add({ name: field, mic: $(field + "Mic"), input, find: $("trip"), anchor: $("goalInput").closest(".end"), list: $("suggest"),
        onStart: () => hideSuggest(),
        show: (items, note) => { showSuggest(field, items, ""); const ul = $("suggest"); ul.prepend(Object.assign(document.createElement("li"), { className: "vs-heard", textContent: note })); ul.hidden = false; suggestAria(); },
        typed: (text) => { input.dataset.voice = "1"; input.value = text; suggestWhileTyping(input, field); } }).turn;
    }
    vsLoaded = true;
    return { m, o, api };
  }).catch((err) => { vsLoad = null; throw err; });
}
if (asrModel()) {
  $("findMic").hidden = false;
  // (before its code is there, the first tap loads it and starts; afterwards the voice search answers the taps itself)
  $("findMic").addEventListener("click", () => { if (!vsLoaded) voiceSearch().then(({ api }) => api.turn()).catch(() => {}); });
  for (const field of ["start", "goal"]) {
    $(field + "Mic").hidden = false;
    $(field + "Mic").addEventListener("click", () => { if (!vsLoaded) voiceSearch().then(({ api }) => api.turns[field]()).catch(() => {}); });
  }
  // (the planner opened: its code ready before a microphone is tapped, as for the search)
  new MutationObserver(() => { if (!$("trip").hidden) voiceSearch().catch(() => {}); }).observe($("trip"), { attributes: true, attributeFilter: ["hidden"] });
  if (new URLSearchParams(location.search).has("asrtest")) {
    const go = () => setTimeout(() => { openFind(); voiceSearch().then(({ m, o, api }) => m.test(o, api)).catch((err) => console.warn("asrtest", err)); }, 500);
    if (document.readyState === "complete") go(); else addEventListener("load", go);
  }
}
/* ---------- the keyboard: W A S D or the arrows move the map (held, it keeps going), Q and E turn it, R and F tilt it;
   the buttons have a key each ("/" searches, as on many sites), set anew in the settings ---------- */
const KEY_ACTIONS = [
  ["search", "/", "Suchen", () => openFind()],
  ["near", "i", "In der Nähe", () => toggleNear()],
  ["plan", "p", "Route planen", () => $("plan").click()],
  ["locate", "l", "Meinen Standort verwenden", () => $("locate").click()],
  ["north", "n", "Nach Norden drehen", () => $("north").click()],
  ["mode", "h", "3D-Häuser", () => $("mode").click()],
  ["orbit", "o", "Kreisen", () => $("orbit").click()],
  ["zin", "+", "Näher", () => map.zoomIn()],
  ["zout", "-", "Weiter weg", () => map.zoomOut()],
  ["settings", ",", "Einstellungen", () => $("settingsBtn").click()],
  ["follow", "v", "Folgen", () => toggleFollow()],
];
const KMOVE = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
const KTURN = { q: -1, e: 1 }, KTILT = { r: 1, f: -1 };
const fixedKey = (k) => k in KMOVE || k in KTURN || k in KTILT || k === "escape";
function keyBinds() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("tv-keys") || "{}"); } catch {}
  return Object.fromEntries(KEY_ACTIONS.map(([id, def]) => [id, typeof saved[id] === "string" && !fixedKey(saved[id]) ? saved[id] : def]));
}
const keyName = (k) => (k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k);
const held = new Set();
let keyRaf = 0, keyAt = 0, keyCapture = null;
function keyLoop(t) {
  const dt = Math.min(0.05, (t - keyAt) / 1000); keyAt = t;
  let dx = 0, dy = 0, turn = 0, tilt = 0;
  for (const k of held) { if (KMOVE[k]) { dx += KMOVE[k][0]; dy += KMOVE[k][1]; } turn += KTURN[k] || 0; tilt += KTILT[k] || 0; }
  if (dx || dy) map.panBy([dx * 700 * dt, dy * 700 * dt], { duration: 0 });
  if (turn) map.setBearing(map.getBearing() + turn * 70 * dt);
  if (tilt) map.setPitch(Math.max(0, Math.min(map.getMaxPitch(), map.getPitch() + tilt * 45 * dt)));
  keyRaf = held.size ? requestAnimationFrame(keyLoop) : 0;
}
map.keyboard.disable();   // the map's own keys would move it twice
addEventListener("keydown", (e) => {
  if (keyCapture || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  const k = e.key.toLowerCase(), key = k === "=" ? "+" : k === "_" ? "-" : k;
  if (k in KMOVE || k in KTURN || k in KTILT) {
    e.preventDefault(); held.add(k);
    // (moving the map by the keys is a drag: it ends following; turning and tilting go round the vehicle)
    if (k in KMOVE && following) stopFollow(tr("Folgen beendet"));
    if (!keyRaf) { keyAt = performance.now(); keyRaf = requestAnimationFrame(keyLoop); }
    return;
  }
  const binds = keyBinds(), act = KEY_ACTIONS.find(([id]) => binds[id] === key);
  if (act) { e.preventDefault(); act[3](); }
});
addEventListener("keyup", (e) => held.delete(e.key.toLowerCase()));
addEventListener("blur", () => held.clear());
// the keys in the settings: a click on one, then the new key (Escape keeps the old one); the moving keys stay
function renderKeys() {
  const list = $("keyList"), binds = keyBinds();
  if (!list) return;
  list.replaceChildren(...KEY_ACTIONS.map(([id, , label]) => {
    const row = document.createElement("div"); row.className = "key-row";
    const b = document.createElement("button"); b.type = "button"; b.className = "key-cap"; b.textContent = keyName(binds[id]);
    b.addEventListener("click", () => {
      keyCapture = id; b.textContent = tr("Taste drücken"); b.classList.add("is-waiting");
      const take = (e) => {
        if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        removeEventListener("keydown", take, true);
        const k = e.key.toLowerCase();
        if (k !== "escape" && !fixedKey(k)) {
          const saved = keyBinds();
          for (const other of Object.keys(saved)) if (saved[other] === k) saved[other] = KEY_ACTIONS.find(([i]) => i === other)[1] === k ? "" : KEY_ACTIONS.find(([i]) => i === other)[1];
          saved[id] = k;
          try { localStorage.setItem("tv-keys", JSON.stringify(saved)); } catch {}
        }
        keyCapture = null; renderKeys();
      };
      addEventListener("keydown", take, true);
    });
    row.append(Object.assign(document.createElement("span"), { textContent: tr(label) }), b);
    return row;
  }));
}
$("keyReset")?.addEventListener("click", () => { try { localStorage.removeItem("tv-keys"); } catch {} renderKeys(); });
renderKeys();
function found(it) {
  closeFind();
  focusCardSoon();
  // an aircraft the readings no longer hold (parked, out of view): its day, from its trace
  if (it.day && !it.plane) { showDay(it.day, { name: it.dayName, pos: it.pos, seen: it.seen }); return; }
  // an aircraft: the map flies to it and its card opens once the aircraft layer has it, as a shared link does
  if (it.plane) {
    map.flyTo({ center: it.pos, zoom: Math.max(map.getZoom(), 9), duration: reduceMotion ? 0 : 1600, essential: true });
    openSharedFlight({ hex: it.plane, ride: false, view: "chase" });
    return;
  }
  // the world is a page of its own (/), not a city to fly into
  if (it.city) { if (WORLD) map.flyTo({ center: it.city.start, zoom: it.city.zoom, duration: reduceMotion ? 0 : 2000, essential: true }); else if (it.city.mode === "world") location.href = cityUrl(it.city); else enterCity(it.city); return; }
  recentAdd(it);
  const z = Math.max(map.getZoom(), it.f ? 16.5 : 16);
  // a saved place opens as its own blip's card (hours, departures), as from the map or the legend
  if (it.saved) openFav(it.saved);
  else if (it.ev && evM?.byId(it.ev)) openEvent(evM.byId(it.ev));
  else if (it.f) openCard(it.f);
  else showAddress(it);
  // the card first, then the flight: the place lands in the middle of the part of the map the card leaves free (as a
  // tap on a blip and a row of "In der Nähe" do), not under the card; the padding goes back when the card closes
  const room = !$("card").hidden && !following && !riding && !flying && !nav.on ? cardRoom(true) : null;
  if (room) { followPad ??= map.getPadding(); cardTapCam.on = true; }
  map.flyTo({ center: it.pos, zoom: z, duration: reduceMotion ? 0 : 1100, essential: true, ...(room ? { padding: room } : {}) });
}
// an address: its name, where it is, and a route there
function showAddress(it) {
  plainCardHead();
  const card = $("card");
  card.dataset.kind = "adresse"; selMark(null);
  cardPlace = { pos: it.pos, name: it.name, real: it.real };
  $("cardIcon").src = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 32"><path d="M12 31s10-11.2 10-18.5A10 10 0 0 0 2 12.5C2 19.8 12 31 12 31z" fill="#FF3F9B" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="12.5" r="4" fill="#fff"/></svg>');
  $("cardName").textContent = it.name;
  $("cardKind").hidden = !it.sub; $("cardKind").textContent = (it.sub || "").replace(/^[\d.,]+\s*k?m,\s*/, "");
  for (const id of ["cardStatus", "cardHours", "cardAddr", "cardWeb", "cardPhone", "cardLines", "cardCuisine", "cardAccess", "cardSrc", "cardDeps"]) $(id).hidden = true;
  $("cardRoute").hidden = false;
  card.hidden = false;
  placeCard();
  renderSave();
  document.body.classList.add("card-open");
}

// Öffi time: now, depart at, arrive by
let whenMode = "now";
function syncWhen() {
  const show = tripMode === "oeffi" && !$("tripModes").querySelector('[data-mode="oeffi"]').hidden;
  $("tripWhen").hidden = !show;
  $("whenInput").hidden = whenMode === "now";
}
for (const b of $("tripWhen").querySelectorAll("[data-when]")) b.addEventListener("click", () => {
  if (waypoint) tripBusy(true);   // (before the time field comes or goes: the sheet moves once, with the answer)
  whenMode = b.dataset.when;
  for (const x of $("tripWhen").querySelectorAll("[data-when]")) x.setAttribute("aria-pressed", String(x === b));
  if (whenMode !== "now" && !$("whenInput").value) {
    const d = new Date(nowMs() + 15 * 60000); d.setSeconds(0, 0);
    $("whenInput").value = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  syncWhen(); if (waypoint) updateRoute();
});
$("whenInput").addEventListener("change", () => { if (waypoint) updateRoute(); });
for (const b of $("tripModes").querySelectorAll("button")) b.addEventListener("click", syncWhen);
function whenQuery(later) {
  if (later) return `&date=${later.date}&time=${later.time}`;
  if (whenMode === "now" || !$("whenInput").value) return "";
  const [d, t] = $("whenInput").value.split("T");
  return `&date=${d.replace(/-/g, "")}&time=${t.replace(":", "").slice(0, 4)}` + (whenMode === "arr" ? "&arr=1" : "");
}

/* ---------- navigation: follow your real position along the route, the next move large on top ---------- */
// fix: the last position from the GPS as used ({ p, v m/s, h degrees or null, t, acc, s metres along the route or null});
// anchor: where you stand (the GPS wanders a few metres at a red light: such fixes keep the dot where it is);
// coarse: the route was planned from a rough or old position (the phone's last known one), planned again quietly
// once a precise fix lies off it; reroute: null, "busy" or "failed"
const nav = { on: false, watch: 0, route: null, cum: [], steps: [], profile: "car", lastReroute: 0, off: 0, follow: true,
  fix: null, anchor: null, lastFix: 0, gpsStart: 0, coarse: false, planning: false, reroute: null, next: null, done: undefined,
  clock: 0, zoomOff: 0, pinchAt: 0, fps: "30" };
const TURN = {
  left: "M14 20v-7a3 3 0 0 0-3-3H5m4-4L5 10l4 4", right: "M10 20v-7a3 3 0 0 1 3-3h6m-4-4 4 4-4 4",
  "slight left": "M15 20v-6l-7-7m0 5V7h5", "slight right": "M9 20v-6l7-7m0 5V7h-5", "sharp left": "M16 4v9l-9 7m0-5v5h5", "sharp right": "M8 4v9l9 7m0-5v5h-5",
  straight: "M12 20V4m-5 5 5-5 5 5", uturn: "M8 20V9a4 4 0 0 1 8 0v4m-3-3 3 3 3-3", arrive: "M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zm0-9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  search: "M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM12 1.5v2.5M12 20v2.5M1.5 12H4M20 12h2.5", reroute: "M19 12a7 7 0 1 1-2.05-4.95M19 4v4.5h-4.5",
};
const MOD = { left: "links", right: "rechts", "slight left": "leicht links", "slight right": "leicht rechts", "sharp left": "scharf links", "sharp right": "scharf rechts", straight: "geradeaus", uturn: "wenden" };
function say(st) {
  const m = MOD[st.mod] || "";
  switch (st.type) {
    case "arrive": return "Ziel erreicht";
    case "depart": return "Los geht's";
    case "roundabout": case "rotary": case "roundabout turn": return `Im Kreisverkehr ${st.exit ? st.exit + ". Ausfahrt" : "weiter"}`;
    case "fork": return `An der Gabelung ${m} halten`;
    case "end of road": return `Am Ende der Straße ${m}`;
    case "merge": return "Einfädeln";
    case "on ramp": return "Auffahrt nehmen";
    case "off ramp": return `Ausfahrt ${m}`.trim();
    case "continue": case "new name": return st.mod && st.mod !== "straight" ? `${m[0].toUpperCase() + m.slice(1)} halten` : "Weiter";
    default: return m ? (st.mod === "uturn" ? "Wenden" : `${m[0].toUpperCase() + m.slice(1)} abbiegen`) : "Weiter";
  }
}
// the same instructions in English, for the screen and the English voice
const MOD_EN = { left: "left", right: "right", "slight left": "slight left", "slight right": "slight right", "sharp left": "sharp left", "sharp right": "sharp right", straight: "straight on", uturn: "make a U-turn" };
function sayEn(st) {
  const N = navText, m = st.mod === "uturn" ? "" : N(MOD_EN[st.mod] || "");
  switch (st.type) {
    case "arrive": return N("Arrive");
    case "depart": return N("Start");
    case "roundabout": case "rotary": case "roundabout turn": return st.exit ? N("At the roundabout, take exit {n}", { n: st.exit }) : N("Go through the roundabout");
    case "fork": return N("Keep {dir} at the fork", { dir: m });
    case "end of road": return N("At the end of the road, turn {dir}", { dir: m });
    case "merge": return N("Merge");
    case "on ramp": return N("Take the ramp");
    case "off ramp": return N("Take the exit {dir}", { dir: m }).trim();
    case "continue": case "new name": return st.mod && st.mod !== "straight" ? N("Keep {dir}", { dir: m }) : N("Continue");
    default: return st.mod ? (st.mod === "uturn" ? N("Make a U-turn") : st.mod === "straight" ? N("Continue straight on") : N("Turn {dir}", { dir: m })) : N("Continue");
  }
}
const sayShown = (st) => (LANG === "de" ? say(st) : sayEn(st));
const navProfile = () => (tripMode === "rad" ? "bike" : tripMode === "fuss" ? "foot" : "car");
const modeLabel = (m) => tr(m === "rad" ? "Rad" : m === "fuss" ? "Zu Fuß" : "Auto");
const modeName = () => modeLabel(tripMode);
// how close the camera is while you go: further out the faster you drive
const navZoom = () => (navView.v === "route" ? routeFit()?.z ?? 15 : (nav.profile === "car" ? Math.max(15, 17 - Math.min(2, speedo.kmh / 40)) : nav.profile === "bike" ? 16.8 : 17.6) + viewAim().dz);
const goalName = () => waypoint?.name || $("goalInput").value.trim() || tr("Ziel");
async function navRoute() {
  const r = await apiFetch(`/api/route?profile=${navProfile()}&steps=1&from=${fmtCoord(player.pos)}&to=${fmtCoord(waypoint.pos)}${SCOPE}${accessQuery(navProfile())}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!r?.line?.length || !nav.on) return false;
  nav.route = r; nav.steps = r.steps || []; nav.moves = null; nav.joined = false; nav.next = null; nav.done = undefined;
  nav.cum = [0];
  for (let i = 1; i < r.line.length; i++) nav.cum.push(nav.cum[i - 1] + dist(r.line[i - 1][0], r.line[i - 1][1], r.line[i][0], r.line[i][1]));
  setRoute({ line: r.line, walk: r.walk, profile: navProfile(), metres: r.metres, seconds: r.seconds });
  appNavRoute(r);
  // the dot finds its place on the new line from where it is drawn now (see glide)
  glide.mode = null; glide.i = 0; glide.trimS = -1;
  if (nav.fix) snapFix(nav.fix);
  return true;
}
// the closest point on the route's line, not just its nearest corner: on a long straight street the corners lie far
// apart, and measuring to them alone took a car in the middle of the street for one that had left the route.
// near: metres along the route where you were last; only the stretch around it is searched (a route that passes the
// same street twice is not mistaken for its other pass), the whole line when nothing is close there
function nearestOnRoute(p, near) {
  const L = nav.route.line, C = nav.cum;
  let best = { i: 0, d: Infinity, at: 0, pt: L[0] };
  for (let i = 0; i < L.length - 1; i++) {
    if (near != null && (C[i + 1] < near - 250 || C[i] > near + 400)) continue;
    const ax = (L[i][0] - p[0]) * KX, ay = (L[i][1] - p[1]) * KY, bx = (L[i + 1][0] - p[0]) * KX, by = (L[i + 1][1] - p[1]) * KY;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + dx * t, ay + dy * t);
    if (d < best.d) best = { i, d, at: C[i] + (C[i + 1] - C[i]) * t, pt: [L[i][0] + (L[i + 1][0] - L[i][0]) * t, L[i][1] + (L[i + 1][1] - L[i][1]) * t] };
  }
  if (near != null && best.d > 60) return nearestOnRoute(p);
  if (L.length === 1) best = { i: 0, d: dist(p[0], p[1], L[0][0], L[0][1]), at: 0, pt: L[0] };
  return best;
}
// the point this many metres along the route (from the segment i on, which the dot passed last)
function routeAt(s, i = 0) {
  const L = nav.route.line, C = nav.cum;
  s = Math.max(0, Math.min(C[C.length - 1], s));
  i = Math.max(0, Math.min(i, C.length - 2));
  while (i > 0 && C[i] > s) i--;
  while (i < C.length - 2 && C[i + 1] < s) i++;
  const len = C[i + 1] - C[i], t = len > 0 ? (s - C[i]) / len : 0;
  return { i, p: [L[i][0] + (L[i + 1][0] - L[i][0]) * t, L[i][1] + (L[i + 1][1] - L[i][1]) * t] };
}
// a fix close to the route counts as on it: then the dot moves along the line (snapped, so it keeps to the road)
function snapFix(f) {
  f.s = null;
  if (!nav.route || nav.route.line.length < 2) return;
  const n = nearestOnRoute(f.p, nav.done), snap = nav.profile === "car" ? 25 : nav.profile === "bike" ? 18 : 14;
  if (n.d <= Math.max(snap, Math.min(f.acc || 0, 35))) f.s = n.at;
}
function navGlyph(d, filled) {
  $("navGlyph").innerHTML = `<path d="${d}" fill="${filled ? "#fff" : "none"}" stroke="${filled ? "none" : "#fff"}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
}
// (the bar is laid out anew only when the time or the arrival line changes its length: not for every 10 m)
const setText = (id, text) => { const el = $(id), was = el.textContent; if (was === text) return false; el.textContent = text; if (id === "navStreet") fitWords(el, 16, true); else if ((id === "navTime" || id === "navRest") && was.length !== text.length) navFit(); return true; };
// a long name (a street, a goal): smaller until its longest word fits the line, a word is never split
function fitWords(el, min = 15, rows = false) {
  el.style.fontSize = "";
  if (!el.clientWidth) return;
  let size = parseFloat(getComputedStyle(el).fontSize);
  // (rows: the street, kept to two lines in app.css, also until it fits them)
  while (size > min && (el.scrollWidth > el.clientWidth || (rows && el.scrollHeight > el.clientHeight + 1))) { size -= 1; el.style.fontSize = size + "px"; }
}
// the bar at the bottom laid out for its width and the text size (app.css .nav-bottom, data-fit): every button in the
// row while the time left fits there at full size; else share and the charger behind "Mehr" while it fits at 24 px;
// else the time on a row of its own. Measured, so it holds for every language and text size. fresh (the start, the
// first route, a new window size): from the widest; else only ever narrower, so the buttons do not move while you drive
function navFit(fresh) {
  const bar = $("navBottom"), time = $("navTime"), rest = $("navRest"), order = ["wide", "compact", "narrow"];
  if (bar.hidden) return;
  const fits = (px) => {
    time.style.fontSize = px ? px + "px" : "";
    return time.scrollWidth <= time.clientWidth + 1 && (!rest.classList.contains("eta") || rest.scrollWidth <= rest.clientWidth + 1);
  };
  let k = fresh ? 0 : Math.max(0, order.indexOf(bar.dataset.fit));
  while (k < 2) { bar.dataset.fit = order[k]; if (fits(k ? 24 : 0)) break; k++; }
  bar.dataset.fit = order[k];
  if (k === 0) navMenu(false);
  fitWords(time, 20);
}
// "Mehr": share and the charger in a small menu over the bar; it closes with a choice, a tap elsewhere or Escape
function navMenu(open) {
  if (open) navViews(false);
  $("navBottom").classList.toggle("more-open", open);
  $("navMore").setAttribute("aria-expanded", String(open));
}
$("navMore").addEventListener("click", () => navMenu(!$("navBottom").classList.contains("more-open")));
$("navExtra").addEventListener("click", () => { if ($("navBottom").dataset.fit !== "wide") navMenu(false); });
// (a tap beside the open menu lands on the bar's catcher, app.css .nav-bottom.more-open::after: it only closes the menu
// and never reaches the map, where a finger's tap would set a new destination)
$("navBottom").addEventListener("click", (e) => { if (e.target === e.currentTarget && e.currentTarget.classList.contains("more-open")) navMenu(false); });
addEventListener("pointerdown", (e) => { if ($("navBottom").classList.contains("more-open") && !$("navBottom").contains(e.target)) navMenu(false); }, true);
// (Escape closes only the menu: without it Escape clears the goal, which ends the navigation)
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !$("navBottom").classList.contains("more-open")) return;
  e.stopImmediatePropagation(); navMenu(false); $("navMore").focus();
}, true);
addEventListener("resize", () => { if (nav.on) { fitWords($("navStreet"), 16, true); navFit(true); } if (!$("navTake").hidden) fitWords($("navTakeTitle")); });
// the top while there is no next move to show: looking for your position, or planning anew after you left the route
function navTopState(kind) {
  $("navTop").dataset.state = kind;
  if (kind === "search") {
    navGlyph(TURN.search);
    setText("navIn", `${Math.round((performance.now() - nav.gpsStart) / 1000)} s`);
    setText("navWhat", tr("GPS sucht deinen Standort")); setText("navStreet", goalName()); setText("navThen", tr("Die Route startet, sobald er da ist"));
    $("navRest").classList.remove("eta"); $("navRest").removeAttribute("title");
    setText("navTime", modeName()); setText("navRest", tr("nach {goal}", { goal: goalName() }));
  } else {
    navGlyph(TURN.reroute);
    setText("navIn", ""); setText("navWhat", tr("Abseits der Route"));
    setText("navStreet", tr(kind === "failed" ? "Keine Verbindung" : "Neue Route"));
    setText("navThen", tr(kind === "failed" ? "Ich versuche es gleich wieder" : "wird berechnet"));
  }
}
// off the route: a new one from here, said once and shown at the top until it is there; without a connection the top
// says so and it is tried again every 10 s while you are still off it. quiet: the first precise fix showed that the
// rough start was wrong, nothing to say
function reroute(quiet) {
  nav.lastReroute = Date.now(); nav.off = 0;
  const again = nav.reroute === "failed";
  nav.reroute = "busy";
  if (!quiet) { navTopState("reroute"); if (!again) speak(LANG !== "de" ? vt("Finding a new route.") : "Route wird neu berechnet.", true); }
  voice.said.clear();
  navRoute().then((ok) => {
    if (!nav.on) return;
    if (ok) { nav.reroute = null; navUpdate(); }
    else if (quiet) nav.reroute = null;
    else { nav.reroute = "failed"; navTopState("failed"); }
  });
}
function navUpdate() {
  if (!nav.on || !nav.route || !player.pos) return;
  const { d, at: done } = nearestOnRoute(player.pos, nav.done);
  nav.done = done;
  const total = nav.cum[nav.cum.length - 1], left = Math.max(0, total - done);
  // off the route for two fixes in a row: plan again from here (at most every 20 s)
  const limit = nav.profile === "foot" ? 35 : 50;
  // counted only once you have been on it: a start inside a building or a courtyard, away from the street the route
  // begins on, is no detour (it planned again at once and said so, for the same route)
  if (d <= limit) { nav.joined = true; if (nav.reroute === "failed") nav.reroute = null; }
  nav.off = nav.joined && d > limit ? nav.off + 1 : 0;
  if (nav.off >= 2 && nav.reroute !== "busy" && Date.now() - nav.lastReroute > (nav.reroute === "failed" ? 10000 : 20000)) { reroute(false); return; }
  showSpeed(done);
  if (nav.reroute) return;
  // arrived: at the end of the route (the pin itself may lie off the street, in a park or a courtyard)
  if (left < 25 && d < 60) {
    // (a stop on the way: the destination kept behind it comes next; a charger stop keeps its own, see charging.mjs)
    const mine = navTakeAfter(), next = mine || chargeMod?.arrived();
    if (mine) { speak(LANG === "de" ? "Du hast den Stopp erreicht." : LANG === "en" ? "You have reached your stop." : vt("You have arrived."), true, true); flash(tr("Stopp erreicht. Danach geht es weiter nach {goal}.", { goal: next.name || tr("Ziel") })); }
    else if (next) { speak(LANG !== "de" ? vt("You have reached the charging station.") : "Du hast die Ladestation erreicht.", true, true); flash(tr("Ladestation erreicht. Danach geht es weiter nach {goal}.", { goal: next.name || tr("Ziel") })); }
    else {
      if (!appNav?.on) speak(LANG !== "de" ? vt("You have arrived.") : "Du hast dein Ziel erreicht.", true, true);
      // (by car: where it stands is kept on this device for a day, the search offers it as "Parkplatz von ...")
      const car = nav.profile === "car";
      if (car) try { localStorage.setItem("tv-parked", JSON.stringify({ pos: player.pos.map((v) => +(+v).toFixed(6)), at: Date.now() })); parkedExpire(); } catch {}
      flash(tr(car ? "Ziel erreicht. Parkplatz gemerkt, du findest ihn in der Suche." : "Ziel erreicht."));
    }
    stopNav(true);
    if (next) setWaypoint(next.pos, next.name);
    return;
  }
  // the next move: the first one ahead of where you are. A street that only changes its name, or "carry on
  // straight", is no move: it is neither shown nor read out
  nav.moves ??= nav.steps.filter((m) => m.type !== "depart" && m.type !== "new name" && !(m.type === "continue" && (!m.mod || m.mod === "straight")))
    .map((m, k) => ({ st: m, at: nearestOnRoute(m.loc).at, k }));
  let next = null, after = null;
  for (let k = 0; k < nav.moves.length; k++) {
    const m = nav.moves[k];
    if (m.at > done + 8) { next = { ...m, metres: m.at - done }; const a = nav.moves[k + 1]; if (a) after = { ...a, metres: a.at - done }; break; }
  }
  nav.next = next;
  const st = next?.st || { type: "arrive" };
  announce(next, after);
  warnCams(done);
  // by bike, where the way goes on only on foot (a pedestrian zone, steps): once, as you get there
  const push = nav.profile === "bike" && nav.route.walk?.[0]?.[0];
  if (push && dist(player.pos[0], player.pos[1], push[0], push[1]) < 40) speak(LANG !== "de" ? vt("Get off and push from here.") : "Ab hier bitte absteigen und schieben.");
  delete $("navTop").dataset.state;
  navGlyph(TURN[st.type === "arrive" ? "arrive" : st.mod] || TURN.straight, st.type === "arrive");
  setText("navWhat", sayShown(st) + (st.name && st.type !== "arrive" ? " " + tr("in") : ""));
  setText("navStreet", st.type === "arrive" ? goalName() : (st.name || ""));
  const af = after?.st;
  setText("navThen", af && af.type !== "arrive"
    ? tr("danach {m}", { m: (LANG !== "de" ? navText(MOD_EN[af.mod] || "Continue") : MOD[af.mod] || "weiter") + (af.name ? ", " + af.name : "") })
    : navAfter ? tr("danach weiter nach {goal}", { goal: navAfter.name || tr("Ziel") }) : "");
  const secs = nav.route.seconds * (left / Math.max(1, total));
  setText("navTime", fmtTime(secs));
  const eta = new Date(nowMs() + secs * 1000);
  wpEl.querySelector(".wp-label").textContent = fmtDist(left);
  const at = `${String(eta.getHours()).padStart(2, "0")}:${String(eta.getMinutes()).padStart(2, "0")}`, rest = $("navRest");
  if (!rest.classList.contains("eta")) { rest.classList.add("eta"); rest.textContent = ""; rest.dataset.fresh = "1"; }
  rest.title = tr("Ankunft {t}", { t: at });
  setText("navRest", `${at} · ${fmtDist(left)}`);
  // (the first route of this navigation, or a new one: the bar laid out from the widest again)
  if (rest.dataset.fresh) { delete rest.dataset.fresh; navFit(true); }
  navTexts(true);
}

/* the dot: GPS fixes come about once a second, the dot moves in every frame the map draws. Along the route it moves by
   metres along the line: from the last fix on at the speed the GPS gave, for a little over a second, then slower, at
   rest 2.6 s after the last fix (a tunnel, a lost signal: it stops near the last known spot instead of driving on).
   A new fix corrects it by speeding up or slowing down, never by a step and never backwards; only a big difference
   (the first precise fix after a rough one, a new route) is a jump. Away from the route it eases towards the fix,
   a little ahead in the direction of travel. The camera follows it in the same frame (see navFrame) */
// work that would cost frames in the middle of the flight in as a navigation starts (the roadworks along a new route,
// ...): kept until it has landed, then done one piece per frame. Outside that flight at once
const flightWork = [];
const inFlight = () => !!(nav.on && nav.follow && (glide.intro || glide.blend < 1));
function whenLanded(fn) { if (inFlight()) flightWork.push(fn); else fn(); }
function afterFlight() {
  if (afterFlight.on) return;
  afterFlight.on = true;
  const next = () => {
    const fn = flightWork.shift();
    if (fn) try { fn(); } catch (err) { console.warn(err); }
    if (flightWork.length) requestAnimationFrame(next); else afterFlight.on = false;
  };
  setTimeout(() => requestAnimationFrame(next), 400);
}
const glide = { pos: null, s: 0, i: 0, mode: null, off: [0, 0], h: 0, t: 0, raf: 0, prevTs: 0, text: 0, trimAt: 0, trimS: -1,
  zoom: null, pitch: null, camH: null, blend: 1, from: null, cam: null, px: 0, hidden: true };
const A1 = 1.1, A2 = 2.6;
const aheadOf = (v, a) => (a <= A1 ? v * a : a >= A2 ? v * (A1 + (A2 - A1) / 2) : v * (a - (a - A1) ** 2 / (2 * (A2 - A1))));
const speedAt = (v, a) => (a <= A1 ? v : a >= A2 ? 0 : (v * (A2 - a)) / (A2 - A1));
const puckEl = document.createElement("div");
puckEl.className = "nav-puck";
puckEl.innerHTML = PLAYER_SVG.replace('id="c"', 'id="puckc"').replace("url(#c)", "url(#puckc)");
// (a marker, not the map's own layer: a layer's data reaches the screen a frame or two after it is set, the marker
// in the same frame as the camera, so the dot sits still on the screen while the city moves under it)
const puck = new maplibregl.Marker({ element: puckEl, rotationAlignment: "map", pitchAlignment: "map", subpixelPositioning: true });
// (kept until the window changes: read in every frame, the window's width made the browser lay the page out first)
const navPad = () => (navPad.v ??= innerWidth <= 640 ? { top: 150, bottom: 170, left: 0, right: 0 } : { top: 130, bottom: 140, left: 0, right: 0 });
addEventListener("resize", () => { navPad.v = null; });
const angleTo = (from, to) => ((to - from + 540) % 360) - 180;
function stepGlide(dt, now) {
  const f = nav.fix;
  if (!f) return false;
  const a = Math.max(0, (now - f.t) / 1000), v = f.v || 0, vp = speedAt(v, a);
  let headTo = null;
  if (!glide.pos) {
    glide.pos = f.s != null ? routeAt(f.s).p : f.p.slice();
    glide.s = f.s ?? 0; glide.mode = f.s != null ? "route" : "free"; glide.off = [0, 0];
    glide.h = f.h ?? player.heading ?? 0;
  }
  if (f.s != null) {
    if (glide.mode !== "route") {
      // onto the line from where the dot is drawn: the step sideways fades out over half a second
      const n = nearestOnRoute(glide.pos, f.s);
      glide.s = Math.abs(n.at - f.s) < 80 ? n.at : f.s; glide.i = 0;
      const q = routeAt(glide.s).p;
      glide.off = [glide.pos[0] - q[0], glide.pos[1] - q[1]];
      glide.mode = "route";
    }
    // behind: a little faster until it is there; far behind (the first fix after a tunnel) it catches up within about
    // a second, a fast glide instead of a jump; ahead: slower, down to standing, never back
    const total = nav.cum[nav.cum.length - 1], target = Math.min(total, f.s + aheadOf(v, a)), err = target - glide.s;
    if (err > 400 || err < -60) glide.s = target;
    else glide.s = Math.min(total, glide.s + Math.max(0, Math.min(vp + err, Math.max(1.6 * vp, vp + 5, err > 30 ? vp + err / 1.1 : 0))) * dt);
    const r = routeAt(glide.s, glide.i);
    glide.i = r.i;
    // (the step sideways onto the line fades at most 6 m a second)
    const om = Math.hypot(glide.off[0] * KX, glide.off[1] * KY), keep = om > 0 ? Math.max(0, om - Math.min(om * (1 - Math.exp(-dt / 0.5)), 6 * dt)) / om : 0;
    glide.off = [glide.off[0] * keep, glide.off[1] * keep];
    glide.pos = [r.p[0] + glide.off[0], r.p[1] + glide.off[1]];
    // the way the road goes just here (a little behind and ahead), so the dot and the camera turn with the bend
    if (v > 0.5) headTo = bearingOf(routeAt(glide.s - 4, glide.i).p, routeAt(glide.s + 12, glide.i).p);
  } else {
    glide.mode = "free";
    let tx = f.p[0], ty = f.p[1];
    if (f.h != null && v > 0.5) { const d = aheadOf(v, a), r = (f.h * Math.PI) / 180; tx += (Math.sin(r) * d) / KX; ty += (Math.cos(r) * d) / KY; }
    const dx = (tx - glide.pos[0]) * KX, dy = (ty - glide.pos[1]) * KY, d = Math.hypot(dx, dy);
    if (d > 400) glide.pos = [tx, ty];
    else if (d > 0.01) {
      const step = Math.min(d * (1 - Math.exp(-dt / 0.45)), Math.max(2 * vp, vp + 6, d > 30 ? d / 1.1 : 0) * dt + 0.05);
      glide.pos = [glide.pos[0] + (dx / d) * step / KX, glide.pos[1] + (dy / d) * step / KY];
    }
    if (f.h != null && v > 0.5) headTo = f.h;
  }
  if (headTo != null) glide.h = (glide.h + angleTo(glide.h, headTo) * (1 - Math.exp(-dt / 0.3)) + 360) % 360;
  player.heading = glide.h;
  return true;
}
// the next move's distance and the way left, from where the dot is drawn: four times a second, counting down evenly
// (and the route line, which starts just behind the dot)
function navTexts(now) {
  if (!nav.route || nav.reroute) return;
  const t = performance.now();
  if (!now && t - glide.text < 250) return;
  glide.text = t;
  const s = glide.mode === "route" ? glide.s : nav.done ?? 0, total = nav.cum[nav.cum.length - 1];
  setText("navIn", fmtDist(Math.max(0, (nav.next ? nav.next.at : total) - s)));
  if (glide.mode === "route" && Math.abs(s - glide.trimS) > 3) {
    glide.trimS = s;
    const r = routeAt(Math.max(0, s - 3), 0), mode = nav.profile === "foot" ? "fuss" : nav.profile === "bike" ? "rad" : "auto";
    const fc = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "LineString", coordinates: [r.p, ...nav.route.line.slice(r.i + 1)] }, properties: { mode } },
      ...(nav.route.walk || []).map((w) => ({ type: "Feature", geometry: { type: "LineString", coordinates: w }, properties: { mode: "fuss" } }))] };
    map.getSource("route")?.setData(fc);
    // (not the minimap's: it is hidden while navigating, and each copy is a second map's work)
  }
}
function navFrame(ts) {
  glide.raf = 0;
  if (!nav.on || document.hidden) return;
  glide.raf = requestAnimationFrame(navFrame);
  // how often: every frame the screen shows (60 fps in the settings), else about 30 a second (20 to save power), by
  // the screen's own frames with half a frame to spare
  const per = glide.prevTs ? Math.min(50, Math.max(4, ts - glide.prevTs)) : 16.7;
  glide.prevTs = ts;
  // (the flight in as the navigation starts: every frame the screen has, for its two seconds)
  const every = nav.fps === "60" || glide.intro ? 0 : nav.fps === "eco" || cool() ? 50 : 1000 / 30;
  if (every && glide.t && ts - glide.t < every - per / 2) return;
  const dt = glide.t ? Math.min(0.25, (ts - glide.t) / 1000) : 0;
  glide.t = ts;
  if (!stepGlide(dt, performance.now())) { nav.every = 0; return; }
  const p = glide.pos;
  // the dot: its size grows with the zoom as the map's own one did, a thing on the street
  const z = map.getZoom(), px = Math.round(32 * Math.max(1, 1.4 + (z - 14) * 0.3) * 2) / 2;
  if (px !== glide.px) { glide.px = px; puckEl.style.width = puckEl.style.height = px + "px"; }
  if (glide.hidden) { glide.hidden = false; puck.setLngLat(p).addTo(map); }
  let drew = false;
  // the camera: on the dot, turned the way it goes, zoomed out a little with speed; a pinch keeps its zoom, a drag or
  // a turn by hand lets it go until "Zurück zu mir"
  const hand = handsOn();
  // (a hand on the map during the flight in ends it: the camera goes on from where the hand leaves it)
  if (hand) { glide.hand = true; glide.handReal ||= hands.size > 0 || performance.now() - handAt < 350 || performance.now() - nav.pinchAt < 250; if (glide.intro) { glide.intro = null; glide.blend = 1; } }
  else if (glide.hand && nav.follow) {
    // the hand is off again: the zoom it left is the zoom the camera keeps (relative to the one for this speed). Only
    // a real hand's: the map still easing from the route's overview as the navigation starts is no choice of zoom
    // (it latched up to four steps, in every view)
    glide.hand = false;
    const z = map.getZoom();
    if (glide.handReal && glide.zoom != null && Math.abs(z - glide.zoom) > 0.05) nav.zoomOff = Math.max(-4, Math.min(3, z - navZoom()));
    glide.handReal = false;
    glide.zoom = z; glide.camH = map.getBearing(); glide.pitch = map.getPitch(); glide.cam = null;
  }
  if (nav.follow && !hand) {
    const k = (tau) => (reduceMotion || !dt ? (dt ? 1 : 0) : 1 - Math.exp(-dt / tau));
    const auto = navZoom();
    glide.zoom ??= map.getZoom(); glide.pitch ??= map.getPitch(); glide.camH ??= map.getBearing();
    // (the view chosen with the button over the bar sets the targets: see "the camera's views")
    const aim = viewAim(), fit = navView.v === "route" ? routeFit() : null, headTo = aim.north ? 0 : glide.h, to = fit ? fit.c : p;
    const zoomTo = Math.max(fit ? 3 : 13, Math.min(20, auto + nav.zoomOff));
    // (from the padding the map has: after a navigation it eased back to none)
    glide.padTop ??= map.getPadding().top;
    glide.padTop += (navPad().top + aim.lift - glide.padTop) * k(0.6);
    let c = to;
    if (glide.blend < 1 && !reduceMotion) {
      // the flight in as the navigation starts: one move from the camera as it was to the dot, its zoom, turn and tilt
      // together on one curve that starts and ends at rest. (Before, each eased on its own from the first frame at
      // its fastest: the map turned ten degrees and tilted five in the first frame, at thirty frames a second, with
      // the map's own frames drawn in between.) Longer the further it zooms and turns, 1.2 to 2.4 s. The direction
      // may still change on the way (the route arrives, the first fix has none): followed, not jumped to
      // (hold: no new tiles on the way, see navTiles; only when it starts over the place it lands in and zooms in by
      // more than a level. From a view elsewhere there are no tiles under the way, and the ground stayed empty)
      // (the same move takes the camera to another view, and to the next frame of the whole route)
      const I = (glide.intro ??= { z: glide.zoom, b: glide.camH, p: glide.pitch, c: map.getCenter().toArray(), h: headTo, t0: ts,
        dur: Math.max(1.0, Math.min(2.0, 0.85 + 0.2 * Math.abs(zoomTo - glide.zoom) + Math.abs(angleTo(glide.camH, headTo)) / 360)) });
      I.h = (I.h + angleTo(I.h, headTo) * k(0.2) + 360) % 360;
      const u = (glide.blend = Math.min(1, (ts - I.t0) / (I.dur * 1000))), e = u * u * u * (u * (u * 6 - 15) + 10);
      glide.zoom = I.z + (zoomTo - I.z) * e;
      glide.pitch = I.p + (aim.pitch - I.p) * e;
      glide.camH = (I.b + angleTo(I.b, I.h) * e + 360) % 360;
      // (the dot comes to the middle in a straight line on the screen: what is left of the way shrinks as the zoom grows;
      // zooming out, as to the whole route, the way shrinks on the screen by itself)
      const left = zoomTo < I.z ? 1 - e : Math.min(1, (1 - e) * 2 ** (I.z - glide.zoom));
      c = [to[0] + (I.c[0] - to[0]) * left, to[1] + (I.c[1] - to[1]) * left];
      if (u >= 1) glide.intro = null;
    } else {
      glide.blend = 1; glide.intro = null;
      glide.zoom += (zoomTo - glide.zoom) * k(1.2);
      glide.pitch += (aim.pitch - glide.pitch) * k(0.5);
      glide.camH = (glide.camH + angleTo(glide.camH, headTo) * k(0.6) + 360) % 360;
    }
    const o = glide.cam;
    if (!o || Math.abs(o[0] - c[0]) > 1e-8 || Math.abs(o[1] - c[1]) > 1e-8 || Math.abs(o[2] - glide.zoom) > 2e-4 || Math.abs(angleTo(o[3], glide.camH)) > 0.01 || Math.abs(o[4] - glide.pitch) > 0.01 || Math.abs(o[5] - glide.padTop) > 0.5) {
      glide.cam = [c[0], c[1], glide.zoom, glide.camH, glide.pitch, glide.padTop];
      map.jumpTo({ center: c, zoom: glide.zoom, bearing: glide.camH, pitch: glide.pitch, padding: { ...navPad(), top: Math.round(glide.padTop) } });
      drew = true;
    }
  }
  // keep tiles streaming seamlessly during the navigation intro (maxTileCacheZoomLevels holds parent tiles intact)
  navTiles(false);
  const lp = puck.getLngLat();
  if (lp.lng !== p[0] || lp.lat !== p[1]) puck.setLngLat(p);
  navEdge(nav.follow ? null : p);
  if (Math.abs(angleTo(puck.getRotation(), glide.h)) > 0.05) puck.setRotation(glide.h);
  // (drawn now, in this frame, with the marker: asked for, the map would draw it one frame later. What the map itself
  // asked for meanwhile (a tile came in, a label fades) is held by the gate and drawn with this frame: drawn on
  // its own it came between two of the camera's frames, up to sixty frames a second with every other one the same view)
  nav.every = nav.follow && !hand ? Math.max(17, every) : 0;
  if (nav.every) followGate(true);
  const held = followGate.held;
  if (held) { clearTimeout(followGate.timer); followGate.timer = 0; followGate.held = false; }
  if (drew || held) map.redraw();
  navTexts(false);
  // (landed, or a hand took the map: what waited for it, see whenLanded)
  if (flightWork.length && !inFlight()) afterFlight();
}
// the flight in as a navigation starts passes four zoom levels in two seconds: the map asked for the tiles of each
// level on the way (about 150 tiles of all its sources worked through and handed to the graphics chip while it moved,
// most of them for a view already left). Held from the flight's second frame to two thirds of the way, it flies over
// the tiles it has and then loads only those of the view it lands in (warmed before, see navWarmTiles)
function navTiles(hold) {
  if (!!glide.tilesHeld === hold) return;
  glide.tilesHeld = hold;
  try { for (const m of Object.values(map.style?.tileManagers || {})) hold ? m.pause?.() : m.resume?.(); } catch { /* another MapLibre: as before */ }
}
// (looking around while navigating: when your dot is off the free part of the screen, between the turn card and the
// bottom bar, a small arrow at its edge points to it; a tap on it brings the camera back, as "Zurück zu mir")
const navEdgeEl = Object.assign(document.createElement("button"), { type: "button", className: "nav-edge", hidden: true });
navEdgeEl.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l7 15-7-4-7 4z" fill="currentColor"/></svg>';
navEdgeEl.addEventListener("click", () => $("navRecenter").click());
document.body.append(navEdgeEl);
function navEdge(p) {
  let show = false;
  if (p) {
    const cv = map.getCanvas().getBoundingClientRect(), q = map.project(p), m = 30;
    const top = ($("navTop").hidden ? cv.top : $("navTop").getBoundingClientRect().bottom) + m, bottom = $("navBottom").getBoundingClientRect().top - 90;
    const x = cv.left + q.x, y = cv.top + q.y, left = cv.left + m, right = cv.right - m;
    if (x < left || x > right || y < top || y > bottom) {
      show = true;
      const cx = Math.max(left, Math.min(right, x)), cy = Math.max(top, Math.min(bottom, y));
      const ang = (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
      navEdgeEl.style.transform = `translate(${Math.round(cx - 22)}px, ${Math.round(cy - 22)}px) rotate(${Math.round(ang)}deg)`;
    }
  }
  if (navEdgeEl.hidden === show) { navEdgeEl.hidden = !show; navEdgeEl.setAttribute("aria-label", $("navRecenter").textContent); }
}
function navLoop() { if (!glide.raf && nav.on && !document.hidden) { glide.t = 0; glide.prevTs = 0; glide.raf = requestAnimationFrame(navFrame); } }

function onFix(pos) {
  exploredFix(pos);
  const c = pos.coords, now = performance.now();
  let p = [c.longitude, c.latitude];
  const acc = Number.isFinite(c.accuracy) ? c.accuracy : 30, prev = nav.fix?.cached ? null : nav.fix;
  nav.lastFix = now;
  trackSpeed(pos);
  // the speed from the GPS where it gives one, else over the last few seconds of fixes (fix to fix, a walk or a slow
  // bike read as standing for some fixes and then as a jump)
  nav.trail = (nav.trail || []).filter((x) => now - x.t < 5000);
  nav.trail.push({ p, t: now });
  const old = nav.trail[0], span = (now - old.t) / 1000, moved = dist(old.p[0], old.p[1], p[0], p[1]);
  let v = Number.isFinite(c.speed) && c.speed >= 0 ? c.speed : null;
  if (v === null) v = span >= 1.5 ? (moved < Math.max(5, acc / 2) ? 0 : Math.min(70, moved / span)) : prev?.v ?? 0;
  // standing (a red light): fixes within what the GPS wanders around the spot keep the dot there
  if (v < 0.8) {
    if (nav.anchor && dist(nav.anchor[0], nav.anchor[1], p[0], p[1]) < Math.max(6, Math.min(25, acc))) { p = nav.anchor; v = 0; }
    else nav.anchor = p;
  } else nav.anchor = null;
  const h = Number.isFinite(c.heading) && v > 1.2 ? c.heading : v > 0.5 && moved > 5 ? bearingOf(old.p, p) : null;
  nav.fix = { p, v, h, t: now, acc };
  player.pos = p;
  if (nav.profile === "car" && Number.isFinite(c.speed) && c.speed * 3.6 > 140 && wanted < 2) setWanted(wanted + 1, tr("Zu schnell"));
  if (!nav.route) { if (!nav.planning) navOrigin(p, acc); return; }
  snapFix(nav.fix);
  // the first precise fix after a rough start: off the route planned from there, a new one at once and quietly
  if (nav.coarse && acc <= 35) {
    nav.coarse = false;
    if (nav.fix.s == null && nav.reroute !== "busy") { reroute(true); return; }
  }
  if ($("navGps").hidden === false) navClock();
  navUpdate();
}
// the route from the first position there is (the phone's last known one is good enough to start): the precise
// fixes follow
// the town of a far destination when it is not the town you start in, or null (two cached address lookups). The start
// is your own position: it is asked only rounded to two decimals (about a kilometre), which names the town as well
async function destTown(from, to) {
  if (!from || !to || dist(from[0], from[1], to[0], to[1]) < 8000) return null;
  const town = async (at, d) => {
    const r = await Promise.race([api(`/api/reverse?lon=${at[0].toFixed(d)}&lat=${at[1].toFixed(d)}${SCOPE}`, 3600000), new Promise((res) => setTimeout(() => res(null), 1500))]).catch(() => null);
    const a = r?.ok ? await r.json().catch(() => ({})) : {};
    return (a.place || "").trim() || null;
  };
  const [here, there] = await Promise.all([town(from, 2), town(to, 5)]);
  return there && there !== here ? there : null;
}
async function navOrigin(p, acc) {
  if (nav.planning || nav.route || !nav.on) return;
  nav.planning = true;
  player.pos = p; nav.coarse = !(acc <= 35);
  // (the destination's town is looked up while the route is planned, so the start sentence comes first and at once)
  const townAsk = destTown(p, waypoint?.pos).catch(() => null);
  const ok = await navRoute();
  nav.planning = false;
  if (!nav.on) return;
  if (!ok) { flash(tr("Keine Route für die Navigation gefunden.")); stopNav(); return; }
  // (a destination in another town than the one you start in is named: "bis zu deinem Ziel in Linz"; the towns from the
  // address lookup, asked only for routes longer than 8 km and given 1.5 s, else said as before)
  const town = await Promise.race([townAsk, new Promise((r) => setTimeout(() => r(null), 250))]);
  if (!nav.on) return;
  const how = nav.profile === "foot" ? "zu Fuß " : nav.profile === "bike" ? "mit dem Rad " : "";
  speak(LANG === "en" && town
    ? vt(nav.profile === "foot" ? "Route started. {time} on foot to your destination in {town}." : nav.profile === "bike" ? "Route started. {time} by bike to your destination in {town}." : "Route started. {time} to your destination in {town}.", { time: sayTime(nav.route.seconds), town })
    : LANG !== "de"
    ? vt(nav.profile === "foot" ? "Route started. {time} on foot to go." : nav.profile === "bike" ? "Route started. {time} by bike to go." : "Route started. {time} to go.", { time: sayTime(nav.route.seconds) })
    : town ? `Route gestartet. ${sayTime(nav.route.seconds)} ${how}bis zu deinem Ziel in ${town}.`
    : `Route gestartet. ${sayTime(nav.route.seconds)} ${how}bis zum Ziel.`, true);
  nav.fix ??= { p, v: 0, h: null, t: performance.now(), acc, cached: true };
  snapFix(nav.fix);
  if (!nav.fix.h && nav.route.line.length > 1) glide.h = player.heading = bearingOf(nav.route.line[0], nav.route.line[Math.min(2, nav.route.line.length - 1)]);
  navClock();
  navUpdate();
}
// once a second while navigating: how long the GPS has been looking (at the top before the first position, in the
// corner when fixes stop coming), "Kein GPS-Signal" after 30 s with none at all, and the note for other tabs
function navClock() {
  if (!nav.on) return;
  const now = performance.now(), since = Math.round((now - nav.gpsStart) / 1000);
  if (!nav.route && !nav.reroute) {
    if (!nav.planning) navTopState("search");
    if (since >= 30 && !nav.fix && $("navNote").hidden) navNote("nosignal");
  }
  const age = nav.lastFix ? (now - nav.lastFix) / 1000 : null;
  const lost = !!nav.route && (age === null || age > 4);
  $("navGps").hidden = !lost;
  if (lost) setText("navGps", tr("GPS sucht, {n} s", { n: age === null ? since : Math.round(age) }));
  if (Date.now() - (nav.beat || 0) > 10000) navSave();
}
// no position: one message, one thing to do
function navNote(kind) {
  $("navNoteTitle").textContent = tr(kind === "denied" ? "Standort nicht freigegeben" : "Kein GPS-Signal");
  $("navNoteText").textContent = kind === "denied" ? tr("Erlaube ihn für diese Seite in den Einstellungen des Browsers und versuch es noch einmal.")
    : tr("Seit {n} s keine Position. Unter freiem Himmel geht es schneller.", { n: Math.round((performance.now() - nav.gpsStart) / 1000) });
  $("navNote").hidden = false; $("navTop").hidden = true;
  $("navNoteRetry").focus({ preventScroll: true, focusVisible: false });
}
function navWatch() {
  if (nav.watch) navigator.geolocation.clearWatch(nav.watch);
  nav.watch = navigator.geolocation.watchPosition((p) => { if (nav.on) { if (!$("navNote").hidden) { $("navNote").hidden = true; $("navTop").hidden = false; } onFix(p); } },
    (e) => { if (nav.on && e.code === 1 && !nav.fix) navNote("denied"); }, { enableHighAccuracy: true, maximumAge: 1000 });
  // a position at once where there is none yet: the phone's last known one, up to ten minutes old
  if (!player.pos) navigator.geolocation.getCurrentPosition((p) => { if (nav.on && !nav.route && !nav.planning) navOrigin([p.coords.longitude, p.coords.latitude], 1e9); },
    (e) => { if (nav.on && e.code === 1 && !nav.fix) navNote("denied"); }, { enableHighAccuracy: false, maximumAge: 600000, timeout: 10000 });
}
$("navNoteRetry").addEventListener("click", () => {
  $("navNote").hidden = true; $("navTop").hidden = false;
  nav.gpsStart = performance.now();
  navWatch(); navClock();
});
function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
  voice.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  voice.ctx.resume?.();
  // a short silent sound inside the tap opens the audio path on iOS for everything that follows
  const b = voice.ctx.createBuffer(1, 1, 22050), src = voice.ctx.createBufferSource();
  src.buffer = b; src.connect(voice.ctx.destination); src.start(0);
}
// the GPS gets ready while the route is on screen with "Los": the first precise fix is there before the drive starts
// (a few minutes at most, and only once the position was allowed)
let warm = 0, warmUntil = 0, warmLast = null;
// the map's tiles around where a navigation will start, fetched while the route is looked at (with "Los" on the
// screen): the flight in then finds them in the browser's cache instead of waiting for the network half way down
function navWarmTiles() {
  try {
    if (!bg.tpl || !player.pos || saveData()) return;
    for (const [z, r] of [[14, 1], [13, 0]]) {
      const [cx, cy] = lonLatToTile(z, player.pos[0], player.pos[1]);
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const id = `t${z}/${cx + dx}/${cy + dy}`;
        if (bg.done.has(id)) continue;
        bg.done.add(id);
        fetch(bg.tpl.replace("{z}", z).replace("{x}", cx + dx).replace("{y}", cy + dy), { mode: "cors", credentials: "same-origin" })
          .then((res) => res.arrayBuffer()).then((b) => { bg.bytes += b.byteLength; }).catch(() => bg.done.delete(id));
      }
    }
  } catch { /* the map is still starting */ }
}
function gpsWarm(on) {
  if (on && voice.on && HAS_VOICE) try { voice.ctx ??= new (window.AudioContext || window.webkitAudioContext)(); } catch {}
  if (on && !warm && player.pos && !nav.on) {
    navWarmTiles();
    warmUntil = Date.now() + 3 * 60000;
    warm = navigator.geolocation.watchPosition((p) => {
      if (Date.now() > warmUntil || nav.on) { gpsWarm(false); return; }
      exploredFix(p);
      const q = [p.coords.longitude, p.coords.latitude];
      if (p.coords.accuracy <= 50 && inside(q) && !startPick) { player.pos = q; showPlayer(); warmLast = { at: Date.now(), acc: p.coords.accuracy }; }
    }, () => gpsWarm(false), { enableHighAccuracy: true, maximumAge: 5000 });
  } else if (!on && warm) { navigator.geolocation.clearWatch(warm); warm = 0; }
}
async function startNav() {
  if (!waypoint) return;
  closeTake();
  // (the first navigation on this device: the notice first, the navigation from its "Verstanden")
  if (!navNoticeOk()) { navNotice(() => startNav()); return; }
  if (voice.on) { unlockAudio(); loadVoice(); }
  // (a fix from the GPS getting ready in the last 15 s is precise: no second plan needed)
  const ready = warmLast && Date.now() - warmLast.at < 15000 ? warmLast.acc : 1e9;
  gpsWarm(false);
  nav.profile = navProfile();
  nav.fps = localStorage.getItem("tv-fps") || "30";
  Object.assign(nav, { on: true, route: null, fix: null, anchor: null, trail: [], lastFix: 0, gpsStart: performance.now(), coarse: false, planning: false,
    reroute: null, next: null, done: undefined, off: 0, zoomOff: 0, pinchAt: 0, follow: true, lastReroute: 0 });
  Object.assign(glide, { pos: null, mode: null, s: 0, i: 0, off: [0, 0], zoom: null, pitch: null, camH: null, blend: 0, intro: null, from: map.getCenter().toArray(), cam: null, trimS: -1 });
  voice.said.clear();
  document.body.classList.add("navigating");
  navTilt = true; setBuildings();
  // defer 3D building re-tesselation until after the smooth zoom-in lands so frame 1 stays 60 fps
  whenLanded(() => { if (nav.on) navLook(true); });
  $("navTop").hidden = false; $("navBottom").hidden = false; $("navNote").hidden = true;
  // (the blips' new filter makes the map work all their tiles through again: after the flight in, see whenLanded)
  navKinds = nav.profile === "car" ? ["tanke", "laden"] : nav.profile === "bike" ? [] : null;
  whenLanded(() => { if (nav.on) applyFilters(); });
  // (the address keeps the goal, not the camera: the map's position is not written three times a second while driving)
  hashQuiet(true);
  navMenu(false); navFit(true); document.fonts?.ready.then(() => { if (nav.on) { navFit(true); fitWords($("navStreet"), 16, true); } });
  clearTransit();
  // the district borders go; by car and by bike the blips too, but for fuel and chargers by car (see navKinds)
  for (const id of ["pois-hover", "bezirk-grenze", "player", "player-shadow"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
  navSave();
  navAfter = navAfterFromLink();
  // (the microphone's button joins the bar after the flight in: its module and the bar laid out again)
  whenLanded(() => { if (nav.on) voiceCommands().then(() => wakeWord(true)).catch((err) => console.warn("voice commands", err)); });
  $("navCharge").hidden = nav.profile !== "car" || WORLD;
  if (nav.profile === "car" && (chargeBase() || hashParams().has("weiter") || chargeMod)) whenLanded(() => { if (nav.on) charging().then((m) => m.navStarted(waypoint, afterFromLink())).catch(() => {}); });
  navTopState("search");
  navWatch();
  // where this page already knows your position (the button, the GPS getting ready): the route at once from there
  if (player.pos) navOrigin(player.pos, ready);
  clearInterval(nav.clock); nav.clock = setInterval(navClock, 1000);
  navLoop();
  try { nav.lock = await navigator.wakeLock?.request("screen"); nav.lock?.addEventListener("release", () => { nav.lock = null; }); } catch {}
}
// while navigating the houses stand lower, so the road ahead is not hidden behind them from the camera behind you:
// up to 20 m at a third of their height, rising to their full height at 60 m (towers and landmarks stay as they
// are); and a street's name comes once per long stretch (700 px) instead of every 160, so the street you turn into
// reads once. Set with the tap, together with the houses standing up: the map works their tiles through once for all
const NAV_H = ["coalesce", ["get", "render_height"], 12], NAV_K = ["interpolate", ["linear"], NAV_H, 20, 0.35, 60, 1];
function navLook(on) {
  try {
    if (map.getLayer("haus-3d")) {
      map.setPaintProperty("haus-3d", "fill-extrusion-height", on ? ["*", NAV_H, NAV_K] : NAV_H);
      map.setPaintProperty("haus-3d", "fill-extrusion-base", on ? ["*", ["coalesce", ["get", "render_min_height"], 0], NAV_K] : ["coalesce", ["get", "render_min_height"], 0]);
    }
    if (map.getLayer("sn-strasse")) map.setLayoutProperty("sn-strasse", "symbol-spacing", on ? 700 : ["interpolate", ["linear"], ["zoom"], 17, 160, 18.5, 400]);
  } catch (err) { console.warn("nav look", err); }
}
function stopNav(arrived = false, fromApp = false) {
  if (!nav.on) return;
  nav.on = false;
  // (what waited for the flight in to land is done now, or dropped where it belonged to the navigation)
  if (flightWork.length) afterFlight();
  // (what the voice was still to say, and the sentence it is saying, end with the navigation; at the destination the
  // arrival sentence just queued is still said. In the app the app's queue the same: appNavStop)
  if (!arrived) stopVoice();
  // (ended by hand: a destination kept behind a stop goes too, from the link as well)
  if (!arrived) navSetAfter(null);
  voiceCmd?.close(); wakeWord(false);
  if (!fromApp) appNavStop(arrived);
  chargeMod?.navStopped();
  for (const id of ["pois-hover", "bezirk-grenze", "player", "player-shadow"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible");
  blitzerLayer();
  navKinds = null; applyFilters(); navMenu(false); navViews(false); hashQuiet(false);
  try { nav.lock?.release(); } catch {}
  nav.lock = null;
  cancelAnimationFrame(glide.raf); glide.raf = 0;
  nav.every = 0; glide.intro = null; navTilt = false; navTiles(false); navLook(false);
  if (!following && !riding) followGate(false);
  clearInterval(nav.clock);
  puck.remove(); glide.hidden = true; glide.padTop = null; navEdge(null);
  showPlayer();
  $("navRecenter").hidden = true; $("navGps").hidden = true; $("navNote").hidden = true;
  navigator.geolocation.clearWatch(nav.watch); nav.watch = 0;
  document.body.classList.remove("navigating");
  syncRadar();
  $("navTop").hidden = true; $("navBottom").hidden = true; $("navSpeed").hidden = true;
  if (shareFor?.btn === $("navShare")) closeShare();
  navForget();
  map.easeTo({ pitch: 45, duration: reduceMotion ? 0 : 700, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
}
$("navGo").addEventListener("click", startNav);
// (no argument: the click event would count as "arrived" and leave the voice talking)
$("navEnd").addEventListener("click", () => stopNav());
$("navShare").addEventListener("click", () => { if (nav.on && waypoint) share("nav", $("navShare")); });

/* ---------- a running navigation in the address (#...&navi), so a reload, a phone that dropped the page while
   locked or a shared link brings it back; and in this browser (localStorage) with a heartbeat, so a second window
   that opens a shared navigation asks before it takes over (the other one stops) ---------- */
const TAB = (() => { try { const t = sessionStorage.getItem("tv-tab") || Math.random().toString(36).slice(2); sessionStorage.setItem("tv-tab", t); return t; } catch { return Math.random().toString(36).slice(2); } })();
const navChannel = "BroadcastChannel" in window ? new BroadcastChannel("tv-nav") : null;
navChannel?.addEventListener("message", (e) => { if (e.data?.stop === TAB && nav.on) { stopNav(); flash(tr("Die Navigation läuft jetzt in einem anderen Fenster.")); } });
function navSave() {
  nav.beat = Date.now();
  const p = hashParams(), goal = `${r5(waypoint.pos[0])},${r5(waypoint.pos[1])}`;
  p.set("ziel", goal);
  if (waypoint.name) p.set("zn", waypoint.name); else p.delete("zn");
  if (tripMode !== "auto") p.set("mit", tripMode); else p.delete("mit");
  if (access) p.set("bf", "1"); else p.delete("bf");
  p.set("navi", ""); writeHash(p);
  try { sessionStorage.setItem("tv-nav-here", goal); localStorage.setItem("tv-nav", JSON.stringify({ tab: TAB, goal, name: goalName(), at: Date.now() })); } catch {}
}
function navForget() {
  const p = hashParams(); if (p.has("navi") || p.has("nach")) { p.delete("navi"); p.delete("nach"); p.delete("nn"); writeHash(p); }
  try {
    sessionStorage.removeItem("tv-nav-here");
    if (JSON.parse(localStorage.getItem("tv-nav") || "{}").tab === TAB) localStorage.removeItem("tv-nav");
  } catch {}
}
// a navigation running in another window of this browser (its heartbeat at most 15 minutes old: a window in the
// background beats seldom; a closed one takes its note away)
function navElsewhere() {
  try { const o = JSON.parse(localStorage.getItem("tv-nav") || "null"); return o && o.tab !== TAB && Date.now() - o.at < 15 * 60000 ? o : null; } catch { return null; }
}
// the sheet for a navigation from a link: one tap starts it (the tap lets the page use the position and play sound).
// resume: this window was navigating there before the reload. other: the goal of a navigation already running here
// or in another window, which the tap replaces
let takeOther = null;
let takeTimer = 0;
function openTake({ resume = false, other = null, auto = false, title = goalName(), how = [modeName(), access && tripMode === "fuss" ? tr("Barrierefrei") : ""] } = {}) {
  takeOther = other;
  clearInterval(takeTimer); takeTimer = 0;
  $("navTakeGo").style.removeProperty("--take-left");
  const box = $("navTake");
  box.classList.toggle("is-replace", !!other);
  $("navTakeLabel").textContent = tr(resume ? "Navigation" : "Geteilte Navigation");
  $("navTakeTitle").textContent = tr("nach {goal}", { goal: title });
  $("navTakeHow").replaceChildren(...how.filter(Boolean)
    .map((t) => Object.assign(document.createElement("span"), { textContent: t })));
  $("navTakeText").textContent = other ? tr("Hier läuft schon eine Navigation nach {goal}. Durch diese ersetzen?", { goal: other.name || tr("Ziel") })
    : tr("Die Route beginnt an deinem Standort. Er bleibt auf diesem Gerät.");
  $("navTakeGo").textContent = tr(other ? "Ersetzen" : resume ? "Navigation fortsetzen" : "Navigation starten");
  $("navTakeClose").textContent = tr(other ? "Weiterfahren" : "Nur die Route ansehen");
  box.hidden = false;
  document.body.classList.add("taking");
  fitWords($("navTakeTitle"));
  $("navTakeGo").focus({ preventScroll: true, focusVisible: false });
  // (opened by the app for Siri or another app: it starts by itself after three seconds, the button filling up as it
  // counts; a tap on it starts at once, the other button stops the count)
  if (auto) {
    const go = $("navTakeGo"), t0 = performance.now(), total = 3000;
    const tick = () => {
      const left = Math.max(0, total - (performance.now() - t0));
      go.style.setProperty("--take-left", (left / total).toFixed(3));
      go.textContent = tr("Startet in {n} s", { n: Math.ceil(left / 1000) });
      if (!left) { clearInterval(takeTimer); takeTimer = 0; go.style.removeProperty("--take-left"); go.click(); }
    };
    tick(); takeTimer = setInterval(tick, 100);
  }
}
function closeTake() { clearInterval(takeTimer); takeTimer = 0; $("navTakeGo").style.removeProperty("--take-left"); $("navTake").hidden = true; document.body.classList.remove("taking"); takeOther = null; }
$("navTakeGo").addEventListener("click", () => {
  const other = takeOther;
  if (other?.tab && other.tab !== TAB) navChannel?.postMessage({ stop: other.tab });
  if (other?.here) { const next = other.here; stopNav(); applyNavLink(next); }
  startNav();
});
$("navTakeClose").addEventListener("click", () => {
  const other = takeOther;
  closeTake();
  // (keeping the running navigation here: its goal back in the address)
  if (other?.here && nav.on) navSave();
});
// the goal, the way and step-free from a link's keys, as the planner would have them
function applyNavLink(h) {
  const x = lonLat(h.get("ziel")), mode = h.get("mit") || "auto", bf = h.get("bf") === "1";
  if (!x) return false;
  modeBox.querySelector(`[data-mode="${CSS.escape(mode)}"]:not([hidden])`)?.click();
  if (bf !== access) $("access").click();
  const name = h.get("zn");
  $("goalInput").value = name || "";
  setWaypoint(x, name || null);
  return true;
}
// a navigation link pasted into this window while it navigates: the same question before it replaces the drive
addEventListener("hashchange", () => {
  const h = hashParams();
  if (!h.has("navi") || !lonLat(h.get("ziel"))) return;
  const goal = `${r5(lonLat(h.get("ziel"))[0])},${r5(lonLat(h.get("ziel"))[1])}`;
  if (nav.on && waypoint && goal === `${r5(waypoint.pos[0])},${r5(waypoint.pos[1])}`) return;
  if (nav.on) {
    openTake({ other: { name: goalName(), here: h }, title: h.get("zn") || tr("Ziel"), how: [modeLabel(h.get("mit")), h.get("bf") === "1" && h.get("mit") === "fuss" ? tr("Barrierefrei") : ""] });
    navSave();   // (the running navigation's goal back in the address while the question is open)
    return;
  }
  h.delete("navi"); writeHash(h);
  if (applyNavLink(h)) openTake({ other: navElsewhere() });
});

// a hand on the map (a finger, the mouse button, the wheel in the last moment): the camera waits, so the map's own
// gesture runs as it is and is not cut off by the camera's move in the next frame (a wheel zoom was lost that way,
// also while its easing still runs after the wheel)
const hands = new Set();
let handAt = 0;
{
  const box = map.getCanvasContainer(), up = (e) => { if (hands.delete(e.pointerId)) handAt = performance.now(); };
  box.addEventListener("pointerdown", (e) => { hands.add(e.pointerId); handAt = performance.now(); }, true);
  addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
  box.addEventListener("wheel", () => { handAt = performance.now(); }, { capture: true, passive: true });
}
const handsOn = () => hands.size > 0 || performance.now() - handAt < 350 || performance.now() - nav.pinchAt < 250 || map.isZooming();
/* ---------- navigation on a phone: you can look around, one tap brings you back. A drag, a turn or a tilt by hand
   lets the camera go (the camera's own moves have no original event); a pinch or the wheel only changes how close it
   follows (a pinch turns a little too, which is not a turn while the fingers zoom) ---------- */
for (const ev of ["dragstart", "rotatestart", "pitchstart"]) map.on(ev, (e) => {
  if (!nav.on || !e.originalEvent || !nav.follow) return;
  if (ev !== "dragstart" && performance.now() - nav.pinchAt < 400) return;
  nav.follow = false; $("navRecenter").hidden = false;
});
map.on("zoom", (e) => {
  if (!nav.on || !e.originalEvent) return;
  nav.pinchAt = performance.now(); glide.zoom = map.getZoom();
  nav.zoomOff = Math.max(-4, Math.min(3, map.getZoom() - navZoom()));
});
$("navRecenter").addEventListener("click", () => {
  nav.follow = true; $("navRecenter").hidden = true;
  Object.assign(glide, { blend: 0, from: map.getCenter().toArray(), zoom: map.getZoom(), pitch: map.getPitch(), camH: map.getBearing(), cam: null });
});
/* ---------- the camera's views while navigating (Bogen "tiny vienna", page Navigation, "Ansichten"): 3D behind you as
   before, closer and steeper, from above turned the way you go or with north up, the whole way still to go, or
   automatic (further out on a long straight, closer before the next turn). A view only sets the targets the camera
   already glides to in every frame (navFrame): no flight of its own, the same jumpTo as always. Kept in this browser ---------- */
const NAV_VIEWS = [
  ["auto", "Automatisch", '<path d="M7 5h10l5 14H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.2 16l2.8-7 2.8 7M10.2 13.6h3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'],
  ["3d", "3D folgen", '<path d="M7 5h10l5 14H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9.5l3 6.5-3-1.6-3 1.6z" fill="currentColor"/>'],
  ["nah", "Nah", '<path d="M9.5 4h5L22 20H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9l4 9-4-2.2L8 18z" fill="currentColor"/>'],
  ["2d", "2D in Fahrtrichtung", '<rect x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7l4 10-4-2.2L8 17z" fill="currentColor"/>'],
  ["nord", "2D Norden oben", '<rect x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 10.5V5.5l4 5v-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.6 12.6l1.6 6.2-3.3-1.4-2.8 2.2z" fill="currentColor"/>'],
  ["route", "Ganze Route", '<rect x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 18v-5h6V8h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16.5" cy="7.5" r="2" fill="currentColor"/>'],
];
const navView = { v: NAV_VIEWS.some(([k]) => k === localStorage.getItem("tv-navview")) ? localStorage.getItem("tv-navview") : "3d", fit: null, fitOf: null, fitS: 0, fitAt: 0, t: 0 };
// what a view asks of the camera: zoom steps from the one for this speed (dz), tilt, north up, and how much lower on
// the screen the dot sits (lift: px more padding at the top)
const navLift = () => (navLift.v ??= Math.max(0, Math.min(innerWidth <= 640 ? 220 : 160, innerHeight - navPad().top - navPad().bottom - 200)));
addEventListener("resize", () => { navLift.v = null; });
function viewAim() {
  const v = navView.v;
  if (v === "nah") return { dz: 1, pitch: 62, north: false, lift: navLift() };
  if (v === "2d") return { dz: -0.5, pitch: 0, north: false, lift: 0 };
  if (v === "nord" || v === "route") return { dz: -0.5, pitch: 0, north: true, lift: 0 };
  if (v === "auto") {
    // the way to the next turn: far (a long straight) up to 1.2 steps further out and flatter, near it 0.6 closer and
    // steeper; smoothly in between, so the zoom never swings a whole step back and forth (and the tiles with it)
    const s = glide.mode === "route" ? glide.s : nav.done ?? 0, d = (nav.next ? nav.next.at : nav.cum?.[nav.cum.length - 1] ?? 1e9) - s;
    const [near, far] = nav.profile === "car" ? [180, 1000] : nav.profile === "bike" ? [70, 400] : [35, 200];
    const t = Math.max(0, Math.min(1, (d - near) / (far - near)));
    return { dz: 0.6 - 1.8 * t, pitch: 60 - 15 * t, north: false, lift: 0 };
  }
  return { dz: 0, pitch: 58, north: false, lift: 0 };
}
// the whole way still to go, between the bars: worked out again every 200 m of it (at most every 2 s), not in every
// frame; the camera glides to a new frame (the centre over 0.9 s, the zoom as always)
function routeFit() {
  if (!nav.route || !glide.pos || nav.cum?.length !== nav.route.line.length) return navView.fitOf === nav.route ? navView.fit : null;
  if (navView.fitOf !== nav.route) navView.fit = null;
  const s = glide.mode === "route" ? glide.s : nav.done ?? 0, now = performance.now();
  if (navView.fit && (Math.abs(s - navView.fitS) < 200 || now - navView.fitAt < 2000)) return navView.fit;
  const L = nav.route.line, from = routeAt(s, glide.i).i + 1, rad = Math.PI / 180;
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (let i = from - 1; i < L.length; i++) {
    const q = i < from ? glide.pos : L[i], x = (q[0] + 180) / 360, y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (q[1] * rad) / 2)) / (2 * Math.PI);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const cv = map.getCanvas(), pad = navPad(), m = 36;
  const w = Math.max(80, cv.clientWidth - 2 * m), h = Math.max(80, cv.clientHeight - pad.top - pad.bottom - 2 * m);
  const z = Math.log2(Math.min(w / Math.max(1e-9, (x1 - x0) * 512), h / Math.max(1e-9, (y1 - y0) * 512)));
  const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
  const had = navView.fit;
  navView.fit = { c: [xm * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * ym))) / rad], z: Math.max(3, Math.min(17.5, z)) };
  navView.fitS = s; navView.fitAt = now; navView.fitOf = nav.route;
  // (a pinch in this view holds until the next frame of the route)
  if (had) { nav.zoomOff = 0; if (glide.blend >= 1 && glide.cam) Object.assign(glide, { blend: 0, intro: null }); }
  return navView.fit;
}
// the button over the bar's right end (the speed is on its left), its list above it, and the chosen view's name
// beside it for a moment
const navViewBtn = document.createElement("button"), navViewMenu = document.createElement("div"), navViewName = document.createElement("span");
navViewBtn.type = "button"; navViewBtn.className = "nav-view"; navViewBtn.setAttribute("aria-haspopup", "menu"); navViewBtn.setAttribute("aria-expanded", "false");
navViewMenu.className = "nav-views"; navViewMenu.setAttribute("role", "menu"); navViewMenu.hidden = true;
navViewMenu.innerHTML = `<span class="nav-views-head"></span>` + NAV_VIEWS.map(([k, , icon]) => `<button type="button" role="menuitemradio" data-view="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span></span></button>`).join("");
navViewMenu.querySelector(".nav-views-head").textContent = tr("Ansicht");
navViewMenu.setAttribute("aria-label", tr("Ansicht"));
for (const b of navViewMenu.querySelectorAll("[data-view]")) b.querySelector("span").textContent = tr(NAV_VIEWS.find(([k]) => k === b.dataset.view)[1]);
navViewName.className = "nav-view-name"; navViewName.setAttribute("role", "status"); navViewName.hidden = true;
$("navBottom").append(navViewBtn, navViewMenu, navViewName);
function showNavView() {
  const [, name, icon] = NAV_VIEWS.find(([k]) => k === navView.v);
  navViewBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  navViewBtn.setAttribute("aria-label", `${tr("Ansicht")}: ${tr(name)}`); navViewBtn.title = tr(name);
  for (const b of navViewMenu.querySelectorAll("[data-view]")) b.setAttribute("aria-checked", String(b.dataset.view === navView.v));
}
function navViews(open) {
  navViewMenu.hidden = !open; navViewBtn.setAttribute("aria-expanded", String(open));
  $("navBottom").classList.toggle("views-open", open);
  if (!open) return;
  navMenu(false);
  // (as tall as the screen has room for over the button, the rest scrolls: a phone turned sideways, large text)
  navViewMenu.style.maxHeight = "";
  const r = navViewMenu.getBoundingClientRect(), scale = r.height / (navViewMenu.offsetHeight || 1) || 1;
  if (r.top < 8) navViewMenu.style.maxHeight = Math.floor((r.bottom - 8) / scale) + "px";
  const cur = navViewMenu.querySelector('[aria-checked="true"]') || navViewMenu.querySelector("button");
  cur?.focus({ preventScroll: true }); cur?.scrollIntoView({ block: "nearest" });
}
function setNavView(v) {
  navView.v = v; navView.fit = null;
  try { localStorage.setItem("tv-navview", v); } catch {}
  showNavView();
  // a pinch's own zoom belonged to the old view; the camera glides on from where it is (and back onto you, if you
  // had been looking around)
  nav.zoomOff = 0;
  if (nav.on) {
    nav.follow = true; $("navRecenter").hidden = true;
    Object.assign(glide, { blend: 0, intro: null, from: map.getCenter().toArray(), zoom: map.getZoom(), pitch: map.getPitch(), camH: map.getBearing(), cam: null });
  }
  navViewName.textContent = tr(NAV_VIEWS.find(([k]) => k === v)[1]); navViewName.hidden = false;
  clearTimeout(navView.t); navView.t = setTimeout(() => { navViewName.hidden = true; }, 1500);
}
showNavView();
navViewBtn.addEventListener("click", () => navViews(navViewMenu.hidden));
navViewMenu.addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (!b) return; navViews(false); setNavView(b.dataset.view); navViewBtn.focus({ preventScroll: true }); });
// (it closes with a tap beside it or Escape, as "Mehr" does; the arrow keys walk the list. A tap beside it lands on the
// bar's catcher, app.css .nav-bottom.views-open::after, and never reaches the map)
addEventListener("pointerdown", (e) => { if (!navViewMenu.hidden && !$("navBottom").contains(e.target)) navViews(false); }, true);
$("navBottom").addEventListener("click", (e) => { if (!navViewMenu.hidden && !navViewMenu.contains(e.target) && !navViewBtn.contains(e.target)) navViews(false); });
addEventListener("keydown", (e) => {
  if (navViewMenu.hidden) return;
  if (e.key === "Escape") { e.stopImmediatePropagation(); navViews(false); navViewBtn.focus(); return; }
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const list = [...navViewMenu.querySelectorAll("[data-view]")], i = list.indexOf(document.activeElement);
  e.preventDefault(); list[(i + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length].focus();
}, true);
document.addEventListener("visibilitychange", async () => {
  if (!nav.on || document.hidden) return;
  navLoop();
  if (!nav.lastFix || performance.now() - nav.lastFix > 5000) navWatch();
  if (!nav.lock) { try { nav.lock = await navigator.wakeLock?.request("screen"); nav.lock?.addEventListener("release", () => { nav.lock = null; }); } catch {} }
});
// every sound quiet as soon as the page goes to the background, and shut on leaving it: the cabin's context does this
// itself, the voice's and the sirens' did not (an iPhone kept speaking with the app swiped away or hanging)
const allAudio = () => [voice.ctx, sirenState.ctx, flying?.cabin?.ctx].filter((c) => c && c.state !== "closed");
document.addEventListener("visibilitychange", () => {
  for (const c of allAudio()) (document.hidden ? c.suspend() : c.resume())?.catch?.(() => {});
  if (document.hidden) try { speechSynthesis?.cancel(); radioState.el?.pause(); clearTimeout(radioState.timer); } catch {}
});
// (back on the page after the phone was locked: iOS keeps the audio "interrupted" or suspended and lets it start again only
// inside a touch, so the resume above may be refused. The first touch back on the page resumes every context that is not
// running; without it the voice, the sirens and the cabin stayed silent until a reload)
for (const ev of ["pointerdown", "touchend", "keydown"]) addEventListener(ev, () => {
  if (document.hidden) return;
  for (const c of allAudio()) if (c.state !== "running") c.resume()?.catch?.(() => {});
}, { capture: true, passive: true });
// (e.persisted: the page goes into the browser's back/forward cache and may come back as it is, with back: the cabin's
// sound is only put to sleep then, as by visibilitychange, and wakes with the first touch)
addEventListener("pagehide", (e) => {
  try { flying?.dep?.stop(); if (!e.persisted) flying?.cabin?.close(); } catch {}
  for (const c of allAudio()) c.suspend?.()?.catch?.(() => {});
  try { speechSynthesis?.cancel(); radioState.el?.pause(); clearTimeout(radioState.timer); } catch {}
});
// (a closed window: no other one asks about it; a reload brings it back from the address. Back from the back/forward
// cache with its navigation still on, it says so again)
addEventListener("pagehide", () => { if (nav.on) try { if (JSON.parse(localStorage.getItem("tv-nav") || "{}").tab === TAB) localStorage.removeItem("tv-nav"); } catch {} });
addEventListener("pageshow", (e) => { if (e.persisted && nav.on && waypoint) try { navSave(); } catch {} });

/* ---------- start and goal from the map: a button, and right click or a long press ---------- */
$("startPick").addEventListener("click", () => { pickingStart = true; map.getCanvas().style.cursor = "crosshair"; flash(tr("Tipp auf die Karte, wo du losgehst.")); });
// the menu names the address there first (see addressAt below): a click on it copies it, and a start or goal set from
// the menu takes it as its name
let ctxAt = null, ctxSeq = 0, ctxFound = null, ctxLookup = null;
function openCtx(point, lngLat) {
  if (flying) return;
  ctxAt = [lngLat.lng, lngLat.lat];
  const m = $("ctx"), seq = ++ctxSeq, withAddress = map.getZoom() >= ADDR_ZOOM;
  ctxFound = null;
  ctxLookup = withAddress ? addressAt(point, lngLat).catch(() => null) : null;
  m.classList.toggle("with-addr", withAddress);
  // (while navigating: the spot as a stop on the way; a start makes no sense then)
  $("ctxStop").hidden = !nav.on; $("ctxStart").hidden = nav.on;
  $("ctxAddr").hidden = !withAddress;
  showCtxAddress(undefined);
  ctxLookup?.then((a) => { if (seq !== ctxSeq) return; ctxFound = a; showCtxAddress(a); });
  m.hidden = false;
  // the whole menu on screen: clear of the side edges, and higher up where there is no room below the point
  const half = m.offsetWidth / 2 + 8;
  m.style.left = Math.min(Math.max(point.x, half), innerWidth - half) + "px";
  m.style.top = Math.max(8, Math.min(point.y, innerHeight - m.offsetHeight - 24)) + "px";
}
// the address row: undefined while it is looked up, null when there is none, else { line1, line2, name }
function showCtxAddress(a) {
  const b = $("ctxAddr");
  delete b.dataset.done;
  b.disabled = !a;
  $("ctxLine1").textContent = a ? a.line1 : a === null ? tr("Keine Adresse hier") : tr("Adresse wird gesucht");
  $("ctxLine2").textContent = a?.line2 || "";
  b.title = a ? a.name : "";
  b.setAttribute("aria-label", a ? `${tr("Adresse kopieren")}: ${a.name}` : $("ctxLine1").textContent);
}
$("ctxAddr").addEventListener("click", async () => {
  const a = ctxFound, b = $("ctxAddr");
  if (!a) return;
  try { await navigator.clipboard.writeText(a.name); } catch { return; }
  b.dataset.done = "true";
  setTimeout(() => { if (ctxFound === a) delete b.dataset.done; }, 1600);
});
const closeCtx = () => { $("ctx").hidden = true; };
// long press on touch screens: the map itself reports one as a contextmenu after half a second, the timer is for
// browsers where it does not; either opens the menu once
let pressT = 0, pressAt = null, pressing = false, pressOpened = false, pressEnd = 0;
// (the browser's own long-press contextmenu after ours opened the menu: not a second time)
map.on("contextmenu", (e) => { e.preventDefault(); if ((pressing && pressOpened) || pressRelease()) return; clearTimeout(pressT); pressOpened = pressing; openCtx(e.point, e.lngLat); });
map.on("touchstart", (e) => {
  if (e.points?.length !== 1) return;
  pressAt = e.point; pressing = true; pressOpened = false;
  clearTimeout(pressT);
  pressT = setTimeout(() => { pressOpened = true; openCtx(e.point, e.lngLat); }, 550);
});
map.on("touchmove", (e) => { if (pressAt && Math.hypot(e.point.x - pressAt.x, e.point.y - pressAt.y) > 10) clearTimeout(pressT); });
map.on("touchend", () => { clearTimeout(pressT); pressing = false; if (pressOpened) pressEnd = performance.now(); pressOpened = false; });
// the click some browsers send when the finger lifts after a long press: it neither closes the menu the press opened
// nor counts as a tap on the map
function pressRelease() { return performance.now() - pressEnd < 400; }
map.on("movestart", closeCtx);
map.on("click", () => { if (!$("ctx").hidden && !pressRelease()) setTimeout(closeCtx, 0); });
addEventListener("keydown", (e) => { if (e.key === "Escape") closeCtx(); });
// a start or goal from the menu is named by its address; one still on its way renames the point when it comes, if
// that point is still the start or the goal
$("ctxStart").addEventListener("click", () => {
  closeCtx();
  const at = ctxAt, found = ctxFound;
  setStart(at, found?.name || tr("Punkt auf der Karte"));
  if (!found) ctxLookup?.then((a) => { if (a && startPick?.pos === at) { startPick.name = a.name; setStartField(a.name); startToLink(); } });
});
$("ctxStop").addEventListener("click", async () => {
  closeCtx();
  const at = ctxAt, found = ctxFound || (await ctxLookup?.catch(() => null)), name = found?.name || tr("Punkt auf der Karte");
  const goal = await navAddStop(at, name);
  if (goal) flash(tr("Stopp: {name}. Danach weiter nach {goal}.", { name, goal }));
});
$("ctxGoal").addEventListener("click", () => {
  closeCtx();
  const at = ctxAt, found = ctxFound;
  setWaypoint(at, found?.name || null);
  if (!found) ctxLookup?.then((a) => {
    if (!a || waypoint?.pos !== at) return;
    waypoint.name = a.name;
    linkParam("zn", a.name);
    wpEl.querySelector(".wp-name").textContent = a.name;
    setGoalField(a.name);
  });
});

/* ---------- the address at a point, for the menu above. In Austria from the address register's own files
   (scripts/addresses.py): static files, so a lookup never reaches the Worker and its daily limit of requests.
   Elsewhere one question to the Worker (/api/reverse), and only from street level. A house number is named for the
   house clicked or the nearest address within 40 m; farther away only the street from the map's own data, or
   nothing, rather than another house's number ---------- */
const ADDR_ZOOM = 14;          // farther out a click is too coarse for a house number: the menu names none
const ADDR_ZOOM_ASK = 15;      // outside Austria each lookup costs a request to the Worker: from closer in only
const ADDR_REACH = 40;         // metres from the spot to the nearest address
const ADDR_WALL = 15;          // metres from a clicked house's walls to its own address point
let adrIndex = null;
const adrCells = new Map();    // cell -> promise of its points
function adrLoadIndex() {
  // (an instance built without the files answers "not there" once and gets street names only; a lost connection is
  // asked again with the next click)
  return adrIndex ??= fetch(`/data/at/a/index.json?v=${DV}`).then((r) => (r.ok ? r.json() : null))
    .then((j) => j && { split: new Set(j.split), cells: new Set(j.cells) }).catch(() => { adrIndex = null; return null; });
}
// the file that holds a point, as scripts/addresses.py cuts them: 0.1 degrees, quartered where many houses stand.
// Only cells listed in the index are asked for
function adrCell(idx, [lon, lat]) {
  const C = 100000, x = lon * 1e6, y = lat * 1e6;
  let x0 = Math.floor(x / C) * C, y0 = Math.floor(y / C) * C, size = C, key = `${x0 / C}_${y0 / C}`, first = true;
  while (idx.split.has(key)) {
    size /= 2;
    const qx = x >= x0 + size ? 1 : 0, qy = y >= y0 + size ? 1 : 0;
    x0 += qx * size; y0 += qy * size;
    key += (first ? "_" : "") + (qx + 2 * qy);
    first = false;
  }
  return idx.cells.has(key) ? key : null;
}
function adrLoad(key) {
  if (!adrCells.has(key)) {
    adrCells.set(key, fetch(`/data/at/a/${key}.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) return null;
      // flat lists for a quick search: each point's position, street, place and number
      const n = d.a.reduce((sum, g) => sum + g[2].length, 0);
      const x = new Float64Array(n), y = new Float64Array(n), s = new Uint32Array(n), p = new Uint32Array(n), nr = new Array(n);
      let i = 0;
      for (const [si, pi, nrs, c] of d.a) {
        let px = 0, py = 0;
        for (let j = 0; j < nrs.length; j++, i++) {
          px = j ? px + c[2 * j] : c[0]; py = j ? py + c[2 * j + 1] : c[1];
          x[i] = px / 1e6; y[i] = py / 1e6; s[i] = si; p[i] = pi; nr[i] = nrs[j];
        }
      }
      return { streets: d.s, places: d.p, x, y, s, p, nr, n };
    }).catch(() => { adrCells.delete(key); return null; }));
    // a few dozen cells at most stay in memory
    if (adrCells.size > 24) adrCells.delete(adrCells.keys().next().value);
  }
  return adrCells.get(key);
}
// a house's footprint as its outer rings; the middle of a ring
const outerRings = (g) => (g?.type === "Polygon" ? [g.coordinates[0]] : g?.type === "MultiPolygon" ? g.coordinates.map((p) => p[0]) : []);
function ringMiddle(r) {
  const n = r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.length - 1 : r.length;
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; }
  return [x / n, y / n];
}
// the house under the pointer, as its footprint. In a tilted view the pointer's spot on the ground lies behind the
// house it points at; the house itself comes from what is drawn there. A church model or a part of Wien's building
// model is one piece of a house: the map tiles' footprint around it stands for the whole house, whose address may be
// at its other end
function houseAt(point) {
  const layers = ["haus-wien", "kirchen", "haus-3d", "haus"].filter((id) => map.getLayer(id));
  const f = layers.length ? map.queryRenderedFeatures(point, { layers })[0] : null;
  let rings = outerRings(f?.geometry);
  if (!rings.length) return null;
  if (f.layer.id === "kirchen" || f.layer.id === "haus-wien") {
    const mid = ringMiddle(rings[0]);
    // (the churches' own footprints in the tiles are few; the hidden ones of the building model, all of them)
    const filter = f.layer.id === "kirchen" && churches.hide.length ? ["match", ["id"], churches.hide, true, false] : undefined;
    const whole = map.querySourceFeatures("omt", { sourceLayer: "building", filter }).find((t) => outerRings(t.geometry).some((r) => inRing(mid, r)));
    if (whole) rings = outerRings(whole.geometry);
  }
  return rings;
}
// distance in metres from a point to the nearest wall of a footprint (both in metres), 0 inside it
function wallDistance(x, y, rings) {
  let d = Infinity;
  for (const r of rings) {
    if (inRing([x, y], r)) return 0;
    for (let i = 1; i < r.length; i++) {
      const [ax, ay] = r[i - 1], [bx, by] = r[i], dx = bx - ax, dy = by - ay;
      const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
  }
  return d;
}
// the address for a click. On a house: an address point inside it (the one nearest the pointer on screen, for a
// house with several doors), else the one nearest its walls within 15 m, else the nearest within 40 m of its middle.
// Not on a house: the nearest within 40 m of the spot. Returns [cell, index] or null
function pickAddress(packs, point, here, rings) {
  const ref = rings ? ringMiddle(rings[0]) : here;
  const kx = 111320 * Math.cos(ref[1] * Math.PI / 180), ky = 110540;
  const rs = rings ? rings.map((r) => r.map(([lon, lat]) => [(lon - ref[0]) * kx, (lat - ref[1]) * ky])) : [];
  // only points in a box around the house or the spot are looked at closely
  let w = -ADDR_REACH, e = ADDR_REACH, s = -ADDR_REACH, n = ADDR_REACH;
  for (const r of rs) for (const [x, y] of r) { w = Math.min(w, x - ADDR_WALL); e = Math.max(e, x + ADDR_WALL); s = Math.min(s, y - ADDR_WALL); n = Math.max(n, y + ADDR_WALL); }
  let best = null, bestRank = 3, bestD = Infinity;
  for (const pk of packs) {
    if (!pk) continue;
    for (let i = 0; i < pk.n; i++) {
      const x = (pk.x[i] - ref[0]) * kx, y = (pk.y[i] - ref[1]) * ky;
      if (x < w || x > e || y < s || y > n) continue;
      let rank = 2, d = Math.hypot(x, y);
      if (rs.length) {
        const wall = wallDistance(x, y, rs);
        if (wall === 0) { const q = map.project([pk.x[i], pk.y[i]]); rank = 0; d = Math.hypot(q.x - point.x, q.y - point.y); }
        else if (wall <= ADDR_WALL) { rank = 1; d = wall; }
      }
      if (rank === 2 && d > ADDR_REACH) continue;
      if (rank < bestRank || (rank === bestRank && d < bestD)) { best = [pk, i]; bestRank = rank; bestD = d; }
    }
  }
  return best;
}
// the street under a point on screen, from the map's own data (the tiles' street names): the nearest line within reach
function streetAt(point) {
  if (!map.getLayer("names") || map.getZoom() < 13) return "";
  const r = 24, segment = (p, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };
  let best = "", bestD = Infinity;
  for (const f of map.queryRenderedFeatures([[point.x - r, point.y - r], [point.x + r, point.y + r]], { layers: ["names"] })) {
    const name = f.properties.name, g = f.geometry;
    if (!name) continue;
    for (const line of g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []) {
      let prev = null;
      for (const c of line) {
        const q = map.project(c);
        if (prev) { const d = segment(point, prev, q); if (d < bestD) { bestD = d; best = name; } }
        prev = q;
      }
    }
  }
  return best;
}
// "Stephansplatz 1" and "1010 Wien"; where the number comes first ("10 Downing Street") and the postcode last
const NUMBER_FIRST = new Set(["US", "CA", "GB", "IE", "FR", "AU", "NZ"]), POSTCODE_LAST = new Set(["US", "CA", "GB", "IE"]);
function addressText(street, nr, place, cc = "AT") {
  const line1 = nr === "" || nr == null ? street : NUMBER_FIRST.has(cc) ? `${nr} ${street}` : `${street} ${nr}`;
  return { line1, line2: place, name: [line1, place].filter(Boolean).join(", ") };
}
async function addressAt(point, lngLat) {
  const here = [lngLat.lng, lngLat.lat], rings = houseAt(point);
  // a house clicked counts with its middle, not with the ground behind it in a tilted view
  const at = rings ? ringMiddle(rings[0]) : here, onScreen = rings ? map.project(at) : point;
  const idx = await adrLoadIndex();
  const austria = AT_RING ? inRing(at, AT_RING) : !!(idx && adrCell(idx, at));
  // (an instance without the register's files, such as the portable app built from git, asks the Worker like abroad)
  if (austria && idx) {
    // never the Worker here
    const keys = idx ? new Set([at, ...(rings ? rings.flat() : [])].map((p) => adrCell(idx, p)).filter(Boolean)) : new Set();
    const packs = await Promise.all([...keys].map(adrLoad));
    const hit = pickAddress(packs, point, here, rings);
    if (hit) { const [pk, i] = hit; return addressText(pk.streets[pk.s[i]], pk.nr[i], pk.places[pk.p[i]]); }
    const street = streetAt(onScreen);
    if (!street) return null;
    // the street with the place of the register's nearest address on it (a few hundred metres at most)
    let place = "", pd = 300;
    for (const pk of packs) for (let i = 0; pk && i < pk.n; i++) {
      if (pk.streets[pk.s[i]] !== street) continue;
      const d = Math.hypot((pk.x[i] - at[0]) * 74000, (pk.y[i] - at[1]) * 111000);
      if (d < pd) { pd = d; place = pk.places[pk.p[i]]; }
    }
    return addressText(street, "", place);
  }
  const street = streetAt(onScreen);
  if (map.getZoom() < ADDR_ZOOM_ASK) return street ? addressText(street, "", "") : null;
  const r = await api(`/api/reverse?lon=${at[0].toFixed(5)}&lat=${at[1].toFixed(5)}${SCOPE}`, 3600000).catch(() => null);
  const a = r?.ok ? await r.json().catch(() => ({})) : {};
  const cc = (a.cc || "").toUpperCase(), place = POSTCODE_LAST.has(cc) ? [a.place, a.postcode].filter(Boolean).join(" ") : [a.postcode, a.place].filter(Boolean).join(" ");
  if (a.nr && a.street) return addressText(a.street, a.nr, place, cc);
  return street || a.street ? addressText(street || a.street, "", place, cc) : null;
}

/* ---------- spoken directions, with a speech model running in the page ----------
   German: tiny-voca-de (github.com/marselnenaj/tiny-voca-de, model about 20 MB, and its Vocos post-filter, 16.5 MB, tts/vocos.mjs). English: tiny-voca-english by
   oddadmix (huggingface.co/oddadmix/tiny-voca-english, trained on tiny-voca by n4ze3m, 8 MB, plain JavaScript). Turkish, Polish, Croatian, Bosnian and Serbian: Piper-format VITS voices
   (tts/vits.mjs, see docs/voices.md), their sentences from /i18n/<lang>.json "voice" (voiceText, voiceCount). Loaded when a navigation starts, then cached. No other voice: until it is ready, the
   navigation shows "Stimme lädt" and keeps the latest announcement to say once it can. */
const voice = { on: localStorage.getItem("tv-voice") !== "off", chime: localStorage.getItem("tv-chime") !== "off", said: new Set(), engine: null, loading: null, ctx: null, src: null, queue: [], busy: false };
function loadVoice() {
  if (voice.loading) return voice.loading;
  $("navVoice").dataset.state = "loading";
  // (the voices of tts/vits.mjs take the language from their address: the worker calls load() without arguments)
  // (?de=0 outside Austria: no German voice for the names there. On the world page that is where the navigation
  // starts, as the world page reaches Austria too)
  const here = player.pos || [map.getCenter().lng, map.getCenter().lat], de0 = WORLD && !inAustria(here) ? "&de=0" : "";
  const t0 = performance.now();
  voice.loading = voiceEngine(new URL(LANG === "de" ? `/tts/voca.mjs?v=${DV}` : LANG === "en" ? `/tts/en.mjs?v=${DV}${de0}` : `/tts/vits.mjs?v=${DV}&lang=${encodeURIComponent(LANG)}${de0}`, location.href).href).then((e) => {
    voice.engine = e; voice.failed = false; $("navVoice").dataset.state = "ready";
    if (APP) console.info(`voice ready in ${Math.round(performance.now() - t0)} ms`);
    playQueue();
  }).catch((err) => {
    voice.loading = null; voice.failed = true; $("navVoice").dataset.state = "error";
    if (APP) { console.warn("voice did not load", err?.message || err); playQueue(); }
  });
  return voice.loading;
}
// the voice runs in a worker (tts/worker.mjs), so making a sentence never holds up the map; where a worker cannot
// load it (an old browser), on the page as before
function voiceEngine(url) {
  let w = null;
  const engine = new Promise((ok, fail) => {
    const here = () => import(url).then((m) => m.load()).then(ok, fail);
    try { w = new Worker(`/tts/worker.mjs?v=${DV}`, { type: "module" }); } catch { here(); return; }
    const waiting = new Map();
    let n = 0;
    w.onmessage = ({ data }) => {
      // (a sentence that never comes back, the worker gone, is given up after 20 s, so the queue goes on)
      if (data.type === "ready") ok({ synthesize: (text, speaker = 0, pick) => new Promise((res, rej) => { const id = ++n; waiting.set(id, [res, rej]); w.postMessage({ type: "say", id, text, speaker, pick }); setTimeout(() => { if (waiting.delete(id)) rej(new Error("voice timeout")); }, 20000); }) });
      else if (data.type === "error") { w.terminate(); w = null; here(); }
      else if (data.type === "audio") { const [res, rej] = waiting.get(data.id) || []; waiting.delete(data.id); data.error ? rej?.(new Error(data.error)) : res?.({ audio: data.audio, rate: data.rate }); }
    };
    w.onerror = () => { w.terminate(); w = null; here(); };
    w.postMessage({ type: "load", url });
  });
  // (a voice that has not come in two minutes, the model about 37 MB on a slow line or its download stalled, is given
  // up: the button says so, a tap on it tries again, see loadVoice)
  let t = 0;
  const late = new Promise((_, no) => { t = setTimeout(() => { w?.terminate(); no(new Error("voice timeout")); }, 120000); });
  return Promise.race([engine, late]).finally(() => clearTimeout(t));
}
// announcements are said one after another: a new one waits for the sentence before it to finish, so "Route gestartet"
// is not cut off by the first turn. One that waited too long is skipped, unless it is the last one there is.
function speak(text, force, cue = false, done = null) {
  if (!voice.on || !HAS_VOICE) return;
  if (!force && voice.said.has(text)) return;
  voice.said.add(text);
  // (in the app the app says it, in turn with its own announcements, also with the screen locked: the page renders
  // the sentence with its voice when it has it, else the phone speaks the text; see playQueue)
  // the audio is unlocked inside the tap that starts a navigation (iOS plays nothing otherwise)
  try { voice.ctx ??= new AudioContext(); if (voice.ctx.state === "suspended") voice.ctx.resume(); } catch {}
  // (done: told when the sentence is over, or was dropped; set here, as the queue may take the sentence at once)
  voice.queue.push({ text, t: Date.now(), chime: cue, done });
  if (!voice.engine && !appSystemVoice()) { loadVoice(); return; }
  playQueue();
}
// a sentence said, and a promise for when it has been (the voice commands open the microphone only then); false when
// the voice is off or the sentence was dropped
function speakThen(text, cue = false) {
  if (!voice.on || !HAS_VOICE || !text) return Promise.resolve(false);
  return new Promise((res) => { speak(text, true, cue, res); setTimeout(() => res(false), 20000); });
}
// resolves once the voice is not speaking (a sentence that was playing when a command began is not cut off, and the
// microphone does not open into it); at most 8 s
function voiceQuiet() {
  return new Promise((res) => { const t0 = Date.now(), tick = () => (!voiceSounding() || Date.now() - t0 > 8000 ? res() : setTimeout(tick, 80)); tick(); });
}
const voiceSounding = () => !!voice.playing || Date.now() < (voice.until || 0);
// (how loud the voice is: three steps, kept in this browser; the samples are scaled, so the app's player follows)
const VOLS = [0.3, 0.6, 1];
voice.vol = VOLS.includes(Number(localStorage.getItem("tv-vol"))) ? Number(localStorage.getItem("tv-vol")) : 1;
function voiceVolume(step) {
  const i = VOLS.indexOf(voice.vol), k = Math.max(0, Math.min(VOLS.length - 1, i + step));
  voice.vol = VOLS[k];
  try { localStorage.setItem("tv-vol", String(voice.vol)); } catch {}
  return k !== i;
}
const quieted = (audio) => (voice.vol < 1 ? Float32Array.from(audio, (x) => x * voice.vol) : audio);
// (while the microphone of a voice command is open the voice waits: what it has to say comes right after)
function voiceHold(on) { voice.hold = !!on; if (!on) playQueue(); }
// (the map's own voice is speaking, or the app is saying a sentence: the wake word does not listen to it)
const voiceTalking = () => (voice.busy && !voice.hold) || voiceSounding();
// the cue before a turn: two bell notes a fourth apart (E6, A6), each a sine with a little of its overtones, struck and
// fading fast; made once per audio context as a plain buffer
let chimeBuf = null;
function chime(ctx) {
  if (chimeBuf?.sampleRate === ctx.sampleRate) return chimeBuf;
  const rate = ctx.sampleRate, len = Math.round(rate * 0.62), d = new Float32Array(len);
  for (const [f, t0] of [[1318.5, 0], [1760, 0.13]]) {
    const i0 = Math.round(t0 * rate);
    for (let i = i0; i < len; i++) {
      const t = (i - i0) / rate, env = Math.min(1, t / 0.004) * Math.exp(-t / 0.11);
      d[i] += 0.3 * env * (Math.sin(2 * Math.PI * f * t) + 0.22 * Math.sin(4 * Math.PI * f * t) + 0.08 * Math.sin(6 * Math.PI * f * t));
    }
  }
  chimeBuf = ctx.createBuffer(1, len, rate); chimeBuf.copyToChannel(d, 0);
  return chimeBuf;
}
function stopVoice() { for (const it of voice.queue) it.done?.(false); voice.queue = []; voice.gen = (voice.gen || 0) + 1; try { voice.src?.stop(); } catch {} }
async function playQueue() {
  // (in the iOS app the sound goes through the app: WebKit's audio on the app's own address is not to be relied on,
  // and the app ducks the music around each sentence. Without the voice the phone's speech says the text)
  // (Apple's voice, chosen in the settings: the text goes to the app as it is, nothing is rendered here. Else the
  // page's voice is the voice: while it loads the sentences wait, and when it did not load nothing is said)
  if (voice.hold) return;
  // (the app does not say when a sentence is over: its length is estimated, for the microphone that opens after it)
  const appSaid = (item, ms) => { voice.until = Math.max(Date.now(), voice.until || 0) + ms; setTimeout(() => item.done?.(true), voice.until - Date.now()); };
  if (APP && appSystemVoice()) {
    for (const item of voice.queue.splice(0)) { APP.post({ op: "nav.say", text: item.text, wav: "", cue: !!item.chime, lang: appVoiceLang() }); appSaid(item, 600 + item.text.length * 70); }
    return;
  }
  if (APP && voice.failed && !voice.engine) { console.warn("voice not loaded: not said", voice.queue.map((it) => it.text).join(" | ")); for (const it of voice.queue) it.done?.(false); voice.queue = []; return; }
  if (voice.busy || !voice.engine) return;
  voice.busy = true;
  try {
    while (voice.queue.length && !voice.hold) {
      const item = voice.queue.shift(), gen = voice.gen || 0;
      if (Date.now() - item.t > 20000 && voice.queue.length) { item.done?.(false); continue; }
      try {
        const made = await sayVoice(item.text), audio = quieted(made.audio), rate = made.rate;
        // (navigation ended or the voice was stopped while this sentence was being made: it is not said any more)
        if (!voice.on || (voice.gen || 0) !== gen) { item.done?.(false); break; }
        if (APP) { APP.post({ op: "nav.say", text: item.text, wav: wavBase64(audio, rate, item.chime && voice.chime), cue: !!item.chime, lang: appVoiceLang() }); appSaid(item, 400 + (1000 * audio.length) / rate + (item.chime && voice.chime ? 420 : 0)); continue; }
        // (a context iOS still holds "interrupted" after the lock screen can leave resume() unsettled for good, and the
        // queue stayed busy with it: no sentence was ever said again. Given a second, then on; the next touch resumes it)
        if (voice.ctx.state !== "running") await Promise.race([voice.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
        const buf = voice.ctx.createBuffer(1, audio.length, rate);
        buf.copyToChannel(audio instanceof Float32Array ? audio : Float32Array.from(audio), 0);
        // a navigation cue rings first: two short bell notes, the voice comes in as the second one fades
        let at = voice.ctx.currentTime;
        if (item.chime && voice.chime) {
          const ding = voice.ctx.createBufferSource();
          ding.buffer = chime(voice.ctx); ding.connect(voice.ctx.destination); ding.start(at);
          at += 0.42;
        }
        const src = voice.src = voice.ctx.createBufferSource();
        src.buffer = buf; src.connect(voice.ctx.destination);
        voice.playing = true; voice.spoken = (voice.spoken || 0) + 1;
        await new Promise((done) => { src.onended = done; src.start(at); setTimeout(done, (at - voice.ctx.currentTime + buf.duration) * 1000 + 500); }).finally(() => { voice.playing = false; });
        item.done?.(true);
      } catch (err) { console.warn("voice", err); item.done?.(false); }
    }
  } finally { voice.busy = false; }
}
const sayDist = (m) => { const km = Math.round(m / 100) / 10; return LANG === "en"
  ? (m >= 950 ? `${km} kilometre${km === 1 ? "" : "s"}` : `${Math.round(m / 10) * 10} metres`)
  : LANG !== "de" ? (m >= 950 ? voiceCount("{n} kilometres", km) : voiceCount("{n} metres", Math.round(m / 10) * 10))
  : (m >= 950 ? (km === 1 ? "einem Kilometer" : `${km.toLocaleString("de-AT")} Kilometern`) : `${Math.round(m / 10) * 10} Metern`); };
// a duration as it is said ("eine Stunde zehn Minuten", "1 hour 10 minutes"), not as it is shown ("1 h 10 min")
const sayTime = (sec) => {
  const all = Math.max(1, Math.round(sec / 60)), h = Math.floor(all / 60), m = all % 60, en = LANG === "en";
  if (!en && LANG !== "de") return [h && voiceCount("{n} hours", h), (m || !h) && voiceCount("{n} minutes", m)].filter(Boolean).join(" ");
  const part = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
  return [h && part(h, en ? "1 hour" : "eine Stunde", en ? "hours" : "Stunden"), (m || !h) && part(m, en ? "1 minute" : "eine Minute", en ? "minutes" : "Minuten")].filter(Boolean).join(" ");
};
$("navVoice").setAttribute("aria-pressed", String(voice.on));
function setVoice(on) {
  voice.on = on;
  // (in the app the app's queue too: off stops what it is saying)
  if (APP) APP.post({ op: "nav.voice", on });
  localStorage.setItem("tv-voice", on ? "on" : "off");
  $("navVoice").setAttribute("aria-pressed", String(on));
  $("setVoice").checked = on;
  if (!on) stopVoice();
}
// (the voice did not load: the button says "try again", and a tap does that instead of switching it off)
$("navVoice").addEventListener("click", () => { if (voice.on && $("navVoice").dataset.state === "error") { loadVoice(); return; } setVoice(!voice.on); });

/* ---------- the voice of the announcements, picked in the settings (Bogen "tiny vienna", page "Stimmen"): each language's
   voices by what they sound like, the first one as before. German: tiny-voca-de's two speakers (0 DE-F, 1 DE-M);
   English: the eight voices of tiny-voca-english (tts/en.mjs); the Piper voices one each. All voices of a language are
   in its one model file, so nothing more is downloaded for another voice. Kept per language in this browser
   ("tv-voice-pick", { de: "1", en: "nf2" }), with the pace ("tv-voice-rate": slow, normal, fast) for every voice.
   Used for navigation, riding along and the voice search's questions; the cabin and the cockpit keep their roles
   (roleVoice) ---------- */
const VOICE_PICK = {
  de: [["0", "Klar", "weiblich"], ["1", "Klar", "männlich"]],
  en: [["a000", "Klar", "weiblich"], ["am6", "Klar", "männlich"], ["nf2", "Nachrichten", "weiblich"], ["nm2", "Nachrichten", "männlich"],
    ["sf1", "Erzählend", "weiblich"], ["sm3", "Erzählend", "männlich"], ["pf4", "Lebhaft", "weiblich"], ["pm2", "Lebhaft", "männlich"]],
  tr: [["tr", "Klar", "weiblich"]], pl: [["pl", "Klar", "weiblich"]], sh: [["sh", "Klar", "männlich"]],
};
const VOICE_RATE = { slow: 0.88, normal: 1, fast: 1.14 };
const VOICES_HERE = VOICE_PICK[["hr", "bs", "sr", "sr-Latn"].includes(LANG) ? "sh" : LANG] || [];
const voicePicks = () => { try { const m = JSON.parse(localStorage.getItem("tv-voice-pick") || "{}"); return m && typeof m === "object" && !Array.isArray(m) ? m : {}; } catch { return {}; } };
// (a stored id this language does not have, as from an older page or an import, counts as no choice)
const voiceId = () => { const id = voicePicks()[LANG]; return VOICES_HERE.some(([v]) => v === id) ? id : VOICES_HERE[0]?.[0]; };
const voiceRate = () => { const k = localStorage.getItem("tv-voice-rate"); return Object.hasOwn(VOICE_RATE, k) ? VOICE_RATE[k] : 1; };
// the engine's arguments for a voice: German by its speaker number, the others by name; the pace for all
const voiceArgs = (id = voiceId()) => { const rate = voiceRate(); return LANG === "de" ? [Number(id) || 0, { rate }] : [0, { voice: id, rate }]; };
const sayVoice = (text, id) => voice.engine.synthesize(text, ...voiceArgs(id));
// the cabin's roles in English (the captain male, the crew female, site/cabin.mjs): the voice picked in the settings
// when it is of the role's kind, else the role's own; the radio altimeter and the take-off calls keep theirs (fitted
// word by word, RA_VOICE)
const roleVoice = (male) => {
  const v = LANG === "en" && VOICES_HERE.find(([id]) => id === voiceId());
  return v && (v[2] === "männlich") === male ? v[0] : male ? "M2" : "F2";
};
const voiceLabel = ([, name, sex]) => tr("{name}, {sex}", { name: tr(name), sex: tr(sex) });
// the sentence to hear a voice by, as navigation says it
function voiceSample() {
  if (LANG === "de") return "In 300 Metern rechts abbiegen in die Mariahilfer Straße.";
  const what = vt("{what} onto {street}", { what: sayEn({ type: "turn", mod: "right" }), street: "Mariahilfer Straße" });
  return vt("In {d}, {what}{then}.", { d: sayDist(300), what: what.charAt(0).toLowerCase() + what.slice(1), then: "" });
}
// one voice heard at a time: its button shows "loading" while the model comes (the first time only), then "playing"
// until it ends or is tapped again
const preview = { btn: null, src: null, gen: 0, n: 0 };
function previewStop() {
  preview.gen++;
  try { preview.src?.stop(); } catch {}
  preview.src = null;
  if (preview.btn) {
    delete preview.btn.dataset.state; preview.btn.setAttribute("aria-label", preview.btn.dataset.label);
    const sub = preview.btn.closest(".vp-opt")?.querySelector(".vp-sub");
    if (sub?.dataset.was) { sub.textContent = sub.dataset.was; delete sub.dataset.was; }
    preview.btn = null;
  }
}
async function previewVoice(id, btn) {
  const again = preview.btn === btn;
  previewStop();
  // (tapped again while it speaks: stopped; in the app its player is told so)
  if (again) { if (APP && voice.on) { APP.post({ op: "nav.voice", on: false }); APP.post({ op: "nav.voice", on: true }); } return; }
  const gen = preview.gen;
  preview.btn = btn; btn.setAttribute("aria-label", tr("Anhalten"));
  // (the audio is unlocked inside the tap, as for a navigation)
  try { voice.ctx ??= new AudioContext(); if (voice.ctx.state === "suspended") voice.ctx.resume().catch(() => {}); } catch {}
  btn.dataset.state = "loading";
  // (the model not there yet: the row says so under the voice's name until it is)
  if (!voice.engine) {
    const sub = btn.closest(".vp-opt")?.querySelector(".vp-sub");
    if (sub) { sub.dataset.was = sub.textContent; sub.textContent = tr("Stimme lädt"); }
    btn.setAttribute("aria-label", tr("Stimme lädt"));
    await loadVoice();
    if (gen !== preview.gen) return;
    if (sub?.dataset.was) { sub.textContent = sub.dataset.was; delete sub.dataset.was; }
    btn.setAttribute("aria-label", tr("Anhalten"));
  }
  if (gen !== preview.gen) return;
  if (!voice.engine) { previewStop(); return; }
  let made;
  try { made = await sayVoice(voiceSample(), id); } catch (err) { console.warn("voice sample", err); }
  if (gen !== preview.gen) return;
  if (!made?.audio?.length) { previewStop(); return; }
  const audio = quieted(made.audio), rate = made.rate;
  btn.dataset.state = "playing";
  // (in the iOS app through the app, as every sentence: a mark that changes per sample keeps it from being taken
  // for one already said)
  if (APP && voice.on) {
    APP.post({ op: "nav.say", text: voiceSample() + "⁠".repeat((++preview.n % 40) + 1), wav: wavBase64(audio, rate, false), cue: false, lang: appVoiceLang() });
  } else {
    if (voice.ctx.state !== "running") await Promise.race([voice.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
    if (gen !== preview.gen) return;
    const buf = voice.ctx.createBuffer(1, audio.length, rate);
    buf.copyToChannel(audio instanceof Float32Array ? audio : Float32Array.from(audio), 0);
    const src = preview.src = voice.ctx.createBufferSource();
    src.buffer = buf; src.connect(voice.ctx.destination); src.start();
  }
  setTimeout(() => { if (gen === preview.gen) previewStop(); }, (1000 * audio.length) / rate + 300);
}
{
  const row = $("rowVoicePick"), list = $("voicePick"), cur = $("voicePickBtn"), note = $("noteVoicePick"), rateRow = $("rowVoiceRate");
  const PLAY = '<svg class="vp-go" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 1.8v10.4l8.6-5.2z" fill="currentColor"/></svg>'
    + '<svg class="vp-stop" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" rx="1.5" fill="currentColor"/></svg>'
    + '<svg class="vp-spin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="rgb(255 255 255 / .25)" stroke-width="2.5"/><path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>';
  const playButton = (v) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "vp-play", innerHTML: PLAY });
    b.dataset.voice = v[0]; b.dataset.label = tr("Anhören: {voice}", { voice: voiceLabel(v) });
    b.setAttribute("aria-label", b.dataset.label); b.title = b.dataset.label;
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); previewVoice(v[0], b); });
    return b;
  };
  const shown = () => { const v = VOICES_HERE.find(([id]) => id === voiceId()); $("voicePickName").textContent = v ? voiceLabel(v) : ""; };
  const pick = (id) => {
    const m = voicePicks(); m[LANG] = id;
    try { localStorage.setItem("tv-voice-pick", JSON.stringify(m)); } catch {}
    shown();
    // (the app's clips made in the voice before are made again)
    appNav.sent = new Set(); appRide.sent = new Map();
  };
  if (VOICES_HERE.length > 1) {
    for (const v of VOICES_HERE) {
      const opt = document.createElement("label");
      opt.className = "vp-opt";
      const input = Object.assign(document.createElement("input"), { type: "radio", name: "voicePick", value: v[0], checked: v[0] === voiceId() });
      input.addEventListener("change", () => input.checked && pick(v[0]));
      const txt = document.createElement("span");
      txt.className = "vp-txt";
      txt.append(Object.assign(document.createElement("span"), { className: "vp-name", textContent: tr(v[1]) }), Object.assign(document.createElement("span"), { className: "vp-sub", textContent: tr(v[2]) }));
      const bars = document.createElement("span");
      bars.className = "vp-bars"; bars.setAttribute("aria-hidden", "true"); bars.innerHTML = "<i></i><i></i><i></i>";
      opt.append(input, txt, bars, playButton(v));
      list.append(opt);
    }
    cur.addEventListener("click", () => {
      const open = list.hidden;
      list.hidden = note.hidden = !open; cur.setAttribute("aria-expanded", String(open));
      if (!open) previewStop();
    });
  } else if (VOICES_HERE.length === 1) {
    // one voice: its name and the button to hear it, nothing to choose
    const one = Object.assign(document.createElement("span"), { className: "vp-one" });
    one.append(Object.assign(document.createElement("span"), { id: "voicePickName" }), playButton(VOICES_HERE[0]));
    cur.replaceWith(one);
  }
  shown();
  note.textContent = tr("Zum Anhören: „{text}“", { text: voiceSample() });
  const rate = $("setVoiceRate");
  rate.value = VOICE_RATE[localStorage.getItem("tv-voice-rate")] ? localStorage.getItem("tv-voice-rate") : "normal";
  rate.addEventListener("change", () => { try { localStorage.setItem("tv-voice-rate", rate.value); } catch {} pick(voiceId()); });
  // (in a language with announcements; in the iOS app not while Apple's voice speaks instead)
  const rows = () => {
    row.hidden = rateRow.hidden = !HAS_VOICE || !VOICES_HERE.length || appSystemVoice();
    if (row.hidden || list.hidden) { list.hidden = note.hidden = true; cur.setAttribute("aria-expanded", "false"); previewStop(); }
  };
  rows();
  $("setSysVoice").addEventListener("change", rows);
  // (the settings closed, however: the sample stops)
  new MutationObserver(() => { if ($("settings").hidden) previewStop(); }).observe($("settings"), { attributes: true, attributeFilter: ["hidden"] });
}

/* ---------- settings: language, voice, the cue before a turn, step-free routes. The two sound choices stay in this
   browser (localStorage), the language and step-free in the address, as everything else that shapes a view ---------- */
{
  const panel = $("settings"), btn = $("settingsBtn");
  // (opening moves the focus into the panel, closing gives it back to the button unless it has already gone elsewhere)
  const open = (on) => {
    const back = !on && !panel.hidden && (panel.contains(document.activeElement) || document.activeElement === document.body);
    panel.hidden = !on; btn.setAttribute("aria-expanded", String(on)); document.body.classList.toggle("settings-open", on);
    if (on) panel.focus({ preventScroll: true }); else if (back) btn.focus({ preventScroll: true });
  };
  btn.addEventListener("click", () => open(panel.hidden));
  $("settingsClose").addEventListener("click", () => open(false));
  // (Esc, the back step, a tap outside and a swipe down close it: one of the sheets, site/sheet.mjs)
  $("rowVoice").hidden = $("rowChime").hidden = $("noteVoice").hidden = !HAS_VOICE;
  $("setVoice").checked = voice.on;
  $("setVoice").addEventListener("change", (e) => setVoice(e.target.checked));
  // "Hey Maps": only where the map can hear commands (German and English with a speech model and a voice)
  if ((LANG === "de" || LANG === "en") && HAS_VOICE && asrModel()) { $("rowWake").hidden = false; $("noteWake").hidden = false; }
  $("setWake").checked = localStorage.getItem("tv-wake") === "on";
  $("setWake").addEventListener("change", (e) => {
    try { localStorage.setItem("tv-wake", e.target.checked ? "on" : "off"); } catch {}
    if (e.target.checked) wakeWord(true); else wakeWord(false);
  });
  $("setChime").checked = voice.chime;
  $("setChime").addEventListener("change", (e) => { voice.chime = e.target.checked; localStorage.setItem("tv-chime", voice.chime ? "on" : "off"); if (voice.chime && voice.engine) { voice.ctx ??= new AudioContext(); const d = voice.ctx.createBufferSource(); d.buffer = chime(voice.ctx); d.connect(voice.ctx.destination); d.start(); } });
  // larger text for the panels (legend, cards, planner, settings, footer); the map's own labels keep their size
  const text = (v) => { document.body.dataset.text = v; $("setText").value = v; };
  text(localStorage.getItem("tv-text") || "m");
  $("setText").addEventListener("change", (e) => { localStorage.setItem("tv-text", e.target.value); text(e.target.value); });
  $("setTrains").checked = trainsOn();
  $("setTrains").addEventListener("change", (e) => {
    localStorage.setItem("tv-rail", e.target.checked ? "on" : "off");
    if (trains) { if (!e.target.checked && riding && trains.owns(riding.key)) stopRide(); if (!e.target.checked && $("card").dataset.kind === "fahrzeug" && trains.owns(shownVehicle?.key)) closeCard(); trains.show(e.target.checked); }
    else { trainsGate = true; maybeTrains(); }
  });
  $("setVehicles").checked = vehOn();
  $("setVehicles").addEventListener("change", (e) => { localStorage.setItem("tv-veh", e.target.checked ? "on" : "off"); if (vehicles) vehicles.show(e.target.checked); else maybeVehicles(); });
  $("setBauten").checked = bkmOn;
  $("setBauten").addEventListener("change", (e) => { bkmOn = e.target.checked; localStorage.setItem("tv-bkm", bkmOn ? "on" : "off"); bkmUpdate(); viaUpdate(); map.triggerRepaint(); });
  // a word with a hyphen ("U-Bahn", "KI-Stimme") never breaks at it: the panel's hyphens between letters do not break
  { const w = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) if (/\p{L}-\p{L}/u.test(n.data)) n.data = n.data.replace(/(\p{L})-(?=\p{L})/gu, "$1\u2011"); }
  // smoothed edges: the choice is kept now and used from the next start; until then a line offers the reload (the
  // view stays, it is in the address)
  $("setAA").checked = AA;
  $("setAA").addEventListener("change", (e) => { try { localStorage.setItem("tv-aa", e.target.checked ? "on" : "off"); } catch {} $("aaReload").hidden = e.target.checked === AA; });
  $("aaReloadBtn").addEventListener("click", () => location.reload());
  $("setBlitzer").checked = blitzerWarn();
  // the date of the list under the switch, once the settings are opened
  btn.addEventListener("click", () => loadBlitzer().then(() => { if (blitzerStand) $("blitzerStand").textContent = tr("Stand: {d}", { d: new Date(blitzerStand).toLocaleDateString(LOCALE) }); }));
  $("setBoden").checked = localStorage.getItem("tv-boden") === "on";
  $("setBoden").addEventListener("change", (e) => {
    localStorage.setItem("tv-boden", e.target.checked ? "on" : "off");
    if (!bodenOn()) boden?.off(); else if (boden) boden.apply(); else maybeBoden();
  });
  // what's new after an update (site/neu.mjs): the note on by default; "Was ist neu" opens the recent days
  $("setNeu").checked = neuOn();
  $("setNeu").addEventListener("change", (e) => neu().then((m) => m?.setOn(e.target.checked)));
  $("rowWhatsNew").addEventListener("click", (e) => { const b = e.currentTarget; neu().then((m) => m?.openAll(b)); });
  // Austria's warnings and river levels (site/live-at.mjs): on by default, a switch each
  $("setWarn").checked = warnOn();
  $("setPegel").checked = gaugeOn();
  for (const [id, key] of [["setWarn", "tv-warn"], ["setPegel", "tv-pegel"]]) $(id).addEventListener("change", (e) => {
    try { localStorage.setItem(key, e.target.checked ? "on" : "off"); } catch {}
    if (liveAt.m) { liveAt.m.apply(); if (id === "setWarn") liveAtRoute(routeLine ? { line: routeLine, seconds: routeFacts?.seconds || 0 } : null); }
    else maybeLiveAt();
  });
  $("setRadar").checked = radarShown();
  $("setRadar").addEventListener("change", (e) => {
    localStorage.setItem("tv-radar", e.target.checked ? "on" : "off");
    if (map.getLayer("blitzer")) blitzerLayer();
    else if (e.target.checked) maybeBlitzer();
  });
  // (the first time the announcements are switched on on this device, the question comes first: the switch stays off
  // until its "Einschalten". After that the switch works on its own; the answer stays when they are switched off)
  $("setBlitzer").addEventListener("change", (e) => {
    if (e.target.checked && !camOk()) { e.target.checked = false; camAsk(); return; }
    try { localStorage.setItem("tv-blitzer", e.target.checked ? "on" : "off"); } catch {}
    if (e.target.checked) loadBlitzer();
  });
  $("setAccess").checked = access;
  $("setAccess").addEventListener("change", (e) => { if (e.target.checked !== access) $("access").click(); });
  $("access").addEventListener("click", () => { $("setAccess").checked = access; });
  // the choices of three (orbit, the Öffis' motion, text size) as segments side by side: buttons made from the
  // select's options (already translated), the select stays hidden and keeps the value and its own change handler
  for (const sel of panel.querySelectorAll(".set-seg select")) {
    const seg = document.createElement("div");
    seg.className = "seg";
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-labelledby", sel.getAttribute("aria-labelledby"));
    const sync = () => { for (const b of seg.children) b.setAttribute("aria-pressed", String(b.value === sel.value)); };
    for (const o of sel.options) {
      const b = Object.assign(document.createElement("button"), { type: "button", value: o.value, textContent: o.textContent });
      b.addEventListener("click", () => { if (sel.value !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event("change", { bubbles: true })); } });
      seg.append(b);
    }
    sel.addEventListener("change", sync);
    sel.after(seg);
    sync();
    btn.addEventListener("click", sync);
  }
  // the (i) beside a row folds its longer explanation out under it
  for (const b of panel.querySelectorAll(".set-info")) {
    b.addEventListener("click", () => { const note = $(b.getAttribute("aria-controls")), show = note.hidden; note.hidden = !show; b.setAttribute("aria-expanded", String(show)); });
  }
  // the groups (one open at a time): closed, each names what is in it, in the words of its rows; rows that do not
  // apply here (aircraft without a relay, voice in a language without one) are left out, a group with none is gone
  const groups = () => {
    $("grpTransitName").textContent = tr($("rowAircraft").hidden ? "Öffis" : "Öffis und Flugzeuge");
    for (const g of panel.querySelectorAll(".set-grp:not(.set-keys):not(#grpOffline)")) {
      const rows = [...g.querySelectorAll(".set-gb > :is(.set-row, .set-look):not([hidden])")];
      // (the group "iPhone" belongs to the iOS app only: in a browser it stays away whatever rows it has)
      g.hidden = !rows.length || (g.id === "grpPhone" && !(PHONE_APP && window.webkit?.messageHandlers?.tinymaps));
      g.querySelector(".set-gs").textContent = rows.map((r) => r.querySelector(":scope > :is(span, label, legend)")?.textContent.trim()).filter(Boolean).join(", ");
    }
  };
  groups();
  btn.addEventListener("click", groups);
  // offline maps (site/offline.mjs, Bogen page "Offline"): the packages to download, loaded the first time the group
  // opens; a browser without a service worker or the Cache API does not get the group
  {
    const g = $("grpOffline");
    g.hidden = !("caches" in self) || !navigator.serviceWorker;
    const helpers = { tr, LOCALE, LANG, V, DV, TILES, placeName, isIOS, inApp: IN_APP, langName: LANGS.find(([c]) => c === LANG)?.[1] || "" };
    const mod = () => import(new URL("./offline.mjs" + new URL(import.meta.url).search, import.meta.url).href);
    const load = () => mod().then((m) => m.mount($("offlineBody"), helpers)).catch((err) => console.warn("offline maps", err));
    g.addEventListener("toggle", () => { if (g.open) load(); });
    btn.addEventListener("click", () => { if (g.open && !panel.hidden) load(); });
    // a package on the device and a new deploy: its pages and this deploy's app files kept again, quietly, a little
    // after the start (offline.mjs keepCurrent)
    if (!g.hidden) caches.keys().then((k) => {
      if (k.some((n) => n.startsWith("pack-")) && localStorage.getItem("tv-offline-v") !== V) setTimeout(() => mod().then((m) => m.keepCurrent(helpers)).catch(() => {}), 20000);
    }).catch(() => {});
  }
  // the groups fold open and shut with their height (260 ms easing out as one opens; 220 ms as one shuts, gently in
  // and gently out, so its last frames do not snap), the content fading in from a little above; one open at a time,
  // the closing one moving at the same time (the details' shared name is taken over here, so the closing one is not
  // cut off at once). The opened group's title stays in view: the panel scrolls along with the fold, only as far as
  // the title and the start of the group need, never so far that the title leaves the top. Reduced motion: at once
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const grps = [...panel.querySelectorAll(".set-grp")];
  const fold = (g, show) => {
    const body = g.querySelector(".set-gb");
    const now = g.open ? body.offsetHeight : 0;   // (where it is now, also half-way through a fold)
    g.fold?.cancel();
    g.classList.toggle("is-closing", !show);
    if (show) g.open = true;
    // (the fold holds its last frame until the group is really shut, then lets go: no frame of the full height between)
    const end = () => { const a = g.fold; body.style.overflow = ""; g.fold = null; if (!show) { g.open = false; g.classList.remove("is-closing"); } a?.cancel(); };
    if (still.matches || !body.animate) { end(); return 0; }
    const full = show ? body.offsetHeight : 0, pb = getComputedStyle(body).paddingBottom;
    body.style.overflow = "hidden";
    g.fold = body.animate([
      { height: `${now}px`, paddingBottom: now ? pb : "0px", opacity: show && !now ? 0 : 1, translate: show && !now ? "0 -6px" : "0 0" },
      { height: `${full}px`, paddingBottom: show ? pb : "0px", opacity: show ? 1 : 0, translate: show ? "0 0" : "0 -6px" },
    ], { duration: show ? 260 : 220, easing: show ? "cubic-bezier(.2, .8, .25, 1)" : "cubic-bezier(.4, 0, .6, 1)", fill: "forwards" });
    g.fold.onfinish = end;
    return full - now;
  };
  const follow = (g, grow, shut) => {
    const pr = panel.getBoundingClientRect(), k = pr.height / panel.offsetHeight || 1;   // (rects are zoomed with the text size)
    const shutBody = shut?.querySelector(".set-gb"), shutH = shutBody?.offsetHeight || 0;
    const above = shut && shut.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING ? shutH : 0;
    const start = panel.scrollTop, view = panel.clientHeight, pad = 8;
    const r = g.getBoundingClientRect();
    // (enough to see the title and the start of what it holds, not the whole group: the panel moves as little as it can)
    const top = (r.top - pr.top) / k + start - above, bottom = top + g.querySelector("summary").offsetHeight + Math.min(grow, 160);
    let to = start - above;
    if (top - pad < to) to = top - pad;
    else if (bottom + pad > to + view) to = Math.min(bottom + pad - view, top - pad);
    to = Math.max(0, Math.min(to, panel.scrollHeight + grow - shutH - view));
    if (still.matches || !g.fold) { panel.scrollTop = to; return; }
    if (Math.abs(to - start) < 1 && (!above || !start)) return;
    // the title glides from where it is to where it ends, in the fold's own time; with a group folding shut above it,
    // in step with that fold (so the panel never scrolls against it)
    const a = g.fold, y0 = (r.top - pr.top) / k, y1 = top - to;
    const step = () => {
      if (g.fold && g.fold !== a) return;   // (folded again meanwhile: that fold leads now)
      const done = g.fold !== a || a.playState === "finished";
      const p = done ? 1 : Math.min(1, (a.currentTime || 0) / 260);
      const gone = above ? above - (shut.open ? shutBody.offsetHeight : 0) : 0;   // (what has folded away above so far)
      const q = above ? (done ? 1 : gone / above) : 1 - (1 - p) ** 3;
      panel.scrollTop = top + above - gone - (y0 + (y1 - y0) * q);
      if (!done) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  // on a phone the panel is a sheet, and a fold moves only with translate (Bogen "tiny vienna", page "Sheets motion"):
  // the final layout is measured once, then everything slides there, the sheet's top, the groups below. The opened
  // group shows down to its moving lower edge (a clip: painted, not laid out) as its rows fade in; the one folding shut
  // the other way. While it moves both stay open and the panel shows all of its content (nothing scrolled, the panel
  // clips what is outside it); the last frame swaps to the final layout. Same curve and timing by distance as the sheets
  let run = null;
  const phoneFold = (g, show) => {
    const kids = [...panel.children].filter((x) => x.offsetParent), before = kids.map((x) => x.getBoundingClientRect().top), pTop0 = panel.getBoundingClientRect().top;
    run?.end();
    const shut = show ? grps.find((o) => o !== g && o.open) : g, open = show ? g : null;
    const k = panel.getBoundingClientRect().height / (panel.offsetHeight || 1) || 1, start = panel.scrollTop;
    const shutH = shut?.querySelector(".set-gb").offsetHeight || 0;
    const above = shut && open && shut.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING ? shutH : 0;
    // the end: scrolled as little as shows the opened group's title and the start of its rows
    if (shut) shut.open = false;
    if (open) open.open = true;
    panel.scrollTop = start - above;
    if (open) {
      const r = open.getBoundingClientRect(), pr = panel.getBoundingClientRect(), view = panel.clientHeight, pad = 8;
      const top = (r.top - pr.top) / k, want = top + open.querySelector("summary").offsetHeight + Math.min(open.querySelector(".set-gb").offsetHeight, 160);
      if (top - pad < 0) panel.scrollTop += top - pad;
      else if (want + pad > view) panel.scrollTop += Math.min(want + pad - view, top - pad);
    }
    const to = panel.scrollTop, pTopF = panel.getBoundingClientRect().top, fin = kids.map((x) => x.getBoundingClientRect().top);
    if (still.matches || !panel.animate) return;
    if (shut) { shut.open = true; shut.classList.add("is-closing"); }
    panel.style.maxHeight = "none";
    const pTopM = panel.getBoundingClientRect().top, mid = kids.map((x) => x.getBoundingClientRect().top);
    const p0 = (pTop0 - pTopM) / k, p1 = (pTopF - pTopM) / k, openH = open?.querySelector(".set-gb").offsetHeight || 0;
    const ms = sheetMs(Math.max(openH, shutH)), opt = { duration: ms, easing: SHEET_EASE, fill: "forwards" };
    const anims = [panel.animate([{ translate: `0 ${p0}px` }, { translate: `0 ${p1}px` }], opt)];
    kids.forEach((x, i) => {
      const t0 = (before[i] - mid[i]) / k - p0, t1 = (fin[i] - mid[i]) / k - p1;
      if (Math.abs(t0) > 0.5 || Math.abs(t1) > 0.5) anims.push(x.animate([{ translate: `0 ${t0}px` }, { translate: `0 ${t1}px` }], opt));
    });
    const round = getComputedStyle(g).borderTopLeftRadius;
    if (open) {
      anims.push(open.animate([{ clipPath: `inset(0 0 ${openH}px 0 round ${round})` }, { clipPath: `inset(0 0 0 0 round ${round})` }], opt));
      anims.push(open.querySelector(".set-gb").animate([{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1 }], { duration: ms, easing: "ease-out", fill: "forwards" }));
    }
    if (shut) {
      anims.push(shut.animate([{ clipPath: `inset(0 0 0 0 round ${round})` }, { clipPath: `inset(0 0 ${shutH}px 0 round ${round})` }], opt));
      anims.push(shut.querySelector(".set-gb").animate([{ opacity: 1 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], { duration: ms, fill: "forwards" }));
    }
    const R = {
      end: () => {
        if (run !== R) return;
        run = null;
        for (const a of anims) a.cancel();
        panel.style.maxHeight = "";
        if (shut) { shut.open = false; shut.classList.remove("is-closing"); }
        panel.scrollTop = to;
      },
    };
    run = R;
    anims[0].onfinish = R.end;
  };
  for (const g of grps) {
    g.removeAttribute("name");
    g.querySelector("summary").addEventListener("click", (e) => {
      e.preventDefault();
      if (sheetPhone.matches) { phoneFold(g, !g.open || g.classList.contains("is-closing")); return; }
      const show = !g.open || g.classList.contains("is-closing");
      const shut = show ? grps.find((o) => o !== g && o.open && !o.classList.contains("is-closing")) : null;
      if (shut) fold(shut, false);
      const grow = fold(g, show);
      if (show) follow(g, grow, shut);
    });
  }
}
// called on every position fix: announce the next move at fixed distances before it
/* ---------- navigating in the app (docs/apps.md, "Navigation with the screen locked"; Bogen page "iOS App"): WebKit
   stops this page when the iPhone is locked, so the app says the moves itself (NavController, NavEngine: the same
   rules as announce above), in front too, each once. The page hands it the route and its words in the page's
   language (nav.start, nav.route after a new route), renders the sentences the app asks for with its own voice
   (nav.need, nav.clip), sends its other words (a speed camera, the bike pushed) as nav.say, and takes the route the
   app planned while the page slept (nav.rerouted). Only with a voice for the page's language and announcements on;
   the website is unchanged. ---------- */
// (var: speak, stopNav and setVoice may run before this line has)
var appNav = { on: false, gen: 0, sent: new Set() };
// Apple's voice instead of the page's, only when the person chose it in the settings (group iPhone)
function appSystemVoice() { try { return !!APP && localStorage.getItem("tv-voice-kind") === "system"; } catch { return false; } }
// the language Apple's speech uses (only with appSystemVoice)
function appVoiceLang() { return { de: "de-AT", en: "en-GB", "sr-Latn": "sr" }[LANG] || LANG; }
function appNavPhrases() {
  const en = LANG !== "de";
  const v = (s) => vt(s, { d: "{d}", what: "{what}", then: "{then}", street: "{street}", next: "{next}" }).replace(/[⁨⁩]/g, "");
  const moves = {};
  const types = ["turn", "fork", "end of road", "merge", "on ramp", "off ramp", "continue", "new name", "roundabout", "rotary", "roundabout turn", "arrive", "notification"];
  for (const type of types) for (const mod of ["", ...Object.keys(MOD)]) {
    moves[`${type}|${mod}`] = en ? sayEn({ type, mod, exit: 0 }) : say({ type, mod, exit: 0 });
    if (/^(roundabout|rotary|roundabout turn)$/.test(type)) for (let exit = 1; exit <= 8; exit++) moves[`${type}|${mod}|${exit}`] = en ? sayEn({ type, mod, exit }) : say({ type, mod, exit });
  }
  moves["*"] = en ? sayEn({ type: "", mod: "" }) : say({ type: "", mod: "" });
  const dist = {};
  for (const m of [15, 50, 60, 80, 100, 150, 200, 250, 300, 350, 400, 450, 500]) dist[m] = sayDist(m);
  return en
    ? { moves, ahead: v("In {d}, {what}{then}."), now: v("Now {what}{then}."), onto: v("{what} onto {street}"), then: v(", then {next}"),
        thenArrive: v(", then you have arrived"), goalAhead: v("Your destination is in {d}."), arrived: vt("You have arrived."), rerouting: vt("Finding a new route."), dist }
    : { moves, ahead: "In {d} {what}{then}.", now: "Jetzt {what}{then}.", onto: "{what} in {street}", then: ", dann {next}",
        thenArrive: ", dann bist du am Ziel", goalAhead: "In {d} ist dein Ziel.", arrived: "Du hast dein Ziel erreicht.", rerouting: "Route wird neu berechnet.", dist };
}
const appNavRouteOf = (r) => ({ line: r.line, seconds: r.seconds || 0, steps: (r.steps || []).map((st) => ({ type: st.type || "", mod: st.mod || "", exit: st.exit || 0, name: st.name || "", loc: st.loc })) });
function appNavRoute(r) {
  if (!APP || !HAS_VOICE || !nav.on) return;
  if (!appNav.on) {
    appNav.on = true; appNav.gen++; appNav.sent.clear();
    APP.post({ op: "nav.start", route: appNavRouteOf(r), profile: navProfile(), goal: waypoint?.pos, name: waypoint?.name || "", lang: appVoiceLang(), phrases: appNavPhrases() });
    // (the app says that it took the navigation; without that within 3 s the page announces the moves itself)
    const gen = appNav.gen;
    appNav.acked = false;
    setTimeout(() => { if (appNav.on && appNav.gen === gen && !appNav.acked) { appNav.on = false; console.warn("the app did not take the navigation"); } }, 3000);
    if (!voice.on) APP.post({ op: "nav.voice", on: false });
  } else APP.post({ op: "nav.route", route: appNavRouteOf(r) });
}
function appNavStop(arrived = false) {
  if (!appNav?.on) return;
  appNav.on = false; appNav.gen++;
  APP.post({ op: "nav.stop", arrived });
}
// the sentences the app will say, rendered one by one while the page is in front
async function appNavClips(texts) {
  if (appSystemVoice()) return;
  const gen = appNav.gen;
  for (const text of texts) {
    if (gen !== appNav.gen || document.hidden) return;
    if (appNav.sent.has(text)) continue;
    let wav = "";
    try { await loadVoice(); const { audio, rate } = await sayVoice(text); wav = wavBase64(audio, rate, voice.chime); } catch { return; }
    if (gen !== appNav.gen) return;
    appNav.sent.add(text);
    APP.post({ op: "nav.clip", text, wav });
    await new Promise((r) => setTimeout(r, 30));
  }
}
addEventListener("tinymaps", (e) => {
  const m = e.detail || {};
  if (m.kind === "nav.started") appNav.acked = true;
  // (the island's button switched the announcements: the page's switch follows)
  if (m.kind === "nav.voice" && voice.on !== !!m.on) setVoice(!!m.on);
  if (m.kind === "nav.need" && appNav.on) appNavClips(m.texts || []);
  if (m.kind === "nav.ended" && appNav.on) {
    appNav.on = false; appNav.gen++;
    if (nav.on) { stopNav(m.reason === "arrived", true); if (m.reason === "arrived") flash(tr("Ziel erreicht.")); }
  }
  // the route the app planned while the page slept: the map shows what the app says
  if (m.kind === "nav.rerouted" && appNav.on && nav.on && m.route?.line?.length) {
    const r = m.route;
    nav.route = r; nav.steps = r.steps || []; nav.moves = null; nav.joined = false; nav.next = null; nav.done = undefined; nav.reroute = null;
    nav.cum = [0];
    for (let i = 1; i < r.line.length; i++) nav.cum.push(nav.cum[i - 1] + dist(r.line[i - 1][0], r.line[i - 1][1], r.line[i][0], r.line[i][1]));
    setRoute({ line: r.line, walk: [], profile: navProfile(), metres: Math.round(nav.cum[nav.cum.length - 1]), seconds: r.seconds });
    glide.mode = null; glide.i = 0; glide.trimS = -1;
    if (nav.fix) snapFix(nav.fix);
  }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && appNav.on) APP.post({ op: "nav.hello" }); });
function announce(next, after) {
  if (!next) return;
  // (in the app the app says the moves, also with the screen locked: see appNav below)
  if (appNav?.on) return;
  const st = next.st;
  // how far ahead each move is announced, for the speed of each way to travel: a car hears it half a kilometre ahead,
  // a bike about 40 s and 12 s before, someone walking about a minute and a few steps before
  const bands = nav.profile === "car" ? [500, 200, 50] : nav.profile === "bike" ? [200, 60, 15] : [80, 15];
  // one announcement per band: the band you are in now. A move that first comes up already close (just after the one
  // before) is announced once there, not again for every band it has skipped
  const band = [...bands].reverse().find((b) => next.metres <= b);
  if (band === undefined) return;
  const key = (m, b) => `${m.k}|${b}`;
  if (voice.said.has(key(next, band))) return;
  for (const b of bands) if (b >= band) voice.said.add(key(next, b));
  // the destination gets one heads-up (car 200 m, bike 60 m) and then "Du hast dein Ziel erreicht" as you arrive
  if (st.type === "arrive" && (bands.length < 3 || band !== bands[1])) return;
  const en = LANG !== "de", low = (x) => x.charAt(0).toLowerCase() + x.slice(1);
  const now = band === bands[bands.length - 1];
  const move = en ? sayEn(st) : say(st);
  const what = st.name && st.type !== "arrive" ? (en ? vt("{what} onto {street}", { what: move, street: st.name }) : `${move} in ${st.name}`) : move;
  // two moves close together are one announcement: "Jetzt rechts abbiegen, dann leicht rechts halten"
  const gap = after ? after.metres - next.metres : Infinity;
  const join = gap < (nav.profile === "car" ? 150 : nav.profile === "bike" ? 60 : 30);
  let then = "";
  if (join) {
    const a = after.st;
    then = a.type === "arrive" ? (en ? vt(", then you have arrived") : ", dann bist du am Ziel") : (en ? vt(", then {next}", { next: low(sayEn(a)) }) : `, dann ${low(say(a))}`);
    // the moves after it would come up right away: they are part of this one now
    for (const b of bands) if (b >= gap || now) voice.said.add(key(after, b));
  }
  // the destination is not a move: "In 200 Metern ist dein Ziel", not "In 200 Metern Ziel erreicht"
  if (st.type === "arrive") speak(en ? vt("Your destination is in {d}.", { d: sayDist(next.metres) }) : `In ${sayDist(next.metres)} ist dein Ziel.`, true, true);
  else speak(en ? vt(now ? "Now {what}{then}." : "In {d}, {what}{then}.", { what: low(what), then, d: sayDist(next.metres) })
                : (now ? `Jetzt ${low(what)}${then}.` : `In ${sayDist(next.metres)} ${low(what)}${then}.`), true, true);
}

/* ---------- a thin bar while map tiles are on their way, so zooming out never looks broken ---------- */
{
  const bar = document.createElement("div");
  bar.className = "tile-bar"; bar.innerHTML = "<span></span>"; bar.hidden = true;
  $("app").append(bar);
  let t = 0;
  const show = () => { clearTimeout(t); t = setTimeout(() => { bar.hidden = map.areTilesLoaded(); }, 180); };
  map.on("dataloading", show);
  map.on("idle", () => { clearTimeout(t); bar.hidden = true; });
}


// (zoom-out tiles are part of the background loader below)

// a softer wheel: smaller steps, eased, so zooming glides instead of jumping
map.scrollZoom.setWheelZoomRate(1 / 520);
map.scrollZoom.setZoomRate(1 / 140);

/* ---------- quiet background caching of Austria while the page is in use ----------
   Only when the map rests and the tab is visible, two small requests at a time, low priority, nearest first:
   1. all Austria at zoom 5-7 (the coarse picture underneath), 2. tiles at zoom 8-11 and the places around
   where you look, ring by ring outwards. A budget per device keeps phone data in check; whatever is fetched
   stays in the browser cache, so the map later draws from there instead of the network. */
// at most 8 MB per visit and 25 MB in all; one request at a time with a breath between, so nothing competes with you
const bg = { queue: [], pack: [], done: new Set(), bytes: 0, visit: 0, budget: 25 * 1024 * 1024, perVisit: 8 * 1024 * 1024, packBudget: 40 * 1024 * 1024, running: 0, tpl: null, planned: "" };
const saveData = () => navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || "");
// a phone that does not say what network it is on (iOS) may be on mobile data: no unasked tiles for offline use there
// (Android says so itself: "cellular")
const metered = () => saveData() || navigator.connection?.type === "cellular" || (!navigator.connection && matchMedia("(pointer: coarse)").matches);

/* ---------- a lost WebGL context (the GPU reset, a phone that took it back from a tab in the background): MapLibre
   builds its own layers again from a copy of the style, but not the layers that draw themselves (custom layers: the
   Öffis, the aircraft, the traffic lights and speed cameras, Miniatur's passes, the photo lens). Each is noted the
   moment the context goes, before MapLibre lets the style go (or when it restarts its workers, the same way), and put
   back in its place, with its zoom range and visibility, once the new style has loaded; each makes its GL objects
   anew in onAdd ---------- */
{
  let lost = [];
  const note = () => {
    let order;
    try { order = map.getLayersOrder(); } catch { return; }
    const found = order.flatMap((id, i) => {
      const l = map.getLayer(id);
      if (l?.type !== "custom" || !l.implementation) return [];
      return [{ impl: l.implementation, next: order.slice(i + 1).find((n) => map.getLayer(n)?.type !== "custom"),
                min: l.minzoom, max: l.maxzoom, vis: map.getLayoutProperty(id, "visibility") }];
    });
    // (MapLibre's own event comes after it let the style go, with none left: what was noted before stays)
    if (found.length) lost = found;
  };
  // (on the canvas' parent, while the event goes down to the canvas: before MapLibre's own handler takes the style away)
  map.getCanvasContainer().addEventListener("webglcontextlost", note, true);
  map.on("webglcontextlost", note);
  const put = () => {
    for (const { impl, next, min, max, vis } of lost) {
      if (map.getLayer(impl.id)) continue;
      try {
        map.addLayer(impl, next && map.getLayer(next) ? next : undefined);
        if (min != null || max != null) map.setLayerZoomRange(impl.id, min ?? 0, max ?? 24);
        if (vis === "none") map.setLayoutProperty(impl.id, "visibility", "none");
      } catch (e) { console.warn("layer after a lost WebGL context", impl.id, e); }
    }
    lost = [];
    map.triggerRepaint();
  };
  map.on("webglcontextrestored", () => { if (lost.length) map.once("style.load", put); });
}

/* ---------- the map's look (the settings): the game map as drawn, or Miniatur, the orthophoto painted as a model
   city (site/miniatur.mjs, loaded only when chosen). One choice for the whole map: it shows wherever the photos are,
   so on the world map over Austria from zoom 8 on (the land beyond the border stays plain map there), and anywhere
   else the world keeps its game look (the settings say so).
   The power setting (the Öffis' motion) sets how much it does: 60 fps the full lens, "Flüssig" a lens with half the
   samples, "Sparsam" (or data saving) no tilt-shift blur and a cheaper brush ---------- */
// (the looks themselves: LOOKS below. Realistisch, site/realistisch.mjs: the photo as it is, the land's height while
// flying along, the sun's sky and light, trees)
// (on the world map the look covers the whole world from satellite pictures, see site/miniatur.mjs; closer than they are
// sharp, outside Austria and the countries with open aerial photos of their own (miniatur.mjs NATIONAL), the map's own
// look comes back: past zoom 14.5 it goes, under 13.5 it returns, so a zoom about the edge never flickers between the
// two. Flying along it stays: there the map's zoom is the camera's distance to the aircraft)
let miniNear = false;
const miniHere = () => {
  if (!WORLD || flying) return true;
  const c = map.getCenter(), z = map.getZoom();
  const sharp = mini ? mini.sharp(c.lng, c.lat) : AT_AREA ? inRing([c.lng, c.lat], AT_AREA.coordinates[0]) : c.lng > AT_BOX[0][0] && c.lng < AT_BOX[1][0] && c.lat > AT_BOX[0][1] && c.lat < AT_BOX[1][1];
  if (sharp || z < 13.5) miniNear = false;
  else if (z > 14.5) miniNear = true;
  return !miniNear;
};
// the pictures' credits, for those on the screen (miniatur.mjs onSources): in the footer as links, while navigating
// in a line above the bar, on a phone under a sheet (app.css look-mini, mini-compact)
let miniSrc = { at: false, wien: false, s2: false, bm: false, nat: [], dem: false };
// (the countries' own photos on the screen, as miniatur.mjs NATIONAL describes them; their footer links made as needed)
const miniNat = (s) => (s.nat || []).map((id) => mini?.national.find((r) => r.id === id)).filter(Boolean);
const natLinks = new Map();
function miniCredits(s = miniSrc) {
  miniSrc = s;
  const on = !!LOOKS[lookOn()].photo, key = JSON.stringify(s) + on;
  // (the page touched only when something changed)
  if (key === miniCredits.last) return;
  miniCredits.last = key;
  $("miniCredit").hidden = !(on && s.at); $("miniCreditWien").hidden = !(on && s.wien);
  $("miniCreditS2").hidden = !(on && s.s2); $("miniCreditBM").hidden = !(on && s.bm);
  $("miniCreditDem").hidden = !(on && s.dem);
  const nat = on ? miniNat(s) : [];
  for (const r of nat) if (!natLinks.has(r.id)) {
    const a = document.createElement("a");
    a.href = r.href; a.target = "_blank"; a.rel = "noopener"; a.textContent = r.credit;
    $("miniCreditS2").before(a);
    natLinks.set(r.id, a);
  }
  for (const [id, a] of natLinks) a.hidden = !nat.some((r) => r.id === id);
  const line = ["\u00A9\uFE0E OpenStreetMap", s.at ? `Datenquelle: basemap.at${s.wien ? ", Stadt Wien" : ""}` : "", ...nat.map((r) => r.credit), s.s2 ? "EOxCloudless 2016" : "", s.bm ? "NASA Blue Marble" : "", s.dem ? "Terrain Tiles" : ""].filter(Boolean).join(" \u00B7 ");
  document.body.style.setProperty("--mini-credit", JSON.stringify(line));
  const c = document.querySelector(".mini-compact");
  if (c) c.textContent = line;
}
let mini = null, real = null;
const stile = {};
const makeStil = (id, noteId) => ({
  notes: () => [noteId],
  get on() { return stile[id] || null; },
  async start() {
    const m = await import(`./stile.mjs?v=${V}`).catch(() => null);
    if (!m) return;
    stile[id] ??= m.startStil(map, id, { getRadar: () => radar, world: WORLD });
  },
});
/* the looks, one entry each (the settings' "Kartenstil": a radio button with the entry's name as its value, and its
   note under the pictures). spiel is the map as the style draws it. A look that changes the map has: on (its running
   instance, null until first chosen), start (loads and makes it), enter (told how the camera stands before it is
   switched on), photo (it shows aerial photos: their credits, the streets close up in its own tones). A new look is
   an entry here, a radio button and a note in index.html, and its module */
const lookTier = () => (saveData() ? "eco" : localStorage.getItem("tv-fps") || "30");
const lookOutside = () => (!ISLE && !WORLD ? { data: `/data/at/mask.json?v=${DV}`, color: C.land } : null);
const LOOKS = {
  spiel: { notes: () => ["noteLookSpiel"] },
  mini: { photo: true, notes: () => ["noteLook", ...(WORLD ? ["noteLookWorld"] : [])], get on() { return mini; },
    async start(photos) {
      mini ??= photos.startMiniatur(map, { tier: lookTier, pixelRatio: () => map.getPixelRatio(), onSources: (s) => miniCredits(s), world: WORLD, addProtocol: maplibregl.addProtocol,
        border: `/data/at/outline.json?v=${DV}`, data: (p) => `/data/${p}?v=${DV}`, outside: lookOutside() });
    },
    enter(l) { l.fly(!!flying); } },
  real: { photo: true, notes: () => ["noteLookReal"], get on() { return real; },
    async start(photos) {
      // (Miniatur's module only for its photos' addresses and the cut along Austria's border; its passes do not run)
      const m = await import(`./realistisch.mjs?v=${V}`).catch(() => null);
      if (!m) return;
      real ??= m.startRealistisch(map, { src: photos, tier: lookTier, cool, onSources: (s) => miniCredits(s), onLight: () => bodenApply(), onTerrain: (on) => air?.groundLine?.(!on), world: WORLD, addProtocol: maplibregl.addProtocol,
        border: `/data/at/outline.json?v=${DV}`, outside: lookOutside() });
      if (new URLSearchParams(location.search).has("test")) window.__real = real;
    },
    enter(l) { l.fly(flying ? flying.view || "chase" : false); l.view(riding?.ego ? "ego" : riding?.side ? "side" : null); },
    boden: () => real.boden() },
  vektor: makeStil("vektor", "noteLookVektor"),
  pergament: makeStil("pergament", "noteLookPergament"),
  aufbau: makeStil("aufbau", "noteLookAufbau"),
  kartentisch: makeStil("kartentisch", "noteLookKartentisch"),
  pixel: makeStil("pixel", "noteLookPixel"),
};
// the look chosen in the settings, and the one the map shows here and now (a photo look steps back for the game map
// close up where no sharp photos are, see miniHere)
const lookChosen = () => { const v = UNDERLAY_MODE ? "" : localStorage.getItem("tv-look"); return Object.hasOwn(LOOKS, v) ? v : "spiel"; };
const lookWanted = () => { const id = lookChosen(); return LOOKS[id].photo && !miniHere() ? "spiel" : id; };
const lookOn = () => Object.keys(LOOKS).find((id) => LOOKS[id].on?.on) || "spiel";
// (the look that has the map's layers in hand, or null: the game map)
const lookNow = () => LOOKS[lookOn()].on || null;
async function applyLook() {
  const want = lookWanted(), L = LOOKS[want], photo = !!L.photo;
  $("orthoCredit").hidden = !photo;
  $("satCredit").hidden = !(photo && WORLD);
  $("demCredit").hidden = want !== "real";
  // (and on the map itself while the look is on: "Datenquelle: basemap.at" in the footer, as basemap.at asks, the
  // City of Vienna's with its photo, the satellite pictures' with theirs, see miniCredits)
  if (!photo) { for (const id of ["miniCredit", "miniCreditWien", "miniCreditS2", "miniCreditBM", "miniCreditDem"]) $(id).hidden = true; for (const a of natLinks.values()) a.hidden = true; miniCredits.last = ""; }
  for (const id of Object.keys(LOOKS)) if (id !== "spiel") document.body.classList.toggle("look-" + id, id === want);
  if (want === "spiel") delete document.documentElement.dataset.look; else document.documentElement.dataset.look = want;
  // (read by setBuildings, which runs before this list is made, and by app.css)
  document.body.classList.toggle("look-photo", photo);
  if (L.start && !L.on) {
    const photos = photo ? await import(`./miniatur.mjs?v=${V}`).catch(() => null) : null;
    if (photo && !photos) return;
    await L.start(photos);
    if (!L.on) return;
  }
  // (the sources list names every country's photos in full, as each asks)
  if (WORLD && mini && !$("natCredit").childElementCount) for (const r of mini.national) {
    const a = document.createElement("a");
    a.href = r.href; a.target = "_blank"; a.rel = "noopener"; a.textContent = r.full;
    $("natCredit").append(" ", a, ".");
  }
  // (one look goes before the other comes: each gives the map's own layers back as it found them)
  const go = () => {
    const now = lookWanted();
    for (const [id, K] of Object.entries(LOOKS)) if (id !== now && K.on?.on) K.on.set(false);
    const K = LOOKS[now];
    if (K.on) { K.enter?.(K.on); K.on.set(true); }
    miniCredits(); setBuildings();
    // (the landmarks' models under the look's roof pass, or back where they were)
    landmarks?.place();
    // (Realistisch brings the streets and facades close up with it, and takes them along when it goes)
    if (!bodenOn()) boden?.off(); else if (boden) boden.apply(); else maybeBoden();
  };
  // (the style's own layers are there from its first load on; isStyleLoaded is false again while any source loads)
  if (map.getLayer("block")) go(); else map.once("load", go);
}
/* ---------- ground and facades close up (site/boden.mjs): asphalt with its markings, pavements, zebra crossings,
   setts and grass from zoom 16, facades on the houses from 17, in the colours of the look; loaded the first time the
   map comes that close. "Sparsam" (or data saving) keeps the streets at their width in plain colours, no facades */
// (opt-in for now: the switch "Straßen und Fassaden im Detail" in the map settings, off by default)
function maybeBoden() {
  if (!bodenOn() || boden || bodenLoading || UNDERLAY_MODE || map.getZoom() < 15.5 || !map.getLayer("haus-3d")) return;
  bodenLoading = true;
  import(`./boden.mjs?v=${V}`).then((mod) => {
    boden = mod.startBoden(map, { look: () => LOOKS[lookOn()].boden?.() ?? lookOn(), tier: () => (saveData() ? "eco" : localStorage.getItem("tv-fps") || "30"), bimRails: () => bimRails });
    boden.apply();
  }).catch((err) => { console.warn(err); bodenLoading = false; });
}
map.on("moveend", maybeBoden);
map.once("idle", maybeBoden);
/* ---------- the photo mode (the camera button, site/photo.mjs): a tilt-shift picture of the map in any look, with a
   small mark and the sources in a corner, shared on a phone or saved on a computer ---------- */
let photo = null;
// (the Öffis in the picture: their operator's credit from feeds.json, as the sources list has it, with its licence
// where the credit does not name one: Wiener Linien Open Data, CC BY 4.0)
const transitCredit = () => {
  const F = vehicles && vehOn() && vehCity && map.getZoom() >= 13 ? FEEDS[vehCity] : null;
  const rail = trains && trainsOn() && map.getZoom() >= 10 ? " " + trains.sources.map((s) => `${s.credit}, ${s.licence}.`).join(" ") : "";
  if (!F?.credit) return rail;
  return ` ${F.credit}${/CC BY|NLOD|OGL|TfL|Open Data Licence/.test(F.credit) || !F.licence ? "" : ", " + F.licence}.` + rail;
};
$("photoBtn")?.addEventListener("click", async () => {
  if (photo) { photo.close(); return; }
  const [lens, mod] = await Promise.all([import(`./miniatur.mjs?v=${V}`), import(`./photo.mjs?v=${V}`)]).catch(() => [null, null]);
  if (!mod || photo) return;
  closeShare();
  photo = mod.openPhoto({ map, makeLens: lens.makeLens, miniLens: mini?.on ? mini.lens : null, tr,
    // (the City of Vienna also when its building model is in the picture)
    credits: () => `\u00A9\uFE0E ${tr("OpenStreetMap-Mitwirkende")}, OpenMapTiles, OpenFreeMap.` + (mini?.on ? (miniSrc.at ? ` Datenquelle: basemap.at, ${tr("in Wien")} Stadt Wien, CC BY 4.0.` : "")
      + (miniSrc.s2 ? " EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0." : "")
      + miniNat(miniSrc).map((r) => ` ${r.full}.`).join("")
      + (miniSrc.bm ? " Blue Marble: NASA Earth Observatory, via NASA GIBS." : "")
      : real?.on ? (miniSrc.at ? ` Datenquelle: basemap.at, ${tr("in Wien")} Stadt Wien, CC BY 4.0.` : "")
      + (miniSrc.s2 ? " EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0." : "")
      + (miniSrc.bm ? " Blue Marble: NASA Earth Observatory, via NASA GIBS." : "")
      + (miniSrc.dem ? " Terrain Tiles (Mapzen, AWS Open Data); \u00A9\uFE0E offene Daten Österreichs, Digitales Geländemodell (DGM) Österreich." : "")
      : bkmActive ? " Stadt Wien, CC BY 4.0." : "") + transitCredit(),
    onClose: () => { photo = null; $("photoBtn").focus({ preventScroll: true }); } });
});
// (under the two pictures only the chosen style's words: the other's would describe what is not on screen)
function lookNotes() {
  const now = lookChosen();
  for (const [id, L] of Object.entries(LOOKS)) if (id !== now) for (const n of L.notes()) $(n).hidden = true;
  for (const n of LOOKS[now].notes()) $(n).hidden = false;
}
for (const r of document.querySelectorAll('input[name="look"]')) {
  r.checked = r.value === lookChosen();
  r.addEventListener("change", () => { if (!r.checked) return; localStorage.setItem("tv-look", r.value); applyLook(); lookNotes(); });
}
applyLook();
lookNotes();
/* ---------- Entdeckt (site/explored.mjs, docs/explored.md, Bogen page "Entdeckt"): the places you have been, as fog
   of war. Off until it is turned on in the settings; only then the module loads. The app may hand it positions
   (a "tinymaps" event explored.fixes) and is told whether it is on (explored.state) ---------- */
function exploredWanted() { return localStorage.getItem("tv-explored") === "on"; }
function exploredLoad() {
  return exploredMod ??= import(`./explored.mjs?v=${V}`).then((m) => m.setup({ map, tr, LOCALE, DV, CITIES, flash, app: APP,
    css: `/explored.css?v=${V}`, test: new URLSearchParams(location.search).has("test"),
    home: () => savedList().find((x) => x.kind === "home")?.pos || null,
    closeSettings: () => { if (!$("settings").hidden) $("settingsClose").click(); },
    locate: () => locBtn.click(),
    locationFailed: (err) => flash(err.code !== 1 ? tr("Standort gerade nicht verfügbar. Versuch es draußen noch einmal oder zieh den Pfeil.")
      : PHONE_APP ? tr("Standort ist blockiert. Erlaube ihn für tiny maps in den Einstellungen deines Telefons oder zieh den Pfeil.")
      : tr("Standort nicht freigegeben. Erlaube ihn in den Website-Einstellungen deines Browsers oder zieh den Pfeil.")),
  })).catch((err) => { exploredMod = null; console.warn("explored", err); return null; });
}
$("exploredBtn").hidden = !exploredWanted();
$("setExplored").checked = exploredWanted();
$("setExplored").addEventListener("change", (e) => {
  const want = e.target.checked;
  exploredLoad().then((m) => { if (m) m.setFromSettings(want); else e.target.checked = exploredWanted(); });
});
$("exploredBtn").addEventListener("click", () => { if (!exploredMod) exploredLoad().then((m) => m?.view(true)); });
if (exploredWanted()) { map.once("idle", () => setTimeout(exploredLoad, 1500)); setTimeout(exploredLoad, 10000); }
addEventListener("tinymaps", (e) => {
  const m = e.detail || {};
  if (m.kind === "explored.fixes" && Array.isArray(m.fixes) && exploredWanted()) exploredLoad().then((x) => x?.feed(m.fixes));
});
// the world map: Miniatur comes and goes as the view nears the ground outside the countries with aerial photos (and
// the settings say where it works)
if (WORLD) {
  map.on("moveend", () => { if (lookWanted() !== lookOn()) applyLook(); });
}
// the budget belongs to one version of the tile set: when OpenFreeMap publishes a new one, the kept tiles are
// stale and the count starts again (stored as "version bytes")
const bgKey = "tv-bg-bytes";
let bgVersion = "";
const bgSave = () => localStorage.setItem(bgKey, `${bgVersion} ${bg.bytes}`);
const lonLatToTile = (z, lon, lat) => { const n = 2 ** z; return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n)]; };
function planBackground() {
  if (!bg.tpl) return;
  const c = map.getCenter(), key = `${c.lng.toFixed(1)},${c.lat.toFixed(1)}`;
  if (key === bg.planned) return;
  bg.planned = key;
  const q = [];
  const tile = (z, x, y) => ({ url: bg.tpl.replace("{z}", z).replace("{x}", x).replace("{y}", y), id: `t${z}/${x}/${y}` });
  if (WORLD) {
    // the whole globe at zoom 1 and 2 (20 tiles, about 10 MB: these coarse tiles carry the whole world), then zoom 3
    // to 5 around where you look. Turning the globe or zooming out then draws from the device.
    for (let z = 1; z <= 5; z++) {
      const n = 2 ** z, [cx, cy] = lonLatToTile(z, c.lng, Math.max(-80, Math.min(80, c.lat))), r = z <= 2 ? n : z === 3 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const x = ((cx + dx) % n + n) % n, y = cy + dy;
        if (y < 0 || y >= n || (z <= 2 && (Math.abs(dx) > n / 2 || dy < -cy || dy >= n - cy))) continue;
        q.push({ ...tile(z, x, y), d: z * 100 + Math.max(Math.abs(dx), Math.abs(dy)) });
      }
    }
    const seen = new Set();
    bg.queue = q.filter((t) => !bg.done.has(t.id) && !seen.has(t.id) && seen.add(t.id)).sort((a, b) => a.d - b.d);
    pumpBackground();
    return;
  }
  // all Austria from zoom 5 to 10 (about 20 MB), coarse levels first, each level nearest first
  // (zoom 5 and 6 are already fetched at the start, see below)
  for (let z = 5; z <= 10; z++) {
    const [x0, y0] = lonLatToTile(z, 9.5, 49.02), [x1, y1] = lonLatToTile(z, 17.16, 46.37), [cx, cy] = lonLatToTile(z, c.lng, c.lat);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) q.push({ ...tile(z, x, y), d: (z - 5) * 20 + Math.max(Math.abs(x - cx), Math.abs(y - cy)) * (z >= 9 ? 1 : 0) });
  }
  // and zoom 11 a few tiles around where you look
  { const [cx, cy] = lonLatToTile(11, c.lng, c.lat);
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) q.push({ ...tile(11, cx + dx, cy + dy), d: 30 + Math.max(Math.abs(dx), Math.abs(dy)) }); }
  if (META) {
    const C = META.cell, have = META.have;
    const cx = Math.floor(c.lng / C), cy = Math.floor(c.lat / C);
    for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) {
      const k = `${cx + dx}_${cy + dy}`;
      if (have.has(k) && !CELLS.has(k)) q.push({ url: `/data/at/c/${k}.json?v=${DV}`, id: `c${k}`, d: 25 + Math.max(Math.abs(dx), Math.abs(dy)) * 2 });
    }
  }
  bg.queue = q.filter((x) => !bg.done.has(x.id)).sort((a, b) => a.d - b.d);
  pumpBackground();
}
// the offline pack (where you are) goes first and has its own, larger allowance; the general crawl stays small
function quiet() {
  const pack = bg.pack.length > 0;
  return !document.hidden && !map.isMoving() && !nav.on && !saveData() && !map.getCanvasContainer().matches(":active")
    && (pack ? bg.visit < bg.packBudget : bg.bytes < bg.budget && bg.visit < bg.perVisit);
}
function pumpBackground() {
  while (bg.running < 1 && (bg.pack.length || bg.queue.length) && quiet()) {
    const job = (bg.pack.length ? bg.pack : bg.queue).shift();
    if (bg.done.has(job.id)) continue;
    bg.done.add(job.id);
    bg.running++;
    const go = () => fetch(job.url, { mode: "cors", credentials: "same-origin", priority: "low" })
      .then(async (r) => { const b = await r.arrayBuffer(); bg.bytes += b.byteLength; bg.visit += b.byteLength; })
      .catch(() => bg.done.delete(job.id))
      .finally(() => { bg.running--; bgSave(); setTimeout(() => idle(pumpBackground), 250); });
    idle(go);
  }
}
const idle = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 300));
fetch(TILES).then((r) => r.json()).then((j) => {
  bg.tpl = j.tiles?.[0] || null;
  bgVersion = bg.tpl?.match(/\/planet\/([^/]+)\//)?.[1] || "";
  const [v, b] = (localStorage.getItem(bgKey) || "").split(" ");
  bg.bytes = v === bgVersion ? +b || 0 : 0;
}).catch(() => {});
// start only once the page has settled after loading, then follow where you look
map.once("idle", () => setTimeout(() => { onViewIdle(() => idle(planBackground)); idle(planBackground); }, 3000));
document.addEventListener("visibilitychange", () => { if (!document.hidden) idle(pumpBackground); });

/* ---------- churches in 3D: walls, spires, gables, domes and onions from OpenStreetMap (scripts/churches.py) ----------
   Loaded only when you look at a city up close in 3D; the plain blocks of those buildings are left out then. */
function cityNear(c) {
  let best = null, bd = 25000;
  for (const city of Object.values(CITIES)) if (city.mode !== "tiles") { const d = dist(c.lng, c.lat, city.start[0], city.start[1]); if (d < bd) { bd = d; best = city; } }
  return best;
}
async function loadChurches() {
  // (not while flying along: a city's churches came in as the chase camera passed near it, half a second's work on a
  // phone in the middle of the flight; they come when one looks at the city again)
  if (flying || map.getZoom() < 14 || map.getPitch() < 8 || !map.getLayer("haus-3d")) return;
  const city = cityNear(map.getCenter());
  if (!city || churches.loaded.has(city.slug)) return;
  churches.loaded.add(city.slug);
  const d = await fetch(`/data/${city.slug}/churches.json?v=${DV}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) return;
  churches.hide.push(...d.hide); churches.feats.push(...d.features);
  if (!map.getSource("kirchen")) {
    map.addSource("kirchen", { type: "geojson", data: { type: "FeatureCollection", features: churches.feats } });
    map.addLayer({ id: "kirchen", type: "fill-extrusion", source: "kirchen", minzoom: 14,
      paint: { "fill-extrusion-color": ["get", "c"], "fill-extrusion-base": ["get", "b"], "fill-extrusion-height": ["get", "h"],
               "fill-extrusion-vertical-gradient": true, "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, 1] } }, "route-casing");
  } else map.getSource("kirchen").setData({ type: "FeatureCollection", features: churches.feats });
  // (a match is a lookup per building; "in" over thousands of ids was a scan)
  map.setFilter("haus-3d", houseFilter());
  bkmShown = ""; bkmUpdate();   // the city's model leaves out the new churches' place
}
onViewIdle(loadChurches);

/* ---------- landmarks as 3D models (site/landmarks.mjs, scripts/landmarks.py): the Parlament, the Rathaus, the
   Hofburg and the government's buildings in Wien, from city zoom, in 3D, with or without the detailed
   buildings. Each model is loaded once it comes into view and takes the place of its plain blocks ---------- */
function maybeLandmarks() {
  if (landmarks || lmLoading || WORLD || map.getZoom() < 13 || !inWien(map.getCenter().toArray())) return;
  lmLoading = true;
  import(`./landmarks.mjs?v=${V}`).then((m) => {
    landmarks = m.startLandmarks(map, maplibregl, {
      index: `/data/wien/landmarks.json?v=${DV}`, file: (id) => `/data/wien/landmarks/${id}.bin?v=${DV}`,
      // (with the vehicles' models: before them, both tested against the houses' depth; in Miniatur and Realistisch
      // under their roof pass, which gives the models' roofs the photo, and their lens)
      beforeId: () => (map.getLayer("mini-roof") ? "mini-roof" : map.getLayer("real-roof") ? "real-roof" : map.getLayer("vehicles") ? "vehicles" : map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id),
      // the look's treatment (see landmarkStyle)
      style: landmarkStyle,
      // a model ready: the tiles' houses and the building model's parts it stands in for step aside
      // (a model just loaded; without one, only more of the tiles' houses found under the models)
      onReady: (lm) => { if (map.getLayer("haus-3d") && !bkmActive) map.setFilter("haus-3d", houseFilter()); if (lm) { bkmShown = ""; bkmUpdate(); } },
      onTap: landmarkCard,
      tiles: { source: "omt", layer: "building" },
    });
  }).catch(() => {}).finally(() => { lmLoading = false; });
}
onViewIdle(maybeLandmarks);
// how the map's look wants the models drawn: only when tilted into 3D (from straight above the flat building layer or
// the aerial photo shows every roof evenly); in Miniatur and Realistisch the walls in their stone and the roofs wearing
// the photo while the look's roof pass runs (else plain), at Realistisch's light of the hour
function landmarkStyle() {
  const id = lookOn(), L = LOOKS[id]?.on, tilted = navTilt || map.getPitch() > 8;
  if (!L || !LOOKS[id]?.photo) return { draw: tilted };
  return { photo: true, draw: tilted, key: !!L.keyed, lit: L === real ? L.lit ?? 1 : 1 };
}
// a landmark's card: the places' own entry of that name and kind close by when there is one (not the stop named
// after it), else its name and address
function landmarkCard(lm) {
  const near = FEATS.find((f) => f.properties.name === lm.name && f.properties.k === (lm.kind || "sehenswert") && dist(f.geometry.coordinates[0], f.geometry.coordinates[1], lm.at[0], lm.at[1]) < 250);
  if (near) return openCard(near);
  const c = Math.max(0, CATS.findIndex((x) => x.key === (lm.kind || "sehenswert"))), key = "lm:" + lm.id;
  if (lm.addr) DET.set(key, [null, lm.addr]);
  openCard({ type: "Feature", geometry: { type: "Point", coordinates: lm.at.slice() }, properties: { c, d: lm.addr ? key : -1, k: CATS[c]?.key, name: lm.name } });
}

/* ---------- after the first picture: the coarse underlay for all Austria and the furthest zoom-out ring ---------- */
// (these 25 tiles weigh about 5 MB: not on mobile data, and only once the flight has landed and its own tiles are in,
// five seconds later, so they do not share the line with what is on screen)
const furthestRing = () => {
  if (introMoving || !map.areTilesLoaded()) return map.once("idle", furthestRing);
  setTimeout(() => idle(() => {
  if (WORLD) return;
  if (!bg.tpl || metered()) return;
  const urls = [];
  // the tiles the furthest zoom-out of this page will need around the view
  const zf = Math.floor(map.getMinZoom()), c = map.getCenter(), [cx, cy] = lonLatToTile(zf, c.lng, c.lat);
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) urls.push([`t${zf}/${cx + dx}/${cy + dy}`, zf, cx + dx, cy + dy]);
  let i = 0;
  const next = () => {
    if (i >= urls.length) return;
    const [id, z, x, y] = urls[i++];
    if (bg.done.has(id)) return next();
    bg.done.add(id);
    fetch(bg.tpl.replace("{z}", z).replace("{x}", x).replace("{y}", y), { mode: "cors", credentials: "same-origin", priority: "low" })
      .then((r) => r.arrayBuffer()).then((b) => { bg.bytes += b.byteLength; }).catch(() => bg.done.delete(id)).finally(next);
  };
  next(); next();
  }), 5000);
};
map.once("idle", () => setTimeout(furthestRing, 400));

if (UNDERLAY_MODE) map.once("idle", () => {
  for (const l of map.getStyle().layers) {
    // only areas: lines (roads, rails, borders) are always drawn sharp by the live map on top
    const keep = /^(bg|block|bahngrund|acker|weinberg|wald|wiese|friedhof|park|sport|ufer|wasser|bach)$/.test(l.id);
    if (!keep) map.setLayoutProperty(l.id, "visibility", "none");
  }
  map.once("idle", () => { window.__tvUnderlayReady = true; });
  map.triggerRepaint();
});

/* ---------- easter egg: the wanted level, counted in Würstel (five of them). Tap a police station five times for the
   first, every further tap one more; driving over 140 km/h in navigation earns one too. Two quiet minutes and they
   blink and are gone. ---------- */
const WANTED_MAX = 5;
// a Wiener Würstel with mustard, lying at a slant like the hot dog of the Würstelstand blip, but bare and steeper:
// round-capped strokes on one arc (the dark rim, the skin, a shine, a mustard wave) and the two twisted ends, so it
// stays round at 22 px. app.css colours the parts: an earned one in colour, the others a grey silhouette (Bogen: page
// Fahndungsstufe)
const WURST = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round">'
  + '<path class="w-end" d="M3.7 18.6l-.9.3m15.8-15.2l.3-.9" stroke-width="1.9"/>'
  + '<path class="w-rim" d="M6.2 17.8Q15 15 17.8 6.2" stroke-width="7.2"/><path class="w-skin" d="M6.2 17.8Q15 15 17.8 6.2" stroke-width="5.4"/>'
  + '<path class="w-shine" d="M8.8 15.6Q13.2 13.2 15.6 8.8" stroke-width="1.1"/>'
  + '<path class="w-senf" d="M10.1 16.1 10.7 16.3 11.2 16.2 11.5 15.8 11.5 15.2 11.6 14.5 11.8 14.1 12.2 14 12.9 14.1 13.5 14.2 14 14 14.2 13.5 14.1 12.9 14 12.2 14.1 11.8 14.5 11.6 15.2 11.5 15.8 11.5 16.2 11.2 16.3 10.7 16.1 10.1" stroke-width="1.1"/>'
  + '</g></svg>';
let wanted = 0, wantedT = 0, everWanted = false, wantedAt = null;
function setWanted(n, msg) {
  const before = wanted;
  wanted = Math.max(0, Math.min(WANTED_MAX, n));
  const box = $("wanted");
  box.hidden = wanted === 0;
  box.setAttribute("aria-label", tr("Fahndungsstufe {n} von {max}", { n: wanted, max: WANTED_MAX }));
  // (the one just earned gets "new" and wobbles once as it is drawn)
  box.innerHTML = Array.from({ length: WANTED_MAX }, (_, i) => `<span class="${i < wanted ? "on" : "off"}${wanted > before && i === wanted - 1 ? " new" : ""}">${WURST}</span>`).join("");
  document.documentElement.classList.toggle("hunted", wanted > 0);
  siren(wanted > 0 && n > 0, wanted);
  if (wanted > before) radio(wanted);
  if (wanted === 0 && msg === tr("Fahndung abgeschüttelt")) radio("clear");
  if (msg) { const c = $("cheat"); c.textContent = msg; c.hidden = false; clearTimeout(setWanted.t); setWanted.t = setTimeout(() => { c.hidden = true; }, 2200); }
  clearTimeout(wantedT); clearTimeout(setWanted.fade);
  box.classList.remove("fading");
  evade.out = false; clearTimeout(evade.t);
  drawZone();
  if (wanted > 0) {
    everWanted = true;
    setWanted.fade = setTimeout(() => box.classList.add("fading"), 110000);
    wantedT = setTimeout(() => setWanted(0, tr("Fahndung abgeschüttelt")), 120000);
  }
}
let copTaps = [];
// five quick taps on a police station for the first Würstel; once you are wanted, every tap adds one more
function copTap(at) {
  const now = Date.now();
  if (at) wantedAt = at.slice(); // the search area is centred where the police last saw you
  // once you have been wanted on this visit, a single tap is enough again
  if (wanted > 0 || everWanted) { setWanted(wanted + 1, wanted + 1 >= WANTED_MAX ? tr("Fahndungsstufe: Maximum") : wanted === 0 ? tr("Gesucht") : ""); return; }
  if (copTaps.length && now - copTaps[copTaps.length - 1] > 2500) copTaps = [];
  copTaps.push(now);
  if (copTaps.length >= 5) { copTaps = []; setWanted(1, tr("Gesucht")); }
}
// any other blip tapped again and again, quickly: it answers, and then once more, out loud
const poked = { key: "", n: 0, t: 0 };
const pokeKey = (f) => f.geometry.coordinates.map((v) => v.toFixed(5)).join(",");
function poke(f) {
  const key = pokeKey(f), now = Date.now();
  if (key !== poked.key || now - poked.t > 2500) { poked.key = key; poked.n = 0; }
  poked.t = now; poked.n++;
  const say = (msg) => { const c = $("cheat"); c.textContent = msg; c.hidden = false; clearTimeout(setWanted.t); setWanted.t = setTimeout(() => { c.hidden = true; }, 2600); };
  if (poked.n === 5) say(tr("Hör auf, oder ich ruf die Polizei!"));
  else if (poked.n === 9) { say(tr("Ich hab dich gewarnt.")); wail(); }
}
// one pass of the siren, a few seconds, then it fades (the speaker button mutes it, as it does the sirens)
async function wail() {
  if (!voice.on) return;
  try {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    const ctx = (sirenState.ctx ??= new (window.AudioContext || window.webkitAudioContext)());
    if (!sirenState.master) { sirenState.master = ctx.createGain(); sirenState.master.connect(ctx.destination); }
    ctx.resume?.();
    const buf = await sfxBuffer("a"), src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime + 0.05;
    src.buffer = buf; src.connect(g).connect(sirenState.master);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.6, t + 0.3); g.gain.setValueAtTime(0.6, t + 3.2); g.gain.linearRampToValueAtTime(0, t + 4.8);
    src.start(t); src.stop(t + 5);
  } catch (err) { console.warn("siren", err); }
}
// a double click on a blip opens it, it never zooms the map in (quick taps are for the blip's own surprises)
map.on("dblclick", (e) => { if (blipAt(e.point, lastPointer === "touch")) e.preventDefault(); });

/* ---------- a route that leaves Austria: the land over there shows through a dark veil, like a game area you may not enter ---------- */
let AT_RING = null;
fetch(`/data/at/outline.json?v=${DV}`).then((r) => r.json()).then((fc) => { AT_RING = fc.features[0].geometry.coordinates[0]; }).catch(() => {});
let abroad = false;
function showAbroad(on) {
  if (on === abroad || !map.getLayer("x-land") || !map.getLayer("aussen")) return;
  abroad = on;
  for (const id of ["x-land", "x-block", "x-wald", "x-wasser", "x-strasse"]) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  map.setPaintProperty("aussen", "fill-color", on ? "rgba(10,18,30,0.58)" : "#2E91B0");
  if (map.getLayer("meer")) map.setLayoutProperty("meer", "visibility", on ? "none" : "visible");
}
function leavesAustria(lines) {
  if (!AT_RING) return false;
  // (only for the land beyond the border on the map: Austria's outline at every sixth corner, its box first, and some
  // 300 points of the route. All of both took 90 ms on a phone for a route of 200 km)
  const ring = (leavesAustria.ring ??= AT_RING.filter((_, i) => i % 6 === 0)), box = (leavesAustria.box ??= ring.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]));
  for (const line of lines) {
    const step = Math.max(4, Math.ceil(line.length / 300));
    for (let i = 0; i < line.length; i += step) {
      const [x, y] = line[i];
      if (x < box[0] || x > box[2] || y < box[1] || y > box[3] || !inRing(line[i], ring)) return true;
    }
  }
  return false;
}

/* ---------- offline: what matters where you are stays on the device ----------
   Where you are (once you show your position) and where you linger: the streets around down to street level, in
   Austria the places with their hours and addresses too, and the country you are in at overview zooms. It goes
   quietly at low priority, never while you move the map or navigate, and not on a data-saving connection; the
   service worker keeps it, so the map still works there when the network drops. */
const packed = new Set();
let LAND_BOXES = null;
async function offlinePack(p, near) {
  if (!bg.tpl || saveData()) return;
  const key = `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  if (packed.has(key)) return;
  packed.add(key);
  const q = [], tile = (z, x, y) => ({ url: bg.tpl.replace("{z}", z).replace("{x}", x).replace("{y}", y), id: `t${z}/${x}/${y}` });
  const rings = near ? { 10: 1, 11: 1, 12: 2, 13: 3, 14: 4 } : { 11: 1, 12: 1, 13: 2, 14: 2 };
  for (const z in rings) {
    const [cx, cy] = lonLatToTile(+z, p[0], p[1]), r = rings[z];
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) q.push({ ...tile(+z, cx + dx, cy + dy), d: +z + Math.max(Math.abs(dx), Math.abs(dy)) });
  }
  // in Austria: the places around, with their details (hours, address, lines) for the cards
  if (META) {
    const C = META.cell, have = META.have, cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C), r = near ? 2 : 1;
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const k = `${cx + dx}_${cy + dy}`;
      if (!have.has(k)) continue;
      q.push({ url: `/data/at/c/${k}.json?v=${DV}`, id: `c${k}`, d: 1 }, { url: `/data/at/d/${k}.json?v=${DV}`, id: `d${k}`, d: 2 });
    }
  }
  // the whole country you are in, at overview zooms (Austria has its own, larger crawl already)
  if (near) {
    LAND_BOXES ??= await fetch(`/data/welt/laender.json?v=${DV}`).then((r) => r.json()).catch(() => []);
    const inside = LAND_BOXES.filter((c) => { const b = c.mb || c.bbox; return p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]; })
      .sort((a, b) => ((a.mb || a.bbox)[2] - (a.mb || a.bbox)[0]) * ((a.mb || a.bbox)[3] - (a.mb || a.bbox)[1]) - ((b.mb || b.bbox)[2] - (b.mb || b.bbox)[0]) * ((b.mb || b.bbox)[3] - (b.mb || b.bbox)[1]))[0];
    if (inside && inside.id !== "AUT") {
      const b = inside.mb || inside.bbox;
      for (let z = 5; z <= 8; z++) {
        const [x0, y0] = lonLatToTile(z, b[0], b[3]), [x1, y1] = lonLatToTile(z, b[2], b[1]);
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 120) break; // a huge country: only as far as it stays reasonable
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) q.push({ ...tile(z, x, y), d: 20 + z });
      }
    }
  }
  const seen = new Set(bg.pack.map((j) => j.id));
  bg.pack.push(...q.filter((j) => !bg.done.has(j.id) && !seen.has(j.id) && seen.add(j.id)).sort((a, b) => a.d - b.d));
  pumpBackground();
}
// lingering on a place (the map rests for 8 s at street level) packs that place too
let lingerT = 0;
map.on("movestart", () => clearTimeout(lingerT));
onViewIdle(() => { clearTimeout(lingerT); if (map.getZoom() >= 13 && !metered()) lingerT = setTimeout(() => { const c = map.getCenter(); offlinePack([c.lng, c.lat], false); }, 8000); });

/* ---------- zooming out: the coarser tiles are already here ----------
   Whenever the map rests, the tiles one to four levels coarser for the view and a margin around it are fetched
   at low priority (about 20 small files, mostly from the device's cache). A fast zoom out then only has to draw them,
   it never waits for the network, so no square patches show up while they arrive. */
const warmed = new Set();
let warmT = 0;
function warmCoarse() {
  if (!bg.tpl || nav.on || saveData() || document.hidden) return;
  const z0 = Math.floor(map.getZoom()), b = map.getBounds(), list = [];
  const w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth();
  for (let dz = 1; dz <= 4; dz++) {
    const z = Math.min(14, z0 - dz);
    if (z < 4) break;
    const pad = 0.5 * dz;
    const [x0, y0] = lonLatToTile(z, b.getWest() - w * pad, Math.min(85, b.getNorth() + h * pad));
    const [x1, y1] = lonLatToTile(z, b.getEast() + w * pad, Math.max(-85, b.getSouth() - h * pad));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = `${z}/${x}/${y}`; if (!warmed.has(k)) list.push(k); }
  }
  for (const k of list.slice(0, 40)) {
    warmed.add(k);
    const [z, x, y] = k.split("/");
    fetch(bg.tpl.replace("{z}", z).replace("{x}", x).replace("{y}", y), { mode: "cors", credentials: "same-origin", priority: "low" }).catch(() => warmed.delete(k));
  }
}
onViewIdle(() => { clearTimeout(warmT); if (metered()) return; warmT = setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(warmCoarse, { timeout: 1500 }) : warmCoarse()), 400); });

/* ---------- once the first picture is there: fetch the tiles the flight will land on, so the landing does not pop ---------- */
// (Not before the first picture: "low" priority only orders requests to one server, and these go to the tile server
// while the map's code and data come from here, so on a phone's line these 45 tiles, 5.6 MB in Wien, held up the
// map's own worker and first tiles by seconds. First the level it lands on, the middle tile before those around it,
// 9 tiles and about 3 MB; the coarser levels around the spot once it has landed and its own tiles are in.)
if (intro && !saveData()) map.once("idle", () => {
  if (!bg.tpl) return;
  const square = (z) => {
    const [cx, cy] = lonLatToTile(z, HOME.center[0], HOME.center[1]);
    for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]])
      fetch(bg.tpl.replace("{z}", z).replace("{x}", cx + dx).replace("{y}", cy + dy), { mode: "cors", credentials: "same-origin", priority: "low" }).catch(() => {});
  };
  const land = Math.min(14, Math.ceil(HOME.zoom));
  square(land);
  const rest = () => { if (introMoving || !map.areTilesLoaded()) return map.once("idle", rest); for (let z = land - 1; z >= Math.max(8, Math.floor(HOME.zoom) - 4); z--) square(z); };
  setTimeout(rest, 400);   // (the flight starts 350 ms after the first picture)
});

/* ---------- ?perf: frame times and tile waiting on the screen, so they can be read on any phone ---------- */
if (new URLSearchParams(location.search).has("perf")) {
  const box = document.createElement("pre");
  box.style.cssText = "position:absolute;left:8px;top:50%;z-index:20;margin:0;padding:8px 10px;background:rgba(5,8,13,.85);color:#9BE67A;font:12px/1.35 ui-monospace,monospace;pointer-events:none";
  $("app").append(box);
  let frames = [], last = performance.now(), moveEnd = 0, settled = 0;
  const loop = (t) => { frames.push(t - last); last = t; if (frames.length > 240) frames.shift(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  map.on("movestart", () => { frames = []; });
  map.on("moveend", () => { moveEnd = performance.now(); settled = 0; });
  map.on("idle", () => { if (moveEnd && !settled) settled = performance.now() - moveEnd; });
  setInterval(() => {
    const f = frames.slice(-120), avg = f.reduce((a, b) => a + b, 0) / Math.max(1, f.length);
    box.textContent = `fps      ${(1000 / avg).toFixed(0)}\nlongest  ${Math.round(Math.max(0, ...f))} ms\nover 50  ${f.filter((x) => x > 50).length} / ${f.length}\nsharp in ${settled ? Math.round(settled) + " ms" : "..."}\nzoom     ${map.getZoom().toFixed(1)}\nworkers  ${maplibregl.getWorkerCount?.() ?? "?"}`;
  }, 500);
}

/* ---------- sirens: police cars around you and, from the fourth Würstel, a helicopter (scripts/sirens.py).
   Each file is a 16 s loop plus its first 0.4 s again; copies are laid end to end and cross over inside that
   repeated part, so the loop has no seam. ---------- */
const SFX_LOOP = 16;
const sirenState = { ctx: null, master: null, layers: {}, buffers: {}, timer: 0 };
const LAYERS = { a: "siren-a", b: "siren-b", h: "heli" };
async function sfxBuffer(key) {
  const ctx = sirenState.ctx;
  sirenState.buffers[key] ??= fetch(`/sfx/${LAYERS[key]}.mp3?v=${DV}`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b));
  return sirenState.buffers[key];
}
function layerPlay(key, buf) {
  const ctx = sirenState.ctx, L = sirenState.layers[key];
  const start = (t) => {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.connect(g).connect(L.gain);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.25);
    src.start(t);
    if (L.prev) { L.prev.g.gain.setValueAtTime(1, t); L.prev.g.gain.linearRampToValueAtTime(0, t + 0.25); L.prev.src.stop(t + 0.35); }
    L.prev = { src, g }; L.next = t + SFX_LOOP;
  };
  start(ctx.currentTime + 0.05);
  L.tick = setInterval(() => { if (L.next - ctx.currentTime < 1.5) start(L.next); }, 500);
}
async function siren(on, level) {
  if (!voice.on) on = false; // the speaker button in navigation mutes this too
  // play through the iPhone's silent switch, as the navigation voice does
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
  const ctx = (sirenState.ctx ??= new (window.AudioContext || window.webkitAudioContext)());
  if (!sirenState.master) { sirenState.master = ctx.createGain(); sirenState.master.connect(ctx.destination); }
  ctx.resume?.();
  // which layers at which level, and how loud
  const want = on ? { a: level >= 1 ? 0.55 + 0.07 * level : 0, b: level >= 3 ? 0.45 + 0.08 * (level - 3) : 0, h: level >= 4 ? 0.5 + 0.1 * (level - 4) : 0 } : { a: 0, b: 0, h: 0 };
  for (const key of Object.keys(LAYERS)) {
    let L = sirenState.layers[key];
    if (want[key] > 0 && !L) {
      L = sirenState.layers[key] = { gain: ctx.createGain() };
      L.gain.gain.value = 0; L.gain.connect(sirenState.master);
      try { layerPlay(key, await sfxBuffer(key)); } catch (err) { console.warn("siren", err); }
    }
    if (!L) continue;
    L.gain.gain.setTargetAtTime(want[key], ctx.currentTime, want[key] ? 0.25 : 0.6);
    if (!want[key]) {
      setTimeout(() => { if (sirenState.layers[key] === L && L.gain.gain.value < 0.02) { clearInterval(L.tick); try { L.prev?.src.stop(); } catch {} L.gain.disconnect(); delete sirenState.layers[key]; } }, 3500);
    }
  }
}
function duck(on) { const m = sirenState.master; if (m) m.gain.setTargetAtTime(on ? 0.3 : 1, sirenState.ctx.currentTime, 0.15); }

/* ---------- police radio: dispatcher and officer voices made with Qwen3-TTS VoiceDesign (German and English), run through a radio filter.
   Three lines per level, picked at random without repeats; a line comes a moment after the Würstel, never cuts another
   one off, and if the level rose meanwhile the newest level speaks. ---------- */
const radioState = { el: null, playing: false, want: null, timer: 0, last: "" };
function radio(key) {
  if (!voice.on) return;
  radioState.want = key;
  if (radioState.playing) return; // it plays when the current line ends
  clearTimeout(radioState.timer);
  radioState.timer = setTimeout(radioPlay, 1500 + Math.random() * 2500);
}
function radioPlay() {
  const key = radioState.want; radioState.want = null;
  if (key == null || !voice.on) return;
  const n = key === "clear" ? 7 : key;
  const pick = ["a", "b", "c"].map((v) => `r${n}${v}`).filter((f) => f !== radioState.last);
  const file = pick[Math.floor(Math.random() * pick.length)];
  radioState.last = file;
  try {
    // German on German pages, English everywhere else
    const el = (radioState.el = new Audio(`/sfx/${LANG === "de" ? "" : "en/"}${file}.mp3?v=${DV}`));
    radioState.playing = true;
    const done = () => {
      radioState.playing = false; duck(false);
      if (radioState.want != null) radioState.timer = setTimeout(radioPlay, 800 + Math.random() * 1500);
    };
    el.addEventListener("playing", () => duck(true));
    el.addEventListener("ended", done);
    el.addEventListener("error", done);
    el.play().catch(done);
  } catch { radioState.playing = false; }
}

// the open police card covers the station on a phone: taps on the card count like taps on the station
$("card").addEventListener("click", (e) => {
  if ($("card").dataset.kind === "polizei" && !e.target.closest("button, a")) copTap(cardPlace?.pos);
  // (any other place's card too, once its blip has been tapped quickly a few times: the card is in the way then)
  else if (cardPlace && !e.target.closest("button, a, input") && poked.n >= 2 && Date.now() - poked.t < 2500 && poked.key === cardPlace.pos.map((v) => v.toFixed(5)).join(",")) poke({ geometry: { coordinates: cardPlace.pos } });
});

/* ---------- the search area: a circle around where the police last saw you, flashing red and blue on
   the map and the minimap. Leave it (pan away, zoom out to another city) and stay out for five seconds to escape. ---------- */
const ZONE_KM = [0, 1.2, 2, 3, 4.5, 6, 8];
const evade = { out: false, t: 0 };
function zoneCircle(c, km) {
  const pts = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI;
    pts.push([c[0] + (km * 1000 * Math.cos(a)) / KX, c[1] + (km * 1000 * Math.sin(a)) / KY]);
  }
  return { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [pts] }, properties: {} },
    { type: "Feature", geometry: { type: "Point", coordinates: c }, properties: {} }] };
}
function zoneLayers(m) {
  if (!m || !m.isStyleLoaded?.() && !m.getSource("zone")) return;
  if (m.getSource("zone")) return;
  m.addSource("zone", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const below = m.getLayer("pois-3") ? "pois-3" : undefined; // under the blips
  // a soft red disc without an edge, and a solid red spot where you were last seen
  m.addLayer({ id: "zone-fill", type: "fill", source: "zone", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#E5383B", "fill-opacity": 0.36 } }, below);
  m.addLayer({ id: "zone-seen", type: "circle", source: "zone", filter: ["==", ["geometry-type"], "Point"],
    paint: { "circle-color": "#E5383B", "circle-opacity": 0.9, "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 4, 14, 14, 18, 30] } }, below);
}
function drawZone() {
  const data = wanted > 0 && wantedAt ? zoneCircle(wantedAt, ZONE_KM[wanted]) : { type: "FeatureCollection", features: [] };
  for (const m of [map, radar]) { if (!m) continue; try { zoneLayers(m); m.getSource("zone")?.setData(data); } catch {} }
  checkEvade();
}
function checkEvade() {
  if (!wanted || !wantedAt) return;
  const c = map.getCenter();
  const out = map.getZoom() < 9 || dist(c.lng, c.lat, wantedAt[0], wantedAt[1]) > ZONE_KM[wanted] * 1000;
  if (out === evade.out) return;
  evade.out = out;
  clearTimeout(evade.t);
  $("wanted").classList.toggle("fading", out);
  if (out) evade.t = setTimeout(() => setWanted(0, tr("Fahndung abgeschüttelt")), 5000);
}
let evadeCheckT = 0;
map.on("move", () => { const now = performance.now(); if (wanted && now - evadeCheckT > 300) { evadeCheckT = now; checkEvade(); } });
map.on("moveend", () => { if (wanted) checkEvade(); });

/* ---------- screen values under "Quellen", so a phone can report what it measures ---------- */
{
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none";
  document.body.append(probe);
  const line = document.createElement("span");
  line.className = "vp-info";
  $("credit").append(" ", line);
  const show = () => {
    const cs = getComputedStyle(probe), app = $("app").getBoundingClientRect();
    line.textContent = `Anzeige ${innerWidth}x${innerHeight}, Bildschirm ${screen.width}x${screen.height}, Karte ${Math.round(app.top)} bis ${Math.round(app.bottom)}, ` +
      `Rand oben ${parseInt(cs.paddingTop)} unten ${parseInt(cs.paddingBottom)}, ${IN_APP ? "App" : "Browser"}, verschoben ${Math.round(scrollY)}`;
    // the status bar test page (data-bar, see boot.js) says a little more, so one screenshot tells which of the ways
    // iOS sizes such an app this phone took (Bogen: page PWA Statusleiste)
    if (document.documentElement.dataset.barTest) {
      const h = (v) => { probe.style.height = v; const x = Math.round(probe.getBoundingClientRect().height); probe.style.height = "0"; return x; };
      // (Safari 26 and later name iOS 18.6 in the user agent whatever the version: its own version is nearer the truth)
      const vv = window.visualViewport, ios = navigator.userAgent.match(/Version\/(\d+)\.(\d+)(?:\.(\d+))?/) || navigator.userAgent.match(/OS (\d+)_(\d+)(?:_(\d+))? like Mac OS X/);
      const style = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content || "-";
      line.textContent += `; Test: Leiste ${style}, bar ${document.documentElement.dataset.bar || "-"}, Sichtfenster ${vv ? Math.round(vv.height) + " ab " + Math.round(vv.offsetTop) : "-"}, ` +
        `lvh ${h("100lvh")} dvh ${h("100dvh")} svh ${h("100svh")}, standalone ${navigator.standalone ? "ja" : "nein"}, Version ${ios ? ios.slice(1).filter(Boolean).join(".") : "-"}`;
    }
  };
  // (the test page shows its measures on the map itself, small, under the clock's band: one screenshot of the app tells
  // how iOS sized it; the real pages keep them in the sources line only)
  if (document.documentElement.dataset.barTest) {
    line.style.cssText = "position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 64px);z-index:40;padding:4px 6px;background:rgb(9 15 26 / .75);color:#fff;font:500 11px/1.35 system-ui,sans-serif;pointer-events:none";
    document.body.append(line);
    addEventListener("resize", () => setTimeout(show, 300));
  }
  $("creditToggle").addEventListener("click", show);
  show();
}

/* ---------- "Quellen": every source of the map, those behind what is on the screen first, each with its credit and
   licence (site/quellen.mjs, the data in site/sources.mjs; Bogen "tiny vienna", page "Quellen"). The footer's button
   and ?quellen (the legal pages link to it) open it; where the panel cannot load, the old line of sources (#credit)
   opens instead. now() is what the map shows, as sources.mjs relevant() reads it ---------- */
function sourcesLoad() {
  return import(`./quellen.mjs?v=${V}`).then((m) => {
    m.setup({ makeSheet, map, tr, locale: LOCALE, rtl: RTL, app: PHONE_APP, css: `/quellen.css?v=${V}`, button: () => $("creditToggle"),
      phone: () => innerWidth <= 640, world: () => WORLD, now: sourcesNow, links: sourcesLinks,
      national: () => import(`./miniatur.mjs?v=${V}`).then((p) => p.NATIONAL),
      screen: () => document.querySelector("#credit .vp-info")?.textContent || "" });
    return m;
  });
}
function toggleSources() {
  sourcesLoad().then((m) => m.toggle()).catch((e) => {
    console.warn("quellen", e);
    const open = !document.body.classList.contains("credits-open");
    document.body.classList.toggle("credits-open", open);
    $("creditToggle").setAttribute("aria-expanded", String(open));
  });
}
function sourcesNow() {
  const c = map.getCenter(), z = map.getZoom(), look = lookOn();
  const overAt = AT_AREA ? inRing([c.lng, c.lat], AT_AREA.coordinates[0]) : c.lng > AT_BOX[0][0] && c.lng < AT_BOX[1][0] && c.lat > AT_BOX[0][1] && c.lat < AT_BOX[1][1];
  let language = LANG;
  try { language = new Intl.DisplayNames([LOCALE], { type: "language" }).of(LANG) || LANG; } catch {}
  return {
    world: WORLD, austria: !WORLD || overAt, city: WORLD ? FOCUS?.slug || null : CITY.slug, vehCity,
    mini: { on: !!LOOKS[look]?.photo, ...miniSrc },
    trains: !!trains && trainsOn() && z >= TRAINS_FAR, rail: trains?.sources || null,
    air: !!AIR_BASE && !!air && airOn(), charge: !!document.getElementById("chargeCredit") && !$("chargeCredit").hidden,
    radar: !!map.getLayer("blitzer") && radarShown() && z >= 12.5, bkm: bkmActive, route: !!routeLine || nav.on,
    warn: !!$("warnCredit") && !$("warnCredit").hidden, pegel: !!$("pegelCredit") && !$("pegelCredit").hidden, feiertage: holidaysUsed(),
    events: !!evM && eventsOn() && evM.shown().some(([e]) => e.g === "wien"), eventsorg: !!evM && eventsOn() && evM.shown().some(([e]) => e.g === "org"),
    lang: LANG, voice: HAS_VOICE, asr: !!asrModel(),
    look, lookName: { spiel: "Spiel", mini: "Miniatur", real: "Realistisch", vektor: "Vektor", pergament: "Pergament", aufbau: "Aufbau", kartentisch: "Kartentisch", pixel: "Pixel" }[look] || "Spiel",
    place: FOCUS ? placeName(FOCUS.name) : CITY.name, language,
  };
}
// the links of the old line of sources and the footer, at the panel's end (the author, the list of places, the legal
// pages, the code): the footer's own, so a copy without legal pages has none here either
function sourcesLinks() {
  const out = [], link = (href, text, away) => {
    const a = Object.assign(document.createElement("a"), { href, textContent: text });
    if (away) { a.target = "_blank"; a.rel = "noopener"; a.append(Object.assign(document.createElement("span"), { className: "sr-only", textContent: ", " + tr("öffnet in neuem Tab") })); }
    out.push(a);
  };
  for (const a of $("foot").querySelectorAll('a[href="/impressum"], a[href="/datenschutz"]')) link(a.getAttribute("href"), a.textContent);
  const gh = $("foot").querySelector("a.gh");
  if (gh) link(gh.href, tr("Code auf GitHub"), true);
  const by = $("foot").querySelector("a.by");
  if (by) link(by.href, by.textContent, true);
  const orte = $("credit").querySelector('a[href="/orte/"]');
  if (orte) link("/orte/", orte.textContent);
  const px = $("credit").querySelector('#pixelLink a[href="/pixel/"]');
  if (px && CITY.slug === "wien" && !WORLD) link("/pixel/", px.textContent);
  return out;
}
if (new URLSearchParams(location.search).has("quellen")) toggleSources();

// the kind of a tile point, as the WORLD_KIND expression decides it
function worldKind(p) {
  const list = WORLD_KIND.slice(2, -1), v = p.subclass || "";
  for (let i = 0; i < list.length; i += 2) if (list[i] === v) return list[i + 1];
  return "";
}

/* ---------- the world: Antarctica's outline for its source ("ata") ---------- */
if (WORLD) fetch(`/data/welt/land/ATA.json?v=${DV}`).then((r) => r.json()).then(({ rings }) => {
  const set = () => map.getSource("ata")?.setData({ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: rings.map((r) => [r]) } });
  map.loaded() ? set() : map.once("load", set);
}).catch(() => {});


// the world's country and city names in this language (Natural Earth has 25 of them; the rest read English)
const WORLD_NAMES = WORLD && ["ar","bn","el","es-MX","fa","fr","he","hi","hu","id","it","ja","ko","nl","pl","pt","pt-BR","ru","sv","tr","uk","ur","vi","zh-CN","zh-TW"].includes(LANG)
  ? fetch(`/data/welt/names/${LANG}.json?v=${DV}`).then((r) => r.json()).catch(() => null) : Promise.resolve(null);
// (each file asked for once, however many parts of the page want it)
const WORLD_FILES = new Map();
// (a file that could not be read, as when a phone wakes and its network is not back yet, is asked again: up to five
// times, 2, 4, 8 ... seconds apart. Kept as a failure, the world's capitals stayed away until the page was reloaded)
const getWorld = (file, tries = 0) => fetch(`/data/welt/${file}?v=${DV}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .catch((err) => (tries < 5 ? new Promise((ok) => setTimeout(ok, 2000 * 2 ** tries)).then(() => getWorld(file, tries + 1)) : Promise.reject(err)));
const fetchWorld = (file, kind) => WORLD_FILES.get(file) || WORLD_FILES.set(file, Promise.all([getWorld(file), WORLD_NAMES]).then(([list, names]) => {
  if (names) list.forEach((c, i) => { const n = kind === "countries" ? names.countries[c.id] : names.cities[i]; if (n) c.n = { [LANG]: n }; });
  return list;
}).catch((err) => { WORLD_FILES.delete(file); throw err; })).get(file);
if (WORLD) fetchWorld("staedte.json", "cities").then((list) => { CAPS = list.filter((c) => c.s); document.dispatchEvent(new Event("capitals")); }).catch(() => { CAPS = []; });

/* ---------- the world: pick countries and they become an island (one or several neighbours together) ----------
   A search field with a short dropdown instead of a list of 240 countries; the picks sit as chips, live in the link
   (#land=AUT,DEU) and the rest of the world turns into sea, with shallow water only along the outer coast. */
if (WORLD) {
  const box = document.createElement("div");
  box.className = "land-pick";
  box.innerHTML = `<label class="land-label" for="landInput"></label><input id="landInput" type="search" autocomplete="off" spellcheck="false">
    <ul class="land-drop" hidden></ul><div class="land-chips"></div><div class="land-acts"><button type="button" class="land-cmp" hidden></button><button type="button" class="land-nb" hidden></button><button type="button" class="land-all" hidden></button></div>`;
  $("legend").insertBefore(box, $("legendList"));
  const input = box.querySelector("input"), drop = box.querySelector(".land-drop"), chips = box.querySelector(".land-chips");
  const nbBtn = box.querySelector(".land-nb"), allBtn = box.querySelector(".land-all"), cmpBtn = box.querySelector(".land-cmp");
  box.querySelector(".land-label").textContent = tr("Länder als Insel");
  input.placeholder = tr("Land suchen");
  nbBtn.textContent = tr("Nachbarn dazu");
  allBtn.textContent = tr("Ganze Welt");
  let LAND = [], byId = new Map();
  // (a country's own page, maps.nenaj.at/deutschland, is the world with that country picked: data-land)
  const picked = new Set((hashParams().get("land") || document.documentElement.dataset.land || "").split(",").filter(Boolean));
  COMPARE.on = hashParams().get("vgl") === "1";
  const shapes = new Map();
  const label = (c) => (LANG === "de" ? c.de : c.n?.[LANG] ?? c.en);
  const norm = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  // what people type besides the full name: the three-letter code (USA, AUT) and the usual short forms
  const ALIAS = { USA: "us amerika america united states", GBR: "uk england britain grossbritannien schottland wales", ARE: "uae vae emirate dubai",
    COD: "drc kongo congo", COG: "kongo congo", NLD: "holland", CZE: "tschechien czechia", RUS: "russland", KOR: "sudkorea south korea",
    PRK: "nordkorea north korea", CIV: "elfenbeinkuste ivory coast", MMR: "burma birma", TUR: "turkei turkiye", SWZ: "swasiland swaziland",
    MKD: "mazedonien macedonia", BIH: "bosnien bosnia", VAT: "vatikan vatican", TWN: "taiwan", PSE: "palastina palestine", VNM: "vietnam" };
  const names = (c) => (c._names ??= [c.de, c.en, label(c), c.id, ALIAS[c.id] || ""].map(norm));
  fetchWorld("laender.json", "countries").then((list) => {
    LAND = list; byId = new Map(list.map((c) => [c.id, c])); LAND_INFO = byId;
    for (const id of [...picked]) if (!byId.has(id)) picked.delete(id);
    render(); if (picked.size) map.loaded() ? apply(true) : map.once("load", () => apply(true));
  });
  function suggest() {
    const q = norm(input.value.trim());
    const hits = q ? LAND.filter((c) => !picked.has(c.id) && names(c).some((n) => n.includes(q))).sort((a, b) => (norm(label(a)).startsWith(q) ? 0 : 1) - (norm(label(b)).startsWith(q) ? 0 : 1)).slice(0, 7) : [];
    drop.replaceChildren(...hits.map((c) => { const li = document.createElement("li"); const b = document.createElement("button"); b.type = "button"; b.textContent = label(c); b.addEventListener("click", () => add(c.id)); li.append(b); return li; }));
    drop.hidden = !hits.length;
  }
  function add(id) {
    picked.add(id); input.value = ""; drop.hidden = true; render(); apply();
    // on a phone the keyboard goes away and the legend folds up, so the island is in view
    if (innerWidth <= 640 || innerHeight <= 500) { input.blur(); if (legend.dataset.open === "true") $("legendToggle").click(); }
  }
  function render() {
    chips.replaceChildren(...[...picked].map((id) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "land-chip"; b.textContent = label(byId.get(id)) + "  ×";
      b.title = tr("Entfernen"); b.addEventListener("click", () => { picked.delete(id); render(); apply(); });
      return b;
    }));
    const nb = new Set([...picked].flatMap((id) => byId.get(id)?.nb || []).filter((id) => !picked.has(id) && byId.has(id)));
    nbBtn.hidden = !nb.size; nbBtn.onclick = () => { for (const id of nb) picked.add(id); render(); apply(); };
    allBtn.hidden = !picked.size; allBtn.onclick = () => { picked.clear(); render(); apply(); };
    // two countries or more: move them side by side at their true size (or back to where they are)
    if (picked.size < 2) COMPARE.on = false;
    cmpBtn.hidden = picked.size < 2;
    cmpBtn.textContent = tr(COMPARE.on ? "Echte Lage" : "Größen vergleichen");
    cmpBtn.setAttribute("aria-pressed", String(COMPARE.on));
    cmpBtn.onclick = () => { COMPARE.on = !COMPARE.on; render(); apply(); };
  }
  input.addEventListener("input", suggest);
  // Tab completes the highlighted suggestion, the arrows move through the list, Enter takes it
  let hi = 0;
  const mark = () => { const bs = [...drop.querySelectorAll("button")]; bs.forEach((b, i) => b.classList.toggle("hi", i === hi)); return bs; };
  input.addEventListener("input", () => { hi = 0; mark(); });
  input.addEventListener("keydown", (e) => {
    const bs = drop.hidden ? [] : mark();
    if (e.key === "ArrowDown" && bs.length) { e.preventDefault(); hi = (hi + 1) % bs.length; mark(); }
    else if (e.key === "ArrowUp" && bs.length) { e.preventDefault(); hi = (hi - 1 + bs.length) % bs.length; mark(); }
    else if (e.key === "Tab" && bs.length && !e.shiftKey) {
      e.preventDefault();
      const name = bs[hi].textContent;
      if (input.value.toLowerCase() === name.toLowerCase()) bs[hi].click(); // a second Tab takes it
      else { input.value = name; suggest(); hi = 0; mark(); }
    }
    else if (e.key === "Enter" && bs.length) { e.preventDefault(); bs[hi].click(); }
    else if (e.key === "Escape") drop.hidden = true;
  });
  input.addEventListener("blur", () => setTimeout(() => { drop.hidden = true; }, 150));

  const emptyFC = { type: "FeatureCollection", features: [] };
  let clipLoad = null;
  const clipper = () => (clipLoad ??= new Promise((ok, no) => {
    if (window.polygonClipping) return ok(window.polygonClipping);
    const sc = document.createElement("script"); sc.src = `/polygon-clipping.min.js?v=${V}`; sc.onload = () => ok(window.polygonClipping); sc.onerror = no; document.head.append(sc);
  }));
  // the shallow band lies outside the coast; the flat comparison view turns the rings the other way round
  const SHALLOW_OFFSET = (s) => ["interpolate", ["linear"], ["zoom"], 2, 3 * s, 6, 9 * s, 10, 15 * s, 14, 22 * s];
  function ensureLayers() {
    if (map.getSource("w-mask")) return;
    map.addSource("w-mask", { type: "geojson", data: emptyFC });
    map.addSource("w-coast", { type: "geojson", data: emptyFC });
    map.addSource("w-insel", { type: "geojson", data: emptyFC });
    // the island's own ground, right above the background (which turns sea blue while an island is picked, poles too)
    map.addLayer({ id: "w-insel", type: "fill", source: "w-insel", paint: { "fill-color": C.land } }, map.getStyle().layers[1]?.id);
    map.addLayer({ id: "w-aussen", type: "fill", source: "w-mask", paint: { "fill-color": "#2E91B0" } });
    map.addLayer({ id: "w-flach", type: "line", source: "w-coast", layout: { "line-join": "round" },
      paint: { "line-color": "#45A9C6", "line-blur": ["interpolate", ["linear"], ["zoom"], 2, 3, 8, 10, 14, 16],
               "line-width": ["interpolate", ["linear"], ["zoom"], 2, 6, 6, 18, 10, 30, 14, 44], "line-offset": SHALLOW_OFFSET(-1) } });
    // comparing sizes: a soft glow of its own colour round every part of a country, so Alaska reads as the USA
    map.addSource("w-glow", { type: "geojson", data: emptyFC });
    // three solid bands, lighter outwards (a blurred line streaks at sharp corners)
    for (const [id, col, w] of [["w-glow3", "c3", 1], ["w-glow2", "c2", 0.66], ["w-glow", "c1", 0.36]])
      map.addLayer({ id, type: "line", source: "w-glow", layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": ["get", col], "line-width": ["interpolate", ["linear"], ["zoom"], 1, 14 * w, 4, 28 * w, 8, 46 * w] } });
    map.addLayer({ id: "w-sand", type: "line", source: "w-coast", layout: { "line-join": "round" },
      paint: { "line-color": "#D4C69A", "line-width": ["interpolate", ["linear"], ["zoom"], 2, .8, 8, 1.8, 14, 3] } });
    // routes and the player stay above the sea, and so does everything drawn in 3D of its own: the aircraft, the trains and
    // the city's vehicles (custom layers made before the island's sea; the sea covered an aircraft flying along over it)
    for (const id of ["route-casing", "route", "route-fuss", "transit-line", "player-shadow", "player"]) if (map.getLayer(id)) map.moveLayer(id);
    for (const l of map.getStyle().layers || []) if (l.type === "custom") map.moveLayer(l.id);
  }
  // ?test: an outside script (the video) can set the island directly, without the camera moving
  if (new URLSearchParams(location.search).has("test")) window.__island = async (ids) => {
    picked.clear(); for (const id of ids) if (byId.has(id)) picked.add(id);
    render(); await apply(true, true);
  };
  let cmpTags = [], baseMinZoom = null, cityList = null;
  // Size comparison, flat on the open sea: each country drawn equal-area around its own middle (Lambert azimuthal),
  // laid side by side, and put on the map so that the flat Mercator view shows them without distortion
  // (x becomes longitude, y the Mercator latitude of the same distance). Areas stay exact, shapes as on a globe.
  const R2D = 180 / Math.PI, RE = 6371.0088;
  const ringKm2 = (r) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += (r[i + 1][0] - r[i][0]) / R2D * (2 + Math.sin(r[i][1] / R2D) + Math.sin(r[i + 1][1] / R2D)); return Math.abs(a * 6378.137 * 6378.137 / 2); };
  function laea([l0, p0]) {
    const sp0 = Math.sin(p0 / R2D), cp0 = Math.cos(p0 / R2D);
    return ([l, p]) => { const dl = (l - l0) / R2D, sp = Math.sin(p / R2D), cp = Math.cos(p / R2D);
      const k = Math.sqrt(2 / Math.max(1e-9, 1 + sp0 * sp + cp0 * cp * Math.cos(dl)));
      return [RE * k * cp * Math.sin(dl), RE * k * (cp0 * sp - sp0 * cp * Math.cos(dl))]; };
  }
  const toMap = ([x, y]) => [(x / RE) * R2D, Math.atan(Math.sinh(y / RE)) * R2D];
  function flatRow(list, given) {
    // a country's parts: the main land and every bigger part (Alaska), without far specks (Hawaii) that would stretch the row
    const sets = given.map((rs, k) => { const areas = rs.map(ringKm2), big = Math.max(...areas), [x0, y0, x1, y1] = list[k].mb || list[k].bbox;
      return rs.filter((r, i) => areas[i] >= big * 0.05 || r.every(([x, y]) => x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1)); });
    const flat = sets.map((rs, k) => { const f = laea(list[k].at); return rs.map((r) => r.map(f)); });
    const box = flat.map((rs) => { const pts = rs.flat(); return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]; });
    // left to right in the order picked, a strait of 6 % of the tallest between them; the middle of every country's
    // biggest part on one line, so the row reads level (the USA by its lower 48, not pulled down by Alaska)
    const gap = 0.14 * Math.max(...box.map((b) => b[3] - b[1]));
    const width = box.reduce((t, b) => t + b[2] - b[0], 0) + gap * (box.length - 1);
    let x = -width / 2, lo = Infinity, hi = -Infinity;
    const out = [], tags = [];
    flat.forEach((rs, k) => {
      const [x0, , x1] = box[k], main = rs.reduce((a, r) => (r.length > a.length ? r : a), rs[0] || []);
      const mys = main.map((p) => p[1]), dx = x - x0, dy = -(Math.min(...mys) + Math.max(...mys)) / 2;
      out.push(rs.map((r) => r.map(([px, py]) => { lo = Math.min(lo, py + dy); hi = Math.max(hi, py + dy); return toMap([px + dx, py + dy]); })));
      // the name above the biggest part
      const mx = main.reduce((t, p) => t + p[0], 0) / (main.length || 1);
      const f = laea(list[k].at), put = (p) => { const [px, py] = f(p); return toMap([px + dx, py + dy]); };
      tags.push({ c: list[k], at: toMap([mx + dx, Math.max(...mys) + dy]), km2: sets[k].reduce((t, r) => t + ringKm2(r), 0), put });
      x += x1 - x0 + gap;
    });
    return { sets: out, tags, bbox: [...toMap([-width / 2, lo]), ...toMap([width / 2, hi])] };
  }
  // (a saved view that does not show the island: the address kept the countries but its camera stood elsewhere on the
  // globe, e.g. after a reload with an older address; the island is then fitted instead of left somewhere off-centre)
  function offIsland(bb) {
    const v = map.getBounds(), cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    return map.getZoom() < 3 || !(cx > v.getWest() && cx < v.getEast() && cy > v.getSouth() && cy < v.getNorth());
  }
  async function apply(first, noFit) {
    ISLAND.clear(); for (const id of picked) ISLAND.add(id);
    document.dispatchEvent(new Event("island"));
    const p = hashParams();
    if (picked.size) p.set("land", [...picked].join(",")); else p.delete("land");
    if (COMPARE.on) p.set("vgl", "1"); else p.delete("vgl");
    for (const m of cmpTags) m.remove();
    cmpTags = [];
    cmCmp([], []);
    writeHash(p);
    ensureLayers();
    // the poles beyond the tiles take the background colour: sea around an island, land when Antarctica is part of it
    map.setPaintProperty("bg", "background-color", picked.size && !picked.has("ATA") ? "#2E91B0" : C.land);
    if (!picked.size) {
      map.setProjection({ type: "globe" }); map.setRenderWorldCopies(true); if (baseMinZoom != null) map.setMinZoom(baseMinZoom);
      map.getSource("w-mask").setData(emptyFC); map.getSource("w-coast").setData(emptyFC); map.getSource("w-insel").setData(emptyFC); map.getSource("w-glow").setData(emptyFC);
      for (const id of Object.keys(BASE_FILTER)) if (map.getLayer(id)) map.setFilter(id, BASE_FILTER[id]);
      ISLAND_RINGS = null;
      return;
    }
    let sets = await Promise.all([...picked].map(async (id) => {
      if (!shapes.has(id)) shapes.set(id, await fetch(`/data/welt/land/${id}.json?v=${DV}`).then((r) => r.json()).catch(() => ({ rings: [] })));
      return shapes.get(id).rings;
    }));
    let placed = null;
    if (COMPARE.on) { placed = flatRow([...picked].map((id) => byId.get(id)), sets); sets = placed.sets; }
    // the comparison lies flat, the rest is the globe
    map.setProjection({ type: COMPARE.on ? "mercator" : "globe" });
    // flat, the world would repeat left and right when zooming out, the islands with it
    map.setRenderWorldCopies(!COMPARE.on);
    // the globe keeps to the free space beside the legend; the comparison is centred on the whole screen
    map.setPadding(COMPARE.on || !(innerWidth >= 900 && innerHeight > 500) ? { left: 0, right: 0, top: 0, bottom: 0 } : { left: 250, right: 60, top: 0, bottom: 0 });
    baseMinZoom ??= map.getMinZoom();
    if (!COMPARE.on) map.setMinZoom(baseMinZoom);
    // (comparing, the band lies on the coast under the land: an offset line shoots out in spikes at sharp corners)
    map.setPaintProperty("w-flach", "line-offset", COMPARE.on ? 0 : SHALLOW_OFFSET(-1));
    const rings = sets.flat();
    // all picked countries as one shape (polygon-clipping, MIT), so neighbours that do not meet vertex for vertex
    // still become one clean island; the outer rings are the coast, lakes and slivers inside are ignored
    const pc = await clipper();
    let union = [];
    try { union = pc.union(...sets.map((rs) => rs.map((r) => [r]))); } catch (err) { console.warn("island", err); union = rings.map((r) => [r]); }
    const merged = union.map((poly) => poly[0]).filter((r) => r.length >= 4);
    const signed = (r) => { let s2 = 0; for (let i = 1; i < r.length; i++) s2 += (r[i][0] - r[i - 1][0]) * (r[i][1] + r[i - 1][1]); return s2; };
    // holes wind against the world ring, or the map would take them for more land
    const holes = merged.map((r) => (signed(r) < 0 ? r.slice().reverse() : r));
    const world = [[-180, -85], [-180, 85], [180, 85], [180, -85], [-180, -85]];
    map.getSource("w-mask").setData({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: COMPARE.on ? [world] : [world, ...holes] } });
    map.getSource("w-insel").setData({ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: union } });
    const lines = merged;
    // (the cities' markers only on the island, and none on moved countries: the island event, see cmWFilter)
    const inside = COMPARE.on ? ["<", ["zoom"], 0] : ["within", { type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: merged.map((r) => [r]) } }];
    // and the place the readout names (updateWhere): one on the island, not one under the sea around it
    ISLAND_RINGS = COMPARE.on ? null : merged.map((r) => ({ r, b: r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]) }));
    // the tiles' place names: under the sea, which covers the ones off the island (a filter to the island's outline,
    // "within", is not reliable on the tiles' names: at some zooms it hid all of them, at others it let foreign ones
    // through); comparing, none, the ground under a moved country belongs to somewhere else
    // (from the bottom up, so the stand-ins end on top and are still placed first)
    for (const id of [...ORT_LAYERS].reverse()) if (map.getLayer(id)) { if (BASE_FILTER[id]) map.setFilter(id, COMPARE.on ? ["all", BASE_FILTER[id], inside] : BASE_FILTER[id]); map.moveLayer(id, "w-aussen"); }
    // compared countries get their own ground over the sea: what lies under a moved country belongs to somewhere else
    // comparing: sea, shallow band, the country's glow, its ground, the sand line on top
    if (COMPARE.on) { map.moveLayer("w-insel", "w-sand"); for (const id of ["w-glow3", "w-glow2", "w-glow"]) map.moveLayer(id, "w-insel"); } else map.moveLayer("w-insel", map.getStyle().layers.find((l) => l.id !== "bg" && l.id !== "w-insel")?.id);
    // pink, amber, violet, mint, sky, coral, already mixed into the shallow water: drawn solid, so jagged coasts do not stack up
    const GLOW_HUES = ["#FF5FA8", "#FFB45E", "#B98CFF", "#6FE3B5", "#7FD4FF", "#FF8A7A"];
    const mixHex = (c, t) => { const a = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), b = [0x45, 0xA9, 0xC6];
      return "#" + a.map((v, i) => Math.round(b[i] + (v - b[i]) * t).toString(16).padStart(2, "0")).join(""); };
    // the outlines have tiny spurs (a point out and straight back) that a wide glowing line would draw as spikes
    const despike = (r) => { let pts = r.slice(0, -1);
      for (let pass = 0; pass < 3; pass++) { const n = pts.length; if (n < 4) break;
        const keep = pts.filter((p, i) => { const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
          const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1], l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
          return !l || (ux * vx + uy * vy) / l > -0.7; });
        if (keep.length === n) break; pts = keep; }
      return [...pts, pts[0]]; };
    map.getSource("w-glow").setData(placed ? { type: "FeatureCollection", features: placed.sets.map((rs, k) => ({ type: "Feature", properties: { c1: mixHex(GLOW_HUES[k % 6], 0.5), c2: mixHex(GLOW_HUES[k % 6], 0.3), c3: mixHex(GLOW_HUES[k % 6], 0.14) }, geometry: { type: "MultiLineString", coordinates: rs.map(despike) } })) } : emptyFC);
    // every compared country with its capital, put through the same mapping as its coast
    const capitals = placed ? await (cityList ??= fetchWorld("staedte.json", "cities")).catch(() => []) : [];
    const cmpCaps = [];
    if (placed) for (const t of placed.tags) for (const c of capitals.filter((x) => x.cap && x.c === t.c.id))
      cmpCaps.push({ k: "cmp", name: LANG === "de" ? c.de : c.n?.[LANG] ?? c.en, at: t.put(c.at) });
    if (placed) cmpTags.push(...placed.tags.map(({ c, at, km2 }) => {
      const el = document.createElement("div"); el.className = "map-county cmp-tag";
      el.append(Object.assign(document.createElement("span"), { textContent: label(c) }),
        Object.assign(document.createElement("small"), { textContent: `${km2.toLocaleString(LOCALE, { maximumSignificantDigits: 3 })} km²` }));
      return new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -10] }).setLngLat(at).addTo(map);
    }));
    if (placed) cmCmp(cmpCaps, cmpTags);
    map.getSource("w-coast").setData({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines } });
    // the comparison always fits the screen, also after a reload or on another screen: its layout is fixed anyway
    if (placed && !noFit) {
      // centred on the screen, with the same margin left and right (wide enough to stay clear of the legend)
      // centred in the free space between the legend on the left and the buttons on the right
      const small = innerWidth < 900 || innerHeight <= 500;
      const left = small ? 30 : Math.round(($("legend").getBoundingClientRect().right || 250) + 40);
      const right = small ? 30 : Math.round(innerWidth - (document.querySelector(".controls")?.getBoundingClientRect().left || innerWidth - 60) + 40);
      const bb = placed.bbox, padding = { top: small ? 60 : 90, bottom: small ? 60 : 90, left, right };
      // out no further than a little beyond the whole row
      const cam = map.cameraForBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding });
      if (cam?.zoom != null) map.setMinZoom(Math.max(baseMinZoom ?? 0, cam.zoom - 0.9));
      map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding, pitch: 0, bearing: 0, duration: reduceMotion ? 0 : 1400, maxZoom: 8 });
    } else if (!noFit) {
      const bb = placed ? placed.bbox : [...picked].map((id) => byId.get(id).mb || byId.get(id).bbox).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
      if (!first || !hadHash || offIsland(bb)) map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: landPad(), duration: reduceMotion || (first && LAND_BOX) ? 0 : 1400, maxZoom: 8 });
    }
  }
}

/* ---------- the world: names set like a game map, in the HUD's own type ----------
   countries like counties: bold, condensed, capitals, white with a soft shadow;
   continents: thin and widely spaced, only from afar. Natural Earth says where and from which zoom. */
if (WORLD) {
  const CONT = [["Europa", "Europe", 15, 52], ["Afrika", "Africa", 20, 5], ["Asien", "Asia", 90, 45], ["Nordamerika", "North America", -100, 45],
    ["Südamerika", "South America", -60, -15], ["Ozeanien", "Oceania", 135, -25], ["Antarktis", "Antarctica", 20, -80]];
  const names = [];
  const mark = (cls, text, at, from, to, id = "") => {
    const el = document.createElement(id ? "button" : "div"); el.className = cls; el.textContent = text;
    if (id) { el.type = "button"; el.addEventListener("click", (e) => { e.stopPropagation(); const c = byLand.get(id); if (c) map.fitBounds([[c.mb[0], c.mb[1]], [c.mb[2], c.mb[3]]], { padding: 60, duration: reduceMotion ? 0 : 1800, maxZoom: 7.5 }); }); }
    else el.setAttribute("aria-hidden", "true");
    // not on the map yet: show() puts each name on only when it can be seen
    names.push([el, from, to, new maplibregl.Marker({ element: el, anchor: "center", opacityWhenCovered: "0" }).setLngLat(at), id]);
  };
  for (const [de, en, x, y] of CONT) mark("map-continent", continent(de, en), [x, y], 0, 2.4);
  const byLand = new Map();
  fetchWorld("laender.json", "countries").then((list) => {
    for (const c of list) byLand.set(c.id, c);
    for (const c of list) mark("map-county", LANG === "de" ? c.de : c.n?.[LANG] ?? c.en, c.at, Math.max(2.1, c.z - 0.6), 6.5, c.id);
    show();
  });
  // names on the far side of the globe stay hidden: more than about 80 degrees from the middle of the view
  const rad = Math.PI / 180;
  const facing = (ll, c) => Math.sin(ll.lat * rad) * Math.sin(c.lat * rad) + Math.cos(ll.lat * rad) * Math.cos(c.lat * rad) * Math.cos((ll.lng - c.lng) * rad) > 0.17;
  const show = () => {
    const z = map.getZoom(), c = map.getCenter(), taken = LABEL_BOXES.slice();
    // with an island picked, only its own countries keep their names; big countries first, none over a city or another name
    const order = names.slice().sort((x, y) => x[1] - y[1]);
    for (const [el, from, to, m, id] of order) {
      let hide = (ISLAND.size && (COMPARE.on || (id && !ISLAND.has(id)))) || z < from || z >= to || !facing(m.getLngLat(), c);
      // a name that cannot show is taken off the map, so MapLibre does not move it on every frame
      if (hide) { if (el.isConnected) m.remove(); continue; }
      if (!el.isConnected) m.addTo(map);
      if (el.style.opacity === "0") hide = true;
      if (!hide && id) {
        const q = map.project(m.getLngLat()), w = textWidth(el.textContent.toUpperCase(), countrySize(), 0.05) + 16, h = 28;
        const box = [q.x - w / 2, q.y - h / 2, q.x + w / 2, q.y + h / 2];
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) hide = true;
        else taken.push(box);
      }
      el.hidden = hide;
    }
  };
  // the country names follow every placement of the cities ("labels"), so both move together
  document.addEventListener("island", show);
  document.addEventListener("labels", show);
  show();
  // the globe sits in the middle of the free space, not under the legend
  // (only where the legend stands open beside it: on phones, upright or turned, it is folded and the globe takes the middle)
  const pad = () => map.setPadding(innerWidth >= 900 && innerHeight > 500 ? { left: 250, right: 60, top: 0, bottom: 0 } : { left: 0, right: 0, top: 0, bottom: 0 });
  pad(); addEventListener("resize", pad);
}

/* ---------- the world: capitals and big cities as the same markers as Austria's Landeshauptstädte ----------
   pin and dark name tag, shown by importance and only where they do not cover each other; a click flies in. */
// (on every page, not only the world's: a city page zoomed far out showed Austria's capitals alone. There Austria's own
// come from the city pages' markers, cmAtData, so only the rest of the world is added)
// Each from its own zoom on (every capital from the globe view on), up to the one where the tiles' names take over
// (in Austria the blips'). In the map (see cmS): layers by importance, the capitals' first, so where it is tight the
// map places the more important first, as the hand-made placing before it did; its own collision keeps them apart,
// and the far side of the globe is never shown (now up to the horizon, where the hand-made one stopped about 70
// degrees from the middle of the view)
{
  fetchWorld("staedte.json", "cities").then(async (list) => {
    await cmReady();
    const out = [], seen = new Set();
    for (const c of list) {
      if (!WORLD && c.c === "AUT") continue;
      const name = LANG === "de" ? c.de : c.n?.[LANG] ?? c.en;
      seen.add(name);
      out.push({ k: "w", name, title: name, at: c.at, c: c.c, minor: !c.cap, rank: c.z, z: c.cap ? 1.5 : c.z });
    }
    // Austria's Landeshauptstädte too
    // (Austria's state capitals not in the list of the world's cities: as the other countries' big cities, small and
    // only once the map is close enough, not as national capitals over all of Europe; Wien is the country's capital
    // and comes with the list)
    if (WORLD) for (const c of Object.values(CITIES)) if (!c.mode && !seen.has(c.name)) out.push({ k: "w", name: c.name, title: c.name, at: c.start, c: "AUT", minor: true, rank: 6.5, z: 6.5 });
    // in the order they get the space where it is tight: the capitals first, then by importance, then as listed; a new
    // layer for each step of importance and wherever the zooms they show at change (Austria's own give way to our
    // blips, at LEVELS[0]). (The map places a layer's markers tile by tile, so within one layer a less important
    // capital in one tile could take the place of a more important one in the next: at the globe view Dublin and
    // Prague over London and Paris)
    out.forEach((it, n) => { it.n = n; });
    out.sort((a, b) => a.minor - b.minor || a.rank - b.rank || a.n - b.n);
    const ranges = [];
    out.forEach((it, n) => { const r = `${it.z}|${it.c === "AUT" ? LEVELS[0] : 11}|${it.rank}`; if (r !== ranges.at(-1)) ranges.push(r); it.g = ranges.length - 1; it.rank = n; });
    cmData("cm-w", out);
    cmS().wRanges = ranges.length;
    ranges.forEach((r, g) => { const [z, max] = r.split("|").map(Number); cmLayer(`cm-w-${g}`, "cm-w", { min: z, max, filter: cmWFilter(g) }); });
  }).catch(() => {});
  // with an island picked only its own country's, comparing none (the ground under a moved country belongs to somewhere else)
  document.addEventListener("island", () => { for (let g = 0; g < (cmS().wRanges || 0); g++) if (map.getLayer(`cm-w-${g}`)) map.setFilter(`cm-w-${g}`, cmWFilter(g)); cmSoon(600); });
  // the country names keep out of the markers' boxes (LABEL_BOXES): while the camera moves at most every 120 ms
  // (flying or riding along, a vehicle followed, every 700 ms), and once more when it rests (see cmLabels)
  let last = 0, pend = 0;
  if (WORLD) map.on("move", () => { const now = performance.now(), gap = camLed() ? 700 : 120; if (now - last > gap) { last = now; cmLabels(); } else { clearTimeout(pend); pend = setTimeout(cmLabels, gap + 10); } });
}
function cmWFilter(g) {
  const own = ["==", ["get", "g"], g];
  if (!ISLAND.size) return own;
  if (COMPARE.on) return ["==", ["get", "g"], -1];
  return ["all", own, ["in", ["get", "c"], ["literal", [...ISLAND]]]];
}
// the compared countries' capitals, each where its country lies in the row, and the boxes of the countries' tags (HTML,
// .cmp-tag) placed before them: a capital whose tag would run into a country's name stays hidden until zooming in
// makes room
let cmCmpTok = 0;
function cmCmp(list, tags) {
  const tok = ++cmCmpTok;
  if (!list.length && !map.getSource("cm-cmp")) return;
  cmReady().then(() => requestAnimationFrame(() => {
    if (tok !== cmCmpTok) return;
    const frei = tags.map((m) => {
      const r = m.getElement().getBoundingClientRect(), w = 2 * Math.ceil(r.width / 2), h = Math.ceil(r.height);
      // (the tag's own box: it stands 10 px over its point, see the marker's offset)
      return { type: "Feature", properties: { img: `ob-${w}-${h}`, a: "bottom", o: "", r: 0 }, geometry: { type: "Point", coordinates: m.getLngLat().toArray() } };
    });
    const fc = { type: "FeatureCollection", features: frei };
    if (map.getSource("cm-cmp-frei")) map.getSource("cm-cmp-frei").setData(fc); else map.addSource("cm-cmp-frei", { type: "geojson", data: fc });
    cmData("cm-cmp", list);
    // (only where tag and marker really meet, as before: no air round either)
    cmLayer("cm-cmp", "cm-cmp", { pad: 0 });
    cmLayer("cm-cmp-frei", "cm-cmp-frei", { overlap: true, pad: 0, offset: ["literal", [0, -10]], paint: { "icon-opacity": 0 } });
  }));
}

/* ---------- the world: the smaller places from the map tiles' own names, more of them the closer you come ----------
   Far out only countries and the tags above. Then, lighter and smaller than a tag: regional cities from zoom 5, towns
   from 8, villages from 11 (a phone, showing less ground, half a step earlier), until the blips take over at 15.
   Where names would crowd, the bigger kind wins, within a kind the capital, then the tiles' rank (the most people
   nearby); every name keeps a margin of free space round it, so a dense region thins out and an empty one still
   reads. The city tags are in the map and placed first (cmS); the country names are page elements the map cannot
   see: their boxes go to the map as invisible stand-ins, so no name from the tiles is set under them. No data of our
   own, nothing more to download. */
const ORT_LAYERS = ["w-ort-frei", "w-ort-stadt-p", "w-ort-stadt", "w-ort-markt", "w-ort-dorf", "w-ort-dorf-fern"];
// (the towns and villages by name: on the world map, on all of Austria (maps.nenaj.at) and on the cities' own pages,
// which since one map reaches all of Austria show the towns around the city too (the city's own name stays its tag).
// Waiting for the style, not for map.loaded(): that is false while tiles load, after "load" has long fired)
Promise.all([new Promise((ok) => (map.isStyleLoaded() ? ok() : map.once("load", ok))), fetchWorld("staedte.json", "cities").catch(() => [])]).then(([, cities]) => {
  const early = innerWidth <= 640 ? 0.5 : 0;
  // the name in the page's language where the tiles have it, else the local name in Latin letters, else as it is
  // (MapLibre cannot join Arabic, Hebrew or the Indic and Thai scripts without a plugin: those pages read the Latin name)
  const shaped = !["ar", "fa", "ur", "he", "hi", "bn", "si", "ta", "th"].includes(LANG);
  const nm = ["coalesce", ...(shaped ? NAME_KEYS.map((k) => ["get", k]) : []), ["get", "name:latin"], ["get", "name"]];
  // a city that wears a tag (every capital, the big cities, Austria's Landeshauptstädte) gets no second name from the
  // tiles while its tag is up (to zoom 11); the tiles' point can lie a few kilometres from the tag's, so: the same
  // name within about 30 km of a tag. (London in Ontario and Birmingham in Alabama keep theirs.) The name first, a
  // match the map looks up by hash, so only a namesake is ever tested against the squares
  const named = (key, list) => ["match", ["coalesce", ["get", key], ""], [...new Set(list.filter(Boolean))], true, false];
  const near = ["within", { type: "MultiPolygon", coordinates: [...cities.map((c) => c.at), ...Object.values(CITIES).filter((c) => !c.mode).map((c) => c.start)]
    .map(([x, y]) => { const dy = 0.27, dx = dy / Math.max(0.2, Math.cos(y * Math.PI / 180)); return [[[x - dx, y - dy], [x + dx, y - dy], [x + dx, y + dy], [x - dx, y + dy], [x - dx, y - dy]]]; }) }];
  const tagged = ["any", ["==", ["to-number", ["get", "capital"], 0], 2],
    ["all", ["any", named("name_en", cities.map((c) => c.en)), named("name_de", [...cities.map((c) => c.de), ...Object.values(CITIES).filter((c) => !c.mode).map((c) => c.name)])], near]];
  const kind = (...when) => ["all", ["any", ...when], ["any", [">=", ["zoom"], 11], ["!", tagged]]];
  const is = (cls) => ["==", ["get", "class"], cls];
  // the tiles' rank: up to 10 for the places Natural Earth lists (a town in the outback, the one village for hours
  // around), from 11 the order within a small square of the map. Those listed come a tier early, so an empty region
  // gets its names from far out, while a busy one is already full of bigger names
  const listed = (cls) => ["all", is(cls), ["<=", ["coalesce", ["get", "rank"], 99], 10]];
  // capitals of a state or province first, then the tiles' rank (1 the biggest), a town after the cities
  const prio = ["+", ["coalesce", ["get", "rank"], 30], ["match", ["to-number", ["get", "capital"], 0], 3, -40, 4, -30, 5, -20, 6, -10, 0], ["match", ["get", "class"], "city", 0, 15]];
  const ink = { "text-color": "#F5F8FC", "text-halo-color": "#0A121E", "text-halo-width": 1.6, "text-halo-blur": 0.4 };
  const text = (font, size, pad) => ({ "text-field": nm, "text-font": [font], "text-size": size, "text-padding": pad, "text-max-width": 8,
    "text-line-height": 1.1, "symbol-sort-key": prio });
  // a small white dot with a dark ring marks a regional city while the map is still too coarse to show it
  map.addImage("w-punkt", (() => { const c = document.createElement("canvas"); c.width = c.height = 14; const g = c.getContext("2d");
    g.beginPath(); g.arc(7, 7, 5, 0, 7); g.fillStyle = "#F5F8FC"; g.fill(); g.lineWidth = 2.4; g.strokeStyle = "#0A121E"; g.stroke(); return g.getImageData(0, 0, 14, 14); })(), { pixelRatio: 2 });
  // the stand-ins: one empty box per country name on screen, placed first and never drawn (made when the map asks
  // for one, see the city markers' setMissingStyleImageResolver)
  map.addSource("w-frei", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const layers = [
    { id: "w-ort-frei", source: "w-frei", layout: { "icon-image": ["get", "img"], "icon-offset": ["get", "off"], "icon-allow-overlap": true, "icon-padding": 0 },
      paint: { "icon-opacity": 0 } },
    { id: "w-ort-stadt-p", minzoom: 5 - early, maxzoom: 9, filter: kind(is("city"), listed("town")),
      layout: { ...text("Noto Sans Bold", ["match", ["get", "class"], "city", 13, 12], ["interpolate", ["linear"], ["zoom"], 5, 26, 8, 14]), "icon-image": "w-punkt",
                "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.55, "text-justify": "auto" }, paint: ink },
    { id: "w-ort-stadt", minzoom: 9, maxzoom: 15, filter: kind(is("city")), layout: text("Noto Sans Bold", 14, 12), paint: ink },
    { id: "w-ort-markt", minzoom: 8 - early, maxzoom: 15, filter: ["all", kind(is("town"), listed("village")),
      // below zoom 11 only the first two of their square (Java, the Ganges plain and the Po valley stay readable)
      ["any", ["<=", ["coalesce", ["get", "rank"], 99], 12], [">=", ["zoom"], 11]]],
      layout: text("Noto Sans Bold", 11.5, ["interpolate", ["linear"], ["zoom"], 8, 22, 11, 16, 13, 10]), paint: { ...ink, "text-color": "#E6ECF3" } },
    { id: "w-ort-dorf", minzoom: 11 - early, maxzoom: 15, filter: kind(is("village")),
      layout: text("Noto Sans Regular", 11, ["interpolate", ["linear"], ["zoom"], 11, 32, 13, 16, 14, 10]), paint: { ...ink, "text-color": "#DCE4EE" } },
    // before that, the first village of its square only where it stays far from every other name: the taiga, the
    // outback and the desert get their villages early, a busy region does not
    { id: "w-ort-dorf-fern", minzoom: 9.5 - early, maxzoom: 11 - early, filter: kind(["all", is("village"), ["<=", ["coalesce", ["get", "rank"], 99], 11]]),
      layout: text("Noto Sans Regular", 11, 64), paint: { ...ink, "text-color": "#DCE4EE" } },
  ];
  // under the route, the player and every blip layer (blips win a spot, whichever was added first), the stand-ins
  // above the names so they are placed first
  for (const [i, l] of layers.entries()) {
    map.addLayer({ type: "symbol", ...(l.source ? {} : { source: "omt", "source-layer": "place" }), ...l }, i ? layers[i - 1].id : "route-casing");
    if (l.filter) BASE_FILTER[l.id] = l.filter;
  }
  // On the Austria map only Austria's own names: the land around is sea there (the cities' pages lie in the world and
  // name the towns across the border too). The map's "within" test does not hold at
  // low zoom (it hid every name at 7 and let German ones through at 7.5), so the names are sorted here instead: each
  // place the loaded tiles carry is tested once against Austria's outline, and the names found only outside are left
  // out by name (a name found inside too, a namesake across the border, stays). The filter changes only when that list
  // grows, so panning around costs nothing once the region is known
  if (ISLE) {
    const away = new Set(), home = new Set();
    let count = -1;
    const sweep = () => {
      if (!AT_RING) return;
      for (const f of map.querySourceFeatures("omt", { sourceLayer: "place" })) {
        const n = f.properties.name;
        if (!n || f.geometry.type !== "Point" || home.has(n)) continue;
        const [x, y] = f.geometry.coordinates;
        if (x > 9.4 && x < 17.2 && y > 46.3 && y < 49.1 && inRing([x, y], AT_RING)) { home.add(n); away.delete(n); } else away.add(n);
      }
      if (away.size === count) return;
      count = away.size;
      const out = ["!", ["in", ["get", "name"], ["literal", [...away]]]];
      for (const id of ORT_LAYERS) if (BASE_FILTER[id] && map.getLayer(id)) map.setFilter(id, ["all", BASE_FILTER[id], out]);
    };
    let t = 0;
    map.on("sourcedata", (e) => { if (e.sourceId === "omt" && e.isSourceLoaded) { clearTimeout(t); t = setTimeout(sweep, 120); } });
    map.on("moveend", () => { clearTimeout(t); t = setTimeout(sweep, 120); });
  }
  // the stand-ins follow what the country names show; the map only hears of it when that changes
  let last = "";
  const frei = () => {
    const at = map.getCanvas().getBoundingClientRect(), feats = [], keys = [];
    for (const el of document.querySelectorAll(".map-county")) {
      if (!el.isConnected || el.hidden || el.style.opacity === "0" || el.classList.contains("cmp-tag")) continue;
      const a = el.getBoundingClientRect(); if (!a.width) continue;
      const b = { l: a.left, r: a.right, t: a.top, b: a.bottom };
      // anchored at the name's middle, the box's own middle as offset: both stay put while zooming
      const x = a.left + a.width / 2 - at.left, y = a.top + a.height / 2 - at.top;
      // (with 8 px of air all round, so a name does not touch a pin)
      const w = Math.ceil((b.r - b.l + 16) / 4) * 4, h = Math.ceil((b.b - b.t + 16) / 4) * 4;
      // (in steps of 4 px, like the size: a marker moved by a fraction of a pixel is no change)
      const off = [Math.round(((b.l + b.r) / 2 - at.left - x) / 4) * 4, Math.round(((b.t + b.b) / 2 - at.top - y) / 4) * 4];
      const ll = map.unproject([x, y]);
      feats.push({ type: "Feature", properties: { img: `ob-${w}-${h}`, off }, geometry: { type: "Point", coordinates: [ll.lng, ll.lat] } });
      keys.push(`${el.textContent}|${w}|${h}|${off}`);
    }
    const key = keys.sort().join(";");
    if (key === last) return;
    last = key;
    map.getSource("w-frei")?.setData({ type: "FeatureCollection", features: feats });
  };
  // (after the country names have taken their places: they listen to the same event and were there first)
  document.addEventListener("labels", frei);
  frei();
});

// width of a label in the HUD type, measured once per text and size
const textCanvas = document.createElement("canvas").getContext("2d"), textCache = new Map();
function textWidth(text, px, spacing) {
  const k = text + "|" + px;
  if (!textCache.has(k)) { textCanvas.font = `700 ${px}px "Barlow Condensed", sans-serif`; textCache.set(k, textCanvas.measureText(text).width + text.length * px * spacing); }
  return textCache.get(k);
}
// the country names' size follows the window (clamp(13px, 1.25vw, 19px) in the stylesheet)
const countrySize = () => Math.max(13, Math.min(19, innerWidth * 0.0125));
