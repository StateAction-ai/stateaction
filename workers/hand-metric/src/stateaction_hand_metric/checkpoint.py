"""Hash-verified checkpoints for the real ViDiHand2 adapter (SA-167).

Mirrors `stateaction_processing.hand_model.resolve_model`'s shape: a pinned local file is
verified (size, then sha256) before anything downstream may use it, and a missing or
mismatched file raises a stable error code before any decode or model call. No network: this
module never imports `huggingface_hub`, so there is no path by which ViDiHand2's own
`utils.io.checkpoint()` (which auto-downloads a THIRD-PARTY HF copy of `MANO_RIGHT.pkl` when
its target file is missing — see `utils/io.py`'s `HUB_FILES`) is ever reached with a missing
file: we always verify first and place a known-good file at the exact path it expects, or we
raise before any vendor code is imported.

The official MANO `.pkl` stores `shapedirs`/`posedirs` as `chumpy.Ch` objects; smplx needs
`chumpy` importable to unpickle them, and chumpy 0.70 cannot even import under numpy>=1.24
(`from numpy import bool, ...` — those aliases were removed). The shim below adds them back as
plain module attributes (not overrides of anything numpy still defines) so chumpy can import;
it is applied once, lazily, only inside `_convert_mano`, and is harmless to leave in place for
the rest of the process since it only ever *adds* now-missing names, never changes an existing
one.
"""

from __future__ import annotations

import hashlib
import pickle
from dataclasses import dataclass
from pathlib import Path

from . import pins

DEFAULT_MANO_PATH = Path.home() / ".cache/stateaction-hand-metric/mano/MANO_RIGHT.pkl"
_CHUNK = 16 << 20


class CheckpointError(RuntimeError):
    def __init__(self, code: str, detail: object = None):
        super().__init__(code if detail is None else f"{code}: {detail}")
        self.code = code
        self.detail = detail


@dataclass(frozen=True)
class VerifiedCheckpoints:
    vidihand_root: Path  # the pinned ViDiHand2 source checkout (sys.path root)
    vdm_path: Path
    projector_path: Path
    mano_source_path: Path  # the ORIGINAL (chumpy) file we verified and converted from
    mano_target_path: (
        Path  # the converted, chumpy-free file placed where vendor code expects it
    )


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(_CHUNK):
            h.update(chunk)
    return h.hexdigest()


def _verify_file(
    path: Path, expected_sha256: str, *, missing_code: str, mismatch_code: str
) -> None:
    if not path.is_file():
        raise CheckpointError(missing_code, str(path))
    digest = _sha256_file(path)
    if digest != expected_sha256:
        raise CheckpointError(mismatch_code, digest)


def _convert_mano(source: Path, target: Path) -> None:
    """Verified-original -> chumpy-free `.pkl` at the path `smplx.MANOLayer` expects, written
    atomically (tmp + `Path.replace()`, matching `writer.py`'s idiom). Never persists a second
    independently-hashed artifact as a source of truth: `source`'s hash is pins.MANO_RIGHT_SHA256,
    already checked by the caller before this runs, and `target` is a pure, deterministic
    function of `source` recomputed every call — not a separately cached identity.
    """
    import numpy as np

    for name, value in {
        "bool": bool,
        "int": int,
        "float": float,
        "complex": complex,
        "object": object,
        "unicode": str,
        "str": str,
    }.items():
        if not hasattr(np, name):
            setattr(np, name, value)
    import chumpy as ch  # noqa: PLC0415 - lazy: only this function needs the numpy shim above

    with source.open("rb") as f:
        raw = pickle.load(f, encoding="latin1")  # noqa: S301 - our own verified, pinned file
    converted = {
        k: (np.asarray(v.r) if isinstance(v, ch.Ch) else v) for k, v in raw.items()
    }
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(target.suffix + ".tmp")
    with tmp.open("wb") as f:
        pickle.dump(converted, f, protocol=2)
    tmp.replace(target)


def resolve_checkpoints(
    vidihand_root: Path, *, mano_source_path: Path | None = None
) -> VerifiedCheckpoints:
    """Verifies `vdm.safetensors`, `projector.safetensors` (both already at
    `vidihand_root/checkpoints/vidihand_v2/`) and the official MANO source file against
    `pins.py`'s sha256s, then converts the MANO file into place. Raises `CheckpointError` before
    touching any of them if a file is missing or its hash does not match — this always runs
    before `vidihand2_adapter` imports anything from `vidihand_root`.
    """
    vdm_path = vidihand_root / "checkpoints" / "vidihand_v2" / "vdm.safetensors"
    projector_path = (
        vidihand_root / "checkpoints" / "vidihand_v2" / "projector.safetensors"
    )
    mano_source = mano_source_path or DEFAULT_MANO_PATH
    mano_target = vidihand_root / "checkpoints" / "mano" / "MANO_RIGHT.pkl"

    _verify_file(
        vdm_path,
        pins.VDM_SHA256,
        missing_code="E_VDM_MISSING",
        mismatch_code="E_VDM_HASH_MISMATCH",
    )
    _verify_file(
        projector_path,
        pins.PROJECTOR_SHA256,
        missing_code="E_PROJECTOR_MISSING",
        mismatch_code="E_PROJECTOR_HASH_MISMATCH",
    )
    _verify_file(
        mano_source,
        pins.MANO_RIGHT_SHA256,
        missing_code="E_MANO_MISSING",
        mismatch_code="E_MANO_HASH_MISMATCH",
    )
    _convert_mano(mano_source, mano_target)

    return VerifiedCheckpoints(
        vidihand_root=vidihand_root,
        vdm_path=vdm_path,
        projector_path=projector_path,
        mano_source_path=mano_source,
        mano_target_path=mano_target,
    )


def resolve_da3_checkpoint(da3_dir: Path, expected_sha256: str) -> Path:
    """Offline, hash-verified gate for the optional Depth Anything 3 (DA3) Tier-3 camera
    intrinsics estimator (SA-168). Fails closed before any DA3 import if the expected digest is
    unpinned or if `model.safetensors` is missing or hash-mismatched."""
    digest = expected_sha256.strip().lower()
    if len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
        raise CheckpointError("E_DA3_HASH_UNPINNED", expected_sha256)
    weights_path = da3_dir / pins.DA3_WEIGHTS_FILENAME
    _verify_file(
        weights_path,
        digest,
        missing_code="E_DA3_MISSING",
        mismatch_code="E_DA3_HASH_MISMATCH",
    )
    return weights_path
