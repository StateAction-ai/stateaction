import assert from "node:assert/strict";
import { test } from "node:test";
import { readCompiledRecipe, requestSha256 } from "@stateaction/contracts";
import rawDefault from "../../../recipes/compiled/egocentric_default@2.json" with { type: "json" };
import planLock from "../../../modules/clip_filter_passthrough/module.lock.json" with { type: "json" };
import captionLock from "../../../modules/flora_captioner_vllm_fp8/module.lock.json" with { type: "json" };
import segmentLock from "../../../modules/flora_tempseg_vllm_fp8/module.lock.json" with { type: "json" };
import handVidihand2Lock from "../../../modules/hand_pose_vidihand2/module.lock.json" with { type: "json" };
import videoLock from "../../../modules/recording_mp4_remux/module.lock.json" with { type: "json" };
import {
  DEFAULT_RECIPE_REF,
  publishedRecipe,
} from "../src/jobs/recipe-release.js";

test("the sole published default recipe is egocentric_default@2 with FLORA + ViDiHand2", () => {
  const graph = publishedRecipe(DEFAULT_RECIPE_REF);
  assert.ok(graph);
  assert.equal(graph.recipe, "egocentric_default@2");
  assert.equal(graph.fanOut?.clip, "clips.plan");
  assert.deepEqual(graph.nodes.review_video?.outputs, {
    video: "review_video@1",
  });
  assert.equal(graph.nodes.segment?.module, "flora_tempseg_vllm_fp8@1");
  assert.equal(graph.nodes.caption?.module, "flora_captioner_vllm_fp8@1");
  assert.equal(graph.nodes.hand_pose?.module, "hand_pose_vidihand2@1");
  assert.equal(graph.nodes.hand_pose?.resources.gpu, "H100");
  assert.equal(graph.nodes.clips?.resources.gpu, null);
  assert.equal(graph.nodes.review_video?.resources.gpu, null);
  assert.equal(publishedRecipe("indego_hosted_canary@1"), undefined);
  assert.equal(publishedRecipe("unpublished@1"), undefined);
});

test("the published default preserves the clip-stage resource budgets", () => {
  const graph = publishedRecipe(DEFAULT_RECIPE_REF);
  assert.ok(graph);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(graph.nodes)
        .filter(([, node]) => node.scope === "clip")
        .map(([nodeId, { resources }]) => [
          nodeId,
          [resources.gpu, resources.budget.fixedSeconds],
        ]),
    ),
    {
      segment: ["RTX-PRO-6000", 240],
      caption: ["RTX-PRO-6000", 300],
      hand_pose: ["H100", 120],
    },
  );
  assert.equal(graph.meta.limits.maxClipJobCostUsd, "11.00");
});

test("admission graph validation rejects unreviewed edits, replaced locks and malformed graphs", () => {
  const locks = new Map([
    ["clip_filter_passthrough@1", planLock],
    ["flora_tempseg_vllm_fp8@1", segmentLock],
    ["flora_captioner_vllm_fp8@1", captionLock],
    ["hand_pose_vidihand2@1", handVidihand2Lock],
    ["recording_mp4_remux@1", videoLock],
  ]);
  const { recipeSha256, authoring, ...body } = rawDefault;
  const changed = { ...body, meta: { ...body.meta, title: "Unreviewed" } };
  const altered = {
    ...changed,
    authoring,
    recipeSha256: requestSha256(changed),
  };
  assert.throws(
    () => readCompiledRecipe(altered, rawDefault.recipe, recipeSha256, locks),
    /identity mismatch/,
  );
  assert.throws(
    () =>
      readCompiledRecipe(
        rawDefault,
        rawDefault.recipe,
        recipeSha256,
        new Map([...locks, ["hand_pose_vidihand2@1", planLock]]),
      ),
    /module lock mismatch/,
  );
  assert.throws(
    () =>
      readCompiledRecipe(
        { ...rawDefault, extra: true },
        rawDefault.recipe,
        recipeSha256,
        locks,
      ),
    /invalid compiled recipe schema/i,
  );
});

test("graph admission refuses an absent binding, drift and a cost bound violation", async () => {
  const { resolveGraphRuntime } = await import(
    "../src/jobs/graph-admission.js"
  );
  const graph = publishedRecipe(DEFAULT_RECIPE_REF)!;
  const codeRevision = "a".repeat(40);
  const bindings = new Map(
    Object.values(graph.nodes).map((node) => [
      node.module,
      {
        mode: node.resources.gpu
          ? ("local_replay" as const)
          : ("local_cpu" as const),
        definitionFormat: "local" as const,
        moduleLockSha256: node.moduleLockSha256,
        paramsSha256: requestSha256(node.params),
        codeRevision,
        imageSha256: "a".repeat(64),
        definitionSha256: "b".repeat(64),
        gpu: node.resources.gpu,
        maxContainers: 1 as const,
        maxBilledSeconds: 600,
        microUsdPerCpuSecond: 0,
        microUsdPerGpuSecond: node.resources.gpu ? 100 : 0,
      },
    ]),
  );
  const input = {
    graph,
    scope: "recording" as const,
    sourceSeconds: 1,
    executionBackend: "local" as const,
    codeRevision,
    bindings,
  };
  assert.equal(Object.keys(resolveGraphRuntime(input)).length, 5);
  assert.throws(
    () => resolveGraphRuntime({ ...input, bindings: new Map() }),
    /deployment_binding_unavailable/,
  );
  assert.throws(
    () => resolveGraphRuntime({ ...input, codeRevision: "c".repeat(40) }),
    /deployment_binding_unavailable/,
  );
  const bound = bindings.get("hand_pose_vidihand2@1")!;
  bindings.set("hand_pose_vidihand2@1", {
    ...bound,
    microUsdPerGpuSecond: 999999,
  });
  assert.throws(() => resolveGraphRuntime(input), /recipe_cost_bound_exceeded/);
});
