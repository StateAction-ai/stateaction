import "dart:async";
import "dart:convert";

import "package:flutter/foundation.dart";

import "../config/recorder_permissions.dart";
import "../config/recorder_preferences.dart";
import "../config/recording_start_gate.dart";
import "../data/enums/capture_recorder_state.dart";
import "../data/enums/ar_tracking_state.dart";
import "../data/models/recording_config.dart";
import "../managers/capture_recording_config_manager.dart";
import "../service/capture_recorder_service.dart";

/// Provider for AR recording state and operations.
///
/// Runtime session state (lifecycle, polling, durations, preview dims) lives
/// here. The recording configuration is owned by [CaptureRecordingConfigManager];
/// this provider stays the single `ChangeNotifier` the UI binds to and
/// delegates config accessors to the manager so the public API is unchanged.
class CaptureRecorderProvider extends ChangeNotifier {
  /// Creates a provider driving one AR capture session.
  ///
  /// [preferences] persists the recording settings — pass
  /// [InMemoryRecorderPreferences] to run on the built-in defaults.
  /// [permissions] is only ever *queried*; requesting camera access stays the
  /// host app's responsibility.
  /// [startGate] runs before every native Start; the default allows it.
  CaptureRecorderProvider({
    required RecorderPreferences preferences,
    required RecorderPermissions permissions,
    RecordingStartGate startGate = const OpenRecordingStartGate(),
  }) : _config = CaptureRecordingConfigManager(preferences: preferences),
       _permissions = permissions,
       _startGate = startGate {
    _config.addListener(notifyListeners);
  }

  final CaptureRecordingConfigManager _config;
  final RecorderPermissions _permissions;
  final RecordingStartGate _startGate;
  CaptureRecorderState _state = CaptureRecorderState.uninitialized;
  CaptureRecorderState get state => _state;

  ArTrackingState _trackingState = ArTrackingState.stopped;
  ArTrackingState get trackingState => _trackingState;

  int? _textureId;
  int? get textureId => _textureId;

  String? _errorMessage;
  String? get errorMessage => _errorMessage;

  String? _outputDirectory;
  String? get outputDirectory => _outputDirectory;

  Map<String, Object?>? _lastCompletedStop;

  /// Actual native close response for the latest completed take. Consumers
  /// must bind it to the owner ledger and session directory before sealing.
  /// A defensive copy prevents one consumer changing another's evidence.
  Map<String, Object?>? get lastCompletedStop => _lastCompletedStop == null
      ? null
      : Map<String, Object?>.from(
          jsonDecode(jsonEncode(_lastCompletedStop)) as Map,
        );

  bool _isLowQualityMode = false;
  bool get isLowQualityMode => _isLowQualityMode;

  String? _cameraId;
  String? get cameraId => _cameraId;

  String? _cameraLens;
  String? get cameraLens => _cameraLens;

  String? _lowQualityReason;
  String? get lowQualityReason => _lowQualityReason;

  String? _cameraResolution;
  String? get cameraResolution => _cameraResolution;

  String? _recordingResolution;
  String? get recordingResolution => _recordingResolution;

  int? _previewWidth;
  int _previewRotation = 0;
  String? _captureStopReason;
  int get previewRotation => _previewRotation;
  String? get captureStopReason => _captureStopReason;
  int? get previewWidth => _previewWidth;

  int? _previewHeight;
  int? get previewHeight => _previewHeight;

  bool _isRecording = false;
  bool get isRecording => _isRecording;

  bool _isPaused = false;
  bool get isPaused => _isPaused;

  bool get isInitialized =>
      _state == CaptureRecorderState.ready ||
      _state == CaptureRecorderState.recording ||
      _state == CaptureRecorderState.paused ||
      _state == CaptureRecorderState.cancelling ||
      _state == CaptureRecorderState.stopping;

  bool get isSessionReady => _state == CaptureRecorderState.ready;

  Duration _recordingDuration = Duration.zero;
  Duration get recordingDuration => _recordingDuration;

  int? _frameCount;
  int? get frameCount => _frameCount;

  double? _lastDurationSeconds;
  double? get lastDurationSeconds => _lastDurationSeconds;

  int? _lastFramesRecorded;
  int? get lastFramesRecorded => _lastFramesRecorded;

  int? _lastImuSamples;
  int? get lastImuSamples => _lastImuSamples;

  bool _depthSupported = false;
  bool get depthSupported => _depthSupported;

  bool _isFinalizationInProgress = false;
  bool get isFinalizationInProgress => _isFinalizationInProgress;

  // ---------------------------------------------------------------------------
  // Recording configuration — delegated to CaptureRecordingConfigManager. These thin
  // accessors keep the public API the UI binds to unchanged. Each one reads and
  // writes the identically-named member on [CaptureRecordingConfigManager], where
  // the sanitization and persistence rules are documented; setting any of them
  // persists the new value and notifies listeners.
  // ---------------------------------------------------------------------------

  /// Whether IMU samples are recorded. See [CaptureRecordingConfigManager.recordImu].
  bool get recordImu => _config.recordImu;
  set recordImu(bool value) => _config.recordImu = value;

  /// Whether depth maps are recorded.
  bool get recordDepth => _config.recordDepth;
  set recordDepth(bool value) => _config.recordDepth = value;

  /// Whether point clouds are recorded.
  bool get recordPointCloud => _config.recordPointCloud;
  set recordPointCloud(bool value) => _config.recordPointCloud = value;

  /// Whether the reconstructed mesh is recorded.
  bool get recordMesh => _config.recordMesh;
  set recordMesh(bool value) => _config.recordMesh = value;

  /// Whether the RGB video track is recorded.
  bool get recordRgb => _config.recordRgb;
  set recordRgb(bool value) => _config.recordRgb = value;

  /// RGB frame rate in Hz. Out-of-range values snap to a supported rate.
  int get rgbHz => _config.rgbHz;
  set rgbHz(int value) => _config.rgbHz = value;

  /// Depth frame rate in Hz. Out-of-range values snap to a supported rate.
  int get depthHz => _config.depthHz;
  set depthHz(int value) => _config.depthHz = value;

  /// Point cloud rate in Hz. Out-of-range values snap to a supported rate.
  int get pointCloudHz => _config.pointCloudHz;
  set pointCloudHz(int value) => _config.pointCloudHz = value;

  /// IMU sample rate in Hz — one of [RecordingConfig.supportedImuHz].
  int get imuHz => _config.imuHz;
  set imuHz(int value) => _config.imuHz = value;

  /// Whether [rgbHz], [depthHz] and [pointCloudHz] move together.
  bool get syncHz => _config.syncHz;
  set syncHz(bool value) => _config.syncHz = value;

  /// Whether voice commands can start and stop a recording.
  bool get enableVoiceCommands => _config.enableVoiceCommands;
  set enableVoiceCommands(bool value) => _config.enableVoiceCommands = value;

  /// Whether audio cues play on session events.
  bool get enableAudioCues => _config.enableAudioCues;
  set enableAudioCues(bool value) => _config.enableAudioCues = value;

  /// Whether the camera keeps auto-focusing during a take.
  bool get autoFocus => _config.autoFocus;
  set autoFocus(bool value) => _config.autoFocus = value;

  /// Whether exposure stays automatic, rather than locking once it settles.
  bool get autoExposure => _config.autoExposure;
  set autoExposure(bool value) => _config.autoExposure = value;

  /// RGB capture resolution. Changing it clamps [arkitFps] and the spatial
  /// rates into what the new resolution supports.
  RgbVideoResolution get rgbVideoResolution => _config.rgbVideoResolution;
  set rgbVideoResolution(RgbVideoResolution value) =>
      _config.rgbVideoResolution = value;

  /// ARKit session frame rate (iOS only), capped by [rgbVideoResolution].
  int get arkitFps => _config.arkitFps;
  set arkitFps(int value) => _config.arkitFps = value;

  /// Whether inertially-derived channels are recorded alongside raw IMU.
  bool get enableInertialDerived => _config.enableInertialDerived;
  set enableInertialDerived(bool value) =>
      _config.enableInertialDerived = value;

  /// The current settings, assembled into the config handed to the native side.
  RecordingConfig get recordingConfig => _config.recordingConfig;

  /// Reloads every setting from the host's [RecorderPreferences]. Call once
  /// before [initializeSession] so a session starts on the persisted values.
  void loadPersistedToggles() => _config.loadPersistedToggles();

  Map<String, Object?>? _mountCheck;
  Map<String, Object?>? get mountCheck => _mountCheck;
  bool _mountReminder = false;
  bool get mountReminder => _mountReminder;

  Future<void> checkMount() async {
    await CaptureRecorderService.checkMount();
  }

  Timer? _stateUpdateTimer;
  DateTime? _recordingStartTime;
  DateTime? _pausedStartedAt;
  Duration _pausedDuration = Duration.zero;
  bool _isShuttingDownForPageExit = false;
  bool _hasMeaningfulStateChanges(Map<String, dynamic> result) {
    final nextState = _mapNativeState(
      result["state"] as String? ?? "UNINITIALIZED",
    );
    final nextTracking = ArTrackingState.fromString(
      result["trackingState"] as String? ?? "STOPPED",
    );

    return nextState != _state ||
        nextTracking != _trackingState ||
        (result["mountReminder"] == true) != _mountReminder ||
        (result["mountCheck"] as Map?)?["status"] != _mountCheck?["status"] ||
        (result["mountCheck"] as Map?)?["timestamp_elapsed_ns"] !=
            _mountCheck?["timestamp_elapsed_ns"] ||
        (result["isRecording"] as bool? ?? false) != _isRecording ||
        (result["isPaused"] as bool? ?? false) != _isPaused ||
        (result["depthSupported"] as bool? ?? false) != _depthSupported ||
        (result["textureId"] as int?) != _textureId ||
        (result["frameCount"] as int?) != _frameCount ||
        (result["isLowQualityMode"] as bool? ?? _isLowQualityMode) !=
            _isLowQualityMode ||
        (result["lowQualityReason"] as String?) != _lowQualityReason ||
        (result["cameraLens"] as String?) != _cameraLens ||
        (result["cameraId"] as String?) != _cameraId ||
        (result["cameraResolution"] as String?) != _cameraResolution ||
        (result["recordingResolution"] as String?) != _recordingResolution ||
        (result["previewWidth"] as int?) != _previewWidth ||
        (result["previewHeight"] as int?) != _previewHeight ||
        (result["previewRotation"] as int? ?? 0) != _previewRotation ||
        (result["captureStopReason"] as String?) != _captureStopReason ||
        (result["error"] as String?) != _errorMessage;
  }

  Never _throwUnknownState(String nativeState) {
    throw StateError("Unknown native AR recorder state: $nativeState");
  }

  void _notifyListenersIfNeeded({bool notify = true}) {
    if (!notify || _isShuttingDownForPageExit) return;
    notifyListeners();
  }

  /// Initializes the AR recording session.
  Future<void> initializeSession({RecordingConfig? configOverride}) async {
    if (_state == CaptureRecorderState.initializing) return;

    // If retrying from error, clean up previous native session first
    if (_state == CaptureRecorderState.error) {
      _stateUpdateTimer?.cancel();
      _stateUpdateTimer = null;
      await CaptureRecorderService.disposeSession();
    }

    debugPrint("📷 CaptureRecorderProvider: Initializing session...");
    loadPersistedToggles();
    _state = CaptureRecorderState.initializing;
    _errorMessage = null;
    _isLowQualityMode = false;
    _lowQualityReason = null;
    _cameraLens = null;
    _cameraId = null;
    _cameraResolution = null;
    _recordingResolution = null;
    _previewWidth = null;
    _previewHeight = null;
    notifyListeners();

    try {
      final hasCameraPermission = await _permissions
          .isCameraPermissionGranted();
      if (!hasCameraPermission) {
        _state = CaptureRecorderState.error;
        _errorMessage =
            "Camera permission is required to record. Please allow camera access.";
        notifyListeners();
        return;
      }

      final initConfig = configOverride ?? recordingConfig;
      final result = await CaptureRecorderService.initializeSession(
        // Initialize the same native camera/profile that Start will request.
        // Selecting only legacy settings here silently initializes a JPEG
        // session before an explicitly selected H.264 take.
        preferences: initConfig.toMap(),
      );

      if (result == null) {
        _state = CaptureRecorderState.error;
        _errorMessage = "Failed to initialize - no response from native";
        notifyListeners();
        return;
      }

      if (result["success"] == true) {
        _textureId = result["textureId"] as int?;
        _depthSupported = result["depthSupported"] as bool? ?? false;
        _previewWidth = result["previewWidth"] as int?;
        _previewHeight = result["previewHeight"] as int?;

        // State might still be initializing on native side
        // We'll poll for ready state
        _startStatePolling();
      } else {
        _state = CaptureRecorderState.error;
        _errorMessage = result["error"] as String? ?? "Initialization failed";
        debugPrint("❌ CaptureRecorderProvider: ${result["error"]}");
      }
    } catch (e) {
      _state = CaptureRecorderState.error;
      _errorMessage = _friendlyErrorMessage(e);
      debugPrint("❌ CaptureRecorderProvider: Error initializing: $e");
    }

    notifyListeners();
  }

  /// Opens the OS app settings so the user can grant a denied camera
  /// permission, via the host-supplied [RecorderPermissions].
  Future<void> openPermissionSettings() async {
    await _permissions.openSettings();
  }

  /// Starts AR recording.
  Future<void> startRecording({String source = "ui"}) async {
    if (_state != CaptureRecorderState.ready) {
      debugPrint("⚠️ CaptureRecorderProvider: Cannot start - not ready");
      return;
    }

    debugPrint("📷 CaptureRecorderProvider: Starting recording...");

    final RecordingStartClearance clearance;
    try {
      clearance = await _startGate.clearStart();
    } catch (e) {
      _errorMessage = "Recording could not be authorized.";
      debugPrint("❌ CaptureRecorderProvider: start gate failed: $e");
      notifyListeners();
      return;
    }
    if (clearance is RecordingStartDenied) {
      _errorMessage = clearance.message;
      notifyListeners();
      return;
    }

    var started = false;
    _lastCompletedStop = null;
    try {
      final result = await CaptureRecorderService.startRecording(
        config: recordingConfig,
      );

      if (result == null) {
        _errorMessage = "Failed to start - no response";
        await _startGate.recordingStartFailed(clearance);
        notifyListeners();
        return;
      }

      if (result["success"] == true) {
        started = true;
        _captureStopReason = result["captureStopReason"] as String?;
        _isRecording = true;
        _isPaused = false;
        _errorMessage = null;
        _state = CaptureRecorderState.recording;
        _outputDirectory = result["outputDirectory"] as String?;
        _isLowQualityMode = result["isLowQualityMode"] as bool? ?? false;
        _lowQualityReason = result["lowQualityReason"] as String?;
        _cameraResolution = result["cameraResolution"] as String?;
        _recordingResolution = result["recordingResolution"] as String?;
        _previewWidth = result["previewWidth"] as int?;
        _previewHeight = result["previewHeight"] as int?;
        _recordingStartTime = DateTime.now();
        _pausedStartedAt = null;
        _pausedDuration = Duration.zero;
        _recordingDuration = Duration.zero;

        debugPrint("✅ CaptureRecorderProvider: Recording started");
        await _startGate.recordingStarted(clearance, _outputDirectory);
      } else {
        _errorMessage =
            result["error"] as String? ?? "Failed to start recording";
        debugPrint("❌ CaptureRecorderProvider: ${result["error"]}");
      }
    } catch (e) {
      _errorMessage = _friendlyErrorMessage(e);
      debugPrint("❌ CaptureRecorderProvider: Error starting: $e");
    }
    if (!started) {
      try {
        await _startGate.recordingStartFailed(clearance);
      } catch (e) {
        debugPrint("❌ CaptureRecorderProvider: start gate abort failed: $e");
      }
    }

    notifyListeners();
  }

  /// Stops AR recording.
  Future<void> stopRecording({String source = "ui"}) async {
    await _stopRecording(notify: true, source: source);
  }

  Future<void> _stopRecording({
    required bool notify,
    required String source,
  }) async {
    if (_state != CaptureRecorderState.recording &&
        _state != CaptureRecorderState.paused) {
      debugPrint("⚠️ CaptureRecorderProvider: Cannot stop - not recording");
      return;
    }

    debugPrint("📷 CaptureRecorderProvider: Stopping recording...");
    _state = CaptureRecorderState.stopping;
    _notifyListenersIfNeeded(notify: notify);

    try {
      final result = await CaptureRecorderService.stopRecording();

      if (result == null) {
        _errorMessage = "Failed to stop - no response";
        _notifyListenersIfNeeded(notify: notify);
        return;
      }

      if (result["success"] == true) {
        _isRecording = false;
        _lastCompletedStop =
            result["sourceClosure"] is Map &&
                result["containerState"] == "closed" &&
                result["captureOutcome"] == "completed" &&
                result["recoveryState"] == "none"
            ? Map<String, Object?>.from(result)
            : null;
        _isPaused = false;
        _state = _mapNativeState(result["state"] as String? ?? "INITIALIZING");
        _outputDirectory = result["outputDirectory"] as String?;
        _lastDurationSeconds = (result["durationSeconds"] as num?)?.toDouble();
        _lastFramesRecorded = result["framesRecorded"] as int?;
        _lastImuSamples = result["imuSamples"] as int?;
        _isLowQualityMode =
            result["isLowQualityMode"] as bool? ?? _isLowQualityMode;
        _lowQualityReason =
            result["lowQualityReason"] as String? ?? _lowQualityReason;
        _cameraResolution =
            result["cameraResolution"] as String? ?? _cameraResolution;
        _recordingResolution =
            result["recordingResolution"] as String? ?? _recordingResolution;
        _previewWidth = result["previewWidth"] as int? ?? _previewWidth;
        _previewHeight = result["previewHeight"] as int? ?? _previewHeight;
        _previewRotation = result["previewRotation"] as int? ?? 0;
        _captureStopReason = result["captureStopReason"] as String?;
        _recordingStartTime = null;
        _pausedStartedAt = null;
        _pausedDuration = Duration.zero;
        _recordingDuration = Duration.zero;

        debugPrint("✅ CaptureRecorderProvider: Recording stopped");
      } else {
        _errorMessage =
            result["error"] as String? ?? "Failed to stop recording";
        if (result["recordingStopped"] == true) {
          _isRecording = false;
          _outputDirectory = null;
          _recordingStartTime = null;
          _pausedStartedAt = null;
          _pausedDuration = Duration.zero;
          _recordingDuration = Duration.zero;
          _lastFramesRecorded = 0;
        }
        _state = _mapNativeState(result["state"] as String? ?? "INITIALIZING");
        _isPaused = false;
        debugPrint("❌ CaptureRecorderProvider: ${result["error"]}");
      }
    } catch (e) {
      _errorMessage = _friendlyErrorMessage(e);
      _state = CaptureRecorderState.error;
      _isPaused = false;
      debugPrint("❌ CaptureRecorderProvider: Error stopping: $e");
    }

    _notifyListenersIfNeeded(notify: notify);
  }

  /// Pauses an in-progress recording, holding the AR session open. Paused time
  /// is excluded from [recordingDuration].
  Future<void> pauseRecording() async {
    if (_state != CaptureRecorderState.recording) {
      debugPrint("⚠️ CaptureRecorderProvider: Cannot pause - not recording");
      return;
    }
    try {
      final result = await CaptureRecorderService.pauseRecording();
      if (result == null) {
        _errorMessage = "Failed to pause - no response";
        notifyListeners();
        return;
      }
      if (result["success"] == true) {
        _state = CaptureRecorderState.paused;
        _isPaused = true;
        _pausedStartedAt = DateTime.now();
      } else {
        _errorMessage =
            result["error"] as String? ?? "Failed to pause recording";
      }
    } catch (e) {
      _errorMessage = _friendlyErrorMessage(e);
    }
    notifyListeners();
  }

  /// Resumes a recording paused by [pauseRecording], continuing the same
  /// dataset.
  Future<void> resumeRecording() async {
    if (_state != CaptureRecorderState.paused) {
      debugPrint("⚠️ CaptureRecorderProvider: Cannot resume - not paused");
      return;
    }
    try {
      final result = await CaptureRecorderService.resumeRecording();
      if (result == null) {
        _errorMessage = "Failed to resume - no response";
        notifyListeners();
        return;
      }
      if (result["success"] == true) {
        if (_pausedStartedAt != null) {
          _pausedDuration += DateTime.now().difference(_pausedStartedAt!);
        }
        _pausedStartedAt = null;
        _isPaused = false;
        _state = CaptureRecorderState.recording;
      } else {
        _errorMessage =
            result["error"] as String? ?? "Failed to resume recording";
      }
    } catch (e) {
      _errorMessage = _friendlyErrorMessage(e);
    }
    notifyListeners();
  }

  /// Aborts the recording and discards its dataset, unlike [stopRecording]
  /// which finalizes it into [outputDirectory].
  Future<void> cancelRecording({String source = "ui"}) async {
    if (_state != CaptureRecorderState.recording &&
        _state != CaptureRecorderState.paused) {
      debugPrint("⚠️ CaptureRecorderProvider: Cannot cancel - not recording");
      return;
    }
    _state = CaptureRecorderState.cancelling;
    _notifyListenersIfNeeded();
    try {
      final result = await CaptureRecorderService.cancelRecording();
      if (result == null) {
        _errorMessage = "Failed to cancel - no response";
        _state = CaptureRecorderState.ready;
        _notifyListenersIfNeeded();
        return;
      }
      if (result["success"] == true) {
        _isRecording = false;
        _isPaused = false;
        _state = CaptureRecorderState.ready;
        _outputDirectory = null;
        _recordingStartTime = null;
        _pausedStartedAt = null;
        _pausedDuration = Duration.zero;
        _recordingDuration = Duration.zero;
        _frameCount = null;
        _previewWidth = null;
        _previewHeight = null;
      } else {
        _errorMessage =
            result["error"] as String? ?? "Failed to cancel recording";
        _state = CaptureRecorderState.ready;
      }
    } catch (e) {
      _errorMessage = _friendlyErrorMessage(e);
      _state = CaptureRecorderState.ready;
    }
    _notifyListenersIfNeeded();
  }

  /// Polls for recording state updates.
  void _startStatePolling() {
    _stateUpdateTimer?.cancel();
    _stateUpdateTimer = Timer.periodic(const Duration(milliseconds: 500), (
      _,
    ) async {
      await _updateRecordingState();
    });
  }

  /// Stops polling and fully releases native AR session when leaving page.
  Future<void> shutdownSessionForPageExit() async {
    if (_isShuttingDownForPageExit) return;
    _isShuttingDownForPageExit = true;

    _stateUpdateTimer?.cancel();
    _stateUpdateTimer = null;

    try {
      if (_isRecording ||
          _state == CaptureRecorderState.recording ||
          _state == CaptureRecorderState.paused) {
        await _stopRecording(notify: false, source: "page_exit");
      }
      await CaptureRecorderService.disposeSession();
      _state = CaptureRecorderState.disposed;
      _isRecording = false;
      _isPaused = false;
      _recordingStartTime = null;
      _pausedStartedAt = null;
      _pausedDuration = Duration.zero;
      _recordingDuration = Duration.zero;
      _frameCount = null;
      _previewWidth = null;
      _previewHeight = null;
    } catch (e) {
      debugPrint(
        "❌ CaptureRecorderProvider: Error during page-exit shutdown: $e",
      );
    } finally {
      _isShuttingDownForPageExit = false;
    }
  }

  /// Updates recording state from native.
  Future<void> _updateRecordingState() async {
    if (_isShuttingDownForPageExit) return;

    try {
      final result = await CaptureRecorderService.getRecordingState();

      if (result == null) return;
      if (!_hasMeaningfulStateChanges(result)) {
        if (_isRecording && _recordingStartTime != null) {
          final prevSeconds = _recordingDuration.inSeconds;
          _syncRecordingDuration();
          if (_recordingDuration.inSeconds != prevSeconds) {
            _notifyListenersIfNeeded();
          }
        }
        return;
      }

      final nativeState = result["state"] as String? ?? "UNINITIALIZED";
      final trackingStateStr = result["trackingState"] as String? ?? "STOPPED";

      // Update state mapping
      _state = _mapNativeState(nativeState);
      _trackingState = ArTrackingState.fromString(trackingStateStr);
      final mountCheck = result["mountCheck"];
      _mountCheck = mountCheck is Map
          ? Map<String, Object?>.from(mountCheck)
          : null;
      _mountReminder = result["mountReminder"] == true;

      final wasPaused = _isPaused;
      final wasRecording = _isRecording;
      _isRecording = result["isRecording"] as bool? ?? false;
      _isPaused =
          result["isPaused"] as bool? ??
          (_state == CaptureRecorderState.paused);
      // Seed the wall-clock anchor when recording starts via a path that
      // didn't go through startRecording() — e.g. a natively-driven
      // armStart fires natively. Without this, the status bar's elapsed
      // counter is stuck at 0s for the whole take.
      if (!wasRecording && _isRecording && _recordingStartTime == null) {
        _recordingStartTime = DateTime.now();
        _recordingDuration = Duration.zero;
        _pausedStartedAt = null;
        _pausedDuration = Duration.zero;
      }
      if (!wasPaused && _isPaused && _pausedStartedAt == null) {
        _pausedStartedAt = DateTime.now();
      }
      if (wasPaused && !_isPaused && _pausedStartedAt != null) {
        _pausedDuration += DateTime.now().difference(_pausedStartedAt!);
        _pausedStartedAt = null;
      }
      _depthSupported = result["depthSupported"] as bool? ?? false;
      _isFinalizationInProgress =
          result["isFinalizationInProgress"] as bool? ?? false;
      _textureId ??= result["textureId"] as int?;
      _frameCount = result["frameCount"] as int?;
      _cameraLens = result["cameraLens"] as String?;
      _cameraId = result["cameraId"] as String?;
      _isLowQualityMode =
          result["isLowQualityMode"] as bool? ?? _isLowQualityMode;
      _lowQualityReason =
          result["lowQualityReason"] as String? ?? _lowQualityReason;
      _cameraResolution =
          result["cameraResolution"] as String? ?? _cameraResolution;
      _recordingResolution =
          result["recordingResolution"] as String? ?? _recordingResolution;
      _previewWidth = result["previewWidth"] as int? ?? _previewWidth;
      _previewHeight = result["previewHeight"] as int? ?? _previewHeight;
      _previewRotation = result["previewRotation"] as int? ?? 0;
      _captureStopReason = result["captureStopReason"] as String?;
      _errorMessage = result["error"] as String? ?? _errorMessage;
      if (wasRecording && !_isRecording && result["error"] is String) {
        // Native required-stream failures finalize without a Dart Stop call.
        // Keep failed bytes available to native diagnostics, never as a saved
        // successful output in the collector.
        _outputDirectory = null;
        _lastFramesRecorded = 0;
        _recordingStartTime = null;
        _pausedStartedAt = null;
        _pausedDuration = Duration.zero;
        _recordingDuration = Duration.zero;
      }

      // Update duration if recording
      if (_isRecording && _recordingStartTime != null) {
        _syncRecordingDuration();
      }

      _notifyListenersIfNeeded();
    } catch (e) {
      debugPrint("❌ CaptureRecorderProvider: Error updating state: $e");
    }
  }

  /// Maps native state string to Dart enum.
  CaptureRecorderState _mapNativeState(String nativeState) {
    switch (nativeState) {
      case "UNINITIALIZED":
        return CaptureRecorderState.uninitialized;
      case "INITIALIZING":
        return CaptureRecorderState.initializing;
      case "READY":
        return CaptureRecorderState.ready;
      case "RECORDING":
        return CaptureRecorderState.recording;
      case "PAUSED":
        return CaptureRecorderState.paused;
      case "CANCELLING":
        return CaptureRecorderState.cancelling;
      case "STOPPING":
        return CaptureRecorderState.stopping;
      case "ERROR":
        return CaptureRecorderState.error;
      case "DISPOSED":
        return CaptureRecorderState.disposed;
      default:
        _throwUnknownState(nativeState);
    }
  }

  String _friendlyErrorMessage(Object error) {
    if (error is CaptureRecorderServiceException) {
      return error.message;
    }
    return error.toString();
  }

  void _syncRecordingDuration() {
    final start = _recordingStartTime;
    if (start == null) return;

    final now = DateTime.now();
    final activePaused = _isPaused && _pausedStartedAt != null
        ? now.difference(_pausedStartedAt!)
        : Duration.zero;
    _recordingDuration = now.difference(start) - _pausedDuration - activePaused;
    if (_recordingDuration.isNegative) {
      _recordingDuration = Duration.zero;
    }
  }

  /// Stops polling and releases the provider. Call
  /// [shutdownSessionForPageExit] first to tear the native session down too.
  @override
  void dispose() {
    _stateUpdateTimer?.cancel();
    _config.removeListener(notifyListeners);
    _config.dispose();
    CaptureRecorderService.disposeSession();
    super.dispose();
  }
}
