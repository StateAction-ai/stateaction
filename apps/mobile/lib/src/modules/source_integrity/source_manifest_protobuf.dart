import "package:stateaction_contracts/stateaction_contracts.dart";

List<int> encodeSourceManifest(Map<String, Object?> manifest) {
  final data = Map<String, Object?>.of(manifest)
    ..remove("schema")
    ..["kind"] = "stateaction.recording_source";
  final simulation = data["simulation"];
  if (simulation is Map<String, Object?>) {
    data["simulation"] = Map<String, Object?>.of(simulation)..remove("schema");
  }
  return (RecordingSource()..mergeFromProto3Json(data)).writeToBuffer();
}
