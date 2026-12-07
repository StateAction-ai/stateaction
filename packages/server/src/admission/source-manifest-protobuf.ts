import { fromBinary } from "@bufbuild/protobuf";
import {
  RecordingSourceSchema,
  type ProvenanceSource,
  type RecordingSource,
} from "@stateaction/contracts";

const RECORDING_SOURCE_KIND = "stateaction.recording_source";

export function decodeSourceManifest(bytes: Uint8Array) {
  let source: RecordingSource;
  try {
    source = fromBinary(RecordingSourceSchema, bytes, {
      readUnknownFields: false,
    });
  } catch {
    return undefined;
  }
  if (source.kind !== RECORDING_SOURCE_KIND) return undefined;

  const { counts, simulation } = source;
  return {
    schema: "stateaction.recording_source.v2",
    recording_id: source.recordingId,
    client_recording_id: source.clientRecordingId,
    owner_user_id: source.ownerUserId,
    capture_format: source.captureFormat,
    rgb_profile: source.rgbProfile,
    capture_config_sha256: source.captureConfigSha256,
    close_status: source.closeStatus,
    files: source.files.map(
      ({ fileId, role, required, sizeBytes, sha256 }) => ({
        file_id: fileId,
        role,
        ...(required !== undefined && { required }),
        size_bytes: sizeBytes.toString(),
        sha256,
      }),
    ),
    clock_domains: source.clockDomains,
    channels: source.channels.map(
      ({ topic, messageEncoding, schemaName, clockDomain, messageCount }) => ({
        topic,
        message_encoding: messageEncoding,
        schema_name: schemaName,
        clock_domain: clockDomain,
        ...(messageCount !== undefined && {
          message_count: messageCount.toString(),
        }),
      }),
    ),
    ...(counts && {
      counts: {
        ...(counts.videoFrames !== undefined && {
          video_frames: counts.videoFrames.toString(),
        }),
        ...(counts.droppedVideoFrames !== undefined && {
          dropped_video_frames: counts.droppedVideoFrames.toString(),
        }),
        ...(counts.motionEvents !== undefined && {
          motion_events: counts.motionEvents.toString(),
        }),
      },
    }),
    collection_permission_ref: source.collectionPermissionRef,
    source_verification: source.sourceVerification,
    ...(simulation && { simulation: projectSimulation(simulation) }),
  };
}

function projectSimulation(
  simulation: NonNullable<RecordingSource["simulation"]>,
) {
  const { provenance, productionQualified } = simulation;
  return {
    schema: "stateaction.simulation_provenance.v1",
    qualification: simulation.qualification,
    mapped_timeline_semantics: simulation.mappedTimelineSemantics,
    ...(productionQualified !== undefined && {
      production_qualified: productionQualified,
    }),
    ...(provenance && {
      provenance: {
        ...(provenance.camera && { camera: projectSource(provenance.camera) }),
        ...(provenance.encoder && {
          encoder: projectSource(provenance.encoder),
        }),
        ...(provenance.clock && { clock: projectSource(provenance.clock) }),
      },
    }),
  };
}

function projectSource({ status, label }: ProvenanceSource) {
  return { status, ...(label !== undefined && { label }) };
}
