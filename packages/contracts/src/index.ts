import { Ajv2020 } from "ajv/dist/2020.js";
import schema from "../api/platform-verify.v1.schema.json" with { type: "json" };
export * from "./canonical.js";
export * from "./modal-binding.js";
export * from "./validate.js";
export * from "./types.js";
export * from "./simulation.js";
export {
  captionSteps,
  checkSealedInventory,
  HAND_ARRAY_SHAPES,
  moduleManifestEntry,
  SEGMENT_ID_NAMESPACE,
  segmentId,
  STAGE_ROLES,
  type RuleViolation,
} from "./rules.js";
export type PlatformVerifyRequest = { requestId: string };
export type WorkerHealth = {
  protocolVersion: 1;
  requestId: string;
  status: "ok";
  python: string;
  workerVersion: string;
};
export type PlatformVerifyResult = {
  requestId: string;
  renderRunId: string;
  worker: WorkerHealth;
};
const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = ajv.compile<PlatformVerifyRequest>(schema);
export function parsePlatformVerifyRequest(
  value: unknown,
): PlatformVerifyRequest {
  if (!validate(value))
    throw new TypeError("Invalid platform verification request");
  return value;
}
export function parseWorkerHealth(value: unknown): WorkerHealth {
  if (typeof value !== "object" || value === null)
    throw new TypeError("Invalid worker health");
  const item = value as Record<string, unknown>;
  parsePlatformVerifyRequest({ requestId: item.requestId });
  if (
    item.protocolVersion !== 1 ||
    item.status !== "ok" ||
    typeof item.python !== "string" ||
    typeof item.workerVersion !== "string" ||
    Object.keys(item).length !== 5
  )
    throw new TypeError("Invalid worker health");
  return item as WorkerHealth;
}

export * from "./clip-read-model.js";

export {
  COMPILED_GRAPH_MAX_BYTES,
  compiledGraphFromWire,
  compiledGraphToWire,
  decodeCompiledGraph,
  encodeCompiledGraph,
} from "./compiled-graph-protobuf.js";
export { CompiledRecipeGraphSchema } from "./proto/compiled_graph_pb.js";
export { readCompiledRecipe, readNodeReceipt } from "./compiled-recipe.js";
export {
  decodeNodeReceipt,
  encodeNodeReceipt,
  NODE_RECEIPT_MAX_BYTES,
  NODE_RECEIPT_MAX_PROJECTION_BYTES,
  type DecodedNodeReceipt,
} from "./node-receipt.js";
export { NodeReceiptSchema } from "./proto/node_receipt_pb.js";
export type { CompiledGraph } from "./compiled-graph.generated.js";

export {
  DeviceSchema,
  InventoryFileSchema,
  ProvenanceSchema,
  ProvenanceSourceSchema,
  RecordingCreateSchema,
  RecordingFileSchema,
  RecordingRegistrationSchema,
  RecordingSchema,
  RecordingSealSchema,
  RecordingSuccessSchema,
  SimulationProvenanceSchema,
  type Device,
  type InventoryFile as InventoryFileMessage,
  type Provenance,
  type ProvenanceSource,
  type Recording as RecordingMessage,
  type RecordingCreate,
  type RecordingFile,
  type RecordingRegistration,
  type RecordingSeal,
  type RecordingSuccess,
  type SimulationProvenance as SimulationProvenanceMessage,
} from "./proto/recording_pb.js";
export {
  CaptureChannelSchema,
  RecordingSourceSchema,
  SourceCountsSchema,
  type CaptureChannel,
  type RecordingSource,
  type SourceCounts,
} from "./proto/source_pb.js";
export {
  ControllerCommandSchema,
  ControllerReplySchema,
  GraphClaimSchema,
  GraphControlCommandSchema,
  GraphControlResultSchema,
  GraphGrantSchema,
  GraphRunSchema,
  JobStatusSchema,
  ReconcileResultSchema,
  type GraphClaim as GraphClaimMessage,
} from "./proto/graph_claim_pb.js";

export {
  JobOutputCreateSchema,
  PartReceiptSchema,
  PartsReceiptsSchema,
  PartsSignSchema,
  PartsSignedSchema,
  ReceiptsResultSchema,
  SignedPartSchema,
  SourceUploadCreateSchema,
  UploadPlanSchema,
  UploadSuccessSchema,
  UploadTransitionSchema,
  type JobOutputCreate,
  type PartReceipt,
  type PartsReceipts,
  type PartsSign,
  type PartsSigned,
  type ReceiptsResult,
  type SignedPart as SignedPartMessage,
  type SourceUploadCreate,
  type UploadPlan as UploadPlanMessage,
  type UploadSuccess,
  type UploadTransition,
} from "./proto/upload_pb.js";

export { decodeFrameMap } from "./frame-map.js";
export { FrameMapSchema } from "./proto/frame_map_pb.js";

export {
  ClipPlanArtifactSchema,
  GraphResultManifestSchema,
} from "./proto/result_manifest_pb.js";

export { decodeHandObservations } from "./hand-observations.js";
export {
  GraphRetryConfirmSchema,
  GraphRetryPreviewSchema,
  GraphRetrySuccessSchema,
} from "./proto/graph_retry_pb.js";
export { ReviewHandFramesSuccessSchema } from "./proto/hand_frames_pb.js";
export { HandObservationsSchema } from "./proto/hand_observations_pb.js";

export { decodeSegments } from "./segments.js";
export { SegmentsArtifactSchema } from "./proto/segments_pb.js";

export { decodeCaptions } from "./captions.js";
export { CaptionsArtifactSchema } from "./proto/captions_pb.js";

export { decodeHandPresence } from "./hand-presence.js";
export { HandPresenceArtifactSchema } from "./proto/hand_presence_pb.js";

export { MeSchema } from "./proto/me_pb.js";

export * from "./review-commands.js";
export {
  StaffOperationSchema,
  StaffOperationSuccessSchema,
} from "./proto/staff_operations_pb.js";
export * from "./media-grant.js";

export * from "./dataset-browser.js";
