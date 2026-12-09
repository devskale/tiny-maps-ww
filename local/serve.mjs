// tiny maps on your own computer: the same Worker as maps.nenaj.at, serving the files in site/. Everything opens on
// http://localhost:8787 (the world at /, opening over your country if COUNTRY says which; Vienna at /wien). One port up is
// what was the world's own address before it moved: as world.nenaj.at online, it now only hands its favourites and
// settings over to / (site/move.js). Map tiles, departures, routes and the address search still come from the internet, through
// the same open services as online.
//   deno run -A local/serve.mjs            (needs the built pages: python3 scripts/pages.py)
//   the portable app is this file compiled with Deno, see .github/workflows/portable.yml
import worker from "../worker.js";
import { createRelay } from "../relay/air.mjs";
import { createRailRelay } from "../relay/rail.mjs";
import { createChargeRelay } from "../relay/charge.mjs";

const SITE = new URL("../site/", import.meta.url);
const PORT = Number(Deno.env.get("PORT")) || 8787;
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp",
  ico: "image/x-icon", woff2: "font/woff2", pbf: "application/x-protobuf", mp3: "audio/mpeg", wasm: "application/wasm",
  onnx: "application/octet-stream", f32: "application/octet-stream", gguf: "application/octet-stream", txt: "text/plain; charset=utf-8",
  xml: "application/xml", webmanifest: "application/manifest+json" };

// only files inside site/: a path with a backslash, a leading slash or anything that resolves outside it is refused
async function file(path) {
  if (path.includes("\\") || path.startsWith("/")) return null;
  const at = new URL(path, SITE);
  if (!at.href.startsWith(SITE.href)) return null;
  try { return await Deno.readFile(at); } catch { return null; }
}

// site/_headers, as Cloudflare reads it: a path pattern (* matches anything), then indented "Name: value" lines;
// "! Name" removes what an earlier rule set
const RULES = [];
for (const line of new TextDecoder().decode((await file("_headers")) || new Uint8Array()).split("\n")) {
  if (!line.trim() || line.trim().startsWith("#")) continue;
  if (!/^\s/.test(line)) {
    RULES.push({ re: new RegExp("^" + line.trim().split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$"), ops: [] });
  } else if (RULES.length) {
    const t = line.trim();
    if (t.startsWith("!")) RULES.at(-1).ops.push([t.slice(1).trim(), null]);
    else { const i = t.indexOf(":"); RULES.at(-1).ops.push([t.slice(0, i).trim(), t.slice(i + 1).trim()]); }
  }
}
// site/_redirects, as Cloudflare reads it for the files: "from to status" per line, whole paths only (no splats are
// written there); 301/302 send the browser on, 200 answers with the file at "to"
const REDIRECTS = new Map();
for (const line of new TextDecoder().decode((await file("_redirects")) || new Uint8Array()).split("\n")) {
  const [from, to, status] = line.trim().split(/\s+/);
  if (from && to && !from.startsWith("#")) REDIRECTS.set(from, { to, status: Number(status) || 302 });
}
function withHeaders(path, headers) {
  for (const r of RULES) if (r.re.test(path)) for (const [k, v] of r.ops) v === null ? headers.delete(k) : headers.set(k, v);
  return headers;
}

// env.ASSETS: the files in site/, with Cloudflare's rules for HTML (/impressum is impressum.html, /x/ is x/index.html)
const ASSETS = {
  async fetch(request) {
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return new Response("bad path", { status: 400 }); }
    if (path.split("/").some((p) => p === ".." || p.startsWith("."))) return notFound(request);
    const rd = REDIRECTS.get(url.pathname);
    if (rd && rd.status !== 200) return Response.redirect(new URL(rd.to + url.search, url).href, rd.status);
    if (rd) path = rd.to;
    if (path.endsWith("/index.html")) path = path.slice(0, -10);
    const tries = path.endsWith("/") ? [path + "index.html"] : [path, path + ".html", path + "/index.html"];
    for (const t of tries) {
      const body = await file(t.slice(1));
      if (!body) continue;
      const ext = t.split(".").pop();
      const headers = withHeaders(url.pathname, new Headers({ "Content-Type": TYPES[ext] || "application/octet-stream" }));
      return new Response(request.method === "HEAD" ? null : body, { headers });
    }
    return notFound(request);
  },
};
async function notFound(request) {
  const body = await file("404.html");
  return new Response(request.method === "HEAD" ? null : body, { status: 404, headers: { "Content-Type": TYPES.html } });
}

// caches.default: answers from the services kept in memory for as long as they say (Cache-Control max-age)
const kept = new Map();
const cacheKey = (r) => (typeof r === "string" ? r : r.url);
const cacheDefault = {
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
    if (kept.size > 2000) kept.delete(kept.keys().next().value);
  },
};
Object.defineProperty(globalThis.caches, "default", { value: cacheDefault });
const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}), passThroughOnException() {} };

// two addresses, as online: the Worker tells the maps and the world's former address apart by the first part of the
// host name
// How often the map asks for live readings of the Öffis, in seconds (worker.js paced()): online the pace is slow
// because every visitor shares one daily limit; here you are the only one, so by default every 30 s for the trips
// already known and 10 s for vehicles new in view. LIVE_EVERY and LIVE_FRESH change it (the launcher sets them)
// The pictures of link previews (worker.js ogImage) are not asked for anywhere by this program: OG_RELAY names a relay
// to try them (relay/og.mjs, docs/link-previews.md), else the pages' static pictures
const ENV = { ASSETS, LIVE_EVERY: Deno.env.get("LIVE_EVERY") || "30", LIVE_FRESH: Deno.env.get("LIVE_FRESH") || "10", OG_RELAY: Deno.env.get("OG_RELAY") || "off" };
// a made-up request.cf for tests (see serve below)
const WHERE_TEST = (() => { try { const v = JSON.parse(Deno.env.get("WHERE_TEST") || "null"); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; } })();
if (WHERE_TEST) ENV.WHERE_TEST = "1";
// The aircraft over the map: the same relay as online (relay/air.mjs), here inside this program under /air on both
// addresses. It reads the open ADS-B data only while a map looks at aircraft, at most once a second. AIR=off leaves
// it out (no aircraft, no setting); AIR_REPLAY=file plays a recorded reading instead of asking the internet
const AIR = Deno.env.get("AIR") !== "off" ? createRelay({ origins: "", always: "", base: "/air" }) : null;
// the trains' real time: the train relay (relay/rail.mjs) under /rail, reading a feed only while a map looks at its
// trains; RAIL_RT=off leaves it out
// (Krefeld's real time from Transitous only with TRANSITOUS=on: its day's budget belongs to the public relay, and every
// copy of this app reading it under the project's name would spend Transitous's requests; without it Krefeld runs by
// its timetable here)
const RAIL = Deno.env.get("RAIL_RT") !== "off" && Deno.env.get("AIR") !== "off"
  ? createRailRelay({ origins: "", base: "/rail", quiet: true, budgeted: Deno.env.get("TRANSITOUS") === "on" }) : null;
// the chargers' live status (relay/charge.mjs) under /ev, only with an E-Control key of your own in a file
// (CHARGE_KEY_FILE; E-Control binds a key to the domains it was registered for), or for trying it the made-up E-Control
// of scripts/fake_econtrol.mjs (CHARGE_API=http://127.0.0.1:8799 and a file holding its fake key). Without: unknown
const CHARGE = Deno.env.get("CHARGE_KEY_FILE") ? createChargeRelay({ origins: "", base: "/ev", stateDir: "" }) : null;
// Routes, search, departures and live times: by default the pages ask api.nenaj.at first (relay/api.mjs, shared cache
// and shared rate limits across all users), and fall back to this program's own worker.js only when api.nenaj.at cannot
// be reached (then spaced politely as in the phone apps, never asking Nominatim). API=<url> names another relay, and
// API=off (or API_ONLINE=0) runs directly against the open services without a relay.
const API = (() => {
  const raw = Deno.env.get("API");
  const v = (Deno.env.get("API_ONLINE") === "0" || raw === "off" || raw === "none" ? ""
    : Deno.env.get("API_ONLINE") === "1" ? "https://api.nenaj.at"
    : raw || "https://api.nenaj.at").replace(/\/+$/, "");
  if (!v) return "";
  try { const u = new URL(v); if ((u.protocol === "https:" || u.protocol === "http:") && !u.search && !u.hash && !u.username) return u.origin + u.pathname.replace(/\/+$/, ""); } catch {}
  console.error(`API=${v}: not an http(s) address, ignored`);
  return "";
})();
if (API) ENV.API_GATE = "app";
const API_ORIGIN = API ? new URL(API).origin : "";
function serve(port, sub) {
  const origin = `http://localhost:${port}`;
  const local = { maps: `http://localhost:${PORT}`, world: `http://localhost:${PORT + 1}` };
  return Deno.serve({ port, hostname: "127.0.0.1", onListen() {} }, async (request, info) => {
    // only this computer by its own name: a web page that points another name at 127.0.0.1 (DNS rebinding) is refused
    if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.get("host") || "")) return new Response("not here", { status: 403 });
    const url = new URL(request.url);
    // the relays inside this program answer this program's own pages only, as the Worker's /api does: another web
    // page open in the same browser could otherwise have them ask the internet from this computer (the open ADS-B
    // data, the day's tracks, the chargers with a key of your own), unseen and on this address's allowance. A
    // request typed into the address bar or made by a program (the launcher) carries no such mark and passes
    const site = request.headers.get("Sec-Fetch-Site"), reqOrig = request.headers.get("Origin");
    const foreign = (!!site && site !== "same-origin" && site !== "none") || (!!reqOrig && reqOrig !== origin && reqOrig !== `http://127.0.0.1:${port}`);
    const relay = AIR && (url.pathname === "/air" || url.pathname.startsWith("/air/")) ? AIR
      : RAIL && (url.pathname === "/rail" || url.pathname.startsWith("/rail/")) ? RAIL
      : CHARGE && url.pathname.startsWith("/ev/") ? CHARGE : null;
    if (relay) return foreign ? new Response("not here", { status: 403 }) : relay.handle(request, info);
    url.protocol = "https:"; url.hostname = `${sub}.localhost`; url.port = "";
    // the visitor's country, which Cloudflare adds to every request online (worker.js opens the world over it): here
    // Austria, as this program opened before the world moved to its start page; COUNTRY=DE ./tiny-maps or ?cc=DE in the
    // address names another, COUNTRY=XX none (the world as a whole)
    const req = new Request(url, { method: request.method, headers: request.headers });
    const cc = (url.searchParams.get("cc") || Deno.env.get("COUNTRY") || "AT").toUpperCase();
    // (only for tests: WHERE_TEST='{"country":"DE","city":"Berlin","latitude":"52.52437","longitude":"13.41053"}' makes
    // up the city Cloudflare names online, for the location button's fallback, /api/where in worker.js; without it this
    // program knows no city and /api/where answers 404)
    if (cc) Object.defineProperty(req, "cf", { value: { country: cc, ...WHERE_TEST } });
    let res;
    try { res = await worker.fetch(req, ENV, ctx); } catch (err) {
      console.error(err);
      return new Response("Fehler / error", { status: 500 });
    }
    // links that point back at this host go to this computer
    const to = res.headers.get("Location");
    if (to && new URL(to, url).hostname === url.hostname) {
      const out = new Response(res.body, res);
      const u = new URL(to, url);
      out.headers.set("Location", origin + u.pathname + u.search + u.hash);
      return out;
    }
    // the pages learn both local addresses: the hand-over page goes on to the first, the maps know the second as the
    // world's former address (see OLD_WORLD in app.js)
    if ((res.headers.get("Content-Type") || "").startsWith("text/html") && res.ok) {
      const html = (await res.text()).replace(/<html\b/, `<html data-maps="${local.maps}" data-world="${local.world}"${AIR ? ' data-air="/air"' : ""}${RAIL ? ' data-rail="/rail"' : ""}${CHARGE ? ' data-charge="/ev"' : ""}${API ? ` data-api="${API}"` : ""}`);
      const out = new Response(html, res);
      // no https here, so no HSTS
      out.headers.delete("Strict-Transport-Security");
      // the API server named by API= is asked by the page itself: its address joins the page's policy
      const csp = out.headers.get("Content-Security-Policy");
      if (API_ORIGIN && csp && !csp.includes(` ${API_ORIGIN} `)) out.headers.set("Content-Security-Policy", csp.replace("connect-src 'self'", `connect-src 'self' ${API_ORIGIN}`));
      return out;
    }
    return res;
  });
}

try {
  serve(PORT, "maps");
  serve(PORT + 1, "world");
} catch (err) {
  console.error(`Port ${PORT} oder ${PORT + 1} ist schon belegt. Ein anderer: PORT=9000 ./tiny-maps\n` +
    `Port ${PORT} or ${PORT + 1} is taken. Pick another: PORT=9000 ./tiny-maps\n`, err.message);
  Deno.exit(1);
}

const maps = `http://localhost:${PORT}`;
console.log(`
  tiny maps läuft / is running

  Welt / World           ${maps}
  Wien / Vienna          ${maps}/wien${API ? `\n  API                    ${API}` : ""}

  Fenster schließen oder Strg+C zum Beenden.
  Close this window or press Ctrl+C to stop.
`);

// Started by the desktop launcher (TINY_MAPS_LAUNCHER=1), stdin is a pipe that only the launcher holds: a line
// "pace 60 20" sets LIVE_EVERY and LIVE_FRESH at once (open maps take it with their next reading, the server keeps
// running), and when the pipe closes the launcher is gone, however it ended (quit, crash, killed), so the server ends
// too. Started by hand or from the zip, stdin is the terminal and none of this applies.
if (Deno.env.get("TINY_MAPS_LAUNCHER") === "1") {
  (async () => {
    let rest = "";
    try {
      for await (const chunk of Deno.stdin.readable.pipeThrough(new TextDecoderStream())) {
        const lines = (rest + chunk).split("\n");
        rest = lines.pop();
        for (const line of lines) {
          const m = /^pace (\d{1,4}) (\d{1,4})\s*$/.exec(line);
          if (m) {
            ENV.LIVE_EVERY = m[1];
            ENV.LIVE_FRESH = m[2];
            console.error(`pace ${m[1]} ${m[2]}`);
          }
        }
      }
    } catch {}
    console.error("launcher gone, stopping");
    Deno.exit(0);
  })();
}

// open the map in the default browser, unless told not to (NO_BROWSER=1)
if (!Deno.env.get("NO_BROWSER")) {
  const cmd = Deno.build.os === "windows" ? ["cmd", "/c", "start", "", maps] : Deno.build.os === "darwin" ? ["open", maps] : ["xdg-open", maps];
  try { new Deno.Command(cmd[0], { args: cmd.slice(1), stdout: "null", stderr: "null" }).spawn(); } catch {}
}
