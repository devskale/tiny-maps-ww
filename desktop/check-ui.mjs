// The launcher's window in every language, without the app: ui/ in a headless browser with a stand-in for Tauri,
// drawn in its tallest states (running with both notes and the unsaved note, the error after a stop with a long
// system message, the slow first start) and with the update line in the footer (a newer version, loading, installing,
// failed). For each it checks that nothing leaves the 400 x 580 window, no text is
// wider than its box, no word is broken across lines, and every key and placeholder of en.js is there; it saves a
// screenshot of each. Exit 0 when all is well.
//   node desktop/check-ui.mjs [--engine chromium|webkit] [--out dir] [--langs de,en,ar]
//   node desktop/check-ui.mjs --words       (only the words, no browser)
//   (needs playwright-core; CHROMIUM / CHROMIUM_ARGS as in scripts/browser.mjs)
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "../scripts/browser.mjs";

const UI = join(dirname(fileURLToPath(import.meta.url)), "ui");
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const engine = arg("--engine", "chromium");
const out = arg("--out", "ui-check");

// the words: every language has every key of en.js, the same placeholders, no arrows, no emoji, no soft hyphens
const all = {};
globalThis.tinyMapsStrings = (lang, words) => { all[lang] = words; };
for (const f of readdirSync(join(UI, "i18n")).filter((f) => f.endsWith(".js")).sort()) {
  new Function(readFileSync(join(UI, "i18n", f), "utf8"))();
}
const langs = (arg("--langs", "") || Object.keys(all).join(",")).split(",");
const problems = [];
const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join(" ");
for (const [lang, words] of Object.entries(all)) {
  for (const [key, en] of Object.entries(all.en)) {
    const w = words[key];
    if (typeof w !== "string" || !w.trim()) { problems.push(`${lang} ${key}: missing`); continue; }
    if (holes(w) !== holes(en)) problems.push(`${lang} ${key}: placeholders ${holes(w)} instead of ${holes(en)}`);
    if (/[←-⇿⟰-⟿⤀-⥿­]|->|=>|\p{Extended_Pictographic}/u.test(w)) problems.push(`${lang} ${key}: arrow, emoji or soft hyphen`);
    if ((w.match(/tiny[\s-]*maps/gi) || []).some((m) => m !== "tiny maps")) problems.push(`${lang} ${key}: "tiny maps" is not written as is`);
  }
  for (const key of Object.keys(words)) if (!(key in all.en)) problems.push(`${lang} ${key}: not a key of en.js`);
}

// --words: only the words, without a browser (check.yml)
if (process.argv.includes("--words")) {
  for (const p of problems) console.log(`FAILED ${p}`);
  console.log(`${Object.keys(all).length} languages, ${Object.keys(all.en).length} words each: ${problems.length ? `${problems.length} problems` : "all there"}`);
  process.exit(problems.length || Object.keys(all).length !== 51 ? 1 : 0);
}

mkdirSync(out, { recursive: true });
const base = { port: 8789, pace: "live", openAtStart: true, browser: true, slow: false, recovering: false, moved: null,
  failure: "port", afterRun: false, system: "", unsaved: false, update: null, seq: 1 };
// (the update line in the tallest running state: both notes, and the unsaved note it takes the place of)
const tallest = { phase: "running", recovering: true, moved: { why: "own", port: 8787 }, unsaved: true };
const STATES = {
  running: { phase: "running", recovering: true, moved: { why: "own", port: 8787 }, unsaved: true },
  failed: { phase: "failed", failure: "stopped", afterRun: true,
    system: "Address already in use (os error 98): the operating system could not open a listening socket for 127.0.0.1" },
  starting: { phase: "starting", slow: true, browser: false },
  "update-available": { ...tallest, update: { state: "available", version: "1.0.125", percent: null } },
  "update-loading": { ...tallest, update: { state: "loading", version: "1.0.125", percent: 42 } },
  "update-installing": { ...tallest, update: { state: "installing", version: "1.0.125", percent: null } },
  "update-failed": { ...tallest, update: { state: "failed", version: "1.0.125", percent: null } },
};
const SPACELESS = new Set(["zh-CN", "zh-TW", "ja", "th"]);
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg" };

const pw = await import("playwright-core");
const browser = engine === "webkit" ? await pw.webkit.launch() : await launch(pw.chromium);
const page = await browser.newPage({ viewport: { width: 400, height: 580 }, deviceScaleFactor: 2 });
await page.route("http://launcher.test/**", (route) => {
  const path = new URL(route.request().url()).pathname;
  if (path === "/blank") return route.fulfill({ body: "", contentType: "text/html" });
  try {
    route.fulfill({ body: readFileSync(join(UI, path === "/" ? "index.html" : decodeURIComponent(path))), contentType: TYPES[extname(path) || ".html"] });
  } catch { route.fulfill({ status: 404, body: "" }); }
});
await page.addInitScript(() => {
  const view = JSON.parse(sessionStorage.getItem("view"));
  window.__drawn = [];
  window.__TAURI__ = {
    core: { invoke: async (cmd, args) => { if (cmd === "view") return view; if (cmd === "drawn") window.__drawn.push(args); return null; } },
    event: { listen: async () => () => {} },
  };
});

let shots = 0;
for (const lang of langs) {
  for (const [state, extra] of Object.entries(STATES)) {
    const view = { ...base, ...extra, lang };
    await page.goto("http://launcher.test/blank");
    await page.evaluate((v) => sessionStorage.setItem("view", JSON.stringify(v)), view);
    await page.goto("http://launcher.test/");
    await page.waitForFunction(() => window.__drawn.some((d) => d.filled), null, { timeout: 10000 })
      .catch(() => problems.push(`${lang} ${state}: the window did not draw`));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);   // (the switch moves for 150 ms)
    const found = await page.evaluate((spaceless) => {
      const bad = [];
      const name = (el) => el.className ? `.${String(el.className).split(" ")[0]}` : el.tagName.toLowerCase();
      const visible = (el) => el.offsetParent !== null || el === document.body;
      for (const el of document.querySelectorAll(".win *")) {
        if (!visible(el) || el.closest(".poster-pic")) continue;
        const r = el.getBoundingClientRect();
        if (r.width && (r.left < -0.5 || r.right > 400.5 || r.top < -0.5 || r.bottom > 580.5)) bad.push(`${name(el)} leaves the window (${Math.round(r.left)}..${Math.round(r.right)}, ${Math.round(r.top)}..${Math.round(r.bottom)})`);
        if (el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 0.5 && getComputedStyle(el).display !== "inline") bad.push(`${name(el)} is wider than its box: "${el.textContent.slice(0, 40)}"`);
      }
      const foot = document.querySelector(".foot").getBoundingClientRect();
      for (const s of document.querySelectorAll(".win > section")) {
        if (!s.hidden && s.getBoundingClientRect().bottom > foot.top + 0.5) bad.push(`${name(s)} runs into the footer`);
      }
      if (!spaceless) {
        const walk = document.createTreeWalker(document.querySelector(".win"), NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (!n.parentElement || !visible(n.parentElement)) continue;
          const re = /\S+/g;
          for (let m = re.exec(n.data); m; m = re.exec(n.data)) {
            const range = document.createRange();
            range.setStart(n, m.index);
            range.setEnd(n, m.index + m[0].length);
            const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.bottom)));
            if (lines.size > 1) bad.push(`word broken across lines: "${m[0]}"`);
          }
        }
      }
      const shrunk = [...document.querySelectorAll(".win *")].filter((el) => el.style.fontSize).map((el) => `${name(el)} ${el.style.fontSize}`);
      const zoom = document.querySelector(".win > section:not([hidden])").style.zoom;
      return { bad, shrunk, tight: document.querySelector(".win").className + (zoom ? ` zoom ${zoom}` : "") };
    }, SPACELESS.has(lang));
    for (const b of found.bad) problems.push(`${lang} ${state}: ${b}`);
    await page.screenshot({ path: join(out, `${lang}-${state}.png`) });
    shots++;
    if (found.shrunk.length || found.tight !== "win") console.log(`${lang} ${state}: ${found.tight} ${found.shrunk.join(", ")}`);
  }
}
await browser.close();
for (const p of problems) console.log(`FAILED ${p}`);
console.log(`${langs.length} languages, ${shots} screenshots in ${out} (${engine}): ${problems.length ? `${problems.length} problems` : "all fit"}`);
process.exit(problems.length ? 1 : 0);
