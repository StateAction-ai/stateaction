import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeStaffOperation,
  encodeStaffOperationSuccess,
  STAFF_OPERATION_MEDIA_TYPE,
} from "@stateaction/contracts/staff-operations";
import { submitJobControl } from "../lib/client-api.ts";

const command = {
  requestId: "260fe613-7dd0-4a89-a3e7-effbb5439d04",
  jobId: "260fe613-7dd0-4a89-a3e7-effbb5439d01",
  action: "retry",
  expectedState: "cancelled",
};

test("browser job control reads bounded protobuf and JSON while keeping curated errors", async (t) => {
  const data = {
    action: "retry",
    jobId: command.jobId,
    state: "cancelled",
    retryJobId: command.requestId,
    replayed: true,
    guidance: { code: "superseded", instruction: "Use the newer job." },
  };
  let response = new Response(
    encodeStaffOperationSuccess(
      { case: "jobControl", value: data },
      "http-request",
    ),
    { headers: { "Content-Type": STAFF_OPERATION_MEDIA_TYPE } },
  );
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/v1/jobs/" + command.jobId + "/control");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["X-StateAction-Client"], "web");
    assert.equal(options.headers["Content-Type"], STAFF_OPERATION_MEDIA_TYPE);
    assert.equal(
      options.headers.Accept,
      STAFF_OPERATION_MEDIA_TYPE + ", application/json",
    );
    assert.deepEqual(decodeStaffOperation(options.body, "jobControl"), command);
    return response;
  });
  const expected = {
    ok: true,
    state: data.state,
    retryJobId: data.retryJobId,
    replayed: true,
    instruction: data.guidance.instruction,
  };
  assert.deepEqual(await submitJobControl(command), expected);
  response = Response.json({ data });
  assert.deepEqual(await submitJobControl(command), expected);
  response = Response.json(
    { error: { message: "stale_state: private diagnostics" } },
    { status: 409 },
  );
  assert.deepEqual(await submitJobControl(command), {
    ok: false,
    code: "stale",
    message: "The job changed since this page loaded. The page was refreshed.",
  });
  response = new Response(new Uint8Array(16385), {
    headers: { "Content-Type": STAFF_OPERATION_MEDIA_TYPE },
  });
  assert.equal((await submitJobControl(command)).code, "unavailable");
});
