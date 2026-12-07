import { randomUUID } from "node:crypto";
import type pg from "pg";
import { validateValue } from "@stateaction/contracts";
import {
  decodeStaffOperation,
  encodeStaffOperationSuccess,
} from "@stateaction/contracts/staff-operations";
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
import {
  operatorGuidance,
  reconcileJob,
  recoverySnapshot,
  retryJob,
} from "./recovery.js";
import type { JobsConfig } from "./config.js";
import { requestJobCancel } from "./service.js";
import { getDagRun, getDagRunWithLineage } from "./stages.js";

/**
 * POST /api/v1/jobs/{jobId}/control (staff only): the real authenticated
 * mutation for cancelling, retrying or reconciling a processing job. Authentication
 * is injected (production: the Better Auth staff guard with origin,
 * Fetch-Metadata and client-header checks on this mutation; bearer credentials
 * refused). Every action reuses the recovery functions the repair pass and the
 * owner CLI use and is fenced to the exact current job and state the operator
 * saw. Nothing here starts, resubmits or records execution evidence.
 */
export type JobControlDeps = {
  pool: pg.Pool;
  config: Pick<JobsConfig, "repair">;
  authenticate: DatasetAuthenticate;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "private, no-store, max-age=0",
  pragma: "no-cache",
  vary: "Cookie, Authorization",
};

type Command = {
  requestId: string;
  action: "cancel" | "retry" | "reconcile";
  jobId: string;
  expectedState: string;
};

async function readCommand(request: Request): Promise<Command> {
  const contract = "http.job-control-command.v1";
  if (!hasProtobufBody(request))
    return (await readBoundedJson(request, contract, 4096)) as Command;
  const bytes = await readBoundedProtobuf(request, 4096);
  let value: unknown;
  try {
    value = decodeStaffOperation(bytes, "jobControl");
  } catch {
    throw new TransportError("invalid_request", "Malformed protobuf request");
  }
  const result = validateValue(contract, value);
  if (!result.valid)
    throw new TransportError("invalid_request", `${contract}: ${result.code}`);
  return result.value as Command;
}

export function jobControlRoutes(deps: JobControlDeps) {
  return {
    control: async (request: Request, jobId: string): Promise<Response> => {
      const auth = await deps.authenticate(request, "staff", {
        allowProtobufBody: true,
      });
      if (!auth.ok) return auth.response;
      const requestId = auth.requestId ?? randomUUID();
      try {
        if (hostedDevProfile()?.mode === "read-only")
          throw new TransportError("forbidden", HOSTED_DEV_READ_ONLY_MESSAGE);
        if (!UUID.test(jobId))
          throw new TransportError("not_found", "Job not found");
        const body = await readCommand(request);
        if (body.jobId !== jobId)
          throw new TransportError(
            "invalid_request",
            "jobId does not match the route",
          );
        const by = `staff:${auth.principal.userId}`.slice(0, 200);
        let retryJobId: string | null = null;
        let replayed = false;
        if (body.action === "cancel") {
          await requestJobCancel({ pool: deps.pool }, jobId, {
            expectedState: body.expectedState,
            requireCurrent: true,
          });
        } else if (body.action === "retry") {
          const out = await retryJob(
            { pool: deps.pool },
            {
              jobId,
              expectedState: body.expectedState,
              newJobId: body.requestId,
            },
          );
          retryJobId = out.jobId;
          replayed = out.replayed;
        } else {
          await reconcileJob(deps, {
            jobId,
            expectedState: body.expectedState,
            recordedBy: by,
          });
        }
        const snap = await recoverySnapshot(deps.pool, jobId);
        const result = {
          action: body.action,
          jobId,
          state: snap.state,
          retryJobId,
          replayed,
          guidance: operatorGuidance(snap),
        };
        const valid = validateValue("http.job-control-result.v1", result);
        if (!valid.valid)
          throw new Error(`job control result invalid: ${valid.code}`);
        const headers = new Headers(auth.headers);
        for (const [k, v] of Object.entries(JSON_HEADERS)) headers.set(k, v);
        headers.append("Vary", "Accept");
        const status = !replayed && body.action === "retry" ? 201 : 200;
        if (hasProtobufBody(request) || acceptsProtobuf(request)) {
          const { retryJobId, ...fields } = result;
          headers.set("Content-Type", PROTOBUF_MEDIA_TYPE);
          return new Response(
            encodeStaffOperationSuccess(
              {
                case: "jobControl",
                value: {
                  ...fields,
                  ...(retryJobId === null ? {} : { retryJobId }),
                },
              },
              requestId,
            ),
            { status, headers },
          );
        }
        return Response.json({ data: result, requestId }, { status, headers });
      } catch (error) {
        if (!(error instanceof TransportError))
          console.error(
            "[jobs] control error",
            error instanceof Error ? error.name : "error",
          );
        const res = errorResponse(error, requestId);
        const headers = new Headers(auth.headers);
        for (const [k, v] of res.headers) headers.set(k, v);
        return new Response(res.body, { status: res.status, headers });
      }
    },
  };
}
export type JobControlRoutes = ReturnType<typeof jobControlRoutes>;

/**
 * GET /api/v1/jobs/{jobId}/dag-run (staff only, SA-88): http.dag-run.v1
 * rendered from the recorded stage runs plus the admitted recipe. Read-only;
 * the same staff session guard as the control route.
 */
export function jobDagRunRoutes(
  deps: Pick<JobControlDeps, "pool" | "authenticate">,
) {
  return {
    dagRun: async (request: Request, jobId: string): Promise<Response> => {
      const auth = await deps.authenticate(request, "staff");
      if (!auth.ok) return auth.response;
      const requestId = auth.requestId ?? randomUUID();
      const headers = new Headers(auth.headers);
      try {
        if (!UUID.test(jobId))
          throw new TransportError("not_found", "Job not found");
        const data = await (new URL(request.url).searchParams.get("version") ===
        "2"
          ? getDagRunWithLineage({ pool: deps.pool }, jobId)
          : getDagRun({ pool: deps.pool }, jobId));
        for (const [k, v] of Object.entries(JSON_HEADERS)) headers.set(k, v);
        return new Response(JSON.stringify({ data, requestId }), {
          status: 200,
          headers,
        });
      } catch (error) {
        if (!(error instanceof TransportError))
          console.error(
            "[jobs] dag-run error",
            error instanceof Error ? error.name : "error",
          );
        const res = errorResponse(error, requestId);
        for (const [k, v] of res.headers) headers.set(k, v);
        return new Response(res.body, { status: res.status, headers });
      }
    },
  };
}
export type JobDagRunRoutes = ReturnType<typeof jobDagRunRoutes>;
