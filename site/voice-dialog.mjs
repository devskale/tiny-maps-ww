// The voice search's short spoken dialog (docs/voice-search.md; Bogen "tiny vienna", page "Spracheingabe", section
// "Rückfrage im Gespräch"): what to ask after a phrase was heard, and what an answer means. Pure functions, no audio
// and no page: site/voice-search.mjs speaks, listens and shows; scripts/test_voice_dialog.mjs checks these.
//   tier()       how sure the first turn is: act as before, confirm the name once, ask to say it again, or ask which
//                of two names that sound alike ("pair")
//   pairOf()     that question: "Meinst du Hammerweg oder Humerweg?"
//   choices()    two to four places of the same name: what tells them apart, as one spoken question
//   whichOf()    an answer to that question; yesNo(), modeOf() the answers to the other two questions
const Q = new URL(import.meta.url).search;
const M = await import(new URL("./match.mjs" + Q, import.meta.url).href);
const { TALK } = await import(new URL("./voice-dialog-text.mjs" + Q, import.meta.url).href);
const { fold, squash, sim, numbersToDigits, collapse } = M;
export { TALK };

// ---------------------------------------------------------------- how sure the first turn is
// Measured on the bench's stored readings (scripts in /mnt/linux-data/tiny-maps-asr/bench, sim_dialog.mjs; tuned on
// the "set" clips, reported on the held-out ones, docs/voice-search.md):
//   Cs  the model's mean log-probability per token at or above which a strong match needs no question (measured: it
//       does not tell right from wrong matches beyond the noise gate, so it is set low; -0.8 to -1.25 the same)
//   Ss  the match's score at or above which it counts as strong (a name heard as it is written scores 1.0 or more)
//   Ds  how close the heard words must be to the name (letters, 1 = the same) to act without asking; 0.95 would ask
//       about "Weiringergasse" too, and then in 31 to 40 % of clean turns
//   Cl  below this the model barely believes what it wrote: "say it again" (below -1.25 it is noise: silent, as before;
//       rare: 2 of 300 held-out clips)
//   I   1: a name found only in a lower reading of the four needs a question (0: measured, it does not help)
// On the held-out clips "Meinst du ...?" comes in 8 % of clean turns. Alone it changes few wrong places (8 to 8 %, 9
// to 9 %, 13 to 10 %); with the question which of several places (30 % of clean turns) they drop to 2 % (clean), 4 %
// (20 dB SNR) and 7 % (10 dB SNR). Any spoken question: 38 % of clean turns.
export const TIERS = { Cs: -0.8, Ss: 0.8, Ds: 0.8, Cl: -1.0, I: 0 };
// "silent": nothing heard, as before; "sure": act as before; "confirm": "Meinst du ...?"; "again": "Sag es bitte nochmal"
export function tier({ conf, b }, T = TIERS) {
  const u = b?.u;
  if (!u || u.kind === "none" || conf < -1.25) return "silent";
  // (words the map does not know go to the search as typed, as before: people talking nearby are heard as such words,
  // and the map does not talk back to them)
  if (u.kind !== "names") return "sure";
  if (conf < T.Cl) return "again";
  // (two names that sound alike stayed close, site/match.mjs refine(): "Meinst du A oder B?")
  if (u.ask?.length === 2) return "pair";
  const top = u.hits[0], near = sim(squash(u.q || ""), squash(top.e.n));
  // (a house number said but lost on the way: the street matched has no such number, or the match is no street)
  const lost = !!u.nrSaid && !u.nr;
  // (a lower reading of the four that names a place counts when it names it exactly; I: 0 lets any reading count)
  const first = !T.I || !b.i || near >= 0.99;
  return conf >= T.Cs && top.score >= T.Ss && near >= T.Ds && first && !lost ? "sure" : "confirm";
}

// ---------------------------------------------------------------- which of several places of one name
const TRANSIT = { ubahn: 5, fernbahnhof: 4, bahnhof: 4, tram: 2, bus: 1 };
// a street's name without the place the index added to tell it from others of the same name ("Kirchengasse
// Favoriten" is a Kirchengasse): up to the first word that is a street's
const STREET_END = /(gasse|strasse|str|platz|weg|allee|ring|kai|markt|brucke|zeile|steig|graben|lande|promenade|siedlung)$/;
function root(n) {
  const w = fold(n).split(" "), k = w.findIndex((x) => STREET_END.test(x));
  return { f: (k >= 0 ? w.slice(0, k + 1) : w).join(" "), words: k >= 0 ? k + 1 : w.length };
}
const STREET_KIND = [[/platz$/, "platz"], [/gasse$/, "gasse"], [/(strasse|str)$/, "strasse"], [/weg$/, "weg"], [/allee$/, "allee"], [/ring$/, "ring"], [/kai$/, "kai"], [/markt$/, "markt"], [/brucke$/, "brucke"]];
// the words an answer may use for a kind, German and English (both: an English speaker in Wien says "U-Bahn" too)
const KIND_WORDS = {
  ubahn: ["u bahn", "ubahn", "u bahn station", "station", "u station", "subway", "underground", "metro", "tube", "underground station"],
  bahnhof: ["bahnhof", "station", "railway station", "train station", "zug", "train"],
  tram: ["strassenbahn", "bim", "tram", "tram stop", "strassenbahn haltestelle", "station"],
  bus: ["bus", "bushaltestelle", "bus stop", "autobus"],
  stop: ["haltestelle", "stop", "station"],
  platz: ["platz", "square", "der platz", "the square", "plaza"], gasse: ["gasse", "street", "strasse"], strasse: ["strasse", "street", "road"],
  weg: ["weg", "path", "way"], allee: ["allee", "avenue"], ring: ["ring", "ring road"], kai: ["kai", "embankment", "quay"], markt: ["markt", "market"],
  brucke: ["brucke", "bridge"], street: ["strasse", "street", "gasse", "road"], city: ["stadt", "city", "town"],
};
// items: the list's rows as app.js makes them from the matched names ({ name, pos, n: the index's name, k, c, score,
// label: the kind as shown, place: the address register's place for a street with a house number }). opts.district(pos):
// { nr, name } of a district of Wien, or null. Returns { n } (how many different places; no question unless 2 to 4)
// and, for 2 to 4, { head, choices: [{ item, say, words, district }], say, dim }
export function choices(items, { lang = "de", district = () => null, nr = null } = {}) {
  const T = TALK[lang] || TALK.de;
  const scored = items.filter((it) => Number.isFinite(it.score) && it.n && it.c !== "citybike");
  if (!scored.length) return { n: 0 };
  const top = scored[0], base = root(top.n).f;
  const same = scored.filter((it) => it.score >= top.score - 0.12 && root(it.n).f === base);
  // a stop and the station of the same name, a few hundred metres apart, are one place to go to
  const groups = [];
  for (const it of same) {
    // (two names of one street that lead to the same house are one place)
    if (it.k === "street" && groups.some((x) => x.item.k === "street" && metres(x.item.pos, it.pos) < 30)) continue;
    const t = it.k === "stop" ? 0.5 : TRANSIT[it.c];
    const g = t !== undefined && groups.find((x) => x.transit !== undefined && fold(x.item.n) === fold(it.n) && metres(x.item.pos, it.pos) < 400);
    if (g) { if (t > g.transit) { g.item = it; g.transit = t; } continue; }
    groups.push({ item: it, transit: t });
  }
  if (groups.length < 2 || groups.length > 4) return { n: groups.length };
  const kindOf = (g) => {
    const it = g.item;
    if (g.transit !== undefined) return it.k === "stop" ? "stop" : it.c === "fernbahnhof" ? "bahnhof" : it.c;
    if (it.k === "street") { const f = fold(it.n).split(" ")[0] === base.split(" ")[0] ? squash(base) : squash(it.n); return (STREET_KIND.find(([re]) => re.test(f)) || [, "street"])[1]; }
    if (it.k === "city") return "city";
    return "cat:" + (it.c || it.label || "");
  };
  // what tells each place apart: its kind when that differs from the others', else where it is, else its row
  const kinds = groups.map(kindOf), placeOf = groups.map((g) => whereIs(g.item, base, district));
  const unique = (arr, i) => arr[i] && arr.filter((x) => x && key(x) === key(arr[i])).length === 1;
  const key = (x) => (typeof x === "string" ? x : x.nr ? "d" + x.nr : "p" + fold(x.name));
  const out = groups.map((g, i) => {
    const words = [];
    const k = kinds[i], p = placeOf[i];
    let say = null, dim = null;
    if (unique(kinds, i)) { dim = "kind"; say = T.kinds[k] || (g.item.label || "").split(",")[0].trim(); }
    else if (unique(placeOf, i)) { dim = "place"; say = p.nr ? T.district.replace("{nth}", T.nth[p.nr - 1] || String(p.nr)) : T.in.replace("{place}", p.name); }
    if (!say) { dim = "row"; say = T.row.replace("{n}", T.numbers[i]); }
    if (k.startsWith("cat:")) words.push(...[g.item.label || "", k.slice(4), ...Object.values(TALK).map((x) => (x.kinds[k] || "").replace(/^(der|die|das|the) /i, ""))].flatMap((w) => fold(w).split(" ").filter((x) => x.length > 2)));
    else words.push(...(KIND_WORDS[k] || []));
    if (p?.nr) words.push(`${p.nr} bezirk`, `bezirk ${p.nr}`, `${p.nr}`, `district ${p.nr}`, `${p.nr} district`);
    if (p?.name) words.push(...fold(p.name).split(" ").filter((x) => x.length > 2), fold(p.name));
    return { item: g.item, say, words: [...new Set(words)], district: p?.nr || null, kind: k, dim };
  });
  // (articles only when every choice has one: "die U-Bahn-Station oder der Platz", else "U-Bahn-Station oder Museum")
  if (out.some((o) => o.dim === "kind" && !/^(der|die|das|the) /i.test(o.say))) for (const o of out) if (o.dim === "kind") o.say = o.say.replace(/^(der|die|das|den|the) /i, "");
  // "im siebten oder im zehnten Bezirk": the word Bezirk once, at the end
  if (out.every((o) => o.dim === "place" && o.district)) out.forEach((o, i) => { if (i < out.length - 1) o.say = T.districtShort.replace("{nth}", T.nth[o.district - 1]); });
  const head = top.n.split(" ").slice(0, root(top.n).words).join(" ") + (nr ? " " + nr : "");
  return { n: groups.length, head, choices: out, say: `${head}: ${joinOr(out.map((o) => o.say), T)}?` };
}
export const joinOr = (parts, T) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} ${T.or} ${parts[parts.length - 1]}`);
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110540);
// where a place is: a district of Wien by its postcode or its place on the map, else the town of its address, else the
// words its name has beyond the shared name ("Kirchengasse Favoriten")
function whereIs(it, base, district) {
  const extra = fold(it.n).startsWith(base + " ") ? fold(it.n).slice(base.length).trim() : "";
  const named = extra ? it.n.split(" ").slice(-extra.split(" ").length).join(" ") : null;
  const pc = /\b1(\d\d)0 Wien\b/.exec(it.place || "");
  if (pc && +pc[1] >= 1 && +pc[1] <= 23) return { nr: +pc[1], name: named || DISTRICTS[+pc[1] - 1] };
  if (it.place && !/\bWien\b/.test(it.place)) return { name: it.place.replace(/^\d{4}\s+/, "") };
  const d = district(it.pos);
  if (d?.nr) return { nr: d.nr, name: named || d.name };
  if (named) return { name: named };
  return null;
}
// ---------------------------------------------------------------- which of two names that sound alike
// items: the two rows site/match.mjs refine() put first (as for choices()). The answer is heard by the same recogniser
// that mixed the names up, so saying a name again decides nothing: names of one sound are told apart by their district
// or town, else by the letter that differs ("Aignerstraße mit a oder Eignerstraße mit e?"), and the answer is a number
// ("eins", "der zweite"), "ja" (the first), "nein" (the second), the place, or a tap.
export function pairOf(items, { lang = "de", district = () => null } = {}) {
  const T = TALK[lang] || TALK.de, [a, b] = items;
  const same = M.vkey(a.n || a.name) === M.vkey(b.n || b.name);
  const places = items.map((it) => whereIs(it, fold(it.n || it.name), district));
  const key = (p) => (p ? (p.nr ? "d" + p.nr : "p" + fold(p.name)) : null);
  const apart = places.every(Boolean) && key(places[0]) !== key(places[1]);
  let tails = ["", ""];
  if (same && apart) tails = places.map((p) => " " + (p.nr ? T.district.replace("{nth}", T.nth[p.nr - 1] || String(p.nr)) : T.in.replace("{place}", p.name)));
  else if (same) { const d = differs(a.name, b.name); if (d) tails = d.map((x) => " " + T.spelt.replace("{x}", x)); }
  const choices = items.map((it, i) => ({ item: it, say: it.name + tails[i], dim: "pair", district: null,
    words: same && apart ? [...new Set(fold(places[i].name || "").split(" ").filter((x) => x.length > 2))] : [] }));
  return { n: 2, choices, say: T.pair.replace("{a}", choices[0].say).replace("{b}", choices[1].say) };
}
// the letters two spellings differ in, when that is one or two letters each ("e", "ä"); else null
function differs(a, b) {
  const x = a.toLowerCase(), y = b.toLowerCase();
  let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++;
  let j = 0; while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  const p = x.slice(i, x.length - j), q = y.slice(i, y.length - j);
  return p && q && p.length <= 2 && q.length <= 2 && /^\p{L}+$/u.test(p + q) ? [p, q] : null;
}
const DISTRICTS = ["Innere Stadt", "Leopoldstadt", "Landstraße", "Wieden", "Margareten", "Mariahilf", "Neubau", "Josefstadt", "Alsergrund", "Favoriten", "Simmering",
  "Meidling", "Hietzing", "Penzing", "Rudolfsheim-Fünfhaus", "Ottakring", "Hernals", "Währing", "Döbling", "Brigittenau", "Floridsdorf", "Donaustadt", "Liesing"];

// ---------------------------------------------------------------- answers
// the readings of an answer (the model's four), each folded, with numbers as digits and a phrase said twice once
const clean = (readings) => [...new Set(readings.map((r) => collapse(numbersToDigits(r || ""))).filter(Boolean))];
const has = (text, phrase) => (" " + text + " ").includes(" " + phrase + " ");
// a word close to a keyword ("Uban" is U-Bahn, "Verbrechen" is abbrechen): letters, for words of five letters and more
const fuzzy = (text, word, floor = 0.75) => word.length >= 4 && text.split(" ").some((w) => w.length >= 3 && sim(w, word) >= floor);
const CANCEL = /\b(abbrechen|abbruch|stopp|stop|beenden|vergiss es|keine?s?|nichts davon|cancel|never ?mind|forget it|none|nothing)\b/;
const ANY = /\b(egal|ist egal|irgendein\w*|beliebig|whatever|any|either|doesn t matter|dont care|don t care)\b/;
const YES = /\b(ja|jo|jawohl|genau|richtig|stimmt|passt|korrekt|yes|yeah|yep|yup|correct|right|exactly|sure)\b/;
const NO = /\b(nein|na|ne|nee|nö|no|nope|falsch|wrong|not that)\b/;
// ordinals: "der erste", "die zweite", "im siebten", "the third", "number two"
const DE_ORD = { erst: 1, zweit: 2, dritt: 3, viert: 4, funft: 5, sechst: 6, siebt: 7, siebent: 7, acht: 8, neunt: 9, zehnt: 10, elft: 11, zwolft: 12 };
const EN_ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13,
  fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, last: -1 };
function ordinal(w) {
  if (w in EN_ORD) return EN_ORD[w];
  if (/^\d+(st|nd|rd|th)$/.test(w)) return parseInt(w, 10);
  if (/^letzt/.test(w)) return -1;
  const m = /^([a-z]+?)(?:e|en|er|es|em)$/.exec(w);
  if (!m) return null;
  let s = m[1];
  if (s in DE_ORD) return DE_ORD[s];
  // "dreizehnte", "zwanzigste", "dreiundzwanzigste": the number word before -te / -ste ("eine" is no ordinal)
  if (!/t$/.test(s)) return null;
  s = s.replace(/s?t$/, "");
  const d = numbersToDigits(s);
  return /^\d+$/.test(d) ? +d : null;
}
// the numbers in a reading: { n, ord } for "2", "zwei", "zweite", "nummer zwei", "the second one"
function numbersIn(text) {
  const out = [];
  for (const w of text.split(" ")) {
    if (/^\d+$/.test(w)) out.push({ n: +w, ord: false });
    else { const o = ordinal(w); if (o) out.push({ n: o, ord: true }); }
  }
  return out;
}
// an answer to "A, B oder C?": { pick: index } | { any: true } | { cancel: true } | null (not understood)
export function whichOf(readings, choices) {
  for (const t of clean(readings)) {
    // the words that tell them apart ("U-Bahn", "Platz", "Neubau"); a word two choices share decides nothing
    const hit = choices.map((c, i) => (c.words.some((w) => has(t, w) || (w.length >= 5 && !w.includes(" ") && fuzzy(t, w, 0.8))) ? i : -1)).filter((i) => i >= 0);
    if (hit.length === 1) return { pick: hit[0] };
    // a district: "siebter Bezirk", "im zehnten", "Bezirk 7"
    const nums = numbersIn(t);
    for (const { n } of nums) { const i = choices.findIndex((c) => c.district === n); if (i >= 0 && (has(t, "bezirk") || has(t, "district") || choices.every((c) => c.district))) return { pick: i }; }
    // a row: "eins", "der zweite", "number three", "der letzte"
    for (const { n } of nums) { if (n === -1) return { pick: choices.length - 1 }; if (n >= 1 && n <= choices.length) return { pick: n - 1 }; }
    if (CANCEL.test(t) || fuzzy(t, "abbrechen")) return { cancel: true };
    if (ANY.test(t)) return { any: true };
    if (YES.test(t)) return { pick: 0 };
    if (NO.test(t) && choices.length === 2) return { pick: 1 };
  }
  return null;
}
// "Meinst du ...?": "yes" | "no" | "cancel" | null
export function yesNo(readings) {
  for (const t of clean(readings)) {
    const y = t.search(YES), n = t.search(NO);
    if (y >= 0 && (n < 0 || y < n)) return "yes";
    if (n >= 0) return "no";
    if (CANCEL.test(t) || fuzzy(t, "abbrechen")) return "cancel";
  }
  return null;
}
// "Zu Fuß, mit den Öffis oder mit dem Auto?": a mode of the planner (fuss, oeffi, auto, rad) | "any" | "cancel" | null
const MODE_WORDS = {
  fuss: ["zu fuss", "fuss", "zufuss", "gehen", "gehe", "laufen", "spazieren", "on foot", "foot", "walk", "walking", "by foot"],
  oeffi: ["offis", "offi", "oeffis", "offentlich", "offentlichen", "offentliche", "offentlichen verkehrsmitteln", "u bahn", "ubahn", "bim", "strassenbahn", "bus",
    "public transport", "public transportation", "transit", "public", "tram", "subway", "underground", "metro"],
  auto: ["auto", "mit dem auto", "wagen", "pkw", "car", "by car", "drive", "driving"],
  rad: ["rad", "fahrrad", "radl", "radfahren", "bike", "bicycle", "cycling", "cycle"],
};
export function modeOf(readings, modes) {
  for (const t of clean(readings)) {
    const hit = modes.filter((m) => MODE_WORDS[m].some((w) => has(t, w)) || (m === "oeffi" && fuzzy(t, "offis", 0.7)));
    if (hit.length === 1) return hit[0];
    const nums = numbersIn(t);
    for (const { n } of nums) if (n >= 1 && n <= modes.length) return modes[n - 1];
    if (CANCEL.test(t) || fuzzy(t, "abbrechen")) return "cancel";
    if (ANY.test(t)) return "any";
  }
  return null;
}
// the spoken question for the ways there: only the modes the planner offers here, in this order
export function modeQuestion(modes, lang = "de") {
  const T = TALK[lang] || TALK.de, said = ["fuss", "oeffi", "auto"].filter((m) => modes.includes(m));
  const s = joinOr(said.map((m) => T.modes[m]), T);
  return said.length > 1 ? s[0].toUpperCase() + s.slice(1) + "?" : null;
}
// "Sag eins oder zwei."
export function repeatQuestion(n, lang = "de") {
  const T = TALK[lang] || TALK.de;
  return T.repeat.replace("{numbers}", joinOr(T.numbers.slice(0, n), T));
}
