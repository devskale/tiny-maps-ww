// What's new after an update (docs/whats-new.md): who gets the pill and what the sheet lists (site/neu.mjs), that
// site/data/whats-new.json is what scripts/whatsnew.py makes of CHANGELOG.md now, and that the new texts are in
// every language.   node scripts/test_whatsnew.mjs
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { unseen, decide } from "../site/neu.mjs";

const root = new URL("..", import.meta.url).pathname;
let bad = 0;
const ok = (cond, what) => { if (!cond) { bad++; console.log("FAIL", what); } else console.log("ok  ", what); };
const it = (en, big) => ({ de: en, en, ...(big ? { big: 1 } : {}) });
const days = [
  { d: "2026-12-10", items: [it("c1", true), it("c2")] },
  { d: "2026-12-09", items: [it("b0"), it("b1", true), it("b2")] },
  { d: "2026-12-08", items: [it("a1", true), it("a2")] },
];
const names = (l) => l.map((x) => x.en).join(",");

ok(names(unseen(days, { d: "2026-12-09", n: 2 })) === "c1,c2,b0", "since the newest day seen: its lines added at the top and every later day");
ok(names(unseen(days, { d: "2026-12-10", n: 2 })) === "", "nothing new when the newest day was seen whole");
ok(names(unseen(days, { d: "2026-12-10", n: 1 })) === "c1", "one line added at the top of the newest day");

let r = decide(days, null, false, true);
ok(!r.show && r.save?.d === "2026-12-10" && r.save.n === 2, "a first visit: no pill, everything counts as seen");
r = decide(days, null, true, true);
ok(r.show && names(r.show.big) === "c1" && names(r.show.rest) === "c2", "a visitor from before the note: the newest day only");
r = decide(days, { d: "2026-12-08", n: 2 }, true, true);
ok(r.show && names(r.show.big) === "c1,b1" && names(r.show.rest) === "c2,b0,b2", "two updates since: the big lines first, newest first");
r = decide(days, { d: "2026-12-09", n: 3 }, true, false);
ok(!r.show && r.save?.d === "2026-12-10", "switched off: no pill, the day still counts as seen");
r = decide(days, { d: "2026-12-10", n: 1, off: 1 }, true, false);
ok(r.save?.off === 1, "switched off stays off");
r = decide([{ d: "2026-12-11", items: [it("d1"), it("d2")] }, ...days], { d: "2026-12-10", n: 2 }, true, true);
ok(!r.show && r.save?.d === "2026-12-11", "only small lines new: no pill, quietly seen");
r = decide(days, { d: "2026-12-10", n: 2 }, true, true);
ok(!r.show && !r.save, "nothing new: nothing written");
r = decide(days, undefined, true, true);
ok(!r.show && !r.save, "a browser that keeps nothing: nothing at all");
const many = [{ d: "2026-12-12", items: Array.from({ length: 10 }, (_, i) => it("m" + i, i < 3)) }];
r = decide(many, { d: "2026-12-01", n: 0 }, true, true);
ok(r.show.big.length + r.show.rest.length === 8, "at most eight lines");

// the file in the repository is CHANGELOG.md's now
const json = fs.readFileSync(`${root}site/data/whats-new.json`, "utf8");
execFileSync("python3", ["-I", `${root}scripts/whatsnew.py`], { stdio: "ignore" });
ok(fs.readFileSync(`${root}site/data/whats-new.json`, "utf8") === json, "site/data/whats-new.json matches CHANGELOG.md (python3 -I scripts/whatsnew.py)");
const data = JSON.parse(json);
ok(data.days.every((d) => d.items.length >= 1 && d.items.length <= 8 && d.items.every((x) => x.de && x.en)), "every highlight in German and English");
ok(data.days.every((d) => d.items.filter((x) => x.big).length <= 2), "at most two big ones a day");

// the texts of the note in every language
const keys = ["Neu in dieser Version", "Außerdem neu", "Was ist neu", "Alle Änderungen", "Hinweis auf große Neuerungen",
  "Nach einem Update mit etwas Großem einmal ein kurzer Hinweis oben."];
const src = JSON.parse(fs.readFileSync(`${root}scripts/i18n/source.json`, "utf8")).ui, en = fs.readFileSync(`${root}site/i18n.js`, "utf8");
const miss = [];
for (const k of keys) {
  if (!(k in src)) miss.push(`source.json: ${k}`);
  if (!en.includes(JSON.stringify(k) + ":")) miss.push(`i18n.js: ${k}`);
  for (const f of fs.readdirSync(`${root}site/i18n`)) if (!JSON.parse(fs.readFileSync(`${root}site/i18n/${f}`, "utf8")).ui[k]) miss.push(`${f}: ${k}`);
}
ok(!miss.length, "every text in every language" + (miss.length ? ": " + miss.slice(0, 5).join("; ") : ""));

if (bad) { console.error(`${bad} failed`); process.exit(1); }
console.log("all passed");
