import { integer, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey(),
  workflowRunRef: text("workflow_run_ref"),
  executionCallId: text("execution_call_id"),
});

export const recordingResultSelections = pgTable(
  "recording_result_selections",
  {
    recordingId: uuid("recording_id").notNull(),
    seq: integer("seq").notNull(),
    jobId: uuid("job_id").notNull(),
    selectedBy: text("selected_by"),
    reason: text("reason").notNull(),
    kind: text("kind", { enum: ["auto", "manual"] }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.recordingId, table.seq] })],
);
