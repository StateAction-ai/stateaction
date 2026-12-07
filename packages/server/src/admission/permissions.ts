import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { drizzle } from "drizzle-orm/node-postgres";
import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type pg from "pg";
import { inTransaction } from "../catalog/catalog.js";
import { CatalogError } from "../catalog/errors.js";

/**
 * Operator tooling for pilot ingest permission evidence. These writes need the
 * migration-owner credential: the restricted web role can only read
 * ingest_permissions, so no collector or web request can grant itself
 * permission. This is not a policy engine or admin UI.
 */
export type IngestPermission = {
  id: string;
  permissionRef: string;
  ownerUserId: string;
  pilotScope: string;
  coversCapture: boolean;
  coversProcessing: boolean;
  evidenceRef: string;
  recordedBy: string;
  status: "active" | "revoked";
  revokedAt: string | null;
};

const REF = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;

const ingestPermissions = pgTable("ingest_permissions", {
  id: uuid().primaryKey(),
  permissionRef: text("permission_ref").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  pilotScope: text("pilot_scope").notNull(),
  coversCapture: boolean("covers_capture").notNull(),
  coversProcessing: boolean("covers_processing").notNull(),
  evidenceRef: text("evidence_ref").notNull(),
  recordedBy: text("recorded_by").notNull(),
  status: text({ enum: ["active", "revoked"] })
    .notNull()
    .default("active"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedBy: text("revoked_by"),
  revocationReason: text("revocation_reason"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

const permissionColumns = {
  id: ingestPermissions.id,
  permissionRef: ingestPermissions.permissionRef,
  ownerUserId: ingestPermissions.ownerUserId,
  pilotScope: ingestPermissions.pilotScope,
  coversCapture: ingestPermissions.coversCapture,
  coversProcessing: ingestPermissions.coversProcessing,
  evidenceRef: ingestPermissions.evidenceRef,
  recordedBy: ingestPermissions.recordedBy,
  status: ingestPermissions.status,
  revokedAt: ingestPermissions.revokedAt,
};

const toPermission = (
  row: Omit<IngestPermission, "revokedAt"> & { revokedAt: Date | null },
): IngestPermission => ({
  ...row,
  revokedAt: row.revokedAt?.toISOString() ?? null,
});

/** Records active evidence for one collector (one active record per owner). */
export async function recordIngestPermission(
  ownerPool: pg.Pool,
  input: {
    permissionRef: string;
    ownerUserId: string;
    pilotScope: string;
    coversCapture: boolean;
    coversProcessing: boolean;
    evidenceRef: string;
    recordedBy: string;
  },
): Promise<IngestPermission> {
  if (!REF.test(input.permissionRef))
    throw new CatalogError(
      "invalid_request",
      "permissionRef must be a revision label",
    );
  return inTransaction(ownerPool, async (tx) => {
    const [row] = await drizzle(tx)
      .insert(ingestPermissions)
      .values({
        id: randomUUID(),
        permissionRef: input.permissionRef,
        ownerUserId: input.ownerUserId,
        pilotScope: input.pilotScope,
        coversCapture: input.coversCapture,
        coversProcessing: input.coversProcessing,
        evidenceRef: input.evidenceRef,
        recordedBy: input.recordedBy,
      })
      .returning(permissionColumns);
    return toPermission(row!);
  });
}

/**
 * One-way revocation. Waits for (and then blocks) registrations/admissions
 * holding the row FOR SHARE, so each one is ordered entirely before or after.
 */
export async function revokeIngestPermission(
  ownerPool: pg.Pool,
  input: { permissionRef: string; revokedBy: string; reason: string },
): Promise<IngestPermission> {
  return inTransaction(ownerPool, async (tx) => {
    const [row] = await drizzle(tx)
      .update(ingestPermissions)
      .set({
        status: "revoked",
        revokedAt: sql`now()`,
        revokedBy: input.revokedBy,
        revocationReason: input.reason,
      })
      .where(
        and(
          eq(ingestPermissions.permissionRef, input.permissionRef),
          eq(ingestPermissions.status, "active"),
        ),
      )
      .returning(permissionColumns);
    if (!row)
      throw new CatalogError(
        "not_found",
        "No active permission with that reference",
      );
    return toPermission(row);
  });
}

export async function listIngestPermissions(
  pool: pg.Pool,
  ownerUserId: string,
): Promise<IngestPermission[]> {
  const rows = await drizzle(pool)
    .select(permissionColumns)
    .from(ingestPermissions)
    .where(eq(ingestPermissions.ownerUserId, ownerUserId))
    .orderBy(ingestPermissions.createdAt, ingestPermissions.id)
    .catch((error: unknown) => {
      if (error instanceof DrizzleQueryError) throw error.cause;
      throw error;
    });
  return rows.map(toPermission);
}
