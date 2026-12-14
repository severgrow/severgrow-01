// swift-tools-version: 5.9
import PackageDescription

// The package and its library are named FutasakuAudio because the Capacitor command line derives
// that name from the npm name `futasaku-audio` when it writes the app's own Package.swift.
let package = Package(
    name: "FutasakuAudio",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "FutasakuAudio",
            targets: ["FutasakuAudioPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.2.0")
    ],
    targets: [
        .target(
            name: "FutasakuAudioPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor")
            ],
            path: "ios/Sources/FutasakuAudioPlugin"),
        .testTarget(
            name: "FutasakuAudioPluginTests",
            dependencies: ["FutasakuAudioPlugin"],
            path: "ios/Tests/FutasakuAudioPluginTests")
    ]
)
