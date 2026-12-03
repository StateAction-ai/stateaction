from stateaction_recipes import Limits, RecordingScope, budget, define_recipe, usd
from stateaction_recipes.modules import (
    clip_filter_passthrough,
    hand_pose_vidihand2,
    recording_mp4_remux,
)


@define_recipe(
    id="vidihand2_hand_canary",
    version=1,
    title="ViDiHand2 3D hand tracking canary",
    input="recording_source@2",
    limits=Limits(usd("2.00"), usd("5.00"), 120),
)
def build(r: RecordingScope) -> None:
    spans = r.node(
        "source_span", clip_filter_passthrough(source=r.source), budget=budget.fixed(60)
    )
    r.node(
        "original_video", recording_mp4_remux(source=r.source), budget=budget.fixed(120)
    )
    with r.per_clip(spans.plan) as c:
        c.node(
            "track_hands",
            hand_pose_vidihand2(video=c.video),
            gpu="H100",
            budget=budget.linear(120, 0.75),
        )
