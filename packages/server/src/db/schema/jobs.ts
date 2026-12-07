import type { RecipeV1, StageReceipt } from "@stateaction/contracts";
import {
  bigint,
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  pgView,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { sha256Hex } from "./types.js";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey(),
  kind: text("kind", {
    enum: ["process_recording", "cached_import", "clip_plan", "clip_pipeline"],
  }).notNull(),
  recordingId: uuid("recording_id").notNull(),
  previousJobId: uuid("previous_job_id"),
  sourceManifestSha256: sha256Hex("source_manifest_sha256").notNull(),
  profileRevision: text("profile_revision").notNull(),
  state: text("state", {
    enum: [
      "queued",
      "submitting",
      "submit_unknown",
      "running",
      "result_pending",
      "succeeded",
      "failed",
      "cancel_requested",
      "cancelled",
      "needs_attention",
    ],
  })
    .notNull()
    .default("queued"),
  controllerLeaseOwner: text("controller_lease_owner"),
  controllerLeaseExpiresAt: time("controller_lease_expires_at"),
  workflowRunRef: text("workflow_run_ref"),
  submissionIntentAt: time("submission_intent_at"),
  executionCallId: text("execution_call_id"),
  invocationNonce: text("invocation_nonce"),
  capabilityTokenSha256: sha256Hex("capability_token_sha256"),
  startDeadline: time("start_deadline"),
  executionDeadline: time("execution_deadline"),
  resultManifestFileId: uuid("result_manifest_file_id"),
  resultManifestSha256: sha256Hex("result_manifest_sha256"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
  finishedAt: time("finished_at"),
  executionBackend: text("execution_backend", { enum: ["local", "modal"] }),
  admittedAt: time("admitted_at"),
  dispatchKey: text("dispatch_key"),
  submissionIntentOwner: text("submission_intent_owner"),
  bootstrapTokenSha256: sha256Hex("bootstrap_token_sha256"),
  claimedAt: time("claimed_at"),
  lastHeartbeatAt: time("last_heartbeat_at"),
  heartbeatPhase: text("heartbeat_phase"),
  processedFrames: bigint("processed_frames", { mode: "bigint" }),
  totalFrames: bigint("total_frames", { mode: "bigint" }),
  unknownAt: time("unknown_at"),
  recipe: jsonb("recipe").$type<RecipeV1>(),
  recipeSha256: sha256Hex("recipe_sha256"),
  segmentCount: integer("segment_count"),
  failedWindowCount: integer("failed_window_count"),
  captionCount: integer("caption_count"),
  captionFailedCount: integer("caption_failed_count"),
  recipeParallel: boolean("recipe_parallel").notNull().default(false),
  derivedFromJobId: uuid("derived_from_job_id"),
  clipId: uuid("clip_id"),
});

export const jobInputs = pgTable("job_inputs", {
  jobId: uuid("job_id").primaryKey(),
  sourceManifestSha256: sha256Hex("source_manifest_sha256").notNull(),
  profileRevision: text("profile_revision").notNull(),
  executionBackend: text("execution_backend", {
    enum: ["local", "modal"],
  }).notNull(),
  codeRevision: text("code_revision").notNull(),
  imageSpecSha256: sha256Hex("image_spec_sha256").notNull(),
  modelSha256: sha256Hex("model_sha256").notNull(),
  configSha256: sha256Hex("config_sha256").notNull(),
  maxOutputFiles: integer("max_output_files").notNull(),
  maxOutputBytes: bigint("max_output_bytes", { mode: "bigint" }).notNull(),
  maxControlDocumentBytes: integer("max_control_document_bytes").notNull(),
  taskInput: jsonb("task_input").$type<Record<string, unknown>>().notNull(),
  taskInputSha256: sha256Hex("task_input_sha256").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
});

export const jobStageRuns = pgTable(
  "job_stage_runs",
  {
    jobId: uuid("job_id").notNull(),
    stage: text("stage", {
      enum: ["segment", "caption", "hand_pose"],
    }).notNull(),
    state: text("state", {
      enum: [
        "pending",
        "submitting",
        "submit_unknown",
        "running",
        "succeeded",
        "failed",
        "cancelled",
        "not_run",
      ],
    }).notNull(),
    module: text("module").notNull(),
    callId: text("call_id"),
    requestedGpu: text("requested_gpu").notNull(),
    observedGpu: text("observed_gpu"),
    errorCode: text("error_code"),
    unknownReason: text("unknown_reason"),
    counts: jsonb("counts")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    receipt: jsonb("receipt").$type<StageReceipt>(),
    receiptSha256: sha256Hex("receipt_sha256"),
    costEstimateUsd: numeric("cost_estimate_usd", { precision: 8, scale: 2 }),
    startedAt: time("started_at"),
    finishedAt: time("finished_at"),
    submittedAt: time("submitted_at"),
    runningAt: time("running_at"),
    terminalAt: time("terminal_at"),
    recordedBy: text("recorded_by").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.jobId, table.stage] })],
);

export const recordingResultSelections = pgTable(
  "recording_result_selections",
  {
    recordingId: uuid("recording_id").notNull(),
    seq: integer("seq").notNull(),
    jobId: uuid("job_id").notNull(),
    selectedBy: text("selected_by"),
    reason: text("reason").notNull(),
    kind: text("kind", { enum: ["auto", "manual"] }).notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.recordingId, table.seq] })],
);

export const jobRecipeNodeReadStatus = pgView("job_recipe_node_read_status", {
  jobId: uuid("job_id").notNull(),
  nodeId: text("node_id").notNull(),
  state: text("state").notNull(),
}).existing();
