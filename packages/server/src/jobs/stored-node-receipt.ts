import { isDeepStrictEqual } from "node:util";
import {
  decodeNodeReceipt,
  NODE_RECEIPT_MAX_BYTES,
  NODE_RECEIPT_MAX_PROJECTION_BYTES,
  type DecodedNodeReceipt,
} from "@stateaction/contracts";

// Callers use r for the settled row and original for its flattened reuse origin.
export const storedNodeReceiptColumns = `
  CASE WHEN octet_length(coalesce(r.receipt,original.receipt)::text) <= ${NODE_RECEIPT_MAX_PROJECTION_BYTES}
    THEN coalesce(r.receipt,original.receipt) END AS receipt,
  coalesce(r.receipt_sha256,original.receipt_sha256) AS receipt_sha256,
  CASE WHEN octet_length(coalesce(r.receipt_bytes,original.receipt_bytes)) <= ${NODE_RECEIPT_MAX_BYTES}
    THEN coalesce(r.receipt_bytes,original.receipt_bytes) END AS receipt_bytes,
  CASE WHEN octet_length(coalesce(r.receipt_proto_bytes,original.receipt_proto_bytes)) <= ${NODE_RECEIPT_MAX_BYTES}
    THEN coalesce(r.receipt_proto_bytes,original.receipt_proto_bytes) END AS receipt_proto_bytes`;

export type StoredNodeReceipt = {
  receipt: Record<string, unknown> | null;
  receipt_sha256: string | null;
  receipt_bytes: string | null;
  receipt_proto_bytes: Uint8Array | null;
};

export function proveStoredNodeReceipt(
  row: StoredNodeReceipt,
): DecodedNodeReceipt["receipt"] | null {
  const { receipt, receipt_sha256, receipt_bytes, receipt_proto_bytes } = row;
  if (
    !receipt ||
    !receipt_sha256 ||
    (receipt_bytes === null) === (receipt_proto_bytes === null)
  )
    return null;
  const raw =
    receipt_bytes === null ? receipt_proto_bytes : Buffer.from(receipt_bytes);
  if (!raw) return null;

  try {
    const decoded = decodeNodeReceipt(
      raw,
      receipt_bytes === null ? "protobuf" : "json",
    );
    if (
      decoded.sha256 === receipt_sha256 &&
      isDeepStrictEqual(decoded.receipt, receipt)
    ) {
      // Legacy result manifests serialize this JSONB key order into sealed bytes.
      return receipt as DecodedNodeReceipt["receipt"];
    }
  } catch {
    // An invalid stored payload cannot prove normalized receipt evidence.
  }
  return null;
}
