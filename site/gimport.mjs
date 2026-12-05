// Saved places from Google Maps, read on this device only: nothing here asks any service. Google Takeout gives them
// in two shapes, both read here:
// - "Saved Places.json" (Maps, your places; "Gespeicherte Orte.json" in German): GeoJSON, a Point per place with its
//   name and address. Newer exports name them under properties.location ({ name, address, country_code }) with
//   google_maps_url, older ones under properties.Title and Location ({ "Business Name", Address, "Geo Coordinates" })
//   with "Google Maps URL". A place without a position has the point [0, 0]; its link may still carry one.
// - the lists ("Saved": one CSV per list such as "Favourites.csv", "Want to go.csv" or a list of the person's own):
//   Title, Note, URL (newer ones also Tags, Comment), with no position of its own. The link has one when it is of the
//   kind /maps/search/48.2,16.3, ...@48.2,16.3,17z or ...!3d48.2!4d16.3; most are /maps/place/<name>/data=!4m2!3m1!1s
//   0x...:0x... (a place's id, no position). Those are looked up later by name (app.js), only when the person asks.
// Every place: { name, sub, list, pos: [lon, lat] or null, q } (q: what a lookup would ask for: its address where the
// file has one, else its name).

const MAX_PLACES = 5000;

// a position in a Google Maps link, or null
export function posFromUrl(url) {
  if (typeof url !== "string" || !url) return null;
  let s = url;
  try { s = decodeURIComponent(url.replace(/\+/g, " ")); } catch {}
  const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
  const tries = [
    [new RegExp(`!3d${num}!4d${num}`), (m) => [+m[2], +m[1]]],                                     // the place itself
    [new RegExp(`[?&](?:q|query|ll|sll|center|destination|daddr)=(?:loc:)?\\s*${num}\\s*,\\s*${num}`), (m) => [+m[2], +m[1]]],
    [new RegExp(`/(?:search|place|dir)/\\s*${num}\\s*,\\s*${num}`), (m) => [+m[2], +m[1]]],
    [new RegExp(`@${num},${num}`), (m) => [+m[2], +m[1]]],                                         // the view's middle
  ];
  for (const [re, get] of tries) {
    const m = re.exec(s);
    if (!m) continue;
    const p = get(m);
    if (ok(p)) return p.map((v) => +v.toFixed(6));
  }
  return null;
}
const ok = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 && !(p[0] === 0 && p[1] === 0);

// a place's name from a link /maps/place/Caf%C3%A9+Sperl/... (for a list row without a title)
function nameFromUrl(url) {
  const m = /\/maps\/place\/([^/@?]+)/.exec(url || "");
  if (!m) return "";
  try { return decodeURIComponent(m[1].replace(/\+/g, " ")).trim(); } catch { return ""; }
}

const str = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const listName = (file) => str(String(file || "").replace(/\.[a-z0-9]+$/i, "")).slice(0, 60);

// Takeout's GeoJSON
function fromGeoJson(o, list) {
  if (!o || o.type !== "FeatureCollection" || !Array.isArray(o.features)) return null;
  const out = [];
  for (const f of o.features.slice(0, MAX_PLACES)) {
    const p = f?.properties || {}, loc = p.location || p.Location || {};
    const address = str(loc.address || loc.Address || p.address || p.Address);
    const name = str(loc.name || loc["Business Name"] || p.Title || p.title || p.name) || address;
    const url = str(p.google_maps_url || p["Google Maps URL"] || p.url);
    if (!name && !url) continue;
    const g = f?.geometry?.type === "Point" ? f.geometry.coordinates : null;
    const geo = loc["Geo Coordinates"] || loc.geo_coordinates;
    let pos = Array.isArray(g) && ok([+g[0], +g[1]]) ? [+g[0], +g[1]] : null;
    if (!pos && geo && ok([+geo.Longitude, +geo.Latitude])) pos = [+geo.Longitude, +geo.Latitude];
    if (!pos) pos = posFromUrl(url);
    out.push({ name: (name || nameFromUrl(url)).slice(0, 120), sub: address && address !== name ? address : "", list, pos: pos && pos.map((v) => +(+v).toFixed(6)),
      q: address && address !== name ? address : name });
  }
  return out;
}

// CSV as Takeout writes it (RFC 4180: quotes, quotes doubled inside, line breaks inside quotes; a BOM in front)
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
    if (rows.length > MAX_PLACES + 10) break;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function fromCsv(text, list) {
  const rows = parseCsv(text).filter((r) => r.some((c) => c.trim()));
  if (!rows.length) return null;
  // the header row: the first of the first five that names a title or a link (a line before it, a list's description,
  // is skipped)
  const at = Math.max(0, rows.slice(0, 5).findIndex((r) => r.some((h) => ["title", "titel", "url"].includes(h.trim().toLowerCase()))));
  const head = rows[at].map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  let ti = col("title", "titel", "name"), ni = col("note", "notiz", "notes"), ui = col("url", "link", "google maps url");
  let body = rows.slice(at + 1);
  if (ti < 0 && ui < 0) {
    // no header row: the column with Google links is the link, the first other one the title
    ui = rows[0].findIndex((c) => /google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\./.test(c));
    if (ui < 0) return null;
    ti = ui === 0 ? 1 : 0; ni = -1; body = rows;
  }
  const out = [];
  for (const r of body.slice(0, MAX_PLACES)) {
    const url = str(r[ui]), note = ni >= 0 ? str(r[ni]) : "";
    const name = (str(r[ti]) || nameFromUrl(url)).slice(0, 120);
    if (!name && !url) continue;
    const pos = posFromUrl(url);
    // (a row with neither a name nor a position in its link cannot be found again)
    if (!name && !pos) continue;
    out.push({ name: name || note.slice(0, 120), sub: note.slice(0, 160), list, pos, q: name });
  }
  return out;
}

// one file's text: its places, or null when it is no file of this kind
export function parseFile(fileName, text) {
  const list = listName(fileName);
  const t = String(text || "").replace(/^﻿/, "").trimStart();
  if (t.startsWith("{")) {
    let o;
    try { o = JSON.parse(t); } catch { return null; }
    return fromGeoJson(o, list);
  }
  return fromCsv(t, list);
}

// several files: one list, each place once (the same name within about 10 m, or the same name without a position)
export function mergePlaces(lists) {
  const out = [];
  for (const l of lists) for (const x of l || []) {
    const same = out.find((y) => y.name === x.name && (x.pos && y.pos ? Math.abs(x.pos[0] - y.pos[0]) < 0.0001 && Math.abs(x.pos[1] - y.pos[1]) < 0.0001 : !x.pos && !y.pos));
    if (same) { if (!same.sub && x.sub) same.sub = x.sub; continue; }
    out.push({ ...x });
    if (out.length >= MAX_PLACES) return out;
  }
  return out;
}
