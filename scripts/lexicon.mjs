// Phonemes for every word the map may say, worked out once at build time with the same eSpeak NG build and flags
// tiny-voca-de was trained with, so the browser needs no eSpeak (18 MB) at all. Written as 256 shards that the
// page loads only for the words of the current announcement: site/tts/lex/<n>.json  { word: "espeak output" }.
//
// usage: TINY_VOCA=<tiny-voca-de>/node/tiny-voca-de.mjs ESPEAK_NG_JS=<espeak-ng>/dist/espeak-ng.js node scripts/lexicon.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const VOCA = process.env.TINY_VOCA, ESPEAK = process.env.ESPEAK_NG_JS;
if (!VOCA || !ESPEAK) { console.error("set TINY_VOCA and ESPEAK_NG_JS (see usage at the top)"); process.exit(1); }
const { normalizeDe, normalizeText, chunks, cardinal, ordinal } = await import(VOCA);
const ESpeakNG = (await import(ESPEAK)).default;
const FLAGS = ["--phonout", "out", "--sep=_", "-q", "-b", "1", "--ipa", "-v", "de", "-f", "in.txt"];

async function espeak(text) {
  try {
    const m = await ESpeakNG({ preRun: [(x) => x.FS.writeFile("in.txt", text + "\n")], arguments: FLAGS, print: () => {}, printErr: () => {} });
    return m.FS.readFile("out", { encoding: "utf8" }).trim().replaceAll("??", "ʊɐ");
  } catch { return ""; } // a word eSpeak cannot take; the page's own letter rules will cover it
}

// 1. everything the map may say: fixed phrases, numbers, and every name in the data
const texts = [];
const say = ["Los geht's", "Ziel erreicht", "Du hast dein Ziel erreicht.", "Route gestartet.", "Route wird neu berechnet.", "bis zum Ziel",
  "Jetzt", "In", "Metern", "Kilometern", "Stunde", "Minuten", "Minute", "links", "rechts", "leicht", "scharf", "geradeaus", "wenden", "Wenden",
  "abbiegen", "halten", "Im Kreisverkehr", "Ausfahrt", "An der Gabelung", "Am Ende der Straße", "Einfädeln", "Auffahrt nehmen", "Weiter", "in",
  "Links", "Rechts", "Leicht", "Scharf", "danach", "weiter", "Kreisverkehr", "Gabelung", "nehmen", "Straße", "Gasse", "Platz", "Weg",
  // riding along (the announcements as on board) and the cameras on the way
  "Nächste Haltestelle", "Endstation.", "Bitte alle aussteigen.", "Umsteigen zur", "Umsteigen zu den Linien", "und", "Richtung",
  "Ab hier bitte absteigen und schieben.", "Abschnittskontrolle", "Ende der Abschnittskontrolle.", "Rotlichtkamera", "Radarbox",
  "erlaubt sind", "auf", "Kilometern"];
texts.push(...say);
// the U-Bahn lines as said in "Umsteigen zur U2" or "zu den Linien U1 und U3"
for (const l of ["U1", "U2", "U3", "U4", "U5", "U6"]) texts.push(`Umsteigen zur ${l}.`, `Linien ${l} und ${l}.`);
for (let n = 0; n <= 999; n++) texts.push(cardinal(n));
for (let n = 1; n <= 12; n++) texts.push(ordinal(n, "te"), ordinal(n, "ten"));
for (let n = 1; n <= 30; n += 0.1) texts.push(String(Math.round(n * 10) / 10).replace(".", ","));
const data = path.join(ROOT, "site", "data");
for (const slug of fs.readdirSync(data)) {
  const dir = path.join(data, slug);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of ["pois.json", "details.json", "districts.json"]) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) continue;
    const j = JSON.parse(fs.readFileSync(p, "utf8"));
    if (f === "pois.json") for (const pt of j.pts) pt[3] && texts.push(pt[3]);
    if (f === "details.json") for (const d of j) d[1] && texts.push(d[1].split(",")[0]);
    if (f === "districts.json") for (const ft of j.features) texts.push(ft.properties.name);
  }
}
// every stop of the timetables (the announcements say them all)
for (const slug of fs.readdirSync(data)) {
  for (const f of ["transit2.json", "transit.json"]) {
    const p = path.join(data, slug, f);
    if (!fs.existsSync(p)) continue;
    for (const st of JSON.parse(fs.readFileSync(p, "utf8")).stops || []) st[0] && texts.push(st[0], `Nächste Haltestelle: ${st[0]}.`);
    break;
  }
}
// all Austria: the places' names per cell (c/), their details (d/, the address second) in files of their own
const at = path.join(data, "at", "c"), atd = path.join(data, "at", "d");
if (fs.existsSync(at)) for (const f of fs.readdirSync(at)) {
  const j = JSON.parse(fs.readFileSync(path.join(at, f), "utf8"));
  for (const p of j.p || []) p[3] && texts.push(p[3]);
  for (const d of j.d || []) d[1] && texts.push(d[1].split(",")[0]);
}
if (fs.existsSync(atd)) for (const f of fs.readdirSync(atd)) {
  const j = JSON.parse(fs.readFileSync(path.join(atd, f), "utf8"));
  for (const d of Array.isArray(j) ? j : []) d?.[1] && texts.push(String(d[1]).split(",")[0]);
}
// street names of the routable city networks
for (const slug of fs.readdirSync(path.join(ROOT, "data"))) {
  const p = path.join(ROOT, "data", slug, "roads.osm.json");
  if (!fs.existsSync(p)) continue;
  for (const e of JSON.parse(fs.readFileSync(p, "utf8")).elements) e.tags?.name && texts.push(e.tags.name);
}

// every German text of the interface (the keys of the translations are the German originals) and the spoken lines of
// the explainer videos (scripts/lexicon-extra.txt, one text per line): the voice says words beyond place names too
const src = path.join(ROOT, "scripts", "i18n", "source.json");
if (fs.existsSync(src)) { const j = JSON.parse(fs.readFileSync(src, "utf8")); texts.push(...Object.keys(j.ui || {}), ...Object.keys(j.cats || {})); }
const extra = path.join(ROOT, "scripts", "lexicon-extra.txt");
if (fs.existsSync(extra)) texts.push(...fs.readFileSync(extra, "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#")));
// the places flown to, as the cabin's announcements name them in German (site/cabin.mjs placeWords; the airports of
// relay/airports.json and relay/world-airports.json)
{
  const { placeWords } = await import(path.join(ROOT, "site", "cabin.mjs"));
  for (const f of ["airports.json", "world-airports.json"]) {
    const p = path.join(ROOT, "relay", f);
    if (fs.existsSync(p)) for (const a of JSON.parse(fs.readFileSync(p, "utf8"))) { const c = Array.isArray(a) ? a[3] : a.city; if (c) texts.push(placeWords(c, "de")); }
  }
}

// 2. the words, cut exactly as the page cuts them (normalise, chunks, whitespace)
const words = new Set();
for (const t of texts) {
  for (const [isPunct, piece] of chunks(normalizeText(normalizeDe(t)))) if (!isPunct) for (const w of piece.split(/\s+/)) w && words.add(w);
}
console.log(texts.length, "texts,", words.size, "words");

// 3. eSpeak in batches: "word.\n" per entry gives one output line per word (with --fix-only: the words already on
// disk, only step 3b run again)
// (--add: the words on disk are kept, only the words not there yet go through eSpeak)
const FIX_ONLY = process.argv.includes("--fix-only"), ADD = process.argv.includes("--add");
const lex = new Map();
if (FIX_ONLY || ADD) for (const f of fs.readdirSync(path.join(ROOT, "site", "tts", "lex"))) for (const [w, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, "site", "tts", "lex", f), "utf8")))) lex.set(w, v);
const list = FIX_ONLY ? [] : ADD ? [...words].filter((w) => !lex.has(w)) : [...words];
if (ADD) console.log(list.length, "new words");
const BATCH = 500;
for (let i = 0; i < list.length; i += BATCH) {
  const part = list.slice(i, i + BATCH);
  const lines = (await espeak(part.map((w) => w + ".").join("\n"))).split("\n").map((l) => l.trim());
  if (lines.length === part.length) part.forEach((w, k) => lines[k] && lex.set(w, lines[k]));
  else for (const w of part) { const v = await espeak(w); if (v) lex.set(w, v); } // a word that broke the line count
  if ((i / BATCH) % 10 === 0) process.stdout.write(`\r${Math.min(i + BATCH, list.length)} / ${list.length}`);
}
// small words carry no stress inside a sentence: take them from context, as eSpeak would say them there
for (const w of ["in", "In", "an", "auf", "die", "der", "das", "den", "dem", "nach", "zum", "zur", "bis", "und", "dein"]) {
  const ctx = (await espeak(`geh ${w} Wien`)).split(/\s+/);
  if (ctx.length === 3) lex.set(w, ctx[1]);
}

// 3b. compound names whose second part begins with st or sp (Bahn-straße, Rauhen-stein-gasse, Taub-stummen-gasse):
// eSpeak does not know the compound and says s-t there. Said as two words and joined, the second part gets its
// sch (ʃt, ʃp), its stress made the secondary one. Only after a first part of four letters or more (Kristall stays;
// Restaurant and Erlebnis-turm are not on the list and keep s-t)
const TAIL = /^(.{4,}?)(straße|strasse|steig|stein|stern|stadt|stätte|stift|steg|stiege|stadion|stadl|spital|spitz|sport|stube|stumm|stall|stock|stand|stamm|strand|stelle|station|staub|stange|stoff|stück|stunde|stufe)/i;
const fix = [];
for (const [w, ipa] of lex) { const m = w.match(TAIL); if (m && !/ʃ_[tp]/.test(ipa)) fix.push([w, m[1], w.slice(m[1].length)]); }
let fixed = 0;
for (let i = 0; i < fix.length; i += BATCH) {
  const part = fix.slice(i, i + BATCH);
  const lines = (await espeak(part.map(([, a, b]) => `${a} ${b}.`).join("\n"))).split("\n").map((l) => l.trim());
  if (lines.length !== part.length) continue;
  part.forEach(([w], k) => {
    const two = lines[k].split(/\s+/);
    if (two.length !== 2 || !/^ʃ_[tp]/.test(two[1])) return;
    lex.set(w, two[0] + "_" + two[1].replace("ˈ", "ˌ")); fixed++;
  });
}
console.log(`\n${fixed} of ${fix.length} compounds said with sch`);

// 3c. loanwords eSpeak says wrong (App as "ap", Browser with an English r the voice does not have): set by hand
const fixFile = path.join(ROOT, "scripts", "lexicon-fix.json");
if (fs.existsSync(fixFile)) for (const [w, ipa] of Object.entries(JSON.parse(fs.readFileSync(fixFile, "utf8")))) if (w !== "_") lex.set(w, ipa);

// 4. shards by a small hash of the word, so the page fetches only what it needs
const fnv = (s) => { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const shards = Array.from({ length: 256 }, () => ({}));
for (const [w, ipa] of lex) shards[fnv(w) % 256][w] = ipa;
const outDir = path.join(ROOT, "site", "tts", "lex");
fs.mkdirSync(outDir, { recursive: true });
let bytes = 0;
shards.forEach((s, i) => { const t = JSON.stringify(s); bytes += t.length; fs.writeFileSync(path.join(outDir, `${i}.json`), t); });
console.log(`\n${lex.size} words in 256 shards, ${Math.round(bytes / 1024)} KB in all`);
