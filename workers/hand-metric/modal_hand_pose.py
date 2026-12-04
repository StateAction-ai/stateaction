"""Modal H100 GPU worker entrypoint for `hand_pose_vidihand2@1` (SA-169).

Dual-venv image in one container:
- Python 3.12 (`stateaction-processing` + `stateaction-contracts` + `rerun-sdk`): decodes MCAP
  via `FrameStream`, invokes the py3.10 `stateaction-hand-metric` CLI as a local subprocess,
  and packages the Option A `hand_pose@2` inventory (`hand-presence.v2`, 2D-projected
  `hand-observations.v1`, 3D+2D Rerun `.rrd`, `frame_map`, `arrays`, `rgb`, `thumbnail`).
- Python 3.10 (`/opt/hand-metric-venv`): runs ViDiHand2 (`torch==2.7.0+cu128`, `smplx`,
  `chumpy`) + optional offline Depth Anything 3 Tier-3 K fallback with `HF_HUB_OFFLINE=1`
  and sha256 verification against the read-only `stateaction-models` Volume.

Never deployed in CI; deployed only with explicit operator authorization.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

import modal

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1] if len(HERE.parents) > 1 else HERE
sys.path.insert(0, str(HERE))
import modal_hand_pose_settings as settings  # noqa: E402

APP_NAME = settings.APP_NAME
app = modal.App(APP_NAME)
models = modal.Volume.from_name(settings.MODELS_VOLUME, version=2)

VIDIHAND2_REPO = "https://github.com/NTUYWANG103/ViDiHand"
VIDIHAND2_REV = "23cf80c"
VIDIHAND2_SRC = "/opt/vidihand2-src"
DA3_REPO = "https://github.com/ByteDance-Seed/Depth-Anything-3"
DA3_REV = "3d835ec1a5802d64a8b8b15f817a1ab54809bfe4"
DA3_SRC = "/opt/da3-src"
HAND_METRIC_VENV = "/opt/hand-metric-venv"
APP_ROOT = "/app"
_ignore = ["**/__pycache__", "**/tests/**", "**/.venv*/**"]

ENV = {
    "HF_HUB_OFFLINE": "1",
    "PYTHONUNBUFFERED": "1",
    "PYTHONNOUSERSITE": "1",
    "STATEACTION_CAPTURE_CONTRACT_DIR": f"{APP_ROOT}/packages/contracts/capture",
    "STATEACTION_HAND_METRIC_PYTHON": f"{HAND_METRIC_VENV}/bin/python",
    "STATEACTION_VIDIHAND2_ROOT": VIDIHAND2_SRC,
    "STATEACTION_MANO_PATH": "/models/vidihand2/mano/MANO_RIGHT.pkl",
    "STATEACTION_DA3_DIR": os.environ.get(
        "STATEACTION_DA3_DIR", "/models/vidihand2/da3/DA3-GIANT-1.1"
    ),
    "STATEACTION_DA3_SHA256": os.environ.get("STATEACTION_DA3_SHA256", ""),
    "STATEACTION_CODE_REVISION": os.environ.get("STATEACTION_CODE_REVISION", ""),
    "STATEACTION_IMAGE_SPEC_SHA256": os.environ.get(
        "STATEACTION_IMAGE_SPEC_SHA256", ""
    ),
    "STATEACTION_GRAPH_PARAMS_SHA256": os.environ.get(
        "STATEACTION_GRAPH_PARAMS_SHA256", ""
    ),
    "PYTHONPATH": (
        f"/root:{APP_ROOT}/workers/hand-metric/src:"
        f"{APP_ROOT}/workers/processing/src:"
        f"{APP_ROOT}/packages/contracts/python/src"
    ),
}

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("git", "ca-certificates", "libglib2.0-0", "libgl1", "curl")
    .pip_install(
        "av==19.0.2",
        "Pillow==12.3.0",
        "jsonschema==4.26.0",
        "numpy==2.5.4",
        "rerun-sdk==0.41.0",
        "psutil==7.2.2",
    )
    .run_commands(
        "curl -LsSf https://astral.sh/uv/0.13.6/install.sh | sh",
        f"/root/.local/bin/uv venv --python 3.10 {HAND_METRIC_VENV}",
        (
            f"/root/.local/bin/uv pip install --python {HAND_METRIC_VENV}/bin/python "
            "--extra-index-url https://download.pytorch.org/whl/cu128 "
            "torch==2.7.0+cu128 torchvision==0.22.0+cu128 numpy==1.26.4 "
            "opencv-python-headless==4.10.0.84 scipy==1.12.0 smplx==0.1.28 "
            "safetensors==0.8.0 'PyYAML>=6,<7' Pillow==10.2.0 imageio==2.37.0 "
            "imageio-ffmpeg==0.6.0 'huggingface-hub[cli]==0.36.2' 'tqdm>=4.66,<5' "
            "einops==0.8.2 omegaconf==2.3.0 addict==2.4.0 trimesh==4.6.4 "
            "plyfile==1.1 pillow-heif==0.22.0 e3nn==0.5.6 moviepy==1.0.3 "
            "pycolmap==3.11.1 matplotlib==3.9.4 evo==1.31.1 scikit-learn==1.6.1 "
            "'setuptools<81' wheel pip"
        ),
        (
            f"/root/.local/bin/uv pip install --python {HAND_METRIC_VENV}/bin/python "
            "--no-build-isolation chumpy==0.70"
        ),
        f"git clone --quiet {VIDIHAND2_REPO} {VIDIHAND2_SRC}",
        f"git -C {VIDIHAND2_SRC} checkout --quiet {VIDIHAND2_REV}",
        f"rm -rf {VIDIHAND2_SRC}/.git",
        f"git clone --quiet {DA3_REPO} {DA3_SRC}",
        f"git -C {DA3_SRC} checkout --quiet {DA3_REV}",
        (
            f"/root/.local/bin/uv pip install --python {HAND_METRIC_VENV}/bin/python "
            f"--no-deps {DA3_SRC}"
        ),
        f"rm -rf {DA3_SRC}",
        (
            f"{HAND_METRIC_VENV}/bin/python -c "
            "'from depth_anything_3.api import DepthAnything3; assert DepthAnything3 is not None'"
        ),
    )
    .env(ENV)
    .add_local_python_source("modal_hand_pose_settings", copy=True)
    .add_local_dir(
        str(REPO / "workers/flora/flora_ext"),
        "/root/flora_ext",
        copy=True,
        ignore=_ignore,
    )
    .add_local_dir(
        str(REPO / "workers/hand-metric/src"),
        f"{APP_ROOT}/workers/hand-metric/src",
        copy=True,
        ignore=_ignore,
    )
    .add_local_dir(
        str(REPO / "workers/processing/src"),
        f"{APP_ROOT}/workers/processing/src",
        copy=True,
        ignore=_ignore,
    )
    .add_local_dir(
        str(REPO / "packages/contracts/python/src"),
        f"{APP_ROOT}/packages/contracts/python/src",
        copy=True,
        ignore=_ignore,
    )
    .add_local_dir(
        str(REPO / "packages/contracts/api"),
        f"{APP_ROOT}/packages/contracts/api",
        copy=True,
    )
    .add_local_dir(
        str(REPO / "packages/contracts/capture"),
        f"{APP_ROOT}/packages/contracts/capture",
        copy=True,
    )
    .add_local_dir(
        str(REPO / "packages/contracts/recipe"),
        f"{APP_ROOT}/packages/contracts/recipe",
        copy=True,
    )
    .add_local_dir(
        str(REPO / "modules"), f"{APP_ROOT}/modules", copy=True, ignore=_ignore
    )
)


def _options() -> dict[str, Any]:
    opts = dict(settings.function_options())
    return dict(image=image, volumes={"/models": models.read_only()}, **opts)


def _deadline() -> float:
    return float(settings.budget_s() - settings.WRAPPER_MARGIN_S)


@app.function(**_options())
def hand_pose_vidihand2(bootstrap_json: str) -> dict[str, Any]:
    """Run the `hand_pose_vidihand2@1` clip node in one single-use H100 container."""
    # Link read-only /models weights into writable VIDIHAND2_SRC/checkpoints/vidihand_v2
    # so checkpoint.resolve_checkpoints verifies hashes offline while writing converted MANO
    # to container ephemeral disk (/opt/vidihand2-src/checkpoints/mano/MANO_RIGHT.pkl).
    ckpt_dir = Path(VIDIHAND2_SRC) / "checkpoints" / "vidihand_v2"
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("vdm.safetensors", "projector.safetensors"):
        dst = ckpt_dir / fname
        if not dst.exists() and not dst.is_symlink():
            dst.symlink_to(Path("/models/vidihand2") / fname)

    from stateaction_processing.graph_container import run_graph_bootstrap

    return run_graph_bootstrap(
        bootstrap_json,
        modal.current_function_call_id(),
        module=settings.MODULE_REF,
        budget_seconds=_deadline(),
    )
