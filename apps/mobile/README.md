# StateAction.ai Android collector

The Flutter collector uses the [Camera2 recorder plugin](../../packages/stateaction_recorder/README.md) for verified ultrawide video and raw Android motion. Recording requires Android 13 or newer. The [capture guide](../../docs/components/android-camera2-collector.md) describes lens selection, calibration and source evidence.

See [mobile presentation reuse](../../docs/mobile-ui-reuse.md) for the retained widgets, fonts and license notices. Flutter and Gradle builds use the [mobile toolchain and Nx commands](../../scripts/mobile/README.md). The bootstrap creates a missing ignored `.env` with `NO_AUTH_MODE=true` and preserves existing configuration. APKs bundle this file and stay outside Git and caches.

Use the guarded emulator for simulation before physical testing. The coordinator uses the [personal-profile helper](../../scripts/ANDROID_PERSONAL_DEVICE.md) for any authorized physical test. Capture starts when the user taps Start.
