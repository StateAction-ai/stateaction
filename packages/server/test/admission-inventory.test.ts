import { fromJson, toBinary } from "@bufbuild/protobuf";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  RecordingSourceSchema,
  requestSha256,
  validateValue,
  type InventoryFile,
  type RecordingSource,
} from "@stateaction/contracts";
import {
  checkSourceDeclaration,
  normalizeSeal,
  sealRequestSha256,
  type DeclarationExpectation,
} from "../src/admission/inventory.js";
import { admissionConfigFromEnv } from "../src/admission/recordings.js";

const sha = (v: string | Uint8Array) =>
  createHash("sha256").update(v).digest("hex");

function fixture() {
  const recordingId = "00000000-0000-4000-8000-000000000001";
  const files: InventoryFile[] = [
    {
      fileId: "00000000-0000-4000-8000-000000000002",
      role: "source_mcap",
      sizeBytes: "100",
      sha256: sha("mcap"),
      required: true,
    },
    {
      fileId: "00000000-0000-4000-8000-000000000003",
      role: "recorder_metadata",
      sizeBytes: "20",
      sha256: sha("meta"),
      required: true,
    },
    {
      fileId: "00000000-0000-4000-8000-000000000004",
      role: "calibration",
      sizeBytes: "30",
      sha256: sha("cal"),
      required: false,
    },
  ];
  const doc = {
    schema: "stateaction.recording_source.v1",
    recording_id: recordingId,
    client_recording_id: "00000000-0000-4000-8000-000000000005",
    owner_user_id: "ba_owner:1",
    capture_format: "stateaction.capture.v1",
    rgb_profile: "h264_mcap_v1",
    capture_config_sha256: sha("config"),
    close_status: "closed_after_recovery",
    files: files.map((f) => ({
      file_id: f.fileId,
      role: f.role,
      required: f.required,
      size_bytes: f.sizeBytes,
      sha256: f.sha256,
    })),
    clock_domains: ["android.elapsed_realtime"],
    channels: [
      {
        topic: "/camera/rgb",
        message_encoding: "protobuf",
        schema_name: "foxglove.CompressedVideo",
        clock_domain: "android.elapsed_realtime",
        message_count: "3",
      },
    ],
    counts: {
      video_frames: "3",
      dropped_video_frames: "1",
      motion_events: "0",
    },
    collection_permission_ref: "pilot-2026-11",
    source_verification: "pending",
  };
  const bytes = Buffer.from(JSON.stringify(doc));
  const manifest: InventoryFile = {
    fileId: "00000000-0000-4000-8000-000000000006",
    role: "source_manifest",
    sizeBytes: String(bytes.byteLength),
    sha256: sha(bytes),
    required: true,
  };
  const expect: DeclarationExpectation = {
    recordingId,
    clientRecordingId: doc.client_recording_id,
    ownerUserId: doc.owner_user_id,
    captureFormat: doc.capture_format,
    rgbProfile: doc.rgb_profile,
    sourceManifestSha256: manifest.sha256,
    sizeBytes: manifest.sizeBytes,
    permissionRef: doc.collection_permission_ref,
    seal: [manifest, ...files],
    supportedRgbProfiles: ["h264_mcap_v1"],
  };
  return { doc, bytes, expect, files, manifest };
}

test("seal digest is canonical and independent of inventory order and key order", () => {
  const { files, manifest } = fixture();
  const a = [manifest, ...files];
  const b = [...a].reverse().map((f) => ({
    required: f.required,
    sha256: f.sha256,
    sizeBytes: f.sizeBytes,
    role: f.role,
    fileId: f.fileId,
  }));
  assert.equal(sealRequestSha256(a), sealRequestSha256(b));
  assert.deepEqual(
    normalizeSeal(b).map((f) => f.fileId),
    [...a.map((f) => f.fileId)].sort(),
  );
  assert.equal(
    sealRequestSha256(a),
    requestSha256({ files: normalizeSeal(a) }),
  );
  const changed = a.map((f) =>
    f.role === "calibration" ? { ...f, required: true } : f,
  );
  assert.notEqual(sealRequestSha256(a), sealRequestSha256(changed));
});

test("a valid declaration yields admission evidence", () => {
  const { bytes, expect, files } = fixture();
  const out = checkSourceDeclaration(bytes, expect);
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.evidence.closeStatus, "closed_after_recovery");
  assert.deepEqual(out.evidence.calibrationFileIds, [files[2]!.fileId]);
  assert.equal(out.evidence.channelCount, 1);
});

test("declared counts are independent: more dropped than written frames is valid", () => {
  // Producer semantics (native capture snapshot): written + dropped +
  // unresolved <= acquired, so dropped may exceed written.
  const f = fixture();
  f.doc.counts = {
    video_frames: "2",
    dropped_video_frames: "40",
    motion_events: "9",
  };
  const bytes = Buffer.from(JSON.stringify(f.doc));
  const out = checkSourceDeclaration(bytes, {
    ...f.expect,
    sourceManifestSha256: sha(bytes),
    sizeBytes: String(bytes.byteLength),
  });
  assert.equal(out.ok, true);
});

test("a declaration whose profile differs from the registered recording is a mismatch", () => {
  const f = fixture();
  assert.deepEqual(
    checkSourceDeclaration(f.bytes, {
      ...f.expect,
      rgbProfile: "other_profile",
    }),
    { ok: false, code: "profile_mismatch" },
  );
});

test("declaration defects map to stable codes", () => {
  const cases: [
    string,
    (d: ReturnType<typeof fixture>["doc"]) => void,
    string,
  ][] = [
    [
      "identity",
      (d) => (d.owner_user_id = "someone-else"),
      "identity_mismatch",
    ],
    [
      "permission",
      (d) => (d.collection_permission_ref = "client-ref"),
      "permission_ref_mismatch",
    ],
    ["unclosed", (d) => (d.close_status = "unclosed"), "source_not_closed"],
    [
      "inventory",
      (d) => (d.files[0]!.size_bytes = "101"),
      "seal_reference_mismatch",
    ],
    ["missing", (d) => d.files.pop(), "seal_inventory_incomplete"],
    [
      "schema",
      (d) => Object.assign(d, { unexpected: 1 }),
      "manifest_schema_violation",
    ],
  ];
  for (const [name, mutate, code] of cases) {
    const f = fixture();
    mutate(f.doc);
    const bytes = Buffer.from(JSON.stringify(f.doc));
    const out = checkSourceDeclaration(bytes, {
      ...f.expect,
      sourceManifestSha256: sha(bytes),
      sizeBytes: String(bytes.byteLength),
    });
    assert.deepEqual(out, { ok: false, code }, name);
  }
  const f = fixture();
  assert.deepEqual(
    checkSourceDeclaration(f.bytes, { ...f.expect, supportedRgbProfiles: [] }),
    { ok: false, code: "profile_unsupported" },
  );
  // Re-serialization with the same value is a different stored document.
  const pretty = Buffer.from(JSON.stringify(f.doc, null, 2));
  assert.deepEqual(
    checkSourceDeclaration(pretty, {
      ...f.expect,
      sizeBytes: String(pretty.byteLength),
    }),
    { ok: false, code: "manifest_digest_mismatch" },
  );
  assert.deepEqual(
    checkSourceDeclaration(f.bytes, { ...f.expect, sizeBytes: "1" }),
    { ok: false, code: "manifest_size_mismatch" },
  );
  assert.deepEqual(checkSourceDeclaration(new Uint8Array(1048577), f.expect), {
    ok: false,
    code: "manifest_too_large",
  });
});

function binaryFixture() {
  const f = fixture();
  const document = {
    ...f.doc,
    schema: "stateaction.recording_source.v2",
    counts: {
      ...f.doc.counts,
      dropped_video_frames: "0",
      motion_events: "9007199254740993",
    },
  };
  const source = fromJson(
    RecordingSourceSchema,
    { ...document, kind: "stateaction.recording_source" },
    { ignoreUnknownFields: true },
  );
  return { ...f, document, source };
}

function checkPinnedBytes(bytes: Uint8Array, expect: DeclarationExpectation) {
  const sizeBytes = String(bytes.byteLength);
  const sourceManifestSha256 = sha(bytes);
  return checkSourceDeclaration(bytes, {
    ...expect,
    sizeBytes,
    sourceManifestSha256,
    seal: expect.seal.map((file) =>
      file.role === "source_manifest"
        ? { ...file, sizeBytes, sha256: sourceManifestSha256 }
        : file,
    ),
  });
}

test("stored Protobuf and JSON v2 yield the same admission evidence", () => {
  const { document, source, expect } = binaryFixture();
  const json = checkPinnedBytes(Buffer.from(JSON.stringify(document)), expect);
  assert.ok(json.ok);
  assert.equal(json.evidence.counts.motion_events, "9007199254740993");
  const bytes = toBinary(RecordingSourceSchema, source);
  assert.deepEqual(checkPinnedBytes(bytes, expect), json);
});

test("Protobuf admission checks the original stored length and digest", () => {
  const { source, expect } = binaryFixture();
  const bytes = toBinary(RecordingSourceSchema, source);
  const pinned = {
    ...expect,
    sizeBytes: String(bytes.byteLength),
    sourceManifestSha256: sha(bytes),
  };
  assert.ok(checkSourceDeclaration(bytes, pinned).ok);
  assert.deepEqual(checkSourceDeclaration(bytes.subarray(0, -1), pinned), {
    ok: false,
    code: "manifest_size_mismatch",
  });
  const corrupt = new Uint8Array(bytes);
  corrupt[corrupt.length - 1] = corrupt[corrupt.length - 1]! ^ 1;
  assert.deepEqual(checkSourceDeclaration(corrupt, pinned), {
    ok: false,
    code: "manifest_digest_mismatch",
  });
});

test("unrecognized binary and malformed legacy JSON keep the JSON fallback errors", () => {
  const { document, source, expect } = binaryFixture();
  for (const bytes of [
    Buffer.from("{not valid JSON"),
    Uint8Array.of(0x0a, 0xff),
    toBinary(RecordingSourceSchema, { ...source, kind: "" }),
    toBinary(RecordingSourceSchema, {
      ...source,
      kind: "stateaction.recording_source.v2",
    }),
  ]) {
    assert.deepEqual(checkPinnedBytes(bytes, expect), {
      ok: false,
      code: "manifest_malformed_json",
    });
  }
  assert.deepEqual(
    checkPinnedBytes(
      Buffer.from(
        JSON.stringify({
          ...document,
          schema: "stateaction.recording_source.v3",
        }),
      ),
      expect,
    ),
    { ok: false, code: "manifest_unsupported_version" },
  );
});

test("recognized Protobuf uses the published source validation and rejection codes", () => {
  const cases: [string, (source: RecordingSource) => void, string][] = [
    [
      "missing false flag",
      (s) => {
        delete s.files[2]!.required;
      },
      "manifest_schema_violation",
    ],
    [
      "missing zero counter",
      (s) => {
        delete s.counts!.droppedVideoFrames;
      },
      "manifest_schema_violation",
    ],
    [
      "missing channel count",
      (s) => {
        delete s.channels[0]!.messageCount;
      },
      "manifest_schema_violation",
    ],
    [
      "counter above signed bound",
      (s) => {
        s.counts!.motionEvents = 9223372036854775808n;
      },
      "manifest_schema_violation",
    ],
    [
      "missing permission",
      (s) => {
        s.collectionPermissionRef = "";
      },
      "manifest_schema_violation",
    ],
    [
      "unclosed",
      (s) => {
        s.closeStatus = "unclosed";
      },
      "source_not_closed",
    ],
    [
      "identity",
      (s) => {
        s.ownerUserId = "someone-else";
      },
      "identity_mismatch",
    ],
    [
      "permission",
      (s) => {
        s.collectionPermissionRef = "another-permission";
      },
      "permission_ref_mismatch",
    ],
    [
      "inventory",
      (s) => {
        s.files[0]!.sizeBytes += 1n;
      },
      "seal_reference_mismatch",
    ],
  ];
  for (const [name, mutate, code] of cases) {
    const { source, expect } = binaryFixture();
    mutate(source);
    assert.deepEqual(
      checkPinnedBytes(toBinary(RecordingSourceSchema, source), expect),
      { ok: false, code },
      name,
    );
  }
});

test("stored Protobuf retains the v2 simulator and ROS channel evidence", () => {
  const f = binaryFixture();
  const simulation = {
    schema: "stateaction.simulation_provenance.v1",
    qualification: "simulation_only",
    mapped_timeline_semantics: "simulation_transport_only",
    production_qualified: false,
    provenance: {
      camera: { status: "known", label: "android-emulator-virtualscene" },
      encoder: { status: "unknown" },
      clock: { status: "known", label: "host-receipt-transport-only" },
    },
  };
  const document = {
    ...f.document,
    rgb_profile: "h264_mcap_simulation_v1",
    simulation,
    channels: [
      {
        ...f.document.channels[0]!,
        message_encoding: "cdr",
        schema_name: "geometry_msgs/msg/PoseStamped",
      },
    ],
  };
  const expect = {
    ...f.expect,
    rgbProfile: document.rgb_profile,
    supportedRgbProfiles: [document.rgb_profile],
  };
  const source = fromJson(
    RecordingSourceSchema,
    { ...document, kind: "stateaction.recording_source" },
    { ignoreUnknownFields: true },
  );
  const json = checkPinnedBytes(Buffer.from(JSON.stringify(document)), expect);
  assert.ok(json.ok);
  assert.deepEqual(
    checkPinnedBytes(toBinary(RecordingSourceSchema, source), expect),
    json,
  );
  assert.deepEqual(
    checkPinnedBytes(toBinary(RecordingSourceSchema, source), {
      ...expect,
      supportedRgbProfiles: [],
    }),
    { ok: false, code: "profile_unsupported" },
  );
  delete source.simulation!.productionQualified;
  assert.deepEqual(
    checkPinnedBytes(toBinary(RecordingSourceSchema, source), expect),
    {
      ok: false,
      code: "manifest_schema_violation",
    },
  );
});

test("admission settings are explicit configuration", () => {
  assert.deepEqual(
    admissionConfigFromEnv({
      PROCESSING_PROFILE_REVISION: "p1",
      SUPPORTED_RGB_PROFILES: "h264_mcap_v1",
    }),
    {
      processingProfileRevision: "p1",
      supportedRgbProfiles: ["h264_mcap_v1"],
    },
  );
  assert.throws(
    () => admissionConfigFromEnv({}),
    /PROCESSING_PROFILE_REVISION/,
  );
  assert.throws(
    () => admissionConfigFromEnv({ PROCESSING_PROFILE_REVISION: "p1" }),
    /SUPPORTED_RGB_PROFILES/,
  );
  assert.throws(
    () =>
      admissionConfigFromEnv({
        PROCESSING_PROFILE_REVISION: "p1",
        SUPPORTED_RGB_PROFILES: "mp4",
      }),
    /SUPPORTED_RGB_PROFILES/,
  );
});

test("the published registration response wraps the unchanged recording.v1 shape", () => {
  const recording = {
    recordingId: randomUUID(),
    clientRecordingId: randomUUID(),
    ownerUserId: "ba_owner",
    status: "registered",
    createdAt: "2026-11-01T12:00:00.000000Z",
    files: [],
    missingRequiredRoles: [
      "source_manifest",
      "source_mcap",
      "recorder_metadata",
    ],
  };
  assert.equal(validateValue("http.recording.v1", recording).valid, true);
  const response = { recording, collectionPermissionRef: "pilot-1" };
  assert.equal(
    validateValue("http.recording-registration.v1", response).valid,
    true,
  );
  // A client cannot smuggle authority, and the ref is a revision label.
  for (const bad of [
    { recording },
    { ...response, permissionGranted: true },
    { ...response, collectionPermissionRef: "any text" },
  ])
    assert.equal(
      validateValue("http.recording-registration.v1", bad).valid,
      false,
    );
});
