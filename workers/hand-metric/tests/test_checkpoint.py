"""Tests for checkpoint.py's hash-verification gate (SA-167, plan criterion 6: "a missing or
wrong-hash file fails before decoding; the third-party MANO path is never fetched").

`_verify_file` is tested directly (missing / wrong-hash / correct-hash) with synthetic content
and a hash we control, since the real pinned hashes in `pins.py` are of real multi-gigabyte
files we cannot fabricate here. `resolve_checkpoints` is then tested only for its *ordering*
(vdm checked before projector before mano) against the real pins, which a missing/renamed file
can exercise without needing the real file content.

None of this reaches `_convert_mano`, so none of it needs the `chumpy`/`gpu` dependency group;
the happy path (real conversion) is smoke-tested manually against the real pinned files instead
(see the SA-167 ticket memory note) and is not re-tested here.
"""

import hashlib
import tempfile
import unittest
from pathlib import Path

from stateaction_hand_metric.checkpoint import (
    CheckpointError,
    _verify_file,
    resolve_checkpoints,
    resolve_da3_checkpoint,
)


def _tmp_file(content: bytes) -> Path:
    d = Path(tempfile.mkdtemp())
    p = d / "file.bin"
    p.write_bytes(content)
    return p


class VerifyFileTests(unittest.TestCase):
    def test_missing_file_raises_the_given_missing_code(self) -> None:
        with self.assertRaises(CheckpointError) as ctx:
            _verify_file(
                Path("/nonexistent/path"),
                "irrelevant",
                missing_code="E_MY_MISSING",
                mismatch_code="E_MY_MISMATCH",
            )
        self.assertEqual(ctx.exception.code, "E_MY_MISSING")

    def test_wrong_hash_raises_the_given_mismatch_code(self) -> None:
        path = _tmp_file(b"some content")
        with self.assertRaises(CheckpointError) as ctx:
            _verify_file(
                path,
                "0" * 64,
                missing_code="E_MY_MISSING",
                mismatch_code="E_MY_MISMATCH",
            )
        self.assertEqual(ctx.exception.code, "E_MY_MISMATCH")

    def test_correct_hash_passes_silently(self) -> None:
        content = b"the real content"
        path = _tmp_file(content)
        digest = hashlib.sha256(content).hexdigest()
        _verify_file(path, digest, missing_code="E_MISSING", mismatch_code="E_MISMATCH")
        # No exception: that is the whole assertion.

    def test_a_directory_is_treated_as_missing_not_a_file(self) -> None:
        d = Path(tempfile.mkdtemp())
        with self.assertRaises(CheckpointError) as ctx:
            _verify_file(
                d,
                "irrelevant",
                missing_code="E_MY_MISSING",
                mismatch_code="E_MY_MISMATCH",
            )
        self.assertEqual(ctx.exception.code, "E_MY_MISSING")


class ResolveCheckpointsOrderingTests(unittest.TestCase):
    def test_vdm_checked_before_projector_before_mano(self) -> None:
        # An entirely empty root: every file is missing. vdm is checked first, so that is the
        # error that surfaces, even though projector and the mano path are missing too -
        # confirming resolve_checkpoints fails fast on the *first* missing/mismatched file
        # rather than, say, collecting every problem or checking mano before the weights.
        root = Path(tempfile.mkdtemp())
        with self.assertRaises(CheckpointError) as ctx:
            resolve_checkpoints(root, mano_source_path=Path("/nonexistent/mano.pkl"))
        self.assertEqual(ctx.exception.code, "E_VDM_MISSING")

    def test_vdm_hash_mismatch_is_reported_before_projector_is_even_checked(
        self,
    ) -> None:
        root = Path(tempfile.mkdtemp())
        vdm_dir = root / "checkpoints" / "vidihand_v2"
        vdm_dir.mkdir(parents=True)
        (vdm_dir / "vdm.safetensors").write_bytes(b"not the real 6 GB weight file")
        # projector.safetensors is left missing too - if resolve_checkpoints checked projector
        # before vdm's hash, this would instead raise E_PROJECTOR_MISSING.
        with self.assertRaises(CheckpointError) as ctx:
            resolve_checkpoints(root, mano_source_path=Path("/nonexistent/mano.pkl"))
        self.assertEqual(ctx.exception.code, "E_VDM_HASH_MISMATCH")


class Da3CheckpointTests(unittest.TestCase):
    def test_unpinned_hash_fails_closed(self) -> None:
        d = Path(tempfile.mkdtemp())
        with self.assertRaises(CheckpointError) as ctx:
            resolve_da3_checkpoint(d, "")
        self.assertEqual(ctx.exception.code, "E_DA3_HASH_UNPINNED")

    def test_missing_da3_weights_fails_closed(self) -> None:
        d = Path(tempfile.mkdtemp())
        with self.assertRaises(CheckpointError) as ctx:
            resolve_da3_checkpoint(d, "a" * 64)
        self.assertEqual(ctx.exception.code, "E_DA3_MISSING")

    def test_mismatched_da3_weights_fails_closed(self) -> None:
        d = Path(tempfile.mkdtemp())
        (d / "model.safetensors").write_bytes(b"wrong weights")
        with self.assertRaises(CheckpointError) as ctx:
            resolve_da3_checkpoint(d, "a" * 64)
        self.assertEqual(ctx.exception.code, "E_DA3_HASH_MISMATCH")

    def test_matching_da3_weights_passes(self) -> None:
        d = Path(tempfile.mkdtemp())
        payload = b"da3 pinned payload"
        (d / "model.safetensors").write_bytes(payload)
        digest = hashlib.sha256(payload).hexdigest()
        self.assertEqual(resolve_da3_checkpoint(d, digest), d / "model.safetensors")


if __name__ == "__main__":
    unittest.main()
