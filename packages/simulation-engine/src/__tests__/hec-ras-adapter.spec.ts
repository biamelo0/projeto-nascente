import { describe, expect, it } from 'vitest';
import {
  HecRas2dAdapter,
  buildHecRasExportBundle,
  createFictionalRibeiraoClaroFixture,
} from '../index.js';

describe('HEC-RAS 2D external adapter', () => {
  it('generates valid HEC-RAS project, ASCII terrain, and unsteady rainfall export bundle', async () => {
    const fixture = createFictionalRibeiraoClaroFixture();
    const input = {
      grid: fixture.grid,
      elevationMeters: fixture.elevationMeters,
      landUseGrid: fixture.landUseGrid,
      rainfall: { totalMillimeters: 90, durationHours: 2, distribution: 'scs_peak' as const },
    };

    const bundle = buildHecRasExportBundle(input, 'TestBasin');
    expect(bundle.projectFileContent).toContain('Proj Title=TestBasin');
    expect(bundle.terrainAsciiGridContent).toContain('ncols 40');
    expect(bundle.terrainAsciiGridContent).toContain('nrows 40');
    expect(bundle.unsteadyRainfallContent).toContain('Precipitation Hydrograph=');

    const adapter = new HecRas2dAdapter();
    await expect(adapter.run(input)).rejects.toThrow(/HEC_RAS_BIN/);
  });
});
