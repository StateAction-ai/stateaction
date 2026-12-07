import {
  fromBinary,
  toJson,
  type JsonObject,
  type JsonValue,
} from "@bufbuild/protobuf";
import {
  SegmentsArtifactSchema,
  type SegmentsArtifact,
} from "./proto/segments_pb.js";
import {
  contractMaxBytes,
  validateBytes,
  validateValue,
  type ValidationResult,
} from "./validate.js";

type SegmentsContract = "artifacts.segments.v1" | "artifacts.segments.v2";
const activeContract = "artifacts.segments.v1";
const kind = "stateaction.segments";
const jsonWhitespace = [9, 10, 13, 32];

function invalid(code: string): ValidationResult {
  return { valid: false, code, errors: [{ path: "", message: code }] };
}

function parameters(entries: JsonObject[]): JsonObject {
  const values = new Map<string, JsonValue>();
  for (const { name, text, integer, flag, null_value } of entries) {
    if (typeof name !== "string" || values.has(name))
      throw new TypeError("Invalid or duplicate parameter name");
    if (text !== undefined) values.set(name, text);
    else if (integer !== undefined) {
      const value = Number(integer);
      if (!Number.isSafeInteger(value)) throw new TypeError("Invalid integer");
      values.set(name, value);
    } else if (flag !== undefined) values.set(name, flag);
    else if (null_value === true) values.set(name, null);
    else throw new TypeError("Missing parameter value");
  }
  return Object.fromEntries(values);
}

export function projectFrameEnd(end: JsonObject): JsonObject {
  if (end.end_of_stream === true)
    return { source_frame_id: null, timestamp_ns: null };
  if (!end.frame) throw new TypeError("Missing end frame");
  return end.frame as JsonObject;
}

export function projectAnnotationProducer(producer: JsonObject): void {
  for (const name of [
    "model_revision",
    "weights_sha256",
    "quant",
    "prompt_sha256",
  ])
    producer[name] ??= null;
  if (producer.engine) {
    const engine = producer.engine as JsonObject;
    engine.name ??= null;
    engine.version ??= null;
  }
  if (producer.gpu) {
    const gpu = producer.gpu as JsonObject;
    gpu.requested_type ??= null;
    gpu.observed_type ??= null;
  }
  producer.decoding_params = parameters(
    (producer.decoding_params ?? []) as JsonObject[],
  );
}

function project(message: SegmentsArtifact): JsonObject {
  const {
    kind: _,
    imported: _imported,
    ...document
  } = toJson(SegmentsArtifactSchema, message, {
    useProtoFieldName: true,
  }) as JsonObject;
  const producer = document.producer as JsonObject | undefined;
  if (producer) {
    projectAnnotationProducer(producer);
  }
  const windows = document.windows as JsonObject | undefined;
  if (windows) {
    windows.failed ??= [];
    windows.failed_core_spans ??= [];
    for (const window of windows.failed as JsonObject[])
      window.core_end = projectFrameEnd((window.core_end ?? {}) as JsonObject);
    for (const span of windows.failed_core_spans as JsonObject[])
      span.end = projectFrameEnd((span.end ?? {}) as JsonObject);
  }
  document.rows ??= [];
  for (const row of document.rows as JsonObject[]) {
    row.end = projectFrameEnd((row.end ?? {}) as JsonObject);
    const ext = new Map<string, JsonObject>();
    for (const entry of (row.ext ?? []) as JsonObject[]) {
      const name = entry.namespace;
      if (typeof name !== "string" || ext.has(name))
        throw new TypeError("Invalid or duplicate extension namespace");
      ext.set(name, parameters((entry.parameters ?? []) as JsonObject[]));
    }
    row.ext = Object.fromEntries(ext);
  }
  return { ...document, schema: kind + (message.imported ? ".v2" : ".v1") };
}

export function decodeSegments(
  bytes: Uint8Array,
  contract: SegmentsContract = activeContract,
): ValidationResult {
  if (bytes.byteLength > contractMaxBytes(contract))
    return invalid("payload_too_large");
  let index = 0;
  while (jsonWhitespace.includes(bytes[index]!)) index++;
  if (bytes[index] === 123) return validateBytes(contract, bytes);
  let message: SegmentsArtifact;
  try {
    message = fromBinary(SegmentsArtifactSchema, bytes, {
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
