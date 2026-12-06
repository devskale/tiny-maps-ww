// The sound of flying along (Mitfliegen), all made here with WebAudio: no sound files, so nothing to license.
// - the engines and the cabin by kind: a turbofan's roar and fan whine (the A320neo and 737 MAX with their buzz on
//   spool-up), a wide body deeper, a turboprop's drone at its blade-pass frequency with harmonics, a business jet's
//   rear-engine whine, a helicopter's rotor thump; spooled up on the take-off roll and the climb, steady in cruise,
//   at idle coming down, the reverse thrust's roar on the roll-out down to 70 knots, the A320ceo's power transfer unit
//   barking once on the ground after landing; a soft cabin hum under it all
// - the wheels: the runway's rumble and the knocks of its centre-line lights with the speed on the take-off roll and
//   the landing, quiet at once on lift-off; the gear coming up after take-off and going down on the approach; the
//   touchdown (the tyres' short squeal, the gear taking the weight, the nose wheel after), the spoilers' rush and the
//   brakes on the roll-out. From the readings: on the ground or not, the ground speed, the height as drawn
// - the two-tone cabin chime, and a sentence of the map's own voice through a cabin PA: a telephone band, the small
//   speakers' peaks, a compressor, a little saturation, the next speakers down the aisle and a short room, the line's
//   hiss and 400 Hz mains while it is open, a pop on and off; the engines a little lower meanwhile
// - in the cockpit: the autopilot's disconnect cue on final (an Airbus's quick rising trumpet notes, a Boeing's
//   wailing siren, a short two-tone for others) and the height callouts as short tones
// Quiet: the whole of it at about a sixth of full scale. Made only when flying along starts (inside its tap).
// - the announcements' words (cabinWords): every number, time and height written out in words, the places with
//   their German or English names, the airlines by their brand; what the voice hears is plain words and commas

/* ---------- the announcements' words ---------- */
// Written out here rather than left to a voice's own text rules: the words are the same whatever model says them
// (tiny-voca-de now, its next version, the English voice), and a voice cannot drop or misread a digit it never sees.
const DE_ONES = ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf",
  "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"];
const DE_TENS = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
export function deNumber(n) {
  n = Math.round(n);
  if (n < 0) return "minus " + deNumber(-n);
  if (n < 20) return DE_ONES[n];
  if (n < 100) { const o = n % 10; return (o ? (o === 1 ? "ein" : DE_ONES[o]) + "und" : "") + DE_TENS[Math.floor(n / 10)]; }
  if (n < 1000) { const h = Math.floor(n / 100), r = n % 100; return (h === 1 ? "ein" : DE_ONES[h]) + "hundert" + (r ? deNumber(r) : ""); }
  const k = Math.floor(n / 1000), r = n % 1000;
  return (k === 1 ? "ein" : deNumber(k)) + "tausend" + (r ? deNumber(r) : "");
}
const EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
export function enNumber(n) {
  n = Math.round(n);
  if (n < 0) return "minus " + enNumber(-n);
  if (n < 20) return EN_ONES[n];
  if (n < 100) return EN_TENS[Math.floor(n / 10)] + (n % 10 ? "-" + EN_ONES[n % 10] : "");
  if (n < 1000) return EN_ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " and " + enNumber(n % 100) : "");
  return enNumber(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? (n % 1000 < 100 ? " and " : " ") + enNumber(n % 1000) : "");
}
// a duration: "eine Stunde und zwanzig Minuten", "twenty-five minutes"; to five minutes once it is half an hour or more
export function sayDuration(sec, lang) {
  let all = Math.max(1, Math.round(sec / 60));
  if (all >= 30) all = Math.round(all / 5) * 5;
  const h = Math.floor(all / 60), m = all % 60, de = lang === "de";
  const hours = h && (de ? (h === 1 ? "eine Stunde" : `${deNumber(h)} Stunden`) : h === 1 ? "one hour" : `${enNumber(h)} hours`);
  const mins = m && (de ? (m === 1 ? "eine Minute" : `${deNumber(m)} Minuten`) : m === 1 ? "one minute" : `${enNumber(m)} minutes`);
  return [hours, mins].filter(Boolean).join(de ? " und " : " and ");
}
// a clock time as a crew says it: "vierzehn Uhr fünf", "five past two in the afternoon"
export function sayClock(h, m, lang) {
  if (lang === "de") return `${h === 1 ? "ein" : deNumber(h)} Uhr${m ? " " + deNumber(m) : ""}`;
  if (m === 0 && h === 0) return "midnight";
  if (m === 0 && h === 12) return "twelve noon";
  const to = m > 30, hh = (to ? h + 1 : h) % 24, h12 = hh % 12 || 12, mm = to ? 60 - m : m;
  const part = hh === 0 && !to ? "" : hh < 5 || hh >= 22 ? " at night" : hh < 12 ? " in the morning" : hh < 18 ? " in the afternoon" : " in the evening";
  if (m === 0) return `${enNumber(h12)} o'clock${part}`;
  const lead = mm === 15 ? "a quarter" : mm === 30 ? "half" : mm % 5 ? `${enNumber(mm)} minute${mm === 1 ? "" : "s"}` : enNumber(mm);
  return `${lead} ${to ? "to" : "past"} ${hh === 0 ? "midnight" : hh === 12 ? "noon" : enNumber(h12)}${hh === 0 || hh === 12 ? "" : part}`;
}
// the hour and minute now in a time zone
export function clockIn(tz, now = new Date()) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "numeric", hourCycle: "h23", timeZone: tz }).formatToParts(now).map((x) => [x.type, x.value]));
    return { h: Number(p.hour) % 24, m: Number(p.minute) };
  } catch { return null; }
}
// a height, said "rund": German in metres to the five hundred ("elftausendfünfhundert Metern"), English in feet to the
// thousand
export function sayHeight(ft, lang) {
  if (lang === "de") { const m = Math.round((ft * 0.3048) / 500) * 500; return `${deNumber(m)} Metern`; }
  return `${enNumber(Math.round(ft / 1000) * 1000)} feet`;
}
// places as the relay names them (relay/airports.json and world-airports.json: English, local, or with the airport's
// own place after a slash or in brackets) with the name a German or English crew uses; checked against those files
const DE_PLACE = { Vienna: "Wien", Munich: "München", Prague: "Prag", Milan: "Mailand", Milano: "Mailand", Rome: "Rom", Roma: "Rom",
  Venezia: "Venedig", Venice: "Venedig", Brussels: "Brüssel", Bruxelles: "Brüssel", Copenhagen: "Kopenhagen", Lisbon: "Lissabon",
  Lisboa: "Lissabon", Athens: "Athen", Bucharest: "Bukarest", Warsaw: "Warschau", Kiev: "Kiew", Kyiv: "Kiew", Belgrade: "Belgrad",
  "Frankfurt-am-Main": "Frankfurt", "Frankfurt am Main": "Frankfurt", "Chişinău": "Chisinau", "Chișinău": "Chisinau", Cologne: "Köln",
  Nuremberg: "Nürnberg", Hanover: "Hannover", Moscow: "Moskau", Naples: "Neapel", Napoli: "Neapel", Florence: "Florenz",
  Firenze: "Florenz", Geneva: "Genf", "Genève": "Genf", Torino: "Turin", Genova: "Genua", Krakow: "Krakau", "Kraków": "Krakau",
  Gothenburg: "Göteborg", Seville: "Sevilla", Cairo: "Kairo", Tenerife: "Teneriffa", Larnaca: "Larnaka", Corfu: "Korfu",
  Kerkyra: "Korfu", Rhodes: "Rhodos", Crete: "Kreta", "Santorini Island": "Santorin", Santorini: "Santorin", Nicosia: "Nikosia",
  Antwerp: "Antwerpen", Strasbourg: "Straßburg", Nice: "Nizza", Trieste: "Triest", Bolzano: "Bozen", "Gdańsk": "Danzig",
  "Wrocław": "Breslau", "Poznań": "Posen", Katowice: "Kattowitz", Zurich: "Zürich", "Bâle": "Basel", Luxembourg: "Luxemburg",
  Beijing: "Peking", Tokyo: "Tokio", "Saint Petersburg": "Sankt Petersburg", "St. Petersburg": "Sankt Petersburg",
  "Palma De Mallorca": "Palma de Mallorca", "The Hague": "Den Haag" };
const EN_PLACE = { Wien: "Vienna", Venezia: "Venice", Belgrad: "Belgrade", "Frankfurt-am-Main": "Frankfurt", "Frankfurt am Main": "Frankfurt",
  "Zürich": "Zurich", Kiev: "Kyiv", "Chişinău": "Chisinau", "Chișinău": "Chisinau", "München": "Munich", Prag: "Prague",
  Bruxelles: "Brussels", "Genève": "Geneva", "Kraków": "Krakow", "Palma De Mallorca": "Palma de Mallorca", "Düsseldorf": "Dusseldorf",
  "Köln": "Cologne", "Nürnberg": "Nuremberg", "Malmö": "Malmo", "Göteborg": "Gothenburg", "Málaga": "Malaga", Napoli: "Naples",
  Milano: "Milan", Roma: "Rome", Torino: "Turin", Firenze: "Florence", Genova: "Genoa", Lisboa: "Lisbon", Kerkyra: "Corfu",
  "Santorini Island": "Santorini", "Bâle": "Basel", "Gdańsk": "Gdansk", "Wrocław": "Wroclaw", "Poznań": "Poznan" };
export function placeWords(city, lang) {
  city = String(city || "").trim();
  if (!city) return "";
  // ("Frankfurt am Main (Lautzenhausen)", "Bâle / Mulhouse", "Birmingham, West Midlands": the place itself)
  const own = city.replace(/\s*\([^)]*\)/g, "").split(/\s*[/,]\s*/)[0].trim() || city, M = lang === "de" ? DE_PLACE : EN_PLACE;
  return M[city] || M[own] || own.replace(/-am-/g, " am ");
}
// an airline as its crew names it: the brand without the operating company's country or legal form ("Wizz Air Malta"
// is Wizz Air, "Lauda Europe" Lauda, "easyJet Europe" easyJet); two- and three-letter codes letter by letter
const BRAND = { "Scandinavian Airlines System": "SAS", "Scandinavian Airlines": "SAS", "KLM Royal Dutch Airlines": "KLM",
  "Swiss International Air Lines": "Swiss", "Deutsche Lufthansa": "Lufthansa", "TAP Air Portugal": "TAP Air Portugal",
  "Air Baltic": "airBaltic", "Norwegian Air Shuttle": "Norwegian", "Norwegian Air International": "Norwegian",
  "Turk Hava Yollari": "Turkish Airlines", "British Airways": "British Airways", "LOT Polish Airlines": "LOT" };
const SUFFIX = /\s+(Hungary|Malta|UK|Europe|Austria|Switzerland|Abu Dhabi|Germany|Ltd\.?|Limited|GmbH|AG|S\.?A\.?|SpA|DAC|Inc\.?|PLC|plc|Co\.?)$/;
const LETTERS_DE = { A: "A", B: "Be", C: "Ze", D: "De", E: "E", F: "Eff", G: "Ge", H: "Ha", I: "I", J: "Jott", K: "Ka", L: "Ell", M: "Emm",
  N: "Enn", O: "O", P: "Pe", Q: "Ku", R: "Err", S: "Ess", T: "Te", U: "U", V: "Vau", W: "We", X: "Ix", Y: "Ypsilon", Z: "Zett" };
export function airlineWords(name, lang) {
  let s = String(name || "").trim();
  if (!s) return "";
  s = BRAND[s] || s;
  for (let k = 0; k < 2; k++) s = s.replace(SUFFIX, "");
  // a code of capitals (KLM, SAS, TAP, LOT, DHL, UPS) said letter by letter, as passengers hear it; LOT is a word
  return s.split(/\s+/).map((w) => (/^[A-Z]{2,4}$/.test(w) && w !== "LOT" && w !== "TAP"
    ? [...w].map((c) => (lang === "de" ? LETTERS_DE[c] : c)).join(" ")
    : w)).join(" ");
}
// the sentences, with what is known and nothing made up. facts: airline, city (as named), tz (the destination's time
// zone), left (seconds of flight left), ft (the height now). German and English; other languages have none (chime only)
// (the in-flight ones, in the order of a flight: the seat belt sign off after the climb through 10,000 ft (the cabin
// crew), the captain's welcome once level, the service, the captain at the top of descent, the crew before landing,
// the welcome at the destination (see cabinNext); climb and cruise are the older wording, no longer said)
const SAY = {
  de: {
    belts: () => "Meine Damen und Herren, der Kapitän hat die Anschnallzeichen ausgeschaltet. Bitte lassen Sie Ihren Gurt am Platz trotzdem locker geschlossen.",
    welcome: (x) => `Guten Tag, meine Damen und Herren, hier spricht Ihr Kapitän. Herzlich willkommen an Bord${x.airline ? ` von ${x.airline}` : ""}${x.city ? `, auf unserem Flug nach ${x.city}` : ""}.${x.height ? ` Wir fliegen in rund ${x.height}.` : ""}${x.left}${x.local}`,
    service: (x) => x.lowcost ? "Meine Damen und Herren, in wenigen Minuten kommen wir mit unserem Bordverkauf zu Ihnen. Sie können Getränke, Snacks und weitere Artikel kaufen."
      : "Meine Damen und Herren, in wenigen Minuten beginnen wir mit unserem Service. Wir bieten Ihnen Getränke und einen kleinen Snack an.",
    climb: (x) => `Meine Damen und Herren, willkommen an Bord${x.airline ? ` von ${x.airline}` : ""}${x.city ? `, auf unserem Flug nach ${x.city}` : ""}.${x.left}`,
    cruise: (x) => `Wir haben unsere Reiseflughöhe${x.height ? ` von rund ${x.height}` : ""} erreicht.${x.local}`,
    descent: (x) => `Meine Damen und Herren, hier spricht noch einmal Ihr Kapitän. Wir haben den Sinkflug${x.city ? ` nach ${x.city}` : ""} begonnen.${x.land} Bitte kehren Sie an Ihre Plätze zurück, die Anschnallzeichen werden in Kürze eingeschaltet.`,
    approach: () => "Kabinenpersonal, bitte für die Landung vorbereiten.",
    landed: (x) => `Willkommen in ${x.city}.${x.local} Bitte bleiben Sie angeschnallt sitzen, bis die Anschnallzeichen erloschen sind.`,
    disarm: () => "Kabinenpersonal, Türen in Parkposition, und Gegenkontrolle.",
    deboard: (x) => `Meine Damen und Herren, wir haben unsere Parkposition erreicht. Bitte nehmen Sie beim Aussteigen Ihr gesamtes Handgepäck mit. Wir wünschen Ihnen einen angenehmen Aufenthalt${x.city ? ` in ${x.city}` : ""}, und danken Ihnen, dass Sie mit uns geflogen sind.`,
    land: (t) => ` Wir landen in etwa ${t.replace(/^eine /, "einer ").replace(/ eine Minute$/, " einer Minute")}.`,
    goaround: () => "Meine Damen und Herren, wir sind durchgestartet und setzen in wenigen Minuten erneut zur Landung an.",
    left: (t) => ` Die restliche Flugzeit beträgt etwa ${t}.`,
    local: (t) => ` Die Ortszeit ist ${t}.`,
  },
  en: {
    belts: () => "Ladies and gentlemen, the captain has switched off the seat belt sign. While you are seated, please keep your seat belt loosely fastened.",
    welcome: (x) => `Good day, ladies and gentlemen, this is your captain speaking. Welcome aboard${x.airline ? ` this ${x.airline} flight` : x.city ? " our flight" : ""}${x.city ? ` to ${x.city}` : ""}.${x.height ? ` We are flying at ${x.height}.` : ""}${x.left}${x.local}`,
    service: (x) => x.lowcost ? "Ladies and gentlemen, in a few minutes we will come through the cabin with our onboard sales. You can buy drinks, snacks and more."
      : "Ladies and gentlemen, in a few minutes we will begin our service, with drinks and a small snack.",
    climb: (x) => `Ladies and gentlemen, welcome aboard${x.airline ? ` this ${x.airline} flight` : x.city ? " our flight" : ""}${x.city ? ` to ${x.city}` : ""}.${x.left}`,
    cruise: (x) => `We have reached our cruising altitude${x.height ? ` of ${x.height}` : ""}.${x.local}`,
    descent: (x) => `Ladies and gentlemen, this is your captain again. We have begun our descent${x.city ? ` to ${x.city}` : ""}.${x.land} Please return to your seats, the seat belt sign will be switched on shortly.`,
    approach: () => "Cabin crew, please prepare for landing.",
    landed: (x) => `Welcome to ${x.city}.${x.local} Please remain seated, with your seat belt fastened, until the seat belt sign is switched off.`,
    disarm: () => "Cabin crew, disarm doors and cross-check.",
    deboard: (x) => `Ladies and gentlemen, we have reached our parking position. Please take all your belongings with you as you leave the aircraft. We wish you a pleasant stay${x.city ? ` in ${x.city}` : ""}, and thank you for flying with us.`,
    land: (t) => ` We expect to land in about ${t}.`,
    goaround: () => "Ladies and gentlemen, we have gone around and will be landing again in a few minutes.",
    left: (t) => ` The remaining flight time is about ${t}.`,
    local: (t) => ` The local time is ${t}.`,
  },
};
// Austrian places the English voice leaves to the German one (en.mjs: a capitalised word it does not know); every
// other name in an English sentence is written small, so the English voice says it (Vienna, Paris, Ryanair)
// (and names the English voice's letter rules get wrong, written as they sound; checked with a speech recogniser)
const EN_SAY = { lauda: "louder", mallorca: "mayorka", eurowings: "euro wings" };
const AT_NAMES = new Set(["Salzburg", "Graz", "Linz", "Innsbruck", "Klagenfurt", "Bregenz", "Altenrhein", "Friedrichshafen"]);
export function cabinWords(lang, key, facts = {}) {
  const S = SAY[lang];
  if (!S?.[key]) return "";
  const clock = facts.tz ? clockIn(facts.tz, facts.now) : null;
  const x = {
    ...cabinNames(lang, facts.airline, facts.city),
    height: facts.ft > 5000 ? sayHeight(facts.ft, lang) : "",
    left: facts.left > 300 ? S.left(sayDuration(facts.left, lang)) : "",
    land: facts.left > 120 ? S.land(sayDuration(facts.left, lang)) : "",
    lowcost: /^(RYR|EZY|EJU|EZS|WZZ|WMT|WUK|WAZ|LDM|VLG|EWG)/.test(facts.cs || ""),
    local: clock ? S.local(sayClock(clock.h, clock.m, lang)) : "",
  };
  if (key === "landed" && !x.city) return "";
  return S[key](x).replace(/\s+/g, " ").trim();
}
// V1 and VR, knots, typical for a type at a usual take-off weight (round figures of the kind published for these
// types; not this flight's, which depend on its weight, the runway and the weather)
const VSPEEDS = [[/^(A318|A319|A320|A20N|A19N)$/, 140, 145], [/^(A321|A21N)$/, 150, 155], [/^(B736|B737|B738|B38M|B37M)$/, 145, 150],
  [/^(B739|B39M|B3XM)$/, 150, 155], [/^(B77|B78|A35)/, 152, 158], [/^(A33|A34)/, 145, 150], [/^(B74|A38)/, 160, 165], [/^(B75|B76)/, 140, 145],
  [/^(BCS1|BCS3)$/, 125, 130], [/^(E17|E19|E29|E75)/, 125, 130], [/^CRJ/, 135, 140], [/^DH8/, 110, 115], [/^AT[47]/, 105, 110]];
export function takeoffSpeeds(type = "", kind = "fan") {
  for (const [re, v1, vr] of VSPEEDS) if (re.test(type)) return { v1, vr };
  return kind === "prop" ? { v1: 100, vr: 105 } : kind === "biz" ? { v1: 120, vr: 125 } : { v1: 140, vr: 145 };
}
// which of the cabin's announcements are due, twice a second (pure: s keeps what was said and when, as app.js's
// cabinSay writes it: said, saidAt, paAt; and its own climbLow, levelFor). In the air, spaced as on a real flight, at
// least 75 s apart, about six on an hour's flight: the seat belt sign off after the climb through 10,000 ft, the
// captain's welcome after a minute level above it, the service four minutes later unless the descent is near (25
// min), the captain at the top of descent, the crew readied for landing before the callouts start (2,600 ft above the
// ground), the welcome at the gate; a go-around. Turbulence: none, there is no real signal for it
export function cabinNext(s, o) {
  const out = [], said = s.said || new Set(), gap = o.now - (s.paAt || 0) > 75000;
  if (!o.ground && o.ft < 9000 && o.vr > 300) s.climbLow = true;
  s.levelFor = !o.ground && o.ft > 10000 && Math.abs(o.vr) < 400 ? (s.levelFor || 0) + 0.5 : 0;
  if (gap && !said.has("belts") && s.climbLow && !o.ground && o.ft > 10000 && o.vr > 0) out.push("belts");
  else if (gap && !said.has("welcome") && s.levelFor > 60 && o.ph !== "descent" && o.ph !== "approach") out.push("welcome");
  else if (gap && said.has("welcome") && o.now - (s.saidAt?.welcome ?? o.now) > 240000 && s.levelFor > 0 && (!o.left || o.left > 1500)) out.push("service");
  if (o.ph === "descent" && o.now - (s.paAt || 0) > 30000 && (said.has("welcome") || said.has("belts"))) out.push("descent");
  if ((o.landing || (o.ph === "approach" && o.near)) && o.h > 800) out.push("approach");
  if (o.ground && said.has("approach") && o.gs < 40 && o.city) out.push("landed");
  if (o.ph === "goaround") out.push("goaround");
  return out.filter((k) => !said.has(k));
}
// the airline and the place as the announcements say them (also for site/departure.mjs)
export function cabinNames(lang, airline, city) {
  const x = { airline: airlineWords(airline, lang), city: placeWords(city, lang) };
  if (lang === "en") {
    // (single capitals of a code stay: the voice says them as letters, and too short for the German voice)
    const small = (w) => { const l = w.toLowerCase(); return EN_SAY[l] ?? l; };
    if (x.airline) x.airline = x.airline.replace(/\p{L}{2,}/gu, small);
    if (x.city && !AT_NAMES.has(x.city)) x.city = x.city.replace(/\p{L}{2,}/gu, small);
  }
  return x;
}

const noiseBuf = (ctx, sec, brown = false) => {
  const n = Math.round(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; d[i] = brown ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w; }
  return b;
};
const loop = (ctx, buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };

// the kind of engine sound: by model id (site/aircraft.mjs's SPEC) and class
export function engineKind(model = "", cls = "N", type = "") {
  if (cls === "H" || /^heli/.test(model)) return "heli";
  if (/^(dh8|at[47]|atr|kingair|caravan|pc12|tbm|c172|pa28|da4|single)/i.test(model)) return "prop";
  if (/^biz/.test(model)) return "biz";
  // (four engines: the 747, the A340 and the A380, whose engines beat slowly against each other)
  if (/^(B74|A34|A38)/.test(type)) return "quad";
  if (cls === "W") return "wide";
  if (/^(A20N|A21N|A19N|B38M|B39M|B3XM|B37M)$/.test(type)) return "neo";
  if (/^(A318|A319|A320|A321)$/.test(type)) return "ceo";
  return "fan";
}

// ctx: an AudioContext of the caller's (an OfflineAudioContext renders the whole of it to a file, for checks)
export function createCabin({ volume = 0.16, ctx = null } = {}) {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  const realtime = typeof OfflineAudioContext === "undefined" || !(ctx instanceof OfflineAudioContext);
  if (realtime) ctx.resume?.()?.catch?.(() => {});
  // (a phone kept cool: one white and one brown noise for all that hisses and rumbles, the oscillators of an engine
  // kind started only for that kind, the anti-skid's wobble only from a touchdown, the PA's mains only while it
  // speaks; the whole context suspended while muted or the page is hidden, and every source stopped on close)
  const live = [], started = new Set();
  const once = (...nodes) => { for (const n of nodes) if (!started.has(n)) { started.add(n); n.start(); live.push(n); } };
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  // the engines, the hum and the wheels on a bus of their own: it gives way a little while the PA speaks
  const eng = ctx.createGain();
  eng.connect(master);
  // (the sound's parts by where they come from: the fans' whine and buzz and a propeller from the front of the engines,
  // the exhaust's roar from behind them, the rest (the hum, the wheels, the gear, the air) from the aircraft as a
  // whole. Outside they are placed round the camera, in the cockpit heard through the hull; see listen())
  const engF = ctx.createGain(), engB = ctx.createGain(), engBody = ctx.createGain();
  const white = noiseBuf(ctx, 2), brown = noiseBuf(ctx, 3, true), whiteSrc = loop(ctx, white), brownSrc = loop(ctx, brown);
  live.push(whiteSrc, brownSrc);
  // the cabin's hum: brown noise below 220 Hz
  const hum = ctx.createGain(), humLp = ctx.createBiquadFilter();
  humLp.type = "lowpass"; humLp.frequency.value = 220; hum.gain.value = 0.35;
  brownSrc.connect(humLp).connect(hum).connect(engBody);
  // the engines: a roar (noise, low-passed), a whine (two detuned oscillators through a band-pass), a buzz (the neo's,
  // a sawtooth wobbling), a drone (a turboprop's, a sawtooth at blade-pass), a thump (a rotor's, noise pulsed)
  const roar = ctx.createGain(), roarLp = ctx.createBiquadFilter();
  roarLp.type = "lowpass"; roar.gain.value = 0;
  whiteSrc.connect(roarLp).connect(roar).connect(engB);
  const whine = ctx.createGain(), whineBp = ctx.createBiquadFilter(), w1 = ctx.createOscillator(), w2 = ctx.createOscillator();
  whineBp.type = "bandpass"; whineBp.Q.value = 6; whine.gain.value = 0;
  w1.type = w2.type = "sawtooth"; w1.connect(whineBp); w2.connect(whineBp); whineBp.connect(whine).connect(engF);
  const buzz = ctx.createGain(), bz = ctx.createOscillator(), bzLfo = ctx.createOscillator(), bzDepth = ctx.createGain(), bzLp = ctx.createBiquadFilter();
  bz.type = "sawtooth"; bzLfo.frequency.value = 7; bzDepth.gain.value = 12; bzLfo.connect(bzDepth).connect(bz.frequency);
  bzLp.type = "lowpass"; bzLp.frequency.value = 900; buzz.gain.value = 0;
  bz.connect(bzLp).connect(buzz).connect(engF);
  const drone = ctx.createGain(), dr = ctx.createOscillator(), drLp = ctx.createBiquadFilter();
  dr.type = "sawtooth"; drLp.type = "lowpass"; drLp.frequency.value = 600; drone.gain.value = 0;
  dr.connect(drLp).connect(drone).connect(engF);
  const thump = ctx.createGain(), thLp = ctx.createBiquadFilter(), thAm = ctx.createGain(), thLfo = ctx.createOscillator(), thDepth = ctx.createGain();
  thLp.type = "lowpass"; thLp.frequency.value = 180; thump.gain.value = 0; thAm.gain.value = 0.5;
  thLfo.type = "square"; thLfo.frequency.value = 21; thDepth.gain.value = 0.5; thLfo.connect(thDepth).connect(thAm.gain);
  brownSrc.connect(thLp).connect(thAm).connect(thump).connect(engBody);
  // (the sources an engine kind needs, started once it is known)
  // the fan's buzz-saw at high power (a fan's tips over the speed of sound make a comb of tones at the shaft's
  // turning rate, 70 to 90 Hz at take-off: the CFM56's rasp on the A320 and the 737 as they roll), a second propeller
  // a little off the first (their beat, the turboprop's "wow"), the other two engines of four a hair off the first two
  const saw = ctx.createGain(), sw = ctx.createOscillator(), swBp = ctx.createBiquadFilter();
  sw.type = "sawtooth"; swBp.type = "bandpass"; swBp.frequency.value = 520; swBp.Q.value = 0.8; saw.gain.value = 0;
  sw.connect(swBp).connect(saw).connect(engF);
  const dr2 = ctx.createOscillator();
  dr2.type = "sawtooth"; dr2.connect(drLp);
  const w3 = ctx.createOscillator(), w4 = ctx.createOscillator();
  w3.type = w4.type = "sawtooth"; w3.connect(whineBp); w4.connect(whineBp);
  const startFor = (k) => {
    if (k === "fan" || k === "neo" || k === "ceo" || k === "wide" || k === "quad" || k === "biz") once(w1, w2);
    if (k === "fan" || k === "ceo" || k === "wide" || k === "quad") once(sw);
    if (k === "quad") once(w3, w4);
    if (k === "neo") once(bz, bzLfo);
    if (k === "prop") once(dr, dr2);
    if (k === "heli") once(thLfo);
  };
  // the wheels: the runway's rumble (brown noise below 140 Hz and the tyres' roar round 400 Hz, with the speed), a knock for every centre-line light run
  // over (one every 15 m: a loop of one knock a second, played faster with the speed), the brakes (a dull roar round
  // 250 Hz, the anti-skid working it at 9 Hz) and the air on the spoilers and the lowered gear (a broad rush)
  const rumble = ctx.createGain(), ruLp = ctx.createBiquadFilter();
  ruLp.type = "lowpass"; ruLp.frequency.value = 140; rumble.gain.value = 0;
  brownSrc.connect(ruLp).connect(rumble).connect(engBody);
  const knockBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), kd = knockBuf.getChannelData(0);
  for (let i = 0; i < kd.length * 0.09; i++) { const t = i / ctx.sampleRate; kd[i] = Math.exp(-t / 0.018) * (Math.sin(2 * Math.PI * 75 * t) + 0.35 * (Math.random() * 2 - 1) * Math.exp(-t / 0.004)); }
  const knocks = ctx.createGain(), knLp = ctx.createBiquadFilter(), knSrc = ctx.createBufferSource();
  knLp.type = "lowpass"; knLp.frequency.value = 420; knocks.gain.value = 0;
  knSrc.buffer = knockBuf; knSrc.loop = true; knSrc.playbackRate.value = 0.5; knSrc.connect(knLp).connect(knocks).connect(engBody);
  const tyres = ctx.createGain(), tyBp = ctx.createBiquadFilter();
  tyBp.type = "bandpass"; tyBp.frequency.value = 420; tyBp.Q.value = 0.7; tyres.gain.value = 0;
  whiteSrc.connect(tyBp).connect(tyres).connect(engBody);
  const brake = ctx.createGain(), brBp = ctx.createBiquadFilter(), brAm = ctx.createGain(), brLfo = ctx.createOscillator(), brDepth = ctx.createGain();
  brBp.type = "bandpass"; brBp.frequency.value = 250; brBp.Q.value = 0.8; brake.gain.value = 0; brAm.gain.value = 0.8;
  brLfo.frequency.value = 9; brDepth.gain.value = 0.2; brLfo.connect(brDepth).connect(brAm.gain);
  whiteSrc.connect(brBp).connect(brAm).connect(brake).connect(engBody);
  const rush = ctx.createGain(), rushBp = ctx.createBiquadFilter();
  rushBp.type = "bandpass"; rushBp.frequency.value = 600; rushBp.Q.value = 0.5; rush.gain.value = 0;
  whiteSrc.connect(rushBp).connect(rush).connect(engBody);


  /* where it is heard from (listen(), from app.js ten to twelve times a second):
     - outside (the chase and the side view): the engines placed round the camera, the fans' whine louder from the front
       of the aircraft and the roar from behind (each a cone), quieter and duller with the distance (the air takes the
       highs), the whine a little higher or lower as the camera nears or leaves it (Doppler); HRTF on a computer, the
       cheaper equal-power panning on a phone
     - inside (the cockpit): the engines through the hull (below about 1.1 kHz, 24 dB an octave, the lows a little up), the slipstream's hiss
       with the speed, the avionics' fans and 400 Hz; the callouts and cues dry on top; the cabin's PA faint through the
       door
     The two are crossfaded over half a second; the path not heard is taken out of the graph after it, so a phone does
     not work on it */
  const phone = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const mkPan = (inner, outer, og) => {
    const p = ctx.createPanner();
    p.panningModel = phone ? "equalpower" : "HRTF"; p.distanceModel = "inverse"; p.refDistance = 150; p.maxDistance = 20000; p.rolloffFactor = 1;
    p.coneInnerAngle = inner; p.coneOuterAngle = outer; p.coneOuterGain = og;
    return p;
  };
  const panF = mkPan(120, 280, 0.35), panB = mkPan(120, 280, 0.45), panC = mkPan(360, 360, 1), absorb = ctx.createBiquadFilter(), outG = ctx.createGain();
  absorb.type = "lowpass"; absorb.frequency.value = 16000; outG.gain.value = 1.25;
  panF.connect(absorb); panB.connect(absorb); panC.connect(absorb); absorb.connect(outG).connect(eng);
  const inLp = ctx.createBiquadFilter(), inLow = ctx.createBiquadFilter(), inG = ctx.createGain();
  inLp.type = "lowpass"; inLp.frequency.value = 1100; inLp.Q.value = 0.6; inLow.type = "lowshelf"; inLow.frequency.value = 160; inLow.gain.value = 5; inG.gain.value = 0;
  const inLp2 = ctx.createBiquadFilter(); inLp2.type = "lowpass"; inLp2.frequency.value = 1300;
  inLp.connect(inLp2).connect(inLow).connect(inG).connect(eng);
  const slip = ctx.createGain(), slipBp = ctx.createBiquadFilter(), avG = ctx.createGain(), avBp = ctx.createBiquadFilter(), av400 = ctx.createOscillator(), av400g = ctx.createGain();
  slipBp.type = "bandpass"; slipBp.frequency.value = 650; slipBp.Q.value = 0.7; slip.gain.value = 0;
  const slipLp = ctx.createBiquadFilter(); slipLp.type = "lowpass"; slipLp.frequency.value = 1600;
  whiteSrc.connect(slipBp).connect(slipLp).connect(slip).connect(inG);
  avBp.type = "bandpass"; avBp.frequency.value = 240; avBp.Q.value = 1.2; avG.gain.value = 0.25; av400.type = "triangle"; av400.frequency.value = 400; av400g.gain.value = 0.004;
  brownSrc.connect(avBp).connect(avG); av400.connect(av400g).connect(avG); avG.connect(inG);
  const routes = { outside: [[engF, panF], [engB, panB], [engBody, panC]], inside: [[engF, inLp], [engB, inLp], [engBody, inLp]] };
  let mode = "", modeAt = 0, dPrev = null, vr = 0;
  for (const [a, b] of routes.outside) a.connect(b);
  mode = "outside";
  function setMode(m) {
    if (m === mode) return;
    const old = mode, token = ++modeAt, t = ctx.currentTime;
    mode = m;
    for (const [a, b] of routes[m]) a.connect(b);
    if (m === "inside") once(av400);
    (m === "inside" ? inG : outG).gain.setTargetAtTime(m === "inside" ? 0.85 : 1.25, t, 0.15);
    gearBus.gain.setTargetAtTime(m === "inside" ? 1.6 : 0.6, t, 0.15);
    (m === "inside" ? outG : inG).gain.setTargetAtTime(0, t, 0.15);
    paBus.gain.setTargetAtTime(m === "inside" ? 0.3 : 0.55, t, 0.15); paLp.frequency.setTargetAtTime(m === "inside" ? 1600 : 18000, t, 0.15);
    for (const x of [w1, w2, w3, w4, bz, dr, dr2, sw]) x.detune.setTargetAtTime(0, t, 0.2);
    const drop = () => { if (token !== modeAt) return; for (const [a, b] of routes[old]) { try { a.disconnect(b); } catch {} } };
    if (realtime) setTimeout(drop, 700); else drop();
  }
  const setP = (param, v, t) => param.setTargetAtTime(v, t, 0.06);
  // view: "chase", "side" or "cockpit"; ear: the aircraft as seen from the camera, metres east, north and up; hdg: its
  // heading; bearing and pitch: the camera's (the map's: pitch 0 looks down, 90 at the horizon); v: its speed, m/s
  // size: the aircraft's length (m): a bigger aircraft's engines are louder, and the chase camera stands further back
  // from it (an A380's 73 m put it 5 dB below an A320 by distance alone)
  function listen({ view = "chase", ear = null, hdg = 0, bearing = 0, pitch = 60, v = 0, size = 38 } = {}) {
    const ref = 150 * Math.max(1, Math.min(2.2, (size || 38) / 38));
    if (panF.refDistance !== ref) for (const p of [panF, panB, panC]) p.refDistance = ref;
    if (muted || closed) return;
    const t = ctx.currentTime, inside = view === "cockpit";
    setMode(inside ? "inside" : "outside");
    if (inside) { setP(slip.gain, Math.min(0.35, 0.3 * (v / 130) ** 2), t); return; }
    setP(slip.gain, 0, t);
    if (!ear) return;
    // (Web Audio's axes: x east, y up, z south; the listener at the camera, turned as it looks)
    const R = Math.PI / 180, b = bearing * R, pt = pitch * R, L = ctx.listener;
    const fw = [Math.sin(b) * Math.sin(pt), -Math.cos(pt), -Math.cos(b) * Math.sin(pt)], up = [Math.sin(b) * Math.cos(pt), Math.sin(pt), -Math.cos(b) * Math.cos(pt)];
    if (L.forwardX) { setP(L.forwardX, fw[0], t); setP(L.forwardY, fw[1], t); setP(L.forwardZ, fw[2], t); setP(L.upX, up[0], t); setP(L.upY, up[1], t); setP(L.upZ, up[2], t); }
    else L.setOrientation?.(...fw, ...up);
    const x = ear[0], y = ear[2], z = -ear[1], h = hdg * R, o = [Math.sin(h), 0, -Math.cos(h)];
    for (const [p, k] of [[panF, 1], [panB, -1], [panC, 0]]) {
      if (p.positionX) { setP(p.positionX, x, t); setP(p.positionY, y, t); setP(p.positionZ, z, t); } else p.setPosition?.(x, y, z);
      if (!k) continue;
      if (p.orientationX) { setP(p.orientationX, o[0] * k, t); setP(p.orientationY, 0, t); setP(p.orientationZ, o[2] * k, t); } else p.setOrientation?.(o[0] * k, 0, o[2] * k);
    }
    // (the air: the highs fade with the distance, about half of what is above 5 kHz gone at a kilometre)
    const d = Math.hypot(x, y, z), now = realtime ? performance.now() / 1000 : t;
    absorb.frequency.setTargetAtTime(Math.max(1500, 16000 * Math.exp(-d / 1100)), t, 0.1);
    // (Doppler on the tones: the rate the distance changes at, eased; a few cents to a few tens as the camera swings)
    // (the rate held to what a camera does, 25 m/s: a wheel notch or a pinch moves it at once, and that is no Doppler)
    if (dPrev && now - dPrev[1] > 0.02) vr += (Math.max(-25, Math.min(25, (d - dPrev[0]) / (now - dPrev[1]))) - vr) * 0.5;
    dPrev = [d, now];
    const cents = 1200 * Math.log2(343 / (343 + vr));
    for (const w of [w1, w2, w3, w4, bz, dr, dr2, sw]) w.detune.setTargetAtTime(cents, t, 0.1);
  }

  let kind = "fan", lastPhase = "", ptuDone = false, wasGround = null, seenAir = false, tdAt = -1, tdDone = false, gearDown = false, gearHigh = false, offAt = -1, speeds = [], lastH = null;
  const glide = (param, v, t = 1.5) => param.setTargetAtTime(v, ctx.currentTime, t / 3);
  // the engines at a phase: their spool (0 idle .. 1 take-off power); the wheels and the landing from the readings:
  // ground (on the ground or not), gs (ground speed, knots), h (height above the field, metres, as drawn)
  function phase(p, { ground = false, gs = 0, h = null, gear = null, gearDown = null, gearT = null } = {}) {
    // (now: the audio clock, for scheduling; t: a clock that runs on while the context is suspended, for the state)
    const now = ctx.currentTime, t = realtime ? performance.now() / 1000 : now, kt = gs || 0, ms = kt * 0.5144, quiet = muted;
    startFor(kind);
    // (the touchdown: the first reading on the ground after one in the air, or the drawn wheels at the runway first,
    // as they often are: the readings may say "ground" ten or twenty seconds late; once, until it is well up in the
    // air again. On the ground from then on as heard, whatever the readings say. The lift-off: the readings in the
    // air, or the drawn wheels 3 m up. The drawn touchdown only as the wheels come down through 0.8 m from up to 30 m:
    // an aircraft already on the runway when flying along starts is on it without a sound. Muted: the state kept,
    // nothing played, so nothing waits in the suspended context to sound when it is on again)
    const down = h != null && h < 0.8, crossed = down && lastH != null && lastH >= 0.8 && lastH < 30;
    if (!lastPhase && !ground && down) tdDone = true;
    if (!ground && h != null && h > 60) { seenAir = true; tdDone = false; }
    if (!ground) seenAir = seenAir || wasGround === false || (h != null && h > 15);
    const descending = p === "approach" || p === "descent" || lastPhase === "approach" || lastPhase === "rollout";
    if (seenAir && !tdDone && kt > 40 && ((ground && wasGround === false) || (!ground && descending && crossed))) { tdDone = true; tdAt = t; if (!quiet) touchdown(kt); }
    const gnd = ground ? tdDone || !(h != null && h > 3) : tdDone && down;
    if (gnd && !ground && p === "approach") p = kt > 40 ? "rollout" : "taxi";
    if (!gnd && wasGround === true && kt > 50) { offAt = t; if (!quiet) liftoff(); }
    // (the gear lowered on the approach, about 2,000 ft above the field: a clunk, then the air on it)
    if (!ground && h != null && h > 650) gearHigh = true;
    if (gear == null && gearHigh && !ground && p === "approach" && h != null && h < 600 && !gearDown) { gearDown = true; if (!quiet) clunk(now + 0.2, 0.5); }
    // (the drawn gear, where the page gives it (0 up .. 1 down): its sounds as it moves, and the air on it while down)
    if (gear != null) gearMove(gear, gearDown ?? gear > 0.5, gearT, ground, kt, quiet);
    if (!ground && h != null && h > 900) gearDown = false;
    const sinceTd = tdAt >= 0 ? t - tdAt : 1e9, rolling = gnd && kt > 2;
    // (the engines must run: rolling faster than a tug pushes, or in the air, whatever the departure's sounds missed)
    if (engOff && (kt > 25 || !ground)) enginesOn();
    // (the start over by now on the clock that runs on: running, whatever of its schedule a suspended context still holds)
    if (startAt != null && t - startAt > 100) enginesOn();
    // (the take-off roll from its start: on the ground, gaining more than 2.5 knots a second over the last two
    // seconds, as no taxiing aircraft does; the page calls it taxiing until 40 knots)
    speeds.push([t, kt]); while (speeds.length > 1 && t - speeds[0][0] > 2.2) speeds.shift();
    const gain = speeds.length > 1 && t - speeds[0][0] > 1 ? (kt - speeds[0][1]) / (t - speeds[0][0]) : 0;
    if (gnd && (p === "taxi" || p === "parked") && gain > 2.5 && kt > 10 && sinceTd > 60) p = "takeoff";
    if (quiet) { wasGround = gnd; lastPhase = p; lastH = h; return; }
    const spool = { takeoff: 1, climb: 0.88, cruise: 0.74, descent: 0.3, approach: 0.5, rollout: 0.35, taxi: 0.22, parked: 0.05, goaround: 1 }[p] ?? 0.5;
    // (reverse thrust: from a second and a half after the touchdown, full down to 70 knots, then back to idle)
    const rev = gnd && sinceTd > 1.5 && sinceTd < 40 && kt > 70 ? 1 : 0;
    const big = kind === "wide" || kind === "quad", deep = big ? 0.65 : 1, slow = p === "takeoff" || p === "goaround" ? 3 : rev ? 2 : 6;
    const fan = kind === "fan" || kind === "neo" || kind === "ceo" || big || kind === "biz";
    glide(roar.gain, fan ? (0.25 + 0.75 * spool) * (rev ? 2 : 1) * (kind === "biz" ? 0.5 : 1) : kind === "prop" ? (0.25 + 0.3 * spool) * (rev ? 1.6 : 1) : 0.3, slow);
    glide(roarLp.frequency, (fan ? 500 + 1600 * (rev ? 0.9 : spool) : 400) * deep * (mode === "inside" ? 1 : 1.6), slow);
    const wf = (kind === "biz" ? 3800 : big ? 1500 : 2400) * (0.55 + 0.45 * (rev ? 0.8 : spool));
    // (the core's whine follows the throttle faster than the fan's roar: N2 before N1)
    glide(w1.frequency, wf, slow * 0.6); glide(w2.frequency, wf * (kind === "quad" ? 1.0012 : 1.006), slow * 0.6); glide(whineBp.frequency, wf, slow * 0.6);
    if (kind === "quad") { glide(w3.frequency, wf * 0.9993, slow * 0.6); glide(w4.frequency, wf * 1.0021, slow * 0.6); }
    // (the buzz-saw: only near full power, with the shaft's rate)
    glide(sw.frequency, (big ? 45 : 60) + (big ? 25 : 30) * (rev ? 0.8 : spool), slow); glide(saw.gain, fan && kind !== "neo" && kind !== "biz" && spool > 0.8 && !rev ? 0.35 * (spool - 0.8) : 0, slow);
    glide(whine.gain, fan ? (kind === "biz" ? 0.16 : kind === "quad" ? 0.045 : 0.07) * (0.3 + (rev ? 0.8 : spool)) : 0, slow);
    // (the neo's and the MAX's buzz: strongest on the spool-up)
    glide(bz.frequency, 140 + 160 * spool, slow); glide(buzz.gain, kind === "neo" && spool > 0.6 ? 0.05 * spool : 0, 2);
    // (a turboprop: 82 to 102 Hz blade-pass at take-off power, a little lower in cruise)
    glide(dr.frequency, 70 + 30 * spool, slow); glide(dr2.frequency, 70.8 + 30 * spool, slow); glide(drone.gain, kind === "prop" ? 0.12 + 0.12 * spool : 0, slow);
    glide(thump.gain, kind === "heli" ? 0.9 : 0, 2);
    // (the big engines' low rumble: the GE90's and the Trent's, more of the hum)
    glide(hum.gain, (gnd && p === "parked" ? 0.15 : 0.35) * (big ? 1.5 : 1), 4);
    // (the wheels: rumble and knocks with the speed on the ground, gone at once on lift-off; a helicopter has none)
    const wheels = rolling && kind !== "heli" ? Math.min(1, kt / 140) : 0;
    if (wheels) once(knSrc);
    glide(rumble.gain, 0.9 * wheels ** 1.2, gnd ? 0.6 : 0.25);
    glide(knocks.gain, 0.5 * wheels, gnd ? 0.6 : 0.25);
    glide(tyres.gain, 0.09 * wheels, gnd ? 0.6 : 0.25);
    knSrc.playbackRate.setTargetAtTime(Math.max(0.3, ms / 15), now, 0.2);
    // (the brakes: from two seconds after the touchdown until walking pace; the spoilers' rush while it is fast)
    glide(brake.gain, gnd && sinceTd > 2 && sinceTd < 90 && kt > 8 ? 0.12 + 0.18 * Math.min(1, kt / 100) : 0, 1);
    glide(rush.gain, (gnd && sinceTd < 60 && kt > 60 ? 0.16 * Math.min(1, kt / 130) : 0) + (!gnd && gearDown && gearAt == null ? 0.05 : 0), gnd ? 0.8 : 3);
    // (the A320ceo's power transfer unit barks once on the ground after landing)
    if (kind === "ceo" && p === "taxi" && lastPhase === "rollout" && !ptuDone) { ptuDone = true; bark(); }
    wasGround = gnd; lastPhase = p; lastH = h;
  }
  /* the engines started at the stand (the departure, site/departure.mjs): before it only the APU runs (a turbine's
     whine round 430 Hz and its air); then one engine after the other, about 45 s apart: the bleed air's hiss, the
     starter turning the engine up (a whine rising over half a minute), the light-off (a deep swell of rumble) and the
     engine's own sound coming up to idle. enginesOff() at the stand, engineStart() at the pushback, enginesOn() when it
     rolls off without one being seen */
  let apu = null;
  function apuOn(on, at = ctx.currentTime) {
    if (on && !apu) {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
      o.type = "triangle"; o.frequency.value = 430; o2.type = "sine"; o2.frequency.value = 862; bp.type = "bandpass"; bp.frequency.value = 1200; bp.Q.value = 1;
      // (louder than before: with the engines off at the stand the APU and the air conditioning packs it feeds are
      // all there is to hear, and at a tenth of the engines' level a phone gave nothing: "no sound" at the gate)
      const og = ctx.createGain(); og.gain.value = 0.12; o.connect(og); o2.connect(og); og.connect(g); whiteSrc.connect(bp).connect(ng).connect(g); ng.gain.value = 0.3;
      const pk = ctx.createBiquadFilter(), pg = ctx.createGain(); pk.type = "bandpass"; pk.frequency.value = 2600; pk.Q.value = 0.6; pg.gain.value = 0.22; whiteSrc.connect(pk).connect(pg).connect(g);
      g.gain.value = 0; g.gain.setTargetAtTime(1, at, 1); g.connect(engBody); o.start(); o2.start();
      apu = { g, o, o2 };
    } else if (!on && apu) {
      const a = apu; apu = null;
      a.g.gain.setTargetAtTime(0, at, 3);
      a.o.stop(at + 15); a.o2.stop(at + 15);
    }
  }
  // (engOff: off and not being started; startAt: the start's beginning on a clock that runs on while the context is
  // suspended: one muted or hidden through it is simply running when it comes back)
  let engOff = false, startAt = null;
  function enginesOff() { engF.gain.cancelScheduledValues(0); engB.gain.cancelScheduledValues(0); engF.gain.value = 0; engB.gain.value = 0; apuOn(true); engOff = true; }
  function enginesOn() {
    const t = ctx.currentTime;
    engOff = false; startAt = null;
    for (const g of [engF.gain, engB.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(1, t, 0.8); }
    apuOn(false, t + 30);
  }
  function engineStart() {
    const t0 = ctx.currentTime + 1;
    engOff = false; startAt = realtime ? performance.now() / 1000 : t0;
    apuOn(true);
    for (let i = 0; i < 2; i++) {
      const t = t0 + i * 45;
      // (bleed air)
      const bp = ctx.createBiquadFilter(), bg = ctx.createGain();
      bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 0.8;
      bg.gain.value = 0; bg.gain.setValueAtTime(0, t); bg.gain.setTargetAtTime(0.1, t, 0.6); bg.gain.setTargetAtTime(0, t + 34, 1.5);
      whiteSrc.connect(bp).connect(bg).connect(engBody);
      setTimeout(() => { try { whiteSrc.disconnect(bp); } catch {} }, (t - ctx.currentTime + 45) * 1000);
      // (the starter: a whine rising as the engine turns faster)
      const o = ctx.createOscillator(), og = ctx.createGain(), obp = ctx.createBiquadFilter();
      o.type = "sawtooth"; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(1500, t + 32);
      obp.type = "bandpass"; obp.Q.value = 4; obp.frequency.setValueAtTime(240, t); obp.frequency.exponentialRampToValueAtTime(3000, t + 32);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.05, t + 3); og.gain.setValueAtTime(0.05, t + 30); og.gain.linearRampToValueAtTime(0, t + 38);
      o.connect(obp).connect(og).connect(engBody); o.start(t); o.stop(t + 39);
      // (light-off: the fuel lit, a deep swell)
      const n = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), ng = ctx.createGain();
      n.buffer = brown; n.loop = true; lp.type = "lowpass"; lp.frequency.value = 160;
      ng.gain.setValueAtTime(0, t + 14); ng.gain.linearRampToValueAtTime(0.9, t + 15.5); ng.gain.setTargetAtTime(0, t + 16, 1.2);
      n.connect(lp).connect(ng).connect(engBody); n.start(t + 14, Math.random()); n.stop(t + 22);
      // (the engine's own sound up to idle, half of it each)
      for (const g of [engF.gain, engB.gain]) { g.setValueAtTime(i / 2, t + 14); g.linearRampToValueAtTime((i + 1) / 2, t + 38); }
    }
    apuOn(false, t0 + 45 + 70);
  }
  // the radio (the simulated tower and the crew's readback): a narrow band, hard clipping, the carrier's hiss while it
  // transmits, the squelch's click and burst at the end
  const radioIn = ctx.createGain(), radioHiss = ctx.createGain();
  {
    const f = (type, freq, q = 0.707, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; b.gain.value = g; return b; };
    const drive = ctx.createGain(), sat = ctx.createWaveShaper(), curve = new Float32Array(1024), out = ctx.createGain();
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(3.5 * x) / Math.tanh(3.5); }
    sat.curve = curve; drive.gain.value = 3; out.gain.value = 0.9; radioHiss.gain.value = 0;
    radioIn.connect(f("highpass", 450)).connect(f("highpass", 450)).connect(f("lowpass", 2700)).connect(f("lowpass", 2700))
      .connect(f("peaking", 1500, 1, 5)).connect(drive).connect(sat).connect(f("lowpass", 3000)).connect(out).connect(master);
    whiteSrc.connect(f("bandpass", 1800, 0.6)).connect(radioHiss).connect(out);
  }
  const radioNow = [];
  function radioStop() { for (const s of radioNow.splice(0)) { try { s.stop(); } catch {} } radioHiss.gain.setTargetAtTime(0, ctx.currentTime, 0.01); }
  function radio(samples, rate, at = ctx.currentTime + 0.05) {
    const b = ctx.createBuffer(1, samples.length, rate);
    b.copyToChannel(samples instanceof Float32Array ? samples : Float32Array.from(samples), 0);
    const s = ctx.createBufferSource(), end = at + 0.12 + b.duration;
    s.buffer = b; s.connect(radioIn); s.start(at + 0.12); radioNow.push(s); s.onended = () => radioNow.splice(radioNow.indexOf(s) >>> 0, 1);
    radioHiss.gain.setTargetAtTime(0.02, at, 0.005); radioHiss.gain.setTargetAtTime(0, end + 0.05, 0.005);
    // (the squelch: a click as the carrier comes, a short burst of noise as it goes)
    const burst = (t, len, level) => { const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = white; g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); n.connect(g).connect(radioIn); n.start(t, Math.random(), len + 0.01); };
    burst(at, 0.015, 0.4); burst(end + 0.05, 0.09, 0.25);
    return end + 0.15;
  }

  // a short low knock: a gear leg, a door
  function clunk(t, level = 1, f = 85) {
    const o = ctx.createOscillator(), g = ctx.createGain(), n = ctx.createBufferSource(), ng = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 * level, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    n.buffer = white; lp.type = "lowpass"; lp.frequency.value = 700;
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.7 * level, t + 0.004); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(engBody); n.connect(lp).connect(ng).connect(engBody);
    o.start(t); o.stop(t + 0.45); n.start(t, Math.random()); n.stop(t + 0.25);
  }
  // the tyres meeting the runway: a short squeal (noise round 1.5 kHz and a falling tone, muffled by the cabin), the
  // two main gears a moment apart, the thump of the gear taking the weight, the nose wheel a second and a half later
  function touchdown(kt) {
    once(brLfo);
    const t0 = ctx.currentTime + 0.02, firm = Math.min(1, 0.6 + kt / 400);
    for (const [dt, side] of [[0, 1], [0.06, 0.8]]) {
      const t = t0 + dt, n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = white; bp.type = "bandpass"; bp.frequency.setValueAtTime(1700, t); bp.frequency.exponentialRampToValueAtTime(900, t + 0.16); bp.Q.value = 1.4;
      lp.type = "lowpass"; lp.frequency.value = 2600;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.6 * side * firm, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      n.connect(bp).connect(lp).connect(g).connect(engBody); n.start(t, Math.random()); n.stop(t + 0.25);
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.frequency.setValueAtTime(1150, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.14);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.08 * side * firm, t + 0.01); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
      o.connect(og).connect(lp); o.start(t); o.stop(t + 0.2);
      clunk(t + 0.01, firm * side, 70);
    }
    clunk(t0 + 1.6, 0.45, 95);
    // (the struts and the runway's joints shaking the cabin for a moment)
    rumble.gain.setTargetAtTime(1.1, t0, 0.05); rumble.gain.setTargetAtTime(0.9 * Math.min(1, kt / 140) ** 1.2, t0 + 0.4, 0.3);
  }
  // the lift-off: the wheels quiet at once; the gear coming up a few seconds later (the hydraulics' whine, then the
  // knock of the gear in its bay and the doors shut)
  function liftoff() {
    if (gearAt != null) return;   // (the drawn gear has its own sounds, see gearMove)
    const t = ctx.currentTime + 3.5, o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(330, t); o.frequency.linearRampToValueAtTime(390, t + 2.4);
    bp.type = "bandpass"; bp.frequency.value = 700; bp.Q.value = 2;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.4); g.gain.setValueAtTime(0.09, t + 2.2); g.gain.linearRampToValueAtTime(0, t + 2.6);
    o.connect(bp).connect(g).connect(engBody); o.start(t); o.stop(t + 2.7);
    clunk(t + 2.5, 0.8, 75); clunk(t + 3.1, 0.45, 95);
  }
  /* the gear as drawn (site/aircraft.mjs's p.gear, 0 up .. 1 down) moving: the hydraulics' whine and the doors' knock
     as it starts, the thump of the gear locking down (or the up-locks' knock as it is stowed), and the air on the
     lowered gear with the speed: outside a wind roar, in the cockpit (through the hull's low-pass) a low rumble. On a
     bus of their own: soft in the chase view, clearer in the cockpit (see setMode) */
  const gearBus = ctx.createGain(), gearAir = ctx.createGain(), gaBp = ctx.createBiquadFilter();
  gearBus.gain.value = 0.6; gearBus.connect(engBody);
  gaBp.type = "bandpass"; gaBp.frequency.value = 380; gaBp.Q.value = 0.6; gearAir.gain.value = 0;
  whiteSrc.connect(gaBp).connect(gearAir).connect(gearBus);
  let gearAt = null, gearT0 = null, gearWhine = null, gearPend = null;
  // g: the gear as drawn, 0 up .. 1 down; down: commanded down; gT: when it last started moving (performance.now() ms;
  // the motion takes about 9 s, see site/aircraft.mjs)
  function gearMove(g, down, gT, ground, kt, quiet) {
    const t = ctx.currentTime, nowMs = realtime ? performance.now() : t * 1000;
    // (a new movement waits a second before it is heard: the page's command may flap up and down for a moment)
    if (gT != null && gT !== gearT0) { gearPend = gearT0 === null && gearAt === null ? null : gT; gearT0 = gT; }
    if (gearPend != null && gearPend === gT && (nowMs - gT) / 1000 >= 1) {
      const age = (nowMs - gT) / 1000;
      gearPend = null;
      // (a movement that started just now, not one already under way when flying along began, nor one long done)
      if (!ground && !quiet && age < 3) {
        const left = Math.max(1, 9 - age), dir = down ? 1 : -1;
        if (gearWhine) { try { gearWhine.o.stop(t); } catch {} }
        // (the doors, then the hydraulics' whine for as long as it moves, then it locks)
        clunkTo(gearBus, t + 0.05, 0.35, 110);
        const o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), w = ctx.createGain();
        o.type = "sawtooth"; o.frequency.setValueAtTime(320, t); o.frequency.linearRampToValueAtTime(dir > 0 ? 300 : 400, t + left);
        bp.type = "bandpass"; bp.frequency.value = 750; bp.Q.value = 2;
        w.gain.setValueAtTime(0, t); w.gain.linearRampToValueAtTime(0.07, t + 0.4); w.gain.setValueAtTime(0.07, t + left - 0.2); w.gain.linearRampToValueAtTime(0, t + left + 0.1);
        o.connect(bp).connect(w).connect(gearBus); o.start(t); o.stop(t + left + 0.2);
        gearWhine = { o, w };
        // (locked: down a heavy thump, up the up-locks' knock and the doors shutting)
        if (dir > 0) clunkTo(gearBus, t + left, 0.9, 70); else { clunkTo(gearBus, t + left, 0.6, 80); clunkTo(gearBus, t + left + 0.6, 0.35, 105); }
      }
    }
    if ((ground || quiet) && gearWhine) { gearWhine.w.gain.cancelScheduledValues(t); gearWhine.w.gain.setTargetAtTime(0, t, 0.05); gearWhine = null; }
    gearAt = g;
    gearAir.gain.setTargetAtTime(!ground ? 0.12 * g * Math.min(1, kt / 160) ** 2 : 0, t, 0.5);
  }

  /* the arrival at the stand (site/departure.mjs createArrival times it): the engines run down one after the other
     while the APU starts; the seat belt sign's double chime; the cabin coming alive (seat belts unbuckling, a murmur
     rising, overhead bins opened and shut), the door opened (its thump and the outside air), and the cabin emptying
     over a minute and a half. All on the PA's bus: quieter outside, muffled in the cockpit as through its door */
  function enginesDown() {
    const t = ctx.currentTime;
    apuOn(true);
    for (let i = 0; i < 2; i++) {
      const t0 = t + 2 + i * 18;
      for (const g of [engF.gain, engB.gain]) { g.cancelScheduledValues(t0); g.setValueAtTime(i ? 0.5 : 1, t0); g.linearRampToValueAtTime(i ? 0 : 0.5, t0 + 9); }
      // (its whine falling away as the shaft runs down)
      const o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), w = ctx.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(1300, t0); o.frequency.exponentialRampToValueAtTime(140, t0 + 14);
      bp.type = "bandpass"; bp.frequency.setValueAtTime(2400, t0); bp.frequency.exponentialRampToValueAtTime(300, t0 + 14); bp.Q.value = 3;
      w.gain.setValueAtTime(0, t0); w.gain.linearRampToValueAtTime(0.05, t0 + 0.5); w.gain.exponentialRampToValueAtTime(0.0005, t0 + 15);
      o.connect(bp).connect(w).connect(engBody); o.start(t0); o.stop(t0 + 15.5);
    }
    engOff = true; startAt = null;
  }
  // the seat belt sign off at the stand: two low chimes
  function beltsOffChime() { const t = ctx.currentTime + 0.05; signChime(t); signChime(t + 0.55); }
  let stir = null;
  function cabinStir() {
    if (stir) return;
    const t = ctx.currentTime, crowd = ctx.createGain(), am = ctx.createGain(), b1 = ctx.createBiquadFilter(), b2 = ctx.createBiquadFilter(), lfos = [];
    // (a murmur: speech-band noise, its loudness wandering with a few slow, unrelated oscillations)
    b1.type = "bandpass"; b1.frequency.value = 480; b1.Q.value = 1.1; b2.type = "bandpass"; b2.frequency.value = 1500; b2.Q.value = 1.8;
    am.gain.value = 0.5; crowd.gain.value = 0;
    whiteSrc.connect(b1).connect(am); whiteSrc.connect(b2).connect(am); am.connect(crowd).connect(paBus);
    for (const [f, d] of [[0.7, 0.18], [1.3, 0.14], [2.3, 0.1], [3.7, 0.08]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * (0.9 + Math.random() * 0.2); g.gain.value = d; o.connect(g).connect(am.gain); o.start(t); lfos.push(o); }
    crowd.gain.setValueAtTime(0, t); crowd.gain.linearRampToValueAtTime(0.06, t + 8); crowd.gain.linearRampToValueAtTime(0.09, t + 25);
    // (the seat belts: a few dozen clicks over six seconds)
    for (let k = 0; k < 36; k++) {
      const at = t + 0.3 + Math.random() * 6 + (k > 28 ? Math.random() * 6 : 0), n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = white; bp.type = "bandpass"; bp.frequency.value = 3200 + Math.random() * 1800; bp.Q.value = 4;
      const lv = 0.25 + Math.random() * 0.5;
      g.gain.setValueAtTime(lv, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.025);
      n.connect(bp).connect(g).connect(paBus); n.start(at, Math.random(), 0.03);
    }
    // (the overhead bins: a latch, then the lid's knock, here and there for a minute)
    for (let k = 0; k < 16; k++) {
      const at = t + 4 + Math.random() * 60, n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = white; bp.type = "bandpass"; bp.frequency.value = 2600; bp.Q.value = 2.5;
      g.gain.setValueAtTime(0.35, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.02);
      n.connect(bp).connect(g).connect(paBus); n.start(at, Math.random(), 0.03);
      clunkTo(paBus, at + 0.25 + Math.random() * 0.2, 0.25 + Math.random() * 0.25, 120 + Math.random() * 60);
    }
    stir = { crowd, lfos, t };
  }
  // the door opened: its seal letting go, the heavy thump against the jet bridge or the stairs, the outside air
  function doorOpen() {
    const t = ctx.currentTime + 0.05, n = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    clunkTo(paBus, t, 0.5, 150); clunkTo(paBus, t + 1.4, 0.9, 65);
    n.buffer = brown; n.loop = true; lp.type = "lowpass"; lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(1100, t + 1.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 1.2); g.gain.setTargetAtTime(0.12, t + 2, 1.5); g.gain.setTargetAtTime(0, t + 90, 8);
    n.connect(lp).connect(g).connect(paBus); n.start(t, Math.random()); n.stop(t + 130);
  }
  // the cabin emptying: the murmur fading over a minute and a half
  function cabinEmpty() {
    if (!stir) return;
    const t = ctx.currentTime, s = stir;
    s.crowd.gain.cancelScheduledValues(t); s.crowd.gain.setValueAtTime(s.crowd.gain.value, t); s.crowd.gain.linearRampToValueAtTime(0.0001, t + 90);
    for (const o of s.lfos) o.stop(t + 92);
  }
  // a clunk on a bus of one's own
  function clunkTo(bus, t, level, f) {
    const o = ctx.createOscillator(), g = ctx.createGain(), n = ctx.createBufferSource(), ng = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 * level, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    n.buffer = white; lp.type = "lowpass"; lp.frequency.value = 700;
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.7 * level, t + 0.004); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(bus); n.connect(lp).connect(ng).connect(bus);
    o.start(t); o.stop(t + 0.45); n.start(t, Math.random()); n.stop(t + 0.25);
  }
  function bark() {
    const t0 = ctx.currentTime + 0.3;
    for (let k = 0; k < 5; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + k * 0.42;
      o.type = "square"; o.frequency.setValueAtTime(360, t); o.frequency.linearRampToValueAtTime(420, t + 0.18);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.03); g.gain.linearRampToValueAtTime(0, t + 0.22);
      o.connect(g).connect(engBody); o.start(t); o.stop(t + 0.25);
    }
  }

  /* the cabin PA: the voice as the cabin's small ceiling speakers give it. A telephone band (300 Hz to 3.4 kHz, two
     filters on each side, 24 dB an octave), the speakers' own peaks (a honk round 1 kHz, presence at 2.5 kHz), a
     compressor that keeps every word at one loudness, a little uneven saturation, then the cabin: the next speakers
     down the aisle a few metres away (four echoes 11 to 41 ms later, duller) and a short soft tail. The open line
     hisses faintly with the aircraft's 400 Hz mains under it, a pop as the handset's key goes down and up, and the
     engines give way a little while it speaks. */
  const spk = ctx.createGain(), pa = { in: ctx.createGain() }, paBus = ctx.createGain(), paLp = ctx.createBiquadFilter();
  paLp.type = "lowpass"; paLp.frequency.value = 18000; paBus.gain.value = 0.55; paBus.connect(paLp).connect(master);
  {
    const f = (type, freq, q = 0.707, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; b.gain.value = g; return b; };
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -32; comp.knee.value = 8; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.12;
    const drive = ctx.createGain(), sat = ctx.createWaveShaper(), curve = new Float32Array(2048);
    // (uneven: the positive half a little harder than the negative, so even harmonics too, as a small amplifier)
    for (let i = 0; i < curve.length; i++) { const x = (i / (curve.length - 1)) * 2 - 1; curve[i] = x >= 0 ? Math.tanh(2.6 * x) / Math.tanh(2.6) : Math.tanh(1.9 * x) / Math.tanh(1.9); }
    sat.curve = curve; sat.oversample = "2x"; drive.gain.value = 3.2;
    pa.in.connect(f("highpass", 320)).connect(f("highpass", 320)).connect(f("lowpass", 3400)).connect(f("lowpass", 3400))
      .connect(f("peaking", 1000, 1.4, 3)).connect(f("peaking", 2500, 1.1, 6)).connect(comp).connect(drive).connect(sat)
      .connect(f("highpass", 280)).connect(f("lowpass", 3800)).connect(spk);
    // (the speaker at the seat, then the next ones down the aisle, and a short soft tail)
    spk.gain.value = 1;
    spk.connect(paBus);
    const far = f("lowpass", 2600);
    spk.connect(far);
    for (const [d, g] of [[0.011, 0.42], [0.019, 0.32], [0.029, 0.24], [0.041, 0.17]]) { const dl = ctx.createDelay(0.1), gg = ctx.createGain(); dl.delayTime.value = d; gg.gain.value = g; far.connect(dl).connect(gg).connect(paBus); }
    const n = Math.round(ctx.sampleRate * 0.45), room = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.16)); }
    const conv = ctx.createConvolver(), wet = ctx.createGain(), wetLp = f("lowpass", 2200);
    conv.buffer = room; wet.gain.value = 0.22;
    spk.connect(wetLp).connect(conv).connect(wet).connect(paBus);
    // (the open line: hiss and the 400 Hz mains, keyed with the handset)
    pa.line = ctx.createGain(); pa.line.gain.value = 0;
    whiteSrc.connect(f("bandpass", 2800, 0.4)).connect(pa.line);
    pa.mains = ctx.createGain(); pa.mains.gain.value = 0.25; pa.mains.connect(pa.line);
    pa.line.connect(spk);
  }
  // the cabin chime: two tones, high then low, as a bell, through the PA's speakers (not its compressor)
  const chimeIn = ctx.createGain();
  { const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 250; lp.type = "lowpass"; lp.frequency.value = 5000; chimeIn.connect(hp).connect(lp).connect(spk); }
  function chime(at = ctx.currentTime) {
    for (const [f, t] of [[1046.5, 0], [830.6, 0.55]]) {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
      o.frequency.value = f; o2.frequency.value = f * 2.76; g2.gain.value = 0.35; o2.connect(g2).connect(g); o.connect(g); g.connect(chimeIn);
      g.gain.setValueAtTime(0, at + t); g.gain.linearRampToValueAtTime(0.5, at + t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + t + 1.6);
      o.start(at + t); o2.start(at + t); o.stop(at + t + 1.7); o2.stop(at + t + 1.7);
    }
    return at + 1.6;
  }
  // the handset's key: a short dull pop through the PA
  function pop(at, level = 0.25) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = brown; g.gain.setValueAtTime(level, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.03);
    s.connect(g).connect(pa.in); s.start(Math.max(ctx.currentTime, at), Math.random(), 0.04);
  }
  // the engines a little lower from..to
  function duck(from, to) {
    eng.gain.setTargetAtTime(0.6, from, 0.15);
    eng.gain.setTargetAtTime(1, to, 0.4);
  }
  // a sentence through the cabin PA: the key, the line open, the voice, the key again
  function say(samples, rate, at = ctx.currentTime) {
    const buf = ctx.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples instanceof Float32Array ? samples : Float32Array.from(samples), 0);
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = 1.4; src.connect(g).connect(pa.in); paNow = src;
    const end = at + buf.duration;
    pop(at - 0.25);
    pa.line.gain.setTargetAtTime(0.012, at - 0.25, 0.01); pa.line.gain.setTargetAtTime(0, end + 0.2, 0.01);
    const mains = ctx.createOscillator();
    mains.type = "triangle"; mains.frequency.value = 400; mains.connect(pa.mains); mains.start(Math.max(ctx.currentTime, at - 0.3)); mains.stop(end + 0.4);
    src.start(at);
    pop(end + 0.2, 0.18);
    duck(at - 0.3, end + 0.3);
    return end + 0.25;
  }
  // (a sentence cut short: the safety briefing when the take-off comes first)
  let paNow = null;
  function paStop() { try { paNow?.stop(); } catch {} paNow = null; pa.line.gain.setTargetAtTime(0, ctx.currentTime, 0.01); eng.gain.setTargetAtTime(1, ctx.currentTime, 0.4); }
  // an announcement: the chime, then (with a sentence) the voice as the chime fades
  // (sign: the seat belt sign's single low chime, as it goes off or on, instead of the two-tone call chime)
  function announce(samples, rate, at = ctx.currentTime + 0.05, { sign = false } = {}) {
    if (sign) signChime(at); else chime(at);
    if (!samples?.length) { duck(at, at + 1.6); return at + 1.6; }
    return say(samples, rate, at + (sign ? 1.2 : 1.5));
  }
  function signChime(at = ctx.currentTime) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
    o.frequency.value = 659.3; o2.frequency.value = 659.3 * 2.76; g2.gain.value = 0.3; o2.connect(g2).connect(g); o.connect(g); g.connect(chimeIn);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.5, at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + 1.4);
    o.start(at); o2.start(at); o.stop(at + 1.5); o2.stop(at + 1.5);
    return at + 1.4;
  }
  /* the autopilot's disconnect cue, once, as measured in cockpit recordings (pitch, length, spectrum; synthesis only):
     Airbus, the "cavalry charge": an octave trill, 1,650 and 825 Hz, high-low-high-low-high in 0.23 s (55, 50, 35, 45
     and 45 ms), three times 0.40 s apart, about a second in all; nearly pure tones, the low one with its octave at -4 dB
     and its third partial at -10 dB. Boeing, the "wailer", a buzz whose pitch slides up: on a 737 from 80 to 165
     Hz over 0.65 s, easing as it rises, then 0.13 s of silence, about three and a half times (2.7 s, until the second
     press of the disconnect switch); on a 777 or 787 faster and higher and without a break, 150 to 265 Hz in 0.49 s,
     five times (2.4 s), its fundamental the loudest part. Others: a two-tone */
  function apDisconnect(family, type = "") {
    // (its own level: a warning is meant to cut through; the cockpit has no PA effect)
    const cue = ctx.createGain();
    cue.gain.value = 2; cue.connect(master);
    const t0 = ctx.currentTime + 0.05, tone = (f, t, d, type = "sawtooth", gain = 0.12) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
      o.type = type; o.frequency.value = f; bp.type = "bandpass"; bp.frequency.value = f * 2; bp.Q.value = 1.5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.02); g.gain.setValueAtTime(gain, t + d - 0.03); g.gain.linearRampToValueAtTime(0, t + d);
      o.connect(bp).connect(g).connect(cue); o.start(t); o.stop(t + d + 0.02);
    };
    if (family === "airbus") {
      const wave = (amps) => ctx.createPeriodicWave(new Float32Array(amps.length + 1), Float32Array.from([0, ...amps]));
      const lo = wave([1, 0.6, 0.3]), hi = wave([1, 0.03]), A = 0.16;
      // (each note overlaps the next by its 3 ms ramp, so the trill has no gaps)
      const note = (f, w, t, d) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.setPeriodicWave(w); o.frequency.value = f;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(A, t + 0.003); g.gain.setValueAtTime(A, t + d); g.gain.linearRampToValueAtTime(0, t + d + 0.003);
        o.connect(g).connect(cue); o.start(t); o.stop(t + d + 0.01);
      };
      for (let b = 0; b < 3; b++) {
        let t = t0 + b * 0.4;
        for (const [up, d] of [[1, 0.055], [0, 0.05], [1, 0.035], [0, 0.045], [1, 0.045]]) { note(up ? 1650 : 825, up ? hi : lo, t, d); t += d; }
      }
    } else if (family === "boeing" && /^B7[78]/.test(type)) {
      // (777/787: a sine on the fundamental and a sawtooth for the buzz above it, lifted round 1.4 kHz, rounded off from 2.5 kHz)
      const o = ctx.createOscillator(), s = ctx.createOscillator(), gs = ctx.createGain(), pk = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), per = 0.49, n = 5, dur = per * n - 0.02;
      s.type = "sawtooth"; gs.gain.value = 0.9; pk.type = "peaking"; pk.frequency.value = 1400; pk.Q.value = 1; pk.gain.value = 6; lp.type = "lowpass"; lp.frequency.value = 2500; lp.Q.value = 0.7;
      for (let k = 0; k < n; k++) {
        const t = t0 + k * per;
        for (const x of [o, s]) { x.frequency.setValueAtTime(150, t); x.frequency.setValueAtTime(150, t + 0.06); x.frequency.exponentialRampToValueAtTime(265, t + per - 0.01); }
      }
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.13, t0 + 0.02); g.gain.setValueAtTime(0.13, t0 + dur - 0.02); g.gain.linearRampToValueAtTime(0, t0 + dur);
      o.connect(g); s.connect(gs).connect(g); g.connect(pk).connect(lp).connect(cue);
      for (const x of [o, s]) { x.start(t0); x.stop(t0 + dur + 0.02); }
    } else if (family === "boeing") {
      // (737 and the others: a sawtooth's full buzz from 450 Hz to 4.5 kHz, tilted up from 1.2 kHz, so it is nearly even from 500 Hz to 3 kHz as measured)
      const o = ctx.createOscillator(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), pk = ctx.createBiquadFilter(), g = ctx.createGain(), per = 0.78, on = 0.65, end = t0 + 3 * per + 0.35;
      o.type = "sawtooth"; hp.type = "highpass"; hp.frequency.value = 450; lp.type = "lowpass"; lp.frequency.value = 4500;
      pk.type = "highshelf"; pk.frequency.value = 1200; pk.gain.value = 10;
      g.gain.setValueAtTime(0, t0);
      for (let t = t0; t < end; t += per) {
        const off = Math.min(t + on, end);
        o.frequency.setValueAtTime(80, t); o.frequency.setTargetAtTime(170, t, 0.22);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11, t + 0.008); g.gain.setValueAtTime(0.11, off - 0.01); g.gain.linearRampToValueAtTime(0, off);
      }
      o.connect(hp).connect(lp).connect(pk).connect(g).connect(cue); o.start(t0); o.stop(end + 0.02);
    } else { tone(880, t0, 0.25, "sine", 0.14); tone(660, t0 + 0.3, 0.25, "sine", 0.14); }
  }
  // a height callout as a short tone (lower the nearer the ground): what is heard while the words are not there
  function callout(ft) {
    const t = ctx.currentTime + 0.02, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "square"; o.frequency.value = ft >= 1000 ? 990 : ft >= 500 ? 880 : 660;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.01); g.gain.linearRampToValueAtTime(0, t + (ft >= 500 ? 0.35 : 0.12));
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
  }

  /* the radio altimeter's callouts on final, as the flight deck's own synthetic voice says them: a flat male voice
     (made ahead by the English voice, see prepareCallouts) from the cockpit's loudspeaker, dry and plain, louder than
     the PA and not under the engines' bus. Airbus: 2,500, 1,000, 500, 100, 50, 40, 30, 20, 10 and "retard" from 20 ft
     until the wheels are down; Boeing: 500, "minimums" at 200, 100, 50 to 10; others as Boeing without minimums. Each
     word as the drawn height crosses its value, a tenth of a second ahead for the time the sound takes to start; once
     per approach, armed again when the aircraft climbs away (a go-around) */
  const RA = {
    airbus: [[2500, "two thousand five hundred"], [1000, "one thousand"], [500, "five hundred"], [100, "one hundred"], [50, "fifty"], [40, "forty"], [30, "thirty"], [20, "twenty"], [10, "ten"]],
    boeing: [[500, "five hundred"], [200, "minimums"], [100, "one hundred"], [50, "fifty"], [40, "forty"], [30, "thirty"], [20, "twenty"], [10, "ten"]],
    other: [[500, "five hundred"], [100, "one hundred"], [50, "fifty"], [40, "forty"], [30, "thirty"], [20, "twenty"], [10, "ten"]],
  };
  const raWords = new Map(), raIn = ctx.createGain();
  {
    const f = (type, freq, q = 0.707, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; b.gain.value = g; return b; };
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.1;
    raIn.gain.value = 3.2;
    raIn.connect(f("highpass", 220)).connect(f("lowpass", 5200)).connect(f("peaking", 2200, 1, 4)).connect(comp).connect(master);
  }
  let raFamily = "other", raFired = new Set(), raLast = null, raVs = 0, raSrc = null, raEnd = 0, raRetard = false, raNext = 0, raRetards = 0;
  // the words of a family made once, in the order they are needed: synth(text) gives { audio, rate }
  async function prepareCallouts(family, synth) {
    raFamily = RA[family] ? family : "other";
    for (const w of [...RA[raFamily].map(([, w]) => w), ...(raFamily === "airbus" ? ["retard"] : [])]) {
      if (raWords.has(w) || closed) continue;
      try {
        const r = await synth(w);
        if (!r?.audio?.length) continue;
        const b = ctx.createBuffer(1, r.audio.length, r.rate);
        b.copyToChannel(r.audio instanceof Float32Array ? r.audio : Float32Array.from(r.audio), 0);
        raWords.set(w, trimBuffer(b));
      } catch {}
    }
  }
  // (the silence before and after a word cut off, so it starts the moment it is played)
  function trimBuffer(b) {
    const d = b.getChannelData(0);
    let peak = 0; for (const x of d) peak = Math.max(peak, Math.abs(x));
    const floor = peak * 0.02;
    let i = 0, j = d.length - 1;
    while (i < j && Math.abs(d[i]) < floor) i++;
    while (j > i && Math.abs(d[j]) < floor) j--;
    i = Math.max(0, i - Math.round(b.sampleRate * 0.005)); j = Math.min(d.length - 1, j + Math.round(b.sampleRate * 0.03));
    const out = ctx.createBuffer(1, j - i + 1, b.sampleRate);
    out.copyToChannel(d.slice(i, j + 1), 0);
    return out;
  }
  // a word now: the one still speaking stops for it (the lower height matters more); the tone if the word is missing
  function raSay(word, ft) {
    const b = raWords.get(word), t = ctx.currentTime;
    if (!b) { callout(ft); raEnd = t + 0.4; return; }
    try { raSrc?.stop(t); } catch {}
    const s = ctx.createBufferSource();
    s.buffer = b; s.connect(raIn); s.start(t);
    raSrc = s; raEnd = t + b.duration;
  }
  // every frame: the drawn height above the ground (metres), on the ground or not
  // (armed only for an approach: after the aircraft was above 2,500 ft, or after a minute coming down on the approach
  // or with the gear down; never on the take-off or the climb, nor within two minutes of a lift-off, whatever the drawn
  // height does then)
  let raArmed = false, raHigh = false, raDescFor = 0;
  function radioAlt(h, { ground = false, phase = "", gearDown = null } = {}) {
    if (muted || h == null) return;
    const t = realtime ? performance.now() / 1000 : ctx.currentTime, ft = h / 0.3048, dt = raLast ? Math.max(0, Math.min(1, t - raLast.t)) : 0;
    if (raLast && t - raLast.t > 0.005) raVs += (((ft - raLast.ft) / (t - raLast.t)) - raVs) * Math.min(1, (t - raLast.t) * 4);
    raLast = { t, ft };
    // (down: the retard calls end, disarmed; climbing away above 100 ft: the values said again on the next approach)
    if (ground || h < 0.3) { raRetard = false; raArmed = false; raHigh = false; raDescFor = 0; return; }
    if (raVs > 8 && ft > 100) { raFired.clear(); raRetard = false; raArmed = false; raDescFor = 0; return; }
    if (ft > 2500) raHigh = true;
    const sinceOff = offAt >= 0 ? (realtime ? performance.now() / 1000 : t) - offAt : 1e9, takeoff = phase === "takeoff" || phase === "climb" || sinceOff < 120;
    raDescFor = raVs < -3 && (phase === "approach" || phase === "descent" || gearDown) ? raDescFor + dt : 0;
    if (!raArmed && !takeoff && raVs < -1 && (raHigh || raDescFor >= 60)) raArmed = true;
    if (raArmed && takeoff) raArmed = false;
    if (raArmed && raVs < -1) {
      const ahead = ft + raVs * 0.1;
      // (the lowest value crossed this frame is said; the ones above it, passed meanwhile, count as said; a value
      // crossed long ago, as when flying along starts low, is not said at all)
      let say = null;
      for (const [v, w] of RA[raFamily]) if (!raFired.has(v) && ahead <= v) { raFired.add(v); if (ft > v - (v >= 100 ? 120 : 8)) say = [v, w]; }
      if (say) {
        raSay(say[1], say[0]);
        if (raFamily === "airbus" && say[0] === 20) { raRetard = true; raNext = 0; raRetards = 0; }
      }
    }
    // (Airbus: "retard" after "twenty", again every second and a half until the wheels are down (four at most), never over a number)
    if (raRetard && ctx.currentTime >= Math.max(raEnd + 0.08, raNext)) { raSay("retard", 0); raNext = ctx.currentTime + 1.5; if (++raRetards >= 4) raRetard = false; }
  }

  /* the take-off's speed calls in the cockpit: the pilot monitoring's "one hundred knots" (Airbus) or "eighty knots"
     (Boeing and others), the automatic "V1" in the flight deck's synthetic voice, "rotate" as the drawn nose comes up
     (or 4 kt past VR where the drawing shows no pitch), "positive rate" once climbing and the pilot flying's "gear
     up". Speeds from the drawn ground speed (no airspeed is known on the ground), V1 and VR typical for the type at a
     usual weight (takeoffSpeeds), not this flight's. Armed only at the start of a roll (under 30 kt); a roll that
     has passed 60 kt and slows by 20 kt is a rejected take-off, and nothing more is said */
  const crewIn = ctx.createGain();
  {
    const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = 150; lp.type = "lowpass"; lp.frequency.value = 6500; crewIn.gain.value = 2.4;
    crewIn.connect(hp).connect(lp).connect(master);
  }
  const toWords = new Map();
  let toSt = null;
  async function prepareTakeoff(synth) {
    for (const k of ["speed", "v1", "rotate", "positive", "gearup"]) {
      if (toWords.has(k) || closed) continue;
      try {
        const r = await synth(k);
        if (!r?.audio?.length) continue;
        const b = ctx.createBuffer(1, r.audio.length, r.rate);
        b.copyToChannel(r.audio instanceof Float32Array ? r.audio : Float32Array.from(r.audio), 0);
        toWords.set(k, trimBuffer(b));
      } catch {}
    }
  }
  function toSay(k) {
    const b = toWords.get(k);
    if (!b) return;
    const s = ctx.createBufferSource();
    s.buffer = b; s.connect(k === "v1" ? raIn : crewIn); s.start();
  }
  // every frame in the cockpit: ground (the drawn wheels on the runway), kt (drawn ground speed), pitch (drawn, deg),
  // h (drawn height, m), family ("airbus", "boeing", "other"), type (ICAO type designator)
  function takeoffCalls({ ground = true, kt = 0, pitch = 0, h = 0, family = "other", type = "" } = {}) {
    if (muted) return;
    const t = realtime ? performance.now() / 1000 : ctx.currentTime;
    if (ground && kt < 30) { toSt = { max: kt, said: new Set(), abort: false, pitch0: Number.isFinite(pitch) ? pitch : 0, lastH: h, lastT: t, ...takeoffSpeeds(type, kind) }; return; }
    if (!toSt || toSt.abort) return;
    toSt.max = Math.max(toSt.max, kt);
    // (rejected: a roll that has passed 60 kt and slows by 20 kt; the readings' ground speed jumps by 8 kt and more
    // early in a roll, which is no braking)
    // (and only before V1: past it a take-off goes on; the drawn speed may dip at the hand-over to the air)
    if (ground && !toSt.said.has("v1") && toSt.max >= 60 && kt < toSt.max - 20) { toSt.abort = true; return; }
    const say = (k) => { if (!toSt.said.has(k)) { toSt.said.add(k); toSay(k); } };
    if (ground || h < 5) {
      if (kt >= (family === "airbus" ? 100 : 80)) say("speed");
      if (kt >= toSt.v1 - 2 || (Number.isFinite(pitch) && pitch - toSt.pitch0 > 1.5)) { if (!toSt.said.has("v1")) toSt.v1At = t; say("v1"); }
      // (rotate a second after V1 at the soonest: the drawing may lift the nose before the typical V1)
      if (toSt.said.has("v1") && t - toSt.v1At >= 1 && ((Number.isFinite(pitch) && pitch - toSt.pitch0 > 1.5) || kt >= toSt.vr + 4)) say("rotate");
    }
    const climb = t > toSt.lastT ? (h - toSt.lastH) / (t - toSt.lastT) : 0;
    toSt.lastH = h; toSt.lastT = t;
    if (!ground && h > 10 && climb > 1 && toSt.said.has("rotate") && !toSt.said.has("positive")) { say("positive"); toSt.gearAt = t + 1.3; }
    if (toSt.gearAt && t >= toSt.gearAt) { toSt.gearAt = null; say("gearup"); }
    if (!ground && h > 300) toSt = null;
  }
  let muted = false, closed = false;
  // (suspended while muted or the page is hidden, running otherwise)
  function sync() {
    if (!realtime || closed || ctx.state === "closed") return;
    const off = muted || document.hidden;
    if (off) { paStop(); radioStop(); }
    // (back after the engine start should have ended: running now, the rest of it not played late)
    else if (startAt != null && performance.now() / 1000 - startAt > 95) enginesOn();
    (off ? ctx.suspend() : ctx.resume())?.catch?.(() => {});
  }
  if (realtime) document.addEventListener("visibilitychange", sync);
  return {
    ctx,
    setKind(k) { kind = k; startFor(k); },
    phase, chime, announce, apDisconnect, callout, touchdown, liftoff, prepareCallouts, radioAlt, prepareTakeoff, takeoffCalls, listen, enginesDown, beltsOffChime, cabinStir, doorOpen, cabinEmpty, enginesOff, enginesOn, engineStart, radio, paStop,
    pa: say,
    words: cabinWords, names: cabinNames, next: cabinNext,
    // (muted: faded out, then the context suspended, so the audio thread rests; on again: resumed, faded in)
    mute(on) {
      muted = on;
      if (on) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); setTimeout(() => muted && sync(), 400); }
      // (nothing scheduled may wait in the suspended context: what was being said is cut now)
      else { sync(); master.gain.setTargetAtTime(volume, ctx.currentTime, 0.1); }
    },
    close() {
      closed = true;
      if (realtime) document.removeEventListener("visibilitychange", sync);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      setTimeout(() => { for (const n of live) { try { n.stop(); } catch {} } master.disconnect(); ctx.close?.().catch(() => {}); }, 600);
    },
  };
}
