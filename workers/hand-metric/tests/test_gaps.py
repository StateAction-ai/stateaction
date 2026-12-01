import unittest

from stateaction_hand_metric.gaps import resolve_gaps, resolve_gaps_always_split


class ResolveGapsTests(unittest.TestCase):
    def test_empty_input(self):
        self.assertEqual(resolve_gaps([], max_repeat_gap=2), [])

    def test_no_gaps_is_one_segment(self):
        segs = resolve_gaps([1, 2, 3, 4], max_repeat_gap=2)
        self.assertEqual(len(segs), 1)
        seg = segs[0]
        self.assertEqual((seg.start_index, seg.end_index), (0, 4))
        self.assertEqual(seg.filled_ids, [1, 2, 3, 4])
        self.assertEqual(seg.repeated_mask, [False, False, False, False])
        self.assertEqual(seg.flagged_neighbor_ids, set())

    def test_small_gap_is_bridged_and_neighbors_flagged(self):
        # ids 3,4 are missing between 2 and 5: gap size 2 <= max_repeat_gap 3.
        segs = resolve_gaps([1, 2, 5, 6], max_repeat_gap=3)
        self.assertEqual(len(segs), 1)
        seg = segs[0]
        self.assertEqual(seg.filled_ids, [1, 2, 3, 4, 5, 6])
        self.assertEqual(seg.repeated_mask, [False, False, True, True, False, False])
        # max_repeat_gap=3 real ids starting right after the gap: only 5 and 6 exist.
        self.assertEqual(seg.flagged_neighbor_ids, {5, 6})

    def test_large_gap_splits_into_two_segments(self):
        segs = resolve_gaps([1, 2, 10, 11], max_repeat_gap=2)
        self.assertEqual(len(segs), 2)
        seg0, seg1 = segs
        self.assertEqual((seg0.start_index, seg0.end_index), (0, 2))
        self.assertEqual(seg0.filled_ids, [1, 2])
        self.assertEqual(seg0.repeated_mask, [False, False])
        self.assertEqual((seg1.start_index, seg1.end_index), (2, 4))
        self.assertEqual(seg1.filled_ids, [10, 11])
        self.assertEqual(seg1.repeated_mask, [False, False])

    def test_flagged_neighbors_limited_to_segment_end(self):
        # gap 2->5 (size 2) bridges with max_repeat_gap=4, which would normally flag the next 4
        # real ids after the gap -- but only one real id (5) exists before the segment ends.
        segs = resolve_gaps([1, 2, 5], max_repeat_gap=4)
        self.assertEqual(len(segs), 1)
        self.assertEqual(segs[0].flagged_neighbor_ids, {5})

    def test_non_increasing_ids_raise(self):
        with self.assertRaises(ValueError):
            resolve_gaps([1, 1], max_repeat_gap=1)
        with self.assertRaises(ValueError):
            resolve_gaps([2, 1], max_repeat_gap=1)


class ResolveGapsAlwaysSplitTests(unittest.TestCase):
    def test_always_split_never_bridges(self):
        segs = resolve_gaps_always_split([1, 2, 5, 6])
        self.assertEqual(len(segs), 2)
        self.assertEqual(segs[0].filled_ids, [1, 2])
        self.assertEqual(segs[1].filled_ids, [5, 6])

    def test_segment_count_differs_from_bridging_policy(self):
        ids = [1, 2, 5, 6, 7, 20, 21]
        bridged = resolve_gaps(ids, max_repeat_gap=3)
        always_split = resolve_gaps_always_split(ids)
        # Bridging merges the small 1->2->5 gap (size 2) into one segment, then splits once more
        # at the huge 7->20 gap (size 12): two segments. Always-split splits at both: three.
        self.assertEqual(len(bridged), 2)
        self.assertEqual(len(always_split), 3)
        self.assertNotEqual(len(bridged), len(always_split))


if __name__ == "__main__":
    unittest.main()
