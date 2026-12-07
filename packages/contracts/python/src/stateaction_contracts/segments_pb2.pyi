from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

DESCRIPTOR: _descriptor.FileDescriptor

class SegmentFrameRef(_message.Message):
    __slots__ = ("source_frame_id", "timestamp_ns")
    SOURCE_FRAME_ID_FIELD_NUMBER: _ClassVar[int]
    TIMESTAMP_NS_FIELD_NUMBER: _ClassVar[int]
    source_frame_id: int
    timestamp_ns: int
    def __init__(
        self, source_frame_id: _Optional[int] = ..., timestamp_ns: _Optional[int] = ...
    ) -> None: ...

class SegmentEndRef(_message.Message):
    __slots__ = ("frame", "end_of_stream")
    FRAME_FIELD_NUMBER: _ClassVar[int]
    END_OF_STREAM_FIELD_NUMBER: _ClassVar[int]
    frame: SegmentFrameRef
    end_of_stream: bool
    def __init__(
        self,
        frame: _Optional[_Union[SegmentFrameRef, _Mapping]] = ...,
        end_of_stream: _Optional[bool] = ...,
    ) -> None: ...

class SegmentSpan(_message.Message):
    __slots__ = ("start", "end")
    START_FIELD_NUMBER: _ClassVar[int]
    END_FIELD_NUMBER: _ClassVar[int]
    start: SegmentFrameRef
    end: SegmentEndRef
    def __init__(
        self,
        start: _Optional[_Union[SegmentFrameRef, _Mapping]] = ...,
        end: _Optional[_Union[SegmentEndRef, _Mapping]] = ...,
    ) -> None: ...

class SegmentParameter(_message.Message):
    __slots__ = ("name", "text", "integer", "flag", "null_value")
    NAME_FIELD_NUMBER: _ClassVar[int]
    TEXT_FIELD_NUMBER: _ClassVar[int]
    INTEGER_FIELD_NUMBER: _ClassVar[int]
    FLAG_FIELD_NUMBER: _ClassVar[int]
    NULL_VALUE_FIELD_NUMBER: _ClassVar[int]
    name: str
    text: str
    integer: int
    flag: bool
    null_value: bool
    def __init__(
        self,
        name: _Optional[str] = ...,
        text: _Optional[str] = ...,
        integer: _Optional[int] = ...,
        flag: _Optional[bool] = ...,
        null_value: _Optional[bool] = ...,
    ) -> None: ...

class SegmentExtension(_message.Message):
    __slots__ = ("namespace", "parameters")
    NAMESPACE_FIELD_NUMBER: _ClassVar[int]
    PARAMETERS_FIELD_NUMBER: _ClassVar[int]
    namespace: str
    parameters: _containers.RepeatedCompositeFieldContainer[SegmentParameter]
    def __init__(
        self,
        namespace: _Optional[str] = ...,
        parameters: _Optional[_Iterable[_Union[SegmentParameter, _Mapping]]] = ...,
    ) -> None: ...

class SegmentQuantization(_message.Message):
    __slots__ = ("method", "checkpoint_manifest_sha256")
    METHOD_FIELD_NUMBER: _ClassVar[int]
    CHECKPOINT_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    method: str
    checkpoint_manifest_sha256: str
    def __init__(
        self,
        method: _Optional[str] = ...,
        checkpoint_manifest_sha256: _Optional[str] = ...,
    ) -> None: ...

class SegmentEngine(_message.Message):
    __slots__ = ("name", "version")
    NAME_FIELD_NUMBER: _ClassVar[int]
    VERSION_FIELD_NUMBER: _ClassVar[int]
    name: str
    version: str
    def __init__(
        self, name: _Optional[str] = ..., version: _Optional[str] = ...
    ) -> None: ...

class SegmentGpu(_message.Message):
    __slots__ = ("requested_type", "observed_type")
    REQUESTED_TYPE_FIELD_NUMBER: _ClassVar[int]
    OBSERVED_TYPE_FIELD_NUMBER: _ClassVar[int]
    requested_type: str
    observed_type: str
    def __init__(
        self, requested_type: _Optional[str] = ..., observed_type: _Optional[str] = ...
    ) -> None: ...

class SegmentProducer(_message.Message):
    __slots__ = (
        "stage",
        "module_id",
        "module_version",
        "model_name",
        "model_revision",
        "weights_sha256",
        "quant",
        "prompt_sha256",
        "params_sha256",
        "decoding_params",
        "engine",
        "gpu",
    )
    STAGE_FIELD_NUMBER: _ClassVar[int]
    MODULE_ID_FIELD_NUMBER: _ClassVar[int]
    MODULE_VERSION_FIELD_NUMBER: _ClassVar[int]
    MODEL_NAME_FIELD_NUMBER: _ClassVar[int]
    MODEL_REVISION_FIELD_NUMBER: _ClassVar[int]
    WEIGHTS_SHA256_FIELD_NUMBER: _ClassVar[int]
    QUANT_FIELD_NUMBER: _ClassVar[int]
    PROMPT_SHA256_FIELD_NUMBER: _ClassVar[int]
    PARAMS_SHA256_FIELD_NUMBER: _ClassVar[int]
    DECODING_PARAMS_FIELD_NUMBER: _ClassVar[int]
    ENGINE_FIELD_NUMBER: _ClassVar[int]
    GPU_FIELD_NUMBER: _ClassVar[int]
    stage: str
    module_id: str
    module_version: int
    model_name: str
    model_revision: str
    weights_sha256: str
    quant: SegmentQuantization
    prompt_sha256: str
    params_sha256: str
    decoding_params: _containers.RepeatedCompositeFieldContainer[SegmentParameter]
    engine: SegmentEngine
    gpu: SegmentGpu
    def __init__(
        self,
        stage: _Optional[str] = ...,
        module_id: _Optional[str] = ...,
        module_version: _Optional[int] = ...,
        model_name: _Optional[str] = ...,
        model_revision: _Optional[str] = ...,
        weights_sha256: _Optional[str] = ...,
        quant: _Optional[_Union[SegmentQuantization, _Mapping]] = ...,
        prompt_sha256: _Optional[str] = ...,
        params_sha256: _Optional[str] = ...,
        decoding_params: _Optional[_Iterable[_Union[SegmentParameter, _Mapping]]] = ...,
        engine: _Optional[_Union[SegmentEngine, _Mapping]] = ...,
        gpu: _Optional[_Union[SegmentGpu, _Mapping]] = ...,
    ) -> None: ...

class SegmentFailedWindow(_message.Message):
    __slots__ = ("window_index", "error_code", "core_start", "core_end")
    WINDOW_INDEX_FIELD_NUMBER: _ClassVar[int]
    ERROR_CODE_FIELD_NUMBER: _ClassVar[int]
    CORE_START_FIELD_NUMBER: _ClassVar[int]
    CORE_END_FIELD_NUMBER: _ClassVar[int]
    window_index: int
    error_code: str
    core_start: SegmentFrameRef
    core_end: SegmentEndRef
    def __init__(
        self,
        window_index: _Optional[int] = ...,
        error_code: _Optional[str] = ...,
        core_start: _Optional[_Union[SegmentFrameRef, _Mapping]] = ...,
        core_end: _Optional[_Union[SegmentEndRef, _Mapping]] = ...,
    ) -> None: ...

class SegmentWindows(_message.Message):
    __slots__ = ("total", "ok", "failed", "failed_core_spans")
    TOTAL_FIELD_NUMBER: _ClassVar[int]
    OK_FIELD_NUMBER: _ClassVar[int]
    FAILED_FIELD_NUMBER: _ClassVar[int]
    FAILED_CORE_SPANS_FIELD_NUMBER: _ClassVar[int]
    total: int
    ok: int
    failed: _containers.RepeatedCompositeFieldContainer[SegmentFailedWindow]
    failed_core_spans: _containers.RepeatedCompositeFieldContainer[SegmentSpan]
    def __init__(
        self,
        total: _Optional[int] = ...,
        ok: _Optional[int] = ...,
        failed: _Optional[_Iterable[_Union[SegmentFailedWindow, _Mapping]]] = ...,
        failed_core_spans: _Optional[_Iterable[_Union[SegmentSpan, _Mapping]]] = ...,
    ) -> None: ...

class SegmentRow(_message.Message):
    __slots__ = ("segment_id", "ordinal", "start", "end", "status", "ext")
    SEGMENT_ID_FIELD_NUMBER: _ClassVar[int]
    ORDINAL_FIELD_NUMBER: _ClassVar[int]
    START_FIELD_NUMBER: _ClassVar[int]
    END_FIELD_NUMBER: _ClassVar[int]
    STATUS_FIELD_NUMBER: _ClassVar[int]
    EXT_FIELD_NUMBER: _ClassVar[int]
    segment_id: str
    ordinal: int
    start: SegmentFrameRef
    end: SegmentEndRef
    status: str
    ext: _containers.RepeatedCompositeFieldContainer[SegmentExtension]
    def __init__(
        self,
        segment_id: _Optional[str] = ...,
        ordinal: _Optional[int] = ...,
        start: _Optional[_Union[SegmentFrameRef, _Mapping]] = ...,
        end: _Optional[_Union[SegmentEndRef, _Mapping]] = ...,
        status: _Optional[str] = ...,
        ext: _Optional[_Iterable[_Union[SegmentExtension, _Mapping]]] = ...,
    ) -> None: ...

class SegmentsArtifact(_message.Message):
    __slots__ = (
        "kind",
        "job_id",
        "recording_id",
        "source_manifest_sha256",
        "clock_domain",
        "producer",
        "windows",
        "rows",
        "imported",
    )
    KIND_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    SOURCE_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    CLOCK_DOMAIN_FIELD_NUMBER: _ClassVar[int]
    PRODUCER_FIELD_NUMBER: _ClassVar[int]
    WINDOWS_FIELD_NUMBER: _ClassVar[int]
    ROWS_FIELD_NUMBER: _ClassVar[int]
    IMPORTED_FIELD_NUMBER: _ClassVar[int]
    kind: str
    job_id: str
    recording_id: str
    source_manifest_sha256: str
    clock_domain: str
    producer: SegmentProducer
    windows: SegmentWindows
    rows: _containers.RepeatedCompositeFieldContainer[SegmentRow]
    imported: bool
    def __init__(
        self,
        kind: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        recording_id: _Optional[str] = ...,
        source_manifest_sha256: _Optional[str] = ...,
        clock_domain: _Optional[str] = ...,
        producer: _Optional[_Union[SegmentProducer, _Mapping]] = ...,
        windows: _Optional[_Union[SegmentWindows, _Mapping]] = ...,
        rows: _Optional[_Iterable[_Union[SegmentRow, _Mapping]]] = ...,
        imported: _Optional[bool] = ...,
    ) -> None: ...
