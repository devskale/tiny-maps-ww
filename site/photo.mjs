/* ---------- the photo mode: a tilt-shift picture of the map, in any look ----------
   The interface steps aside and the blips leave the map (the labels, the vehicles and the houses stay); a lens like
   Miniatur's lies over the map, its sharp band where the person drags it, its blur as strong as they set it. The
   shutter draws the map once more at twice the screen's density or more, adds a small mark and the sources of what is
   in it, and offers the picture: shared on a phone (the share sheet), saved as a file on a computer. */

const HIDE = (id) => /^(pois|favs|player|places-q|blitzer|ampeln)/.test(id);

export function openPhoto({ map, makeLens, miniLens, tr, credits, onClose }) {
  const $ = (id) => document.getElementById(id);
  const box = $("photo"), band = $("photoBand"), grip = $("photoGrip"), blur = $("photoBlur"), hint = $("photoHint");
  const shot = $("photoShot"), done = $("photoDone"), img = $("photoImg"), save = $("photoSave");
  const off = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); off.push(() => el.removeEventListener(ev, fn, o)); };

  // the lens: Miniatur's own when it is on (its settings kept to give back), else one of our own over the map
  let own = null;
  const p = miniLens || (own = makeLens(map, { id: "photo-lens", low: () => false, pixelRatio: () => map.getPixelRatio() })).p;
  const was = { ...p };
  if (own) {
    const order = map.getLayersOrder?.() || map.getStyle().layers.map((l) => l.id);
    const before = order.includes("route-casing") ? "route-casing" : map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    map.addLayer(own, before);
  }
  let focus = 0.5;
  const band0 = 0.1;
  p.force = true; p.band = band0;
  const setStrength = () => { p.strength = (Number(blur.value) / 100) * 2.2; map.triggerRepaint(); };
  setStrength();

  // the blips step aside for the picture
  const hidden = [];
  // (custom layers too, as the traffic lights: getStyle leaves those out)
  for (const id of map.getLayersOrder?.() || map.getStyle().layers.map((l) => l.id)) {
    if (HIDE(id) && (map.getLayoutProperty(id, "visibility") || "visible") === "visible") { map.setLayoutProperty(id, "visibility", "none"); hidden.push(id); }
  }

  document.body.classList.add("photo-mode");
  box.hidden = false; done.hidden = true; hint.classList.remove("gone");
  $("photoBtn")?.setAttribute("aria-expanded", "true");
  const hintT = setTimeout(() => hint.classList.add("gone"), 4500);

  // the band: dragged by its handle, or moved with the arrow keys; the map under it still moves as always
  const place = () => {
    const H = box.clientHeight;
    band.style.top = `${(1 - focus - band0) * H}px`; band.style.height = `${band0 * 2 * H}px`;
    p.focus = focus;
    grip.setAttribute("aria-valuenow", String(Math.round(focus * 100)));
    map.triggerRepaint();
  };
  place();
  let drag = null;
  on(grip, "pointerdown", (e) => { drag = { y: e.clientY, f: focus }; grip.setPointerCapture(e.pointerId); hint.classList.add("gone"); e.preventDefault(); });
  on(grip, "pointermove", (e) => {
    if (!drag) return;
    focus = Math.min(0.88, Math.max(0.12, drag.f - (e.clientY - drag.y) / box.clientHeight));
    place();
  });
  const up = () => { drag = null; };
  on(grip, "pointerup", up); on(grip, "pointercancel", up);
  on(grip, "keydown", (e) => {
    const d = e.key === "ArrowUp" ? 0.04 : e.key === "ArrowDown" ? -0.04 : 0;
    if (!d) return;
    e.preventDefault(); focus = Math.min(0.88, Math.max(0.12, focus + d)); place();
  });
  on(blur, "input", setStrength);
  on(window, "resize", place);

  let file = null, url = "";
  const canShare = (f) => !!(navigator.canShare && navigator.share && matchMedia("(pointer: coarse)").matches && navigator.canShare({ files: [f] }));
  on(shot, "click", async () => {
    if (shot.getAttribute("aria-busy") === "true") return;
    shot.setAttribute("aria-busy", "true");
    hint.textContent = tr("Foto wird gerechnet"); hint.classList.remove("gone");
    try {
      const blob = await take();
      file = new File([blob], `tiny-maps-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.jpg`, { type: "image/jpeg" });
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      img.src = url;
      $("photoSaveText").textContent = tr(canShare(file) ? "Teilen" : "Speichern");
      done.hidden = false; hint.classList.add("gone");
      save.focus({ preventScroll: true });
    } catch (err) {
      console.warn("photo", err);
      hint.textContent = tr("Das Foto ging nicht. Versuch es noch einmal.");
    } finally { shot.removeAttribute("aria-busy"); }
  });
  on(save, "click", async () => {
    if (!file) return;
    if (canShare(file)) {
      try { await navigator.share({ files: [file], title: "tiny maps" }); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  });
  // (back from the picture, by its button or Escape: the focus goes to the shutter, not lost with the hidden buttons)
  const back = () => { done.hidden = true; hint.textContent = tr("Zieh den Streifen dorthin, wo es scharf sein soll"); shot.focus({ preventScroll: true }); };
  on($("photoBack"), "click", back);

  // the picture: the map drawn once more at a higher density, copied in the frame it was drawn, then mark and sources
  async function take() {
    const pr0 = map.getPixelRatio(), cv = map.getCanvas();
    const gl = cv.getContext("webgl2"), max = Math.min(gl?.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096, 8192);
    const k = Math.max(1, Math.min(3, Math.max(2, (devicePixelRatio || 1) * 1.5), max / cv.clientWidth, max / cv.clientHeight));
    map.setPixelRatio(k);
    try {
      await new Promise((res) => { const t = setTimeout(res, 8000); map.once("idle", () => { clearTimeout(t); res(); }); map.triggerRepaint(); });
      const out = await new Promise((res) => { map.once("render", () => { const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; c.getContext("2d").drawImage(cv, 0, 0); res(c); }); map.triggerRepaint(); });
      mark(out, k);
      return await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("no picture"))), "image/jpeg", 0.92));
    } finally { map.setPixelRatio(pr0); }
  }
  function mark(c, k) {
    const g = c.getContext("2d"), pad = 10 * k;
    g.save();
    g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 3 * k; g.shadowOffsetY = 1 * k;
    g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
    g.font = `700 ${15 * k}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    g.textAlign = "right";
    g.fillText("maps.nenaj.at", c.width - pad, c.height - pad);
    g.font = `500 ${10 * k}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    g.textAlign = "left"; g.globalAlpha = 0.9;
    // (the sources: one line, or two when the picture is narrow)
    const line = credits(), room = c.width - 2 * pad - g.measureText("maps.nenaj.at").width * 1.6 - 12 * k;
    const parts = g.measureText(line).width > room ? line.split(". ") : [line];
    parts.reverse().forEach((t, i) => g.fillText(t + (i > 0 && !t.endsWith(".") ? "." : ""), pad, c.height - pad - i * 12 * k));
    g.restore();
  }

  function close() {
    clearTimeout(hintT);
    for (const f of off) f();
    if (own && map.getLayer("photo-lens")) map.removeLayer("photo-lens");
    Object.assign(p, was);
    for (const id of hidden) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible");
    document.body.classList.remove("photo-mode");
    box.hidden = true; done.hidden = true;
    if (url) URL.revokeObjectURL(url);
    hint.textContent = tr("Zieh den Streifen dorthin, wo es scharf sein soll");
    $("photoBtn")?.setAttribute("aria-expanded", "false");
    map.triggerRepaint();
    onClose?.();
  }
  on($("photoClose"), "click", close);
  on(document, "keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); if (!done.hidden) back(); else close(); } }, true);
  shot.focus({ preventScroll: true });
  return { close };
}
