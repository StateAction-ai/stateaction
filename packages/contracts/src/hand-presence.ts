import { fromBinary, toJson, type JsonObject } from "@bufbuild/protobuf";
import {
  HandPresenceArtifactSchema,
  type HandPresenceArtifact,
} from "./proto/hand_presence_pb.js";
import { projectAnnotationProducer, projectFrameEnd } from "./segments.js";
import {
  contractMaxBytes,
  validateBytes,
  validateValue,
  type ValidationResult,
} from "./validate.js";

type HandPresenceContract =
  | "artifacts.hand-presence.v1"
  | "artifacts.hand-presence.v2";
const activeContract = "artifacts.hand-presence.v1";
const kind = "stateaction.hand_presence";
const jsonWhitespace = [9, 10, 13, 32];

function invalid(code: string): ValidationResult {
  return { valid: false, code, errors: [{ path: "", message: code }] };
}

function project(message: HandPresenceArtifact): JsonObject {
  const {
    kind: _,
    imported: _imported,
    ...document
  } = toJson(HandPresenceArtifactSchema, message, {
    useProtoFieldName: true,
  }) as JsonObject;
  if (document.producer)
    projectAnnotationProducer(document.producer as JsonObject);
  const lanes = document.lanes as JsonObject | undefined;
  if (lanes) {
    for (const side of ["left", "right"]) {
      for (const span of (lanes[side] ?? []) as JsonObject[]) {
        span.end = projectFrameEnd((span.end ?? {}) as JsonObject);
        if (typeof span.state === "string")
          span.state = span.state
            .replace(/^HAND_PRESENCE_STATE_/, "")
            .toLowerCase();
      }
    }
  }
  return { ...document, schema: kind + (message.imported ? ".v2" : ".v1") };
}

export function decodeHandPresence(
  bytes: Uint8Array,
  contract: HandPresenceContract = activeContract,
): ValidationResult {
  if (bytes.byteLength > contractMaxBytes(contract))
    return invalid("payload_too_large");
  let index = 0;
  while (jsonWhitespace.includes(bytes[index]!)) index++;
  if (bytes[index] === 123) return validateBytes(contract, bytes);
  let message: HandPresenceArtifact;
  try {
    message = fromBinary(HandPresenceArtifactSchema, bytes, {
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
