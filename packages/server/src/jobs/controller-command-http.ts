import {
  create,
  fromBinary,
  toBinary,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import {
  contractMaxBytes,
  ControllerCommandSchema,
  ControllerReplySchema,
  validateValue,
  type ControllerActionV4,
  type ControllerResult,
} from "@stateaction/contracts";
import {
  acceptsProtobuf,
  hasProtobufBody,
  PROTOBUF_MEDIA_TYPE,
} from "../protobuf-http.js";
import { TransportError } from "../transport/errors.js";
import { readBoundedJson, readBoundedProtobuf } from "../transport/http.js";

const CONTROLLER_COMMAND = "jobs.controller-action.v4";
export const CONTROLLER_RESULT = "jobs.controller-result.v1";
// Historical controller actions may carry a stage receipt.
const MAX_JSON_BYTES = 81920;

const actionNames = {
  recordWorkflowRun: "record_workflow_run",
  claimLease: "claim_lease",
  renewLease: "renew_lease",
} as const;

export function acceptsBinaryControllerReply(request: Request): boolean {
  return hasProtobufBody(request) && acceptsProtobuf(request);
}

export async function readControllerCommand(
  request: Request,
): Promise<ControllerActionV4> {
  if (!hasProtobufBody(request)) {
    return (await readBoundedJson(
      request,
      CONTROLLER_COMMAND,
      MAX_JSON_BYTES,
    )) as ControllerActionV4;
  }
  const bytes = await readBoundedProtobuf(
    request,
    contractMaxBytes(CONTROLLER_COMMAND),
  );
  let command;
  try {
    ({ command } = fromBinary(ControllerCommandSchema, bytes, {
      readUnknownFields: false,
    }));
  } catch {
    throw new TransportError(
      "invalid_request",
      "Malformed Protobuf controller command",
    );
  }
  if (command.case === undefined)
    throw new TransportError(
      "invalid_request",
      "Missing Protobuf controller command",
    );
  const { $typeName: _, ...fields } = command.value;
  const logical = { action: actionNames[command.case], ...fields };
  const validated = validateValue(CONTROLLER_COMMAND, logical);
  if (!validated.valid)
    throw new TransportError(
      "invalid_request",
      CONTROLLER_COMMAND + ": " + validated.code,
    );
  return validated.value as ControllerActionV4;
}

export function binaryControllerReply(
  data: ControllerResult,
  requestId: string,
): Response {
  let reply: MessageInitShape<typeof ControllerReplySchema>["reply"];
  if ("recorded" in data && !("slotReleased" in data)) {
    reply = { case: "recorded", value: data.recorded };
  } else if ("granted" in data) {
    reply = {
      case: "claimLease",
      value: {
        outcome: data.granted
          ? { case: "expiresAt", value: data.expiresAt }
          : { case: "reason", value: data.reason },
      },
    };
  } else if ("renewed" in data) {
    reply = {
      case: "renewLease",
      value: data.renewed ? { expiresAt: data.expiresAt } : {},
    };
  } else {
    throw new Error("Unsupported Protobuf controller reply");
  }
  const bytes = toBinary(
    ControllerReplySchema,
    create(ControllerReplySchema, { requestId, reply }),
  );
  if (bytes.byteLength > contractMaxBytes(CONTROLLER_RESULT))
    throw new Error("Controller reply exceeds its byte limit");
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": PROTOBUF_MEDIA_TYPE,
      "cache-control": "private, no-store, max-age=0",
    },
  });
}
