"""Typed compiled recipe graph wire projection with its existing JSON identity."""

from __future__ import annotations

import json
from functools import cache
from importlib.resources import files
from pathlib import Path
from typing import Any

from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message import DecodeError
from jsonschema import Draft202012Validator

from .canonical import MAX_SAFE, canonical_json, request_sha256
from .compiled_graph_pb2 import CompiledRecipeGraph

MAX_BYTES = 512 * 1024
SCHEMA = "stateaction.compiled-recipe/v1"


@cache
def _validator() -> Any:
    name = "compiled-graph.v1.schema.json"
    checkout = Path(__file__).resolve().parents[3] / "recipe" / name
    schema = (
        checkout.read_text(encoding="utf-8")
        if checkout.is_file()
        else files(__package__).joinpath("_recipe", name).read_text(encoding="utf-8")
    )
    return Draft202012Validator(json.loads(schema))


def _validate(graph: dict[str, Any], *, ref: str | None, sha256: str | None) -> None:
    if not _validator().is_valid(graph):
        raise ValueError("Invalid compiled recipe schema")
    body = {
        key: value
        for key, value in graph.items()
        if key not in {"recipeSha256", "authoring"}
    }
    if (
        (ref is not None and graph["recipe"] != ref)
        or (sha256 is not None and graph["recipeSha256"] != sha256)
        or request_sha256(body) != graph["recipeSha256"]
    ):
        raise ValueError("Compiled recipe identity mismatch")
    canonical_json(graph["authoring"])


def _sorted_entries(value: dict[str, Any]) -> list[tuple[str, Any]]:
    return sorted(value.items(), key=lambda item: item[0].encode("utf-16-be"))


def _unique_record(rows: list[dict[str, Any]], key: str) -> dict[str, dict[str, Any]]:
    record = {}
    for row in rows:
        field = row[key]
        if field in record:
            raise ValueError("Duplicate compiled recipe field")
        record[field] = {name: value for name, value in row.items() if name != key}
    return record


def _param_to_wire(value: str | bool | int) -> dict[str, Any]:
    if isinstance(value, str):
        return {"text": value}
    if isinstance(value, bool):
        return {"flag": value}
    return {"integer": str(int(value))}


def _param_from_wire(value: dict[str, Any]) -> str | bool | int:
    if "text" in value:
        return str(value["text"])
    if "flag" in value:
        return bool(value["flag"])
    if "integer" in value:
        integer = int(value["integer"])
        if -MAX_SAFE <= integer <= MAX_SAFE:
            return integer
        raise ValueError("Noncanonical compiled recipe parameter")
    raise ValueError("Missing compiled recipe parameter value")


def _node_to_wire(node_id: str, node: dict[str, Any]) -> dict[str, Any]:
    return {
        **node,
        "id": node_id,
        "inputs": [
            {"port": port, "origin": edge["from"], "type": edge["type"]}
            for port, edge in _sorted_entries(node["inputs"])
        ],
        "outputs": [
            {"port": port, "type": kind}
            for port, kind in _sorted_entries(node["outputs"])
        ],
        "params": [
            {"name": name, **_param_to_wire(value)}
            for name, value in _sorted_entries(node["params"])
        ],
    }


def compiled_graph_to_wire(
    graph: dict[str, Any], *, ref: str | None = None, sha256: str | None = None
) -> CompiledRecipeGraph:
    _validate(graph, ref=ref, sha256=sha256)
    authoring = graph["authoring"]
    wire = {key: value for key, value in graph.items() if key != "schema"}
    wire["authoring"] = {
        **authoring,
        "nodeSources": [
            {"node": node, "location": location}
            for node, location in _sorted_entries(authoring["nodeSources"])
        ],
    }
    wire["nodes"] = [
        _node_to_wire(node_id, node)
        for node_id, node in _sorted_entries(graph["nodes"])
    ]
    return ParseDict(wire, CompiledRecipeGraph())


def compiled_graph_from_wire(
    graph: CompiledRecipeGraph, *, ref: str | None = None, sha256: str | None = None
) -> dict[str, Any]:
    doc = MessageToDict(graph, always_print_fields_with_no_presence=True)
    doc["schema"] = SCHEMA
    doc.setdefault("fanOut", None)
    nodes = _unique_record(doc["nodes"], "id")
    for node in nodes.values():
        node["inputs"] = {
            port: {"from": value["origin"], "type": value["type"]}
            for port, value in _unique_record(node["inputs"], "port").items()
        }
        node["outputs"] = {
            port: value["type"]
            for port, value in _unique_record(node["outputs"], "port").items()
        }
        node["params"] = {
            name: _param_from_wire(value)
            for name, value in _unique_record(node["params"], "name").items()
        }
        if "resources" in node:
            node["resources"].setdefault("gpu", None)
    doc["nodes"] = nodes
    if "authoring" in doc:
        doc["authoring"]["nodeSources"] = {
            node: value["location"]
            for node, value in _unique_record(
                doc["authoring"]["nodeSources"], "node"
            ).items()
        }
    _validate(doc, ref=ref, sha256=sha256)
    return doc


def decode_compiled_graph(
    data: bytes, *, ref: str | None = None, sha256: str | None = None
) -> dict[str, Any]:
    if not 0 < len(data) <= MAX_BYTES:
        raise ValueError("Compiled recipe exceeds its byte limit")
    try:
        wire = CompiledRecipeGraph.FromString(data)
    except DecodeError as error:
        raise ValueError("Malformed binary compiled recipe") from error
    return compiled_graph_from_wire(wire, ref=ref, sha256=sha256)


def encode_compiled_graph(
    graph: dict[str, Any], *, ref: str | None = None, sha256: str | None = None
) -> bytes:
    data = compiled_graph_to_wire(graph, ref=ref, sha256=sha256).SerializeToString(
        deterministic=True
    )
    if canonical_json(
        decode_compiled_graph(data, ref=ref, sha256=sha256)
    ) != canonical_json(graph):
        raise ValueError("Compiled recipe cannot be represented")
    return data
