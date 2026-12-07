import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  encodeNodeReceipt,
  NODE_RECEIPT_MAX_BYTES,
  requestSha256,
  sha256Hex,
} from "@stateaction/contracts";
import { claimGraphNode } from "../src/jobs/graph-run.js";
import { previewGraphRetry } from "../src/jobs/graph-retry.js";

test("graph retry proves the exact original bytes and projection of retained receipts", async () => {
  const path = new URL(
    "../../contracts/conformance/recipe-node-receipt.json",
    import.meta.url,
  );
  const legacy = readFileSync(path, "utf8");
  const receipt = JSON.parse(legacy);
  const binary = encodeNodeReceipt(receipt);
  const binaryDigest = sha256Hex(binary);
  const legacyDigest = sha256Hex(Buffer.from(legacy));
  const node = {
    state: "succeeded",
    binding: { environment: "local" },
    gpu_cost_cents: 0,
    compute_cost_cents: 0,
    fingerprint_sha256: "a".repeat(64),
  };
  const retained = {
    ...node,
    node_id: "legacy",
    receipt,
    receipt_bytes: legacy,
    receipt_proto_bytes: null,
    receipt_sha256: legacyDigest,
  };
  const typed = {
    ...node,
    node_id: "typed",
    receipt,
    receipt_bytes: null,
    receipt_proto_bytes: binary,
    receipt_sha256: binaryDigest,
  };
  const parent = {
    id: "parent",
    state: "failed",
    ordinal: 0,
    source_manifest_sha256: "b".repeat(64),
    clip_selection_seq: 1,
    clip: { id: "clip" },
    graph: {
      recipeSha256: "c".repeat(64),
      topoOrder: ["legacy", "typed", "retry"],
      nodes: {
        legacy: { scope: "clip", producers: [] },
        typed: { scope: "clip", producers: [] },
        retry: { scope: "clip", producers: ["legacy", "typed"] },
      },
    },
  };
  const preview = (nodes = ["retry"]) =>
    previewGraphRetry(
      {
        pool: {
          query: async (sql: string, values: unknown[]) => {
            if (sql.includes("SELECT j.id")) return { rows: [parent] };
            assert.match(
              sql,
              /coalesce\(r.receipt_proto_bytes,original.receipt_proto_bytes\)/,
            );
            assert.match(sql, new RegExp(String(NODE_RECEIPT_MAX_BYTES)));
            assert.deepEqual(values, [parent.id]);
            return {
              rows: [
                retained,
                typed,
                {
                  ...node,
                  node_id: "retry",
                  state: "failed",
                  receipt: null,
                  receipt_bytes: null,
                  receipt_proto_bytes: null,
                  receipt_sha256: null,
                },
              ],
            };
          },
        } as unknown as Parameters<typeof previewGraphRetry>[0]["pool"],
      },
      "staff",
      "recording",
      { clipId: "clip", parentJobId: parent.id, nodes },
    );

  const plan = await preview();
  assert.ok("reuse" in plan);
  assert.deepEqual(
    plan.reuse.map(({ nodeId, receiptSha256 }) => [nodeId, receiptSha256]),
    [
      ["legacy", legacyDigest],
      ["typed", binaryDigest],
    ],
  );

  const refused = {
    code: "conflict",
    message: "retry_retained_output_unproved",
  };
  typed.receipt_sha256 = legacyDigest;
  await assert.rejects(preview(), refused);
  typed.receipt_sha256 = binaryDigest;
  typed.receipt = { ...receipt, counts: {} };
  await assert.rejects(preview(), refused);
  const replace = await preview(["typed"]);
  assert.ok("reuse" in replace);
  assert.deepEqual(replace.execute, ["typed", "retry"]);
  assert.deepEqual(
    replace.reuse.map(({ nodeId }) => nodeId),
    ["legacy"],
  );
});

test("claim rolls back before signing inputs when producer receipt proof is missing", async () => {
  const receipt = JSON.parse(
    readFileSync(
      new URL(
        "../../contracts/conformance/recipe-node-receipt.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const binary = encodeNodeReceipt(receipt);
  const binding = { environment: "local" };
  const steps: string[] = [];
  const deps = {
    pool: {
      connect: async () => ({
        async query(sql: string) {
          if (sql.includes("SELECT g.graph"))
            return {
              rows: [
                {
                  graph: { nodes: { producer: { scope: "clip" } } },
                  task: {},
                  binding,
                  inputs: { video: { from: "producer.out" } },
                  execution_deadline: new Date(Date.now() + 60_000),
                  parent_job_id: null,
                },
              ],
            };
          if (sql.includes("job_graph_take_claim")) {
            steps.push("claim");
            return { rows: [] };
          }
          if (sql.includes("recording_admissions")) return { rows: [{}] };
          if (sql.includes("SELECT") && sql.includes("receipt_proto_bytes")) {
            steps.push("receipt");
            return {
              rows: [
                {
                  receipt: { ...receipt, counts: {} },
                  receipt_sha256: sha256Hex(binary),
                  receipt_bytes: null,
                  receipt_proto_bytes: binary,
                },
              ],
            };
          }
          if (sql === "ROLLBACK") steps.push("rollback");
          return { rows: [] };
        },
        release() {},
      }),
    },
    config: { readUrlSeconds: 30 },
    presignRead() {
      assert.fail(
        "A producer without verified receipt evidence cannot sign input URLs",
      );
    },
  } as unknown as Parameters<typeof claimGraphNode>[0];
  await assert.rejects(
    claimGraphNode(
      deps,
      "job",
      {
        nodeId: "consumer",
        bindingSha256: requestSha256(binding),
        invocationNonce: "invocation",
        backend: "local",
        executionRef: "execution",
      },
      "bootstrap",
    ),
    { code: "conflict", message: "Verified producer file is unavailable" },
  );
  assert.deepEqual(steps, ["claim", "receipt", "rollback"]);
});
