// The English voice: tiny-voca by n4ze3m (github.com/n4ze3m/tiny-voca, Apache-2.0) in its plain JavaScript form, with
// its phonemizer dizione (Apache-2.0, dictionary from CMUdict). One GGUF file of 8 MB holds the model and the
// phonemizer tables; no ONNX Runtime and no WebAssembly. Same shape as voca.mjs: load(), then synthesize(text).
const BASE = new URL('./en/', import.meta.url).href;
const Q = new URL(import.meta.url).search;   // this file's ?v= (content version): /tts/ files are kept a year, so updates need new addresses

export async function load() {
  const [{ readGGUF, TinyVoca }, { fromGGUF }, bytes] = await Promise.all([
    import(BASE + 'tiny-voca.js' + Q), import(BASE + 'dizione/engine.js' + Q),
    fetch(BASE + 'tiny-voca-en.gguf' + Q).then((r) => { if (!r.ok) throw new Error('voice ' + r.status); return r.arrayBuffer(); }),
  ]);
  const file = readGGUF(bytes), voca = new TinyVoca(file), phonemizer = await fromGGUF(file);
  return {
    rate: 24000,
    // F2: the female voice, like the German one
    async synthesize(text) {
      const { ids, stress } = phonemizer.phonemize(text);
      const { audio } = voca.synthesize(ids, stress, { voice: 'F2' });
      let peak = 0; for (const s of audio) peak = Math.max(peak, Math.abs(s));
      if (peak > 0.99) for (let i = 0; i < audio.length; i++) audio[i] *= 0.99 / peak;
      return { audio, rate: 24000 };
    },
  };
}
