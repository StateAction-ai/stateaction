# API, task and artifact schemas

JSON Schema 2020-12 sources for the contracts. See the [package README](../README.md) for encoding rules, digests, error codes and the versioning policy.

- `common.v1.schema.json`: shared definitions (`uuid`, `authUserId`, `sha256`, `fileSizeBytes`, `byteCount`, `int64Decimal`, `timestampNs`, `clockDomain`, `rfc3339Utc`, `raster`, `timeBase`, roles and job states).
- `common.v2.schema.json` (SA-87): additive shared definitions listed in the catalog `shared` key, including `outputFileRole`, an exact superset of the v1 roles, and the stage, GPU, module, frame-span and producer definitions.
- `http/`, `jobs/`, `artifacts/`, `native/`: one file per contract. The active ones are listed in the unsuffixed `catalog.json`, the one current registry, which is edited in place before v1. `catalog.v1.json` to `catalog.v25.json` are published history, each an exact superset of the one before, and stay immutable. `catalog.json` leaves out `http.output-create.v1`, `http.output-plan.v1`, `jobs.controller-action.v1` and `jobs.job-status.v1`, which have no producer or reader left; their schema files and lock entries stay so older catalogs still load.
- `modules.json` (SA-87): the stage module manifest (`jobs.module-manifest.v1`). It is append-only per `module_id@version` and is pinned per entry by the policy test rather than by the byte lock.
- `schemas.lock.json`: SHA-256 of every numbered file. Numbered files are published and immutable, and the lock only gains entries. `catalog.json` is not in it. Do not add a numbered copy of the catalog for an active edit.
- `platform-verify.v1.schema.json`: the SA-11 foundation probe. It is unchanged and separate from the v1 catalog.

Capture-format schemas belong to the capture contracts (`../capture/`, SA-50).
