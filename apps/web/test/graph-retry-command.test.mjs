import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeGraphRetryConfirm,
  decodeGraphRetryQueued,
  encodeGraphRetryConfirm,
  encodeGraphRetryQueued,
  GRAPH_RETRY_MEDIA_TYPE,
} from "@stateaction/contracts/graph-retry";
import { postRecordingProtobuf } from "../components/recordings/commands.ts";

test("recording retry posts typed confirmation and preserves safe errors and JSON responses", async (t) => {
  const input = {
    scope: "failed_clips",
    requestId: "260fe613-7dd0-4a89-a3e7-effbb5439d04",
    expectedPlanSha256: "a".repeat(64),
    reason: "Retry failed clips",
  };
  const data = { jobIds: [input.requestId], replayed: false };
  const path = "/graph-retries/confirm";
  const call = () =>
    postRecordingProtobuf(
      path,
      encodeGraphRetryConfirm(input),
      GRAPH_RETRY_MEDIA_TYPE,
      decodeGraphRetryQueued,
    );

  let response = new Response(encodeGraphRetryQueued(data, "http-request"), {
    status: 201,
    headers: { "Content-Type": GRAPH_RETRY_MEDIA_TYPE },
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, path);
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["x-stateaction-client"], "web");
    assert.equal(options.headers["content-type"], GRAPH_RETRY_MEDIA_TYPE);
    assert.equal(
      options.headers.accept,
      GRAPH_RETRY_MEDIA_TYPE + ", application/json",
    );
    assert.deepEqual(decodeGraphRetryConfirm(options.body), {
      schemaVersion: 1,
      ...input,
    });
    return response;
  });

  assert.deepEqual(await call(), data);
  response = Response.json({ data: { ...data, replayed: true } });
  assert.deepEqual(await call(), { ...data, replayed: true });
  response = Response.json(
    { error: { message: "plan_changed" } },
    { status: 409 },
  );
  await assert.rejects(call, /plan changed. Refresh and review/i);
  response = Response.json(
    { error: { message: "opaque denial" } },
    { status: 403 },
  );
  await assert.rejects(call, /staff session is required/);
});
