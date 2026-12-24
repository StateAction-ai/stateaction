import "dart:convert";
import "dart:typed_data";

import "package:stateaction_contracts/stateaction_contracts.dart";
import "package:stateaction_recorder/stateaction_recorder.dart"
    show NativeUploadBridge;
import "package:stateaction_collector/src/core/contracts/published_contracts.dart";

const uploadPlanContract = "http.upload-plan.v1";

List<int> encodeSourceUploadCreate(Map<String, Object?> body) {
  PublishedContracts.registry.parse<Object?>("http.upload-create.v1", body);
  return (SourceUploadCreate()..mergeFromProto3Json(body)).writeToBuffer();
}

List<int> encodeUploadTransition(int expectedEpoch) {
  final body = {"expectedTransportEpoch": expectedEpoch};
  PublishedContracts.registry.parse<Object?>("http.upload-transition.v1", body);
  return UploadTransition(
    expectedTransportEpoch: expectedEpoch,
  ).writeToBuffer();
}

({Map<String, Object?> data, Uint8List planProtobuf}) decodeUploadPlan(
  List<int> bytes,
) {
  final UploadSuccess success;
  try {
    success = UploadSuccess.fromBuffer(bytes);
  } on Exception {
    throw const FormatException("Invalid upload protobuf");
  }
  if (!success.hasPlan() || success.plan.unknownFields.isNotEmpty) {
    throw const FormatException("Unexpected upload response");
  }
  final data = PublishedContracts.parseSuccessData(
    uploadPlanContract,
    utf8.encode(
      jsonEncode({
        "requestId": success.requestId,
        "data": success.plan.toProto3Json(),
      }),
    ),
  );
  return (data: data, planProtobuf: _exactPlan(bytes));
}

// The two fields of a plan success are length-delimited. Require one of each
// so the raw submessage cannot differ from the one validated by the decoder.
Uint8List _exactPlan(List<int> bytes) {
  var offset = 0;
  var hasRequestId = false;
  Uint8List? plan;

  Never malformed() =>
      throw const FormatException("Invalid upload plan envelope");

  int readVarint32() {
    var value = 0;
    for (var shift = 0; shift < 32 && offset < bytes.length; shift += 7) {
      final next = bytes[offset++];
      value |= (next & 0x7f) << shift;
      if (next < 0x80 && value <= 0xffffffff) return value;
    }
    malformed();
  }

  while (offset < bytes.length) {
    final tag = readVarint32();
    final length = readVarint32();
    if (length > bytes.length - offset) malformed();
    switch (tag) {
      case 0x0a: // UploadSuccess.request_id
        if (hasRequestId) malformed();
        hasRequestId = true;
      case 0x12: // UploadSuccess.plan
        if (plan != null ||
            length == 0 ||
            length > NativeUploadBridge.maxPlanProtobufBytes) {
          malformed();
        }
        plan = Uint8List(length)..setRange(0, length, bytes, offset);
      default:
        malformed();
    }
    offset += length;
  }
  if (!hasRequestId || plan == null) malformed();
  return plan;
}
