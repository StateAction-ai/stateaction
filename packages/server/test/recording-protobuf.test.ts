import {
  create,
  fromBinary,
  toBinary,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import {
  RecordingCreateSchema,
  RecordingSealSchema,
  RecordingSuccessSchema,
  requestSha256,
} from "@stateaction/contracts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeRecordingCreate,
  decodeRecordingSeal,
  encodeRecordingSuccess,
} from "../src/admission/recording-protobuf.js";
import type { SimulatedRecording } from "../src/admission/recordings.js";

const clientRecordingId = "0d9e8f7a-1b2c-4d3e-8f4a-5b6c7d8e9f00";
const startedAt = "2026-11-02T08:00:00.123456789Z";
const createInput = {
  clientRecordingId,
  captureFormat: "stateaction.capture.v1",
  rgbProfile: "h264_mcap_simulation_v1",
  startedAt,
  device: {
    model: "Android emulator",
    osVersion: "Android 15",
    appVersion: "0.1.0+7",
  },
} as const;
const simulation = {
  qualification: "simulation_only",
  mappedTimelineSemantics: "simulation_transport_only",
  productionQualified: false,
  provenance: {
    camera: { status: "known", label: "android-emulator-virtualscene" },
    encoder: { status: "unknown" },
    clock: { status: "known", label: "host-receipt-transport-only" },
  },
} as const;
const legacySimulation = {
  schema: "stateaction.simulation_provenance.v1",
  ...simulation,
} as const;

test("the simulation projection preserves the JSON v2 registration digest", () => {
  const bytes = toBinary(
    RecordingCreateSchema,
    create(RecordingCreateSchema, { ...createInput, simulation }),
  );
  const withUnknownField = Uint8Array.from([...bytes, 0x78, 0x01]);
  const expected = requestSha256({
    schema: "stateaction.recording_create.v2",
    ...createInput,
    simulation: legacySimulation,
  });
  assert.equal(
    requestSha256(decodeRecordingCreate(withUnknownField)),
    expected,
  );
});

test("simulation production qualification must be explicitly false", () => {
  const { productionQualified: _, ...incomplete } = simulation;
  for (const invalid of [
    incomplete,
    { ...simulation, productionQualified: true },
  ]) {
    const bytes = toBinary(
      RecordingCreateSchema,
      create(RecordingCreateSchema, { ...createInput, simulation: invalid }),
    );
    assert.throws(() => decodeRecordingCreate(bytes), /schema_violation/);
  }
});

test("seal projection preserves decimal byte counts and explicit false", () => {
  const files = [
    {
      fileId: "7c2d3e4f-5061-4728-9bac-1d2e3f4a5b6c",
      role: "source_mcap",
      sizeBytes: 107374182400n,
      required: true,
    },
    {
      fileId: "8d3e4f50-6172-4839-acbd-2e3f4a5b6c7d",
      role: "recorder_metadata",
      sizeBytes: 4096n,
      required: true,
    },
    {
      fileId: "9e4f5061-7283-494a-bdce-3f4a5b6c7d8e",
      role: "source_manifest",
      sizeBytes: 1671n,
      required: true,
    },
    {
      fileId: "18c9d0e1-f2a3-4b4c-936e-7f8091a2b3c4",
      role: "calibration",
      sizeBytes: 4096n,
      required: false,
    },
  ].map((file) => ({ ...file, sha256: "a".repeat(64) }));
  const encode = (seal: MessageInitShape<typeof RecordingSealSchema>) =>
    toBinary(RecordingSealSchema, create(RecordingSealSchema, seal));
  assert.deepEqual(decodeRecordingSeal(encode({ files })), {
    files: files.map((file) => ({
      ...file,
      sizeBytes: file.sizeBytes.toString(),
    })),
  });
  const { required: _, ...missingFlag } = files[3]!;
  assert.throws(
    () =>
      decodeRecordingSeal(
        encode({ files: [...files.slice(0, 3), missingFlag] }),
      ),
    /schema_violation/,
  );
  assert.throws(
    () =>
      decodeRecordingSeal(
        encode({
          files: [
            { ...files[0]!, sizeBytes: 9007199254740993n },
            ...files.slice(1),
          ],
        }),
      ),
    /schema_violation/,
  );
});

test("recording success preserves simulation, status, bigint sizes and the registration envelope", () => {
  const view: SimulatedRecording = {
    recordingId: "3f1b8c2e-6a4d-4e7b-9c1a-2b5d8e9f0a11",
    clientRecordingId,
    ownerUserId: "ba_collector",
    status: "uploading",
    rgbProfile: createInput.rgbProfile,
    createdAt: startedAt,
    files: [
      {
        fileId: "7c2d3e4f-5061-4728-9bac-1d2e3f4a5b6c",
        role: "source_mcap",
        sizeBytes: "107374182400",
        sha256: "a".repeat(64),
        required: true,
        state: "uploading",
      },
    ],
    missingRequiredRoles: ["recorder_metadata", "source_manifest"],
    simulation: legacySimulation,
  };
  const decode = (permissionRef?: string) =>
    fromBinary(
      RecordingSuccessSchema,
      encodeRecordingSuccess("request-id", view, permissionRef),
    );
  const get = decode();
  assert.equal(get.requestId, "request-id");
  assert.equal(get.data.case, "recording");
  const recording = get.data.value!;
  const registration = decode("pilot-consent");
  assert.equal(registration.data.case, "registration");
  assert.equal(
    registration.data.value?.collectionPermissionRef,
    "pilot-consent",
  );
  assert.deepEqual(registration.data.value?.recording, recording);
  assert.equal(recording.status, view.status);
  assert.equal(recording.createdAt, view.createdAt);
  assert.equal(recording.files[0]?.state, "uploading");
  assert.equal(recording.files[0]?.sizeBytes, 107374182400n);
  assert.deepEqual(recording.missingRequiredRoles, view.missingRequiredRoles);
  assert.equal(recording.simulation?.productionQualified, false);
  assert.equal(
    recording.simulation?.provenance?.clock?.label,
    simulation.provenance.clock.label,
  );
});
