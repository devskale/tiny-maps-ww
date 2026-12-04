// swift-tools-version: 6.0
import PackageDescription

// tiny maps for the iPhone and iPad, built with xtool (docs/apps.md, "The iOS app"). AppCore is everything without
// WebKit (which file answers which address, byte ranges, /__up/) and is tested on Linux with `swift test`; TinyMaps
// is the app around it: the web view, the scheme handler and the bridge to Core Location and the share sheet.
let package = Package(
    name: "TinyMaps",
    platforms: [.iOS(.v17)],
    products: [.library(name: "TinyMaps", targets: ["TinyMaps"])],
    targets: [
        .target(name: "AppCore"),
        .target(name: "TinyMaps", dependencies: ["AppCore"], resources: [.copy("bridge.js")]),
        .testTarget(name: "AppCoreTests", dependencies: ["AppCore"]),
    ],
    swiftLanguageModes: [.v6]
)
