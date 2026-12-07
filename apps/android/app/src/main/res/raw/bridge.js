// tiny maps in the Android app: what the page asks of the app, as in the iOS app (apps/ios/Sources/TinyMaps/bridge.js).
// The app puts it into each of its pages before their own scripts (WebViewCompat.addDocumentStartJavaScript, for the
// app's own origin only) next to the message channel tinymapsNative (addWebMessageListener, same origin only).
// - navigator.share: Android's WebView has none; the system's share sheet instead
// - window.__tinymaps.post(): the page tells the app about a ride along (app.js, docs/apps.md "Riding along");
//   window.__tinymaps.answer(): the app's answers, a "tinymaps" event for the page where no request waits for them
(() => {
  const native = window.tinymapsNative;
  if (!native || window.__tinymaps) return;
  const post = (m) => { try { native.postMessage(JSON.stringify(m)); } catch { /* the app is closing this page */ } };
  let n = 0;
  const waiting = new Map();
  const answers = {
    done: ({ id, ok }) => {
      const w = waiting.get(id);
      if (!w) return;
      waiting.delete(id);
      if (ok) w.resolve(); else w.reject(new DOMException("Share canceled", "AbortError"));
    },
  };
  if (!navigator.share) {
    const share = (data = {}) => {
      try {
        const url = data.url == null ? "" : new URL(String(data.url), location.href).href;
        return new Promise((resolve, reject) => {
          const id = ++n;
          waiting.set(id, { resolve, reject });
          post({ op: "share", id, title: String(data.title ?? ""), text: String(data.text ?? ""), url });
        });
      } catch (e) {
        return Promise.reject(e);
      }
    };
    const canShare = (data) => !!data && ["url", "text", "title"].some((k) => data[k] != null);
    Object.defineProperty(navigator, "share", { value: share, configurable: true, enumerable: true });
    Object.defineProperty(navigator, "canShare", { value: canShare, configurable: true, enumerable: true });
  }
  const event = (m) => window.dispatchEvent(new CustomEvent("tinymaps", { detail: m }));
  const RIDE = /^ride\.[a-z]+$/;
  Object.defineProperty(window, "__tinymaps", { value: Object.freeze({
    answer: (m) => (answers[m?.kind] ? answers[m.kind](m) : event(m)),
    post: (m) => { if (m && RIDE.test(m.op)) post(m); },
  }) });
})();
