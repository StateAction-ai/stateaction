"""Customer-safe, bounded Rerun 0.41.0 RRD for one clip (SA-31).

Entities (the whole allowlist): `rgb` (H.264 VideoStream), `rgb/hands/{hand0,hand1}` (image-pixel
joints and bones), `model_relative_3d/{hand0,hand1}` (explicitly model-relative 3D; slots are
detection order, never handedness) and `notes`.
Nothing else is logged: no MCAP, sensor, QC, path or unrelated clip data. The RRD is a separate
spatial proxy that never replaces the native MP4:

VideoStream samples are independently encoded with libx264 from decoded RGB pixels. This keeps
source H.264 metadata out of the preview. Rasters are scaled down to fit the proxy bound
(default 1280x720, either orientation) and rounded to even dimensions for yuv420p. Overlays use
the same scale, and the encoder preserves each frame's clip PTS.

Timeline `clip_time` is a duration in ns equal to clip_pts (= source_pts - first included source
pts, microsecond ticks) and `source_frame` is the original source_frame_id.
"""

from __future__ import annotations

import os
from fractions import Fraction
from pathlib import Path
from typing import Any

import numpy as np

from . import libav_retry
from .artifact_types import ExportError, ExportLimits, require

TIME_BASE = Fraction(1, 1_000_000)
HAND_EDGES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10),
              (10, 11), (11, 12), (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17), (17, 18),
              (18, 19), (19, 20)]  # fmt: skip
# Entities are detector SLOTS (detection order), never handedness: two hands may carry the same label.
SLOTS = ("hand0", "hand1")
SLOT_COLORS = {"hand0": [80, 200, 255], "hand1": [255, 160, 40]}
# ViDiHand2 paper palette: cool periwinkle-blue left hand, warm coral-peach right hand.
MESH_SLOT_COLORS = {"hand0": [107, 168, 245], "hand1": [240, 144, 114]}
HANDEDNESS_NOTE = (
    "model handedness label under a mirrored-input assumption; capture mirror unknown"
)
ALLOWED_ENTITIES = ("rgb", "model_relative_3d", "camera_3d", "notes")
APPLICATION_ID = "stateaction-clip-review"


def compute_vertex_normals(verts: Any, faces: Any) -> Any:
    """Area-weighted smooth per-vertex outward normals for a triangle mesh `[V, 3]`."""
    v = np.asarray(verts, dtype=np.float32)
    f = np.asarray(faces, dtype=np.int32)
    v0 = v[f[:, 0]]
    v1 = v[f[:, 1]]
    v2 = v[f[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)  # [F, 3], magnitude = 2 * area
    vn = np.zeros_like(v, dtype=np.float32)
    np.add.at(vn, f[:, 0], fn)
    np.add.at(vn, f[:, 1], fn)
    np.add.at(vn, f[:, 2], fn)
    norms = np.linalg.norm(vn, axis=-1, keepdims=True)
    return np.where(norms > 1e-8, vn / np.where(norms > 1e-8, norms, 1.0), 0.0).astype(
        np.float32
    )


def render_mesh_overlay_rgb(
    rgb: Any,
    meshes: list[tuple[Any, Any, list[int]]],
    K: Any,
    *,
    alpha: float = 0.82,
) -> Any:
    """Alpha-blend Blinn-Phong shaded camera-frame 3D hand meshes over an RGB uint8 frame.

    Uses painter's-algorithm depth sorting + back-face culling over `PIL.ImageDraw` so it runs
    identically on CPU and GPU workers with zero OpenGL/EGL dependencies.
    """
    if not meshes:
        return rgb
    from PIL import Image, ImageDraw

    h, w = int(rgb.shape[0]), int(rgb.shape[1])
    k = np.asarray(K, dtype=np.float64)
    fx, fy, cx, cy = float(k[0, 0]), float(k[1, 1]), float(k[0, 2]), float(k[1, 2])
    key_light = np.array([-0.35, -0.55, -0.76], dtype=np.float64)
    key_light /= np.linalg.norm(key_light)
    rim_light = np.array([0.45, -0.25, 0.86], dtype=np.float64)
    rim_light /= np.linalg.norm(rim_light)
    view_dir = np.array([0.0, 0.0, -1.0], dtype=np.float64)
    half_vec = key_light + view_dir
    half_vec /= np.linalg.norm(half_vec)
    alpha_u8 = int(np.clip(round(alpha * 255.0), 0, 255))

    tris: list[tuple[float, tuple[float, ...], tuple[int, int, int, int]]] = []
    for verts, faces, base_rgb in meshes:
        v = np.asarray(verts, dtype=np.float64)
        f = np.asarray(faces, dtype=np.int32)
        if v.ndim != 2 or v.shape[1] != 3 or f.ndim != 2 or f.shape[1] != 3:
            continue
        v0 = v[f[:, 0]]
        v1 = v[f[:, 1]]
        v2 = v[f[:, 2]]
        z_ok = (v0[:, 2] > 1e-4) & (v1[:, 2] > 1e-4) & (v2[:, 2] > 1e-4)
        fin = (
            np.isfinite(v0).all(axis=1)
            & np.isfinite(v1).all(axis=1)
            & np.isfinite(v2).all(axis=1)
        )
        keep = z_ok & fin
        if not keep.any():
            continue
        v0, v1, v2 = v0[keep], v1[keep], v2[keep]
        fn = np.cross(v1 - v0, v2 - v0)
        fn_len = np.linalg.norm(fn, axis=1, keepdims=True)
        valid_n = fn_len[:, 0] > 1e-10
        if not valid_n.any():
            continue
        v0, v1, v2, fn, fn_len = (
            v0[valid_n],
            v1[valid_n],
            v2[valid_n],
            fn[valid_n],
            fn_len[valid_n],
        )
        n_unit = fn / fn_len
        # Back-face cull in RDF camera space (camera at origin looking along +Z):
        # front-facing triangles have n . (-centroid) > 0, i.e. n . centroid < 0.
        centroid = (v0 + v1 + v2) / 3.0
        front = np.einsum("ij,ij->i", n_unit, centroid) < 0.0
        if not front.any():
            continue
        v0, v1, v2, n_unit, centroid = (
            v0[front],
            v1[front],
            v2[front],
            n_unit[front],
            centroid[front],
        )
        # Project to pixel coordinates
        u0 = fx * (v0[:, 0] / v0[:, 2]) + cx
        y0 = fy * (v0[:, 1] / v0[:, 2]) + cy
        u1 = fx * (v1[:, 0] / v1[:, 2]) + cx
        y1 = fy * (v1[:, 1] / v1[:, 2]) + cy
        u2 = fx * (v2[:, 0] / v2[:, 2]) + cx
        y2 = fy * (v2[:, 1] / v2[:, 2]) + cy

        # Blinn-Phong shading
        diff = np.clip(n_unit @ key_light, 0.0, 1.0)
        rim = np.clip(n_unit @ rim_light, 0.0, 1.0) * 0.22
        spec = (np.clip(n_unit @ half_vec, 0.0, 1.0) ** 24.0) * 0.28
        shade = 0.26 + 0.68 * diff + rim
        base: Any = np.asarray(base_rgb, dtype=np.float64)
        rgb_lit = np.clip(
            shade[:, None] * base[None, :] + spec[:, None] * 255.0, 0.0, 255.0
        ).astype(np.uint8)
        depths = centroid[:, 2]
        for idx in range(len(depths)):
            if (
                max(u0[idx], u1[idx], u2[idx]) < 0
                or min(u0[idx], u1[idx], u2[idx]) > w
                or max(y0[idx], y1[idx], y2[idx]) < 0
                or min(y0[idx], y1[idx], y2[idx]) > h
            ):
                continue
            r, g, b = int(rgb_lit[idx, 0]), int(rgb_lit[idx, 1]), int(rgb_lit[idx, 2])
            tris.append(
                (
                    float(depths[idx]),
                    (
                        float(u0[idx]),
                        float(y0[idx]),
                        float(u1[idx]),
                        float(y1[idx]),
                        float(u2[idx]),
                        float(y2[idx]),
                    ),
                    (r, g, b, alpha_u8),
                )
            )
    if not tris:
        return rgb
    tris.sort(key=lambda item: item[0], reverse=True)
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")
    for _, poly, rgba in tris:
        draw.polygon(poly, fill=rgba)
    base_img = Image.fromarray(np.ascontiguousarray(rgb), mode="RGB").convert("RGBA")
    blended = Image.alpha_composite(base_img, overlay).convert("RGB")
    return np.asarray(blended, dtype=np.uint8)


def proxy_shape(width: int, height: int, limits: ExportLimits) -> tuple[int, int, bool]:
    """(proxy_w, proxy_h, reencode). Portrait rasters use the swapped bound."""
    mw, mh = limits.proxy_max_width, limits.proxy_max_height
    if height > width:
        mw, mh = mh, mw
    scale = min(1.0, mw / width, mh / height)
    pw, ph = int(width * scale) & ~1, int(height * scale) & ~1  # even for yuv420p
    return max(pw, 2), max(ph, 2), True


class ProxyEncoder:
    """Bounded libx264 proxy encoder fed with the already-decoded RGB frame (no second decode)."""

    def __init__(self, width: int, height: int, limits: ExportLimits):
        import av

        self._av = av
        self.width, self.height, self.limits = width, height, limits
        ctx = av.CodecContext.create("libx264", "w")
        ctx.width, ctx.height = width, height
        ctx.pix_fmt = "yuv420p"
        ctx.time_base = TIME_BASE
        # Rate control needs an explicit nominal frame rate. A microsecond
        # time base alone makes libx264 assume 1,000,000 fps and quantize the
        # proxy to near-flat grey. This does not resample or change source PTS.
        ctx.framerate = Fraction(limits.proxy_nominal_fps, 1)
        ctx.bit_rate = limits.proxy_bitrate_bps
        ctx.thread_count = 1
        ctx.options = {
            "preset": "veryfast",
            "tune": "zerolatency",
            "bf": "0",
            "x264-params": (
                f"keyint={limits.proxy_keyint}:min-keyint={limits.proxy_keyint}"
                ":scenecut=0:repeat-headers=1:annexb=1"
            ),
        }
        ctx.open()
        self._ctx = ctx
        self.frames_in = 0
        self.packets_out = 0

    def encode(self, rgb: Any, clip_pts: int) -> list[tuple[bytes, bool, int]]:
        av = self._av
        frame = libav_retry.reformat(
            av.VideoFrame.from_ndarray(rgb, format="rgb24"),
            "proxy yuv420p conversion",
            width=self.width,
            height=self.height,
            format="yuv420p",
        )
        frame.pts = clip_pts
        frame.time_base = TIME_BASE
        self.frames_in += 1
        out = self._collect(self._ctx.encode(frame))
        require(
            self.frames_in - self.packets_out <= self.limits.max_encoder_pending,
            "E_ENCODER_BACKLOG",
            self.frames_in - self.packets_out,
        )
        return out

    def flush(self) -> list[tuple[bytes, bool, int]]:
        out = self._collect(self._ctx.encode(None))
        require(self.frames_in == self.packets_out, "E_ENCODER_LOST_FRAMES")
        return out

    def _collect(self, packets: Any) -> list[tuple[bytes, bool, int]]:
        out = []
        for p in packets:
            require(p.pts is not None, "E_ENCODER_PTS_MISSING")
            out.append((bytes(p), bool(p.is_keyframe), int(p.pts)))
            self.packets_out += 1
        return out


class RrdWriter:
    _mesh_blueprint_sent: bool = False

    def __init__(
        self,
        path: Path,
        clip_id: str,
        raster: tuple[int, int],
        limits: ExportLimits,
        extra_note: str | None = None,
    ):
        import rerun as rr
        import rerun.blueprint as rrb

        self._rr = rr
        self._rrb = rrb
        self.path, self.limits = path, limits
        self._mesh_blueprint_sent = False
        w, h = raster
        self.pw, self.ph, _ = proxy_shape(w, h, limits)
        self.sx, self.sy = self.pw / w, self.ph / h
        self.encoder = ProxyEncoder(self.pw, self.ph, limits)
        self._source_frames: dict[int, int] = {}
        # The SDK retains orphaned streams and their native threads after
        # disconnect. Collect them before opening another stream without
        # creating a global recording.
        rr.init(APPLICATION_ID, init_logging=False)
        self.rec = rr.RecordingStream(APPLICATION_ID, recording_id=clip_id)
        self.rec.save(str(path))
        self.samples = 0
        self.rec.log("rgb", rr.VideoStream(codec=rr.VideoCodec.H264), static=True)
        note = (
            "Model-relative 3D: MediaPipe hand-centred estimate in model-estimated metres. Not camera or "
            "world coordinates; metric accuracy, depth and occlusion are not validated. Overlays are image "
            "pixels of the decoded RGB frame. Time is clip-relative (clip_pts = source_pts - first source "
            "pts)."
        )
        note += (
            f" Preview re-encoded from decoded pixels at {self.pw}x{self.ph}."
            f" Source MP4 raster is {w}x{h} with overlay scale {self.sx:g} by {self.sy:g}."
        )
        if extra_note:
            note += " " + extra_note
        self.rec.log("notes/model_relative_3d", rr.TextDocument(note), static=True)
        self._send_blueprint(
            rrb.Horizontal(
                rrb.Spatial2DView(origin="rgb", name="RGB + detected hands (image px)"),
                rrb.Vertical(
                    rrb.Spatial3DView(
                        origin="model_relative_3d/hand0",
                        name="Hand slot 0: model-relative 3D estimate",
                    ),
                    rrb.Spatial3DView(
                        origin="model_relative_3d/hand1",
                        name="Hand slot 1: model-relative 3D estimate",
                    ),
                    rrb.TextDocumentView(origin="notes", name="Notes"),
                ),
                column_shares=[3, 2],
            )
        )

    def _send_blueprint(self, layout: Any) -> None:
        # Keep the temporary blueprint stream available so we can disconnect
        # its memory sink. The pinned SDK's send_blueprint drops the Python
        # handle while the native memory sink still retains the stream.
        rr = self._rr
        blueprint = rr.RecordingStream._from_native(
            rr.bindings.new_blueprint(
                application_id=APPLICATION_ID,
                make_default=False,
                make_thread_default=False,
                default_enabled=True,
            )
        )
        try:
            blueprint.set_time("blueprint", sequence=0)
            layout.to_blueprint()._log_to_stream(blueprint)
            memory = blueprint.memory_recording()
            rr.bindings.send_blueprint(
                memory.storage, True, True, recording=self.rec.to_native()
            )
        finally:
            blueprint.disconnect()

    def add(
        self,
        rgb: Any,
        clip_pts: int,
        source_frame_id: int,
        obs: Any,
    ) -> None:
        rr, rec = self._rr, self.rec
        self._source_frames[clip_pts] = source_frame_id
        has_mesh = (
            getattr(obs, "mesh_vertices_m", None) is not None
            and getattr(obs, "mesh_faces", None) is not None
            and getattr(obs, "camera_K", None) is not None
        )
        mesh_overlays: list[tuple[Any, Any, list[int]]] = []
        if has_mesh:
            if not self._mesh_blueprint_sent:
                self._mesh_blueprint_sent = True
                rrb = self._rrb
                rec.log("camera_3d", rr.ViewCoordinates.RDF, static=True)
                rec.log(
                    "notes/camera_3d",
                    rr.TextDocument(
                        "Camera-frame 3D MANO hand mesh from ViDiHand2 (metres, RDF camera frame). "
                        "Metric accuracy is not validated until certified."
                    ),
                    static=True,
                )
                self._send_blueprint(
                    rrb.Horizontal(
                        rrb.Spatial2DView(
                            origin="rgb", name="RGB + 3D hand mesh overlay"
                        ),
                        rrb.Vertical(
                            rrb.Spatial3DView(
                                origin="camera_3d",
                                name="3D hand mesh render (camera frame)",
                            ),
                            rrb.TextDocumentView(origin="notes", name="Notes"),
                            row_shares=[4, 1],
                        ),
                        column_shares=[3, 2],
                    )
                )
            for j, slot in enumerate(SLOTS[: obs.hand_present.shape[0]]):
                if not obs.hand_present[j]:
                    continue
                v_j = obs.mesh_vertices_m[j]
                if np.isfinite(v_j).all():
                    mesh_overlays.append(
                        (v_j, obs.mesh_faces[j], MESH_SLOT_COLORS[slot])
                    )

        rgb_for_proxy = (
            render_mesh_overlay_rgb(rgb, mesh_overlays, obs.camera_K)
            if mesh_overlays
            else rgb
        )
        self._write_samples(self.encoder.encode(rgb_for_proxy, clip_pts))
        self._set_frame_time(clip_pts, source_frame_id)
        # Clear both slots every frame so a missing hand never persists.
        for slot in SLOTS:
            rec.log(f"rgb/hands/{slot}", rr.Clear(recursive=True))
            rec.log(f"model_relative_3d/{slot}", rr.Clear(recursive=True))
            if has_mesh:
                rec.log(f"camera_3d/hands/{slot}", rr.Clear(recursive=True))
        if has_mesh:
            k_proxy = np.asarray(obs.camera_K, dtype=np.float32).copy()
            k_proxy[0, :] *= self.sx
            k_proxy[1, :] *= self.sy
            rec.log(
                "camera_3d/camera",
                rr.Pinhole(
                    image_from_camera=k_proxy,
                    resolution=[self.pw, self.ph],
                    image_plane_distance=0.15,
                ),
            )
        labels = []
        for j, slot in enumerate(SLOTS[: obs.hand_present.shape[0]]):
            if not obs.hand_present[j]:
                continue
            labels.append(
                f"{slot}: {obs.handedness_label[j]} (score {float(obs.handedness_score[j]):.2f}); "
                + HANDEDNESS_NOTE
            )
            if has_mesh:
                v_j = obs.mesh_vertices_m[j]
                if np.isfinite(v_j).all():
                    f_j = obs.mesh_faces[j]
                    normals = compute_vertex_normals(v_j, f_j)
                    mc = MESH_SLOT_COLORS[slot]
                    rec.log(
                        f"camera_3d/hands/{slot}/mesh",
                        rr.Mesh3D(
                            vertex_positions=v_j,
                            triangle_indices=f_j,
                            vertex_normals=normals,
                            albedo_factor=[mc[0], mc[1], mc[2], 255],
                        ),
                    )
            if not obs.landmark_mask[j].any():
                continue
            color = SLOT_COLORS[slot]
            ok = obs.landmark_mask[j]
            px = obs.image_landmarks_px[j] * np.array(
                [self.sx, self.sy], dtype=np.float32
            )
            local = obs.model_relative_landmarks_m[j]
            edges = [(a, b) for a, b in HAND_EDGES if ok[a] and ok[b]]
            if not has_mesh:
                rec.log(
                    f"rgb/hands/{slot}/joints",
                    rr.Points2D(px[ok], radii=max(2.0, self.pw / 320), colors=color),
                )
                rec.log(
                    f"model_relative_3d/{slot}/joints",
                    rr.Points3D(local[ok], radii=0.004, colors=color),
                )
                if edges:
                    rec.log(
                        f"rgb/hands/{slot}/bones",
                        rr.LineStrips2D([px[[a, b]] for a, b in edges], colors=color),
                    )
                    rec.log(
                        f"model_relative_3d/{slot}/bones",
                        rr.LineStrips3D(
                            [local[[a, b]] for a, b in edges], colors=color
                        ),
                    )
        if labels:
            rec.log("notes/handedness", rr.TextLog(" | ".join(labels)))

    def _set_frame_time(self, pts: int, source_frame_id: int) -> None:
        self.rec.set_time("clip_time", duration=np.timedelta64(pts * 1000, "ns"))
        self.rec.set_time("source_frame", sequence=source_frame_id)

    def _write_samples(self, packets: list[tuple[bytes, bool, int]]) -> None:
        for data, keyframe, pts in packets:
            source_frame_id = self._source_frames.pop(pts, None)
            if source_frame_id is None:
                raise ExportError("E_PROXY_PTS_MISMATCH", pts)
            self._set_frame_time(pts, source_frame_id)
            self._sample(data, keyframe)

    def _sample(self, data: bytes, keyframe: bool) -> None:
        self.rec.log(
            "rgb",
            self._rr.VideoStream.from_fields(sample=data, is_keyframe=keyframe),
        )
        self.samples += 1

    def partial_bytes(self) -> int:
        return os.stat(self.path).st_size if self.path.exists() else 0

    def close(self) -> dict[str, Any]:
        self._write_samples(self.encoder.flush())
        require(
            not self._source_frames and self.samples == self.encoder.frames_in,
            "E_PROXY_SAMPLE_COUNT",
            (self.samples, self.encoder.frames_in),
        )
        self.rec.flush()
        self.rec.disconnect()
        size = self.path.stat().st_size
        if size > self.limits.max_rrd_bytes:
            raise ExportError("E_RRD_LIMIT", size)
        return {
            "bytes": size,
            "samples": self.samples,
            "proxy_raster": [self.pw, self.ph],
            "reencoded": True,
            "overlay_scale": [self.sx, self.sy],
        }

    def abort(self) -> None:
        try:
            self.rec.disconnect()
        except Exception:  # best effort; the scratch file is deleted by the caller
            pass
