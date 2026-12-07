from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

from . import recording_pb2 as _recording_pb2
from . import result_manifest_pb2 as _result_manifest_pb2

DESCRIPTOR: _descriptor.FileDescriptor

class NodeReceipt(_message.Message):
    __slots__ = (
        "kind",
        "job_id",
        "recipe_ref",
        "recipe_sha256",
        "node_id",
        "module",
        "recording_id",
        "source_file_id",
        "source_manifest_sha256",
        "source_sha256",
        "claim_ref",
        "execution_ref",
        "binding",
        "clip_id",
        "observed_gpu",
        "observed_gpu_null",
        "request_sha256",
        "status",
        "outputs",
        "counts",
        "hand_metadata",
    )
    KIND_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    RECIPE_REF_FIELD_NUMBER: _ClassVar[int]
    RECIPE_SHA256_FIELD_NUMBER: _ClassVar[int]
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    MODULE_FIELD_NUMBER: _ClassVar[int]
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    SOURCE_FILE_ID_FIELD_NUMBER: _ClassVar[int]
    SOURCE_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    SOURCE_SHA256_FIELD_NUMBER: _ClassVar[int]
    CLAIM_REF_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_REF_FIELD_NUMBER: _ClassVar[int]
    BINDING_FIELD_NUMBER: _ClassVar[int]
    CLIP_ID_FIELD_NUMBER: _ClassVar[int]
    OBSERVED_GPU_FIELD_NUMBER: _ClassVar[int]
    OBSERVED_GPU_NULL_FIELD_NUMBER: _ClassVar[int]
    REQUEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    STATUS_FIELD_NUMBER: _ClassVar[int]
    OUTPUTS_FIELD_NUMBER: _ClassVar[int]
    COUNTS_FIELD_NUMBER: _ClassVar[int]
    HAND_METADATA_FIELD_NUMBER: _ClassVar[int]
    kind: str
    job_id: str
    recipe_ref: str
    recipe_sha256: str
    node_id: str
    module: str
    recording_id: str
    source_file_id: str
    source_manifest_sha256: str
    source_sha256: str
    claim_ref: str
    execution_ref: str
    binding: NodeReceiptBinding
    clip_id: str
    observed_gpu: str
    observed_gpu_null: bool
    request_sha256: str
    status: str
    outputs: _containers.RepeatedCompositeFieldContainer[NodeReceiptPort]
    counts: _containers.RepeatedCompositeFieldContainer[
        _result_manifest_pb2.GraphResultCount
    ]
    hand_metadata: NodeReceiptHandMetadata
    def __init__(
        self,
        kind: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        recipe_ref: _Optional[str] = ...,
        recipe_sha256: _Optional[str] = ...,
        node_id: _Optional[str] = ...,
        module: _Optional[str] = ...,
        recording_id: _Optional[str] = ...,
        source_file_id: _Optional[str] = ...,
        source_manifest_sha256: _Optional[str] = ...,
        source_sha256: _Optional[str] = ...,
        claim_ref: _Optional[str] = ...,
        execution_ref: _Optional[str] = ...,
        binding: _Optional[_Union[NodeReceiptBinding, _Mapping]] = ...,
        clip_id: _Optional[str] = ...,
        observed_gpu: _Optional[str] = ...,
        observed_gpu_null: _Optional[bool] = ...,
        request_sha256: _Optional[str] = ...,
        status: _Optional[str] = ...,
        outputs: _Optional[_Iterable[_Union[NodeReceiptPort, _Mapping]]] = ...,
        counts: _Optional[
            _Iterable[_Union[_result_manifest_pb2.GraphResultCount, _Mapping]]
        ] = ...,
        hand_metadata: _Optional[_Union[NodeReceiptHandMetadata, _Mapping]] = ...,
    ) -> None: ...

class NodeReceiptBinding(_message.Message):
    __slots__ = (
        "mode",
        "module_lock_sha256",
        "definition_sha256",
        "image_sha256",
        "code_revision",
        "function_id",
        "definition_id",
        "image_id",
        "volume_manifest_sha256",
        "model_sha256",
        "prompt_sha256",
        "model_revision",
        "volume_name",
        "volume_version",
        "definition_format",
        "params_sha256",
        "gpu",
        "gpu_null",
        "max_containers",
        "max_billed_seconds",
        "micro_usd_per_cpu_second",
        "micro_usd_per_gpu_second",
        "max_cpu_milli",
        "max_memory_mib",
        "app_name",
        "environment",
    )
    MODE_FIELD_NUMBER: _ClassVar[int]
    MODULE_LOCK_SHA256_FIELD_NUMBER: _ClassVar[int]
    DEFINITION_SHA256_FIELD_NUMBER: _ClassVar[int]
    IMAGE_SHA256_FIELD_NUMBER: _ClassVar[int]
    CODE_REVISION_FIELD_NUMBER: _ClassVar[int]
    FUNCTION_ID_FIELD_NUMBER: _ClassVar[int]
    DEFINITION_ID_FIELD_NUMBER: _ClassVar[int]
    IMAGE_ID_FIELD_NUMBER: _ClassVar[int]
    VOLUME_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    MODEL_SHA256_FIELD_NUMBER: _ClassVar[int]
    PROMPT_SHA256_FIELD_NUMBER: _ClassVar[int]
    MODEL_REVISION_FIELD_NUMBER: _ClassVar[int]
    VOLUME_NAME_FIELD_NUMBER: _ClassVar[int]
    VOLUME_VERSION_FIELD_NUMBER: _ClassVar[int]
    DEFINITION_FORMAT_FIELD_NUMBER: _ClassVar[int]
    PARAMS_SHA256_FIELD_NUMBER: _ClassVar[int]
    GPU_FIELD_NUMBER: _ClassVar[int]
    GPU_NULL_FIELD_NUMBER: _ClassVar[int]
    MAX_CONTAINERS_FIELD_NUMBER: _ClassVar[int]
    MAX_BILLED_SECONDS_FIELD_NUMBER: _ClassVar[int]
    MICRO_USD_PER_CPU_SECOND_FIELD_NUMBER: _ClassVar[int]
    MICRO_USD_PER_GPU_SECOND_FIELD_NUMBER: _ClassVar[int]
    MAX_CPU_MILLI_FIELD_NUMBER: _ClassVar[int]
    MAX_MEMORY_MIB_FIELD_NUMBER: _ClassVar[int]
    APP_NAME_FIELD_NUMBER: _ClassVar[int]
    ENVIRONMENT_FIELD_NUMBER: _ClassVar[int]
    mode: str
    module_lock_sha256: str
    definition_sha256: str
    image_sha256: str
    code_revision: str
    function_id: str
    definition_id: str
    image_id: str
    volume_manifest_sha256: str
    model_sha256: str
    prompt_sha256: str
    model_revision: str
    volume_name: str
    volume_version: int
    definition_format: str
    params_sha256: str
    gpu: str
    gpu_null: bool
    max_containers: int
    max_billed_seconds: int
    micro_usd_per_cpu_second: int
    micro_usd_per_gpu_second: int
    max_cpu_milli: int
    max_memory_mib: int
    app_name: str
    environment: str
    def __init__(
        self,
        mode: _Optional[str] = ...,
        module_lock_sha256: _Optional[str] = ...,
        definition_sha256: _Optional[str] = ...,
        image_sha256: _Optional[str] = ...,
        code_revision: _Optional[str] = ...,
        function_id: _Optional[str] = ...,
        definition_id: _Optional[str] = ...,
        image_id: _Optional[str] = ...,
        volume_manifest_sha256: _Optional[str] = ...,
        model_sha256: _Optional[str] = ...,
        prompt_sha256: _Optional[str] = ...,
        model_revision: _Optional[str] = ...,
        volume_name: _Optional[str] = ...,
        volume_version: _Optional[int] = ...,
        definition_format: _Optional[str] = ...,
        params_sha256: _Optional[str] = ...,
        gpu: _Optional[str] = ...,
        gpu_null: _Optional[bool] = ...,
        max_containers: _Optional[int] = ...,
        max_billed_seconds: _Optional[int] = ...,
        micro_usd_per_cpu_second: _Optional[int] = ...,
        micro_usd_per_gpu_second: _Optional[int] = ...,
        max_cpu_milli: _Optional[int] = ...,
        max_memory_mib: _Optional[int] = ...,
        app_name: _Optional[str] = ...,
        environment: _Optional[str] = ...,
    ) -> None: ...

class NodeReceiptPort(_message.Message):
    __slots__ = ("port", "kind", "files")
    PORT_FIELD_NUMBER: _ClassVar[int]
    KIND_FIELD_NUMBER: _ClassVar[int]
    FILES_FIELD_NUMBER: _ClassVar[int]
    port: str
    kind: str
    files: _containers.RepeatedCompositeFieldContainer[NodeReceiptFile]
    def __init__(
        self,
        port: _Optional[str] = ...,
        kind: _Optional[str] = ...,
        files: _Optional[_Iterable[_Union[NodeReceiptFile, _Mapping]]] = ...,
    ) -> None: ...

class NodeReceiptFile(_message.Message):
    __slots__ = ("logical_file", "name", "size_bytes", "sha256")
    LOGICAL_FILE_FIELD_NUMBER: _ClassVar[int]
    NAME_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    logical_file: str
    name: str
    size_bytes: int
    sha256: str
    def __init__(
        self,
        logical_file: _Optional[str] = ...,
        name: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
    ) -> None: ...

class NodeReceiptHandMetadata(_message.Message):
    __slots__ = (
        "provenance",
        "checks",
        "verified_sources",
        "clips",
        "limitations",
        "metric_accuracy_validated",
        "attestation",
        "simulation",
    )
    PROVENANCE_FIELD_NUMBER: _ClassVar[int]
    CHECKS_FIELD_NUMBER: _ClassVar[int]
    VERIFIED_SOURCES_FIELD_NUMBER: _ClassVar[int]
    CLIPS_FIELD_NUMBER: _ClassVar[int]
    LIMITATIONS_FIELD_NUMBER: _ClassVar[int]
    METRIC_ACCURACY_VALIDATED_FIELD_NUMBER: _ClassVar[int]
    ATTESTATION_FIELD_NUMBER: _ClassVar[int]
    SIMULATION_FIELD_NUMBER: _ClassVar[int]
    provenance: _result_manifest_pb2.GraphResultProvenance
    checks: _containers.RepeatedCompositeFieldContainer[
        _result_manifest_pb2.GraphResultCheck
    ]
    verified_sources: _containers.RepeatedCompositeFieldContainer[
        _result_manifest_pb2.GraphResultSource
    ]
    clips: _containers.RepeatedCompositeFieldContainer[
        _result_manifest_pb2.GraphResultChunk
    ]
    limitations: _containers.RepeatedScalarFieldContainer[str]
    metric_accuracy_validated: bool
    attestation: _result_manifest_pb2.GraphResultAttestation
    simulation: _recording_pb2.SimulationProvenance
    def __init__(
        self,
        provenance: _Optional[
            _Union[_result_manifest_pb2.GraphResultProvenance, _Mapping]
        ] = ...,
        checks: _Optional[
            _Iterable[_Union[_result_manifest_pb2.GraphResultCheck, _Mapping]]
        ] = ...,
        verified_sources: _Optional[
            _Iterable[_Union[_result_manifest_pb2.GraphResultSource, _Mapping]]
        ] = ...,
        clips: _Optional[
            _Iterable[_Union[_result_manifest_pb2.GraphResultChunk, _Mapping]]
        ] = ...,
        limitations: _Optional[_Iterable[str]] = ...,
        metric_accuracy_validated: _Optional[bool] = ...,
        attestation: _Optional[
            _Union[_result_manifest_pb2.GraphResultAttestation, _Mapping]
        ] = ...,
        simulation: _Optional[
            _Union[_recording_pb2.SimulationProvenance, _Mapping]
        ] = ...,
    ) -> None: ...
