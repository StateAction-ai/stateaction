import {
  decodeHandFramesSuccess,
  HAND_FRAMES_PROTOBUF_MEDIA_TYPE,
  type ClipHandFrames,
} from "@stateaction/contracts/hand-frames";

export async function loadHandFrames(
  url: URL,
  signal: AbortSignal,
): Promise<ClipHandFrames> {
  const response = await fetch(url, {
    cache: "no-store",
    signal,
    headers: {
      Accept: HAND_FRAMES_PROTOBUF_MEDIA_TYPE + ", application/json",
    },
  });
  if (!response.ok) throw new Error("Hand frame request failed");
  const type = response.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (type === HAND_FRAMES_PROTOBUF_MEDIA_TYPE) {
    return decodeHandFramesSuccess(new Uint8Array(await response.arrayBuffer()))
      .data;
  }
  // The public IndEgo excerpt and older authenticated servers serve JSON.
  if (type === "application/json") {
    const { data } = (await response.json()) as { data: ClipHandFrames };
    return data;
  }
  throw new Error("Unsupported hand frame response");
}
