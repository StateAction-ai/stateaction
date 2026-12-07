# StateAction Protobuf contracts

`recording.proto` defines the binary recording create and seal requests and the
recording success envelope. The recording read endpoint can return that same
envelope. The adapters still enforce the v2 request and response rules,
including required message fields, simulation provenance and bounded file
sizes. Boolean fields use explicit presence so the adapter can distinguish
`false` from omission. Convert file sizes to decimal strings before applying
the existing JSON validation and idempotency rules.

The capture schemas use the unsuffixed `stateaction.capture` package. Buf's
`WIRE` policy checks binary compatibility. Preserve field numbers and types.
Reserve the number and name of any retired field, then regenerate and check
the affected language bindings.

Use the repository's pinned Node, pnpm and Dart toolchains. After a frozen
pnpm install and `dart pub get --enforce-lockfile` in `packages/contracts/dart`,
the TypeScript and Dart bindings can be regenerated and checked offline.

```sh
agent-resource run -- pnpm --filter @stateaction/contracts proto:generate ts
agent-resource run -- pnpm --filter @stateaction/contracts proto:generate dart
agent-resource run -- pnpm --filter @stateaction/contracts proto:check ts
agent-resource run -- pnpm --filter @stateaction/contracts proto:check dart
```

Run Buf against the proto directory from the merge base after this schema
lands. Use a local Git archive of `packages/contracts/proto` extracted into a
temporary directory, then pass its absolute path to the breaking check.

```sh
agent-resource run -- pnpm --filter @stateaction/contracts proto:breaking --against /path/to/base/packages/contracts/proto
```

Legacy JSON clients and error envelopes remain supported during the cutover.

## Stored source manifests

`source.proto` defines the binary source manifest. The server verifies the byte
length and SHA-256 of the stored object before decoding it. Presence is
preserved for optional counters, including a measured zero. Existing journal
entries continue to point to the original manifest bytes.

## Multipart upload control

`upload.proto` defines reservation, plan, part signing, receipts and transitions.
Owner and job uploads share part and response messages. Reservation fields and
authorization are specific to the caller. The Protobuf messages carry byte
counts as unsigned integers. Signature, receipt and idempotency checks use
the same values for both encodings. Part contents still travel through
presigned object-storage PUTs.

## Graph claim and grant

`graph_claim.proto` defines the one-use graph claim. Its five string fields
project to the existing `jobs.graph-claim.v1` validator. The service still
applies the existing authorization and nonce rules to that validated shape.
The binary grant carries the typed task, input files, deadline and upload
capability. The compiled graph and execution binding retain their canonical
value domain so the worker can verify the same hashes after decoding. Legacy
JSON remains supported during rollout.

## Graph node process handoff

`node_process.proto` defines the Python controller and worker process
bootstrap and successful result. Local stdin uses a framed binary bootstrap.
The worker writes a bounded base64 result line that the controller can replay
from the child log. The result embeds the original node receipt bytes.
The local controller also reads historical JSON result lines.

Modal keeps its single string argument, call identity, exit status, and
bounded zlib result carrier. A controller can enable the framed argument for
verified function definition digests listed in
`STATEACTION_MODAL_NODE_PROTOBUF_DEFINITIONS` (comma-separated SHA-256 hex).
Only list definitions whose worker image has passed the binary handoff test.
Other definitions receive the historical JSON argument, and in-flight JSON
results stay readable. Bootstrap capabilities travel only in the existing
private SDK argument and worker stdin.

Deploy the controller that can read binary receipt results before updating
Modal function definitions to the new worker image. That image can emit a
binary node receipt inside the legacy SDK result envelope. Keep the updated
controller available for in-flight calls pinned to those definitions.

## Python generation

The Python bindings include graph claims and grants in
`stateaction_contracts.graph_claim_pb2` and upload control in
`stateaction_contracts.upload_pb2`. The lockfile pins Protobuf 7.36.2 for
runtime use. The separate `proto` dependency group pins grpcio-tools 1.86.0
(libprotoc 35.1) for the checked-in Python module and its type stub. Ruff
0.17.3 formats those outputs during regeneration. After installing the group,
the generator uses the local environment with uv's offline and no-sync flags.
The Python wheel cache tracks generated bindings and bundled JSON schemas.
Run a locked sync in the worker project after regenerating its bindings.

```sh
agent-resource run -- uv sync --project packages/contracts/python --locked --group proto
agent-resource run -- pnpm --filter @stateaction/contracts proto:generate python
agent-resource run -- pnpm --filter @stateaction/contracts proto:check python
```

Use the unqualified `proto:generate` or `proto:check` command to run all
languages after both the Dart and Python setups. Dart generates the capture
schemas only. The listed top-level proto paths retain their file identities
under the scoped Buf package-directory lint exception.

## Review write commands

`review_commands.proto` carries the console's three writes: the review decision
(v2 clip route), the caption correction and the segment mark. The server
projects each command to the shape its JSON contract validates, so revision,
digest and selection fencing and replay identity are the same for both
encodings. Only these POST routes accept a protobuf body. Success replies are
`ReviewCommandSuccess`; problem replies stay JSON. TypeScript bindings only.

## Media grants

`media_grant.proto` carries the short-lived read URL for review video
(`recording_mp4`, `clip_mp4`) and clip reads (`viewer_rrd`, `thumbnail_jpeg`).
A request names only a role; authorization, selection pinning and expiry are
the same for both encodings. Problem replies stay JSON, media bytes go straight
to the signed URL, and public direct media uses no grant. TypeScript only.
