import { isDeepStrictEqual } from "node:util";
import {
  fromBinary,
  fromJson,
  toBinary,
  toJson,
  type JsonObject,
  type JsonValue,
  type MessageShape,
} from "@bufbuild/protobuf";
import {
  GraphResultManifestSchema,
  contractMaxBytes,
  sha256Hex,
  validateBytes,
  validateValue,
  type ClipPlanV1,
  type CompiledGraph,
  type ValidationResult,
} from "@stateaction/contracts";
import {
  proveStoredNodeReceipt,
  storedNodeReceiptColumns,
  type StoredNodeReceipt,
} from "../jobs/stored-node-receipt.js";
import { TransportError } from "../transport/errors.js";
import type { AcceptanceDeps } from "./service.js";
import { executeSql } from "../database.js";
import {
  CLIP_PLAN_CONTRACT,
  clipPlanFromWire,
  clipPlanToWire,
  decodeClipPlanArtifact,
} from "./clip-plan-protobuf.js";

export const GRAPH_MANIFEST_CONTRACT = "artifacts.processing-result.v8";

const GRAPH_MANIFEST_SCHEMA = "stateaction.processing_result.v8";
const GRAPH_MANIFEST_KIND = "stateaction.processing_result";
const GRAPH_CLIP_PLAN_MAX_BYTES = 1048576;
const SIMULATION_SCHEMA = "stateaction.simulation_provenance.v1";

function object(value: JsonValue | undefined): JsonObject {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Expected a graph manifest object");
  return value;
}

function requiredFields(document: JsonObject, names: string[]): JsonObject {
  return Object.fromEntries(
    names.map((name) => {
      const value = document[name];
      if (value === undefined)
        throw new TypeError("Missing graph manifest field " + name);
      return [name, value];
    }),
  );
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

function decimal(value: JsonValue | undefined): string {
  if (typeof value !== "string")
    throw new TypeError("Expected an exact graph measurement");
  return value;
}

function toGraphWire(document: JsonObject): JsonObject {
  const common = {
    kind: GRAPH_MANIFEST_KIND,
    ...requiredFields(document, [
      "job_id",
      "recording_id",
      "source_manifest_sha256",
      "recipe_id",
      "recipe_sha256",
      "outputs",
    ]),
    nodes: objects(document.nodes).map(({ counts, ...node }) => ({
      ...node,
      counts: namedEntries(counts, (name, value) => ({ name, value })),
    })),
  };
  if (document.scope === "recording")
    return {
      ...common,
      recording: { clip_plan: clipPlanToWire(object(document.clip_plan)) },
    };

  const { simulation } = document;
  const { schema: _simulationSchema, ...simulationFields } =
    simulation === undefined ? {} : object(simulation);
  return {
    ...common,
    clip: {
      ...requiredFields(document, [
        "review_clip_id",
        "clip_plan_sha256",
        "provenance",
        "verified_sources",
        "attestation",
        "metric_accuracy_validated",
        "limitations",
        "clips",
      ]),
      ...(simulation === undefined ? {} : { simulation: simulationFields }),
      checks: objects(document.checks).map(({ measurements, ...check }) => ({
        ...check,
        ...(measurements === undefined
          ? {}
          : {
              measurements: {
                entries: namedEntries(measurements, (name, value) => ({
                  name,
                  value,
                })),
              },
            }),
      })),
    },
  };
}

function fromGraphWire(document: JsonObject): JsonObject {
  const { kind: _kind, nodes, recording, clip, ...fields } = document;
  const common = {
    ...fields,
    schema: GRAPH_MANIFEST_SCHEMA,
    nodes: objects(nodes).map(
      ({
        error_code,
        receipt_sha256,
        execution_ref,
        source_job_id,
        counts,
        ...node
      }) => ({
        ...node,
        error_code: error_code ?? null,
        receipt_sha256: receipt_sha256 ?? null,
        execution_ref: execution_ref ?? null,
        source_job_id: source_job_id ?? null,
        counts: namedObject(counts, (entry) => safeInteger(entry.value)),
      }),
    ),
  };
  if (recording !== undefined)
    return {
      ...common,
      scope: "recording",
      clip_plan: clipPlanFromWire(object(object(recording).clip_plan)),
      clips: [],
      checks: [],
    };

  const { checks, simulation, ...clipFields } = object(clip);
  return {
    ...common,
    ...clipFields,
    scope: "clip",
    ...(simulation === undefined
      ? {}
      : { simulation: { ...object(simulation), schema: SIMULATION_SCHEMA } }),
    checks: objects(checks).map(({ measurements, ...check }) => ({
      ...check,
      ...(measurements === undefined
        ? {}
        : {
            measurements: namedObject(object(measurements).entries, (entry) =>
              decimal(entry.value),
            ),
          }),
    })),
  };
}

function graphDocument(
  message: MessageShape<typeof GraphResultManifestSchema>,
) {
  return fromGraphWire(
    object(
      toJson(GraphResultManifestSchema, message, {
        alwaysEmitImplicit: true,
        useProtoFieldName: true,
      }),
    ),
  );
}

function legacyJson(bytes: Uint8Array): boolean {
  return (
    bytes.find(
      (byte) => byte !== 9 && byte !== 10 && byte !== 13 && byte !== 32,
    ) === 0x7b
  );
}

function invalidGraphManifest(code: string): ValidationResult {
  return { valid: false, code, errors: [{ path: "", message: code }] };
}

/** Verify the stored byte length and SHA-256 before decoding. */
export function decodeGraphManifest(bytes: Uint8Array): ValidationResult {
  if (bytes.length > contractMaxBytes(GRAPH_MANIFEST_CONTRACT))
    return invalidGraphManifest("document_too_large");
  if (legacyJson(bytes)) return validateBytes(GRAPH_MANIFEST_CONTRACT, bytes);
  try {
    const message = fromBinary(GraphResultManifestSchema, bytes, {
      readUnknownFields: false,
    });
    if (message.kind !== GRAPH_MANIFEST_KIND)
      return invalidGraphManifest("unsupported_version");
    const document = graphDocument(message);
    const verdict = validateValue(GRAPH_MANIFEST_CONTRACT, document);
    if (verdict.valid && document.scope === "recording") {
      const plan = validateValue(CLIP_PLAN_CONTRACT, document.clip_plan);
      if (!plan.valid) return plan;
    }
    return verdict;
  } catch {
    return invalidGraphManifest("malformed_protobuf");
  }
}

export function encodeGraphManifest(
  manifest: unknown,
): Uint8Array<ArrayBuffer> {
  const verdict = validateValue(GRAPH_MANIFEST_CONTRACT, manifest);
  if (!verdict.valid)
    throw new TransportError(
      "conflict",
      "Assembled graph manifest is invalid at " +
        (verdict.errors[0]?.path || "/"),
    );
  const message = fromJson(
    GraphResultManifestSchema,
    toGraphWire(object(verdict.value as JsonValue)),
  );
  // The recording/clip split must never discard source evidence.
  if (!isDeepStrictEqual(graphDocument(message), manifest))
    throw new TransportError(
      "conflict",
      "Assembled graph manifest cannot be represented",
    );
  const bytes = toBinary(GraphResultManifestSchema, message);
  if (!decodeGraphManifest(bytes).valid)
    throw new TransportError("conflict", "Assembled graph manifest is invalid");
  return bytes;
}

/** Compare reassembly using the encoding of the already hash-verified object. */
export function graphManifestMatches(
  manifest: unknown,
  bytes: Uint8Array,
): boolean {
  return Buffer.from(
    legacyJson(bytes)
      ? JSON.stringify(manifest)
      : encodeGraphManifest(manifest),
  ).equals(bytes);
}

type ProvedFile = {
  node_id: string;
  artifact_type: string;
  file_id: string;
  role: string;
  relative_path: string;
  object_key: string;
  size_bytes: string;
  sha256: string;
};

type GraphNodeFact = {
  node_id: string;
  module: string;
  state: string;
  error_code: string | null;
  receipt_sha256: string | null;
  receipt: Record<string, unknown> | null;
  execution_ref: string | null;
  source_job_id: string | null;
};

export async function graphPublicationFacts(
  pool: AcceptanceDeps["pool"],
  jobId: string,
) {
  const {
    rows: [run],
  } = await executeSql<{
    recording_id: string;
    source_manifest_sha256: string;
    kind: "clip_plan" | "clip_pipeline";
    graph: CompiledGraph;
    source_seconds: number;
    clip: { id: string; planSha256: string } | null;
    nonce: string;
  }>(
    pool,
    `SELECT j.recording_id, j.source_manifest_sha256, j.kind, g.graph, g.source_seconds,
            i.task_input -> 'clip' AS clip, job_seal_nonce(j.id) AS nonce
     FROM jobs j JOIN job_recipe_graphs g ON g.job_id = j.id
     JOIN job_inputs i ON i.job_id = j.id
     WHERE j.id = $1 AND job_graph_settled(j.id)`,
    [jobId],
  );
  if (!run?.nonce)
    throw new TransportError("conflict", "Graph is not ready to assemble");
  const { rows: storedNodes } = await executeSql<
    GraphNodeFact & StoredNodeReceipt
  >(
    pool,
    `SELECT n.node_id, n.spec ->> 'module' AS module, r.state, r.error_code,
            ${storedNodeReceiptColumns},
            e.execution_ref, r.reuse_job_id AS source_job_id
     FROM job_recipe_nodes n JOIN job_recipe_node_results r USING (job_id,node_id)
     LEFT JOIN job_recipe_node_results original ON original.job_id = r.reuse_job_id AND original.node_id = r.node_id
     LEFT JOIN job_recipe_node_evidence e ON e.job_id = coalesce(r.reuse_job_id,r.job_id) AND e.node_id = r.node_id
     WHERE n.job_id = $1`,
    [jobId],
  );
  const nodeFacts = storedNodes.map((node): GraphNodeFact => {
    const { receipt_bytes, receipt_proto_bytes, ...facts } = node;
    const receipt = proveStoredNodeReceipt({
      ...facts,
      receipt_bytes,
      receipt_proto_bytes,
    });
    if (!receipt && (facts.state === "succeeded" || facts.receipt_sha256))
      throw new TransportError(
        "conflict",
        "Graph node receipt proof is invalid",
      );
    return { ...facts, receipt };
  });
  const { rows: files } = await executeSql<ProvedFile>(
    pool,
    `SELECT o.node_id, o.artifact_type, f.id AS file_id, f.role, f.object_key,
            s.slot AS relative_path, o.size_bytes::text, o.sha256
     FROM job_recipe_node_outputs o JOIN files f ON f.id = o.file_id AND f.job_id = o.job_id
     JOIN job_output_slots s ON s.file_id = f.id AND s.job_id = f.job_id
     WHERE o.job_id = $1 ORDER BY s.slot`,
    [jobId],
  );
  const byId = new Map(nodeFacts.map((node) => [node.node_id, node]));
  const nodes = run.graph.topoOrder.flatMap((nodeId) => {
    const node = byId.get(nodeId);
    if (!node) return [];
    const { receipt, ...facts } = node;
    return [
      {
        ...facts,
        counts: receipt?.counts ?? {},
        outputs: files
          .filter((file) => file.node_id === nodeId)
          .map((file) => file.file_id),
      },
    ];
  });
  const outputs = files.map(
    ({ node_id, artifact_type, object_key, ...descriptor }) => descriptor,
  );
  return { run, nodes, outputs, files, nodeFacts };
}

const ROLE_FILE_PREFIX = {
  clip_mp4: "rgb",
  hand_arrays_npz: "arrays",
  hand_observations_json: "observations",
  frame_map_json: "frame_map",
  thumbnail_jpeg: "thumbnail",
  viewer_rrd: "rrd",
};

export async function composeGraphManifest(
  deps: Pick<AcceptanceDeps, "pool" | "reader">,
  jobId: string,
) {
  const facts = await graphPublicationFacts(deps.pool, jobId);
  const { run, nodes, outputs, files, nodeFacts } = facts;
  const common = {
    schema: "stateaction.processing_result.v8",
    job_id: jobId,
    recording_id: run.recording_id,
    source_manifest_sha256: run.source_manifest_sha256,
    recipe_id: run.graph.recipe,
    recipe_sha256: run.graph.recipeSha256,
    outputs,
    nodes,
  };
  if (run.kind === "clip_plan") {
    const planNodeId = run.graph.fanOut?.clip.split(".")[0];
    const plan = files.find(
      (file) =>
        file.node_id === planNodeId && file.artifact_type === "clip_plan@1",
    );
    const video = files.filter(
      (file) => file.artifact_type === "review_video@1",
    );
    if (!plan || video.length !== 1)
      throw new TransportError(
        "conflict",
        "Plan and original video must both be verified",
      );
    const bytes = await deps.reader.read(
      plan.object_key,
      GRAPH_CLIP_PLAN_MAX_BYTES,
    );
    if (
      BigInt(bytes.length) !== BigInt(plan.size_bytes) ||
      sha256Hex(bytes) !== plan.sha256
    )
      throw new TransportError(
        "conflict",
        "Verified graph plan bytes are unavailable",
      );
    const verdict = decodeClipPlanArtifact(bytes);
    if (!verdict.valid)
      throw new TransportError(
        "conflict",
        "Verified graph plan bytes are unavailable",
      );
    const span = (verdict.value as ClipPlanV1).spans[0]!;
    if (
      BigInt(span.end_ts_ns) - BigInt(span.start_ts_ns) >
      BigInt(run.source_seconds) * 1000000000n
    )
      throw new TransportError(
        "conflict",
        "Graph plan exceeds admitted source duration",
      );
    return {
      ...common,
      scope: "recording",
      clip_plan: verdict.value,
      clips: [],
      checks: [],
    };
  }

  const hand = nodeFacts.find(
    (node) => node.state === "succeeded" && node.receipt?.handMetadata,
  );
  const metadata = hand?.receipt?.handMetadata as
    | {
        clips: Record<string, unknown>[];
        checks: { status?: unknown }[];
        attestation: Record<string, unknown>;
        [key: string]: unknown;
      }
    | undefined;
  if (
    !hand ||
    !metadata ||
    !Array.isArray(metadata.clips) ||
    !Array.isArray(metadata.checks) ||
    !run.clip
  )
    throw new TransportError(
      "conflict",
      "Graph clip has no verified hand metadata",
    );
  const clips = metadata.clips.map((chunk, index) => {
    const clipFiles = Object.fromEntries(
      Object.entries(ROLE_FILE_PREFIX).map(([role, prefix]) => {
        const expected =
          "nodes/" + hand.node_id + "/" + prefix + "_" + index + ".";
        const file = files.find(
          (item) =>
            item.node_id === hand.node_id &&
            item.role === role &&
            item.relative_path.startsWith(expected),
        );
        if (!file)
          throw new TransportError(
            "conflict",
            "Graph hand chunk output is incomplete",
          );
        return [role, file.file_id];
      }),
    );
    const inherited = hand.source_job_id ? String(chunk.clip_id) : null;
    const identity = inherited
      ? sha256Hex(Buffer.from(jobId + ":" + inherited))
      : null;
    return {
      ...chunk,
      ...(identity
        ? {
            original_clip_id: inherited,
            clip_id: [
              identity.slice(0, 8),
              identity.slice(8, 12),
              "8" + identity.slice(13, 16),
              "8" + identity.slice(17, 20),
              identity.slice(20, 32),
            ].join("-"),
          }
        : {}),
      files: {
        rgb_mp4: clipFiles.clip_mp4,
        ...Object.fromEntries(
          Object.entries(clipFiles).filter(([key]) => key !== "clip_mp4"),
        ),
      },
    };
  });
  return {
    ...metadata,
    ...common,
    clips,
    scope: "clip",
    review_clip_id: run.clip.id,
    clip_plan_sha256: run.clip.planSha256,
    attestation: { ...metadata.attestation, invocation_nonce: run.nonce },
  };
}
