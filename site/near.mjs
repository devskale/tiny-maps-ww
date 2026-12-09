// "In der Nähe": the map as text (docs/accessibility-plan.md, item 1; Bogen "tiny vienna", page "Barrierefreiheit").
// What is around the map's centre, or around you when your position is near it, as a real list: grouped by kind,
// nearest first, each with its distance and compass direction ("120 m nordöstlich") and an arrow that points there on
// the screen. A row opens the place's normal card. Stops show their next departures (the two nearest), chargers their
// live status (with E-Control's source beside it), places their opening state and whether a wheelchair gets in.
// The list follows the map: 1.5 s after a move ends it is worked out again (never while following, riding along,
// flying along or navigating), and one polite status line says what is nearest now, at most every 10 s and only when
// that changed. While the focus is on a row the rows are left as they are until it goes. A sheet of the page's sheet
// system (site/sheet.mjs, docs/sheets.md): beside the buttons on a computer, half and full on a phone, under a card
// opened from it. Loaded on its first use; app.js passes what it needs in setup.

const NEAR = 1500, FAR = 3000, WIDE = 25000;   // metres around the point: all kinds (a few of each), one kind (up to 25), a far view
const EACH = 3, ONE = 25, LIVE_STOPS = 2;
const SETTLE = 1500, QUIET = 10000, DEPS_FOR = 3 * 60e3;
// the kinds as the list groups them; a group without a name takes its one kind's name. "more": every other kind
// (the diet kinds repeat places that have a blip of their own and are left out)
const GROUPS = [
  // (the events on now or soon, site/events.mjs: not a kind of place, they come from app.js events)
  { id: "events", name: "Events", kinds: [] },
  { id: "stops", name: "Haltestellen", kinds: ["ubahn", "fernbahnhof", "bahnhof", "tram", "bus", "flughafen"] },
  { id: "sights", name: "Sehenswertes", kinds: ["sehenswert", "aussicht", "museum", "theater", "kirche"] },
  { id: "food", name: "Essen", kinds: ["restaurant", "wirtshaus", "kaffeehaus", "heuriger", "wuerstel", "kebab", "pizza", "fastfood", "eis", "baeckerei"] },
  { id: "wc", kinds: ["wc"] },
  { id: "apotheke", kinds: ["apotheke"] },
  { id: "laden", kinds: ["laden"] },
  { id: "more", name: "Mehr", kinds: null },
];
const DIETS = new Set(["vegan", "vegetarisch", "koscher", "halal"]);
const LISTED = new Set(GROUPS.flatMap((g) => g.kinds || []));
// the eight directions, each a whole sentence part so every language puts the distance where it belongs
const DIRS = ["{d} nördlich", "{d} nordöstlich", "{d} östlich", "{d} südöstlich", "{d} südlich", "{d} südwestlich", "{d} westlich", "{d} nordwestlich"];
const WHEEL = { yes: "rollstuhlgerecht", designated: "rollstuhlgerecht", limited: "teilweise rollstuhlgerecht", no: "nicht rollstuhlgerecht" };
const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>';
const LOCATE = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="10" r="2" fill="currentColor"/><path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3" stroke="currentColor" stroke-width="2"/></svg>';
const ARROW = '<svg viewBox="0 0 20 20" aria-hidden="true"><g fill="currentColor"><path d="M10 2 16.5 9.5 12 9.5 12 18 8 18 8 9.5 3.5 9.5z"/></g></svg>';

let C = null, sheet = null, body = null, status = null, where = null, mine = null;
const st = { css: null, group: "all", rows: [], key: "", ref: null, deps: [], depsUntil: 0, timer: 0, said: "", saidAt: 0, sayT: 0, seq: 0, back: null, charge: { key: "", at: 0, got: null } };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// (the parts of a row's name for a screen reader: the languages with their own comma get it)
const sep = () => (/^(ar|fa|ur)/.test(C.locale) ? "، " : ", ");
// a line's badge keeps its colour; where white letters on it are too faint (U3's orange: 2.8 to 1), they turn dark
function ink(b) {
  const m = /rgb\((\d+), (\d+), (\d+)/.exec(b.style.backgroundColor || "");
  if (!m) return b;
  const v = m.slice(1, 4).map((x) => +x / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], white = 1.05 / (L + 0.05), dark = (L + 0.05) / 0.0567;
  if (white < 4.5 && dark > white) b.style.color = "#0A121E";
  return b;
}

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  // (the panel is built once its look is there: drawn before, the sheet measured itself without it)
  const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css });
  st.css = new Promise((done) => { css.onload = css.onerror = done; });
  document.head.append(css);
  // (not while a card opened from a row is open: the map brought that place to its middle, the list stays as it was)
  C.map.on("moveend", () => { if (isOpen() && !(st.back && !document.getElementById("card")?.hidden)) soon(); });
  setInterval(depsTick, 60e3);
  // (the map turned: the arrows follow at once, nothing else changes)
  C.map.on("rotate", () => { if (isOpen()) turnArrows(); });
  // a card opened from a row closes again: the focus goes back to that row; the settings take the panel's place on a computer
  document.addEventListener("sheetchange", (e) => {
    const id = e.detail.sheet.el.id;
    if (id === "card" && !e.detail.open && isOpen() && st.back) setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body && !e.detail.sheet.el.contains(a)) return;
      const back = st.back; st.back = null; soon();
      (body.querySelector(`[data-key="${CSS.escape(back)}"]`) || sheet).focus({ preventScroll: true });
    }, 0);
    if (id === "settings" && e.detail.open && isOpen() && !C.phone()) close();
  });
}
export const isOpen = () => !!sheet && !sheet.hidden;
export function toggle() { if (isOpen()) close(); else open(); }
export async function open() {
  if (!sheet) { await st.css; if (!sheet) build(); }
  if (!C.phone() && !document.getElementById("settings")?.hidden) document.getElementById("settingsClose")?.click();
  sheet.classList.remove("expanded");
  sheet.hidden = false;
  document.body.classList.add("near-open");
  st.key = ""; st.said = ""; st.saidAt = 0;
  update(true);
  sheet.focus({ preventScroll: true });
}
export function close() {
  if (!sheet || sheet.hidden) return;
  sheet._sheet?.leaving();
  const back = sheet.contains(document.activeElement) || document.activeElement === document.body;
  sheet.hidden = true;
  document.body.classList.remove("near-open", "near-full");
  clearTimeout(st.timer); clearTimeout(st.sayT); st.seq++;
  if (back) C.button()?.focus({ preventScroll: true });
}

function build() {
  const t = C.tr;
  sheet = el("section", "near sheet"); sheet.id = "near"; sheet.hidden = true; sheet.tabIndex = -1;
  sheet.setAttribute("aria-labelledby", "nearTitle");
  const head = el("header", "near-head sheet-head"), titles = el("div", "near-titles");
  where = el("span", "near-where"); where.id = "nearWhere";
  const h = el("h2", "", t("In der Nähe")); h.id = "nearTitle";
  titles.append(where, h);
  const x = el("button", "near-close"); x.type = "button"; x.innerHTML = CLOSE; x.dataset.sheetX = "";
  x.setAttribute("aria-label", t("Schließen")); x.title = t("Schließen");
  x.addEventListener("click", close);
  // (around your position: the map's own location button finds you and brings the map there; the list follows the
  // map as always and says "Rund um deinen Standort" once its middle is near you)
  mine = el("button", "near-close near-mine"); mine.type = "button"; mine.innerHTML = LOCATE;
  mine.setAttribute("aria-label", t("Rund um deinen Standort")); mine.title = t("Rund um deinen Standort");
  mine.setAttribute("aria-pressed", "false");
  mine.addEventListener("click", () => C.locate?.());
  mine.hidden = !C.locate;
  const acts = el("div", "near-acts"); acts.append(mine, x);
  head.append(titles, acts);
  const chips = el("div", "near-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", t("Arten"));
  for (const g of [{ id: "all" }, ...GROUPS]) {
    const b = el("button", "near-chip", g.id === "all" ? t("Alle") : groupName(g)); b.type = "button"; b.dataset.group = g.id;
    b.addEventListener("click", () => pick(g.id));
    chips.append(b);
  }
  body = el("div", "near-body sheet-body");
  status = el("p", "sr-only"); status.setAttribute("role", "status");
  sheet.append(head, chips, body, status);
  document.getElementById("app").append(sheet);
  C.button()?.setAttribute("aria-controls", "near");
  C.makeSheet(sheet, {
    states: ["full", "half"], head: ".near-head", scrollers: ".near-body", drag: true, opener: () => C.button(),
    get: () => (sheet.classList.contains("expanded") ? "full" : "half"),
    set: (s) => { sheet.classList.toggle("expanded", s === "full"); document.body.classList.toggle("near-full", s === "full"); },
    close: () => close(),
  });
}
function groupName(g) {
  if (g.name) return C.tr(g.name);
  return C.cats().find((c) => c.key === g.kinds[0])?.label || g.kinds[0];
}
function pick(id) {
  st.group = id;
  for (const b of sheet.querySelectorAll(".near-chip")) b.setAttribute("aria-pressed", String(b.dataset.group === id));
  body.scrollTop = 0;
  st.key = "";
  update(true);
}

/* ---------- what is around ---------- */
// the point the list is about: your position when the map's centre is near it, else the centre
function refPoint() {
  const c = C.map.getCenter().toArray(), me = C.here();
  if (me && meters(me, c) < 400) return { pos: me.slice(), mine: true };
  return { pos: c, mine: false };
}
function meters(a, b) {
  const kx = 111320 * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * 110540);
}
const bearing = (a, b) => { const kx = Math.cos((a[1] * Math.PI) / 180); return ((Math.atan2((b[0] - a[0]) * kx, b[1] - a[1]) * 180) / Math.PI + 360) % 360; };
function groupOf(key) {
  for (const g of GROUPS) if (g.kinds?.includes(key)) return g.id;
  return DIETS.has(key) ? null : "more";
}
// every loaded place within reach, nearest first
function around(ref, reach) {
  const cats = C.cats(), [x, y] = ref.pos, kx = 111320 * Math.cos((y * Math.PI) / 180);
  const dx = reach / kx, dy = reach / 110540, out = [];
  for (const f of C.feats()) {
    const [lon, lat] = f.geometry.coordinates;
    if (lon < x - dx || lon > x + dx || lat < y - dy || lat > y + dy) continue;
    const cat = cats[f.properties.c], g = cat && groupOf(cat.key);
    if (!g) continue;
    const d = Math.hypot((lon - x) * kx, (lat - y) * 110540);
    if (d > reach) continue;
    out.push({ f, cat, g, d, b: bearing(ref.pos, [lon, lat]), name: f.properties.name || "" });
  }
  out.sort((a, b) => a.d - b.d);
  return out;
}
// the groups to show, each with its nearest rows (one per kind and name where a place is mapped twice close by: only
// against the few rows kept, so a far view with thousands of places stays quick) and how many it has in reach
function grouped(all, ref, reach) {
  const limit = st.group === "all" ? EACH : ONE;
  const groups = (st.group === "all" ? GROUPS : GROUPS.filter((g) => g.id === st.group)).map((g) => ({ g, rows: [], n: 0 }));
  const byId = new Map(groups.map((x) => [x.g.id, x]));
  // the events, nearest first, as rows like a place's: their kind, how far, and what they say on the map
  const ev = byId.get("events");
  if (ev && C.events) for (const { e, s, d, kind, icon } of C.events(ref.pos, reach)) {
    ev.n++;
    if (ev.rows.length < limit) ev.rows.push({ f: { ev: e, properties: { i: "ev:" + e.id, d: -1 }, geometry: { coordinates: e.p } }, cat: { key: "event", label: kind, icon }, g: "events", d, b: bearing(ref.pos, e.p), name: e.n, ev: e, evState: s });
  }
  for (const r of all) {
    const x = byId.get(r.g);
    if (!x) continue;
    x.n++;
    if (x.rows.length < limit && !x.rows.some((k) => k.cat === r.cat && k.name === r.name && meters(k.f.geometry.coordinates, r.f.geometry.coordinates) < 40)) x.rows.push(r);
  }
  return st.group === "all" ? groups.filter((x) => x.rows.length) : groups;
}
// nothing in reach: outside Austria the list has no places at all, and says so
const emptyText = (pos) => C.tr(C.world && !C.austria(pos) ? "Die Liste kennt bisher nur Orte in Österreich." : "Hier ist nichts in der Nähe. Verschieb die Karte oder wähl eine andere Art.");
const dirText = (r) => C.tr(DIRS[Math.round(r.b / 45) % 8], { d: C.fmtDist(r.d) });
const keyOf = (r) => `${r.f.properties.i}`;

// (the map asks for its places around the point first: a far view has only the landmarks)
function soon() {
  clearTimeout(st.timer);
  st.timer = setTimeout(() => update(false), SETTLE);
}
function update(first) {
  if (!isOpen()) return;
  if (!first && C.busy()) return;
  const ref = refPoint();
  st.ref = ref;
  // (a far view reaches further, up to 25 km: the landmarks around a whole country's middle; the places of the area
  // are fetched only for a street view's reach)
  const view = meters(C.map.getCenter().toArray(), C.map.getBounds().getNorthEast().toArray()) * 0.6;
  const reach = Math.max(st.group === "all" ? NEAR : FAR, Math.min(WIDE, view)), k = 111320 * Math.cos((ref.pos[1] * Math.PI) / 180);
  if (reach <= FAR) C.loadAround([ref.pos[0] - reach / k, ref.pos[1] - reach / 110540, ref.pos[0] + reach / k, ref.pos[1] + reach / 110540]);
  const groups = grouped(around(ref, reach), ref, reach);
  const shown = groups.flatMap((x) => x.rows);
  const key = `${st.group}|${shown.map((r) => keyOf(r) + ":" + Math.round(r.d / 10)).join(",")}`;
  where.textContent = C.tr(ref.mine ? "Rund um deinen Standort" : "Rund um die Kartenmitte");
  mine?.setAttribute("aria-pressed", ref.mine ? "true" : "false");
  if (first) for (const b of sheet.querySelectorAll(".near-chip")) b.setAttribute("aria-pressed", String(b.dataset.group === st.group));
  // (places of the area still on their way and nothing to show yet: asked again shortly)
  if (!shown.length && C.loading() && first !== "late") {
    body.replaceChildren(el("p", "near-empty", C.tr("suche...")));
    clearTimeout(st.timer); st.timer = setTimeout(() => update("late"), 800);
    return;
  }
  if (key === st.key) return;
  st.key = key; st.rows = shown;
  // (a row with the focus keeps it when the list is made anew: the same place's row, else the panel)
  const had = body.contains(document.activeElement) ? document.activeElement.dataset?.key || "" : null;
  render(groups);
  if (had !== null) (body.querySelector(`[data-key="${CSS.escape(had)}"]`) || sheet).focus({ preventScroll: true });
  // (the nearest of all shown, not the first group's first)
  const top = shown.reduce((a, r) => (!a || r.d < a.d ? r : a), null);
  say(top ? C.tr("{where}: am nächsten {name}, {dir}.", { where: where.textContent, name: top.name || top.cat.label, dir: dirText(top) }) : emptyText(ref.pos), first);
  // (more places may still be coming for this area: one more look when they are there)
  if (C.loading()) { clearTimeout(st.timer); st.timer = setTimeout(() => update(false), 900); }
}

/* ---------- the list ---------- */
function render(groups) {
  const seq = ++st.seq, many = st.group === "all", kids = [], live = [];
  st.deps = []; st.depsUntil = Date.now() + DEPS_FOR;
  for (const { g, rows, n } of groups) {
    if (many) {
      // (the heading alone, the button "Alle n" beside it: inside it, it became part of the heading's name)
      const h = el("div", "near-group"), title = el("h3", "", groupName(g));
      h.append(title);
      if (n > EACH) {
        const all = el("button", "near-all", C.tr("Alle {n}", { n: n.toLocaleString(C.locale) })); all.type = "button";
        all.setAttribute("aria-label", `${groupName(g)}: ${all.textContent}`);
        all.addEventListener("click", () => pick(g.id));
        h.append(all);
      }
      kids.push(h);
    }
    const list = el("ul", "near-list");
    list.setAttribute("aria-label", groupName(g));
    for (const r of rows) { const li = row(r); list.append(li); live.push([r, li]); }
    kids.push(list);
  }
  if (!kids.length) kids.push(el("p", "near-empty", emptyText(st.ref.pos)));
  const src = el("div", "near-source");
  kids.push(src);
  body.replaceChildren(...kids);
  // what only the details or a live reading know, row by row as it comes
  const divas = new Set();
  for (const [r, li] of live) {
    // (an event: what it says on the map, "bis 21:00", "ab 19:30")
    if (r.ev) { addBits(r, li, [[r.evState.label, r.evState.st === "live" ? "is-open" : "is-soon"]]); continue; }
    C.details(r.f).then((det) => {
      if (seq !== st.seq || !det) return;
      const [hours, , , , , wheel, lines, diva, buses] = det;
      const bits = [];
      const open = hours ? C.openNow(hours) : null;
      const soon = open !== null && C.openSoon ? C.openSoon(hours) : null;
      if (soon) bits.push([C.tr(soon.kind === "closes" ? "Schließt um {time}" : "Öffnet um {time}", { time: soon.at }), "is-soon"]);
      else if (open !== null) bits.push([C.tr(open ? "Jetzt offen" : "Jetzt geschlossen"), open ? "is-open" : "is-closed"]);
      if (WHEEL[wheel]) bits.push([C.tr(WHEEL[wheel]), ""]);
      const names = [lines, buses].filter(Boolean).join(" ").split(" ").filter(Boolean);
      if (names.length) bits.unshift([[...new Set(names)].join(", "), ""]);
      addBits(r, li, bits);
      // (one station's U-Bahn and bus blips share their departures: shown once, at the nearer)
      if (diva && r.g === "stops" && !divas.has(diva) && divas.size < LIVE_STOPS) { divas.add(diva); st.deps.push([r, li, diva]); departures(r, li, diva, seq); }
    }).catch(() => {});
  }
  const chargers = live.filter(([r]) => r.cat.key === "laden");
  if (chargers.length) chargeStatus(chargers, seq, src);
}
function row(r) {
  const li = el("li"), b = el("button", "near-row"); b.type = "button"; b.dataset.key = keyOf(r);
  const dir = el("span", "near-dir"); dir.innerHTML = ARROW; dir.dataset.b = String(r.b);
  turn(dir, r.b - C.map.getBearing());
  const main = el("span", "near-main");
  // (a name with a hyphen, "Maria-Theresien-Platz", stays whole on its line: the line breaks only between words)
  const nm = el("span", "near-name");
  for (const part of (r.name || r.cat.label).split(/(\s+)/)) {
    if (!part.includes("-")) { nm.append(part); continue; }
    const w = el("span", "", part); w.style.whiteSpace = "nowrap"; nm.append(w);
  }
  main.append(nm);
  const sub = el("span", "near-sub");
  if (r.name) sub.append(el("span", "", r.cat.label));
  main.append(sub);
  // the distance large, the direction under it: the language's own phrase, split where the distance stands
  const phrase = dirText(r), [before, after = ""] = C.tr(DIRS[Math.round(r.b / 45) % 8], { d: "\u0000" }).split("\u0000");
  const dist = el("span", "near-dist");
  dist.append(el("span", "near-m", C.fmtDist(r.d)), el("span", "near-way", (before + after).replace(/\s+/g, " ").trim()));
  dist.setAttribute("aria-hidden", "true");
  b.append(dir, main, dist);
  r.label = [r.name || r.cat.label, r.name ? r.cat.label : "", phrase].filter(Boolean);
  b.setAttribute("aria-label", r.label.join(sep()));
  r.deps = [];
  b.addEventListener("click", () => { st.back = keyOf(r); C.open(r.f); });
  li.append(b);
  return li;
}
function addBits(r, li, bits) {
  const sub = li.querySelector(".near-sub");
  for (const [text, cls] of bits) sub.append(el("span", cls, text));
  r.label.push(...bits.map(([text]) => text));
  name(r, li);
}
const name = (r, li) => li.firstChild.setAttribute("aria-label", [...r.label, ...r.deps].join(sep()));
// a stop's next departures (Wiener Linien, through the page's own api with its memory and its day's limit)
async function departures(r, li, diva, seq) {
  const data = await C.departures(diva);
  if (seq !== st.seq) return;
  li.querySelector(".near-deps")?.remove(); r.deps = [];
  const next = (data?.lines || []).filter((l) => l.mins?.length).sort((a, b) => a.mins[0] - b.mins[0]).slice(0, 3);
  if (!next.length) { name(r, li); return; }
  const box = el("span", "near-deps"), words = [];
  for (const l of next) {
    const m = l.mins[0], when = m <= 0 ? C.nowWord() : C.tr("in {n} min", { n: m });
    const d = el("span", "near-dep");
    d.append(ink(C.badge(l.line)), el("span", "", l.towards), el("span", l.live ? "near-min is-live" : "near-min", when));
    box.append(d);
    words.push(`${l.line} ${l.towards} ${when}`);
  }
  li.querySelector(".near-main").append(box);
  r.deps = words;
  name(r, li);
}
// the departures shown are asked again once a minute while the list is open and seen, for three minutes after it was
// made (as a station's card does: each is one request of the day's allowance); then they go, rather than grow old
function depsTick() {
  if (!isOpen() || document.hidden || !st.deps?.length) return;
  if (Date.now() < st.depsUntil) { for (const [r, li, diva] of st.deps) departures(r, li, diva, st.seq); return; }
  for (const [r, li] of st.deps) { li.querySelector(".near-deps")?.remove(); r.deps = []; name(r, li); }
  st.deps = [];
}
// chargers: free, occupied or out of order from E-Control's live reading, asked at most once a minute for one set
async function chargeStatus(list, seq, src, tries = 0) {
  const key = list.map(([r]) => keyOf(r)).join(","), c = st.charge;
  let got = c.key === key && Date.now() - c.at < 60e3 ? c.got : null;
  if (!got) {
    got = await C.chargers(list.map(([r]) => ({ pos: r.f.geometry.coordinates, name: r.name }))).catch(() => null);
    if (got?.some(Boolean)) Object.assign(c, { key, at: Date.now(), got });
  }
  if (seq !== st.seq || !got) return;
  // (stations the relay has not read yet: it reads them next, asked again in 15 s, three times at most)
  if (!got.some(Boolean)) { if (tries < 3) setTimeout(() => { if (seq === st.seq && isOpen()) chargeStatus(list, seq, src, tries + 1); }, 15e3); return; }
  let at = 0;
  list.forEach(([r, li], i) => {
    const s = got[i];
    if (!s) return;
    at = Math.max(at, s.at || 0);
    const text = s.free ? C.tr("{free} von {n} frei", { free: s.free, n: s.n }) : C.tr(s.state === "out" ? "außer Betrieb" : "besetzt");
    addBits(r, li, [[text, "is-" + (s.free ? "free" : s.state)]]);
  });
  if (at) { const note = C.chargeSource(at); if (note) src.replaceChildren(note); }
}
// (an arrow with a shaft: the player's notched arrow, turned, read as pointing elsewhere)
const turn = (dir, deg) => dir.querySelector("g")?.setAttribute("transform", `rotate(${Math.round(deg)} 10 10)`);
function turnArrows() {
  const b = C.map.getBearing();
  for (const d of body.querySelectorAll(".near-dir")) turn(d, +d.dataset.b - b);
}
// the status line: polite, only what changed, at most every 10 s (the last change waits for its turn)
function say(text, now) {
  clearTimeout(st.sayT);
  if (text === st.said) return;
  const wait = now ? 0 : st.saidAt + QUIET - Date.now();
  const go = () => { if (!isOpen()) return; st.said = text; st.saidAt = Date.now(); status.textContent = text; };
  if (wait <= 0) go(); else st.sayT = setTimeout(go, wait);
}
// (for a test: the rows as the list holds them)
export const _rows = () => st.rows.map((r) => ({ name: r.name || r.cat.label, kind: r.cat.key, d: Math.round(r.d), dir: dirText(r) }));
