import {
  create,
  fromBinary,
  toBinary,
  toJson,
  type JsonObject,
} from "@bufbuild/protobuf";
import { canonicalJson } from "./canonical.js";
import type { CompiledGraph } from "./compiled-graph.generated.js";
import { readCompiledGraph } from "./compiled-recipe.js";
import {
  CompiledRecipeGraphSchema,
  type CompiledRecipeGraph,
  type CompiledRecipeParam,
} from "./proto/compiled_graph_pb.js";

export const COMPILED_GRAPH_MAX_BYTES = 512 * 1024;
type ExpectedGraphIdentity = Parameters<typeof readCompiledGraph>[1];
const graphSchema = "stateaction.compiled-recipe/v1";

function entries<T>(record: Record<string, T>) {
  return Object.keys(record)
    .sort()
    .map((key) => [key, record[key]!] as const);
}

function uniqueRecord<T, Value>(
  values: T[],
  keyOf: (value: T) => string,
  project: (value: T) => Value,
) {
  const entries = new Map<string, Value>();
  for (const value of values) {
    const key = keyOf(value);
    if (entries.has(key))
      throw new TypeError("Duplicate compiled recipe field");
    entries.set(key, project(value));
  }
  return Object.fromEntries(entries);
}

function encodeParam(
  value: string | number | boolean,
): CompiledRecipeParam["value"] {
  if (typeof value === "string") return { case: "text", value };
  if (typeof value === "boolean") return { case: "flag", value };
  return { case: "integer", value: BigInt(value) };
}

function decodeParam({
  value,
}: CompiledRecipeParam): string | number | boolean {
  switch (value.case) {
    case "text":
    case "flag":
      return value.value;
    case "integer": {
      const integer = Number(value.value);
      if (Number.isSafeInteger(integer)) return integer;
      throw new TypeError("Noncanonical compiled recipe parameter");
    }
    default:
      throw new TypeError("Missing compiled recipe parameter value");
  }
}

export function compiledGraphToWire(
  input: unknown,
  expected?: ExpectedGraphIdentity,
): CompiledRecipeGraph {
  const {
    schema: _,
    fanOut,
    nodes,
    authoring,
    ...fields
  } = readCompiledGraph(input, expected);
  canonicalJson(authoring);
  return create(CompiledRecipeGraphSchema, {
    ...fields,
    fanOut: fanOut ?? undefined,
    nodes: entries(nodes).map(
      ([id, { inputs, outputs, params, resources, ...node }]) => ({
        ...node,
        id,
        inputs: entries(inputs).map(([port, { from, type }]) => ({
          port,
          origin: from,
          type,
        })),
        outputs: entries(outputs).map(([port, type]) => ({ port, type })),
        params: entries(params).map(([name, value]) => ({
          name,
          value: encodeParam(value),
        })),
        resources: { ...resources, gpu: resources.gpu ?? undefined },
      }),
    ),
    authoring: {
      ...authoring,
      nodeSources: entries(authoring.nodeSources).map(([node, location]) => ({
        node,
        location,
      })),
    },
  });
}

export function compiledGraphFromWire(
  message: CompiledRecipeGraph,
  expected?: ExpectedGraphIdentity,
): CompiledGraph {
  const { authoring } = message;
  if (!authoring) throw new TypeError("Missing compiled recipe authoring");
  const {
    nodes: _,
    fanOut,
    ...fields
  } = toJson(
    CompiledRecipeGraphSchema,
    { ...message, nodes: [], authoring: undefined },
    { alwaysEmitImplicit: true },
  ) as JsonObject;
  const graph = readCompiledGraph(
    {
      ...fields,
      schema: graphSchema,
      fanOut: fanOut ?? null,
      nodes: uniqueRecord(
        message.nodes,
        ({ id }) => id,
        (node) => ({
          scope: node.scope,
          module: node.module,
          moduleLockSha256: node.moduleLockSha256,
          inputs: uniqueRecord(
            node.inputs,
            ({ port }) => port,
            ({ origin, type }) => ({ from: origin, type }),
          ),
          producers: node.producers,
          params: uniqueRecord(node.params, ({ name }) => name, decodeParam),
          resources: node.resources && {
            gpu: node.resources.gpu ?? null,
            budget: node.resources.budget && {
              fixedSeconds: node.resources.budget.fixedSeconds,
              perSourceSecond: node.resources.budget.perSourceSecond,
            },
          },
          outputs: uniqueRecord(
            node.outputs,
            ({ port }) => port,
            ({ type }) => type,
          ),
        }),
      ),
      authoring: {
        kind: authoring.kind,
        files: authoring.files.map(({ path, sha256 }) => ({ path, sha256 })),
        nodeSources: uniqueRecord(
          authoring.nodeSources,
          ({ node }) => node,
          ({ location }) => location,
        ),
      },
    },
    expected,
  );
  // Authoring is intentionally outside the identity but still shares the
  // canonical JSON string domain enforced by the current transport.
  canonicalJson(graph.authoring);
  return graph;
}

function checkSize(data: Uint8Array) {
  if (data.byteLength === 0 || data.byteLength > COMPILED_GRAPH_MAX_BYTES)
    throw new TypeError("Compiled recipe exceeds its byte limit");
}

export function encodeCompiledGraph(
  graph: unknown,
  expected?: ExpectedGraphIdentity,
): Uint8Array<ArrayBuffer> {
  const wire = compiledGraphToWire(graph, expected);
  const bytes = toBinary(CompiledRecipeGraphSchema, wire);
  checkSize(bytes);
  if (
    canonicalJson(decodeCompiledGraph(bytes, expected)) !== canonicalJson(graph)
  )
    throw new TypeError("Compiled recipe cannot be represented");
  return bytes;
}

export function decodeCompiledGraph(
  bytes: Uint8Array,
  expected?: ExpectedGraphIdentity,
): CompiledGraph {
  checkSize(bytes);
  return compiledGraphFromWire(
    fromBinary(CompiledRecipeGraphSchema, bytes, { readUnknownFields: false }),
    expected,
  );
}
