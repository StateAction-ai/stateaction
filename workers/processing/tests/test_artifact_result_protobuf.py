import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from google.protobuf.json_format import ParseDict
from stateaction_contracts.result_manifest_pb2 import GraphResultManifest

from stateaction_processing.artifact_reader import ArtifactError, open_result

_FIXTURE = (
    Path(__file__).resolve().parents[3]
    / "packages/contracts/conformance/fixtures/contracts/artifacts.processing-result.v8.json"
)


class GraphResultReaderTest(unittest.TestCase):
    def test_open_result_checks_protobuf_and_historical_manifest_bytes(self):
        doc = json.loads(_FIXTURE.read_bytes())["cases"][0]["input"]["document"]
        legacy = json.dumps(doc).encode()
        plan = doc["clip_plan"]
        del plan["schema"], plan["error_code"]
        del plan["producer"]["weights_sha256"], plan["producer"]["gpu_type"]
        del plan["spans"][0]["kind"]
        nodes = [
            {
                **{key: value for key, value in node.items() if value is not None},
                "counts": [
                    {"name": name, "value": value}
                    for name, value in node["counts"].items()
                ],
            }
            for node in doc["nodes"]
        ]
        message = ParseDict(
            {
                **{
                    key: doc[key]
                    for key in (
                        "job_id",
                        "recording_id",
                        "source_manifest_sha256",
                        "recipe_id",
                        "recipe_sha256",
                    )
                },
                "kind": "stateaction.processing_result",
                "nodes": nodes,
                "recording": {"clip_plan": plan},
            },
            GraphResultManifest(),
        )
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "result-manifest.json"
            for body in (legacy, message.SerializeToString()):
                path.write_bytes(body)
                result = open_result(directory, require_contracts=True)
                self.assertEqual(result.manifest, json.loads(legacy))
                self.assertEqual(
                    result.manifest_sha256, hashlib.sha256(body).hexdigest()
                )

            message.recording.clip_plan.spans[0].ClearField("start_ordinal")
            path.write_bytes(message.SerializeToString())
            with self.assertRaisesRegex(ArtifactError, "E_CONTRACT_VIOLATION"):
                open_result(directory, require_contracts=True)
