"""The real ViDiHand2 `HandModel` (SA-167 follow-up to the CPU-only core in `runner.py`).

Not imported by anything in the CPU-testable core or its tests: `torch` and ViDiHand2 itself
are only ever imported lazily, inside `Vidihand2Model.__init__`, so a CPU-only test run never
needs a GPU or these heavy deps. The pinned ViDiHand2 source (commit `pins.VIDIHAND2_REV`) is
not vendored into this repo — see AGENTS.md ("No ViDiHand source... enter Git") — it is cloned
once to an external cache directory (`vidihand_root`, e.g.
`~/.cache/stateaction-hand-metric/vidihand2-src`, outside any git worktree) and added to
`sys.path` at construction time.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

import numpy as np

from . import pins
from .checkpoint import resolve_checkpoints, resolve_da3_checkpoint
from .model_iface import ChunkFailure, HandPrediction, RotationFit

DEFAULT_VIDIHAND_ROOT = Path.home() / ".cache/stateaction-hand-metric/vidihand2-src"


class Vidihand2Model:
    """The real `HandModel`. `predict()` matches the `HandModel` protocol exactly; construction
    does the (comparatively slow, ~7 GiB host RSS per the measured real run — see the SA-167
    ticket memory note) weight load once, so one instance should serve a whole run.
    """

    def __init__(
        self,
        *,
        vidihand_root: Path | None = None,
        mano_source_path: Path | None = None,
        mode: str = "autoregressive",
        decode: str = "clip",
        device: str = "cuda",
    ) -> None:
        env_root = os.environ.get("STATEACTION_VIDIHAND2_ROOT", "").strip()
        root = vidihand_root or (Path(env_root) if env_root else DEFAULT_VIDIHAND_ROOT)
        env_mano = os.environ.get("STATEACTION_MANO_PATH", "").strip()
        mano_path = mano_source_path or (Path(env_mano) if env_mano else None)
        if root.resolve().name.endswith(".git") or (root / ".git").exists():
            # Defensive: this adapter must never run against a git-tracked checkout of the
            # vendor source — the cache dir is plain files fetched outside git, on purpose.
            raise ValueError(f"vidihand_root must not be a git checkout: {root}")

        # Hash-verified BEFORE any vendor import, so a missing/mismatched checkpoint (or MANO
        # file) fails here, never inside vendor code's own HF-download fallback.
        self._checkpoints = resolve_checkpoints(root, mano_source_path=mano_path)

        os.environ["HF_HUB_OFFLINE"] = "1"
        if str(root) not in sys.path:
            sys.path.insert(0, str(root))

        import torch  # noqa: PLC0415
        from vidihand_v2.inference import load_model  # noqa: PLC0415

        self._torch = torch
        self._mode = mode
        self._decode = decode
        self._model = load_model(device=device)
        self.gpu_name = torch.cuda.get_device_name(self._model.device)

    def predict(self, frames: Any, K: Any, fps: float) -> HandPrediction:
        torch = self._torch
        if frames.shape[0] < 2:
            # Vendor code raises a plain, un-coded ValueError below this ("ViDiHand2 needs a
            # video of at least 2 frames") for a singleton chunk — which only happens for a
            # one-frame recording or a one-frame segment stranded after a large gap. Left
            # uncaught, that ValueError would propagate out of `run()` entirely, aborting every
            # segment's results, not just this one's (plan criterion 2: a chunk that cannot run
            # becomes NOT_RUN, never a crash that discards everything already computed).
            raise ChunkFailure(f"E_TOO_FEW_FRAMES: {frames.shape[0]}")
        try:
            out = self._model.predict(frames, K, fps, self._mode, self._decode)
        except (
            torch.cuda.OutOfMemoryError
        ) as e:  # pragma: no cover - needs a real GPU under pressure
            raise ChunkFailure(f"E_CUDA_OOM: {e}") from e
        except (
            RuntimeError
        ) as e:  # pragma: no cover - CUDA errors usually surface as RuntimeError
            if "CUDA" not in str(e):
                raise
            raise ChunkFailure(f"E_CUDA_ERROR: {e}") from e
        return HandPrediction(joints3d=out["joints3d"], presence=out["presence"])

    def fit_rotation(self, joints3d: Any, valid: Any) -> RotationFit:
        """ViDiHand2's own MANO fit (`mano.joint2mano`) only runs inside their `__call__`
        (`fit_mano=True`), never inside `predict()` (used above) — so this ticket calls it
        directly. `joint2mano` returns no fit-quality measure, so this reconstructs the joints
        the fitted parameters imply (`mano.mano2joint`) and reports the RMS distance (metres,
        over the 21 joints) to the input `joints3d` as the residual, per plan criterion 3
        ("fitted wrist rotation with residual... compute and store the residual").
        """
        mano = self._model.mano
        fit = mano.joint2mano(joints3d, valid)
        reconstructed = mano.mano2joint(fit)
        per_joint_m = np.linalg.norm(reconstructed - joints3d, axis=-1)  # [N, 2, 21]
        residual = np.sqrt(np.nanmean(per_joint_m**2, axis=-1))  # [N, 2]
        global_orient = fit["global_orient"][:, :, 0]  # [N, 2, 1, 3, 3] -> [N, 2, 3, 3]
        with np.errstate(
            invalid="ignore"
        ):  # all-NaN column (no valid frame) -> NaN, expected
            hand_shape = np.nanmedian(fit["betas"], axis=0)  # [N, 2, 10] -> [2, 10]
        verts3d = mano.mano2mesh(fit).astype(np.float32)  # [N, 2, 778, 3]
        right_faces = np.asarray(mano.faces, dtype=np.uint16)
        # Left hand is mirrored in X, so flip winding so outward normals stay positive.
        faces = np.stack([right_faces[:, ::-1], right_faces], axis=0)
        return RotationFit(
            global_orient=global_orient.astype(np.float32),
            residual=residual.astype(np.float32),
            hand_shape=hand_shape.astype(np.float32),
            verts3d=verts3d,
            faces=faces,
        )

    def provenance(self) -> dict[str, Any]:
        import torch  # noqa: PLC0415

        return {
            "repo": pins.VIDIHAND2_REPO,
            "revision": pins.VIDIHAND2_REV,
            "weights_repo": pins.VIDIHAND2_WEIGHTS_REPO,
            "weights_revision": pins.VIDIHAND2_WEIGHTS_REV,
            "vdm_sha256": pins.VDM_SHA256,
            "projector_sha256": pins.PROJECTOR_SHA256,
            "mano_right_sha256": pins.MANO_RIGHT_SHA256,
            "gpu_name": self.gpu_name,
            "torch_version": torch.__version__,
        }


class Da3CameraEstimator:
    """Offline, hash-gated Depth Anything 3 (DA3-GIANT-1.1) Tier-3 camera estimator (SA-168).

    Sets `HF_HUB_OFFLINE=1` and verifies `model.safetensors` against `expected_sha256` BEFORE
    importing any `depth_anything_3` code, then loads directly from the verified directory
    (`self._weights_path.parent`) — never calling `utils.camera.load_estimator()` or
    `snapshot_download()`.
    """

    def __init__(
        self,
        *,
        vidihand_root: Path | None = None,
        da3_dir: Path | None = None,
        expected_sha256: str = "",
    ) -> None:
        os.environ["HF_HUB_OFFLINE"] = "1"
        root = vidihand_root or DEFAULT_VIDIHAND_ROOT
        if root.resolve().name.endswith(".git") or (root / ".git").exists():
            raise ValueError(f"vidihand_root must not be a git checkout: {root}")
        model_dir = da3_dir or (root / "checkpoints" / "da3" / "DA3-GIANT-1.1")
        # Fail closed BEFORE any vendor/DA3 import (SA-168 criterion 4).
        self._weights_path = resolve_da3_checkpoint(model_dir, expected_sha256)
        self.expected_sha256 = expected_sha256.strip().lower()
        self.repo = pins.DA3_REPO

    def estimate_K(self, frames: Any, fps: float) -> Any:
        del fps
        os.environ["HF_HUB_OFFLINE"] = "1"
        arr = np.asarray(frames, dtype=np.uint8)
        n, height, width = arr.shape[:3]
        if n == 0:
            return np.empty((0, 3, 3), dtype=np.float32)
        import torch  # noqa: PLC0415
        from depth_anything_3.api import DepthAnything3  # noqa: PLC0415

        model = DepthAnything3.from_pretrained(str(self._weights_path.parent))
        device = "cuda" if torch.cuda.is_available() else "cpu"
        model = model.to(device).eval()
        with torch.inference_mode():
            pred = model.inference(list(arr), process_res=504)
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        h, w = pred.depth.shape[1:]
        k = np.asarray(pred.intrinsics, dtype=np.float64)
        sx, sy = width / w, height / h
        out = np.zeros((n, 3, 3), dtype=np.float32)
        out[:, 0, 0] = k[:, 0, 0] * sx
        out[:, 1, 1] = k[:, 1, 1] * sy
        out[:, 0, 2] = (k[:, 0, 2] + 0.5) * sx - 0.5
        out[:, 1, 2] = (k[:, 1, 2] + 0.5) * sy - 0.5
        out[:, 2, 2] = 1.0
        return out
