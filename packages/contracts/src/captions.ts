import { fromBinary, toJson, type JsonObject } from "@bufbuild/protobuf";
import {
  CaptionsArtifactSchema,
  type CaptionsArtifact,
} from "./proto/captions_pb.js";
import { projectAnnotationProducer } from "./segments.js";
import {
  contractMaxBytes,
  validateBytes,
  validateValue,
  type ValidationResult,
} from "./validate.js";

type CaptionsContract = "artifacts.captions.v1" | "artifacts.captions.v2";
const activeContract = "artifacts.captions.v1";
const kind = "stateaction.captions";
const jsonWhitespace = [9, 10, 13, 32];

function invalid(code: string): ValidationResult {
  return { valid: false, code, errors: [{ path: "", message: code }] };
}

function project(message: CaptionsArtifact): JsonObject {
  const {
    kind: _,
    imported: _imported,
    rows,
    ...document
  } = toJson(CaptionsArtifactSchema, message, {
    useProtoFieldName: true,
  }) as JsonObject;
  if (document.producer)
    projectAnnotationProducer(document.producer as JsonObject);
  return {
    ...document,
    schema: kind + (message.imported ? ".v2" : ".v1"),
    rows: ((rows ?? []) as JsonObject[]).map((row) => {
      const segment_id = row.segment_id ?? null;
      if (row.complete)
        return {
          ...(row.complete as JsonObject),
          segment_id,
          status: "complete",
          error_code: null,
        };
      for (const status of ["failed", "not_captioned"]) {
        const outcome = row[status];
        if (outcome) return { ...(outcome as JsonObject), segment_id, status };
      }
      throw new TypeError("Missing caption outcome");
    }),
  };
}

export function decodeCaptions(
  bytes: Uint8Array,
  contract: CaptionsContract = activeContract,
): ValidationResult {
  if (bytes.byteLength > contractMaxBytes(contract))
    return invalid("payload_too_large");
  let index = 0;
  while (jsonWhitespace.includes(bytes[index]!)) index++;
  if (bytes[index] === 123) return validateBytes(contract, bytes);
  let message: CaptionsArtifact;
  try {
    message = fromBinary(CaptionsArtifactSchema, bytes, {
      readUnknownFields: false,
    });
  } catch {
    return invalid("malformed_protobuf");
  }
  if (
    message.kind !== kind ||
    message.imported !== (contract !== activeContract)
  )
    return invalid("unsupported_version");
  try {
    return validateValue(contract, project(message));
  } catch {
    return invalid("schema_violation");
  }
}
