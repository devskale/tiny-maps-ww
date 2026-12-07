// The notices' sheets (Bogen "tiny vienna", page "Hinweise") at narrow widths, with the largest text and in long
// languages: nothing in them may be wider than its box (a cut word, a button running out). Each sheet is shown as the
// page shows it; nothing is tapped. Pictures of each to SHOTS (a folder), when it is set.
//   [SHOTS=folder] node scripts/test_notices_widths.mjs <playwright-core index.mjs> <base url>
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/test_notices_widths.mjs <playwright-core index.mjs> <base url>"); process.exit(2); }
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let bad = 0;
const CASES = [
  ["de", 320, "xl"], ["de", 360, "m"], ["en", 320, "xl"], ["el", 320, "m"], ["el", 360, "xl"], ["hu", 320, "xl"],
  ["fi", 320, "xl"], ["ru", 320, "xl"], ["ta", 360, "m"], ["de", 1100, "xl"],
];
for (const [lang, w, text] of CASES) {
  const ctx = await b.newContext({ viewport: { width: w, height: 740 }, locale: lang });
  await ctx.addInitScript((t) => { localStorage.setItem("tv-text", t); localStorage.setItem("tv-air", "off"); }, text);
  const page = await ctx.newPage();
  await page.goto(`${base}/wien?test&lang=${lang}`);
  await page.waitForFunction(() => document.documentElement.dataset.map === "ready", null, { timeout: 90000 });
  for (const id of ["navNotice", "camAsk"]) {
    const over = await page.evaluate((i) => {
      for (const s of document.querySelectorAll(".legal-ask")) s.hidden = true;
      const box = document.getElementById(i); box.hidden = false;
      const r0 = box.getBoundingClientRect(), out = [];
      if (r0.right > innerWidth + 1 || r0.left < -1) out.push(`sheet ${Math.round(r0.left)}..${Math.round(r0.right)} of ${innerWidth}`);
      for (const el of box.querySelectorAll("*")) {
        if (el.closest("svg") && el.tagName !== "svg") continue;
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "auto") out.push(`${el.tagName.toLowerCase()}.${el.className || el.id}: ${el.scrollWidth} > ${el.clientWidth} "${(el.textContent || "").trim().slice(0, 30)}"`);
        const r = el.getBoundingClientRect();
        if (r.width && (r.right > r0.right + 1 || r.left < r0.left - 1)) out.push(`${el.tagName.toLowerCase()}.${el.className}: outside the sheet`);
      }
      return out;
    }, id);
    await page.waitForTimeout(300);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/w${w}-${lang}-${text}-${id}.png` });
    if (over.length) bad++;
    console.log(over.length ? "FAIL" : "ok  ", lang, w, text, id, over.slice(0, 4).join(" | "));
  }
  await ctx.close();
}
await b.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
