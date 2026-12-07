// Voice commands while a navigation runs (Bogen "tiny vienna", page "Komfort"): a microphone in the navigation's bar;
// a tap listens for one short command ("Stopp Tankstelle", "Wie lange noch", "Wo bin ich", "Nochmal", "Navigation
// beenden", "Stimme aus", "Zu Fuß weiter", "Nach Hause" ...), the map answers in one short sentence, shown and said
// with the navigation's voice. A stop on the way is a choice of up to three places with their detour, said once and
// answered by voice ("eins", "zwei", "drei", a word of the name) or by a tap. The speech is recognised on the device
// with the voice search's model (site/voice-search.mjs, or the iPhone's own recognition in the app); no audio leaves
// it. German and English, the two languages with both a speech model and a voice; the stop chips work in every
// language without the microphone. What a phrase means is decided in site/voice-command-parse.mjs.
const Q = new URL(import.meta.url).search;
const P = await import(new URL("./voice-command-parse.mjs" + Q, import.meta.url).href);

const MIC = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="2.5" width="6" height="10" rx="3" fill="currentColor"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
export const PIN = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18s5.5-5.2 5.5-9.5a5.5 5.5 0 0 0-11 0C4.5 12.8 10 18 10 18z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M10 6v5M7.5 8.5h5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';

// said: with the voice, short. shown: on the panel
const TEXT = {
  de: {
    mic: "Sprachbefehl", listening: "Ich höre zu", thinking: "Moment",
    hint: "Sag zum Beispiel: „Stopp Tankstelle“, „Wie lange noch“, „Wo bin ich“, „Navigation beenden“.",
    ready: "Bereit. Tippe nochmal aufs Mikrofon.", blocked: "Das Mikrofon ist für diese Seite gesperrt.", failed: "Die Spracheingabe konnte nicht starten.",
    unheard: "Nichts gehört.", unknown: "Das habe ich nicht verstanden.", unknownSay: "Das habe ich nicht verstanden.",
    cancel: "Abbrechen", cancelled: "Abgebrochen.",
    kinds: "Stopp am Weg", kindsHint: "Wähle, was du brauchst. Der Stopp mit dem kleinsten Umweg steht oben.",
    kind: { tanke: "Tankstelle", laden: "Ladestation", supermarkt: "Supermarkt", apotheke: "Apotheke", wc: "WC", bankomat: "Bankomat" },
    onWay: "{kind} am Weg", none: "Keine {kind} am Weg gefunden.", noneSay: "Ich finde keine {kind} am Weg.",
    row: "in {dist}, {off}", onRoute: "direkt an der Route", offRoute: "{dist} abseits", plus: "+{n} min",
    chooseHint1: "Sag „ja“ oder „abbrechen“. Tippen geht immer.", chooseHint: "Sag {words}. Tippen geht immer.", or: "oder",
    words: ["„eins“", "„zwei“", "„drei“"],
    sayOne: "{name}, plus {min}. Als Stopp nehmen?", sayItem: "{n}: {name}, plus {min}.", sayWhich: "Welche?", sayAgain: "Sag eins, zwei oder drei.",
    nums: ["Eins", "Zwei", "Drei"], minute: ["eine Minute", "{n} Minuten"],
    stopSet: "Stopp: {name}. Danach weiter nach {goal}.", stopSetSay: "Stopp bei {name}. Danach geht es weiter.", stopFail: "Keine Route zu diesem Stopp gefunden.",
    skipped: "Stopp entfernt. Weiter nach {goal}.", noStop: "Es gibt gerade keinen Stopp.",
    eta: "Noch {time}, Ankunft {at}", etaSay: "Noch {time}. Ankunft um {h} Uhr {m}.", etaNone: "Die Route wird noch berechnet.",
    where: "Du bist hier: {place}", whereSay: "Du bist in der Nähe von: {place}.", whereNone: "Ich kenne die Straße hier nicht.",
    repeatNone: "Gerade gibt es keine Abbiegung.",
    endAsk: "Navigation beenden?", endHint: "Sag „ja“ oder „nein“.", yes: "Ja", no: "Nein", ended: "Navigation beendet.", kept: "Die Navigation läuft weiter.",
    voiceOff: "Stimme aus.", voiceOn: "Stimme an.", quieter: "Leiser.", louder: "Lauter.", loudest: "Lauter geht es hier nicht. Dreh dein Gerät lauter.",
    shared: "Teilen geöffnet.", sharedSay: "Tippe auf Teilen.",
    mode: { fuss: "Zu Fuß weiter.", rad: "Mit dem Rad weiter.", auto: "Mit dem Auto weiter." }, modeNone: "Das geht hier nicht.",
    home: "Nach Hause.", work: "Zur Arbeit.", noHome: "Du hast noch kein Zuhause gespeichert.", noWork: "Du hast noch keine Arbeit gespeichert.", goFail: "Keine Route dorthin gefunden.",
    help: "Stopp Tankstelle, Supermarkt, Apotheke, WC, Bankomat, Ladestation. Wie lange noch. Wo bin ich. Nochmal. Zu Fuß weiter. Nach Hause. Stimme aus. Navigation beenden.",
    charge: "Freie Ladestationen am Weg.",
    wakeTitle: "Mit „Hey Maps“ ohne Hände", wakeText: "Sag während der Fahrt „Hey Maps“ und dann, was du brauchst: einen Stopp bei der Tankstelle, wie lange es noch dauert, Navigation beenden.",
    wakeList: ["Das Mikrofon ist nur offen, solange die Navigation läuft.", "Alles wird auf diesem Gerät erkannt. Nichts wird aufgenommen oder gesendet.", "Dein Gerät zeigt dabei das Mikrofon-Zeichen. In den Einstellungen schaltest du es jederzeit ab."],
    wakeNo: "Nein danke", wakeYes: "Einschalten", micOpen: "Sprachbefehl. „Hey Maps“ hört zu",
  },
  en: {
    mic: "Voice command", listening: "Listening", thinking: "One moment",
    hint: "Say for example: “Stop at a gas station”, “How long”, “Where am I”, “Stop navigation”.",
    ready: "Ready. Tap the microphone again.", blocked: "The microphone is blocked for this page.", failed: "Voice input could not start.",
    unheard: "Nothing heard.", unknown: "I did not get that.", unknownSay: "I did not get that.",
    cancel: "Cancel", cancelled: "Cancelled.",
    kinds: "Stop on the way", kindsHint: "Pick what you need. The stop with the smallest detour comes first.",
    kind: { tanke: "Gas station", laden: "Charger", supermarkt: "Supermarket", apotheke: "Pharmacy", wc: "Toilet", bankomat: "ATM" },
    onWay: "{kind} on the way", none: "No {kind} found on the way.", noneSay: "I cannot find a {kind} on the way.",
    row: "in {dist}, {off}", onRoute: "right on the route", offRoute: "{dist} off the route", plus: "+{n} min",
    chooseHint1: "Say “yes” or “cancel”. A tap always works.", chooseHint: "Say {words}. A tap always works.", or: "or",
    words: ["“one”", "“two”", "“three”"],
    sayOne: "{name}, plus {min}. Add it as a stop?", sayItem: "{n}: {name}, plus {min}.", sayWhich: "Which one?", sayAgain: "Say one, two or three.",
    nums: ["One", "Two", "Three"], minute: ["one minute", "{n} minutes"],
    stopSet: "Stop: {name}. Then on to {goal}.", stopSetSay: "Stopping at {name}. Then we go on.", stopFail: "No route to this stop.",
    skipped: "Stop removed. On to {goal}.", noStop: "There is no stop right now.",
    eta: "{time} left, arrival {at}", etaSay: "{time} left. Arrival at {h} {m}.", etaNone: "The route is still being planned.",
    where: "You are here: {place}", whereSay: "You are near: {place}.", whereNone: "I do not know this street.",
    repeatNone: "There is no turn right now.",
    endAsk: "Stop navigation?", endHint: "Say “yes” or “no”.", yes: "Yes", no: "No", ended: "Navigation stopped.", kept: "The navigation goes on.",
    voiceOff: "Voice off.", voiceOn: "Voice on.", quieter: "Quieter.", louder: "Louder.", loudest: "This is as loud as it gets here. Turn up your device.",
    shared: "Sharing is open.", sharedSay: "Tap share.",
    mode: { fuss: "Going on by foot.", rad: "Going on by bike.", auto: "Going on by car." }, modeNone: "That is not possible here.",
    home: "Going home.", work: "Going to work.", noHome: "You have not saved a home yet.", noWork: "You have not saved a workplace yet.", goFail: "No route there.",
    help: "Stop at a gas station, supermarket, pharmacy, toilet, ATM, charger. How long. Where am I. Repeat. Continue on foot. Take me home. Voice off. Stop navigation.",
    charge: "Free chargers on the way.",
    wakeTitle: "Hands-free with “Hey Maps”", wakeText: "While you drive, say “Hey Maps” and then what you need: a stop at a gas station, how long it still takes, stop navigation.",
    wakeList: ["The microphone is open only while the navigation runs.", "Everything is recognised on this device. Nothing is recorded or sent.", "Your device shows its microphone sign meanwhile. You can switch it off in the settings at any time."],
    wakeNo: "No thanks", wakeYes: "Switch on", micOpen: "Voice command. “Hey Maps” is listening",
  },
};
export const kindLabels = (lang) => (TEXT[lang] || TEXT.en).kind;

// o: { lang, bar (the navigation's bar), before (the button the microphone goes in front of), asr (the voice search's
// api, or null where there is no speech model), say(text) -> promise (said), hold(on) (the voice waits while the
// microphone is open), unlock(), fmtDist, test, and what the navigation can do: nav.* (see app.js) }
export function setup(o) {
  const T = TEXT[o.lang] || TEXT.en, canHear = !!o.asr && !!TEXT[o.lang];
  const t = (s, vars) => { for (const k in vars || {}) s = s.split(`{${k}}`).join(vars[k]); return s; };
  if (!document.querySelector("link[data-vc]")) {
    const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./voice-command.css" + Q, import.meta.url).href });
    l.dataset.vc = "1";
    // (the bar is laid out anew once the microphone has its width)
    l.addEventListener("load", () => o.onStyle?.());
    document.head.append(l);
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const mic = el("button", "nav-mic");
  mic.type = "button"; mic.id = "navMic"; mic.innerHTML = MIC; mic.setAttribute("aria-label", T.mic); mic.title = T.mic; mic.hidden = !canHear;
  o.before.before(mic);
  const panel = el("section", "vc"); panel.id = "vc"; panel.hidden = true; panel.setAttribute("aria-live", "polite");
  o.bar.append(panel);

  let run = 0, rec = null, ctx = null, timer = 0, pending = null, own = null;
  const state = (s) => { panel.dataset.state = s; o.bar.dataset.vc = s; mic.classList.toggle("is-live", s === "listening"); };
  const close = () => {
    run++; clearTimeout(timer); rec?.cancel(); rec = null; pending?.(null); pending = null;
    const was = !panel.hidden;
    panel.hidden = true; panel.replaceChildren(); delete o.bar.dataset.vc; mic.classList.remove("is-live");
    o.hold(false);
    if (was) o.onClose?.();
    if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
    ctx = null;
  };
  const open = (...parts) => { panel.replaceChildren(...parts.filter(Boolean)); panel.hidden = false; o.onOpen?.(); };
  // one line, shown and said, gone after a few seconds
  async function reply(shown, said = shown, ms = 4500) {
    const mine = run;
    state("answer"); o.bar.dataset.vcSaid = shown;
    open(el("p", "vc-line", shown));
    o.hold(false);
    await o.say(said);
    if (mine !== run) return;
    timer = setTimeout(() => { if (mine === run) close(); }, ms);
  }
  const meter = () => { const m = el("div", "vc-meter"); m.setAttribute("aria-hidden", "true"); for (let i = 0; i < 9; i++) m.append(el("i")); return m; };

  // one phrase heard: the readings, [] for silence or noise, null when ended by hand. (?test: the readings come from
  // window.__vcHeard, so the flows run without a microphone)
  async function hear(opt, head, hint) {
    const mine = run;
    o.hold(true);
    // (a sentence the voice is in the middle of is heard out first: the microphone never opens into the map's own voice)
    await o.quiet?.();
    if (mine !== run) return null;
    const bars = meter(), row = el("div", "vc-ear");
    row.append(bars, el("strong", "", T.listening));
    open(head, pending ? panel.querySelector(".vc-rows") : null, row, hint ? el("p", "vc-hint", hint) : null);
    state("listening");
    if (o.test && Array.isArray(window.__vcHeard)) {
      const waitFor = () => new Promise((res) => { const tick = () => (mine !== run ? res(null) : window.__vcHeard.length ? res(window.__vcHeard.shift()) : setTimeout(tick, 100)); tick(); });
      const said = await waitFor();
      return said == null ? null : said === "" ? [] : [said];
    }
    const api = await o.asr();
    own ??= await api.nativeOk().catch(() => false);
    const loading = own ? null : api.engine();
    if (own) api.native.begin(o.lang);
    try { rec = await api.listen(ctx, { keep: true, bars: [...bars.children], ...opt }); } catch (err) {
      if (own) api.native.cancel();
      if (mine === run) reply(err?.name === "NotAllowedError" || err?.name === "SecurityError" ? T.blocked : T.failed, "");
      return null;
    }
    const r = await rec.done; rec = null;
    if (mine !== run || r.why === "cancel") { if (own) api.native.cancel(); return null; }
    if (!r.speech || r.speechFrames < 8) { if (own) api.native.cancel(); return []; }
    state("thinking");
    row.replaceChildren(el("strong", "", T.thinking));
    const res = own ? await api.native.finish() : (await loading, await api.recognize(r.speech, 4));
    if (mine !== run) return null;
    return (res.conf?.[0] ?? 0) < -1.25 ? [] : res.nbest || [];
  }

  // the microphone: a tap listens for one command; a tap while it listens ends the phrase, any other time closes
  async function wake(fromWord = false) {
    if (!canHear) return;
    // (woken by the word while a command is already on: nothing new)
    if (fromWord && (rec || !panel.hidden)) return;
    if (rec) { rec.stop(); return; }
    if (!panel.hidden) { close(); return; }
    const mine = ++run;
    try {
      if (!(o.test && Array.isArray(window.__vcHeard))) {
        // (the audio context starts within the tap, as Safari wants; the voice's own output is unlocked there too)
        ctx = new (self.AudioContext || self.webkitAudioContext)();
        o.unlock();
        const api = await o.asr();
        own = await api.nativeOk().catch(() => false);
        if (own && !(await api.native.prepare().catch(() => false))) { reply(T.failed, ""); return; }
        const need = own ? { bytes: 0 } : await api.missing();
        if (need.bytes < 0) { reply(T.failed, ""); return; }
        if (need.bytes > 0) {
          // (the model is not on the device yet: the voice search's own question with the size, then a second tap)
          ctx.close().catch(() => {}); ctx = null;
          if (fromWord) return;
          if (await api.ask(need.bytes, need.runtime)) reply(T.ready, "");
          return;
        }
      }
      if (mine !== run) return;
      const nbest = await hear({ noSpeech: 250, max: 400 }, null, T.hint);
      if (mine !== run || nbest == null) return;
      if (!nbest.length) { reply(T.unheard, "", 2500); return; }
      const c = P.parse(nbest, o.lang);
      o.bar.dataset.vcHeard = nbest[0];
      if (!c) { reply(T.unknown, T.unknownSay, 3000); return; }
      await act(c, true);
    } catch (err) {
      console.warn("voice command", err);
      if (mine === run) reply(T.failed, "");
    }
  }
  mic.addEventListener("click", () => wake());

  async function act(c, byVoice) {
    const N = o.nav;
    switch (c.cmd) {
      case "cancel": close(); return;
      case "help": return reply(T.help, "", 9000);
      case "eta": { const e = N.eta(); return e ? reply(t(T.eta, { time: e.time, at: e.at }), t(T.etaSay, { time: e.timeSay, h: e.h, m: e.m })) : reply(T.etaNone); }
      case "where": { const p = await N.where(); return p ? reply(t(T.where, { place: p }), t(T.whereSay, { place: p })) : reply(T.whereNone); }
      case "repeat": { const r = N.repeat(); return r ? reply(r.shown, r.said) : reply(T.repeatNone); }
      case "voiceOff": state("answer"); open(el("p", "vc-line", T.voiceOff)); N.setVoice(false); timer = setTimeout(close, 2500); return;
      case "voiceOn": N.setVoice(true); return reply(T.voiceOn);
      case "quieter": N.volume(-1); return reply(T.quieter);
      case "louder": return N.volume(1) ? reply(T.louder) : reply(T.loudest);
      case "share": N.share(); return reply(T.shared, T.sharedSay, 2500);
      case "mode": return (await N.mode(c.mode)) ? reply(T.mode[c.mode]) : reply(T.modeNone);
      case "home": case "work": {
        const r = await N.saved(c.cmd);
        return r === null ? reply(c.cmd === "home" ? T.noHome : T.noWork) : r ? reply(T[c.cmd]) : reply(T.goFail);
      }
      case "skip": { const g = await N.skipStop(); return g ? reply(t(T.skipped, { goal: g })) : reply(T.noStop); }
      case "end": {
        // (asked once: a misheard phrase never ends a drive)
        const a = await choose(T.endAsk, [[T.yes, ""], [T.no, ""]], byVoice ? T.endAsk : "", T.endHint, byVoice, (rd) => { const x = P.answer(rd, o.lang, []); return x?.yes || x?.n === 0 ? 0 : x?.no || x?.n === 1 ? 1 : -1; });
        if (a === 0) { close(); N.end(); o.say(T.ended); return; }
        return a === 1 ? reply(T.kept, T.kept, 2000) : undefined;
      }
      case "stop": return stop(c.kind, byVoice);
    }
  }

  // a short choice: rows to tap, said once, one answer heard (a second try when it was not understood)
  async function choose(title, rows, said, hint, listen, read) {
    const mine = run;
    const head = el("div", "vc-head"), x = el("button", "vc-x", T.cancel);
    x.type = "button"; x.addEventListener("click", close);
    head.append(el("strong", "", title), x);
    const list = el("div", "vc-rows");
    const tapped = new Promise((res) => { pending = res; });
    rows.forEach(([name, sub, plus], i) => {
      const b = el("button", "vc-row"); b.type = "button"; b.dataset.n = String(i + 1);
      const text = el("span", "vc-what"); text.append(el("b", "", name)); if (sub) text.append(el("small", "", sub));
      b.append(el("span", "vc-num", String(i + 1)), text); if (plus) b.append(el("span", "vc-plus", plus));
      b.addEventListener("click", () => pending?.(i));
      list.append(b);
    });
    state("choice");
    open(head, list, hint && listen ? el("p", "vc-hint", hint) : null);
    if (!listen || !canHear) { const got = await tapped; pending = null; return got == null || mine !== run ? -1 : got; }
    const spoken = (async () => {
      o.hold(false);
      await o.say(said);
      for (let tries = 0; tries < 2 && mine === run; tries++) {
        // (a moment for the room's echo of the voice to fade before the microphone opens)
        await new Promise((r) => setTimeout(r, 250));
        if (mine !== run) return null;
        const rd = await hear({ noSpeech: 250, max: 350 }, head, hint);
        if (mine !== run || rd == null) return null;
        const n = rd.length ? read(rd) : -1;
        if (n >= 0) return n;
        if (n === -2 || (rd.length && P.parse(rd, o.lang)?.cmd === "cancel")) return -2;
        state("choice"); open(head, list, el("p", "vc-hint", hint));
        if (tries === 0) { o.hold(false); await o.say(rows.length > 2 ? T.sayAgain : hint.replace(/[„“”"]/g, "")); }
      }
      return null;
    })();
    const got = await Promise.race([spoken, tapped]);
    pending = null; rec?.cancel(); rec = null;
    if (mine !== run) return -1;
    if (got === -2 || got == null) {
      // (not understood twice: the rows stay to tap, nothing more is said)
      if (got === -2) { reply(T.cancelled, "", 1500); return -1; }
      o.hold(false); state("choice"); open(head, list);
      const later = await new Promise((res) => { pending = res; timer = setTimeout(() => res(null), 20000); });
      pending = null; clearTimeout(timer);
      if (later == null) { if (mine === run) close(); return -1; }
      return later;
    }
    return got;
  }

  const mins = (n) => t(T.minute[n === 1 ? 0 : 1], { n });
  const short = (name) => name.split(/\s+/).slice(0, 3).join(" ");
  // a stop of a kind: the places on the way, the one chosen becomes the next destination, the old one comes after it
  async function stop(kind, byVoice) {
    const N = o.nav, label = T.kind[kind] || kind;
    if (kind === "laden" && N.chargers()) { close(); o.say(T.charge); return; }
    const mine = byVoice ? run : ++run;
    if (!byVoice) clearTimeout(timer);
    const items = await N.stops(kind);
    if (mine !== run) return;
    if (!items.length) return reply(t(T.none, { kind: label }), t(T.noneSay, { kind: label }));
    N.showStops(items);
    const rows = items.map((it) => [it.name, t(T.row, { dist: o.fmtDist(it.ahead), off: it.off < 60 ? T.onRoute : t(T.offRoute, { dist: o.fmtDist(it.off) }) }), t(T.plus, { n: it.min })]);
    const said = items.length === 1 ? t(T.sayOne, { name: short(items[0].name), min: mins(items[0].min) })
      : items.map((it, i) => t(T.sayItem, { n: T.nums[i], name: short(it.name), min: mins(it.min) })).join(" ") + " " + T.sayWhich;
    const hint = items.length === 1 ? T.chooseHint1 : t(T.chooseHint, { words: T.words.slice(0, items.length).join(", ").replace(/, ([^,]*)$/, ` ${T.or} $1`) });
    const names = items.map((it) => it.name);
    const n = await choose(t(T.onWay, { kind: label }), rows, said, hint, byVoice, (rd) => {
      const a = P.answer(rd, o.lang, names);
      return a?.yes ? 0 : a?.n != null && a.n < items.length ? a.n : a?.no ? -2 : -1;
    });
    N.showStops(null);
    if (n < 0 || mine !== run) { if (mine === run && !panel.hidden && panel.dataset.state === "choice") close(); return; }
    state("thinking"); open(el("p", "vc-line", items[n].name));
    const goal = await N.addStop(items[n]);
    if (mine !== run) return;
    return goal ? reply(t(T.stopSet, { name: items[n].name, goal }), t(T.stopSetSay, { name: short(items[n].name) })) : reply(T.stopFail);
  }
  // without the microphone: the kinds as chips, then the same choice to tap
  function kinds() {
    if (!panel.hidden && panel.dataset.state === "kinds") { close(); return; }
    close(); ++run;
    const head = el("div", "vc-head"), x = el("button", "vc-x", T.cancel);
    x.type = "button"; x.addEventListener("click", close);
    head.append(el("strong", "", T.kinds), x);
    const chips = el("div", "vc-chips");
    for (const k of o.nav.kinds()) {
      const b = el("button", "vc-chip", T.kind[k]); b.type = "button"; b.dataset.kind = k;
      b.addEventListener("click", () => stop(k, false));
      chips.append(b);
    }
    state("kinds");
    open(head, chips, el("p", "vc-hint", T.kindsHint));
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { e.stopImmediatePropagation(); close(); mic.focus(); } }, true);
  // "Hey Maps", asked once (Bogen "Komfort"): what it does, when the microphone is open, that nothing leaves the device
  function askWake() {
    return new Promise((done) => {
      const sheet = el("div", "vc-sheet"); sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-labelledby", "vcWakeTitle");
      const box = el("div"), head = el("div", "vc-sheet-head"), ico = el("span"), h = el("h2", "", T.wakeTitle), ul = el("ul"), acts = el("div", "vc-sheet-acts");
      ico.innerHTML = MIC; h.id = "vcWakeTitle"; head.append(ico, h);
      for (const line of T.wakeList) { const li = el("li"); li.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5 8 14.5 16 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; li.append(el("span", "", line)); ul.append(li); }
      const no = el("button", "no", T.wakeNo), yes = el("button", "go", T.wakeYes);
      no.type = yes.type = "button"; acts.append(no, yes);
      box.append(el("span", "vc-grip"), head, el("p", "", T.wakeText), ul, acts); sheet.append(box);
      const end = (v) => { sheet.remove(); removeEventListener("keydown", esc, true); done(v); };
      const esc = (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); end(false); } };
      addEventListener("keydown", esc, true);
      no.addEventListener("click", () => end(false)); yes.addEventListener("click", () => end(true));
      document.body.append(sheet); yes.focus({ preventScroll: true });
    });
  }
  const micOpen = (on) => { mic.classList.toggle("is-open", !!on); mic.setAttribute("aria-label", on ? T.micOpen : T.mic); mic.title = on ? T.micOpen : T.mic; };
  return { wake, kinds, stop, close, askWake, micOpen, hears: canHear, text: T, get open() { return !panel.hidden; }, get listening() { return !!rec; } };
}
