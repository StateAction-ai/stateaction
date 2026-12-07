// Review-video URLs come from the broker (`recording_mp4`, staff only, 60 s
// TTL). The player asks again when the media element errors or the URL
// expires, and resumes at the time it had reached.

import {
  decodeMediaGrantSuccess,
  encodeMediaGrantRequest,
  MEDIA_GRANT_MEDIA_TYPE,
} from "@stateaction/contracts/media-grant";
import { privateSignal } from "../private-state.ts";

export class VideoUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VideoUrlError";
  }
}

export async function fetchVideoUrl(
  readPath: string,
  options: {
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    method?: "GET" | "POST";
  } = {},
): Promise<{ url: string; expiresAt: number }> {
  const doFetch = options.fetchImpl ?? fetch;
  const method = options.method ?? "POST";
  let response: Response;
  try {
    response = await doFetch(readPath, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: {
        accept: MEDIA_GRANT_MEDIA_TYPE,
        "x-stateaction-client": "web",
        ...(method === "POST"
          ? { "content-type": MEDIA_GRANT_MEDIA_TYPE }
          : {}),
      },
      ...(method === "POST"
        ? { body: encodeMediaGrantRequest("recording_mp4") }
        : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch {
    throw new VideoUrlError("The video link could not be requested.");
  }
  if (!response.ok) throw new VideoUrlError("The video link was not issued.");
  try {
    // A recording read grants the recording video; the dataset route, its clip.
    const grant = decodeMediaGrantSuccess(
      new Uint8Array(await response.arrayBuffer()),
      method === "POST" ? "recording_mp4" : "clip_mp4",
    );
    return { url: grant.url, expiresAt: Date.parse(grant.expiresAt) };
  } catch {
    throw new VideoUrlError("The video link was missing or invalid.");
  }
}

export async function fetchPosterUrl(
  readPath: string,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const signals = [privateSignal(), AbortSignal.timeout(15_000)];
  if (options.signal) signals.push(options.signal);
  const response = await (options.fetchImpl ?? fetch)(readPath, {
    cache: "no-store",
    redirect: "error",
    headers: { accept: MEDIA_GRANT_MEDIA_TYPE },
    signal: AbortSignal.any(signals),
  });
  if (!response.ok) throw new VideoUrlError("The poster link was not issued.");
  return decodeMediaGrantSuccess(
    new Uint8Array(await response.arrayBuffer()),
    "thumbnail_jpeg",
  ).url;
}

/** Renewals allowed in a row before the player reports the video as unavailable. */
export const MAX_RENEWALS = 3;
