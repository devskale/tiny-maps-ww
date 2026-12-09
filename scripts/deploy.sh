#!/bin/sh
# Build data, give this deploy its own file addresses, write the city pages, upload. Always use this:
# scripts are cached for a year, so an unstamped deploy would leave visitors on old code.
set -e
cd "$(dirname "$0")/.."
# settings of this instance (CLOUDFLARE_ACCOUNT_ID), kept out of the repository
if [ -f .env ]; then set -a; . ./.env; set +a; fi
# the addresses in Austria are built apart and kept out of the repository (scripts/addresses.py): without them a
# right-click on the map names only the street
[ -f site/data/at/a/index.json ] || { echo "no address files in site/data/at/a: run python3 -I scripts/addresses.py first" >&2; exit 1; }
# the offline maps are built apart too, once a month (scripts/offline_build.sh, docs/offline.md): a deploy without them
# would take the packages off the site. OFFLINE=off deploys without them on purpose
if [ "$OFFLINE" != "off" ]; then
  [ -f site/offline/tiles.json ] || { echo "no offline maps in site/offline: run sh scripts/offline_build.sh first (or OFFLINE=off)" >&2; exit 1; }
  [ -d site/offline/t ] || { echo "site/offline/t is missing (or a link to nowhere)" >&2; exit 1; }
fi
# the voice search's speech models are built apart too and kept out of git (scripts/asr_models.py, about 230 MB for its
# eight languages): site/asr a link to them. ASR=off deploys without them (the microphone then says it cannot load)
if [ "$ASR" != "off" ]; then
  [ -f site/asr/manifest.json ] || { echo "no speech models in site/asr: run scripts/asr_models.py first (or ASR=off)" >&2; exit 1; }
fi
python3 -I scripts/build.py "${LUCIDE:-$TMPDIR/lucide/package}" "$@"
# the names of each city for the search's matching (site/match.mjs), from this deploy's data and addresses
python3 -I scripts/names.py
python3 -I scripts/charging.py
# the events' blips (docs/events.md): Stadt Wien's markets and the hand-kept data/events.json; a source that cannot be
# fetched keeps its last download, and a failing step keeps the last site/data/events.json: the deploy goes on
python3 -I scripts/events.py || echo "events not rebuilt: the map keeps the last list" >&2
# the pages' own link-preview pictures, drawn as the relay draws shared links (docs/link-previews.md); a file changes
# only when its picture does, and without the renderer or the map tiles they stay as they are
python3 -I scripts/og_pages.py || echo "link-preview pictures of the pages not redrawn" >&2
# what's new after an update (docs/whats-new.md): the highlights of CHANGELOG.md's newest days for the map's note and
# its list in the settings; a block it cannot read is named and left out, the deploy goes on
python3 -I scripts/whatsnew.py || echo "what's new not written: the map keeps the last one" >&2
python3 -I scripts/stamp.py
python3 -I scripts/pages.py
# the list of packages for this deploy's data (after stamp.py: it names the data version)
if [ "$OFFLINE" = "off" ]; then rm -f site/offline/packs.json; else python3 -I scripts/offline_packs.py manifest; fi
node scripts/sprite.mjs
python3 -I scripts/seo.py
node --check site/app.js
# every deploy is also an update of the phone apps' web part (docs/apps.md, "Updates without the App Store"): the
# apps' bundle made from this stamped site, compared with it, and its signed list in site/app. Signed only where the
# key is (~/.config/tiny-maps/app-update.key, never in git); without it the apps take no update and the site goes out
# as before. APP_UPDATE=off leaves it out. The bundle is about 400 MB: on the disk of the speech models when they are a
# link there, else build/app-bundle
if [ "$APP_UPDATE" != "off" ]; then
  if [ -L site/asr ]; then APPB="${APP_BUNDLE_DIR:-$(dirname "$(readlink -f site/asr)")/app-bundle}"; else APPB="${APP_BUNDLE_DIR:-build/app-bundle}"; fi
  # (an app update that cannot be made never stops the website's deploy: the apps then keep what they have)
  { python3 -I scripts/app_bundle.py "$APPB" --stamped && python3 -I scripts/app_manifest.py "$APPB" site; } || { echo "no app update from this deploy" >&2; rm -rf site/app; }
fi
# the package files may live on another disk, site/offline/t a link to them (OFFLINE_HOME/t), and so may Europe's
# trains, site/data/rail-eu a link to the build scripts/fetch_rail.py made last (RAIL_HOME/site/<build>), and the speech
# models, site/asr a link to ASR_HOME/site (scripts/asr_models.py). wrangler
# does not follow a link, so this deploy's files are put together on that disk: site/ as it is, the linked files in
# place of the links, and wrangler uploads from there (site/ itself stays as it is). rsync copies only what changed,
# wrangler uploads only what Cloudflare does not have yet
ASSETS=site
STAGE=
if [ "$OFFLINE" != "off" ] && [ -L site/offline/t ]; then
  STAGE="$(dirname "$(readlink -f site/offline/t)")/deploy-site"
elif [ -L site/data/rail-eu ]; then
  STAGE="$(dirname "$(dirname "$(readlink -f site/data/rail-eu)")")/deploy-site"
elif [ -L site/asr ]; then
  STAGE="$(dirname "$(readlink -f site/asr)")/deploy-site"
fi
if [ -n "$STAGE" ]; then
  case "$STAGE" in /?*/deploy-site) ;; *) echo "unexpected staging folder: $STAGE" >&2; exit 1 ;; esac
  # (--copy-unsafe-links: a link pointing out of site/, the trains', is copied as the folder it names)
  rsync -a --delete --copy-unsafe-links --exclude /offline/t site/ "$STAGE/"
  if [ "$OFFLINE" != "off" ] && [ -L site/offline/t ]; then
    mkdir -p "$STAGE/offline/t"
    rsync -a --delete "$(readlink -f site/offline/t)/" "$STAGE/offline/t/"
  fi
  ASSETS=$STAGE
fi
# the map must start before anything goes out: the stamped site served here, opened in a browser on its pages with a
# few saved settings (scripts/smoke_start.mjs). A deploy whose map does not start stops here. SMOKE=off skips it
# (only for a deploy that does not touch the site's code, and never by the timer)
if [ "$SMOKE" != "off" ]; then
  DENO="${DENO:-$HOME/.local/share/mise/installs/deno/2.9.8/bin/deno}"
  PW="${PLAYWRIGHT_CORE:-$HOME/Work/vienna-sandbox/node_modules/playwright-core/index.mjs}"
  SMOKE_PORT="${SMOKE_PORT:-9799}"
  DENO_DIR="${DENO_DIR:-$HOME/.cache/deno}" NO_BROWSER=1 AIR=off API=off PORT="$SMOKE_PORT" "$DENO" run -A local/serve.mjs >/dev/null 2>&1 &
  SMOKE_PID=$!
  trap 'kill "$SMOKE_PID" 2>/dev/null || true' EXIT
  i=0; until curl -s -o /dev/null "http://127.0.0.1:$SMOKE_PORT/" || [ $i -ge 60 ]; do sleep 1; i=$((i + 1)); done
  CHROMIUM="${CHROMIUM:-$HOME/.local/bin/secure-chromium}" CHROMIUM_ARGS="${CHROMIUM_ARGS:---secure-local-port={port}}" \
    node scripts/smoke_start.mjs "$PW" "http://127.0.0.1:$SMOKE_PORT" || { echo "the map does not start: not deployed" >&2; exit 1; }
  kill "$SMOKE_PID" 2>/dev/null || true
  trap - EXIT
fi
# Cloudflare's limits for a Worker's files: 20,000 files, 25 MiB each
n=$(find "$ASSETS" -type f | wc -l)
[ "$n" -le 20000 ] || { echo "$n files to upload, more than Cloudflare's 20,000 per deploy" >&2; exit 1; }
big=$(find "$ASSETS" -type f -size +25M | head -n 1)
[ -z "$big" ] || { echo "$big is larger than Cloudflare's 25 MiB per file" >&2; exit 1; }
echo "uploading from $ASSETS: $n files, $(du -sh "$ASSETS" | cut -f1)"
WRANGLER_SEND_METRICS=false npx --yes wrangler@4.169.1 deploy --assets "$ASSETS"
# the API relay on the VPS (relay/api.mjs, api.nenaj.at) runs this same worker.js: after the Worker, the relay gets the
# same file, or the two answer differently. Only when it changed (compared by hash), over the existing SSH connection
# (API_HOST, default vps-xxl; a deploy without SSH, e.g. the train timer, only warns and leaves the relay as it is).
# API_SYNC=off skips it
if [ "$API_SYNC" != "off" ]; then
  API_HOST="${API_HOST:-vps-xxl}"
  here=$(sha256sum worker.js | cut -d' ' -f1)
  there=$(ssh -o BatchMode=yes -o ConnectTimeout=8 "$API_HOST" 'sha256sum /opt/api/worker.js 2>/dev/null' 2>/dev/null | cut -d' ' -f1) || there=""
  if [ -z "$there" ]; then
    echo "API relay: no SSH to $API_HOST, worker.js on the relay not checked (copy it by hand: docs/api-relay.md)" >&2
  elif [ "$here" != "$there" ]; then
    scp -q -o BatchMode=yes worker.js "$API_HOST:/tmp/worker.js.new" \
      && ssh -o BatchMode=yes "$API_HOST" 'sudo -n install -m 644 /tmp/worker.js.new /opt/api/worker.js && rm -f /tmp/worker.js.new && sudo -n systemctl restart api-relay && sleep 3 && systemctl is-active api-relay' \
      && echo "API relay: worker.js updated and restarted" \
      || echo "API relay: updating worker.js failed, the relay runs the old one (docs/api-relay.md)" >&2
  else
    echo "API relay: worker.js already current"
  fi
fi
