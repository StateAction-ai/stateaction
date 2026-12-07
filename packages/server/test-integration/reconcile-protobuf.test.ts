import { fromBinary } from "@bufbuild/protobuf";
import assert from "node:assert/strict";
import test from "node:test";
import { ReconcileResultSchema } from "@stateaction/contracts";
import type { AuthRuntime } from "../src/auth/runtime.js";
import { issueControllerCapability } from "../src/jobs/credentials.js";
import { jobRouteHandlers } from "../src/jobs/next.js";
import { recordWorkflowRun } from "../src/jobs/service.js";
import {
  depsFor,
  jobsDatabase,
  queuedJob,
  slotHolder,
} from "./jobs-harness.js";

const protobuf = "application/x-protobuf";

test("reconcile negotiates all admission states and keeps dispatch ambiguity bounded", async (t) => {
  const db = await jobsDatabase();
  t.after(() => db.close());
  const deps = depsFor(db);
  const calls: { jobId: string; dispatchKey: string }[] = [];
  const routes = jobRouteHandlers(
    () => ({ pool: db.app }) as AuthRuntime,
    () => ({
      ...deps,
      taskStarter: {
        async start(input) {
          calls.push(input);
          if (calls.length === 1)
            throw new Error("fixture acknowledgement lost");
          await recordWorkflowRun(deps, {
            jobId: input.jobId,
            runRef: "fixture-repair",
          });
          return { taskRunId: "fixture-repair" };
        },
      },
    }),
  );
  const token = async (
    kind: "cron" | "workflow",
    scope: "jobs:repair" | "jobs:status",
  ) =>
    (
      await issueControllerCapability(db.owner, {
        kind,
        scopes: [scope],
        label: "fixture reconcile",
        ttlSeconds: 3600,
      })
    ).token;
  const cron = await token("cron", "jobs:repair");
  const workflow = await token("workflow", "jobs:repair");
  const statusOnly = await token("workflow", "jobs:status");
  const post = (bearer?: string, accept = protobuf) =>
    routes.reconcile(
      new Request("http://127.0.0.1/internal/v1/jobs/reconcile", {
        method: "POST",
        headers: {
          accept,
          ...(bearer && { authorization: "Bearer " + bearer }),
        },
      }),
    );
  const binary = async (bearer: string) => {
    const response = await post(bearer);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), protobuf);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const result = fromBinary(
      ReconcileResultSchema,
      new Uint8Array(await response.arrayBuffer()),
    );
    assert.ok(/^[0-9a-f-]{36}$/.test(result.requestId));
    return result;
  };

  for (const [response, status] of [
    [await post(), 401],
    [await post(statusOnly), 403],
  ] as const) {
    assert.equal(response.status, status);
    assert.match(
      response.headers.get("content-type") ?? "",
      /^application\/json/,
    );
  }
  const idle = await binary(workflow);
  assert.equal(idle.admission.case, "idle");
  assert.deepEqual(idle.pendingDispatches, []);

  const { jobId } = await queuedJob(db);
  const first = await binary(cron);
  assert.equal(first.admission.case, "admitted");
  assert.equal(first.admission.value.jobId, jobId);
  assert.equal(first.admission.value.dispatchKey, "job:" + jobId);
  assert.ok(
    Number.isFinite(Date.parse(first.admission.value.executionDeadline)),
  );
  assert.equal(first.pendingDispatches.length, 1);
  assert.equal(first.pendingDispatches[0]?.jobId, jobId);
  assert.equal(first.pendingDispatches[0]?.dispatchKey, "job:" + jobId);
  assert.deepEqual(calls, [{ jobId, dispatchKey: "job:" + jobId }]);

  const second = await binary(cron);
  assert.equal(second.admission.case, "slotBusy");
  assert.equal(second.admission.value.holderJobId, jobId);
  assert.deepEqual(second.pendingDispatches, []);
  assert.equal(await slotHolder(db), jobId);
  assert.deepEqual(
    calls,
    Array(2).fill({ jobId, dispatchKey: "job:" + jobId }),
  );

  const legacy = await post(cron, "application/json, " + protobuf + ";q=0");
  assert.equal(legacy.status, 200);
  assert.match(legacy.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual((await legacy.json()).data, {
    admission: { state: "slot_busy", holderJobId: jobId },
    pendingDispatches: [],
  });
  assert.equal(calls.length, 2);
});
