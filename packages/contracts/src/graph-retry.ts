import {
  create,
  fromBinary,
  toBinary,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import {
  GraphRetryConfirmSchema,
  GraphRetryPreviewSchema,
  GraphRetrySuccessSchema,
  GraphRetryTargetSchema,
  type GraphRetryClipPlan,
  type GraphRetryTarget,
} from "./proto/graph_retry_pb.js";
import type { ClipTaskInputV4 } from "./types.js";

export const GRAPH_RETRY_MEDIA_TYPE = "application/x-protobuf";

export type GraphRetryInput =
  | { clipId: string; parentJobId: string; nodes: string[] }
  | { scope: "failed_clips" };

export type GraphRetryCommand = GraphRetryInput & {
  requestId: string;
  expectedPlanSha256: string;
  reason: string;
};

type RetryTotals = {
  planSha256: string;
  maxComputeCostUsd: string;
  maxGpuCostUsd: string;
};

export type GraphRetryClip = RetryTotals & {
  schemaVersion: 3;
  recordingId: string;
  clipId: string;
  ordinal: number;
  parentJobId: string;
  sourceManifestSha256: string;
  recipeSha256: string;
  sourceRange: ClipTaskInputV4["clip"] | null;
  clipSelectionSeq: number;
  execute: string[];
  reuse: { nodeId: string; receiptSha256: string; fingerprintSha256: string }[];
};

export type GraphRetryPlan =
  | GraphRetryClip
  | (RetryTotals & { clips: GraphRetryClip[] });

export type GraphRetryQueued = { replayed: boolean } & (
  | { jobId: string }
  | { jobIds: string[] }
);

function invalid(): never {
  throw new Error("Invalid graph retry message");
}

function target(
  input: GraphRetryInput,
): MessageInitShape<typeof GraphRetryTargetSchema> {
  return {
    scope:
      "clipId" in input
        ? {
            case: "clip",
            value: {
              clipId: input.clipId,
              parentJobId: input.parentJobId,
              nodes: input.nodes,
            },
          }
        : { case: "failedClips", value: {} },
  };
}

function projectTarget(message: GraphRetryTarget | undefined): GraphRetryInput {
  const scope = message?.scope;
  if (scope?.case === "failedClips") return { scope: "failed_clips" };
  if (scope?.case !== "clip") invalid();
  const { clipId, parentJobId, nodes } = scope.value;
  return { clipId, parentJobId, nodes };
}

export function encodeGraphRetryPreview(
  input: GraphRetryInput,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    GraphRetryPreviewSchema,
    create(GraphRetryPreviewSchema, { target: target(input) }),
  );
}

export function decodeGraphRetryPreview(bytes: Uint8Array) {
  const message = fromBinary(GraphRetryPreviewSchema, bytes, {
    readUnknownFields: false,
  });
  return { schemaVersion: 1 as const, ...projectTarget(message.target) };
}

export function encodeGraphRetryConfirm(
  input: GraphRetryCommand,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    GraphRetryConfirmSchema,
    create(GraphRetryConfirmSchema, {
      target: target(input),
      requestId: input.requestId,
      expectedPlanSha256: input.expectedPlanSha256,
      reason: input.reason,
    }),
  );
}

export function decodeGraphRetryConfirm(bytes: Uint8Array) {
  const message = fromBinary(GraphRetryConfirmSchema, bytes, {
    readUnknownFields: false,
  });
  return {
    schemaVersion: 1 as const,
    ...projectTarget(message.target),
    requestId: message.requestId,
    expectedPlanSha256: message.expectedPlanSha256,
    reason: message.reason,
  };
}

function encodeClip({
  schemaVersion: _,
  sourceRange: clip,
  ...plan
}: GraphRetryClip) {
  if (!clip) return plan;
  const range = clip.sourceRange;
  return {
    ...plan,
    sourceClip: {
      id: clip.id,
      planVersion: clip.planVersion,
      planSha256: clip.planSha256,
      sourceRange: {
        kind: range.kind,
        startOrdinal: range.start_ordinal,
        endOrdinal: range.end_ordinal,
        firstSourceFrameId: BigInt(range.first_source_frame_id),
        lastSourceFrameId: BigInt(range.last_source_frame_id),
        startTsNs: BigInt(range.start_ts_ns),
        endTsNs: BigInt(range.end_ts_ns),
      },
    },
  };
}

function projectClip(message: GraphRetryClipPlan): GraphRetryClip {
  const {
    $typeName: _,
    sourceClip,
    ordinal,
    clipSelectionSeq,
    reuse,
    ...plan
  } = message;
  if (ordinal === undefined || clipSelectionSeq === undefined) invalid();
  let sourceRange: GraphRetryClip["sourceRange"] = null;
  if (sourceClip) {
    const range = sourceClip.sourceRange;
    if (
      range?.kind !== "clip" ||
      range.startOrdinal === undefined ||
      range.firstSourceFrameId === undefined ||
      range.lastSourceFrameId === undefined ||
      range.startTsNs === undefined ||
      range.endTsNs === undefined
    )
      invalid();
    sourceRange = {
      id: sourceClip.id,
      planVersion: sourceClip.planVersion,
      planSha256: sourceClip.planSha256,
      sourceRange: {
        kind: "clip",
        start_ordinal: range.startOrdinal,
        end_ordinal: range.endOrdinal,
        first_source_frame_id: range.firstSourceFrameId.toString(),
        last_source_frame_id: range.lastSourceFrameId.toString(),
        start_ts_ns: range.startTsNs.toString(),
        end_ts_ns: range.endTsNs.toString(),
      },
    };
  }
  return {
    schemaVersion: 3,
    ...plan,
    ordinal,
    clipSelectionSeq,
    sourceRange,
    reuse: reuse.map(({ nodeId, receiptSha256, fingerprintSha256 }) => ({
      nodeId,
      receiptSha256,
      fingerprintSha256,
    })),
  };
}

export function encodeGraphRetryPlan(
  data: GraphRetryPlan,
  requestId: string,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    GraphRetrySuccessSchema,
    create(GraphRetrySuccessSchema, {
      requestId,
      data:
        "clips" in data
          ? {
              case: "batchPlan",
              value: { ...data, clips: data.clips.map(encodeClip) },
            }
          : { case: "clipPlan", value: encodeClip(data) },
    }),
  );
}

export function decodeGraphRetryPlan(bytes: Uint8Array): GraphRetryPlan {
  const { data } = fromBinary(GraphRetrySuccessSchema, bytes, {
    readUnknownFields: false,
  });
  if (data.case === "clipPlan") return projectClip(data.value);
  if (data.case === "batchPlan") {
    const { $typeName: _, clips, ...totals } = data.value;
    return { ...totals, clips: clips.map(projectClip) };
  }
  return invalid();
}

export function encodeGraphRetryQueued(
  data: GraphRetryQueued,
  requestId: string,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    GraphRetrySuccessSchema,
    create(GraphRetrySuccessSchema, {
      requestId,
      data: {
        case: "queued",
        value: {
          replayed: data.replayed,
          jobs:
            "jobId" in data
              ? { case: "jobId", value: data.jobId }
              : { case: "batch", value: { jobIds: data.jobIds } },
        },
      },
    }),
  );
}

export function decodeGraphRetryQueued(bytes: Uint8Array): GraphRetryQueued {
  const { data } = fromBinary(GraphRetrySuccessSchema, bytes, {
    readUnknownFields: false,
  });
  if (data.case !== "queued" || data.value.replayed === undefined) invalid();
  const { jobs, replayed } = data.value;
  if (jobs.case === "jobId") return { jobId: jobs.value, replayed };
  if (jobs.case === "batch") return { jobIds: jobs.value.jobIds, replayed };
  return invalid();
}
