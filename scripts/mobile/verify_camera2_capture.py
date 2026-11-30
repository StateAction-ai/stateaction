#!/usr/bin/env python3
"""Verify streaming Camera2 evidence against the recorder's written MCAP frames."""

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

from jsonschema import Draft202012Validator
from mcap.reader import make_reader

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "packages/contracts/capture/evidence/registry.v2.json"


def require(condition, why):
    if not condition:
        raise ValueError(why)


def rows(path, limit):
    with path.open("rb") as source:
        while raw := source.readline(limit + 1):
            require(
                len(raw) <= limit and raw.endswith(b"\n"),
                "Evidence line exceeds its open record bound",
            )
            yield json.loads(raw)


def written_frames(path, applied_offset):
    with path.open("rb") as stream:
        reader = make_reader(stream, validate_crcs=True)
        anchor = None
        for _, channel, message in reader.iter_messages(
            topics=["/stateaction/clocks", "/stateaction/frame_events"],
            log_time_order=False,
        ):
            body = json.loads(message.data)
            if channel.topic == "/stateaction/clocks":
                require(anchor is None, "MCAP has more than one clock anchor")
                clock = body["recorder_transport"]
                anchor = int(clock["epoch_anchor_ns"]) - int(clock["native_anchor_ns"])
            elif body["state"] == "written":
                require(
                    anchor is not None
                    and int(body["mapped_capture_time_ns"])
                    == int(body["native_timestamp_ns"]) + applied_offset + anchor,
                    "MCAP video time disagrees with the recorded clock mapping",
                )
                yield body


def verify(directory, simulation=False, require_cadence=False):
    summary = json.loads((directory / "metadata.json").read_text())
    evidence = summary["capture_evidence"]
    spec = json.loads(REGISTRY.read_text())["evidence"][evidence["schema"]]
    schema = (REGISTRY.parent / spec["file"]).read_bytes()
    require(
        hashlib.sha256(schema).hexdigest() == spec["sha256"],
        "Schema does not match the registry",
    )
    validator = Draft202012Validator(json.loads(schema))
    require(evidence["file"] == spec["filename"], "Unexpected evidence filename")
    require(
        summary["container_state"] == "closed" and summary["finalization_complete"],
        "Capture did not finalize",
    )
    require(
        summary["pose_source"] == "none" and summary["pose_status"] == "not_recorded",
        "Unexpected pose claim",
    )
    require(
        summary["camera_lens"]["lens"]
        == ("simulation_only" if simulation else "verified_ultrawide"),
        "Unverified lens summary",
    )
    captures = list(directory.glob("session_data_*.mcap"))
    require(len(captures) == 1, "Expected exactly one MCAP")
    sealed_names = {captures[0].name, "metadata.json", spec["filename"]}
    journal = json.loads((directory / "finalization_journal.json").read_text())
    closure = summary["source_closure"]
    require(
        journal["phase"] == "FINALIZED" and journal["final"] is True,
        "Native journal is not finalized",
    )
    require(
        journal["recording_id"] == summary["recording_id"] == closure["recordingId"]
        and journal["source_identity"]["finalizationToken"]
        == summary["finalization_token"]
        == closure["finalizationToken"],
        "Native journal does not match the source closure",
    )
    require(
        {file["relativePath"] for file in closure["files"] if file["required"]}
        == sealed_names,
        "Source closure must seal the MCAP, metadata and Camera2 evidence",
    )
    file_identities = journal["source_identity"]["files"]
    require(
        set(file_identities) == sealed_names,
        "Native source identity does not cover the capture",
    )
    for name, identity in file_identities.items():
        path = directory / name
        require(
            path.is_file()
            and not path.is_symlink()
            and path.stat().st_size == int(identity["size"]),
            f"Finalized size differs for {name}",
        )
    clock = summary["camera_clock"]
    applied_offset = int(clock["applied_camera_to_elapsed_offset_ns"])
    stream = written_frames(captures[0], applied_offset)
    imu_summary = {sensor["metadata"]["sensor_id"]: sensor for sensor in summary["imu"]}
    require(
        len(imu_summary) == len(summary["imu"]),
        "Duplicate sensor in finalized metadata",
    )
    motion = {}
    camera_offsets = (None, None)
    missing_intervals = 0
    session = terminal = None
    frame_count = 0
    previous_frame_ns = first_frame_ns = None
    for row in rows(directory / spec["filename"], spec["max_line_bytes"]):
        validator.validate(row)
        kind = row["kind"]
        require(terminal is None, "Unexpected row after terminal evidence")
        if kind == "session":
            require(session is None, "Repeated session header")
            session = row
            require(
                row["simulation"] is simulation
                and row["recording_id"] == summary["recording_id"],
                "Session identity does not match the seal",
            )
            require(
                row["mount_check"] == summary["mount_check"],
                "Mount check snapshot changed",
            )
            require(
                row["calibration_source"] == summary["calibration_source"],
                "Factory optics source changed",
            )
            require(
                (row["calibration_source"] == "none")
                == (row["calibration_state"] == "none"),
                "Invalid factory optics qualification",
            )
            require(
                (row["mount_check"]["status"] != "pass")
                == row["mount_check"]["user_override"],
                "Mount check override is inconsistent",
            )
            continue
        require(session is not None, "Missing session header")
        if kind == "imu_sample":
            sensor = row["sensor_id"]
            require(sensor in imu_summary, f"Undeclared sensor {sensor}")
            received = motion.setdefault(
                sensor,
                {
                    "count": 0,
                    "first": None,
                    "last": None,
                    "max_gap": 0,
                    "gaps": 0,
                    "late": 0,
                },
            )
            ts = int(row["sensor_timestamp_ns"])
            require(
                int(row["event_id"]) == received["count"],
                f"Missing {sensor} callback ordinal",
            )
            if received["last"] is not None:
                gap = ts - received["last"]
                require(gap > 0, f"{sensor} timestamp regressed or repeated")
                received["max_gap"] = max(received["max_gap"], gap)
                if gap > int(imu_summary[sensor]["gap_threshold_ns"]):
                    received["gaps"] += 1
            else:
                received["first"] = ts
            received["last"] = ts
            received["count"] += 1
            delay = int(row["callback_elapsed_ns"]) - ts
            if delay > max(10_000_000, int(imu_summary[sensor]["gap_threshold_ns"])):
                received["late"] += 1
            if any(
                sensor == kind or sensor.startswith(kind + "_")
                for kind in (
                    "accel_uncalibrated",
                    "gyro_uncalibrated",
                    "magnetometer_uncalibrated",
                )
            ):
                require(
                    len(row["values_f32_bits"]) >= 6, f"{sensor} has no bias estimate"
                )
        elif kind == "video_frame":
            native = next(stream, None)
            require(
                native is not None,
                "Camera2 sidecar has more saved frames than its MCAP",
            )
            timestamp = row[
                "physical_sensor_timestamp_ns"
                if session["selection_strategy"] == "physical_output"
                else "camera_sensor_timestamp_ns"
            ]
            require(
                timestamp is not None
                and all(
                    str(native[field]) == row[field]
                    for field in (
                        "source_frame_id",
                        "output_sequence",
                        "encoder_pts_us",
                    )
                )
                and native["native_timestamp_ns"] == timestamp,
                "Saved-frame identity changed",
            )
            lens = row["lens_label"]
            require(
                lens == ("simulation_only" if simulation else "verified_ultrawide"),
                "Frame has no verified wide lens",
            )
            if not simulation:
                require(
                    row["physical_camera_id"] is not None
                    and row["focal_length_mm"] is not None,
                    "Hardware lens evidence is incomplete",
                )
                crop = (
                    row["physical_crop"]
                    if row["physical_crop"] is not None
                    else row["logical_crop"]
                )
                active = (
                    row["physical_active_array"]
                    if row["physical_crop"] is not None
                    else row["logical_active_array"]
                )
                require(
                    crop is not None
                    and active is not None
                    and crop[2] - crop[0] >= 0.9 * (active[2] - active[0]),
                    "Frame reports a horizontal crop",
                )
                default_fov = row["default_horizontal_fov_degrees"]
                saved_fov = row["estimated_saved_horizontal_fov_degrees"]
                require(
                    row["default_rear_camera_id"]
                    and default_fov
                    and saved_fov
                    and saved_fov > default_fov,
                    "Frame is missing a wider-than-default optical estimate",
                )
            require(
                row["logical_camera_id"] == session["logical_camera_id"],
                "Logical camera changed",
            )
            if not simulation and session["selection_strategy"] == "logical_zoom":
                floor = session["requested_zoom_ratio"]
                require(
                    row["zoom_ratio"] is not None
                    and abs(row["zoom_ratio"] - floor) <= max(0.004, floor * 0.01),
                    "Logical camera did not hold its zoom floor",
                )
            ns = int(timestamp)
            require(
                previous_frame_ns is None or ns > previous_frame_ns,
                "Video sensor timestamp regressed",
            )
            offset = int(row["callback_elapsed_ns"]) - ns
            minimum, maximum = camera_offsets
            camera_offsets = (
                offset if minimum is None else min(offset, minimum),
                offset if maximum is None else max(offset, maximum),
            )
            if previous_frame_ns is not None:
                interval = (ns - previous_frame_ns) * session["configured_fps"] / 1e9
                missing_intervals += max(0, math.floor(interval + 0.5) - 1)
            first_frame_ns = ns if first_frame_ns is None else first_frame_ns
            previous_frame_ns = ns
            frame_count += 1
        elif kind == "terminal":
            terminal = row
    require(
        session is not None and terminal is not None, "Evidence is unsealed or empty"
    )
    require(next(stream, None) is None, "MCAP has extra written frames")
    require(
        frame_count
        == int(terminal["frame_rows"])
        == summary["total_video_frames_encoded"]
        and frame_count > 0,
        "Saved-frame count does not close",
    )
    require(
        {item["metadata"]["sensor_id"]: item for item in terminal["sensors"]}
        == imu_summary,
        "Raw motion terminal does not match finalized metadata",
    )
    result_sensors = {}
    for sensor in terminal["sensors"]:
        meta = sensor["metadata"]
        key = meta["sensor_id"]
        require(key not in result_sensors, "Repeated sensor identity in terminal")
        tally = motion.get(key)
        count = tally["count"] if tally else 0
        require(
            count == int(sensor["written"]) == int(sensor["delivered"])
            and int(sensor["dropped"]) == 0,
            f"{key} callback loss",
        )
        require(int(sensor["non_monotonic"]) == 0, f"{key} timestamp regression")
        if tally:
            require(
                int(sensor["first_timestamp_ns"]) == tally["first"]
                and int(sensor["last_timestamp_ns"]) == tally["last"],
                f"{key} terminal timestamps do not match raw samples",
            )
            require(
                int(sensor["maximum_gap_ns"] or 0) == tally["max_gap"],
                f"{key} maximum gap does not match raw samples",
            )
        elapsed = (tally["last"] - tally["first"]) if tally else 0
        rate = (count - 1) * 1e9 / elapsed if elapsed else None
        require(
            int(sensor["gap_threshold_ns"]) == 2_000 * max(1000, meta["min_delay_us"]),
            f"{key} gap threshold does not match sensor minimum delay",
        )
        gap_count = tally["gaps"] if tally else 0
        late = tally["late"] if tally else 0
        require(
            gap_count == int(sensor["gap_count"]) and late == int(sensor["late"]),
            f"{key} gap/late counts differ",
        )
        require(
            rate == sensor["effective_rate_hz"]
            or (
                rate is not None
                and math.isclose(rate, sensor["effective_rate_hz"], rel_tol=1e-10)
            ),
            f"{key} published effective rate does not match samples",
        )
        result_sensors[key] = {
            "count": count,
            "registration": meta["registration"],
            "advertised_min_period_us": meta["min_delay_us"],
            "rate_hz": rate,
            "gap_count": gap_count,
            "max_gap_ns": tally["max_gap"] if tally else None,
            "late_callbacks": late,
        }
    require(
        set(motion) <= set(result_sensors), "Motion rows contain undeclared sensors"
    )
    require(
        sum(sensor["count"] for sensor in result_sensors.values())
        == summary["total_imu_samples"],
        "Total raw motion count differs from finalized metadata",
    )
    for needed in ("accel", "gyro"):
        require(needed in result_sensors, f"Missing inventory entry for {needed}")
    require(
        clock["timestamp_source"] == session["camera_timestamp_source"]
        and clock["relation_to_imu"]
        == (
            "same_domain"
            if session["camera_timestamp_source"] == "realtime"
            else "estimated_callback_offset"
        ),
        "Clock provenance disagrees",
    )
    low, high = camera_offsets
    require(
        int(clock["minimum_callback_minus_camera_ns"])
        <= low
        <= high
        <= int(clock["maximum_callback_minus_camera_ns"]),
        "Camera clock offset does not enclose joined frame offsets",
    )
    if session["camera_timestamp_source"] == "unknown":
        require(
            clock["minimum_estimated_camera_to_elapsed_offset_ns"]
            == clock["minimum_callback_minus_camera_ns"]
            and int(clock["minimum_callback_minus_camera_ns"])
            <= applied_offset
            <= int(clock["maximum_callback_minus_camera_ns"]),
            "Unknown camera time must carry the applied offset and measured range",
        )
    else:
        require(applied_offset == 0, "Realtime camera must share elapsed time")
    actual_fps = (
        (frame_count - 1) * 1e9 / (previous_frame_ns - first_frame_ns)
        if frame_count > 1
        else None
    )
    reported = summary["h264_terminal"]
    require(
        reported["unmatched_encoder_samples"] == 0
        and reported["discarded_after_encoder_gap"] == 0,
        "A completed source must account for every encoded sample",
    )
    require(
        reported["encoder"]["end_of_stream"] is True
        and reported["encoder"]["sps_profile_idc"] == 77,
        "The recording did not close H.264 Main with EOS",
    )
    missing_frames = max(missing_intervals, reported["unemitted_results"])
    missing_fraction = missing_frames / (frame_count + missing_frames)
    meets_cadence = (
        actual_fps is not None
        and actual_fps >= session["configured_fps"] - 0.1
        and missing_fraction <= 0.01
    )
    qualification_errors = []
    if simulation:
        qualification_errors.append("simulation_only")
    if not meets_cadence:
        qualification_errors.append("cadence_below_target")
    for key in ("accel", "gyro"):
        if result_sensors[key]["count"] < 2:
            qualification_errors.append(f"{key}_samples_unavailable")
        if result_sensors[key]["gap_count"]:
            qualification_errors.append(key + "_delivery_gaps")
    if require_cadence:
        require(
            not qualification_errors,
            "Hardware qualification failed: " + ", ".join(qualification_errors),
        )
    return {
        "frames": frame_count,
        "configured_fps": session["configured_fps"],
        "measured_fps": actual_fps,
        "missing_intervals": missing_intervals,
        "missing_fraction": missing_fraction,
        "meets_cadence": meets_cadence,
        "rotation": session["display_rotation_cw"],
        "lens": terminal["lens_label"],
        "pose": "not_recorded",
        "camera_clock": clock,
        "sensors": result_sensors,
        "discovery_attempts": session["discovery_attempts"],
        "mount_check": session["mount_check"],
        "qualification_errors": qualification_errors,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--simulation", action="store_true")
    parser.add_argument("--require-cadence", action="store_true")
    args = parser.parse_args()
    receipt = verify(args.directory, args.simulation)
    print(json.dumps(receipt, indent=2))
    if args.require_cadence and receipt["qualification_errors"]:
        print(
            "Hardware qualification failed: "
            + ", ".join(receipt["qualification_errors"]),
            file=sys.stderr,
        )
        raise SystemExit(1)


if __name__ == "__main__":
    main()
