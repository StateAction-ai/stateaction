import { randomUUID } from "node:crypto";
import {
  contractMaxBytes,
  parseContract,
  validateBytes,
  type PartsReceiptsRequest,
  type PartsSignRequest,
  type UploadTransitionRequest,
} from "@stateaction/contracts";
import type { Authority } from "./authority.js";
import { TransportError } from "./errors.js";
import {
  cancelTransport,
  completeTransport,
  reconcileTransport,
  restartTransport,
} from "./recovery.js";
import {
  allocateJobOutput,
  allocateSourceUpload,
  getUploadPlan,
  journalReceipts,
  signParts,
  type OutputRequest,
  type SourceUploadRequest,
  type TransportDeps,
  type UploadPlan,
} from "./service.js";
import {
  PROTOBUF_MEDIA_TYPE,
  acceptsProtobuf,
  hasProtobufBody,
} from "../protobuf-http.js";
import {
  decodeUploadRequest,
  encodeReceiptsResult,
  encodeSignedParts,
  encodeUploadPlan,
  type UploadRequestContract,
} from "./upload-protobuf.js";

/**
 * Control routes carry small request bodies (largest legitimate body: 32 receipts,
 * a few KiB). Bodies are read incrementally and rejected the moment they exceed
 * this bound, so a media upload sent to the API cannot be buffered or proxied;
 * media bytes only ever go to the scoped presigned provider URLs.
 */
export const MAX_CONTROL_BODY_BYTES = 16 * 1024;

export async function readBoundedJson(
  request: Request,
  contract: string,
  maxBytes = MAX_CONTROL_BODY_BYTES,
): Promise<unknown> {
  const bytes = await readBoundedBytes(request, maxBytes);
  const result = validateBytes(contract, bytes);
  if (!result.valid)
    throw new TransportError(
      "invalid_request",
      `${contract}: ${result.code}${result.errors[0] ? ` at ${result.errors[0].path || "/"}` : ""}`,
    );
  return result.value;
}

/** Incrementally bounded application/json body bytes (no schema applied). */
export async function readBoundedBytes(
  request: Request,
  maxBytes = MAX_CONTROL_BODY_BYTES,
): Promise<Uint8Array> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(type))
    throw new TransportError(
      "unsupported_media_type",
      "Body must be application/json",
    );
  return readControlBytes(request, maxBytes);
}

export async function readBoundedProtobuf(
  request: Request,
  maxBytes = MAX_CONTROL_BODY_BYTES,
): Promise<Uint8Array> {
  if (!hasProtobufBody(request))
    throw new TransportError(
      "unsupported_media_type",
      "Body must be application/x-protobuf",
    );
  return readControlBytes(request, maxBytes);
}

async function readControlBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  const declared = request.headers.get("content-length");
  if (
    declared !== null &&
    (!/^\d+$/.test(declared) || Number(declared) > maxBytes)
  )
    throw new TransportError("payload_too_large", "Control body too large");
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (request.body) {
    const reader = request.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new TransportError(
            "payload_too_large",
            "Control body too large",
          );
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

async function readUploadBody(
  request: Request,
  contract: UploadRequestContract,
  maxBytes = MAX_CONTROL_BODY_BYTES,
): Promise<unknown> {
  if (hasProtobufBody(request))
    return decodeUploadRequest(
      contract,
      await readControlBytes(request, maxBytes),
    );
  return readBoundedJson(request, contract, maxBytes);
}

const ENVELOPE_CODE: Record<string, string> = {
  provider_ambiguous: "conflict",
  unsupported_media_type: "invalid_request",
};
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      // Responses may hold bearer URLs: never cache.
      "cache-control": "no-store",
    },
  });
}
export function errorResponse(error: unknown, requestId: string): Response {
  if (error instanceof TransportError)
    return json(error.status, {
      error: {
        code: ENVELOPE_CODE[error.code] ?? error.code,
        message: error.message.slice(0, 500),
        retryable: error.retryable,
      },
      requestId,
    });
  return json(500, {
    error: { code: "internal", message: "Internal error", retryable: false },
    requestId,
  });
}

type Handler<T> = (
  request: Request,
  authority: Authority,
  fileId?: string,
) => Promise<T>;
function route<T>(
  handler: Handler<T>,
  encode: (requestId: string, data: T) => Uint8Array<ArrayBuffer>,
) {
  return async (request: Request, authority: Authority, fileId?: string) => {
    const requestId = randomUUID();
    try {
      const data = await handler(request, authority, fileId);
      if (hasProtobufBody(request) || acceptsProtobuf(request))
        return new Response(encode(requestId, data), {
          headers: {
            "content-type": PROTOBUF_MEDIA_TYPE,
            "cache-control": "no-store",
          },
        });
      return json(200, { data, requestId });
    } catch (error) {
      return errorResponse(error, requestId);
    }
  };
}
const need = (authority: Authority, kind: Authority["kind"]) => {
  if (authority.kind !== kind)
    throw new TransportError(
      "forbidden",
      "Wrong credential type for this route",
    );
};

/**
 * Framework-neutral Web Request/Response handlers. The Next route files that
 * bind these to Better Auth sessions (owner) and job capabilities (job) are
 * added with SA-19 admission; the handlers themselves are the final logic.
 */
export function transportHandlers(deps: TransportDeps) {
  /**
   * POST .../{reconcile,complete,cancel,restart}: the frozen
   * http.upload-transition.v1 request; every transition answers with the
   * file's current plan, checked against the contract for the caller.
   */
  const transition = (
    run: (
      deps: TransportDeps,
      authority: Authority,
      fileId: string,
      body: { expectedTransportEpoch: unknown },
    ) => Promise<UploadPlan>,
  ) =>
    route(
      async (request, authority, fileId) =>
        parseContract<UploadPlan>(
          authority.kind === "job"
            ? "http.output-plan.v2"
            : "http.upload-plan.v1",
          await run(
            deps,
            authority,
            fileId ?? "",
            (await readUploadBody(
              request,
              "http.upload-transition.v1",
            )) as UploadTransitionRequest,
          ),
        ),
      encodeUploadPlan,
    );
  return {
    /** POST /uploads/{fileId}/reconcile (human and job-scoped) */
    reconcileUpload: transition(reconcileTransport),
    /** POST /uploads/{fileId}/complete */
    completeUpload: transition(completeTransport),
    /** POST /uploads/{fileId}/cancel */
    cancelUpload: transition(cancelTransport),
    /** POST /uploads/{fileId}/restart: new epoch, full retransmission */
    restartUpload: transition(restartTransport),
    /** POST /api/v1/uploads */
    createSourceUpload: route(async (request, authority) => {
      need(authority, "owner");
      const body = (await readUploadBody(
        request,
        "http.upload-create.v1",
      )) as SourceUploadRequest;
      return parseContract<UploadPlan>(
        "http.upload-plan.v1",
        await allocateSourceUpload(
          deps,
          authority as Extract<Authority, { kind: "owner" }>,
          body,
        ),
      );
    }, encodeUploadPlan),
    /** GET /api/v1/uploads/{fileId} and the job-scoped equivalent */
    getUpload: route(
      async (_request, authority, fileId) =>
        // Responses are checked against the published contract for the caller:
        // source roles for the human route, output roles for the job route.
        parseContract<UploadPlan>(
          authority.kind === "job"
            ? "http.output-plan.v2"
            : "http.upload-plan.v1",
          await getUploadPlan(deps, authority, fileId ?? ""),
        ),
      encodeUploadPlan,
    ),
    /** POST /uploads/{fileId}/parts/sign (human and job-scoped) */
    signParts: route(
      async (request, authority, fileId) =>
        signParts(
          deps,
          authority,
          fileId ?? "",
          (await readUploadBody(
            request,
            "http.parts-sign.v1",
          )) as PartsSignRequest,
        ),
      encodeSignedParts,
    ),
    /** PUT /uploads/{fileId}/parts/receipts (human and job-scoped) */
    putReceipts: route(
      async (request, authority, fileId) =>
        journalReceipts(
          deps,
          authority,
          fileId ?? "",
          (await readUploadBody(
            request,
            "http.parts-receipts.v1",
          )) as PartsReceiptsRequest,
        ),
      encodeReceiptsResult,
    ),
    /** POST /internal/v1/jobs/{jobId}/outputs */
    createJobOutput: route(async (request, authority) => {
      need(authority, "job");
      const body = (await readUploadBody(
        request,
        "http.output-create.v2",
        contractMaxBytes("http.output-create.v2"),
      )) as OutputRequest;
      return parseContract<UploadPlan>(
        "http.output-plan.v2",
        await allocateJobOutput(
          deps,
          authority as Extract<Authority, { kind: "job" }>,
          body,
        ),
      );
    }, encodeUploadPlan),
  };
}
