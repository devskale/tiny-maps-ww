// What was heard or typed, matched against the names the map has on the device (site/data/<city>/names.json from
// scripts/names.py: places, stops, streets, lines), so "Schweden Platz", "Weiringergasse 12", "Villa in der Nähe" or
// "Flug O S hundertdreiundzwanzig" still find Schwedenplatz, Weyringergasse 12, the nearest Billa and OS 123.
// Letters without spaces and the sounds of the words (Kölner Phonetik) count together; a weak match is no match, so
// a name the map does not know goes on to the normal search unchanged. Pure functions, no model (docs/voice-search.md).

// ---------------------------------------------------------------- text
export const fold = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/ı/g, "i").replace(/đ/g, "dj")
  .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
export const squash = (t) => fold(t).replace(/strasse\b/g, "str").replace(/ /g, "");

// Kölner Phonetik (Postel 1969): German sounds as digits, repeats and the vowels after the first left out
export function koeln(word) {
  const s = word.toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "s").normalize("NFD").replace(/[^a-z]/g, "");
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i], p = s[i - 1] || "", n = s[i + 1] || "";
    let d = "";
    if ("aeijouy".includes(c)) d = "0";
    else if (c === "h") d = "";
    else if (c === "b") d = "1";
    else if (c === "p") d = n === "h" ? "3" : "1";
    else if (c === "d" || c === "t") d = "csz".includes(n) ? "8" : "2";
    else if ("fvw".includes(c)) d = "3";
    else if ("gkq".includes(c)) d = "4";
    else if (c === "c") d = i === 0 ? ("ahkloqrux".includes(n) ? "4" : "8") : "sz".includes(p) ? "8" : "ahkoqux".includes(n) ? "4" : "8";
    else if (c === "x") d = "ckq".includes(p) ? "8" : "48";
    else if (c === "l") d = "5";
    else if (c === "m" || c === "n") d = "6";
    else if (c === "r") d = "7";
    else if (c === "s" || c === "z") d = "8";
    out += d;
  }
  let r = "";
  for (let i = 0; i < out.length; i++) if (out[i] !== out[i - 1]) r += out[i];
  return r ? r[0] + r.slice(1).replace(/0/g, "") : "";
}
const phon = (t) => fold(t).split(" ").filter(Boolean).map(koeln).join("");
// which letters a word has (a cheap first sieve before the edit distance)
const letters = (s) => { let m = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); m |= 1 << (c >= 97 ? (c - 97) % 31 : 26 + (c % 5)); } return m; };
const bits = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };

let ROW = new Int32Array(64), ROW2 = new Int32Array(64);
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  if (ROW.length <= n) { ROW = new Int32Array(n + 1); ROW2 = new Int32Array(n + 1); }
  let prev = ROW, cur = ROW2;
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i; const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca === b.charCodeAt(j - 1) ? 0 : 1));
    const t = prev; prev = cur; cur = t;
  }
  return prev[n];
}
export const sim = (a, b) => (a.length + b.length ? 1 - lev(a, b) / Math.max(a.length, b.length) : 0);

// ---------------------------------------------------------------- numbers and letters said as words
const DE_ONES = { null: 0, eins: 1, ein: 1, eine: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwolf: 12,
  dreizehn: 13, vierzehn: 14, funfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19 };
const DE_TENS = { zwanzig: 20, dreissig: 30, vierzig: 40, funfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
const EN = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function deNumber(w) {
  const m = /^(?:(ein|zwei|drei|vier|funf|sechs|sieben|acht|neun)?hundert)?(?:(ein|zwei|drei|vier|funf|sechs|sieben|acht|neun)und)?(.*)$/.exec(w);
  if (!m) return null;
  let v = 0, any = false;
  if (/hundert/.test(w)) { v += 100 * (m[1] ? DE_ONES[m[1]] : 1); any = true; }
  const rest = m[3];
  if (m[2]) return rest in DE_TENS ? v + DE_ONES[m[2]] + DE_TENS[rest] : null;
  if (rest in DE_TENS) return v + DE_TENS[rest];
  if (rest in DE_ONES) return v + DE_ONES[rest];
  return any && !rest ? v : null;
}
export function numbersToDigits(text) {
  const words = fold(text).split(" "), out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], v = /^\d+$/.test(w) ? null : deNumber(w) ?? EN[w] ?? null;
    if (w === "hundred" && out.length && /^\d$/.test(out[out.length - 1])) { out[out.length - 1] = String(Number(out[out.length - 1]) * 100); continue; }
    if (v === null) { out.push(w); continue; }
    // "eins zwei drei", "one two three": digits one after another; "twenty three"
    if (v < 10 && out.length && /^\d+$/.test(out[out.length - 1]) && words[i - 1] !== "und") { out[out.length - 1] += String(v); continue; }
    if (v < 10 && out.length && /^[2-9]0$/.test(out[out.length - 1])) { out[out.length - 1] = String(Number(out[out.length - 1]) + v); continue; }
    out.push(String(v));
  }
  return out.join(" ");
}
const LETTERS = { a: "a", be: "b", bee: "b", ce: "c", see: "c", de: "d", dee: "d", e: "e", ef: "f", ge: "g", ha: "h", i: "i", jot: "j", ka: "k", el: "l", em: "m",
  en: "n", o: "o", pe: "p", ku: "q", er: "r", es: "s", ess: "s", te: "t", u: "u", vau: "v", we: "w", ix: "x", ypsilon: "y", zet: "z", oh: "o" };

// a phrase said once but written twice ("Kagran Kagran": a model running on into the silence)
export function collapse(q) {
  const w = q.split(" ");
  for (let k = Math.ceil(w.length / 2); k < w.length; k++) if (w.slice(k).every((x, i) => x === w[i])) return w.slice(0, k).join(" ");
  return q;
}
// what speech models write when nobody spoke (thanks, subtitle credits and a parliament's opening words from their
// training data: Moonshine makes "Herr Präsident, liebe Kolleginnen und Kollegen" of street noise)
const NOTHING = /^((herr|frau) prasident(in)?( liebe kolleginnen und kollegen| meine (sehr geehrten )?damen und herren)?|liebe kolleginnen und kollegen|meine damen und herren|vielen dank( .*)?|danke( schon| fur (das|s) zuschauen)?|untertitel.*|copyright.*|thank you( (so much|for watching))?|thanks for watching|bye|tschuss|amen|you|musik|music|applaus|ah|oh|hm+|mhm|uh|um)$/;
// (letters in any script count: Japanese, Chinese or Arabic words are something heard, even where the names below,
// in Latin letters, cannot match them)
export const heardNothing = (text) => !/[\p{L}\p{N}]/u.test(text) || NOTHING.test(fold(text));
// words in a script the names are not written in: passed on as they are
const latinless = (text) => !fold(text);

// ---------------------------------------------------------------- the index
const dist = (a, b) => { const dx = (a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), dy = a[1] - b[1]; return Math.hypot(dx, dy) * 111320; };
// names: the city's names.json; extra: more names the page has ([name, kind, category, lon, lat], such as its cities)
export function makeIndex(names, extra = []) {
  const kinds = names?.k || [], cats = names?.c || [];
  const list = [];
  for (const [n, k, c, x, y] of names?.n || []) list.push(entry(n, kinds[k], c >= 0 ? cats[c] : null, x / 1e5, y / 1e5));
  for (const [n, k, c, x, y] of extra) list.push(entry(n, k, c, x, y));
  const count = new Map(); for (const e of list) if (e.k === "place") count.set(e.f, (count.get(e.f) || 0) + 1);
  return { list, chains: new Map([...count].filter(([, c]) => c >= 5)), lines: new Map(list.filter((e) => e.k === "line").map((e) => [e.f.replace(/ /g, ""), e])) };
}
function entry(n, k, c, x, y) { const f = fold(n), s = squash(n); return { n, k, c, x, y, f, s, p: phon(n), m: letters(s) }; }

const NEAR = /\b(in der nahe|in meiner nahe|nachste[nrs]?|nachstgelegene[nrs]?|in der umgebung|near me|nearby|nearest|closest|around here|cerca|cerca de mi|mas cercana?o?|gan nhat|gan day|malapit|pinakamalapit)\b/g;
// the kinds of place by their words: German and English here, the page's own names of its categories in its language
// come in as catWords
const CAT_WORDS = { apotheke: ["apotheke", "pharmacy", "chemist", "drugstore"], ubahn: ["u bahn", "ubahn", "u bahn station", "subway", "subway station", "metro", "underground", "tube"],
  supermarkt: ["supermarkt", "supermarket", "grocery"], bankomat: ["bankomat", "atm", "geldautomat", "cash machine"], wc: ["wc", "toilette", "klo", "toilet", "restroom"],
  tram: ["strassenbahn", "bim", "tram", "streetcar"], bus: ["bus", "bushaltestelle", "bus stop"], restaurant: ["restaurant"], kaffeehaus: ["kaffeehaus", "cafe", "coffee"],
  tanke: ["tankstelle", "gas station", "petrol station"], post: ["post", "post office"], spital: ["spital", "krankenhaus", "hospital"], polizei: ["polizei", "police"] };
const LINE_WORDS = /^(linie|line|strassenbahn|tram|bim|bus|buslinie|autobus|u bahn linie)\s+/;
const FLIGHT_WORDS = /^(flug|flugnummer|flight|flight number|vuelo|chuyen bay|lipad)\s+/;
const KIND_WORD = /^(restaurant|gasthaus|wirtshaus|cafe|kaffee|kaffeehaus|hotel|bar|apotheke|museum|kirche|heuriger|pizzeria|konditorei|eissalon)\s+|\s+(restaurant|cafe|hotel|bar|museum|apotheke)$/;

// what a phrase asks for:
//   { kind: "none" }                      nothing said
//   { kind: "flight", flight: "OS123" }   a flight number
//   { kind: "line", name: "13A" }         a line
//   { kind: "near", cat }                 the nearest place of a kind; { kind: "near", chain } the nearest of a chain
//   { kind: "names", hits: [{ e, score }], nr }  places, stops, streets (with a house number) by name
//   { kind: "text" }                      nothing the map knows: the words as they are
// and nav: true when the words ask for a way there ("navigiere zum ...", "bring mich zur ...", "take me to ...")
export function understand(text, ix, opts = {}) {
  const u = understood(text, ix, opts);
  if (u.kind !== "none" && !latinless(text)) u.nav = navIntent(numbersToDigits(text)).nav;
  return u;
}
// a wish to go somewhere at the start of a phrase, and the phrase without it. On folded text; lenient with the start
// of the verb, which a speech model often mishears ("Na, figiere zum Karlsplatz")
const NAV = new RegExp("^(?:(?:na|ja|also|hey|ok|okay|so) )?(?:bitte )?(?:" + [
  "\\w*(?:gier|gir)\\w* (?:mich |uns )?(?:bitte )?(?:zu[mr]?|nach|in die|ins|an den|auf den)",
  "(?:[bd]ring|fuhr|fuehr|leit)\\w* (?:mich|uns) (?:bitte )?(?:zu[mr]?|nach|in die|ins|an den|auf den)",
  // (the verb split or misheard by the model: "Navi Gere zum ...", "Dring mich zur ...")
  "na[vw]i\\w*(?: \\w+)? (?:zu[mr]?|nach|in die|ins|an den|auf den)",
  "wie (?:komm|kumm|gelang)\\w* (?:ich|man|wir) (?:am besten |von hier )?(?:zu[mr]?|nach|in die|ins|an den|auf den)",
  "(?:route|weg|der weg) (?:zu[mr]?|nach|in die|ins)",
  "ich (?:will|mochte|muss|mocht) (?:bitte )?(?:zu[mr]?|nach|in die|ins|an den)",
  "(?:navigate|directions|route|the way|get directions) to",
  "(?:take|get|bring|guide) (?:me|us) to",
  "how (?:do|can|would) (?:i|we) get to",
  "how to get to",
  "i (?:want|need|would like|d like) to go to",
].join("|") + ")(?: the)? ");
export function navIntent(q) {
  const m = NAV.exec(q + " ");
  return m ? { nav: true, rest: (q + " ").slice(m[0].length).trim() } : { nav: false, rest: q };
}
function understood(text, ix, { here = [16.3725, 48.2085], catWords = {} } = {}) {
  if (heardNothing(text)) return { kind: "none", text: "" };
  if (latinless(text)) return { kind: "text", text: text.replace(/[\s.!?,;:。！？、،؟]+$/u, "").trim() };
  let q = collapse(navIntent(numbersToDigits(text)).rest.replace(/\b(bitte|please|zeig mir|show me|wo ist|where is|navigiere zu|navigate to)\b/g, " ").replace(/\s+/g, " ").trim());
  if (!q) return { kind: "none", text: "" };
  const fm = FLIGHT_WORDS.exec(q), bare = /^([a-z][a-z0-9]|[0-9][a-z]) ?(\d{1,4})$/.exec(q);
  if (fm || bare) {
    const rest = fm ? q.slice(fm[0].length).split(" ").map((w) => LETTERS[w] ?? w).join("") : q.replace(" ", "");
    const m = /^([a-z][a-z0-9]|[0-9][a-z])(\d{1,4})$/.exec(rest);
    if (m) return { kind: "flight", flight: (m[1] + m[2]).toUpperCase(), text: (m[1] + " " + m[2]).toUpperCase() };
  }
  const lw = LINE_WORDS.exec(q), lq = (lw ? q.slice(lw[0].length) : q).replace(/^u bahn\s*/, "u").replace(/\s+/g, "");
  const line = ix.lines.get(lq) || (/^o\d$/.test(lq) && ix.lines.get("u" + lq.slice(1)));
  if (line && (lw || lq.length <= 4)) return { kind: "line", name: line.n, text: line.n };
  if (new RegExp(NEAR.source).test(q)) {
    const rest = q.replace(NEAR, " ").replace(/\b(eine?[nmr]?|die|der|das|a|an|the|el|la|una?|station|haltestelle)\b/g, " ").replace(/\s+/g, " ").trim();
    for (const [cat, words] of Object.entries(CAT_WORDS)) if (words.includes(rest) || (catWords[cat] || []).includes(rest)) return { kind: "near", cat, text };
    for (const [cat, words] of Object.entries(catWords)) if (words.includes(rest)) return { kind: "near", cat, text };
    // a chain, also misheard ("Villa in der Nähe" is Billa)
    if (rest.length >= 3) {
      if (ix.chains.has(rest)) return { kind: "near", chain: rest, text };
      let bn = null, bs = 0.75;
      for (const [n, c] of ix.chains) { const v = sim(rest.replace(/ /g, ""), n.replace(/ /g, "")); if (v > bs || (v === bs && bn && c > ix.chains.get(bn))) { bs = v; bn = n; } }
      if (bn) return { kind: "near", chain: bn, text };
    }
    q = rest;
  }
  const am = /^(.*\D)\s+(\d{1,4}[a-z]?)$/.exec(q);
  const name = am ? am[1] : q, nr = am ? am[2] : null;
  let hits = bestNames(name, ix, here, nr);
  const plain = fold(name).replace(KIND_WORD, " ").trim();
  let said = name;
  if (plain && plain !== fold(name)) { const h2 = bestNames(plain, ix, here, nr); if (h2.length && (!hits.length || h2[0].score > hits[0].score)) { hits = h2; said = plain; } }
  return hits.length ? { kind: "names", hits, nr: hits[0].e.k === "street" ? nr : null, text, q: said, nrSaid: nr } : { kind: "text", text: text.trim() };
}
// the best reading of a few (a speech model's n best): the first that names something the map knows well, else the first
// opts.prior: the names of a first try that was not taken ("nein", or not understood); a second try counts them too:
// a name heard both times gains, and the first try's readings (opts.priorHyps) come after the second's. opts.not: the
// name said no to. Returns the reading's index too (i: 0 is the model's own best)
export function bestReading(hyps, ix, opts = {}) {
  // (the first reading is the model's own best: when that is nothing, a lower one naming a place would be a guess)
  if (!hyps.length || heardNothing(hyps[0])) return { u: { kind: "none", text: "" }, s: 0, text: "", i: 0 };
  const prior = new Set((opts.prior || []).map((h) => h.e));
  let best = null;
  // (every reading's own best name, for refine(): a lower reading naming another, close name is a reason to ask)
  const all = [];
  [...hyps, ...(opts.priorHyps || [])].forEach((h, i) => {
    const u = understand(h, ix, opts);
    if (u.kind === "names" && i < hyps.length) all.push({ e: u.hits[0].e, score: u.hits[0].score, i, h });
    if (u.kind === "names") {
      if (opts.not) u.hits = u.hits.filter((x) => x.e !== opts.not);
      if (!u.hits.length) { u.kind = "text"; delete u.hits; }
      else if (prior.size) { u.hits = u.hits.map((x) => (prior.has(x.e) ? { ...x, score: x.score + 0.03 } : x)).sort((a, b) => b.score - a.score); }
    }
    const s = (u.kind === "names" ? u.hits[0].score : u.kind === "flight" || u.kind === "line" || u.kind === "near" ? 1 : 0) - 0.04 * i;
    if (!best || s > best.s) best = { u, s, text: h.replace(/[\s.!?,;:。！？、]+$/u, "").trim(), i };
  });
  best.all = all;
  return best;
}

// ---------------------------------------------------------------- names that sound alike
// The sounds of a name with its vowels kept, as German speech blurs them: ä and e, ü, ie and i, ai and ei, eu and äu,
// b and p, d and t, g and k, f, v and w, tz and z, a doubled letter, an h after a vowel, -straße as -str. Two names of
// one key sound the same ("Aignerstraße", "Eignerstraße"); Kölner Phonetik alone also drops the vowels, so "Hammerweg"
// and "Humerweg" share its code (a vowel apart), and both are what a speech model may mix up.
export function vkey(n) {
  return n.toLowerCase().replace(/straße|strasse/g, "str").replace(/ä/g, "e").replace(/ö/g, "e").replace(/ü/g, "i").replace(/ie/g, "i").replace(/y/g, "i")
    .replace(/[eä]u/g, "oi").replace(/[ae][iy]/g, "ai").replace(/ß/g, "s").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "")
    .replace(/ph/g, "f").replace(/th/g, "t").replace(/dt/g, "t").replace(/d/g, "t").replace(/b/g, "p").replace(/ck/g, "k").replace(/g/g, "k").replace(/[vw]/g, "f")
    .replace(/tz|ts|z|c(?=[ei])/g, "ts").replace(/c/g, "k").replace(/qu/g, "kf").replace(/(?<=[aeiou])h/g, "").replace(/(.)\1+/g, "$1");
}
const vk = (e) => (e.v ??= vkey(e.n));
// the names of the same kind that sound like e: { e, same } (same: one key, a homophone; else one or two vowels or
// letters apart with the same consonants), nearest first. Another street of the same name ("Kirchengasse Neubau") is
// not one: site/voice-dialog.mjs choices() asks about those
export function soundsLike(e, ix, max = 3) {
  if (e.k !== "street" && e.k !== "stop") return [];
  const v = vk(e), root = fold(e.n).split(" ")[0], out = [];
  for (const o of ix.list) {
    if (o.k !== e.k || o.p !== e.p || o === e || o.s === e.s || fold(o.n).split(" ")[0] === root) continue;
    const ov = vk(o), same = ov === v;
    if (!same && (ov[0] !== v[0] || Math.abs(ov.length - v.length) > 1 || lev(ov, v) > 2)) continue;
    if (out.some((x) => x.e.n === o.n)) continue;
    out.push({ e: o, same, d: dist([e.x, e.y], [o.x, o.y]) });
  }
  return out.sort((a, b) => b.same - a.same || a.d - b.d).slice(0, max);
}
// a reading with its name put in another's place ("Bring mich zum Hammerweg" -> "Bring mich zum Humerweg"), for the
// recogniser to weigh both against the same recording; the name alone where its words are not found in the reading
export function swapName(reading, said, name) {
  const w = reading.replace(/[.!?,;:]+$/, "").trim().split(/\s+/), want = squash(said || "");
  for (let i = 0; i < w.length && want; i++) for (let j = i + 1; j <= Math.min(w.length, i + 4); j++)
    if (squash(numbersToDigits(w.slice(i, j).join(" "))) === want) return [...w.slice(0, i), name, ...w.slice(j)].join(" ");
  return name;
}
// Close calls between names, after bestReading. The list's names, every reading's best name and the names that sound
// like the first one are weighed against the recording (opts.score(texts) -> log-probabilities: the page's own model
// made to write each name in the reading's place, site/asr-worker.mjs score(); a phone's own recogniser has none):
// - words that name nothing as written ("Brahms Gase"): the names in the order the recording speaks for them
// - a name heard as it is written is never replaced without asking: it stays first, and when the recording speaks for
//   another name (clear), or another that sounds like it stays close (margin), or one that sounds the same exists
//   (the recording cannot tell them apart), both go to the first two rows and b.u.ask =
//   [first, second]: site/voice-dialog.mjs asks "Meinst du A oder B?"
// - unweighed (the phone's recogniser): only names of one sound, or another reading naming the other one, are asked
// opts.here: where the map is (a name far off, beyond the next towns, and much farther than the one heard, is no
// likely mix-up). Measured on 774 recordings of close street names of five cities (docs/voice-search.md).
// w: how much the matching's own score counts beside the recording where the words name nothing as written
// (log-probability per unit of score)
export const CLOSE = { margin: 3, clear: 1.5, far: 25000, max: 4, w: 40 };
const STREETWORD = /(gasse|strasse|str|platz|weg|allee|ring|kai|markt|brucke|zeile|steig|graben|lande|promenade|gurtel)$/;
// a name as said: without the place the index adds to tell two streets of one name apart ("Kirchengasse Neubau")
function spoken(e) {
  const w = e.n.split(" "), k = e.k === "street" ? w.findIndex((x) => STREETWORD.test(fold(x))) : -1;
  return k >= 0 ? w.slice(0, k + 1).join(" ") : e.n;
}
const alike = (a, b) => a.p === b.p || vk(a) === vk(b);
// (one name written two ways, "Josef-Kainz-Straße" and "Josef-Kainz Straße", is one name here)
const nameKey = (e) => squash(spoken(e));
export async function refine(b, ix, opts = {}) {
  const u = b?.u;
  if (!u || u.kind !== "names" || !u.hits?.length) return b;
  const top = u.hits[0], C = { ...CLOSE, ...(opts.close || {}) }, here = opts.here || [top.e.x, top.e.y];
  const exact = squash(u.q || "") === squash(spoken(top.e));
  const cands = new Map();
  const put = (e, score, said) => {
    // (not the name said no to, opts.not: a second try never offers it again)
    if (e.k === "line" || e.k === "city" || (u.nr && e.k !== "street") || e === opts.not) return;
    const c = cands.get(e);
    if (c) { c.said ||= said; return; }
    cands.set(e, { e, score, said, same: e !== top.e && nameKey(e) !== nameKey(top.e) && vk(e) === vk(top.e) });
  };
  for (const h of u.hits) put(h.e, h.score, false);
  for (const r of b.all || []) if (r.score >= 0.85) put(r.e, r.score, r.e !== top.e);
  if (top.e.k === "street" || top.e.k === "stop") for (const x of soundsLike(top.e, ix, 3)) put(x.e, top.score - 0.05, false);
  const dTop = dist(here, [top.e.x, top.e.y]);
  let list = [...cands.values()].filter((c) => c.e === top.e || dist(here, [c.e.x, c.e.y]) < C.far || dist(here, [c.e.x, c.e.y]) < dTop * 2);
  if (list.length < 2) return b;
  // (weighed first, of the four: the name heard, then those of its sound, then those like it, then the list's rest)
  const rank = (c) => (c.e === top.e ? 0 : c.same ? 1 : alike(c.e, top.e) ? 2 : 3);
  list = list.map((c, i) => [c, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map((x) => x[0]);
  let ask = null, weighed = false;
  // (weighed only where it can change something: words that name nothing as written, or a name like the one heard;
  // each name costs a few decoder steps, about 35 ms on a PC)
  if (opts.score && (!exact || list.some((c) => c.e !== top.e && nameKey(c.e) !== nameKey(top.e) && alike(c.e, top.e)))) {
    // (one text per name as said; at most C.max of them, the first one's always)
    const keys = [...new Set(list.map((c) => nameKey(c.e)))].slice(0, C.max), texts = keys.map((k) => spoken(list.find((c) => nameKey(c.e) === k).e));
    const lp = await opts.score(texts.map((n) => swapName(b.text, u.q, n))).catch(() => null);
    if (lp && Number.isFinite(lp[0]) && keys[0] === nameKey(top.e)) {
      weighed = true;
      list = list.filter((c) => keys.includes(nameKey(c.e)));
      for (const c of list) { const v = lp[keys.indexOf(nameKey(c.e))] - lp[0]; c.lp = Number.isFinite(v) ? v + (exact ? 0 : C.w * (c.score - top.score)) : -1e9; }
      // (a stable sort: places of one name keep the order the matching gave them)
      list.sort((a, c) => c.lp - a.lp);
      const other = (c) => nameKey(c.e) !== nameKey(list[0].e);
      if (exact) {
        const best = list[0];
        if (nameKey(best.e) !== nameKey(top.e)) ask = best.lp > C.clear ? [best.e, top.e] : [top.e, best.e];
        else {
          const next = list.find((c) => other(c) && (c.same || (alike(c.e, top.e) && c.lp > -C.margin)));
          if (next) ask = [top.e, next.e];
        }
      } else {
        u.hits = list.map((c) => ({ e: c.e, score: c.score })).concat(u.hits.filter((h) => !list.some((c) => c.e === h.e)));
        const next = list.find((c) => other(c) && (vk(c.e) === vk(list[0].e) || (alike(c.e, list[0].e) && c.lp - list[0].lp > -C.margin)));
        if (next) ask = [list[0].e, next.e];
      }
    }
  }
  if (!weighed) { const c = list.find((x) => x.e !== top.e && nameKey(x.e) !== nameKey(top.e) && (x.same || (x.said && alike(x.e, top.e)))); if (c) ask = [top.e, c.e]; }
  if (!ask) return b;
  // the two first, the rest of the list after them
  const s0 = Math.max(...u.hits.map((h) => h.score));
  u.hits = [{ e: ask[0], score: s0 }, { e: ask[1], score: s0 - 0.001 }, ...u.hits.filter((h) => h.e !== ask[0] && h.e !== ask[1])].slice(0, Math.max(5, u.hits.length));
  u.ask = ask;
  return b;
}
// The names a recogniser of the phone may be told to expect (its contextual strings): the streets and stops nearest
// the map, and the city's stations, at most max of them
export function nearNames(ix, here, max = 100) {
  const pick = ix.list.filter((e) => e.k === "street" || e.k === "stop" || (e.k === "place" && (e.c === "ubahn" || e.c === "bahnhof" || e.c === "fernbahnhof" || e.c === "sehenswert")));
  const seen = new Set(), out = [];
  for (const e of pick.map((e) => [e, dist(here, [e.x, e.y])]).sort((a, c) => a[1] - c[1])) {
    const n = e[0].n.replace(/\s+(Innere Stadt|Leopoldstadt|Landstraße|Wieden|Margareten|Mariahilf|Neubau|Josefstadt|Alsergrund|Favoriten|Simmering|Meidling|Hietzing|Penzing|Rudolfsheim-Fünfhaus|Ottakring|Hernals|Währing|Döbling|Brigittenau|Floridsdorf|Donaustadt|Liesing)$/, "");
    if (seen.has(n)) continue;
    seen.add(n); out.push(n);
    if (out.length >= max) break;
  }
  return out;
}

// names by letters and sounds, the five best different ones above the line
const KIND_BONUS = { place: 0.02, stop: 0.015, street: 0, city: 0.04, line: -1 };
// (a station or a sight is what a name usually means, a bike station or a taxi rank seldom)
const CAT_BONUS = { ubahn: 0.012, fernbahnhof: 0.012, bahnhof: 0.01, sehenswert: 0.01, flughafen: 0.01, tram: 0.004, citybike: -0.015, taxi: -0.015, laden: -0.015 };
export function bestNames(name, ix, here, nr = null, max = 5, floor = 0.78) {
  const s = squash(name), p = phon(name), f = fold(name), m = letters(s);
  if (s.length < 3) return [];
  const top = [];
  for (const e of ix.list) {
    if (nr ? e.k !== "street" : e.k === "line") continue;
    if (Math.abs(e.s.length - s.length) > Math.max(4, s.length * 0.6) && !e.f.startsWith(f + " ") && !e.f.includes(" " + f)) continue;
    const prefix = e.f.startsWith(f + " ") || e.s.startsWith(s);
    if (!prefix && bits(m ^ e.m) > 3 + s.length * 0.35) continue;
    const ss = sim(s, e.s);
    if (ss < 0.55 && !prefix) continue;
    let score = 0.55 * ss + 0.45 * (p.length >= 3 ? sim(p, e.p) : ss);
    if (s.length < 7) score -= 0.06;
    if (prefix) score = Math.max(score, 0.93 - 0.002 * (e.s.length - s.length));
    if (e.k === "city" && p.length >= 2 && p === e.p) score = Math.max(score, 0.86);
    score += (KIND_BONUS[e.k] || 0) + (CAT_BONUS[e.c] || 0);
    score -= Math.min(0.03, dist(here, [e.x, e.y]) / 300000);
    if (score < floor) continue;
    if (top.length < max || score > top[top.length - 1].score) {
      // (one row per name and kind: Schwedenplatz the U-Bahn station, the tram stop and the bikes' station apart, a
      // chain's branches once, the nearest)
      const same = top.findIndex((t) => t.e.n === e.n && t.e.k === e.k && (t.e.c === e.c || e.k !== "place" || ix.chains.has(e.f)));
      if (same >= 0) { if (top[same].score >= score) continue; top.splice(same, 1); }
      top.push({ e, score }); top.sort((a, b) => b.score - a.score); if (top.length > max) top.pop();
    }
  }
  return top;
}
