import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

from google.protobuf.json_format import ParseDict
from stateaction_contracts import request_sha256
from stateaction_contracts.compiled_graph import compiled_graph_to_wire
from stateaction_contracts.graph_claim_pb2 import GraphClaim, GraphGrant
from stateaction_contracts.recipe_graph import RecipeRefused
from stateaction_contracts.validate import ContractViolation

from stateaction_processing.graph_worker import decode_graph_grant, run_graph_worker
from stateaction_processing.hand_pose_cpu_v1 import ApiError


class GraphWorkerClaimTests(unittest.TestCase):
    def test_claim_uses_one_binary_post_even_if_grant_is_uncertain(self):
        job_id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
        token = "sa_svc_" + "t" * 43
        nonce = "n" * 43
        for status in (200, 503):
            with self.subTest(status=status):
                requests = []

                class Handler(BaseHTTPRequestHandler):
                    def log_message(self, *args):
                        pass

                    def do_POST(self):
                        requests.append(
                            (
                                self.path,
                                self.headers["Authorization"],
                                self.headers["Content-Type"],
                                self.headers["Accept"],
                                self.rfile.read(int(self.headers["Content-Length"])),
                            )
                        )
                        self.send_response(status)
                        self.send_header(
                            "Content-Type",
                            "application/x-protobuf"
                            if status == 200
                            else "application/json",
                        )
                        self.end_headers()
                        if status == 503:
                            self.wfile.write(
                                b'{"error":{"code":"provider_unavailable"}}'
                            )

                with HTTPServer(("127.0.0.1", 0), Handler) as server:
                    thread = threading.Thread(target=server.serve_forever, daemon=True)
                    thread.start()
                    try:
                        bootstrap = {
                            "apiUrl": f"http://127.0.0.1:{server.server_port}",
                            "jobId": job_id,
                            "nodeId": "source_span",
                            "bindingSha256": "a" * 64,
                            "bootstrapToken": token,
                        }
                        expected_error = (
                            ContractViolation if status == 200 else ApiError
                        )
                        with (
                            patch(
                                "stateaction_processing.graph_worker.token_urlsafe",
                                return_value=nonce,
                            ),
                            self.assertRaises(expected_error) as failure,
                        ):
                            run_graph_worker(bootstrap, "local-run", Path("."))
                    finally:
                        server.shutdown()
                        thread.join()
                if status == 200:
                    self.assertEqual(failure.exception.contract, "jobs.graph-grant.v1")
                else:
                    self.assertEqual(failure.exception.code, "provider_unavailable")
                self.assertEqual(len(requests), 1)
                path, authorization, content_type, accept, body = requests[0]
                self.assertEqual(path, f"/internal/v1/jobs/{job_id}/graph/claim")
                self.assertTrue(authorization == "Bearer " + token)
                self.assertEqual(content_type, "application/x-protobuf")
                self.assertEqual(accept, "application/x-protobuf")
                self.assertEqual(
                    GraphClaim.FromString(body),
                    GraphClaim(
                        node_id="source_span",
                        invocation_nonce=nonce,
                        execution_ref="local-run",
                        backend="local",
                        binding_sha256="a" * 64,
                    ),
                )

    def test_grant_projects_simulation_clip_producers_and_canonical_integers(self):
        source_range = {
            "kind": "clip",
            "start_ordinal": 0,
            "end_ordinal": 2,
            "first_source_frame_id": "9007199254740993",
            "last_source_frame_id": "9007199254740994",
            "start_ts_ns": "0",
            "end_ts_ns": "9223372036854775807",
        }
        simulation = {
            "qualification": "simulation_only",
            "mappedTimelineSemantics": "simulation_transport_only",
            "productionQualified": False,
            "provenance": {
                "camera": {"status": "known", "label": "fixture-camera"},
                "encoder": {"status": "unknown"},
                "clock": {"status": "known", "label": "fixture-clock"},
            },
        }
        task = {
            "schemaVersion": 6,
            "jobId": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
            "targetId": "eeeeeeee-bbbb-4ccc-8ddd-aaaaaaaaaaaa",
            "profileRevision": "test-1",
            "kind": "clip_pipeline",
            "sourceManifestSha256": "a" * 64,
            "rgbProfile": "h264_mcap_simulation_v1",
            "simulation": simulation,
            "recipeSha256": "b" * 64,
            "clip": {
                "id": "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaaaa",
                "planVersion": 1,
                "planSha256": "c" * 64,
                "sourceRange": source_range,
            },
            "recipeRef": "test@1",
            "sourceSeconds": 2,
        }
        file = {
            "fileId": "eeeeeeee-bbbb-4ccc-8ddd-eeeeeeeeeeee",
            "sha256": "c" * 64,
            "sizeBytes": "107374182400",
            "readUrl": "http://127.0.0.1/fixture",
        }
        binding = {
            "gpu": None,
            "integers": [0, -7, 9007199254740991],
            "nested": {"enabled": True},
        }
        path = (
            Path(__file__).resolve().parents[3]
            / "recipes/compiled/cpu_hand_canary.json"
        )
        graph = json.loads(path.read_bytes())
        task["recipeRef"] = graph["recipe"]
        task["recipeSha256"] = graph["recipeSha256"]
        doc = {
            "requestId": "fixture-request",
            "task": task,
            "binding": binding,
            "source": file,
            "clipPlan": file,
            "producerFiles": {
                "input": {"files": {"video": file}},
                "empty": {"files": {}},
            },
            "deadline": "2026-12-06T00:00:00.123456Z",
            "uploadToken": "sa_svc_" + "v" * 43,
        }
        message = ParseDict(doc, GraphGrant())
        message.compiled_graph.CopyFrom(compiled_graph_to_wire(graph))
        parsed = decode_graph_grant(message.SerializeToString())
        expected_task = {
            **task,
            "simulation": {
                "schema": "stateaction.simulation_provenance.v1",
                **simulation,
            },
        }
        self.assertEqual(request_sha256(parsed["task"]), request_sha256(expected_task))
        self.assertEqual(request_sha256(parsed["binding"]), request_sha256(binding))
        self.assertEqual(request_sha256(parsed["graph"]), request_sha256(graph))
        self.assertIs(type(parsed["binding"]["integers"][0]), int)
        self.assertEqual(parsed["clipPlan"]["sizeBytes"], file["sizeBytes"])
        self.assertEqual(
            parsed["producerFiles"]["input"]["video"]["sizeBytes"], file["sizeBytes"]
        )
        self.assertEqual(parsed["producerFiles"]["empty"], {})
        self.assertEqual(parsed["deadline"], doc["deadline"])
        missing = GraphGrant()
        missing.CopyFrom(message)
        missing.ClearField("compiled_graph")
        with self.assertRaises(ContractViolation):
            decode_graph_grant(missing.SerializeToString())
        message.task.clip.source_range.ClearField("start_ordinal")
        with self.assertRaises(ContractViolation):
            decode_graph_grant(message.SerializeToString())

    def test_grant_refuses_payload_beyond_published_limit(self):
        with self.assertRaisesRegex(RecipeRefused, "node_grant_too_large"):
            decode_graph_grant(bytes(1024 * 1024 + 1))
