// A made-up E-Control Ladestellenverzeichnis for tests (scripts/test_charge.mjs) and for trying the live status on your
// own computer: GET /search?latitude=&longitude= answers the 50 nearest of Vienna's chargers made up from
// site/data/at/laden.json (see fakeStations), in the form E-Control's own map (ladestellen.at) reads: stations with a
// label, operatorName, street, postCode, city and "points", each with
// evseId, status, capacityKw, connectorType [{key, consumerName}], priceCentKwh, priceCentMin, startFeeCent,
// blockingFeeCentMin and freeOfCharge. The statuses are invented (they change every minute); nothing here is real data.
// It checks the header apikey and the Referer as E-Control does.
//   DENO_DIR=/tmp/deno deno run --allow-net=127.0.0.1 --allow-read scripts/fake_econtrol.mjs 8799
//   then: CHARGE_API=http://127.0.0.1:8799 CHARGE_KEY_FILE=<a file holding fake-key> deno run -A local/serve.mjs

export const FAKE_KEY = "fake-key-not-a-real-one";
const STATES = [["AVAILABLE", 45], ["CHARGING", 30], ["BLOCKED", 5], ["RESERVED", 5], ["OUTOFORDER", 5], ["INOPERATIVE", 3], ["UNKNOWN", 7]];
const PLUG = { type2: ["IEC_62196_T2", "TYPE_2_AC"], ccs: ["IEC_62196_T2_COMBO", "COMBO2_CCS_DC"], chademo: ["CHADEMO", "CHADEMO_DC"] };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// The made-up stations, each with the OSM station it stands for ("truth", for the tests of the matching by position;
// null for one OSM does not have). Every name, id and position here is invented from OSM's laden.json: none is
// E-Control's. With extra (the default), besides Vienna's chargers that carry an EVSE id at their OSM position:
// - most chargers without an id get a made-up E-Control station 5 to 35 m off, with ids of an invented operator
//   AT*FAK and the operator spelled another way ("WIEN ENERGIE GmbH" for "Wien Energie");
// - every tenth of those is two E-Control stations (OSM maps one);
// - next to every fifteenth charger with an id, another operator's station 12 m off (AT*TSL, never the same station);
// - 40 stations OSM does not have at all, at least 150 m from any of its chargers.
const opVariant = (op, h) => (!op ? "Fake Laden GmbH" : h % 3 === 0 ? op.toUpperCase() + " GmbH" : h % 3 === 1 ? op + " GmbH" : op);
function addrParts(addr) {
  const [street, town = ""] = String(addr || "").split(", ");
  const m = /^(\d{4})\s+(.*)$/.exec(town);
  return { street: street || null, postCode: m ? m[1] : null, city: m ? m[2] : town || null };
}
const offset = (lon, lat, m, angle) => [lon + (m * Math.cos(angle)) / (111320 * Math.cos(lat * Math.PI / 180)), lat + (m * Math.sin(angle)) / 110540];
export async function fakeStations(file = new URL("../site/data/at/laden.json", import.meta.url), { extra = true } = {}) {
  const { s } = JSON.parse(await Deno.readTextFile(file));
  const out = [];
  const box = s.filter(([lon, lat]) => lon >= 16.18 && lon <= 16.58 && lat >= 48.11 && lat <= 48.33);
  for (const [lon, lat, name, op, addr, points, sockets, evse, osm, flag] of box) {
    const [plug, , kw] = sockets[0] || ["type2", 1, 11];
    const base = { label: name || addr || op || "Ladestation", ...addrParts(addr), plug, kw, truth: osm };
    if (evse) {
      const ids = evse.split(";").filter((id) => id.split("*").length >= 3);
      // (a station-level id gets the points "*1", "*2" for every other station, as E-Control may extend it)
      const pts = [];
      for (const id of ids) {
        if (ids.some((o) => o !== id && o.startsWith(id + "*"))) continue;
        const n = /\*\d+$/.test(id) || hash(id) % 2 ? 1 : Math.max(1, Math.min(4, points || 1));
        for (let k = 1; k <= n; k++) pts.push(n === 1 ? id : `${id}*${k}`);
      }
      if (!pts.length) continue;
      out.push({ id: "fake-" + hash(evse), ...base, op: op || null, lat, lon, ids: pts });
      if (extra && hash(osm) % 15 === 0) {
        const [x, y] = offset(lon, lat, 12, (hash(osm + "t") % 360) * Math.PI / 180);
        out.push({ id: "fake-t" + hash(osm), label: "Fremdbetreiber Schnellladen", street: null, postCode: null, city: null, plug: "ccs", kw: 150, op: "Fremdbetreiber",
          lat: y, lon: x, ids: [1, 2].map((k) => `AT*TSL*E${hash(osm) % 100000}*${k}`), truth: null });
      }
      continue;
    }
    if (!extra || flag || hash(osm) % 5 === 0) continue;
    const h = hash(osm), n = Math.max(1, Math.min(4, points || 1));
    const [x, y] = offset(lon, lat, 5 + (h % 31), (h % 360) * Math.PI / 180);
    out.push({ id: "fake-p" + h, ...base, op: opVariant(op, h), lat: y, lon: x, ids: Array.from({ length: n }, (_, k) => `AT*FAK*E${h}*${k + 1}`) });
    if (h % 10 === 1) {
      const [x2, y2] = offset(lon, lat, 12, ((h % 360) + 180) * Math.PI / 180);
      out.push({ id: "fake-q" + h, ...base, op: opVariant(op, h), lat: y2, lon: x2, ids: [`AT*FAK*F${h}*1`] });
    }
  }
  if (extra) {
    const kx = 111.32 * Math.cos(48.2 * Math.PI / 180), ky = 110.54;
    for (let i = 0, made = 0; made < 40 && i < 4000; i++) {
      const lon = 16.25 + (hash("only-x" + i) % 25000) / 100000, lat = 48.14 + (hash("only-y" + i) % 16000) / 100000;
      if (s.some((r) => Math.hypot((r[0] - lon) * kx, (r[1] - lat) * ky) < 0.15)) continue;
      out.push({ id: "fake-o" + i, label: "Nur bei E-Control " + (made + 1), street: "Erfundene Gasse " + (made + 1), postCode: "1100", city: "Wien", plug: "type2", kw: 22,
        op: "Erfunden Laden", lat, lon, ids: [`AT*ONL*E${i}*1`, `AT*ONL*E${i}*2`], truth: null });
      made++;
    }
  }
  return out;
}

function point(st, id, minute) {
  // (Hohenbergstraße 58, the doc's example: always both points free; Altmannsdorfer Straße 76a: always UNKNOWN)
  const roll = id.startsWith("AT*VNA*E1120570008") ? 0 : hash(id + ":" + minute) % 100;
  let acc = 0, status = "UNKNOWN";
  if (!id.startsWith("AT*VNA*E1120570004")) for (const [s, w] of STATES) { acc += w; if (roll < acc) { status = s; break; } }
  const free = hash(id) % 11 === 0, dc = st.plug === "ccs" || st.plug === "chademo";
  const [key, consumerName] = PLUG[st.plug] || ["DOMESTIC_F", "OTHER"];
  return {
    evseId: id, status, capacityKw: st.kw || 11, connectorType: [{ key, consumerName }], electricityType: [dc ? "DC" : "AC_3_PHASE"],
    freeOfCharge: free ? true : hash(id) % 5 === 0 ? null : false,
    priceCentKwh: free ? null : dc ? 69.9 : hash(id) % 3 ? 49 : 52.5, priceCentMin: !free && hash(id) % 7 === 0 ? 2.5 : null,
    startFeeCent: null, blockingFeeCentMin: !free && hash(id) % 4 === 0 ? 10 : null,
    location: { latitude: st.lat, longitude: st.lon },
  };
}

export function startFake({ port = 0, stations, key = FAKE_KEY, cap = 50, clock = () => Date.now() } = {}) {
  const state = { mode: "ok", requests: 0, lastQuery: null };
  const server = Deno.serve({ port, hostname: "127.0.0.1", onListen() {} }, (req) => {
    state.requests++;
    const url = new URL(req.url);
    const ref = req.headers.get("Referer") || "";
    if (req.headers.get("apikey") !== key || !/^https:\/\/(maps|world)\.nenaj\.at\//.test(ref)) return new Response(`Zum E-Control Ladestellenverzeichnis ... Registrierung (apikey ${req.headers.get("apikey")}, Referer ${ref})`, { status: 401 });
    if (state.mode === "401") return new Response("no", { status: 401 });
    // (an error page that repeats the key it was sent: the relay must never print it)
    if (state.mode === "500") return new Response("internal error for key " + req.headers.get("apikey"), { status: 500 });
    if (url.pathname.replace(/\/$/, "").endsWith("/search")) {
      const lat = +url.searchParams.get("latitude"), lon = +url.searchParams.get("longitude");
      state.lastQuery = [lon, lat];
      const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.54, minute = Math.floor(clock() / 60e3);
      const near = stations.map((st) => ({ st, d: Math.hypot((st.lon - lon) * kx, (st.lat - lat) * ky) })).sort((a, b) => a.d - b.d).slice(0, cap);
      // (the station's fields as E-Control's own map reads them: label, operatorName, street, postCode, city)
      return Response.json(near.map(({ st, d }) => ({
        id: st.id, label: st.label, operatorName: st.op ?? null, street: st.street ?? null, postCode: st.postCode ?? null, city: st.city ?? null,
        distance: +d.toFixed(2), location: { latitude: st.lat, longitude: st.lon },
        points: st.ids.map((id) => point(st, id, minute)),
      })));
    }
    return new Response("not found", { status: 404 });
  });
  return { server, state, port: server.addr.port, close: () => server.shutdown() };
}

if (import.meta.main) {
  const f = startFake({ port: Number(Deno.args[0]) || 8799, stations: await fakeStations() });
  console.error(`fake E-Control on http://127.0.0.1:${f.port} (key in the header apikey: ${FAKE_KEY})`);
}
