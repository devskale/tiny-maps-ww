// Charging stations (docs/charging.md): the plugs and the live status in a charger's card, "free charger nearby" in
// the route planner and during navigation (as a stop or the new destination), a warning on the way when the chosen
// one fills up, and a small status dot on the blips. Loaded only when one of these is used.
//
// The stations come from OpenStreetMap (site/data/at/laden.json, scripts/charging.py). The live status comes from a
// shared reading (relay, see the doc) at ctx.live; while there is none (ctx.live empty) nothing is asked anywhere and
// every status says plainly that it is unknown.

const STALE = 15 * 60e3;     // a reading older than this counts as unknown
const EVERY = 60e3;          // a card, the chosen charger on the way, the blips: asked again at most once a minute
const KX = 111320 * Math.cos(47.8 * Math.PI / 180), KY = 110540;
const PLUGS = ["type2", "ccs", "chademo"];
const POWERS = [0, 11, 22, 50, 150];
const BOLT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 5 14h6l-1 8 8-12h-6z" fill="#9BE67A"/></svg>';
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
const plugName = (k) => ({ type2: C.tr("Typ 2"), ccs: "CCS", chademo: "CHAdeMO", schuko: "Schuko", cee: "CEE", tesla: "Tesla", type1: C.tr("Typ 1") }[k] || k);
const kwText = (kw) => (kw ? `${kw.toLocaleString(C.locale)} kW` : "");
const plugText = (k, kw) => [plugName(k), kwText(kw)].filter(Boolean).join(", ");
const timeText = (t) => new Date(t).toLocaleTimeString(C.locale, { hour: "2-digit", minute: "2-digit" });
const priceText = (s) => (s.freeOfCharge ? C.tr("Laden kostenlos") : s.ct != null
  ? C.tr("{p} pro kWh", { p: (s.ct / 100).toLocaleString(C.locale, { style: "currency", currency: "EUR" }) }) : "");
const pointsText = (n) => (n === 1 ? C.tr("1 Ladepunkt") : C.tr("{n} Ladepunkte", { n }));

/* ---------- live status (only with a shared reading) ---------- */
const STATE = { AVAILABLE: "free", CHARGING: "busy", OCCUPIED: "busy", RESERVED: "busy", BLOCKED: "busy", INOPERATIVE: "out", OUTOFORDER: "out" };
// the reading's points of a station: every id it has, and the points whose id starts with one ("...0008*1")
function pointsOf(st, s) {
  const out = [];
  for (const id of st.evse) for (const k in s) if (k === id || k.startsWith(id + "*")) out.push(s[k]);
  return out;
}
function statusOf(st, reading) {
  if (!reading) return null;
  const got = pointsOf(st, reading.s);
  if (!got.length) return { at: reading.t, none: true };
  const pts = got.flatMap((e) => (e.p || []).map(([plug, kw, raw]) => ({ plug, kw: +kw || 0, st: STATE[raw] || "unknown" })));
  const ct = got.find((e) => e.ct != null)?.ct ?? null, freeOfCharge = got.some((e) => e.free === true);
  return { at: reading.t, pts, ct, freeOfCharge };
}
const fresh = (s) => s && !s.none && Date.now() - s.at < STALE;
function stateOf(s) {
  if (!fresh(s)) return "unknown";
  const n = (k) => s.pts.filter((p) => p.st === k).length;
  return n("free") ? "free" : n("busy") ? "busy" : n("out") ? "out" : "unknown";
}
const freeCount = (s) => (fresh(s) ? s.pts.filter((p) => p.st === "free").length : 0);
async function ask(query) {
  if (!C.live) return null;
  try {
    const r = await fetch(`${C.live}/charge?${query}`);
    if (!r.ok) return null;
    const j = await r.json();
    return j && typeof j.s === "object" ? { t: (j.t || 0) * 1000, s: j.s } : null;
  } catch { return null; }
}
// the status of these stations, one request per 30 ids (null: no live status at all)
async function liveFor(list) {
  if (!C.live) return null;
  const ids = [...new Set(list.flatMap((st) => st.evse))];
  if (!ids.length) return new Map(list.map((st) => [st, null]));
  const parts = [];
  for (let i = 0; i < ids.length; i += 30) parts.push(ask("evse=" + ids.slice(i, i + 30).map(encodeURIComponent).join(",")));
  const got = (await Promise.all(parts)).filter(Boolean);
  if (!got.length) return null;
  const reading = { t: Math.min(...got.map((g) => g.t)), s: Object.assign({}, ...got.map((g) => g.s)) };
  return new Map(list.map((st) => [st, statusOf(st, reading)]));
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
  card.st = st; card.place = place; card.named = !!blipName;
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
  renderCard(got ? got.get(st) : null, false);
}
// groups of the same plug and power: from the reading when it has the points, else from OSM
function groups(st, s) {
  const g = new Map();
  if (fresh(s) && s.pts.length) {
    for (const p of s.pts) {
      const k = p.plug + "|" + p.kw, v = g.get(k) || g.set(k, { plug: p.plug, kw: p.kw, n: 0, free: 0, busy: 0, out: 0 }).get(k);
      v.n++; if (p.st in v) v[p.st]++;
    }
  } else for (const [plug, n, kw] of st.sockets) g.set(plug + "|" + kw, { plug, kw, n });
  return [...g.values()];
}
function renderCard(s, loading) {
  const st = card.st, box = card.box;
  if (!st || !box) return;
  const parts = [];
  const head = el("div", "charge-now");
  if (fresh(s)) {
    const free = freeCount(s), n = s.pts.length;
    const left = el("div");
    left.append(el("span", "charge-label", C.tr("Jetzt")), el("span", "charge-big is-" + stateOf(s), C.tr("{free} von {n} frei", { free, n })));
    const dots = el("div", "charge-dots");
    for (const p of s.pts.slice(0, 12)) dots.append(Object.assign(el("i", "is-" + p.st), { title: p.st }));
    head.append(left, dots);
  } else {
    const left = el("div");
    left.append(el("span", "charge-big is-unknown", C.tr(loading ? "Stand wird geladen" : "Stand unbekannt")));
    if (!loading) left.append(el("span", "charge-why", !C.live ? C.tr("Live-Daten der Betreiber gibt es hier noch nicht.") + " " + C.tr("Was hier steht, kommt aus OpenStreetMap.")
      : s?.none ? C.tr("Der Betreiber meldet für diese Station gerade nichts.") + " " + C.tr("Was hier steht, kommt aus OpenStreetMap.")
      : s ? C.tr("Stand von {t}, zu alt.", { t: timeText(s.at) }) : C.tr("Die Live-Daten sind gerade nicht erreichbar.")));
    head.append(left);
  }
  parts.push(head);
  const list = el("div", "charge-plugs");
  for (const g of groups(st, s)) {
    const row = el("div", "charge-plug");
    row.append(el("span", "charge-plug-name", plugText(g.plug, g.kw)));
    if (g.free != null) {
      row.append(el("span", "charge-plug-free is-" + (g.free ? "free" : "busy"), C.tr("{free} von {n} frei", { free: g.free, n: g.n })));
      row.append(el("span", "charge-plug-sub", pointsText(g.n)));
      const rest = [g.busy ? C.tr("{n} besetzt", { n: g.busy }) : "", g.out ? C.tr("{n} außer Betrieb", { n: g.out }) : ""].filter(Boolean).join(", ");
      row.append(el("span", "charge-plug-sub is-busy", rest));
    } else row.append(el("span", "charge-plug-free", pointsText(g.n)));
    list.append(row);
  }
  if (!list.children.length && st.points) list.append(Object.assign(el("div", "charge-plug"), { textContent: pointsText(st.points) }));
  if (list.children.length) parts.push(list);
  const price = fresh(s) ? priceText(s) : "";
  if (price) parts.push(el("p", "card-row", price));
  if (fresh(s)) parts.push(el("p", "charge-meta", C.tr("Stand {t}.", { t: timeText(s.at) }) + " Datenquelle: E-Control"));
  const where = (card.named ? [st.op, st.addr] : [st.addr]).filter(Boolean).join(". ");
  if (where) parts.push(el("p", "card-row", where));
  box.replaceChildren(...parts);
}

/* ---------- "Freie Ladestation in der Nähe": the list in the planner and during navigation ---------- */
let sheet = null;
const pick = { where: "me", kw: 0, plug: "", open: -1, list: [], seq: 0 };
try { Object.assign(pick, JSON.parse(localStorage.getItem("tv-charge") || "{}")); } catch {}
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
  const got = await liveFor(cand.map((c) => c.st));
  if (seq !== pick.seq) return;
  if (got) for (const c of pick.list) c.s = got.get(c.st);
  pick.got = !!got;
  renderSheet(got, false);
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
  sheet.append(head, where, filters, list, note);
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
    shown = free.length ? free : pick.list.some((c) => fresh(c.s)) ? pick.list.slice(0, 3) : pick.list;
  }
  shown = shown.slice(0, 8);
  list.replaceChildren(...(shown.length ? shown.map((c, i) => listRow(c, i)) : [el("li", "charge-empty", C.tr("Keine Ladestation gefunden. Andere Filter?"))]));
  note.textContent = !C.live ? ["Ob sie gerade frei sind, ist unbekannt.", "Live-Daten der Betreiber gibt es hier noch nicht.", "Nach Entfernung sortiert."].map((x) => C.tr(x)).join(" ")
    : loading ? C.tr("Stand wird geladen")
    : !got ? C.tr("Die Live-Daten sind gerade nicht erreichbar.") + " " + C.tr("Nach Entfernung sortiert.")
    : !pick.list.some((c) => fresh(c.s)) ? C.tr("Ob sie gerade frei sind, ist unbekannt.") + " " + C.tr("Nach Entfernung sortiert.")
    : pick.list.some((c) => freeCount(c.s) > 0) ? C.tr("Nur Stationen mit einem freien Punkt jetzt. Stand {t}.", { t: timeText(Math.min(...pick.list.filter((c) => c.s).map((c) => c.s.at))) }) + " Datenquelle: E-Control"
    : C.tr("Gerade ist hier keine Station als frei gemeldet. Die nächsten:");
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
  const right = fresh(s) ? (free ? C.tr("{free} von {n} frei", { free, n: s.pts.length }) : state === "out" ? C.tr("außer Betrieb") : C.tr("besetzt")) : C.tr("Stand unbekannt");
  const sub = [distText(c), bestPlug(st), fresh(s) && priceText(s) ? priceText(s) : st.op !== title(st) ? st.op : ""].filter(Boolean).join(", ");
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
export const isStop = () => !!watch.after;
async function checkWatch() {
  if (!watch.st || document.hidden || !C.navOn()) return;
  const st = watch.st, got = await liveFor([st]);
  if (watch.st !== st || !got) return;
  const s = got.get(st), was = watch.was;
  watch.was = s;
  // it had a free point (or nothing was known) and now reports none: say so, and offer the next free one
  if (fresh(s) && !freeCount(s) && (!fresh(was) || freeCount(was) > 0)) {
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
    el("h2", "", title(st) + ": " + C.tr("{free} von {n} frei", { free: 0, n: s.pts.length })),
    el("p", "", next ? [C.tr("Nächste freie: {name}, {d} von dort", { name: title(next.st), d: C.fmtDist(next.d) }), C.tr("{free} von {n} frei", { free: freeCount(next.s), n: next.s.pts.length }), bestPlug(next.st)].filter(Boolean).join(", ")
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
  warn.replaceChildren(head, acts);
  warn.hidden = false;
}
function hideWarn() { if (warn) warn.hidden = true; }

/* ---------- the blips: a small dot for free, occupied or unknown, from zoom 14, while the charging kind is picked ---------- */
let viewAt = 0, viewKey = "", viewSeq = 0;
export async function showBlips(on) {
  const map = C.map;
  if (!map.getSource("ev-state")) {
    map.addSource("ev-state", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "ev-state", type: "circle", source: "ev-state", minzoom: 14,
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 3.5, 17, 5.5], "circle-translate": [8, -8], "circle-translate-anchor": "viewport",
        "circle-color": ["match", ["get", "s"], "free", "#7CE6A2", "busy", "#FFB45E", "out", "#FF8A8A", "#0A121E"],
        "circle-stroke-width": ["match", ["get", "s"], "unknown", 2, 1.5], "circle-stroke-color": ["match", ["get", "s"], "unknown", "#AEBBCD", "#0A121E"] } });
  }
  const src = map.getSource("ev-state");
  if (!on || !C.live || map.getZoom() < 14) { if (!on) { src.setData({ type: "FeatureCollection", features: [] }); viewKey = ""; } return; }
  const b = map.getBounds(), key = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((v) => v.toFixed(3)).join(",");
  if (key === viewKey && Date.now() - viewAt < EVERY) return;
  if (document.hidden) return;
  viewKey = key; viewAt = Date.now();
  const seq = ++viewSeq, all = await stations();
  const inView = all.filter((st) => b.contains(st.pos) && !st.flag).slice(0, 300);
  const reading = await ask("bbox=" + key);
  if (seq !== viewSeq || !reading) return;
  src.setData({ type: "FeatureCollection", features: inView.filter((st) => st.evse.length).map((st) => ({ type: "Feature", geometry: { type: "Point", coordinates: st.pos }, properties: { s: stateOf(statusOf(st, reading)) } })) });
}
