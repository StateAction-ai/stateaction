import {
  create,
  fromBinary,
  toBinary,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import {
  contractMaxBytes,
  GraphControlCommandSchema,
  GraphControlResultSchema,
  validateValue,
} from "@stateaction/contracts";
import { PROTOBUF_MEDIA_TYPE, hasProtobufBody } from "../protobuf-http.js";
import { TransportError } from "../transport/errors.js";
import { readBoundedJson, readBoundedProtobuf } from "../transport/http.js";
import type { applyGraphAction } from "./graph-run.js";

export const GRAPH_CONTROL_RESULT = "jobs.graph-control-result.v1";
const GRAPH_CONTROL = "jobs.graph-control.v1";
type GraphControlAction =
  | Parameters<typeof applyGraphAction>[2]
  | { action: "prepare_graph"; owner: string }
  | { action: "seal_graph"; owner: string };

const actionNames = {
  issueNodeClaim: "issue_node_claim",
  beginNodeSubmission: "begin_node_submission",
  recordNodeCall: "record_node_call",
  recordNodeTerminal: "record_node_terminal",
  recordNodeResult: "record_node_result",
  prepareGraph: "prepare_graph",
  sealGraph: "seal_graph",
} as const;

export function acceptsBinaryGraphControlResult(request: Request): boolean {
  return (
    hasProtobufBody(request) &&
    request.headers.get("accept")?.trim().toLowerCase() === PROTOBUF_MEDIA_TYPE
  );
}

export async function readGraphControl(
  request: Request,
): Promise<GraphControlAction> {
  const limit = contractMaxBytes(GRAPH_CONTROL);
  if (!hasProtobufBody(request))
    return (await readBoundedJson(
      request,
      GRAPH_CONTROL,
      limit,
    )) as GraphControlAction;

  const bytes = await readBoundedProtobuf(request, limit);
  let value;
  let receiptBytes: Uint8Array | undefined;
  try {
    const { owner, command } = fromBinary(GraphControlCommandSchema, bytes, {
      readUnknownFields: false,
    });
    if (command.case === undefined) throw new Error("missing command");
    const common = { owner, action: actionNames[command.case] };
    if (command.case === "recordNodeResult") {
      const { nodeId, state, errorCode, receipt, files } = command.value;
      receiptBytes = receipt;
      value = {
        ...common,
        nodeId,
        state,
        errorCode: errorCode ?? null,
        receipt: null,
        files: files.map(({ port, logicalFile, name, fileId }) => ({
          port,
          logicalFile,
          name,
          fileId,
        })),
      };
    } else if (command.case === "recordNodeTerminal") {
      const { nodeId, executionRef, kind, observed } = command.value;
      value = {
        ...common,
        nodeId,
        executionRef,
        kind,
        ...(observed !== undefined && { observed }),
      };
    } else {
      const { $typeName: _, ...fields } = command.value;
      value = { ...common, ...fields };
    }
  } catch {
    throw new TransportError(
      "invalid_request",
      "Malformed Protobuf graph control command",
    );
  }
  const result = validateValue(GRAPH_CONTROL, value);
  if (!result.valid)
    throw new TransportError(
      "invalid_request",
      "jobs.graph-control.v1: " + result.code,
    );
  const action = result.value as GraphControlAction;
  if (action.action === "record_node_result" && receiptBytes !== undefined)
    return { ...action, receipt: receiptBytes };
  return action;
}

export function binaryGraphControlResult(
  data: unknown,
  requestId: string,
): Response {
  const result = data as {
    state: string;
    bootstrapToken?: string;
    startDeadline?: string;
    executionDeadline?: string;
  };
  const { state, ...issued } = result;
  const init: MessageInitShape<typeof GraphControlResultSchema> = {
    requestId,
    result:
      state === "issued"
        ? { case: "issued", value: issued }
        : { case: "state", value: state },
  };
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = toBinary(
      GraphControlResultSchema,
      create(GraphControlResultSchema, init),
    );
  } catch {
    throw new Error("Graph control result encoding failed");
  }
  if (bytes.byteLength > contractMaxBytes(GRAPH_CONTROL_RESULT))
    throw new Error("Graph control result exceeds its byte limit");
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": PROTOBUF_MEDIA_TYPE,
      "cache-control": "private, no-store, max-age=0",
    },
  });
}
