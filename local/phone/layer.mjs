// tiny maps inside the Android and iOS apps: the page answers its own /api/ requests by running worker.js right here,
// so the apps need neither maps.nenaj.at nor its Worker, and keep working when the site is down or over its daily
// limit. Only the pages of the app bundle load this file, as their first script (scripts/app_bundle.py puts it there);
// the contract with the apps' native side is docs/apps.md.
// - a request of the page to /api/... on its own address is answered by worker.js's fetch(request, env, ctx), with
//   env.ASSETS (the bundled files), caches.default (in memory, for as long as max-age says) and ctx.waitUntil
// - worker.js's own requests to the open services go to /__up/<host>/<path>?<query> on the page's address: the app
//   asks the service itself and hands back status, body and Content-Type. The services send no CORS headers, so the
//   page could not ask them directly. Only the hosts on the bundle's list (phone/app.json) and only GET: anything
//   else is refused here, before it leaves the page

const pageFetch = globalThis.fetch.bind(globalThis);
const own = (u) => u.protocol === location.protocol && u.host === location.host;

// The hosts the app's /__up/ serves: the same list the native side reads, asked once (again after a failure)
let hosts = null;
const allowed = () => (hosts ??= pageFetch("/phone/app.json").then((r) => r.json()).then((a) => new Set(a.upstream.hosts))
  .catch(() => { hosts = null; return new Set(); }));
allowed();

// Valhalla takes its JSON as ?json= on a GET as well. The app's side only knows GET, so the one POST worker.js sends
// (the speed limits along a car route) is asked that way. Valhalla's server refuses addresses over about 8 KB: a longer
// one (a long drive) is not sent, and that route has no speed limit sign in the apps.
const JSON_GET = new Set(["valhalla1.openstreetmap.de"]);
const MAX_GET = 7800;

// fetch as worker.js sees it (phone/worker.mjs imports it in place of the platform's)
export async function fetch(input, init) {
  const req = new Request(input, init);
  const url = new URL(req.url);
  const refuse = (why) => { throw new TypeError(`tiny maps app: ${why}: ${url.origin}${url.pathname}`); };
  if (url.protocol !== "https:" || url.port || url.username || url.password) refuse("not a plain https address");
  if (!(await allowed()).has(url.hostname)) refuse("not on the app's list of services");
  let path = url.pathname + url.search;
  if (req.method === "POST" && JSON_GET.has(url.hostname) && !url.search) {
    path = url.pathname + "?json=" + encodeURIComponent(await req.text());
    if (path.length > MAX_GET) refuse("too long to ask as a GET");
  } else if (req.method !== "GET") refuse(`${req.method} is not asked through the app`);
  return pageFetch(`/__up/${url.hostname}${path}`, { signal: req.signal });
}

// caches.default: answers kept in memory for as long as they say (Cache-Control max-age), as local/serve.mjs does;
// at most 300 of them, a phone's memory is not a server's
const kept = new Map();
const cacheKey = (r) => (typeof r === "string" ? r : r.url);
export const caches = {
  default: {
    async match(r) {
      const e = kept.get(cacheKey(r));
      if (!e) return undefined;
      if (e.until < Date.now()) { kept.delete(cacheKey(r)); return undefined; }
      return new Response(e.body, { status: e.status, headers: e.headers });
    },
    async put(r, res) {
      const age = Number(/(?:s-)?max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1] || 0);
      if (!age) return;
      kept.set(cacheKey(r), { body: await res.arrayBuffer(), status: res.status, headers: [...res.headers], until: Date.now() + age * 1000 });
      if (kept.size > 300) {
        const now = Date.now();
        for (const [k, e] of kept) if (e.until < now) kept.delete(k);
        if (kept.size > 300) kept.delete(kept.keys().next().value);
      }
    },
  },
};

// env.ASSETS: the bundled files, from the app's own address. API_GATE=app: the page asks api.nenaj.at first (data-api,
// through /__up/, site/app.js apiFetch) and comes here only while it cannot be reached; worker.js then spaces its
// requests as on Cloudflare (MODE app) and never asks Nominatim (not on the bundle's list). LIVE_EVERY and LIVE_FRESH:
// how often the page asks for the Öffis' live times while answered here (worker.js, paced()): every 60 s for the
// vehicles on the map, after 20 s for new ones (no stop platform is asked more often than every 20 s anyway, wlStops)
const env = {
  ASSETS: { fetch: (r) => { const u = new URL(cacheKey(r)); return pageFetch(u.pathname + u.search, { method: r.method || "GET" }); } },
  API_GATE: "app", LIVE_EVERY: "60", LIVE_FRESH: "20",
};
const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} };

// worker.js, loaded at the first question (the map's first minutes ask none)
let worker = null;
async function answer(req, url) {
  let w;
  try { w = (await (worker ??= import("./worker.mjs"))).default; } catch (err) {
    worker = null;
    console.error("tiny maps app: worker.js did not load", err);
    return new Response("Fehler / error", { status: 500 });
  }
  // the host tells worker.js which map asks: the world's routes and searches may go anywhere on the planet
  const host = document.documentElement.dataset.city === "welt" ? "world.localhost" : "maps.localhost";
  const inner = new Request(`https://${host}${url.pathname}${url.search}`, { method: req.method, headers: req.headers });
  try {
    return await w.fetch(inner, env, ctx);
  } catch (err) {
    console.error("tiny maps app:", url.pathname, err);
    return new Response("Fehler / error", { status: 500 });
  }
}

// with ?test the answers given here are listed (local/phone/test.mjs reads them)
const log = new URLSearchParams(location.search).has("test") ? (window.__phone = { answered: [] }).answered : null;

globalThis.fetch = function (input, init) {
  let url;
  try { url = new URL(input instanceof Request ? input.url : String(input), location.href); } catch { return pageFetch(input, init); }
  if (!own(url) || !url.pathname.startsWith("/api/")) return pageFetch(input, init);
  const req = new Request(input, init);
  if (req.signal.aborted) return Promise.reject(req.signal.reason);
  const t0 = performance.now();
  const res = answer(req, url).then((r) => {
    log?.push({ path: url.pathname, query: url.search, status: r.status, ms: Math.round(performance.now() - t0) });
    return r;
  });
  // the page may give up on a request (fetch's signal): it is told so at once, as with a real one
  return new Promise((resolve, reject) => {
    req.signal.addEventListener("abort", () => reject(req.signal.reason), { once: true });
    res.then(resolve, reject);
  });
};
