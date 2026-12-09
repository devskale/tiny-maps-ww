// The legal notice and the privacy policy (Impressum, Datenschutz; in English Legal notice, Privacy) as a sheet over
// the map, so reading them never leaves the map (Bogen "tiny vienna", page "Rechtliches im Kärtchen"). The pages
// themselves stay as they are (site/impressum.html ..., written by whoever runs the site, not in git): a direct visit
// to /impressum shows the page of its own. Here the same page is fetched from the same origin, its <main> taken apart
// and built again from a short list of elements and attributes (no scripts, no handlers, no styles), and shown in a
// sheet of the sheet system: on a phone from below with a scrim, on a computer beside the buttons. Esc, the back
// step, the X and a tap outside close it. On the website the address shows the page's path (/impressum) while it is
// open (sheet.mjs, opts.address), so it can be shared and back closes the sheet. Links between the four pages open in
// the same sheet; links to other sites open in a new tab; anchors scroll inside it.

export const PAGES = {
  impressum: { lang: "de", label: "Impressum", pair: ["impressum", "datenschutz"] },
  datenschutz: { lang: "de", label: "Datenschutz", pair: ["impressum", "datenschutz"] },
  legal: { lang: "en", label: "Legal notice", pair: ["legal", "privacy"] },
  privacy: { lang: "en", label: "Privacy", pair: ["legal", "privacy"] },
};
// the page a same-origin address names ("/impressum", "/impressum.html", "/impressum/"), or null
export const pageOf = (url) => {
  try {
    const u = new URL(url, location.href);
    if (u.protocol !== location.protocol || u.host !== location.host) return null;
    const m = /^\/([a-z]+)(?:\.html|\/)?$/.exec(u.pathname);
    return m && Object.hasOwn(PAGES, m[1]) ? m[1] : null;
  } catch { return null; }
};

const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>';
// what of a page is built again in the sheet: these elements (others give only their content) and these attributes
const KEEP = new Set(["P", "H2", "H3", "H4", "UL", "OL", "LI", "DL", "DT", "DD", "A", "STRONG", "EM", "B", "I", "CODE", "BR",
  "DIV", "SPAN", "SMALL", "SECTION", "ADDRESS", "ABBR", "TIME", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "BLOCKQUOTE", "HR"]);
const DROP = new Set(["SCRIPT", "STYLE", "LINK", "META", "BASE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "TEXTAREA",
  "SELECT", "TEMPLATE", "NOSCRIPT", "SVG", "MATH", "IMG", "PICTURE", "VIDEO", "AUDIO", "CANVAS", "H1"]);
const ATTRS = new Set(["lang", "hreflang", "title", "datetime", "colspan", "rowspan", "dir"]);
const CLASSES = new Set(["note", "sub"]);

let C = null;        // the page's helpers (setup)
let ui = null;       // the sheet's elements, built once
let cur = null;      // the page shown: its name
let seq = 0;         // the newest request (a slower answer to an older one is dropped)
const cache = new Map();
let styled = null;   // the stylesheet loaded (the sheet shows only then: unstyled it would measure as tall as its text)

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function setup(ctx) {
  if (C) { Object.assign(C, ctx); return; }
  C = ctx;
  const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: ctx.css });
  styled = new Promise((done) => { link.onload = link.onerror = () => done(); });
  document.head.append(link);
}

function build() {
  const s = el("section", "legal sheet");
  s.id = "legal"; s.hidden = true; s.tabIndex = -1;
  s.setAttribute("aria-labelledby", "legalTitle");
  const head = el("header", "legal-head sheet-head"), h = el("h2", "legal-title"); h.id = "legalTitle";
  const x = el("button", "legal-x"); x.type = "button"; x.dataset.sheetX = ""; x.innerHTML = CLOSE;
  x.setAttribute("aria-label", C.tr("Schließen")); x.title = C.tr("Schließen");
  head.append(h, x);
  const tabs = el("nav", "legal-tabs"); tabs.setAttribute("aria-label", C.tr("Rechtliches"));
  const body = el("div", "legal-body sheet-body"); body.dataset.dims = "";
  const foot = el("div", "legal-foot sheet-foot");
  const own = el("a", "legal-own", C.tr("Als eigene Seite öffnen")); own.target = "_blank"; own.rel = "noopener";
  // (the apps have no other tab to open it in)
  if (C.app) own.hidden = true;
  foot.append(own);
  s.append(head, tabs, body, foot);
  document.body.append(s);
  ui = { s, h, x, tabs, body, foot, own };
  ui.sheet = C.makeSheet(s, { kind: "top", outside: true, opener: () => ui.opener, close: () => hide(),
    // (the website's address shows the page while the sheet is open; the apps' address is nobody's to share)
    address: () => (C.app || !cur ? null : "/" + cur) });
  x.addEventListener("click", () => ui.sheet.dismiss("x"));
  s.addEventListener("click", click);
}

function hide() {
  if (!ui || ui.s.hidden) return;
  seq++;
  ui.sheet.loading(false);
  ui.s.hidden = true;
}
export const isOpen = () => !!ui && !ui.s.hidden;
export const close = () => { if (isOpen()) ui.sheet.dismiss("x"); };

// the page's <main>, built again from what KEEP and ATTRS allow, its ids made the sheet's own (lg-...)
function rebuild(src, into) {
  for (const n of src.childNodes) {
    // (a word with a hyphen, Open-Source-Projekte, never splits at the end of a line: the hyphen does not break. Not in
    // a link's text, an address or a web address: copied, those must stay as they are)
    if (n.nodeType === 3) {
      into.append(src.closest?.("a") ? n.data : n.data.replace(/\S+/g, (w) => (/[./@:]/.test(w) ? w : w.replace(/(?<=\p{L})-(?=\p{L})/gu, "\u2011"))));
      continue;
    }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName.toUpperCase();
    if (DROP.has(tag) || n.classList.contains("back")) continue;
    if (!KEEP.has(tag)) { rebuild(n, into); continue; }
    const e = document.createElement(tag.toLowerCase());
    for (const a of n.attributes) if (ATTRS.has(a.name)) e.setAttribute(a.name, a.value);
    for (const c of n.classList) if (CLASSES.has(c)) e.classList.add("legal-" + c);
    if (n.id) e.id = "lg-" + n.id;
    if (tag === "A") link(n.getAttribute("href") || "", e);
    rebuild(n, e);
    into.append(e);
  }
}
function link(href, a) {
  if (href.startsWith("#")) { a.href = href; a.dataset.anchor = href.slice(1); return; }
  let u;
  try { u = new URL(href, location.href); } catch { return; }
  if (u.protocol === "mailto:" || u.protocol === "tel:") { a.href = u.href; return; }
  const p = pageOf(u.href);
  if (p) { a.href = u.href; a.dataset.page = p; if (u.hash) a.dataset.anchor = u.hash.slice(1); return; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return;   // (javascript: and the like: no link)
  a.href = u.href;
  a.target = "_blank"; a.rel = "noopener";
}

async function fetchPage(name) {
  if (cache.has(name)) return cache.get(name);
  const url = new URL("/" + name, location.href).href;
  let res = await fetch(url, { credentials: "same-origin" }).catch(() => null);
  // (no network: the copy the service worker kept when the page was opened before, if any)
  if (!res?.ok && "caches" in self) res = (await caches.match(url).catch(() => null)) || res;
  if (!res?.ok || !/text\/html/.test(res.headers.get("content-type") || "text/html")) throw new Error("no page");
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  const main = doc.querySelector("main"), h1 = main?.querySelector("h1");
  // (a legal page has its <main> and its title; the map's page or a not-found page has not)
  if (!main || !h1 || doc.getElementById("map")) throw new Error("not a legal page");
  const page = { title: h1.textContent.trim(), lang: doc.documentElement.lang || PAGES[name].lang, main };
  cache.set(name, page);
  return page;
}

/* open (or switch to) a page: name is impressum, datenschutz, legal or privacy. anchor: an element of it to show.
   Resolves false when the page could not be had (the caller then follows the link as a link) */
export async function open(name, { anchor = null, opener = null } = {}) {
  if (!PAGES[name]) return false;
  if (!ui) build();
  const my = ++seq, was = isOpen();
  if (opener) ui.opener = opener;
  if (was) ui.sheet.loading(true);
  let page;
  try { [page] = await Promise.all([fetchPage(name), styled]); } catch {
    if (my !== seq) return true;
    if (was) ui.sheet.loading(false);
    return false;
  }
  if (my !== seq) return true;
  const fill = () => {
    cur = name;
    ui.h.textContent = page.title;
    ui.s.lang = page.lang;
    ui.tabs.replaceChildren(...PAGES[name].pair.map((p) => {
      const a = el("a", "legal-tab", PAGES[p].label); a.href = "/" + p; a.dataset.page = p; a.lang = PAGES[p].lang;
      if (p === name) a.setAttribute("aria-current", "page");
      return a;
    }));
    const frag = document.createDocumentFragment();
    rebuild(page.main, frag);
    ui.body.replaceChildren(frag);
    ui.body.scrollTop = 0;
    ui.own.href = "/" + name;
  };
  if (was) { fill(); ui.sheet.loading(false); ui.sheet.readdress(); }
  else { fill(); ui.s.hidden = false; }
  if (anchor) requestAnimationFrame(() => show(anchor));
  return true;
}

// an element of the page, scrolled to the top of the sheet's body (never through the address: its #part is the map's)
function show(id) {
  const t = ui.body.querySelector(`#${CSS.escape("lg-" + id)}`);
  if (!t) return;
  const top = t.getBoundingClientRect().top - ui.body.getBoundingClientRect().top + ui.body.scrollTop - 8;
  ui.body.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  t.setAttribute("tabindex", "-1"); t.focus({ preventScroll: true });
}

function click(e) {
  const a = e.target.closest?.("a[href]");
  if (!a || !ui.s.contains(a) || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (a === ui.own) return;
  if (a.dataset.page) {
    e.preventDefault();
    if (a.dataset.page === cur) { if (a.dataset.anchor) show(a.dataset.anchor); return; }
    open(a.dataset.page, { anchor: a.dataset.anchor || null }).then((ok) => { if (!ok) location.href = a.href; });
    return;
  }
  if (a.dataset.anchor != null && a.getAttribute("href").startsWith("#")) { e.preventDefault(); show(a.dataset.anchor); }
}
