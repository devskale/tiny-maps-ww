// How many of the map's charging stations get a live status from E-Control: by EVSE id only (as before 2026-12-07)
// and with the matching by position (site/charging.mjs, makeMatcher: the same code the map runs), for all Austria and
// for Vienna, plus E-Control stations that none of ours matches, and a sample of matches by position to check by eye
// (our name, operator and address beside E-Control's).
//
// It reads the relay's state file (relay/charge.mjs writes it every 5 minutes: the points of the last hour with their
// position and their station's name, operator and address). That file is E-Control's data: read it where it is or
// copy it to a temporary place for this count only, never into the repository (their terms, section 7), and delete
// the copy afterwards. The sample is printed, not written anywhere.
//
//   deno run --allow-read scripts/charge_coverage.mjs <state.json> [site/data/at/laden.json] [--sample 30] [--seed 1]
import { makeMatcher, stationOf } from "../site/charging.mjs";

const WIEN = [16.18, 48.11, 16.58, 48.33];   // Vienna's bounding box, as docs/charging.md counts it
const inBox = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
const known = (rec) => (rec?.p || []).some(([, , st]) => st && st !== "UNKNOWN");

// E-Control's stations from the state file, one per station and place, as the relay hands them out with near=1
export function groupsFromState(state) {
  const meta = new Map((state.stations || []).map(([k, pos, at, name, op, addr]) => [k, { name, op, addr }]));
  const g = new Map();
  for (const [id, pos, , , sk] of state.points || []) {
    if (!pos) continue;
    const k = (sk || "") + "@" + pos[0].toFixed(4) + "," + pos[1].toFixed(4);
    let e = g.get(k);
    if (!e) { const m = meta.get(sk) || {}; e = [pos[0], pos[1], m.name || "", m.op || "", m.addr || "", []]; g.set(k, e); }
    e[5].push(id);
  }
  return [...g.values()];
}

export function coverage(rows, state) {
  const list = rows.map(stationOf), m = makeMatcher(list);
  const recs = new Map((state.points || []).map(([id, , , rec]) => [id, rec]));
  const byId = new Map(), byPos = new Map(), only = [], pairs = [];
  // (by EVSE id: the station that carries the id or a station-level id it starts with)
  for (const id of recs.keys()) { const st = m.owner(id); if (st) (byId.get(st) || byId.set(st, []).get(st)).push(id); }
  for (const g of groupsFromState(state)) {
    const r = m.match(g);
    if (r.st) { (byPos.get(r.st) || byPos.set(r.st, []).get(r.st)).push(...r.ids); pairs.push({ st: r.st, g, d: r.d }); }
    else if (r.ids.length) only.push(g);
  }
  const count = (box) => {
    const ours = list.filter((st) => !st.flag && (!box || inBox(st.pos, box)));
    const n = (f) => ours.filter(f).length;
    const before = (st) => (byId.get(st) || []).length > 0, after = (st) => before(st) || (byPos.get(st) || []).length > 0;
    const knownOf = (st, ids) => ids.some((id) => known(recs.get(id)));
    return {
      stations: ours.length,
      before: n(before), beforeKnown: n((st) => knownOf(st, byId.get(st) || [])),
      after: n(after), afterKnown: n((st) => knownOf(st, [...(byId.get(st) || []), ...(byPos.get(st) || [])])),
      byPosOnly: n((st) => !before(st) && (byPos.get(st) || []).length > 0),
      ecOnly: only.filter((g) => !box || inBox(g, box)).length,
    };
  };
  return { austria: count(null), wien: count(WIEN), pairs, only, points: recs.size };
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + " %" : "-");
function report(name, c) {
  console.log(`${name}: ${c.stations} public stations of ours`);
  console.log(`  by EVSE id only:        ${c.before} (${pct(c.before, c.stations)}), with a known status (not UNKNOWN) ${c.beforeKnown} (${pct(c.beforeKnown, c.stations)})`);
  console.log(`  with matching by place: ${c.after} (${pct(c.after, c.stations)}), with a known status ${c.afterKnown} (${pct(c.afterKnown, c.stations)}); ${c.byPosOnly} only by place`);
  console.log(`  E-Control stations none of ours matches (shown as their own blips): ${c.ecOnly}`);
}

if (import.meta.main) {
  const args = Deno.args.filter((a, i, all) => !a.startsWith("--") && !(all[i - 1] || "").startsWith("--"));
  const opt = (k, d) => { const i = Deno.args.indexOf("--" + k); return i >= 0 ? Number(Deno.args[i + 1]) : d; };
  if (!args[0]) { console.error("usage: charge_coverage.mjs <state.json> [laden.json] [--sample 30] [--seed 1]"); Deno.exit(2); }
  const state = JSON.parse(await Deno.readTextFile(args[0]));
  const rows = JSON.parse(await Deno.readTextFile(args[1] || new URL("../site/data/at/laden.json", import.meta.url))).s;
  const c = coverage(rows, state);
  console.log(`E-Control points in the state file: ${c.points}`);
  report("Austria", c.austria);
  report("Vienna (bounding box)", c.wien);
  // (a sample of the matches by place, the same every run for one seed: ours | E-Control's, distance)
  let seed = opt("seed", 1) >>> 0;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const pick = [...c.pairs].map((p) => [rnd(), p]).sort((a, b) => a[0] - b[0]).slice(0, opt("sample", 30)).map(([, p]) => p);
  console.log(`\n${pick.length} matches by place (ours | E-Control's):`);
  for (const { st, g, d } of pick) {
    console.log(`- ${Math.round(d)} m  ${[st.name, st.op, st.addr].filter(Boolean).join(" / ") || "(no name)"}  |  ${[g[2], g[3], g[4]].filter(Boolean).join(" / ") || g[5].slice(0, 2).join(", ")}  (${g[5].length} points)`);
  }
}
