"""The orchestrator (SA-167): decoded, gap-free-after-resolution frames + per-frame K (or a
"no_calibration" flag) + a `HandModel` in, final per-source-frame-id, per-hand arrays out
(plan criterion 1: "writes one row per source frame and hand, with unchanged source frame ID and
native timestamp"). Pure orchestration, no I/O.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from .chunking import plan_chunks
from .gaps import resolve_gaps
from .geometry import (
    model_canvas,
    rotate_distortion,
    rotate_frame_and_K,
    rotate_joints3d_back,
    undistort_and_rescale,
    upright_rotation,
)
from .model_iface import ChunkFailure, HandModel, RotationFitter
from .status import HandStatus, derive_status, is_status


@dataclass(frozen=True)
class RunConfig:
    presence_threshold: float
    chunk_size: int
    overlap: int
    max_repeat_gap: int
    resize: int | None
    mode: str  # "autoregressive" (the plan's fixed choice; kept configurable, never hardcoded
    # into the logic below — there is only one mode implemented in this ticket)
    decode: str  # "clip"


@dataclass
class RunResult:
    frame_ids: list[int]  # echoed, unchanged
    timestamps_ns: list[int]  # echoed, unchanged
    status: Any  # dtype=object, HandStatus values, shape [N, 2]
    joints3d: Any  # float32[N, 2, 21, 3]
    presence: Any  # float32[N, 2]
    segment_boundaries: list[
        tuple[int, int]
    ]  # (start_index, end_index), frame_ids index space
    repeated_frame_ids: list[
        int
    ]  # synthetic ids inserted to bridge small gaps; never real ids
    flagged_neighbor_ids: set[
        int
    ]  # real ids immediately after a bridged gap (suspect output)
    chunk_failure_count: int
    # None only for a model that is not a RotationFitter (e.g. FakeHandModel, by omission):
    # populated below whenever `model` implements `fit_rotation`.
    wrist_rotation: Any | None = None  # float32[N, 2, 3, 3] when populated
    wrist_rotation_residual: Any | None = None  # float32[N, 2] when populated
    # One [2, 10] MANO shape (betas) per model CHUNK (plan criterion 3: "hand shape per chunk"
    # literally — not per gap-free segment, which can be much longer than one model chunk and
    # would make the rotation fit itself unbounded; see `chunking.plan_chunks`). `None` for the
    # same reason as the two fields above.
    hand_shape_per_chunk: list[Any] | None = None
    verts3d: Any | None = None  # optional float32[N, 2, V, 3] MANO mesh vertices
    faces: Any | None = None  # optional uint16[2, F, 3] MANO mesh faces


class _CanvasMemo:
    """Computed once, from the first real frame seen in the whole run, and reused after that so
    every `HandModel.predict` call gets the same (width, height) canvas."""

    def __init__(self, resize: int | None) -> None:
        self._resize = resize
        self.value: tuple[int, int] | None = None

    def get(self, frame: Any) -> tuple[int, int]:
        if self.value is None:
            h, w = frame.shape[:2]
            self.value = model_canvas(w, h, self._resize)
        return self.value


class _SegmentFrameSource:
    """Lazily turns one gap-free segment's `filled_ids` (real ids plus bridged-gap repeats) into
    model-ready `(frame, K)` pairs, pulling real frames one at a time from a forward-only
    iterator shared across the whole run.

    Holds at most one chunk window's worth of processed frames at a time — `evict_before` is
    called with the next chunk's `window_start` before that chunk is materialized, so the buffer
    never grows past `chunk_size + 2 * overlap` entries regardless of segment length. This bound
    (not the Python object being a generator per se) is what keeps `run()`'s memory use
    independent of total frame count; see tests/test_two_hour_memory.py.
    """

    def __init__(
        self,
        *,
        frame_iter: Iterator[Any],
        repeated_mask: list[bool],
        real_global_indices: Sequence[
            int
        ],  # index into K / gravity, per real filled_ids slot
        K: Any,
        dist: Any | None,
        gravity: Any | None,
        canvas_memo: _CanvasMemo,
    ) -> None:
        self._frame_iter = frame_iter
        self._repeated_mask = repeated_mask
        self._real_global_indices = real_global_indices
        self._K = K
        self._dist = dist
        self._gravity = gravity
        self._canvas_memo = canvas_memo
        self._buffer: dict[int, tuple[Any, Any, int]] = {}
        self._next_pos = 0
        self._next_real = 0
        self._last_real: tuple[Any, Any, int] | None = None

    def _process_one(self, raw_frame: Any, global_index: int) -> tuple[Any, Any, int]:
        frame_k = self._K[global_index]
        degrees = 0
        if self._gravity is not None:
            degrees = upright_rotation(self._gravity[global_index])
        frame, k = rotate_frame_and_K(raw_frame, frame_k, degrees)
        canvas = self._canvas_memo.get(frame)
        # dist, not just K, must rotate with the frame: its tangential terms (p1, p2) live in
        # the same pixel-axis convention as K's cx/cy, fx/fy, which rotate_frame_and_K already
        # remapped above — passing the un-rotated dist to undistort_and_rescale here would
        # undistort the rotated image against the wrong rays whenever dist has nonzero
        # tangential terms (see geometry.rotate_distortion's docstring).
        dist = None if self._dist is None else rotate_distortion(self._dist, degrees)
        frame, k = undistort_and_rescale(frame, k, dist, canvas)
        return frame, k, degrees

    def _materialize_up_to(self, end_pos: int) -> None:
        while self._next_pos < end_pos:
            if self._repeated_mask[self._next_pos]:
                assert self._last_real is not None, (
                    "repeat before any real frame in segment"
                )
                processed = self._last_real
            else:
                raw_frame = next(self._frame_iter)
                global_index = self._real_global_indices[self._next_real]
                self._next_real += 1
                processed = self._process_one(raw_frame, global_index)
                self._last_real = processed
            self._buffer[self._next_pos] = processed
            self._next_pos += 1

    def window(self, start: int, end: int) -> tuple[Any, Any, Any]:
        self._materialize_up_to(end)
        frames = np.stack([self._buffer[p][0] for p in range(start, end)], axis=0)
        ks = np.stack([self._buffer[p][1] for p in range(start, end)], axis=0)
        degrees = np.asarray([self._buffer[p][2] for p in range(start, end)])
        return frames, ks, degrees

    def evict_before(self, pos: int) -> None:
        for p in [p for p in self._buffer if p < pos]:
            del self._buffer[p]


def _segment_fps(
    frame_ids: Sequence[int],
    timestamps_ns: Sequence[int],
    start_index: int,
    end_index: int,
) -> float:
    """fps for `HandModel.predict`, derived from the segment's real native timestamps AND
    source-id spacing (median per-native-slot duration), not timestamps alone. The plan does
    not say how `run()` should derive fps, so this is a judgment call, but it must account for
    bridged gaps: real ids [0, 2, 4, 6] at 30 fps have ~66.7 ms timestamp deltas (id step 2), yet
    `gaps.resolve_gaps` fills 7 slots (with repeats) representing a 30 fps timeline — dividing
    each timestamp delta by its own id delta (not just taking the raw timestamp delta) recovers
    the correct ~33.3 ms-per-slot / 30 fps, matching what the model actually receives. 30.0 is
    an arbitrary fallback for a segment with fewer than 2 real frames, or where every id delta
    is non-positive (fps is undefined from timestamps alone in that case)."""
    ids = np.asarray(frame_ids[start_index:end_index], dtype=np.float64)
    ts = np.asarray(timestamps_ns[start_index:end_index], dtype=np.float64)
    if len(ts) < 2:
        return 30.0
    id_diffs = np.diff(ids)
    ts_diffs = np.diff(ts)
    valid = id_diffs > 0
    if not valid.any():
        return 30.0
    slot_durations_ns = ts_diffs[valid] / id_diffs[valid]
    median_slot_ns = float(np.median(slot_durations_ns))
    if median_slot_ns <= 0:
        return 30.0
    return 1e9 / median_slot_ns


def run(
    frame_ids: Sequence[int],
    timestamps_ns: Sequence[int],
    # Decoded RGB, same length/order as frame_ids. Typed `Iterable`, not `Sequence` as the plan
    # literally wrote it: a `Sequence` requires random access (`__len__`/`__getitem__`), which
    # conflicts with tests/test_two_hour_memory.py's requirement that `frames` be driveable as a
    # one-shot generator so nothing but run()'s own bookkeeping can retain memory. This is a
    # judgment call — the two requirements cannot both hold under `Sequence`.
    frames: Iterable[Any],
    K: Any | None,  # float32[N, 3, 3] or None (no_calibration for ALL frames)
    dist: Any | None,  # float32[>=4], one distortion model for the whole run, or None
    gravity: Any | None,  # float32[N, 3] or None (skip upright-rotation if None)
    model: HandModel,
    config: RunConfig,
) -> RunResult:
    """Pure orchestration, no I/O. Steps, in order:

    1. If K is None: every frame/hand gets NO_CALIBRATION status, NaN pose, skip model entirely
       (plan criterion: "Calibration source none yields no_calibration; never guess a field of
       view").
    2. `gaps.resolve_gaps(frame_ids, config.max_repeat_gap)` -> segments.
    3. Per segment: geometry (upright rotation if gravity given, undistort_and_rescale to
       `model_canvas(...)`), `chunking.plan_chunks(len(segment), config.chunk_size,
       config.overlap)`.
    4. Per chunk: call `model.predict(window_frames, window_K, fps)` inside try/except
       ChunkFailure -> on failure, that chunk's `keep` range gets NOT_RUN for every hand (plan:
       "A failed chunk never becomes empty success"). On success, slice the HandPrediction's
       joints3d/presence down to the `keep` range (dropping the overlap) before merging into the
       segment's output.
    5. `status.derive_status(...)` per hand per frame using `has_calibration` (all True within a
       segment that reached step 2, all False for the K-is-None early-out).
    6. NaN out joints3d (and leave presence exactly as the model reported it, even for non-OK
       rows — presence is only ever NaN for NOT_RUN/NO_CALIBRATION, where there never was a
       presence value at all) wherever status != OK.
    7. Reassemble in original frame_ids order (segments partition frame_ids by index, in
       increasing order, so concatenating segment outputs in segment order already yields
       original order).

    Returns a `RunResult`.
    """
    n = len(frame_ids)
    frame_ids_list = list(frame_ids)
    timestamps_list = list(timestamps_ns)

    if n == 0:
        return RunResult(
            frame_ids=frame_ids_list,
            timestamps_ns=timestamps_list,
            status=np.empty((0, 2), dtype=object),
            joints3d=np.zeros((0, 2, 21, 3), dtype=np.float32),
            presence=np.zeros((0, 2), dtype=np.float32),
            segment_boundaries=[],
            repeated_frame_ids=[],
            flagged_neighbor_ids=set(),
            chunk_failure_count=0,
        )

    if K is None:
        status = derive_status(
            np.full((n, 2), np.nan, dtype=np.float32),
            np.full((n, 2, 21, 3), np.nan, dtype=np.float32),
            config.presence_threshold,
            np.zeros((n,), dtype=bool),
        )
        return RunResult(
            frame_ids=frame_ids_list,
            timestamps_ns=timestamps_list,
            status=status,
            joints3d=np.full((n, 2, 21, 3), np.nan, dtype=np.float32),
            presence=np.full((n, 2), np.nan, dtype=np.float32),
            segment_boundaries=[(0, n)],
            repeated_frame_ids=[],
            flagged_neighbor_ids=set(),
            chunk_failure_count=0,
        )

    segments = resolve_gaps(frame_ids_list, config.max_repeat_gap)
    frame_iter = iter(frames)
    canvas_memo = _CanvasMemo(config.resize)

    is_rotation_fitter = isinstance(model, RotationFitter)
    out_status: list[Any] = []
    out_joints3d: list[Any] = []
    out_presence: list[Any] = []
    out_wrist_rotation: list[Any] = []
    out_wrist_rotation_residual: list[Any] = []
    out_verts3d: list[Any] = []
    mesh_faces: Any | None = None
    hand_shape_per_chunk: list[Any] = []
    segment_boundaries: list[tuple[int, int]] = []
    repeated_frame_ids: list[int] = []
    flagged_neighbor_ids: set[int] = set()
    chunk_failure_count = 0

    for seg in segments:
        segment_boundaries.append((seg.start_index, seg.end_index))
        flagged_neighbor_ids |= seg.flagged_neighbor_ids
        repeated_frame_ids.extend(
            fid for fid, repeated in zip(seg.filled_ids, seg.repeated_mask) if repeated
        )

        source = _SegmentFrameSource(
            frame_iter=frame_iter,
            repeated_mask=seg.repeated_mask,
            real_global_indices=range(seg.start_index, seg.end_index),
            K=K,
            dist=dist,
            gravity=gravity,
            canvas_memo=canvas_memo,
        )
        seg_len = len(seg.filled_ids)
        joints3d_seg = np.full((seg_len, 2, 21, 3), np.nan, dtype=np.float32)
        presence_seg = np.full((seg_len, 2), np.nan, dtype=np.float32)
        status_seg = np.empty((seg_len, 2), dtype=object)
        wrist_rotation_seg = np.full((seg_len, 2, 3, 3), np.nan, dtype=np.float32)
        wrist_rotation_residual_seg = np.full((seg_len, 2), np.nan, dtype=np.float32)
        verts3d_seg: Any | None = None
        fps = _segment_fps(
            frame_ids_list, timestamps_list, seg.start_index, seg.end_index
        )
        has_calibration_chunk = None  # lazily sized to each chunk's keep length

        for chunk in plan_chunks(seg_len, config.chunk_size, config.overlap):
            source.evict_before(chunk.window_start)
            window_frames, window_K, window_degrees = source.window(
                chunk.window_start, chunk.window_end
            )
            lo = chunk.keep_start - chunk.window_start
            hi = chunk.keep_end - chunk.window_start
            try:
                pred = model.predict(window_frames, window_K, fps)
            except ChunkFailure:
                chunk_failure_count += 1
                # Leave joints3d_seg/presence_seg as NaN for this keep range: a failed chunk
                # must map to NOT_RUN, never to an empty/zero success.
            else:
                # The model's output is expressed in the ROTATED camera frame fed to it
                # (whatever `upright_rotation` picked per frame) — map each frame's joints back
                # to the real, un-rotated source camera frame before this chunk's contribution
                # is stitched into the segment, or every rotated frame's pose would silently be
                # wrong in a fixed, model-input-frame-dependent way (plan criterion 3).
                joints3d_seg[chunk.keep_start : chunk.keep_end] = rotate_joints3d_back(
                    pred.joints3d[lo:hi], window_degrees[lo:hi]
                )
                presence_seg[chunk.keep_start : chunk.keep_end] = pred.presence[lo:hi]

            keep_len = chunk.keep_end - chunk.keep_start
            if has_calibration_chunk is None or len(has_calibration_chunk) != keep_len:
                has_calibration_chunk = np.ones((keep_len,), dtype=bool)
            joints3d_chunk = joints3d_seg[chunk.keep_start : chunk.keep_end]
            presence_chunk = presence_seg[chunk.keep_start : chunk.keep_end]
            status_chunk = derive_status(
                presence_chunk,
                joints3d_chunk,
                config.presence_threshold,
                has_calibration_chunk,
            )
            ok_mask_chunk = is_status(status_chunk, HandStatus.OK)
            joints3d_chunk[~ok_mask_chunk] = np.nan
            status_seg[chunk.keep_start : chunk.keep_end] = status_chunk

            if isinstance(model, RotationFitter):
                # Bounded to this model chunk (at most chunk_size + 2*overlap rows), never the
                # whole segment: the real adapter's MANO fit allocates full-length intermediates
                # for whatever it is given (`FIT_CHUNK` only bounds its OWN internal solver
                # batching, not those intermediates), so fitting a whole multi-hour segment at
                # once would defeat criterion 5's memory bound. One hand_shape per chunk (plan
                # criterion 3: "hand shape per chunk", literally), not per segment. Called
                # whether this chunk succeeded or failed — an all-invalid `ok_mask_chunk` is a
                # normal input the fit should handle (NaN output), not a case to special-case
                # around.
                fit = model.fit_rotation(joints3d_chunk, ok_mask_chunk)
                wrist_rotation_seg[chunk.keep_start : chunk.keep_end] = (
                    fit.global_orient
                )
                wrist_rotation_residual_seg[chunk.keep_start : chunk.keep_end] = (
                    fit.residual
                )
                hand_shape_per_chunk.append(fit.hand_shape)
                if fit.verts3d is not None:
                    v_arr = np.asarray(fit.verts3d, dtype=np.float32)
                    if verts3d_seg is None:
                        verts3d_seg = np.full(
                            (seg_len, 2, v_arr.shape[2], 3), np.nan, dtype=np.float32
                        )
                    verts3d_seg[chunk.keep_start : chunk.keep_end] = v_arr
                    if fit.faces is not None and mesh_faces is None:
                        mesh_faces = np.asarray(fit.faces, dtype=np.uint16)

        real_positions = [
            i for i, repeated in enumerate(seg.repeated_mask) if not repeated
        ]
        out_status.append(status_seg[real_positions])
        out_joints3d.append(joints3d_seg[real_positions])
        out_presence.append(presence_seg[real_positions])
        if is_rotation_fitter:
            out_wrist_rotation.append(wrist_rotation_seg[real_positions])
            out_wrist_rotation_residual.append(
                wrist_rotation_residual_seg[real_positions]
            )
            if verts3d_seg is not None:
                out_verts3d.append(verts3d_seg[real_positions])

    return RunResult(
        frame_ids=frame_ids_list,
        timestamps_ns=timestamps_list,
        status=np.concatenate(out_status, axis=0),
        joints3d=np.concatenate(out_joints3d, axis=0),
        presence=np.concatenate(out_presence, axis=0),
        segment_boundaries=segment_boundaries,
        repeated_frame_ids=repeated_frame_ids,
        flagged_neighbor_ids=flagged_neighbor_ids,
        chunk_failure_count=chunk_failure_count,
        wrist_rotation=np.concatenate(out_wrist_rotation, axis=0)
        if is_rotation_fitter
        else None,
        wrist_rotation_residual=np.concatenate(out_wrist_rotation_residual, axis=0)
        if is_rotation_fitter
        else None,
        hand_shape_per_chunk=hand_shape_per_chunk if is_rotation_fitter else None,
        verts3d=np.concatenate(out_verts3d, axis=0)
        if len(out_verts3d) == len(out_status) and out_verts3d
        else None,
        faces=mesh_faces
        if len(out_verts3d) == len(out_status) and out_verts3d
        else None,
    )
