// The voice search in the browser against a local server (local/serve.mjs, site/asr linked): the microphone is
// replaced by recordings (16 kHz WAV) played into the page, so the whole path runs: the question with the size, the
// download into the service worker's cache, listening and the end of speech, recognition in the worker, the list to
// tap. Each case says what it must give: a list with a row, text in the field, "nothing heard" (silence and street
// noise), or never a place ("noplace": other voices talking nearby may be heard as words). Also: a misspelt street typed, a blocked microphone, the device's own sample rate (the
// resampler), a language without a model (no button), Chinese (text passed on).
// Rapid taps on the microphone in the iOS app (first, and alone with RAPID_ONLY=1): a stand-in for the app (bridge.js
// with a fake native side, slow as the phone is) checks that the page never starts the microphone or Apple's
// recogniser twice at once, never stops what has not started, ends every recogniser turn it began, and that a turn
// right after an unheard one and after the storm of taps still hears.
// The spoken follow-up (site/voice-dialog.mjs) too: the map's voice is put on the device first (it is never downloaded
// for the dialog), each case's later recordings ("turns") answer the map's questions in order, and a case without them
// answers with silence (the dialog then ends by itself, with the list as before). A case may expect what the dialog
// asked, how it ended, the card it opened or the route it planned.
//   node scripts/test_voice_search.mjs <playwright-core index.mjs> <base url> <cases.json>
// cases.json: [{ "wav": "/path.wav", "want": "list" | "text" | "nothing" | "noplace" | "any", "row": "regex", "lang": "de", "rate": "device",
//   "turns": ["/answer.wav", ...], "tap": row index to tap while the map asks, "expect": { "asked": "regex", "outcome": "pick" | "route" | "list" | "typed" | "cancel", "card": "regex",
//   "cardKind": "adresse" | "!adresse", "goal": "regex", "mode": "fuss" | "oeffi" | "auto" | "rad", "row": "regex" } }]
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base, casesFile] = process.argv.slice(2);
if (!pw || !base || (!casesFile && !process.env.RAPID_ONLY)) { console.error("usage: node scripts/test_voice_search.mjs <playwright-core index.mjs> <base url> <cases.json>"); process.exit(2); }
const cases = casesFile ? JSON.parse(fs.readFileSync(casesFile)) : [];
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
const errs = [], step = (s) => console.log(new Date().toISOString().slice(11, 19), s);
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "de-AT", serviceWorkers: "allow" });
// one second of silence, the answer to a question the case has no recording for
const SILENCE = (() => { const n = 16000, h = Buffer.alloc(44 + n * 2); h.write("RIFF", 0); h.writeUInt32LE(36 + n * 2, 4); h.write("WAVE", 8); h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(n * 2, 40); return h; })();
let clips = [], deny = false;
await ctx.route("**/__clip.wav*", (r) => r.fulfill({ body: clips[Number(new URL(r.request().url()).searchParams.get("n")) || 0] || SILENCE, contentType: "audio/wav" }));
await ctx.exposeBinding("__micDenied", () => deny);
// the microphone: the recording, played once into a stream, then silence; or a refusal. &rate=device: the 16 kHz
// context refused, as some browsers do, so the page resamples. Each opening of the microphone takes the next recording
await ctx.addInitScript(() => {
  if (new URLSearchParams(location.search).get("rate") === "device") {
    const A = window.AudioContext;
    window.AudioContext = function (opts) { const o = { ...(opts || {}) }; delete o.sampleRate; return new A(o); };
    window.AudioContext.prototype = A.prototype;
  }
  navigator.mediaDevices.getUserMedia = async () => {
    if (await window.__micDenied()) throw new DOMException("denied", "NotAllowedError");
    window.__micN = (window.__micN ?? -1) + 1;
    const ac = new window.AudioContext(), buf = await ac.decodeAudioData(await (await fetch("/__clip.wav?n=" + window.__micN)).arrayBuffer());
    const src = ac.createBufferSource(), dst = ac.createMediaStreamDestination();
    src.buffer = buf; src.connect(dst); src.start();
    return dst.stream;
  };
});
const watch = (page, tag) => {
  page.on("pageerror", (e) => errs.push(`${tag} pageerror ` + String(e).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) errs.push(`${tag} console ` + m.text().slice(0, 300)); });
  page.on("response", (r) => { if (r.status() === 404 && !/\/data\/(at\/a|rail-eu)\//.test(r.url())) errs.push(`${tag} 404 ` + r.url()); if (r.status() >= 500) console.log(`(${tag} ${r.status()} ${r.url().slice(0, 160)})`); });
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.map === "ready" || document.documentElement.dataset.map === "failed", null, { timeout: 90000 });

// 0. rapid taps on the microphone in the iOS app
{
  const bridge = fs.readFileSync(new URL("../apps/ios/Sources/TinyMaps/bridge.js", import.meta.url), "utf8");
  const actx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "de-AT" });
  // (no secure context on tinymaps://app: no getUserMedia, the app records)
  await actx.addInitScript(() => {
    try { delete Navigator.prototype.mediaDevices; } catch {}
    Object.defineProperty(Navigator.prototype, "mediaDevices", { configurable: true, get: () => undefined });
  });
  await actx.addInitScript(() => {
    const st = (window.__app = { sent: [], bad: [], mic: "off", speech: false, turns: 0, results: 0 });
    const answer = (m) => window.__tinymaps.answer(m);
    let feed = 0, pending = 0;
    // 0.4 s of quiet, 0.8 s of a tone loud enough to count as speech, then quiet, in 64 ms blocks at 16 kHz
    const block = (i) => { const b = new Float32Array(1024); const t0 = i * 1024; for (let k = 0; k < 1024; k++) { const n = t0 + k; b[k] = n > 6400 && n < 19200 ? 0.2 * Math.sin(n * 0.12) : 0.0005 * Math.sin(n * 0.7); } return btoa(String.fromCharCode(...new Uint8Array(b.buffer))); };
    window.webkit = { messageHandlers: { tinymaps: { postMessage(m) {
      st.sent.push(m.op);
      if (m.op === "mic.start") {
        if (st.mic !== "off") st.bad.push(`mic.start while the microphone is ${st.mic}`);
        st.mic = "starting";
        // (the phone takes a while: the permission, the audio session, the engine)
        pending = setTimeout(() => {
          st.mic = "on";
          answer({ kind: "mic.started" });
          let i = 0;
          feed = setInterval(() => answer({ kind: "mic.data", pcm: block(i++) }), 64);
        }, 120 + Math.random() * 150);
      }
      if (m.op === "mic.stop") {
        if (st.mic === "starting") st.bad.push("mic.stop before mic.started");
        clearTimeout(pending); clearInterval(feed); st.mic = "off";
      }
      if (m.op === "speech.check") setTimeout(() => answer({ kind: "speech.status", ok: true }), 30);
      if (m.op === "speech.prepare") setTimeout(() => answer({ kind: "speech.ready", ok: true }), 40 + Math.random() * 80);
      if (m.op === "speech.begin") { if (st.speech) st.bad.push("speech.begin while a turn runs"); st.speech = true; st.turns++; }
      if (m.op === "speech.cancel") st.speech = false;
      if (m.op === "speech.finish") {
        if (!st.speech) st.bad.push("speech.finish without a turn");
        st.speech = false;
        setTimeout(() => { st.results++; answer({ kind: "speech.result", nbest: ["Stephansplatz", "Stefansplatz"], conf: [-0.1] }); }, 200 + Math.random() * 200);
      }
    } } } };
  });
  await actx.addInitScript(bridge);
  const ap = await actx.newPage(); watch(ap, "rapid");
  await ap.goto(`${base}/wien?test=1#map=15/48.20850/16.37250/0/0`, { waitUntil: "load" }); await ready(ap);
  await ap.click("#findBtn");
  await ap.waitForSelector("#findMic:not([hidden])", { timeout: 15000 });
  const heardAfter = (n) => ap.waitForFunction((n) => window.__app.results > n && !window.__app.speech && window.__app.mic === "off"
    && /Stephansplatz/.test(document.getElementById("findInput").value + " " + [...document.querySelectorAll("#findList li")].map((l) => l.textContent).join(" ")), n, { timeout: 20000, polling: 100 }).then(() => true, () => false);
  const idle = () => ap.waitForFunction(() => window.__app.mic === "off" && !document.querySelector(".vs-mic.is-live"), null, { timeout: 30000, polling: 100 }).then(() => true, () => false);
  // a turn ended at once by a second tap (nothing heard), then one more turn right after it: the second turn in a
  // row was the one that stopped the app
  await ap.click("#findMic");
  await ap.waitForFunction(() => window.__app.mic === "on", null, { timeout: 15000 }).catch(() => {});
  await ap.waitForTimeout(350);
  await ap.click("#findMic");
  await idle();
  await ap.waitForTimeout(400);
  await ap.evaluate(() => { document.getElementById("findInput").value = ""; });
  let n0 = await ap.evaluate(() => window.__app.results);
  await ap.click("#findMic");
  const second = await heardAfter(n0);
  if (!second) errs.push("rapid: the turn after an unheard one heard nothing");
  await idle();
  // the storm: 24 taps 20 to 400 ms apart, as fast as a finger goes and slower, at every step of a turn
  await ap.evaluate(async () => {
    const mic = document.getElementById("findMic");
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 24; i++) { mic.click(); await new Promise((r) => setTimeout(r, 20 + rnd() * 380)); }
  });
  const settled = await idle();
  await ap.waitForTimeout(1500);
  await idle();
  const st = await ap.evaluate(() => ({ ...window.__app, live: !!document.querySelector(".vs-mic.is-live") }));
  const count = (op) => st.sent.filter((o) => o === op).length;
  step(`rapid: ${count("mic.start")} starts, ${count("mic.stop")} stops, ${st.turns} recogniser turns, ${count("speech.finish")} finished, ${count("speech.cancel")} cancelled`);
  if (!settled || st.mic !== "off" || st.live) errs.push("rapid: the microphone did not come to rest: " + JSON.stringify({ mic: st.mic, live: st.live }));
  if (st.speech) errs.push("rapid: a recogniser turn was left running");
  if (st.bad.length) errs.push("rapid: " + [...new Set(st.bad)].join(" | "));
  if (count("mic.start") !== count("mic.stop")) errs.push(`rapid: ${count("mic.start")} starts but ${count("mic.stop")} stops`);
  // and after all that, one plain turn still hears
  await ap.evaluate(() => { document.getElementById("findInput").value = ""; });
  await ap.waitForTimeout(400);
  n0 = await ap.evaluate(() => window.__app.results);
  await ap.click("#findMic");
  const after = await heardAfter(n0);
  if (!after) errs.push("rapid: no turn heard after the taps");
  step(`rapid: second turn in a row ${second ? "heard" : "FAILED"}, after the taps ${after ? "heard" : "FAILED"}, problems ${st.bad.length}`);
  // bridge.js: a start stopped, or replaced by another start, before the app answered settles at once (the wake word
  // stops the microphone that way; the app drops such a start without an answer)
  await idle();
  const settle = await ap.evaluate(async () => {
    const m = window.__tinymaps.mic, how = (p) => Promise.race([p.then(() => "started", (e) => e.name), new Promise((r) => setTimeout(() => r("waiting"), 1500))]);
    const a = m.start(() => {}); m.stop();
    const b = m.start(() => {}), c = m.start(() => {});
    const out = [await how(a), await how(b), await how(c)];
    m.stop();
    return { out, sent: window.__app.sent.slice(-6) };
  });
  if (settle.out.join() !== "AbortError,AbortError,started") errs.push("rapid: a stopped or replaced start of the app's microphone: " + settle.out.join() + " (sent " + settle.sent.join() + ")");
  step(`rapid: stopped start ${settle.out[0]}, replaced start ${settle.out[1]}, the start after it ${settle.out[2]}`);
  await actx.close();
  if (process.env.RAPID_ONLY) {
    await b.close();
    if (errs.length) { console.log("FAILED\n" + errs.join("\n")); process.exit(1); }
    console.log("ok");
    process.exit(0);
  }
}

// 1. a fresh visit with the service worker: the question, the download, the cache
const page = await ctx.newPage(); watch(page, "main");
// (a view in Wien in the address: a page left at the overview of Austria hands over to the Austria page, which has no
// names of the city to match)
const WIEN = "#map=14/48.2085/16.3725";
await page.goto(`${base}/wien${WIEN}`, { waitUntil: "load" }); await ready(page);
for (let i = 0; i < 60 && !(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated")); i++) await page.waitForTimeout(500);
await page.goto(`${base}/wien${WIEN}`, { waitUntil: "load" }); await page.reload({ waitUntil: "load" }); await ready(page);
const onWien = (pg) => pg.evaluate(() => document.documentElement.dataset.city === "wien" && location.pathname === "/wien");
if (!(await onWien(page))) errs.push("main page left Wien: " + page.url());
step("service worker controls the page: " + (await page.evaluate(() => !!navigator.serviceWorker.controller)));
await page.click("#findBtn");
await page.waitForSelector("#findMic:not([hidden])", { timeout: 10000 });
await page.fill("#findInput", "Weiringergasse");
await page.waitForFunction(() => [...document.querySelectorAll("#findList .s-name")].some((e) => /Weyringergasse/.test(e.textContent)), null, { timeout: 20000 })
  .then(() => step("typed Weiringergasse: Weyringergasse in the list"), () => errs.push("typed: Weyringergasse not in the list"));
await page.fill("#findInput", "");
await page.click("#findMic");
await page.waitForSelector(".vs-sheet", { timeout: 20000 });
step("asked: " + (await page.textContent(".vs-sheet h2")) + " / " + (await page.textContent(".vs-sheet .vs-head p")));
const t0 = Date.now(); let lastSub = "";
await page.click(".vs-sheet .go");
const poll = setInterval(async () => { lastSub = (await page.textContent(".vs-sheet .vs-head p", { timeout: 200 }).catch(() => lastSub)) || lastSub; }, 100);
await page.waitForSelector(".vs-sheet", { state: "detached", timeout: 180000 });
clearInterval(poll);
step(`downloaded in ${Date.now() - t0} ms (last progress "${lastSub}"): ` + (await page.textContent(".vs-panel")));
const kept = await page.evaluate(async () => { const out = {}; for (const k of await caches.keys()) if (/^(asr|voice)-/.test(k)) out[k] = (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname); return out; });
const asrCache = Object.entries(kept).find(([k]) => k.startsWith("asr-"));
if (!asrCache || !asrCache[1].some((p) => /decoder\.onnx$/.test(p))) errs.push("no decoder.onnx in an asr- cache: " + JSON.stringify(kept));
else step(`cached: ${asrCache[0]} ${asrCache[1].length} files; ` + Object.entries(kept).filter(([k]) => k.startsWith("voice-")).map(([k, v]) => `${k} ${v.join(" ")}`).join(""));
// the map's voices on the device, as after a navigation with spoken directions (German, and English with it): fetched
// through the service worker at the page's data version, which keeps them
const voiceFiles = await page.evaluate(async () => {
  const app = performance.getEntriesByType("resource").map((e) => e.name).find((u) => /\/app\.js\?v=/.test(u));
  const dv = /const DV = "(\w+)"/.exec(await (await fetch(app)).text())?.[1];
  const files = ["/tts/tiny-voca-de.onnx", "/tts/vocos-de.onnx", "/tts/en/tiny-voca-english.gguf"];
  const got = await Promise.all(files.map((f) => fetch(`${f}?v=${dv}`).then((r) => r.arrayBuffer()).then((b) => b.byteLength).catch(() => 0)));
  await new Promise((r) => setTimeout(r, 1500));
  const kept = await Promise.all(files.map(async (f) => !!(await caches.match(f)) || !!(await caches.match(`${f}?v=${dv}`))));
  return files.map((f, i) => `${f} ${got[i]} bytes${kept[i] ? ", kept" : ", NOT kept"}`);
});
step("voices: " + voiceFiles.join("; "));
if (voiceFiles.some((s) => /NOT kept/.test(s))) errs.push("voices not kept: " + voiceFiles.join("; "));
// (the search open again: whether the dialog can speak is checked as it opens)
await page.click("#findClose"); await page.click("#findBtn");

// 2. the cases
async function speak(pg, c) {
  clips = [c.wav, ...(c.turns || [])].map((f) => fs.readFileSync(f));
  if (!(await pg.isVisible("#find"))) await pg.click("#findBtn");
  // (a case that expects the dialog: the search knows it can speak)
  if (c.expect) await pg.waitForFunction(() => "vsCanTalk" in document.querySelector("#find").dataset, null, { timeout: 15000 }).catch(() => errs.push("the dialog never became ready"));
  await pg.evaluate(() => { window.__micN = -1; const i = document.querySelector("#findInput"); i.value = ""; delete i.dataset.voice; document.querySelector("#findList").hidden = true; const p = document.querySelector(".vs-panel"); if (p) p.hidden = true; for (const k of ["vsAsked", "vsOutcome", "vsMode"]) delete document.querySelector("#find").dataset[k]; });
  const t = Date.now();
  await pg.click("#findMic");
  // a first tap on a page that never loaded the model asks again: say yes (it comes from the cache)
  await pg.waitForSelector(".vs-sheet .go", { timeout: 3000 }).then(async () => { await pg.click(".vs-sheet .go"); await pg.waitForSelector(".vs-sheet", { state: "detached", timeout: 60000 }); await pg.click("#findMic"); }, () => {});
  // listening ends by itself: the list, a message, or the heard text in the field
  await pg.waitForFunction(() => {
    const p = document.querySelector(".vs-panel"), l = document.querySelector("#findList"), i = document.querySelector("#findInput");
    return (!l.hidden && l.querySelector(".vs-heard")) || (p && !p.hidden && /is-(info|error)/.test(p.className) && !/Bereit|Ready|准备|準備|جاهز/.test(p.textContent)) || (i.dataset.voice && i.value);
  }, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const first = await pg.evaluate((ms) => {
    const p = document.querySelector(".vs-panel"), l = document.querySelector("#findList"), i = document.querySelector("#findInput");
    if (!l.hidden && l.querySelector(".vs-heard")) return { got: "list", rows: [...l.querySelectorAll(".s-name")].map((e) => e.textContent), field: i.value, ms };
    if (p && !p.hidden && p.classList.contains("is-info") && !i.value) return { got: "nothing", msg: p.textContent, ms };
    if (p && !p.hidden && p.classList.contains("is-error")) return { got: "error", msg: p.textContent, ms };
    if (i.value) return { got: "text", field: i.value, ms };
    return { got: "?", panel: p?.textContent, ms };
  }, Date.now() - t);
  // the spoken follow-up, when there is one: until it has ended, then what it asked and did
  if (await pg.evaluate(() => "vsAsked" in document.querySelector("#find").dataset || "vsTalk" in document.querySelector("#find").dataset)) {
    // ("tap": a row tapped while the map asks, which ends the dialog as the row's own tap)
    if (c.tap != null) {
      await pg.waitForFunction(() => document.querySelector("#find").dataset.vsTalk === "speaking", null, { timeout: 30000 }).catch(() => {});
      await pg.click(`#findList li:nth-child(${c.tap + 2}) [role="option"]`).catch((err) => errs.push("tap: " + err.message.slice(0, 200)));
    }
    await pg.waitForFunction(() => !("vsTalk" in document.querySelector("#find").dataset), null, { timeout: 90000 }).catch(() => {});
    await pg.waitForTimeout(400);
    first.talk = await pg.evaluate(() => {
      const f = document.querySelector("#find"), card = document.querySelector("#card"), trip = document.querySelector("#trip");
      return { asked: f.dataset.vsAsked || "", outcome: f.dataset.vsOutcome || (f.dataset.vsTalk ? "still " + f.dataset.vsTalk : ""), card: card.hidden ? null : document.querySelector("#cardName").textContent, cardKind: card.dataset.kind || "",
        goal: trip.hidden ? null : document.querySelector("#goalInput").value, mode: document.querySelector('#tripModes [aria-pressed="true"]')?.dataset.mode || "",
        rows: document.querySelector("#findList").hidden ? [] : [...document.querySelectorAll("#findList .s-name")].map((e) => e.textContent) };
    });
    first.ms = Date.now() - t;
  }
  return first;
}
// what a case expects of the dialog
function talkOk(c, r) {
  const e = c.expect, k = r.talk;
  if (!e) return true;
  if (!k) return false;
  if (e.asked && !new RegExp(e.asked, "i").test(k.asked)) return false;
  if (e.outcome && k.outcome !== e.outcome) return false;
  if (e.card && !new RegExp(e.card, "i").test(k.card || "")) return false;
  if (e.cardKind && (e.cardKind.startsWith("!") ? k.cardKind === e.cardKind.slice(1) : k.cardKind !== e.cardKind)) return false;
  if (e.goal && !new RegExp(e.goal, "i").test(k.goal || "")) return false;
  if (e.mode && k.mode !== e.mode) return false;
  if (e.row && !k.rows.some((x) => new RegExp(e.row, "i").test(x))) return false;
  return true;
}
const pages = { de: page };
for (const c of cases) {
  const key = (c.lang || "de") + (c.rate ? "-rate" : "");
  let pg = pages[key];
  if (!pg) {
    pg = await ctx.newPage(); watch(pg, key);
    await pg.goto(`${base}/wien?lang=${c.lang || "de"}${c.rate ? "&rate=device" : ""}${WIEN}`, { waitUntil: "load" }); await ready(pg);
    if (!(await onWien(pg))) errs.push(`${key} page left Wien: ` + pg.url());
    pages[key] = pg;
  }
  const r = await speak(pg, c);
  const ok = (c.want === "any" ? !["?", "error"].includes(r.got) : c.want === "noplace" ? ["nothing", "text"].includes(r.got) : r.got === c.want) && (!c.row || (r.rows || []).some((x) => new RegExp(c.row, "i").test(x))) && talkOk(c, r);
  const name = [c.wav, ...(c.turns || [])].map((f) => f.split("/").pop()).join(" + ");
  if (!ok) errs.push(`case ${name}: want ${c.want}${c.row ? " " + c.row : ""}${c.expect ? " " + JSON.stringify(c.expect) : ""}, got ${JSON.stringify(r)}`);
  step(`${ok ? "ok  " : "BAD "} ${name} (${key}): ${r.got} ${JSON.stringify(r.rows || r.field || r.msg || "").slice(0, 140)}${r.talk ? " | asked " + JSON.stringify(r.talk.asked) + ", " + r.talk.outcome + (r.talk.card ? ", card " + r.talk.card + " (" + r.talk.cardKind + ")" : "") + (r.talk.goal ? ", route to " + r.talk.goal + " " + r.talk.mode : "") : ""} ${r.ms} ms`);
}

// 2b. the route planner's start and goal: the same recogniser, the heard list under the fields, a row sets that end;
// nothing heard, another field's microphone and a blocked microphone leave the field as it was
{
  const pg = page, F = (sel) => pg.evaluate((sel) => document.querySelector(sel)?.value ?? null, sel);
  if (await pg.isVisible("#find")) await pg.click("#findClose");
  await pg.evaluate(() => document.getElementById("plan").click());
  await pg.waitForSelector("#trip:not([hidden]) #goalMic:not([hidden])", { timeout: 15000 }).catch(() => errs.push("planner: no microphone at the goal"));
  await pg.waitForSelector(".ends .vs-panel", { state: "attached", timeout: 15000 }).catch(() => errs.push("planner: no voice panel under the fields"));
  const heard = async (mic, wav) => {
    clips = [fs.readFileSync(wav)];
    await pg.evaluate(() => { window.__micN = -1; });
    await pg.click(mic);
    await pg.waitForFunction(() => { const p = document.querySelector(".ends .vs-panel"), l = document.getElementById("suggest");
      return (!l.hidden && l.querySelector(".vs-heard")) || (p && !p.hidden && /is-(info|error)/.test(p.className)); }, null, { timeout: 40000 }).catch(() => {});
    await pg.waitForTimeout(300);
    return pg.evaluate(() => ({ rows: document.getElementById("suggest").hidden ? [] : [...document.querySelectorAll("#suggest .s-name")].map((e) => e.textContent),
      note: document.querySelector("#suggest .vs-heard")?.textContent || "", panel: document.querySelector(".ends .vs-panel")?.hidden ? "" : document.querySelector(".ends .vs-panel")?.textContent || "",
      search: !document.querySelector("#find .vs-panel")?.hidden }));
  };
  const pick = async (re) => {
    const i = await pg.evaluate((re) => [...document.querySelectorAll("#suggest .s-name")].findIndex((e) => new RegExp(re).test(e.textContent)), re);
    if (i < 0) return false;
    await pg.locator("#suggest button[role=option]").nth(i).click();
    await pg.waitForTimeout(600);
    return true;
  };
  // the goal: "Schwedenplatz", tapped in the heard list
  let r = await heard("#goalMic", "/mnt/linux-data/tiny-maps-asr/audio/set/d01-de-f.wav");
  if (!r.note || !r.rows.some((x) => /^Schwedenplatz/.test(x)) || r.search) errs.push("planner goal: " + JSON.stringify(r));
  else if (!(await pick("^Schwedenplatz"))) errs.push("planner goal: no row to tap");
  const goal = await F("#goalInput");
  if (!/Schwedenplatz/.test(goal || "") || !(await pg.evaluate(() => document.getElementById("suggest").hidden))) errs.push("planner goal not set: " + goal);
  step(`planner goal: heard ${JSON.stringify(r.note)}, rows ${JSON.stringify(r.rows.slice(0, 3))}, goal now "${goal}"`);
  // the start: nothing heard, the field as it was
  await pg.evaluate(() => { document.getElementById("startInput").value = "Karlsplatz"; });
  r = await heard("#startMic", "/mnt/linux-data/tiny-maps-asr/audio/heldout/neg00-silence.wav");
  const kept = await F("#startInput");
  if (kept !== "Karlsplatz" || !/Nichts gehört/.test(r.panel)) errs.push("planner start, nothing heard: " + JSON.stringify({ kept, ...r }));
  step(`planner start, silence: "${r.panel.slice(0, 40)}", field "${kept}"`);
  // the start: "Billa in der Nähe", a row of the list sets the start
  r = await heard("#startMic", "/mnt/linux-data/tiny-maps-asr/audio/set/d26-de-f.wav");
  if (!r.rows.some((x) => /Billa/.test(x)) || !(await pick("Billa"))) errs.push("planner start: " + JSON.stringify(r));
  const start = await F("#startInput");
  if (!/Billa/.test(start || "")) errs.push("planner start not set: " + start);
  step(`planner start: rows ${JSON.stringify(r.rows.slice(0, 2))}, start now "${start}"`);
  // the other field's microphone while one listens: the first ends, its field as it was
  clips = [fs.readFileSync("/mnt/linux-data/tiny-maps-asr/audio/heldout/neg00-silence.wav")];
  await pg.evaluate(() => { window.__micN = -1; });
  await pg.click("#goalMic");
  await pg.waitForFunction(() => document.getElementById("goalMic").classList.contains("is-live"), null, { timeout: 15000 }).catch(() => {});
  await pg.click("#startMic");
  await pg.waitForTimeout(800);
  const after = await pg.evaluate(() => ({ goal: document.getElementById("goalInput").value, live: document.querySelector(".vs-mic.is-live")?.id || "", panel: !document.querySelector(".ends .vs-panel").hidden }));
  if (!/Schwedenplatz/.test(after.goal) || after.live) errs.push("planner: a second microphone did not end the first: " + JSON.stringify(after));
  step("planner, second microphone: " + JSON.stringify(after));
  // a blocked microphone: said under the fields, the button crossed out, the goal as it was
  deny = true;
  await pg.click("#goalMic");
  await pg.waitForSelector(".ends .vs-panel.is-error", { timeout: 15000 }).catch(() => {});
  const blk = await pg.evaluate(() => ({ off: document.getElementById("goalMic").classList.contains("is-off"), goal: document.getElementById("goalInput").value, msg: document.querySelector(".ends .vs-panel")?.textContent || "" }));
  if (!blk.off || !/Schwedenplatz/.test(blk.goal) || !/gesperrt/.test(blk.msg)) errs.push("planner, blocked microphone: " + JSON.stringify(blk));
  step("planner, blocked: " + JSON.stringify(blk).slice(0, 160));
  deny = false;
  await pg.screenshot({ path: (process.env.SHOT || "/tmp/voice-search.png").replace(/\.png$/, "-planner.png") }).catch(() => {});
  await pg.evaluate(() => document.getElementById("tripClose").click());
  await pg.waitForTimeout(600);
}

// 3. a blocked microphone: a message, the button crossed out, the field as before
deny = true;
if (await page.isVisible("#find")) await page.click("#findClose");
await page.click("#findBtn"); await page.click("#findMic");
await page.waitForSelector(".vs-panel.is-error", { timeout: 15000 }).catch(() => {});
const blocked = await page.evaluate(() => ({ msg: document.querySelector(".vs-panel")?.textContent, off: document.querySelector("#findMic").classList.contains("is-off"), live: document.querySelector("#findMic").classList.contains("is-live"), placeholder: document.querySelector("#findInput").placeholder }));
if (!blocked.off || blocked.live || /Sprich/.test(blocked.placeholder)) errs.push("blocked microphone: " + JSON.stringify(blocked));
step("blocked: " + JSON.stringify(blocked));
deny = false;

// 4. a language without a model: no button, and none taking room
const fr = await ctx.newPage(); watch(fr, "fr");
await fr.goto(`${base}/wien?lang=fr`, { waitUntil: "load" }); await ready(fr); await fr.click("#findBtn");
const frMic = await fr.evaluate(() => getComputedStyle(document.querySelector("#findMic")).display);
if (frMic !== "none") errs.push("fr: the hidden microphone is displayed as " + frMic);
step("fr: microphone display " + frMic);

// 5. the measuring page
const t2 = await ctx.newPage(); watch(t2, "asrtest");
await t2.goto(`${base}/wien?asrtest`, { waitUntil: "load" });
await t2.waitForSelector(".vs-test", { timeout: 60000 }).then(() => step("asrtest panel shown"), () => errs.push("asrtest: no panel"));
await page.screenshot({ path: process.env.SHOT || "/tmp/voice-search.png" }).catch(() => {});
await b.close();
if (errs.length) { console.log("FAILED\n" + errs.join("\n")); process.exit(1); }
console.log("ok");
