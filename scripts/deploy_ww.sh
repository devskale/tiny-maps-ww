#!/bin/sh
# Wiener Wohnen Hausbetreuung's instance on Cloudflare (wrangler.ww.jsonc): the site as this checkout has it, stamped,
# with its pages, uploaded as the Worker "tiny-maps-ww". A lean cousin of scripts/deploy.sh: no rebuild of the cities'
# data, no offline maps, speech models or app update, and never the original's relay (deploy.sh copies worker.js to
# its server: this script must not).
#   before the first time:  npx wrangler login
#   DRY=1 sh scripts/deploy_ww.sh   builds and checks, uploads nothing
set -e
cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi
# the house typeface and logo are not in the repository (scripts/fetch_brand.py)
[ -f site/fonts/brand/WienerMelangeVF.woff2 ] && [ -f site/fonts/brand/logo.svg ] || python3 -I scripts/fetch_brand.py
[ -f site/data/wien/gemeindebauten.roofs.json ] || { echo "no Gemeindebau bodies: run node scripts/gb_roofs.mjs first" >&2; exit 1; }
[ -d site/data/wien/bkm ] || echo "no building model in site/data/wien/bkm (scripts/fetch_bkm.py): the houses come from the map tiles alone" >&2
python3 -I scripts/whatsnew.py || echo "what's new not written" >&2
python3 -I scripts/stamp.py
python3 -I scripts/pages.py
# the list of the Gemeindebauten as a page (site/gb/)
python3 -I scripts/gb_list.py
node scripts/sprite.mjs
node --check site/app.js
node --check worker.js
# Cloudflare's limits for a Worker's files: 20,000 files, 25 MiB each (links are not followed: none expected here)
n=$(find site -type f | wc -l)
[ "$n" -le 20000 ] || { echo "$n files to upload, more than Cloudflare's 20,000 per deploy" >&2; exit 1; }
big=$(find site -type f -size +25M | head -n 1)
[ -z "$big" ] || { echo "$big is larger than Cloudflare's 25 MiB per file" >&2; exit 1; }
echo "site: $n files, $(du -sh site | cut -f1)"
if [ -n "$DRY" ]; then
  WRANGLER_SEND_METRICS=false npx --yes wrangler@4.169.1 deploy --config wrangler.ww.jsonc --dry-run
  exit 0
fi
WRANGLER_SEND_METRICS=false npx --yes wrangler@4.169.1 deploy --config wrangler.ww.jsonc
