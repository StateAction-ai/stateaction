import {
  bigint,
  boolean,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Recording } from "@stateaction/contracts";
import { sha256Hex } from "./types.js";

export const files = pgTable("files", {
  id: uuid("id").primaryKey(),
  recordingId: uuid("recording_id").notNull(),
  jobId: uuid("job_id"),
  purpose: text("purpose", { enum: ["source", "output"] }).notNull(),
  role: text("role").notNull(),
  required: boolean("required").notNull().default(true),
  clientUploadId: uuid("client_upload_id"),
  requestDigest: sha256Hex("request_digest"),
  sizeBytes: bigint("size_bytes", { mode: "bigint" }).notNull(),
  sha256: sha256Hex("sha256").notNull(),
  observedSizeBytes: bigint("observed_size_bytes", { mode: "bigint" }),
  state: text("state")
    .$type<Recording["files"][number]["state"]>()
    .notNull()
    .default("reserved"),
  transportEpoch: integer("transport_epoch").notNull().default(1),
  objectKey: text("object_key").notNull(),
  providerUploadId: text("provider_upload_id"),
  partSizeBytes: bigint("part_size_bytes", { mode: "bigint" }).notNull(),
  partCount: integer("part_count").notNull(),
  transportExpiresAt: timestamp("transport_expires_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const filePartReceipts = pgTable(
  "file_part_receipts",
  {
    fileId: uuid("file_id").notNull(),
    transportEpoch: integer("transport_epoch").notNull(),
    partNumber: integer("part_number").notNull(),
    etag: text("etag").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "bigint" }).notNull(),
    corroboratedAt: timestamp("corroborated_at", {
      withTimezone: true,
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.fileId, table.transportEpoch, table.partNumber],
    }),
  ],
);

export const fileTransportClaims = pgTable("file_transport_claims", {
  fileId: uuid("file_id").primaryKey(),
  transportEpoch: integer("transport_epoch").notNull(),
  claimToken: uuid("claim_token").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const jobOutputSlots = pgTable(
  "job_output_slots",
  {
    jobId: uuid("job_id").notNull(),
    slot: text("slot").notNull(),
    fileId: uuid("file_id").notNull(),
    requestDigest: sha256Hex("request_digest").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.jobId, table.slot] })],
);
