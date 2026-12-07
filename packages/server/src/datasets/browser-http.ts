import {
  encodeDatasetBrowserSuccess,
  type DatasetBrowserData,
} from "@stateaction/contracts/dataset-browser";
import { successResponse, withPrivateHeaders } from "../auth/http.js";
import {
  acceptsProtobuf,
  hasProtobufBody,
  PROTOBUF_MEDIA_TYPE,
} from "../protobuf-http.js";

export type DatasetRouteReply<T> = (
  request: Request,
  data: T,
  requestId: string,
  headers?: Headers,
  status?: number,
) => Response;

export function privateBrowserReply<T>(
  encode: (value: T, requestId: string) => Uint8Array<ArrayBuffer>,
  allowBinaryRequest = false,
): DatasetRouteReply<T> {
  return (
    request: Request,
    data: T,
    requestId: string,
    headers = new Headers(),
    status = 200,
  ) => {
    const binary =
      acceptsProtobuf(request) ||
      (allowBinaryRequest &&
        (request.method === "POST" || request.method === "PATCH") &&
        hasProtobufBody(request));
    const response = binary
      ? new Response(encode(data, requestId), {
          status,
          headers: withPrivateHeaders(headers),
        })
      : successResponse(data, requestId, headers, status);
    response.headers.append("Vary", "Accept");
    if (binary) response.headers.set("Content-Type", PROTOBUF_MEDIA_TYPE);
    return response;
  };
}

export function datasetBrowserReply<T>(
  project: (value: T) => DatasetBrowserData,
): DatasetRouteReply<T> {
  return privateBrowserReply(
    (data, requestId) => encodeDatasetBrowserSuccess(project(data), requestId),
    true,
  );
}
