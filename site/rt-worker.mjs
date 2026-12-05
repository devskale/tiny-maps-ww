// Decodes a GTFS-Realtime TripUpdates reading away from the page's own thread (site/rt.mjs; Oslo's is about 900 KB)
// (the module with this worker's own version; a reading that comes before it has loaded waits for it)
const mod = import("./rt.mjs" + self.location.search);
self.onmessage = async (e) => {
  try { self.postMessage((await mod).tripUpdates(e.data)); } catch (err) { self.postMessage({ error: String(err) }); }
};
