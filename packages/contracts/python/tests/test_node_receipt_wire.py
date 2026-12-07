import json
import unittest
from hashlib import sha256
from pathlib import Path

from stateaction_contracts.node_receipt import (
    MAX_BYTES,
    decode_node_receipt,
    encode_node_receipt,
)
from stateaction_contracts.node_receipt_pb2 import NodeReceipt

FIXTURE = Path(__file__).resolve().parents[2] / "conformance/recipe-node-receipt.json"


class NodeReceiptWireTests(unittest.TestCase):
    def test_original_bytes_are_the_commitment_for_both_formats(self):
        historical = FIXTURE.read_bytes()
        receipt = decode_node_receipt(historical)
        encoded = encode_node_receipt(receipt.receipt)
        binary = decode_node_receipt(encoded)
        self.assertEqual(receipt.encoding, "json")
        self.assertEqual(receipt.sha256, sha256(historical).hexdigest())
        self.assertEqual(binary.encoding, "protobuf")
        self.assertEqual(binary.sha256, sha256(encoded).hexdigest())
        self.assertEqual(binary.receipt, receipt.receipt)
        self.assertNotEqual(receipt.sha256, binary.sha256)
        with_unknown = encoded + bytes((0xA0, 0x06, 0x01))
        self.assertEqual(decode_node_receipt(with_unknown).receipt, receipt.receipt)
        self.assertNotEqual(decode_node_receipt(with_unknown).sha256, binary.sha256)

    def test_typed_evidence_preserves_nulls_true_zero_and_exact_uint64(self):
        receipt = json.loads(FIXTURE.read_bytes())
        encoded = encode_node_receipt(receipt)
        wire = NodeReceipt.FromString(encoded)
        self.assertEqual(wire.hand_metadata.clips[0].source_end_ns, 9223372036854775807)
        self.assertEqual(wire.outputs[0].files[0].size_bytes, 4294967297)
        self.assertEqual(wire.hand_metadata.checks[0].measurements.entries[1].value, 0)
        self.assertTrue(wire.observed_gpu_null)
        self.assertTrue(wire.binding.gpu_null)
        receipt["counts"] = {"no_hand": 0, "frames": 5}
        self.assertEqual(encode_node_receipt(receipt), encoded)
        del receipt["observedGpu"]
        del receipt["binding"]["gpu"]
        self.assertEqual(
            decode_node_receipt(encode_node_receipt(receipt)).receipt, receipt
        )

    def test_bounds_duplicate_names_and_noncanonical_null_markers(self):
        with self.assertRaisesRegex(ValueError, "byte limit"):
            decode_node_receipt(bytes(MAX_BYTES + 1))
        message = NodeReceipt.FromString(
            encode_node_receipt(json.loads(FIXTURE.read_bytes()))
        )
        message.counts.append(message.counts[0])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            decode_node_receipt(message.SerializeToString())
        del message.counts[-1]
        message.counts[0].value = 9007199254740993
        with self.assertRaisesRegex(ValueError, "published bound"):
            decode_node_receipt(message.SerializeToString())
        message.counts[0].value = 5
        message.observed_gpu_null = False
        with self.assertRaisesRegex(ValueError, "explicit null"):
            decode_node_receipt(message.SerializeToString())
