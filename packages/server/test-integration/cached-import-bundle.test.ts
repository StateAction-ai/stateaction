import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import {
  fromBinary,
  fromJson,
  toBinary,
  type JsonValue,
} from "@bufbuild/protobuf";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import {
  CaptionsArtifactSchema,
  decodeSegments,
  HandPresenceArtifactSchema,
  SegmentsArtifactSchema,
  segmentId,
  sha256Hex,
  type ImportedCaptions,
  type ImportedHandPresence,
  type ImportedSegments,
  type ProcessingResultV1,
  type SegmentsV1,
} from "@stateaction/contracts";
import { checkAnnotations } from "../src/acceptance/service.js";
import { s3ObjectReader } from "../src/admission/object-reader.js";
import {
  importCachedProcessing,
  type CachedImport,
} from "../src/cached-import.js";
import { outputObjectKey } from "../src/catalog/catalog.js";
import { seedLocalCatalog, SEED } from "../src/catalog/seed.js";
import { recordSegmentMark, storedSegmentIds } from "../src/datasets/marks.js";
import { storageClient } from "../src/storage.js";
import { admitNextJob } from "../src/jobs/service.js";
import { confirmStageRerun, planStageRerun } from "../src/jobs/stage-reruns.js";
import { getClipOperations } from "../src/pipeline/recording-operations.js";
import { JOBS_CONFIG } from "./jobs-harness.js";
import { freshDatabase } from "./harness.js";
import { freshBucket } from "./storage-harness.js";

const fixtures = new URL(
  "../../contracts/conformance/fixtures/",
  import.meta.url,
);
async function valid<T>(contract: string): Promise<T> {
  return JSON.parse(
    await readFile(new URL(`contracts/${contract}.json`, fixtures), "utf8"),
  ).cases.find((entry: { expect: { valid: boolean } }) => entry.expect.valid)
    .input.document as T;
}

function importedFields({
  schema,
  producer,
  ...fields
}: ImportedSegments | ImportedCaptions | ImportedHandPresence) {
  // The fixture omits unrecorded settings. Python round-trip tests cover
  // populated scalar maps and exact projection.
  return {
    kind: schema.replace(/\.v2$/, ""),
    imported: true,
    ...fields,
    producer: { ...producer, decoding_params: [], engine: {}, gpu: {} },
  };
}

function frameEnd(end: {
  source_frame_id: string | null;
  timestamp_ns: string | null;
}) {
  return end.source_frame_id === null
    ? { end_of_stream: true }
    : { frame: end };
}

async function fixture(root: string, failedCaption = false, binary = false) {
  const write = async (slot: string, data: unknown) => {
    const path = join(root, slot);
    const bytes =
      data instanceof Uint8Array
        ? Buffer.from(data)
        : Buffer.from(typeof data === "string" ? data : JSON.stringify(data));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return sha256Hex(bytes);
  };
  const cpu = JSON.parse(
    await readFile(
      new URL("artifacts/processing-result.v1.json", fixtures),
      "utf8",
    ),
  ) as ProcessingResultV1;
  const hand = await valid<ImportedHandPresence>("artifacts.hand-presence.v2");
  hand.frame_count = cpu.clips[0]!.frame_count;
  for (const side of ["left", "right"] as const) {
    hand.lanes[side] = [
      {
        ...hand.lanes[side][0]!,
        end: { source_frame_id: null, timestamp_ns: null },
        frames: hand.frame_count,
      },
    ];
  }
  const simulation = { qualification: "simulation_only" };
  const originals: Record<string, string> = {
    "recording.mp4": await write("recording.mp4", "test video"),
    "source.mcap": await write("source.mcap", "test mcap"),
  };
  const recordingId = cpu.recording_id;
  const jobId = cpu.job_id;
  const attribution = {
    title: "Synthetic test bundle",
    dataset: "IndEgo",
    creators: "Integration test",
    sourceUrl: "https://huggingface.co/datasets/FraunhoferIPK/IndEgo",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    changes: "Test only",
  };
  const conversion = "diagnostics/hand_pose/source-conversion.json";
  originals[conversion] = await write(conversion, {
    source_sha256: originals["recording.mp4"],
    mcap_sha256: originals["source.mcap"],
  });
  const rawSegments = "diagnostics/segment/native-segments.json";
  originals[rawSegments] = await write(rawSegments, {
    source: { sha256: originals["recording.mp4"] },
  });
  cpu.source_manifest_sha256 = originals[conversion]!;
  cpu.verified_sources = [
    {
      ...cpu.verified_sources[0]!,
      size_bytes: "9",
      sha256: originals["source.mcap"]!,
    },
  ];
  const slotNames = new Map([
    ["hands.npz", "hand-arrays.npz"],
    ["hands.json", "hand-observations.json"],
    ["frame_map.json", "frame-map.json"],
    ["thumb.jpg", "thumbnail.jpg"],
  ]);
  for (const file of cpu.outputs) {
    const current = file.relative_path.split("/").at(-1)!;
    const slot = slotNames.get(current);
    if (slot) file.relative_path = join(dirname(file.relative_path), slot);
    const bytes = Buffer.from(file.relative_path);
    file.sha256 = await write(file.relative_path, file.relative_path);
    file.size_bytes = String(bytes.length);
    originals[file.relative_path] = file.sha256;
  }
  const originalManifest = "diagnostics/hand_pose/original-manifest.json";
  originals[originalManifest] = await write(originalManifest, cpu);
  const sourceHash = await write("source-manifest.json", {
    recordingId,
    videoSha256: originals["recording.mp4"],
    mcapSha256: originals["source.mcap"],
    simulation,
    attribution,
  });
  const seg = await valid<ImportedSegments>("artifacts.segments.v2");
  const cap = await valid<ImportedCaptions>("artifacts.captions.v2");
  for (const art of [seg, cap, hand]) {
    art.job_id = jobId;
    art.recording_id = recordingId;
    art.source_manifest_sha256 = sourceHash;
    art.producer.module_id = `imported_${art.producer.stage}`;
    art.producer.module_version = 1;
  }
  for (const row of seg.rows)
    row.segment_id = segmentId(
      sourceHash,
      "imported_segment@1",
      seg.producer.params_sha256,
      row.start.source_frame_id,
      row.end.source_frame_id,
    );
  const segData = binary
    ? toBinary(
        SegmentsArtifactSchema,
        fromJson(SegmentsArtifactSchema, {
          ...importedFields(seg),
          windows: {
            ...seg.windows,
            failed: seg.windows.failed.map((window) => ({
              ...window,
              core_end: frameEnd(window.core_end),
            })),
            failed_core_spans: seg.windows.failed_core_spans.map((span) => ({
              ...span,
              end: frameEnd(span.end),
            })),
          },
          rows: seg.rows.map((row) => ({
            ...row,
            end: frameEnd(row.end),
            ext: [],
          })),
        } as unknown as JsonValue),
      )
    : seg;
  cap.segments_sha256 = await write("segments.json", segData);
  const validCaption = cap.rows.find((row) => row.status === "complete")!;
  cap.rows = seg.rows
    .filter((row) => row.status === "ok")
    .map((row, index) =>
      index === 0 && failedCaption
        ? {
            segment_id: row.segment_id,
            status: "failed",
            error_code: "engine_timeout",
          }
        : { ...validCaption, segment_id: row.segment_id },
    );
  const capData = binary
    ? toBinary(
        CaptionsArtifactSchema,
        fromJson(CaptionsArtifactSchema, {
          ...importedFields(cap),
          rows: cap.rows.map(({ segment_id, status, error_code, ...row }) => ({
            segment_id,
            [status]: status === "complete" ? row : { error_code },
          })),
        } as unknown as JsonValue),
      )
    : cap;
  const handData = binary
    ? toBinary(
        HandPresenceArtifactSchema,
        fromJson(HandPresenceArtifactSchema, {
          ...importedFields(hand),
          lanes: Object.fromEntries(
            Object.entries(hand.lanes).map(([side, spans]) => [
              side,
              spans.map((span) => ({
                ...span,
                state: `HAND_PRESENCE_STATE_${span.state.toUpperCase()}`,
                end: frameEnd(span.end),
              })),
            ]),
          ),
        } as unknown as JsonValue),
      )
    : hand;
  const frames = hand.frame_count;
  const manifest: CachedImport = {
    schema: "stateaction.cached-processing-import.v1",
    source: "imported",
    jobId,
    recordingId,
    attribution,
    evidence: failedCaption ? { caption: { model: "Test captioner" } } : {},
    counts: {
      segments: cap.rows.length,
      failedWindows: seg.windows.failed.length,
      captions: cap.rows.filter((row) => row.status === "complete").length,
      failedCaptions: cap.rows.filter((row) => row.status === "failed").length,
      handPoseFrames: frames,
    },
    originals,
    projection: {
      "source-manifest.json": sourceHash,
      "segments.json": cap.segments_sha256,
      "captions.json": await write("captions.json", capData),
      "hand-presence.json": await write("hand-presence.json", handData),
    },
  };
  await write("import.json", manifest);
  return { manifest, write, cpu };
}

test("cached bundles publish and replay without admitting a worker, and refuse altered evidence", async () => {
  const db = await freshDatabase();
  const bucket = await freshBucket();
  const client = storageClient(bucket.config, 60_000);
  const root = await mkdtemp(join(tmpdir(), "stateaction-import-test-"));
  try {
    await seedLocalCatalog(db.owner);
    const { manifest, write, cpu } = await fixture(root);
    const options = {
      pool: db.owner,
      config: bucket.config,
      client,
      root,
      staffEmail: SEED.users.staff.email,
      approve: false,
      hosted: false,
    };
    await assert.rejects(
      importCachedProcessing({ ...options, hosted: true }),
      /approved public IndEgo/,
    );
    const listed = await client.send(
      new ListObjectsV2Command({ Bucket: bucket.config.bucket }),
    );
    assert.equal(listed.Contents?.length ?? 0, 0);

    // Change the sealed count inside this isolated database after the CLI has
    // checked the inputs. The database itself must refuse the terminal job.
    await db.owner.query(`
      CREATE FUNCTION test_bad_import_count() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        NEW.evidence := jsonb_set(NEW.evidence, '{counts,segments}', '0');
        RETURN NEW;
      END $$;
      CREATE TRIGGER test_bad_import_count BEFORE INSERT ON cached_processing_imports
        FOR EACH ROW EXECUTE FUNCTION test_bad_import_count()
    `);
    await assert.rejects(importCachedProcessing(options), {
      sqlstate: "SAC04",
      message:
        "cached import needs its verified inventory, clips and staff seal",
    });
    await db.owner.query(
      "DROP TRIGGER test_bad_import_count ON cached_processing_imports",
    );
    const first = await importCachedProcessing(options);
    assert.equal(first.replayed, false);
    assert.equal((await importCachedProcessing(options)).replayed, true);
    const { rows } = await db.app.query(
      "SELECT originating_recipe_ref FROM cached_processing_imports WHERE job_id = $1",
      [manifest.jobId],
    );
    assert.deepEqual(rows, [{ originating_recipe_ref: null }]);

    const {
      rows: [staff],
    } = await db.app.query<{ id: string }>(
      'SELECT id FROM "user" WHERE email = $1',
      [options.staffEmail],
    );
    const reruns = {
      pool: db.app,
      reader: {
        async read(): Promise<Uint8Array> {
          throw new Error("import is display only");
        },
      },
    };
    const request = {
      parentJobId: manifest.jobId,
      stage: "hand_pose",
      scope: "only",
    } as const;
    await assert.rejects(
      planStageRerun(reruns, staff!.id, manifest.recordingId, request),
      { code: "conflict", message: "recording_not_processable" },
    );
    await assert.rejects(
      confirmStageRerun(reruns, staff!.id, manifest.recordingId, {
        ...request,
        requestId: randomUUID(),
        expectedPlanSha256: "a".repeat(64),
        expectedMaxGpuCostUsd: "0.00",
        reason: "Display-only import cannot be dispatched",
      }),
      { code: "conflict", message: "recording_not_processable" },
    );
    assert.deepEqual(
      await admitNextJob({
        pool: db.app,
        config: JOBS_CONFIG,
        presignRead: async () => "",
      }),
      { state: "idle" },
    );

    assert.deepEqual(
      (
        await db.app.query(
          `SELECT job_id, seq, kind FROM recording_result_selections
           WHERE recording_id = $1`,
          [manifest.recordingId],
        )
      ).rows,
      [{ job_id: manifest.jobId, seq: 1, kind: "auto" }],
    );
    assert.equal(
      (
        await db.app.query("SELECT segment_count FROM jobs WHERE id = $1", [
          manifest.jobId,
        ])
      ).rows[0].segment_count,
      manifest.counts.segments,
    );
    const lateFile = cpu.outputs[0]!;
    await assert.rejects(
      db.app.query(
        "INSERT INTO job_output_slots (job_id, slot, file_id, request_digest) VALUES ($1, 'late', $2, $3)",
        [manifest.jobId, lateFile.file_id, lateFile.sha256],
      ),
      { code: "SAC04", message: "cached import inventory is closed" },
    );
    await write("import.json", {
      ...manifest,
      attribution: { ...manifest.attribution, title: "Different" },
    });
    await assert.rejects(importCachedProcessing(options), /different import/);
    await write("import.json", {
      ...manifest,
      counts: { ...manifest.counts, segments: 0 },
    });
    await assert.rejects(importCachedProcessing(options), /counts differ/);
    await write("import.json", manifest);
    await bucket.put(
      outputObjectKey(
        manifest.jobId,
        lateFile.file_id,
        1,
        lateFile.relative_path,
      ),
      Buffer.alloc(Number(lateFile.size_bytes), 0x21),
    );
    await assert.rejects(
      importCachedProcessing(options),
      /Stored bytes differ/,
    );
  } finally {
    client.destroy();
    await Promise.all([
      db.close(),
      bucket.remove(),
      rm(root, { recursive: true, force: true }),
    ]);
  }
});

test("live and import acceptance reject producers from the other path", async () => {
  const live = await valid<SegmentsV1>("artifacts.segments.v1");
  const document = await valid<ImportedSegments>("artifacts.segments.v2");
  const ids = {
    jobId: document.job_id,
    recordingId: document.recording_id,
    sourceManifestSha256: document.source_manifest_sha256,
  };
  const verify = (source: "execution" | "imported", candidate: unknown) => {
    const bytes = Buffer.from(JSON.stringify(candidate));
    return checkAnnotations(
      { reader: { read: async () => bytes } },
      [
        {
          id: "file",
          role: "segments_json",
          slot: "segments.json",
          object_key: "key",
          sha256: sha256Hex(bytes),
          size_bytes: String(bytes.length),
          verified: true,
        },
      ],
      { segments: "file", captions: null, handPresence: null },
      ids,
      source,
    );
  };
  assert.deepEqual(await verify("imported", live), {
    kind: "rejected",
    code: "annotation_contract_invalid",
    detail: "segments.json: unsupported_version",
  });
  document.producer.module_id = "imported_segment";
  document.producer.module_version = 1;
  for (const row of document.rows)
    row.segment_id = segmentId(
      ids.sourceManifestSha256,
      "imported_segment@1",
      document.producer.params_sha256,
      row.start.source_frame_id,
      row.end.source_frame_id,
    );
  assert.deepEqual(await verify("execution", document), {
    kind: "rejected",
    code: "annotation_contract_invalid",
    detail: "segments.json: unsupported_version",
  });
});

for (const binary of [false, true]) {
  test(`cached import v2 preserves declared provenance with ${binary ? "binary" : "JSON"} sidecars`, async () => {
    const db = await freshDatabase();
    const bucket = await freshBucket();
    const client = storageClient(bucket.config, 60_000);
    const root = await mkdtemp(
      join(tmpdir(), "stateaction-import-recipe-test-"),
    );
    try {
      await seedLocalCatalog(db.owner);
      const { manifest, write } = await fixture(root, true, binary);
      const originatingRecipe = {
        kind: "recipe",
        recipe_id: "indego_hosted_canary@1",
        recipe_sha256: "a".repeat(64),
      };
      const v2 = {
        ...manifest,
        schema: "stateaction.cached-processing-import.v2",
        originatingRecipe,
      };
      const options = {
        pool: db.owner,
        config: bucket.config,
        client,
        root,
        staffEmail: SEED.users.staff.email,
        approve: false,
        hosted: false,
      };
      await write("import.json", {
        ...v2,
        originatingRecipe: { ...originatingRecipe, recipe_sha256: "invalid" },
      });
      await assert.rejects(importCachedProcessing(options), {
        code: "schema_violation",
      });
      if (binary) {
        const original = await readFile(join(root, "captions.json"));
        const message = fromBinary(CaptionsArtifactSchema, original);
        message.segmentsSha256 = "f".repeat(64);
        const captionHash = await write(
          "captions.json",
          toBinary(CaptionsArtifactSchema, message),
        );
        await write("import.json", {
          ...v2,
          projection: { ...v2.projection, "captions.json": captionHash },
        });
        await assert.rejects(
          importCachedProcessing(options),
          /captions_segments_mismatch/,
        );
        await write("captions.json", original);
      }
      await write("import.json", v2);
      assert.equal((await importCachedProcessing(options)).replayed, false);
      assert.equal((await importCachedProcessing(options)).replayed, true);
      const segments = decodeSegments(
        await readFile(join(root, "segments.json")),
        "artifacts.segments.v2",
      );
      assert.ok(segments.valid);
      const segment = (segments.value as ImportedSegments).rows[0];
      assert.ok(segment);
      const mark = await recordSegmentMark(
        db.app,
        storedSegmentIds(db.app, s3ObjectReader(bucket.config, { client })),
        {
          recordingId: manifest.recordingId,
          segmentId: segment.segment_id,
          reviewerUserId: SEED.users.staff.id,
          command: {
            markId: randomUUID(),
            jobId: manifest.jobId,
            segmentsSha256: manifest.projection["segments.json"],
            expectedRevision: 0,
            verdict: "good",
          },
        },
      );
      assert.equal(mark.revision, 1);
      const operations = await getClipOperations(
        db.app,
        SEED.users.staff.id,
        manifest.recordingId,
        manifest.recordingId,
      );
      assert.equal(operations?.status, "partially_complete");
      const counts = await db.app.query(
        "SELECT failed_window_count, caption_failed_count FROM jobs WHERE id = $1",
        [manifest.jobId],
      );
      assert.deepEqual(counts.rows, [
        {
          failed_window_count: manifest.counts.failedWindows,
          caption_failed_count: 1,
        },
      ]);
      const caption = operations.stages.find(
        ({ stage }) => stage === "caption",
      );
      assert.equal(caption?.importedEvidence?.model, "Test captioner");
      assert.equal(caption.latest, null);
      assert.deepEqual(caption.attempts, []);
      const { rows } = await db.app.query(
        "SELECT originating_recipe_ref FROM cached_processing_imports WHERE job_id = $1",
        [manifest.jobId],
      );
      assert.deepEqual(rows, [
        {
          originating_recipe_ref: {
            kind: originatingRecipe.kind,
            recipeId: originatingRecipe.recipe_id,
            recipeSha256: originatingRecipe.recipe_sha256,
          },
        },
      ]);
      await write("import.json", {
        ...v2,
        originatingRecipe: {
          ...originatingRecipe,
          recipe_sha256: "b".repeat(64),
        },
      });
      await assert.rejects(importCachedProcessing(options), /different import/);
    } finally {
      client.destroy();
      await Promise.all([
        db.close(),
        bucket.remove(),
        rm(root, { recursive: true, force: true }),
      ]);
    }
  });
}
