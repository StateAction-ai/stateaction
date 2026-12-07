import { executeSql } from "../database.js";
import { drizzle } from "drizzle-orm/node-postgres";
import { desc, eq } from "drizzle-orm";
import { clipResultSelections } from "../db/schema/review.js";
import { inTransaction, type Queryable } from "../catalog/catalog.js";
import { CatalogError } from "../catalog/errors.js";
import { lockStaffReview } from "./review-result.js";

export async function selectReviewClipResult(
  pool: Queryable,
  input: {
    viewerUserId: string;
    clipId: string;
    jobId: string;
    expectedSelectionSeq: number;
    reason: string;
  },
) {
  const reason = input.reason.trim();
  if (!reason)
    throw new CatalogError("invalid_request", "A reason is required");

  return inTransaction(pool, async (tx) => {
    await lockStaffReview(tx, input.viewerUserId, input.clipId);
    const db = drizzle(tx);
    const [current] = await db
      .select({
        jobId: clipResultSelections.jobId,
        seq: clipResultSelections.seq,
      })
      .from(clipResultSelections)
      .where(eq(clipResultSelections.clipId, input.clipId))
      .orderBy(desc(clipResultSelections.seq))
      .limit(1);
    const currentSeq = current?.seq ?? 0;
    if (currentSeq !== input.expectedSelectionSeq)
      throw new CatalogError("conflict", "The selected clip result changed");
    if (current?.jobId === input.jobId)
      return { jobId: input.jobId, selectionRevision: currentSeq };
    const {
      rows: [target],
    } = await executeSql<{ recording_id: string; legacy: boolean }>(
      tx,
      `SELECT j.recording_id, p.plan_job_id IS NULL AND j.kind IN ('process_recording', 'cached_import') AS legacy
       FROM jobs j JOIN review_clips c ON c.id = j.clip_id
       JOIN clip_plans p ON p.recording_id = c.recording_id AND p.version = c.plan_version
       JOIN recordings r ON r.id = j.recording_id AND r.deleted_at IS NULL
       WHERE j.clip_id = $1 AND j.id = $2 AND j.state = 'succeeded'
         AND j.result_manifest_sha256 IS NOT NULL`,
      [input.clipId, input.jobId],
    );
    if (!target)
      throw new CatalogError(
        "not_found",
        "An accepted result was not found for this clip",
      );
    if (target.legacy) {
      await executeSql(
        tx,
        `INSERT INTO recording_result_selections (recording_id, seq, job_id, selected_by, reason, kind)
         SELECT $1, coalesce(max(seq), 0) + 1, $2, $3, $4, 'manual'
         FROM recording_result_selections WHERE recording_id = $1`,
        [target.recording_id, input.jobId, input.viewerUserId, reason],
      );
    } else {
      await db.insert(clipResultSelections).values({
        clipId: input.clipId,
        seq: currentSeq + 1,
        jobId: input.jobId,
        selectedBy: input.viewerUserId,
        reason,
        kind: "manual",
      });
    }
    return { jobId: input.jobId, selectionRevision: currentSeq + 1 };
  });
}
