"""Typed caption artifacts and retained JSON reads."""

from pathlib import Path
from typing import Any

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError

from .captions_pb2 import CaptionsArtifact
from .segments import encode_annotation_producer, project_annotation_producer
from .validate import (
    ContractViolation,
    ValidationResult,
    validate_bytes,
    validate_value,
)

KIND = "stateaction.captions"
CONTRACT = "artifacts.captions.v1"
IMPORTED_CONTRACT = "artifacts.captions.v2"
MAX_BYTES = 16 * 1024**2


def _wire_row(row: dict[str, Any]) -> dict[str, Any]:
    status = row["status"]
    fields = ("text", "lang", "derived") if status == "complete" else ("error_code",)
    return {"segment_id": row["segment_id"], status: {key: row[key] for key in fields}}


def encode_captions(document: dict[str, Any], *, imported: bool = False) -> bytes:
    contract = IMPORTED_CONTRACT if imported else CONTRACT
    checked = validate_value(contract, document)
    if not checked.valid:
        raise ContractViolation(contract, checked)
    fields = {key: value for key, value in document.items() if key != "schema"}
    fields["producer"] = encode_annotation_producer(fields["producer"])
    fields["rows"] = [_wire_row(row) for row in fields["rows"]]
    data = ParseDict(
        {"kind": KIND, "imported": imported, **fields}, CaptionsArtifact()
    ).SerializeToString(deterministic=True)
    if len(data) > MAX_BYTES:
        raise ContractViolation(
            contract, ValidationResult(False, code="payload_too_large")
        )
    return data


def _project_row(row: dict[str, Any]) -> dict[str, Any]:
    result = {"segment_id": row.get("segment_id")}
    if "complete" in row:
        return {**row["complete"], **result, "status": "complete", "error_code": None}
    for status in ("failed", "not_captioned"):
        if status in row:
            return {**row[status], **result, "status": status}
    raise ValueError("Missing caption outcome")


def validate_captions(data: bytes, *, imported: bool = False) -> ValidationResult:
    contract = IMPORTED_CONTRACT if imported else CONTRACT
    if len(data) > MAX_BYTES:
        return ValidationResult(False, code="payload_too_large")
    if data.lstrip(b" \t\r\n").startswith(b"{"):
        return validate_bytes(contract, data)
    try:
        message = CaptionsArtifact.FromString(data)
        if message.kind != KIND or message.imported != imported:
            return ValidationResult(False, code="unsupported_version")
        document = MessageToDict(message, preserving_proto_field_name=True)
        del document["kind"]
        document.pop("imported", None)
        document["schema"] = KIND + (".v2" if imported else ".v1")
        if "producer" in document:
            project_annotation_producer(document["producer"])
        document["rows"] = [_project_row(row) for row in document.get("rows", [])]
        return validate_value(contract, document)
    except DecodeError:
        return ValidationResult(False, code="malformed_protobuf")
    except ValueError:
        return ValidationResult(False, code="schema_violation")


def read_captions(path: Path, *, imported: bool = False) -> dict[str, Any]:
    with path.open("rb") as source:
        result = validate_captions(source.read(MAX_BYTES + 1), imported=imported)
    if not result.valid or not isinstance(result.value, dict):
        raise ContractViolation(IMPORTED_CONTRACT if imported else CONTRACT, result)
    return result.value
