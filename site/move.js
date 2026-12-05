// world.nenaj.at, the world map's former address, hands over to maps.nenaj.at, where Austria, the cities, the world
// (/welt) and the capitals are one app with one list of favourites and one set of settings. A browser keeps each
// address's storage apart, so what this person saved here would stay behind: this page reads it (only here, on this
// device), packs the favourites as a favourites link does (favpack.mjs, in the part after #, which a browser never
// sends) and the settings beside them, and opens the same place on the new address, which adds them once (app.js,
// "the move from world.nenaj.at"). Nothing is deleted here. Once handed over, a later visit just goes on; ?nochmal
// hands over again (adding twice changes nothing: places already saved there are kept as they are).
import { packBytes, toBase64url, clean } from "./favpack.mjs?v=20261205194604";

// (run on your own computer, local/serve.mjs names its addresses on the page)
const MAPS = document.documentElement.dataset.maps || "https://maps.nenaj.at";
// the settings that go along (the rest of what the map keeps is state of the moment: a navigation, a card's place)
const KEEP = ["tv-look", "tv-voice", "tv-chime", "tv-veh", "tv-blitzer", "tv-bkm", "tv-air", "tv-names", "tv-text", "tv-fps", "tv-orbit",
  "tv-favs", "tv-keys", "tv-charge"];
// the pages that keep their path; everything else (/, /world, an old link) opens the world. scripts/pages.py checks
// that every capital of site/data/feeds.json is listed here
const PATHS = ["/welt", "/helsinki", "/oslo", "/london", "/wien", "/graz", "/linz", "/salzburg", "/innsbruck", "/klagenfurt", "/stpoelten", "/bregenz", "/eisenstadt"];
const DONE = "tv-moved";

const q = new URLSearchParams(location.search);
// where the visit was going: this page's own address (the Worker answers world.nenaj.at/ with it), or ?von= when a
// capital's page sent it here (site/boot.js)
const from = (q.get("von") || location.pathname).replace(/\/+$/, "").toLowerCase();
const again = q.has("nochmal");
const path = PATHS.includes(from) ? from : "/welt";
// (the rest of the query as it was written: ?lang=en, ?test). von=world goes along every time: the Worker of before
// answered maps.nenaj.at/welt with a lasting redirect to world.nenaj.at that browsers keep, so the plain address could
// send a browser that had it straight back here; with von the address is another one (app.js takes it out again)
const rest = location.search.slice(1).split("&").filter((x) => x && !/^(von|nochmal)(=|$)/.test(x));
const search = "?" + [...rest, "von=world"].join("&");
// (the hand-over's own parts only from here: a link that already carries some is not passed on with them)
const hash = location.hash.slice(1).split("&").filter((x) => x && !/^(umzug|wfav|wset)(=|$)/.test(x)).join("&");
const target = (extra) => MAPS + path + search + ((hash || extra) ? "#" + [hash, extra].filter(Boolean).join("&") : "");

const de = /^de\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || "");
if (de) {
  document.documentElement.lang = "de";
  document.title = "Weltkarte: jetzt auf maps.nenaj.at/welt";
  document.getElementById("moveTitle").textContent = "Die Weltkarte ist umgezogen";
  document.getElementById("moveText").textContent = "Sie ist jetzt auf maps.nenaj.at/welt, zusammen mit Österreich und seinen Städten. Deine Favoriten und Einstellungen kommen mit.";
  document.getElementById("moveGo").textContent = "maps.nenaj.at/welt öffnen";
}

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
async function handOver() {
  // (opened on the new address itself, there is nothing to carry)
  if (location.origin === new URL(MAPS).origin) return target("");
  if (read(DONE) && !again) return target("");
  let places = [];
  try { places = clean(JSON.parse(read("tv-saved") || "[]")); } catch {}
  const settings = {};
  for (const k of KEEP) { const v = read(k); if (v !== null && v.length <= 2000) settings[k] = v; }
  const parts = [];
  if (places.length) parts.push("wfav=" + toBase64url(await packBytes(places)));
  if (Object.keys(settings).length) parts.push("wset=" + toBase64url(new TextEncoder().encode(JSON.stringify(settings))));
  // the old address's kept copies of the map (page, code, tiles: up to about 150 MB) are no longer needed here
  await Promise.race([new Promise((r) => setTimeout(r, 1500)), (async () => {
    try { for (const r of (await navigator.serviceWorker?.getRegistrations()) || []) await r.unregister(); } catch {}
    try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
  })()]);
  return target(parts.length ? ["umzug", ...parts].join("&") : "");
}

const url = await handOver().catch(() => target(""));
// (remembered as handed over once the new address is opened)
const done = () => { try { if (!read(DONE)) localStorage.setItem(DONE, new Date().toISOString()); } catch {} };
const go = document.getElementById("moveGo");
go.href = url;
go.addEventListener("click", done);
// an app on the home screen opens the new address outside itself: say so and let the person tap, so they know to add
// the new one to the home screen
if (navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) {
  if (de) document.getElementById("moveText").textContent += " Füge sie danach wieder zum Home-Bildschirm hinzu.";
  else document.getElementById("moveText").textContent += " Add it to your home screen again from there.";
  document.documentElement.dataset.show = "";
} else { done(); location.replace(url); }
