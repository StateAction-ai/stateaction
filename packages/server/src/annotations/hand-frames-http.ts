import {
  encodeHandFramesSuccess,
  type ClipHandFrames,
} from "@stateaction/contracts/hand-frames";
import { acceptsProtobuf, PROTOBUF_MEDIA_TYPE } from "../protobuf-http.js";

export function handFramesResponse(
  request: Request,
  data: ClipHandFrames,
  requestId: string,
  headers: Headers,
): Response {
  headers.append("Vary", "Accept");
  if (acceptsProtobuf(request)) {
    headers.set("Content-Type", PROTOBUF_MEDIA_TYPE);
    return new Response(encodeHandFramesSuccess(data, requestId), { headers });
  }
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify({ data, requestId }), { headers });
}
