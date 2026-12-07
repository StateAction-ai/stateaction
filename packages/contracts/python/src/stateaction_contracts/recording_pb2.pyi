from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

DESCRIPTOR: _descriptor.FileDescriptor

class Device(_message.Message):
    __slots__ = ("model", "os_version", "app_version")
    MODEL_FIELD_NUMBER: _ClassVar[int]
    OS_VERSION_FIELD_NUMBER: _ClassVar[int]
    APP_VERSION_FIELD_NUMBER: _ClassVar[int]
    model: str
    os_version: str
    app_version: str
    def __init__(
        self,
        model: _Optional[str] = ...,
        os_version: _Optional[str] = ...,
        app_version: _Optional[str] = ...,
    ) -> None: ...

class ProvenanceSource(_message.Message):
    __slots__ = ("status", "label")
    STATUS_FIELD_NUMBER: _ClassVar[int]
    LABEL_FIELD_NUMBER: _ClassVar[int]
    status: str
    label: str
    def __init__(
        self, status: _Optional[str] = ..., label: _Optional[str] = ...
    ) -> None: ...

class Provenance(_message.Message):
    __slots__ = ("camera", "encoder", "clock")
    CAMERA_FIELD_NUMBER: _ClassVar[int]
    ENCODER_FIELD_NUMBER: _ClassVar[int]
    CLOCK_FIELD_NUMBER: _ClassVar[int]
    camera: ProvenanceSource
    encoder: ProvenanceSource
    clock: ProvenanceSource
    def __init__(
        self,
        camera: _Optional[_Union[ProvenanceSource, _Mapping]] = ...,
        encoder: _Optional[_Union[ProvenanceSource, _Mapping]] = ...,
        clock: _Optional[_Union[ProvenanceSource, _Mapping]] = ...,
    ) -> None: ...

class SimulationProvenance(_message.Message):
    __slots__ = (
        "qualification",
        "mapped_timeline_semantics",
        "production_qualified",
        "provenance",
    )
    QUALIFICATION_FIELD_NUMBER: _ClassVar[int]
    MAPPED_TIMELINE_SEMANTICS_FIELD_NUMBER: _ClassVar[int]
    PRODUCTION_QUALIFIED_FIELD_NUMBER: _ClassVar[int]
    PROVENANCE_FIELD_NUMBER: _ClassVar[int]
    qualification: str
    mapped_timeline_semantics: str
    production_qualified: bool
    provenance: Provenance
    def __init__(
        self,
        qualification: _Optional[str] = ...,
        mapped_timeline_semantics: _Optional[str] = ...,
        production_qualified: _Optional[bool] = ...,
        provenance: _Optional[_Union[Provenance, _Mapping]] = ...,
    ) -> None: ...

class RecordingCreate(_message.Message):
    __slots__ = (
        "client_recording_id",
        "capture_format",
        "rgb_profile",
        "started_at",
        "device",
        "simulation",
    )
    CLIENT_RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    CAPTURE_FORMAT_FIELD_NUMBER: _ClassVar[int]
    RGB_PROFILE_FIELD_NUMBER: _ClassVar[int]
    STARTED_AT_FIELD_NUMBER: _ClassVar[int]
    DEVICE_FIELD_NUMBER: _ClassVar[int]
    SIMULATION_FIELD_NUMBER: _ClassVar[int]
    client_recording_id: str
    capture_format: str
    rgb_profile: str
    started_at: str
    device: Device
    simulation: SimulationProvenance
    def __init__(
        self,
        client_recording_id: _Optional[str] = ...,
        capture_format: _Optional[str] = ...,
        rgb_profile: _Optional[str] = ...,
        started_at: _Optional[str] = ...,
        device: _Optional[_Union[Device, _Mapping]] = ...,
        simulation: _Optional[_Union[SimulationProvenance, _Mapping]] = ...,
    ) -> None: ...

class InventoryFile(_message.Message):
    __slots__ = ("file_id", "role", "size_bytes", "sha256", "required")
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    ROLE_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    REQUIRED_FIELD_NUMBER: _ClassVar[int]
    file_id: str
    role: str
    size_bytes: int
    sha256: str
    required: bool
    def __init__(
        self,
        file_id: _Optional[str] = ...,
        role: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
        required: _Optional[bool] = ...,
    ) -> None: ...

class RecordingSeal(_message.Message):
    __slots__ = ("files",)
    FILES_FIELD_NUMBER: _ClassVar[int]
    files: _containers.RepeatedCompositeFieldContainer[InventoryFile]
    def __init__(
        self, files: _Optional[_Iterable[_Union[InventoryFile, _Mapping]]] = ...
    ) -> None: ...

class RecordingFile(_message.Message):
    __slots__ = ("file_id", "role", "size_bytes", "sha256", "required", "state")
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    ROLE_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    REQUIRED_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    file_id: str
    role: str
    size_bytes: int
    sha256: str
    required: bool
    state: str
    def __init__(
        self,
        file_id: _Optional[str] = ...,
        role: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
        required: _Optional[bool] = ...,
        state: _Optional[str] = ...,
    ) -> None: ...

class Recording(_message.Message):
    __slots__ = (
        "recording_id",
        "client_recording_id",
        "owner_user_id",
        "status",
        "rgb_profile",
        "created_at",
        "files",
        "missing_required_roles",
        "simulation",
    )
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    CLIENT_RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    OWNER_USER_ID_FIELD_NUMBER: _ClassVar[int]
    STATUS_FIELD_NUMBER: _ClassVar[int]
    RGB_PROFILE_FIELD_NUMBER: _ClassVar[int]
    CREATED_AT_FIELD_NUMBER: _ClassVar[int]
    FILES_FIELD_NUMBER: _ClassVar[int]
    MISSING_REQUIRED_ROLES_FIELD_NUMBER: _ClassVar[int]
    SIMULATION_FIELD_NUMBER: _ClassVar[int]
    recording_id: str
    client_recording_id: str
    owner_user_id: str
    status: str
    rgb_profile: str
    created_at: str
    files: _containers.RepeatedCompositeFieldContainer[RecordingFile]
    missing_required_roles: _containers.RepeatedScalarFieldContainer[str]
    simulation: SimulationProvenance
    def __init__(
        self,
        recording_id: _Optional[str] = ...,
        client_recording_id: _Optional[str] = ...,
        owner_user_id: _Optional[str] = ...,
        status: _Optional[str] = ...,
        rgb_profile: _Optional[str] = ...,
        created_at: _Optional[str] = ...,
        files: _Optional[_Iterable[_Union[RecordingFile, _Mapping]]] = ...,
        missing_required_roles: _Optional[_Iterable[str]] = ...,
        simulation: _Optional[_Union[SimulationProvenance, _Mapping]] = ...,
    ) -> None: ...

class RecordingRegistration(_message.Message):
    __slots__ = ("recording", "collection_permission_ref")
    RECORDING_FIELD_NUMBER: _ClassVar[int]
    COLLECTION_PERMISSION_REF_FIELD_NUMBER: _ClassVar[int]
    recording: Recording
    collection_permission_ref: str
    def __init__(
        self,
        recording: _Optional[_Union[Recording, _Mapping]] = ...,
        collection_permission_ref: _Optional[str] = ...,
    ) -> None: ...

class RecordingSuccess(_message.Message):
    __slots__ = ("request_id", "registration", "recording")
    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    REGISTRATION_FIELD_NUMBER: _ClassVar[int]
    RECORDING_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    registration: RecordingRegistration
    recording: Recording
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        registration: _Optional[_Union[RecordingRegistration, _Mapping]] = ...,
        recording: _Optional[_Union[Recording, _Mapping]] = ...,
    ) -> None: ...
