"""Decode the stored graph result into the artifact reader's semantic model."""

from collections.abc import Callable
from typing import Any

from google.protobuf.json_format import MessageToDict
from google.protobuf.message import DecodeError
from stateaction_contracts import validate_value
from stateaction_contracts.clip_plan import clip_plan_from_wire
from stateaction_contracts.result_manifest_pb2 import GraphResultManifest


def _named(
    entries: list[dict[str, Any]], convert: Callable[[dict[str, Any]], Any]
) -> dict[str, Any]:
    values = {entry["name"]: convert(entry) for entry in entries}
    if len(values) != len(entries):
        raise ValueError("Duplicate graph result field")
    return values


def decode_graph_result(data: bytes) -> dict[str, Any]:
    """Read a bounded Protobuf manifest and validate its projected semantics."""
    try:
        message = GraphResultManifest.FromString(data)
        if message.kind != "stateaction.processing_result":
            raise ValueError("Invalid graph result kind")
        doc: dict[str, Any] = MessageToDict(
            message,
            preserving_proto_field_name=True,
            always_print_fields_with_no_presence=True,
        )
        doc.pop("kind")
        scope = message.WhichOneof("scope")
        doc.update(schema="stateaction.processing_result.v8", scope=scope)
        for node in doc["nodes"]:
            for nullable in (
                "error_code",
                "execution_ref",
                "receipt_sha256",
                "source_job_id",
            ):
                node.setdefault(nullable, None)
            node["counts"] = _named(node["counts"], lambda entry: int(entry["value"]))
        if scope == "recording":
            doc.update(
                clip_plan=clip_plan_from_wire(doc.pop("recording")["clip_plan"]),
                clips=[],
                checks=[],
            )
        elif scope == "clip":
            doc.update(doc.pop("clip"))
            for check in doc["checks"]:
                if "measurements" in check:
                    check["measurements"] = _named(
                        check["measurements"]["entries"], lambda entry: entry["value"]
                    )
            if "simulation" in doc:
                doc["simulation"]["schema"] = "stateaction.simulation_provenance.v1"
        else:
            raise ValueError("Missing graph result scope")
        verdict = validate_value("artifacts.processing-result.v8", doc)
        if verdict.valid and scope == "recording":
            verdict = validate_value("artifacts.clip-plan.v1", doc["clip_plan"])
        if not verdict.valid:
            raise ValueError("Invalid graph result contract")
        return doc
    except (DecodeError, KeyError) as error:
        raise ValueError("Malformed graph result") from error
