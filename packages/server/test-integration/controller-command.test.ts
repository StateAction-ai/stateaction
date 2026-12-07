import {
  create,
  fromBinary,
  toBinary,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import assert from "node:assert/strict";
import test from "node:test";
import {
  ControllerCommandSchema,
  ControllerReplySchema,
} from "@stateaction/contracts";
import type { AuthRuntime } from "../src/auth/runtime.js";
import { issueControllerCapability } from "../src/jobs/credentials.js";
import { jobRouteHandlers } from "../src/jobs/next.js";
import { admitNextJob } from "../src/jobs/service.js";
import {
  depsFor,
  jobRow,
  jobsDatabase,
  queuedJob,
  slotHolder,
} from "./jobs-harness.js";

const protobuf = "application/x-protobuf";
type Command = NonNullable<
  MessageInitShape<typeof ControllerCommandSchema>["command"]
>;

test("controller negotiates live Protobuf commands under the same workflow lease fence", async (t) => {
  const db = await jobsDatabase();
  t.after(() => db.close());
  const deps = depsFor(db);
  const { jobId } = await queuedJob(db);
  assert.equal((await admitNextJob(deps)).state, "admitted");
  assert.equal(await slotHolder(db), jobId);
  const other = await queuedJob(db);
  const route = jobRouteHandlers(
    () => ({ pool: db.app }) as AuthRuntime,
    () => deps,
  );
  const token = async (
    kind: "workflow" | "cron",
    scope: "jobs:reconcile" | "jobs:status",
  ) =>
    (
      await issueControllerCapability(db.owner, {
        kind,
        scopes: [scope],
        label: "controller command fixture",
        ttlSeconds: 3600,
      })
    ).token;
  const workflow = await token("workflow", "jobs:reconcile");
  const cron = await token("cron", "jobs:reconcile");
  const statusOnly = await token("workflow", "jobs:status");
  const post = (
    body: string | Uint8Array<ArrayBuffer>,
    bearer: string,
    id = jobId,
  ) =>
    route.controller(
      new Request("http://127.0.0.1/controller", {
        method: "POST",
        headers: {
          authorization: "Bearer " + bearer,
          "content-type":
            typeof body === "string" ? "application/json" : protobuf,
          accept: protobuf,
        },
        body,
      }),
      id,
    );
  const encode = (command: Command) =>
    toBinary(
      ControllerCommandSchema,
      create(ControllerCommandSchema, { command }),
    );
  const send = async (command: Command, id = jobId) => {
    const response = await post(encode(command), workflow, id);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), protobuf);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const responseBody = fromBinary(
      ControllerReplySchema,
      new Uint8Array(await response.arrayBuffer()),
    );
    assert.ok(/^[0-9a-f-]{36}$/.test(responseBody.requestId));
    return responseBody.reply;
  };
  const runRef = "fixture-workflow",
    owner = "fixture-owner";
  const record = { case: "recordWorkflowRun", value: { runRef } } as const;
  const claim = (runRef: string, owner: string) =>
    ({ case: "claimLease", value: { runRef, owner } }) as const;
  const renew = (owner: string) =>
    ({ case: "renewLease", value: { owner } }) as const;
  for (const [response, status] of [
    [await post(encode(record), cron), 403],
    [await post(encode(record), statusOnly), 403],
    [await post(Uint8Array.of(0xff), workflow), 400],
    [await post(new Uint8Array(73729), workflow), 413],
  ] as const) {
    assert.equal(response.status, status);
    assert.match(
      response.headers.get("content-type") ?? "",
      /^application\/json/,
    );
  }
  assert.deepEqual(await send(record), { case: "recorded", value: true });
  assert.deepEqual(await send(record), { case: "recorded", value: false });
  const differentRun = await send(claim("another-run", owner));
  assert.equal(differentRun.case, "claimLease");
  assert.deepEqual(differentRun.value.outcome, {
    case: "reason",
    value: "different_run",
  });
  const notActive = await send(claim(runRef, owner), other.jobId);
  assert.equal(notActive.case, "claimLease");
  assert.deepEqual(notActive.value.outcome, {
    case: "reason",
    value: "not_active",
  });
  const granted = await send(claim(runRef, owner));
  assert.equal(granted.case, "claimLease");
  assert.equal(granted.value.outcome.case, "expiresAt");
  assert.ok(Number.isFinite(Date.parse(granted.value.outcome.value)));
  const staleClaim = await send(claim(runRef, "other-owner"));
  assert.equal(staleClaim.case, "claimLease");
  assert.deepEqual(staleClaim.value.outcome, {
    case: "reason",
    value: "live_owner",
  });
  const staleRenewal = await send(renew("other-owner"));
  assert.equal(staleRenewal.case, "renewLease");
  assert.equal(staleRenewal.value.expiresAt, undefined);
  const renewed = await send(renew(owner));
  assert.equal(renewed.case, "renewLease");
  assert.ok(Number.isFinite(Date.parse(renewed.value.expiresAt ?? "")));
  assert.equal((await jobRow(db, jobId)).controller_lease_owner, owner);
  const legacy = await post(
    JSON.stringify({ action: "record_worker_submission", owner }),
    workflow,
  );
  assert.equal(legacy.status, 200);
  assert.match(legacy.headers.get("content-type") ?? "", /^application\/json/);
  assert.equal((await legacy.json()).data.state, "recorded");
  const replay = await post(
    JSON.stringify({ action: "record_worker_submission", owner }),
    workflow,
  );
  assert.deepEqual((await replay.json()).data, { state: "already_recorded" });
});
