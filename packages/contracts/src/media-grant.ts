// Browser-safe codec of the media grant request and reply. No validator or
// schema registry is imported, so client bundles stay small.
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  MediaGrantRequestSchema,
  MediaGrantSuccessSchema,
} from "./proto/media_grant_pb.js";

export const MEDIA_GRANT_MEDIA_TYPE = "application/x-protobuf";

export type MediaGrant = {
  url: string;
  role: string;
  contentType: string;
  /** Exact byte count, as a decimal string like the JSON reply. */
  sizeBytes: string;
  expiresAt: string;
  ttlSeconds: number;
};

export function encodeMediaGrantRequest(role: string): Uint8Array<ArrayBuffer> {
  return toBinary(
    MediaGrantRequestSchema,
    create(MediaGrantRequestSchema, { role }),
  );
}

/** Unvalidated: the server checks the role like a JSON request. */
export function decodeMediaGrantRequest(bytes: Uint8Array): { role: string } {
  const { role } = fromBinary(MediaGrantRequestSchema, bytes, {
    readUnknownFields: false,
  });
  return { role };
}

export function encodeMediaGrantSuccess(
  grant: MediaGrant,
  requestId: string,
): Uint8Array<ArrayBuffer> {
  return toBinary(
    MediaGrantSuccessSchema,
    create(MediaGrantSuccessSchema, {
      requestId,
      data: { ...grant, sizeBytes: BigInt(grant.sizeBytes) },
    }),
  );
}

/** Throws unless the reply grants exactly `role`, with a URL and a readable expiry. */
export function decodeMediaGrantSuccess(
  bytes: Uint8Array,
  role: string,
): MediaGrant {
  const { data } = fromBinary(MediaGrantSuccessSchema, bytes, {
    readUnknownFields: false,
  });
  if (!data?.url || data.role !== role || !Date.parse(data.expiresAt))
    throw new Error("Invalid media grant");
  const { $typeName: _, sizeBytes, ...grant } = data;
  return { ...grant, sizeBytes: sizeBytes.toString() };
}
