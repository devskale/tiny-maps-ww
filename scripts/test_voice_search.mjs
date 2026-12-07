// The voice search in the browser against a local server (local/serve.mjs, site/asr linked): the microphone is
// replaced by a recording (16 kHz WAV) played into the page, so the whole path runs: the question with the size, the
// download, listening and the end of speech, recognition in the worker, the list to tap; a silent recording must give
// "nothing heard" and no text; typing a misspelt street must find it.
//   node scripts/test_voice_search.mjs <playwright-core index.mjs> <base url> <speech.wav> [silence.wav]
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base, speech, silence] = process.argv.slice(2);
if (!pw || !base || !speech) { console.error("usage: node scripts/test_voice_search.mjs <playwright-core index.mjs> <base url> <speech.wav> [silence.wav]"); process.exit(2); }
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "de-AT", serviceWorkers: "allow" });
let clip = fs.readFileSync(speech);
await ctx.route("**/__clip.wav", (r) => r.fulfill({ body: clip, contentType: "audio/wav" }));
// the microphone: the recording, played once into a stream, then silence
await ctx.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = async () => {
    const ac = new AudioContext(), buf = await ac.decodeAudioData(await (await fetch("/__clip.wav")).arrayBuffer());
    const src = ac.createBufferSource(), dst = ac.createMediaStreamDestination();
    src.buffer = buf; src.connect(dst); src.start();
    return dst.stream;
  };
});
const page = await ctx.newPage(), errs = [];
page.on("pageerror", (e) => errs.push("pageerror " + String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) errs.push("console " + m.text().slice(0, 300)); });
page.on("response", (r) => { if (r.status() === 404 && !/\/data\/(at\/a|rail-eu)\//.test(r.url())) errs.push("404 " + r.url()); });
const step = (s) => console.log(new Date().toISOString().slice(11, 19), s);
await page.goto(`${base}/wien?test=1`, { waitUntil: "load" });
await page.waitForFunction(() => document.documentElement.dataset.map === "ready" || document.documentElement.dataset.map === "failed", null, { timeout: 90000 });
step("map " + (await page.evaluate(() => document.documentElement.dataset.map)));
await page.click("#findBtn");
await page.waitForSelector("#findMic:not([hidden])", { timeout: 10000 });
step("microphone shown: " + (await page.getAttribute("#findMic", "aria-label")));
// typed: a misspelt street of this city
await page.fill("#findInput", "Weiringergasse");
await page.waitForFunction(() => [...document.querySelectorAll("#findList .s-name")].some((e) => /Weyringergasse/.test(e.textContent)), null, { timeout: 20000 })
  .then(() => step("typed Weiringergasse: Weyringergasse in the list"), () => { errs.push("typed: Weyringergasse not in the list"); });
await page.fill("#findInput", "");
// first tap: the question with the size
await page.click("#findMic");
await page.waitForSelector(".vs-sheet", { timeout: 20000 });
step("asked: " + (await page.textContent(".vs-sheet h2")) + " / " + (await page.textContent(".vs-sheet .vs-head p")) + " / " + (await page.textContent(".vs-sheet .go")));
const t0 = Date.now();
await page.click(".vs-sheet .go");
await page.waitForSelector(".vs-sheet", { state: "detached", timeout: 180000 });
step(`downloaded and ready in ${Date.now() - t0} ms: ` + (await page.textContent(".vs-panel")));
// second tap: listen, recognise, list
const t1 = Date.now();
await page.click("#findMic");
await page.waitForFunction(() => !document.querySelector("#findList").hidden && document.querySelector("#findList .vs-heard"), null, { timeout: 60000 })
  .then(async () => step(`heard in ${Date.now() - t1} ms (incl. the recording): ` + (await page.$$eval("#findList li", (l) => l.map((x) => x.textContent.trim()).join(" | ")))),
    async () => errs.push("no list after speaking; panel: " + (await page.textContent(".vs-panel").catch(() => "-"))));
await page.screenshot({ path: process.env.SHOT || "/tmp/voice-search.png" }).catch(() => {});
if (silence) {
  clip = fs.readFileSync(silence);
  await page.click("#findClose"); await page.click("#findBtn");
  await page.click("#findMic");
  await page.waitForFunction(() => { const p = document.querySelector(".vs-panel"); return p && !p.hidden && p.classList.contains("is-info"); }, null, { timeout: 30000 })
    .then(async () => step("silence: " + (await page.textContent(".vs-panel")) + " / field: " + JSON.stringify(await page.inputValue("#findInput"))),
      async () => errs.push("silence: no message; panel " + (await page.textContent(".vs-panel").catch(() => "-"))));
}
// the measuring page
const p2 = await ctx.newPage();
p2.on("pageerror", (e) => errs.push("asrtest pageerror " + String(e).slice(0, 300)));
await p2.goto(`${base}/wien?test=1&asrtest`, { waitUntil: "load" });
await p2.waitForSelector(".vs-test", { timeout: 60000 }).then(() => step("asrtest panel shown"), () => errs.push("asrtest: no panel"));
await b.close();
if (errs.length) { console.log("FAILED\n" + errs.join("\n")); process.exit(1); }
console.log("ok");
