import assert from "node:assert/strict";
import { test } from "node:test";
import { HARDWARE_RGB_PROFILE } from "@stateaction/contracts";
import {
  STATEACTION_MOBILE_CHANNELS,
  STATEACTION_MOBILE_OPTIONAL_CHANNELS,
  matchCaptureSource,
  type CaptureChannel,
} from "../src/admission/capture-profiles.js";

function toChannels(
  tuples: readonly (readonly [string, string, string])[],
): CaptureChannel[] {
  return tuples.map(([topic, schema_name, message_encoding]) => ({
    topic,
    schema_name,
    message_encoding,
    clock_domain: "unix",
  }));
}

test("matchCaptureSource accepts legacy 10-channel mobile declarations", () => {
  const source = matchCaptureSource({
    captureFormat: "stateaction.capture.v1",
    rgbProfile: HARDWARE_RGB_PROFILE,
    channels: toChannels(STATEACTION_MOBILE_CHANNELS),
  });
  assert.equal(source?.id, "stateaction_mobile@1");
});

test("matchCaptureSource accepts additive /stateaction/calibrations Calibration.v2 channel", () => {
  const source = matchCaptureSource({
    captureFormat: "stateaction.capture.v1",
    rgbProfile: HARDWARE_RGB_PROFILE,
    channels: toChannels([
      ...STATEACTION_MOBILE_CHANNELS,
      ...STATEACTION_MOBILE_OPTIONAL_CHANNELS,
    ]),
  });
  assert.equal(source?.id, "stateaction_mobile@1");
});

test("matchCaptureSource rejects wrong schema, duplicates, or unknown optional channels", () => {
  const base = toChannels(STATEACTION_MOBILE_CHANNELS);

  // Wrong schema on /stateaction/calibrations
  assert.equal(
    matchCaptureSource({
      captureFormat: "stateaction.capture.v1",
      rgbProfile: HARDWARE_RGB_PROFILE,
      channels: [
        ...base,
        {
          topic: "/stateaction/calibrations",
          schema_name: "stateaction.capture.Calibration.v1",
          message_encoding: "json",
          clock_domain: "unix",
        },
      ],
    }),
    undefined,
  );

  // Unknown extra channel
  assert.equal(
    matchCaptureSource({
      captureFormat: "stateaction.capture.v1",
      rgbProfile: HARDWARE_RGB_PROFILE,
      channels: [
        ...base,
        {
          topic: "/stateaction/unknown",
          schema_name: "stateaction.capture.Unknown.v1",
          message_encoding: "json",
          clock_domain: "unix",
        },
      ],
    }),
    undefined,
  );

  // Duplicate topic
  assert.equal(
    matchCaptureSource({
      captureFormat: "stateaction.capture.v1",
      rgbProfile: HARDWARE_RGB_PROFILE,
      channels: [...base, base[0]!],
    }),
    undefined,
  );

  // Wrong clock_domain on optional channel
  assert.equal(
    matchCaptureSource({
      captureFormat: "stateaction.capture.v1",
      rgbProfile: HARDWARE_RGB_PROFILE,
      channels: [
        ...base,
        {
          topic: "/stateaction/calibrations",
          schema_name: "stateaction.capture.Calibration.v2",
          message_encoding: "json",
          clock_domain: "android.elapsed_realtime",
        },
      ],
    }),
    undefined,
  );
});
