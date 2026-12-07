import assert from "node:assert/strict";
import { test } from "node:test";
import { is, SQL } from "drizzle-orm";
import {
  getTableConfig,
  PgDialect,
  PgTable,
  type PgColumn,
} from "drizzle-orm/pg-core";
import * as access from "../src/db/schema/access.js";
import * as auth from "../src/db/schema/auth.js";
import * as datasets from "../src/db/schema/datasets.js";
import * as files from "../src/db/schema/files.js";
import * as jobs from "../src/db/schema/jobs.js";
import * as recordings from "../src/db/schema/recordings.js";
import * as review from "../src/db/schema/review.js";
import { freshDatabase } from "./harness.js";

type Column = {
  name: string;
  type: string;
  notNull: boolean;
  defaultExpression: string | null;
  generated: boolean;
};

type DatabaseColumn = Column & {
  table: string;
  keyOrder: number | null;
};

const dialect = new PgDialect();

function defaultExpression(column: PgColumn): string | null {
  const value = column.default;
  if (value === undefined) return null;
  if (is(value, SQL)) {
    const query = dialect.sqlToQuery(value);
    assert.deepEqual(query.params, [], `bound default on ${column.name}`);
    return query.sql;
  }
  const type = column.getSQLType();
  if (type === "json" || type === "jsonb")
    return `${dialect.escapeString(JSON.stringify(value))}::${type}`;
  if (typeof value === "string")
    return `${dialect.escapeString(value)}::${type}`;
  return String(value);
}

test("Drizzle table models match the migrated PostgreSQL columns and keys", async (t) => {
  const tables = [access, auth, datasets, files, jobs, recordings, review]
    .flatMap((schema) => Object.values(schema))
    .filter((value) => is(value, PgTable))
    .map((table) => getTableConfig(table));
  const names = tables.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length, "duplicate table model");

  const db = await freshDatabase();
  try {
    const { rows } = await db.owner.query<DatabaseColumn>(
      `SELECT t.relname AS "table", a.attname AS name,
        format_type(a.atttypid, a.atttypmod) AS type,
        a.attnotnull AS "notNull",
        CASE WHEN a.attgenerated = '' THEN pg_get_expr(d.adbin, d.adrelid)
        END AS "defaultExpression",
        (a.attgenerated <> '') AS generated,
        key.ordinality::int AS "keyOrder"
      FROM pg_class t
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = t.oid
      LEFT JOIN pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum
      LEFT JOIN pg_index p ON p.indrelid = t.oid AND p.indisprimary
      LEFT JOIN LATERAL unnest(p.indkey) WITH ORDINALITY AS key(number, ordinality)
        ON key.number = a.attnum
      WHERE n.nspname = 'public' AND t.relname = ANY($1::text[])
        AND a.attnum > 0 AND NOT a.attisdropped`,
      [names],
    );

    const byName = (a: Column, b: Column) => a.name.localeCompare(b.name);
    for (const table of tables) {
      await t.test(table.name, () => {
        const actual = rows.filter((row) => row.table === table.name);
        const columns = table.columns.map(
          (column): Column => ({
            name: column.name,
            type: column.getSQLType().replace(/,\s+/g, ","),
            notNull: column.notNull,
            defaultExpression: defaultExpression(column),
            generated: Boolean(column.generated),
          }),
        );
        assert.deepEqual(
          columns.sort(byName),
          actual
            .map(({ name, type, notNull, defaultExpression, generated }) => ({
              name,
              type,
              notNull,
              defaultExpression,
              generated,
            }))
            .sort(byName),
          `${table.name} columns`,
        );
        const primaryKey = [
          ...table.columns.filter((column) => column.primary),
          ...table.primaryKeys.flatMap((key) => key.columns),
        ].map((column) => column.name);
        assert.deepEqual(
          primaryKey,
          actual
            .flatMap(({ name, keyOrder }) =>
              keyOrder === null ? [] : [{ name, keyOrder }],
            )
            .sort((a, b) => a.keyOrder - b.keyOrder)
            .map(({ name }) => name),
          `${table.name} primary key`,
        );
      });
    }
  } finally {
    await db.close();
  }
});
