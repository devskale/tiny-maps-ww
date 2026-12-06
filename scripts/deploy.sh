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
# would take the packages off the site. OFFLINE=off deploys without them on purpose. wrangler skips a linked folder,
# so the package files must be real files here
if [ "$OFFLINE" != "off" ]; then
  [ -f site/offline/tiles.json ] || { echo "no offline maps in site/offline: run sh scripts/offline_build.sh first (or OFFLINE=off)" >&2; exit 1; }
  [ ! -L site/offline/t ] || { echo "site/offline/t is a link, which wrangler does not upload: copy the files in" >&2; exit 1; }
fi
python3 -I scripts/build.py "${LUCIDE:-$TMPDIR/lucide/package}" "$@"
python3 -I scripts/charging.py
python3 -I scripts/stamp.py
python3 -I scripts/pages.py
# the list of packages for this deploy's data (after stamp.py: it names the data version)
if [ "$OFFLINE" = "off" ]; then rm -f site/offline/packs.json; else python3 -I scripts/offline_packs.py manifest; fi
node scripts/sprite.mjs
python3 -I scripts/seo.py
node --check site/app.js
# Cloudflare's limit for a Worker's files: 20,000 (and 25 MiB each, which wrangler checks itself)
n=$(find site -type f | wc -l)
[ "$n" -le 20000 ] || { echo "$n files in site/, more than Cloudflare's 20,000 per deploy" >&2; exit 1; }
WRANGLER_SEND_METRICS=false npx --yes wrangler@4.169.1 deploy
