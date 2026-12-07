import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  encodeHandFramesSuccess,
  HAND_FRAMES_PROTOBUF_MEDIA_TYPE,
} from "@stateaction/contracts/hand-frames";
import { frameAtPts } from "../lib/review/hand-frames.ts";
import { loadHandFrames } from "../lib/review/hand-frames-loader.ts";

test("loads negotiated hand frames with the same browser loader as the public IndEgo JSON", async (t) => {
  const demo = await readFile(
    new URL("../public/demo/indego-clip-hand-pose.json", import.meta.url),
    "utf8",
  );
  const expected = JSON.parse(demo).data;
  const binary = encodeHandFramesSuccess(expected, "staff-request");
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.cache, "no-store");
    assert.equal(options.signal, signal);
    assert.equal(
      options.headers.Accept,
      HAND_FRAMES_PROTOBUF_MEDIA_TYPE + ", application/json",
    );
    if (url.pathname.startsWith("/demo/")) {
      return new Response(demo, {
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    if (url.pathname.endsWith("/denied")) {
      return Response.json({ error: { code: "not_found" } }, { status: 404 });
    }
    return new Response(binary, {
      headers: { "Content-Type": HAND_FRAMES_PROTOBUF_MEDIA_TYPE },
    });
  });
  const demoData = await loadHandFrames(
    new URL("https://test.invalid/demo/indego-clip-hand-pose.json"),
    signal,
  );
  assert.deepEqual(demoData, expected);
  const staffData = await loadHandFrames(
    new URL("https://test.invalid/api/hand-frames"),
    signal,
  );
  assert.deepEqual(staffData, demoData);
  const frame = demoData.frames[50];
  assert.deepEqual(frameAtPts(staffData, frame.ptsUs), frame);
  assert.equal(frameAtPts(staffData, frame.ptsUs + 1), null);
  await assert.rejects(
    loadHandFrames(new URL("https://test.invalid/api/denied"), signal),
    /request failed/,
  );
});
