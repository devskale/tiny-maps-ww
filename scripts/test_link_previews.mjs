// Checks of the link previews (docs/link-previews.md), without the network: the relay's checks of an address, the
// picture of every kind (drawn on the plain backdrop, OG_TILES=off) at 1200x630 and under 300 KB, names escaped; the
// Worker's answers: a crawler gets the page with its own head, a visitor is sent on to the page, a picture falls back
// to the page's own when the relay does not answer. Needs relay/og-assets (scripts/og_assets.py) and the built pages
// (python3 -I scripts/pages.py) for the Worker's part.
//   DENO_DIR=/tmp/deno deno run --allow-read --allow-env --allow-write=/tmp --allow-net=127.0.0.1 scripts/test_link_previews.mjs
import { ogParams, ogQuery, ogSvg, viewOf, loadAssets, renderPng, decodeLine, encodeLine, createOgRelay } from "../relay/og.mjs";
import worker from "../worker.js";

let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) failed++; };
const Q = (o) => new URLSearchParams(o);

// the address: what is wrong is refused as a whole
ok(ogParams(Q({ s: "place", p: "16.37,48.2", n: "Café" }))?.n === "Café", "a place with a name");
ok(ogParams(Q({ s: "evil", p: "16.37,48.2" })) === null, "an unknown kind is refused");
ok(ogParams(Q({ s: "place", p: "200,48.2" })) === null, "a point off the planet is refused");
ok(ogParams(Q({ s: "place", p: "16.37;48.2" })) === null, "a point in another form is refused");
ok(ogParams(Q({ s: "veh", p: "16.37,48.2" })) === null, "a vehicle without its line is refused");
ok(ogParams(Q({ s: "route", p: "16.37,48.2", r: "not a line!" })) === null, "a broken line is refused");
ok(ogParams(Q({ s: "place", p: "16.37,48.2", km: "-1" })) === null, "a negative distance is refused");
ok(ogParams(Q({ s: "place", p: "16.37,48.2", hl: "../x" })) === null, "a made-up language is refused");
ok(ogParams(Q({ s: "place", p: "1,1" }), "route") === null, "the kind in the path must match");
ok(ogParams(Q({ s: "city", p: "1,1", t: "dorf" })) === null, "a page's picture of an unknown scope is refused");
const long = ogParams(Q({ s: "place", p: "16.37,48.2", n: "x".repeat(500) }));
ok([...long.n].length === 60, "a name is capped at 60 characters");
const ctl = ogParams(Q({ s: "place", p: "16.37,48.2", n: "a‮b\u0000c​d<e>" }));
ok(ctl.n === "a b c d e", "control, bidi and markup characters leave a name");
const line = [[16.3725, 48.2085], [16.36, 48.2], [16.3122, 48.1849]];
ok(JSON.stringify(decodeLine(encodeLine(line))) === JSON.stringify(line), "a line survives its encoding");
ok(ogQuery(ogParams(Q({ z: "15.24", p: "16.370000,48.2", s: "view" }))) === "s=view&p=16.37%2C48.2&z=15.2", "one canonical address per picture");

// the pictures, every kind, on the plain backdrop
await loadAssets();
const kinds = {
  place: { s: "place", pg: "wien", hl: "de", n: "Würstelstand <script>alert(1)</script> \"Leo\" & Co", c: "wuerstel", p: "16.35562,48.23569" },
  route: { s: "route", pg: "wien", hl: "de", n: "Schloss Schönbrunn", p: "16.3122,48.1849", f: "Stephansplatz", fp: "16.3725,48.2085", m: "fuss", km: "6", min: "80", r: encodeLine(line) },
  nav: { s: "nav", pg: "graz", hl: "en", n: "Uhrturm", p: "15.43723,47.07368", m: "auto" },
  veh: { s: "veh", pg: "wien", hl: "de", l: "U6", d: "Siebenhirten", n: "Westbahnhof", p: "16.33838,48.19675" },
  ride: { s: "ride", pg: "wien", hl: "fr", l: "D", d: "Nußdorf", n: "Schottentor", p: "16.36181,48.21507" },
  flight: { s: "flight", pg: "welt", hl: "de", l: "OS 455", f: "Wien", d: "London", fp: "16.5697,48.1103", dp: "-0.4543,51.47", p: "8.5,50.2", h: "290" },
  view: { s: "view", pg: "wien", n: "東京タワー", p: "16.3491,48.2014", z: "15.2" },
  city: { s: "city", pg: "wien", hl: "de", n: "Wien", p: "16.37245,48.2085", z: "14", t: "stadt" },
  land: { s: "city", pg: "deutschland", hl: "de", n: "Deutschland", p: "10.4375,51.169", z: "4.1", t: "land" },
};
for (const [k, q] of Object.entries(kinds)) {
  const o = ogParams(Q(q));
  ok(!!o, `${k}: its address passes`);
  const svg = ogSvg(o, viewOf(o), null);
  ok(!/<script|<\/?b>|onload/i.test(svg.replace(/&lt;script&gt;/g, "")), `${k}: nothing of the name is markup`);
  const png = await renderPng(svg);
  const dv = new DataView(png.buffer, png.byteOffset);
  ok(png[0] === 137 && png[1] === 80 && dv.getUint32(16) === 1200 && dv.getUint32(20) === 630, `${k}: a PNG of 1200x630`);
  ok(png.length < 300 * 1024, `${k}: ${Math.round(png.length / 1024)} KB, under 300 KB`);
  if (Deno.env.get("OG_OUT")) await Deno.writeFile(`${Deno.env.get("OG_OUT")}/test-${k}.png`, png);
}

// the relay's answers (tiles off: nothing leaves this computer)
const relay = createOgRelay({ dir: "", perMin: 3, tiles: { forView: async () => null, counts: {} }, log: () => {} });
const ask = (path) => relay.handle(new Request("http://x" + path), { remoteAddr: { hostname: "10.0.0.1" } });
ok((await ask("/og/1/place.png?" + Q(kinds.place))).headers.get("Content-Type") === "image/png", "relay: a picture");
ok((await ask("/og/1/place.png?s=place")).status === 400, "relay: a picture without a point is refused");
ok((await ask("/og/2/place.png?" + Q(kinds.place))).status === 404, "relay: another design version is not here");
for (let i = 0; i < 3; i++) await ask(`/og/1/place.png?s=place&p=1,${i + 2}`);
ok((await ask("/og/1/place.png?s=place&p=1,9")).status === 429, "relay: a visitor's pictures a minute are capped");
relay.close();

// the Worker, with the built pages as its files
const SITE = new URL("../site/", import.meta.url);
let built = true;
try { await Deno.stat(new URL("c/wien.html", SITE)); } catch { built = false; }
if (!built) console.log("skip the Worker's part: no built pages (python3 -I scripts/pages.py)");
else {
  const TYPES = { html: "text/html; charset=utf-8", jpg: "image/jpeg", json: "application/json" };
  const ASSETS = { async fetch(req) {
    const p = new URL(req.url).pathname;
    for (const t of [p, p + ".html"]) { try { return new Response(await Deno.readFile(new URL(t.slice(1), SITE)), { headers: { "Content-Type": TYPES[t.split(".").pop()] || "application/octet-stream" } }); } catch {} }
    return new Response("no", { status: 404 });
  } };
  const kept = new Map();
  Object.defineProperty(globalThis.caches, "default", { value: { match: async (r) => kept.get(r.url)?.clone(), put: async (r, res) => { kept.set(r.url, res); } }, configurable: true });
  const env = { ASSETS, LIVE_EVERY: "30", LIVE_FRESH: "10", OG_RELAY: "http://127.0.0.1:9" };
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const get = (path, ua) => worker.fetch(new Request("https://maps.nenaj.at" + path, { headers: ua ? { "User-Agent": ua } : {} }), env, ctx);
  const link = "/s/wien?" + Q({ s: "place", hl: "de", n: "Würstelstand \"Leo\" <b>", c: "wuerstel", p: "16.35562,48.23569" });
  const human = await get(link, "Mozilla/5.0 (iPhone) Safari/605.1.15");
  ok(human.status === 302 && human.headers.get("Location") === "https://maps.nenaj.at/wien", "worker: a visitor goes on to the page (the hash follows)");
  for (const ua of ["WhatsApp/2.23.20.0 A", "WhatsApp/2", "TelegramBot (like TwitterBot)", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0", "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)", "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)", "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)"]) {
    const res = await get(link, ua), html = await res.text();
    ok(res.status === 200 && html.includes('<meta property="og:title" content="Würstelstand &quot;Leo&quot; b, Wien">'), `worker: ${ua.slice(0, 30)} gets the place's title, escaped`);
  }
  const html = await (await get(link, "WhatsApp/2")).text();
  ok(!/content="[^"]*</.test(html) && !/<title>[^<]*<b>/.test(html) && html.includes('<meta name="robots" content="noindex">') && html.includes("/og/1/place.png?s=place&amp;pg=wien"), "worker: the picture's address, noindex, no markup from the link");
  const world = await (await get("/?" + Q({ s: "route", n: "Linz", p: "14.2858,48.3059", hl: "en" }), "TelegramBot (like TwitterBot)")).text();
  ok(world.includes("<title>Route to Linz</title>"), "worker: a link on the world page");
  const plainWorld = await (await get("/?" + Q({ s: "route", n: "Linz", p: "14.2858,48.3059" }), "Mozilla/5.0 Firefox/140")).text();
  ok(!plainWorld.includes("Route to Linz") && !plainWorld.includes("Route nach Linz"), "worker: a visitor of the world page gets it as it is");
  const bad = await get("/s/wien?s=place&n=x&p=999,1", "WhatsApp/2");
  ok(bad.status === 302, "worker: a link it cannot read sends even a crawler on to the page");
  const img = await get("/og/1/place.png?" + Q({ s: "place", pg: "wien", p: "16.35,48.2" }));
  ok(img.status === 200 && img.headers.get("Content-Type") === "image/jpeg", "worker: with the relay away, the page's own picture");
  ok((await get("/og/1/place.png?s=nope&p=1,1")).status === 404, "worker: a picture it cannot read is not here");
  // a country's page names the relay's picture of it; with the relay away, the world's
  const land = await Deno.readTextFile(new URL("deutschland.html", SITE)).catch(() => "");
  const src = (/<meta property="og:image" content="([^"]+)"/.exec(land)?.[1] || "").replace(/&amp;/g, "&");
  ok(src.startsWith("https://maps.nenaj.at/og/1/city.png?s=city&pg=deutschland"), "pages: a country's page names its drawn picture");
  const landImg = await get(src.replace("https://maps.nenaj.at", ""));
  ok(landImg.status === 200 && landImg.headers.get("Content-Type") === "image/jpeg", "worker: a country's picture falls back to the world's");
}
console.log(failed ? `${failed} failed` : "all passed");
if (failed) Deno.exit(1);
