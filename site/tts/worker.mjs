// The voice in a thread of its own: the speech model takes a moment per sentence, and on the page's own thread that
// moment froze the map (the navigation dot stood still while an announcement was made). Any voice module with
// load() and synthesize(text, speaker, pick) works here (pick: the voice and pace chosen in the settings, { voice, rate }): app.js names it, this file loads it and answers with the samples.
let engine = null, chain = Promise.resolve();
self.onmessage = ({ data }) => {
  if (data.type === 'load') {
    // (only a voice module of this site, under /tts/: the address comes in a message, never code from elsewhere)
    let url = null;
    try { url = new URL(data.url, self.location.href); } catch {}
    if (!url || url.origin !== self.location.origin || !url.pathname.startsWith('/tts/')) {
      self.postMessage({ type: 'error', message: 'not a voice of this site' });
      return;
    }
    import(url.href).then((m) => m.load()).then((e) => { engine = e; self.postMessage({ type: 'ready' }); })
      .catch((err) => self.postMessage({ type: 'error', message: String(err?.message || err) }));
    return;
  }
  if (data.type !== 'say') return;
  // one sentence after another, as the page asks for them
  chain = chain.then(async () => {
    try {
      const { audio, rate } = await engine.synthesize(data.text, data.speaker ?? 0, data.pick ?? undefined);
      // a copy of its own (the samples may sit in the model's WebAssembly memory), handed over without copying again
      const out = Float32Array.from(audio);
      self.postMessage({ type: 'audio', id: data.id, audio: out, rate }, [out.buffer]);
    } catch (err) { self.postMessage({ type: 'audio', id: data.id, error: String(err?.message || err) }); }
  });
};
