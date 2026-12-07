import type { DBAdapterInstance, DBTransactionAdapter } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";
import * as schema from "../db/schema/auth.js";

function withoutQueryParameters<Args extends unknown[], Result>(
  operation: (...args: Args) => Promise<Result>,
) {
  return async (...args: Args): Promise<Result> => {
    try {
      return await operation(...args);
    } catch (error) {
      if (error instanceof DrizzleQueryError)
        throw new Error("Authentication database query failed");
      throw error;
    }
  };
}

function redactQueries(adapter: DBTransactionAdapter): DBTransactionAdapter {
  return Object.assign(adapter, {
    create: withoutQueryParameters(adapter.create),
    findOne: withoutQueryParameters(adapter.findOne),
    findMany: withoutQueryParameters(adapter.findMany),
    count: withoutQueryParameters(adapter.count),
    update: withoutQueryParameters(adapter.update),
    updateMany: withoutQueryParameters(adapter.updateMany),
    delete: withoutQueryParameters(adapter.delete),
    deleteMany: withoutQueryParameters(adapter.deleteMany),
    consumeOne: withoutQueryParameters(adapter.consumeOne),
    incrementOne: withoutQueryParameters(adapter.incrementOne),
  });
}

export function createAuthDatabase(pool: pg.Pool): DBAdapterInstance {
  const adapterFor = drizzleAdapter(drizzle(pool), {
    provider: "pg",
    schema,
    transaction: true,
  });
  return (options) => {
    const adapter = adapterFor(options);
    const transaction = adapter.transaction;
    adapter.transaction = withoutQueryParameters((work) =>
      transaction((tx) => work(redactQueries(tx))),
    );
    redactQueries(adapter);
    return adapter;
  };
}
