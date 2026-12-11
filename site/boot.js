// The loading screen is drawn at once; the heavy 3D map starts by itself about three seconds after the page has
// loaded (or the moment someone touches the page), so the first paint stays fast and nobody has to tap.
// The map pages are plain files, the same on every address that reaches this site, where the Worker used to answer
// by address: on the world's former address (world.nenaj.at/helsinki, or the portable app's second port) a page goes
// to the hand-over page that carries this browser's favourites and settings to maps.nenaj.at (site/move.js), and on a
// city's former own address (vienna.nenaj.at/wien) it moves on to maps.nenaj.at. Nothing else starts then (see start).
const AWAY = (() => {
  const host = location.hostname, rest = location.search + location.hash, world = document.documentElement.dataset.world;
  if (world ? location.origin === world : /^world\./.test(host))
    return "/move?von=" + encodeURIComponent(location.pathname) + (location.search ? "&" + location.search.slice(1) : "") + location.hash;
  if (/^(vienna|graz|linz|salzburg|innsbruck|klagenfurt|stpoelten|bregenz|eisenstadt|villach|wels)\.nenaj\.at$/.test(host)) return "https://maps.nenaj.at" + location.pathname + rest;
  return null;
})();
if (AWAY) location.replace(AWAY);
// apply the chosen map style before first paint so the loading screen matches the style (zero flash)
const KEPT_LOOK = (() => {
  try {
    const v = localStorage.getItem("tv-look") || "";
    return ["mini", "real", "vektor", "pergament", "aufbau", "kartentisch", "pixel"].includes(v) ? v : "";
  } catch { return ""; }
})();
if (KEPT_LOOK) document.documentElement.dataset.look = KEPT_LOOK;
// a different tip on each visit, as loading screens do
const TIPS = ["Ein Rechtsklick oder langes Drücken auf die Karte setzt Start oder Ziel.", "Tipp auf ein Symbol: Öffnungszeiten, Adresse und an Stationen die Abfahrten.",
  "Mit 3D kippst du die Stadt; zwei Finger drehen sie.", "Die Filter links landen im Link, so teilst du zum Beispiel alle Trafiken.",
  "Los startet die Navigation mit Ansagen, sobald dein Standort freigegeben ist.", "Bei Öffis wählst du Abfahrt oder Ankunft und lädst spätere Verbindungen."];
const TIPS_EN = ["Right-click or long-press the map to set a start or destination.", "Tap a blip for opening hours, the address and, at stations, the departures.",
  "3D tilts the city; two fingers turn it.", "The filters on the left go into the link, so you can share, say, every tobacconist.",
  "Go starts turn-by-turn navigation once your location is allowed.", "For transit, pick a departure or arrival time and load later connections."];
const KEPT_LANG = (() => { try { return localStorage.getItem("tv-lang") || ""; } catch { return ""; } })();
const EN = (() => { const q = new URLSearchParams(location.search).get("lang") || KEPT_LANG; if (q) return q !== "de"; return !/^de\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || "de"); })();
// (only tips for the device in hand: no right-click on a phone, no two-finger turn on a computer without touch)
const TIP = (() => {
  const mm = (q) => matchMedia(q).matches, touchOnly = !mm("(any-pointer: fine)"), touch = mm("(any-pointer: coarse)");
  const pool = TIPS.map((_, i) => i).filter((i) => !(touchOnly && i === 0) && !(!touch && i === 2));
  return pool[Math.floor(Math.random() * pool.length)];
})();
{ const t = document.getElementById("introTip"); const list = EN ? TIPS_EN : TIPS; if (t) t.textContent = (EN ? "Tip: " : "Tipp: ") + list[TIP];
  if (EN) { document.documentElement.lang = "en"; const sub = document.querySelector(".intro-sub"); if (sub && sub.textContent === "Karte") sub.textContent = "Map";
    const c = document.querySelector(".intro-city"); if (c) c.dataset.de = c.textContent; if (c && c.textContent === "Wien") c.textContent = "Vienna"; if (c && c.textContent === "Österreich") c.textContent = "Austria"; if (c && c.textContent === "Welt") c.textContent = "World"; } }
// iOS home-screen apps: the status bar is see-through (black-translucent, every page since 2026-12-09), so the map
// runs up under the clock as in the iPhone app. iOS sizes such an app short by the status bar (WebKit bugs 313800,
// 301994); app.css lays it out absolutely at the large viewport's height under data-bar="clear", which reaches the
// Re-checked after load/resize because iOS can report env(safe-area-inset-top) as 0 synchronously during initial script
// parse; an old "default"-bar home-screen app genuinely has top inset 0 (its web view starts below the status bar) and
// must NOT stretch to 100lvh (which would clip the bottom ~68 px of cards and the Route button off-screen). Not in the
// phone apps (data-app), which lay themselves out. Bogen: page PWA Statusleiste
{ const el = document.documentElement;
  if (!el.dataset.app && (navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches)) {
    const syncBar = () => {
      if (el.dataset.bar === "clear") return;
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;padding-top:env(safe-area-inset-top,0px)";
      document.body.append(probe);
      const top = parseFloat(getComputedStyle(probe).paddingTop) || 0;
      probe.remove();
      if (el.dataset.barTest || top > 0) {
        el.dataset.bar = "clear";
        // drop sea-blue theme-color in standalone clear mode so iOS 26/27 does not tint its top Liquid Glass blur teal
        for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.remove();
        requestAnimationFrame(() => dispatchEvent(new Event("resize")));
      }
    };
    syncBar();
    requestAnimationFrame(syncBar);
    addEventListener("load", syncBar, { once: true });
    addEventListener("resize", syncBar);
    window.visualViewport?.addEventListener("resize", syncBar);
    setTimeout(syncBar, 250);
    setTimeout(syncBar, 800);
  } }
// after the keyboard closes iOS can leave the whole page scrolled up: put it back
const unshift = () => { if (!(document.activeElement instanceof HTMLInputElement)) { scrollTo(0, 0); document.body.scrollTop = 0; } };
addEventListener("focusout", () => setTimeout(unshift, 60));
window.visualViewport?.addEventListener("resize", () => setTimeout(unshift, 60));
window.visualViewport?.addEventListener("scroll", () => setTimeout(unshift, 60));
// Safari: a pinch on the panels would zoom the whole page (the map handles its own pinch on its canvas)
for (const ev of ["gesturestart", "gesturechange"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
const V = "20261211200638";
const DV = "51288afd5d7c";
// any other language: the same tip and the city name once its small language file is here
if (EN && !/^en\b/i.test(new URLSearchParams(location.search).get("lang") || KEPT_LANG || (navigator.languages && navigator.languages[0]) || navigator.language || ""))
  import(`/i18n.js?v=${V}`).then((m) => {
    if (m.LANG === "de" || m.LANG === "en") return;
    document.documentElement.lang = m.LANG;
    const t = document.getElementById("introTip"); if (t) t.textContent = m.nav("Tip: ") + m.tipText(TIPS[TIP], TIPS_EN[TIP]);
    const c = document.querySelector(".intro-city"); if (c) c.textContent = m.placeName(c.dataset.de || c.textContent);
    const sub = document.querySelector(".intro-sub"); if (sub) sub.textContent = m.t("Karte");
  }).catch(() => {});
const EVENTS = ["pointerdown", "pointermove", "touchstart", "wheel", "keydown", "focusin"];
let started = false;
function start(e) {
  if (started || AWAY) return;
  started = true;
  for (const t of EVENTS) removeEventListener(t, start, true);
  const button = e?.target instanceof Element ? e.target.closest("button") : null;
  document.documentElement.dataset.map = "loading";
  // the picture of Austria that lies under the map comes first, before the map code and its tiles (not on the world map)
  if (document.documentElement.dataset.city !== "welt") {
    const ul = document.createElement("link"); ul.rel = "preload"; ul.as = "fetch"; ul.crossOrigin = "anonymous"; ul.fetchPriority = "high";
    ul.href = `/underlay/${innerWidth <= 640 ? "at-m" : "at"}.webp?v=${DV}`; document.head.append(ul);
  }
  // open the line to the map tile server now, while the map code loads
  const pc = document.createElement("link"); pc.rel = "preconnect"; pc.href = "https://tiles.openfreemap.org"; pc.crossOrigin = ""; document.head.append(pc);
  // a returning visit has everything on the device and starts in a second or two: still loading after fifteen, it hangs
  // between two versions (a deploy while the home-screen app slept), and one reload fetches the new one. Once per tab
  if (navigator.serviceWorker?.controller && !sessionStorage.getItem("tv-boot-retry"))
    setTimeout(() => {
      if (document.documentElement.dataset.map !== "loading") return;
      try { sessionStorage.setItem("tv-boot-retry", "1"); } catch {}
      location.reload();
    }, 15000);
  import(`/app.js?v=${V}`).then(() => {
    document.documentElement.dataset.map = "ready";
    // a press on a HUD button before the map existed: do it now
    if (button && e.type === "pointerdown") button.addEventListener("pointerup", () => setTimeout(() => button.click(), 0), { once: true });
    else if (button && e.type !== "focusin") setTimeout(() => button.click(), 0);
  }).catch(() => {
    // the map could not start (a browser without WebGL 2 or too old for the map's code, no network): the loading
    // screen goes and a note says so, instead of a spinner for ever. The map's own note (no WebGL) stays if it is up
    document.documentElement.dataset.map = "failed";
    document.getElementById("poster")?.remove();
    const n = document.getElementById("notice");
    if (!n || !n.hidden) return;
    const de = "Die Karte konnte nicht starten. Lade die Seite neu oder öffne sie in einem aktuellen Browser.";
    n.textContent = EN ? "The map could not start. Reload the page or open it in an up-to-date browser." : de;
    n.hidden = false;
    if (EN) import(`/i18n.js?v=${V}`).then((m) => { n.textContent = m.t(de); }).catch(() => {});
  });
}
// a returning visitor has everything on the device (the service worker answers): no reason to wait; nor inside the
// Android and iOS apps (data-app), which carry all of it
if (/map=/.test(location.hash) || new URLSearchParams(location.search).has("test") || navigator.serviceWorker?.controller || document.documentElement.dataset.app) start();
else {
  for (const t of EVENTS) addEventListener(t, start, { capture: true, passive: true });
  // by itself about three seconds after the page has loaded (touching the page starts it at once)
  const auto = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(() => start(), { timeout: 600 }) : start()), 3000);
  if (document.readyState === "complete") auto(); else addEventListener("load", auto, { once: true });
}

// keep the map on the device (sw.js): returning visits open at once, and without a network. Not inside the apps:
// their files are on the device already, and a service worker would only stand in their way
if ("serviceWorker" in navigator && !AWAY && !new URLSearchParams(location.search).has("test") && !document.documentElement.dataset.app)
  addEventListener("load", () => setTimeout(() => navigator.serviceWorker.register("/sw.js").catch(() => {}), 4000), { once: true });
