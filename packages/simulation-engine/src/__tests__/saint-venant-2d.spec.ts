import { describe, expect, it } from 'vitest';
import type { LandUseCode } from '@nascente/shared-types';
import {
  SaintVenant2dSimulationEngine,
  compareSimulationOutputs,
  createFictionalRibeiraoClaroFixture,
  type SimulationInput,
} from '../index.js';

function createChannelRampInput(overrides?: Partial<SimulationInput>): SimulationInput {
  const rows = 14;
  const cols = 10;
  const elevationMeters: number[] = [];
  const landUseGrid: LandUseCode[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const distCenter = Math.abs(c - 4.5);
      elevationMeters.push(150 - r * 1.4 + distCenter * 0.9);
      landUseGrid.push(c === 4 || c === 5 ? 'water_channel' : 'urban_impervious');
    }
  }

  return {
    grid: {
      rows,
      cols,
      cellSizeMeters: 25,
      bbox: [-46.65, -23.56, -46.647, -23.556],
    },
    elevationMeters,
    landUseGrid,
    rainfall: {
      totalMillimeters: 95,
      durationHours: 1.5,
      distribution: 'scs_peak',
    },
    drainageTailHours: 0.75,
    outputFrameCount: 16,
    ...overrides,
  };
}

describe('SaintVenant2dSimulationEngine (inertial 2D + hydraulic features)', () => {
  const engine = new SaintVenant2dSimulationEngine();

  it('strictly conserves total water volume with ET, subsurface baseflow, storm drains, bridges, and dams active together', async () => {
    const input = createChannelRampInput({
      evapotranspirationMmPerDay: 8,
      enableSubsurfaceFlow: true,
      subsurfaceRecessionPerHour: 0.08,
      hydraulicFeatures: {
        stormDrains: [
          { id: 'd1', name: 'Galeria Norte', cellIndices: [34, 35, 44, 45], capacityM3PerSec: 1.8 },
        ],
        bridges: [{ id: 'b1', name: 'Ponte Central', cellIndices: [74, 75], conveyanceFactor: 0.35 }],
        dams: [{ id: 'dam1', name: 'Piscinão Sul', cellIndices: [104, 105], crestHeightMeters: 1.2 }],
      },
    });

    const output = await engine.run(input);

    expect(output.massBalance.isConserved).toBe(true);
    expect(Math.abs(output.massBalance.balanceErrorM3)).toBeLessThan(1e-3);
    expect(output.massBalance.relativeErrorPercent).toBeLessThan(1e-4);
    expect(output.massBalance.evapotranspiredVolumeM3).toBeGreaterThan(0);
    expect(output.massBalance.drainageCapturedVolumeM3).toBeGreaterThan(0);
    expect(output.massBalance.subsurfaceBaseflowVolumeM3).toBeGreaterThan(0);

    const accounted =
      output.massBalance.infiltratedVolumeM3 +
      (output.massBalance.evapotranspiredVolumeM3 ?? 0) +
      (output.massBalance.drainageCapturedVolumeM3 ?? 0) +
      output.massBalance.storedOnGridVolumeM3 +
      output.massBalance.outflowVolumeM3;
    expect(accounted).toBeCloseTo(output.massBalance.rainfallVolumeM3, 3);
  });

  it('reduces surface outflow and peak depth when urban storm drainage is added', async () => {
    const withoutDrains = await engine.run(createChannelRampInput());
    const withDrains = await engine.run(
      createChannelRampInput({
        hydraulicFeatures: {
          stormDrains: [
            {
              id: 'drains',
              name: 'Rede Pluvial',
              cellIndices: [44, 45, 54, 55, 64, 65, 74, 75, 84, 85],
              capacityM3PerSec: 4.5,
            },
          ],
        },
      }),
    );

    expect(withDrains.massBalance.isConserved).toBe(true);
    expect(withDrains.massBalance.drainageCapturedVolumeM3).toBeGreaterThan(500);
    expect(withDrains.summary.totalOutflowVolumeM3).toBeLessThan(
      withoutDrains.summary.totalOutflowVolumeM3,
    );
    expect(withDrains.summary.peakOutflowM3PerSec).toBeLessThan(
      withoutDrains.summary.peakOutflowM3PerSec,
    );
  });

  it('attenuates downstream peak outflow and retains upstream water when a detention dam is added', async () => {
    const freeFlow = await engine.run(createChannelRampInput());
    const withDam = await engine.run(
      createChannelRampInput({
        hydraulicFeatures: {
          dams: [
            {
              id: 'dam',
              name: 'Barragem de Contenção',
              cellIndices: [90, 91, 92, 93, 94, 95, 96, 97, 98, 99],
              crestHeightMeters: 1.8,
            },
          ],
        },
      }),
    );

    expect(withDam.massBalance.isConserved).toBe(true);
    expect(withDam.massBalance.storedOnGridVolumeM3).toBeGreaterThan(
      freeFlow.massBalance.storedOnGridVolumeM3,
    );
    expect(withDam.summary.totalOutflowVolumeM3).toBeLessThan(
      freeFlow.summary.totalOutflowVolumeM3,
    );
  });

  it('reduces runoff and flood severity after reforestation on the fictional watershed under Saint-Venant 2D', async () => {
    const fixture = createFictionalRibeiraoClaroFixture();
    const baseInput: SimulationInput = {
      grid: fixture.grid,
      elevationMeters: fixture.elevationMeters,
      landUseGrid: fixture.landUseGrid,
      rainfall: { totalMillimeters: 100, durationHours: 2, distribution: 'scs_peak' },
      drainageTailHours: 1,
      evapotranspirationMmPerDay: 4.5,
      enableSubsurfaceFlow: true,
      outputFrameCount: 16,
    };

    const baseline = await engine.run(baseInput);
    const restored = await engine.run({
      ...baseInput,
      restorationOverrides: fixture.sampleRestorationOverrides,
    });

    expect(baseline.massBalance.isConserved).toBe(true);
    expect(restored.massBalance.isConserved).toBe(true);

    const comparison = compareSimulationOutputs(baseline, restored);
    expect(comparison.totalRunoffVolumeM3.absoluteDelta).toBeLessThan(0);
    expect(comparison.totalOutflowVolumeM3.absoluteDelta).toBeLessThan(0);
    expect(comparison.peakOutflowM3PerSec.absoluteDelta).toBeLessThan(0);
  });
});
