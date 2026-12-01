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
from .calibration import CalibrationError, load_calibration
from .geometry import model_canvas
from .runner import RunConfig, run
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


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=main.__doc__)
    p.add_argument(
        "extract_dir", type=Path, help="dir holding frames.raw + frames.json"
    )
    p.add_argument("metadata_json", type=Path)
    p.add_argument("out_dir", type=Path)
    p.add_argument("--presence-threshold", type=float, default=0.5)
    p.add_argument("--chunk-size", type=int, default=900)
    p.add_argument("--overlap", type=int, default=84)
    p.add_argument("--max-repeat-gap", type=int, default=3)
    p.add_argument("--resize", type=int, default=480)
    a = p.parse_args(argv)

    meta = json.loads((a.extract_dir / "frames.json").read_text())
    frame_ids: list[int] = meta["source_frame_ids"]
    timestamps_ns: list[int] = meta["timestamps_ns"]
    width, height = meta["width"], meta["height"]
    config = RunConfig(
        presence_threshold=a.presence_threshold,
        chunk_size=a.chunk_size,
        overlap=a.overlap,
        max_repeat_gap=a.max_repeat_gap,
        resize=a.resize,
        mode="autoregressive",
        decode="clip",
    )
    canvas = model_canvas(width, height, config.resize)

    try:
        calib = load_calibration(a.metadata_json)
    except CalibrationError as e:
        if e.code != "E_NO_CALIBRATION":
            raise
        # Plan criterion: "Calibration source none yields no_calibration; never guess a field
        # of view" — `run(K=None)` already implements this, but until this `except` existed
        # this CLI never reached it: the exception simply propagated and nothing was written
        # at all for an uncalibrated recording (plan review finding).
        # `run()`'s K=None path never consumes `frames` or `model` (it returns a fixed-shape,
        # all-no_calibration result from `n = len(frame_ids)` alone) — nothing to read or
        # construct here.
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
            input_intrinsics={"source": None, "reason": e.code},
            new_intrinsics={},
            distortion_source="none",
            gpu_name="none",
            library_versions=_library_versions(),
        )
        npz_path, json_path = write_output(
            a.out_dir, arrays=_result_arrays(result), provenance=prov
        )
        print(
            json.dumps(
                {"npz": str(npz_path), "json": str(json_path), **prov},
                indent=2,
                default=str,
            )
        )
        return 0

    K = calib.K_for(frame_ids)

    from .vidihand2_adapter import Vidihand2Model  # noqa: PLC0415 - heavy, GPU-only import

    model = Vidihand2Model()

    frames = _frame_generator(
        a.extract_dir / "frames.raw", width, height, len(frame_ids)
    )
    import resource

    import torch

    torch.cuda.reset_peak_memory_stats()
    t0 = time.time()
    result = run(frame_ids, timestamps_ns, frames, K, None, None, model, config)
    elapsed_s = time.time() - t0
    peak_vram_mb = torch.cuda.max_memory_allocated() / 1024**2
    peak_rss_gib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024 / 1024

    # The actual K used, not just its textual source/model: every revision ViDiHand2 was given,
    # and the equivalent resized (dist=None -> plain scale) K any of them maps to on `canvas` —
    # a prior version of this provenance recorded the original raster as `canvas` and omitted
    # both (plan review finding: "cannot reproduce the geometry used for the output").
    scale_x, scale_y = canvas[0] / width, canvas[1] / height

    def _scaled_k(k: Any) -> Any:
        scaled = np.asarray(k, dtype=np.float64).copy()
        scaled[0] *= scale_x
        scaled[1] *= scale_y
        return scaled.tolist()

    revisions = [
        {
            "first_source_frame_id": r.first_source_frame_id,
            "K_3x3": np.asarray(r.K, dtype=np.float64).tolist(),
        }
        for r in calib.revisions
    ]
    prov = provenance_mod.build_provenance(
        mode=config.mode,
        decode=config.decode,
        canvas=canvas,
        chunk_size=config.chunk_size,
        overlap=config.overlap,
        max_repeat_gap=config.max_repeat_gap,
        input_intrinsics={
            "source": calib.source,
            "model": calib.model,
            "revisions": revisions,
        },
        new_intrinsics={
            "note": "dist=None (ARCore): plain scale from the original raster to `canvas`",
            "revisions": [
                {
                    "first_source_frame_id": r.first_source_frame_id,
                    "K_3x3": _scaled_k(r.K),
                }
                for r in calib.revisions
            ],
        },
        distortion_source="not_exposed_by_arcore",
        gpu_name=model.gpu_name,
        library_versions=_library_versions(),
        extra={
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
        a.out_dir, arrays=_result_arrays(result), provenance=prov
    )
    print(
        json.dumps(
            {"npz": str(npz_path), "json": str(json_path), **prov},
            indent=2,
            default=str,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
