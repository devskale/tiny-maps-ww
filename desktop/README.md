# tiny maps launcher

A small window (Tauri 2) that runs the maps on your own computer, opens them in the default browser and sets how
often the Öffis update. Designed in the project's Bogen file; the window is plain HTML, CSS and JS in `ui/`, the rest
is in `src-tauri/src/` (`main.rs`: the window's state, the watchdog and the smoke test; `server.rs`: the map server).

- **The server** is the one in the portable zips: `local/serve.mjs` compiled with Deno, bundled as the sidecar
  `src-tauri/binaries/tiny-maps-server-<target triple>` (Tauri's `externalBin`; not in git, CI compiles it). The
  launcher starts it with `PORT`, `NO_BROWSER=1`, `LIVE_EVERY`, `LIVE_FRESH` and `TINY_MAPS_LAUNCHER=1`. It listens on
  127.0.0.1 only, so no firewall asks about it.
- **The pipe**: with `TINY_MAPS_LAUNCHER=1` the server's stdin is a pipe that only the launcher holds. A line
  `pace 60 20` sets the pace of the running server; when the pipe closes, the launcher is gone (quit, crash, killed,
  on every system) and the server ends by itself. On Windows a job object ends it as well.
- **Ports**: 8787 and 8788 when both are free (also on `[::1]`, where browsers look for `localhost` first), else the
  next free pair up to 8805/8806, else a pair the system says is free. The window says which port was taken and
  why: another program, blocked by the system, or another tiny maps. None free shows the error state.
- **Öffis**: Live 30/10 s, Normal 60/20 s, Sparsam 120/25 s. A new choice goes through the pipe: the server keeps
  running on the same ports, open map tabs read with the new pace from their next reading on.
- **Watchdog**: while the maps run, the launcher watches the server. Its process ending counts at once; not answering
  counts after three misses in a row, and never right after the computer slept. A stop is started again once by
  itself, on the same ports (the window says so); a second stop within two minutes shows the error state with
  "Nochmal starten".
- **A slow first start** (an antivirus program checking the server): after 8 s the window says that it takes longer;
  it waits up to three minutes while the server process lives.
- **Moved while running** (the app moved or updated): a start that cannot find the server any more says so and offers
  to quit, to open it again from its new place.
- **Settings** (pace, open the map at start) are kept in `settings.json` in the app's config folder
  (`at.nenaj.tinymaps`), written to a new file first and then put in place. When the folder cannot be written, the
  window says that the choices apply until quitting.
- **Updates** (`updates.rs`, tauri-plugin-updater): a few seconds after the start and then every 6 hours while it
  is open, the launcher reads `latest.json` of the newest GitHub release. A newer version shows a line in the footer
  with "Aktualisieren" (designed in Bogen, "11 Update im Fuß"); nothing newer or no internet shows nothing. The click
  downloads it while the maps keep running, with the progress on the footer's top line, then stops the map server,
  installs and starts the launcher again. A failed download or install says so in one line, starts the server again
  on the same ports and offers the button again. Every file is checked against the public key in `tauri.conf.json`
  (`requireSignedVersion`: the signature must name the version latest.json announces, so an old release cannot be
  passed off as a new one). Windows: the setup runs passive (a small progress window, no questions) and starts the
  new version itself. AppImage: the file is replaced in place. .deb: installed with `pkexec dpkg -i`, so the system
  asks for the password. macOS: the app bundle is replaced. `"autoUpdate": false` in `settings.json` turns the
  checks off. The zips (portable.yml) do not update themselves.
- **A second start** brings the open window to the front instead of a second launcher, and opens the map only when
  "Karte beim Start öffnen" is on.
- **Language**: the system's language when the map speaks it (the 51 of `site/i18n.js`, matched the same way), else
  English; `TINY_MAPS_LANG=fi` sets it for a test. The words are in `ui/i18n/<language>.js`; German and English are
  the originals. Arabic, Persian, Hebrew and Urdu are laid out from right to left. A word is never broken: labels that
  must stay on one line lose their letter spacing and get smaller, and a language with long lines gets smaller gaps
  (`fitAll` in `launcher.js`).

## Version

The installers carry the release's version: release.yml works out the next tag first and desktop.yml stamps it into
the app (`tauri build --config '{"version":"1.0.7"}'`). The `version` in `src-tauri/tauri.conf.json` and
`Cargo.toml` is only for builds by hand and is not raised per release.

## Build by hand

Needs Rust, Node (for the Tauri CLI), Deno 2.9.8 and on Linux the WebKitGTK 4.1 development files.

    python3 scripts/stamp.py && python3 scripts/pages.py        # in a copy of the repository: see portable.yml
    deno compile -A --no-check --no-config --target x86_64-unknown-linux-gnu --include site \
      --output desktop/src-tauri/binaries/tiny-maps-server-x86_64-unknown-linux-gnu local/serve.mjs
    cd desktop/src-tauri && NO_STRIP=true npx @tauri-apps/cli@2.13.0 build --bundles deb,appimage \
      --config '{"bundle":{"createUpdaterArtifacts":false}}'

The update files need the private key (`TAURI_SIGNING_PRIVATE_KEY`, the key or its path, and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; in CI the repository secrets of the same names). Without it, leave them out as
above. For a test of the updater against a local server, a build can point it elsewhere without touching the config:
`--config '{"version":"1.0.90","plugins":{"updater":{"endpoints":["http://127.0.0.1:8897/latest.json"],"dangerousInsecureTransportProtocol":true}}}'`.

## Test without a person

`TINY_MAPS_SMOKE=1 tiny-maps` opens the window, starts the server, asks for Austria, `/wien` and the world, checks
that nothing listens on the computer's network address, that the window drew the running state in its language,
that a new pace reaches the same server process, that a server stopped from outside comes back by itself on the same
ports and a second stop shows the error, that "Nochmal starten" works, and that the server ends by itself when its
pipe closes; it exits 0 or 1. `TINY_MAPS_SMOKE=hold` stops after the pace and keeps running (to test that killing the
launcher ends the server), `hold-failed` keeps running in the error state (for a picture). `TINY_MAPS_SMOKE=update`
starts, asks the update endpoint and installs what it offers as the click would; the new version starts again with the
same variable, finds nothing newer and exits 0. The other smoke tests never ask for updates. The smoke tests never
open a browser and never read or write the settings. desktop.yml runs them on every system after installing.

`node desktop/check-ui.mjs` draws the window in every language without the app (headless Chromium, or
`--engine webkit`) and checks that it fits; `--words` only checks the words. desktop.yml runs it in WebKit and keeps
the pictures.
