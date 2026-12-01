"""Pure chunk planning for one gap-free segment (SA-167). No model, no I/O: just index math."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Chunk:
    window_start: int  # index into the segment, inclusive
    window_end: int  # exclusive
    keep_start: int  # index into the segment (NOT relative to window)
    keep_end: int  # exclusive


def plan_chunks(n_frames: int, chunk_size: int, overlap: int) -> list[Chunk]:
    """`n_frames` total frames in one gap-free segment. `chunk_size=900`, `overlap=84` per the
    plan ("at least 84 frames of overlap each side; keep the centre"). Each `Chunk`'s window (the
    slice fed to the model) extends `overlap` frames into the previous/next chunk where available
    (clamped at segment boundaries — no overlap past index 0 or `n_frames`); its `keep` slice is
    the centre portion that becomes this chunk's contribution to the stitched output, i.e.
    consecutive chunks' `keep` ranges exactly tile [0, n_frames) with no gap and no overlap.

    For `n_frames <= chunk_size` this degenerates, with no special case needed, to a single
    `Chunk` whose window and keep both cover the whole segment (no overlap possible or needed —
    "a short or all-action recording is one clip" is the clip-pipeline's rule, not this one, but
    the same no-op-chunking principle applies at this layer too).
    """
    if chunk_size <= 0:
        raise ValueError(f"chunk_size must be positive, got {chunk_size}")
    if n_frames <= 0:
        return []
    num_chunks = -(-n_frames // chunk_size)  # ceil division
    chunks: list[Chunk] = []
    for i in range(num_chunks):
        keep_start = i * chunk_size
        keep_end = min(n_frames, keep_start + chunk_size)
        window_start = max(0, keep_start - overlap)
        window_end = min(n_frames, keep_end + overlap)
        chunks.append(Chunk(window_start, window_end, keep_start, keep_end))
    return chunks
