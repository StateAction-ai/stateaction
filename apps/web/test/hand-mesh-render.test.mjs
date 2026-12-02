import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_ORBIT_CAMERA,
  buildAnatomicalHandMesh,
  render3DHandScene,
  renderShadedHandOverlay,
} from "../lib/review/hand-mesh-render.ts";

function sampleHand(side) {
  const xOff = side === "left" ? -0.08 : 0.08;
  const pxOff = side === "left" ? 180 : 420;
  const pts3 = Array.from({ length: 21 }, (_, j) => {
    const finger = Math.floor(Math.max(0, j - 1) / 4);
    const seg = j === 0 ? 0 : ((j - 1) % 4) + 1;
    return [
      xOff + (finger - 2) * 0.018,
      0.06 - seg * 0.025,
      0.42 + seg * 0.004,
    ];
  });
  const pts2 = pts3.map(([x, y]) => [pxOff + x * 800, 260 + y * 800]);
  return { side, points: pts2, points3d: pts3 };
}

function mockCanvas2D() {
  const ops = [];
  return {
    ops,
    ctx: {
      clearRect: (...a) => ops.push(["clearRect", a]),
      fillRect: (...a) => ops.push(["fillRect", a]),
      beginPath: () => ops.push(["beginPath"]),
      moveTo: (...a) => ops.push(["moveTo", a]),
      lineTo: (...a) => ops.push(["lineTo", a]),
      closePath: () => ops.push(["closePath"]),
      arc: (...a) => ops.push(["arc", a]),
      fill: () => ops.push(["fill"]),
      stroke: () => ops.push(["stroke"]),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      lineCap: "butt",
      lineJoin: "miter",
    },
  };
}

test("buildAnatomicalHandMesh generates shaded palm and finger triangles", () => {
  const left = sampleHand("left");
  const right = sampleHand("right");
  const lTris = buildAnatomicalHandMesh(left.points3d, "left");
  const rTris = buildAnatomicalHandMesh(right.points3d, "right");
  assert.ok(lTris.length > 400, `expected >400 tris, got ${lTris.length}`);
  assert.equal(lTris.length, rTris.length);
  assert.notDeepEqual(lTris[0].color, rTris[0].color);

  // Verify cylinder triangles have outward-pointing normals (not inside-out).
  const singleSeg = Array(21).fill(null);
  singleSeg[9] = [0, 0, 0.4];
  singleSeg[10] = [0, -0.05, 0.4];
  const segTris = buildAnatomicalHandMesh(singleSeg, "right");
  const segCenter = [0, -0.025, 0.4];
  let outward = 0;
  for (const t of segTris) {
    const e1 = [t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]];
    const e2 = [t.c[0] - t.a[0], t.c[1] - t.a[1], t.c[2] - t.a[2]];
    const n = [
      e1[1] * e2[2] - e1[2] * e2[1],
      e1[2] * e2[0] - e1[0] * e2[2],
      e1[0] * e2[1] - e1[1] * e2[0],
    ];
    const c = [
      (t.a[0] + t.b[0] + t.c[0]) / 3 - segCenter[0],
      (t.a[1] + t.b[1] + t.c[1]) / 3 - segCenter[1],
      (t.a[2] + t.b[2] + t.c[2]) / 3 - segCenter[2],
    ];
    if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] > 0) outward += 1;
  }
  assert.equal(
    outward,
    segTris.length,
    "all finger cylinder normals point outward",
  );
});

test("renderShadedHandOverlay draws shaded mesh by default and skeleton on toggle", () => {
  const hands = [sampleHand("left"), sampleHand("right")];
  const shaded = mockCanvas2D();
  renderShadedHandOverlay(shaded.ctx, 640, 360, hands, "shaded");
  const shadedFills = shaded.ops.filter(([op]) => op === "fill").length;
  const shadedArcs = shaded.ops.filter(([op]) => op === "arc").length;
  assert.ok(shadedFills > 100, "shaded mode draws filled mesh triangles");
  assert.equal(shadedArcs, 0, "shaded mode does not draw skeleton joint dots");

  const skel = mockCanvas2D();
  renderShadedHandOverlay(skel.ctx, 640, 360, hands, "skeleton");
  const skelArcs = skel.ops.filter(([op]) => op === "arc").length;
  assert.equal(skelArcs, 42, "skeleton mode draws 21 joint dots per hand");
});

test("render3DHandScene renders shaded 3D hands with camera frustum and handles empty frames", () => {
  const hands = [sampleHand("left"), sampleHand("right")];
  const populated = mockCanvas2D();
  const res1 = render3DHandScene(
    populated.ctx,
    400,
    300,
    hands,
    DEFAULT_ORBIT_CAMERA,
  );
  assert.equal(res1.has3dHands, true);
  assert.ok(
    populated.ops.filter(([op]) => op === "fill").length > 100,
    "3D viewport draws shaded hand triangles",
  );

  const empty = mockCanvas2D();
  const res2 = render3DHandScene(empty.ctx, 400, 300, [], DEFAULT_ORBIT_CAMERA);
  assert.equal(res2.has3dHands, false);
});
