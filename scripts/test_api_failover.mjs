// The map's choice of API server in a real browser (site/app.js apiFetch, docs/api-relay.md): api.nenaj.at first, the
// Worker's /api/ when it is down, slow or failing, and api.nenaj.at again when the Worker answers with its limit.
//   node scripts/test_api_failover.mjs <playwright-core index.mjs> <local server> <relay port>
// The local server (local/serve.mjs) stands for maps.nenaj.at and its Worker: start it with API=http://127.0.0.1:<relay
// port>, so its pages name that relay (data-api) as the website names api.nenaj.at. This script starts and stops the
// relay itself (relay/api.mjs, DENO or deno on the PATH), with a made-up Photon: nothing is asked on the internet. The
// Worker's answers are made up in the browser (page.route), so they too never reach a service.
// The browser comes from scripts/browser.mjs (CHROMIUM, CHROMIUM_ARGS with --secure-local-port={port}), sandbox on.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { launch } from "./browser.mjs";

const [pw, base, relayPort] = process.argv.slice(2);
if (!pw || !base || !relayPort) { console.error("usage: node scripts/test_api_failover.mjs <playwright-core index.mjs> <local server> <relay port>"); process.exit(2); }
const { chromium } = await import(pw);
const REPO = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const RELAY = `http://127.0.0.1:${relayPort}`;
let failed = 0;
const check = (ok, what, extra = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${extra ? " " + extra : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// a made-up Photon: every search finds one place named after it
const photon = createServer((req, res) => {
  const q = new URL(req.url, "http://x").searchParams.get("q") || "";
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ features: [{ geometry: { coordinates: [16.3725, 48.2083] }, properties: { name: `${q} (relay)`, city: "Wien", postcode: "1010" } }] }));
});
await new Promise((r) => photon.listen(0, "127.0.0.1", r));
const PHOTON = `http://127.0.0.1:${photon.address().port}`;

let relay = null;
async function relayUp() {
  relay = spawn(process.env.DENO || "deno", ["run", "--no-prompt", `--allow-net=photon.komoot.io,nominatim.openstreetmap.org,127.0.0.1:${relayPort},127.0.0.1:${photon.address().port}`, "--allow-env", `--allow-read=${REPO}`, `${REPO}/relay/api.mjs`],
    { env: { ...process.env, API_PORT: relayPort, API_ALLOW_LOCAL: "1", API_UPSTREAM_OVERRIDE: `photon.komoot.io=${PHOTON}/` }, stdio: ["ignore", "ignore", "pipe"] });
  let out = "";
  relay.stderr.on("data", (d) => { out += d; });
  for (let i = 0; i < 100 && !out.includes("api relay on"); i++) await sleep(100);
  if (!out.includes("api relay on")) throw new Error("relay did not start: " + out);
}
async function relayDown() { if (!relay) return; relay.kill("SIGTERM"); await new Promise((r) => relay.once("exit", r)); relay = null; }

const b = await launch(chromium, [Number(new URL(base).port), Number(relayPort)]);
const WORKER = new URL(base).origin + "/api/";
// a page of Vienna with the Worker's answers made up: "ok" a place, "limit" Cloudflare's daily limit (error 1027)
async function open(worker = "ok") {
  const ctx = await b.newContext({ viewport: { width: 1200, height: 800 }, locale: "de-AT" });
  const page = await ctx.newPage(), seen = [], errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  page.on("request", (r) => { if (r.url().includes("/api/geocode")) seen.push(r.url().startsWith(RELAY) ? "relay" : "worker"); });
  const all = [];   // every /api/ question: where it went and which interface
  page.on("request", (r) => { const m = r.url().match(/\/api\/([a-z0-9]+)/); if (m) all.push(`${r.url().startsWith(RELAY) ? "relay" : "worker"}:${m[1]}`); });
  const mode = { worker };
  await page.route(WORKER + "**", (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") || "";
    if (mode.worker === "limit") return route.fulfill({ status: 429, contentType: "text/plain", body: "error code: 1027" });
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "Cache-Control": "public, max-age=86400" },
      body: JSON.stringify([{ name: `${q} (worker)`, sub: "Wien", pos: [16.3725, 48.2083] }]) });
  });
  await page.goto(`${base}/wien?test=1`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.map === "ready", null, { timeout: 60000 });
  return { page, ctx, seen, all, errors, mode };
}
// one address search by hand: a name no place on the map has, so the page asks /api/geocode, while typing (ac=1)
// and again on Enter: two questions, whose order the checks read
let n = 0;
async function search(t, word = "Qzxv") {
  const q = `${word}${++n} Gasse`, from = t.seen.length;
  await t.page.evaluate(() => { if (document.getElementById("find").hidden) document.getElementById("findBtn").click(); });
  await t.page.fill("#findInput", q);
  await t.page.press("#findInput", "Enter");
  await t.page.waitForTimeout(400);
  for (let i = 0; i < 80 && !(await t.page.evaluate(() => document.querySelector("#findList")?.textContent || "")).includes(q.split(" ")[0] + ""); i++) await t.page.waitForTimeout(100);
  const shown = await t.page.evaluate(() => document.querySelector("#findList")?.textContent || "");
  const by = shown.includes("(relay)") ? "relay" : shown.includes("(worker)") ? "worker" : "none";
  const note = await t.page.evaluate(() => !!document.querySelector(".limit-note"));
  return { by, asked: t.seen.slice(from), note };
}

try {
  await relayUp();
  // 1. both up: api.nenaj.at answers, the Worker is never asked
  let t = await open();
  let r = await search(t);
  check(r.by === "relay" && !r.asked.includes("worker"), "relay up: the answer comes from the relay, the Worker is not asked", JSON.stringify(r));
  await t.ctx.close();

  // 2. relay down: the Worker answers, and for the next minutes the relay is not tried again
  await relayDown();
  t = await open();
  r = await search(t);
  check(r.by === "worker" && r.asked[0] === "relay", "relay down: the Worker answers", JSON.stringify(r));
  r = await search(t);
  check(r.by === "worker" && !r.asked.includes("relay"), "relay down: the next search goes to the Worker at once", JSON.stringify(r));

  // 3. relay still remembered as down, Worker at its daily limit: the relay is asked after all and answers, no note
  await relayUp();
  t.mode.worker = "limit";
  r = await search(t);
  check(r.by === "relay" && r.asked.join().startsWith("worker,relay") && !r.note, "Worker at its limit: the relay answers, no note about the limit", JSON.stringify(r));
  r = await search(t);
  check(r.by === "relay" && !r.asked.includes("worker"), "after that the relay comes first again", JSON.stringify(r));
  await t.ctx.close();

  // 4. both out (relay down, Worker at its limit): the page says the search is paused (the note), no error
  await relayDown();
  t = await open("limit");
  r = await search(t);
  check(r.note && r.by === "none", "relay down and Worker at its limit: the note about the limit", JSON.stringify(r));
  check(!t.errors.length, "no page errors", JSON.stringify(t.errors));
  await t.ctx.close();

  // 5. relay slow (no answer within 4 s) and relay failing at one interface (502): the Worker answers
  await relayUp();
  t = await open();
  await t.page.route(RELAY + "/api/geocode**", async (route) => { await sleep(6000); await route.continue().catch(() => {}); });
  const t0 = Date.now();
  r = await search(t, "Slow");
  check(r.by === "worker" && Date.now() - t0 < 9000, "relay slow: the Worker answers after about 4 s", `${JSON.stringify(r)} ${Date.now() - t0} ms`);
  // (slow at the search is one service being slow, not the server: the other interfaces still go to the relay)
  const from = t.all.length;
  await t.page.evaluate(() => window.__apiFetch("/api/stoerungen").then((x) => x.status));
  check(t.all.slice(from)[0] === "relay:stoerungen", "relay slow at the search: another interface still goes to the relay", JSON.stringify(t.all.slice(from)));
  await t.ctx.close();
  t = await open();
  await t.page.route(RELAY + "/api/geocode**", (route) => route.fulfill({ status: 502, body: "upstream timeout", headers: { "Access-Control-Allow-Origin": "*" } }));
  r = await search(t);
  check(r.by === "worker" && r.asked.join().startsWith("relay,worker") && r.asked.filter((x) => x === "relay").length === 1, "relay failing at the search (502): the Worker answers", JSON.stringify(r));
  r = await search(t);
  check(r.by === "worker" && !r.asked.includes("relay"), "and the next search goes to the Worker at once", JSON.stringify(r));
  check(!t.errors.length, "no page errors", JSON.stringify(t.errors));
  await t.ctx.close();
} finally {
  await relayDown();
  await b.close();
  photon.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
