from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

DESCRIPTOR: _descriptor.FileDescriptor

class FrameMapTimeBase(_message.Message):
    __slots__ = ("num", "den")
    NUM_FIELD_NUMBER: _ClassVar[int]
    DEN_FIELD_NUMBER: _ClassVar[int]
    num: int
    den: int
    def __init__(
        self, num: _Optional[int] = ..., den: _Optional[int] = ...
    ) -> None: ...

class FrameMapRaster(_message.Message):
    __slots__ = ("width", "height")
    WIDTH_FIELD_NUMBER: _ClassVar[int]
    HEIGHT_FIELD_NUMBER: _ClassVar[int]
    width: int
    height: int
    def __init__(
        self, width: _Optional[int] = ..., height: _Optional[int] = ...
    ) -> None: ...

class FrameMapCrop(_message.Message):
    __slots__ = ("x", "y", "width", "height")
    X_FIELD_NUMBER: _ClassVar[int]
    Y_FIELD_NUMBER: _ClassVar[int]
    WIDTH_FIELD_NUMBER: _ClassVar[int]
    HEIGHT_FIELD_NUMBER: _ClassVar[int]
    x: int
    y: int
    width: int
    height: int
    def __init__(
        self,
        x: _Optional[int] = ...,
        y: _Optional[int] = ...,
        width: _Optional[int] = ...,
        height: _Optional[int] = ...,
    ) -> None: ...

class FrameMapTransform(_message.Message):
    __slots__ = ("rotation_degrees", "mirrored", "crop")
    ROTATION_DEGREES_FIELD_NUMBER: _ClassVar[int]
    MIRRORED_FIELD_NUMBER: _ClassVar[int]
    CROP_FIELD_NUMBER: _ClassVar[int]
    rotation_degrees: int
    mirrored: bool
    crop: FrameMapCrop
    def __init__(
        self,
        rotation_degrees: _Optional[int] = ...,
        mirrored: _Optional[bool] = ...,
        crop: _Optional[_Union[FrameMapCrop, _Mapping]] = ...,
    ) -> None: ...

class FrameMapRow(_message.Message):
    __slots__ = (
        "frame_index",
        "source_frame_id",
        "clock_domain",
        "timestamp_ns",
        "source_pts",
        "clip_pts",
        "raster",
        "transform",
        "timing_verified",
    )
    FRAME_INDEX_FIELD_NUMBER: _ClassVar[int]
    SOURCE_FRAME_ID_FIELD_NUMBER: _ClassVar[int]
    CLOCK_DOMAIN_FIELD_NUMBER: _ClassVar[int]
    TIMESTAMP_NS_FIELD_NUMBER: _ClassVar[int]
    SOURCE_PTS_FIELD_NUMBER: _ClassVar[int]
    CLIP_PTS_FIELD_NUMBER: _ClassVar[int]
    RASTER_FIELD_NUMBER: _ClassVar[int]
    TRANSFORM_FIELD_NUMBER: _ClassVar[int]
    TIMING_VERIFIED_FIELD_NUMBER: _ClassVar[int]
    frame_index: int
    source_frame_id: int
    clock_domain: str
    timestamp_ns: int
    source_pts: int
    clip_pts: int
    raster: FrameMapRaster
    transform: FrameMapTransform
    timing_verified: bool
    def __init__(
        self,
        frame_index: _Optional[int] = ...,
        source_frame_id: _Optional[int] = ...,
        clock_domain: _Optional[str] = ...,
        timestamp_ns: _Optional[int] = ...,
        source_pts: _Optional[int] = ...,
        clip_pts: _Optional[int] = ...,
        raster: _Optional[_Union[FrameMapRaster, _Mapping]] = ...,
        transform: _Optional[_Union[FrameMapTransform, _Mapping]] = ...,
        timing_verified: _Optional[bool] = ...,
    ) -> None: ...

class FrameMap(_message.Message):
    __slots__ = ("kind", "job_id", "clip_id", "frame_count", "time_base", "rows")
    KIND_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    CLIP_ID_FIELD_NUMBER: _ClassVar[int]
    FRAME_COUNT_FIELD_NUMBER: _ClassVar[int]
    TIME_BASE_FIELD_NUMBER: _ClassVar[int]
    ROWS_FIELD_NUMBER: _ClassVar[int]
    kind: str
    job_id: str
    clip_id: str
    frame_count: int
    time_base: FrameMapTimeBase
    rows: _containers.RepeatedCompositeFieldContainer[FrameMapRow]
    def __init__(
        self,
        kind: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        clip_id: _Optional[str] = ...,
        frame_count: _Optional[int] = ...,
        time_base: _Optional[_Union[FrameMapTimeBase, _Mapping]] = ...,
        rows: _Optional[_Iterable[_Union[FrameMapRow, _Mapping]]] = ...,
    ) -> None: ...
