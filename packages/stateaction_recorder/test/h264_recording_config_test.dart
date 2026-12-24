import "package:flutter/foundation.dart";
import "package:flutter/services.dart";
import "package:flutter_test/flutter_test.dart";
import "package:stateaction_recorder/stateaction_recorder.dart";

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    "Android JPEG defaults to the supported rate and preserves saved requests",
    () {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      final preferences = InMemoryRecorderPreferences();
      final manager = CaptureRecordingConfigManager(
        preferences: preferences,
        rgbCodec: RgbVideoCodec.jpeg,
      );
      addTearDown(manager.dispose);
      manager.loadPersistedToggles();
      expect(manager.recordingConfig.toMap()["rgbHz"], 15);
      manager.rgbHz = 30;
      manager.loadPersistedToggles();
      expect(manager.recordingConfig.toMap()["rgbHz"], 30);
    },
  );

  test("legacy configuration stays JPEG without simulation", () {
    final map = const RecordingConfig().toMap();
    expect(map["rgbCodec"], "jpeg");
    expect(map["h264SimulationMode"], isFalse);
    expect(map["rgbVideoHeight"], 1080);
  });

  test("hardware configuration preserves explicit native profile", () {
    final map = const RecordingConfig(rgbCodec: RgbVideoCodec.h264).toMap();
    expect(map["rgbCodec"], "h264");
    expect(map["rgbHz"], 30);
    expect(map["rgbVideoHeight"], 1080);
    expect(map["imuHz"], 100);
    expect(map["recordImu"], isTrue);
    expect(map["h264SimulationMode"], isFalse);
  });

  test("simulation uses a separately declared raster", () {
    final manager = CaptureRecordingConfigManager(
      preferences: InMemoryRecorderPreferences(),
      rgbCodec: RgbVideoCodec.h264,
      h264SimulationMode: true,
    );
    final map = manager.recordingConfig.toMap();
    expect(map["rgbCodec"], "h264");
    expect(map["h264SimulationMode"], isTrue);
    expect(map["rgbVideoHeight"], 480);
  });

  test("unsupported codec and incoherent simulation fail visibly", () {
    expect(() => RgbVideoCodec.fromBuildValue("hevc"), throwsArgumentError);
    expect(
      () => const RecordingConfig(h264SimulationMode: true).toMap(),
      throwsArgumentError,
    );
    expect(
      () => CaptureRecordingConfigManager(
        preferences: InMemoryRecorderPreferences(),
        rgbCodec: RgbVideoCodec.jpeg,
        h264SimulationMode: true,
      ),
      throwsArgumentError,
    );
  });

  test("hardware profile cannot silently lower resolution or rate", () {
    for (final config in <RecordingConfig>[
      const RecordingConfig(rgbCodec: RgbVideoCodec.h264, rgbHz: 15),
      const RecordingConfig(rgbCodec: RgbVideoCodec.h264, recordRgb: false),
      const RecordingConfig(
        rgbCodec: RgbVideoCodec.h264,
        rgbVideoResolution: RgbVideoResolution.hd720,
      ),
    ]) {
      expect(config.toMap, throwsArgumentError);
    }
  });

  group("platform channel boundary", () {
    const channel = MethodChannel("capture_recorder");
    final calls = <MethodCall>[];

    setUp(() {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      calls.clear();
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            calls.add(call);
            return <String, dynamic>{"success": true};
          });
    });

    tearDown(() {
      debugDefaultTargetPlatformOverride = null;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, null);
    });

    test(
      "Android initialize and start receive the same H.264 test profile",
      () async {
        const config = RecordingConfig(
          rgbCodec: RgbVideoCodec.h264,
          h264SimulationMode: true,
        );
        await CaptureRecorderService.initializeSession(
          preferences: config.toMap(),
        );
        await CaptureRecorderService.startRecording(config: config);
        expect(calls.map((call) => call.method), <String>[
          "initializeSession",
          "startRecording",
        ]);
        for (final call in calls) {
          expect((call.arguments as Map)["rgbCodec"], "h264");
          expect((call.arguments as Map)["h264SimulationMode"], isTrue);
          expect((call.arguments as Map)["rgbVideoHeight"], 480);
        }
      },
    );

    test(
      "iOS rejects H.264 instead of silently invoking the JPEG interop",
      () async {
        debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
        expect(
          CaptureRecorderService.startRecording(
            config: const RecordingConfig(rgbCodec: RgbVideoCodec.h264),
          ),
          throwsA(isA<CaptureRecorderServiceException>()),
        );
        expect(
          CaptureRecorderService.initializeSession(
            preferences: <String, dynamic>{"rgbCodec": "h264"},
          ),
          throwsA(isA<CaptureRecorderServiceException>()),
        );
        expect(calls, isEmpty);
      },
    );
  });
}
