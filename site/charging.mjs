// Charging stations (docs/charging.md): the plugs and the live status in a charger's card, "free charger nearby" in
// the route planner and during navigation (as a stop or the new destination), a warning on the way when the chosen
// one fills up, and a coloured status dot on the charger blips. Loaded only when one of these is used.
//
// The stations come from OpenStreetMap (site/data/at/laden.json, scripts/charging.py). The live status comes from
// E-Control's Ladestellenverzeichnis through our relay (relay/charge.mjs, charge.nenaj.at) at ctx.live: the status and
// the ad-hoc price exactly as E-Control gives them, always with E-Control's logo as a link, "Datenquelle: E-Control"
// and their two disclaimers right beside them (their terms, section 3). While there is no relay (ctx.live empty)
// nothing is asked anywhere and every status says plainly that it is unknown; while it is down, the same, and it is
// asked again only after a minute.

const STALE = 15 * 60e3;     // a reading older than this counts as unknown
const EVERY = 60e3;          // a card, the chosen charger on the way, the blips: asked again at most once a minute
const KX = 111320 * Math.cos(47.8 * Math.PI / 180), KY = 110540;
const PLUGS = ["type2", "ccs", "chademo"];
const POWERS = [0, 11, 22, 50, 150];
const ECONTROL = "https://www.e-control.at/";
// (E-Control's liability text, word for word as their terms require it, in German on every language's page)
const LIABILITY = "Die Dateneingaben der angegebenen Standorte und Informationen werden ausschließlich durch die Betreiber der Ladepunkte direkt und selbst vorgenommen. Diese Betreiber haben die Möglichkeit, die Informationen tagesaktuell zu halten. Für die Richtigkeit, Vollständigkeit und Aktualität der von den Betreibern selbst vorgenommenen Angaben kann keine Haftung übernommen werden. Für Schäden, die sich aus fehlerhaften Inhalten oder Handlungen ergeben, welche im Vertrauen auf die Richtigkeit des Inhaltes gemacht wurden, übernimmt die E-Control keine Haftung";
const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>';

let C = null;                // the page's helpers (setup)
let rows = null;             // promise of every station
const byPos = new Map();     // "lon,lat" -> stations there
const byEvse = new Map();    // EVSE id -> station
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const d2 = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  if (typeof document === "undefined") return;   // (scripts/test_charge.mjs: the matching and the questions without a page)
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css }));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (card.st) refreshCard(); if (watch.st) checkWatch(); } });
}

// (for scripts/test_charge.mjs: one of the module's own stations by its OSM id)
export const _station = async (osm) => (await stations()).find((st) => st.osm === osm);
// a row of laden.json as a station
export const stationOf = ([lon, lat, name, op, addr, points, sockets, evse, osm, flag]) => ({ pos: [lon, lat], name, op, addr, points, sockets, evse: evse ? evse.split(";") : [], osm, flag });
let matcher = null;
function stations() {
  rows ??= fetch(C.data).then((r) => r.json()).then(({ s }) => {
    const list = s.map((row) => {
      const st = stationOf(row);
      const k = st.pos[0] + "," + st.pos[1];
      (byPos.get(k) || byPos.set(k, []).get(k)).push(st);
      for (const id of st.evse) byEvse.set(id, st);
      return st;
    });
    matcher = makeMatcher(list);
    return list;
  }).catch(() => { rows = null; return []; });
  return rows;
}

/* ---------- matching E-Control's stations to ours by position (docs/charging.md) ----------
   E-Control gives the status per EVSE id, and only about a quarter of our stations (OpenStreetMap, Stadt Wien) know
   theirs. The relay therefore also says where each E-Control station is, with its name, operator and address as given
   ("st"), and the map matches them here, at runtime and for this view only (nothing of E-Control's is ever written into
   a file of ours, their terms, section 7):
   - a point whose EVSE id one of our stations carries (or starts with it and "*") belongs to that station;
   - every other E-Control station (its points at one place) goes to the nearest of ours within 40 m, 50 m when the
     operator or name agrees (that also counts 15 m nearer), 25 m when both name an operator and they disagree; a
     station of ours whose own EVSE ids name another operator (AT*VNA against AT*SMA) is never taken; one that already
     holds points of the same E-Control station by id counts 30 m nearer; bike-only ones are skipped.
   So an E-Control point belongs to one station of ours at most, several E-Control stations at one site (OSM maps one)
   add up on it, and of several of ours at one E-Control station (OSM maps each column) the nearest gets it. The result
   does not depend on which question brought the station (card, list or view): the map holds all its stations. */
const NOISE = new Set(["gmbh", "mbh", "gesmbh", "ges", "und", "the", "energie", "energy", "austria", "osterreich", "oesterreich", "mobility", "emobility",
  "charging", "charge", "ladestation", "ladestationen", "laden", "ladepunkt", "strom", "power", "service", "services", "netz", "gruppe", "group", "holding",
  "station", "stations", "elektro", "electric", "plus", "ltd", "parkplatz", "parking", "garage", "tiefgarage"]);
const words = (...xs) => new Set(xs.join(" ").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !NOISE.has(w)));
const meets = (a, b) => { for (const w of a) if (b.has(w)) return true; return false; };
// the operator's part of an EVSE id: "AT*VNA" of "AT*VNA*E1120570008"
const evseOp = (id) => id.split("*").slice(0, 2).join("*").toUpperCase();
export function makeMatcher(list) {
  const grid = new Map(), ownId = new Map();
  const gk = (x, y) => x + "," + y;
  for (const st of list) {
    const k = gk(Math.floor(st.pos[0] * 500), Math.floor(st.pos[1] * 500));
    (grid.get(k) || grid.set(k, []).get(k)).push(st);
    for (const id of st.evse) ownId.set(id.toUpperCase(), st);
  }
  // the station of ours that carries this id, or a station-level id it starts with
  function owner(id) {
    const parts = id.toUpperCase().split("*");
    for (let n = parts.length; n >= 3; n--) { const st = ownId.get(parts.slice(0, n).join("*")); if (st) return st; }
    return null;
  }
  function near(pos) {
    const out = [], cx = Math.floor(pos[0] * 500), cy = Math.floor(pos[1] * 500);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const st of grid.get(gk(cx + dx, cy + dy)) || []) out.push(st);
    return out;
  }
  // one E-Control station at one place, [lon, lat, name, operator, address, ids]: { st (ours or null), ids (its points
  // that are not ours by id), d (metres), how ("id", "pos") }
  function match(g) {
    const [lon, lat, name, op, , ids] = g, pos = [lon, lat];
    const byId = new Set(ids.map(owner).filter(Boolean));
    const rest = ids.filter((id) => !owner(id));
    if (!rest.length) return { st: null, ids: [], d: 0, how: "id" };
    const theirs = words(op, name), theirOp = words(op), ops = new Set(rest.map(evseOp));
    let best = null, bestScore = Infinity, bestD = 0;
    for (const st of near(pos)) {
      if (st.flag === "b") continue;
      const d = d2(st.pos, pos);
      if (d > 80) continue;
      // (its own ids name another operator: another station beside this one)
      if (!byId.has(st) && st.evse.length && !st.evse.some((id) => ops.has(evseOp(id)))) continue;
      const ours = words(st.op, st.name);
      const agree = meets(ours, theirs), clash = !agree && theirOp.size && words(st.op).size && !meets(words(st.op), theirOp);
      const r = byId.has(st) ? 80 : agree ? 50 : clash ? 25 : 40;
      if (d > r) continue;
      const score = d - (agree ? 15 : 0) - (byId.has(st) ? 30 : 0) + (st.flag ? 10 : 0);
      if (score < bestScore) { best = st; bestScore = score; bestD = d; }
    }
    return { st: best, ids: rest, d: bestD, how: "pos" };
  }
  return { match, owner };
}
// what the matching found so far: E-Control station (its ids) -> the result; stations of ours get the ids in st.ex and
// E-Control's name, operator and address in st.ec; E-Control stations without one of ours are kept apart (only)
const matched = new Map(), only = new Map(), idTo = new Map();
// (for the card's details only, not for the matching: every point id -> the E-Control station it was last named with,
// matched by id or by position, so the points show grouped per E-Control station)
const ecOf = new Map();
export const _assign = (groups) => assign(groups);   // (for scripts/test_charge.mjs)
function assign(groups) {
  if (!matcher || !Array.isArray(groups)) return;
  for (const g of groups) {
    if (!Array.isArray(g) || g.length < 6 || !Array.isArray(g[5]) || !Number.isFinite(g[0]) || !Number.isFinite(g[1])) continue;
    for (const id of g[5]) if (typeof id === "string") ecOf.set(id, g);
    const key = [...g[5]].sort().join(",");
    if (matched.has(key)) { const o = only.get(key); if (o) o.g = g; continue; }
    const m = matcher.match(g);
    matched.set(key, m);
    // (a point already given to a station stays there: the same E-Control station seen in part, cut by a view's edge
    // or the 60 m of a question by place, comes back under another key and must not land on a second station)
    const ids = m.ids.filter((id) => !idTo.has(id));
    if (!ids.length) continue;
    if (m.st) {
      m.st.ex ??= new Set();
      for (const id of ids) { m.st.ex.add(id); idTo.set(id, m.st); }
      m.st.ec ??= [];
      if (!m.st.ec.some((e) => e[0] === g[0] && e[1] === g[1])) m.st.ec.push(g);
    } else {
      // (E-Control has it, OSM does not: a station of its own on the map, named and placed as E-Control gives it)
      const st = { only: true, pos: [g[0], g[1]], name: g[2], op: g[3], addr: g[4], evse: [], ex: new Set(ids), ec: [g], sockets: [], points: ids.length, flag: "" };
      for (const id of ids) idTo.set(id, st);
      only.set(key, { g, key, st });
    }
  }
  dotsSoon();
}
export const title = (st) => st.name || st.addr.split(",")[0] || st.op || C.tr("Ladestation");
// (a point with two plugs comes from the relay as "ccs+chademo")
const plugName = (k) => k.split("+").map((x) => ({ type2: C.tr("Typ 2"), ccs: "CCS", chademo: "CHAdeMO", schuko: "Schuko", cee: "CEE", tesla: "Tesla", type1: C.tr("Typ 1"), mcs: "MCS" }[x] || x)).join(" / ");
const kwText = (kw) => (kw ? `${kw.toLocaleString(C.locale)} kW` : "");
const plugText = (k, kw) => [plugName(k), kwText(kw)].filter(Boolean).join(", ");
const timeText = (t) => new Date(t).toLocaleTimeString(C.locale, { hour: "2-digit", minute: "2-digit" });
// the ad-hoc price as E-Control gives it, in cent: shown in euro with every digit it has (49.99 ct is 0,4999 EUR)
const eur = (ct) => (ct / 100).toLocaleString(C.locale, { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 6 });
const pointsText = (n) => (n === 1 ? C.tr("1 Ladepunkt") : C.tr("{n} Ladepunkte", { n }));

/* ---------- live status (only with a shared reading) ---------- */
// E-Control's statuses (AVAILABLE, CHARGING, BLOCKED, RESERVED, INOPERATIVE, OUTOFORDER, UNKNOWN): free, occupied
// (reserved counted apart in the card), out of order; anything else unknown
const STATE = { AVAILABLE: "free", CHARGING: "busy", OCCUPIED: "busy", RESERVED: "busy", BLOCKED: "busy", INOPERATIVE: "out", OUTOFORDER: "out" };
const LABEL = { free: "frei", busy: "besetzt", out: "außer Betrieb", unknown: "Stand unbekannt" };
// the reading's points of a station: every id it has, the points whose id starts with one ("...0008*1"), and those
// of the E-Control stations matched to it by position, each once
function pointsOf(st, s) {
  const out = new Map();
  for (const id of st.evse) for (const k in s) if (k === id || k.startsWith(id + "*")) out.set(k, s[k]);
  if (st.ex) for (const id of st.ex) if (s[id]) out.set(id, s[id]);
  return [...out];
}
function statusOf(st, reading) {
  if (!reading) return null;
  const got = pointsOf(st, reading.s);
  if (!got.length) return { at: reading.t, none: true, wait: reading.wait };
  const pts = got.flatMap(([id, e]) => (e.p || []).map(([plug, kw, raw]) => ({ id, plug: plug || "", kw: +kw || 0, raw, st: Object.hasOwn(STATE, raw) ? STATE[raw] : "unknown", ct: e.ct, cm: e.cm, cs: e.cs, cb: e.cb, free: e.free })));
  return { at: reading.t, pts };
}
// the price of these points: the first that names one
const priceOf = (pts) => pts.find((p) => p.ct != null || p.cm != null || p.cs != null || p.cb != null || p.free === true) || null;
const fresh = (s) => s && !s.none && Date.now() - s.at < STALE;
// a fresh reading in which at least one point has a status (UNKNOWN or none is not "occupied"), and how many have one
const knownN = (s) => (fresh(s) ? s.pts.filter((p) => p.st !== "unknown").length : 0);
const known = (s) => knownN(s) > 0;
function stateOf(s) {
  if (!fresh(s)) return "unknown";
  const n = (k) => s.pts.filter((p) => p.st === k).length;
  return n("free") ? "free" : n("busy") ? "busy" : n("out") ? "out" : "unknown";
}
const freeCount = (s) => (fresh(s) ? s.pts.filter((p) => p.st === "free").length : 0);
// (the relay down or busy: not asked again for a minute, so a closed relay costs one quiet failure, not one per view)
let downUntil = 0;
async function ask(query) {
  if (!C.live || Date.now() < downUntil) return null;
  try {
    const r = await fetch(`${C.live}/charge?${query}`, { signal: AbortSignal.timeout(10000) });
    // (400: a question this relay does not know yet, e.g. a relay older than near=1 asked by position only: that one
    // question goes unanswered, the relay is not down)
    if (r.status === 400) return { bad: true };
    if (!r.ok) { downUntil = Date.now() + (r.status === 429 ? 20e3 : 60e3); return null; }
    const j = await r.json();
    if (!j || !j.s || typeof j.s !== "object") return null;
    assign(j.st);
    remember(j.s, (j.t || 0) * 1000);
    return { t: (j.t || 0) * 1000, s: j.s, wait: !!j.wait, st: Array.isArray(j.st) };
  } catch { downUntil = Date.now() + 60e3; return null; }
}
// the status of these stations: per request at most 30 stations and 30 of their EVSE ids, each with where it is, so the
// relay reads a station it has not read yet next and names the E-Control stations around it (near=1) for the matching
// by position; null: no live status at all
const pos4 = (st) => st.pos.map((v) => v.toFixed(5)).join(",");
export async function liveFor(list) {
  if (!C.live) return null;
  await stations();
  const chunks = [];
  let cur = [], n = 0;
  for (const st of list) {
    // (whole ids only, as the relay takes them)
    const ids = st.evse.filter((id) => { const parts = id.split("*"); return parts.length >= 3 && parts.every(Boolean); }).slice(0, 30);
    if (cur.length && (cur.length >= 30 || n + ids.length > 30)) { chunks.push(cur); cur = []; n = 0; }
    cur.push([st, ids]); n += ids.length;
  }
  if (cur.length) chunks.push(cur);
  const got = (await Promise.all(chunks.map((c) => {
    const ids = [...new Set(c.flatMap(([, ids]) => ids))];
    return ask((ids.length ? "evse=" + ids.map(encodeURIComponent).join(",") + "&" : "") + "at=" + [...new Set(c.map(([st]) => pos4(st)))].join(";") + "&near=1");
  }))).filter(Boolean);
  if (!got.length) return null;
  const good = got.filter((g) => !g.bad);
  // (only questions the relay did not know: nothing is reported for these stations, the relay itself is there)
  if (!good.length) return new Map(list.map((st) => [st, { at: Date.now(), none: true }]));
  const reading = { t: Math.min(...good.map((g) => g.t)), s: Object.assign({}, ...good.map((g) => g.s)), wait: good.some((g) => g.wait) };
  return new Map(list.map((st) => [st, statusOf(st, reading)]));
}
// the status of chargers by where their blips are, for the list "In der Nähe" (site/near.mjs): per item
// { state, free, n, at } or null where nothing is known; null for all when there is no live status
export async function statusAt(items) {
  if (!C.live) return null;
  await stations();
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  const sts = items.map(({ pos, name }) => { const here = byPos.get(r5(pos[0]) + "," + r5(pos[1])) || []; return here.find((s) => s.name === (name || "")) || here[0] || null; });
  const want = [...new Set(sts.filter((s) => s && !s.flag))];
  if (!want.length) return items.map(() => null);
  const got = await liveFor(want);
  if (!got) return null;
  return sts.map((s) => { const x = s && got.get(s); return x && known(x) ? { state: stateOf(x), free: freeCount(x), n: knownN(x), at: x.at } : null; });
}
// E-Control's source beside a status shown elsewhere: their logo, the reading's time and their liability text
export const sourceLine = (at) => source(at, true);
// E-Control's logo as a link to www.e-control.at, "Datenquelle: E-Control" with the reading's time, and their two
// disclaimers: right beside the data wherever it is shown (their terms, section 3 c, d, e and h). In the card (quiet)
// a small footer: the logo, "Stand 14:32 · Datenquelle: E-Control" and their liability text, which 3 e wants "gut
// sichtbar" (so never folded away); our own outage disclaimer (3 h: somewhere on the website) is in the card's details
const OUTAGE = "Ohne Gewähr: Für Störungen und Ausfälle der Live-Daten wird keine Haftung und keine Gewährleistung übernommen.";
function source(at, quiet) {
  const box = el("div", "charge-source" + (quiet ? " is-quiet" : ""));
  const head = el("div", "charge-source-head");
  const a = el("a", "charge-logo");
  a.href = ECONTROL; a.target = "_blank"; a.rel = "noopener";
  a.append(Object.assign(document.createElement("img"), { src: "/e-control.png", alt: "E-Control", width: quiet ? 60 : 76, height: quiet ? 16 : 20, decoding: "async" }));
  head.append(a, el("span", "charge-meta", quiet ? [at ? C.tr("Stand {t}", { t: timeText(at) }) : "", "Datenquelle: E-Control"].filter(Boolean).join(" · ")
    : [at ? C.tr("Stand {t}.", { t: timeText(at) }) : "", "Datenquelle: E-Control"].filter(Boolean).join(" ")));
  const own = el("p", "charge-disclaimer", LIABILITY);
  own.lang = "de";
  box.append(head, own);
  if (!quiet) box.append(el("p", "charge-disclaimer", C.tr(OUTAGE)));
  return box;
}

/* ---------- the charger's card ---------- */
// a small pictogram per plug: Type 2 (seven pins), CCS (Type 2 over two DC pins), CHAdeMO (a round face, two pins),
// Schuko and the rest (a plain socket)
const PLUG_SVG = {
  type2: '<circle cx="12" cy="12" r="9.5"/><circle cx="8.5" cy="10" r="1.5" class="f"/><circle cx="15.5" cy="10" r="1.5" class="f"/><circle cx="12" cy="8" r="1.5" class="f"/><circle cx="10" cy="14.5" r="1.5" class="f"/><circle cx="14" cy="14.5" r="1.5" class="f"/>',
  ccs: '<circle cx="12" cy="8.5" r="6.5"/><rect x="6" y="16" width="12" height="6" rx="3"/><circle cx="9.5" cy="19" r="1.1" class="f"/><circle cx="14.5" cy="19" r="1.1" class="f"/>',
  chademo: '<circle cx="12" cy="12" r="9.5"/><circle cx="8.5" cy="12" r="2.2" class="f"/><circle cx="15.5" cy="12" r="2.2" class="f"/>',
  other: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="9" cy="12" r="1.5" class="f"/><circle cx="15" cy="12" r="1.5" class="f"/>',
};
const plugIcon = (k) => { const p = String(k).split("+")[0]; return `<svg class="charge-plug-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${Object.hasOwn(PLUG_SVG, p) ? PLUG_SVG[p] : PLUG_SVG.other}</svg>`; };
// the ad-hoc price in one short line, as E-Control gives it, every digit kept: "0,525 €/kWh · Blockiergebühr 0,10 €/min"
function priceShort(p) {
  if (!p) return "";
  const parts = [p.ct != null ? C.tr("{p}/kWh", { p: eur(p.ct) }) : "", p.cm != null ? C.tr("{p}/min", { p: eur(p.cm) }) : "",
    p.cs != null ? C.tr("Startgebühr {p}", { p: eur(p.cs) }) : "", p.cb != null ? C.tr("Blockiergebühr {p}/min", { p: eur(p.cb) }) : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : p.free === true ? C.tr("Laden kostenlos") : "";
}
const card = { st: null, timer: 0, box: null, place: null };
// the card of a blip at pos (named name, when it has one): its station's plugs, then its live status
export async function showCard(place, blipName) {
  cardOff();
  const all = await stations();
  // (a blip's position comes back from the map a little rounded: the stations within a few metres, the same name first)
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  let here = byPos.get(r5(place.pos[0]) + "," + r5(place.pos[1]));
  if (!here) here = all.filter((s) => d2(s.pos, place.pos) < 8).sort((a, b) => d2(a.pos, place.pos) - d2(b.pos, place.pos));
  // (none of ours: a station only E-Control knows, opened through the map's card)
  const st = here.find((s) => s.name === (blipName || "")) || here[0] || [...only.values()].map((o) => o.st).find((s) => d2(s.pos, place.pos) < 8);
  if (!st || C.cardPlace() !== place) return;
  card.st = st; card.place = place; card.named = !!blipName; card.quick = 0; card.pick = null; card.all = false;
  let box = document.getElementById("cardCharge");
  if (!box) {
    box = el("div", "charge-card"); box.id = "cardCharge";
    document.getElementById("cardStatus").after(box);
  }
  card.box = box;
  // a charger without a name: its address as the title, "Ladestation, operator" below it
  if (!blipName) {
    document.getElementById("cardName").textContent = title(st);
    const kind = document.getElementById("cardKind");
    kind.textContent = [C.tr("Ladestation"), st.op].filter(Boolean).join(", "); kind.hidden = false;
  }
  document.getElementById("card").classList.add("has-charge");
  renderCard(null, !!C.live);
  if (C.live) { refreshCard(); card.timer = setInterval(refreshCard, EVERY); }
  return all.length;
}
export function cardOff() {
  clearInterval(card.timer); card.timer = 0; card.st = null; card.place = null;
  document.getElementById("cardCharge")?.remove();
  document.getElementById("card")?.classList.remove("has-charge");
  if (onlyPanel) onlyPanel.hidden = true;
}
async function refreshCard() {
  if (!card.st || document.hidden) return;
  const st = card.st, got = await liveFor([st]);
  if (card.st !== st) return;
  const s = got ? got.get(st) : null;
  // (the relay has not read this station yet and is about to: "loading", and asked again in 15 s, a few times)
  const soon = !!s?.wait && !known(s) && (card.quick = (card.quick || 0) + 1) <= 4;
  renderCard(s, soon);
  if (soon) setTimeout(() => { if (card.st === st) refreshCard(); }, 15e3);
}
// groups of the same plug and power: from the reading when it has the points, else from OSM
function groups(st, s) {
  const g = new Map();
  if (fresh(s) && s.pts.length) {
    for (const p of s.pts) {
      const k = p.plug + "|" + p.kw, v = g.get(k) || g.set(k, { plug: p.plug, kw: p.kw, n: 0, free: 0, busy: 0, out: 0, res: 0, unk: 0, pts: [] }).get(k);
      v.n++; v.pts.push(p);
      if (p.st === "unknown") v.unk++; else if (p.raw === "RESERVED") v.res++; else if (p.st in v) v[p.st]++;
    }
  } else for (const [plug, n, kw] of st.sockets) g.set(plug + "|" + kw, { plug, kw, n });
  return [...g.values()];
}
// The card: one loud line (how many points are free, or "Alle besetzt", "außer Betrieb", "Kein Live-Status"), a short
// row per plug and power (pictogram, plug, kW, free of total), one price line, operator and address small, the rest
// folded into "Details" (a tile per point grouped per E-Control station, every price, the key to the map's dots, our
// outage disclaimer: see details below), and E-Control's quiet footer. Design: Bogen "tiny vienna",
// page "Ladestationen", section "Ladekarte neu (2026-12-07)".
function renderCard(s, loading) {
  const st = card.st, box = card.box;
  if (!st || !box) return;
  card.s = s;
  const parts = [], live = known(s), state = stateOf(s);
  // (of the points with a status: one without is not counted as occupied; the details name them)
  const free = freeCount(s), n = knownN(s);
  const big = live ? (free ? C.tr("{free} von {n} frei", { free, n }) : state === "busy" ? C.tr("Alle besetzt") : C.tr("außer Betrieb"))
    : C.tr(loading ? "Stand wird geladen" : "Kein Live-Status");
  const now = el("div", "charge-now");
  now.append(el("p", "charge-big is-" + (live ? state : "unknown"), big));
  if (!live && !loading) now.append(el("p", "charge-why", !C.live ? C.tr("Live-Daten der Betreiber gibt es hier noch nicht.")
    : s?.none || fresh(s) ? C.tr("Der Betreiber meldet für diese Station gerade nichts.")
    : s ? C.tr("Stand von {t}, zu alt.", { t: timeText(s.at) }) : C.tr("Die Live-Daten sind gerade nicht erreichbar.")));
  parts.push(now);
  const list = el("ul", "charge-plugs");
  for (const g of groups(st, s)) {
    const row = el("li", "charge-plug");
    row.innerHTML = plugIcon(g.plug);
    row.append(el("span", "charge-plug-name", plugName(g.plug)), el("span", "charge-plug-kw", kwText(g.kw)));
    if (g.free != null) {
      const kn = g.n - g.unk, cls = g.free ? "free" : g.busy || g.res ? "busy" : "out";
      row.append(kn ? el("span", "charge-plug-free is-" + cls, cls === "out" ? C.tr("außer Betrieb") : C.tr("{free} von {n} frei", { free: g.free, n: kn }))
        : el("span", "charge-plug-free is-unknown", C.tr("Stand unbekannt")));
    } else row.append(el("span", "charge-plug-free is-quiet", pointsText(g.n)));
    list.append(row);
  }
  if (!list.children.length && st.points) list.append(el("li", "charge-plug", pointsText(st.points)));
  if (list.children.length) parts.push(list);
  // (one price: a free point's first, else any; every price per plug is in the details)
  const pts = fresh(s) ? s.pts : [];
  const price = priceShort(priceOf([...pts.filter((p) => p.st === "free"), ...pts]));
  if (price) parts.push(el("p", "charge-price", price));
  // (operator and address, small; a charger without a name already has its address as the title and its operator below)
  const where = (card.named || st.only ? [st.op, st.addr] : [st.addr === title(st) ? "" : st.addr]).filter(Boolean);
  if (where.length) parts.push(el("p", "charge-addr", where.join(" · ")));
  if (C.live && s && !s.none) parts.push(details(st, s));
  // (E-Control's data on the card, the current reading or one too old: their logo, the source and their disclaimer)
  if ((s && !s.none) || st.only) parts.push(source(s && !s.none ? s.at : 0, true));
  box.replaceChildren(...parts);
  // (a long word in a long language, "ΚΑΤΕΙΛΗΜΜΕΝΑ" on a 320 px phone: the line a little smaller, never a word split)
  const bigEl = now.firstChild;
  requestAnimationFrame(() => { let px = 40; while (px > 24 && bigEl.scrollWidth > bigEl.clientWidth + 1) bigEl.style.fontSize = (px -= 2) + "px"; fitTiles(box); });
}
// The folded rest (Bogen "tiny vienna", page "Ladestationen", section "Details neu (2026-12-07)"): every point as a
// small tile (its number, a status dot with a mark as on the map, plug, kW, the status in words), grouped per E-Control
// station when there are several or the station was matched by position (its name and address, operator and how far
// off, as E-Control gives them); more than 12 folded behind "Alle 24 anzeigen"; a tapped tile shows its EVSE id with
// "Kennung kopieren". Then every price as E-Control gives it, a small table per price (the plugs it is for above it
// when they differ), the key to the dots on the map and our outage disclaimer. Stays open, unfolded and with the same
// tile tapped across the card's refreshes
const FEW = 12;
// (a long status word in a long language, "κατειλημμένο" or "забронировано" in a 92 px tile: the words of that group a
// little smaller, down to 12 px, and where even that does not fit, wider tiles; never a word split)
function fitTiles(root) {
  for (const grid of root.querySelectorAll(".charge-tiles")) {
    const words = [...grid.querySelectorAll(".charge-tile-st, .charge-tile-plug")];
    const over = () => words.some((w) => w.scrollWidth > w.clientWidth + 1);
    grid.classList.remove("is-wide"); grid.style.removeProperty("--tile-word");
    if (!words.length || !words[0].clientWidth || !over()) continue;
    for (let px = 14; px >= 12 && over(); px--) grid.style.setProperty("--tile-word", px + "px");
    if (over()) { grid.style.removeProperty("--tile-word"); grid.classList.add("is-wide"); }
  }
}
const tileState = (p) => (p.raw === "RESERVED" ? "res" : p.st);
const TILE_WORD = { free: "frei", busy: "besetzt", res: "reserviert", out: "außer Betrieb", unknown: "Stand unbekannt" };
// the points' short names: the last part of their EVSE ids when every one is short (up to 5 characters) and they
// differ within the group ("1", "2", "101DC"), else counted 1, 2, 3 in the group's order
function pointNames(list) {
  const last = list.map((p) => p.id.split("*").pop());
  const ok = last.every((x) => x && x.length <= 5) && new Set(last).size === last.length;
  return ok ? last : list.map((_, i) => String(i + 1));
}
// the reading's points by E-Control station, in the reading's order; points of no known station in one group
function stationGroups(s) {
  const out = new Map();
  for (const p of s.pts) {
    const g = ecOf.get(p.id), k = g ? g[0] + "," + g[1] + "," + (g[2] || "") : "";
    (out.get(k) || out.set(k, { g: g || null, pts: [] }).get(k)).pts.push(p);
  }
  return [...out.values()];
}
function tile(p, name) {
  const k = tileState(p);
  const b = el("button", "charge-tile"); b.type = "button";
  b.dataset.id = p.id;
  b.setAttribute("aria-pressed", String(card.pick === p.id));
  const head = el("span", "charge-tile-head");
  head.append(el("span", "charge-tile-n", name));
  head.insertAdjacentHTML("beforeend", dotSvg(k));
  const plug = el("span", "charge-tile-plug");
  plug.innerHTML = plugIcon(p.plug);
  plug.append(el("span", "", plugName(p.plug)));
  b.append(head, plug, el("span", "charge-tile-kw", kwText(p.kw)), el("span", "charge-tile-st is-" + (k === "res" ? "busy" : k), C.tr(TILE_WORD[k])));
  b.addEventListener("click", () => {
    card.pick = card.pick === p.id ? null : p.id;
    renderCard(card.s, false);
    card.box?.querySelector(`.charge-tile[data-id="${CSS.escape(p.id)}"]`)?.focus();
  });
  return b;
}
// the tapped point's EVSE id, whole, with a button that copies it
function idRow(p, name) {
  const row = el("div", "charge-id");
  const txt = el("div", "charge-id-text");
  txt.append(el("span", "charge-id-label", C.tr("Kennung von Ladepunkt {n}", { n: name })), el("span", "charge-id-value", p.id));
  const copy = el("button", "charge-id-copy", C.tr("Kennung kopieren")); copy.type = "button";
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(p.id); copy.textContent = C.tr("Kennung kopiert"); }
    catch { getSelection()?.selectAllChildren(txt.lastChild); }
  });
  row.append(txt, copy);
  return row;
}
// one table per price as E-Control gives it (every digit kept), the plugs it is for above it when prices differ, and
// the points' numbers as well when two prices are for the same plug
function priceTables(pts, nameOf) {
  const byPrice = new Map();
  for (const p of pts) {
    if (p.ct == null && p.cm == null && p.cs == null && p.cb == null && p.free !== true) continue;
    const k = [p.ct, p.cm, p.cs, p.cb, p.free === true].join("|");
    const v = byPrice.get(k) || byPrice.set(k, { p, plugs: new Set(), names: [] }).get(k);
    v.plugs.add(plugText(p.plug, p.kw));
    if (nameOf.has(p.id)) v.names.push(nameOf.get(p.id));
  }
  const list = [...byPrice.values()];
  for (const v of list) v.title = [...v.plugs].filter(Boolean).join(" · ");
  const twice = new Set(list.filter((v, i) => list.findIndex((w) => w.title === v.title) !== i).map((v) => v.title));
  return list.map(({ p, title, names }) => {
    const box = el("div", "charge-fees");
    const which = names.length === 1 ? C.tr("Ladepunkt {n}", { n: names[0] }) : C.tr("Ladepunkte {list}", { list: names.join(", ") });
    const t = twice.has(title) && names.length ? [title, which].filter(Boolean).join(" · ") : title;
    if (list.length > 1 && t) box.append(el("p", "charge-fees-for", t));
    const rows = [[p.ct, "pro kWh"], [p.cm, "pro Minute"], [p.cs, "Startgebühr"], [p.cb, "Blockiergebühr pro Minute"]].filter(([v]) => v != null);
    const dl = el("dl", "charge-fee-table");
    for (const [v, t] of rows) {
      const r = el("div", "charge-fee");
      r.append(el("dt", "", C.tr(t)), el("dd", "", eur(v)));
      dl.append(r);
    }
    if (!rows.length) { const r = el("div", "charge-fee"); r.append(el("dt", "", C.tr("Laden kostenlos"))); dl.append(r); }
    box.append(dl);
    return box;
  });
}
function details(st, s) {
  const d = el("details", "charge-more");
  d.open = !!card.more;
  d.addEventListener("toggle", () => { card.more = d.open; if (d.open) fitTiles(d); });
  d.append(el("summary", "", C.tr("Details")));
  if (fresh(s) && s.pts.length) {
    const sec = el("section", "charge-sec");
    sec.append(el("h3", "charge-sec-head", pointsText(s.pts.length)));
    const all = stationGroups(s);
    // (headers when there are several E-Control stations, or the one there is was matched by position)
    const heads = all.length > 1 || (!st.only && !!st.ec?.length && !!all[0].g);
    let left = card.all ? Infinity : s.pts.length > FEW + 2 ? FEW : Infinity;
    const nameOf = new Map();
    for (const grp of all) pointNames(grp.pts).forEach((n, i) => nameOf.set(grp.pts[i].id, n));
    for (const grp of all) {
      if (left <= 0) break;
      const box = el("div", "charge-group");
      if (heads) {
        const g = grp.g, h = el("div", "charge-group-head");
        // (E-Control's name and address as given: "Schnellladepark Meidling, Hohenbergstraße 60, 1120 Wien"; an
        // address that starts with the name alone)
        const name = !g ? title(st) : !g[2] ? g[4] : g[4] && !g[4].startsWith(g[2]) ? g[2] + ", " + g[4] : g[4] || g[2];
        const dist = g ? d2(st.pos, [g[0], g[1]]) : 0;
        h.append(el("span", "charge-group-name", name || C.tr("Ladestation")));
        const meta = [g ? g[3] : st.op, dist >= 15 ? C.tr("{d} entfernt", { d: C.fmtDist(dist) }) : ""].filter(Boolean).join(" · ");
        if (meta) h.append(el("span", "charge-group-meta", meta));
        box.append(h);
      }
      const names = grp.pts.map((p) => nameOf.get(p.id)), grid = el("div", "charge-tiles");
      let picked = null;
      grp.pts.forEach((p, i) => {
        if (left-- <= 0) return;
        grid.append(tile(p, names[i]));
        if (card.pick === p.id) picked = [p, names[i]];
      });
      box.append(grid);
      if (picked) box.append(idRow(...picked));
      sec.append(box);
    }
    if (!card.all && s.pts.length > FEW + 2) {
      const more = el("button", "charge-all", C.tr("Alle {n} anzeigen", { n: s.pts.length })); more.type = "button";
      more.addEventListener("click", () => { card.all = true; renderCard(card.s, false); card.box?.querySelectorAll(".charge-tile")[FEW]?.focus(); });
      sec.append(more);
    }
    d.append(sec);
    const fees = priceTables(s.pts, nameOf);
    if (fees.length) {
      const p = el("section", "charge-sec");
      p.append(el("h3", "charge-sec-head", C.tr("Preise bei Direktzahlung")), ...fees);
      d.append(p);
    }
  }
  d.append(dotKey(), el("p", "charge-disclaimer", C.tr(OUTAGE)));
  return d;
}

/* ---------- "Freie Ladestation in der Nähe": the list in the planner and during navigation ---------- */
let sheet = null;
const pick = { where: "me", kw: 0, plug: "", open: -1, list: [], seq: 0 };
// (only what save() writes, each of its kind: a stored value with other names in it would overwrite the list itself)
try {
  const o = JSON.parse(localStorage.getItem("tv-charge") || "{}") || {};
  if (typeof o.where === "string") pick.where = o.where;
  if (typeof o.kw === "number") pick.kw = o.kw;
  if (typeof o.plug === "string") pick.plug = o.plug;
} catch {}
pick.open = -1;
function fits(st) {
  if (st.flag) return false;
  if (!pick.plug && !pick.kw) return true;
  return st.sockets.some(([k, , kw]) => (!pick.plug || k === pick.plug) && (!pick.kw || kw >= pick.kw));
}
// where a station lies along a line: metres along it and metres off it
function alongLine(line, cum, p) {
  let best = { off: Infinity, at: 0 };
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    const ax = (a[0] - p[0]) * KX, ay = (a[1] - p[1]) * KY, dx = (b[0] - a[0]) * KX, dy = (b[1] - a[1]) * KY, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const off = Math.hypot(ax + dx * t, ay + dy * t);
    if (off < best.off) best = { off, at: cum[i] + Math.sqrt(l2) * t };
  }
  return best;
}
// the candidates, nearest first: around a point, or along the route ahead (at most 1.5 km off it)
async function candidates() {
  const all = (await stations()).filter(fits);
  if (pick.where === "route") {
    const r = C.route();
    if (!r?.line?.length) return [];
    const cum = [0];
    for (let i = 1; i < r.line.length; i++) cum.push(cum[i - 1] + d2(r.line[i - 1], r.line[i]));
    const box = r.line.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
    const pad = 0.025;
    const out = [];
    for (const st of all) {
      const [x, y] = st.pos;
      if (x < box[0] - pad || x > box[2] + pad || y < box[1] - pad || y > box[3] + pad) continue;
      const a = alongLine(r.line, cum, st.pos);
      if (a.off > 1500 || a.at < (r.done || 0) - 50) continue;
      out.push({ st, off: a.off, at: a.at - (r.done || 0), m: a.off * 2 + a.at / 20 });
    }
    return out.sort((a, b) => a.m - b.m).slice(0, 24);
  }
  const at = pick.where === "goal" && C.goal() ? C.goal().pos : C.here() || C.center();
  return all.map((st) => ({ st, d: d2(st.pos, at) })).filter((c) => c.d < 25000).sort((a, b) => a.d - b.d).slice(0, 24);
}
export async function openList(where) {
  if (where) pick.where = where;
  if (pick.where === "goal" && !C.goal()) pick.where = "me";
  if (pick.where === "route" && !C.route()) pick.where = "me";
  pick.open = -1;
  if (!sheet) buildSheet();
  sheet.hidden = false;
  document.body.classList.add("charge-open");
  renderSheet(null, true);
  const seq = ++pick.seq, cand = await candidates();
  if (seq !== pick.seq) return;
  pick.list = cand.map((c) => ({ ...c, s: null })); pick.got = false;
  renderSheet(null, !!C.live);
  if (!C.live) return;
  pick.quick = 0;
  liveList(seq);
}
async function liveList(seq) {
  const got = await liveFor(pick.list.map((c) => c.st));
  if (seq !== pick.seq) return;
  if (got) for (const c of pick.list) c.s = got.get(c.st);
  pick.got = !!got;
  renderSheet(got, false);
  // (stations the relay has not read yet and is about to: asked again in 15 s, a few times)
  if (got && !pick.list.some((c) => known(c.s)) && pick.list.some((c) => c.s?.wait) && ++pick.quick <= 3) setTimeout(() => { if (seq === pick.seq && listOpen()) liveList(seq); }, 15e3);
}
export function closeList() {
  pick.seq++;
  if (sheet) sheet.hidden = true;
  document.body.classList.remove("charge-open");
}
export const listOpen = () => !!sheet && !sheet.hidden;
function buildSheet() {
  sheet = el("section", "charge-sheet sheet sheet-grip"); sheet.id = "chargeSheet"; sheet.hidden = true;
  sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-labelledby", "chargeTitle");
  const head = el("header", "charge-head sheet-head"), titles = el("div");
  const label = el("span", "charge-label"); label.id = "chargeFor";
  const h = el("h2", "", C.tr("Freie Ladestation in der Nähe")); h.id = "chargeTitle";
  titles.append(label, h);
  const close = el("button", "charge-close"); close.type = "button"; close.innerHTML = CLOSE;
  close.setAttribute("aria-label", C.tr("Schließen")); close.title = C.tr("Schließen");
  close.addEventListener("click", closeList); close.dataset.sheetX = "";
  head.append(titles, close);
  const where = el("div", "charge-where"); where.setAttribute("role", "group"); where.id = "chargeWhere";
  for (const [k, t] of [["me", "Bei mir"], ["goal", "Am Ziel"], ["route", "Auf dem Weg"]]) {
    const b = el("button", "", C.tr(t)); b.type = "button"; b.dataset.where = k;
    b.addEventListener("click", () => { if (pick.where !== k) { pick.where = k; save(); openList(); } });
    where.append(b);
  }
  const filters = el("div", "charge-filters");
  const row = (name, values, key, text) => {
    const r = el("div", "charge-filter"); r.setAttribute("role", "group"); r.setAttribute("aria-label", C.tr(name));
    r.append(el("span", "charge-filter-name", C.tr(name)));
    for (const v of values) {
      const b = el("button", "", text(v)); b.type = "button"; b.dataset[key] = String(v);
      b.addEventListener("click", () => { pick[key] = v; save(); openList(); });
      r.append(b);
    }
    return r;
  };
  filters.append(row("ab", POWERS, "kw", (v) => (v ? `${v} kW` : C.tr("Alle"))), row("Stecker", ["", ...PLUGS], "plug", (v) => (v ? plugName(v) : C.tr("Alle"))));
  const list = el("ol", "charge-list"); list.id = "chargeList";
  const note = el("p", "charge-note"); note.id = "chargeNote";
  const src = el("div"); src.id = "chargeSource";
  sheet.append(head, where, filters, list, note, src);
  document.body.append(sheet);
  // one of the page's sheets (site/sheet.mjs): Esc, the back step and a swipe down close it, above the card and the planner
  if (C.makeSheet) C.makeSheet(sheet, { rank: 2, close: () => closeList() });
  else addEventListener("keydown", (e) => { if (e.key === "Escape" && listOpen()) closeList(); });
}
function save() { try { localStorage.setItem("tv-charge", JSON.stringify({ where: pick.where, kw: pick.kw, plug: pick.plug })); } catch {} }
function renderSheet(got, loading) {
  const nav = C.navOn(), goal = C.goal();
  sheet.classList.toggle("is-nav", nav);
  document.getElementById("chargeFor").textContent = pick.where === "goal" && goal ? C.tr("Am Ziel: {goal}", { goal: goal.name || C.tr("Ziel") })
    : pick.where === "route" && goal ? C.tr("Auf dem Weg nach {goal}", { goal: goal.name || C.tr("Ziel") })
    : C.here() ? C.tr("Bei mir") : C.tr("Rund um die Kartenmitte");
  for (const b of sheet.querySelectorAll("[data-where]")) {
    b.setAttribute("aria-pressed", String(b.dataset.where === pick.where));
    b.disabled = (b.dataset.where === "goal" && !goal) || (b.dataset.where === "route" && !C.route());
  }
  for (const b of sheet.querySelectorAll("[data-kw]")) b.setAttribute("aria-pressed", String(+b.dataset.kw === pick.kw));
  for (const b of sheet.querySelectorAll("[data-plug]")) b.setAttribute("aria-pressed", String(b.dataset.plug === pick.plug));
  const list = document.getElementById("chargeList"), note = document.getElementById("chargeNote");
  if (loading && !pick.list.length) { list.replaceChildren(el("li", "charge-empty", C.tr("suche..."))); note.textContent = ""; return; }
  // with live status: only those with a free point now (the nearest first); without: all, by distance
  let shown = pick.list;
  if (got) {
    const free = pick.list.filter((c) => freeCount(c.s) > 0);
    shown = free.length ? free : pick.list.some((c) => known(c.s)) ? pick.list.slice(0, 3) : pick.list;
  }
  shown = shown.slice(0, 8);
  list.replaceChildren(...(shown.length ? shown.map((c, i) => listRow(c, i)) : [el("li", "charge-empty", C.tr("Keine Ladestation gefunden. Andere Filter?"))]));
  note.textContent = !C.live ? ["Ob sie gerade frei sind, ist unbekannt.", "Live-Daten der Betreiber gibt es hier noch nicht.", "Nach Entfernung sortiert."].map((x) => C.tr(x)).join(" ")
    : loading ? C.tr("Stand wird geladen")
    : !got ? C.tr("Die Live-Daten sind gerade nicht erreichbar.") + " " + C.tr("Nach Entfernung sortiert.")
    : !pick.list.some((c) => known(c.s)) ? C.tr("Ob sie gerade frei sind, ist unbekannt.") + " " + C.tr("Nach Entfernung sortiert.")
    : pick.list.some((c) => freeCount(c.s) > 0) ? C.tr("Nur Stationen mit einem freien Punkt jetzt. Stand {t}.", { t: timeText(Math.min(...pick.list.filter((c) => known(c.s)).map((c) => c.s.at))) })
    : C.tr("Gerade ist hier keine Station als frei gemeldet. Die nächsten:");
  // (E-Control's data in the list: their logo, the source and the disclaimers below it)
  const src = document.getElementById("chargeSource");
  if (!loading && got && shown.some((c) => c.s && !c.s.none)) src.replaceChildren(source(0)); else src.replaceChildren();
}
function distText(c) {
  if (c.off != null) return C.tr("{d} Umweg", { d: C.fmtDist(Math.max(50, c.off * 2)) }) + ", " + C.tr("in {d}", { d: C.fmtDist(Math.max(0, c.at)) });
  return C.fmtDist(c.d);
}
function bestPlug(st) {
  const ok = st.sockets.filter(([k, , kw]) => (!pick.plug || k === pick.plug) && (!pick.kw || kw >= pick.kw));
  const s = (ok.length ? ok : st.sockets)[0];
  return s ? plugText(s[0], s[2]) : "";
}
function listRow(c, i) {
  const li = el("li", "charge-item" + (pick.open === i ? " is-open" : "")), st = c.st, s = c.s;
  const btn = el("button", "charge-row"); btn.type = "button";
  const state = stateOf(s), free = freeCount(s);
  const right = known(s) ? (free ? C.tr("{free} von {n} frei", { free, n: knownN(s) }) : state === "out" ? C.tr("außer Betrieb") : C.tr("besetzt")) : C.tr("Stand unbekannt");
  // (the price of a point that fits the filter, a free one first)
  const fit = fresh(s) ? s.pts.filter((p) => (!pick.plug || p.plug.split("+").includes(pick.plug)) && (!pick.kw || p.kw >= pick.kw)) : [];
  const price = fresh(s) ? priceShort(priceOf([...fit.filter((p) => p.st === "free"), ...fit, ...s.pts])) : "";
  const sub = [distText(c), bestPlug(st), price || (st.op !== title(st) ? st.op : "")].filter(Boolean).join(", ");
  btn.append(el("span", "charge-name", title(st)), el("span", "charge-state is-" + state, right), el("span", "charge-sub", sub),
    el("span", "charge-go", C.tr(C.navOn() ? "Wählen" : "Hinfahren")));
  btn.addEventListener("click", () => {
    if (!C.navOn()) { go(c, "goal"); return; }
    pick.open = pick.open === i ? -1 : i; renderSheet(pick.got, false);
  });
  li.append(btn);
  if (C.navOn() && pick.open === i) {
    const acts = el("div", "charge-acts");
    const stop = el("button", "charge-stop", C.tr("Als Stopp")); stop.type = "button";
    const goal = el("button", "charge-goal", C.tr("Als neues Ziel")); goal.type = "button";
    stop.addEventListener("click", () => go(c, "stop"));
    goal.addEventListener("click", () => go(c, "goal"));
    acts.append(stop, goal);
    li.append(acts);
  }
  return li;
}
// to this charger: in the planner as the destination; navigating, as a stop (the destination is kept and comes next)
// or as the new destination
async function go(c, how) {
  closeList();
  const st = c.st, keep = how === "stop" ? (watch.after || C.goal()) : null;
  if (!C.navOn()) {
    stopWatch(); C.setGoal(st.pos, title(st));
    // (the charger and where you are in view, above the planner: a short way may otherwise lie under the sheet)
    const here = C.here() || st.pos, phone = innerWidth <= 640;
    C.map.fitBounds([[Math.min(here[0], st.pos[0]), Math.min(here[1], st.pos[1])], [Math.max(here[0], st.pos[0]), Math.max(here[1], st.pos[1])]],
      { padding: phone ? { top: 90, bottom: 340, left: 40, right: 70 } : { top: 280, bottom: 80, left: 280, right: 90 }, maxZoom: 16.5, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 800 });
    return;
  }
  const after = keep ? { pos: keep.pos.slice(), name: keep.name } : null;
  // (only once the route to it is there: else the drive goes on as before, kept stop and all)
  if (!(await C.navGoal(st.pos, title(st)))) return;
  watch.after = after;
  C.linkAfter(after);
  startWatch(st, c.s);
}

/* ---------- on the way: the chosen charger asked again every minute (only it), a warning when it fills up ---------- */
const watch = { st: null, timer: 0, was: null, after: null };
export function startWatch(st, s) {
  clearInterval(watch.timer);
  watch.st = st; watch.was = s ?? null;
  hideWarn();
  if (C.live) watch.timer = setInterval(checkWatch, EVERY);
}
export function stopWatch() { clearInterval(watch.timer); watch.timer = 0; watch.st = null; watch.was = null; hideWarn(); }
// navigation started to a charger (a blip's card, a link): watch it too, and pick up a stop kept in the link
export async function navStarted(goal, after) {
  if (after) watch.after = after;
  if (watch.st && d2(watch.st.pos, goal.pos) < 30) return;
  const st = (await stations()).find((x) => d2(x.pos, goal.pos) < 30);
  if (st) startWatch(st, null);
  // (not to a charger: a destination kept from an earlier stop does not belong to this drive)
  else { stopWatch(); if (watch.after) { watch.after = null; C.linkAfter(null); } }
}
// (ended by hand: a stop kept behind a charger goes too, from the link as well)
export function navStopped() { stopWatch(); closeList(); if (watch.after) { watch.after = null; C.linkAfter(null); } }
// arrived at the navigation's goal: the destination kept behind a charger stop, if there is one (it comes next)
export function arrived() {
  const next = watch.after;
  watch.after = null; C.linkAfter(null);
  stopWatch();
  return next;
}
async function checkWatch() {
  if (!watch.st || document.hidden || !C.navOn()) return;
  const st = watch.st, got = await liveFor([st]);
  if (watch.st !== st || !got) return;
  const s = got.get(st), was = watch.was;
  watch.was = s;
  // it had a free point (or nothing was known) and now reports none: say so, and offer the next free one
  if (known(s) && !freeCount(s) && (!known(was) || freeCount(was) > 0)) {
    C.say("Die Ladestation ist jetzt besetzt.", "The charging station is now occupied.");
    const near = (await stations()).filter((x) => x !== st && fits(x)).map((x) => ({ st: x, d: d2(x.pos, st.pos) })).filter((c) => c.d < 4000).sort((a, b) => a.d - b.d).slice(0, 15);
    const live = await liveFor(near.map((c) => c.st));
    const next = live && near.map((c) => ({ ...c, s: live.get(c.st) })).find((c) => freeCount(c.s) > 0);
    if (watch.st === st) showWarn(st, s, next);
  } else if (freeCount(s) > 0) hideWarn();
}
let warn = null;
function showWarn(st, s, next) {
  if (!warn) {
    warn = el("section", "charge-warn"); warn.id = "chargeWarn"; warn.setAttribute("role", "alert");
    document.body.append(warn);
  }
  const head = el("div", "charge-warn-text");
  head.append(el("span", "charge-label is-busy", C.tr("Ladestation inzwischen besetzt")),
    el("h2", "", title(st) + ": " + C.tr("{free} von {n} frei", { free: 0, n: knownN(s) })),
    el("p", "", next ? [C.tr("Nächste freie: {name}, {d} von dort", { name: title(next.st), d: C.fmtDist(next.d) }), C.tr("{free} von {n} frei", { free: freeCount(next.s), n: knownN(next.s) }), bestPlug(next.st)].filter(Boolean).join(", ")
      : C.tr("In der Nähe ist gerade keine andere als frei gemeldet.")));
  const acts = el("div", "charge-acts");
  if (next) {
    const to = el("button", "charge-stop", C.tr("Dorthin")); to.type = "button";
    to.addEventListener("click", async () => { hideWarn(); if (await C.navGoal(next.st.pos, title(next.st))) startWatch(next.st, next.s); });
    acts.append(to);
  }
  const keep = el("button", "charge-goal", C.tr("Weiterfahren")); keep.type = "button";
  keep.addEventListener("click", hideWarn);
  acts.append(keep);
  // (E-Control's data in the warning too: their logo and the source, the disclaimers below)
  warn.replaceChildren(head, acts, source(s.at));
  warn.hidden = false;
}
function hideWarn() { if (warn) warn.hidden = true; }

/* ---------- the blips: a coloured status dot on each charger's own blip ----------
   A solid dot at the blip's top right, with a dark outline so it reads on any map colour: green with a small tick, at
   least one point free; yellow with a short bar, none free, occupied; red with a cross, all out of order; no dot, no
   live status. Colour and the inner mark both say it (colour-blind safe). Only on charger blips the map actually draws
   (blips hide each other where they crowd), and from the statuses already read for the view, a card or a list
   (remember below). The view is asked for, as before, at most once a minute or when the map leaves it, while the
   charging kind is picked and from zoom 12 (the relay answers at most 0.2 degrees a side); with all kinds shown nothing
   more is asked, the dots come from what is already read. */
let viewAt = 0, viewKey = "", viewSeq = 0, picked = false;
const ASK_FROM = 12;
// every point's last record and when it was read: id -> { rec, t }; and the station-level ids each point id extends
const seen = new Map(), seenPre = new Map();
function remember(s, t) {
  for (const id in s) {
    seen.set(id, { rec: s[id], t });
    const parts = id.split("*");
    for (let n = 3; n < parts.length; n++) { const k = parts.slice(0, n).join("*"); (seenPre.get(k) || seenPre.set(k, new Set()).get(k)).add(id); }
  }
  dotsSoon();
}
// a station's status from what has been read, as statusOf would give it for one reading
function seenStatus(st) {
  const s = {};
  let t = Infinity;
  const take = (id) => { const e = seen.get(id); if (e && Date.now() - e.t < STALE) { s[id] = e.rec; t = Math.min(t, e.t); } };
  for (const id of st.evse) { take(id); for (const k of seenPre.get(id) || []) take(k); }
  if (st.ex) for (const id of st.ex) take(id);
  return Number.isFinite(t) ? statusOf(st, { t, s }) : null;
}
// while dots show E-Control's status on the map: "Datenquelle: E-Control" as a link in the map's credits line
function mapCredit(on) {
  let a = document.getElementById("chargeCredit");
  if (on && !a) {
    const foot = document.getElementById("foot");
    if (!foot) return;
    a = el("a", "", "Datenquelle: E-Control"); a.id = "chargeCredit";
    a.href = ECONTROL; a.target = "_blank"; a.rel = "noopener";
    foot.firstElementChild ? foot.firstElementChild.after(a) : foot.prepend(a);
  }
  if (a) a.hidden = !on;
}
export const DOT = { free: "#7CE6A2", busy: "#FFD23F", out: "#FF6B6B" };
const INK = "#0A121E";
// the dot's inner mark, in a 24 by 24 box round the dot's middle: a tick, a short bar, a cross
const MARK = { free: "M6.5 12.5l3.5 3.5L17.5 8.5", busy: "M6.5 12h11", out: "M7.5 7.5l9 9M16.5 7.5l-9 9", res: "M12 7v5.5l3.5 2" };
// the dot, drawn once: 96 by 96 pixels at pixel ratio 2, centred where the blip's 64 by 64 box is centred, so it
// scales with the blip; the dot just past the pictogram's top right corner (16 px right and up of its middle, the
// pictogram reaches 12), 14 px across with its dark outline, so the green dot never runs into the green plug
function dotImage(kind) {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d"), x = 80, y = 16, k = 0.72;
  g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
  g.beginPath(); g.arc(x, y, 10.5, 0, Math.PI * 2); g.fillStyle = DOT[kind]; g.fill();
  g.save(); g.translate(x - 12 * k, y - 12 * k); g.scale(k, k);
  g.strokeStyle = INK; g.lineWidth = 4.4; g.lineCap = "round"; g.lineJoin = "round"; g.stroke(new Path2D(MARK[kind]));
  g.restore();
  return g.getImageData(0, 0, 96, 96);
}
// the same dot as a small picture for the card's key and its tiles; on a tile also reserved (yellow, a clock hand) and
// unknown (a grey dashed circle, no fill)
const dotSvg = (kind) => kind === "unknown"
  ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="#AEBBCD" stroke-width="2.5" stroke-dasharray="3 2.6"/></svg>'
  : `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="11.5" fill="${INK}"/><circle cx="12" cy="12" r="9" fill="${DOT[kind === "res" ? "busy" : kind]}"/><path d="${MARK[kind]}" transform="translate(2.4 2.4) scale(.8)" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export function dotKey() {
  const box = el("p", "charge-key");
  box.append(el("span", "charge-key-lead", C.tr("Auf der Karte:")));
  for (const k of ["free", "busy", "out"]) {
    const item = el("span", "charge-key-item");
    item.innerHTML = dotSvg(k);
    item.append(document.createTextNode(C.tr(LABEL[k])));
    box.append(item);
  }
  return box;
}
const POIS = ["pois-0", "pois-1", "pois-2", "pois-3"];
function dotLayer() {
  const map = C.map;
  if (map.getSource("ev-dot")) return map.getSource("ev-dot");
  for (const k of ["free", "busy", "out"]) if (!map.hasImage("ev-dot-" + k)) map.addImage("ev-dot-" + k, dotImage(k), { pixelRatio: 2 });
  map.addSource("ev-dot", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  // (E-Control's stations that none of ours matches: a charger blip of their own, from zoom 12, tapped for their card)
  map.addSource("ev-only", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({ id: "ev-only", type: "symbol", source: "ev-only", minzoom: 12,
    layout: { "icon-image": "cat-laden", "icon-size": ["interpolate", ["linear"], ["zoom"], 10, .52, 13, .64, 16, .78], "icon-allow-overlap": true, "icon-ignore-placement": true } },
  map.getLayer("pois-hover") ? "pois-hover" : undefined);
  map.on("click", "ev-only", (e) => { const k = e.features?.[0]?.properties?.k; if (k && only.has(k)) openOnly(only.get(k)); });
  map.on("mouseenter", "ev-only", () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", "ev-only", () => { map.getCanvas().style.cursor = ""; });
  // (scaled with the blips; over the blips, under the hover copy of a blip; never pushing a blip aside)
  map.addLayer({ id: "ev-dot", type: "symbol", source: "ev-dot",
    layout: { "icon-image": ["concat", "ev-dot-", ["get", "s"]], "icon-size": ["interpolate", ["linear"], ["zoom"], 10, .52, 13, .64, 16, .78],
      "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-height-offset": ["coalesce", ["get", "h"], 0] } }, map.getLayer("pois-hover") ? "pois-hover" : undefined);
  let t = 0;
  map.on("moveend", () => { clearTimeout(t); t = setTimeout(paintDots, 350); });
  return map.getSource("ev-dot");
}
let dotTimer = 0;
function dotsSoon() { if (!C?.map || typeof document === "undefined") return; clearTimeout(dotTimer); dotTimer = setTimeout(paintDots, 60); }
// the charger blips the map draws now, each with its station's status; a dot where the status is known
async function paintDots() {
  if (!C.live || !C.map.getLayer?.("pois-0")) return;
  await stations();
  const src = dotLayer(), map = C.map;
  const layers = POIS.filter((id) => map.getLayer(id));
  const drawn = layers.length ? map.queryRenderedFeatures({ layers, filter: ["==", ["get", "k"], "laden"] }) : [];
  const r5 = (v) => Math.round(v * 1e5) / 1e5, done = new Set(), features = [];
  for (const f of drawn) {
    const [x, y] = f.geometry.coordinates, key = r5(x) + "," + r5(y);
    if (done.has(key)) continue;
    done.add(key);
    const here = byPos.get(key) || [];
    const st = here.find((s) => s.name === (f.properties.name || "")) || here[0];
    if (!st || st.flag) continue;
    const s = stateOf(seenStatus(st));
    if (s !== "unknown") features.push({ type: "Feature", geometry: { type: "Point", coordinates: [x, y] }, properties: { s, h: f.properties.h || 0 } });
  }
  // (E-Control's own stations in view, with their dots; while the charging kind is picked or all kinds are shown)
  const b = map.getBounds(), view = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], ours = [];
  // (chargers shown: the charging kind picked, or the map draws charger blips in this view)
  if (picked || drawn.length) {
    for (const o of only.values()) {
      const [x, y] = o.st.pos;
      if (x < view[0] || x > view[2] || y < view[1] || y > view[3]) continue;
      ours.push({ type: "Feature", geometry: { type: "Point", coordinates: [x, y] }, properties: { k: o.key } });
      const s = stateOf(seenStatus(o.st));
      if (s !== "unknown" && map.getZoom() >= 12) features.push({ type: "Feature", geometry: { type: "Point", coordinates: [x, y] }, properties: { s, h: 0 } });
    }
  }
  map.getSource("ev-only").setData({ type: "FeatureCollection", features: ours });
  src.setData({ type: "FeatureCollection", features });
  mapCredit(features.length > 0 || (ours.length > 0 && map.getZoom() >= 12));
}

/* ---------- an E-Control station OSM does not have: its card in a panel of its own (the map's card is app.js's) ---------- */
let onlyPanel = null;
function openOnly(o) {
  // (the map's own card where the page offers it: draggable and placed like every other card)
  if (C.openCharger?.(o.st.pos, o.st.name || o.st.addr || "")) return;
  cardOff();
  if (!onlyPanel) {
    onlyPanel = el("section", "charge-sheet charge-only sheet sheet-grip"); onlyPanel.id = "chargeOnly";
    onlyPanel.setAttribute("role", "dialog"); onlyPanel.setAttribute("aria-labelledby", "chargeOnlyTitle");
    onlyPanel.hidden = true;
    document.body.append(onlyPanel);
    if (C.makeSheet) C.makeSheet(onlyPanel, { rank: 2, close: () => closeOnly() });
    else addEventListener("keydown", (e) => { if (e.key === "Escape" && !onlyPanel.hidden) closeOnly(); });
  }
  const head = el("header", "charge-head sheet-head"), titles = el("div");
  const h = el("h2", "", o.st.name || o.st.addr || C.tr("Ladestation")); h.id = "chargeOnlyTitle";
  titles.append(el("span", "charge-label", [C.tr("Ladestation"), o.st.op].filter(Boolean).join(", ")), h);
  const close = el("button", "charge-close"); close.type = "button"; close.innerHTML = CLOSE;
  close.setAttribute("aria-label", C.tr("Schließen")); close.title = C.tr("Schließen");
  close.addEventListener("click", closeOnly);
  head.append(titles, close);
  const body = el("div", "charge-card");
  const go = el("button", "charge-stop", C.tr(C.navOn() ? "Als neues Ziel" : "Hinfahren")); go.type = "button";
  go.addEventListener("click", async () => { closeOnly(); if (C.navOn()) await C.navGoal(o.st.pos, title(o.st)); else C.setGoal(o.st.pos, title(o.st)); });
  onlyPanel.replaceChildren(head, body, go);
  onlyPanel.hidden = false;
  card.st = o.st; card.box = body; card.place = null; card.named = true; card.quick = 0; card.pick = null; card.all = false;
  renderCard(null, !!C.live);
  if (C.live) { refreshCard(); card.timer = setInterval(refreshCard, EVERY); }
}
function closeOnly() {
  if (onlyPanel) onlyPanel.hidden = true;
  if (card.st?.only) { clearInterval(card.timer); card.timer = 0; card.st = null; card.box = null; }
}
// on, the charging kind picked: the view asked for (see above); off: nothing asked, the dots from what is read
export async function showBlips(on, force) {
  const map = C.map;
  picked = !!on;
  if (!C.live) return;
  dotLayer();
  dotsSoon();
  if (!on || map.getZoom() < ASK_FROM || document.hidden) return;
  // (the view and a quarter around it, at most 0.19 by 0.19 degrees round its middle (the relay answers up to 0.2): a
  // small move stays inside what was asked and asks nothing until the minute is up)
  const b = map.getBounds(), w = b.getWest(), s = b.getSouth(), e = b.getEast(), n = b.getNorth();
  const asked = viewKey.split(",").map(Number);
  if (viewKey && w >= asked[0] && s >= asked[1] && e <= asked[2] && n <= asked[3] && Date.now() - viewAt < EVERY && !force) return;
  const cx = (w + e) / 2, cy = (s + n) / 2, hx = Math.min(0.095, (e - w) * 0.75), hy = Math.min(0.095, (n - s) * 0.75);
  viewKey = [cx - hx, cy - hy, cx + hx, cy + hy].map((v) => v.toFixed(4)).join(","); viewAt = Date.now();
  const seq = ++viewSeq;
  await stations();
  // (near=1: E-Control's stations in the view with where they are, matched to ours by position as they come)
  const reading = await ask("bbox=" + viewKey + "&near=1");
  if (seq !== viewSeq || !reading || reading.bad) return;
  // (a part of the view the relay has not read lately and is about to: asked again in 15 s, for a minute and a half
  // at most; a view over many stations may take the relay a few requests)
  if (reading.wait && (force || 0) < 6) setTimeout(() => { if (seq === viewSeq && picked && !document.hidden) showBlips(true, (force || 0) + 1); }, 15e3);
}
