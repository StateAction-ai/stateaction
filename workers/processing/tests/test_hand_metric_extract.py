import json
import tempfile
import unittest
from pathlib import Path

from indexed_fixture import chunked
from test_mcap_stream import ForwardOnly

from stateaction_processing.capture_stream import CaptureStreamError
from stateaction_processing.hand_metric_extract import extract

try:
    import av  # noqa: F401
    import numpy  # noqa: F401

    HAVE_DECODE = True
except ImportError:
    HAVE_DECODE = False

GOLDEN = Path(__file__).resolve().parents[3] / "packages/contracts/capture/golden"


@unittest.skipUnless(HAVE_DECODE, "decode dependency group not installed")
class ExtractTests(unittest.TestCase):
    def test_writes_frames_raw_and_json_matching_the_source(self):
        data = chunked((GOLDEN / "valid.mcap").read_bytes())
        out_dir = Path(tempfile.mkdtemp())
        summary = extract(ForwardOnly(data), out_dir)

        self.assertTrue(summary.accepted)
        self.assertEqual(summary.frames_written, 5)
        self.assertEqual((summary.width, summary.height), (64, 48))

        meta = json.loads((out_dir / "frames.json").read_text())
        # The golden fixture's own source_frame_ids (not necessarily 0..4 — they are whatever
        # the original acquisition ids were, test_frames.py's own test asserts `sequence`
        # (decode order) is [0, 1, 2, 3, 4], a different field).
        self.assertEqual(len(meta["source_frame_ids"]), 5)
        self.assertEqual(sorted(meta["source_frame_ids"]), meta["source_frame_ids"])
        self.assertEqual(len(meta["timestamps_ns"]), 5)
        self.assertEqual(meta["width"], 64)
        self.assertEqual(meta["height"], 48)

        raw = (out_dir / "frames.raw").read_bytes()
        self.assertEqual(len(raw), 5 * 64 * 48 * 3)

    def test_propagates_a_truncated_source_without_writing_a_false_success(self):
        data = chunked((GOLDEN / "valid.mcap").read_bytes())
        out_dir = Path(tempfile.mkdtemp())
        with self.assertRaises(CaptureStreamError):
            extract(ForwardOnly(data[: len(data) - 20]), out_dir)
        # No frames.json: a truncated source must never look like a complete, accepted extract.
        self.assertFalse((out_dir / "frames.json").exists())

    def test_a_rejected_re_extract_never_overwrites_an_accepted_pair(self):
        # Plan-review finding: extracting twice into the same out_dir used to open frames.raw
        # in "wb" mode unconditionally, so a SECOND, rejected extract attempt overwrote the
        # FIRST accepted run's raw bytes while leaving its frames.json untouched — a mismatched
        # pair (new pixels, old ids/timestamps) a downstream reader would silently trust.
        data = chunked((GOLDEN / "valid.mcap").read_bytes())
        out_dir = Path(tempfile.mkdtemp())
        extract(ForwardOnly(data), out_dir)
        original_raw = (out_dir / "frames.raw").read_bytes()
        original_json = (out_dir / "frames.json").read_bytes()

        with self.assertRaises(CaptureStreamError):
            extract(ForwardOnly(data[: len(data) - 20]), out_dir)

        self.assertEqual((out_dir / "frames.raw").read_bytes(), original_raw)
        self.assertEqual((out_dir / "frames.json").read_bytes(), original_json)
        # No leftover .tmp files either.
        self.assertEqual(
            sorted(p.name for p in out_dir.iterdir()), ["frames.json", "frames.raw"]
        )


if __name__ == "__main__":
    unittest.main()
