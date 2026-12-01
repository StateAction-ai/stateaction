"""Pure frame-id gap analysis for the hand-metric runner (SA-167).

No model, no decoding — this module only looks at the sequence of source frame ids and decides
where a small gap should be bridged by repeating the previous decoded frame (the runner, not this
module, does the actual repeat) and where a gap is too large and must split the stream into a new
segment instead.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field


@dataclass(frozen=True)
class GapSegment:
    start_index: int  # index into the original frame_ids sequence
    end_index: int  # exclusive
    filled_ids: list[int]  # frame_ids union repeated ids, in order, for this segment
    repeated_mask: list[
        bool
    ]  # same length as filled_ids: True where the id was NOT in the
    # original frame_ids (i.e. a repeat), False for real frames
    flagged_neighbor_ids: set[int] = field(
        default_factory=set
    )  # real ids immediately after a
    # bridged gap, per the plan's "flag neighbours" instruction


def resolve_gaps(
    frame_ids: Sequence[int],  # strictly increasing, may have holes
    max_repeat_gap: int,  # a required, named parameter: no magic number hardcoded in here
) -> list[GapSegment]:
    """Split `frame_ids` into contiguous `GapSegment`s.

    Within a segment, any internal gap (`id[i+1] - id[i] > 1`) of size `<= max_repeat_gap` is
    bridged by repeating the previous DECODED frame as model input for the missing ids (this
    function only decides segment boundaries and which ids are "repeated-input" vs "real" — the
    runner does the actual repeat). The `max_repeat_gap` real ids immediately following a bridged
    gap are flagged as "neighbour of a repeat" (their model OUTPUT should be flagged suspect by
    the runner, not discarded; this function's contract stays pure id-sequence analysis, no model
    concepts). A gap of size `> max_repeat_gap` ends the segment (splits into a new one) instead.
    """
    n = len(frame_ids)
    if n == 0:
        return []
    segments: list[GapSegment] = []
    seg_start = 0
    gap_end_positions: list[int] = []
    filled_ids = [frame_ids[0]]
    repeated_mask = [False]
    for i in range(1, n):
        prev_id, cur_id = frame_ids[i - 1], frame_ids[i]
        if cur_id <= prev_id:
            raise ValueError(
                f"frame_ids must be strictly increasing, got {prev_id!r} then {cur_id!r}"
            )
        gap = cur_id - prev_id - 1
        if gap == 0:
            filled_ids.append(cur_id)
            repeated_mask.append(False)
        elif gap <= max_repeat_gap:
            for repeated_id in range(prev_id + 1, cur_id):
                filled_ids.append(repeated_id)
                repeated_mask.append(True)
            filled_ids.append(cur_id)
            repeated_mask.append(False)
            gap_end_positions.append(i)
        else:
            segments.append(
                GapSegment(
                    seg_start,
                    i,
                    filled_ids,
                    repeated_mask,
                    _flag_neighbors(frame_ids, i, gap_end_positions, max_repeat_gap),
                )
            )
            seg_start = i
            gap_end_positions = []
            filled_ids = [cur_id]
            repeated_mask = [False]
    segments.append(
        GapSegment(
            seg_start,
            n,
            filled_ids,
            repeated_mask,
            _flag_neighbors(frame_ids, n, gap_end_positions, max_repeat_gap),
        )
    )
    return segments


def _flag_neighbors(
    frame_ids: Sequence[int],
    seg_end: int,
    gap_end_positions: list[int],
    max_repeat_gap: int,
) -> set[int]:
    flagged: set[int] = set()
    for pos in gap_end_positions:
        end = min(pos + max_repeat_gap, seg_end)
        flagged.update(frame_ids[pos:end])
    return flagged


def resolve_gaps_always_split(frame_ids: Sequence[int]) -> list[GapSegment]:
    """The "split at every gap" policy to measure against `resolve_gaps`'s bridging rule — the
    plan's "measure this against splitting at every gap before fixing the rule" comparison.
    Exactly `resolve_gaps(frame_ids, max_repeat_gap=0)`: any gap greater than 0 forces a split
    and nothing is ever bridged. This function does not judge which policy is better; it exists
    so a test can diff the two policies' segment counts on a synthetic gappy sequence.
    """
    return resolve_gaps(frame_ids, 0)
