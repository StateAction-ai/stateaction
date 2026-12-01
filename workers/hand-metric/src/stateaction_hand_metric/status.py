"""Per-hand, per-frame status derivation (SA-167, plan criterion 2: "exactly one status per
hand per frame"). Pure numpy, no model, no I/O.
"""

from __future__ import annotations

from enum import Enum
from typing import Any

import numpy as np


class HandStatus(str, Enum):
    OK = "ok"
    ABSENT = "absent"
    FAILED = "failed"
    NOT_RUN = "not_run"
    NO_CALIBRATION = "no_calibration"


def derive_status(
    presence: Any,  # numpy float32[..., 2] or NaN where not_run
    joints3d: Any,  # numpy float32[..., 2, 21, 3], NaN where unplaced
    presence_threshold: float,  # recorded threshold, e.g. 0.5 — caller passes it, no default here
    has_calibration: Any,  # numpy bool[...] (per-frame; a hand inherits its frame's flag)
) -> Any:  # numpy dtype=object, HandStatus values, same leading shape as presence
    """Exactly one status per hand per frame. Precedence, most specific first:

    1. `has_calibration` is False -> NO_CALIBRATION (never attempted).
    2. `presence` is NaN (chunk never ran for this frame) -> NOT_RUN.
    3. `presence <= presence_threshold` -> ABSENT.
    4. `presence > presence_threshold` and joints3d finite for that hand/frame -> OK.
    5. `presence > presence_threshold` and joints3d NOT finite for that hand/frame -> FAILED
       (present but unplaced).

    These five cases are mutually exclusive and exhaustive once `has_calibration` and
    `isnan(presence)` are known, so there is no error case here: a hand/frame is either OK or
    FAILED (not silently ok/absent) whenever the model claims presence above threshold but never
    placed the joints.
    """
    shape = presence.shape
    has_calibration_b = np.broadcast_to(has_calibration[..., None], shape)
    not_run = np.isnan(presence)
    finite_pose = np.all(np.isfinite(joints3d), axis=(-1, -2))

    no_calibration_mask = ~has_calibration_b
    not_run_mask = has_calibration_b & not_run
    attempted = has_calibration_b & ~not_run
    absent_mask = attempted & (presence <= presence_threshold)
    present = attempted & (presence > presence_threshold)
    ok_mask = present & finite_pose
    failed_mask = present & ~finite_pose

    status = np.empty(shape, dtype=object)
    status[no_calibration_mask] = HandStatus.NO_CALIBRATION
    status[not_run_mask] = HandStatus.NOT_RUN
    status[absent_mask] = HandStatus.ABSENT
    status[ok_mask] = HandStatus.OK
    status[failed_mask] = HandStatus.FAILED
    return status


def is_status(status_array: Any, status: HandStatus) -> Any:  # numpy bool array out
    """Elementwise `status_array is status`, as a bool ndarray.

    NOT `status_array == status`: `HandStatus` mixes in `str`, and numpy's `==` on an object
    array treats a `str` right-hand side as itself an array-like of characters (it actually
    broadcasts against the trailing axis instead of comparing elementwise), silently giving the
    wrong answer. `is` is the officially recommended comparison for Enum members, and sidesteps
    this entirely.
    """
    return np.vectorize(lambda s: s is status, otypes=[bool])(status_array)
