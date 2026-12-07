import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Recording, SimulationProvenance } from "@stateaction/contracts";

import { sha256Hex } from "./types.js";

export const recordings = pgTable("recordings", {
  id: uuid("id").primaryKey(),
  ownerUserId: text("owner_user_id").notNull(),
  clientRecordingId: uuid("client_recording_id").notNull(),
  captureFormat: text("capture_format").notNull(),
  rgbProfile: text("rgb_profile").notNull(),
  startedAt: timestamp("started_at", {
    withTimezone: true,
    mode: "string",
  }).notNull(),
  device: jsonb("device").notNull(),
  status: text("status")
    .$type<Recording["status"]>()
    .notNull()
    .default("registered"),
  sourceManifestFileId: uuid("source_manifest_file_id"),
  sourceManifestSha256: sha256Hex("source_manifest_sha256"),
  currentJobId: uuid("current_job_id"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  simulation: jsonb("simulation").$type<SimulationProvenance>(),
  importedFromCache: boolean("imported_from_cache").notNull().default(false),
});

export const ingestPermissions = pgTable("ingest_permissions", {
  id: uuid("id").primaryKey(),
  permissionRef: text("permission_ref").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  pilotScope: text("pilot_scope").notNull(),
  coversCapture: boolean("covers_capture").notNull(),
  coversProcessing: boolean("covers_processing").notNull(),
  evidenceRef: text("evidence_ref").notNull(),
  recordedBy: text("recorded_by").notNull(),
  status: text("status", { enum: ["active", "revoked"] })
    .notNull()
    .default("active"),
  revokedBy: text("revoked_by"),
  revocationReason: text("revocation_reason"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const recordingRegistrations = pgTable("recording_registrations", {
  recordingId: uuid("recording_id").primaryKey(),
  ownerUserId: text("owner_user_id").notNull(),
  requestSha256: sha256Hex("request_sha256").notNull(),
  ingestPermissionId: uuid("ingest_permission_id").notNull(),
  permissionRef: text("permission_ref").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const recordingSeals = pgTable("recording_seals", {
  recordingId: uuid("recording_id").primaryKey(),
  requestSha256: sha256Hex("request_sha256").notNull(),
  sourceManifestSha256: sha256Hex("source_manifest_sha256").notNull(),
  inventory: jsonb("inventory").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const recordingAdmissions = pgTable("recording_admissions", {
  recordingId: uuid("recording_id").primaryKey(),
  sourceManifestSha256: sha256Hex("source_manifest_sha256").notNull(),
  outcome: text("outcome", { enum: ["admitted", "rejected"] }).notNull(),
  rejectionCode: text("rejection_code"),
  jobId: uuid("job_id"),
  ingestPermissionId: uuid("ingest_permission_id"),
  permissionRef: text("permission_ref"),
  captureFormat: text("capture_format"),
  rgbProfile: text("rgb_profile"),
  captureConfigSha256: sha256Hex("capture_config_sha256"),
  closeStatus: text("close_status"),
  clockDomains: jsonb("clock_domains"),
  declaredFiles: jsonb("declared_files"),
  calibrationFileIds: uuid("calibration_file_ids").array(),
  counts: jsonb("counts"),
  channelCount: integer("channel_count"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  simulation: jsonb("simulation").$type<SimulationProvenance>(),
});

export const recordingCaptureProfiles = pgTable("recording_capture_profiles", {
  recordingId: uuid("recording_id").primaryKey(),
  sourceManifestSha256: sha256Hex("source_manifest_sha256").notNull(),
  state: text("state").notNull(),
  reason: text("reason"),
  code: text("code"),
  captureSourceId: text("capture_source_id"),
  allowedRecipeIds: text("allowed_recipe_ids").array().notNull(),
  recipeId: text("recipe_id"),
  recipeSha256: sha256Hex("recipe_sha256"),
  recipe: jsonb("recipe"),
  selectedBy: text("selected_by"),
  evidence: jsonb("evidence").notNull(),
  matchedAt: timestamp("matched_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const clipPlans = pgTable(
  "clip_plans",
  {
    recordingId: uuid("recording_id").notNull(),
    version: integer("version").notNull(),
    planJobId: uuid("plan_job_id"),
    manifestSha256: sha256Hex("manifest_sha256"),
    originalMp4FileId: uuid("original_mp4_file_id"),
    originalMp4Sha256: sha256Hex("original_mp4_sha256"),
    frameCount: integer("frame_count"),
    plan: jsonb("plan"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.recordingId, table.version] })],
);
