// The flight decks' panels laid out as on the real ones, for site/cockpit-paint.mjs (painted into the atlas) and
// site/cockpit-decks.mjs (the knobs, windows and levers placed on them): the glareshield's autopilot panel and the
// EFIS panels (Airbus FCU, Boeing MCP), the overhead panel's systems in their places, the main panel's controls round
// the screens. Studied from photos of the real decks for where things sit and what they are called; drawn here, the
// legends set in the map's own type. No maker's art, placard or photo is copied.

const R = Math.PI / 180;
// (FONT, rr and shade also for the displays' painter, site/cockpit-paint.mjs)
export const FONT = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';
export function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
export const shade = (hex, k) => {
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
// the systems' names over the overhead's buttons and the annunciators' legends (small; from a seat away they read as
// fine light marks, as on the real ones)
const NAMES = ["PUMP", "ENG 1", "ENG 2", "BAT 1", "BAT 2", "GEN 1", "GEN 2", "PACK 1", "PACK 2", "X FEED", "APU BLEED", "BLUE", "GREEN", "YELLOW", "WING", "PROBE", "HOT AIR", "BUS TIE", "AC ESS", "GALY", "L TK", "R TK", "CTR TK", "MODE", "PTU", "RAM AIR", "IDG 1", "SEAT BELTS", "NAV", "BEACON", "STROBE", "LAND"];
const ANN = ["LOW PRESSURE", "OVERHEAT", "VALVE OPEN", "BYPASS", "FAULT", "OFF", "DRIVE", "TRANSFER BUS", "STANDBY PWR", "PACK", "BLEED TRIP", "DUCT OVHT", "AUTO FAIL", "ON"];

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
        const name = NAMES[Math.floor(r() * NAMES.length)];
        if (kind === "pb" || kind === "adirs") {
          // (an Airbus push button: its system's name over it, backlit; on its face two lit segments, FAULT amber above,
          // OFF white or ON blue or AVAIL green below, dark unless lit)
          const sz = 20, x0 = cx - sz / 2, y0 = cy - sz / 2 + 3;
          g.fillStyle = "#0C0E10"; rr(g, x0 - 1.5, y0 - 1.5, sz + 3, sz + 3, 2.5); g.fill();
          const m = g.createLinearGradient(0, y0, 0, y0 + sz); m.addColorStop(0, "#3C4147"); m.addColorStop(1, "#202428");
          g.fillStyle = m; rr(g, x0, y0, sz, sz, 2); g.fill(); g.strokeStyle = "rgba(255,255,255,0.16)"; g.lineWidth = 0.8; g.stroke();
          g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(x0 + 2, y0 + sz / 2 - 0.5, sz - 4, 1);
          const t = r(), low = t < 0.08 ? ["OFF", "#F2F4F6"] : t < 0.15 ? ["ON", "#56AEFF"] : t < 0.18 ? ["AVAIL", "#3BE36B"] : null, fault = t > 0.97;
          const seg = (text, y, lit, c) => { for (const [cv, on] of [[g, lit], [q, lit]]) { if (!cv || (cv === q && !on)) continue; cv.font = `700 5.5px ${FONT}`; cv.textAlign = "center"; cv.textBaseline = "middle"; cv.fillStyle = on ? c : "rgba(220,226,232,0.16)"; cv.fillText(text, cx, y); } };
          seg("FAULT", y0 + sz * 0.28, fault, "#FFAE00");
          seg(low ? low[0] : r() < 0.6 ? "OFF" : "ON", y0 + sz * 0.73, !!low, low ? low[1] : "#FFF");
          say(g, q, name, cx, y0 - 4.5, 5, th);
        } else if (kind === "tog") {
          // (a Boeing toggle: its boss and bat; some under a guard, red or yellow; the legend under it)
          g.fillStyle = "#16181B"; g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#D9DCDF"; rr(g, cx - 2.5, cy - 13, 5, 13, 2.5); g.fill();
          if (r() < 0.2) { const c = r() < 0.5 ? "200,40,40" : "220,180,40"; g.fillStyle = `rgba(${c},0.38)`; rr(g, cx - 6.5, cy - 16, 13, 20, 2); g.fill(); g.strokeStyle = `rgba(${c},0.85)`; g.lineWidth = 1; g.stroke(); }
          say(g, q, name, cx, cy + 11, 4.6, th);
        } else if (kind === "ann") {
          // (an annunciator: its legend in two lines, amber or blue when lit, a ghost of it when not)
          const on = r() < 0.15, c = r() < 0.5 ? "#FFAE00" : "#56AEFF", words = ANN[Math.floor(r() * ANN.length)];
          g.fillStyle = "#0B0C0E"; g.fillRect(cx - 13, cy - 7, 26, 14);
          for (const [cv, lit] of [[g, on], [q, on]]) { if (!cv || (cv === q && !lit)) continue; cv.font = `700 4.6px ${FONT}`; cv.textAlign = "center"; cv.textBaseline = "middle"; cv.fillStyle = lit ? c : "rgba(220,226,232,0.12)"; words.split(" ").slice(0, 2).forEach((w2, i) => cv.fillText(w2, cx, cy - 2.4 + i * 4.8)); }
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
  // the glareshield's face, one strip along the lip from the captain's end to the first officer's (u), top to bottom
  // (v), its places in metres from the middle (th.glareHalf the lip's half length): a dark face with its seams and
  // screws; Airbus outboard of each EFIS panel the CHRONO and SIDE STICK PRIORITY buttons, the MASTER WARN (red) and
  // MASTER CAUT (amber) pushbuttons, the AUTO LAND light; Boeing the master caution and fire warning lights and the
  // system annunciators' six-pack. Small legends, as on the real one
  glface(g, q, w, h, th, r, s) {
    const half = th.glareHalf || 1, X = (y) => ((half - y) / (2 * half)) * w, mm = w / (2 * half * 1000);
    const base = shade(th.glare, 0.16);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    // (the face's grain and wear: fine speckle, a lighter top edge where it catches the light, scuffs low in the middle)
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.03 + r() * 0.03})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1); }
    const hi = g.createLinearGradient(0, 0, 0, h); hi.addColorStop(0, "rgba(255,255,255,0.10)"); hi.addColorStop(0.15, "rgba(255,255,255,0)"); hi.addColorStop(0.85, "rgba(0,0,0,0)"); hi.addColorStop(1, "rgba(0,0,0,0.25)");
    g.fillStyle = hi; g.fillRect(0, 0, w, h);
    const fsz = Math.max(3, 5 * mm), lit = (x, y, bw, bh, c, on, label) => {
      g.fillStyle = "#121416"; rr(g, x - bw / 2 - 2, y - bh / 2 - 2, bw + 4, bh + 4, 2); g.fill();
      const m = g.createLinearGradient(0, y - bh / 2, 0, y + bh / 2); m.addColorStop(0, "#2E3237"); m.addColorStop(1, "#1A1D21");
      g.fillStyle = m; rr(g, x - bw / 2, y - bh / 2, bw, bh, 2); g.fill();
      g.fillStyle = on ? c : shade(c, -0.72); g.fillRect(x - bw * 0.36, y - bh * 0.16, bw * 0.72, bh * 0.32);
      if (q) { q.fillStyle = on ? c : shade(c, -0.85); q.fillRect(x - bw * 0.36, y - bh * 0.16, bw * 0.72, bh * 0.32); }
      if (label) say(g, q, label, x, y - bh / 2 - fsz * 0.9, fsz, th);
    };
    for (const sd of [1, -1]) {
      // (the seams of the face's panels and their screws)
      for (const y of [0.45, 0.72, 0.95]) {
        const x = X(sd * y); g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = Math.max(1, 1.2 * mm); g.beginPath(); g.moveTo(x, h * 0.08); g.lineTo(x, h * 0.92); g.stroke();
        g.fillStyle = "rgba(190,196,202,0.35)"; for (const yy of [0.2, 0.8]) { g.beginPath(); g.arc(x + sd * 8 * mm, h * yy, 1.6 * mm, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(x - sd * 8 * mm, h * yy, 1.6 * mm, 0, Math.PI * 2); g.fill(); }
      }
      const b = 34 * mm;
      if (styleOf(th) === "airbus") {
        lit(X(sd * 0.49), h * 0.34, b * 0.9, b * 0.6, "#E8ECEF", false, "CHRONO");
        lit(X(sd * 0.49), h * 0.74, b * 0.9, b * 0.6, sd > 0 ? "#3BE36B" : "#FF2A1A", false, "SIDE STICK PRIORITY");
        lit(X(sd * 0.6), h * 0.32, b, b * 0.62, "#FF2A1A", false, "MASTER WARN");
        lit(X(sd * 0.6), h * 0.72, b, b * 0.62, "#FFAE00", false, "MASTER CAUT");
        lit(X(sd * 0.85), h * 0.5, b * 0.8, b * 0.6, "#FF2A1A", false, "AUTO LAND");
      } else {
        lit(X(sd * 0.5), h * 0.34, b, b * 0.62, "#FF2A1A", false, "FIRE WARN");
        lit(X(sd * 0.5), h * 0.74, b, b * 0.62, "#FFAE00", false, "MASTER CAUTION");
        for (let i = 0; i < 6; i++) lit(X(sd * (0.6 + (i % 3) * 0.045)), h * (i < 3 ? 0.34 : 0.72), b * 1.1, b * 0.5, "#FFAE00", false, null);
      }
    }
  },
  // the main panel round the screens, at the real panel's scale (th.panelHalf, th.panelZ: the panel's half width and
  // its top and bottom in metres; legends some 4 mm high, so from the seat they read as fine light marks, as on the
  // real one): the sub-panels and their seams and fasteners, a recess round each screen, the controls where they are
  // on the type's panel, the paint's wear (rubbed edges, lighter where hands go)
  mainReal(g, q, w, h, th, r, s) {
    const half = th.panelHalf || 1, [zT, zB, zO] = th.panelZ || [-0.36, -0.92], airbus = styleOf(th) === "airbus";
    const drop = th.panelDrop || 0, X = (y) => ((half - y) / (2 * half)) * w, Y0 = (z) => ((zT - z) / (zT - zB)) * h, Y = (z) => Y0(z - drop), mm = w / (2 * half * 1000);
    g.fillStyle = th.panel; g.fillRect(0, 0, w, h);
    // (the paint's grain, its slight unevenness from sub-panel to sub-panel, and wear)
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.015 + r() * 0.025})`; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r()); }
    const rects = th.panelRects || [];
    // (the sub-panels: vertical joints between the pilots' panels and the middle, a horizontal joint under the
    // screens; each a hair lighter or darker, its edges rubbed)
    const cols = airbus ? [0, 0.82, 0.255, 0.105, -0.105, -0.255, -0.82].map((y) => X(y)).concat([w]).sort((a, b) => a - b) : [0, X(0.83), X(0.3), X(-0.3), X(-0.83), w];
    for (let i = 0; i + 1 < cols.length; i++) {
      const x0 = cols[i], x1 = cols[i + 1];
      g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.02 + r() * 0.03})`; g.fillRect(x0, 0, x1 - x0, h);
      g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = Math.max(1, 1.6 * mm); g.strokeRect(x0 + 0.8 * mm, 0.8 * mm, x1 - x0 - 1.6 * mm, h - 1.6 * mm);
      g.strokeStyle = "rgba(255,255,255,0.08)"; g.lineWidth = Math.max(1, mm); g.strokeRect(x0 + 2.5 * mm, 2.5 * mm, x1 - x0 - 5 * mm, h - 5 * mm);
      // (the quarter-turn fasteners along the panel's edges)
      g.fillStyle = "rgba(205,210,215,0.4)";
      for (const fx of [x0 + 7 * mm, x1 - 7 * mm]) for (const fy of [7 * mm, h * 0.5, h - 7 * mm]) { g.beginPath(); g.arc(fx, fy, 2.2 * mm, 0, Math.PI * 2); g.fill(); }
    }
    // (wear: lighter rubbed patches round the controls the hands reach)
    for (let i = 0; i < 14; i++) { const x = r() * w, y = h * (0.35 + r() * 0.6), rad = (20 + r() * 50) * mm; const m = g.createRadialGradient(x, y, 0, x, y, rad); m.addColorStop(0, "rgba(255,255,255,0.05)"); m.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = m; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    // (under the outer panels, where the type has them end short: the knee recess, dark, the tables' fronts in it)
    if (zO != null) for (const sd of [1, -1]) {
      const x0 = sd > 0 ? 0 : X(-0.27), x1 = sd > 0 ? X(0.27) : w, y0 = Y0(zO);
      const m = g.createLinearGradient(0, y0, 0, h); m.addColorStop(0, "#15181B"); m.addColorStop(1, "#0C0E10");
      g.fillStyle = m; g.fillRect(x0, y0, x1 - x0, h - y0);
      g.fillStyle = "rgba(255,255,255,0.10)"; g.fillRect(x0, y0, x1 - x0, 2 * mm);
    }
    // (the recess and seam round each screen)
    for (const [u, v, rw, rh] of rects) {
      const x = (u - rw / 2) * w, y = (v - rh / 2) * h;
      g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(x - 24 * mm, y - 24 * mm, rw * w + 48 * mm, rh * h + 48 * mm);
      g.strokeStyle = "rgba(255,255,255,0.07)"; g.lineWidth = Math.max(1, mm); g.strokeRect(x - 26 * mm, y - 26 * mm, rw * w + 52 * mm, rh * h + 52 * mm);
    }
    const fs = Math.max(3, 4.2 * mm), fsT = Math.max(3.5, 5.2 * mm);
    const knob = (y, z, label, big = 1) => {
      const x = X(y), yy = Y(z), rad = 9 * mm * big;
      g.fillStyle = "rgba(0,0,0,0.55)"; g.beginPath(); g.arc(x + 1.5 * mm, yy + 2 * mm, rad * 1.15, 0, Math.PI * 2); g.fill();
      const m = g.createRadialGradient(x - rad * 0.3, yy - rad * 0.35, rad * 0.1, x, yy, rad); m.addColorStop(0, "#8A9299"); m.addColorStop(1, "#22262B");
      g.fillStyle = m; g.beginPath(); g.arc(x, yy, rad, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#E8EBEE"; g.lineWidth = Math.max(1, 1.4 * mm); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + rad * 0.6, yy - rad * 0.6); g.stroke();
      if (label) say(g, q, label, x, yy - rad - fs * 1.1, fs, th);
    };
    const pb = (y, z, label, on = false, c = "#3BE36B") => {
      const x = X(y), yy = Y(z), b = 15 * mm;
      g.fillStyle = "rgba(0,0,0,0.6)"; rr(g, x - b * 0.62, yy - b * 0.62, b * 1.24, b * 1.24, 1.5 * mm); g.fill();
      const m = g.createLinearGradient(0, yy - b / 2, 0, yy + b / 2); m.addColorStop(0, "#3A3F46"); m.addColorStop(1, "#1E2227");
      g.fillStyle = m; rr(g, x - b / 2, yy - b / 2, b, b, 1.2 * mm); g.fill();
      g.fillStyle = on ? c : "rgba(255,255,255,0.08)"; g.fillRect(x - b * 0.32, yy + b * 0.1, b * 0.64, b * 0.18);
      if (on && q) { q.fillStyle = c; q.fillRect(x - b * 0.32, yy + b * 0.1, b * 0.64, b * 0.18); }
      if (label) say(g, q, label, x, yy - b * 0.62 - fs * 0.9, fs, th);
    };
    const dial = (y, z, rad, label) => {
      const x = X(y), yy = Y(z), R0 = rad * mm;
      g.fillStyle = "#15171A"; g.beginPath(); g.arc(x, yy, R0 * 1.12, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#08090A"; g.beginPath(); g.arc(x, yy, R0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#D8DCE0"; g.lineWidth = Math.max(1, mm);
      for (let t = 0; t < 24; t++) { const a = t * 15 * R, l = t % 2 ? 0.1 : 0.2; g.beginPath(); g.moveTo(x + Math.sin(a) * R0 * 0.92, yy - Math.cos(a) * R0 * 0.92); g.lineTo(x + Math.sin(a) * R0 * (0.92 - l), yy - Math.cos(a) * R0 * (0.92 - l)); g.stroke(); }
      g.lineWidth = Math.max(1, 1.8 * mm); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + R0 * 0.5, yy - R0 * 0.55); g.stroke();
      if (q) { q.fillStyle = "rgba(230,236,240,0.22)"; q.beginPath(); q.arc(x, yy, R0 * 0.95, 0, Math.PI * 2); q.fill(); }
      if (label) say(g, q, label, x, yy - R0 * 1.12 - fs, fs, th);
    };
    const title = (y, z, t) => say(g, q, t, X(y), Y(z), fsT, th);
    if (airbus) {
      for (const sd of [1, -1]) {
        // (outboard of each flight display: the screens' brightness, the PFD/ND transfer, the loudspeaker, the
        // console and floor lights, the foot warmer)
        knob(sd * 0.94, -0.4, "PFD"); pb(sd * 0.885, -0.4, "PFD/ND XFR"); knob(sd * 0.83, -0.4, "ND");
        knob(sd * 0.94, -0.48, "LOUD SPKR"); knob(sd * 0.885, -0.48, "CONSOLE/FLOOR", 0.8); knob(sd * 0.83, -0.48, "FOOT WARMER", 0.8);
        // (the terrain on the ND button by each navigation display; the G/S mode and the GPWS buttons under it)
        pb(sd * 0.285, -0.39, "TERR ON ND"); pb(sd * 0.285, -0.47, "GPWS G/S", false, "#FFAE00");
        // (a placard and a stowage clip under each pilot's screens)
        g.fillStyle = "rgba(225,228,230,0.5)"; g.fillRect(X(sd * 0.75) - 20 * mm, Y(-0.555), 40 * mm, 12 * mm);
        g.fillStyle = "rgba(0,0,0,0.35)"; for (let i = 0; i < 3; i++) g.fillRect(X(sd * 0.75) - 16 * mm, Y(-0.555) + (3 + i * 3) * mm, 32 * mm, 0.8 * mm);
      }
      // (the middle, left of the screens: the radio magnetic indicator under the standby display)
      dial(0.17, -0.53, 30, "DDRMI");
      // (right of the engine display: the gear's indicator, the brake fans, the auto brake, the anti-skid switch)
      title(-0.19, -0.35, "LDG GEAR");
      for (const [dy, dz] of [[0, 0], [-0.03, 0.035], [0.03, 0.035]]) { const x = X(-0.19 + dy), y = Y(-0.37 - dz); g.fillStyle = "#0A0B0C"; g.fillRect(x - 9 * mm, y - 6 * mm, 18 * mm, 12 * mm); g.fillStyle = "rgba(59,227,107,0.25)"; g.beginPath(); g.moveTo(x - 6 * mm, y - 3 * mm); g.lineTo(x + 6 * mm, y - 3 * mm); g.lineTo(x, y + 4 * mm); g.closePath(); g.fill(); }
      pb(-0.27, -0.38, "BRK FAN");
      title(-0.2, -0.445, "AUTO/BRK"); pb(-0.165, -0.475, "LO"); pb(-0.2, -0.475, "MED"); pb(-0.235, -0.475, "MAX");
      knob(-0.27, -0.475, "A/SKID & N/W STRG", 0.8);
      // (right of the systems display: the brakes' triple pressure indicator and the clock)
      dial(-0.25, -0.58, 28, "BRAKES"); dial(-0.25, -0.69, 28, "CLOCK");
      pb(-0.2, -0.7, "CHR");
      title(-0.16, -0.54, "L/G");
    } else {
      // (737 and the decks in its manner: outboard the displays' source and brightness selectors and the FMC
      // light; the middle: the standby RMI under the ISFD, N1 SET and SPD REF under the upper screen, the landing gear's
      // lights over the gear lever, the auto brake's knob under it, FUEL FLOW and the anti-skid light beside)
      for (const sd of [1, -1]) { knob(sd * 0.9, -0.4, "MAIN PNL DUs"); knob(sd * 0.9, -0.48, "LOWER DU"); pb(sd * 0.84, -0.4, "FMC", false, "#FFAE00"); knob(sd * 0.84, -0.48, "BRT", 0.7); }
      dial(0.165, -0.5, 30, "RMI");
      knob(0.2, -0.57, "N1 SET"); knob(0.12, -0.57, "SPD REF");
      title(-0.165, -0.36, "LANDING GEAR");
      for (const [dy, dz] of [[0, 0], [-0.03, 0.03], [0.03, 0.03]]) { g.fillStyle = "#0E1012"; g.fillRect(X(-0.165 + dy) - 9 * mm, Y(-0.38 - dz) - 6 * mm, 18 * mm, 12 * mm); g.fillStyle = "rgba(59,227,107,0.18)"; g.fillRect(X(-0.165 + dy) - 7 * mm, Y(-0.38 - dz) - 2 * mm, 14 * mm, 4 * mm); }
      title(-0.165, -0.545, "AUTO BRAKE"); knob(-0.165, -0.575, "");
      for (const [t, i] of [["RTO", 0], ["OFF", 1], ["1", 2], ["2", 3], ["3", 4], ["MAX", 5]]) say(g, q, t, X(-0.165) + Math.cos((200 + i * 28) * R) * 20 * mm, Y(-0.575) + Math.sin((200 + i * 28) * R) * 20 * mm, fs * 0.8, th);
      pb(-0.25, -0.47, "FUEL FLOW"); pb(-0.25, -0.41, "ANTISKID INOP", false, "#FFAE00");
    }
  },
};
