// "Hey Maps" while a navigation runs (docs/wake-word.md; Bogen "tiny vienna", page "Komfort"): off until the person
// switches it on. Then the microphone is open only while the navigation runs and the page is in front; the samples go
// to a tiny keyword spotter on the audio thread (site/kws-worklet.js) and nowhere else: nothing is recorded, kept or
// sent. When it hears the word the page is told, rings a short tone and listens for one command
// (site/voice-command.mjs). While the map's own voice speaks, and while a command is being heard, it does not score.
// In the iOS app the page has no microphone of its own: the app's keyword spotter is used where it has one
// (window.__tinymaps.kws, docs/apps.md "Hey Maps in the app"), else the samples the app records are scored here.
const Q = new URL(import.meta.url).search;

// o: { model (the address of the model's JSON), muted() (true while nothing should be scored), onHit(score),
// onState(on), threshold (a number to try, from the settings of a test) }
export function setup(o) {
  let model = null, ctx = null, stream = null, node = null, src = null, timer = 0, on = false, starting = null, kws = null, was = null, native = null;
  const load = () => (model ??= fetch(o.model).then((r) => (r.ok ? r.json() : Promise.reject(new Error("no wake word model")))).then((m) => {
    // (decoded here: the audio thread has no atob)
    for (const k in m.weights) { const bin = atob(m.weights[k].b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); m.weights[k] = { shape: m.weights[k].shape, data: new Float32Array(u.buffer) }; }
    return m;
  }).catch((err) => { model = null; throw err; }));
  const available = () => fetch(o.model, { method: "HEAD" }).then((r) => r.ok, () => false);
  const tick = () => {
    const m = !!o.muted();
    if (m === was) return;
    was = m;
    if (native) native.mute(m); else if (node) node.port.postMessage({ mute: m }); else kws?.mute(m);
  };
  async function start() {
    if (on || starting) return starting;
    return starting = (async () => {
      const app = window.__tinymaps;
      if (app?.kws) {
        // the app's own spotter: it listens in native code and only tells the page when it heard the word
        native = app.kws;
        await native.start((score) => o.onHit(score));
      } else {
        const m = await load();
        if (app?.mic) {
          // (the app records and hands the samples over at 16 kHz: scored on the page)
          const { Kws } = await import(new URL("./kws-worklet.js" + Q, import.meta.url).href);
          kws = new Kws(m, m.sr, o.threshold);
          await app.mic.start((block) => { const hit = kws?.push(block); if (hit) o.onHit(hit.score); });
        } else {
          ctx = new (self.AudioContext || self.webkitAudioContext)();
          stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
          if (ctx.state === "suspended") await ctx.resume().catch(() => {});
          await ctx.audioWorklet.addModule(new URL("./kws-worklet.js" + Q, import.meta.url).href);
          node = new AudioWorkletNode(ctx, "kws", { numberOfOutputs: 0, processorOptions: { model: m, threshold: o.threshold } });
          node.port.onmessage = ({ data }) => { if (data.hit) o.onHit(data.score); else if (data.stats) o.onStats?.(data.stats); };
          src = ctx.createMediaStreamSource(stream); src.connect(node);
        }
      }
      on = true; was = null; tick();
      timer = setInterval(tick, 120);
      o.onState?.(true);
    })().catch((err) => { stop(); throw err; }).finally(() => { starting = null; });
  }
  function stop() {
    clearInterval(timer); timer = 0;
    try { native?.stop(); } catch {}
    native = null;
    if (kws) { try { window.__tinymaps?.mic?.stop(); } catch {} kws = null; }
    try { src?.disconnect(); node?.disconnect(); } catch {}
    if (stream) for (const t of stream.getTracks()) t.stop();
    if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
    ctx = stream = node = src = null;
    if (on) o.onState?.(false);
    on = false;
  }
  return { start, stop, available, get on() { return on; }, stats: () => node?.port.postMessage({ stats: true }) };
}
