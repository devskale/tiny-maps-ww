// The comfort features of the navigation in the browser (site/voice-command.mjs and its part of app.js) against a
// local server: a simulated drive in Wien (the position is set, the route API is answered here with a straight line,
// so nothing leaves this computer), voice commands without a microphone (?test: what was "heard" is handed to the
// page as text), a stop on the way by voice and by tap, the destination kept behind it across a reload, arriving at
// the stop, the search's quick choices. Screenshots of the states go to SHOTS (a folder), when it is set.
// With KWS (the work folder of scripts/kws_train.py) also "Hey Maps": switched on in the settings, a held-out
// recording of the wake word played into the page as its microphone wakes the command.
//   [SHOTS=folder] [KWS=folder] node scripts/test_nav_comfort.mjs <playwright-core index.mjs> <base url>
import fs from "node:fs";
import { launch } from "./browser.mjs";
const [pw, base] = process.argv.slice(2);
if (!pw || !base) { console.error("usage: node scripts/test_nav_comfort.mjs <playwright-core index.mjs> <base url>"); process.exit(2); }
const { chromium } = await import(pw);
const b = await launch(chromium, [Number(new URL(base).port)]);
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let bad = 0;
const check = (what, ok, info = "") => { if (!ok) { bad++; console.log("FAIL", what, info); } else console.log("ok", what); };
const START = [16.3725, 48.2010], GOAL = [16.3390, 48.1955];   // Karlsplatz to the west end of Mariahilfer Straße

// the route API: a straight line from "from" to "to", a corner every 40 m, one turn half way
function route(url) {
  const q = new URL(url).searchParams, f = q.get("from").split(",").map(Number), t = q.get("to").split(",").map(Number);
  const kx = 111320 * Math.cos((48.2 * Math.PI) / 180), ky = 110540, m = Math.hypot((t[0] - f[0]) * kx, (t[1] - f[1]) * ky), n = Math.max(2, Math.round(m / 40));
  const line = Array.from({ length: n + 1 }, (_, i) => [f[0] + ((t[0] - f[0]) * i) / n, f[1] + ((t[1] - f[1]) * i) / n]);
  const mid = line[Math.floor(n / 2)], car = (q.get("profile") || "car") === "car";
  return { line, metres: Math.round(m), seconds: Math.round(m / (car ? 8 : q.get("profile") === "bike" ? 4 : 1.3)),
    steps: [{ type: "depart", mod: "straight", name: "Karlsplatz", loc: line[0] }, { type: "turn", mod: "right", name: "Mariahilfer Straße", loc: mid }, { type: "arrive", mod: "", name: "", loc: line[n] }] };
}
async function open(lang, hash, settings = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: lang === "en" ? "en-GB" : "de-AT", geolocation: { longitude: START[0], latitude: START[1], accuracy: 8 }, permissions: ["geolocation"] });
  await ctx.addInitScript((o) => { for (const [k, v] of Object.entries(o)) if (v == null) localStorage.removeItem(k); else if (localStorage.getItem("tv-test-" + k) == null) { localStorage.setItem(k, v); localStorage.setItem("tv-test-" + k, "1"); } window.__vcHeard = []; },
    { "tv-voice": "off", "tv-veh": "off", "tv-air": "off", "tv-wake": "off", "tv-nav-ok": "1", ...settings });
  await ctx.route("**/api/route*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(route(r.request().url())) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/wien?test${lang === "en" ? "&lang=en" : ""}${hash}`);
  await page.waitForFunction(() => document.documentElement.dataset.boot === "ready" || window.__tv?.map?.loaded?.(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => !!window.__tv?.map, null, { timeout: 60000 });
  return { ctx, page, errors };
}
const navLink = `#ziel=${GOAL[0]},${GOAL[1]}&zn=Westbahnhof&navi`;
async function drive(page) {
  await page.waitForSelector("#navTake:not([hidden]) #navTakeGo", { timeout: 30000 });
  await page.click("#navTakeGo");
  await page.waitForFunction(() => window.__tv.nav.on && !!window.__tv.nav.route && window.__tv.nav.done != null, null, { timeout: 30000 });
  await page.waitForFunction(() => !!window.__tv.vc, null, { timeout: 15000 });
}
const say = async (page, text) => {
  await page.evaluate(() => { delete document.getElementById("navBottom").dataset.vcSaid; });
  if (!(await page.evaluate(() => window.__tv.vc.open))) await page.click("#navMic");
  await page.evaluate((t) => window.__vcHeard.push(t), text);
};
const said = (page) => page.waitForFunction(() => document.getElementById("navBottom").dataset.vcSaid, null, { timeout: 15000 }).then((h) => h.jsonValue());
const shut = (page) => page.evaluate(() => window.__tv.vc.close());
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/* German: the commands */
{
  const { ctx, page, errors } = await open("de", navLink);
  await drive(page);
  check("the microphone is in the navigation's bar", await page.isVisible("#navMic"));
  await page.click("#navMic");
  await page.waitForSelector('#vc[data-state="listening"]');
  await shot(page, "01-hoert-zu");
  await page.evaluate(() => window.__vcHeard.push("Wie lange noch?"));
  let s = await said(page);
  check("how long: time left and arrival", /^Noch .+, Ankunft \d\d:\d\d$/.test(s), s);
  await shot(page, "02-antwort");
  await shut(page);

  await say(page, "Wo bin ich");
  s = await said(page);
  check("where am I: a street", /^Du bist hier: \S+/.test(s) || s === "Ich kenne die Straße hier nicht.", s);
  await shut(page);
  await say(page, "Nochmal");
  s = await said(page);
  check("the next move again", /Mariahilfer Straße/.test(s), s);
  await shut(page);
  await say(page, "Blaukraut bleibt Blaukraut");
  s = await said(page);
  check("not a command: said so", s === "Das habe ich nicht verstanden.", s);
  await shut(page);

  // a stop by voice: the choice, an answer by number
  await say(page, "Füge einen Stopp hinzu: Supermarkt");
  await page.waitForSelector("#vc .vc-row", { timeout: 15000 });
  const rows = await page.$$eval("#vc .vc-row", (l) => l.map((x) => x.textContent));
  check("stop: up to three supermarkets with their detour", rows.length >= 1 && rows.length <= 3 && rows.every((r) => /\+\d+ min/.test(r)), rows.join(" | "));
  check("stop: numbered on the map too", (await page.$$(".vc-pin")).length === rows.length);
  await page.waitForSelector('#vc[data-state="listening"]');
  await shot(page, "03-stopp-auswahl");
  const first = await page.$eval("#vc .vc-row b", (x) => x.textContent);
  await page.evaluate(() => window.__vcHeard.push("eins"));
  s = await said(page);
  check("stop: set, the destination comes after", s === `Stopp: ${first}. Danach weiter nach Westbahnhof.`, s);
  let st = await page.evaluate(() => ({ goal: window.__tv.waypoint?.name, after: window.__tv.navAfter?.name, hash: location.hash, then: document.getElementById("navThen").textContent, pins: document.querySelectorAll(".vc-pin").length }));
  check("stop: the navigation goes to it first", st.goal === first && st.after === "Westbahnhof" && /nach=16\.339/.test(st.hash) && st.pins === 0, JSON.stringify(st));
  await page.waitForFunction(() => /Westbahnhof/.test(document.getElementById("navThen").textContent), null, { timeout: 5000 }).catch(() => {});
  check("stop: the top says what comes after", /danach weiter nach Westbahnhof/i.test(await page.textContent("#navThen")), await page.textContent("#navThen"));
  await shot(page, "04-stopp-gesetzt");
  await shut(page);

  // a reload on the way to the stop: the destination behind it is still there
  await page.reload();
  await page.waitForFunction(() => !!window.__tv?.map, null, { timeout: 60000 });
  await drive(page);
  st = await page.evaluate(() => ({ goal: window.__tv.waypoint?.name, after: window.__tv.navAfter?.name }));
  check("reload: stop and destination kept", st.goal === first && st.after === "Westbahnhof", JSON.stringify(st));

  await say(page, "Stopp überspringen");
  s = await said(page);
  st = await page.evaluate(() => ({ goal: window.__tv.waypoint?.name, after: window.__tv.navAfter, hash: location.hash }));
  check("skip the stop: on to the destination", s === "Stopp entfernt. Weiter nach Westbahnhof." && st.goal === "Westbahnhof" && !st.after && !/nach=/.test(st.hash), s + " " + JSON.stringify(st));
  await shut(page);

  // a stop by tap: "Mehr", the kinds, a row
  if (await page.isVisible("#navMore")) await page.click("#navMore");
  await page.click("#navStop");
  await page.waitForSelector('#vc[data-state="kinds"] .vc-chip');
  const chips = await page.$$eval("#vc .vc-chip", (l) => l.map((x) => x.textContent));
  check("chips: the kinds of a stop", chips.includes("Supermarkt") && chips.includes("Apotheke") && chips.includes("Tankstelle"), chips.join(","));
  await shot(page, "05-stopp-chips");
  await page.evaluate(() => { delete document.getElementById("navBottom").dataset.vcSaid; });
  await page.click('#vc .vc-chip[data-kind="apotheke"]');
  await page.waitForSelector("#vc .vc-row", { timeout: 15000 }).catch(async () => console.log("no rows after the chip:", await page.evaluate(() => JSON.stringify({ vc: document.getElementById("vc").outerHTML.slice(0, 400), hidden: document.getElementById("vc").hidden, bar: { ...document.getElementById("navBottom").dataset }, n: window.__tv.stopsAlong("apotheke").length, more: document.getElementById("navBottom").className }))));
  check("chips: no listening after a tap", (await page.getAttribute("#vc", "data-state")) === "choice");
  const apo = await page.$eval("#vc .vc-row b", (x) => x.textContent);
  await page.click("#vc .vc-row");
  s = await said(page);
  check("chips: the stop is set by a tap", s.startsWith(`Stopp: ${apo}.`), s);
  await shut(page);

  // arriving at the stop: the navigation ends there, the destination is the next goal
  const at = await page.evaluate(() => window.__tv.waypoint.pos);
  await ctx.setGeolocation({ longitude: at[0], latitude: at[1], accuracy: 5 });
  await page.waitForFunction(() => !window.__tv.nav.on, null, { timeout: 20000 });
  st = await page.evaluate(() => ({ goal: window.__tv.waypoint?.name, after: window.__tv.navAfter, hash: location.hash }));
  check("arrived at the stop: the destination is next", st.goal === "Westbahnhof" && !st.after && !/nach=/.test(st.hash), JSON.stringify(st));
  check("no page errors (German)", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* German: ending by voice is asked first; another way to travel; the voice off */
{
  const { ctx, page, errors } = await open("de", navLink);
  await drive(page);
  await say(page, "Zu Fuß weiter");
  let s = await said(page);
  check("on foot from here", s === "Zu Fuß weiter." && (await page.evaluate(() => window.__tv.nav.profile)) === "foot", s);
  await shut(page);
  await say(page, "Navigation beenden");
  await page.waitForSelector("#vc .vc-row");
  check("end: asked first", /Navigation beenden\?/.test(await page.textContent("#vc .vc-head")) && (await page.evaluate(() => window.__tv.nav.on)));
  await page.waitForSelector('#vc[data-state="listening"]');
  await shot(page, "06-beenden-frage");
  await page.evaluate(() => window.__vcHeard.push("nein"));
  s = await said(page);
  check("end: no keeps it running", s === "Die Navigation läuft weiter." && (await page.evaluate(() => window.__tv.nav.on)), s);
  await shut(page);
  await say(page, "Navigation beenden");
  await page.waitForSelector('#vc[data-state="listening"] .vc-row');
  await page.evaluate(() => window.__vcHeard.push("ja"));
  await page.waitForFunction(() => !window.__tv.nav.on, null, { timeout: 10000 });
  check("end: yes ends it", await page.isHidden("#navBottom"));
  check("no page errors (end)", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* English */
{
  const { ctx, page, errors } = await open("en", navLink, { "tv-wake": null });
  await drive(page);
  await page.waitForTimeout(2500);
  check("Hey Maps: never offered or opened by itself", !(await page.$(".vc-sheet")) && !(await page.evaluate(() => document.body.classList.contains("wake-open") || localStorage.getItem("tv-wake"))));
  await say(page, "How long?");
  let s = await said(page);
  check("English: how long", /^.+ left, arrival \d\d:\d\d$/.test(s), s);
  await shut(page);
  await say(page, "I need a pharmacy");
  await page.waitForSelector("#vc .vc-row");
  check("English: a pharmacy on the way", /Pharmacy on the way/i.test(await page.textContent("#vc .vc-head")));
  await page.waitForSelector('#vc[data-state="listening"]');
  await page.evaluate(() => window.__vcHeard.push("cancel"));
  s = await said(page);
  check("English: cancel", s === "Cancelled." && !(await page.evaluate(() => window.__tv.navAfter)), s);
  check("no page errors (English)", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* a language without a speech model and voice: no microphone, the chips still there */
{
  const { ctx, page, errors } = await open("fr", navLink.replace("#", "#"), {});
  await page.goto(`${base}/wien?test&lang=fr${navLink}`);
  await page.waitForFunction(() => !!window.__tv?.map, null, { timeout: 60000 });
  await drive(page);
  check("French: no microphone", await page.isHidden("#navMic"));
  if (await page.isVisible("#navMore")) await page.click("#navMore");
  check("French: the stop button", await page.isVisible("#navStop"));
  check("no page errors (French)", !errors.length, errors.join(" | "));
  await ctx.close();
}
/* without the voice: a long press adds a stop, the parking spot is kept at the destination, the empty search */
{
  const { ctx, page, errors } = await open("de", navLink);
  await drive(page);
  const box = await page.locator("#map").boundingBox();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4, { button: "right" });
  await page.waitForSelector("#ctx:not([hidden]) #ctxStop:not([hidden])");
  check("long press while navigating: add as a stop, no start", await page.isHidden("#ctxStart"));
  await shot(page, "08-lang-druecken");
  await page.click("#ctxStop");
  await page.waitForFunction(() => window.__tv.navAfter?.name === "Westbahnhof", null, { timeout: 10000 });
  check("long press: the spot is the stop, the destination comes after", true);
  const skip = await page.evaluate(() => window.__tv.navAfter.pos);
  await page.evaluate(() => { window.__vcHeard.length = 0; });
  await say(page, "Stopp überspringen");
  await said(page); await shut(page);
  await ctx.setGeolocation({ longitude: skip[0], latitude: skip[1], accuracy: 5 });
  await page.waitForFunction(() => !window.__tv.nav.on, null, { timeout: 20000 });
  const parked = await page.evaluate(() => JSON.parse(localStorage.getItem("tv-parked") || "null"));
  check("arrived by car: the parking spot is kept on the device", parked && Math.abs(parked.pos[0] - skip[0]) < 0.001, JSON.stringify(parked));
  // the empty search
  await page.evaluate(() => window.__tv.map.jumpTo({ center: [16.3725, 48.201], zoom: 15 }));
  await page.keyboard.press("Escape");
  await page.click("#findBtn");
  await page.waitForSelector("#findList .s-chip");
  const chips = await page.$$eval("#findList .s-chip", (l) => l.map((x) => x.textContent));
  check("empty search: the parking spot and kinds of place", /^Parkplatz von \d\d:\d\d$/.test(chips[0]) && chips.length >= 3, chips.join(" | "));
  await shot(page, "09-suche-leer");
  await page.click("#findList .s-chip:nth-child(3)");
  await page.waitForSelector('#findList [role="option"] .s-name');
  const name = await page.$eval('#findList [role="option"] .s-name', (x) => x.textContent);
  await page.click('#findList [role="option"]');
  await page.waitForSelector("#card:not([hidden])");
  await page.keyboard.press("Escape");
  if (await page.isHidden("#find")) await page.click("#findBtn");
  await page.waitForSelector("#findList .s-chip");
  const rows = await page.$$eval('#findList [role="option"]', (l) => l.map((x) => x.textContent));
  check("empty search: the place chosen last is offered", rows.some((r) => r.includes(name) && /zuletzt/.test(r)), rows.join(" | "));
  await shot(page, "10-suche-zuletzt");
  check("no page errors (search)", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* with the voice on: the question is said first, the microphone opens only when the map has stopped speaking */
{
  const { ctx, page, errors } = await open("de", navLink, { "tv-voice": "on" });
  await drive(page);
  await page.waitForFunction(() => !!window.__tv.voice.engine, null, { timeout: 120000 });
  await page.waitForFunction(() => !window.__tv.voice.playing, null, { timeout: 30000 });
  const before = await page.evaluate(() => window.__tv.voice.spoken || 0);
  await say(page, "Stopp Supermarkt");
  await page.waitForSelector("#vc .vc-row", { timeout: 30000 }).catch(async () => console.log("no rows:", await page.evaluate(() => JSON.stringify({ vc: document.getElementById("vc").outerHTML.slice(0, 300), bar: { ...document.getElementById("navBottom").dataset }, heard: window.__vcHeard, playing: window.__tv.voice.playing, until: window.__tv.voice.until, now: Date.now(), hold: window.__tv.voice.hold, busy: window.__tv.voice.busy, q: window.__tv.voice.queue.length }))));
  await page.waitForSelector('#vc[data-state="listening"]', { timeout: 60000 });
  const v = await page.evaluate(() => ({ spoken: window.__tv.voice.spoken || 0, playing: !!window.__tv.voice.playing }));
  check("voice on: the choice was said before the microphone opened, and the map is silent while it listens", v.spoken > before && !v.playing, JSON.stringify({ before, ...v }));
  await page.waitForTimeout(1500);
  check("voice on: nothing is said into the open microphone", !(await page.evaluate(() => window.__tv.voice.playing)) && (await page.getAttribute("#vc", "data-state")) === "listening");
  await page.evaluate(() => window.__vcHeard.push("eins"));
  const s = await said(page);
  check("voice on: the stop is set", /^Stopp: /.test(s), s);
  check("no page errors (voice on)", !errors.length, errors.join(" | "));
  await ctx.close();
}

/* "Hey Maps": switched on in the settings, the word wakes the microphone (a recording as the page's microphone) */
if (process.env.KWS) {
  const K = process.env.KWS, list = JSON.parse(fs.readFileSync(`${K}/synth/list.json`, "utf8")), clip = list.find((e) => e.kind === "pos" && e.voice === "de1-s1.12-p0");
  const pcm = fs.readFileSync(`${K}/synth/${clip.file}`).subarray(44), lead = Buffer.alloc(16000 * 2 * 4), tail = Buffer.alloc(16000 * 2 * 6), data = Buffer.concat([lead, pcm, tail]);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8); head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(16000, 24); head.writeUInt32LE(32000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(data.length, 40);
  const { ctx, page, errors } = await open("de", navLink, { "tv-wake": "on" });
  await ctx.route("**/__wake.wav", (r) => r.fulfill({ contentType: "audio/wav", body: Buffer.concat([head, data]) }));
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext(), buf = await ac.decodeAudioData(await (await fetch("/__wake.wav")).arrayBuffer());
      const src = ac.createBufferSource(), dst = ac.createMediaStreamDestination();
      src.buffer = buf; src.connect(dst); src.start();
      return dst.stream;
    };
  });
  await drive(page);
  await page.waitForFunction(() => document.body.classList.contains("wake-open"), null, { timeout: 15000 });
  check("Hey Maps: switched on, the microphone shows it is open", await page.evaluate(() => document.getElementById("navMic").classList.contains("is-open") && localStorage.getItem("tv-wake") === "on" && document.getElementById("setWake").checked));
  await page.waitForSelector('#vc[data-state="listening"]', { timeout: 20000 });
  check("Hey Maps: the word wakes the command", (await page.evaluate(() => document.body.dataset.wakeHits)) === "1");
  await shot(page, "11-hey-maps-geweckt");
  await page.evaluate(() => window.__vcHeard.push("Wie lange noch"));
  const s = await said(page);
  check("Hey Maps: then one command", /^Noch /.test(s), s);
  await shut(page);
  await page.click("#navEnd");
  await page.waitForFunction(() => !document.body.classList.contains("wake-open"), null, { timeout: 5000 });
  check("Hey Maps: the microphone is shut when the navigation ends", true);
  check("no page errors (Hey Maps)", !errors.length, errors.join(" | "));
  await ctx.close();
}
await b.close();
console.log(bad ? `${bad} failed` : "navigation comfort: all right");
process.exit(bad ? 1 : 0);
