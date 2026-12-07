import { isDeepStrictEqual } from "node:util";
import {
  fromBinary,
  fromJson,
  toBinary,
  toJson,
  type JsonObject,
  type JsonValue,
} from "@bufbuild/protobuf";
import { sha256Hex } from "./canonical.js";
import { readNodeReceipt, type NodeReceipt } from "./compiled-recipe.js";
import {
  NodeReceiptHandMetadataSchema,
  NodeReceiptSchema,
  type NodeReceipt as WireNodeReceipt,
} from "./proto/node_receipt_pb.js";

export const NODE_RECEIPT_MAX_BYTES = 512 * 1024;
export const NODE_RECEIPT_MAX_PROJECTION_BYTES = 1024 * 1024;
const SCHEMA = "stateaction.recipe-node-receipt/v2";
const KIND = "stateaction.recipe-node-receipt";
const SIMULATION_SCHEMA = "stateaction.simulation_provenance.v1";
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export type DecodedNodeReceipt = {
  encoding: "json" | "protobuf";
  receipt: NodeReceipt & JsonObject;
  sha256: string;
};

function object(value: JsonValue | undefined): JsonObject {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Expected a node receipt object");
  return value;
}

function objects(value: JsonValue | undefined): JsonObject[] {
  if (!Array.isArray(value))
    throw new TypeError("Expected a node receipt list");
  return value.map(object);
}

function sorted(value: JsonValue | undefined): [string, JsonValue][] {
  const fields = object(value);
  return Object.keys(fields)
    .sort()
    .map((key) => [key, fields[key]!]);
}

function named(
  value: JsonValue | undefined,
  key: string,
  project: (entry: JsonObject) => JsonValue,
): JsonObject {
  const seen = new Set<string>();
  return Object.fromEntries(
    objects(value).map((entry) => {
      const name = entry[key];
      if (typeof name !== "string" || seen.has(name))
        throw new TypeError("Invalid or duplicate node receipt entry");
      seen.add(name);
      return [name, project(entry)];
    }),
  );
}

function count(value: JsonValue | undefined): number {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value))
    throw new TypeError("Invalid node receipt integer");
  const result = Number(value);
  if (!Number.isSafeInteger(result))
    throw new TypeError("Node receipt integer exceeds the published bound");
  return result;
}

function exactDecimal(value: JsonValue | undefined): string {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]*)$/.test(value) ||
    BigInt(value) > 9223372036854775807n
  )
    throw new TypeError("Invalid node receipt exact decimal");
  return value;
}

function handToWire(metadata: JsonObject): JsonObject {
  const { checks, simulation, ...rest } = metadata;
  const { schema: _schema, ...simulationFields } =
    simulation === undefined ? {} : object(simulation);
  return {
    ...rest,
    ...(simulation === undefined ? {} : { simulation: simulationFields }),
    checks: objects(checks).map(({ measurements, ...check }) => ({
      ...check,
      ...(measurements === undefined
        ? {}
        : {
            measurements: {
              entries: sorted(measurements).map(([name, value]) => ({
                name,
                value: exactDecimal(value),
              })),
            },
          }),
    })),
  };
}

function handFromWire(metadata: JsonObject): JsonObject {
  const { checks, simulation, clips, ...rest } = metadata;
  object(rest.provenance);
  object(rest.attestation);
  if (rest.metric_accuracy_validated !== false)
    throw new TypeError("Invalid node receipt metric validation flag");
  return {
    ...rest,
    ...(simulation === undefined
      ? {}
      : { simulation: { ...object(simulation), schema: SIMULATION_SCHEMA } }),
    clips: objects(clips).map((clip) => {
      if (clip.files !== undefined || clip.clip_ordinal === undefined)
        throw new TypeError("Invalid node receipt clip inventory or ordinal");
      return {
        ...clip,
        source_start_ns: exactDecimal(clip.source_start_ns),
        source_end_ns: exactDecimal(clip.source_end_ns),
        duration_ns: exactDecimal(clip.duration_ns),
      };
    }),
    checks: objects(checks).map(({ measurements, ...check }) => ({
      ...check,
      ...(measurements === undefined
        ? {}
        : {
            measurements: named(object(measurements).entries, "name", (entry) =>
              exactDecimal(entry.value),
            ),
          }),
    })),
  };
}

function toWire(document: JsonObject): JsonObject {
  const {
    schema: _schema,
    binding,
    observedGpu,
    outputs,
    counts,
    handMetadata,
    ...fields
  } = document;
  const { gpu, ...bindingFields } = object(binding);
  return {
    ...fields,
    kind: KIND,
    binding: {
      ...bindingFields,
      ...(gpu === null ? { gpuNull: true } : gpu === undefined ? {} : { gpu }),
    },
    ...(observedGpu === null
      ? { observedGpuNull: true }
      : observedGpu === undefined
        ? {}
        : { observedGpu }),
    outputs: sorted(outputs).map(([port, value]) => {
      const { kind, files } = object(value);
      if (typeof kind !== "string")
        throw new TypeError("Missing node receipt port kind");
      return {
        port,
        kind,
        files: sorted(files).map(([logicalFile, file]) => ({
          ...object(file),
          logicalFile,
        })),
      };
    }),
    counts: sorted(counts).map(([name, value]) => ({ name, value })),
    ...(handMetadata === undefined
      ? {}
      : { handMetadata: handToWire(object(handMetadata)) }),
  };
}

function fromWire(message: WireNodeReceipt): JsonObject {
  const {
    kind: _kind,
    binding,
    observedGpuNull,
    outputs,
    counts,
    handMetadata: _,
    ...fields
  } = object(toJson(NodeReceiptSchema, message, { alwaysEmitImplicit: true }));
  const { gpuNull, ...bindingFields } = object(binding);
  if (gpuNull === false || observedGpuNull === false)
    throw new TypeError("Invalid node receipt explicit null marker");
  return {
    ...fields,
    schema: SCHEMA,
    binding: { ...bindingFields, ...(gpuNull === true ? { gpu: null } : {}) },
    ...(observedGpuNull === true ? { observedGpu: null } : {}),
    outputs: named(outputs, "port", ({ kind, files }) => {
      if (typeof kind !== "string")
        throw new TypeError("Missing node receipt port kind");
      return {
        kind,
        files: named(
          files,
          "logicalFile",
          ({ logicalFile: _, sizeBytes, ...file }) => ({
            ...file,
            sizeBytes: count(sizeBytes),
          }),
        ),
      };
    }),
    counts: named(counts, "name", ({ value }) => count(value)),
    ...(message.handMetadata === undefined
      ? {}
      : {
          handMetadata: handFromWire(
            object(
              toJson(NodeReceiptHandMetadataSchema, message.handMetadata, {
                alwaysEmitImplicit: true,
                useProtoFieldName: true,
              }),
            ),
          ),
        }),
  };
}

/** Digest the exact received bytes, never the projected JSON or a re-encoding. */
export function decodeNodeReceipt(
  bytes: Uint8Array,
  expected?: DecodedNodeReceipt["encoding"],
): DecodedNodeReceipt {
  if (bytes.length === 0 || bytes.length > NODE_RECEIPT_MAX_BYTES)
    throw new TypeError("Node receipt exceeds its byte limit");
  let wire: WireNodeReceipt | undefined;
  if (expected !== "json") {
    try {
      const parsed = fromBinary(NodeReceiptSchema, bytes, {
        readUnknownFields: false,
      });
      if (parsed.kind === KIND) wire = parsed;
    } catch {
      // A legacy receipt is considered below only as strict UTF-8 JSON.
    }
  }
  let document: JsonObject;
  if (wire) {
    document = fromWire(wire);
  } else {
    if (
      expected === "protobuf" ||
      bytes.find(
        (byte) => byte !== 9 && byte !== 10 && byte !== 13 && byte !== 32,
      ) !== 0x7b
    )
      throw new TypeError("Invalid node receipt format");
    document = object(JSON.parse(utf8.decode(bytes)) as JsonValue);
  }
  const receipt = readNodeReceipt(document) as NodeReceipt & JsonObject;
  if (
    Buffer.byteLength(JSON.stringify(receipt)) >
    NODE_RECEIPT_MAX_PROJECTION_BYTES
  )
    throw new TypeError("Node receipt projection exceeds its byte limit");
  return {
    encoding: wire ? "protobuf" : "json",
    receipt,
    sha256: sha256Hex(bytes),
  };
}

export function encodeNodeReceipt(receipt: unknown): Uint8Array<ArrayBuffer> {
  const document = object(readNodeReceipt(receipt) as unknown as JsonValue);
  const bytes = toBinary(
    NodeReceiptSchema,
    fromJson(NodeReceiptSchema, toWire(document)),
  );
  if (!isDeepStrictEqual(decodeNodeReceipt(bytes, "protobuf").receipt, receipt))
    throw new TypeError("Node receipt cannot be represented");
  return bytes;
}
