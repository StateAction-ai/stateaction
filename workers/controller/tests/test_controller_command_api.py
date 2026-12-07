import asyncio
import json
from unittest.mock import patch

import httpx
import pytest
from stateaction_contracts.graph_claim_pb2 import ControllerCommand, ControllerReply
from stateaction_controller.api import AmbiguousApiError, ApiRejection, JobsApi

_JOB = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
_RUN = "fixture-workflow"
_OWNER = "fixture-owner"
_TIME = "2026-12-07T00:00:00.123456Z"
_PROTO = "application/x-protobuf"


def _call(handler, action, **facts):
    async def run():
        transport = httpx.MockTransport(handler)
        client_type = httpx.AsyncClient
        with patch(
            "stateaction_controller.api.httpx.AsyncClient",
            side_effect=lambda **kw: client_type(transport=transport, **kw),
        ):
            api = JobsApi("http://127.0.0.1", "fixture", loopback=True)
        try:
            return await api.act(_JOB, action, **facts)
        finally:
            await api.close()

    return asyncio.run(run())


def _binary(reply):
    return httpx.Response(
        200,
        content=ControllerReply(**reply).SerializeToString(),
        headers={"Content-Type": _PROTO},
    )


@pytest.mark.parametrize(
    ("action", "facts", "reply", "expected"),
    [
        (
            "record_workflow_run",
            {"runRef": _RUN},
            {"recorded": False},
            {"recorded": False},
        ),
        (
            "claim_lease",
            {"runRef": _RUN, "owner": _OWNER},
            {"claim_lease": {"expires_at": _TIME}},
            {"granted": True, "expiresAt": _TIME},
        ),
        (
            "claim_lease",
            {"runRef": _RUN, "owner": _OWNER},
            {"claim_lease": {"reason": "different_run"}},
            {"granted": False, "reason": "different_run"},
        ),
        ("renew_lease", {"owner": _OWNER}, {"renew_lease": {}}, {"renewed": False}),
        (
            "renew_lease",
            {"owner": _OWNER},
            {"renew_lease": {"expires_at": _TIME}},
            {"renewed": True, "expiresAt": _TIME},
        ),
    ],
)
def test_controller_post_preserves_run_and_owner_and_typed_reply(
    action, facts, reply, expected
):
    def handle(request):
        assert request.method == "POST"
        assert request.url.path == f"/internal/v1/jobs/{_JOB}/controller"
        assert request.headers["authorization"] == "Bearer fixture"
        assert request.headers["accept"] == _PROTO
        assert request.headers["content-type"] == _PROTO
        command = ControllerCommand.FromString(request.content)
        assert command.WhichOneof("command") == action
        value = getattr(command, action)
        if "owner" in facts:
            assert value.owner == facts["owner"]
        if "runRef" in facts:
            assert value.run_ref == facts["runRef"]
        return _binary(reply)

    assert _call(handle, action, **facts) == expected


def test_controller_json_compatibility_keeps_the_legacy_intent_body():
    def handle(request):
        assert request.headers["content-type"] == "application/json"
        assert json.loads(request.content) == {
            "action": "record_worker_submission",
            "owner": _OWNER,
        }
        return httpx.Response(200, json={"data": {"state": "already_recorded"}})

    assert _call(handle, "record_worker_submission", owner=_OWNER) == {
        "state": "already_recorded"
    }
    assert _call(
        lambda _: httpx.Response(200, json={"data": {"renewed": False}}),
        "renew_lease",
        owner=_OWNER,
    ) == {"renewed": False}


def test_controller_does_not_resend_after_wrong_or_uncertain_replies():
    for response, error in [
        (_binary({"recorded": True}), AmbiguousApiError),
        (_binary({"claim_lease": {}}), AmbiguousApiError),
        (httpx.Response(200, json={"data": {"renewed": False}}), AmbiguousApiError),
        (httpx.Response(503, json={"error": {"code": "internal"}}), AmbiguousApiError),
        (httpx.Response(403, json={"error": {"code": "forbidden"}}), ApiRejection),
    ]:
        count = 0

        def handle(request):
            nonlocal count
            count += 1
            assert request.headers["content-type"] == _PROTO
            return response

        with pytest.raises(error):
            _call(handle, "claim_lease", runRef=_RUN, owner=_OWNER)
        assert count == 1
