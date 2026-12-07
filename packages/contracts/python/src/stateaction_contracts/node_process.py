"""Bounded process frames for graph node bootstraps and successful results."""

import re
from base64 import b64decode, b64encode
from binascii import Error as Base64Error
from typing import Any

from google.protobuf.message import DecodeError

from .node_process_pb2 import NodeBootstrap, NodeModalBootstrap, NodeResult
from .node_receipt import MAX_BYTES as MAX_RECEIPT_BYTES

BOOTSTRAP_HEADER = b"\x00SANB"
RESULT_HEADER = b"\x00SANR"
RESULT_LOG_PREFIX = b"stateactionNodeResult:"
MODAL_BOOTSTRAP_PREFIX = "stateaction.node-bootstrap:"
LOCAL_BOOTSTRAP_MAX_BYTES = 32768
MODAL_BOOTSTRAP_MAX_BYTES = 8192
RESULT_MAX_BYTES = 1000000

_UUID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
_DIGEST = r"[0-9a-f]{64}"
_COMMON = {
    "apiUrl": ("api_url", r"https?://[^\x00-\x20\x7f]{1,2040}"),
    "jobId": ("job_id", _UUID),
    "nodeId": ("node_id", r"[a-z][a-z0-9_]{0,31}"),
    "recipeSha256": ("recipe_sha256", _DIGEST),
    "bindingSha256": ("binding_sha256", _DIGEST),
    "bootstrapToken": ("bootstrap_token", r"sa_svc_[A-Za-z0-9_-]{43}"),
}
_MODAL = {
    "functionId": ("function_id", r"fu-[A-Za-z0-9]{1,77}"),
    "runtimeDefinitionSha256": ("runtime_definition_sha256", _DIGEST),
    "nodeDeadline": (
        "node_deadline",
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?Z",
    ),
    "module": ("module", r"[a-z][a-z0-9_]{0,31}@[1-9][0-9]{0,8}"),
    "codeRevision": ("code_revision", r"[0-9a-f]{40}"),
    "imageSha256": ("image_sha256", _DIGEST),
    "paramsSha256": ("params_sha256", _DIGEST),
}
_FILES = {
    "port": ("port", r"[a-z][a-z0-9_]{0,31}"),
    "logicalFile": ("logical_file", r"[a-z][a-z0-9_]{0,63}"),
    "name": ("name", r"[A-Za-z0-9_.-]{1,128}"),
    "fileId": ("file_id", _UUID),
}
_GPU = r"[A-Za-z0-9][A-Za-z0-9 ._+/-]{0,127}"


def _matches(value: object, pattern: str) -> bool:
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def _bootstrap_shape(bootstrap: dict[str, Any]) -> None:
    keys = bootstrap.keys()
    if keys == _COMMON.keys():
        fields = _COMMON
    elif keys in (
        _COMMON.keys() | _MODAL.keys() | {"schemaVersion", "gpu"},
        _COMMON.keys() | _MODAL.keys() | {"schemaVersion", "gpu", "observedGpu"},
    ):
        fields = {**_COMMON, **_MODAL}
        if (
            type(bootstrap["schemaVersion"]) is not int
            or bootstrap["schemaVersion"] != 1
        ):
            raise ValueError("Invalid node bootstrap")
        for key in ("gpu", "observedGpu"):
            if (gpu := bootstrap.get(key)) is not None and not _matches(gpu, _GPU):
                raise ValueError("Invalid node bootstrap")
    else:
        raise ValueError("Invalid node bootstrap")
    if not all(
        _matches(bootstrap[key], pattern) for key, (_, pattern) in fields.items()
    ):
        raise ValueError("Invalid node bootstrap")


def encode_bootstrap(bootstrap: dict[str, Any]) -> bytes:
    _bootstrap_shape(bootstrap)
    message = NodeBootstrap(
        **{name: bootstrap[key] for key, (name, _) in _COMMON.items()}
    )
    if "schemaVersion" in bootstrap:
        message.modal.CopyFrom(
            NodeModalBootstrap(
                **{name: bootstrap[key] for key, (name, _) in _MODAL.items()}
            )
        )
        if bootstrap["gpu"] is not None:
            message.modal.gpu = bootstrap["gpu"]
        if "observedGpu" in bootstrap:
            message.modal.observed_gpu.SetInParent()
            if bootstrap["observedGpu"] is not None:
                message.modal.observed_gpu.name = bootstrap["observedGpu"]
    return BOOTSTRAP_HEADER + message.SerializeToString(deterministic=True)


def decode_bootstrap(frame: bytes) -> dict[str, Any]:
    if len(frame) > LOCAL_BOOTSTRAP_MAX_BYTES or not frame.startswith(BOOTSTRAP_HEADER):
        raise ValueError("Invalid node bootstrap frame")
    try:
        message = NodeBootstrap.FromString(frame[len(BOOTSTRAP_HEADER) :])
    except DecodeError:
        raise ValueError("Invalid node bootstrap frame") from None
    value = {key: getattr(message, name) for key, (name, _) in _COMMON.items()}
    if message.HasField("modal"):
        modal = message.modal
        value.update({key: getattr(modal, name) for key, (name, _) in _MODAL.items()})
        value.update(schemaVersion=1, gpu=modal.gpu if modal.HasField("gpu") else None)
        if modal.HasField("observed_gpu"):
            observation = modal.observed_gpu
            value["observedGpu"] = (
                observation.name if observation.HasField("name") else None
            )
    _bootstrap_shape(value)
    return value


def encode_modal_bootstrap(bootstrap: dict[str, Any]) -> str:
    if "schemaVersion" not in bootstrap or "observedGpu" in bootstrap:
        raise ValueError("Invalid Modal bootstrap")
    argument = MODAL_BOOTSTRAP_PREFIX + b64encode(encode_bootstrap(bootstrap)).decode(
        "ascii"
    )
    if len(argument) > MODAL_BOOTSTRAP_MAX_BYTES:
        raise ValueError("Invalid Modal bootstrap")
    return argument


def _decode_base64(encoded: str, limit: int) -> bytes:
    if len(encoded) > 4 * ((limit + 2) // 3):
        raise ValueError("Invalid node transport encoding")
    try:
        frame = b64decode(encoded, validate=True)
    except (Base64Error, ValueError):
        raise ValueError("Invalid node transport encoding") from None
    if len(frame) > limit or b64encode(frame).decode("ascii") != encoded:
        raise ValueError("Invalid node transport encoding")
    return frame


def decode_modal_bootstrap(argument: str) -> dict[str, Any]:
    if len(argument) > MODAL_BOOTSTRAP_MAX_BYTES or not argument.startswith(
        MODAL_BOOTSTRAP_PREFIX
    ):
        raise ValueError("Invalid Modal bootstrap")
    bootstrap = decode_bootstrap(
        _decode_base64(
            argument[len(MODAL_BOOTSTRAP_PREFIX) :], MODAL_BOOTSTRAP_MAX_BYTES
        )
    )
    if "schemaVersion" not in bootstrap or "observedGpu" in bootstrap:
        raise ValueError("Invalid Modal bootstrap")
    return bootstrap


def _result_shape(receipt: bytes, files: list[dict[str, str]]) -> None:
    if not isinstance(receipt, bytes) or not 0 < len(receipt) <= MAX_RECEIPT_BYTES:
        raise ValueError("Invalid node result receipt")
    if (
        not isinstance(files, list)
        or len(files) > 2000
        or any(
            not isinstance(file, dict)
            or file.keys() != _FILES.keys()
            or any(
                not _matches(file[key], pattern) for key, (_, pattern) in _FILES.items()
            )
            for file in files
        )
    ):
        raise ValueError("Invalid node result inventory")


def encode_result(receipt: bytes, files: list[dict[str, str]]) -> bytes:
    _result_shape(receipt, files)
    result = NodeResult(receipt=receipt)
    for file in files:
        result.files.add(**{name: file[key] for key, (name, _) in _FILES.items()})
    frame = RESULT_HEADER + result.SerializeToString(deterministic=True)
    if len(frame) > RESULT_MAX_BYTES:
        raise ValueError("Invalid node result frame")
    return frame


def decode_result(frame: bytes) -> tuple[bytes, list[dict[str, str]]]:
    if len(frame) > RESULT_MAX_BYTES or not frame.startswith(RESULT_HEADER):
        raise ValueError("Invalid node result frame")
    try:
        result = NodeResult.FromString(frame[len(RESULT_HEADER) :])
    except DecodeError:
        raise ValueError("Invalid node result frame") from None
    if len(result.files) > 2000:
        raise ValueError("Invalid node result inventory")
    files = [
        {key: getattr(file, name) for key, (name, _) in _FILES.items()}
        for file in result.files
    ]
    _result_shape(result.receipt, files)
    return result.receipt, files


def result_log_line(frame: bytes) -> bytes:
    line = RESULT_LOG_PREFIX + b64encode(frame)
    if len(line) + 1 > RESULT_MAX_BYTES:
        raise ValueError("Invalid node result log frame")
    return line


def result_from_log_line(line: bytes) -> tuple[bytes, list[dict[str, str]]]:
    if len(line) + 1 > RESULT_MAX_BYTES or not line.startswith(RESULT_LOG_PREFIX):
        raise ValueError("Invalid node result log frame")
    try:
        encoded = line[len(RESULT_LOG_PREFIX) :].decode("ascii")
    except UnicodeDecodeError:
        raise ValueError("Invalid node result log frame") from None
    return decode_result(_decode_base64(encoded, RESULT_MAX_BYTES))
