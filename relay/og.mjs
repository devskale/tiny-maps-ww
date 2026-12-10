// The link previews' pictures (docs/link-previews.md): a shared place, route, navigation, vehicle or flight drawn as
// 1200x630 PNG in the map's own look, for the crawlers of WhatsApp, Telegram, iMessage and the like. The Worker names
// the picture in the page's head (worker.js linkPreview) as maps.nenaj.at/og/1/<kind>.png?<what the link says> and
// fetches it from here (og.nenaj.at, or a path of api.nenaj.at, behind the Cloudflare Tunnel), keeping the static picture
// of the page when this is not there.
//
// - What it draws comes only from the address: names, points, a line simplified by the page (r=, at most 32 points),
//   checked here one by one (lengths, ranges, characters) and put into the SVG only escaped. Nothing else is asked
//   for: the streets under it come from OpenFreeMap's vector tiles (the tiles the map itself shows), at most six per
//   picture, a bounded number per minute for everyone together, kept on disk; without them a plain backdrop.
// - SVG to PNG with resvg (WebAssembly, relay/og-assets from scripts/og_assets.py: no browser), one picture at a time,
//   a short queue; every picture kept on disk under its canonical address (OG_CACHE_DIR, at most OG_DISK_MB) and sent
//   with a year's max-age, so Cloudflare keeps it too.
// - Per visitor at most OG_PER_MIN pictures a minute (counted under a keyed hash of the address, the key only in
//   memory). Logs: the start and failures, never an address or what a picture shows.
//
//   deno run --allow-net=tiles.openfreemap.org,127.0.0.1:8799 --allow-read=/opt/api --allow-write=/var/cache/og-relay
//     --allow-env relay/og.mjs
//   OG_PORT=8799, OG_HOST=127.0.0.1, OG_CACHE_DIR=/var/cache/og-relay, OG_DISK_MB=300, OG_PER_MIN=30,
//   OG_TILES_PER_MIN=60, OG_TRUST_PROXY=1 (behind the tunnel: the visitor from CF-Connecting-IP), OG_TILES=off (never
//   ask for tiles: the plain backdrop)

const env = (k, d = "") => { try { return Deno.env.get(k) ?? d; } catch { return d; } };
const num = (k, d) => (env(k) !== "" && Number.isFinite(Number(env(k))) ? Number(env(k)) : d);
export const W = 1200, H = 630;
const ASSETS = new URL("./og-assets/", import.meta.url);
const USER_AGENT = "nenaj-maps-og/1.0 (+https://github.com/marselnenaj/tiny-maps; link previews of maps.nenaj.at)";

/* ---------- the address: what a picture may show, checked ---------- */
// (city: a page as a whole, a city, a country or the world, as the pages' own preview and their plain shares)
export const KINDS = ["place", "route", "nav", "veh", "ride", "flight", "view", "city"];
const SCOPES = ["stadt", "land", "welt"];
const MODES = ["auto", "rad", "fuss", "oeffi"];
// (a language code as the page names it: de, en, pt-BR, sr-Latn ...; only German and English change the words here)
export const LANG_CODE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;
// a name as it may appear: no control or formatting characters (bidi overrides included), spaces folded, capped
export function cleanText(v, max) {
  if (typeof v !== "string") return "";
  const s = v.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿￰-￿]/g, " ")
    .replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();
  const chars = [...s];
  return chars.length > max ? chars.slice(0, max - 1).join("").trimEnd() + "…" : s;
}
const POINT = /^(-?\d{1,3}(?:\.\d{1,6})?),(-?\d{1,2}(?:\.\d{1,6})?)$/;
export function point(v) {
  const m = POINT.exec(v || "");
  if (!m) return null;
  const lon = +m[1], lat = +m[2];
  return Math.abs(lon) <= 180 && Math.abs(lat) <= 85 ? [+lon.toFixed(5), +lat.toFixed(5)] : null;
}
// a line as Google's encoded polyline with five decimals, the page sends at most 32 points
export function decodeLine(s) {
  if (typeof s !== "string" || !s || s.length > 400 || !/^[\x3f-\x7e]+$/.test(s)) return null;
  const out = [];
  let i = 0, lat = 0, lon = 0;
  const one = () => {
    let r = 0, sh = 0, b;
    do { if (i >= s.length) throw 0; b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && sh < 35);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  try {
    while (i < s.length) {
      lat += one(); lon += one();
      const p = [lon / 1e5, lat / 1e5];
      if (Math.abs(p[0]) > 180 || Math.abs(p[1]) > 85) return null;
      out.push(p);
      if (out.length > 64) return null;
    }
  } catch { return null; }
  return out.length >= 2 ? out : null;
}
export function encodeLine(pts) {
  let s = "", plat = 0, plon = 0;
  const one = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } s += String.fromCharCode(v + 63); };
  for (const [lon, lat] of pts) {
    const a = Math.round(lat * 1e5), o = Math.round(lon * 1e5);
    one(a - plat); one(o - plon); plat = a; plon = o;
  }
  return s;
}
// The picture's parameters from an address's query: only known keys, each checked; anything wrong makes it null.
// The same keys and order as the Worker writes them (worker.js previewParams): the canonical form is the cache key.
export function ogParams(q, kindFromPath) {
  const s = q.get("s");
  if (!KINDS.includes(s) || (kindFromPath && kindFromPath !== s)) return null;
  const o = { s };
  const txt = { n: 60, f: 60, d: 60, l: 12 };
  for (const [k, max] of Object.entries(txt)) { const v = cleanText(q.get(k), max); if (v) o[k] = v; }
  for (const k of ["p", "fp", "dp"]) if (q.has(k)) { const v = point(q.get(k)); if (!v) return null; o[k] = v; }
  if (q.has("c")) { const c = q.get("c"); if (!/^[a-z]{2,20}$/.test(c)) return null; o.c = c; }
  if (q.has("m")) { if (!MODES.includes(q.get("m"))) return null; o.m = q.get("m"); }
  if (q.has("km")) { const v = Number(q.get("km")); if (!(v > 0 && v < 25000)) return null; o.km = Math.round(v * 10) / 10; }
  if (q.has("min")) { const v = Number(q.get("min")); if (!(Number.isInteger(v) && v > 0 && v < 10000)) return null; o.min = v; }
  if (q.has("h")) { const v = Number(q.get("h")); if (!(Number.isInteger(v) && v >= 0 && v < 360)) return null; o.h = v; }
  if (q.has("z")) { const v = Number(q.get("z")); if (!(v >= 1 && v <= 19)) return null; o.z = Math.round(v * 10) / 10; }
  if (q.has("r")) { const v = decodeLine(q.get("r")); if (!v) return null; o.r = v; }
  if (q.has("hl")) { if (!LANG_CODE.test(q.get("hl"))) return null; o.hl = q.get("hl"); }
  if (q.has("pg")) { if (!/^[a-z0-9-]{1,40}$/.test(q.get("pg"))) return null; o.pg = q.get("pg"); }
  if (q.has("t")) { if (!SCOPES.includes(q.get("t"))) return null; o.t = q.get("t"); }
  // what each kind needs to be drawn at all
  if (s === "place" || s === "nav" || s === "veh" || s === "ride" || s === "flight" || s === "view" || s === "city") { if (!o.p) return null; }
  if (s === "route" && !o.p) return null;
  if ((s === "veh" || s === "ride" || s === "flight") && !o.l) return null;
  return o;
}
// the canonical query of a picture: fixed key order, rounded values (one picture per meaning)
export function ogQuery(o) {
  const q = new URLSearchParams();
  for (const k of ["s", "pg", "hl", "n", "c", "p", "f", "fp", "l", "d", "dp", "m", "km", "min", "h", "z", "t", "r"]) {
    if (o[k] === undefined) continue;
    const v = o[k];
    q.set(k, k === "r" ? encodeLine(v) : Array.isArray(v) ? v.map((x) => x.toFixed(5).replace(/\.?0+$/, "")).join(",") : String(v));
  }
  return q.toString();
}

/* ---------- words in the picture: German and English (other languages get the English ones) ---------- */
const WORDS = {
  de: { place: "Ort", route: "Route", nav: "Navigation", veh: "Live", ride: "Mitfahren", flight: "Mitfliegen", view: "Karte", stadt: "Stadtplan", land: "Karte", welt: "Karte",
    auto: "Auto", rad: "Rad", fuss: "Zu Fuß", oeffi: "Öffis", towards: "Richtung", from: "ab", to: "nach", start: "Start" },
  en: { place: "Place", route: "Route", nav: "Navigation", veh: "Live", ride: "Ride along", flight: "Fly along", view: "Map", stadt: "City map", land: "Map", welt: "Map",
    auto: "Car", rad: "Bike", fuss: "Walk", oeffi: "Transit", towards: "towards", from: "from", to: "to", start: "Start" },
};
const CITY = { wien: "Wien", graz: "Graz", linz: "Linz", salzburg: "Salzburg", innsbruck: "Innsbruck", klagenfurt: "Klagenfurt",
  stpoelten: "St. Pölten", bregenz: "Bregenz", eisenstadt: "Eisenstadt", helsinki: "Helsinki", oslo: "Oslo", london: "London", zagreb: "Zagreb", krefeld: "Krefeld", berlin: "Berlin",
  amsterdam: "Amsterdam", rom: "Rom", boston: "Boston", philadelphia: "Philadelphia", denver: "Denver", seattle: "Seattle", atlanta: "Atlanta", "kuala-lumpur": "Kuala Lumpur" };
const CITY_EN = { wien: "Vienna" };
const fmtNum = (v, hl) => (hl === "de" ? String(v).replace(".", ",") : String(v));
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`);

/* ---------- the map's colours (the Bogen tokens of the game look: pflaster, block, gasse, donau, prater, route) ---------- */
const C = { ground: "#B5BEC9", block: "#A3B1C4", street: "#D1D5DA", major: "#EEF1F5", water: "#3FBFE7", shore: "#93DDF4",
  park: "#9BC4A8", wood: "#8DB79B", rail: "#7C8A9E", ink: "#0A121E", fg: "#F5F8FC", dim: "#AEBBCD", route: "#FF3D8F",
  hud: "rgb(9,15,26)", u1: "#E3000F", u2: "#A762A3", u3: "#EE7D00", u4: "#319F49", u6: "#9D6930" };

/* ---------- Web Mercator, 512 px tiles ---------- */
const TILE = 512;
const wx = (lon, z) => ((lon + 180) / 360) * TILE * 2 ** z;
const wy = (lat, z) => { const c = Math.max(-85.0511, Math.min(85.0511, lat)); const s = Math.sin((c * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** z; };
// the view: zoom and the world pixel at the picture's top left, so that the given points sit in the box
export function fitView(pts, box, zMax = 16, zMin = 2) {
  const xs = pts.map((p) => wx(p[0], 0)), ys = pts.map((p) => wy(p[1], 0));
  const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  let z = zMax;
  if (bw > 0 || bh > 0) z = Math.min(zMax, Math.log2(Math.min(box.w / Math.max(bw, 1e-9), box.h / Math.max(bh, 1e-9))));
  z = Math.max(zMin, z);
  const cx = ((Math.max(...xs) + Math.min(...xs)) / 2) * 2 ** z, cy = ((Math.max(...ys) + Math.min(...ys)) / 2) * 2 ** z;
  return { z, ox: cx - (box.x + box.w / 2), oy: cy - (box.y + box.h / 2) };
}
const proj = (v, p) => [wx(p[0], v.z) - v.ox, wy(p[1], v.z) - v.oy];

/* ---------- vector tiles: a small reader of the Mapbox Vector Tile format (protobuf) ---------- */
function reader(buf) {
  let p = 0;
  const varint = () => { let r = 0, s = 0, b; do { b = buf[p++]; r += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80 && p < buf.length); return r; };
  return {
    get pos() { return p; }, set pos(v) { p = v; }, end: buf.length, varint,
    skip(t) { if (t === 0) varint(); else if (t === 1) p += 8; else if (t === 2) p += varint(); else if (t === 5) p += 4; else throw new Error("wire type"); },
    bytes() { const n = varint(); const b = buf.subarray(p, p + n); p += n; return b; },
  };
}
const dec = new TextDecoder();
// only the layers drawn here, and of their features only class and geometry
const WANT = new Set(["water", "landcover", "park", "transportation", "building", "boundary"]);
export function readTile(buf) {
  const r = reader(buf), layers = {};
  while (r.pos < r.end) {
    const key = r.varint();
    if (key >> 3 !== 3 || (key & 7) !== 2) { r.skip(key & 7); continue; }
    const lb = r.bytes(), l = reader(lb);
    let name = "", extent = 4096;
    const keys = [], values = [], feats = [];
    while (l.pos < l.end) {
      const k = l.varint(), f = k >> 3;
      if (f === 1) name = dec.decode(l.bytes());
      else if (f === 2) feats.push(l.bytes());
      else if (f === 3) keys.push(dec.decode(l.bytes()));
      else if (f === 4) {
        const vb = l.bytes(), v = reader(vb);
        let val = null;
        while (v.pos < v.end) {
          const vk = v.varint(), vf = vk >> 3;
          if (vf === 1) val = dec.decode(v.bytes()); else if (vf === 4 || vf === 5) val = v.varint(); else if (vf === 6) { const z = v.varint(); val = z % 2 ? -(z + 1) / 2 : z / 2; } else if (vf === 7) val = v.varint() ? 1 : 0; else v.skip(vk & 7);
        }
        values.push(val);
      } else if (f === 5) extent = Math.max(1, l.varint() || 4096);
      else l.skip(k & 7);
      if (name && !WANT.has(name)) break;
    }
    if (!WANT.has(name)) continue;
    const out = [];
    for (const fb of feats) {
      const fr = reader(fb);
      let type = 0, tags = null, geom = null;
      while (fr.pos < fr.end) {
        const k = fr.varint(), f = k >> 3;
        if (f === 2) { const b = fr.bytes(), t = reader(b); tags = []; while (t.pos < t.end) tags.push(t.varint()); }
        else if (f === 3) type = fr.varint();
        else if (f === 4) { const b = fr.bytes(), t = reader(b); geom = []; while (t.pos < t.end) geom.push(t.varint()); }
        else fr.skip(k & 7);
      }
      if (!geom || type < 2) continue;
      let cls = "", brunnel = "", admin = 0, sea = 0;
      for (let i = 0; tags && i < tags.length; i += 2) {
        const k = keys[tags[i]], val = values[tags[i + 1]];
        if (k === "class") cls = val || "";
        else if (k === "brunnel") brunnel = val || "";
        else if (k === "admin_level") admin = +val || 0;
        else if (k === "maritime") sea = +val || 0;
      }
      // the drawing commands: MoveTo 1, LineTo 2, ClosePath 7 (zigzag coordinates)
      const rings = [];
      let x = 0, y = 0, ring = null;
      for (let i = 0; i < geom.length;) {
        const cmd = geom[i] & 7, n = geom[i] >> 3; i++;
        if (cmd === 7) { if (ring) ring.closed = true; continue; }
        for (let j = 0; j < n && i + 1 < geom.length; j++) {
          const dx = geom[i++], dy = geom[i++];
          x += (dx >> 1) ^ -(dx & 1); y += (dy >> 1) ^ -(dy & 1);
          if (cmd === 1) { ring = [[x, y]]; rings.push(ring); } else ring?.push([x, y]);
        }
      }
      out.push({ type, cls, brunnel, admin, sea, rings });
    }
    layers[name] = { extent, features: out };
  }
  return layers;
}

/* ---------- the tiles: OpenFreeMap's planet, its current address from its TileJSON ---------- */
export function tileSource({ realFetch = globalThis.fetch.bind(globalThis), dir = "", perMin = 60, off = false, log = () => {} } = {}) {
  let template = null, templateAt = 0;
  const mem = new Map();   // "z/x/y" -> layers, the most recent 48
  let minute = 0, asked = 0, running = 0;
  const counts = { fetched: 0, failed: 0, refused: 0, disk: 0 };
  async function tpl() {
    if (template && Date.now() - templateAt < 6 * 3600e3) return template;
    const r = await realFetch("https://tiles.openfreemap.org/planet", { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error("tilejson " + r.status);
    const t = (await r.json()).tiles?.[0] || "";
    if (!/^https:\/\/tiles\.openfreemap\.org\/[a-z0-9_/]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(t)) throw new Error("tilejson");
    template = t; templateAt = Date.now();
    return t;
  }
  async function raw(z, x, y) {
    const name = `${z}-${x}-${y}`;
    const t = await tpl();
    const ver = t.split("/").slice(-4, -3)[0];
    const file = dir ? `${dir}/tiles/${ver}-${name}.pbf` : "";
    if (file) { try { const b = await Deno.readFile(file); counts.disk++; return b; } catch {} }
    // a bounded number of tiles a minute for everyone together, two at a time
    const m = Math.floor(Date.now() / 60000);
    if (m !== minute) { minute = m; asked = 0; }
    if (asked >= perMin || running >= 4) { counts.refused++; throw new Error("tiles busy"); }
    asked++; running++;
    try {
      const r = await realFetch(t.replace("{z}", z).replace("{x}", x).replace("{y}", y), { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(6000) });
      if (!r.ok) { await r.body?.cancel(); counts.failed++; if (r.status === 404 || r.status === 204) return new Uint8Array(); throw new Error("tile " + r.status); }
      const readLim = async (stream, max) => {
        if (!stream) return new Uint8Array();
        const rd = stream.getReader(), parts = []; let total = 0;
        try {
          while (true) {
            const { value, done } = await rd.read();
            if (done) break;
            total += value.byteLength;
            if (total > max) { await rd.cancel(); throw new Error("tile too large"); }
            parts.push(value);
          }
        } finally { rd.releaseLock(); }
        const out = new Uint8Array(total); let off = 0;
        for (const p of parts) { out.set(p, off); off += p.byteLength; }
        return out;
      };
      let b = await readLim(r.body, 4 << 20);
      if (b[0] === 0x1f && b[1] === 0x8b) b = await readLim(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip")), 16 << 20);
      counts.fetched++;
      if (file) { try { await Deno.mkdir(`${dir}/tiles`, { recursive: true }); const tmp = `${file}.${crypto.randomUUID()}.tmp`; await Deno.writeFile(tmp, b); await Deno.rename(tmp, file); } catch {} }
      return b;
    } catch (e) { counts.failed++; log(`tiles: ${e?.name === "TimeoutError" ? "timeout" : "failed"}`); throw e; } finally { running--; }
  }
  async function get(z, x, y) {
    const k = `${z}/${x}/${y}`;
    if (mem.has(k)) { const v = mem.get(k); mem.delete(k); mem.set(k, v); return v; }
    const layers = readTile(await raw(z, x, y));
    mem.set(k, layers);
    while (mem.size > 48) mem.delete(mem.keys().next().value);
    return layers;
  }
  // every tile under the view: at most six (a zoom below the view's, each drawn at least twice its size)
  async function forView(v) {
    if (off) return null;
    const tz = Math.max(0, Math.min(14, Math.floor(v.z) - 1)), k = 2 ** (v.z - tz), size = TILE * k, n = 2 ** tz;
    const x0 = Math.floor(v.ox / size), x1 = Math.floor((v.ox + W) / size), y0 = Math.max(0, Math.floor(v.oy / size)), y1 = Math.min(n - 1, Math.floor((v.oy + H) / size));
    const list = [];
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) list.push([tx, ty]);
    if (list.length > 6) return null;
    // (one after the other: at most two run at once for everyone together, see raw)
    const got = [];
    for (const [tx, ty] of list) got.push({ tx, ty, layers: await get(tz, ((tx % n) + n) % n, ty) });
    return { tz, size, tiles: got };
  }
  return { forView, counts };
}

/* ---------- the backdrop as SVG paths ---------- */
const r1 = (n) => Math.round(n * 2) / 2;
function pathOf(rings, map, close, minArea = 0) {
  let d = "";
  for (const ring of rings) {
    if (ring.length < 2) continue;
    const pts = ring.map(map);
    if (minArea) {
      let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
      if (Math.abs(a / 2) < minArea && ring.closed !== undefined) continue;
    }
    // off the picture altogether: left out
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (const [x, y] of pts) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    if (maxx < -40 || maxy < -40 || minx > W + 40 || miny > H + 40) continue;
    let last = "";
    d += "M";
    for (const [x, y] of pts) { const s = `${r1(x)} ${r1(y)}`; if (s !== last) { d += (last ? "L" : "") + s; last = s; } }
    if (close) d += "Z";
  }
  return d;
}
const ROADS = [
  // class, width at zoom 15, colour, drawn from zoom
  ["path", 1, C.street, 15], ["track", 1, C.street, 14], ["service", 1.8, C.street, 14], ["minor", 3.8, C.street, 12.5],
  ["tertiary", 5.2, C.street, 11], ["secondary", 6.4, C.major, 9], ["primary", 7.2, C.major, 8], ["trunk", 8, C.major, 6], ["motorway", 8.5, C.major, 5],
];
export function backdrop(v, got) {
  const parts = [`<rect width="${W}" height="${H}" fill="${C.ground}"/>`];
  if (!got) {
    // no tiles: the ground with the faint grid of the game's paper map, nothing made up on it
    let d = "";
    for (let x = 40; x < W; x += 80) d += `M${x} 0V${H}`;
    for (let y = 35; y < H; y += 80) d += `M0 ${y}H${W}`;
    parts.push(`<path d="${d}" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="1.5" fill="none"/>`);
    return parts.join("");
  }
  const { size, tiles } = got, scale = 2 ** (v.z - 15);
  const fills = { water: "", park: "", wood: "", block: "" };
  const lines = Object.fromEntries(ROADS.map((r) => [r[0], ""]));
  let rail = "", waterLine = "", border = "";
  for (const { tx, ty, layers } of tiles) {
    for (const [lname, layer] of Object.entries(layers)) {
      const k = size / layer.extent, bx = tx * size - v.ox, by = ty * size - v.oy;
      const map = ([x, y]) => [bx + x * k, by + y * k];
      for (const f of layer.features) {
        if (lname === "water") { if (f.type === 3) fills.water += pathOf(f.rings, map, true, 6); else waterLine += pathOf(f.rings, map, false); }
        else if (lname === "boundary") { if (f.admin === 2 && !f.sea && v.z < 11) border += pathOf(f.rings, map, false); }
        else if (lname === "park" && f.type === 3 && v.z >= 9) fills.park += pathOf(f.rings, map, true, 20);
        else if (lname === "landcover" && f.type === 3 && ["grass", "wood", "farmland", "wetland"].includes(f.cls)) {
          if (v.z >= 9) fills[f.cls === "wood" ? "wood" : "park"] += pathOf(f.rings, map, true, 20);
        } else if (lname === "building" && f.type === 3 && v.z >= 14.5) fills.block += pathOf(f.rings, map, true, 4);
        else if (lname === "transportation" && f.type === 2) {
          if (f.cls === "rail" || f.cls === "transit") { if (v.z >= 11 && f.brunnel !== "tunnel") rail += pathOf(f.rings, map, false); continue; }
          if (f.brunnel === "tunnel") continue;
          const cls = f.cls === "busway" || f.cls === "raceway" ? "minor" : f.cls;
          const road = ROADS.find((r) => r[0] === cls);
          if (road && v.z >= road[3]) lines[cls] += pathOf(f.rings, map, false);
        }
      }
    }
  }
  // (nonzero: the tiles' polygons wind outward and their holes inward; where two tiles' edges overlap, the fill stays)
  if (fills.wood) parts.push(`<path d="${fills.wood}" fill="${C.wood}" fill-rule="nonzero"/>`);
  if (fills.park) parts.push(`<path d="${fills.park}" fill="${C.park}" fill-rule="nonzero"/>`);
  // (no outline: it would also trace where each tile cuts the water off)
  if (fills.water) parts.push(`<path d="${fills.water}" fill="${C.water}" fill-rule="nonzero"/>`);
  if (waterLine) parts.push(`<path d="${waterLine}" fill="none" stroke="${C.water}" stroke-width="${Math.max(1, 4 * scale)}" stroke-linecap="round"/>`);
  if (fills.block) parts.push(`<path d="${fills.block}" fill="${C.block}" stroke="#97A6BB" stroke-width="1"/>`);
  if (rail) parts.push(`<path d="${rail}" fill="none" stroke="${C.rail}" stroke-opacity=".7" stroke-width="${Math.max(1, Math.min(2.5, 1.4 * scale))}" stroke-dasharray="${Math.max(3, Math.min(10, 6 * scale))} ${Math.max(2, Math.min(7, 4 * scale))}"/>`);
  // (the borders stronger the further out, where a country is the subject)
  const bw = v.z < 7 ? 3 : 2;
  if (border) parts.push(`<path d="${border}" fill="none" stroke="#FFFFFF" stroke-opacity=".85" stroke-width="${bw}" stroke-dasharray="${bw * 3.5} ${bw * 2.5}" stroke-linejoin="round"/>`);
  for (const [cls, w, col] of ROADS) {
    if (!lines[cls]) continue;
    const width = Math.max(cls === "path" || cls === "track" ? 0.8 : 1.2, w * scale);
    parts.push(`<path d="${lines[cls]}" fill="none" stroke="${col}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${cls === "path" ? ` stroke-dasharray="${(4 * Math.max(scale, .5)).toFixed(1)} ${(3 * Math.max(scale, .5)).toFixed(1)}"` : ""}/>`);
  }
  return parts.join("");
}

/* ---------- text: fitted by the fonts' advance widths ---------- */
let METRICS = null, BLIPS = null;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
function has(font, s) { const a = METRICS[font].adv; for (const ch of s) if (ch !== " " && !(ch.codePointAt(0) in a)) return false; return true; }
const hudHas = (s) => { for (const ch of s) { const c = ch.codePointAt(0); if (ch !== " " && !(c in METRICS["hud-700"].adv) && !(c in METRICS["hud-600-ext"].adv)) return false; } return true; };
function width(font, s, size, spacing = 0) {
  const m = METRICS[font], ext = METRICS["hud-600-ext"];
  let a = 0;
  for (const ch of s) { const c = ch.codePointAt(0); a += (m.adv[c] ?? (ext.adv[c] !== undefined ? ext.adv[c] * m.upm / ext.upm : m.upm * 0.5)) / m.upm * size + spacing; }
  return a;
}
// a HUD plate: dark, square corners, capitals with wide tracking (the map's own panels)
function plate(x, y, text, { size = 26, anchor = "middle", weight = 600, pad = 14, fill = C.hud, alpha = 0.9, color = C.fg } = {}) {
  const sp = size * 0.14, w = width(weight === 700 ? "hud-700" : "hud-600", text, size, sp) - sp + pad * 2, h = size + pad * 0.9 + 4;
  const left = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
  return { w, h, svg: `<rect x="${left.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" fill-opacity="${alpha}"/>` +
    `<text x="${(left + pad).toFixed(1)}" y="${(y + h / 2 + size * 0.36).toFixed(1)}" font-family="Barlow Condensed" font-weight="${weight}" font-size="${size}" letter-spacing="${sp.toFixed(2)}" fill="${color}">${esc(text)}</text>` };
}
// the big name in the lettering of the map's district names (Yellowtail, white with a dark edge); in the HUD face
// when the lettering lacks a character, left out when neither has them
function bigName(name, cx, baseline, maxW) {
  if (!name) return "";
  const script = has("script", name), font = script ? "script" : hudHas(name) ? "hud-700" : null;
  if (!font) return "";
  const fits = (t, size) => width(font, t, size) <= maxW;
  let size = script ? 132 : 104, lines = [name];
  const min = script ? 64 : 56;
  while (size > min && !fits(name, size)) size -= 4;
  // too long for one line: two, broken at the space nearest the middle, each as large as both allow
  if (!fits(name, size) && name.includes(" ")) {
    const words = name.split(" ");
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
      const wmax = Math.max(width(font, a, 100), width(font, b, 100));
      if (!best || wmax < best.wmax) best = { a, b, wmax };
    }
    lines = [best.a, best.b];
    size = script ? 92 : 76;
    while (size > 48 && !lines.every((t) => fits(t, size))) size -= 4;
  }
  lines = lines.map((t) => { while (!fits(t, size) && [...t].length > 4) t = [...t].slice(0, -2).join("").trimEnd() + "…"; return t; });
  const fam = script ? `font-family="Yellowtail"` : `font-family="Barlow Condensed" font-weight="700"`;
  const stroke = Math.round(size * (script ? 0.095 : 0.08)), step = size * (script ? 0.92 : 0.95);
  // (two lines: the first clear of the kicker's plate above, which ends at 448)
  const first = lines.length > 1 ? Math.max(baseline - step * 0.55, 458 + size * 0.72) : baseline;
  let out = "";
  lines.forEach((text, i) => {
    const y = first + i * step;
    const t = (dx, dy, extra) => `<text x="${cx + dx}" y="${(y + dy).toFixed(1)}" text-anchor="middle" ${fam} font-size="${size}" ${extra}>${esc(text)}</text>`;
    out += t(6, 8, `fill="${C.ink}" fill-opacity=".35" stroke="${C.ink}" stroke-opacity=".35" stroke-width="${stroke}" stroke-linejoin="round"`) +
      t(0, 0, `fill="#FFFFFF" stroke="${C.ink}" stroke-width="${stroke}" stroke-linejoin="round" paint-order="stroke"`);
  });
  return out;
}
function blip(kind, x, y, s = 1.75) {
  const inner = BLIPS && Object.hasOwn(BLIPS, kind) ? BLIPS[kind] : null;
  if (!inner) return "";
  return `<g transform="translate(${(x - 16 * s).toFixed(1)} ${(y - 16 * s).toFixed(1)}) scale(${s})">${inner}</g>`;
}
// a point on the map as the game marks it: a ring that seems to pulse, and the blip (or a goal dot)
function marker(x, y, { kind = "", color = C.route } = {}) {
  const rings = `<circle cx="${x}" cy="${y}" r="62" fill="${color}" fill-opacity=".14"/><circle cx="${x}" cy="${y}" r="40" fill="${color}" fill-opacity=".22"/>`;
  if (kind && BLIPS && Object.hasOwn(BLIPS, kind)) return rings + `<circle cx="${x}" cy="${y}" r="31" fill="${C.ink}" fill-opacity=".9"/>` + blip(kind, x, y, 1.6);
  return rings + `<circle cx="${x}" cy="${y}" r="17" fill="${color}" stroke="#FFFFFF" stroke-width="6"/>`;
}
function startDot(x, y) { return `<circle cx="${x}" cy="${y}" r="12" fill="#FFFFFF" stroke="${C.ink}" stroke-width="6"/>`; }
// a line badge: U-Bahn lines in their colours, everything else dark
function lineBadge(line, x, y, size = 64) {
  const k = (line || "").toLowerCase();
  const col = Object.hasOwn(C, k) ? C[k] : C.ink;
  const w = Math.max(size * 1.15, width("hud-700", line, size * 0.72) + size * 0.5), h = size;
  return { w, svg: `<rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="${h}" rx="${(size * 0.14).toFixed(1)}" fill="${col}" stroke="#FFFFFF" stroke-width="4"/>` +
    `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + size * 0.26).toFixed(1)}" text-anchor="middle" font-family="Barlow Condensed" font-weight="700" font-size="${(size * 0.72).toFixed(1)}" fill="#FFFFFF">${esc(line)}</text>` };
}
function plane(x, y, heading = 0) {
  return `<g transform="translate(${x} ${y}) rotate(${heading}) scale(2.3)"><path d="M0 -15 C1.6 -15 2.2 -12 2.2 -9 L2.2 -3 L14 4 L14 7 L2.2 3 L2 10 L6 13 L6 15 L0 13.6 L-6 15 L-6 13 L-2 10 L-2.2 3 L-14 7 L-14 4 L-2.2 -3 L-2.2 -9 C-2.2 -12 -1.6 -15 0 -15Z" fill="#FFFFFF" stroke="${C.ink}" stroke-width="1.6" stroke-linejoin="round"/></g>`;
}
// a great circle between two points, as the flight routes are drawn on the map
function arc(a, b, n = 48) {
  const rad = Math.PI / 180, [l1, p1] = [a[0] * rad, a[1] * rad], [l2, p2] = [b[0] * rad, b[1] * rad];
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2)));
  if (!(d > 1e-6)) return [a, b];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2), y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2), z = A * Math.sin(p1) + B * Math.sin(p2);
    out.push([Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad]);
  }
  // (across the date line: kept continuous)
  for (let i = 1; i < out.length; i++) while (out[i][0] - out[i - 1][0] > 180) out[i][0] -= 360, 0;
  for (let i = 1; i < out.length; i++) while (out[i - 1][0] - out[i][0] > 180) out[i][0] += 360;
  // (and on the same side of the date line as the point it starts from)
  const k = Math.round((a[0] - out[0][0]) / 360);
  if (k) for (const q of out) q[0] += 360 * k;
  return out;
}
const poly = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

// The view each kind looks at: the subject in the upper middle, inside the centre square (WhatsApp crops to it)
const BOX = { x: 370, y: 80, w: 460, h: 230 };
// (a flight's ends on the aircraft's side of the date line: Tokyo to San Francisco crosses the Pacific, not Europe)
const near = (q, p) => (q ? [q[0] + 360 * Math.round((p[0] - q[0]) / 360), q[1]] : q);
export function viewOf(o) {
  if (o.s === "route" && (o.r || o.fp)) return fitView([...(o.r || []), o.p, ...(o.fp ? [o.fp] : [])], BOX, 16);
  if (o.s === "flight") return fitView([o.p, ...(o.dp ? [near(o.dp, o.p)] : []), ...(o.fp ? [near(o.fp, o.p)] : [])], BOX, 8, 2);
  const z = o.s === "view" ? Math.min(o.z || 14, 17) : o.s === "city" ? Math.min(o.z || 13.5, 17) : 16;
  // (a page as a whole: its middle a little above the picture's, where the name leaves the map free)
  return fitView([o.p], { x: 600, y: o.s === "city" ? 250 : 215, w: 0, h: 0 }, z, z);
}

// The whole picture as SVG. got: the tiles (or null for the plain backdrop)
export function ogSvg(o, v, got) {
  // a view of a whole city (its own name, no district) looks as the city's own preview
  const cityDe = o.pg && Object.hasOwn(CITY, o.pg) ? CITY[o.pg] : "";
  const cityEn = o.pg && Object.hasOwn(CITY_EN, o.pg) ? CITY_EN[o.pg] : "";
  if (o.s === "view" && (!o.n || (cityDe && o.n === cityDe) || (cityEn && o.n === cityEn))) o = { ...o, s: "city", t: o.pg === "welt" ? "welt" : "stadt", n: o.n || cityDe || "" };
  const hl = o.hl === "de" ? "de" : o.hl ? "en" : "de";
  const w = WORDS[hl], parts = [backdrop(v, got)];
  // (no darkening gradient under the text as on the pages' own previews: in 256 colours it would show as bands; the
  // name carries its own dark edge, the kicker its plate)
  const at = (p) => proj(v, p);
  const kick = [];
  let name = o.n || "", badge = null;
  if (o.s === "place") {
    const [x, y] = at(o.p);
    parts.push(marker(x, y, { kind: o.c }));
    kick.push(w.place);
  } else if (o.s === "route" || o.s === "nav") {
    if (o.s === "route" && o.r) {
      const d = poly(o.r.map(at));
      parts.push(`<path d="${d}" fill="none" stroke="${C.ink}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".85"/><path d="${d}" fill="none" stroke="${C.route}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    if (o.s === "route" && (o.fp || o.r)) { const [x, y] = at(o.fp || o.r[0]); parts.push(startDot(x, y)); }
    const [x, y] = at(o.p);
    parts.push(marker(x, y));
    kick.push(o.s === "route" ? w.route : w.nav);
    if (o.m) kick.push(w[o.m]);
    if (o.km) kick.push(`${fmtNum(o.km, hl)} km`);
    if (o.min) kick.push(fmtMin(o.min));
    if (o.s === "route" && o.f && kick.length < 3) kick.push(`${w.from} ${o.f}`);
  } else if (o.s === "veh" || o.s === "ride") {
    const [x, y] = at(o.p);
    parts.push(`<circle cx="${x}" cy="${y}" r="62" fill="${C.route}" fill-opacity=".14"/><circle cx="${x}" cy="${y}" r="13" fill="#FFFFFF" stroke="${C.ink}" stroke-width="6"/>`);
    const b = lineBadge(o.l, 0, 0, 58);
    parts.push(`<g transform="translate(${(x - b.w / 2).toFixed(1)} ${(y - 96).toFixed(1)})">${b.svg}</g>`);
    kick.push(o.s === "ride" ? w.ride : w.veh);
    if (o.n) kick.push(`${w.from} ${o.n}`);
    name = o.d ? `${w.towards[0].toUpperCase() + w.towards.slice(1)} ${o.d}` : o.l;
    badge = o.l;
  } else if (o.s === "flight") {
    o = { ...o, fp: near(o.fp, o.p), dp: near(o.dp, o.p) };
    if (o.fp) parts.push(`<path d="${poly(arc(o.fp, o.p).map(at))}" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>`);
    if (o.dp) parts.push(`<path d="${poly(arc(o.p, o.dp).map(at))}" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-dasharray="2 12" stroke-linecap="round"/>`);
    for (const e of [o.fp, o.dp]) if (e) { const [x, y] = at(e); parts.push(`<circle cx="${x}" cy="${y}" r="9" fill="${C.ink}" stroke="#FFFFFF" stroke-width="4"/>`); }
    const [x, y] = at(o.p);
    // heading: given, else towards the destination
    let h = o.h;
    if (h === undefined && o.dp) { const [dx, dy] = at(o.dp); h = Math.round(Math.atan2(dx - x, -(dy - y)) * 180 / Math.PI); }
    parts.push(`<circle cx="${x}" cy="${y}" r="58" fill="${C.route}" fill-opacity=".16"/>` + plane(x, y, h || 0));
    kick.push(w.flight);
    if (o.f && o.d) kick.push(`${o.f} – ${o.d}`); else if (o.d) kick.push(`${w.to} ${o.d}`);
    name = o.l;
  } else if (o.s === "city") {
    kick.push(w[o.t || "stadt"]);
  } else {
    kick.push(w.view);
  }
  // top left: the map's own plate (the city, the kind of page; not over a city's own picture, which names it large),
  // top right: the address
  const city = o.s !== "city" && cityDe ? (hl === "en" && cityEn) || cityDe : "";
  if (city) parts.push(plate(34, 30, city.toUpperCase(), { size: 32, anchor: "start", weight: 700 }).svg);
  parts.push(plate(W - 34, 30, "maps.nenaj.at", { size: 26, anchor: "end" }).svg);
  // the kicker over the name, both in the centre square
  const words = kick.filter(Boolean).map((s) => s.toUpperCase());
  let kt = words.join(" · ");
  while (kt && width("hud-600", kt, 28, 28 * 0.14) > 610 && words.length > 1) { words.pop(); kt = words.join(" · "); }
  if (kt && hudHas(kt)) parts.push(plate(W / 2, 404, kt, { size: 28 }).svg);
  parts.push(bigName(name, W / 2, 560, 580));
  parts.push(`<text x="20" y="${H - 14}" font-family="Barlow Condensed" font-weight="600" font-size="18" fill="#FFFFFF" fill-opacity=".85">OpenStreetMap</text>`);
  void badge;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join("")}</svg>`;
}

/* ---------- SVG to PNG ---------- */
let RESVG = null, FONTS = null;
export async function loadAssets(dir = ASSETS) {
  if (RESVG) return;
  const mod = await import(new URL("resvg.mjs", dir).href);
  await mod.initWasm(await Deno.readFile(new URL("resvg.wasm", dir)));
  RESVG = mod.Resvg;
  FONTS = await Promise.all(["hud-600.ttf", "hud-700.ttf", "hud-600-ext.ttf", "script.ttf"].map((f) => Deno.readFile(new URL(f, dir))));
  METRICS = JSON.parse(await Deno.readTextFile(new URL("metrics.json", dir)));
  BLIPS = JSON.parse(await Deno.readTextFile(new URL("blips.json", dir)));
}
export async function renderPng(svg) {
  const r = new RESVG(svg, { fitTo: { mode: "original" }, font: { fontBuffers: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow Condensed" }, shapeRendering: 2, textRendering: 1 });
  let img = null, px, w, h;
  try {
    img = r.render();
    w = img.width; h = img.height; px = img.pixels;
  } finally {
    img?.free?.(); r.free?.();
  }
  return await indexedPng(px, w, h);
}
// A PNG of at most 256 colours: the map is flat colour, so this keeps it to a fifth of the size (WhatsApp shows no
// picture much over 300 KB). The palette: the most frequent colours (by 5 bits a channel), each at least a little
// apart from those already taken, so the few pixels of a blip or the route keep their own colour; every pixel the
// nearest of them.
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = -1;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
  dv.setUint32(8 + data.length, ~c >>> 0);
  return out;
}
export async function indexedPng(px, w, h) {
  const n = w * h, count = new Uint32Array(32768), sum = new Float64Array(32768 * 3);
  const key = (i) => ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
  for (let i = 0; i < n * 4; i += 4) { const k = key(i); count[k]++; sum[k * 3] += px[i]; sum[k * 3 + 1] += px[i + 1]; sum[k * 3 + 2] += px[i + 2]; }
  const used = [];
  for (let k = 0; k < 32768; k++) if (count[k]) used.push(k);
  used.sort((a, b) => count[b] - count[a]);
  const pal = [];
  const avg = (k) => [sum[k * 3] / count[k], sum[k * 3 + 1] / count[k], sum[k * 3 + 2] / count[k]];
  for (const gap of [24, 10, 0]) {
    for (const k of used) {
      if (pal.length >= 256) break;
      const c = avg(k);
      if (pal.some((p) => p.k === k || (Math.abs(p.c[0] - c[0]) + Math.abs(p.c[1] - c[1]) + Math.abs(p.c[2] - c[2])) <= gap)) continue;
      pal.push({ k, c });
    }
  }
  const near = new Int16Array(32768).fill(-1);
  for (const k of used) {
    const c = avg(k);
    let best = 0, bd = Infinity;
    for (let j = 0; j < pal.length; j++) { const p = pal[j].c, d = (p[0] - c[0]) ** 2 * 0.3 + (p[1] - c[1]) ** 2 * 0.59 + (p[2] - c[2]) ** 2 * 0.11; if (d < bd) { bd = d; best = j; } }
    near[k] = best;
  }
  const raw = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 0; for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = near[key((y * w + x) * 4)]; }
  const plte = new Uint8Array(pal.length * 3);
  pal.forEach((p, i) => { plte[i * 3] = Math.round(p.c[0]); plte[i * 3 + 1] = Math.round(p.c[1]); plte[i * 3 + 2] = Math.round(p.c[2]); });
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 3;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("IDAT", z), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/* ---------- the server ---------- */
export function createOgRelay(opts = {}) {
  const dir = opts.dir ?? env("OG_CACHE_DIR");
  const diskBytes = (opts.diskMB ?? num("OG_DISK_MB", 300)) * 1048576;
  const perMin = opts.perMin ?? num("OG_PER_MIN", 30);
  const trustProxy = opts.trustProxy ?? env("OG_TRUST_PROXY") === "1";
  const log = opts.log ?? ((...a) => console.error("og relay:", ...a));
  const tiles = opts.tiles ?? tileSource({ dir, perMin: num("OG_TILES_PER_MIN", 60), off: env("OG_TILES") === "off", log, realFetch: opts.fetch });
  const stats = { pictures: 0, cached: 0, plain: 0, refused: { bad: 0, rate: 0, busy: 0 }, errors: 0 };
  const mem = new Map();   // canonical key -> { png, full }, the most recent 64
  let queue = Promise.resolve(), waiting = 0;
  let salt = crypto.getRandomValues(new Uint8Array(32)), saltDay = Math.floor(Date.now() / 86400000);
  const perIp = new Map();
  const inFlight = new Map();
  let lastPrune = 0;
  function memSet(key, val) {
    mem.delete(key); mem.set(key, val);
    while (mem.size > 64) mem.delete(mem.keys().next().value);
  }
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
  async function tooFast(ip) {
    const day = Math.floor(Date.now() / 86400000);
    if (day !== saltDay) { salt = crypto.getRandomValues(new Uint8Array(32)); saltDay = day; }
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([...salt, ...new TextEncoder().encode(ip)])));
    const k = [...h.subarray(0, 10)].join("."), m = Math.floor(Date.now() / 60000);
    let e = perIp.get(k);
    if (!e || e.m !== m) e = { m, n: 0 };
    e.n++; perIp.delete(k); perIp.set(k, e);
    if (perIp.size > 20000) { if (Date.now() - lastPrune > 1000) prune(); while (perIp.size > 20000) perIp.delete(perIp.keys().next().value); }
    return e.n > perMin;
  }
  // (a minute's count dropped once its minute is over, checked every ten seconds)
  function prune() { lastPrune = Date.now(); const m = Math.floor(lastPrune / 60000); for (const [k, e] of perIp) if (e.m !== m) perIp.delete(k); }
  const pruneLoop = setInterval(prune, 10000);
  Deno.unrefTimer?.(pruneLoop);
  const fileOf = async (key) => {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
    return `${dir}/img/${[...h].map((b) => b.toString(16).padStart(2, "0")).join("")}.png`;
  };
  async function sweep() {
    if (!dir) return;
    const files = [];
    for (const sub of ["img", "tiles"]) {
      try {
        for await (const f of Deno.readDir(`${dir}/${sub}`)) {
          if (!f.isFile) continue;
          const p = `${dir}/${sub}/${f.name}`;
          try { const st = await Deno.stat(p); files.push({ p, t: st.mtime?.getTime() || 0, size: st.size }); } catch {}
        }
      } catch {}
    }
    files.sort((a, b) => a.t - b.t);
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of files) { if (total <= diskBytes) break; try { await Deno.remove(f.p); total -= f.size; } catch {} }
  }
  const timer = setInterval(() => sweep().catch(() => {}), 600000);
  Deno.unrefTimer?.(timer);
  const png = (body, full) => new Response(body, { headers: { "Content-Type": "image/png", "Cache-Control": full ? "public, max-age=31536000, immutable" : "public, max-age=3600",
    "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'", "Access-Control-Allow-Origin": "*" } });
  const plain = (status, text, extra = {}) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } });

  async function make(o, key) {
    await loadAssets(opts.assets);
    const v = viewOf(o);
    let got = null;
    try { got = await tiles.forView(v); } catch { got = null; }
    const out = await renderPng(ogSvg(o, v, got));
    const full = !!got || env("OG_TILES") === "off";
    if (!got) stats.plain++;
    if (dir && full) { try { const f = await fileOf(key); await Deno.mkdir(`${dir}/img`, { recursive: true }); const tmp = `${f}.${crypto.randomUUID()}.tmp`; await Deno.writeFile(tmp, out); await Deno.rename(tmp, f); } catch {} }
    return { png: out, full };
  }
  async function handle(req, info) {
    const url = new URL(req.url);
    if (req.method !== "GET" && req.method !== "HEAD") return plain(405, "GET only", { Allow: "GET, HEAD" });
    if (url.pathname === "/health") return new Response(req.method === "HEAD" ? null : JSON.stringify({ ok: true, ...stats, tiles: tiles.counts, waiting }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const m = /^\/og\/1\/([a-z]+)\.png$/.exec(url.pathname);
    if (!m || url.search.length > 1200) { stats.refused.bad++; return plain(404, "not here"); }
    const o = ogParams(url.searchParams, m[1]);
    if (!o) { stats.refused.bad++; return plain(400, "bad picture"); }
    const key = ogQuery(o);
    const hit = mem.get(key);
    if (hit) { memSet(key, hit); stats.cached++; return png(req.method === "HEAD" ? null : hit.png, hit.full); }
    const ip = ipv6Prefix((trustProxy && req.headers.get("CF-Connecting-IP")?.trim()) || info?.remoteAddr?.hostname || "?");
    if (dir) { try { const b = await Deno.readFile(await fileOf(key)); stats.cached++; memSet(key, { png: b, full: true }); return png(req.method === "HEAD" ? null : b, true); } catch {} }
    if (await tooFast(ip)) { stats.refused.rate++; return plain(429, "busy", { "Retry-After": "60" }); }
    let job = inFlight.get(key);
    if (!job) {
      if (waiting >= 8) { stats.refused.busy++; return plain(503, "busy", { "Retry-After": "10" }); }
      // one picture at a time (rendering holds the thread), a short queue behind it
      waiting++;
      job = queue.then(() => make(o, key)).then((r) => { stats.pictures++; memSet(key, r); return r; });
      queue = job.catch(() => {});
      inFlight.set(key, job);
      job.finally(() => { waiting--; inFlight.delete(key); }).catch(() => {});
    }
    try {
      const r = await job;
      return png(req.method === "HEAD" ? null : r.png, r.full);
    } catch (e) {
      stats.errors++;
      log(`render failed: ${e?.name || "error"}`);
      return plain(500, "error");
    }
  }
  return { handle, stats, close: () => { clearInterval(timer); clearInterval(pruneLoop); }, sweep, _perIp: perIp, _prune: prune };
}

if (import.meta.main) {
  const port = num("OG_PORT", 8799), hostname = env("OG_HOST", "127.0.0.1");
  const relay = createOgRelay();
  await loadAssets();
  const server = Deno.serve({ port, hostname, onListen: () => console.error(`og relay on http://${hostname}:${port}`),
    onError: () => new Response("error", { status: 500, headers: { "Cache-Control": "no-store" } }) }, (req, info) => relay.handle(req, info));
  const stop = () => { relay.close(); server.shutdown(); };
  try { Deno.addSignalListener("SIGTERM", stop); Deno.addSignalListener("SIGINT", stop); } catch {}
}
