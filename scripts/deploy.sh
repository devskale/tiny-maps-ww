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
python3 -I scripts/build.py "${LUCIDE:-$TMPDIR/lucide/package}" "$@"
python3 -I scripts/charging.py
python3 -I scripts/stamp.py
python3 -I scripts/pages.py
# the list of packages for this deploy's data (after stamp.py: it names the data version)
if [ "$OFFLINE" = "off" ]; then rm -f site/offline/packs.json; else python3 -I scripts/offline_packs.py manifest; fi
node scripts/sprite.mjs
python3 -I scripts/seo.py
node --check site/app.js
# the package files may live on another disk, site/offline/t a link to them (OFFLINE_HOME/t), and so may Europe's
# trains, site/data/rail-eu a link to the build scripts/fetch_rail.py made last (RAIL_HOME/site/<build>). wrangler
# does not follow a link, so this deploy's files are put together on that disk: site/ as it is, the linked files in
# place of the links, and wrangler uploads from there (site/ itself stays as it is). rsync copies only what changed,
# wrangler uploads only what Cloudflare does not have yet
ASSETS=site
STAGE=
if [ "$OFFLINE" != "off" ] && [ -L site/offline/t ]; then
  STAGE="$(dirname "$(readlink -f site/offline/t)")/deploy-site"
elif [ -L site/data/rail-eu ]; then
  STAGE="$(dirname "$(dirname "$(readlink -f site/data/rail-eu)")")/deploy-site"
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
# Cloudflare's limits for a Worker's files: 20,000 files, 25 MiB each
n=$(find "$ASSETS" -type f | wc -l)
[ "$n" -le 20000 ] || { echo "$n files to upload, more than Cloudflare's 20,000 per deploy" >&2; exit 1; }
big=$(find "$ASSETS" -type f -size +25M | head -n 1)
[ -z "$big" ] || { echo "$big is larger than Cloudflare's 25 MiB per file" >&2; exit 1; }
echo "uploading from $ASSETS: $n files, $(du -sh "$ASSETS" | cut -f1)"
WRANGLER_SEND_METRICS=false npx --yes wrangler@4.169.1 deploy --assets "$ASSETS"
