# Clip artifacts and portable reader (SA-31)

Scope: initial processing only: video decode, CPU hand pose, the formats needed to review it, and a Rerun preview. No geometry, depth, mesh, Lance, legacy SDK or whole-recording arrays. Code lives in `workers/processing/src/stateaction_processing/artifact_*.py` and stacks on SA-29 (`FrameStream`) and SA-30 (`HandInferencer`).

## Flow

```
FrameStream (1 decode/frame) -> HandInferencer (1 inference/frame) -> ClipWriter -> OutputSink.put(file)
                                                                      ... end of source ...
              FrameStream.require_accepted() -> manifest built + contract-validated -> OutputSink.seal(manifest)
```

- **Sharding.** A clip starts at an actual IDR and is cut at the first IDR at or after `clip_target_seconds` (30 s) or `clip_target_frames` (3000). If no IDR arrives before 60 s or `clip_max_frames` (3600) the job fails (`E_NO_IDR_WITHIN_CLIP_CEILING`); it never repairs, transcodes or restarts mid-GOP. The last clip ends at end of stream. Clip IDs and file IDs are job-scoped UUIDv5 values; clip ordinals are contiguous from 0.
- **Bounds.** One decoder (max 4 pending AUs), one clip's arrays/files alive, encoder queue ≤ 4, active-clip scratch ≤ 768 MiB, RRD ≤ 128 MiB, hand JSON ≤ 16 MiB (contract maximum). A closed clip is handed to the sink and its scratch copy deleted before the next clip is written.
- **Provisional until accepted.** Files reach the sink as soon as their clip closes, but nothing is complete until the whole source passed footer/CRC/SHA-256/Close checks and the decoder flushed. Only then is `result-manifest.json` written and passed to `seal()`, strictly last, after every file it lists was closed and hashed. Any error calls `abort()`. A prefix without a manifest is an incomplete result and the reader refuses it.
- **No overwrite.** `LocalDirectorySink` needs a fresh (absent or empty) prefix and places files with exclusive create. A retry uses a new prefix.
- **Uploader seam and identities.** The backend output protocol (SA-28) is not implemented. `OutputSink` (`put`, `seal`, `abort`) or `CallbackSink` is the interface a multipart uploader implements later. `put` receives each closed, hashed file and must return an `OutputReceipt` (store-selected immutable `file_id`, role, size, SHA-256); the exporter rejects a receipt that differs from the file and the manifest cites the receipt ids, so server-reserved random ids flow through unchanged. Production calls must supply `recording_id` and `source_file_id` (`E_IDENTITY_REQUIRED` otherwise); the native capture recording id is kept separately in the `source_accepted` check. `LocalDirectorySink` and the offline CLI use synthetic deterministic fixture ids and the manifest says so in `limitations`. Clip ids are job-scoped UUIDv5 values. This PR does not claim atomic database acceptance.

## Per-clip files (`clips/NNN/`)

| File                     | Contents                                                                                                                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rgb.mp4`                | Original Annex B access units muxed unchanged: no decode, no encode, no frame-rate conversion. Packet PTS = DTS = `clip_pts` in 1/1,000,000. Demux-checked after writing: PTS and VCL NAL bytes equal the source.                                             |
| `hand-arrays.npz`        | `image_landmarks_px [F,2,21,2]`, `image_landmarks_mask`, `model_relative_joints [F,2,21,3]`, `model_relative_mask`, `hand_detected [F,2]`, `handedness_score`, `handedness` (int8: 0 left, 1 right, −1 none), `frame_index`. NaN + `False` mask where absent. |
| `hand-observations.json` | Binary `stateaction.hand_observations` for new exports. The v1 document retains the clip and frame indices, 2D and 3D landmarks, masks, handedness, and explicit unknown visibility.                                                                          |
| `frame-map.json`         | Binary `stateaction.frame_map` for new exports. Both it and historical JSON preserve the native frame ID, clock and timestamp, source PTS, clip-relative PTS, raster, transform and timing verification.                                                      |
| `thumbnail.jpg`          | First frame, ≤ 320 px (software MJPEG).                                                                                                                                                                                                                       |
| `viewer.rrd`             | Customer-safe Rerun 0.41.0 spatial proxy (below).                                                                                                                                                                                                             |

The standalone exporter writes its original JSON manifest. Graph jobs store
binary `stateaction.processing_result` under the existing
`result-manifest.json` slot. The acceptance service checks the stored length
and SHA-256 before decoding, then verifies the result against the graph and
its output inventory. A graph job with an existing JSON reservation finishes
with the bytes it reserved.

New clip plans use `stateaction.clip-plan` under their existing output slots.
The graph result embeds the decoded plan. Child jobs pin the SHA-256 of the
original clip-plan object, which can be binary or historical JSON.

## Customer-safe RRD

Allowlist: `/rgb` (H.264 `VideoStream`), `/rgb/hands/{hand0,hand1}` (image-pixel joints and bones), `/model_relative_3d/{hand0,hand1}` (explicitly model-relative) and `/notes`. Entities are detector slots in detection order, never handedness: the model can label two hands the same side, so side-keyed entities would overwrite one another. Both slots are cleared every frame, and the raw model label/score per slot is logged to `/notes/handedness` annotated as a mirrored-input assumption with unknown capture mirror. No MCAP, sensor, QC, internal-note or other clip data; hiding entities is not relied on.

Each RRD video sample is encoded by libx264 from the already-decoded RGB pixels. Source H.264 ancillary data, including SEI user data, stays out of the RRD. The separate native MP4 mux still receives the original access units. An even raster within 1280×720 (or 720×1280 in portrait) keeps its original dimensions. Larger rasters are downscaled, and dimensions are aligned to even values for yuv420p. Overlays follow the same scale, which is also logged to the notes entity. The proxy preserves each frame's microsecond clip PTS and uses a keyframe interval of 30, no B-frames, and explicit frame-rate and bitrate controls. The manifest check `proxy_rrd_bounds` records the configured raster limits and the count of re-encoded clips.

Every output is scanned for the home directory, user name, host name, source/output/scratch paths before being handed on. Timelines: `clip_time` (duration = `clip_pts`) and `source_frame` (original id).

## CLI and reader

```sh
cd workers/processing
uv run --locked python -m stateaction_processing.artifact_cli export SOURCE.mcap --out NEWPREFIX \
    --source-manifest-sha256 HEX [--job-id UUID] [--expected-source-sha256 HEX]
uv run --locked python -m stateaction_processing.artifact_cli read NEWPREFIX --verify-mp4 --json
```

`export` needs `--source-manifest FILE` (hashed) or `--source-manifest-sha256`; the source manifest is not fabricated. The reader (`artifact_reader.py`) verifies every listed byte and rejects unlisted files. It uses the generated Python contracts to decode binary artifacts, then exposes `arrays()`, `frame_map()`, `timestamps()`, `hand_observations()`, `provenance`, `verify_roundtrip()` and `verify_mp4()`.

Hand observations retain the `hand_observations_json` role and the legacy
`clips/NNN/hand-observations.json` and `nodes/<node>/observations_<n>.json`
slots. The same SQL slot checks and acceptance manifest matching apply. The
binary schema keeps missing landmarks distinct from coordinates of zero and
keeps model-relative and camera-metric references distinct. The v1 validation
rules still enforce finite coordinates, masks, frame order and visibility.
Worker readers and the review API check the sealed bytes before using their
contents. The media broker never grants the raw observations object.

The frame map retains the `frame_map_json` role and legacy filename because
output validation matches the manifest's `relative_path` to the sealed slot.
The legacy path is `clips/NNN/frame-map.json`. Graph receipts use
`nodes/<node>/frame_map_<n>.json`. Both suffixes are enforced by the slot
rules in `025_recipe_graph.sql` and by the acceptance manifest check. The
processor hashes the binary bytes it writes. Review and recovery use the
sealed size and digest, so published JSON files and provenance keep their
recorded identities. The manifest's `frame_map_schema` still identifies the
logical v1 document used for validation. The binary message identifies its
encoding with the unsuffixed `stateaction.frame_map` kind.

Deploy the dual readers before the binary writer. The worker's artifact
reader, graph output validation and cached-import preparation accept both
encodings. The browser gets a derived hand-frames JSON view from the review
API. The media broker does not grant direct reads of frame maps. Cached
import still derives private object metadata from the slot suffix. Frame-map
readers select the decoder from the stored bytes. The landing demo keeps its
own static hand-frame asset.

## Recipe seal: review video, hand presence and `processing-result.v3` (SA-92)

Live segment outputs keep the `segments_json` role and `segments.json`
slot for both the whole-recording stage runner and graph node receipts. SQL
slot rules in `011_stage_runs.sql` and `025_recipe_graph.sql` pin those
names. New writes use the typed `stateaction.segments` Protobuf. Readers
validate its projection as the same v1 document and accept historical v1
JSON. Cached-import v2 documents remain JSON with their original bytes.

Caption workers pin the exact stored segments digest and consume the v1
projection. FLORA's own JSON inputs, outputs and replay evidence stay in
their native format. Review and rerun readers verify the sealed bytes and
preserve failed-window indices, errors and spans. Browser annotation JSON
and its static demo retain their existing shape.

New captions use the typed `stateaction.captions` Protobuf at the existing
`captions_json` role and `captions.json` slot. The schema reuses the segment
producer and scalar types. Rows reference segment IDs and carry one outcome
with caption text and derived fields for a complete row or an error code for
a failed or not-captioned row. The exact stored segments digest stays in the
header. Review and caption download routes return normalized JSON. Historical
v1 captions and cached-import v2 captions remain readable as JSON. Deploy
the dual readers before the writer.

New hand-presence outputs use the typed `stateaction.hand_presence`
Protobuf. The stage slot `hand-presence.json`, graph slot
`hand_presence.json`, and role `hand_presence_json` remain as pinned in
`011_stage_runs.sql` and `025_recipe_graph.sql`. Both lanes preserve exact
frame indices, timestamps and the end-of-stream marker. Acceptance, review
and stage reruns verify the original size and SHA-256 before decoding.
Review estimates FPS from frame counts and timestamps and masks failed
evidence. Search marks an interval as no-hand when both lanes explicitly
report no hand. The browser receives the normalized JSON projection.
Historical v1 and cached-import v2 JSON stay readable, and the local demo
keeps its own fixture. Deploy the dual readers before the writer.

With a recipe, `hand_pose_cpu_v1` is the last stage and seals the job; without one nothing below runs and the output is the unchanged `processing-result.v2` path. The bootstrap of the stage carries `stage: "hand_pose"`, `module`, `recipeSha256` and `priorStages` (the server rows of `segment` and `caption`: state, error code, counts and every completed file with its slot, role, size and SHA-256). The worker takes the recipe from `task-input.v3` after the claim and refuses a digest, module or stage mismatch.

In the same single pass that writes the clips (`artifact_export.export_artifacts(seal=...)`, `artifact_seal.py`) it also writes:

- `recording.mp4` (role `recording_mp4`): every access unit of the recording remuxed natively, verified by demuxing (PTS and VCL NAL bytes) like a clip's `rgb.mp4`. No decode, no encode, no frame-rate conversion.
- `hand-presence.json` (`hand-presence.v1`, role `hand_presence_json`): run-length left and right lanes over every frame. `present`, `no_hand` (an explicit result) and `failed` (no inference result) are separate states; the model thresholds are only recorded.

The clip files keep their 60 s ceiling and six roles per clip. The result is `processing-result.v3`: `outputs` lists every completed output of the job (earlier-stage files included), `nodes[]` has one node per stage copied from the server rows (a failed or `not_run` stage appears as such, its files absent or present as diagnostics, never an empty success), and `hand_pose` lists its own files. The worker then closes the inventory and posts the candidate as before. A stage `receipt.json` is not a job output: the server keeps it on the stage run, and a file no node can name would block the seal.

## Not covered

Backend multipart output/acceptance (SA-28), failure manifests (the backend protocol owns them), sensor-evidence files (no output role exists in the frozen contract), physical-phone/hardware-encoder qualification, 100 GiB or two-hour runs, accuracy or metric claims, and hosted CI (billing-blocked). Crop, rotation and mirror of the capture raster remain unknown in contract v1.

The proxy encoder explicitly configures a nominal 30 fps for libx264 rate control while retaining each frame's exact microsecond PTS; it never resamples the source. A microsecond time base without a nominal rate caused near-grey proxies despite successful decoding. The regression check encodes/decodes coloured moving frames with irregular PTS and compares actual pixels, in addition to the real browser overlay check.

## Transient libav EAGAIN (SA-131)

swscale (`VideoFrame.reformat` and `to_ndarray`) starts its own worker threads. When the host or cgroup cannot create a thread (`pthread_create` EAGAIN, for example low `RLIMIT_NPROC` or a full pids cgroup), PyAV raises `av.error.BlockingIOError` ([Errno 11]) and, before this change, the whole hand-pose seal failed (seen in 3 of 11 seed runs in the SA-96 review). All swscale conversions in the export and decode path (`libav_retry.py`: proxy yuv420p, thumbnail, decoded H.264 and JPEG frames to RGB) now pin `threads=1` and retry EAGAIN up to 5 attempts with 50/100/200/400 ms backoff. The thumbnail MJPEG encoder also pins `thread_count=1`. Only pure conversions of an intact frame are retried. Stateful codec send/receive calls are never replayed, so an EAGAIN inside the decoder itself still fails as `decode_failed`.

A persistent EAGAIN raises `LibavTransientError` (receipt code `libav_eagain`) with the libav message and the attempt count in the exception text. It is a failed result, never an empty or skipped frame. Reproduce: set `RLIMIT_NPROC` to 1 after importing, then encode (old code failed 20/20, new code 0/20).
