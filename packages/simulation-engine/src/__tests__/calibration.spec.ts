import { describe, expect, it } from 'vitest';
import type { LandUseCode } from '@nascente/shared-types';
import {
  SaintVenant2dSimulationEngine,
  calibrateSimulationParameters,
  computeCalibrationMetrics,
  parseObservedHydrographCsv,
  type SimulationInput,
} from '../index.js';

describe('Hydrological calibration and goodness-of-fit metrics', () => {
  it('parses observed hydrograph CSV with Portuguese decimals and semicolons', () => {
    const csv = [
      'tempo_min;vazao_m3s',
      '15;0,45',
      '30;2,10',
      '60;5,80',
      '90;1,95',
    ].join('\n');

    const points = parseObservedHydrographCsv(csv);
    expect(points).toHaveLength(4);
    expect(points[0]).toEqual({ elapsedMinutes: 15, observedOutflowM3PerSec: 0.45 });
    expect(points[2]).toEqual({ elapsedMinutes: 60, observedOutflowM3PerSec: 5.8 });
  });

  it('computes exact NSE, RMSE, and PBIAS metrics', () => {
    const perfect = computeCalibrationMetrics([1, 3, 5, 2], [1, 3, 5, 2]);
    expect(perfect.nse).toBe(1);
    expect(perfect.rmse).toBe(0);
    expect(perfect.pbias).toBe(0);

    const biased = computeCalibrationMetrics([2, 4, 6, 4], [3, 5, 7, 5]);
    expect(biased.rmse).toBeCloseTo(1, 4);
    expect(biased.pbias).toBeCloseTo(25, 2);
    expect(biased.nse).toBeLessThan(1);
  });

  it('calibrates CN and Manning multipliers against an observed hydrograph achieving high NSE', async () => {
    const engine = new SaintVenant2dSimulationEngine();
    const rows = 10;
    const cols = 10;
    const elevationMeters: number[] = [];
    const landUseGrid: LandUseCode[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        elevationMeters.push(120 - r * 1.8 + Math.abs(c - 4.5) * 0.6);
        landUseGrid.push('pasture_degraded');
      }
    }

    const baseInput: SimulationInput = {
      grid: {
        rows,
        cols,
        cellSizeMeters: 25,
        bbox: [-46.65, -23.56, -46.648, -23.558],
      },
      elevationMeters,
      landUseGrid,
      rainfall: { totalMillimeters: 85, durationHours: 1.5, distribution: 'scs_peak' },
      drainageTailHours: 0.5,
      outputFrameCount: 24,
    };

    const syntheticTruth = await engine.run({
      ...baseInput,
      calibrationFactors: { cnMultiplier: 0.88, manningMultiplier: 1.45 },
    });

    const observed = syntheticTruth.frames
      .filter((_, idx) => idx % 3 === 0)
      .map((f) => ({
        elapsedMinutes: f.elapsedMinutes,
        observedOutflowM3PerSec: f.outflowM3PerSec,
      }));

    const calibrated = await calibrateSimulationParameters(engine, baseInput, observed);

    expect(calibrated.metrics.nse).toBeGreaterThan(0.95);
    expect(calibrated.metrics.nse).toBeGreaterThanOrEqual(calibrated.baselineMetrics.nse);
    expect(calibrated.isCalibrated).toBe(true);
    expect(Math.abs(calibrated.cnMultiplier - 0.88)).toBeLessThan(0.08);
  });
});
