#!/bin/sh
# The geocoder's index, new (docs/geocoder.md): run by geocoder-update.timer every week as the user geocoder.
#
#   update.sh            fetch what is new (OpenStreetMap through GraphHopper's weekly Photon export of Austria; the
#                        address register when its copy is four weeks old and the BEV has a newer one), build an index,
#                        check it, switch to it; the service (geocoder.service) loads it within 30 s, without a restart
#   update.sh --force    build and switch even when nothing is new
#   update.sh rollback   back to the index before (the service follows within 30 s)
#   update.sh status     which index is in use, which one is the one before
#
# Two slots, releases/a.idx and releases/b.idx: a new index is built in work/, checked there and moved into the slot not
# in use, then current.idx points at it and previous.idx at the one before. Nothing is ever deleted but the build's own
# files of fixed names in work/. A build or a check that fails leaves the index in use as it was.
set -eu
umask 027
cd /var/lib/geocoder
BIN=/opt/geocoder/bin/geocoder
DUMP_URL=https://download1.graphhopper.com/public/europe/austria/photon-dump-austria-1.0-latest.jsonl.zst
BEV_URL=https://data.bev.gv.at/download/Adressregister/Adresse_Relationale_Tabellen_Stichtagsdaten.zip
UA="nenaj-maps-geocoder/1.0 (+https://github.com/marselnenaj/tiny-maps)"
HEALTH=http://127.0.0.1:8789/health
mkdir -p dl releases work

say() { echo "geocoder update: $*"; }
slot_of() { readlink "$1" 2>/dev/null || true; }

switch_to() {   # switch_to <releases/x.idx>: current.idx at it, previous.idx at the one in use before
  old=$(slot_of current.idx)
  ln -sfn "$1" current.idx.new && mv -T current.idx.new current.idx
  if [ -n "$old" ] && [ "$old" != "$1" ]; then ln -sfn "$old" previous.idx.new && mv -T previous.idx.new previous.idx; fi
}

wait_for() {   # wait_for <releases/x.idx>: the service has loaded it (it looks every 30 s); 1 when not in 150 s
  want=$(readlink -f "$1")
  i=0
  while [ $i -lt 30 ]; do
    if curl -fsS --max-time 3 "$HEALTH" 2>/dev/null | grep -q "\"file\":\"$want\""; then return 0; fi
    sleep 5; i=$((i + 1))
  done
  return 1
}

case "${1:-}" in
  status)
    echo "current:  $(slot_of current.idx)"
    echo "previous: $(slot_of previous.idx)"
    curl -fsS --max-time 3 "$HEALTH" || echo "(the service does not answer)"
    echo
    exit 0 ;;
  rollback)
    prev=$(slot_of previous.idx)
    [ -n "$prev" ] && [ -f "$prev" ] || { say "no index before this one"; exit 1; }
    switch_to "$prev"
    say "back to $prev"
    if systemctl is-active --quiet geocoder.service; then wait_for current.idx && say "the service uses it" || say "the service has not switched yet: journalctl -u geocoder"; fi
    exit 0 ;;
esac

# ---- what is new
new=0
check_zst() { zstd -tq "$1"; }
check_zip() { python3 -I -c 'import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
assert {"ADRESSE.csv", "STRASSE.csv", "GEMEINDE.csv", "Aktualitaetsstand.txt"} <= set(z.namelist())' "$1"; }
# fetch <url> <file> <check>: only when the server has a newer copy (If-Modified-Since). 0: a new copy, checked, in
# place; 1: nothing newer; 2: the download failed or came damaged (the copy here stays as it was)
fetch() {
  rm -f dl/fetch.part
  if ! curl -fsSL -A "$UA" --retry 3 --retry-delay 30 --max-time 3600 --remote-time -z "$2" -o dl/fetch.part "$1"; then
    rm -f dl/fetch.part; say "download failed: $1"; return 2
  fi
  [ -s dl/fetch.part ] || { rm -f dl/fetch.part; return 1; }
  if ! "$3" dl/fetch.part; then rm -f dl/fetch.part; say "download damaged: $1"; return 2; fi
  mv -f dl/fetch.part "$2"
}
rc=0; fetch "$DUMP_URL" dl/dump.jsonl.zst check_zst || rc=$?
[ "$rc" = 0 ] && { new=1; say "new OpenStreetMap export"; }
[ "$rc" = 2 ] && [ ! -s dl/dump.jsonl.zst ] && exit 1
# (the register comes twice a year: asked only when the copy here is four weeks old; the next question four weeks
# after an answer, at once again after a failure)
if [ ! -s dl/bev.zip ] || [ -n "$(find dl/bev.zip -mtime +28)" ]; then
  rc=0; fetch "$BEV_URL" dl/bev.zip check_zip || rc=$?
  [ "$rc" = 0 ] && { new=1; say "new address register"; }
  [ "$rc" != 2 ] && [ -s dl/bev.zip ] && touch dl/bev.zip
fi
[ -s dl/dump.jsonl.zst ] && [ -s dl/bev.zip ] || { say "downloads missing"; exit 1; }
if [ "$new" = 0 ] && [ -f current.idx ] && [ "${1:-}" != "--force" ]; then say "nothing new"; exit 0; fi
check_zst dl/dump.jsonl.zst || { say "the export is damaged"; exit 1; }

# ---- build, in work/
rm -f work/ADRESSE.csv work/STRASSE.csv work/GEMEINDE.csv work/Aktualitaetsstand.txt work/new.idx work/new.idx.part
python3 -I -c 'import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
for n in ("ADRESSE.csv", "STRASSE.csv", "GEMEINDE.csv", "Aktualitaetsstand.txt"): z.extract(n, sys.argv[2])' dl/bev.zip work
stamp=$(date -u +%Y%m%dT%H%M%SZ)
border=""
[ -f /opt/geocoder/border_places.tsv ] && border="--border /opt/geocoder/border_places.tsv"
# (the places beyond the border are a file of the repository: scripts/geocoder_border.py, run now and then)
# shellcheck disable=SC2086
zstd -dc dl/dump.jsonl.zst | "$BIN" build --bev work --dump - $border --out work/new.idx --stamp "$stamp"
rm -f work/ADRESSE.csv work/STRASSE.csv work/GEMEINDE.csv work/Aktualitaetsstand.txt

# ---- check: the smoke questions, and no index much smaller than the one in use
if ! "$BIN" check --data work/new.idx; then say "the new index failed its check; the one in use stays"; rm -f work/new.idx; exit 1; fi
if [ -f current.idx ]; then
  size_new=$(stat -c %s work/new.idx); size_now=$(stat -Lc %s current.idx)
  if [ "$size_new" -lt $((size_now * 9 / 10)) ]; then say "the new index is much smaller ($size_new < $size_now bytes); the one in use stays"; rm -f work/new.idx; exit 1; fi
fi

# ---- switch: into the slot not in use, then the link
target=releases/a.idx
[ "$(slot_of current.idx)" = releases/a.idx ] && target=releases/b.idx
mv -f work/new.idx "$target"
had=$(slot_of current.idx)
switch_to "$target"
say "switched to $target ($stamp)"
if systemctl is-active --quiet geocoder.service; then
  if wait_for current.idx; then say "the service uses it"
  elif [ -n "$had" ]; then
    switch_to "$had"
    say "the service did not take the new index in 150 s: back to $had"; exit 1
  fi
fi
