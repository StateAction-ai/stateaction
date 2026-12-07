import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { executeSql, rethrowQueryError } from "../database.js";
import { promoteRecipeEvidence } from "./stages.js";
import { randomBytes } from "node:crypto";
import type pg from "pg";
import {
  ContractViolation,
  SIMULATION_RGB_PROFILE,
  parseContract,
  requestSha256,
  validateValue,
  type ClipTaskInputV4,
  type CompiledGraph,
  type Sha256Hex,
  type TaskInputV2,
} from "@stateaction/contracts";
import { processRecordingTaskInputV2 } from "../admission/job-input.js";
import {
  PUBLIC_VIDEO_RECIPE,
  isPublicVideoProvenance,
} from "../admission/public-video-canary.js";
import { inTransaction, type Queryable } from "../catalog/catalog.js";
import { CatalogError } from "../catalog/errors.js";
import { recordingMp4MaxBytes } from "../datasets/broker.js";
import { hashServiceToken } from "../auth/service.js";
import { TransportError } from "../transport/errors.js";
import type { RecipeV1 } from "@stateaction/contracts";
import {
  admissionDeadlineSeconds,
  clipAdmissionBudget,
  clipWorkBudget,
  RECIPE_DEADLINE_ERROR_CODE,
  TASK_INPUT_BUILD_FAILED_ERROR_CODE,
  TASK_INPUT_INVALID_ERROR_CODE,
  type JobsConfig,
} from "./config.js";
import {
  graphTaskAdmission,
  type GraphReleaseBinding,
} from "./graph-admission.js";
import { withLocalRecipes } from "./local-recipe.js";
import { assertJobCurrent, JOB_CURRENT_SQL } from "./current.js";
import { jobInputs, jobs } from "../db/schema/jobs.js";

type Tx = pg.PoolClient;

/** Signs one short-lived read URL for a stored object (offline; no network). */
export type PresignRead = (
  objectKey: string,
  expiresInSeconds: number,
) => Promise<string>;

/**
 * Builds the secret-free task input document for an admitted job. Defaults to
 * the simulation-aware jobs.task-input.v2 (SA-71); tests may inject another.
 */
export type TaskInputBuilder = (
  q: Pick<pg.PoolClient, "query">,
  job: {
    jobId: string;
    recordingId: string;
    profileRevision: string;
    sourceManifestSha256: string;
  },
) => Promise<Record<string, unknown>>;

export type JobsDeps = {
  pool: pg.Pool;
  config: JobsConfig;
  presignRead: PresignRead;
  taskInput?: TaskInputBuilder;
  graphBindings?: ReadonlyMap<string, GraphReleaseBinding>;
  /**
   * Render task start used by the repair pass (the API's authority; the cron
   * holds none). Absent/null: dispatch is reported unavailable and nothing is
   * started.
   */
  taskStarter?: import("./dispatch.js").TaskStarter | null;
  /**
   * Storage-backed verification used by SA-28 output acceptance (manifest
   * reader, streaming hasher, finite budgets). Absent in tests that do not
   * exercise acceptance; the result routes then fail closed.
   */
  acceptance?: Omit<import("../acceptance/service.js").AcceptanceDeps, "pool">;
  sealTransport?: () => import("../transport/service.js").TransportDeps;
  rerunCopy?: import("./stage-rerun-storage.js").RerunCopy;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NONCE = /^[A-Za-z0-9_-]{43}$/;
const OWNER = /^[A-Za-z0-9._:-]{1,200}$/;
const REF = /^[A-Za-z0-9._:-]{1,200}$/;
const CALL_ID = /^fc-[A-Za-z0-9]{1,77}$/;
const LOCAL_REF = /^[A-Za-z0-9._:-]{1,128}$/;

const invalid = (m: string) => new TransportError("invalid_request", m);
const conflict = (m: string) => new TransportError("conflict", m);
const forbidden = (m = "Not permitted") => new TransportError("forbidden", m);
const iso = (d: Date) => d.toISOString();

function uuid(value: string, field: string): string {
  if (!UUID.test(value)) throw invalid(`${field} must be a UUID`);
  return value;
}
function pattern(value: unknown, re: RegExp, field: string): string {
  if (typeof value !== "string" || !re.test(value))
    throw invalid(`${field} is malformed`);
  return value;
}

/** Runs one READ COMMITTED transaction, mapping DB lifecycle errors. */
async function run<T>(pool: pg.Pool, work: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await inTransaction(pool, work);
  } catch (error) {
    if (error instanceof CatalogError)
      throw new TransportError(
        error.code === "idempotency_conflict" ? "conflict" : error.code,
        error.message,
        { cause: error },
      );
    throw error;
  }
}

/** Finite, transaction-local waits for the SA-27 recovery mutation paths only. */
export const RECOVERY_LOCK_TIMEOUT_MS = 5_000;
export const RECOVERY_STATEMENT_TIMEOUT_MS = 15_000;

/**
 * Like `run`, but the transaction sets LOCAL lock and statement timeouts first
 * (nothing global changes), and a lock/statement timeout or deadlock becomes a
 * retryable `provider_unavailable` instead of a request that waits forever.
 * The pool checkout itself is bounded only by the pool's own settings.
 */
export async function boundedRun<T>(
  pool: pg.Pool,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  try {
    return await inTransaction(pool, async (tx) => {
      await tx.query(
        "SELECT set_config('lock_timeout', $1, true), set_config('statement_timeout', $2, true)",
        [
          String(RECOVERY_LOCK_TIMEOUT_MS),
          String(RECOVERY_STATEMENT_TIMEOUT_MS),
        ],
      );
      return work(tx);
    });
  } catch (error) {
    // inTransaction already mapped 55P03/40P01 to a CatalogError that keeps the
    // SQLSTATE; 57014 (statement timeout) stays a raw driver error. Decide on the
    // SQLSTATE BEFORE the generic lifecycle mapping below.
    const state =
      error instanceof CatalogError
        ? error.sqlstate
        : (error as { code?: unknown })?.code;
    if (state === "55P03" || state === "57014" || state === "40P01")
      throw new TransportError(
        "provider_unavailable",
        "busy: the job is locked by another operation; retry shortly",
        { cause: error },
      );
    if (error instanceof CatalogError)
      throw new TransportError(
        error.code === "idempotency_conflict" ? "conflict" : error.code,
        error.message,
        { cause: error },
      );
    throw error;
  }
}

export type ExecutorRef =
  | { kind: "local"; localExecutionRef: string }
  | { kind: "modal"; functionCallId: string };
export const executorRefId = (e: ExecutorRef): string =>
  e.kind === "local" ? e.localExecutionRef : e.functionCallId;

function parseExecutor(value: unknown): ExecutorRef {
  const e = value as Partial<{
    kind: string;
    localExecutionRef: string;
    functionCallId: string;
  }> | null;
  if (e?.kind === "local")
    return {
      kind: "local",
      localExecutionRef: pattern(
        e.localExecutionRef,
        LOCAL_REF,
        "localExecutionRef",
      ),
    };
  if (e?.kind === "modal")
    return {
      kind: "modal",
      functionCallId: pattern(e.functionCallId, CALL_ID, "functionCallId"),
    };
  throw invalid("executor is malformed");
}
export { parseExecutor };

// ------------------------------------------------------------------ admission

export type AdmittedJob = {
  jobId: string;
  recordingId: string;
  /** Fixed provider dispatch idempotency key `job:{jobId}`. */
  dispatchKey: string;
  executionBackend: "local" | "modal";
  admittedAt: Date;
  /** Absolute hard deadline, anchored here and never reset. */
  executionDeadline: Date;
};
export type AdmitResult =
  | { state: "admitted"; job: AdmittedJob; rejectedJobIds?: string[] }
  | { state: "slot_busy"; holderJobId: string }
  /** No queued job is eligible (none queued, or revoked/deleted/retired). */
  | { state: "idle"; rejectedJobIds?: string[] };

/**
 * Default builder: jobs.task-input.v2 from the immutable admission evidence of
 * THIS job (capture profile and, for simulated captures, the explicit
 * simulation marker), so a worker can never treat simulated input as hardware.
 * There is deliberately no v1 fallback that could strip simulation provenance.
 */
const defaultTaskInput: TaskInputBuilder = async (q, job) =>
  (await processRecordingTaskInputV2(
    q as unknown as Queryable,
    job.jobId,
  )) as unknown as Record<string, unknown>;

/**
 * Rejects one queued job at admission: queued -> cancelled (the only terminal
 * state the job guard permits from queued) with a stable error_code and
 * message, in the admission transaction. No slot is taken, no job_inputs.
 */
async function rejectQueuedJob(
  q: Tx,
  jobId: string,
  code: string,
  message: string,
): Promise<void> {
  await drizzle(q)
    .update(jobs)
    .set({
      state: "cancelled",
      errorCode: code,
      errorMessage: message.slice(0, 2000),
      finishedAt: sql`now()`,
    })
    .where(and(eq(jobs.id, jobId), eq(jobs.state, "queued")));
}

/**
 * True only for a builder refusal about this one job: the job or its admission
 * evidence is missing (CatalogError not_found without a SQLSTATE), or its task
 * input fails the contract. Every other error, including a database failure
 * (raw driver error or a SQLSTATE-mapped CatalogError), propagates and rolls the
 * admission back. A refusal happens after a successful read, so the transaction
 * is still usable for rejectQueuedJob.
 */
function isBuilderRejection(error: unknown): boolean {
  if (error instanceof ContractViolation) return true;
  return (
    error instanceof CatalogError &&
    error.code === "not_found" &&
    error.sqlstate === undefined
  );
}

/**
 * Admits the oldest eligible queued job through the single global slot. The
 * permanent inputs, dispatch key, backend and absolute deadline are committed
 * together with the slot, before any external effect (Render dispatch, worker
 * submission). Concurrent callers serialize on the slot row: exactly one wins,
 * the rest observe `slot_busy`. Queued jobs hold nothing.
 */
export async function admitNextJob(deps: JobsDeps): Promise<AdmitResult> {
  const canary = deps.config.publicVideoCanary;
  const build =
    deps.taskInput ??
    (deps.config.localRecipeDir
      ? withLocalRecipes(defaultTaskInput, deps.config.localRecipeDir)
      : defaultTaskInput);
  return run(deps.pool, async (tx): Promise<AdmitResult> => {
    // Serialize every admission on the singleton slot row FIRST; the winner
    // then chooses an eligible job while concurrent callers wait here and see
    // the slot occupied once it commits.
    const slot = await executeSql<{ job_id: string | null }>(
      tx,
      "SELECT job_id FROM dispatch_admission WHERE slot = 1 FOR UPDATE",
    );
    const holder = slot.rows[0]?.job_id;
    if (holder) return { state: "slot_busy", holderJobId: holder };
    const candidates = await executeSql<{
      id: string;
      recording_id: string;
      owner_user_id: string;
      profile_revision: string;
      source_manifest_sha256: string;
      kind: "process_recording" | "clip_plan" | "clip_pipeline";
      clip: ClipTaskInputV4["clip"] | null;
      derived_from_job_id: string | null;
      capture_recipe: (RecipeV1 & Partial<CompiledGraph>) | null;
      parent_graph: CompiledGraph | null;
      graph_plan_sha256: string | null;
      capture_recipe_sha256: string | null;
      rerun_recipe: RecipeV1 | null;
      rerun_stages: string[] | null;
      graph_rerun_plan: {
        execute: string[];
        recipeSha256: string;
        maxComputeCostUsd: string;
        maxGpuCostUsd: string;
      } | null;
    }>(
      tx,
      `SELECT
         job.id, job.recording_id, recording.owner_user_id, job.kind,
         job.profile_revision, job.source_manifest_sha256, job.derived_from_job_id,
         capture.recipe AS capture_recipe,
         capture.recipe_sha256 AS capture_recipe_sha256,
         plan_graph.graph AS parent_graph,
         plan_output.sha256 AS graph_plan_sha256,
         rerun.plan -> 'recipe' AS rerun_recipe,
         rerun.plan -> 'execute' AS rerun_stages,
         CASE WHEN rerun.plan ->> 'schemaVersion' = '3' THEN rerun.plan END AS graph_rerun_plan,
         CASE WHEN job.kind = 'clip_pipeline' THEN jsonb_build_object(
           'id', clip.id,
           'planVersion', clip.plan_version,
           'planSha256', plan.manifest_sha256,
           'sourceRange', jsonb_build_object(
             'kind', 'clip',
             'start_ordinal', clip.start_ordinal,
             'end_ordinal', clip.end_ordinal,
             'first_source_frame_id', clip.first_source_frame_id::text,
             'last_source_frame_id', clip.last_source_frame_id::text,
             'start_ts_ns', clip.start_ts_ns::text,
             'end_ts_ns', clip.end_ts_ns::text
           )
         ) END AS clip
       FROM jobs job
       JOIN recordings recording ON recording.id = job.recording_id
       LEFT JOIN recording_capture_profiles capture
         ON capture.recording_id = recording.id
         AND capture.state = 'selected'
         AND capture.source_manifest_sha256 = job.source_manifest_sha256
       LEFT JOIN job_rerun_plans rerun ON rerun.job_id = job.id
       LEFT JOIN review_clips clip ON clip.id = job.clip_id
       LEFT JOIN clip_plans plan
         ON plan.recording_id = clip.recording_id AND plan.version = clip.plan_version
       LEFT JOIN job_recipe_graphs plan_graph ON plan_graph.job_id = plan.plan_job_id
       LEFT JOIN job_recipe_node_outputs plan_output
         ON plan_output.job_id = plan_graph.job_id
         AND plan_output.artifact_type = 'clip_plan@1'
         AND plan_output.node_id || '.' || plan_output.port = plan_graph.graph #>> '{fanOut,clip}'
       WHERE job.kind IN ('process_recording', 'clip_plan', 'clip_pipeline')
         AND job.state = 'queued'
         AND job_is_current(job.id)
         AND recording.status IN ('uploaded', 'processing')
         AND (
           ($1::uuid IS NULL AND (NOT $3::boolean OR recording.rgb_profile <> $4))
           OR (
             recording.client_recording_id = $1
             AND recording.owner_user_id = $2
             AND recording.rgb_profile = $4
             AND EXISTS (
               SELECT 1
               FROM recording_admissions admission
               WHERE admission.recording_id = recording.id
                 AND admission.outcome = 'admitted'
                 AND admission.source_manifest_sha256 = job.source_manifest_sha256
                 AND admission.declared_files @> jsonb_build_array(
                   jsonb_build_object('role', 'source_mcap', 'required', true, 'sha256', $5::text)
                 )
                 AND (
                   admission.job_id IN (job.id, plan.plan_job_id)
                   OR (
                     admission.job_id = job.derived_from_job_id
                     AND rerun.plan -> 'execute' = '["hand_pose"]'::jsonb
                     AND rerun.plan ->> 'maxGpuCostUsd' = '0.00'
                   )
                 )
             )
           )
         )
       ORDER BY job.created_at, job.id
       FOR UPDATE OF job SKIP LOCKED
       LIMIT 25`,
      [
        canary?.clientRecordingId ?? null,
        canary?.ownerUserId ?? null,
        deps.config.production === true,
        SIMULATION_RGB_PROFILE,
        canary?.sourceSha256 ?? null,
      ],
    );
    const rejectedJobIds: string[] = [];
    for (const c of candidates.rows) {
      const ok = await executeSql<{ ok: boolean }>(
        tx,
        `SELECT catalog_has_role($2, 'collector') AND EXISTS (
           SELECT 1 FROM recording_registrations g
           WHERE g.recording_id = $1 AND g.owner_user_id = $2
             AND ingest_permission_ok(g.ingest_permission_id, g.owner_user_id, true)) AS ok`,
        [c.recording_id, c.owner_user_id],
      );
      if (!ok.rows[0]?.ok) continue;
      if (
        c.kind === "process_recording" &&
        deps.graphBindings &&
        deps.config.executionBackend === "modal"
      ) {
        await rejectQueuedJob(
          tx,
          c.id,
          TASK_INPUT_INVALID_ERROR_CODE,
          "Hosted processing requires an admitted recording graph",
        );
        rejectedJobIds.push(c.id);
        continue;
      }
      if (
        c.derived_from_job_id &&
        !c.graph_rerun_plan &&
        (!c.rerun_recipe || !c.rerun_stages?.length)
      ) {
        await rejectQueuedJob(
          tx,
          c.id,
          "rerun_plan_missing",
          "Derived job has no confirmed execution plan",
        );
        rejectedJobIds.push(c.id);
        continue;
      }
      let task: Record<string, unknown>;
      try {
        task = await (
          c.derived_from_job_id || c.kind === "clip_plan"
            ? defaultTaskInput
            : build
        )(tx, {
          jobId: c.id,
          recordingId: c.recording_id,
          profileRevision: c.profile_revision,
          sourceManifestSha256: c.source_manifest_sha256,
        });
        if (canary) {
          const input = parseContract<TaskInputV2>("jobs.task-input.v2", task);
          if (
            !("simulation" in input) ||
            !isPublicVideoProvenance(input.simulation)
          )
            throw new CatalogError(
              "not_found",
              "Public video provenance does not match",
            );
          task =
            c.kind === "process_recording"
              ? {
                  ...input,
                  schemaVersion: 3,
                  recipe: PUBLIC_VIDEO_RECIPE,
                  recipeSha256: requestSha256(PUBLIC_VIDEO_RECIPE),
                }
              : input;
        }
      } catch (error) {
        if (!isBuilderRejection(error)) throw error;
        // Cancel THIS job only (SA-121): the same no-block rule as SA-109.
        await rejectQueuedJob(
          tx,
          c.id,
          TASK_INPUT_BUILD_FAILED_ERROR_CODE,
          `task input build failed: ${(error as Error).message}`,
        );
        rejectedJobIds.push(c.id);
        continue;
      }
      let graphAdmission: ReturnType<typeof graphTaskAdmission> | undefined;
      if (c.kind !== "process_recording" && deps.graphBindings) {
        try {
          if (c.derived_from_job_id && !c.graph_rerun_plan)
            throw new Error("graph_retry_plan_unavailable");
          graphAdmission = graphTaskAdmission({
            base: parseContract<TaskInputV2>("jobs.task-input.v2", task),
            kind: c.kind,
            clip:
              c.clip && c.graph_plan_sha256
                ? {
                    ...c.clip,
                    planSha256:
                      c.graph_plan_sha256 as ClipTaskInputV4["clip"]["planSha256"],
                  }
                : null,
            selectedGraph:
              c.capture_recipe?.schema === "stateaction.compiled-recipe/v1"
                ? (c.capture_recipe as unknown as CompiledGraph)
                : null,
            selectedSha256: c.capture_recipe_sha256,
            parentGraph: c.parent_graph,
            executionBackend: deps.config.executionBackend,
            codeRevision: deps.config.codeRevision,
            bindings: deps.graphBindings,
          });
          if (c.graph_rerun_plan) {
            const retry = c.graph_rerun_plan;
            const selected = new Set(retry.execute);
            const costs = Object.entries(graphAdmission.runtime).filter(
              ([id]) => selected.has(id),
            );
            if (
              retry.recipeSha256 !== graphAdmission.graph.recipeSha256 ||
              selected.size !== retry.execute.length ||
              costs.length !== selected.size ||
              costs.reduce(
                (sum, [, runtime]) => sum + runtime.computeCostCents,
                0,
              ) !== Number(retry.maxComputeCostUsd.replace(".", "")) ||
              costs.reduce(
                (sum, [, runtime]) => sum + runtime.gpuCostCents,
                0,
              ) !== Number(retry.maxGpuCostUsd.replace(".", ""))
            )
              throw new Error("graph_retry_plan_changed");
          }
          task = graphAdmission.task;
        } catch (error) {
          await rejectQueuedJob(
            tx,
            c.id,
            TASK_INPUT_INVALID_ERROR_CODE,
            (error as Error).message,
          );
          rejectedJobIds.push(c.id);
          continue;
        }
      }
      const selectedCaptureRecipe =
        c.capture_recipe &&
        !c.rerun_recipe &&
        c.kind !== "clip_plan" &&
        task.schemaVersion === 2
          ? c.capture_recipe
          : undefined;
      if (selectedCaptureRecipe) {
        task = {
          ...task,
          schemaVersion: 3,
          recipe: selectedCaptureRecipe,
          recipeSha256: c.capture_recipe_sha256,
        };
      }
      if (c.rerun_recipe) {
        task = {
          ...task,
          schemaVersion: 3,
          recipe: c.rerun_recipe,
          recipeSha256: requestSha256(c.rerun_recipe),
        };
      }
      if (!graphAdmission && c.kind === "clip_plan") {
        const { recipe: _recipe, recipeSha256: _sha, ...base } = task;
        task = {
          ...base,
          schemaVersion: 5,
          kind: "clip_plan",
          planVersion: 1,
          clipFilter: {
            mode: "passthrough",
            module: "clip_filter@0",
            params: {},
          },
        };
      }
      if (!graphAdmission && c.kind === "clip_pipeline") {
        const recipe = (task.recipe as RecipeV1 | undefined) ?? {
          ...PUBLIC_VIDEO_RECIPE,
          recipeId: "clip_hand_pose@1",
          maxJobCostUsd: "0.00",
          stages: PUBLIC_VIDEO_RECIPE.stages.map((stage) => ({
            ...stage,
            enabled: stage.stage === "hand_pose",
          })),
        };
        task = {
          ...task,
          schemaVersion: 4,
          recipe,
          recipeSha256: selectedCaptureRecipe
            ? c.capture_recipe_sha256
            : requestSha256(recipe),
          clip: c.clip,
        };
      }
      // Legacy single-claim jobs keep their input versions. Both recipe
      // versions pin the same inline recipe; v4 also carries a source range.
      const contract =
        task.schemaVersion === 6
          ? "jobs.task-input.v6"
          : task.schemaVersion === 5
            ? "jobs.task-input.v5"
            : task.schemaVersion === 4
              ? "jobs.task-input.v4"
              : task.schemaVersion === 3
                ? "jobs.task-input.v3"
                : task.schemaVersion === 2
                  ? "jobs.task-input.v2"
                  : "jobs.task-input.v1";
      // A bad task input rejects only THIS job (never a throw, which would
      // roll back the transaction and leave it at the head of the queue).
      const valid = validateValue(contract, task);
      if (!valid.valid) {
        await rejectQueuedJob(
          tx,
          c.id,
          TASK_INPUT_INVALID_ERROR_CODE,
          `task input rejected: ${valid.code}`,
        );
        rejectedJobIds.push(c.id);
        continue;
      }
      const cfg = deps.config;
      const recipe =
        task.schemaVersion === 3 || task.schemaVersion === 4
          ? (task.recipe as RecipeV1)
          : null;
      let budget;
      try {
        budget =
          task.schemaVersion === 6 && c.clip && graphAdmission
            ? clipWorkBudget(
                cfg,
                c.clip.sourceRange,
                Object.values(graphAdmission.runtime).reduce(
                  (sum, node) => sum + node.budgetSeconds,
                  0,
                ),
              )
            : task.schemaVersion === 4
              ? clipAdmissionBudget(cfg, valid.value as ClipTaskInputV4)
              : c.kind === "clip_plan"
                ? {
                    maxOutputFiles: Math.min(
                      cfg.limits.maxOutputFiles,
                      graphAdmission ? 3 : 2,
                    ),
                    maxOutputBytes: String(
                      Math.min(
                        Number(cfg.limits.maxOutputBytes),
                        recordingMp4MaxBytes() +
                          cfg.limits.maxControlDocumentBytes *
                            (graphAdmission ? 2 : 1),
                      ),
                    ),
                    deadlineSeconds: cfg.executionDeadlineSeconds,
                  }
                : {
                    ...cfg.limits,
                    deadlineSeconds: admissionDeadlineSeconds(
                      cfg,
                      c.rerun_recipe && c.rerun_stages
                        ? {
                            stages: c.rerun_recipe.stages.map((spec) => ({
                              ...spec,
                              enabled: c.rerun_stages!.includes(spec.stage),
                            })),
                          }
                        : recipe,
                    ),
                  };
      } catch (error) {
        const message = (error as Error).message;
        await rejectQueuedJob(
          tx,
          c.id,
          message === "clip_source_range_invalid"
            ? TASK_INPUT_INVALID_ERROR_CODE
            : RECIPE_DEADLINE_ERROR_CODE,
          message,
        );
        rejectedJobIds.push(c.id);
        continue;
      }
      await executeSql(
        tx,
        `INSERT INTO job_inputs (job_id, source_manifest_sha256, profile_revision, execution_backend,
           code_revision, image_spec_sha256, model_sha256, config_sha256, max_output_files,
           max_output_bytes, max_control_document_bytes, task_input, task_input_sha256)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          c.id,
          c.source_manifest_sha256,
          c.profile_revision,
          cfg.executionBackend,
          cfg.codeRevision,
          cfg.imageSpecSha256,
          cfg.modelSha256,
          cfg.configSha256,
          budget.maxOutputFiles,
          budget.maxOutputBytes,
          cfg.limits.maxControlDocumentBytes,
          JSON.stringify(task),
          requestSha256(task),
        ],
      );
      if (graphAdmission)
        await executeSql(tx, "SELECT job_pin_recipe_graph($1,$2,$3)", [
          c.id,
          graphAdmission.graph,
          graphAdmission.runtime,
        ]);
      // We hold the slot row lock, so this conditional update cannot lose.
      const won = await executeSql<{ admitted_at: Date }>(
        tx,
        `UPDATE dispatch_admission SET job_id = $1, admitted_at = now()
         WHERE slot = 1 AND job_id IS NULL RETURNING admitted_at`,
        [c.id],
      );
      const admittedAt = won.rows[0]!.admitted_at;
      // The recipe (if any) is stored with the admission, written once and
      // checked by the database against the persisted task input.
      const updated = await executeSql<{ execution_deadline: Date }>(
        tx,
        `UPDATE jobs SET state = 'submitting', admitted_at = $2, dispatch_key = 'job:' || id::text,
           execution_backend = $3,
           execution_deadline = $2::timestamptz + make_interval(secs => $4),
           recipe = $5::jsonb, recipe_sha256 = $6
         WHERE id = $1 AND state = 'queued' RETURNING execution_deadline`,
        [
          c.id,
          admittedAt,
          cfg.executionBackend,
          budget.deadlineSeconds,
          recipe === null ? null : JSON.stringify(recipe),
          recipe === null ? null : task.recipeSha256,
        ],
      );
      return {
        state: "admitted",
        ...(rejectedJobIds.length > 0 ? { rejectedJobIds } : {}),
        job: {
          jobId: c.id,
          recordingId: c.recording_id,
          dispatchKey: `job:${c.id}`,
          executionBackend: cfg.executionBackend,
          admittedAt,
          executionDeadline: updated.rows[0]!.execution_deadline,
        },
      };
    }
    return rejectedJobIds.length > 0
      ? { state: "idle", rejectedJobIds }
      : { state: "idle" };
  });
}

export type PendingDispatch = { jobId: string; dispatchKey: string };

/**
 * Admitted jobs whose Render task start was never acknowledged. SA-26 retries
 * `startTask` with the SAME dispatch key (the provider deduplicates), so a
 * lost acknowledgement never starts a second controller.
 */
export async function listPendingDispatches(
  deps: Pick<JobsDeps, "pool">,
  limit = 10,
): Promise<PendingDispatch[]> {
  const rows = await drizzle(deps.pool)
    .select({ jobId: jobs.id, dispatchKey: jobs.dispatchKey })
    .from(jobs)
    .where(
      and(
        eq(jobs.state, "submitting"),
        isNull(jobs.workflowRunRef),
        isNotNull(jobs.dispatchKey),
      ),
    )
    .orderBy(asc(jobs.admittedAt), asc(jobs.id))
    .limit(sql.placeholder("limit"))
    .execute({ limit: Math.min(Math.max(limit, 1), 50) })
    .catch(rethrowQueryError);
  return rows.map((row) => ({
    jobId: row.jobId,
    dispatchKey: row.dispatchKey!,
  }));
}

// ---------------------------------------------------------- controller control

/** Records the Render run ID once (repairs a lost start acknowledgement). */
export async function recordWorkflowRun(
  deps: Pick<JobsDeps, "pool">,
  input: { jobId: string; runRef: string },
): Promise<{ recorded: boolean }> {
  const jobId = uuid(input.jobId, "jobId");
  const runRef = pattern(input.runRef, REF, "runRef");
  const set = await executeSql(
    deps.pool,
    `UPDATE jobs SET workflow_run_ref = $2
     WHERE id = $1 AND workflow_run_ref IS NULL
       AND state IN ('submitting', 'submit_unknown', 'running', 'result_pending', 'cancel_requested', 'needs_attention')
     RETURNING id`,
    [jobId, runRef],
  );
  if (set.rowCount) return { recorded: true };
  const [job] = await drizzle(deps.pool)
    .select({ workflowRunRef: jobs.workflowRunRef })
    .from(jobs)
    .where(eq(jobs.id, jobId));
  if (!job) throw new TransportError("not_found", "Job not found");
  if (job.workflowRunRef === runRef) return { recorded: false };
  throw conflict("A different workflow run is already recorded");
}

export type LeaseResult =
  | { granted: true; expiresAt: Date }
  | { granted: false; reason: "live_owner" | "different_run" | "not_active" };

/**
 * Claims the controller lease for one task entry (`owner` is a fresh nonce per
 * entry). A native retry of the same run must wait for its predecessor's lease
 * to lapse; a different Render run than the recorded one never gets effects.
 * The lease is NOT physical worker authority and never releases admission.
 */
export async function claimControllerLease(
  deps: Pick<JobsDeps, "pool" | "config">,
  input: { jobId: string; runRef: string; owner: string },
): Promise<LeaseResult> {
  const jobId = uuid(input.jobId, "jobId");
  const runRef = pattern(input.runRef, REF, "runRef");
  const owner = pattern(input.owner, OWNER, "owner");
  const { rows } = await executeSql<{ controller_lease_expires_at: Date }>(
    deps.pool,
    `UPDATE jobs SET controller_lease_owner = $3,
       controller_lease_expires_at = now() + make_interval(secs => $4),
       workflow_run_ref = COALESCE(workflow_run_ref, $2)
     WHERE id = $1
       AND state IN ('submitting', 'submit_unknown', 'running', 'result_pending', 'cancel_requested', 'needs_attention')
       AND (workflow_run_ref IS NULL OR workflow_run_ref = $2)
       AND (controller_lease_owner IS NULL OR controller_lease_owner = $3
            OR controller_lease_expires_at <= now())
     RETURNING controller_lease_expires_at`,
    [jobId, runRef, owner, deps.config.leaseSeconds],
  );
  if (rows[0])
    return { granted: true, expiresAt: rows[0].controller_lease_expires_at };
  const [job] = await drizzle(deps.pool)
    .select({ state: jobs.state, workflowRunRef: jobs.workflowRunRef })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .catch(rethrowQueryError);
  if (!job) throw new TransportError("not_found", "Job not found");
  if (
    ![
      "submitting",
      "submit_unknown",
      "running",
      "result_pending",
      "cancel_requested",
      "needs_attention",
    ].includes(job.state)
  )
    return { granted: false, reason: "not_active" };
  if (job.workflowRunRef && job.workflowRunRef !== runRef)
    return { granted: false, reason: "different_run" };
  return { granted: false, reason: "live_owner" };
}

export async function renewControllerLease(
  deps: Pick<JobsDeps, "pool" | "config">,
  input: { jobId: string; owner: string },
): Promise<{ renewed: boolean; expiresAt?: Date }> {
  const { rows } = await executeSql<{ controller_lease_expires_at: Date }>(
    deps.pool,
    `UPDATE jobs SET controller_lease_expires_at = now() + make_interval(secs => $3)
     WHERE id = $1 AND controller_lease_owner = $2 AND controller_lease_expires_at > now()
       AND state IN ('submitting', 'submit_unknown', 'running', 'result_pending', 'cancel_requested', 'needs_attention')
     RETURNING controller_lease_expires_at`,
    [
      uuid(input.jobId, "jobId"),
      pattern(input.owner, OWNER, "owner"),
      deps.config.leaseSeconds,
    ],
  );
  return rows[0]
    ? { renewed: true, expiresAt: rows[0].controller_lease_expires_at }
    : { renewed: false };
}

export type WorkerSubmission =
  | {
      state: "recorded";
      /** Private bootstrap capability: pass to the worker once, never persist. */
      bootstrapToken: string;
      startDeadline: Date;
      executionDeadline: Date;
      taskInput: Record<string, unknown>;
      executionBackend: "local" | "modal";
    }
  /** Intent already exists: the controller MUST NOT submit again. */
  | { state: "already_recorded" };

/**
 * Persists the worker submission intent (and the one-time bootstrap
 * capability's hash and start deadline) BEFORE the single executor submission.
 * A second call never yields another token, so a controller retry can never
 * authorize a second worker.
 */
export async function recordWorkerSubmissionIntent(
  deps: Pick<JobsDeps, "pool" | "config">,
  input: { jobId: string; owner: string },
): Promise<WorkerSubmission> {
  const jobId = uuid(input.jobId, "jobId");
  const owner = pattern(input.owner, OWNER, "owner");
  const token = `sa_svc_${randomBytes(32).toString("base64url")}`;
  return run(deps.pool, async (tx) => {
    const set = await executeSql<{
      start_deadline: Date;
      execution_deadline: Date;
      execution_backend: "local" | "modal";
    }>(
      tx,
      `UPDATE jobs SET submission_intent_at = now(), submission_intent_owner = $2,
         bootstrap_token_sha256 = $3,
         start_deadline = LEAST(now() + make_interval(secs => $4), execution_deadline)
       WHERE id = $1 AND state = 'submitting' AND submission_intent_at IS NULL
         AND controller_lease_owner = $2 AND controller_lease_expires_at > now()
         AND execution_deadline > now()
         AND EXISTS (SELECT 1 FROM dispatch_admission a WHERE a.slot = 1 AND a.job_id = jobs.id)
         AND NOT EXISTS (SELECT 1 FROM job_recipe_graphs g WHERE g.job_id = jobs.id)
       RETURNING start_deadline, execution_deadline, execution_backend`,
      [jobId, owner, hashServiceToken(token), deps.config.startDeadlineSeconds],
    );
    if (!set.rows[0]) {
      const cur = await executeSql<{
        submission_intent_at: Date | null;
        graph_job: boolean;
      }>(
        tx,
        `SELECT submission_intent_at, EXISTS (
           SELECT 1 FROM job_recipe_graphs g WHERE g.job_id = jobs.id
         ) AS graph_job FROM jobs WHERE id = $1`,
        [jobId],
      );
      if (!cur.rows[0]) throw new TransportError("not_found", "Job not found");
      if (cur.rows[0].graph_job)
        throw conflict("Job requires a graph node claim");
      if (cur.rows[0].submission_intent_at)
        return { state: "already_recorded" } as const;
      throw conflict(
        "Job is not awaiting submission for this controller lease",
      );
    }
    const [persisted] = await drizzle(tx)
      .select({ taskInput: jobInputs.taskInput })
      .from(jobInputs)
      .where(eq(jobInputs.jobId, jobId));
    return {
      state: "recorded",
      bootstrapToken: token,
      startDeadline: set.rows[0].start_deadline,
      executionDeadline: set.rows[0].execution_deadline,
      taskInput: persisted!.taskInput,
      executionBackend: set.rows[0].execution_backend,
    } as const;
  });
}

/**
 * The submission acknowledgement was lost or errored ambiguously. Marks the
 * job `submit_unknown`, keeping intent, nonce hash, deadlines and admission as
 * evidence for SA-27 repair. NEVER resubmits and NEVER frees the slot.
 */
export async function markSubmissionUnknown(
  deps: Pick<JobsDeps, "pool">,
  input: { jobId: string; owner: string },
): Promise<{ state: "submit_unknown" }> {
  const jobId = uuid(input.jobId, "jobId");
  const owner = pattern(input.owner, OWNER, "owner");
  const set = await executeSql(
    deps.pool,
    `UPDATE jobs SET state = 'submit_unknown', unknown_at = COALESCE(unknown_at, now())
     WHERE id = $1 AND state IN ('submitting', 'submit_unknown')
       AND submission_intent_at IS NOT NULL AND controller_lease_owner = $2
     RETURNING id`,
    [jobId, owner],
  );
  if (!set.rowCount) throw conflict("No submitted job for this controller");
  return { state: "submit_unknown" };
}

/**
 * Saves the executor's execution reference once (repairs a missing reference
 * the worker has not yet reported). A different reference than the recorded
 * one is a conflict, never an overwrite.
 */
export async function recordExecutionRef(
  deps: Pick<JobsDeps, "pool" | "config">,
  input: { jobId: string; owner: string; executor: ExecutorRef },
): Promise<{ recorded: boolean }> {
  const jobId = uuid(input.jobId, "jobId");
  const owner = pattern(input.owner, OWNER, "owner");
  const executor = parseExecutor(input.executor);
  const ref = executorRefId(executor);
  const set = await executeSql(
    deps.pool,
    `UPDATE jobs SET execution_call_id = $3
     WHERE id = $1 AND execution_call_id IS NULL AND submission_intent_at IS NOT NULL
       AND execution_backend = $4 AND controller_lease_owner = $2
       AND controller_lease_expires_at > now()
       AND state IN ('submitting', 'submit_unknown', 'running', 'cancel_requested', 'needs_attention')
     RETURNING id`,
    [jobId, owner, ref, executor.kind],
  );
  if (set.rowCount) return { recorded: true };
  const [job] = await drizzle(deps.pool)
    .select({ executionCallId: jobs.executionCallId })
    .from(jobs)
    .where(eq(jobs.id, jobId));
  if (job?.executionCallId === ref) return { recorded: false };
  throw conflict("Execution reference cannot be recorded for this job");
}

// --------------------------------------------------------------------- cancel

/**
 * Blocks new claims, output signing and acceptance immediately. A job that was
 * never admitted becomes cancelled outright (it holds nothing); an admitted job
 * becomes `cancel_requested` and keeps the slot until terminal execution
 * evidence is recorded.
 */
export async function requestJobCancel(
  deps: Pick<JobsDeps, "pool">,
  jobId: string,
  guard: { expectedState?: string; requireCurrent?: boolean } = {},
): Promise<{ state: "cancelled" | "cancel_requested" }> {
  uuid(jobId, "jobId");
  return boundedRun(deps.pool, async (tx) => {
    const rec = await executeSql<{ recording_id: string }>(
      tx,
      "SELECT recording_id FROM jobs WHERE id = $1",
      [jobId],
    );
    if (!rec.rows[0]) throw new TransportError("not_found", "Job not found");
    // Lock order: recording, then job.
    await executeSql(tx, "SELECT 1 FROM recordings WHERE id = $1 FOR UPDATE", [
      rec.rows[0].recording_id,
    ]);
    const { rows } = await executeSql<{ state: string }>(
      tx,
      "SELECT state FROM jobs WHERE id = $1 FOR UPDATE",
      [jobId],
    );
    const state = rows[0]!.state;
    // Operator requests are bound to the exact current job and state they saw.
    if (guard.requireCurrent) {
      const cur = await executeSql<{ current: boolean }>(
        tx,
        "SELECT job_is_current($2) AS current FROM recordings WHERE id = $1",
        [rec.rows[0].recording_id, jobId],
      );
      if (!cur.rows[0]?.current)
        throw conflict("stale_current_job: the recording has a newer job");
    }
    if (guard.expectedState !== undefined && guard.expectedState !== state)
      throw conflict(
        `stale_state: job is ${state}, not ${guard.expectedState}`,
      );
    if (state === "queued") {
      await executeSql(
        tx,
        "UPDATE jobs SET state = 'cancelled', finished_at = now() WHERE id = $1",
        [jobId],
      );
      return { state: "cancelled" } as const;
    }
    if (state === "cancel_requested")
      return { state: "cancel_requested" } as const;
    if (["succeeded", "failed", "cancelled"].includes(state))
      throw conflict("Job already finished");
    await executeSql(
      tx,
      "UPDATE jobs SET state = 'cancel_requested' WHERE id = $1",
      [jobId],
    );
    return { state: "cancel_requested" } as const;
  });
}

// ------------------------------------------------------------- terminal evidence

export type ExecutionEvidence =
  | {
      kind: "local_child_reaped" | "provider_call_terminal";
      executionRef: string;
      detail?: Record<string, unknown> | undefined;
    }
  | {
      kind: "pre_submission_rejected";
      detail?: Record<string, unknown> | undefined;
    };

/**
 * Persists authoritative evidence that the exact execution is over (or never
 * happened). The admission slot is released by the database only when BOTH this
 * evidence AND a terminal business state (succeeded/failed/cancelled, e.g. SA-28
 * atomic acceptance) exist, whichever arrives last. Evidence may therefore be
 * recorded while the result is still `result_pending`; the slot stays held. A
 * job that never submitted (`pre_submission_rejected`, no intent) also becomes
 * `failed` here, which completes the release. An expired lease or deadline, a
 * missing heartbeat or an unknown submission never frees the slot.
 */
export async function recordExecutionEvidence(
  deps: Pick<JobsDeps, "pool">,
  input: { jobId: string; evidence: ExecutionEvidence; recordedBy: string },
): Promise<{ recorded: true; slotReleased: boolean }> {
  const jobId = uuid(input.jobId, "jobId");
  const by = pattern(input.recordedBy, OWNER, "recordedBy");
  const ev = input.evidence;
  const ref =
    ev.kind === "pre_submission_rejected"
      ? null
      : pattern(ev.executionRef, REF, "executionRef");
  return run(deps.pool, async (tx) => {
    const { rows } = await executeSql<{
      state: string;
      recipe: boolean;
      recipe_parallel: boolean;
    }>(
      tx,
      "SELECT state, recipe IS NOT NULL AS recipe, recipe_parallel FROM jobs WHERE id = $1 FOR UPDATE",
      [jobId],
    );
    if (!rows[0]) throw new TransportError("not_found", "Job not found");
    if (!rows[0].recipe && ev.kind === "provider_call_terminal") {
      const { rows: prior } = await executeSql<{
        kind: string;
        execution_ref: string | null;
      }>(
        tx,
        "SELECT kind, execution_ref FROM job_execution_evidence WHERE job_id = $1",
        [jobId],
      );
      if (prior[0]) {
        if (prior[0].kind !== ev.kind || prior[0].execution_ref !== ref)
          throw conflict("A different termination proof is already recorded");
        const held = await executeSql(
          tx,
          "SELECT 1 FROM dispatch_admission WHERE slot = 1 AND job_id = $1",
          [jobId],
        );
        return { recorded: true, slotReleased: held.rowCount === 0 } as const;
      }
    }
    // SA-88 recipe job: the proof first names the exact call of one stage
    // (job_stage_evidence). It is also the job's terminal evidence only when
    // that stage is the latest issued and no later stage can still run (the
    // sealing hand_pose stage, or a job that can no longer continue).
    if (rows[0].recipe && ev.kind !== "pre_submission_rejected") {
      const stage = (
        await executeSql<{ stage: string }>(
          tx,
          "SELECT job_stage_record_evidence($1, $2, $3, $4::jsonb, $5) AS stage",
          [jobId, ev.kind, ref, JSON.stringify(ev.detail ?? {}), by],
        )
      ).rows[0]!.stage;
      if (rows[0].recipe_parallel) {
        // A hand-pose call may finish before caption launches. While the job
        // can run, only the seal transaction can publish job-level evidence.
        if (
          !["submitting", "submit_unknown", "running"].includes(rows[0].state)
        )
          await promoteRecipeEvidence(tx, jobId, by);
        const held = await executeSql(
          tx,
          "SELECT 1 FROM dispatch_admission WHERE slot = 1 AND job_id = $1",
          [jobId],
        );
        return { recorded: true, slotReleased: held.rowCount === 0 };
      }
      const latest = (
        await executeSql<{ stage: string }>(
          tx,
          `SELECT stage FROM job_stage_claims WHERE job_id = $1
           ORDER BY job_stage_ord(stage) DESC LIMIT 1`,
          [jobId],
        )
      ).rows[0]?.stage;
      const final =
        stage === latest &&
        (stage === "hand_pose" ||
          !["submitting", "submit_unknown", "running"].includes(rows[0].state));
      const already = await executeSql(
        tx,
        "SELECT 1 FROM job_execution_evidence WHERE job_id = $1",
        [jobId],
      );
      if (!final || already.rows[0]) {
        const held = await executeSql(
          tx,
          "SELECT 1 FROM dispatch_admission WHERE slot = 1 AND job_id = $1",
          [jobId],
        );
        return { recorded: true, slotReleased: held.rowCount === 0 } as const;
      }
    }
    await executeSql(
      tx,
      `INSERT INTO job_execution_evidence (job_id, kind, execution_ref, detail, recorded_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [jobId, ev.kind, ref, JSON.stringify(ev.detail ?? {}), by],
    );
    if (
      ev.kind === "pre_submission_rejected" &&
      ["submitting", "submit_unknown"].includes(rows[0].state)
    )
      await executeSql(
        tx,
        `UPDATE jobs SET state = 'failed', error_code = 'never_submitted', finished_at = now()
         WHERE id = $1`,
        [jobId],
      );
    const held = await executeSql(
      tx,
      "SELECT 1 FROM dispatch_admission WHERE slot = 1 AND job_id = $1",
      [jobId],
    );
    return { recorded: true, slotReleased: held.rowCount === 0 } as const;
  });
}

// ---------------------------------------------------------------- worker claim

type InputRow = {
  id: string;
  role: string;
  size_bytes: string;
  sha256: string;
  object_key: string;
};

async function sourceInputs(q: Pick<Tx, "query">, recordingId: string) {
  const { rows } = await executeSql<InputRow>(
    q,
    `SELECT id, role, size_bytes::text, sha256, object_key FROM files
     WHERE recording_id = $1 AND purpose = 'source' AND state IN ('completed', 'verified')
     ORDER BY id`,
    [recordingId],
  );
  return rows;
}

async function signedInputs(
  deps: Pick<JobsDeps, "config" | "presignRead">,
  rows: InputRow[],
  executionDeadline: Date,
  now: Date,
) {
  const horizonMs = Math.min(
    deps.config.readUrlSeconds * 1000,
    executionDeadline.getTime() - now.getTime(),
  );
  if (horizonMs < 1000) throw forbidden("Job deadline has passed");
  const expires = new Date(now.getTime() + horizonMs);
  return Promise.all(
    rows.map(async (f) => ({
      fileId: f.id,
      role: f.role,
      sizeBytes: f.size_bytes,
      sha256: f.sha256,
      readUrl: await deps.presignRead(
        f.object_key,
        Math.floor(horizonMs / 1000),
      ),
      expiresAt: iso(expires),
    })),
  );
}

export type ClaimGrant = Record<string, unknown>;

/**
 * The only way to obtain a running job and signed source URLs. The caller has
 * already authenticated the private bootstrap capability for `job:claim`.
 * One transaction rechecks everything live and wins or fails atomically:
 * awaiting-claim state inside the start deadline, unexpired absolute deadline,
 * the slot, the recording's current pointer, owner role and processing
 * permission, the configured backend and (if the controller already recorded
 * one) the exact execution ID. Nonce, execution ID and capability hash are
 * written once, so a duplicate, replayed or mismatched physical worker fails
 * BEFORE any source URL is signed or database input is read. URLs are signed
 * offline inside the winning transaction; a grant that cannot be built rolls
 * the claim back.
 */
export async function claimWorker(
  deps: JobsDeps,
  input: {
    jobId: string;
    bootstrapToken: string;
    invocationNonce: string;
    executor: ExecutorRef;
  },
): Promise<ClaimGrant> {
  const jobId = uuid(input.jobId, "jobId");
  const nonce = pattern(input.invocationNonce, NONCE, "invocationNonce");
  const executor = parseExecutor(input.executor);
  const ref = executorRefId(executor);
  const bootstrapHash = hashServiceToken(input.bootstrapToken);
  const capability = `sa_svc_${randomBytes(32).toString("base64url")}`;
  return run(deps.pool, async (tx) => {
    const pre = await executeSql<{ recording_id: string }>(
      tx,
      "SELECT recording_id FROM jobs WHERE id = $1",
      [jobId],
    );
    if (!pre.rows[0]) throw forbidden();
    const recordingId = pre.rows[0].recording_id;
    // Lock order: recording, then job.
    await executeSql(tx, "SELECT 1 FROM recordings WHERE id = $1 FOR UPDATE", [
      recordingId,
    ]);
    const locked = await executeSql<{
      state: string;
      claimed_at: Date | null;
      invocation_nonce: string | null;
      execution_call_id: string | null;
      execution_backend: string;
      bootstrap_token_sha256: string | null;
      start_deadline: Date | null;
      execution_deadline: Date;
      source_manifest_sha256: string;
      graph_job: boolean;
      now: Date;
    }>(
      tx,
      `SELECT state, claimed_at, invocation_nonce, execution_call_id, execution_backend,
         bootstrap_token_sha256, start_deadline, execution_deadline, source_manifest_sha256, now() AS now,
         EXISTS (SELECT 1 FROM job_recipe_graphs g WHERE g.job_id = jobs.id) AS graph_job
       FROM jobs WHERE id = $1 FOR UPDATE`,
      [jobId],
    );
    const job = locked.rows[0]!;
    if (
      job.graph_job ||
      job.bootstrap_token_sha256 !== bootstrapHash ||
      !["submitting", "submit_unknown"].includes(job.state) ||
      job.claimed_at !== null ||
      job.invocation_nonce !== null
    )
      throw conflict("Job cannot be claimed");
    if (
      !job.start_deadline ||
      job.start_deadline <= job.now ||
      job.execution_deadline <= job.now
    )
      throw forbidden("Claim deadline has passed");
    if (job.execution_backend !== executor.kind)
      throw conflict("Executor backend does not match the job");
    if (job.execution_call_id !== null && job.execution_call_id !== ref)
      throw conflict("Execution does not match the submitted execution");
    const gate = await executeSql<{ ok: boolean }>(
      tx,
      `SELECT job_is_current($1) AND r.status IN ('uploaded', 'processing')
         AND EXISTS (SELECT 1 FROM dispatch_admission a WHERE a.slot = 1 AND a.job_id = $1)
         AND catalog_has_role(r.owner_user_id, 'collector')
         AND EXISTS (SELECT 1 FROM recording_registrations g
           WHERE g.recording_id = r.id AND g.owner_user_id = r.owner_user_id
             AND ingest_permission_ok(g.ingest_permission_id, g.owner_user_id, true)) AS ok
       FROM recordings r WHERE r.id = $2`,
      [jobId, recordingId],
    );
    if (!gate.rows[0]?.ok) throw forbidden("Job is not current");
    await executeSql(
      tx,
      `UPDATE jobs SET state = 'running', claimed_at = now(), invocation_nonce = $2,
         execution_call_id = COALESCE(execution_call_id, $3), capability_token_sha256 = $4,
         last_heartbeat_at = now()
       WHERE id = $1`,
      [jobId, nonce, ref, hashServiceToken(capability)],
    );
    await executeSql(
      tx,
      "UPDATE recordings SET status = 'processing' WHERE id = $1",
      [recordingId],
    );
    // Past this point we won the physical claim; only now are inputs read.
    const cfg = await executeSql<{
      code_revision: string;
      image_spec_sha256: string;
      model_sha256: string;
      config_sha256: string;
      max_output_files: number;
      max_output_bytes: string;
      max_control_document_bytes: number;
    }>(
      tx,
      `SELECT code_revision, image_spec_sha256, model_sha256, config_sha256, max_output_files,
         max_output_bytes::text, max_control_document_bytes FROM job_inputs WHERE job_id = $1`,
      [jobId],
    );
    const c = cfg.rows[0];
    if (!c) throw conflict("Job has no persisted inputs");
    const files = await sourceInputs(tx, recordingId);
    const grant = {
      schemaVersion: 1,
      jobId,
      invocationNonce: nonce,
      kind: "process_recording",
      startDeadline: iso(job.start_deadline),
      executionDeadline: iso(job.execution_deadline),
      digests: {
        sourceManifestSha256: job.source_manifest_sha256 as Sha256Hex,
        codeRevision: c.code_revision,
        imageSpecSha256: c.image_spec_sha256,
        modelSha256: c.model_sha256,
        configSha256: c.config_sha256,
      },
      limits: {
        maxOutputFiles: c.max_output_files,
        maxOutputBytes: c.max_output_bytes,
        maxControlDocumentBytes: c.max_control_document_bytes,
      },
      inputs: await signedInputs(deps, files, job.execution_deadline, job.now),
      capability: { token: capability, expiresAt: iso(job.execution_deadline) },
    };
    const valid = validateValue("jobs.claim-grant.v1", grant);
    if (!valid.valid)
      throw new TransportError(
        "conflict",
        `claim grant invalid: ${valid.code}`,
      );
    return grant;
  });
}

export type HeartbeatBody = {
  phase: string;
  processedFrames?: string | undefined;
  totalFrames?: string | null | undefined;
};

/** Progress only: never extends any deadline; stale/cancelled workers fail. */
export async function recordHeartbeat(
  deps: Pick<JobsDeps, "pool">,
  input: { jobId: string; invocationNonce: string } & HeartbeatBody,
): Promise<{ accepted: true; executionDeadline: Date }> {
  const jobId = uuid(input.jobId, "jobId");
  const nonce = pattern(input.invocationNonce, NONCE, "invocationNonce");
  const { rows } = await executeSql<{ execution_deadline: Date }>(
    deps.pool,
    `UPDATE jobs j SET last_heartbeat_at = now(), heartbeat_phase = $3,
       processed_frames = $4::bigint, total_frames = $5::bigint
     WHERE j.id = $1 AND j.id IN (SELECT c.id FROM (${JOB_CURRENT_SQL}) c)
     RETURNING j.execution_deadline`,
    [
      jobId,
      nonce,
      input.phase,
      input.processedFrames ?? null,
      input.totalFrames ?? null,
    ],
  );
  if (!rows[0]) throw forbidden("Job is not current");
  return { accepted: true, executionDeadline: rows[0].execution_deadline };
}

/** Fresh signed read URL for one sealed source file of the current job. */
export async function refreshInputReadUrl(
  deps: JobsDeps,
  input: { jobId: string; fileId: string },
): Promise<{ fileId: string; readUrl: string; expiresAt: string }> {
  const jobId = uuid(input.jobId, "jobId");
  const fileId = uuid(input.fileId, "fileId");
  const current = await assertJobCurrent(deps.pool, jobId);
  const { rows } = await executeSql<InputRow>(
    deps.pool,
    `SELECT id, role, size_bytes::text, sha256, object_key FROM files
     WHERE id = $1 AND recording_id = $2 AND purpose = 'source' AND state IN ('completed', 'verified')`,
    [fileId, current.recordingId],
  );
  if (!rows[0]) throw new TransportError("not_found", "Input not found");
  const [signed] = await signedInputs(
    deps,
    rows,
    current.executionDeadline,
    new Date(),
  );
  return { fileId, readUrl: signed!.readUrl, expiresAt: signed!.expiresAt };
}

/**
 * The admitted, secret-free task input (jobs.task-input.v2) of the current
 * claimed job, read from the immutable admission evidence. A worker needs the
 * recording identity, profile revision and the admitted capture profile (with
 * the simulation marker for simulated captures) to bind its result to them; the
 * frozen claim grant deliberately carries none of these.
 */
export async function readTaskInput(
  deps: Pick<JobsDeps, "pool">,
  input: { jobId: string },
): Promise<Record<string, unknown>> {
  const jobId = uuid(input.jobId, "jobId");
  await assertJobCurrent(deps.pool, jobId);
  const [row] = await drizzle(deps.pool)
    .select({ taskInput: jobInputs.taskInput })
    .from(jobInputs)
    .where(eq(jobInputs.jobId, jobId))
    .catch(rethrowQueryError);
  if (!row) throw new TransportError("not_found", "Job not found");
  return row.taskInput;
}

// ---------------------------------------------------------------------- status

export async function getJobStatus(
  deps: Pick<JobsDeps, "pool">,
  jobId: string,
): Promise<Record<string, unknown>> {
  uuid(jobId, "jobId");
  const clipKinds = ["clip_plan", "clip_pipeline"] as const;
  const [j] = await drizzle(deps.pool)
    .select({
      id: jobs.id,
      kind: jobs.kind,
      recordingId: jobs.recordingId,
      state: jobs.state,
      previousJobId: jobs.previousJobId,
      createdAt: jobs.createdAt,
      updatedAt: jobs.updatedAt,
      executionBackend: jobs.executionBackend,
      executionCallId: jobs.executionCallId,
      startDeadline: jobs.startDeadline,
      executionDeadline: jobs.executionDeadline,
      codeRevision: jobInputs.codeRevision,
    })
    .from(jobs)
    .leftJoin(
      jobInputs,
      and(eq(jobInputs.jobId, jobs.id), inArray(jobs.kind, clipKinds)),
    )
    .where(
      and(
        eq(jobs.id, jobId),
        inArray(jobs.kind, ["process_recording", ...clipKinds]),
      ),
    )
    .catch(rethrowQueryError);
  if (!j) throw new TransportError("not_found", "Job not found");
  const status = {
    jobId: j.id,
    kind: j.kind,
    targetId: j.recordingId,
    state: j.state,
    previousJobId: j.previousJobId,
    createdAt: iso(j.createdAt),
    updatedAt: iso(j.updatedAt),
    // SA-42: the recorded identity only (set by the controller or the winning worker claim).
    // It lets a controller on another instance ADOPT a known call; it never authorizes a spawn.
    executionBackend: j.executionBackend,
    ...(j.codeRevision === null ? {} : { codeRevision: j.codeRevision }),
    executionRef: j.executionCallId,
    startDeadline: j.startDeadline ? iso(j.startDeadline) : null,
    executionDeadline: j.executionDeadline ? iso(j.executionDeadline) : null,
  };
  const valid = validateValue("jobs.job-status.v3", status);
  if (!valid.valid) throw new Error(`job status invalid: ${valid.code}`);
  return status;
}
