import "dart:convert";

import "package:stateaction_contracts/stateaction_contracts.dart";
import "package:stateaction_collector/src/core/contracts/published_contracts.dart";

const recordingProtobufMediaType = "application/x-protobuf";
const recordingControlMaxBytes = 1024 * 1024;

List<int> encodeRecordingCreate(Map<String, Object?> journal) {
  PublishedContracts.registry.parse<Object?>(
    "http.recording-create.v2",
    journal,
  );
  final data = Map<String, Object?>.of(journal)..remove("schema");
  final simulation = data["simulation"];
  if (simulation is Map<String, Object?>) {
    data["simulation"] = Map<String, Object?>.of(simulation)..remove("schema");
  }
  return (RecordingCreate()..mergeFromProto3Json(data)).writeToBuffer();
}

List<int> encodeRecordingSeal(Map<String, Object?> journal) {
  PublishedContracts.registry.parse<Object?>("http.recording-seal.v1", journal);
  return (RecordingSeal()..mergeFromProto3Json(journal)).writeToBuffer();
}

Map<String, Object?> decodeRecordingSuccess(
  String contract,
  List<int> bytes, {
  required bool registration,
}) {
  final RecordingSuccess success;
  try {
    success = RecordingSuccess.fromBuffer(bytes);
  } on Exception {
    throw const FormatException("Invalid recording protobuf");
  }

  final Map<String, Object?> data;
  if (registration &&
      success.hasRegistration() &&
      success.registration.hasRecording()) {
    data = {
      "recording": _recordingView(success.registration.recording),
      "collectionPermissionRef": success.registration.collectionPermissionRef,
    };
  } else if (!registration && success.hasRecording()) {
    data = _recordingView(success.recording);
  } else {
    throw const FormatException("Unexpected recording response");
  }
  return PublishedContracts.parseSuccessData(
    contract,
    utf8.encode(jsonEncode({"requestId": success.requestId, "data": data})),
  );
}

Map<String, Object?> _recordingView(Recording recording) {
  final data = recording.toProto3Json() as Map<String, Object?>;
  data.putIfAbsent("files", () => <Object?>[]);
  data.putIfAbsent("missingRequiredRoles", () => <String>[]);
  if (recording.hasSimulation()) {
    final simulation = data["simulation"]! as Map<String, Object?>;
    simulation["schema"] = "stateaction.simulation_provenance.v1";
  }
  return data;
}
