// The voice search in the browser against a local server (local/serve.mjs, site/asr linked): the microphone is
// replaced by recordings (16 kHz WAV) played into the page, so the whole path runs: the question with the size, the
// download into the service worker's cache, listening and the end of speech, recognition in the worker, the list to
// tap. Each case says what it must give: a list with a row, text in the field, "nothing heard" (silence and street
// noise), or never a place ("noplace": other voices talking nearby may be heard as words). Also: a misspelt street typed, a blocked microphone, the device's own sample rate (the
// resampler), a language without a model (no button), Chinese (text passed on).
//   node scripts/test_voice_search.mjs <playwright-core index.mjs> <base url> <cases.json>
// cases.json: [{ "wav": "/path.wav", "want": "list" | "text" | "nothing" | "noplace" | "any", "row": "regex", "lang": "de", "rate": "device" }]
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base, casesFile] = process.argv.slice(2);
if (!pw || !base || !casesFile) { console.error("usage: node scripts/test_voice_search.mjs <playwright-core index.mjs> <base url> <cases.json>"); process.exit(2); }
const cases = JSON.parse(fs.readFileSync(casesFile));
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
const errs = [], step = (s) => console.log(new Date().toISOString().slice(11, 19), s);
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "de-AT", serviceWorkers: "allow" });
let clip = null, deny = false;
await ctx.route("**/__clip.wav", (r) => r.fulfill({ body: clip, contentType: "audio/wav" }));
await ctx.exposeBinding("__micDenied", () => deny);
// the microphone: the recording, played once into a stream, then silence; or a refusal. &rate=device: the 16 kHz
// context refused, as some browsers do, so the page resamples
await ctx.addInitScript(() => {
  if (new URLSearchParams(location.search).get("rate") === "device") {
    const A = window.AudioContext;
    window.AudioContext = function (opts) { const o = { ...(opts || {}) }; delete o.sampleRate; return new A(o); };
    window.AudioContext.prototype = A.prototype;
  }
  navigator.mediaDevices.getUserMedia = async () => {
    if (await window.__micDenied()) throw new DOMException("denied", "NotAllowedError");
    const ac = new window.AudioContext(), buf = await ac.decodeAudioData(await (await fetch("/__clip.wav")).arrayBuffer());
    const src = ac.createBufferSource(), dst = ac.createMediaStreamDestination();
    src.buffer = buf; src.connect(dst); src.start();
    return dst.stream;
  };
});
const watch = (page, tag) => {
  page.on("pageerror", (e) => errs.push(`${tag} pageerror ` + String(e).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) errs.push(`${tag} console ` + m.text().slice(0, 300)); });
  page.on("response", (r) => { if (r.status() === 404 && !/\/data\/(at\/a|rail-eu)\//.test(r.url())) errs.push(`${tag} 404 ` + r.url()); });
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.map === "ready" || document.documentElement.dataset.map === "failed", null, { timeout: 90000 });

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

// 2. the cases
async function speak(pg, c) {
  clip = fs.readFileSync(c.wav);
  if (!(await pg.isVisible("#find"))) await pg.click("#findBtn");
  await pg.evaluate(() => { const i = document.querySelector("#findInput"); i.value = ""; delete i.dataset.voice; document.querySelector("#findList").hidden = true; const p = document.querySelector(".vs-panel"); if (p) p.hidden = true; });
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
  return pg.evaluate((ms) => {
    const p = document.querySelector(".vs-panel"), l = document.querySelector("#findList"), i = document.querySelector("#findInput");
    if (!l.hidden && l.querySelector(".vs-heard")) return { got: "list", rows: [...l.querySelectorAll(".s-name")].map((e) => e.textContent), field: i.value, ms };
    if (p && !p.hidden && p.classList.contains("is-info") && !i.value) return { got: "nothing", msg: p.textContent, ms };
    if (p && !p.hidden && p.classList.contains("is-error")) return { got: "error", msg: p.textContent, ms };
    if (i.value) return { got: "text", field: i.value, ms };
    return { got: "?", panel: p?.textContent, ms };
  }, Date.now() - t);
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
  const ok = (c.want === "any" ? !["?", "error"].includes(r.got) : c.want === "noplace" ? ["nothing", "text"].includes(r.got) : r.got === c.want) && (!c.row || (r.rows || []).some((x) => new RegExp(c.row, "i").test(x)));
  if (!ok) errs.push(`case ${c.wav.split("/").pop()}: want ${c.want}${c.row ? " " + c.row : ""}, got ${JSON.stringify(r)}`);
  step(`${ok ? "ok  " : "BAD "} ${c.wav.split("/").pop()} (${key}): ${r.got} ${JSON.stringify(r.rows || r.field || r.msg || "").slice(0, 140)} ${r.ms} ms`);
}

// 3. a blocked microphone: a message, the button crossed out, the field as before
deny = true;
await page.click("#findClose"); await page.click("#findBtn"); await page.click("#findMic");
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
