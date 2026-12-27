import { describe, expect, it } from 'vitest';
import { buildHyetograph } from '../hydro/rainfall.js';

describe('Hyetograph builder', () => {
  it('conserves total rainfall depth for uniform distribution with drainage tail', () => {
    const steps = buildHyetograph(75, 2, 1, 60, 'uniform');
    expect(steps.length).toBe(180);

    const total = steps.reduce((acc, s) => acc + s.incrementalRainMm, 0);
    expect(total).toBeCloseTo(75, 10);

    const tailRain = steps.slice(120).reduce((acc, s) => acc + s.incrementalRainMm, 0);
    expect(tailRain).toBe(0);
  });

  it('conserves total rainfall depth and peaks mid-storm for scs_peak distribution', () => {
    const steps = buildHyetograph(120, 2, 0.5, 60, 'scs_peak');
    const total = steps.reduce((acc, s) => acc + s.incrementalRainMm, 0);
    expect(total).toBeCloseTo(120, 10);

    const rainOnly = steps.slice(0, 120);
    const maxStep = rainOnly.reduce(
      (best, cur) => (cur.incrementalRainMm > best.incrementalRainMm ? cur : best),
      rainOnly[0],
    );
    expect(maxStep.stepIndex).toBeGreaterThan(30);
    expect(maxStep.stepIndex).toBeLessThan(75);
  });
});
