import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import pg from "pg";
import {
  applyMigrations,
  ensureAppRole,
  grantAppRole,
  loadMigrations,
  migrateDatabase,
} from "../src/migrations.js";
import { claimRole, expectRole } from "./fixture-ledger.js";
import {
  createActors,
  expectCode,
  freshDatabase,
  processedRecording,
  writeArtifact,
} from "./harness.js";
import { fixtureAcceptResult } from "../src/jobs/fixtures.js";
import { depsFor, queuedJob } from "./jobs-harness.js";
import {
  claimControllerLease,
  recordExecutionEvidence,
} from "../src/jobs/service.js";
import {
  claimStage,
  issueStageClaim,
  recordStageRun,
} from "../src/jobs/stages.js";
import { nonce, owner } from "./jobs-harness.js";
import { MODULES, recipe } from "./recipe-harness.js";
import { inTransaction } from "../src/catalog/catalog.js";
import { processRecordingTaskInputV2 } from "../src/admission/job-input.js";
import { requestSha256 } from "@stateaction/contracts";

const TABLES = [
  "access",
  "account",
  "cached_processing_imports",
  "caption_corrections",
  "clips",
  "clip_plans",
  "clip_result_selections",
  "dataset_access",
  "dataset_clips",
  "dataset_review_clip_clearances",
  "dataset_review_clips",
  "dataset_sharing_clearances",
  "dataset_sharing_permissions",
  "datasets",
  "datasets_with_stale_review_clips",
  "dispatch_admission",
  "file_part_receipts",
  "file_transport_claims",
  "files",
  "ingest_permissions",
  "job_effective_execution_status",
  "job_effective_stage_runs",
  "job_execution_evidence",
  "job_graph_file_verifications",
  "job_graph_seals",
  "job_inputs",
  "job_legacy_recipe_nodes",
  "job_legacy_recipe_outputs",
  "job_output_closures",
  "job_output_slots",
  "job_output_verifications",
  "job_recipe_graph_definitions",
  "job_recipe_graphs",
  "job_recipe_nodes",
  "job_recipe_node_claims",
  "job_recipe_node_evidence",
  "job_recipe_node_outputs",
  "job_recipe_node_read_status",
  "job_recipe_node_results",
  "job_result_candidates",
  "job_rerun_copies",
  "job_rerun_plans",
  "job_stage_claims",
  "job_stage_evidence",
  "job_stage_reuse",
  "job_stage_runs",
  "jobs",
  "platform_schema_migrations",
  "recording_admissions",
  "recording_capture_profiles",
  "recording_registrations",
  "recording_result_selections",
  "recording_seals",
  "recordings",
  "review_clips",
  "review_caption_search",
  "review_clip_commands",
  "review_clip_decisions",
  "review_clip_video_backfills",
  "review_result_search",
  "selected_dataset_review_clips",
  "reviews",
  "rerun_spend_authorizations",
  "rerun_spend_reservations",
  "rerun_spend_reconciliations",
  "segment_marks",
  "service_capabilities",
  "session",
  "source_cleanup_proofs",
  "source_copy_confirmations",
  "user",
  "verification",
].sort();

// Published bytes of 001-004 on main (SA-13/15/19). Applied files are immutable;
// 005 (SA-20) is additive.
const PUBLISHED = {
  "001_platform.sql":
    "813b81abb0e51f74d3dd411e54c92c26ed81ecefbc3366736973d3ebf52642a4",
  "002_auth.sql":
    "87b5d6d5bccafde4693e09f351c70a2da47350b42cf08596535cafb5aeab8dce",
  "003_catalog.sql":
    "557ee2b65600b78945d6c0546bb27756a24798f0b118bd59323fbe79bbb1dd5a",
  "004_ingest_admission.sql":
    "59b8ad6efbf2b410f170a617dc53868496a6ef88445cb1586b266b04b6cdcc3e",
  "005_multipart_transport.sql":
    "658c6bb2b445f9519634ce7088c37dbbe9eed3aabf89e2441c4709f9ab737080",
} as const;

const SA150 = [19, 20, 21, 22, 23, 24];
const VERSIONS = [
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  12,
  13,
  14,
  15,
  16,
  17,
  18,
  ...SA150,
  25,
  26,
  27,
];

test("published migrations preserve pinned bytes and SA-150 is additive", async () => {
  const files = await loadMigrations();
  assert.deepEqual(
    files.slice(0, 5).map((m) => [m.name, m.sha256]),
    Object.entries(PUBLISHED),
  );
  assert.equal(files[5]?.name, "006_simulated_capture.sql");
  assert.equal(files[6]?.name, "007_job_admission_claims.sql");
  assert.equal(files[7]?.name, "008_dataset_sharing.sql");
  assert.equal(files[8]?.name, "009_output_acceptance.sql");
  assert.equal(files[9]?.name, "010_source_cleanup_proof.sql");
  assert.equal(files[10]?.name, "011_stage_runs.sql");
  assert.equal(files[11]?.name, "012_segment_marks.sql");
  assert.equal(files[12]?.name, "013_parallel_recipe.sql");
  assert.equal(files[13]?.name, "014_cached_processing_imports.sql");
  assert.equal(files[14]?.name, "015_stage_reruns.sql");
  assert.equal(
    files[14]?.sha256,
    "675c811466586ce3a396ac13c233fd9617415e4171866cb4aad8ab2f58244318",
  );
  assert.equal(files[15]?.name, "016_stage_rerun_guards.sql");
  assert.equal(files[16]?.name, "017_review_clips.sql");
  assert.equal(files[17]?.name, "018_review_clip_decisions.sql");
  assert.deepEqual(
    files.slice(16, 18).map(({ sha256 }) => sha256),
    [
      "e76a2c70cb7f8b0948e672f1d5f54f69512215bcbaeb8d570777939ef717951d",
      "9e3cb72f384aaf144d49133813850d59035b513cd3e96aefa00f6a6b2dc0031e",
    ],
  );
  assert.deepEqual(
    files.slice(18, 24).map(({ name }) => name),
    [
      "019_review_clip_commands.sql",
      "020_review_search.sql",
      "021_clip_stage_reruns.sql",
      "022_capture_profiles.sql",
      "023_review_clip_video.sql",
      "024_hosted_console_reads.sql",
    ],
  );
  assert.equal(files[24]?.name, "025_recipe_graph.sql");
  assert.equal(files[25]?.name, "026_graph_terminal_slot_recovery.sql");
  assert.equal(files[26]?.name, "027_binary_node_receipts.sql");
});

test("migrations apply to an empty database with an unprivileged owner", async () => {
  const db = await freshDatabase({ migrate: false });
  try {
    const owner = await db.owner.query<{
      rolsuper: boolean;
      rolcreatedb: boolean;
    }>(
      "SELECT rolsuper, rolcreatedb FROM pg_roles WHERE rolname = current_user",
    );
    assert.deepEqual(owner.rows[0], { rolsuper: false, rolcreatedb: false });
    const first = await migrateDatabase({ ownerUrl: db.ownerUrl });
    assert.deepEqual(first, {
      applied: VERSIONS,
      alreadyApplied: [],
      adopted: [],
      appRoleGranted: true,
    });
    const tables = await db.owner.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1",
    );
    assert.deepEqual(tables.rows.map((r) => r.table_name).sort(), TABLES);
    assert.ok(!TABLES.includes("releases"), "no releases table in the MVP");
    const second = await migrateDatabase({ ownerUrl: db.ownerUrl });
    assert.deepEqual(second, {
      applied: [],
      alreadyApplied: VERSIONS,
      adopted: [],
      appRoleGranted: true,
    });
    const recorded = await db.owner.query(
      "SELECT version, name, sha256 FROM platform_schema_migrations ORDER BY version",
    );
    const files = await loadMigrations();
    assert.deepEqual(
      recorded.rows,
      files.map((m) => ({
        version: m.version,
        name: m.name,
        sha256: m.sha256,
      })),
    );
    const indexes = await db.owner.query(
      "SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1, 2",
    );
    await writeArtifact("migration-up.json", {
      first,
      second,
      tables: tables.rows.map((r) => r.table_name),
      migrations: recorded.rows,
      indexes: indexes.rows,
    });
  } finally {
    await db.close();
  }
});

test("025 refuses an active execution and leaves the v024 schema intact", async (t) => {
  const db = await freshDatabase({ migrate: false });
  t.after(() => db.close());
  const before = (await loadMigrations()).slice(0, 24);
  await migrateDatabase({ ownerUrl: db.ownerUrl, migrations: before });
  const actors = await createActors(db.owner);
  const { jobId } = await queuedJob({ ...db, actors });
  const task = await processRecordingTaskInputV2(db.app, jobId);
  await inTransaction(db.app, async (tx) => {
    await tx.query(
      `INSERT INTO job_inputs (job_id, source_manifest_sha256, profile_revision, execution_backend,
        code_revision, image_spec_sha256, model_sha256, config_sha256, max_output_files,
        max_output_bytes, max_control_document_bytes, task_input, task_input_sha256)
       VALUES ($1, $2, $3, 'local', $4, $5, $5, $5, 10, 1000000, 100000, $6, $7)`,
      [
        jobId,
        task.sourceManifestSha256,
        task.profileRevision,
        "v024",
        "8".repeat(64),
        task,
        requestSha256(task),
      ],
    );
    await tx.query(
      "UPDATE dispatch_admission SET job_id = $1, admitted_at = now() WHERE slot = 1",
      [jobId],
    );
    await tx.query(
      `UPDATE jobs SET state = 'submitting', admitted_at = now(), dispatch_key = 'job:' || id,
        execution_backend = 'local', execution_deadline = now() + interval '10 minutes' WHERE id = $1`,
      [jobId],
    );
  });
  assert.equal(
    (await db.owner.query("SELECT job_id FROM dispatch_admission")).rows[0]
      .job_id,
    jobId,
  );
  await assert.rejects(
    migrateDatabase({ ownerUrl: db.ownerUrl }),
    /recipe migration blocked: 1 slot holders/,
  );
  assert.deepEqual(
    (
      await db.owner.query(
        "SELECT max(version) AS version FROM platform_schema_migrations",
      )
    ).rows,
    [{ version: 24 }],
  );
  assert.deepEqual(
    (
      await db.owner.query(
        "SELECT to_regclass('job_legacy_recipe_nodes') AS history",
      )
    ).rows,
    [{ history: null }],
  );
});

test("025 history is readable by the app role and direct writes are refused", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  assert.deepEqual(
    (await db.app.query("SELECT * FROM job_legacy_recipe_nodes")).rows,
    [],
  );
  await assert.rejects(db.app.query("DELETE FROM job_legacy_recipe_nodes"), {
    code: "42501",
  });
  await assert.rejects(
    db.app.query("SELECT stateaction_grant_recipe_graph_history(current_user)"),
    { code: "42501" },
  );
});

test("025 maps a v024 failed run only after its exact stage evidence is recorded", async (t) => {
  const db = await freshDatabase({ migrate: false });
  t.after(() => db.close());
  const migrations = await loadMigrations();
  await migrateDatabase({
    ownerUrl: db.ownerUrl,
    migrations: migrations.slice(0, 24),
  });
  const actors = await createActors(db.owner);
  const { jobId } = await queuedJob({ ...db, actors });
  const definition = recipe();
  const task = {
    ...(await processRecordingTaskInputV2(db.app, jobId)),
    schemaVersion: 3,
    recipe: definition,
    recipeSha256: requestSha256(definition),
  };
  await inTransaction(db.app, async (tx) => {
    await tx.query(
      `INSERT INTO job_inputs (job_id,source_manifest_sha256,profile_revision,execution_backend,
         code_revision,image_spec_sha256,model_sha256,config_sha256,max_output_files,
         max_output_bytes,max_control_document_bytes,task_input,task_input_sha256)
       VALUES ($1,$2,$3,'local','v024',$4,$4,$4,64,1000000,100000,$5,$6)`,
      [
        jobId,
        task.sourceManifestSha256,
        task.profileRevision,
        "8".repeat(64),
        task,
        requestSha256(task),
      ],
    );
    await tx.query(
      "UPDATE dispatch_admission SET job_id = $1, admitted_at = now() WHERE slot = 1",
      [jobId],
    );
    await tx.query(
      `UPDATE jobs SET state = 'submitting', admitted_at = now(), dispatch_key = 'job:' || id,
        execution_backend = 'local', execution_deadline = now() + interval '30 minutes',
        recipe = $2, recipe_sha256 = $3 WHERE id = $1`,
      [jobId, definition, task.recipeSha256],
    );
  });
  const deps = depsFor({ ...db, actors, signed: [] });
  const leaseOwner = owner();
  assert.equal(
    (
      await claimControllerLease(deps, {
        jobId,
        runRef: "v024-run",
        owner: leaseOwner,
      })
    ).granted,
    true,
  );
  const claim = await issueStageClaim(deps, {
    jobId,
    owner: leaseOwner,
    stage: "segment",
  });
  assert.equal(claim.state, "recorded");
  if (claim.state !== "recorded") assert.fail("expected a stage bootstrap");
  const callId = "local-v024-stage";
  await claimStage(deps, {
    jobId,
    bootstrapToken: claim.bootstrapToken,
    invocationNonce: nonce(),
    executor: { kind: "local", localExecutionRef: callId },
  });
  await assert.rejects(
    migrateDatabase({ ownerUrl: db.ownerUrl }),
    /1 unsettled claims/,
  );
  const exact = {
    jobId,
    recordedBy: leaseOwner,
    evidence: { kind: "local_child_reaped", executionRef: callId } as const,
  };
  await recordExecutionEvidence(deps, exact);
  const receipt = {
    schemaVersion: 1 as const,
    jobId,
    stage: "segment" as const,
    module: MODULES.segment,
    status: "failed" as const,
    errorCode: "fixture_failure",
    outputs: [],
    counts: {},
    gpu: { requestedType: "none" as const, observedType: null },
    startedAt: "2026-11-22T10:00:00Z",
    finishedAt: "2026-11-22T10:01:00Z",
  };
  await recordStageRun(deps, {
    jobId,
    owner: leaseOwner,
    stage: "segment",
    state: "failed",
    module: MODULES.segment,
    callId,
    errorCode: receipt.errorCode,
    receipt,
  });
  await db.app.query(
    "UPDATE jobs SET state = 'failed', finished_at = now() WHERE id = $1",
    [jobId],
  );
  assert.equal((await recordExecutionEvidence(deps, exact)).slotReleased, true);
  const source = () =>
    db.app.query(
      `SELECT i.task_input, i.task_input_sha256, s.receipt, s.receipt_sha256, e.execution_ref
     FROM job_inputs i JOIN job_stage_runs s USING(job_id) JOIN job_stage_evidence e USING (job_id,stage)
     WHERE i.job_id = $1`,
      [jobId],
    );
  const before = (await source()).rows;
  assert.equal(before[0].receipt_sha256, requestSha256(receipt));
  assert.deepEqual(
    (await migrateDatabase({ ownerUrl: db.ownerUrl })).applied,
    [25, 26, 27],
  );
  assert.deepEqual((await source()).rows, before);
  assert.deepEqual(
    (
      await db.app.query(
        `SELECT job_id, node_id, scope, admitted_spec, execution_job_id, original_receipt_sha256
     FROM job_legacy_recipe_nodes WHERE job_id = $1`,
        [jobId],
      )
    ).rows,
    [
      {
        job_id: jobId,
        node_id: "segment",
        scope: "recording",
        admitted_spec: definition.stages[0],
        execution_job_id: jobId,
        original_receipt_sha256: requestSha256(receipt),
      },
    ],
  );
  assert.equal(
    (
      await db.app.query(
        "SELECT 1 FROM job_legacy_recipe_outputs WHERE job_id = $1",
        [jobId],
      )
    ).rowCount,
    0,
  );
});

test("015–025 preserve populated legacy records, review selection and exact file identities", async (t) => {
  const db = await freshDatabase({ migrate: false });
  t.after(() => db.close());
  const migrations = await loadMigrations();
  await migrateDatabase({
    ownerUrl: db.ownerUrl,
    migrations: migrations.slice(0, 6),
  });
  const actors = await createActors(db.owner);
  const pre007 = await queuedJob(
    { ...db, actors },
    "process_recording",
    async (app, input) => {
      await app.query(
        `INSERT INTO recordings (
          id, owner_user_id, client_recording_id, capture_format, rgb_profile, started_at, device
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          input.recordingId,
          input.ownerUserId,
          input.clientRecordingId,
          input.captureFormat,
          input.rgbProfile,
          input.startedAt,
          input.device,
        ],
      );
    },
  );
  await db.owner.query(
    `UPDATE jobs SET state = 'failed', finished_at = now(),
       invocation_nonce = $2, execution_call_id = 'local-pre-007' WHERE id = $1`,
    [pre007.jobId, "n".repeat(43)],
  );
  await migrateDatabase({
    ownerUrl: db.ownerUrl,
    migrations: migrations.slice(0, 14),
  });
  const result = await processedRecording(db.app, actors, 1);
  const { jobId, recordingId } = result;
  await fixtureAcceptResult(db.owner, db.app, {
    jobId,
    manifestFileId: result.manifestFileId,
    manifestSha256: result.manifestSha256,
    clips: result.clips,
  });
  const client = await db.owner.connect();
  try {
    await client.query("BEGIN");
    const rows = async () =>
      (
        await client.query(
          `SELECT to_jsonb(j) - ARRAY['derived_from_job_id','clip_id'] AS job, to_jsonb(r) AS recording,
              pg_relation_filenode('public.jobs'::regclass)::text AS filenode
       FROM jobs j JOIN recordings r ON r.id = j.recording_id WHERE j.id = ANY($1::uuid[])
       ORDER BY j.id`,
          [[jobId, pre007.jobId]],
        )
      ).rows;
    const guards = async () =>
      (
        await client.query(
          "SELECT tgrelid, tgname, tgenabled FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgrelid, tgname",
        )
      ).rows;
    const before = await rows();
    const grandfathered = before.find(
      (row) => row.job.id === pre007.jobId,
    )?.job;
    assert.equal(grandfathered.state, "failed");
    assert.equal(grandfathered.admitted_at, null);
    assert.equal(grandfathered.claimed_at, null);
    assert.equal(grandfathered.invocation_nonce, "n".repeat(43));
    const enabled = await guards();
    assert.deepEqual(
      (await applyMigrations(client, migrations.slice(0, 16))).applied,
      [15, 16],
    );
    await client.query(
      `INSERT INTO recording_result_selections (recording_id, seq, job_id, selected_by, reason, kind)
       VALUES ($1, 2, $2, $3, 'Manual selection before migration', 'manual')`,
      [recordingId, jobId, actors.staff],
    );
    assert.deepEqual(
      (await applyMigrations(client, migrations.slice(0, 24))).applied,
      [17, 18, ...SA150],
    );
    assert.deepEqual(await rows(), before);
    const after = await guards();
    for (const old of enabled)
      assert.ok(
        after.some((guard) => JSON.stringify(guard) === JSON.stringify(old)),
      );
    assert.deepEqual(
      (
        await client.query(
          "SELECT job_id, seq FROM recording_result_selections WHERE recording_id = $1 ORDER BY seq",
          [recordingId],
        )
      ).rows,
      [
        { job_id: jobId, seq: 1 },
        { job_id: jobId, seq: 2 },
      ],
    );
    const { rows: clipHistory } = await client.query(
      `SELECT job_id, seq, selected_by, kind FROM clip_result_selections WHERE clip_id = $1 ORDER BY seq`,
      [recordingId],
    );
    assert.deepEqual(clipHistory, [
      { job_id: jobId, seq: 1, selected_by: null, kind: "auto" },
      { job_id: jobId, seq: 2, selected_by: actors.staff, kind: "manual" },
    ]);
    const { rows: oldClip } = await client.query(
      "SELECT id, live_job_id, selected_job_id FROM review_clips WHERE recording_id = $1",
      [pre007.recordingId],
    );
    assert.deepEqual(oldClip, [
      {
        id: pre007.recordingId,
        live_job_id: pre007.jobId,
        selected_job_id: null,
      },
    ]);
    const { rows: restoredChecks } = await client.query(
      `SELECT conname, convalidated FROM pg_constraint WHERE conrelid = 'jobs'::regclass
       AND conname IN ('jobs_admission_complete', 'jobs_claim_complete') ORDER BY conname`,
    );
    assert.deepEqual(restoredChecks, [
      { conname: "jobs_admission_complete", convalidated: false },
      { conname: "jobs_claim_complete", convalidated: false },
    ]);
    assert.deepEqual(
      (
        await client.query(
          "SELECT id, live_job_id, selected_job_id FROM review_clips WHERE recording_id = $1",
          [recordingId],
        )
      ).rows,
      [{ id: recordingId, live_job_id: jobId, selected_job_id: jobId }],
    );
    const inventory = async () =>
      (
        await client.query(
          "SELECT to_jsonb(f) AS file FROM files f WHERE f.recording_id = $1 ORDER BY f.id",
          [recordingId],
        )
      ).rows;
    const savedFiles = await inventory();
    assert.ok(savedFiles.length > 0);
    assert.deepEqual(
      (await applyMigrations(client, migrations)).applied,
      [25, 26, 27],
    );
    assert.deepEqual(await rows(), before);
    assert.deepEqual(await inventory(), savedFiles);
    assert.deepEqual(
      (
        await client.query(
          "SELECT job_id, seq, selected_by, kind FROM clip_result_selections WHERE clip_id = $1 ORDER BY seq",
          [recordingId],
        )
      ).rows,
      clipHistory,
    );
    assert.equal(
      (
        await client.query(
          "SELECT 1 FROM job_legacy_recipe_nodes WHERE job_id = ANY($1::uuid[])",
          [[jobId, pre007.jobId]],
        )
      ).rowCount,
      0,
      "unattributed legacy jobs stay readable without a fabricated node",
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("applied migrations are immutable and a failed run changes nothing", async () => {
  const db = await freshDatabase();
  try {
    const files = await loadMigrations();
    const edited = files.map((m) =>
      m.version === 3 ? { ...m, sha256: "0".repeat(64) } : m,
    );
    await assert.rejects(
      migrateDatabase({ ownerUrl: db.ownerUrl, migrations: edited }),
      /changed; add a new migration/,
    );
    const broken = [
      ...files,
      {
        version: files.length + 1,
        name: "016_broken.sql",
        sha256: "f".repeat(64),
        sql: "CREATE TABLE releases (id uuid); SELECT 1/0;",
      },
    ];
    await assert.rejects(
      migrateDatabase({ ownerUrl: db.ownerUrl, migrations: broken }),
      /division by zero/,
    );
    const left = await db.owner.query(
      "SELECT to_regclass('releases') AS t, max(version) AS v FROM platform_schema_migrations",
    );
    assert.deepEqual(left.rows[0], { t: null, v: files.length });
  } finally {
    await db.close();
  }
});

test("a database bootstrapped by the original 001-only migrate adopts its checksum", async () => {
  const db = await freshDatabase({ migrate: false });
  try {
    const legacy = await readFile(
      new URL("../migrations/001_platform.sql", import.meta.url),
      "utf8",
    );
    await db.owner.query(legacy);
    const report = await migrateDatabase({ ownerUrl: db.ownerUrl });
    assert.deepEqual(report, {
      applied: VERSIONS.slice(1),
      alreadyApplied: [1],
      adopted: [1],
      appRoleGranted: true,
    });
  } finally {
    await db.close();
  }
});

test("concurrent migrators serialize and apply each version once", async () => {
  const db = await freshDatabase({ migrate: false });
  try {
    const count = (await loadMigrations()).length;
    const reports = await Promise.all(
      Array.from({ length: 4 }, () =>
        migrateDatabase({ ownerUrl: db.ownerUrl }),
      ),
    );
    assert.equal(reports.filter((r) => r.applied.length === count).length, 1);
    assert.equal(
      reports.filter((r) => r.alreadyApplied.length === count).length,
      3,
    );
  } finally {
    await db.close();
  }
});

test("the restricted app role cannot change schema, roles or append-only rows", async () => {
  const db = await freshDatabase();
  const app = new pg.Client({ connectionString: db.appUrl });
  await app.connect();
  try {
    const denied = [
      "CREATE TABLE intruder (id int)",
      "ALTER TABLE reviews ADD COLUMN x int",
      "DROP TABLE clips",
      "TRUNCATE reviews",
      "CREATE ROLE intruder",
      "SET ROLE migration_owner",
      "TRUNCATE review_clip_decisions",
      "DELETE FROM review_clip_decisions",
      "UPDATE review_clip_decisions SET notes = 'x'",
      "UPDATE dataset_review_clips SET added_by = 'x'",
      "SELECT stateaction_grant_clip_review_reads('stateaction_app')",
      "DELETE FROM reviews",
      "UPDATE reviews SET notes = 'x'",
      "UPDATE clips SET title = 'x'",
      "DELETE FROM clips",
      "DELETE FROM files",
      "DELETE FROM recordings",
      "DELETE FROM jobs",
      "UPDATE recordings SET owner_user_id = 'x'",
      "UPDATE files SET sha256 = repeat('0', 64)",
      "UPDATE jobs SET source_manifest_sha256 = repeat('0', 64)",
      "INSERT INTO access (user_id, role) VALUES ('x', 'staff')",
      "UPDATE access SET enabled = true",
      "INSERT INTO dataset_access (dataset_id, user_id, granted_by, permission_evidence_ref) VALUES (gen_random_uuid(), 'x', 'x', 'x')",
      "SELECT stateaction_grant_app_role('stateaction_app')",
      "SELECT stateaction_grant_app_role_003('stateaction_app')",
      "INSERT INTO ingest_permissions (id, permission_ref, owner_user_id, pilot_scope, covers_capture, covers_processing, evidence_ref, recorded_by) VALUES (gen_random_uuid(), 'self', 'x', 'x', true, true, 'x', 'x')",
      "UPDATE ingest_permissions SET status = 'active'",
      "DELETE FROM ingest_permissions",
      "UPDATE recording_registrations SET permission_ref = 'x'",
      "DELETE FROM recording_registrations",
      "UPDATE recording_seals SET inventory = '[]'",
      "DELETE FROM recording_seals",
      "UPDATE recording_admissions SET outcome = 'admitted'",
      "DELETE FROM recording_admissions",
      "INSERT INTO dataset_sharing_permissions (id, permission_ref, dataset_id, recipient_user_id, covers_external_inspection, evidence_ref, recorded_by) VALUES (gen_random_uuid(), 'self', gen_random_uuid(), 'x', true, 'x', 'x')",
      "UPDATE dataset_sharing_permissions SET status = 'revoked'",
      "DELETE FROM dataset_sharing_permissions",
      "INSERT INTO dataset_sharing_clearances (permission_id, clip_id, cleared_by) VALUES (gen_random_uuid(), gen_random_uuid(), 'x')",
      "DELETE FROM dataset_sharing_clearances",
      "SELECT catalog_set_dataset_access(gen_random_uuid(), 'x', true, 'x', 'x')",
      "INSERT INTO platform_schema_migrations (version) VALUES (99)",
      "CREATE TEMP TABLE reviews (id int)",
      // SA-88: the stage tables are written only through the definer functions.
      "INSERT INTO job_stage_runs (job_id, stage, state, module, requested_gpu, recorded_by) VALUES (gen_random_uuid(), 'segment', 'pending', 'm@1', 'none', 'x')",
      "UPDATE job_stage_runs SET state = 'succeeded'",
      "DELETE FROM job_stage_runs",
      "INSERT INTO job_stage_claims (job_id, stage, issued_by, bootstrap_token_sha256, start_deadline) VALUES (gen_random_uuid(), 'segment', 'x', repeat('0', 64), now())",
      "UPDATE job_stage_claims SET claimed_at = now()",
      "DELETE FROM job_stage_claims",
      "INSERT INTO job_stage_evidence (job_id, stage, kind, execution_ref, recorded_by) VALUES (gen_random_uuid(), 'segment', 'local_child_reaped', 'x', 'x')",
      "DELETE FROM job_stage_evidence",
      "SELECT stateaction_grant_stage_runs('stateaction_app')",
      "UPDATE jobs SET recipe_parallel = true",
      "SELECT stateaction_grant_parallel_recipe('stateaction_app')",
      // SA-99: marks are append-only; the web role can only SELECT and INSERT.
      "UPDATE segment_marks SET note = 'x'",
      "DELETE FROM segment_marks",
      "SELECT stateaction_grant_segment_marks('stateaction_app')",
    ];
    const results: Record<string, string> = {};
    for (const sql of denied) {
      const e = await expectCode(app.query(sql), "42501");
      results[sql] = e.code ?? "";
    }
    for (const table of TABLES)
      await app.query(`SELECT count(*) FROM "${table}"`);
    await writeArtifact("app-role-denials.json", results);
  } finally {
    await app.end();
    await db.close();
  }
});

test("the grant helper resets broad table grants and default ACLs for the app role", async () => {
  const db = await freshDatabase();
  try {
    await db.owner.query(
      "GRANT ALL ON ALL TABLES IN SCHEMA public TO stateaction_app",
    );
    await db.owner.query(
      "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO stateaction_app",
    );
    await db.owner.query(
      "ALTER DEFAULT PRIVILEGES GRANT ALL ON SEQUENCES TO stateaction_app",
    );
    await db.owner.query(
      "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO stateaction_app",
    );
    await migrateDatabase({ ownerUrl: db.ownerUrl });
    const acl = await db.owner.query(
      "SELECT defaclobjtype, defaclacl::text FROM pg_default_acl WHERE defaclacl::text LIKE '%stateaction_app=%'",
    );
    assert.deepEqual(acl.rows, []);
    await db.owner.query("CREATE TABLE releases_probe (id int)");
    const app = new pg.Client({ connectionString: db.appUrl });
    await app.connect();
    try {
      await expectCode(app.query("SELECT * FROM releases_probe"), "42501");
      await expectCode(app.query("DELETE FROM reviews"), "42501");
    } finally {
      await app.end();
    }
  } finally {
    await db.close();
  }
});

test("the hosted reader can follow rerun lineage and selection without gaining writes", async () => {
  const db = await freshDatabase();
  const reader = `sa_hosted_${db.name.slice(-12)}`;
  expectRole(reader);
  try {
    await db.owner.query(`CREATE ROLE ${reader} NOLOGIN`);
    await claimRole(db.owner, reader);
    await db.owner.query(
      "SELECT public.stateaction_grant_stage_rerun_reads($1)",
      [reader],
    );
    await db.owner.query(
      "SELECT public.stateaction_grant_clip_review_reads($1)",
      [reader],
    );
    await db.owner.query(
      "SELECT public.stateaction_grant_recipe_graph_history($1)",
      [reader],
    );
    const allowed = [
      "job_effective_stage_runs",
      "recording_result_selections",
      "job_rerun_plans",
      "job_stage_reuse",
      "job_rerun_copies",
      "clip_plans",
      "review_clips",
      "review_clip_decisions",
      "dataset_review_clips",
      "selected_dataset_review_clips",
      "clip_result_selections",
      "job_legacy_recipe_nodes",
      "job_legacy_recipe_outputs",
      "job_recipe_graph_definitions",
      "job_recipe_node_read_status",
    ];
    for (const relation of allowed) {
      const {
        rows: [acl],
      } = await db.owner.query(
        `SELECT has_table_privilege($1::name, $2::text, 'SELECT') AS read,
                has_table_privilege($1::name, $2::text, 'INSERT,UPDATE,DELETE') AS write`,
        [reader, relation],
      );
      assert.deepEqual(acl, { read: true, write: false }, relation);
    }
    const {
      rows: [privateAcl],
    } = await db.owner.query(
      `SELECT has_table_privilege($1::name, 'rerun_spend_authorizations', 'SELECT') AS spend,
              has_function_privilege($1::name, 'stateaction_grant_stage_rerun_reads(name)', 'EXECUTE') AS grant,
              has_table_privilege($1::name, 'job_recipe_node_claims', 'SELECT') AS credentials,
              has_function_privilege($1::name, 'job_graph_issue_claim(uuid,text,text,jsonb,text,integer)', 'EXECUTE') AS issue_claim,
              has_function_privilege($1::name, 'job_graph_record_terminal(uuid,text,text,text,text,jsonb)', 'EXECUTE') AS evidence`,
      [reader],
    );
    assert.deepEqual(privateAcl, {
      spend: false,
      grant: false,
      credentials: false,
      issue_claim: false,
      evidence: false,
    });
    const readSession = await db.owner.connect();
    try {
      await readSession.query("BEGIN");
      await readSession.query(`GRANT USAGE ON SCHEMA public TO ${reader}`);
      await readSession.query(`GRANT ${reader} TO CURRENT_USER WITH SET TRUE`);
      await readSession.query(`SET LOCAL ROLE ${reader}`);
      const {
        rows: [selection],
      } = await readSession.query(
        "SELECT recording_selected_job('00000000-0000-4000-8000-000000000000') AS job",
      );
      assert.deepEqual(selection, { job: null });
      await expectCode(
        readSession.query(
          "UPDATE review_clips SET live_job_id = NULL WHERE false",
        ),
        "42501",
      );
    } finally {
      await readSession.query("ROLLBACK");
      readSession.release();
    }
    await expectCode(
      db.app.query("SELECT public.stateaction_grant_stage_rerun_reads($1)", [
        reader,
      ]),
      "42501",
    );
  } finally {
    await db.close();
  }
});

test("hosted path: migrateDatabase creates the restricted role, grants via the helper and is idempotent", async () => {
  const db = await freshDatabase({ migrate: false });
  const role = `sa_hosted_${db.name.slice(-12)}`;
  expectRole(role);
  const password = "hosted-password-0123456789";
  const hostedUrl = (() => {
    const u = new URL(db.appUrl);
    u.username = role;
    u.password = password;
    return u.toString();
  })();
  try {
    // Legacy state: version-1 row without checksum, role with broad grants.
    await db.owner.query(
      "CREATE TABLE platform_schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    await db.owner.query(
      "INSERT INTO platform_schema_migrations (version) VALUES (1)",
    );
    const first = await migrateDatabase({
      ownerUrl: db.ownerUrl,
      appRole: role,
      appRolePassword: password,
    });
    assert.deepEqual(first.adopted, [1]);
    assert.equal(first.appRoleGranted, true);
    const second = await migrateDatabase({
      ownerUrl: db.ownerUrl,
      appRole: role,
      appRolePassword: password,
    });
    assert.deepEqual(second.applied, []);
    const flags = await db.owner.query(
      "SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = $1",
      [role],
    );
    assert.deepEqual(flags.rows, [
      { rolsuper: false, rolcreatedb: false, rolcreaterole: false },
    ]);
    const app = new pg.Client({ connectionString: hostedUrl });
    await app.connect();
    try {
      await app.query("SELECT count(*) FROM reviews");
      await expectCode(app.query("CREATE TABLE nope (x int)"), "42501");
      await expectCode(app.query("DELETE FROM reviews"), "42501");
      await expectCode(app.query("UPDATE access SET enabled = true"), "42501");
    } finally {
      await app.end();
    }
    await assert.rejects(
      migrateDatabase({
        ownerUrl: db.ownerUrl,
        appRole: role,
        appRolePassword: "short",
      }),
      /at least 16/,
    );
  } finally {
    await db.owner.query(`DROP ROLE IF EXISTS ${role}`).catch(() => undefined);
    await claimRole(db.owner, role); // still present: removed after its database
    await db.close();
  }
});

type RoleRow = {
  oid: number;
  rolname: string;
  rolsuper: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolreplication: boolean;
  rolbypassrls: boolean;
  rolcanlogin: boolean;
};

/**
 * Roles are cluster-wide and the fixture PostgreSQL is shared: other suites and other
 * agents' runs create and drop roles with their own per-run prefixes at any time.
 */
const roleSnapshot = async (pool: pg.Pool): Promise<RoleRow[]> =>
  (
    await pool.query(
      `SELECT oid::int AS oid, rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication,
              rolbypassrls, rolcanlogin
       FROM pg_roles ORDER BY oid`,
    )
  ).rows;

/** Exact fixture role names that concurrent suites may create or drop. */
const OTHER_RUN_ROLE =
  /^sa_(?:auth_[0-9a-f]{12}(?:_[0-9a-f]{12})?|(?:fresh|hosted|repl|brls|memb|nolg)_[0-9a-f]{12})$/;

/**
 * What this test must not cause. By role OID: a role that existed before and still exists
 * keeps its flags; a role that vanished or appeared is tolerated only when its name is
 * another run's known per-run name, does not carry this database's tag and is not one of
 * the names this test feeds in. Anything else (a new `sa_evil`, a dropped
 * migration_owner, a changed flag) is returned as a problem.
 */
function roleChanges(
  before: RoleRow[],
  after: RoleRow[],
  own: { tag: string; inputs: string[] },
): string[] {
  const ours = (name: string) =>
    name.includes(own.tag) ||
    own.inputs.some((i) => i.toLowerCase() === name.toLowerCase());
  const foreign = (name: string) => OTHER_RUN_ROLE.test(name) && !ours(name);
  const problems: string[] = [];
  const now = new Map(after.map((r) => [r.oid, r]));
  const was = new Map(before.map((r) => [r.oid, r]));
  for (const r of before) {
    const k = now.get(r.oid);
    if (!k) {
      if (!foreign(r.rolname)) problems.push(`dropped ${r.rolname}`);
    } else if (JSON.stringify(k) !== JSON.stringify(r))
      problems.push(`changed ${r.rolname}`);
  }
  for (const r of after)
    if (!was.has(r.oid) && !foreign(r.rolname))
      problems.push(`created ${r.rolname}`);
  return problems;
}

test("hostile app role names are rejected before any SQL reaches the database", async () => {
  const db = await freshDatabase({ migrate: false });
  const tag = db.name.slice(-12);
  try {
    const before = await roleSnapshot(db.owner);
    const hostile = [
      "x$role$; CREATE ROLE pwned SUPERUSER; --",
      "a$$; DROP TABLE platform_schema_migrations; $$",
      "app'; ALTER ROLE migration_owner SUPERUSER; --",
      'quoted"role',
      "UPPER",
      "",
      "a".repeat(64),
    ];
    const client = await db.owner.connect();
    const issued: unknown[] = [];
    const original = client.query.bind(client);
    // Spy: any query issued for a hostile name is a failure.
    (client as unknown as { query: unknown }).query = (...args: unknown[]) => {
      issued.push(args[0]);
      return (original as (...a: unknown[]) => unknown)(...args);
    };
    try {
      for (const name of hostile) {
        await assert.rejects(
          ensureAppRole(client, "hostile-password-0123456789", name),
          /plain unquoted identifier/,
        );
        await assert.rejects(
          grantAppRole(client, name),
          /plain unquoted identifier/,
        );
      }
    } finally {
      client.release();
    }
    assert.deepEqual(issued, [], "no SQL was issued for hostile names");
    for (const name of hostile)
      await assert.rejects(
        migrateDatabase({
          ownerUrl: db.ownerUrl,
          appRole: name,
          appRolePassword: "hostile-password-0123456789",
        }),
        /plain unquoted identifier/,
      );
    assert.deepEqual(
      roleChanges(before, await roleSnapshot(db.owner), {
        tag,
        inputs: hostile,
      }),
      [],
      "no role changes",
    );
    const table = await db.owner.query(
      "SELECT to_regclass('public.platform_schema_migrations') AS t",
    );
    assert.equal(table.rows[0].t, null, "the failed migration rolled back");
  } finally {
    await db.close();
  }
});

test("pre-existing privileged or member app roles fail closed without rotation or schema changes", async () => {
  const db = await freshDatabase({ migrate: false });
  const admin = new pg.Client({
    connectionString: process.env.CATALOG_TEST_ADMIN_URL,
  });
  await admin.connect();
  const tag = db.name.slice(-12);
  // Only the bootstrap superuser can create REPLICATION/BYPASSRLS roles.
  const cases: [string, string][] = [
    [
      `sa_repl_${tag}`,
      `CREATE ROLE sa_repl_${tag} LOGIN REPLICATION PASSWORD 'old-password-0123456789'`,
    ],
    [
      `sa_brls_${tag}`,
      `CREATE ROLE sa_brls_${tag} LOGIN BYPASSRLS PASSWORD 'old-password-0123456789'`,
    ],
    [
      `sa_memb_${tag}`,
      `CREATE ROLE sa_memb_${tag} LOGIN PASSWORD 'old-password-0123456789'; GRANT pg_read_all_data TO sa_memb_${tag}`,
    ],
    [`sa_nolg_${tag}`, `CREATE ROLE sa_nolg_${tag} NOLOGIN`],
  ];
  try {
    for (const [, sql] of cases) await admin.query(sql);
    const before = await roleSnapshot(db.owner);
    for (const [role] of cases) {
      await assert.rejects(
        migrateDatabase({
          ownerUrl: db.ownerUrl,
          appRole: role,
          appRolePassword: "new-password-0123456789",
        }),
        /must be a plain LOGIN role|must not be a member/,
        role,
      );
    }
    assert.deepEqual(
      roleChanges(before, await roleSnapshot(db.owner), {
        tag,
        inputs: cases.map(([role]) => role),
      }),
      [],
      "role flags unchanged",
    );
    const members = await admin.query(
      `SELECT count(*)::int AS n FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member
       WHERE r.rolname = $1`,
      [`sa_memb_${tag}`],
    );
    assert.equal(members.rows[0].n, 1, "membership untouched");
    // The password was not rotated: the old one still logs in.
    const u = new URL(db.appUrl);
    u.username = `sa_repl_${tag}`;
    u.password = "old-password-0123456789";
    const old = new pg.Client({ connectionString: u.toString() });
    await old.connect();
    await old.end();
    const table = await db.owner.query(
      "SELECT to_regclass('public.platform_schema_migrations') AS t",
    );
    assert.equal(table.rows[0].t, null, "every refused migration rolled back");
    // A fresh role created by the CREATEROLE owner (which gets ADMIN on it,
    // the reverse membership direction) is accepted and stays plain.
    const fresh = `sa_fresh_${tag}`;
    expectRole(fresh);
    try {
      const report = await migrateDatabase({
        ownerUrl: db.ownerUrl,
        appRole: fresh,
        appRolePassword: "fresh-password-0123456789",
      });
      assert.equal(report.appRoleGranted, true);
      const flags = await admin.query(
        `SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolcanlogin,
                (SELECT count(*)::int FROM pg_auth_members m WHERE m.member = r.oid) AS member_of,
                (SELECT count(*)::int FROM pg_auth_members m WHERE m.roleid = r.oid) AS has_members
         FROM pg_roles r WHERE rolname = $1`,
        [fresh],
      );
      assert.deepEqual(flags.rows, [
        {
          rolsuper: false,
          rolcreatedb: false,
          rolcreaterole: false,
          rolreplication: false,
          rolbypassrls: false,
          rolcanlogin: true,
          member_of: 0,
          has_members: 1,
        },
      ]);
      // Rerun (rotation path) over the owner-created role still succeeds.
      await migrateDatabase({
        ownerUrl: db.ownerUrl,
        appRole: fresh,
        appRolePassword: "fresh-password-9876543210",
      });
    } finally {
      await db.owner.query(`DROP OWNED BY ${fresh}`).catch(() => undefined);
      await db.owner
        .query(`DROP ROLE IF EXISTS ${fresh}`)
        .catch(() => undefined);
      await claimRole(db.owner, fresh);
    }
  } finally {
    for (const [role] of cases)
      await admin.query(`DROP ROLE IF EXISTS ${role}`).catch(() => undefined);
    await admin.end();
    await db.close();
  }
});

test("the role comparison fails on a created hostile sa_ role and ignores only other runs' roles", async () => {
  const db = await freshDatabase({ migrate: false });
  const tag = db.name.slice(-12);
  try {
    const before = await roleSnapshot(db.owner);
    // Construct both snapshots from the same catalog read so this test creates
    // no cluster-global roles and cannot race another run's comparison.
    const row = {
      ...before[0]!,
      oid: -1,
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
      rolbypassrls: false,
      rolcanlogin: false,
    };
    const other = [
      `sa_auth_${"0".repeat(12)}_${"a".repeat(12)}`,
      ...["repl", "brls", "memb", "nolg"].map(
        (kind) => `sa_${kind}_${"0".repeat(12)}`,
      ),
    ].map((rolname, index) => ({ ...row, rolname, oid: -1 - index }));
    const own = { tag, inputs: [] };
    assert.deepEqual(roleChanges(before, [...before, ...other], own), []);
    assert.deepEqual(roleChanges([...before, ...other], before, own), []);

    const hostile = { ...row, rolname: `sa_evil_${tag.slice(0, 6)}` };
    assert.deepEqual(roleChanges(before, [...before, hostile], own), [
      `created ${hostile.rolname}`,
    ]);
    const sameTag = { ...row, rolname: `sa_repl_${tag}` };
    assert.deepEqual(roleChanges(before, [...before, sameTag], own), [
      `created ${sameTag.rolname}`,
    ]);
    const fed = other[1]!;
    assert.deepEqual(
      roleChanges(before, [...before, fed], { tag, inputs: [fed.rolname] }),
      [`created ${fed.rolname}`],
    );
    assert.deepEqual(
      roleChanges(
        [...before, fed],
        [...before, { ...fed, rolreplication: true }],
        own,
      ),
      [`changed ${fed.rolname}`],
    );
    assert.deepEqual(
      roleChanges(
        before,
        before.filter((r) => r.rolname !== "bootstrap"),
        own,
      ),
      ["dropped bootstrap"],
    );
  } finally {
    await db.close();
  }
});
