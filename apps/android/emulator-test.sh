#!/bin/sh
# The emulator test of .github/workflows/android.yml: installs the debug app, opens Austria, Wien and the world one
# after the other and waits for each map. A debug build writes "map ready: <city>" to the log once boot.js has marked
# the map ready (app.js ran and the map exists), and one line for every answer of /__up/ ("up 200 <host><path> ...").
# Every page leaves a screenshot and the log behind for the workflow's artifact.
#   sh apps/android/emulator-test.sh <debug apk> <folder for screenshots and logs>
set -u
apk=$1
out=$2
app=at.nenaj.tinymaps
fail=0
mkdir -p "$out"

# waits up to $2 seconds for a line of the app's log that contains $1
wait_for() {
  i=0
  while [ "$i" -lt "$2" ]; do
    if adb logcat -d -s TinyMaps | grep -q -- "$1"; then return 0; fi
    sleep 2
    i=$((i + 2))
  done
  return 1
}

# starts the app afresh on a page ("" is Austria) and waits for its map: open_page <page> <city>
open_page() {
  adb shell am force-stop "$app"
  adb logcat -c
  # the launcher's own intent, which the app's intent filter takes; a debug build opens the page it names
  if [ -n "$1" ]; then
    adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER \
      -n "$app/.MainActivity" --es page "$1"
  else
    adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$app/.MainActivity"
  fi
  if wait_for "map ready: $2" 150; then echo "ok: the map of $2 is up"; else echo "FAIL: no map of $2"; fail=1; fi
}

# a screenshot once the tiles had time to come, the page's log, and whether the app crashed: keep_page <name>
keep_page() {
  sleep 10
  adb exec-out screencap -p > "$out/$1.png"
  adb logcat -d > "$out/$1.log"
  if adb logcat -d -b crash | grep -q "$app"; then echo "FAIL: the app crashed on $1"; fail=1; fi
}

# the package manager can still be starting right after the boot
for try in 1 2 3; do
  adb install -r "$apk" && break
  [ "$try" = 3 ] && exit 1
  sleep 15
done

open_page "" oesterreich
keep_page austria

open_page /wien wien
# The live vehicles of Wien come from Wiener Linien through the app's /__up/. A service that is down is no failure of
# the app, so this is only reported
if wait_for "up 200 www.wienerlinien.at" 90; then echo "ok: /__up/ brought an answer of Wiener Linien"
else echo "note: no answer of Wiener Linien through /__up/ within 90 s"; fi
keep_page wien

open_page /welt welt
keep_page world

echo "errors in the pages' consoles (for reading, not counted):"
grep -h " E TinyMaps: console:" "$out"/*.log | head -20
exit "$fail"
