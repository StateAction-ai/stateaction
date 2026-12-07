import assert from "node:assert/strict";
import test from "node:test";
import { requestSha256 } from "@stateaction/contracts";
import {
  decodeGraphRetryPlan,
  decodeGraphRetryQueued,
  encodeGraphRetryConfirm,
  encodeGraphRetryPreview,
} from "@stateaction/contracts/graph-retry";
import { graphRetryRoutes } from "../src/jobs/graph-retry-http.js";
import type { JobsDeps } from "../src/jobs/service.js";

const recordingId = "260fe613-7dd0-4a89-a3e7-effbb5439d01";
const clipId = "260fe613-7dd0-4a89-a3e7-effbb5439d02";
const parentJobId = "260fe613-7dd0-4a89-a3e7-effbb5439d03";
const requestId = "260fe613-7dd0-4a89-a3e7-effbb5439d04";
const target = { clipId, parentJobId, nodes: ["next", "first"] };
const sourceRange = {
  id: clipId,
  planVersion: 2,
  planSha256: "1".repeat(64),
  sourceRange: {
    kind: "clip",
    start_ordinal: 0,
    end_ordinal: 3,
    first_source_frame_id: "9007199254740993",
    last_source_frame_id: "9007199254740999",
    start_ts_ns: "9223372036854775801",
    end_ts_ns: "9223372036854775807",
  },
};
const protobuf = "application/x-protobuf";
const request = (data: unknown, accept?: string) =>
  new Request("https://stateaction.test/graph-retries", {
    method: "POST",
    headers: {
      "Content-Type":
        data instanceof Uint8Array ? protobuf : "application/json",
      ...(accept && { Accept: accept }),
    },
    body:
      data instanceof Uint8Array
        ? (data as Uint8Array<ArrayBuffer>)
        : JSON.stringify(data),
  });

test("graph retry preserves the semantic digest, selection pin and cross-format replay", async () => {
  let selectedRevision = 0;
  let stored:
    | { jobId: string; requestHash: string; jobIds?: string[] }
    | undefined;
  let jobs = 0;
  let activeClipLookups = 0;
  const binding = { environment: "local", implementation: "not public" };
  const node = {
    state: "failed",
    binding,
    compute_cost_cents: 100,
    gpu_cost_cents: 7,
  };
  const query = async (sql: string, values: unknown[] = []) => {
    if (sql.includes('c.id AS "clipId"')) {
      assert.deepEqual(values.slice(0, 2), [recordingId, "staff"]);
      return { rows: [{ clipId, parentJobId }] };
    }
    if (sql.includes("i.task_input -> 'clip'")) {
      activeClipLookups++;
      assert.deepEqual(values, [recordingId, "staff", clipId, parentJobId]);
      assert.match(sql, /catalog_has_role\(\$2,'staff'\)/);
      return {
        rows: [
          {
            id: parentJobId,
            state: "failed",
            ordinal: 0,
            source_manifest_sha256: "a".repeat(64),
            clip_selection_seq: selectedRevision,
            clip: sourceRange,
            graph: {
              recipeSha256: "b".repeat(64),
              topoOrder: ["first", "next"],
              nodes: {
                first: { scope: "clip", producers: [] },
                next: { scope: "clip", producers: ["first"] },
              },
            },
          },
        ],
      };
    }
    if (sql.startsWith("SELECT n.node_id")) {
      return {
        rows: [
          { ...node, node_id: "first" },
          {
            ...node,
            node_id: "next",
            compute_cost_cents: 5,
            gpu_cost_cents: 0,
          },
        ],
      };
    }
    if (sql.includes("job_rerun_available_spend")) {
      assert.deepEqual(values, ["local", recordingId, "7", "105"]);
      return { rows: [{}], rowCount: 1 };
    }
    if (sql.includes(" AS batch_jobs"))
      return {
        rows:
          stored && values[0] === stored.jobId
            ? [
                {
                  recording_id: recordingId,
                  actor_id: "staff",
                  request_sha256: stored.requestHash,
                  batch_jobs: stored.jobIds,
                },
              ]
            : [],
      };
    if (sql.includes("INSERT INTO jobs")) jobs++;
    if (sql.includes("INSERT INTO job_rerun_plans")) {
      const plan = values[4] as {
        clipSelectionSeq: number;
        batchJobIds?: string[];
      };
      assert.equal(plan.clipSelectionSeq, selectedRevision);
      stored = {
        jobId: values[0] as string,
        requestHash: values[2] as string,
        ...(plan.batchJobIds && { jobIds: plan.batchJobIds }),
      };
    }
    if (sql.includes("job_rerun_reserve_spend"))
      return { rows: [{ reserved: true }] };
    return { rows: [] };
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const routes = graphRetryRoutes(
    async (_request, role, options) => {
      assert.equal(role, "staff");
      assert.equal(options?.allowProtobufBody, true);
      return {
        ok: true,
        requestId: "http-request",
        principal: { userId: "staff" },
        headers: new Headers({ "Set-Cookie": "refreshed=1; Secure" }),
      };
    },
    () => ({ pool }) as unknown as JobsDeps,
  );
  const legacy = await routes.preview(
    request({ schemaVersion: 1, ...target }),
    recordingId,
  );
  assert.equal(legacy.status, 200);
  const { data: preview } = await legacy.json();
  assert.equal(preview.clipSelectionSeq, 0);
  assert.equal(preview.maxComputeCostUsd, "1.05");
  assert.equal(preview.maxGpuCostUsd, "0.07");
  assert.deepEqual(preview.sourceRange, sourceRange);
  assert.equal(preview.bindings, undefined);
  const { planSha256, ...displayPlan } = preview;
  assert.equal(
    planSha256,
    requestSha256({
      ...displayPlan,
      bindings: [
        ["first", binding],
        ["next", binding],
      ],
    }),
  );

  const current = await routes.preview(
    request(encodeGraphRetryPreview(target), protobuf),
    recordingId,
  );
  assert.equal(current.status, 200);
  assert.equal(current.headers.get("content-type"), protobuf);
  assert.match(current.headers.get("cache-control")!, /private, no-store/);
  assert.match(current.headers.get("set-cookie")!, /refreshed=1/);
  assert.equal(current.headers.get("vary"), "Accept");
  assert.deepEqual(
    decodeGraphRetryPlan(new Uint8Array(await current.arrayBuffer())),
    preview,
  );

  const confirm = {
    ...target,
    requestId,
    expectedPlanSha256: planSha256,
    reason: " Retry failed steps ",
  };
  selectedRevision++;
  const stale = await routes.confirm(
    request(encodeGraphRetryConfirm(confirm), protobuf),
    recordingId,
  );
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get("content-type"), "application/json");
  assert.equal((await stale.json()).error.message, "plan_changed");
  assert.equal(jobs, 0);

  const refreshed = await routes.preview(
    request(encodeGraphRetryPreview(target)),
    recordingId,
  );
  const refreshedPlan = decodeGraphRetryPlan(
    new Uint8Array(await refreshed.arrayBuffer()),
  );
  assert.notEqual(refreshedPlan.planSha256, planSha256);
  assert.ok("clipSelectionSeq" in refreshedPlan);
  assert.equal(refreshedPlan.clipSelectionSeq, 1);
  const currentConfirm = {
    ...confirm,
    expectedPlanSha256: refreshedPlan.planSha256,
  };
  const confirmed = await routes.confirm(
    request(encodeGraphRetryConfirm(currentConfirm), protobuf),
    recordingId,
  );
  assert.equal(confirmed.status, 201);
  assert.deepEqual(
    decodeGraphRetryQueued(new Uint8Array(await confirmed.arrayBuffer())),
    { jobId: requestId, replayed: false },
  );
  const replayed = await routes.confirm(
    request({
      schemaVersion: 1,
      ...currentConfirm,
      nodes: [...target.nodes].reverse(),
      reason: currentConfirm.reason.trim(),
    }),
    recordingId,
  );
  assert.equal(replayed.status, 200);
  assert.deepEqual((await replayed.json()).data, {
    jobId: requestId,
    replayed: true,
  });
  assert.equal(jobs, 1);
  assert.equal(activeClipLookups, 5);

  const batch = { scope: "failed_clips" as const };
  const legacyBatch = await routes.preview(
    request({ schemaVersion: 1, ...batch }),
    recordingId,
  );
  const binaryBatch = await routes.preview(
    request(encodeGraphRetryPreview(batch)),
    recordingId,
  );
  const batchPlan = decodeGraphRetryPlan(
    new Uint8Array(await binaryBatch.arrayBuffer()),
  );
  assert.deepEqual(batchPlan, (await legacyBatch.json()).data);
  const batchConfirm = {
    ...batch,
    requestId: "260fe613-7dd0-4a89-a3e7-effbb5439d05",
    expectedPlanSha256: batchPlan.planSha256,
    reason: "Retry failed clips",
  };
  const confirmedBatch = await routes.confirm(
    request({ schemaVersion: 1, ...batchConfirm }),
    recordingId,
  );
  assert.equal(confirmedBatch.status, 201);
  assert.deepEqual((await confirmedBatch.json()).data, {
    jobIds: [batchConfirm.requestId],
    replayed: false,
  });
  const replayedBatch = await routes.confirm(
    request(encodeGraphRetryConfirm(batchConfirm), protobuf),
    recordingId,
  );
  assert.equal(replayedBatch.status, 200);
  assert.deepEqual(
    decodeGraphRetryQueued(new Uint8Array(await replayedBatch.arrayBuffer())),
    {
      jobIds: [batchConfirm.requestId],
      replayed: true,
    },
  );
  assert.equal(jobs, 2);
});

test("malformed and oversized protobuf bodies fail as safe JSON before retry SQL", async () => {
  const routes = graphRetryRoutes(
    async () => ({ ok: true, principal: { userId: "staff" } }),
    () => assert.fail("invalid request attempted SQL"),
  );
  for (const [body, status] of [
    [new Uint8Array([0xff]), 400],
    [new Uint8Array(8193), 413],
    [encodeGraphRetryPreview({ ...target, nodes: ["first", "first"] }), 400],
  ] as const) {
    const response = await routes.preview(request(body, protobuf), recordingId);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("content-type"), "application/json");
    assert.match(response.headers.get("cache-control")!, /no-store/);
  }
});
