// Impressum and Datenschutz (Legal notice, Privacy) in their sheet over the map (site/legal-sheet.mjs): the footer's
// link opens the sheet without leaving the map (the same page, performance.timeOrigin unchanged), the address shows
// the page's path and keeps the map's #part, the switch and the links between the pages change the page in the same
// sheet and the same step of the history, Esc, the X and back close it and give the map's address back, forward after
// that does not show /impressum over the map, and a direct visit to /impressum is the page of its own. Phone (touch)
// and computer, German and English, and the widths 320 to 1600 without anything wider than the sheet.
//   node scripts/test_legal_sheet.mjs <playwright-core index.mjs> <base url> [pictures folder]
// Needs the legal pages in site/ (impressum.html, datenschutz.html, legal.html, privacy.html, legal.css).
import { launch } from "./browser.mjs";
const [pw, base, out] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/test_legal_sheet.mjs <playwright-core index.mjs> <base url> [pictures folder]"); process.exit(2); }
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
let bad = 0;
const LEGAL = new Set(["/impressum", "/datenschutz", "/legal", "/privacy"]);
// (the map's own address: its path changes as it flies in or out, /wien or /oesterreich; never a legal page's)
const mapAddress = (s) => !LEGAL.has(s.path) && s.path === s.mapPath;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${what}`); };
const shot = async (page, name) => { if (out) await page.waitForTimeout(700), await page.screenshot({ path: `${out}/${name}.png` }); };
const state = (page) => page.evaluate(() => {
  const s = document.getElementById("legal");
  return { open: !!s && !s.hidden && s.getClientRects().length > 0, title: s?.querySelector(".legal-title")?.textContent || "", path: location.pathname,
    hash: location.hash, len: history.length, origin: performance.timeOrigin, map: document.documentElement.dataset.map,
    tab: s?.querySelector('.legal-tab[aria-current="page"]')?.textContent || "", mapPath: window.__sheets?.mapPath() };
});
const closed = (page) => page.waitForFunction(() => { const s = document.getElementById("legal"); return !s || s.hidden; }, null, { timeout: 5000 }).then(() => true, () => false);
const opened = (page) => page.waitForFunction(() => { const s = document.getElementById("legal"); return s && !s.hidden && s.querySelector(".legal-body").childElementCount > 0; }, null, { timeout: 8000 }).then(() => true, () => false);

const RUNS = [
  { name: "phone-de", locale: "de-AT", lang: "de", vp: { width: 390, height: 844 }, phone: true, pages: ["/impressum", "/datenschutz", "Impressum", "Datenschutz"] },
  { name: "desktop-de", locale: "de-AT", lang: "de", vp: { width: 1280, height: 800 }, phone: false, pages: ["/impressum", "/datenschutz", "Impressum", "Datenschutz"] },
  { name: "phone-en", locale: "en-GB", lang: "en", vp: { width: 390, height: 844 }, phone: true, pages: ["/legal", "/privacy", "Legal notice", "Privacy"] },
  { name: "desktop-en", locale: "en-GB", lang: "en", vp: { width: 1280, height: 800 }, phone: false, pages: ["/legal", "/privacy", "Legal notice", "Privacy"] },
];
for (const r of RUNS) {
  console.log(`-- ${r.name}`);
  const ctx = await b.newContext({ viewport: r.vp, locale: r.locale, hasTouch: r.phone, isMobile: r.phone, deviceScaleFactor: r.phone ? 2 : 1 });
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(`${base}/wien?test=1&lang=${r.lang}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.map === "ready", null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const s0 = await state(page);
  const [first, second, firstT, secondT] = r.pages;
  // the footer's link (on a phone a tap; the footer may lie under other things there, then the link is clicked as a link)
  const link = page.locator(`#foot a[href="${first}"]`);
  const tap = await link.isVisible() ? (r.phone ? link.tap({ timeout: 3000 }) : link.click({ timeout: 3000 })).then(() => true, () => false) : false;
  if (!tap) await link.evaluate((a) => a.click());
  check(await opened(page), `${first}: the sheet opens`);
  let s = await state(page);
  check(s.origin === s0.origin && s.map === "ready", "the map stays loaded (same page)");
  check(s.path === first && !LEGAL.has(s.mapPath), `the address is ${first} with the map's #part (${s.path}${s.hash.slice(0, 30)})`);
  check(s.title === firstT && s.tab === firstT, `title and switch say ${firstT} (${s.title} / ${s.tab})`);
  check(await page.evaluate(() => !document.querySelector("#legal script, #legal style, #legal [onclick], #legal [style]:not(.legal-body)") && !document.querySelector("#legal .legal-body h1, #legal .legal-body a.back")), "no scripts, styles, handlers, h1 or back link in the sheet");
  check(await page.evaluate(() => [...document.querySelectorAll("#legal .legal-body a[href^='http']")].filter((a) => !a.dataset.page).every((a) => a.target === "_blank" && a.rel.includes("noopener"))), "links to other sites open in a new tab");
  await shot(page, `${r.name}-1-${first.slice(1)}`);
  // the switch: the other page, same step
  const len = s.len;
  await page.locator(`#legal .legal-tab[href="${second}"]`).click();
  await page.waitForFunction((t) => document.querySelector("#legal .legal-title")?.textContent === t, secondT, { timeout: 8000 }).catch(() => {});
  s = await state(page);
  check(s.path === second && s.title === secondT && s.len === len && s.open, `the switch shows ${second} in the same step (${s.path}, ${s.title}, history ${s.len})`);
  await shot(page, `${r.name}-2-${second.slice(1)}`);
  // a link inside the page to the other one: in the same sheet
  const inner = page.locator(`#legal .legal-body a[data-page="${first.slice(1)}"]`).first();
  if (await inner.count()) {
    await inner.click();
    await page.waitForFunction((t) => document.querySelector("#legal .legal-title")?.textContent === t, firstT, { timeout: 8000 }).catch(() => {});
    s = await state(page);
    check(s.path === first && s.title === firstT && s.origin === s0.origin, `the link in the text opens ${first} in the sheet`);
  }
  // the language's other version from the text ("English version" / "Deutsche Fassung"): also in the sheet
  const lang = page.locator('#legal .legal-body a[data-page][hreflang]').first();
  if (await lang.count()) {
    const to = await lang.getAttribute("data-page");
    await lang.click();
    await page.waitForFunction((p) => location.pathname === "/" + p, to, { timeout: 8000 }).catch(() => {});
    s = await state(page);
    check(s.path === "/" + to && s.open && s.origin === s0.origin, `the other language (/${to}) in the same sheet`);
  }
  // back: closes the sheet, the map's address again, the map as it was
  await page.goBack({ waitUntil: "commit" }).catch(() => {});
  check(await closed(page), "back closes the sheet");
  await page.waitForTimeout(400);
  s = await state(page);
  check(mapAddress(s) && s.origin === s0.origin, `after back: the map's address (${s.path}) and the same page`);
  // forward: no sheet, and still the map's address
  await page.goForward({ waitUntil: "commit" }).catch(() => {});
  await page.waitForTimeout(500);
  s = await state(page);
  check(!s.open && mapAddress(s) && s.origin === s0.origin, `forward again: no sheet, the map's address (${s.path})`);
  // Esc and the X
  await link.evaluate((a) => a.click());
  await opened(page);
  await page.keyboard.press("Escape");
  check(await closed(page), "Esc closes it");
  await page.waitForTimeout(400);
  s = await state(page);
  check(mapAddress(s), `after Esc: the map's address (${s.path})`);
  await link.evaluate((a) => a.click());
  await opened(page);
  await page.locator("#legal .legal-x").click();
  check(await closed(page), "the X closes it");
  await page.waitForTimeout(400);
  s = await state(page);
  check(mapAddress(s) && s.origin === s0.origin && s.map === "ready", `after the X: the map's address, the map still loaded (${s.path})`);
  check(!errs.length, `no page errors ${errs.length ? JSON.stringify(errs) : ""}`);
  // widths: nothing in the sheet wider than its body
  const widths = r.phone ? [320, 360, 390, 430] : [700, 1100, 1360, 1600];
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: r.vp.height });
    await link.evaluate((a) => a.click());
    await opened(page);
    await page.waitForTimeout(600);
    const o = await page.evaluate(() => {
      const s = document.getElementById("legal"), body = s.querySelector(".legal-body"), r = s.getBoundingClientRect();
      const wide = [...s.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > r.right + 1 || x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== "visible");
      return { wide: wide.map((x) => x.className || x.tagName).slice(0, 4), inside: r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5, bodyScroll: body.scrollWidth <= body.clientWidth };
    });
    check(!o.wide.length && o.inside && o.bodyScroll, `${w} px: inside the window, nothing wider ${o.wide.length ? JSON.stringify(o.wide) : ""}`);
    if (w === widths[0] || w === widths.at(-1)) await shot(page, `${r.name}-w${w}`);
    await page.keyboard.press("Escape");
    await closed(page);
  }
  await ctx.close();
}
// a direct visit: the page of its own
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), page = await ctx.newPage();
  for (const p of ["/impressum", "/datenschutz", "/legal", "/privacy"]) {
    const res = await page.goto(base + p, { waitUntil: "load" });
    const o = await page.evaluate(() => ({ h1: document.querySelector("main h1")?.textContent, map: !!document.getElementById("map") }));
    check(res?.ok() && o.h1 && !o.map, `a direct visit to ${p} is the page of its own (${o.h1})`);
  }
  await ctx.close();
}
await b.close();
if (bad) { console.error(`${bad} check(s) failed`); process.exit(1); }
