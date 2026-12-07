export const END_EPSILON_S = 0.25;

export function confirmedSeekTime(requestedS: number, mediaS: number): number {
  // The media element can round a seek down to a microsecond boundary.
  return Math.abs(requestedS - mediaS) <= 2e-6 ? requestedS : mediaS;
}

export interface RestartFromEndInput {
  currentTimeS: number;
  durationS: number;
  rangeDurationS?: number | undefined;
  mediaDurationS?: number | undefined;
  mediaEnded?: boolean | undefined;
  endedAtRange?: boolean | undefined;
}

/**
 * Decide whether clicking Play should restart from the start of the clip/video
 * rather than resuming in place at the end.
 */
export function shouldRestartFromEnd({
  currentTimeS,
  durationS,
  rangeDurationS,
  mediaDurationS,
  mediaEnded = false,
  endedAtRange = false,
}: RestartFromEndInput): boolean {
  if (rangeDurationS === 0) return false;
  if (mediaEnded || endedAtRange) return true;
  const hasMediaDuration =
    mediaDurationS !== undefined &&
    Number.isFinite(mediaDurationS) &&
    mediaDurationS > 0;
  const endDuration =
    rangeDurationS ??
    (hasMediaDuration ? Math.min(durationS, mediaDurationS) : durationS);
  if (!(endDuration > 0) || !(currentTimeS > 0)) return false;
  const endTolerance = Math.min(END_EPSILON_S, endDuration * 0.25);
  return currentTimeS >= Math.max(0, endDuration - endTolerance);
}
