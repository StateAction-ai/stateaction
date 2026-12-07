import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fromBinary, toBinary } from "@bufbuild/protobuf";
import { NodeReceiptSchema, sha256Hex } from "../src/index.js";
import {
  decodeNodeReceipt,
  encodeNodeReceipt,
  NODE_RECEIPT_MAX_BYTES,
} from "../src/node-receipt.js";

const fixture = new URL(
  "../conformance/recipe-node-receipt.json",
  import.meta.url,
);
const receipt = () => JSON.parse(readFileSync(fixture, "utf8"));

test("JSON and Protobuf receipts commit to their exact original bytes", () => {
  const original = readFileSync(fixture);
  const legacy = decodeNodeReceipt(original);
  const encoded = encodeNodeReceipt(legacy.receipt);
  const binary = decodeNodeReceipt(encoded);
  assert.equal(legacy.encoding, "json");
  assert.equal(binary.encoding, "protobuf");
  assert.equal(legacy.sha256, sha256Hex(original));
  assert.equal(binary.sha256, sha256Hex(encoded));
  assert.notEqual(binary.sha256, legacy.sha256);
  assert.deepEqual(binary.receipt, legacy.receipt);
  const additional = Buffer.concat([encoded, Buffer.from([0xa0, 0x06, 0x01])]);
  assert.deepEqual(decodeNodeReceipt(additional).receipt, legacy.receipt);
  assert.notEqual(decodeNodeReceipt(additional).sha256, binary.sha256);
});

test("typed receipts keep exact timestamps, file lengths, and optional nulls", () => {
  const original = receipt();
  const encoded = encodeNodeReceipt(original);
  const wire = fromBinary(NodeReceiptSchema, encoded);
  assert.equal(wire.handMetadata?.clips[0]?.sourceEndNs, 9223372036854775807n);
  assert.equal(wire.outputs[0]?.files[0]?.sizeBytes, 4294967297n);
  assert.equal(
    wire.handMetadata?.checks[0]?.measurements?.entries[1]?.value,
    0n,
  );
  assert.deepEqual(wire.observedGpuValue, {
    case: "observedGpuNull",
    value: true,
  });
  assert.deepEqual(wire.binding?.gpuValue, { case: "gpuNull", value: true });
  original.counts = { no_hand: 0, frames: 5 };
  original.outputs.hands.files = Object.fromEntries(
    Object.entries(original.outputs.hands.files).reverse(),
  );
  assert.deepEqual(encodeNodeReceipt(original), encoded);
  delete original.observedGpu;
  delete original.binding.gpu;
  assert.deepEqual(
    decodeNodeReceipt(encodeNodeReceipt(original)).receipt,
    original,
  );
});

test("node receipt decoder bounds raw bytes and rejects unsafe or duplicate entries", () => {
  assert.throws(() =>
    decodeNodeReceipt(new Uint8Array(NODE_RECEIPT_MAX_BYTES + 1)),
  );
  const wire = fromBinary(NodeReceiptSchema, encodeNodeReceipt(receipt()));
  wire.counts.push(wire.counts[0]!);
  assert.throws(
    () => decodeNodeReceipt(toBinary(NodeReceiptSchema, wire)),
    /duplicate/,
  );
  wire.counts.pop();
  wire.counts[0]!.value = 9007199254740993n;
  assert.throws(
    () => decodeNodeReceipt(toBinary(NodeReceiptSchema, wire)),
    /bound/,
  );
  wire.counts[0]!.value = 5n;
  wire.observedGpuValue = { case: "observedGpuNull", value: false };
  assert.throws(
    () => decodeNodeReceipt(toBinary(NodeReceiptSchema, wire)),
    /null marker/,
  );
});

test("receipt decoder honors stored encoding and recognizes binary kind before JSON fallback", () => {
  const rawLegacy = readFileSync(fixture);
  const binary = encodeNodeReceipt(
    decodeNodeReceipt(rawLegacy, "json").receipt,
  );
  // A valid unknown field can precede the marker, and a brace prefix alone
  // does not confer the legacy JSON encoding.
  const reordered = new Uint8Array([0xa0, 0x06, 0x01, ...binary]);
  assert.equal(decodeNodeReceipt(reordered).encoding, "protobuf");
  assert.throws(() => decodeNodeReceipt(new Uint8Array([0x7b, 0xff])));
  assert.throws(() => decodeNodeReceipt(binary, "json"), /format/);
  assert.throws(() => decodeNodeReceipt(rawLegacy, "protobuf"), /format/);
});
