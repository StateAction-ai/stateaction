import io
import json
import os
import sys
import unittest
import zlib
from pathlib import Path
from unittest.mock import MagicMock, patch

from stateaction_contracts.node_process import (
    decode_bootstrap,
    decode_result,
    encode_bootstrap,
    encode_modal_bootstrap,
    encode_result,
    result_from_log_line,
)

from stateaction_processing import graph_container, graph_worker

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
RAW_RECEIPT = b"\x0a\x01r\xa0\x06\x01"


class ProcessHandoffTests(unittest.TestCase):
    def run_local(self, payload):
        binary_output = io.BytesIO()
        output = io.TextIOWrapper(binary_output, encoding="utf-8")
        with (
            patch.dict(
                os.environ,
                {"APP_ENV": "local", "STATEACTION_THREADED_ISOLATION_FD": "3"},
            ),
            patch.object(sys, "argv", ["graph-worker", "local-test"]),
            patch.object(sys, "stdin", io.TextIOWrapper(io.BytesIO(payload))),
            patch.object(sys, "stdout", output),
            patch.object(graph_worker, "confirm_local_isolation") as isolate,
            patch.object(
                graph_worker,
                "run_graph_worker",
                return_value=("protobuf", RAW_RECEIPT, []),
            ) as execute,
        ):
            status = graph_worker.main()
            isolate.assert_called_once_with(allow_threads=True)
        output.flush()
        return status, binary_output.getvalue(), execute

    def test_local_worker_uses_framed_stdin_and_keeps_nested_receipt_bytes(self):
        status, line, execute = self.run_local(encode_bootstrap(BOOTSTRAP))
        self.assertEqual(status, 0)
        self.assertEqual(execute.call_args.args[:2], (BOOTSTRAP, "local-test"))
        self.assertEqual(execute.call_args.kwargs, {"backend": "local"})
        self.assertEqual(result_from_log_line(line.rstrip(b"\n")), (RAW_RECEIPT, []))
        self.assertNotIn(BOOTSTRAP["bootstrapToken"].encode(), line)

    def test_local_worker_keeps_the_legacy_result_for_legacy_stdin(self):
        status, line, _ = self.run_local(json.dumps(BOOTSTRAP).encode())
        self.assertEqual(status, 0)
        self.assertEqual(
            json.loads(line),
            {"stateactionNodeResult": {"receiptBase64": "CgFyoAYB", "files": []}},
        )

    def test_malformed_typed_bootstrap_is_scrubbed_without_running_the_node(self):
        status, line, execute = self.run_local(
            b"\x00SANB\xff" + BOOTSTRAP["bootstrapToken"].encode()
        )
        self.assertEqual(status, 1)
        self.assertEqual(json.loads(line), {"stateactionNodeError": "node_failed"})
        execute.assert_not_called()

    def test_modal_wrapper_keeps_call_fence_and_typed_result_under_both_carriers(self):
        for nested in (RAW_RECEIPT, RAW_RECEIPT * 1024):
            with self.subTest(size=len(nested)):

                def spawn(command, **kwargs):
                    self.assertEqual(command[-2], "fc-ExactCall")
                    process = MagicMock(pid=99999, returncode=0)

                    def communicate(payload, *, timeout):
                        self.assertTrue(0 < timeout <= 10)
                        self.assertEqual(
                            decode_bootstrap(payload), {**MODAL, "observedGpu": None}
                        )
                        Path(command[-1]).write_bytes(encode_result(nested, []))
                        return None, None

                    process.communicate.side_effect = communicate
                    return process

                argument = encode_modal_bootstrap(MODAL)
                with (
                    patch.object(
                        graph_container, "container_facts", return_value=None
                    ) as verify,
                    patch.object(
                        graph_container.subprocess, "Popen", side_effect=spawn
                    ),
                    patch.object(graph_container, "reap_group") as reap,
                ):
                    result = graph_container.run_graph_bootstrap(
                        argument,
                        "fc-ExactCall",
                        module=MODAL["module"],
                        budget_seconds=10,
                    )
                verify.assert_called_once_with(MODAL, MODAL["module"], os.environ)
                reap.assert_called_once_with(99999)
                self.assertEqual(result["functionCallId"], "fc-ExactCall")
                self.assertEqual(result["exitCode"], 0)
                carrier = result["receipt"]
                payload = (
                    zlib.decompress(carrier["zlib"])
                    if len(nested) > 4096
                    else carrier["protobuf"]
                )
                self.assertEqual(decode_result(payload), (nested, []))
