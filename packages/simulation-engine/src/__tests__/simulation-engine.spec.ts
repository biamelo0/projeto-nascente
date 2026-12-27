import { describe, expect, it } from 'vitest';
import type { LandUseCode } from '@nascente/shared-types';
import {
  ScsCnGridSimulationEngine,
  compareSimulationOutputs,
  createFictionalRibeiraoClaroFixture,
  type SimulationInput,
} from '../index.js';

function createSlopedRampInput(overrides?: Partial<SimulationInput>): SimulationInput {
  const rows = 12;
  const cols = 12;
  const elevationMeters: number[] = [];
  const landUseGrid: LandUseCode[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      elevationMeters.push(120 - r * 1.5);
      landUseGrid.push('pasture_degraded');
    }
  }

  return {
    grid: {
      rows,
      cols,
      cellSizeMeters: 25,
      bbox: [-46.65, -23.56, -46.647, -23.557],
    },
    elevationMeters,
    landUseGrid,
    rainfall: {
      totalMillimeters: 80,
      durationHours: 1.5,
      distribution: 'uniform',
    },
    drainageTailHours: 0.5,
    outputFrameCount: 12,
    ...overrides,
  };
}

function createClosedBowlInput(): SimulationInput {
  const rows = 10;
  const cols = 10;
  const elevationMeters: number[] = [];
  const landUseGrid: LandUseCode[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dr = r - 4.5;
      const dc = c - 4.5;
      elevationMeters.push(100 + Math.sqrt(dr * dr + dc * dc) * 2.5);
      landUseGrid.push('urban_impervious');
    }
  }

  return {
    grid: {
      rows,
      cols,
      cellSizeMeters: 20,
      bbox: [-46.65, -23.56, -46.648, -23.558],
    },
    elevationMeters,
    landUseGrid,
    rainfall: {
      totalMillimeters: 95,
      durationHours: 1,
      distribution: 'scs_peak',
    },
    drainageTailHours: 0.5,
    outputFrameCount: 10,
  };
}

describe('ScsCnGridSimulationEngine', () => {
  const engine = new ScsCnGridSimulationEngine();

  it('strictly conserves total water volume on a sloped open basin', async () => {
    const input = createSlopedRampInput();
    const progressEvents: number[] = [];
    const output = await engine.run(input, (pct) => progressEvents.push(pct));

    const expectedRainVolumeM3 = 12 * 12 * 25 * 25 * (80 / 1000);
    expect(output.massBalance.rainfallVolumeM3).toBeCloseTo(expectedRainVolumeM3, 6);
    expect(output.massBalance.isConserved).toBe(true);
    expect(Math.abs(output.massBalance.balanceErrorM3)).toBeLessThan(1e-5);
    expect(output.massBalance.relativeErrorPercent).toBeLessThan(1e-6);

    const accounted =
      output.massBalance.infiltratedVolumeM3 +
      output.massBalance.storedOnGridVolumeM3 +
      output.massBalance.outflowVolumeM3;
    expect(accounted).toBeCloseTo(output.massBalance.rainfallVolumeM3, 6);

    expect(output.summary.totalOutflowVolumeM3).toBeGreaterThan(0);
    expect(progressEvents[progressEvents.length - 1]).toBe(100);
  });

  it('strictly conserves water volume in a closed depression with zero outflow', async () => {
    const output = await engine.run(createClosedBowlInput());

    expect(output.massBalance.isConserved).toBe(true);
    expect(output.massBalance.outflowVolumeM3).toBe(0);
    expect(output.massBalance.storedOnGridVolumeM3).toBeCloseTo(
      output.summary.totalRunoffVolumeM3,
      5,
    );
    expect(Math.abs(output.massBalance.balanceErrorM3)).toBeLessThan(1e-5);
    expect(output.summary.maxDepthMeters).toBeGreaterThan(0.1);
  });

  it('produces zero runoff and 100% infiltration when rain is below initial abstraction', async () => {
    const input = createSlopedRampInput({
      landUseGrid: new Array(144).fill('native_forest'),
      rainfall: {
        totalMillimeters: 10,
        durationHours: 1,
        distribution: 'uniform',
      },
    });

    const output = await engine.run(input);

    expect(output.massBalance.isConserved).toBe(true);
    expect(output.summary.totalRunoffVolumeM3).toBe(0);
    expect(output.summary.floodedAreaM2).toBe(0);
    expect(output.massBalance.outflowVolumeM3).toBe(0);
    expect(output.massBalance.storedOnGridVolumeM3).toBe(0);
    expect(output.massBalance.infiltratedVolumeM3).toBeCloseTo(
      output.massBalance.rainfallVolumeM3,
      6,
    );
  });

  it('handles zero rainfall cleanly without NaN or negative depths', async () => {
    const input = createSlopedRampInput({
      rainfall: {
        totalMillimeters: 0,
        durationHours: 1,
        distribution: 'uniform',
      },
    });

    const output = await engine.run(input);

    expect(output.massBalance.isConserved).toBe(true);
    expect(output.massBalance.rainfallVolumeM3).toBe(0);
    expect(output.summary.maxDepthMeters).toBe(0);
    expect(output.frames.every((f) => f.cells.length === 0)).toBe(true);
  });

  it('demonstrates measurable flood reduction after reforestation on the fictional watershed', async () => {
    const fixture = createFictionalRibeiraoClaroFixture();
    expect(fixture.isFictional).toBe(true);

    const baseInput: SimulationInput = {
      grid: fixture.grid,
      elevationMeters: fixture.elevationMeters,
      landUseGrid: fixture.landUseGrid,
      rainfall: {
        totalMillimeters: 110,
        durationHours: 2,
        distribution: 'scs_peak',
      },
      drainageTailHours: 1,
      outputFrameCount: 20,
    };

    const baseline = await engine.run(baseInput);
    const restored = await engine.run({
      ...baseInput,
      restorationOverrides: fixture.sampleRestorationOverrides,
    });

    expect(baseline.massBalance.isConserved).toBe(true);
    expect(restored.massBalance.isConserved).toBe(true);
    expect(Math.abs(baseline.massBalance.balanceErrorM3)).toBeLessThan(1e-4);
    expect(Math.abs(restored.massBalance.balanceErrorM3)).toBeLessThan(1e-4);

    for (const frame of [...baseline.frames, ...restored.frames]) {
      expect(Number.isFinite(frame.maxDepthMeters)).toBe(true);
      expect(frame.maxDepthMeters).toBeGreaterThanOrEqual(0);
      for (const cell of frame.cells) {
        expect(cell.depthMm).toBeGreaterThanOrEqual(1);
      }
    }

    const comparison = compareSimulationOutputs(baseline, restored);
    expect(comparison.totalRunoffVolumeM3.absoluteDelta).toBeLessThan(0);
    expect(comparison.totalOutflowVolumeM3.absoluteDelta).toBeLessThan(0);
    expect(comparison.peakOutflowM3PerSec.absoluteDelta).toBeLessThan(0);
    expect(comparison.maxDepthMeters.absoluteDelta).toBeLessThan(0);
    expect(comparison.floodedAreaHectares.absoluteDelta).toBeLessThanOrEqual(0);
    expect(comparison.totalRunoffVolumeM3.percentChange).toBeLessThan(-5);
  });

  it('rejects invalid grid or rainfall inputs', async () => {
    const invalidGrid = createSlopedRampInput({ elevationMeters: [100, 99] });
    await expect(engine.run(invalidGrid)).rejects.toThrow(/elevationMeters/);

    const invalidRain = createSlopedRampInput({
      rainfall: { totalMillimeters: -5, durationHours: 1, distribution: 'uniform' },
    });
    await expect(engine.run(invalidRain)).rejects.toThrow(/totalMillimeters/);
  });
});
