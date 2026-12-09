/* ---------- phone sheets: they glide like a phone's own sheets (Bogen "tiny vienna", page "Sheets motion") ----------
   The place, vehicle and aircraft card (peek, half, full), the route planner (half, full) and the settings (open) are
   sheets at the bottom of a phone. They only ever move with translate, on the graphics card: a change of state sets
   the taller of the two heights once, slides the sheet, and takes the final height in the frame it arrives (growing:
   at once, the sheet starting that much lower). The finger moves the sheet over all its states, with some resistance
   past the tallest; letting go glides on at the finger's speed to the nearest state, or after a flick to the next one
   in its direction. Content that arrives while it is open (a flight, departures, a route's legs) slides it up instead
   of making it jump. Opening slides it in from below, closing out (the display flip waits for that, app.css). The
   sticky buttons at a card's bottom edge stay on the screen's bottom edge between half and full. Reduced motion: every
   state at once, the finger still moves the sheet while it is down */
export const SHEET_EASE = "cubic-bezier(.32, .72, 0, 1)";
export const sheetPhone = matchMedia("(max-width: 640px)");
export const sheetStill = matchMedia("(prefers-reduced-motion: reduce)");
// by distance: 260 ms for a short way, 500 ms for most of the screen
export const sheetMs = (d) => Math.round(Math.min(500, Math.max(260, 240 + 0.45 * Math.abs(d))));
// after a flick: the curve starts at 2.25 times its mean speed, so this duration starts the glide at the finger's speed
export const flickMs = (d, v) => Math.round(Math.min(500, Math.max(180, (2.25 * Math.abs(d)) / Math.max(0.05, Math.abs(v)))));
const rubber = (x, h) => (1 - 1 / ((x * 0.55) / Math.max(1, h) + 1)) * h;
const sheetY = (el) => { const m = /\S+\s+(-?[\d.]+)px/.exec(getComputedStyle(el).translate || ""); return m ? +m[1] : 0; };
export function makeSheet(el, opts = {}) {
  const { states = ["open"], close, get = () => states[0], set = () => {} } = opts;
  const headSel = opts.head || ".sheet-head", footSel = opts.foot || ".sheet-foot", scrollSel = opts.scrollers || ".sheet-body";
  const s = { el, opts, states, close, get, set, anims: [], busy: false, lastH: 0, shown: !el.hidden, v: 0, visibleH: null,
    kind: opts.kind || "base", rank: opts.rank ?? (opts.kind === "top" ? 10 : 0), fixed: !!opts.fixed, keepPeek: !!opts.keepPeek };
  // the foot (the route button, the ride row): it stays on the screen's bottom edge, as it is drawn now
  s.docks = () => [...el.querySelectorAll(footSel)].filter((d) => d.offsetParent && (d.matches(".sheet-foot") || getComputedStyle(d).position === "sticky"));
  s.k = () => el.getBoundingClientRect().height / (el.offsetHeight || 1) || 1;   // (the text size zooms the sheet)
  s.below = () => [...el.children].filter((x) => x.offsetParent && !x.matches(`${headSel}, ${footSel}`));
  s.scrolls = () => [el, ...el.querySelectorAll(scrollSel)].some((x) => x.scrollHeight > x.clientHeight + 4);
  // about to close (before its content is cleared): the height it shows now is kept for the slide out
  s.leaving = () => { if (!el.hidden && s.visibleH == null && el.offsetHeight) s.visibleH = el.offsetHeight - (s.anims.length ? sheetY(el) : parseFloat(el.style.translate?.split(" ")[1]) || 0); };
  el._sheet = s;
  // where it is now, also half-way through a glide: the glide stops there, the sheet stays put
  s.grab = () => {
    let off = s.anims.length ? sheetY(el) : parseFloat(el.style.translate?.split(" ")[1]) || 0;
    const docks = s.docks().map((d) => [d, s.anims.length ? sheetY(d) : parseFloat(d.style.translate?.split(" ")[1]) || 0]);
    for (const a of s.anims) a.cancel();
    s.anims = []; el._sheetTop = null;
    // (caught in the glide of a shorter content: its own height again, as far down as it looked)
    if (s.frozen) { const seen = el.offsetHeight - off; el.style.height = el.style.maxHeight = ""; s.frozen = false; s.busy = false; off = Math.max(0, el.offsetHeight - seen); for (const d of docks) d[1] = 0; }
    el.style.translate = off ? `0 ${off}px` : "";
    for (const [d, c] of docks) d.style.translate = c ? `0 ${c}px` : "";
    return off;
  };
  // each state's height, and how far each bottom button sits above the sheet's bottom edge in it (layouts, once)
  s.measure = () => {
    const was = s.get(), out = {}, base = el.getBoundingClientRect(), k = s.k();
    const docks = s.docks(), dc = docks.map((d) => d.style.translate);
    for (const d of docks) d.style.translate = "";
    for (const st of s.states) {
      s.set(st);
      const r = el.getBoundingClientRect();
      out[st] = { h: el.offsetHeight, d: docks.map((d) => (r.bottom - d.getBoundingClientRect().bottom) / k) };
    }
    docks.forEach((d, i) => { d.style.translate = dc[i]; });
    s.set(was);
    return { H: out, docks, bottom: base.bottom, k };
  };
  // ready to move: the tallest state's height, the sheet as far down as it looks now. Offsets per state from there
  s.begin = () => {
    if (s.locked) { s.locked = false; el.style.height = ""; }   // (moved while new content is on its way: its own height again)
    s.busy = true;
    const from = s.get(), off = s.grab();
    el._sheetTop = el.getBoundingClientRect().top;   // (the map below keeps its padding while the finger moves the sheet)
    const m = s.measure(), L = s.states[0], hL = m.H[L].h;
    const docksNow = m.docks.map((d) => parseFloat(d.style.translate?.split(" ")[1]) || 0);
    const visible = m.H[from].h - off;
    const snaps = {};
    for (const st of s.states) snaps[st] = hL - m.H[st].h;
    snaps.closed = hL + 16;
    s.set(L);
    const g = { m, L, hL, snaps, from, bottom: m.bottom - off * m.k, off: hL - visible };
    // the bottom buttons: on the screen's bottom edge between half and full (as they are in either), below half
    // they go down with the sheet. y: how far above the screen's bottom edge, c: their own shift for that
    const half = s.states.includes("half") ? "half" : null;
    g.dockC = (i, o) => {
      if (!half) return 0;
      const yF = m.H[L].d[i], yH = m.H[half].d[i], sh = snaps[half];
      const y = o <= sh ? yF + (yH - yF) * (sh > 0 ? Math.max(0, o) / sh : 1) : yH - (o - sh);
      return yF - o - y;
    };
    // (from peek the buttons were hidden: they come with the sheet. Otherwise from where they are on screen now)
    g.dock0 = m.docks.map((d, i) => (from === "peek" ? g.dockC(i, g.off) : m.H[L].d[i] - g.off - (m.H[from].d[i] - off - docksNow[i])));
    s.place(g, g.off, g.dock0);
    // (out of its title only: what was hidden under it fades in rather than appearing in one frame)
    if (from === "peek" && !sheetStill.matches && el.animate) for (const x of s.below()) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    return g;
  };
  s.place = (g, o, dk) => {
    el.style.translate = `0 ${o}px`;
    g.m.docks.forEach((d, i) => { const c = dk ? dk[i] : g.dockC(i, o); d.style.translate = c ? `0 ${c}px` : ""; });
  };
  // glide from offset o (in the tallest state's height) to a state, at the finger's speed v (px/ms, + is down)
  s.settle = (g, o, target, v = 0) => {
    if (target === "closed") { s.v = v; s.busy = false; s.leaving(); s.close(); return; }
    const end = g.snaps[target], d = end - o;
    const done = () => {
      for (const a of s.anims) a.cancel();
      s.anims = [];
      s.set(target); el.style.translate = "";
      for (const dd of g.m.docks) dd.style.translate = "";
      s.busy = false; s.lastH = el.offsetHeight;
    };
    el._sheetTop = null;
    if (sheetStill.matches || !el.animate || Math.abs(d) < 0.5) { done(); return; }
    const ms = v && Math.sign(v) === Math.sign(d) && Math.abs(v) > 0.05 ? flickMs(d, v) : sheetMs(d);
    const opt = { duration: ms, easing: SHEET_EASE, fill: "forwards" };
    s.anims = [el.animate([{ translate: `0 ${o}px` }, { translate: `0 ${end}px` }], opt)];
    g.m.docks.forEach((dd, i) => {
      const c0 = parseFloat(dd.style.translate?.split(" ")[1]) || 0, c1 = g.dockC(i, end);
      if (Math.abs(c1 - c0) > 0.5) s.anims.push(dd.animate([{ translate: `0 ${c0}px` }, { translate: `0 ${c1}px` }], opt));
    });
    // (folding to its title: what goes under it fades out on the way, the last frame hides nothing that still shows)
    if (target === "peek") for (const x of s.below()) s.anims.push(x.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], opt));
    const a = s.anims[0];
    a.onfinish = () => { if (s.anims[0] === a) done(); };
  };
  // shorter content (departures that left, the line card's stops folded away while riding): the sheet keeps its
  // height h0 for a glide down by what went, the bottom buttons on the screen's bottom edge, and takes the new height
  // in the frame it arrives
  s.shrink = (off, h0, d) => {
    el.style.maxHeight = "none"; el.style.height = h0 + "px"; s.frozen = true; s.busy = true;
    const docks = s.get() === "peek" ? [] : s.docks(), opt = { duration: sheetMs(d), easing: SHEET_EASE, fill: "forwards" };
    s.anims = [el.animate([{ translate: `0 ${off}px` }, { translate: `0 ${off + d}px` }], opt), ...docks.map((x) => x.animate([{ translate: "0 0" }, { translate: `0 ${-d}px` }], opt))];
    const a = s.anims[0];
    a.onfinish = () => {
      if (s.anims[0] !== a) return;
      for (const x of s.anims) x.cancel();
      s.anims = []; el.style.height = el.style.maxHeight = ""; el.style.translate = off ? `0 ${off}px` : ""; s.frozen = false;
      // (content that came or went during the glide: from the height it shows now, one more glide, no jump)
      s.busy = false; s.lastH = h0 - d; s.resized();
    };
  };
  // its content changed by code: taller, it slides up (the ResizeObserver below), shorter as above
  s.change = (fn) => {
    if (!sheetPhone.matches || sheetStill.matches || el.hidden || !el.animate) { fn(); return; }
    const off = s.grab(), h0 = el.offsetHeight;
    s.busy = true; fn();
    const d = h0 - el.offsetHeight;
    s.busy = false;
    if (d <= 2) { s.lastH = h0; return; }
    s.shrink(off, h0, d);
  };
  // new content is on its way (a route asked again, another time or mode): the sheet keeps the height it has and, after
  // a quarter of a second, dims what it shows (a quick answer shows nothing of this). Done: the new content stands in
  // one frame and the sheet glides once to its height (the ResizeObserver below), never down and up again
  s.loading = (on) => {
    if (on) {
      if (s.load) return;
      s.load = setTimeout(() => el.classList.add("is-loading"), 250);
      el.setAttribute("aria-busy", "true");
      if (sheetPhone.matches && !el.hidden && !s.busy && !s.dragging && !s.frozen && el.offsetHeight) { s.locked = true; el.style.height = el.offsetHeight + "px"; }
      return;
    }
    if (!s.load) return;
    clearTimeout(s.load); s.load = null;
    el.classList.remove("is-loading"); el.removeAttribute("aria-busy");
    if (s.locked) { s.locked = false; if (!s.frozen) el.style.height = ""; }
  };
  // a field in the sheet gets the keyboard: it is brought into view inside the sheet's own scrolling part (the page
  // itself never scrolls; the sheet stands on the keyboard by --kb, sheet.css)
  // (a sheet that scrolls as a whole, the route planner on a phone, is that scrolling part itself)
  s.reveal = (f) => {
    if (!sheetPhone.matches || el.hidden || !f?.matches?.("input, textarea") || !el.contains(f)) return;
    const box = f.closest(scrollSel) || (el.scrollHeight > el.clientHeight + 4 ? el : null);
    if (!box) return;
    const a = f.getBoundingClientRect(), b = box.getBoundingClientRect(), k = s.k();
    if (a.bottom > b.bottom - 8) box.scrollTop += (a.bottom - b.bottom + 8) / k; else if (a.top < b.top + 8) box.scrollTop -= (b.top + 8 - a.top) / k;
  };
  el.addEventListener("focusin", (e) => {
    const f = e.target;
    if (f.matches?.("input, textarea") && sheetPhone.matches) setTimeout(() => { if (document.activeElement === f) s.reveal(f); }, 350);
  });
  // the keyboard came, went or changed its height (app.js, "kbchange"): the sheet takes its new room at once, without
  // a glide (s.resized below), and the field with the focus stays in view
  // (s.kbMoved: for the frames of that change only, so a later change of content still glides)
  document.addEventListener("kbchange", () => {
    s.kbMoved = true;
    requestAnimationFrame(() => requestAnimationFrame(() => { s.kbMoved = false; s.reveal(document.activeElement); }));
  });
  // a change of state from code or a tap
  s.go = (target) => {
    if (target === "closed") { s.leaving(); s.close(); return; }
    if (!sheetPhone.matches || el.hidden || sheetStill.matches) { s.grab(); s.set(target); return; }
    const g = s.begin();
    s.settle(g, g.off, target);
  };
  // opened and closed (the hidden attribute, set by whatever opens or closes it): slides in from below, out down
  new MutationObserver(() => {
    const shown = !el.hidden, keep = s.visibleH;
    s.visibleH = null;
    if (shown === s.shown) return;
    s.shown = shown;
    track(s, shown);
    if (shown) {
      if (s.load) s.loading(false);
      for (const a of s.anims) a.cancel();
      s.anims = []; s.busy = false; el.style.translate = el.style.height = el.style.maxHeight = ""; el._sheetTop = null; s.frozen = false; s.locked = false;
      for (const d of s.docks()) d.style.translate = "";
      s.lastH = el.offsetHeight;
      if (!sheetPhone.matches || sheetStill.matches || !el.animate) return;
      const h = s.lastH + 16;
      const a = el.animate([{ translate: `0 ${h}px` }, { translate: "0 0" }], { duration: sheetMs(h), easing: SHEET_EASE });
      s.anims = [a];
      a.onfinish = () => { if (s.anims[0] === a) s.anims = []; };
      return;
    }
    // (still drawn for the glide out: app.css keeps it until the display flip half a second later)
    let off = s.grab();
    const v = s.v;
    s.v = 0; el._sheetTop = null; s.busy = false; s.dragging = false;
    for (const d of s.docks()) d.style.translate = "";
    if (!sheetPhone.matches || sheetStill.matches || !el.animate || getComputedStyle(el).display === "none") { el.style.translate = ""; return; }
    // (its content was cleared as it closed: it keeps the height it showed, and slides down from where it was)
    if (keep > 0) { el.style.maxHeight = "none"; el.style.height = keep + "px"; off = 0; el.style.translate = ""; }
    const end = el.offsetHeight + 16, d = end - off;
    if (d <= 0) return;
    const a = el.animate([{ translate: `0 ${off}px` }, { translate: `0 ${end}px` }], { duration: v > 0.05 ? flickMs(d, v) : sheetMs(d), easing: SHEET_EASE, fill: "forwards" });
    s.anims = [a];
    a.onfinish = () => { if (s.anims[0] === a) { el.style.translate = `0 ${end}px`; a.cancel(); s.anims = []; } };
  }).observe(el, { attributes: true, attributeFilter: ["hidden"] });
  // content that came in while open: the sheet slides up by what was added (and the buttons stay on the bottom edge);
  // content that went: it glides down by that (s.shrink)
  s.resized = () => {
    const h = el.offsetHeight, dh = h - s.lastH;
    // (the keyboard: the sheet stands on it at once, at its new height; a glide would put its foot under the keyboard
    // for a moment, or its head above the screen)
    if (s.kbMoved) { if (!s.busy && !s.dragging) { if (s.anims.length || el.style.translate) s.grab(); el.style.translate = ""; s.lastH = h; } return; }
    if (s.fixed || el.hidden || !h || s.busy || s.dragging || !sheetPhone.matches || sheetStill.matches || !el.animate || Math.abs(dh) <= 2 || !s.lastH) { if (!s.busy && !s.dragging) s.lastH = h; return; }
    if (dh < 0) { const h0 = s.lastH, off = s.grab(); s.shrink(off, h0, -dh); return; }
    s.lastH = h;
    const off = s.grab() + dh, docks = s.get() === "peek" ? [] : s.docks();
    const opt = { duration: sheetMs(dh), easing: SHEET_EASE };
    s.anims = [el.animate([{ translate: `0 ${off}px` }, { translate: "0 0" }], opt), ...docks.map((d) => d.animate([{ translate: `0 ${-dh}px` }, { translate: "0 0" }], opt))];
    el.style.translate = "";
    for (const d of docks) d.style.translate = "";
    const a = s.anims[0];
    a.onfinish = () => { if (s.anims[0] === a) s.anims = []; };
  };
  new ResizeObserver(s.resized).observe(el);
  // the finger: from anywhere but a text field, once the content is at its top. Touch events for fingers (only they
  // let a page take a move away from the content's own scrolling at its first step); a mouse or a pen moves the sheet
  // by its grip and head with pointer events (touch-action: none there, sheet.css)
  let y0 = null, x0 = 0, g = null, samples = [], mine = false;
  const start = (x, y, target, many) => {
    const inner = target.closest?.(scrollSel);
    g = null;
    if (!sheetPhone.matches || many || target.closest?.("input, textarea, select") || el.scrollTop > 0 || inner?.scrollTop > 0) { y0 = null; return false; }
    y0 = y; x0 = x; samples = []; mine = false;
    return true;
  };
  const move = (x, y, t, e) => {
    if (y0 === null) return;
    const d = y - y0;
    if (!g) {
      const dx = Math.abs(x - x0);
      if (dx > Math.abs(d) && dx > 4) { y0 = null; return; }
      // decided on the first move up or down (Safari lets a page keep its content from scrolling only then): a finger
      // going up grows the sheet while it has a taller state (its content does not scroll away under the finger); at
      // its tallest the content scrolls as usual, or the sheet stretches a little. Down it is the sheet's anyway
      if (d < 0 && !mine) {
        const st = s.get(), scrolls = s.scrolls(), grows = st !== s.states[0] && (st === "peek" || scrolls);
        if (!grows && scrolls) { y0 = null; return; }
      }
      if (d) mine = true;
      if (e.cancelable) e.preventDefault();
      if (Math.abs(d) < 8) return;
      s.dragging = true; el.classList.add("sheet-moving");
      g = s.begin(); g.y0 = y0; g.base = g.off;   // (from where the finger went down: the sheet stays under it)
    }
    if (e.cancelable) e.preventDefault();
    // (pulled past its tallest state it gives a little, at most 28 px, as a phone's own sheets do: before it could follow
    // the finger by up to its own height and come loose from the bottom of the screen)
    const raw = g.base + (y - g.y0) / g.m.k, o = raw < 0 ? -rubber(-raw, Math.min(g.hL, 28)) : raw;
    g.o = o;
    s.place(g, o);
    samples.push([t, o]);   // (t: when the finger was there, not when the page got to it)
    while (samples.length > 2 && t - samples[0][0] > 100) samples.shift();
  };
  el.addEventListener("touchstart", (e) => { start(e.touches[0].clientX, e.touches[0].clientY, e.target, e.touches.length > 1); }, { passive: true });
  el.addEventListener("touchmove", (e) => move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp || performance.now(), e), { passive: false });
  const end = () => {
    if (y0 === null) return;
    y0 = null;
    if (!g) return;
    const gg = g; g = null; s.dragging = false; el.classList.remove("sheet-moving");
    const o = gg.o ?? gg.off, [ta, oa] = samples[0] || [0, o], [tb, ob] = samples.at(-1) || [0, o];
    const v = tb - ta > 8 ? (ob - oa) / (tb - ta) : 0;
    // a flick (faster than 0.45 px/ms on the screen): the next state in its direction; otherwise the nearest
    // (two states of the same height, a short card's half and full: the smaller one)
    const order = [...s.states, "closed"].filter((st, i, a) => !a.slice(i + 1).some((b) => Math.abs(gg.snaps[b] - gg.snaps[st]) < 1)).sort((a, b) => gg.snaps[a] - gg.snaps[b]);
    // (where it would come to rest on its own, 100 ms of the finger's speed further, as a phone's sheet projects it)
    const p = o + v * 100, near = (list) => list.reduce((a, b) => (Math.abs(gg.snaps[b] - p) < Math.abs(gg.snaps[a] - p) ? b : a));
    let target = near(order);
    if (Math.abs(v * gg.m.k) > 0.45) {
      // a flick: the next state from where the finger began; carried more than 24 px past that one already, the
      // nearest to its projection beyond it (never back against the flick)
      const at = gg.snaps[gg.from], ahead = order.filter((st) => (v > 0 ? gg.snaps[st] > at + 1 : gg.snaps[st] < at - 1));
      const next = v > 0 ? ahead[0] : ahead.at(-1);
      target = !next ? (v > 0 ? order.at(-1) : order[0]) : (v > 0 ? o - gg.snaps[next] > 24 : gg.snaps[next] - o > 24) ? near(ahead) : next;
    }
    // a sheet whose peek keeps an active route on the map never skips straight from full/half to closed on one downward swipe
    if (s.keepPeek && gg.from !== "peek" && target === "closed" && order.includes("peek")) target = "peek";
    if (window.__tv) window.__sheetLast = { v, k: gg.m.k, o, target, snaps: gg.snaps };   // (?test: what the last release did)
    s.settle(gg, o, target, v);
  };
  el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
  // a mouse or a pen: by the grip and the head (not from a button, a link or a field in it)
  const onHead = (e) => (e.target === el || e.target.closest?.(headSel)) && !e.target.closest?.("button, a, input, textarea, select, [role=button]");
  let pid = null, desk = null;
  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" || e.button || !onHead(e)) return;
    if (sheetPhone.matches) { if (start(e.clientX, e.clientY, e.target, false)) pid = e.pointerId; return; }
    // a computer: the panel floats, its head moves it about the window (opts.drag); it stays where it is put until it closes
    if (!opts.drag) return;
    const r = el.getBoundingClientRect(), [bx, by] = (el.style.translate || "0 0").split(" ").map((v) => parseFloat(v) || 0);
    desk = { x: e.clientX, y: e.clientY, bx, by: by || 0, r, on: false }; pid = e.pointerId;
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== pid) return;
    if (!desk) { move(e.clientX, e.clientY, e.timeStamp || performance.now(), e); if (g && !el.hasPointerCapture?.(pid)) el.setPointerCapture?.(pid); return; }
    const dx = e.clientX - desk.x, dy = e.clientY - desk.y;
    if (!desk.on) {
      if (Math.hypot(dx, dy) < 5) return;
      desk.on = true; el.classList.add("sheet-dragging"); el.setPointerCapture?.(pid); getSelection()?.removeAllRanges();
    }
    // (kept inside the window: its head stays in reach on every side)
    const k = s.k(), r = desk.r, m = 8;
    const cx = Math.max(m - r.left, Math.min(innerWidth - m - r.right, dx)), cy = Math.max(m - r.top, Math.min(innerHeight - m - r.top - 48, dy));
    el.style.translate = `${Math.round(desk.bx + cx / k)}px ${Math.round(desk.by + cy / k)}px`;
    opts.moved?.();
  });
  const up = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (desk) { const was = desk.on; desk = null; if (was) requestAnimationFrame(() => el.classList.remove("sheet-dragging")); return; }
    end();
  };
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  // (another window size: a panel that was moved goes back to its own place)
  if (opts.drag) addEventListener("resize", () => { if (!sheetPhone.matches && !s.anims.length && !s.busy && /px/.test(el.style.translate)) el.style.translate = ""; });
  register(s);
  return s;
}

/* ---------- which sheets are open: the one on top, Esc, the back gesture, a tap outside (docs/sheets.md) ----------
   Every sheet is known here from makeSheet on. A sheet is "base" (beside the map: a card, the planner, the settings,
   a list) or "top" (over everything, with a scrim on a phone: a question, the report, the share menu). The one on top
   is the highest rank, then the one opened last. Esc and the back gesture close that one; a tap outside closes it
   when it asks for that (opts.outside). A top sheet takes the focus, keeps Tab inside and gives the focus back to the
   button that opened it (opts.opener) */
const ALL = [], OPEN = [];
let seq = 0, scrim = null;
const above = (a, b) => a.rank - b.rank || a.at - b.at;
// (drawn right now: a sheet the page hides another way, the planner while navigating or under a card on a phone, is
// open but not there to be closed by a key, the back step or a tap)
const drawn = (x) => x.el.getClientRects().length > 0;
const topOf = (f = () => true) => OPEN.filter((x) => drawn(x) && f(x)).sort(above).at(-1);
export const sheets = { all: ALL, open: OPEN, top: topOf };
if (new URLSearchParams(location.search).has("test")) window.__sheets = sheets;
function register(s) {
  ALL.push(s);
  // closed by the person (why: "esc", "back", "outside", "x"): as its own close does it, the focus back to its button
  s.dismiss = (why) => {
    const to = s.opts.opener?.();
    s.leaving(); s.close?.(why);
    if (to && s.el.hidden && why !== "outside" && document.contains(to)) to.focus({ preventScroll: true });
  };
  if (s.kind === "top") s.el.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || s.el.getAttribute("aria-modal") !== "true") return;   // (kept inside only where it is modal: on a phone)
    const f = [...s.el.querySelectorAll('a[href], button, input, textarea, select, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f.at(-1), at = document.activeElement;
    if (e.shiftKey && (at === first || !s.el.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !s.el.contains(at))) { e.preventDefault(); first.focus(); }
  });
  // a sheet built for one question and thrown away after it: no longer one of the page's sheets
  // (a sheet with an address that shows another page now: the address follows, in the same step)
  s.readdress = () => { if (OPEN.includes(s)) syncBack(); };
  s.forget = () => { const i = ALL.indexOf(s); if (i >= 0) ALL.splice(i, 1); if (OPEN.includes(s)) track(s, false); };
  if (!s.el.hidden) track(s, true);
}
function track(s, on) {
  const i = OPEN.indexOf(s);
  if (i >= 0) OPEN.splice(i, 1);
  if (on) { s.at = ++seq; OPEN.push(s); }
  const btn = s.opts.opener?.();
  if (btn?.hasAttribute?.("aria-expanded")) btn.setAttribute("aria-expanded", String(on));
  if (s.kind === "top") {
    // (on a phone nothing else can be reached while it is open: the scrim lies right under it; opts.scrim false: the
    // sheet brings its own)
    scrim ??= Object.assign(document.createElement("div"), { className: "sheet-scrim" });
    const dims = (x) => x.kind === "top" && x.opts.scrim !== false, tops = OPEN.filter(dims).sort(above);
    if (tops.length) { const el = tops.at(-1).el; if (scrim.nextSibling !== el) el.before(scrim); scrim.style.zIndex = getComputedStyle(el).zIndex; requestAnimationFrame(() => scrim.classList.toggle("is-on", OPEN.some(dims))); }
    else scrim.classList.remove("is-on");
    if (on) {
      s.el.setAttribute("aria-modal", String(sheetPhone.matches));
      queueMicrotask(() => { if (!s.el.hidden && !s.el.contains(document.activeElement)) (s.el.querySelector("[autofocus], button:not([data-sheet-x]), a[href], input, textarea") || s.el).focus({ preventScroll: true }); });
    }
  }
  syncBack();
  document.dispatchEvent(new CustomEvent("sheetchange", { detail: { sheet: s, open: on } }));
}
// Esc (registered before the page's own key handlers: a sheet on top keeps the key to itself; a field's own Esc, a
// list of suggestions closing, stops the key before it gets here)
addEventListener("keydown", (e) => {
  // (a question asked in the browser's own dialog has the key to itself)
  if (e.key !== "Escape" || e.defaultPrevented || e.target?.closest?.("dialog[open]")) return;
  const s = topOf((x) => x.opts.esc !== false);
  if (!s) return;
  if (s.kind === "top") e.stopImmediatePropagation();
  e.sheetHandled = true;   // (for the page's own Esc handlers after this one: the key closed a sheet)
  s.dismiss("esc");
});
// a tap outside: on the scrim, the map, anything that is not the sheet, its button or a sheet above it
document.addEventListener("pointerdown", (e) => {
  const s = topOf((x) => x.opts.outside), t = e.target;
  if (!s || !t?.closest || s.el.contains(t) || s.opts.opener?.()?.contains(t) || t.closest("[data-sheet-keep]")) return;
  if (OPEN.some((x) => x !== s && above(x, s) > 0 && (x.el.contains(t) || x.opts.opener?.()?.contains(t)))) return;
  s.dismiss("outside");
}, true);
// the back gesture and the browser's back button: one step of the browser's history stands for "a sheet is open".
// Back closes the one on top (and stays on the page while another is open); closed another way, the step is taken
// back. The address (the map's place and the route live in its #part and change while a sheet is open) stays as it is
const MARK = "tvSheet", backs = (x) => x.opts.back !== false;
let stepping = false, href = location.href, hushHash = false;
const marked = () => { try { return !!history.state?.[MARK]; } catch { return false; } };
const replace = history.replaceState.bind(history);
// A sheet with an address of its own (opts.address(): a path such as "/impressum", or null): while it is open, the
// address shows that path in place of the map's, so it can be copied and shared, and its step in the history carries
// it. The ?query and the #part stay the map's: the page keeps reading and writing them (the map's place, the route).
// href is always the map's own address; what the page writes while such a sheet is open goes there, and the bar shows
// it with the sheet's path. sheets.mapPath() is the map's path for whatever builds a link from it
let shown = null;
const withPath = (url, path) => { const u = new URL(url); u.pathname = path; return u.href; };
const wantPath = () => OPEN.filter((x) => x.opts.address).sort(above).at(-1)?.opts.address() || null;
history.replaceState = (st, t, url) => {
  if (!shown) { replace(st, t, url); href = location.href; return; }
  const u = new URL(url ?? location.href, location.href), m = new URL(href);
  // (a path of the page's own goes to the map's address; a write relative to the bar keeps the map's path)
  if (u.pathname !== shown) m.pathname = u.pathname;
  m.search = u.search; m.hash = u.hash;
  href = m.href;
  replace(st, t, withPath(href, shown));
};
sheets.mapPath = () => new URL(href).pathname;
function showAddress(want) {
  if (want === shown) return;
  shown = want;
  const st = history.state && typeof history.state === "object" ? history.state : {};
  try { replace(want && st[MARK] ? { ...st, tvPath: 1 } : history.state, "", want ? withPath(href, want) : href); } catch {}
}
function keepAddress() {
  if (location.href === href) return;
  // (the step back also went back to the address of when the sheet opened: the newer one again, without the page
  // reading it as a new link)
  if (new URL(href).hash !== location.hash) { hushHash = true; setTimeout(() => { hushHash = false; }, 500); }
  try { replace(history.state, "", href); } catch {}
}
function syncBack() {
  if (stepping) return;
  const any = OPEN.some(backs), want = any ? wantPath() : null;
  if (any && !marked()) {
    const st = { ...(history.state && typeof history.state === "object" ? history.state : {}), [MARK]: 1 };
    // (marked as a step that showed a sheet's path: forward to it again later, with no sheet open, shows the map's)
    if (want) { st.tvPath = 1; shown = want; }
    try { if (want) history.pushState(st, "", withPath(href, want)); else history.pushState(st, ""); } catch {}
    return;
  }
  if (!any && marked()) setTimeout(() => { if (!stepping && !OPEN.some(backs) && marked()) { stepping = true; history.back(); } }, 0);
  showAddress(want);
}
addEventListener("popstate", () => {
  // (every step lands on an entry that shows the map's address: a sheet with an address that stays open gets a
  // step of its own again from syncBack)
  shown = null;
  if (stepping) { stepping = false; keepAddress(); syncBack(); return; }
  if (marked()) {   // (forward again: nothing opens by itself, and the address is the map's, its path as it is now)
    const m = new URL(href).pathname;
    if (history.state?.tvPath && location.pathname !== m) try { replace(history.state, "", withPath(location.href, m)); } catch {}
    href = location.href;
    return;
  }
  const s = topOf(backs);
  // (none to close, though one is open that the page hides another way: the step is put back, nothing else happens)
  if (!s) { if (OPEN.some(backs)) { keepAddress(); setTimeout(syncBack, 0); } else href = location.href; return; }
  keepAddress();
  s.dismiss("back");
  setTimeout(syncBack, 0);
});
addEventListener("hashchange", (e) => { if (hushHash) { hushHash = false; e.stopImmediatePropagation(); } else href = shown ? withPath(location.href, new URL(href).pathname) : location.href; });
