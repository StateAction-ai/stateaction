import json
import math
import unittest
from pathlib import Path

from stateaction_contracts.hand_observations import (
    decode_hand_observations,
    encode_hand_observations,
)
from stateaction_contracts.hand_observations_pb2 import HandObservations


class HandObservationsWireTests(unittest.TestCase):
    def test_published_model_relative_and_metric_documents_roundtrip(self):
        fixture = (
            Path(__file__).resolve().parents[2]
            / "conformance/fixtures/contracts/artifacts.hand-observations.v1.json"
        )
        spaces = set()
        for case in json.loads(fixture.read_bytes())["cases"]:
            if not case["expect"]["valid"]:
                continue
            with self.subTest(case=case["name"]):
                payload = case["input"]
                document = (
                    json.loads((fixture.parents[1] / payload["file"]).read_bytes())
                    if "file" in payload
                    else payload["document"]
                )
                expected = decode_hand_observations(json.dumps(document).encode())
                wire = encode_hand_observations(document)
                self.assertEqual(decode_hand_observations(wire), expected)
                spaces.update(
                    hand["points_3d"]["space"]
                    for frame in document["frames"]
                    for hand in frame["hands"]
                )
        self.assertEqual(spaces, {"model_relative", "camera_metric"})

    def test_rejects_nonfinite_coordinates_partial_points_and_visibility_claims(self):
        fixture = (
            Path(__file__).resolve().parents[2]
            / "conformance/fixtures/artifacts/hand-observations.v1.json"
        )
        wire = encode_hand_observations(json.loads(fixture.read_bytes()))
        for field in ("nonfinite", "partial", "visibility", "missing-score"):
            with self.subTest(field=field):
                message = HandObservations.FromString(wire)
                hand = message.frames[0].hands[0]
                if field == "nonfinite":
                    hand.image_landmarks_px[0].x = math.inf
                elif field == "partial":
                    hand.image_landmarks_px[0].ClearField("x")
                elif field == "visibility":
                    hand.visibility = "visible"
                else:
                    hand.ClearField("handedness_score")
                with self.assertRaisesRegex(
                    ValueError, "Invalid binary hand observations"
                ):
                    decode_hand_observations(message.SerializeToString())
