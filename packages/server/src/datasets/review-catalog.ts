import {
  loadBoundClipAnnotations,
  type AnnotationDeps,
  type BoundClipResult,
} from "../annotations/annotations.js";
import { pageSize, uuid, type Queryable } from "../catalog/catalog.js";
import { CatalogError, toCatalogError } from "../catalog/errors.js";
import { executeSql } from "../database.js";
import { recordingMp4MaxBytes } from "./broker.js";
import {
  CAPTION_EXPORT,
  LIST_REVIEW_DATASETS,
  FILTERED_BROWSE,
} from "./review-catalog-sql.js";
import { reviewDatasetId, type DatasetShareState } from "./review-scope.js";

const problems = ["failed_window", "caption_failed", "no_hand"] as const;
const sorts = [
  "best_match",
  "capture_newest",
  "capture_oldest",
  "recently_added",
] as const;

export type ReviewDatasetSearchOptions = {
  viewerUserId: string;
  datasetId: string;
  q?: string;
  labels?: string[];
  recordingIds?: string[];
  minDurationNs?: string;
  maxDurationNs?: string;
  problems?: (typeof problems)[number][];
  sort?: (typeof sorts)[number];
  page?: number;
  limit?: number;
};

type Term = { value: string; pattern: string; excluded: boolean };

export function reviewSearchTerms(value = ""): Term[] {
  if (
    typeof value !== "string" ||
    value.length > 160 ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw new CatalogError(
      "invalid_request",
      "Search must be at most 160 characters",
    );
  return [...value.matchAll(/(-?)(?:"([^"]*)"|([^\s"]+))/g)].flatMap(
    ([, minus, phrase, word]) => {
      const value = (phrase ?? word ?? "").trim();
      return value
        ? [
            {
              value,
              pattern: `%${value.replace(/[\\%_]/g, "\\$&")}%`,
              excluded: minus === "-",
            },
          ]
        : [];
    },
  );
}

function duration(value: string | undefined): string | null {
  if (value === undefined) return null;
  if (!/^\d{1,19}$/.test(value) || BigInt(value) > 9223372036854775807n)
    throw new CatalogError("invalid_request", "Invalid duration bound");
  return value;
}

export async function listReviewDatasets(
  pool: Queryable,
  input: { viewerUserId: string },
) {
  const { rows } = await executeSql<{
    datasetId: string;
    name: string;
    clipCount: number;
    durationNs: string;
    lastUpdatedAt: Date | null;
    shareState: DatasetShareState | null;
  }>(pool, LIST_REVIEW_DATASETS, [input.viewerUserId]);
  return rows.map(({ shareState, ...row }) => ({
    ...row,
    ...(shareState === null ? {} : { shareState }),
    lastUpdatedAt: row.lastUpdatedAt?.toISOString() ?? null,
  }));
}

type CaptionMatch = {
  segmentId: string;
  startTsNs: string | null;
  offsetNs: string | null;
  text: string | null;
  alsoMatchesOriginal?: true;
};
type CaptionHighlight = { text: string; highlighted: boolean };

function captionHighlights(text: string | null): CaptionHighlight[] {
  return (text ?? "")
    .split(/([\ue000\ue001])/u)
    .reduce<CaptionHighlight[]>((parts, value, index, values) => {
      if (value && value !== "\ue000" && value !== "\ue001")
        parts.push({
          text: value,
          highlighted: values[index - 1] === "\ue000",
        });
      return parts;
    }, []);
}
type Facet = { value: string; label: string; count: number };
type BrowseCardRow = {
  clip_id: string;
  title: string | null;
  ordinal: number;
  task_label: string | null;
  captured_at: string;
  added_at: string;
  sort_date: string;
  duration_ns: string | null;
  has_poster: boolean;
  has_video: boolean;
  caption_match: {
    segment_id: string;
    start_ts_ns: string | null;
    offset_ns: string | null;
    text: string | null;
    also_matches_original: boolean;
  } | null;
} & (
  | { staff: false }
  | ({
      staff: true;
      recording_id: string;
      corrected_count: number;
      problems: (typeof problems)[number][];
      proposed_label: string | null;
    } & (
      | { review_status: "pending" | "approved" }
      | {
          review_status: "rejected";
          rejection_reason: string | null;
          reviewer_user_id: string;
          rejected_at: string;
        }
    ))
);
type BrowseRow = {
  datasetId: string;
  items: BrowseCardRow[];
  totalCount: number;
  filteredCount: number;
  lastUpdatedAt: Date | null;
  shareState: DatasetShareState | null;
  facets: { labels: Facet[]; recordings?: Facet[]; problems?: Facet[] };
};

function browseCaptionMatch(
  match: BrowseCardRow["caption_match"],
): (CaptionMatch & { highlights: CaptionHighlight[] }) | null {
  if (!match) return null;
  const highlights = captionHighlights(match.text);
  return {
    segmentId: match.segment_id,
    startTsNs: match.start_ts_ns,
    offsetNs: match.offset_ns,
    text:
      match.text === null ? null : highlights.map((part) => part.text).join(""),
    ...(match.also_matches_original ? { alsoMatchesOriginal: true } : {}),
    highlights,
  };
}

function browseCard(row: BrowseCardRow) {
  return {
    clipId: row.clip_id,
    title: row.title,
    ordinal: row.ordinal,
    taskLabel: row.task_label,
    capturedAt: row.captured_at,
    addedAt: row.added_at,
    sortDate: row.sort_date,
    durationNs: row.duration_ns,
    hasPoster: row.has_poster,
    hasVideo: row.has_video,
    captionMatch: browseCaptionMatch(row.caption_match),
    ...(row.staff
      ? {
          recordingId: row.recording_id,
          reviewStatus: row.review_status,
          correctedCount: row.corrected_count,
          problems: row.problems,
          proposedLabel: row.proposed_label,
          ...(row.review_status === "rejected"
            ? {
                rejection: {
                  reason: row.rejection_reason,
                  reviewerUserId: row.reviewer_user_id,
                  rejectedAt: row.rejected_at,
                },
              }
            : {}),
        }
      : {}),
  };
}

function reviewFilterParameters(input: ReviewDatasetSearchOptions) {
  const id = reviewDatasetId(input.datasetId);
  const labels = input.labels ?? [];
  const recordings = input.recordingIds ?? [];
  const selectedProblems = input.problems ?? [];
  const min = duration(input.minDurationNs);
  const max = duration(input.maxDurationNs);
  const terms = reviewSearchTerms(input.q);
  const sort =
    input.sort ??
    (id === "pending-review" ? "capture_oldest" : "capture_newest");
  if (
    !sorts.includes(sort) ||
    labels.length > 50 ||
    recordings.length > 50 ||
    labels.some((label) => typeof label !== "string" || label.length > 200) ||
    selectedProblems.some((problem) => !problems.includes(problem)) ||
    (min !== null && max !== null && BigInt(min) > BigInt(max))
  )
    throw new CatalogError("invalid_request", "Invalid dataset filter");
  return [
    input.viewerUserId,
    id,
    JSON.stringify(terms),
    labels.map((label) => label.toLowerCase()),
    recordings.map((recordingId) => uuid(recordingId, "recordingId")),
    min,
    max,
    selectedProblems,
    sort,
  ] as const;
}

function usesStaffFilters(
  parameters: ReturnType<typeof reviewFilterParameters>,
) {
  const [, , , , recordings, min, max, selectedProblems, sort] = parameters;
  return Boolean(
    recordings.length ||
      min ||
      max ||
      selectedProblems.length ||
      sort === "recently_added" ||
      sort === "best_match",
  );
}

export async function listReviewDatasetClips(
  pool: Queryable,
  input: ReviewDatasetSearchOptions,
) {
  const parameters = reviewFilterParameters(input);
  const limit = pageSize(input.limit);
  const page = input.page ?? 1;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    (page - 1) * limit > 2147483647
  )
    throw new CatalogError("invalid_request", "Invalid dataset filter");
  try {
    const {
      rows: [row],
    } = await executeSql<BrowseRow>(pool, FILTERED_BROWSE, [
      ...parameters,
      limit,
      usesStaffFilters(parameters),
      (page - 1) * limit,
      recordingMp4MaxBytes(),
    ]);
    if (!row) throw new CatalogError("not_found", "Dataset not found");
    const { shareState, ...result } = row;
    return {
      ...result,
      ...(shareState === null ? {} : { shareState }),
      items: row.items.map(browseCard),
      lastUpdatedAt: row.lastUpdatedAt?.toISOString() ?? null,
      limit,
      page,
    };
  } catch (error) {
    throw toCatalogError(error);
  }
}

const MAX_EXPORT_CLIPS = 250;
const MAX_EXPORT_CAPTIONS = 5000;
const MAX_EXPORT_BYTES = 8 * 1024 * 1024;
const LEGACY_EXPORT_LIMIT = 24;

type ExportCaption = {
  segmentId: string;
  startTsNs: string;
  caption: string | null;
  captionNotNeeded: boolean;
  originalCaption?: string | null;
};
type ExportClip = {
  clipId: string;
  recordingId?: string;
  segments: ExportCaption[];
};
type ExportRow = {
  staff: boolean;
  clips: ExportClip[];
  captionCount: number;
  editCount: number;
  legacy: (BoundClipResult & {
    edits: { segmentId: string; text: string | null; notNeeded: boolean }[];
  })[];
};

function exportTooLarge(): never {
  throw new CatalogError(
    "invalid_request",
    "Too many captions to download. Narrow the dataset filters.",
  );
}

/** Resolve all matching clips in a single catalog snapshot, independent of page size. */
export async function exportReviewDatasetCaptions(
  pool: Queryable,
  input: ReviewDatasetSearchOptions,
  legacyReader: () => AnnotationDeps["reader"],
): Promise<string> {
  const parameters = reviewFilterParameters(input);
  const id = uuid(parameters[1], "datasetId");
  const {
    rows: [row],
  } = await executeSql<ExportRow>(pool, CAPTION_EXPORT, [
    ...parameters,
    MAX_EXPORT_CLIPS + 1,
    usesStaffFilters(parameters),
    MAX_EXPORT_CAPTIONS + 1,
  ]);
  if (!row) throw new CatalogError("not_found", "Dataset not found");
  if (
    row.clips.length > MAX_EXPORT_CLIPS ||
    row.captionCount > MAX_EXPORT_CAPTIONS ||
    row.editCount > MAX_EXPORT_CAPTIONS ||
    row.legacy.length > LEGACY_EXPORT_LIMIT
  )
    exportTooLarge();

  // Pre-index results still have verified annotation artifacts.
  if (row.legacy.length) {
    const reader = legacyReader();
    const deadline = Date.now() + 45_000;
    const deps: AnnotationDeps = {
      pool,
      reader: {
        read(key, maxBytes) {
          if (Date.now() >= deadline)
            throw new CatalogError(
              "conflict",
              "The caption download timed out. Narrow the dataset filters.",
            );
          return reader.read(key, maxBytes);
        },
      },
    };
    const byId = new Map(row.clips.map((clip) => [clip.clipId, clip]));
    let captionCount = row.captionCount;
    for (const binding of row.legacy) {
      const doc = await loadBoundClipAnnotations(deps, binding);
      if (!doc)
        throw new CatalogError(
          "conflict",
          "The selected result changed. Try the download again.",
        );
      const edits = new Map(
        binding.edits.map((edit) => [edit.segmentId, edit]),
      );
      const originals = new Map(
        doc.captions?.rows
          .filter((caption) => caption.status === "complete")
          .map((caption) => [caption.segment_id, caption.text] as const),
      );
      const clip = byId.get(binding.clipId)!;
      for (const segment of doc.segments?.rows ?? []) {
        if (segment.status !== "ok") continue;
        if (++captionCount > MAX_EXPORT_CAPTIONS) exportTooLarge();
        const segmentId = segment.segment_id;
        const original = originals.get(segmentId) ?? null;
        const edit = edits.get(segmentId);
        const omitted = edit?.notNeeded ?? false;
        clip.segments.push({
          segmentId,
          startTsNs: segment.start.timestamp_ns,
          caption: omitted ? null : (edit?.text ?? original),
          captionNotNeeded: omitted,
          ...(row.staff ? { originalCaption: original } : {}),
        });
      }
    }
  }
  const body = JSON.stringify({ datasetId: id, clips: row.clips });
  if (Buffer.byteLength(body) > MAX_EXPORT_BYTES) exportTooLarge();
  return body;
}
