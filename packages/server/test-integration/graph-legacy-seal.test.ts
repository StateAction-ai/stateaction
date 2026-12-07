import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { encodeNodeReceipt, sha256Hex } from "@stateaction/contracts";
import {
  composeGraphManifest,
  decodeGraphManifest,
  graphManifestMatches,
} from "../src/acceptance/graph-manifest.js";
import { graphManifestSealBytes } from "../src/acceptance/service.js";
import { proveStoredNodeReceipt } from "../src/jobs/stored-node-receipt.js";
import {
  DEFAULT_RECIPE_REF,
  publishedRecipe,
} from "../src/jobs/recipe-release.js";
import { RESULT_MANIFEST_SLOT } from "../src/transport/authority.js";
import { freshDatabase } from "./harness.js";

test("legacy clip seals resume and verify with the exact pre-027 JSONB order", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const rawReceipt = JSON.parse(
    await readFile(
      new URL(
        "../../contracts/conformance/recipe-node-receipt.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const graph = publishedRecipe(DEFAULT_RECIPE_REF)!;
  const nodeId = "hand_pose";
  assert.ok(graph.nodes[nodeId]);
  const jobId = rawReceipt.jobId;
  const recordingId = rawReceipt.recordingId;
  const nonce = "a".repeat(43);
  rawReceipt.recipeRef = graph.recipe;
  rawReceipt.recipeSha256 = graph.recipeSha256;
  rawReceipt.nodeId = nodeId;
  rawReceipt.module = graph.nodes[nodeId].module;
  rawReceipt.counts = { warnings: 0, frames: 5 };
  const clipFixture = JSON.parse(
    await readFile(
      new URL(
        "../../contracts/conformance/fixtures/contracts/artifacts.processing-result.v5.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ).cases[0].input.document.clips[0];
  const chunk = rawReceipt.handMetadata.clips[0];
  chunk.hand_arrays = clipFixture.hand_arrays;
  for (const array of chunk.hand_arrays.arrays)
    array.shape[0] = chunk.frame_count;
  const text = JSON.stringify(rawReceipt);

  // The pre-027 composer used the JSONB value returned by PostgreSQL.
  const {
    rows: [{ receipt }],
  } = await db.app.query("SELECT $1::jsonb AS receipt", [text]);
  assert.deepEqual(receipt, rawReceipt);
  assert.notEqual(
    JSON.stringify(receipt.handMetadata),
    JSON.stringify(rawReceipt.handMetadata),
  );
  assert.deepEqual(Object.keys(receipt.counts), ["frames", "warnings"]);
  const stored = {
    receipt,
    receipt_bytes: text,
    receipt_proto_bytes: null,
    receipt_sha256: sha256Hex(Buffer.from(text)),
  };
  const protobuf = encodeNodeReceipt(rawReceipt);
  const typed = {
    receipt,
    receipt_bytes: null,
    receipt_proto_bytes: protobuf,
    receipt_sha256: sha256Hex(protobuf),
  };
  const node = {
    node_id: nodeId,
    module: rawReceipt.module,
    state: "succeeded",
    error_code: null,
    receipt_sha256: stored.receipt_sha256,
    execution_ref: rawReceipt.executionRef,
    source_job_id: null,
  };
  const slots = {
    rgb_mp4: ["clip_mp4", "rgb_0.mp4"],
    hand_arrays_npz: ["hand_arrays_npz", "arrays_0.npz"],
    hand_observations_json: ["hand_observations_json", "observations_0.json"],
    frame_map_json: ["frame_map_json", "frame_map_0.json"],
    thumbnail_jpeg: ["thumbnail_jpeg", "thumbnail_0.jpg"],
    viewer_rrd: ["viewer_rrd", "rrd_0.rrd"],
    hand_presence_json: ["hand_presence_json", "hand_presence.json"],
  };
  const ids = Object.fromEntries(
    Object.keys(slots).map((role, index) => [
      role,
      `00000000-0000-4000-8000-00000000000${index + 1}`,
    ]),
  );
  const outputs = Object.entries(slots)
    .map(([role, [fileRole, name]]) => ({
      file_id: ids[role]!,
      role: fileRole,
      relative_path: `nodes/${nodeId}/${name}`,
      size_bytes: "42",
      sha256: "b".repeat(64),
    }))
    .sort((a, b) => a.relative_path.localeCompare(b.relative_path));
  const { hand_presence_json: _, ...clipFiles } = ids;
  const { handMetadata } = receipt;
  const planSha256 = "c".repeat(64);
  const historical = Buffer.from(
    JSON.stringify({
      ...handMetadata,
      schema: "stateaction.processing_result.v8",
      job_id: jobId,
      recording_id: recordingId,
      source_manifest_sha256: receipt.sourceManifestSha256,
      recipe_id: graph.recipe,
      recipe_sha256: graph.recipeSha256,
      outputs,
      nodes: [
        {
          ...node,
          counts: receipt.counts,
          outputs: outputs.map(({ file_id }) => file_id),
        },
      ],
      clips: [{ ...handMetadata.clips[0], files: clipFiles }],
      scope: "clip",
      review_clip_id: receipt.clipId,
      clip_plan_sha256: planSha256,
      attestation: { ...handMetadata.attestation, invocation_nonce: nonce },
    }),
  );
  const historicalVerdict = decodeGraphManifest(historical);
  assert.ok(historicalVerdict.valid, JSON.stringify(historicalVerdict));

  let reserved = true;
  const pool = {
    query: async (sql: string, params: unknown[]) => {
      if (sql.includes("size_bytes = $3 AND f.sha256 = $4")) {
        const matches =
          params[0] === jobId &&
          params[1] === RESULT_MANIFEST_SLOT &&
          params[2] === historical.length &&
          params[3] === sha256Hex(historical);
        return { rowCount: reserved && matches ? 1 : 0 };
      }
      if (sql.includes("job_seal_nonce"))
        return {
          rows: [
            {
              recording_id: recordingId,
              source_manifest_sha256: receipt.sourceManifestSha256,
              kind: "clip_pipeline",
              graph,
              clip: { id: receipt.clipId, planSha256 },
              nonce,
            },
          ],
        };
      if (sql.includes("FROM job_recipe_nodes"))
        return { rows: [{ ...node, ...stored }] };
      if (sql.includes("FROM job_recipe_node_outputs"))
        return {
          rows: outputs.map((file) => ({
            node_id: nodeId,
            artifact_type: "hand_pose@2",
            ...file,
            object_key: file.relative_path,
          })),
        };
      assert.fail("Unexpected query: " + sql);
    },
  } as unknown as Parameters<typeof composeGraphManifest>[0]["pool"];
  const assembled = await composeGraphManifest(
    {
      pool,
      reader: {
        async read() {
          assert.fail("A clip seal does not read a clip-plan object");
        },
      },
    },
    jobId,
  );

  // Reserved by the pre-027 sealer. Resuming must select its JSON bytes.
  const resumed = await graphManifestSealBytes(pool, jobId, assembled);
  assert.ok(
    resumed.equals(historical),
    "Resume must reuse the reserved JSON bytes",
  );
  // A pending pre-027 candidate must pass exact comparison during reassembly.
  assert.equal(graphManifestMatches(assembled, historical), true);
  const changed = Buffer.concat([historical, Buffer.from("\n")]);
  assert.equal(graphManifestMatches(assembled, changed), false);
  assert.equal(proveStoredNodeReceipt(typed), receipt);
  assert.equal(
    proveStoredNodeReceipt({ ...typed, receipt_sha256: stored.receipt_sha256 }),
    null,
  );
  assert.equal(
    proveStoredNodeReceipt({ ...stored, receipt: { ...receipt, counts: {} } }),
    null,
  );
  reserved = false;
  const binary = await graphManifestSealBytes(pool, jobId, assembled);
  assert.notDeepEqual(binary, historical);
  assert.equal(graphManifestMatches(assembled, binary), true);
});
