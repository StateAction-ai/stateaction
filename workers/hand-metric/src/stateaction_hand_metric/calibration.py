"""Calibration for the hand-metric hardware run (SA-167), read from a StateAction recording's
own `metadata.json` — NOT the Ticket-2 per-device-model calibration pipeline (that reads
`camera2-evidence.jsonl` for the new Camera2 capture path; it does not exist yet and does not
apply to these old ARCore recordings). For old ARCore recordings, `metadata.json`'s
`saved_calibration` block already carries the intrinsics ARCore itself reported
(`camera.imageIntrinsics`), unverified/uncalibrated — consistent with this ticket's
`metric_accuracy_validated: false` (see `provenance.py`): this is "whatever source we used",
recorded as `distortion_source`/`input_intrinsics` in the output, never presented as accurate.

ARCore exposes no distortion model (`saved_calibration.distortion ==
"not_exposed_by_arcore"`), so `dist` is always `None` here. `saved_calibration.revisions` stores
only the K values that *changed*, each tagged with the first source frame id it applies to
(`first_source_frame_id`); the K for any given frame is the latest revision whose
`first_source_frame_id` is `<=` that frame's id.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np


class CalibrationError(RuntimeError):
    def __init__(self, code: str, detail: object = None):
        super().__init__(code if detail is None else f"{code}: {detail}")
        self.code = code
        self.detail = detail


@dataclass(frozen=True)
class Revision:
    first_source_frame_id: int
    K: Any  # numpy float32[3, 3]


@dataclass(frozen=True)
class Calibration:
    revisions: list[Revision]  # sorted by first_source_frame_id, ascending
    source: str  # metadata.json's saved_calibration.source, for provenance
    model: str  # e.g. "pinhole"

    def K_for(self, frame_ids: Any) -> Any:  # int[N] in -> float32[N, 3, 3] out
        """Each frame id's K: the latest revision whose `first_source_frame_id` is `<=` it.
        Raises `CalibrationError("E_FRAME_BEFORE_FIRST_REVISION")` for an id before the first
        revision — there is no calibration to use for it, and this module never guesses one.
        """
        ids = np.asarray(frame_ids, dtype=np.int64)
        starts = np.asarray(
            [r.first_source_frame_id for r in self.revisions], dtype=np.int64
        )
        if len(ids) and ids.min() < starts[0]:
            raise CalibrationError("E_FRAME_BEFORE_FIRST_REVISION", int(ids.min()))
        # searchsorted("right") - 1: index of the last start <= each id.
        idx = np.asarray(np.searchsorted(starts, ids, side="right") - 1, dtype=np.int64)
        out = np.empty((len(ids), 3, 3), dtype=np.float32)
        for i in range(len(ids)):
            rev_idx: int = int(idx[i])
            out[i] = self.revisions[rev_idx].K
        return out


def load_calibration(metadata_path: Path) -> Calibration:
    """Reads one recording's `metadata.json` (next to its `.mcap`) and returns its
    `saved_calibration` as a `Calibration`. Raises `CalibrationError("E_NO_CALIBRATION")` when
    `saved_calibration.state != "yes"` or the block is absent — the caller (the extract/run CLI)
    treats that as `no_calibration` for the whole recording (plan: "Calibration source none
    yields no_calibration; never guess a field of view"), never a crash.
    """
    data = json.loads(metadata_path.read_text())
    block = data.get("saved_calibration")
    if not block or block.get("state") != "yes" or not block.get("revisions"):
        raise CalibrationError("E_NO_CALIBRATION", str(metadata_path))
    if block.get("distortion") != "not_exposed_by_arcore":
        # A future recording format might expose real distortion coefficients; this module only
        # ever returns `dist=None` (via the absence of a `dist` field on `Calibration`), so stop
        # rather than silently drop a distortion model we don't yet know how to carry.
        raise CalibrationError("E_UNKNOWN_DISTORTION_SOURCE", block.get("distortion"))
    revisions = sorted(
        (
            Revision(
                first_source_frame_id=int(r["first_source_frame_id"]),
                K=np.asarray(r["K_3x3_row_major"], dtype=np.float32).reshape(3, 3),
            )
            for r in block["revisions"]
        ),
        key=lambda r: r.first_source_frame_id,
    )
    return Calibration(
        revisions=revisions,
        source=str(block.get("source")),
        model=str(block.get("model")),
    )
