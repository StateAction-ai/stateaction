"""Validate physical completion evidence for exactly the admitted call."""

import json
import re
import zlib
from base64 import b64decode, b64encode
from binascii import Error as Base64Error

from stateaction_contracts import validate_value
from stateaction_contracts.node_process import (
    RESULT_HEADER,
    RESULT_MAX_BYTES,
    decode_result,
    result_from_log_line,
)
from stateaction_contracts.node_receipt import MAX_BYTES


def call_id_valid(call_id):
    return isinstance(call_id, str) and re.fullmatch(r"fc-[A-Za-z0-9]{1,77}", call_id)


def parse_receipt(value, identity, exit_code):
    if (
        not isinstance(value, dict)
        or not validate_value("jobs.stage-receipt.v1", value).valid
    ):
        return None
    if tuple(value[key] for key in ("jobId", "stage", "module")) != identity:
        return None
    if exit_code is not None and (value["status"] == "succeeded") != (exit_code == 0):
        return None
    return value


def parse_result(value, call_id, stage=None):
    if not isinstance(value, dict) or not call_id_valid(call_id):
        return None
    required = {"schemaVersion", "functionCallId", "exitCode"}
    if stage:
        required.add("receipt")
    if not required <= value.keys() <= required | {"callBinding"}:
        return None
    if (
        type(value["schemaVersion"]) is not int
        or value["schemaVersion"] != (2 if stage else 1)
        or value["functionCallId"] != call_id
        or type(value["exitCode"]) is not int
        or abs(value["exitCode"]) > 255
    ):
        return None
    if "callBinding" in value and (
        not isinstance(value["callBinding"], str)
        or not re.fullmatch(r"[0-9a-f]{64}", value["callBinding"])
    ):
        return None
    if (
        stage
        and value["receipt"] is not None
        and not parse_receipt(value["receipt"], stage, value["exitCode"])
    ):
        return None
    return value


def parse_graph_result(value, call_id):
    if (
        not isinstance(value, dict)
        or not call_id_valid(call_id)
        or value.keys() != {"schemaVersion", "functionCallId", "exitCode", "receipt"}
        or type(value["schemaVersion"]) is not int
        or value["schemaVersion"] != 3
        or value["functionCallId"] != call_id
        or type(value["exitCode"]) is not int
        or abs(value["exitCode"]) > 255
    ):
        return None
    receipt = value["receipt"]
    if value["exitCode"] != 0:
        return value if receipt is None else None
    try:
        if isinstance(receipt, dict) and receipt.keys() == {"protobuf"}:
            frame = receipt["protobuf"]
            if not isinstance(frame, bytes):
                return None
            return {**value, "receipt": _typed_result(decode_result(frame))}
    except ValueError:
        return None
    if (
        isinstance(receipt, dict)
        and receipt.keys() == {"zlib"}
        and isinstance(receipt["zlib"], bytes)
        and 0 < len(receipt["zlib"]) <= RESULT_MAX_BYTES
    ):
        try:
            decomp = zlib.decompressobj()
            raw = decomp.decompress(receipt["zlib"], RESULT_MAX_BYTES + 1)
            if (
                not decomp.eof
                or decomp.unconsumed_tail
                or decomp.unused_data
                or len(raw) > RESULT_MAX_BYTES
            ):
                return None
            if raw.startswith(RESULT_HEADER):
                return {**value, "receipt": _typed_result(decode_result(raw))}
            receipt = json.loads(raw)
        except (zlib.error, ValueError, TypeError, RecursionError):
            return None
        value = {**value, "receipt": receipt}
    return value if parse_graph_payload(receipt) is not None else None


def _typed_result(decoded):
    receipt, files = decoded
    return {"receiptBytes": receipt, "files": files}


def receipt_for_graph_action(result: dict) -> str | bytes:
    if "receiptBytes" in result:
        return result["receiptBytes"]
    if "receipt" in result:
        return result["receipt"]
    encoded = result["receiptBase64"]
    if not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_BYTES + 2) // 3):
        raise ValueError("Graph receipt exceeds its bound")
    raw = b64decode(encoded, validate=True)
    if not 0 < len(raw) <= MAX_BYTES or b64encode(raw).decode("ascii") != encoded:
        raise ValueError("Invalid graph receipt carrier")
    return raw


def parse_graph_payload(receipt):
    if isinstance(receipt, bytes):
        try:
            return _typed_result(result_from_log_line(receipt))
        except ValueError:
            return None
    if (
        not isinstance(receipt, dict)
        or receipt.keys() not in ({"receipt", "files"}, {"receiptBase64", "files"})
        or not isinstance(receipt["files"], list)
        or len(receipt["files"]) > 2000
    ):
        return None
    if "receipt" in receipt and not isinstance(receipt["receipt"], str):
        return None
    try:
        value = receipt_for_graph_action(receipt)
        size = len(value.encode("utf-8")) if isinstance(value, str) else len(value)
        if (
            size <= MAX_BYTES
            and len(json.dumps(receipt, allow_nan=False).encode()) <= RESULT_MAX_BYTES
        ):
            return receipt
    except (Base64Error, ValueError, TypeError, RecursionError):
        pass
    return None
