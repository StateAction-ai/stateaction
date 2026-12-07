import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fetchPosterUrl,
  fetchVideoUrl,
  VideoUrlError,
} from "../lib/review/video-url.ts";
import {
  decodeMediaGrantRequest,
  encodeMediaGrantSuccess,
} from "@stateaction/contracts/media-grant";

const json = (status, body) => new Response(JSON.stringify(body), { status });
const grant = {
  url: "https://storage.test/recording.mp4?sig=1",
  role: "recording_mp4",
  contentType: "video/mp4",
  sizeBytes: "9007199254740993",
  expiresAt: "2026-11-24T00:01:00.000Z",
  ttlSeconds: 60,
};
const reply = (over = {}) =>
  new Response(encodeMediaGrantSuccess({ ...grant, ...over }, "request"));
const expected = { url: grant.url, expiresAt: Date.UTC(2026, 10, 24, 0, 1) };

test("asks the broker for the recording_mp4 role and returns the URL", async () => {
  let seen;
  const result = await fetchVideoUrl("/api/v1/recordings/r1/reads", {
    fetchImpl: async (path, init) => {
      seen = { path, init };
      return reply();
    },
  });
  assert.deepEqual(result, expected);
  assert.equal(seen.init.method, "POST");
  assert.deepEqual(decodeMediaGrantRequest(seen.init.body), {
    role: "recording_mp4",
  });
  assert.equal(seen.init.headers["content-type"], "application/x-protobuf");
  assert.equal(seen.init.redirect, "error");
  assert.equal(seen.init.cache, "no-store");
});

test("the dataset video is a bodyless GET that grants only clip_mp4", async () => {
  let seen;
  const get = (response) =>
    fetchVideoUrl("/api/v2/datasets/d/review-clips/c/video", {
      method: "GET",
      fetchImpl: async (_path, init) => {
        seen = init;
        return response;
      },
    });
  assert.deepEqual(await get(reply({ role: "clip_mp4" })), expected);
  assert.equal(seen.body, undefined);
  assert.equal(seen.headers.accept, "application/x-protobuf");
  await assert.rejects(get(reply()), VideoUrlError);
});

test("a review poster asks for Protobuf and accepts only thumbnail grants", async () => {
  const path = "/api/v2/review-clips/c/poster";
  const poster = "https://storage.test/poster.jpg?sig=1";
  const get = (response) =>
    fetchPosterUrl(path, {
      fetchImpl: async (readPath, init) => {
        assert.equal(readPath, path);
        assert.equal(init.headers.accept, "application/x-protobuf");
        assert.equal(init.cache, "no-store");
        assert.equal(init.redirect, "error");
        return response;
      },
    });
  assert.equal(
    await get(
      reply({ role: "thumbnail_jpeg", contentType: "image/jpeg", url: poster }),
    ),
    poster,
  );
  await assert.rejects(get(reply()));
});

test("a refused, malformed or unreachable broker is a VideoUrlError", async () => {
  for (const fetchImpl of [
    async () => json(403, {}),
    async () => json(200, { data: grant }),
    async () => reply({ url: "" }),
    async () => reply({ role: "source_mcap" }),
    async () => reply({ expiresAt: "expired" }),
    async () => new Response("not a grant", { status: 200 }),
    async () => {
      throw new TypeError("network");
    },
  ])
    await assert.rejects(fetchVideoUrl("/x", { fetchImpl }), VideoUrlError);
});
