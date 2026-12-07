import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DATASET_BROWSER_MEDIA_TYPE as MEDIA,
  decodeDatasetBrowserView,
  decodeDatasetRename,
  decodeDatasetRenamed,
  encodeDatasetBrowserSuccess,
  encodeDatasetRename,
} from "@stateaction/contracts/dataset-browser";
import {
  BrowserApiError,
  browserApi,
} from "../components/data-browser/client.ts";

const ID = "00000000-0000-4000-8000-000000000009";
const PATH = "/api/v1/datasets/" + ID;
const VIEW = {
  datasetId: ID,
  name: "Kitchen",
  clipCount: 0,
  durationNs: "18446744073709551616",
};

test("browser reads typed dataset facts or the historical JSON shape", async (t) => {
  let format = "protobuf";
  t.mock.method(globalThis, "fetch", async (path, init) => {
    assert.equal(path, PATH);
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.get("accept"), MEDIA + ", application/json");
    assert.equal(init.headers.get("x-stateaction-client"), "web");
    if (format === "oversized")
      return new Response(new Uint8Array(1024 * 1024 + 1), {
        headers: { "content-type": MEDIA },
      });
    return format === "protobuf"
      ? new Response(
          encodeDatasetBrowserSuccess(
            { case: "view", value: { ...VIEW, clipCount: 0n } },
            "fixture-request",
          ),
          { headers: { "content-type": MEDIA } },
        )
      : Response.json({ data: VIEW });
  });
  const fetchView = () =>
    browserApi(PATH, { protobuf: { decode: decodeDatasetBrowserView } });
  assert.deepEqual(await fetchView(), VIEW);
  format = "json";
  assert.deepEqual(await fetchView(), VIEW);
  format = "oversized";
  await assert.rejects(fetchView(), /Response too large/);
});

test("browser sends one PATCH and keeps the curated conflict error", async (t) => {
  const body = { name: "Studio", expectedRevision: 2 };
  const fetch = t.mock.method(globalThis, "fetch", async (path, init) => {
    assert.equal(path, PATH);
    assert.equal(init.method, "PATCH");
    assert.equal(init.headers.get("content-type"), MEDIA);
    assert.equal(init.headers.get("x-stateaction-client"), "web");
    assert.deepEqual(decodeDatasetRename(init.body), body);
    return Response.json(
      { error: { message: "private diagnostics" } },
      { status: 409 },
    );
  });
  await assert.rejects(
    browserApi(PATH, {
      method: "PATCH",
      protobuf: {
        body: encodeDatasetRename(body),
        decode: decodeDatasetRenamed,
      },
    }),
    (error) =>
      error instanceof BrowserApiError &&
      error.status === 409 &&
      error.message.startsWith("The dataset changed"),
  );
  assert.equal(fetch.mock.callCount(), 1);
});
