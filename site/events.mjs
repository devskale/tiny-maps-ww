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
// otherwise it is not on the map. Each kind has its own illustrated silhouette blip (24-grid in 32x32, thick ink
// outline like the map's custom blips; Bogen "tiny vienna", page "Events"), with a small dark pill under it from
// zoom 13; both drawn into one picture in the browser's own fonts, so every language's words show.

const CHRISTMAS_TREE = {
  outline: '<path d="M12 1.8 13.1 4.1 15.6 4.4 13.8 6.1 14.3 8.5 12 7.3 9.7 8.5 10.2 6.1 8.4 4.4 10.9 4.1Z"/><path d="M12 6.2 17.6 11.8H14.8L19.4 16.4H15.8L20.6 20.6H3.4L8.2 16.4H4.6L9.2 11.8H6.4Z"/><path d="M10.2 20.6H13.8V23H10.2Z"/>',
  live: '<path d="M10.2 20.4H13.8V23H10.2Z" fill="#9E5E2A" stroke="#9E5E2A" stroke-width="1.4" stroke-linejoin="round"/><path d="M12 6.2 17.6 11.8H14.8L19.4 16.4H15.8L20.6 20.6H3.4L8.2 16.4H4.6L9.2 11.8H6.4Z" fill="#2A9D54" stroke="#36BA66" stroke-width="1.4" stroke-linejoin="round"/><circle cx="9.6" cy="14.2" r="1.25" fill="#FF5A5F"/><circle cx="14.5" cy="15.2" r="1.2" fill="#FFD23F"/><circle cx="11.2" cy="18.3" r="1.25" fill="#FF5A5F"/><circle cx="15.6" cy="18.6" r="1.15" fill="#FFD23F"/><path d="M12 1.2 13.2 3.7 16 4.1 14 6 14.5 8.7 12 7.4 9.5 8.7 10 6 8 4.1 10.8 3.7Z" fill="#FFD23F" stroke="#FFA23D" stroke-width=".9" stroke-linejoin="round"/>',
  later: '<path d="M10.2 20.4H13.8V23H10.2Z" fill="#162234" stroke="#FFA23D" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 6.2 17.6 11.8H14.8L19.4 16.4H15.8L20.6 20.6H3.4L8.2 16.4H4.6L9.2 11.8H6.4Z" fill="#162234" stroke="#FFA23D" stroke-width="2" stroke-linejoin="round"/><path d="M12 1.5 13.1 3.8 15.6 4.1 13.8 5.9 14.2 8.4 12 7.2 9.8 8.4 10.2 5.9 8.4 4.1 10.9 3.8Z" fill="#FFA23D"/>',
};
const KIND_BLIP = {
  advent: CHRISTMAS_TREE,
  markt: CHRISTMAS_TREE,
  silvester: {
    outline: '<path d="M12 2.2v19.6M2.2 12h19.6M5.2 5.2l13.6 13.6M18.8 5.2 5.2 18.8"/><circle cx="12" cy="12" r="3"/>',
    live: '<path d="M5.4 5.4l13.2 13.2M18.6 5.4 5.4 18.6" fill="none" stroke="#FF4D8D" stroke-width="2.4" stroke-linecap="round"/><path d="M12 2.2v19.6M2.2 12h19.6" fill="none" stroke="#FFD23F" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="12" r="2.8" fill="#FFF4C2" stroke="#FFA23D" stroke-width="1.2"/><circle cx="12" cy="2.2" r="1.4" fill="#FFD23F"/><circle cx="21.8" cy="12" r="1.4" fill="#FFD23F"/><circle cx="12" cy="21.8" r="1.4" fill="#FFD23F"/><circle cx="2.2" cy="12" r="1.4" fill="#FFD23F"/><circle cx="5.2" cy="5.2" r="1.2" fill="#FF79AA"/><circle cx="18.8" cy="5.2" r="1.2" fill="#FF79AA"/><circle cx="18.8" cy="18.8" r="1.2" fill="#FF79AA"/><circle cx="5.2" cy="18.8" r="1.2" fill="#FF79AA"/>',
    later: '<path d="M12 2.4v19.2M2.4 12h19.2M5.4 5.4l13.2 13.2M18.6 5.4 5.4 18.6" fill="none" stroke="#FFA23D" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="2.6" fill="#162234" stroke="#FFA23D" stroke-width="1.8"/>',
  },
  eis: {
    outline: '<path d="M6.4 3.6h6v7.4c0 1.4 1.3 2 3.6 2.3 2.3.3 3.8 1.5 3.8 3.2v1.2H5.2v-4.2L6.4 3.6Z"/><path d="M8.4 17.7v2.8M16.4 17.7v2.8M3.8 20.5h15.6c1.6 0 2.5-.9 2.8-2.2"/>',
    live: '<path d="M8.4 17.4v3.1M16.4 17.4v3.1M3.8 20.5h15.6c1.6 0 2.5-.9 2.8-2.2" fill="none" stroke="#9BD8FF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.4 3.6h6v7.4c0 1.4 1.3 2 3.6 2.3 2.3.3 3.8 1.5 3.8 3.2v1.2H5.2v-4.2L6.4 3.6Z" fill="#EDF6FF" stroke="#7CCBFF" stroke-width="1.5" stroke-linejoin="round"/><path d="M6.3 5.2h6.1" fill="none" stroke="#45B4FF" stroke-width="2.2" stroke-linecap="round"/><path d="M12.2 8.2h2.2M12.4 10.6h2.2" fill="none" stroke="#45B4FF" stroke-width="1.5" stroke-linecap="round"/>',
    later: '<path d="M8.4 17.4v3.1M16.4 17.4v3.1M3.8 20.5h15.6c1.6 0 2.5-.9 2.8-2.2" fill="none" stroke="#FFA23D" stroke-width="2" stroke-linecap="round"/><path d="M6.4 3.6h6v7.4c0 1.4 1.3 2 3.6 2.3 2.3.3 3.8 1.5 3.8 3.2v1.2H5.2v-4.2L6.4 3.6Z" fill="#162234" stroke="#FFA23D" stroke-width="2" stroke-linejoin="round"/>',
  },
  ball: {
    outline: '<path d="M3.6 18.8 2.4 8.2 8.2 12.2 12 4.8 15.8 12.2 21.6 8.2 20.4 18.8Z"/><path d="M3.8 19.2h16.4"/>',
    live: '<path d="M3.6 18.8 2.4 8.2 8.2 12.2 12 4.8 15.8 12.2 21.6 8.2 20.4 18.8Z" fill="#FFD23F" stroke="#FFA23D" stroke-width="1.5" stroke-linejoin="round"/><rect x="3.8" y="16.2" width="16.4" height="3" rx="1" fill="#FFA23D"/><circle cx="12" cy="14.5" r="1.7" fill="#FF3D77"/><circle cx="12" cy="4.8" r="1.4" fill="#FFF3B0"/><circle cx="2.5" cy="8.2" r="1.2" fill="#FFF3B0"/><circle cx="21.5" cy="8.2" r="1.2" fill="#FFF3B0"/>',
    later: '<path d="M3.6 18.8 2.4 8.2 8.2 12.2 12 4.8 15.8 12.2 21.6 8.2 20.4 18.8Z" fill="#162234" stroke="#FFA23D" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="14.5" r="1.3" fill="#FFA23D"/>',
  },
  lauf: {
    outline: '<path d="M5.2 21.8 7.6 3.2"/><path d="M7.6 4.2c3.2-1.4 6.6 1.6 12 .2l-1.5 10c-5.4 1.4-8.8-1.6-12-.2Z"/>',
    live: '<path d="M7.6 4.2c3.2-1.4 6.6 1.6 12 .2l-1.5 10c-5.4 1.4-8.8-1.6-12-.2Z" fill="#F5F8FC" stroke="#F5F8FC" stroke-width="1.2" stroke-linejoin="round"/><path d="M7.5 4.4l3.8.2-.7 4.6-3.7-.2zM14.9 4.8l4.1-.2-.7 4.7-4 .2zM10.6 9.2l4 .3-.7 4.8-4-.3z" fill="#0A121E"/><path d="M5.2 21.8 7.6 3.2" fill="none" stroke="#FFA23D" stroke-width="2.4" stroke-linecap="round"/>',
    later: '<path d="M7.6 4.2c3.2-1.4 6.6 1.6 12 .2l-1.5 10c-5.4 1.4-8.8-1.6-12-.2Z" fill="#162234" stroke="#FFA23D" stroke-width="2" stroke-linejoin="round"/><path d="M5.2 21.8 7.6 3.2" fill="none" stroke="#FFA23D" stroke-width="2.4" stroke-linecap="round"/>',
  },
  floh: {
    outline: '<path d="M2.6 10.2 5.2 4.2h13.6l2.6 6Z"/><path d="M5 10.2v10.2M19 10.2v10.2M3.6 15.2h16.8v5.2H3.6Z"/>',
    live: '<path d="M5 10v10.2M19 10v10.2" fill="none" stroke="#D98B38" stroke-width="2.2" stroke-linecap="round"/><rect x="3.8" y="15.2" width="16.4" height="5.2" rx=".8" fill="#FFA23D" stroke="#D98B38" stroke-width="1.2"/><path d="M2.6 10.2 5.2 4.2h13.6l2.6 6Z" fill="#FF6647" stroke="#FF6647" stroke-width="1.2" stroke-linejoin="round"/><path d="M8.8 4.2 7.8 10.2h3.4l.4-6zM15.2 4.2l1 6h-3.4l-.4-6z" fill="#FFF3D6"/>',
    later: '<path d="M5 10v10.2M19 10v10.2" fill="none" stroke="#FFA23D" stroke-width="2" stroke-linecap="round"/><rect x="3.8" y="15.2" width="16.4" height="5.2" rx=".8" fill="#162234" stroke="#FFA23D" stroke-width="1.8"/><path d="M2.6 10.2 5.2 4.2h13.6l2.6 6Z" fill="#162234" stroke="#FFA23D" stroke-width="2" stroke-linejoin="round"/>',
  },
  fest: {
    outline: '<path d="M12 2.2v4.6M12 2.4l5.2 1.8L12 6"/><path d="M12 6.8 20.6 12.6H3.4Z"/><path d="M4.8 12.6v8.2h14.4v-8.2Z"/>',
    live: '<path d="M12 2.2v4.8" fill="none" stroke="#FFD23F" stroke-width="1.8" stroke-linecap="round"/><path d="M12 2.3l5.4 1.8L12 5.9Z" fill="#FF4D79" stroke="#FF4D79" stroke-width=".8" stroke-linejoin="round"/><path d="M4.8 12.4h14.4v8.4H4.8Z" fill="#FFA23D" stroke="#FFA23D" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 6.6 20.6 12.6H3.4Z" fill="#FFD23F" stroke="#FFA23D" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 6.6 15.2 12.6H8.8Z" fill="#FF5A5F"/><path d="M9.6 20.8v-4.8a2.4 2.4 0 0 1 4.8 0v4.8Z" fill="#0A121E"/>',
    later: '<path d="M12 2.4v4.4M12 2.4l5 1.7L12 5.8Z" fill="#FFA23D" stroke="#FFA23D" stroke-width="1.2" stroke-linejoin="round"/><path d="M4.8 12.4h14.4v8.4H4.8Z" fill="#162234" stroke="#FFA23D" stroke-width="2" stroke-linejoin="round"/><path d="M12 6.6 20.6 12.6H3.4Z" fill="#162234" stroke="#FFA23D" stroke-width="2" stroke-linejoin="round"/>',
  },
};
// the card's kind line (German keys of the translation tables)
const KIND_LABEL = { advent: "Weihnachtsmarkt", markt: "Weihnachtsmarkt", silvester: "Silvester", eis: "Eislaufen", ball: "Ball", lauf: "Lauf", floh: "Flohmarkt", fest: "Festival" };
const GOLD = "#FFA23D", INK = "#0A121E", LIVE = "#7CE6A2", DIM = "#AEBBCD", FG = "#F5F8FC";
const SOON = 60, NEAR_OPEN = 180, FIRST = 24 * 60;
const FROM_ZOOM = 11, LABEL_ZOOM = 13;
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
  const wait = next.a - m, first = next.start === e.f;
  if (!(wait <= SOON || (first && wait <= FIRST) || wait <= NEAR_OPEN)) return null;
  const at = hm(((next.a % 1440) + 1440) % 1440), tomorrow = next.a >= 1440;
  if (next.allDay) return { st: "later", label: tomorrow ? t("Morgen") : t("Heute"), status: tomorrow ? t("Morgen") : t("Heute") };
  if (wait <= SOON) return { st: "soon", label: t("ab {time}", { time: at }), status: t("Öffnet um {time}", { time: at }) };
  const said = tomorrow ? t("Morgen ab {time}", { time: at }) : t("Heute ab {time}", { time: at });
  return { st: "later", label: said, status: said };
}

/* ---------- the pictures ---------- */
function blipSvg(k, st) {
  const b = KIND_BLIP[k] || KIND_BLIP.fest;
  const ring = st === "soon"
    ? `<circle cx="16" cy="16" r="14.6" fill="none" stroke="${INK}" stroke-width="3.4" stroke-dasharray="3.2 2.8" stroke-linecap="round" opacity=".55"/><circle cx="16" cy="16" r="14.6" fill="none" stroke="${GOLD}" stroke-width="1.8" stroke-dasharray="3.2 2.8" stroke-linecap="round"/>`
    : "";
  const tf = st === "soon" ? "translate(6.64 6.64) scale(.78)" : "translate(4 4)";
  const outline = `<g transform="${tf}" fill="none" stroke="${INK}" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round">${b.outline}</g>`;
  const inner = `<g transform="${tf}">${st === "later" ? b.later : b.live}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">${ring}${outline}${inner}</svg>`;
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
  const common = { "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "o"] };
  // (over the place blips without pushing any away: there are few, and each is there for a while only)
  const before = map.getLayer("sel-ring") ? "sel-ring" : map.getLayer("player-shadow") ? "player-shadow" : undefined;
  map.addLayer({ id: "events", type: "symbol", source: "events", minzoom: FROM_ZOOM, maxzoom: LABEL_ZOOM,
    layout: { ...common, "icon-image": ["get", "img"], "icon-size": ["interpolate", ["linear"], ["zoom"], FROM_ZOOM, 0.72, LABEL_ZOOM, 0.86] } }, before);
  map.addLayer({ id: "events-l", type: "symbol", source: "events", minzoom: LABEL_ZOOM,
    layout: { ...common, "icon-image": ["get", "imgl"], "icon-size": ["interpolate", ["linear"], ["zoom"], LABEL_ZOOM, 0.92, 16, 1] } }, before);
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
