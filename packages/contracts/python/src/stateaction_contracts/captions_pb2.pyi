from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

from . import segments_pb2 as _segments_pb2

DESCRIPTOR: _descriptor.FileDescriptor

class CaptionDerived(_message.Message):
    __slots__ = ("rule", "short_label", "hand", "steps")
    RULE_FIELD_NUMBER: _ClassVar[int]
    SHORT_LABEL_FIELD_NUMBER: _ClassVar[int]
    HAND_FIELD_NUMBER: _ClassVar[int]
    STEPS_FIELD_NUMBER: _ClassVar[int]
    rule: str
    short_label: str
    hand: str
    steps: _containers.RepeatedScalarFieldContainer[str]
    def __init__(
        self,
        rule: _Optional[str] = ...,
        short_label: _Optional[str] = ...,
        hand: _Optional[str] = ...,
        steps: _Optional[_Iterable[str]] = ...,
    ) -> None: ...

class CompleteCaption(_message.Message):
    __slots__ = ("text", "lang", "derived")
    TEXT_FIELD_NUMBER: _ClassVar[int]
    LANG_FIELD_NUMBER: _ClassVar[int]
    DERIVED_FIELD_NUMBER: _ClassVar[int]
    text: str
    lang: str
    derived: CaptionDerived
    def __init__(
        self,
        text: _Optional[str] = ...,
        lang: _Optional[str] = ...,
        derived: _Optional[_Union[CaptionDerived, _Mapping]] = ...,
    ) -> None: ...

class MissingCaption(_message.Message):
    __slots__ = ("error_code",)
    ERROR_CODE_FIELD_NUMBER: _ClassVar[int]
    error_code: str
    def __init__(self, error_code: _Optional[str] = ...) -> None: ...

class CaptionRow(_message.Message):
    __slots__ = ("segment_id", "complete", "failed", "not_captioned")
    SEGMENT_ID_FIELD_NUMBER: _ClassVar[int]
    COMPLETE_FIELD_NUMBER: _ClassVar[int]
    FAILED_FIELD_NUMBER: _ClassVar[int]
    NOT_CAPTIONED_FIELD_NUMBER: _ClassVar[int]
    segment_id: str
    complete: CompleteCaption
    failed: MissingCaption
    not_captioned: MissingCaption
    def __init__(
        self,
        segment_id: _Optional[str] = ...,
        complete: _Optional[_Union[CompleteCaption, _Mapping]] = ...,
        failed: _Optional[_Union[MissingCaption, _Mapping]] = ...,
        not_captioned: _Optional[_Union[MissingCaption, _Mapping]] = ...,
    ) -> None: ...

class CaptionsArtifact(_message.Message):
    __slots__ = (
        "kind",
        "job_id",
        "recording_id",
        "source_manifest_sha256",
        "segments_sha256",
        "producer",
        "rows",
        "imported",
    )
    KIND_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    SOURCE_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    SEGMENTS_SHA256_FIELD_NUMBER: _ClassVar[int]
    PRODUCER_FIELD_NUMBER: _ClassVar[int]
    ROWS_FIELD_NUMBER: _ClassVar[int]
    IMPORTED_FIELD_NUMBER: _ClassVar[int]
    kind: str
    job_id: str
    recording_id: str
    source_manifest_sha256: str
    segments_sha256: str
    producer: _segments_pb2.SegmentProducer
    rows: _containers.RepeatedCompositeFieldContainer[CaptionRow]
    imported: bool
    def __init__(
        self,
        kind: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        recording_id: _Optional[str] = ...,
        source_manifest_sha256: _Optional[str] = ...,
        segments_sha256: _Optional[str] = ...,
        producer: _Optional[_Union[_segments_pb2.SegmentProducer, _Mapping]] = ...,
        rows: _Optional[_Iterable[_Union[CaptionRow, _Mapping]]] = ...,
        imported: _Optional[bool] = ...,
    ) -> None: ...
