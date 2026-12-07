"""Typed hand presence artifacts and retained JSON reads."""

from pathlib import Path
from typing import Any

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError

from .hand_presence_pb2 import HandPresenceArtifact
from .segments import (
    encode_annotation_producer,
    encode_frame_end,
    project_annotation_producer,
    project_frame_end,
)
from .validate import (
    ContractViolation,
    ValidationResult,
    validate_bytes,
    validate_value,
)

KIND = "stateaction.hand_presence"
CONTRACT = "artifacts.hand-presence.v1"
IMPORTED_CONTRACT = "artifacts.hand-presence.v2"
MAX_BYTES = 16 * 1024**2


def encode_hand_presence(document: dict[str, Any], *, imported: bool = False) -> bytes:
    contract = IMPORTED_CONTRACT if imported else CONTRACT
    checked = validate_value(contract, document)
    if not checked.valid:
        raise ContractViolation(contract, checked)
    fields = {key: value for key, value in document.items() if key != "schema"}
    fields["producer"] = encode_annotation_producer(fields["producer"])
    fields["lanes"] = {
        side: [
            {
                **span,
                "end": encode_frame_end(span["end"]),
                "state": "HAND_PRESENCE_STATE_" + span["state"].upper(),
            }
            for span in lane
        ]
        for side, lane in fields["lanes"].items()
    }
    data = ParseDict(
        {"kind": KIND, "imported": imported, **fields}, HandPresenceArtifact()
    ).SerializeToString(deterministic=True)
    if len(data) > MAX_BYTES:
        raise ContractViolation(
            contract, ValidationResult(False, code="payload_too_large")
        )
    return data


def validate_hand_presence(data: bytes, *, imported: bool = False) -> ValidationResult:
    contract = IMPORTED_CONTRACT if imported else CONTRACT
    if len(data) > MAX_BYTES:
        return ValidationResult(False, code="payload_too_large")
    if data.lstrip(b" \t\r\n").startswith(b"{"):
        return validate_bytes(contract, data)
    try:
        message = HandPresenceArtifact.FromString(data)
        if message.kind != KIND or message.imported != imported:
            return ValidationResult(False, code="unsupported_version")
        document = MessageToDict(message, preserving_proto_field_name=True)
        del document["kind"]
        document.pop("imported", None)
        document["schema"] = KIND + (".v2" if imported else ".v1")
        if "producer" in document:
            project_annotation_producer(document["producer"])
        for lane in document.get("lanes", {}).values():
            for span in lane:
                span["end"] = project_frame_end(span.get("end", {}))
                state = span.get("state")
                if isinstance(state, str):
                    span["state"] = state.removeprefix("HAND_PRESENCE_STATE_").lower()
        return validate_value(contract, document)
    except DecodeError:
        return ValidationResult(False, code="malformed_protobuf")
    except ValueError:
        return ValidationResult(False, code="schema_violation")


def read_hand_presence(path: Path, *, imported: bool = False) -> dict[str, Any]:
    with path.open("rb") as source:
        result = validate_hand_presence(source.read(MAX_BYTES + 1), imported=imported)
    if not result.valid or not isinstance(result.value, dict):
        raise ContractViolation(IMPORTED_CONTRACT if imported else CONTRACT, result)
    return result.value
