// The wake word's training speech (docs/wake-word.md): "Hey Maps" and what must not wake the map, said by the map's own
// voices (site/tts: tiny-voca-de with its two speakers at several speeds and pitches, tiny-voca English, the Turkish,
// Polish and Croatian voices) in the sandboxed browser against a local server, written as 16 kHz WAV files.
//   node scripts/kws_synth.mjs <playwright-core index.mjs> <base url> <out folder>
// Out: pos/*.wav (the wake word), neg/*.wav (near misses and ordinary sentences), list.json.
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base, out] = process.argv.slice(2);
if (!pw || !base || !out) { console.error("usage: node scripts/kws_synth.mjs <playwright-core index.mjs> <base url> <out folder>"); process.exit(2); }
const { chromium } = await import(pw);
for (const d of ["pos", "neg"]) fs.mkdirSync(`${out}/${d}`, { recursive: true });

// (several spellings: each voice's letter-to-sound rules say the two words a little differently, as people do)
const POS = { de: ["Hey Maps.", "Hey Maps!", "Hey, Maps.", "Hey Mäps.", "Hej Mäps!", "Hey Meps.", "Hei Maps?"], x: ["Hey Maps.", "Hey Maps!", "Hey, Maps.", "Hey Maps?"] };
const NEAR = { de: ["Hey.", "Maps.", "Hey Max.", "Hey Matz!", "Heimat.", "Hey Mama.", "Hey Siri.", "Hey Google.", "Google Maps.", "Hey Mann!", "Hey Marc.", "Hey Mats.",
  "Die Maps.", "Hey, was?", "He, passt.", "Hey, pass auf!", "Geh mal.", "Heb ab.", "Hey Papa.", "Tiny Maps.", "Hey Mäx.", "Rechts.", "Hey du!", "Hey Leute.", "Mäppchen.", "Hey Mops.",
  "Hey Mäuschen.", "Hey Martin.", "Hey Maria.", "Schnaps.", "Hey Moritz.", "Hey, nix.", "Chips.", "Hey Mia.", "Häppchen.", "Hey Mapsi.", "Na, Maps?", "Heim.", "Hey Marie.", "Mensch."],
  x: ["Hey.", "Maps.", "Hey Max.", "Hey Matt.", "Hey mom.", "Hey Siri.", "Hey Google.", "Google Maps.", "Hey man!", "Hey Mark.", "Hey, what?", "Hey Mike.", "The maps.",
    "Hey, mate.", "Hey, maybe.", "Hey Matthew.", "Hate maps.", "Hey, naps.", "Apps.", "Hey Mary.", "Perhaps.", "Hey, laps.", "Hey Mia.", "Hey, map it.", "A map.", "He taps."] };
const TALK = { de: ["In zweihundert Metern rechts abbiegen in die Mariahilfer Straße.", "Du hast dein Ziel erreicht.", "Route wird neu berechnet.", "Noch zwölf Minuten, Ankunft um achtzehn Uhr.",
  "Im Kreisverkehr die zweite Ausfahrt nehmen.", "Hast du die Karten für heute Abend?", "Ich glaube, wir müssen da vorne links.", "Was hältst du von einem Kaffee?",
  "Der Verkehr ist heute wieder schlimm.", "Mach bitte das Fenster zu.", "Heute machen wir es anders.", "Hey, schau mal, da vorne ist ein Parkplatz.", "Maps zeigt hier einen Stau an.",
  "Wie spät ist es eigentlich?", "Nächste Haltestelle: Schwedenplatz.", "Kannst du mal leiser machen?", "Ich habe meine Mappe vergessen.", "Heute Abend gibt es Suppe.", "Drei Tankstellen. Eins: OMV, plus eine Minute.",
  "Welche?", "Stopp bei Spar. Danach geht es weiter.", "Navigation beendet.", "Das habe ich nicht verstanden.", "Hey, das war knapp!"],
  x: ["In two hundred metres, turn right onto Baker Street.", "You have arrived.", "Finding a new route.", "Twelve minutes left.", "Do you have the tickets for tonight?",
    "I think we need to turn left up there.", "The traffic is terrible today.", "Could you close the window, please?", "Hey, look, there is a parking space.", "Maps shows a traffic jam here.",
    "What time is it?", "I forgot my bag at home.", "Which one?", "Navigation stopped.", "I did not get that.", "Hey, that was close!"] };

const VOICES = [
  ...[0, 1].flatMap((sp) => [[0.8, 0, 1], [0.9, 0, 1], [1.0, 0, 1], [1.12, 0, 1], [0.9, 2, 1.2], [0.95, -2, 0.8], [1.05, 3, 1.3], [0.85, -3, 1]].map(([speed, pitchShift, pitchRange]) =>
    ({ id: `de${sp}-s${speed}-p${pitchShift}`, lang: "de", url: "/tts/voca.mjs?v=kws", speaker: sp, opt: { speed, pitchShift, pitchRange } }))),
  { id: "en", lang: "x", url: "/tts/en.mjs?v=kws&de=0", speaker: 0 },
  { id: "tr", lang: "x", url: "/tts/vits.mjs?v=kws&lang=tr&de=0", speaker: 0 },
  { id: "pl", lang: "x", url: "/tts/vits.mjs?v=kws&lang=pl&de=0", speaker: 0 },
  { id: "hr", lang: "x", url: "/tts/vits.mjs?v=kws&lang=hr&de=0", speaker: 0 },
];
const b = await launch(chromium, [Number(new URL(base).port)]);
const ctx = await b.newContext();
await ctx.route("**/__kws.html", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>kws</title>" }));
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("  pageerror", String(e).slice(0, 200)));
await page.goto(`${base}/__kws.html`);
await page.evaluate(() => {
  const engines = {};
  window.say = async (url, speaker, text, opt) => {
    engines[url] ??= import(url).then((m) => m.load());
    const e = await engines[url], { audio, rate } = await e.synthesize(text, speaker, opt || undefined);
    // 16 kHz: each output sample the mean of the input samples it covers (as the page's microphone path does)
    const f = Float32Array.from(audio), ratio = rate / 16000, n = Math.floor(f.length / ratio), o = new Int16Array(n);
    for (let i = 0; i < n; i++) { let s = 0; const a = Math.floor(i * ratio), z = Math.max(a + 1, Math.floor((i + 1) * ratio)); for (let k = a; k < z; k++) s += f[k]; o[i] = Math.max(-32768, Math.min(32767, Math.round((s / (z - a)) * 32767))); }
    const u8 = new Uint8Array(o.buffer); let str = ""; for (let i = 0; i < u8.length; i += 0x8000) str += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(str);
  };
});
function wav(file, pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, pcm]));
}
const list = [];
let n = 0;
for (const v of VOICES) {
  const sets = [["pos", POS[v.lang]], ["neg", [...NEAR[v.lang], ...TALK[v.lang]]]];
  for (const [kind, texts] of sets) for (let i = 0; i < texts.length; i++) {
    const file = `${kind}/${v.id}-${String(i).padStart(2, "0")}.wav`;
    try {
      const b64 = await page.evaluate(([u, s, t, o]) => window.say(u, s, t, o), [v.url, v.speaker, texts[i], v.opt || null]);
      wav(`${out}/${file}`, Buffer.from(b64, "base64"));
      list.push({ file, voice: v.id, text: texts[i], kind }); n++;
    } catch (err) { console.log("  failed", v.id, texts[i], String(err).slice(0, 120)); }
  }
  console.log(v.id, n);
}
fs.writeFileSync(`${out}/list.json`, JSON.stringify(list, null, 1));
await b.close();
console.log(`${n} clips in ${out}`);
