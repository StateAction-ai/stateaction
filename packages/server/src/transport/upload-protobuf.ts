import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
} from "@bufbuild/protobuf";
import {
  JobOutputCreateSchema,
  PartsReceiptsSchema,
  PartsSignSchema,
  SourceUploadCreateSchema,
  UploadSuccessSchema,
  UploadTransitionSchema,
  validateValue,
} from "@stateaction/contracts";
import { TransportError } from "./errors.js";
import type { ReceiptResult, SignedPart, UploadPlan } from "./service.js";

export type UploadRequestContract =
  | "http.output-create.v2"
  | "http.upload-create.v1"
  | "http.upload-transition.v1"
  | "http.parts-sign.v1"
  | "http.parts-receipts.v1";

function decode<Schema extends DescMessage>(schema: Schema, bytes: Uint8Array) {
  try {
    return fromBinary(schema, bytes, { readUnknownFields: false });
  } catch {
    throw new TransportError(
      "invalid_request",
      "Malformed protobuf upload request",
    );
  }
}

function projectRequest(contract: UploadRequestContract, bytes: Uint8Array) {
  switch (contract) {
    case "http.output-create.v2": {
      const { slot, role, sizeBytes, sha256 } = decode(
        JobOutputCreateSchema,
        bytes,
      );
      // Preserve the decimal string in the existing job slot digest.
      return { slot, role, sizeBytes: sizeBytes.toString(), sha256 };
    }
    case "http.upload-create.v1": {
      const { recordingId, clientUploadId, role, sizeBytes, sha256 } = decode(
        SourceUploadCreateSchema,
        bytes,
      );
      // Keep reserveSourceFile's persisted digest over the legacy decimal string.
      return {
        recordingId,
        clientUploadId,
        role,
        sizeBytes: sizeBytes.toString(),
        sha256,
      };
    }
    case "http.upload-transition.v1": {
      const { expectedTransportEpoch } = decode(UploadTransitionSchema, bytes);
      return { expectedTransportEpoch };
    }
    case "http.parts-sign.v1": {
      const { expectedTransportEpoch, partNumbers } = decode(
        PartsSignSchema,
        bytes,
      );
      return { expectedTransportEpoch, partNumbers };
    }
    case "http.parts-receipts.v1": {
      const { expectedTransportEpoch, receipts } = decode(
        PartsReceiptsSchema,
        bytes,
      );
      return {
        expectedTransportEpoch,
        receipts: receipts.map(({ partNumber, etag, sizeBytes }) => ({
          partNumber,
          etag,
          sizeBytes: sizeBytes.toString(),
        })),
      };
    }
  }
}

export function decodeUploadRequest(
  contract: UploadRequestContract,
  bytes: Uint8Array,
): unknown {
  const result = validateValue(contract, projectRequest(contract, bytes));
  if (!result.valid)
    throw new TransportError(
      "invalid_request",
      "Upload request failed " + result.code,
    );
  return result.value;
}

export function encodeUploadPlan(requestId: string, plan: UploadPlan) {
  return toBinary(
    UploadSuccessSchema,
    create(UploadSuccessSchema, {
      requestId,
      data: {
        case: "plan",
        value: {
          ...plan,
          sizeBytes: BigInt(plan.sizeBytes),
          partSizeBytes: BigInt(plan.partSizeBytes),
        },
      },
    }),
  );
}

export function encodeSignedParts(
  requestId: string,
  data: { transportEpoch: number; parts: SignedPart[] },
) {
  return toBinary(
    UploadSuccessSchema,
    create(UploadSuccessSchema, {
      requestId,
      data: {
        case: "signed",
        value: {
          transportEpoch: data.transportEpoch,
          parts: data.parts.map((part) => ({
            ...part,
            offsetBytes: BigInt(part.offsetBytes),
            lengthBytes: BigInt(part.lengthBytes),
          })),
        },
      },
    }),
  );
}

export function encodeReceiptsResult(
  requestId: string,
  receipts: ReceiptResult,
) {
  return toBinary(
    UploadSuccessSchema,
    create(UploadSuccessSchema, {
      requestId,
      data: { case: "receipts", value: receipts },
    }),
  );
}
