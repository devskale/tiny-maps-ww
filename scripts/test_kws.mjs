// The wake word's code on the page (site/kws-worklet.js) against its training (scripts/kws_train.py):
//   node scripts/test_kws.mjs <work folder of kws_train.py> [model.json]
// 1. one held-out clip gives the scores the training's own code gave (report.json "parity"): the features and the
//    model are the same in both;
// 2. the held-out wake words are heard, the held-out near misses mostly not (the counts are printed);
// 3. what it costs: a minute of sound through the code, as a share of real time on this computer.
import fs from "node:fs";
import { Kws } from "../site/kws-worklet.js";
const [work, modelFile] = process.argv.slice(2);
if (!work) { console.error("usage: node scripts/test_kws.mjs <work folder> [model.json]"); process.exit(2); }
const model = JSON.parse(fs.readFileSync(modelFile || new URL("../site/kws/hey-maps.json", import.meta.url), "utf8"));
const report = JSON.parse(fs.readFileSync(`${work}/report.json`, "utf8"));
const wav = (f) => { const b = fs.readFileSync(f), n = (b.length - 44) >> 1, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = b.readInt16LE(44 + 2 * i) / 32768; return a; };
let bad = 0;
const check = (what, ok, info = "") => { if (!ok) { bad++; console.log("FAIL", what, info); } else console.log("ok", what, info); };

// 1. the same scores (the page gets the sound in blocks of 128 samples, as the audio thread does)
{
  const P = report.parity, clip = wav(`${work}/synth/${P.file}`), x = new Float32Array(P.lead + clip.length + P.tail);
  x.set(clip, P.lead);
  const k = new Kws(model, 16000, 2), scores = [];
  let seen = 0;
  for (let i = 0; i < x.length; i += 128) { k.push(x.subarray(i, i + 128)); if (k.evals > seen) { seen = k.evals; scores.push(k.score); } }
  const n = Math.min(scores.length, P.scores.length);
  let worst = 0; for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(scores[i] - P.scores[i]));
  check("the page's scores are the training's", n > 10 && Math.abs(scores.length - P.scores.length) <= 1 && worst < 0.02, `${n} scores, largest difference ${worst.toFixed(4)}`);
  // (at a phone's rate, 48 kHz, made 16 kHz by the same code: the word is still heard)
  const up = new Float32Array(x.length * 3); for (let i = 0; i < up.length; i++) up[i] = x[Math.floor(i / 3)];
  const k48 = new Kws(model, 48000); let hit = 0;
  for (let i = 0; i < up.length; i += 128) if (k48.push(up.subarray(i, i + 128))) hit++;
  check("heard at 48 kHz too", hit === 1, `${hit} wake-ups`);
}
// 2. held-out clips, clean, at the model's threshold
{
  const list = JSON.parse(fs.readFileSync(`${work}/synth/list.json`, "utf8")).filter((e) => report.heldout_voices.includes(e.voice));
  const run = (e) => { const c = wav(`${work}/synth/${e.file}`), x = new Float32Array(16000 + c.length + 8000); x.set(c, 16000); const k = new Kws(model, 16000); let h = 0; for (let i = 0; i < x.length; i += 128) if (k.push(x.subarray(i, i + 128))) h++; return h; };
  const pos = list.filter((e) => e.kind === "pos"), neg = list.filter((e) => e.kind === "neg");
  const heard = pos.filter((e) => run(e) > 0).length, falses = neg.filter((e) => run(e) > 0);
  check("held-out wake words heard (clean)", heard >= 0.9 * pos.length, `${heard} of ${pos.length}`);
  check("held-out near misses and sentences mostly not", falses.length <= 0.05 * neg.length, `${falses.length} of ${neg.length}: ${falses.slice(0, 8).map((e) => e.text).join(" | ")}`);
}
// 3. the cost
{
  const k = new Kws(model, 48000), n = 48000 * 60, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.05 * (Math.random() * 2 - 1) + 0.05 * Math.sin(i / 20);
  const t0 = performance.now();
  for (let i = 0; i < n; i += 128) k.push(x.subarray(i, i + 128));
  const ms = performance.now() - t0;
  console.log(`cost: 60 s of sound at 48 kHz in ${ms.toFixed(0)} ms: ${(ms / 600).toFixed(2)} % of one core here; ${k.evals} scores (${(k.evals / 60).toFixed(1)} a second)`);
}
console.log(bad ? `${bad} failed` : "wake word: all right");
process.exit(bad ? 1 : 0);
