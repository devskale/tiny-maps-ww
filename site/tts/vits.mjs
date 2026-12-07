// The voices for Turkish, Polish and Croatian, Bosnian and Serbian: VITS models in the Piper file format (ONNX),
// run by ONNX Runtime Web (MIT) like the German voice. Piper itself is not used: the phonemes come from this file,
// in the shape the voices were trained on (eSpeak NG's IPA, one symbol per code point), so the page needs no eSpeak.
// Every word the announcements use is in a small lexicon made at build time (scripts/voice_lexicon.py, written with
// eSpeak NG as the voices were trained); anything else goes through the letter rules below, which these three
// languages, written as they are spoken, allow. Stop, street and place names are German: they come wrapped in
// U+2068 ... U+2069 (i18n.js voiceText) and are said by the German voice itself (mix.mjs, as in English). While it
// loads they take their sounds from the German voice's lexicon (the same shards voca.mjs fetches) or the German letter
// rules, said with the nearest sounds of this voice.
// Same shape as voca.mjs and en.mjs: load(lang), then synthesize(text) gives { audio: Float32Array, rate }.
const BASE = new URL('./', import.meta.url).href;
// this file's address says the content version (?v=, /tts/ files are kept a year, so every file is fetched with it) and
// the language (&lang=tr): the voice worker (tts/worker.mjs) calls load() without arguments
const ARGS = new URL(import.meta.url).searchParams;
const Q = '?v=' + (ARGS.get('v') || '');
const VOICE = { tr: 'tr', pl: 'pl', hr: 'sh', bs: 'sh', sr: 'sh', 'sr-Latn': 'sh' };
export const LANGS = Object.keys(VOICE);

// ------------------------------------------------------------------ text: scripts, numbers, line names
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm',
  н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' };
export const latin = (s) => s.replace(/[Ѐ-ӿ]/g, (c) => {
  const l = CYR[c.toLowerCase()];
  return l === undefined ? c : c === c.toLowerCase() ? l : l[0].toUpperCase() + l.slice(1);
});

const NUM = {
  tr: { ones: ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'], tens: ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'],
    comma: 'virgül' },
  pl: { ones: ['zero', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć', 'sześć', 'siedem', 'osiem', 'dziewięć'],
    teens: ['dziesięć', 'jedenaście', 'dwanaście', 'trzynaście', 'czternaście', 'piętnaście', 'szesnaście', 'siedemnaście', 'osiemnaście', 'dziewiętnaście'],
    tens: ['', '', 'dwadzieścia', 'trzydzieści', 'czterdzieści', 'pięćdziesiąt', 'sześćdziesiąt', 'siedemdziesiąt', 'osiemdziesiąt', 'dziewięćdziesiąt'],
    hundreds: ['', 'sto', 'dwieście', 'trzysta', 'czterysta', 'pięćset', 'sześćset', 'siedemset', 'osiemset', 'dziewięćset'], comma: 'przecinek',
    fem: { 1: 'jedna', 2: 'dwie' } },
  sh: { ones: ['nula', 'jedan', 'dva', 'tri', 'četiri', 'pet', 'šest', 'sedam', 'osam', 'devet'],
    teens: ['deset', 'jedanaest', 'dvanaest', 'trinaest', 'četrnaest', 'petnaest', 'šesnaest', 'sedamnaest', 'osamnaest', 'devetnaest'],
    tens: ['', '', 'dvadeset', 'trideset', 'četrdeset', 'pedeset', 'šezdeset', 'sedamdeset', 'osamdeset', 'devedeset'],
    hundreds: ['', 'sto', 'dvjesto', 'tristo', 'četiristo', 'petsto', 'šeststo', 'sedamsto', 'osamsto', 'devetsto'], comma: 'zarez',
    fem: { 1: 'jedna', 2: 'dvije' } },
};
// the masculine ordinals ("3. çıkış", "trzecim zjazdem", "treći izlaz")
const ORD = {
  pl: ['zerowy', 'pierwszy', 'drugi', 'trzeci', 'czwarty', 'piąty', 'szósty', 'siódmy', 'ósmy', 'dziewiąty', 'dziesiąty', 'jedenasty', 'dwunasty'],
  sh: ['nulti', 'prvi', 'drugi', 'treći', 'četvrti', 'peti', 'šesti', 'sedmi', 'osmi', 'deveti', 'deseti', 'jedanaesti', 'dvanaesti'],
};

function cardinal(n, lang, variant, fem = false) {
  const N = NUM[lang];
  if (lang === 'tr') {
    if (n < 10) return N.ones[n];
    if (n < 100) return N.tens[Math.floor(n / 10)] + (n % 10 ? ' ' + N.ones[n % 10] : '');
    if (n < 1000) { const h = Math.floor(n / 100), r = n % 100; return (h > 1 ? N.ones[h] + ' ' : '') + 'yüz' + (r ? ' ' + cardinal(r, lang) : ''); }
    if (n < 1e6) { const k = Math.floor(n / 1000), r = n % 1000; return (k > 1 ? cardinal(k, lang) + ' ' : '') + 'bin' + (r ? ' ' + cardinal(r, lang) : ''); }
    return [...String(n)].map((d) => N.ones[+d]).join(' ');
  }
  // (Polish keeps "jeden" at the end of a longer number: dwadzieścia jeden minut, but jedna minuta)
  const ones = (d) => (fem && N.fem[d] && !(lang === 'pl' && d === 1 && n !== 1) ? (lang === 'sh' && d === 2 && variant === 'sr' ? 'dve' : N.fem[d]) : N.ones[d]);
  if (n < 10) return ones(n);
  if (n < 20) return N.teens[n - 10];
  if (n < 100) return N.tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones(n % 10) : '');
  if (n < 1000) {
    const h = Math.floor(n / 100), r = n % 100;
    const hw = lang === 'sh' && h === 2 && variant === 'sr' ? 'dvesta' : N.hundreds[h];
    return hw + (r ? ' ' + cardinal(r, lang, variant, fem) : '');
  }
  if (n < 1e6) {
    const k = Math.floor(n / 1000), r = n % 1000, rest = r ? ' ' + cardinal(r, lang, variant, fem) : '';
    if (lang === 'pl') {
      const last = k % 10, teen = k % 100 >= 12 && k % 100 <= 14;
      const word = k === 1 ? 'tysiąc' : last >= 2 && last <= 4 && !teen ? 'tysiące' : 'tysięcy';
      return (k === 1 ? '' : cardinal(k, lang) + ' ') + word + rest;
    }
    const hr = variant !== 'sr' && variant !== 'bs', last = k % 10, teen = k % 100 >= 12 && k % 100 <= 14;
    const word = hr ? (last >= 2 && last <= 4 && !teen ? 'tisuće' : 'tisuća') : (last >= 2 && last <= 4 && !teen ? 'hiljade' : 'hiljada');
    return (k === 1 ? (hr ? 'tisuću' : 'hiljadu') : cardinal(k, lang, variant, true) + ' ' + word) + rest;
  }
  return [...String(n)].map((d) => N.ones[+d]).join(' ');
}
function ordinal(n, lang, next) {
  if (lang === 'tr') {
    const w = cardinal(n, lang), v = [...w].reverse().find((c) => 'aeıioöuü'.includes(c));
    const suf = { a: 'ıncı', ı: 'ıncı', e: 'inci', i: 'inci', o: 'uncu', u: 'uncu', ö: 'üncü', ü: 'üncü' }[v];
    return w.replace(/ /g, '') === w && /[aeıioöuü]$/.test(w) ? w + suf.slice(1) : w + suf;
  }
  let w = ORD[lang][n] ?? cardinal(n, lang);
  // Polish "zjedź trzecim zjazdem": the ordinal takes the instrumental of the noun after it
  if (lang === 'pl' && /(em|iem|ą)$/.test(next || '') && ORD.pl[n]) w = w.replace(/y$/, 'ym').replace(/i$/, 'im');
  return w;
}
// nouns counted in the feminine (jedna minuta, dwie godziny, dvije minute)
const FEMININE = { pl: /^(minut|godzin|sekund)/, sh: /^(minut[aeu]|sekund)/ };
const LETTERS = {
  tr: { a: 'a', b: 'be', c: 'ce', ç: 'çe', d: 'de', e: 'e', f: 'fe', g: 'ge', h: 'he', i: 'i', j: 'je', k: 'ka', l: 'le', m: 'me', n: 'ne', o: 'o', ö: 'ö', p: 'pe', r: 're', s: 'se', ş: 'şe', t: 'te', u: 'u', ü: 'ü', v: 've', w: 've', x: 'iks', y: 'ye', z: 'ze', q: 'ku' },
  pl: { a: 'a', b: 'be', c: 'ce', d: 'de', e: 'e', f: 'ef', g: 'gie', h: 'ha', i: 'i', j: 'jot', k: 'ka', l: 'el', m: 'em', n: 'en', o: 'o', p: 'pe', r: 'er', s: 'es', t: 'te', u: 'u', w: 'wu', x: 'iks', y: 'igrek', z: 'zet', q: 'ku', v: 'fał' },
  sh: { a: 'a', b: 'be', c: 'ce', d: 'de', e: 'e', f: 'ef', g: 'ge', h: 'ha', i: 'i', j: 'je', k: 'ka', l: 'el', m: 'em', n: 'en', o: 'o', p: 'pe', r: 'er', s: 'es', t: 'te', u: 'u', v: 've', w: 'dupli ve', x: 'iks', y: 'ipsilon', z: 'ze', q: 'ku' },
};
// numbers and line names to words. Names (between U+2068 and U+2069) stay as they are.
function normalize(text, lang, variant) {
  const N = NUM[lang];
  const parts = text.split(/(⁨[^⁩]*⁩)/);
  return parts.map((p) => {
    if (p.startsWith('⁨')) return p;
    // Turkish: the voice says "sağa" so short that it is heard as "sağ" or "sana"; "sağ tarafa" comes through every time
    if (lang === 'tr') p = p.replace(/(?<!\p{L})(sağ|sol)a(?!\p{L})/gu, '$1 tarafa');
    // a line: U1, 13A, N66, S45, D (letters spelled, digits as a number)
    p = p.replace(/(?<![\p{L}\d])([A-ZÇŞÖÜ]{1,3})(\d{0,3})([A-Z]?)(?![\p{L}\d])/gu, (all, a, d, b) => {
      if (!d && a.length > 1 && !b) return all;   // a plain word in capitals stays a word
      const spell = (s) => [...s.toLowerCase()].map((c) => LETTERS[lang][c] ?? c).join(' ');
      return ' ' + [spell(a), d ? cardinal(+d, lang, variant) : '', b ? spell(b) : ''].filter(Boolean).join(' ') + ' ';
    });
    p = p.replace(/(?<![\p{L}])(\d+)([A-Z])(?![\p{L}\d])/gu, (_, d, b) => ` ${cardinal(+d, lang, variant)} ${LETTERS[lang][b.toLowerCase()] ?? b} `);
    // "3. izlaz", "3. çıkıştan": an ordinal before a word
    p = p.replace(/(?<!\d)(\d{1,2})\.\s+(\p{L}+)/gu, (_, n, next) => `${ordinal(+n, lang, next.toLowerCase())} ${next}`);
    p = p.replace(/(?<!\d)(\d+)[,.](\d+)(?!\d)/g, (_, i, f) => `${cardinal(+i, lang, variant)} ${N.comma} ${f.length < 3 ? cardinal(+f, lang, variant) : [...f].map((d) => cardinal(+d, lang, variant)).join(' ')}`);
    p = p.replace(/(?<!\d)(\d+)(?!\d)(\s+(\p{L}+))?/gu, (_, n, gap, next) => {
      const fem = FEMININE[lang]?.test((next || '').toLowerCase());
      return ` ${cardinal(+n, lang, variant, fem)}${gap || ''}`;
    });
    return p;
  }).join('').replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------------ letters to sounds (eSpeak NG's IPA, as trained)
const isV = (c) => /[aeiouyıöüąęóɨ]/.test(c);
function syllableVowels(units, vowels) { return units.map((u, k) => (vowels.has(u.p) ? k : -1)).filter((k) => k >= 0); }
const mark = (units, at, m) => { if (at >= 0 && units[at]) units[at].s = m; };
const join = (units) => units.map((u) => (u.s || '') + u.p).join('');

// Turkish: final stress, ğ lengthens, dark l by back vowels, e/i/o/u more open in closed or stressed syllables
const TR_V = new Set(['a', 'e', 'ɛ', 'æ', 'i', 'ɪ', 'ɯ', 'o', 'ɔ', 'u', 'ʊ', 'y', 'ø', 'œ', 'aː', 'eː', 'iː', 'ɯː', 'oː', 'uː', 'yː', 'øː']);
function trWord(w) {
  const C = { b: 'b', c: 'dʒ', ç: 'tʃ', d: 'd', f: 'f', g: 'ɡ', h: 'h', j: 'ʒ', k: 'k', l: 'l', m: 'm', n: 'n', p: 'p', r: 'r', s: 's', ş: 'ʃ', t: 't', v: 'v', y: 'j', z: 'z', w: 'v', x: 'ks', q: 'k' };
  const V = { a: 'a', e: 'e', ı: 'ɯ', i: 'i', o: 'o', ö: 'ø', u: 'u', ü: 'y', â: 'a', î: 'i', û: 'u' };
  const u = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (c === 'ğ') {
      const prev = u[u.length - 1], next = w[i + 1];
      if (prev && TR_V.has(prev.p) && /[eiöü]/.test(w[i - 1]) && next && isV(next)) u.push({ p: 'j' });
      else if (prev && TR_V.has(prev.p)) { prev.p += 'ː'; if (next && isV(next) && next === w[i - 1]) i++; }
      continue;
    }
    if (V[c]) u.push({ p: V[c], v: c }); else if (C[c]) u.push(...C[c].match(/dʒ|tʃ|./gu).map((p) => ({ p })));
  }
  const vs = syllableVowels(u, TR_V);
  const stress = vs[vs.length - 1];
  vs.forEach((k, n) => {
    const closed = u[k + 1] && !TR_V.has(u[k + 1].p) && (!u[k + 2] || !TR_V.has(u[k + 2].p));
    const last = n === vs.length - 1, st = k === stress, base = u[k].p;
    if (base === 'e' && (closed || vs.length === 1)) u[k].p = /[ln]/.test(u[k + 1]?.p || '') && closed && !st ? 'æ' : 'ɛ';
    else if (base === 'i' && (closed || st)) u[k].p = 'ɪ';
    else if (base === 'o' && (closed || st)) u[k].p = 'ɔ';
    else if (base === 'u' && st) u[k].p = 'ʊ';
    else if (base === 'ø' && !last) u[k].p = 'œ';
  });
  // l is dark next to a back vowel, r is a tap between vowels
  u.forEach((x, k) => {
    if (x.p === 'l') { const v = u.slice(k + 1).find((y) => TR_V.has(y.p)) || [...u.slice(0, k)].reverse().find((y) => TR_V.has(y.p)); if (v && /^[aɯoɔuʊ]/.test(v.p)) x.p = 'ɫ'; }
    if (x.p === 'r' && u[k - 1] && TR_V.has(u[k - 1].p) && u[k + 1] && TR_V.has(u[k + 1].p)) x.p = 'ɾ';
    if (x.p === 'ɡ' && u[k + 1] && /^[eɛæiɪøœy]/.test(u[k + 1].p)) x.p = 'ɟ';
  });
  mark(u, stress, 'ˈ');
  return join(u);
}

// Polish: penultimate stress, digraphs, soft consonants, voicing assimilation and final devoicing
const PL_V = new Set(['a', 'ɛ', 'i', 'ɔ', 'u', 'ɨ', 'ɔ̃', 'ɛ̃']);
const PL_VOICED = { p: 'b', t: 'd', k: 'ɡ', f: 'v', s: 'z', ʃ: 'ʒ', ɕ: 'ʑ', x: 'ɣ', ts: 'dz', tʃ: 'dʒ', tɕ: 'dʑ' };
const PL_VOICELESS = Object.fromEntries(Object.entries(PL_VOICED).map(([a, b]) => [b, a]));
const PL_CLITIC = new Set(['się', 'w', 'z', 'i', 'a', 'o', 'u', 'na', 'za', 'do', 'od', 'po', 'przy', 'nad', 'pod', 'przed', 'bez', 'we', 'ze', 'ku', 'mi', 'ci', 'go', 'mu', 'nie']);
function plWord(w) {
  const u = [];
  const soft = { s: 'ɕ', c: 'tɕ', z: 'ʑ', dz: 'dʑ', n: 'ɲ' };
  let i = 0;
  while (i < w.length) {
    const r = w.slice(i), c = w[i];
    let m;
    if ((m = /^(dzi|si|ci|zi|ni)(?=[aeouóąęy])/.exec(r))) { u.push({ p: soft[m[1].slice(0, -1)] }); i += m[1].length; continue; }
    if ((m = /^(dzi|si|ci|zi|ni)/.exec(r))) { u.push({ p: soft[m[1].slice(0, -1)] }, { p: 'i' }); i += m[1].length; continue; }
    if (r.startsWith('ch')) { u.push({ p: 'x' }); i += 2; continue; }
    if (r.startsWith('cz')) { u.push({ p: 'tʃ' }); i += 2; continue; }
    if (r.startsWith('sz')) { u.push({ p: 'ʃ' }); i += 2; continue; }
    if (r.startsWith('rz')) { u.push({ p: 'ʒ', rz: true }); i += 2; continue; }
    if (r.startsWith('dż')) { u.push({ p: 'dʒ' }); i += 2; continue; }
    if (r.startsWith('dź')) { u.push({ p: 'dʑ' }); i += 2; continue; }
    if (r.startsWith('dz')) { u.push({ p: 'dz' }); i += 2; continue; }
    // a consonant softened by i before a vowel: kie, gie, bie, wie, mie, pie
    if ((m = /^([kgbpmwf])i(?=[aeouóąę])/.exec(r))) { u.push({ p: { k: 'k', g: 'ɡ', b: 'b', p: 'p', m: 'm', w: 'v', f: 'f' }[m[1]] + 'ʲ', w: m[1] === 'w' }); i += 2; continue; }
    if (c === 'ą' || c === 'ę') {
      const next = w[i + 1] || '', base = c === 'ą' ? 'ɔ' : 'ɛ';
      if (!next) u.push({ p: c === 'ę' ? 'ɛ' : 'ɔ̃' });
      else if (/[pb]/.test(next)) u.push({ p: base }, { p: 'm' });
      else if (/[kg]/.test(next)) u.push({ p: base }, { p: 'ŋ' });
      else if (/[tdc]/.test(next)) u.push({ p: base }, { p: 'n' });
      else if (/[lł]/.test(next)) u.push({ p: base });
      else u.push({ p: base + '̃' });
      i += 1; continue;
    }
    const MAP = { a: 'a', e: 'ɛ', i: 'i', o: 'ɔ', u: 'u', ó: 'u', y: 'ɨ', b: 'b', c: 'ts', ć: 'tɕ', d: 'd', f: 'f', g: 'ɡ', h: 'x', j: 'j', k: 'k',
      l: 'l', ł: 'w', m: 'm', n: 'n', ń: 'ɲ', p: 'p', r: 'r', s: 's', ś: 'ɕ', t: 't', w: 'v', z: 'z', ź: 'ʑ', ż: 'ʒ', v: 'v', x: 'ks', q: 'k' };
    if (MAP[c]) { for (const p of MAP[c] === 'ks' ? ['k', 's'] : [MAP[c]]) u.push({ p, w: c === 'w' }); }
    i += 1;
  }
  // n before k and g is ng
  u.forEach((x, k) => { if (x.p === 'n' && /^[kɡ]/.test(u[k + 1]?.p || '')) x.p = 'ŋ'; });
  // voicing: a cluster of obstruents takes the voicing of its last one; w and rz after a voiceless one go voiceless
  const obstruent = (p) => p.replace('ʲ', '') in PL_VOICED || p.replace('ʲ', '') in PL_VOICELESS;
  const voiceless = (p) => p.replace('ʲ', '') in PL_VOICED;
  for (let k = u.length - 1; k >= 0; k--) {
    const x = u[k], base = x.p.replace('ʲ', ''), soft = x.p.endsWith('ʲ') ? 'ʲ' : '';
    if (!obstruent(x.p)) continue;
    const next = u[k + 1];
    if (!next) { if (PL_VOICELESS[base]) x.p = PL_VOICELESS[base] + soft; continue; }   // final devoicing
    if (obstruent(next.p) && !((next.w || next.rz) && !voiceless(x.p))) {
      if (voiceless(next.p) && PL_VOICELESS[base]) x.p = PL_VOICELESS[base] + soft;
      else if (!voiceless(next.p) && PL_VOICED[base] && !(next.w || next.rz)) x.p = PL_VOICED[base] + soft;
    }
  }
  u.forEach((x, k) => { if ((x.w || x.rz) && k > 0 && voiceless(u[k - 1].p)) x.p = x.rz ? 'ʃ' : x.p.replace('v', 'f'); });
  const vs = syllableVowels(u, PL_V);
  if (!PL_CLITIC.has(w)) {
    mark(u, vs.length > 1 ? vs[vs.length - 2] : vs[0], 'ˈ');
    if (vs.length >= 4) mark(u, vs[0], 'ˌ');
  }
  return join(u);
}

// Croatian, Bosnian, Serbian (one voice, trained on eSpeak's Serbian): stress on the first syllable, a second one on
// the third in long words; unstressed a, i, u are weaker
const SH_V = new Set(['a', 'ɐ', 'ɑ', 'ɛ', 'e', 'i', 'ɪ', 'o', 'u', 'ʊ']);
const SH_CLITIC = new Set(['je', 'se', 'su', 'si', 'sam', 'smo', 'ste', 'li', 'mi', 'ti', 'mu', 'ih', 'im']);
function shWord(w) {
  const u = [];
  let i = 0;
  while (i < w.length) {
    const r = w.slice(i), c = w[i];
    if (r.startsWith('lj')) { u.push({ p: 'ʎ' }); i += 2; continue; }
    if (r.startsWith('nj')) { u.push({ p: 'ɲ' }); i += 2; continue; }
    if (r.startsWith('dž')) { u.push({ p: 'dʒ' }); i += 2; continue; }
    const MAP = { a: 'a', b: 'b', c: 'ts', č: 'tʃ', ć: 'tɕ', d: 'd', đ: 'dʑ', e: 'ɛ', f: 'f', g: 'ɡ', h: 'x', i: 'i', j: 'j', k: 'k', l: 'l', m: 'm',
      n: 'n', o: 'o', p: 'p', r: 'r', s: 's', š: 'ʃ', t: 't', u: 'u', v: 'v', z: 'z', ž: 'ʒ', w: 'v', x: 'ks', y: 'i', q: 'k' };
    if (MAP[c]) u.push(...(MAP[c] === 'ks' ? [{ p: 'k' }, { p: 's' }] : [{ p: MAP[c] }]));
    i += 1;
  }
  const vs = syllableVowels(u, SH_V);
  const clitic = SH_CLITIC.has(w);
  vs.forEach((k, n) => {
    const st = n === 0 && !clitic, sec = n === 2 && vs.length >= 4;
    const p = u[k].p, next = u[k + 1]?.p;
    if (p === 'a' && !st) u[k].p = next === 'r' || next === 'j' ? 'ɑ' : 'ɐ';
    else if (p === 'i' && !st) u[k].p = 'ɪ';
    else if (p === 'u' && !st) u[k].p = 'ʊ';
    if (st) mark(u, k, 'ˈ'); else if (sec) mark(u, k, 'ˌ');
  });
  return join(u);
}
const WORD_RULES = { tr: trWord, pl: plWord, sh: shWord };

// ------------------------------------------------------------------ German names with the voice's sounds
const fnv = (w) => { let h = 0x811c9dc5; for (const c of w) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const shards = new Map();
const shard = (n) => shards.get(n) ?? shards.set(n, fetch(BASE + `lex/${n}.json` + Q).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))).get(n);
async function german(w) {
  const hit = (await shard(fnv(w) % 256))[w];
  if (hit) return hit;
  const lower = w.toLowerCase();
  if (lower !== w) { const h2 = (await shard(fnv(lower) % 256))[lower]; if (h2) return h2; }
  return (await (germanRules ??= import(BASE + 'voca.mjs' + Q))).g2p(w);
}
let germanRules = null;   // voca.mjs (its German letter rules), with this file's ?v= like every other voice file
// a name as a German speaker reads it: abbreviations and numbers by voca.mjs (St. Sankt, Str. Straße, 1. erste) and
// a few more of the timetables; a slash, comma or bracket is a short pause; each word looked up on its own
const NAME_ABBR = [[/(?<!\p{L})Pl\./gu, 'Platz'], [/(?<!\p{L})Hbf\./gu, 'Hauptbahnhof'], [/(?<!\p{L})B(?:h)?f\./gu, 'Bahnhof']];
async function nameSounds(name, voice) {
  const V = await (germanRules ??= import(BASE + 'voca.mjs' + Q));
  for (const [re, w] of NAME_ABBR) name = name.replace(re, w);
  const out = [];
  for (const piece of V.normalizeDe(name).replace(/[.!?…]+$/, '').split(/\s*[/,;:()]\s*|\s+[-–]\s+/)) {
    const words = piece.split(/[^\p{L}]+/u).filter(Boolean);
    if (!words.length) continue;
    if (out.length) out.push(',');
    out.push(...(await Promise.all(words.map(german))).map((x) => nativeSounds(x, voice)).filter(Boolean));
  }
  return out;
}
// the German sounds (eSpeak NG's German, as in the lexicon) said as a speaker of each language would
const SOUNDS = {
  tr: { a: 'a', 'aː': 'aː', 'ɑ': 'a', 'ɑː': 'aː', 'ɐ': 'ɛr', 'ɜ': 'ɛr', 'ɜː': 'ɛr', e: 'e', 'eː': 'eː', 'ɛ': 'ɛ', 'ɛː': 'ɛ', 'ə': 'e', i: 'i', 'iː': 'iː',
    'ɪ': 'ɪ', o: 'o', 'oː': 'oː', 'ɔ': 'ɔ', u: 'u', 'uː': 'uː', 'ʊ': 'ʊ', y: 'y', 'yː': 'yː', 'ʏ': 'y', 'ø': 'ø', 'øː': 'øː', 'œ': 'œ',
    'aɪ': 'aj', 'aʊ': 'au', 'ɔø': 'oj', 'ɔʏ': 'oj', 'ʊɐ': 'ʊr', ç: 'h', x: 'h', h: 'h', 'ʃ': 'ʃ', ts: 'ts', pf: 'pf', 'ʁ': 'r', 'ɾ': 'r', r: 'r',
    'ŋ': 'nɡ', 'ɡ': 'ɡ', g: 'ɡ', 'ʒ': 'ʒ', 'tʃ': 'tʃ', 'dʒ': 'dʒ', 'ʔ': '' },
  pl: { a: 'a', 'aː': 'a', 'ɑ': 'a', 'ɑː': 'a', 'ɐ': 'ɛr', 'ɜ': 'ɛr', 'ɜː': 'ɛr', e: 'ɛ', 'eː': 'ɛ', 'ɛ': 'ɛ', 'ɛː': 'ɛ', 'ə': 'ɛ', i: 'i', 'iː': 'i',
    'ɪ': 'i', o: 'ɔ', 'oː': 'ɔ', 'ɔ': 'ɔ', u: 'u', 'uː': 'u', 'ʊ': 'u', y: 'i', 'yː': 'i', 'ʏ': 'i', 'ø': 'ɛ', 'øː': 'ɛ', 'œ': 'ɛ',
    'aɪ': 'aj', 'aʊ': 'aw', 'ɔø': 'ɔj', 'ɔʏ': 'ɔj', 'ʊɐ': 'ur', ç: 'ɕ', x: 'x', h: 'x', 'ʃ': 'ʃ', ts: 'ts', pf: 'pf', 'ʁ': 'r', 'ɾ': 'r', r: 'r',
    'ŋ': 'ŋk', 'ɡ': 'ɡ', g: 'ɡ', 'ʒ': 'ʒ', 'tʃ': 'tʃ', 'dʒ': 'dʒ', 'ʔ': '' },
  sh: { a: 'a', 'aː': 'a', 'ɑ': 'a', 'ɑː': 'a', 'ɐ': 'ɛr', 'ɜ': 'ɛr', 'ɜː': 'ɛr', e: 'e', 'eː': 'e', 'ɛ': 'ɛ', 'ɛː': 'ɛ', 'ə': 'ɛ', i: 'i', 'iː': 'i',
    'ɪ': 'ɪ', o: 'o', 'oː': 'o', 'ɔ': 'o', u: 'u', 'uː': 'u', 'ʊ': 'ʊ', y: 'i', 'yː': 'i', 'ʏ': 'i', 'ø': 'ɛ', 'øː': 'ɛ', 'œ': 'ɛ',
    'aɪ': 'aj', 'aʊ': 'au', 'ɔø': 'oj', 'ɔʏ': 'oj', 'ʊɐ': 'ʊr', ç: 'x', x: 'x', h: 'x', 'ʃ': 'ʃ', ts: 'ts', pf: 'pf', 'ʁ': 'r', 'ɾ': 'r', r: 'r',
    'ŋ': 'nɡ', 'ɡ': 'ɡ', g: 'ɡ', 'ʒ': 'ʒ', 'tʃ': 'tʃ', 'dʒ': 'dʒ', 'ʔ': '' },
};
const VOWELISH = /^[aɑɐɜeɛəiɪoɔuʊyʏøœ]/;
export function nativeSounds(espeak, voice) {
  const S = SOUNDS[voice], words = [];
  for (const w of espeak.replace(/\([a-z]+\)/g, '').trim().split(/\s+/)) {
    let out = '', pending = '';
    for (const unit of w.split('_')) {
      if (!unit) continue;
      const m = unit[0] === 'ˈ' ? 'ˈ' : unit[0] === 'ˌ' ? 'ˌ' : '', base = m ? unit.slice(1) : unit;
      let s = S[base];
      // the vocalic r after a vowel is an r for these voices: Tor, vier, Laxenburger
      if (base === 'ɐ' && /[aeiouɛɔɪʊyøœ]ː?$/.test(out)) s = 'r';
      if (s === undefined) s = [...base].map((c) => S[c] ?? (c === 'ː' ? '' : c)).join('');
      // the stress mark goes on the vowel; a stressed unit without one gives it to the next vowel
      if ((m || pending) && VOWELISH.test(s)) { out += (m || pending) + s; pending = ''; }
      else { if (m) pending = m; out += s; }
    }
    // Polish has ng only before k or g: "Meidlink", but "Lengenfeld"
    // (and before a k or g the n alone: Sankt, Enkplatz)
    out = out.replace(/(ŋk|nɡ)(?=[ˈˌ]?[kɡ])/g, voice === 'pl' ? 'ŋ' : 'n');
    words.push(voice === 'pl' ? out.replace(/ŋk(?=[ˈˌ]?[aɛiɔuɨ])/g, 'ŋɡ') : out);
  }
  return words.join(' ');
}

// ------------------------------------------------------------------ the voice
function splitSentences(text) {
  return text.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
}
const PUNCT = /([,.!?;:…])/;
async function phonemes(text, lang, variant, voice, lex) {
  const out = [];
  const rules = WORD_RULES[voice];
  const lower = (s) => (lang === 'tr' ? s.toLocaleLowerCase('tr') : s.toLowerCase());
  // names first, so that the full stop of "St. Veit" does not end a sentence
  const names = [];
  text = text.replace(/⁨([^⁩]*)⁩/g, (_, n) => `⁨${names.push(n) - 1}⁩`);
  for (const sentence of splitSentences(text)) {
    const pieces = [], prepositions = [];
    for (const part of sentence.split(/(⁨\d+⁩)/)) {
      if (!part) continue;
      if (part.startsWith('⁨')) { pieces.push(...(await nameSounds(names[+part.slice(1, -1)], voice))); continue; }
      for (const tok of part.split(/\s+/)) {
        for (const bit of tok.split(PUNCT)) {
          if (!bit) continue;
          if (PUNCT.test(bit)) { pieces.push(bit); continue; }
          const w = lower(bit).replace(/[^\p{L}]/gu, '');
          if (!w) continue;
          pieces.push(lex[w] ?? rules(w));
          if (voice === 'pl' && (w === 'w' || w === 'z')) prepositions.push(pieces.length - 1);
        }
      }
    }
    // Polish "w" and "z" before a word take its voicing: f prawo, w lewo, s tobą
    for (const k of prepositions) {
      const next = pieces[k + 1] || '', voiceless = /^[ˈˌ]?(p|t|k|f|s|ʃ|ɕ|x|ts|tʃ|tɕ)/.test(next);
      pieces[k] = pieces[k] === 'w' || pieces[k] === 'v' || pieces[k] === 'f' ? (voiceless ? 'f' : 'v') : voiceless ? 's' : 'z';
    }
    // the shape piper-tts gives: words separated by spaces, a comma followed by a space, the full stop at the end
    let s = '';
    for (const p of pieces) s += /^[,.!?;:…]$/.test(p) ? p + (/[,;:]/.test(p) ? ' ' : '') : (s && !s.endsWith(' ') ? ' ' : '') + p;
    s = s.trim();
    // a piece before a name ends open ("Następny przystanek:"), a whole sentence with its full stop
    if (!/[.!?:,;]$/.test(s)) s += '.';
    out.push(s);
  }
  return out;
}
export { normalize, phonemes };

// ------------------------------------------------------------------ German names by the German voice
// The sentence in pieces for mix.mjs: the German names and the words around them. The page marks the names it puts
// into a sentence (U+2068 ... U+2069, i18n.js voiceText); a text without marks is searched: a word this voice's lexicon
// does not have that is capitalised and in the German lexicon, or has ä, ö, ü or ß, is German, and German words next to
// each other (spaces, hyphens, a slash) are one name. A suffix after an apostrophe (Turkish "Westbahnhof'a") stays with
// this voice; a comma right after the name is said with it, as the English voice does.
const inGermanLexicon = async (w) => !!((await shard(fnv(w) % 256))[w] || (await shard(fnv(w.toLowerCase()) % 256))[w.toLowerCase()]);
export async function germanParts(text, lex, lower) {
  const spans = [];
  if (text.includes('⁨')) {
    for (const m of text.matchAll(/⁨([^⁩]*)⁩/g)) spans.push([m.index, m.index + m[0].length, m[1]]);
  } else {
    const words = [];
    for (const m of text.matchAll(/\p{L}+/gu)) {
      const w = m[0];
      if (/['’]$/.test(text.slice(0, m.index))) continue;   // the suffix of "Westbahnhof'a"
      if (lex[lower(w)] || !(/[äöüß]/i.test(w) || (w[0] !== lower(w[0]) && w.length > 2 && await inGermanLexicon(w)))) continue;
      words.push([m.index, m.index + w.length]);
    }
    for (const [a, b] of words) {
      const last = spans[spans.length - 1];
      if (last && /^[\s\-/]+$/.test(text.slice(last[1], a))) last[1] = b; else spans.push([a, b]);
    }
    for (const sp of spans) sp[2] = text.slice(sp[0], sp[1]);
  }
  const parts = [];
  let at = 0;
  for (const [a, b, name] of spans) {
    if (a > at) parts.push({ text: text.slice(at, a), de: false });
    const comma = text[b] === ',' ? 1 : 0;
    parts.push({ text: name.replace(/\s*\/\s*/g, ', ') + (comma ? ',' : ''), de: true });
    // a full stop after the name: the German voice ends its sentence itself
    at = b + comma + (/^[.!?]\s*/.exec(text.slice(b + comma))?.[0].length ?? 0);
  }
  if (at < text.length) parts.push({ text: text.slice(at), de: false });
  return parts;
}

export async function load(lang = ARGS.get('lang')) {
  const voice = VOICE[lang];
  if (!voice) throw new Error('no voice for ' + lang);
  const variant = lang === 'sr-Latn' ? 'sr' : lang;
  const dir = BASE + voice + '/';
  const ort = await import(BASE + 'ort.wasm.min.mjs' + Q);
  ort.env.wasm.wasmPaths = { mjs: BASE + 'ort-wasm-simd-threaded.mjs' + Q, wasm: BASE + 'ort-wasm-simd-threaded.wasm' + Q };
  ort.env.wasm.numThreads = 1;
  const get = (f) => fetch(dir + f + Q).then((r) => { if (!r.ok) throw new Error('voice ' + r.status); return r; });
  const [cfg, lex, model, mix] = await Promise.all([get('voice.json').then((r) => r.json()), get('lex.json').then((r) => r.json()),
    get('voice.onnx').then((r) => r.arrayBuffer()), import(BASE + 'mix.mjs' + Q)]);
  // the German voice for the names (mix.mjs), loading alongside; until it is there the names get this voice's sounds
  // ?de=0 (outside Austria): the names are not German, this voice says the whole sentence
  const NOMIX = ARGS.get('de') === '0';
  const german = NOMIX ? { de: null, loading: Promise.resolve() } : mix.germanVoice(Q);
  const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  const ids = (s) => {
    const m = cfg.phoneme_id_map, out = [...m['^'], ...m['_']];
    for (const c of s.normalize('NFD')) if (m[c]) out.push(...m[c], ...m['_']);
    return [...out, ...m['$']];
  };
  const rate = cfg.audio.sample_rate, inf = cfg.inference;
  const lower = (w) => (lang === 'tr' ? w.toLocaleLowerCase('tr') : w.toLowerCase());
  // this voice's samples for a piece of text (numbers already words); names in it, if any, with the mapped sounds
  // (pace: the pace picked in the settings, 1 normal; a longer length_scale is slower speech)
  const own = async (plain, pace = 1) => {
    const chunks = [];
    for (const s of await phonemes(plain, lang, variant, voice, lex)) {
      const x = ids(s);
      const out = await session.run({
        input: new ort.Tensor('int64', BigInt64Array.from(x.map(BigInt)), [1, x.length]),
        input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(x.length)]), [1]),
        scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale, inf.length_scale / pace, inf.noise_w]), [3]),
      });
      if (chunks.length) chunks.push(new Float32Array(Math.round(rate * 0.2)));
      chunks.push(out.output.data);
    }
    const audio = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0; for (const c of chunks) { audio.set(c, at); at += c.length; }
    return audio;
  };
  // ready ("Stimme lädt" until then) once the German voice is there too, or after 20 s without it, as English
  await mix.waitFor(german.loading, 20000);
  return {
    rate,
    ready: german.loading,
    // (one voice per language: of the settings' `pick` only the pace, { rate })
    async synthesize(text, speaker, pick = null) {
      const pace = pick?.rate > 0 ? pick.rate : 1, tag = pace === 1 ? voice : `${voice}/${pace}`, mine = (t) => own(t, pace);
      if (NOMIX) text = text.replace(/[\u2068\u2069]/g, '');
      const plain = normalize(voice === 'sh' ? latin(text) : text, voice, variant);
      const parts = await germanParts(plain, lex, lower);
      const names = parts.some((p) => p.de);
      // still loading after all (slow connection): a sentence with a German name waits a little more for it
      if (names && !german.de) await mix.waitFor(german.loading, 8000);
      let audio;
      if (!names || !german.de) { audio = mix.remembered('all:' + tag + plain); if (!audio) mix.remember('all:' + tag + plain, audio = await mine(plain)); }
      else audio = await mix.mixed(parts, { rate, local: mine, de: german.de, tag, deRate: pace });
      return { audio: mix.limit(audio), rate };
    },
  };
}
