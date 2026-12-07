import { create, toBinary, type MessageInitShape } from "@bufbuild/protobuf";
import {
  contractMaxBytes,
  ReconcileResultSchema,
  type ReconcileResult,
} from "@stateaction/contracts";
import { PROTOBUF_MEDIA_TYPE } from "../protobuf-http.js";

export const RECONCILE_RESULT_CONTRACT = "jobs.reconcile-result.v1";

export function binaryReconcileResult(
  data: ReconcileResult,
  requestId: string,
): Response {
  const { admission, pendingDispatches } = data;
  let projected: MessageInitShape<typeof ReconcileResultSchema>["admission"];
  switch (admission.state) {
    case "admitted": {
      const { jobId, dispatchKey, executionDeadline } = admission;
      projected = {
        case: "admitted",
        value: { jobId, dispatchKey, executionDeadline },
      };
      break;
    }
    case "slot_busy":
      projected = {
        case: "slotBusy",
        value: { holderJobId: admission.holderJobId },
      };
      break;
    case "idle":
      projected = { case: "idle", value: {} };
      break;
  }
  const bytes = toBinary(
    ReconcileResultSchema,
    create(ReconcileResultSchema, {
      requestId,
      admission: projected,
      pendingDispatches,
    }),
  );
  if (bytes.byteLength > contractMaxBytes(RECONCILE_RESULT_CONTRACT))
    throw new Error("Reconcile result exceeds its byte limit");
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": PROTOBUF_MEDIA_TYPE,
      "cache-control": "private, no-store, max-age=0",
      vary: "Accept",
    },
  });
}
