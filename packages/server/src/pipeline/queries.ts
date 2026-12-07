import { executeSql } from "../database.js";
import type { CachedImport } from "../cached-import.js";
import { CAPTURE_SOURCES } from "../admission/capture-profiles.js";
import { recordingDurationSql, recordingNameSql } from "./recording-display.js";
import {
  recordingOperationsLaterals,
  recordingOperationColumns,
  STAGE_OUTPUT_FAILED_SQL,
  recordingOperationFields,
  operationError,
  recordingStatusSql,
  type ClipProgress,
  type OperationError,
  type RecordingOperationRow,
  type RetryTarget,
} from "./operations-status.js";
import type { Queryable } from "../catalog/catalog.js";
import type { AnnotationCounts, ListCounts } from "./run-view.js";
import {
  PIPELINE_PAGE_SIZE,
  PIPELINE_STATUSES,
  failedStageNote,
  deriveStages,
  formatBytes,
  formatStart,
  noJobControl,
  pipelineErrorSummary,
  recordingTitle,
  reviewClipsHref,
  type JobControlCapabilities,
  type JobState,
  type PipelineActions,
  type PipelineQuery,
  type PipelineStatus,
  type RecipeStage,
  type Stage,
} from "./model.js";

/**
 * Read-only staff Pipeline queries over the real catalog rows (recordings,
 * jobs, files, clips, recording_admissions) through the restricted application
 * role. Every statement re-checks the enabled `staff` access row in SQL, so a
 * caller that skipped the page guard still cannot read another role's view.
 * Output is deliberately narrow: no owner id or email, device metadata, object
 * keys, hashes or raw storage paths.
 */

const STATUS_SQL = `CASE
  WHEN b.rec_status = 'cancelled' OR b.job_state = 'cancelled' THEN 'cancelled'
  WHEN b.job_state IN ('submit_unknown', 'needs_attention') THEN 'needs_attention'
  WHEN cardinality(b.failed_stages) > 0 THEN 'needs_attention'
  WHEN b.rec_status = 'failed' OR b.job_state = 'failed'
    OR b.admission_outcome = 'rejected' THEN 'failed'
  WHEN b.job_state = 'succeeded' THEN 'completed'
  WHEN b.job_state IN ('running', 'result_pending', 'cancel_requested') THEN 'processing'
  WHEN b.job_state IN ('queued', 'submitting')
    OR b.rec_status IN ('sealed', 'uploaded') THEN 'queued'
  WHEN b.rec_status IN ('processing', 'reviewable') THEN 'needs_attention'
  ELSE 'uploading' END`;

const baseSql = (jobIdSql = "r.current_job_id") => `WITH staff AS (
  SELECT EXISTS (
    SELECT 1 FROM access WHERE user_id = $1 AND role = 'staff' AND enabled
  ) AS ok
), recording_facts AS (
  SELECT r.id, r.status AS rec_status, r.started_at, r.updated_at,
    r.source_manifest_file_id IS NOT NULL AS sealed,
    u.name AS collector_name,
    j.id AS job_id, j.state AS job_state, j.error_code,
    (j.submission_intent_at IS NOT NULL OR j.execution_call_id IS NOT NULL
      OR j.workflow_run_ref IS NOT NULL) AS job_submitted,
    a.outcome AS admission_outcome, a.rejection_code,
    (j.recipe IS NOT NULL) AS has_recipe,
    j.recipe ->> 'recipeId' AS recipe_id,
    i.evidence AS cached_import,
    j.segment_count, j.failed_window_count, j.caption_count, j.caption_failed_count,
    ARRAY(
      SELECT stage FROM (
        SELECT s.stage FROM job_effective_stage_runs s
        WHERE s.job_id = j.id AND (s.state = 'failed' OR ${STAGE_OUTPUT_FAILED_SQL})
        UNION SELECT 'segment' WHERE j.failed_window_count > 0
        UNION SELECT 'caption' WHERE j.caption_failed_count > 0
      ) failed
      ORDER BY CASE stage WHEN 'segment' THEN 1 WHEN 'caption' THEN 2 ELSE 3 END
    ) AS failed_stages,
    EXISTS (
      SELECT 1 FROM job_output_slots o
      JOIN files f ON f.id = o.file_id AND f.job_id = o.job_id
        AND f.purpose = 'output' AND f.state IN ('completed', 'verified')
      WHERE o.job_id = j.id
        AND o.slot IN ('segments.json', 'captions.json', 'hand-presence.json')
    ) AS has_review_output
  FROM recordings r
  JOIN "user" u ON u.id = r.owner_user_id
  LEFT JOIN jobs j ON j.id = ${jobIdSql} AND j.recording_id = r.id
  LEFT JOIN recording_admissions a ON a.recording_id = r.id
  LEFT JOIN cached_processing_imports i ON i.job_id = j.id
  WHERE r.deleted_at IS NULL AND (SELECT ok FROM staff)
), classified AS (
  SELECT b.*, ${STATUS_SQL} AS status FROM recording_facts b
)`;

const PIPELINE_ROW_TOTALS = `LEFT JOIN LATERAL (
  SELECT count(*)::int AS file_count,
    sum(f.size_bytes)::text AS total_bytes,
    (sum(f.size_bytes) FILTER (WHERE f.state IN ('completed', 'verified')))::text AS confirmed_bytes,
    (sum(f.size_bytes) FILTER (WHERE f.role = 'source_mcap'))::text AS mcap_bytes
  FROM files f
  WHERE f.recording_id = c.id AND f.purpose = 'source'
    AND f.state NOT IN ('cancelled', 'failed', 'expired')
) source_totals ON true
LEFT JOIN LATERAL (
  SELECT count(*)::int AS clip_count FROM clips k WHERE k.job_id = c.job_id
) clip_totals ON c.job_state = 'succeeded'
LEFT JOIN LATERAL (
  SELECT f.sha256
  FROM files f
  WHERE f.job_id = c.job_id AND f.role = 'segments_json' AND f.purpose = 'output'
    AND f.state IN ('completed', 'verified')
  ORDER BY f.created_at DESC, f.id DESC LIMIT 1
) current_segments ON true
LEFT JOIN LATERAL (
  SELECT count(*)::int AS checked_count,
    count(*) FILTER (WHERE latest.verdict = 'issue')::int AS issue_count
  FROM (
    SELECT DISTINCT ON (m.segment_id) m.verdict
    FROM segment_marks m
    WHERE m.job_id = c.job_id AND m.segments_sha256 = current_segments.sha256
    ORDER BY m.segment_id, m.revision DESC
  ) latest
) marks ON true`;

const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;
const num = (value: string | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

type Row = {
  id: string;
  status: PipelineStatus;
  rec_status: string;
  started_at: Date;
  updated_at: Date;
  sealed: boolean;
  collector_name: string;
  job_id: string | null;
  job_state: JobState | null;
  error_code: string | null;
  job_submitted: boolean | null;
  admission_outcome: string | null;
  rejection_code: string | null;
  has_recipe: boolean | null;
  recipe_id: string | null;
  cached_import: CachedImport | null;
  segment_count: number | null;
  failed_window_count: number | null;
  caption_count: number | null;
  caption_failed_count: number | null;
  failed_stages: RecipeStage[];
  has_review_output: boolean;
  checked_count: number | null;
  issue_count: number | null;
  file_count: number | null;
  total_bytes: string | null;
  confirmed_bytes: string | null;
  mcap_bytes: string | null;
  clip_count: number | null;
};

export type PipelineListItem = {
  recipe: { id: string; jobId: string } | null;
  id: string;
  title: string;
  collector: string;
  /** e.g. `482 MB · MCAP`; null when no source file is recorded yet. */
  source: string | null;
  sourceKind?: "imported";
  status: PipelineStatus;
  /** One truthful line under the status badge, or null. */
  note: string | null;
  /** Upload percentage only while uploading and only from confirmed bytes. */
  uploadPercent: number | null;
  /** Accepted annotation counts; null fields = not accepted (unknown). */
  counts: ListCounts;
  /** The accepted job has output or a recorded failure that Review can explain. */
  reviewable: boolean;
  failedStages: RecipeStage[];
  captureSourceId?: string | null;
  device?: string | null;
  clipProgress?: ClipProgress;
  retryTarget?: RetryTarget | null;
  error?: OperationError | null;
};
export type PipelineList = {
  items: PipelineListItem[];
  hasNext: boolean;
  counts: Record<PipelineStatus, number>;
};

function sourceText(row: Row): string | null {
  const bytes = num(row.mcap_bytes) ?? num(row.total_bytes);
  if (bytes === null) return null;
  const size = formatBytes(bytes) ?? "Unknown size";
  return row.mcap_bytes !== null ? `${size} · MCAP` : size;
}
function failureNote(row: Row): string | null {
  if (row.admission_outcome === "rejected")
    return (
      pipelineErrorSummary(row.rejection_code) ??
      "Source was rejected during admission"
    );
  const stages = failedStageNote(row.failed_stages);
  if (stages) return stages;
  const summary = pipelineErrorSummary(row.error_code);
  if (row.status === "needs_attention")
    return row.job_state === "submit_unknown"
      ? "Submission acknowledgement unknown"
      : (summary ?? "Needs staff attention");
  if (row.status === "failed")
    return summary ?? "Failure details are unavailable";
  return null;
}

export function annotationCounts(
  row: Pick<
    Row,
    | "segment_count"
    | "failed_window_count"
    | "caption_count"
    | "caption_failed_count"
  >,
): AnnotationCounts {
  return row.segment_count === null
    ? null
    : {
        segments: row.segment_count,
        failedWindows: row.failed_window_count,
        captions: row.caption_count,
        captionsFailed: row.caption_failed_count,
      };
}

function toListItem(row: Row): PipelineListItem {
  const total = num(row.total_bytes);
  const confirmed = num(row.confirmed_bytes);
  const uploadPercent =
    row.status === "uploading" && total && confirmed !== null
      ? Math.min(100, Math.floor((confirmed / total) * 100))
      : null;
  let note: string | null = failureNote(row);
  if (row.status === "completed")
    note =
      row.clip_count === null
        ? null
        : `${row.clip_count} ${row.clip_count === 1 ? "clip" : "clips"}`;
  else if (row.status === "queued")
    note = row.job_id
      ? "Waiting for a processing slot"
      : "Waiting for a processing job";
  else if (row.status === "processing")
    note =
      row.job_state === "cancel_requested"
        ? "Cancellation requested"
        : "Processing";
  else if (row.status === "uploading")
    note =
      uploadPercent === null
        ? "Upload progress not reported"
        : `${uploadPercent}% uploaded`;
  else if (row.status === "cancelled") note = "Cancelled";
  if (row.cached_import) note = [note, "Imported"].filter(Boolean).join(" · ");
  return {
    id: row.id,
    recipe:
      row.recipe_id && row.job_id
        ? { id: row.recipe_id, jobId: row.job_id }
        : null,
    title:
      row.cached_import?.attribution.title ?? recordingTitle(row.started_at),
    collector: row.collector_name,
    source: sourceText(row),
    ...(row.cached_import ? { sourceKind: "imported" as const } : {}),
    status: row.status,
    note,
    uploadPercent,
    counts: {
      segments: row.segment_count,
      failedWindows: row.failed_window_count,
      captions: row.caption_count,
      captionsFailed: row.caption_failed_count,
      // Segments with a team mark, and those whose newest mark is an issue.
      teamChecks: row.checked_count ?? 0,
      teamIssues: row.issue_count ?? 0,
    },
    failedStages: row.failed_stages,
    reviewable:
      row.job_state === "succeeded" &&
      (row.has_review_output || row.failed_stages.length > 0),
  };
}

type StaffListRow = Row &
  RecordingOperationRow & {
    operations_status: PipelineStatus;
    capture_source_id: string | null;
    capture_format: string;
    rgb_profile: string;
    device_model: string | null;
    import_title: string | null;
    import_source: string | null;
    display_title: string;
  };

export const RECORDING_IMPORT_LATERAL = `LEFT JOIN LATERAL (
  SELECT i.evidence #>> '{attribution,title}' AS title,
    i.evidence #>> '{attribution,dataset}' AS dataset,
    i.evidence -> 'durationSeconds' AS duration,
    i.originating_recipe_ref
  FROM cached_processing_imports i JOIN jobs j ON j.id = i.job_id
  WHERE j.recording_id = r.id AND j.state = 'succeeded'
    AND i.manifest_sha256 = j.result_manifest_sha256
  ORDER BY j.created_at DESC, j.id DESC LIMIT 1
) imported ON true`;

export const staffRecordingsSql = (
  readOnly: boolean,
) => `${baseSql()}, operations AS (
  SELECT c.*, r.created_at AS added_at, profile.capture_source_id,
    r.device ->> 'model' AS device_model, imported.title AS import_title,
    ${recordingNameSql("r", "imported.title", "imported.dataset", recordingDurationSql("plan.plan", "imported.duration"))} AS display_title,
    imported.dataset AS import_source, ${recordingOperationColumns(readOnly)},
    COALESCE(current_clip_recipe.recipe_id, profile.recipe_id, c.recipe_id) AS active_recipe_id,
    COALESCE(current_clip_recipe.id, CASE WHEN c.recipe_id IS NOT NULL THEN c.job_id END) AS active_recipe_job_id,
    plan.plan AS latest_clip_plan, plan.plan_job_id AS latest_clip_plan_job_id,
    ${recordingStatusSql("c.status")} AS operations_status
  FROM classified c JOIN recordings r ON r.id = c.id
  ${recordingOperationsLaterals(readOnly)}
  ${RECORDING_IMPORT_LATERAL}
  LEFT JOIN LATERAL (
    SELECT j.id, j.recipe ->> 'recipeId' AS recipe_id
    FROM review_clips k JOIN jobs j ON j.id = coalesce(k.live_job_id, k.selected_job_id)
    WHERE k.recording_id = r.id AND k.plan_version = plan.version AND j.recipe IS NOT NULL
    ORDER BY j.created_at DESC, j.id DESC LIMIT 1
  ) current_clip_recipe ON true
)`;

export async function listPipelineRecordings(
  pool: Queryable,
  staffUserId: string,
  query: PipelineQuery,
  readOnly = false,
): Promise<PipelineList> {
  const offset = (query.page - 1) * PIPELINE_PAGE_SIZE;
  const orderBy =
    query.sort === "name"
      ? "lower(display_title), id"
      : query.sort === "oldest"
        ? "added_at, id"
        : "added_at DESC, id DESC";
  const sourceLabels = Object.fromEntries(
    CAPTURE_SOURCES.map((source) => [source.id, source.label]),
  );
  const filter = `WHERE ($2::text = '' OR collector_name ILIKE $2 ESCAPE '\\'
      OR id::text ILIKE $2 ESCAPE '\\'
      OR display_title ILIKE $2 ESCAPE '\\' OR import_source ILIKE $2 ESCAPE '\\'
      OR device_model ILIKE $2 ESCAPE '\\' OR capture_source_id ILIKE $2 ESCAPE '\\'
      OR ($6::jsonb ->> capture_source_id) ILIKE $2 ESCAPE '\\'
      OR ('Recording ' || to_char(started_at AT TIME ZONE 'UTC', 'FMDD FMMon YYYY, HH24:MI') || ' UTC') ILIKE $2 ESCAPE '\\'
      OR ('MCAP' ILIKE $2 ESCAPE '\\' AND EXISTS (
        SELECT 1 FROM files f WHERE f.recording_id = operations.id AND f.role = 'source_mcap'
          AND f.state NOT IN ('cancelled', 'failed', 'expired'))))
    AND ($3::text IS NULL OR operations_status = $3)`;
  const params = [
    staffUserId,
    query.q ? likePattern(query.q) : "",
    query.status,
  ];
  const staffSql = staffRecordingsSql(readOnly);
  const [page, counts] = await Promise.all([
    executeSql<
      StaffListRow & {
        active_recipe_id: string | null;
        active_recipe_job_id: string | null;
      }
    >(
      pool,
      `${staffSql}, page AS (
         SELECT * FROM operations ${filter}
         ORDER BY ${orderBy} LIMIT $4 OFFSET $5
       )
       SELECT c.*, source_totals.file_count, source_totals.total_bytes,
         source_totals.confirmed_bytes, source_totals.mcap_bytes, clip_totals.clip_count,
         marks.checked_count, marks.issue_count
       FROM page c ${PIPELINE_ROW_TOTALS}
       ORDER BY ${orderBy}`,
      [...params, PIPELINE_PAGE_SIZE + 1, offset, JSON.stringify(sourceLabels)],
    ),
    executeSql<{ status: PipelineStatus; n: number }>(
      pool,
      `${staffSql}
       SELECT operations_status AS status, count(*)::int AS n FROM operations GROUP BY operations_status`,
      [staffUserId],
    ),
  ]);
  const countMap = Object.fromEntries(
    PIPELINE_STATUSES.map((s) => [s, 0]),
  ) as Record<PipelineStatus, number>;
  for (const row of counts.rows) countMap[row.status] = row.n;
  return {
    items: page.rows.slice(0, PIPELINE_PAGE_SIZE).map((row) => {
      const item = toListItem(row);
      const fields = recordingOperationFields(row, readOnly);
      const error =
        fields.error ??
        operationError(
          null,
          row.rejection_code ?? row.error_code,
          row.operations_status,
        );
      return {
        ...item,
        ...fields,
        error,
        recipe:
          row.active_recipe_id && row.active_recipe_job_id
            ? { id: row.active_recipe_id, jobId: row.active_recipe_job_id }
            : item.recipe,
        title: row.display_title,
        status: row.operations_status,
        note:
          fields.error?.summary ??
          (row.status === row.operations_status ? item.note : null),
        ...(row.import_title ? { sourceKind: "imported" as const } : {}),
        captureSourceId: row.capture_source_id,
        device: row.device_model,
      };
    }),
    hasNext: page.rows.length > PIPELINE_PAGE_SIZE,
    counts: countMap,
  };
}

export type PipelineDetail = {
  id: string;
  title: string;
  startedAt: string;
  startedLabel: string;
  collector: string;
  status: PipelineStatus;
  statusNote: string | null;
  failedStages: RecipeStage[];
  reviewable: boolean;
  /** Staff-readable, curated error summary. */
  error: { summary: string } | null;
  stages: Stage[];
  source: {
    format: string | null;
    size: string | null;
    duration: number | null;
    hash: string | null;
  };
  jobId: string | null;
  jobState: JobState | null;
  clipCount: number | null;
  /** True when the job was admitted with a recipe (stage runs apply). */
  hasRecipe: boolean;
  cachedImport?: CachedImport;
  /** Accepted annotation counts, or null when not accepted. */
  annotations: AnnotationCounts;
};

export async function getPipelineDetail(
  pool: Queryable,
  staffUserId: string,
  recordingId: string,
  jobId?: string,
): Promise<PipelineDetail | null> {
  const result = await executeSql<Row>(
    pool,
    `${baseSql("coalesce($3::uuid, r.current_job_id)")}
     SELECT c.*, source_totals.file_count, source_totals.total_bytes,
       source_totals.confirmed_bytes, source_totals.mcap_bytes, clip_totals.clip_count,
       marks.checked_count, marks.issue_count
     FROM classified c ${PIPELINE_ROW_TOTALS} WHERE c.id = $2 AND ($3::uuid IS NULL OR c.job_id = $3)`,
    [staffUserId, recordingId, jobId ?? null],
  );
  const row = result.rows[0];
  if (!row) return null;
  const item = toListItem(row);
  const errorSummary = failureNote(row);
  const stages = deriveStages({
    sealed: row.sealed,
    recordingStatus: row.rec_status,
    admissionRejected: row.admission_outcome === "rejected",
    jobState: row.job_state,
    jobSubmitted: row.job_submitted === true,
    uploadedBytes: num(row.confirmed_bytes),
    totalBytes: num(row.total_bytes),
    clipCount: row.job_state === "succeeded" ? row.clip_count : null,
  });
  return {
    id: row.id,
    title: item.title,
    startedAt: row.started_at.toISOString(),
    startedLabel: formatStart(row.started_at),
    collector: row.collector_name,
    status: row.status,
    statusNote: item.note,
    failedStages: row.failed_stages,
    reviewable: item.reviewable,
    error: errorSummary ? { summary: errorSummary } : null,
    stages,
    source: {
      format: row.mcap_bytes !== null ? "MCAP" : null,
      size: formatBytes(num(row.mcap_bytes) ?? num(row.total_bytes)),
      duration: row.cached_import?.durationSeconds ?? null,
      hash: row.cached_import?.originals["recording.mp4"] ?? null,
    },
    jobId: row.job_id,
    jobState: row.job_state,
    clipCount: row.clip_count,
    hasRecipe: row.has_recipe === true,
    ...(row.cached_import ? { cachedImport: row.cached_import } : {}),
    annotations: annotationCounts(row),
  };
}

/**
 * Applicable actions from authoritative current state. Review clips needs the
 * current job to be succeeded with accepted clips; lifecycle controls come
 * only from an injected backend capability provider (none exists yet).
 */
export async function pipelineActionsFor(
  detail: PipelineDetail,
  controls: JobControlCapabilities = noJobControl,
): Promise<PipelineActions> {
  const control =
    detail.jobId && detail.jobState
      ? await controls.forJob({
          recordingId: detail.id,
          jobId: detail.jobId,
          state: detail.jobState,
        })
      : [];
  return {
    reviewClipsHref:
      (detail.status === "completed" || detail.status === "needs_attention") &&
      detail.jobId !== null &&
      detail.jobState === "succeeded" &&
      (detail.clipCount ?? 0) > 0
        ? reviewClipsHref(detail.id)
        : null,
    control: control.filter(
      (a) => a.jobId === detail.jobId && a.expectedState === detail.jobState,
    ),
  };
}

export type ReviewQueueOptionsQuery = {
  recordingId?: string;
  collectorId?: string;
  recordingSearch?: string;
  collectorSearch?: string;
};

export async function listReviewQueueFilters(
  pool: Queryable,
  userId: string,
  query: ReviewQueueOptionsQuery,
) {
  const limit = 200;
  const [recordings, collectors] = await Promise.all([
    executeSql<{ id: string; started_at: Date; import_title: string | null }>(
      pool,
      `SELECT r.id, r.started_at, ci.evidence #>> '{attribution,title}' AS import_title
       FROM recordings r
       LEFT JOIN cached_processing_imports ci
         ON ci.job_id = coalesce(recording_selected_job(r.id), r.current_job_id)
       WHERE r.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM review_clips c WHERE c.recording_id = r.id)
         AND catalog_has_role($1, 'staff')
         AND ($3::text IS NULL OR r.id = $2
           OR r.id::text ILIKE $3
           OR coalesce(ci.evidence #>> '{attribution,title}', '') ILIKE $3
           OR ('Recording ' || to_char(r.started_at AT TIME ZONE 'UTC', 'FMDD Mon YYYY, HH24:MI "UTC"')) ILIKE $3)
       ORDER BY (r.id = $2::uuid) DESC, r.created_at DESC, r.id DESC LIMIT $4`,
      [
        userId,
        query.recordingId ?? null,
        query.recordingSearch ? likePattern(query.recordingSearch) : null,
        limit + 1,
      ],
    ),
    executeSql<{ id: string; name: string }>(
      pool,
      `SELECT u.id, u.name FROM "user" u
       WHERE catalog_has_role($1, 'staff')
         AND EXISTS (
           SELECT 1 FROM recordings r WHERE r.owner_user_id = u.id
             AND r.deleted_at IS NULL
             AND EXISTS (SELECT 1 FROM review_clips c WHERE c.recording_id = r.id)
         )
         AND ($3::text IS NULL OR u.id = $2 OR u.name ILIKE $3 OR u.id ILIKE $3)
       ORDER BY (u.id = $2::text) DESC, u.name, u.id LIMIT $4`,
      [
        userId,
        query.collectorId ?? null,
        query.collectorSearch ? likePattern(query.collectorSearch) : null,
        limit + 1,
      ],
    ),
  ]);
  return {
    recordings: recordings.rows.slice(0, limit).map((r) => ({
      id: r.id,
      label: r.import_title ?? recordingTitle(r.started_at),
    })),
    collectors: collectors.rows
      .slice(0, limit)
      .map(({ id, name }) => ({ id, label: name })),
    recordingsTruncated: recordings.rows.length > limit,
    collectorsTruncated: collectors.rows.length > limit,
  };
}
