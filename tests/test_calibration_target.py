"""Known geometry and deliberate unit/axis/mapping errors for the target audit."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from validate_calibration_target import (
    board,
    depth_comparison,
    estimate_board,
    motion_comparison,
    transform,
)


class CalibrationTargetTests(unittest.TestCase):
    def setUp(self):
        self.board = board()
        self.K = np.array([[1000.0, 0, 500], [0, 1000.0, 600], [0, 0, 1]])
        self.rvec = np.array([0.22, -0.18, 0.06])
        self.tvec = np.array([-0.065, -0.10, 0.65])
        quad = np.array([[0, 0, 0], [0.14, 0, 0], [0.14, 0.2, 0], [0, 0.2, 0]], float)
        pixels = cv2.projectPoints(quad, self.rvec, self.tvec, self.K, None)[0].reshape(
            -1, 2
        )
        warp = cv2.getPerspectiveTransform(
            np.float32([[0, 0], [700, 0], [700, 1000], [0, 1000]]),
            pixels.astype(np.float32),
        )
        self.image = cv2.warpPerspective(
            self.board.generateImage((700, 1000)), warp, (1000, 1200), borderValue=255
        )

    def test_rendered_tilted_board_is_detected_with_known_scale_and_pose(self):
        row, pose, pixels = estimate_board(self.image, self.K, self.board)
        self.assertTrue(row["pose_usable"], row)
        self.assertEqual(len(pixels), 54)
        np.testing.assert_allclose(pose[:3, 3], self.tvec, atol=0.002)
        np.testing.assert_allclose(pose[:3, :3], cv2.Rodrigues(self.rvec)[0], atol=0.01)
        self.assertLess(row["candidate_reprojection_rms_px"][0], 0.6)

    def test_measured_print_scale_changes_metric_reference(self):
        row, pose, _ = estimate_board(self.image, self.K, board(22.0))
        self.assertTrue(row["pose_usable"])
        # Same image, 10% larger measured board -> 10% farther reference.
        np.testing.assert_allclose(pose[:3, 3], self.tvec * 1.1, atol=0.002)

    def test_blank_image_is_insufficient_evidence(self):
        row, pose, _ = estimate_board(np.full_like(self.image, 255), self.K, self.board)
        self.assertFalse(row["pose_usable"])
        self.assertIsNone(pose)
        self.assertEqual(row["reason"], "insufficient_detected_corners")

    def test_ambiguous_planar_solutions_are_not_promoted_to_a_reference(self):
        corners = cv2.projectPoints(
            self.board.getChessboardCorners(), self.rvec, self.tvec, self.K, None
        )[0]
        different_rvec = np.array([-0.22, 0.18, 0.06])
        # Force equally good image residuals with different planar solutions.
        with (
            patch(
                "validate_calibration_target.cv2.solvePnPGeneric",
                return_value=(
                    2,
                    [self.rvec, different_rvec],
                    [self.tvec, self.tvec],
                    None,
                ),
            ),
            patch(
                "validate_calibration_target.cv2.projectPoints",
                return_value=(corners, None),
            ),
        ):
            row, pose, _ = estimate_board(
                self.image, self.K, self.board, ambiguity_margin_px=100.0
            )
        self.assertEqual(row["reason"], "ambiguous_planar_pose")
        self.assertFalse(row["pose_usable"])
        self.assertIsNone(pose)

    def slanted_depth_scene(self):
        # Independently specified analytic plane: Z = .8 + .2*X - .3*Y.
        normal = np.array([-0.2, 0.3, 1.0])
        normal /= np.linalg.norm(normal)
        xaxis = np.cross([0.0, 1.0, 0.0], normal)
        xaxis /= np.linalg.norm(xaxis)
        yaxis = np.cross(normal, xaxis)
        rotation = np.column_stack((xaxis, yaxis, normal))
        origin = np.array([-0.20, -0.12, 0.796])
        pose = transform(rotation, origin)
        K = np.array([[500.0, 0, 320], [0, 500.0, 240], [0, 0, 1.0]])
        H = np.diag([0.5, 0.5, 1.0])
        Kd = H @ K
        yy, xx = np.mgrid[:240, :320]
        rx, ry = (xx - 160) / 250, (yy - 120) / 250
        depth = np.rint(800 / (1 - 0.2 * rx + 0.3 * ry)).astype(np.uint16)

        def project(points):
            optical = points @ rotation.T + origin
            projected = optical @ K.T
            return projected[:, :2] / projected[:, 2, None]

        outer = project(
            np.array([[0, 0, 0], [0.14, 0, 0], [0.14, 0.2, 0], [0, 0.2, 0]])
        )
        region = np.zeros(depth.shape, np.uint8)
        cv2.fillConvexPoly(
            region, cv2.convexHull(np.rint(outer * 0.5).astype(np.int32)), 1
        )
        depth[region == 0] = 1800
        return depth, Kd, H, project(self.board.getChessboardCorners()), pose

    def test_plane_depth_agrees_but_wrong_units_rotation_and_mapping_are_exposed(self):
        depth, Kd, H, pixels, pose = self.slanted_depth_scene()
        good = depth_comparison(depth, Kd, H, pixels, pose)
        self.assertGreater(good["positive_depth_pixels"], 100)
        self.assertLess(good["absolute_error_mm"]["p90"], 0.51)
        bad_units = depth_comparison(depth.astype(float) / 1000, Kd, H, pixels, pose)
        self.assertGreater(bad_units["absolute_error_mm"]["median"], 500)
        bad_rotation = depth_comparison(depth[::-1, ::-1], Kd, H, pixels, pose)
        self.assertGreater(bad_rotation["absolute_error_mm"]["median"], 500)
        wrong_H = H.copy()
        wrong_H[0, 2] += 70
        bad_mapping = depth_comparison(depth, Kd, wrong_H, pixels, pose)
        self.assertGreater(bad_mapping["absolute_error_mm"]["median"], 500)
        missing = depth_comparison(np.zeros_like(depth), Kd, H, pixels, pose)
        self.assertEqual(missing["status"], "no_valid_depth")
        self.assertEqual(missing["missing_or_invalid_fraction"], 1.0)

    def test_static_board_motion_cancels_world_gauge_but_rejects_wrong_pose_direction(
        self,
    ):
        board_world = transform(cv2.Rodrigues(self.rvec)[0], [0.1, 0.2, 0.8])
        first_camera = transform(
            cv2.Rodrigues(np.array([0.1, 0.05, 0.03]))[0], [0.02, -0.03, 0.1]
        )
        camera = transform(
            cv2.Rodrigues(np.array([0.2, -0.1, 0.08]))[0], [0.18, 0.05, 0.04]
        )
        first_board = np.linalg.inv(first_camera) @ board_world
        current_board = np.linalg.inv(camera) @ board_world
        good = motion_comparison(first_camera, camera, first_board, current_board)
        self.assertLess(good["relative_camera_translation_error_m"], 1e-12)
        self.assertLess(good["relative_camera_rotation_error_deg"], 1e-5)
        wrong = motion_comparison(
            first_camera, np.linalg.inv(camera), first_board, current_board
        )
        self.assertGreater(wrong["relative_camera_translation_error_m"], 0.2)
        self.assertGreater(wrong["relative_camera_rotation_error_deg"], 10.0)
        gauge = transform(
            cv2.Rodrigues(np.array([0.3, 0.2, -0.2]))[0], [4.0, -2.0, 3.0]
        )
        gauged = motion_comparison(
            gauge @ first_camera, gauge @ camera, first_board, current_board
        )
        self.assertLess(gauged["relative_camera_translation_error_m"], 1e-12)


if __name__ == "__main__":
    unittest.main()
