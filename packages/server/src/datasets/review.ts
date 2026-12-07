import { executeSql } from "../database.js";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, max } from "drizzle-orm";
import { reviewClipDecisions } from "../db/schema/review.js";
import {
  appendReview,
  MAX_BATCH,
  requireRole,
  TS,
  uuid,
  type Queryable,
} from "../catalog/catalog.js";
import type {
  ClipQualityCheck,
  ClipReview,
  ClipReviewCommand,
  ClipReviewState,
} from "@stateaction/contracts";
import type { ReviewDecisionV2 } from "./review-transaction.js";
export { commitClipReviewV2 } from "./review-transaction.js";
export type {
  ClipReviewCommandV2,
  ClipReviewReceipt,
} from "./review-transaction.js";
import { hostedDevProfile } from "../hosted-dev.js";
import { CatalogError, toCatalogError } from "../catalog/errors.js";

/**
 * Staff review command and read model (SA-36). The command is a thin wrapper
 * over catalog.appendReview, the single transaction implementation; the read
 * model is one REPEATABLE READ snapshot so decision, memberships and dataset
 * revisions can never disagree. Customers have no route to either.
 */
export const REVIEW_HISTORY_LIMIT = 20;
export const AVAILABLE_DATASET_LIMIT = MAX_BATCH;

export async function commitClipReview(
  pool: Queryable,
  input: {
    clipId: string;
    reviewerUserId: string;
    command: ClipReviewCommand;
    selectionRevision?: number;
  },
): Promise<{ review: ClipReview; replayed: boolean }> {
  const c = input.command;
  const out = await appendReview(
    pool,
    {
      reviewId: c.reviewId,
      clipId: input.clipId,
      jobId: c.jobId,
      resultManifestSha256: c.resultManifestSha256,
      reviewerUserId: input.reviewerUserId,
      expectedRevision: c.expectedReviewRevision,
      decision: c.decision,
      ...(c.taskLabel !== undefined ? { taskLabel: c.taskLabel } : {}),
      ...(c.notes !== undefined ? { notes: c.notes } : {}),
      ...(c.datasetSelection ? { datasetSelection: c.datasetSelection } : {}),
    },
    input.selectionRevision,
  );
  return { review: out.review, replayed: out.replayed };
}

const ts = (column: string) => TS.replace("%s", column);

type QualityCheck = ClipQualityCheck;
const CODE = /^[a-z][a-z0-9_]{0,63}$/;
const STATUSES = ["pass", "warn", "fail", "measured", "not_evaluated"];
/**
 * Allowlist projection of the verified manifest `checks` persisted by SA-28
 * (job_result_candidates.verified_checks). The exporter `message` and any
 * unknown field are dropped; unknown codes/statuses/values are skipped.
 */
export function projectQualityChecks(raw: unknown): QualityChecks {
  if (!Array.isArray(raw) || raw.length === 0)
    return { status: "not_evaluated", checks: [] };
  const checks: QualityCheck[] = [];
  for (const entry of raw.slice(0, 64)) {
    const e = entry as Record<string, unknown> | null;
    if (!e || typeof e.code !== "string" || !CODE.test(e.code)) continue;
    const check: QualityCheck = {
      id: e.code,
      status: STATUSES.includes(e.status as string)
        ? (e.status as QualityCheck["status"])
        : "unknown",
    };
    if (Number.isInteger(e.rule_revision) && (e.rule_revision as number) >= 0)
      check.ruleRevision = e.rule_revision as number;
    if (e.measurements && typeof e.measurements === "object") {
      const m: Record<string, string> = {};
      for (const [k, v] of Object.entries(e.measurements).slice(0, 16))
        if (CODE.test(k) && typeof v === "string" && /^-?[0-9]{1,19}$/.test(v))
          m[k] = v;
      if (Object.keys(m).length) check.measurements = m;
    }
    checks.push(check);
  }
  return checks.length
    ? { status: "evaluated", checks }
    : { status: "not_evaluated", checks: [] };
}

type QualityChecks = ClipReviewState["qualityChecks"];

type ReviewStateV2 = Omit<ClipReviewState, "review" | "history"> & {
  review: Omit<ClipReviewState["review"], "decision"> & {
    decision: ReviewDecisionV2 | null;
    reviewerName: string | null;
  };
  history: (Omit<ClipReviewState["history"][number], "decision"> & {
    decision: ReviewDecisionV2;
    reviewerName: string;
  })[];
};
export type ClipReviewStateV2 = ReviewStateV2 & { selectionRevision: number };

export async function getClipReviewStateV2(
  pool: Queryable,
  input: { viewerUserId: string; clipId: string; selectionRevision: number },
): Promise<ClipReviewStateV2> {
  return {
    ...(await readClipReviewState(pool, input)),
    selectionRevision: input.selectionRevision,
  };
}

export async function getClipReviewState(
  pool: Queryable,
  input: { viewerUserId: string; clipId: string; selectionRevision?: number },
): Promise<ClipReviewState> {
  const state = await readClipReviewState(pool, input);
  const { reviewerName: _reviewerName, decision, ...review } = state.review;
  return {
    ...state,
    review: { ...review, decision: decision === "reopened" ? null : decision },
    history: state.history.flatMap(
      ({ reviewerName: _name, decision, ...row }) =>
        decision === "reopened" ? [] : [{ ...row, decision }],
    ),
  };
}

async function readClipReviewState(
  pool: Queryable,
  input: { viewerUserId: string; clipId: string; selectionRevision?: number },
): Promise<ReviewStateV2> {
  const clipId = uuid(input.clipId, "clipId");
  const persisted = input.selectionRevision !== undefined;
  const decisions = persisted ? "review_clip_decisions" : "reviews";
  const members = persisted ? "dataset_review_clips" : "dataset_clips";
  const sameResult = persisted
    ? "AND job_id = $3 AND result_manifest_sha256 = $4 AND selection_revision = $5"
    : "";
  const tx = await pool.connect();
  try {
    await tx.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await requireRole(tx, input.viewerUserId, "staff");
    const clip = (
      await executeSql<{
        recording_id: string;
        job_id: string;
        sha: string;
        current: boolean;
        checks: unknown;
      }>(
        tx,
        persisted
          ? `SELECT c.recording_id, j.id AS job_id, j.result_manifest_sha256 AS sha,
                    true AS current, jc.verified_checks AS checks
             FROM review_clips c
             JOIN recordings rec ON rec.id = c.recording_id AND rec.deleted_at IS NULL
             JOIN jobs j ON j.id = c.selected_job_id AND j.clip_id = c.id AND j.state = 'succeeded'
             JOIN LATERAL (
               SELECT seq, job_id FROM clip_result_selections WHERE clip_id = c.id
               ORDER BY seq DESC LIMIT 1
             ) selection ON selection.job_id = j.id AND selection.seq = $2
             LEFT JOIN job_result_candidates jc ON jc.job_id = j.id AND jc.status = 'accepted'
               AND jc.manifest_sha256 = j.result_manifest_sha256
             WHERE c.id = $1`
          : `SELECT c.recording_id, c.job_id, j.result_manifest_sha256 AS sha,
                (SELECT jc.verified_checks FROM job_result_candidates jc
                  WHERE jc.job_id = c.job_id AND jc.status = 'accepted'
                    AND jc.manifest_sha256 = j.result_manifest_sha256
                    AND j.state = 'succeeded' AND coalesce(recording_selected_job(rec.id), rec.current_job_id) = c.job_id
                    AND rec.deleted_at IS NULL) AS checks,
                (j.state = 'succeeded' AND coalesce(recording_selected_job(rec.id), rec.current_job_id) = c.job_id
                 AND rec.deleted_at IS NULL) AS current
         FROM clips c
         JOIN jobs j ON j.id = c.job_id
         JOIN recordings rec ON rec.id = c.recording_id
         WHERE c.id = $1`,
        persisted ? [clipId, input.selectionRevision] : [clipId],
      )
    ).rows[0];
    if (!clip) {
      if (persisted)
        throw new CatalogError("conflict", "The selected clip result changed");
      throw new CatalogError("not_found", "Clip not found");
    }
    const resultParameters = persisted
      ? [clip.job_id, clip.sha, input.selectionRevision]
      : [];
    const latestRevision = persisted
      ? ((
          await drizzle(tx)
            .select({ revision: max(reviewClipDecisions.revision) })
            .from(reviewClipDecisions)
            .where(eq(reviewClipDecisions.clipId, clipId))
        )[0]?.revision ?? 0)
      : null;
    const history = (
      await executeSql<{
        revision: number;
        decision: ReviewDecisionV2;
        reviewer_name: string;
        task_label: string | null;
        notes: string | null;
        at: string;
      }>(
        tx,
        `SELECT revision, decision, task_label, notes, ${ts("created_at")} AS at
          , (SELECT name FROM "user" WHERE id = review.reviewer_user_id) AS reviewer_name
         FROM ${decisions} review WHERE clip_id = $1 ${sameResult} ORDER BY revision DESC LIMIT $2`,
        [clipId, REVIEW_HISTORY_LIMIT, ...resultParameters],
      )
    ).rows;
    const memberships = (
      await executeSql<{
        id: string;
        name: string;
        revision: number;
        at: string;
      }>(
        tx,
        `SELECT d.id, d.name, d.revision, ${ts("dc.added_at")} AS at
         FROM ${members} dc JOIN datasets d ON d.id = dc.dataset_id
         WHERE dc.clip_id = $1 ${sameResult} ORDER BY d.id LIMIT $2`,
        [clipId, MAX_BATCH + 1, ...resultParameters],
      )
    ).rows;
    const datasets = (
      await executeSql<{
        id: string;
        name: string;
        revision: number;
        member: boolean;
        shared: boolean;
      }>(
        tx,
        `SELECT d.id, d.name, d.revision,
                EXISTS (SELECT 1 FROM ${members} dc
                        WHERE dc.dataset_id = d.id AND dc.clip_id = $1 ${sameResult}) AS member,
                EXISTS (SELECT 1 FROM dataset_access da
                        WHERE da.dataset_id = d.id AND da.enabled) AS shared
         FROM datasets d ORDER BY d.updated_at DESC, d.id DESC LIMIT $2`,
        [clipId, AVAILABLE_DATASET_LIMIT + 1, ...resultParameters],
      )
    ).rows;
    await tx.query("COMMIT");
    const latest = history[0];
    return {
      qualityChecks: projectQualityChecks(clip.checks),
      clipId,
      recordingId: clip.recording_id,
      jobId: clip.job_id,
      resultManifestSha256: clip.sha,
      current: clip.current,
      capabilities: {
        canReview: clip.current && hostedDevProfile()?.mode !== "read-only",
      },
      review: {
        revision: latestRevision ?? latest?.revision ?? 0,
        decision: latest?.decision ?? null,
        taskLabel: latest?.task_label ?? null,
        notes: latest?.notes ?? null,
        reviewedAt: latest?.at ?? null,
        reviewerName: latest?.reviewer_name ?? null,
      },
      history: history.map((r) => ({
        revision: r.revision,
        decision: r.decision,
        taskLabel: r.task_label,
        notes: r.notes,
        reviewedAt: r.at,
        reviewerName: r.reviewer_name,
      })),
      membershipsTruncated: memberships.length > MAX_BATCH,
      memberships: memberships.slice(0, MAX_BATCH).map((m) => ({
        datasetId: m.id,
        name: m.name,
        revision: m.revision,
        addedAt: m.at,
      })),
      availableDatasets: datasets
        .slice(0, AVAILABLE_DATASET_LIMIT)
        .map((d) => ({
          datasetId: d.id,
          name: d.name,
          revision: d.revision,
          member: d.member,
          shared: d.shared,
        })),
      availableDatasetsTruncated: datasets.length > AVAILABLE_DATASET_LIMIT,
    };
  } catch (error) {
    await tx.query("ROLLBACK").catch(() => undefined);
    throw toCatalogError(error);
  } finally {
    tx.release();
  }
}

export type { ClipReview, ClipReviewCommand, ClipReviewState };
