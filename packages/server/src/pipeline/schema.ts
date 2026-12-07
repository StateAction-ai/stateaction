import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";

export const clipResultSelections = pgTable("clip_result_selections", {
  clipId: uuid("clip_id").notNull(),
  seq: integer("seq").notNull(),
});

export const jobStageRuns = pgTable("job_stage_runs", {
  jobId: uuid("job_id").notNull(),
  stage: text("stage", { enum: ["segment", "caption", "hand_pose"] }).notNull(),
  unknownReason: text("unknown_reason"),
});
