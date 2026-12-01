"""Provenance dict builder for hand-metric output (SA-167, plan criterion 4: "record model
name/revision, weights hash, prompt [n/a here], decoding parameters and GPU type with every
segment and caption" — the hand-pose analogue of that record)."""

from __future__ import annotations

from typing import Any

from . import pins

SCHEMA = "stateaction.hand_metric_provenance.v1"


def build_provenance(
    *,
    mode: str,
    decode: str,
    canvas: tuple[int, int],
    chunk_size: int,
    overlap: int,
    max_repeat_gap: int,
    input_intrinsics: dict[str, Any],
    new_intrinsics: dict[str, Any],
    distortion_source: str,
    gpu_name: str,
    library_versions: dict[str, str],
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Builds the full provenance dict: model name/commit/weight revision+sha256 and MANO sha256
    (pulled from `pins.py`, never re-typed here), plus every field in this function's signature.
    Also always sets `"metric_accuracy_validated": False` (plan criterion 3 — this is a fixed,
    never-True-in-this-ticket flag, not a measured value) and a schema string
    `"stateaction.hand_metric_provenance.v1"`.

    `extra`, if given, is merged on top without letting it override any of the fixed/required
    keys above — raises `ValueError` listing which key(s) collided.
    """
    result: dict[str, Any] = {
        "schema": SCHEMA,
        "model": {
            "repo": pins.VIDIHAND2_REPO,
            "revision": pins.VIDIHAND2_REV,
            "weights_repo": pins.VIDIHAND2_WEIGHTS_REPO,
            "weights_revision": pins.VIDIHAND2_WEIGHTS_REV,
            "vdm_sha256": pins.VDM_SHA256,
            "projector_sha256": pins.PROJECTOR_SHA256,
        },
        "mano_right_sha256": pins.MANO_RIGHT_SHA256,
        "joint_order_name": pins.JOINT_ORDER_NAME,
        "joint_order": list(pins.JOINT_ORDER),
        "mode": mode,
        "decode": decode,
        "canvas": list(canvas),
        "chunk_size": chunk_size,
        "overlap": overlap,
        "max_repeat_gap": max_repeat_gap,
        "input_intrinsics": input_intrinsics,
        "new_intrinsics": new_intrinsics,
        "distortion_source": distortion_source,
        "gpu_name": gpu_name,
        "library_versions": library_versions,
        "metric_accuracy_validated": False,
    }
    if extra:
        colliding = sorted(set(extra) & set(result))
        if colliding:
            raise ValueError(
                f"extra provenance fields collide with reserved keys: {colliding}"
            )
        result.update(extra)
    return result
