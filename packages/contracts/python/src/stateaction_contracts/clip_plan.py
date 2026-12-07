"""Typed clip plans with bounded compatibility for retained JSON artifacts."""

from pathlib import Path
from typing import Any

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError

from .result_manifest_pb2 import ClipPlanArtifact
from .validate import validate_bytes, validate_value

KIND = "stateaction.clip-plan"
SCHEMA = KIND + ".v1"
CONTRACT = "artifacts.clip-plan.v1"
MAX_BYTES = 16 * 1024**2


def _parameter_entries(fields: dict[str, Any]) -> list[dict[str, Any]]:
    result = []
    for name, value in sorted(fields.items()):
        entry: dict[str, str | bool]
        if value is None:
            entry = {"null_value": True}
        elif isinstance(value, bool):
            entry = {"flag": value}
        elif isinstance(value, str):
            entry = {"text": value}
        elif isinstance(value, int):
            entry = {"integer": str(value)}
        else:
            raise ValueError("Invalid clip-plan parameter")
        result.append({"name": name, **entry})
    return result


def _parameters(entries: list[dict[str, Any]]) -> dict[str, Any]:
    values: dict[str, Any] = {}
    for entry in entries:
        name = entry["name"]
        if name in values:
            raise ValueError("Duplicate clip-plan parameter")
        if "integer" in entry:
            values[name] = int(entry["integer"])
        elif "text" in entry:
            values[name] = entry["text"]
        elif "flag" in entry:
            values[name] = entry["flag"]
        elif entry.get("null_value") is True:
            values[name] = None
        else:
            raise ValueError("Missing clip-plan parameter")
    return values


def _clip_plan_to_wire(document: dict[str, Any]) -> dict[str, Any]:
    plan = {key: value for key, value in document.items() if key != "schema"}
    spans = []
    for span in plan["spans"]:
        fields = dict(span)
        if fields.pop("kind") == "excluded":
            fields["exclusion"] = {
                "reason": fields.pop("reason"),
                "filter_version": fields.pop("filter_version"),
                "signals": _parameter_entries(fields.pop("signals")),
                "thresholds": _parameter_entries(fields.pop("thresholds")),
            }
        spans.append(fields)
    plan["spans"] = spans
    return plan


def clip_plan_from_wire(document: dict[str, Any]) -> dict[str, Any]:
    """Project a typed plan from either artifact carrier to the validated shape."""
    plan = {**document, "schema": SCHEMA}
    plan.setdefault("error_code", None)
    producer = dict(plan["producer"])
    producer.setdefault("weights_sha256", None)
    producer.setdefault("gpu_type", None)
    plan["producer"] = producer
    spans = []
    for span in plan["spans"]:
        fields = dict(span)
        exclusion = fields.pop("exclusion", None)
        fields["kind"] = "clip" if exclusion is None else "excluded"
        if exclusion is not None:
            fields.update(
                reason=exclusion["reason"],
                signals=_parameters(exclusion["signals"]),
                thresholds=_parameters(exclusion["thresholds"]),
                filter_version=exclusion["filter_version"],
            )
        spans.append(fields)
    plan["spans"] = spans
    return plan


def encode_clip_plan(document: dict[str, Any]) -> bytes:
    if not validate_value(CONTRACT, document).valid:
        raise ValueError("Invalid clip plan")
    message = ParseDict(
        {"kind": KIND, "plan": _clip_plan_to_wire(document)}, ClipPlanArtifact()
    )
    data = message.SerializeToString(deterministic=True)
    if len(data) > MAX_BYTES:
        raise ValueError("Clip plan exceeds byte limit")
    return data


def decode_clip_plan(data: bytes) -> dict[str, Any]:
    if len(data) > MAX_BYTES:
        raise ValueError("Clip plan exceeds byte limit")
    if data.lstrip(b" \t\r\n").startswith(b"{"):
        verdict = validate_bytes(CONTRACT, data)
        if not verdict.valid or not isinstance(verdict.value, dict):
            raise ValueError("Invalid historical clip plan")
        return verdict.value
    try:
        message = ClipPlanArtifact.FromString(data)
        if message.kind != KIND or not message.HasField("plan"):
            raise ValueError("Invalid binary clip-plan header")
        plan = clip_plan_from_wire(
            MessageToDict(
                message.plan,
                preserving_proto_field_name=True,
                always_print_fields_with_no_presence=True,
            )
        )
    except (DecodeError, KeyError) as exc:
        raise ValueError("Malformed binary clip plan") from exc
    if not validate_value(CONTRACT, plan).valid:
        raise ValueError("Invalid binary clip plan")
    return plan


def read_clip_plan(path: Path) -> dict[str, Any]:
    with path.open("rb") as source:
        return decode_clip_plan(source.read(MAX_BYTES + 1))
