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
    load_calibration,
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


if __name__ == "__main__":
    unittest.main()
