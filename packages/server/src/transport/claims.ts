import type pg from "pg";
import { executeSql } from "../database.js";
import type { FileRow } from "./authority.js";

/** Initialization and recovery contend for the same lease on the file. */
export async function claimTransport(
  pool: pg.Pool,
  file: Pick<FileRow, "id" | "transport_epoch">,
  token: string,
  lease: number,
): Promise<boolean> {
  const claimed = await executeSql(
    pool,
    `INSERT INTO file_transport_claims (file_id, transport_epoch, claim_token, expires_at)
     VALUES ($1, $2, $3, now() + ($4 || ' milliseconds')::interval)
     ON CONFLICT (file_id) DO UPDATE
       SET transport_epoch = EXCLUDED.transport_epoch, claim_token = EXCLUDED.claim_token,
           expires_at = EXCLUDED.expires_at
       WHERE file_transport_claims.expires_at < now()
          OR file_transport_claims.transport_epoch <> EXCLUDED.transport_epoch
     RETURNING claim_token`,
    [file.id, file.transport_epoch, token, String(lease)],
  );
  return Boolean(claimed.rowCount);
}

export async function releaseTransportClaim(
  pool: pg.Pool,
  fileId: string,
  token: string,
): Promise<void> {
  await executeSql(
    pool,
    "DELETE FROM file_transport_claims WHERE file_id = $1 AND claim_token = $2",
    [fileId, token],
  );
}
