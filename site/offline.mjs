// Offline maps: packages of map tiles and the app's own files, downloaded on purpose in the settings ("Offline-Karten";
// Bogen "tiny vienna", page "Offline"). The list comes from /offline/packs.json (scripts/offline_packs.py); each
// package goes into a cache of its own, "pack-<id>@<date>", which the service worker asks first (site/sw.js, "offline
// packages"). Tiles come in files of a few MB (8 MiB at most), each read whole, cut into its tiles and stored still
// gzip-compressed; the app's files one by one. Nothing starts without a tap, and every download is confirmed with its
// size first. A download survives a reload: the package's description (/offline/meta) lists the files already in,
// and the row then offers to go on where it stopped.
const PARTS_AT_ONCE = 2, FILES_AT_ONCE = 4, TRIES = 5;
const META = "/offline/meta";

let ctx = null;          // what app.js hands over: tr, LOCALE, LANG, DV, TILES, placeName, isIOS, inApp
let list = null;         // packs.json
const runs = new Map();  // id -> { ctrl, done, total, rate, err }
let root = null;

const mb = (b) => {
  const m = b / 1e6;
  return m >= 1000 ? `${(m / 1000).toLocaleString(ctx.LOCALE, { maximumFractionDigits: 1 })} GB` : `${Math.max(1, Math.round(m)).toLocaleString(ctx.LOCALE)} MB`;
};
const day = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(ctx.LOCALE, { day: "numeric", month: "numeric", year: "numeric" });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (html, w = 18, h = 18, vb = "0 0 24 24") => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", vb); s.setAttribute("width", w); s.setAttribute("height", h); s.setAttribute("aria-hidden", "true"); s.innerHTML = html; return s; };
const ICON = {
  down: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>',
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" fill="currentColor"/>',
  bin: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  globe: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  house: '<path d="M4 11 12 4l8 7v9H4z M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  towers: '<path d="M4 20V9l5-3v14M9 20V4l7 3v13M16 20v-8l4 2v6M3 20h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  cell: '<path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v6m-3-3h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
// Austria's outline, from its border (site/data/welt/land/AUT.json, simplified)
const AT_SHAPE = '<path d="M1 11 L4 9.5 L9 9.5 L12 8.8 L14.5 9.3 L14 6.5 L16 4.9 L17.8 2.5 L21.7 2.5 L22.4 1.1 L26.7 2.4 L30.1 3.2 L30.7 7.4 L29 9.9 L28.3 12.6 L26.4 14.4 L21.3 15.8 L15.3 15.2 L11.5 12.3 L7.1 13.5 L4.2 12.8 L1.1 11.6Z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>';
const glyph = (p) => (p.id === "at" ? svg(AT_SHAPE, 32, 18, "0 0 32 18") : svg(ICON[p.id === "welt" ? "globe" : p.id === "adressen" ? "house" : p.id === "bkm" ? "towers" : p.id.startsWith("stimme") ? "wave" : "pin"], 22, 22));

/* ---------- what is on the device ---------- */
// every package cache with its description: id -> [{ name, meta }]
async function installed() {
  const out = new Map();
  for (const name of await caches.keys()) {
    if (!name.startsWith("pack-")) continue;
    const meta = await (await caches.open(name)).match(META).then((r) => r && r.json()).catch(() => null);
    if (!meta) continue;
    if (!out.has(meta.id)) out.set(meta.id, []);
    out.get(meta.id).push({ name, meta });
  }
  return out;
}
// (a package added or gone: the service worker reads the list again, the search its names)
const tell = () => { NAMES = null; navigator.serviceWorker?.controller?.postMessage({ type: "packs" }); };
const cacheName = (p) => `pack-${p.id}@${list.stamp}`;

/* ---------- downloading ---------- */
const sleep = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener("abort", () => { clearTimeout(t); no(signal.reason); }, { once: true }); });
// a file from the network, read whole, with a few tries (1, 2, 4, 8 s apart); after a failure while the browser says
// it is offline, the next try waits for the connection to come back (or 30 s: navigator.onLine is not always right,
// so it never decides alone whether to try)
const back = (ms, signal) => (navigator.onLine ? sleep(ms, signal)
  : Promise.race([sleep(30000, signal), new Promise((ok) => addEventListener("online", ok, { once: true }))]));
async function getBytes(url, signal, onBytes) {
  for (let i = 0; ; i++) {
    try {
      // (no-store: the package's own cache keeps it; the browser's cache would hold a second copy outside the settings)
      const res = await fetch(url, { signal, credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw Object.assign(new Error(String(res.status)), { status: res.status });
      const reader = res.body.getReader(), chunks = [];
      let n = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); n += value.length; onBytes?.(value.length);
      }
      const out = new Uint8Array(n);
      let o = 0;
      for (const c of chunks) { out.set(c, o); o += c.length; }
      return { bytes: out, type: res.headers.get("content-type") || "", headers: res.headers };
    } catch (err) {
      if (signal.aborted || i >= TRIES - 1 || err.status === 404) throw err;
      await back(1000 * 2 ** i, signal);
    }
  }
}
const KEEP_HDRS = ["content-type", "content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"];
function keepHeaders(src, fallbackType) {
  const h = {};
  if (src) for (const k of KEEP_HDRS) { const v = src.get(k); if (v) h[k] = v; }
  if (!h["content-type"] && fallbackType) h["content-type"] = fallbackType;
  return h;
}
// a part file: "TMP1", the header's length, the header {"k": [[key, offset, length], ...]}, the entries
function cut(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (String.fromCharCode(...buf.subarray(0, 4)) !== "TMP1") throw new Error("not a package file");
  const h = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + h))), base = 8 + h;
  return head.k.map(([k, off, len]) => [k, buf.subarray(base + off, base + off + len)]);
}
// a few at a time out of a list; stops at the first error
async function pool(items, n, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) await fn(items[next++]); }));
}
// the packages a package needs too (the map's letters, Austria under its street detail), not yet complete
async function withNeeds(p, have, out = []) {
  for (const id of p.needs || []) {
    const q = list.packs.find((x) => x.id === id);
    if (q && !out.includes(q) && !have.get(id)?.some((x) => x.meta.complete && x.meta.stamp === list.stamp)) await withNeeds(q, have, out);
  }
  if (!out.includes(p)) out.push(p);
  return out;
}
// what is still to come of a package (for the size before the download, and its progress)
async function missing(p, have) {
  const cur = have.get(p.id)?.find((x) => x.name === cacheName(p))?.meta;
  // (a complete package of this month counts as current: its files are the fallback without network, online the
  // service worker takes this deploy's; a new month's build brings them anew)
  if (cur?.complete) return 0;
  const tilesLeft = cur?.stamp === list.stamp ? (p.tiles?.parts || []).filter((_, i) => !cur.done?.includes(i)).reduce((s, x) => s + x.b, 0) : p.tiles?.bytes || 0;
  return tilesLeft + (cur?.filesDv === list.dv ? 0 : p.filesBytes);
}

// the app's own files of this deploy, through the service worker, which keeps them (sw.js "kept"): what the page
// loaded before the worker took over, and the parts it loads only when needed
const shellUrls = () => [...list.shell, ...(ctx.LANG === "de" || ctx.LANG === "en" ? [] : [`/i18n/${ctx.LANG}.json?v=${list.v}`])];
async function warmShell() {
  if (!list?.shell || list.v !== ctx.V) return;
  const want = shellUrls();
  const todo = [];
  for (const u of want) if (!(await caches.match(u))) todo.push(u);
  await pool(todo, FILES_AT_ONCE, (u) => fetch(u).then((r) => r.arrayBuffer()).catch(() => {}));
}

async function download(p) {
  // (one download per package at a time, also for a package that comes along with another)
  if (runs.has(p.id) && !runs.get(p.id).stopped) return;
  const ctrl = new AbortController(), signal = ctrl.signal;
  const have = await installed();
  const todo = await withNeeds(p, have);
  let total = 0;
  for (const q of todo) total += await missing(q, have);
  const run = { ctrl, done: 0, total, rate: 0, t0: performance.now(), err: "" };
  // (the packages that come along show the same progress and the same pause)
  for (const q of todo) runs.set(q.id, run);
  // (the first download asks the browser to keep the packages: Chrome and Safari decide without asking anyone)
  navigator.storage?.persist?.().then(() => storage()).catch(() => {});
  paint();
  try {
    await warmShell();
    for (const q of todo) await fetchPack(q, run, signal, have);
    for (const q of todo) runs.delete(q.id);
    // (its pages and this deploy's app files are fresh now: nothing to keep again until the next deploy)
    try { localStorage.setItem("tv-offline-v", ctx.V); } catch {}
  } catch (err) {
    if (signal.aborted) run.paused = true;
    else run.err = err?.name === "QuotaExceededError" ? ctx.tr("Kein Platz mehr auf dem Gerät. Gib Speicher frei und tipp auf Weiter.")
      : !navigator.onLine ? ctx.tr("Kein Netz. Tipp auf Weiter, sobald du wieder online bist.") : ctx.tr("Der Server antwortet gerade nicht. Versuch es später noch einmal.");
    run.stopped = true;
  }
  paint();
  storage();
}

async function fetchPack(p, run, signal, have) {
  const name = cacheName(p), cache = await caches.open(name);
  const old = await cache.match(META).then((r) => r && r.json()).catch(() => null);
  const meta = old || { id: p.id, stamp: list.stamp, zoom: p.tiles?.zoom || null, bbox: p.tiles?.bbox || null, world: !!p.tiles?.world, glyphs: p.id === "fonts", done: [], complete: false };
  meta.dv = list.dv;
  meta.files = [...p.files, ...(p.pages || []), ...(p.tiles?.zoom ? ["/offline/tilejson"] : [])];
  meta.bytes = p.bytes;
  meta.complete = false;
  const save = () => cache.put(META, new Response(JSON.stringify(meta), { headers: { "content-type": "application/json" } })).then(tell);
  await save();
  const tick = (n) => { run.done += n; const s = (performance.now() - run.t0) / 1000; run.rate = s > 2 ? run.done / s : 0; paint(true); };
  // the description of the tile set, so the map starts without network too
  if (p.tiles?.zoom && !(await cache.match("/offline/tilejson"))) {
    const tj = await getBytes(ctx.TILES, signal);
    await cache.put("/offline/tilejson", new Response(tj.bytes, { headers: { "content-type": "application/json" } }));
  }
  // the tile files, two at a time, each stored before it counts as done
  const parts = (p.tiles?.parts || []).map((x, i) => [x, i]).filter(([, i]) => !meta.done.includes(i));
  await pool(parts, PARTS_AT_ONCE, async ([part, i]) => {
    const { bytes } = await getBytes(part.u, signal, tick);
    if (bytes.length !== part.b) throw new Error("size");
    const entries = cut(bytes);
    await pool(entries, 16, ([k, b]) => cache.put("/offline/k/" + k.split("/").map(encodeURIComponent).join("/"), new Response(b, { headers: { "content-type": "application/octet-stream" } })));
    meta.done.push(i);
    await save();
  });
  // the app's files of this deploy, past the service worker (fresh: not a second copy in its own cache); the pages
  // as they are, under their path
  if (meta.filesDv !== list.dv) {
    const want = [];
    for (const f of [...p.files, ...(p.pages || [])]) if (meta.filesFrom !== list.dv || !(await cache.match(f))) want.push(f);
    meta.filesFrom = list.dv;
    await save();
    await pool(want, FILES_AT_ONCE, async (f) => {
      const page = (p.pages || []).includes(f);
      const { bytes, type, headers } = await getBytes(page ? f : `${f}?v=${list.dv}&fresh=1`, signal, page ? null : tick);
      await cache.put(f, new Response(bytes, { headers: page ? keepHeaders(headers, type || "text/html") : { "content-type": type } }));
    });
    meta.filesDv = list.dv;
  }
  meta.complete = true;
  await save();
  // the package's former version goes once this one is whole
  for (const x of (await installed()).get(p.id) || []) if (x.name !== name) await caches.delete(x.name);
  tell();
}

async function remove(p) {
  for (const x of (await installed()).get(p.id) || []) await caches.delete(x.name);
  // (the street detail needs Austria: it goes with it)
  if (p.id === "at") for (const x of (await installed()).get("at14") || []) await caches.delete(x.name);
  // the map's letters stay while any map package is left
  const have = await installed();
  if (![...have.keys()].some((id) => id !== "fonts" && list.packs.find((q) => q.id === id)?.needs?.includes("fonts")))
    for (const x of have.get("fonts") || []) await caches.delete(x.name);
  tell();
  paint();
  storage();
}

/* ---------- the confirmation before a download ---------- */
function lines(p) {
  const t = ctx.tr, name = ctx.placeName(p.name);
  if (p.id === "at") return [t("Die Karte von ganz Österreich, bis zur Ebene der Straßen"), t("Alle Orte mit Öffnungszeiten, die Städte und der Fahrplan der Wiener Öffis"), t("Suche in den geladenen Orten, auch ohne Netz")];
  if (p.id === "at14") return [t("Jedes Haus, Hausnummern und Wege, bis ganz nah"), t("Dazu Österreich, falls es noch nicht auf dem Gerät ist")];
  if (p.id === "welt") return [t("Die ganze Welt im Überblick: Länder, Städte und große Straßen")];
  if (p.group === "stadt") return [t("Die Karte von {city} bis ganz nah", { city: name }), t("Die Orte mit Öffnungszeiten"), ...(p.transit ? [t("Der Fahrplan der Öffis")] : [])];
  return [t(p.info || "")].filter(Boolean);
}
async function ask(p) {
  const have = await installed();
  let bytes = 0;
  for (const q of await withNeeds(p, have)) bytes += await missing(q, have);
  const t = ctx.tr, d = el("dialog", "off-ask");
  d.setAttribute("aria-labelledby", "offAskTitle");
  const head = el("div", "off-ask-head"), ico = el("span", "off-ask-ico");
  ico.append(p.id === "at" ? svg(AT_SHAPE, 44, 25, "0 0 32 18") : glyph(p));
  const tt = el("div", "off-ask-tt"), h = el("h2", "", t("{name} laden", { name: ctx.placeName(p.name) }));
  h.id = "offAskTitle";
  tt.append(h, el("span", "off-ask-size", `${mb(bytes)}, ${t("Stand {d}", { d: day(list.stamp) })}`));
  head.append(ico, tt);
  const ul = el("ul", "off-ask-list");
  const extra = (await withNeeds(p, have)).filter((q) => q.id === "fonts");
  for (const l of [...lines(p), ...(extra.length ? [t("Dazu einmal die Schrift der Karte, {size}", { size: mb(extra[0].bytes) })] : [])]) {
    const li = el("li"); li.append(svg(ICON.check, 18, 18), document.createTextNode(l)); ul.append(li);
  }
  d.append(head, ul);
  // on mobile data: only where the browser says so (Chrome on Android); a data saver counts too
  const c = navigator.connection;
  if (c && (c.type === "cellular" || c.saveData)) {
    const w = el("div", "off-ask-note off-ask-warn");
    w.append(svg(ICON.cell, 20, 20), el("span", "", t("Du bist im Mobilnetz. {size} gehen von deinem Datenvolumen ab. Im WLAN ist es gratis.", { size: mb(bytes) })));
    d.append(w);
  }
  // iPhone and iPad in the browser: Safari deletes a site's data after seven days without a visit, a home-screen app's not
  if (ctx.isIOS && !ctx.inApp) {
    const w = el("div", "off-ask-note");
    w.append(svg(ICON.phone, 20, 20), el("span", "", t("Leg die Karte zuerst auf den Home-Bildschirm: Teilen, dann „Zum Home-Bildschirm“. Safari löscht sonst die Daten einer Seite, die du sieben Tage nicht öffnest.")));
    d.append(w);
  }
  const acts = el("div", "off-ask-acts"), no = el("button", "off-ask-no", t("Abbrechen")), yes = el("button", "off-ask-yes", t("Laden, {size}", { size: mb(bytes) }));
  no.type = yes.type = "button";
  acts.append(no, yes);
  d.append(acts);
  // (inside the settings: a tap on the dialog is not a tap outside them, which would close them)
  (root.closest(".settings") || document.body).append(d);
  return new Promise((done) => {
    const close = (ok) => { d.close(); d.remove(); done(ok); };
    no.addEventListener("click", () => close(false));
    yes.addEventListener("click", () => close(true));
    d.addEventListener("cancel", (e) => { e.preventDefault(); close(false); });
    d.addEventListener("click", (e) => { if (e.target === d) close(false); });
    d.showModal();
    yes.focus();
  });
}

let foldOpen = null;   // (the cities' list open or closed, as the visitor left it)
/* ---------- the group in the settings ---------- */
let storeEl = null, rowsEl = null, painting = 0;
async function storage() {
  if (!storeEl) return;
  const t = ctx.tr, est = (await navigator.storage?.estimate?.().catch(() => null)) || null;
  const persisted = (await navigator.storage?.persisted?.().catch(() => false)) || false;
  let packs = 0;
  for (const [, l] of await installed()) for (const x of l) packs += x.meta.complete ? x.meta.bytes || 0 : 0;
  const [, info, bar, sw, note] = storeEl.children;
  if (est?.quota) {
    info.textContent = t("{used} belegt, {free} frei", { used: mb(est.usage || 0), free: mb(Math.max(0, est.quota - (est.usage || 0))) });
    const [a, b] = bar.children;
    a.style.width = `${Math.min(100, (100 * packs) / est.quota)}%`;
    b.style.width = `${Math.min(100, (100 * Math.max(0, (est.usage || 0) - packs)) / est.quota)}%`;
  } else info.textContent = "";
  const box = sw.querySelector("input");
  box.checked = persisted;
  box.disabled = persisted;
  // (once the browser keeps them for good there is nothing to switch: no browser lets a page give that back, only
  // clearing the site's data in the browser does. So a check mark instead of a switch that cannot be turned off)
  box.hidden = persisted;
  sw.classList.toggle("off-kept", persisted);
  if (persisted && !sw.querySelector(".off-kept-ico")) { const i = svg(ICON.check, 20, 20); i.classList.add("off-kept-ico"); sw.append(i); }
  note.textContent = persisted ? t("Der Browser löscht sie nicht von selbst, auch wenn das Gerät voll wird.")
    : box.dataset.denied ? t("Der Browser hat das abgelehnt. Er entscheidet selbst, meist dafür, wenn die Karte auf dem Home-Bildschirm liegt.") : "";
  note.hidden = !note.textContent;
}

function row(p, state) {
  const t = ctx.tr, r = el("div", "off-pk" + (p.id === "at14" ? " off-sub" : ""));
  r.dataset.id = p.id;
  const line = el("div", "off-line"), ico = el("span", "off-ico"), txt = el("span", "off-txt"), meta = el("span", "off-m");
  if (state.kind === "done" || state.kind === "update") { ico.classList.add("off-on"); ico.append(svg(ICON.check, 20, 20)); } else if (p.id !== "at14") ico.append(glyph(p));
  if (p.id !== "at14") line.append(ico);
  const name = p.id.startsWith("stimme") ? t("Stimme für Ansagen") : ctx.placeName(t(p.name));
  txt.append(el("span", "off-n", name), meta);
  line.append(txt);
  const btn = el("button", "off-btn");
  btn.type = "button";
  const set = (icon, label, quiet) => { btn.replaceChildren(svg(ICON[icon], icon === "bin" ? 18 : 16, icon === "bin" ? 18 : 16)); btn.setAttribute("aria-label", label); btn.title = label; btn.classList.toggle("off-quiet", !!quiet); };
  const bar = el("div", "off-bar"), fill = el("span");
  bar.append(fill);
  let tail = null;
  const info = p.info ? t(p.info) : p.transit ? t("mit Öffi-Fahrplan") : "";
  const what = p.id.startsWith("stimme") ? ctx.langName : info;
  if (state.kind === "run") {
    const run = state.run, left = run.rate ? Math.max(1, Math.round((run.total - run.done) / run.rate / 60)) : 0;
    meta.textContent = t("Lädt: {done} von {total}", { done: mb(run.done), total: mb(run.total) }) + (left ? ", " + t("noch etwa {n} min", { n: left }) : "");
    fill.style.width = `${run.total ? Math.min(100, (100 * run.done) / run.total) : 0}%`;
    bar.classList.add("off-live");
    set("pause", t("Pausieren"));
    btn.addEventListener("click", () => run.ctrl.abort());
    tail = bar;
  } else if (state.kind === "paused" || state.kind === "error") {
    meta.textContent = state.kind === "error" ? state.err : t("Pausiert bei {done} von {total}", { done: mb(state.done), total: mb(state.total) });
    if (state.kind === "error") { meta.classList.add("off-err"); bar.classList.add("off-bad"); }
    fill.style.width = `${state.total ? Math.min(100, (100 * state.done) / state.total) : 0}%`;
    set("play", t("Weiter laden"));
    btn.addEventListener("click", () => download(p));
    tail = bar;
  } else if (state.kind === "done" || state.kind === "update") {
    meta.textContent = t("Auf dem Gerät, {size}", { size: mb(state.bytes) }) + " · " + t("Stand {d}", { d: day(state.stamp) });
    set("bin", t("Löschen"), true);
    btn.addEventListener("click", () => remove(p));
    if (state.kind === "update") {
      tail = el("div", "off-more");
      const u = el("button", "off-pill", t("Aktualisieren, {size}", { size: mb(state.size) }));
      u.type = "button";
      u.addEventListener("click", async () => { if (await ask(p)) download(p); });
      tail.append(u);
      if (state.newStamp) meta.textContent += " · " + t("neuer Stand vom {d}", { d: day(state.newStamp) });
    }
  } else {
    meta.textContent = [(p.id === "at14" ? "+" : "") + mb(p.bytes), what].filter(Boolean).join(" · ");
    set("down", t("{name} laden", { name }));
    btn.addEventListener("click", async () => { if (await ask(p)) download(p); });
  }
  line.append(btn);
  r.append(line);
  if (tail) r.append(tail);
  return r;
}

// the state of each package, from what runs now and what is in the caches
async function states() {
  const have = await installed(), out = new Map();
  for (const p of list.packs) {
    const run = runs.get(p.id);
    if (run && !run.stopped) { out.set(p.id, { kind: "run", run }); continue; }
    const mine = have.get(p.id) || [];
    const whole = mine.find((x) => x.meta.complete);
    const partial = mine.find((x) => !x.meta.complete);
    if (partial || run?.stopped) {
      // (stopped in this visit: the numbers of that download, shared by the packages that came along; after a
      // reload: what this package still lacks)
      if (run?.stopped) { out.set(p.id, run.err ? { kind: "error", err: run.err, done: run.done, total: run.total } : { kind: "paused", done: run.done, total: run.total }); continue; }
      const left = await missing(p, have);
      out.set(p.id, { kind: "paused", done: Math.max(0, p.bytes - left), total: p.bytes });
      continue;
    }
    if (whole) {
      const size = await missing(p, have);
      out.set(p.id, size ? { kind: "update", bytes: whole.meta.bytes, stamp: whole.meta.stamp, size, newStamp: whole.meta.stamp !== list.stamp ? list.stamp : null } : { kind: "done", bytes: whole.meta.bytes, stamp: whole.meta.stamp });
      continue;
    }
    out.set(p.id, { kind: "none" });
  }
  return out;
}

// (light: only the running rows' numbers, at most every 250 ms; else the whole list)
let lastLight = 0;
async function paint(light) {
  if (!rowsEl || !list) return;
  if (light) {
    const now = performance.now();
    if (now - lastLight < 250) return;
    lastLight = now;
  }
  const n = ++painting, st = await states();
  if (n !== painting) return;
  const groups = [["land", ctx.tr("Länder und Welt")], ["stadt", ctx.tr("Städte")], ["extra", ctx.tr("Zusätze")]];
  const kids = [];
  for (const [g, title] of groups) {
    const ps = list.packs.filter((p) => p.group === g && (!p.langs || p.langs.includes(ctx.LANG)));
    if (!ps.length) continue;
    // (the cities fold away: a long list; open when one of them is being downloaded or kept, and as it was left)
    if (g === "stadt") {
      const d = el("details", "off-fold"), sum = el("summary", "off-h off-fold-h");
      sum.append(el("span", "", title), el("span", "off-fold-n", String(ps.length)));
      d.append(sum);
      for (const p of ps) d.append(row(p, st.get(p.id)));
      d.open = foldOpen ?? ps.some((p) => st.get(p.id) && st.get(p.id).kind !== "none");
      d.addEventListener("toggle", () => { foldOpen = d.open; });
      kids.push(d);
      continue;
    }
    kids.push(el("h3", "off-h", title));
    for (const p of ps) kids.push(row(p, st.get(p.id)));
  }
  kids.push(el("p", "set-note off-stand", ctx.tr("Stand der Karten: {d}. Einmal im Monat gibt es neue.", { d: new Date(list.stamp + "T12:00:00").toLocaleDateString(ctx.LOCALE, { day: "numeric", month: "long", year: "numeric" }) })));
  if (list.licence) kids.push(el("p", "set-note off-lic", list.licence));
  rowsEl.replaceChildren(...kids);
}

export async function mount(body, helpers) {
  ctx = helpers;
  if (root === body) { paint(); storage(); return; }
  root = body;
  const t = ctx.tr;
  storeEl = el("div", "off-store");
  const sw = el("label", "off-keep"), box = el("input", "switch");
  box.type = "checkbox";
  sw.append(el("span", "", t("Karten dauerhaft behalten")), box);
  box.addEventListener("change", async () => {
    if (!box.checked) return;
    const ok = await navigator.storage?.persist?.().catch(() => false);
    if (!ok) { box.checked = false; box.dataset.denied = "1"; }
    storage();
  });
  const bar = el("div", "off-meter");
  bar.append(el("span", "off-meter-packs"), el("span", "off-meter-rest"));
  storeEl.append(el("span", "off-n", t("Speicher")), el("span", "off-m off-store-info"), bar, sw, el("p", "off-store-note"));
  rowsEl = el("div", "off-rows");
  body.replaceChildren(el("p", "set-note", t("Lädt Karte, Orte und Fahrpläne auf dieses Gerät. Dann zeigt die Karte alles auch ohne Netz. Routen, die Suche im Netz und Live-Daten brauchen weiter Internet.")), storeEl, rowsEl);
  if (!("caches" in self) || !navigator.serviceWorker) { rowsEl.replaceChildren(el("p", "set-note", t("Dieser Browser kann keine Karten für offline speichern."))); return; }
  // the list of this deploy; without network the one seen last (the packages on the device still show and can go)
  list = await fetch(`/offline/packs.json?v=${ctx.DV}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (list) try { localStorage.setItem("tv-offline-list", JSON.stringify(list)); } catch {}
  else try { list = JSON.parse(localStorage.getItem("tv-offline-list") || "null"); } catch {}
  if (!list) { rowsEl.replaceChildren(el("p", "set-note", t("Offline-Karten gibt es gerade nicht. Versuch es später noch einmal."))); return; }
  // (the map's letters are a package of their own, never shown: they come with the first map package)
  addEventListener("online", () => paint());
  await paint();
  storage();
  // (a package on the device: this deploy's app files kept too, quietly)
  if ([...(await installed()).values()].some((l) => l.some((x) => x.meta.complete))) warmShell();
}

/* ---------- after a deploy ----------
   (app.js calls this a little after the start, online, while a package is on the device.) The packages' pages and
   this deploy's app files are kept again, once per deploy: a page kept on the day of the download names that day's
   files, which the service worker no longer has after the next deploy */
export async function keepCurrent(helpers) {
  if (localStorage.getItem("tv-offline-v") === helpers.V) return;
  ctx ??= helpers;
  const l = await fetch(`/offline/packs.json?v=${helpers.DV}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!l || l.v !== helpers.V) return;
  list ??= l;
  await warmShell();
  // (done only when all of it is kept: else the next start tries again)
  let ok = true;
  for (const u of shellUrls()) if (!(await caches.match(u))) { ok = false; break; }
  for (const [id, entries] of await installed()) {
    const p = l.packs.find((q) => q.id === id);
    for (const x of entries) {
      if (!x.meta.complete || !p?.pages?.length) continue;
      const c = await caches.open(x.name);
      for (const page of p.pages) {
        const r = await fetch(page, { credentials: "same-origin", cache: "no-store" }).catch(() => null);
        if (r?.ok) await c.put(page, new Response(await r.arrayBuffer(), { headers: keepHeaders(r.headers, "text/html") }));
        else ok = false;
      }
    }
  }
  if (ok) try { localStorage.setItem("tv-offline-v", helpers.V); } catch {}
}

/* ---------- search without the server: the places of the downloaded packages ----------
   (app.js asks when the address search cannot be reached.) The names of every place cell in the packages, read once
   into a list (all of Austria: about 1100 files, a second or two the first time); a name that starts with the words
   asked for comes first, then one where a word starts so, then one that holds them; the nearer first among equals */
let NAMES = null;
export async function searchPlaces(q, norm, ref) {
  if (q.length < 2) return [];
  NAMES ??= (async () => {
    const out = [], seen = new Set();
    // (from each package's list of files: a cache of tens of thousands of tiles cannot list its keys in Chrome)
    for (const [, entries] of await installed()) for (const { name, meta } of entries) {
      const c = await caches.open(name);
      for (const path of meta.files || []) {
        if (!/^\/data\/at\/c\/[\d_-]+\.json$/.test(path) || seen.has(path)) continue;
        seen.add(path);
        const j = await c.match(path).then((r) => r.json()).catch(() => null);
        for (const [cat, lon, lat, nm] of j?.p || []) if (nm) out.push([norm(nm), nm, lon, lat, cat]);
      }
    }
    return out;
  })().catch(() => { NAMES = null; return []; });
  const all = await NAMES, hits = [], cos = Math.cos((ref[1] * Math.PI) / 180);
  for (const [k, nm, lon, lat, cat] of all) {
    const at = k.indexOf(q);
    if (at < 0) continue;
    const rank = at === 0 ? 0 : k[at - 1] === " " ? 1 : 2;
    const d = Math.hypot((lon - ref[0]) * cos, lat - ref[1]);
    hits.push([rank * 1000 + d, nm, lon, lat, cat]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  const out = [], keys = new Set();
  for (const [, nm, lon, lat, cat] of hits) {
    const key = nm + "|" + Math.round(lon * 400) + "|" + Math.round(lat * 600);
    if (keys.has(key)) continue;
    keys.add(key);
    out.push([nm, lon, lat, cat]);
    if (out.length >= 8) break;
  }
  return out;
}
