import { fromJson, toBinary, type JsonValue } from "@bufbuild/protobuf";
import { contractMaxBytes, JobStatusSchema } from "@stateaction/contracts";
import { PROTOBUF_MEDIA_TYPE } from "../protobuf-http.js";

export function binaryJobStatus(
  status: Record<string, unknown>,
  requestId: string,
): Response {
  const message = fromJson(JobStatusSchema, {
    ...status,
    requestId,
  } as unknown as JsonValue);
  const bytes = toBinary(JobStatusSchema, message);
  if (bytes.byteLength > contractMaxBytes("jobs.job-status.v3"))
    throw new Error("Job status exceeds its byte limit");
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": PROTOBUF_MEDIA_TYPE,
      "cache-control": "private, no-store, max-age=0",
      vary: "Accept",
    },
  });
}
