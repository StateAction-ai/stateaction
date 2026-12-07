import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { ReviewHandFramesSuccessSchema } from "./proto/hand_frames_pb.js";

export type ClipHandFrames = {
  raster: { width: number; height: number };
  frames: {
    ptsUs: number;
    sourceFrameId?: string;
    timestampNs: string;
    hands: {
      side: "left" | "right";
      points: ([number, number] | null)[];
      points3d?: ([number, number, number] | null)[];
    }[];
  }[];
};

export const HAND_FRAMES_PROTOBUF_MEDIA_TYPE = "application/x-protobuf";

export function encodeHandFramesSuccess(
  data: ClipHandFrames,
  requestId: string,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    ReviewHandFramesSuccessSchema,
    create(ReviewHandFramesSuccessSchema, {
      requestId,
      data: {
        raster: data.raster,
        frames: data.frames.map((frame) => ({
          ptsUs: BigInt(frame.ptsUs),
          ...(frame.sourceFrameId === undefined
            ? {}
            : { sourceFrameId: BigInt(frame.sourceFrameId) }),
          timestampNs: BigInt(frame.timestampNs),
          hands: frame.hands.map((hand) => ({
            side: hand.side,
            points: hand.points.map((p) => (p ? { x: p[0], y: p[1] } : {})),
            ...(hand.points3d
              ? {
                  points3d: {
                    joints: hand.points3d.map((p) =>
                      p ? { x: p[0], y: p[1], z: p[2] } : {},
                    ),
                  },
                }
              : {}),
          })),
        })),
      },
    }),
  );
}

function invalid(): never {
  throw new Error("Invalid hand frame response");
}

function finite(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value);
}

export function decodeHandFramesSuccess(bytes: Uint8Array): {
  data: ClipHandFrames;
  requestId: string;
} {
  const { data, requestId } = fromBinary(ReviewHandFramesSuccessSchema, bytes, {
    readUnknownFields: false,
  });
  const raster = data?.raster;
  const width = raster?.width;
  const height = raster?.height;
  if (
    !requestId ||
    !width ||
    width > 16384 ||
    !height ||
    height > 16384 ||
    !data ||
    data.frames.length > 7200
  )
    invalid();

  let lastPts = -1;
  const frames: ClipHandFrames["frames"] = data.frames.map((frame) => {
    const { timestampNs, sourceFrameId } = frame;
    const ptsUs = Number(frame.ptsUs);
    if (
      !Number.isSafeInteger(ptsUs) ||
      ptsUs <= lastPts ||
      timestampNs === undefined ||
      timestampNs < 0n ||
      (sourceFrameId !== undefined && sourceFrameId < 0n) ||
      frame.hands.length > 2
    )
      invalid();
    lastPts = ptsUs;
    return {
      ptsUs,
      timestampNs: timestampNs.toString(),
      ...(sourceFrameId === undefined
        ? {}
        : { sourceFrameId: sourceFrameId.toString() }),
      hands: frame.hands.map((hand) => {
        const side = hand.side;
        if (
          (side !== "left" && side !== "right") ||
          hand.points.length !== 21 ||
          (hand.points3d && hand.points3d.joints.length !== 21)
        )
          invalid();
        return {
          side,
          points: hand.points.map(({ x, y }) => {
            if (x === undefined && y === undefined) return null;
            if (!finite(x) || !finite(y)) invalid();
            return [x, y];
          }),
          ...(hand.points3d
            ? {
                points3d: hand.points3d.joints.map(({ x, y, z }) => {
                  if (x === undefined && y === undefined && z === undefined)
                    return null;
                  if (!finite(x) || !finite(y) || !finite(z)) invalid();
                  return [x, y, z];
                }),
              }
            : {}),
        };
      }),
    };
  });
  return { data: { raster: { width, height }, frames }, requestId };
}
