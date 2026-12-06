#!/bin/sh
# The offline maps, once a month (docs/offline.md): Planetiler builds the map tiles from the Geofabrik extracts with
# OpenFreeMap's settings (the same OpenMapTiles schema, so the map's style draws them the same), then
# scripts/offline_packs.py cuts them into the packages under site/offline/. Nothing is fetched from OpenFreeMap's tile
# servers: OSM data from Geofabrik, Natural Earth and the water polygons as Planetiler fetches them, the map's letters
# from OpenFreeMap's self-hosting assets (once).
#
#   OFFLINE_HOME=/a/big/disk sh scripts/offline_build.sh            all packages
#   OFFLINE_HOME=/a/big/disk sh scripts/offline_build.sh austria    only Austria (and its cities)
#
# OFFLINE_HOME holds the tools, the downloads and the builds (about 5 GB; default .offline/ in the repository).
# JAVA: a Java 25 or newer (default: java on the PATH, else the newest JDK under $OFFLINE_HOME/jdk).
# About 15 minutes for Austria on a quiet machine; Norway and Finland take longer (their whole extract is read).
set -e
cd "$(dirname "$0")/.."
HOME_DIR=${OFFLINE_HOME:-$PWD/.offline}
mkdir -p "$HOME_DIR/planetiler" "$HOME_DIR/fonts" "$HOME_DIR/build" "$HOME_DIR/data"
PLANETILER_VERSION=0.11.1
PLANETILER_SHA256=ab583af53394d7e0218b8af209e9beb94138e64089f4cac5d087aac8b56e2d81
JAR="$HOME_DIR/planetiler/planetiler-$PLANETILER_VERSION.jar"

if [ -z "$JAVA" ]; then
  JAVA=$(ls -d "$HOME_DIR"/jdk/jdk-*/bin/java 2>/dev/null | sort -V | tail -n 1)
  [ -n "$JAVA" ] || JAVA=java
fi
"$JAVA" -version 2>&1 | head -n 1
if [ ! -f "$JAR" ]; then
  curl -fsSL -o "$JAR.part" "https://github.com/onthegomap/planetiler/releases/download/v$PLANETILER_VERSION/planetiler.jar"
  echo "$PLANETILER_SHA256  $JAR.part" | sha256sum -c -
  mv "$JAR.part" "$JAR"
fi
# the map's letters, as tiles.openfreemap.org serves them (Noto Sans, SIL Open Font License)
if [ ! -d "$HOME_DIR/fonts/ofm" ]; then
  curl -fsSL -o "$HOME_DIR/fonts/ofm.tar.gz" https://assets.openfreemap.com/fonts/ofm.tar.gz
  tar -xzf "$HOME_DIR/fonts/ofm.tar.gz" -C "$HOME_DIR/fonts"
fi

# one Planetiler run: name, Geofabrik path, extra arguments (a --bounds for a capital: only its city is cut out later)
tiles() {
  name=$1; extract=$2; shift 2
  mkdir -p "$HOME_DIR/build/$name"
  echo "== $name"
  (cd "$HOME_DIR/build/$name" && nice -n 10 "$JAVA" -Xmx4g -DEPSG-HSQL.directory="$HOME_DIR/build/$name/geotools" -jar "$JAR" \
    --area="$name" --osm_url="https://download.geofabrik.de/$extract" --download --download-threads=4 --http-retries=5 \
    --data-dir="$HOME_DIR/build/$name/data" --force --fetch-wikidata --wikidata-cache="$HOME_DIR/data/wikidata-$name.json" \
    --output="$HOME_DIR/build/$name/$name.mbtiles" --storage=mmap --nodemap-type=sortedtable \
    --languages=default,tok --transliterate=false --building-hide-outlines-with-parts=true "$@" > planetiler.log 2>&1) \
    || { tail -n 20 "$HOME_DIR/build/$name/planetiler.log" >&2; exit 1; }
}
tiles austria europe/austria-latest.osm.pbf
CAPITALS=""
if [ "$1" != "austria" ]; then
  # the capitals with live public transport (site/data/feeds.json): their country's extract, cut to the city
  tiles helsinki europe/finland-latest.osm.pbf --bounds=24.5,60.05,25.3,60.35
  tiles oslo europe/norway-latest.osm.pbf --bounds=10.4,59.75,11.1,60.1
  tiles london europe/united-kingdom/england/greater-london-latest.osm.pbf --bounds=-0.4,51.4,0.2,51.62
  CAPITALS="--capital helsinki=$HOME_DIR/build/helsinki/helsinki.mbtiles --capital oslo=$HOME_DIR/build/oslo/oslo.mbtiles --capital london=$HOME_DIR/build/london/london.mbtiles"
fi
# shellcheck disable=SC2086
python3 -I scripts/offline_packs.py tiles --austria "$HOME_DIR/build/austria/austria.mbtiles" $CAPITALS --fonts "$HOME_DIR/fonts/ofm"
python3 -I scripts/offline_packs.py manifest
