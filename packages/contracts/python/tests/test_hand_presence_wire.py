import json
import unittest
from pathlib import Path

from stateaction_contracts.hand_presence import (
    MAX_BYTES,
    encode_hand_presence,
    validate_hand_presence,
)
from stateaction_contracts.hand_presence_pb2 import HandPresenceArtifact

FIXTURE = (
    Path(__file__).resolve().parents[2]
    / "conformance/fixtures/contracts/artifacts.hand-presence.v1.json"
)


def _fixture():
    return json.loads(FIXTURE.read_bytes())["cases"][0]["input"]["document"]


class HandPresenceWireTests(unittest.TestCase):
    def test_exact_coordinates_and_failed_evidence_roundtrip(self):
        document = _fixture()
        for lane in document["lanes"].values():
            for span in lane:
                for ref in (span["start"], span["end"]):
                    if ref["source_frame_id"] is not None:
                        for key in ("source_frame_id", "timestamp_ns"):
                            ref[key] = str(int(ref[key]) + 2**53)
        expected_states = {
            span["state"] for lane in document["lanes"].values() for span in lane
        }
        self.assertEqual(expected_states, {"present", "no_hand", "failed"})
        wire = encode_hand_presence(document)
        self.assertEqual(validate_hand_presence(wire).value, document)
        self.assertEqual(
            validate_hand_presence(json.dumps(document).encode()).value, document
        )

    def test_rejects_unknown_state_missing_frames_and_missing_end(self):
        wire = encode_hand_presence(_fixture())
        for field in ("state", "frames", "end"):
            with self.subTest(field=field):
                message = HandPresenceArtifact.FromString(wire)
                message.lanes.left[0].ClearField(field)
                self.assertFalse(
                    validate_hand_presence(message.SerializeToString()).valid
                )
        self.assertFalse(validate_hand_presence(wire[:-1]).valid)
        self.assertEqual(
            validate_hand_presence(b" " * (MAX_BYTES + 1)).code, "payload_too_large"
        )
