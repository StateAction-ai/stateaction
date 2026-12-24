# Camera2 recorder plugin

The Android plugin owns the Camera2 preview, MediaCodec H.264 encoder, MCAP writer and independent raw sensor capture. Flutter uses `CaptureRecorderProvider` to display the session, request recording, stop it and read the finalized result.

The plugin verifies the wide route before enabling capture. Android 13 (API 33) is the supported recording minimum. The plugin supports an explicit test profile on the emulator and identifies those sources as simulation.

See the [collector guide](../../docs/components/android-camera2-collector.md) and the [sealed evidence schema](../contracts/capture/evidence/README.md).
