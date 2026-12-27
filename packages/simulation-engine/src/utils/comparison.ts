import type { ComparisonDelta, ScenarioComparisonMetrics } from '@nascente/shared-types';
import type { SimulationOutput } from '../ports/flood-simulation-engine.port.js';

function computeDelta(baseline: number, restored: number): ComparisonDelta {
  const absoluteDelta = restored - baseline;
  const percentChange =
    Math.abs(baseline) < 1e-9 ? 0 : (absoluteDelta / baseline) * 100;

  return {
    baseline: roundMetric(baseline),
    restored: roundMetric(restored),
    absoluteDelta: roundMetric(absoluteDelta),
    percentChange: roundMetric(percentChange, 2),
  };
}

function roundMetric(value: number, decimals = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function compareSimulationOutputs(
  baseline: SimulationOutput,
  restored: SimulationOutput,
): ScenarioComparisonMetrics {
  return {
    floodedAreaHectares: computeDelta(
      baseline.summary.floodedAreaHectares,
      restored.summary.floodedAreaHectares,
    ),
    maxDepthMeters: computeDelta(
      baseline.summary.maxDepthMeters,
      restored.summary.maxDepthMeters,
    ),
    meanFloodedDepthMeters: computeDelta(
      baseline.summary.meanFloodedDepthMeters,
      restored.summary.meanFloodedDepthMeters,
    ),
    totalRunoffVolumeM3: computeDelta(
      baseline.summary.totalRunoffVolumeM3,
      restored.summary.totalRunoffVolumeM3,
    ),
    totalOutflowVolumeM3: computeDelta(
      baseline.summary.totalOutflowVolumeM3,
      restored.summary.totalOutflowVolumeM3,
    ),
    peakOutflowM3PerSec: computeDelta(
      baseline.summary.peakOutflowM3PerSec,
      restored.summary.peakOutflowM3PerSec,
    ),
  };
}
