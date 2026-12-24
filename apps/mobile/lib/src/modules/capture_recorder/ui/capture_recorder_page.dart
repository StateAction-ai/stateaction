import "dart:async";
import "dart:developer" as dev;
import "package:stateaction_collector/src/core/common/widgets/app_toast.dart";
import "package:stateaction_collector/src/core/router/app_router.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/ar_error_overlay.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/ar_low_quality_banner.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/ar_preview_area.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/capture_recording_controls.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/capture_recording_indicator.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/ar_status_bar.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/exit_capture_recorder_warning_dialog.dart";
import "package:stateaction_collector/src/modules/upload/providers/managers/orphan_recovery_sweeper.dart";
import "package:stateaction_collector/src/core/common/utils/extensions.dart";
import "package:flutter/material.dart";
import "package:flutter/services.dart";
import "package:provider/provider.dart";
import "package:stateaction_recorder/stateaction_recorder.dart";

class CaptureRecorderPage extends StatefulWidget {
  static const String routeName = "/capture-recorder";

  const CaptureRecorderPage({super.key});

  @override
  State<CaptureRecorderPage> createState() => _CaptureRecorderPageState();
}

class _CaptureRecorderPageState extends State<CaptureRecorderPage> {
  late final CaptureRecorderProvider _arp;
  final MethodChannel _arChannel = CaptureRecorderChannel.channel;

  late final BatteryMonitorService _batteryMonitor;
  bool _automaticStopRequested = false;
  bool _mountWasPassing = false;

  @override
  void initState() {
    super.initState();
    _arp = context.read<CaptureRecorderProvider>();
    _arChannel.setMethodCallHandler(_handleNativeCall);
    SystemChrome.setPreferredOrientations([
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.landscapeRight,
    ]);

    _batteryMonitor = BatteryMonitorService(
      onLowBatteryWarning: _handleLowBatteryWarning,
      onCriticalBattery: _handleLowBatteryWarning,
    );
    _arp.addListener(_syncBatteryMonitor);

    WidgetsBinding.instance.addPostFrameCallback((_) async {
      await _arp.initializeSession();
    });
  }

  Future<dynamic> _handleNativeCall(MethodCall call) async {
    if (call.method == CaptureRecorderMethod.lowStorageWarning.methodName) {
      if (mounted) {
        AppToast.warning(
          title: "Low storage",
          description: "Recording will stop soon — free up space.",
          holdDuration: 5,
        );
      }
      return;
    }

    if (call.method == CaptureRecorderMethod.storageCritical.methodName) {
      dev.log(
        "CaptureRecorderPage: Storage critical — auto-stopping recording",
      );
      if (_arp.isRecording || _arp.isPaused) {
        unawaited(_handleStopRecording(source: "storage_critical"));
      }
    }
  }

  void _syncBatteryMonitor() {
    final mountPass = _arp.mountCheck?["status"] == "pass";
    if (mountPass && !_mountWasPassing && !_arp.isRecording) {
      unawaited(HapticFeedback.lightImpact());
      unawaited(SystemSound.play(SystemSoundType.click));
    }
    _mountWasPassing = mountPass;
    final active = _arp.isRecording || _arp.isPaused;
    if (active && !_batteryMonitor.isRunning) {
      _automaticStopRequested = false;
      _batteryMonitor.start();
    } else if (!active && _batteryMonitor.isRunning) {
      _batteryMonitor.stop();
    }
    final reason = _arp.captureStopReason;
    if (active && reason != null && !_automaticStopRequested) {
      _automaticStopRequested = true;
      unawaited(_handleStopRecording(source: reason));
    }
  }

  Future<void> _handleLowBatteryWarning() async {
    if (!mounted) return;
    AppToast.warning(
      title: "Battery low",
      description: "Connect power if you need more recording time.",
      holdDuration: 5,
    );
  }

  Future<void> _startRecordingFromUi() => _startRecording(source: "ui");

  Future<void> _startRecording({required String source}) async {
    if (_arp.state != CaptureRecorderState.ready) return;

    final batteryLevel = await _batteryMonitor.currentLevel();
    if (!mounted) return;
    await _arp.startRecording(source: source);
    if (!_arp.isRecording) {
      _showStartFailureToast();
    } else if (batteryLevel != null &&
        batteryLevel < BatteryMonitorService.warnStartThreshold) {
      await _handleLowBatteryWarning();
    }
  }

  /// Surfaces a start-recording rejection that leaves the recorder in READY
  /// (so [ArErrorOverlay] never shows). Maps the known native pre-flight
  /// errors to actionable copy and falls back to the raw message.
  void _showStartFailureToast() {
    if (!mounted) return;
    final raw = _arp.errorMessage;
    if (raw != null && raw.contains("Insufficient storage")) {
      AppToast.warning(
        title: "Not enough storage to record",
        description:
            _storageShortfallDescription(raw) ??
            "Free up space on this device and try again.",
        holdDuration: 5,
      );
    } else if (raw != null && raw.contains("Tracking not stable")) {
      AppToast.warning(
        title: "Camera tracking not ready",
        description: "Hold the phone steady for a moment, then try again.",
        holdDuration: 5,
      );
    } else {
      AppToast.error(
        title: "Couldn't start recording",
        description: raw,
        holdDuration: 5,
      );
    }
  }

  /// Parses the native headroom message ("Estimated `e` bytes exceeds `p`% of
  /// available storage `a` bytes") into "Free up about X GB". Returns null if
  /// the format ever changes so the caller can use generic copy.
  String? _storageShortfallDescription(String raw) {
    final match = RegExp(
      r"Estimated (\d+) bytes exceeds (\d+)% of available storage (\d+) bytes",
    ).firstMatch(raw);
    if (match == null) return null;
    final estimated = int.parse(match.group(1)!);
    final percent = int.parse(match.group(2)!);
    final available = int.parse(match.group(3)!);
    if (percent <= 0) return null;
    final shortfallBytes = (estimated * 100 ~/ percent) - available;
    if (shortfallBytes <= 0) return null;
    final shortfallGb = (shortfallBytes / 1e9).toStringAsFixed(1);
    return "Free up about $shortfallGb GB on this device and try again.";
  }

  Future<void> _confirmDiscardAndExit() async {
    final shouldDiscard = await showDialog<bool>(
      context: context,
      builder: (context) {
        return const ExitCaptureRecorderWarningDialog();
      },
    );
    if (shouldDiscard == true && mounted) {
      await _arp.cancelRecording(source: "discard_dialog");
      if (mounted) AppRouter.pop();
    }
  }

  Future<void> _handleStopRecording({String source = "ui"}) async {
    await _arp.stopRecording(source: source);
    if (mounted && _arp.outputDirectory != null) {
      Navigator.of(context).pop(_arp.outputDirectory);
    }
  }

  @override
  void dispose() {
    _arChannel.setMethodCallHandler(null);
    SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
    _arp.removeListener(_syncBatteryMonitor);
    _batteryMonitor.dispose();
    unawaited(_arp.shutdownSessionForPageExit());
    // Safety net: a take can land on disk without its Upload row when the
    // finalize event is missed. Sweep for orphans 3× at 10 s intervals after
    // leaving this page; the sweeper is static so it outlives this state.
    OrphanRecoverySweeper.scheduleAfterRecorderExit();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isRecordingActive = context.select<CaptureRecorderProvider, bool>(
      (arp) => arp.isRecording || arp.isPaused,
    );
    final isRecording = context.select<CaptureRecorderProvider, bool>(
      (arp) => arp.isRecording,
    );
    final isPaused = context.select<CaptureRecorderProvider, bool>(
      (arp) => arp.isPaused,
    );
    final showLowQualityBanner = context.select<CaptureRecorderProvider, bool>(
      (arp) => arp.isLowQualityMode,
    );
    final showError = context.select<CaptureRecorderProvider, bool>(
      (arp) => arp.state == CaptureRecorderState.error,
    );

    final showFramingHint = context.select<CaptureRecorderProvider, bool>(
      (recorder) => recorder.state == CaptureRecorderState.ready,
    );

    final mountCheck = context
        .select<CaptureRecorderProvider, Map<String, Object?>?>(
          (recorder) => recorder.mountCheck,
        );
    final passiveHint = context.select<CaptureRecorderProvider, bool>(
      (recorder) => recorder.mountReminder,
    );

    return PopScope(
      canPop: !isRecordingActive,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _confirmDiscardAndExit();
      },
      child: Scaffold(
        backgroundColor: context.colors.neutralBlack,
        body: SafeArea(
          child: Stack(
            fit: StackFit.expand,
            children: [
              ArPreviewArea(mountCheck: showFramingHint ? mountCheck : null),
              const Positioned(top: 8, left: 8, child: ArStatusBar()),
              Positioned(
                top: 8,
                right: 8,
                child: CaptureRecordingIndicator(
                  isRecording: isRecording,
                  isPaused: isPaused,
                ),
              ),
              if (showLowQualityBanner)
                const Positioned(
                  top: 64,
                  left: 16,
                  right: 16,
                  child: ArLowQualityBanner(),
                ),
              Positioned(
                top: 0,
                bottom: 0,
                right: 8,
                child: CaptureRecordingControls(
                  onStartPressed: _startRecordingFromUi,
                  onStopPressed: _handleStopRecording,
                  recordLabel:
                      mountCheck != null && mountCheck["status"] != "pass"
                      ? "Record anyway"
                      : "Record",
                ),
              ),
              if (showFramingHint)
                Positioned(
                  bottom: 8,
                  left: 8,
                  right: 150,
                  child: Align(
                    alignment: Alignment.bottomLeft,
                    child: Card(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (mountCheck?["roll_degrees"]
                                case final num degrees)
                              Padding(
                                padding: const EdgeInsets.only(right: 12),
                                child: Text(
                                  "${degrees.abs().toStringAsFixed(1)}°",
                                  style: Theme.of(context).textTheme.titleLarge,
                                ),
                              ),
                            Flexible(
                              child: Text(
                                mountCheck?["hint"] as String? ??
                                    "Check that your hands and work area fit in the preview.",
                              ),
                            ),
                            if (mountCheck == null ||
                                mountCheck["status"] == "warn")
                              TextButton(
                                onPressed: () => unawaited(_arp.checkMount()),
                                child: Text(
                                  mountCheck == null
                                      ? "Check mount"
                                      : "Check again",
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              if (isRecording && passiveHint)
                const Positioned(
                  bottom: 8,
                  left: 8,
                  right: 150,
                  child: Align(
                    alignment: Alignment.bottomLeft,
                    child: Card(
                      child: Padding(
                        padding: EdgeInsets.all(8),
                        child: Text("Keep your hands in view."),
                      ),
                    ),
                  ),
                ),
              if (showError) const ArErrorOverlay(),
            ],
          ),
        ),
      ),
    );
  }
}
