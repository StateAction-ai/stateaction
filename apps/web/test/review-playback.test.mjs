import assert from "node:assert/strict";
import { test } from "node:test";
import {
  END_EPSILON_S,
  confirmedSeekTime,
  shouldRestartFromEnd,
} from "../lib/review/playback.ts";

test("preserves the chosen segment across media rounding and follows a real seek displacement", () => {
  assert.equal(confirmedSeekTime(14.3, 99.899999 - 85.6), 14.3);
  assert.equal(confirmedSeekTime(14.3, 14.2), 14.2);
});

test("restarts when the media element or ranged clip explicitly ended", () => {
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 10,
      durationS: 28.4,
      rangeDurationS: 28.4,
      mediaEnded: true,
    }),
    true,
  );
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 28.4,
      durationS: 28.4,
      rangeDurationS: 28.4,
      endedAtRange: true,
    }),
    true,
  );
});

test("restarts near the end of a ranged clip or full video within END_EPSILON_S", () => {
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 28.4 - END_EPSILON_S,
      durationS: 28.4,
      rangeDurationS: 28.4,
    }),
    true,
  );
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 28.4 - END_EPSILON_S - 0.01,
      durationS: 28.4,
      rangeDurationS: 28.4,
    }),
    false,
  );
  // Full video whose actual media duration is slightly shorter than model duration.
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 19.8,
      durationS: 20.5,
      mediaDurationS: 20.0,
    }),
    true,
  );
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 19.5,
      durationS: 20.5,
      mediaDurationS: 20.0,
    }),
    false,
  );
});

test("scales end tolerance for short clips and never restarts at t = 0 or single-frame clips", () => {
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 0,
      durationS: 0.4,
      rangeDurationS: 0.4,
    }),
    false,
  );
  // 0.4 s clip -> tolerance is min(0.25, 0.1) = 0.1 s -> threshold at 0.3 s.
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 0.25,
      durationS: 0.4,
      rangeDurationS: 0.4,
    }),
    false,
  );
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 0.31,
      durationS: 0.4,
      rangeDurationS: 0.4,
    }),
    true,
  );
  assert.equal(
    shouldRestartFromEnd({
      currentTimeS: 0,
      durationS: 0,
      rangeDurationS: 0,
      mediaEnded: true,
      endedAtRange: true,
    }),
    false,
  );
});
