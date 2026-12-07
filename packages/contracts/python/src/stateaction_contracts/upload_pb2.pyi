from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

DESCRIPTOR: _descriptor.FileDescriptor

class SourceUploadCreate(_message.Message):
    __slots__ = ("recording_id", "client_upload_id", "role", "size_bytes", "sha256")
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    CLIENT_UPLOAD_ID_FIELD_NUMBER: _ClassVar[int]
    ROLE_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    recording_id: str
    client_upload_id: str
    role: str
    size_bytes: int
    sha256: str
    def __init__(
        self,
        recording_id: _Optional[str] = ...,
        client_upload_id: _Optional[str] = ...,
        role: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
    ) -> None: ...

class JobOutputCreate(_message.Message):
    __slots__ = ("slot", "role", "size_bytes", "sha256")
    SLOT_FIELD_NUMBER: _ClassVar[int]
    ROLE_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    slot: str
    role: str
    size_bytes: int
    sha256: str
    def __init__(
        self,
        slot: _Optional[str] = ...,
        role: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
    ) -> None: ...

class UploadTransition(_message.Message):
    __slots__ = ("expected_transport_epoch",)
    EXPECTED_TRANSPORT_EPOCH_FIELD_NUMBER: _ClassVar[int]
    expected_transport_epoch: int
    def __init__(self, expected_transport_epoch: _Optional[int] = ...) -> None: ...

class UploadPlan(_message.Message):
    __slots__ = (
        "file_id",
        "recording_id",
        "role",
        "size_bytes",
        "sha256",
        "transport_epoch",
        "part_size_bytes",
        "part_count",
        "state",
        "transport_expires_at",
    )
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    RECORDING_ID_FIELD_NUMBER: _ClassVar[int]
    ROLE_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    TRANSPORT_EPOCH_FIELD_NUMBER: _ClassVar[int]
    PART_SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    PART_COUNT_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    TRANSPORT_EXPIRES_AT_FIELD_NUMBER: _ClassVar[int]
    file_id: str
    recording_id: str
    role: str
    size_bytes: int
    sha256: str
    transport_epoch: int
    part_size_bytes: int
    part_count: int
    state: str
    transport_expires_at: str
    def __init__(
        self,
        file_id: _Optional[str] = ...,
        recording_id: _Optional[str] = ...,
        role: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        sha256: _Optional[str] = ...,
        transport_epoch: _Optional[int] = ...,
        part_size_bytes: _Optional[int] = ...,
        part_count: _Optional[int] = ...,
        state: _Optional[str] = ...,
        transport_expires_at: _Optional[str] = ...,
    ) -> None: ...

class PartsSign(_message.Message):
    __slots__ = ("expected_transport_epoch", "part_numbers")
    EXPECTED_TRANSPORT_EPOCH_FIELD_NUMBER: _ClassVar[int]
    PART_NUMBERS_FIELD_NUMBER: _ClassVar[int]
    expected_transport_epoch: int
    part_numbers: _containers.RepeatedScalarFieldContainer[int]
    def __init__(
        self,
        expected_transport_epoch: _Optional[int] = ...,
        part_numbers: _Optional[_Iterable[int]] = ...,
    ) -> None: ...

class SignedPart(_message.Message):
    __slots__ = (
        "part_number",
        "method",
        "url",
        "headers",
        "offset_bytes",
        "length_bytes",
        "expires_at",
    )
    class HeadersEntry(_message.Message):
        __slots__ = ("key", "value")
        KEY_FIELD_NUMBER: _ClassVar[int]
        VALUE_FIELD_NUMBER: _ClassVar[int]
        key: str
        value: str
        def __init__(
            self, key: _Optional[str] = ..., value: _Optional[str] = ...
        ) -> None: ...

    PART_NUMBER_FIELD_NUMBER: _ClassVar[int]
    METHOD_FIELD_NUMBER: _ClassVar[int]
    URL_FIELD_NUMBER: _ClassVar[int]
    HEADERS_FIELD_NUMBER: _ClassVar[int]
    OFFSET_BYTES_FIELD_NUMBER: _ClassVar[int]
    LENGTH_BYTES_FIELD_NUMBER: _ClassVar[int]
    EXPIRES_AT_FIELD_NUMBER: _ClassVar[int]
    part_number: int
    method: str
    url: str
    headers: _containers.ScalarMap[str, str]
    offset_bytes: int
    length_bytes: int
    expires_at: str
    def __init__(
        self,
        part_number: _Optional[int] = ...,
        method: _Optional[str] = ...,
        url: _Optional[str] = ...,
        headers: _Optional[_Mapping[str, str]] = ...,
        offset_bytes: _Optional[int] = ...,
        length_bytes: _Optional[int] = ...,
        expires_at: _Optional[str] = ...,
    ) -> None: ...

class PartsSigned(_message.Message):
    __slots__ = ("transport_epoch", "parts")
    TRANSPORT_EPOCH_FIELD_NUMBER: _ClassVar[int]
    PARTS_FIELD_NUMBER: _ClassVar[int]
    transport_epoch: int
    parts: _containers.RepeatedCompositeFieldContainer[SignedPart]
    def __init__(
        self,
        transport_epoch: _Optional[int] = ...,
        parts: _Optional[_Iterable[_Union[SignedPart, _Mapping]]] = ...,
    ) -> None: ...

class PartReceipt(_message.Message):
    __slots__ = ("part_number", "etag", "size_bytes")
    PART_NUMBER_FIELD_NUMBER: _ClassVar[int]
    ETAG_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    part_number: int
    etag: str
    size_bytes: int
    def __init__(
        self,
        part_number: _Optional[int] = ...,
        etag: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
    ) -> None: ...

class PartsReceipts(_message.Message):
    __slots__ = ("expected_transport_epoch", "receipts")
    EXPECTED_TRANSPORT_EPOCH_FIELD_NUMBER: _ClassVar[int]
    RECEIPTS_FIELD_NUMBER: _ClassVar[int]
    expected_transport_epoch: int
    receipts: _containers.RepeatedCompositeFieldContainer[PartReceipt]
    def __init__(
        self,
        expected_transport_epoch: _Optional[int] = ...,
        receipts: _Optional[_Iterable[_Union[PartReceipt, _Mapping]]] = ...,
    ) -> None: ...

class ReceiptsResult(_message.Message):
    __slots__ = ("transport_epoch", "journaled", "already_journaled")
    TRANSPORT_EPOCH_FIELD_NUMBER: _ClassVar[int]
    JOURNALED_FIELD_NUMBER: _ClassVar[int]
    ALREADY_JOURNALED_FIELD_NUMBER: _ClassVar[int]
    transport_epoch: int
    journaled: _containers.RepeatedScalarFieldContainer[int]
    already_journaled: _containers.RepeatedScalarFieldContainer[int]
    def __init__(
        self,
        transport_epoch: _Optional[int] = ...,
        journaled: _Optional[_Iterable[int]] = ...,
        already_journaled: _Optional[_Iterable[int]] = ...,
    ) -> None: ...

class UploadSuccess(_message.Message):
    __slots__ = ("request_id", "plan", "signed", "receipts")
    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    PLAN_FIELD_NUMBER: _ClassVar[int]
    SIGNED_FIELD_NUMBER: _ClassVar[int]
    RECEIPTS_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    plan: UploadPlan
    signed: PartsSigned
    receipts: ReceiptsResult
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        plan: _Optional[_Union[UploadPlan, _Mapping]] = ...,
        signed: _Optional[_Union[PartsSigned, _Mapping]] = ...,
        receipts: _Optional[_Union[ReceiptsResult, _Mapping]] = ...,
    ) -> None: ...
