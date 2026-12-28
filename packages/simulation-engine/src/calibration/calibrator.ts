import type {
  CalibrationMetricsDto,
  CalibrationSeriesPoint,
  ObservedHydrographPoint,
} from '@nascente/shared-types';
import type {
  FloodSimulationEngine,
  SimulationFrame,
  SimulationInput,
} from '../ports/flood-simulation-engine.port.js';

export interface CalibrationOptimizationResult {
  cnMultiplier: number;
  manningMultiplier: number;
  metrics: CalibrationMetricsDto;
  baselineMetrics: CalibrationMetricsDto;
  isCalibrated: boolean;
  series: CalibrationSeriesPoint[];
}

export function parseObservedHydrographCsv(csvContent: string): ObservedHydrographPoint[] {
  const lines = csvContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const points: ObservedHydrographPoint[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const separator = line.includes(';') ? ';' : ',';
    const rawCols = line.split(separator).map((part) => part.trim());
    if (rawCols.length < 2) continue;

    const firstNum = Number(rawCols[0].replace(',', '.'));
    const secondNum = Number(rawCols[1].replace(',', '.'));

    if (!Number.isFinite(firstNum) || !Number.isFinite(secondNum)) {
      if (i === 0) continue;
      throw new Error(`Linha ${i + 1} inválida no CSV observado: "${line}".`);
    }

    if (firstNum < 0 || secondNum < 0) {
      throw new Error(`Tempo e vazão observada devem ser não negativos (linha ${i + 1}).`);
    }

    points.push({
      elapsedMinutes: firstNum,
      observedOutflowM3PerSec: secondNum,
    });
  }

  points.sort((a, b) => a.elapsedMinutes - b.elapsedMinutes);

  if (points.length < 3) {
    throw new Error(
      'O CSV de calibração deve conter pelo menos 3 medições válidas no formato "minutos,vazao_m3s".',
    );
  }

  return points;
}

function interpolateSimulatedOutflow(
  frames: SimulationFrame[],
  targetMinutes: number,
): number {
  if (frames.length === 0) return 0;
  if (targetMinutes <= frames[0].elapsedMinutes) return frames[0].outflowM3PerSec;
  const last = frames[frames.length - 1];
  if (targetMinutes >= last.elapsedMinutes) return last.outflowM3PerSec;

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    if (targetMinutes >= f0.elapsedMinutes && targetMinutes <= f1.elapsedMinutes) {
      const span = Math.max(1e-6, f1.elapsedMinutes - f0.elapsedMinutes);
      const frac = (targetMinutes - f0.elapsedMinutes) / span;
      return f0.outflowM3PerSec + (f1.outflowM3PerSec - f0.outflowM3PerSec) * frac;
    }
  }
  return last.outflowM3PerSec;
}

export function computeCalibrationMetrics(
  observed: number[],
  simulated: number[],
): CalibrationMetricsDto {
  const n = Math.min(observed.length, simulated.length);
  if (n === 0) {
    return { nse: -999, rmse: 0, pbias: 0, observationCount: 0 };
  }

  let obsSum = 0;
  let simSum = 0;
  for (let i = 0; i < n; i++) {
    obsSum += observed[i];
    simSum += simulated[i];
  }
  const obsMean = obsSum / n;

  let sse = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    const err = simulated[i] - observed[i];
    sse += err * err;
    const dev = observed[i] - obsMean;
    sst += dev * dev;
  }

  const rmse = Math.sqrt(sse / n);
  const nse = sst > 1e-12 ? 1 - sse / sst : sse < 1e-9 ? 1 : -1;
  const pbias = Math.abs(obsSum) > 1e-9 ? ((simSum - obsSum) / obsSum) * 100 : 0;

  return {
    nse: Number(nse.toFixed(4)),
    rmse: Number(rmse.toFixed(4)),
    pbias: Number(pbias.toFixed(2)),
    observationCount: n,
  };
}

export async function calibrateSimulationParameters(
  engine: FloodSimulationEngine,
  baseInput: SimulationInput,
  observedSeries: ObservedHydrographPoint[],
): Promise<CalibrationOptimizationResult> {
  if (observedSeries.length < 3) {
    throw new Error('São necessárias pelo menos 3 observações para calibração.');
  }

  const evalCandidate = async (cnMultiplier: number, manningMultiplier: number) => {
    const output = await engine.run({
      ...baseInput,
      outputFrameCount: 24,
      calibrationFactors: { cnMultiplier, manningMultiplier },
    });

    const obsValues: number[] = [];
    const simValues: number[] = [];
    const series: CalibrationSeriesPoint[] = [];

    for (const pt of observedSeries) {
      const simVal = interpolateSimulatedOutflow(output.frames, pt.elapsedMinutes);
      obsValues.push(pt.observedOutflowM3PerSec);
      simValues.push(simVal);
      series.push({
        elapsedMinutes: pt.elapsedMinutes,
        observedM3PerSec: Number(pt.observedOutflowM3PerSec.toFixed(4)),
        simulatedM3PerSec: Number(simVal.toFixed(4)),
      });
    }

    const metrics = computeCalibrationMetrics(obsValues, simValues);
    return { cnMultiplier, manningMultiplier, metrics, series };
  };

  const baseline = await evalCandidate(1, 1);
  let best = baseline;

  const cnCandidates = [0.82, 0.9, 1.0, 1.08, 1.15];
  const manningCandidates = [0.65, 0.85, 1.0, 1.35, 1.8];

  for (const cn of cnCandidates) {
    for (const manning of manningCandidates) {
      if (cn === 1 && manning === 1) continue;
      const res = await evalCandidate(cn, manning);
      if (
        res.metrics.nse > best.metrics.nse ||
        (res.metrics.nse === best.metrics.nse && res.metrics.rmse < best.metrics.rmse)
      ) {
        best = res;
      }
    }
  }

  const refineCnOffsets = [-0.04, -0.02, 0, 0.02, 0.04];
  const refineManningOffsets = [-0.15, -0.07, 0, 0.07, 0.15];
  const centerCn = best.cnMultiplier;
  const centerManning = best.manningMultiplier;

  for (const dCn of refineCnOffsets) {
    for (const dM of refineManningOffsets) {
      if (dCn === 0 && dM === 0) continue;
      const cn = Number(Math.min(1.22, Math.max(0.72, centerCn + dCn)).toFixed(3));
      const manning = Number(Math.min(2.2, Math.max(0.45, centerManning + dM)).toFixed(3));
      const res = await evalCandidate(cn, manning);
      if (
        res.metrics.nse > best.metrics.nse ||
        (res.metrics.nse === best.metrics.nse && res.metrics.rmse < best.metrics.rmse)
      ) {
        best = res;
      }
    }
  }

  return {
    cnMultiplier: best.cnMultiplier,
    manningMultiplier: best.manningMultiplier,
    metrics: best.metrics,
    baselineMetrics: baseline.metrics,
    isCalibrated: best.metrics.nse >= 0.5 && observedSeries.length >= 4,
    series: best.series,
  };
}
