"""Bounded node receipt codecs that commit to the received bytes."""

import json
from dataclasses import dataclass
from functools import cache
from hashlib import sha256
from importlib import resources
from pathlib import Path
from typing import Any, Callable, Literal

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError
from jsonschema import Draft202012Validator

from .canonical import loads_strict
from .node_receipt_pb2 import NodeReceipt

MAX_BYTES = 512 * 1024
SCHEMA = "stateaction.recipe-node-receipt/v2"
KIND = "stateaction.recipe-node-receipt"
SIMULATION_SCHEMA = "stateaction.simulation_provenance.v1"


@dataclass(frozen=True)
class DecodedNodeReceipt:
    encoding: Literal["json", "protobuf"]
    receipt: dict[str, Any]
    sha256: str


@cache
def _validator() -> Any:
    name = "node-receipt.v2.schema.json"
    checkout = Path(__file__).resolve().parents[3] / "recipe" / name
    schema_text = (
        checkout.read_text(encoding="utf-8")
        if checkout.is_file()
        else (resources.files("stateaction_contracts") / "_recipe" / name).read_text(
            encoding="utf-8"
        )
    )
    return Draft202012Validator(loads_strict(schema_text))


def _validate(value: object) -> dict[str, Any]:
    if not isinstance(value, dict) or not _validator().is_valid(value):
        raise ValueError("Invalid recipe node receipt")
    return value


def _named(
    entries: list[dict[str, Any]],
    key: str,
    convert: Callable[[dict[str, Any]], Any],
) -> dict[str, Any]:
    values = {entry[key]: convert(entry) for entry in entries}
    if len(values) != len(entries):
        raise ValueError("Duplicate node receipt entry")
    return values


def _count(value: Any) -> int:
    if not isinstance(value, str) or not value.isascii() or not value.isdecimal():
        raise ValueError("Invalid node receipt integer")
    count = int(value)
    if count > 9007199254740991:
        raise ValueError("Node receipt integer exceeds the published bound")
    return count


def _exact_decimal(value: Any) -> str:
    if (
        not isinstance(value, str)
        or not value.isascii()
        or not value.isdecimal()
        or len(value) > 19
        or (len(value) > 1 and value.startswith("0"))
        or int(value) > 9223372036854775807
    ):
        raise ValueError("Invalid node receipt exact decimal")
    return value


def _hand_to_wire(metadata: dict[str, Any]) -> dict[str, Any]:
    result = dict(metadata)
    if "simulation" in result:
        simulation = dict(result["simulation"])
        simulation.pop("schema", None)
        result["simulation"] = simulation
    checks = []
    for check in result["checks"]:
        fields = dict(check)
        if "measurements" in fields:
            fields["measurements"] = {
                "entries": [
                    {"name": name, "value": _exact_decimal(value)}
                    for name, value in sorted(fields["measurements"].items())
                ]
            }
        checks.append(fields)
    result["checks"] = checks
    return result


def _hand_from_wire(metadata: dict[str, Any]) -> dict[str, Any]:
    if (
        not isinstance(metadata.get("provenance"), dict)
        or not isinstance(metadata.get("attestation"), dict)
        or metadata.get("metric_accuracy_validated") is not False
    ):
        raise ValueError("Invalid node receipt hand metadata")
    if "simulation" in metadata:
        metadata["simulation"]["schema"] = SIMULATION_SCHEMA
    for clip in metadata["clips"]:
        if "files" in clip or "clip_ordinal" not in clip:
            raise ValueError("Invalid node receipt clip inventory or ordinal")
        for key in ("source_start_ns", "source_end_ns", "duration_ns"):
            _exact_decimal(clip.get(key))
    for check in metadata["checks"]:
        if "measurements" in check:
            check["measurements"] = _named(
                check["measurements"]["entries"],
                "name",
                lambda entry: _exact_decimal(entry["value"]),
            )
    return metadata


def _to_wire(receipt: dict[str, Any]) -> dict[str, Any]:
    result = dict(receipt)
    del result["schema"]
    result["kind"] = KIND
    if "observedGpu" in result and result["observedGpu"] is None:
        del result["observedGpu"]
        result["observedGpuNull"] = True
    binding = dict(result["binding"])
    if "gpu" in binding and binding["gpu"] is None:
        del binding["gpu"]
        binding["gpuNull"] = True
    result["binding"] = binding
    result["outputs"] = [
        {
            "port": port,
            "kind": output["kind"],
            "files": [
                {**file, "logicalFile": logical_file}
                for logical_file, file in sorted(output["files"].items())
            ],
        }
        for port, output in sorted(result["outputs"].items())
    ]
    result["counts"] = [
        {"name": name, "value": value}
        for name, value in sorted(result["counts"].items())
    ]
    if "handMetadata" in result:
        result["handMetadata"] = _hand_to_wire(result["handMetadata"])
    return result


def _file(entry: dict[str, Any]) -> dict[str, Any]:
    fields = {key: value for key, value in entry.items() if key != "logicalFile"}
    fields["sizeBytes"] = _count(fields["sizeBytes"])
    return fields


def _from_wire(message: NodeReceipt) -> dict[str, Any]:
    result = MessageToDict(message, always_print_fields_with_no_presence=True)
    del result["kind"]
    result["schema"] = SCHEMA
    if "observedGpuNull" in result:
        if result.pop("observedGpuNull") is not True:
            raise ValueError("Invalid node receipt explicit null marker")
        result["observedGpu"] = None
    if "gpuNull" in result["binding"]:
        if result["binding"].pop("gpuNull") is not True:
            raise ValueError("Invalid node receipt explicit null marker")
        result["binding"]["gpu"] = None
    result["outputs"] = _named(
        result["outputs"],
        "port",
        lambda port: {
            "kind": port["kind"],
            "files": _named(port["files"], "logicalFile", _file),
        },
    )
    result["counts"] = _named(
        result["counts"], "name", lambda entry: _count(entry["value"])
    )
    if message.HasField("hand_metadata"):
        result["handMetadata"] = _hand_from_wire(
            MessageToDict(
                message.hand_metadata,
                preserving_proto_field_name=True,
                always_print_fields_with_no_presence=True,
            )
        )
    return result


def decode_node_receipt(
    data: bytes, *, expected: Literal["json", "protobuf"] | None = None
) -> DecodedNodeReceipt:
    if not 0 < len(data) <= MAX_BYTES:
        raise ValueError("Node receipt exceeds its byte limit")
    message = None
    if expected != "json":
        try:
            parsed = NodeReceipt.FromString(data)
            if parsed.kind == KIND:
                message = parsed
        except DecodeError:
            # Only strict UTF-8 JSON is eligible for the legacy fallback.
            pass
    encoding: Literal["json", "protobuf"]
    if message is not None:
        encoding = "protobuf"
        try:
            receipt = _validate(_from_wire(message))
        except KeyError as error:
            raise ValueError("Malformed binary node receipt") from error
    elif expected != "protobuf" and data.lstrip(b" \t\r\n").startswith(b"{"):
        encoding = "json"
        receipt = _validate(loads_strict(data.decode("utf-8")))
    else:
        raise ValueError("Invalid node receipt format")
    if (
        len(
            json.dumps(
                receipt, allow_nan=False, ensure_ascii=False, separators=(",", ":")
            ).encode("utf-8")
        )
        > 1024 * 1024
    ):
        raise ValueError("Node receipt projection exceeds its byte limit")
    return DecodedNodeReceipt(encoding, receipt, sha256(data).hexdigest())


def encode_node_receipt(receipt: dict[str, Any]) -> bytes:
    message = ParseDict(_to_wire(_validate(receipt)), NodeReceipt())
    data = message.SerializeToString(deterministic=True)
    if decode_node_receipt(data, expected="protobuf").receipt != receipt:
        raise ValueError("Node receipt cannot be represented")
    return data
