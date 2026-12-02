"""Option A adapter: ViDiHand2 `hand-metric.{npz,json}` -> `hand_pose@2` `HandObservation` stream (SA-169).

Bridges the py3.10 `stateaction-hand-metric` runner to `stateaction_processing.artifact_export`
so `hand_pose_vidihand2@1` emits the exact `hand_pose@2` inventory (`hand-presence.v2`,
`hand-observations.v1`, `frame-map.v1`, `arrays`, 3D+2D Rerun `.rrd`, `rgb`, `thumbnail`,
`handMetadata`) and stays 100% swappable with `hand_pose_cpu@1` (MediaPipe) in any recipe.
"""

from __future__ import annotations

import json
import os
import subprocess
import time
from pathlib import Path
from typing import Any

import numpy as np

from .h264_decode import DecodedFrame
from .hands import HandInferenceError, HandObservation, identity_of

# Bijection from ViDiHand2 `pins.JOINT_ORDER` (`mano_v1_wrist_fingers_then_5_fingertips`)
# to `hand-observations.v1` MediaPipe 21-joint order:
#   MediaPipe: wrist, thumb(4), index(4), middle(4), ring(4), pinky(4)
#   MANO+tips: 0=wrist, 1..3=index, 4..6=middle, 7..9=pinky, 10..12=ring, 13..15=thumb,
#              16=thumb_tip, 17=index_tip, 18=middle_tip, 19=ring_tip, 20=pinky_tip
MANO_TO_MEDIAPIPE_INDEX: tuple[int, ...] = (
    0,
    13,
    14,
    15,
    16,
    1,
    2,
    3,
    17,
    4,
    5,
    6,
    18,
    10,
    11,
    12,
    19,
    7,
    8,
    9,
    20,
)

VIDIHAND2_SEMANTICS: dict[str, Any] = {
    "image_landmarks_px": "3D camera-frame ViDiHand2 joints projected through pinhole K to decoded raster pixels",
    "model_relative_landmarks_m": "ViDiHand2 camera-frame 3D joints in metres (reindexed to MediaPipe 21-joint order)",
    "hand_axis": "slot 0 = Left, slot 1 = Right (ViDiHand2 fixed left/right slots)",
    "landmark_mask": "joint pixel and 3D coordinates both finite with positive camera depth",
    "handedness_score": "ViDiHand2 per-hand presence score, NOT per-joint confidence",
    "joint_confidence": "unsupported",
    "joint_visibility": "unsupported",
    "handedness_label": "ViDiHand2 Left/Right slot label",
    "metric_accuracy_validated": False,
}


def project_joints_to_px(joints3d_m: Any, K: Any) -> Any:
    """Project `[2, 21, 3]` camera-frame 3D joints (metres) through `3x3` pinhole `K` to
    `[2, 21, 2]` pixel coordinates. Non-finite points or `Z <= 0` become `NaN`."""
    pts = np.asarray(joints3d_m, dtype=np.float64)
    k = np.asarray(K, dtype=np.float64)
    out = np.full(pts.shape[:-1] + (2,), np.nan, dtype=np.float32)
    z = pts[..., 2]
    valid = np.isfinite(pts).all(axis=-1) & (z > 1e-6)
    if not valid.any():
        return out
    fx, fy, cx, cy = k[0, 0], k[1, 1], k[0, 2], k[1, 2]
    u = np.where(valid, fx * (pts[..., 0] / np.where(valid, z, 1.0)) + cx, np.nan)
    v = np.where(valid, fy * (pts[..., 1] / np.where(valid, z, 1.0)) + cy, np.nan)
    out[..., 0] = u.astype(np.float32)
    out[..., 1] = v.astype(np.float32)
    return out


def _k_lookup_from_provenance(
    provenance: dict[str, Any],
) -> tuple[list[int], list[Any]] | None:
    inp = provenance.get("input_intrinsics")
    if not isinstance(inp, dict):
        return None
    revs = inp.get("revisions")
    if not isinstance(revs, list) or not revs:
        return None
    ordered = sorted(revs, key=lambda r: int(r["first_source_frame_id"]))
    starts = [int(r["first_source_frame_id"]) for r in ordered]
    mats = [np.asarray(r["K_3x3"], dtype=np.float64).reshape(3, 3) for r in ordered]
    return starts, mats


class Vidihand2HandInferencer:
    """Context-managed `HandInferencer`-compatible adapter backed by `hand-metric.{npz,json}`."""

    def __init__(self, npz_path: Path, json_path: Path) -> None:
        self._npz_path = npz_path
        self._json_path = json_path
        self._provenance = json.loads(json_path.read_text())
        with np.load(npz_path, allow_pickle=False) as data:
            frame_ids = np.asarray(data["frame_ids"], dtype=np.int64)
            self._row_by_id = {int(fid): idx for idx, fid in enumerate(frame_ids)}
            self._status = np.asarray(data["status"]).copy()
            self._joints3d = np.asarray(data["joints3d"], dtype=np.float32).copy()
            self._presence = np.asarray(data["presence"], dtype=np.float32).copy()
            self._verts3d = (
                np.asarray(data["verts3d"], dtype=np.float32).copy()
                if "verts3d" in data.files
                else None
            )
            self._faces = (
                np.asarray(data["faces"], dtype=np.uint16).copy()
                if "faces" in data.files
                else None
            )
        self._k_table = _k_lookup_from_provenance(self._provenance)
        self._index_arr: Any = np.asarray(MANO_TO_MEDIAPIPE_INDEX, dtype=np.int64)
        self.frames_inferred = 0

    def __enter__(self) -> Vidihand2HandInferencer:
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def _k_for(self, source_frame_id: int) -> Any | None:
        if self._k_table is None:
            return None
        starts, mats = self._k_table
        idx = int(np.searchsorted(starts, source_frame_id, side="right")) - 1
        if idx < 0:
            idx = 0
        return mats[idx]

    def infer(self, frame: DecodedFrame) -> HandObservation:
        t0 = time.perf_counter()
        ident = identity_of(frame)
        fid = int(ident.source_frame_id)
        row = self._row_by_id.get(fid)
        if row is None:
            raise HandInferenceError("E_VIDIHAND2_FRAME_MISSING", fid)

        K = self._k_for(fid)
        joints_mano = self._joints3d[row]  # [2, 21, 3]
        joints_mp = joints_mano[:, self._index_arr, :].astype(np.float32, copy=True)
        px = (
            project_joints_to_px(joints_mp, K)
            if K is not None
            else np.full((2, 21, 2), np.nan, dtype=np.float32)
        )

        mask: Any = np.zeros((2, 21), dtype=bool)
        present: Any = np.zeros((2,), dtype=bool)
        failed: Any = np.zeros((2,), dtype=bool)
        labels = ["", ""]
        scores: Any = np.full((2,), np.nan, dtype=np.float32)
        slot_names = ("left", "right")

        for h in (0, 1):
            st = str(self._status[row, h])
            if st == "ok" and K is not None:
                m = np.isfinite(joints_mp[h]).all(axis=-1) & np.isfinite(px[h]).all(
                    axis=-1
                )
                if m.any():
                    mask[h] = m
                    present[h] = True
                    labels[h] = slot_names[h]
                    sc = float(self._presence[row, h])
                    scores[h] = (
                        float(np.clip(sc, 0.0, 1.0)) if np.isfinite(sc) else np.nan
                    )
                    joints_mp[h, ~m] = np.nan
                    px[h, ~m] = np.nan
                    continue
                failed[h] = True
            elif st != "absent":
                # failed / not_run / no_calibration -> truthful failed lane, never no_hand
                failed[h] = True
            joints_mp[h] = np.nan
            px[h] = np.nan

        self.frames_inferred += 1
        mesh_verts = (
            self._verts3d[row].copy()
            if self._verts3d is not None and self._faces is not None
            else None
        )
        return HandObservation(
            identity=ident,
            transform=frame.transform,
            image_landmarks_px=px,
            model_relative_landmarks_m=joints_mp,
            landmark_mask=mask,
            hand_present=present,
            handedness_label=(labels[0], labels[1]),
            handedness_score=scores,
            inference_ms=(time.perf_counter() - t0) * 1000.0,
            metric_accuracy_validated=False,
            hand_failed=failed,
            mesh_vertices_m=mesh_verts,
            mesh_faces=self._faces if mesh_verts is not None else None,
            camera_K=K.astype(np.float32) if K is not None else None,
            semantics=dict(VIDIHAND2_SEMANTICS),
        )


def run_vidihand2_subprocess(
    extract_dir: Path,
    out_dir: Path,
    *,
    timeout_s: int = 7200,
    env: dict[str, str] | None = None,
) -> tuple[Path, Path]:
    """Invoke the py3.10 `stateaction-hand-metric` CLI in a child process (dual-venv bridge)."""
    src_env = os.environ if env is None else env
    py_bin = src_env.get("STATEACTION_HAND_METRIC_PYTHON", "").strip()
    if not py_bin:
        raise HandInferenceError(
            "E_VIDIHAND2_RUNNER_UNCONFIGURED",
            "set STATEACTION_HAND_METRIC_PYTHON to the py3.10 stateaction-hand-metric interpreter",
        )
    cmd = [
        py_bin,
        "-m",
        "stateaction_hand_metric",
        str(extract_dir),
        "none",
        str(out_dir),
    ]
    da3_dir = src_env.get("STATEACTION_DA3_DIR", "").strip()
    da3_sha = src_env.get("STATEACTION_DA3_SHA256", "").strip()
    if da3_dir and da3_sha:
        cmd.extend(
            ["--allow-da3-fallback", "--da3-dir", da3_dir, "--da3-sha256", da3_sha]
        )
    proc = subprocess.run(
        cmd,
        check=False,
        capture_output=True,
        text=True,
        timeout=timeout_s,
        env={**src_env, "HF_HUB_OFFLINE": "1", "PYTHONNOUSERSITE": "1"},
    )
    if proc.returncode != 0:
        raise HandInferenceError(
            "E_VIDIHAND2_SUBPROCESS_FAILED",
            f"rc={proc.returncode}: {proc.stderr[-500:]}",
        )
    npz_path = out_dir / "hand-metric.npz"
    json_path = out_dir / "hand-metric.json"
    if not npz_path.is_file() or not json_path.is_file():
        raise HandInferenceError("E_VIDIHAND2_OUTPUT_MISSING", str(out_dir))
    return npz_path, json_path
