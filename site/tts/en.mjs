// The English voice: tiny-voca by n4ze3m (github.com/n4ze3m/tiny-voca, Apache-2.0) in its plain JavaScript form, with
// its phonemizer dizione (Apache-2.0, dictionary from CMUdict). One GGUF file of 8 MB holds the model and the
// phonemizer tables; no ONNX Runtime and no WebAssembly. Same shape as voca.mjs: load(), then synthesize(text).
const BASE = new URL('./en/', import.meta.url).href;
const Q = new URL(import.meta.url).search;   // this file's ?v= (content version): /tts/ files are kept a year, so updates need new addresses

export async function load() {
  const [{ readGGUF, TinyVoca }, { fromGGUF }, bytes] = await Promise.all([
    import(BASE + 'tiny-voca.js' + Q), import(BASE + 'dizione/engine.js' + Q),
    fetch(BASE + 'tiny-voca-en.gguf' + Q).then((r) => { if (!r.ok) throw new Error('voice ' + r.status); return r.arrayBuffer(); }),
  ]);
  const file = readGGUF(bytes), voca = new TinyVoca(file), phonemizer = await fromGGUF(file);
  return {
    rate: 24000,
    // F2: the female voice, like the German one
    async synthesize(text) {
      const { ids, stress } = phonemizer.phonemize(await germanNames(text, (w) => phonemizer.isWord(w)));
      const { audio } = voca.synthesize(ids, stress, { voice: 'F2' });
      let peak = 0; for (const s of audio) peak = Math.max(peak, Math.abs(s));
      if (peak > 0.99) for (let i = 0; i < audio.length; i++) audio[i] *= 0.99 / peak;
      return { audio, rate: 24000 };
    },
  };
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
async function germanNames(text, isEnglish) {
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
