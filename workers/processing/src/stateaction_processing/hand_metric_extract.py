"""Decodes a sealed source MCAP into the hand-metric runner's cross-venv transfer artifact
(SA-167).

ViDiHand2 needs Python 3.10 (torch cu128); this project is pinned to 3.12 (mediapipe/rerun) —
the two cannot share one resolved environment, so this is the only SA-167 code that runs here.
It writes a plain, uncompressed, local-only artifact (never published, never committed) that the
`stateaction-hand-metric` process reads on the other side of that version boundary:

    summary = extract(open(path, "rb"), out_dir)   # out_dir/frames.raw + out_dir/frames.json

Each frame is decoded once by `FrameStream` and written immediately — never accumulated here —
so this scales to a long recording the same way `hand_stream.run_hand_inference` does. Success
is gated on `FrameStream.require_accepted()`, exactly like `hand_stream.py`.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

from .capture_stream import StreamLimits
from .frames import FrameStream
from .source_range import SourceRange


class ExtractError(RuntimeError):
    def __init__(self, code: str, detail: object = None):
        super().__init__(code if detail is None else f"{code}: {detail}")
        self.code = code
        self.detail = detail


@dataclass
class ExtractSummary:
    accepted: bool
    source_sha256: str
    source_bytes: int
    recording_id: str | None
    frames_written: int
    width: int
    height: int
    source_profile: str | None


RAW_NAME = "frames.raw"
JSON_NAME = "frames.json"


def _serialize_mcap_calibration(
    calibrations: list[dict[str, object]],
) -> dict[str, object] | None:
    """Normalize in-MCAP Calibration.v1/v2 records for `frames.json` (`None` when absent)."""
    if not calibrations:
        return None
    ordered = sorted(calibrations, key=lambda c: int(str(c["first_source_frame_id"])))
    first = ordered[0]
    has_tier = "calibration_tier" in first
    src = first.get("source")
    intrinsics_source = (
        str(src["intrinsics_source"])
        if isinstance(src, dict) and "intrinsics_source" in src
        else "unknown"
    )
    revisions: list[dict[str, object]] = []
    for c in ordered:
        revisions.append(
            {
                "first_source_frame_id": int(str(c["first_source_frame_id"])),
                "K_3x3_row_major": [float(x) for x in c["K"]],  # type: ignore[attr-defined]
                "saved_width": int(str(c["saved_width"])),
                "saved_height": int(str(c["saved_height"])),
                "distortion": c.get("distortion"),
            }
        )
    return {
        "schema": (
            "stateaction.capture.Calibration.v2"
            if has_tier
            else "stateaction.capture.Calibration.v1"
        ),
        "model": str(first.get("model", "pinhole")),
        "calibration_tier": (
            str(first["calibration_tier"]) if has_tier else "mcap_calibration_v1"
        ),
        "source": intrinsics_source,
        "distortion": first.get("distortion"),
        "revisions": revisions,
    }


def extract(
    raw: BinaryIO,
    out_dir: Path,
    *,
    limits: StreamLimits | None = None,
    source_profile: str | None = None,
    source_range: SourceRange | None = None,
) -> ExtractSummary:
    """Writes `out_dir/frames.raw` (every frame's RGB24 bytes, row-major, concatenated in frame
    order — not compressed: a short-lived transfer artifact, not an archive) and
    `out_dir/frames.json` (`source_frame_ids`, `timestamps_ns`, `width`, `height`, in the same
    order). Every frame must share one raster (raises `ExtractError("E_RASTER_CHANGED")`
    otherwise — the hand-metric side's `undistort_and_rescale` makes the same single-raster
    assumption for a run).
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    stream = FrameStream(
        raw, limits, source_profile=source_profile, source_range=source_range
    )
    frame_ids: list[int] = []
    timestamps_ns: list[int] = []
    width: int | None = None
    height: int | None = None
    raw_path = out_dir / RAW_NAME
    json_path = out_dir / JSON_NAME
    # Written to .tmp paths and only moved into place once the source has been accepted below
    # (the writer.write_output idiom): calling `extract()` again into an `out_dir` that already
    # holds a previously accepted result must never leave a mismatched pair behind — raw bytes
    # from a run that failed verification, paired with the PREVIOUS run's frames.json (plan
    # criterion 1: the two files describe the same accepted source, or neither is replaced).
    raw_tmp = out_dir / (RAW_NAME + ".tmp")
    try:
        with raw_tmp.open("wb") as f:
            for frame in stream:
                h, w = frame.rgb.shape[:2]
                if width is None:
                    width, height = w, h
                elif (w, h) != (width, height):
                    raise ExtractError(
                        "E_RASTER_CHANGED", {"got": (w, h), "first": (width, height)}
                    )
                f.write(frame.rgb.tobytes())
                au = frame.access_unit
                source_frame_id = getattr(au, "source_frame_id", None)
                native_timestamp_ns = getattr(au, "native_timestamp_ns", None)
                if source_frame_id is None or native_timestamp_ns is None:
                    raise ExtractError("E_UNSUPPORTED_ACCESS_UNIT", type(au).__name__)
                frame_ids.append(int(source_frame_id))
                timestamps_ns.append(int(native_timestamp_ns))

        report = stream.require_accepted()
    except BaseException:
        raw_tmp.unlink(missing_ok=True)
        raise
    if width is None or height is None:
        raise ExtractError("E_NO_FRAMES")
    json_tmp = out_dir / (JSON_NAME + ".tmp")
    json_tmp.write_text(
        json.dumps(
            {
                "source_frame_ids": frame_ids,
                "timestamps_ns": timestamps_ns,
                "width": width,
                "height": height,
                "calibration": _serialize_mcap_calibration(report.calibrations),
            }
        )
    )
    raw_tmp.replace(raw_path)
    json_tmp.replace(json_path)
    return ExtractSummary(
        accepted=True,
        source_sha256=report.source.sha256,
        source_bytes=report.source.bytes_read,
        recording_id=report.recording_id,
        frames_written=len(frame_ids),
        width=width,
        height=height,
        source_profile=(report.profile or {}).get("rgb_profile"),
    )


def main(argv: list[str] | None = None) -> int:
    """`python -m stateaction_processing.hand_metric_extract SOURCE.mcap OUT_DIR` -> JSON summary."""
    import argparse
    import dataclasses
    import sys

    from .jpeg_stream import JPEG_PROFILE

    p = argparse.ArgumentParser(description=main.__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("out_dir", type=Path)
    p.add_argument(
        "--source-profile",
        choices=("h264_mcap_v1", "h264_mcap_simulation_v1", JPEG_PROFILE),
    )
    a = p.parse_args(argv)
    try:
        with a.source.open("rb") as raw:
            summary = extract(raw, a.out_dir, source_profile=a.source_profile)
    except Exception as e:
        code = getattr(e, "code", type(e).__name__)
        print(f"hand-metric extract failed: {code}", file=sys.stderr)
        return 2
    print(
        json.dumps(dataclasses.asdict(summary), indent=2, sort_keys=True, default=str)
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
