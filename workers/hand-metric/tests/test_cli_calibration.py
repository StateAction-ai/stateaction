"""CPU end-to-end tests for 3-tier calibration resolution and DA3 fallback in cli.py (SA-168)."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from stateaction_hand_metric.checkpoint import CheckpointError
from stateaction_hand_metric.cli import execute_extract_dir
from stateaction_hand_metric.model_iface import (
    FakeCameraEstimator,
    FakeHandModel,
    HandPrediction,
)
from stateaction_hand_metric.runner import RunConfig


def _make_extract_dir(n: int, w: int, h: int, calibration: dict | None) -> Path:
    d = Path(tempfile.mkdtemp())
    rng = np.random.default_rng(7)
    raw = rng.integers(0, 255, size=(n, h, w, 3), dtype=np.uint8)
    (d / "frames.raw").write_bytes(raw.tobytes())
    (d / "frames.json").write_text(
        json.dumps(
            {
                "source_frame_ids": list(range(n)),
                "timestamps_ns": [i * 33_333_333 for i in range(n)],
                "width": w,
                "height": h,
                "calibration": calibration,
            }
        )
    )
    return d


def _fake_model() -> FakeHandModel:
    def script(frames, K, fps):
        n = frames.shape[0]
        joints = np.zeros((n, 2, 21, 3), dtype=np.float32)
        joints[..., 2] = 0.5
        presence = np.full((n, 2), 0.9, dtype=np.float32)
        return HandPrediction(joints3d=joints, presence=presence)

    return FakeHandModel(script=script)


CFG = RunConfig(
    presence_threshold=0.5,
    chunk_size=900,
    overlap=84,
    max_repeat_gap=3,
    resize=64,
    mode="autoregressive",
    decode="clip",
)


class CliThreeTierCalibrationTests(unittest.TestCase):
    def test_tier1_camera2_calibration_from_frames_json_with_distortion(self) -> None:
        cal = {
            "schema": "stateaction.capture.Calibration.v2",
            "model": "pinhole",
            "calibration_tier": "camera2_intrinsic_calibration",
            "source": "android.lens_intrinsic_calibration",
            "distortion": {
                "state": "reported",
                "model": "plumb_bob",
                "coefficient_order": "camera2_k1_k2_k3_p1_p2",
                "coefficients": [-0.08, 0.01, -0.001, 0.0005, -0.0005],
                "measured": False,
            },
            "revisions": [
                {
                    "first_source_frame_id": 0,
                    "K_3x3_row_major": [
                        80.0,
                        0.0,
                        48.0,
                        0.0,
                        80.0,
                        32.0,
                        0.0,
                        0.0,
                        1.0,
                    ],
                }
            ],
        }
        extract_dir = _make_extract_dir(4, 96, 64, cal)
        out_dir = Path(tempfile.mkdtemp())
        model = _fake_model()
        out = execute_extract_dir(
            extract_dir=extract_dir,
            metadata_json=None,
            out_dir=out_dir,
            config=CFG,
            model=model,
        )
        self.assertEqual(len(model.calls), 1)
        self.assertEqual(out["calibration_tier"], "camera2_intrinsic_calibration")
        self.assertEqual(out["distortion_source"], "camera2_plumb_bob")
        # new_intrinsics must reflect getOptimalNewCameraMatrix (not plain scale) when dist != None
        import cv2

        expected_new_k, _ = cv2.getOptimalNewCameraMatrix(
            np.array(
                [[80.0, 0.0, 48.0], [0.0, 80.0, 32.0], [0.0, 0.0, 1.0]], np.float32
            ),
            np.array([-0.08, 0.01, 0.0005, -0.0005, -0.001], np.float32),
            (96, 64),
            0.0,
            (96, 64),
        )
        np.testing.assert_allclose(
            out["new_intrinsics"]["revisions"][0]["K_3x3"],
            expected_new_k,
            rtol=1e-5,
        )
        npz = np.load(out_dir / "hand-metric.npz")
        self.assertTrue(np.all(npz["status"] == "ok"))

    def test_missing_calibration_defaults_to_no_calibration(self) -> None:
        extract_dir = _make_extract_dir(4, 96, 64, None)
        out_dir = Path(tempfile.mkdtemp())
        model = _fake_model()
        out = execute_extract_dir(
            extract_dir=extract_dir,
            metadata_json=None,
            out_dir=out_dir,
            config=CFG,
            allow_da3_fallback=False,
            model=model,
        )
        self.assertEqual(len(model.calls), 0)
        self.assertEqual(out["calibration_tier"], "none")
        npz = np.load(out_dir / "hand-metric.npz")
        self.assertTrue(np.all(npz["status"] == "no_calibration"))

    def test_tier3_da3_fallback_estimates_K_and_tags_provenance(self) -> None:
        extract_dir = _make_extract_dir(6, 96, 64, None)
        out_dir = Path(tempfile.mkdtemp())
        model = _fake_model()
        estimator = FakeCameraEstimator(focal_px=90.0)
        out = execute_extract_dir(
            extract_dir=extract_dir,
            metadata_json=None,
            out_dir=out_dir,
            config=CFG,
            allow_da3_fallback=True,
            model=model,
            camera_estimator=estimator,
        )
        self.assertEqual(len(estimator.calls), 1)
        self.assertEqual(len(model.calls), 1)
        self.assertEqual(out["calibration_tier"], "estimated_da3")
        self.assertEqual(out["input_intrinsics"]["source"], "estimated_da3")
        self.assertEqual(out["distortion_source"], "none_estimated_da3")
        self.assertEqual(len(out["input_intrinsics"]["revisions"]), 6)
        npz = np.load(out_dir / "hand-metric.npz")
        self.assertTrue(np.all(npz["status"] == "ok"))

    def test_tier3_da3_fallback_empty_frames_does_not_crash(self) -> None:
        extract_dir = _make_extract_dir(0, 96, 64, None)
        out_dir = Path(tempfile.mkdtemp())
        model = _fake_model()
        estimator = FakeCameraEstimator(focal_px=90.0)
        out = execute_extract_dir(
            extract_dir=extract_dir,
            metadata_json=None,
            out_dir=out_dir,
            config=CFG,
            allow_da3_fallback=True,
            model=model,
            camera_estimator=estimator,
        )
        self.assertEqual(len(estimator.calls), 0)
        self.assertEqual(len(model.calls), 0)
        self.assertEqual(out["calibration_tier"], "estimated_da3")
        self.assertEqual(out["input_intrinsics"]["revisions"], [])

    def test_tier3_da3_fallback_fails_closed_when_weights_unpinned_or_missing(
        self,
    ) -> None:
        extract_dir = _make_extract_dir(4, 96, 64, None)
        out_dir = Path(tempfile.mkdtemp())
        model = _fake_model()
        with self.assertRaises(CheckpointError) as ctx:
            execute_extract_dir(
                extract_dir=extract_dir,
                metadata_json=None,
                out_dir=out_dir,
                config=CFG,
                allow_da3_fallback=True,
                da3_dir=Path(tempfile.mkdtemp()),
                da3_sha256="",
                model=model,
            )
        self.assertEqual(ctx.exception.code, "E_DA3_HASH_UNPINNED")
        self.assertEqual(len(model.calls), 0)


if __name__ == "__main__":
    unittest.main()
