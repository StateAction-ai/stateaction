import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  decodeJobControlResult,
  decodeReviewResult,
  encodeStaffOperation,
  STAFF_OPERATION_MEDIA_TYPE,
} from "@stateaction/contracts/staff-operations";
import { reviewClipRoutes } from "../src/datasets/http.js";
import { jobControlRoutes } from "../src/jobs/control.js";
import { fixtureAcceptResult } from "../src/jobs/fixtures.js";
import { createActors, freshDatabase, processedRecording } from "./harness.js";
import { jobsDatabase, jobRow, queuedJob } from "./jobs-harness.js";

const request = (body: unknown) =>
  new Request("https://fixture.test/staff", {
    method: "POST",
    headers: {
      "Content-Type":
        body instanceof Uint8Array
          ? STAFF_OPERATION_MEDIA_TYPE
          : "application/json",
    },
    body:
      body instanceof Uint8Array
        ? (body as Uint8Array<ArrayBuffer>)
        : JSON.stringify(body),
  });
const bytesOf = async (response: Response) =>
  new Uint8Array(await response.arrayBuffer());

test("staff operations wire preserves job state, retry status and cross-format replay", async (t) => {
  const db = await jobsDatabase();
  t.after(() => db.close());
  const { jobId } = await queuedJob(db);
  const routes = jobControlRoutes({
    pool: db.app,
    config: {},
    authenticate: async (_request, need, options) => {
      assert.equal(need, "staff");
      assert.equal(options?.allowProtobufBody, true);
      return {
        ok: true,
        principal: { userId: db.actors.staff },
        headers: new Headers({ "Set-Cookie": "test=1" }),
      };
    },
  });
  const cancel = {
    action: "cancel",
    jobId,
    requestId: randomUUID(),
    expectedState: "queued",
  };
  const cancelReply = await routes.control(
    request(encodeStaffOperation({ case: "jobControl", value: cancel })),
    jobId,
  );
  assert.equal(cancelReply.status, 200);
  assert.equal(
    cancelReply.headers.get("content-type"),
    STAFF_OPERATION_MEDIA_TYPE,
  );
  assert.match(cancelReply.headers.get("cache-control")!, /private, no-store/);
  assert.equal(cancelReply.headers.get("set-cookie"), "test=1");
  const cancelled = decodeJobControlResult(await bytesOf(cancelReply));
  assert.equal(cancelled.state, "cancelled");
  assert.equal(cancelled.retryJobId, null);
  assert.equal(cancelled.replayed, false);

  const stale = await routes.control(
    request(encodeStaffOperation({ case: "jobControl", value: cancel })),
    jobId,
  );
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get("content-type"), "application/json");
  assert.match((await stale.json()).error.message, /^stale_state:/);

  const retry = {
    action: "retry",
    jobId,
    requestId: randomUUID(),
    expectedState: "cancelled",
  };
  const fresh = await routes.control(
    request(encodeStaffOperation({ case: "jobControl", value: retry })),
    jobId,
  );
  assert.equal(fresh.status, 201);
  const queued = decodeJobControlResult(await bytesOf(fresh));
  assert.equal(queued.retryJobId, retry.requestId);
  assert.equal(queued.replayed, false);
  const replay = await routes.control(request(retry), jobId);
  assert.equal(replay.status, 200);
  assert.deepEqual((await replay.json()).data, { ...queued, replayed: true });
  assert.equal((await jobRow(db, retry.requestId)).state, "queued");
  const { rows } = await db.app.query(
    "SELECT id FROM jobs WHERE previous_job_id = $1",
    [jobId],
  );
  assert.deepEqual(rows, [{ id: retry.requestId }]);
});

test("staff operations wire preserves review selection revisions and staff visibility", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const actors = await createActors(db.owner);
  const result = await processedRecording(db.app, actors, 1);
  await fixtureAcceptResult(db.owner, db.app, result);
  const clipId = result.recordingId;
  const {
    rows: [prior],
  } = await db.app.query<{ seq: number }>(
    "SELECT seq FROM clip_result_selections WHERE clip_id = $1 ORDER BY seq DESC LIMIT 1",
    [clipId],
  );
  const current = prior?.seq ?? 0;
  const command = {
    jobId: result.jobId,
    reason: "Review this output",
    expectedSelectionSeq: current,
  };
  const routes = (userId: string) =>
    reviewClipRoutes({
      pool: db.app,
      reader: undefined as never,
      signer: undefined as never,
      authenticate: async (_request, role, options) => {
        assert.equal(role, "staff");
        assert.equal(options?.allowProtobufBody, true);
        return { ok: true, principal: { userId } };
      },
    });
  const wire = (value = command) =>
    request(encodeStaffOperation({ case: "reviewResult", value }));
  const forbidden = await routes(actors.customer).select(wire(), clipId);
  assert.equal(forbidden.status, 404);
  assert.equal(forbidden.headers.get("content-type"), "application/json");

  const staff = routes(actors.staff);
  const wanted = await staff.select(wire(), clipId);
  assert.equal(wanted.status, 200);
  assert.equal(wanted.headers.get("content-type"), STAFF_OPERATION_MEDIA_TYPE);
  const selected = decodeReviewResult(await bytesOf(wanted));
  assert.equal(selected.jobId, result.jobId);

  const legacy = await staff.select(
    request({ ...command, expectedSelectionSeq: selected.selectionRevision }),
    clipId,
  );
  assert.equal(legacy.status, 200);
  assert.deepEqual((await legacy.json()).data, selected);
  const stale = await staff.select(
    wire({ ...command, expectedSelectionSeq: selected.selectionRevision + 1 }),
    clipId,
  );
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get("content-type"), "application/json");

  const wrongArm = await staff.select(
    request(encodeStaffOperation({ case: "captureRecipe", value: {} })),
    clipId,
  );
  assert.equal(wrongArm.status, 422);
  assert.equal(wrongArm.headers.get("content-type"), "application/json");
});
