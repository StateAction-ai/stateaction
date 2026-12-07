import { privateSignal } from "../../lib/private-state.ts";

const refusal: Record<string, string> = {
  active_job: "A processing attempt is already in progress.",
  recording_busy: "A processing attempt is already in progress.",
  parent_not_terminal: "The earlier run is still in progress.",
  parent_recipe_unavailable: "The earlier run has no recorded recipe.",
  reuse_unavailable:
    "The earlier run is missing verified output required by this plan.",
  segments_unavailable: "This retry needs verified action segments.",
  hand_result_unavailable: "This retry needs a verified hand tracking result.",
  clip_rerun_unavailable: "The clip has no eligible earlier run.",
  recording_not_processable: "The recording is unavailable for processing.",
  no_failed_clips: "There are no eligible failed clips.",
  stale_current_job:
    "The current run changed. Refresh and review the new plan.",
  plan_changed: "The plan changed. Refresh and review a new plan.",
  cost_cap_missing: "There is no remaining authorization for this retry.",
  cost_cap_exceeded: "The retry exceeds the job’s compute cap.",
  rerun_outside_admission_scope: "This canary allows hand pose retries only.",
  deployment_binding_unavailable:
    "The required processing worker is unavailable.",
  source_reupload_required: "The source needs to be uploaded again.",
  source_unavailable: "The source is unavailable.",
  source_not_sealed: "The source upload is incomplete.",
  termination_unproven: "The earlier execution has not been confirmed stopped.",
  budget_exceeded: "The remaining budget does not cover this retry.",
  stage_disabled: "This stage is disabled in the current recipe.",
};

export async function postRecordingCommand<T>(
  path: string,
  input: unknown,
): Promise<T> {
  return postRecording<T>(path, JSON.stringify(input));
}

export function postRecordingProtobuf<T>(
  path: string,
  body: Uint8Array<ArrayBuffer>,
  mediaType: string,
  decode: (bytes: Uint8Array) => T,
): Promise<T> {
  return postRecording(path, body, { mediaType, decode });
}

async function postRecording<T>(
  path: string,
  body: BodyInit | undefined,
  protobuf?: { mediaType: string; decode: (bytes: Uint8Array) => T },
): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: {
      "content-type": protobuf?.mediaType ?? "application/json",
      "x-stateaction-client": "web",
      ...(protobuf
        ? { accept: protobuf.mediaType + ", application/json" }
        : {}),
    },
    ...(body === undefined ? {} : { body }),
    signal: AbortSignal.any([privateSignal(), AbortSignal.timeout(30_000)]),
  }).catch(() => null);
  if (!response)
    throw new Error("The request could not be confirmed. Try again.");
  const type = response.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (response.ok && protobuf && type === protobuf.mediaType) {
    try {
      return protobuf.decode(new Uint8Array(await response.arrayBuffer()));
    } catch {
      throw new Error("The request could not be confirmed. Try again.");
    }
  }
  const envelope = (await response.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string; code?: string };
  } | null;
  if (response.ok && envelope?.data !== undefined) return envelope.data;
  const message = envelope?.error?.message;
  throw new Error(
    response.status === 401 || response.status === 403
      ? "Your staff session is required."
      : (message &&
          (Object.hasOwn(refusal, message) ? refusal[message] : message)) ||
        "The request failed. Try again.",
  );
}
