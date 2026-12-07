import {
  create,
  fromBinary,
  toBinary,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import {
  StaffOperationSchema,
  StaffOperationSuccessSchema,
} from "./proto/staff_operations_pb.js";

export const STAFF_OPERATION_MEDIA_TYPE = "application/x-protobuf";

type StaffCommand = NonNullable<
  MessageInitShape<typeof StaffOperationSchema>["command"]
>;
type StaffReceipt = NonNullable<
  MessageInitShape<typeof StaffOperationSuccessSchema>["data"]
>;
type OperationKind = "jobControl" | "captureRecipe" | "reviewResult";

export function encodeStaffOperation(
  command: StaffCommand,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    StaffOperationSchema,
    create(StaffOperationSchema, { command }),
  );
}

/** The server validates this projection against the same contract as JSON. */
export function decodeStaffOperation(
  bytes: Uint8Array,
  kind: OperationKind,
): unknown {
  const { command } = fromBinary(StaffOperationSchema, bytes, {
    readUnknownFields: false,
  });
  if (command.case !== kind) throw new Error("Unexpected staff operation");
  const { $typeName: _, ...value } = command.value;
  return value;
}

export function encodeStaffOperationSuccess(
  data: StaffReceipt,
  requestId: string,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    StaffOperationSuccessSchema,
    create(StaffOperationSuccessSchema, { requestId, data }),
  );
}

function receipt(bytes: Uint8Array) {
  const { data, requestId } = fromBinary(StaffOperationSuccessSchema, bytes, {
    readUnknownFields: false,
  });
  if (!requestId) throw new Error("Missing staff operation request ID");
  return data;
}

export function decodeJobControlResult(bytes: Uint8Array) {
  const data = receipt(bytes);
  if (
    data.case !== "jobControl" ||
    data.value.replayed === undefined ||
    !data.value.guidance
  )
    throw new Error("Invalid job control reply");
  const { action, jobId, state, retryJobId, replayed, guidance } = data.value;
  return {
    action,
    jobId,
    state,
    retryJobId: retryJobId ?? null,
    replayed,
    guidance: { code: guidance.code, instruction: guidance.instruction },
  };
}

export function decodeCaptureRecipeResult(bytes: Uint8Array) {
  const data = receipt(bytes);
  if (data.case !== "captureRecipe" || !data.value.state)
    throw new Error("Invalid capture recipe reply");
  const { state, reason, code, pendingFileIds, jobId, sourceManifestSha256 } =
    data.value;
  return {
    state,
    ...(reason === undefined ? {} : { reason }),
    ...(code === undefined ? {} : { code }),
    ...(state === "awaiting_uploads" ? { pendingFileIds } : {}),
    ...(jobId === undefined ? {} : { jobId }),
    ...(sourceManifestSha256 === undefined ? {} : { sourceManifestSha256 }),
  };
}

export function decodeReviewResult(bytes: Uint8Array) {
  const data = receipt(bytes);
  if (
    data.case !== "reviewResult" ||
    data.value.selectionRevision === undefined
  )
    throw new Error("Invalid review result reply");
  return {
    jobId: data.value.jobId,
    selectionRevision: data.value.selectionRevision,
  };
}
