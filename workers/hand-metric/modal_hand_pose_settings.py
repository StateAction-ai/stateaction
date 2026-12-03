"""Stdlib-only Modal function settings for `hand_pose_vidihand2@1` (SA-169).

Kept free of `modal` imports so CI can unit-test every scheduling, GPU, memory, and safety
invariant offline without deploying anything.
"""

from __future__ import annotations

import os

APP_NAME = os.environ.get("VIDIHAND2_STAGE_APP_NAME", "stateaction-hand-pose-vidihand2")
MODELS_VOLUME = "stateaction-models"
GPU = "H100"
MODULE_REF = "hand_pose_vidihand2@1"
DEFAULT_BUDGET_S = 7200
WRAPPER_MARGIN_S = 120
CPU, MEMORY_MIB, EPHEMERAL_DISK_MIB = 8, 32768, 524288


def budget_s(env: dict[str, str] | None = None) -> int:
    source = os.environ if env is None else env
    raw = source.get("VIDIHAND2_BUDGET_S")
    value = int(raw) if raw else DEFAULT_BUDGET_S
    if not 600 <= value <= 7200:
        raise ValueError("VIDIHAND2_BUDGET_S out of range")
    return value


def function_options(env: dict[str, str] | None = None) -> dict[str, object]:
    """Exact keyword arguments for `@app.function` (image and read-only volume added by caller)."""
    return {
        "gpu": GPU,
        "retries": 0,
        "max_containers": 1,
        "min_containers": 0,
        "single_use_containers": True,
        "restrict_modal_access": True,
        "secrets": [],
        "timeout": budget_s(env),
        "cpu": (CPU, CPU),
        "memory": (MEMORY_MIB, MEMORY_MIB),
        "ephemeral_disk": EPHEMERAL_DISK_MIB,
    }
