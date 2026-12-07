// No gaps in the 3D flight decks: every family drawn from the captain's eye over a grid of looks (scripts/
// cockpit-gaps.html), the outside magenta, the windows' glass adding green; every magenta pixel left is a gap where the
// outside shows through the deck. Prints per family the gap pixels, the backing and the parts outside the hull seen,
// and the worst directions; fails on any gap or any backing seen.
//   node scripts/test_cockpit_gaps.mjs <playwright-core index.mjs> [query, e.g. f=a320,b737&vp=960x540@62] [shots dir]
// With a shots directory: the result (result.json) and the looks of each family's largest slits as pictures, the
// check's colours and the deck as drawn; COMPARE=<an earlier result.json> names the looks whose open window shrank.
// The repository's root is served on a free local port; the browser comes from scripts/browser.mjs.
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";

const [pw, query = "", shots = ""] = process.argv.slice(2);
if (!pw) { console.error("usage: node scripts/test_cockpit_gaps.mjs <playwright-core index.mjs> [query] [shots dir]"); process.exit(2); }
const root = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path.includes("..")) { res.writeHead(403).end(); return; }
  try { const b = await readFile(join(root, path)); res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream" }).end(b); }
  catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const port = server.address().port, base = `http://127.0.0.1:${port}/scripts/cockpit-gaps.html`;
const { chromium } = await import(pw);
const b = await launch(chromium, [port]);
const page = await b.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !/favicon|GPU stall/.test(m.text() + m.location().url)) errs.push(m.text()); });
await page.goto(`${base}?${query}`);
await page.waitForFunction(() => document.body.dataset.ready === "1" || null, null, { timeout: 30 * 60 * 1000 });
const result = JSON.parse(await page.evaluate(() => document.body.dataset.result));
let bad = 0;
// (an earlier run's result to compare with: COMPARE=dir/result.json; a look whose open window shrank is named)
const was = process.env.COMPARE ? JSON.parse(await readFile(process.env.COMPARE, "utf8")) : null;
for (const [id, r] of Object.entries(result)) {
  // (a gap or the backing seen fails; the parts outside the hull seen through a window are told, not failed: they are
  // the wall's own edges seen through the glass at a slant, the windows' reveals)
  const fail = r.total || r.back;
  console.log(`${fail ? "GAPS" : "ok  "} ${id.padEnd(8)} gap ${String(r.total).padStart(7)}  backing seen ${String(r.back).padStart(6)}  outside parts seen ${String(r.poke).padStart(5)}  open window ${r.win} (${r.tris} triangles)`);
  const dirs = Object.entries(r.dirs).sort((a, b) => b[1].n - a[1].n);
  for (const [k, v] of ["gap", "back", "poke"].flatMap((kind, i) => dirs.filter(([k]) => k.startsWith(kind)).slice(0, [6, 3, 2][i]))) console.log(`       ${k.padEnd(16)} ${String(v.n).padStart(6)} px  (${v.st} ${v.vp} yaw ${v.yaw} pitch ${v.pitch})`);
  if (was?.[id]) {
    const old = new Map(was[id].looks.map((l) => [[l.st, l.vp, l.yaw, l.pitch].join(), l.win]));
    const shrunk = r.looks.filter((l) => old.has([l.st, l.vp, l.yaw, l.pitch].join()) && old.get([l.st, l.vp, l.yaw, l.pitch].join()) - l.win > Math.max(200, 0.01 * old.get([l.st, l.vp, l.yaw, l.pitch].join())));
    console.log(`       open window ${was[id].win} -> ${r.win}${shrunk.length ? ", shrunk in " + shrunk.length + " looks, e.g. " + shrunk.slice(0, 3).map((l) => `${l.vp} ${l.yaw}/${l.pitch} ${old.get([l.st, l.vp, l.yaw, l.pitch].join())}->${l.win}`).join(", ") : ""}`);
  }
  if (fail) bad++;
}
if (shots) {
  await mkdir(shots, { recursive: true });
  await writeFile(join(shots, "result.json"), JSON.stringify(result));
  // (per family the looks of its three largest slits (gaps first, then backing seen, then outside parts), the check's
  // colours and the deck as drawn)
  for (const [id, r] of Object.entries(result)) {
    const order = (k) => (k.startsWith("gap") ? 0 : k.startsWith("back") ? 1 : 2);
    const looks = [...new Set(Object.entries(r.dirs).sort((a, b) => order(a[0]) - order(b[0]) || b[1].n - a[1].n).map(([, v]) => [v.vp, v.yaw, v.pitch].join("|")))].slice(0, 3);
    for (const lk of looks) for (const plain of [false, true]) {
      const [vp, yaw, pitch] = lk.split("|"), [w, h] = vp.split("@")[0].split("x").map(Number);
      const p = await b.newPage({ viewport: { width: w, height: h } });
      await p.goto(`${base}?show=${id},${yaw},${pitch},${vp}${plain ? "&plain" : ""}`);
      await p.waitForFunction(() => document.body.dataset.ready === "1" || null);
      await p.locator("canvas").screenshot({ path: join(shots, `${id}_${vp.replace("@", "_")}_y${yaw}_p${pitch}${plain ? "_deck" : "_gaps"}.png`) });
      await p.close();
    }
  }
}
if (errs.length) console.log("page messages:\n  " + [...new Set(errs)].slice(0, 10).join("\n  "));
await b.close(); server.close();
if (bad) { console.error(`${bad} famil${bad > 1 ? "ies" : "y"} with gaps or the backing seen`); process.exit(1); }
