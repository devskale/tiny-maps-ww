// Austria's live data on the map (docs/live-at.md, Bogen "tiny vienna", page "Live-Daten Österreich"):
// - GeoSphere Austria's official weather warnings: the areas warned now, faint in the warning's colour (yellow,
//   orange, red); a pill at the top while the middle of the view lies in one, its sheet with every warning there,
//   now and to come; and a line in the route planner when a route crosses a warning before it arrives.
// - eHYD's river gauges: a dot per gauge in eHYD's classes, the raised and flood ones from far out, the rest close
//   up; a tap opens its sheet (level or discharge, class and trend, the time read, the Land's own page).
// Both come from our API (worker.js /api/warnungen and /api/pegel, one answer for every map, 10 and 15 minutes old at
// most); the page never asks GeoSphere or eHYD itself. Loaded only when the view reaches Austria and a switch is on.

const COLOURS = { 1: "#F2C230", 2: "#F28A1E", 3: "#E5352B" };
const TYPES = ["", "Sturm", "Regen", "Schnee", "Glatteis", "Gewitter", "Hitze", "Kälte"];
const LEVELS = ["", "Gelb", "Orange", "Rot"];
// eHYD's classes (the hundreds of its status code) and the colours here: low and mean water calm, raised blue, the
// three flood stages as the warnings' yellow, orange and red
const CLASS = { 1: ["Niederwasser", "#7FD6E2"], 2: ["Mittelwasser", "#5B8FE8"], 3: ["Erhöhte Wasserführung", "#2F62F5"],
  4: ["Hochwasser Stufe {n}", COLOURS[1]], 5: ["Hochwasser Stufe {n}", COLOURS[2]], 6: ["Hochwasser Stufe {n}", COLOURS[3]], 9: ["Keine aktuellen Daten", "#8C97A8"] };
const TRENDS = ["gleichbleibend", "steigend", "fallend"];
const GEOSPHERE = "https://data.hub.geosphere.at", WARN_PAGE = "https://warnungen.zamg.at/", EHYD = "https://ehyd.gv.at";
const AT = [9.4, 46.3, 17.3, 49.1];
const TRIANGLE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5 18 17H2z" fill="currentColor" stroke="#0A121E" stroke-width="1.4" stroke-linejoin="round"/><path d="M10 7.6v4.6" stroke="#0A121E" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="14.6" r="1.1" fill="#0A121E"/></svg>';
const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>';

let C = null;                 // the page's helpers (setup)
let warn = null;              // { t, w: [[type, level, start, end, polygons]] } with a box per warning (prepared)
let gauges = null;            // the rows of /api/pegel
let pill = null, sheet = null, sheetFor = null;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const nowS = () => (C.nowMs ? C.nowMs() : Date.now()) / 1000;

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  if (typeof document === "undefined") return;
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css }));
  // (what holds now changes with the clock, not only with a new answer)
  setInterval(() => { if (!document.hidden) { drawWarn(); updatePill(); } }, 60000);
}

const inAustria = (b) => b[2] > AT[0] && b[0] < AT[2] && b[3] > AT[1] && b[1] < AT[3];
// the view: asked again only when the answers here are older than the server's (the api's memo keeps them that long)
// (the map's sources set again only when an answer is new: a move only checks the pill and the footer's credits)
let gaugeSig = "";
export async function update() {
  const map = C.map, b = map.getBounds(), view = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  const near = inAustria(view) && map.getZoom() >= 5;
  let newWarn = false, newGauges = false;
  if (C.warnOn() && near) {
    const j = await C.json("/api/warnungen", 600000);
    if (j && Array.isArray(j.w) && j.t !== warn?.t) { warn = { t: j.t, w: j.w.map(prepare) }; newWarn = true; }
  }
  if (C.gaugeOn() && near && map.getZoom() >= 6.5) {
    const j = await C.json("/api/pegel", 900000);
    const sig = Array.isArray(j) ? j.length + ":" + j.map((g) => `${g[7]}${g[8]}`).join() : "";
    if (sig && sig !== gaugeSig) { gauges = j; gaugeSig = sig; newGauges = true; }
  }
  if (newWarn) drawWarn();
  if (newGauges) drawGauges(); else gaugeCredit();
  updatePill();
}
// a switch changed: what it shows goes or comes at once
export function apply() { drawWarn(); drawGauges(); updatePill(); if (!C.warnOn()) closeSheet("warn"); if (!C.gaugeOn()) closeSheet("gauge"); return update(); }

/* ---------- warnings ---------- */
function prepare([type, level, start, end, polys]) {
  let w = 180, s = 90, e = -180, n = -90;
  for (const poly of polys) for (const [x, y] of poly[0]) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  return { type, level, start, end, polys, box: [w, s, e, n] };
}
function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const covers = (w, p) => p[0] >= w.box[0] && p[0] <= w.box[2] && p[1] >= w.box[1] && p[1] <= w.box[3]
  && w.polys.some((poly) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h)));
const holds = (w, t) => w.start <= t && t < w.end;
// the warnings at a point: those holding now first, the strongest first, then those to come
export function warningsAt(p) {
  if (!warn || !C.warnOn()) return [];
  const t = nowS();
  return warn.w.filter((w) => w.end > t && covers(w, p)).sort((a, b) => holds(b, t) - holds(a, t) || b.level - a.level || a.start - b.start);
}
// the layers: below the map's labels and blips, the fill fading close up (the outline stays)
function warnLayers() {
  const map = C.map;
  if (map.getSource("at-warn")) return;
  map.addSource("at-warn", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const before = map.getStyle().layers.find((l) => l.type === "symbol" || l.type === "fill-extrusion")?.id;
  const colour = ["match", ["get", "l"], 3, COLOURS[3], 2, COLOURS[2], COLOURS[1]];
  map.addLayer({ id: "at-warn-fill", type: "fill", source: "at-warn",
    paint: { "fill-color": colour, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, ["match", ["get", "l"], 3, 0.3, 2, 0.24, 0.18], 12, 0.1, 15, 0.04] } }, before);
  map.addLayer({ id: "at-warn-line", type: "line", source: "at-warn", layout: { "line-join": "round" },
    paint: { "line-color": colour, "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1.2, 12, 2.4] } }, before);
}
function drawWarn() {
  const map = C?.map;
  if (!map || (!warn && !map.getSource("at-warn"))) return;
  warnLayers();
  const t = nowS(), on = C.warnOn();
  // (the weaker under the stronger: red drawn last)
  const now = on && warn ? warn.w.filter((w) => holds(w, t)).sort((a, b) => a.level - b.level) : [];
  map.getSource("at-warn").setData({ type: "FeatureCollection", features: now.map((w) => ({ type: "Feature",
    geometry: { type: "MultiPolygon", coordinates: w.polys }, properties: { l: w.level, k: w.type } })) });
  C.credit?.("warn", now.length > 0);
}
const fmtTime = (s) => new Intl.DateTimeFormat(C.locale, { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" }).format(s * 1000).replace(/\.,/g, ",");
const what = (w) => `${C.tr(LEVELS[w.level])}, ${C.tr(TYPES[w.type])}`;

// the pill: while the middle of the view lies in a warning that holds now (not while navigating: the route's line says it)
function updatePill() {
  if (!C) return;
  const map = C.map, c = map.getCenter(), here = warningsAt([c.lng, c.lat]).filter((w) => holds(w, nowS()));
  if (!here.length || C.navOn() || map.getZoom() < 6) { if (pill) pill.hidden = true; return; }
  if (!pill) {
    pill = el("button", "warn-pill"); pill.type = "button";
    pill.addEventListener("click", () => { const m = C.map.getCenter(); openWarn([m.lng, m.lat]); });
    C.app.append(pill);
  }
  const w = here[0];
  pill.style.setProperty("--warn", COLOURS[w.level]);
  pill.innerHTML = TRIANGLE;
  pill.append(el("span", "", `${C.tr(LEVELS[w.level])}: ${C.tr(TYPES[w.type])}`));
  pill.setAttribute("aria-label", `${C.tr("Unwetterwarnung")}: ${what(w)}`);
  pill.hidden = false;
}

function makeSheetEl(kind, titleId) {
  if (!sheet) {
    sheet = el("section", "at-sheet sheet sheet-grip"); sheet.id = "atSheet";
    sheet.setAttribute("role", "dialog");
    sheet.hidden = true;
    document.body.append(sheet);
    if (C.makeSheet) C.makeSheet(sheet, { rank: 2, close: () => closeSheet() });
    else addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) closeSheet(); });
  }
  sheetFor = kind;
  sheet.setAttribute("aria-labelledby", titleId);
  return sheet;
}
function head(label, title, titleId) {
  const h = el("header", "at-head sheet-head"), box = el("div"), h2 = el("h2", "", title);
  h2.id = titleId;
  if (label) box.append(el("span", "at-label", label));
  box.append(h2);
  const close = el("button", "at-close"); close.type = "button"; close.innerHTML = CLOSE;
  close.setAttribute("aria-label", C.tr("Schließen")); close.title = C.tr("Schließen");
  close.addEventListener("click", () => closeSheet());
  h.append(box, close);
  return h;
}
function link(text, href) {
  if (typeof href !== "string" || !/^https?:\/\//i.test(href)) return el("span", "", text);
  const a = el("a", "", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a;
}
export function closeSheet(kind) { if (sheet && (!kind || sheetFor === kind)) { sheet.hidden = true; sheetFor = null; } }

export function openWarn(p) {
  const list = warningsAt(p);
  if (!list.length) return false;
  C.cardOff?.();
  const s = makeSheetEl("warn", "atWarnTitle"), t = nowS();
  const rows = el("ul", "at-warn-list");
  for (const w of list) {
    const li = el("li", "at-warn" + (holds(w, t) ? "" : " is-later"));
    li.style.setProperty("--warn", COLOURS[w.level]);
    const chip = el("span", "at-chip", C.tr(LEVELS[w.level]));
    const text = el("span", "at-warn-text");
    text.append(el("b", "", C.tr(TYPES[w.type])), el("span", "", holds(w, t) ? C.tr("bis {time}", { time: fmtTime(w.end) })
      : `${C.tr("ab {time}", { time: fmtTime(w.start) })}, ${C.tr("bis {time}", { time: fmtTime(w.end) })}`));
    li.append(chip, text);
    rows.append(li);
  }
  const more = el("p", "at-links");
  more.append(link(C.tr("Details"), WARN_PAGE));
  const credit = el("p", "at-credit", "Datenquelle: GeoSphere Austria - ");
  credit.append(link(GEOSPHERE, GEOSPHERE));
  s.replaceChildren(head(null, C.tr("Unwetterwarnung"), "atWarnTitle"), rows, more, credit);
  s.hidden = false;
  return true;
}

// the warnings a route meets: any warning holding at some time between now and its arrival, whose area a point of the
// route (every 500 m) lies in. The strongest first
export function onRoute(line, seconds) {
  if (!warn || !C.warnOn() || !line?.length) return [];
  const t = nowS(), until = t + Math.max(0, seconds || 0);
  const live = warn.w.filter((w) => w.start <= until && w.end > t);
  if (!live.length) return [];
  let w0 = 180, s0 = 90, e0 = -180, n0 = -90;
  for (const [x, y] of line) { if (x < w0) w0 = x; if (x > e0) e0 = x; if (y < s0) s0 = y; if (y > n0) n0 = y; }
  const near = live.filter((w) => w.box[0] <= e0 && w.box[2] >= w0 && w.box[1] <= n0 && w.box[3] >= s0);
  if (!near.length) return [];
  const kx = 111320 * Math.cos((((s0 + n0) / 2) * Math.PI) / 180), pts = [line[0]];
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    run += Math.hypot((line[i][0] - line[i - 1][0]) * kx, (line[i][1] - line[i - 1][1]) * 110540);
    if (run >= 500 || i === line.length - 1) { pts.push(line[i]); run = 0; }
  }
  return near.filter((w) => pts.some((p) => covers(w, p))).sort((a, b) => b.level - a.level || a.start - b.start);
}
// the line in the route planner, after the route's length and time (as the roadworks' line): the strongest warning
export function routeNote(route, after) {
  document.getElementById("tripWarn")?.remove();
  if (!route || !after) return;
  const hits = onRoute(route.line, route.seconds);
  if (!hits.length) return;
  const w = hits[0], b = el("button", "trip-warn");
  b.type = "button"; b.id = "tripWarn";
  b.style.setProperty("--warn", COLOURS[w.level]);
  b.innerHTML = TRIANGLE;
  b.append(el("span", "", C.tr("Unwetterwarnung auf dem Weg: {what}", { what: what(w) })));
  // (its sheet for the first point of the route inside it)
  b.addEventListener("click", () => { const p = route.line.find((q) => covers(w, q)); if (p) openWarn(p); });
  after.after(b);
}

/* ---------- river gauges ---------- */
const classOf = (code) => (CLASS[Math.floor(code / 100)] ? Math.floor(code / 100) : 9);
function gaugeLayers() {
  const map = C.map;
  if (map.getSource("at-pegel")) return;
  map.addSource("at-pegel", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const before = map.getStyle().layers.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id;
  const colour = ["match", ["get", "c"], ...Object.entries(CLASS).flatMap(([k, [, c]]) => [+k, c]), "#8C97A8"];
  // (a flood stage: a soft ring round its dot, so it is found from far out)
  map.addLayer({ id: "at-pegel-ring", type: "circle", source: "at-pegel", filter: [">=", ["get", "c"], 4],
    paint: { "circle-color": colour, "circle-opacity": 0.28, "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 9, 12, 14] } }, before);
  map.addLayer({ id: "at-pegel-hi", type: "circle", source: "at-pegel", filter: ["all", [">=", ["get", "c"], 3], ["<=", ["get", "c"], 6]],
    paint: { "circle-color": colour, "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 4.5, 12, 7], "circle-stroke-color": "#0A121E", "circle-stroke-width": 2 } }, before);
  map.addLayer({ id: "at-pegel-lo", type: "circle", source: "at-pegel", minzoom: 10.5, filter: ["any", ["<", ["get", "c"], 3], [">", ["get", "c"], 6]],
    paint: { "circle-color": colour, "circle-radius": ["interpolate", ["linear"], ["zoom"], 10.5, 3.5, 14, 6], "circle-stroke-color": "#0A121E", "circle-stroke-width": 1.6,
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], 10.5, 0, 11, 1], "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 10.5, 0, 11, 1] } }, before);
}
function drawGauges() {
  const map = C?.map;
  if (!map || (!gauges && !map.getSource("at-pegel"))) return;
  gaugeLayers();
  const on = C.gaugeOn() && gauges;
  map.getSource("at-pegel").setData({ type: "FeatureCollection", features: on ? gauges.map((g, i) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [g[0], g[1]] }, properties: { i, c: classOf(g[7]) } })) : [] });
  gaugeCredit();
}
// the footer's eHYD credit: while a dot is drawn in the view
function gaugeCredit() {
  const map = C?.map;
  if (!map) return;
  const on = C.gaugeOn() && gauges, b = map.getBounds();
  C.credit?.("pegel", !!on && (map.getZoom() >= 10.5 ? gauges.some((g) => b.contains([g[0], g[1]])) : gauges.some((g) => classOf(g[7]) >= 3 && classOf(g[7]) <= 6 && b.contains([g[0], g[1]]))));
}
// a tap: a gauge's dot under it (a little round it for a finger) opens its sheet. exact: only right on the dot (the
// page asks that before the blips, so a dot beside a station's blip can be tapped; the finger's wider reach after them)
export function hit(point, touch, exact) {
  const map = C?.map;
  if (!gauges || !C.gaugeOn() || !map?.getLayer("at-pegel-hi")) return false;
  const r = exact ? 5 : touch ? 14 : 8, layers = ["at-pegel-hi", "at-pegel-lo"].filter((id) => map.getLayer(id));
  const f = map.queryRenderedFeatures([[point.x - r, point.y - r], [point.x + r, point.y + r]], { layers })[0];
  const g = f && gauges[f.properties.i];
  if (!g) return false;
  openGauge(g);
  return true;
}
const fmtNum = (v) => new Intl.NumberFormat(C.locale, { maximumFractionDigits: v >= 100 ? 0 : v >= 10 ? 1 : 2 }).format(v);
export function openGauge([lon, lat, name, river, value, unit, param, code, at, service, page]) {
  C.cardOff?.();
  const s = makeSheetEl("gauge", "atGaugeTitle"), k = classOf(code), [label, colour] = CLASS[k];
  const state = el("div", "at-state");
  state.style.setProperty("--class", colour);
  const word = C.tr(label, { n: k - 3 });
  const trend = k >= 3 && k <= 6 ? TRENDS[Math.floor(code / 10) % 10] : null;
  state.append(el("span", "at-dot"), el("b", "", trend ? `${word}, ${C.tr(trend)}` : word));
  const body = [state];
  if (value != null) {
    const v = el("p", "at-value");
    v.append(el("span", "", C.tr(param === "W" ? "Wasserstand" : "Abfluss")), el("b", "", `${fmtNum(value)} ${unit}`.trim()));
    if (at) v.append(el("span", "at-when", C.tr("Stand {t}", { t: new Intl.DateTimeFormat(C.locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" }).format(at * 1000) })));
    body.push(v);
  }
  if (typeof page === "string" && /^https?:\/\//i.test(page)) { const p = el("p", "at-links"); p.append(link(C.tr("Mehr dazu"), page)); if (service) p.append(el("span", "", service)); body.push(p); }
  const credit = el("p", "at-credit", "Datenquelle: ");
  credit.append(link("ehyd.gv.at", EHYD));
  s.replaceChildren(head([C.tr("Pegel"), river].filter(Boolean).join(" · "), name, "atGaugeTitle"), ...body, credit);
  s.hidden = false;
  C.map.easeTo({ center: [lon, lat], duration: C.still?.() ? 0 : 500 });
}

// (for a check in the browser: the parts that need no map)
export const _test = { prepare, covers, classOf, set: (w, g) => { warn = w ? { t: w.t, w: w.w.map(prepare) } : warn; gauges = g ?? gauges; } };
