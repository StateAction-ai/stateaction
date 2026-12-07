import { isDeepStrictEqual } from "node:util";
import {
  fromBinary,
  fromJson,
  toBinary,
  toJson,
  type JsonObject,
  type JsonValue,
} from "@bufbuild/protobuf";
import {
  ClipPlanArtifactSchema,
  contractMaxBytes,
  validateBytes,
  validateValue,
  type ValidationResult,
} from "@stateaction/contracts";

const CLIP_PLAN_KIND = "stateaction.clip-plan";
const CLIP_PLAN_SCHEMA = "stateaction.clip-plan.v1";
export const CLIP_PLAN_CONTRACT = "artifacts.clip-plan.v1";
export const CLIP_PLAN_MAX_BYTES = contractMaxBytes(CLIP_PLAN_CONTRACT);

function object(value: JsonValue | undefined): JsonObject {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Expected a clip plan object");
  return value;
}

function objects(value: JsonValue | undefined): JsonObject[] {
  if (!Array.isArray(value))
    throw new TypeError("Expected a graph manifest list");
  return value.map(object);
}

function namedEntries(
  value: JsonValue | undefined,
  entry: (name: string, value: JsonValue) => JsonObject,
): JsonObject[] {
  const fields = object(value);
  return Object.keys(fields)
    .sort()
    .map((name) => entry(name, fields[name]!));
}

function namedObject(
  entries: JsonValue | undefined,
  valueOf: (entry: JsonObject) => JsonValue,
): JsonObject {
  const names = new Set<string>();
  return Object.fromEntries(
    objects(entries).map((entry) => {
      if (typeof entry.name !== "string" || names.has(entry.name))
        throw new TypeError("Invalid or duplicate graph evidence name");
      names.add(entry.name);
      return [entry.name, valueOf(entry)];
    }),
  );
}

function safeInteger(value: JsonValue | undefined): number {
  if (typeof value !== "string" || !/^-?[0-9]+$/.test(value))
    throw new TypeError("Expected an exact graph evidence integer");
  const number = Number(value);
  if (!Number.isSafeInteger(number))
    throw new TypeError("Graph evidence integer exceeds the JSON safe range");
  return number;
}

function parameter(name: string, value: JsonValue): JsonObject {
  if (value === null) return { name, null_value: true };
  if (typeof value === "boolean") return { name, flag: value };
  if (typeof value === "string") return { name, text: value };
  if (typeof value === "number") return { name, integer: String(value) };
  throw new TypeError("Invalid graph parameter");
}

function parameterValue(entry: JsonObject): JsonValue {
  if (entry.null_value === true) return null;
  if (typeof entry.flag === "boolean") return entry.flag;
  if (typeof entry.text === "string") return entry.text;
  return safeInteger(entry.integer);
}

export function clipPlanToWire(plan: JsonObject): JsonObject {
  const { schema: _schema, spans, ...fields } = plan;
  return {
    ...fields,
    spans: objects(spans).map(
      ({ kind, reason, signals, thresholds, filter_version, ...range }) =>
        kind === "clip"
          ? range
          : {
              ...range,
              exclusion: {
                reason: reason!,
                filter_version: filter_version!,
                signals: namedEntries(signals, parameter),
                thresholds: namedEntries(thresholds, parameter),
              },
            },
    ),
  };
}

export function clipPlanFromWire(plan: JsonObject): JsonObject {
  const { error_code, producer, spans, ...fields } = plan;
  const { weights_sha256, gpu_type, ...producerFields } = object(producer);
  return {
    ...fields,
    schema: CLIP_PLAN_SCHEMA,
    error_code: error_code ?? null,
    producer: {
      ...producerFields,
      weights_sha256: weights_sha256 ?? null,
      gpu_type: gpu_type ?? null,
    },
    spans: objects(spans).map(({ exclusion, ...range }) => {
      if (exclusion === undefined) return { ...range, kind: "clip" };
      const { signals, thresholds, ...evidence } = object(exclusion);
      return {
        ...range,
        ...evidence,
        kind: "excluded",
        signals: namedObject(signals, parameterValue),
        thresholds: namedObject(thresholds, parameterValue),
      };
    }),
  };
}

function invalid(code: string): ValidationResult {
  return { valid: false, code, errors: [{ path: "", message: code }] };
}

export function decodeClipPlanArtifact(bytes: Uint8Array): ValidationResult {
  if (bytes.length > CLIP_PLAN_MAX_BYTES) return invalid("document_too_large");
  const first = bytes.find(
    (byte) => byte !== 9 && byte !== 10 && byte !== 13 && byte !== 32,
  );
  if (first === 0x7b) return validateBytes(CLIP_PLAN_CONTRACT, bytes);
  try {
    const message = fromBinary(ClipPlanArtifactSchema, bytes, {
      readUnknownFields: false,
    });
    if (message.kind !== CLIP_PLAN_KIND) return invalid("unsupported_version");
    const projection = object(
      toJson(ClipPlanArtifactSchema, message, {
        alwaysEmitImplicit: true,
        useProtoFieldName: true,
      }),
    );
    return validateValue(
      CLIP_PLAN_CONTRACT,
      clipPlanFromWire(object(projection.plan)),
    );
  } catch {
    return invalid("malformed_protobuf");
  }
}

export function encodeClipPlanArtifact(
  document: unknown,
): Uint8Array<ArrayBuffer> {
  const verdict = validateValue(CLIP_PLAN_CONTRACT, document);
  if (!verdict.valid) throw new TypeError("Invalid clip plan");
  const bytes = toBinary(
    ClipPlanArtifactSchema,
    fromJson(ClipPlanArtifactSchema, {
      kind: CLIP_PLAN_KIND,
      plan: clipPlanToWire(object(verdict.value as JsonValue)),
    }),
  );
  const roundTrip = decodeClipPlanArtifact(bytes);
  if (!roundTrip.valid || !isDeepStrictEqual(roundTrip.value, document))
    throw new TypeError("Clip plan cannot be represented");
  return bytes;
}
