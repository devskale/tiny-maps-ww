// swift-tools-version: 6.0
import PackageDescription

// tiny maps for the iPhone and iPad, built with xtool (docs/apps.md, "The iOS app"). AppCore is everything without
// WebKit (which file answers which address, byte ranges, /__up/) and is tested on Linux with `swift test`; TinyMaps
// is the app around it: the web view, the scheme handler and the bridge to Core Location and the share sheet.
// LiveShared is what a Live Activity shows (plain values, tested on Linux); TinyMapsLive is the widget extension that
// draws it in the Dynamic Island and on the lock screen (xtool.yml, "extensions").
let package = Package(
    name: "TinyMaps",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "TinyMaps", targets: ["TinyMaps"]),
        .library(name: "TinyMapsLive", targets: ["TinyMapsLive"]),
    ],
    targets: [
        .target(name: "AppCore"),
        .target(name: "LiveShared"),
        .target(name: "TinyMaps", dependencies: ["AppCore", "LiveShared"], resources: [.copy("bridge.js")]),
        // An app extension starts at Foundation's NSExtensionMain, not at its own main: with nothing leading from there to
        // the widget, the linker (ld64.lld, -dead_strip) drops all of its code and iOS finds an extension without a
        // widget in it. "-u _main" keeps the widget bundle's main, and with it everything it draws.
        .target(name: "TinyMapsLive", dependencies: ["LiveShared"],
                linkerSettings: [.unsafeFlags(["-Xlinker", "-u", "-Xlinker", "_main"], .when(platforms: [.iOS]))]),
        .testTarget(name: "AppCoreTests", dependencies: ["AppCore"]),
        .testTarget(name: "LiveSharedTests", dependencies: ["LiveShared"]),
    ],
    swiftLanguageModes: [.v6]
)
