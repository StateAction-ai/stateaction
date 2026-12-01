"""Proves `run()`'s algorithmic shape — no `list(frames)` anywhere, no O(n_frames) accumulation
of FULL-RESOLUTION frame arrays — by driving a synthetic two-hour-at-30fps (216,000 frame)
recording with small (64x64) dummy frames through a one-shot generator. This test's own frame
size is NOT representative of a real run's per-chunk working set, so its RSS bound below is not
a real resource-budget number either.

NOT the real criterion-5 evidence: a real GPU run on real 1080p 2-hour synthetic input under the
actual 6 GiB agent-resource cap is a separate, later hardware-run step, out of scope for this
CPU-only task.
"""

import resource
import unittest

import numpy as np

from stateaction_hand_metric.model_iface import FakeHandModel, HandPrediction
from stateaction_hand_metric.runner import RunConfig, run

N_FRAMES = 216_000  # 2 hours at 30 fps
FRAME_SHAPE = (64, 64, 3)

# Linux `ru_maxrss` is in KiB. 400 MiB comfortably covers the INHERENT O(n_frames) float32
# output this run is required to produce (joints3d alone is 216,000 * 2 * 21 * 3 * 4 bytes =~
# 104 MiB, doubled transiently by np.concatenate, plus ~16 MiB of frame_ids/timestamps_ns int
# lists and a bounded ~1,068-frame chunk-window buffer) while staying far below what a bug that
# retained every full-resolution (64x64) decoded frame for the whole run would cost: 216,000 *
# 64 * 64 * 3 bytes =~ 2.5 GiB, more than 6x this bound.
MAX_DELTA_KB = 400 * 1024


def _frame_generator(n):
    """A one-shot generator, not a list: nothing outside run()'s own bookkeeping can retain a
    reference to a frame once run() is done with it."""
    for _ in range(n):
        yield np.zeros(FRAME_SHAPE, dtype=np.uint8)


def _tiny_ok_prediction(n_frames):
    return HandPrediction(
        joints3d=np.zeros((n_frames, 2, 21, 3), dtype=np.float32),
        presence=np.full((n_frames, 2), 0.9, dtype=np.float32),
    )


class TwoHourMemoryTests(unittest.TestCase):
    def test_run_does_not_scale_memory_with_full_resolution_frame_count(self):
        frame_ids = list(range(N_FRAMES))
        timestamps_ns = [i * 33_333_333 for i in range(N_FRAMES)]
        single_K = np.array(
            [[50.0, 0.0, 32.0], [0.0, 50.0, 32.0], [0.0, 0.0, 1.0]], dtype=np.float32
        )
        # A broadcast view, not a real per-frame copy: this test's own K storage stays O(1).
        K = np.broadcast_to(single_K, (N_FRAMES, 3, 3))

        model = FakeHandModel(
            script=lambda frames, K, fps: _tiny_ok_prediction(frames.shape[0])
        )
        config = RunConfig(
            presence_threshold=0.5,
            chunk_size=900,
            overlap=84,
            max_repeat_gap=0,
            resize=None,
            mode="autoregressive",
            decode="clip",
        )

        rss_before = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        result = run(
            frame_ids=frame_ids,
            timestamps_ns=timestamps_ns,
            frames=_frame_generator(N_FRAMES),
            K=K,
            dist=None,
            gravity=None,
            model=model,
            config=config,
        )
        rss_after = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        delta_kb = rss_after - rss_before

        self.assertEqual(result.status.shape[0], N_FRAMES)
        self.assertLess(
            delta_kb,
            MAX_DELTA_KB,
            f"RSS grew by {delta_kb} KiB processing {N_FRAMES} frames, bound is {MAX_DELTA_KB} KiB",
        )


if __name__ == "__main__":
    unittest.main()
