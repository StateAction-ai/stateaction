// Browser-safe codec of the review write commands: no validator or schema
// registry is imported, so client bundles stay small. Decoded commands are
// unvalidated; the server checks them against the same JSON contracts.
import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import {
  CaptionCorrectionCommandSchema,
  ReviewCommandSuccessSchema,
  ReviewDecisionCommandSchema,
  SegmentMarkAppendSchema,
  ReviewReadSuccessSchema,
  type CaptionCorrectionRecord,
} from "./proto/review_commands_pb.js";
import type {
  SegmentMark,
  SegmentMarkCommand,
  SegmentMarkRow,
  SegmentMarks,
} from "./types.js";

export const REVIEW_COMMAND_MEDIA_TYPE = "application/x-protobuf";

type Pin = {
  jobId: string;
  resultManifestSha256: string;
  selectionRevision: number;
};

export type ReviewDecisionCommandBody = Pin & {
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

export type CaptionCorrectionCommandBody = Pin & {
  correctionId: string;
  segmentsSha256: string;
  expectedRevision: number;
  expectedMarkRevision: number;
} & ({ action: "edit"; text: string } | { action: "omit" | "undo" });

export type ReviewCommandReceipts = {
  decision: {
    reviewRevision: number;
    review: {
      revision: number;
      decision: "approved" | "rejected" | "reopened";
      taskLabel: string | null;
      notes: string | null;
      reviewedAt: string;
    } | null;
    added: string[];
    removed: string[];
    datasetRevisions: Record<string, number>;
    replayed: boolean;
  };
  caption: {
    correction: {
      correctionId: string;
      segmentId: string;
      revision: number;
      markRevision: number;
      text: string | null;
      notNeeded: boolean;
      undoRevision: number | null;
      reviewerName: string;
      createdAt: string;
    };
    replayed: boolean;
  };
  mark: SegmentMark;
};

export type ReviewCommandKind = keyof ReviewCommandReceipts;

const read = <Schema extends DescMessage>(schema: Schema, bytes: Uint8Array) =>
  fromBinary(schema, bytes, { readUnknownFields: false });

/** Drop absent optional fields so the projection equals the JSON command. */
const present = (value: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  );

function decisionAction(
  command: ReviewDecisionCommandBody,
): NonNullable<MessageInitShape<typeof ReviewDecisionCommandSchema>["action"]> {
  switch (command.action) {
    case "add": {
      const { taskLabel, notes, datasetRevisions } = command;
      return {
        case: command.action,
        value: {
          taskLabel,
          datasetRevisions,
          ...(notes === undefined ? {} : { notes }),
        },
      };
    }
    case "remove":
      return {
        case: command.action,
        value: {
          datasetId: command.datasetId,
          expectedDatasetRevision: command.expectedDatasetRevision,
        },
      };
    case "reject":
      return { case: command.action, value: { reason: command.reason } };
    case "restore":
      return { case: command.action, value: {} };
    case "undo":
      return {
        case: command.action,
        value: { targetCommandId: command.targetCommandId },
      };
  }
}

export function encodeReviewDecisionCommand(
  command: ReviewDecisionCommandBody,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    ReviewDecisionCommandSchema,
    create(ReviewDecisionCommandSchema, {
      commandId: command.commandId,
      expectedReviewRevision: command.expectedReviewRevision,
      jobId: command.jobId,
      resultManifestSha256: command.resultManifestSha256,
      selectionRevision: command.selectionRevision,
      action: decisionAction(command),
    }),
  );
}

export function decodeReviewDecisionCommand(bytes: Uint8Array): unknown {
  const { action, ...pin } = read(ReviewDecisionCommandSchema, bytes);
  const { $typeName: _, ...fields } = pin;
  if (action.case === undefined) return present(fields);
  const { $typeName: __, ...value } = action.value;
  return present({ ...fields, action: action.case, ...present(value) });
}

export function encodeCaptionCorrectionCommand(
  command: CaptionCorrectionCommandBody,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    CaptionCorrectionCommandSchema,
    create(CaptionCorrectionCommandSchema, {
      correctionId: command.correctionId,
      segmentsSha256: command.segmentsSha256,
      expectedRevision: command.expectedRevision,
      expectedMarkRevision: command.expectedMarkRevision,
      jobId: command.jobId,
      resultManifestSha256: command.resultManifestSha256,
      selectionRevision: command.selectionRevision,
      action:
        command.action === "edit"
          ? { case: "edit", value: { text: command.text } }
          : { case: command.action, value: {} },
    }),
  );
}

export function decodeCaptionCorrectionCommand(bytes: Uint8Array): unknown {
  const {
    action,
    $typeName: _,
    ...fields
  } = read(CaptionCorrectionCommandSchema, bytes);
  return present({
    ...fields,
    ...(action.case === undefined ? {} : { action: action.case }),
    ...(action.case === "edit" ? { text: action.value.text } : {}),
  });
}

export function encodeSegmentMarkCommand(
  command: SegmentMarkCommand,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    SegmentMarkAppendSchema,
    create(SegmentMarkAppendSchema, command),
  );
}

export function decodeSegmentMarkCommand(bytes: Uint8Array): unknown {
  const { $typeName: _, ...fields } = read(SegmentMarkAppendSchema, bytes);
  return present(fields);
}

export function encodeReviewCommandSuccess<K extends ReviewCommandKind>(
  kind: K,
  data: ReviewCommandReceipts[K],
  requestId: string,
): Uint8Array<ArrayBuffer> {
  // Protobuf carries an absent field for each JSON null.
  const value = JSON.parse(
    JSON.stringify(data, (_, field) => (field === null ? undefined : field)),
  );
  return toBinary(
    ReviewCommandSuccessSchema,
    create(ReviewCommandSuccessSchema, {
      requestId,
      data: { case: kind, value },
    }),
  );
}

export function decodeReviewCommandSuccess<K extends ReviewCommandKind>(
  kind: K,
  bytes: Uint8Array,
): ReviewCommandReceipts[K] {
  const { data } = read(ReviewCommandSuccessSchema, bytes);
  const invalid = () => new Error("Unexpected review command reply");
  if (data.case !== kind) throw invalid();
  if (data.case === "decision") {
    const { $typeName: _, review, ...receipt } = data.value;
    return {
      ...receipt,
      review: review
        ? {
            revision: review.revision,
            decision: review.decision,
            taskLabel: review.taskLabel ?? null,
            notes: review.notes ?? null,
            reviewedAt: review.reviewedAt,
          }
        : null,
    } as ReviewCommandReceipts[K];
  }
  if (data.case === "caption") {
    const row = data.value.correction;
    if (!row) throw invalid();
    return {
      correction: correctionRecord(row),
      replayed: data.value.replayed,
    } as ReviewCommandReceipts[K];
  }
  const { $typeName: _, ...mark } = data.value;
  return {
    ...mark,
    issueType: mark.issueType ?? null,
    note: mark.note ?? null,
  } as ReviewCommandReceipts[K];
}

type Correction = ReviewCommandReceipts["caption"]["correction"];
type MarkRow = SegmentMarkRow & {
  originJobId?: string;
  originRevision?: number;
};
export type ReviewSegmentMarks = Omit<SegmentMarks, "marks"> & {
  marks: MarkRow[];
};

function correctionRecord({
  $typeName: _,
  text,
  undoRevision,
  ...row
}: CaptionCorrectionRecord): Correction {
  return { ...row, text: text ?? null, undoRevision: undoRevision ?? null };
}

function reviewReadData(bytes: Uint8Array) {
  const { requestId, data } = read(ReviewReadSuccessSchema, bytes);
  if (!requestId) throw new Error("Missing review read request ID");
  return data;
}

export function encodeCaptionHistory(rows: Correction[], requestId: string) {
  return toBinary(
    ReviewReadSuccessSchema,
    create(ReviewReadSuccessSchema, {
      requestId,
      data: {
        case: "captionHistory",
        value: {
          corrections: rows.map(({ text, undoRevision, ...row }) => ({
            ...row,
            ...(text === null ? {} : { text }),
            ...(undoRevision === null ? {} : { undoRevision }),
          })),
        },
      },
    }),
  );
}

export function decodeCaptionHistory(bytes: Uint8Array): Correction[] {
  const data = reviewReadData(bytes);
  if (data.case !== "captionHistory" || data.value.corrections.length > 50)
    throw new Error("Invalid caption history reply");
  return data.value.corrections.map(correctionRecord);
}

export function encodeReviewSegmentMarks(
  view: ReviewSegmentMarks,
  requestId: string,
) {
  const { jobId, segmentsSha256, marks, ...counts } = view;
  return toBinary(
    ReviewReadSuccessSchema,
    create(ReviewReadSuccessSchema, {
      requestId,
      data: {
        case: "segmentMarks",
        value: {
          ...counts,
          ...(jobId === null ? {} : { jobId }),
          ...(segmentsSha256 === null ? {} : { segmentsSha256 }),
          marks: marks.map(({ issueType, note, ...row }) => ({
            ...row,
            ...(issueType === null ? {} : { issueType }),
            ...(note === null ? {} : { note }),
          })),
        },
      },
    }),
  );
}

export function decodeReviewSegmentMarks(
  bytes: Uint8Array,
): ReviewSegmentMarks {
  const data = reviewReadData(bytes);
  if (data.case !== "segmentMarks") throw new Error("Invalid marks reply");
  const {
    jobId,
    segmentsSha256,
    segmentCount,
    checkedCount,
    issueCount,
    marks,
  } = data.value;
  return {
    jobId: jobId ?? null,
    segmentsSha256: segmentsSha256 ?? null,
    segmentCount,
    checkedCount,
    issueCount,
    marks: marks.map(
      ({
        segmentId,
        revision,
        verdict,
        issueType,
        note,
        createdAt,
        originJobId,
        originRevision,
      }) => {
        if (verdict !== "good" && verdict !== "issue")
          throw new Error("Invalid mark verdict");
        if (
          issueType !== undefined &&
          issueType !== "boundary" &&
          issueType !== "caption" &&
          issueType !== "hand_pose"
        )
          throw new Error("Invalid mark issue type");
        return {
          segmentId,
          revision,
          verdict,
          issueType: issueType ?? null,
          note: note ?? null,
          createdAt,
          ...(originJobId === undefined ? {} : { originJobId }),
          ...(originRevision === undefined ? {} : { originRevision }),
        };
      },
    ),
  };
}
