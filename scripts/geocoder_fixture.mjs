// The geocoder's words as the phone's matcher makes them: fold() and koeln() of site/match.mjs for a set of names,
// written to relay/geocoder/tests/match_fixture.json, which `cargo test` (relay/geocoder/src/text.rs) compares with its
// own port. Run again whenever site/match.mjs changes its rules:
//   node scripts/geocoder_fixture.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fold, koeln } from "../site/match.mjs";

const root = new URL("..", import.meta.url).pathname;
const names = new Set([
  "Mariahilfer Straße 12", "Schönbrunner Schloßstraße", "Maria-Theresien-Straße", "Café Central", "Wörthersee", "Großglockner",
  "Weyringergasse", "Weiringergasse", "Thaliastraße", "Daliastraße", "Kärntner Straße", "Müller-Lüdenscheidt", "St. Pölten",
  "Sankt Pölten", "Hietzinger Hauptstraße", "Ottakring", "Döbling", "Pöstlingberg", "Ars Electronica Center", "Zell am See",
  "Bad Ischl", "Kitzbühel", "Exelbergstraße", "Xaver-Gruber-Gasse", "Christian-Doppler-Gasse", "Czerninplatz", "Phorusgasse",
  "Quellenstraße", "Yppenplatz", "Zieglergasse", "Đorđe", "Işık", "Ångström", "Œuvre", "Straße des 12. Februar",
]);
for (const q of JSON.parse(readFileSync(root + "scripts/geocoder_queries.json", "utf8")).queries) names.add(q.q);
const rows = [...names].map((n) => { const f = fold(n); return [n, f, f.split(" ").filter(Boolean).map(koeln)]; });
mkdirSync(root + "relay/geocoder/tests", { recursive: true });
writeFileSync(root + "relay/geocoder/tests/match_fixture.json", JSON.stringify(rows, null, 0).replace(/\],\[/g, "],\n["));
console.log(`${rows.length} names written`);
