from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers
from google.protobuf.internal import enum_type_wrapper as _enum_type_wrapper

from . import segments_pb2 as _segments_pb2

DESCRIPTOR: _descriptor.FileDescriptor

class HandPresenceState(int, metaclass=_enum_type_wrapper.EnumTypeWrapper):
    __slots__ = ()
    HAND_PRESENCE_STATE_UNSPECIFIED: _ClassVar[HandPresenceState]
    HAND_PRESENCE_STATE_PRESENT: _ClassVar[HandPresenceState]
    HAND_PRESENCE_STATE_NO_HAND: _ClassVar[HandPresenceState]
    HAND_PRESENCE_STATE_FAILED: _ClassVar[HandPresenceState]

HAND_PRESENCE_STATE_UNSPECIFIED: HandPresenceState
HAND_PRESENCE_STATE_PRESENT: HandPresenceState
HAND_PRESENCE_STATE_NO_HAND: HandPresenceState
HAND_PRESENCE_STATE_FAILED: HandPresenceState

class HandPresenceSpan(_message.Message):
    __slots__ = ("start", "end", "frames", "state")
    START_FIELD_NUMBER: _ClassVar[int]
    END_FIELD_NUMBER: _ClassVar[int]
    FRAMES_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    start: _segments_pb2.SegmentFrameRef
    end: _segments_pb2.SegmentEndRef
    frames: int
    state: HandPresenceState
    def __init__(
        self,
        start: _Optional[_Union[_segments_pb2.SegmentFrameRef, _Mapping]] = ...,
        end: _Optional[_Union[_segments_pb2.SegmentEndRef, _Mapping]] = ...,
        frames: _Optional[int] = ...,
        state: _Optional[_Union[HandPresenceState, str]] = ...,
    ) -> None: ...

class HandPresenceLanes(_message.Message):
    __slots__ = ("left", "right")
    LEFT_FIELD_NUMBER: _ClassVar[int]
    RIGHT_FIELD_NUMBER: _ClassVar[int]
    left: _containers.RepeatedCompositeFieldContainer[HandPresenceSpan]
    right: _containers.RepeatedCompositeFieldContainer[HandPresenceSpan]
    def __init__(
        self,
        left: _Optional[_Iterable[_Union[HandPresenceSpan, _Mapping]]] = ...,
        right: _Optional[_Iterable[_Union[HandPresenceSpan, _Mapping]]] = ...,
    ) -> None: ...

class HandPresenceArtifact(_message.Message):
    __slots__ = (
        "kind",
        "job_id",
        "recording_id",
        "source_manifest_sha256",
        "clock_domain",
        "frame_count",
        "producer",
        "lanes",
        "imported",
    )
    KIND_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    SOURCE_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    CLOCK_DOMAIN_FIELD_NUMBER: _ClassVar[int]
    FRAME_COUNT_FIELD_NUMBER: _ClassVar[int]
    PRODUCER_FIELD_NUMBER: _ClassVar[int]
    LANES_FIELD_NUMBER: _ClassVar[int]
    IMPORTED_FIELD_NUMBER: _ClassVar[int]
    kind: str
    job_id: str
    recording_id: str
    source_manifest_sha256: str
    clock_domain: str
    frame_count: int
    producer: _segments_pb2.SegmentProducer
    lanes: HandPresenceLanes
    imported: bool
    def __init__(
        self,
        kind: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        recording_id: _Optional[str] = ...,
        source_manifest_sha256: _Optional[str] = ...,
        clock_domain: _Optional[str] = ...,
        frame_count: _Optional[int] = ...,
        producer: _Optional[_Union[_segments_pb2.SegmentProducer, _Mapping]] = ...,
        lanes: _Optional[_Union[HandPresenceLanes, _Mapping]] = ...,
        imported: _Optional[bool] = ...,
    ) -> None: ...
