import "dart:convert";

import "package:flutter_test/flutter_test.dart";
import "package:http/http.dart" as http;
import "package:http/testing.dart";
import "package:stateaction_contracts/stateaction_contracts.dart";
import "package:stateaction_collector/src/core/contracts/published_contracts.dart";
import "package:stateaction_collector/src/modules/auth/session/auth_http_client.dart";
import "package:stateaction_collector/src/modules/auth/session/backend_origin.dart";
import "package:stateaction_collector/src/modules/auth/session/secret_store.dart";
import "package:stateaction_collector/src/modules/auth/session/session_cookie_jar.dart";
import "package:stateaction_collector/src/modules/owner_upload/owner_control_api.dart";

const _id = "3f1b8c2e-6a4d-4e7b-9c1a-2b5d8e9f0a11";
const _profile = "h264_mcap_simulation_v1";
const _time = "2026-11-02T08:00:00.123456789Z";
const _headers = {"content-type": "application/x-protobuf"};

const _simulation = {
  "qualification": "simulation_only",
  "mappedTimelineSemantics": "simulation_transport_only",
  "productionQualified": false,
  "provenance": {
    "camera": {"status": "known", "label": "fixture"},
    "encoder": {"status": "unknown"},
    "clock": {"status": "unknown"},
  },
};

const _recording = {
  "recordingId": _id,
  "clientRecordingId": _id,
  "ownerUserId": "alice",
  "status": "registered",
  "rgbProfile": _profile,
  "createdAt": _time,
  "simulation": _simulation,
};

const _create = {
  "schema": "stateaction.recording_create.v2",
  "clientRecordingId": _id,
  "captureFormat": "stateaction.capture.v1",
  "rgbProfile": _profile,
  "startedAt": _time,
  "device": {"model": "Pixel", "osVersion": "14", "appVersion": "0.0.1"},
  "simulation": {
    ..._simulation,
    "schema": "stateaction.simulation_provenance.v1",
  },
};

List<int> _wire(Map<String, Object?> data) =>
    (RecordingSuccess()..mergeFromProto3Json({"requestId": _id, ...data}))
        .writeToBuffer();

OwnerControlApi _api(http.Client transport) {
  final origin = BackendOrigin.parse("https://example.test");
  final client = AuthHttpClient(
    origin: origin,
    jar: SessionCookieJar(origin: origin, store: MemorySecretStore()),
    clientKind: "test",
    client: transport,
  );
  addTearDown(client.close);
  return OwnerControlApi(client);
}

Matcher _failure(ControlFailure failure, {String? code}) =>
    isA<ControlApiException>()
        .having((e) => e.failure, "failure", failure)
        .having((e) => e.code, "code", code);

final _reservation = {
  "recordingId": _id,
  "clientUploadId": "aaaaaaaa-0000-4000-8000-000000000001",
  "role": "source_mcap",
  "sizeBytes": "107374182400",
  "sha256": "a" * 64,
};

final _uploadPlan = {
  "fileId": "aaaaaaaa-0000-4000-8000-000000000002",
  "recordingId": _id,
  "role": _reservation["role"],
  "sizeBytes": _reservation["sizeBytes"],
  "sha256": _reservation["sha256"],
  "transportEpoch": 4,
  "partSizeBytes": "67108864",
  "partCount": 1600,
  "state": "reserved",
  "transportExpiresAt": _time,
};

List<int> _uploadWire(Map<String, Object?> data) =>
    (UploadSuccess()..mergeFromProto3Json({"requestId": _id, ...data}))
        .writeToBuffer();

void main() {
  test(
    "registration preserves simulated provenance and nanosecond timestamps",
    () async {
      final api = _api(
        MockClient((request) async {
          expect(request.headers["content-type"], "application/x-protobuf");
          expect(request.headers["accept"], "application/x-protobuf");
          expect(request.headers["origin"], "https://example.test");
          final create = RecordingCreate.fromBuffer(request.bodyBytes);
          expect(create.startedAt, _time);
          expect(create.device.model, "Pixel");
          expect(create.simulation.hasProductionQualified(), isTrue);
          expect(create.simulation.productionQualified, isFalse);
          expect(create.simulation.provenance.camera.label, "fixture");
          expect(create.simulation.provenance.encoder.hasLabel(), isFalse);
          return http.Response.bytes(
            _wire({
              "registration": {
                "recording": _recording,
                "collectionPermissionRef": "fixture-r1",
              },
            }),
            201,
            headers: _headers,
          );
        }),
      );
      final data = await api.register(_create, api.jarGeneration);
      expect(data, {
        "collectionPermissionRef": "fixture-r1",
        "recording": {
          ..._recording,
          "simulation": _create["simulation"],
          "files": <Object?>[],
          "missingRequiredRoles": <Object?>[],
        },
      });
    },
  );

  test("seal preserves the maximum file size and explicit false", () async {
    final file = {
      "fileId": _id,
      "role": "source_mcap",
      "sizeBytes": "107374182400",
      "sha256": List.filled(64, "a").join(),
      "required": true,
    };
    final inventory = {
      "files": [
        file,
        for (final (index, role) in [
          "source_manifest",
          "recorder_metadata",
          "calibration",
        ].indexed)
          {
            ...file,
            "fileId": "aaaaaaaa-0000-4000-8000-00000000000$index",
            "role": role,
            "sizeBytes": "256",
            "required": role != "calibration",
          },
      ],
    };
    final viewFile = {...file, "state": "reserved"};
    final api = _api(
      MockClient((request) async {
        final seal = RecordingSeal.fromBuffer(request.bodyBytes);
        expect(seal.files.first.sizeBytes.toString(), file["sizeBytes"]);
        final calibration = seal.files.last;
        expect(calibration.role, "calibration");
        expect(calibration.hasRequired(), isTrue);
        expect(calibration.required, isFalse);
        return http.Response.bytes(
          _wire({
            "recording": {
              ..._recording,
              "files": [viewFile],
            },
          }),
          200,
          headers: _headers,
        );
      }),
    );
    final data = await api.seal(_id, inventory, api.jarGeneration);
    expect(data["files"], [viewFile]);
  });

  test(
    "malformed, wrong-variant, and invalid protobuf successes fail closed",
    () async {
      final answers = [
        [0x0a, 0xff],
        _wire({
          "registration": {"collectionPermissionRef": "r1"},
        }),
        _wire({
          "recording": {..._recording, "simulation": null},
        }),
        _wire({
          "recording": {
            ..._recording,
            "files": [
              {
                "fileId": _id,
                "role": "source_mcap",
                "sizeBytes": "18446744073709551615",
                "sha256": List.filled(64, "a").join(),
                "required": false,
                "state": "reserved",
              },
            ],
          },
        }),
      ].iterator;
      final api = _api(
        MockClient((request) async {
          expect(request.method, "GET");
          expect(request.bodyBytes, isEmpty);
          expect(request.headers["accept"], "application/x-protobuf");
          expect(answers.moveNext(), isTrue);
          return http.Response.bytes(answers.current, 200, headers: _headers);
        }),
      );
      for (var i = 0; i < 4; i++) {
        await expectLater(
          api.getRecording(_id, api.jarGeneration),
          throwsA(_failure(ControlFailure.contract)),
        );
      }
    },
  );

  test(
    "bounds streamed replies and preserves status and safe JSON errors",
    () async {
      var requests = 0;
      final chunk = List.filled(512 * 1024, 0);
      Stream<List<int>> oversized() async* {
        yield chunk;
        yield chunk;
        yield [0];
        fail("The oversized response should be cancelled");
      }

      final api = _api(
        MockClient.streaming((request, _) async {
          requests++;
          return switch (requests) {
            1 => http.StreamedResponse(oversized(), 200, headers: _headers),
            2 => http.StreamedResponse(oversized(), 401),
            _ => http.StreamedResponse(
              Stream.value(
                utf8.encode('{"error":{"code":"idempotency_conflict"}}'),
              ),
              409,
            ),
          };
        }),
      );
      await expectLater(
        api.getRecording(_id, api.jarGeneration),
        throwsA(_failure(ControlFailure.contract)),
      );
      await expectLater(
        api.getRecording(_id, api.jarGeneration),
        throwsA(_failure(ControlFailure.unauthenticated)),
      );
      await expectLater(
        api.register(_create, api.jarGeneration),
        throwsA(
          _failure(ControlFailure.conflict, code: "idempotency_conflict"),
        ),
      );
      expect(requests, 3);
    },
  );
  test(
    "protobuf reservation projects the same plan as the legacy JSON response",
    () async {
      final legacyEnvelope = utf8.encode(
        jsonEncode({"requestId": _id, "data": _uploadPlan}),
      );
      final legacyPlan = PublishedContracts.parseSuccessData(
        "http.upload-plan.v1",
        legacyEnvelope,
      );

      final api = _api(
        MockClient((request) async {
          expect(request.method, "POST");
          expect(request.url.path, "/api/v1/uploads");
          expect(request.headers["accept"], "application/x-protobuf");
          expect(request.headers["content-type"], "application/x-protobuf");
          final binary = SourceUploadCreate.fromBuffer(request.bodyBytes);
          expect(binary.toProto3Json(), jsonDecode(jsonEncode(_reservation)));
          return http.Response.bytes(
            _uploadWire({"plan": _uploadPlan}),
            201,
            headers: _headers,
          );
        }),
      );

      final plan = await api.createUpload(_reservation, api.jarGeneration);
      expect(plan.data, legacyPlan);
      expect(plan.json, jsonEncode(legacyPlan));
      expect(plan.sizeBytes, "107374182400");
      expect(plan.transportEpoch, 4);
    },
  );

  test(
    "upload lookup and explicit transitions use their existing HTTP paths",
    () async {
      final fileId = _uploadPlan["fileId"]! as String;
      final paths = <String>[];
      final api = _api(
        MockClient((request) async {
          expect(request.headers["accept"], "application/x-protobuf");
          paths.add("${request.method} ${request.url.path}");
          if (request.method == "GET") {
            expect(request.bodyBytes, isEmpty);
          } else {
            expect(request.headers["content-type"], "application/x-protobuf");
            expect(
              UploadTransition.fromBuffer(
                request.bodyBytes,
              ).expectedTransportEpoch,
              4,
            );
          }
          return http.Response.bytes(
            _uploadWire({
              "plan": {
                ..._uploadPlan,
                if (request.url.path.endsWith("/restart")) "transportEpoch": 5,
              },
            }),
            200,
            headers: _headers,
          );
        }),
      );
      final generation = api.jarGeneration;
      expect((await api.getUpload(fileId, generation)).transportEpoch, 4);
      expect((await api.reconcile(fileId, 4, generation)).transportEpoch, 4);
      expect((await api.restart(fileId, 4, generation)).transportEpoch, 5);
      expect(paths, [
        "GET /api/v1/uploads/$fileId",
        "POST /api/v1/uploads/$fileId/reconcile",
        "POST /api/v1/uploads/$fileId/restart",
      ]);
    },
  );

  test(
    "upload plan calls reject a different oneof arm and invalid plan",
    () async {
      final answers = [
        _uploadWire({
          "signed": {"transportEpoch": 4},
        }),
        _uploadWire({
          "receipts": {"transportEpoch": 4},
        }),
        _uploadWire({
          "plan": {..._uploadPlan, "partCount": 1},
        }),
      ].iterator;
      final api = _api(
        MockClient((request) async {
          expect(answers.moveNext(), isTrue);
          return http.Response.bytes(answers.current, 200, headers: _headers);
        }),
      );
      final fileId = _uploadPlan["fileId"]! as String;
      for (var i = 0; i < 3; i++) {
        await expectLater(
          api.getUpload(fileId, api.jarGeneration),
          throwsA(_failure(ControlFailure.contract)),
        );
      }
    },
  );

  test("an upload error never retries the reservation using JSON", () async {
    var requests = 0;
    final api = _api(
      MockClient((request) async {
        requests++;
        expect(request.headers["content-type"], "application/x-protobuf");
        return http.Response(
          requests == 1
              ? '{"error":{"code":"unsupported_media_type","message":"ignored"}}'
              : '{"error":{"code":"unauthenticated"}}',
          requests == 1 ? 415 : 401,
          headers: {"content-type": "application/json"},
        );
      }),
    );
    await expectLater(
      api.createUpload(_reservation, api.jarGeneration),
      throwsA(_failure(ControlFailure.invalid, code: "unsupported_media_type")),
    );
    expect(requests, 1);
    await expectLater(
      api.reconcile(_uploadPlan["fileId"]! as String, 4, api.jarGeneration),
      throwsA(
        _failure(ControlFailure.unauthenticated, code: "unauthenticated"),
      ),
    );
    expect(requests, 2);
  });

  test(
    "invalid epoch or superseded owner cannot send an upload transition",
    () async {
      final api = _api(MockClient((_) async => fail("Unexpected request")));
      final fileId = _uploadPlan["fileId"]! as String;
      await expectLater(
        api.restart(fileId, 1001, api.jarGeneration),
        throwsA(_failure(ControlFailure.invalid)),
      );
      await expectLater(
        api.reconcile(fileId, 4, api.jarGeneration + 1),
        throwsA(_failure(ControlFailure.superseded)),
      );
    },
  );
  test("validated plan retains the exact bounded submessage", () async {
    final canonical = (UploadPlan()..mergeFromProto3Json(_uploadPlan))
        .writeToBuffer();
    // Move the first field to the end so reserializing cannot pass this test.
    final firstFieldEnd = 2 + canonical[1];
    expect(canonical.first, 0x0a);
    final plan = [
      ...canonical.sublist(firstFieldEnd),
      ...canonical.sublist(0, firstFieldEnd),
    ];
    final requestId = utf8.encode(_id);
    final length = [plan.length & 0x7f | 0x80, plan.length >> 7];
    final bytes = [
      0x12,
      ...length,
      ...plan,
      0x0a,
      requestId.length,
      ...requestId,
    ];
    final api = _api(
      MockClient(
        (_) async => http.Response.bytes(bytes, 200, headers: _headers),
      ),
    );
    final document = await api.getUpload(
      _uploadPlan["fileId"]! as String,
      api.jarGeneration,
    );
    expect(document.planProtobuf, plan);
    expect(document.planProtobuf, isNot(canonical));
  });

  test("multiple plan submessages cannot supply enqueue bytes", () async {
    final canonical = _uploadWire({"plan": _uploadPlan});
    final planStart = 2 + _id.length;
    expect(canonical[planStart], 0x12);
    final api = _api(
      MockClient(
        (_) async => http.Response.bytes(
          [...canonical, ...canonical.sublist(planStart)],
          200,
          headers: _headers,
        ),
      ),
    );
    await expectLater(
      api.getUpload(_uploadPlan["fileId"]! as String, api.jarGeneration),
      throwsA(_failure(ControlFailure.contract)),
    );
  });
}
