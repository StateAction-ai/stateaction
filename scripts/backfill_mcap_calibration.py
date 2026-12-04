#!/usr/bin/env python3
"""Backfill `/stateaction/calibrations` (`Calibration.v2`) into an existing legacy v1.1
Android MCAP from its real measured `saved_calibration` block in `metadata.json` (SA-181).

Never fabricates intrinsics, transforms, or calibration IDs: refuses if
`saved_calibration.state != "yes"`, if any K/P/source.K/matrix/raster value violates
`Calibration.v2.schema.json`, if Profile/Clocks/FrameEvent metadata is missing, or if the
recording is already v1.2 or already contains `/stateaction/calibrations`.

Re-emits a valid indexed/chunked MCAP with uncompressed chunks, `MessageIndex`,
`DataEnd` CRC-32, full Summary (`Schema`, `Channel`, `ChunkIndex`, `MetadataIndex`,
`Statistics`, `SummaryOffset`), and `Footer` CRC-32 so `McapStream` / `CaptureStream`
accepts the backfilled recording.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import struct
import zlib
from pathlib import Path
from typing import Any

MAGIC = b"\x89MCAP0\r\n"
OP_HEADER = 0x01
OP_FOOTER = 0x02
OP_SCHEMA = 0x03
OP_CHANNEL = 0x04
OP_MESSAGE = 0x05
OP_CHUNK = 0x06
OP_MESSAGE_INDEX = 0x07
OP_CHUNK_INDEX = 0x08
OP_STATISTICS = 0x0B
OP_METADATA = 0x0C
OP_METADATA_INDEX = 0x0D
OP_SUMMARY_OFFSET = 0x0E
OP_DATA_END = 0x0F

CALIBRATION_TOPIC = "/stateaction/calibrations"
CALIBRATION_SCHEMA_NAME = "stateaction.capture.Calibration.v2"
PROFILE_TOPIC = "/stateaction/capture_profile"
PROFILE_V2_SCHEMA = "stateaction.capture.Profile.v2"
CLOCKS_TOPIC = "/stateaction/clocks"
FRAMES_TOPIC = "/stateaction/frame_events"

_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
)
_LABEL_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
_CLOCK_DOMAIN_RE = re.compile(r"^[a-z][a-z0-9_]{0,31}(\.[a-z][a-z0-9_]{0,31}){0,3}$")
_INT64_MAX = 2**63 - 1
_MAX_COORD = 1_000_000_000.0


def _str(text: str) -> bytes:
    raw = text.encode("utf-8")
    return struct.pack("<I", len(raw)) + raw


def _bytes(raw: bytes) -> bytes:
    return struct.pack("<I", len(raw)) + raw


def _rec(opcode: int, body: bytes) -> bytes:
    return struct.pack("<BQ", opcode, len(body)) + body


def _parse_record_stream(buf: bytes) -> list[tuple[int, bytes]]:
    records: list[tuple[int, bytes]] = []
    pos = 0
    end = len(buf)
    while pos < end:
        if pos + 9 > end:
            raise ValueError("Truncated MCAP record header")
        opcode = buf[pos]
        length = struct.unpack_from("<Q", buf, pos + 1)[0]
        if pos + 9 + length > end:
            raise ValueError("Truncated MCAP record body")
        body = buf[pos + 9 : pos + 9 + length]
        records.append((opcode, body))
        pos += 9 + length
    return records


def _parse_records(blob: bytes) -> list[tuple[int, bytes]]:
    if not blob.startswith(MAGIC) or not blob.endswith(MAGIC):
        raise ValueError("Invalid MCAP magic bytes")
    return _parse_record_stream(blob[len(MAGIC) : len(blob) - len(MAGIC)])


def _unpack_str(buf: bytes, pos: int) -> tuple[str, int]:
    if pos + 4 > len(buf):
        raise ValueError("Truncated MCAP string length")
    n = struct.unpack_from("<I", buf, pos)[0]
    pos += 4
    if pos + n > len(buf):
        raise ValueError("Truncated MCAP string body")
    return buf[pos : pos + n].decode("utf-8"), pos + n


def _decode_chunk_records(body: bytes) -> list[tuple[int, bytes]]:
    if len(body) < 32:
        raise ValueError("Truncated MCAP chunk header")
    uncompressed_size = struct.unpack_from("<Q", body, 16)[0]
    uncompressed_crc = struct.unpack_from("<I", body, 24)[0]
    comp_name, pos = _unpack_str(body, 28)
    if pos + 8 > len(body):
        raise ValueError("Truncated MCAP chunk data length")
    data_len = struct.unpack_from("<Q", body, pos)[0]
    raw_chunk = body[pos + 8 : pos + 8 + data_len]
    if len(raw_chunk) != data_len:
        raise ValueError("Truncated MCAP chunk payload")
    if comp_name == "":
        inner = raw_chunk
    elif comp_name == "zlib":
        inner = zlib.decompress(raw_chunk)
    else:
        raise ValueError(f"Unsupported chunk compression: {comp_name}")
    if len(inner) != uncompressed_size:
        raise ValueError(
            f"Chunk uncompressed_size mismatch: expected {uncompressed_size}, got {len(inner)}"
        )
    if uncompressed_crc != 0:
        actual_crc = zlib.crc32(inner) & 0xFFFFFFFF
        if actual_crc != uncompressed_crc:
            raise ValueError(
                f"Chunk uncompressed_crc mismatch: expected {uncompressed_crc:#x}, got {actual_crc:#x}"
            )
    return _parse_record_stream(inner)


def _extract_data_stream(
    records: list[tuple[int, bytes]],
) -> tuple[bytes, list[tuple[int, bytes]], list[bytes]]:
    """Extract (header_body, flat [(Schema|Channel|Message, body)], [metadata_body])
    from the MCAP data section (before DataEnd) in exact stream order."""
    header: bytes | None = None
    data_records: list[tuple[int, bytes]] = []
    metadata_records: list[bytes] = []

    for op, body in records:
        if op == OP_DATA_END:
            break
        if op == OP_HEADER:
            if header is not None:
                raise ValueError("Duplicate MCAP Header record")
            header = body
        elif op == OP_CHUNK:
            for iop, ibody in _decode_chunk_records(body):
                if iop in (OP_SCHEMA, OP_CHANNEL, OP_MESSAGE):
                    data_records.append((iop, ibody))
                else:
                    raise ValueError(f"Unexpected record opcode {iop:#x} inside chunk")
        elif op in (OP_SCHEMA, OP_CHANNEL, OP_MESSAGE):
            data_records.append((op, body))
        elif op == OP_METADATA:
            metadata_records.append(body)
        elif op in (OP_MESSAGE_INDEX, OP_FOOTER, OP_SUMMARY_OFFSET):
            continue
        else:
            raise ValueError(f"Unsupported record opcode {op:#x} in data section")

    if header is None:
        raise ValueError("Missing MCAP Header record")
    return header, data_records, metadata_records


def _scan_stream(data_records: list[tuple[int, bytes]]) -> dict[str, Any]:
    max_schema = 0
    max_channel = 0
    first_log_time: int | None = None
    has_cal = False
    is_v12 = False
    schema_names: dict[int, str] = {}
    channel_topics: dict[int, str] = {}
    first_acquired_by_frame_id: dict[int, dict[str, Any]] = {}
    first_acquired: dict[str, Any] | None = None

    for op, body in data_records:
        if op == OP_SCHEMA:
            sid = struct.unpack_from("<H", body, 0)[0]
            sname, _ = _unpack_str(body, 2)
            max_schema = max(max_schema, sid)
            schema_names[sid] = sname
        elif op == OP_CHANNEL:
            cid, sid = struct.unpack_from("<HH", body, 0)
            max_channel = max(max_channel, cid)
            topic, _ = _unpack_str(body, 4)
            channel_topics[cid] = topic
            if topic == CALIBRATION_TOPIC:
                has_cal = True
            if topic == PROFILE_TOPIC and schema_names.get(sid) == PROFILE_V2_SCHEMA:
                is_v12 = True
        elif op == OP_MESSAGE:
            cid = struct.unpack_from("<H", body, 0)[0]
            log_time = struct.unpack_from("<Q", body, 6)[0]
            if first_log_time is None:
                first_log_time = log_time
            if channel_topics.get(cid) == FRAMES_TOPIC:
                try:
                    payload = json.loads(body[22:].decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    continue
                if isinstance(payload, dict) and payload.get("state") == "acquired":
                    info = {
                        "calibration_id": payload.get("calibration_id"),
                        "source_frame_id": int(
                            str(payload.get("source_frame_id", "0"))
                        ),
                        "native_timestamp_ns": int(
                            str(payload.get("native_timestamp_ns", "0"))
                        ),
                        "native_clock_id": str(
                            payload.get(
                                "native_clock_id", "android.camera.sensor_timestamp"
                            )
                        ),
                        "log_time": log_time,
                    }
                    if first_acquired is None:
                        first_acquired = info
                    first_acquired_by_frame_id.setdefault(info["source_frame_id"], info)

    return {
        "max_schema": max_schema,
        "max_channel": max_channel,
        "first_log_time": first_log_time or 0,
        "has_cal": has_cal,
        "is_v12": is_v12,
        "first_acquired": first_acquired,
        "first_acquired_by_frame_id": first_acquired_by_frame_id,
    }


def _check_finite_floats(vals: Any, expected_len: int, label: str) -> list[float]:
    if not isinstance(vals, list) or len(vals) != expected_len:
        raise ValueError(f"{label} must be a list of length {expected_len}")
    out: list[float] = []
    for x in vals:
        if isinstance(x, bool) or not isinstance(x, (int, float)):
            raise ValueError(f"{label} contains non-numeric entry {x!r}")  # noqa: TRY004
        fx = float(x)
        if not math.isfinite(fx) or abs(fx) > _MAX_COORD:
            raise ValueError(f"{label} contains out-of-range/non-finite entry {x!r}")
        out.append(fx)
    return out


def _check_int_range(val: Any, lo: int, hi: int, label: str) -> int:
    if isinstance(val, bool) or not isinstance(val, int) or val < lo or val > hi:
        raise ValueError(f"{label} must be an integer in [{lo}, {hi}], got {val!r}")
    return val


def build_calibration_v2_messages(
    metadata: dict[str, Any],
    *,
    recording_id: str | None = None,
    first_native_timestamp_ns: int = 0,
    native_clock_id: str = "android.camera.sensor_timestamp",
    first_acquired_by_frame_id: dict[int, dict[str, Any]] | None = None,
    default_calibration_id: str | None = None,
) -> list[dict[str, Any]]:
    """Build schema-valid `stateaction.capture.Calibration.v2` payloads from `metadata.json`."""
    saved_cal = metadata.get("saved_calibration")
    if not isinstance(saved_cal, dict) or saved_cal.get("state") != "yes":
        raise ValueError(
            "metadata.json does not contain a valid saved_calibration (state='yes')"
        )
    revisions = saved_cal.get("revisions")
    if not isinstance(revisions, list) or not revisions:
        raise ValueError("saved_calibration has no revisions")
    rec_id = (
        recording_id
        or (metadata.get("source_closure") or {}).get("recordingId")
        or metadata.get("capture_recording_id")
        or metadata.get("recording_id")
    )
    if not isinstance(rec_id, str) or not _UUID_RE.match(rec_id):
        raise ValueError(
            f"recording_id must be a canonical lowercase UUID, got {rec_id!r}"
        )

    src_label = str(saved_cal.get("source") or "arcore.image_intrinsics")
    if not _LABEL_RE.match(src_label):
        src_label = "arcore.image_intrinsics"

    messages: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for idx, rev in enumerate(revisions):
        if not isinstance(rev, dict):
            raise ValueError(f"Revision {idx} must be a JSON object")  # noqa: TRY004
        raster = rev.get("saved_raster")
        if not isinstance(raster, dict):
            raise ValueError(f"Revision {idx} is missing saved_raster")  # noqa: TRY004
        src_intr = rev.get("source_intrinsics") or rev.get("intrinsics")
        if not isinstance(src_intr, dict):
            raise ValueError(f"Revision {idx} is missing source_intrinsics")  # noqa: TRY004

        k_saved = _check_finite_floats(
            rev.get("K_3x3_row_major"), 9, f"Revision {idx} K"
        )
        p_saved = _check_finite_floats(
            rev.get("P_3x4_row_major"), 12, f"Revision {idx} P"
        )
        if k_saved[0] <= 0.0 or k_saved[4] <= 0.0:
            raise ValueError(f"Revision {idx} has non-positive focal length in K")
        if (k_saved[1], k_saved[3], k_saved[6], k_saved[7], k_saved[8]) != (
            0.0,
            0.0,
            0.0,
            0.0,
            1.0,
        ):
            raise ValueError(f"Revision {idx} K is not a valid pinhole matrix")

        try:
            src_w = _check_int_range(src_intr["imageWidth"], 1, 16384, "source.width")
            src_h = _check_int_range(src_intr["imageHeight"], 1, 16384, "source.height")
            k_src = _check_finite_floats(
                [
                    src_intr["focalLengthX"],
                    0.0,
                    src_intr["principalPointX"],
                    0.0,
                    src_intr["focalLengthY"],
                    src_intr["principalPointY"],
                    0.0,
                    0.0,
                    1.0,
                ],
                9,
                f"Revision {idx} source.K",
            )
        except KeyError as exc:
            raise ValueError(
                f"Revision {idx} source_intrinsics missing key {exc}"
            ) from None
        if k_src[0] <= 0.0 or k_src[4] <= 0.0:
            raise ValueError(
                f"Revision {idx} has non-positive focal length in source.K"
            )

        saved_w = _check_int_range(
            raster.get("saved_width", saved_cal.get("encoded_width")),
            1,
            16384,
            "saved_width",
        )
        saved_h = _check_int_range(
            raster.get("saved_height", saved_cal.get("encoded_height")),
            1,
            16384,
            "saved_height",
        )
        crop_left = _check_int_range(raster.get("crop_left", 0), 0, 16383, "crop.left")
        crop_top = _check_int_range(raster.get("crop_top", 0), 0, 16383, "crop.top")
        crop_w = _check_int_range(
            raster.get("crop_width", src_w), 1, 16384, "crop.width"
        )
        crop_h = _check_int_range(
            raster.get("crop_height", src_h), 1, 16384, "crop.height"
        )
        scaled_w = _check_int_range(
            raster.get("scaled_width", saved_w), 1, 16384, "scaled_width"
        )
        scaled_h = _check_int_range(
            raster.get("scaled_height", saved_h), 1, 16384, "scaled_height"
        )
        rot = raster.get("rotation_cw_degrees", 0)
        if isinstance(rot, bool) or rot not in (0, 90, 180, 270):
            raise ValueError(f"Revision {idx} invalid rotation_cw_degrees: {rot!r}")
        mirror = raster.get("mirror_horizontal", False)
        if not isinstance(mirror, bool):
            raise ValueError(f"Revision {idx} mirror_horizontal must be bool")  # noqa: TRY004
        mat = _check_finite_floats(
            raster.get("source_to_saved_3x3_row_major"),
            9,
            f"Revision {idx} source_to_saved.matrix",
        )

        first_frame = _check_int_range(
            rev.get("first_source_frame_id", 0), 0, _INT64_MAX, "first_source_frame_id"
        )
        frame_info = (first_acquired_by_frame_id or {}).get(first_frame)
        cal_id = (frame_info or {}).get("calibration_id") or (
            default_calibration_id if idx == 0 else None
        )
        if not isinstance(cal_id, str) or not _LABEL_RE.match(cal_id):
            raise ValueError(
                f"Revision {idx} lacks a valid calibration_id from FrameEvent/argument"
            )
        if cal_id in seen_ids:
            raise ValueError(f"Duplicate calibration_id {cal_id!r} across revisions")
        seen_ids.add(cal_id)

        ts_ns = _check_int_range(
            (frame_info or {}).get("native_timestamp_ns", first_native_timestamp_ns),
            0,
            _INT64_MAX,
            "first_native_timestamp_ns",
        )
        clock_id = str((frame_info or {}).get("native_clock_id", native_clock_id))
        if not _CLOCK_DOMAIN_RE.match(clock_id):
            raise ValueError(f"Invalid native_clock_id {clock_id!r}")

        messages.append(
            {
                "recording_id": rec_id,
                "calibration_id": cal_id,
                "stream_id": "rgb",
                "model": "pinhole",
                "calibration_tier": "camera2_intrinsic_calibration",
                "saved_width": saved_w,
                "saved_height": saved_h,
                "K": k_saved,
                "P": p_saved,
                "source": {
                    "width": src_w,
                    "height": src_h,
                    "intrinsics_source": src_label,
                    "value_type": "float64",
                    "K": k_src,
                },
                "source_to_saved": {
                    "crop": {
                        "left": crop_left,
                        "top": crop_top,
                        "width": crop_w,
                        "height": crop_h,
                    },
                    "scaled_width": scaled_w,
                    "scaled_height": scaled_h,
                    "rotation_cw_degrees": rot,
                    "mirror_horizontal": mirror,
                    "operation_order": "crop,resize",
                    "pixel_center_convention": "integer_centers",
                    "matrix": mat,
                },
                "distortion": {
                    "state": "not_exposed_by_source",
                    "model": "none",
                    "measured": False,
                },
                "first_source_frame_id": str(first_frame),
                "first_native_timestamp_ns": str(ts_ns),
                "native_clock_id": clock_id,
            }
        )
    return messages


def _write_indexed_mcap(
    header: bytes,
    records: list[tuple[int, bytes]],
    metadata_records: list[bytes],
    *,
    max_chunk_bytes: int = 1_048_576,
) -> bytes:
    """Write a strictly valid indexed, uncompressed MCAP with full Summary and CRCs."""
    groups: list[list[tuple[int, bytes]]] = [[]]
    chunk_bytes = 0
    for op, body in records:
        rec_size = 9 + len(body)
        if (
            op == OP_MESSAGE
            and chunk_bytes > 0
            and chunk_bytes + rec_size > max_chunk_bytes
            and any(o == OP_MESSAGE for o, _ in groups[-1])
        ):
            groups.append([])
            chunk_bytes = 0
        groups[-1].append((op, body))
        chunk_bytes += rec_size

    out = bytearray(MAGIC + _rec(OP_HEADER, header))
    schemas: dict[int, bytes] = {}
    channels: dict[int, bytes] = {}
    chunk_indexes: list[bytes] = []
    counts: dict[int, int] = {}
    min_time: int | None = None
    max_time: int | None = None
    metadata_indexes: list[bytes] = []

    for group in groups:
        payload = bytearray()
        index: dict[int, list[tuple[int, int]]] = {}
        cmin: int | None = None
        cmax: int | None = None
        for op, body in group:
            if op == OP_SCHEMA:
                schemas[struct.unpack_from("<H", body, 0)[0]] = body
            elif op == OP_CHANNEL:
                channels[struct.unpack_from("<H", body, 0)[0]] = body
            elif op == OP_MESSAGE:
                cid, _, log = struct.unpack_from("<HIQ", body, 0)
                index.setdefault(cid, []).append((log, len(payload)))
                counts[cid] = counts.get(cid, 0) + 1
                cmin = log if cmin is None else min(cmin, log)
                cmax = log if cmax is None else max(cmax, log)
                min_time = log if min_time is None else min(min_time, log)
                max_time = log if max_time is None else max(max_time, log)
            payload += _rec(op, body)
        if cmin is None or cmax is None:
            continue

        payload_bytes = bytes(payload)
        start = len(out)
        crc = zlib.crc32(payload_bytes) & 0xFFFFFFFF
        chunk_body = (
            struct.pack("<QQQI", cmin, cmax, len(payload_bytes), crc)
            + _str("")
            + struct.pack("<Q", len(payload_bytes))
            + payload_bytes
        )
        out += _rec(OP_CHUNK, chunk_body)
        chunk_len = len(out) - start

        mi_offsets: dict[int, int] = {}
        mi_start = len(out)
        for cid, entries in sorted(index.items()):
            mi_offsets[cid] = len(out)
            packed = b"".join(struct.pack("<QQ", t, o) for t, o in entries)
            out += _rec(OP_MESSAGE_INDEX, struct.pack("<HI", cid, len(packed)) + packed)
        mi_len = len(out) - mi_start

        offsets = b"".join(
            struct.pack("<HQ", cid, off) for cid, off in sorted(mi_offsets.items())
        )
        chunk_indexes.append(
            struct.pack("<QQQQ", cmin, cmax, start, chunk_len)
            + struct.pack("<I", len(offsets))
            + offsets
            + struct.pack("<Q", mi_len)
            + _str("")
            + struct.pack("<QQ", len(payload_bytes), len(payload_bytes))
        )

    for mbody in metadata_records:
        name, _ = _unpack_str(mbody, 0)
        offset = len(out)
        encoded = _rec(OP_METADATA, mbody)
        out.extend(encoded)
        metadata_indexes.append(struct.pack("<QQ", offset, len(encoded)) + _str(name))

    data_crc = zlib.crc32(bytes(out)) & 0xFFFFFFFF
    out += _rec(OP_DATA_END, struct.pack("<I", data_crc))

    summary_start = len(out)
    groups_at: list[tuple[int, int, int]] = []

    def emit_summary_group(op: int, bodies: list[bytes]) -> None:
        if bodies:
            g0 = len(out)
            for b in bodies:
                out.extend(_rec(op, b))
            groups_at.append((op, g0, len(out) - g0))

    emit_summary_group(OP_SCHEMA, [schemas[k] for k in sorted(schemas)])
    emit_summary_group(OP_CHANNEL, [channels[k] for k in sorted(channels)])
    emit_summary_group(OP_CHUNK_INDEX, chunk_indexes)
    emit_summary_group(OP_METADATA_INDEX, metadata_indexes)

    cmc = b"".join(struct.pack("<HQ", cid, n) for cid, n in sorted(counts.items()))
    stats = (
        struct.pack(
            "<QHIIII",
            sum(counts.values()),
            len(schemas),
            len(channels),
            0,
            len(metadata_records),
            len(chunk_indexes),
        )
        + struct.pack("<QQ", min_time or 0, max_time or 0)
        + struct.pack("<I", len(cmc))
        + cmc
    )
    emit_summary_group(OP_STATISTICS, [stats])

    summary_offset_start = len(out)
    for op, g0, glen in groups_at:
        out += _rec(OP_SUMMARY_OFFSET, struct.pack("<BQQ", op, g0, glen))

    footer_prefix = struct.pack("<QQ", summary_start, summary_offset_start)
    summary_crc = (
        zlib.crc32(
            bytes(out[summary_start:])
            + bytes([OP_FOOTER])
            + struct.pack("<Q", 20)
            + footer_prefix
        )
        & 0xFFFFFFFF
    )
    out += _rec(OP_FOOTER, footer_prefix + struct.pack("<I", summary_crc))
    out += MAGIC
    return bytes(out)


def backfill_mcap_calibration(
    src_mcap: Path,
    metadata_json: Path,
    dst_mcap: Path,
    *,
    schema_path: Path | None = None,
) -> dict[str, Any]:
    """Copy `src_mcap` to `dst_mcap`, inserting `/stateaction/calibrations` (`Calibration.v2`)
    after Profile/Clocks and before FrameEvents/Close, and writing an indexed/chunked MCAP."""
    meta = json.loads(metadata_json.read_text(encoding="utf-8"))
    records = _parse_records(src_mcap.read_bytes())
    header, data_records, metadata_records = _extract_data_stream(records)
    scan = _scan_stream(data_records)
    if scan["has_cal"]:
        raise ValueError(f"{src_mcap} already contains {CALIBRATION_TOPIC}")
    if scan["is_v12"]:
        raise ValueError(
            f"{src_mcap} is a v1.2 recording (Profile.v2); backfill supports legacy v1.1 only"
        )

    first_acq = scan["first_acquired"] or {}
    log_ts_ns = int(first_acq.get("log_time", scan["first_log_time"]))
    cal_msgs = build_calibration_v2_messages(
        meta,
        first_native_timestamp_ns=int(first_acq.get("native_timestamp_ns", log_ts_ns)),
        native_clock_id=str(
            first_acq.get("native_clock_id", "android.camera.sensor_timestamp")
        ),
        first_acquired_by_frame_id=scan["first_acquired_by_frame_id"],
        default_calibration_id=first_acq.get("calibration_id"),
    )
    schema_file = schema_path or (
        Path(__file__).resolve().parents[1]
        / "packages/contracts/capture/Calibration.v2.schema.json"
    )
    schema_bytes = schema_file.read_bytes()
    new_schema_id = scan["max_schema"] + 1
    new_channel_id = scan["max_channel"] + 1

    schema_body = (
        struct.pack("<H", new_schema_id)
        + _str(CALIBRATION_SCHEMA_NAME)
        + _str("jsonschema")
        + _bytes(schema_bytes)
    )
    meta_map = _str("clock_domain") + _str("unix")
    channel_body = (
        struct.pack("<HH", new_channel_id, new_schema_id)
        + _str(CALIBRATION_TOPIC)
        + _str("json")
        + struct.pack("<I", len(meta_map))
        + meta_map
    )
    msg_items = [
        (
            OP_MESSAGE,
            struct.pack("<HIQQ", new_channel_id, seq, log_ts_ns, log_ts_ns)
            + json.dumps(payload, separators=(",", ":")).encode("utf-8"),
        )
        for seq, payload in enumerate(cal_msgs)
    ]
    injected: list[tuple[int, bytes]] = [
        (OP_SCHEMA, schema_body),
        (OP_CHANNEL, channel_body),
        *msg_items,
    ]

    # Insert calibration records strictly after BOTH Profile and Clocks have been emitted
    # (before any FrameEvent or Close). Refuse if Profile or Clocks is absent.
    out_records: list[tuple[int, bytes]] = []
    channel_topics: dict[int, str] = {}
    seen_pre: set[str] = set()
    inserted = False

    for op, body in data_records:
        if op == OP_CHANNEL:
            cid = struct.unpack_from("<H", body, 0)[0]
            topic, _ = _unpack_str(body, 4)
            channel_topics[cid] = topic
            out_records.append((op, body))
        elif op == OP_MESSAGE:
            cid = struct.unpack_from("<H", body, 0)[0]
            topic = channel_topics.get(cid)
            out_records.append((op, body))
            if topic in (PROFILE_TOPIC, CLOCKS_TOPIC):
                seen_pre.add(topic)
                if not inserted and {PROFILE_TOPIC, CLOCKS_TOPIC}.issubset(seen_pre):
                    out_records.extend(injected)
                    inserted = True
        else:
            out_records.append((op, body))

    if not inserted:
        raise ValueError(
            f"{src_mcap} is missing {PROFILE_TOPIC} or {CLOCKS_TOPIC}; cannot place calibrations safely"
        )

    out = _write_indexed_mcap(header, out_records, metadata_records)
    dst_mcap.parent.mkdir(parents=True, exist_ok=True)
    dst_mcap.write_bytes(out)
    return {
        "topic": CALIBRATION_TOPIC,
        "schema": CALIBRATION_SCHEMA_NAME,
        "messages_written": len(cal_msgs),
        "calibration_ids": [m["calibration_id"] for m in cal_msgs],
        "schema_id": new_schema_id,
        "channel_id": new_channel_id,
        "output_bytes": len(out),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("src_mcap", type=Path)
    parser.add_argument("metadata_json", type=Path)
    parser.add_argument("dst_mcap", type=Path)
    args = parser.parse_args()
    report = backfill_mcap_calibration(args.src_mcap, args.metadata_json, args.dst_mcap)
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
