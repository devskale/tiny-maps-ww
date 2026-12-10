#!/bin/sh
# The offline maps, once a month (docs/offline.md): Planetiler builds the map tiles from the Geofabrik extracts with
# OpenFreeMap's settings (the same OpenMapTiles schema, so the map's style draws them the same), then
# scripts/offline_packs.py cuts them into the packages under site/offline/. Nothing is fetched from OpenFreeMap's tile
# servers: OSM data from Geofabrik, Natural Earth and the water polygons as Planetiler fetches them, the map's letters
# from OpenFreeMap's self-hosting assets (once).
#
#   OFFLINE_HOME=/a/big/disk sh scripts/offline_build.sh            all packages
#   OFFLINE_HOME=/a/big/disk sh scripts/offline_build.sh austria    only Austria (and its cities)
#   OFFLINE_HOME=/a/big/disk sh scripts/offline_build.sh world      the world overview (zoom 0 to 6) as well
#
# The world overview reads the whole planet: about 96 GB downloaded once (aria2c, checked against its MD5), filtered
# with osmium to what zoom 0 to 6 draws (scripts/offline_world_filter.txt, about 14 GB), the planet deleted right
# after, then Planetiler on the filtered file. Needs osmium (OSMIUM=, e.g. a container: "podman run --rm -v
# $OFFLINE_HOME:$OFFLINE_HOME localhost/osmium osmium"), about 110 GB free on OFFLINE_HOME while it runs, an hour or
# two. The other packages are cut again with it, so run it on the same day as the rest.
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
WORLD=""
if [ "$1" = "world" ]; then
  d="$HOME_DIR/build/welt"
  mkdir -p "$d"
  # (the filtered file carries the planet's week: a new month downloads the new planet, a rerun the same day does not)
  planet=$(curl -fsS https://planet.openstreetmap.org/pbf/ | grep -o 'planet-[0-9]*\.osm\.pbf"' | sort -u | tail -n 1 | tr -d '"')
  case "$planet" in planet-[0-9]*.osm.pbf) ;; *) echo "no planet file found" >&2; exit 1 ;; esac
  z6="$d/${planet%.osm.pbf}-z6.osm.pbf"
  if [ ! -f "$z6" ]; then
    md5=$(curl -fsSL "https://planet.openstreetmap.org/pbf/$planet.md5" | cut -d' ' -f1)
    nice -n 10 aria2c -x 8 -s 8 -k 64M --file-allocation=none --summary-interval=300 --checksum="md5=$md5" -d "$d" -o "$planet" \
      "https://planet.openstreetmap.org/pbf/$planet" "https://ftp.fau.de/osm-planet/pbf/$planet"
    # (the filter beside the planet: an osmium in a container sees only OFFLINE_HOME)
    cp scripts/offline_world_filter.txt "$d/filter.txt"
    nice -n 10 ${OSMIUM:-osmium} tags-filter "$d/$planet" -e "$d/filter.txt" -o "$z6" --overwrite
    rm -f "$d/$planet"
  fi
  # (without fetching Wikidata: for the whole planet that is hours of waiting on its rate limit; the names already in
  # the cache are used, the rest come from OpenStreetMap's own name:xx tags)
  (cd "$d" && nice -n 10 "$JAVA" -Xmx24g -DEPSG-HSQL.directory="$d/geotools" -jar "$JAR" --osm-path="$z6" \
    --download --download-threads=4 --data-dir="$d/data" --force --wikidata-cache="$HOME_DIR/data/wikidata-welt.json" \
    --output="$d/welt.mbtiles" --maxzoom=6 --storage=mmap --nodemap-type=sparsearray \
    --languages=default,tok --transliterate=false --building-hide-outlines-with-parts=true > planetiler.log 2>&1) \
    || { tail -n 20 "$d/planetiler.log" >&2; exit 1; }
  WORLD="--world $d/welt.mbtiles"
fi
tiles austria europe/austria-latest.osm.pbf
CAPITALS=""
if [ "$1" != "austria" ]; then
  # the capitals with live public transport (site/data/feeds.json): their country's extract, cut to the city
  tiles helsinki europe/finland-latest.osm.pbf --bounds=24.5,60.05,25.3,60.35
  tiles oslo europe/norway-latest.osm.pbf --bounds=10.4,59.75,11.1,60.1
  tiles london europe/united-kingdom/england/greater-london-latest.osm.pbf --bounds=-0.4,51.4,0.2,51.62
  tiles zagreb europe/croatia-latest.osm.pbf --bounds=15.75,45.7,16.3,45.95
  tiles krefeld europe/germany/nordrhein-westfalen/duesseldorf-regbez/duesseldorf-regbez-latest.osm.pbf --bounds=6.4,51.22,6.77,51.48
  tiles berlin europe/germany/berlin-latest.osm.pbf --bounds=13.05,52.32,13.8,52.7
  CAPITALS="--capital helsinki=$HOME_DIR/build/helsinki/helsinki.mbtiles --capital oslo=$HOME_DIR/build/oslo/oslo.mbtiles --capital london=$HOME_DIR/build/london/london.mbtiles --capital zagreb=$HOME_DIR/build/zagreb/zagreb.mbtiles --capital krefeld=$HOME_DIR/build/krefeld/krefeld.mbtiles --capital berlin=$HOME_DIR/build/berlin/berlin.mbtiles"
fi
# shellcheck disable=SC2086
python3 -I scripts/offline_packs.py tiles --austria "$HOME_DIR/build/austria/austria.mbtiles" $CAPITALS $WORLD --fonts "$HOME_DIR/fonts/ofm"
python3 -I scripts/offline_packs.py manifest
