// The departure as heard while flying along an aircraft from its stand: the cabin's announcements (boarding complete,
// doors, a short safety briefing, ready for take-off), the engines started during the pushback, and a simulated
// radio exchange with the tower (pushback, taxi, line-up, take-off, departure). A simulation: no frequencies, no
// real controller's words; nothing is said before the aircraft has shown it (the readings run a little ahead of the
// drawn aircraft on the ground: what they show is said as the drawn one gets there).
// Pure: createDeparture(...) gives step(obs), which takes what is seen now and gives the things to say or play.

// the radio's names of some airlines (ICAO telephony designators); other callsigns letter by letter
const TELEPHONY = { AUA: "Austrian", DLH: "Lufthansa", RYR: "Ryanair", EZY: "Easy", EJU: "Alpine", EZS: "Topswiss", WZZ: "Wizz Air",
  BAW: "Speedbird", AFR: "Air France", KLM: "KLM", SWR: "Swiss", EWG: "Eurowings", THY: "Turkish", QTR: "Qatari", UAE: "Emirates",
  SAS: "Scandinavian", FIN: "Finnair", IBE: "Iberia", AEE: "Aegean", LOT: "Pollot", TAP: "Air Portugal", CTN: "Croatia",
  ASL: "Air Serbia", UAL: "United", DAL: "Delta", AAL: "American", ACA: "Air Canada", ETD: "Etihad", SXS: "Sunexpress",
  CFG: "Condor", FDX: "Fedex", UPS: "UPS", BEL: "Beeline", VLG: "Vueling", NAX: "Nor Shuttle", ELY: "El Al", CSA: "C S A Lines" };
const NATO = { A: "alfa", B: "bravo", C: "charlie", D: "delta", E: "echo", F: "foxtrot", G: "golf", H: "hotel", I: "india", J: "juliett",
  K: "kilo", L: "lima", M: "mike", N: "november", O: "oscar", P: "papa", Q: "quebec", R: "romeo", S: "sierra", T: "tango", U: "uniform",
  V: "victor", W: "whiskey", X: "x-ray", Y: "yankee", Z: "zulu" };
const DIGIT = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "niner"];
const radioChars = (s) => [...String(s).toUpperCase()].map((c) => (/\d/.test(c) ? DIGIT[+c] : NATO[c] || "")).filter(Boolean).join(" ");
// "AUA123" -> "Austrian one two three", "AUA41E" -> "Austrian four one echo", "OEABC" -> "oscar echo alfa bravo charlie"
export function sayCallsign(cs) {
  cs = String(cs || "").trim().toUpperCase();
  const m = /^([A-Z]{3})(\d[0-9A-Z]{0,3})$/.exec(cs);
  if (m && TELEPHONY[m[1]]) return `${TELEPHONY[m[1]]} ${radioChars(m[2])}`;
  return cs ? radioChars(cs) : "";
}
// "29" -> "two niner", "07R" -> "zero seven right"
export function sayRunway(r) {
  const m = /^(\d{1,2})([LCR]?)$/.exec(String(r || ""));
  if (!m) return "";
  return [...m[1].padStart(2, "0")].map((d) => DIGIT[+d]).join(" ") + ({ L: " left", C: " center", R: " right" }[m[2]] || "");
}
// a taxiway's name as said: "M" -> "mike", "B12" -> "bravo one two", "TL 40" -> nothing (a taxilane is not named)
export function sayTaxiway(ref) {
  ref = String(ref || "").trim();
  if (!ref || /^TL\b/i.test(ref) || !/^[A-Z]{1,2}\d{0,2}$/i.test(ref)) return "";
  return radioChars(ref);
}

// the cabin's lines, German and English as the page is
const CABIN = {
  de: {
    boarding: (x) => `Meine Damen und Herren, willkommen an Bord${x.airline ? ` von ${x.airline}` : ""}${x.city ? `, auf unserem Flug nach ${x.city}` : ""}. Das Boarding ist abgeschlossen. Bitte nehmen Sie Ihre Plätze ein, schließen Sie Ihren Sicherheitsgurt, und schalten Sie Ihre elektronischen Geräte in den Flugmodus.`,
    doors: () => "Kabinenpersonal, Türen auf Automatik, und Gegenkontrolle.",
    safety: () => "Meine Damen und Herren, bitte achten Sie nun auf unsere Sicherheitshinweise. Zum Schließen des Gurtes stecken Sie die Lasche in das Schloss, und ziehen den Gurt fest. Die Notausgänge sind gekennzeichnet, Leuchtstreifen am Boden führen Sie dorthin. Fällt der Kabinendruck ab, fallen Sauerstoffmasken herab. Ziehen Sie eine Maske zu sich, setzen Sie sie auf, und helfen Sie erst dann anderen. Ihre Schwimmweste befindet sich unter Ihrem Sitz. Die Sicherheitskarte in Ihrer Sitztasche zeigt alles Weitere. Vielen Dank.",
    takeoff: () => "Kabinenpersonal, bitte für den Start vorbereiten.",
  },
  en: {
    boarding: (x) => `Ladies and gentlemen, welcome aboard${x.airline ? ` this ${x.airline} flight` : x.city ? " our flight" : ""}${x.city ? ` to ${x.city}` : ""}. Boarding is now complete. Please take your seats, fasten your seat belts, and switch your electronic devices to flight mode.`,
    doors: () => "Cabin crew, arm doors and cross-check.",
    safety: () => "Ladies and gentlemen, please pay attention to our safety information. To fasten your seat belt, insert the metal tab into the buckle, and pull the strap tight. The emergency exits are marked, and lights along the floor lead you to them. If the cabin pressure drops, oxygen masks will fall from above. Pull a mask towards you, put it on, and only then help others. Your life vest is under your seat. The safety card in your seat pocket shows everything else. Thank you.",
    takeoff: () => "Cabin crew, prepare for take-off.",
  },
};
// the radio: the controller first, the crew reading back
export function atcLines(key, { cs, rw = "", via = "" }) {
  const R = rw ? `runway ${sayRunway(rw)}` : "", V = via ? ` via ${via}` : "";
  switch (key) {
    case "push": return [`${cs}, push back and start up approved.`, `Push back and start up approved, ${cs}.`];
    case "taxi": return [`${cs}, taxi to holding point${R ? " " + R : ""}${V}.`, `Taxi to holding point${R ? " " + R : ""}${V}, ${cs}.`];
    case "lineup": return [`${cs}, ${R}, line up and wait.`, `Line up and wait, ${R}, ${cs}.`];
    case "takeoff": return [`${cs}, ${R}, cleared for take off.`, `Cleared for take off, ${R}, ${cs}.`];
    case "contact": return [`${cs}, contact departure. Good bye.`, `Contact departure, ${cs}. Good bye.`];
  }
  return [];
}
// every line the radio may say for this flight, for rendering ahead: the runway ends of the airport given
export function atcAll(cs, ends = []) {
  const out = new Set();
  for (const k of ["push", "contact"]) for (const l of atcLines(k, { cs })) out.add(l);
  for (const rw of ends) for (const k of ["lineup", "takeoff"]) for (const l of atcLines(k, { cs, rw })) out.add(l);
  return [...out];
}
export const cabinLine = (lang, key, x = {}) => CABIN[lang]?.[key]?.(x) || "";

/* the sequence. obs, twice a second:
     t        seconds (any clock that runs on)
     ground   the aircraft drawn on the ground (the readings: a.ground)
     gs       its ground speed, knots (the readings)
     v        the drawn aircraft's speed, m/s
     push     the readings show a pushback (ahead of the drawn aircraft)
     here     the drawn aircraft's place on the taxiway network: { cls, ref } (cls 3 a runway), or null
     ahead    the latest reading's place on it, likewise
     rwAhead  the runway end the latest reading is on, facing its way ("29"), or ""
     roll     the readings show a take-off roll
     lined    the readings show it lined up: standing on a runway, or rolling along it (never after a landing)
     ft       height above the field in feet (drawn)
   Gives a list of { id, kind: "cabin" | "atc" | "engines" | "skip", key, lines, ok } in the order to say them; ok(obs)
   is asked again when it is about to be said (a line no longer true is dropped) */
export function createDeparture({ cs = "", lang = "de", airline = "", city = "", single = "", arrived = false } = {}) {
  const said = new Set();
  let first = null, mode = "", t0 = 0, pushedAt = null, taxiAt = null, airAt = null, runway = single;
  const callsign = sayCallsign(cs);
  const fire = (out, id, kind, key, lines, ok = () => true) => { if (said.has(id)) return; said.add(id); out.push({ id, kind, key, lines, ok }); };
  return {
    get said() { return said; },
    step(o) {
      const out = [];
      // (the first look decides what may come: at the stand, all of it; already moving on the ground, the line-up and
      // the take-off at most; in the air or rolling fast, nothing: no departure to go with)
      if (first == null) {
        first = o;
        t0 = o.t;
        // (at the stand: standing on a stand's lead-in, as the network has it; standing elsewhere, holding short or in
        // a queue, is a departure already on its way)
        mode = !o.ground || o.gs > 40 ? "none" : o.gs < 1 && o.v < 0.5 && !o.push && o.here?.cls === 4 ? "stand" : "moving";
        if (mode === "stand") fire(out, "engines-off", "engines", "off", []);
      }
      if (mode === "none") return out;
      const onRwAhead = o.ahead?.cls === 3, onRwHere = o.here?.cls === 3;
      if (o.rwAhead && (onRwAhead || o.roll)) runway = o.rwAhead;
      // (off the ground: after the take-off, the hand-over; nothing else once airborne)
      if (!o.ground) {
        airAt ??= o.t;
        if (said.has("atc-takeoff") && o.ft > 1500 && callsign) fire(out, "atc-contact", "atc", "contact", atcLines("contact", { cs: callsign }), (q) => !q.ground);
        return out;
      }
      if (mode === "stand") {
        // boarding complete a few seconds after opening, at the stand
        // (not for an aircraft standing at the end of its flight: its route is the one that brought it here)
        if (!arrived && o.t - t0 > 3 && !o.push && o.gs < 1) fire(out, "cabin-boarding", "cabin", "boarding", [cabinLine(lang, "boarding", { airline, city })], (q) => q.gs < 3 && !onRwOf(q));
        // the pushback seen in the readings: the doors armed, the clearance, the engines started while pushed
        if (o.push && pushedAt == null) pushedAt = o.t;
        if (pushedAt != null) {
          fire(out, "cabin-doors", "cabin", "doors", [cabinLine(lang, "doors")]);
          if (callsign) fire(out, "atc-push", "atc", "push", atcLines("push", { cs: callsign }), (q) => q.ground && !onRwOf(q));
          fire(out, "engines", "engines", "start", []);
        }
        // (no pushback seen, but it rolls off the stand under its own power: the engines must have run already)
        if (pushedAt == null && o.gs > 3 && !o.push) { fire(out, "cabin-doors", "cabin", "doors", [cabinLine(lang, "doors")]); fire(out, "engines-running", "engines", "running", []); }
      }
      // taxiing forward (not pushed): the taxi clearance, with the next taxiway's name as the readings show it, the
      // runway only where it is known (one runway, or already seen)
      if (o.gs > 3 && !o.push && !onRwAhead && taxiAt == null && (mode === "stand" ? said.has("cabin-doors") : true)) taxiAt = o.t;
      if (taxiAt != null && mode === "stand") {
        // (with the first named taxiway the readings reach, waited for up to 20 s: off the stand's lead-in and the
        // apron's taxilanes, which have no names to say)
        const via = sayTaxiway(o.ahead?.ref) || sayTaxiway(o.here?.ref);
        if (callsign && (via || o.t - taxiAt > 20)) fire(out, "atc-taxi", "atc", "taxi", atcLines("taxi", { cs: callsign, rw: runway, via }), (q) => q.ground && q.gs > 1 && !onRwOf(q));
        // the safety briefing once rolling to the runway, after the taxi clearance (or 25 s into the taxi), unless the
        // runway is already near (readings on it)
        if (said.has("atc-taxi") || !callsign || o.t - taxiAt > 25) fire(out, "cabin-safety", "cabin", "safety", [cabinLine(lang, "safety")], (q) => q.ground && !onRwOf(q) && !q.roll);
      }
      // lining up in the readings: standing on the runway (a crossing or a landing's roll-out is not), or on the way
      // onto it facing along it (a crossing faces across; and only for a departure seen from its stand: one opened
      // while moving might be taxiing in along a runway); line up and wait, the cabin told
      if ((o.lined || (mode === "stand" && o.rwAhead && (o.ahead?.cls ?? 0) >= 2)) && !o.roll && runway && o.gs < 30) {
        if (callsign) fire(out, "atc-lineup", "atc", "lineup", atcLines("lineup", { cs: callsign, rw: runway }), (q) => q.ground && !q.roll);
        fire(out, "cabin-takeoff", "cabin", "takeoff", [cabinLine(lang, "takeoff")], (q) => q.ground);
      }
      // the take-off roll in the readings: cleared for take-off (said as it starts; the readback while it rolls)
      if (o.roll && runway) {
        fire(out, "cabin-takeoff", "cabin", "takeoff", [cabinLine(lang, "takeoff")], (q) => q.ground && q.gs < 60);
        if (callsign) fire(out, "atc-takeoff", "atc", "takeoff", atcLines("takeoff", { cs: callsign, rw: runway }), (q) => q.ground);
      }
      return out;
    },
  };
}
const onRwOf = (q) => q.here?.cls === 3;

/* the departure heard: createDeparture's items said one after another through the cabin (site/cabin.mjs): the cabin's
   lines through its PA with the chime, the radio's lines (the controller, then the crew's readback) through its radio,
   the engines' start in its engine sound. Every line rendered ahead: the cabin's four and the radio's fixed ones when
   the flight is opened, the taxi clearance as the taxi starts (its taxiway's name is known only then); each item asked
   once more just before it is said whether it is still true, and dropped if not. The safety briefing gives way to the
   take-off. quiet(): the sound off, nothing is said (and nothing kept for later) */
export function departureSound({ cabin, cabinSynth, ctrlSynth, crewSynth, quiet = () => false, cs = "", lang = "de", airline = "", city = "", ends = [], arrived = false, onSaid = () => {} }) {
  const seq = createDeparture({ cs, lang, airline, city, arrived }), callsign = sayCallsign(cs);
  const made = new Map();
  const make = (synth, text) => { if (!text || !synth) return Promise.resolve(null); if (!made.has(text)) made.set(text, Promise.resolve().then(() => synth(text)).catch(() => null)); return made.get(text); };
  // (ahead: one at a time, as the voices take them in turn anyway)
  (async () => {
    for (const k of ["boarding", "doors", "safety", "takeoff"]) await make(cabinSynth, cabinLine(lang, k, { airline, city }));
    if (!callsign) return;
    for (const [c, p] of [atcLines("push", { cs: callsign }), ...ends.flatMap((rw) => [atcLines("lineup", { cs: callsign, rw }), atcLines("takeoff", { cs: callsign, rw })]), atcLines("contact", { cs: callsign })]) {
      await make(ctrlSynth, c); await make(crewSynth, p);
    }
  })();
  const queue = [], urgent = new Set(["cabin-takeoff", "atc-lineup", "atc-takeoff"]);
  let busy = false, last = null, now = null, cut = null, stopped = false;
  const sleep = (sec) => new Promise((r) => { const t = setTimeout(r, Math.max(0, sec) * 1000); cut = () => { clearTimeout(t); r(); }; });
  const until = (end) => sleep(end - cabin.ctx.currentTime);
  async function play() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length && !stopped) {
        const e = queue.shift();
        now = e;
        if (quiet() || !e.ok(last)) continue;
        if (e.kind === "cabin") {
          const r = await make(cabinSynth, e.lines[0]);
          if (!r || quiet() || stopped || !e.ok(last)) continue;
          onSaid(e.id);
          await until(cabin.announce(r.audio, r.rate));
        } else if (e.kind === "atc") {
          const [c, p] = await Promise.all([make(ctrlSynth, e.lines[0]), make(crewSynth, e.lines[1])]);
          if (!c || quiet() || stopped || !e.ok(last)) continue;
          onSaid(e.id);
          const end = cabin.radio(c.audio, c.rate);
          await until(end);
          if (p && !quiet() && !stopped) await until(cabin.radio(p.audio, p.rate, cabin.ctx.currentTime + 0.5));
        }
        await sleep(1);
      }
    } finally { busy = false; now = null; }
  }
  return {
    step(obs) {
      if (stopped) return;
      last = obs;
      for (const e of seq.step(obs)) {
        // (the engines whatever the sound: muted now, they must still be running when it is on again)
        if (e.kind === "engines") { (e.key === "start" ? cabin.engineStart() : e.key === "off" ? cabin.enginesOff() : cabin.enginesOn()); continue; }
        // (the taxi clearance rendered now, while the aircraft starts to roll; it plays as soon as it is ready)
        if (e.kind === "atc") { make(ctrlSynth, e.lines[0]); make(crewSynth, e.lines[1]); }
        if (urgent.has(e.id)) {
          // (the take-off before anything still waiting, and the safety briefing stopped if it is being said)
          if (now?.id === "cabin-safety") { cabin.paStop(); cut?.(); }
          const at = queue.findIndex((q) => !urgent.has(q.id));
          queue.splice(at < 0 ? queue.length : at, 0, e);
        } else queue.push(e);
      }
      play();
    },
    stop() { stopped = true; queue.length = 0; cut?.(); },
  };
}

/* the arrival heard at the stand, the departure's mirror: once the aircraft has landed and stands still on a stand's
   lead-in (the taxiway network's own parking places; or, where the network has no stand there, a minute standing still
   after taxiing in), a fixed timeline runs on its own clock, so it carries on when the readings stop (the transponder
   switched off at the gate): the engines run down, the seat belt sign's double chime, "disarm doors", the cabin coming
   alive, the door opened, the deboarding announcement, the cabin emptying. say(key) is the page's PA (its languages,
   voices and chimes); quiet() the sound switched off: each step is skipped then. busy() is true until it has ended */
const ARRIVAL = [[0, "engines"], [5, "belts"], [8, "disarm"], [14, "stir"], [34, "door"], [42, "deboard"], [60, "empty"]];
export function createArrival({ cabin, say = () => {}, quiet = () => false } = {}) {
  let stopAt = null, startedAt = null, endAt = null, timers = [];
  return {
    // o: t (s), ground, gs (kt), v (drawn m/s), here ({ cls } of the network), landed (seen to land, or arriving)
    step(o) {
      if (startedAt != null || !o.landed || !o.ground) return;
      if (o.gs < 1 && o.v < 0.3) stopAt ??= o.t; else stopAt = null;
      const onStand = o.here?.cls === 4;
      if (stopAt == null || !((onStand && o.t - stopAt > 3) || (!o.here && o.t - stopAt > 60))) return;
      begin(o.t);
    },
    // (begun from outside: the readings stopped at the gate before the drawn aircraft had stood still there long)
    start(t = performance.now() / 1000) { if (startedAt == null) begin(t); },
    get started() { return startedAt != null; },
    busy: () => endAt != null && performance.now() < endAt,
    stop() { for (const t of timers) clearTimeout(t); timers = []; endAt = null; },
  };
  function begin(t0) {
    startedAt = t0;
    for (const [s, key] of ARRIVAL) timers.push(setTimeout(() => {
      if (quiet()) return;
      if (key === "engines") cabin.enginesDown();
      else if (key === "belts") cabin.beltsOffChime();
      else if (key === "stir") cabin.cabinStir();
      else if (key === "door") cabin.doorOpen();
      else if (key === "empty") cabin.cabinEmpty();
      else say(key);
    }, s * 1000));
    endAt = performance.now() + (60 + 95) * 1000;
  }
}
