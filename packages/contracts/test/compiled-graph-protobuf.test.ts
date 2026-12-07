import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import {
  COMPILED_GRAPH_MAX_BYTES,
  compiledGraphFromWire,
  compiledGraphToWire,
  decodeCompiledGraph,
  encodeCompiledGraph,
  readCompiledRecipe,
  requestSha256,
  type CompiledGraph,
} from "../src/index.js";

const root = new URL("../../../", import.meta.url);
const recipes = new URL("recipes/compiled/", root);

function readRecipe(name: string): CompiledGraph {
  return JSON.parse(readFileSync(new URL(name, recipes), "utf8"));
}

test("published compiled graphs retain full values, recipe IDs and module locks", () => {
  for (const file of readdirSync(recipes).filter((file) =>
    file.endsWith(".json"),
  )) {
    const graph = readRecipe(file);
    const expected = { ref: graph.recipe, sha256: graph.recipeSha256 };
    const decoded = decodeCompiledGraph(
      encodeCompiledGraph(graph, expected),
      expected,
    );
    const locks = new Map(
      Object.values(graph.nodes).map(({ module }) => [
        module,
        JSON.parse(
          readFileSync(
            new URL(`modules/${module.split("@")[0]}/module.lock.json`, root),
            "utf8",
          ),
        ),
      ]),
    );
    assert.deepEqual(
      readCompiledRecipe(decoded, expected.ref, expected.sha256, locks),
      graph,
    );
  }
});

test("typed parameters preserve safe signed integers, false, empty text and order", () => {
  const graph = readRecipe("cpu_hand_canary.json");
  graph.nodes[graph.topoOrder[0]!]!.params = {
    zero: 0,
    negative: Number.MIN_SAFE_INTEGER,
    positive: Number.MAX_SAFE_INTEGER,
    disabled: false,
    text: "",
    "🧪": "unicode",
    "": true,
  };
  graph.fanOut = null;
  const { authoring: _, recipeSha256: __, ...identity } = graph;
  graph.recipeSha256 = requestSha256(identity);
  const wire = compiledGraphToWire(graph);
  assert.deepEqual(wire.topoOrder, graph.topoOrder);
  assert.equal(wire.fanOut, undefined);
  assert.deepEqual(decodeCompiledGraph(encodeCompiledGraph(graph)), graph);
  const alternate = structuredClone(graph);
  alternate.nodes = Object.fromEntries(
    Object.entries(alternate.nodes).reverse(),
  );
  assert.deepEqual(encodeCompiledGraph(alternate), encodeCompiledGraph(graph));
});

test("decoder rejects duplicate structure, missing typed values and changed digest", () => {
  const graph = readRecipe("cpu_hand_canary.json");
  const wire = compiledGraphToWire(graph);
  wire.nodes.push(wire.nodes[0]!);
  assert.throws(() => compiledGraphFromWire(wire), /Duplicate/);
  wire.nodes.pop();
  const node = wire.nodes[0]!;
  node.params.push({
    $typeName: "stateaction.jobs.CompiledRecipeParam",
    name: "bad",
    value: { case: undefined },
  });
  assert.throws(
    () => compiledGraphFromWire(wire),
    /Missing compiled recipe parameter/,
  );
  node.params[0]!.value = { case: "integer", value: 9007199254740992n };
  assert.throws(() => compiledGraphFromWire(wire), /Noncanonical/);
  node.params.pop();
  node.moduleLockSha256 = "a".repeat(64);
  assert.throws(() => compiledGraphFromWire(wire), /identity mismatch/);
  assert.throws(
    () => decodeCompiledGraph(new Uint8Array(COMPILED_GRAPH_MAX_BYTES + 1)),
    /byte limit/,
  );
});
