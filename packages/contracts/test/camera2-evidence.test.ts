import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import Ajv2020 from "ajv/dist/2020.js";

const evidence = new URL("../capture/evidence/", import.meta.url);
const registry = JSON.parse(
  readFileSync(new URL("registry.v2.json", evidence), "utf8"),
);
const entry =
  registry.evidence["stateaction.capture.android_camera2_evidence.v2"];
const bytes = readFileSync(new URL(entry.file, evidence));
const schema = JSON.parse(bytes.toString("utf8"));
const schemas = new Ajv2020.Ajv2020();
schemas.addSchema(schema);
const validateMount = schemas.compile({
  $ref: schema.$id + "#/$defs/mount_check",
});

test("Camera2 registry pins the recorder metadata companion", () => {
  assert.equal(entry.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(entry.filename, "camera2-evidence.jsonl");
  assert.equal(entry.capture_source_role, "recorder_metadata");
});

test("mount evidence represents a qualified pass or an explicit override", () => {
  const common = {
    threshold_version: "mount-check.v1",
    timestamp_elapsed_ns: "1945000000000",
    hands_seen_fraction: 0.85,
    zone_hit: true,
    pitch_degrees: 35,
    roll_degrees: 3.4,
  };
  const pass = {
    ...common,
    status: "pass",
    user_override: false,
    hand_in_zone_fraction: 0.8,
    pass_timestamp_elapsed_ns: "1944900000000",
    gravity_camera_xyz_m_s2: [0.48, -8.2, -5.3],
    threshold_version: "mount-check.v1",
    sensor_orientation_degrees: 90,
    display_rotation_degrees: 270,
  };
  assert.equal(validateMount(pass), true, JSON.stringify(validateMount.errors));
  assert.equal(
    validateMount({
      ...common,
      status: "skip",
      zone_hit: null,
      roll_degrees: null,
      hands_seen_fraction: null,
      user_override: true,
    }),
    true,
  );
  assert.equal(validateMount({ ...pass, hand_in_zone_fraction: 1.01 }), false);
  assert.equal(validateMount({ ...pass, pitch_degrees: "35" }), false);
  assert.equal(
    validateMount({ ...pass, threshold_version: "unversioned" }),
    false,
  );
});
