#!/bin/sh
# Twice a week (scripts/systemd/tiny-maps-rail.timer, docs/trains-europe.md): Europe's trains rebuilt
# (scripts/rail_europe.py checks the build and links it only when it is good, else keeps the old one and sends an ntfy
# note), then, when a new build was linked, deployed with scripts/deploy.sh. Deployed only from a clean checkout of
# main that matches origin/main, so no half-done work of anyone else goes out with it; otherwise the new build stays
# linked for the next deploy and a note says why it was not deployed.
#   RAIL_HOME=/mnt/linux-data/tiny-maps/rail-eu sh scripts/rail_update.sh
#   NO_DEPLOY=1   build only
set -e
cd "$(dirname "$0")/.."
export RAIL_HOME="${RAIL_HOME:-/mnt/linux-data/tiny-maps/rail-eu}"
before=$(readlink site/data/rail-eu 2>/dev/null || true)
python3 -I scripts/rail_europe.py || exit 0
after=$(readlink site/data/rail-eu 2>/dev/null || true)
[ "$before" != "$after" ] || exit 0
[ -z "$NO_DEPLOY" ] || exit 0
why=
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || why="the checkout is not on main"
# (the charging stations in site/data, the cities' and Austria's cells, are refreshed by every deploy,
# scripts/charging.py: those changes alone do not count, the next deploy writes them again; the trains' own data does)
[ -n "$why" ] || [ -z "$(git status --porcelain --untracked-files=no | grep -v ' site/data/' ; git status --porcelain --untracked-files=no -- site/data/rail)" ] || why="the checkout has changes"
if [ -z "$why" ]; then
  git fetch -q origin main || why="git fetch failed"
fi
[ -n "$why" ] || [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || why="main differs from origin/main"
if [ -n "$why" ]; then
  python3 -I scripts/rail_europe.py note "Züge Europa: nicht deployt" "Neuer Fahrplan ist gebaut und verlinkt, aber $why."
  exit 0
fi
if ! sh scripts/deploy.sh; then
  python3 -I scripts/rail_europe.py note "Züge Europa: Deploy fehlgeschlagen" "scripts/deploy.sh brach ab; die Seite hat den alten Fahrplan."
fi
# (deploy.sh stamps these tracked files: back to the repository's state)
git checkout -- site/_headers site/boot.js site/index.html site/sw.js site/pixel/index.html site/app.js site/move.html site/move.js
