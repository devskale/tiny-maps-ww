// The map's blip pictures as one SVG sprite for the plain list pages: site/blips.svg, <symbol id="<kind>">.
// Same drawing as iconSvg() in site/app.js (colours read from there, pictograms from site/icons.js).
import fs from "node:fs";
const { ICONS, BADGES, CAT_ICON, TINTS } = await import(new URL("../site/icons.js", import.meta.url));
const app = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
const GLYPH = Function(`return (${app.match(/const GLYPH = (\{[\s\S]*?\});/)[1]})`)();
const INK = "#0A121E";
function body(key) {
  const icon = CAT_ICON[key];
  if (BADGES[icon]) return BADGES[icon];
  if (!ICONS[icon]) return "";
  const col = GLYPH[key] || "#FFFFFF";
  const g = (stroke, width, extra = "", inner = ICONS[icon]) => `<g transform="translate(4 4)" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}>${inner}</g>`;
  return icon === "star" ? g(INK, 6.4) + `<g transform="translate(4 4)" fill="${col}" stroke="${col}" stroke-width="2.2" stroke-linejoin="round">${ICONS[icon]}</g>`
    : g(INK, 6.4) + g(col, 2.4) + (TINTS[icon] || []).map(([m, c, w]) => g(c || col, w || 2.4, ` color="${c || col}"`, m)).join("");
}
const out = Object.keys(CAT_ICON).map((k) => `<symbol id="${k}" viewBox="0 0 32 32">${body(k)}</symbol>`).join("\n");
fs.writeFileSync(new URL("../site/blips.svg", import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg">\n${out}\n</svg>\n`);
console.log("sprite", Object.keys(CAT_ICON).length, "kinds,", Math.round(fs.statSync(new URL("../site/blips.svg", import.meta.url)).size / 1024), "KB");
