import asyncio
from unittest.mock import patch

import httpx
import pytest
from stateaction_contracts.graph_claim_pb2 import ReconcileResult
from stateaction_controller.api import AmbiguousApiError, ApiRejection, JobsApi
from stateaction_controller.repair import repair_once

_JOB = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
_KEY = "job:" + _JOB
_PROTO = "application/x-protobuf"


def _run(response, *, counts=True):
    calls = []

    def endpoint(request):
        calls.append(request)
        assert request.method == "POST"
        assert request.url.path == "/internal/v1/jobs/reconcile"
        assert request.headers["authorization"] == "Bearer fixture"
        assert request.headers["accept"] == _PROTO
        assert request.headers["content-type"] == "application/json"
        assert request.content == b"{}"
        return response

    async def main():
        client_type = httpx.AsyncClient
        with patch(
            "stateaction_controller.api.httpx.AsyncClient",
            side_effect=lambda **kw: client_type(
                transport=httpx.MockTransport(endpoint), **kw
            ),
        ):
            api = JobsApi("http://127.0.0.1", "fixture", loopback=True, timeout=55)
        try:
            return await repair_once(api) if counts else await api.reconcile()
        finally:
            await api.close()

    try:
        return asyncio.run(main())
    finally:
        assert len(calls) == 1


def _binary(message):
    return httpx.Response(
        200, content=message.SerializeToString(), headers={"Content-Type": _PROTO}
    )


@pytest.mark.parametrize(
    ("state", "value"),
    [
        ("idle", {}),
        ("slot_busy", {"holder_job_id": _JOB}),
        (
            "admitted",
            {
                "job_id": _JOB,
                "dispatch_key": _KEY,
                "execution_deadline": "2026-12-07T00:00:00.123456Z",
            },
        ),
    ],
)
def test_repair_preserves_admission_dispatch_and_counts(state, value):
    pending = [{"job_id": _JOB, "dispatch_key": _KEY}] if value else []
    message = ReconcileResult(**{state: value}, pending_dispatches=pending)
    expected_admission = {"state": state}
    for snake, camel in [
        ("holder_job_id", "holderJobId"),
        ("job_id", "jobId"),
        ("dispatch_key", "dispatchKey"),
        ("execution_deadline", "executionDeadline"),
    ]:
        if snake in value:
            expected_admission[camel] = value[snake]
    assert _run(_binary(message), counts=False) == {
        "admission": expected_admission,
        "pendingDispatches": [{"jobId": _JOB, "dispatchKey": _KEY}] if pending else [],
    }
    assert _run(_binary(message)) == {
        "admission": state,
        "pendingDispatches": len(pending),
    }


def test_repair_retains_legacy_json_and_uses_one_request_on_failures():
    assert _run(
        httpx.Response(
            200,
            json={
                "data": {"admission": {"state": "idle"}, "pendingDispatches": []},
            },
        )
    ) == {"admission": "idle", "pendingDispatches": 0}
    for response in [
        _binary(ReconcileResult()),
        _binary(
            ReconcileResult(
                idle={},
                pending_dispatches=[{"job_id": _JOB, "dispatch_key": _KEY}] * 51,
            )
        ),
        httpx.Response(200, content=bytes(16385), headers={"Content-Type": _PROTO}),
        httpx.Response(503, json={"error": {"code": "internal"}}),
    ]:
        with pytest.raises(AmbiguousApiError):
            _run(response)
    with pytest.raises(ApiRejection) as failure:
        _run(httpx.Response(403, json={"error": {"code": "forbidden"}}))
    assert (failure.value.status, failure.value.code) == (403, "forbidden")
