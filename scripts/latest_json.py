#!/usr/bin/env python3
"""latest.json for the launcher's updater (desktop.yml, job updates): which file each system installs, and its signature.

    python3 -I scripts/latest_json.py <dir with the .sig files> <version> <owner/repo>

Reads the .sig files that `tauri build` wrote next to the installers (signed with TAURI_SIGNING_PRIVATE_KEY), with the
installers' fixed names plus .sig; desktop.yml keeps them only for the installers that passed their test. Writes
<dir>/latest.json: version, notes, pub_date and one entry per system, each
pointing at the asset of release v<version>. A system without its file or signature is left out (an entry must be
complete, or the updater rejects the whole file); the others still update. With no system at all no file is written.

The keys: the updater (tauri-plugin-updater 2.14) looks for "<os>-<arch>-<bundle>" first, then "<os>-<arch>". On
Linux the plain key would give a .deb install the AppImage (which it cannot install), so it is written only when the
.deb of that system is there too, and its own "-deb" key catches every .deb launcher first.
"""
import json, os, sys, time

# (fixed name, the updater's os-arch, bundle key)
FILES = [
    ("tiny-maps-windows-x64-setup.exe", "windows-x86_64", "nsis"),
    ("tiny-maps-macos-arm64.app.tar.gz", "darwin-aarch64", "app"),
    ("tiny-maps-macos-x64.app.tar.gz", "darwin-x86_64", "app"),
    ("tiny-maps-linux-x64.AppImage", "linux-x86_64", "appimage"),
    ("tiny-maps-linux-x64.deb", "linux-x86_64", "deb"),
    ("tiny-maps-linux-arm64.AppImage", "linux-aarch64", "appimage"),
    ("tiny-maps-linux-arm64.deb", "linux-aarch64", "deb"),
]


def main(folder, version, repo):
    version = version.lstrip("v")
    tag = f"v{version}"
    found, missing = {}, []
    for name, target, bundle in FILES:
        sig = os.path.join(folder, name + ".sig")
        signature = open(sig, encoding="ascii").read().strip() if os.path.isfile(sig) else ""
        if not signature:
            missing.append(name)
            continue
        found[(target, bundle)] = {"url": f"https://github.com/{repo}/releases/download/{tag}/{name}", "signature": signature}

    platforms = {}
    for (target, bundle), entry in found.items():
        platforms[f"{target}-{bundle}"] = entry
        if not target.startswith("linux-") or (target, "deb") in found:
            # (Linux: the AppImage under the plain key only next to its own .deb entry, see above)
            if bundle != "deb":
                platforms[target] = entry
    for name in missing:
        print(f"::warning::{name}: not in latest.json, so these launchers do not update to {tag}")
    if not platforms:
        print("::warning::no update files at all: no latest.json")
        return 0
    manifest = {
        "version": version,
        "notes": f"tiny maps {version}. What changed: https://github.com/{repo}/releases/tag/{tag}",
        "pub_date": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "platforms": dict(sorted(platforms.items())),
    }
    with open(os.path.join(folder, "latest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    print(f"latest.json {version}: {', '.join(sorted(platforms))}")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    sys.exit(main(*sys.argv[1:]))
