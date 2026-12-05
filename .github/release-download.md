**Run it on your own computer**

Install tiny maps from the file for your system below. A small window starts the maps and opens them in your browser:
Austria on `http://localhost:8787` (Vienna: `/wien`), the world on `http://localhost:8788`. When another program already
uses one of these, the window says which one and shows the addresses it uses instead. Under "Transit updates" you choose
how often the live times in Vienna are read: Live, Normal or Saver. Closing the window stops the maps. The window speaks
your system's language, in any of the map's 51. When a newer version is out, the window says so and updates itself with
one click (the .deb asks for your password, as any system install does).

- Windows: `tiny-maps-windows-x64-setup.exe`. It installs for you alone, without admin rights, with a Start menu entry
  (uninstall in Settings, Apps).
- macOS: `tiny-maps-macos-arm64.dmg` (Apple silicon) or `tiny-maps-macos-x64.dmg` (Intel). Open it and drag tiny maps
  into Applications.
- Linux: `tiny-maps-linux-x64.AppImage` (make it executable, then start it) or `tiny-maps-linux-x64.deb`; on ARM the
  same with `linux-arm64`.

The installers are not signed with a paid certificate, so Windows and macOS ask once at the first start. Windows: "Windows
protected your PC", More info, Run anyway. macOS: a message says that Apple could not check tiny maps; close it with OK
(macOS 14) or Done (macOS 15), then open System Settings, Privacy & Security, click Open Anyway next to tiny maps, confirm
with your password and open tiny maps again.

Without installing: the zip for your system (`tiny-maps-windows-x64.zip`, `tiny-maps-macos-arm64.zip`,
`tiny-maps-macos-x64.zip`, `tiny-maps-linux-x64.zip`, `tiny-maps-linux-arm64.zip`) holds a single file that runs the
maps in a terminal window: unzip it and double-click `tiny-maps`. It asks the same once. The installers update
themselves; a zip does not: for a newer version, download the new zip.

Map tiles, departures, routes and the address search still come from the same open services as online, straight from
your computer.

Map data: OpenStreetMap contributors (ODbL). Live data from Wiener Linien and Stadt Wien (CC BY 4.0).
