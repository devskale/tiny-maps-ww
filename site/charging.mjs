// Charging stations (docs/charging.md): the plugs and the live status in a charger's card, "free charger nearby" in
// the route planner and during navigation (as a stop or the new destination), a warning on the way when the chosen
// one fills up, and a small status dot on the blips. Loaded only when one of these is used.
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
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css }));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (card.st) refreshCard(); if (watch.st) checkWatch(); } });
}

function stations() {
  rows ??= fetch(C.data).then((r) => r.json()).then(({ s }) => s.map(([lon, lat, name, op, addr, points, sockets, evse, osm, flag]) => {
    const st = { pos: [lon, lat], name, op, addr, points, sockets, evse: evse ? evse.split(";") : [], osm, flag };
    const k = lon + "," + lat;
    (byPos.get(k) || byPos.set(k, []).get(k)).push(st);
    for (const id of st.evse) byEvse.set(id, st);
    return st;
  })).catch(() => { rows = null; return []; });
  return rows;
}
export const title = (st) => st.name || st.addr.split(",")[0] || st.op || C.tr("Ladestation");
// (a point with two plugs comes from the relay as "ccs+chademo")
const plugName = (k) => k.split("+").map((x) => ({ type2: C.tr("Typ 2"), ccs: "CCS", chademo: "CHAdeMO", schuko: "Schuko", cee: "CEE", tesla: "Tesla", type1: C.tr("Typ 1"), mcs: "MCS" }[x] || x)).join(" / ");
const kwText = (kw) => (kw ? `${kw.toLocaleString(C.locale)} kW` : "");
const plugText = (k, kw) => [plugName(k), kwText(kw)].filter(Boolean).join(", ");
const timeText = (t) => new Date(t).toLocaleTimeString(C.locale, { hour: "2-digit", minute: "2-digit" });
// the ad-hoc price as E-Control gives it, in cent: shown in euro with every digit it has (49.99 ct is 0,4999 EUR)
const eur = (ct) => (ct / 100).toLocaleString(C.locale, { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 6 });
function priceText(p) {
  if (!p) return "";
  const parts = [p.ct != null ? C.tr("{p} pro kWh", { p: eur(p.ct) }) : "", p.cm != null ? C.tr("{p} pro Minute", { p: eur(p.cm) }) : "",
    p.cs != null ? C.tr("Startgebühr {p}", { p: eur(p.cs) }) : "", p.cb != null ? C.tr("Blockiergebühr {p} pro Minute", { p: eur(p.cb) }) : ""].filter(Boolean);
  return parts.length ? C.tr("Bei Direktzahlung: {p}", { p: parts.join(", ") }) : p.free === true ? C.tr("Laden kostenlos") : "";
}
const pointsText = (n) => (n === 1 ? C.tr("1 Ladepunkt") : C.tr("{n} Ladepunkte", { n }));

/* ---------- live status (only with a shared reading) ---------- */
// E-Control's statuses (AVAILABLE, CHARGING, BLOCKED, RESERVED, INOPERATIVE, OUTOFORDER, UNKNOWN): free, occupied
// (reserved counted apart in the card), out of order; anything else unknown
const STATE = { AVAILABLE: "free", CHARGING: "busy", OCCUPIED: "busy", RESERVED: "busy", BLOCKED: "busy", INOPERATIVE: "out", OUTOFORDER: "out" };
const LABEL = { free: "frei", busy: "besetzt", out: "außer Betrieb", unknown: "Stand unbekannt" };
// the reading's points of a station: every id it has, and the points whose id starts with one ("...0008*1"), each once
function pointsOf(st, s) {
  const out = new Map();
  for (const id of st.evse) for (const k in s) if (k === id || k.startsWith(id + "*")) out.set(k, s[k]);
  return [...out.values()];
}
function statusOf(st, reading) {
  if (!reading) return null;
  const got = pointsOf(st, reading.s);
  if (!got.length) return { at: reading.t, none: true, wait: reading.wait };
  const pts = got.flatMap((e) => (e.p || []).map(([plug, kw, raw]) => ({ plug: plug || "", kw: +kw || 0, raw, st: STATE[raw] || "unknown", ct: e.ct, cm: e.cm, cs: e.cs, cb: e.cb, free: e.free })));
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
    if (!r.ok) { downUntil = Date.now() + (r.status === 429 ? 20e3 : 60e3); return null; }
    const j = await r.json();
    return j && j.s && typeof j.s === "object" ? { t: (j.t || 0) * 1000, s: j.s, wait: !!j.wait } : null;
  } catch { downUntil = Date.now() + 60e3; return null; }
}
// the status of these stations, one request per 30 ids, with where they are (so the relay reads a station it has not
// read yet next); null: no live status at all
async function liveFor(list) {
  if (!C.live) return null;
  const ids = [...new Set(list.flatMap((st) => st.evse))].filter((id) => { const parts = id.split("*"); return parts.length >= 3 && parts.every(Boolean); });   // (whole ids only, as the relay takes them)
  if (!ids.length) return new Map(list.map((st) => [st, null]));
  const parts = [];
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    const at = [...new Set(list.filter((st) => st.evse.some((id) => chunk.includes(id))).map((st) => st.pos.map((v) => v.toFixed(4)).join(",")))].slice(0, 30);
    parts.push(ask("evse=" + chunk.map(encodeURIComponent).join(",") + "&at=" + at.join(";")));
  }
  const got = (await Promise.all(parts)).filter(Boolean);
  if (!got.length) return null;
  const reading = { t: Math.min(...got.map((g) => g.t)), s: Object.assign({}, ...got.map((g) => g.s)), wait: got.some((g) => g.wait) };
  return new Map(list.map((st) => [st, statusOf(st, reading)]));
}
// E-Control's logo as a link to www.e-control.at, "Datenquelle: E-Control" with the reading's time, and their two
// disclaimers: right beside the data wherever it is shown (their terms, section 3 c, d, e and h)
function source(at) {
  const box = el("div", "charge-source");
  const head = el("div", "charge-source-head");
  const a = el("a", "charge-logo");
  a.href = ECONTROL; a.target = "_blank"; a.rel = "noopener";
  a.append(Object.assign(document.createElement("img"), { src: "/e-control.png", alt: "E-Control", width: 76, height: 20, decoding: "async" }));
  head.append(a, el("span", "charge-meta", [at ? C.tr("Stand {t}.", { t: timeText(at) }) : "", "Datenquelle: E-Control"].filter(Boolean).join(" ")));
  const own = el("p", "charge-disclaimer", LIABILITY);
  own.lang = "de";
  box.append(head, own, el("p", "charge-disclaimer", C.tr("Ohne Gewähr: Für Störungen und Ausfälle der Live-Daten wird keine Haftung und keine Gewährleistung übernommen.")));
  return box;
}

/* ---------- the charger's card ---------- */
const card = { st: null, timer: 0, box: null, place: null };
// the card of a blip at pos (named name, when it has one): its station's plugs, then its live status
export async function showCard(place, blipName) {
  cardOff();
  const all = await stations();
  // (a blip's position comes back from the map a little rounded: the stations within a few metres, the same name first)
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  let here = byPos.get(r5(place.pos[0]) + "," + r5(place.pos[1]));
  if (!here) here = all.filter((s) => d2(s.pos, place.pos) < 8).sort((a, b) => d2(a.pos, place.pos) - d2(b.pos, place.pos));
  const st = here.find((s) => s.name === (blipName || "")) || here[0];
  if (!st || C.cardPlace() !== place) return;
  card.st = st; card.place = place; card.named = !!blipName; card.quick = 0;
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
function renderCard(s, loading) {
  const st = card.st, box = card.box;
  if (!st || !box) return;
  const parts = [];
  const head = el("div", "charge-now");
  if (known(s)) {
    // (of the points with a status: one without is not counted as occupied, the plug rows name them)
    const free = freeCount(s), n = knownN(s);
    const left = el("div");
    left.append(el("span", "charge-label", C.tr("Jetzt")), el("span", "charge-big is-" + stateOf(s), C.tr("{free} von {n} frei", { free, n })));
    const dots = el("div", "charge-dots");
    for (const p of s.pts.slice(0, 12)) dots.append(Object.assign(el("i", "is-" + p.st), { title: C.tr(p.raw === "RESERVED" ? "reserviert" : LABEL[p.st]) }));
    head.append(left, dots);
  } else {
    const left = el("div");
    left.append(el("span", "charge-big is-unknown", C.tr(loading ? "Stand wird geladen" : "Stand unbekannt")));
    if (!loading) left.append(el("span", "charge-why", !C.live ? C.tr("Live-Daten der Betreiber gibt es hier noch nicht.") + " " + C.tr("Was hier steht, kommt aus OpenStreetMap.")
      : s?.none ? C.tr("Der Betreiber meldet für diese Station gerade nichts.") + " " + C.tr("Was hier steht, kommt aus OpenStreetMap.")
      : fresh(s) ? C.tr("Der Betreiber meldet für diese Station gerade nichts.")
      : s ? C.tr("Stand von {t}, zu alt.", { t: timeText(s.at) }) : C.tr("Die Live-Daten sind gerade nicht erreichbar.")));
    head.append(left);
  }
  parts.push(head);
  const list = el("div", "charge-plugs");
  for (const g of groups(st, s)) {
    const row = el("div", "charge-plug");
    row.append(el("span", "charge-plug-name", plugText(g.plug, g.kw)));
    if (g.free != null) {
      const kn = g.n - g.unk;
      row.append(kn ? el("span", "charge-plug-free is-" + (g.free ? "free" : "busy"), C.tr("{free} von {n} frei", { free: g.free, n: kn })) : el("span", "charge-plug-free is-unknown", C.tr("Stand unbekannt")));
      row.append(el("span", "charge-plug-sub", pointsText(g.n)));
      const rest = [g.busy ? C.tr("{n} besetzt", { n: g.busy }) : "", g.res ? C.tr("{n} reserviert", { n: g.res }) : "", g.out ? C.tr("{n} außer Betrieb", { n: g.out }) : "",
        g.unk && kn ? C.tr("{n} ohne Status", { n: g.unk }) : ""].filter(Boolean).join(", ");
      row.append(el("span", "charge-plug-sub is-busy", rest));
      // (the ad-hoc price of this plug and power, as E-Control gives it)
      const price = priceText(priceOf(g.pts));
      if (price) row.append(el("span", "charge-plug-price", price));
    } else row.append(el("span", "charge-plug-free", pointsText(g.n)));
    list.append(row);
  }
  if (!list.children.length && st.points) list.append(Object.assign(el("div", "charge-plug"), { textContent: pointsText(st.points) }));
  if (list.children.length) parts.push(list);
  const where = (card.named ? [st.op, st.addr] : [st.addr]).filter(Boolean).join(". ");
  if (where) parts.push(el("p", "card-row", where));
  // (E-Control's data on the card, the current reading or one too old: their logo, the source and the disclaimers)
  if (s && !s.none) parts.push(source(s.at));
  box.replaceChildren(...parts);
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
  sheet = el("section", "charge-sheet"); sheet.id = "chargeSheet"; sheet.hidden = true;
  sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-labelledby", "chargeTitle");
  const head = el("header", "charge-head"), titles = el("div");
  const label = el("span", "charge-label"); label.id = "chargeFor";
  const h = el("h2", "", C.tr("Freie Ladestation in der Nähe")); h.id = "chargeTitle";
  titles.append(label, h);
  const close = el("button", "charge-close"); close.type = "button"; close.innerHTML = CLOSE;
  close.setAttribute("aria-label", C.tr("Schließen")); close.title = C.tr("Schließen");
  close.addEventListener("click", closeList);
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
  addEventListener("keydown", (e) => { if (e.key === "Escape" && listOpen()) closeList(); });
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
  const price = fresh(s) ? priceText(priceOf([...fit.filter((p) => p.st === "free"), ...fit, ...s.pts])) : "";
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

/* ---------- the blips: a small dot for free, occupied or unknown, from zoom 14, while the charging kind is picked ---------- */
let viewAt = 0, viewKey = "", viewSeq = 0;
// while the dots show E-Control's status on the map: "Datenquelle: E-Control" as a link in the map's credits line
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
export async function showBlips(on, force) {
  const map = C.map;
  if (!map.getSource("ev-state")) {
    map.addSource("ev-state", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "ev-state", type: "circle", source: "ev-state", minzoom: 14,
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 3.5, 17, 5.5], "circle-translate": [8, -8], "circle-translate-anchor": "viewport",
        "circle-color": ["match", ["get", "s"], "free", "#7CE6A2", "busy", "#FFB45E", "out", "#FF8A8A", "#0A121E"],
        "circle-stroke-width": ["match", ["get", "s"], "unknown", 2, 1.5], "circle-stroke-color": ["match", ["get", "s"], "unknown", "#AEBBCD", "#0A121E"] } });
  }
  const src = map.getSource("ev-state");
  if (!on || !C.live || map.getZoom() < 14) { mapCredit(false); if (!on) { src.setData({ type: "FeatureCollection", features: [] }); viewKey = ""; } return; }
  if (viewKey) mapCredit(true);
  // (the view and a quarter around it, at most 0.19 by 0.19 degrees round its middle (the relay answers up to 0.2): a
  // small move stays inside what was asked and asks nothing until the minute is up)
  const b = map.getBounds(), w = b.getWest(), s = b.getSouth(), e = b.getEast(), n = b.getNorth();
  const asked = viewKey.split(",").map(Number);
  if (viewKey && w >= asked[0] && s >= asked[1] && e <= asked[2] && n <= asked[3] && Date.now() - viewAt < EVERY && !force) return;
  if (document.hidden) return;
  const cx = (w + e) / 2, cy = (s + n) / 2, hx = Math.min(0.095, (e - w) * 0.75), hy = Math.min(0.095, (n - s) * 0.75);
  const box = [cx - hx, cy - hy, cx + hx, cy + hy];
  viewKey = box.map((v) => v.toFixed(4)).join(","); viewAt = Date.now();
  const seq = ++viewSeq, all = await stations();
  const inBox = all.filter((st) => st.pos[0] >= box[0] && st.pos[0] <= box[2] && st.pos[1] >= box[1] && st.pos[1] <= box[3] && !st.flag && st.evse.length).slice(0, 600);
  const reading = await ask("bbox=" + viewKey);
  if (seq !== viewSeq || !reading) return;
  src.setData({ type: "FeatureCollection", features: inBox.map((st) => ({ type: "Feature", geometry: { type: "Point", coordinates: st.pos }, properties: { s: stateOf(statusOf(st, reading)) } })) });
  mapCredit(true);
  // (a part of the view the relay has not read lately and is about to: asked again in 15 s, for a minute and a half
  // at most; a view over many stations may take the relay a few requests)
  if (reading.wait && (force || 0) < 6) setTimeout(() => { if (seq === viewSeq && !document.hidden) showBlips(true, (force || 0) + 1); }, 15e3);
}
