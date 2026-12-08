// "Quellen": who put what on this map (Bogen "tiny vienna", page "Quellen"; the data in site/sources.mjs). A thank-you
// in the district names' script with the ten groups as blips and their counts, then two tabs: the sources behind what
// is on the screen now (by page, look, zoom, layers, language; it follows the map while open, in place), and all of
// them by group, each group folded. Each row: the source's blip, its name and what it gives (a link to the source),
// the credit its licence asks for word for word, and its licence as a chip (a link to the licence's text). At the end
// "Karte verbessern" and the links of the old sources line. A sheet of the page's sheet system (site/sheet.mjs,
// docs/sheets.md): a panel beside the legend on a computer, half and full on a phone. Loaded on its first use; app.js
// passes what it needs in setup (now(): the map's state as sources.mjs relevant() reads it).

const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>';
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let C = null, S = null, sheet = null, body = null, tabs = null, nowPanel = null, allPanel = null, legend = null;
const st = { css: null, data: null, tab: "now", open: new Set(), keyNow: "", keyAll: "", timer: 0, national: null };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const sr = (text) => el("span", "sr-only", text);
// text whose hyphenated words never break at their hyphen ("Öffi-Routen" stays on one line): no word is split
function words(node, text) {
  for (const part of String(text).split(/(\S*\p{L}-\p{L}\S*)/u)) {
    if (!part) continue;
    if (/\p{L}-\p{L}/u.test(part)) node.append(el("span", "src-nw", part)); else node.append(part);
  }
  return node;
}
const txt = (tag, cls, text) => words(el(tag, cls), text);

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css });
  st.css = new Promise((done) => { css.onload = css.onerror = done; });
  document.head.append(css);
  // (the data, with this module's own ?v=: the deploy's address)
  st.data = import(new URL("./sources.mjs" + new URL(import.meta.url).search, import.meta.url).href).then((m) => { S = m; });
  C.map.on("moveend", soon);
  C.map.on("idle", soon);
}
export const isOpen = () => !!sheet && !sheet.hidden;
export function toggle() { if (isOpen()) close(); else open(); }
export async function open() {
  await Promise.all([st.css, st.data]);
  if (C.world() && !st.national) await C.national().then((n) => { st.national = n || []; }, () => { st.national = []; });
  if (!sheet) build();
  st.keyNow = st.keyAll = "";
  pick("now", false);
  render();
  sheet.hidden = false;
  document.body.classList.add("sources-open");
  clearInterval(st.timer);
  // (what the map shows changes without a move too: a layer switched on, the trains' timetables loaded)
  st.timer = setInterval(() => { if (isOpen()) render(); }, 2000);
  sheet.focus({ preventScroll: true });
}
export function close() {
  if (!sheet || sheet.hidden) return;
  sheet._sheet?.leaving();
  const back = sheet.contains(document.activeElement) || document.activeElement === document.body;
  sheet.hidden = true;
  document.body.classList.remove("sources-open", "sources-full");
  clearInterval(st.timer);
  if (back) C.button()?.focus({ preventScroll: true });
}
function soon() { if (isOpen()) render(); }

/* ---------- the panel ---------- */
function build() {
  const t = C.tr;
  sheet = el("section", "src sheet"); sheet.id = "sources"; sheet.hidden = true; sheet.tabIndex = -1;
  sheet.setAttribute("aria-labelledby", "srcTitle");
  if (C.rtl) sheet.dir = "rtl";
  const head = el("header", "src-head sheet-head");
  const h = el("h2", "", t("Quellen")); h.id = "srcTitle";
  const x = el("button", "src-close"); x.type = "button"; x.innerHTML = CLOSE; x.dataset.sheetX = "";
  x.setAttribute("aria-label", t("Schließen")); x.title = t("Schließen");
  x.addEventListener("click", close);
  head.append(h, x);
  body = el("div", "src-body sheet-body");

  // the thank-you, with the groups as a small legend (each a button to its group under "Alle")
  const thanks = el("div", "src-thanks"), row = el("div", "src-thanks-row");
  const danke = el("p", "src-danke", t("Danke")), built = el("p", "src-built"); built.id = "srcBuilt";
  row.append(danke, built);
  legend = el("ul", "src-legend");
  for (const g of S.GROUPS) {
    const li = el("li"), b = el("button", "src-cell"); b.type = "button"; b.dataset.group = g.id;
    const pic = el("span", "src-cell-blip"); pic.innerHTML = S.blipSvg(g.id, g.icon);
    const label = el("span", "src-cell-label"), name = el("span", "src-cell-name", t(g.short)), n = el("span", "src-cell-n");
    label.append(name, n);
    b.append(pic, label);
    b.addEventListener("click", () => { pick("all", false); setOpen(g.id, true); const sec = allPanel.querySelector(`[data-group="${g.id}"]`); sec?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" }); sec?.querySelector(".src-grp-btn")?.focus({ preventScroll: true }); });
    li.append(b);
    legend.append(li);
  }
  thanks.append(row, legend);

  // the two tabs
  tabs = el("div", "src-tabs"); tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", t("Ansicht"));
  for (const [id, label] of [["now", t("Jetzt auf der Karte")], ["all", t("Alle")]]) {
    const b = el("button", "src-tab"); b.type = "button"; b.id = "srcTab-" + id; b.dataset.tab = id;
    b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "srcPanel-" + id);
    b.append(el("span", "src-tab-label", label), el("span", "src-tab-n"));
    b.addEventListener("click", () => pick(id, true));
    tabs.append(b);
  }
  tabs.addEventListener("keydown", (e) => {
    const list = [...tabs.querySelectorAll(".src-tab")], i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const fwd = C.rtl ? "ArrowLeft" : "ArrowRight", bwd = C.rtl ? "ArrowRight" : "ArrowLeft";
    const j = e.key === fwd ? (i + 1) % list.length : e.key === bwd ? (i + list.length - 1) % list.length : e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    pick(list[j].dataset.tab, true);
  });
  nowPanel = el("div", "src-panel"); nowPanel.id = "srcPanel-now";
  allPanel = el("div", "src-panel"); allPanel.id = "srcPanel-all";
  for (const [p, id] of [[nowPanel, "now"], [allPanel, "all"]]) { p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", "srcTab-" + id); }

  // the end: improve the map, and the links that stood in the old sources line
  const end = el("footer", "src-end");
  const fix = linkOut("src-fix", "https://www.openstreetmap.org/fixthemap", t("Karte verbessern"));
  const say = txt("p", "src-fix-note", t("Ein Fehler in der Karte? Du behebst ihn direkt in OpenStreetMap, für alle."));
  const nav = el("nav", "src-links"); nav.setAttribute("aria-label", t("Quellen"));
  nav.append(linkOut("", "https://github.com/marselnenaj/tiny-maps/tree/main/site/licenses", t("Lizenztexte")));
  // (the legal pages and the rest as the footer and the old line have them: a copy without legal pages has none here)
  for (const a of C.links()) nav.append(a);
  const vp = el("p", "src-vp"); vp.id = "srcVp";
  end.append(fix, say, nav, vp);

  body.append(thanks, tabs, nowPanel, allPanel, end);
  sheet.append(head, body);
  document.getElementById("app").append(sheet);
  C.button()?.setAttribute("aria-controls", "sources");
  C.makeSheet(sheet, {
    states: ["full", "half"], head: ".src-head", scrollers: ".src-body", opener: () => C.button(), outside: !C.phone(),
    get: () => (sheet.classList.contains("expanded") ? "full" : "half"),
    set: (s) => { sheet.classList.toggle("expanded", s === "full"); document.body.classList.toggle("sources-full", s === "full"); },
    close: () => close(),
  });
}
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// a link that opens in a new tab, and says so to a screen reader. The deploy's own files open in Safari from the iOS app
// (a page of the app would replace the map there): their full address
function linkOut(cls, href, text) {
  const a = el("a", cls);
  a.href = C.app && href.startsWith("/") ? "https://maps.nenaj.at" + href : href;
  a.target = "_blank"; a.rel = "noopener";
  if (text != null) a.append(text);
  a.append(sr(", " + C.tr("öffnet in neuem Tab")));
  return a;
}
function pick(id, focus) {
  st.tab = id;
  for (const b of tabs.querySelectorAll(".src-tab")) {
    const on = b.dataset.tab === id;
    b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus({ preventScroll: true });
  }
  nowPanel.hidden = id !== "now"; allPanel.hidden = id !== "all";
}

/* ---------- what is listed, what is on the screen ---------- */
function rows(ctx) {
  const rail = (ctx.rail?.length ? ctx.rail : S.RAIL_FALLBACK).map(S.railRow);
  const nat = ctx.world ? (st.national || []).map(S.nationalRow) : [];
  // (each in its group's place: the timetables after the set's own line, the countries' photos after the satellites)
  const out = [];
  for (const s of S.SOURCES) {
    out.push(s);
    if (s.id === "rail-set") out.push(...rail);
    if (s.id === "bluemarble") out.push(...nat);
  }
  return out.filter((s) => S.listed(s, ctx));
}
function render() {
  if (!sheet || !S) return;
  const ctx = C.now(), list = rows(ctx), t = C.tr;
  const here = list.filter((s) => S.relevant(s, ctx));
  // (in a photo look its pictures first, the ones on the screen now; then the groups in their order)
  if (ctx.mini?.on) here.sort((a, b) => (b.group === "luft") - (a.group === "luft"));
  const keyAll = list.map((s) => s.id).join(), keyNow = here.map((s) => s.id).join() + "|" + ctx.look + "|" + ctx.place;
  if (keyAll !== st.keyAll) {
    st.keyAll = keyAll;
    const built = document.getElementById("srcBuilt"); built.replaceChildren(); words(built, t("Ich habe diese Karte aus {n} Quellen gebaut, die andere frei teilen.", { n: count(list.length) }));
    for (const b of legend.querySelectorAll(".src-cell")) {
      const g = S.GROUPS.find((x) => x.id === b.dataset.group), n = list.filter((s) => s.group === g.id).length;
      b.querySelector(".src-cell-n").textContent = count(n);
      b.setAttribute("aria-label", t("{group}: {n}", { group: t(g.name), n: count(n) }));
      b.parentElement.hidden = !n;
    }
    tabs.querySelector('[data-tab="all"] .src-tab-n').textContent = count(list.length);
    keep(allPanel, () => renderAll(list));
  }
  if (keyNow !== st.keyNow) {
    st.keyNow = keyNow;
    tabs.querySelector('[data-tab="now"] .src-tab-n').textContent = count(here.length);
    keep(nowPanel, () => renderNow(here, ctx));
  }
  const vp = C.screen?.();
  document.getElementById("srcVp").textContent = vp || "";
}
const count = (n) => n.toLocaleString(C.locale);
// a part of the panel made anew where it stands: the scroll stays, and the focus on the same row or button
function keep(part, make) {
  const a = document.activeElement, inside = part.contains(a);
  const key = inside ? a.closest("[data-key]")?.dataset.key : null, which = inside ? [...(a.closest("[data-key]")?.querySelectorAll("a, button") || [])].indexOf(a) : -1;
  const top = body.scrollTop;
  make();
  body.scrollTop = top;
  if (key) {
    const back = part.querySelector(`[data-key="${CSS.escape(key)}"]`);
    const f = back ? back.querySelectorAll("a, button")[which] || back.querySelector("a, button") : null;
    (f || sheet).focus({ preventScroll: true });
  } else if (inside) sheet.focus({ preventScroll: true });
}
function renderNow(here, ctx) {
  const t = C.tr;
  const why = ctx.voice ? t("{place} im {look}-Look, Ansagen auf {language}", { place: ctx.place, look: t(ctx.lookName), language: ctx.language })
    : t("{place} im {look}-Look", { place: ctx.place, look: t(ctx.lookName) });
  const p = txt("p", "src-why", why), h = el("h3", "sr-only", t("Jetzt auf der Karte")), ul = el("ul", "src-list");
  for (const s of here) ul.append(row(s));
  nowPanel.replaceChildren(p, h, ul);
}
function renderAll(list) {
  const t = C.tr, parts = [];
  for (const g of S.GROUPS) {
    const mine = list.filter((s) => s.group === g.id);
    if (!mine.length) continue;
    const open = st.open.has(g.id);
    const sec = el("section", "src-grp" + (open ? " is-open" : "")); sec.dataset.group = g.id; sec.dataset.key = "grp-" + g.id;
    const h = el("h3", "src-grp-h"), b = el("button", "src-grp-btn"); b.type = "button";
    b.setAttribute("aria-expanded", String(open)); b.setAttribute("aria-controls", "srcGrp-" + g.id);
    const pic = el("span", "src-blip"); pic.innerHTML = S.blipSvg(g.id, g.icon);
    const text = el("span", "src-grp-text"), name = txt("span", "src-grp-name", t(g.name));
    const names = mine.map(S.shortName), sum = txt("span", "src-grp-sum", names.length > 3
      ? t("{a}, {b}, {c} und {n} weitere", { a: names[0], b: names[1], c: names[2], n: count(names.length - 3) }) : names.join(", "));
    sum.dir = "auto";
    text.append(name, sum);
    const n = el("span", "src-grp-n", count(mine.length)), chev = el("span", "src-grp-chev"); chev.innerHTML = CHEVRON;
    b.append(pic, text, n, chev);
    b.addEventListener("click", () => setOpen(g.id, !st.open.has(g.id)));
    h.append(b);
    const wrap = el("div", "src-grp-body"); wrap.id = "srcGrp-" + g.id;
    const inner = el("div", "src-grp-inner"), ul = el("ul", "src-list");
    for (const s of mine) ul.append(row(s));
    inner.append(ul); wrap.append(inner);
    if (!open) wrap.inert = true;
    sec.append(h, wrap);
    parts.push(sec);
  }
  allPanel.replaceChildren(...parts);
}
function setOpen(id, open) {
  if (open) st.open.add(id); else st.open.delete(id);
  const sec = allPanel.querySelector(`.src-grp[data-group="${id}"]`);
  if (!sec) return;
  sec.classList.toggle("is-open", open);
  sec.querySelector(".src-grp-btn").setAttribute("aria-expanded", String(open));
  sec.querySelector(".src-grp-body").inert = !open;
}
// one source: its blip, the text block (a link to the source: name, what it gives, its credit) and its licence's chip
function row(s) {
  const t = C.tr, li = el("li", "src-row"); li.dataset.key = s.id;
  const pic = el("span", "src-blip"); pic.innerHTML = S.blipSvg(s.group, s.icon);
  const main = el("div", "src-main");
  const a = linkOut("src-link", s.href, null);
  const name = txt("span", "src-name", s.name); name.dir = "auto";
  const what = txt("span", "src-what", t(s.what));
  a.prepend(name, what);
  // (the credit word for word, never translated: only OpenStreetMap's is said in the reader's language, as it asks)
  const credit = s.creditKey ? "©︎ " + t(s.creditKey) : s.logo ? null : s.credit;
  if (credit) { const c = txt("span", "src-credit", credit); c.dir = "auto"; what.after(c); }
  main.append(a);
  if (s.logo) {
    const line = el("span", "src-logo-line"), logo = linkOut("src-logo", s.href, null);
    const img = el("img"); img.src = s.logo.src; img.alt = s.logo.alt; img.width = s.logo.width; img.height = s.logo.height;
    logo.prepend(img);
    const c = txt("span", "src-credit", s.credit); c.dir = "auto";
    line.append(logo, c);
    main.append(line);
  }
  if (s.lic) {
    const name = S.TRANSLATED_LICENCES.has(s.lic.name) ? t(s.lic.name) : s.lic.name;
    const chip = el("a", "src-chip"); chip.href = C.app && s.lic.href.startsWith("/") ? "https://maps.nenaj.at" + s.lic.href : s.lic.href;
    chip.target = "_blank"; chip.rel = "noopener";
    const label = el("span", "", name); label.setAttribute("aria-hidden", "true");
    chip.append(label, sr(t("Lizenz: {name}", { name }) + ", " + t("öffnet in neuem Tab")));
    main.append(chip);
  }
  li.append(pic, main);
  return li;
}
