// The faces of the flight deck for site/cockpit3d.mjs, painted here: the panels' switches, buttons, knobs and backlit
// legends (an atlas and its glow, the legends lit at night), and the displays drawn live from the flight's values (the
// primary flight display, the navigation display, the engine and systems displays, the flight computers' keypads and
// screens, the autopilot panel's windows, a small aircraft's round instruments). Only shapes in the manner of the real
// ones: the legends are bars, not words, no maker's art or placard is copied, and the words on the displays are the
// modes and values a pilot reads (the flight's own).

// (each part asked for with this module's own version (?v=): unversioned, a browser kept the part of an older
// deploy for a year and the cockpit failed with "does not provide an export")
const { PANELS, AP, styleOf } = await import(new URL("./cockpit-panels.mjs" + new URL(import.meta.url).search, import.meta.url).href);

const FONT = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';
const R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16), f = (v) => clamp(Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)), 0, 255);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

/* ---------- the panels' atlas: tiles packed in rows; each painted twice, its face (g) and what of it glows at
   night (q: the backlit legends, the annunciators' faint light) ---------- */
export function atlas(theme, size) {
  const cv = document.createElement("canvas"), gv = document.createElement("canvas");
  cv.width = cv.height = gv.width = gv.height = size;
  const g = cv.getContext("2d"), q = gv.getContext("2d");
  g.fillStyle = theme.panel; g.fillRect(0, 0, size, size);
  q.fillStyle = "#000"; q.fillRect(0, 0, size, size);
  const k = size / 2048, tiles = {}, free = [[0, 0, size, size]];
  const place = (name, w, h, paint, seed = 1) => {
    w = Math.round(w * k); h = Math.round(h * k);
    const i = free.findIndex(([, , fw, fh]) => fw >= w && fh >= h);
    if (i < 0) { console.warn("cockpit atlas: no room for", name); tiles[name] = tiles.plain || [0, 0, 0.01, 0.01]; return; }
    const [fx, fy, fw, fh] = free.splice(i, 1)[0], r = [fx, fy, w, h];
    free.push([fx + w + 4, fy, fw - w - 4, h + 4], [fx, fy + h + 4, fw, fh - h - 4]);
    free.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    g.save(); q.save();
    g.beginPath(); g.rect(...r); g.clip(); q.beginPath(); q.rect(...r); q.clip();
    g.translate(r[0], r[1]); q.translate(r[0], r[1]);
    try { paint(g, q, w, h, theme, rng(seed), w / 512); } catch (e) { console.warn("cockpit panel", name, e); }
    g.restore(); q.restore();
    // (the texture coordinates of the tile: u right, v up as WebGL reads a canvas flipped)
    tiles[name] = [r[0] / size, 1 - (r[1] + r[3]) / size, (r[0] + r[2]) / size, 1 - r[1] / size];
  };
  for (const [name, w, h, paint, seed] of [...theme.tiles].sort((a, b) => b[2] - a[2])) place(name, w, h, PAINT[paint] || PANELS[paint] || PAINT.fill, seed);
  return { canvas: cv, glow: gv, tiles };
}

// a legend: a short bar of light (as small type reads from a seat away), on the face and in the glow
function legend(g, q, x, y, w, h, c, glow = c) {
  g.fillStyle = c; g.fillRect(x, y, w, h);
  if (q) { q.fillStyle = glow; q.fillRect(x, y, w, h); }
}
// a push button as on an Airbus overhead: a square, dark, two lit halves (the upper often blank, the lower OFF/ON)
function pushButton(g, q, x, y, s, th, r, kind = 0) {
  g.fillStyle = shade(th.panel, -0.45); rr(g, x - s * 0.08, y - s * 0.08, s * 1.16, s * 1.16, s * 0.1); g.fill();
  const face = g.createLinearGradient(x, y, x, y + s);
  face.addColorStop(0, "#3A3F46"); face.addColorStop(1, "#1E2227");
  g.fillStyle = face; rr(g, x, y, s, s, s * 0.08); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = Math.max(1, s * 0.04); g.stroke();
  // (the two legends, dim by day; at night a few light: amber FAULT, white OFF, blue ON)
  g.fillStyle = "rgba(255,255,255,0.10)"; g.fillRect(x + s * 0.2, y + s * 0.62, s * 0.6, s * 0.14);
  const lit = r();
  if (kind === 1 || lit < 0.14) { g.fillStyle = "#C8D4E0"; g.fillRect(x + s * 0.22, y + s * 0.62, s * 0.56, s * 0.13); q.fillStyle = "#D8E4F0"; q.fillRect(x + s * 0.22, y + s * 0.62, s * 0.56, s * 0.13); }
  else if (lit < 0.2) { g.fillStyle = "#5FA8FF"; g.fillRect(x + s * 0.22, y + s * 0.62, s * 0.56, s * 0.13); q.fillStyle = "#4C9BFF"; q.fillRect(x + s * 0.22, y + s * 0.62, s * 0.56, s * 0.13); }
  else if (lit < 0.23) { g.fillStyle = "#FFB300"; g.fillRect(x + s * 0.22, y + s * 0.24, s * 0.56, s * 0.13); q.fillStyle = "#FFA000"; q.fillRect(x + s * 0.22, y + s * 0.24, s * 0.56, s * 0.13); }
}
// a toggle switch as on a Boeing panel: a round boss and a short bat handle, lit from above
function toggle(g, x, y, s, up) {
  g.fillStyle = "#1A1D21"; g.beginPath(); g.arc(x, y, s * 0.42, 0, Math.PI * 2); g.fill();
  const m = g.createRadialGradient(x - s * 0.1, y - s * 0.1, 0, x, y, s * 0.36);
  m.addColorStop(0, "#E8EBEE"); m.addColorStop(1, "#7B8088");
  g.fillStyle = m; g.beginPath(); g.arc(x, y, s * 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#DADDE0"; rr(g, x - s * 0.13, up ? y - s * 0.75 : y, s * 0.26, s * 0.75, s * 0.12); g.fill();
  g.fillStyle = "rgba(0,0,0,0.35)"; rr(g, x - s * 0.13, up ? y - s * 0.1 : y + s * 0.6, s * 0.26, s * 0.15, s * 0.07); g.fill();
}
// a rotary knob seen from the front: its skirt, its grip and the pointer
function knob(g, x, y, s, th, a = -40, pointer = "#F2F2F2") {
  g.fillStyle = "rgba(0,0,0,0.5)"; g.beginPath(); g.arc(x + s * 0.06, y + s * 0.08, s * 0.52, 0, Math.PI * 2); g.fill();
  const m = g.createRadialGradient(x - s * 0.15, y - s * 0.2, s * 0.05, x, y, s * 0.55);
  m.addColorStop(0, th.knobHi || "#9CA3AB"); m.addColorStop(1, th.knob || "#2B3036");
  g.fillStyle = m; g.beginPath(); g.arc(x, y, s * 0.5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = pointer; g.lineWidth = s * 0.1; g.lineCap = "round";
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a * R) * s * 0.42, y - Math.cos(a * R) * s * 0.42); g.stroke();
}
// an annunciator: a small window, dark unless lit
function annun(g, q, x, y, w, h, colour, lit) {
  g.fillStyle = "#0E1012"; g.fillRect(x, y, w, h);
  g.fillStyle = lit ? colour : "rgba(255,255,255,0.06)"; g.fillRect(x + w * 0.12, y + h * 0.3, w * 0.76, h * 0.4);
  if (lit) { q.fillStyle = colour; q.fillRect(x + w * 0.1, y + h * 0.2, w * 0.8, h * 0.6); }
}
// a module's outline and its title bar (the panels' grouping lines, white on Airbus, the screws on Boeing)
function module(g, q, x, y, w, h, th, r) {
  g.fillStyle = shade(th.panel, (r() - 0.5) * 0.06); g.fillRect(x, y, w, h);
  g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  g.strokeStyle = "rgba(255,255,255,0.10)"; g.lineWidth = 1; g.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  if (th.screws) {
    g.fillStyle = "#8E959C";
    for (const [sx, sy] of [[6, 6], [w - 6, 6], [6, h - 6], [w - 6, h - 6]]) { g.beginPath(); g.arc(x + sx, y + sy, 2.2, 0, Math.PI * 2); g.fill(); }
  }
  legend(g, q, x + w * 0.3, y + 5, w * 0.4, 3, th.legend, th.glowLegend);
}
// a grid of modules filling a tile, each filled with buttons, toggles, knobs or annunciators, as the style has them
function moduleGrid(g, q, w, h, th, r, s, { cols = 4, rows = 3, kinds = ["pb"], gauge = 0 } = {}) {
  const pad = 6 * s, cw = (w - pad) / cols, ch = (h - pad) / rows;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const span = r() < 0.18 && j < cols - 1 ? 2 : 1;
    const x = pad + j * cw, y = pad + i * ch, mw = cw * span - pad, mh = ch - pad;
    module(g, q, x, y, mw, mh, th, r);
    const kind = kinds[Math.floor(r() * kinds.length)];
    const n = Math.max(2, Math.floor(mw / (40 * s))), m = Math.max(1, Math.floor((mh - 14 * s) / (44 * s)));
    const sx = mw / n, sy = (mh - 12 * s) / m;
    for (let a = 0; a < m; a++) for (let b = 0; b < n; b++) {
      const cx = x + sx * (b + 0.5), cy = y + 12 * s + sy * (a + 0.5);
      if (r() < 0.12) continue;
      legend(g, q, cx - sx * 0.25, cy - sy * 0.44, sx * 0.5, Math.max(1.5, 2.4 * s), th.legend, th.glowLegend);
      if (kind === "pb") pushButton(g, q, cx - 13 * s, cy - 11 * s, 26 * s, th, r);
      else if (kind === "tog") toggle(g, cx, cy + 4 * s, 22 * s, r() < 0.6);
      else if (kind === "knob") knob(g, cx, cy + 2 * s, 26 * s, th, (r() - 0.5) * 180);
      else if (kind === "ann") annun(g, q, cx - 16 * s, cy - 6 * s, 32 * s, 16 * s, r() < 0.5 ? "#5FA8FF" : "#FFB300", r() < 0.25);
      else if (kind === "mix") { const t = r(); if (t < 0.4) toggle(g, cx, cy + 4 * s, 22 * s, r() < 0.6); else if (t < 0.7) annun(g, q, cx - 16 * s, cy - 6 * s, 32 * s, 16 * s, r() < 0.5 ? "#5FA8FF" : "#FFB300", r() < 0.2); else knob(g, cx, cy + 2 * s, 24 * s, th, (r() - 0.5) * 180); }
    }
    if (gauge && r() < gauge) {
      const gx = x + mw * 0.5, gy = y + mh * 0.55, gr = Math.min(mw, mh) * 0.3;
      g.fillStyle = "#0A0B0C"; g.beginPath(); g.arc(gx, gy, gr, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#D8DCE0"; g.lineWidth = 1.5 * s;
      for (let t = 0; t < 12; t++) { const a = (-130 + t * 23) * R; g.beginPath(); g.moveTo(gx + Math.sin(a) * gr * 0.8, gy - Math.cos(a) * gr * 0.8); g.lineTo(gx + Math.sin(a) * gr * 0.95, gy - Math.cos(a) * gr * 0.95); g.stroke(); }
      g.lineWidth = 2.5 * s; g.beginPath(); g.moveTo(gx, gy); const a = (r() * 200 - 100) * R; g.lineTo(gx + Math.sin(a) * gr * 0.75, gy - Math.cos(a) * gr * 0.75); g.stroke();
      q.fillStyle = "rgba(230,236,240,0.25)"; q.beginPath(); q.arc(gx, gy, gr * 0.95, 0, Math.PI * 2); q.fill();
    }
    j += span - 1;
  }
}
// the keys of a flight computer's keypad (the screen above them is a display of its own)
function keypad(g, q, x, y, w, h, th, s, rows = 6, cols = 6, key = "#3B4047") {
  const kw = w / cols, kh = h / rows;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const kx = x + j * kw + kw * 0.1, ky = y + i * kh + kh * 0.12;
    g.fillStyle = "rgba(0,0,0,0.6)"; rr(g, kx + 1.5 * s, ky + 2 * s, kw * 0.8, kh * 0.76, 3 * s); g.fill();
    const m = g.createLinearGradient(0, ky, 0, ky + kh * 0.76);
    m.addColorStop(0, shade(key, 0.25)); m.addColorStop(1, shade(key, -0.25));
    g.fillStyle = m; rr(g, kx, ky, kw * 0.8, kh * 0.76, 3 * s); g.fill();
    legend(g, q, kx + kw * 0.25, ky + kh * 0.32, kw * 0.3, Math.max(1.5, 2.5 * s), "#E8ECEF", "#C9D2DA");
  }
}

const PAINT = {
  // a plain face with a little grain: what is between the parts
  fill(g, q, w, h, th, r) {
    g.fillStyle = th.panel; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},0.025)`; g.fillRect(r() * w, r() * h, 2, 2); }
  },
  // the overhead panel of an Airbus: push buttons in groups, a few knobs, white grouping lines
  overheadAirbus(g, q, w, h, th, r, s) {
    PAINT.fill(g, q, w, h, th, r);
    moduleGrid(g, q, w, h, th, r, s, { cols: 5, rows: 7, kinds: ["pb", "pb", "pb", "knob"] });
  },
  // a Boeing's: toggles, annunciators, knobs, a few round gauges
  overheadBoeing(g, q, w, h, th, r, s) {
    PAINT.fill(g, q, w, h, th, r);
    moduleGrid(g, q, w, h, th, r, s, { cols: 5, rows: 7, kinds: ["mix", "tog", "ann", "knob", "mix"], gauge: 0.12 });
  },
  // the glare shield's autopilot panel faces (Airbus FCU with the EFIS panels a side; Boeing MCP likewise): the knobs
  // and windows are parts of their own, painted here are the buttons and the legends
  fcu(g, q, w, h, th, r, s) {
    const face = g.createLinearGradient(0, 0, 0, h);
    face.addColorStop(0, shade(th.ap, 0.12)); face.addColorStop(1, shade(th.ap, -0.15));
    g.fillStyle = face; g.fillRect(0, 0, w, h);
    // (buttons in a row along the bottom with their green bars, legends over the knobs)
    const n = th.apButtons || 9;
    for (let i = 0; i < n; i++) {
      const bx = w * (0.1 + (i * 0.8) / (n - 1)), by = h * 0.72;
      g.fillStyle = "#15181B"; rr(g, bx - 15 * s, by - 9 * s, 30 * s, 18 * s, 3 * s); g.fill();
      g.fillStyle = "#3C4248"; rr(g, bx - 13 * s, by - 7 * s, 26 * s, 14 * s, 2 * s); g.fill();
      const on = i === 1 || i === 3 || (i === 6 && r() < 0.7);
      g.fillStyle = on ? "#45E07A" : "rgba(255,255,255,0.07)"; g.fillRect(bx - 9 * s, by - 1.5 * s, 18 * s, 3 * s);
      if (on) { q.fillStyle = "#3BE070"; q.fillRect(bx - 10 * s, by - 2.5 * s, 20 * s, 5 * s); }
      legend(g, q, bx - 8 * s, by - 17 * s, 16 * s, 2.5 * s, th.legend, th.glowLegend);
    }
    for (let i = 0; i < 5; i++) legend(g, q, w * (0.14 + i * 0.18), h * 0.1, 30 * s, 3 * s, th.legend, th.glowLegend);
    g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
  },
  // an EFIS control panel: a baro knob, the mode and range selectors, a row of buttons
  efis(g, q, w, h, th, r, s) {
    const face = g.createLinearGradient(0, 0, 0, h);
    face.addColorStop(0, shade(th.ap, 0.1)); face.addColorStop(1, shade(th.ap, -0.15));
    g.fillStyle = face; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const bx = w * (0.1 + i * 0.16), by = h * 0.76;
      g.fillStyle = "#16191C"; rr(g, bx - 14 * s, by - 9 * s, 28 * s, 18 * s, 3 * s); g.fill();
      g.fillStyle = i === 2 ? "#45E07A" : "rgba(255,255,255,0.07)"; g.fillRect(bx - 9 * s, by - 1.5 * s, 18 * s, 3 * s);
      if (i === 2) { q.fillStyle = "#3BE070"; q.fillRect(bx - 10 * s, by - 2.5 * s, 20 * s, 5 * s); }
      legend(g, q, bx - 8 * s, by - 18 * s, 16 * s, 2.5 * s, th.legend, th.glowLegend);
    }
    for (let i = 0; i < 3; i++) legend(g, q, w * (0.18 + i * 0.3), h * 0.08, 34 * s, 3 * s, th.legend, th.glowLegend);
  },
  // the forward part of the pedestal: two (three) flight computers' keypads side by side
  mcduPad(g, q, w, h, th, r, s) {
    g.fillStyle = shade(th.panel, -0.1); g.fillRect(0, 0, w, h);
    keypad(g, q, w * 0.05, h * 0.06, w * 0.9, h * 0.22, th, s, 2, 6, "#4A4F56");
    keypad(g, q, w * 0.05, h * 0.32, w * 0.5, h * 0.62, th, s, 4, 3, "#4A4F56");
    keypad(g, q, w * 0.58, h * 0.32, w * 0.37, h * 0.62, th, s, 5, 4, "#4A4F56");
  },
  // the aft pedestal: radio and transponder panels, light knobs, small windows
  pedestal(g, q, w, h, th, r, s) {
    PAINT.fill(g, q, w, h, th, r);
    const rows = 4;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < 2; j++) {
        const x = 8 * s + j * (w / 2), y = 8 * s + i * (h / rows), mw = w / 2 - 16 * s, mh = h / rows - 16 * s;
        module(g, q, x, y, mw, mh, th, r);
        // (a radio's two frequency windows, dark green or amber digits, and its knobs)
        if (r() < 0.6) {
          for (let k = 0; k < 2; k++) {
            g.fillStyle = "#07090A"; g.fillRect(x + mw * (0.08 + k * 0.46), y + mh * 0.25, mw * 0.38, mh * 0.28);
            g.fillStyle = th.digits || "#FFB000"; for (let d = 0; d < 6; d++) if (d !== 3) g.fillRect(x + mw * (0.11 + k * 0.46) + d * mw * 0.054, y + mh * 0.34, mw * 0.03, mh * 0.1);
            q.fillStyle = "rgba(255,160,40,0.55)"; for (let d = 0; d < 6; d++) if (d !== 3) q.fillRect(x + mw * (0.11 + k * 0.46) + d * mw * 0.054, y + mh * 0.34, mw * 0.03, mh * 0.1);
          }
          knob(g, x + mw * 0.85, y + mh * 0.75, 22 * s, th, (r() - 0.5) * 160);
          pushButton(g, q, x + mw * 0.1, y + mh * 0.62, 20 * s, th, r);
          pushButton(g, q, x + mw * 0.3, y + mh * 0.62, 20 * s, th, r);
        } else {
          for (let k = 0; k < 4; k++) knob(g, x + mw * (0.15 + k * 0.23), y + mh * 0.6, 24 * s, th, (r() - 0.5) * 200);
        }
      }
    }
  },
  // the main panel round the displays: plain panels with their seams and screws, a few small groups of controls
  mainFill(g, q, w, h, th, r, s) {
    PAINT.fill(g, q, w, h, th, r);
    // (the seams: the panel in its sub-panels)
    let x = 0;
    while (x < w) {
      const pw = (90 + r() * 140) * s;
      g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 2 * s; g.strokeRect(x + 1, 1, pw - 2, h - 2);
      g.strokeStyle = "rgba(255,255,255,0.07)"; g.lineWidth = 1; g.strokeRect(x + 3, 3, pw - 6, h - 6);
      if (r() < 0.5) { const yy = h * (0.35 + r() * 0.3); g.strokeStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + pw, yy); g.stroke(); }
      g.fillStyle = "rgba(200,205,210,0.35)";
      for (const [sx, sy] of [[8, 8], [pw - 8, 8], [8, h - 8], [pw - 8, h - 8]]) { g.beginPath(); g.arc(x + sx * s / s, sy, 2 * s, 0, Math.PI * 2); g.fill(); }
      // (now and then a small group: two or three buttons or a knob, with their legend)
      if (r() < 0.55) {
        const gx = x + pw * (0.2 + r() * 0.4), gy = h * (0.12 + r() * 0.7), n = 1 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) {
          if (th.style === "airbus") pushButton(g, q, gx + i * 30 * s, gy, 22 * s, th, r);
          else if (r() < 0.5) toggle(g, gx + i * 30 * s + 11 * s, gy + 14 * s, 18 * s, r() < 0.5); else annun(g, q, gx + i * 30 * s, gy, 26 * s, 14 * s, "#FFB300", r() < 0.08);
        }
        legend(g, q, gx, gy - 8 * s, Math.max(20, n * 26) * s, 2.5 * s, th.legend, th.glowLegend);
      }
      x += pw;
    }
  },
  // the side console: the tiller wheel's well, a few switches, the oxygen mask's box lid, a map holder
  side(g, q, w, h, th, r, s) {
    PAINT.fill(g, q, w, h, th, r);
    g.fillStyle = shade(th.panel, -0.2); rr(g, w * 0.55, h * 0.1, w * 0.38, h * 0.45, 8 * s); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = 2 * s; g.stroke();
    for (let i = 0; i < 6; i++) { const x = w * 0.08 + (i % 3) * 48 * s, y = h * 0.65 + Math.floor(i / 3) * 40 * s; pushButton(g, q, x, y, 22 * s, th, r); }
    legend(g, q, w * 0.6, h * 0.62, 80 * s, 3 * s, th.legend, th.glowLegend);
  },
  // the keyboard and cursor control of the newer Airbus flight decks (A350, A380): a full keyboard and a trackball
  kccu(g, q, w, h, th, r, s) {
    g.fillStyle = shade(th.panel, -0.12); g.fillRect(0, 0, w, h);
    keypad(g, q, w * 0.03, h * 0.05, w * 0.62, h * 0.9, th, s, 4, 10, "#3A3F45");
    g.fillStyle = "#0B0C0E"; g.beginPath(); g.arc(w * 0.82, h * 0.45, h * 0.26, 0, Math.PI * 2); g.fill();
    const m = g.createRadialGradient(w * 0.8, h * 0.4, 1, w * 0.82, h * 0.45, h * 0.2);
    m.addColorStop(0, "#9AA2AA"); m.addColorStop(1, "#30353B");
    g.fillStyle = m; g.beginPath(); g.arc(w * 0.82, h * 0.45, h * 0.18, 0, Math.PI * 2); g.fill();
  },
  // a small aircraft's panel: the switch row, the radios' stack and the engine gauges round the six instruments
  ga(g, q, w, h, th, r, s) {
    PAINT.fill(g, q, w, h, th, r);
    for (let i = 0; i < 9; i++) {
      const x = w * 0.05 + i * 34 * s, y = h * 0.86;
      g.fillStyle = i < 2 ? "#B22222" : "#1D1F22"; rr(g, x, y, 22 * s, 30 * s, 3 * s); g.fill();
      g.fillStyle = "rgba(255,255,255,0.7)"; g.fillRect(x + 3 * s, y + 4 * s, 16 * s, 3 * s);
    }
    // (the radios' stack in the middle)
    for (let i = 0; i < 4; i++) {
      const y = h * (0.08 + i * 0.18);
      g.fillStyle = "#16181B"; g.fillRect(w * 0.62, y, w * 0.33, h * 0.15);
      g.fillStyle = "#050607"; g.fillRect(w * 0.66, y + h * 0.04, w * 0.16, h * 0.06);
      g.fillStyle = th.digits || "#FF8A00"; for (let d = 0; d < 6; d++) g.fillRect(w * 0.67 + d * w * 0.024, y + h * 0.05, w * 0.016, h * 0.04);
      q.fillStyle = th.digits || "#FF8A00"; q.fillRect(w * 0.665, y + h * 0.045, w * 0.15, h * 0.05);
      knob(g, w * 0.9, y + h * 0.075, 26 * s, th, r() * 200 - 100);
    }
  },
};

/* ---------- the displays: one canvas per page, drawn from the flight's values (s):
   pitch, roll (degrees, right wing down positive), ias and gs (knots), alt (feet), vs (feet a minute), hdg and trk
   (degrees), ground, phase, pos { lat, lon } (where the aircraft is drawn), to { id, brg, dist (NM), lat, lon }, from
   { id, lat, lon }, engines (count), n1 (share 0-1), t (seconds) ---------- */
const C = { bg: "#04060A", white: "#F1F4F6", green: "#3BE36B", cyan: "#34D8F0", magenta: "#F05BD7", amber: "#FFB21A", sky: "#2A7FD6", ground: "#8B5A2B", grey: "#6B737C", red: "#FF3B30" };
const p3 = (v) => String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, "0");
const txt = (g, t, x, y, size, c = C.white, align = "center", base = "middle") => { g.font = `600 ${size}px ${FONT}`; g.fillStyle = c; g.textAlign = align; g.textBaseline = base; g.fillText(t, x, y); };

// the flight mode annunciations (as the modes read in that phase: the autothrust, the vertical and lateral modes)
function modes(s, style) {
  const ph = s.phase, airbus = style === "airbus";
  if (Array.isArray(s.modes) && !s.ground) {
    const m = new Set(s.modes), climb = (s.vs || 0) > 300, desc = (s.vs || 0) < -300;
    const ap = m.has("autopilot") ? (airbus ? "AP1" : "CMD") : "";
    const lat = m.has("approach") ? (airbus ? "LOC" : "VOR/LOC") : m.has("lnav") ? (airbus ? "NAV" : "LNAV") : (airbus ? "HDG" : "HDG SEL");
    const ver = m.has("approach") ? "G/S" : m.has("althold") ? (airbus ? (ph === "cruise" ? "ALT CRZ" : "ALT") : "ALT HOLD")
      : m.has("vnav") ? (airbus ? (climb ? "CLB" : desc ? "DES" : "ALT CRZ") : (climb ? "VNAV SPD" : "VNAV PTH")) : (airbus ? (climb ? "OP CLB" : desc ? "OP DES" : "ALT") : (climb || desc ? "V/S" : "ALT HOLD"));
    const thr = airbus ? (climb ? "THR CLB" : desc ? "THR IDLE" : "SPEED") : (climb ? "N1" : desc ? "RETARD" : "SPD");
    return [thr, ver, lat, m.has("approach") ? (airbus ? "CAT 3" : "") : "", ap];
  }
  if (s.ground && (s.gs ?? 0) > 40 && ph === "takeoff") return airbus ? ["MAN TOGA", "SRS", "RWY", "", "A/THR"] : ["THR REF", "TO/GA", "TO/GA", "", "FD"];
  if (s.ground) return airbus ? ["", "", "", "", ""] : ["", "", "", "", ""];
  return ({
    takeoff: airbus ? ["THR CLB", "CLB", "NAV", "", "AP1"] : ["N1", "LNAV", "VNAV SPD", "", "CMD"],
    climb: airbus ? ["THR CLB", "CLB", "NAV", "", "AP1"] : ["N1", "LNAV", "VNAV SPD", "", "CMD"],
    cruise: airbus ? ["SPEED", "ALT CRZ", "NAV", "", "AP1"] : ["SPD", "LNAV", "VNAV PTH", "", "CMD"],
    descent: airbus ? ["SPEED", "DES", "NAV", "", "AP1"] : ["SPD", "LNAV", "VNAV PTH", "", "CMD"],
    approach: airbus ? ["SPEED", "G/S", "LOC", "CAT 3", "AP1+2"] : ["SPD", "VOR/LOC", "G/S", "", "LAND 3"],
    goaround: airbus ? ["MAN TOGA", "SRS", "GA TRK", "", "AP1"] : ["THR", "TO/GA", "TO/GA", "", "CMD"],
  })[ph] || (airbus ? ["SPEED", "ALT", "NAV", "", ""] : ["SPD", "LNAV", "ALT HOLD", "", ""]);
}

// the primary flight display: the attitude, the speed tape left, the height tape and the climb right, the heading
// below, the modes on top. Square (Airbus, Boeing, regional) or wide (with the heading arc beside: 787, A350, 737 MAX)
/* ---------- the Boeing displays (737, 757/767, 777, 787, 747 and the decks in their manner): the flight display with
   the large attitude, the grey speed and altitude tapes, the vertical speed scale at the right edge, the heading arc
   below and the mode boxes on top; the navigation display in its map mode. Drawn from the flight's values ---------- */
function boeingPfd(g, w, h, s) {
  g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
  const cx = w * 0.47, cy = h * 0.47, r = Math.min(w * 0.27, h * 0.3), ppd = r / 13;
  // (the attitude: square with cut corners, sky over ground, the pitch ladder every 2.5 degrees)
  g.save();
  g.beginPath(); rr(g, cx - r, cy - r * 1.05, r * 2, r * 2.1, r * 0.28); g.clip();
  g.translate(cx, cy); g.rotate(-(s.roll || 0) * R); g.translate(0, (s.pitch || 0) * ppd);
  g.fillStyle = "#3D8BDA"; g.fillRect(-w, -w * 2, w * 2, w * 2);
  g.fillStyle = "#8C5B2E"; g.fillRect(-w, 0, w * 2, w * 2);
  g.strokeStyle = C.white; g.lineWidth = Math.max(2, h * 0.005); g.beginPath(); g.moveTo(-w, 0); g.lineTo(w, 0); g.stroke();
  g.lineWidth = Math.max(1.5, h * 0.004);
  for (let p = -30; p <= 30; p += 2.5) {
    if (!p) continue;
    const y = -p * ppd, l = p % 10 === 0 ? r * 0.5 : p % 5 === 0 ? r * 0.26 : r * 0.12;
    g.beginPath(); g.moveTo(-l / 2, y); g.lineTo(l / 2, y); g.stroke();
    if (p % 10 === 0) { txt(g, String(Math.abs(p)), -l / 2 - h * 0.025, y, h * 0.032); txt(g, String(Math.abs(p)), l / 2 + h * 0.025, y, h * 0.032); }
  }
  g.restore();
  // (the bank scale: the arc's marks and the pointer, white)
  g.save(); g.translate(cx, cy);
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, h * 0.004);
  for (const a of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) { const k = a * R, l = Math.abs(a) % 30 === 0 ? 0.1 : 0.06; g.beginPath(); g.moveTo(Math.sin(k) * r * 1.0, -Math.cos(k) * r * 1.0); g.lineTo(Math.sin(k) * r * (1 + l), -Math.cos(k) * r * (1 + l)); g.stroke(); }
  g.fillStyle = C.white; g.beginPath(); g.moveTo(0, -r * 1.0); g.lineTo(-r * 0.05, -r * 1.1); g.lineTo(r * 0.05, -r * 1.1); g.fill();
  g.rotate(-(s.roll || 0) * R);
  g.beginPath(); g.moveTo(0, -r * 0.98); g.lineTo(-r * 0.05, -r * 0.88); g.lineTo(r * 0.05, -r * 0.88); g.closePath(); g.strokeStyle = C.white; g.stroke();
  g.restore();
  // (the aircraft symbol: two L-shaped bars and the square, black with white edges)
  g.save(); g.translate(cx, cy);
  g.fillStyle = "#000"; g.strokeStyle = C.white; g.lineWidth = Math.max(2, h * 0.005);
  for (const k of [-1, 1]) {
    g.beginPath(); g.moveTo(k * r * 0.62, -h * 0.01); g.lineTo(k * r * 0.24, -h * 0.01); g.lineTo(k * r * 0.24, h * 0.04); g.lineTo(k * r * 0.3, h * 0.04); g.lineTo(k * r * 0.3, h * 0.01); g.lineTo(k * r * 0.62, h * 0.01); g.closePath(); g.fill(); g.stroke();
  }
  g.fillRect(-h * 0.011, -h * 0.011, h * 0.022, h * 0.022); g.strokeRect(-h * 0.011, -h * 0.011, h * 0.022, h * 0.022);
  g.restore();
  // (the speed tape, grey, ticks every 10 knots, the figures every 20, the value in its box with the pointer)
  const A = airData(s), spd = A.ias, tx = w * 0.04, tw = w * 0.11, ty = cy - h * 0.33, th = h * 0.66, kpx = th / 100;
  g.fillStyle = "#42474D"; g.fillRect(tx, ty, tw, th);
  g.save(); g.beginPath(); g.rect(tx, ty, tw, th); g.clip();
  g.strokeStyle = C.white; g.lineWidth = 1.5;
  for (let v = Math.floor((spd - 60) / 10) * 10; v <= spd + 60; v += 10) {
    if (v < 30) continue;
    const y = cy - (v - spd) * kpx;
    g.beginPath(); g.moveTo(tx + tw * 0.8, y); g.lineTo(tx + tw, y); g.stroke();
    if (v % 20 === 0) txt(g, String(v), tx + tw * 0.42, y, h * 0.036);
  }
  g.restore();
  g.fillStyle = "#000"; g.strokeStyle = C.white; g.lineWidth = 2;
  g.beginPath(); g.moveTo(tx, cy - h * 0.035); g.lineTo(tx + tw * 0.92, cy - h * 0.035); g.lineTo(tx + tw * 0.92, cy - h * 0.012); g.lineTo(tx + tw * 1.06, cy); g.lineTo(tx + tw * 0.92, cy + h * 0.012); g.lineTo(tx + tw * 0.92, cy + h * 0.035); g.lineTo(tx, cy + h * 0.035); g.closePath(); g.fill(); g.stroke();
  txt(g, String(Math.round(spd)), tx + tw * 0.46, cy, h * 0.048);
  // (the Mach number under the tape from .40)
  if (A.mach >= 0.4 && !s.ground) txt(g, A.mach.toFixed(3).replace(/^0/, ""), tx + tw * 0.5, ty + th + h * 0.03, h * 0.036, C.white);
  // (the altitude tape: grey, every 100 ft a tick, the figures every 200, the value in its box; the selected
  // altitude magenta over it, the pressure under it)
  const alt = s.alt ?? 0, ax = w * 0.79, aw = w * 0.11, fpx = th / 800;
  g.fillStyle = "#42474D"; g.fillRect(ax, ty, aw, th);
  g.save(); g.beginPath(); g.rect(ax, ty, aw, th); g.clip();
  for (let v = Math.floor((alt - 500) / 100) * 100; v <= alt + 500; v += 100) {
    const y = cy - (v - alt) * fpx;
    g.strokeStyle = C.white; g.lineWidth = 1.5; g.beginPath(); g.moveTo(ax, y); g.lineTo(ax + aw * 0.16, y); g.stroke();
    if (v % 200 === 0) txt(g, String(v), ax + aw * 0.6, y, h * 0.032);
  }
  if (s.selAlt != null && Math.abs(s.selAlt - alt) < 500) { const by = cy - (s.selAlt - alt) * fpx; g.strokeStyle = C.magenta; g.lineWidth = 3; g.strokeRect(ax + 1, by - h * 0.018, aw * 0.12, h * 0.036); }
  g.restore();
  g.fillStyle = "#000"; g.strokeStyle = C.white; g.lineWidth = 2;
  g.beginPath(); g.moveTo(ax + aw * 1.08, cy - h * 0.035); g.lineTo(ax + aw * 0.08, cy - h * 0.035); g.lineTo(ax + aw * 0.08, cy - h * 0.012); g.lineTo(ax - aw * 0.04, cy); g.lineTo(ax + aw * 0.08, cy + h * 0.012); g.lineTo(ax + aw * 0.08, cy + h * 0.035); g.lineTo(ax + aw * 1.08, cy + h * 0.035); g.closePath(); g.fill(); g.stroke();
  txt(g, String(Math.round(alt / 20) * 20), ax + aw * 0.58, cy, h * 0.044);
  txt(g, s.selAlt != null ? String(Math.round(s.selAlt / 100) * 100) : "", ax + aw * 0.5, ty - h * 0.03, h * 0.04, C.magenta);
  txt(g, s.std ? "STD" : s.qnh != null ? `${Math.round(s.qnh)} HPA` : "", ax + aw * 0.5, ty + th + h * 0.03, h * 0.036, C.green);
  // (the vertical speed: a scale at the right edge, 1, 2 and 6 thousand ft/min, a needle from beyond the edge)
  const vx = w * 0.925, vh = th * 0.86, vs = s.vs || 0, f = (v) => Math.sign(v) * (Math.abs(v) <= 1000 ? Math.abs(v) / 1000 * 0.45 : Math.abs(v) <= 2000 ? 0.45 + (Math.abs(v) - 1000) / 1000 * 0.25 : 0.7 + Math.min(1, (Math.abs(v) - 2000) / 4000) * 0.3);
  g.fillStyle = "#42474D"; g.beginPath(); g.moveTo(vx, cy - vh / 2); g.lineTo(vx + w * 0.035, cy - vh / 2); g.lineTo(vx + w * 0.055, cy - vh * 0.12); g.lineTo(vx + w * 0.055, cy + vh * 0.12); g.lineTo(vx + w * 0.035, cy + vh / 2); g.lineTo(vx, cy + vh / 2); g.closePath(); g.fill();
  for (const v of [-6000, -2000, -1000, 0, 1000, 2000, 6000]) { const y = cy - f(v) * vh / 2; g.strokeStyle = C.white; g.lineWidth = 1.5; g.beginPath(); g.moveTo(vx + w * 0.005, y); g.lineTo(vx + w * 0.015, y); g.stroke(); if (v) txt(g, String(Math.abs(v / 1000)), vx + w * 0.024, y, h * 0.026); }
  g.strokeStyle = C.white; g.lineWidth = Math.max(2, h * 0.006); g.beginPath(); g.moveTo(vx + w * 0.08, cy); g.lineTo(vx + w * 0.005, cy - f(vs) * vh / 2); g.stroke();
  if (Math.abs(vs) > 400) txt(g, String(Math.round(Math.abs(vs) / 50) * 50), vx + w * 0.03, vs > 0 ? cy - vh / 2 - h * 0.025 : cy + vh / 2 + h * 0.025, h * 0.03, C.white);
  // (the heading: the compass arc under the attitude, the box with the heading, the magenta bug)
  const hd = s.hdg ?? 0, R0 = r * 1.15, oy = h * 0.83 + R0 * 0.82;
  g.save(); g.beginPath(); g.rect(cx - r * 1.4, h * 0.8, r * 2.8, h * 0.2); g.clip();
  g.fillStyle = "#42474D"; g.beginPath(); g.arc(cx, oy, R0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = C.white; g.lineWidth = 1.5;
  for (let v = 0; v < 360; v += 5) {
    const a = (v - hd) * R, l = v % 10 === 0 ? 0.08 : 0.04;
    g.beginPath(); g.moveTo(cx + Math.sin(a) * R0, oy - Math.cos(a) * R0); g.lineTo(cx + Math.sin(a) * R0 * (1 - l), oy - Math.cos(a) * R0 * (1 - l)); g.stroke();
    if (v % 30 === 0 && Math.abs(((v - hd + 540) % 360) - 180) < 50) txt(g, String(v / 10), cx + Math.sin(a) * R0 * 0.84, oy - Math.cos(a) * R0 * 0.84, h * 0.032);
  }
  if (s.selHdg != null) { const a = (s.selHdg - hd) * R; g.save(); g.translate(cx + Math.sin(a) * R0, oy - Math.cos(a) * R0); g.rotate(a); g.strokeStyle = C.magenta; g.lineWidth = 3; g.strokeRect(-h * 0.015, 0, h * 0.03, h * 0.02); g.restore(); }
  g.restore();
  g.fillStyle = "#000"; g.strokeStyle = C.white; g.lineWidth = 1.5; g.fillRect(cx - h * 0.05, h * 0.8, h * 0.1, h * 0.045); g.strokeRect(cx - h * 0.05, h * 0.8, h * 0.1, h * 0.045);
  txt(g, p3(hd), cx, h * 0.823, h * 0.038);
  txt(g, "MAG", cx + h * 0.085, h * 0.823, h * 0.026, C.green);
  if (s.selHdg != null) txt(g, `${p3(s.selHdg)} H`, cx - r * 0.98, h * 0.865, h * 0.03, C.magenta, "left");
  // (the radio altitude from 2,500 ft at the attitude's top right, white on black: tens above 50 ft, fives to 10)
  const ra = s.ra;
  if (ra != null && ra < 2500 && !s.ground) {
    const v = ra > 50 ? Math.round(ra / 10) * 10 : ra > 10 ? Math.round(ra / 5) * 5 : Math.max(0, Math.round(ra));
    g.fillStyle = "#000"; g.fillRect(cx + r * 0.42, cy - r * 0.98, r * 0.56, h * 0.05);
    txt(g, String(v), cx + r * 0.7, cy - r * 0.98 + h * 0.026, h * 0.044, C.white);
  }
  // (on the approach: the localizer under the attitude and the glideslope beside it, magenta diamonds on white dots;
  // the runway, its course and the distance at the top left)
  const app = s.app;
  if (app) {
    const dot = r * 0.3, ly = cy + r * 1.12, gx = cx + r * 1.08;
    g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, h * 0.004);
    for (const k of [-2, -1, 1, 2]) { g.beginPath(); g.arc(cx + k * dot, ly, h * 0.008, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(gx, cy + k * dot, h * 0.008, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = C.white; g.fillRect(cx - 1, ly - h * 0.014, 2, h * 0.028); g.fillRect(gx - h * 0.014, cy - 1, h * 0.028, 2);
    const dia = (x, y, full) => { g.beginPath(); g.moveTo(x, y - h * 0.015); g.lineTo(x + h * 0.012, y); g.lineTo(x, y + h * 0.015); g.lineTo(x - h * 0.012, y); g.closePath(); g.fillStyle = C.magenta; g.strokeStyle = C.magenta; if (full) g.fill(); else g.stroke(); };
    dia(cx - app.locDots * dot, ly, Math.abs(app.locDots) < 2.4);
    dia(gx, cy + app.gsDots * dot, Math.abs(app.gsDots) < 2.4);
    txt(g, `ILS${app.rwy}/${p3(app.crs)}°`, tx, h * 0.085, h * 0.028, C.white, "left");
    txt(g, `DME ${app.dist < 10 ? app.dist.toFixed(1) : Math.round(app.dist)}`, tx, h * 0.115, h * 0.028, C.white, "left");
  }
  // (the modes: three boxes on top, green, the autopilot's status under them)
  const M = modes(s, "boeing");
  g.fillStyle = "#000"; g.fillRect(cx - r * 1.1, h * 0.005, r * 2.2, h * 0.06);
  g.strokeStyle = C.white; g.lineWidth = 1;
  for (let i = 0; i < 3; i++) { const x = cx - r * 1.1 + (i * r * 2.2) / 3; if (i) { g.beginPath(); g.moveTo(x, h * 0.01); g.lineTo(x, h * 0.06); g.stroke(); } txt(g, M[i] || "", x + r * 1.1 / 3, h * 0.035, h * 0.036, C.green); }
  if (M[4]) { g.strokeStyle = C.green; g.lineWidth = 1.5; g.strokeRect(cx - h * 0.05, h * 0.085, h * 0.1, h * 0.04); txt(g, M[4], cx, h * 0.105, h * 0.032, C.green); }
}
/* ---------- the navigation display as a moving map: centred on the aircraft (arc mode, the Boeings track up, the
   Airbuses heading up), every place at its true bearing and distance from where the aircraft is drawn (an azimuthal
   projection round it: the great circle to the destination is the straight line from the aircraft), the range picked
   so the destination fits (10 to 640 NM), near an airport its runways as bars at their true orientation (the runways of
   site/runways.mjs). The map fills the screen edge to edge; the arc spans its width ---------- */
const RW = await import(new URL("./runways.mjs" + new URL(import.meta.url).search, import.meta.url).href).then((m) => m.default).catch(() => []);
const RW_OF = new Map(RW.map((a) => [a.icao, a]));
const NM = 3440.065;
// bearing (degrees) and distance (NM) from a to b on the sphere
export function geoTo(a, b) {
  const p1 = a.lat * R, p2 = b.lat * R, dl = (b.lon - a.lon) * R;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return [((Math.atan2(y, x) / R) + 360) % 360, 2 * Math.asin(Math.min(1, Math.sqrt(h))) * NM];
}
// a point a share f of the way along the great circle from a to b
function gcAt(a, b, f) {
  const v = (p) => [Math.cos(p.lat * R) * Math.cos(p.lon * R), Math.cos(p.lat * R) * Math.sin(p.lon * R), Math.sin(p.lat * R)];
  const A = v(a), B = v(b), d = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const ka = Math.sin((1 - f) * d) / Math.sin(d), kb = Math.sin(f * d) / Math.sin(d), P = [0, 1, 2].map((i) => A[i] * ka + B[i] * kb);
  return { lat: Math.atan2(P[2], Math.hypot(P[0], P[1])) / R, lon: Math.atan2(P[1], P[0]) / R };
}
// the range (NM, the arc's radius): the smallest that holds the destination, at most 640; on the ground 10; on the
// final approach the smallest that holds the runway's threshold (10)
const RANGES = [10, 20, 40, 80, 160, 320, 640];
export function ndRange(s) {
  const d = s.app ? s.app.dist : s.to?.dist;
  if (d == null) return s.ground ? 10 : 40;
  return RANGES.find((r) => d <= r * 0.98) || 640;
}

/* ---------- the approach, from the geometry alone: the destination's runway end the aircraft is lined up with (its
   course within 30 degrees of the track, the aircraft within 12 degrees of the extended centreline seen from the
   threshold, within 20 NM), and what an instrument landing system there would show: the localizer's deviation as the
   angle between the centreline and the aircraft seen from the far end (the antenna some 300 m beyond it), the
   glideslope's as the aircraft's angle over the antenna 300 m past the threshold against a 3 degree path (which crosses
   the threshold at about 50 ft). Heights from the airport's field height (site/runways.mjs). In dots: the localizer
   2.5 degrees a side full scale (two dots), the glideslope 0.7. No frequencies or idents: no open source has them ---------- */
const FT = 3.28084;
export function approach(s) {
  const here = s.pos, ap = s.to?.id && RW_OF.get(s.to.id);
  if (!here || !ap || s.ground) return null;
  if (geoTo(here, ap)[1] > 22) return null;
  const trk = s.trk ?? s.hdg ?? 0, diff = (a, b) => ((a - b + 540) % 360) - 180;
  let best = null;
  for (const r of ap.rw) {
    const names = String(r[5] || "").split("/");
    for (const k of [0, 1]) {
      const T = k ? { lat: r[2], lon: r[3] } : { lat: r[0], lon: r[1] }, E = k ? { lat: r[0], lon: r[1] } : { lat: r[2], lon: r[3] };
      const [crs, len] = geoTo(T, E), [bT, dist] = geoTo(here, T);
      if (dist > 20 || Math.abs(diff(crs, trk)) > 30) continue;
      // (seen from the threshold, the aircraft out on the approach side: its bearing from there the course's reciprocal)
      const off = diff(bT, crs);
      if (Math.abs(off) > 12 && dist > 0.6) continue;
      const score = Math.abs(off) + Math.abs(diff(crs, trk)) * 0.3;
      if (!best || score < best.score) best = { score, T, E, crs, len, dist, id: names[k] || "", w: r[4] };
    }
  }
  if (!best) return null;
  // the localizer from 300 m beyond the far end: the angle off the centreline (+: the aircraft right of it, fly left)
  const nm300 = 300 / 1852, [bL, dL] = geoTo(here, best.E);
  const loc = -diff(bL, best.crs) * (dL / (dL + nm300 + 1e-9));
  // the glideslope antenna 300 m past the threshold: the height over the threshold against the 3 degree path
  const along = best.dist * Math.cos(diff(geoTo(here, best.T)[0], best.crs) * R) * 1852 + 300;
  // (the height over the threshold: the drawn height over the ground where it is known (the radio altitude, as the
  // callouts hear it; the reported altitude is a pressure altitude, hundreds of feet off with the day's pressure)
  const hOver = s.ra != null ? s.ra / FT : (s.alt ?? 0) / FT - (ap.m ?? 0), gsAng = Math.atan2(hOver, Math.max(30, along)) / R;
  return { rwy: best.id, crs: best.crs, dist: best.dist, T: best.T, E: best.E, w: best.w, loc, gs: gsAng - 3, locDots: clamp(loc / 1.25, -2.5, 2.5), gsDots: clamp((gsAng - 3) / 0.35, -2.5, 2.5), elev: (ap.m ?? 0) * FT };
}

/* ---------- the air data: the indicated airspeed and Mach the aircraft reports; where they were not sent, estimated
   from the ground speed (taken as the true airspeed: no wind) and the standard atmosphere at the altitude ---------- */
export function airData(s) {
  const h = Math.max(0, Math.min(36089, s.alt ?? 0)), th = 1 - 6.8756e-6 * h, sigma = th ** 4.2559;
  const tas = s.tas ?? s.gs ?? 0;
  const ias = s.ias ?? (s.ground ? s.gs ?? 0 : tas * Math.sqrt(sigma)), mach = s.mach ?? tas / (661.47 * Math.sqrt(Math.max(0.7519, th)));
  return { ias: Math.max(0, ias), mach, tas, estimated: s.ias == null };
}
function mapNd(g, w, h, s, airbus) {
  g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
  const hd = s.hdg ?? 0, trk = s.trk ?? hd, up = airbus ? hd : trk, range = ndRange(s);
  // (the aircraft low in the screen, the arc wide: it runs off both edges as on the real ones)
  const cx = w / 2, cy = h * 0.8, R0 = h * 0.66, u = h / 100, here = s.pos;
  const polar = (b, d) => { const a = (b - up) * R, r = (d / range) * R0; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r, d]; };
  const at = (p) => { const [b, d] = geoTo(here, p), a = (b - up) * R, r = (d / range) * R0; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r, d]; };
  const routeC = airbus ? C.green : C.magenta;
  // (the range rings: Airbus a quarter, a half and three quarters, Boeing the half; dashed, their range written)
  g.strokeStyle = "#8C949C"; g.lineWidth = Math.max(1, u * 0.25); g.setLineDash([u * 1.2, u * 1.6]);
  for (const k of airbus ? [0.25, 0.5, 0.75] : [0.5]) { g.beginPath(); g.arc(cx, cy, R0 * k, Math.PI, 2 * Math.PI); g.stroke(); }
  g.setLineDash([]);
  {
    // (the runways of the destination and the departure when near: each a bar between its thresholds, small and grey;
    // the one the aircraft is lined up with white, outlined, its extended centreline dashed out to 10 NM)
    const A = s.app;
    for (const id of [s.to?.id, s.from?.id]) {
      const ap = id && RW_OF.get(id);
      if (!ap || !here || geoTo(here, ap)[1] > range * 1.6) continue;
      for (const r of ap.rw) {
        const mine = A && id === s.to?.id && ((Math.abs(r[0] - A.T.lat) < 1e-7 && Math.abs(r[1] - A.T.lon) < 1e-7) || (Math.abs(r[2] - A.T.lat) < 1e-7 && Math.abs(r[3] - A.T.lon) < 1e-7));
        if (mine) continue;
        const [x1, y1] = at({ lat: r[0], lon: r[1] }), [x2, y2] = at({ lat: r[2], lon: r[3] });
        g.strokeStyle = "#7D858D"; g.lineWidth = Math.max(u * 0.5, (r[4] / 1852 / range) * R0); g.lineCap = "butt"; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
    }
    if (A) {
      const [x1, y1] = at(A.T), [x2, y2] = at(A.E), dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      const hw = Math.max(u * 0.7, (A.w / 1852 / range) * R0) / 2;
      // (the extended centreline from the threshold back along the approach)
      g.strokeStyle = C.white; g.lineWidth = Math.max(1, u * 0.3); g.setLineDash([u * 1.4, u * 1.2]);
      const ext = (10 / range) * R0; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - (dx / L) * ext, y1 - (dy / L) * ext); g.stroke(); g.setLineDash([]);
      g.lineWidth = Math.max(1.5, u * 0.4); g.beginPath(); g.moveTo(x1 + nx * hw, y1 + ny * hw); g.lineTo(x2 + nx * hw, y2 + ny * hw); g.lineTo(x2 - nx * hw, y2 - ny * hw); g.lineTo(x1 - nx * hw, y1 - ny * hw); g.closePath(); g.stroke();
    }
    // (the departure's symbol while it is near; behind the aircraft nothing is drawn, as on the real ones)
    if (s.from?.lat != null && here) {
      const [x, y, d] = at(s.from);
      if (d < range * 0.9 && d > 0.5) { g.strokeStyle = C.cyan; g.lineWidth = 2; g.beginPath(); g.arc(x, y, u * 1.6, 0, 2 * Math.PI); g.stroke(); txt(g, s.from.id || "", x + u * 2.6, y, u * 3.4, C.cyan, "left"); }
    }
    if (A) {
      // (on the final approach the active leg runs to the threshold: Airbus green, Boeing magenta; the runway named)
      const [x, y] = at(A.T);
      g.strokeStyle = routeC; g.lineWidth = Math.max(2, u * 0.6); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
      const lab = `RW${A.rwy}`, la = Math.atan2(y - cy, x - cx);
      txt(g, lab, x + Math.cos(la + Math.PI / 2) * u * 5, y + Math.sin(la + Math.PI / 2) * u * 5, u * 3.4, airbus ? C.white : C.magenta, "center");
    } else if (s.to?.lat != null || s.to?.brg != null) {
      const [x, y] = s.to.lat != null ? at(s.to) : polar(s.to.brg, s.to.dist);
      g.strokeStyle = routeC; g.lineWidth = Math.max(2, u * 0.6); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
      // (the destination: Boeing its waypoint star in magenta, Airbus the airport's symbol in white; the name beside)
      if (airbus) { g.strokeStyle = C.white; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - u * 2.2); g.lineTo(x + u * 2.2, y); g.lineTo(x, y + u * 2.2); g.lineTo(x - u * 2.2, y); g.closePath(); g.stroke(); }
      else { g.strokeStyle = C.magenta; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 8; i++) { const r2 = i % 2 ? u * 0.8 : u * 2.2, b = (i * 45) * R; g.lineTo(x + Math.sin(b) * r2, y - Math.cos(b) * r2); } g.closePath(); g.stroke(); }
      txt(g, s.to.id || "", x + u * 3, y, u * 3.6, airbus ? C.white : C.magenta, "left");
    }
  }
  // (the compass arc, white, its marks every 5 degrees and figures every 30, wider than the screen)
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, u * 0.45);
  g.beginPath(); g.arc(cx, cy, R0, (-90 - 62) * R, (-90 + 62) * R); g.stroke();
  for (let v = 0; v < 360; v += 5) {
    if (Math.abs(((v - up + 540) % 360) - 180) > 62) continue;
    const a = (v - up) * R, l = v % 10 === 0 ? 0.045 : 0.022;
    g.beginPath(); g.moveTo(cx + Math.sin(a) * R0, cy - Math.cos(a) * R0); g.lineTo(cx + Math.sin(a) * R0 * (1 + (airbus ? l : -l)), cy - Math.cos(a) * R0 * (1 + (airbus ? l : -l))); g.stroke();
    if (v % 30 === 0) { const k = airbus ? 1.1 : 0.9; txt(g, String(v / 10), cx + Math.sin(a) * R0 * k, cy - Math.cos(a) * R0 * k, u * 4); }
  }
  txt(g, String(range / 2), cx - R0 * 0.5 * 0.78, cy - R0 * 0.5 * 0.6, u * 3, airbus ? C.cyan : C.white);
  // (the track line: Boeing up the middle, dashed; Airbus a green line at the track; the heading's pointer or the
  // lubber line; the selected heading's bug)
  if (airbus) {
    // (the track: a small green diamond on the compass, no line; the lubber line yellow)
    const ta = (trk - hd) * R; g.save(); g.translate(cx + Math.sin(ta) * R0, cy - Math.cos(ta) * R0); g.rotate(ta);
    g.strokeStyle = C.green; g.lineWidth = Math.max(1.5, u * 0.4); g.beginPath(); g.moveTo(0, -u * 1.8); g.lineTo(u * 1.1, 0); g.lineTo(0, u * 1.8); g.lineTo(-u * 1.1, 0); g.closePath(); g.stroke(); g.restore();
    g.fillStyle = "#FFE14D"; g.fillRect(cx - u * 0.4, cy - R0 - u * 4, u * 0.8, u * 4);
  } else {
    g.strokeStyle = C.white; g.lineWidth = 1; g.setLineDash([u * 1.2, u]); g.beginPath(); g.moveTo(cx, cy - u * 3); g.lineTo(cx, cy - R0); g.stroke(); g.setLineDash([]);
    const ha = (hd - trk) * R; g.fillStyle = C.white; g.save(); g.translate(cx + Math.sin(ha) * R0, cy - Math.cos(ha) * R0); g.rotate(ha); g.beginPath(); g.moveTo(0, 0); g.lineTo(-u * 1.2, -u * 2.5); g.lineTo(u * 1.2, -u * 2.5); g.fill(); g.restore();
  }
  if (s.selHdg != null && Math.abs(((s.selHdg - up + 540) % 360) - 180) < 62) {
    const a = (s.selHdg - up) * R; g.save(); g.translate(cx + Math.sin(a) * R0, cy - Math.cos(a) * R0); g.rotate(a);
    if (airbus) { g.fillStyle = C.cyan; g.beginPath(); g.moveTo(0, 0); g.lineTo(-u * 1.2, -u * 3); g.lineTo(u * 1.2, -u * 3); g.fill(); }
    else { g.strokeStyle = C.magenta; g.lineWidth = 2.5; g.strokeRect(-u * 1.4, -u * 2.2, u * 2.8, u * 2.2); }
    g.restore();
  }
  // (the aircraft: Boeing a white triangle, Airbus the yellow aircraft)
  if (airbus) { g.strokeStyle = "#FFE14D"; g.lineWidth = Math.max(2, u * 0.8); g.beginPath(); g.moveTo(cx, cy - u * 4); g.lineTo(cx, cy + u * 3.5); g.moveTo(cx - u * 4, cy - u * 1.2); g.lineTo(cx + u * 4, cy - u * 1.2); g.moveTo(cx - u * 1.6, cy + u * 3); g.lineTo(cx + u * 1.6, cy + u * 3); g.stroke(); }
  else { g.strokeStyle = C.white; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy - u * 3.5); g.lineTo(cx - u * 2.2, cy + u * 2); g.lineTo(cx + u * 2.2, cy + u * 2); g.closePath(); g.stroke(); }
  // (the corners: ground speed and true airspeed, the wind under them (not in the data: dashed); the heading or track
  // in its box at the top; the destination with its distance, the arrival time from the distance and ground speed)
  // (in the screen's width where it is narrower than high, as the drawn cockpit's portrait screens: the header's
  // figures laid out by the height alone ran into each other there)
  const v = Math.min(u, w / 100), big = v * 4.2, small = v * 3.6, gs = Math.round(s.gs || 0);
  const eta = s.to && gs > 50 ? new Date(Date.now() + (s.to.dist / gs) * 3600e3) : null, etaT = eta ? `${String(eta.getUTCHours()).padStart(2, "0")}${String(eta.getUTCMinutes()).padStart(2, "0")}` : "----";
  g.fillStyle = "#000"; g.strokeStyle = C.white; g.lineWidth = 1.5;
  if (airbus) {
    txt(g, "GS", v * 2, v * 4, small, C.white, "left"); txt(g, String(gs), v * 8, v * 4, big, C.green, "left");
    txt(g, "TAS", v * 17, v * 4, small, C.white, "left"); txt(g, s.tas != null ? String(Math.round(s.tas)) : "---", v * 25, v * 4, big, C.green, "left");
    txt(g, "---/---", v * 2, v * 9, small, C.green, "left");
    g.fillStyle = "#000"; g.fillRect(cx - v * 6, v * 1, v * 12, v * 6); g.strokeRect(cx - v * 6, v * 1, v * 12, v * 6); txt(g, p3(hd), cx, v * 4.2, big);
    if (s.to) {
      txt(g, s.to.id || "", w - v * 2, v * 4, big, C.white, "right");
      txt(g, `${p3(s.to.brg ?? 0)}°`, w - v * 2, v * 9, small, C.cyan, "right");
      txt(g, `${s.to.dist < 100 ? s.to.dist.toFixed(1) : Math.round(s.to.dist)} NM`, w - v * 2, v * 14, small, C.green, "right");
      txt(g, etaT, w - v * 2, v * 19, small, C.green, "right");
    }
    txt(g, "ARC", v * 2, h - v * 4, small, C.green, "left"); txt(g, String(range), w - v * 2, h - v * 4, small, C.cyan, "right");
  } else {
    txt(g, `GS ${gs}  TAS ${s.tas != null ? Math.round(s.tas) : "---"}`, v * 2, v * 4, big, C.white, "left");
    txt(g, "---°/ ---", v * 2, v * 9, small, C.white, "left");
    g.fillStyle = "#000"; g.fillRect(cx - v * 6, v * 1, v * 12, v * 6); g.strokeRect(cx - v * 6, v * 1, v * 12, v * 6);
    txt(g, "TRK", cx - v * 10, v * 4.2, small, C.green); txt(g, p3(trk), cx, v * 4.2, big); txt(g, "MAG", cx + v * 10, v * 4.2, small, C.green);
    if (s.to) {
      txt(g, s.to.id || "", w - v * 2, v * 4, big, C.magenta, "right");
      txt(g, `${etaT}z`, w - v * 2, v * 9, small, C.white, "right");
      txt(g, `${s.to.dist < 100 ? s.to.dist.toFixed(1) : Math.round(s.to.dist)} NM`, w - v * 2, v * 14, small, C.white, "right");
    }
    txt(g, "MAP", v * 2, h - v * 4, small, C.green, "left"); txt(g, `${range}`, w - v * 2, h - v * 4, small, C.white, "right");
  }
}
function boeingNd(g, w, h, s, x0 = 0) {
  g.save(); g.translate(x0, 0); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  mapNd(g, w, h, s, false);
  g.restore();
}

/* ---------- the Airbus flight display (A320, A330/A340, A380, A350, A220 in their manner), filling its square as the
   real one does (measured from photos of the A320's): the modes in five columns along the top; the speed tape at the
   left edge, the attitude sphere in the middle, the altitude tape and the vertical speed scale at the right edge; the
   heading tape along the bottom; under the speed tape the Mach number (from .50), on the approach the instrument
   landing system's deviations and the runway, under the sphere the radio altitude. Shares of the square's side ---------- */
function airbusPfd(g, W, H, s) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  const yel = "#FFE14D", A = airData(s), ias = A.ias, ra = s.ra, app = s.app;
  const cx = W * 0.455, cy = H * 0.475, r = W * 0.215, top = H * 0.17, bot = H * 0.8, ppd = (H * 0.3) / 20;
  // (the attitude: sky and ground under a sphere's outline, straight sides, rounded top and bottom)
  g.save();
  g.beginPath(); g.moveTo(cx - r, top + H * 0.06); g.quadraticCurveTo(cx, top - H * 0.035, cx + r, top + H * 0.06); g.lineTo(cx + r, bot - H * 0.06);
  g.quadraticCurveTo(cx, bot + H * 0.035, cx - r, bot - H * 0.06); g.closePath(); g.clip();
  g.translate(cx, cy); g.rotate(-(s.roll || 0) * R); g.translate(0, (s.pitch || 0) * ppd);
  g.fillStyle = "#2D86D9"; g.fillRect(-W, -W * 2, W * 2, W * 2);
  g.fillStyle = "#8E5A26"; g.fillRect(-W, 0, W * 2, W * 2);
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.005);
  g.beginPath(); g.moveTo(-W, 0); g.lineTo(W, 0); g.stroke();
  for (let p = -30; p <= 30; p += 2.5) {
    if (!p) continue;
    const y = -p * ppd, l = p % 10 === 0 ? r * 0.56 : p % 5 === 0 ? r * 0.3 : r * 0.14;
    if (Math.abs(p) > 20 && p % 10) continue;
    g.beginPath(); g.moveTo(-l / 2, y); g.lineTo(l / 2, y); g.stroke();
    if (p % 10 === 0) { txt(g, String(Math.abs(p)), -l / 2 - H * 0.03, y, H * 0.036); txt(g, String(Math.abs(p)), l / 2 + H * 0.03, y, H * 0.036); }
  }
  // (the heading marks on the horizon line)
  const hd = s.hdg ?? s.trk ?? 0;
  for (let v = Math.ceil((hd - 40) / 10) * 10; v <= hd + 40; v += 10) { const x = (v - hd) * (r / 25); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H * 0.012); g.stroke(); }
  g.restore();
  // (the bank scale over the sphere, the yellow index and the roll pointer with the sideslip trapezoid)
  g.save(); g.translate(cx, cy);
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.005);
  const br = H * 0.29;
  g.beginPath(); g.arc(0, 0, br, (-90 - 45) * R, (-90 + 45) * R); g.stroke();
  for (const a of [-45, -30, -20, -10, 10, 20, 30, 45]) { const k = a * R, l = Math.abs(a) % 15 === 0 ? 0.08 : 0.045; g.beginPath(); g.moveTo(Math.sin(k) * br, -Math.cos(k) * br); g.lineTo(Math.sin(k) * br * (1 + l), -Math.cos(k) * br * (1 + l)); g.stroke(); }
  g.fillStyle = yel; g.beginPath(); g.moveTo(0, -br); g.lineTo(-H * 0.016, -br - H * 0.026); g.lineTo(H * 0.016, -br - H * 0.026); g.closePath(); g.fill();
  g.rotate(-(s.roll || 0) * R);
  g.strokeStyle = yel; g.lineWidth = Math.max(1.5, H * 0.005);
  g.beginPath(); g.moveTo(0, -br + H * 0.004); g.lineTo(-H * 0.016, -br + H * 0.028); g.lineTo(H * 0.016, -br + H * 0.028); g.closePath(); g.stroke();
  g.strokeRect(-H * 0.02, -br + H * 0.034, H * 0.04, H * 0.012);
  g.restore();
  // (the aircraft symbol: the wings and the square, black edged yellow)
  g.save(); g.translate(cx, cy);
  g.fillStyle = "#000"; g.strokeStyle = yel; g.lineWidth = Math.max(2, H * 0.007);
  for (const k of [-1, 1]) {
    g.beginPath(); const x0 = k * r * 0.3, x1 = k * r * 0.78;
    g.moveTo(x1, -H * 0.008); g.lineTo(x0, -H * 0.008); g.lineTo(x0, H * 0.03); g.lineTo(x0 + k * H * 0.016, H * 0.03); g.lineTo(x0 + k * H * 0.016, H * 0.008); g.lineTo(x1, H * 0.008); g.closePath(); g.fill(); g.stroke();
  }
  g.fillRect(-H * 0.009, -H * 0.009, H * 0.018, H * 0.018); g.strokeRect(-H * 0.009, -H * 0.009, H * 0.018, H * 0.018);
  g.restore();
  // (the speed tape: grey, ticks every 10 knots, the figures every 20; the yellow reference line and the pointer; the
  // speed trend arrow from the speed's change is left out: not reliable from the readings)
  const tx = W * 0.025, tw = W * 0.135, ty = top, th = bot - top, kpx = th / 84;
  g.fillStyle = "#4A5058"; g.fillRect(tx, ty, tw, th);
  g.save(); g.beginPath(); g.rect(tx, ty, tw, th); g.clip();
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.004);
  for (let v = Math.floor((ias - 50) / 10) * 10; v <= ias + 50; v += 10) {
    if (v < 30) continue;
    const y = cy - (v - ias) * kpx;
    g.beginPath(); g.moveTo(tx + tw * 0.78, y); g.lineTo(tx + tw, y); g.stroke();
    if (v % 20 === 0) txt(g, String(v).padStart(3, "0"), tx + tw * 0.4, y, H * 0.042);
  }
  g.restore();
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.004); g.beginPath(); g.moveTo(tx + tw, ty); g.lineTo(tx + tw, ty + th); g.stroke();
  g.fillStyle = yel; g.fillRect(tx, cy - H * 0.004, tw * 1.02, H * 0.008);
  g.beginPath(); g.moveTo(tx + tw * 1.02, cy); g.lineTo(tx + tw * 1.16, cy - H * 0.014); g.lineTo(tx + tw * 1.16, cy + H * 0.014); g.closePath(); g.fill();
  // (the Mach number from .50, green, under the tape)
  if (A.mach >= 0.5 && !s.ground) txt(g, A.mach.toFixed(3).replace(/^0/, ""), tx + tw * 0.5, H * 0.86, H * 0.044, C.green);
  // (the altitude tape: grey, the hundreds' ticks, figures every 500 as hundreds; the window with the drum on the
  // tape's right, green figures in the yellow frame)
  const alt = s.alt ?? 0, ax = W * 0.745, aw = W * 0.11, fpx = th / 1100;
  g.fillStyle = "#4A5058"; g.fillRect(ax, ty, aw, th);
  g.save(); g.beginPath(); g.rect(ax, ty, aw, th); g.clip();
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.004);
  for (let v = Math.floor((alt - 700) / 100) * 100; v <= alt + 700; v += 100) {
    const y = cy - (v - alt) * fpx;
    g.beginPath(); g.moveTo(ax + aw * 0.82, y); g.lineTo(ax + aw, y); g.stroke();
    if (v % 500 === 0) txt(g, String(Math.round(v / 100)).padStart(3, "0"), ax + aw * 0.4, y, H * 0.04);
  }
  // (the ground: the red ribbon rising on the tape once the radio altitude is under 570 ft)
  if (ra != null && ra < 570) { const gy = cy + ra * fpx; g.fillStyle = "#E0231A"; g.fillRect(ax + aw * 0.82, gy, aw * 0.18, th); }
  g.restore();
  // (the selected altitude in cyan over the tape or as its symbol on it)
  const selC = C.cyan;
  if (s.selAlt != null) {
    if (Math.abs(s.selAlt - alt) < 550) { const by = cy - (s.selAlt - alt) * fpx; g.strokeStyle = selC; g.lineWidth = 2; g.strokeRect(ax + aw * 0.06, by - H * 0.03, aw * 0.6, H * 0.06); txt(g, String(Math.round(s.selAlt / 100) * 100), ax + aw * 0.36, by, H * 0.03, selC); }
    else txt(g, s.selAlt >= 10000 && s.std ? `FL${Math.round(s.selAlt / 100)}` : String(Math.round(s.selAlt / 100) * 100), ax + aw * 0.5, s.selAlt > alt ? ty - H * 0.03 : ty + th + H * 0.03, H * 0.04, selC);
  }
  // (the window reaches left over the gap to the sphere, as on the real one: three figures fit)
  const wx = ax - W * 0.04, ww = aw * 0.72 + W * 0.035;
  g.fillStyle = "#000"; g.fillRect(wx, cy - H * 0.032, ww, H * 0.064);
  g.strokeStyle = yel; g.lineWidth = Math.max(2, H * 0.006); g.strokeRect(wx, cy - H * 0.032, ww, H * 0.064);
  txt(g, String(Math.floor(Math.max(0, alt) / 100)), wx + ww - W * 0.006, cy, H * 0.05, C.green, "right");
  // (the drum: the last two figures in twenties, rolling)
  g.fillStyle = "#000"; g.fillRect(ax + aw * 0.72 - W * 0.005, cy - H * 0.06, aw * 0.32, H * 0.12);
  g.strokeStyle = yel; g.strokeRect(ax + aw * 0.72 - W * 0.005, cy - H * 0.06, aw * 0.32, H * 0.12);
  g.save(); g.beginPath(); g.rect(ax + aw * 0.72 - W * 0.005, cy - H * 0.06, aw * 0.32, H * 0.12); g.clip();
  const tens = ((Math.max(0, alt) % 100) + 100) % 100, step = H * 0.045;
  for (let k = -2; k <= 2; k++) { const v = (Math.floor(tens / 20) * 20 + k * 20 + 100) % 100, y = cy + (tens - (Math.floor(tens / 20) * 20 + k * 20)) / 20 * step; txt(g, String(v).padStart(2, "0"), ax + aw * 0.875, y, H * 0.036, C.green); }
  g.restore();
  txt(g, s.std ? "STD" : s.qnh != null ? `QNH ${Math.round(s.qnh)}` : "", ax + aw * 0.5, H * 0.86, H * 0.04, C.cyan);
  // (the vertical speed: its grey scale at the right edge, 1, 2 and 6 thousand ft/min, the needle from the far side;
  // the figure in hundreds beside it beyond 200 ft/min)
  const vx = W * 0.87, vw = W * 0.12, vh = th * 0.92, vs = s.vs || 0;
  const f = (v) => Math.sign(v) * (Math.abs(v) <= 1000 ? (Math.abs(v) / 1000) * 0.42 : Math.abs(v) <= 2000 ? 0.42 + ((Math.abs(v) - 1000) / 1000) * 0.26 : 0.68 + (Math.min(6000, Math.abs(v)) - 2000) / 4000 * 0.32);
  g.fillStyle = "#4A5058"; g.beginPath(); g.moveTo(vx, cy - vh / 2); g.lineTo(vx + vw * 0.55, cy - vh / 2); g.lineTo(vx + vw, cy - vh * 0.16); g.lineTo(vx + vw, cy + vh * 0.16); g.lineTo(vx + vw * 0.55, cy + vh / 2); g.lineTo(vx, cy + vh / 2); g.closePath(); g.fill();
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.004);
  for (const v of [-6000, -2000, -1500, -1000, -500, 500, 1000, 1500, 2000, 6000]) { const y = cy - f(v) * vh / 2, big = Math.abs(v) % 1000 === 0; g.beginPath(); g.moveTo(vx + vw * 0.08, y); g.lineTo(vx + vw * (big ? 0.3 : 0.2), y); g.stroke(); if (big) txt(g, String(Math.abs(v / 1000)), vx + vw * 0.48, y, H * 0.03); }
  g.strokeStyle = yel; g.beginPath(); g.moveTo(vx + vw * 0.05, cy); g.lineTo(vx + vw * 0.3, cy); g.stroke();
  const vc = Math.abs(vs) > 6000 ? C.amber : C.green;
  g.strokeStyle = vc; g.lineWidth = Math.max(2.5, H * 0.008); g.beginPath(); g.moveTo(vx + vw * 1.4, cy); g.lineTo(vx + vw * 0.12, cy - f(vs) * vh / 2); g.stroke();
  if (Math.abs(vs) > 200) { const y = cy - f(vs) * vh / 2 + (vs > 0 ? -H * 0.03 : H * 0.03); g.fillStyle = "#000"; g.fillRect(vx + vw * 0.22, y - H * 0.02, vw * 0.5, H * 0.04); txt(g, String(Math.round(Math.abs(vs) / 100)).padStart(2, "0"), vx + vw * 0.47, y, H * 0.032, vc); }
  // (the heading tape along the bottom, the yellow lubber line, the selected heading's cyan triangle, the track's
  // green diamond)
  const hy = H * 0.885, hh = H * 0.075, hx0 = cx - r * 1.05, hw = r * 2.1;
  g.fillStyle = "#4A5058"; g.fillRect(hx0, hy, hw, hh);
  g.save(); g.beginPath(); g.rect(hx0, hy, hw, hh); g.clip();
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.004);
  for (let v = Math.floor((hd - 30) / 5) * 5; v <= hd + 30; v += 5) {
    const x = cx + (v - hd) * (r / 25);
    g.beginPath(); g.moveTo(x, hy); g.lineTo(x, hy + H * (v % 10 === 0 ? 0.02 : 0.011)); g.stroke();
    if (v % 10 === 0) txt(g, String(Math.round((((v % 360) + 360) % 360) / 10)), x, hy + H * 0.045, H * (v % 30 === 0 ? 0.042 : 0.032));
  }
  const tk = (((s.trk ?? hd) - hd + 540) % 360) - 180;
  if (Math.abs(tk) < 30) { const x = cx + tk * (r / 25); g.strokeStyle = C.green; g.lineWidth = 2; g.beginPath(); g.moveTo(x, hy + H * 0.002); g.lineTo(x + H * 0.008, hy + H * 0.012); g.lineTo(x, hy + H * 0.022); g.lineTo(x - H * 0.008, hy + H * 0.012); g.closePath(); g.stroke(); }
  g.restore();
  g.fillStyle = yel; g.fillRect(cx - 1.5, hy - H * 0.014, 3, H * 0.034);
  if (s.selHdg != null) { const dx = ((((s.selHdg - hd) % 360) + 540) % 360 - 180) * (r / 25); if (Math.abs(dx) < r) { g.fillStyle = C.cyan; g.beginPath(); g.moveTo(cx + dx, hy + H * 0.002); g.lineTo(cx + dx - H * 0.014, hy - H * 0.022); g.lineTo(cx + dx + H * 0.014, hy - H * 0.022); g.fill(); } }
  // (on the approach: the localizer scale under the sphere and the glideslope's beside it, their magenta diamonds; the
  // runway and its course and distance at the bottom left in magenta)
  if (app) {
    const dot = r * 0.32, ly = bot - H * 0.005, gx = cx + r + W * 0.012;
    g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, H * 0.004);
    for (const k of [-2, -1, 1, 2]) { g.beginPath(); g.arc(cx + k * dot, ly, H * 0.008, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(gx, cy + k * dot * 0.8, H * 0.008, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = yel; g.fillRect(cx - 1.5, ly - H * 0.016, 3, H * 0.032); g.fillRect(gx - H * 0.016, cy - 1.5, H * 0.032, 3);
    const dia = (x, y, full) => { g.beginPath(); g.moveTo(x, y - H * 0.016); g.lineTo(x + H * 0.011, y); g.lineTo(x, y + H * 0.016); g.lineTo(x - H * 0.011, y); g.closePath(); g.fillStyle = C.magenta; g.strokeStyle = C.magenta; if (full) g.fill(); else g.stroke(); };
    dia(cx - app.locDots * dot, ly, Math.abs(app.locDots) < 2.4);
    // (the glideslope's diamond: the aircraft above the path puts it below the middle)
    g.save(); g.translate(gx, cy + app.gsDots * dot * 0.8); g.rotate(Math.PI / 2); g.translate(-gx, -(cy + app.gsDots * dot * 0.8)); dia(gx, cy + app.gsDots * dot * 0.8, Math.abs(app.gsDots) < 2.4); g.restore();
    txt(g, `ILS${app.rwy}`, W * 0.025, H * 0.9, H * 0.034, C.magenta, "left");
    txt(g, `${p3(app.crs)}°`, W * 0.025, H * 0.94, H * 0.034, C.magenta, "left");
    txt(g, `${app.dist < 10 ? app.dist.toFixed(1) : Math.round(app.dist)}NM`, W * 0.025, H * 0.98, H * 0.034, C.magenta, "left");
  }
  // (the radio altitude under the sphere, from 2,500 ft: tens above 50 ft, fives to 10, then feet)
  if (ra != null && ra < 2500 && !s.ground) {
    const v = ra > 50 ? Math.round(ra / 10) * 10 : ra > 10 ? Math.round(ra / 5) * 5 : Math.max(0, Math.round(ra));
    txt(g, String(v), cx, bot - H * 0.05, H * 0.05, C.green);
  }
  // (the modes along the top in five columns, the first three green, the last white; the dividing lines)
  const M = modes(s, "airbus"), mw = W / 5;
  g.strokeStyle = "#8A929A"; g.lineWidth = Math.max(1, H * 0.003);
  for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(i * mw, H * 0.008); g.lineTo(i * mw, H * 0.1); g.stroke(); }
  for (let i = 0; i < 5; i++) if (M[i]) txt(g, M[i], (i + 0.5) * mw, H * 0.035, H * 0.036, i < 3 ? C.green : C.white);
  if (M[4]) { txt(g, "1FD2", 4.5 * mw, H * 0.075, H * 0.032, C.white); }
}

/* ---------- the regional flight display with the attitude above and the compass rose below (the CRJ's Pro Line 4,
   the Q400's): the modes along the top, the attitude with its speed and altitude tapes either side, under it the
   heading on a compass rose with the course to the destination, the vertical speed beside the rose; the localizer
   and glideslope on the attitude on the approach, the radio altitude in it ---------- */
function rosePfd(g, w, h, s) {
  g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
  const A = airData(s), spd = A.ias, alt = s.alt ?? 0, hd = s.hdg ?? 0;
  const cx = w * 0.5, cy = h * 0.31, ah = h * 0.22, aw = w * 0.27, ppd = ah / 18;
  g.save(); g.beginPath(); rr(g, cx - aw, cy - ah, aw * 2, ah * 2, w * 0.04); g.clip();
  g.translate(cx, cy); g.rotate(-(s.roll || 0) * R); g.translate(0, (s.pitch || 0) * ppd);
  g.fillStyle = "#2C7FD4"; g.fillRect(-w, -w * 2, w * 2, w * 2); g.fillStyle = "#7E5426"; g.fillRect(-w, 0, w * 2, w * 2);
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, h * 0.005); g.beginPath(); g.moveTo(-w, 0); g.lineTo(w, 0); g.stroke();
  for (let p = -20; p <= 20; p += 5) { if (!p) continue; const y = -p * ppd, l = p % 10 ? aw * 0.25 : aw * 0.5; g.beginPath(); g.moveTo(-l / 2, y); g.lineTo(l / 2, y); g.stroke(); if (!(p % 10)) txt(g, String(Math.abs(p)), l / 2 + w * 0.03, y, h * 0.03); }
  g.restore();
  // (the bank pointer and the aircraft symbol: a delta, white edged)
  g.save(); g.translate(cx, cy);
  g.strokeStyle = C.white; g.lineWidth = Math.max(1.5, h * 0.004);
  for (const a of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) { const k = a * R; g.beginPath(); g.moveTo(Math.sin(k) * ah * 0.95, -Math.cos(k) * ah * 0.95); g.lineTo(Math.sin(k) * ah * 1.02, -Math.cos(k) * ah * 1.02); g.stroke(); }
  g.rotate(-(s.roll || 0) * R); g.fillStyle = C.white; g.beginPath(); g.moveTo(0, -ah * 0.93); g.lineTo(-w * 0.015, -ah * 0.85); g.lineTo(w * 0.015, -ah * 0.85); g.fill();
  g.restore();
  g.fillStyle = "#FFD21F"; g.strokeStyle = "#000"; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - aw * 0.45, cy + ah * 0.16); g.lineTo(cx - aw * 0.3, cy + ah * 0.16); g.lineTo(cx, cy + ah * 0.05); g.lineTo(cx + aw * 0.3, cy + ah * 0.16); g.lineTo(cx + aw * 0.45, cy + ah * 0.16); g.closePath(); g.fill(); g.stroke();
  // (the tapes)
  const tw = w * 0.15, tx = w * 0.02, ax = w * 0.83, ty = cy - ah, th = ah * 2;
  for (const [x, v, per, stp, lab] of [[tx, spd, 80, 10, 20], [ax, alt, 1000, 100, 200]]) {
    g.fillStyle = "#3A3F46"; g.fillRect(x, ty, tw, th);
    g.save(); g.beginPath(); g.rect(x, ty, tw, th); g.clip();
    g.strokeStyle = C.white; g.lineWidth = 1.5;
    for (let t = Math.floor((v - per / 2) / stp) * stp; t <= v + per / 2; t += stp) { if (t < 0) continue; const y = cy - ((t - v) / per) * th; g.beginPath(); g.moveTo(x === tx ? x + tw * 0.8 : x, y); g.lineTo(x === tx ? x + tw : x + tw * 0.2, y); g.stroke(); if (t % lab === 0) txt(g, String(t), x + tw * 0.48, y, h * 0.028); }
    g.restore();
    g.fillStyle = "#000"; g.fillRect(x, cy - h * 0.025, tw, h * 0.05); g.strokeStyle = C.white; g.strokeRect(x, cy - h * 0.025, tw, h * 0.05);
    txt(g, String(Math.round(x === tx ? v : v / 10) * (x === tx ? 1 : 10)), x + tw / 2, cy, h * 0.036, x === tx ? C.white : C.white);
  }
  if (A.mach >= 0.4 && !s.ground) txt(g, "M" + A.mach.toFixed(2).replace(/^0/, ""), tx + tw / 2, ty + th + h * 0.025, h * 0.03, C.white);
  txt(g, s.std ? "STD" : s.qnh != null ? `${Math.round(s.qnh)} HPA` : "", ax + tw / 2, ty + th + h * 0.025, h * 0.028, C.cyan);
  if (s.selAlt != null) txt(g, String(Math.round(s.selAlt / 100) * 100), ax + tw / 2, ty - h * 0.02, h * 0.03, C.cyan);
  // (the modes along the top)
  const M = modes(s, "boeing");
  txt(g, M[0] || "", w * 0.2, h * 0.03, h * 0.03, C.green); txt(g, M[1] || "", w * 0.5, h * 0.03, h * 0.03, C.green); txt(g, M[2] || "", w * 0.8, h * 0.03, h * 0.03, C.green);
  if (M[4]) txt(g, M[4] === "CMD" ? "AP" : M[4], w * 0.5, h * 0.065, h * 0.026, C.green);
  // (the radio altitude and the approach's deviations on the attitude)
  const ra = s.ra;
  if (ra != null && ra < 2500 && !s.ground) txt(g, String(ra > 50 ? Math.round(ra / 10) * 10 : Math.max(0, Math.round(ra))), cx, cy + ah * 0.75, h * 0.036, C.white);
  const app = s.app;
  if (app) {
    const dot = aw * 0.3, ly = cy + ah * 0.93, gx = cx + aw * 0.93;
    g.strokeStyle = C.white; g.lineWidth = 1.5;
    for (const k of [-2, -1, 1, 2]) { g.beginPath(); g.arc(cx + k * dot, ly, h * 0.006, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(gx, cy + k * dot * 0.7, h * 0.006, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = C.green;
    const dia = (x, y) => { g.beginPath(); g.moveTo(x, y - h * 0.012); g.lineTo(x + h * 0.009, y); g.lineTo(x, y + h * 0.012); g.lineTo(x - h * 0.009, y); g.closePath(); g.fill(); };
    dia(cx - app.locDots * dot, ly); dia(gx, cy + app.gsDots * dot * 0.7);
    txt(g, `ILS${app.rwy}  ${app.dist < 10 ? app.dist.toFixed(1) : Math.round(app.dist)} NM`, w * 0.03, h * 0.6, h * 0.028, C.green, "left");
  }
  // (the compass rose under it: the heading in its box on top, the course to the destination in magenta)
  const rx = cx, ry = h * 0.8, rR = h * 0.18;
  g.save(); g.beginPath(); g.rect(0, h * 0.57, w, h * 0.43); g.clip();
  g.strokeStyle = C.white; g.lineWidth = 1.5; g.beginPath(); g.arc(rx, ry, rR, 0, Math.PI * 2); g.stroke();
  for (let v = 0; v < 360; v += 5) { const a = (v - hd) * R, l = v % 10 ? 0.06 : 0.12; g.beginPath(); g.moveTo(rx + Math.sin(a) * rR, ry - Math.cos(a) * rR); g.lineTo(rx + Math.sin(a) * rR * (1 - l), ry - Math.cos(a) * rR * (1 - l)); g.stroke(); if (v % 30 === 0) txt(g, ["N", "3", "6", "E", "12", "15", "S", "21", "24", "W", "30", "33"][v / 30], rx + Math.sin(a) * rR * 0.75, ry - Math.cos(a) * rR * 0.75, h * 0.03); }
  const crs = app ? app.crs : s.to?.brg;
  if (crs != null) { const a = (crs - hd) * R; g.save(); g.translate(rx, ry); g.rotate(a); g.strokeStyle = C.magenta; g.lineWidth = Math.max(2, h * 0.006); g.beginPath(); g.moveTo(0, -rR * 0.95); g.lineTo(0, rR * 0.95); g.moveTo(-rR * 0.08, -rR * 0.8); g.lineTo(0, -rR * 0.95); g.lineTo(rR * 0.08, -rR * 0.8); g.stroke(); g.restore(); }
  if (s.selHdg != null) { const a = (s.selHdg - hd) * R; g.fillStyle = C.cyan; g.save(); g.translate(rx + Math.sin(a) * rR, ry - Math.cos(a) * rR); g.rotate(a); g.fillRect(-h * 0.012, -h * 0.012, h * 0.024, h * 0.012); g.restore(); }
  g.restore();
  g.strokeStyle = C.white; g.lineWidth = 2; g.beginPath(); g.moveTo(rx, ry - h * 0.03); g.lineTo(rx, ry + h * 0.03); g.moveTo(rx - h * 0.025, ry); g.lineTo(rx + h * 0.025, ry); g.stroke();
  g.fillStyle = "#000"; g.fillRect(rx - w * 0.07, ry - rR - h * 0.05, w * 0.14, h * 0.04); g.strokeStyle = C.white; g.strokeRect(rx - w * 0.07, ry - rR - h * 0.05, w * 0.14, h * 0.04);
  txt(g, p3(hd), rx, ry - rR - h * 0.03, h * 0.032);
  // (the vertical speed beside the rose)
  const vs = s.vs || 0, vx = w * 0.88, vh = h * 0.3, vy = ry;
  g.strokeStyle = C.white; g.lineWidth = 1.5; for (const v of [-2000, -1000, 0, 1000, 2000]) { const y = vy - (v / 2000) * vh / 2; g.beginPath(); g.moveTo(vx, y); g.lineTo(vx + w * 0.02, y); g.stroke(); if (v) txt(g, String(Math.abs(v / 1000)), vx + w * 0.045, y, h * 0.024); }
  g.strokeStyle = C.green; g.lineWidth = Math.max(2, h * 0.005); g.beginPath(); g.moveTo(vx + w * 0.06, vy); g.lineTo(vx, vy - clamp(vs / 2000, -1, 1) * vh / 2); g.stroke();
  if (Math.abs(vs) > 300) txt(g, String(Math.round(vs / 100) * 100), vx, vy - Math.sign(vs) * (vh / 2 + h * 0.025), h * 0.026, C.green);
}

export function pfd(g, w, h, s, style) {
  // (the CRJ's and the Q400's: the attitude over the compass rose)
  if (style === "rose") { rosePfd(g, w, h, s); return; }
  // (the Boeings and the decks in their manner a little wider than high, the Airbuses square; on a wider screen (the
  // 787's, the A350's, the 737 MAX's ...) the flight display at the left and the strip beside it the auxiliary
  // display's few lines, never a map: the map there was a second navigation display squeezed into the strip (its
  // header's figures over each other, next to the real one); a strip too narrow for them stays dark, the display in
  // the middle)
  const pw = pfdWidth(w, h, style), side = w - pw >= h * 0.25, x0 = side ? 0 : Math.round((w - pw) / 2);
  if (pw < w) { g.fillStyle = C.bg; g.fillRect(0, 0, w, h); }
  g.save(); g.translate(x0, 0); g.beginPath(); g.rect(0, 0, pw, h); g.clip();
  if (style === "airbus") airbusPfd(g, pw, h, s); else boeingPfd(g, pw, h, s);
  g.restore();
  if (side) { g.save(); g.translate(pw, 0); pfdAux(g, w - pw, h, s, style); g.restore(); }
}
// the flight display's own width on a screen w by h (the rest of a wide screen is the auxiliary strip)
export function pfdWidth(w, h, style) {
  return style === "rose" ? w : Math.min(w, style === "airbus" ? h : Math.round(h * 1.15));
}
// the strip beside the flight display on a wide screen, as the 787's auxiliary display: the flight's route, the
// transponder's code and the time (UTC), laid out from the strip's own width; repainted when one of them changes
export function pfdAux(g, w, h, s, style) {
  g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = "#2A3036"; g.lineWidth = Math.max(1, h * 0.004); g.beginPath(); g.moveTo(h * 0.01, h * 0.06); g.lineTo(h * 0.01, h * 0.94); g.stroke();
  const fs = Math.min(h * 0.04, w * 0.12), lab = fs * 0.78, x = h * 0.04 + w * 0.04, val = style === "airbus" ? C.green : C.white;
  const now = new Date(), utc = `${String(now.getUTCHours()).padStart(2, "0")}${String(now.getUTCMinutes()).padStart(2, "0")}z`;
  const rows = [["FLT", [s.from?.id, s.to?.id].filter(Boolean).join(" - ") || "----"], ["XPDR", s.squawk || "----"], ["UTC", utc]];
  // (each line no wider than the strip: a long route in a smaller size)
  const fit = (t, f) => { g.font = `600 ${f}px ${FONT}`; const m = g.measureText(t).width, room = w - x - h * 0.03; return m > room ? (f * room) / m : f; };
  rows.forEach(([k, v], i) => { const y = h * 0.1 + i * fs * 3.2; txt(g, k, x, y, lab, C.cyan, "left"); txt(g, v, x, y + fs * 1.3, fit(v, fs), val, "left"); });
}
export const pfdAuxKey = (s) => [s.from?.id, s.to?.id, s.squawk, Math.floor(Date.now() / 60000)].join();

// the navigation display: the moving map above (the Airbuses heading up, in their colours and with their corners)
export function nd(g, w, h, s, style, x0 = 0) {
  if (style !== "airbus") return boeingNd(g, w, h, s, x0);
  g.save(); g.translate(x0, 0); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  mapNd(g, w, h, s, true);
  g.restore();
}

// the engines and the warnings (Airbus upper ECAM / Boeing EICAS): the fan speed per engine as a dial and its figure,
// the exhaust temperature, the fuel flow, the flaps; the values a pilot would read in that phase (estimated from it:
// the aircraft's own engine readings are not in the data)
export function ewd(g, w, h, s, style) {
  g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
  const n = s.engines || 2, n1 = s.n1 ?? 0.2, cw = (style === "airbus" ? w * 0.78 : w * 0.62) / n;
  for (let e = 0; e < n; e++) {
    const cx = w * 0.06 + cw * (e + 0.5), r = Math.min(cw * 0.38, h * 0.16);
    for (const [row, val, max] of [[0.2, n1 * 100 + e * 0.3, 110], [0.47, 380 + n1 * 520 + e * 4, 1000]]) {
      const cy = h * row + r;
      g.strokeStyle = C.white; g.lineWidth = Math.max(2, h * 0.006);
      g.beginPath(); g.arc(cx, cy, r, 180 * R, 380 * R); g.stroke();
      g.strokeStyle = C.red; g.beginPath(); g.arc(cx, cy, r, 360 * R, 380 * R); g.stroke();
      const a = (180 + (val / max) * 200) * R;
      g.strokeStyle = C.green; g.lineWidth = Math.max(2.5, h * 0.009);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke();
      g.strokeStyle = C.white; g.lineWidth = 1; g.strokeRect(cx - r * 0.05, cy - r * 0.62, r * 1.05, r * 0.42);
      txt(g, row < 0.3 ? val.toFixed(1) : String(Math.round(val)), cx + r * 0.48, cy - r * 0.41, h * 0.045, C.green);
    }
    txt(g, String(Math.round(400 + n1 * 2600)), cx, h * 0.8, h * 0.04, C.green);
  }
  {
    const down = (s.gear ?? 0) > 0.5, gx = style === "airbus" ? w * 0.86 : w * 0.78, gy = h * 0.72;
    txt(g, style === "airbus" ? "LDG GEAR" : "GEAR", gx, gy - h * 0.05, h * 0.032, C.white);
    for (const [dx, dy] of [[0, 0], [-0.05, 0.06], [0.05, 0.06]]) {
      g.strokeStyle = down ? C.green : C.grey; g.lineWidth = 2; g.strokeRect(gx + w * dx - h * 0.025, gy + h * dy, h * 0.05, h * 0.04);
      if (down) txt(g, "DN", gx + w * dx, gy + h * dy + h * 0.021, h * 0.026, C.green);
    }
  }
  if (style === "airbus") {
    txt(g, "N1", w * 0.06 + (n * cw) / 2, h * 0.31, h * 0.035, C.white);
    txt(g, "EGT", w * 0.06 + (n * cw) / 2, h * 0.58, h * 0.035, C.white);
    txt(g, "F.F", w * 0.06 + (n * cw) / 2, h * 0.8, h * 0.035, C.white);
    // (the fuel on board, right; under it the slats' and flaps' indicator: the S and F marks, the bars run out with
    // the flaps as drawn, the detent's name in cyan; nothing when both are in)
    txt(g, "FOB", w * 0.86, h * 0.22, h * 0.035, C.white);
    txt(g, String(Math.round(4000 + (s.fob ?? 0.5) * 12000)), w * 0.86, h * 0.29, h * 0.045, C.green);
    const fs = s.flap ?? 0, det = s.flapDetent;
    if (fs > 0.01 || (det && det !== (s.flapUp ?? "0"))) {
      const x0 = w * 0.8, y0 = h * 0.47, sx = w * 0.12;
      g.strokeStyle = C.white; g.lineWidth = Math.max(2, h * 0.006);
      g.beginPath(); g.moveTo(x0 - sx * 0.12, y0); g.lineTo(x0 + sx * 0.12, y0); g.stroke();
      // (the slats left, out to their full at 1; the flaps right, in steps to FULL)
      const sl = Math.min(1, fs * 4), fl = Math.max(0, (fs - 0.2) / 0.8);
      g.strokeStyle = C.green; g.lineWidth = Math.max(3, h * 0.01);
      g.beginPath(); g.moveTo(x0 - sx * 0.12, y0); g.lineTo(x0 - sx * (0.12 + 0.35 * sl), y0 + h * 0.045 * sl); g.stroke();
      g.beginPath(); g.moveTo(x0 + sx * 0.12, y0); g.lineTo(x0 + sx * (0.12 + 0.7 * fl), y0 + h * 0.07 * fl); g.stroke();
      txt(g, "S", x0 - sx * 0.55, y0 - h * 0.04, h * 0.034, C.white); txt(g, "F", x0 + sx * 0.75, y0 - h * 0.04, h * 0.034, C.white);
      if (det) txt(g, det, x0 + sx * 0.1, y0 + h * 0.12, h * 0.045, C.cyan);
    }
    g.strokeStyle = C.white; g.beginPath(); g.moveTo(w * 0.04, h * 0.88); g.lineTo(w * 0.96, h * 0.88); g.stroke();
  } else {
    // (Boeing: the crew alerts, right, and the flaps' indicator)
    txt(g, "TAT", w * 0.78, h * 0.06, h * 0.035, C.white, "left");
    txt(g, `${Math.round(15 - (s.alt || 0) / 500)}c`, w * 0.86, h * 0.06, h * 0.035, C.green, "left");
    // (the flaps: the tape filled to the flaps as drawn, the detent's figure beside; hidden when up)
    const fs = s.flap ?? 0, det = s.flapDetent;
    if (fs > 0.01 || (det && det !== (s.flapUp ?? "UP"))) {
      txt(g, "FLAPS", w * 0.86, h * 0.51, h * 0.032, C.white);
      g.strokeStyle = C.white; g.lineWidth = 1.5; g.strokeRect(w * 0.84, h * 0.55, w * 0.04, h * 0.3);
      g.fillStyle = C.green; g.fillRect(w * 0.84, h * 0.55, w * 0.04, h * 0.3 * clamp(fs, 0, 1));
      if (det) txt(g, det, w * 0.92, h * 0.55 + h * 0.3 * clamp(fs, 0, 1), h * 0.04, C.green, "left");
    }
  }
}

// the systems display (Airbus lower ECAM, Boeing lower EICAS or the multi-function display): on the ground the doors
// and wheels, in the air the cruise page, with the cabin's height and the outside temperature
export function sd(g, w, h, s, style) {
  g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
  const air = !s.ground;
  txt(g, air ? "CRUISE" : "WHEEL", w * 0.06, h * 0.07, h * 0.06, C.white, "left");
  g.strokeStyle = C.white; g.beginPath(); g.moveTo(w * 0.06, h * 0.11); g.lineTo(w * 0.3, h * 0.11); g.stroke();
  if (air) {
    const n = s.engines || 2;
    for (let e = 0; e < n; e++) {
      const x = w * (0.25 + (e * 0.5) / Math.max(1, n - 1));
      txt(g, "F.USED", w * 0.5, h * 0.22, h * 0.04, C.white);
      txt(g, String(Math.round(800 + (s.t % 3000))), x, h * 0.22, h * 0.05, C.green);
      txt(g, "OIL", w * 0.5, h * 0.32, h * 0.04, C.white);
      txt(g, (12 + e * 0.5).toFixed(1), x, h * 0.32, h * 0.05, C.green);
    }
    g.strokeStyle = C.white; g.beginPath(); g.moveTo(w * 0.06, h * 0.45); g.lineTo(w * 0.94, h * 0.45); g.stroke();
    txt(g, "CAB ALT", w * 0.1, h * 0.58, h * 0.04, C.white, "left");
    txt(g, String(Math.round(Math.min(8000, (s.alt || 0) * 0.2) / 50) * 50), w * 0.5, h * 0.58, h * 0.05, C.green);
    txt(g, "FT", w * 0.62, h * 0.58, h * 0.04, C.cyan, "left");
    txt(g, "V/S", w * 0.1, h * 0.68, h * 0.04, C.white, "left");
    txt(g, String(Math.round((s.vs || 0) * 0.15 / 50) * 50), w * 0.5, h * 0.68, h * 0.05, C.green);
  } else {
    // (the gear: three groups of wheels with their brake temperatures)
    for (const [x, y] of [[0.5, 0.3], [0.28, 0.58], [0.72, 0.58]]) {
      g.strokeStyle = C.green; g.lineWidth = 2;
      g.strokeRect(w * x - w * 0.08, h * y, w * 0.06, h * 0.12); g.strokeRect(w * x + w * 0.02, h * y, w * 0.06, h * 0.12);
      txt(g, String(Math.round(60 + (s.t % 40))), w * x, h * y + h * 0.2, h * 0.045, C.green);
    }
  }
  g.strokeStyle = C.white; g.beginPath(); g.moveTo(w * 0.04, h * 0.84); g.lineTo(w * 0.96, h * 0.84); g.stroke();
  txt(g, `TAT ${Math.round(15 - (s.alt || 0) / 500)} °C`, w * 0.06, h * 0.92, h * 0.045, C.white, "left");
  const d = new Date();
  txt(g, `${String(d.getUTCHours()).padStart(2, "0")} H ${String(d.getUTCMinutes()).padStart(2, "0")}`, w * 0.5, h * 0.92, h * 0.05, C.green);
  txt(g, `GW ${Math.round(60000 + (s.fob ?? 0.5) * 12000)}`, w * 0.94, h * 0.92, h * 0.045, C.white, "right");
}

// a flight computer's screen: the flight plan, from where to where (the flight's own airports), the cruise level
export function mcdu(g, w, h, s) {
  g.fillStyle = "#020304"; g.fillRect(0, 0, w, h);
  const L = (i, a, b, c = C.green, cb = C.green) => { txt(g, a, w * 0.05, h * (0.14 + i * 0.12), h * 0.075, c, "left"); if (b) txt(g, b, w * 0.95, h * (0.14 + i * 0.12), h * 0.075, cb, "right"); };
  txt(g, s.from || s.to ? `${s.from?.id || "----"}-${s.to?.id || "----"}` : "F-PLN", w * 0.5, h * 0.05, h * 0.07, C.white);
  L(0, s.from?.id || "----", "", C.green);
  L(1, "(T/C)", `FL${String(Math.round((s.crz || 35000) / 1000) * 10).padStart(3, "0")}`, C.green, C.green);
  L(2, "(T/D)", "", C.green);
  L(3, s.to?.id || "----", s.to ? `${Math.round(s.to.dist)}NM` : "", C.green, C.white);
  L(5, "<RETURN", "INIT>", C.white, C.white);
}

// the autopilot panel's windows: the selected speed, heading, height and climb (as the flight's own values)
export function lcd(g, w, h, s, style) {
  g.fillStyle = "#050505"; g.fillRect(0, 0, w, h);
  const c = style === "airbus" ? "#FF9A1F" : "#F4F1E8", hdg = s.selHdg != null ? p3(s.selHdg) : "---", alt = s.selAlt != null ? String(Math.round(s.selAlt / 100) * 100).padStart(5, "0") : "-----";
  // (Airbus: speed, heading, altitude, climb; Boeing: course, speed, heading, altitude, climb, course. Speed and climb
  // dashed or blank as when the flight computer flies them; the course is not in the data)
  // (the speed window: Airbus dashed with the dot (the flight computer flies the speed; the SPD or MACH legend lit by
  // the crossover, FL 280 or so); Boeing blank under VNAV, else the speed or the Mach number the aircraft holds)
  const A = airData(s), mach = !s.ground && (s.alt ?? 0) > 28000;
  const spd = style === "airbus" ? (mach ? "-.--" : "---") : s.modes?.includes?.("vnav") || s.ground ? "" : mach ? A.mach.toFixed(3).replace(/^0/, "") : String(Math.round(A.ias));
  const vals = style === "airbus" ? [spd, hdg, alt, "-----"] : ["---", spd, hdg, alt, "", "---"], n = vals.length;
  // (each window gets its share of the page: the figures sized to fit it)
  for (let i = 0; i < n; i++) txt(g, vals[i], w * ((i + 0.5) / n), h * 0.55, Math.min(h * 0.72, (w / n) * 0.92 / Math.max(3, vals[i].length) / 0.5), c);
}
// the pressure's window on the EFIS panel: the standard pressure above 10,000 ft, the pressure set where it was sent
export function baro(g, w, h, s, style) {
  g.fillStyle = "#050505"; g.fillRect(0, 0, w, h);
  txt(g, s.std ? "Std" : s.qnh != null ? String(Math.round(s.qnh)) : "----", w / 2, h * 0.55, h * 0.72, style === "airbus" ? "#FF9A1F" : "#F4F1E8");
}

// the transponder's window: the code the aircraft squawks, dashes when none came
export function xpdr(g, w, h, s) {
  g.fillStyle = "#050505"; g.fillRect(0, 0, w, h);
  txt(g, "ATC", w * 0.12, h * 0.55, h * 0.36, "#8E9AA6");
  txt(g, s.squawk || "----", w * 0.6, h * 0.55, h * 0.7, "#FF9A1F");
}

/* ---------- the standby instruments, live as the main ones: the integrated standby display (Airbus ISIS, Boeing ISFD:
   attitude over the full width, the speed tape left, the altitude tape right, the pressure under it) and the round
   standby airspeed indicator and altimeter of the older decks ---------- */
export function standby(g, w, h, s, kind) {
  const A = airData(s), alt = s.alt ?? 0;
  if (kind === "isis") {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, ppd = h / 50;
    g.save(); g.beginPath(); g.rect(w * 0.2, h * 0.12, w * 0.6, h * 0.76); g.clip();
    g.translate(cx, cy); g.rotate(-(s.roll || 0) * R); g.translate(0, (s.pitch || 0) * ppd);
    g.fillStyle = "#2D86D9"; g.fillRect(-w, -w * 2, w * 2, w * 2); g.fillStyle = "#8E5A26"; g.fillRect(-w, 0, w * 2, w * 2);
    g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, h * 0.01); g.beginPath(); g.moveTo(-w, 0); g.lineTo(w, 0); g.stroke();
    for (const p of [-20, -10, 10, 20]) { const y = -p * ppd; g.beginPath(); g.moveTo(-w * 0.1, y); g.lineTo(w * 0.1, y); g.stroke(); }
    g.restore();
    g.strokeStyle = "#FFE14D"; g.lineWidth = Math.max(2, h * 0.02);
    g.beginPath(); g.moveTo(cx - w * 0.2, cy); g.lineTo(cx - w * 0.07, cy); g.moveTo(cx + w * 0.07, cy); g.lineTo(cx + w * 0.2, cy); g.stroke();
    g.fillStyle = "#FFE14D"; g.fillRect(cx - h * 0.015, cy - h * 0.015, h * 0.03, h * 0.03);
    // (the tapes: black with white figures, the value in its box)
    for (const [x, v, stp, per] of [[0, A.ias, 10, 70], [w * 0.8, alt, 100, 900]]) {
      g.fillStyle = "#16191C"; g.fillRect(x, h * 0.12, w * 0.2, h * 0.76);
      g.save(); g.beginPath(); g.rect(x, h * 0.12, w * 0.2, h * 0.76); g.clip();
      for (let t = Math.floor((v - per / 2) / stp) * stp; t <= v + per / 2; t += stp) {
        const y = cy - ((t - v) / per) * h * 0.76;
        if (t % (stp * 2) === 0 && t >= 0) txt(g, String(stp === 100 ? t / 100 : t), x + w * 0.1, y, h * 0.07, "#E8ECEF");
      }
      g.restore();
      g.fillStyle = "#000"; g.fillRect(x, cy - h * 0.07, w * 0.2, h * 0.14); g.strokeStyle = "#FFE14D"; g.lineWidth = 1.5; g.strokeRect(x + 1, cy - h * 0.07, w * 0.2 - 2, h * 0.14);
      txt(g, String(Math.round(stp === 100 ? Math.max(0, v) / 10 : v)).slice(0, stp === 100 ? 4 : 3), x + w * 0.1, cy, h * 0.075, "#3BE36B");
    }
    txt(g, s.std ? "STD" : s.qnh != null ? String(Math.round(s.qnh)) : "1013", w * 0.86, h * 0.95, h * 0.08, C.cyan);
    if (A.mach >= 0.5 && !s.ground) txt(g, "M" + A.mach.toFixed(2).replace(/^0/, ""), w * 0.12, h * 0.95, h * 0.08, "#E8ECEF");
    return;
  }
  // (a round dial: black face, white marks and figures, the needle)
  g.fillStyle = "#050607"; g.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, r = w * 0.46;
  g.fillStyle = "#0D0F11"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#E8ECEF"; g.lineWidth = Math.max(1, w * 0.012);
  const needle = (a, l, wd) => { g.save(); g.translate(cx, cy); g.rotate(a * R); g.fillStyle = "#F2F2F2"; g.beginPath(); g.moveTo(-wd, 0); g.lineTo(0, -r * l); g.lineTo(wd, 0); g.closePath(); g.fill(); g.restore(); };
  if (kind === "sasi") {
    // (the airspeed: 60 to 450 knots over 330 degrees, closer at the top)
    const ang = (v) => -165 + clamp((Math.sqrt(Math.max(0, v - 40)) / Math.sqrt(410)) * 330, 0, 330);
    for (let v = 60; v <= 450; v += 10) { const a = ang(v) * R, l = v % 50 === 0 ? 0.16 : 0.08; g.beginPath(); g.moveTo(cx + Math.sin(a) * r * 0.92, cy - Math.cos(a) * r * 0.92); g.lineTo(cx + Math.sin(a) * r * (0.92 - l), cy - Math.cos(a) * r * (0.92 - l)); g.stroke(); }
    for (const v of [100, 150, 200, 250, 300, 400]) { const a = ang(v) * R; txt(g, String(v / 10), cx + Math.sin(a) * r * 0.58, cy - Math.cos(a) * r * 0.58, w * 0.11, "#E8ECEF"); }
    needle(ang(A.ias), 0.86, w * 0.025);
  } else {
    // (the altimeter: the hundreds' needle, the thousands in the drum window)
    for (let i = 0; i < 50; i++) { const a = i * 7.2 * R, l = i % 5 === 0 ? 0.16 : 0.08; g.beginPath(); g.moveTo(cx + Math.sin(a) * r * 0.92, cy - Math.cos(a) * r * 0.92); g.lineTo(cx + Math.sin(a) * r * (0.92 - l), cy - Math.cos(a) * r * (0.92 - l)); g.stroke(); }
    for (let i = 0; i < 10; i++) { const a = i * 36 * R; txt(g, String(i), cx + Math.sin(a) * r * 0.6, cy - Math.cos(a) * r * 0.6, w * 0.13, "#E8ECEF"); }
    g.fillStyle = "#000"; g.fillRect(cx - w * 0.2, cy + h * 0.1, w * 0.4, h * 0.14); g.strokeStyle = "#555"; g.strokeRect(cx - w * 0.2, cy + h * 0.1, w * 0.4, h * 0.14);
    txt(g, String(Math.floor(Math.max(0, alt) / 1000)).padStart(2, "0"), cx, cy + h * 0.17, h * 0.12, "#E8ECEF");
    needle((((alt % 1000) + 1000) % 1000) * 0.36, 0.86, w * 0.025);
  }
  g.fillStyle = "#2A2D30"; g.beginPath(); g.arc(cx, cy, w * 0.04, 0, Math.PI * 2); g.fill();
}

// a small aircraft's six round instruments: speed, attitude, height (top), turn, heading, climb (bottom)
export function six(g, w, h, s) {
  g.fillStyle = "#0B0C0D"; g.fillRect(0, 0, w, h);
  const cw = w / 3, ch = h / 2;
  const dial = (i, j, draw) => {
    const cx = cw * (j + 0.5), cy = ch * (i + 0.5), r = Math.min(cw, ch) * 0.46;
    g.save(); g.translate(cx, cy);
    g.fillStyle = "#111315"; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    draw(r); g.restore();
    g.strokeStyle = "#2A2D30"; g.lineWidth = r * 0.08; g.beginPath(); g.arc(cx, cy, r * 1.02, 0, Math.PI * 2); g.stroke();
  };
  const ticks = (r, n, from, to, every = 1) => { g.strokeStyle = C.white; for (let i = 0; i <= n; i++) { const a = (from + ((to - from) * i) / n) * R, l = i % every === 0 ? 0.16 : 0.08; g.lineWidth = i % every === 0 ? 2 : 1; g.beginPath(); g.moveTo(Math.sin(a) * r * 0.9, -Math.cos(a) * r * 0.9); g.lineTo(Math.sin(a) * r * (0.9 - l), -Math.cos(a) * r * (0.9 - l)); g.stroke(); } };
  const needle = (r, a, l = 0.78, c = C.white, wdt = 0.05) => { g.fillStyle = c; g.save(); g.rotate(a * R); g.beginPath(); g.moveTo(-r * wdt, 0); g.lineTo(0, -r * l); g.lineTo(r * wdt, 0); g.closePath(); g.fill(); g.restore(); };
  // (speed: arcs green and white, the needle at the speed (knots, up to 200))
  dial(0, 0, (r) => {
    g.lineWidth = r * 0.07;
    for (const [a, b, c] of [[40, 160, "#2FBF4A"], [20, 95, "#E8E8E8"], [160, 200, "#E8C030"]]) { g.strokeStyle = c; g.beginPath(); g.arc(0, 0, r * 0.86, (-90 + a * 1.6) * R, (-90 + b * 1.6) * R); g.stroke(); }
    ticks(r, 40, 0, 320, 4); needle(r, clamp(s.ias ?? s.gs ?? 0, 0, 200) * 1.6);
  });
  // (attitude: the horizon turned and moved, the little aircraft fixed)
  dial(0, 1, (r) => {
    g.save(); g.beginPath(); g.arc(0, 0, r * 0.92, 0, Math.PI * 2); g.clip();
    g.rotate(-(s.roll || 0) * R); g.translate(0, (s.pitch || 0) * r * 0.03);
    g.fillStyle = "#2F7FD0"; g.fillRect(-r, -r * 2, r * 2, r * 2); g.fillStyle = "#6B4423"; g.fillRect(-r, 0, r * 2, r * 2);
    g.strokeStyle = C.white; g.lineWidth = 2; g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke();
    for (const k of [-2, -1, 1, 2]) { g.beginPath(); g.moveTo(-r * 0.15 * (3 - Math.abs(k)), -k * r * 0.15); g.lineTo(r * 0.15 * (3 - Math.abs(k)), -k * r * 0.15); g.stroke(); }
    g.restore();
    g.strokeStyle = "#FFA21F"; g.lineWidth = r * 0.06; g.beginPath(); g.moveTo(-r * 0.5, 0); g.lineTo(-r * 0.15, 0); g.lineTo(0, r * 0.1); g.lineTo(r * 0.15, 0); g.lineTo(r * 0.5, 0); g.stroke();
  });
  // (height: the hundreds' long hand, the thousands' short one)
  dial(0, 2, (r) => { ticks(r, 50, 0, 360, 5); for (let i = 0; i < 10; i++) txt(g, String(i), Math.sin(i * 36 * R) * r * 0.58, -Math.cos(i * 36 * R) * r * 0.58, r * 0.2); const a = s.alt || 0; needle(r, ((a % 1000) / 1000) * 360, 0.8); needle(r, ((a % 10000) / 10000) * 360, 0.5, C.white, 0.09); });
  // (turn: the little aircraft banked with the turn, the ball)
  dial(1, 0, (r) => { g.save(); g.rotate(clamp(s.roll || 0, -30, 30) * R); g.strokeStyle = C.white; g.lineWidth = r * 0.07; g.beginPath(); g.moveTo(-r * 0.6, 0); g.lineTo(r * 0.6, 0); g.moveTo(0, 0); g.lineTo(0, -r * 0.18); g.stroke(); g.restore(); g.fillStyle = "#0A0A0A"; g.fillRect(-r * 0.4, r * 0.45, r * 0.8, r * 0.18); g.fillStyle = "#EDEDED"; g.beginPath(); g.arc(0, r * 0.54, r * 0.08, 0, Math.PI * 2); g.fill(); });
  // (heading: the card turned to the heading, the lubber line on top)
  dial(1, 1, (r) => { g.save(); g.rotate(-(s.hdg || 0) * R); ticks(r, 72, 0, 360, 2); for (let i = 0; i < 12; i++) { g.save(); g.rotate(i * 30 * R); txt(g, ["N", "3", "6", "E", "12", "15", "S", "21", "24", "W", "30", "33"][i], 0, -r * 0.58, r * 0.2); g.restore(); } g.restore(); g.fillStyle = "#FFA21F"; g.beginPath(); g.moveTo(0, -r * 0.92); g.lineTo(-r * 0.06, -r * 0.8); g.lineTo(r * 0.06, -r * 0.8); g.fill(); });
  // (climb: hundreds of feet a minute, 0 at nine o'clock)
  dial(1, 2, (r) => { ticks(r, 20, -90 - 170, -90 + 170, 2); needle(r, -90 + clamp((s.vs || 0) / 2000, -1, 1) * 170); });
}

export { FONT };
