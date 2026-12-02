"""`python -m stateaction_hand_metric SOURCE_MCAP METADATA_JSON OUT_DIR` (SA-167).

Ties the whole ticket together for a real hardware run: reads a `workers/processing`-extracted
frame stream (`frames.raw` + `frames.json`, from `stateaction_processing.hand_metric_extract` —
a separate step, run in that project's own py3.12 venv, because ViDiHand2 needs py3.10; see
`vidihand2_adapter.py`'s module docstring), reads calibration from the recording's own
`metadata.json` (`calibration.py`), runs the real `Vidihand2Model`, and writes
`hand-metric.npz`/`hand-metric.json` via `writer.write_output`.

`frames.raw` is read one frame at a time (`_frame_generator`), never loaded whole: this is what
keeps `runner.run()`'s memory bound independent of recording length in a real run, not just in
`tests/test_two_hour_memory.py`'s synthetic one.
"""

from __future__ import annotations

import argparse
import json
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import numpy as np

from . import provenance as provenance_mod
from .calibration import (
    Calibration,
    CalibrationError,
    load_calibration,
    load_calibration_from_frames_json,
)
from .geometry import model_canvas
from .model_iface import CameraEstimator, HandModel
from .runner import RunConfig, _segment_fps, run
from .writer import write_output

FRAME_BYTES_PER_PIXEL = 3


def _frame_generator(raw_path: Path, width: int, height: int, n: int) -> Iterator[Any]:
    frame_bytes = width * height * FRAME_BYTES_PER_PIXEL
    with raw_path.open("rb") as f:
        for _ in range(n):
            chunk = f.read(frame_bytes)
            if len(chunk) != frame_bytes:
                raise ValueError(
                    f"frames.raw truncated: expected {frame_bytes} bytes, got {len(chunk)}"
                )
            yield np.frombuffer(chunk, dtype=np.uint8).reshape(height, width, 3)


def _result_arrays(result: Any) -> dict[str, Any]:
    return {
        "frame_ids": np.asarray(result.frame_ids, dtype=np.int64),
        "timestamps_ns": np.asarray(result.timestamps_ns, dtype=np.int64),
        # NOT .astype(str): HandStatus mixes in str, so a plain str() resolves to Enum's own
        # "HandStatus.OK"-style __str__, and numpy's .astype(str) on that object array further
        # truncates it (confirmed: both are wrong, verified empirically). `.value` is each
        # member's plain string ("ok", "absent", ...).
        "status": np.vectorize(lambda s: s.value, otypes=[str])(result.status),
        "joints3d": result.joints3d,
        "presence": result.presence,
        **(
            {
                "wrist_rotation": result.wrist_rotation,
                "wrist_rotation_residual": result.wrist_rotation_residual,
            }
            if result.wrist_rotation is not None
            else {}
        ),
        **(
            {"verts3d": result.verts3d, "faces": result.faces}
            if result.verts3d is not None and result.faces is not None
            else {}
        ),
    }


def _library_versions() -> dict[str, str]:
    from importlib.metadata import PackageNotFoundError, version

    versions: dict[str, str] = {}
    for dist_name in (
        "torch",
        "numpy",
        "scipy",
        "smplx",
        "safetensors",
        "opencv-python-headless",
        "huggingface-hub",
    ):
        try:
            versions[dist_name] = version(dist_name)
        except PackageNotFoundError:
            pass
    return versions


def _sample_frames_for_da3(
    raw_path: Path, width: int, height: int, n: int, max_samples: int = 32
) -> tuple[Any, Any]:
    """Read at most `max_samples` evenly spaced frames from `frames.raw` without loading the
    whole recording into memory."""
    if n <= 0:
        return np.empty((0, height, width, 3), dtype=np.uint8), np.empty(
            (0,), dtype=np.int64
        )
    indices = np.unique(
        np.linspace(0, n - 1, min(max_samples, n)).round().astype(np.int64)
    )
    frame_bytes = width * height * FRAME_BYTES_PER_PIXEL
    sampled = np.empty((len(indices), height, width, 3), dtype=np.uint8)
    with raw_path.open("rb") as f:
        for slot, idx in enumerate(indices):
            f.seek(int(idx) * frame_bytes)
            chunk = f.read(frame_bytes)
            if len(chunk) != frame_bytes:
                raise ValueError(
                    f"frames.raw truncated at frame {idx}: expected {frame_bytes} bytes, got {len(chunk)}"
                )
            sampled[slot] = np.frombuffer(chunk, dtype=np.uint8).reshape(
                height, width, 3
            )
    return sampled, indices


def _interpolate_K(sampled_K: Any, indices: Any, n: int) -> Any:
    """Linearly interpolate sampled pinhole K [S, 3, 3] across all `n` frames."""
    k = np.asarray(sampled_K, dtype=np.float64)
    if len(k) == 1:
        return np.repeat(k.astype(np.float32), n, axis=0)
    xs = np.arange(n, dtype=np.float64)
    out = np.zeros((n, 3, 3), dtype=np.float32)
    out[:, 0, 0] = np.interp(xs, indices, k[:, 0, 0])
    out[:, 1, 1] = np.interp(xs, indices, k[:, 1, 1])
    out[:, 0, 2] = np.interp(xs, indices, k[:, 0, 2])
    out[:, 1, 2] = np.interp(xs, indices, k[:, 1, 2])
    out[:, 2, 2] = 1.0
    return out


def _resolve_calibration(
    frames_meta: dict[str, Any], metadata_json: Path | None
) -> Calibration | None:
    """Tier 1/2: prefer in-MCAP Calibration.v2/v1 from `frames.json`, then legacy `metadata.json`."""
    try:
        calib = load_calibration_from_frames_json(frames_meta)
    except CalibrationError as e:
        if e.code != "E_NO_CALIBRATION":
            raise
        calib = None
    if calib is not None:
        return calib
    if metadata_json is None or str(metadata_json) == "none":
        return None
    try:
        return load_calibration(metadata_json)
    except CalibrationError as e:
        if e.code == "E_NO_CALIBRATION":
            return None
        raise


def execute_extract_dir(
    *,
    extract_dir: Path,
    metadata_json: Path | None,
    out_dir: Path,
    config: RunConfig,
    allow_da3_fallback: bool = False,
    da3_dir: Path | None = None,
    da3_sha256: str = "",
    model: HandModel | None = None,
    camera_estimator: CameraEstimator | None = None,
    gpu_name_override: str | None = None,
) -> dict[str, Any]:
    """Core CLI execution path (separated for deterministic CPU unit testing)."""
    meta = json.loads((extract_dir / "frames.json").read_text())
    frame_ids: list[int] = meta["source_frame_ids"]
    timestamps_ns: list[int] = meta["timestamps_ns"]
    width, height = meta["width"], meta["height"]
    canvas = model_canvas(width, height, config.resize)

    calib = _resolve_calibration(meta, metadata_json)

    if calib is None and not allow_da3_fallback:
        result = run(
            frame_ids,
            timestamps_ns,
            iter(()),
            None,
            None,
            None,
            None,  # type: ignore[arg-type]
            config,
        )
        prov = provenance_mod.build_provenance(
            mode=config.mode,
            decode=config.decode,
            canvas=canvas,
            chunk_size=config.chunk_size,
            overlap=config.overlap,
            max_repeat_gap=config.max_repeat_gap,
            input_intrinsics={"source": None, "reason": "E_NO_CALIBRATION"},
            new_intrinsics={},
            distortion_source="none",
            gpu_name="none",
            library_versions=_library_versions(),
            extra={"calibration_tier": "none"},
        )
        npz_path, json_path = write_output(
            out_dir, arrays=_result_arrays(result), provenance=prov
        )
        return {"npz": str(npz_path), "json": str(json_path), **prov}

    scale_x, scale_y = canvas[0] / width, canvas[1] / height

    def _new_k_for_canvas(k: Any, d: Any | None) -> Any:
        if d is not None:
            import cv2  # noqa: PLC0415

            new_k, _ = cv2.getOptimalNewCameraMatrix(
                np.asarray(k, dtype=np.float32),
                np.asarray(d, dtype=np.float32),
                (width, height),
                0.0,
                canvas,
            )
            return np.asarray(new_k, dtype=np.float64).tolist()
        scaled = np.asarray(k, dtype=np.float64).copy()
        scaled[0] *= scale_x
        scaled[1] *= scale_y
        return scaled.tolist()

    da3_provenance: dict[str, Any] = {}
    if calib is None:
        # Tier 3: DA3 fallback (must fail closed on missing/mismatched weights BEFORE decode).
        estimator: CameraEstimator
        if camera_estimator is not None:
            estimator = camera_estimator
        else:
            from .vidihand2_adapter import Da3CameraEstimator  # noqa: PLC0415

            estimator = Da3CameraEstimator(da3_dir=da3_dir, expected_sha256=da3_sha256)
        if hasattr(estimator, "repo") and hasattr(estimator, "expected_sha256"):
            da3_provenance = {
                "da3_repo": str(getattr(estimator, "repo")),
                "da3_sha256": str(getattr(estimator, "expected_sha256")),
            }
        dist: Any | None = None
        calibration_tier = "estimated_da3"
        distortion_source = "none_estimated_da3"
        if not frame_ids:
            K = np.empty((0, 3, 3), dtype=np.float32)
            sampled_revs: list[dict[str, Any]] = []
            scaled_revs: list[dict[str, Any]] = []
        else:
            sampled_frames, sample_indices = _sample_frames_for_da3(
                extract_dir / "frames.raw", width, height, len(frame_ids)
            )
            fps_est = _segment_fps(frame_ids, timestamps_ns, 0, len(frame_ids))
            sampled_K = estimator.estimate_K(sampled_frames, fps_est)
            K = _interpolate_K(sampled_K, sample_indices, len(frame_ids))
            sampled_revs = [
                {
                    "first_source_frame_id": frame_ids[int(idx)],
                    "K_3x3": np.asarray(sampled_K[i], dtype=np.float64).tolist(),
                }
                for i, idx in enumerate(sample_indices)
            ]
            scaled_revs = [
                {
                    "first_source_frame_id": frame_ids[int(idx)],
                    "K_3x3": _new_k_for_canvas(sampled_K[i], None),
                }
                for i, idx in enumerate(sample_indices)
            ]
        input_intrinsics: dict[str, Any] = {
            "source": "estimated_da3",
            "model": "pinhole",
            "calibration_tier": calibration_tier,
            "revisions": sampled_revs,
            **da3_provenance,
        }
        new_intrinsics: dict[str, Any] = {
            "note": "estimated_da3 (dist=None): plain scale to `canvas`",
            "revisions": scaled_revs,
        }
    else:
        K = calib.K_for(frame_ids)
        dist = calib.dist
        calibration_tier = calib.calibration_tier
        distortion_source = calib.distortion_source
        revisions = [
            {
                "first_source_frame_id": r.first_source_frame_id,
                "K_3x3": np.asarray(r.K, dtype=np.float64).tolist(),
            }
            for r in calib.revisions
        ]
        input_intrinsics = {
            "source": calib.source,
            "model": calib.model,
            "calibration_tier": calibration_tier,
            "revisions": revisions,
        }
        new_intrinsics = {
            "note": (
                "dist!=None: getOptimalNewCameraMatrix(alpha=0.0) on `canvas`"
                if dist is not None
                else "dist=None: plain scale from the original raster to `canvas`"
            ),
            "revisions": [
                {
                    "first_source_frame_id": r.first_source_frame_id,
                    "K_3x3": _new_k_for_canvas(r.K, dist),
                }
                for r in calib.revisions
            ],
        }

    if model is None:
        from .vidihand2_adapter import Vidihand2Model  # noqa: PLC0415

        model = Vidihand2Model()

    frames = _frame_generator(extract_dir / "frames.raw", width, height, len(frame_ids))
    import resource

    peak_vram_mb: float | None = None
    try:
        import torch  # noqa: PLC0415

        if torch.cuda.is_available():
            torch.cuda.reset_peak_memory_stats()
    except ImportError:
        torch = None

    t0 = time.time()
    result = run(frame_ids, timestamps_ns, frames, K, dist, None, model, config)
    elapsed_s = time.time() - t0
    if torch is not None and torch.cuda.is_available():
        peak_vram_mb = torch.cuda.max_memory_allocated() / 1024**2
    peak_rss_gib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024 / 1024

    gpu_name = (
        gpu_name_override
        if gpu_name_override is not None
        else str(getattr(model, "gpu_name", "cpu_or_fake"))
    )
    prov = provenance_mod.build_provenance(
        mode=config.mode,
        decode=config.decode,
        canvas=canvas,
        chunk_size=config.chunk_size,
        overlap=config.overlap,
        max_repeat_gap=config.max_repeat_gap,
        input_intrinsics=input_intrinsics,
        new_intrinsics=new_intrinsics,
        distortion_source=distortion_source,
        gpu_name=gpu_name,
        library_versions=_library_versions(),
        extra={
            "calibration_tier": calibration_tier,
            "chunk_failure_count": result.chunk_failure_count,
            "repeated_frame_count": len(result.repeated_frame_ids),
            "flagged_neighbor_count": len(result.flagged_neighbor_ids),
            "elapsed_s": elapsed_s,
            "frames_per_second": len(frame_ids) / elapsed_s if elapsed_s > 0 else None,
            "peak_vram_mb": peak_vram_mb,
            "peak_host_rss_gib": peak_rss_gib,
            "hand_shape_per_chunk": [
                s.tolist() for s in (result.hand_shape_per_chunk or [])
            ],
        },
    )
    npz_path, json_path = write_output(
        out_dir, arrays=_result_arrays(result), provenance=prov
    )
    return {"npz": str(npz_path), "json": str(json_path), **prov}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=main.__doc__)
    p.add_argument(
        "extract_dir", type=Path, help="dir holding frames.raw + frames.json"
    )
    p.add_argument(
        "metadata_json",
        type=Path,
        help="legacy metadata.json path, or 'none' when using MCAP calibration / DA3 fallback",
    )
    p.add_argument("out_dir", type=Path)
    p.add_argument("--presence-threshold", type=float, default=0.5)
    p.add_argument("--chunk-size", type=int, default=900)
    p.add_argument("--overlap", type=int, default=84)
    p.add_argument("--max-repeat-gap", type=int, default=3)
    p.add_argument("--resize", type=int, default=480)
    p.add_argument(
        "--allow-da3-fallback",
        action="store_true",
        help="enable offline hash-verified Depth Anything 3 K estimation when no calibration is present",
    )
    p.add_argument("--da3-dir", type=Path, default=None)
    p.add_argument("--da3-sha256", type=str, default="")
    a = p.parse_args(argv)

    config = RunConfig(
        presence_threshold=a.presence_threshold,
        chunk_size=a.chunk_size,
        overlap=a.overlap,
        max_repeat_gap=a.max_repeat_gap,
        resize=a.resize,
        mode="autoregressive",
        decode="clip",
    )
    out = execute_extract_dir(
        extract_dir=a.extract_dir,
        metadata_json=a.metadata_json,
        out_dir=a.out_dir,
        config=config,
        allow_da3_fallback=a.allow_da3_fallback,
        da3_dir=a.da3_dir,
        da3_sha256=a.da3_sha256,
    )
    print(json.dumps(out, indent=2, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
