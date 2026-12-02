/**
 * ViDiHand2 paper-style shaded anatomical 3D hand renderer for both:
 * 1. 2D video overlay (`renderShadedHandOverlay`): shaded volumetric palm + tapered
 *    finger phalanges with Blinn-Phong lighting (default) or classic skeleton mode.
 * 2. Side-by-side interactive 3D studio viewport (`render3DHandScene`): shaded 3D hands
 *    with perspective grid, camera pinhole frustum, orbit-drag rotation, and zoom.
 *
 * Pure TypeScript + Canvas2D (zero WebGL/Three.js bundle overhead; deterministic & testable).
 */

export type HandRenderMode = "shaded" | "skeleton";

export type RenderableHand = {
  side: "left" | "right";
  points: ([number, number] | null)[];
  points3d?: ([number, number, number] | null)[];
};

export type OrbitCamera = {
  yaw: number;
  pitch: number;
  zoom: number;
};

export const DEFAULT_ORBIT_CAMERA: OrbitCamera = {
  yaw: 0.35,
  pitch: -0.22,
  zoom: 1.0,
};

export const HAND_EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
] as const;

// Finger phalanges with anatomical base->tip radius ratios relative to palm width.
const FINGER_SEGMENTS: readonly (readonly [number, number, number, number])[] =
  [
    // Thumb
    [0, 1, 0.16, 0.14],
    [1, 2, 0.135, 0.115],
    [2, 3, 0.11, 0.095],
    [3, 4, 0.092, 0.072],
    // Index
    [5, 6, 0.105, 0.09],
    [6, 7, 0.088, 0.076],
    [7, 8, 0.074, 0.056],
    // Middle
    [9, 10, 0.108, 0.092],
    [10, 11, 0.09, 0.078],
    [11, 12, 0.076, 0.058],
    // Ring
    [13, 14, 0.098, 0.084],
    [14, 15, 0.082, 0.07],
    [15, 16, 0.068, 0.052],
    // Pinky
    [17, 18, 0.086, 0.074],
    [18, 19, 0.072, 0.062],
    [19, 20, 0.06, 0.046],
  ];

const PALM_RING = [0, 1, 5, 9, 13, 17] as const;

// ViDiHand2 paper palette: cool periwinkle left hand, warm coral-peach right hand.
const PALETTE: Record<"left" | "right", readonly [number, number, number]> = {
  left: [107, 168, 245],
  right: [240, 144, 114],
};

type Vec3 = [number, number, number];
type Tri3D = {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  color: readonly [number, number, number];
};

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function len(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}
function norm(v: Vec3): Vec3 {
  const l = len(v);
  return l > 1e-8 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

function orthoBasis(axis: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(axis[2]) < 0.85 ? [0, 0, 1] : [1, 0, 0];
  const u = norm(cross(axis, ref));
  const v = norm(cross(axis, u));
  return [u, v];
}

function pushCylinder(
  out: Tri3D[],
  p0: Vec3,
  p1: Vec3,
  r0: number,
  r1: number,
  color: readonly [number, number, number],
  sides = 8,
): void {
  const d = sub(p1, p0);
  if (len(d) < 1e-6) return;
  const axis = norm(d);
  const [u, v] = orthoBasis(axis);
  const ring0: Vec3[] = [];
  const ring1: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const theta = (i / sides) * Math.PI * 2;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const dir = add(scale(u, ct), scale(v, st));
    ring0.push(add(p0, scale(dir, r0)));
    ring1.push(add(p1, scale(dir, r1)));
  }
  const tipCap = add(p1, scale(axis, r1 * 0.65));
  const baseCap = add(p0, scale(axis, -r0 * 0.45));
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    // Outward winding: (b - a) x (c - a) points radially outward (and along +/-axis on caps).
    out.push({ a: ring0[i]!, b: ring1[j]!, c: ring1[i]!, color });
    out.push({ a: ring0[i]!, b: ring0[j]!, c: ring1[j]!, color });
    out.push({ a: ring1[i]!, b: ring1[j]!, c: tipCap, color });
    out.push({ a: ring0[j]!, b: ring0[i]!, c: baseCap, color });
  }
}

function pushPalm(
  out: Tri3D[],
  pts: (Vec3 | null)[],
  palmScale: number,
  color: readonly [number, number, number],
): void {
  const ring: Vec3[] = [];
  for (const idx of PALM_RING) {
    const p = pts[idx];
    if (p) ring.push(p);
  }
  if (ring.length < 4) return;
  const center: Vec3 = [0, 0, 0];
  for (const p of ring) {
    center[0] += p[0];
    center[1] += p[1];
    center[2] += p[2];
  }
  center[0] /= ring.length;
  center[1] /= ring.length;
  center[2] /= ring.length;

  const pW = pts[0] ?? ring[0]!;
  const pI = pts[5] ?? ring[1]!;
  const pP = pts[17] ?? ring[ring.length - 1]!;
  const palmNormal = norm(cross(sub(pI, pW), sub(pP, pW)));
  const thickness = palmScale * 0.14;
  const frontCenter = add(center, scale(palmNormal, thickness));
  const backCenter = add(center, scale(palmNormal, -thickness));
  const edgeOffset = palmScale * 0.065;

  const frontRing = ring.map((p) => add(p, scale(palmNormal, edgeOffset)));
  const backRing = ring.map((p) => add(p, scale(palmNormal, -edgeOffset)));

  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    out.push({ a: frontCenter, b: frontRing[i]!, c: frontRing[j]!, color });
    out.push({ a: backCenter, b: backRing[j]!, c: backRing[i]!, color });
    out.push({ a: frontRing[i]!, b: backRing[i]!, c: backRing[j]!, color });
    out.push({ a: frontRing[i]!, b: backRing[j]!, c: frontRing[j]!, color });
  }
}

export function buildAnatomicalHandMesh(
  pts: (Vec3 | null)[],
  side: "left" | "right",
  sides = 8,
): Tri3D[] {
  const color = PALETTE[side];
  const wrist = pts[0];
  const midMcp = pts[9];
  const idxMcp = pts[5];
  const pnkMcp = pts[17];
  let palmScale = 0.085;
  if (wrist && midMcp) {
    palmScale = Math.max(len(sub(midMcp, wrist)), 1e-4);
  } else if (idxMcp && pnkMcp) {
    palmScale = Math.max(len(sub(pnkMcp, idxMcp)) * 1.15, 1e-4);
  }

  const tris: Tri3D[] = [];
  pushPalm(tris, pts, palmScale, color);
  for (const [a, b, r0, r1] of FINGER_SEGMENTS) {
    const pa = pts[a];
    const pb = pts[b];
    if (!pa || !pb) continue;
    pushCylinder(tris, pa, pb, palmScale * r0, palmScale * r1, color, sides);
  }
  return tris;
}

const KEY_LIGHT = norm([-0.38, -0.58, -0.72]);
const RIM_LIGHT = norm([0.48, -0.22, 0.85]);
const VIEW_DIR: Vec3 = [0, 0, -1];
const HALF_VEC = norm(add(KEY_LIGHT, VIEW_DIR));

function shadeColor(
  normal: Vec3,
  base: readonly [number, number, number],
  alpha: number,
): string {
  const diff = Math.max(0, dot(normal, KEY_LIGHT));
  const rim = Math.max(0, dot(normal, RIM_LIGHT)) * 0.22;
  const spec = Math.pow(Math.max(0, dot(normal, HALF_VEC)), 22) * 0.28;
  const shade = 0.28 + 0.64 * diff + rim;
  const r = Math.min(255, Math.round(shade * base[0] + spec * 255));
  const g = Math.min(255, Math.round(shade * base[1] + spec * 255));
  const b = Math.min(255, Math.round(shade * base[2] + spec * 255));
  return alpha >= 0.999
    ? `rgb(${r},${g},${b})`
    : `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

/**
 * Render hands onto the 2D video overlay canvas.
 * - `mode === "shaded"` (default): ViDiHand2 paper-style shaded volumetric hand surface.
 * - `mode === "skeleton"`: crisp 2D joints + bones.
 */
export function renderShadedHandOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hands: readonly RenderableHand[],
  mode: HandRenderMode = "shaded",
): void {
  ctx.clearRect(0, 0, width, height);
  if (!hands.length) return;

  if (mode === "skeleton") {
    const unit = Math.max(width, height) / 480;
    for (const { side, points } of hands) {
      const color = side === "left" ? "#55b6ff" : "#ff7ab9";
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const [a, b] of HAND_EDGES) {
        const start = points[a];
        const end = points[b];
        if (!start || !end) continue;
        ctx.moveTo(start[0], start[1]);
        ctx.lineTo(end[0], end[1]);
      }
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = 4 * unit;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 * unit;
      ctx.stroke();
      for (const point of points) {
        if (!point) continue;
        ctx.beginPath();
        ctx.arc(point[0], point[1], 3 * unit, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = unit;
        ctx.stroke();
      }
    }
    return;
  }

  // Shaded anatomical 3D hand surface in pixel-space + depth ordering.
  const screenTris: {
    depth: number;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    cx: number;
    cy: number;
    fill: string;
  }[] = [];

  for (const hand of hands) {
    // Build pseudo-3D pixel-space points using 3D Z scaled to pixel units when available.
    let zScale = 1.0;
    let zMean = 0.0;
    if (hand.points3d) {
      const p0 = hand.points[0];
      const p9 = hand.points[9];
      const q0 = hand.points3d[0];
      const q9 = hand.points3d[9];
      if (p0 && p9 && q0 && q9) {
        const d2 = Math.hypot(p9[0] - p0[0], p9[1] - p0[1]);
        const d3 = len(sub(q9, q0));
        if (d3 > 1e-4) zScale = d2 / d3;
      }
      let sum = 0;
      let cnt = 0;
      for (const q of hand.points3d) {
        if (q) {
          sum += q[2];
          cnt += 1;
        }
      }
      if (cnt > 0) zMean = sum / cnt;
    }

    const pts3: (Vec3 | null)[] = hand.points.map((pt, idx) => {
      if (!pt) return null;
      const q = hand.points3d?.[idx];
      const zPx = q ? (q[2] - zMean) * zScale : 0;
      return [pt[0], pt[1], zPx];
    });

    const tris = buildAnatomicalHandMesh(pts3, hand.side, 8);
    for (const tri of tris) {
      const e1 = sub(tri.b, tri.a);
      const e2 = sub(tri.c, tri.a);
      const n = norm(cross(e1, e2));
      // Camera looks along +Z in screen space; keep front-facing triangles (n.z < 0).
      if (n[2] >= -1e-4) continue;
      const depth = (tri.a[2] + tri.b[2] + tri.c[2]) / 3;
      screenTris.push({
        depth,
        ax: tri.a[0],
        ay: tri.a[1],
        bx: tri.b[0],
        by: tri.b[1],
        cx: tri.c[0],
        cy: tri.c[1],
        fill: shadeColor(n, tri.color, 0.84),
      });
    }
  }

  // Painter's algorithm: far (+Z) to near (-Z).
  screenTris.sort((a, b) => b.depth - a.depth);
  ctx.lineJoin = "round";
  for (const t of screenTris) {
    ctx.beginPath();
    ctx.moveTo(t.ax, t.ay);
    ctx.lineTo(t.bx, t.by);
    ctx.lineTo(t.cx, t.cy);
    ctx.closePath();
    ctx.fillStyle = t.fill;
    ctx.fill();
    ctx.strokeStyle = t.fill;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
}

/**
 * Render an interactive side-by-side 3D camera-frame studio scene with shaded hands,
 * floor grid, and camera pinhole frustum.
 */
export function render3DHandScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hands: readonly RenderableHand[],
  camera: OrbitCamera,
): { has3dHands: boolean } {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "#0b0f19");
  grad.addColorStop(1, "#131a2b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // For MediaPipe model-relative 3D, both hands are centered near [0,0,0]; separate them
  // along X so two hands never overlap in the studio 3D view.
  const preparedHands: { side: "left" | "right"; pts: (Vec3 | null)[] }[] = [];
  const validHands = hands.filter(
    (h) => h.points3d && h.points3d.some((p) => p !== null),
  );
  const allNearOrigin =
    validHands.length === 2 &&
    validHands.every((h) => {
      const w = h.points3d?.[0];
      return w !== null && w !== undefined && Math.abs(w[2]) < 0.08;
    });
  for (const h of validHands) {
    const xShift = allNearOrigin ? (h.side === "left" ? -0.11 : 0.11) : 0;
    const pts = h.points3d!.map((p): Vec3 | null =>
      p ? [p[0] + xShift, p[1], p[2]] : null,
    );
    preparedHands.push({ side: h.side, pts });
  }

  // Collect all valid 3D points across hands to auto-center the orbit target.
  const allPts: Vec3[] = [];
  for (const hand of preparedHands) {
    for (const p of hand.pts) {
      if (p) allPts.push(p);
    }
  }

  const target: Vec3 = [0, 0, 0.42];
  let radius = 0.22;
  if (allPts.length > 0) {
    let sx = 0,
      sy = 0,
      sz = 0;
    for (const p of allPts) {
      sx += p[0];
      sy += p[1];
      sz += p[2];
    }
    target[0] = sx / allPts.length;
    target[1] = sy / allPts.length;
    target[2] = sz / allPts.length;
    let maxD = 0.14;
    for (const p of allPts) {
      maxD = Math.max(maxD, len(sub(p, target)));
    }
    radius = Math.min(Math.max(maxD * 1.4, 0.16), 0.65);
  }

  const dist = (radius * 2.75) / Math.max(0.35, Math.min(camera.zoom, 4.0));
  const cy = Math.cos(camera.yaw);
  const sy = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);

  // Orbit camera around `target` (RDF world: +X right, +Y down, +Z forward).
  const camPos: Vec3 = [
    target[0] + dist * cp * sy,
    target[1] + dist * sp,
    target[2] - dist * cp * cy,
  ];
  const fwd = norm(sub(target, camPos));
  const worldDown: Vec3 = [0, 1, 0];
  const right = norm(cross(worldDown, fwd));
  const down = norm(cross(fwd, right));
  const focal = Math.min(width, height) * 1.05;
  const cx = width * 0.5;
  const cyPx = height * 0.52;

  function toCam(p: Vec3): Vec3 {
    const d = sub(p, camPos);
    return [dot(d, right), dot(d, down), dot(d, fwd)];
  }
  function project(p: Vec3): [number, number, number] | null {
    const c = toCam(p);
    if (c[2] <= 0.02) return null;
    return [cx + (focal * c[0]) / c[2], cyPx + (focal * c[1]) / c[2], c[2]];
  }

  // Draw subtle 3D floor grid below the hands.
  const floorY = target[1] + radius * 0.72;
  const gridHalf = radius * 1.3;
  const steps = 6;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
  ctx.lineWidth = 1;
  for (let i = -steps; i <= steps; i++) {
    const t = (i / steps) * gridHalf;
    const a1 = project([target[0] - gridHalf, floorY, target[2] + t]);
    const b1 = project([target[0] + gridHalf, floorY, target[2] + t]);
    if (a1 && b1) {
      ctx.beginPath();
      ctx.moveTo(a1[0], a1[1]);
      ctx.lineTo(b1[0], b1[1]);
      ctx.stroke();
    }
    const a2 = project([target[0] + t, floorY, target[2] - gridHalf]);
    const b2 = project([target[0] + t, floorY, target[2] + gridHalf]);
    if (a2 && b2) {
      ctx.beginPath();
      ctx.moveTo(a2[0], a2[1]);
      ctx.lineTo(b2[0], b2[1]);
      ctx.stroke();
    }
  }

  // Draw subtle camera pinhole frustum at origin (when camera-frame Z > 0.08).
  if (target[2] > 0.08) {
    const o: Vec3 = [0, 0, 0];
    const fz = Math.min(0.11, target[2] * 0.35);
    const fx = fz * 0.65;
    const fy = fz * 0.37;
    const corners: Vec3[] = [
      [-fx, -fy, fz],
      [fx, -fy, fz],
      [fx, fy, fz],
      [-fx, fy, fz],
    ];
    const po = project(o);
    const pc = corners.map(project);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 1.1;
    if (po) {
      for (const c of pc) {
        if (!c) continue;
        ctx.beginPath();
        ctx.moveTo(po[0], po[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 4; i++) {
      const p1 = pc[i];
      const p2 = pc[(i + 1) % 4];
      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
      }
    }
  }

  // Build and project shaded 3D hand meshes.
  const trisToDraw: {
    depth: number;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    cx: number;
    cy: number;
    fill: string;
  }[] = [];

  for (const hand of preparedHands) {
    const mesh = buildAnatomicalHandMesh(hand.pts, hand.side, 8);
    for (const tri of mesh) {
      const ca = toCam(tri.a);
      const cb = toCam(tri.b);
      const cc = toCam(tri.c);
      if (ca[2] <= 0.02 || cb[2] <= 0.02 || cc[2] <= 0.02) continue;
      const n = norm(cross(sub(cb, ca), sub(cc, ca)));
      const centroid: Vec3 = [
        (ca[0] + cb[0] + cc[0]) / 3,
        (ca[1] + cb[1] + cc[1]) / 3,
        (ca[2] + cb[2] + cc[2]) / 3,
      ];
      if (dot(n, centroid) >= 0) continue;
      trisToDraw.push({
        depth: centroid[2],
        ax: cx + (focal * ca[0]) / ca[2],
        ay: cyPx + (focal * ca[1]) / ca[2],
        bx: cx + (focal * cb[0]) / cb[2],
        by: cyPx + (focal * cb[1]) / cb[2],
        cx: cx + (focal * cc[0]) / cc[2],
        cy: cyPx + (focal * cc[1]) / cc[2],
        fill: shadeColor(n, tri.color, 1.0),
      });
    }
  }

  trisToDraw.sort((a, b) => b.depth - a.depth);
  ctx.lineJoin = "round";
  for (const t of trisToDraw) {
    ctx.beginPath();
    ctx.moveTo(t.ax, t.ay);
    ctx.lineTo(t.bx, t.by);
    ctx.lineTo(t.cx, t.cy);
    ctx.closePath();
    ctx.fillStyle = t.fill;
    ctx.fill();
    ctx.strokeStyle = t.fill;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  return { has3dHands: allPts.length > 0 };
}
