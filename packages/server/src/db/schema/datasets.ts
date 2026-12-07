import {
  boolean,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sha256Hex } from "./types.js";

export const datasets = pgTable("datasets", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  revision: integer("revision").notNull().default(1),
  createdBy: text("created_by").notNull(),
  updatedBy: text("updated_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const datasetClips = pgTable(
  "dataset_clips",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id),
    clipId: uuid("clip_id").notNull(),
    addedBy: text("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.datasetId, table.clipId] })],
);

export const datasetReviewClips = pgTable(
  "dataset_review_clips",
  {
    datasetId: uuid("dataset_id").notNull(),
    clipId: uuid("clip_id").notNull(),
    jobId: uuid("job_id").notNull(),
    resultManifestSha256: sha256Hex("result_manifest_sha256").notNull(),
    selectionRevision: integer("selection_revision").notNull(),
    addedBy: text("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.datasetId, table.clipId, table.selectionRevision],
    }),
  ],
);

export const datasetSharingPermissions = pgTable(
  "dataset_sharing_permissions",
  {
    id: uuid("id").primaryKey(),
    permissionRef: text("permission_ref").notNull(),
    datasetId: uuid("dataset_id").notNull(),
    recipientUserId: text("recipient_user_id").notNull(),
    coversExternalInspection: boolean("covers_external_inspection").notNull(),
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
  },
);

export const datasetSharingClearances = pgTable(
  "dataset_sharing_clearances",
  {
    permissionId: uuid("permission_id").notNull(),
    clipId: uuid("clip_id").notNull(),
    clearedBy: text("cleared_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.permissionId, table.clipId] })],
);

export const datasetReviewClipClearances = pgTable(
  "dataset_review_clip_clearances",
  {
    permissionId: uuid("permission_id").notNull(),
    clipId: uuid("clip_id").notNull(),
    jobId: uuid("job_id").notNull(),
    resultManifestSha256: sha256Hex("result_manifest_sha256").notNull(),
    selectionRevision: integer("selection_revision").notNull(),
    clearedBy: text("cleared_by").notNull(),
    clearedAt: timestamp("cleared_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.permissionId,
        table.clipId,
        table.jobId,
        table.resultManifestSha256,
        table.selectionRevision,
      ],
    }),
  ],
);

export const datasetAccess = pgTable(
  "dataset_access",
  {
    datasetId: uuid("dataset_id").notNull(),
    userId: text("user_id").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    grantedBy: text("granted_by").notNull(),
    permissionEvidenceRef: text("permission_evidence_ref").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    sharingPermissionId: uuid("sharing_permission_id"),
  },
  (table) => [primaryKey({ columns: [table.datasetId, table.userId] })],
);
