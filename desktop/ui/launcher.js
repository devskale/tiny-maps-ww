// tiny maps launcher: draws what the app reports (src-tauri/src/main.rs, View) and passes on what the person chooses.
// It speaks the system's language when the map does (the 51 of site/i18n.js), English otherwise: the words are in
// i18n/<language>.js, one file each, loaded as scripts (the window's content security policy allows nothing else).
const STRINGS = {};
function tinyMapsStrings(lang, words) { STRINGS[lang] = words; }
const RTL = new Set(["ar", "fa", "he", "ur"]);
// scripts without capitals, or joined letters, or no spaces: no wide letter spacing and no capitals for them
const PLAIN = new Set(["ar", "fa", "he", "ur", "hi", "bn", "ta", "si", "th", "ja", "ko", "zh-CN", "zh-TW"]);

const loading = {};
function load(lang) {
  return (loading[lang] ||= new Promise((done) => {
    const s = document.createElement("script");
    s.src = `i18n/${lang}.js`;
    s.onload = s.onerror = () => done();
    document.head.append(s);
  }));
}

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
// a script error in this window reaches the app (the smoke test prints it)
addEventListener("error", (e) => invoke("ui_error", { text: `${e.message} (${e.filename}:${e.lineno})` }).catch(() => {}));
addEventListener("unhandledrejection", (e) => invoke("ui_error", { text: String(e.reason) }).catch(() => {}));
const $ = (s) => document.querySelector(s);
const win = $(".win");
let view = null;

function address(port, map) {
  if (map === "vienna") return `http://localhost:${port}/wien`;
  if (map === "world") return `http://localhost:${port}/welt`;
  return `http://localhost:${port}`;
}
const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? String(vars[k]) : all));
const show = (el, text) => { el.hidden = !text; el.textContent = text || ""; };

// 42 %, 42%, %42 or ٤٢٪, as the language writes it
function percent(lang, p) {
  try { return new Intl.NumberFormat(lang, { style: "percent" }).format(p / 100); } catch { return `${p} %`; }
}

function render(v) {
  if (view && v.seq < view.seq) return;
  view = v;
  const t = { ...STRINGS.en, ...STRINGS[v.lang] };
  const root = document.documentElement;
  root.lang = v.lang;
  root.dir = RTL.has(v.lang) ? "rtl" : "ltr";
  root.dataset.type = PLAIN.has(v.lang) ? "plain" : "";
  win.dataset.phase = v.phase;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t[el.dataset.t];
  $(".poster-pic").setAttribute("aria-label", t.picture);
  $(".bar-text").textContent = v.phase === "failed" && v.afterRun ? t.stopped : t[v.phase];

  const running = v.phase === "running";
  // (the newest news first: the map started again by itself, then where it is open)
  $(".lead-main").textContent = running ? (v.recovering ? t.noteRestarted : v.browser ? t.leadRunBrowser : t.leadRun)
    : v.recovering ? t.leadRestart : v.slow ? t.leadSlow : v.browser ? t.leadStartBrowser : t.leadStart;
  const moved = running && v.moved;
  show($(".lead-note"), moved ? fill(t[{ taken: "noteTaken", blocked: "noteBlocked", own: "noteOwn" }[moved.why]],
    { port: moved.port, next: v.port, nextWorld: v.port + 1 }) : "");

  $(".dests").setAttribute("aria-label", t.nav);
  for (const a of document.querySelectorAll(".dest")) {
    const map = a.dataset.map, url = address(v.port, map);
    a.href = url;
    a.querySelector(".dest-name").textContent = t[map];
    a.querySelector(".dest-addr").textContent = url;
    a.setAttribute("aria-label", fill(t.open, { name: t[map] }));
    if (running) a.removeAttribute("aria-disabled"); else a.setAttribute("aria-disabled", "true");
  }

  $(".pace-track").setAttribute("aria-label", t.paceHead);
  for (const b of document.querySelectorAll(".pace-track button")) {
    const on = b.dataset.pace === v.pace;
    b.textContent = t[b.dataset.pace];
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  // (a number keeps its unit on the same line: 30 s, 10 с)
  $(".pace-note").textContent = t[{ live: "noteLive", normal: "noteNormal", saver: "noteSaver" }[v.pace]]
    .replace(/(\d) (?=\p{L}{1,4}(?!\p{L}))/gu, "$1\u00a0");
  $(".switch").checked = v.openAtStart;
  // (the settings could not be saved: said in the footer, where the closing note was; a newer version comes first)
  const u = v.update;
  const foot = $(".foot");
  if (u) foot.dataset.update = u.state; else delete foot.dataset.update;
  $(".foot-text").textContent = u
    ? fill(t[{ available: "updateReady", loading: "updateLoading", installing: "updateInstalling", failed: "updateFailed" }[u.state]], { version: u.version })
    : v.unsaved ? t.unsaved : t.footNote;
  show($(".foot-pct"), u?.state === "loading" && u.percent != null ? percent(v.lang, u.percent) : "");
  const bar = $(".foot-bar");
  bar.hidden = !(u?.state === "loading" || u?.state === "installing");
  bar.style.width = `${u?.state === "installing" ? 100 : (u?.percent ?? 0)}%`;
  const button = $(".update");
  button.hidden = !(u?.state === "available" || u?.state === "failed");
  if (u) button.setAttribute("aria-label", fill(t.updateLabel, { version: u.version }));
  if (u?.state === "installing") $(".quit").setAttribute("aria-disabled", "true"); else $(".quit").removeAttribute("aria-disabled");

  const failed = v.phase === "failed";
  $(".maps").hidden = failed;
  $(".settings").hidden = failed;
  $(".fail").hidden = !failed;
  if (failed) {
    $(".fail-head").textContent = v.afterRun ? t.failStoppedHead : t.failHead;
    $(".fail-what").textContent = t[{ port: "failPort", start: "failStart", slow: "failSlow", stopped: "failStopped", moved: "failMoved" }[v.failure] || "failStart"];
    $(".fail-do").textContent = v.failure === "moved" ? t.failDoMoved : v.afterRun ? t.failDoStopped : t.failDo;
    show($(".fail-sys"), v.system ? fill(t.system, { text: v.system }) : "");
    $(".retry").textContent = v.failure === "moved" ? t.quitLabel : t.retry;
  }
  $(".quit").setAttribute("aria-label", t.quitLabel);
  fitAll();
  const filled = Boolean(STRINGS[v.lang]) && [".bar-text", failed ? ".fail-what" : ".lead-main", ".quit"].every((s) => $(s).textContent.trim());
  invoke("drawn", { phase: v.phase, lang: v.lang, filled }).catch(() => {});
}

// Every language in the 400 px window, without breaking a word: a label that must stay on one line loses its letter
// spacing first, then gets smaller (down to 72 %); a text that wraps gets smaller only when a single word is wider than
// its box. When it all is still taller than the window, the gaps get smaller, then the picture lower, and at last the
// part between the picture and the footer is drawn smaller as a whole.
const ONE_LINE = ".bar-text, .dest-name, .dest-addr, .pace-track button, .group-head, .quit, .retry, .update";
const WRAPS = ".lead-main, .lead-note, .pace-note, .switch-row span, .fail h2, .fail p, .foot p";
const wider = (el) => el.scrollWidth > el.clientWidth + 0.5;
function shrink(el) {
  el.style.letterSpacing = el.style.fontSize = "";
  if (!el.offsetParent || !wider(el)) return;
  const cs = getComputedStyle(el);
  if (parseFloat(cs.letterSpacing) > 0) el.style.letterSpacing = "0px";
  let size = parseFloat(cs.fontSize);
  const min = size * 0.72;
  while (wider(el) && size > min) { size -= 0.5; el.style.fontSize = `${size}px`; }
}
function fitAll() {
  win.classList.remove("tight", "tighter");
  const parts = [...document.querySelectorAll(".win > section")];
  for (const s of parts) s.style.zoom = "";
  for (const el of document.querySelectorAll(`${ONE_LINE}, ${WRAPS}`)) shrink(el);
  const foot = $(".foot");
  const tall = () => {
    const end = Math.max(...[...document.querySelectorAll(".win > section:not([hidden])")].map((s) => s.getBoundingClientRect().bottom));
    const f = foot.getBoundingClientRect();
    return end > f.top + 0.5 || f.bottom > win.getBoundingClientRect().bottom + 0.5;
  };
  for (const step of ["tight", "tighter"]) {
    if (!tall()) break;
    win.classList.add(step);
    for (const el of document.querySelectorAll(`${ONE_LINE}, ${WRAPS}`)) shrink(el);
  }
  if (tall()) {
    const shown = parts.filter((s) => !s.hidden);
    const room = win.clientHeight - $(".poster").offsetHeight - foot.offsetHeight;
    const need = shown.reduce((sum, s) => sum + s.offsetHeight, 0);
    const z = Math.max(0.7, Math.floor((room / need) * 100) / 100);
    for (const s of shown) s.style.zoom = String(z);
  }
}

// each map opens in the default browser, never in this window
for (const a of document.querySelectorAll(".dest")) {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    if (view?.phase === "running") invoke("open_map", { map: a.dataset.map });
  });
}

// the pace: a radio group, arrow keys move the choice (left and right swap in right-to-left languages)
const paces = [...document.querySelectorAll(".pace-track button")];
function choose(pace) {
  if (!view || view.pace === pace) return;
  render({ ...view, pace });
  invoke("set_pace", { pace });
}
for (const b of paces) {
  b.addEventListener("click", () => choose(b.dataset.pace));
  b.addEventListener("keydown", (e) => {
    const flip = document.documentElement.dir === "rtl" ? -1 : 1;
    const step = { ArrowRight: flip, ArrowDown: 1, ArrowLeft: -flip, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = paces[(paces.indexOf(b) + step + paces.length) % paces.length];
    next.focus();
    choose(next.dataset.pace);
  });
}

$(".switch").addEventListener("change", (e) => invoke("set_open_at_start", { on: e.target.checked }));
$(".retry").addEventListener("click", () => invoke(view?.failure === "moved" ? "quit" : "retry"));
$(".quit").addEventListener("click", () => invoke("quit"));
$(".update").addEventListener("click", () => invoke("update_now"));

// a launcher, not a web page: no context menu, no reload, no zoom
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("keydown", (e) => {
  if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && ["r", "R", "+", "-", "=", "0"].includes(e.key))) e.preventDefault();
});

// the window is 400 x 580; WebKitGTK zooms the whole page by the desktop's text scaling (GNOME "Large Text"), which
// would push the footer out of the window: then the drawing is scaled to fit it, as designed
function fit() {
  const z = Math.min(innerWidth / 400, innerHeight / 580);
  const zoomed = z < 0.98;
  win.style.width = zoomed ? "400px" : "";
  win.style.height = zoomed ? "580px" : "";
  win.style.zoom = zoomed ? String(z) : "";
}
fit();
addEventListener("resize", fit);

// listen first, then ask: a change in between still arrives, and an older answer is ignored (seq); the words of the
// language come first, and the fitting waits for the fonts
let ready = null;
const draw = (v) => {
  ready ||= Promise.all([load("en"), load(v.lang)]);
  ready.then(() => render(v));
};
listen("view", (e) => draw(e.payload)).then(() => invoke("view")).then(draw);
document.fonts.ready.then(() => { if (view) fitAll(); });
