# Contributing

Thanks for taking the time. tiny maps is a small project run by one person, so short and concrete reports help most.

## Wrong or missing places

The places come from OpenStreetMap. Fix them there ([fix the map](https://www.openstreetmap.org/fixthemap)) and the
maps pick the change up with the next data build. That helps every other map that uses OpenStreetMap too.

## Bugs and ideas

Open an issue with the template. For a bug, the link from the address bar is the most useful detail: it holds the city,
the position and the filters. Add the device and browser, and a screenshot if something looks wrong.

## Pull requests

1. Keep a change focused on one thing.
2. Run the checks that CI runs:
   ```sh
   for f in worker.js site/*.js site/tts/voca.mjs scripts/*.mjs; do node --check "$f"; done
   python3 -m py_compile scripts/*.py
   ```
3. For anything visible, look at it at 360, 768 and 1440 px wide and on a phone in landscape
   (`node scripts/shots.mjs <playwright-core dir> <url> <out dir>` takes the screenshots).
4. Describe what changes for someone using the map.

The page has no build step: edit `site/app.js` and reload. Data changes go through `scripts/build.py`.
