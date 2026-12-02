// The map's blip pictures as one SVG sprite for the plain list pages: site/blips.svg, <symbol id="<kind>">.
// Same drawing as iconSvg() in site/app.js (colours read from there, pictograms from site/icons.js).
import fs from "node:fs";
const { ICONS, CAT_ICON } = await import(new URL("../site/icons.js", import.meta.url));
const app = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
const GLYPH = Function(`return (${app.match(/const GLYPH = (\{[\s\S]*?\});/)[1]})`)();
const INK = "#0A121E";
function body(key) {
  const icon = CAT_ICON[key];
  if (icon === "U") return `<rect x="4" y="4" width="24" height="24" rx="5" fill="#1D4E9E" stroke="${INK}" stroke-width="2.6"/><path d="M11.8 9.5v7.8a4.2 4.2 0 0 0 8.4 0V9.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`;
  if (icon === "S") return `<circle cx="16" cy="16" r="12.5" fill="#2F6DB5" stroke="${INK}" stroke-width="2.6"/><path d="M20 11.4c-.8-1.2-2.2-1.9-3.9-1.9-2.4 0-4 1.3-4 3.1 0 4.2 8.2 2.4 8.2 6.7 0 1.9-1.7 3.3-4.2 3.3-1.9 0-3.4-.7-4.2-2.1" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round"/>`;
  if (!ICONS[icon]) return "";
  const col = GLYPH[key] || "#FFFFFF";
  const g = (stroke, width) => `<g transform="translate(4 4)" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</g>`;
  return icon === "star" ? g(INK, 6.4) + `<g transform="translate(4 4)" fill="${col}" stroke="${col}" stroke-width="2.2" stroke-linejoin="round">${ICONS[icon]}</g>` : g(INK, 6.4) + g(col, 2.4);
}
const out = Object.keys(CAT_ICON).map((k) => `<symbol id="${k}" viewBox="0 0 32 32">${body(k)}</symbol>`).join("\n");
fs.writeFileSync(new URL("../site/blips.svg", import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg">\n${out}\n</svg>\n`);
console.log("sprite", Object.keys(CAT_ICON).length, "kinds,", Math.round(fs.statSync(new URL("../site/blips.svg", import.meta.url)).size / 1024), "KB");
