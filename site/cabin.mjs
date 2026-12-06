// The sound of flying along (Mitfliegen), all made here with WebAudio: no sound files, so nothing to license.
// - the engines and the cabin by kind: a turbofan's roar and fan whine (the A320neo and 737 MAX with their buzz on
//   spool-up), a wide body deeper, a turboprop's drone at its blade-pass frequency with harmonics, a business jet's
//   rear-engine whine, a helicopter's rotor thump; spooled up on the take-off roll and the climb, steady in cruise,
//   at idle coming down, the reverse thrust's roar on the roll-out, the A320ceo's power transfer unit barking once on
//   the ground after landing; a soft cabin hum under it all
// - the two-tone cabin chime, and a sentence of the map's own voice through a cabin PA: band-pass 300 Hz to 3.4 kHz,
//   a little saturation and room, a click on and off
// - in the cockpit: the autopilot's disconnect cue on final (an Airbus's quick rising trumpet notes, a Boeing's
//   wailing siren, a short two-tone for others) and the height callouts as short tones
// Quiet: the whole of it at about a sixth of full scale. Made only when flying along starts (inside its tap).

const noiseBuf = (ctx, sec, brown = false) => {
  const n = Math.round(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; d[i] = brown ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w; }
  return b;
};
const loop = (ctx, buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };

// the kind of engine sound: by model id (site/aircraft.mjs's SPEC) and class
export function engineKind(model = "", cls = "N", type = "") {
  if (cls === "H" || /^heli/.test(model)) return "heli";
  if (/^(dh8|at[47]|atr|kingair|caravan|pc12|tbm|c172|pa28|da4|single)/i.test(model)) return "prop";
  if (/^biz/.test(model)) return "biz";
  if (cls === "W") return "wide";
  if (/^(A20N|A21N|A19N|B38M|B39M|B3XM|B37M)$/.test(type)) return "neo";
  if (/^(A318|A319|A320|A321)$/.test(type)) return "ceo";
  return "fan";
}

export function createCabin({ volume = 0.16 } = {}) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume?.();
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  const white = noiseBuf(ctx, 2), brown = noiseBuf(ctx, 3, true);
  // the cabin's hum: brown noise below 220 Hz
  const hum = ctx.createGain(), humLp = ctx.createBiquadFilter();
  humLp.type = "lowpass"; humLp.frequency.value = 220; hum.gain.value = 0.35;
  loop(ctx, brown).connect(humLp).connect(hum).connect(master);
  // the engines: a roar (noise, low-passed), a whine (two detuned oscillators through a band-pass), a buzz (the neo's,
  // a sawtooth wobbling), a drone (a turboprop's, a sawtooth at blade-pass), a thump (a rotor's, noise pulsed)
  const roar = ctx.createGain(), roarLp = ctx.createBiquadFilter();
  roarLp.type = "lowpass"; roar.gain.value = 0;
  loop(ctx, white).connect(roarLp).connect(roar).connect(master);
  const whine = ctx.createGain(), whineBp = ctx.createBiquadFilter(), w1 = ctx.createOscillator(), w2 = ctx.createOscillator();
  whineBp.type = "bandpass"; whineBp.Q.value = 6; whine.gain.value = 0;
  w1.type = w2.type = "sawtooth"; w1.connect(whineBp); w2.connect(whineBp); whineBp.connect(whine).connect(master); w1.start(); w2.start();
  const buzz = ctx.createGain(), bz = ctx.createOscillator(), bzLfo = ctx.createOscillator(), bzDepth = ctx.createGain(), bzLp = ctx.createBiquadFilter();
  bz.type = "sawtooth"; bzLfo.frequency.value = 7; bzDepth.gain.value = 12; bzLfo.connect(bzDepth).connect(bz.frequency);
  bzLp.type = "lowpass"; bzLp.frequency.value = 900; buzz.gain.value = 0;
  bz.connect(bzLp).connect(buzz).connect(master); bz.start(); bzLfo.start();
  const drone = ctx.createGain(), dr = ctx.createOscillator(), drLp = ctx.createBiquadFilter();
  dr.type = "sawtooth"; drLp.type = "lowpass"; drLp.frequency.value = 600; drone.gain.value = 0;
  dr.connect(drLp).connect(drone).connect(master); dr.start();
  const thump = ctx.createGain(), thLp = ctx.createBiquadFilter(), thAm = ctx.createGain(), thLfo = ctx.createOscillator(), thDepth = ctx.createGain();
  thLp.type = "lowpass"; thLp.frequency.value = 180; thump.gain.value = 0; thAm.gain.value = 0.5;
  thLfo.type = "square"; thLfo.frequency.value = 21; thDepth.gain.value = 0.5; thLfo.connect(thDepth).connect(thAm.gain);
  loop(ctx, brown).connect(thLp).connect(thAm).connect(thump).connect(master); thLfo.start();

  let kind = "fan", lastPhase = "", rollAt = 0, ptuDone = false;
  const glide = (param, v, t = 1.5) => param.setTargetAtTime(v, ctx.currentTime, t / 3);
  // the engines at a phase: their spool (0 idle .. 1 take-off power), and the reverse on the roll-out
  function phase(p, { ground = false, v = 0 } = {}) {
    const spool = { takeoff: 1, climb: 0.88, cruise: 0.74, descent: 0.3, approach: 0.5, rollout: 0.35, taxi: 0.22, parked: 0.05, goaround: 1 }[p] ?? 0.5;
    const rev = p === "rollout" && ctx.currentTime - rollAt < 14 ? 1 : 0;
    if (p === "rollout" && lastPhase !== "rollout") rollAt = ctx.currentTime;
    const deep = kind === "wide" ? 0.65 : 1, slow = p === "takeoff" || p === "goaround" ? 3 : 6;
    const fan = kind === "fan" || kind === "neo" || kind === "ceo" || kind === "wide" || kind === "biz";
    glide(roar.gain, fan ? (0.25 + 0.75 * spool) * (rev ? 1.6 : 1) * (kind === "biz" ? 0.5 : 1) : kind === "prop" ? 0.25 + 0.3 * spool : 0.3, slow);
    glide(roarLp.frequency, (fan ? 500 + 1600 * spool : 400) * deep, slow);
    const wf = (kind === "biz" ? 3800 : kind === "wide" ? 1500 : 2400) * (0.55 + 0.45 * spool);
    glide(w1.frequency, wf, slow); glide(w2.frequency, wf * 1.006, slow); glide(whineBp.frequency, wf, slow);
    glide(whine.gain, fan ? (kind === "biz" ? 0.16 : 0.07) * (0.3 + spool) : 0, slow);
    // (the neo's and the MAX's buzz: strongest on the spool-up)
    glide(bz.frequency, 140 + 160 * spool, slow); glide(buzz.gain, kind === "neo" && spool > 0.6 ? 0.05 * spool : 0, 2);
    // (a turboprop: 82 to 102 Hz blade-pass at take-off power, a little lower in cruise)
    glide(dr.frequency, 70 + 30 * spool, slow); glide(drone.gain, kind === "prop" ? 0.12 + 0.12 * spool : 0, slow);
    glide(thump.gain, kind === "heli" ? 0.9 : 0, 2);
    glide(hum.gain, ground && p === "parked" ? 0.15 : 0.35, 4);
    // (the A320ceo's power transfer unit barks once on the ground after landing)
    if (kind === "ceo" && p === "taxi" && lastPhase === "rollout" && !ptuDone) { ptuDone = true; bark(); }
    lastPhase = p;
  }
  function bark() {
    const t0 = ctx.currentTime + 0.3;
    for (let k = 0; k < 5; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + k * 0.42;
      o.type = "square"; o.frequency.setValueAtTime(360, t); o.frequency.linearRampToValueAtTime(420, t + 0.18);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.03); g.gain.linearRampToValueAtTime(0, t + 0.22);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.25);
    }
  }
  // the cabin chime: two tones, high then low, as a bell
  function chime(at = ctx.currentTime) {
    for (const [f, t] of [[1046.5, 0], [830.6, 0.55]]) {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o2.frequency.value = f * 2.76; o2.connect(g); o.connect(g); g.connect(master);
      g.gain.setValueAtTime(0, at + t); g.gain.linearRampToValueAtTime(0.5, at + t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + t + 1.6);
      o.start(at + t); o2.start(at + t); o.stop(at + t + 1.7); o2.stop(at + t + 1.7);
    }
    return at + 1.6;
  }
  // a sentence through the cabin PA: a click, the voice band-passed, saturated a little, in a small room, a click
  let room = null;
  function pa(samples, rate, at = ctx.currentTime) {
    if (!room) {
      const n = Math.round(ctx.sampleRate * 0.18), b = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.18)); }
      room = b;
    }
    const buf = ctx.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples instanceof Float32Array ? samples : Float32Array.from(samples), 0);
    const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), sat = ctx.createWaveShaper(), dry = ctx.createGain(), wet = ctx.createGain(), conv = ctx.createConvolver();
    hp.type = "highpass"; hp.frequency.value = 300; lp.type = "lowpass"; lp.frequency.value = 3400;
    const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); }
    sat.curve = curve; conv.buffer = room; dry.gain.value = 2.2; wet.gain.value = 0.5;
    src.buffer = buf;
    src.connect(hp).connect(lp).connect(sat); sat.connect(dry).connect(master); sat.connect(conv).connect(wet).connect(master);
    click(at - 0.05); src.start(at); click(at + buf.duration + 0.05);
    return at + buf.duration + 0.1;
  }
  function click(at) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), b = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.012), ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.2));
    s.buffer = b; g.gain.value = 0.6; s.connect(g).connect(master); s.start(Math.max(ctx.currentTime, at));
  }
  // the autopilot's disconnect cue, once: an Airbus's rising trumpet notes, a Boeing's wailer, else a two-tone
  function apDisconnect(family) {
    const t0 = ctx.currentTime + 0.05, tone = (f, t, d, type = "sawtooth", gain = 0.12) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
      o.type = type; o.frequency.value = f; bp.type = "bandpass"; bp.frequency.value = f * 2; bp.Q.value = 1.5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.02); g.gain.setValueAtTime(gain, t + d - 0.03); g.gain.linearRampToValueAtTime(0, t + d);
      o.connect(bp).connect(g).connect(master); o.start(t); o.stop(t + d + 0.02);
    };
    if (family === "airbus") { for (let r = 0; r < 2; r++) [392, 523, 659, 784].forEach((f, i) => tone(f, t0 + r * 0.62 + i * 0.13, 0.12)); }
    else if (family === "boeing") {
      const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), dep = ctx.createGain();
      o.type = "triangle"; o.frequency.value = 700; lfo.frequency.value = 2.6; dep.gain.value = 220; lfo.connect(dep).connect(o.frequency);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.14, t0 + 0.05); g.gain.setValueAtTime(0.14, t0 + 1.9); g.gain.linearRampToValueAtTime(0, t0 + 2.1);
      o.connect(g).connect(master); o.start(t0); lfo.start(t0); o.stop(t0 + 2.2); lfo.stop(t0 + 2.2);
    } else { tone(880, t0, 0.25, "sine", 0.14); tone(660, t0 + 0.3, 0.25, "sine", 0.14); }
  }
  // a height callout as a short tone (lower the nearer the ground)
  function callout(ft) {
    const t = ctx.currentTime + 0.02, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "square"; o.frequency.value = ft >= 1000 ? 990 : ft >= 500 ? 880 : 660;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.01); g.gain.linearRampToValueAtTime(0, t + (ft >= 500 ? 0.35 : 0.12));
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
  }
  return {
    ctx,
    setKind(k) { kind = k; },
    phase, chime, pa, apDisconnect, callout,
    mute(on) { master.gain.setTargetAtTime(on ? 0 : volume, ctx.currentTime, 0.1); },
    close() { master.gain.setTargetAtTime(0, ctx.currentTime, 0.1); setTimeout(() => ctx.close().catch(() => {}), 600); },
  };
}
