import "dart:developer" as dev;

import "package:flutter/foundation.dart";
import "package:flutter/services.dart";

import "../channels/capture_recorder_channels.dart";
import "../data/models/recording_config.dart";

class CaptureRecorderServiceException implements Exception {
  final String method;
  final String message;
  final String? code;

  const CaptureRecorderServiceException({
    required this.method,
    required this.message,
    this.code,
  });

  @override
  String toString() => "$method failed: $message";
}

/// Android Camera2 recording bridge.
class CaptureRecorderService {
  static const _channel = MethodChannel(CaptureRecorderChannel.name);

  static void _validateCodecPlatform(Object? codec) {
    if (codec == null || codec == "jpeg") return;
    if (codec != "h264") {
      throw ArgumentError.value(codec, "rgbCodec", "Unsupported RGB codec");
    }
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) {
      throw const CaptureRecorderServiceException(
        method: "configureCapture",
        code: "UNSUPPORTED_CAPTURE_CODEC",
        message:
            "H.264 source capture is currently implemented for Android only",
      );
    }
  }

  static Future<Map<String, dynamic>?> _invokeMapMethod(
    String methodName, [
    Map<String, dynamic>? arguments,
  ]) async {
    final result = await _channel.invokeMethod<Map>(methodName, arguments);
    if (result == null) return null;
    return Map<String, dynamic>.from(result);
  }

  static Future<Map<String, dynamic>?> _invokeCaptureRecorderMethod(
    CaptureRecorderMethod method, [
    Map<String, dynamic>? arguments,
  ]) async {
    try {
      return await _invokeMapMethod(method.methodName, arguments);
    } on PlatformException catch (e) {
      final message = e.message ?? "Platform call failed";
      dev.log(
        "❌ CaptureRecorderService: ${method.methodName} failed [${e.code}] $message",
      );
      throw CaptureRecorderServiceException(
        method: method.methodName,
        message: message,
        code: e.code,
      );
    }
  }

  /// Initializes the ARCore session and prepares for recording.
  /// Returns a map containing initialization result.
  static Future<Map<String, dynamic>?> initializeSession({
    Map<String, dynamic>? preferences,
  }) async {
    _validateCodecPlatform(preferences?["rgbCodec"]);
    try {
      dev.log("📷 CaptureRecorderService: Initializing session...");
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.initializeSession,
        preferences,
      );

      if (result == null) {
        dev.log(
          "❌ CaptureRecorderService: Received null from initializeSession",
        );
        return null;
      }

      final response = result;
      if (response["success"] == true) {
        dev.log("✅ CaptureRecorderService: Session initialized successfully");
      } else {
        dev.log(
          "❌ CaptureRecorderService: Session initialization failed: ${response["error"]}",
        );
      }

      return response;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error initializing session: $e");
      return null;
    }
  }

  /// Starts recording AR data.
  /// Only succeeds if the session is ready and tracking is stable.
  static Future<Map<String, dynamic>?> startRecording({
    RecordingConfig config = const RecordingConfig(),
  }) async {
    _validateCodecPlatform(config.rgbCodec.name);
    final arguments = config.toMap();
    try {
      dev.log("📷 CaptureRecorderService: Starting recording...");
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.startRecording,
        arguments,
      );

      if (result == null) {
        dev.log("❌ CaptureRecorderService: Received null from startRecording");
        return null;
      }

      final response = result;
      if (response["success"] == true) {
        dev.log(
          "✅ CaptureRecorderService: Recording started: ${response["outputDirectory"]}",
        );
      } else {
        dev.log(
          "❌ CaptureRecorderService: Failed to start recording: ${response["error"]}",
        );
      }

      return response;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error starting recording: $e");
      return null;
    }
  }

  /// Pauses recording while keeping the same output session active.
  static Future<Map<String, dynamic>?> pauseRecording() async {
    try {
      dev.log("📷 CaptureRecorderService: Pausing recording...");
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.pauseRecording,
      );
      if (result == null) {
        dev.log("❌ CaptureRecorderService: Received null from pauseRecording");
        return null;
      }
      return result;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error pausing recording: $e");
      rethrow;
    }
  }

  /// Resumes a paused recording.
  static Future<Map<String, dynamic>?> resumeRecording() async {
    try {
      dev.log("📷 CaptureRecorderService: Resuming recording...");
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.resumeRecording,
      );
      if (result == null) {
        dev.log("❌ CaptureRecorderService: Received null from resumeRecording");
        return null;
      }
      return result;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error resuming recording: $e");
      rethrow;
    }
  }

  /// Cancels recording and discards the current session.
  static Future<Map<String, dynamic>?> cancelRecording() async {
    try {
      dev.log("📷 CaptureRecorderService: Cancelling recording...");
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.cancelRecording,
      );
      if (result == null) {
        dev.log("❌ CaptureRecorderService: Received null from cancelRecording");
        return null;
      }
      return result;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error cancelling recording: $e");
      rethrow;
    }
  }

  /// Stops recording and finalizes all output files.
  static Future<Map<String, dynamic>?> stopRecording() async {
    try {
      dev.log("📷 CaptureRecorderService: Stopping recording...");
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.stopRecording,
      );

      if (result == null) {
        dev.log("❌ CaptureRecorderService: Received null from stopRecording");
        return null;
      }

      final response = result;
      if (response["success"] == true) {
        dev.log(
          "✅ CaptureRecorderService: Recording stopped: ${response["outputDirectory"]}",
        );
        dev.log(
          "📊 Stats: durationSeconds=${response["durationSeconds"]}, framesRecorded=${response["framesRecorded"]}, imuSamples=${response["imuSamples"]}, depthSupported=${response["depthSupported"]}",
        );
      } else {
        dev.log(
          "❌ CaptureRecorderService: Failed to stop recording: ${response["error"]}",
        );
      }

      return response;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error stopping recording: $e");
      return null;
    }
  }

  /// Gets the current recording state and session information.
  static Future<bool> checkMount() async =>
      await _channel.invokeMethod<bool>("checkMount") ?? false;

  static Future<Map<String, dynamic>?> getRecordingState() async {
    try {
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.getRecordingState,
      );

      if (result == null) {
        return null;
      }
      return result;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error getting recording state: $e");
      rethrow;
    }
  }

  /// Checks if ARCore is supported on this device.
  /// Returns true if AR is supported, false otherwise.
  static Future<bool> checkCaptureAvailability() async {
    try {
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.checkCaptureAvailability,
      );
      return result?["supported"] as bool? ?? false;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error checking AR availability: $e");
      return false;
    }
  }

  /// Disposes the ARCore session and releases all resources.
  static Future<bool> disposeSession() async {
    try {
      dev.log("📷 CaptureRecorderService: Disposing session...");
      final result = await _invokeCaptureRecorderMethod(
        CaptureRecorderMethod.disposeSession,
      );

      if (result == null) {
        return false;
      }

      final success = result["success"] == true;

      if (success) {
        dev.log("✅ CaptureRecorderService: Session disposed");
      } else {
        dev.log("❌ CaptureRecorderService: Failed to dispose session");
      }

      return success;
    } catch (e) {
      dev.log("❌ CaptureRecorderService: Error disposing session: $e");
      return false;
    }
  }
}
