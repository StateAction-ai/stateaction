"""Model-neutral interface for metric hand pose prediction (SA-167).

`HandModel` is a `typing.Protocol`: any adapter (the real ViDiHand2 GPU adapter is a follow-up,
not part of this ticket) implements `predict` and nothing else to be usable by `runner.run()`.
`FakeHandModel` is the deterministic CPU test double used throughout this project's own tests.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol, runtime_checkable


@dataclass(frozen=True)
class HandPrediction:
    """One model call's output for one chunk of frames.

    joints3d: float32[F, 2, 21, 3], metres, camera frame, hands = [left, right].
    presence: float32[F, 2], in [0, 1].
    Both arrays use NaN for any hand/frame the model did not place (never 0.0 as a silent default).
    """

    joints3d: Any  # numpy float32[F, 2, 21, 3]
    presence: Any  # numpy float32[F, 2]


class HandModel(Protocol):
    def predict(self, frames: Any, K: Any, fps: float) -> HandPrediction:
        """frames: uint8[F, H, W, 3]. K: float32[F, 3, 3] or [1, 3, 3] (one shared intrinsic)."""
        ...


@dataclass(frozen=True)
class RotationFit:
    """One `fit_rotation` call's output (SA-167 follow-up, plan criterion 3: "fitted wrist
    rotation with residual... hand shape per chunk").

    global_orient: float32[N, 2, 3, 3], the fitted hand's global orientation (wrist rotation) in
    camera frame, hands = [left, right]. NaN (the whole 3x3 block) wherever `valid` was False.
    residual: float32[N, 2], the RMS distance in metres, over the 21 joints, between the input
    `joints3d` and the joints the fitted parameters reconstruct — this ticket's own measure of
    fit quality, since ViDiHand2's own MANO fit returns none. NaN wherever `valid` was False.
    hand_shape: float32[2, 10], ONE representative MANO shape (betas) per hand for this whole
    call (not per frame: a hand's physical shape should not vary frame to frame, so this is the
    median of the per-frame fitted betas over `valid` frames — NaN for a hand with no valid
    frames in this call at all).
    """

    global_orient: Any
    residual: Any
    hand_shape: Any
    verts3d: Any | None = None  # optional float32[N, 2, 778, 3], camera-frame metres
    faces: Any | None = None  # optional uint16[2, 1538, 3] (left mirrored, right)


@runtime_checkable
class RotationFitter(Protocol):
    """A `HandModel` that can ALSO fit a wrist rotation to already-placed joints. Optional:
    `runner.run()` checks `isinstance(model, RotationFitter)` (this Protocol is
    `@runtime_checkable`) and leaves `RunResult.wrist_rotation`/`wrist_rotation_residual` as
    `None` for a model that does not implement it (e.g. `FakeHandModel`, by omission — most of
    this project's own tests never need a rotation fit)."""

    def fit_rotation(self, joints3d: Any, valid: Any) -> RotationFit:
        """joints3d: float32[N, 2, 21, 3] (NaN where unplaced). valid: bool[N, 2] — fit only
        where True."""
        ...


@dataclass
class ChunkFailure(Exception):
    """Raised by a HandModel.predict() implementation when the whole chunk could not be run
    (e.g. a CUDA OOM, a decode error) — the runner must turn this into not_run status for every
    hand in the chunk's centre window, never into an empty/zero success."""

    reason: str

    def __post_init__(self) -> None:
        # dataclass-on-Exception needs this: Exception.__str__ reads args, which the dataclass
        # constructor never populates on its own.
        super().__init__(self.reason)


Behavior = HandPrediction | ChunkFailure
Script = Callable[[Any, Any, float], HandPrediction]


@runtime_checkable
class CameraEstimator(Protocol):
    """Optional Tier-3 camera intrinsics estimator (SA-168, e.g. Depth Anything 3) used only
    when a recording has no hardware calibration and DA3 fallback is explicitly enabled."""

    def estimate_K(self, frames: Any, fps: float) -> Any:
        """frames: uint8[F, H, W, 3] (or sampled subset). Returns float32[F, 3, 3] pinhole K."""
        ...


class FakeCameraEstimator:
    """Deterministic CPU test double for `CameraEstimator`."""

    def __init__(self, focal_px: float = 600.0) -> None:
        self._focal_px = float(focal_px)
        self.calls: list[tuple[tuple[int, ...], float]] = []

    def estimate_K(self, frames: Any, fps: float) -> Any:
        import numpy as np  # noqa: PLC0415

        arr = np.asarray(frames)
        self.calls.append((arr.shape, float(fps)))
        n, h, w = arr.shape[:3]
        K = np.zeros((n, 3, 3), dtype=np.float32)
        K[:, 0, 0] = self._focal_px
        K[:, 1, 1] = self._focal_px
        K[:, 0, 2] = w / 2.0
        K[:, 1, 2] = h / 2.0
        K[:, 2, 2] = 1.0
        return K


class FakeHandModel:
    """Deterministic CPU test double. Construct with EXACTLY ONE of:
    - `script`: a callable `(frames, K, fps) -> HandPrediction` the test provides, called fresh
      every time `predict` is called; or
    - `behaviors`: a list of `HandPrediction | ChunkFailure`, popped in call order (a
      `ChunkFailure` is raised, a `HandPrediction` is returned).
    Records every call's `(frames.shape, K.shape, fps)` in `.calls` for test assertions.
    """

    def __init__(
        self,
        *,
        script: Script | None = None,
        behaviors: list[Behavior] | None = None,
    ) -> None:
        if (script is None) == (behaviors is None):
            raise ValueError("FakeHandModel needs exactly one of script or behaviors")
        self._script = script
        self._behaviors = list(behaviors) if behaviors is not None else None
        self.calls: list[tuple[tuple[int, ...], tuple[int, ...], float]] = []

    def predict(self, frames: Any, K: Any, fps: float) -> HandPrediction:
        self.calls.append((frames.shape, K.shape, fps))
        if self._script is not None:
            return self._script(frames, K, fps)
        assert self._behaviors is not None
        if not self._behaviors:
            raise AssertionError(
                "FakeHandModel.predict called more times than scripted"
            )
        item = self._behaviors.pop(0)
        if isinstance(item, ChunkFailure):
            raise item
        return item
