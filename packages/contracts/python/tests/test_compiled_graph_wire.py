import json
import unittest
from pathlib import Path

from stateaction_contracts.canonical import MAX_SAFE, request_sha256
from stateaction_contracts.compiled_graph import (
    MAX_BYTES,
    compiled_graph_from_wire,
    compiled_graph_to_wire,
    decode_compiled_graph,
    encode_compiled_graph,
)
from stateaction_contracts.recipe_graph import MODULES, VerifiedGraph

ROOT = Path(__file__).resolve().parents[4]
RECIPES = ROOT / "recipes" / "compiled"
SCHEMA = ROOT / "packages" / "contracts" / "recipe" / "compiled-graph.v1.schema.json"


def read_recipe() -> dict:
    return json.loads((RECIPES / "cpu_hand_canary.json").read_text())


class CompiledGraphWireTest(unittest.TestCase):
    def test_published_graphs_keep_exact_identity_and_shape(self):
        for file in sorted(RECIPES.glob("*.json")):
            with self.subTest(file=file.name):
                graph = json.loads(file.read_text())
                identity = {"ref": graph["recipe"], "sha256": graph["recipeSha256"]}
                self.assertEqual(
                    decode_compiled_graph(
                        encode_compiled_graph(graph, **identity), **identity
                    ),
                    graph,
                )
        graph = read_recipe()
        locks = {
            mod: json.loads(
                (ROOT / "modules" / mod.split("@")[0] / "module.lock.json").read_text()
            )
            for mod in MODULES
        }
        verified = VerifiedGraph(
            decode_compiled_graph(encode_compiled_graph(graph)),
            graph["recipeSha256"],
            json.loads(SCHEMA.read_text()),
            locks,
        )
        self.assertEqual(verified.sha256, graph["recipeSha256"])

    def test_typed_params_preserve_safe_ints_false_and_empty_string(self):
        graph = read_recipe()
        graph["fanOut"] = None
        graph["nodes"][graph["topoOrder"][0]]["params"] = {
            "minimum": -MAX_SAFE,
            "maximum": MAX_SAFE,
            "off": False,
            "zero": 0,
            "empty": "",
            "🧪": "unicode",
            "": True,
        }
        graph["recipeSha256"] = request_sha256(
            {
                key: value
                for key, value in graph.items()
                if key not in {"authoring", "recipeSha256"}
            }
        )
        decoded = decode_compiled_graph(encode_compiled_graph(graph))
        self.assertEqual(decoded, graph)
        self.assertIs(
            type(decoded["nodes"][graph["topoOrder"][0]]["params"]["off"]), bool
        )

    def test_rejects_duplicate_missing_unsafe_or_changed_wire(self):
        graph = read_recipe()
        wire = compiled_graph_to_wire(graph)
        wire.nodes.add().CopyFrom(wire.nodes[0])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            compiled_graph_from_wire(wire)
        del wire.nodes[-1]
        wire.nodes[0].params.add(name="bad")
        with self.assertRaisesRegex(ValueError, "Missing compiled recipe parameter"):
            compiled_graph_from_wire(wire)
        wire.nodes[0].params[0].integer = MAX_SAFE + 1
        with self.assertRaisesRegex(ValueError, "Noncanonical"):
            compiled_graph_from_wire(wire)
        del wire.nodes[0].params[0]
        wire.nodes[0].module_lock_sha256 = "a" * 64
        with self.assertRaisesRegex(ValueError, "identity mismatch"):
            compiled_graph_from_wire(wire)
        with self.assertRaisesRegex(ValueError, "byte limit"):
            decode_compiled_graph(bytes(MAX_BYTES + 1))
