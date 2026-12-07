import json
import unittest
from pathlib import Path

from stateaction_contracts.captions import MAX_BYTES, encode_captions, validate_captions
from stateaction_contracts.captions_pb2 import CaptionsArtifact

FIXTURE = (
    Path(__file__).resolve().parents[2]
    / "conformance/fixtures/contracts/artifacts.captions.v1.json"
)


def _fixture():
    return json.loads(FIXTURE.read_bytes())["cases"][0]["input"]["document"]


class CaptionsWireTests(unittest.TestCase):
    def test_exact_pin_and_each_outcome_roundtrip(self):
        document = _fixture()
        wire = encode_captions(document)
        message = CaptionsArtifact.FromString(wire)
        self.assertEqual(message.segments_sha256, document["segments_sha256"])
        self.assertEqual(
            [row.WhichOneof("outcome") for row in message.rows],
            [row["status"] for row in document["rows"]],
        )
        self.assertEqual(validate_captions(wire).value, document)
        self.assertEqual(
            validate_captions(json.dumps(document).encode()).value, document
        )

    def test_rejects_missing_outcome_reason_and_noncanonical_derived_fields(self):
        wire = encode_captions(_fixture())
        for mode in ("outcome", "reason", "derived"):
            with self.subTest(mode=mode):
                message = CaptionsArtifact.FromString(wire)
                if mode == "outcome":
                    message.rows[0].ClearField("complete")
                elif mode == "reason":
                    next(
                        row.failed
                        for row in message.rows
                        if row.WhichOneof("outcome") == "failed"
                    ).ClearField("error_code")
                else:
                    message.rows[0].complete.derived.steps[0] = "invented step"
                self.assertFalse(validate_captions(message.SerializeToString()).valid)
        self.assertFalse(validate_captions(wire[:-1]).valid)
        self.assertEqual(
            validate_captions(b" " * (MAX_BYTES + 1)).code, "payload_too_large"
        )
