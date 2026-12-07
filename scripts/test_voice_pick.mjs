// The voice picker in the settings (app.js VOICE_PICK, Bogen page "Stimmen") in the browser against a local server:
// each voice of English and German heard by its button (the samples the voice worker sends back must differ from
// voice to voice), the choice and the speed kept across a reload, a language with one voice (no list, its button
// plays), and a navigation (the route API answered here, as in test_nav_comfort.mjs) whose announcements ask the
// voice worker for the chosen voice and speed. The worker's messages are watched through a wrapped Worker.
// Screenshots of the states go to SHOTS (a folder), when it is set.
//   [SHOTS=folder] node scripts/test_voice_pick.mjs <playwright-core index.mjs> <base url>
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/test_voice_pick.mjs <playwright-core index.mjs> <base url>"); process.exit(2); }
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let bad = 0;
const check = (what, ok, info = "") => { if (!ok) { bad++; console.log("FAIL", what, info); } else console.log("ok", what, info); };
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const START = [16.3725, 48.2010], GOAL = [16.3390, 48.1955];
function route(url) {
  const q = new URL(url).searchParams, f = q.get("from").split(",").map(Number), t = q.get("to").split(",").map(Number);
  const kx = 111320 * Math.cos((48.2 * Math.PI) / 180), ky = 110540, m = Math.hypot((t[0] - f[0]) * kx, (t[1] - f[1]) * ky), n = Math.max(2, Math.round(m / 40));
  const line = Array.from({ length: n + 1 }, (_, i) => [f[0] + ((t[0] - f[0]) * i) / n, f[1] + ((t[1] - f[1]) * i) / n]);
  return { line, metres: Math.round(m), seconds: Math.round(m / 8),
    steps: [{ type: "depart", mod: "straight", name: "Karlsplatz", loc: line[0] }, { type: "turn", mod: "right", name: "Mariahilfer Straße", loc: line[Math.floor(n / 2)] }, { type: "arrive", mod: "", name: "", loc: line[n] }] };
}
async function open(lang, { hash = "", settings = {}, width = 390, height = 844 } = {}) {
  const ctx = await b.newContext({ viewport: { width, height }, locale: lang === "de" ? "de-AT" : "en-GB", geolocation: { longitude: START[0], latitude: START[1], accuracy: 8 }, permissions: ["geolocation"] });
  // (the settings once per context, so a reload keeps what the page stored itself)
  await ctx.addInitScript((o) => {
    for (const [k, v] of Object.entries(o)) if (localStorage.getItem("tv-test-" + k) == null) { localStorage.setItem(k, v); localStorage.setItem("tv-test-" + k, "1"); }
    window.__says = []; window.__heard = [];
    const W = window.Worker;
    window.Worker = class extends W {
      constructor(u, o) {
        super(u, o);
        this.addEventListener("message", ({ data }) => {
          if (data?.type !== "audio" || !data.audio) return;
          const a = data.audio; let h = 0, e = 0;
          for (let i = 0; i < a.length; i += 61) h = (Math.imul(h, 31) + Math.round(a[i] * 1e4)) | 0;
          for (let i = 0; i < a.length; i++) e += a[i] * a[i];
          window.__heard.push({ id: data.id, n: a.length, rate: data.rate, h, rms: Math.sqrt(e / Math.max(1, a.length)) });
        });
      }
      postMessage(m, t) { if (m?.type === "say") window.__says.push({ text: m.text, speaker: m.speaker, pick: m.pick ?? null }); return t ? super.postMessage(m, t) : super.postMessage(m); }
    };
  }, { "tv-veh": "off", "tv-air": "off", "tv-wake": "off", ...settings });
  await ctx.route("**/api/route*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(route(r.request().url())) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/wien?test&lang=${lang}${hash}`);
  await page.waitForFunction(() => !!window.__tv?.map, null, { timeout: 90000 });
  return { ctx, page, errors };
}
async function settings(page) {
  if (await page.isHidden("#settings")) await page.click("#settingsBtn");
  if (!(await page.evaluate(() => document.getElementById("grpNav").open))) await page.click("#grpNav > summary");
  await page.waitForTimeout(400);
}
// a voice's button: tapped, loading, then playing; the samples that came back for it
async function hear(page, sel, first = false) {
  const n0 = await page.evaluate(() => window.__heard.length);
  await page.click(sel);
  if (first) {
    const loading = await page.getAttribute(sel, "data-state");
    return { loading, n0 };
  }
  await page.waitForFunction((s) => document.querySelector(s)?.dataset.state === "playing", sel, { timeout: 180000 });
  const got = await page.evaluate((n) => window.__heard.slice(n), n0);
  return got[got.length - 1] || null;
}
const idle = (page, sel) => page.waitForFunction((s) => !document.querySelector(s)?.dataset.state, sel, { timeout: 30000 });

/* English: eight voices, each heard; the choice and the speed kept; a navigation in the chosen voice */
{
  const { ctx, page, errors } = await open("en", { settings: { "tv-voice": "on" } });
  await settings(page);
  check("en: the voice row says the default voice", (await page.textContent("#voicePickName")) === "Clear, female", await page.textContent("#voicePickName"));
  check("en: the speed row is there", await page.isVisible("#rowVoiceRate"));
  await shot(page, "en-01-zu");
  await page.click("#voicePickBtn");
  const names = await page.$$eval("#voicePick .vp-opt", (els) => els.map((e) => e.querySelector(".vp-name").textContent + "/" + e.querySelector(".vp-sub").textContent));
  check("en: eight voices listed", names.length === 8, names.join(", "));
  check("en: the sample sentence is named", /Plays: “In 300 metres, turn right onto Mariahilfer Straße\.”/.test(await page.textContent("#noteVoicePick")), await page.textContent("#noteVoicePick"));
  const ids = await page.$$eval("#voicePick .vp-play", (els) => els.map((e) => e.dataset.voice));
  // the first tap loads the model: the button shows it
  const first = await hear(page, `.vp-play[data-voice="${ids[0]}"]`, true);
  const sub = await page.textContent("#voicePick .vp-opt:first-child .vp-sub");
  await shot(page, "en-02-laedt");
  check("en: the first sample shows loading", first.loading === "loading" && sub === "Voice loading", `${first.loading} / ${sub}`);
  await page.waitForFunction(() => document.querySelector('.vp-play[data-voice="a000"]')?.dataset.state === "playing", null, { timeout: 180000 });
  const got = {};
  got[ids[0]] = await page.evaluate((n) => window.__heard.slice(n).pop(), first.n0);
  await idle(page, `.vp-play[data-voice="${ids[0]}"]`);
  for (const id of ids.slice(1)) {
    got[id] = await hear(page, `.vp-play[data-voice="${id}"]`);
    if (id === "nf2") await shot(page, "en-03-spielt");
    // (tapped again: stopped)
    await page.click(`.vp-play[data-voice="${id}"]`);
    await idle(page, `.vp-play[data-voice="${id}"]`);
  }
  const hashes = new Set(Object.values(got).map((x) => x?.h));
  check("en: every voice gave samples", Object.values(got).every((x) => x?.n > 24000 * 1.5), JSON.stringify(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v && { s: +(v.n / v.rate).toFixed(2), rms: +v.rms.toFixed(3) }]))));
  check("en: eight different voices", hashes.size === 8, String(hashes.size));
  const asked = await page.evaluate(() => window.__says.map((s) => s.pick?.voice));
  check("en: the worker was asked for each voice", ids.every((id) => asked.includes(id)), asked.join(","));
  // pick "News, female", faster
  await page.click('#voicePick .vp-opt:has(input[value="nf2"])');
  await page.click('#rowVoiceRate .seg button[value="fast"]');
  check("en: the row names the pick", (await page.textContent("#voicePickName")) === "News, female", await page.textContent("#voicePickName"));
  check("en: kept per language", (await page.evaluate(() => localStorage.getItem("tv-voice-pick"))) === '{"en":"nf2"}' && (await page.evaluate(() => localStorage.getItem("tv-voice-rate"))) === "fast");
  await page.reload();
  await page.waitForFunction(() => !!window.__tv?.map, null, { timeout: 90000 });
  await settings(page);
  check("en: after a reload the pick is there", (await page.textContent("#voicePickName")) === "News, female" && (await page.$eval('#voicePick input[value="nf2"]', (e) => e.checked)));
  check("en: after a reload the speed is there", (await page.getAttribute('#rowVoiceRate .seg button[value="fast"]', "aria-pressed")) === "true");
  check("en: no page errors", !errors.length, errors.join(" | "));
  await ctx.close();
}
{
  // a navigation in the chosen voice and speed
  const { ctx, page, errors } = await open("en", { hash: `#ziel=${GOAL[0]},${GOAL[1]}&zn=Westbahnhof&navi`, settings: { "tv-voice": "on", "tv-voice-pick": '{"en":"pm2"}', "tv-voice-rate": "slow" } });
  await page.waitForSelector("#navTake:not([hidden]) #navTakeGo", { timeout: 30000 });
  await page.click("#navTakeGo");
  await page.waitForFunction(() => window.__tv.nav.on && window.__says.length > 0, null, { timeout: 180000 });
  await page.waitForFunction(() => (window.__tv.voice.spoken || 0) > 0, null, { timeout: 180000 });
  const says = await page.evaluate(() => window.__says);
  check("en navigation: announced in the chosen voice and speed", says.length && says.every((s) => s.pick?.voice === "pm2" && s.pick?.rate === 0.88), JSON.stringify(says.slice(0, 3)));
  check("en navigation: no page errors", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* German: two voices; a navigation with the male one */
{
  const { ctx, page, errors } = await open("de", { settings: { "tv-voice": "on" } });
  await settings(page);
  check("de: the voice row says the default voice", (await page.textContent("#voicePickName")) === "Klar, weiblich", await page.textContent("#voicePickName"));
  await page.click("#voicePickBtn");
  check("de: two voices listed", (await page.$$("#voicePick .vp-opt")).length === 2);
  const f = await hear(page, '.vp-play[data-voice="0"]', true);
  await shot(page, "de-01-laedt");
  await page.waitForFunction(() => document.querySelector('.vp-play[data-voice="0"]')?.dataset.state === "playing", null, { timeout: 180000 });
  const a = await page.evaluate((n) => window.__heard.slice(n).pop(), f.n0);
  await shot(page, "de-02-spielt");
  await idle(page, '.vp-play[data-voice="0"]');
  const m = await hear(page, '.vp-play[data-voice="1"]');
  check("de: both voices gave samples, and they differ", a?.n > 24000 && m?.n > 24000 && a.h !== m.h, JSON.stringify({ a, m }));
  const says = await page.evaluate(() => window.__says.slice(-2).map((s) => s.speaker));
  check("de: the worker was asked for speaker 0, then 1", says.join() === "0,1", says.join());
  await page.click('#voicePick .vp-opt:has(input[value="1"])');
  check("de: kept", (await page.evaluate(() => localStorage.getItem("tv-voice-pick"))) === '{"de":"1"}');
  check("de: no page errors", !errors.length, errors.join(" | "));
  await ctx.close();
}
{
  const { ctx, page, errors } = await open("de", { hash: `#ziel=${GOAL[0]},${GOAL[1]}&zn=Westbahnhof&navi`, settings: { "tv-voice": "on", "tv-voice-pick": '{"de":"1","en":"nf2"}' } });
  await page.waitForSelector("#navTake:not([hidden]) #navTakeGo", { timeout: 30000 });
  await page.click("#navTakeGo");
  await page.waitForFunction(() => window.__tv.nav.on && (window.__tv.voice.spoken || 0) > 0, null, { timeout: 180000 });
  const says = await page.evaluate(() => window.__says);
  check("de navigation: announced by the male voice at normal speed", says.length && says.every((s) => s.speaker === 1 && s.pick?.rate === 1), JSON.stringify(says.slice(0, 3)));
  check("de navigation: no page errors", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* one voice (Polish): no list, its button plays */
{
  const { ctx, page, errors } = await open("pl", { settings: { "tv-voice": "on" } });
  await settings(page);
  check("pl: no list to open", !(await page.$("#voicePickBtn")) && (await page.isHidden("#voicePick")));
  check("pl: the one voice is named", (await page.textContent("#voicePickName")) === "Wyraźny, kobiecy", await page.textContent("#voicePickName"));
  const f = await hear(page, "#rowVoicePick .vp-play", true);
  await page.waitForFunction(() => document.querySelector("#rowVoicePick .vp-play")?.dataset.state === "playing", null, { timeout: 180000 });
  const a = await page.evaluate((n) => window.__heard.slice(n).pop(), f.n0);
  await shot(page, "pl-01-spielt");
  check("pl: the sample was made", a?.n > 22050, JSON.stringify(a));
  check("pl: no page errors", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* languages without announcements: the map starts, the rows stay away */
for (const lang of ["fr", "ar"]) {
  const { ctx, page, errors } = await open(lang);
  await settings(page);
  check(`${lang}: no voice rows`, (await page.isHidden("#rowVoicePick")) && (await page.isHidden("#rowVoiceRate")) && (await page.isHidden("#voicePick")));
  check(`${lang}: no page errors`, !errors.length, errors.join(" | "));
  await ctx.close();
}

/* a computer: the panel with the list open */
if (SHOTS) {
  const { ctx, page } = await open("de", { width: 1280, height: 900, settings: { "tv-voice": "on" } });
  await settings(page);
  await page.click("#voicePickBtn");
  await page.hover('#voicePick .vp-opt:has(input[value="1"])');
  await shot(page, "de-desktop-offen");
  await ctx.close();
}
await b.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
