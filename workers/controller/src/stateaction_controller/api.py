"""Bounded client for the existing machine-authenticated internal routes."""

import asyncio
import ipaddress
import re
from collections.abc import Callable
from typing import Any
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError
from stateaction_contracts import canonical_json, parse_contract
from stateaction_contracts.canonical import loads_strict
from stateaction_contracts.compiled_graph import compiled_graph_from_wire
from stateaction_contracts.graph_claim_pb2 import (
    ControllerCommand,
    ControllerReply,
    GraphControlCommand,
    GraphControlResult,
    GraphRun,
    JobStatus,
    ReconcileResult,
)
from stateaction_contracts.node_receipt import MAX_BYTES as NODE_RECEIPT_MAX_BYTES
from stateaction_contracts.validate import _catalog

_PROTOBUF = "application/x-protobuf"
_GRAPH_CONTROL = "jobs.graph-control.v1"
_GRAPH_CONTROL_RESULT = "jobs.graph-control-result.v1"
_GRAPH_RUN = "jobs.graph-run.v1"
_JOB_STATUS = "jobs.job-status.v3"
_RECONCILE_RESULT = "jobs.reconcile-result.v1"
_CONTROLLER_COMMAND = "jobs.controller-action.v4"
_CONTROLLER_RESULT = "jobs.controller-result.v1"
_LIVE_CONTROLLER_REPLIES = {
    "record_workflow_run": "recorded",
    "claim_lease": "granted",
    "renew_lease": "renewed",
}


class AmbiguousApiError(Exception):
    """The server may have committed an action whose reply was lost."""


class ApiRejection(Exception):
    """The server returned a definite rejection."""

    def __init__(self, status: int, code: str):
        self.status = status
        self.code = code
        super().__init__(f"Jobs API rejected the request ({status}, {code})")


async def reconcile_graph_request(send, lease_live, pause, *, observed=None):
    for attempt in range(3):
        if not lease_live():
            raise AmbiguousApiError("Graph lease ended before acknowledgement")
        try:
            return await send()
        except AmbiguousApiError:
            if observed is not None and lease_live():
                try:
                    if await observed():
                        return {"state": "recorded"}
                except AmbiguousApiError:
                    pass
            if attempt == 2:
                raise
            await pause()


def check_base(base: str, *, loopback: bool) -> None:
    url = urlsplit(base)
    try:
        address = ipaddress.ip_address(url.hostname or "")
        is_loopback = address.is_loopback or address.is_unspecified
    except ValueError:
        is_loopback = (url.hostname or "").rstrip(".") == "localhost"
    if (
        url.username is not None
        or url.password is not None
        or url.path not in ("", "/")
        or "?" in base
        or "#" in base
        or not url.hostname
        or (
            loopback
            and (
                url.scheme not in ("http", "https")
                or url.hostname not in ("127.0.0.1", "localhost", "::1")
            )
        )
        or (not loopback and (url.scheme != "https" or is_loopback))
    ):
        raise ValueError("Invalid internal API origin")


def _encode_graph_command(payload: dict) -> bytes:
    binary_receipt = payload.get("receipt")
    if isinstance(binary_receipt, bytes):
        if (
            payload.get("action") != "record_node_result"
            or not 0 < len(binary_receipt) <= NODE_RECEIPT_MAX_BYTES
        ):
            raise ValueError("Invalid binary node receipt")
        parse_contract(_GRAPH_CONTROL, {**payload, "receipt": None})
    else:
        parse_contract(_GRAPH_CONTROL, payload)
    facts = dict(payload)
    action = facts.pop("action")
    owner = facts.pop("owner")
    receipt = facts.pop("receipt", None)
    command = ParseDict({"owner": owner, action: facts}, GraphControlCommand())
    if receipt is not None:
        command.record_node_result.receipt = (
            receipt if isinstance(receipt, bytes) else receipt.encode("utf-8")
        )
    raw = command.SerializeToString()
    if len(raw) > _catalog()["contracts"][_GRAPH_CONTROL]["maxBytes"]:
        raise ValueError("Graph command exceeds its byte limit")
    return raw


def _decode_graph_control_result(raw: bytearray) -> dict:
    result = GraphControlResult.FromString(bytes(raw))
    if result.WhichOneof("result") == "issued":
        issued = result.issued
        return {
            "state": "issued",
            "bootstrapToken": issued.bootstrap_token,
            "startDeadline": issued.start_deadline,
            "executionDeadline": issued.execution_deadline,
        }
    return {"state": result.state}


def _decode_graph_run(raw: bytearray) -> dict:
    message = GraphRun.FromString(bytes(raw))
    doc = MessageToDict(message)
    doc.pop("requestId", None)
    task = doc.get("task", {})
    if "sourceRange" in task.get("clip", {}):
        task["clip"]["sourceRange"] = MessageToDict(
            message.task.clip.source_range, preserving_proto_field_name=True
        )
    if "simulation" in task:
        task["simulation"]["schema"] = "stateaction.simulation_provenance.v1"
    if not message.HasField("compiled_graph"):
        raise ValueError("Graph snapshot is missing the compiled recipe")
    doc.pop("compiledGraph")
    doc["graph"] = compiled_graph_from_wire(
        message.compiled_graph, ref=task["recipeRef"], sha256=task["recipeSha256"]
    )
    for field in ("nodes", "parentNodes"):
        for node in doc.setdefault(field, {}).values():
            for nullable in ("executionRef", "startDeadline", "startedAt", "claimedAt"):
                node.setdefault(nullable, None)
            node.setdefault("verifiedOutputs", [])
            if "binding" in node:
                node["binding"] = loads_strict(canonical_json(node["binding"]))
    return doc


def _decode_job_status(raw: bytearray) -> dict:
    doc = MessageToDict(JobStatus.FromString(bytes(raw)))
    doc.pop("requestId", None)
    for nullable in (
        "previousJobId",
        "executionBackend",
        "executionRef",
        "startDeadline",
        "executionDeadline",
    ):
        doc.setdefault(nullable, None)
    return doc


def _decode_controller_reply(raw: bytearray) -> dict:
    reply = ControllerReply.FromString(bytes(raw))
    kind = reply.WhichOneof("reply")
    if kind == "recorded":
        return {"recorded": reply.recorded}
    if kind == "claim_lease":
        claim = reply.claim_lease
        outcome = claim.WhichOneof("outcome")
        if outcome == "expires_at":
            return {"granted": True, "expiresAt": claim.expires_at}
        if outcome == "reason":
            return {"granted": False, "reason": claim.reason}
    if kind == "renew_lease":
        renewal = reply.renew_lease
        if renewal.HasField("expires_at"):
            return {"renewed": True, "expiresAt": renewal.expires_at}
        return {"renewed": False}
    raise ValueError("Missing controller reply")


def _decode_reconcile_result(raw: bytearray) -> dict:
    result = ReconcileResult.FromString(bytes(raw))
    state = result.WhichOneof("admission")
    if state == "admitted":
        admitted = result.admitted
        admission = {
            "state": state,
            "jobId": admitted.job_id,
            "dispatchKey": admitted.dispatch_key,
            "executionDeadline": admitted.execution_deadline,
        }
    elif state == "slot_busy":
        admission = {"state": state, "holderJobId": result.slot_busy.holder_job_id}
    elif state == "idle":
        admission = {"state": state}
    else:
        raise ValueError("Missing reconciliation admission state")
    return {
        "admission": admission,
        "pendingDispatches": [
            {"jobId": item.job_id, "dispatchKey": item.dispatch_key}
            for item in result.pending_dispatches
        ],
    }


class JobsApi:
    def __init__(self, base: str, token: str, *, loopback: bool, timeout: float = 10):
        check_base(base, loopback=loopback)
        self.base = base.rstrip("/")
        self.timeout = timeout
        self.client = httpx.AsyncClient(
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout,
            follow_redirects=False,
            trust_env=False,
        )

    async def close(self) -> None:
        await self.client.aclose()

    async def _call(
        self,
        path: str,
        contract: str,
        body=None,
        *,
        timeout=None,
        decode_protobuf: Callable[[bytearray], dict] | None = None,
    ) -> Any:
        timeout = self.timeout if timeout is None else timeout
        limit = _catalog()["contracts"][contract]["maxBytes"]
        options = {"json": body}
        if decode_protobuf is not None:
            headers = {"Accept": _PROTOBUF}
            if isinstance(body, bytes):
                headers["Content-Type"] = _PROTOBUF
                options = {"content": body, "headers": headers}
            else:
                options["headers"] = headers
        try:
            async with asyncio.timeout(timeout):
                async with self.client.stream(
                    "GET" if body is None else "POST",
                    self.base + path,
                    timeout=timeout,
                    **options,
                ) as response:
                    if 300 <= response.status_code < 400 or response.status_code >= 500:
                        raise AmbiguousApiError("No acknowledgement from jobs API")
                    status = response.status_code
                    binary_response = decode_protobuf is not None and (
                        response.headers.get("content-type", "")
                        .split(";", 1)[0]
                        .strip()
                        .lower()
                        == _PROTOBUF
                    )
                    response_limit = (
                        limit if binary_response and status < 400 else limit + 4096
                    )
                    content = bytearray()
                    async for chunk in response.aiter_bytes(chunk_size=8192):
                        content.extend(chunk)
                        if len(content) > response_limit:
                            if status >= 400:
                                raise ApiRejection(status, "rejected")
                            raise AmbiguousApiError(
                                "Jobs API reply exceeded its size limit"
                            )
        except (httpx.HTTPError, TimeoutError):
            raise AmbiguousApiError("No acknowledgement from jobs API") from None

        if status >= 400:
            try:
                code = loads_strict(content.decode("utf-8"))["error"]["code"]
            except (ValueError, KeyError, TypeError, RecursionError):
                code = "rejected"
            if not isinstance(code, str) or not re.fullmatch(
                r"[a-z][a-z0-9_]{0,39}", code
            ):
                code = "rejected"
            raise ApiRejection(status, code)
        try:
            return parse_contract(
                contract,
                decode_protobuf(content)
                if binary_response and decode_protobuf is not None
                else loads_strict(content.decode("utf-8"))["data"],
            )
        except (DecodeError, ValueError, KeyError, TypeError, RecursionError):
            raise AmbiguousApiError("Jobs API response violated its contract") from None

    async def status(self, job_id):
        status = await self._call(
            self._path(job_id), _JOB_STATUS, decode_protobuf=_decode_job_status
        )
        if status["jobId"] != str(UUID(job_id)):
            raise AmbiguousApiError("Jobs API status did not match the requested job")
        return status

    async def graph(self, job_id):
        try:
            return await self._call(
                self._path(job_id, "/graph"),
                _GRAPH_RUN,
                decode_protobuf=_decode_graph_run,
            )
        except ApiRejection as error:
            if error.status != 404:
                raise
            return None

    async def graph_action(self, job_id, action, **facts):
        payload = _encode_graph_command({"action": action, **facts})
        verifies_objects = action == "prepare_graph" or (
            action == "record_node_result" and facts["state"] == "succeeded"
        )
        return await self._call(
            self._path(job_id, "/graph"),
            _GRAPH_CONTROL_RESULT,
            payload,
            timeout=56 * 60 if verifies_objects else None,
            decode_protobuf=_decode_graph_control_result,
        )

    async def recipe(self, job_id):
        try:
            return await self._call(self._path(job_id, "/recipe"), "jobs.recipe.v1")
        except ApiRejection as error:
            if error.status != 404:
                raise
            return None

    async def dag(self, job_id):
        return await self._call(self._path(job_id, "/dag-run"), "http.dag-run.v1")

    async def prior_stages(self, job_id):
        return await self._call(
            self._path(job_id, "/prior-stages"), "jobs.prior-stages.v1"
        )

    async def act(self, job_id, action, **facts):
        payload = {"action": action, **facts}
        parse_contract(_CONTROLLER_COMMAND, payload)
        path = self._path(job_id, "/controller")
        expected = _LIVE_CONTROLLER_REPLIES.get(action)
        if expected is None:
            return await self._call(path, _CONTROLLER_RESULT, payload)

        command = ParseDict({action: facts}, ControllerCommand())
        result = await self._call(
            path,
            _CONTROLLER_RESULT,
            command.SerializeToString(),
            decode_protobuf=_decode_controller_reply,
        )
        if expected not in result or "slotReleased" in result:
            raise AmbiguousApiError(
                "Jobs API reply did not match the controller command"
            )
        return result

    async def claim(self, job_id, nonce, ref):
        payload = {
            "schemaVersion": 1,
            "jobId": job_id,
            "invocationNonce": nonce,
            "executor": {"kind": "local", "localExecutionRef": ref},
        }
        parse_contract("jobs.worker-claim.v1", payload)
        return await self._call(
            self._path(job_id, "/claim"), "jobs.claim-grant.v1", payload
        )

    @staticmethod
    def _path(job_id, suffix=""):
        return f"/internal/v1/jobs/{UUID(job_id)}{suffix}"

    async def prepare_rerun(self, job_id, owner):
        return await self._call(
            self._path(job_id, "/rerun-preparation"),
            "jobs.rerun-preparation.v1",
            {"owner": owner},
            timeout=56 * 60,
        )

    async def reconcile(self):
        return await self._call(
            "/internal/v1/jobs/reconcile",
            _RECONCILE_RESULT,
            {},
            decode_protobuf=_decode_reconcile_result,
        )
