# Working with PostgreSQL

Start in the feature directory. Find the function that serves the request or job, then follow it to the query and its integration test. For dataset changes, [dataset mutations](src/datasets/mutations.ts) and the [dataset integration tests](test-integration/datasets.test.ts) are an example.

## Find the table model

All Drizzle table declarations live under [`src/db/schema/`](src/db/schema/). Import the table from its domain module. The query still belongs in the feature that decides which rows to read or write.

| Module                                         | Tables                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| [`auth.ts`](src/db/schema/auth.ts)             | Better Auth users, accounts, sessions, and verification                                |
| [`access.ts`](src/db/schema/access.ts)         | Application role grants                                                                |
| [`recordings.ts`](src/db/schema/recordings.ts) | Recordings, registrations, ingest permissions, admission evidence, and clip plans      |
| [`files.ts`](src/db/schema/files.ts)           | Files, transport claims, and part receipts                                             |
| [`jobs.ts`](src/db/schema/jobs.ts)             | Jobs, stage runs, and recording result selection                                       |
| [`review.ts`](src/db/schema/review.ts)         | Clips, review decisions, clip result selection, caption corrections, and segment marks |
| [`datasets.ts`](src/db/schema/datasets.ts)     | Datasets, membership, and sharing                                                      |

## Change a routine query

Use Drizzle's typed `select`, `insert`, `update`, or `delete` with the existing `pg` pool or transaction client. Project the fields the caller needs. Let Drizzle infer the projection and keep any API formatting at the call site. Ordered [SQL migrations](migrations/) define the database schema, grants, constraints, and triggers.

For example, to add a dataset column, add it in a new migration and declare it in `db/schema/datasets.ts` with the matching SQL type, nullability, and default. Select it where the feature needs it. The [schema integration test](test-integration/drizzle-schema.test.ts) compares modeled columns, default expressions, and primary keys with the migrated database.

To trace a rename, open `renameDatasetRecord`. The transaction checks the staff role, locks the dataset, checks its expected revision, and uses Drizzle to write the new name and revision. The dataset integration test exercises a successful rename and rejects a stale revision.

## Change a search or transaction

Start from the query's caller and trace the SQL in the same feature. In the [review catalog](src/datasets/review-catalog.ts), the [browse and export SQL](src/datasets/review-catalog-sql.ts) share clip selection, caption revision rules, and search filters. Browse returns the page and its counts from the same statement. The caller assembles the card and highlight fields from the viewer-scoped result. When modifying the search, read the [catalog integration tests](test-integration/review-catalog.test.ts) for the staff and customer cases.

Keep bind parameters separate from SQL text. Name the stages of a long query so a reviewer can follow access, selection, ordering and output in order. If two paths share a rule, give it one definition and exercise both callers. For multi-statement writes, keep the transaction visible at the entry point and preserve the lock order and replay behavior. For changes to expensive reads, compare PostgreSQL plans on representative data.

Use [`executeSql`](src/database.ts) for statements kept as SQL. It runs them through Drizzle while retaining the PostgreSQL result types and errors that existing callers depend on. It accepts a Drizzle `sql` statement or trusted SQL text with a separate array of numbered parameters. Keep the latter form for statements shared with an existing query or with multiple references to the same bound parameter. The [catalog transaction helper](src/catalog/catalog.ts) owns connection checkout and release. Migration bootstrap and connection controls use the driver directly.

The [auth database adapter](src/auth/database.ts) keeps bound credentials out of errors Better Auth can log. Low-level role provisioning and privilege probes in the platform scripts, PostgreSQL migrations, and fixture administration use direct driver calls. Application data changes, including the deployment command that grants staff access, use Drizzle.

## Verify locally

Use the bounded PostgreSQL and storage fixtures described in [local CI](../../docs/local-ci.md). With `STATEACTION_LOCAL_FIXTURES` set, the commands below build the shared contracts and run the dataset and review catalog tests. The test creates isolated database fixtures. The restricted `stateaction_app` role exercises the application path.

```sh
agent-resource run -- pnpm --filter @stateaction/contracts build
agent-resource run -- env STATEACTION_REQUIRE_EXTERNAL_FIXTURES=1 bash packages/server/scripts/catalog-integration.sh test-integration/drizzle-schema.test.ts test-integration/datasets.test.ts test-integration/review-catalog.test.ts
```

For auth changes, use `agent-resource run -- env STATEACTION_REQUIRE_EXTERNAL_FIXTURES=1 pnpm --filter @stateaction/server test:auth` with the same fixture environment.
