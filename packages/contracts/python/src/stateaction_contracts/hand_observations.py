"""Typed transport for hand observations and retained v1 JSON reads."""

from pathlib import Path
from typing import Any

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError

from .hand_observations_pb2 import HandObservations
from .validate import validate_bytes, validate_value

KIND = "stateaction.hand_observations"
SCHEMA = KIND + ".v1"
CONTRACT = "artifacts.hand-observations.v1"
MAX_BYTES = 16 * 1024**2


def _wire_points(points: list[Any], axes: str) -> list[dict[str, float]]:
    return [
        {} if point is None else dict(zip(axes, point, strict=True)) for point in points
    ]


def _legacy_points(points: list[dict[str, Any]], axes: str) -> list[Any]:
    return [
        None if not point else [point.get(axis) for axis in axes] for point in points
    ]


def _wire_hand(hand: dict[str, Any]) -> dict[str, Any]:
    points = hand["points_3d"]
    reference = points["space"]
    frame_fields = (
        ("units", "origin")
        if reference == "model_relative"
        else ("units", "frame", "validation")
    )
    return {
        **hand,
        "image_landmarks_px": _wire_points(hand["image_landmarks_px"], "xy"),
        "points_3d": {
            "joints": _wire_points(points["joints"], "xyz"),
            "mask": points["mask"],
            "metric_accuracy_validated": points["metric_accuracy_validated"],
            reference: {key: points[key] for key in frame_fields},
        },
    }


def encode_hand_observations(document: dict[str, Any]) -> bytes:
    if not validate_value(CONTRACT, document).valid:
        raise ValueError("Invalid hand observations")
    fields = {key: value for key, value in document.items() if key != "schema"}
    fields["frames"] = [
        {**frame, "hands": [_wire_hand(hand) for hand in frame["hands"]]}
        for frame in document["frames"]
    ]
    message = ParseDict({"kind": KIND, **fields}, HandObservations())
    data = message.SerializeToString(deterministic=True)
    if len(data) > MAX_BYTES:
        raise ValueError("Hand observations exceed byte limit")
    return data


def decode_hand_observations(data: bytes) -> dict[str, Any]:
    if len(data) > MAX_BYTES:
        raise ValueError("Hand observations exceed byte limit")
    if data.lstrip(b" \t\r\n").startswith(b"{"):
        result = validate_bytes(CONTRACT, data)
        if not result.valid or not isinstance(result.value, dict):
            raise ValueError("Invalid historical hand observations")
        return result.value
    try:
        message = HandObservations.FromString(data)
    except DecodeError as exc:
        raise ValueError("Malformed binary hand observations") from exc
    if message.kind != KIND or len(message.frames) > 7200:
        raise ValueError("Invalid binary hand observations header")
    document = MessageToDict(message, preserving_proto_field_name=True)
    del document["kind"]
    document["schema"] = SCHEMA
    for frame in document.get("frames", []):
        for hand in frame.setdefault("hands", []):
            hand["image_landmarks_px"] = _legacy_points(
                hand.get("image_landmarks_px", []), "xy"
            )
            if (points := hand.get("points_3d")) is not None:
                points["joints"] = _legacy_points(points.get("joints", []), "xyz")
                for reference in ("model_relative", "camera_metric"):
                    if reference in points:
                        points.update(points.pop(reference))
                        points["space"] = reference
                        break
    if not validate_value(CONTRACT, document).valid:
        raise ValueError("Invalid binary hand observations")
    return document


def read_hand_observations(path: Path) -> dict[str, Any]:
    with path.open("rb") as source:
        return decode_hand_observations(source.read(MAX_BYTES + 1))
