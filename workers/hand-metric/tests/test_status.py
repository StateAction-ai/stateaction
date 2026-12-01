import unittest

import numpy as np

from stateaction_hand_metric.status import HandStatus, derive_status, is_status


class DeriveStatusTests(unittest.TestCase):
    def test_all_five_outcomes_plus_the_threshold_boundary(self):
        # 6 cases, 1 "hand" each: OK, FAILED (unplaced), ABSENT, NOT_RUN, boundary (==threshold,
        # must be ABSENT per "<="), NO_CALIBRATION (overrides everything else for that row).
        presence = np.array(
            [[0.9], [0.9], [0.3], [np.nan], [0.5], [0.9]], dtype=np.float32
        )
        joints3d = np.full((6, 1, 21, 3), np.nan, dtype=np.float32)
        joints3d[0, 0] = 1.0  # OK: finite pose
        joints3d[5, 0] = (
            1.0  # finite, but has_calibration is False below: still NO_CALIBRATION
        )
        has_calibration = np.array([True, True, True, True, True, False], dtype=bool)

        status = derive_status(presence, joints3d, 0.5, has_calibration)

        expected = [
            HandStatus.OK,
            HandStatus.FAILED,
            HandStatus.ABSENT,
            HandStatus.NOT_RUN,
            HandStatus.ABSENT,
            HandStatus.NO_CALIBRATION,
        ]
        for i, exp in enumerate(expected):
            self.assertEqual(status[i, 0], exp, f"case {i}")

    def test_shape_matches_presence(self):
        presence = np.full((4, 2), 0.9, dtype=np.float32)
        joints3d = np.ones((4, 2, 21, 3), dtype=np.float32)
        has_calibration = np.ones((4,), dtype=bool)
        status = derive_status(presence, joints3d, 0.5, has_calibration)
        self.assertEqual(status.shape, (4, 2))
        self.assertTrue(np.all(is_status(status, HandStatus.OK)))


if __name__ == "__main__":
    unittest.main()
