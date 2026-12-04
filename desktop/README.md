# tiny maps launcher

A small window (Tauri 2) that runs the maps on your own computer, opens them in the default browser and sets how
often the Öffis update. Designed in Bogen (file "tiny vienna", page "Desktop launcher"); the window is plain HTML, CSS
and JS in `ui/`, the rest is `src-tauri/src/` (about 600 lines of Rust).

- **The server** is the one in the portable zips: `local/serve.mjs` compiled with Deno, unchanged, bundled as the
  sidecar `src-tauri/binaries/tiny-maps-server-<target triple>` (Tauri's `externalBin`; not in git, CI compiles it).
  The launcher starts it with `PORT`, `NO_BROWSER=1`, `LIVE_EVERY` and `LIVE_FRESH`.
- **Ports**: 8787 and 8788 when both are free, else the next free pair up to 8805/8806; none free shows the error
  state with the system's own message.
- **Öffis**: Live 30/10 s, Normal 60/20 s, Sparsam 120/25 s (`LIVE_EVERY`/`LIVE_FRESH`). A new choice starts the
  server again on the same ports; open map tabs pick up the new pace with their next reading.
- **Settings** (pace, open the map at start) are kept in `settings.json` in the app's config folder
  (`at.nenaj.tinymaps`).
- **Never left running**: Beenden or closing the window stops the server. When the launcher crashes or is killed the
  server ends too: on Windows through a job object that the system closes with the launcher, on macOS and Linux
  through a small guard (the launcher itself, started with `TINY_MAPS_GUARD`) that stops the server as soon as the
  launcher is gone. Tauri's own sidecar handling only covers a normal quit.
- **A second start** brings the open window to the front and opens the map, instead of a second launcher.
- **Language**: German when the system language is German, English otherwise.

## Version

The installers carry the release's version: release.yml works out the next tag first and desktop.yml stamps it into
the app (`tauri build --config '{"version":"1.0.7"}'`). The `version` in `src-tauri/tauri.conf.json` and
`Cargo.toml` is only for builds by hand and is not raised per release.

## Build by hand

Needs Rust, Node (for the Tauri CLI), Deno 2.9.8 and on Linux the WebKitGTK 4.1 development files.

    python3 scripts/stamp.py && python3 scripts/pages.py        # in a copy of the repository: see portable.yml
    deno compile -A --no-check --no-config --target x86_64-unknown-linux-gnu --include site \
      --output desktop/src-tauri/binaries/tiny-maps-server-x86_64-unknown-linux-gnu local/serve.mjs
    cd desktop/src-tauri && NO_STRIP=true npx @tauri-apps/cli@2.13.0 build --bundles deb,appimage

## Test without a person

`TINY_MAPS_SMOKE=1 tiny-maps` opens the window, starts the server, asks for Austria, `/wien` and the world, checks
that the window shows the running state, switches the Öffis to Normal and checks that the server runs again with
60/20 s on the same ports, quits, checks that the server is gone, and exits 0 or 1. `TINY_MAPS_SMOKE=hold` does the
same checks and keeps running, to test that killing the launcher ends the server. The smoke test never opens a
browser and never reads or writes the settings. desktop.yml runs both on every system after installing.
