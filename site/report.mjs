// "Stimmt etwas nicht?" in a place's card: a short sheet with one-tap reasons and an optional text, sent as an
// anonymous OpenStreetMap Note at the place's position, for the volunteers who keep the map (and so this one) right.
// Loaded the first time the action is used. Bogen: file "tiny vienna", page "Fehler melden".
//
// What goes out: the place's position (not the person's), and a plain-text note written for mappers: the reason, the
// place's name and kind, its OSM element when known, the person's own words and where it came from. No account, no
// cookies (credentials: "omit"). The browser sends its own User-Agent and the page's origin as Referer; the note text
// names the app, as the API usage policy asks for an identifiable client.
//
// Guards (on this device, localStorage): at most HOURLY notes an hour, one per place a day, "Anderes" only with a
// text, nothing sent without the button.

// The OSM API the notes go to. GO-LIVE: "https://api.openstreetmap.org" (already in the pages' connect-src).
// During development the test server: notes made there are not on the real map.
const LIVE_API = "https://api.openstreetmap.org";
export const API = "https://api.openstreetmap.org";
// where a created note is shown (the test server shows its own); element and editor links always go to the real map
const NOTE_WEB = API === LIVE_API ? "https://www.openstreetmap.org" : API;
const OSM_WEB = "https://www.openstreetmap.org";
const MAX_TEXT = 500;
const HOURLY = 5;
const HOUR = 3600e3, DAY = 24 * HOUR;
const STORE = "tv-osm-notes";
const STATIONS = new Set(["ubahn", "fernbahnhof", "bahnhof", "tram", "bus"]);

const REASONS = [
  { key: "gone", de: "Gibt es nicht mehr", en: "Reported as closed or no longer there" },
  { key: "hours", de: "Öffnungszeiten falsch", en: "Reported: the opening hours are wrong" },
  { key: "name", de: "Name oder Adresse falsch", en: "Reported: the name or address is wrong" },
  { key: "other", de: "Anderes", en: "Reported: something is wrong here" },
];
const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>';

let C = null;        // the page's helpers (setup)
let sheet = null;    // the sheet's elements, built once
let cur = null;      // { place, reason, ref, busy, done }

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css }));
  addEventListener("resize", place);
  // (the keyboard coming and going: the room above it is the sheet's)
  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(place).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });   // (--kb: another keyboard height)
  visualViewport?.addEventListener("resize", place);
}

/* ---------- what this device has sent: [time, [place keys], note id] for the last day ---------- */
function sent() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(STORE)) || []; } catch {}
  const now = Date.now();
  return Array.isArray(list) ? list.filter((x) => Array.isArray(x) && now - x[0] < DAY) : [];
}
function remember(keys, id) {
  const list = sent();
  list.push([Date.now(), keys, id]);
  try { localStorage.setItem(STORE, JSON.stringify(list)); } catch {}
}
// the place as this device knows it: where it is (about 10 m) with its name, and its OSM element once that is known
// (a note sent before the element came in still counts for the place)
const placeKeys = (p, ref) => [`${p.pos[0].toFixed(4)},${p.pos[1].toFixed(4)},${p.name || ""}`, ...(ref ? [ref] : [])];
function blocked(keys) {
  const list = sent(), now = Date.now();
  const same = list.find((x) => Array.isArray(x[1]) && x[1].some((k) => keys.includes(k)));
  if (same) return { kind: "place", id: same[2] };
  const hour = list.filter((x) => now - x[0] < HOUR);
  if (hour.length >= HOURLY) return { kind: "hour", n: hour.length, at: Math.min(...hour.map((x) => x[0])) + HOUR };
  return null;
}

/* ---------- the note's text, in English for mappers anywhere ---------- */
const refUrl = (ref) => `${OSM_WEB}/${{ n: "node", w: "way", r: "relation" }[ref[0]]}/${ref.slice(1)}`;
export function noteText({ place, reason, text, ref, lang, host }) {
  const r = REASONS.find((x) => x.key === reason);
  const kind = place.kindEn ? ` (category on the map: ${place.kindEn})` : "";
  const lines = [`${r.en}: ${place.name ? `"${place.name}"` : "a place"}${kind}`];
  if (ref) lines.push(`OSM element: ${refUrl(ref)}` + (STATIONS.has(place.kind) ? " (one of the stop's elements)" : ""));
  else lines.push("The OSM element is not known: the note is at the place's position on the map.");
  if (text) lines.push(`Visitor's words${lang && lang !== "en" ? ` (${lang})` : ""}: ${text}`);
  lines.push(`Sent by a visitor of the map tiny maps, via ${host}. Not checked on the ground by the app: please verify before editing.`);
  return lines.join("\n");
}
// the person's words as plain text: no control characters, at most MAX_TEXT characters
const clean = (s) => [...String(s || "").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").replace(/\s+\n/g, "\n").trim()].slice(0, MAX_TEXT).join("");

/* ---------- links for experienced mappers ---------- */
const editUrl = (place, ref) => ref
  ? `${OSM_WEB}/edit?editor=id&${{ n: "node", w: "way", r: "relation" }[ref[0]]}=${ref.slice(1)}`
  : `${OSM_WEB}/edit?editor=id#map=19/${place.pos[1].toFixed(6)}/${place.pos[0].toFixed(6)}`;
const newNoteUrl = (place) => `${OSM_WEB}/note/new#map=19/${place.pos[1].toFixed(6)}/${place.pos[0].toFixed(6)}`;

/* ---------- the sheet ---------- */
function build() {
  const t = C.tr;
  const root = el("section", "report sheet");
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "false");
  root.id = "report";
  const head = el("header", "report-head sheet-head");
  const titles = el("div", "report-titles");
  const title = el("h2", null, t("Stimmt etwas nicht?"));
  title.id = "reportTitle";
  const sub = el("p", "report-sub"); sub.dir = "auto";
  titles.append(title, sub);
  const x = el("button", "report-close");
  x.type = "button"; x.innerHTML = CLOSE; x.setAttribute("aria-label", t("Schließen")); x.title = t("Schließen"); x.dataset.sheetX = "";
  x.addEventListener("click", () => { close(); C.opener?.()?.focus(); });
  head.append(titles, x);
  root.setAttribute("aria-labelledby", "reportTitle");

  // the form: reasons, words, the public note's notice, send
  const form = el("div", "report-form");
  const reasons = el("div", "report-reasons");
  reasons.setAttribute("role", "radiogroup");
  reasons.setAttribute("aria-labelledby", "reportTitle");
  const btns = REASONS.map((r) => {
    const b = el("button", "report-reason");
    b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false"); b.dataset.reason = r.key;
    b.append(el("span", "report-dot"), el("span", null, t(r.de)));
    b.addEventListener("click", () => choose(r.key));
    return b;
  });
  reasons.append(...btns);
  // arrow keys move within the reasons, as in a radio group
  reasons.addEventListener("keydown", (e) => {
    const i = btns.indexOf(document.activeElement);
    if (i < 0 || !["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) return;
    e.preventDefault();
    const j = (i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : btns.length - 1)) % btns.length;
    btns[j].focus(); choose(REASONS[j].key);
  });
  const words = el("label", "report-words");
  const wordsHead = el("span", "report-words-head");
  const count = el("span", "report-count");
  wordsHead.append(el("span", null, t("Was weißt du? (freiwillig)")), count);
  const area = el("textarea");
  area.maxLength = MAX_TEXT; area.rows = 3; area.dir = "auto"; area.id = "reportText";
  area.setAttribute("autocomplete", "off");
  area.addEventListener("input", () => { if (cur) cur.text = area.value; render(); });
  words.append(wordsHead, area);
  const hint = el("p", "report-hint", t("Wird als öffentliche Notiz auf openstreetmap.org gespeichert. Freiwillige prüfen sie und korrigieren die Karte. Schreib keine persönlichen Daten hinein."));
  const msg = el("p", "report-msg"); msg.hidden = true; msg.setAttribute("aria-live", "polite");
  const send = el("button", "report-send", t("Notiz senden"));
  send.type = "button";
  send.addEventListener("click", submit);
  form.append(reasons, words, hint, msg);

  // after sending: the note as it now stands on openstreetmap.org
  const done = el("div", "report-done"); done.hidden = true;
  const doneText = el("p", "report-done-text", t("Freiwillige von OpenStreetMap schauen sie sich an. Wird die Karte korrigiert, kommt die Änderung mit dem nächsten Update auch hierher."));
  const fig = el("figure", "report-note");
  const cap = el("figcaption");
  const body = el("p", "report-note-text"); body.dir = "auto";
  fig.append(cap, body);
  const view = el("a", "report-view", t("Notiz auf openstreetmap.org ansehen"));
  view.target = "_blank"; view.rel = "noopener";
  done.append(doneText, fig, view);

  const foot = el("div", "report-foot");
  const edit = el("a", "report-edit", t("In OpenStreetMap bearbeiten"));
  edit.target = "_blank"; edit.rel = "noopener";
  const cancel = el("button", "report-cancel", t("Abbrechen"));
  cancel.type = "button";
  cancel.addEventListener("click", () => { close(); C.opener?.()?.focus(); });
  foot.append(edit, cancel);

  // head, body, foot (docs/sheets.md): only the body scrolls, the send button and the links stay under it
  const scroller = el("div", "report-body sheet-body");
  scroller.append(form, done);
  const acts = el("div", "report-acts sheet-foot");
  acts.append(send, foot);
  root.append(head, scroller, acts);
  document.body.append(root);
  // one of the page's sheets: it lies on top of the card, with Esc, the back step, a tap outside and a swipe down
  C.makeSheet?.(root, { kind: "top", outside: true, head: ".report-head", opener: () => C.opener?.(), close: () => close() });
  return { root, title, sub, btns, area, count, hint, msg, send, form, done, cap, body, view, edit, cancel };
}

function choose(key) {
  if (!cur || cur.busy || cur.done) return;
  cur.reason = key;
  cur.error = null;
  render();
}

// the sheet as the state says: chosen reason, counter, what blocks sending, the result
function render() {
  if (!sheet || !cur) return;
  const t = C.tr, s = sheet, text = clean(cur.text);
  for (const b of s.btns) {
    const on = b.dataset.reason === cur.reason;
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on || (!cur.reason && b === s.btns[0]) ? 0 : -1;
  }
  s.count.textContent = `${[...(cur.text || "")].length} / ${MAX_TEXT}`;
  s.form.hidden = !!cur.done;
  s.send.hidden = !!cur.done;
  s.done.hidden = !cur.done;
  s.cancel.hidden = !!cur.done;
  s.title.textContent = t(cur.done ? "Danke, Notiz gesendet" : "Stimmt etwas nicht?");
  s.root.classList.toggle("is-done", !!cur.done);
  s.edit.href = editUrl(cur.place, cur.ref);
  // what keeps the button from sending, said in the message line
  const block = cur.done ? null : blocked(placeKeys(cur.place, cur.ref));
  let say = null, kind = "";
  if (cur.error === "net") { say = [t("Senden hat nicht geklappt"), t("OpenStreetMap ist gerade nicht erreichbar. Dein Text bleibt hier, versuch es gleich noch einmal oder melde es direkt auf openstreetmap.org.")]; kind = "error"; }
  else if (cur.error === "refused") { say = [t("Senden hat nicht geklappt"), t("OpenStreetMap hat die Notiz gerade nicht angenommen. Versuch es später noch einmal oder melde es direkt auf openstreetmap.org.")]; kind = "error"; }
  else if (block?.kind === "place") say = [null, t("Für diesen Ort hast du heute schon eine Notiz geschickt.")];
  else if (block?.kind === "hour") say = [null, t("Du hast in der letzten Stunde schon {n} Notizen geschickt. Die nächste geht ab {time}.", { n: block.n, time: new Date(block.at).toLocaleTimeString(C.locale, { hour: "2-digit", minute: "2-digit" }) })];
  else if (cur.reason === "other" && !text && cur.triedOther) { say = [null, t("Bei „Anderes“ schreib bitte kurz dazu, was nicht stimmt.")]; kind = "hint"; }
  s.msg.hidden = !say;
  s.msg.className = "report-msg" + (kind ? " is-" + kind : "");
  s.msg.replaceChildren();
  if (say) {
    if (say[0]) s.msg.append(el("b", null, say[0]));
    s.msg.append(document.createTextNode(say[1]));
    if (block?.kind === "place" && Number.isSafeInteger(block.id)) {
      const a = el("a", null, t("Notiz {n} ansehen", { n: block.id }));
      a.href = `${NOTE_WEB}/note/${block.id}`; a.target = "_blank"; a.rel = "noopener";
      s.msg.append(" ", a);
    }
    if (kind === "error") {
      const a = el("a", null, t("Auf openstreetmap.org melden"));
      a.href = newNoteUrl(cur.place); a.target = "_blank"; a.rel = "noopener";
      s.msg.append(" ", a);
    }
  }
  const ready = !!cur.reason && !(cur.reason === "other" && !text);
  s.send.disabled = cur.busy || !!block;
  s.send.setAttribute("aria-disabled", String(!ready || s.send.disabled));
  s.send.classList.toggle("is-off", !ready || s.send.disabled);
  s.send.textContent = t(cur.busy ? "Wird gesendet" : cur.error ? "Nochmal senden" : "Notiz senden");
  if (cur.done) {
    const id = cur.done.id, at = cur.place.pos;
    s.cap.textContent = id ? t("Notiz {n} auf openstreetmap.org", { n: id }) : "openstreetmap.org";
    s.body.textContent = cur.done.text;
    s.view.href = id ? `${NOTE_WEB}/note/${id}` : `${NOTE_WEB}/#map=19/${at[1].toFixed(6)}/${at[0].toFixed(6)}&layers=N`;
  }
  place();
}

async function submit() {
  if (!cur || cur.busy || cur.done) return;
  const text = clean(cur.text);
  if (!cur.reason) { sheet.btns[0].focus(); return; }
  if (cur.reason === "other" && !text) { cur.triedOther = true; render(); sheet.area.focus(); return; }
  const me = cur;
  me.busy = true; me.error = null; render();
  // the element's link belongs in the note: wait a moment for it when its area's file is still coming
  if (!me.refDone) await Promise.race([me.refP, new Promise((ok) => setTimeout(ok, 2000))]);
  const keys = placeKeys(me.place, me.ref);
  if (blocked(keys)) { me.busy = false; if (cur === me) render(); return; }
  const note = noteText({ place: me.place, reason: me.reason, text, ref: me.ref, lang: C.lang, host: C.host });
  let res = null;
  try {
    const body = new URLSearchParams({ lat: me.place.pos[1].toFixed(6), lon: me.place.pos[0].toFixed(6), text: note });
    res = await fetch(`${API}/api/0.6/notes.json`, { method: "POST", body, credentials: "omit", cache: "no-store" });
  } catch {}
  let id = null;
  if (res?.ok) { try { id = (await res.json())?.properties?.id ?? null; } catch {} }
  me.busy = false;
  // a note OSM took counts against the limits even when the sheet was closed meanwhile (or its answer had no number)
  if (res?.ok) remember(keys, Number.isSafeInteger(id) ? id : null);
  if (cur !== me) return;   // (closed or another place meanwhile)
  if (!res?.ok) { me.error = res && res.status >= 400 && res.status < 500 ? "refused" : "net"; render(); return; }
  me.done = { id: Number.isSafeInteger(id) ? id : null, text: note };
  render();
  sheet.view.focus({ preventScroll: true });
}

/* ---------- open, place, close ---------- */
// place: { pos, name, kind (category key), kindLabel (in the page's language), kindEn, ref: promise of "n123" or null }
export async function open(place) {
  sheet ??= build();
  const me = cur = { place, reason: null, text: "", ref: null, refDone: false, busy: false, done: null, error: null };
  sheet.sub.textContent = [...new Set([place.name, place.kindLabel].filter(Boolean))].join(", ");
  sheet.area.value = "";
  sheet.root.hidden = false;
  C.opener?.()?.setAttribute("aria-expanded", "true");
  render();
  (sheet.btns.find((b) => b.tabIndex === 0) || sheet.btns[0]).focus({ preventScroll: true });
  // the OSM element comes in when known (a small file per area for Austria; at once for the world's tiles)
  me.refP = Promise.resolve(place.ref).catch(() => null).then((ref) => {
    me.ref = typeof ref === "string" && /^[nwr]\d+$/.test(ref) ? ref : null;
    me.refDone = true;
  });
  await me.refP;
  if (cur === me) render();
}
export function close() {
  if (!sheet || sheet.root.hidden) return;
  sheet.root.hidden = true;
  C.opener?.()?.setAttribute("aria-expanded", "false");
  cur = null;
}
export const isOpen = () => !!sheet && !sheet.root.hidden;
// beside the card on a computer (right of it, else left, else over it), a sheet from below on a phone (report.css)
function place() {
  if (!sheet || sheet.root.hidden) return;
  const r = sheet.root;
  r.style.left = r.style.top = "";
  // (with a larger text size the sheet has a CSS zoom: its size is measured on screen, its own lengths count in zoom)
  const z = parseFloat(getComputedStyle(r).zoom) || 1, kb = innerWidth <= 640 ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--kb")) || 0 : 0;
  // (as a variable: the sheet's own motion sets and clears the height limits on the element itself, site/sheet.mjs)
  r.style.setProperty("--report-max", Math.floor((innerHeight - kb - (innerWidth <= 640 ? (kb ? 12 : 60) : 24)) / z) + "px");
  if (innerWidth <= 640) return;
  const box = r.getBoundingClientRect();
  const card = C.card?.(), w = box.width, h = box.height, gap = 10;
  const o = card && !card.hidden ? card.getBoundingClientRect() : { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 2 - h / 2 };
  const spots = [o.right + gap, o.left - gap - w];
  const left = spots.find((x) => x >= 12 && x + w <= innerWidth - 12) ?? Math.max(12, innerWidth - 12 - w);
  r.style.left = Math.round(left / z) + "px";
  r.style.top = Math.round(Math.max(12, Math.min(innerHeight - 12 - h, o.top)) / z) + "px";
}
