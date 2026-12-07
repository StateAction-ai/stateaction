import { randomUUID } from "node:crypto";
import { validateValue } from "@stateaction/contracts";
import {
  decodeGraphRetryConfirm,
  decodeGraphRetryPreview,
  encodeGraphRetryPlan,
  encodeGraphRetryQueued,
  type GraphRetryClip,
} from "@stateaction/contracts/graph-retry";
import type { DatasetAuthenticate } from "../datasets/http.js";
import {
  hostedDevProfile,
  HOSTED_DEV_READ_ONLY_MESSAGE,
} from "../hosted-dev.js";
import {
  acceptsProtobuf,
  hasProtobufBody,
  PROTOBUF_MEDIA_TYPE,
} from "../protobuf-http.js";
import { TransportError } from "../transport/errors.js";
import {
  errorResponse,
  readBoundedJson,
  readBoundedProtobuf,
} from "../transport/http.js";
import { confirmGraphRetry, previewGraphRetry } from "./graph-retry.js";
import type { JobsDeps } from "./service.js";

async function readInput<T>(
  request: Request,
  contract: "http.graph-retry-request.v1" | "http.graph-retry-command.v1",
  decode: (bytes: Uint8Array) => T,
): Promise<T> {
  if (!hasProtobufBody(request))
    return (await readBoundedJson(request, contract, 8192)) as T;
  const bytes = await readBoundedProtobuf(request, 8192);
  let value: T;
  try {
    value = decode(bytes);
  } catch {
    throw new TransportError("invalid_request", "Invalid graph retry request");
  }
  if (!validateValue(contract, value).valid)
    throw new TransportError("invalid_request", "Invalid graph retry request");
  return value;
}

function reply<T>(
  request: Request,
  data: T,
  requestId: string,
  headers: Headers,
  encode: (data: T, requestId: string) => Uint8Array<ArrayBuffer>,
  status = 200,
) {
  headers.append("Vary", "Accept");
  if (acceptsProtobuf(request) || hasProtobufBody(request)) {
    headers.set("Content-Type", PROTOBUF_MEDIA_TYPE);
    return new Response(encode(data, requestId), { headers, status });
  }
  return Response.json({ data, requestId }, { headers, status });
}

// The DB returns task_input->'clip'. The preview preserves that clip envelope,
// including the nested exact frame range, while withholding execution bindings.
type Preview = Awaited<ReturnType<typeof previewGraphRetry>>;
const previewClip = (
  clip: Exclude<Preview, { clips: unknown }>,
): GraphRetryClip => ({
  ...clip,
  sourceRange: clip.sourceRange as GraphRetryClip["sourceRange"],
});

export function graphRetryRoutes(
  authenticate: DatasetAuthenticate,
  deps: () => JobsDeps,
) {
  function route(mode: "preview" | "confirm") {
    return async (request: Request, recordingId: string) => {
      const auth = await authenticate(request, "staff", {
        allowProtobufBody: true,
      });
      if (!auth.ok) return auth.response;
      const requestId = auth.requestId ?? randomUUID();
      try {
        if (hostedDevProfile()?.mode === "read-only")
          throw new TransportError("forbidden", HOSTED_DEV_READ_ONLY_MESSAGE);
        if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(recordingId))
          throw new TransportError("not_found", "Recording not found");
        const actor = auth.principal.userId;
        const headers = new Headers(auth.headers);
        headers.set("cache-control", "private, no-store");
        if (mode === "preview") {
          const body = await readInput(
            request,
            "http.graph-retry-request.v1",
            decodeGraphRetryPreview,
          );
          const plan = await previewGraphRetry(
            deps(),
            actor,
            recordingId,
            body,
          );
          const data =
            "clips" in plan
              ? { ...plan, clips: plan.clips.map(previewClip) }
              : previewClip(plan);
          return reply(request, data, requestId, headers, encodeGraphRetryPlan);
        }
        const body = await readInput(
          request,
          "http.graph-retry-command.v1",
          decodeGraphRetryConfirm,
        );
        const data = await confirmGraphRetry(deps(), actor, recordingId, body);
        return reply(
          request,
          data,
          requestId,
          headers,
          encodeGraphRetryQueued,
          data.replayed ? 200 : 201,
        );
      } catch (error) {
        return errorResponse(error, requestId);
      }
    };
  }
  return { preview: route("preview"), confirm: route("confirm") };
}
