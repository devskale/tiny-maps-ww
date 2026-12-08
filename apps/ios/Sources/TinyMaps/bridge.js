// tiny maps in the iOS app: what the page needs from the phone and may not have from WebKit on the app's own address.
// By WebKit's rules tinymaps://app is no secure context (the scheme is not https and the host is not localhost), and
// such a page has no navigator.share, navigator.clipboard or navigator.wakeLock, and navigator.geolocation refuses
// it (expected, not yet seen on a phone; this script works either way). It stands in for all four. The app puts it into each of its pages before the page's own scripts (a WKUserScript
// at document start, main frame only); it asks the app (Bridge.swift, message handler "tinymaps") for the position
// from Core Location, the system's share sheet, the pasteboard and the screen kept on, and the app answers through
// window.__tinymaps.answer(). It takes their place even where WebKit has them, so the page meets the same behaviour
// on every iOS version and the position needs the app's one permission prompt only. docs/apps.md has the contract.
(() => {
  const native = window.webkit?.messageHandlers?.tinymaps;
  if (!native || window.__tinymaps) return;
  const post = (m) => { try { native.postMessage(m); } catch { /* the app is closing this page */ } };
  let n = 0;
  // a callback of the page that throws must not stop the others: its error is reported as uncaught, as in a browser
  const call = (fn, arg) => { try { fn?.(arg); } catch (e) { setTimeout(() => { throw e; }); } };
  const answers = {};

  /* ---------- navigator.geolocation, from Core Location ---------- */
  const PERMISSION_DENIED = 1, POSITION_UNAVAILABLE = 2, TIMEOUT = 3;
  const MESSAGES = { 1: "User denied Geolocation", 2: "Position unavailable", 3: "Timeout expired" };
  const failure = (code) => ({ code, message: MESSAGES[code] || "", PERMISSION_DENIED, POSITION_UNAVAILABLE, TIMEOUT });
  const position = (p) => ({
    coords: { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy, altitude: p.altitude ?? null,
      altitudeAccuracy: p.altitudeAccuracy ?? null, heading: p.heading ?? null, speed: p.speed ?? null },
    timestamp: p.timestamp,
  });
  // the options as the Geolocation API reads them: no time limit, no older position and the coarse one by default
  const options = (o) => ({
    high: !!o?.enableHighAccuracy,
    maxAge: Math.max(0, Number(o?.maximumAge) || 0),
    timeout: o?.timeout == null ? Infinity : Math.max(0, Number(o.timeout) || 0),
  });
  // the requests still open, by id: getCurrentPosition until its answer, watchPosition until clearWatch
  const asks = new Map();
  let last = null;

  function open(once, ok, fail, o) {
    const id = ++n, opt = options(o), since = Date.now();
    // a position young enough is answered at once (maximumAge), as browsers do
    if (once && last && since - last.timestamp <= opt.maxAge) {
      const p = last;
      setTimeout(() => call(ok, position(p)));
      return id;
    }
    asks.set(id, { once, ok, fail, opt, since, timer: 0, granted: false });
    post({ op: "geo.start", id, high: opt.high });
    return id;
  }
  function close(id) {
    const a = asks.get(id);
    if (!a) return;
    clearTimeout(a.timer);
    asks.delete(id);
    post({ op: "geo.stop", id });
  }
  // the time limit counts from the permission on, as in browsers: the prompt may stay open longer than that. A watch
  // says TIMEOUT whenever no position came within the limit, and goes on waiting
  function arm(id, a) {
    clearTimeout(a.timer);
    if (!Number.isFinite(a.opt.timeout)) return;
    a.timer = setTimeout(() => {
      if (asks.get(id) !== a) return;
      if (a.once) close(id); else arm(id, a);
      call(a.fail, failure(TIMEOUT));
    }, a.opt.timeout);
  }
  answers["geo.granted"] = ({ ids }) => {
    for (const id of ids || []) {
      const a = asks.get(id);
      if (a && !a.granted) { a.granted = true; arm(id, a); }
    }
  };
  answers["geo.position"] = ({ position: p }) => {
    if (!p) return;
    last = p;
    for (const [id, a] of [...asks]) {
      // Core Location may first hand over a position it kept from before: only one the request accepts
      if (p.timestamp < a.since - a.opt.maxAge) continue;
      if (a.once) close(id); else arm(id, a);
      call(a.ok, position(p));
    }
  };
  answers["geo.error"] = ({ ids, code }) => {
    for (const id of ids || []) {
      const a = asks.get(id);
      if (!a) continue;
      if (a.once || code === PERMISSION_DENIED) close(id);
      call(a.fail, failure(code));
    }
  };
  const geolocation = {
    getCurrentPosition(ok, fail, o) { open(true, ok, fail, o); },
    watchPosition(ok, fail, o) { return open(false, ok, fail, o); },
    clearWatch(id) { if (asks.get(id)?.once === false) close(id); },
  };

  /* ---------- navigator.share and navigator.clipboard.writeText: the share sheet and the pasteboard ---------- */
  const waiting = new Map();
  const ask = (m) => new Promise((resolve, reject) => {
    const id = ++n;
    waiting.set(id, { resolve, reject, op: m.op });
    post({ ...m, id });
  });
  answers.done = ({ id, ok }) => {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (ok) w.resolve();
    // closing the share sheet is an AbortError, as in browsers (the page takes it as "not shared")
    else w.reject(w.op === "share" ? new DOMException("Share canceled", "AbortError") : new DOMException("Write failed", "NotAllowedError"));
  };
  // files (the photo mode's picture, the favourites' file) go to the app as base64, at most 25 MB together
  const MAX_FILES = 25 * 1024 * 1024;
  const fileOk = (files) => Array.isArray(files) && files.length > 0 && files.every((f) => f instanceof Blob)
    && files.reduce((a, f) => a + f.size, 0) <= MAX_FILES;
  const base64 = (blob) => new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
  async function share(data = {}) {
    const url = data.url == null ? "" : new URL(String(data.url), location.href).href;
    const files = data.files == null ? [] : fileOk(data.files)
      ? await Promise.all(data.files.map(async (f, i) => ({ name: f.name || `tiny-maps-${i + 1}`, type: f.type || "", data: await base64(f) })))
      : (() => { throw new TypeError("These files cannot be shared"); })();
    return ask({ op: "share", title: String(data.title ?? ""), text: String(data.text ?? ""), url, files, at: tapAt });
  }
  // where the finger last went down (the share button): the share sheet comes from there on an iPad; a download
  // link tells the app before its file arrives
  let tapAt = null;
  const rectOf = (el) => { const r = el?.getBoundingClientRect?.(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; };
  addEventListener("pointerdown", (e) => { tapAt = rectOf(e.target?.closest?.("button, a, [role=button], label") || e.target); }, true);
  addEventListener("click", (e) => { const a = e.target?.closest?.("a[download]"); if (a) post({ op: "anchor", at: rectOf(a) || tapAt }); }, true);
  const canShare = (data) => !!data && (data.files != null ? fileOk(data.files) : ["url", "text", "title"].some((k) => data[k] != null));
  const clipboard = { writeText: (text) => ask({ op: "copy", text: String(text) }) };

  /* ---------- navigator.wakeLock: the screen stays on (during navigation) ---------- */
  const locks = new Set();
  class Sentinel extends EventTarget {
    #released = false;
    onrelease = null;
    get type() { return "screen"; }
    get released() { return this.#released; }
    release() {
      if (!this.#released) {
        this.#released = true;
        locks.delete(this);
        if (!locks.size) post({ op: "awake", on: false });
        const e = new Event("release");
        this.dispatchEvent(e);
        call(this.onrelease, e);
      }
      return Promise.resolve();
    }
  }
  const wakeLock = {
    request(type = "screen") {
      if (type !== "screen") return Promise.reject(new TypeError(`no wake lock of type ${type}`));
      if (document.hidden) return Promise.reject(new DOMException("The page is not visible", "NotAllowedError"));
      const s = new Sentinel();
      locks.add(s);
      if (locks.size === 1) post({ op: "awake", on: true });
      return Promise.resolve(s);
    },
  };
  // a page that is hidden loses its wake locks, as in browsers; app.js asks again when it is shown
  document.addEventListener("visibilitychange", () => { if (document.hidden) for (const s of [...locks]) s.release(); });

  // the page's sounds in the phone's log: each audio context the page makes (the siren, the cabin, the radio, the
  // voice) and each change of its state (running, suspended, interrupted), so a sound that stays silent can be told
  {
    const A = window.AudioContext || window.webkitAudioContext;
    if (A) {
      let n = 0;
      const Wrapped = function (...args) {
        const ctx = new A(...args), id = ++n;
        const where = (new Error().stack || "").split("\n").slice(2, 3).join("").replace(/\?v=\w+/g, "").trim().slice(0, 120);
        post({ op: "log", level: "info", text: `audio ${id} made (${ctx.state}) ${where}` });
        ctx.addEventListener?.("statechange", () => post({ op: "log", level: "info", text: `audio ${id} ${ctx.state}` }));
        return ctx;
      };
      Wrapped.prototype = A.prototype;
      try { window.AudioContext = Wrapped; if (window.webkitAudioContext) window.webkitAudioContext = Wrapped; } catch {}
    }
  }

  // a phone app's feel where the page has none of its own: no grey flash on a tap, no callout (copy, look up, share)
  // on a long press, and no text selection, except in fields and where the page asks for it (user-select: text)
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`* { -webkit-tap-highlight-color: transparent; }
      html { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
      input, textarea, [contenteditable], [contenteditable] * { -webkit-touch-callout: default; -webkit-user-select: text; user-select: text; }`);
    // (and no zoom when a field gets the focus, which iOS does for text under 16 px: the page never zooms in the app)
    const adopt = () => {
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      const vp = document.querySelector('meta[name="viewport"]');
      if (vp && !/maximum-scale/.test(vp.content)) vp.content += ", maximum-scale=1, user-scalable=no";
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", adopt, { once: true }); else adopt();
  } catch {}

  // the map is up (html data-map="ready", boot.js): the app confirms an update of the web part on trial by it
  {
    const seen = () => document.documentElement?.dataset.map === "ready";
    const tell = () => post({ op: "page.ready" });
    const watch = new MutationObserver(() => { if (seen()) { watch.disconnect(); tell(); } });
    if (document.documentElement) watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-map"] });
  }

  // the page's warnings and errors into the phone's log (Console, or pymobiledevice3 syslog), as "tiny maps page: ..."
  {
    let sent = 0;
    const log = (level, args) => {
      if (++sent > 200) return;
      try { post({ op: "log", level, text: args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === "string" ? a : JSON.stringify(a))).join(" ").slice(0, 600) }); } catch {}
    };
    for (const level of ["error", "warn", "info"]) {
      const was = console[level].bind(console);
      console[level] = (...args) => { log(level, args); was(...args); };
    }
    addEventListener("error", (e) => log("error", [e.message, `${e.filename}:${e.lineno}`]));
    addEventListener("unhandledrejection", (e) => log("error", ["unhandled", e.reason?.message || String(e.reason)]));
    // (whether the page's settings outlived the last start: how many are kept, and whether a language was picked)
    addEventListener("load", () => { try { log("info", [`kept settings: ${localStorage.length}, language picked: ${localStorage.getItem("tv-lang") || "none"}`]); } catch (e) { log("warn", ["no localStorage", e.message]); } });
  }

  const install = (name, value) => Object.defineProperty(navigator, name, { value, configurable: true, enumerable: true });
  install("geolocation", geolocation);
  install("share", share);
  install("canShare", canShare);
  install("clipboard", clipboard);
  install("wakeLock", wakeLock);
  /* ---------- the microphone for the voice search, recorded by the app (no getUserMedia on the app's address) ---------- */
  // start(onSamples) resolves once the app records, or rejects with NotAllowedError when the microphone is not allowed;
  // the samples come at 16 kHz, mono, as Float32Array blocks; stop() ends it
  let micTake = null, micWait = null;
  const decode = (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer); };
  answers["mic.started"] = () => { micWait?.ok(); micWait = null; };
  answers["mic.error"] = (m) => { micWait?.fail(new DOMException(m.message || "microphone", m.code === 1 ? "NotAllowedError" : "NotReadableError")); micWait = null; micTake = null; };
  answers["mic.data"] = (m) => { if (micTake && m.pcm) call(micTake, decode(m.pcm)); };
  /* ---------- Apple's speech recognition on the iPhone, for the voice search (SpeechController) ---------- */
  // check(lang) -> { ok }: Apple has this language on the device (or can fetch it); prepare() -> true once its model
  // is there (the app may ask first); begin(lang) before listening; the samples go to it while the microphone runs;
  // finish() -> { nbest, conf } as the page's own model answers; cancel() ends without readings
  const speechWait = {};
  const speechAsk = (op, kind, extra = {}) => new Promise((ok, fail) => {
    speechWait[kind]?.fail(new Error("replaced"));
    speechWait[kind] = { ok, fail };
    post({ op, ...extra });
  });
  for (const kind of ["speech.status", "speech.ready", "speech.result"]) {
    answers[kind] = (m) => { const w = speechWait[kind]; delete speechWait[kind]; if (!w) return; if (m.error) w.fail(new Error(m.error)); else w.ok(m); };
  }
  const speech = Object.freeze({
    check: (lang) => speechAsk("speech.check", "speech.status", { lang }),
    prepare: () => speechAsk("speech.prepare", "speech.ready").then((m) => !!m.ok),
    // (context: names to expect, the streets and stops near the map; the app keeps at most 100)
    begin: (lang, context) => post({ op: "speech.begin", lang, ...(Array.isArray(context) ? { context: context.slice(0, 100).map(String) } : {}) }),
    finish: () => speechAsk("speech.finish", "speech.result").then((m) => ({ nbest: m.nbest || [], conf: m.conf || [] })),
    cancel: () => post({ op: "speech.cancel" }),
  });

  // (a start still waiting for the app when it is stopped, or when another start comes, is over: it rejects with an
  // AbortError at once. The app drops such a start without an answer (MicController), so it would wait for ever,
  // and a late answer must never settle the next start's promise)
  const mic = Object.freeze({
    start(onSamples) {
      micWait?.fail(new DOMException("replaced by another start", "AbortError"));
      micTake = onSamples;
      return new Promise((ok, fail) => { micWait = { ok, fail }; post({ op: "mic.start" }); });
    },
    stop() {
      micWait?.fail(new DOMException("stopped before it started", "AbortError")); micWait = null;
      micTake = null; post({ op: "mic.stop" });
    },
  });

  // the app's other messages (riding along: an announcement made, the ride over) reach the page as a "tinymaps" event;
  // post() is how the page tells the app about a ride (app.js, docs/apps.md "Riding along")
  const event = (m) => window.dispatchEvent(new CustomEvent("tinymaps", { detail: m }));
  // (the ride along, the navigation and the saved places for Siri: docs/apps.md)
  // the keyboard's height over the page, from the app (MapView.swift): the page's --kb and body.kb-up (app.js, which
  // measures it from the visual viewport in a browser, and leaves that to the app here: html data-kb-native)
  answers.keyboard = ({ h }) => {
    const root = document.documentElement, up = h > 80;
    root.dataset.kbNative = "1"; root.dataset.kbH = String(Math.max(0, Math.round(h)));
    root.style.setProperty("--kb", (up ? Math.round(h) : 0) + "px");
    document.body?.classList.toggle("kb-up", up);
    // (the page takes it from there once it runs: less what the layout viewport itself gave up, app.js)
    window.dispatchEvent(new Event("tinymaps-kb"));
    kbLog(h);
  };
  // (what the page measures once the keyboard has come or gone, into the phone's log as "tiny maps page kb: ...": the
  // viewports, the planner's box and the focused field, so a sheet under the keyboard can be told from the log)
  let kbT = 0, kbH = 0;
  const kbLog = (h) => {
    kbH = h; clearTimeout(kbT);
    kbT = setTimeout(() => {
      try {
        const vv = window.visualViewport, root = document.documentElement, trip = document.getElementById("trip"), f = document.activeElement;
        const box = (el) => { if (!el || el.hidden) return "-"; const r = el.getBoundingClientRect(); return `${Math.round(r.top)}..${Math.round(r.bottom)}`; };
        const cs = trip && getComputedStyle(trip);
        const v = [...document.scripts].map((s) => s.src).find((s) => /app\.js\?v=/.test(s))?.split("v=")[1] || "?";
        post({ op: "log", level: "kb", text: `h ${h}, --kb ${root.style.getPropertyValue("--kb")} top ${root.style.getPropertyValue("--kb-top") || "-"}, inner ${innerWidth}x${innerHeight}, vv ${vv ? `${Math.round(vv.height)} top ${Math.round(vv.offsetTop)}` : "-"}`
          + `, trip ${box(trip)} ${trip ? `[${trip.className}] bottom ${cs.bottom} max ${cs.maxHeight} style "${trip.getAttribute("style") || ""}" scroll ${Math.round(trip.scrollTop)}` : ""}`
          + `, focus ${f?.id || f?.tagName || "-"} ${box(f?.id ? f : null)}, suggest ${box(document.getElementById("suggest"))}, v ${v}` });
      } catch { /* a log line only */ }
    }, 600);
  };
  window.visualViewport?.addEventListener("resize", () => { if (document.documentElement.dataset.kbNative) kbLog(kbH); });
  // (live: a pinned departure and an aircraft followed in the Dynamic Island, LiveController)
  const RIDE = /^(ride|nav|mic|speech|voice|live)\.[a-z]+$|^favs$|^app\.sheet$|^log$/;
  Object.defineProperty(window, "__tinymaps", { value: Object.freeze({
    answer: (m) => (answers[m?.kind] ? answers[m.kind](m) : event(m)),
    post: (m) => { if (m && RIDE.test(m.op)) post(m); },
    // the app has Live Activities (the Dynamic Island): the page offers its pin and tells about an aircraft followed
    live: true,
    mic,
    speech,
  }) });
})();
