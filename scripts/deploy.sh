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
python3 -I scripts/build.py "${LUCIDE:-$TMPDIR/lucide/package}" "$@"
python3 -I scripts/charging.py
python3 -I scripts/stamp.py
python3 -I scripts/pages.py
node scripts/sprite.mjs
python3 -I scripts/seo.py
node --check site/app.js
WRANGLER_SEND_METRICS=false npx --yes wrangler@4.169.1 deploy
