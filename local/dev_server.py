#!/usr/bin/env python3
"""The site as plain files for development, without caching: every reload gets the current app.js and modules."""
import functools, http.server, sys
NOSW = b"""// development: the map's service worker keeps code and modules until a new version comes (the ?v= stamp), and a
// checkout under development keeps its stamp: so this one clears its caches and steps aside
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  // (no clients.claim(): once unregistered this worker is no longer the active one, and claiming threw
  // "Only the active worker can claim clients" into every console)
  await self.registration.unregister();
})()));
"""


class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] in ("/sw.js", "/site/sw.js"):
            body = NOSW
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.send_header("Cache-Control", "no-store, must-revalidate")
            self.send_header("Service-Worker-Allowed", "/")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()
    def log_message(self, *a):
        pass
http.server.ThreadingHTTPServer.allow_reuse_address = True
srv = http.server.ThreadingHTTPServer(("0.0.0.0", 8790), functools.partial(H, directory="/home/hans/code/locations/tiny-maps/site"))
srv.serve_forever()
