import asyncio
import json
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from google.protobuf.json_format import ParseDict
from stateaction_contracts import request_sha256
from stateaction_contracts.compiled_graph import compiled_graph_to_wire
from stateaction_contracts.graph_claim_pb2 import GraphRun
from stateaction_controller.api import AmbiguousApiError, JobsApi

_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
_SHA = "a" * 64
_TIME = "2026-12-06T00:00:00.123456Z"
_MEDIA_TYPE = "application/x-protobuf"


def _get(handler):
    async def run():
        transport = httpx.MockTransport(handler)
        client_type = httpx.AsyncClient
        with patch(
            "stateaction_controller.api.httpx.AsyncClient",
            side_effect=lambda **kw: client_type(transport=transport, **kw),
        ):
            api = JobsApi("http://127.0.0.1", "fixture", loopback=True)
        try:
            return await api.graph(_ID)
        finally:
            await api.close()

    return asyncio.run(run())


def _snapshot():
    path = Path(__file__).resolve().parents[3] / "recipes/compiled/cpu_hand_canary.json"
    graph = json.loads(path.read_bytes())
    task = {
        "schemaVersion": 6,
        "jobId": _ID,
        "targetId": _ID,
        "profileRevision": "test-1",
        "kind": "clip_pipeline",
        "sourceManifestSha256": _SHA,
        "rgbProfile": "h264_mcap_simulation_v1",
        "recipeSha256": graph["recipeSha256"],
        "recipeRef": graph["recipe"],
        "sourceSeconds": 2,
        "clip": {
            "id": _ID,
            "planVersion": 1,
            "planSha256": _SHA,
            "sourceRange": {
                "kind": "clip",
                "start_ordinal": 0,
                "end_ordinal": 2,
                "first_source_frame_id": "9007199254740993",
                "last_source_frame_id": "9007199254740994",
                "start_ts_ns": "0",
                "end_ts_ns": "9223372036854775807",
            },
        },
        "simulation": {
            "qualification": "simulation_only",
            "mappedTimelineSemantics": "simulation_transport_only",
            "productionQualified": False,
            "provenance": {
                "camera": {"status": "unknown"},
                "encoder": {"status": "unknown"},
                "clock": {"status": "known", "label": "test"},
            },
        },
    }
    binding = {"int": 9007199254740991, "gpu": None}
    node = {"state": "pending", "budgetSeconds": 5, "binding": binding}
    parent = {
        **node,
        "state": "succeeded",
        "executionRef": "local-test",
        "startDeadline": _TIME,
        "startedAt": _TIME,
        "claimedAt": _TIME,
        "verifiedOutputs": [
            {
                "port": "plan",
                "artifactType": "clip_plan@1",
                "fileId": _ID,
                "sizeBytes": "9007199254",
                "sha256": _SHA,
            }
        ],
    }
    document = {
        "task": task,
        "graph": graph,
        "nodes": {"plan": node},
        "parentNodes": {"plan": parent},
    }
    expected = {
        **document,
        "task": {
            **task,
            "simulation": {
                "schema": "stateaction.simulation_provenance.v1",
                **task["simulation"],
            },
        },
        "nodes": {
            "plan": {
                **node,
                "executionRef": None,
                "startDeadline": None,
                "startedAt": None,
                "claimedAt": None,
                "verifiedOutputs": [],
            },
        },
    }
    envelope = {key: value for key, value in document.items() if key != "graph"}
    message = ParseDict({"requestId": "fixture", **envelope}, GraphRun())
    message.compiled_graph.CopyFrom(compiled_graph_to_wire(graph))
    return message, expected


@pytest.mark.parametrize("format", ["protobuf", "json"])
def test_graph_snapshot_retains_current_and_parent_replay_facts(format):
    message, expected = _snapshot()

    def handle(request):
        assert request.method == "GET"
        assert request.url.path == f"/internal/v1/jobs/{_ID}/graph"
        assert request.headers["authorization"] == "Bearer fixture"
        assert request.headers["accept"] == _MEDIA_TYPE
        assert request.content == b""
        if format == "json":
            return httpx.Response(200, json={"data": expected, "requestId": "fixture"})
        return httpx.Response(
            200,
            content=message.SerializeToString(),
            headers={"Content-Type": _MEDIA_TYPE},
        )

    result = _get(handle)
    assert result == expected
    assert request_sha256(result["task"]) == request_sha256(expected["task"])
    assert request_sha256(result["graph"]) == request_sha256(expected["graph"])
    assert type(result["nodes"]["plan"]["binding"]["int"]) is int


def test_graph_snapshot_keeps_404_and_rejects_unsafe_or_oversized_binary():
    assert (
        _get(lambda _: httpx.Response(404, json={"error": {"code": "not_found"}}))
        is None
    )
    message, _ = _snapshot()
    message.nodes["plan"].binding["int"] = 9007199254740992
    for payload in [message.SerializeToString(), bytes(1048577), b"\xff"]:
        with pytest.raises(AmbiguousApiError):
            _get(
                lambda _: httpx.Response(
                    200, content=payload, headers={"Content-Type": _MEDIA_TYPE}
                )
            )


def test_graph_snapshot_refuses_missing_or_wrong_compiled_graph():
    message, _ = _snapshot()

    def handle(_):
        return httpx.Response(
            200,
            content=message.SerializeToString(),
            headers={"Content-Type": _MEDIA_TYPE},
        )

    message.task.recipe_sha256 = _SHA
    with pytest.raises(AmbiguousApiError):
        _get(handle)
    message.ClearField("compiled_graph")
    with pytest.raises(AmbiguousApiError):
        _get(handle)
