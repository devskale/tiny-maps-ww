// Draws link-preview pictures with the relay's own renderer (relay/og.mjs), for scripts/og_pages.py: the pages' static
// pictures look exactly as the relay's. Reads {"<file name>": "<picture query>"} and writes <out>/<file name>.png.
//   deno run --allow-read --allow-write --allow-net=tiles.openfreemap.org scripts/og_render.mjs <jobs.json> <out dir> [tile cache dir]
import { ogParams, viewOf, tileSource, ogSvg, loadAssets, renderPng } from "../relay/og.mjs";

const [jobs, out, cache = ""] = Deno.args;
await loadAssets();
// (tiles: as many as the pages need, still two at a time and kept on disk between builds)
const tiles = tileSource({ dir: cache, perMin: 1000, log: (m) => console.error(m) });
let failed = 0;
for (const [name, query] of Object.entries(JSON.parse(await Deno.readTextFile(jobs)))) {
  const o = ogParams(new URLSearchParams(query));
  if (!o || !/^[a-z0-9-]+$/.test(name)) { console.error(`${name}: not a picture`); failed++; continue; }
  const v = viewOf(o);
  let got = null;
  try { got = await tiles.forView(v); } catch { got = null; }
  // (without the tiles no picture: the page keeps the one it has)
  if (!got) { console.error(`${name}: no tiles`); failed++; continue; }
  await Deno.writeFile(`${out}/${name}.png`, await renderPng(ogSvg(o, v, got)));
}
if (failed) Deno.exit(1);
