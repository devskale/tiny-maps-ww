// Frame strips of the articulated vehicles through tight curves of Wien's own network (scripts/articulation.html):
// per type a row of frames from above and one from low down inside the curve, as the vehicle drives through it.
//   node scripts/articulation_shots.mjs <playwright-core index.mjs> <out dir> [before|after] [src] [TYPE ...]
// before: the placement as it was (kept in the page), with the module at src (default /site/vehicles.mjs; give the
// old module's copy, served from the repository's root, to draw the old shapes); after: DEPOT.articulate. Serves the
// repository's root itself (python3 -m http.server) on a free port; Chromium as scripts/browser.mjs starts it.
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { launch } from "./browser.mjs";

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const [pwPath, out, mode = "after", src = "/site/vehicles.mjs", ...want] = process.argv.slice(2);
if (!pwPath || !out) { console.error("usage: node scripts/articulation_shots.mjs <playwright-core index.mjs> <out dir> [before|after] [src] [TYPE ...]"); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

// the curves: a pattern of a line through the point (lon, lat), and the stretch around it
const R = Math.PI / 180, ky = 110540, kx = 111320 * Math.cos(48.2 * R);
const T = JSON.parse(fs.readFileSync(path.join(ROOT, "site/data/wien/transit2.json"), "utf8"));
function course(line, lon, lat, reach) {
  let best = null;
  for (const p of T.patterns) {
    if (T.routes[+p.r][0] !== line) continue;
    const g = [];
    for (let i = 0, x = 0, y = 0; i < p.g.length; i += 2) { x = i ? x + p.g[i] : p.g[i]; y = i ? y + p.g[i + 1] : p.g[i + 1]; g.push([(x / 1e6 - lon) * kx, (y / 1e6 - lat) * ky]); }
    for (let i = 0; i < g.length; i++) { const d = Math.hypot(g[i][0], g[i][1]); if (!best || d < best.d) best = { d, g, i }; }
  }
  // the stretch: reach metres of the course each way from its point nearest the given one
  const { g, i } = best, cum = [0];
  for (let k = 1; k < g.length; k++) cum.push(cum[k - 1] + Math.hypot(g[k][0] - g[k - 1][0], g[k][1] - g[k - 1][1]));
  const pts = g.filter((_, k) => Math.abs(cum[k] - cum[i]) <= reach);
  const k0 = g.indexOf(pts[0]);
  return { g: pts, mid: cum[i] - cum[k0] };
}
const SCENES = {
  tram: { line: "1", at: [16.38707, 48.21112], reach: 160 },
  bus: { line: "35A", at: [16.35825, 48.2332], reach: 140 },
  metro: { line: "U2", at: [16.35716, 48.21442], reach: 320 },
};
const RUNS = [
  { type: "ULFB", label: "ULF B", scene: "tram", span: 46, top: 42, low: [9, 1.7] },
  { type: "FLEX", label: "Flexity", scene: "tram", span: 46, top: 42, low: [9, 1.7] },
  { type: "E2C5", label: "E2 + c5", scene: "tram", span: 46, top: 42, low: [9, 1.7] },
  { type: "BUSG", label: "Citaro G", scene: "bus", span: 34, top: 30, low: [7, 1.7] },
  { type: "X", label: "U-Bahn X", scene: "metro", span: 160, top: 150, low: [14, 2.2] },
].filter((r) => !want.length || want.includes(r.type));

const free = () => new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const port = await free();
const server = spawn("python3", ["-I", "-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const pw = await import(pwPath), chromium = pw.chromium || pw.default?.chromium;
const browser = await launch(chromium, [port]);
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("console", m.text()); });
  await page.goto(`http://127.0.0.1:${port}/scripts/articulation.html`);
  await page.waitForFunction(() => window.READY);
  for (const run of RUNS) {
    const sc = SCENES[run.scene], c = course(sc.line, sc.at[0], sc.at[1], sc.reach);
    // the curve's inside: where the course turns towards at its point (low view from there)
    const P = (d) => { let k = 1, acc = 0; for (; k < c.g.length; k++) { const l = Math.hypot(c.g[k][0] - c.g[k - 1][0], c.g[k][1] - c.g[k - 1][1]); if (acc + l >= d) { const u = (d - acc) / l; return [c.g[k - 1][0] + (c.g[k][0] - c.g[k - 1][0]) * u, c.g[k - 1][1] + (c.g[k][1] - c.g[k - 1][1]) * u]; } acc += l; } return c.g[c.g.length - 1]; };
    const a = P(c.mid - 12), m = P(c.mid), b = P(c.mid + 12);
    const h1 = [m[0] - a[0], m[1] - a[1]], h2 = [b[0] - m[0], b[1] - m[1]], turn = Math.sign(h1[0] * h2[1] - h1[1] * h2[0]) || 1;
    const hx = b[0] - a[0], hy = b[1] - a[1], hl = Math.hypot(hx, hy), nx = (-hy / hl) * turn, ny = (hx / hl) * turn;
    const frames = Array.from({ length: 6 }, (_, f) => c.mid - run.span / 2 + (run.span * f) / 5);
    // (top: the whole curve from above, the camera fixed; close: from above the vehicle's middle, following it; low:
    // from inside the curve at eye height, following it)
    const views = [
      { name: "top", eye: [m[0] + nx * run.top * 0.15, m[1] + ny * run.top * 0.15 - 0.01, run.top], centre: [m[0] + nx * run.top * 0.15, m[1] + ny * run.top * 0.15, 0], up: [0, 1, 0], fov: 45 },
      { name: "close", follow: [0.01, -0.01, run.top * 0.42], up: [0, 1, 0], fov: 45 },
      { name: "low", follow: [nx * run.low[0], ny * run.low[0], run.low[1]], fov: run.scene === "metro" ? 70 : 62 },
    ];
    const strips = await page.evaluate((cfg) => window.RUN(cfg), { src, mode, type: run.type, label: run.label, scene: { g: c.g, cx: m[0], cy: m[1] }, frames, views, W: 480, H: 360 });
    views.forEach((v, i) => {
      const file = path.join(out, `${run.type}-${v.name}-${mode}.png`);
      fs.writeFileSync(file, Buffer.from(strips[i].split(",")[1], "base64"));
      console.log("wrote", file);
    });
  }
} finally {
  await browser.close();
  server.kill();
}
