import { fromBinary, toJson, type JsonObject } from "@bufbuild/protobuf";
import { HandObservationsSchema } from "./proto/hand_observations_pb.js";
import type { HandObservationsV1 } from "./types.js";
import { contractMaxBytes, validateBytes, validateValue } from "./validate.js";

const contract = "artifacts.hand-observations.v1";
const kind = "stateaction.hand_observations";

function legacyPoints(points: JsonObject[], axes: string) {
  return points.map((point) =>
    Object.keys(point).length === 0
      ? null
      : Array.from(axes, (axis) => point[axis] ?? null),
  );
}

export function decodeHandObservations(
  bytes: Uint8Array,
): HandObservationsV1 | undefined {
  if (bytes.byteLength > contractMaxBytes(contract)) return undefined;
  let index = 0;
  while ([9, 10, 13, 32].includes(bytes[index]!)) index++;
  if (bytes[index] === 123) {
    const result = validateBytes(contract, bytes);
    return result.valid ? (result.value as HandObservationsV1) : undefined;
  }
  try {
    const message = fromBinary(HandObservationsSchema, bytes, {
      readUnknownFields: false,
    });
    if (message.kind !== kind || message.frames.length > 7200) return undefined;
    const { kind: _, ...fields } = toJson(HandObservationsSchema, message, {
      useProtoFieldName: true,
    }) as JsonObject;
    for (const frame of (fields.frames ?? []) as JsonObject[]) {
      frame.hands ??= [];
      for (const hand of frame.hands as JsonObject[]) {
        hand.image_landmarks_px = legacyPoints(
          (hand.image_landmarks_px ?? []) as JsonObject[],
          "xy",
        );
        if (hand.points_3d) {
          const { model_relative, camera_metric, joints, ...rest } =
            hand.points_3d as JsonObject;
          const reference = model_relative
            ? { ...(model_relative as JsonObject), space: "model_relative" }
            : camera_metric
              ? { ...(camera_metric as JsonObject), space: "camera_metric" }
              : {};
          hand.points_3d = {
            ...rest,
            ...reference,
            joints: legacyPoints((joints ?? []) as JsonObject[], "xyz"),
          };
        }
      }
    }
    const result = validateValue(contract, { ...fields, schema: kind + ".v1" });
    return result.valid ? (result.value as HandObservationsV1) : undefined;
  } catch {
    return undefined;
  }
}
