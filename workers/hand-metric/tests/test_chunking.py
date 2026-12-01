import unittest

from stateaction_hand_metric.chunking import plan_chunks


class PlanChunksTests(unittest.TestCase):
    def _assert_valid_plan(self, n_frames, chunk_size, overlap):
        chunks = plan_chunks(n_frames, chunk_size, overlap)
        ordered = sorted(chunks, key=lambda c: c.keep_start)

        # keep ranges exactly tile [0, n_frames) with no gap and no overlap.
        covered_start = 0
        for c in ordered:
            self.assertEqual(
                c.keep_start, covered_start, (n_frames, chunk_size, overlap)
            )
            self.assertLess(c.keep_start, c.keep_end)
            covered_start = c.keep_end
        self.assertEqual(covered_start, n_frames, (n_frames, chunk_size, overlap))

        for i, c in enumerate(ordered):
            self.assertGreaterEqual(c.window_start, 0)
            self.assertLessEqual(c.window_end, n_frames)
            self.assertLessEqual(c.window_start, c.keep_start)
            self.assertGreaterEqual(c.window_end, c.keep_end)
            window_len = c.window_end - c.window_start
            if i != len(ordered) - 1:
                self.assertGreaterEqual(
                    window_len, chunk_size, (n_frames, chunk_size, overlap)
                )
        return ordered

    def test_exact_multiple(self):
        chunks = self._assert_valid_plan(1800, 900, 84)
        self.assertEqual(len(chunks), 2)

    def test_remainder(self):
        chunks = self._assert_valid_plan(2000, 900, 84)
        self.assertEqual(len(chunks), 3)

    def test_n_frames_less_than_chunk_size_is_one_chunk(self):
        chunks = self._assert_valid_plan(500, 900, 84)
        self.assertEqual(len(chunks), 1)
        c = chunks[0]
        self.assertEqual((c.window_start, c.window_end), (0, 500))
        self.assertEqual((c.keep_start, c.keep_end), (0, 500))

    def test_n_frames_equal_to_chunk_size(self):
        self._assert_valid_plan(900, 900, 84)

    def test_single_frame_tail(self):
        chunks = self._assert_valid_plan(1, 900, 84)
        self.assertEqual(len(chunks), 1)
        self.assertEqual((chunks[0].keep_start, chunks[0].keep_end), (0, 1))

    def test_zero_frames_returns_no_chunks(self):
        self.assertEqual(plan_chunks(0, 900, 84), [])

    def test_non_positive_chunk_size_raises(self):
        with self.assertRaises(ValueError):
            plan_chunks(10, 0, 2)
        with self.assertRaises(ValueError):
            plan_chunks(10, -5, 2)

    def test_zero_overlap_still_tiles_correctly(self):
        self._assert_valid_plan(2000, 900, 0)


if __name__ == "__main__":
    unittest.main()
