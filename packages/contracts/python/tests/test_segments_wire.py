import json
import unittest
from pathlib import Path

from stateaction_contracts import segment_id
from stateaction_contracts.segments import encode_segments, validate_segments
from stateaction_contracts.segments_pb2 import SegmentsArtifact

FIXTURE = (
    Path(__file__).resolve().parents[2]
    / "conformance/fixtures/contracts/artifacts.segments.v1.json"
)


def _fixture():
    return json.loads(FIXTURE.read_bytes())["cases"][0]["input"]["document"]


class SegmentsWireTests(unittest.TestCase):
    def test_exact_native_ids_timestamps_and_failed_windows_roundtrip(self):
        document = _fixture()
        refs = (
            [ref for row in document["rows"] for ref in (row["start"], row["end"])]
            + [
                ref
                for span in document["windows"]["failed_core_spans"]
                for ref in (span["start"], span["end"])
            ]
            + [
                ref
                for window in document["windows"]["failed"]
                for ref in (window["core_start"], window["core_end"])
            ]
        )
        for ref in refs:
            if ref["source_frame_id"] is not None:
                for key in ("source_frame_id", "timestamp_ns"):
                    ref[key] = str(int(ref[key]) + 2**53)
        producer = document["producer"]
        for row in document["rows"]:
            row["segment_id"] = segment_id(
                document["source_manifest_sha256"],
                f"{producer['module_id']}@{producer['module_version']}",
                producer["params_sha256"],
                row["start"]["source_frame_id"],
                row["end"]["source_frame_id"],
            )
        producer["decoding_params"]["nullable_example"] = None
        wire = encode_segments(document)
        historical = json.dumps(document).encode()
        self.assertNotEqual(wire, historical)
        self.assertEqual(validate_segments(wire).value, document)
        self.assertEqual(validate_segments(historical).value, document)

    def test_rejects_missing_exact_frame_and_duplicate_parameters(self):
        wire = encode_segments(_fixture())
        missing = SegmentsArtifact.FromString(wire)
        missing.rows[0].start.ClearField("timestamp_ns")
        duplicate = SegmentsArtifact.FromString(wire)
        duplicate.producer.decoding_params.add().CopyFrom(
            duplicate.producer.decoding_params[0]
        )
        self.assertFalse(validate_segments(missing.SerializeToString()).valid)
        self.assertFalse(validate_segments(duplicate.SerializeToString()).valid)
        self.assertFalse(validate_segments(wire[:-1]).valid)
