// The API relay: worker.js's /api/ (departures, trips, routes, the address search, the address at a point, the live
// times, disruptions, bikes, roadworks, a vehicle's stop) on my own server as api.nenaj.at, so the maps ask it first
// and the Cloudflare Worker's daily limit of requests (100,000 for the whole account) is kept for the pages; the
// Worker's own /api/ stays the fallback (site/app.js apiFetch, docs/api-relay.md). The very same worker.js runs here,
// unchanged: this file gives it what Cloudflare gives it there.
//
// - caches.default: answers kept in memory for as long as their Cache-Control says (max-age), the least recently used
//   going first beyond API_CACHE_MB; with API_CACHE_DIR the long-lived ones (an hour and more: routes, searches,
//   addresses) also on disk, so a restart does not ask the services again. Off by default.
// - The request worker.js sees: as from the map itself on this computer (maps.localhost; the world's pages ask with
//   scope=world, so one address is one answer whichever page asks, as Cloudflare's cache needs), with a pseudonym of the visitor's
//   address in CF-Connecting-IP for its per-address limits (a keyed hash, the key only in memory and new every day:
//   no address is kept anywhere here), and the country in request.cf from CF-IPCountry.
// - Only our own pages: an Origin of maps.nenaj.at, world.nenaj.at or the apps (API_ORIGINS), else 403 before any
//   work. The answer carries Access-Control-Allow-Origin "*": Cloudflare's cache in front keeps one copy per address
//   for every page (it does not vary by Origin), and what it keeps is public anyway.
// - Per visitor (CF-Connecting-IP behind the tunnel, API_TRUST_PROXY=1): at most API_PER_SEC requests a second and
//   API_PER_MIN a minute, on top of worker.js's own limits per interface.
// - Towards the services: one user agent that names tiny maps and its source (Nominatim's policy asks for it; it must
//   not begin with "tiny": data.wien.gv.at refuses those), a spacing and a cap on parallel requests per service for
//   everyone together (SERVICES: Nominatim at most one a second), a pause for as long as a service asks with a 429
//   (or a 503 with Retry-After), and the same question asked at the same moment goes out once. This is the one place
//   where these caps hold for every visitor at once: the Cloudflare Worker hands its /api/ questions here too
//   (worker.js viaRelay), and worker.js runs here with API_GATE=relay (its own spacing off, its pauses on). A request
//   the cap turns away fails as "busy", which worker.js answers 429 {"error":"busy"}: the map waits, and does not try
//   the Worker instead (docs/upstream-limits.md).
// - Logs: the start, a service failing (its host and status only, never a query) and errors without their URLs.
//   Nothing per request: no address, no search text, no coordinates.
// - GET /health: counts only.
//
//   deno run --allow-net=<the services>,127.0.0.1:8796 --allow-env --allow-read=/opt/api relay/api.mjs
//   API_PORT=8796, API_HOST=127.0.0.1
//   API_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at,tinymaps://app,https://appassets.androidplatform.net
//   API_ALLOW_LOCAL=1        also http://localhost:<port> and http://127.0.0.1:<port> (the program for your own computer
//                            with API=https://api.nenaj.at, and testing)
//   API_TRUST_PROXY=1        behind the Cloudflare Tunnel: the visitor's address from CF-Connecting-IP
//   API_PER_SEC=10, API_PER_MIN=300
//   API_CACHE_MB=128, API_CACHE_DIR=/var/lib/api-relay (optional), API_DISK_MB=256
//   LIVE_EVERY=120, LIVE_FRESH=25   the pace of the live readings told to every open map (worker.js paced())
//   API_UPSTREAM_OVERRIDE=host=http://127.0.0.1:9999,...   tests only: a service asked at another address
//   GEOCODER_URL=http://127.0.0.1:8789   our own address search (Tachyon, docs/geocoder.md): every Photon search
//                            (/api, Austria and worldwide) and reverse lookup (/reverse) goes there first and komoot's
//                            Photon only when it does not answer. Unset: komoot only, as before.
import worker from "../worker.js";

const env = (k, d = "") => { try { return Deno.env.get(k) ?? d; } catch { return d; } };
const num = (k, d) => (Number.isFinite(Number(env(k))) && env(k) !== "" ? Number(env(k)) : d);
export const USER_AGENT = "nenaj-maps-api/1.0 (+https://github.com/marselnenaj/tiny-maps; api.nenaj.at for maps.nenaj.at)";

// What each service gets, for everyone together: at least `gap` ms between two requests, at most `conc` at once.
// A request that would wait longer than `wait` ms is not sent: busy (worker.js answers 429, the map waits). The waits
// of the search stay under the map's 4 s for an answer (site/app.js apiFetch), so a full queue is a "busy", not a
// timeout that sends the map to the Worker. Policies (links and quotes in docs/upstream-limits.md):
// - Nominatim: "an absolute maximum of 1 request per second" for the whole application: 1.1 s apart, one at a time.
// - FOSSGIS OSRM and Valhalla: "One request per second max": a second apart.
// - Photon: fair use, "extensive usage will be throttled", and its README: "very occasional searches", anything more on
//   an instance of your own. No number: one a second at most, one at a time, for everyone together (our choice; the
//   searches in Austria go to our own geocoder first and never count here, see own() below; the world map's search
//   waits 600 ms after a key, site/app.js suggestWhileTyping; every answer is kept a day). A search that would wait
//   longer than 2.5 s is busy, so the map's 4 s for an answer still hold.
// - Wiener Linien: an "Abfragelimit" (messageCode 316, see worker.js) and a fair-use rule in the dataset's description
//   (only the stops needed, not more often than every 15 s): ten requests a second at most here, and worker.js asks no
//   stop platform more often than every 20 s (wlStops).
// - nextbike GBFS and Stadt Wien's WFS: answers cached a minute and half an hour, so rare anyway: a second apart.
// - GeoSphere's Warn API, eHYD's gauges (gis.lfrz.gv.at), OpenHolidays: no number published; one answer for all of
//   Austria each, kept 10 minutes, 15 minutes and a day: a few requests an hour, a second apart (docs/live-at.md).
export const SERVICES = {
  "nominatim.openstreetmap.org": { gap: 1100, conc: 1, wait: 3000 },
  "routing.openstreetmap.de": { gap: 1000, conc: 2, wait: 8000 },
  "valhalla1.openstreetmap.de": { gap: 1000, conc: 2, wait: 8000 },
  "photon.komoot.io": { gap: 1000, conc: 1, wait: 2500 },
  "www.wienerlinien.at": { gap: 100, conc: 4, wait: 3000 },
  "gbfs.nextbike.net": { gap: 1000, conc: 2, wait: 8000 },
  "data.wien.gv.at": { gap: 1000, conc: 2, wait: 8000 },
  "warnungen.zamg.at": { gap: 1000, conc: 1, wait: 8000 },
  "gis.lfrz.gv.at": { gap: 1000, conc: 1, wait: 8000 },
  "openholidaysapi.org": { gap: 1000, conc: 1, wait: 8000 },
};
// a request the cap turns away: worker.js tells it from a service that does not answer by .busy
const busyError = (host) => Object.assign(new TypeError(`${host} busy`), { busy: true });
const INTERFACES = new Set(["departures", "trip", "route", "geocode", "reverse", "stoerungen", "raeder", "baustellen", "fahrzeug", "live", "live2", "warnungen", "pegel", "feiertage"]);
const DEFAULT_ORIGINS = "https://maps.nenaj.at,https://world.nenaj.at,tinymaps://app,https://appassets.androidplatform.net";

// a URL in a log line: host and path only, never the query (search text, coordinates)
export const scrub = (s) => String(s ?? "").replace(/(https?:\/\/[^\s?)"']*)\?[^\s)"']*/g, "$1?…").slice(0, 200);

/* ---------- caches.default ---------- */
export function memoryCache({ maxBytes = 128 << 20, maxEntries = 50000, dir = "", diskBytes = 256 << 20, diskMinAge = 600, clock = Date.now } = {}) {
  const kept = new Map();   // key -> { status, headers, body, until, size }; insertion order = least recently used first
  let bytes = 0;
  const stats = { hits: 0, misses: 0, puts: 0, evicted: 0, diskHits: 0, diskWrites: 0, diskErrors: 0 };
  const keyOf = (r) => (typeof r === "string" ? r : r.url);
  const drop = (k) => { const e = kept.get(k); if (e) { bytes -= e.size; kept.delete(k); } };
  const fileOf = async (k) => {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k)));
    return `${dir}/${[...h].map((b) => b.toString(16).padStart(2, "0")).join("")}.json`;
  };
  const remember = (k, e) => {
    drop(k);
    kept.set(k, e); bytes += e.size;
    while ((bytes > maxBytes || kept.size > maxEntries) && kept.size) { drop(kept.keys().next().value); stats.evicted++; }
  };
  const answer = (e) => new Response(e.body, { status: e.status, headers: e.headers });
  async function fromDisk(k) {
    if (!dir) return null;
    try {
      const d = JSON.parse(await Deno.readTextFile(await fileOf(k)));
      if (d.k !== k || !(d.until > clock())) return null;
      const body = Uint8Array.from(atob(d.b), (c) => c.charCodeAt(0));
      const e = { status: d.s, headers: d.h, body, until: d.until, size: body.byteLength + k.length + 256 };
      remember(k, e);
      stats.diskHits++;
      return e;
    } catch { return null; }
  }
  async function toDisk(k, e) {
    try {
      let s = ""; for (let i = 0; i < e.body.length; i += 32768) s += String.fromCharCode(...e.body.subarray(i, i + 32768));
      const f = await fileOf(k), tmp = f + ".tmp";
      await Deno.writeTextFile(tmp, JSON.stringify({ k, until: e.until, s: e.status, h: e.headers, b: btoa(s) }));
      await Deno.rename(tmp, f);
      stats.diskWrites++;
    } catch { stats.diskErrors++; }
  }
  // every ten minutes: what has run out goes, in memory and on disk, and the disk is kept under its size
  async function sweep() {
    const now = clock();
    for (const [k, e] of kept) if (e.until <= now) drop(k);
    if (!dir) return;
    const files = [];
    try {
      for await (const f of Deno.readDir(dir)) {
        if (!f.isFile || !/^[0-9a-f]{64}\.json(\.tmp)?$/.test(f.name)) continue;
        const p = `${dir}/${f.name}`;
        try {
          const st = await Deno.stat(p);
          const until = f.name.endsWith(".tmp") ? 0 : JSON.parse(await Deno.readTextFile(p)).until;
          if (!(until > now)) { await Deno.remove(p); continue; }
          files.push({ p, until, size: st.size });
        } catch { try { await Deno.remove(p); } catch {} }
      }
    } catch { stats.diskErrors++; return; }
    files.sort((a, b) => a.until - b.until);
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of files) { if (total <= diskBytes) break; try { await Deno.remove(f.p); total -= f.size; } catch {} }
  }
  const cache = {
    async match(r) {
      const k = keyOf(r);
      let e = kept.get(k);
      if (e && e.until <= clock()) { drop(k); e = null; }
      if (e) { kept.delete(k); kept.set(k, e); }   // most recently used now
      else e = await fromDisk(k);
      if (!e) { stats.misses++; return undefined; }
      stats.hits++;
      return answer(e);
    },
    async put(r, res) {
      const cc = res.headers.get("Cache-Control") || "";
      if (/no-store|private/.test(cc) || res.status === 206) return;
      const age = Number(/s-maxage=(\d+)/.exec(cc)?.[1] ?? /max-age=(\d+)/.exec(cc)?.[1] ?? 0);
      if (!age) return;
      const k = keyOf(r), body = new Uint8Array(await res.arrayBuffer());
      const e = { status: res.status, headers: [...res.headers], body, until: clock() + age * 1000, size: body.byteLength + k.length + 256 };
      if (e.size > maxBytes / 8) return;   // (one huge answer would push out everything else)
      remember(k, e);
      stats.puts++;
      if (dir && age >= diskMinAge) await toDisk(k, e);
    },
    async delete(r) { drop(keyOf(r)); return true; },
    info: () => ({ entries: kept.size, bytes, ...stats }),
    sweep,
  };
  return cache;
}

/* ---------- fetch towards the services: user agent, spacing, a cap on parallel requests, one request per question ---------- */
export function upstreamFetch({ realFetch = globalThis.fetch.bind(globalThis), services = SERVICES, userAgent = USER_AGENT, override = {}, log = () => {}, clock = Date.now, geocoder = "" } = {}) {
  const state = new Map();   // host -> { next, running, queue: [] }
  const counts = {};         // host -> { asked, shared, failed, refused, waiting, paused }
  const flying = new Map();  // GET url -> promise of { status, statusText, headers, body }
  const count = (host) => counts[host] || (counts[host] = { asked: 0, shared: 0, failed: 0, refused: 0, waiting: 0, paused: 0 });
  const pausedUntil = new Map();   // host -> not before (ms): the service asked us to wait
  const lastFail = new Map();
  // a free place for a request to this host: waits for the spacing and the cap, or throws when it would wait too long
  function enter(host) {
    const rule = services[host];
    if (pausedUntil.get(host) > clock()) { count(host).refused++; return Promise.reject(busyError(host)); }
    if (!rule) return Promise.resolve(() => {});
    const s = state.get(host) || (state.set(host, { next: 0, running: 0, queue: [] }), state.get(host));
    const c = count(host);
    const maxQ = Math.max(8, Math.ceil((rule.wait || 5000) / Math.max(100, rule.gap || 250)) + (rule.conc || 1) * 2);
    if (s.queue.length >= maxQ) { c.refused++; return Promise.reject(busyError(host)); }
    return new Promise((resolve, reject) => {
      const job = { resolve, reject, until: clock() + rule.wait };
      s.queue.push(job); c.waiting++;
      pump(host, s, rule, c);
    });
  }
  function pump(host, s, rule, c) {
    while (s.queue.length) {
      const job = s.queue[0], now = clock();
      if (job.until < now) { s.queue.shift(); c.waiting--; c.refused++; job.reject(busyError(host)); continue; }
      if (s.running >= rule.conc) return;   // (a request ending calls pump again)
      if (s.next > now) {
        // the start of the queue waits for its turn; refused at once when its turn comes too late
        if (s.next > job.until) { s.queue.shift(); c.waiting--; c.refused++; job.reject(busyError(host)); continue; }
        if (!s.timer) s.timer = setTimeout(() => { s.timer = 0; pump(host, s, rule, c); }, s.next - now);
        return;
      }
      s.queue.shift(); c.waiting--;
      s.running++; s.next = now + rule.gap;
      let done = false;
      job.resolve(() => { if (done) return; done = true; s.running--; pump(host, s, rule, c); });
    }
  }
  async function ask(url, init, host) {
    const release = await enter(host);
    try {
      const headers = new Headers(init?.headers || {});
      headers.set("User-Agent", userAgent);
      // (tests: the service at another address, its path prefixed)
      const to = override[host] ? new URL(override[host].replace(/\/+$/, "") + url.pathname + url.search) : url;
      count(host).asked++;
      const res = await realFetch(to, { ...init, headers, redirect: "follow" });
      // asked to wait (429, or 503 with a Retry-After): nothing more to this service for as long as it says, 10 s to
      // 10 minutes, a minute when it does not say
      if (res.status === 429 || (res.status === 503 && res.headers.has("Retry-After"))) {
        const ra = Number(res.headers.get("Retry-After")), sec = Number.isFinite(ra) && ra > 0 ? Math.min(600, Math.max(10, ra)) : 60;
        pausedUntil.set(host, Math.max(pausedUntil.get(host) || 0, clock() + sec * 1000));
        count(host).paused++;
      }
      if (res.status >= 500 || res.status === 429) {
        count(host).failed++;
        // (one line per host and status a minute at most: a failing service does not fill the journal)
        const k = host + res.status;
        if (!(lastFail.get(k) > clock() - 60000)) { lastFail.set(k, clock()); log(`${host} answered ${res.status}`); }
      }
      // buffer body inside ask() with a 10 MB cap so slow/broken streams keep the concurrency slot and never leak raw URLs
      const cl = Number(res.headers.get("Content-Length") || 0);
      if (cl > 10 << 20) { await res.body?.cancel(); throw new TypeError("response too large"); }
      const body = await res.arrayBuffer();
      if (body.byteLength > 10 << 20) throw new TypeError("response too large");
      return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch (e) {
      if (e?.busy) throw e;
      count(host).failed++;
      const k = host + "err";
      if (!(lastFail.get(k) > clock() - 60000)) { lastFail.set(k, clock()); log(`${host} failed: ${scrub(e?.name || "error")}`); }
      // (Deno's own message names the whole URL, query and all: it never leaves here)
      throw new TypeError(`${host}: no answer`);
    } finally { release(); }
  }
  // Our own address search (GEOCODER_URL, Tachyon): every Photon search (/api, Austria and worldwide) and reverse
  // lookup (/reverse) is asked there first, answered as Photon answers. Whatever it answers with a 200 is the answer,
  // nothing found too (komoot's Photon would rarely find more, and every key typed would ask it again), except a
  // search a single-country shard marks as beyond its border (X-Geocoder-Abroad: 1): that one goes to komoot. It not
  // answering (down, an error, 1.5 s) sends the search on to komoot under the cap above, and the next ones too for 30 s.
  const local = { asked: 0, answered: 0, empty: 0, failed: 0, toKomoot: 0, abroad: 0, abroadOwn: 0, downUntil: 0, last: null };
  async function own(url) {
    const isApi = /^\/api\/?$/.test(url.pathname);
    const isRev = /^\/reverse\/?$/.test(url.pathname);
    if (!geocoder || url.hostname !== "photon.komoot.io" || (!isApi && !isRev)) return null;
    if (local.downUntil > clock()) { local.toKomoot++; return null; }
    local.asked++;
    try {
      const r = await realFetch(geocoder.replace(/\/+$/, "") + (isRev ? "/reverse" : "/api") + url.search, { headers: { "User-Agent": userAgent }, signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        const body = await r.text();
        local.answered++;
        try { if (!JSON.parse(body).features?.length) local.empty++; } catch {}
        const res = new Response(body, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } });
        return { res, abroad: r.headers.get("X-Geocoder-Abroad") === "1" };
      }
      await r.body?.cancel();
    } catch {}
    local.failed++; local.toKomoot++;
    local.downUntil = clock() + 30000;
    if (!(local.loggedAt > clock() - 60000)) { local.loggedAt = clock(); log("own geocoder failed: komoot's Photon for 30 s"); }
    return null;
  }
  async function wrapped(input, init) {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const host = url.hostname;
    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    const mine = method === "GET" ? await own(url) : null;
    if (mine && !mine.abroad) return mine.res;
    if (mine) {
      // a place beyond the border ("München", "Marienplatz München"): komoot's Photon knows the streets and objects
      // there, under its cap; our own answer (the places only) when komoot is busy or fails
      local.abroad++;
      try { const r = await outward(input, init, url, host, method); if (r.ok) return r; await r.body?.cancel(); } catch {}
      local.abroadOwn++;
      return mine.res;
    }
    return outward(input, init, url, host, method);
  }
  async function outward(input, init, url, host, method) {
    if (input instanceof Request) { init = { method, headers: input.headers, body: input.body, signal: input.signal, ...init }; }
    if (method !== "GET" || init?.body) return ask(url, init, host);
    // the same question asked while it is under way: one request, every asker gets its own copy of the answer
    const key = url.href;
    let p = flying.get(key);
    if (p) count(host).shared++;
    else {
      p = ask(url, init, host).then(async (r) => ({ status: r.status, statusText: r.statusText, headers: [...r.headers], body: await r.arrayBuffer() }));
      flying.set(key, p);
      p.finally(() => flying.delete(key)).catch(() => {});
    }
    const a = await p;
    return new Response(a.body.slice(0), { status: a.status, statusText: a.statusText, headers: a.headers });
  }
  wrapped.counts = counts;
  wrapped.local = local;
  // the own search's state for /health, read every minute: its index (built, sources, size) and its own times
  if (geocoder) {
    const look = async () => {
      try {
        const h = await (await realFetch(geocoder.replace(/\/+$/, "") + "/health", { signal: AbortSignal.timeout(2000) })).json();
        const atShard = Array.isArray(h.index?.shards) ? h.index.shards.find((s) => s.cc === "at") : null;
        local.last = {
          ok: !!h.ok, ready: h.ready,
          built: h.index?.built ?? atShard?.built, osm: h.index?.osm ?? atShard?.data, register: h.index?.register,
          entries: h.index?.entries, numbers: h.index?.numbers,
          shards: Array.isArray(h.index?.shards) ? h.index.shards.length : undefined,
          ms: h.ms, at: Math.round(clock() / 1000),
        };
      } catch { local.last = { ok: false, at: Math.round(clock() / 1000) }; }
    };
    look();
    const t = setInterval(look, 60000);
    Deno.unrefTimer?.(t);
  }
  return wrapped;
}

/* ---------- the server ---------- */
export function createApiRelay(opts = {}) {
  const origins = new Set((opts.origins ?? env("API_ORIGINS", DEFAULT_ORIGINS)).split(",").map((s) => s.trim()).filter(Boolean));
  const allowLocal = opts.allowLocal ?? env("API_ALLOW_LOCAL") === "1";
  const trustProxy = opts.trustProxy ?? env("API_TRUST_PROXY") === "1";
  const perSec = opts.perSec ?? num("API_PER_SEC", 10), perMin = opts.perMin ?? num("API_PER_MIN", 300);
  const log = opts.log ?? ((...a) => console.error("api relay:", ...a.map(scrub)));
  // worker.js says "upstream failed <its cache key> <why>" for every failed answer of a service (cachedJson): here as
  // one line a minute per interface, without the key's stop numbers and without any URL
  const said = new Map(), consoleLog = console.log.bind(console);
  if (opts.quietWorker !== false) console.log = (...a) => {
    if (a[0] !== "upstream failed") return consoleLog(...a.map(scrub));
    const k = String(a[1] || "").split("/")[0].replace(/[^a-z0-9]/gi, "").slice(0, 20), now = Date.now();
    if (said.get(k) > now - 60000) return;
    said.set(k, now);
    log(`a service failed for ${k}: ${String(a[2] || "").replace(/https?:\/\/\S*/g, "").slice(0, 60)}`);
  };
  const cache = opts.cache ?? memoryCache({ maxBytes: num("API_CACHE_MB", 128) * 1048576, dir: env("API_CACHE_DIR"), diskBytes: num("API_DISK_MB", 256) * 1048576 });
  const override = Object.fromEntries(env("API_UPSTREAM_OVERRIDE").split(",").filter((x) => x.includes("=")).map((x) => [x.slice(0, x.indexOf("=")), x.slice(x.indexOf("=") + 1)]));
  const upstream = opts.fetch ?? upstreamFetch({ override, log, geocoder: opts.geocoder ?? env("GEOCODER_URL") });
  // worker.js asks globalThis.fetch and caches.default: both are this relay's (it is the only code in this process)
  globalThis.fetch = upstream;
  if (globalThis.caches) Object.defineProperty(globalThis.caches, "default", { value: cache, configurable: true });
  else Object.defineProperty(globalThis, "caches", { value: { default: cache }, configurable: true });
  const ENV = {
    // (worker.js: its own spacing off, the caps here hold for everyone; never hand a question on to a relay)
    API_GATE: "relay",
    LIVE_EVERY: opts.liveEvery ?? env("LIVE_EVERY", "120"), LIVE_FRESH: opts.liveFresh ?? env("LIVE_FRESH", "25"),
    // (worker.js reaches its files only for the pages, never for /api/: there are none here)
    ASSETS: { fetch: () => new Response("not here", { status: 404 }) },
  };
  const pending = new Set();
  const ctx = { waitUntil(p) { const q = Promise.resolve(p).catch(() => {}); pending.add(q); q.finally(() => pending.delete(q)); }, passThroughOnException() {} };
  const started = Date.now();
  const stats = { requests: 0, answered: {}, refused: { origin: 0, rate: 0, method: 0, path: 0 }, errors: 0, byPath: {} };
  const perIp = new Map();

  const okOrigin = (o) => !!o && (origins.has(o) || (allowLocal && /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(o)));
  const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "X-Live-Every, X-Live-Fresh, X-Api" };
  const plain = (status, text, extra = {}) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Api": "relay", ...extra } });

  let salt = crypto.getRandomValues(new Uint8Array(32)), saltDay = Math.floor(Date.now() / 86400000);
  async function pseudonym(ip) {
    const day = Math.floor(Date.now() / 86400000);
    if (day !== saltDay) { salt = crypto.getRandomValues(new Uint8Array(32)); saltDay = day; }
    const data = new Uint8Array([...salt, ...new TextEncoder().encode(ip)]);
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    return "p" + [...h.subarray(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  // (a minute's count dropped once its minute is over, checked every ten seconds; worker.js's own counts likewise,
  // through its hook, also while no request comes)
  let lastPrune = 0;
  const prune = setInterval(() => {
    lastPrune = Date.now();
    const min = Math.floor(lastPrune / 60000);
    for (const [k, v] of perIp) if (v.min !== min) perIp.delete(k);
    globalThis[Symbol.for("tiny-maps.sweepSeen")]?.();
  }, 10000);
  Deno.unrefTimer?.(prune);
  function ipv6Prefix(raw) {
    const ip = String(raw || "?").trim();
    if (!ip.includes(":")) return ip;
    const parts = ip.split("::");
    if (parts.length > 2) return ip;
    const head = parts[0] ? parts[0].split(":") : [];
    const tail = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
    const fill = parts.length === 2 ? Math.max(0, 8 - head.length - tail.length) : 0;
    return [...head, ...Array(fill).fill("0"), ...tail].slice(0, 4).map((h) => (parseInt(h, 16) || 0).toString(16)).join(":");
  }
  function tooFast(ip) {
    const now = Date.now(), sec = Math.floor(now / 1000), min = Math.floor(now / 60000);
    let e = perIp.get(ip);
    if (!e || e.min !== min) e = { min, n: 0, sec, s: 0 };
    if (e.sec !== sec) { e.sec = sec; e.s = 0; }
    e.n++; e.s++;
    perIp.delete(ip);
    perIp.set(ip, e);
    if (perIp.size > 20000) {
      if (now - lastPrune > 1000) { lastPrune = now; for (const [k, v] of perIp) if (v.min !== min) perIp.delete(k); }
      while (perIp.size > 20000) perIp.delete(perIp.keys().next().value);
    }
    return e.s > perSec || e.n > perMin;
  }

  function health() {
    const m = Deno.memoryUsage();
    return new Response(JSON.stringify({
      ok: true, uptime: Math.round((Date.now() - started) / 1000), requests: stats.requests, answered: stats.answered,
      refused: stats.refused, errors: stats.errors, paths: stats.byPath, inFlight: pending.size,
      cache: cache.info?.(), upstream: upstream.counts || {},
      ...(upstream.local && (upstream.local.asked || upstream.local.last) ? { geocoder: (({ downUntil, loggedAt, ...l }) => ({ ...l, down: downUntil > Date.now() }))(upstream.local) } : {}),
      memory: { rssMB: Math.round(m.rss / 1048576), heapMB: Math.round(m.heapUsed / 1048576) },
    }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
  }

  async function handle(req, info) {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin");
    if (req.method === "OPTIONS") {
      return okOrigin(origin) ? new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "GET, HEAD", "Access-Control-Max-Age": "86400", "Cache-Control": "no-store" } })
        : plain(403, "not here");
    }
    if (req.method !== "GET" && req.method !== "HEAD") { stats.refused.method++; return plain(405, "GET only", { Allow: "GET, HEAD" }); }
    if (url.pathname === "/health") return req.method === "HEAD" ? new Response(null, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } }) : health();
    if (!url.pathname.startsWith("/api/") || url.pathname.length > 40 || url.search.length > 2048) { stats.refused.path++; return plain(404, "not here"); }
    // only our own pages (and the apps, which ask as the website): anyone else gets no free proxy
    if (!okOrigin(origin)) { stats.refused.origin++; return plain(403, "only for maps.nenaj.at"); }
    stats.requests++;
    // the visitor's address: from Cloudflare behind the tunnel, else the connection's; one IPv6 subscriber is one /64.
    // Counted only as a pseudonym (a hash with a key that lives in memory and changes every day and at every start):
    // no address is kept here, nor in worker.js's own counts
    let ip = ipv6Prefix((trustProxy && req.headers.get("CF-Connecting-IP")?.trim()) || info?.remoteAddr?.hostname || "?");
    ip = await pseudonym(ip);
    if (tooFast(ip)) {
      stats.refused.rate++;
      return new Response(JSON.stringify({ error: "busy" }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "10", "Cache-Control": "no-store", ...CORS, "X-Api": "relay" } });
    }
    // worker.js's request: from the map on this computer (its own checks pass). Never world.localhost, although
    // worker.js scopes world.nenaj.at's requests to the world by their host: the same address must give the same answer
    // for every page (Cloudflare's cache keeps one); the pages that ask api.nenaj.at say scope=world themselves
    const inner = new Request(`https://maps.localhost${url.pathname}${url.search}`, { method: req.method, headers: { "CF-Connecting-IP": ip } });
    const cc = (req.headers.get("CF-IPCountry") || "").toUpperCase();
    Object.defineProperty(inner, "cf", { value: /^[A-Z0-9]{2}$/.test(cc) ? { country: cc } : {} });
    const name = url.pathname.slice(5);
    if (INTERFACES.has(name)) stats.byPath[name] = (stats.byPath[name] || 0) + 1;
    let res;
    try { res = await worker.fetch(inner, ENV, ctx); } catch (e) {
      stats.errors++;
      log(`error in ${name}: ${e?.name || ""} ${e?.message || e}`);
      return new Response("error", { status: 500, headers: { "Cache-Control": "no-store", ...CORS, "X-Api": "relay" } });
    }
    if (req.method === "HEAD") await res.body?.cancel();
    const out = new Response(req.method === "HEAD" ? null : res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    out.headers.set("X-Api", "relay");
    out.headers.set("X-Content-Type-Options", "nosniff");
    // what says nothing about caching is not cached by Cloudflare in front either (a refusal, an empty route)
    if (!out.headers.has("Cache-Control") || !res.ok) out.headers.set("Cache-Control", "no-store");
    const k = String(Math.floor(res.status / 100)) + "xx";
    stats.answered[k] = (stats.answered[k] || 0) + 1;
    return out;
  }
  const timer = setInterval(() => cache.sweep?.().catch(() => {}), 600000);
  Deno.unrefTimer?.(timer);
  return { handle, cache, stats, ctx, pending, close: () => { clearInterval(timer); clearInterval(prune); } };
}

if (import.meta.main) {
  const port = num("API_PORT", 8796), hostname = env("API_HOST", "127.0.0.1");
  const relay = createApiRelay();
  const server = Deno.serve({
    port, hostname,
    onListen: () => console.error(`api relay on http://${hostname}:${port}`),
    onError: (e) => { console.error("api relay:", scrub(e?.name || "error")); return new Response("error", { status: 500, headers: { "Cache-Control": "no-store" } }); },
  }, (req, info) => relay.handle(req, info));
  const stop = () => { relay.close(); server.shutdown(); };
  try { Deno.addSignalListener("SIGTERM", stop); Deno.addSignalListener("SIGINT", stop); } catch {}
}
