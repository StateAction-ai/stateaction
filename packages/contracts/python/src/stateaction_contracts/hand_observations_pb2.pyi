from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf.internal import containers as _containers

DESCRIPTOR: _descriptor.FileDescriptor

class HandObservationRaster(_message.Message):
    __slots__ = ("width", "height")
    WIDTH_FIELD_NUMBER: _ClassVar[int]
    HEIGHT_FIELD_NUMBER: _ClassVar[int]
    width: int
    height: int
    def __init__(
        self, width: _Optional[int] = ..., height: _Optional[int] = ...
    ) -> None: ...

class HandObservationImageSpace(_message.Message):
    __slots__ = ("raster", "units", "origin")
    RASTER_FIELD_NUMBER: _ClassVar[int]
    UNITS_FIELD_NUMBER: _ClassVar[int]
    ORIGIN_FIELD_NUMBER: _ClassVar[int]
    raster: HandObservationRaster
    units: str
    origin: str
    def __init__(
        self,
        raster: _Optional[_Union[HandObservationRaster, _Mapping]] = ...,
        units: _Optional[str] = ...,
        origin: _Optional[str] = ...,
    ) -> None: ...

class HandPoint2(_message.Message):
    __slots__ = ("x", "y")
    X_FIELD_NUMBER: _ClassVar[int]
    Y_FIELD_NUMBER: _ClassVar[int]
    x: float
    y: float
    def __init__(
        self, x: _Optional[float] = ..., y: _Optional[float] = ...
    ) -> None: ...

class HandPoint3(_message.Message):
    __slots__ = ("x", "y", "z")
    X_FIELD_NUMBER: _ClassVar[int]
    Y_FIELD_NUMBER: _ClassVar[int]
    Z_FIELD_NUMBER: _ClassVar[int]
    x: float
    y: float
    z: float
    def __init__(
        self,
        x: _Optional[float] = ...,
        y: _Optional[float] = ...,
        z: _Optional[float] = ...,
    ) -> None: ...

class HandModelRelative(_message.Message):
    __slots__ = ("units", "origin")
    UNITS_FIELD_NUMBER: _ClassVar[int]
    ORIGIN_FIELD_NUMBER: _ClassVar[int]
    units: str
    origin: str
    def __init__(
        self, units: _Optional[str] = ..., origin: _Optional[str] = ...
    ) -> None: ...

class HandMetricValidation(_message.Message):
    __slots__ = ("profile_revision", "evidence_file_id", "evidence_sha256")
    PROFILE_REVISION_FIELD_NUMBER: _ClassVar[int]
    EVIDENCE_FILE_ID_FIELD_NUMBER: _ClassVar[int]
    EVIDENCE_SHA256_FIELD_NUMBER: _ClassVar[int]
    profile_revision: str
    evidence_file_id: str
    evidence_sha256: str
    def __init__(
        self,
        profile_revision: _Optional[str] = ...,
        evidence_file_id: _Optional[str] = ...,
        evidence_sha256: _Optional[str] = ...,
    ) -> None: ...

class HandCameraMetric(_message.Message):
    __slots__ = ("units", "frame", "validation")
    UNITS_FIELD_NUMBER: _ClassVar[int]
    FRAME_FIELD_NUMBER: _ClassVar[int]
    VALIDATION_FIELD_NUMBER: _ClassVar[int]
    units: str
    frame: str
    validation: HandMetricValidation
    def __init__(
        self,
        units: _Optional[str] = ...,
        frame: _Optional[str] = ...,
        validation: _Optional[_Union[HandMetricValidation, _Mapping]] = ...,
    ) -> None: ...

class HandPoints3d(_message.Message):
    __slots__ = (
        "joints",
        "mask",
        "metric_accuracy_validated",
        "model_relative",
        "camera_metric",
    )
    JOINTS_FIELD_NUMBER: _ClassVar[int]
    MASK_FIELD_NUMBER: _ClassVar[int]
    METRIC_ACCURACY_VALIDATED_FIELD_NUMBER: _ClassVar[int]
    MODEL_RELATIVE_FIELD_NUMBER: _ClassVar[int]
    CAMERA_METRIC_FIELD_NUMBER: _ClassVar[int]
    joints: _containers.RepeatedCompositeFieldContainer[HandPoint3]
    mask: _containers.RepeatedScalarFieldContainer[bool]
    metric_accuracy_validated: bool
    model_relative: HandModelRelative
    camera_metric: HandCameraMetric
    def __init__(
        self,
        joints: _Optional[_Iterable[_Union[HandPoint3, _Mapping]]] = ...,
        mask: _Optional[_Iterable[bool]] = ...,
        metric_accuracy_validated: _Optional[bool] = ...,
        model_relative: _Optional[_Union[HandModelRelative, _Mapping]] = ...,
        camera_metric: _Optional[_Union[HandCameraMetric, _Mapping]] = ...,
    ) -> None: ...

class HandObservation(_message.Message):
    __slots__ = (
        "hand_index",
        "handedness",
        "handedness_score",
        "visibility",
        "image_landmarks_px",
        "image_mask",
        "points_3d",
    )
    HAND_INDEX_FIELD_NUMBER: _ClassVar[int]
    HANDEDNESS_FIELD_NUMBER: _ClassVar[int]
    HANDEDNESS_SCORE_FIELD_NUMBER: _ClassVar[int]
    VISIBILITY_FIELD_NUMBER: _ClassVar[int]
    IMAGE_LANDMARKS_PX_FIELD_NUMBER: _ClassVar[int]
    IMAGE_MASK_FIELD_NUMBER: _ClassVar[int]
    POINTS_3D_FIELD_NUMBER: _ClassVar[int]
    hand_index: int
    handedness: str
    handedness_score: float
    visibility: str
    image_landmarks_px: _containers.RepeatedCompositeFieldContainer[HandPoint2]
    image_mask: _containers.RepeatedScalarFieldContainer[bool]
    points_3d: HandPoints3d
    def __init__(
        self,
        hand_index: _Optional[int] = ...,
        handedness: _Optional[str] = ...,
        handedness_score: _Optional[float] = ...,
        visibility: _Optional[str] = ...,
        image_landmarks_px: _Optional[_Iterable[_Union[HandPoint2, _Mapping]]] = ...,
        image_mask: _Optional[_Iterable[bool]] = ...,
        points_3d: _Optional[_Union[HandPoints3d, _Mapping]] = ...,
    ) -> None: ...

class HandObservationFrame(_message.Message):
    __slots__ = ("frame_index", "hands")
    FRAME_INDEX_FIELD_NUMBER: _ClassVar[int]
    HANDS_FIELD_NUMBER: _ClassVar[int]
    frame_index: int
    hands: _containers.RepeatedCompositeFieldContainer[HandObservation]
    def __init__(
        self,
        frame_index: _Optional[int] = ...,
        hands: _Optional[_Iterable[_Union[HandObservation, _Mapping]]] = ...,
    ) -> None: ...

class HandObservations(_message.Message):
    __slots__ = (
        "kind",
        "job_id",
        "clip_id",
        "frame_count",
        "joint_order",
        "image_space",
        "frames",
    )
    KIND_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    CLIP_ID_FIELD_NUMBER: _ClassVar[int]
    FRAME_COUNT_FIELD_NUMBER: _ClassVar[int]
    JOINT_ORDER_FIELD_NUMBER: _ClassVar[int]
    IMAGE_SPACE_FIELD_NUMBER: _ClassVar[int]
    FRAMES_FIELD_NUMBER: _ClassVar[int]
    kind: str
    job_id: str
    clip_id: str
    frame_count: int
    joint_order: _containers.RepeatedScalarFieldContainer[str]
    image_space: HandObservationImageSpace
    frames: _containers.RepeatedCompositeFieldContainer[HandObservationFrame]
    def __init__(
        self,
        kind: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        clip_id: _Optional[str] = ...,
        frame_count: _Optional[int] = ...,
        joint_order: _Optional[_Iterable[str]] = ...,
        image_space: _Optional[_Union[HandObservationImageSpace, _Mapping]] = ...,
        frames: _Optional[_Iterable[_Union[HandObservationFrame, _Mapping]]] = ...,
    ) -> None: ...
