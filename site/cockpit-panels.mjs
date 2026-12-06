// The flight decks' panels laid out as on the real ones, for site/cockpit-paint.mjs (painted into the atlas) and
// site/cockpit-decks.mjs (the knobs, windows and levers placed on them): the glareshield's autopilot panel and the
// EFIS panels (Airbus FCU, Boeing MCP), the overhead panel's systems in their places, the main panel's controls round
// the screens. Studied from photos of the real decks for where things sit and what they are called; drawn here, the
// legends set in the map's own type. No maker's art, placard or photo is copied.

const R = Math.PI / 180;
const FONT = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';
function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
// a legend: words in the panel's legend colour, on the face and (backlit) in the glow
function say(g, q, text, x, y, size, th, align = "center", glow = true) {
  for (const [c, col] of [[g, th.legend], ...(glow && q ? [[q, th.glowLegend]] : [])]) {
    c.font = `700 ${size}px ${FONT}`; c.fillStyle = col; c.textAlign = align; c.textBaseline = "middle";
    const lines = String(text).split("\n");
    lines.forEach((t, i) => c.fillText(t, x, y + (i - (lines.length - 1) / 2) * size * 1.05));
  }
}
// a lit push button (Airbus: square, its two halves; Boeing: a rectangle with a bar), on or off
function button(g, q, x, y, w, h, th, label, on = false, kind = "airbus") {
  g.fillStyle = "rgba(0,0,0,0.55)"; rr(g, x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4, 3); g.fill();
  const m = g.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  m.addColorStop(0, "#41474E"); m.addColorStop(1, "#24282D");
  g.fillStyle = m; rr(g, x - w / 2, y - h / 2, w, h, 2.5); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.14)"; g.lineWidth = 1; g.stroke();
  const fs = Math.min(h * 0.34, (w / Math.max(3, label.replace(/\n.*/, "").length)) * 1.6);
  say(g, q, label, x, y - (kind === "airbus" ? h * 0.1 : h * 0.12), fs, th);
  // (the lit bar: green on Airbus, a white or green bar on Boeing)
  const bw = w * 0.6, by = y + h * 0.28;
  g.fillStyle = on ? "#3BE36B" : "rgba(255,255,255,0.08)"; g.fillRect(x - bw / 2, by - h * 0.05, bw, h * 0.1);
  if (on && q) { q.fillStyle = "#38E067"; q.fillRect(x - bw / 2, by - h * 0.07, bw, h * 0.14); }
}
// a window's bezel (the value is a display of its own over it)
function windowFrame(g, x, y, w, h) {
  g.fillStyle = "#0A0B0C"; rr(g, x - w / 2 - 3, y - h / 2 - 3, w + 6, h + 6, 3); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = 1.2; g.stroke();
}
// a knob's collar painted round where a 3D knob stands, the scale's ticks round it
function knobRing(g, x, y, r, labels, th, q) {
  g.fillStyle = "rgba(0,0,0,0.45)"; g.beginPath(); g.arc(x, y, r * 1.15, 0, Math.PI * 2); g.fill();
  g.strokeStyle = th.legend; g.lineWidth = 1.4;
  (labels || []).forEach((t, i, a) => {
    const ang = (-120 + (240 * i) / Math.max(1, a.length - 1)) * R;
    g.beginPath(); g.moveTo(x + Math.sin(ang) * r * 1.25, y - Math.cos(ang) * r * 1.25); g.lineTo(x + Math.sin(ang) * r * 1.4, y - Math.cos(ang) * r * 1.4); g.stroke();
    say(g, q, t, x + Math.sin(ang) * r * 1.85, y - Math.cos(ang) * r * 1.75, r * 0.42, th);
  });
}
function faceOf(g, w, h, th, k = 0) {
  const m = g.createLinearGradient(0, 0, 0, h);
  m.addColorStop(0, shade(th.ap, 0.12 + k)); m.addColorStop(1, shade(th.ap, -0.12 + k));
  g.fillStyle = m; g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
}

/* ---------- the autopilot panels: per style where its windows, knobs and buttons sit (shares of the panel's width
   from the left and of its height from the top), and what the windows show (see lcd in site/cockpit-paint.mjs) ---------- */
export const AP = {
  // the A320's FCU: speed, heading, altitude, vertical speed, each a window over its knob; AP1, AP2 and A/THR in the
  // middle, LOC under the heading's side, EXPED and APPR by the altitude, METRIC ALT at the right
  airbus: {
    windows: [0.11, 0.33, 0.6, 0.84], wy: 0.27, ww: 0.13, wh: 0.22, knobs: [0.11, 0.33, 0.6, 0.84], ky: 0.64, kr: 0.017,
    heads: [[0.11, "SPD  MACH"], [0.33, "HDG  TRK   LAT"], [0.6, "ALT        LVL/CH"], [0.84, "V/S   FPA"]],
    buttons: [[0.21, 0.66, "SPD\nMACH"], [0.43, 0.38, "AP1", 1], [0.5, 0.38, "AP2"], [0.465, 0.66, "A/THR", 1], [0.43, 0.88, "LOC"], [0.715, 0.66, "EXPED"],
      [0.715, 0.38, "HDG V/S\nTRK FPA"], [0.955, 0.66, "APPR"], [0.955, 0.38, "METRIC\nALT"]],
  },
  // the 737's MCP: course, speed, heading, altitude, vertical speed, course; the modes' buttons between them, the
  // autopilot's engage buttons right
  boeing: {
    windows: [0.045, 0.2, 0.42, 0.62, 0.77, 0.955], wy: 0.26, ww: 0.09, wh: 0.22, knobs: [0.045, 0.2, 0.42, 0.62, 0.955], ky: 0.66, kr: 0.015, wheel: 0.77,
    heads: [[0.045, "COURSE"], [0.2, "IAS/MACH"], [0.42, "HEADING"], [0.62, "ALTITUDE"], [0.77, "VERT SPEED"], [0.955, "COURSE"]],
    buttons: [[0.115, 0.5, "N1"], [0.115, 0.84, "SPEED"], [0.29, 0.5, "VNAV", 1], [0.29, 0.84, "LVL CHG"], [0.51, 0.5, "LNAV", 1], [0.51, 0.84, "VOR LOC"],
      [0.345, 0.5, "C/O"], [0.42, 0.92, "HDG SEL"], [0.565, 0.84, "APP"], [0.62, 0.92, "ALT HLD"], [0.77, 0.92, "V/S"],
      [0.85, 0.5, "CMD A", 1], [0.895, 0.5, "CMD B"], [0.85, 0.84, "CWS A"], [0.895, 0.84, "CWS B"]],
  },
};
// the EFIS panels: Airbus (the pressure window and knob, the ND's mode and range, the filters), Boeing (minimums,
// mode, range, pressure; the map's filters)
export const EFIS = {
  airbus: { knobs: [0.22, 0.6, 0.84], ky: 0.64, kr: 0.016, window: [0.22, 0.25, 0.26, 0.2],
    rings: [["QFE", "QNH"], ["LS", "VOR", "NAV", "ARC", "PLAN"], ["10", "20", "40", "80", "160", "320"]],
    buttons: [[0.06, 0.45, "FD", 1], [0.06, 0.8, "LS"], [0.42, 0.2, "CSTR"], [0.53, 0.2, "WPT"], [0.64, 0.2, "VOR.D"], [0.75, 0.2, "NDB"], [0.86, 0.2, "ARPT", 1]] },
  boeing: { knobs: [0.16, 0.4, 0.62, 0.86], ky: 0.5, kr: 0.015,
    rings: [["RADIO", "BARO"], ["APP", "VOR", "MAP", "PLN"], ["5", "10", "20", "40", "80", "160", "320", "640"], ["IN", "HPA"]],
    buttons: [[0.1, 0.88, "WXR"], [0.22, 0.88, "STA"], [0.34, 0.88, "WPT"], [0.46, 0.88, "ARPT", 1], [0.58, 0.88, "DATA"], [0.7, 0.88, "POS"], [0.82, 0.88, "TERR"]] },
};
export const styleOf = (th) => (th.style === "airbus" ? "airbus" : "boeing");

/* ---------- the painters ---------- */
export const PANELS = {
  // the autopilot panel's face: the windows' bezels, the knobs' collars, the buttons, the headings
  apReal(g, q, w, h, th, r, s) {
    const L = AP[styleOf(th)];
    faceOf(g, w, h, th);
    // (the panel's sections: thin dark lines between them)
    g.strokeStyle = "rgba(0,0,0,0.4)"; g.lineWidth = 2;
    for (const u of styleOf(th) === "airbus" ? [0.22, 0.52, 0.76] : [0.155, 0.37, 0.535, 0.7, 0.82]) { g.beginPath(); g.moveTo(u * w, h * 0.06); g.lineTo(u * w, h * 0.94); g.stroke(); }
    for (const [u, t] of L.heads) say(g, q, t, u * w, h * 0.08, h * 0.1, th);
    for (const u of L.windows) windowFrame(g, u * w, L.wy * h, L.ww * w, L.wh * h);
    for (const u of L.knobs) knobRing(g, u * w, L.ky * h, h * 0.17, null, th, q);
    if (L.wheel) { g.fillStyle = "#101214"; rr(g, L.wheel * w - w * 0.018, L.ky * h - h * 0.2, w * 0.036, h * 0.4, 4); g.fill(); for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? "#3A3F45" : "#22262A"; g.fillRect(L.wheel * w - w * 0.014, L.ky * h - h * 0.18 + i * h * 0.052, w * 0.028, h * 0.04); } }
    const bw = styleOf(th) === "airbus" ? w * 0.05 : w * 0.042, bh = h * 0.2;
    for (const [u, v, t, on] of L.buttons) button(g, q, u * w, v * h, bw, bh, th, t, !!on, styleOf(th));
  },
  efisReal(g, q, w, h, th, r, s) {
    const E = EFIS[styleOf(th)];
    faceOf(g, w, h, th, -0.02);
    if (E.window) windowFrame(g, E.window[0] * w, E.window[1] * h, E.window[2] * w, E.window[3] * h);
    E.knobs.forEach((u, i) => knobRing(g, u * w, E.ky * h, h * 0.15, E.rings[i], th, q));
    for (const [u, v, t, on] of E.buttons) button(g, q, u * w, v * h, w * 0.085, h * 0.18, th, t, !!on, styleOf(th));
  },
  // the overhead: the systems' panels where they sit, each with its title and its controls (the texture's top is aft)
  overheadReal(g, q, w, h, th, r, s) {
    g.fillStyle = th.panel; g.fillRect(0, 0, w, h);
    const airbus = styleOf(th) === "airbus";
    // [title, x, y, w, h, kind] in shares of the panel, aft at the top
    const M = airbus ? [
      ["FIRE", 0.3, 0.0, 0.4, 0.12, "fire"],
      ["ADIRS", 0.0, 0.0, 0.29, 0.2, "adirs"], ["FLT CTL", 0.0, 0.21, 0.29, 0.1, "pb"], ["EVAC", 0.0, 0.32, 0.29, 0.08, "pb"], ["EMER ELEC PWR", 0.0, 0.41, 0.29, 0.1, "pb"],
      ["GPWS", 0.0, 0.52, 0.29, 0.08, "pb"], ["RCDR", 0.0, 0.61, 0.29, 0.07, "pb"], ["OXYGEN", 0.0, 0.69, 0.29, 0.08, "pb"], ["CALLS", 0.0, 0.78, 0.29, 0.07, "pb"], ["WIPER", 0.0, 0.86, 0.29, 0.14, "knob"],
      ["HYD", 0.3, 0.13, 0.4, 0.12, "pb"], ["FUEL", 0.3, 0.26, 0.4, 0.15, "pb"], ["ELEC", 0.3, 0.42, 0.4, 0.15, "pb"], ["AIR COND", 0.3, 0.58, 0.4, 0.12, "pb"],
      ["ANTI ICE", 0.3, 0.71, 0.13, 0.08, "pb"], ["CABIN PRESS", 0.44, 0.71, 0.26, 0.08, "pb"], ["EXT LT", 0.3, 0.8, 0.4, 0.09, "tog"], ["APU", 0.3, 0.9, 0.13, 0.1, "pb"], ["SIGNS", 0.44, 0.9, 0.12, 0.1, "tog"], ["INT LT", 0.57, 0.9, 0.13, 0.1, "knob"],
      ["CARGO SMOKE", 0.71, 0.0, 0.29, 0.12, "pb"], ["VENTILATION", 0.71, 0.13, 0.29, 0.12, "pb"], ["ENG", 0.71, 0.26, 0.29, 0.12, "pb"], ["CARGO HEAT", 0.71, 0.39, 0.29, 0.12, "knob"],
      ["MAINTENANCE", 0.71, 0.52, 0.29, 0.14, "pb"], ["RAIN RPLNT", 0.71, 0.67, 0.29, 0.1, "pb"], ["WIPER", 0.71, 0.78, 0.29, 0.22, "knob"],
    ] : [
      ["IRS", 0.0, 0.0, 0.25, 0.16, "adirs"], ["FLT CONTROL", 0.0, 0.17, 0.25, 0.22, "tog"], ["NAVIGATION / DISPLAYS", 0.0, 0.4, 0.25, 0.12, "tog"], ["FUEL", 0.0, 0.53, 0.25, 0.22, "ann"],
      ["ELECTRICAL", 0.26, 0.0, 0.25, 0.3, "elec"], ["APU", 0.26, 0.31, 0.25, 0.1, "tog"], ["ENGINE START", 0.26, 0.42, 0.25, 0.12, "knob"],
      ["ANTI-ICE", 0.52, 0.0, 0.22, 0.18, "ann"], ["HYD PUMPS", 0.52, 0.19, 0.22, 0.12, "tog"], ["DOORS", 0.52, 0.32, 0.22, 0.1, "ann"], ["CVR", 0.52, 0.43, 0.22, 0.08, "ann"],
      ["AIR CONDITIONING", 0.75, 0.0, 0.25, 0.22, "gauge"], ["BLEED", 0.75, 0.23, 0.25, 0.14, "tog"], ["PRESSURIZATION", 0.75, 0.38, 0.25, 0.18, "knob"],
      ["LANDING LIGHTS", 0.0, 0.8, 0.5, 0.1, "tog"], ["LOGO  POSITION  ANTI COLLISION  WING  WHEEL WELL", 0.0, 0.91, 0.5, 0.09, "tog"],
      ["ENGINE START  IGNITION", 0.51, 0.62, 0.49, 0.14, "knob"], ["SIGNS", 0.51, 0.77, 0.24, 0.1, "tog"], ["ATTEND  GRD CALL", 0.76, 0.77, 0.24, 0.1, "pb"], ["WIPERS", 0.51, 0.88, 0.49, 0.12, "knob"],
    ];
    const pad = 4;
    for (const [title, x0, y0, mw, mh, kind] of M) {
      const x = x0 * w + pad, y = y0 * h + pad, ww = mw * w - pad * 2, hh = mh * h - pad * 2;
      g.fillStyle = shade(th.panel, (r() - 0.5) * 0.05); g.fillRect(x, y, ww, hh);
      g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 2; g.strokeRect(x, y, ww, hh);
      // (Airbus: the white lines framing each system's group; Boeing: screws in the corners)
      if (airbus) { g.strokeStyle = th.legend; g.lineWidth = 1.2; g.strokeRect(x + 3, y + 12, ww - 6, hh - 15); if (q) { q.strokeStyle = th.glowLegend; q.lineWidth = 1.2; q.strokeRect(x + 3, y + 12, ww - 6, hh - 15); } }
      else { g.fillStyle = "#9097A0"; for (const [sx, sy] of [[5, 5], [ww - 5, 5], [5, hh - 5], [ww - 5, hh - 5]]) { g.beginPath(); g.arc(x + sx, y + sy, 2, 0, Math.PI * 2); g.fill(); } }
      say(g, q, title, x + ww / 2, y + 7, 9.5, th);
      // (the controls in rows under the title)
      const rows = Math.max(1, Math.floor((hh - 18) / 34)), cols = Math.max(2, Math.floor(ww / 34));
      if (kind === "fire") {
        for (let i = 0; i < 3; i++) { const cx = x + ww * (0.2 + i * 0.3); g.fillStyle = "#7A1313"; rr(g, cx - 22, y + 22, 44, hh - 30, 5); g.fill(); g.fillStyle = "#C21E1E"; rr(g, cx - 18, y + 26, 36, 18, 3); g.fill(); say(g, q, ["ENG 1", "APU", "ENG 2"][i], cx, y + 35, 9, th); }
        continue;
      }
      if (kind === "elec" || kind === "gauge") {
        for (let i = 0; i < 2; i++) { const cx = x + ww * (0.3 + i * 0.4), cy = y + 20 + (hh - 20) * 0.35, rad = Math.min(ww * 0.15, (hh - 20) * 0.28); g.fillStyle = "#0B0C0D"; g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill(); g.strokeStyle = "#E3E6E9"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + rad * 0.6, cy - rad * 0.5); g.stroke(); }
      }
      for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) {
        if ((kind === "elec" || kind === "gauge") && a === 0) continue;
        const cx = x + (ww / cols) * (b + 0.5), cy = y + 22 + ((hh - 22) / rows) * (a + 0.5);
        if (kind === "pb" || kind === "adirs") {
          const sz = 18; g.fillStyle = "#202428"; rr(g, cx - sz / 2, cy - sz / 2, sz, sz, 2); g.fill(); g.strokeStyle = "rgba(255,255,255,0.15)"; g.lineWidth = 1; g.stroke();
          const lit = r(); if (lit < 0.1) { g.fillStyle = "#E8EEF4"; g.fillRect(cx - 6, cy + 2, 12, 3); if (q) { q.fillStyle = "#DDE6F0"; q.fillRect(cx - 6, cy + 2, 12, 3); } }
          else if (lit < 0.14) { g.fillStyle = "#FFAE00"; g.fillRect(cx - 6, cy - 5, 12, 3); if (q) { q.fillStyle = "#FFA000"; q.fillRect(cx - 6, cy - 5, 12, 3); } }
          g.fillStyle = th.legend; g.fillRect(cx - 7, cy - sz / 2 - 5, 14, 1.6);
        } else if (kind === "tog") {
          g.fillStyle = "#16181B"; g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#D9DCDF"; rr(g, cx - 2.5, cy - 13, 5, 13, 2.5); g.fill();
          g.fillStyle = th.legend; g.fillRect(cx - 7, cy + 9, 14, 1.6);
        } else if (kind === "ann") {
          const on = r() < 0.15; g.fillStyle = "#0E1012"; g.fillRect(cx - 12, cy - 6, 24, 12);
          g.fillStyle = on ? "#4C9BFF" : "rgba(255,255,255,0.08)"; g.fillRect(cx - 9, cy - 2, 18, 4); if (on && q) { q.fillStyle = "#4C9BFF"; q.fillRect(cx - 10, cy - 3, 20, 6); }
        } else {
          g.fillStyle = "#121417"; g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
          const m = g.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, 9); m.addColorStop(0, "#8D949B"); m.addColorStop(1, "#2B3035");
          g.fillStyle = m; g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill();
          g.strokeStyle = "#F0F0F0"; g.lineWidth = 1.6; const ang = (r() - 0.5) * 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(ang) * 7, cy - Math.cos(ang) * 7); g.stroke();
        }
      }
    }
  },
  // the levers' gate plate: the detents' marks and names along the arc
  thrGate(g, q, w, h, th, r, s) {
    g.fillStyle = shade(th.panel, -0.25); g.fillRect(0, 0, w, h);
    const marks = [["REV", 0.08], ["IDLE", 0.3], ["CL", 0.55], ["FLX\nMCT", 0.76], ["TOGA", 0.93]];
    g.strokeStyle = th.legend; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w * 0.04, h * 0.72); g.lineTo(w * 0.96, h * 0.72); g.stroke();
    for (const [t, u] of marks) { g.beginPath(); g.moveTo(u * w, h * 0.6); g.lineTo(u * w, h * 0.84); g.stroke(); say(g, q, t, u * w, h * 0.32, h * 0.2, th); }
  },
  // the engine masters' panel: ENG 1 and ENG 2 with ON and OFF, the mode's positions round its knob
  engMaster(g, q, w, h, th, r, s) {
    g.fillStyle = shade(th.panel, -0.1); g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
    for (const [u, t] of [[0.29, "ENG 2"], [0.71, "ENG 1"]]) { say(g, q, t, u * w, h * 0.12, h * 0.1, th); say(g, q, "ON", u * w, h * 0.3, h * 0.085, th); say(g, q, "OFF", u * w, h * 0.86, h * 0.085, th); }
    say(g, q, "MODE", w * 0.5, h * 0.12, h * 0.09, th);
    for (const [t, a] of [["CRANK", -60], ["NORM", 0], ["IGN\nSTART", 60]]) say(g, q, t, w * 0.5 + Math.sin(a * R) * h * 0.28, h * 0.55 - Math.cos(a * R) * h * 0.24, h * 0.07, th);
  },
  // the flaps' gate: its positions
  flapGate(g, q, w, h, th, r, s) {
    g.fillStyle = shade(th.panel, -0.2); g.fillRect(0, 0, w, h);
    g.fillStyle = "#0E1012"; g.fillRect(w * 0.44, h * 0.08, w * 0.12, h * 0.84);
    say(g, q, "FLAPS", w * 0.5, h * 0.05, h * 0.07, th);
    ["0", "1", "2", "3", "FULL"].forEach((t, i) => say(g, q, t, w * 0.25, h * (0.15 + i * 0.18), h * 0.09, th));
  },
  // the main panel round the screens: plain sub-panels, a recess round each screen, and the controls that are there
  // on the real one, labelled (the screens' places in th.panelRects: [u, v, w, h] shares of the panel)
  mainReal(g, q, w, h, th, r, s) {
    g.fillStyle = th.panel; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},0.02)`; g.fillRect(r() * w, r() * h, 2, 2); }
    const rects = th.panelRects || [], airbus = styleOf(th) === "airbus";
    // (the recess and seam round each screen)
    for (const [u, v, rw, rh] of rects) {
      g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 3; g.strokeRect((u - rw / 2) * w - 10, (v - rh / 2) * h - 10, rw * w + 20, rh * h + 20);
      g.strokeStyle = "rgba(255,255,255,0.06)"; g.lineWidth = 1; g.strokeRect((u - rw / 2) * w - 13, (v - rh / 2) * h - 13, rw * w + 26, rh * h + 26);
    }
    // (the panel's vertical seams between the pilots' panels and the middle)
    g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 2;
    for (const u of [0.32, 0.68]) { g.beginPath(); g.moveTo(u * w, 0); g.lineTo(u * w, h); g.stroke(); }
    const fs = h * 0.035;
    const knob = (x, y, label) => {
      g.fillStyle = "rgba(0,0,0,0.5)"; g.beginPath(); g.arc(x, y, fs * 1.1, 0, Math.PI * 2); g.fill();
      const m = g.createRadialGradient(x - 2, y - 2, 1, x, y, fs); m.addColorStop(0, "#8E959C"); m.addColorStop(1, "#262A2F");
      g.fillStyle = m; g.beginPath(); g.arc(x, y, fs * 0.85, 0, Math.PI * 2); g.fill();
      say(g, q, label, x, y - fs * 1.7, fs * 0.8, th);
    };
    const pb = (x, y, label, on) => button(g, q, x, y, fs * 3.2, fs * 2.2, th, label, on, airbus ? "airbus" : "boeing");
    // the outboard controls of each pilot: the screens' brightness, the loudspeaker (Airbus); the displays' source
    // selectors (Boeing)
    for (const side of [0, 1]) {
      const x = side ? w * 0.965 : w * 0.035;
      if (airbus) { knob(x, h * 0.3, "PFD"); knob(x, h * 0.5, "ND"); knob(x, h * 0.72, "LOUD\nSPKR"); }
      else { knob(x, h * 0.32, "MAIN PNL\nDUs"); knob(x, h * 0.58, "LOWER\nDU"); pb(x, h * 0.82, "FMC", false); }
    }
    // the middle: Airbus the gear's indicator, the autobrake's buttons, the chrono; Boeing the gear's lights, the
    // autobrake knob, the N1 and speed reference
    if (airbus) {
      say(g, q, "LDG GEAR", w * 0.6, h * 0.1, fs, th);
      for (const [dx, dy] of [[0, 0], [-0.025, 0.09], [0.025, 0.09]]) { g.fillStyle = "#0B0C0D"; g.fillRect(w * (0.6 + dx) - fs, h * (0.2 + dy) - fs * 0.7, fs * 2, fs * 1.4); }
      say(g, q, "AUTO/BRK", w * 0.6, h * 0.42, fs, th);
      pb(w * 0.565, h * 0.52, "LO", false); pb(w * 0.6, h * 0.52, "MED", true); pb(w * 0.635, h * 0.52, "MAX", false);
      say(g, q, "A/SKID &\nN/W STRG", w * 0.6, h * 0.68, fs * 0.85, th);
      say(g, q, "TERR ON ND", w * 0.36, h * 0.85, fs * 0.8, th); pb(w * 0.36, h * 0.93, "ON", false);
      say(g, q, "CLOCK", w * 0.6, h * 0.86, fs * 0.8, th);
      g.fillStyle = "#0B0C0D"; g.beginPath(); g.arc(w * 0.6, h * 0.94, fs * 1.4, 0, Math.PI * 2); g.fill();
    } else {
      say(g, q, "LANDING GEAR", w * 0.64, h * 0.08, fs, th);
      for (const [dx, dy] of [[0, 0], [-0.02, 0.08], [0.02, 0.08]]) { g.fillStyle = "#0E1012"; g.fillRect(w * (0.64 + dx) - fs * 0.9, h * (0.17 + dy) - fs * 0.6, fs * 1.8, fs * 1.2); }
      say(g, q, "AUTO BRAKE", w * 0.36, h * 0.7, fs * 0.9, th); knob(w * 0.36, h * 0.82, "");
      for (const [t, i] of [["OFF", 0], ["1", 1], ["2", 2], ["3", 3], ["MAX", 4], ["RTO", 5]]) say(g, q, t, w * 0.36 + Math.cos((200 + i * 28) * R) * fs * 2.2, h * 0.82 + Math.sin((200 + i * 28) * R) * fs * 2.2, fs * 0.6, th);
      say(g, q, "N1 SET", w * 0.44, h * 0.86, fs * 0.8, th); knob(w * 0.44, h * 0.94, "");
      say(g, q, "SPD REF", w * 0.52, h * 0.86, fs * 0.8, th); knob(w * 0.52, h * 0.94, "");
      pb(w * 0.64, h * 0.5, "FUEL\nFLOW", false);
      say(g, q, "ANTISKID", w * 0.64, h * 0.66, fs * 0.85, th);
    }
  },
};
