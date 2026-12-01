"""Pure, model-free geometry helpers for the hand-metric runner (SA-167).

numpy + cv2 only. Every function here is unit-testable without any model: canvas sizing,
undistort+rescale, "upright" camera-rotation selection from gravity, and the pixel-space
rotate/un-rotate pair the runner uses to feed an upright frame to the model and map its 2D
output back to the frame's own, un-rotated pixel space.
"""

from __future__ import annotations

from typing import Any

import cv2
import numpy as np

# upright_rotation: below this fraction of gravity's total magnitude, the in-image-plane
# component is considered noise (the camera points near-vertically, e.g. looking straight up
# or down) and we do not guess a rotation. This is a judgment call: the plan only says "0 if
# gravity has no significant component in the image plane", without a number.
_NEAR_VERTICAL_RATIO = 0.2


def model_canvas(width: int, height: int, resize: int | None) -> tuple[int, int]:
    """Short side -> `resize` pixels (None: unchanged, scale stays 1.0), both sides then rounded
    to the NEAREST multiple of 32 (minimum 32), preserving aspect ratio (the scale factor is a
    single scalar derived from the short side, so both sides scale together before rounding).
    Mirrors ViDiHand2's own `resize` behavior (plan: "sides multiple of 32, short side 480").
    """
    if resize is not None:
        scale = resize / min(width, height)
    else:
        scale = 1.0

    def _round32(v: float) -> int:
        return max(32, int(round(v / 32.0)) * 32)

    return (_round32(width * scale), _round32(height * scale))


def undistort_and_rescale(
    frame: Any,  # numpy uint8[H, W, 3]
    K: Any,  # numpy float32[3, 3]
    dist: Any,  # numpy float32[>=4] (k1,k2,p1,p2[,k3...]) OpenCV convention, or None
    canvas: tuple[int, int],  # (width, height), both multiples of 32
) -> tuple[Any, Any]:
    """One cv2.remap: undistort (if dist is not None) and rescale to `canvas` in one pass.

    Distortion present: builds the new pinhole K via
    `cv2.getOptimalNewCameraMatrix(K, dist, (w, h), alpha=0.0, newImgSize=canvas)`. alpha=0.0 is
    a deliberate choice: it crops to the largest rectangle with no invalid (black) pixels and
    scales that rectangle to fully cover `canvas`, so the model never sees synthetic black
    borders (the alternative, alpha=1.0, keeps every original pixel but pads the rest of
    `canvas` with black — rejected because the model has no way to know those pixels are not
    real image). `cv2.initUndistortRectifyMap` + `cv2.remap` then do the undistort-and-rescale
    in one resampling pass, centred on the alpha=0 ROI.

    dist=None ("no distortion model available", not "no calibration" — a missing K entirely is
    a separate, caller-side `no_calibration` status this module never decides): plain
    `cv2.resize` to `canvas` plus the matching K scale, no remap.

    Returns (new_frame uint8[canvas_h, canvas_w, 3], new_K float32[3,3]).
    """
    h, w = frame.shape[:2]
    canvas_w, canvas_h = canvas
    if dist is not None:
        new_k_full, _roi = cv2.getOptimalNewCameraMatrix(
            K, dist, (w, h), 0.0, (canvas_w, canvas_h)
        )
        map_x, map_y = cv2.initUndistortRectifyMap(
            K, dist, None, new_k_full, (canvas_w, canvas_h), cv2.CV_32FC1
        )
        new_frame = cv2.remap(frame, map_x, map_y, interpolation=cv2.INTER_LINEAR)
        new_k = np.asarray(new_k_full, dtype=np.float32)
    else:
        scale_x = canvas_w / w
        scale_y = canvas_h / h
        new_frame = cv2.resize(
            frame, (canvas_w, canvas_h), interpolation=cv2.INTER_LINEAR
        )
        new_k = K.astype(np.float32).copy()
        new_k[0, 0] *= scale_x
        new_k[0, 2] *= scale_x
        new_k[1, 1] *= scale_y
        new_k[1, 2] *= scale_y
    return new_frame.astype(np.uint8), new_k.astype(np.float32)


def upright_rotation(gravity: Any) -> int:  # numpy float32[3]
    """gravity: float32[3] gravity vector in camera frame (x right, y down, z forward,
    OpenCV/ARCore convention). Returns one of {0, 90, 180, 270}: the clockwise rotation in
    degrees needed to make "down" in the image match gravity's projection.

    For each candidate clockwise rotation, `down_after_rotation[d]` is the ORIGINAL image-plane
    unit vector that ends up pointing in the rotated image's "down" direction (rotating an image
    90 degrees clockwise moves its RIGHT edge to the bottom — verified against the same pixel
    map `rotate_frame_and_K` uses: CW90 sends original (x, y) to (h-1-y, x), so increasing
    rotated-y [more "down"] means increasing original x — so `down_after_rotation[90] = (1, 0)`,
    the original "+x"/right axis; CW270 is the mirror image, `(-1, 0)`). We pick the `d` whose
    candidate vector has the largest dot product with gravity's (x, y) image-plane components —
    the rotation that best lines up "down" with true gravity.

    Fallback: if gravity's in-image-plane component is small relative to its total magnitude
    (camera pointing near-vertically, mostly along z), there is no reliable "down" to align to;
    return 0 rather than guess. The threshold (`_NEAR_VERTICAL_RATIO`) is a judgment call, not
    specified by the plan.
    """
    gx, gy, gz = float(gravity[0]), float(gravity[1]), float(gravity[2])
    xy_norm = (gx * gx + gy * gy) ** 0.5
    total_norm = (gx * gx + gy * gy + gz * gz) ** 0.5
    if total_norm == 0.0 or xy_norm < _NEAR_VERTICAL_RATIO * total_norm:
        return 0
    down_after_rotation = {
        0: (0.0, 1.0),
        90: (1.0, 0.0),
        180: (0.0, -1.0),
        270: (-1.0, 0.0),
    }
    best_degrees, best_dot = 0, -float("inf")
    for degrees, (dx, dy) in down_after_rotation.items():
        dot = dx * gx + dy * gy
        if dot > best_dot:
            best_degrees, best_dot = degrees, dot
    return best_degrees


def rotate_frame_and_K(frame: Any, K: Any, degrees: int) -> tuple[Any, Any]:
    """degrees in {0, 90, 180, 270} clockwise. Rotates `frame` with `np.rot90` (`k = -degrees //
    90`: np.rot90's default direction is counter-clockwise, so a clockwise rotation needs a
    negative `k`) and maps K's principal point / focal swap accordingly for a 90/270 rotation
    (fx/fy swap, cx/cy remapped using the ORIGINAL width/height, not the rotated ones) — the same
    pixel-coordinate transform is applied to the principal point as to any other pixel.
    """
    if degrees not in (0, 90, 180, 270):
        raise ValueError(f"degrees must be one of 0/90/180/270, got {degrees}")
    h, w = frame.shape[:2]
    fx, fy, cx, cy = float(K[0, 0]), float(K[1, 1]), float(K[0, 2]), float(K[1, 2])
    new_k = K.astype(np.float32).copy()
    if degrees == 90:
        new_k[0, 0], new_k[1, 1] = fy, fx
        new_k[0, 2], new_k[1, 2] = h - 1 - cy, cx
    elif degrees == 180:
        new_k[0, 2], new_k[1, 2] = w - 1 - cx, h - 1 - cy
    elif degrees == 270:
        new_k[0, 0], new_k[1, 1] = fy, fx
        new_k[0, 2], new_k[1, 2] = cy, w - 1 - cx
    k_steps = -degrees // 90
    rotated = np.ascontiguousarray(np.rot90(frame, k_steps))
    return rotated, new_k.astype(np.float32)


def map_joints_back(
    joints2d_rotated: Any, degrees: int, rotated_size: tuple[int, int]
) -> Any:
    """Inverse of `rotate_frame_and_K`'s pixel mapping, for 2D points [..., 2] in pixel space of
    the ROTATED canvas, mapping back to the ORIGINAL (unrotated) canvas's pixel space.
    `rotated_size` = (width, height) of the rotated canvas (= swapped original if degrees in
    {90, 270})."""
    if degrees not in (0, 90, 180, 270):
        raise ValueError(f"degrees must be one of 0/90/180/270, got {degrees}")
    rotated_w, rotated_h = rotated_size
    x = joints2d_rotated[..., 0]
    y = joints2d_rotated[..., 1]
    if degrees == 0:
        orig_x, orig_y = x, y
    elif degrees == 180:
        orig_x, orig_y = rotated_w - 1 - x, rotated_h - 1 - y
    elif degrees == 90:
        orig_x, orig_y = y, rotated_w - 1 - x
    else:  # 270
        orig_x, orig_y = rotated_h - 1 - y, x
    return np.stack([orig_x, orig_y], axis=-1)


def rotate_distortion(dist: Any, degrees: int) -> Any:
    """`dist` (k1, k2, p1, p2[, k3...]) transformed to match a frame rotated `degrees` clockwise
    by `rotate_frame_and_K`: the radial terms (k1, k2, k3...) are rotation-invariant (they only
    ever multiply r^2 = x^2 + y^2), but the tangential terms (p1, p2) live in the same pixel
    vector space as (x, y) and must rotate with it, or `cv2.initUndistortRectifyMap` undistorts
    against the wrong rays.

    The exact sign was verified empirically (reprojecting a point through `cv2.projectPoints`,
    rotating via `rotate_frame_and_K`, then checking which transformed `(p1, p2)` makes
    `cv2.undistortPoints` on the rotated point agree with the un-rotated undistortion), not
    derived from the pixel-map formula alone: CW90 sends `(p1, p2) -> (p2, -p1)`. 180 and 270
    follow by applying that 90-degree step twice/three times (self-consistency, not re-derived
    independently): 180 -> `(-p1, -p2)`, 270 -> `(-p2, p1)`.
    """
    if degrees not in (0, 90, 180, 270):
        raise ValueError(f"degrees must be one of 0/90/180/270, got {degrees}")
    out = np.asarray(dist, dtype=np.float32).copy()
    if degrees == 0:
        return out
    p1, p2 = float(dist[2]), float(dist[3])
    if degrees == 90:
        out[2], out[3] = p2, -p1
    elif degrees == 180:
        out[2], out[3] = -p1, -p2
    else:  # 270
        out[2], out[3] = -p2, p1
    return out


def rotate_joints3d_back(joints3d: Any, degrees: Any) -> Any:
    """Inverse of the 3D effect `rotate_frame_and_K` has on what a model sees: a frame rotated
    `degrees` clockwise before inference is equivalent to the camera's own X/Y axes rotating
    with it, so the model's output 3D points are expressed in that ROTATED camera frame, not the
    original one. This maps them back.

    `joints3d`: [..., 3] with a leading frame axis matching `degrees`'s length (any axes after
    the frame axis, e.g. hands/joints, are rotated the same way via broadcasting). `degrees`:
    int or int array (one value per frame along the leading axis), each one of {0, 90, 180, 270}.

    Derived from the same CW90 pixel map `rotate_frame_and_K` uses (original (x, y) -> rotated
    (h-1-y, x), direction only): the rotated frame's X axis points along the original frame's
    -Y, and its Y axis along the original's +X, i.e. `X_rot = -Y_orig, Y_rot = X_orig`; inverting
    gives `X_orig = Y_rot, Y_orig = -X_rot` for CW90. 180 (self-inverse: `X_orig = -X_rot, Y_orig
    = -Y_rot`) and 270 (`X_orig = -Y_rot, Y_orig = X_rot`) follow the same construction, checked
    against the 180-degree case from the plan review: a source point `[0.1, 0.2, 1]` must become
    `[-0.1, -0.2, 1]` once rotated, which this formula's 180-degree branch reproduces exactly.
    """
    degrees_arr = np.asarray(degrees)
    if not np.isin(degrees_arr, (0, 90, 180, 270)).all():
        raise ValueError(f"degrees must be one of 0/90/180/270, got {degrees_arr}")
    x, y, z = joints3d[..., 0], joints3d[..., 1], joints3d[..., 2]
    d = degrees_arr.reshape(degrees_arr.shape + (1,) * (x.ndim - degrees_arr.ndim))
    orig_x = np.select([d == 0, d == 90, d == 180, d == 270], [x, y, -x, -y])
    orig_y = np.select([d == 0, d == 90, d == 180, d == 270], [y, -x, -y, x])
    return np.stack([orig_x, orig_y, z], axis=-1).astype(joints3d.dtype)
