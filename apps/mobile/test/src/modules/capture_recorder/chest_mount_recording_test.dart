import "package:stateaction_recorder/stateaction_recorder.dart";
import "package:flutter/material.dart";
import "package:flutter/services.dart";
import "package:flutter_test/flutter_test.dart";
import "package:provider/provider.dart";
import "package:stateaction_collector/src/core/config/app_config.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/capture_recorder_page.dart";

void main() {
  testWidgets(
    "mount check stays on the recording preview and allows override",
    (tester) async {
      AppConfig.debugOverrideNoAuthMode = true;
      addTearDown(() => AppConfig.debugOverrideNoAuthMode = null);
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      List<Object?>? orientations;
      messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == "SystemChrome.setPreferredOrientations") {
          orientations = call.arguments as List<Object?>;
        }
        return null;
      });
      addTearDown(
        () => messenger.setMockMethodCallHandler(SystemChannels.platform, null),
      );

      final recorder = _ReadyRecorder();
      addTearDown(recorder.dispose);
      tester.view.physicalSize = const Size(850, 420);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        ChangeNotifierProvider<CaptureRecorderProvider>.value(
          value: recorder,
          child: const MaterialApp(home: CaptureRecorderPage()),
        ),
      );
      await tester.pump();

      expect(orientations, [
        "DeviceOrientation.landscapeLeft",
        "DeviceOrientation.landscapeRight",
      ]);
      expect(find.text("Ultrawide"), findsOneWidget);
      expect(tester.getCenter(find.text("Record")).dx, greaterThan(680));
      expect(tester.widget<Texture>(find.byType(Texture)).textureId, 17);
      expect(
        tester.getSize(find.byType(Texture)).aspectRatio,
        closeTo(16 / 9, .002),
      );
      await tester.tap(find.text("Check mount"));
      await tester.pump();
      expect(find.text("Show your hands in the box."), findsOneWidget);
      expect(find.text("Record anyway"), findsOneWidget);

      recorder.flip();
      await tester.pump();
      expect(
        tester.widget<RotatedBox>(find.byType(RotatedBox)).quarterTurns,
        2,
      );
      await tester.pumpWidget(const SizedBox.shrink());
      expect(orientations, ["DeviceOrientation.portraitUp"]);
    },
  );
}

class _ReadyRecorder extends CaptureRecorderProvider {
  _ReadyRecorder()
    : super(
        preferences: InMemoryRecorderPreferences(),
        permissions: const _TestPermissions(),
      );

  Map<String, Object?>? snapshot;
  int rotation = 0;
  @override
  CaptureRecorderState get state => CaptureRecorderState.ready;
  @override
  bool get isSessionReady => true;
  @override
  int get textureId => 17;
  @override
  int get previewWidth => 1920;
  @override
  int get previewHeight => 1080;
  @override
  int get previewRotation => rotation;
  @override
  String get cameraLens => "ultrawide";
  @override
  Map<String, Object?>? get mountCheck => snapshot;

  @override
  Future<void> initializeSession({RecordingConfig? configOverride}) async {}
  @override
  Future<void> shutdownSessionForPageExit() async {}
  @override
  Future<void> checkMount() async {
    snapshot = {
      "status": "warn",
      "hint": "Show your hands in the box.",
      "roll_degrees": 3.0,
    };
    notifyListeners();
  }

  void flip() {
    rotation = 180;
    notifyListeners();
  }
}

class _TestPermissions implements RecorderPermissions {
  const _TestPermissions();
  @override
  Future<bool> isCameraPermissionGranted() async => true;
  @override
  Future<bool> openSettings() async => true;
}
