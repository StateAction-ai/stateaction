from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

DESCRIPTOR: _descriptor.FileDescriptor

class CompiledRecipeGraph(_message.Message):
    __slots__ = (
        "recipe",
        "recipe_sha256",
        "meta",
        "fan_out",
        "topo_order",
        "nodes",
        "license",
        "estimate",
        "compiler",
        "authoring",
    )
    RECIPE_FIELD_NUMBER: _ClassVar[int]
    RECIPE_SHA256_FIELD_NUMBER: _ClassVar[int]
    META_FIELD_NUMBER: _ClassVar[int]
    FAN_OUT_FIELD_NUMBER: _ClassVar[int]
    TOPO_ORDER_FIELD_NUMBER: _ClassVar[int]
    NODES_FIELD_NUMBER: _ClassVar[int]
    LICENSE_FIELD_NUMBER: _ClassVar[int]
    ESTIMATE_FIELD_NUMBER: _ClassVar[int]
    COMPILER_FIELD_NUMBER: _ClassVar[int]
    AUTHORING_FIELD_NUMBER: _ClassVar[int]
    recipe: str
    recipe_sha256: str
    meta: CompiledRecipeMeta
    fan_out: CompiledRecipeFanOut
    topo_order: _containers.RepeatedScalarFieldContainer[str]
    nodes: _containers.RepeatedCompositeFieldContainer[CompiledRecipeNode]
    license: CompiledRecipeLicense
    estimate: CompiledRecipeEstimate
    compiler: CompiledRecipeCompiler
    authoring: CompiledRecipeAuthoring
    def __init__(
        self,
        recipe: _Optional[str] = ...,
        recipe_sha256: _Optional[str] = ...,
        meta: _Optional[_Union[CompiledRecipeMeta, _Mapping]] = ...,
        fan_out: _Optional[_Union[CompiledRecipeFanOut, _Mapping]] = ...,
        topo_order: _Optional[_Iterable[str]] = ...,
        nodes: _Optional[_Iterable[_Union[CompiledRecipeNode, _Mapping]]] = ...,
        license: _Optional[_Union[CompiledRecipeLicense, _Mapping]] = ...,
        estimate: _Optional[_Union[CompiledRecipeEstimate, _Mapping]] = ...,
        compiler: _Optional[_Union[CompiledRecipeCompiler, _Mapping]] = ...,
        authoring: _Optional[_Union[CompiledRecipeAuthoring, _Mapping]] = ...,
    ) -> None: ...

class CompiledRecipeMeta(_message.Message):
    __slots__ = ("title", "input", "limits")
    TITLE_FIELD_NUMBER: _ClassVar[int]
    INPUT_FIELD_NUMBER: _ClassVar[int]
    LIMITS_FIELD_NUMBER: _ClassVar[int]
    title: str
    input: str
    limits: CompiledRecipeLimits
    def __init__(
        self,
        title: _Optional[str] = ...,
        input: _Optional[str] = ...,
        limits: _Optional[_Union[CompiledRecipeLimits, _Mapping]] = ...,
    ) -> None: ...

class CompiledRecipeLimits(_message.Message):
    __slots__ = (
        "max_clip_job_cost_usd",
        "max_recording_cost_usd",
        "max_source_seconds",
    )
    MAX_CLIP_JOB_COST_USD_FIELD_NUMBER: _ClassVar[int]
    MAX_RECORDING_COST_USD_FIELD_NUMBER: _ClassVar[int]
    MAX_SOURCE_SECONDS_FIELD_NUMBER: _ClassVar[int]
    max_clip_job_cost_usd: str
    max_recording_cost_usd: str
    max_source_seconds: int
    def __init__(
        self,
        max_clip_job_cost_usd: _Optional[str] = ...,
        max_recording_cost_usd: _Optional[str] = ...,
        max_source_seconds: _Optional[int] = ...,
    ) -> None: ...

class CompiledRecipeFanOut(_message.Message):
    __slots__ = ("clip",)
    CLIP_FIELD_NUMBER: _ClassVar[int]
    clip: str
    def __init__(self, clip: _Optional[str] = ...) -> None: ...

class CompiledRecipeNode(_message.Message):
    __slots__ = (
        "id",
        "scope",
        "module",
        "module_lock_sha256",
        "inputs",
        "producers",
        "params",
        "resources",
        "outputs",
    )
    ID_FIELD_NUMBER: _ClassVar[int]
    SCOPE_FIELD_NUMBER: _ClassVar[int]
    MODULE_FIELD_NUMBER: _ClassVar[int]
    MODULE_LOCK_SHA256_FIELD_NUMBER: _ClassVar[int]
    INPUTS_FIELD_NUMBER: _ClassVar[int]
    PRODUCERS_FIELD_NUMBER: _ClassVar[int]
    PARAMS_FIELD_NUMBER: _ClassVar[int]
    RESOURCES_FIELD_NUMBER: _ClassVar[int]
    OUTPUTS_FIELD_NUMBER: _ClassVar[int]
    id: str
    scope: str
    module: str
    module_lock_sha256: str
    inputs: _containers.RepeatedCompositeFieldContainer[CompiledRecipeInput]
    producers: _containers.RepeatedScalarFieldContainer[str]
    params: _containers.RepeatedCompositeFieldContainer[CompiledRecipeParam]
    resources: CompiledRecipeResources
    outputs: _containers.RepeatedCompositeFieldContainer[CompiledRecipeOutput]
    def __init__(
        self,
        id: _Optional[str] = ...,
        scope: _Optional[str] = ...,
        module: _Optional[str] = ...,
        module_lock_sha256: _Optional[str] = ...,
        inputs: _Optional[_Iterable[_Union[CompiledRecipeInput, _Mapping]]] = ...,
        producers: _Optional[_Iterable[str]] = ...,
        params: _Optional[_Iterable[_Union[CompiledRecipeParam, _Mapping]]] = ...,
        resources: _Optional[_Union[CompiledRecipeResources, _Mapping]] = ...,
        outputs: _Optional[_Iterable[_Union[CompiledRecipeOutput, _Mapping]]] = ...,
    ) -> None: ...

class CompiledRecipeInput(_message.Message):
    __slots__ = ("port", "origin", "type")
    PORT_FIELD_NUMBER: _ClassVar[int]
    ORIGIN_FIELD_NUMBER: _ClassVar[int]
    TYPE_FIELD_NUMBER: _ClassVar[int]
    port: str
    origin: str
    type: str
    def __init__(
        self,
        port: _Optional[str] = ...,
        origin: _Optional[str] = ...,
        type: _Optional[str] = ...,
    ) -> None: ...

class CompiledRecipeOutput(_message.Message):
    __slots__ = ("port", "type")
    PORT_FIELD_NUMBER: _ClassVar[int]
    TYPE_FIELD_NUMBER: _ClassVar[int]
    port: str
    type: str
    def __init__(
        self, port: _Optional[str] = ..., type: _Optional[str] = ...
    ) -> None: ...

class CompiledRecipeParam(_message.Message):
    __slots__ = ("name", "text", "integer", "flag")
    NAME_FIELD_NUMBER: _ClassVar[int]
    TEXT_FIELD_NUMBER: _ClassVar[int]
    INTEGER_FIELD_NUMBER: _ClassVar[int]
    FLAG_FIELD_NUMBER: _ClassVar[int]
    name: str
    text: str
    integer: int
    flag: bool
    def __init__(
        self,
        name: _Optional[str] = ...,
        text: _Optional[str] = ...,
        integer: _Optional[int] = ...,
        flag: _Optional[bool] = ...,
    ) -> None: ...

class CompiledRecipeResources(_message.Message):
    __slots__ = ("gpu", "budget")
    GPU_FIELD_NUMBER: _ClassVar[int]
    BUDGET_FIELD_NUMBER: _ClassVar[int]
    gpu: str
    budget: CompiledRecipeBudget
    def __init__(
        self,
        gpu: _Optional[str] = ...,
        budget: _Optional[_Union[CompiledRecipeBudget, _Mapping]] = ...,
    ) -> None: ...

class CompiledRecipeBudget(_message.Message):
    __slots__ = ("fixed_seconds", "per_source_second")
    FIXED_SECONDS_FIELD_NUMBER: _ClassVar[int]
    PER_SOURCE_SECOND_FIELD_NUMBER: _ClassVar[int]
    fixed_seconds: int
    per_source_second: str
    def __init__(
        self,
        fixed_seconds: _Optional[int] = ...,
        per_source_second: _Optional[str] = ...,
    ) -> None: ...

class CompiledRecipeLicense(_message.Message):
    __slots__ = ("commercial_use", "non_commercial_modules")
    COMMERCIAL_USE_FIELD_NUMBER: _ClassVar[int]
    NON_COMMERCIAL_MODULES_FIELD_NUMBER: _ClassVar[int]
    commercial_use: bool
    non_commercial_modules: _containers.RepeatedScalarFieldContainer[str]
    def __init__(
        self,
        commercial_use: _Optional[bool] = ...,
        non_commercial_modules: _Optional[_Iterable[str]] = ...,
    ) -> None: ...

class CompiledRecipeEstimate(_message.Message):
    __slots__ = (
        "per_clip_job_usd_at_max",
        "recording_nodes_usd_at_max",
        "critical_path_seconds_at_max",
    )
    PER_CLIP_JOB_USD_AT_MAX_FIELD_NUMBER: _ClassVar[int]
    RECORDING_NODES_USD_AT_MAX_FIELD_NUMBER: _ClassVar[int]
    CRITICAL_PATH_SECONDS_AT_MAX_FIELD_NUMBER: _ClassVar[int]
    per_clip_job_usd_at_max: str
    recording_nodes_usd_at_max: str
    critical_path_seconds_at_max: int
    def __init__(
        self,
        per_clip_job_usd_at_max: _Optional[str] = ...,
        recording_nodes_usd_at_max: _Optional[str] = ...,
        critical_path_seconds_at_max: _Optional[int] = ...,
    ) -> None: ...

class CompiledRecipeCompiler(_message.Message):
    __slots__ = ("version", "sdk_version")
    VERSION_FIELD_NUMBER: _ClassVar[int]
    SDK_VERSION_FIELD_NUMBER: _ClassVar[int]
    version: str
    sdk_version: str
    def __init__(
        self, version: _Optional[str] = ..., sdk_version: _Optional[str] = ...
    ) -> None: ...

class CompiledRecipeAuthoring(_message.Message):
    __slots__ = ("kind", "files", "node_sources")
    KIND_FIELD_NUMBER: _ClassVar[int]
    FILES_FIELD_NUMBER: _ClassVar[int]
    NODE_SOURCES_FIELD_NUMBER: _ClassVar[int]
    kind: str
    files: _containers.RepeatedCompositeFieldContainer[CompiledRecipeSource]
    node_sources: _containers.RepeatedCompositeFieldContainer[CompiledRecipeNodeSource]
    def __init__(
        self,
        kind: _Optional[str] = ...,
        files: _Optional[_Iterable[_Union[CompiledRecipeSource, _Mapping]]] = ...,
        node_sources: _Optional[
            _Iterable[_Union[CompiledRecipeNodeSource, _Mapping]]
        ] = ...,
    ) -> None: ...

class CompiledRecipeSource(_message.Message):
    __slots__ = ("path", "sha256")
    PATH_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    path: str
    sha256: str
    def __init__(
        self, path: _Optional[str] = ..., sha256: _Optional[str] = ...
    ) -> None: ...

class CompiledRecipeNodeSource(_message.Message):
    __slots__ = ("node", "location")
    NODE_FIELD_NUMBER: _ClassVar[int]
    LOCATION_FIELD_NUMBER: _ClassVar[int]
    node: str
    location: str
    def __init__(
        self, node: _Optional[str] = ..., location: _Optional[str] = ...
    ) -> None: ...
