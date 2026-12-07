import "server-only";
import { authenticateHuman } from "../auth/guard.js";
import { errorResponse, newRequestId } from "../auth/http.js";
import { authRuntime, type AuthRuntime } from "../auth/runtime.js";
import { serverConfig } from "../config.js";
import { s3ObjectReader } from "../admission/object-reader.js";
import { storageClient } from "../storage.js";
import { S3ReadSigner } from "./broker.js";
import {
  datasetRoutes,
  reviewClipRoutes,
  type DatasetAuthenticate,
} from "./http.js";
import { storedSegmentIds } from "./marks.js";
import {
  getAuthorizedReviewClip,
  getDatasetReviewClip,
  listReviewDatasetClips,
  listReviewDatasets,
  type ReviewDatasetSearchOptions,
} from "./review-queries.js";
import { getClipReviewStateV2 } from "./review.js";
import { listEffectiveCaptionOverrides } from "./corrections.js";

export type { ReviewDatasetSearchOptions } from "./review-queries.js";
export type { ClipReviewStateV2 } from "./review.js";
export type {
  ClipReviewCommandV2,
  ClipReviewReceipt,
} from "./review-transaction.js";
export type {
  CaptionCorrection,
  CaptionCorrectionCommandV2,
} from "./corrections.js";

export function reviewDatasetReads(get: () => AuthRuntime = authRuntime) {
  return {
    list: (viewerUserId: string) =>
      listReviewDatasets(get().pool, { viewerUserId }),
    clips: (
      viewerUserId: string,
      query: Omit<ReviewDatasetSearchOptions, "viewerUserId">,
    ) => listReviewDatasetClips(get().pool, { ...query, viewerUserId }),
    clip: (viewerUserId: string, clipId: string, datasetId: string) =>
      getDatasetReviewClip(get().pool, { viewerUserId, clipId, datasetId }),
    state: (viewerUserId: string, clipId: string, selectionRevision: number) =>
      getClipReviewStateV2(get().pool, {
        viewerUserId,
        clipId,
        selectionRevision,
      }),
    effectiveCaptions: async (viewerUserId: string, clipId: string) => {
      const pool = get().pool;
      const binding = await getAuthorizedReviewClip(pool, {
        viewerUserId,
        clipId,
      });
      return binding ? listEffectiveCaptionOverrides(pool, binding) : [];
    },
  };
}

/**
 * The Better Auth boundary for dataset routes. Every request re-reads the
 * session from the shared Better Auth instance and the enabled roles from
 * operator-managed `access` rows (staff, or staff/customer for reads);
 * mutations must also pass the origin/Fetch-Metadata/client-header checks.
 * Bearer credentials are refused. The database queries then recheck the role,
 * grant, evidence, membership and approval in the same statement they read.
 * There is no fixture identity or header fallback and no owner credential:
 * the pool is the restricted application role's.
 */
export function datasetAuthenticator(
  get: () => AuthRuntime = authRuntime,
): DatasetAuthenticate {
  return async (request, need, options) => {
    let runtime: AuthRuntime;
    try {
      runtime = get();
      await runtime.ready();
    } catch (error) {
      console.error(
        "[datasets] auth unavailable",
        error instanceof Error ? error.name : "unknown",
      );
      return { ok: false, response: unavailable() };
    }
    const result = await authenticateHuman(request, runtime.guard, {
      anyRole: need === "staff" ? ["staff"] : ["staff", "customer"],
      allowProtobufBody: options?.allowProtobufBody ?? false,
    });
    if (!result.ok) return result;
    return {
      ok: true,
      principal: { userId: result.principal.userId },
      requestId: result.requestId,
      headers: result.headers,
    };
  };
}

export function reviewClipRouteHandlers(get: () => AuthRuntime = authRuntime) {
  const config = serverConfig();
  return reviewClipRoutes({
    pool: get().pool,
    reader: s3ObjectReader(config, { timeoutMs: 15_000 }),
    signer: new S3ReadSigner(
      storageClient(config, 15_000, config.publicEndpoint),
      config.bucket,
    ),
    authenticate: datasetAuthenticator(get),
  });
}

function unavailable(): Response {
  return errorResponse(
    "provider_unavailable",
    "Dataset service is temporarily unavailable",
    newRequestId(),
  );
}

type Routes = ReturnType<typeof datasetRoutes>;
const KEY = Symbol.for("stateaction.datasets.routes");
type Holder = { [KEY]?: Routes };

/**
 * Process-wide dataset routes: the auth runtime's restricted application-role
 * pool and a read signer from the same S3/R2 settings uploads use (signing
 * against the origin clients can reach; credentials never leave the process).
 * Configuration errors answer 503 and are logged without detail.
 */
export function datasetRouteHandlers(get: () => AuthRuntime = authRuntime) {
  const routes = (): Routes => {
    const holder = globalThis as Holder;
    if (holder[KEY]) return holder[KEY];
    const runtime = get();
    const config = serverConfig();
    return (holder[KEY] = datasetRoutes({
      pool: runtime.pool,
      signer: new S3ReadSigner(
        storageClient(config, 15_000, config.publicEndpoint),
        config.bucket,
      ),
      authenticate: datasetAuthenticator(get),
      segmentIds: storedSegmentIds(
        runtime.pool,
        s3ObjectReader(config, { timeoutMs: 15_000 }),
      ),
    }));
  };
  const guarded =
    <A extends unknown[]>(
      pick: (r: Routes) => (request: Request, ...args: A) => Promise<Response>,
    ) =>
    async (request: Request, ...args: A): Promise<Response> => {
      let r: Routes;
      try {
        r = routes();
      } catch (error) {
        console.error(
          "[datasets] configuration error:",
          error instanceof Error ? error.message : "unknown",
        );
        return unavailable();
      }
      return pick(r)(request, ...args);
    };
  return {
    listDatasets: guarded((r) => r.listDatasets),
    createDataset: guarded((r) => r.createDataset),
    getDataset: guarded((r) => r.getDataset),
    renameDataset: guarded((r) => r.renameDataset),
    listDatasetClips: guarded((r) => r.listDatasetClips),
    addDatasetClips: guarded((r) => r.addDatasetClips),
    removeDatasetClip: guarded((r) => r.removeDatasetClip),
    getDatasetClip: guarded((r) => r.getDatasetClip),
    readDatasetClip: guarded((r) => r.readDatasetClip),
    listClips: guarded((r) => r.listClips),
    getClip: guarded((r) => r.getClip),
    getClipReview: guarded((r) => r.getClipReview),
    commitClipReview: guarded((r) => r.commitClipReview),
    getReviewClipDecision: guarded(
      (r) => (request: Request, clipId: string) =>
        r.getClipReview(request, clipId, true),
    ),
    commitReviewClipDecision: guarded(
      (r) => (request: Request, clipId: string) =>
        r.commitClipReview(request, clipId, true),
    ),
    readClip: guarded((r) => r.readClip),
    getSegmentMarks: guarded((r) => r.getSegmentMarks),
    postSegmentMark: guarded((r) => r.postSegmentMark),
  };
}
