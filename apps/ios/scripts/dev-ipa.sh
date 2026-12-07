#!/usr/bin/env bash
# A signed development build of the iOS app with its widget extension (docs/apps.md, "Dynamic Island and Live
# Activities"): the web bundle, xtool's build, the App Intents metadata for the app and for the extension, the
# development signature for both (omarchy-apple-dev tools/sign-dev.sh) and a check of what came out.
#   apps/ios/scripts/dev-ipa.sh OUT.ipa
# It builds in a copy of apps/ios under WORK, so the checkout stays as it is. What it needs from the machine:
#   WORK      where to build (default /mnt/linux-data/tiny-maps-build/island; big, not on the system disk)
#   TOOLKIT   the omarchy-apple-dev checkout (tools/appintentsmeta.py, tools/sign-dev.sh)
#   SDK       the iPhoneOS SDK of xtool's Swift SDK
#   SSU       Xcode's SiriSSUKitModel resources (the folder with prefix/ and standardAppShortcutNegatives/)
#   DEV       key.pem, cert.der and one <bundle id>.mobileprovision per bundle (tools/provision-dev.py writes them)
#   DATA      a site/ folder with the data that is not in the repository (scripts/app_bundle.py --data)
#   CONFIG    debug (default) or release
#   WEB       a finished bundle to take instead of building one (a folder as scripts/app_bundle.py writes it)
#   SIGN      no: stop before the signature (the build and the metadata only; OUT.ipa is not written)
set -euo pipefail
out=${1:?usage: dev-ipa.sh OUT.ipa}
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/../.." && pwd)
WORK=${WORK:-/mnt/linux-data/tiny-maps-build/island}
TOOLKIT=${TOOLKIT:-$(ls -d "$HOME"/.local/share/tomacco/apple-dev/checkout/*/ | head -1)}
SDK=${SDK:-$(ls -d "$HOME"/.config/swiftpm/swift-sdks/darwin.artifactbundle/Developer/Platforms/iPhoneOS.platform/Developer/SDKs/iPhoneOS*.sdk | head -1)}
SSU=${SSU:-/mnt/linux-data/tiny-maps-build/ios/SiriSSUKitModel}
DEV=${DEV:-$HOME/.config/omarchy-apple-dev/development}
DATA=${DATA:-$HOME/Work/tiny-vienna/site}
CONFIG=${CONFIG:-debug}
# (rcodesign lives in the toolkit's own home; last on the path, so its older xtool is not the one that builds)
export PATH="$HOME/.local/share/swiftly/bin:$PATH:$HOME/.local/share/tomacco/apple-dev/home/.local/bin"
# (the signed copies are some hundred MB each: next to the build, not in /tmp. They stay there, sign-dev.sh's and
# the one checked below: clear WORK/tmp by hand now and then)
export TMPDIR=$WORK/tmp
mkdir -p "$TMPDIR"
app_id=at.nenaj.tinymaps
live_id=at.nenaj.tinymaps.LiveActivity

# before any long step: without the extension's profile the signature cannot be made
for id in $app_id $live_id; do
  [ "${SIGN:-yes}" = no ] || [ -f "$DEV/$id.mobileprovision" ] || { echo "no profile for $id in $DEV (tools/provision-dev.py --bundle-id $id)" >&2; exit 1; }
done

src=$WORK/apps/ios
mkdir -p "$src"
rsync -a --delete --exclude .build --exclude xtool --exclude Web --exclude .bsp "$here/" "$src/"
cp "$repo/apps/icon-1024.png" "$WORK/apps/icon-1024.png"
if [ -n "${WEB:-}" ]; then rsync -a --delete "$WEB/" "$src/Web/"
else (cd "$repo" && python3 -I scripts/app_bundle.py "$src/Web" --data "$DATA"); fi

cd "$src"
[ "$CONFIG" = release ] && xtool dev build --configuration release || xtool dev build
app=$src/xtool/TinyMaps.app
appex=$app/PlugIns/TinyMapsLive.appex
# (an extension the linker emptied is about 49 KB: see Package.swift, "-u _main")
[ "$(stat -c %s "$appex/TinyMapsLive")" -gt 200000 ] || { echo "the extension has no code in it" >&2; exit 1; }

# App Intents metadata: Siri's sentences for the app, the island's buttons for both
inter=$src/.build/out/Intermediates.noindex/TinyMaps.build/$([ "$CONFIG" = release ] && echo Release || echo Debug)-iphoneos
meta() { # module, bundle id, bundle dir, binary name
  python3 -I "$TOOLKIT/tools/appintentsmeta.py" --module-name "$1" --bundle-identifier "$2" --output "$3" --binary-file "$3/$4" \
    --sdk-root "$SDK" --xcode-version 27B52 --ssu-resources "$SSU" --const-values "$inter/$1-t.build/Objects-normal/arm64/"*.swiftconstvalues
}
meta TinyMaps $app_id "$app" TinyMaps
meta TinyMapsLive $live_id "$appex" TinyMapsLive
[ -f "$appex/Metadata.appintents/extract.actionsdata" ] || { echo "no App Intents metadata in the extension" >&2; exit 1; }

[ "${SIGN:-yes}" = no ] && { echo "built, not signed: $app"; exit 0; }
# the extension first, then the app around it
bash "$TOOLKIT/tools/sign-dev.sh" "$app" "$out" "$DEV"

# what came out: both bundles signed for their own id by the same team, each with its profile, the extension inside
check=$(mktemp -d)
unzip -q "$out" -d "$check"
python3 -I - "$check/Payload/TinyMaps.app" $app_id $live_id <<'PY'
import plistlib, subprocess, sys
app, app_id, live_id = sys.argv[1:]
def profile(path):
    raw = open(path, "rb").read()
    return plistlib.loads(raw[raw.index(b"<?xml"):raw.rindex(b"</plist>") + 8])
teams = set()
for bundle, want in ((app, app_id), (app + "/PlugIns/TinyMapsLive.appex", live_id)):
    info = plistlib.load(open(bundle + "/Info.plist", "rb"))
    p = profile(bundle + "/embedded.mobileprovision")
    ent = p["Entitlements"]
    team = p["TeamIdentifier"][0]
    teams.add(team)
    assert info["CFBundleIdentifier"] == want, (info["CFBundleIdentifier"], want)
    assert ent["application-identifier"] == f"{team}.{want}", ent["application-identifier"]
    sig = subprocess.run(["rcodesign", "print-signature-info", bundle], capture_output=True, text=True).stdout
    assert f"{team}.{want}" in sig or want in sig, f"{want}: not in its signature"
    assert open(bundle + "/_CodeSignature/CodeResources", "rb").read(5) == b"<?xml", f"{want}: no sealed resources"
    print(f"{want}: profile {p['Name']!r}, team {team}, {len(p.get('ProvisionedDevices', []))} device(s), until {p['ExpirationDate']:%Y-%m-%d}, version {info['CFBundleShortVersionString']} ({info['CFBundleVersion']})")
assert len(teams) == 1, teams
a, e = (plistlib.load(open(b + "/Info.plist", "rb")) for b in (app, app + "/PlugIns/TinyMapsLive.appex"))
assert (a["CFBundleShortVersionString"], a["CFBundleVersion"]) == (e["CFBundleShortVersionString"], e["CFBundleVersion"]), "the extension's version differs from the app's"
print("signed:", sys.argv[1])
PY
echo "wrote $out (the copy that was checked stays in $check)"
