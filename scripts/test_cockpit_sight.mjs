// The cockpits' screens as the captain sees them: for every family of site/cockpit-decks.mjs, the top edge of each
// screen (its bezel included, at its middle and both corners) must show under the glareshield from the captain's eye,
// with at least 1 cm of panel above it (the glareshield's face, its lower edge, and the autopilot and EFIS panels in
// front of it are the edges that can hide it). Prints the smallest margin per family; fails if any is under 1 cm.
//   node scripts/test_cockpit_sight.mjs
const { FAMILIES } = await import(new URL("../site/cockpit-decks.mjs", import.meta.url).href);
const MIN = 0.01;
let bad = 0;
for (const [id, F] of Object.entries(FAMILIES)) {
  const P = F.panel, g = F.glare, L = g.lip, t = Math.tan((P.tilt * Math.PI) / 180);
  // (the lip's x and z at a distance from the middle, between its points)
  const lipAt = (y) => {
    const a = Math.abs(y);
    for (let i = 0; i + 1 < L.length; i++) if (a >= L[i][0] && a <= L[i + 1][0]) { const k = (a - L[i][0]) / (L[i + 1][0] - L[i][0] || 1); return [L[i][1] + (L[i + 1][1] - L[i][1]) * k, L[i][2] + (L[i + 1][2] - L[i][2]) * k]; }
    const e = L[L.length - 1]; return [e[1], e[2]];
  };
  // (what can hide a line of sight at that y: [x of the edge, z of its lower side])
  const edges = (y) => {
    const [lx, lz] = lipAt(y), r = [[lx + 0.03, lz - g.h - 0.012]];
    if (g.ap) {
      const zc = L[0][2] - g.h / 2 - 0.004, ax = L[0][1] - 0.006 - g.ap.d;
      if (Math.abs(y) <= g.ap.w / 2) r.push([ax, zc - g.ap.h / 2]);
      if (g.efis && Math.abs(Math.abs(y) - g.efis) <= g.efisW / 2) r.push([ax, zc - (g.ap.h * 0.95) / 2]);
    }
    return r;
  };
  let worst = Infinity, where = "";
  for (const [page, y0, z, w, h, mir] of F.displays) for (const y of mir ? [y0, -y0] : [y0]) for (const dy of [-w / 2, 0, w / 2]) {
    const yy = y + dy, zt = z + h / 2 + 0.018, xt = P.x - t * (P.zTop - zt);
    // (the line from the eye to the top edge, where it passes each edge's x)
    for (const [ox] of edges(F.eyeY + (yy - F.eyeY) * 0.85)) {
      const k = ox / xt;
      if (k <= 0 || k >= 1) continue;
      for (const [ex, ez] of edges(F.eyeY + (yy - F.eyeY) * k)) if (Math.abs(ex - ox) < 1e-9) { const m = ez - zt * k; if (m < worst) { worst = m; where = `${page} at ${y.toFixed(2)}`; } }
    }
  }
  const ok = worst >= MIN;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${id.padEnd(8)} ${(worst * 100).toFixed(1).padStart(5)} cm of panel above the screens (least: ${where})`);
}
if (bad) { console.error(`${bad} famil${bad > 1 ? "ies" : "y"} with a screen's top hidden behind the glareshield`); process.exit(1); }
