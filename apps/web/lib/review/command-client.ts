"use client";

import {
  decodeReviewCommandSuccess,
  REVIEW_COMMAND_MEDIA_TYPE,
  type ReviewCommandKind,
} from "@stateaction/contracts/review-commands";
import { clientHeaders } from "../../app/client-header";
import {
  BrowserApiError,
  readBounded,
} from "../../components/data-browser/client";
import { privateSignal } from "../private-state";

/** Sends one review write command. Problem replies stay JSON and keep their status. */
export async function postReviewCommand<K extends ReviewCommandKind>(
  kind: K,
  path: string,
  body: Uint8Array<ArrayBuffer>,
) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: {
      ...clientHeaders,
      Accept: REVIEW_COMMAND_MEDIA_TYPE,
      "Content-Type": REVIEW_COMMAND_MEDIA_TYPE,
    },
    signal: AbortSignal.any([privateSignal(), AbortSignal.timeout(20_000)]),
    body,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new BrowserApiError(
      response.status,
      "The request could not be completed. Try again.",
    );
  }
  if (response.headers.get("content-type") !== REVIEW_COMMAND_MEDIA_TYPE)
    throw new Error("The server returned an unreadable response.");
  return decodeReviewCommandSuccess(
    kind,
    await readBounded(response, 1024 * 1024),
  );
}
