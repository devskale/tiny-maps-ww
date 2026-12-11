#!/usr/bin/env node
// A picture of the map, and a look into the page, without a hand: headless Chrome by the DevTools protocol.
// usage: node tools/shot.mjs <url> <out.png> [--wait ms] [--until "<js, true when ready>"] [--timeout ms] [--eval "<js>"]
//        node tools/shot.mjs <url> <out.png> ... --series <n> --every <ms>        (n pictures, out-1.png, out-2.png ...)
// The page under ?test exposes the map as window.__tv.map (app.js), so --eval can read layers, the legend and the card.
// The site is served by `python3 local/dev_server.py` (port 8790); nothing here starts a server.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const [url, out, ...rest] = process.argv.slice(2);
if (!url || !out) { console.error("usage: node tools/shot.mjs <url> <out.png> [--wait ms] [--until js] [--timeout ms] [--eval js] [--series n --every ms]"); process.exit(2); }
const opt = (name, d) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : d);
const wait = +opt("--wait", 15000), timeout = +opt("--timeout", 90000), series = +opt("--series", 1), every = +opt("--every", 0), until = opt("--until", ""), evalJs = opt("--eval", "");
const port = 9400 + Math.floor(Math.random() * 500), profile = `/tmp/shot-chrome-${port}`;
mkdirSync(profile, { recursive: true });
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1400,900", "--hide-scrollbars",
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const problems = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  else if (d.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(d.params.type)) problems.push(d.params.type + ": " + d.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
  else if (d.method === "Runtime.exceptionThrown") problems.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send("Runtime.enable"); await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
if (until) { const t0 = Date.now(); while (Date.now() - t0 < timeout && !(await evaluate(until))) await sleep(500); console.log("ready after", Date.now() - t0, "ms"); }
await sleep(wait);
for (let k = 1; k <= series; k++) {
  if (evalJs) console.log("eval:", JSON.stringify(await evaluate(evalJs)));
  const file = series > 1 ? out.replace(/(\.png)?$/, `-${k}.png`) : out;
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(file, Buffer.from(shot.result.data, "base64"));
  console.log(file);
  if (k < series) await sleep(every);
}
console.log(problems.length ? "console:\n  " + problems.slice(-10).join("\n  ") : "console: clean");
ws.close(); chrome.kill();
