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
  GraphClaimSchema,
  GraphGrantSchema,
  requestSha256,
  validateValue,
} from "@stateaction/contracts";
import { PROTOBUF_MEDIA_TYPE, hasProtobufBody } from "../protobuf-http.js";
import { TransportError } from "../transport/errors.js";
import { readBoundedJson, readBoundedProtobuf } from "../transport/http.js";
import type { claimGraphNode } from "./graph-run.js";
import { compiledGraphTaskIdentity } from "./graph-run-http.js";

const GRAPH_GRANT_CONTRACT = "jobs.graph-grant.v1";
const GRAPH_CLAIM_CONTRACT = "jobs.graph-claim.v1";
const MAX_GRAPH_CLAIM_BYTES = 8192;
type NodeClaim = Parameters<typeof claimGraphNode>[2];

export async function readGraphClaim(request: Request): Promise<NodeClaim> {
  if (!hasProtobufBody(request)) {
    return (await readBoundedJson(
      request,
      GRAPH_CLAIM_CONTRACT,
      MAX_GRAPH_CLAIM_BYTES,
    )) as NodeClaim;
  }
  const bytes = await readBoundedProtobuf(request, MAX_GRAPH_CLAIM_BYTES);
  let claim;
  try {
    const { nodeId, invocationNonce, executionRef, backend, bindingSha256 } =
      fromBinary(GraphClaimSchema, bytes, { readUnknownFields: false });
    claim = { nodeId, invocationNonce, executionRef, backend, bindingSha256 };
  } catch {
    throw new TransportError(
      "invalid_request",
      "Malformed Protobuf graph claim",
    );
  }
  const result = validateValue(GRAPH_CLAIM_CONTRACT, claim);
  if (!result.valid) {
    const path = result.errors[0]?.path || "/";
    throw new TransportError(
      "invalid_request",
      GRAPH_CLAIM_CONTRACT + ": " + result.code + " at " + path,
    );
  }
  return claim as NodeClaim;
}

export function acceptsBinaryGraphGrant(request: Request): boolean {
  return (
    hasProtobufBody(request) &&
    request.headers.get("accept")?.trim().toLowerCase() === PROTOBUF_MEDIA_TYPE
  );
}

export function binaryGraphGrant(
  grant: Awaited<ReturnType<typeof claimGraphNode>>,
  requestId: string,
): Response {
  let bytes;
  try {
    bytes = encodeGraphGrant(grant, requestId);
  } catch {
    // Codec errors can describe values from the grant.
    throw new Error("Graph grant encoding failed");
  }
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": PROTOBUF_MEDIA_TYPE,
      "cache-control": "private, no-store, max-age=0",
    },
  });
}

function encodeGraphGrant(
  grant: Awaited<ReturnType<typeof claimGraphNode>>,
  requestId: string,
): Uint8Array<ArrayBuffer> {
  const { graph, ...fields } = grant;
  const { simulation, ...task } = grant.task;
  const expected = compiledGraphTaskIdentity(task);
  const simulationFields = simulation as { schema: string } | undefined;
  const { schema: _, ...provenance } = simulationFields ?? {
    schema: undefined,
  };
  const message = fromJson(GraphGrantSchema, {
    ...fields,
    requestId,
    task: { ...task, ...(simulationFields && { simulation: provenance }) },
    producerFiles: Object.fromEntries(
      Object.entries(grant.producerFiles).map(([port, files]) => [
        port,
        { files },
      ]),
    ),
  } as unknown as JsonValue);
  message.compiledGraph = compiledGraphToWire(graph, expected);
  const bytes = toBinary(GraphGrantSchema, message);
  if (bytes.byteLength > contractMaxBytes(GRAPH_GRANT_CONTRACT))
    throw new Error("Graph grant exceeds its byte limit");
  const projected = fromBinary(GraphGrantSchema, bytes);
  const projectedGraph =
    projected.compiledGraph &&
    compiledGraphFromWire(projected.compiledGraph, expected);
  if (
    !projectedGraph ||
    !projected.binding ||
    requestSha256(projectedGraph) !== requestSha256(graph) ||
    requestSha256(projected.binding) !== requestSha256(grant.binding)
  )
    throw new Error("Graph grant changed canonical values");
  return bytes;
}
