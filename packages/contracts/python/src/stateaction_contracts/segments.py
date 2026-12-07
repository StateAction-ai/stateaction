"""Typed segment artifacts and retained JSON reads."""

from pathlib import Path
from typing import Any

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError

from .segments_pb2 import SegmentsArtifact
from .validate import (
    ContractViolation,
    ValidationResult,
    validate_bytes,
    validate_value,
)

KIND = "stateaction.segments"
CONTRACT = "artifacts.segments.v1"
IMPORTED_CONTRACT = "artifacts.segments.v2"
MAX_BYTES = 16 * 1024**2
_NULLABLE = ("model_revision", "weights_sha256", "quant", "prompt_sha256")


def _wire_parameters(values: dict[str, Any]) -> list[dict[str, Any]]:
    def scalar(value: Any) -> dict[str, Any]:
        if value is None:
            return {"null_value": True}
        if isinstance(value, bool):
            return {"flag": value}
        if isinstance(value, int):
            return {"integer": value}
        return {"text": value}

    return [{"name": name, **scalar(values[name])} for name in sorted(values)]


def _parameters(entries: list[dict[str, Any]]) -> dict[str, Any]:
    values: dict[str, Any] = {}
    for entry in entries:
        name = entry.get("name")
        if not isinstance(name, str) or name in values:
            raise ValueError("Invalid or duplicate parameter name")
        if "text" in entry:
            values[name] = entry["text"]
        elif "integer" in entry:
            values[name] = int(entry["integer"])
        elif "flag" in entry:
            values[name] = entry["flag"]
        elif entry.get("null_value") is True:
            values[name] = None
        else:
            raise ValueError("Missing parameter value")
    return values


def encode_annotation_producer(producer: dict[str, Any]) -> dict[str, Any]:
    return {
        **producer,
        "decoding_params": _wire_parameters(producer["decoding_params"]),
    }


def project_annotation_producer(producer: dict[str, Any]) -> None:
    for key in _NULLABLE:
        producer.setdefault(key, None)
    if "engine" in producer:
        producer["engine"].setdefault("name", None)
        producer["engine"].setdefault("version", None)
    if "gpu" in producer:
        producer["gpu"].setdefault("requested_type", None)
        producer["gpu"].setdefault("observed_type", None)
    producer["decoding_params"] = _parameters(producer.get("decoding_params", []))


def encode_frame_end(value: dict[str, Any]) -> dict[str, Any]:
    return (
        {"end_of_stream": True}
        if value["source_frame_id"] is None
        else {"frame": value}
    )


def project_frame_end(value: dict[str, Any]) -> dict[str, Any]:
    if value.get("end_of_stream") is True:
        return {"source_frame_id": None, "timestamp_ns": None}
    frame = value.get("frame")
    if not isinstance(frame, dict):
        raise ValueError("Missing end frame")
    return frame


def encode_segments(document: dict[str, Any], *, imported: bool = False) -> bytes:
    contract = IMPORTED_CONTRACT if imported else CONTRACT
    checked = validate_value(contract, document)
    if not checked.valid:
        raise ContractViolation(contract, checked)
    fields = {key: value for key, value in document.items() if key != "schema"}
    fields["producer"] = encode_annotation_producer(fields["producer"])
    windows = fields["windows"]
    fields["windows"] = {
        **windows,
        "failed": [
            {**window, "core_end": encode_frame_end(window["core_end"])}
            for window in windows["failed"]
        ],
        "failed_core_spans": [
            {**span, "end": encode_frame_end(span["end"])}
            for span in windows["failed_core_spans"]
        ],
    }
    fields["rows"] = [
        {
            **row,
            "end": encode_frame_end(row["end"]),
            "ext": [
                {"namespace": name, "parameters": _wire_parameters(row["ext"][name])}
                for name in sorted(row["ext"])
            ],
        }
        for row in fields["rows"]
    ]
    data = ParseDict(
        {"kind": KIND, "imported": imported, **fields}, SegmentsArtifact()
    ).SerializeToString(deterministic=True)
    if len(data) > MAX_BYTES:
        raise ContractViolation(
            contract, ValidationResult(False, code="payload_too_large")
        )
    return data


def _project_segments(message: SegmentsArtifact) -> dict[str, Any]:
    document = MessageToDict(message, preserving_proto_field_name=True)
    del document["kind"]
    document.pop("imported", None)
    document["schema"] = KIND + (".v2" if message.imported else ".v1")
    producer = document.get("producer", {})
    project_annotation_producer(producer)
    windows = document.get("windows", {})
    for window in windows.setdefault("failed", []):
        window["core_end"] = project_frame_end(window.get("core_end", {}))
    for span in windows.setdefault("failed_core_spans", []):
        span["end"] = project_frame_end(span.get("end", {}))
    for row in document.setdefault("rows", []):
        row["end"] = project_frame_end(row.get("end", {}))
        ext: dict[str, Any] = {}
        for entry in row.get("ext", []):
            name = entry.get("namespace")
            if not isinstance(name, str) or name in ext:
                raise ValueError("Invalid or duplicate extension namespace")
            ext[name] = _parameters(entry.get("parameters", []))
        row["ext"] = ext
    return document


def validate_segments(data: bytes, *, imported: bool = False) -> ValidationResult:
    contract = IMPORTED_CONTRACT if imported else CONTRACT
    if len(data) > MAX_BYTES:
        return ValidationResult(False, code="payload_too_large")
    if data.lstrip(b" \t\r\n").startswith(b"{"):
        return validate_bytes(contract, data)
    try:
        message = SegmentsArtifact.FromString(data)
        if message.kind != KIND or message.imported != imported:
            return ValidationResult(False, code="unsupported_version")
        return validate_value(contract, _project_segments(message))
    except DecodeError:
        return ValidationResult(False, code="malformed_protobuf")
    except ValueError:
        return ValidationResult(False, code="schema_violation")


def read_segments(path: Path, *, imported: bool = False) -> dict[str, Any]:
    with path.open("rb") as source:
        result = validate_segments(source.read(MAX_BYTES + 1), imported=imported)
    if not result.valid or not isinstance(result.value, dict):
        raise ContractViolation(IMPORTED_CONTRACT if imported else CONTRACT, result)
    return result.value
