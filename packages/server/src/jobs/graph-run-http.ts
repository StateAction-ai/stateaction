import {
  fromBinary,
  fromJson,
  toBinary,
  type JsonValue,
} from "@bufbuild/protobuf";
import {
  compiledGraphFromWire,
  compiledGraphToWire,
  contractMaxBytes,
  GraphRunSchema,
  requestSha256,
} from "@stateaction/contracts";
import { PROTOBUF_MEDIA_TYPE } from "../protobuf-http.js";

export const GRAPH_RUN_CONTRACT = "jobs.graph-run.v1";

export function compiledGraphTaskIdentity(task: Record<string, unknown>) {
  const { recipeRef, recipeSha256 } = task;
  if (typeof recipeRef !== "string" || typeof recipeSha256 !== "string")
    throw new TypeError("Missing compiled recipe task identity");
  return { ref: recipeRef, sha256: recipeSha256 };
}

type Snapshot = {
  task: Record<string, unknown> & { simulation?: Record<string, unknown> };
  graph: Record<string, unknown>;
  nodes: Record<string, { binding: Record<string, unknown> }>;
  parentNodes: Record<string, { binding: Record<string, unknown> }>;
};

export function binaryGraphRun(data: unknown, requestId: string): Response {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = encodeSnapshot(data as Snapshot, requestId);
  } catch {
    throw new Error("Graph snapshot encoding failed");
  }
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": PROTOBUF_MEDIA_TYPE,
      "cache-control": "private, no-store, max-age=0",
      vary: "Accept",
    },
  });
}

function encodeSnapshot(
  snapshot: Snapshot,
  requestId: string,
): Uint8Array<ArrayBuffer> {
  const { graph, ...fields } = snapshot;
  const { simulation, ...task } = snapshot.task;
  const expected = compiledGraphTaskIdentity(task);
  const { schema: _, ...provenance } = simulation ?? {};
  const message = fromJson(GraphRunSchema, {
    ...fields,
    requestId,
    task: { ...task, ...(simulation && { simulation: provenance }) },
  } as unknown as JsonValue);
  message.compiledGraph = compiledGraphToWire(graph, expected);
  const bytes = toBinary(GraphRunSchema, message);
  if (bytes.byteLength > contractMaxBytes(GRAPH_RUN_CONTRACT))
    throw new Error("Graph snapshot exceeds its byte limit");
  const projected = fromBinary(GraphRunSchema, bytes);
  const projectedGraph =
    projected.compiledGraph &&
    compiledGraphFromWire(projected.compiledGraph, expected);
  const bindingDigest = (nodes: Record<string, { binding?: unknown }>) =>
    requestSha256(
      Object.fromEntries(
        Object.entries(nodes).map(([node, state]) => [node, state.binding]),
      ),
    );
  if (
    !projectedGraph ||
    requestSha256(projectedGraph) !== requestSha256(graph) ||
    bindingDigest(projected.nodes) !== bindingDigest(snapshot.nodes) ||
    bindingDigest(projected.parentNodes) !== bindingDigest(snapshot.parentNodes)
  )
    throw new Error("Graph snapshot changed canonical values");
  return bytes;
}
