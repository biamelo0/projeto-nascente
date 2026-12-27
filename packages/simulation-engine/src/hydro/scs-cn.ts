export const DEFAULT_INITIAL_ABSTRACTION_RATIO = 0.2;

export function clampCurveNumber(curveNumber: number): number {
  if (!Number.isFinite(curveNumber)) return 75;
  return Math.min(100, Math.max(1, curveNumber));
}

export function computePotentialRetentionMm(curveNumber: number): number {
  const cn = clampCurveNumber(curveNumber);
  if (cn >= 100) return 0;
  return 25400 / cn - 254;
}

export function computeCumulativeRunoffMm(
  cumulativeRainMm: number,
  curveNumber: number,
  initialAbstractionRatio = DEFAULT_INITIAL_ABSTRACTION_RATIO,
): number {
  if (cumulativeRainMm <= 0) return 0;
  const retentionS = computePotentialRetentionMm(curveNumber);
  if (retentionS <= 0) return cumulativeRainMm;

  const initialAbstractionIa = initialAbstractionRatio * retentionS;
  if (cumulativeRainMm <= initialAbstractionIa) return 0;

  const effectiveRain = cumulativeRainMm - initialAbstractionIa;
  return (effectiveRain * effectiveRain) / (effectiveRain + retentionS);
}

export interface IncrementalRunoffResult {
  runoffMm: number;
  infiltratedMm: number;
}

export function computeIncrementalRunoffMm(
  previousCumulativeRainMm: number,
  nextCumulativeRainMm: number,
  curveNumber: number,
  initialAbstractionRatio = DEFAULT_INITIAL_ABSTRACTION_RATIO,
): IncrementalRunoffResult {
  const deltaRainMm = Math.max(0, nextCumulativeRainMm - previousCumulativeRainMm);
  if (deltaRainMm <= 0) {
    return { runoffMm: 0, infiltratedMm: 0 };
  }

  const prevRunoff = computeCumulativeRunoffMm(
    previousCumulativeRainMm,
    curveNumber,
    initialAbstractionRatio,
  );
  const nextRunoff = computeCumulativeRunoffMm(
    nextCumulativeRainMm,
    curveNumber,
    initialAbstractionRatio,
  );

  const runoffMm = Math.min(deltaRainMm, Math.max(0, nextRunoff - prevRunoff));
  const infiltratedMm = deltaRainMm - runoffMm;

  return { runoffMm, infiltratedMm };
}
