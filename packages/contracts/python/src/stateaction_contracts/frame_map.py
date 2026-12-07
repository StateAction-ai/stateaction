"""Frame-map transport for new writes and validated historical reads."""

from pathlib import Path
from typing import Any

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError

from .frame_map_pb2 import FrameMap
from .validate import validate_bytes, validate_value

KIND = "stateaction.frame_map"
SCHEMA = KIND + ".v1"
CONTRACT = "artifacts.frame-map.v1"
MAX_BYTES = 16 * 1024**2


def encode_frame_map(document: dict[str, Any]) -> bytes:
    if not validate_value(CONTRACT, document).valid:
        raise ValueError("Invalid frame map")
    fields = {key: value for key, value in document.items() if key != "schema"}
    message = ParseDict({"kind": KIND, **fields}, FrameMap())
    data = message.SerializeToString(deterministic=True)
    if len(data) > MAX_BYTES:
        raise ValueError("Frame map exceeds byte limit")
    return data


def decode_frame_map(data: bytes) -> dict[str, Any]:
    if len(data) > MAX_BYTES:
        raise ValueError("Frame map exceeds byte limit")
    if data.lstrip(b" \t\r\n").startswith(b"{"):
        result = validate_bytes(CONTRACT, data)
        if not result.valid or not isinstance(result.value, dict):
            raise ValueError("Invalid historical frame map")
        return result.value
    try:
        message = FrameMap.FromString(data)
    except DecodeError as exc:
        raise ValueError("Malformed binary frame map") from exc
    if message.kind != KIND or len(message.rows) > 7200:
        raise ValueError("Invalid binary frame map header")
    document = MessageToDict(message, preserving_proto_field_name=True)
    del document["kind"]
    document["schema"] = SCHEMA
    if not validate_value(CONTRACT, document).valid:
        raise ValueError("Invalid binary frame map")
    return document


def read_frame_map(path: Path) -> dict[str, Any]:
    with path.open("rb") as source:
        return decode_frame_map(source.read(MAX_BYTES + 1))
