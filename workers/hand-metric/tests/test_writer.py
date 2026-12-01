import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from stateaction_hand_metric import writer


class WriteOutputTests(unittest.TestCase):
    def test_round_trip(self):
        arrays = {
            "joints3d": np.arange(24, dtype=np.float32).reshape(2, 2, 2, 3),
            "presence": np.array([[0.9, 0.1]], dtype=np.float32),
        }
        provenance = {
            "schema": "stateaction.hand_metric_provenance.v1",
            "mode": "autoregressive",
        }

        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            npz_path, json_path = writer.write_output(
                out_dir, arrays=arrays, provenance=provenance
            )
            self.assertTrue(npz_path.is_file())
            self.assertTrue(json_path.is_file())
            self.assertFalse((out_dir / (writer.NPZ_NAME + ".tmp")).exists())
            self.assertFalse((out_dir / (writer.JSON_NAME + ".tmp")).exists())

            loaded = np.load(npz_path)
            for key, arr in arrays.items():
                np.testing.assert_array_equal(loaded[key], arr)

            self.assertEqual(json.loads(json_path.read_text()), provenance)

    def test_a_failure_writing_json_never_leaves_a_partial_final_json(self):
        arrays = {"presence": np.array([[0.9]], dtype=np.float32)}
        provenance = {"schema": "stateaction.hand_metric_provenance.v1"}

        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            with patch.object(writer.json, "dumps", side_effect=RuntimeError("boom")):
                with self.assertRaises(RuntimeError):
                    writer.write_output(out_dir, arrays=arrays, provenance=provenance)

            # The npz from this (otherwise failed) call persists -- this test is about "no
            # half-written final file", not "no side effects at all".
            self.assertTrue((out_dir / writer.NPZ_NAME).is_file())
            self.assertFalse((out_dir / writer.JSON_NAME).exists())
            self.assertFalse((out_dir / (writer.JSON_NAME + ".tmp")).exists())


if __name__ == "__main__":
    unittest.main()
