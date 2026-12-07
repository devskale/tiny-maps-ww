// The spoken commands of the navigation (site/voice-command-parse.mjs): what each phrase means, what must never be a
// command, and the answers to a short choice.
//   node scripts/test_voice_command.mjs [folder with stored readings of the speech bench, *.json with results[].nbest]
// With a folder: every stored reading (place names, wishes to go somewhere, phone-banking phrases) is parsed and the
// ones taken for a command are listed; none of them may end the navigation or change its destination.
import fs from "node:fs";
import { parse, answer } from "../site/voice-command-parse.mjs";

let bad = 0;
const is = (lang, text, want) => {
  const c = parse([text], lang), got = c ? c.cmd + (c.kind ? ":" + c.kind : "") + (c.mode ? ":" + c.mode : "") : "-";
  if (got !== want) { bad++; console.log(`FAIL ${lang} "${text}": ${got}, wanted ${want}`); }
};
const DE = [
  ["Füge einen Stopp hinzu: Tankstelle", "stop:tanke"], ["Stopp Tankstelle", "stop:tanke"], ["Tankstelle", "stop:tanke"], ["Ich muss tanken", "stop:tanke"],
  ["Wo ist die nächste Tankstelle?", "stop:tanke"], ["Zwischenstopp beim Supermarkt", "stop:supermarkt"], ["nächste Apotheke", "stop:apotheke"],
  ["Ich brauche eine Toilette", "stop:wc"], ["Stopp beim Bankomat", "stop:bankomat"], ["nächste Ladestation", "stop:laden"], ["Ladesäule", "stop:laden"],
  ["Füge einen Stopp hinzu, Supermarkt.", "stop:supermarkt"], ["Geld abheben", "stop:bankomat"],
  ["Wie lange noch?", "eta"], ["Wann bin ich da", "eta"], ["Wie weit ist es noch", "eta"], ["Wann sind wir da?", "eta"],
  ["Wo bin ich?", "where"], ["Wo sind wir", "where"],
  ["Nochmal", "repeat"], ["Nächste Abbiegung wiederholen", "repeat"], ["Wie bitte?", "repeat"],
  ["Navigation beenden", "end"], ["Beende die Navigation", "end"], ["Route abbrechen", "end"], ["Navigation beenden bitte", "end"],
  ["Stimme aus", "voiceOff"], ["Sei still", "voiceOff"], ["Ansagen aus", "voiceOff"], ["Stimme an", "voiceOn"], ["Leiser", "quieter"], ["Lauter bitte", "louder"],
  ["Teile meine Ankunftszeit", "share"], ["Schick meine Ankunft", "share"],
  ["Bring mich nach Hause", "home"], ["Nach Hause", "home"], ["Zur Arbeit", "work"], ["Bring mich zur Arbeit", "work"],
  ["Zu Fuß weiter", "mode:fuss"], ["Mit dem Rad weiter", "mode:rad"], ["Route mit dem Auto", "mode:auto"], ["Zu Fuß", "mode:fuss"],
  ["Stopp überspringen", "skip"], ["Ohne Zwischenstopp", "skip"], ["Hilfe", "help"], ["Abbrechen", "cancel"], ["Was kann ich sagen", "help"],
  // never a command
  ["Ich glaube wir sollten die Navigation irgendwann beenden wenn wir da sind", "-"], ["Die Navigation ist super", "-"],
  ["Herr Präsident, liebe Kolleginnen und Kollegen", "-"], ["Vielen Dank.", "-"], ["Stephansplatz", "-"], ["Mariahilfer Straße 12", "-"],
  ["Gestern bin ich nach Hause gegangen und habe gekocht", "-"], ["Wir treffen uns heute Abend im Kino", "-"], ["", "-"],
];
const EN = [
  ["Add a stop: gas station", "stop:tanke"], ["Petrol station", "stop:tanke"], ["Find a supermarket", "stop:supermarkt"], ["Nearest pharmacy", "stop:apotheke"],
  ["I need a toilet", "stop:wc"], ["Stop at an ATM", "stop:bankomat"], ["Nearest charger", "stop:laden"], ["Where is the next gas station", "stop:tanke"],
  ["How long?", "eta"], ["How much longer", "eta"], ["When will we arrive", "eta"], ["Are we there yet", "eta"],
  ["Where am I?", "where"], ["Repeat", "repeat"], ["Say that again", "repeat"], ["Next turn", "repeat"],
  ["Stop navigation", "end"], ["End the route", "end"], ["Cancel navigation please", "end"],
  ["Mute", "voiceOff"], ["Voice off", "voiceOff"], ["Voice on", "voiceOn"], ["Quieter", "quieter"], ["Louder", "louder"], ["Volume up", "louder"],
  ["Share my arrival time", "share"], ["Send my ETA", "share"], ["Take me home", "home"], ["Home", "home"], ["Take me to work", "work"],
  ["Continue on foot", "mode:fuss"], ["Switch to bike", "mode:rad"], ["Walk", "mode:fuss"], ["Skip the stop", "skip"], ["Help", "help"], ["Never mind", "cancel"],
  ["I think we should stop the navigation at some point", "-"], ["Thank you.", "-"], ["I went home yesterday and cooked dinner", "-"], ["Baker Street", "-"],
];
for (const [t, w] of DE) is("de", t, w);
for (const [t, w] of EN) is("en", t, w);
// (a later reading is the command when the first is not)
if (parse(["Wie lange Loch", "Wie lange noch"], "de")?.cmd !== "eta") { bad++; console.log("FAIL second reading"); }
if (parse(["Navigations Bänden", "Navigation beenden"], "de")?.cmd !== "end") { bad++; console.log("FAIL second reading, end"); }

const ans = (lang, text, names, want) => {
  const a = answer([text], lang, names), got = a ? (a.yes ? "yes" : a.no ? "no" : String(a.n)) : "-";
  if (got !== want) { bad++; console.log(`FAIL answer ${lang} "${text}": ${got}, wanted ${want}`); }
};
const names = ["OMV Brünner Straße", "Turmöl Prager Straße", "Shell Brünner Straße"];
for (const [t, w] of [["eins", "0"], ["Zwei.", "1"], ["die dritte", "2"], ["Nummer zwei", "1"], ["2", "1"], ["ja", "yes"], ["Nein", "no"], ["abbrechen", "no"],
  ["Turmöl", "1"], ["die Shell", "2"], ["Brünner Straße", "-"], ["vier", "-"], ["keine Ahnung was du meinst mit dieser Frage hier", "-"]]) ans("de", t, names, w);
for (const [t, w] of [["one", "0"], ["the second", "1"], ["three", "2"], ["yes", "yes"], ["no", "no"], ["cancel", "no"], ["OMV", "0"]]) ans("en", t, names, w);
if (answer(["drei"], "de", names.slice(0, 2))) { bad++; console.log("FAIL answer beyond the rows"); }

const dir = process.argv[2];
if (dir) {
  let n = 0, harm = 0;
  const taken = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    let d; try { d = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")); } catch { continue; }
    for (const r of d.results || []) {
      if (!r.nbest?.length || !["de", "en"].includes(r.lang)) continue;
      n++;
      const c = parse(r.nbest, r.lang);
      if (!c) continue;
      taken.push(`${c.cmd}${c.kind ? ":" + c.kind : ""}${c.mode ? ":" + c.mode : ""}  "${c.heard}"`);
      if (["end", "home", "work", "skip"].includes(c.cmd)) harm++;
    }
  }
  const uniq = [...new Set(taken)];
  console.log(`${n} stored readings, ${taken.length} taken for a command (${uniq.length} different), ${harm} that would end or change the drive`);
  for (const u of uniq.slice(0, 40)) console.log("  " + u);
  if (harm) bad++;
}
console.log(bad ? `${bad} failed` : "voice commands: all right");
process.exit(bad ? 1 : 0);
