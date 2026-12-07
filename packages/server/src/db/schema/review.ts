import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { sha256Hex } from "./types.js";
import type {
  ClipReviewCommandV2,
  ClipReviewReceipt,
} from "../../datasets/review-transaction.js";

export const reviewClips = pgTable("review_clips", {
  id: uuid("id").primaryKey(),
  recordingId: uuid("recording_id").notNull(),
  planVersion: integer("plan_version").notNull(),
  ordinal: integer("ordinal").notNull(),
  startOrdinal: integer("start_ordinal"),
  endOrdinal: integer("end_ordinal"),
  firstSourceFrameId: bigint("first_source_frame_id", { mode: "bigint" }),
  lastSourceFrameId: bigint("last_source_frame_id", { mode: "bigint" }),
  startTsNs: bigint("start_ts_ns", { mode: "bigint" }),
  endTsNs: bigint("end_ts_ns", { mode: "bigint" }),
  liveJobId: uuid("live_job_id"),
  selectedJobId: uuid("selected_job_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const clipResultSelections = pgTable(
  "clip_result_selections",
  {
    clipId: uuid("clip_id").notNull(),
    seq: integer("seq").notNull(),
    jobId: uuid("job_id").notNull(),
    selectedBy: text("selected_by"),
    reason: text("reason").notNull(),
    kind: text("kind", { enum: ["auto", "manual"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.clipId, table.seq] })],
);

export const reviewClipDecisions = pgTable("review_clip_decisions", {
  id: uuid("id").primaryKey(),
  clipId: uuid("clip_id").notNull(),
  jobId: uuid("job_id").notNull(),
  resultManifestSha256: sha256Hex("result_manifest_sha256").notNull(),
  selectionRevision: integer("selection_revision").notNull(),
  revision: integer("revision").notNull(),
  reviewerUserId: text("reviewer_user_id").notNull(),
  decision: text("decision", {
    enum: ["approved", "rejected", "reopened"],
  }).notNull(),
  taskLabel: text("task_label"),
  notes: text("notes"),
  datasetSelection: jsonb("dataset_selection"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const segmentMarks = pgTable("segment_marks", {
  id: uuid("id").primaryKey(),
  jobId: uuid("job_id").notNull(),
  segmentsSha256: sha256Hex("segments_sha256").notNull(),
  segmentsFileId: uuid("segments_file_id").notNull(),
  segmentId: uuid("segment_id").notNull(),
  revision: integer("revision").notNull(),
  reviewerUserId: text("reviewer_user_id").notNull(),
  verdict: text("verdict", { enum: ["good", "issue"] }).notNull(),
  issueType: text("issue_type", { enum: ["boundary", "caption", "hand_pose"] }),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const captionCorrections = pgTable("caption_corrections", {
  id: uuid("id").primaryKey(),
  clipId: uuid("clip_id").notNull(),
  jobId: uuid("job_id").notNull(),
  resultManifestSha256: sha256Hex("result_manifest_sha256").notNull(),
  selectionRevision: integer("selection_revision").notNull(),
  segmentsSha256: sha256Hex("segments_sha256").notNull(),
  segmentId: uuid("segment_id").notNull(),
  revision: integer("revision").notNull(),
  text: text("text"),
  notNeeded: boolean("not_needed").notNull(),
  reviewerUserId: text("reviewer_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  undoRevision: integer("undo_revision"),
  markId: uuid("mark_id").notNull(),
});

export const reviewClipCommands = pgTable("review_clip_commands", {
  id: uuid("id").primaryKey(),
  clipId: uuid("clip_id").notNull(),
  actorUserId: text("actor_user_id").notNull(),
  request: jsonb("request").$type<ClipReviewCommandV2>().notNull(),
  response: jsonb("response").$type<ClipReviewReceipt>().notNull(),
  replacedAssignments: jsonb("replaced_assignments")
    .notNull()
    .default(sql`'[]'::jsonb`),
});

export const reviewClipVideoBackfills = pgTable("review_clip_video_backfills", {
  jobId: uuid("job_id").primaryKey(),
  clipId: uuid("clip_id").notNull(),
  resultManifestSha256: sha256Hex("result_manifest_sha256").notNull(),
  clipPlanSha256: sha256Hex("clip_plan_sha256").notNull(),
  sourceSha256: sha256Hex("source_sha256").notNull(),
  sha256: sha256Hex("sha256").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  objectKey: text("object_key").generatedAlwaysAs(
    sql`'review-clip-video/' || job_id::text || '/' || sha256::text || '.mp4'`,
  ),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const clips = pgTable("clips", {
  id: uuid("id").primaryKey(),
  jobId: uuid("job_id").notNull(),
  recordingId: uuid("recording_id").notNull(),
  ordinal: integer("ordinal").notNull(),
  title: text("title").notNull(),
  sourceStartNs: bigint("source_start_ns", { mode: "bigint" }).notNull(),
  sourceEndNs: bigint("source_end_ns", { mode: "bigint" }).notNull(),
  durationNs: bigint("duration_ns", { mode: "bigint" }).notNull(),
  clockDomain: text("clock_domain").notNull(),
  rasterWidth: integer("raster_width").notNull(),
  rasterHeight: integer("raster_height").notNull(),
  frameCount: integer("frame_count").notNull(),
  rgbMp4FileId: uuid("rgb_mp4_file_id").notNull(),
  handArraysFileId: uuid("hand_arrays_file_id").notNull(),
  handObservationsFileId: uuid("hand_observations_file_id").notNull(),
  frameMapFileId: uuid("frame_map_file_id").notNull(),
  thumbnailFileId: uuid("thumbnail_file_id").notNull(),
  viewerRrdFileId: uuid("viewer_rrd_file_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const reviews = pgTable("reviews", {
  id: uuid("id").primaryKey(),
  clipId: uuid("clip_id").notNull(),
  jobId: uuid("job_id").notNull(),
  resultManifestSha256: sha256Hex("result_manifest_sha256").notNull(),
  revision: integer("revision").notNull(),
  reviewerUserId: text("reviewer_user_id").notNull(),
  decision: text("decision", { enum: ["approved", "rejected"] }).notNull(),
  taskLabel: text("task_label"),
  notes: text("notes"),
  datasetSelection: jsonb("dataset_selection"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
