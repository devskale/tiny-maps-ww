// tiny-voca-de in the browser (github.com/marselnenaj/tiny-voca-de, Apache-2.0): a port of node/tiny-voca-de.mjs
// with fetch instead of the file system and raw samples instead of WAV. Phonemes come from a lexicon made at build
// time with eSpeak NG (not shipped to the browser) plus German letter rules; ONNX Runtime Web (MIT) runs the model.

const BASE = new URL('./', import.meta.url).href;
const Q = new URL(import.meta.url).search;   // this file's ?v= (content version), passed on so new files are fetched after an update
const ESPEAK_JS = BASE + 'espeak-ng.js';
const FLAGS = ['--phonout', 'out', '--sep=_', '-q', '-b', '1', '--ipa', '-v', 'de', '-f', 'in.txt'];
const SPECIALS = ['<pad>', '<bos>', '<eos>', '<sp>', '<unk>'];
const PUNCTUATION = [',', '.', '?', '!', ';', ':', '"', "'", '(', ')', '—', '…'];
const PUNCT = new Set(PUNCTUATION);

// ------------------------------------------------------------------ normalisation (text_de.py)
const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf',
  'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
export function cardinal(n) {
  if (n < 0) return 'minus ' + cardinal(-n);
  if (n < 20) return ONES[n];
  if (n < 100) { const o = n % 10, t = Math.floor(n / 10); return (o ? (o === 1 ? 'ein' : ONES[o]) + 'und' : '') + TENS[t]; }
  if (n < 1000) { const h = Math.floor(n / 100), r = n % 100; return (h === 1 ? 'ein' : ONES[h]) + 'hundert' + (r ? cardinal(r) : ''); }
  if (n < 1e6) { const k = Math.floor(n / 1000), r = n % 1000; return (k === 1 ? 'ein' : cardinal(k)) + 'tausend' + (r ? cardinal(r) : ''); }
  if (n < 1e9) { const k = Math.floor(n / 1e6), r = n % 1e6; return (k === 1 ? 'eine Million' : cardinal(k) + ' Millionen') + (r ? ' ' + cardinal(r) : ''); }
  // longer runs of digits (a phone number, a code) are read digit by digit
  return [...String(n)].map((d) => ONES[+d]).join(' ');
}
export function ordinal(n, ending = 'ten') {
  const w = cardinal(n);
  const irregular = [['eins', 'ers'], ['drei', 'drit'], ['sieben', 'sieb'], ['acht', 'ach']];
  for (const [tail, stem] of irregular) if (n % 100 < 20 && w.endsWith(tail)) return w.slice(0, -tail.length) + stem + ending;
  if (n % 100 < 20 && n % 100 !== 0) return w + ending;
  return w + 's' + ending;
}
const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS = [...MONTH_NAMES, 'Jan', 'Feb', 'Mär', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Okt', 'Nov', 'Dez'];
const ABBREVIATIONS = [
  ['z. B.', 'zum Beispiel'], ['z.B.', 'zum Beispiel'], ['d. h.', 'das heißt'], ['d.h.', 'das heißt'],
  ['u. a.', 'unter anderem'], ['u.a.', 'unter anderem'], ['v. a.', 'vor allem'], ['v.a.', 'vor allem'],
  ['o. Ä.', 'oder Ähnliches'], ['o.Ä.', 'oder Ähnliches'], ['u. U.', 'unter Umständen'], ['u.U.', 'unter Umständen'],
  ['bzw.', 'beziehungsweise'], ['usw.', 'und so weiter'], ['etc.', 'et cetera'], ['ca.', 'circa'],
  ['evtl.', 'eventuell'], ['ggf.', 'gegebenenfalls'], ['inkl.', 'inklusive'], ['exkl.', 'exklusive'],
  ['zzgl.', 'zuzüglich'], ['vgl.', 'vergleiche'], ['Nr.', 'Nummer'], ['Str.', 'Straße'], ['Tel.', 'Telefon'],
  ['Dr.', 'Doktor'], ['Prof.', 'Professor'], ['Hr.', 'Herr'], ['Fr.', 'Frau'], ['St.', 'Sankt'],
  ['Mio.', 'Millionen'], ['Mrd.', 'Milliarden'], ['Tsd.', 'Tausend'], ['max.', 'maximal'], ['min.', 'minimal'],
  ['bspw.', 'beispielsweise'], ['sog.', 'sogenannte'], ['u.', 'und'],
];
const UNITS = { km: 'Kilometer', m: 'Meter', cm: 'Zentimeter', mm: 'Millimeter', kg: 'Kilogramm', g: 'Gramm', l: 'Liter',
  ml: 'Milliliter', h: 'Stunden', min: 'Minuten', s: 'Sekunden', ms: 'Millisekunden', px: 'Pixel', pt: 'Punkt', MB: 'Megabyte',
  GB: 'Gigabyte', KB: 'Kilobyte', TB: 'Terabyte', kHz: 'Kilohertz', Hz: 'Hertz', 'km/h': 'Kilometer pro Stunde' };
const SYMBOL_WORDS = [['%', ' Prozent'], ['€', ' Euro'], ['$', ' Dollar'], ['£', ' Pfund'], ['°C', ' Grad Celsius'], ['°', ' Grad'],
  ['&', ' und '], ['+', ' plus '], ['§', ' Paragraf '], ['#', ' Nummer '], ['@', ' at ']];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const W = '\\wÄÖÜäöüß';
// Python's \b is Unicode-aware; JS's is not, so word boundaries are spelled out with W.
const B = `(?<![${W}])`, E = `(?![${W}])`;
const ORDINAL_DATE = new RegExp(`${B}(\\d{1,2})\\.\\s?(${MONTHS.join('|')})${E}\\.?`, 'g');
const NUMERIC_DATE = new RegExp(`${B}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{2,4})?${E}`, 'g');
const TIME = new RegExp(`${B}(\\d{1,2}):(\\d{2})(\\s?Uhr)?${E}`, 'g');
const UNIT = new RegExp(`(\\d)\\s?(${Object.keys(UNITS).sort((a, b) => b.length - a.length).map(esc).join('|')})${E}`, 'g');
const DIGIT_GROUP = new RegExp(`${B}(\\d{1,3}(?:\\.\\d{3})+)${E}`, 'g');
// "3. Ausfahrt": a number with a full stop before a capitalised word is an ordinal
const ORDINAL = new RegExp(`${B}(\\d{1,3})\\.\\s(?=\\p{Lu})`, 'gu');
const DECIMAL = new RegExp(`${B}(\\d+),(\\d+)${E}`, 'g');
const month = (name) => MONTH_NAMES.find((m) => m.startsWith(name)) ?? name;

// infer.py finished(): text without a final mark gets a full stop, or the last word loses its ending
export const finished = (text) => (!text || /[.?!…]["')]*$/.test(text) ? text : text + '.');
export function normalizeDe(text) {
  for (const [s, l] of ABBREVIATIONS) text = text.replace(new RegExp(B + esc(s) + E, 'g'), l);
  text = text.replace(ORDINAL_DATE, (_, d, m) => `${ordinal(+d)} ${month(m)}`);
  text = text.replace(NUMERIC_DATE, (all, d, m, y) => (+d >= 1 && +d <= 31 && +m >= 1 && +m <= 12 ? `${ordinal(+d)} ${MONTH_NAMES[+m - 1]}${y ? ' ' + y : ''}` : all));
  text = text.replace(TIME, (all, h, m) => (+h > 24 || +m > 59 ? all : `${cardinal(+h)} Uhr` + (+m ? ` ${cardinal(+m)}` : '')));
  text = text.replace(DIGIT_GROUP, (_, g) => g.replaceAll('.', ''));
  text = text.replace(UNIT, (_, d, u) => `${d} ${UNITS[u]}`);
  for (const [s, w] of SYMBOL_WORDS) text = text.replaceAll(s, w);
  // every other number is spelled out: the lexicon and the letter rules only know letters, so digits would be dropped
  text = text.replace(ORDINAL, (_, n) => ordinal(+n, 'te') + ' ');
  text = text.replace(DECIMAL, (_, i, f) => `${cardinal(+i)} Komma ${[...f].map((d) => ONES[+d]).join(' ')}`);
  text = text.replace(/\d+/g, (n) => ` ${n.length > 1 && n[0] === '0' ? [...n].map((d) => ONES[+d]).join(' ') : cardinal(+n)} `);
  return finished(text.replace(/\s+/g, ' ').trim());
}

// ------------------------------------------------------------------ text.py
const QUOTES = { '‘': "'", '’': "'", '‚': "'", '‛': "'", '`': "'", '´': "'", '“': '"', '”': '"', '„': '"', '‟': '"', '«': '"', '»': '"',
  '–': '—', '―': '—', '[': '(', '{': '(', ']': ')', '}': ')' };
export function normalizeText(text) {
  text = [...text.normalize('NFKC')].map((c) => QUOTES[c] ?? c).join('');
  return text.replace(/\.{3,}/g, '…').replace(/-{2,}|\s-\s/g, '—').replace(/\s+/g, ' ').trim();
}
const isDigit = (c) => /^\p{Nd}$/u.test(c);
const isAlpha = (c) => /^\p{L}$/u.test(c);
const isAlnum = (c) => isDigit(c) || isAlpha(c);
const EN_ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'jr', 'sr', 'vs', 'etc']);
export function* chunks(text) {
  const chars = [...text];
  let start = 0;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (!PUNCT.has(c)) continue;
    const prev = i ? chars[i - 1] : '', next = i + 1 < chars.length ? chars[i + 1] : '';
    if (c === "'" && isAlnum(prev) && isAlnum(next)) continue;
    if ('.,:'.includes(c) && isDigit(prev) && isDigit(next)) continue;
    if (c === '.') {
      const word = /([A-Za-z]+)$/.exec(chars.slice(0, i).join(''));
      if (word && EN_ABBREVIATIONS.has(word[1].toLowerCase())) continue;
      if (isAlpha(prev) && isAlpha(next)) continue;
    }
    const piece = chars.slice(start, i).join('').trim();
    if (piece) yield [false, piece];
    yield [true, c];
    start = i + 1;
  }
  const rest = chars.slice(start).join('').trim();
  if (rest) yield [false, rest];
}
const LANGUAGE_TAG = /\((?:_?[a-z0-9]_?){2,3}(?:-(?:_?[a-z0-9]_?)+)*\)/g;
export function parseEspeak(output) {
  const words = [];
  for (const word of output.replace(LANGUAGE_TAG, '').split(/\s+/).filter(Boolean)) {
    const units = [];
    for (let unit of word.split('_')) {
      let stress = 0;
      for (const [mark, level] of [['ˈ', 1], ['ˌ', 2]]) if (unit.includes(mark)) { stress ||= level; unit = unit.replaceAll(mark, ''); }
      unit = [...unit].filter((c) => !/\p{Cf}/u.test(c) && c !== '(' && c !== ')').join('');
      if (unit) units.push([unit, stress]);
    }
    if (units.length) words.push(units);
  }
  return words;
}

// ------------------------------------------------------------------ phonemes without eSpeak
// Words come from a lexicon made at build time with the same eSpeak NG build (scripts/lexicon.mjs in the map repo),
// fetched in small shards. A word the lexicon does not have goes through German letter rules below, so the model
// can still say it. Output has eSpeak's shape (units joined by "_", stress marks), so parseEspeak works unchanged.
const fnv = (w) => { let h = 0x811c9dc5; for (const c of w) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const shards = new Map();
// (with this file's ?v=: the shards are kept by browsers for a year, so a rebuilt lexicon needs new addresses)
const shard = (n) => shards.get(n) ?? shards.set(n, fetch(BASE + `lex/${n}.json` + Q).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))).get(n);
async function lookup(w) {
  const hit = (await shard(fnv(w) % 256))[w];
  if (hit) return hit;
  const lower = w.toLowerCase();
  if (lower !== w) { const h2 = (await shard(fnv(lower) % 256))[lower]; if (h2) return h2; }
  return g2p(w);
}
const VOWEL = /[aeiouyäöü]/;
const LONG = { a: 'ɑː', e: 'eː', i: 'iː', o: 'oː', u: 'uː', ä: 'ɛː', ö: 'øː', ü: 'yː', y: 'yː' };
const SHORT = { a: 'a', e: 'ɛ', i: 'ɪ', o: 'ɔ', u: 'ʊ', ä: 'ɛ', ö: 'œ', ü: 'y', y: 'y' };
const PREFIX = ['ver', 'zer', 'ent', 'emp', 'be', 'ge', 'er'];
const COMPOUND_TAIL = /^(stell(e|en|ung|ungen)?|station(en)?|stra(ß|ss)e(n)?|stein(e)?|stern(e)?|stadt|städte|steig|steg(e)?|stiege(n)?|stück(e)?|stunde(n)?|stange(n)?|stamm|stall|stock|strand|staub|stoff|strom|stufe(n)?|spital|sport|spiel(e)?|sprung)$/;
export function g2p(word) {
  const w = word.toLowerCase().normalize('NFC').replace(/[^a-zäöüß]/g, '');
  if (!w) return '';
  const u = [];  // [unit, isVowel]
  let i = 0;
  const at = (k) => w[k] ?? '';
  const nextVowelAfter = (k) => VOWEL.test(at(k)) ;
  while (i < w.length) {
    const r = w.slice(i);
    const c = w[i], prev = at(i - 1);
    let m;
    if (r.startsWith('tsch')) { u.push(['t'], ['ʃ']); i += 4; continue; }
    if (r.startsWith('sch')) { u.push(['ʃ']); i += 3; continue; }
    if (r.startsWith('chs')) { u.push(['k'], ['s']); i += 3; continue; }
    if (r.startsWith('ch')) { u.push([i === 0 ? 'k' : /[aou]/.test(prev) && !(prev === 'u' && at(i - 2) === 'a') ? 'x' : 'ç']); i += 2; continue; }
    if (r.startsWith('ck')) { u.push(['k']); i += 2; continue; }
    if (r.startsWith('qu')) { u.push(['k'], ['v']); i += 2; continue; }
    if (r.startsWith('ph')) { u.push(['f']); i += 2; continue; }
    if (r.startsWith('th')) { u.push(['t']); i += 2; continue; }
    if (r.startsWith('pf')) { u.push(['pf']); i += 2; continue; }
    if (r.startsWith('tz') || c === 'z') { u.push(['ts']); i += c === 'z' ? 1 : 2; continue; }
    if (r.startsWith('ng')) { u.push(['ŋ']); i += 2; continue; }
    if (r.startsWith('nk')) { u.push(['ŋ'], ['k']); i += 2; continue; }
    if (i === 0 && (r.startsWith('sp') || r.startsWith('st'))) { u.push(['ʃ'], [r[1]]); i += 2; continue; }
    // the second part of a compound that begins with st or sp is said with sch as well (Halte-stellen, Service-station,
    // Kunst-stoff); only for endings that are not also the inside of a plain word (Restaurant, Fenster keep s-t)
    if (i >= 3 && COMPOUND_TAIL.test(r)) { u.push(['ʃ'], [r[1]]); i += 2; continue; }
    if ((m = /^(ei|ey|ai|ay)/.exec(r))) { u.push(['aɪ', 1]); i += 2; continue; }
    if ((m = /^(eu|äu)/.exec(r))) { u.push(['ɔø', 1]); i += 2; continue; }
    if (r.startsWith('au')) { u.push(['aʊ', 1]); i += 2; continue; }
    if (r.startsWith('ie')) { u.push(['iː', 1]); i += 2; continue; }
    if ((m = /^([aeiouäöü])(\1|h)/.exec(r)) && !(m[2] === 'h' && VOWEL.test(at(i + 2)))) { u.push([LONG[m[1]], 1]); i += 2; continue; }
    if (VOWEL.test(c)) {
      // final -e, -en, -el, -er are weak; otherwise long before one consonant and a vowel (open syllable), else short
      const rest = w.slice(i);
      const last = !VOWEL.test(w.slice(i + 1));
      if (c === 'e' && i > 0 && last && /^(e|en|el|em|es|er|ern)$/.test(rest)) { u.push([rest.startsWith('er') ? 'ɜ' : 'ə', 1, 'weak']); i += 1; if (rest.startsWith('er')) i += 1; continue; }
      const cons = /^[^aeiouyäöü]*/.exec(w.slice(i + 1))[0];
      const open = cons.length === 0 || (cons.length === 1 && cons !== 'x' && i + 1 + 1 < w.length && VOWEL.test(at(i + 2))) || (cons.length === 0 && last);
      u.push([(open || (last && cons.length <= 1 && w.length <= 3)) ? LONG[c] : SHORT[c], 1]);
      i += 1; continue;
    }
    if (c === at(i + 1)) { i += 1; continue; } // double consonant: one sound
    const MAP = { b: 'b', d: 'd', f: 'f', g: 'ɡ', h: 'h', j: 'j', k: 'k', l: 'l', m: 'm', n: 'n', p: 'p', r: 'ɾ', s: 's', t: 't', v: 'f', w: 'v', ß: 's', c: 'k' };
    if (c === 'x') { u.push(['k'], ['s']); i += 1; continue; }
    if (c === 's' && VOWEL.test(at(i + 1)) && (i === 0 || VOWEL.test(prev) || /[lmnr]/.test(prev))) { u.push(['z']); i += 1; continue; }
    if (c === 'c' && /[eiy]/.test(at(i + 1))) { u.push(['ts']); i += 1; continue; }
    if (c === 'h' && i > 0) { i += 1; continue; } // silent h after a vowel
    if (MAP[c]) u.push([MAP[c]]);
    i += 1;
  }
  // final devoicing
  const DEV = { b: 'p', d: 't', ɡ: 'k', z: 's', v: 'f' };
  if (u.length && DEV[u[u.length - 1][0]]) u[u.length - 1][0] = DEV[u[u.length - 1][0]];
  // stress: first full vowel, after an unstressed prefix if there is one
  const vowels = u.map((x, k) => (x[1] && !x[2] ? k : -1)).filter((k) => k >= 0);
  let stressAt = vowels[0];
  const pre = PREFIX.find((p) => w.startsWith(p) && w.length > p.length + 3);
  if (pre && vowels.length > 1) { stressAt = vowels[1]; for (const k of vowels) if (k < stressAt && u[k][0] === 'ɛ') u[k][0] = 'ə'; }
  return u.map((x, k) => (k === stressAt ? 'ˈ' : '') + x[0]).join('_');
}
async function espeakIpa(piece) {
  const words = piece.split(/\s+/).filter(Boolean);
  return (await Promise.all(words.map(lookup))).join(' ');
}

export class Frontend {
  /** `inventory`: de_symbols.json (consonants, vowels, fallback). */
  constructor(inventory) {
    this.phones = [...inventory.consonants, ...inventory.vowels];
    this.symbols = [...SPECIALS, ...PUNCTUATION, ...this.phones];
    this.id = new Map(this.symbols.map((s, i) => [s, i]));
    this.phoneSet = new Set(this.phones);
    this.vowels = new Set(inventory.vowels);
    this.fallback = inventory.fallback;
  }
  canonical(phone) {
    if (this.phoneSet.has(phone)) return [phone];
    if (this.fallback[phone]) return this.fallback[phone];
    const stripped = phone.normalize('NFD').replace(/\p{M}/gu, '');
    for (const c of [stripped, stripped.replaceAll('ː', ''), stripped + 'ː']) {
      if (c !== phone && this.phoneSet.has(c)) return [c];
      if (c !== phone && this.fallback[c]) return this.fallback[c];
    }
    return null;
  }
  async phonemize(text) {
    const pieces = [];
    for (const [punct, piece] of chunks(normalizeText(normalizeDe(normalizeText(text))))) {
      pieces.push(punct ? [true, piece] : [false, parseEspeak(await espeakIpa(piece))]);
    }
    const symbols = ['<bos>'], stress = [0], unknown = [];
    for (const [punct, value] of pieces) {
      if (punct) { if (symbols.at(-1) !== value) { symbols.push(value); stress.push(0); } continue; }
      for (const word of value) {
        if (this.phoneSet.has(symbols.at(-1)) || symbols.at(-1) === '<unk>') { symbols.push('<sp>'); stress.push(0); }
        for (const [phone, level] of word) {
          let mapped = this.canonical(phone);
          if (!mapped) { unknown.push(phone); mapped = ['<unk>']; }
          const carrier = Math.max(0, mapped.findIndex((p) => this.vowels.has(p)));
          mapped.forEach((p, i) => { symbols.push(p); stress.push(i === carrier ? level : 0); });
        }
      }
    }
    symbols.push('<eos>'); stress.push(0);
    return { symbols, ids: symbols.map((s) => this.id.get(s)), stress, unknown };
  }
}

// ------------------------------------------------------------------ model
export class GermanTinyVoca {
  static async load(modelPath, frontendPath, ort) {
    const [model, inventory] = await Promise.all([fetch(modelPath).then((r) => r.arrayBuffer()), fetch(frontendPath).then((r) => r.text())]);
    const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
    return new GermanTinyVoca(session, new Frontend(JSON.parse(inventory)), ort);
  }
  constructor(session, frontend, ort) { Object.assign(this, { session, frontend, ort }); this.rate = 24000; }
  // speed 0.9: the announcements a little slower than the model's own pace, easier to follow while driving or riding;
  // rate: the pace picked in the settings on top of it (1 normal)
  async synthesize(text, speaker = 0, { speed = 0.9, pitchShift = 0, pitchRange = 1, rate = 1 } = {}) {
    const p = await this.frontend.phonemize(text);
    const o = this.ort, ints = (a) => new o.Tensor('int64', BigInt64Array.from(a.map(BigInt)), [1, a.length]);
    const one = (v) => new o.Tensor('float32', Float32Array.from([v]), [1]);
    const out = await this.session.run({ tokens: ints(p.ids), stress: ints(p.stress), voice: new o.Tensor('int64', BigInt64Array.from([BigInt(speaker)]), [1]),
      speed: one(speed * (rate > 0 ? rate : 1)), pitch_shift: one(pitchShift), pitch_range: one(pitchRange) });
    let audio = out.audio.data;
    // the Vocos post-filter (vocos.mjs): a more natural sound on phone speakers; the raw voice if it is missing or slow
    if (this.vocos) {
      try {
        const t = performance.now(), v = await this.vocos.process(audio);
        if (performance.now() - t > 400 + (audio.length / this.rate) * 1000) this.vocos = null;   // slower than speech: off
        audio = v;
      } catch (err) { console.warn("vocos", err); this.vocos = null; }
    }
    let peak = 0; for (const s of audio) peak = Math.max(peak, Math.abs(s));
    const scale = peak > 0.99 ? 0.99 / peak : 1;
    return { audio: scale === 1 ? audio : audio.map((s) => s * scale), rate: this.rate };
  }
}

// one call for the map: load everything, then speak(text, voice) gives Float32 samples at 24 kHz
export async function load() {
  // every file with this file's ?v= (content version): the browser keeps /tts/ files for a year, so an updated model or
  // lexicon must come from new addresses
  const ort = await import(BASE + 'ort.wasm.min.mjs' + Q);
  ort.env.wasm.wasmPaths = { mjs: BASE + 'ort-wasm-simd-threaded.mjs' + Q, wasm: BASE + 'ort-wasm-simd-threaded.wasm' + Q };
  ort.env.wasm.numThreads = 1;
  const [voice, vocos] = await Promise.all([GermanTinyVoca.load(BASE + 'tiny-voca-de.onnx' + Q, BASE + 'de_symbols.json' + Q, ort),
    import(BASE + 'vocos.mjs' + Q).then((m) => m.Vocos.load(BASE, ort, Q)).catch((err) => { console.warn('vocos', err); return null; })]);
  voice.vocos = vocos;
  return voice;
}
