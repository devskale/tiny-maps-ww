// tiny maps launcher: draws what the app reports (src-tauri/src/main.rs, View) and passes on what the person chooses.
// German when the system speaks German, English otherwise.
const T = {
  de: {
    picture: "Die Karte von Wien mit 3D-Häusern, Orten und dem Spielerpfeil",
    starting: "Startet", running: "Läuft", failed: "Nicht gestartet",
    leadStartBrowser: "Die Karte öffnet sich gleich im Browser.",
    leadStart: "Gleich kannst du eine Karte öffnen.",
    leadRunBrowser: "Die Karte ist in deinem Browser offen.",
    leadRun: "Öffne eine Karte, sie erscheint in deinem Browser.",
    otherPort: (first, port) => `Port ${first} war schon belegt, darum diesmal ${port}.`,
    nav: "Karte öffnen",
    austria: "Österreich", vienna: "Wien", world: "Welt",
    open: (name) => `${name} im Browser öffnen`,
    paceHead: "Öffis aktualisieren",
    live: "Live", normal: "Normal", saver: "Sparsam",
    note: {
      live: "Live-Zeiten in Wien alle 30 s, neue Fahrzeuge nach 10 s",
      normal: "Live-Zeiten in Wien jede Minute, neue Fahrzeuge nach 20 s",
      saver: "Live-Zeiten in Wien alle 2 Minuten, neue Fahrzeuge nach 25 s",
    },
    openAtStart: "Karte beim Start öffnen",
    footNote: "Fenster schließen beendet tiny maps auch.",
    quit: "Beenden", quitLabel: "tiny maps beenden",
    failHead: "tiny maps konnte nicht starten",
    failPort: (a, b) => `Für die Karte war kein freier Port zu finden: ${a} bis ${b} sind belegt oder gesperrt.`,
    failStart: "Der Teil von tiny maps, der die Karte ausliefert, ist nicht angelaufen.",
    failDo: "Schließ Programme, die du gerade nicht brauchst, und starte noch einmal.",
    system: (text) => `Meldung des Systems: ${text}`,
    retry: "Nochmal starten",
  },
  en: {
    picture: "The map of Vienna with 3D buildings, places and the player arrow",
    starting: "Starting", running: "Running", failed: "Not started",
    leadStartBrowser: "The map opens in your browser in a moment.",
    leadStart: "You can open a map in a moment.",
    leadRunBrowser: "The map is open in your browser.",
    leadRun: "Open a map, it appears in your browser.",
    otherPort: (first, port) => `Port ${first} was already taken, so this time it is ${port}.`,
    nav: "Open a map",
    austria: "Austria", vienna: "Vienna", world: "World",
    open: (name) => `Open ${name} in the browser`,
    paceHead: "Transit updates",
    live: "Live", normal: "Normal", saver: "Saver",
    note: {
      live: "Live times in Vienna every 30 s, new vehicles after 10 s",
      normal: "Live times in Vienna every minute, new vehicles after 20 s",
      saver: "Live times in Vienna every 2 minutes, new vehicles after 25 s",
    },
    openAtStart: "Open the map at start",
    footNote: "Closing this window also stops tiny maps.",
    quit: "Quit", quitLabel: "Quit tiny maps",
    failHead: "tiny maps could not start",
    failPort: (a, b) => `No free port was found for the map: ${a} to ${b} are taken or blocked.`,
    failStart: "The part of tiny maps that serves the map did not start.",
    failDo: "Close programs you do not need right now and start again.",
    system: (text) => `System message: ${text}`,
    retry: "Start again",
  },
};
const FIRST = 8787, LAST = 8806;
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const $ = (s) => document.querySelector(s);
const win = $(".win");
let view = null;

function address(port, map) {
  if (map === "vienna") return `http://localhost:${port}/wien`;
  if (map === "world") return `http://localhost:${port + 1}`;
  return `http://localhost:${port}`;
}

function render(v) {
  if (view && v.seq < view.seq) return;
  view = v;
  const t = T[v.lang] || T.en;
  document.documentElement.lang = v.lang;
  win.dataset.phase = v.phase;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t[el.dataset.t];
  $(".poster-pic").setAttribute("aria-label", t.picture);
  $(".bar-text").textContent = t[v.phase];

  const running = v.phase === "running";
  $(".lead-main").textContent = running ? (v.browser ? t.leadRunBrowser : t.leadRun) : (v.browser ? t.leadStartBrowser : t.leadStart);
  const note = $(".lead-note");
  note.hidden = !(running && v.port !== FIRST);
  note.textContent = note.hidden ? "" : t.otherPort(FIRST, v.port);

  $(".dests").setAttribute("aria-label", t.nav);
  for (const a of document.querySelectorAll(".dest")) {
    const map = a.dataset.map, url = address(v.port, map);
    a.href = url;
    a.querySelector(".dest-name").textContent = t[map];
    a.querySelector(".dest-addr").textContent = url;
    a.setAttribute("aria-label", t.open(t[map]));
    if (running) a.removeAttribute("aria-disabled"); else a.setAttribute("aria-disabled", "true");
  }

  $(".pace-track").setAttribute("aria-label", t.paceHead);
  for (const b of document.querySelectorAll(".pace-track button")) {
    const on = b.dataset.pace === v.pace;
    b.textContent = t[b.dataset.pace];
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  $(".pace-note").textContent = t.note[v.pace];
  $(".switch").checked = v.openAtStart;

  const failed = v.phase === "failed";
  $(".maps").hidden = failed;
  $(".settings").hidden = failed;
  $(".fail").hidden = !failed;
  if (failed) {
    $(".fail-what").textContent = v.failure === "port" ? t.failPort(FIRST, LAST) : t.failStart;
    $(".fail-sys").textContent = v.system ? t.system(v.system) : "";
    $(".fail-sys").hidden = !v.system;
  }
  $(".quit").setAttribute("aria-label", t.quitLabel);
  invoke("drawn", { phase: v.phase }).catch(() => {});
}

// each map opens in the default browser, never in this window
for (const a of document.querySelectorAll(".dest")) {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    if (view?.phase === "running") invoke("open_map", { map: a.dataset.map });
  });
}

// the pace: a radio group, arrow keys move the choice
const paces = [...document.querySelectorAll(".pace-track button")];
function choose(pace) {
  if (!view || view.pace === pace) return;
  render({ ...view, pace });
  invoke("set_pace", { pace });
}
for (const b of paces) {
  b.addEventListener("click", () => choose(b.dataset.pace));
  b.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = paces[(paces.indexOf(b) + step + paces.length) % paces.length];
    next.focus();
    choose(next.dataset.pace);
  });
}

$(".switch").addEventListener("change", (e) => invoke("set_open_at_start", { on: e.target.checked }));
$(".retry").addEventListener("click", () => invoke("retry"));
$(".quit").addEventListener("click", () => invoke("quit"));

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

// listen first, then ask: a change in between still arrives, and an older answer is ignored (seq)
listen("view", (e) => render(e.payload)).then(() => invoke("view")).then(render);
