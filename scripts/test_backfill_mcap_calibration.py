"""Unit tests for scripts/backfill_mcap_calibration.py (SA-181)."""

from __future__ import annotations

import importlib.util
import io
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "packages/contracts/capture/conformance/python"))
sys.path.insert(0, str(ROOT / "workers/processing/src"))

from stateaction_processing.mcap_stream import (  # noqa: E402, I001
    ChannelDef,
    McapStream,
    Message,
)
from strict_schema import Schema, parse_json  # noqa: E402


def _load_module():
    spec = importlib.util.spec_from_file_location(
        "backfill_mcap_calibration", ROOT / "scripts/backfill_mcap_calibration.py"
    )
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _sample_metadata() -> dict:
    return {
        "capture_recording_id": "24d5fd3c-2b18-4828-9376-7f3e51990b24",
        "saved_calibration": {
            "state": "yes",
            "source": "arcore.image_intrinsics",
            "encoded_width": 1920,
            "encoded_height": 1080,
            "revisions": [
                {
                    "first_source_frame_id": 0,
                    "saved_raster": {
                        "crop_left": 0,
                        "crop_top": 0,
                        "crop_width": 1920,
                        "crop_height": 1080,
                        "scaled_width": 1920,
                        "scaled_height": 1080,
                        "rotation_cw_degrees": 0,
                        "mirror_horizontal": False,
                        "saved_width": 1920,
                        "saved_height": 1080,
                        "source_to_saved_3x3_row_major": [
                            1.0,
                            0.0,
                            0.0,
                            0.0,
                            1.0,
                            0.0,
                            0.0,
                            0.0,
                            1.0,
                        ],
                    },
                    "source_intrinsics": {
                        "focalLengthX": 1381.8181,
                        "focalLengthY": 1383.1194,
                        "principalPointX": 962.1693,
                        "principalPointY": 539.5869,
                        "imageWidth": 1920,
                        "imageHeight": 1080,
                    },
                    "K_3x3_row_major": [
                        1381.818115234375,
                        0.0,
                        962.1693115234375,
                        0.0,
                        1383.119384765625,
                        539.5869140625,
                        0.0,
                        0.0,
                        1.0,
                    ],
                    "P_3x4_row_major": [
                        1381.818115234375,
                        0.0,
                        962.1693115234375,
                        0.0,
                        0.0,
                        1383.119384765625,
                        539.5869140625,
                        0.0,
                        0.0,
                        0.0,
                        1.0,
                        0.0,
                    ],
                }
            ],
        },
    }


def _build_chunked_mcap(
    mod,
    *,
    profile_schema: str = "stateaction.capture.Profile.v1",
    include_clocks: bool = True,
) -> bytes:
    header = mod._str("ros2") + mod._str("stateaction")
    recs: list[tuple[int, bytes]] = []
    channels = [
        (1, 1, "/stateaction/capture_profile", profile_schema),
        (2, 2, "/stateaction/clocks", "stateaction.capture.Clocks.v1"),
        (3, 3, "/stateaction/frame_events", "stateaction.capture.FrameEvent.v1"),
        (4, 4, "/stateaction/close", "stateaction.capture.Close.v1"),
    ]
    for sid, cid, topic, sname in channels:
        recs.append(
            (
                mod.OP_SCHEMA,
                struct.pack("<H", sid)
                + mod._str(sname)
                + mod._str("jsonschema")
                + mod._bytes(b"{}"),
            )
        )
        meta = mod._str("clock_domain") + mod._str("unix")
        recs.append(
            (
                mod.OP_CHANNEL,
                struct.pack("<HH", cid, sid)
                + mod._str(topic)
                + mod._str("json")
                + struct.pack("<I", len(meta))
                + meta,
            )
        )
    ts = 1_764_000_000_000_000_000
    messages: list[tuple[int, int, int, dict]] = [
        (1, 0, ts, {"recording_id": "24d5fd3c-2b18-4828-9376-7f3e51990b24"}),
    ]
    if include_clocks:
        messages.append(
            (2, 0, ts + 1, {"recording_id": "24d5fd3c-2b18-4828-9376-7f3e51990b24"})
        )
    messages.extend(
        [
            (
                3,
                0,
                ts + 2,
                {
                    "state": "acquired",
                    "source_frame_id": "0",
                    "calibration_id": "rgb_arcore_image_intrinsics",
                    "native_timestamp_ns": "123456789",
                    "native_clock_id": "android.camera.sensor_timestamp",
                },
            ),
            (4, 0, ts + 3, {"outcome": "completed"}),
        ]
    )
    for cid, seq, log_time, payload in messages:
        recs.append(
            (
                mod.OP_MESSAGE,
                struct.pack("<HIQQ", cid, seq, log_time, log_time)
                + json.dumps(payload).encode("utf-8"),
            )
        )
    return mod._write_indexed_mcap(header, recs, [])


class BackfillMcapCalibrationTests(unittest.TestCase):
    def test_backfill_emits_mcap_stream_valid_indexed_mcap_and_schema_valid_payload(
        self,
    ) -> None:
        mod = _load_module()
        cal_schema = Schema(
            json.loads(
                (
                    ROOT / "packages/contracts/capture/Calibration.v2.schema.json"
                ).read_text(encoding="utf-8")
            )
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            src = tmp / "src.mcap"
            meta = tmp / "metadata.json"
            dst = tmp / "dst.mcap"
            src.write_bytes(_build_chunked_mcap(mod))
            meta.write_text(json.dumps(_sample_metadata()), encoding="utf-8")

            report = mod.backfill_mcap_calibration(src, meta, dst)
            self.assertEqual(report["topic"], "/stateaction/calibrations")
            self.assertEqual(report["schema"], "stateaction.capture.Calibration.v2")
            self.assertEqual(report["messages_written"], 1)
            self.assertEqual(report["calibration_ids"], ["rgb_arcore_image_intrinsics"])

            # Verify McapStream (strict chunked + indexed + summary + CRC reader) accepts dst.mcap
            out_bytes = dst.read_bytes()
            stream = McapStream(io.BytesIO(out_bytes))
            ch_topics: dict[int, str] = {}
            msg_topics: list[str] = []
            cal_payloads: list[dict] = []
            for item in stream:
                if isinstance(item, ChannelDef):
                    ch_topics[item.id] = item.topic
                elif isinstance(item, Message):
                    topic = ch_topics[item.channel_id]
                    msg_topics.append(topic)
                    if topic == mod.CALIBRATION_TOPIC:
                        parsed = parse_json(item.data)
                        self.assertEqual(cal_schema.validate(parsed), [])
                        cal_payloads.append(parsed)

            self.assertTrue(stream.report.complete)
            self.assertEqual(
                msg_topics,
                [
                    "/stateaction/capture_profile",
                    "/stateaction/clocks",
                    "/stateaction/calibrations",
                    "/stateaction/frame_events",
                    "/stateaction/close",
                ],
            )
            self.assertEqual(len(cal_payloads), 1)
            cal = cal_payloads[0]
            self.assertEqual(cal["calibration_id"], "rgb_arcore_image_intrinsics")
            self.assertEqual(cal["first_native_timestamp_ns"], "123456789")
            self.assertEqual(cal["saved_width"], 1920)
            self.assertEqual(cal["saved_height"], 1080)
            self.assertEqual(cal["distortion"]["state"], "not_exposed_by_source")

            # Refuses double-backfill
            with self.assertRaises(ValueError):
                mod.backfill_mcap_calibration(dst, meta, tmp / "dst2.mcap")

    def test_refuses_v12_and_missing_profile_clocks(self) -> None:
        mod = _load_module()
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            meta = tmp / "metadata.json"
            meta.write_text(json.dumps(_sample_metadata()), encoding="utf-8")

            v12_src = tmp / "v12.mcap"
            v12_src.write_bytes(
                _build_chunked_mcap(
                    mod, profile_schema="stateaction.capture.Profile.v2"
                )
            )
            with self.assertRaises(ValueError):
                mod.backfill_mcap_calibration(v12_src, meta, tmp / "v12_out.mcap")

            no_clocks = tmp / "no_clocks.mcap"
            no_clocks.write_bytes(_build_chunked_mcap(mod, include_clocks=False))
            with self.assertRaises(ValueError):
                mod.backfill_mcap_calibration(no_clocks, meta, tmp / "nc_out.mcap")

    def test_refuses_missing_or_invalid_saved_calibration(self) -> None:
        mod = _load_module()
        with self.assertRaises(ValueError):
            mod.build_calibration_v2_messages(
                {"saved_calibration": {"state": "no"}},
                default_calibration_id="rgb_0",
            )

        # Non-positive K focal length
        bad_f = _sample_metadata()
        bad_f["saved_calibration"]["revisions"][0]["K_3x3_row_major"][0] = 0.0
        with self.assertRaises(ValueError):
            mod.build_calibration_v2_messages(bad_f, default_calibration_id="rgb_0")

        # Non-pinhole K (non-zero skew)
        bad_skew = _sample_metadata()
        bad_skew["saved_calibration"]["revisions"][0]["K_3x3_row_major"][1] = 0.5
        with self.assertRaises(ValueError):
            mod.build_calibration_v2_messages(bad_skew, default_calibration_id="rgb_0")

        # Non-positive source focal length
        bad_src_f = _sample_metadata()
        bad_src_f["saved_calibration"]["revisions"][0]["source_intrinsics"][
            "focalLengthY"
        ] = -10.0
        with self.assertRaises(ValueError):
            mod.build_calibration_v2_messages(bad_src_f, default_calibration_id="rgb_0")

        # Missing source_to_saved_3x3_row_major (never silently fabricate identity)
        bad_mat = _sample_metadata()
        del bad_mat["saved_calibration"]["revisions"][0]["saved_raster"][
            "source_to_saved_3x3_row_major"
        ]
        with self.assertRaises(ValueError):
            mod.build_calibration_v2_messages(bad_mat, default_calibration_id="rgb_0")

        # Missing calibration_id (never silently fabricate cal-backfill-0)
        with self.assertRaises(ValueError):
            mod.build_calibration_v2_messages(_sample_metadata())

        # Invalid UUID
        bad_uuid = _sample_metadata()
        bad_uuid["capture_recording_id"] = "not-a-uuid"
        with self.assertRaises(ValueError):
            mod.build_calibration_v2_messages(bad_uuid, default_calibration_id="rgb_0")


if __name__ == "__main__":
    unittest.main()
