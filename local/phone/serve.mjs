// The phone apps' native side on a desktop computer: serves an app bundle (scripts/app_bundle.py) from one address,
// the way the Android and iOS apps do, and answers /__up/<host>/<path>?<query> for the hosts on the bundle's list.
// For trying the bundle in a browser and for local/phone/test.mjs; what both apps implement is docs/apps.md, and this
// file follows it rule by rule.
//   deno run -A local/phone/serve.mjs <bundle dir>       (PORT=9430 picks the port, default 8789)
const DIR = new URL((Deno.args[0] || "build/phone").replace(/\/?$/, "/"), `file://${Deno.cwd()}/`);
const PORT = Number(Deno.env.get("PORT")) || 8789;
const APP = JSON.parse(await Deno.readTextFile(new URL("phone/app.json", DIR)));
const HOSTS = new Set(APP.upstream.hosts);
const types = (path) => APP.types[path.split(".").pop()] || "application/octet-stream";

// a file of the bundle by its path; a path with a segment that begins with a dot ("..", ".git") is never one
async function file(path) {
  if (path.split("/").some((p) => p.startsWith("."))) return null;
  const at = new URL(path, DIR);
  if (!at.href.startsWith(DIR.href)) return null;
  try { return (await Deno.stat(at)).isFile ? await Deno.readFile(at) : null; } catch { return null; }
}

// /__up/: a GET to https://<host>/<path>?<query> with the app's own user agent and nothing else of the page's
// request (no other headers, no cookies). The path and query go on exactly as they came, still percent-encoded.
// Redirects are followed to https addresses on the list only; the answer is its status, body and Content-Type.
async function upstream(request, url) {
  if (request.method !== "GET") return plain(405, "only GET");
  const m = url.pathname.match(/^\/__up\/([^/]+)(\/.*)?$/);
  if (!m || !HOSTS.has(m[1])) return plain(403, "not on the list");
  const first = `https://${m[1]}${m[2] || "/"}${url.search}`;
  // one time limit for the whole exchange, redirects and a second try included
  const signal = AbortSignal.timeout(APP.upstream.timeoutSeconds * 1000), t0 = Date.now();
  for (let tries = 1; ; tries++) {
    let target = first;
    try {
      for (let hops = 0; ; hops++) {
        // (tiny maps' own relays are asked as the website: upstream.origins, see docs/apps.md)
        const origin = APP.upstream.origins?.[new URL(target).hostname];
        const up = await fetch(target, { headers: { "User-Agent": APP.upstream.userAgent, ...(origin ? { Origin: origin } : {}) }, redirect: "manual", signal });
        if (up.status >= 300 && up.status < 400) {
          await up.body?.cancel();
          const next = up.headers.get("Location") ? new URL(up.headers.get("Location"), target) : null;
          if (!next || next.protocol !== "https:" || next.port || !HOSTS.has(next.hostname) || hops >= APP.upstream.maxRedirects) {
            log(502, target, t0, "redirect to " + (next?.host || "nowhere"));
            return plain(502, "redirected off the list");
          }
          target = next.href;
          continue;
        }
        const body = await up.arrayBuffer();
        log(up.status, target, t0, tries > 1 ? "(second try)" : "");
        const headers = new Headers();
        if (up.headers.get("Content-Type")) headers.set("Content-Type", up.headers.get("Content-Type"));
        return new Response(body, { status: up.status, headers });
      }
    } catch (err) {
      // no answer, or one that broke off, is asked once more, on a new connection: here an HTTP/2 connection to
      // data.wien.gv.at that had been idle for a moment broke off the requests sent on it. Not after the time limit,
      // and never an answer with an error status
      if (!signal.aborted && tries < 2) continue;
      log(signal.aborted ? 504 : 502, target, t0, String(err?.message || err).slice(0, 80));
      return plain(signal.aborted ? 504 : 502, signal.aborted ? "upstream timeout" : "upstream unreachable");
    }
  }
}
const REMOTE = {};
const plain = (status, text) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
// one line per upstream request: what the test checks (every host on the list, none of nenaj.at)
const log = (status, target, t0, note = "") => console.log(`up ${status} ${new URL(target).host} ${new URL(target).pathname} ${Date.now() - t0}ms ${note}`.trim());

Deno.serve({ port: PORT, hostname: "127.0.0.1", onListen() { console.log(`app bundle ${DIR.pathname} on http://127.0.0.1:${PORT}/wien`); } }, async (request) => {
  // only this computer by its own name (a page pointing another name at 127.0.0.1 is refused)
  if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(request.headers.get("host") || "")) return plain(403, "not here");
  const url = new URL(request.url);
  if (url.pathname.startsWith("/__up/")) return upstream(request, url);
  if (request.method !== "GET" && request.method !== "HEAD") return plain(405, "only GET");
  // the pages by the route table, any other path as the file of that name, else the not-found page
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { path = ""; }
  const name = APP.routes[path] || path.slice(1);
  const body = name && (await file(name));
  if (body) return new Response(request.method === "HEAD" ? null : body, { headers: { "Content-Type": types(name) } });
  // files the bundle leaves out (the speech models): from the website, as the apps fetch and keep them (here in memory)
  if (APP.remote && path.startsWith(APP.remote.prefix)) {
    const got = (REMOTE[name + url.search] ??= fetch(APP.remote.base + "/" + name + url.search, { headers: { "User-Agent": APP.upstream.userAgent } })
      .then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
    const data = await got;
    if (data) return new Response(request.method === "HEAD" ? null : data, { headers: { "Content-Type": types(name), "Content-Length": String(data.byteLength) } });
  }
  return new Response(request.method === "HEAD" ? null : await file(APP.notFound), { status: 404, headers: { "Content-Type": types(APP.notFound) } });
});
