// The English voice: tiny-voca by n4ze3m (github.com/n4ze3m/tiny-voca, Apache-2.0) in its plain JavaScript form, with
// its phonemizer dizione (Apache-2.0, dictionary from CMUdict). One GGUF file of 8 MB holds the model and the
// phonemizer tables; no ONNX Runtime and no WebAssembly. Same shape as voca.mjs: load(), then synthesize(text).
const BASE = new URL('./en/', import.meta.url).href;
const Q = new URL(import.meta.url).search;
// a little slower than the voices' own pace: announcements are heard while driving or riding, often with noise around
const SPEED = 0.88;   // this file's ?v= (content version): /tts/ files are kept a year, so updates need new addresses

export async function load() {
  const [{ readGGUF, TinyVoca, useWasm }, { fromGGUF }, bytes] = await Promise.all([
    import(BASE + 'tiny-voca.js' + Q), import(BASE + 'dizione/engine.js' + Q),
    fetch(BASE + 'tiny-voca-en.gguf' + Q).then((r) => { if (!r.ok) throw new Error('voice ' + r.status); return r.arrayBuffer(); }),
  ]);
  const file = readGGUF(bytes), voca = new TinyVoca(file), phonemizer = await fromGGUF(file);
  await useWasm(BASE + 'matmul.wasm' + Q);
  const isEnglish = (w) => phonemizer.isWord(w);
  // the German voice says the German names (loaded alongside; without it the names get the mapped sounds below)
  let de = null;
  const deLoading = import(TTS + 'voca.mjs' + Q).then((m) => m.load()).then((v) => { de = v; }).catch((err) => console.warn('german voice', err));
  const english = async (text) => {
    const { ids, stress } = phonemizer.phonemize(await germanNames(text, isEnglish));
    return voca.synthesize(ids, stress, { voice: 'F2', speed: SPEED }).audio;
  };
  // the voice counts as ready ("Voice loading" until then) once the German voice is there too, or after 20 s without it
  await Promise.race([deLoading, new Promise((r) => setTimeout(r, 20000))]);
  return {
    rate: 24000,
    ready: deLoading,
    // F2: the female voice, like the German one
    async synthesize(text) {
      let audio;
      // still loading after all (slow connection): a sentence with a German name waits a little more for it
      if (!de && germanWords(text, isEnglish).length) await Promise.race([deLoading, new Promise((r) => setTimeout(r, 8000))]);
      const parts = de ? germanSpans(text, isEnglish) : null;
      if (!parts || parts.length === 1 && !parts[0].de) { audio = remembered('all:' + text); if (!audio) remember('all:' + text, audio = await english(text)); }
      else {
        const pieces = [];
        for (const part of parts) {
          if (!/[\p{L}\p{N}]/u.test(part.text)) continue;
          // the same piece again ("Next stop:", a stop's name) comes from memory: only what is new is made
          const key = (part.de ? 'de:' : 'en:') + part.text.trim();
          let a = remembered(key);
          if (!a) { a = trim(part.de ? (await de.synthesize(part.text, 0, { speed: SPEED })).audio : await english(part.text)); remember(key, a); }
          pieces.push({ a, de: part.de });
        }
        // the German voice is a little louder: both at the loudness of the English parts
        const rms = (a) => Math.sqrt(a.reduce((t, x) => t + x * x, 0) / Math.max(1, a.length));
        const en = pieces.filter((x) => !x.de), target = en.length ? en.reduce((t, x) => t + rms(x.a), 0) / en.length : 0;
        // a short breath before a German name (a quarter of a second), a shorter one after it
        const before = new Float32Array(24000 * 0.25), after = new Float32Array(24000 * 0.14), out = [];
        pieces.forEach((x, k) => {
          const g = target && x.de ? target / (rms(x.a) || 1) : 1;
          if (k) out.push(x.de ? before : after);
          out.push(g === 1 ? x.a : Float32Array.from(x.a, (v) => v * g));
        });
        audio = new Float32Array(out.reduce((t, a) => t + a.length, 0));
        let at = 0; for (const a of out) { audio.set(a, at); at += a.length; }
      }
      let peak = 0; for (const s of audio) peak = Math.max(peak, Math.abs(s));
      if (peak > 0.99) for (let i = 0; i < audio.length; i++) audio[i] *= 0.99 / peak;
      return { audio, rate: 24000 };
    },
  };
}

// the last 60 pieces made, newest last
const memory = new Map();
function remembered(key) { const a = memory.get(key); if (a) { memory.delete(key); memory.set(key, a); } return a; }
function remember(key, a) { memory.set(key, a); if (memory.size > 60) memory.delete(memory.keys().next().value); }

// silence at both ends cut to 30 ms, so the pieces of one sentence follow each other closely
function trim(a, floor = 0.012) {
  let i = 0, j = a.length - 1;
  while (i < j && Math.abs(a[i]) < floor) i++;
  while (j > i && Math.abs(a[j]) < floor) j--;
  const pad = 720;
  return a.subarray(Math.max(0, i - pad), Math.min(a.length, j + pad));
}

// ------------------------------------------------------------------ German names in English sentences
// Stops, streets and places are German ("Next stop: Stephansplatz"). The English dictionary does not know them and
// its letter model reads them as English. The German voice's lexicon (eSpeak NG, made at build time, the same shards
// voca.mjs fetches) has every stop, street and place name of the map: those words are said with its sounds instead,
// mapped to the nearest sounds of this English voice, and handed to the phonemizer inline ({ˈ...}).
const TTS = new URL('./', import.meta.url).href;
const fnv = (w) => { let h = 0x811c9dc5; for (const c of w) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const shards = new Map();
const shard = (n) => shards.get(n) ?? shards.set(n, fetch(TTS + `lex/${n}.json` + Q).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))).get(n);
async function german(w) {
  const hit = (await shard(fnv(w) % 256))[w];
  if (hit) return hit;
  const lower = w.toLowerCase();
  return lower !== w ? (await shard(fnv(lower) % 256))[lower] : undefined;
}
// English words the German lexicon spells the German way (the German voice says "Äpp"): never taken from it
const LOAN = new Set(['app', 'apps', 'browser', 'iphone', 'ipad', 'ios', 'safari', 'android']);
// the German sounds as this voice's sounds (symbols.js); what an English mouth makes of them
const SOUND = {
  a: ['ɑː'], 'aː': ['ɑː'], 'ɑ': ['ɑː'], 'ɑː': ['ɑː'], 'ɑ̃': ['ɑː'], 'ɐ': ['ɐ'], 'ɜ': ['ɐ'], 'ɜː': ['ɜː'], e: ['eɪ'], 'eː': ['eɪ'],
  'ɛ': ['ɛ'], 'ɛː': ['ɛ'], 'ɛɪ': ['eɪ'], 'eɪ': ['eɪ'], 'eə': ['ɛɹ'], 'ə': ['ə'], i: ['iː'], 'iː': ['iː'], 'ɪ': ['ɪ'], 'iə': ['iə'],
  o: ['oʊ'], 'oː': ['oʊ'], 'əʊ': ['oʊ'], 'ɔ': ['ɔ'], 'ɔː': ['ɔː'], 'ɔ̃': ['ɔ'], 'ɒ': ['ɑː'], 'ʌ': ['ʌ'], u: ['uː'], 'uː': ['uː'], 'ʊ': ['ʊ'],
  'ʊɐ': ['ʊ', 'ɐ'], y: ['uː'], 'yː': ['uː'], 'ʏ': ['ʊ'], 'ø': ['ɜː'], 'øː': ['ɜː'], 'œ': ['ɜː'], 'ɯ': ['uː'], 'aɪ': ['aɪ'], 'aʊ': ['aʊ'],
  'ɔø': ['ɔɪ'], 'ɔʏ': ['ɔɪ'], 'ɔɪ': ['ɔɪ'], 'aɪə': ['aɪə'], 'əl': ['əl'],
  p: ['p'], b: ['b'], t: ['t'], d: ['d'], k: ['k'], g: ['ɡ'], 'ɡ': ['ɡ'], q: ['k'], f: ['f'], v: ['v'], w: ['w'], s: ['s'], z: ['z'],
  'ʃ': ['ʃ'], 'ʒ': ['ʒ'], h: ['h'], m: ['m'], n: ['n'], 'ŋ': ['ŋ'], l: ['l'], 'ɫ': ['l'], j: ['j'], 'ɲʲ': ['n', 'j'],
  r: ['ɹ'], 'ɾ': ['ɹ'], 'ʁ': ['ɹ'], 'ɹ': ['ɹ'], ts: ['t', 's'], pf: ['p', 'f'], ph: ['f'], 'tʃ': ['tʃ'], 'dʒ': ['dʒ'], 'tɕ': ['tʃ'], 'ɕ': ['ʃ'],
  x: ['k'], 'ç': ['ʃ'], 'ð': ['ð'], 'θ': ['θ'],
};
const VOWELS = new Set(['ɪɹ', 'ɑːɹ', 'ɔːɹ', 'ʊɹ', 'ɑː', 'ɐ', 'ɜː', 'eɪ', 'ɛ', 'ɛɹ', 'ə', 'iː', 'ɪ', 'iə', 'oʊ', 'ɔ', 'ɔː', 'ʌ', 'uː', 'ʊ', 'aɪ', 'aʊ', 'ɔɪ', 'aɪə', 'əl']);
export function englishSounds(espeak) {
  const out = [];
  for (const unit of espeak.replace(/\([a-z]+\)/g, '').split(/[_ ]+/)) {
    if (!unit) continue;
    const mark = unit[0] === 'ˈ' ? 1 : unit[0] === 'ˌ' ? 2 : 0, base = mark ? unit.slice(1) : unit;
    const phones = SOUND[base] ?? [...base].flatMap((c) => SOUND[c] ?? []);
    phones.forEach((ph, k) => out.push([ph, mark && VOWELS.has(ph) && k === phones.findIndex((x) => VOWELS.has(x)) ? mark : 0]));
  }
  // r after a vowel and before a consonant or at the end: this voice's own r-coloured vowels (Prater*stern*, *Ring*), as
  // an English mouth says them
  const RHOTIC = { 'ɛ': 'ɛɹ', 'eɪ': 'ɛɹ', 'ɪ': 'ɪɹ', 'iː': 'ɪɹ', 'ɑː': 'ɑːɹ', 'ɔ': 'ɔːɹ', 'ɔː': 'ɔːɹ', 'oʊ': 'ɔːɹ', 'ʊ': 'ʊɹ', 'uː': 'ʊɹ' };
  for (let k = out.length - 2; k >= 0; k--) {
    const next = out[k + 2]?.[0];
    if (out[k + 1][0] === 'ɹ' && RHOTIC[out[k][0]] && (!next || !VOWELS.has(next))) { out[k][0] = RHOTIC[out[k][0]]; out.splice(k + 1, 1); }
  }
  // German -er after a vowel and before a consonant reads "ɐ ɹ" as an English mouth would say it: one ɐ
  for (let k = out.length - 1; k > 0; k--) if (out[k][0] === 'ɹ' && out[k - 1][0] === 'ɐ') out.splice(k, 1);
  if (!out.some(([ph, st]) => st === 1)) { const first = out.find(([ph]) => VOWELS.has(ph)); if (first) first[1] = 1; }
  return out;
}
const WORD = /(?<![\p{L}\p{N}{'’])\p{L}+(?![\p{L}\p{N}'’])/gu;
function germanWords(text, isEnglish) {
  const found = [];
  for (const m of text.matchAll(WORD)) {
    const w = m[0], lower = w.toLowerCase();
    if (w.length < 3 || LOAN.has(lower) || w === w.toUpperCase()) continue;
    const umlaut = /[äöüß]/i.test(w), capital = w[0] !== lower[0];
    if (!umlaut && !capital) continue;
    const first = !text.slice(0, m.index).trim() || /[.!?:]\s*$/.test(text.slice(0, m.index));
    if (!umlaut && isEnglish(lower) && (first || !capital)) continue;
    found.push([m.index, w]);
  }
  return found;
}
// the text in pieces: German names (runs of German words joined by spaces or hyphens) and the English around them
function germanSpans(text, isEnglish) {
  const found = germanWords(text, isEnglish), parts = [];
  let at = 0;
  for (let k = 0; k < found.length; k++) {
    const start = found[k][0];
    let end = start + found[k][1].length;
    while (k + 1 < found.length && /^[\s-]+$/.test(text.slice(end, found[k + 1][0]))) { k++; end = found[k][0] + found[k][1].length; }
    if (start > at) parts.push({ text: text.slice(at, start), de: false });
    // a comma after the name is said with it: the voice keeps the sentence open instead of ending it
    const comma = text[end] === ',' ? 1 : 0;
    parts.push({ text: text.slice(start, end + comma), de: true });
    at = end + comma;
  }
  if (at < text.length) parts.push({ text: text.slice(at), de: false });
  return parts;
}
async function germanNames(text, isEnglish) {
  const found = germanWords(text, isEnglish);
  if (!found.length) return text;
  const sounds = await Promise.all(found.map(([, w]) => german(w)));
  let out = '', at = 0;
  found.forEach(([index, w], k) => {
    const phones = sounds[k] ? englishSounds(sounds[k]) : [];
    if (!phones.length) return;
    out += text.slice(at, index) + ' {' + phones.map(([ph, st]) => (st === 1 ? 'ˈ' : st === 2 ? 'ˌ' : '') + ph).join(' ') + '} ';
    at = index + w.length;
  });
  return (out + text.slice(at)).replace(/\}\s*-\s*\{/g, '} {');
}
