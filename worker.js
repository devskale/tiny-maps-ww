// Serves the map pages and passes a few open services through (route, trips, departures, address search, the address at a point).
// One address for everything: the whole world at maps.nenaj.at/ (opening over the country its visitor is in), the
// Austrian cities (maps.nenaj.at/wien ...) and the capitals with live public transport (maps.nenaj.at/helsinki ...).
// The world's former addresses, maps.nenaj.at/welt and world.nenaj.at, lead to "/" (world.nenaj.at hands its visitors
// over, see movePage).
const HOSTS = { maps: "welt" };
const CITY_PATHS = ["wien", "graz", "linz", "salzburg", "innsbruck", "klagenfurt", "stpoelten", "bregenz", "eisenstadt"];
// the cities' former own addresses (vienna.nenaj.at ...): every page there moves for good to its place on maps.nenaj.at
const LEGACY = { vienna: "wien", graz: "graz", linz: "linz", salzburg: "salzburg", innsbruck: "innsbruck", klagenfurt: "klagenfurt",
  stpoelten: "stpoelten", bregenz: "bregenz", eisenstadt: "eisenstadt" };
function legacyTarget(slug, url) {
  // a rewrite rule in front may already have turned "/x" into "/p/<host>/x"
  const p = url.pathname.replace(/^\/p\/[a-z]+\.nenaj\.at/, "") || "/";
  const q = new URLSearchParams(url.search); q.delete("city");
  const qs = q.toString() ? "?" + q : "";
  if (p.startsWith("/orte")) return `/orte/${slug}${p.slice(5) || "/"}`.replace(/\/\/+/g, "/");
  if (p.startsWith("/en/places")) return `/en/places/${slug}${p.slice(10) || "/"}`.replace(/\/\/+/g, "/");
  if (["/sitemap.xml", "/robots.txt", "/llms.txt", "/datenschutz", "/impressum", "/privacy", "/legal"].includes(p)) return p;
  const app = p.match(/^\/s\/([a-z]+)\/?$/);
  if (app) return app[1] === "oesterreich" || app[1] === "welt" ? "/" + qs : `/${app[1]}${qs}`;
  return `/${slug}${qs}`;
}

// Per-address limits for the interfaces, per minute. Kept in this isolate's memory, so they are a guard against
// runaway scripts and bots, not an exact count; the hard limit belongs in front of the Worker (a Cloudflare rate
// limiting rule). The open services behind them (Photon, Nominatim, FOSSGIS, Wiener Linien) ask for fair use. The
// address search allows more, as it answers while someone types (cached answers count too; in Austria with a pause of
// 150 ms after a key, answered by our own search, relay/geocoder).
const LIMITS = { "/api/route": 30, "/api/trip": 20, "/api/departures": 30, "/api/geocode": 90, "/api/reverse": 20, "/api/stoerungen": 20, "/api/raeder": 20, "/api/baustellen": 20, "/api/fahrzeug": 40, "/api/live": 40, "/api/live2": 30, "/api/where": 10, "/api/warnungen": 20, "/api/pegel": 20, "/api/feiertage": 10, "/api/geocode#bulk": 40, "/og": 30 };
// (a minute's count dropped once it is over: looked through at most every ten seconds, with the next request, and on
// the API relay also every ten seconds by its own timer, through the hook on globalThis below; there the address here
// is already its pseudonym, relay/api.mjs)
const seen = new Map();
const MAX_SEEN = 15000;
let seenPruned = 0;
function sweepSeen(now = Date.now()) { seenPruned = now; for (const [k, v] of seen) if (now - v.t > 60000) seen.delete(k); }
globalThis[Symbol.for("tiny-maps.sweepSeen")] = sweepSeen;
// expand RFC 5952 compressed IPv6 (e.g. 2001:db8::1) into 8 hextets before taking the /64 prefix so clients cannot
// rotate host bits inside :: to bypass per-/64 limits
function clientAddr(raw) {
  const ip = String(raw || "?").trim();
  if (!ip.includes(":")) return ip;
  const parts = ip.split("::");
  if (parts.length > 2) return ip;
  const head = parts[0] ? parts[0].split(":") : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
  if (parts.length === 1 && head.length === 8) return head.slice(0, 4).map((h) => (parseInt(h, 16) || 0).toString(16)).join(":");
  const fill = Math.max(0, 8 - head.length - tail.length);
  const full = [...head, ...Array(fill).fill("0"), ...tail].slice(0, 8);
  return full.slice(0, 4).map((h) => (parseInt(h, 16) || 0).toString(16)).join(":");
}
function tooMany(request, path) {
  const max = LIMITS[path] || 10;   // a path not listed (a typo, a probe) gets a small share too
  const ip = clientAddr(request.headers.get("CF-Connecting-IP"));
  const key = path + "|" + ip, now = Date.now();
  let e = seen.get(key);
  if (!e || now - e.t > 60000) e = { t: now, n: 0 };
  e.n++;
  seen.delete(key);
  seen.set(key, e);
  if (now - seenPruned > 10000) sweepSeen(now);
  while (seen.size > MAX_SEEN) seen.delete(seen.keys().next().value);
  return e.n > max;
}
// a request without Sec-Fetch-Site: from this site when its Origin or Referer names it, or made on this computer
function fromHere(request, url) {
  // (the local server hands requests on as maps.localhost and world.localhost)
  if (/(^|\.)localhost$|^127\.0\.0\.1$|^\[::1\]$/.test(url.hostname)) return true;
  for (const h of ["Origin", "Referer"]) {
    const v = request.headers.get(h);
    if (!v) continue;
    try { if (new URL(v).origin === url.origin) return true; } catch {}
  }
  return false;
}
// the world map (maps.nenaj.at/welt and the capitals) asks for the whole planet with scope=world; tabs still open on
// its former address, world.nenaj.at, ask from there without it
const worldScope = (url) => url.searchParams.get("scope") === "world" || url.hostname.startsWith("world.");
const slowDown = () => new Response(JSON.stringify({ error: "busy" }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "30" } });

/* ---------- link previews (docs/link-previews.md) ----------
   A shared link carries what its preview needs in its query (site/app.js shareLink): ?s=place&n=<name>&p=<lon,lat>
   and so on, beside the hash that opens it. The cities' pages are files that never reach the Worker, so a shared link
   names its page as /s/<page> (on "/", the world, the Worker runs anyway: "/?s=..."). Link-preview crawlers (by user
   agent) get the page with its head rewritten: its own title, description and a picture of it (/og/1/<kind>.png,
   drawn by the relay relay/og.mjs); everyone else is sent on to the plain page, the hash going along, so the page
   opens exactly as before. Every value is checked and capped here and escaped where it is written. */
// iMessage asks as "... facebookexternalhit/1.1 Facebot Twitterbot/1.0", Signal as "WhatsApp/2"
const PREVIEW_BOTS = /WhatsApp|TelegramBot|Twitterbot|facebookexternalhit|meta-externalagent|Facebot|LinkedInBot|Slackbot|Discordbot|Applebot|SkypeUriPreview|Iframely|Embedly|Pinterestbot|redditbot|Mastodon|Cardyb|Synapse/i;
const isPreviewBot = (request) => PREVIEW_BOTS.test(request.headers.get("User-Agent") || "");
// (city: a page as a whole, a city, a country or the world: the pages of the countries and capitals name it as their picture)
const PV_KINDS = ["place", "route", "nav", "veh", "ride", "flight", "view", "city"];
const PV_KEYS = ["s", "pg", "hl", "n", "c", "p", "f", "fp", "l", "d", "dp", "m", "km", "min", "h", "z", "t", "r"];
function pvText(v, max) {
  if (typeof v !== "string") return "";
  const s = v.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿￰-￿]/g, " ")
    .replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();
  const chars = [...s];
  return chars.length > max ? chars.slice(0, max - 1).join("").trimEnd() + "…" : s;
}
function pvPoint(v) {
  const m = /^(-?\d{1,3}(?:\.\d{1,6})?),(-?\d{1,2}(?:\.\d{1,6})?)$/.exec(v || "");
  return m && Math.abs(+m[1]) <= 180 && Math.abs(+m[2]) <= 85 ? [+(+m[1]).toFixed(5), +(+m[2]).toFixed(5)] : null;
}
// what a link's query says, checked (the relay checks it again, relay/og.mjs ogParams); null when anything is off
function previewOf(q) {
  const s = q.get("s");
  if (!PV_KINDS.includes(s)) return null;
  const o = { s };
  for (const [k, max] of [["n", 60], ["f", 60], ["d", 60], ["l", 12]]) { const v = pvText(q.get(k), max); if (v) o[k] = v; }
  for (const k of ["p", "fp", "dp"]) if (q.has(k)) { const v = pvPoint(q.get(k)); if (!v) return null; o[k] = v; }
  const num = (k, ok) => { if (!q.has(k)) return true; const v = Number(q.get(k)); if (!ok(v)) return false; o[k] = v; return true; };
  if (!num("km", (v) => v > 0 && v < 25000) || !num("min", (v) => Number.isInteger(v) && v > 0 && v < 10000)
    || !num("h", (v) => Number.isInteger(v) && v >= 0 && v < 360) || !num("z", (v) => v >= 1 && v <= 19)) return null;
  if (o.km) o.km = Math.round(o.km * 10) / 10;
  if (o.z) o.z = Math.round(o.z * 10) / 10;
  if (q.has("c")) { if (!/^[a-z]{2,20}$/.test(q.get("c"))) return null; o.c = q.get("c"); }
  if (q.has("m")) { if (!["auto", "rad", "fuss", "oeffi"].includes(q.get("m"))) return null; o.m = q.get("m"); }
  if (q.has("hl")) { if (!/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(q.get("hl"))) return null; o.hl = q.get("hl"); }
  if (q.has("pg")) { if (!/^[a-z0-9-]{1,40}$/.test(q.get("pg"))) return null; o.pg = q.get("pg"); }
  if (q.has("t")) { if (!["stadt", "land", "welt"].includes(q.get("t"))) return null; o.t = q.get("t"); }
  // (the line as the page simplified it, an encoded polyline: only its characters and length here, the relay reads it)
  if (q.has("r")) { if (!/^[\x3f-\x7e]{2,400}$/.test(q.get("r"))) return null; o.r = q.get("r"); }
  if (!o.p || ((s === "veh" || s === "ride" || s === "flight") && !o.l)) return null;
  return o;
}
function pvQuery(o) {
  const q = new URLSearchParams();
  for (const k of PV_KEYS) if (o[k] !== undefined) q.set(k, Array.isArray(o[k]) ? o[k].map((x) => x.toFixed(5).replace(/\.?0+$/, "")).join(",") : String(o[k]));
  return q.toString();
}
// the words of a preview in the link's language: German as written, English here, the other languages from the page's
// own translations (site/i18n/<code>.json); what is missing stays English
const PV_EN = { "{place} auf der Karte": "{place} on the map", "Route nach {goal}": "Route to {goal}", "Navigation nach {goal}": "Navigation to {goal}",
  "Mitfliegen: {cs} nach {to}": "Fly along: {cs} to {to}", "Mitfliegen: {cs}": "Fly along: {cs}", "Richtung {to}": "towards {to}",
  "Mitfahren: {line} Richtung {to}, ab {stop}": "Ride along: {line} towards {to}, from {stop}", "Punkt auf der Karte": "Point on the map",
  "Auto": "Car", "Rad": "Bike", "Zu Fuß": "Walk", "Öffis": "Transit", "Wien": "Vienna", "Österreich": "Austria", "Welt": "World" };
async function pvWords(hl, env, url) {
  if (hl === "de") return { ui: {}, places: {} };
  if (hl && hl !== "en") {
    const res = await env.ASSETS.fetch(new Request(new URL(`/i18n/${hl}.json`, url))).catch(() => null);
    if (res?.ok) { try { const j = await res.json(); return { ui: { ...PV_EN, ...(j.ui || {}) }, places: j.places || {} }; } catch {} }
  }
  return { ui: PV_EN, places: PV_EN };
}
// title, description and picture of a shared link (o from previewOf), for the page html (its own title names the city)
async function previewMeta(o, html, url, env, shared) {
  const hl = o.hl || (/data-focus="/.test(html) ? "en" : "de");
  const words = await pvWords(hl, env, url);
  const tr = (k, vars = {}) => (hl === "de" ? k : words.ui[k] || PV_EN[k] || k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? "");
  const own = (/<title>([^<,]*), [^<]*<\/title>/.exec(html)?.[1] || "").trim();
  const city = o.pg === "welt" || !own ? "" : (hl === "de" ? own : words.places[own] || own);
  const mode = o.m ? tr({ auto: "Auto", rad: "Rad", fuss: "Zu Fuß", oeffi: "Öffis" }[o.m]) : "";
  const num = (v) => (hl === "de" ? String(v).replace(".", ",") : String(v));
  const facts = [mode, o.km ? `${num(o.km)} km` : "", o.min ? (o.min >= 60 ? `${Math.floor(o.min / 60)} h ${String(o.min % 60).padStart(2, "0")} min` : `${o.min} min`) : ""].filter(Boolean);
  let title, desc;
  if (o.s === "place" || o.s === "view" || o.s === "city") {
    const name = o.n || city || own;
    title = o.n && city && o.n !== city ? `${o.n}, ${city}` : name;
    desc = tr("{place} auf der Karte", { place: name });
  } else if (o.s === "route" || o.s === "nav") {
    title = tr(o.s === "route" ? "Route nach {goal}" : "Navigation nach {goal}", { goal: o.n || tr("Punkt auf der Karte") });
    desc = [title, ...facts].join(" · ");
  } else if (o.s === "veh") {
    title = o.d ? `${o.l} ${tr("Richtung {to}", { to: o.d })}` : o.l;
    desc = tr("{place} auf der Karte", { place: title });
  } else if (o.s === "ride") {
    title = o.d && o.n ? tr("Mitfahren: {line} Richtung {to}, ab {stop}", { line: o.l, to: o.d, stop: o.n }) : o.l;
    desc = title;
  } else {
    title = o.f && o.d ? `${o.l} ${o.f} → ${o.d}` : o.d ? tr("Mitfliegen: {cs} nach {to}", { cs: o.l, to: o.d }) : tr("Mitfliegen: {cs}", { cs: o.l });
    desc = o.d ? tr("Mitfliegen: {cs} nach {to}", { cs: o.l, to: o.d }) : tr("Mitfliegen: {cs}", { cs: o.l });
  }
  const cap = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s);
  return { title: cap(title, 110), desc: cap(desc, 200), url: shared, image: new URL(`/og/1/${o.s}.png?${pvQuery({ ...o, hl })}`, url).href, lang: hl };
}
const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// The page's head with the preview's tags: through HTMLRewriter on Cloudflare, by replacing the same tags where it does
// not exist (Deno: the portable app, the API relay), both from the one set of values
const PV_TAGS = (m) => ({ 'meta[property="og:title"]': m.title, 'meta[name="twitter:title"]': m.title, 'meta[property="og:description"]': m.desc,
  'meta[property="og:url"]': m.url, 'meta[property="og:image"]': m.image, 'meta[name="twitter:image"]': m.image,
  'meta[property="og:image:alt"]': m.title, 'meta[name="twitter:image:alt"]': m.title, 'meta[property="og:image:width"]': "1200", 'meta[property="og:image:height"]': "630" });
const pvExtra = (m) => `<meta property="og:image:type" content="image/png">\n<meta name="twitter:description" content="${attr(m.desc)}">\n<meta name="robots" content="noindex">\n`;
function withPreview(html, m, init) {
  if (typeof HTMLRewriter === "function") {
    let rw = new HTMLRewriter().on("head > title", { element(e) { e.setInnerContent(m.title); } })
      .on("head", { element(e) { e.append(pvExtra(m), { html: true }); } });
    for (const [sel, v] of Object.entries(PV_TAGS(m))) rw = rw.on(sel, { element(e) { e.setAttribute("content", v); } });
    return rw.transform(new Response(html, init));
  }
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(m.title)}</title>`);
  for (const [sel, v] of Object.entries(PV_TAGS(m))) {
    const [, k, name] = /^meta\[(\w+)="([^"]+)"\]$/.exec(sel);
    html = html.replace(new RegExp(`(<meta ${k}="${name.replace(/[.:]/g, "\\$&")}" content=")[^"]*(")`), (_, a, b) => a + attr(v) + b);
  }
  return new Response(html.replace("</head>", () => pvExtra(m) + "</head>"), init);
}
// a shared link /s/<page>?s=...: the crawler's page, or on to the plain page (the hash goes along by itself)
async function sharedLink(request, url, env, slug) {
  const keep = new URLSearchParams();
  for (const k of ["city", "planner"]) if (url.searchParams.has(k)) keep.set(k, url.searchParams.get(k));
  const target = (slug === "welt" ? "/" : `/${slug}`) + (keep.toString() ? "?" + keep : "");
  const away = () => new Response(null, { status: 302, headers: { Location: new URL(target, url).href, "Cache-Control": "no-store" } });
  const o = previewOf(url.searchParams);
  if (!o || !isPreviewBot(request)) return away();
  const page = await env.ASSETS.fetch(new Request(new URL(slug === "welt" || CITY_PATHS.includes(slug) ? `/c/${slug}` : `/${slug}`, url)));
  if (!page.ok || !(page.headers.get("Content-Type") || "").includes("text/html")) return away();
  const html = await page.text();
  const canon = new URL(`/s/${slug}?${pvQuery(o)}`, url).href;
  const m = await previewMeta({ ...o, pg: slug }, html, url, env, canon);
  return withPreview(html, m, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin", "Permissions-Policy": "camera=(), microphone=(self), geolocation=(self), interest-cohort=()", "Content-Security-Policy": await pageCsp(html) } });
}
// a preview's picture: from the relay (OG_RELAY, relay/og.mjs), kept in Cloudflare's cache under its canonical address;
// the page's own static picture when the relay does not answer in time
async function ogImage(request, url, env, ctx) {
  const m = /^\/og\/1\/([a-z]+)\.png$/.exec(url.pathname), o = m && url.search.length <= 1200 ? previewOf(url.searchParams) : null;
  if (!o || o.s !== m[1]) return new Response("not here", { status: 404, headers: { "Cache-Control": "no-store" } });
  const path = `/og/1/${o.s}.png?${pvQuery(o)}`, key = new Request(new URL(path, url).href);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  if (tooMany(request, "/og")) return slowDown();
  // (OG_RELAY "off": an instance without the relay draws no previews)
  if (env.OG_RELAY === "off") return new Response("not here", { status: 404, headers: { "Cache-Control": "no-store" } });
  const relay = String(env.OG_RELAY || "https://api.nenaj.at").replace(/\/+$/, "");
  const up = /^https?:\/\/[a-z0-9.:-]+$/i.test(relay) ? await fetch(relay + path, { signal: AbortSignal.timeout(6000) }).catch(() => null) : null;
  if (up?.ok && up.headers.get("Content-Type") === "image/png" && Number(up.headers.get("Content-Length") || 0) <= 2 << 20) {
    const res = new Response(up.body, { headers: { "Content-Type": "image/png", "Cache-Control": up.headers.get("Cache-Control") || "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
    ctx.waitUntil(caches.default.put(key, res.clone()).catch(() => {}));
    return res;
  }
  // the page's own picture (the world's for a country), for five minutes, so the next crawler may get the drawn one
  for (const f of [o.pg ? `/og-${o.pg}.jpg` : "", "/og-welt.jpg"]) {
    if (!f) continue;
    const res = await env.ASSETS.fetch(new Request(new URL(f, url))).catch(() => null);
    if (res?.ok) return new Response(res.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
  }
  return new Response("not here", { status: 404, headers: { "Cache-Control": "no-store" } });
}

// Former city sites, now towns on maps.nenaj.at (only the Landeshauptstädte keep a site of their own)
const MOVED = { wels: { town: "wels", at: "13/48.1570/14.0260/0/0" }, villach: { town: "villach", at: "13/46.6140/13.8470/0/0" } };

export default {
  async fetch(request, env, ctx) {
    // Everything here is read-only. A POST to a page used to reach the assets twice with the same body stream
    // and crash the Worker (error 1101, seen from scanners on 2026-12-02).
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
    }
    const url = new URL(request.url);
    const legacy = LEGACY[url.hostname.split(".")[0]];
    if (legacy) {
      const to = legacyTarget(legacy, url);
      return Response.redirect(to.startsWith("https://") ? to : "https://maps.nenaj.at" + to, 301);
    }
    const moved = MOVED[url.hostname.split(".")[0]];
    if (moved) {
      const p = url.pathname;
      const to = p.startsWith("/orte") ? `/orte/${moved.town}${p.slice(5) || "/"}`.replace(/\/\/+/g, "/")
        : p.startsWith("/en/places") ? `/en/places/${moved.town}${p.slice(10) || "/"}`.replace(/\/\/+/g, "/")
        : `/${url.search}#map=${moved.at}`;
      return Response.redirect("https://maps.nenaj.at" + to, 301);
    }
    if (url.pathname.startsWith("/api/")) {
      // only the maps themselves: a browser says where a request comes from, other sites get no free proxy. A request
      // that says nothing at all (no Sec-Fetch-Site, sent by every browser since 2023, and no Referer or Origin of
      // this site, which older ones send) is no visit of the map but a script: refused here, before any work upstream.
      // (Not on this computer: the desktop launcher asks the local server's /api/live2 for its pace with a bare
      // request, see desktop/src-tauri/src/server.rs pace)
      const site = request.headers.get("Sec-Fetch-Site");
      if (site ? site !== "same-origin" : !fromHere(request, url)) return new Response("not here", { status: 403 });
      if (tooMany(request, url.pathname)) return slowDown();
      // (the Google import's lookups, bulk=1: a limit of their own on top, see geocode)
      if (url.pathname === "/api/geocode" && url.searchParams.get("bulk") === "1" && tooMany(request, "/api/geocode#bulk")) return slowDown();
      // where this runs (see "towards the services"): the relay says so, Cloudflare's runtime names itself
      MODE = env?.API_GATE === "relay" ? "relay" : env?.API_GATE === "app" ? "app"
        : env?.API_GATE === "edge" || globalThis.navigator?.userAgent === "Cloudflare-Workers" ? "edge" : "own";
      // the city your internet connection belongs to, for the location button when the browser has no position
      if (url.pathname === "/api/where") return whereFrom(request, env);
      // (API_RELAY is set only for the Worker, in wrangler.jsonc: wherever it is set, the relay is asked first)
      if (MODE !== "relay" && env?.API_RELAY) {
        const relayed = await viaRelay(url, env, ctx);
        // (the live times carry this Worker's pace, LIVE_EVERY and LIVE_FRESH of wrangler.jsonc, not the relay's)
        if (relayed) return url.pathname === "/api/live" || url.pathname === "/api/live2" ? paced(relayed, env) : relayed;
      }
    }
    // a link preview's picture, and a shared link of a page that is a file (docs/link-previews.md)
    if (url.pathname.startsWith("/og/")) return ogImage(request, url, env, ctx);
    const sharedAt = url.searchParams.has("s") && !url.hostname.startsWith("world.") ? /^\/s\/([a-z0-9-]{1,40})$/.exec(url.pathname) : null;
    if (sharedAt) return sharedLink(request, url, env, sharedAt[1]);
    // world.nenaj.at, the world's former address: everything but the interfaces (tabs still open there use them)
    // hands over to maps.nenaj.at. The page itself carries this browser's favourites and settings along (site/move.js);
    // sitemap, robots and llms.txt move for good. (The capitals' pages, /helsinki ..., are files that never reach
    // here: their start script sends a visit on this address to the same page, see site/boot.js)
    if (url.hostname.split(".")[0] === "world" && !url.pathname.startsWith("/api/")) {
      if (["/sitemap.xml", "/robots.txt", "/llms.txt"].includes(url.pathname)) return Response.redirect("https://maps.nenaj.at" + url.pathname, 301);
      // (a page's path has no file ending: the files the page itself loads, move.js and its own, are served as they are)
      if (!/\.[a-z0-9]+$/i.test(url.pathname)) return movePage(request, url, env);
      return env.ASSETS.fetch(request);
    }
    if (url.pathname === "/api/departures") return departures(url, ctx);
    if (url.pathname === "/api/trip") return trip(url, ctx);
    if (url.pathname === "/api/route") return carRoute(url, ctx);
    if (url.pathname === "/api/geocode") return geocode(url, ctx);
    if (url.pathname === "/api/reverse") return reverse(url, ctx);
    if (url.pathname === "/api/stoerungen") return disruptions(ctx);
    if (url.pathname === "/api/raeder") return bikes(ctx);
    if (url.pathname === "/api/baustellen") return roadworks(ctx);
    if (url.pathname === "/api/fahrzeug") return vehicleAt(url, ctx);
    if (url.pathname === "/api/warnungen") return warnings(ctx);
    if (url.pathname === "/api/pegel") return gauges(ctx);
    if (url.pathname === "/api/feiertage") return holidays(url, ctx);
    // (on Cloudflare the old address /api/live is answered from the files, without the Worker: see wrangler.jsonc)
    if (url.pathname === "/api/live" || url.pathname === "/api/live2") return paced(await liveTimes(url, ctx), env);
    // the plain list pages, sitemap, robots and llms.txt live per city under /p/<city>/
    // (such an instance is not the public site: it asks the search engines to stay out, and has no sitemap of its own)
    if (env?.HOME_CITY && url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    const lists = url.pathname.startsWith("/orte") || url.pathname.startsWith("/en/places");
    if (lists || ["/sitemap.xml", "/robots.txt", "/llms.txt"].includes(url.pathname)) {
      const slug = HOSTS[url.hostname.split(".")[0]] || "welt";
      const path = lists ? url.pathname.replace(/\/?$/, "/").replace(/\/index\.html\/$/, "/") : url.pathname;
      const hostName = Object.keys(HOSTS).find((h) => HOSTS[h] === slug) + ".nenaj.at";
      const res = await env.ASSETS.fetch(new Request(new URL(`/p/${hostName}${path}`, url), request));
      if (res.ok && (res.headers.get("Content-Type") || "").includes("text/html")) {
        // same policy as the map pages, so Cloudflare's own check script runs instead of logging an error
        const out = new Response(res.body, res);
        out.headers.set("Content-Security-Policy", await pageCsp(""));
        return out;
      }
      if (res.ok || res.status === 304) return res;
      return env.ASSETS.fetch(new Request(new URL("/404.html", url), request));
    }
    // a city typed with a capital (phones capitalise the first letter: /Wien) or with index.html: its own address
    let path = url.pathname;
    try { path = decodeURIComponent(path); } catch {}
    const typed = path.match(/^\/([A-Za-zÄÖÜäöü. -]+)(?:\/(?:index\.html)?)?$/);
    if (typed) {
      const lower = typed[1].toLowerCase().replace(/[. -]/g, "").replace("ö", "oe").replace("ä", "ae").replace("ü", "ue");
      if (CITY_PATHS.includes(lower) && url.pathname !== `/${lower}` && url.pathname !== `/${lower}/`) return Response.redirect(new URL(`/${lower}${url.search}`, url).href, 301);
    }
    // /s/<city> was how an installed app switched cities; now every city has its own path on the same address
    const inApp = url.pathname.match(/^\/s\/([a-z]+)\/?$/);
    if (inApp) return Response.redirect(new URL(CITY_PATHS.includes(inApp[1]) ? `/${inApp[1]}` : "/", url).href + url.search, 301);
    const cityPath = url.pathname.match(/^\/([a-z]+)\/?$/)?.[1];
    // the world's former addresses (/welt, in English /world): the world is "/" now (on Cloudflare /welt is sent on by
    // site/_redirects and never reaches here; the portable app, local/serve.mjs, asks this for it)
    if (cityPath === "world" || cityPath === "welt") return Response.redirect(new URL("/" + url.search, url).href, 301);
    // (on Cloudflare only "/" and /index.html get here: the cities' pages are files there, site/wien.html ..., see
    // wrangler.jsonc; the portable app, local/serve.mjs, still asks this for every page)
    // an instance for one city (HOME_CITY, wrangler.ww.jsonc): its address alone leads to that city's page
    if (env?.HOME_CITY && CITY_PATHS.includes(env.HOME_CITY) && (url.pathname === "/" || url.pathname === "/index.html"))
      return Response.redirect(new URL(`/${env.HOME_CITY}${url.search}`, url).href, 302);
    if (url.pathname === "/" || url.pathname === "/index.html" || CITY_PATHS.includes(cityPath)) {
      // ?city= only matters where there is no known host (local testing)
      const sub = url.hostname.split(".")[0];
      // a nenaj.at address this Worker does not know: no stand-in page (an installed app would keep it)
      if (!HOSTS[sub] && url.hostname.endsWith(".nenaj.at")) return new Response("Diese Karte gibt es nicht.", { status: 404, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });
      // maps.nenaj.at/wien: the city; maps.nenaj.at/: the world
      const slug = CITY_PATHS.includes(cityPath) ? cityPath
        : HOSTS[sub] || (/^[a-z]+$/.test(url.searchParams.get("city") || "") ? url.searchParams.get("city") : "welt");
      const page = await env.ASSETS.fetch(new Request(new URL(`/c/${slug}`, url), request));
      if (page.ok) {
        let html = await page.text();
        // a shared place (?at=Georgetown): its name in the title and the link preview
        // (replacer functions, so "$&" or "$'" in the name stay plain text and cannot repeat the page)
        const at = (url.searchParams.get("at") || "").replace(/[<>"'&$\u0000-\u001f\u007f-\u009f]/g, "").trim().slice(0, 60);
        if (at) {
          const title = `${at}, Karte`;
          html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
            .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + title)
            .replace(/(<meta name="twitter:title" content=")[^"]*/, (_, a) => a + title)
            .replace(/(<meta property="og:description" content=")/, (_, a) => `${a}${at} on the map. `);
        }
        // the world opens over the country its visitor is in: Cloudflare names it with every request (two letters,
        // ISO 3166; XX when it does not know, T1 for Tor), the page looks it up (site/app.js, "where the map starts").
        // Only the country, never anything finer, and only in this one answer: nothing about the visitor is kept
        const cc = String(request.cf?.country || "");
        if (slug === "welt" && /^[A-Z]{2}$/.test(cc) && cc !== "XX" && cc !== "T1") html = html.replace(/<html\b/, `<html data-country="${cc}"`);
        // a shared link opened by a link-preview crawler: its own title, description and picture (everyone else gets
        // the page as it is)
        const shared = url.searchParams.has("s") && isPreviewBot(request) ? previewOf(url.searchParams) : null;
        if (shared) {
          const canon = new URL((slug === "welt" ? "/" : `/${slug}`) + "?" + pvQuery(shared), url).href;
          const m = await previewMeta({ ...shared, pg: slug }, html, url, env, canon);
          return withPreview(html, m, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin", "Permissions-Policy": "camera=(), microphone=(self), geolocation=(self), interest-cohort=()", "Content-Security-Policy": await pageCsp(html) } });
        }
        const res = new Response(html, page);
        res.headers.set("Cache-Control", "no-cache");
        res.headers.set("Content-Security-Policy", await pageCsp(html));
        return res;
      }
    }
    return env.ASSETS.fetch(request);
  },
};

/* /api/where: roughly where the visitor is, for the location button when the browser cannot give a position (a computer
   without GPS or Wi-Fi positioning, or the position not allowed). Only Cloudflare's own data about the request
   (request.cf: the country and the city the connection belongs to, with its middle), asked of no other service. The
   answer holds only the country, the city and that middle rounded to a tenth of a degree (about 10 km), never more;
   nothing is logged or kept, and no cache may keep it. Answered on Cloudflare only: the API relay (relay/api.mjs) gets
   the request through Cloudflare's tunnel without that data and has no geo-IP data of its own, and the program on your
   own computer (local/serve.mjs) knows no city either (there only its test hook, WHERE_TEST, makes one up). Everywhere
   else 404, and the map says the position is not available, as before. */
function whereFrom(request, env) {
  const no = () => new Response("not here", { status: 404, headers: { "Cache-Control": "no-store, private" } });
  if (MODE === "relay" || MODE === "app" || (MODE === "own" && env?.WHERE_TEST !== "1")) return no();
  const cf = request.cf || {};
  const text = (v) => String(v ?? "").replace(/[\u0000-\u001f<>"&]/g, "").trim().slice(0, 60);
  const cc = text(cf.country).toUpperCase();
  // (Tor: the city would be the exit's, somewhere else)
  if (cc === "T1") return no();
  const country = /^[A-Z]{2}$/.test(cc) && cc !== "XX" && cc !== "T1" ? cc : "";
  const lat = Number(cf.latitude), lon = Number(cf.longitude);
  // (a point only with its city: without one Cloudflare's point may be the middle of the country, which is no place)
  const city = text(cf.city);
  const at = !!city && cf.latitude != null && cf.longitude != null && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !!(lat || lon);
  if (!country && !at) return no();
  const out = { country };
  if (at) { out.city = city; out.lat = Math.round(lat * 10) / 10; out.lon = Math.round(lon * 10) / 10; }
  return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex" } });
}

// world.nenaj.at's one page (site/move.html with site/move.js): it reads what this browser kept there (favourites,
// settings) and goes on to the same place on maps.nenaj.at. No-cache, so a later deploy can change it.
async function movePage(request, url, env) {
  const res = await env.ASSETS.fetch(new Request(new URL("/move", url), { headers: request.headers }));
  if (!res.ok) return Response.redirect("https://maps.nenaj.at/" + url.search, 302);
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "no-cache");
  out.headers.set("Content-Security-Policy", MOVE_CSP);
  out.headers.set("X-Robots-Tag", "noindex");
  return out;
}
// (written into site/_headers for /move too, by scripts/pages.py)
const MOVE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

// The page carries its stylesheet inline: allow exactly that block by its hash. The nonce lets the bot check
// script Cloudflare adds to every page of the zone run, instead of filling the console with a blocked-script error.
async function pageCsp(html) {
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const css = html.match(/<style>([\s\S]*?)<\/style>/);
  const style = css ? ` 'sha256-${b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(css[1])))}'` : "";
  // the start script lives in the page too: allowed by its hash
  const js = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  const script = js ? ` 'sha256-${b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(js[1])))}'` : "";
  const nonce = b64(crypto.getRandomValues(new Uint8Array(16)));
  return `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'${script} 'nonce-${nonce}' https://static.cloudflareinsights.com; worker-src 'self' blob:; child-src blob:; connect-src 'self' https://air.nenaj.at https://rail.nenaj.at https://charge.nenaj.at https://api.nenaj.at https://tiles.openfreemap.org https://mapsneu.wien.gv.at https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at https://s3.amazonaws.com/elevation-tiles-prod/ https://wmtsod1.bayernwolke.de https://wmts.geo.admin.ch https://ags.cuzk.gov.cz https://geoservices.buergernetz.bz.it https://service.pdok.nl https://data.geopf.fr https://www.ign.es https://wmts1.geoportail.lu https://geo.api.vlaanderen.be https://geoservices-grid.irisnet.be https://tiles.maaamet.ee https://gdi.berlin.de https://isk.geobasis-bb.de https://geodienste.sachsen.de https://www.geoproxy.geoportal-th.de https://opendata.lgln.niedersachsen.de https://geo4.service24.rlp.de https://geodienste.bremen.de https://geodienste.hamburg.de https://www.wms.nrw.de https://basemap.nationalmap.gov https://cyberjapandata.gsi.go.jp https://mapas.ide.uy https://cloudflareinsights.com https://api.openstreetmap.org https://api.entur.io https://api.tfl.gov.uk https://production.gtfsrt.vbb.de wss://mqtt.hsl.fi; img-src 'self' data: blob: https://mapsneu.wien.gv.at https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at; style-src 'self'${style}; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`;
}

// Public transport trips from the Wiener Linien / VOR open routing service, trimmed to what the map draws.
const COORD = /^1[56]\.\d{3,6},4[78]\.\d{3,6}$/; // only points in and around Wien
async function trip(url, ctx) {
  const from = url.searchParams.get("from") || "", to = url.searchParams.get("to") || "";
  if (!COORD.test(from) || !COORD.test(to)) return new Response("bad coordinates", { status: 400 });
  // the same start and goal within about 20 m within a minute is answered from the cache
  const round = (v) => v.split(",").map((n) => (+n).toFixed(4)).join(",");
  const wheelchair = url.searchParams.get("rollstuhl") === "1";
  // optional time: date YYYYMMDD, time HHMM, arr=1 for "arrive by"; checked before the cache key is built from them,
  // so no request can name another answer's place in the cache
  const date = url.searchParams.get("date") || "", time = url.searchParams.get("time") || "", arr = url.searchParams.get("arr") === "1";
  if ((date && !/^20\d{6}$/.test(date)) || (time && !/^\d{4}$/.test(time))) return new Response("bad time", { status: 400 });
  const key = new Request(`https://cache.local/trip/${round(from)}/${round(to)}/${date || "-"}/${time || "-"}/${arr ? "arr" : "dep"}${wheelchair ? "/rs" : ""}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const c = (v) => v.replace(",", ":") + ":WGS84[DD.ddddd]";
  const q = new URLSearchParams({ type_origin: "coord", name_origin: c(from), type_destination: "coord", name_destination: c(to),
    outputFormat: "JSON", coordOutputFormat: "WGS84[DD.ddddd]", calcNumberOfTrips: "4", ptOptionsActive: "1", itdTripDateTimeDepArr: arr ? "arr" : "dep" });
  // barrier-free: no stairs or escalators, low-floor vehicles, step-free changes (the planner's mobility options)
  if (wheelchair) for (const [k, v] of Object.entries({ imparedOptionsActive: "1", wheelchair: "on", noSolidStairs: "on", noEscalators: "on", lowPlatformVhcl: "on" })) q.set(k, v);
  if (date) q.set("itdDate", date);
  if (time) q.set("itdTime", time);
  let up;
  try { up = await ask("https://www.wienerlinien.at/ogd_routing/XML_TRIP_REQUEST2?" + q, { headers: { Accept: "application/json" } }); } catch (e) { if (e instanceof Busy) return slowDown(); throw e; }
  if (!up?.ok) return new Response("upstream " + (up?.status || "timeout"), { status: 502 });
  const raw = await up.json().catch(() => null);
  if (!raw) return new Response("upstream answer", { status: 502 });
  const pt = (p) => ({ name: (p.nameWO || p.name || "").replace(/^Wien[ ,]+/, ""), time: p.dateTime?.rtTime || p.dateTime?.time || "" });
  const trips = (raw.trips || []).slice(0, 4).map((t) => ({
    duration: t.duration, changes: +t.interchange || 0,
    legs: (t.legs || []).map((l) => {
      const walk = ["99", "100"].includes(String(l.mode?.type)) || l.mode?.code === "-1";
      return {
        walk, line: walk ? "" : (l.mode?.number || l.mode?.symbol || ""), kind: walk ? "Fußweg" : (l.mode?.product || l.mode?.name || ""),
        towards: walk ? "" : (l.mode?.destination || "").replace(/^Wien[ ,]+/, ""),
        from: pt(l.points?.[0] || {}), to: pt(l.points?.[l.points.length - 1] || {}),
        path: (l.path || "").trim().split(/\s+/).filter(Boolean).map((xy) => xy.split(",").map(Number)),
      };
    }),
  }));
  const res = new Response(JSON.stringify({ trips }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

/* ---------- towards the services: one way out for every request (docs/upstream-limits.md) ----------
   How hard this file may ask depends on where it runs (MODE, set with every request):
   - "relay": relay/api.mjs on my own server (env.API_GATE=relay). One process for every visitor: its fetch
     (upstreamFetch) spaces and caps each service for everyone together, so here only the pauses a service asks for.
   - "edge": the Cloudflare Worker. Its isolates share no memory, so no cap kept here holds for everyone: each /api/
     question goes to the relay (env.API_RELAY, viaRelay below), and the services are asked from here only while the
     relay cannot be reached. Then spaced wider than anywhere else, and never Nominatim: its "absolute maximum of 1
     request per second" is for the whole application, which many isolates could not keep.
   - "app": the Android and iOS apps (worker.js in the page, local/phone/layer.mjs sets API_GATE=app). The page asks
     api.nenaj.at first and comes here only while it cannot be reached (site/app.js apiFetch): then spaced as on
     Cloudflare, per phone. Nominatim is not on the apps' list of services at all (scripts/app_bundle.py), so it is
     never asked from a phone.
   - "own": the program on your own computer: one person, the spacing below.
   Each request books its own time slot, a set gap after the last one; when the queue is longer than `wait` ms it is
   turned away (Busy) instead of piling up. A service that answers 429 (or 503 with a Retry-After) is not asked again
   for as long as it says (10 s to 10 minutes, a minute when it does not say); the Wiener Linien's "Abfragelimit
   erreicht" (messageCode 316) counts as such an answer. A Busy is answered 429 {"error":"busy"}, never 502: a 502
   makes the map try the Worker instead (site/app.js apiFetch), which would ask the service once more. */
let MODE = "own";
// ms between two requests to the service from this process: [own, edge and app] (Infinity: not from here)
const GAP = {
  "nominatim.openstreetmap.org": [1100, Infinity],
  "photon.komoot.io": [250, 1000],
  "routing.openstreetmap.de": [1000, 3000],
  "valhalla1.openstreetmap.de": [1000, 3000],
  "www.wienerlinien.at": [0, 200],
  "gbfs.nextbike.net": [0, 1000],
  "data.wien.gv.at": [0, 1000],
  "warnungen.zamg.at": [0, 1000],
  "gis.lfrz.gv.at": [0, 1000],
  "openholidaysapi.org": [0, 1000],
};
const UA = { "User-Agent": "nenaj-maps/1.0 (+https://maps.nenaj.at)", Referer: "https://maps.nenaj.at/" };
// (FOSSGIS's Valhalla asks published applications for a header that names them, X-Client-Id: its README)
const VALHALLA_ID = { "X-Client-Id": "tiny-maps" };
const GATES = new Map();   // host -> { next: the next free slot (ms), paused: not before (ms) }
class Busy extends Error {}
const gateOf = (host) => GATES.get(host) || (GATES.set(host, { next: 0, paused: 0 }), GATES.get(host));
function slot(host, wait = 5000) {
  const g = gateOf(host), now = Date.now();
  if (g.paused > now) throw new Busy();
  const gap = MODE === "relay" ? 0 : GAP[host]?.[MODE === "edge" || MODE === "app" ? 1 : 0] ?? 0;
  if (gap === Infinity) throw new Busy();
  if (!gap) return null;
  const at = Math.max(now, g.next);
  if (at - now > wait) throw new Busy();
  g.next = at + gap;
  return at > now ? new Promise((r) => setTimeout(r, at - now)) : null;
}
function pauseHost(host, seconds) {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.min(600, Math.max(10, seconds)) : 60;
  gateOf(host).paused = Math.max(gateOf(host).paused, Date.now() + s * 1000);
}
// one request to a service: the user agent, the spacing, the pauses. The service's answer, or null when there was none
// (no connection, a timeout); Busy when the service may not be asked now
async function ask(url, init = {}, wait = 5000) {
  const host = new URL(url).hostname;
  await slot(host, wait);
  let res;
  try {
    res = await fetch(url, { ...init, headers: { ...UA, ...(init.headers || {}) }, signal: init.signal || AbortSignal.timeout(9000) });
  } catch (e) {
    // (the relay's own cap on this service: busy, see relay/api.mjs upstreamFetch)
    if (e?.busy) throw new Busy();
    return null;
  }
  if (res.status === 429 || (res.status === 503 && res.headers.has("Retry-After"))) {
    pauseHost(host, Number(res.headers.get("Retry-After")));
    await res.body?.cancel();
    throw new Busy();
  }
  return res;
}
// the Wiener Linien's realtime answers: "Abfragelimit erreicht" (messageCode 316) is a 200 with that code
async function wlJson(res, host = "www.wienerlinien.at") {
  const j = await res.json();
  if (j?.message?.messageCode === 316) { pauseHost(host, 60); throw new Busy(); }
  return j;
}
const busyOr = (fallback) => (e) => { if (e instanceof Busy) throw e; return fallback; };
// how long a live answer is kept: on Cloudflare and in the apps, asking the services itself, a little longer
const liveAge = (s) => (MODE === "edge" || MODE === "app" ? Math.max(s, 30) : s);

/* The Worker's /api/ on Cloudflare: every question to the relay first (env.API_RELAY, api.nenaj.at: relay/api.mjs,
   the same file with caps for everyone together), its answer kept in this data centre's cache as long as it says.
   Whatever the relay answers is the answer, a refusal or a failing service too. Only when the relay cannot be reached
   (no connection, no answer in time, or not the relay answering: the tunnel's own error page) the Worker asks the
   services itself, and then does not try the relay again for a minute. */
const RELAY = { downUntil: 0 };
const RELAY_PARAMS = {
  "/api/departures": ["diva"],
  "/api/trip": ["from", "to", "date", "time", "arr", "rollstuhl"],
  "/api/route": ["from", "to", "profile", "steps", "rollstuhl", "scope"],
  "/api/geocode": ["q", "vb", "scope", "ac", "bulk", "lang"],
  "/api/reverse": ["lon", "lat", "scope"],
  "/api/stoerungen": [],
  "/api/raeder": [],
  "/api/baustellen": [],
  "/api/fahrzeug": ["rbl"],
  "/api/live": ["rbl"],
  "/api/live2": ["rbl"],
  "/api/warnungen": [],
  "/api/pegel": [],
  "/api/feiertage": ["land"],
};
async function viaRelay(url, env, ctx) {
  if (!Object.hasOwn(RELAY_PARAMS, url.pathname) || Date.now() < RELAY.downUntil) return null;
  if (url.search.length > 2048) return new Response("bad query", { status: 400, headers: { "Cache-Control": "no-store" } });
  // keep only known parameters per interface so arbitrary query keys cannot bust Cloudflare's cache to the relay
  const q = new URLSearchParams();
  for (const k of RELAY_PARAMS[url.pathname]) if (url.searchParams.has(k)) q.set(k, url.searchParams.get(k));
  // (world.nenaj.at's tabs ask without scope=world: the relay hears it from the address)
  if (worldScope(url) && RELAY_PARAMS[url.pathname].includes("scope")) q.set("scope", "world");
  q.sort();
  const qs = q.toString() ? "?" + q : "";
  const key = new Request(`https://cache.local/relay1${url.pathname.slice(4)}${qs}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const down = () => { RELAY.downUntil = Date.now() + 60000; return null; };
  let r;
  try {
    r = await fetch(String(env.API_RELAY).replace(/\/+$/, "") + url.pathname + qs,
      { headers: { Origin: "https://maps.nenaj.at" }, signal: AbortSignal.timeout(/^\/api\/(route|trip)$/.test(url.pathname) ? 12000 : 5000) });
  } catch { return down(); }
  if (r.headers.get("X-Api") !== "relay") { await r.body?.cancel(); return down(); }
  // (a relay that does not know this interface yet, an older relay/api.mjs before its update: this Worker answers it
  // itself, and the relay stays first for the rest)
  if (r.status === 404) { await r.body?.cancel(); return null; }
  const out = new Response(r.body, r);
  for (const h of ["Access-Control-Allow-Origin", "Access-Control-Expose-Headers"]) out.headers.delete(h);
  out.headers.set("X-Content-Type-Options", "nosniff");
  if (r.ok && /max-age=[1-9]/.test(out.headers.get("Cache-Control") || "")) ctx.waitUntil(caches.default.put(key, out.clone()));
  return out;
}

// Routes for all of Austria from the FOSSGIS OSRM servers (routing.openstreetmap.de): car, bike and foot.
// Their policy: attribution, a real user agent and referrer, at most one request a second, no heavy use. So: only
// points in Austria, answers cached for an hour, and requests spaced (ask, above).
const PROFILES = { car: "routed-car", bike: "routed-bike", foot: "routed-foot" };
async function osrm(profile, path) {
  const up = await ask(`https://routing.openstreetmap.de/${PROFILES[profile]}/${path}`);
  return up && (up.ok || up.status === 400) ? up.json().catch(() => null) : null;
}
// Walking and wheelchair routes from Valhalla, also run by the FOSSGIS (valhalla1.openstreetmap.de, same policy as
// above): its costs are set per request, so a walk keeps to streets and pavements rather than driveways and back
// yards, and a wheelchair route leaves out steps and steep ramps (as far as OpenStreetMap records them).
const WALK = { walkway_factor: 1, sidewalk_factor: 0.9, alley_factor: 3, driveway_factor: 6, service_factor: 1.6, use_living_streets: 0.6 };
async function valhalla(a, b, wheelchair) {
  const body = { locations: [{ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }], costing: "pedestrian", directions_type: "maneuvers",
    costing_options: { pedestrian: wheelchair ? { ...WALK, type: "wheelchair", max_grade: 8 } : { ...WALK, type: "foot" } } };
  const up = await ask("https://valhalla1.openstreetmap.de/route?json=" + encodeURIComponent(JSON.stringify(body)), { headers: VALHALLA_ID });
  if (!up?.ok) return null;
  const legv = (await up.json().catch(() => null))?.trip?.legs?.[0];
  if (!legv?.shape) return null;
  const line = decode6(legv.shape);
  // the same turn list as the car routes give: a move wherever the way really bends (judged 15 m before and after,
  // so a pavement's little jog across a side street is not read out as two turns)
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot((line[i][0] - line[i - 1][0]) * 74000, (line[i][1] - line[i - 1][1]) * 111000));
  const along = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1]); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; };
  const brg = (p, q) => Math.atan2((q[0] - p[0]) * 74000, (q[1] - p[1]) * 111000) * 180 / Math.PI;
  const steps = [];
  for (const m of legv.maneuvers || []) {
    const i = m.begin_shape_index;
    if (!Number.isInteger(i) || i < 0 || i >= line.length) continue;
    const loc = line[i].map((n) => +n.toFixed(5)), name = (m.street_names || [])[0] || "";
    if (m.type === 1 || m.type === 2 || m.type === 3) { steps.push({ type: "depart", mod: "", exit: 0, name, metres: 0, loc }); continue; }
    if (m.type >= 4 && m.type <= 6) { steps.push({ type: "arrive", mod: "", exit: 0, name: "", metres: 0, loc }); continue; }
    const s = cum[i], turn = ((brg(along(s), along(s + 15)) - brg(along(s - 15), along(s)) + 540) % 360) - 180;
    const a = Math.abs(turn);
    if (a < 35) continue;
    const side = turn < 0 ? "left" : "right";
    steps.push({ type: "turn", mod: a > 150 ? "uturn" : a > 120 ? "sharp " + side : a < 60 ? "slight " + side : side, exit: 0, name, metres: 0, loc });
  }
  return { metres: Math.round(cum[cum.length - 1]), seconds: Math.round(legv.summary?.time || cum[cum.length - 1] / 1.3), line: line.map((p) => p.map((n) => +n.toFixed(5))), steps };
}
// Valhalla's shapes: Google's polyline encoding at six decimals
function decode6(str) {
  const out = []; let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let shift = 0, result = 0, b;
      do { if (i >= str.length) return out; b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && shift < 35);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    out.push([lon / 1e6, lat / 1e6]);
  }
  return out;
}
// The speed limits along a car route, for the sign while navigating: Valhalla matches the route's line to its
// streets and gives each street piece its maxspeed from OpenStreetMap. Kept as [metres from the start, km/h] where the
// limit changes, 0 where none is recorded; null when Valhalla does not answer (then no sign is shown)
function encode6(line) {
  let out = "", plat = 0, plon = 0;
  const put = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [lon, lat] of line) { const a = Math.round(lat * 1e6), o = Math.round(lon * 1e6); put(a - plat); put(o - plon); plat = a; plon = o; }
  return out;
}
async function speedLimits(line, metres) {
  if (line.length < 2 || line.length > 8000) return null;
  const body = { encoded_polyline: encode6(line), costing: "auto", shape_match: "map_snap",
    filters: { attributes: ["edge.speed_limit", "edge.length"], action: "include" } };
  const up = await ask("https://valhalla1.openstreetmap.de/trace_attributes", { method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...VALHALLA_ID } });
  if (!up?.ok) return null;
  const edges = (await up.json()).edges || [];
  const total = edges.reduce((n, e) => n + (e.length || 0) * 1000, 0);
  if (!total) return null;
  // the matched length differs a little from the route's: scale to it, so the places line up
  const k = metres / total, out = [];
  let at = 0;
  for (const e of edges) {
    const v = Number.isFinite(e.speed_limit) && e.speed_limit > 0 && e.speed_limit <= 150 ? e.speed_limit : 0;
    if (!out.length || out[out.length - 1][1] !== v) out.push([Math.round(at * k), v]);
    at += (e.length || 0) * 1000;
  }
  // a short piece with no limit recorded (a bridge, a slip road) keeps the one before, so the sign does not blink
  const end = Math.round(metres);
  return out.filter((p, i) => !(p[1] === 0 && i > 0 && (out[i + 1]?.[0] ?? end) - p[0] < 300))
    .filter((p, i, a) => i === 0 || p[1] !== a[i - 1][1]);
}
const leg = (profile, a, b, steps = false) => osrm(profile, `route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson${steps ? "&steps=true" : ""}`);
const pts = (r) => r.geometry.coordinates.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]);
async function carRoute(url, ctx) {
  try { return await carRouteInner(url, ctx); } catch (e) { if (e instanceof Busy) return slowDown(); throw e; }
}
async function carRouteInner(url, ctx) {
  const parse = (v) => (v || "").split(",").map(Number);
  const a = parse(url.searchParams.get("from")), b = parse(url.searchParams.get("to"));
  const reqProfile = url.searchParams.get("profile") || "";
  const profile = Object.hasOwn(PROFILES, reqProfile) ? reqProfile : "car";
  // start and goal in or around Austria (a route may run abroad, for example to Bratislava or Munich)
  const near = ([x, y]) => x > 7.5 && x < 19.2 && y > 45.4 && y < 50.2;
  const world = worldScope(url); // the whole planet only for the world map
  const validPt = ([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 85;
  if (![...a, ...b].every(Number.isFinite) || a.length !== 2 || b.length !== 2 || !validPt(a) || !validPt(b) || (!world && (!near(a) || !near(b)))) return new Response("bad coordinates", { status: 400 });
  const r4 = (n) => n.toFixed(4);
  const withSteps = url.searchParams.get("steps") === "1"; // turn by turn, for navigation
  const wheelchair = profile === "foot" && url.searchParams.get("rollstuhl") === "1";
  const key = new Request(`https://cache.local/route3/${wheelchair ? "rollstuhl" : profile}${withSteps ? "s" : ""}/${r4(a[0])},${r4(a[1])}/${r4(b[0])},${r4(b[1])}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const send = (out) => {
    const res = new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  };
  // on foot and by wheelchair: Valhalla first; a plain walk falls back to OSRM, a wheelchair route never does
  // (Valhalla busy: a walk takes OSRM, another service; a wheelchair route says busy rather than "no route")
  if (profile === "foot") {
    let busy = false;
    const v = await valhalla(a, b, wheelchair).catch((e) => { busy = e instanceof Busy; return null; });
    if (v) { if (!withSteps) delete v.steps; v.walk = []; return send(v); }
    if (wheelchair) return busy ? slowDown() : new Response(JSON.stringify({ line: [] }), { headers: { "Content-Type": "application/json" } });
  }
  let d = await leg(profile, a, b, withSteps);
  let walkTail = null, walkHead = null, walkTailMetres = 0, walkHeadMetres = 0;
  // a bike may not reach a point inside a park or pedestrian zone: take the walking route and look along it,
  // from the far end back, for the first point a bike can reach; ride to there and walk the rest on that route
  if (profile === "bike" && d?.code === "NoRoute") {
    const f = (await leg("foot", a, b))?.routes?.[0];
    if (f) {
      const line = pts(f), cum = [0];
      const m = (p, q) => Math.hypot((q[0] - p[0]) * 74000, (q[1] - p[1]) * 111000);
      for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + m(line[i - 1], line[i]));
      const total = cum[cum.length - 1];
      const at = (s) => line.findIndex((_, i) => cum[i] >= s);
      // two tries back and one ahead at most: each is a call to the shared routing server
      for (const back of [300, 900]) {
        const i = at(Math.max(0, total - back));
        if (i <= 0) break;
        d = await leg("bike", a, line[i]);
        if (d?.code === "Ok") { walkTail = line.slice(i); walkTailMetres = total - cum[i]; break; }
      }
      if (d?.code !== "Ok") for (const ahead of [300]) {
        const i = at(Math.min(total, ahead));
        if (i <= 0 || i >= line.length - 1) break;
        d = await leg("bike", line[i], b);
        if (d?.code === "Ok") { walkHead = line.slice(0, i + 1); walkHeadMetres = cum[i]; break; }
      }
    }
  }
  const r = d?.routes?.[0];
  if (d?.code !== "Ok" || !r) return new Response(JSON.stringify({ line: [] }), { headers: { "Content-Type": "application/json" } });
  const out = { metres: Math.round(r.distance), seconds: Math.round(r.duration), line: pts(r), walk: [] };
  if (withSteps) out.steps = (r.legs?.[0]?.steps || []).map((s) => ({ type: s.maneuver.type, mod: s.maneuver.modifier || "", exit: s.maneuver.exit || 0,
    name: s.name || s.ref || "", metres: Math.round(s.distance), loc: s.maneuver.location.map((n) => +n.toFixed(5)) }));
  if (withSteps && profile === "car") out.limits = await speedLimits(out.line, out.metres).catch(() => null);
  // the walked bits come from the foot route itself, at walking pace (about 1.3 m/s)
  for (const [part, metres] of [[walkHead, walkHeadMetres], [walkTail, walkTailMetres]]) {
    if (!part || part.length < 2) continue;
    out.walk.push(part); out.metres += Math.round(metres); out.seconds += Math.round(metres / 1.3);
  }
  return send(out);
}

// Address search. First Photon (photon.komoot.io, komoot's search over OpenStreetMap): about three times faster
// than Nominatim and made for search while typing; fair use, so requests are spaced (ask, above) and every answer is
// cached for a day. When Photon fails (no answer, an error), Nominatim (nominatim.openstreetmap.org: no autocomplete,
// so only for a search on Enter; one request a second for the whole application, a real user agent, attribution,
// results cached). Not when Photon is only busy: its load never moves onto Nominatim. Either way the server asks,
// never the visitor's browser.
// A lookup of the Google import (bulk=1, site/app.js giSearch: the places of a list one after another) is bulk
// geocoding: Photon only, never Nominatim, and at most one that is not in the cache every two seconds from this process
// (BULK; a busy answer otherwise, the import waits and tries again). In the API relay that holds for every visitor
// together, and the apps send these lookups to the relay only (site/app.js apiFetch). On top, at most 40 a minute per
// address (LIMITS).
const AUSTRIA_BOX = "9.5,46.3,17.2,49.1";
const BULK = { next: 0, gap: 2000 };
async function geocode(url, ctx) {
  const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
  if (q.length < 3) return new Response("[]", { headers: { "Content-Type": "application/json" } });
  // vb: west,south,east,north of the city or the view; results near its middle rank first
  const vb = (url.searchParams.get("vb") || "").split(",").map(Number);
  const box = vb.length === 4 && vb.every((v) => Number.isFinite(v) && Math.abs(v) <= 180) ? vb.map((v) => v.toFixed(1)).join(",") : "";
  const world = worldScope(url); // the whole planet only for the world map
  const typing = url.searchParams.get("ac") === "1";
  const bulk = url.searchParams.get("bulk") === "1";
  const lang = url.searchParams.get("lang") === "en" ? "en" : "de";
  const key = new Request(`https://cache.local/geocode3/${world ? "w/" : ""}${lang}/${box}/${encodeURIComponent(q.toLowerCase())}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  if (bulk) {
    if (Date.now() < BULK.next) return slowDown();
    BULK.next = Date.now() + BULK.gap;
  }
  let list = null, busy = false;
  try { list = await photon(q, box, world, lang); } catch (e) { if (!(e instanceof Busy)) throw e; busy = true; }
  if (!list && !typing && !bulk && !busy) {
    try { list = await nominatim(q, box, world, lang); } catch (e) { if (!(e instanceof Busy)) throw e; busy = true; }
  }
  if (!list) return busy ? slowDown() : new Response("[]", { status: 502, headers: { "Content-Type": "application/json" } });
  const res = new Response(JSON.stringify(list), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
async function photon(q, box, world, lang) {
  const [w, s, e, n] = box ? box.split(",").map(Number) : [];
  const params = new URLSearchParams({ q, limit: "10", lang });
  if (box) { params.set("lat", ((s + n) / 2).toFixed(3)); params.set("lon", ((w + e) / 2).toFixed(3)); }
  if (!world) params.set("bbox", AUSTRIA_BOX);
  // (a search is answered while someone types: it waits for its slot two and a half seconds at most)
  const up = await ask("https://photon.komoot.io/api/?" + params, { signal: AbortSignal.timeout(4000) }, 2500);
  if (!up?.ok) return null;
  const want = q.match(/\d+[a-z]?/i)?.[0]?.toLowerCase();
  const low = (t) => (t || "").toLowerCase();
  const seen = new Set(), list = [];
  const feats = (await up.json().catch(() => ({}))).features || [];
  const placeOf = (p) => [p.postcode, p.city || p.town || p.village || p.county].filter(Boolean).join(" ");
  // the words of the search that name a town: those in the place of one of the answers ("Linz" of "Hauptplatz 1 Linz");
  // a misspelt word ("Stefansplatz") or one written apart ("Mariahilferstraße") names none
  const towns = low(q).split(/[\s,]+/).filter((x) => x.length > 2 && !/\d/.test(x) && feats.some((f) => low(placeOf(f.properties || {})).includes(x)));
  for (const f of feats) {
    const p = f.properties || {}, street = [p.street, p.housenumber].filter(Boolean).join(" ");
    const place = placeOf(p);
    const name = p.name || street || place;
    if (!name) continue;
    const k = [name, street, place].join("|");
    if (seen.has(k)) continue;
    seen.add(k);
    // a typed house number: the address itself first, then what is at it, then the rest
    // a word of the search that is not in the name or street names the town ("Hauptplatz 1 Linz"): that town first
    const words = towns.filter((x) => !low(name + " " + street).includes(x));
    const named = words.length > 0 && words.every((x) => low(place).includes(x));
    const town = words.length && !named ? 10 : 0;
    // the city you are looking at first: a hit more than 20 km from the middle of the view goes behind (not when the
    // search names its town, see above; a city, town or village searched by its name is never far)
    const [lon, lat] = f.geometry.coordinates;
    const isTown = p.osm_key === "place" && ["city", "town", "village"].includes(p.osm_value);
    const far = box && !world && !isTown && !named && Math.hypot((lon - (w + e) / 2) * 74, (lat - (s + n) / 2) * 111) > 20 ? 5 : 0;
    const rank = town + far + (want ? (p.housenumber?.toLowerCase() === want ? (p.name ? 1 : 0) : 2) : 0);
    list.push({ rank, name, sub: [p.name && street ? street : "", place, world ? p.country : ""].filter(Boolean).join(", "), pos: f.geometry.coordinates.map((v) => +(+v).toFixed(5)) });
  }
  return list.sort((a, b) => a.rank - b.rank).slice(0, 8).map(({ rank, ...r }) => r);
}
async function nominatim(q, box, world, lang) {
  const up = await ask(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: "jsonv2", limit: "8", "accept-language": lang, addressdetails: "1", ...(box ? { viewbox: box } : {}), ...(world ? {} : { countrycodes: "at" }) })}`, {}, 2500);
  if (!up?.ok) return null;
  const found = await up.json().catch(() => null);
  if (!Array.isArray(found)) return null;
  return found.map((r) => {
    const a = r.address || {};
    const street = [a.road || a.pedestrian || a.footway, a.house_number].filter(Boolean).join(" ");
    const place = a.city || a.town || a.village || a.municipality || "";
    return { name: r.name && r.name !== a.road ? r.name : (street || r.display_name.split(",")[0]), sub: [street && r.name !== a.road ? street : "", place].filter(Boolean).join(", "), pos: [+(+r.lon).toFixed(5), +(+r.lat).toFixed(5)] };
  });
}

// The address at a point, for a right-click or long press outside Austria (in Austria the map reads the address
// register's own files and never asks here). Photon's reverse search first, Nominatim's when Photon fails (not when it
// is only busy), with the same spacing, fair use and one-day cache as the search. The answer is the house nearest the point within
// 40 m, or one whose outline the point lies in: { street, nr, postcode, place, cc, pos }; else only the street with
// its place; else {}. A house number farther away would name the wrong house, so it is never given. Names come in the
// place's own language, as on its street signs and letters (München, not Munich), whatever the page's language.
const REVERSE_REACH = 40;
async function reverse(url, ctx) {
  const lon = Number(url.searchParams.get("lon")), lat = Number(url.searchParams.get("lat"));
  // the whole planet only from the world map's own address; the Austrian map reaches a little over the border (a
  // route abroad shows the land there)
  const world = worldScope(url);
  const near = lon > 5.5 && lon < 21.2 && lat > 41.5 && lat < 53.5;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 85 || (!world && !near)) return new Response("bad coordinates", { status: 400 });
  // the point asked about and the cache key are the same, to a metre: a cached answer is never one for another spot
  const x = +lon.toFixed(5), y = +lat.toFixed(5);
  const key = new Request(`https://cache.local/reverse1/${x},${y}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  let out = null, busy = false;
  try { out = await photonReverse(x, y); } catch (e) { if (!(e instanceof Busy)) throw e; busy = true; }
  if (!out && !busy) {
    try { out = await nominatimReverse(x, y); } catch (e) { if (!(e instanceof Busy)) throw e; busy = true; }
  }
  if (!out) return busy ? slowDown() : new Response("{}", { status: 502, headers: { "Content-Type": "application/json" } });
  const res = new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
// of the objects near a point, the house to name (nearest, within reach or around the point), else a street
function pickReverse(lon, lat, list) {
  const metres = (p) => Math.hypot((p[0] - lon) * 111320 * Math.cos(lat * Math.PI / 180), (p[1] - lat) * 110540);
  let best = null, bestD = Infinity;
  for (const c of list) {
    if (!c.nr || !c.street || !Array.isArray(c.pos)) continue;
    // [west, south, east, north]: a click inside a large building's outline names it, however far its middle is
    const inside = c.box && lon >= c.box[0] && lon <= c.box[2] && lat >= c.box[1] && lat <= c.box[3];
    const d = inside ? 0 : metres(c.pos);
    if (d <= REVERSE_REACH && d < bestD) { best = c; bestD = d; }
  }
  const pick = ({ street, nr, postcode, place, cc }) => ({ street, nr, postcode, place, cc });
  if (best) return { ...pick(best), pos: best.pos.map((v) => +(+v).toFixed(6)) };
  const street = list.find((c) => c.street);
  return street ? { ...pick(street), nr: "" } : {};
}
async function photonReverse(lon, lat) {
  const up = await ask("https://photon.komoot.io/reverse?" + new URLSearchParams({ lon, lat, limit: "10", radius: "0.1" }),
    { signal: AbortSignal.timeout(4000) }, 2500);
  if (!up?.ok) return null;
  return pickReverse(lon, lat, ((await up.json().catch(() => ({}))).features || []).map((f) => {
    const p = f.properties || {}, e = p.extent;   // (Photon's extent: west, north, east, south)
    return { street: p.street || (p.type === "street" ? p.name || "" : ""), nr: p.housenumber || "", postcode: p.postcode || "",
      place: p.city || p.town || p.village || p.locality || p.district || p.county || "", cc: p.countrycode || "",
      pos: f.geometry?.coordinates, box: Array.isArray(e) && e.length === 4 ? [e[0], e[3], e[2], e[1]] : null };
  }));
}
async function nominatimReverse(lon, lat) {
  const up = await ask("https://nominatim.openstreetmap.org/reverse?" + new URLSearchParams({ lon, lat, format: "jsonv2", zoom: "18", addressdetails: "1" }), {}, 2500);
  if (!up?.ok) return null;
  const r = await up.json().catch(() => null);
  if (!r) return null;
  if (r.error) return {};   // nothing there (open sea, a desert)
  const a = r.address || {}, b = (r.boundingbox || []).map(Number);   // (Nominatim's box: south, north, west, east)
  return pickReverse(lon, lat, [{ street: a.road || a.pedestrian || a.footway || a.path || a.square || a.place || "", nr: a.house_number || "",
    postcode: a.postcode || "", place: a.city || a.town || a.village || a.municipality || a.hamlet || a.suburb || "",
    cc: (a.country_code || "").toUpperCase(), pos: [+r.lon, +r.lat], box: b.length === 4 && b.every(Number.isFinite) ? [b[2], b[0], b[3], b[1]] : null }]);
}

// Every line at a station: the Wiener Linien's from their real-time monitor, S-Bahn and regional trains (which the
// monitor leaves out) from the open VOR departure board on the Wiener Linien routing server. Cached 20 seconds.
async function departures(url, ctx) {
  const diva = url.searchParams.get("diva") || "";
  if (!/^\d{6,10}$/.test(diva)) return new Response("bad diva", { status: 400 });
  const key = new Request(`https://cache.local/dep/${diva}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const q = new URLSearchParams({ type_dm: "stopID", name_dm: diva, mode: "direct", outputFormat: "JSON", limit: "60", useRealtime: "1" });
  // the Wiener Linien's own lines come from their real-time monitor (true countdowns, a late bus still listed after its
  // planned minute); the board gives the rest, S-Bahn and regional trains, by the timetable
  let busy = false;
  const quiet = (e) => { if (e instanceof Busy) busy = true; return null; };
  const [up, mon] = await Promise.all([
    ask("https://www.wienerlinien.at/ogd_routing/XML_DM_REQUEST?" + q, { headers: { Accept: "application/json" } }).catch(quiet),
    ask(`https://www.wienerlinien.at/ogd_realtime/monitor?diva=${diva}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6000) })
      .then((r) => (r?.ok ? wlJson(r) : null)).catch(quiet),
  ]);
  if (!up?.ok && !mon) return busy ? slowDown() : new Response("upstream " + (up?.status || "timeout"), { status: 502 });
  const raw = up?.ok ? await up.json().catch(() => ({})) : {};
  const KIND = { ptMetro: "U-Bahn", ptTram: "Straßenbahn", ptTramWLB: "Badner Bahn", ptTrainS: "S-Bahn" };
  const real = new Map();
  for (const m of mon?.data?.monitors || []) for (const l of m.lines || []) {
    const towards = String(l.towards || "").replace(/\s+/g, " ").trim(), k = l.name + "|" + towards;
    if (!real.has(k)) real.set(k, { line: l.name, kind: KIND[l.type] || (/^ptBus/.test(l.type) ? "Bus" : l.type || ""), towards, deps: [] });
    for (const d of l.departures?.departure || []) {
      const t = d.departureTime || {};
      if (!Number.isFinite(t.countdown)) continue;
      const late = t.timeReal && t.timePlanned ? Math.round((Date.parse(t.timeReal) - Date.parse(t.timePlanned)) / 60000) : null;
      real.get(k).deps.push({ min: t.countdown, late, live: !!t.timeReal });
    }
  }
  const lines = new Map(), ownLines = new Set([...real.values()].map((r) => r.line));
  for (const r of real.values()) {
    r.deps.sort((a, b) => a.min - b.min);
    const deps = r.deps.slice(0, 3);
    if (deps.length) lines.set(r.line + "|" + r.towards, { line: r.line, kind: r.kind, towards: r.towards, mins: deps.map((d) => d.min), late: deps[0].late, live: deps.some((d) => d.live) });
  }
  for (const d of raw.departureList || []) {
    const m = d.servingLine || {};
    const line = m.symbol || m.number || "";
    if (ownLines.has(line)) continue;
    const towards = (m.direction || "").replace(/^Wien[ ,]+/, "");
    const k = line + "|" + towards;
    if (!lines.has(k)) lines.set(k, { line, kind: m.name || "", towards, mins: [] });
    const e = lines.get(k);
    if (e.mins.length < 3) e.mins.push(+d.countdown);
  }
  const res = new Response(JSON.stringify({ lines: [...lines.values()] }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${liveAge(20)}` } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

// One small answer from a cached upstream: what the three live layers below share
async function cachedJson(name, maxAge, make, ctx) {
  const key = new Request(`https://cache.local/${name}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  let body;
  // (why it failed goes to the log and into the answer: a status of the service, a timeout, an answer that is no JSON;
  // a service that may not be asked now: busy)
  try { body = await make(); } catch (e) {
    if (e instanceof Busy) return slowDown();
    const why = String(e?.message || e).slice(0, 80); console.log("upstream failed", name.slice(0, 24), why); return new Response("upstream " + why, { status: 502 });
  }
  const res = new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}` } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
const getJson = async (u) => {
  const r = await ask(u, { headers: { Accept: "application/json" } });
  if (!r) throw new Error("no answer");
  if (!r.ok) { await r.body?.cancel(); throw new Error("status " + r.status); }
  return new URL(u).hostname === "www.wienerlinien.at" ? wlJson(r) : r.json();
};

// Disruptions on the Wiener Linien and lifts out of order (open data, CC BY 4.0), a minute old at most
function disruptions(ctx) {
  return cachedJson("stoerungen", 60, async () => {
    const list = (await getJson("https://www.wienerlinien.at/ogd_realtime/trafficInfoList?name=stoerunglang&name=aufzugsinfo")).data?.trafficInfos || [];
    const lines = [], lifts = [];
    for (const t of list) {
      const a = t.attributes || {};
      if (t.refTrafficInfoCategoryId === 1) lifts.push({ station: a.station || t.title || "", where: a.location || t.description || "", lines: a.relatedLines || t.relatedLines || [] });
      else if (t.refTrafficInfoCategoryId === 2) lines.push({ lines: t.relatedLines || [], title: t.title || "", text: t.description || "" });
    }
    return { lines, lifts };
  }, ctx);
}

// WienMobil Rad, the city's bike share: free bikes (and how many of them e-bikes) and docks per station (nextbike GBFS, CC0)
function bikes(ctx) {
  return cachedJson("raeder", 60, async () => {
    const base = "https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_wr/de/";
    const [info, status, types] = await Promise.all([getJson(base + "station_information.json"), getJson(base + "station_status.json"),
      getJson(base + "vehicle_types.json").catch(() => null)]);
    const now = new Map((status.data?.stations || []).map((s) => [s.station_id, s]));
    // which of the bike types have a motor (the e-bikes), to count them per station
    const electric = new Set((types?.data?.vehicle_types || []).filter((t) => /electric/.test(t.propulsion_type || "")).map((t) => t.vehicle_type_id));
    return (info.data?.stations || []).map((s) => {
      const st = now.get(s.station_id) || {};
      const e = types && st.vehicle_types_available ? st.vehicle_types_available.reduce((n, v) => n + (electric.has(v.vehicle_type_id) ? v.count || 0 : 0), 0) : null;
      return [+s.lon.toFixed(5), +s.lat.toFixed(5), s.name, st.num_bikes_available ?? null, st.num_docks_available ?? null, e];
    });
  }, ctx);
}

// Roadworks in Vienna (Stadt Wien open data, CC BY 4.0): points and stretches with what they block, half an hour old at most
function roadworks(ctx) {
  return cachedJson("baustellen", 1800, async () => {
    const wfs = (type) => getJson("https://data.wien.gv.at/daten/geo?" + new URLSearchParams({ service: "WFS", request: "GetFeature", version: "1.1.0",
      typeName: `ogdwien:${type}`, srsName: "EPSG:4326", outputFormat: "json" }));
    const [pts, lns] = await Promise.all([wfs("BAUSTELLENPKTOGD"), wfs("BAUSTELLENLINOGD")]);
    const r5 = (c) => [+c[0].toFixed(5), +c[1].toFixed(5)];
    const out = [];
    for (const f of [...(pts.features || []), ...(lns.features || [])]) {
      const p = f.properties || {}, g = f.geometry || {};
      const coords = g.type === "Point" ? [g.coordinates] : g.type === "LineString" ? g.coordinates : g.type === "MultiLineString" ? g.coordinates.flat() : [];
      if (!coords.length) continue;
      out.push({ at: coords.map(r5), what: p.BEHINDERUNGSART || "", where: p.BEZEICHNUNG || "", text: (p.PRESSETEXT || "").replace(/^([A-ZÄÖÜ][a-zäöüß]{1,5})(?=[A-ZÄÖÜ][a-zäöüß])/, "$1 "), until: (p.OBJEKT_ENDE || "").slice(0, 10) });
    }
    return out;
  }, ctx);
}

// GeoSphere Austria's official weather warnings (Warn API, CC BY 4.0, "Datenquelle: GeoSphere Austria -
// https://data.hub.geosphere.at"): one answer for all of Austria, ten minutes old at most, for every map together.
// Per warning its type (1 storm, 2 rain, 3 snow, 4 black ice, 5 thunderstorm, 6 heat, 7 cold), level (1 yellow,
// 2 orange, 3 red), start and end (unix s) and its area (the municipalities it covers, merged by GeoSphere), turned
// from Austria Lambert (EPSG:31287) into longitude and latitude here. Warnings already over are left out; those
// still to come stay in (the map draws what holds now, the card and the route note look ahead). docs/live-at.md
function warnings(ctx) {
  return cachedJson("warnungen", 600, async () => {
    const fc = await getJson("https://warnungen.zamg.at/wsapp/api/getWarnstatus");
    const now = Date.now() / 1000, out = [];
    for (const f of fc?.features || []) {
      const p = f.properties || {}, g = f.geometry || {};
      const type = +p.wtype, level = +p.wlevel, start = +p.start, end = +p.end;
      if (!(type >= 1 && type <= 7 && level >= 1 && level <= 3 && end > now)) continue;
      const polys = g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : [];
      if (!polys.length) continue;
      out.push([type, level, start, end, polys.map((poly) => poly.map((ring) => ring.map(([x, y]) => lambertToWgs(x, y))))]);
    }
    return { t: Math.round(now), w: out };
  }, ctx);
}
// Austria Lambert (EPSG:31287: Lambert conformal conic on the Bessel ellipsoid, MGI datum) to WGS84 longitude and
// latitude, rounded to 4 decimals (about 10 m; GeoSphere's areas are simplified to 375 m). The datum shift is PROJ's
// towgs84 for EPSG:31287 (position vector, 7 parameters); without it the areas would lie about 100 m off.
const BESSEL = { a: 6377397.155, f: 1 / 299.1528128 }, WGS84 = { a: 6378137, f: 1 / 298.257223563 };
const LCC = (() => {
  const { a, f } = BESSEL, e = Math.sqrt(2 * f - f * f), rad = Math.PI / 180;
  const m = (p) => Math.cos(p) / Math.sqrt(1 - e * e * Math.sin(p) ** 2);
  const t = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const p0 = 47.5 * rad, p1 = 49 * rad, p2 = 46 * rad;
  const n = (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2))), F = m(p1) / (n * t(p1) ** n);
  return { a, e, n, F, rho0: a * F * t(p0) ** n, lon0: (40 / 3) * rad, x0: 400000, y0: 400000 };
})();
function lambertToWgs(x, y) {
  const { a, e, n, F, rho0, lon0, x0, y0 } = LCC;
  const dx = x - x0, dy = rho0 - (y - y0), rho = Math.hypot(dx, dy), theta = Math.atan2(dx, dy);
  const ts = (rho / (a * F)) ** (1 / n), lon = theta / n + lon0;
  let lat = Math.PI / 2 - 2 * Math.atan(ts);
  for (let i = 0; i < 8; i++) lat = Math.PI / 2 - 2 * Math.atan(ts * ((1 - e * Math.sin(lat)) / (1 + e * Math.sin(lat))) ** (e / 2));
  // (Bessel to Earth-centred XYZ, the 7-parameter shift, back to WGS84)
  const e2b = 2 * BESSEL.f - BESSEL.f ** 2, N = a / Math.sqrt(1 - e2b * Math.sin(lat) ** 2);
  const X = N * Math.cos(lat) * Math.cos(lon), Y = N * Math.cos(lat) * Math.sin(lon), Z = N * (1 - e2b) * Math.sin(lat);
  const sec = Math.PI / 648000, rx = 5.137 * sec, ry = 1.474 * sec, rz = 5.297 * sec, s = 1 + 2.4232e-6;
  const X2 = 577.326 + s * (X - rz * Y + ry * Z), Y2 = 90.129 + s * (rz * X + Y - rx * Z), Z2 = 463.919 + s * (-ry * X + rx * Y + Z);
  const A = WGS84.a, e2 = 2 * WGS84.f - WGS84.f ** 2, pp = Math.hypot(X2, Y2);
  let la = Math.atan2(Z2, pp * (1 - e2));
  for (let i = 0; i < 6; i++) { const Nw = A / Math.sqrt(1 - e2 * Math.sin(la) ** 2); la = Math.atan2(Z2 + e2 * Nw * Math.sin(la), pp); }
  return [+(Math.atan2(Y2, X2) / (Math.PI / 180)).toFixed(4), +(la / (Math.PI / 180)).toFixed(4)];
}
// (for the tests, scripts/test_live_at.mjs: no named export, the Worker's main module keeps only its default)
globalThis[Symbol.for("tiny-maps.lambertToWgs")] = lambertToWgs;

// River gauges with their level now (eHYD, Pegel Aktuell: BMLUK and the Länder's hydrographic services, CC BY 4.0,
// "Datenquelle: ehyd.gv.at"): about 300 gauges, each [lon, lat, gauge, river, value, unit, "Q" discharge or "W" level,
// eHYD's status code, time read (unix s), the service, its page for this gauge]. The status code as eHYD's legend:
// 130 low water, 230 mean water, 3xx raised, 4xx flood stage 1 (HQ1 to HQ10), 5xx stage 2 (HQ10 to HQ30), 6xx stage 3
// (above HQ30); x00 steady, x10 rising, x20 falling; 930 no data now. Passed on as eHYD gives them (an odd reading
// too: the gauge's page links to the Land's own). Their data is read every half hour: here 15 minutes old at most.
function gauges(ctx) {
  return cachedJson("pegel", 900, async () => {
    const fc = await getJson("https://gis.lfrz.gv.at/api/geodata/i000501/ogc/features/v1/collections/i000501:pegel_aktuell/items?"
      + new URLSearchParams({ f: "application/geo+json", limit: "2000" }));
    const out = [];
    for (const f of fc?.features || []) {
      const p = f.properties || {}, c = f.geometry?.type === "Point" ? f.geometry.coordinates : null;
      if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
      const when = p.zeitpunkt ? Date.parse(p.zeitpunkt) : NaN, link = /^https:\/\/[^\s"<>]+$/.test(p.internet || "") ? p.internet : "";
      out.push([+c[0].toFixed(5), +c[1].toFixed(5), String(p.messstelle || ""), String(p.gewaesser || ""),
        Number.isFinite(p.wert) ? p.wert : null, String(p.einheit || ""), p.parameter === "W" ? "W" : "Q", +p.gesamtcode || 930,
        Number.isFinite(when) ? Math.round(when / 1000) : null, String(p.hydrodienst || ""), link]);
    }
    return out;
  }, ctx);
}

// A country's public holidays kept nationwide (OpenHolidays API, ODbL), this year's and next year's, as dates
// (YYYY-MM-DD): on them the timetables run a Sunday's trips (the in-browser timetable knows weekdays only, from one
// ordinary week). Only the countries of the maps' own timetables that OpenHolidays covers: Austria and Croatia. A day
// in the cache: the list changes once a year.
const HOLIDAY_LANDS = new Set(["AT", "HR"]);
function holidays(url, ctx) {
  const land = (url.searchParams.get("land") || "").toUpperCase();
  if (!HOLIDAY_LANDS.has(land)) return new Response("bad land", { status: 400 });
  const y = new Date().getUTCFullYear();
  return cachedJson(`feiertage-${land}-${y}`, 86400, async () => {
    const list = await getJson("https://openholidaysapi.org/PublicHolidays?" + new URLSearchParams({ countryIsoCode: land, languageIsoCode: "DE",
      validFrom: `${y}-01-01`, validTo: `${y + 1}-12-31` }));
    const days = new Set();
    for (const h of Array.isArray(list) ? list : []) {
      if (!h?.nationwide || h.temporalScope === "HalfDay" || !/^\d{4}-\d\d-\d\d$/.test(h.startDate || "") || !/^\d{4}-\d\d-\d\d$/.test(h.endDate || "")) continue;
      for (let d = new Date(h.startDate + "T12:00:00Z"); d <= new Date(h.endDate + "T12:00:00Z") && days.size < 200; d.setUTCDate(d.getUTCDate() + 1)) days.add(d.toISOString().slice(0, 10));
    }
    if (!days.size) throw new Error("no holidays");
    return { land, days: [...days].sort() };
  }, ctx);
}

/* The Wiener Linien's real-time monitor, platform by platform. Their fair-use rule for it (in the dataset's description
   on data.gv.at): ask only the stops needed, and no more often than every 15 seconds. So the live times and a vehicle's
   stop (liveTimes, vehicleAt) never ask a platform whose answer is younger than WL_STOP_MS: each platform's monitors
   are kept that long in this process's memory, one request asks only the platforms not kept (stopId=..., at most the
   120 of one view), a platform being asked is not asked again meanwhile (the request is shared), and a platform asked
   without an answer (an error, no monitor for it) also waits out its time. A request the cap turned away (Busy) asked
   nothing and holds nothing. In the API relay (relay/api.mjs) one process answers every visitor, so this holds for all
   of them together; on Cloudflare per isolate, only while the relay is down; in the apps per phone, likewise. (A
   station's departures, departures() above, ask by the station's number, diva=, kept 20 s per station.) */
const WL_STOP_MS = 20000, MAX_STOPS = 6000;
const STOPS = new Map();   // platform (rbl) -> { at: asked (ms), monitors: [...] | null, error, wait: the request under way }
async function wlStops(ids) {
  const now = Date.now();
  if (STOPS.size > 4000) {
    for (const [k, e] of STOPS) if (!e.wait && now - e.at >= WL_STOP_MS) STOPS.delete(k);
    for (const [k, e] of STOPS) { if (STOPS.size <= MAX_STOPS) break; if (!e.wait) STOPS.delete(k); }
  }
  const need = ids.filter((id) => { const e = STOPS.get(id); return !e || (!e.wait && now - e.at >= WL_STOP_MS); });
  if (need.length) {
    const wait = getJson("https://www.wienerlinien.at/ogd_realtime/monitor?" + need.map((id) => "stopId=" + id).join("&")).then((d) => {
      const by = new Map(need.map((id) => [id, []]));
      for (const m of d?.data?.monitors || []) by.get(String(m.locationStop?.properties?.attributes?.rbl ?? ""))?.push(m);
      for (const [id, monitors] of by) STOPS.set(id, { at: now, monitors });
    }, (e) => {
      for (const id of need) if (e instanceof Busy) STOPS.delete(id); else STOPS.set(id, { at: now, monitors: null, error: e });
    });
    for (const id of need) STOPS.set(id, { at: now, wait });
  }
  await Promise.all([...new Set(ids.map((id) => STOPS.get(id)?.wait).filter(Boolean))]);
  const out = [];
  let error = null, got = false;
  for (const id of ids) {
    const e = STOPS.get(id);
    if (e?.monitors) { got = true; out.push(...e.monitors); } else if (!e) error ||= new Busy(); else error ||= e.error || null;
  }
  // (nothing at all and a reason: the reason, so the map hears "busy" or a failing service; some platforms answered:
  // those)
  if (!got && error) throw error;
  return out;
}

// The vehicles coming to one stop (Wiener Linien real-time monitor, CC BY 4.0): per departure the line, its direction,
// planned and real time, and what the operator says about the vehicle: air-conditioned, low-floor, a ramp. The map asks
// this for the stop ahead of the vehicle you tap. Twenty seconds in the cache.
async function vehicleAt(url, ctx) {
  // in one order, so the same stops in another order are the same cache entry
  const ids = [...new Set((url.searchParams.get("rbl") || "").split(",").filter((x) => /^\d{1,6}$/.test(x)).map((x) => String(Number(x))))].sort((a, b) => a - b).slice(0, 8);
  if (!ids.length) return new Response("bad stop", { status: 400 });
  return cachedJson("fahrzeug/" + ids.join(","), liveAge(10), async () => {
    const out = [];
    for (const m of await wlStops(ids)) for (const l of m.lines || []) for (const dep of l.departures?.departure || []) {
      const v = dep.vehicle || {}, t = dep.departureTime || {};
      out.push({ line: v.name || l.name, towards: v.towards || l.towards || "", planned: t.timePlanned || "", real: t.timeReal || "",
                 cooling: !!v.cooling, lowFloor: !!(v.barrierFree ?? l.barrierFree), ramp: !!v.foldingRamp, jam: !!(v.trafficjam ?? l.trafficjam) });
    }
    return out;
  }, ctx);
}

// Real times at up to 120 stop platforms (Wiener Linien real-time monitor): for each departure its platform, line,
// planned and expected time as seconds since 1970, the direction (1 or 2) and where it goes. The map rebuilds the
// vehicles in view from these countdowns along each line. Kept small: one array per departure, twenty seconds cached.
// How often the pages ask for live readings, in seconds, told with every answer: LIVE_EVERY for the trips already
// known, LIVE_FRESH for vehicles new in view (0 for LIVE_EVERY: no readings, the timetable's vehicles, one check every
// ten minutes). Set in wrangler.jsonc vars, so the pace of every open page can be slowed with a deploy, without new
// code: the account's 100,000 requests a day are shared by every visitor
function paced(res, env) {
  const out = new Response(res.body, res);
  const every = Number(env?.LIVE_EVERY), fresh = Number(env?.LIVE_FRESH);
  out.headers.set("X-Live-Every", String(Number.isFinite(every) ? every : 120));
  out.headers.set("X-Live-Fresh", String(Number.isFinite(fresh) && fresh > 0 ? fresh : 25));
  return out;
}
async function liveTimes(url, ctx) {
  // (one key per set of platforms: as numbers, so "07" and "7" are one, without repeats, sorted, at most the 120 the
  // map asks for at once. Different sets stay different keys, each view asks for its own; the platforms themselves come
  // from the store of each platform's answer, wlStops above, so two views that share platforms ask them once)
  const ids = [...new Set((url.searchParams.get("rbl") || "").split(",").filter((x) => /^\d{1,6}$/.test(x)).map((x) => String(Number(x))))].sort((a, b) => a - b).slice(0, 120);
  if (!ids.length) return new Response("bad stop", { status: 400 });
  return cachedJson("live3/" + ids.join(","), liveAge(10), async () => {
    const out = [];
    for (const m of await wlStops(ids)) {
      const rbl = m.locationStop?.properties?.attributes?.rbl;
      for (const l of m.lines || []) for (const dep of l.departures?.departure || []) {
        const t = dep.departureTime || {}, planned = Date.parse(t.timePlanned || ""), real = Date.parse(t.timeReal || t.timePlanned || "");
        // the last field says whether the time is real (1) or only the timetable's (0): the map places vehicles
        // only from real ones
        if (Number.isFinite(planned)) out.push([rbl, dep.vehicle?.name || l.name, Math.round(planned / 1000), Math.round(real / 1000),
          String(dep.vehicle?.richtungsId || l.richtungsId || ""), dep.vehicle?.towards || l.towards || "", t.timeReal ? 1 : 0]);
      }
    }
    return out;
  }, ctx);
}
