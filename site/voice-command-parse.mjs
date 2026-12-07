// What a spoken command during a navigation means (site/voice-command.mjs): pure functions over the speech model's
// readings, German and English, so node can test them (scripts/test_voice_command.mjs). A command is a few words;
// every reading is tried in the model's order and the first that is a command wins. Ending the navigation and a new
// destination need the whole phrase to be the command: a half-heard sentence never ends a drive.

export const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss")
  .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

// the kinds of place a stop can be (the map's own category keys), by the words people use for them
const KINDS = {
  de: [
    ["laden", /\b(ladestation\w*|ladesaule\w*|ladepunkt\w*|e ?tankstelle\w*|stromtankstelle\w*|aufladen|auto laden|strom laden|laden)\b/],
    ["tanke", /\b(tankstelle\w*|tanken|tanke|sprit|benzin|diesel)\b/],
    ["supermarkt", /\b(supermarkt\w*|einkaufen|lebensmittel\w*|billa|spar|hofer|lidl|penny)\b/],
    ["apotheke", /\b(apotheke\w*)\b/],
    ["wc", /\b(toilette\w*|wc|klo|pinkelpause|pipipause)\b/],
    ["bankomat", /\b(bankomat\w*|geldautomat\w*|geld abheben|bargeld)\b/],
  ],
  en: [
    ["laden", /\b(charger\w*|charging( station| point)?|charge( the car)?)\b/],
    ["tanke", /\b(gas station|petrol( station)?|fuel|filling station|gas)\b/],
    ["supermarkt", /\b(supermarket\w*|grocer\w*|groceries)\b/],
    ["apotheke", /\b(pharmacy|chemist\w*|drugstore)\b/],
    ["wc", /\b(toilet\w*|restroom\w*|bathroom\w*|loo|washroom)\b/],
    ["bankomat", /\b(atm|cash machine|cashpoint|cash)\b/],
  ],
};
export const STOP_KINDS = ["tanke", "laden", "supermarkt", "apotheke", "wc", "bankomat"];

const RULES = {
  de: [
    // (the whole phrase: see above)
    ["end", /^(?:bitte )?(?:(?:die )?(?:navigation|route|routenfuhrung|fuhrung|navi) (?:bitte )?(?:beenden|stoppen|stop|stopp|abbrechen|aus|ende)|(?:beende|stoppe|stopp|stop) (?:bitte )?(?:die )?(?:navigation|route|routenfuhrung|navi))(?: bitte)?$/],
    ["skip", /\b(stopp?|zwischenstopp?|halt) (uberspringen|entfernen|loschen|weglassen|streichen|auslassen)\b|\bohne (stopp?|zwischenstopp?|halt)\b|\b(direkt|gleich) (weiter )?zum ziel\b/],
    ["share", /\b(teil\w*|schick\w*|send\w*)\b.*\b(ankunft\w*|route|navigation|standort|fahrt)\b/],
    ["eta", /\bwie lang\w*\b|\bwann (bin ich|sind wir|komm\w* (ich|wir))\b|\bwie weit\b|\bankunft\w*\b|\bwie viele? (minuten|kilometer)\b/],
    ["where", /\bwo (bin ich|sind wir)\b|\bwelche strasse\b|\bwo ist das hier\b/],
    ["repeat", /\bnoch ?mal\b|\bnoch einmal\b|\bwiederhol\w*\b|\bwie bitte\b|\bnachste abbiegung\b|\bwas jetzt\b|\bwohin jetzt\b|\bwo muss ich\b/],
    ["voiceOff", /\b(stimme|ansage\w*|ton|sprache) (aus|ausschalten|weg|stumm)\b|\b(sei|bitte) (still|ruhig|leise)\b|\bruhe\b|\bstumm\w*\b|\bhalt den mund\b/],
    ["voiceOn", /\b(stimme|ansage\w*|ton|sprache) (an|ein|einschalten|wieder an)\b/],
    ["quieter", /\bleiser\b/],
    ["louder", /\blauter\b/],
    ["home", /^(?:bitte )?(?:(?:bring|fuhr|fahr|navigier\w*|leit\w*) (?:mich |uns )?)?(?:nach hause|heim|heimfahren|nachhause)(?: bitte| fahren| bringen)?$/],
    ["work", /^(?:bitte )?(?:(?:bring|fuhr|fahr|navigier\w*|leit\w*) (?:mich |uns )?)?(?:zur arbeit|in die arbeit|ins buro|in die firma)(?: bitte| fahren| bringen)?$/],
    ["mode:fuss", /\b(zu fuss|gehe?n?|laufen?|spazier\w*)\b/],
    ["mode:rad", /\b((mit dem |per )?(fahr)?rad|radfahren|mit dem bike)\b/],
    ["mode:auto", /\b(mit dem auto|auto|fahren)\b/],
    ["help", /^(hilfe|was kann ich sagen|was kannst du|befehle)$/],
    ["cancel", /^(abbrechen|abbruch|vergiss es|nichts|egal|schon gut|stopp?)$/],
  ],
  en: [
    ["end", /^(?:please )?(?:(?:stop|end|cancel|exit|quit) (?:the )?(?:navigation|route|nav|directions|trip)|(?:navigation|route) (?:off|stop|end))(?: please)?$/],
    ["skip", /\b(skip|remove|drop|cancel|delete) (the |my |that )?(stop|stopover)\b|\bwithout (the |a )?stop\b|\bstraight to (the|my) destination\b/],
    ["share", /\b(share|send|text)\b.*\b(arrival|eta|route|navigation|location|trip|drive)\b/],
    ["eta", /\bhow (long|far|much longer|many (minutes|miles|kilometres|kilometers))\b|\bwhen (do|will|are) (i|we)\b|\beta\b|\btime left\b|\barrival\b|\bare we there\b/],
    ["where", /\bwhere (am i|are we)\b|\bwhat street\b|\bwhich street\b/],
    ["repeat", /\brepeat\b|\b(say|tell me) (that|it) again\b|\bagain\b|\bnext turn\b|\bwhat now\b|\bpardon\b|\bwhere do i (go|turn)\b/],
    ["voiceOff", /\b(voice|sound|audio|directions?) off\b|\bmute\b|\b(be|keep) quiet\b|\bsilence\b|\bshut up\b|\bstop talking\b/],
    ["voiceOn", /\b(voice|sound|audio) on\b|\bunmute\b/],
    ["quieter", /\b(quieter|softer|volume down|turn (it )?down)\b/],
    ["louder", /\b(louder|volume up|turn (it )?up)\b/],
    ["home", /^(?:please )?(?:(?:take|bring|drive|get|guide|navigate) (?:me |us )?)?(?:to )?(?:go )?home(?: please)?$/],
    ["work", /^(?:please )?(?:(?:take|bring|drive|get|guide|navigate) (?:me |us )?)?(?:go )?to (?:work|the office)(?: please)?$/],
    ["mode:fuss", /\b(on foot|walk\w*|by foot)\b/],
    ["mode:rad", /\b(by bike|bike|cycle|cycling|bicycle)\b/],
    ["mode:auto", /\b(by car|car|drive|driving)\b/],
    ["help", /^(help|what can i say|commands)$/],
    ["cancel", /^(cancel|never ?mind|nothing|forget it|stop)$/],
  ],
};
// a stop is asked for with a word for one ("Stopp", "nächste", "ich brauche"), or in a phrase of a few words
const STOP_WISH = { de: /\b(stopp?|zwischenstopp?|halt|hinzu\w*|fuge?|nachste\w*|nachstgelegene\w*|suche?|finde?|brauche?|muss|wo ist|wo gibt|zeig\w*|bring|fahr|zu[rm]?)\b/,
  en: /\b(stop|add|next|nearest|closest|find|need|where is|show|take|go to|to an?)\b/ };
// a way to travel is a command only with a word for going on that way, or as the whole phrase
const MODE_WISH = { de: /\b(weiter|route|wechsel\w*|jetzt|lieber|ab hier|umstellen|stattdessen)\b/, en: /\b(continue|route|switch|change|now|instead|from here|rather)\b/ };

function one(text, lang) {
  const s = norm(text), words = s ? s.split(" ").length : 0;
  if (!s || words > 10) return null;
  const R = RULES[lang] || RULES.en, K = KINDS[lang] || KINDS.en;
  for (const [cmd, re] of R) {
    if (cmd === "skip" || cmd === "end" || cmd === "share") { if (re.test(s)) return { cmd }; continue; }
    // a kind of place comes before the softer rules: "wo ist die nächste Tankstelle" is a stop, not "where am I"
    if (cmd === "eta") {
      for (const [kind, kre] of K) if (kre.test(s) && (words <= 3 || (STOP_WISH[lang] || STOP_WISH.en).test(s))) return { cmd: "stop", kind };
    }
    if (!re.test(s)) continue;
    if (cmd.startsWith("mode:")) { if (words <= 3 || (MODE_WISH[lang] || MODE_WISH.en).test(s)) return { cmd: "mode", mode: cmd.slice(5) }; continue; }
    return { cmd };
  }
  return null;
}
// the readings of one phrase: the first that is a command; { cmd: "stop", kind } | { cmd: "mode", mode } | { cmd }
export function parse(nbest, lang) {
  for (const text of nbest || []) { const c = one(text, lang); if (c) return { ...c, heard: text }; }
  return null;
}

const NUM = {
  de: [/\b(1|eins?|eine[rsn]?|erste[rsnm]?|ersten)\b/, /\b(2|zwei|zwo|zweite[rsnm]?)\b/, /\b(3|drei|dritte[rsnm]?)\b/],
  en: [/\b(1|one|first)\b/, /\b(2|two|second)\b/, /\b(3|three|third)\b/],
};
const YES = { de: /^(ja|jawohl|genau|ok|okay|passt|richtig|bitte|mach das|ja bitte|gerne?)$/, en: /^(yes|yeah|yep|ok|okay|sure|right|please|do it|yes please)$/ };
const NO = { de: /^(nein|ne|nee|abbrechen|abbruch|keine[rsn]?|doch nicht|vergiss es|nichts|egal)$/, en: /^(no|nope|cancel|none|never ?mind|forget it|nothing)$/ };
// the answer to a short choice: { n } (0-based, below count), { yes }, { no }, or null. A row is also meant by a word
// of its name that no other row has ("OMV", "Turmöl")
export function answer(nbest, lang, names = []) {
  const N = NUM[lang] || NUM.en, count = names.length || 3;
  const own = names.map((n, i) => norm(n).split(" ").filter((w) => w.length >= 3 && !names.some((m, j) => j !== i && norm(m).split(" ").includes(w))));
  for (const text of nbest || []) {
    const s = norm(text);
    if (!s || s.split(" ").length > 6) continue;
    if ((YES[lang] || YES.en).test(s)) return { yes: true };
    if ((NO[lang] || NO.en).test(s)) return { no: true };
    for (let i = 0; i < Math.min(count, N.length); i++) if (N[i].test(s)) return { n: i };
    const hit = own.findIndex((ws) => ws.some((w) => s.split(" ").includes(w)));
    if (hit >= 0) return { n: hit };
  }
  return null;
}
