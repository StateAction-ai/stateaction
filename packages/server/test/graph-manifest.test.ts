import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  ClipPlanArtifactSchema,
  encodeNodeReceipt,
  GraphResultManifestSchema,
  sha256Hex,
} from "@stateaction/contracts";
import {
  CLIP_PLAN_MAX_BYTES,
  decodeClipPlanArtifact,
  encodeClipPlanArtifact,
} from "../src/acceptance/clip-plan-protobuf.js";
import {
  composeGraphManifest,
  decodeGraphManifest,
  encodeGraphManifest,
  graphManifestMatches,
} from "../src/acceptance/graph-manifest.js";

function resultFixture(version: number) {
  const url = new URL(
    "../../contracts/conformance/fixtures/contracts/artifacts.processing-result.v" +
      version +
      ".json",
    import.meta.url,
  );
  return JSON.parse(readFileSync(url, "utf8")).cases[0].input.document;
}

test("historical JSON and binary graph assembly use their exact stored representation", () => {
  const recording = resultFixture(8);
  recording.nodes[0].counts = { warnings: 0, frames: 3 };
  const json = Buffer.from(JSON.stringify(recording));
  const bytes = encodeGraphManifest(recording);
  assert.deepEqual(decodeGraphManifest(json), {
    valid: true,
    value: recording,
  });
  assert.deepEqual(decodeGraphManifest(bytes), {
    valid: true,
    value: recording,
  });
  assert.equal(graphManifestMatches(recording, json), true);
  assert.equal(graphManifestMatches(recording, bytes), true);

  // Evidence order in JSONB must not change the generated wire bytes.
  recording.nodes[0].counts = { frames: 3, warnings: 0 };
  assert.deepEqual(encodeGraphManifest(recording), bytes);
  assert.equal(graphManifestMatches(recording, json), false);
  const wire = fromBinary(GraphResultManifestSchema, bytes);
  assert.equal(wire.scope.case, "recording");
  assert.equal(wire.scope.value.clipPlan?.originTsNs, 9223372036854100000n);
  assert.equal(wire.scope.value.clipPlan?.spans[0]?.startOrdinal, 0);

  const extra = Buffer.concat([bytes, Buffer.from([0xa0, 0x06, 0x01])]);
  assert.deepEqual(decodeGraphManifest(extra), {
    valid: true,
    value: recording,
  });
  assert.notEqual(sha256Hex(bytes), sha256Hex(extra));
  assert.equal(graphManifestMatches(recording, extra), false);
});

test("excluded graph spans retain signed evidence values, exact source IDs, and zero coordinates", () => {
  const result = resultFixture(8);
  const plan = result.clip_plan;
  plan.mode = "apply";
  plan.origin_ts_ns = "0";
  plan.spans = [
    {
      kind: "clip",
      start_ordinal: 0,
      end_ordinal: 1,
      first_source_frame_id: "0",
      last_source_frame_id: "0",
      start_ts_ns: "0",
      end_ts_ns: "0",
    },
    {
      kind: "excluded",
      start_ordinal: 1,
      end_ordinal: 3,
      first_source_frame_id: "9007199254740993",
      last_source_frame_id: "9007199254740995",
      start_ts_ns: "9223372036854100000",
      end_ts_ns: "9223372036854600000",
      reason: "idle",
      filter_version: plan.filter_version,
      signals: {
        moving: false,
        confidence: "0.1",
        offset: -9007199254740991,
        absent: null,
      },
      thresholds: { moving: true, offset: 0 },
    },
  ];
  const bytes = encodeGraphManifest(result);
  assert.deepEqual(decodeGraphManifest(bytes), { valid: true, value: result });

  const wire = fromBinary(GraphResultManifestSchema, bytes);
  assert.equal(wire.scope.case, "recording");
  wire.scope.value.clipPlan!.spans[1]!.startOrdinal = 0;
  const invalid = decodeGraphManifest(
    toBinary(GraphResultManifestSchema, wire),
  );
  assert.equal(invalid.valid, false);
  if (!invalid.valid) assert.equal(invalid.code, "dimension_mismatch");
});

test("clip graph retains output inventory, result provenance, and measurement presence", () => {
  const legacyClip = resultFixture(5);
  const result = {
    ...legacyClip,
    schema: "stateaction.processing_result.v8",
    scope: "clip",
    nodes: resultFixture(8).nodes,
    checks: [
      {
        ...legacyClip.checks[0],
        measurements: { end_ns: "9223372036854775807", start_ns: "0" },
      },
      { ...legacyClip.checks[0], measurements: {} },
      {
        code: "other",
        status: "not_evaluated",
        message: "No evidence",
        rule_revision: "1",
      },
    ],
    simulation: {
      schema: "stateaction.simulation_provenance.v1",
      qualification: "simulation_only",
      mapped_timeline_semantics: "simulation_transport_only",
      production_qualified: false,
      provenance: {
        camera: { status: "known", label: "fixture" },
        encoder: { status: "unknown" },
        clock: { status: "unknown" },
      },
    },
  };
  const bytes = encodeGraphManifest(result);
  assert.deepEqual(decodeGraphManifest(bytes), { valid: true, value: result });
  assert.equal(graphManifestMatches(result, bytes), true);

  const wire = fromBinary(GraphResultManifestSchema, bytes);
  assert.equal(wire.scope.case, "clip");
  assert.equal(wire.scope.value.metricAccuracyValidated, false);
  assert.equal(wire.scope.value.clips[0]?.sourceStartNs, 9223372036000000000n);
  assert.equal(
    wire.scope.value.checks[0]?.measurements?.entries[0]?.value,
    9223372036854775807n,
  );
  wire.scope.value.metricAccuracyValidated = undefined;
  assert.equal(
    decodeGraphManifest(toBinary(GraphResultManifestSchema, wire)).valid,
    false,
  );
});

test("binary graph rejects oversized controls, wrong marker, and invalid counters", () => {
  assert.equal(decodeGraphManifest(new Uint8Array(1048577)).valid, false);
  const bytes = encodeGraphManifest(resultFixture(8));
  const wire = fromBinary(GraphResultManifestSchema, bytes);
  const count = wire.nodes[0]!.counts[0]!;
  wire.nodes[0]!.counts.push(count);
  assert.equal(
    decodeGraphManifest(toBinary(GraphResultManifestSchema, wire)).valid,
    false,
  );
  wire.nodes[0]!.counts.pop();
  count.value = 9007199254740993n;
  assert.equal(
    decodeGraphManifest(toBinary(GraphResultManifestSchema, wire)).valid,
    false,
  );
  wire.kind = "stateaction.recording_source";
  assert.equal(
    decodeGraphManifest(toBinary(GraphResultManifestSchema, wire)).valid,
    false,
  );
});

test("graph composition still requires the exact separately stored clip-plan bytes", async () => {
  const fixture = resultFixture(8);
  const stored = Buffer.from(JSON.stringify(fixture.clip_plan));
  let bytes = stored;
  const node = fixture.nodes[0];
  const receipt = {
    ...JSON.parse(
      readFileSync(
        new URL(
          "../../contracts/conformance/recipe-node-receipt.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
    counts: node.counts,
  };
  const receiptBytes = encodeNodeReceipt(receipt);
  const planId = "7c2d3e4f-5061-4728-9bac-1d2e3f4a5b6c";
  const videoId = "8d3e4f50-6172-4839-acbd-2e3f4a5b6c7d";
  const datasets = [
    [
      {
        recording_id: fixture.recording_id,
        source_manifest_sha256: fixture.source_manifest_sha256,
        kind: "clip_plan",
        graph: {
          recipe: fixture.recipe_id,
          recipeSha256: fixture.recipe_sha256,
          topoOrder: [node.node_id],
          fanOut: { clip: node.node_id + ".plan" },
        },
        source_seconds: 1,
        clip: null,
        nonce: "nonce",
      },
    ],
    [
      {
        ...node,
        receipt,
        receipt_sha256: sha256Hex(receiptBytes),
        receipt_bytes: null,
        receipt_proto_bytes: receiptBytes,
      },
    ],
    [
      {
        node_id: node.node_id,
        artifact_type: "clip_plan@1",
        file_id: planId,
        role: "diagnostic_blob",
        object_key: "verified-plan",
        relative_path: "nodes/source_span/plan.json",
        size_bytes: String(stored.length),
        sha256: sha256Hex(stored),
      },
      {
        node_id: node.node_id,
        artifact_type: "review_video@1",
        file_id: videoId,
        role: "recording_mp4",
        object_key: "verified-video",
        relative_path: "nodes/source_span/video.mp4",
        size_bytes: "10",
        sha256: "a".repeat(64),
      },
    ],
  ];
  let query = 0;
  const deps = {
    pool: {
      query: async () => ({ rows: datasets[query++ % datasets.length] }),
    } as unknown as Parameters<typeof composeGraphManifest>[0]["pool"],
    reader: {
      read: async (key: string, maxBytes: number) => {
        assert.equal(key, "verified-plan");
        assert.equal(maxBytes, 1048576);
        return bytes;
      },
    },
  };
  const composed = await composeGraphManifest(deps, fixture.job_id);
  assert.deepEqual(decodeGraphManifest(encodeGraphManifest(composed)), {
    valid: true,
    value: composed,
  });

  // The edited plan parses and is the same length, but its stored hash differs.
  bytes = Buffer.from(
    stored
      .toString()
      .replace('"last_source_frame_id":"10"', '"last_source_frame_id":"11"'),
  );
  assert.equal(bytes.length, stored.length);
  assert.notEqual(sha256Hex(bytes), sha256Hex(stored));
  await assert.rejects(composeGraphManifest(deps, fixture.job_id), {
    code: "conflict",
    message: "Verified graph plan bytes are unavailable",
  });

  bytes = encodeClipPlanArtifact(fixture.clip_plan);
  const plan = datasets[2]![0]!;
  plan.size_bytes = String(bytes.length);
  plan.sha256 = sha256Hex(bytes);
  const binary = await composeGraphManifest(deps, fixture.job_id);
  assert.ok(binary.scope === "recording");
  assert.deepEqual(binary.clip_plan, fixture.clip_plan);
  assert.equal(binary.outputs[0]?.sha256, sha256Hex(bytes));
  const storedNode = datasets[1]![0]!;
  assert.ok("receipt" in storedNode);
  storedNode.receipt = { ...receipt, counts: { unexpected: 1 } };
  await assert.rejects(composeGraphManifest(deps, fixture.job_id), {
    code: "conflict",
    message: "Graph node receipt proof is invalid",
  });
});
test("standalone clip-plan codec preserves historical reads and typed coordinates", () => {
  const result = resultFixture(8);
  const plan = result.clip_plan;
  plan.state = "failed";
  plan.error_code = "native_remux_failed";
  plan.spans[0].first_source_frame_id = "9007199254740993";
  const binary = encodeClipPlanArtifact(plan);
  const historical = Buffer.from(JSON.stringify(plan));
  assert.deepEqual(decodeClipPlanArtifact(historical), {
    valid: true,
    value: plan,
  });
  assert.deepEqual(decodeClipPlanArtifact(binary), {
    valid: true,
    value: plan,
  });
  assert.notEqual(sha256Hex(binary), sha256Hex(historical));
  assert.deepEqual(encodeClipPlanArtifact(plan), binary);
  assert.equal(
    decodeClipPlanArtifact(new Uint8Array(CLIP_PLAN_MAX_BYTES + 1)).valid,
    false,
  );

  const wire = fromBinary(ClipPlanArtifactSchema, binary);
  assert.equal(wire.plan?.spans[0]?.firstSourceFrameId, 9007199254740993n);
  wire.plan!.spans[0]!.firstSourceFrameId = undefined;
  assert.equal(
    decodeClipPlanArtifact(toBinary(ClipPlanArtifactSchema, wire)).valid,
    false,
  );
  wire.kind = "stateaction.processing_result";
  assert.equal(
    decodeClipPlanArtifact(toBinary(ClipPlanArtifactSchema, wire)).valid,
    false,
  );
});
