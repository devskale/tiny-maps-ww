// The voice search's spoken dialog without a browser (site/voice-dialog.mjs): the questions it builds from real names
// of Wien (site/data/wien/names.json, written by scripts/names.py) and what the answers mean. The answers are the
// speech model's own four readings of the site's voices saying them (December 2026), so misheard ones are in here too
// ("Uban" for U-Bahn, "Verbrechen" for abbrechen, "Bye, car." for "by car").
//   node scripts/test_voice_dialog.mjs
import fs from "node:fs";
const root = new URL("../site/", import.meta.url);
const M = await import(new URL("match.mjs", root).href);
const D = await import(new URL("voice-dialog.mjs", root).href);
const errs = [];
const eq = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) errs.push(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); else console.log("ok  ", what); };

// ---------------------------------------------------------------- intent
for (const [said, rest] of [["Navigiere zum Karlsplatz", "karlsplatz"], ["Na, figiere zum Karlsplatz.", "karlsplatz"], ["Bring mich zur Weiringer Gasse.", "weiringer gasse"],
  ["Wie komme ich zum Café Zentral?", "cafe zentral"], ["How do I get to Café Central?", "cafe central"], ["Take me to Carl Splat?", "carl splat"],
  ["Navi Gere zum Brandenburger Tor", "brandenburger tor"], ["Dring mich zur Sagrada-Familie.", "sagrada familie"]])
  eq(`intent "${said}"`, M.navIntent(M.numbersToDigits(said)), { nav: true, rest });
eq('no intent "Schwedenplatz"', M.navIntent("schwedenplatz").nav, false);

// ---------------------------------------------------------------- the questions, from the city's own names
const names = fs.existsSync(new URL("data/wien/names.json", root)) ? JSON.parse(fs.readFileSync(new URL("data/wien/names.json", root))) : null;
if (names) {
  const ix = M.makeIndex(names, []), here = [16.3725, 48.2085];
  // the rows as app.js makes them (heardItems): the index's name, kind, category and score
  const LABEL = { ubahn: "U-Bahn", tram: "Straßenbahn", bus: "Bus", sehenswert: "Sehenswürdigkeit", citybike: "Citybike" };
  const rows = (q) => M.understand(q, ix, { here }).hits.map((h) => ({ name: h.e.n, pos: [h.e.x, h.e.y], n: h.e.n, k: h.e.k, c: h.e.c, score: h.score, label: LABEL[h.e.c] || (h.e.k === "stop" ? "Haltestelle" : "Straße") }));
  const st = D.choices(rows("Stephansplatz"), { lang: "de" });
  eq("Stephansplatz: asked", st.say, "Stephansplatz: die U-Bahn-Station oder der Platz?");
  eq("Stephansplatz (en): asked", D.choices(rows("Stephansplatz"), { lang: "en" }).say, "Stephansplatz: the underground station or the square?");
  eq("Schwedenplatz: station, tram, stop are one", D.choices(rows("Schwedenplatz"), { lang: "de" }).say, "Schwedenplatz: die U-Bahn-Station oder der Platz?");
  const ra = D.choices(rows("Rathaus"), { lang: "de" });
  eq("Rathaus: three kinds", ra.say, "Rathaus: die U-Bahn-Station, die Sehenswürdigkeit oder die Straße?");
  eq("\"Die Sehenswürdigkeit\"", D.whichOf(["Die Sehenswürdigkeit.", "Die Sehenswürdigkeit"], ra.choices), { pick: 1 });
  const two = [{ name: "Kirchengasse 5", n: "Kirchengasse Neubau", k: "street", score: 0.95, pos: [16.3527, 48.1997], place: "1070 Wien" },
    { name: "Kirchengasse 5", n: "Kirchengasse Favoriten", k: "street", score: 0.9, pos: [16.4039, 48.1374], place: "1100 Wien" }];
  const ki = D.choices(two, { lang: "de", nr: "5" });
  eq("Kirchengasse 5: districts", ki.say, "Kirchengasse 5: im siebten oder im zehnten Bezirk?");
  eq("one place: no question", D.choices(rows("Café Central"), { lang: "de" }).n, 1);
  // ---------------------------------------------------------------- the answers (the model's readings)
  const ans = (r) => D.whichOf(r, st.choices);
  eq("\"Platz\"", ans(["Platz.", "Platz", "Platz!", "Platz Platz"]), { pick: 1 });
  eq("\"Der Platz\"", ans(["Der Platz", "Der Platz.", "Der Platz Der Platz", "Der Platz Der"]), { pick: 1 });
  eq("\"U-Bahn\" heard as Uban", ans(["Uban Uban", "Ovan", "Ovan.", "Oman Oman"]), { pick: 0 });
  eq("\"Die U-Bahn-Station\"", ans(["Die U-Bahn-Station Die U-Bahn-Station", "Die U-Bahn-Stadion Die U-Bahn-Stadion"]), { pick: 0 });
  eq("\"Zwei\" as a digit", ans(["2.", "Zwei.", "Zwei Zwei", "2, 2."]), { pick: 1 });
  eq("\"Der erste\"", ans(["Der erste.", "Der Erste Der Erste"]), { pick: 0 });
  eq("\"Die zweite\"", ans(["Die zweite Die zweite", "Die zweite."]), { pick: 1 });
  eq("\"Abbrechen\" heard as Verbrechen", ans(["Verbrechen", "Verbrechen.", "Erbrechen.", "Erbrechen"]), { cancel: true });
  eq("\"Egal\"", ans(["Egal.", "Egal, egal."]), { any: true });
  eq("\"Ja\"", ans(["Ja, ja.", "ja ja", "Und ja, ja.", "Ja."]), { pick: 0 });
  eq("\"The square\"", ans(["The square.", "the square."]), { pick: 1 });
  eq("\"The station\"", ans(["The station.", "The station!"]), { pick: 0 });
  eq("\"Number two\"", ans(["Number two.", "Number two,"]), { pick: 1 });
  eq("\"Cancel\"", ans(["Cancel.", "Cancel"]), { cancel: true });
  eq("\"Never mind\"", ans(["Never mind.", "Nevermind."]), { cancel: true });
  eq("nothing understood", ans(["Hallo.", "Hallo"]), null);
  eq("\"Siebter Bezirk\"", D.whichOf(["Siebter Bezirk Siebter Bezirk", "Siebter Bezirk.", "7. Bezirk 7."], ki.choices), { pick: 0 });
  eq("\"Im zehnten Bezirk\"", D.whichOf(["Im zehnten Bezirk.", "Im 10. Bezirk."], ki.choices), { pick: 1 });
  eq("\"Favoriten\"", D.whichOf(["Favoriten", "Favoriten."], ki.choices), { pick: 1 });
  eq("\"Neubau\" heard as Neubar", D.whichOf(["Neubar.", "Neubau.", "Neubau"], ki.choices), { pick: 0 });
}
eq("\"Ja, genau\"", D.yesNo(["Ja, genau.", "Ja, genau. Vielen Dank."]), "yes");
eq("\"Nein\"", D.yesNo(["Nein.", "Nein, nein."]), "no");
eq("\"Yes\"", D.yesNo(["Yes?", "Yes? Yes?"]), "yes");
eq("\"No\"", D.yesNo(["No.", "No. No."]), "no");
const modes = ["auto", "rad", "fuss", "oeffi"];
eq("mode question", D.modeQuestion(modes, "de"), "Zu Fuß, mit den Öffis oder mit dem Auto?");
eq("mode question (en)", D.modeQuestion(modes, "en"), "On foot, by public transport or by car?");
eq("mode question without transit", D.modeQuestion(["auto", "rad", "fuss"], "de"), "Zu Fuß oder mit dem Auto?");
eq("\"Zu Fuß\"", D.modeOf(["Zu Fuß.", "zu Fuß."], modes), "fuss");
eq("\"Mit den Öffis\"", D.modeOf(["Mit den Öffis.", "Mit den FS."], modes), "oeffi");
eq("\"Öffis\" heard as Ephes first", D.modeOf(["Öffis.", "Ephes.", "FIS."], modes), "oeffi");
eq("\"Mit dem Auto\"", D.modeOf(["Mit dem Auto.", "Mit dem Autor."], modes), "auto");
eq("\"Mit dem Rad\"", D.modeOf(["Mit dem Rad.", "Mit dem Rat."], modes), "rad");
eq("\"By car\" heard as Bye, car", D.modeOf(["Bye, car.", "Bye car."], modes), "auto");
eq("\"Public transport\"", D.modeOf(["Public transport.", "Public transport"], modes), "oeffi");
eq("\"Walking\"", D.modeOf(["Walking.", "Walking"], modes), "fuss");
eq("\"Egal\" for the way", D.modeOf(["Egal."], modes), "any");
eq("transit not offered here", D.modeOf(["Mit den Öffis."], ["auto", "rad", "fuss"]), null);

// ---------------------------------------------------------------- how sure: act, confirm, say it again
const b = (q, score, n, i = 0, extra = {}) => ({ u: { kind: "names", q, hits: [{ score, e: { n } }], ...extra }, i });
eq("sure: heard as written", D.tier({ conf: -0.2, b: b("stephans platz", 1.03, "Stephansplatz") }), "sure");
eq("sure: a word corrected a little", D.tier({ conf: -0.2, b: b("weiringer gasse", 0.99, "Weyringergasse") }), "sure");
eq("confirm: a weak match", D.tier({ conf: -0.5, b: b("rheuma und platz", 0.79, "Reumannplatz") }), "confirm");
eq("confirm: heard rather differently", D.tier({ conf: -0.3, b: b("kakran", 0.86, "Kagranplatz") }), "confirm");
eq("confirm: the model unsure", D.tier({ conf: -0.9, b: b("karlsplatz", 1.03, "Karlsplatz") }), "confirm");
eq("sure: a lower reading naming it exactly", D.tier({ conf: -0.2, b: b("karlsplatz", 1.03, "Karlsplatz", 2) }), "sure");
eq("confirm: the house number lost", D.tier({ conf: -0.2, b: b("schulgasse", 0.97, "Schulgasse", 0, { nrSaid: "3", nr: null }) }), "confirm");
eq("again: barely believed", D.tier({ conf: -1.1, b: b("karlsplatz", 1.03, "Karlsplatz") }), "again");
eq("silent: noise", D.tier({ conf: -1.4, b: b("karlsplatz", 1.03, "Karlsplatz") }), "silent");
eq("sure: words the map does not know go on as typed", D.tier({ conf: -1.1, b: { u: { kind: "text", text: "blabla" }, i: 0 } }), "sure");
eq("pair: two names that sound alike stayed close", D.tier({ conf: -0.2, b: b("aignerstrasse", 1.03, "Aignerstraße", 0, { ask: [{}, {}] }) }), "pair");

// ---------------------------------------------------------------- names that sound alike (site/match.mjs refine)
eq("one sound: ä and e", M.vkey("Bäckerweg"), M.vkey("Beckerweg"));
eq("one sound: ai and ei", M.vkey("Aignerstraße"), M.vkey("Eignerstraße"));
eq("one sound: b and p, dt and t", [M.vkey("Neubauerweg") === M.vkey("Neupauerweg"), M.vkey("Hardter Straße") === M.vkey("Harter Straße")], [true, true]);
eq("not one sound: a vowel apart", M.vkey("Hammerweg") === M.vkey("Humerweg"), false);
const linz = fs.existsSync(new URL("data/linz/names.json", root)) ? M.makeIndex(JSON.parse(fs.readFileSync(new URL("data/linz/names.json", root))), []) : null;
if (linz) {
  const here = [14.28635, 48.30587], find = (n) => linz.list.find((e) => e.n === n && e.k === "street");
  eq("Linz: Aignerstraße sounds like Eignerstraße", M.soundsLike(find("Aignerstraße"), linz).filter((x) => x.same).map((x) => x.e.n), ["Eignerstraße"]);
  const heard = async (said, score) => { const r = await M.refine(M.bestReading(said, linz, { here }), linz, { here, score }); return { rows: r.u.hits.slice(0, 2).map((h) => h.e.n), ask: r.u.ask?.map((e) => e.n) || null }; };
  // the phone's recogniser (nothing weighed): one sound, so both, the name heard first
  eq("heard \"Aignerstraße\": asked, both rows", await heard(["Aignerstraße"]), { rows: ["Aignerstraße", "Eignerstraße"], ask: ["Aignerstraße", "Eignerstraße"] });
  // the page's model weighs them: the recording speaks clearly for the other spelling, still asked, that one first
  const favour = (name, by) => async (texts) => texts.map((t) => (t.includes(name) ? -2 : -2 - by));
  eq("weighed for Eignerstraße: asked, Eignerstraße first", await heard(["Aignerstraße"], favour("Eignerstraße", 4)), { rows: ["Eignerstraße", "Aignerstraße"], ask: ["Eignerstraße", "Aignerstraße"] });
  // a vowel apart (Hammerweg, Humerweg): asked when the recording does not tell them apart, not when it does
  eq("weighed, Humerweg close to Hammerweg: asked", (await heard(["Hammerweg"], async (t) => t.map(() => -3))).ask, ["Hammerweg", "Humerweg"]);
  eq("weighed, Hammerweg clearly: no question", (await heard(["Hammerweg"], favour("Hammerweg", 12))).ask, null);
  eq("a name without one of its sound: no question", (await heard(["Brahmsstraße"])).ask, null);
  // the question and its answers: the name said again decides nothing
  const items = ["Aignerstraße", "Eignerstraße"].map((n) => { const e = find(n); return { name: n, n, k: "street", e, pos: [e.x, e.y] }; });
  const pq = D.pairOf(items, { lang: "de" });
  eq("pair question", pq.say, "Meinst du Aignerstraße mit a oder Eignerstraße mit e?");
  eq("pair question (en)", D.pairOf(items, { lang: "en" }).say, "Did you mean Aignerstraße with a or Eignerstraße with e?");
  eq("\"Die zweite\"", D.whichOf(["Die zweite.", "Die zweite"], pq.choices), { pick: 1 });
  eq("\"Eins\"", D.whichOf(["Eins.", "1."], pq.choices), { pick: 0 });
  eq("the name again: not understood", D.whichOf(["Eignerstraße.", "Aignerstraße"], pq.choices), null);
  // typed: a misspelt street is still found
  eq("typed \"brahmsgase\"", M.bestNames("brahmsgase", linz, here, null, 3)[0]?.e.n, "Brahmsgasse");
}

if (errs.length) { console.log("FAILED\n" + errs.join("\n")); process.exit(1); }
console.log("ok");
