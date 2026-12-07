// The voice search in the iOS app, in a browser (with --apple: Apple's speech recognition stands in, answering
// "Stephansplatz", and no model is downloaded): the page on the app's address has no getUserMedia (no secure context),
// so the app records (bridge.js window.__tinymaps.mic) and the speech models come from the website through the app on
// first use (manifest "remote"). A stand-in for the app answers mic.start and plays a recording (a 16-bit WAV) as
// 16 kHz samples, then silence. Checks: the microphone shows; the question with the size, the download through the
// app's address; listening ends after the speech; something is heard (a list or text in the field); with --apple, the
// names near the map go along with speech.begin.
//   node apps/ios/Tests/mic.mjs <playwright-core/index.mjs> <address of local/phone/serve.mjs> <speech.wav>
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch } from "../../../scripts/browser.mjs";

const [pw, base, wavPath, mode] = process.argv.slice(2);
const APPLE = mode === "--apple";
const { chromium } = await import(pathToFileURL(pw.endsWith(".mjs") ? pw : pw + "/index.mjs").href);
const bridge = readFileSync(new URL("../Sources/TinyMaps/bridge.js", import.meta.url), "utf8");
const failed = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed.push(what); };

// the recording as 16 kHz mono Float32 (linear resampling is enough for a test)
const wav = readFileSync(wavPath), rate = wav.readUInt32LE(24), dataAt = wav.indexOf("data") + 8;
const src = new Int16Array(wav.buffer.slice(wav.byteOffset + dataAt, wav.byteOffset + wav.length - ((wav.length - dataAt) % 2)));
const out = new Float32Array(Math.floor((src.length * 16000) / rate));
for (let i = 0; i < out.length; i++) out[i] = src[Math.min(src.length - 1, Math.round((i * rate) / 16000))] / 32768;
const speech = Buffer.from(out.buffer).toString("base64");

const app = ([speech, apple]) => {
  const state = (window.__app = { sent: [] });
  const answer = (m) => window.__tinymaps.answer(m);
  let timer = 0;
  window.webkit = { messageHandlers: { tinymaps: { postMessage(m) {
    state.sent.push(m.op);
    if (m.op === "speech.begin") state.context = m.context || null;
    if (m.op === "mic.start") setTimeout(() => {
      answer({ kind: "mic.started" });
      const all = Uint8Array.from(atob(speech), (c) => c.charCodeAt(0)), f = new Float32Array(all.buffer);
      // 0.5 s of quiet, the speech, then quiet until the page stops it
      const pcm = new Float32Array(8000 + f.length + 16000 * 4); pcm.set(f, 8000);
      let at = 0;
      timer = setInterval(() => {
        if (at >= pcm.length) return clearInterval(timer);
        const b = pcm.slice(at, at + 1024); at += 1024;
        answer({ kind: "mic.data", pcm: btoa(String.fromCharCode(...new Uint8Array(b.buffer))) });
      }, 64);
    });
    if (m.op === "mic.stop") clearInterval(timer);
    if (m.op === "speech.check") setTimeout(() => answer({ kind: "speech.status", ok: apple }));
    if (apple && m.op === "speech.prepare") setTimeout(() => answer({ kind: "speech.ready", ok: true }));
    if (apple && m.op === "speech.finish") setTimeout(() => answer({ kind: "speech.result", nbest: ["Stephansplatz", "Stefansplatz"], conf: [-0.1] }), 200);
  } } } };
};

const browser = await launch(chromium, [new URL(base).port]);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "de-AT" });
// no secure context, as on tinymaps://app
await ctx.addInitScript(() => {
  try { delete Navigator.prototype.mediaDevices; } catch {}
  Object.defineProperty(Navigator.prototype, "mediaDevices", { configurable: true, get: () => undefined });
  try { delete Window.prototype.caches; delete window.caches; } catch {}
});
await ctx.addInitScript(app, [speech, APPLE]);
await ctx.addInitScript(bridge);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fetched = [];
page.on("response", (r) => { if (r.url().includes("/asr/")) fetched.push(`${r.status()} ${new URL(r.url()).pathname}`); });
const waitFor = (fn, timeout, what) => page.waitForFunction(fn, null, { timeout, polling: 250 }).then(() => true, () => { console.log(`  (waited ${timeout / 1000} s for ${what})`); return false; });

await page.goto(`${base}/wien?test=1#map=15/48.20850/16.37250/0/0`, { waitUntil: "load" });
await waitFor(() => window.__tv?.map?.loaded(), 60000, "the map");
await page.click("#findBtn");
check(await page.isVisible("#findMic"), "the microphone shows in the search without getUserMedia");
if (APPLE) {
  // Apple's recogniser: no question, no download, the readings from the app
  await page.click("#findMic");
  await waitFor(() => window.__app.sent.includes("mic.stop"), 30000, "the end of listening");
  const ops = await page.evaluate(() => window.__app.sent.join());
  check(!fetched.length && /speech\.check.*speech\.prepare.*speech\.begin.*mic\.start.*speech\.finish/.test(ops), `Apple's recogniser, no model fetched: ${ops}`);
  // (the names near the map, for the recogniser to expect: at most 100, Stephansplatz among them in the centre)
  const near = await page.evaluate(() => window.__app.context);
  check(Array.isArray(near) && near.length > 0 && near.length <= 100 && near.some((n) => /Stephansplatz/.test(n)), `the names near the map handed over: ${near ? near.length + ", " + near.slice(0, 3).join(", ") : "none"}`);
} else {
await page.click("#findMic");
  const asked = await waitFor(() => document.querySelector(".vs-sheet .go"), 15000, "the question");
  const size = asked ? await page.textContent(".vs-sheet .go") : "";
  check(asked && /\d/.test(size), `the question before the download: "${size}"`);
  await page.click(".vs-sheet .go");
  await waitFor(() => !document.querySelector(".vs-sheet"), 180000, "the download");
  check(fetched.some((x) => /^200 \/asr\/de\/.+\.onnx$/.test(x)), `the model through the app's address: ${fetched.slice(0, 6).join(", ")}`);
}
if (!APPLE) await page.click("#findMic");
if (!APPLE) await waitFor(() => window.__app.sent.includes("mic.stop"), 30000, "the end of listening");
check((await page.evaluate(() => window.__app.sent.filter((o) => o.startsWith("mic.")).join())).startsWith("mic.start"), "the app records between mic.start and mic.stop");
await waitFor(() => !document.getElementById("findList").hidden || document.getElementById("findInput").value, 30000, "a result");
const heard = await page.evaluate(() => ({ list: [...document.querySelectorAll("#findList li")].map((li) => li.textContent.trim()).slice(0, 3), field: document.getElementById("findInput").value }));
check(heard.list.length || heard.field, `heard: ${JSON.stringify(heard)}`);
check(!errors.length, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
await browser.close();
console.log(failed.length ? `\n${failed.length} failed` : "\nall passed");
process.exit(failed.length ? 1 : 0);
