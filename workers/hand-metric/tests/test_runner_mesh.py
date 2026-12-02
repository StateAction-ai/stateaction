"""Tests for optional MANO mesh (`verts3d`, `faces`) propagation through runner + CLI."""

from __future__ import annotations

import unittest
from typing import Any

import numpy as np

from stateaction_hand_metric.cli import _result_arrays
from stateaction_hand_metric.model_iface import HandPrediction, RotationFit
from stateaction_hand_metric.runner import RunConfig, run


class _MeshFitterModel:
    def predict(self, frames: Any, K: Any, fps: float) -> HandPrediction:
        del K, fps
        n = int(frames.shape[0])
        joints = np.full((n, 2, 21, 3), np.nan, dtype=np.float32)
        joints[:, 0, :, 0] = 0.05
        joints[:, 0, :, 1] = 0.01
        joints[:, 0, :, 2] = 0.45
        presence = np.zeros((n, 2), dtype=np.float32)
        presence[:, 0] = 0.95
        return HandPrediction(joints3d=joints, presence=presence)

    def fit_rotation(self, joints3d: Any, valid: Any) -> RotationFit:
        n = int(joints3d.shape[0])
        orient = np.full((n, 2, 3, 3), np.nan, dtype=np.float32)
        orient[:, 0] = np.eye(3, dtype=np.float32)
        residual = np.full((n, 2), np.nan, dtype=np.float32)
        residual[:, 0] = 0.002
        shape = np.zeros((2, 10), dtype=np.float32)
        verts = np.full((n, 2, 4, 3), np.nan, dtype=np.float32)
        verts[:, 0] = np.array(
            [
                [0.0, 0.0, 0.45],
                [0.05, 0.0, 0.45],
                [0.0, 0.05, 0.45],
                [0.02, 0.02, 0.40],
            ],
            dtype=np.float32,
        )
        faces = np.array(
            [
                [[0, 2, 1], [0, 1, 3]],
                [[0, 1, 2], [0, 3, 1]],
            ],
            dtype=np.uint16,
        )
        return RotationFit(
            global_orient=orient,
            residual=residual,
            hand_shape=shape,
            verts3d=verts,
            faces=faces,
        )


class RunnerMeshTests(unittest.TestCase):
    def test_runner_and_cli_propagate_optional_mano_mesh(self) -> None:
        n = 4
        frames = [np.zeros((48, 64, 3), dtype=np.uint8) for _ in range(n)]
        K = np.broadcast_to(
            np.array(
                [[60.0, 0.0, 32.0], [0.0, 60.0, 24.0], [0.0, 0.0, 1.0]],
                dtype=np.float32,
            ),
            (n, 3, 3),
        ).copy()
        res = run(
            frames=frames,
            frame_ids=list(range(n)),
            timestamps_ns=[i * 33_333_333 for i in range(n)],
            K=K,
            dist=None,
            gravity=None,
            model=_MeshFitterModel(),
            config=RunConfig(
                chunk_size=16,
                overlap=2,
                presence_threshold=0.5,
                max_repeat_gap=4,
                resize=None,
                mode="autoregressive",
                decode="clip",
            ),
        )
        self.assertIsNotNone(res.verts3d)
        self.assertIsNotNone(res.faces)
        assert res.verts3d is not None and res.faces is not None
        self.assertEqual(res.verts3d.shape, (n, 2, 4, 3))
        self.assertEqual(res.faces.shape, (2, 2, 3))
        arrays = _result_arrays(res)
        self.assertIn("verts3d", arrays)
        self.assertIn("faces", arrays)
        self.assertEqual(arrays["verts3d"].dtype, np.float32)
        self.assertEqual(arrays["faces"].dtype, np.uint16)


if __name__ == "__main__":
    unittest.main()
