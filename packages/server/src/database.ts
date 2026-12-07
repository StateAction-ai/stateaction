import { DrizzleQueryError } from "drizzle-orm/errors";
import { drizzle } from "drizzle-orm/node-postgres";
import { SQL } from "drizzle-orm";
import type pg from "pg";

export function rethrowQueryError(error: unknown): never {
  throw error instanceof DrizzleQueryError ? (error.cause ?? error) : error;
}

export async function executeSql<
  Row extends pg.QueryResultRow = pg.QueryResultRow,
>(
  client: Pick<pg.ClientBase, "query">,
  statement: SQL | string,
  parameters: unknown[] = [],
): Promise<pg.QueryResult<Row>> {
  try {
    const query =
      typeof statement === "string"
        ? new NumberedStatement(statement, parameters)
        : statement;
    // Keep pg's result parsers for explicit SQL. Drizzle's typed builders
    // decode through their column definitions and use the original client.
    const executor = {
      query: ({ text }: pg.QueryConfig, values: unknown[]) =>
        client.query<Row>(text, values),
    } as pg.Client;
    return (await drizzle(executor).execute(query)) as pg.QueryResult<Row>;
  } catch (error) {
    rethrowQueryError(error);
  }
}

class NumberedStatement extends SQL {
  constructor(
    private readonly text: string,
    private readonly parameters: unknown[],
  ) {
    super([]);
  }

  override toQuery() {
    return { sql: this.text, params: this.parameters };
  }
}
