import { fromBinary, toJson } from "@bufbuild/protobuf";
import { FrameMapSchema } from "./proto/frame_map_pb.js";
import type { FrameMapV1 } from "./types.js";
import { contractMaxBytes, validateBytes, validateValue } from "./validate.js";

const contract = "artifacts.frame-map.v1";
const kind = "stateaction.frame_map";

export function decodeFrameMap(bytes: Uint8Array): FrameMapV1 | undefined {
  if (bytes.byteLength > contractMaxBytes(contract)) return undefined;
  let index = 0;
  while ([9, 10, 13, 32].includes(bytes[index]!)) index++;
  if (bytes[index] === 123) {
    const result = validateBytes(contract, bytes);
    return result.valid ? (result.value as FrameMapV1) : undefined;
  }
  try {
    const message = fromBinary(FrameMapSchema, bytes, {
      readUnknownFields: false,
    });
    if (message.kind !== kind) return undefined;
    if (message.rows.length > 7200) return undefined;
    const { kind: _, ...fields } = toJson(FrameMapSchema, message, {
      useProtoFieldName: true,
    }) as Record<string, unknown>;
    const result = validateValue(contract, { ...fields, schema: kind + ".v1" });
    return result.valid ? (result.value as FrameMapV1) : undefined;
  } catch {
    return undefined;
  }
}
