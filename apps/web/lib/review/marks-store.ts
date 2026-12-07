import type { SegmentMarkCommand } from "@stateaction/contracts";
import {
  decodeReviewCommandSuccess,
  decodeReviewSegmentMarks,
  encodeSegmentMarkCommand,
  REVIEW_COMMAND_MEDIA_TYPE,
} from "@stateaction/contracts/review-commands";
import { rowOf, type SegmentMarkRow } from "./marks.ts";

/**
 * Where marks are kept. The API store talks to the staff routes of SA-99; the
 * in-memory store backs fixture data (no accepted job exists to pin a mark
 * to) and is labelled as such by the page.
 */
export type MarksListing = {
  jobId: string | null;
  segmentsSha256: string | null;
  marks: SegmentMarkRow[];
};

export type PostResult =
  | { ok: true; row: SegmentMarkRow }
  | { ok: false; code: FailCode; message: string };

export interface MarksStore {
  load(): Promise<MarksListing>;
  post(segmentId: string, command: SegmentMarkCommand): Promise<PostResult>;
}

const TIMEOUT_MS = 15_000;
const HEADERS = {
  Accept: REVIEW_COMMAND_MEDIA_TYPE,
  "Content-Type": REVIEW_COMMAND_MEDIA_TYPE,
  "X-StateAction-Client": "web",
} as const;

type FailCode = "conflict" | "forbidden" | "invalid" | "unavailable";
const COPY: Record<FailCode, string> = {
  conflict:
    "Another mark or a new result arrived first. Marks were reloaded; choose again.",
  forbidden: "Only staff can record marks.",
  invalid: "The mark was not accepted.",
  unavailable: "Marks are unavailable right now. Try again.",
};

const fail = (code: FailCode): PostResult => ({
  ok: false,
  code,
  message: COPY[code],
});

export function apiMarksStore(
  recordingId: string,
  jobId?: string,
  selection?: { clipId: string; revision: number },
): MarksStore {
  const base = "/api/v1/recordings/" + encodeURIComponent(recordingId);
  const postQuery = selection
    ? "?" +
      new URLSearchParams({
        clip: selection.clipId,
        selection: String(selection.revision),
      })
    : "";
  return {
    async load() {
      const response = await fetch(
        `${base}/segment-marks?version=2${jobId ? `&run=${encodeURIComponent(jobId)}` : ""}`,
        {
          headers: { Accept: REVIEW_COMMAND_MEDIA_TYPE + ", application/json" },
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!response.ok) throw new Error(`marks failed: ${response.status}`);
      const data: MarksListing =
        response.headers
          .get("content-type")
          ?.split(";", 1)[0]
          ?.trim()
          .toLowerCase() === REVIEW_COMMAND_MEDIA_TYPE
          ? decodeReviewSegmentMarks(
              new Uint8Array(await response.arrayBuffer()),
            )
          : ((await response.json()) as { data: MarksListing }).data;
      return {
        jobId: data.jobId,
        segmentsSha256: data.segmentsSha256,
        marks: data.marks.map(rowOf),
      };
    },
    async post(segmentId, command) {
      const response = await fetch(
        `${base}/segments/${encodeURIComponent(segmentId)}/marks${postQuery}`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          headers: HEADERS,
          body: encodeSegmentMarkCommand(command),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      ).catch(() => null);
      if (!response) return fail("unavailable");
      if (response.status === 403 || response.status === 401)
        return fail("forbidden");
      if (response.status === 409) return fail("conflict");
      if (response.status === 404 || response.status === 422)
        return fail("invalid");
      if (!response.ok) return fail("unavailable");
      try {
        const mark = decodeReviewCommandSuccess(
          "mark",
          new Uint8Array(await response.arrayBuffer()),
        );
        return { ok: true, row: rowOf(mark) };
      } catch {
        return fail("unavailable");
      }
    },
  };
}

/** Fixture-only store: same revision rules as the database, kept in memory. */
export function memoryMarksStore(
  jobId: string,
  segmentsSha256: string,
): MarksStore {
  const rows = new Map<string, SegmentMarkRow>();
  return {
    async load() {
      return { jobId, segmentsSha256, marks: [...rows.values()] };
    },
    async post(segmentId, command) {
      const current = rows.get(segmentId);
      if ((current?.revision ?? 0) !== command.expectedRevision)
        return fail("conflict");
      const row: SegmentMarkRow = {
        segmentId,
        revision: command.expectedRevision + 1,
        verdict: command.verdict,
        issueType:
          command.verdict === "issue" ? (command.issueType ?? null) : null,
        note: command.note ?? null,
        createdAt: new Date().toISOString(),
      };
      rows.set(segmentId, row);
      return { ok: true, row };
    },
  };
}
