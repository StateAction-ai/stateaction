"""Tests for calibration.py against the real `saved_calibration` shape found in a StateAction
recording's `metadata.json` (verified by inspecting
~/flora-work/phone-recordings/2026-11-24/session_*/metadata.json directly, SA-167)."""

import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from stateaction_hand_metric.calibration import (
    CalibrationError,
    camera2_focal_fallback_K,
    load_calibration,
    load_calibration_from_frames_json,
)

ONE_REVISION_METADATA = {
    "saved_calibration": {
        "state": "yes",
        "model": "pinhole",
        "distortion": "not_exposed_by_arcore",
        "source": "camera.imageIntrinsics_mapped_through_saved_raster",
        "revisions": [
            {
                "first_source_frame_id": 0,
                "K_3x3_row_major": [
                    1381.818115234375,
                    0.0,
                    962.1693115234375,
                    0.0,
                    1383.119384765625,
                    539.5869140625,
                    0.0,
                    0.0,
                    1.0,
                ],
            }
        ],
    }
}

TWO_REVISION_METADATA = {
    "saved_calibration": {
        "state": "yes",
        "model": "pinhole",
        "distortion": "not_exposed_by_arcore",
        "source": "camera.imageIntrinsics_mapped_through_saved_raster",
        "revisions": [
            {
                "first_source_frame_id": 0,
                "K_3x3_row_major": [100.0, 0.0, 50.0, 0.0, 100.0, 50.0, 0.0, 0.0, 1.0],
            },
            {
                "first_source_frame_id": 200,
                "K_3x3_row_major": [110.0, 0.0, 55.0, 0.0, 110.0, 55.0, 0.0, 0.0, 1.0],
            },
        ],
    }
}


def _write(data: dict) -> Path:
    d = Path(tempfile.mkdtemp())
    p = d / "metadata.json"
    p.write_text(json.dumps(data))
    return p


class LoadCalibrationTests(unittest.TestCase):
    def test_one_revision_real_shape(self) -> None:
        calib = load_calibration(_write(ONE_REVISION_METADATA))
        self.assertEqual(calib.model, "pinhole")
        K = calib.K_for([0, 1, 500])
        self.assertEqual(K.shape, (3, 3, 3))
        expected = np.array(
            [
                [1381.818115234375, 0.0, 962.1693115234375],
                [0.0, 1383.119384765625, 539.5869140625],
                [0.0, 0.0, 1.0],
            ],
            dtype=np.float32,
        )
        for row in K:
            np.testing.assert_allclose(row, expected)

    def test_no_calibration_state_raises(self) -> None:
        data = {"saved_calibration": {"state": "no", "revisions": []}}
        with self.assertRaises(CalibrationError) as ctx:
            load_calibration(_write(data))
        self.assertEqual(ctx.exception.code, "E_NO_CALIBRATION")

    def test_missing_calibration_block_raises(self) -> None:
        with self.assertRaises(CalibrationError) as ctx:
            load_calibration(_write({}))
        self.assertEqual(ctx.exception.code, "E_NO_CALIBRATION")

    def test_unknown_distortion_source_raises(self) -> None:
        data = {
            "saved_calibration": {
                "state": "yes",
                "distortion": "some_future_model",
                "revisions": [
                    {
                        "first_source_frame_id": 0,
                        "K_3x3_row_major": [1, 0, 0, 0, 1, 0, 0, 0, 1],
                    }
                ],
            }
        }
        with self.assertRaises(CalibrationError) as ctx:
            load_calibration(_write(data))
        self.assertEqual(ctx.exception.code, "E_UNKNOWN_DISTORTION_SOURCE")


class KForTests(unittest.TestCase):
    def test_two_revisions_piecewise_constant(self) -> None:
        calib = load_calibration(_write(TWO_REVISION_METADATA))
        K = calib.K_for([0, 100, 199, 200, 201, 1000])
        # First four ids use revision 0 (fx=100), the rest revision 1 (fx=110).
        np.testing.assert_allclose(K[0, 0, 0], 100.0)
        np.testing.assert_allclose(K[1, 0, 0], 100.0)
        np.testing.assert_allclose(K[2, 0, 0], 100.0)
        np.testing.assert_allclose(K[3, 0, 0], 110.0)
        np.testing.assert_allclose(K[4, 0, 0], 110.0)
        np.testing.assert_allclose(K[5, 0, 0], 110.0)

    def test_frame_before_first_revision_raises(self) -> None:
        calib = load_calibration(_write(TWO_REVISION_METADATA))
        with self.assertRaises(CalibrationError) as ctx:
            calib.K_for([-1, 0, 100])
        self.assertEqual(ctx.exception.code, "E_FRAME_BEFORE_FIRST_REVISION")


class Camera2CalibrationTests(unittest.TestCase):
    def test_frames_json_camera2_reorders_distortion_to_opencv(self) -> None:
        frames_meta = {
            "calibration": {
                "schema": "stateaction.capture.Calibration.v2",
                "model": "pinhole",
                "calibration_tier": "camera2_intrinsic_calibration",
                "source": "android.lens_intrinsic_calibration",
                "distortion": {
                    "state": "reported",
                    "model": "plumb_bob",
                    "coefficient_order": "camera2_k1_k2_k3_p1_p2",
                    "coefficients": [-0.1, 0.02, -0.005, 0.001, -0.002],
                    "measured": False,
                },
                "revisions": [
                    {
                        "first_source_frame_id": 0,
                        "K_3x3_row_major": [
                            1200.0,
                            0.0,
                            960.0,
                            0.0,
                            1200.0,
                            540.0,
                            0.0,
                            0.0,
                            1.0,
                        ],
                    }
                ],
            }
        }
        calib = load_calibration_from_frames_json(frames_meta)
        assert calib is not None
        self.assertEqual(calib.calibration_tier, "camera2_intrinsic_calibration")
        self.assertEqual(calib.distortion_source, "camera2_plumb_bob")
        # OpenCV order is [k1, k2, p1, p2, k3]
        np.testing.assert_allclose(
            calib.dist,
            np.array([-0.1, 0.02, 0.001, -0.002, -0.005], dtype=np.float32),
        )

    def test_frames_json_camera2_focal_fallback_has_no_distortion(self) -> None:
        frames_meta = {
            "calibration": {
                "schema": "stateaction.capture.Calibration.v2",
                "model": "pinhole",
                "calibration_tier": "camera2_focal_fallback",
                "source": "android.lens_focal_length",
                "distortion": {
                    "state": "not_exposed_by_source",
                    "model": "none",
                    "measured": False,
                },
                "revisions": [
                    {
                        "first_source_frame_id": 0,
                        "K_3x3_row_major": [
                            900.0,
                            0.0,
                            960.0,
                            0.0,
                            900.0,
                            540.0,
                            0.0,
                            0.0,
                            1.0,
                        ],
                    }
                ],
            }
        }
        calib = load_calibration_from_frames_json(frames_meta)
        assert calib is not None
        self.assertEqual(calib.calibration_tier, "camera2_focal_fallback")
        self.assertIsNone(calib.dist)
        self.assertEqual(calib.distortion_source, "not_exposed_by_source")

    def test_frames_json_none_calibration_returns_none(self) -> None:
        self.assertIsNone(load_calibration_from_frames_json({"calibration": None}))
        self.assertIsNone(load_calibration_from_frames_json({}))

    def test_camera2_focal_fallback_K_math(self) -> None:
        K = camera2_focal_fallback_K(
            focal_length_mm=4.2,
            sensor_width_mm=6.4,
            sensor_height_mm=4.8,
            width=1920,
            height=1080,
        )
        self.assertEqual(K.shape, (3, 3))
        np.testing.assert_allclose(K[0, 0], 4.2 / 6.4 * 1920.0, rtol=1e-5)
        np.testing.assert_allclose(K[1, 1], 4.2 / 4.8 * 1080.0, rtol=1e-5)
        np.testing.assert_allclose(K[0, 2], 960.0)
        np.testing.assert_allclose(K[1, 2], 540.0)
        with self.assertRaises(CalibrationError) as ctx:
            camera2_focal_fallback_K(0.0, 6.4, 4.8, 1920, 1080)
        self.assertEqual(ctx.exception.code, "E_INVALID_FOCAL_FALLBACK")
        with self.assertRaises(CalibrationError) as ctx:
            camera2_focal_fallback_K(float("nan"), 6.4, 4.8, 1920, 1080)
        self.assertEqual(ctx.exception.code, "E_INVALID_FOCAL_FALLBACK")

    def test_differing_distortion_across_revisions_fails_closed(self) -> None:
        frames_meta = {
            "width": 1920,
            "height": 1080,
            "calibration": {
                "schema": "stateaction.capture.Calibration.v2",
                "model": "pinhole",
                "calibration_tier": "camera2_intrinsic_calibration",
                "source": "android.lens_intrinsic_calibration",
                "distortion": {
                    "state": "not_exposed_by_source",
                    "model": "none",
                    "measured": False,
                },
                "revisions": [
                    {
                        "first_source_frame_id": 0,
                        "K_3x3_row_major": [1000, 0, 960, 0, 1000, 540, 0, 0, 1],
                        "distortion": {
                            "state": "not_exposed_by_source",
                            "model": "none",
                            "measured": False,
                        },
                    },
                    {
                        "first_source_frame_id": 10,
                        "K_3x3_row_major": [1000, 0, 960, 0, 1000, 540, 0, 0, 1],
                        "distortion": {
                            "state": "reported",
                            "model": "plumb_bob",
                            "coefficient_order": "opencv_k1_k2_p1_p2_k3",
                            "coefficients": [-0.1, 0.02, 0.0, 0.0, 0.0],
                            "measured": False,
                        },
                    },
                ],
            },
        }
        with self.assertRaises(CalibrationError) as ctx:
            load_calibration_from_frames_json(frames_meta)
        self.assertEqual(ctx.exception.code, "E_DISTORTION_CHANGED_ACROSS_REVISIONS")

    def test_raster_mismatch_and_bool_coeffs_rejected(self) -> None:
        bad_raster = {
            "width": 1920,
            "height": 1080,
            "calibration": {
                "model": "pinhole",
                "distortion": {
                    "state": "not_exposed_by_source",
                    "model": "none",
                    "measured": False,
                },
                "revisions": [
                    {
                        "first_source_frame_id": 0,
                        "saved_width": 640,
                        "saved_height": 480,
                        "K_3x3_row_major": [500, 0, 320, 0, 500, 240, 0, 0, 1],
                    }
                ],
            },
        }
        with self.assertRaises(CalibrationError) as ctx:
            load_calibration_from_frames_json(bad_raster)
        self.assertEqual(ctx.exception.code, "E_CALIBRATION_RASTER_MISMATCH")

        bad_bool = {
            "calibration": {
                "model": "pinhole",
                "distortion": {
                    "state": "reported",
                    "model": "plumb_bob",
                    "coefficient_order": "opencv_k1_k2_p1_p2_k3",
                    "coefficients": [True, 0.0, 0.0, 0.0, 0.0],
                    "measured": False,
                },
                "revisions": [
                    {
                        "first_source_frame_id": 0,
                        "K_3x3_row_major": [500, 0, 320, 0, 500, 240, 0, 0, 1],
                    }
                ],
            }
        }
        with self.assertRaises(CalibrationError) as ctx:
            load_calibration_from_frames_json(bad_bool)
        self.assertEqual(ctx.exception.code, "E_INVALID_DISTORTION_COEFFS")


if __name__ == "__main__":
    unittest.main()
