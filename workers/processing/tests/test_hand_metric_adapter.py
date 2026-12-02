"""Tests for the Option A ViDiHand2 -> hand_pose@2 adapter and routing (SA-169)."""

from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
from indexed_fixture import chunked
from stateaction_contracts import validate_value

from stateaction_processing import graph_container, node_entry
from stateaction_processing.hand_metric_adapter import (
    MANO_TO_MEDIAPIPE_INDEX,
    project_joints_to_px,
)
from stateaction_processing.recipe_adapters import (
    VIDIHAND2_VDM_SHA256,
    VIDIHAND2_WEIGHTS_REV,
    hand_pose_vidihand2,
)
from stateaction_processing.source_range import ClipBinding

try:
    import av  # noqa: F401
    import rerun  # noqa: F401

    HAVE_EXPORT = True
except ImportError:
    HAVE_EXPORT = False

REPO = Path(__file__).resolve().parents[3]
GOLDEN = REPO / "packages/contracts/capture/golden"


class JointMappingAndProjectionTests(unittest.TestCase):
    def test_mano_to_mediapipe_index_is_21_joint_bijection(self) -> None:
        self.assertEqual(len(MANO_TO_MEDIAPIPE_INDEX), 21)
        self.assertEqual(set(MANO_TO_MEDIAPIPE_INDEX), set(range(21)))
        self.assertEqual(MANO_TO_MEDIAPIPE_INDEX[0], 0)  # wrist -> wrist
        self.assertEqual(MANO_TO_MEDIAPIPE_INDEX[4], 16)  # thumb_tip
        self.assertEqual(MANO_TO_MEDIAPIPE_INDEX[8], 17)  # index_tip
        self.assertEqual(MANO_TO_MEDIAPIPE_INDEX[20], 20)  # pinky_tip

    def test_project_joints_to_px_and_depth_guard(self) -> None:
        K = np.array(
            [[100.0, 0.0, 32.0], [0.0, 100.0, 24.0], [0.0, 0.0, 1.0]], dtype=np.float32
        )
        pts = np.zeros((2, 21, 3), dtype=np.float32)
        pts[0, :, 0] = 0.1
        pts[0, :, 1] = -0.05
        pts[0, :, 2] = 0.5
        pts[1, :, 2] = 0.0  # invalid depth -> NaN
        px = project_joints_to_px(pts, K)
        self.assertEqual(px.shape, (2, 21, 2))
        np.testing.assert_allclose(px[0, 0], [52.0, 14.0], rtol=1e-5)
        self.assertTrue(np.isnan(px[1]).all())


class RoutingAndBindingTests(unittest.TestCase):
    def test_graph_container_registers_vidihand2_on_h100_beside_mediapipe(self) -> None:
        from stateaction_contracts.recipe_graph import MODULES

        self.assertIn("hand_pose_cpu@1", MODULES)
        self.assertIn("hand_pose_vidihand2@1", MODULES)
        self.assertEqual(MODULES["hand_pose_vidihand2@1"], MODULES["hand_pose_cpu@1"])
        self.assertIn("hand_pose_cpu@1", graph_container.CPU_MODULES)
        self.assertIn("hand_pose_vidihand2@1", graph_container.GPU_MODULES)
        self.assertEqual(graph_container.GPU_BY_MODULE["hand_pose_vidihand2@1"], "H100")

    def test_validate_binding_accepts_vidihand2_h100_without_flora_checkpoints(
        self,
    ) -> None:
        lock_sha = "a" * 64
        binding = {
            "mode": "modal",
            "moduleLockSha256": lock_sha,
            "volumeName": "stateaction-models",
            "volumeVersion": 2,
            "modelRevision": VIDIHAND2_WEIGHTS_REV,
            "functionId": "fu-abc123",
            "definitionId": "def-1",
            "imageId": "im-1",
            "modelSha256": VIDIHAND2_VDM_SHA256,
        }
        request = {
            "module": "hand_pose_vidihand2@1",
            "binding": binding,
            "observedGpu": "NVIDIA H100 80GB HBM3",
        }
        node = {
            "moduleLockSha256": lock_sha,
            "resources": {"gpu": "H100"},
        }
        release = {"hand_pose_vidihand2@1": binding}
        node_entry.validate_binding(request, node, release, REPO)


@unittest.skipUnless(HAVE_EXPORT, "export/rerun dependencies not installed")
class OptionAExportAdapterTests(unittest.TestCase):
    def test_hand_pose_vidihand2_emits_valid_hand_pose_v2_inventory(self) -> None:
        src_bytes = chunked((GOLDEN / "valid.mcap").read_bytes())
        scratch = Path(tempfile.mkdtemp())
        source_path = scratch / "source.mcap"
        source_path.write_bytes(src_bytes)
        src_sha = hashlib.sha256(src_bytes).hexdigest()

        # First run plan_source to obtain exact ClipBinding for valid.mcap
        from stateaction_processing.clip_plan import prepare_passthrough

        with source_path.open("rb") as raw:
            plan = prepare_passthrough(
                raw,
                scratch / "rec.mp4",
                recording_id="0194f7b0-0000-7000-8000-000000000001",
                plan_version=1,
                source_manifest_sha256="b" * 64,
                expected_source_sha256=src_sha,
                expected_profile="h264_mcap_v1",
            )
        span = plan["spans"][0]
        clip = ClipBinding.from_task(
            {
                "clip": {
                    "id": "0194f7b0-0000-7000-8000-000000000002",
                    "planSha256": "c" * 64,
                    "sourceRange": span,
                }
            }
        )

        def fake_vidihand2_runner(
            extract_dir: Path, out_dir: Path
        ) -> tuple[Path, Path]:
            meta = json.loads((extract_dir / "frames.json").read_text())
            fids = meta["source_frame_ids"]
            n = len(fids)
            out_dir.mkdir(parents=True, exist_ok=True)
            joints = np.full((n, 2, 21, 3), np.nan, dtype=np.float32)
            presence = np.full((n, 2), 0.1, dtype=np.float32)
            status = np.full((n, 2), "absent", dtype=object)
            # Make Left hand ok on every frame, Right hand ok on even frames, failed on frame 3
            for i in range(n):
                joints[i, 0, :, 0] = 0.05
                joints[i, 0, :, 1] = 0.02
                joints[i, 0, :, 2] = 0.5
                presence[i, 0] = 0.92
                status[i, 0] = "ok"
                if i % 2 == 0:
                    joints[i, 1, :, 0] = -0.05
                    joints[i, 1, :, 1] = 0.02
                    joints[i, 1, :, 2] = 0.55
                    presence[i, 1] = 0.85
                    status[i, 1] = "ok"
                elif i == 3:
                    status[i, 1] = "failed"
            npz_path = out_dir / "hand-metric.npz"
            json_path = out_dir / "hand-metric.json"
            np.savez_compressed(
                npz_path,
                frame_ids=np.asarray(fids, dtype=np.int64),
                timestamps_ns=np.asarray(meta["timestamps_ns"], dtype=np.int64),
                status=status.astype(str),
                joints3d=joints,
                presence=presence,
            )
            json_path.write_text(
                json.dumps(
                    {
                        "input_intrinsics": {
                            "source": "estimated_da3",
                            "model": "pinhole",
                            "revisions": [
                                {
                                    "first_source_frame_id": fids[0],
                                    "K_3x3": [
                                        [60.0, 0.0, 32.0],
                                        [0.0, 60.0, 24.0],
                                        [0.0, 0.0, 1.0],
                                    ],
                                }
                            ],
                        }
                    }
                )
            )
            return npz_path, json_path

        request = {
            "jobId": "0194f7b0-0000-7000-8000-000000000003",
            "recordingId": "0194f7b0-0000-7000-8000-000000000001",
            "sourceFileId": "0194f7b0-0000-7000-8000-000000000004",
            "sourceManifestSha256": "b" * 64,
            "sourceSha256": src_sha,
            "rgbProfile": "h264_mcap_v1",
            "claimRef": "claim-test-1",
            "recipeRef": "egocentric_default@2",
            "recipeSha256": "d" * 64,
            "module": "hand_pose_vidihand2@1",
            "observedGpu": "NVIDIA H100 80GB HBM3",
            "binding": {
                "codeRevision": "1" * 40,
                "imageSha256": "e" * 64,
                "modelSha256": VIDIHAND2_VDM_SHA256,
                "modelRevision": VIDIHAND2_WEIGHTS_REV,
            },
        }
        files, counts, metadata = hand_pose_vidihand2(
            request, source_path, clip, scratch / "work", runner=fake_vidihand2_runner
        )
        self.assertEqual(counts["frames"], 5)
        self.assertEqual(
            set(files.keys()),
            {
                "hand_presence",
                "observations_0",
                "frame_map_0",
                "arrays_0",
                "rrd_0",
                "rgb_0",
                "thumbnail_0",
            },
        )
        obs = json.loads(files["observations_0"].read_text())
        self.assertTrue(validate_value("artifacts.hand-observations.v1", obs).valid)
        self.assertEqual(len(obs["frames"]), 5)
        self.assertEqual(len(obs["frames"][0]["hands"]), 2)
        self.assertEqual(len(obs["frames"][1]["hands"]), 1)
        fmap = json.loads(files["frame_map_0"].read_text())
        self.assertTrue(validate_value("artifacts.frame-map.v1", fmap).valid)
        pres = json.loads(files["hand_presence"].read_text())
        self.assertTrue(validate_value("artifacts.hand-presence.v1", pres).valid)
        # Right hand had status="failed" on frame 3 -> truthful "failed" lane, never "no_hand"
        right_states = [span["state"] for span in pres["lanes"]["right"]]
        self.assertIn("failed", right_states)
        self.assertIn("no_hand", right_states)
        self.assertIn("present", right_states)
        # Truthful ViDiHand2 provenance and limitations (never hardcoded MediaPipe/Apache-2.0)
        self.assertEqual(
            metadata["provenance"]["model"],
            {
                "name": "vidihand2",
                "asset_sha256": VIDIHAND2_VDM_SHA256,
                "license": "research-only-unlicensed",
            },
        )
        self.assertIn("vidihand2", metadata["limitations"][0])
        self.assertNotIn("MediaPipe", metadata["limitations"][0])
        self.assertGreater(files["rrd_0"].stat().st_size, 0)
        self.assertIn("clips", metadata)


if __name__ == "__main__":
    unittest.main()
