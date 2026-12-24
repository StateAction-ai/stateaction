/// Android Camera2 capture and raw motion for Flutter.
///
/// Owns the camera session, the MCAP writers, and the
/// Dart-side session API. The host app supplies persistence and permissions via
/// [RecorderPreferences] / [RecorderPermissions] and builds its own UI on top of
/// [CaptureRecorderProvider].
library;

export "src/channels/capture_recorder_channels.dart";
export "src/config/recorder_permissions.dart";
export "src/config/recorder_pref_keys.dart";
export "src/config/recorder_preferences.dart";
export "src/config/recording_start_gate.dart";
export "src/data/enums/capture_recorder_state.dart";
export "src/data/enums/ar_tracking_state.dart";
export "src/data/enums/rgb_video_resolution.dart";
export "src/data/models/recording_config.dart";
export "src/managers/capture_recording_config_manager.dart";
export "src/native_upload/native_upload_bridge.dart";
export "src/native_upload/native_upload_types.dart";
export "src/providers/capture_recorder_provider.dart";
export "src/service/capture_recorder_service.dart";
export "src/services/battery_monitor_service.dart";
