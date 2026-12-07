import json
import unittest
from pathlib import Path

from stateaction_contracts.clip_plan import (
    MAX_BYTES,
    decode_clip_plan,
    encode_clip_plan,
)
from stateaction_contracts.result_manifest_pb2 import ClipPlanArtifact


class ClipPlanWireTest(unittest.TestCase):
    def plan(self):
        fixture = (
            Path(__file__).resolve().parents[2]
            / "conformance/fixtures/contracts/artifacts.processing-result.v8.json"
        )
        return json.loads(fixture.read_bytes())["cases"][0]["input"]["document"][
            "clip_plan"
        ]

    def test_retained_json_and_binary_keep_exact_coordinates_and_failed_state(self):
        plan = self.plan()
        plan["state"] = "failed"
        plan["error_code"] = "native_remux_failed"
        plan["spans"][0]["first_source_frame_id"] = "9007199254740993"
        plan["producer"]["gpu_type"] = None
        historical = json.dumps(plan, indent=2).encode()
        encoded = encode_clip_plan(plan)
        self.assertEqual(decode_clip_plan(historical), plan)
        self.assertEqual(decode_clip_plan(encoded), plan)
        self.assertEqual(
            ClipPlanArtifact.FromString(encoded).plan.spans[0].first_source_frame_id,
            9007199254740993,
        )
        self.assertEqual(encode_clip_plan(plan), encoded)
        with self.assertRaisesRegex(ValueError, "byte limit"):
            decode_clip_plan(bytes(MAX_BYTES + 1))

    def test_exclusion_evidence_uses_exact_variants_and_rejects_duplicate_names(self):
        plan = self.plan()
        plan["mode"] = "apply"
        first = plan["spans"][0]
        first.update(
            end_ordinal=1,
            last_source_frame_id=first["first_source_frame_id"],
            end_ts_ns=first["start_ts_ns"],
        )
        plan["spans"].append(
            {
                "kind": "excluded",
                "start_ordinal": 1,
                "end_ordinal": 3,
                "first_source_frame_id": "9007199254740993",
                "last_source_frame_id": "9007199254740995",
                "start_ts_ns": "9223372036854300000",
                "end_ts_ns": "9223372036854600000",
                "reason": "idle",
                "filter_version": plan["filter_version"],
                "signals": {
                    "absent": None,
                    "moving": False,
                    "offset": -9007199254740991,
                    "confidence": "0.1",
                },
                "thresholds": {"offset": 0},
            }
        )
        data = encode_clip_plan(plan)
        self.assertEqual(decode_clip_plan(data), plan)
        message = ClipPlanArtifact.FromString(data)
        signals = message.plan.spans[1].exclusion.signals
        signals.append(signals[0])
        with self.assertRaisesRegex(ValueError, "Duplicate clip-plan parameter"):
            decode_clip_plan(message.SerializeToString())
