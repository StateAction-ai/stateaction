import json
import tempfile
import unittest
from pathlib import Path

from indexed_fixture import chunked
from test_mcap_stream import ForwardOnly

from stateaction_processing.capture_stream import CaptureStreamError
from stateaction_processing.hand_metric_extract import (
    _serialize_mcap_calibration,
    extract,
)

try:
    import av  # noqa: F401
    import numpy  # noqa: F401

    HAVE_DECODE = True
except ImportError:
    HAVE_DECODE = False

GOLDEN = Path(__file__).resolve().parents[3] / "packages/contracts/capture/golden"


@unittest.skipUnless(HAVE_DECODE, "decode dependency group not installed")
class ExtractTests(unittest.TestCase):
    def test_writes_frames_raw_and_json_matching_the_source(self):
        data = chunked((GOLDEN / "valid.mcap").read_bytes())
        out_dir = Path(tempfile.mkdtemp())
        summary = extract(ForwardOnly(data), out_dir)

        self.assertTrue(summary.accepted)
        self.assertEqual(summary.frames_written, 5)
        self.assertEqual((summary.width, summary.height), (64, 48))

        meta = json.loads((out_dir / "frames.json").read_text())
        # The golden fixture's own source_frame_ids (not necessarily 0..4 — they are whatever
        # the original acquisition ids were, test_frames.py's own test asserts `sequence`
        # (decode order) is [0, 1, 2, 3, 4], a different field).
        self.assertEqual(len(meta["source_frame_ids"]), 5)
        self.assertEqual(sorted(meta["source_frame_ids"]), meta["source_frame_ids"])
        self.assertEqual(len(meta["timestamps_ns"]), 5)
        self.assertEqual(meta["width"], 64)
        self.assertEqual(meta["height"], 48)
        self.assertIn("calibration", meta)
        self.assertIsNone(meta["calibration"])

        raw = (out_dir / "frames.raw").read_bytes()
        self.assertEqual(len(raw), 5 * 64 * 48 * 3)

    def test_extracts_in_mcap_calibration_when_present(self):
        v12_cal = GOLDEN / "v1.2" / "v12_valid_calibration_only.mcap"
        if not v12_cal.is_file():
            self.skipTest("v12_valid_calibration_only.mcap not present")
        data = chunked(v12_cal.read_bytes())
        out_dir = Path(tempfile.mkdtemp())
        summary = extract(ForwardOnly(data), out_dir)
        self.assertTrue(summary.accepted)
        meta = json.loads((out_dir / "frames.json").read_text())
        cal = meta["calibration"]
        self.assertIsNotNone(cal)
        self.assertEqual(cal["schema"], "stateaction.capture.Calibration.v1")
        self.assertGreaterEqual(len(cal["revisions"]), 1)
        self.assertEqual(len(cal["revisions"][0]["K_3x3_row_major"]), 9)

    def test_serialize_mcap_calibration_v2_preserves_tier_and_distortion(self):
        cal = _serialize_mcap_calibration(
            [
                {
                    "model": "pinhole",
                    "calibration_tier": "camera2_intrinsic_calibration",
                    "saved_width": 1920,
                    "saved_height": 1080,
                    "first_source_frame_id": "0",
                    "K": [1200.0, 0.0, 960.0, 0.0, 1200.0, 540.0, 0.0, 0.0, 1.0],
                    "source": {
                        "intrinsics_source": "android.lens_intrinsic_calibration"
                    },
                    "distortion": {
                        "state": "reported",
                        "model": "plumb_bob",
                        "coefficient_order": "camera2_k1_k2_k3_p1_p2",
                        "coefficients": [-0.1, 0.02, -0.001, 0.002, -0.003],
                        "measured": False,
                    },
                }
            ]
        )
        assert cal is not None
        self.assertEqual(cal["schema"], "stateaction.capture.Calibration.v2")
        self.assertEqual(cal["calibration_tier"], "camera2_intrinsic_calibration")
        self.assertEqual(cal["source"], "android.lens_intrinsic_calibration")
        self.assertEqual(
            cal["distortion"]["coefficient_order"], "camera2_k1_k2_k3_p1_p2"
        )  # type: ignore[index]

    def test_extracts_in_mcap_calibration_v2_end_to_end(self):
        """Re-encode v12_valid_calibration_only.mcap with Calibration.v2 schema + Camera2
        distortion and verify `extract()` accepts it end to end (SA-168 review P0 #1)."""
        import struct

        v12_cal = GOLDEN / "v1.2" / "v12_valid_calibration_only.mcap"
        cal_v2_schema_bytes = (
            GOLDEN.parent / "Calibration.v2.schema.json"
        ).read_bytes()
        raw_v12 = v12_cal.read_bytes()

        def _rec(op: int, body: bytes) -> bytes:
            return struct.pack("<BQ", op, len(body)) + body

        def _str(s: str) -> bytes:
            b = s.encode()
            return struct.pack("<I", len(b)) + b

        def _bytes(b: bytes) -> bytes:
            return struct.pack("<I", len(b)) + b

        out_parts = [b"\x89MCAP0\r\n"]
        cal_schema_id = None
        cal_channel_id = None
        pos = 8
        while pos < len(raw_v12) - 8:
            op = raw_v12[pos]
            rlen = struct.unpack_from("<Q", raw_v12, pos + 1)[0]
            body = raw_v12[pos + 9 : pos + 9 + rlen]
            pos += 9 + rlen
            if op == 0x03:  # Schema
                sid = struct.unpack_from("<H", body, 0)[0]
                nlen = struct.unpack_from("<I", body, 2)[0]
                sname = body[6 : 6 + nlen].decode()
                if sname == "stateaction.capture.Calibration.v1":
                    cal_schema_id = sid
                    new_body = (
                        struct.pack("<H", sid)
                        + _str("stateaction.capture.Calibration.v2")
                        + _str("jsonschema")
                        + _bytes(cal_v2_schema_bytes)
                    )
                    out_parts.append(_rec(op, new_body))
                    continue
            elif op == 0x04:  # Channel
                cid, sid = struct.unpack_from("<HH", body, 0)
                if sid == cal_schema_id:
                    cal_channel_id = cid
            elif op == 0x05:  # Message
                cid, seq, log_t, pub_t = struct.unpack_from("<HIQQ", body, 0)
                if cid == cal_channel_id:
                    msg = json.loads(body[22:].decode())
                    msg["calibration_tier"] = "camera2_intrinsic_calibration"
                    msg["source_to_saved"]["pixel_center_convention"] = (
                        "camera2_active_array"
                    )
                    msg["distortion"] = {
                        "state": "reported",
                        "model": "plumb_bob",
                        "coefficient_order": "camera2_k1_k2_k3_p1_p2",
                        "coefficients": [-0.08, 0.02, -0.003, 0.001, -0.0005],
                        "measured": False,
                    }
                    new_payload = json.dumps(msg, separators=(",", ":")).encode()
                    new_body = (
                        struct.pack("<HIQQ", cid, seq, log_t, pub_t) + new_payload
                    )
                    out_parts.append(_rec(op, new_body))
                    continue
            elif op == 0x0F:  # DataEnd
                out_parts.append(_rec(op, struct.pack("<I", 0)))
                continue
            out_parts.append(_rec(op, body))
        out_parts.append(b"\x89MCAP0\r\n")
        data_v2 = chunked(b"".join(out_parts))

        out_dir = Path(tempfile.mkdtemp())
        summary = extract(ForwardOnly(data_v2), out_dir)
        self.assertTrue(summary.accepted)
        meta = json.loads((out_dir / "frames.json").read_text())
        cal = meta["calibration"]
        self.assertIsNotNone(cal)
        self.assertEqual(cal["schema"], "stateaction.capture.Calibration.v2")
        self.assertEqual(cal["calibration_tier"], "camera2_intrinsic_calibration")
        self.assertEqual(
            cal["distortion"]["coefficient_order"], "camera2_k1_k2_k3_p1_p2"
        )

    def test_extracts_additive_calibration_v2_from_v11_mcap(self):
        """Android H264CaptureWriter emits additive Calibration.v2 on v1.1 MCAPs (SA-182);
        verify CaptureStream and extract() accept it end-to-end."""
        import struct

        raw_v11 = (GOLDEN / "valid.mcap").read_bytes()
        cal_v2_schema_bytes = (
            GOLDEN.parent / "Calibration.v2.schema.json"
        ).read_bytes()

        def _rec(op: int, body: bytes) -> bytes:
            return struct.pack("<BQ", op, len(body)) + body

        def _str(s: str) -> bytes:
            b = s.encode()
            return struct.pack("<I", len(b)) + b

        def _bytes(b: bytes) -> bytes:
            return struct.pack("<I", len(b)) + b

        out_parts = [b"\x89MCAP0\r\n"]
        frame_channel_id = None
        cal_injected = False
        cal_schema_id = 99
        cal_channel_id = 99
        pos = 8
        while pos < len(raw_v11) - 8:
            op = raw_v11[pos]
            rlen = struct.unpack_from("<Q", raw_v11, pos + 1)[0]
            body = raw_v11[pos + 9 : pos + 9 + rlen]
            pos += 9 + rlen
            if op == 0x04:  # Channel
                cid, _sid = struct.unpack_from("<HH", body, 0)
                tlen = struct.unpack_from("<I", body, 4)[0]
                topic = body[8 : 8 + tlen].decode()
                if topic == "/stateaction/frame_events":
                    frame_channel_id = cid
            elif op == 0x05 and not cal_injected:  # Message
                cid, _seq, log_t, pub_t = struct.unpack_from("<HIQQ", body, 0)
                if cid == frame_channel_id:
                    first_frame = json.loads(body[22:].decode())
                    schema_body = (
                        struct.pack("<H", cal_schema_id)
                        + _str("stateaction.capture.Calibration.v2")
                        + _str("jsonschema")
                        + _bytes(cal_v2_schema_bytes)
                    )
                    channel_body = (
                        struct.pack("<HH", cal_channel_id, cal_schema_id)
                        + _str("/stateaction/calibrations")
                        + _str("json")
                        + struct.pack("<I", 0)
                    )
                    cal_msg = {
                        "recording_id": first_frame["recording_id"],
                        "calibration_id": first_frame["calibration_id"],
                        "stream_id": "rgb",
                        "model": "pinhole",
                        "calibration_tier": "camera2_intrinsic_calibration",
                        "saved_width": 64,
                        "saved_height": 48,
                        "K": [50.0, 0.0, 32.0, 0.0, 50.0, 24.0, 0.0, 0.0, 1.0],
                        "P": [
                            50.0,
                            0.0,
                            32.0,
                            0.0,
                            0.0,
                            50.0,
                            24.0,
                            0.0,
                            0.0,
                            0.0,
                            1.0,
                            0.0,
                        ],
                        "source": {
                            "width": 64,
                            "height": 48,
                            "intrinsics_source": "arcore_image_intrinsics",
                            "value_type": "float32",
                            "K": [50.0, 0.0, 32.0, 0.0, 50.0, 24.0, 0.0, 0.0, 1.0],
                        },
                        "source_to_saved": {
                            "crop": {"left": 0, "top": 0, "width": 64, "height": 48},
                            "scaled_width": 64,
                            "scaled_height": 48,
                            "rotation_cw_degrees": 0,
                            "mirror_horizontal": False,
                            "operation_order": "crop,resize",
                            "pixel_center_convention": "integer_centers",
                            "matrix": [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0],
                        },
                        "distortion": {
                            "state": "not_exposed_by_source",
                            "model": "none",
                            "measured": False,
                        },
                        "first_source_frame_id": first_frame["source_frame_id"],
                        "first_native_timestamp_ns": first_frame["native_timestamp_ns"],
                        "native_clock_id": first_frame["native_clock_id"],
                    }
                    msg_body = (
                        struct.pack("<HIQQ", cal_channel_id, 0, log_t, pub_t)
                        + json.dumps(cal_msg, separators=(",", ":")).encode()
                    )
                    out_parts.append(_rec(0x03, schema_body))
                    out_parts.append(_rec(0x04, channel_body))
                    out_parts.append(_rec(0x05, msg_body))
                    cal_injected = True
            elif op == 0x0F:  # DataEnd
                out_parts.append(_rec(op, struct.pack("<I", 0)))
                continue
            out_parts.append(_rec(op, body))
        self.assertTrue(cal_injected)
        out_parts.append(b"\x89MCAP0\r\n")
        data_v11_cal = chunked(b"".join(out_parts))

        out_dir = Path(tempfile.mkdtemp())
        summary = extract(ForwardOnly(data_v11_cal), out_dir)
        self.assertTrue(summary.accepted)
        meta = json.loads((out_dir / "frames.json").read_text())
        cal = meta["calibration"]
        self.assertIsNotNone(cal)
        self.assertEqual(cal["schema"], "stateaction.capture.Calibration.v2")
        self.assertEqual(cal["calibration_tier"], "camera2_intrinsic_calibration")
        self.assertEqual(cal["distortion"]["state"], "not_exposed_by_source")

    def test_propagates_a_truncated_source_without_writing_a_false_success(self):
        data = chunked((GOLDEN / "valid.mcap").read_bytes())
        out_dir = Path(tempfile.mkdtemp())
        with self.assertRaises(CaptureStreamError):
            extract(ForwardOnly(data[: len(data) - 20]), out_dir)
        # No frames.json: a truncated source must never look like a complete, accepted extract.
        self.assertFalse((out_dir / "frames.json").exists())

    def test_a_rejected_re_extract_never_overwrites_an_accepted_pair(self):
        # Plan-review finding: extracting twice into the same out_dir used to open frames.raw
        # in "wb" mode unconditionally, so a SECOND, rejected extract attempt overwrote the
        # FIRST accepted run's raw bytes while leaving its frames.json untouched — a mismatched
        # pair (new pixels, old ids/timestamps) a downstream reader would silently trust.
        data = chunked((GOLDEN / "valid.mcap").read_bytes())
        out_dir = Path(tempfile.mkdtemp())
        extract(ForwardOnly(data), out_dir)
        original_raw = (out_dir / "frames.raw").read_bytes()
        original_json = (out_dir / "frames.json").read_bytes()

        with self.assertRaises(CaptureStreamError):
            extract(ForwardOnly(data[: len(data) - 20]), out_dir)

        self.assertEqual((out_dir / "frames.raw").read_bytes(), original_raw)
        self.assertEqual((out_dir / "frames.json").read_bytes(), original_json)
        # No leftover .tmp files either.
        self.assertEqual(
            sorted(p.name for p in out_dir.iterdir()), ["frames.json", "frames.raw"]
        )


if __name__ == "__main__":
    unittest.main()
