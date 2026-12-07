import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fromJson, toBinary } from "@bufbuild/protobuf";
import {
  CaptionsArtifactSchema,
  HandPresenceArtifactSchema,
  sha256Hex,
} from "@stateaction/contracts";
import type pg from "pg";
import { ObjectReadUnavailableError } from "../src/admission/object-reader.js";
import {
  ObjectTooLargeError,
  type ObjectReader,
} from "../src/admission/recordings.js";
import {
  loadBoundClipAnnotations,
  loadRecordingAnnotations,
} from "../src/annotations/annotations.js";
import { recordingMp4MaxBytes } from "../src/datasets/broker.js";

/**
 * SA-98 reader behaviour that needs no database: a stage that wrote no file is
 * null, and a file that exists but cannot be read or validated is an error,
 * never an empty result. SQL and authorization are covered by the integration
 * test against real Postgres.
 */
const JOB = "019a4b2c-3d4e-7f50-8a6b-7c8d9e0f1a2b";
const REC = "3f1b8c2e-6a4d-4e7b-9c1a-2b5d8e9f0a11";
const CLIP = "fd554698-81f3-46a2-8acb-b895ab394ae9";
const doc = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../contracts/conformance/fixtures/contracts/${name}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  ).cases[0].input.document as Record<string, any>;

const SOURCE_SHA256 = doc("artifacts.hand-presence.v1").source_manifest_sha256;
type Files = Record<string, Uint8Array | Error>;
const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

function fixture(files: Files, accepted = true, notSucceeded: string[] = []) {
  const slots = Object.entries(files).map(([slot, entry]) => {
    const bytes = entry instanceof Error ? new Uint8Array() : entry;
    return {
      slot,
      object_key: `k/${slot}`,
      size_bytes: String(bytes.byteLength),
      sha256: sha256Hex(bytes),
      producer_job_id: JOB,
      stage_not_succeeded: notSucceeded.includes(slot),
    };
  });
  const pool = {
    async query(sql: string) {
      if (sql.includes("FROM recordings rec"))
        return {
          rows: accepted
            ? [
                {
                  job_id: JOB,
                  recording_id: REC,
                  source_manifest_sha256: SOURCE_SHA256,
                },
              ]
            : [],
        };
      if (sql.includes("FROM job_output_slots")) return { rows: slots };
      return { rows: [{ rows: [] }] }; // getDagRun: the job has no recipe
    },
  } as unknown as pg.Pool;
  const reader: ObjectReader = {
    async read(key, max) {
      const entry = files[key.slice(2)];
      if (entry instanceof Error) throw entry;
      assert.ok(entry);
      assert.equal(max, 16 * 1024 * 1024, "bounded by the contract limit");
      return entry;
    },
  };
  return { pool, reader };
}
const load = (f: ReturnType<typeof fixture>) =>
  loadRecordingAnnotations(f, "staff-user", REC);

test("the bound reader checks the current exact result before loading artifacts", async () => {
  const inputs = [CLIP, JOB, "b".repeat(64), REC, 2];
  const pool = {
    async query(sql: string, args: unknown[]) {
      assert.deepEqual(args, inputs);
      assert.match(sql, /c\.selected_job_id = j\.id/);
      assert.match(sql, /j\.result_manifest_sha256 = \$3/);
      assert.match(sql, /ORDER BY seq DESC LIMIT 1/);
      return { rows: [] };
    },
  } as unknown as pg.Pool;
  const reader: ObjectReader = {
    read: async () => assert.fail("an unbound result cannot read storage"),
  };
  const result = await loadBoundClipAnnotations(
    { pool, reader },
    {
      clipId: CLIP,
      jobId: JOB,
      resultManifestSha256: "b".repeat(64),
      recordingId: REC,
      selectionRevision: 2,
    },
  );
  assert.equal(result, null);
});

test("a stage without a file is null, never an empty document; unaccepted is null", async () => {
  assert.equal(await load(fixture({}, false)), null);
  const only = await load(
    fixture({ "hand-presence.json": enc(doc("artifacts.hand-presence.v1")) }),
  );
  assert.ok(only);
  assert.equal(only.segments, null);
  assert.equal(only.captions, null);
  assert.equal(only.dag_run, null);
  assert.equal(only.hand_presence?.frame_count, 600);
  assert.equal(only.job_id, JOB);
});

test("a file left by a stage whose run did not succeed is not that stage's result (null, never read)", async () => {
  const f = fixture(
    {
      "segments.json": enc(doc("artifacts.segments.v1")),
      "hand-presence.json": enc(doc("artifacts.hand-presence.v1")),
    },
    true,
    ["segments.json"],
  );
  const read: string[] = [];
  const inner = f.reader.read.bind(f.reader);
  f.reader.read = async (key, max) => (read.push(key), inner(key, max));
  const out = await load(f);
  assert.ok(out);
  assert.equal(out.segments, null);
  assert.ok(out.hand_presence);
  assert.deepEqual(read, ["k/hand-presence.json"]);
});

test("files from another job, recording or source manifest are refused", async () => {
  for (const foreign of [
    { job_id: REC },
    { recording_id: JOB },
    { source_manifest_sha256: "b".repeat(64) },
  ]) {
    const f = fixture({
      "hand-presence.json": enc({
        ...doc("artifacts.hand-presence.v1"),
        ...foreign,
      }),
    });
    await assert.rejects(load(f), /different job or recording/);
  }
});

test("invalid bytes are an error naming the contract, not an empty document", async () => {
  const f = fixture({ "captions.json": new TextEncoder().encode("{nope") });
  await assert.rejects(
    load(f),
    /captions\.json is not a valid artifacts\.captions\.v1 document \(malformed_json\)/,
  );
});

test("storage failures map to retryable and conflict errors", async () => {
  await assert.rejects(
    load(fixture({ "segments.json": new ObjectReadUnavailableError("down") })),
    (e: any) => e.code === "provider_unavailable",
  );
  await assert.rejects(
    load(fixture({ "segments.json": new ObjectTooLargeError("big") })),
    (e: any) => e.code === "conflict" && /exceeds/.test(e.message),
  );
});

test("recording_mp4 limit: default 8 GiB, configurable, invalid fails closed", () => {
  assert.equal(recordingMp4MaxBytes({}), 8 * 1024 ** 3);
  assert.equal(
    recordingMp4MaxBytes({ STATEACTION_RECORDING_MP4_MAX_BYTES: "1048576" }),
    1048576,
  );
  for (const bad of ["0", "-1", "1.5", "8GiB", "9".repeat(17)])
    assert.throws(() =>
      recordingMp4MaxBytes({ STATEACTION_RECORDING_MP4_MAX_BYTES: bad }),
    );
});

test("binary captions retain the historical review projection and reject altered bytes", async () => {
  const document = {
    ...doc("artifacts.captions.v1"),
    source_manifest_sha256: SOURCE_SHA256,
  };
  const { schema: _, producer, rows, ...fields } = document;
  const message = fromJson(CaptionsArtifactSchema, {
    ...fields,
    kind: "stateaction.captions",
    producer: {
      ...producer,
      decoding_params: Object.entries(producer.decoding_params).map(
        ([name, value]) => {
          if (typeof value === "boolean") return { name, flag: value };
          if (typeof value === "number") return { name, integer: value };
          return { name, text: value };
        },
      ),
    },
    rows: rows.map(
      ({ segment_id, status, error_code, ...text }: Record<string, any>) => ({
        segment_id,
        [status]: status === "complete" ? text : { error_code },
      }),
    ),
  });
  const binary = toBinary(CaptionsArtifactSchema, message);
  const objects = { "captions.json": binary };
  const sealed = fixture(objects);
  const projected = await load(sealed);
  assert.deepEqual(projected?.captions, document);
  assert.deepEqual(
    await load(fixture({ "captions.json": enc(document) })),
    projected,
  );
  objects["captions.json"] = enc(document);
  await assert.rejects(load(sealed), /does not match the stored file digest/);
  message.rows[1]!.outcome = {
    case: "failed",
    value: { $typeName: "stateaction.artifacts.MissingCaption", errorCode: "" },
  };
  await assert.rejects(
    load(
      fixture({ "captions.json": toBinary(CaptionsArtifactSchema, message) }),
    ),
    /not a valid artifacts\.captions\.v1/,
  );
});

test("binary hand presence keeps exact lane evidence and refuses an unknown state", async () => {
  const document = doc("artifacts.hand-presence.v1");
  const { schema: _, producer, lanes, ...fields } = document;
  const payload = fromJson(HandPresenceArtifactSchema, {
    ...fields,
    kind: "stateaction.hand_presence",
    producer: {
      ...producer,
      decoding_params: Object.entries(producer.decoding_params).map(
        ([name, value]) => {
          if (typeof value === "boolean") return { name, flag: value };
          if (typeof value === "number") return { name, integer: value };
          return { name, text: value };
        },
      ),
    },
    lanes: Object.fromEntries(
      Object.entries(lanes as Record<string, Record<string, any>[]>).map(
        ([side, spans]) => [
          side,
          spans.map(({ end, state, ...span }) => ({
            ...span,
            state: "HAND_PRESENCE_STATE_" + state.toUpperCase(),
            end:
              end.source_frame_id === null
                ? { end_of_stream: true }
                : { frame: end },
          })),
        ],
      ),
    ),
  });
  const binary = toBinary(HandPresenceArtifactSchema, payload);
  const objects = { "hand-presence.json": binary };
  const sealed = fixture(objects);
  const projection = await load(sealed);
  assert.deepEqual(projection?.hand_presence, document);
  assert.deepEqual(
    await load(fixture({ "hand-presence.json": enc(document) })),
    projection,
  );
  objects["hand-presence.json"] = enc(document);
  await assert.rejects(load(sealed), /does not match the stored file digest/);
  payload.lanes!.left[0]!.state = 0;
  await assert.rejects(
    load(
      fixture({
        "hand-presence.json": toBinary(HandPresenceArtifactSchema, payload),
      }),
    ),
    /not a valid artifacts\.hand-presence\.v1/,
  );
});
