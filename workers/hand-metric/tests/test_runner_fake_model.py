import unittest

import numpy as np

from stateaction_hand_metric.model_iface import (
    ChunkFailure,
    FakeHandModel,
    HandPrediction,
    RotationFit,
)
from stateaction_hand_metric.runner import RunConfig, run
from stateaction_hand_metric.status import HandStatus, is_status

FRAME_SHAPE = (16, 16, 3)


def _dummy_frames(n):
    return [np.zeros(FRAME_SHAPE, dtype=np.uint8) for _ in range(n)]


def _dummy_K(n):
    single = np.array(
        [[50.0, 0.0, 8.0], [0.0, 50.0, 8.0], [0.0, 0.0, 1.0]], dtype=np.float32
    )
    return np.tile(single, (n, 1, 1)).astype(np.float32)


def _ok_prediction(n_frames):
    return HandPrediction(
        joints3d=np.ones((n_frames, 2, 21, 3), dtype=np.float32),
        presence=np.full((n_frames, 2), 0.9, dtype=np.float32),
    )


def _base_config(**overrides):
    base = dict(
        presence_threshold=0.5,
        chunk_size=10,
        overlap=2,
        max_repeat_gap=2,
        resize=None,
        mode="autoregressive",
        decode="clip",
    )
    base.update(overrides)
    return RunConfig(**base)


class RunnerAbsentHandTests(unittest.TestCase):
    def test_absent_hand_carries_no_pose(self):
        n = 3
        model = FakeHandModel(
            script=lambda frames, K, fps: HandPrediction(
                joints3d=np.zeros((frames.shape[0], 2, 21, 3), dtype=np.float32),
                presence=np.full((frames.shape[0], 2), 0.1, dtype=np.float32),
            )
        )
        result = run(
            frame_ids=[0, 1, 2],
            timestamps_ns=[0, 33_000_000, 66_000_000],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(),
        )
        self.assertTrue(np.all(is_status(result.status, HandStatus.ABSENT)))
        # Criterion 2: non-OK rows carry no pose, even though the model returned finite zeros.
        self.assertTrue(np.all(np.isnan(result.joints3d)))


class RunnerUnplacedHandTests(unittest.TestCase):
    def test_present_but_unplaced_hand_is_failed(self):
        n = 2
        model = FakeHandModel(
            script=lambda frames, K, fps: HandPrediction(
                joints3d=np.full((frames.shape[0], 2, 21, 3), np.nan, dtype=np.float32),
                presence=np.full((frames.shape[0], 2), 0.9, dtype=np.float32),
            )
        )
        result = run(
            frame_ids=[0, 1],
            timestamps_ns=[0, 33_000_000],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(),
        )
        self.assertTrue(np.all(is_status(result.status, HandStatus.FAILED)))
        self.assertTrue(np.all(np.isnan(result.joints3d)))


class RunnerChunkFailureTests(unittest.TestCase):
    def test_a_failed_chunk_is_not_run_not_empty_success(self):
        n = 6
        model = FakeHandModel(
            behaviors=[
                ChunkFailure("simulated CUDA OOM"),
                _ok_prediction(2),
                _ok_prediction(2),
            ]
        )
        result = run(
            frame_ids=[0, 1, 2, 3, 4, 5],
            timestamps_ns=list(range(0, 6 * 33_000_000, 33_000_000)),
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(chunk_size=2, overlap=0, max_repeat_gap=0),
        )
        self.assertEqual(len(model.calls), 3)
        self.assertEqual(result.chunk_failure_count, 1)
        self.assertTrue(np.all(is_status(result.status[0:2], HandStatus.NOT_RUN)))
        self.assertTrue(np.all(np.isnan(result.joints3d[0:2])))
        self.assertTrue(np.all(is_status(result.status[2:6], HandStatus.OK)))

    def test_chunk_failure_actually_raises_and_prints_its_reason(self):
        # dataclass-on-Exception is fiddly enough (plan's own words) to deserve a direct check,
        # independent of the runner: it must behave like a normal exception.
        exc = ChunkFailure("simulated CUDA OOM")
        self.assertIsInstance(exc, Exception)
        with self.assertRaises(ChunkFailure) as ctx:
            raise exc
        self.assertEqual(ctx.exception.reason, "simulated CUDA OOM")
        self.assertIn("simulated CUDA OOM", str(ctx.exception))


class RunnerNoCalibrationTests(unittest.TestCase):
    def test_k_is_none_skips_the_model_entirely(self):
        n = 3
        model = FakeHandModel(behaviors=[])
        result = run(
            frame_ids=[0, 1, 2],
            timestamps_ns=[0, 1, 2],
            frames=_dummy_frames(n),
            K=None,
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(),
        )
        self.assertEqual(model.calls, [])
        self.assertTrue(np.all(is_status(result.status, HandStatus.NO_CALIBRATION)))
        self.assertTrue(np.all(np.isnan(result.joints3d)))
        self.assertTrue(np.all(np.isnan(result.presence)))


class RunnerRepeatedFrameTests(unittest.TestCase):
    def test_repeated_frames_feed_the_model_but_never_appear_in_output_rows(self):
        # frame id 2 is missing: a gap of size 1, bridgeable with max_repeat_gap=2.
        frame_ids = [0, 1, 3, 4]
        n = len(frame_ids)
        model = FakeHandModel(
            script=lambda frames, K, fps: _ok_prediction(frames.shape[0])
        )
        result = run(
            frame_ids=frame_ids,
            timestamps_ns=[0, 33_000_000, 99_000_000, 132_000_000],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(chunk_size=10, overlap=0, max_repeat_gap=2),
        )
        self.assertEqual(len(model.calls), 1)
        self.assertEqual(model.calls[0][0][0], 5)  # 4 real + 1 repeated-input frame
        self.assertEqual(result.repeated_frame_ids, [2])
        self.assertEqual(result.status.shape[0], n)
        self.assertEqual(result.joints3d.shape[0], n)

    def test_fps_accounts_for_bridged_source_id_spacing_not_just_timestamps(self):
        # Real ids [0, 2, 4, 6] at a native 30 fps: each real-to-real timestamp delta is
        # ~66.7 ms (id delta 2), which a naive "median timestamp delta" would read as 15 fps.
        # But gaps.resolve_gaps bridges the missing odd ids with repeats, so the FILLED
        # timeline `model.predict` actually receives represents the true 30 fps native rate
        # (~33.3 ms per slot) — fps must reflect that, not the real-frame-to-real-frame gap.
        frame_ids = [0, 2, 4, 6]
        n = len(frame_ids)
        slot_ns = 33_333_333  # ~30 fps native slot duration
        timestamps_ns = [i * slot_ns for i in frame_ids]  # [0, 2, 4, 6] * slot_ns
        model = FakeHandModel(
            script=lambda frames, K, fps: _ok_prediction(frames.shape[0])
        )
        run(
            frame_ids=frame_ids,
            timestamps_ns=timestamps_ns,
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(chunk_size=10, overlap=0, max_repeat_gap=2),
        )
        self.assertEqual(len(model.calls), 1)
        fps = model.calls[0][2]
        self.assertAlmostEqual(fps, 30.0, delta=0.5)


class RunnerOneFrameTailSegmentTests(unittest.TestCase):
    def test_one_frame_tail_segment_does_not_crash_and_yields_one_row(self):
        frame_ids = [
            0,
            1,
            2,
            100,
        ]  # huge gap before the last id: its own one-frame segment
        n = len(frame_ids)
        model = FakeHandModel(
            script=lambda frames, K, fps: _ok_prediction(frames.shape[0])
        )
        result = run(
            frame_ids=frame_ids,
            timestamps_ns=[0, 33_000_000, 66_000_000, 999_000_000],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(chunk_size=10, overlap=0, max_repeat_gap=2),
        )
        self.assertEqual(result.segment_boundaries, [(0, 3), (3, 4)])
        self.assertEqual(result.status.shape[0], 4)
        self.assertTrue(np.all(is_status(result.status[3], HandStatus.OK)))


class FakeRotationModel(FakeHandModel):
    """A `HandModel` that is ALSO a `RotationFitter` (duck-typed: `runner.run()` checks
    `isinstance(model, RotationFitter)`, which only needs the method to exist)."""

    def __init__(self):
        super().__init__(script=lambda frames, K, fps: _ok_prediction(frames.shape[0]))
        self.fit_rotation_calls: list[tuple[tuple[int, ...], tuple[int, ...]]] = []

    def fit_rotation(self, joints3d, valid):
        self.fit_rotation_calls.append((joints3d.shape, valid.shape))
        n = joints3d.shape[0]
        global_orient = np.where(
            valid[..., None, None],
            np.broadcast_to(np.eye(3, dtype=np.float32), (n, 2, 3, 3)),
            np.nan,
        ).astype(np.float32)
        residual = np.where(valid, 0.01, np.nan).astype(np.float32)
        hand_shape = np.full((2, 10), 0.0, dtype=np.float32)
        return RotationFit(
            global_orient=global_orient, residual=residual, hand_shape=hand_shape
        )


class RunnerRotationFitterTests(unittest.TestCase):
    def test_rotation_fit_is_called_once_and_populates_the_result(self):
        n = 6
        model = FakeRotationModel()
        result = run(
            frame_ids=list(range(n)),
            timestamps_ns=[i * 33_000_000 for i in range(n)],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(),
        )
        self.assertEqual(
            len(model.fit_rotation_calls), 1
        )  # one chunk (n=6 < chunk_size=10)
        self.assertIsNotNone(result.wrist_rotation)
        self.assertIsNotNone(result.wrist_rotation_residual)
        self.assertEqual(result.wrist_rotation.shape, (n, 2, 3, 3))
        self.assertEqual(result.wrist_rotation_residual.shape, (n, 2))
        self.assertTrue(np.all(is_status(result.status, HandStatus.OK)))
        np.testing.assert_allclose(
            result.wrist_rotation,
            np.broadcast_to(np.eye(3, dtype=np.float32), (n, 2, 3, 3)),
        )
        np.testing.assert_allclose(result.wrist_rotation_residual, 0.01)
        self.assertEqual(len(result.hand_shape_per_chunk), 1)  # one chunk
        self.assertEqual(result.hand_shape_per_chunk[0].shape, (2, 10))

    def test_plain_fake_hand_model_leaves_rotation_fields_none(self):
        n = 3
        model = FakeHandModel(
            script=lambda frames, K, fps: _ok_prediction(frames.shape[0])
        )
        result = run(
            frame_ids=list(range(n)),
            timestamps_ns=[i * 33_000_000 for i in range(n)],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(),
        )
        self.assertIsNone(result.wrist_rotation)
        self.assertIsNone(result.wrist_rotation_residual)
        self.assertIsNone(result.hand_shape_per_chunk)

    def test_rotation_fit_is_bounded_to_each_model_chunk_not_the_whole_segment(self):
        # 25 frames, chunk_size=10, overlap=2 -> 3 chunks (keep ranges [0,10) [10,20) [20,25)).
        # fit_rotation must be called once PER CHUNK, each time on at most
        # chunk_size + 2*overlap rows — never once on all 25 (the whole-segment memory-bound
        # violation the plan review flagged).
        n = 25
        model = FakeRotationModel()
        result = run(
            frame_ids=list(range(n)),
            timestamps_ns=[i * 33_000_000 for i in range(n)],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=None,
            model=model,
            config=_base_config(chunk_size=10, overlap=2),
        )
        self.assertEqual(len(model.fit_rotation_calls), 3)
        for joints_shape, valid_shape in model.fit_rotation_calls:
            self.assertLessEqual(joints_shape[0], 10 + 2 * 2)
            self.assertLessEqual(valid_shape[0], 10 + 2 * 2)
        self.assertEqual(len(result.hand_shape_per_chunk), 3)
        self.assertEqual(result.wrist_rotation.shape, (n, 2, 3, 3))


class RunnerUprightRotationTests(unittest.TestCase):
    def test_model_output_is_mapped_back_to_the_source_camera_frame(self):
        # Gravity (1, 0, 0) picks degrees=90 (see test_geometry.py's
        # UprightRotationTests.test_pure_right_gravity_needs_90). The fake model always returns
        # a fixed joint position (1, 0, 1) — AS IF it were reporting in the ROTATED camera frame
        # it was actually shown (consistent with what `run()` feeds it: a frame rotated to
        # upright). `run()` must map that back to the source camera frame before this reaches
        # its output: for degrees=90, X_orig = Y_rot = 0, Y_orig = -X_rot = -1, so the real
        # output must be (0, -1, 1) — NOT the raw (1, 0, 1) the model reported.
        n = 3
        fixed_point = np.array([1.0, 0.0, 1.0], dtype=np.float32)

        def script(frames, K, fps):
            joints = np.broadcast_to(fixed_point, (frames.shape[0], 2, 21, 3)).copy()
            return HandPrediction(
                joints3d=joints,
                presence=np.full((frames.shape[0], 2), 0.9, dtype=np.float32),
            )

        model = FakeHandModel(script=script)
        result = run(
            frame_ids=list(range(n)),
            timestamps_ns=[i * 33_000_000 for i in range(n)],
            frames=_dummy_frames(n),
            K=_dummy_K(n),
            dist=None,
            gravity=np.tile(np.array([1.0, 0.0, 0.0], dtype=np.float32), (n, 1)),
            model=model,
            config=_base_config(),
        )
        self.assertTrue(np.all(is_status(result.status, HandStatus.OK)))
        expected = np.broadcast_to(
            np.array([0.0, -1.0, 1.0], dtype=np.float32), (n, 2, 21, 3)
        )
        np.testing.assert_allclose(result.joints3d, expected, atol=1e-5)


class FakeHandModelConstructionTests(unittest.TestCase):
    def test_needs_exactly_one_of_script_or_behaviors(self):
        with self.assertRaises(ValueError):
            FakeHandModel()
        with self.assertRaises(ValueError):
            FakeHandModel(
                script=lambda f, k, fps: _ok_prediction(f.shape[0]), behaviors=[]
            )

    def test_records_every_call(self):
        model = FakeHandModel(script=lambda f, k, fps: _ok_prediction(f.shape[0]))
        frames = np.zeros((3, *FRAME_SHAPE), dtype=np.uint8)
        K = _dummy_K(3)
        model.predict(frames, K, 30.0)
        self.assertEqual(model.calls, [((3, *FRAME_SHAPE), (3, 3, 3), 30.0)])


if __name__ == "__main__":
    unittest.main()
