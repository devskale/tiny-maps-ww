// Event blips (docs/events.md; Bogen "tiny vienna", page "Events"): markets, festivals and big dates on the map, only
// while they are on or about to begin. The data: site/data/events.json, built by scripts/events.py from Stadt Wien's
// open data and the hand-kept data/events.json; one small file with the deploy, nothing else is asked for.
//
// When an event shows (Vienna's time, the page's clock nowMs):
//   live   open now: "bis 21:00" (after midnight "bis 02:00"), "seit 14:00" where no end is published, "bis 23. Dez."
//          for a run without hours
//   soon   opens within the hour: "ab 19:30"
//   later  its first opening within a day ("heute ab 21:00", "morgen ab 10:00"), or a later day of a market within
//          three hours of opening
// otherwise it is not on the map. Each kind has its own Lucide-style line-art blip (24-grid in 32x32, 6.4 px ink
// outline and 2.4 px coloured stroke, identical to iconSvg in site/app.js; Bogen "tiny vienna", page "Events",
// Runde 3), with a small dark pill under it from zoom 13; both drawn into one picture in the browser's own fonts, so
// every language's words show.

const TREE_PINE = {
  path: '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7z"/><path d="M12 22v-3"/>',
  col: "#7FE0B0",
};
const KIND_BLIP = {
  advent: TREE_PINE,
  markt: TREE_PINE,
  silvester: { path: '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/>', col: "#FFCC3D" },
  eis: { path: '<path d="m10 20-1.25-2.5L6 18"/><path d="M10 4 8.75 6.5 6 6"/><path d="m14 20 1.25-2.5L18 18"/><path d="m14 4 1.25 2.5L18 6"/><path d="m17 21-3-6h-4"/><path d="m17 3-3 6 1.5 3"/><path d="M2 12h6.5L10 9"/><path d="m20 10-1.5 2 1.5 2"/><path d="M22 12h-6.5L14 15"/><path d="m4 10 1.5 2L4 14"/><path d="m7 21 3-6-1.5-3"/><path d="m7 3 3 6h4"/>', col: "#7EDCFF" },
  ball: { path: '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>', col: "#FFCC3D" },
  lauf: { path: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>', col: "#FFFFFF" },
  floh: { path: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>', col: "#FF86B0" },
  fest: { path: '<path d="M3.5 21 14 3"/><path d="M20.5 21 10 3"/><path d="M15.5 21 12 15l-3.5 6"/><path d="M2 21h20"/>', col: "#FFB45E" },
};
// the card's kind line (German keys of the translation tables)
const KIND_LABEL = { advent: "Weihnachtsmarkt", markt: "Weihnachtsmarkt", silvester: "Silvester", eis: "Eislaufen", ball: "Ball", lauf: "Lauf", floh: "Flohmarkt", fest: "Festival" };
const GOLD = "#FFA23D", INK = "#0A121E", LIVE = "#7CE6A2", DIM = "#AEBBCD", FG = "#F5F8FC";
const SOON = 60, NEAR_OPEN = 180, FIRST = 24 * 60;
const FROM_ZOOM = 11.5, LABEL_ZOOM = 15.8;
const AT = [9.4, 46.3, 17.3, 49.1];

let C = null, data = null, loading = null, timer = 0, lastSig = "", shownNow = [];
const imgs = new Map();   // the pictures added to the map, by name

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  if (typeof document === "undefined") return;
  // (what is on changes with the clock: once a minute while the page is in view)
  timer = setInterval(() => { if (!document.hidden) update(); }, 60000);
  C.map.on("moveend", () => update());
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const inAustria = (b) => b[2] > AT[0] && b[0] < AT[2] && b[3] > AT[1] && b[1] < AT[3];

export function load() {
  return (loading ??= fetch(C.url).then((r) => (r.ok ? r.json() : null)).then((j) => { data = j && Array.isArray(j.e) ? j : { e: [] }; return data; })
    .catch(() => { loading = null; return null; }));
}

/* ---------- time, in Vienna ---------- */
const DAY = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
function vienna(ms) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const g = (t) => p.find((x) => x.type === t)?.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, wd: DAY[g("weekday")], min: +g("hour") * 60 + +g("minute") };
}
const addDays = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const weekday = (iso) => (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7;
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// one day's spans of an event: [[start, end, open]] in minutes from that day's midnight; open true where no end is
// published (it then counts as on until midnight). [] closed or outside its days
function spansOn(e, iso) {
  if (iso < e.f || iso > e.l) return [];
  if (!e.r) return [[0, 1440, false, true]];   // (no hours: the whole day; the fourth field says so)
  let got = [];
  const bit = 1 << weekday(iso);
  for (const [f, t, m, s] of e.r) if (f <= iso && iso <= t && m & bit) got = s;
  return got.map(([a, b]) => (b == null ? [a, 1440, true, false] : [a, b, false, false]));
}
// the event's windows around now, in minutes from today's midnight: yesterday's that reach past midnight, today's,
// tomorrow's and the day after's
function windows(e, today) {
  const out = [];
  for (const [n, shift] of [[-1, -1440], [0, 0], [1, 1440], [2, 2880]]) {
    const iso = addDays(today, n);
    for (const [a, b, open, allDay] of spansOn(e, iso)) out.push({ a: a + shift, b: b + shift, open, allDay, iso });
  }
  // (spans that meet run on: one window. A day without hours followed by the next is one run, too)
  out.sort((x, y) => x.a - y.a);
  const merged = [];
  for (const w of out) {
    const last = merged[merged.length - 1];
    if (last && w.a <= last.b) { if (w.b > last.b) { last.b = w.b; last.open = w.open; last.end = w.iso; } }
    else merged.push({ ...w, start: w.iso, end: w.iso });
  }
  return merged;
}
const fmtDate = (iso, opts = { day: "numeric", month: "short" }) => new Intl.DateTimeFormat(C.locale, { ...opts, timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));

// the event now: { st: "live" | "soon" | "later", label, status, closesAt, opensAt } or null when it is not shown
export function stateOf(e, ms = C.nowMs()) {
  const now = vienna(ms), m = now.min, ws = windows(e, now.date), t = C.tr;
  const cur = ws.find((w) => m >= w.a && m < w.b);
  if (cur) {
    let label, status;
    if (cur.allDay) {
      // (a run of whole days: until its last day, said as a date unless that is today)
      const last = e.l;
      label = last === now.date ? t("Heute") : t("bis {date}", { date: fmtDate(last) });
      status = t("Heute");
    } else if (cur.open) {
      label = t("seit {d}", { d: hm(((cur.a % 1440) + 1440) % 1440) });
      status = t("Jetzt offen");
    } else {
      label = t("bis {time}", { time: hm(cur.b) });
      status = cur.b - m <= SOON ? t("Schließt um {time}", { time: hm(cur.b) }) : t("Jetzt offen");
    }
    return { st: "live", label, status, soon: !cur.allDay && !cur.open && cur.b - m <= SOON };
  }
  const next = ws.find((w) => w.a > m);
  if (!next) return null;
  const wait = next.a - m, first = next.start === e.f, tomorrow = next.a >= 1440;
  // show every event that still opens today (e.g. checking Christmas markets in the early morning), plus first openings
  // within a day and anything opening within 3 hours
  if (!(wait <= SOON || (first && wait <= FIRST) || !tomorrow || wait <= NEAR_OPEN)) return null;
  const at = hm(((next.a % 1440) + 1440) % 1440);
  if (next.allDay) return { st: "later", label: tomorrow ? t("Morgen") : t("Heute"), status: tomorrow ? t("Morgen") : t("Heute") };
  if (wait <= SOON) return { st: "soon", label: t("ab {time}", { time: at }), status: t("Öffnet um {time}", { time: at }) };
  const said = tomorrow ? t("Morgen ab {time}", { time: at }) : t("Heute ab {time}", { time: at });
  return { st: "later", label: said, status: said };
}

/* ---------- the pictures ---------- */
function blipSvg(k, st) {
  const b = KIND_BLIP[k] || KIND_BLIP.fest;
  const col = st === "later" ? DIM : b.col;
  const ring = st === "soon"
    ? `<circle cx="16" cy="16" r="14.6" fill="none" stroke="${INK}" stroke-width="3.2" stroke-dasharray="3.2 2.8" stroke-linecap="round" opacity=".55"/><circle cx="16" cy="16" r="14.6" fill="none" stroke="${GOLD}" stroke-width="1.6" stroke-dasharray="3.2 2.8" stroke-linecap="round"/>`
    : "";
  const tf = st === "soon" ? "translate(6.64 6.64) scale(.78)" : "translate(4 4)";
  const g = (stroke, width) => `<g transform="${tf}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" color="${stroke}">${b.path}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">${ring}${g(INK, 6.4)}${g(col, 2.4)}</svg>`;
}
export const iconUrl = (k, st = "live") => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(blipSvg(k, st));
const pics = new Map();   // the diamonds as images, for the labelled pictures
function pic(k, st) {
  const key = k + st;
  if (!pics.has(key)) pics.set(key, new Promise((done) => { const i = new Image(64, 64); i.onload = () => done(i); i.onerror = () => done(null); i.src = iconUrl(k, st); }));
  return pics.get(key);
}
async function addIcon(name, k, st) {
  if (imgs.has(name) && C.map.hasImage(name)) return;
  const i = await pic(k, st);
  if (i && !C.map.hasImage(name)) C.map.addImage(name, i, { pixelRatio: 2 });
  imgs.set(name, true);
}
// the diamond with its label under it, one picture: drawn at twice the size, the text in the page's own font at the
// size the setting "Schriftgröße" asks for. The diamond sits in the middle, so the picture's middle is the place
const textScale = () => ({ l: 1.15, xl: 1.3 })[document.body.dataset.text] || 1;
async function labelled(name, k, st, text) {
  if (imgs.has(name) && C.map.hasImage(name)) return;
  const i = await pic(k, st);
  if (!i) return;
  const R = 2, s = textScale(), fs = Math.round(13 * s * R), pad = 6 * R, h = Math.round(18 * s * R);
  const cv = document.createElement("canvas"), g = cv.getContext("2d");
  const font = `700 ${fs}px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif`;
  g.font = font;
  const dot = st === "live" ? 11 * R : 0, tw = Math.ceil(g.measureText(text).width), pw = tw + pad * 2 + dot;
  const below = 32 * R / 2 + 2 * R + h, W = Math.max(64, pw + 4), H = Math.ceil(below * 2);
  cv.width = W; cv.height = H;
  g.drawImage(i, (W - 64) / 2, H / 2 - 32, 64, 64);
  const x0 = (W - pw) / 2, y0 = H / 2 + 32 + 2 * R;
  g.fillStyle = "rgba(9,15,26,.94)";
  g.beginPath(); g.roundRect ? g.roundRect(x0, y0, pw, h, 3 * R) : g.rect(x0, y0, pw, h); g.fill();
  g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = R; g.stroke();
  if (dot) { g.fillStyle = LIVE; g.beginPath(); g.arc(x0 + pad + 3.5 * R, y0 + h / 2, 3.5 * R, 0, Math.PI * 2); g.fill(); }
  g.font = font; g.textBaseline = "middle"; g.fillStyle = st === "soon" ? GOLD : st === "later" ? DIM : FG;
  g.fillText(text, x0 + pad + dot, y0 + h / 2 + R * 0.5);
  const img = g.getImageData(0, 0, W, H);
  if (!C.map.hasImage(name)) C.map.addImage(name, { width: W, height: H, data: new Uint8Array(img.data.buffer) }, { pixelRatio: R });
  imgs.set(name, true);
}

/* ---------- the layer ---------- */
function ensureLayers() {
  const map = C.map;
  if (map.getSource("events")) return;
  map.addSource("events", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  // place events below pois-1 (U-Bahn / S-Bahn / landmarks / museums) and above everyday POIs (pois-2, pois-3),
  // with collision enabled so event blips and their opening-time pills never stack over stations or other blips
  const common = { "icon-allow-overlap": false, "icon-ignore-placement": false, "icon-padding": 4, "symbol-sort-key": ["get", "o"] };
  const before = map.getLayer("pois-1") ? "pois-1" : map.getLayer("pois-0") ? "pois-0" : map.getLayer("sel-ring") ? "sel-ring" : map.getLayer("player-shadow") ? "player-shadow" : undefined;
  map.addLayer({ id: "events", type: "symbol", source: "events", minzoom: FROM_ZOOM, maxzoom: LABEL_ZOOM,
    layout: { ...common, "icon-image": ["get", "img"], "icon-size": ["interpolate", ["linear"], ["zoom"], FROM_ZOOM, 0.72, LABEL_ZOOM, 0.86] } }, before);
  map.addLayer({ id: "events-l", type: "symbol", source: "events", minzoom: LABEL_ZOOM,
    layout: { ...common, "icon-image": ["get", "imgl"], "icon-size": ["interpolate", ["linear"], ["zoom"], LABEL_ZOOM, 0.92, 17, 1] } }, before);
}
export const LAYERS = ["events", "events-l"];
// the diamond as a place blip's picture ("cat-ev-<kind>"), for the selected marker (app.js selMark)
export const selIcon = (k) => addIcon(`cat-ev-${k}`, k, "live");

// what is on now in the view's part of Austria, onto the map; how many are on today across the data goes to the
// legend (C.count)
export async function update() {
  if (!C) return;
  const map = C.map, on = C.on();
  if (!on) { setFeatures([], ""); C.count?.(null); return; }
  const b = map.getBounds(), view = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  if (!data && !(inAustria(view) && map.getZoom() >= 6)) return;
  await load();
  if (!data || !C.on()) return;
  const ms = C.nowMs(), list = [];
  for (const e of data.e) { const s = stateOf(e, ms); if (s) list.push([e, s]); }
  shownNow = list;
  C.count?.(list.length);
  if (!map.getStyle()) return;
  ensureLayers();
  const feats = [];
  for (const [e, s] of list) {
    const img = `ev-${e.k}-${s.st}`, imgl = `evl-${e.k}-${s.st}-${s.label}-${textScale()}`;
    await addIcon(img, e.k, s.st);
    await labelled(imgl, e.k, s.st, s.label);
    feats.push({ type: "Feature", geometry: { type: "Point", coordinates: e.p }, properties: { id: e.id, img, imgl, o: { live: 0, soon: 1, later: 2 }[s.st] } });
  }
  // (also as a place's blip name for the selected marker: "cat-ev-<kind>")
  for (const k of new Set(list.map(([e]) => e.k))) await addIcon(`cat-ev-${k}`, k, "live");
  setFeatures(feats, list.map(([e, s]) => e.id + s.st + s.label).join("|") + textScale());
}
function setFeatures(feats, sig) {
  if (sig === lastSig) return;
  lastSig = sig;
  C.map.getSource("events")?.setData({ type: "FeatureCollection", features: feats });
}
// the switch: shown or gone at once
export function apply() { lastSig = "-"; for (const id of LAYERS) if (C.map.getLayer(id)) C.map.setLayoutProperty(id, "visibility", C.on() ? "visible" : "none"); return update(); }
export const shown = () => shownNow;
export const byId = (id) => data?.e.find((e) => e.id === id) || null;
// an event by its name and place (a shared link names both)
export const at = (pos, name) => data?.e.find((e) => e.n === name && Math.abs(e.p[0] - pos[0]) < 3e-4 && Math.abs(e.p[1] - pos[1]) < 3e-4) || null;

// the event under a tap (a finger looks a little round it), null when none
export function hit(point, finger = false) {
  if (!C?.on() || !C.map.getLayer("events")) return null;
  const r = finger ? 16 : 4, box = [[point.x - r, point.y - r], [point.x + r, point.y + r]];
  const f = C.map.queryRenderedFeatures(box, { layers: LAYERS.filter((id) => C.map.getLayer(id)) })[0];
  return f ? byId(f.properties.id) : null;
}

/* ---------- the search: events by name while they show or begin within a week ---------- */
export function find(q, norm) {
  if (!data || !C.on()) return [];
  const n = norm(q);
  if (n.length < 3) return [];
  const ms = C.nowMs(), today = vienna(ms).date, week = addDays(today, 7), out = [];
  for (const e of data.e) {
    if (e.l < today || e.f > week) continue;
    const nn = (e.nn ??= norm(e.n));
    if (!nn.includes(n) && !norm(kindLabel(e)).startsWith(n)) continue;
    const s = stateOf(e, ms);
    out.push({ name: e.n, sub: [s ? s.label : dates(e), kindLabel(e)].join(", "), pos: e.p.slice(), icon: iconUrl(e.k, s?.st || "live"), ev: e.id, score: nn.startsWith(n) ? 0 : 1 });
  }
  return out.sort((a, b) => a.score - b.score).slice(0, 4);
}

/* ---------- the card ---------- */
function dates(e) {
  const y = (iso) => iso.slice(0, 4), thisYear = vienna(C.nowMs()).date.slice(0, 4);
  const full = { day: "numeric", month: "short", year: "numeric" };
  if (e.f === e.l) return fmtDate(e.f, y(e.f) === thisYear ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
  const same = y(e.f) === y(e.l);
  // (a range in any language: the two dates with a dash between, no word to translate)
  return `${fmtDate(e.f, same ? undefined : full)} – ${fmtDate(e.l, same && y(e.l) === thisYear ? undefined : full)}`;
}
function todayText(e) {
  const today = vienna(C.nowMs()).date, sp = spansOn(e, today);
  if (!sp.length) return C.tr("geschlossen");
  if (sp[0][3]) return C.tr("ganztags");
  return sp.map(([a, b, open]) => (open ? C.tr("ab {time}", { time: hm(a) }) : `${hm(a)}–${hm(b)}`)).join(", ");
}
export const kindLabel = (e) => C.tr(KIND_LABEL[e.k] || "Festival");
// fills the place card (app.js openEvent prepared it): status, today, dates, place, the source's own words for the
// hours, the description, the organiser's page and the source as the licence asks
export function showCard(e) {
  const $ = (id) => document.getElementById(id), t = C.tr, s = stateOf(e);
  $("cardIcon").src = iconUrl(e.k, s?.st || "live");
  $("cardName").textContent = e.n;
  $("cardKind").hidden = false; $("cardKind").textContent = kindLabel(e);
  const st = $("cardStatus");
  st.hidden = false;
  if (s) { st.textContent = s.status; st.dataset.open = s.st === "live" ? (s.soon ? "soon" : "true") : s.st === "soon" ? "soon" : "false"; }
  else { st.textContent = t("Jetzt geschlossen"); st.dataset.open = "false"; }
  const rows = [[t("Heute"), todayText(e), true], [t("Termine"), dates(e), false]];
  $("cardHours").hidden = false;
  $("cardHours").replaceChildren(...rows.flatMap(([k, v, today]) => [el("span", "h-days" + (today ? " is-today" : ""), k), el("span", "h-times" + (today ? " is-today" : ""), v)]));
  if (e.a) { $("cardAddr").hidden = false; $("cardAddr").textContent = e.a; }
  // (the source's own words for the hours, as it wrote them: German)
  if (e.t) { $("cardAccess").hidden = false; $("cardAccess").textContent = e.t; $("cardAccess").lang = "de"; }
  if (e.d) { $("cardCuisine").hidden = false; $("cardCuisine").textContent = e.d; $("cardCuisine").lang = "de"; }
  if (e.w && /^https?:\/\//.test(e.w)) { $("cardWeb").hidden = false; $("cardWeb").href = e.w; $("cardWeb").textContent = e.w.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""); }
  // the credit Stadt Wien's licence asks for, word for word (never translated); else the organiser's page as source
  const src = $("cardSrc");
  src.hidden = false;
  src.replaceChildren();
  if (e.g === "wien") { const c = el("span", "", data?.src?.wien || "Datenquelle: Stadt Wien – data.wien.gv.at"); c.lang = "de"; src.append(c, document.createElement("br"), t("Ohne Gewähr, es gilt die Seite des Veranstalters.")); }
  else src.textContent = t("Ohne Gewähr, es gilt die Seite des Veranstalters.");
}
// the rows of "In der Nähe": the events shown now within reach of a point
export function near(pos, reach) {
  const kx = 111320 * Math.cos((pos[1] * Math.PI) / 180), out = [];
  for (const [e, s] of shownNow) {
    const d = Math.hypot((e.p[0] - pos[0]) * kx, (e.p[1] - pos[1]) * 110540);
    if (d <= reach) out.push({ e, s, d });
  }
  return out.sort((a, b) => a.d - b.d);
}
