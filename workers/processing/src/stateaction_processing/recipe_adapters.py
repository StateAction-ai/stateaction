import hashlib
import os
from pathlib import Path
from typing import Any

from stateaction_contracts import request_sha256
from stateaction_contracts.captions import encode_captions
from stateaction_contracts.frame_map import read_frame_map
from stateaction_contracts.recipe_graph import read_json, require
from stateaction_contracts.segments import (
    MAX_BYTES as MAX_SEGMENTS_BYTES,
)
from stateaction_contracts.segments import (
    encode_segments,
    validate_segments,
)

from .artifact_types import Attestation, ExportContext, LocalDirectorySink
from .clip_plan import prepare_passthrough
from .flora_adapter import canonical_bytes
from .source_range import ClipBinding
from .stage_media import remux_source


def plan_source(
    request: dict[str, Any], source: Path, scratch: Path
) -> tuple[dict[str, Any], Path]:
    video = scratch / "recording.mp4"
    with source.open("rb") as raw:
        plan = prepare_passthrough(
            raw,
            video,
            recording_id=request["recordingId"],
            plan_version=1,
            source_manifest_sha256=request["sourceManifestSha256"],
            expected_source_sha256=request["sourceSha256"],
            expected_profile=request["rgbProfile"],
        )
    return plan, video


def _run_hand_export(
    request: dict[str, Any],
    source: Path,
    clip: ClipBinding,
    scratch: Path,
    *,
    inferencer_override: Any = None,
    hand_producer: dict[str, Any] | None = None,
) -> tuple[dict[str, Path], dict[str, int], dict[str, Any]]:
    from .artifact_export import export_artifacts
    from .artifact_seal import SealPlan

    binding = request["binding"]
    context = ExportContext(
        job_id=request["jobId"],
        recording_id=request["recordingId"],
        source_file_id=request["sourceFileId"],
        source_manifest_sha256=request["sourceManifestSha256"],
        expected_source_sha256=request["sourceSha256"],
        code_revision=binding["codeRevision"],
        image_spec_sha256=binding["imageSha256"],
        profile_revision=request.get("profileRevision", "recipe-node-v2"),
        attestation=Attestation(request["claimRef"], request["rgbProfile"], None),
    )
    sink = LocalDirectorySink(scratch / "export", request["jobId"])
    with source.open("rb") as raw:
        result = export_artifacts(
            raw,
            sink,
            context,
            scratch_dir=scratch / "export-work",
            seal=SealPlan(
                recipe_id=request.get("recipeRef", "node_worker@1"),
                recipe_sha256=request["recipeSha256"],
                hand_module=request["module"],
                hand_params_sha256=request_sha256({}),
                prior=(),
                prepare_only=True,
                clip=clip,
                hand_producer=hand_producer,
            ),
            inferencer_override=inferencer_override,
        )
    maps = [
        sink.root / item.relative_path
        for item in result.outputs
        if item.role == "frame_map_json"
    ]
    require(bool(maps), "hand_output_inventory")
    first = read_frame_map(maps[0])["rows"][0]
    last = read_frame_map(maps[-1])["rows"][-1]
    require(
        result.frames == clip.source_range.frame_count
        and (first["source_frame_id"], result.clips[0]["source_start_ns"]) == clip.first
        and (last["source_frame_id"], result.clips[-1]["source_end_ns"]) == clip.last,
        "clip_source_mismatch",
    )
    roles = {
        "hand_observations_json": "observations",
        "frame_map_json": "frame_map",
        "hand_arrays_npz": "arrays",
        "viewer_rrd": "rrd",
        "clip_mp4": "rgb",
        "thumbnail_jpeg": "thumbnail",
    }
    files: dict[str, Path] = {}
    for item in result.outputs:
        if item.role == "hand_presence_json":
            files["hand_presence"] = sink.root / item.relative_path
        elif item.role in roles and item.clip_ordinal is not None:
            role = roles[item.role]
            files[f"{role}_{item.clip_ordinal}"] = sink.root / item.relative_path
    require(len(files) == len(result.clips) * len(roles) + 1, "hand_output_inventory")
    metadata = {
        key: result.manifest[key]
        for key in (
            "provenance",
            "checks",
            "verified_sources",
            "clips",
            "limitations",
            "metric_accuracy_validated",
            "attestation",
            "simulation",
        )
        if key in result.manifest
    }
    for chunk in metadata["clips"]:
        chunk.pop("files", None)
    return files, {"frames": result.frames, "chunks": len(result.clips)}, metadata


def hand_pose(
    request: dict[str, Any], source: Path, clip: ClipBinding, scratch: Path
) -> tuple[dict[str, Path], dict[str, int], dict[str, Any]]:
    from . import hand_model

    binding = request["binding"]
    require(
        binding.get("modelSha256") == hand_model.PINS["sha256"],
        "hand_model_pin_mismatch",
    )
    return _run_hand_export(request, source, clip, scratch)


VIDIHAND2_WEIGHTS_REV = "5117c7a34939cd6a2af0da12859237a38ede4276"
VIDIHAND2_VDM_SHA256 = (
    "8767174a11122c669912c523bc2245d285065b83cc7cc7d88478515f7c788e3b"
)


def hand_pose_vidihand2(
    request: dict[str, Any],
    source: Path,
    clip: ClipBinding,
    scratch: Path,
    *,
    runner: Any = None,
) -> tuple[dict[str, Path], dict[str, int], dict[str, Any]]:
    """Run `hand_pose_vidihand2@1` via Option A: extract admitted clip range -> py3.10
    ViDiHand2 runner -> `export_artifacts` emitting the exact `hand_pose@2` inventory
    swappable with `hand_pose_cpu@1` (SA-169)."""
    from .hand_metric_adapter import Vidihand2HandInferencer, run_vidihand2_subprocess
    from .hand_metric_extract import extract
    from .hands import HandInferenceError

    binding = request["binding"]
    require(
        binding.get("modelSha256") == VIDIHAND2_VDM_SHA256
        and binding.get("modelRevision") == VIDIHAND2_WEIGHTS_REV,
        "hand_model_pin_mismatch",
    )
    extract_dir = scratch / "vidihand2-extract"
    metric_out_dir = scratch / "vidihand2-out"
    with source.open("rb") as raw:
        extract(
            raw,
            extract_dir,
            source_profile=request.get("rgbProfile"),
            source_range=clip.source_range,
        )
    if runner is not None:
        npz_path, json_path = runner(extract_dir, metric_out_dir)
    elif binding.get("mode") == "local_replay":
        replay_root = os.environ.get("STATEACTION_REPLAY_DIR") or ""
        require(bool(replay_root), "vidihand2_replay_dir_missing")
        replay_dir = Path(replay_root) / request["sourceSha256"] / "vidihand2"
        npz_path = replay_dir / "hand-metric.npz"
        json_path = replay_dir / "hand-metric.json"
        require(npz_path.is_file() and json_path.is_file(), "vidihand2_replay_missing")
    else:
        npz_path, json_path = run_vidihand2_subprocess(extract_dir, metric_out_dir)

    metric_prov = read_json(json_path, 16 * 1024**2)
    if metric_prov.get("calibration_tier") == "none":
        raise HandInferenceError("E_VIDIHAND2_NO_CALIBRATION", "no calibration or DA3")
    if int(metric_prov.get("chunk_failure_count", 0)) > 0:
        raise HandInferenceError(
            "E_VIDIHAND2_CHUNK_FAILURE", metric_prov.get("chunk_failure_count")
        )
    observed_raw = request.get("observedGpu")
    if observed_raw is None:
        gpu_from_prov = metric_prov.get("gpu_name")
        observed_gpu: str | None = (
            str(gpu_from_prov)
            if isinstance(gpu_from_prov, str)
            and gpu_from_prov not in ("", "none", "cpu_or_fake")
            else None
        )
    else:
        observed_gpu = str(observed_raw)
    hand_producer = {
        "stage": "hand_pose",
        "module_id": "hand_pose_vidihand2",
        "module_version": 1,
        "model_name": "vidihand2",
        "model_revision": VIDIHAND2_WEIGHTS_REV,
        "weights_sha256": VIDIHAND2_VDM_SHA256,
        "quant": None,
        "prompt_sha256": None,
        "params_sha256": request_sha256({}),
        "decoding_params": {
            "mode": str(metric_prov.get("mode", "autoregressive")),
            "decode": str(metric_prov.get("decode", "clip")),
            "chunk_size": int(metric_prov.get("chunk_size", 900)),
            "overlap": int(metric_prov.get("overlap", 84)),
        },
        "engine": {"name": "vidihand2", "version": "23cf80c"},
        "gpu": {"requested_type": "H100", "observed_type": observed_gpu},
    }
    return _run_hand_export(
        request,
        source,
        clip,
        scratch,
        inferencer_override=Vidihand2HandInferencer(npz_path, json_path),
        hand_producer=hand_producer,
    )


def run_flora(
    request: dict[str, Any],
    node: dict[str, Any],
    source: Path,
    clip: ClipBinding,
    segment_files: dict[str, Path],
    scratch: Path,
) -> tuple[dict[str, Path], dict[str, int]]:
    from .modules import resolve
    from .modules.flora import run_caption_vllm, run_segment_vllm
    from .modules.replay import run_caption, run_segment
    from .stage_docs import StageContext

    caption = node["module"] == "flora_captioner_vllm_fp8@1"
    stage, replay_id = (
        ("caption", "replay_captioner") if caption else ("segment", "replay_segmenter")
    )
    binding = request["binding"]
    replay = binding["mode"] == "local_replay"
    module_id = replay_id if replay else node["module"].partition("@")[0]
    video = scratch / "recording.mp4"
    with source.open("rb") as raw:
        frames = remux_source(
            raw,
            video,
            expected_profile=request["rgbProfile"],
            source_range=clip.source_range,
        )
    require(
        frames.source_sha256 == request["sourceSha256"]
        and (frames.frame_ids[0], frames.timestamps_ns[0]) == clip.first
        and (frames.frame_ids[-1], frames.timestamps_ns[-1]) == clip.last,
        "clip_source_mismatch",
    )
    document, digest, native_digest = None, None, None
    if caption:
        segments = segment_files["segments"]
        with segments.open("rb") as stored_segments:
            wire = stored_segments.read(MAX_SEGMENTS_BYTES + 1)
        checked = validate_segments(wire)
        document = checked.value
        require(
            checked.valid
            and isinstance(document, dict)
            and document["recording_id"] == request["recordingId"]
            and document["source_manifest_sha256"] == request["sourceManifestSha256"],
            "segments_identity_invalid",
        )
        if replay:
            provenance = read_json(segment_files["replay_provenance"], 16 * 1024**2)
            native_digest = provenance["replayed_from"]["native_sha256"]
            require(
                isinstance(native_digest, str)
                and all(
                    row["ext"].get("replayed_from", {}).get("native_sha256")
                    == native_digest
                    for row in document["rows"]
                    if row["status"] == "ok"
                ),
                "replay_provenance_mismatch",
            )
        digest = hashlib.sha256(wire).hexdigest()
    ctx = StageContext(
        stage,
        request["jobId"],
        request["recordingId"],
        request["sourceManifestSha256"],
        request["sourceSha256"],
        module_id,
        1,
        node["params"],
        request_sha256(node["params"]),
        "none" if replay else binding["gpu"],
        frames,
        scratch,
        lambda *_: None,
        lambda _: None,
        video,
        resolve(stage, f"{module_id}@1"),
        document,
        digest,
    )
    if replay:
        result = (
            run_caption(ctx, expected_native_segments_sha256=native_digest)
            if caption
            else run_segment(ctx)
        )
        provenance_file = "replayed_from.json"
        provenance_role = "replay_provenance"
    else:
        result = run_caption_vllm(ctx) if caption else run_segment_vllm(ctx)
        require(result.observed_gpu == request["observedGpu"], "node_gpu_changed")
        provenance_file = "provenance.json"
        provenance_role = "producer_provenance"
    role = "captions" if caption else "segments"
    output = scratch / f"{role}.json"
    output.write_bytes(
        encode_captions(result.document)
        if caption
        else encode_segments(result.document)
    )
    files = {role: output}
    provenance_path = scratch / provenance_file
    provenance_path.write_bytes(result.extra_diagnostics[provenance_file])
    files[provenance_role] = provenance_path
    if result.windows_rows:
        windows = scratch / "windows.json"
        windows.write_bytes(canonical_bytes(result.windows_rows))
        files["windows"] = windows
    return files, result.counts
