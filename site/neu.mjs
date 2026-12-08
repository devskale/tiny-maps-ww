// What's new after an update (docs/whats-new.md, Bogen "tiny vienna", page "Neu in dieser Version"):
// - The highlights come from CHANGELOG.md, written by hand in German and English per day, one or two of a day marked
//   big (scripts/whatsnew.py, /data/whats-new.json). Other languages read the English lines.
// - After an update with at least one big highlight the visitor has not seen, a small pill "Neu in dieser Version"
//   comes once at the top; a tap opens a sheet with the big ones first and the others under "Außerdem neu". Never on
//   a first visit, never while navigating, riding or flying along, never beside the update pill, never twice.
// - Everything else is quiet: "Was ist neu" in the settings lists the recent days, big ones first.
// The device keeps one entry, tv-neu: the newest day seen and how many of its lines ({"d":"2026-12-08","n":6}), and
// "off":1 when the note is switched off. New lines of a day go at the top of its block, so a line added later counts
// as new and a reworded one does not.

export const KEY = "tv-neu";
const MAX = 8;
const DOT = '<span class="neu-dot" aria-hidden="true"></span>';
const CHEV = '<svg viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 14.2 9.8 21.5 12 14.2 14.2 12 21.5 9.8 14.2 2.5 12 9.8 9.8Z" fill="#fff"/></svg>';

let C = null, data = null, sheet = null, opener = null, pill = null, pillTimer = 0, pending = null, waiting = 0;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  if (typeof document === "undefined" || !ctx.css) return;
  // (the pill is measured once it is up: only with its stylesheet loaded)
  const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css });
  C.styled = new Promise((done) => { link.onload = link.onerror = done; });
  document.head.append(link);
}

/* ---------- what is new for this visitor (pure: scripts/test_whatsnew.mjs) ---------- */
// the lines not seen yet, newest day first: every line of a day after the one remembered, and of that day the lines
// added at its top since
export function unseen(days, mark) {
  const out = [];
  for (const day of days) {
    let items = day.items || [];
    if (mark?.d) {
      if (day.d < mark.d) break;
      if (day.d === mark.d) items = items.slice(0, Math.max(0, items.length - (mark.n | 0)));
    }
    for (const it of items) out.push({ ...it, d: day.d });
  }
  return out;
}
// what to do now: { show: {big, rest} or null, save: the entry to keep or null }. mark: the entry (null: none yet,
// undefined: the browser keeps nothing, then nothing at all). been: this device was here before this visit (a visitor
// from before this note has no entry: the newest day is new for them, nothing older)
export function decide(days, mark, been, on) {
  if (mark === undefined || !days?.length) return { show: null, save: null };
  const top = { d: days[0].d, n: (days[0].items || []).length, ...(mark?.off ? { off: 1 } : {}) };
  const same = mark && mark.d === top.d && mark.n === top.n;
  const base = mark?.d ? mark : been ? { d: top.d, n: 0 } : null;
  if (!base || !on) return { show: null, save: same ? null : top };
  const list = unseen(days, base);
  if (!list.some((x) => x.big)) return { show: null, save: same ? null : top };
  const big = list.filter((x) => x.big).slice(0, MAX);
  return { show: { big, rest: list.filter((x) => !x.big).slice(0, MAX - big.length) }, save: top };
}

/* ---------- the device's entry ---------- */
export function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && typeof v === "object" ? v : null; } catch { return undefined; }
}
function save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} }
// the switch in the settings: off keeps the day seen, so switching on again later brings no pile of old lines
export function setOn(on) {
  const m = read();
  if (m === undefined) return;
  const v = { ...(m || {}) };
  if (on) delete v.off; else v.off = 1;
  save(v);
}

async function load() {
  if (data) return data;
  try { const r = await fetch(C.data); data = r.ok ? await r.json() : null; } catch { data = null; }
  if (!Array.isArray(data?.days)) data = { days: [] };
  return data;
}

/* ---------- once the map has started: the pill, when there is something big ---------- */
export async function check() {
  const mark = read();
  if (mark === undefined) return;
  const { days } = await load();
  await C.styled;
  const r = decide(days, mark, C.been, !mark?.off);
  if (!r.show) { if (r.save) save(r.save); return; }
  pending = r;
  whenCalm();
}
// (not while navigating, riding or flying along, a question is open or the update pill is there: asked again later;
// the entry is written only once the pill is on the screen)
function whenCalm() {
  clearTimeout(waiting);
  if (!pending || pill) return;
  if (document.hidden || C.busy() || document.querySelector(".update-pill")) { waiting = setTimeout(whenCalm, 20000); return; }
  const r = pending;
  pill = el("button", "neu-pill");
  pill.type = "button";
  pill.setAttribute("aria-haspopup", "dialog");
  pill.innerHTML = DOT;
  pill.append(el("span", "", C.tr("Neu in dieser Version")));
  pill.insertAdjacentHTML("beforeend", CHEV);
  pill.addEventListener("click", () => open(r.show, pill));
  C.app.append(pill);
  // (hidden where it would stand, over the search, the planner on a computer or the legend on a phone: taken away
  // again and asked later, nothing written)
  if (!pill.getClientRects().length) { pill.remove(); pill = null; waiting = setTimeout(whenCalm, 20000); return; }
  save(r.save);
  pending = null;
  // it goes with a tap, when a navigation, a ride or a flight begins, when the update pill comes, or after two minutes
  // on the screen (a question or a menu over it only makes it wait)
  let seen = 0;
  pillTimer = setInterval(() => {
    if (!pill || (sheet && !sheet.hidden && opener === pill)) return;
    if (C.moving() || document.querySelector(".update-pill")) { dropPill(); return; }
    if (!document.hidden && pill.getClientRects().length && !C.busy()) seen += 3000;
    if (seen >= 120000) dropPill();
  }, 3000);
}
function dropPill() {
  clearInterval(pillTimer);
  const p = pill;
  pill = null;
  if (!p) return;
  const had = document.activeElement === p;
  p.remove();
  if (had) C.focusMap?.();
}

/* ---------- the sheet: from the pill (what is new for you) or from the settings (the recent days) ---------- */
const text = (it) => (C.lang === "de" ? it.de : it.en) || it.en || it.de || "";
const day = (d) => { try { return new Intl.DateTimeFormat(C.locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T12:00:00Z")); } catch { return d; } };
function list(items, small) {
  const ul = el("ul", "legal-ask-list neu-list" + (small ? " is-small" : " neu-big"));
  // (a word with a hyphen, "U-Bahn", "3D-Modelle", stays whole on its line: never split at the hyphen)
  for (const it of items) {
    const li = el("li");
    for (const part of text(it).split(/(\S+-\S+)/)) if (part) li.append(/-/.test(part) && !/\s/.test(part) ? el("span", "neu-nb", part) : part);
    ul.append(li);
  }
  return ul;
}
function makeEl() {
  if (sheet) return sheet;
  sheet = el("section", "legal-ask neu-sheet sheet sheet-grip");
  sheet.id = "neuSheet";
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-labelledby", "neuTitle");
  sheet.hidden = true;
  document.body.append(sheet);
  C.makeSheet(sheet, { kind: "top", head: ".legal-ask-head", scrollers: ".legal-ask-body", foot: ".legal-ask-acts", outside: true,
    opener: () => opener, close: () => close() });
  return sheet;
}
function close() {
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  // (the pill has done its work: it goes once the focus is back on it, the focus then on the map)
  if (opener === pill) requestAnimationFrame(dropPill);
}
function fill(label, title, body) {
  const s = makeEl();
  const head = el("header", "legal-ask-head"), mark = el("span", "neu-mark"), box = el("div"), h2 = el("h2", "", title);
  mark.innerHTML = MARK;
  h2.id = "neuTitle";
  box.append(el("span", "legal-ask-label", label), h2);
  head.append(mark, box);
  const more = el("p", "legal-ask-more"), a = el("a", "", C.tr("Alle Änderungen"));
  a.href = C.changelog; a.target = "_blank"; a.rel = "noopener";
  more.append(a);
  const main = el("div", "legal-ask-body sheet-body");
  main.append(...body, more);
  const acts = el("div", "legal-ask-acts"), ok = el("button", "legal-ask-yes", C.tr("OK"));
  ok.type = "button";
  // (as Esc or the back step: the focus goes back to what opened it)
  ok.addEventListener("click", () => { if (s._sheet?.dismiss) s._sheet.dismiss("x"); else close(); });
  acts.append(ok);
  s.replaceChildren(head, main, acts);
  s.hidden = false;
  // (the focus on OK, not on the link above it: the sheets' own rule takes the first link)
  ok.focus({ preventScroll: true, focusVisible: false });
}
// from the pill: the big lines first, then the others
function open(show, from) {
  opener = from;
  const days = [...show.big, ...show.rest].map((x) => x.d).sort();
  const body = [list(show.big, false)];
  if (show.rest.length) body.push(el("p", "neu-sub", C.tr("Außerdem neu")), list(show.rest, true));
  fill(day(days.at(-1)), C.tr("Neu in dieser Version"), body);
}
// from the settings: the recent days, each with its big lines first
export async function openAll(from) {
  const { days } = await load();
  opener = from;
  const body = [];
  for (const d of days) {
    const items = d.items || [];
    body.push(el("p", "neu-sub", day(d.d)));
    if (items.some((x) => x.big)) body.push(list(items.filter((x) => x.big), false));
    if (items.some((x) => !x.big)) body.push(list(items.filter((x) => !x.big), true));
  }
  if (!days.length) body.push(el("p", "legal-ask-more", C.tr("Gerade nicht verfügbar. Lade die Seite neu.")));
  fill("tiny maps", C.tr("Was ist neu"), body);
}
