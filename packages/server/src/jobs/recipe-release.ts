import { readCompiledRecipe } from "@stateaction/contracts";
import egocentricDefault from "../../../../recipes/compiled/egocentric_default@2.json" with { type: "json" };
import plan from "../../../../modules/clip_filter_passthrough/module.lock.json" with { type: "json" };
import caption from "../../../../modules/flora_captioner_vllm_fp8/module.lock.json" with { type: "json" };
import segment from "../../../../modules/flora_tempseg_vllm_fp8/module.lock.json" with { type: "json" };
import hand from "../../../../modules/hand_pose_cpu/module.lock.json" with { type: "json" };
import handVidihand2 from "../../../../modules/hand_pose_vidihand2/module.lock.json" with { type: "json" };
import video from "../../../../modules/recording_mp4_remux/module.lock.json" with { type: "json" };

export const DEFAULT_RECIPE_REF = "egocentric_default@2";

const locks = new Map(
  [plan, caption, segment, hand, handVidihand2, video].map((lock) => [
    `${lock.manifest.id}@${lock.manifest.version}`,
    lock,
  ]),
);
const published = new Map<string, { graph: unknown; sha256: string }>([
  [
    DEFAULT_RECIPE_REF,
    {
      graph: egocentricDefault,
      sha256:
        "2b5c936ee0c2e3478339b74de4c5ad2933e305448dcde49893d257dc253a3cb2",
    },
  ],
]);

export function publishedRecipe(ref: string) {
  const entry = published.get(ref);
  if (!entry) return undefined;
  return readCompiledRecipe(entry.graph, ref, entry.sha256, locks);
}
