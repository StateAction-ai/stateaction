import unittest

from stateaction_contracts.node_process import (
    BOOTSTRAP_HEADER,
    MODAL_BOOTSTRAP_MAX_BYTES,
    MODAL_BOOTSTRAP_PREFIX,
    RESULT_HEADER,
    RESULT_MAX_BYTES,
    decode_bootstrap,
    decode_modal_bootstrap,
    decode_result,
    encode_bootstrap,
    encode_modal_bootstrap,
    encode_result,
    result_from_log_line,
    result_log_line,
)
from stateaction_contracts.node_process_pb2 import NodeResult

BOOTSTRAP = {
    "apiUrl": "http://127.0.0.1:3000",
    "jobId": "00000000-0000-4000-8000-000000000037",
    "nodeId": "track_hands",
    "recipeSha256": "a" * 64,
    "bindingSha256": "b" * 64,
    "bootstrapToken": "sa_svc_" + "c" * 43,
}
MODAL = {
    **BOOTSTRAP,
    "apiUrl": "https://stateaction.invalid",
    "schemaVersion": 1,
    "module": "hand_pose_cpu@1",
    "codeRevision": "a" * 40,
    "imageSha256": "d" * 64,
    "paramsSha256": "e" * 64,
    "gpu": None,
    "functionId": "fu-Bound",
    "runtimeDefinitionSha256": "f" * 64,
    "nodeDeadline": "2099-01-01T00:00:00.000Z",
}
FILES = [
    {
        "port": "poses",
        "logicalFile": "rrd_0",
        "name": "rrd_0.rrd",
        "fileId": "00000000-0000-4000-8000-000000000041",
    }
]


class NodeProcessTests(unittest.TestCase):
    def test_bootstrap_round_trip_and_gpu_presence(self):
        for value in (
            BOOTSTRAP,
            MODAL,
            {**MODAL, "observedGpu": None},
            {**MODAL, "gpu": "H100", "observedGpu": "NVIDIA H100 80GB HBM3"},
        ):
            self.assertEqual(decode_bootstrap(encode_bootstrap(value)), value)
        self.assertEqual(decode_modal_bootstrap(encode_modal_bootstrap(MODAL)), MODAL)

    def test_bootstrap_requires_framing_and_bounds_without_echoing_secrets(self):
        for raw in (
            b"{}",
            BOOTSTRAP_HEADER,
            encode_bootstrap(BOOTSTRAP) + bytes(32768),
            BOOTSTRAP_HEADER + b"\xff",
        ):
            with self.assertRaisesRegex(ValueError, "Invalid node bootstrap"):
                decode_bootstrap(raw)
        with self.assertRaisesRegex(ValueError, "^Invalid node bootstrap$"):
            encode_bootstrap({**BOOTSTRAP, "bootstrapToken": "malformed-sensitive"})
        with self.assertRaises(ValueError):
            encode_modal_bootstrap({**MODAL, "observedGpu": None})
        for argument in (
            MODAL_BOOTSTRAP_PREFIX + "A" * MODAL_BOOTSTRAP_MAX_BYTES,
            MODAL_BOOTSTRAP_PREFIX + "!!",
            encode_modal_bootstrap(MODAL) + "=",
        ):
            with self.assertRaises(ValueError):
                decode_modal_bootstrap(argument)

    def test_result_preserves_nested_raw_bytes(self):
        for raw in (b" {\n}\n", b"\x00opaque\xa0\x06\x01"):
            wire = encode_result(raw, FILES)
            self.assertEqual(decode_result(wire), (raw, FILES))
            self.assertEqual(result_from_log_line(result_log_line(wire)), (raw, FILES))

    def test_result_rejects_malformed_and_oversize_frames_and_fields(self):
        for frame in (
            b"{}",
            RESULT_HEADER,
            RESULT_HEADER + b"\xff",
            RESULT_HEADER + bytes(RESULT_MAX_BYTES),
        ):
            with self.assertRaises(ValueError):
                decode_result(frame)
        for files in ([{**FILES[0], "fileId": "short"}], FILES * 2001):
            with self.assertRaises(ValueError):
                encode_result(b"x", files)
        with self.assertRaises(ValueError):
            encode_result(bytes(524289), FILES)
        with self.assertRaises(ValueError):
            result_log_line(bytes(RESULT_MAX_BYTES))
        with self.assertRaises(ValueError):
            result_from_log_line(b"stateactionNodeResult:!!")
        result = NodeResult(receipt=b"x")
        for _ in range(2001):
            result.files.add()
        with self.assertRaisesRegex(ValueError, "inventory"):
            decode_result(RESULT_HEADER + result.SerializeToString())
