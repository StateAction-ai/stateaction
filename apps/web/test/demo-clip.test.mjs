import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  demoHandPresence,
  demoSegments,
} from "../app/_research/demo-segments.ts";

const HAND_POSE_PATH = new URL(
  "../public/demo/indego-clip-hand-pose.json",
  import.meta.url,
);

test("homepage IndEgo demo segments cover 0..28.4 s and frames 856..1140 without gaps or overlap", () => {
  assert.equal(demoSegments.length, 5);
  assert.equal(demoSegments[0][0], 0);
  assert.equal(demoSegments.at(-1)[1], 28.4);
  assert.equal(demoSegments[0][2], "856");
  assert.equal(demoSegments.at(-1)[3], "1140");

  for (let i = 0; i < demoSegments.length; i += 1) {
    const [startS, endS, startFrame, endFrame, caption] = demoSegments[i];
    assert.ok(endS > startS, `segment ${i} must have positive duration`);
    assert.ok(caption.trim().length > 0, `segment ${i} must have a caption`);
    const startNum = Number(startFrame);
    const endNum = Number(endFrame);
    assert.ok(Number.isInteger(startNum) && Number.isInteger(endNum));
    assert.equal(
      endNum - startNum,
      Math.round((endS - startS) * 10),
      `segment ${i} frame span must match 10 fps clip duration`,
    );
    if (i > 0) {
      assert.equal(startS, demoSegments[i - 1][1]);
      assert.equal(startFrame, demoSegments[i - 1][3]);
    }
  }
});

test("homepage IndEgo hand-pose JSON matches the 28.4 s excerpt and has frame 0 detections", () => {
  const payload = JSON.parse(readFileSync(HAND_POSE_PATH, "utf8"));
  const { raster, frames } = payload.data;
  assert.deepEqual(raster, { width: 480, height: 480 });
  assert.equal(frames.length, 284);

  assert.equal(frames[0].sourceFrameId, "856");
  assert.equal(frames[0].ptsUs, 0);
  assert.equal(frames[0].timestampNs, "0");
  assert.ok(
    frames[0].hands.length > 0,
    "frame 0 must contain detected hands for initial-frame overlay matching",
  );
  for (const hand of frames[0].hands) {
    assert.ok(hand.side === "left" || hand.side === "right");
    assert.equal(hand.points.length, 21);
  }

  const last = frames.at(-1);
  assert.equal(last.sourceFrameId, "1139");
  assert.equal(last.ptsUs, 28_300_000);
  assert.equal(last.timestampNs, "28300000000");

  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i];
    assert.equal(frame.sourceFrameId, String(856 + i));
    assert.equal(frame.ptsUs, i * 100_000);
    for (const hand of frame.hands) {
      assert.ok(hand.side === "left" || hand.side === "right");
      assert.equal(hand.points.length, 21);
      for (const [x, y] of hand.points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y));
      }
      assert.equal(hand.points3d.length, 21);
      for (const [x, y, z] of hand.points3d) {
        assert.ok(
          Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z),
        );
      }
    }
    if (i > 0) {
      assert.ok(frame.ptsUs > frames[i - 1].ptsUs);
      assert.ok(BigInt(frame.timestampNs) > BigInt(frames[i - 1].timestampNs));
    }
  }

  // Derive frame-by-frame presence intervals from the real MediaPipe detections
  // and verify demoHandPresence matches 100%.
  for (const side of ["left", "right"]) {
    const expected = [];
    let spanStart = null;
    for (let i = 0; i < frames.length; i += 1) {
      const present = frames[i].hands.some((h) => h.side === side);
      if (present && spanStart === null) {
        spanStart = i;
      } else if (!present && spanStart !== null) {
        expected.push([
          Number((spanStart / 10).toFixed(1)),
          Number((i / 10).toFixed(1)),
          "present",
        ]);
        spanStart = null;
      }
    }
    if (spanStart !== null) {
      expected.push([
        Number((spanStart / 10).toFixed(1)),
        Number((frames.length / 10).toFixed(1)),
        "present",
      ]);
    }
    assert.deepEqual(demoHandPresence[side], expected);
  }
});
