import { describe, expect, it } from 'vitest';
import {
  conditionRealDemForHydrology,
  priorityFloodFill,
} from '../gis/dem-conditioning.js';

describe('Hydrological DEM conditioning (Priority-Flood)', () => {
  it('eliminates isolated interior radar-noise pits while preserving downward drainage', () => {
    const rows = 7;
    const cols = 7;
    const noisy: number[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        noisy.push(100 - r * 2);
      }
    }
    noisy[2 * cols + 3] = 85;
    noisy[4 * cols + 2] = 80;

    const filled = priorityFloodFill(noisy, rows, cols, 0.01);

    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const z = filled[r * cols + c];
        const minNeighbor = Math.min(
          filled[(r - 1) * cols + c],
          filled[(r + 1) * cols + c],
          filled[r * cols + (c - 1)],
          filled[r * cols + (c + 1)],
        );
        expect(z).toBeGreaterThan(minNeighbor);
      }
    }
  });

  it('conditions real DEM along mapped river channels with zero remaining interior sinks', () => {
    const rows = 9;
    const cols = 9;
    const dem: number[] = [];
    const riverIndices: number[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const jitter = ((r * 7 + c * 13) % 5) - 2;
        dem.push(500 - r * 3 + Math.abs(c - 4) * 2 + jitter);
        if (c === 4) riverIndices.push(idx);
      }
    }

    const conditioned = conditionRealDemForHydrology(dem, rows, cols, riverIndices);
    expect(conditioned).toHaveLength(rows * cols);

    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const z = conditioned[r * cols + c];
        const minNeighbor = Math.min(
          conditioned[(r - 1) * cols + c],
          conditioned[(r + 1) * cols + c],
          conditioned[r * cols + (c - 1)],
          conditioned[r * cols + (c + 1)],
        );
        expect(z).toBeGreaterThan(minNeighbor);
      }
    }

    for (let r = 1; r < rows - 1; r++) {
      expect(conditioned[r * cols + 4]).toBeLessThan(conditioned[r * cols + 2]);
    }
  });
});
