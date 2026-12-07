import asyncio

import httpx
import pytest
from stateaction_contracts.graph_claim_pb2 import (
    GraphControlCommand,
    GraphControlResult,
)
from stateaction_controller.api import AmbiguousApiError, ApiRejection, JobsApi

_JOB = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
_OWNER = "controller"
_NODE = "source_span"
_RECEIPT = ' {\n  "caption": "café 🌱"\n}\r\n'
_TOKEN = "sa_svc_" + "b" * 43
_MEDIA_TYPE = "application/x-protobuf"


def _graph_call(handler, action, **facts):
    async def run():
        api = JobsApi("http://127.0.0.1", _TOKEN, loopback=True)
        await api.close()
        api.client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            return await api.graph_action(_JOB, action, owner=_OWNER, **facts)
        finally:
            await api.close()

    return asyncio.run(run())


@pytest.mark.parametrize(
    ("action", "facts"),
    [
        ("issue_node_claim", {"nodeId": _NODE, "bindingSha256": "a" * 64}),
        ("begin_node_submission", {"nodeId": _NODE}),
        ("record_node_call", {"nodeId": _NODE, "executionRef": "local-1"}),
        (
            "record_node_terminal",
            {
                "nodeId": _NODE,
                "executionRef": "local-1",
                "kind": "local_child_reaped",
                "observed": {"exit": {"code": 0, "signal": None}},
            },
        ),
        (
            "record_node_result",
            {
                "nodeId": _NODE,
                "state": "succeeded",
                "errorCode": None,
                "receipt": _RECEIPT,
                "files": [
                    {
                        "port": "video",
                        "logicalFile": "video",
                        "name": "v.mp4",
                        "fileId": _JOB,
                    }
                ],
            },
        ),
        ("prepare_graph", {}),
        ("seal_graph", {}),
    ],
)
def test_graph_control_serializes_typed_commands_and_validates_result(action, facts):
    count = 0

    def handle(request):
        nonlocal count
        count += 1
        assert request.url.path == f"/internal/v1/jobs/{_JOB}/graph"
        assert request.headers["content-type"] == _MEDIA_TYPE
        assert request.headers["accept"] == _MEDIA_TYPE
        command = GraphControlCommand.FromString(request.content)
        assert command.owner == _OWNER
        assert command.WhichOneof("command") == action
        message = getattr(command, action)
        if "nodeId" in facts:
            assert message.node_id == facts["nodeId"]
        if action == "record_node_terminal":
            assert message.observed["exit"]["code"] == 0
            assert message.observed["exit"]["signal"] is None
        if action == "record_node_result":
            assert message.receipt == _RECEIPT.encode("utf-8")
            assert not message.HasField("error_code")
            assert message.files[0].file_id == _JOB
        if action == "issue_node_claim":
            result = GraphControlResult(
                issued={
                    "bootstrap_token": _TOKEN,
                    "start_deadline": "2026-12-06T00:00:00Z",
                    "execution_deadline": "2026-12-06T00:10:00Z",
                }
            )
        else:
            result = GraphControlResult(state="recorded")
        return httpx.Response(
            200,
            content=result.SerializeToString(),
            headers={"Content-Type": _MEDIA_TYPE},
        )

    result = _graph_call(handle, action, **facts)
    assert count == 1
    if action == "issue_node_claim":
        assert result["state"] == "issued"
        assert result["bootstrapToken"] == _TOKEN
    else:
        assert result == {"state": "recorded"}


def test_graph_control_preserves_json_error_and_ambiguous_failure_boundaries():
    cases = [
        (httpx.Response(409, json={"error": {"code": "conflict"}}), ApiRejection),
        (httpx.Response(503, json={"error": {"code": "internal"}}), AmbiguousApiError),
        (
            httpx.Response(200, content=b"\xff", headers={"Content-Type": _MEDIA_TYPE}),
            AmbiguousApiError,
        ),
        (
            httpx.Response(
                200, content=bytes(1048577), headers={"Content-Type": _MEDIA_TYPE}
            ),
            AmbiguousApiError,
        ),
    ]
    for response, expected in cases:
        count = 0

        def handle(_request):
            nonlocal count
            count += 1
            return response

        with pytest.raises(expected):
            _graph_call(handle, "prepare_graph")
        assert count == 1


@pytest.mark.parametrize(
    "transport", ["legacy-zlib", "typed", "typed-zlib", "typed-local"]
)
def test_exact_binary_receipt_survives_modal_compression_and_controller_action(
    transport,
):
    import json
    import zlib
    from base64 import b64encode
    from pathlib import Path

    from stateaction_contracts.node_process import encode_result, result_log_line
    from stateaction_contracts.node_receipt import encode_node_receipt
    from stateaction_controller.results import (
        parse_graph_payload,
        parse_graph_result,
        receipt_for_graph_action,
    )

    fixture = (
        Path(__file__).resolve().parents[3]
        / "packages/contracts/conformance/recipe-node-receipt.json"
    )
    raw = encode_node_receipt(json.loads(fixture.read_bytes())) + b"\xa0\x06\x01"
    carrier = {"receiptBase64": b64encode(raw).decode("ascii"), "files": []}
    frame = encode_result(raw, [])
    if transport == "typed-local":
        receipt = parse_graph_payload(result_log_line(frame))
    else:
        carriers = {
            "legacy-zlib": {"zlib": zlib.compress(json.dumps(carrier).encode())},
            "typed": {"protobuf": frame},
            "typed-zlib": {"zlib": zlib.compress(frame)},
        }
        call = {
            "schemaVersion": 3,
            "functionCallId": "fc-0001",
            "exitCode": 0,
            "receipt": carriers[transport],
        }
        observed = parse_graph_result(call, "fc-0001")
        assert observed is not None
        assert parse_graph_result(call, "fc-Other") is None
        assert parse_graph_result({**call, "exitCode": 1}, "fc-0001") is None
        receipt = observed["receipt"]
    assert receipt is not None
    assert receipt_for_graph_action(receipt) == raw
    assert parse_graph_payload({**carrier, "receipt": _RECEIPT}) is None
    assert (
        parse_graph_payload(
            {**carrier, "receiptBase64": carrier["receiptBase64"] + "="}
        )
        is None
    )

    def handle(request):
        command = GraphControlCommand.FromString(request.content)
        assert command.record_node_result.receipt == raw
        return httpx.Response(
            200,
            content=GraphControlResult(state="recorded").SerializeToString(),
            headers={"Content-Type": _MEDIA_TYPE},
        )

    assert _graph_call(
        handle,
        "record_node_result",
        nodeId=_NODE,
        state="succeeded",
        errorCode=None,
        receipt=receipt_for_graph_action(receipt),
        files=[],
    ) == {"state": "recorded"}
