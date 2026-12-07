// The English voice: tiny-voca-english by oddadmix (huggingface.co/oddadmix/tiny-voca-english, Apache-2.0), eight
// voices trained from scratch on the architecture and training code of tiny-voca by n4ze3m (github.com/n4ze3m/tiny-voca,
// Apache-2.0), run by tiny-voca's plain JavaScript form, with its phonemizer dizione (Apache-2.0, dictionary from
// CMUdict). One GGUF file of 8 MB holds the model and the phonemizer tables (made by scripts/voice_gguf.mjs); no ONNX
// Runtime. Same shape as voca.mjs: load(), then synthesize(text).
const BASE = new URL('./en/', import.meta.url).href;
const FILE = 'tiny-voca-english.gguf';
// ?de=0 (outside Austria): no German voice for the names, the whole sentence in English; the rest of the query is
// the files' version, so it stays out of their addresses
const ARGS = new URL(import.meta.url).searchParams, NOMIX = ARGS.get('de') === '0';
ARGS.delete('de');
const Q = ARGS.size ? '?' + ARGS : '';
// a little slower than the voices' own pace: announcements are heard while driving or riding, often with noise around
const SPEED = 0.88;   // this file's ?v= (content version): /tts/ files are kept a year, so updates need new addresses
// The voices app.js asks for, by the names of tiny-voca's two voices (F2 for the directions, M2 for the flight deck;
// a page still cached asks for them too): the voice of tiny-voca-english that says it now, `pace` to keep what it says
// as long as the old voice said it (the new voices speak more slowly), and `gain` to the old voice's loudness (the new
// voices differ: their peaks lie between 0.3 and 0.9). Measured on 155 announcements (docs/voices.md).
// a000 (assistant, female) and nm2 (news, male): the clearest of its voices in the tests there
// The other six, picked in the settings (app.js VOICE_PICK), the same way: pace and gain measured on ten announcements
// against a000 for the female voices and nm2 for the male ones (docs/voices.md). `male`: the German names in their
// sentences are said by the German male voice
const OWN = {
  a000: { pace: 1.12, gain: 0.63 }, am6: { pace: 1.22, gain: 1.4, male: true }, nf2: { pace: 1.13, gain: 2.2 }, nm2: { pace: 1.25, gain: 0.79, male: true },
  sf1: { pace: 1.52, gain: 1.01 }, sm3: { pace: 1.31, gain: 0.45, male: true }, pf4: { pace: 1.18, gain: 0.42 }, pm2: { pace: 1.18, gain: 1.06, male: true },
};
const VOICES = { F2: { voice: 'a000', ...OWN.a000 }, M2: { voice: 'nm2', ...OWN.nm2 } };
for (const v in OWN) VOICES[v] = { voice: v, ...OWN[v] };
const voiceOf = (name) => VOICES[name] || { voice: name, pace: 1, gain: 1 };
const louder = (audio, gain) => { if (gain !== 1) for (let i = 0; i < audio.length; i++) audio[i] *= gain; return audio; };

export async function load() {
  const [{ readGGUF, TinyVoca, useWasm }, { fromGGUF }, bytes, mix] = await Promise.all([
    import(BASE + 'tiny-voca.js' + Q), import(BASE + 'dizione/engine.js' + Q),
    fetch(BASE + FILE + Q).then((r) => { if (!r.ok) throw new Error('voice ' + r.status); return r.arrayBuffer(); }),
    import(TTS + 'mix.mjs' + Q),
  ]);
  const file = readGGUF(bytes), voca = new TinyVoca(file), phonemizer = await fromGGUF(file);
  await useWasm(BASE + 'matmul.wasm' + Q);
  const isEnglish = (w) => phonemizer.isWord(w);
  // the German voice says the German names (mix.mjs, loaded alongside; without it the names get the mapped sounds below)
  const german = NOMIX ? { de: null, loading: Promise.resolve() } : mix.germanVoice(Q);
  // (made at the old loudness before mix.mjs trims and keeps a piece: its silence floor is absolute)
  const say = (ids, stress, { voice = 'F2', speed = 1, pitchShift = 0, pitchRange = 1 }) => {
    const v = voiceOf(voice);
    return louder(voca.synthesize(ids, stress, { voice: v.voice, speed: speed * v.pace, pitchShift, pitchRange }).audio, v.gain);
  };
  const english = async (text, voice = 'F2', rate = 1) => {
    const { ids, stress } = phonemizer.phonemize(NOMIX ? text : await germanNames(text, isEnglish));
    return say(ids, stress, { voice, speed: SPEED * rate });
  };
  // the voice counts as ready ("Voice loading" until then) once the German voice is there too, or after 20 s without it
  await mix.waitFor(german.loading, 20000);
  return {
    rate: 24000,
    ready: german.loading,
    // F2: the female voice, like the German one. `pick` (the settings: { voice, rate }) another of the eight voices
    // and a slower or faster pace, for the announcements with their German names as before
    async synthesize(text, speaker, pick = null) {
      // a voice of its own for plain English words (the flight deck's callouts in flying along: { voice: 'M2', pitchShift,
      // speed, pitchRange }): no German names, no mix, as asked
      if (speaker && typeof speaker === 'object') {
        const { ids, stress } = phonemizer.phonemize(text);
        const audio = say(ids, stress, { voice: speaker.voice || 'M2', speed: speaker.speed || 1, pitchShift: speaker.pitchShift || 0, pitchRange: speaker.pitchRange ?? 1 });
        return { audio: mix.limit(audio), rate: 24000 };
      }
      // still loading after all (slow connection): a sentence with a German name waits a little more for it
      if (!NOMIX && !german.de && germanWords(text, isEnglish).length) await mix.waitFor(german.loading, 8000);
      const parts = german.de ? germanSpans(text, isEnglish) : null;
      const voice = VOICES[pick?.voice] ? pick.voice : 'F2', rate = pick?.rate > 0 ? pick.rate : 1;
      // (the voice and the pace in the memory's keys: the same sentence in another voice is another piece)
      const tag = voice === 'F2' && rate === 1 ? 'en' : `en/${voice}/${rate}`, own = (t) => english(t, voice, rate);
      let audio;
      if (!parts || parts.length === 1 && !parts[0].de) { audio = mix.remembered(tag + ':all:' + text); if (!audio) mix.remember(tag + ':all:' + text, audio = await own(text)); }
      else audio = await mix.mixed(parts, { rate: 24000, local: own, de: german.de, tag, deSpeaker: VOICES[voice].male ? 1 : 0, deRate: rate });
      return { audio: mix.limit(audio), rate: 24000 };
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
async function germanSounds(w) {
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
  const sounds = await Promise.all(found.map(([, w]) => germanSounds(w)));
  let out = '', at = 0;
  found.forEach(([index, w], k) => {
    const phones = sounds[k] ? englishSounds(sounds[k]) : [];
    if (!phones.length) return;
    out += text.slice(at, index) + ' {' + phones.map(([ph, st]) => (st === 1 ? 'ˈ' : st === 2 ? 'ˌ' : '') + ph).join(' ') + '} ';
    at = index + w.length;
  });
  return (out + text.slice(at)).replace(/\}\s*-\s*\{/g, '} {');
}
