from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

DESCRIPTOR: _descriptor.FileDescriptor

class NodeBootstrap(_message.Message):
    __slots__ = (
        "api_url",
        "job_id",
        "node_id",
        "recipe_sha256",
        "binding_sha256",
        "bootstrap_token",
        "modal",
    )
    API_URL_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    RECIPE_SHA256_FIELD_NUMBER: _ClassVar[int]
    BINDING_SHA256_FIELD_NUMBER: _ClassVar[int]
    BOOTSTRAP_TOKEN_FIELD_NUMBER: _ClassVar[int]
    MODAL_FIELD_NUMBER: _ClassVar[int]
    api_url: str
    job_id: str
    node_id: str
    recipe_sha256: str
    binding_sha256: str
    bootstrap_token: str
    modal: NodeModalBootstrap
    def __init__(
        self,
        api_url: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        node_id: _Optional[str] = ...,
        recipe_sha256: _Optional[str] = ...,
        binding_sha256: _Optional[str] = ...,
        bootstrap_token: _Optional[str] = ...,
        modal: _Optional[_Union[NodeModalBootstrap, _Mapping]] = ...,
    ) -> None: ...

class NodeModalBootstrap(_message.Message):
    __slots__ = (
        "function_id",
        "runtime_definition_sha256",
        "node_deadline",
        "module",
        "code_revision",
        "image_sha256",
        "params_sha256",
        "gpu",
        "observed_gpu",
    )
    FUNCTION_ID_FIELD_NUMBER: _ClassVar[int]
    RUNTIME_DEFINITION_SHA256_FIELD_NUMBER: _ClassVar[int]
    NODE_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    MODULE_FIELD_NUMBER: _ClassVar[int]
    CODE_REVISION_FIELD_NUMBER: _ClassVar[int]
    IMAGE_SHA256_FIELD_NUMBER: _ClassVar[int]
    PARAMS_SHA256_FIELD_NUMBER: _ClassVar[int]
    GPU_FIELD_NUMBER: _ClassVar[int]
    OBSERVED_GPU_FIELD_NUMBER: _ClassVar[int]
    function_id: str
    runtime_definition_sha256: str
    node_deadline: str
    module: str
    code_revision: str
    image_sha256: str
    params_sha256: str
    gpu: str
    observed_gpu: NodeGpuObservation
    def __init__(
        self,
        function_id: _Optional[str] = ...,
        runtime_definition_sha256: _Optional[str] = ...,
        node_deadline: _Optional[str] = ...,
        module: _Optional[str] = ...,
        code_revision: _Optional[str] = ...,
        image_sha256: _Optional[str] = ...,
        params_sha256: _Optional[str] = ...,
        gpu: _Optional[str] = ...,
        observed_gpu: _Optional[_Union[NodeGpuObservation, _Mapping]] = ...,
    ) -> None: ...

class NodeGpuObservation(_message.Message):
    __slots__ = ("name",)
    NAME_FIELD_NUMBER: _ClassVar[int]
    name: str
    def __init__(self, name: _Optional[str] = ...) -> None: ...

class NodeResult(_message.Message):
    __slots__ = ("receipt", "files")
    RECEIPT_FIELD_NUMBER: _ClassVar[int]
    FILES_FIELD_NUMBER: _ClassVar[int]
    receipt: bytes
    files: _containers.RepeatedCompositeFieldContainer[NodeResultFile]
    def __init__(
        self,
        receipt: _Optional[bytes] = ...,
        files: _Optional[_Iterable[_Union[NodeResultFile, _Mapping]]] = ...,
    ) -> None: ...

class NodeResultFile(_message.Message):
    __slots__ = ("port", "logical_file", "name", "file_id")
    PORT_FIELD_NUMBER: _ClassVar[int]
    LOGICAL_FILE_FIELD_NUMBER: _ClassVar[int]
    NAME_FIELD_NUMBER: _ClassVar[int]
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    port: str
    logical_file: str
    name: str
    file_id: str
    def __init__(
        self,
        port: _Optional[str] = ...,
        logical_file: _Optional[str] = ...,
        name: _Optional[str] = ...,
        file_id: _Optional[str] = ...,
    ) -> None: ...
