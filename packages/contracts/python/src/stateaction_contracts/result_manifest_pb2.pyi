from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

from . import recording_pb2 as _recording_pb2

DESCRIPTOR: _descriptor.FileDescriptor

class GraphResultManifest(_message.Message):
    __slots__ = (
        "kind",
        "job_id",
        "recording_id",
        "source_manifest_sha256",
        "recipe_id",
        "recipe_sha256",
        "outputs",
        "nodes",
        "recording",
        "clip",
    )
    KIND_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    SOURCE_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    RECIPE_ID_FIELD_NUMBER: _ClassVar[int]
    RECIPE_SHA256_FIELD_NUMBER: _ClassVar[int]
    OUTPUTS_FIELD_NUMBER: _ClassVar[int]
    NODES_FIELD_NUMBER: _ClassVar[int]
    RECORDING_FIELD_NUMBER: _ClassVar[int]
    CLIP_FIELD_NUMBER: _ClassVar[int]
    kind: str
    job_id: str
    recording_id: str
    source_manifest_sha256: str
    recipe_id: str
    recipe_sha256: str
    outputs: _containers.RepeatedCompositeFieldContainer[GraphResultOutput]
    nodes: _containers.RepeatedCompositeFieldContainer[GraphResultNode]
    recording: GraphRecordingResult
    clip: GraphClipResult
    def __init__(
        self,
        kind: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        recording_id: _Optional[str] = ...,
        source_manifest_sha256: _Optional[str] = ...,
        recipe_id: _Optional[str] = ...,
        recipe_sha256: _Optional[str] = ...,
        outputs: _Optional[_Iterable[_Union[GraphResultOutput, _Mapping]]] = ...,
        nodes: _Optional[_Iterable[_Union[GraphResultNode, _Mapping]]] = ...,
        recording: _Optional[_Union[GraphRecordingResult, _Mapping]] = ...,
        clip: _Optional[_Union[GraphClipResult, _Mapping]] = ...,
    ) -> None: ...

class GraphResultOutput(_message.Message):
    __slots__ = ("file_id", "role", "relative_path", "size_bytes", "sha256")
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    ROLE_FIELD_NUMBER: _ClassVar[int]
    RELATIVE_PATH_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    file_id: str
    role: str
    relative_path: str
    size_bytes: int
    sha256: str
    def __init__(
        self,
        file_id: _Optional[str] = ...,
        role: _Optional[str] = ...,
        relative_path: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
    ) -> None: ...

class GraphResultNode(_message.Message):
    __slots__ = (
        "node_id",
        "module",
        "state",
        "error_code",
        "receipt_sha256",
        "execution_ref",
        "source_job_id",
        "outputs",
        "counts",
    )
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    MODULE_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    ERROR_CODE_FIELD_NUMBER: _ClassVar[int]
    RECEIPT_SHA256_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_REF_FIELD_NUMBER: _ClassVar[int]
    SOURCE_JOB_ID_FIELD_NUMBER: _ClassVar[int]
    OUTPUTS_FIELD_NUMBER: _ClassVar[int]
    COUNTS_FIELD_NUMBER: _ClassVar[int]
    node_id: str
    module: str
    state: str
    error_code: str
    receipt_sha256: str
    execution_ref: str
    source_job_id: str
    outputs: _containers.RepeatedScalarFieldContainer[str]
    counts: _containers.RepeatedCompositeFieldContainer[GraphResultCount]
    def __init__(
        self,
        node_id: _Optional[str] = ...,
        module: _Optional[str] = ...,
        state: _Optional[str] = ...,
        error_code: _Optional[str] = ...,
        receipt_sha256: _Optional[str] = ...,
        execution_ref: _Optional[str] = ...,
        source_job_id: _Optional[str] = ...,
        outputs: _Optional[_Iterable[str]] = ...,
        counts: _Optional[_Iterable[_Union[GraphResultCount, _Mapping]]] = ...,
    ) -> None: ...

class GraphResultCount(_message.Message):
    __slots__ = ("name", "value")
    NAME_FIELD_NUMBER: _ClassVar[int]
    VALUE_FIELD_NUMBER: _ClassVar[int]
    name: str
    value: int
    def __init__(
        self, name: _Optional[str] = ..., value: _Optional[int] = ...
    ) -> None: ...

class GraphRecordingResult(_message.Message):
    __slots__ = ("clip_plan",)
    CLIP_PLAN_FIELD_NUMBER: _ClassVar[int]
    clip_plan: GraphResultClipPlan
    def __init__(
        self, clip_plan: _Optional[_Union[GraphResultClipPlan, _Mapping]] = ...
    ) -> None: ...

class GraphResultClipPlan(_message.Message):
    __slots__ = (
        "recording_id",
        "plan_version",
        "source_manifest_sha256",
        "frame_count",
        "origin_ts_ns",
        "clock_domain",
        "mode",
        "state",
        "error_code",
        "filter_version",
        "params_sha256",
        "producer",
        "spans",
    )
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    PLAN_VERSION_FIELD_NUMBER: _ClassVar[int]
    SOURCE_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    FRAME_COUNT_FIELD_NUMBER: _ClassVar[int]
    ORIGIN_TS_NS_FIELD_NUMBER: _ClassVar[int]
    CLOCK_DOMAIN_FIELD_NUMBER: _ClassVar[int]
    MODE_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    ERROR_CODE_FIELD_NUMBER: _ClassVar[int]
    FILTER_VERSION_FIELD_NUMBER: _ClassVar[int]
    PARAMS_SHA256_FIELD_NUMBER: _ClassVar[int]
    PRODUCER_FIELD_NUMBER: _ClassVar[int]
    SPANS_FIELD_NUMBER: _ClassVar[int]
    recording_id: str
    plan_version: int
    source_manifest_sha256: str
    frame_count: int
    origin_ts_ns: int
    clock_domain: str
    mode: str
    state: str
    error_code: str
    filter_version: str
    params_sha256: str
    producer: GraphResultPlanProducer
    spans: _containers.RepeatedCompositeFieldContainer[GraphResultSpan]
    def __init__(
        self,
        recording_id: _Optional[str] = ...,
        plan_version: _Optional[int] = ...,
        source_manifest_sha256: _Optional[str] = ...,
        frame_count: _Optional[int] = ...,
        origin_ts_ns: _Optional[int] = ...,
        clock_domain: _Optional[str] = ...,
        mode: _Optional[str] = ...,
        state: _Optional[str] = ...,
        error_code: _Optional[str] = ...,
        filter_version: _Optional[str] = ...,
        params_sha256: _Optional[str] = ...,
        producer: _Optional[_Union[GraphResultPlanProducer, _Mapping]] = ...,
        spans: _Optional[_Iterable[_Union[GraphResultSpan, _Mapping]]] = ...,
    ) -> None: ...

class GraphResultPlanProducer(_message.Message):
    __slots__ = ("module_id", "revision", "weights_sha256", "gpu_type")
    MODULE_ID_FIELD_NUMBER: _ClassVar[int]
    REVISION_FIELD_NUMBER: _ClassVar[int]
    WEIGHTS_SHA256_FIELD_NUMBER: _ClassVar[int]
    GPU_TYPE_FIELD_NUMBER: _ClassVar[int]
    module_id: str
    revision: str
    weights_sha256: str
    gpu_type: str
    def __init__(
        self,
        module_id: _Optional[str] = ...,
        revision: _Optional[str] = ...,
        weights_sha256: _Optional[str] = ...,
        gpu_type: _Optional[str] = ...,
    ) -> None: ...

class GraphResultSpan(_message.Message):
    __slots__ = (
        "start_ordinal",
        "end_ordinal",
        "first_source_frame_id",
        "last_source_frame_id",
        "start_ts_ns",
        "end_ts_ns",
        "exclusion",
    )
    START_ORDINAL_FIELD_NUMBER: _ClassVar[int]
    END_ORDINAL_FIELD_NUMBER: _ClassVar[int]
    FIRST_SOURCE_FRAME_ID_FIELD_NUMBER: _ClassVar[int]
    LAST_SOURCE_FRAME_ID_FIELD_NUMBER: _ClassVar[int]
    START_TS_NS_FIELD_NUMBER: _ClassVar[int]
    END_TS_NS_FIELD_NUMBER: _ClassVar[int]
    EXCLUSION_FIELD_NUMBER: _ClassVar[int]
    start_ordinal: int
    end_ordinal: int
    first_source_frame_id: int
    last_source_frame_id: int
    start_ts_ns: int
    end_ts_ns: int
    exclusion: GraphResultExclusion
    def __init__(
        self,
        start_ordinal: _Optional[int] = ...,
        end_ordinal: _Optional[int] = ...,
        first_source_frame_id: _Optional[int] = ...,
        last_source_frame_id: _Optional[int] = ...,
        start_ts_ns: _Optional[int] = ...,
        end_ts_ns: _Optional[int] = ...,
        exclusion: _Optional[_Union[GraphResultExclusion, _Mapping]] = ...,
    ) -> None: ...

class GraphResultExclusion(_message.Message):
    __slots__ = ("reason", "signals", "thresholds", "filter_version")
    REASON_FIELD_NUMBER: _ClassVar[int]
    SIGNALS_FIELD_NUMBER: _ClassVar[int]
    THRESHOLDS_FIELD_NUMBER: _ClassVar[int]
    FILTER_VERSION_FIELD_NUMBER: _ClassVar[int]
    reason: str
    signals: _containers.RepeatedCompositeFieldContainer[GraphResultParameter]
    thresholds: _containers.RepeatedCompositeFieldContainer[GraphResultParameter]
    filter_version: str
    def __init__(
        self,
        reason: _Optional[str] = ...,
        signals: _Optional[_Iterable[_Union[GraphResultParameter, _Mapping]]] = ...,
        thresholds: _Optional[_Iterable[_Union[GraphResultParameter, _Mapping]]] = ...,
        filter_version: _Optional[str] = ...,
    ) -> None: ...

class GraphResultParameter(_message.Message):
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

class GraphClipResult(_message.Message):
    __slots__ = (
        "review_clip_id",
        "clip_plan_sha256",
        "provenance",
        "verified_sources",
        "attestation",
        "metric_accuracy_validated",
        "limitations",
        "checks",
        "clips",
        "simulation",
    )
    REVIEW_CLIP_ID_FIELD_NUMBER: _ClassVar[int]
    CLIP_PLAN_SHA256_FIELD_NUMBER: _ClassVar[int]
    PROVENANCE_FIELD_NUMBER: _ClassVar[int]
    VERIFIED_SOURCES_FIELD_NUMBER: _ClassVar[int]
    ATTESTATION_FIELD_NUMBER: _ClassVar[int]
    METRIC_ACCURACY_VALIDATED_FIELD_NUMBER: _ClassVar[int]
    LIMITATIONS_FIELD_NUMBER: _ClassVar[int]
    CHECKS_FIELD_NUMBER: _ClassVar[int]
    CLIPS_FIELD_NUMBER: _ClassVar[int]
    SIMULATION_FIELD_NUMBER: _ClassVar[int]
    review_clip_id: str
    clip_plan_sha256: str
    provenance: GraphResultProvenance
    verified_sources: _containers.RepeatedCompositeFieldContainer[GraphResultSource]
    attestation: GraphResultAttestation
    metric_accuracy_validated: bool
    limitations: _containers.RepeatedScalarFieldContainer[str]
    checks: _containers.RepeatedCompositeFieldContainer[GraphResultCheck]
    clips: _containers.RepeatedCompositeFieldContainer[GraphResultChunk]
    simulation: _recording_pb2.SimulationProvenance
    def __init__(
        self,
        review_clip_id: _Optional[str] = ...,
        clip_plan_sha256: _Optional[str] = ...,
        provenance: _Optional[_Union[GraphResultProvenance, _Mapping]] = ...,
        verified_sources: _Optional[
            _Iterable[_Union[GraphResultSource, _Mapping]]
        ] = ...,
        attestation: _Optional[_Union[GraphResultAttestation, _Mapping]] = ...,
        metric_accuracy_validated: _Optional[bool] = ...,
        limitations: _Optional[_Iterable[str]] = ...,
        checks: _Optional[_Iterable[_Union[GraphResultCheck, _Mapping]]] = ...,
        clips: _Optional[_Iterable[_Union[GraphResultChunk, _Mapping]]] = ...,
        simulation: _Optional[
            _Union[_recording_pb2.SimulationProvenance, _Mapping]
        ] = ...,
    ) -> None: ...

class GraphResultProvenance(_message.Message):
    __slots__ = (
        "code_revision",
        "image_spec_sha256",
        "config_sha256",
        "profile_revision",
        "model",
        "rerun_sdk_version",
    )
    CODE_REVISION_FIELD_NUMBER: _ClassVar[int]
    IMAGE_SPEC_SHA256_FIELD_NUMBER: _ClassVar[int]
    CONFIG_SHA256_FIELD_NUMBER: _ClassVar[int]
    PROFILE_REVISION_FIELD_NUMBER: _ClassVar[int]
    MODEL_FIELD_NUMBER: _ClassVar[int]
    RERUN_SDK_VERSION_FIELD_NUMBER: _ClassVar[int]
    code_revision: str
    image_spec_sha256: str
    config_sha256: str
    profile_revision: str
    model: GraphResultModel
    rerun_sdk_version: str
    def __init__(
        self,
        code_revision: _Optional[str] = ...,
        image_spec_sha256: _Optional[str] = ...,
        config_sha256: _Optional[str] = ...,
        profile_revision: _Optional[str] = ...,
        model: _Optional[_Union[GraphResultModel, _Mapping]] = ...,
        rerun_sdk_version: _Optional[str] = ...,
    ) -> None: ...

class GraphResultModel(_message.Message):
    __slots__ = ("name", "asset_sha256", "license")
    NAME_FIELD_NUMBER: _ClassVar[int]
    ASSET_SHA256_FIELD_NUMBER: _ClassVar[int]
    LICENSE_FIELD_NUMBER: _ClassVar[int]
    name: str
    asset_sha256: str
    license: str
    def __init__(
        self,
        name: _Optional[str] = ...,
        asset_sha256: _Optional[str] = ...,
        license: _Optional[str] = ...,
    ) -> None: ...

class GraphResultSource(_message.Message):
    __slots__ = ("file_id", "size_bytes", "sha256")
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    file_id: str
    size_bytes: int
    sha256: str
    def __init__(
        self,
        file_id: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
    ) -> None: ...

class GraphResultAttestation(_message.Message):
    __slots__ = (
        "invocation_nonce",
        "rgb_profile",
        "source_file_id",
        "source_eof_verified",
    )
    INVOCATION_NONCE_FIELD_NUMBER: _ClassVar[int]
    RGB_PROFILE_FIELD_NUMBER: _ClassVar[int]
    SOURCE_FILE_ID_FIELD_NUMBER: _ClassVar[int]
    SOURCE_EOF_VERIFIED_FIELD_NUMBER: _ClassVar[int]
    invocation_nonce: str
    rgb_profile: str
    source_file_id: str
    source_eof_verified: bool
    def __init__(
        self,
        invocation_nonce: _Optional[str] = ...,
        rgb_profile: _Optional[str] = ...,
        source_file_id: _Optional[str] = ...,
        source_eof_verified: _Optional[bool] = ...,
    ) -> None: ...

class GraphResultCheck(_message.Message):
    __slots__ = ("code", "status", "message", "rule_revision", "measurements")
    CODE_FIELD_NUMBER: _ClassVar[int]
    STATUS_FIELD_NUMBER: _ClassVar[int]
    MESSAGE_FIELD_NUMBER: _ClassVar[int]
    RULE_REVISION_FIELD_NUMBER: _ClassVar[int]
    MEASUREMENTS_FIELD_NUMBER: _ClassVar[int]
    code: str
    status: str
    message: str
    rule_revision: str
    measurements: GraphResultMeasurements
    def __init__(
        self,
        code: _Optional[str] = ...,
        status: _Optional[str] = ...,
        message: _Optional[str] = ...,
        rule_revision: _Optional[str] = ...,
        measurements: _Optional[_Union[GraphResultMeasurements, _Mapping]] = ...,
    ) -> None: ...

class GraphResultMeasurements(_message.Message):
    __slots__ = ("entries",)
    ENTRIES_FIELD_NUMBER: _ClassVar[int]
    entries: _containers.RepeatedCompositeFieldContainer[GraphResultMeasurement]
    def __init__(
        self,
        entries: _Optional[_Iterable[_Union[GraphResultMeasurement, _Mapping]]] = ...,
    ) -> None: ...

class GraphResultMeasurement(_message.Message):
    __slots__ = ("name", "value")
    NAME_FIELD_NUMBER: _ClassVar[int]
    VALUE_FIELD_NUMBER: _ClassVar[int]
    name: str
    value: int
    def __init__(
        self, name: _Optional[str] = ..., value: _Optional[int] = ...
    ) -> None: ...

class GraphResultChunk(_message.Message):
    __slots__ = (
        "clip_id",
        "clip_ordinal",
        "title",
        "source_start_ns",
        "source_end_ns",
        "duration_ns",
        "clock_domain",
        "raster",
        "frame_count",
        "files",
        "hand_arrays",
        "frame_map_schema",
        "hand_observations_schema",
        "original_clip_id",
    )
    CLIP_ID_FIELD_NUMBER: _ClassVar[int]
    CLIP_ORDINAL_FIELD_NUMBER: _ClassVar[int]
    TITLE_FIELD_NUMBER: _ClassVar[int]
    SOURCE_START_NS_FIELD_NUMBER: _ClassVar[int]
    SOURCE_END_NS_FIELD_NUMBER: _ClassVar[int]
    DURATION_NS_FIELD_NUMBER: _ClassVar[int]
    CLOCK_DOMAIN_FIELD_NUMBER: _ClassVar[int]
    RASTER_FIELD_NUMBER: _ClassVar[int]
    FRAME_COUNT_FIELD_NUMBER: _ClassVar[int]
    FILES_FIELD_NUMBER: _ClassVar[int]
    HAND_ARRAYS_FIELD_NUMBER: _ClassVar[int]
    FRAME_MAP_SCHEMA_FIELD_NUMBER: _ClassVar[int]
    HAND_OBSERVATIONS_SCHEMA_FIELD_NUMBER: _ClassVar[int]
    ORIGINAL_CLIP_ID_FIELD_NUMBER: _ClassVar[int]
    clip_id: str
    clip_ordinal: int
    title: str
    source_start_ns: int
    source_end_ns: int
    duration_ns: int
    clock_domain: str
    raster: GraphResultRaster
    frame_count: int
    files: GraphResultChunkFiles
    hand_arrays: GraphResultHandArrays
    frame_map_schema: str
    hand_observations_schema: str
    original_clip_id: str
    def __init__(
        self,
        clip_id: _Optional[str] = ...,
        clip_ordinal: _Optional[int] = ...,
        title: _Optional[str] = ...,
        source_start_ns: _Optional[int] = ...,
        source_end_ns: _Optional[int] = ...,
        duration_ns: _Optional[int] = ...,
        clock_domain: _Optional[str] = ...,
        raster: _Optional[_Union[GraphResultRaster, _Mapping]] = ...,
        frame_count: _Optional[int] = ...,
        files: _Optional[_Union[GraphResultChunkFiles, _Mapping]] = ...,
        hand_arrays: _Optional[_Union[GraphResultHandArrays, _Mapping]] = ...,
        frame_map_schema: _Optional[str] = ...,
        hand_observations_schema: _Optional[str] = ...,
        original_clip_id: _Optional[str] = ...,
    ) -> None: ...

class GraphResultRaster(_message.Message):
    __slots__ = ("width", "height")
    WIDTH_FIELD_NUMBER: _ClassVar[int]
    HEIGHT_FIELD_NUMBER: _ClassVar[int]
    width: int
    height: int
    def __init__(
        self, width: _Optional[int] = ..., height: _Optional[int] = ...
    ) -> None: ...

class GraphResultChunkFiles(_message.Message):
    __slots__ = (
        "rgb_mp4",
        "hand_arrays_npz",
        "hand_observations_json",
        "frame_map_json",
        "thumbnail_jpeg",
        "viewer_rrd",
    )
    RGB_MP4_FIELD_NUMBER: _ClassVar[int]
    HAND_ARRAYS_NPZ_FIELD_NUMBER: _ClassVar[int]
    HAND_OBSERVATIONS_JSON_FIELD_NUMBER: _ClassVar[int]
    FRAME_MAP_JSON_FIELD_NUMBER: _ClassVar[int]
    THUMBNAIL_JPEG_FIELD_NUMBER: _ClassVar[int]
    VIEWER_RRD_FIELD_NUMBER: _ClassVar[int]
    rgb_mp4: str
    hand_arrays_npz: str
    hand_observations_json: str
    frame_map_json: str
    thumbnail_jpeg: str
    viewer_rrd: str
    def __init__(
        self,
        rgb_mp4: _Optional[str] = ...,
        hand_arrays_npz: _Optional[str] = ...,
        hand_observations_json: _Optional[str] = ...,
        frame_map_json: _Optional[str] = ...,
        thumbnail_jpeg: _Optional[str] = ...,
        viewer_rrd: _Optional[str] = ...,
    ) -> None: ...

class GraphResultHandArrays(_message.Message):
    __slots__ = ("format", "joint_order_ref", "arrays")
    FORMAT_FIELD_NUMBER: _ClassVar[int]
    JOINT_ORDER_REF_FIELD_NUMBER: _ClassVar[int]
    ARRAYS_FIELD_NUMBER: _ClassVar[int]
    format: str
    joint_order_ref: str
    arrays: _containers.RepeatedCompositeFieldContainer[GraphResultArray]
    def __init__(
        self,
        format: _Optional[str] = ...,
        joint_order_ref: _Optional[str] = ...,
        arrays: _Optional[_Iterable[_Union[GraphResultArray, _Mapping]]] = ...,
    ) -> None: ...

class GraphResultArray(_message.Message):
    __slots__ = ("name", "dtype", "shape")
    NAME_FIELD_NUMBER: _ClassVar[int]
    DTYPE_FIELD_NUMBER: _ClassVar[int]
    SHAPE_FIELD_NUMBER: _ClassVar[int]
    name: str
    dtype: str
    shape: _containers.RepeatedScalarFieldContainer[int]
    def __init__(
        self,
        name: _Optional[str] = ...,
        dtype: _Optional[str] = ...,
        shape: _Optional[_Iterable[int]] = ...,
    ) -> None: ...

class ClipPlanArtifact(_message.Message):
    __slots__ = ("kind", "plan")
    KIND_FIELD_NUMBER: _ClassVar[int]
    PLAN_FIELD_NUMBER: _ClassVar[int]
    kind: str
    plan: GraphResultClipPlan
    def __init__(
        self,
        kind: _Optional[str] = ...,
        plan: _Optional[_Union[GraphResultClipPlan, _Mapping]] = ...,
    ) -> None: ...
