import asyncio
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest
from google.protobuf.json_format import ParseDict
from stateaction_contracts.graph_claim_pb2 import ControllerCommand, JobStatus
from stateaction_controller.api import AmbiguousApiError, ApiRejection, JobsApi
from stateaction_controller.controller import run_with_lease

_JOB = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
_TARGET = "eeeeeeee-bbbb-4ccc-8ddd-aaaaaaaaaaaa"
_TIME = "2026-12-06T00:00:00.123456Z"
_MEDIA_TYPE = "application/x-protobuf"


def _document(**changes):
    return {
        "jobId": _JOB,
        "kind": "clip_pipeline",
        "targetId": _TARGET,
        "state": "running",
        "previousJobId": None,
        "createdAt": _TIME,
        "updatedAt": _TIME,
        "executionBackend": "modal",
        "codeRevision": "revision-1",
        "executionRef": "fc-known",
        "startDeadline": _TIME,
        "executionDeadline": "2026-12-06T00:10:00Z",
        **changes,
    }


def _binary(data):
    return httpx.Response(
        200,
        content=ParseDict(
            {"requestId": "fixture", **data}, JobStatus()
        ).SerializeToString(),
        headers={"Content-Type": _MEDIA_TYPE},
    )


def _with_api(handler, call):
    async def run():
        transport = httpx.MockTransport(handler)
        client_type = httpx.AsyncClient
        with patch(
            "stateaction_controller.api.httpx.AsyncClient",
            side_effect=lambda **kw: client_type(transport=transport, **kw),
        ):
            api = JobsApi("http://127.0.0.1", "fixture", loopback=True)
        try:
            return await call(api)
        finally:
            await api.close()

    return asyncio.run(run())


@pytest.mark.parametrize("content_type", ["binary", "json"])
def test_job_status_negotiation_preserves_isolation_fields(content_type):
    queued = _document(
        state="queued",
        executionBackend=None,
        executionRef=None,
        startDeadline=None,
        executionDeadline=None,
    )
    del queued["codeRevision"]
    for expected in (_document(), queued):

        def handle(request):
            assert request.method == "GET"
            assert request.url.path == f"/internal/v1/jobs/{_JOB}"
            assert request.headers["authorization"] == "Bearer fixture"
            assert request.headers["accept"] == _MEDIA_TYPE
            assert request.content == b""
            if content_type == "json":
                return httpx.Response(200, json={"data": expected})
            return _binary(expected)

        result = _with_api(handle, lambda api: api.status(_JOB.upper()))
        assert result == expected


def test_job_status_rejects_wrong_identity_invalid_phase_or_oversized_payload():
    def malformed(content):
        return httpx.Response(
            200, content=content, headers={"Content-Type": _MEDIA_TYPE}
        )

    for response in [
        _binary(_document(jobId=_TARGET)),
        httpx.Response(200, json={"data": _document(jobId=_TARGET)}),
        _binary(_document(state="unknown_phase")),
        _binary(_document(executionBackend="unknown_backend")),
        malformed(bytes(1048577)),
        malformed(b"\xff"),
    ]:
        with pytest.raises(AmbiguousApiError):
            _with_api(lambda _: response, lambda api: api.status(_JOB))

    with pytest.raises(ApiRejection) as error:
        _with_api(
            lambda _: httpx.Response(404, json={"error": {"code": "not_found"}}),
            lambda api: api.status(_JOB),
        )
    assert (error.value.status, error.value.code) == (404, "not_found")


@pytest.mark.parametrize("state", ["queued", "running"])
def test_protobuf_status_does_not_authorize_progress_without_a_lease(state):
    actions = []

    def handle(request):
        if request.method == "GET":
            return _binary(_document(state=state))
        action = ControllerCommand.FromString(request.content).WhichOneof("command")
        actions.append(action)
        if action == "record_workflow_run":
            return httpx.Response(200, json={"data": {"recorded": True}})
        assert action == "claim_lease"
        return httpx.Response(
            200, json={"data": {"granted": False, "reason": "different_run"}}
        )

    async def drive(_controller, _status):
        pytest.fail("job execution advanced without a lease")

    settings = SimpleNamespace(lease_wait=1)
    result = _with_api(
        handle, lambda api: run_with_lease(settings, api, _JOB, "fixture", None, drive)
    )
    if state == "queued":
        assert result == {"outcome": "not_admitted", "state": "queued"}
        assert actions == []
    else:
        assert result == {"outcome": "no_effect", "reason": "lease_refused"}
        assert actions == ["record_workflow_run", "claim_lease"]
