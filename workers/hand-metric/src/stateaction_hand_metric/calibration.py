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
import math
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
    source: str  # intrinsics source label, for provenance
    model: str  # e.g. "pinhole"
    calibration_tier: str = "legacy_metadata"
    dist: Any | None = None  # float32[5] in OpenCV [k1, k2, p1, p2, k3] order, or None
    distortion_source: str = "not_exposed_by_arcore"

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


def _is_finite_number(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def camera2_focal_fallback_K(
    focal_length_mm: float,
    sensor_width_mm: float,
    sensor_height_mm: float,
    width: int,
    height: int,
) -> Any:
    """Tier-2 automatic pinhole K from Camera2 LENS_INFO_AVAILABLE_FOCAL_LENGTHS and
    SENSOR_INFO_PHYSICAL_SIZE (available on every Android Camera2 device when
    LENS_INTRINSIC_CALIBRATION is null)."""
    if (
        not all(
            _is_finite_number(v)
            for v in (focal_length_mm, sensor_width_mm, sensor_height_mm, width, height)
        )
        or focal_length_mm <= 0
        or sensor_width_mm <= 0
        or sensor_height_mm <= 0
        or width <= 0
        or height <= 0
    ):
        raise CalibrationError(
            "E_INVALID_FOCAL_FALLBACK",
            (focal_length_mm, sensor_width_mm, sensor_height_mm, width, height),
        )
    fx = focal_length_mm / sensor_width_mm * width
    fy = focal_length_mm / sensor_height_mm * height
    cx = width / 2.0
    cy = height / 2.0
    return np.array(
        [[fx, 0.0, cx], [0.0, fy, cy], [0.0, 0.0, 1.0]],
        dtype=np.float32,
    )


def _parse_distortion(dist_block: Any) -> tuple[Any | None, str]:
    """Normalize distortion block from metadata.json or Calibration.v1/v2 into OpenCV
    `[k1, k2, p1, p2, k3]` float32 (or `None`) plus a provenance `distortion_source` label."""
    if dist_block == "not_exposed_by_arcore":
        return None, "not_exposed_by_arcore"
    if isinstance(dist_block, dict):
        state = dist_block.get("state")
        if state == "not_exposed_by_source" and (
            dist_block.get("model") == "none"
            or dist_block.get("assumed_model") == "none"
        ):
            return None, "not_exposed_by_source"
        if state == "reported" and dist_block.get("model") == "plumb_bob":
            coeffs = dist_block.get("coefficients")
            order = dist_block.get("coefficient_order")
            if (
                not isinstance(coeffs, list)
                or len(coeffs) != 5
                or not all(_is_finite_number(x) for x in coeffs)
            ):
                raise CalibrationError("E_INVALID_DISTORTION_COEFFS", coeffs)
            c = [float(x) for x in coeffs]
            if order == "opencv_k1_k2_p1_p2_k3":
                return np.asarray(c, dtype=np.float32), "opencv_plumb_bob"
            if order == "camera2_k1_k2_k3_p1_p2":
                # Android Camera2 LENS_DISTORTION order is [k1, k2, k3, p1, p2];
                # OpenCV cv2.undistortPoints / initUndistortRectifyMap expects [k1, k2, p1, p2, k3].
                return (
                    np.asarray([c[0], c[1], c[3], c[4], c[2]], dtype=np.float32),
                    "camera2_plumb_bob",
                )
            raise CalibrationError("E_UNKNOWN_DISTORTION_SOURCE", order)
    raise CalibrationError("E_UNKNOWN_DISTORTION_SOURCE", dist_block)


def _parse_revisions(
    raw_revisions: Any,
    default_dist_block: Any,
    expected_size: tuple[int, int] | None = None,
) -> tuple[list[Revision], Any | None, str]:
    if not isinstance(raw_revisions, list) or not raw_revisions:
        raise CalibrationError("E_NO_CALIBRATION", "missing revisions")
    revisions: list[Revision] = []
    common_dist: Any | None = None
    common_dist_source: str | None = None
    for idx, r in enumerate(raw_revisions):
        if not isinstance(r, dict):
            raise CalibrationError("E_INVALID_CALIBRATION", f"revision[{idx}]")
        if "first_source_frame_id" not in r or "K_3x3_row_major" not in r:
            raise CalibrationError("E_INVALID_CALIBRATION", f"revision[{idx}]")
        fid = r["first_source_frame_id"]
        if isinstance(fid, bool) or not isinstance(fid, int):
            raise CalibrationError("E_INVALID_CALIBRATION", f"revision[{idx}].id")
        k_raw = r["K_3x3_row_major"]
        if (
            not isinstance(k_raw, list)
            or len(k_raw) != 9
            or not all(_is_finite_number(x) for x in k_raw)
        ):
            raise CalibrationError("E_INVALID_CALIBRATION", f"revision[{idx}].K")
        k_arr = np.asarray(k_raw, dtype=np.float32).reshape(3, 3)
        if float(k_arr[0, 0]) <= 0.0 or float(k_arr[1, 1]) <= 0.0:
            raise CalibrationError("E_INVALID_CALIBRATION", f"revision[{idx}].focal")
        if expected_size is not None and "saved_width" in r and "saved_height" in r:
            if (int(r["saved_width"]), int(r["saved_height"])) != expected_size:
                raise CalibrationError(
                    "E_CALIBRATION_RASTER_MISMATCH",
                    ((r["saved_width"], r["saved_height"]), expected_size),
                )
        rev_dist_block = r["distortion"] if "distortion" in r else default_dist_block
        rev_dist, rev_dist_source = _parse_distortion(rev_dist_block)
        if common_dist_source is None:
            common_dist, common_dist_source = rev_dist, rev_dist_source
        else:
            same = rev_dist_source == common_dist_source and (
                (rev_dist is None and common_dist is None)
                or (
                    rev_dist is not None
                    and common_dist is not None
                    and bool(np.array_equal(rev_dist, common_dist))
                )
            )
            if not same:
                raise CalibrationError(
                    "E_DISTORTION_CHANGED_ACROSS_REVISIONS",
                    (common_dist_source, rev_dist_source),
                )
        revisions.append(Revision(first_source_frame_id=fid, K=k_arr))
    revisions.sort(key=lambda rev: rev.first_source_frame_id)
    assert common_dist_source is not None
    return revisions, common_dist, common_dist_source


def load_calibration_from_frames_json(
    frames_meta: dict[str, Any],
) -> Calibration | None:
    """Reads in-MCAP Calibration.v1/v2 serialized into `frames.json["calibration"]` by
    `stateaction_processing.hand_metric_extract`. Returns `None` when absent."""
    if not isinstance(frames_meta, dict):
        raise CalibrationError("E_INVALID_CALIBRATION", "frames.json root")
    block = frames_meta.get("calibration")
    if block is None:
        return None
    if not isinstance(block, dict):
        raise CalibrationError("E_INVALID_CALIBRATION", "frames.json:calibration")
    expected_size: tuple[int, int] | None = None
    if "width" in frames_meta and "height" in frames_meta:
        expected_size = (int(frames_meta["width"]), int(frames_meta["height"]))
    revisions, dist, dist_source = _parse_revisions(
        block.get("revisions"), block.get("distortion"), expected_size=expected_size
    )
    return Calibration(
        revisions=revisions,
        source=str(block.get("source") or "unknown"),
        model=str(block.get("model") or "pinhole"),
        calibration_tier=str(block.get("calibration_tier") or "mcap_calibration_v1"),
        dist=dist,
        distortion_source=dist_source,
    )


def load_calibration(metadata_path: Path) -> Calibration:
    """Reads one recording's `metadata.json` (next to its `.mcap`) and returns its
    `saved_calibration` as a `Calibration`. Raises `CalibrationError("E_NO_CALIBRATION")` when
    `saved_calibration.state != "yes"` or the block is absent — the caller (the extract/run CLI)
    treats that as `no_calibration` for the whole recording (plan: "Calibration source none
    yields no_calibration; never guess a field of view"), never a crash.
    """
    data = json.loads(metadata_path.read_text())
    if not isinstance(data, dict):
        raise CalibrationError("E_INVALID_CALIBRATION", str(metadata_path))
    block = data.get("saved_calibration")
    if (
        not isinstance(block, dict)
        or block.get("state") != "yes"
        or not block.get("revisions")
    ):
        raise CalibrationError("E_NO_CALIBRATION", str(metadata_path))
    revisions, dist, dist_source = _parse_revisions(
        block.get("revisions"), block.get("distortion")
    )
    return Calibration(
        revisions=revisions,
        source=str(block.get("source") or "unknown"),
        model=str(block.get("model") or "pinhole"),
        calibration_tier=str(block.get("calibration_tier") or "legacy_metadata"),
        dist=dist,
        distortion_source=dist_source,
    )
