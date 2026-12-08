// The voice search (docs/voice-search.md; Bogen "tiny vienna", page "Spracheingabe"): a microphone in the search
// field and in the route planner's start and goal, for the languages that have a speech model on the device
// (scripts/asr_models.json). The first tap asks before anything is downloaded and says how much; the model is then
// kept on the device (sw.js, ASR cache) and works without
// a network. A tap listens; the end of speech stops it (an energy gate over 20 ms frames, 0.8 s of quiet after the last
// word); the audio goes to the worker (site/asr-worker.mjs) and is thrown away after it; what was heard is matched with
// the map's names (app.js, site/match.mjs) and shown as a short list to tap. Silence or noise alone give no text.
// No audio leaves the device. ?asrtest opens a measuring panel (timings, readings, the recording as a WAV).
// In German and English, with the map's voice switched on and already on the device, a short spoken dialog follows
// where it helps (site/voice-dialog.mjs decides what to ask): "Meinst du ...?" when unsure, which of two to four places
// of one name, and "Zu Fuß, mit den Öffis oder mit dem Auto?" after "navigiere zu ..."; one answer each, no new tap.
const Q = new URL(import.meta.url).search;
const { TEXT } = await import(new URL("./voice-search-text.mjs" + Q, import.meta.url).href);
const SR = 16000, FRAME = 320;            // 20 ms frames at 16 kHz
const QUIET_END = 40, NO_SPEECH = 350, MAX_FRAMES = 750;   // 0.8 s of quiet after speech; 7 s without any; 15 s at most
const PAD = 15;                           // 0.3 s kept around the speech
const TAP_GAP = 300;                      // ms: taps on a microphone closer than this count once
const MIC = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="2.5" width="6" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const MIC_OFF = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="2.5" width="6" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5M3 3l14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const CHECK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5 8 14.5 16 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SIGNAL = '<svg class="vs-signal" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16v-2M8 16v-5M12 16V8M16 16V4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

// words heard that read like a sentence, not a place: four words or more (Vietnamese, a word per syllable: seven) in
// Latin letters, without a number and without a word of a street ("Ich suche meinen Schlüssel", or what a speech model
// makes of a garbled recording). Words in other scripts go on as before (their names cannot match here anyway)
const STREETISH = /(strasse|str|gasse|platz|weg|allee|ring|kai|markt|brucke|zeile|street|road|avenue|lane|square|calle|avenida|plaza|duong|pho|kalye)$/;
// (the nearest of a kind or a chain is a place too: "Billa in der Nähe", "nearest pharmacy")
const NEARISH = /^(nahe|nachste[nrsm]?|naheste[nrsm]?|umgebung|near|nearby|nearest|closest|cerca|cercana|cercano|malapit|pinakamalapit)$/;
// (a name that begins with its kind is a place's name however long: "Restaurant zum goldenen Hirschen")
const PLACEISH = /^(restaurant|gasthaus|gasthof|wirtshaus|heuriger|hotel|pension|cafe|kaffee|kaffeehaus|konditorei|bar|pizzeria|museum|kirche|schule|park|bahnhof|flughafen|apotheke|spital|krankenhaus|theater|kino|hospital|church|school|station|airport|museo|iglesia|hostal)$/;
// shown text never breaks at a hyphen between letters ("U-Bahn-Station" stays on one line, as in the settings)
const unbroken = (s) => String(s).replace(/(\p{L})-(?=\p{L})/gu, "$1‑");
// a phrase the model wrote twice ("Stephans Platz Stephans Platz", running on into the silence) shown once, without
// its closing full stop
export function once(text) {
  const t = (text || "").trim().replace(/[.!?]+$/, ""), w = t.split(/\s+/), h = w.length / 2;
  const key = (a) => a.join(" ").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "");
  return w.length > 1 && Number.isInteger(h) && key(w.slice(0, h)) === key(w.slice(h)) ? w.slice(0, h).join(" ").replace(/[,;:]+$/, "") : t;
}
// (a wish to go there is not part of the place: "Navigiere zum Brandenburger Tor" counts as "Brandenburger Tor")
// (lenient with the verb, which the model often splits or mishears: "Navi Gere zum ...", "Dring mich zur ...")
const WISH = /^(?:(?:na|ja|also|hey|ok|okay|so|bitte) )*(?:navi\S*|nawi\S*|\S*gier\S*|\S*gir\S*|\S*ring\S*|fuhr\S*|fuehr\S*|leit\S*|wie|route|der weg|ich|take|get|guide|how|navigate|directions)(?: \S+){0,3}? (?:zu[mr]?|nach|in die|ins|an den|auf den|to)(?: the)? /;
export function sentence(text, lang) {
  const plain = (text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
  const w = (plain + " ").replace(WISH, "").split(" ").filter(Boolean);
  if (!w.length || w.some((x) => !/^[a-z0-9]+$/.test(x))) return false;
  // (a street's word at the end of a longer word: "Weyringergasse", "Ring" alone or "bring" are not)
  const street = (x) => x.length >= 6 && STREETISH.test(x) || /^(strasse|gasse|platz|allee|street|road|avenue|square|calle|plaza)$/.test(x);
  if (w.some((x) => /\d/.test(x) || street(x) || NEARISH.test(x)) || PLACEISH.test(w[0])) return false;
  return w.length >= (lang === "vi" ? 7 : 4);
}

export function setup(o) {
  const T = TEXT[o.lang] || TEXT.en;
  const t = (i, vars) => { let s = T[i] ?? TEXT.en[i]; for (const k in vars || {}) s = s.split(`{${k}}`).join(vars[k]); return s; };
  if (!document.querySelector("link[data-vs]")) {
    const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./voice-search.css" + Q, import.meta.url).href });
    l.dataset.vs = "1"; document.head.append(l);
  }
  let worker = null, ready = null, idle = 0, rec = null, busy = false, lastAudio = null;
  // A recogniser of the device's own, when the page runs in an app that has one (the iOS app: Apple's speech
  // recognition on the iPhone, window.__tinymaps.speech; docs/apps.md "Voice search in the app"). It hears the same
  // samples the page gets while listening and gives readings as the model here does ({ nbest, conf }). For each
  // listening turn: begin() before, finish() for the readings, cancel() when nothing is to be read. check(lang)
  // says once whether it has this language (else the model here is used), prepare() fetches its language first.
  const native = o.native ?? window.__tinymaps?.speech ?? null;
  let nativeFor = null;
  // (an app that does not answer within 3 s has none: the model here is used)
  const nativeOk = () => (native ? (nativeFor ??= Promise.race([native.check(o.lang).then((r) => !!r?.ok, () => false),
    new Promise((r) => setTimeout(() => r(false), 3000))])) : Promise.resolve(false));
  // the model in its worker: loaded once a session, the worker ended after five idle minutes (memory on a phone)
  function engine(onProgress, runtime = false) {
    clearTimeout(idle);
    if (ready) return ready;
    worker = new Worker(new URL("./asr-worker.mjs" + Q, import.meta.url).href, { type: "module" });
    ready = new Promise((res, rej) => {
      worker.onmessage = ({ data }) => {
        if (data.type === "progress") onProgress?.(data.loaded, data.total);
        else if (data.type === "ready") { res(data.ms); localStorage.setItem("tv-asr", o.model); }
        else if (data.type === "error") rej(new Error(data.message));
      };
      worker.onerror = (e) => rej(new Error(e.message || "worker"));
    }).catch((err) => { worker?.terminate(); worker = null; ready = null; throw err; });
    worker.postMessage({ type: "load", lang: o.model, dv: o.dv, runtime: !!runtime });
    return ready;
  }
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (!rec && !busy) { worker?.terminate(); worker = null; ready = null; } }, 300000); };
  let seq = 0;
  // how well each text fits the last recording (site/asr-worker.mjs score()): names that sound alike weighed by the
  // sound itself (site/match.mjs refine())
  function weigh(texts) {
    const id = ++seq;
    return new Promise((res, rej) => {
      const on = ({ data }) => { if (data.type === "scores" && data.id === id) { worker.removeEventListener("message", on); data.error ? rej(new Error(data.error)) : res(data.scores); } };
      worker.addEventListener("message", on);
      worker.postMessage({ type: "score", id, texts });
    });
  }
  function recognize(audio, beams = 4) {
    const id = ++seq;
    return new Promise((res, rej) => {
      const on = ({ data }) => { if (data.type === "result" && data.id === id) { worker.removeEventListener("message", on); data.error ? rej(new Error(data.error)) : res(data); } };
      worker.addEventListener("message", on);
      const copy = Float32Array.from(audio);
      worker.postMessage({ type: "run", id, audio: copy, beams }, [copy.buffer]);
    });
  }

  // what still has to come over the network for this language, in bytes (0: all on the device)
  async function missing() {
    const man = await fetch(`/asr/manifest.json?v=${o.dv}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const m = man?.models?.[o.model];
    if (!m) return { bytes: -1 };
    let bytes = 0;
    const has = async (path) => ("caches" in self ? !!(await caches.match(new URL(path, location.href).href).catch(() => null)) : false);
    for (const [f, v] of Object.entries(m.files)) if (!(await has(`/asr/${o.model}/${f}`))) bytes += v.bytes;
    let runtime = false;
    // (the iOS app carries ONNX Runtime with the voice: nothing to fetch for it)
    if (!window.__tinymaps?.mic && !(await has("/tts/ort-wasm-simd-threaded.wasm"))) {
      runtime = true;
      const head = await fetch(`/tts/ort-wasm-simd-threaded.wasm?v=${o.dv}`, { method: "HEAD" }).catch(() => null);
      bytes += Number(head?.headers.get("content-length")) || 15000000;
    }
    // (without a service worker nothing is kept: asked once, then the browser's own cache serves them)
    if (bytes && !navigator.serviceWorker?.controller && localStorage.getItem("tv-asr") === o.model) bytes = 0;
    return { bytes, runtime };
  }
  const mb = (b) => Math.max(1, Math.round(b / 1048576)).toLocaleString(o.locale);

  // the question before the first download, with the size, then the download in the same sheet
  // (failed: said where the tap came from, when the download breaks off)
  function ask(bytes, runtime, failed) {
    return new Promise((done) => {
      const sheet = Object.assign(document.createElement("div"), { className: "vs-sheet" });
      sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true");
      const cell = (navigator.connection?.type === "cellular") ? "" : " hidden";
      sheet.innerHTML = `<div><span class="vs-grip"></span><div class="vs-head"><span>${MIC}</span><div><h2></h2><p></p></div></div>
        <ul class="vs-list"><li>${CHECK}<span></span></li><li>${CHECK}<span></span></li><li>${CHECK}<span></span></li></ul>
        <div class="vs-cell"${cell}>${SIGNAL}<span></span></div><div class="vs-bar" hidden><i></i></div>
        <div class="vs-actions"><button type="button" class="no"></button><button type="button" class="go"></button></div></div>`;
      const [h2, sub] = [sheet.querySelector("h2"), sheet.querySelector(".vs-head p")];
      h2.textContent = t(1); sub.textContent = t(2, { n: mb(bytes) });
      sheet.querySelectorAll(".vs-list span").forEach((s, i) => { s.textContent = t(3 + i); });
      sheet.querySelector(".vs-cell span").textContent = t(6, { n: mb(bytes) });
      const no = sheet.querySelector(".no"), go = sheet.querySelector(".go"), bar = sheet.querySelector(".vs-bar"), fill = bar.firstElementChild;
      no.textContent = t(7); go.textContent = t(8, { n: mb(bytes) });
      // one of the page's sheets while it is there (site/sheet.mjs): Esc, the back step and a swipe down say no
      let own = null;
      const close = (v) => { own?.forget(); sheet.remove(); removeEventListener("keydown", esc, true); done(v); };
      const esc = (e) => { if (e.key === "Escape" && !own) { e.stopPropagation(); close(false); } };
      addEventListener("keydown", esc, true);
      no.addEventListener("click", () => { worker?.terminate(); worker = null; ready = null; close(false); });
      sheet.addEventListener("click", (e) => { if (e.target === sheet && go.hidden === false) close(false); });
      go.addEventListener("click", () => {
        go.hidden = true; bar.hidden = false; h2.textContent = t(9); sub.textContent = t(10, { a: 0, b: mb(bytes) });
        engine((loaded, total) => { fill.style.width = `${Math.min(100, (100 * loaded) / total)}%`; sub.textContent = t(10, { a: mb(loaded), b: mb(total) }); }, runtime)
          .then(() => close(true), () => { close(false); failed?.(); });
      });
      document.body.append(sheet);
      own = o.makeSheet?.(sheet.firstElementChild, { kind: "top", scrim: false, head: ".vs-head", close: () => { if (go.hidden === false) close(false); } }) || null;
      go.focus();
    });
  }

  // ---------------------------------------------------------------- listening
  // (opt: noSpeech and max in frames for a follow-up answer; keep: the audio context stays open for the next turn of a
  // dialog, made within the first tap; bars: the level meter to draw)
  async function listen(ctx, opt = {}) {
    const NS = opt.noSpeech ?? NO_SPEECH, MX = opt.max ?? MAX_FRAMES;
    // (in the iOS app the page has no getUserMedia, its address being no secure context: the app records and hands
    // over the samples at 16 kHz itself, docs/apps.md "Voice search in the app")
    const app = window.__tinymaps?.mic || null;
    const stream = app ? null : await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const src = app ? null : ctx.createMediaStreamSource(stream);
    const ratio = app ? 1 : ctx.sampleRate / SR;
    const frames = [], levels = new Float32Array(20);
    let carry = new Float32Array(0), pos = 0, n = 0, started = -1, last = -1, loud = 0, quietN = 0, stopped = false;
    // (the room's floor: the quietest frame of the last 1.5 s, so it follows a street that gets louder or quieter)
    const recent = new Float32Array(75).fill(1);
    let resolve;
    const done = new Promise((r) => { resolve = r; });
    let node;
    const finish = (why) => {
      if (stopped) return; stopped = true;
      try { node?.disconnect(); src?.disconnect(); } catch {}
      if (stream) for (const tr of stream.getTracks()) tr.stop();
      app?.stop();
      if (!opt.keep) ctx.close().catch(() => {});
      cancelAnimationFrame(raf);
      const all = new Float32Array(frames.length * FRAME); frames.forEach((f, i) => all.set(f, i * FRAME));
      const speech = started >= 0 ? all.subarray(Math.max(0, (started - PAD) * FRAME), Math.min(all.length, (last + PAD) * FRAME)) : null;
      resolve({ speech, all, why, frames: frames.length, speechFrames: started >= 0 ? last - started + 1 : 0, rate: app ? SR : ctx.sampleRate });
    };
    // 16 kHz from the device's rate: each output sample the mean of the input samples it covers
    const take = (block) => {
      if (stopped) return;
      const inp = new Float32Array(carry.length + block.length); inp.set(carry); inp.set(block, carry.length);
      const out = [];
      while (pos + ratio <= inp.length) { let s = 0; const a = Math.floor(pos), b = Math.floor(pos + ratio); for (let i = a; i < b; i++) s += inp[i]; out.push(s / Math.max(1, b - a)); pos += ratio; }
      const used = Math.floor(pos); carry = inp.slice(used); pos -= used;
      for (const s of out) { cur[ci++] = s; if (ci === FRAME) { frame(cur); cur = new Float32Array(FRAME); ci = 0; } }
    };
    let cur = new Float32Array(FRAME), ci = 0;
    const frame = (f) => {
      frames.push(f);
      let e = 0; for (let i = 0; i < FRAME; i++) e += f[i] * f[i];
      const rms = Math.sqrt(e / FRAME);
      recent[n % 75] = rms;
      let floor = Infinity; for (let i = 0; i < Math.min(n + 1, 75); i++) if (recent[i] < floor) floor = recent[i];
      const speaking = n >= 5 && rms > Math.max(floor * 3, 0.004);
      if (speaking) { loud++; quietN = 0; if (loud >= 4 && started < 0) started = n - 3; if (started >= 0) last = n; } else { loud = 0; if (started >= 0) quietN++; }
      levels.copyWithin(0, 1); levels[19] = Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-9) + 60) / 45));
      n++;
      if (started >= 0 && quietN >= QUIET_END) finish("quiet");
      else if (started < 0 && n >= NS) finish("nothing");
      else if (n >= MX) finish("long");
    };
    if (app) {
      await app.start((block) => take(block));
    } else if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      await ctx.audioWorklet.addModule(new URL("./asr-capture.js" + Q, import.meta.url).href);
      node = new AudioWorkletNode(ctx, "asr-capture");
      node.port.onmessage = ({ data }) => take(data);
      src.connect(node);
    } else {
      // (older Safari: no AudioWorklet)
      node = ctx.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = (e) => take(e.inputBuffer.getChannelData(0).slice(0));
      src.connect(node); node.connect(ctx.destination);
    }
    // (big: the search's or the planner's meter of 20 bars, else a small one: the follow-up's, the voice commands')
    const bars = opt.bars || [], tall = opt.big ? 56 : 20, off = 20 - bars.length;
    let raf = 0;
    const draw = () => { bars.forEach((b, i) => { const v = levels[off + i]; b.style.height = `${(opt.big ? 8 : 6) + Math.round(v * tall)}px`; b.classList.toggle("on", v > 0.05); }); raf = requestAnimationFrame(draw); };
    raf = requestAnimationFrame(draw);
    return { done, stop: () => finish("tap"), cancel: () => { finish("cancel"); } };
  }

  // ---------------------------------------------------------------- the fields with a microphone
  // The search field and the route planner's start and goal (app.js): each a target with its own button, field and
  // list, all hearing through the one recogniser and model above. g: the field's own parts (mic, input, find: the
  // surface it lives in, whose hidden attribute ends its listening; anchor: what its panel follows; list, show, typed,
  // onStart; talk, pick, route and modes for the spoken follow-up, which only the search has)
  const targets = [], panels = new Map();
  let cur = null, blocked = false, D = null;
  function target(g) {
    const me = {};
    const mic = g.mic;
    mic.classList.add("vs-mic"); mic.innerHTML = MIC; mic.setAttribute("aria-label", t(0)); mic.title = t(0); mic.hidden = false;
    // the panel under the field: listening, recognising, a message (the planner's two fields share theirs)
    let P = panels.get(g.anchor);
    if (!P) {
      const panel = Object.assign(document.createElement("div"), { className: "vs-panel", hidden: true });
      panel.setAttribute("role", "status"); panel.setAttribute("aria-live", "polite");
      g.anchor.after(panel);
      const meter = Object.assign(document.createElement("div"), { className: "vs-meter" });
      meter.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 20; i++) meter.append(document.createElement("i"));
      const title = Object.assign(document.createElement("p"), { className: "vs-title" }), note = Object.assign(document.createElement("p"), { className: "vs-note" });
      panel.append(meter, title, note);
      panels.set(g.anchor, P = { panel, meter, title, note });
    }
    const { panel, meter, title, note } = P;
    const say = (kind, a, b, withMeter = false) => {
      panel.className = "vs-panel" + (kind ? " is-" + kind : ""); panel.hidden = false; panel.dataset.for = g.name || "";
      meter.hidden = !withMeter; title.textContent = a || ""; title.hidden = !a; note.textContent = b || ""; note.hidden = !b;
    };
    const quiet = () => { if (panel.dataset.for === (g.name || "")) panel.hidden = true; };

    // ---------------------------------------------------------------- one turn: tap, speak, pick
    // (the button and the field as before listening; crossed out while the browser blocks the microphone)
    let ph = null;
    function resetMic() {
      mic.classList.remove("is-live"); mic.classList.toggle("is-off", blocked); mic.innerHTML = blocked ? MIC_OFF : MIC;
      mic.setAttribute("aria-label", t(0)); mic.title = t(0); if (ph != null) { g.input.placeholder = ph; ph = null; }
    }
    async function turn() {
      // (one recogniser for every field: a tap while another field listens ends that one)
      if (busy) { if (cur !== me) rec?.cancel(); return; }
      // (the audio context starts within the tap: Safari allows sound only from a gesture. At the device's own rate,
      // 44.1 or 48 kHz, and made 16 kHz here (take, below): a context asked for 16 kHz leaves converting the microphone
      // to the browser, which browsers do not do alike (the likely cause of sentences nobody said on iPhones), and Firefox
      // refuses it. Measured: 50 clips at 44.1 and 48 kHz through take() match the same place as at 16 kHz in 48.
      // With the spoken follow-up the map's voice output is unlocked in the same tap, and this context stays open for
      // the answers)
      const ctx = new (self.AudioContext || self.webkitAudioContext)();
      // (only with the voice output unlocked here, in the tap, may the dialog speak: an iPhone keeps it silent otherwise)
      const unlocked = talkOk;
      if (unlocked) g.talk.audio();
      busy = true; cur = me;
      // (the phone's recogniser begun for this turn and not yet finished or cancelled: cancelled at the end whatever
      // happened, so it never runs on into the next turn)
      let nativeOpen = false;
      // (what the field said before: back in it when nothing comes of this turn, "Mein Standort" or the goal's name)
      const prev = g.input.value;
      for (const x of targets) if (x !== me) x.quiet();
      try {
        // (loaded in this session already: no question, even if the files came before the service worker could keep them)
        const own = await nativeOk();
        if (own && !(await native.prepare().catch(() => false))) { ctx.close(); say("error", t(19)); return; }
        const need = own || ready ? { bytes: 0 } : await missing();
        if (need.bytes < 0) { ctx.close(); say("error", t(19)); return; }
        if (need.bytes > 0) {
          ctx.close();
          if (await ask(need.bytes, need.runtime, () => say("error", t(19)))) say("info", t(20));
          return;
        }
        const loading = own ? null : engine();
        // (the phone's recogniser is told the names near the map to expect, where it can use them: docs/apps.md; those
        // found when the search opened, never waited for)
        if (own) { native.begin(o.lang, near || undefined); nativeOpen = true; }
        quiet(); g.onStart?.();
        say("", t(11), t(13), true); meter.classList.remove("is-still");
        ph ??= g.input.placeholder;
        mic.classList.add("is-live"); mic.setAttribute("aria-label", t(23)); mic.title = t(23); g.input.value = ""; g.input.placeholder = t(11);
        try { rec = await listen(ctx, { keep: true, bars: [...meter.children], big: true }); } catch (err) {
          ctx.close().catch(() => {});
          if (own) { native.cancel(); nativeOpen = false; }
          if (err?.name === "NotAllowedError" || err?.name === "SecurityError") { blocked = true; say("error", t(17), t(24)); }
          else say("error", t(18));
          return;
        }
        blocked = false; mic.classList.remove("is-off");
        // (the planner's start and goal take places and addresses, no flights: their own words)
        say("", t(g.name === "find" ? 12 : 26), t(13), true);
        const r = await rec.done; rec = null;
        resetMic();
        if (r.why === "cancel") { if (own) { native.cancel(); nativeOpen = false; } quiet(); return; }
        lastAudio = r;
        if (!r.speech || r.speechFrames < 8) { if (own) { native.cancel(); nativeOpen = false; } say("info", "", t(16)); return; }
        say("", t(14), "", true); meter.classList.add("is-still");
        if (own) nativeOpen = false;
        const res = own ? await native.finish() : (await loading, await recognize(r.speech, 4));
        // (a reading the model itself barely believes is noise made into words: in the bench below -1.25 per token for
        // 1 % of speech and most of the noise that got through the gate)
        const conf = res.conf?.[0] ?? 0;
        // (the page's own model weighs names that sound alike against the recording; the phone's recogniser cannot)
        const found = conf < -1.25 ? { nothing: true } : await o.heard(res.nbest, own ? {} : { score: weigh });
        o.log?.({ rec: r, res, found });
        if (!found || found.nothing) { say("info", "", t(16)); return; }
        // (words that name no place and read like a sentence: said so, not put into the field)
        found.text = once(found.text);
        if (!found.items.length && sentence(found.text, o.lang)) { say("info", "", t(25)); return; }
        quiet();
        g.input.value = found.text;
        // the spoken follow-up where the map has a voice for this language, switched on and already on the device
        if (unlocked && await talkReady()) {
          // (the voice failing, or anything else in the dialog: the list as without it)
          await converse(found, conf, res.nbest, ctx).catch((err) => {
            if (err === ENDED) return;
            console.warn("voice search dialog", err);
            endTalk("list");
            if (found.items.length) g.show(found.items, t(15, { text: found.text }), true); else g.typed(found.text);
          });
          return;
        }
        if (found.items.length) g.show(found.items, t(15, { text: found.text }), true);
        else g.typed(found.text);
      } catch (err) {
        if (err !== ENDED) { console.warn("voice search", err); say("error", t(19)); }
      } finally {
        if (nativeOpen) native.cancel();
        busy = false; rec = null; cur = null; resetMic(); rest(); endTalk();
        if (!g.input.value && prev) g.input.value = prev;
        if (ctx.state !== "closed") ctx.close().catch(() => {});
      }
    }

    // ---------------------------------------------------------------- the spoken follow-up (site/voice-dialog.mjs)
    // At most two spoken questions in a row; while the map speaks the microphone is closed, then it listens for one
    // answer (4 s without speech or 6 s in all at most). A tap on a row, the microphone, the close button or typing ends
    // it at once. #find carries data-vs-talk (speaking, listening, thinking) while it runs, data-vs-asked (what was
    // said) and data-vs-outcome when it ends (pick, route, list, typed, cancel), for the test page and the tests.
    const ENDED = new Error("ended");
    // (talkOk: whether the dialog can speak, known before the tap, so the map's voice output is unlocked within the tap
    // only then: checked when the search opens)
    let talking = null, talkOk = false;
    async function talkReady() {
      if (!g.talk?.on()) return false;
      if (!g.talk.loaded()) {
        // (only a voice that is already on the device: never 37 MB without asking)
        if (!("caches" in self)) return false;
        for (const f of g.talk.files) if (!(await caches.match(new URL(f, location.href).href).catch(() => null))) return false;
      }
      D ??= await import(new URL("./voice-dialog.mjs" + Q, import.meta.url).href).catch(() => null);
      return !!D?.TALK[o.lang];
    }
    // the districts of Wien (site/data/wien/districts.json), to tell two places of one name apart
    let districts = null;
    const districtsOf = () => (districts ??= o.city === "wien" ? fetch(`/data/wien/districts.json?v=${o.dv}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null));
    const inRing = (p, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
    function districtAt(fc, p) {
      for (const f of fc?.features || []) {
        const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        if (polys.some((poly) => inRing(p, poly[0]))) return { nr: f.properties.nr, name: f.properties.name };
      }
      return null;
    }
    // the strip under the search bar: the question, then "Ich höre zu" with a small meter and the time left
    const box = Object.assign(document.createElement("div"), { className: "vs-talk", hidden: true });
    box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite");
    panel.after(box);
    const SPEAKER = '<span class="vs-speaker" aria-hidden="true"><i></i><i></i><i></i></span>';
    function endTalk(outcome) {
      if (outcome && talking) g.find.dataset.vsOutcome = outcome;
      if (!talking && !outcome) return;
      talking?.stop();
      talking = null;
      delete g.find.dataset.vsTalk;
      box.hidden = true; box.replaceChildren();
      mic.classList.remove("is-shut");
    }
    async function converse(found, conf, nbest, ctx) {
      const T = D.TALK[o.lang];
      const asked = [];
      let budget = 2, src = null, pending = null;
      const state = { over: false };
      talking = { stop: () => { state.over = true; try { src?.stop(); } catch {} rec?.cancel(); pending?.({ tap: "end" }); } };
      g.find.dataset.vsAsked = ""; delete g.find.dataset.vsOutcome;
      const check = () => { if (state.over) throw ENDED; };
      // the rows of the list, numbered where a question names them
      const rows = () => [...(g.list?.querySelectorAll('[role="option"]') || [])];
      const number = (n) => rows().forEach((b, i) => { b.querySelector(".vs-num")?.remove(); if (i < n) b.append(Object.assign(document.createElement("span"), { className: "vs-num", textContent: String(i + 1) })); });
      const showList = (items, text = found.text) => { g.show(items, t(15, { text }), true); };
      // one question: said with the voice (the microphone closed), then one answer heard; a tap on a button answers too
      async function ask(question, { buttons = [], hint = "" } = {}) {
        check(); budget--; asked.push(question); g.find.dataset.vsAsked = asked.join(" | ");
        const tapped = new Promise((res) => { pending = res; });
        const draw = (mode) => {
          g.find.dataset.vsTalk = mode;
          box.hidden = false; box.className = "vs-talk is-" + mode;
          const q = Object.assign(document.createElement("p"), { className: "vs-q", textContent: unbroken(question) });
          const parts = [];
          if (mode === "speaking") {
            const row = Object.assign(document.createElement("div"), { className: "vs-ask" });
            row.innerHTML = SPEAKER; row.append(q); parts.push(row, Object.assign(document.createElement("p"), { className: "vs-hint", textContent: unbroken(T.speaking) }));
          } else {
            const row = Object.assign(document.createElement("div"), { className: "vs-ear" });
            const m = Object.assign(document.createElement("span"), { className: "vs-mini" });
            for (let i = 0; i < 6; i++) m.append(document.createElement("i"));
            row.append(m, Object.assign(document.createElement("strong"), { textContent: T.listening }));
            const bar = Object.assign(document.createElement("span"), { className: "vs-left" });
            bar.append(document.createElement("i"));
            parts.push(q, row, bar, Object.assign(document.createElement("p"), { className: "vs-hint", textContent: unbroken(hint) }));
          }
          if (buttons.length) {
            const bs = Object.assign(document.createElement("div"), { className: "vs-answers" });
            for (const [v, label] of buttons) {
              const b = Object.assign(document.createElement("button"), { type: "button", textContent: label });
              b.dataset.answer = v; b.addEventListener("click", () => pending?.({ tap: v }));
              bs.append(b);
            }
            parts.push(bs);
          }
          box.replaceChildren(...parts);
          mic.classList.toggle("is-shut", mode === "speaking"); mic.classList.toggle("is-live", mode === "listening");
          mic.innerHTML = mode === "speaking" ? MIC_OFF : MIC;
          return box.querySelector(".vs-mini") ? [...box.querySelectorAll(".vs-mini i")] : null;
        };
        const flow = (async () => {
          draw("speaking");
          const eng = await g.talk.engine();
          check();
          if (!eng) throw new Error("no voice");
          const { audio, rate } = await eng.synthesize(question, 0);
          check();
          const ac = g.talk.audio();
          if (ac.state === "suspended") await ac.resume().catch(() => {});
          const buf = ac.createBuffer(1, audio.length, rate); buf.copyToChannel(audio instanceof Float32Array ? audio : Float32Array.from(audio), 0);
          src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
          await new Promise((done) => { src.onended = done; src.start(); setTimeout(done, buf.duration * 1000 + 600); });
          src = null;
          // (a moment for the room's echo of the voice to fade before the microphone opens)
          await new Promise((r) => setTimeout(r, 250));
          check();
          const bars = draw("listening");
          rec = await listen(ctx, { keep: true, noSpeech: 200, max: 300, bars });
          const r = await rec.done; rec = null;
          check();
          if (r.why === "cancel") throw ENDED;
          if (!r.speech || r.speechFrames < 8) return { readings: [] };
          g.find.dataset.vsTalk = "thinking"; box.className = "vs-talk is-thinking"; mic.classList.remove("is-live");
          const res = await recognize(r.speech, 4);
          o.log?.({ rec: r, res, found: null });
          return { readings: (res.conf?.[0] ?? 0) < -1.25 ? [] : res.nbest };
        })();
        const got = await Promise.race([flow, tapped]);
        pending = null;
        if (got.tap) { try { src?.stop(); } catch {} rec?.cancel(); flow.catch(() => {}); }
        if (got.tap === "end") throw ENDED;
        check();
        return got;
      }
      const finish = (outcome, act) => { endTalk(outcome); act?.(); };

      // ----- 1. was it heard right?
      // (nothing to show: the words to the search, as before, without a question)
      if (!found.items.length) return finish("typed", () => g.typed(found.text));
      let tr = D.tier({ conf, b: found.b });
      // (the name judged is the row acted on: a top name that lost its row, a street without the house number said,
      // is asked about)
      if (tr === "sure" && found.b?.u?.kind === "names" && found.items[0].e !== found.b.u.hits[0].e) tr = "confirm";
      let f = found, confirmed = false;
      const prior = { prior: found.b?.u?.hits || [], priorHyps: nbest };
      // (two names that sound alike: both need their row, a street without the house number said has none)
      const two = tr === "pair" ? found.b.u.ask.map((e) => found.items.find((it) => it.e === e)) : null;
      if (two && !two.every(Boolean)) tr = "confirm";
      if (tr === "pair") {
        // "Meinst du Hammerweg oder Humerweg?": answered by a number, "ja" / "nein", the place or a tap
        const fc0 = await districtsOf();
        const pc = D.pairOf(two, { lang: o.lang, district: (p) => districtAt(fc0, p) });
        showList(two); number(2);
        const buttons = two.map((it, i) => [String(i), it.name]);
        let a = await ask(pc.say, { buttons, hint: T.hintPair }), w = a.tap ? { pick: +a.tap } : D.whichOf(a.readings, pc.choices);
        if (!w && budget > 0) { a = await ask(D.repeatQuestion(2, o.lang), { buttons, hint: T.hintPair }); w = a.tap ? { pick: +a.tap } : D.whichOf(a.readings, pc.choices); }
        if (!w || w.cancel) return finish(w ? "cancel" : "list", () => showList(found.items));
        const pick = two[w.any ? 0 : w.pick];
        rows().forEach((b, j) => b.classList.toggle("vs-chosen", two[j] === pick));
        await new Promise((r) => setTimeout(r, 500));
        check();
        f = { ...found, items: [pick] }; confirmed = true;
      } else if (tr === "confirm") {
        const top = f.items[0];
        showList(f.items.slice(0, 1));
        const a = await ask(T.confirm.replace("{name}", top.name), { buttons: [["yes", T.yes], ["no", T.no]], hint: T.hintYes });
        const v = a.tap || D.yesNo(a.readings);
        if (v === "no") f = await again(T.retry, { ...prior, not: top.e });
        else if (v === "yes") confirmed = true;
        else return finish(v === "cancel" ? "cancel" : "list", () => showList(found.items));
      } else if (tr === "again") {
        f = await again(T.again, prior);
      }
      if (!f) return;
      // ----- 2. which of several places of this name, and how to get there
      const nav = !!f.b?.u?.nav;
      if (!f.items.length) return finish("typed", () => g.typed(f.text));
      const fc = await districtsOf();
      const ch = D.choices(f.items, { lang: o.lang, nr: f.b?.u?.nr, district: (p) => districtAt(fc, p) });
      let item = null;
      if (ch.choices && budget > 0) {
        const opts = ch.choices.map((c) => c.item);
        showList(opts, f.text); number(opts.length);
        const words = ch.choices.filter((c) => c.dim === "kind" || (c.dim === "place" && !c.district)).map((c) => T.quote.replace("{w}", c.say.replace(/^(der|die|das|the|in|im) /i, "")));
        const hint = T.hintWhich.replace("{words}", (words.length ? words : ch.choices.map((c, i) => T.quote.replace("{w}", T.numbers[i]))).join(", "));
        let a = await ask(ch.say, { hint }), w = D.whichOf(a.readings, ch.choices);
        if (!w && budget > 0) { a = await ask(D.repeatQuestion(opts.length, o.lang), { hint }); w = D.whichOf(a.readings, ch.choices); }
        if (!w || w.cancel) return finish(w ? "cancel" : "list", () => showList(f.items, f.text));
        const i = w.any ? 0 : w.pick;
        item = opts[i];
        rows().forEach((b, j) => b.classList.toggle("vs-chosen", j === i));
        box.hidden = false; box.className = "vs-talk is-done"; box.replaceChildren(Object.assign(document.createElement("p"), { className: "vs-q", textContent: unbroken(T.heard.replace("{text}", once(a.readings[0] || ch.choices[i].say))) }));
        g.find.dataset.vsTalk = "done";
        await new Promise((r) => setTimeout(r, 700));
        check();
        if (!nav) return finish("pick", () => g.pick(item));
      } else if (confirmed && ch.n <= 1 && !nav && !f.items[0].plane && !f.items[0].day) {
        // ("ja" to the one place asked about: there, as a tap on its row would)
        return finish("pick", () => g.pick(f.items[0]));
      } else if (ch.n > 1 || !nav || f.items[0].plane || f.items[0].day || f.items[0].city) {
        // (several places and no question left, nothing to go to, an aircraft or a city: the list as before)
        return finish("list", () => showList(f.items, f.text));
      }
      item ??= f.items[0];
      // ----- 3. a way there: on foot, by transit or by car (only what the planner offers here)
      const modes = g.modes(), q = D.modeQuestion(modes, o.lang);
      if (!q || budget <= 0) return finish("route", () => g.route(item, q ? null : modes[0]));
      showList([item], f.text);
      const said = ["fuss", "oeffi", "auto"].filter((m) => modes.includes(m));
      let a = await ask(q, { buttons: said.map((m) => [m, T.modeLabels[m]]), hint: T.hintMode });
      let m = a.tap || D.modeOf(a.readings, modes);
      if (!m && budget > 0) { a = await ask(q, { buttons: said.map((x) => [x, T.modeLabels[x]]), hint: T.hintMode }); m = a.tap || D.modeOf(a.readings, modes); }
      if (!m || m === "cancel") return finish(m ? "cancel" : "list", () => showList(f.items, f.text));
      g.find.dataset.vsMode = m === "any" ? "" : m;
      return finish("route", () => g.route(item, m === "any" ? null : m));

      // "Sag es bitte nochmal": one more try, the first try's names counting too; nothing understood: the first try's
      // words go to the search as typed text
      async function again(question, opts) {
        const a = await ask(question, { hint: T.hintAgain });
        const h = a.readings.length ? await o.heard(a.readings, opts) : null;
        if (!h || h.nothing || (!h.items.length && !h.text)) { finish("typed", () => g.typed(found.text)); return null; }
        g.input.value = h.text;
        return h;
      }
    }
    // (taps closer than 0.3 s are one: a double tap or a shaky finger must not start and end a turn at once. A tap
    // while a turn starts or ends is not taken either, turn() returns while busy; the app takes the messages one at a
    // time on its side as well)
    let lastTap = -1e9;
    mic.addEventListener("click", () => {
      const now = performance.now();
      if (now - lastTap < TAP_GAP) return;
      lastTap = now;
      if (talking) { endTalk("cancel"); return; }
      if (rec && cur === me) rec.stop(); else if (rec) rec.cancel(); else turn();
    });
    // closing the search ends listening, and nothing is left on screen; a tap on a row of the list ends the dialog
    // the names near the map for the phone's recogniser, looked up whenever the search opens (o.context)
    let near = null;
    const nearCheck = () => { if (native && o.context) o.context().then((v) => { near = v; }, () => {}); };
    const talkCheck = () => talkReady().then((v) => { talkOk = v; }, () => { talkOk = false; }).then(() => { if (talkOk) g.find.dataset.vsCanTalk = "1"; else delete g.find.dataset.vsCanTalk; });
    new MutationObserver(() => { if (g.find.hidden) { endTalk("cancel"); if (cur === me) rec?.cancel(); quiet(); } else { talkCheck(); nearCheck(); } }).observe(g.find, { attributes: true, attributeFilter: ["hidden"] });
    if (!g.find.hidden) { talkCheck(); nearCheck(); }
    g.list?.addEventListener("click", (e) => { if (talking && e.target.closest('[role="option"]')) endTalk("pick"); }, true);
    g.input.addEventListener("input", () => { if (talking) endTalk("cancel"); if (!rec) quiet(); });

    Object.assign(me, { turn, quiet, name: g.name });
    targets.push(me);
    return me;
  }
  // the search's own field (o), and the others added by app.js (add)
  const main = target({ anchor: o.find.querySelector(".find-bar"), name: "find", ...o });
  const add = (g) => target(g);
  // (ask, nativeOk and native: for the navigation's voice commands, site/voice-command.mjs)
  return { turn: main.turn, add, engine, recognize, missing, listen, ask, nativeOk, native, get last() { return lastAudio; }, t };
}

// ---------------------------------------------------------------- ?asrtest: measuring on the phone
export function test(o, api) {
  const box = Object.assign(document.createElement("section"), { className: "vs-test" });
  box.innerHTML = `<div class="row"><button type="button" class="go" data-a="rec">Record</button><button type="button" data-a="load">Load model</button><button type="button" data-a="again">Again, 1 reading</button><a download="asrtest.wav" hidden>Save WAV</a><button type="button" data-a="close">Close</button></div><pre></pre>`;
  const out = box.querySelector("pre"), save = box.querySelector("a");
  const line = (s) => { out.textContent = s + "\n" + out.textContent; };
  const ms = (v) => `${Math.round(v)} ms`;
  line(`device: ${navigator.userAgent}\ncores ${navigator.hardwareConcurrency || "?"}, memory ${navigator.deviceMemory || "?"} GB, crossOriginIsolated ${self.crossOriginIsolated}, model ${o.model}, language ${o.lang}`);
  const wav = (a, rate) => {
    const b = new DataView(new ArrayBuffer(44 + a.length * 2)), w = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); b.setUint32(4, 36 + a.length * 2, true); w(8, "WAVE"); w(12, "fmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, "data"); b.setUint32(40, a.length * 2, true);
    for (let i = 0; i < a.length; i++) b.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(a[i] * 32767))), true);
    return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
  };
  o.log = ({ rec, res, found }) => {
    line(`confidence ${res.conf?.map((c) => c.toFixed(2)).join(" / ")}\nheard ${rec.frames * 20} ms, speech ${rec.speechFrames * 20} ms (${rec.why}), device rate ${rec.rate} Hz\nrecognised in ${ms(res.ms.enc + res.ms.dec)} (encoder ${ms(res.ms.enc)}, decoder ${ms(res.ms.dec)})\nreadings: ${res.nbest.map((s) => JSON.stringify(s)).join(" / ")}\nlist: ${found?.items?.map((i) => i.name).join(" | ") || "-"}`);
    if (rec.all) { save.href = wav(rec.all, 16000); save.hidden = false; }
  };
  box.addEventListener("click", async (e) => {
    const a = e.target.closest("button")?.dataset.a;
    if (a === "close") box.remove();
    if (a === "rec") api.turn();
    if (a === "load") { const t0 = performance.now(); try { const need = await api.missing(); line(`to download: ${(need.bytes / 1048576).toFixed(1)} MB`); const w = await api.engine((l, t) => { if (l === t) line(`downloaded ${(t / 1048576).toFixed(1)} MB`); }); line(`model ready in ${ms(performance.now() - t0)} (worker ${ms(w)})`); } catch (err) { line("load failed: " + err.message); } }
    if (a === "again" && api.last?.speech) { const t0 = performance.now(); const r = await api.recognize(api.last.speech, 1); line(`1 reading in ${ms(performance.now() - t0)} (encoder ${ms(r.ms.enc)}, decoder ${ms(r.ms.dec)}): ${JSON.stringify(r.nbest[0])}`); }
  });
  document.body.append(box);
}
