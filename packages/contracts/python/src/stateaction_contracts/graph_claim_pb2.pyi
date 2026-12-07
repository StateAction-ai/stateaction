from collections.abc import Iterable as _Iterable
from collections.abc import Mapping as _Mapping
from typing import ClassVar as _ClassVar
from typing import Optional as _Optional
from typing import Union as _Union

from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from google.protobuf import struct_pb2 as _struct_pb2
from google.protobuf.internal import containers as _containers

from . import compiled_graph_pb2 as _compiled_graph_pb2

DESCRIPTOR: _descriptor.FileDescriptor

class GraphClaim(_message.Message):
    __slots__ = (
        "node_id",
        "invocation_nonce",
        "execution_ref",
        "backend",
        "binding_sha256",
    )
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    INVOCATION_NONCE_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_REF_FIELD_NUMBER: _ClassVar[int]
    BACKEND_FIELD_NUMBER: _ClassVar[int]
    BINDING_SHA256_FIELD_NUMBER: _ClassVar[int]
    node_id: str
    invocation_nonce: str
    execution_ref: str
    backend: str
    binding_sha256: str
    def __init__(
        self,
        node_id: _Optional[str] = ...,
        invocation_nonce: _Optional[str] = ...,
        execution_ref: _Optional[str] = ...,
        backend: _Optional[str] = ...,
        binding_sha256: _Optional[str] = ...,
    ) -> None: ...

class GraphGrant(_message.Message):
    __slots__ = (
        "request_id",
        "task",
        "binding",
        "source",
        "clip_plan",
        "producer_files",
        "deadline",
        "upload_token",
        "compiled_graph",
    )
    class ProducerFilesEntry(_message.Message):
        __slots__ = ("key", "value")
        KEY_FIELD_NUMBER: _ClassVar[int]
        VALUE_FIELD_NUMBER: _ClassVar[int]
        key: str
        value: GraphProducerFiles
        def __init__(
            self,
            key: _Optional[str] = ...,
            value: _Optional[_Union[GraphProducerFiles, _Mapping]] = ...,
        ) -> None: ...

    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    TASK_FIELD_NUMBER: _ClassVar[int]
    BINDING_FIELD_NUMBER: _ClassVar[int]
    SOURCE_FIELD_NUMBER: _ClassVar[int]
    CLIP_PLAN_FIELD_NUMBER: _ClassVar[int]
    PRODUCER_FILES_FIELD_NUMBER: _ClassVar[int]
    DEADLINE_FIELD_NUMBER: _ClassVar[int]
    UPLOAD_TOKEN_FIELD_NUMBER: _ClassVar[int]
    COMPILED_GRAPH_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    task: GraphTask
    binding: _struct_pb2.Struct
    source: GraphInputFile
    clip_plan: GraphInputFile
    producer_files: _containers.MessageMap[str, GraphProducerFiles]
    deadline: str
    upload_token: str
    compiled_graph: _compiled_graph_pb2.CompiledRecipeGraph
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        task: _Optional[_Union[GraphTask, _Mapping]] = ...,
        binding: _Optional[_Union[_struct_pb2.Struct, _Mapping]] = ...,
        source: _Optional[_Union[GraphInputFile, _Mapping]] = ...,
        clip_plan: _Optional[_Union[GraphInputFile, _Mapping]] = ...,
        producer_files: _Optional[_Mapping[str, GraphProducerFiles]] = ...,
        deadline: _Optional[str] = ...,
        upload_token: _Optional[str] = ...,
        compiled_graph: _Optional[
            _Union[_compiled_graph_pb2.CompiledRecipeGraph, _Mapping]
        ] = ...,
    ) -> None: ...

class GraphTask(_message.Message):
    __slots__ = (
        "schema_version",
        "job_id",
        "target_id",
        "profile_revision",
        "kind",
        "source_manifest_sha256",
        "rgb_profile",
        "simulation",
        "recipe_sha256",
        "clip",
        "recipe_ref",
        "source_seconds",
    )
    SCHEMA_VERSION_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    TARGET_ID_FIELD_NUMBER: _ClassVar[int]
    PROFILE_REVISION_FIELD_NUMBER: _ClassVar[int]
    KIND_FIELD_NUMBER: _ClassVar[int]
    SOURCE_MANIFEST_SHA256_FIELD_NUMBER: _ClassVar[int]
    RGB_PROFILE_FIELD_NUMBER: _ClassVar[int]
    SIMULATION_FIELD_NUMBER: _ClassVar[int]
    RECIPE_SHA256_FIELD_NUMBER: _ClassVar[int]
    CLIP_FIELD_NUMBER: _ClassVar[int]
    RECIPE_REF_FIELD_NUMBER: _ClassVar[int]
    SOURCE_SECONDS_FIELD_NUMBER: _ClassVar[int]
    schema_version: int
    job_id: str
    target_id: str
    profile_revision: str
    kind: str
    source_manifest_sha256: str
    rgb_profile: str
    simulation: GraphSimulation
    recipe_sha256: str
    clip: GraphTaskClip
    recipe_ref: str
    source_seconds: int
    def __init__(
        self,
        schema_version: _Optional[int] = ...,
        job_id: _Optional[str] = ...,
        target_id: _Optional[str] = ...,
        profile_revision: _Optional[str] = ...,
        kind: _Optional[str] = ...,
        source_manifest_sha256: _Optional[str] = ...,
        rgb_profile: _Optional[str] = ...,
        simulation: _Optional[_Union[GraphSimulation, _Mapping]] = ...,
        recipe_sha256: _Optional[str] = ...,
        clip: _Optional[_Union[GraphTaskClip, _Mapping]] = ...,
        recipe_ref: _Optional[str] = ...,
        source_seconds: _Optional[int] = ...,
    ) -> None: ...

class GraphSimulation(_message.Message):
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
    provenance: GraphProvenance
    def __init__(
        self,
        qualification: _Optional[str] = ...,
        mapped_timeline_semantics: _Optional[str] = ...,
        production_qualified: _Optional[bool] = ...,
        provenance: _Optional[_Union[GraphProvenance, _Mapping]] = ...,
    ) -> None: ...

class GraphProvenance(_message.Message):
    __slots__ = ("camera", "encoder", "clock")
    CAMERA_FIELD_NUMBER: _ClassVar[int]
    ENCODER_FIELD_NUMBER: _ClassVar[int]
    CLOCK_FIELD_NUMBER: _ClassVar[int]
    camera: GraphProvenanceSource
    encoder: GraphProvenanceSource
    clock: GraphProvenanceSource
    def __init__(
        self,
        camera: _Optional[_Union[GraphProvenanceSource, _Mapping]] = ...,
        encoder: _Optional[_Union[GraphProvenanceSource, _Mapping]] = ...,
        clock: _Optional[_Union[GraphProvenanceSource, _Mapping]] = ...,
    ) -> None: ...

class GraphProvenanceSource(_message.Message):
    __slots__ = ("status", "label")
    STATUS_FIELD_NUMBER: _ClassVar[int]
    LABEL_FIELD_NUMBER: _ClassVar[int]
    status: str
    label: str
    def __init__(
        self, status: _Optional[str] = ..., label: _Optional[str] = ...
    ) -> None: ...

class GraphTaskClip(_message.Message):
    __slots__ = ("id", "plan_version", "plan_sha256", "source_range")
    ID_FIELD_NUMBER: _ClassVar[int]
    PLAN_VERSION_FIELD_NUMBER: _ClassVar[int]
    PLAN_SHA256_FIELD_NUMBER: _ClassVar[int]
    SOURCE_RANGE_FIELD_NUMBER: _ClassVar[int]
    id: str
    plan_version: int
    plan_sha256: str
    source_range: GraphClipRange
    def __init__(
        self,
        id: _Optional[str] = ...,
        plan_version: _Optional[int] = ...,
        plan_sha256: _Optional[str] = ...,
        source_range: _Optional[_Union[GraphClipRange, _Mapping]] = ...,
    ) -> None: ...

class GraphClipRange(_message.Message):
    __slots__ = (
        "kind",
        "start_ordinal",
        "end_ordinal",
        "first_source_frame_id",
        "last_source_frame_id",
        "start_ts_ns",
        "end_ts_ns",
    )
    KIND_FIELD_NUMBER: _ClassVar[int]
    START_ORDINAL_FIELD_NUMBER: _ClassVar[int]
    END_ORDINAL_FIELD_NUMBER: _ClassVar[int]
    FIRST_SOURCE_FRAME_ID_FIELD_NUMBER: _ClassVar[int]
    LAST_SOURCE_FRAME_ID_FIELD_NUMBER: _ClassVar[int]
    START_TS_NS_FIELD_NUMBER: _ClassVar[int]
    END_TS_NS_FIELD_NUMBER: _ClassVar[int]
    kind: str
    start_ordinal: int
    end_ordinal: int
    first_source_frame_id: int
    last_source_frame_id: int
    start_ts_ns: int
    end_ts_ns: int
    def __init__(
        self,
        kind: _Optional[str] = ...,
        start_ordinal: _Optional[int] = ...,
        end_ordinal: _Optional[int] = ...,
        first_source_frame_id: _Optional[int] = ...,
        last_source_frame_id: _Optional[int] = ...,
        start_ts_ns: _Optional[int] = ...,
        end_ts_ns: _Optional[int] = ...,
    ) -> None: ...

class GraphInputFile(_message.Message):
    __slots__ = ("file_id", "sha256", "size_bytes", "read_url")
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    READ_URL_FIELD_NUMBER: _ClassVar[int]
    file_id: str
    sha256: str
    size_bytes: int
    read_url: str
    def __init__(
        self,
        file_id: _Optional[str] = ...,
        sha256: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
        read_url: _Optional[str] = ...,
    ) -> None: ...

class GraphProducerFiles(_message.Message):
    __slots__ = ("files",)
    class FilesEntry(_message.Message):
        __slots__ = ("key", "value")
        KEY_FIELD_NUMBER: _ClassVar[int]
        VALUE_FIELD_NUMBER: _ClassVar[int]
        key: str
        value: GraphInputFile
        def __init__(
            self,
            key: _Optional[str] = ...,
            value: _Optional[_Union[GraphInputFile, _Mapping]] = ...,
        ) -> None: ...

    FILES_FIELD_NUMBER: _ClassVar[int]
    files: _containers.MessageMap[str, GraphInputFile]
    def __init__(
        self, files: _Optional[_Mapping[str, GraphInputFile]] = ...
    ) -> None: ...

class GraphControlCommand(_message.Message):
    __slots__ = (
        "owner",
        "issue_node_claim",
        "begin_node_submission",
        "record_node_call",
        "record_node_terminal",
        "record_node_result",
        "prepare_graph",
        "seal_graph",
    )
    OWNER_FIELD_NUMBER: _ClassVar[int]
    ISSUE_NODE_CLAIM_FIELD_NUMBER: _ClassVar[int]
    BEGIN_NODE_SUBMISSION_FIELD_NUMBER: _ClassVar[int]
    RECORD_NODE_CALL_FIELD_NUMBER: _ClassVar[int]
    RECORD_NODE_TERMINAL_FIELD_NUMBER: _ClassVar[int]
    RECORD_NODE_RESULT_FIELD_NUMBER: _ClassVar[int]
    PREPARE_GRAPH_FIELD_NUMBER: _ClassVar[int]
    SEAL_GRAPH_FIELD_NUMBER: _ClassVar[int]
    owner: str
    issue_node_claim: GraphIssueNodeClaim
    begin_node_submission: GraphBeginNodeSubmission
    record_node_call: GraphRecordNodeCall
    record_node_terminal: GraphRecordNodeTerminal
    record_node_result: GraphRecordNodeResult
    prepare_graph: GraphJobAction
    seal_graph: GraphJobAction
    def __init__(
        self,
        owner: _Optional[str] = ...,
        issue_node_claim: _Optional[_Union[GraphIssueNodeClaim, _Mapping]] = ...,
        begin_node_submission: _Optional[
            _Union[GraphBeginNodeSubmission, _Mapping]
        ] = ...,
        record_node_call: _Optional[_Union[GraphRecordNodeCall, _Mapping]] = ...,
        record_node_terminal: _Optional[
            _Union[GraphRecordNodeTerminal, _Mapping]
        ] = ...,
        record_node_result: _Optional[_Union[GraphRecordNodeResult, _Mapping]] = ...,
        prepare_graph: _Optional[_Union[GraphJobAction, _Mapping]] = ...,
        seal_graph: _Optional[_Union[GraphJobAction, _Mapping]] = ...,
    ) -> None: ...

class GraphIssueNodeClaim(_message.Message):
    __slots__ = ("node_id", "binding_sha256")
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    BINDING_SHA256_FIELD_NUMBER: _ClassVar[int]
    node_id: str
    binding_sha256: str
    def __init__(
        self, node_id: _Optional[str] = ..., binding_sha256: _Optional[str] = ...
    ) -> None: ...

class GraphBeginNodeSubmission(_message.Message):
    __slots__ = ("node_id",)
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    node_id: str
    def __init__(self, node_id: _Optional[str] = ...) -> None: ...

class GraphRecordNodeCall(_message.Message):
    __slots__ = ("node_id", "execution_ref")
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_REF_FIELD_NUMBER: _ClassVar[int]
    node_id: str
    execution_ref: str
    def __init__(
        self, node_id: _Optional[str] = ..., execution_ref: _Optional[str] = ...
    ) -> None: ...

class GraphRecordNodeTerminal(_message.Message):
    __slots__ = ("node_id", "execution_ref", "kind", "observed")
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_REF_FIELD_NUMBER: _ClassVar[int]
    KIND_FIELD_NUMBER: _ClassVar[int]
    OBSERVED_FIELD_NUMBER: _ClassVar[int]
    node_id: str
    execution_ref: str
    kind: str
    observed: _struct_pb2.Struct
    def __init__(
        self,
        node_id: _Optional[str] = ...,
        execution_ref: _Optional[str] = ...,
        kind: _Optional[str] = ...,
        observed: _Optional[_Union[_struct_pb2.Struct, _Mapping]] = ...,
    ) -> None: ...

class GraphRecordNodeResult(_message.Message):
    __slots__ = ("node_id", "state", "error_code", "receipt", "files")
    NODE_ID_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    ERROR_CODE_FIELD_NUMBER: _ClassVar[int]
    RECEIPT_FIELD_NUMBER: _ClassVar[int]
    FILES_FIELD_NUMBER: _ClassVar[int]
    node_id: str
    state: str
    error_code: str
    receipt: bytes
    files: _containers.RepeatedCompositeFieldContainer[GraphResultFile]
    def __init__(
        self,
        node_id: _Optional[str] = ...,
        state: _Optional[str] = ...,
        error_code: _Optional[str] = ...,
        receipt: _Optional[bytes] = ...,
        files: _Optional[_Iterable[_Union[GraphResultFile, _Mapping]]] = ...,
    ) -> None: ...

class GraphResultFile(_message.Message):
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

class GraphJobAction(_message.Message):
    __slots__ = ()
    def __init__(self) -> None: ...

class GraphControlResult(_message.Message):
    __slots__ = ("request_id", "issued", "state")
    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    ISSUED_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    issued: GraphIssuedClaim
    state: str
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        issued: _Optional[_Union[GraphIssuedClaim, _Mapping]] = ...,
        state: _Optional[str] = ...,
    ) -> None: ...

class GraphIssuedClaim(_message.Message):
    __slots__ = ("bootstrap_token", "start_deadline", "execution_deadline")
    BOOTSTRAP_TOKEN_FIELD_NUMBER: _ClassVar[int]
    START_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    bootstrap_token: str
    start_deadline: str
    execution_deadline: str
    def __init__(
        self,
        bootstrap_token: _Optional[str] = ...,
        start_deadline: _Optional[str] = ...,
        execution_deadline: _Optional[str] = ...,
    ) -> None: ...

class GraphRun(_message.Message):
    __slots__ = ("request_id", "task", "nodes", "parent_nodes", "compiled_graph")
    class NodesEntry(_message.Message):
        __slots__ = ("key", "value")
        KEY_FIELD_NUMBER: _ClassVar[int]
        VALUE_FIELD_NUMBER: _ClassVar[int]
        key: str
        value: GraphRunNode
        def __init__(
            self,
            key: _Optional[str] = ...,
            value: _Optional[_Union[GraphRunNode, _Mapping]] = ...,
        ) -> None: ...

    class ParentNodesEntry(_message.Message):
        __slots__ = ("key", "value")
        KEY_FIELD_NUMBER: _ClassVar[int]
        VALUE_FIELD_NUMBER: _ClassVar[int]
        key: str
        value: GraphRunNode
        def __init__(
            self,
            key: _Optional[str] = ...,
            value: _Optional[_Union[GraphRunNode, _Mapping]] = ...,
        ) -> None: ...

    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    TASK_FIELD_NUMBER: _ClassVar[int]
    NODES_FIELD_NUMBER: _ClassVar[int]
    PARENT_NODES_FIELD_NUMBER: _ClassVar[int]
    COMPILED_GRAPH_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    task: GraphTask
    nodes: _containers.MessageMap[str, GraphRunNode]
    parent_nodes: _containers.MessageMap[str, GraphRunNode]
    compiled_graph: _compiled_graph_pb2.CompiledRecipeGraph
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        task: _Optional[_Union[GraphTask, _Mapping]] = ...,
        nodes: _Optional[_Mapping[str, GraphRunNode]] = ...,
        parent_nodes: _Optional[_Mapping[str, GraphRunNode]] = ...,
        compiled_graph: _Optional[
            _Union[_compiled_graph_pb2.CompiledRecipeGraph, _Mapping]
        ] = ...,
    ) -> None: ...

class GraphRunNode(_message.Message):
    __slots__ = (
        "state",
        "execution_ref",
        "start_deadline",
        "started_at",
        "claimed_at",
        "binding",
        "budget_seconds",
        "verified_outputs",
    )
    STATE_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_REF_FIELD_NUMBER: _ClassVar[int]
    START_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    STARTED_AT_FIELD_NUMBER: _ClassVar[int]
    CLAIMED_AT_FIELD_NUMBER: _ClassVar[int]
    BINDING_FIELD_NUMBER: _ClassVar[int]
    BUDGET_SECONDS_FIELD_NUMBER: _ClassVar[int]
    VERIFIED_OUTPUTS_FIELD_NUMBER: _ClassVar[int]
    state: str
    execution_ref: str
    start_deadline: str
    started_at: str
    claimed_at: str
    binding: _struct_pb2.Struct
    budget_seconds: int
    verified_outputs: _containers.RepeatedCompositeFieldContainer[GraphVerifiedOutput]
    def __init__(
        self,
        state: _Optional[str] = ...,
        execution_ref: _Optional[str] = ...,
        start_deadline: _Optional[str] = ...,
        started_at: _Optional[str] = ...,
        claimed_at: _Optional[str] = ...,
        binding: _Optional[_Union[_struct_pb2.Struct, _Mapping]] = ...,
        budget_seconds: _Optional[int] = ...,
        verified_outputs: _Optional[
            _Iterable[_Union[GraphVerifiedOutput, _Mapping]]
        ] = ...,
    ) -> None: ...

class GraphVerifiedOutput(_message.Message):
    __slots__ = ("port", "artifact_type", "file_id", "sha256", "size_bytes")
    PORT_FIELD_NUMBER: _ClassVar[int]
    ARTIFACT_TYPE_FIELD_NUMBER: _ClassVar[int]
    FILE_ID_FIELD_NUMBER: _ClassVar[int]
    SHA256_FIELD_NUMBER: _ClassVar[int]
    SIZE_BYTES_FIELD_NUMBER: _ClassVar[int]
    port: str
    artifact_type: str
    file_id: str
    sha256: str
    size_bytes: int
    def __init__(
        self,
        port: _Optional[str] = ...,
        artifact_type: _Optional[str] = ...,
        file_id: _Optional[str] = ...,
        sha256: _Optional[str] = ...,
        size_bytes: _Optional[int] = ...,
    ) -> None: ...

class JobStatus(_message.Message):
    __slots__ = (
        "request_id",
        "job_id",
        "kind",
        "target_id",
        "state",
        "previous_job_id",
        "created_at",
        "updated_at",
        "execution_backend",
        "code_revision",
        "execution_ref",
        "start_deadline",
        "execution_deadline",
    )
    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    KIND_FIELD_NUMBER: _ClassVar[int]
    TARGET_ID_FIELD_NUMBER: _ClassVar[int]
    STATE_FIELD_NUMBER: _ClassVar[int]
    PREVIOUS_JOB_ID_FIELD_NUMBER: _ClassVar[int]
    CREATED_AT_FIELD_NUMBER: _ClassVar[int]
    UPDATED_AT_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_BACKEND_FIELD_NUMBER: _ClassVar[int]
    CODE_REVISION_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_REF_FIELD_NUMBER: _ClassVar[int]
    START_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    job_id: str
    kind: str
    target_id: str
    state: str
    previous_job_id: str
    created_at: str
    updated_at: str
    execution_backend: str
    code_revision: str
    execution_ref: str
    start_deadline: str
    execution_deadline: str
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        job_id: _Optional[str] = ...,
        kind: _Optional[str] = ...,
        target_id: _Optional[str] = ...,
        state: _Optional[str] = ...,
        previous_job_id: _Optional[str] = ...,
        created_at: _Optional[str] = ...,
        updated_at: _Optional[str] = ...,
        execution_backend: _Optional[str] = ...,
        code_revision: _Optional[str] = ...,
        execution_ref: _Optional[str] = ...,
        start_deadline: _Optional[str] = ...,
        execution_deadline: _Optional[str] = ...,
    ) -> None: ...

class ControllerCommand(_message.Message):
    __slots__ = ("record_workflow_run", "claim_lease", "renew_lease")
    RECORD_WORKFLOW_RUN_FIELD_NUMBER: _ClassVar[int]
    CLAIM_LEASE_FIELD_NUMBER: _ClassVar[int]
    RENEW_LEASE_FIELD_NUMBER: _ClassVar[int]
    record_workflow_run: ControllerRecordWorkflowRun
    claim_lease: ControllerClaimLease
    renew_lease: ControllerRenewLease
    def __init__(
        self,
        record_workflow_run: _Optional[
            _Union[ControllerRecordWorkflowRun, _Mapping]
        ] = ...,
        claim_lease: _Optional[_Union[ControllerClaimLease, _Mapping]] = ...,
        renew_lease: _Optional[_Union[ControllerRenewLease, _Mapping]] = ...,
    ) -> None: ...

class ControllerRecordWorkflowRun(_message.Message):
    __slots__ = ("run_ref",)
    RUN_REF_FIELD_NUMBER: _ClassVar[int]
    run_ref: str
    def __init__(self, run_ref: _Optional[str] = ...) -> None: ...

class ControllerClaimLease(_message.Message):
    __slots__ = ("run_ref", "owner")
    RUN_REF_FIELD_NUMBER: _ClassVar[int]
    OWNER_FIELD_NUMBER: _ClassVar[int]
    run_ref: str
    owner: str
    def __init__(
        self, run_ref: _Optional[str] = ..., owner: _Optional[str] = ...
    ) -> None: ...

class ControllerRenewLease(_message.Message):
    __slots__ = ("owner",)
    OWNER_FIELD_NUMBER: _ClassVar[int]
    owner: str
    def __init__(self, owner: _Optional[str] = ...) -> None: ...

class ControllerReply(_message.Message):
    __slots__ = ("request_id", "recorded", "claim_lease", "renew_lease")
    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    RECORDED_FIELD_NUMBER: _ClassVar[int]
    CLAIM_LEASE_FIELD_NUMBER: _ClassVar[int]
    RENEW_LEASE_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    recorded: bool
    claim_lease: ControllerClaimLeaseReply
    renew_lease: ControllerRenewLeaseReply
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        recorded: _Optional[bool] = ...,
        claim_lease: _Optional[_Union[ControllerClaimLeaseReply, _Mapping]] = ...,
        renew_lease: _Optional[_Union[ControllerRenewLeaseReply, _Mapping]] = ...,
    ) -> None: ...

class ControllerClaimLeaseReply(_message.Message):
    __slots__ = ("expires_at", "reason")
    EXPIRES_AT_FIELD_NUMBER: _ClassVar[int]
    REASON_FIELD_NUMBER: _ClassVar[int]
    expires_at: str
    reason: str
    def __init__(
        self, expires_at: _Optional[str] = ..., reason: _Optional[str] = ...
    ) -> None: ...

class ControllerRenewLeaseReply(_message.Message):
    __slots__ = ("expires_at",)
    EXPIRES_AT_FIELD_NUMBER: _ClassVar[int]
    expires_at: str
    def __init__(self, expires_at: _Optional[str] = ...) -> None: ...

class ReconcileResult(_message.Message):
    __slots__ = ("request_id", "admitted", "slot_busy", "idle", "pending_dispatches")
    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    ADMITTED_FIELD_NUMBER: _ClassVar[int]
    SLOT_BUSY_FIELD_NUMBER: _ClassVar[int]
    IDLE_FIELD_NUMBER: _ClassVar[int]
    PENDING_DISPATCHES_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    admitted: ReconcileAdmitted
    slot_busy: ReconcileSlotBusy
    idle: ReconcileIdle
    pending_dispatches: _containers.RepeatedCompositeFieldContainer[
        ReconcilePendingDispatch
    ]
    def __init__(
        self,
        request_id: _Optional[str] = ...,
        admitted: _Optional[_Union[ReconcileAdmitted, _Mapping]] = ...,
        slot_busy: _Optional[_Union[ReconcileSlotBusy, _Mapping]] = ...,
        idle: _Optional[_Union[ReconcileIdle, _Mapping]] = ...,
        pending_dispatches: _Optional[
            _Iterable[_Union[ReconcilePendingDispatch, _Mapping]]
        ] = ...,
    ) -> None: ...

class ReconcileAdmitted(_message.Message):
    __slots__ = ("job_id", "dispatch_key", "execution_deadline")
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    DISPATCH_KEY_FIELD_NUMBER: _ClassVar[int]
    EXECUTION_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    job_id: str
    dispatch_key: str
    execution_deadline: str
    def __init__(
        self,
        job_id: _Optional[str] = ...,
        dispatch_key: _Optional[str] = ...,
        execution_deadline: _Optional[str] = ...,
    ) -> None: ...

class ReconcileSlotBusy(_message.Message):
    __slots__ = ("holder_job_id",)
    HOLDER_JOB_ID_FIELD_NUMBER: _ClassVar[int]
    holder_job_id: str
    def __init__(self, holder_job_id: _Optional[str] = ...) -> None: ...

class ReconcileIdle(_message.Message):
    __slots__ = ()
    def __init__(self) -> None: ...

class ReconcilePendingDispatch(_message.Message):
    __slots__ = ("job_id", "dispatch_key")
    JOB_ID_FIELD_NUMBER: _ClassVar[int]
    DISPATCH_KEY_FIELD_NUMBER: _ClassVar[int]
    job_id: str
    dispatch_key: str
    def __init__(
        self, job_id: _Optional[str] = ..., dispatch_key: _Optional[str] = ...
    ) -> None: ...
