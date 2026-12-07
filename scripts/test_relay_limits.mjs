// What a caller of the relays cannot do: fill the aircraft relay's memory, use up the budgets everyone shares, put a
// path of its own into the address asked upstream, or have one allowance per address of an IPv6 network. No network:
// fetch is replaced, and everything asked upstream is written down.
//   DENO_DIR=/tmp/deno deno run -A scripts/test_relay_limits.mjs
import { createRelay } from "../relay/air.mjs";
import { createChargeRelay } from "../relay/charge.mjs";
import { createRailRelay } from "../relay/rail.mjs";

let fails = 0;
const ok = (cond, what) => { console.log((cond ? "ok   " : "FAIL ") + what); if (!cond) fails++; };
const asked = [];
globalThis.fetch = async (u) => { asked.push(String(u?.url || u)); return new Response(JSON.stringify({ ac: [] }), { status: 200, headers: { "x-ratelimit-remaining": "5000" } }); };
const from = (ip) => ({ remoteAddr: { hostname: ip } });
const SITE = { headers: { Origin: "https://maps.nenaj.at" } };

/* the aircraft relay */
{
  let t = Date.UTC(2026, 11, 7, 12);
  const relay = createRelay({ manual: true, origins: "https://maps.nenaj.at", noRoutes: true, metar: "off", stateDir: "", log() {}, clock: () => t });
  // 1. far out, a table of what was shown is kept per zoom: 3,000 zooms asked, a bounded number of tables kept
  // (with the made-up traffic of relay/synth.mjs in the relay, some thousands of aircraft over the world)
  relay._merge((await (await import("../relay/synth.mjs")).createSynth().query(0, 0, 1e9, t / 1000)).ac, t / 1000, "synth");
  for (let i = 0; i < 3000; i++) { t += 200; await relay.handle(new Request(`http://x/?b=-180,-85,180,85&z=${(3 + i / 10000).toFixed(4)}`), from("10.0.0." + (i % 250))); }
  const rows = [...relay._farShown.values()].reduce((n, m) => n + m.size, 0);
  ok(relay._farShown.size <= 48, `3,000 zoom values asked over ${relay._store.size} aircraft: ${relay._farShown.size} tables kept (at most 48), ${rows} rows`);
  // 2. the search: a registration with a path in it is never asked upstream
  for (const q of ["-/../../X?A=1", "N1/../../../API/0", "OE-..%2F"]) { t += 1000; await relay.handle(new Request("http://x/find?q=" + encodeURIComponent(q)), from("1.1.1.1")); }
  const bad = asked.filter((u) => u.includes("adsb.lol") && new URL(u).pathname.split("/").length !== 4);
  ok(!bad.length, `a registration with a path in it: nothing asked outside /v2/<kind>/<value> ${JSON.stringify(bad)}`);
  t += 1000; await relay.handle(new Request("http://x/find?q=OE-LBA"), from("1.1.1.1"));
  ok(asked.some((u) => u.endsWith("/v2/reg/OE-LBA")), "an ordinary registration is asked as before");
  // 3. the day's tracks: one address takes at most 40 new ones an hour of the day's 400
  const before = asked.filter((u) => /trace/.test(u)).length;
  let budget = 0;
  for (let i = 0; i < 120; i++) { t += 150; const r = await relay.handle(new Request("http://x/trace?hex=" + (0x400000 + i).toString(16)), from("2.2.2.2")); if ((await r.json()).unavailable === "budget") budget++; }
  const took = asked.filter((u) => /trace/.test(u)).length - before;
  ok(took <= 40 && budget === 80, `120 tracks asked from one address: ${took} went upstream, ${budget} answered "budget"`);
  t += 150;
  const other = await (await relay.handle(new Request("http://x/trace?hex=4b0001"), from("3.3.3.3"))).json();
  ok(other.unavailable !== "budget", "another address still gets its track");
  // 4. the search's share: 30 an hour
  const f0 = asked.filter((u) => u.includes("/v2/callsign/")).length;
  for (let i = 0; i < 60; i++) { t += 150; await relay.handle(new Request("http://x/find?q=AUA" + (100 + i)), from("4.4.4.4")); }
  const f1 = asked.filter((u) => u.includes("/v2/callsign/")).length - f0;
  ok(f1 <= 30, `60 searches from one address: ${f1} went upstream (at most 30)`);
  // (a search that is not asked upstream costs nothing: the same callsign again within a minute, 40 times)
  for (let i = 0; i < 40; i++) { t += 150; await relay.handle(new Request("http://x/find?q=DLH400"), from("6.6.6.6")); }
  const g0 = asked.filter((u) => u.includes("/v2/callsign/")).length;
  for (let i = 0; i < 5; i++) { t += 150; await relay.handle(new Request("http://x/find?q=DLH" + (500 + i)), from("6.6.6.6")); }
  ok(asked.filter((u) => u.includes("/v2/callsign/")).length - g0 === 5, "40 repeats of one search cost one share: five new ones after them all go upstream");
  // 5. one IPv6 network is one caller
  let passed = 0;
  t += 5000;
  for (let i = 0; i < 100; i++) if ((await relay.handle(new Request("http://x/health"), from("2001:db8:1:2::" + i.toString(16)))).status !== 429) passed++;
  ok(passed <= 10, `100 requests in one second from one IPv6 /64: ${passed} answered (at most 10)`);
  // 6. no address kept: the counts only under pseudonyms, and dropped once they have run out
  const keys = [...relay._perIp.keys(), ...relay._spent.keys()];
  const plain = keys.filter((k) => !/^(find|trace)?p[0-9a-f]{24}$/.test(k));
  ok(keys.length && !plain.length, `the counts are kept under pseudonyms only (${keys.length} keys) ${JSON.stringify(plain.slice(0, 3))}`);
  t += 2000; relay._prune();
  ok(relay._perIp.size === 0 && relay._spent.size > 0, `a second later the second's counts are gone (${relay._perIp.size}), the hour's shares kept`);
  t += 3600001; relay._prune();
  ok(relay._spent.size === 0, "an hour later the hour's shares are gone too");
  relay.close();
}
/* the aircraft relay: every request to adsb.lol in a day together, traces and searches from many addresses */
{
  let t = Date.UTC(2026, 11, 8, 12);
  const relay = createRelay({ manual: true, origins: "https://maps.nenaj.at", noRoutes: true, metar: "off", stateDir: "", log() {}, clock: () => t, lolPerDay: 12 });
  const n0 = asked.filter((u) => u.includes("adsb.lol")).length;
  for (let i = 0; i < 20; i++) { t += 1000; await relay.handle(new Request("http://x/trace?hex=" + (0x500000 + i).toString(16)), from("10.1.0." + i)); }
  for (let i = 0; i < 20; i++) { t += 1000; await relay.handle(new Request("http://x/find?q=OAL" + (100 + i)), from("10.2.0." + i)); }
  const lol = asked.filter((u) => u.includes("adsb.lol")).length - n0;
  ok(lol === 12, `20 tracks and 20 searches from 40 addresses with AIR_LOL_PER_DAY=12: ${lol} went to adsb.lol`);
  t += 86400000;
  await relay.handle(new Request("http://x/trace?hex=5000ff"), from("10.3.0.1"));
  ok(asked.filter((u) => u.includes("adsb.lol")).length - n0 === 13, "the next day: adsb.lol again");
  relay.close();
}
/* the charging relay */
{
  const relay = createChargeRelay({ key: "k", tick: 0, origins: "https://maps.nenaj.at", stateDir: "", quiet: true, fetch: async () => new Response("[]") });
  await relay.loaded;
  let passed = 0;
  for (let i = 0; i < 100; i++) if ((await relay.handle(new Request("http://x/charge?bbox=16.3,48.1,16.4,48.2", SITE), from("2001:db8:1:2::" + i.toString(16)))).status === 200) passed++;
  ok(passed <= 6, `charging, 100 requests in one second from one IPv6 /64: ${passed} answered (at most 6)`);
  ok(relay._perIp.size === 1 && [...relay._perIp.keys()].every((k) => /^p[0-9a-f]{24}$/.test(k)), "charging: counted under one pseudonym, no address");
  relay.close();
}
{
  let t = Date.UTC(2026, 11, 7, 12);
  const relay = createChargeRelay({ key: "k", tick: 0, origins: "https://maps.nenaj.at", stateDir: "", quiet: true, fetch: async () => new Response("[]"), clock: () => t });
  await relay.loaded;
  await relay.handle(new Request("http://x/charge?bbox=16.3,48.1,16.4,48.2", SITE), from("192.0.2.7"));
  t += 30000; relay._prune();
  ok(relay._perIp.size === 1, "charging: the minute's count kept within its minute");
  t += 30000; relay._prune();
  ok(relay._perIp.size === 0, "charging: dropped once its minute is over");
  relay.close();
}
/* the train relay */
{
  const relay = createRailRelay({ origins: "https://maps.nenaj.at", quiet: true, tick: 1e9, fetch: async () => new Response("[]") });
  let passed = 0;
  for (let i = 0; i < 100; i++) if ((await relay.handle(new Request("http://x/health"), from("2001:db8:1:2::" + i.toString(16)))).status !== 429) passed++;
  ok(passed <= 5, `trains, 100 requests in one second from one IPv6 /64: ${passed} answered (at most 5)`);
  relay.close();
}
{
  let t = Date.UTC(2026, 11, 7, 12);
  const relay = createRailRelay({ origins: "https://maps.nenaj.at", quiet: true, tick: 1e9, tflKey: "", fetch: async () => new Response("[]"), clock: () => t });
  await relay.handle(new Request("http://x/health"), from("192.0.2.8"));
  await relay.handle(new Request("http://x/tfl?s=490000001A"), from("192.0.2.8"));
  const keys = [...relay._perIp.keys(), ...relay._ipReads.keys()];
  ok(keys.length === 2 && keys.every((k) => /^p[0-9a-f]{24}$/.test(k)), `trains: counted under pseudonyms only (${keys.length} keys)`);
  t += 61000; relay._prune();
  ok(relay._perIp.size === 0 && relay._ipReads.size === 0, "trains: the counts dropped a minute later");
  relay.close();
}
console.log(fails ? `${fails} failed` : "all ok");
Deno.exit(fails ? 1 : 0);
