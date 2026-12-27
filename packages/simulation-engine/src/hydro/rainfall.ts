import type { RainfallDistribution } from '@nascente/shared-types';

export interface HyetographStep {
  stepIndex: number;
  elapsedSeconds: number;
  incrementalRainMm: number;
  cumulativeRainMm: number;
  intensityMmPerHour: number;
}

export function buildHyetograph(
  totalMillimeters: number,
  durationHours: number,
  drainageTailHours: number,
  dtSeconds: number,
  distribution: RainfallDistribution,
): HyetographStep[] {
  const rainDurationSeconds = Math.max(dtSeconds, durationHours * 3600);
  const tailDurationSeconds = Math.max(0, drainageTailHours * 3600);
  const rainSteps = Math.max(1, Math.round(rainDurationSeconds / dtSeconds));
  const tailSteps = Math.round(tailDurationSeconds / dtSeconds);
  const totalSteps = rainSteps + tailSteps;

  const weights: number[] = [];
  let weightSum = 0;

  for (let i = 0; i < rainSteps; i++) {
    const normalizedT = (i + 0.5) / rainSteps;
    let weight = 1;

    if (distribution === 'scs_peak') {
      const peakPosition = 0.42;
      const spread = 0.22;
      const gaussian = Math.exp(-0.5 * Math.pow((normalizedT - peakPosition) / spread, 2));
      weight = 0.12 + gaussian;
    }

    weights.push(weight);
    weightSum += weight;
  }

  const steps: HyetographStep[] = [];
  let cumulativeRainMm = 0;

  for (let i = 0; i < totalSteps; i++) {
    let incrementalRainMm = 0;

    if (i < rainSteps && totalMillimeters > 0) {
      if (i === rainSteps - 1) {
        incrementalRainMm = Math.max(0, totalMillimeters - cumulativeRainMm);
      } else {
        incrementalRainMm = (totalMillimeters * weights[i]) / weightSum;
      }
    }

    cumulativeRainMm += incrementalRainMm;
    const intensityMmPerHour = (incrementalRainMm / dtSeconds) * 3600;

    steps.push({
      stepIndex: i,
      elapsedSeconds: (i + 1) * dtSeconds,
      incrementalRainMm,
      cumulativeRainMm,
      intensityMmPerHour,
    });
  }

  return steps;
}
