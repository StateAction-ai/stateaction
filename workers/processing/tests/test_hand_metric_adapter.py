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
from stateaction_contracts.frame_map import read_frame_map
from stateaction_contracts.hand_observations import read_hand_observations
from stateaction_contracts.hand_presence import read_hand_presence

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
        obs = read_hand_observations(files["observations_0"])
        self.assertTrue(validate_value("artifacts.hand-observations.v1", obs).valid)
        self.assertEqual(len(obs["frames"]), 5)
        self.assertEqual(len(obs["frames"][0]["hands"]), 2)
        self.assertEqual(len(obs["frames"][1]["hands"]), 1)
        fmap = read_frame_map(files["frame_map_0"])
        self.assertTrue(validate_value("artifacts.frame-map.v1", fmap).valid)
        pres = read_hand_presence(files["hand_presence"])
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

    def test_mano_mesh_overlay_and_rrd_3d_mesh_logging(self) -> None:
        from stateaction_processing.artifact_rrd import (
            RrdWriter,
            compute_vertex_normals,
            render_mesh_overlay_rgb,
        )
        from stateaction_processing.artifact_types import ExportLimits
        from stateaction_processing.h264_decode import FrameTransform
        from stateaction_processing.hands import FrameIdentity, HandObservation

        # Front-facing pyramid in RDF camera space (Z > 0, apex at Z=0.42 toward camera).
        # Side faces wound so (v1-v0)x(v2-v0) points outward toward -Z.
        verts = np.array(
            [
                [-0.08, -0.06, 0.50],
                [0.08, -0.06, 0.50],
                [0.00, 0.08, 0.50],
                [0.00, 0.00, 0.42],
            ],
            dtype=np.float32,
        )
        faces = np.array([[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]], dtype=np.uint16)
        normals = compute_vertex_normals(verts, faces)
        self.assertEqual(normals.shape, (4, 3))
        self.assertTrue(np.isfinite(normals).all())
        self.assertLess(float(normals[3, 2]), 0.0)  # apex normal faces camera (-Z)

        rgb = np.zeros((120, 160, 3), dtype=np.uint8)
        K = np.array(
            [[160.0, 0.0, 80.0], [0.0, 160.0, 60.0], [0.0, 0.0, 1.0]],
            dtype=np.float32,
        )
        blended = render_mesh_overlay_rgb(rgb, [(verts, faces, [240, 144, 114])], K)
        self.assertEqual(blended.shape, rgb.shape)
        self.assertGreater(int(blended.sum()), 0)
        # Center pixel where apex projects should be shaded coral (R > G > B)
        center = blended[60, 80]
        self.assertGreater(int(center[0]), int(center[1]))
        self.assertGreater(int(center[1]), int(center[2]))

        # Exercise RrdWriter with has_mesh=True end-to-end and verify valid RRF2 output.
        with tempfile.TemporaryDirectory() as td:
            rrd_path = Path(td) / "mesh_test.rrd"
            writer = RrdWriter(rrd_path, "clip-mesh-1", (160, 120), ExportLimits())
            obs = HandObservation(
                identity=FrameIdentity(
                    sequence=0,
                    source_frame_id="0",
                    encoder_pts_us=0,
                    capture_time_ns="0",
                    log_time_ns="0",
                    native_clock_id="android.camera.sensor_timestamp",
                    native_timestamp_ns="0",
                    native_timestamps={},
                    calibration_id="cal-0",
                    access_unit_sha256="0" * 64,
                ),
                transform=FrameTransform(160, 120),
                image_landmarks_px=np.full((2, 21, 2), 80.0, dtype=np.float32),
                model_relative_landmarks_m=np.full((2, 21, 3), 0.45, dtype=np.float32),
                landmark_mask=np.ones((2, 21), dtype=bool),
                hand_present=np.array([True, False], dtype=bool),
                handedness_label=("left", ""),
                handedness_score=np.array([0.95, np.nan], dtype=np.float32),
                inference_ms=1.0,
                mesh_vertices_m=np.stack([verts, np.full_like(verts, np.nan)], axis=0),
                mesh_faces=np.stack([faces, faces], axis=0),
                camera_K=K,
            )
            writer.add(rgb, 0, 0, obs)
            stats = writer.close()
            self.assertGreater(stats["bytes"], 0)
            raw_rrd = rrd_path.read_bytes()
            self.assertEqual(raw_rrd[:4], b"RRF2")
            self.assertIn(b"camera_3d/hands/hand0/mesh", raw_rrd)
            self.assertIn(b"camera_3d/camera", raw_rrd)


if __name__ == "__main__":
    unittest.main()
