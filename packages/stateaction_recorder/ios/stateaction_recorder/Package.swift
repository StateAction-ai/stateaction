// swift-tools-version: 5.9
// The swift-tools-version declares the minimum version of Swift required to build this package.

import PackageDescription

let package = Package(
    name: "stateaction_recorder",
    platforms: [
        .iOS("14.0")
    ],
    products: [
        .library(name: "stateaction-recorder", targets: ["stateaction_recorder"])
    ],
    dependencies: [
        .package(name: "FlutterFramework", path: "../FlutterFramework")
    ],
    targets: [
        // The @try/@catch shim MCAPWriter wraps FileHandle writes in. SwiftPM
        // can't mix Objective-C and Swift in one target, so it lives in its own
        // module; under CocoaPods the same file lands in the pod's umbrella
        // header instead. See the `#if SWIFT_PACKAGE` import in MCAPWriter.
        .target(name: "stateaction_recorder_objc"),
        .target(
            name: "stateaction_recorder",
            dependencies: [
                .product(name: "FlutterFramework", package: "FlutterFramework"),
                "stateaction_recorder_objc",
            ],
            linkerSettings: [
                // MCAP CRCs go through zlib (`import zlib` in DatasetWriterImpl).
                .linkedLibrary("z")
            ]
        ),
    ]
)
