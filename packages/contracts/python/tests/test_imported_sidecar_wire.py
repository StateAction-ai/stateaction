import json
import unittest
from pathlib import Path

from stateaction_contracts.captions import encode_captions, validate_captions
from stateaction_contracts.hand_presence import (
    encode_hand_presence,
    validate_hand_presence,
)
from stateaction_contracts.segments import encode_segments, validate_segments

FIXTURES = (
    Path(__file__).resolve().parents[2] / "conformance" / "fixtures" / "contracts"
)


class ImportedSidecarWireTest(unittest.TestCase):
    def test_projection_preserves_null_evidence_and_splits_imported_from_live(self):
        for artifact, encode, validate in (
            ("segments", encode_segments, validate_segments),
            ("captions", encode_captions, validate_captions),
            ("hand-presence", encode_hand_presence, validate_hand_presence),
        ):
            with self.subTest(artifact=artifact):
                path = FIXTURES / f"artifacts.{artifact}.v2.json"
                cases = json.loads(path.read_bytes())["cases"]
                doc = next(
                    case["input"]["document"]
                    for case in cases
                    if case["expect"]["valid"]
                )
                doc["producer"]["engine"] = {"name": None, "version": None}
                doc["producer"]["gpu"] = {"requested_type": None, "observed_type": None}
                binary = encode(doc, imported=True)
                self.assertEqual(validate(binary, imported=True).value, doc)
                self.assertEqual(
                    validate(json.dumps(doc).encode(), imported=True).value, doc
                )
                self.assertEqual(validate(binary).code, "unsupported_version")
