import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeHandFramesSuccess } from "@stateaction/contracts/hand-frames";
import { create, fromJson, toBinary } from "@bufbuild/protobuf";
import {
  FrameMapSchema,
  HandObservationsSchema,
  ReviewHandFramesSuccessSchema,
  type FrameMapV1,
  type HandObservationsV1,
} from "@stateaction/contracts";
import {
  handFramesFromArtifacts,
  loadClipHandFrames,
} from "../src/annotations/hand-frames.js";

import { recordingAnnotationRoutes } from "../src/annotations/http.js";
import { reviewClipRoutes } from "../src/datasets/http.js";

const raster = { width: 640, height: 480 };
const origin = {
  job_id: "260fe613-7dd0-4a89-a3e7-effbb5439d01",
  clip_id: "260fe613-7dd0-4a89-a3e7-effbb5439d02",
  frame_count: 1,
  schema: "stateaction.frame_map.v1",
  time_base: { num: 1, den: 1_000_000 },
  rows: [
    {
      frame_index: 0,
      source_frame_id: "0",
      source_pts: "2100000",
      clip_pts: "0",
      timestamp_ns: "6870000000",
      clock_domain: "mp4.container_pts",
      raster,
      timing_verified: true,
      transform: {
        crop: { x: 0, y: 0, ...raster },
        rotation_degrees: 0,
        mirrored: false,
      },
    },
  ],
} satisfies FrameMapV1;
const map: FrameMapV1 = {
  ...origin,
  clip_id: "260fe613-7dd0-4a89-a3e7-effbb5439d03",
  frame_count: 2,
  rows: [
    {
      ...origin.rows[0]!,
      source_frame_id: "75",
      source_pts: "3500000",
      timestamp_ns: "8555555555",
    },
    {
      ...origin.rows[0]!,
      frame_index: 1,
      source_frame_id: "76",
      source_pts: "3533333",
      timestamp_ns: "8558888888",
      clip_pts: "33333",
    },
  ],
};
const observations: HandObservationsV1 = {
  schema: "stateaction.hand_observations.v1",
  job_id: map.job_id,
  clip_id: map.clip_id,
  frame_count: map.frame_count,
  joint_order: Array.from({ length: 21 }, (_, i) => String(i)),
  image_space: { raster, origin: "top_left_pixel_corner", units: "px" },
  frames: [
    {
      frame_index: 0,
      hands: [
        {
          hand_index: 0,
          handedness: "right",
          handedness_score: 0.9,
          visibility: "unknown",
          image_landmarks_px: Array.from({ length: 21 }, (_, i) => [i, 17]),
          image_mask: Array.from({ length: 21 }, (_, i) => i !== 8),
          points_3d: {
            space: "model_relative",
            units: "model_estimated_meters",
            origin: "hand_geometric_center",
            metric_accuracy_validated: false,
            joints: Array.from({ length: 21 }, (_, j) =>
              j === 8 ? null : [0.05, -0.02, 0.5 + j * 0.125],
            ),
            mask: Array.from({ length: 21 }, (_, j) => j !== 8),
          },
        },
      ],
    },
    { frame_index: 1, hands: [] },
  ],
};

test("joins the observations to exact source identity and rebases from the first clip, not the current one", () => {
  const output = handFramesFromArtifacts(map, observations, origin);
  assert.equal(output.frames[0]!.ptsUs, 1_400_000);
  assert.equal(output.frames[0]!.timestampNs, "8555555555");
  assert.equal(output.frames[0]!.sourceFrameId, "75");
  assert.equal(output.frames[0]!.hands[0]!.points.length, 21);
  assert.equal(output.frames[0]!.hands[0]!.points[8], null);
  assert.deepEqual(output.frames[0]!.hands[0]!.points[10], [10, 17]);
  assert.equal(output.frames[0]!.hands[0]!.points3d?.length, 21);
  assert.equal(output.frames[0]!.hands[0]!.points3d?.[8], null);
  assert.deepEqual(
    output.frames[0]!.hands[0]!.points3d?.[10],
    [0.05, -0.02, 1.75],
  );
  assert.deepEqual(output.frames[1]!.hands, []);
});

test("rejects mismatched clips, reordered observations and unknown transform", () => {
  assert.throws(
    () =>
      handFramesFromArtifacts(
        map,
        { ...observations, clip_id: "other" },
        origin,
      ),
    /do not match/,
  );
  assert.throws(
    () =>
      handFramesFromArtifacts(
        map,
        { ...observations, frames: observations.frames.toReversed() },
        origin,
      ),
    /do not match/,
  );
  const changed = structuredClone(map);
  changed.rows[0]!.transform.mirrored = true;
  assert.throws(
    () => handFramesFromArtifacts(changed, observations, origin),
    /do not match/,
  );
});

test("review joins a sealed binary frame map with a historical JSON origin", async () => {
  const current = structuredClone(map);
  current.rows[0]!.source_frame_id = "9007199254740993";
  current.rows[1]!.source_frame_id = "9007199254740994";
  current.rows[0]!.timestamp_ns = "9223372036854775806";
  current.rows[1]!.timestamp_ns = "9223372036854775807";
  current.rows[0]!.timing_verified = false;
  const { schema: _, ...fields } = current;
  const binary = toBinary(
    FrameMapSchema,
    fromJson(FrameMapSchema, { kind: "stateaction.frame_map", ...fields }),
  );
  const historical = Buffer.from(JSON.stringify(origin));
  const handDocument = structuredClone(observations);
  const fixture = new URL(
    "../../contracts/conformance/fixtures/artifacts/hand-observations.v1.json",
    import.meta.url,
  );
  handDocument.joint_order = JSON.parse(
    readFileSync(fixture, "utf8"),
  ).joint_order;
  handDocument.frames[0]!.hands[0]!.image_landmarks_px[8] = null;
  const handBytes = Buffer.from(JSON.stringify(handDocument));
  const objects = { map: binary, origin: historical, hands: handBytes };
  const rows = (Object.keys(objects) as (keyof typeof objects)[]).map(
    (part) => {
      const clip = part === "origin" ? origin.clip_id : current.clip_id;
      const bytes = objects[part];
      return {
        part,
        clip_id: clip,
        producer_clip_id: clip,
        producer_job_id: current.job_id,
        object_key: part,
        size_bytes: String(bytes.byteLength),
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    },
  );

  const deps: Parameters<typeof loadClipHandFrames>[0] = {
    pool: { query: async () => ({ rows }) } as unknown as Parameters<
      typeof loadClipHandFrames
    >[0]["pool"],
    reader: {
      read: async (key) => objects[key as keyof typeof objects],
    },
  };
  const load = () =>
    loadClipHandFrames(
      deps,
      "staff",
      "recording",
      current.job_id,
      current.clip_id,
    );
  const result = await load();
  assert.deepEqual(
    result,
    handFramesFromArtifacts(current, observations, origin),
  );
  assert.equal(result.frames[0]!.sourceFrameId, "9007199254740993");
  assert.equal(result.frames[1]!.timestampNs, "9223372036854775807");

  const recordingId = "260fe613-7dd0-4a89-a3e7-effbb5439d04";
  const reviewClipId = "260fe613-7dd0-4a89-a3e7-effbb5439d05";
  const datasetId = "260fe613-7dd0-4a89-a3e7-effbb5439d06";
  const accesses: string[] = [];
  const routeDeps = {
    ...deps,
    signer: {
      presignRead: async () => {
        throw new Error("unexpected read grant");
      },
    },
    authenticate: async (_request: Request, role: "staff" | "member") => {
      accesses.push(role);
      return {
        ok: true as const,
        principal: { userId: "staff" },
        requestId: "test-request",
        headers: new Headers({ "Set-Cookie": "refreshed=1; Secure" }),
      };
    },
  };
  const request = (url: string, accept = "application/x-protobuf") =>
    new Request("https://test.invalid" + url, { headers: { Accept: accept } });
  const assertBinary = async (response: Response, data: unknown) => {
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("content-type"),
      "application/x-protobuf",
    );
    assert.match(response.headers.get("cache-control")!, /private, no-store/);
    assert.equal(response.headers.get("vary"), "Cookie, Authorization, Accept");
    assert.match(response.headers.get("set-cookie")!, /refreshed=1/);
    assert.deepEqual(
      decodeHandFramesSuccess(new Uint8Array(await response.arrayBuffer())),
      { requestId: "test-request", data },
    );
  };

  const staff = recordingAnnotationRoutes(routeDeps);
  const staffUrl = `/hand-frames?job=${current.job_id}&clip=${current.clip_id}`;
  await assertBinary(
    await staff.handFrames(request(staffUrl), recordingId),
    result,
  );
  const json = await staff.handFrames(
    request(staffUrl, "application/x-protobuf;q=0, application/json"),
    recordingId,
  );
  assert.equal(json.headers.get("content-type"), "application/json");
  assert.equal(json.headers.get("vary"), "Cookie, Authorization, Accept");
  assert.deepEqual(await json.json(), {
    data: result,
    requestId: "test-request",
  });

  const binding = {
    clip_id: reviewClipId,
    recording_id: recordingId,
    job_id: current.job_id,
    manifest: "0".repeat(64),
    selection_revision: 4,
    source_range: {
      start_ts_ns: "9223372036854775807",
      end_ts_ns: "9223372036854775807",
    },
  };
  const shared = reviewClipRoutes({
    ...routeDeps,
    pool: {
      query: async (sql: string) => ({
        rows: sql.includes("SELECT part.name") ? rows : [binding],
      }),
    } as unknown as typeof deps.pool,
  });
  const scoped = {
    raster,
    frames: result.frames.slice(1).map(({ ptsUs, timestampNs, hands }) => ({
      ptsUs,
      timestampNs,
      hands,
    })),
  };
  const sharedUrl = `/hand-frames?selection=4&clip=${current.clip_id}`;
  await assertBinary(
    await shared.staffHandFrames(request(sharedUrl), reviewClipId),
    scoped,
  );
  await assertBinary(
    await shared.handFrames(request(sharedUrl), reviewClipId, datasetId),
    scoped,
  );
  const stale = await shared.staffHandFrames(
    request(sharedUrl.replace("selection=4", "selection=3")),
    reviewClipId,
  );
  assert.equal(stale.status, 404);
  assert.equal(stale.headers.get("content-type"), "application/json");
  assert.equal((await stale.json()).error.code, "not_found");
  assert.deepEqual(accesses, ["staff", "staff", "staff", "member", "staff"]);

  const forbidden = await reviewClipRoutes({
    ...routeDeps,
    authenticate: async () => ({
      ok: false,
      response: Response.json(
        { error: { code: "forbidden" } },
        { status: 403 },
      ),
    }),
  }).staffHandFrames(request(sharedUrl), reviewClipId);
  assert.equal(forbidden.status, 404);
  assert.equal(forbidden.headers.get("content-type"), "application/json");
  assert.match(forbidden.headers.get("cache-control")!, /private, no-store/);

  const hand = handDocument.frames[0]!.hands[0]!;
  const points = hand.points_3d!;
  assert.equal(points.space, "model_relative");
  const handWire = create(HandObservationsSchema, {
    kind: "stateaction.hand_observations",
    jobId: handDocument.job_id,
    clipId: handDocument.clip_id,
    frameCount: handDocument.frame_count,
    jointOrder: handDocument.joint_order,
    imageSpace: handDocument.image_space,
    frames: [
      {
        frameIndex: 0,
        hands: [
          {
            handIndex: 0,
            handedness: hand.handedness,
            handednessScore: hand.handedness_score,
            visibility: hand.visibility,
            imageLandmarksPx: hand.image_landmarks_px.map((p) =>
              p ? { x: p[0], y: p[1] } : {},
            ),
            imageMask: hand.image_mask,
            points3d: {
              joints: points.joints.map((p) =>
                p ? { x: p[0], y: p[1], z: p[2] } : {},
              ),
              mask: points.mask,
              metricAccuracyValidated: points.metric_accuracy_validated,
              reference: {
                case: "modelRelative",
                value: { units: points.units, origin: "hand_geometric_center" },
              },
            },
          },
        ],
      },
      { frameIndex: 1 },
    ],
  });
  const sealHands = (bytes: Uint8Array) => {
    objects.hands = Buffer.from(bytes);
    rows[2]!.size_bytes = String(bytes.byteLength);
    rows[2]!.sha256 = createHash("sha256").update(bytes).digest("hex");
  };
  sealHands(toBinary(HandObservationsSchema, handWire));
  assert.deepEqual(await load(), result);
  handWire.frames[0]!.hands[0]!.imageLandmarksPx[0]!.x = Infinity;
  sealHands(toBinary(HandObservationsSchema, handWire));
  await assert.rejects(load, /do not match/);
  sealHands(handBytes);

  for (const part of ["map", "origin"] as const) {
    const bytes = objects[part];
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
    await assert.rejects(load, /do not match/);
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
  }
  const message = fromJson(FrameMapSchema, {
    kind: "stateaction.frame_map",
    ...fields,
  });
  message.rows[0]!.timingVerified = undefined;
  objects.map = toBinary(FrameMapSchema, message);
  rows[0]!.size_bytes = String(objects.map.byteLength);
  rows[0]!.sha256 = createHash("sha256").update(objects.map).digest("hex");
  await assert.rejects(load, /do not match/);
});

test("rejects unsupported hand frame coordinates in binary responses", () => {
  const frame = {
    ptsUs: 0n,
    timestampNs: 0n,
    sourceFrameId: 0n,
    hands: [
      {
        side: "left",
        points: Array.from({ length: 21 }, () => ({ x: 0, y: 0 })),
      },
    ],
  };
  const decode = (frames: (typeof frame)[]) =>
    decodeHandFramesSuccess(
      toBinary(
        ReviewHandFramesSuccessSchema,
        create(ReviewHandFramesSuccessSchema, {
          requestId: "request",
          data: { raster, frames },
        }),
      ),
    ).data;
  assert.equal(decode([frame]).frames[0]!.sourceFrameId, "0");
  assert.deepEqual(decode([]), { raster, frames: [] });
  assert.throws(
    () => decode([{ ...frame, ptsUs: 9007199254740993n }]),
    /Invalid hand frame/,
  );
  frame.hands[0]!.points[0]!.y = Infinity;
  assert.throws(() => decode([frame]), /Invalid hand frame/);
});
