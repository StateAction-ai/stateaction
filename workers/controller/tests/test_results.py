"""Unit tests for workers/controller results parsing (including SA-185 zlib receipts)."""

from __future__ import annotations

import json
import unittest
import zlib

from stateaction_controller.results import parse_graph_result


class GraphResultParsingTests(unittest.TestCase):
    def test_accepts_uncompressed_and_zlib_compressed_graph_receipts(self) -> None:
        inner = {
            "receipt": json.dumps(
                {
                    "schema": "stateaction.recipe-node-receipt/v1",
                    "handMetadata": {"padding": "x" * 10000},
                }
            ),
            "files": [
                {
                    "port": "poses",
                    "logicalFile": "rrd_0",
                    "name": "rrd_0.rrd",
                    "fileId": "f1",
                }
            ],
        }
        raw = json.dumps(inner).encode("utf-8")
        self.assertGreater(len(raw), 8192)
        compressed = zlib.compress(raw, level=9)
        self.assertLess(len(compressed), 4096)

        plain_env = {
            "schemaVersion": 3,
            "functionCallId": "fc-abc123",
            "exitCode": 0,
            "receipt": inner,
        }
        self.assertEqual(parse_graph_result(plain_env, "fc-abc123"), plain_env)

        zlib_env = {
            "schemaVersion": 3,
            "functionCallId": "fc-abc123",
            "exitCode": 0,
            "receipt": {"zlib": compressed},
        }
        parsed = parse_graph_result(zlib_env, "fc-abc123")
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["receipt"], inner)

    def test_rejects_corrupt_or_oversized_zlib_receipts(self) -> None:
        bad_zlib = {
            "schemaVersion": 3,
            "functionCallId": "fc-abc123",
            "exitCode": 0,
            "receipt": {"zlib": b"not-valid-zlib"},
        }
        self.assertIsNone(parse_graph_result(bad_zlib, "fc-abc123"))

        bomb = zlib.compress(b"a" * 1_100_000, level=9)
        bomb_env = {
            "schemaVersion": 3,
            "functionCallId": "fc-abc123",
            "exitCode": 0,
            "receipt": {"zlib": bomb},
        }
        self.assertIsNone(parse_graph_result(bomb_env, "fc-abc123"))

        trailing = {
            "schemaVersion": 3,
            "functionCallId": "fc-abc123",
            "exitCode": 0,
            "receipt": {
                "zlib": zlib.compress(
                    json.dumps({"receipt": "{}", "files": []}).encode("utf-8")
                )
                + b"trailing"
            },
        }
        self.assertIsNone(parse_graph_result(trailing, "fc-abc123"))


if __name__ == "__main__":
    unittest.main()
