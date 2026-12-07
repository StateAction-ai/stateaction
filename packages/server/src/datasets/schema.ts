import {
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const datasets = pgTable("datasets", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  revision: integer("revision").notNull().default(1),
  createdBy: text("created_by").notNull(),
  updatedBy: text("updated_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const datasetClips = pgTable(
  "dataset_clips",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id),
    clipId: uuid("clip_id").notNull(),
    addedBy: text("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.datasetId, table.clipId] })],
);
