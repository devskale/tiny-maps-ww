// Made-up world traffic for the relay's checks (AIR_SYNTH=world): no network at all. A few thousand flights between
// the world's large airports, each flying its great circle out and back again, climbing out at 2,000 ft a minute and
// coming down on a 3 degree path, with airlines and types that fit where and how far it flies. Answers the questions
// adsb.fi answers (the aircraft within a circle) in adsb.fi's form, so the relay cannot tell it from the real source.
// Same seed, same traffic: the checks are repeatable. Not needed to run the relay on a server.

const R = Math.PI / 180, NM = 1852, KT = NM / 3600;

// [code, lat, lon, weight (how busy), region]
const HUBS = [
  ["KATL", 33.64, -84.43, 5, "us"], ["KORD", 41.98, -87.9, 5, "us"], ["KDFW", 32.9, -97.04, 5, "us"], ["KDEN", 39.86, -104.67, 4, "us"],
  ["KLAX", 33.94, -118.41, 5, "us"], ["KJFK", 40.64, -73.78, 5, "us"], ["KSFO", 37.62, -122.38, 4, "us"], ["KSEA", 47.45, -122.31, 3, "us"],
  ["KLAS", 36.08, -115.15, 3, "us"], ["KMCO", 28.43, -81.31, 3, "us"], ["KMIA", 25.79, -80.29, 3, "us"], ["KPHX", 33.43, -112.01, 3, "us"],
  ["KIAH", 29.98, -95.34, 3, "us"], ["KBOS", 42.36, -71.01, 3, "us"], ["KMSP", 44.88, -93.22, 3, "us"], ["KDTW", 42.21, -83.35, 3, "us"],
  ["KCLT", 35.21, -80.94, 3, "us"], ["KEWR", 40.69, -74.17, 3, "us"], ["KSLC", 40.79, -111.98, 2, "us"], ["KBNA", 36.12, -86.68, 2, "us"],
  ["CYYZ", 43.68, -79.63, 3, "us"], ["CYVR", 49.19, -123.18, 2, "us"], ["CYUL", 45.47, -73.74, 2, "us"], ["CYYC", 51.13, -114.01, 2, "us"],
  ["MMMX", 19.44, -99.07, 3, "la"], ["MMUN", 21.04, -86.87, 2, "la"], ["SBGR", -23.43, -46.47, 3, "la"], ["SBBR", -15.87, -47.92, 2, "la"],
  ["SCEL", -33.39, -70.79, 2, "la"], ["SAEZ", -34.82, -58.54, 2, "la"], ["SKBO", 4.7, -74.15, 2, "la"], ["SPJC", -12.02, -77.11, 2, "la"],
  ["MPTO", 9.07, -79.38, 2, "la"], ["PANC", 61.17, -150.0, 1, "us"], ["PHNL", 21.32, -157.92, 2, "us"],
  ["EGLL", 51.47, -0.45, 5, "eu"], ["LFPG", 49.01, 2.55, 5, "eu"], ["EHAM", 52.31, 4.76, 5, "eu"], ["EDDF", 50.03, 8.57, 5, "eu"],
  ["EDDM", 48.35, 11.79, 4, "eu"], ["LEMD", 40.47, -3.56, 4, "eu"], ["LEBL", 41.3, 2.08, 4, "eu"], ["LIRF", 41.8, 12.25, 3, "eu"],
  ["LOWW", 48.11, 16.57, 3, "eu"], ["LSZH", 47.46, 8.55, 3, "eu"], ["EKCH", 55.62, 12.65, 3, "eu"], ["ESSA", 59.65, 17.92, 2, "eu"],
  ["EPWA", 52.17, 20.97, 2, "eu"], ["LTFM", 41.26, 28.74, 5, "eu"], ["LGAV", 37.94, 23.94, 2, "eu"], ["EIDW", 53.42, -6.27, 2, "eu"],
  ["LPPT", 38.77, -9.13, 2, "eu"], ["UUEE", 55.97, 37.41, 3, "eu"], ["BIKF", 63.98, -22.6, 1, "eu"],
  ["OMDB", 25.25, 55.36, 5, "me"], ["OTHH", 25.27, 51.61, 4, "me"], ["OERK", 24.96, 46.7, 3, "me"], ["OMAA", 24.43, 54.65, 3, "me"],
  ["OJAI", 31.72, 35.99, 1, "me"], ["LLBG", 32.01, 34.89, 2, "me"], ["HECA", 30.12, 31.41, 2, "af"],
  ["VIDP", 28.57, 77.1, 4, "as"], ["VABB", 19.09, 72.87, 4, "as"], ["VOBL", 13.2, 77.71, 3, "as"], ["VTBS", 13.69, 100.75, 4, "as"],
  ["WSSS", 1.36, 103.99, 4, "as"], ["WMKK", 2.75, 101.71, 3, "as"], ["WIII", -6.13, 106.66, 3, "as"], ["RPLL", 14.51, 121.02, 3, "as"],
  ["VHHH", 22.31, 113.91, 4, "as"], ["ZGGG", 23.39, 113.3, 4, "as"], ["ZSPD", 31.14, 121.81, 5, "as"], ["ZBAA", 40.08, 116.58, 5, "as"],
  ["ZUUU", 30.58, 103.95, 3, "as"], ["ZPPP", 25.1, 102.93, 2, "as"], ["RKSI", 37.46, 126.44, 4, "as"], ["RJTT", 35.55, 139.78, 5, "as"],
  ["RJAA", 35.77, 140.39, 3, "as"], ["RJBB", 34.43, 135.24, 3, "as"], ["RCTP", 25.08, 121.23, 3, "as"], ["VVTS", 10.82, 106.65, 2, "as"],
  ["YSSY", -33.95, 151.18, 3, "oc"], ["YMML", -37.67, 144.84, 3, "oc"], ["YBBN", -27.38, 153.12, 2, "oc"], ["YPPH", -31.94, 115.97, 2, "oc"],
  ["NZAA", -37.01, 174.79, 2, "oc"], ["FAOR", -26.14, 28.24, 3, "af"], ["FACT", -33.97, 18.6, 2, "af"], ["HAAB", 8.98, 38.8, 2, "af"],
  ["HKJK", -1.32, 36.93, 2, "af"], ["DNMM", 6.58, 3.32, 2, "af"], ["GMMN", 33.37, -7.59, 2, "af"],
];
const AIRLINES = {
  us: ["AAL", "DAL", "UAL", "SWA", "JBU", "ASA", "ACA", "WJA"], la: ["TAM", "AVA", "LAN", "AMX", "CMP", "AZU"],
  eu: ["DLH", "AFR", "BAW", "KLM", "RYR", "EZY", "WZZ", "AUA", "SWR", "THY", "IBE", "SAS", "LOT", "VLG", "EWG"],
  me: ["UAE", "QTR", "ETD", "SVA", "ELY"], af: ["ETH", "SAA", "MSR", "RAM", "KQA"],
  as: ["CCA", "CES", "CSN", "ANA", "JAL", "SIA", "CPA", "KAL", "AIC", "IGO", "THA", "MAS"], oc: ["QFA", "VOZ", "ANZ", "JST"],
};
const LONG = ["B77W", "A359", "B789", "A333", "B788", "A388", "B744", "A35K"], MID = ["A320", "B738", "A321", "A20N", "B38M", "A21N", "B739"], SHORT = ["E195", "AT76", "DH8D", "CRJ9", "E190", "A319", "BCS3"];

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function dist(lat1, lon1, lat2, lon2) {
  const a = Math.sin(((lat2 - lat1) * R) / 2) ** 2 + Math.cos(lat1 * R) * Math.cos(lat2 * R) * Math.sin(((lon2 - lon1) * R) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}
function bearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin((lon2 - lon1) * R) * Math.cos(lat2 * R);
  const x = Math.cos(lat1 * R) * Math.sin(lat2 * R) - Math.sin(lat1 * R) * Math.cos(lat2 * R) * Math.cos((lon2 - lon1) * R);
  return (Math.atan2(y, x) / R + 360) % 360;
}
// the point a share f of the way along the great circle from a to b
function along(a, b, f, d) {
  const k = d / 6371000, A = Math.sin((1 - f) * k) / Math.sin(k), B = Math.sin(f * k) / Math.sin(k);
  const x = A * Math.cos(a[0] * R) * Math.cos(a[1] * R) + B * Math.cos(b[0] * R) * Math.cos(b[1] * R);
  const y = A * Math.cos(a[0] * R) * Math.sin(a[1] * R) + B * Math.cos(b[0] * R) * Math.sin(b[1] * R);
  const z = A * Math.sin(a[0] * R) + B * Math.sin(b[0] * R);
  return [Math.atan2(z, Math.hypot(x, y)) / R, Math.atan2(y, x) / R];
}

export function createSynth({ seed = 7, flights = 9000 } = {}) {
  const rnd = rng(seed), W = HUBS.reduce((s, h) => s + h[3], 0);
  const pickHub = () => { let x = rnd() * W; for (const h of HUBS) if ((x -= h[3]) <= 0) return h; return HUBS[0]; };
  const list = [];
  while (list.length < flights) {
    const a = pickHub(), b = pickHub();
    if (a === b) continue;
    const d = dist(a[1], a[2], b[1], b[2]);
    // (most flights are short: a long one is taken less often the longer it is)
    if (d < 250000 || rnd() > Math.min(1, 1500000 / d)) continue;
    const type = d > 5000000 ? LONG[Math.floor(rnd() * LONG.length)] : d < 900000 && rnd() < 0.5 ? SHORT[Math.floor(rnd() * SHORT.length)] : MID[Math.floor(rnd() * MID.length)];
    const al = AIRLINES[a[4]][Math.floor(rnd() * AIRLINES[a[4]].length)];
    const kt = type === "AT76" || type === "DH8D" ? 280 : d > 5000000 ? 490 : 450;
    const dur = d / (kt * KT), turn = 2400 + rnd() * 3600;
    list.push({ hex: Math.floor(rnd() * 0xffffff).toString(16).padStart(6, "0"), cs: al + (100 + Math.floor(rnd() * 8900)), type, a, b, d, kt, dur, turn,
      off: rnd() * 2 * (dur + turn), cruise: Math.min(d > 5000000 ? 39000 : 37000, 8000 + d / 120), reg: "SY-" + Math.floor(rnd() * 900 + 100) });
  }
  // the flights in the air at time t (s) within nm nautical miles of a place
  function query(lat, lon, nm, t) {
    const ac = [], r = nm * NM;
    for (const f of list) {
      const ph = (t + f.off) % (2 * (f.dur + f.turn)), back = ph >= f.dur + f.turn, s = back ? ph - f.dur - f.turn : ph;
      if (s >= f.dur) continue;   // (on the ground between legs: not in the answers)
      const [p, q] = back ? [f.b, f.a] : [f.a, f.b];
      const fr = s / f.dur, at = along([p[1], p[2]], [q[1], q[2]], fr, f.d);
      if (Math.abs(at[0] - lat) * 111320 > r || dist(lat, lon, at[0], at[1]) > r) continue;
      const flown = fr * f.d, left = f.d - flown;
      const up = (2000 * s) / 60, down = (left / NM) * 318, alt = Math.max(300, Math.min(f.cruise, up, down));
      const vr = alt === up ? 2000 : alt === down ? -((f.kt * 318) / 60) : 0;
      const nxt = along([p[1], p[2]], [q[1], q[2]], Math.min(1, fr + 0.001), f.d);
      ac.push({ hex: f.hex, flight: f.cs.padEnd(8), t: f.type, r: f.reg, lat: at[0], lon: at[1], alt_baro: Math.round(alt), alt_geom: Math.round(alt + 150),
        gs: alt < 10000 ? Math.min(f.kt, 250) : f.kt, track: bearing(at[0], at[1], nxt[0], nxt[1]), baro_rate: vr, seen_pos: 0.4, category: "A3",
        // (the autopilot's settings as readsb sends them: the cleared level, the heading, the pressure, the modes)
        nav_altitude_mcp: vr < 0 ? Math.max(3000, Math.floor((alt - 1) / 4000) * 4000) : f.cruise, nav_heading: Math.round(bearing(at[0], at[1], nxt[0], nxt[1])),
        nav_qnh: 1013.2, nav_modes: alt === f.cruise ? ["autopilot", "althold", "lnav", "tcas"] : ["autopilot", "vnav", "lnav", "tcas"],
        // (the speeds it reports: a rough indicated airspeed and, high up, the Mach number, as readsb passes them on)
        ias: Math.round((alt < 10000 ? Math.min(f.kt, 250) : f.kt) / (1 + alt / 1000 * 0.02)), mach: alt > 20000 ? Math.round(f.kt / 576 * 1000) / 1000 : undefined });
    }
    return { now: t, ac };
  }
  return { query, flights: list.length };
}
