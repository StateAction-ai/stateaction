import { executeSql } from "../database.js";
import { and, asc, desc, eq, inArray, max, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { datasetReviewClips } from "../db/schema/datasets.js";
import {
  reviewClipCommands,
  reviewClipDecisions,
} from "../db/schema/review.js";
import {
  bumpDataset,
  catalogTimestamp,
  inTransaction,
  lockDatasets,
  MAX_BATCH,
  sortedUnique,
  uuid,
  type Queryable,
} from "../catalog/catalog.js";
import { CatalogError } from "../catalog/errors.js";
import {
  lockStaffReview,
  requireSelectedResult,
  resultParams,
  revision,
  validateReviewResult,
  type ReviewResult,
} from "./review-result.js";

export type ReviewDecisionV2 = "approved" | "rejected" | "reopened";
export type ClipReviewCommandV2 = ReviewResult & {
  commandId: string;
  expectedReviewRevision: number;
} & (
    | {
        action: "add";
        taskLabel: string;
        notes?: string;
        datasetRevisions: Record<string, number>;
      }
    | { action: "remove"; datasetId: string; expectedDatasetRevision: number }
    | { action: "reject"; reason: string }
    | { action: "restore" }
    | { action: "undo"; targetCommandId: string }
  );

type Decision = {
  revision: number;
  decision: ReviewDecisionV2;
  taskLabel: string | null;
  notes: string | null;
  reviewedAt: string;
};

export type ClipReviewReceipt = {
  reviewRevision: number;
  review: Decision | null;
  added: string[];
  removed: string[];
  datasetRevisions: Record<string, number>;
  replayed: boolean;
};

const decisionFields = {
  revision: reviewClipDecisions.revision,
  decision: reviewClipDecisions.decision,
  taskLabel: reviewClipDecisions.taskLabel,
  notes: reviewClipDecisions.notes,
  reviewedAt: catalogTimestamp(reviewClipDecisions.createdAt),
};

const invalid = (message: string) =>
  new CatalogError("invalid_request", message);
const stale = (message: string) => new CatalogError("conflict", message);

function reviewText(value: string, max: number, field: string): string {
  const trimmed = value.trim();
  if ([...trimmed].length > max || trimmed.includes("\0"))
    throw invalid(field + " is invalid");
  return trimmed;
}

function validateCommand(c: ClipReviewCommandV2) {
  uuid(c.commandId, "commandId");
  validateReviewResult(c);
  revision(c.expectedReviewRevision, "expectedReviewRevision");
  switch (c.action) {
    case "add": {
      const datasets = sortedUnique(
        Object.keys(c.datasetRevisions),
        "datasetRevisions",
        MAX_BATCH,
      );
      if (datasets.length === 0 || !reviewText(c.taskLabel, 200, "taskLabel"))
        throw invalid(
          "An approval requires a task label and at least one dataset",
        );
      if (c.notes !== undefined) reviewText(c.notes, 4000, "notes");
      for (const id of datasets)
        revision(c.datasetRevisions[id]!, "dataset revision", 1);
      break;
    }
    case "remove":
      uuid(c.datasetId, "datasetId");
      revision(c.expectedDatasetRevision, "expectedDatasetRevision", 1);
      break;
    case "reject":
      if (!reviewText(c.reason, 4000, "reason"))
        throw invalid("Rejection requires a reason");
      break;
    case "restore":
      break;
    case "undo":
      uuid(c.targetCommandId, "targetCommandId");
      break;
    default:
      throw invalid("Unknown review action");
  }
}

/** Review and membership changes share the selected clip lock and dataset lock order. */
export async function commitClipReviewV2(
  pool: Queryable,
  {
    clipId,
    reviewerUserId,
    command: c,
  }: { clipId: string; reviewerUserId: string; command: ClipReviewCommandV2 },
): Promise<ClipReviewReceipt> {
  uuid(clipId, "clipId");
  validateCommand(c);
  return inTransaction(pool, async (tx) => {
    await lockStaffReview(tx, reviewerUserId, clipId);
    const db = drizzle(tx);
    const [prior] = await db
      .select({
        actorUserId: reviewClipCommands.actorUserId,
        clipId: reviewClipCommands.clipId,
        response: reviewClipCommands.response,
        matches: eq(reviewClipCommands.request, c),
      })
      .from(reviewClipCommands)
      .where(eq(reviewClipCommands.id, c.commandId));
    if (prior) {
      if (
        prior.clipId !== clipId ||
        prior.actorUserId !== reviewerUserId ||
        !prior.matches
      )
        throw new CatalogError(
          "idempotency_conflict",
          "commandId already identifies a different request",
        );
      return { ...prior.response, replayed: true };
    }
    await requireSelectedResult(tx, clipId, c);
    const pin = [...resultParams(clipId, c)];
    const result = {
      clipId,
      jobId: c.jobId,
      resultManifestSha256: c.resultManifestSha256,
      selectionRevision: c.selectionRevision,
    };
    const decisionClip = eq(reviewClipDecisions.clipId, clipId);
    const [latestRow] = await db
      .select({ revision: max(reviewClipDecisions.revision) })
      .from(reviewClipDecisions)
      .where(decisionClip);
    const latest = latestRow?.revision ?? 0;
    if (latest !== c.expectedReviewRevision)
      throw stale("Stale review revision");
    const history = await db
      .select(decisionFields)
      .from(reviewClipDecisions)
      .where(
        and(
          decisionClip,
          eq(reviewClipDecisions.jobId, result.jobId),
          eq(
            reviewClipDecisions.resultManifestSha256,
            result.resultManifestSha256,
          ),
          eq(reviewClipDecisions.selectionRevision, result.selectionRevision),
        ),
      )
      .orderBy(desc(reviewClipDecisions.revision))
      .limit(2);
    const current = history[0];
    const memberClip = eq(datasetReviewClips.clipId, clipId);
    const memberResult = and(
      memberClip,
      eq(datasetReviewClips.jobId, result.jobId),
      eq(datasetReviewClips.resultManifestSha256, result.resultManifestSha256),
      eq(datasetReviewClips.selectionRevision, result.selectionRevision),
    );
    const members = new Set(
      (
        await db
          .select({ datasetId: datasetReviewClips.datasetId })
          .from(datasetReviewClips)
          .where(memberResult)
          .orderBy(asc(datasetReviewClips.datasetId))
      ).map((row) => row.datasetId),
    );

    let next: Pick<Decision, "decision" | "taskLabel" | "notes"> | undefined;
    let toAdd: string[] = [];
    let toRemove: string[] = [];
    let expected: Record<string, number> | undefined;
    let restoreAssignments: string | undefined;
    switch (c.action) {
      case "add":
        if (current?.decision === "rejected")
          throw stale("Restore the rejected clip before adding it");
        next = {
          decision: "approved",
          taskLabel: c.taskLabel.trim(),
          notes: c.notes?.trim() || null,
        };
        expected = c.datasetRevisions;
        toAdd = Object.keys(expected)
          .filter((id) => !members.has(id))
          .sort();
        break;
      case "remove": {
        const [member] = await db
          .select({ datasetId: datasetReviewClips.datasetId })
          .from(datasetReviewClips)
          .where(and(memberClip, eq(datasetReviewClips.datasetId, c.datasetId)))
          .limit(1);
        if (!member) throw stale("Clip is no longer a member of this dataset");
        expected = { [c.datasetId]: c.expectedDatasetRevision };
        toRemove = [c.datasetId];
        break;
      }
      case "reject":
        if (current?.decision === "rejected")
          throw stale("Clip is already rejected");
        next = {
          decision: "rejected",
          taskLabel: null,
          notes: c.reason.trim(),
        };
        toRemove = [...members];
        break;
      case "restore":
        if (current?.decision !== "rejected")
          throw stale("Only a rejected clip can be restored");
        next = { decision: "reopened", taskLabel: null, notes: null };
        break;
      case "undo": {
        const [target] = await db
          .select({
            request: reviewClipCommands.request,
            response: reviewClipCommands.response,
            replacedAssignments: sql<string>`${reviewClipCommands.replacedAssignments}::text`,
          })
          .from(reviewClipCommands)
          .where(
            and(
              eq(reviewClipCommands.id, c.targetCommandId),
              eq(reviewClipCommands.clipId, clipId),
            ),
          );
        if (
          !target ||
          !current ||
          target.response.reviewRevision !== current.revision ||
          target.request.selectionRevision !== c.selectionRevision ||
          (target.request.action !== "add" &&
            target.request.action !== "reject")
        )
          throw stale("This review action can no longer be undone");
        const previous = history[1];
        next = previous
          ? previous
          : { decision: "reopened", taskLabel: null, notes: null };
        expected = target.response.datasetRevisions;
        toAdd = target.response.removed;
        toRemove = target.response.added;
        restoreAssignments = target.replacedAssignments;
        if (
          toAdd.some((id) => members.has(id)) ||
          toRemove.some((id) => !members.has(id))
        )
          throw stale("Dataset membership changed after this review");
        break;
      }
    }

    const changed = [...toAdd, ...toRemove].sort();
    if (
      next?.decision === "approved" &&
      next.taskLabel !== current?.taskLabel
    ) {
      for (const id of members) {
        if (!toRemove.includes(id) && !changed.includes(id)) changed.push(id);
      }
    }
    const affected = [...new Set([...changed, ...Object.keys(expected ?? {})])];
    const revisions = await lockDatasets(tx, affected);
    if (
      expected &&
      Object.entries(expected).some(
        ([id, value]) => revisions.get(id) !== value,
      )
    )
      throw stale("Stale dataset revision");
    if (c.action === "remove")
      await db
        .delete(datasetReviewClips)
        .where(and(memberClip, eq(datasetReviewClips.datasetId, c.datasetId)));
    else if (toRemove.length)
      await db
        .delete(datasetReviewClips)
        .where(
          and(memberResult, inArray(datasetReviewClips.datasetId, toRemove)),
        );
    const replacedAssignments =
      c.action === "add" && toAdd.length
        ? (
            await executeSql<{ assignments: string }>(
              tx,
              `SELECT coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb)::text AS assignments
             FROM dataset_review_clips m WHERE clip_id = $1
               AND dataset_id = ANY($2::uuid[]) AND selection_revision < $3`,
              [clipId, toAdd, c.selectionRevision],
            )
          ).rows[0]!.assignments
        : "[]";
    const review = next
      ? (
          await db
            .insert(reviewClipDecisions)
            .values({
              ...result,
              id: c.commandId,
              reviewerUserId,
              revision: revision(latest + 1, "review revision", 1),
              decision: next.decision,
              taskLabel: next.taskLabel,
              notes: next.notes,
            })
            .returning(decisionFields)
        )[0]!
      : (current ?? null);
    if (toAdd.length)
      await executeSql(
        tx,
        "INSERT INTO dataset_review_clips (clip_id, job_id, result_manifest_sha256, selection_revision, added_by, dataset_id) " +
          "SELECT $1,$2,$3,$4,$5,id FROM unnest($6::uuid[]) AS d(id) ORDER BY id",
        [...pin, reviewerUserId, toAdd],
      );
    for (const id of changed.sort()) await bumpDataset(tx, id, reviewerUserId);
    const response: ClipReviewReceipt = {
      reviewRevision: next ? latest + 1 : latest,
      review,
      added: toAdd,
      removed: toRemove,
      datasetRevisions: Object.fromEntries(
        changed.map((id) => [id, revisions.get(id)! + 1]),
      ),
      replayed: false,
    };
    const recorded = await db
      .insert(reviewClipCommands)
      .values({
        id: c.commandId,
        clipId,
        actorUserId: reviewerUserId,
        request: c,
        response,
        replacedAssignments: sql`${replacedAssignments}::jsonb`,
      })
      .onConflictDoNothing({ target: reviewClipCommands.id });
    if (!recorded.rowCount)
      throw new CatalogError(
        "idempotency_conflict",
        "commandId already identifies a different request",
      );
    if (restoreAssignments && restoreAssignments !== "[]")
      await executeSql(
        tx,
        "INSERT INTO dataset_review_clips SELECT * FROM jsonb_populate_recordset(NULL::dataset_review_clips, $1)",
        [restoreAssignments],
      );
    return response;
  });
}
