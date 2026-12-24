import "dart:convert";
import "dart:typed_data";

import "package:stateaction_contracts/stateaction_contracts.dart";
import "package:stateaction_collector/src/modules/auth/session/auth_http_client.dart";
import "recording_protobuf.dart";
import "upload_protobuf.dart";

enum ControlFailure {
  /// 401: the session ended. Same-owner sign-in is required; nothing restarts.
  unauthenticated,
  forbidden,

  /// 404 for the owner (unknown or not theirs; the server does not say which).
  notFound,

  /// 409 (`conflict`, `idempotency_conflict`, stale epoch): never retried
  /// blindly; the orchestrator re-reads the file plan.
  conflict,

  /// 422 / 413 / 406: the request was refused as invalid.
  invalid,

  /// Network, timeout, 5xx or a rate limit: safe to try again later with the
  /// identical frozen request.
  transient,

  /// A 2xx whose body does not satisfy the published contract.
  contract,

  /// The session changed (logout/sign-in) after the step was decided.
  superseded,
}

class ControlApiException implements Exception {
  const ControlApiException(this.failure, [this.code]);
  final ControlFailure failure;

  /// Server error code (`idempotency_conflict`, `conflict`, ...), if any.
  final String? code;
  @override
  String toString() => "ControlApiException($failure, $code)";
}

/// A validated `http.upload-plan.v1` document and the exact JSON handed to the
/// native uploader.
class UploadPlanDocument {
  const UploadPlanDocument(this.data, this.json, {this.planProtobuf});
  final Map<String, Object?> data;
  final String json;
  final Uint8List? planProtobuf;

  String get fileId => data["fileId"]! as String;
  String get recordingId => data["recordingId"]! as String;
  String get role => data["role"]! as String;
  String get sizeBytes => data["sizeBytes"]! as String;
  String get sha256 => data["sha256"]! as String;
  int get transportEpoch => data["transportEpoch"]! as int;
  String get state => data["state"]! as String;
}

/// Typed `/api/v1` client for the owner-bound upload workflow. Uses the same
/// Better Auth cookie session through [AuthHttpClient]; it never talks to a
/// storage provider and never handles a part URL.
class OwnerControlApi {
  OwnerControlApi(this._client);

  final AuthHttpClient _client;

  static const _registrationContract = "http.recording-registration.v2";

  int get jarGeneration => _client.jar.generation;

  Future<Map<String, Object?>> register(
    Map<String, Object?> createV2,
    int generation,
  ) => _request(
    "POST",
    "/api/v1/recordings",
    decodeSuccess: (bytes) => decodeRecordingSuccess(
      _registrationContract,
      bytes,
      registration: true,
    ),
    encodeBody: () => encodeRecordingCreate(createV2),
    generation: generation,
  );

  Future<Map<String, Object?>> getRecording(
    String recordingId,
    int generation,
  ) => _request(
    "GET",
    "/api/v1/recordings/$recordingId",
    decodeSuccess: _decodeRecordingView,
    generation: generation,
  );

  /// Returns the sealed `http.recording.v2` view.
  Future<Map<String, Object?>> seal(
    String recordingId,
    Map<String, Object?> sealBody,
    int generation,
  ) => _request(
    "POST",
    "/api/v1/recordings/$recordingId/seal",
    decodeSuccess: _decodeRecordingView,
    encodeBody: () => encodeRecordingSeal(sealBody),
    generation: generation,
  );

  Future<UploadPlanDocument> createUpload(
    Map<String, Object?> body,
    int generation,
  ) => _request(
    "POST",
    "/api/v1/uploads",
    decodeSuccess: _decodePlan,
    encodeBody: () => encodeSourceUploadCreate(body),
    generation: generation,
  );

  Future<UploadPlanDocument> getUpload(String fileId, int generation) =>
      _request(
        "GET",
        "/api/v1/uploads/$fileId",
        decodeSuccess: _decodePlan,
        generation: generation,
      );

  /// Reconcile an uncertain `completing` upload (read-only for the provider).
  Future<UploadPlanDocument> reconcile(
    String fileId,
    int expectedEpoch,
    int generation,
  ) => _request(
    "POST",
    "/api/v1/uploads/$fileId/reconcile",
    decodeSuccess: _decodePlan,
    encodeBody: () => encodeUploadTransition(expectedEpoch),
    generation: generation,
  );

  /// Full restart of an expired multipart upload (new epoch, full
  /// retransmission). Only ever called for an explicit user decision.
  Future<UploadPlanDocument> restart(
    String fileId,
    int expectedEpoch,
    int generation,
  ) => _request(
    "POST",
    "/api/v1/uploads/$fileId/restart",
    decodeSuccess: _decodePlan,
    encodeBody: () => encodeUploadTransition(expectedEpoch),
    generation: generation,
  );

  static UploadPlanDocument _decodePlan(List<int> bytes) {
    final (:data, :planProtobuf) = decodeUploadPlan(bytes);
    return UploadPlanDocument(
      data,
      jsonEncode(data),
      planProtobuf: planProtobuf.asUnmodifiableView(),
    );
  }

  static Map<String, Object?> _decodeRecordingView(List<int> bytes) =>
      decodeRecordingSuccess("http.recording.v2", bytes, registration: false);

  Future<T> _request<T>(
    String method,
    String path, {
    required T Function(List<int>) decodeSuccess,
    required int generation,
    List<int> Function()? encodeBody,
  }) async {
    if (jarGeneration != generation) {
      throw const ControlApiException(ControlFailure.superseded);
    }
    final List<int>? byteBody;
    try {
      byteBody = encodeBody?.call();
    } on ContractViolation {
      throw const ControlApiException(ControlFailure.invalid);
    } on FormatException {
      throw const ControlApiException(ControlFailure.invalid);
    }
    if (byteBody != null && byteBody.length > recordingControlMaxBytes) {
      throw const ControlApiException(ControlFailure.invalid);
    }
    final outcome = await _client.sendApi(
      method,
      path,
      byteBody: byteBody,
      maxResponseBytes: recordingControlMaxBytes,
      headers: {
        "accept": recordingProtobufMediaType,
        if (byteBody != null) "content-type": recordingProtobufMediaType,
      },
      expectedJarGeneration: generation,
    );
    final ApiExchange exchange;
    switch (outcome) {
      case AuthOk(:final value):
        exchange = value;
      case AuthUnavailable(:final message):
        throw ControlApiException(
          message.startsWith("The session changed")
              ? ControlFailure.superseded
              : ControlFailure.transient,
        );
      case AuthRejected():
        throw const ControlApiException(ControlFailure.transient);
    }
    if (exchange.jarGeneration != generation || jarGeneration != generation) {
      throw const ControlApiException(ControlFailure.superseded);
    }
    if (exchange.isSuccess) {
      try {
        if (exchange.contentType?.split(";").first.trim().toLowerCase() !=
            recordingProtobufMediaType) {
          throw const FormatException(
            "Unexpected control response content type",
          );
        }
        return decodeSuccess(exchange.bodyBytes);
      } on ContractViolation {
        throw const ControlApiException(ControlFailure.contract);
      } on FormatException {
        throw const ControlApiException(ControlFailure.contract);
      }
    }
    throw ControlApiException(
      _classify(exchange.statusCode),
      _errorCode(exchange.bodyBytes),
    );
  }

  static ControlFailure _classify(int status) {
    if (status == 401) return ControlFailure.unauthenticated;
    if (status == 403) return ControlFailure.forbidden;
    if (status == 404) return ControlFailure.notFound;
    if (status == 409) return ControlFailure.conflict;
    if (status == 406 || status == 413 || status == 415 || status == 422) {
      return ControlFailure.invalid;
    }
    if (status == 400) return ControlFailure.invalid;
    return ControlFailure.transient;
  }

  static String? _errorCode(List<int> bytes) {
    try {
      final decoded = jsonDecode(utf8.decode(bytes));
      if (decoded is Map) {
        final error = decoded["error"];
        if (error is Map && error["code"] is String) {
          final code = error["code"] as String;
          return RegExp(r"^[a-z_]{1,48}$").hasMatch(code) ? code : null;
        }
      }
    } on FormatException {
      // fall through
    }
    return null;
  }
}
