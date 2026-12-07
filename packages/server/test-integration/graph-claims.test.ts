import { create, fromBinary, toBinary, toJson } from "@bufbuild/protobuf";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  compiledGraphFromWire,
  encodeNodeReceipt,
  GraphClaimSchema,
  GraphControlCommandSchema,
  GraphControlResultSchema,
  GraphGrantSchema,
  GraphRunSchema,
  requestSha256,
  sha256Hex,
  type CompiledGraph,
} from "@stateaction/contracts";
import { sealGraphRecipe } from "../src/acceptance/service.js";
import { ObjectHashError } from "../src/acceptance/storage.js";
import { hashServiceToken } from "../src/auth/service.js";
import { inTransaction } from "../src/catalog/catalog.js";
import {
  DEFAULT_RECIPE_REF,
  publishedRecipe,
} from "../src/jobs/recipe-release.js";
import type { GraphReleaseBinding } from "../src/jobs/graph-admission.js";
import { applyGraphAction } from "../src/jobs/graph-run.js";
import { jobHandlers } from "../src/jobs/http.js";
import { BootstrapCapabilityStore } from "../src/jobs/credentials.js";
import {
  admitNextJob,
  claimControllerLease,
  claimWorker,
  recordWorkerSubmissionIntent,
} from "../src/jobs/service.js";
import { acceptanceDeps, uploadOutput } from "./acceptance-harness.js";
import {
  depsFor,
  jobsDatabase,
  nonce,
  queuedJob,
  slotHolder,
  type JobsTestDb,
} from "./jobs-harness.js";

async function queueCpuPlan(db: JobsTestDb, graph: CompiledGraph) {
  const { jobId, recordingId } = await queuedJob(db, "clip_plan");
  await db.app.query(
    `INSERT INTO recording_capture_profiles (recording_id, source_manifest_sha256,
         state, capture_source_id, allowed_recipe_ids, recipe_id, recipe_sha256, recipe, evidence)
     SELECT id, source_manifest_sha256, 'selected', 'stateaction_mobile@1', ARRAY[$2], $2, $3, $4, '{}'::jsonb
     FROM recordings WHERE id = $1`,
    [recordingId, graph.recipe, graph.recipeSha256, graph],
  );
  return jobId;
}

test("the reconciler refuses an unbound graph before starting a workflow", async (t) => {
  const db = await jobsDatabase();
  t.after(() => db.close());
  const jobId = await queueCpuPlan(db, publishedRecipe(DEFAULT_RECIPE_REF)!);
  let calls = 0;
  const handlers = jobHandlers(() => ({
    ...depsFor(db),
    graphBindings: new Map(),
    taskStarter: {
      async start() {
        calls++;
        throw new Error("An unbound graph cannot be sent");
      },
    },
  }));
  const response = await handlers.reconcile(
    new Request("http://127.0.0.1/reconcile", { method: "POST" }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(
    (
      await db.app.query(
        "SELECT state, error_code, error_message FROM jobs WHERE id = $1",
        [jobId],
      )
    ).rows,
    [
      {
        state: "cancelled",
        error_code: "task_input_invalid",
        error_message: "deployment_binding_unavailable",
      },
    ],
  );
  assert.equal(
    (await db.app.query("SELECT 1 FROM job_recipe_node_claims")).rowCount,
    0,
  );
  assert.equal(calls, 0);
});

async function admitCpuPlan(db: JobsTestDb) {
  const graph = publishedRecipe(DEFAULT_RECIPE_REF)!;
  const jobId = await queueCpuPlan(db, graph);
  const codeRevision = "a".repeat(40);
  const bindings = new Map<string, GraphReleaseBinding>(
    Object.values(graph.nodes).map((node) => [
      node.module,
      {
        definitionFormat: "local",
        mode: node.resources.gpu ? "local_replay" : "local_cpu",
        gpu: node.resources.gpu,
        maxContainers: 1,
        maxBilledSeconds: 6000,
        microUsdPerCpuSecond: 0,
        microUsdPerGpuSecond: node.resources.gpu ? 100 : 0,
        codeRevision,
        paramsSha256: requestSha256(node.params),
        imageSha256: "8".repeat(64),
        definitionSha256: "9".repeat(64),
        moduleLockSha256: node.moduleLockSha256,
      },
    ]),
  );
  const deps = depsFor(db);
  const admitted = await admitNextJob({
    ...deps,
    config: { ...deps.config, codeRevision },
    graphBindings: bindings,
  });
  assert.equal(admitted.state, "admitted");
  const owner = "graph-controller";
  assert.equal(
    (
      await claimControllerLease(deps, {
        jobId,
        runRef: "local-render-run",
        owner,
      })
    ).granted,
    true,
  );
  return { jobId, graph, deps, owner, bindings };
}

const binaryGraphRequest = () =>
  new Request("http://127.0.0.1/graph", {
    headers: { accept: "application/x-protobuf" },
  });

async function binaryGraphSnapshot(
  handler: ReturnType<typeof jobHandlers>,
  jobId: string,
) {
  const reply = await handler.graphRun(binaryGraphRequest(), jobId);
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get("content-type"), "application/x-protobuf");
  return fromBinary(GraphRunSchema, new Uint8Array(await reply.arrayBuffer()));
}

test("graph claims bind admitted nodes and preserve the exact submit and cancellation boundary", async (t) => {
  const db = await jobsDatabase();
  t.after(() => db.close());
  const {
    jobId,
    graph,
    deps,
    owner: leaseOwner,
    bindings,
  } = await admitCpuPlan(db);
  assert.deepEqual(
    (
      await db.app.query(
        "SELECT recipe_ref, recipe_sha256, graph FROM job_recipe_graphs WHERE job_id = $1",
        [jobId],
      )
    ).rows,
    [{ recipe_ref: graph.recipe, recipe_sha256: graph.recipeSha256, graph }],
  );
  const handler = jobHandlers(() => deps);
  const read = await handler.graphRun(
    new Request("http://127.0.0.1/graph"),
    jobId,
  );
  assert.equal(read.status, 200);
  const document = (await read.json()).data;
  assert.equal(document.task.recipeSha256, graph.recipeSha256);
  assert.deepEqual(Object.keys(document.nodes).sort(), [
    "clips",
    "review_video",
  ]);
  assert.equal(document.nodes.clips.state, "pending");
  const pending = await binaryGraphSnapshot(handler, jobId);
  const jsonTask = toJson(GraphRunSchema, pending);
  assert.ok(jsonTask && typeof jsonTask === "object" && "task" in jsonTask);
  assert.equal(requestSha256(jsonTask.task), requestSha256(document.task));
  assert.equal("graph" in jsonTask, false);
  assert.ok(pending.compiledGraph);
  assert.deepEqual(
    compiledGraphFromWire(pending.compiledGraph),
    document.graph,
  );
  const pendingNode = pending.nodes.clips!;
  assert.equal(pendingNode.state, "pending");
  assert.equal(pendingNode.executionRef, undefined);
  assert.equal(pendingNode.startDeadline, undefined);
  assert.equal(pendingNode.startedAt, undefined);
  assert.equal(pendingNode.claimedAt, undefined);
  assert.equal(pendingNode.budgetSeconds, document.nodes.clips.budgetSeconds);
  assert.equal(
    requestSha256(pendingNode.binding),
    requestSha256(document.nodes.clips.binding),
  );
  assert.deepEqual(pendingNode.verifiedOutputs, []);
  assert.deepEqual(Object.keys(pending.parentNodes), []);
  const missing = await handler.graphRun(
    binaryGraphRequest(),
    "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  );
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("content-type"), "application/json");
  const noLegacyIntent = () =>
    recordWorkerSubmissionIntent(deps, { jobId, owner: leaseOwner });
  await assert.rejects(noLegacyIntent(), { code: "conflict" });
  const claim = (
    nodeId: string,
    owner: string,
    binding: unknown,
    sha: string,
  ) =>
    db.app.query("SELECT * FROM job_graph_issue_claim($1,$2,$3,$4,$5,30)", [
      jobId,
      nodeId,
      owner,
      binding,
      sha.repeat(64),
    ]);
  const begin = (nodeId: string) =>
    db.app.query("SELECT job_graph_begin_submission($1,$2,$3) AS outcome", [
      jobId,
      nodeId,
      leaseOwner,
    ]);
  const plan = bindings.get("clip_filter_passthrough@1")!;
  const video = bindings.get("recording_mp4_remux@1")!;
  await assert.rejects(claim("hand_pose", leaseOwner, plan, "1"), {
    code: "SAC04",
  });
  await assert.rejects(claim("clips", "stale-owner", plan, "1"), {
    code: "SAC04",
  });
  await assert.rejects(claim("clips", leaseOwner, video, "1"), {
    code: "SAC04",
  });
  const issueBytes = (owner: string) =>
    toBinary(
      GraphControlCommandSchema,
      create(GraphControlCommandSchema, {
        owner,
        command: {
          case: "issueNodeClaim",
          value: { nodeId: "clips", bindingSha256: requestSha256(plan) },
        },
      }),
    );
  const issueRequest = (body: Uint8Array<ArrayBuffer>) =>
    handler.graphControl(
      new Request("http://127.0.0.1/graph", {
        method: "POST",
        headers: {
          "content-type": "application/x-protobuf",
          accept: "application/x-protobuf",
        },
        body,
      }),
      jobId,
    );
  const malformed = await issueRequest(Uint8Array.of(0xff));
  assert.equal(malformed.status, 400);
  assert.equal(malformed.headers.get("content-type"), "application/json");
  const oversized = await issueRequest(new Uint8Array(1048577));
  assert.equal(oversized.status, 413);
  const stale = await issueRequest(issueBytes("stale-owner"));
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get("content-type"), "application/json");
  const issued = await issueRequest(issueBytes(leaseOwner));
  assert.equal(issued.status, 200);
  assert.equal(issued.headers.get("content-type"), "application/x-protobuf");
  const { result: issuedResult } = fromBinary(
    GraphControlResultSchema,
    new Uint8Array(await issued.arrayBuffer()),
  );
  assert.equal(issuedResult.case, "issued");
  const issue = issuedResult.value;
  const issuedSnapshot = await binaryGraphSnapshot(handler, jobId);
  assert.equal(issuedSnapshot.nodes.clips?.state, "issued");
  assert.equal(issuedSnapshot.nodes.clips?.startDeadline, issue.startDeadline);
  assert.ok(/^sa_svc_[A-Za-z0-9_-]{43}$/.test(issue.bootstrapToken));
  assert.ok(Number.isFinite(Date.parse(issue.startDeadline)));
  assert.ok(
    Date.parse(issue.executionDeadline) > Date.parse(issue.startDeadline),
  );
  assert.equal(
    await new BootstrapCapabilityStore(db.app).findByTokenSha256(
      hashServiceToken(issue.bootstrapToken),
    ),
    null,
  );
  await assert.rejects(noLegacyIntent(), { code: "conflict" });
  await assert.rejects(
    claimWorker(deps, {
      jobId,
      bootstrapToken: issue.bootstrapToken,
      invocationNonce: nonce(),
      executor: { kind: "local", localExecutionRef: "local-example" },
    }),
    { code: "conflict" },
  );
  assert.deepEqual(db.signed, []);
  assert.equal(
    (await claim("clips", leaseOwner, plan, "2")).rows[0].issued,
    false,
  );
  await assert.rejects(claim("review_video", leaseOwner, video, "2"), {
    code: "SAC04",
  });
  await assert.rejects(
    db.app.query(
      `INSERT INTO job_execution_evidence (job_id, kind, execution_ref, detail, recorded_by)
       VALUES ($1, 'pre_submission_rejected', NULL, '{}', 'fixture-repair')`,
      [jobId],
    ),
    { code: "SAC04" },
  );
  assert.equal(
    (await db.app.query("SELECT job_graph_settled($1) AS settled", [jobId]))
      .rows[0].settled,
    false,
  );
  assert.deepEqual((await begin("clips")).rows, [{ outcome: "started" }]);
  assert.deepEqual((await begin("clips")).rows, [
    { outcome: "already_started" },
  ]);
  await db.app.query(
    "SELECT job_graph_bind_call($1,'clips',$2,'local-example')",
    [jobId, leaseOwner],
  );
  await assert.rejects(
    db.app.query("SELECT job_graph_bind_call($1,'clips',$2,'local-other')", [
      jobId,
      leaseOwner,
    ]),
    { code: "SAC04" },
  );
  const terminal = (ref: string) =>
    db.app.query(
      "SELECT job_graph_record_terminal($1,'clips',$2,'local_child_reaped',$3,$4)",
      [jobId, leaseOwner, ref, { reason: "test_exit" }],
    );
  await assert.rejects(terminal("local-other"), { code: "SAC04" });
  await terminal("local-example");
  assert.equal(
    (await claim("review_video", leaseOwner, video, "2")).rows[0].issued,
    true,
  );
  await db.app.query(
    "UPDATE jobs SET state = 'cancel_requested' WHERE id = $1",
    [jobId],
  );
  assert.deepEqual((await begin("review_video")).rows, [
    { outcome: "never_submitted" },
  ]);
  const { rows } = await db.app.query(
    `SELECT node_id, kind, execution_ref FROM job_recipe_node_evidence WHERE job_id = $1 ORDER BY node_id`,
    [jobId],
  );
  assert.deepEqual(rows, [
    {
      node_id: "clips",
      kind: "local_child_reaped",
      execution_ref: "local-example",
    },
    { node_id: "review_video", kind: "never_submitted", execution_ref: null },
  ]);
  await assert.rejects(db.app.query("DELETE FROM job_recipe_node_evidence"), {
    code: "42501",
  });
});

for (const [state, reason] of [
  ["submitting", "graph_worker_unclaimed"],
  ["submit_unknown", "submission_unconfirmed"],
  ["needs_attention", "execution_needs_attention"],
] as const) {
  test(`a settled graph releases the admission slot from ${state}`, async (t) => {
    const db = await jobsDatabase();
    t.after(() => db.close());
    const { jobId, deps, owner, bindings } = await admitCpuPlan(db);
    const { accept, transport } = await acceptanceDeps(db);
    const nodeId = "clips";
    const control = (action: Parameters<typeof applyGraphAction>[2]) =>
      applyGraphAction(deps, jobId, action);
    await control({
      action: "issue_node_claim",
      owner,
      nodeId,
      bindingSha256: requestSha256(bindings.get("clip_filter_passthrough@1")!),
    });
    await control({ action: "begin_node_submission", owner, nodeId });
    await control({
      action: "record_node_call",
      owner,
      nodeId,
      executionRef: "local-no-claim",
    });
    assert.equal(await slotHolder(db), jobId);
    const skipUnstarted = () =>
      control({
        action: "record_node_result",
        owner,
        nodeId: "review_video",
        state: "skipped",
        errorCode: reason,
        receipt: null,
        files: [],
      });
    if (state === "submit_unknown") {
      await db.app.query("UPDATE jobs SET state = $2 WHERE id = $1", [
        jobId,
        state,
      ]);
      await assert.rejects(skipUnstarted(), {
        message:
          "an unresolved submission does not authorize skipping other nodes",
      });
    }
    await control({
      action: "record_node_terminal",
      owner,
      nodeId,
      executionRef: "local-no-claim",
      kind: "local_child_reaped",
      observed: { exitCode: 1 },
    });
    await control({
      action: "record_node_result",
      owner,
      nodeId,
      state: "failed",
      errorCode: "node_receipt_unavailable",
      receipt: null,
      files: [],
    });
    if (state === "needs_attention") {
      await control({
        action: "issue_node_claim",
        owner,
        nodeId: "review_video",
        bindingSha256: requestSha256(bindings.get("recording_mp4_remux@1")!),
      });
      await assert.rejects(skipUnstarted(), {
        message: "a live or started claim cannot be skipped",
      });
    }
    await db.app.query("UPDATE jobs SET state = $2 WHERE id = $1", [
      jobId,
      state,
    ]);
    await skipUnstarted();
    if (state === "needs_attention") {
      assert.deepEqual(
        (
          await db.app.query(
            "SELECT kind,execution_ref FROM job_recipe_node_evidence WHERE job_id = $1 AND node_id = 'review_video'",
            [jobId],
          )
        ).rows,
        [{ kind: "never_submitted", execution_ref: null }],
      );
    }
    assert.equal(await sealGraphRecipe(accept, transport, jobId, owner), true);
    assert.equal(await slotHolder(db), null);
    assert.deepEqual(
      (
        await db.app.query(
          `SELECT j.state, j.error_code, j.claimed_at, e.kind, e.detail
       FROM jobs j JOIN job_execution_evidence e ON e.job_id = j.id WHERE j.id = $1`,
          [jobId],
        )
      ).rows,
      [
        {
          state: "failed",
          error_code: reason,
          claimed_at: null,
          kind: "graph_nodes_terminal",
          detail: { reason },
        },
      ],
    );
  });
}

async function proveGraphOutput(
  t: TestContext,
  expireBeforeSettlement: boolean,
  claimFormat: "protobuf" | "json",
  typedReceipt = false,
) {
  const db = await jobsDatabase();
  t.after(() => db.close());
  const { jobId, graph, deps, owner, bindings } = await admitCpuPlan(db);
  const { accept, transport } = await acceptanceDeps(db);
  const nodeId = "review_video";
  const bindingSha256 = requestSha256(bindings.get("recording_mp4_remux@1")!);
  const issued = await applyGraphAction(deps, jobId, {
    action: "issue_node_claim",
    owner,
    nodeId,
    bindingSha256,
  });
  assert.equal(issued.state, "issued");
  assert.ok("bootstrapToken" in issued);
  const invocationNonce = nonce();
  const executionRef = "local-video";
  await applyGraphAction(deps, jobId, {
    action: "begin_node_submission",
    owner,
    nodeId,
  });
  await applyGraphAction(deps, jobId, {
    action: "record_node_call",
    owner,
    nodeId,
    executionRef,
  });
  const claim = {
    nodeId,
    invocationNonce,
    executionRef,
    backend: "local",
    bindingSha256,
  };
  const handlers = jobHandlers(() => deps);
  const sendClaim = (
    bytes: string | Uint8Array<ArrayBuffer>,
    format: "protobuf" | "json",
    token = issued.bootstrapToken,
  ) =>
    handlers.graphClaim(
      new Request(
        "http://127.0.0.1/internal/v1/jobs/" + jobId + "/graph/claim",
        {
          method: "POST",
          body: bytes,
          headers: {
            authorization: "Bearer " + token,
            accept: "application/x-protobuf",
            "content-type":
              format === "protobuf"
                ? "application/x-protobuf"
                : "application/json",
          },
        },
      ),
      jobId,
    );
  const encode = (fields: Partial<typeof claim> = {}) =>
    toBinary(
      GraphClaimSchema,
      create(GraphClaimSchema, { ...claim, ...fields }),
    );
  if (claimFormat === "protobuf") {
    for (const [body, status] of [
      [Uint8Array.of(255), 400],
      [encode({ invocationNonce: "" }), 400],
      [new Uint8Array(8193), 413],
      [encode({ bindingSha256: "f".repeat(64) }), 404],
    ] as const) {
      const rejected = await sendClaim(body, "protobuf");
      assert.equal(rejected.status, status);
      assert.equal(rejected.headers.get("content-type"), "application/json");
    }
    assert.equal(
      (await sendClaim(encode(), "protobuf", "sa_svc_" + "z".repeat(43)))
        .status,
      403,
    );
    assert.deepEqual(db.signed, []);
  }
  const response = await sendClaim(
    claimFormat === "protobuf" ? encode() : JSON.stringify(claim),
    claimFormat,
  );
  assert.equal(response.status, 200);
  const grant = await (async () => {
    if (claimFormat === "json") {
      assert.equal(response.headers.get("content-type"), "application/json");
      return (await response.json()).data;
    }
    assert.equal(
      response.headers.get("content-type"),
      "application/x-protobuf",
    );
    const message = fromBinary(
      GraphGrantSchema,
      new Uint8Array(await response.arrayBuffer()),
    );
    assert.ok(/^[0-9a-f-]{36}$/.test(message.requestId));
    assert.ok(/^sa_svc_[A-Za-z0-9_-]{43}$/.test(message.uploadToken));
    assert.ok(message.task !== undefined && message.source !== undefined);
    assert.ok(message.binding !== undefined);
    const task = toJson(GraphGrantSchema, message);
    const pinnedTask = (
      await db.app.query(
        "SELECT task_input FROM job_inputs WHERE job_id = $1",
        [jobId],
      )
    ).rows[0].task_input;
    assert.ok(task && typeof task === "object" && "task" in task);
    assert.equal(requestSha256(task.task), requestSha256(pinnedTask));
    assert.equal("graph" in task, false);
    assert.ok(message.compiledGraph);
    assert.deepEqual(compiledGraphFromWire(message.compiledGraph), graph);
    const binding = message.binding;
    assert.equal(requestSha256(binding), bindingSha256);
    assert.equal(message.clipPlan === undefined, true);
    return { task: message.task, source: message.source, binding };
  })();
  const replay =
    claimFormat === "protobuf"
      ? await sendClaim(JSON.stringify(claim), "json")
      : await sendClaim(encode(), "protobuf");
  assert.equal(replay.status, 403);
  assert.equal(db.signed.length, 1);
  const { targetId: recordingId, sourceManifestSha256 } = grant.task;
  assert.ok(typeof recordingId === "string");
  const video = await uploadOutput(
    transport,
    {
      jobId,
      recordingId,
      nonce: invocationNonce,
      authority: { kind: "job", jobId, nodeId },
    },
    "nodes/review_video/video.mp4",
    "recording_mp4",
    Buffer.from("synthetic bytes for digest verification"),
  );
  await applyGraphAction(deps, jobId, {
    action: "record_node_terminal",
    owner,
    nodeId,
    executionRef,
    kind: "local_child_reaped",
    observed: { exitCode: 0 },
  });
  const receipt =
    " \n" +
    JSON.stringify(
      {
        schema: "stateaction.recipe-node-receipt/v2",
        jobId,
        nodeId,
        recordingId,
        recipeRef: graph.recipe,
        recipeSha256: graph.recipeSha256,
        module: "recording_mp4_remux@1",
        sourceManifestSha256,
        sourceFileId: grant.source.fileId,
        sourceSha256: grant.source.sha256,
        claimRef: invocationNonce,
        executionRef,
        binding: grant.binding,
        requestSha256: "a".repeat(64),
        status: "succeeded",
        counts: {},
        outputs: {
          video: {
            kind: "review_video@1",
            files: {
              video: {
                name: "video.mp4",
                sha256: video.sha,
                sizeBytes: video.size,
              },
            },
          },
        },
      },
      null,
      2,
    ) +
    "\n";
  let elapsed = 0;
  let hashes = 0;
  let transient = true;
  const now = Date.now.bind(Date);
  t.mock.method(Date, "now", () => now() + elapsed);
  const slow = {
    ...deps,
    acceptance: {
      ...accept,
      hasher: {
        async hash(key: string, bytes: number, boundMs: number) {
          if (transient) {
            transient = false;
            throw new ObjectHashError(
              "object_read_failed",
              "fixture connection lost",
            );
          }
          hashes++;
          assert.ok(boundMs > 26_000);
          const result = await accept.hasher.hash(key, bytes, boundMs);
          elapsed += 26_000;
          return result;
        },
      },
    },
  };
  const rawReceipt = typedReceipt
    ? encodeNodeReceipt(JSON.parse(receipt))
    : new TextEncoder().encode(receipt);
  const result = async (raw = rawReceipt, expectedStatus = 200) => {
    const files = [
      {
        port: "video",
        logicalFile: "video",
        name: "video.mp4",
        fileId: video.fileId,
      },
    ];
    const body =
      claimFormat === "protobuf"
        ? toBinary(
            GraphControlCommandSchema,
            create(GraphControlCommandSchema, {
              owner,
              command: {
                case: "recordNodeResult",
                value: {
                  nodeId,
                  state: "succeeded",
                  receipt: raw,
                  files,
                },
              },
            }),
          )
        : JSON.stringify({
            owner,
            action: "record_node_result",
            nodeId,
            state: "succeeded",
            errorCode: null,
            receipt,
            files,
          });
    const response = await jobHandlers(() => slow).graphControl(
      new Request("http://127.0.0.1/graph", {
        method: "POST",
        body,
        headers: {
          "content-type":
            claimFormat === "protobuf"
              ? "application/x-protobuf"
              : "application/json",
          accept: "application/x-protobuf",
        },
      }),
      jobId,
    );
    assert.equal(response.status, expectedStatus);
    if (expectedStatus !== 200) {
      assert.match(
        response.headers.get("content-type") ?? "",
        /^application\/json/,
      );
      return;
    }
    if (claimFormat === "json") {
      assert.equal(response.headers.get("content-type"), "application/json");
      return (await response.json()).data;
    }
    assert.equal(
      response.headers.get("content-type"),
      "application/x-protobuf",
    );
    const { result } = fromBinary(
      GraphControlResultSchema,
      new Uint8Array(await response.arrayBuffer()),
    );
    assert.equal(result.case, "state");
    return { state: result.value };
  };
  await assert.rejects(
    db.app.query("DELETE FROM job_graph_file_verifications"),
    { code: "42501" },
  );
  await assert.rejects(
    db.app.query(
      "SELECT job_graph_record_result($1,$2,$3,'succeeded',NULL,$4,$5,$6)",
      [
        jobId,
        nodeId,
        owner,
        receipt,
        JSON.stringify([
          {
            port: "video",
            logicalFile: "video",
            name: "video.mp4",
            fileId: video.fileId,
            artifactType: "review_video@1",
            sha256: video.sha,
            sizeBytes: String(video.size),
          },
        ]),
        "a".repeat(64),
      ],
    ),
    { code: "SAC04" },
  );
  assert.deepEqual(await result(), { state: "verifying" });
  assert.equal(
    (
      await db.app.query(
        "SELECT 1 FROM job_recipe_node_results WHERE job_id = $1 AND node_id = $2",
        [jobId, nodeId],
      )
    ).rowCount,
    0,
  );
  assert.deepEqual(await result(), { state: "verifying" });
  assert.equal(
    (
      await db.app.query(
        "SELECT 1 FROM job_graph_file_verifications WHERE file_id = $1",
        [video.fileId],
      )
    ).rowCount,
    1,
  );
  assert.equal(
    (
      await db.app.query(
        "SELECT 1 FROM job_recipe_node_outputs WHERE file_id = $1",
        [video.fileId],
      )
    ).rowCount,
    0,
  );
  if (expireBeforeSettlement) {
    await inTransaction(db.owner, async (fixture) => {
      await fixture.query(
        "ALTER TABLE jobs DISABLE TRIGGER jobs_orchestration_guard",
      );
      await fixture.query(
        `UPDATE jobs SET start_deadline = clock_timestamp() - interval '2 seconds',
           execution_deadline = clock_timestamp() - interval '1 second' WHERE id = $1`,
        [jobId],
      );
      await fixture.query(
        "ALTER TABLE jobs ENABLE TRIGGER jobs_orchestration_guard",
      );
    });
    assert.deepEqual(await result(), { state: "recorded" });
    assert.deepEqual(await result(), { state: "recorded" });
    assert.equal(hashes, 1);
    assert.deepEqual(
      (
        await db.app.query(
          `SELECT state,error_code,(SELECT count(*)::int FROM job_recipe_node_outputs o
         WHERE o.job_id = r.job_id) AS outputs
       FROM job_recipe_node_results r WHERE r.job_id = $1 AND r.node_id = $2`,
          [jobId, nodeId],
        )
      ).rows,
      [{ state: "failed", error_code: "execution_deadline", outputs: 0 }],
    );
    return;
  }
  assert.deepEqual(await result(), { state: "recorded" });
  assert.deepEqual(await result(), { state: "recorded" });
  const completed = await binaryGraphSnapshot(
    jobHandlers(() => deps),
    jobId,
  );
  const completedNode = completed.nodes[nodeId]!;
  assert.equal(completedNode.state, "succeeded");
  assert.equal(completedNode.executionRef, executionRef);
  assert.ok(completedNode.startedAt && completedNode.claimedAt);
  assert.equal(completedNode.verifiedOutputs.length, 1);
  const output = completedNode.verifiedOutputs[0]!;
  assert.equal(output.fileId, video.fileId);
  assert.equal(output.port, "video");
  assert.equal(output.artifactType, "review_video@1");
  assert.equal(output.sha256, video.sha);
  assert.equal(output.sizeBytes, BigInt(video.size));
  const persisted = (
    await db.app.query(
      `SELECT receipt_sha256, receipt_bytes, receipt_proto_bytes, receipt, fingerprint_sha256
       FROM job_recipe_node_results WHERE job_id = $1 AND node_id = $2`,
      [jobId, nodeId],
    )
  ).rows[0];
  assert.equal(persisted.receipt_sha256, sha256Hex(rawReceipt));
  assert.deepEqual(persisted.receipt, JSON.parse(receipt));
  assert.equal(persisted.receipt_bytes, typedReceipt ? null : receipt);
  assert.deepEqual(
    persisted.receipt_proto_bytes,
    typedReceipt ? Buffer.from(rawReceipt) : null,
  );
  if (typedReceipt) {
    const differentWire = new Uint8Array([...rawReceipt, 0xa0, 0x06, 0x01]);
    await result(differentWire, 409);
    await assert.rejects(
      db.app.query(
        "SELECT job_graph_record_result_proto($1,$2,$3,'succeeded',NULL,$4,$5,'[]',$6)",
        [
          jobId,
          nodeId,
          owner,
          Buffer.from(rawReceipt),
          { ...persisted.receipt, counts: { changed: 1 } },
          persisted.fingerprint_sha256,
        ],
      ),
      { code: "SAC01" },
    );
    const sqlReplay =
      "SELECT job_graph_record_result_proto($1,$2,$3,'succeeded',NULL,$4,$5,'[]',$6)";
    await assert.rejects(
      db.app.query(sqlReplay, [
        jobId,
        nodeId,
        owner,
        Buffer.from(rawReceipt),
        { ...persisted.receipt, overBudget: "x".repeat(1048576) },
        persisted.fingerprint_sha256,
      ]),
      {
        code: "SAC04",
        message: "node receipt projection exceeds the admitted cap",
      },
    );
    await inTransaction(db.owner, async (fixture) => {
      await fixture.query(
        "ALTER TABLE jobs DISABLE TRIGGER jobs_orchestration_guard",
      );
      await fixture.query(
        `UPDATE jobs SET start_deadline = clock_timestamp() - interval '2 seconds',
           execution_deadline = clock_timestamp() - interval '1 second' WHERE id = $1`,
        [jobId],
      );
      await fixture.query(
        "ALTER TABLE jobs ENABLE TRIGGER jobs_orchestration_guard",
      );
    });
    assert.deepEqual(await result(), { state: "recorded" });
    await result(differentWire, 409);

    await inTransaction(db.owner, async (fixture) => {
      await fixture.query(
        "ALTER TABLE jobs DISABLE TRIGGER jobs_orchestration_guard",
      );
      await fixture.query(
        "UPDATE jobs SET controller_lease_owner = NULL, controller_lease_expires_at = NULL WHERE id = $1",
        [jobId],
      );
      await fixture.query(
        "ALTER TABLE jobs ENABLE TRIGGER jobs_orchestration_guard",
      );
    });
    await assert.rejects(
      db.app.query(sqlReplay, [
        jobId,
        nodeId,
        null,
        Buffer.from(rawReceipt),
        persisted.receipt,
        persisted.fingerprint_sha256,
      ]),
      {
        code: "SAC04",
        message: "node settlement requires the current job and lease",
      },
    );
    assert.equal(
      (
        await db.app.query(
          "SELECT has_function_privilege(current_user, 'job_graph_settle_receipt(uuid,text,text,text,text,text,bytea,jsonb,jsonb,text)', 'EXECUTE') AS allowed",
        )
      ).rows[0]?.allowed,
      false,
    );
  }
  assert.equal(hashes, 1);
  assert.equal(
    (
      await db.app.query(
        "SELECT 1 FROM job_recipe_node_outputs WHERE file_id = $1",
        [video.fileId],
      )
    ).rowCount,
    1,
  );
}

test("a slow graph output streams under a bounded deadline and resumes from the saved digest", (t) =>
  proveGraphOutput(t, false, "protobuf"));
test("a durable graph digest cannot publish outputs after the database execution deadline", (t) =>
  proveGraphOutput(t, true, "json"));

test("binary node settlement commits exact bytes and normalized evidence through restricted HTTP", (t) =>
  proveGraphOutput(t, false, "protobuf", true));
