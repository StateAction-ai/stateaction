import unittest

import cv2
import numpy as np

from stateaction_hand_metric.geometry import (
    map_joints_back,
    model_canvas,
    rotate_distortion,
    rotate_frame_and_K,
    rotate_joints3d_back,
    undistort_and_rescale,
    upright_rotation,
)


class ModelCanvasTests(unittest.TestCase):
    def test_exact_multiples_of_32_are_unchanged_when_resize_is_none(self):
        self.assertEqual(model_canvas(640, 480, None), (640, 480))

    def test_resize_scales_short_side_then_rounds_both_to_32(self):
        # short side 500 -> 480 (scale 0.96); 1000*0.96=960, 500*0.96=480: both exact.
        self.assertEqual(model_canvas(1000, 500, 480), (960, 480))

    def test_resize_to_exactly_32(self):
        self.assertEqual(model_canvas(100, 100, 32), (32, 32))

    def test_minimum_32_even_for_a_tiny_input(self):
        self.assertEqual(model_canvas(10, 10, None), (32, 32))


class UndistortAndRescaleTests(unittest.TestCase):
    def test_no_distortion_round_trip_within_one_pixel(self):
        """dist=None path: plain resize + K rescale. Reprojecting the SAME 3D point through the
        original K (then scaling the resulting pixel to canvas) must match reprojecting it
        directly through the returned new_K, within 1.0 px — chosen because this path is a pure
        linear rescale (no remap/interpolation), so the two should agree far closer than one
        pixel in practice; 1.0 px is a deliberately generous, documented tolerance rather than
        asserting exact floating-point equality.
        """
        w, h = 100, 50
        canvas = (50, 25)
        K = np.array(
            [[80.0, 0.0, 50.0], [0.0, 80.0, 25.0], [0.0, 0.0, 1.0]], dtype=np.float32
        )
        frame = np.zeros((h, w, 3), dtype=np.uint8)

        new_frame, new_K = undistort_and_rescale(frame, K, None, canvas)
        self.assertEqual(new_frame.shape, (25, 50, 3))

        x_over_z, y_over_z = 0.1, 0.05  # X/Z, Y/Z of some 3D point
        orig_pixel = np.array(
            [K[0, 0] * x_over_z + K[0, 2], K[1, 1] * y_over_z + K[1, 2]]
        )
        scale = np.array([canvas[0] / w, canvas[1] / h])
        expected_canvas_pixel = orig_pixel * scale
        new_pixel = np.array(
            [new_K[0, 0] * x_over_z + new_K[0, 2], new_K[1, 1] * y_over_z + new_K[1, 2]]
        )
        self.assertTrue(
            np.allclose(new_pixel, expected_canvas_pixel, atol=1.0),
            f"{new_pixel} vs {expected_canvas_pixel}",
        )


class UprightRotationTests(unittest.TestCase):
    def test_pure_down_gravity_needs_no_rotation(self):
        self.assertEqual(
            upright_rotation(np.array([0.0, 1.0, 0.0], dtype=np.float32)), 0
        )

    def test_pure_left_gravity_needs_270(self):
        self.assertEqual(
            upright_rotation(np.array([-1.0, 0.0, 0.0], dtype=np.float32)), 270
        )

    def test_pure_up_gravity_needs_180(self):
        self.assertEqual(
            upright_rotation(np.array([0.0, -1.0, 0.0], dtype=np.float32)), 180
        )

    def test_pure_right_gravity_needs_90(self):
        self.assertEqual(
            upright_rotation(np.array([1.0, 0.0, 0.0], dtype=np.float32)), 90
        )

    def test_near_vertical_camera_falls_back_to_0(self):
        # gravity almost entirely along z (camera pointing straight down/up): no reliable
        # in-image "down" direction to align to.
        self.assertEqual(
            upright_rotation(np.array([0.01, 0.01, 1.0], dtype=np.float32)), 0
        )

    def test_zero_gravity_falls_back_to_0(self):
        self.assertEqual(
            upright_rotation(np.array([0.0, 0.0, 0.0], dtype=np.float32)), 0
        )


class RotateAndMapBackRoundTripTests(unittest.TestCase):
    def _frame_with_unique_markers(self, height, width):
        frame = np.zeros((height, width, 3), dtype=np.uint8)
        for y in range(height):
            for x in range(width):
                frame[y, x, 0] = y * width + x
        return frame

    def test_pixel_round_trips_through_every_rotation(self):
        height, width = 8, 12  # 96 pixels, fits uint8 marker range
        frame = self._frame_with_unique_markers(height, width)
        K = np.array(
            [[100.0, 0.0, 50.0], [0.0, 100.0, 30.0], [0.0, 0.0, 1.0]], dtype=np.float32
        )
        x0, y0 = 5, 3
        marker = y0 * width + x0

        for degrees in (0, 90, 180, 270):
            rotated, new_K = rotate_frame_and_K(frame, K, degrees)
            self.assertEqual(new_K.dtype, np.float32)
            loc = np.argwhere(rotated[..., 0] == marker)
            self.assertEqual(len(loc), 1, f"degrees={degrees}")
            y_rot, x_rot = int(loc[0][0]), int(loc[0][1])
            rotated_size = (rotated.shape[1], rotated.shape[0])  # (width, height)

            mapped = map_joints_back(
                np.array([x_rot, y_rot], dtype=np.float64), degrees, rotated_size
            )
            self.assertEqual(
                (round(float(mapped[0])), round(float(mapped[1]))),
                (x0, y0),
                f"degrees={degrees}",
            )

    def test_rejects_an_invalid_degrees_value(self):
        frame = np.zeros((8, 12, 3), dtype=np.uint8)
        K = np.eye(3, dtype=np.float32)
        with self.assertRaises(ValueError):
            rotate_frame_and_K(frame, K, 45)
        with self.assertRaises(ValueError):
            map_joints_back(np.array([0.0, 0.0]), 45, (12, 8))


class RotateJoints3dBackTests(unittest.TestCase):
    def test_180_degree_case_from_the_review(self):
        # The review's own worked example, in the forward direction: a source-camera point
        # [0.1, 0.2, 1] becomes [-0.1, -0.2, 1] once rotated. This function undoes that (180 is
        # its own inverse): fed the ROTATED point, it must recover the original.
        rotated = np.array([-0.1, -0.2, 1.0], dtype=np.float32)
        orig = rotate_joints3d_back(rotated, 180)
        np.testing.assert_allclose(orig, [0.1, 0.2, 1.0], atol=1e-6)

    def test_degrees_0_is_a_no_op(self):
        p = np.array([0.3, -0.4, 2.0], dtype=np.float32)
        np.testing.assert_allclose(rotate_joints3d_back(p, 0), p)

    def test_90_and_270_round_trip_to_the_original_point(self):
        p = np.array([0.4, -0.25, 1.5], dtype=np.float32)
        for forward_degrees, undo_degrees in ((90, 270), (270, 90)):
            # Applying this function with `forward_degrees` simulates "what the model would see
            # if the point were first forward-rotated by forward_degrees then this function
            # un-rotates it the opposite way" — round-tripping through both directions must
            # return to the start, since 90 and 270 are each other's inverse.
            once = rotate_joints3d_back(p, forward_degrees)
            back = rotate_joints3d_back(once, undo_degrees)
            np.testing.assert_allclose(back, p, atol=1e-6, err_msg=f"{forward_degrees}")

    def test_per_frame_array_applies_each_frames_own_degrees(self):
        joints3d = np.array(
            [
                [0.1, 0.2, 1.0],  # degrees=0: unchanged
                [-0.1, -0.2, 1.0],  # degrees=180: -> [0.1, 0.2, 1.0]
            ],
            dtype=np.float32,
        )
        out = rotate_joints3d_back(joints3d, np.array([0, 180]))
        np.testing.assert_allclose(out, [[0.1, 0.2, 1.0], [0.1, 0.2, 1.0]], atol=1e-6)

    def test_broadcasts_over_leading_hand_and_joint_axes(self):
        # [F, hands, joints, 3], degrees is [F] only. Frame 0 (degrees=0): unchanged. Frame 1
        # (degrees=180, self-inverse): [-0.1, -0.2] -> [0.1, 0.2].
        joints3d = np.zeros((2, 2, 21, 3), dtype=np.float32)
        joints3d[0, :, :, :2] = (0.1, 0.2)
        joints3d[1, :, :, :2] = (-0.1, -0.2)
        out = rotate_joints3d_back(joints3d, np.array([0, 180]))
        np.testing.assert_allclose(out[0, :, :, 0], 0.1, atol=1e-6)
        np.testing.assert_allclose(out[0, :, :, 1], 0.2, atol=1e-6)
        np.testing.assert_allclose(out[1, :, :, 0], 0.1, atol=1e-6)
        np.testing.assert_allclose(out[1, :, :, 1], 0.2, atol=1e-6)

    def test_rejects_an_invalid_degrees_value(self):
        with self.assertRaises(ValueError):
            rotate_joints3d_back(np.zeros(3, dtype=np.float32), 45)


class RotateDistortionTests(unittest.TestCase):
    def test_degrees_0_is_a_no_op(self):
        dist = np.array([0.1, -0.02, 0.05, 0.02, 0.0], dtype=np.float32)
        np.testing.assert_allclose(rotate_distortion(dist, 0), dist)

    def test_radial_terms_never_change(self):
        dist = np.array([0.1, -0.02, 0.05, 0.02, 0.003], dtype=np.float32)
        for degrees in (90, 180, 270):
            out = rotate_distortion(dist, degrees)
            np.testing.assert_allclose(out[[0, 1, 4]], dist[[0, 1, 4]])

    def test_four_90_degree_steps_return_to_the_original_tangential_terms(self):
        dist = np.array([0.0, 0.0, 0.05, 0.02, 0.0], dtype=np.float32)
        out = dist
        for _ in range(4):
            out = rotate_distortion(out, 90)
        np.testing.assert_allclose(out[[2, 3]], dist[[2, 3]], atol=1e-6)

    def test_matches_the_empirically_verified_90_degree_case(self):
        # p3 has zero radial distortion component here (k1=k2=k3=0 in `dist`), so
        # `cv2.undistortPoints` on the un-rotated pixel recovers p3's own normalized (X/Z, Y/Z)
        # exactly: (0.4, 0.3). In the ROTATED frame, the equivalent undistorted ray must be that
        # point's CW90 forward 3D rotation (X_rot = -Y_orig, Y_rot = X_orig, the forward
        # direction `rotate_joints3d_back` undoes): (-0.3, 0.4) — using the CORRECTLY rotated
        # `dist` must recover this; the un-rotated `dist` must not.
        K = np.array(
            [[500.0, 0.0, 320.0], [0.0, 500.0, 240.0], [0.0, 0.0, 1.0]], np.float32
        )
        dist = np.array([0.0, 0.0, 0.05, 0.02, 0.0], np.float32)
        p3 = np.array([[[0.4, 0.3, 1.0]]], np.float32)
        p2, _ = cv2.projectPoints(p3, np.zeros(3), np.zeros(3), K, dist)
        _, k_rot = rotate_frame_and_K(np.zeros((480, 640, 3), np.uint8), K, 90)
        x, y = p2[0, 0]
        rotated_point = np.array([[[480 - 1 - y, x]]], np.float32)
        expected_rotated = np.array([-0.3, 0.4], dtype=np.float32)
        wrong = cv2.undistortPoints(rotated_point, k_rot, dist)[0, 0]
        correct = cv2.undistortPoints(
            rotated_point, k_rot, rotate_distortion(dist, 90)
        )[0, 0]
        self.assertGreater(
            np.linalg.norm(wrong - expected_rotated),
            np.linalg.norm(correct - expected_rotated),
        )
        np.testing.assert_allclose(correct, expected_rotated, atol=1e-4)

    def test_rejects_an_invalid_degrees_value(self):
        with self.assertRaises(ValueError):
            rotate_distortion(np.zeros(4, dtype=np.float32), 45)


if __name__ == "__main__":
    unittest.main()
