import { describe, expect, it } from 'vitest';
import {
  computeCumulativeRunoffMm,
  computeIncrementalRunoffMm,
  computePotentialRetentionMm,
} from '../hydro/scs-cn.js';

describe('SCS-CN hydrological infiltration', () => {
  it('computes textbook potential retention S and runoff Q for CN=80 and P=100mm', () => {
    const s = computePotentialRetentionMm(80);
    expect(s).toBeCloseTo(63.5, 4);

    const runoff = computeCumulativeRunoffMm(100, 80);
    const expected = Math.pow(100 - 0.2 * 63.5, 2) / (100 - 0.2 * 63.5 + 63.5);
    expect(runoff).toBeCloseTo(expected, 6);
  });

  it('produces zero runoff while rainfall does not exceed initial abstraction Ia', () => {
    const s = computePotentialRetentionMm(60);
    const ia = 0.2 * s;
    expect(computeCumulativeRunoffMm(ia * 0.5, 60)).toBe(0);
    expect(computeCumulativeRunoffMm(ia, 60)).toBe(0);
    expect(computeCumulativeRunoffMm(ia + 1, 60)).toBeGreaterThan(0);
  });

  it('increases runoff monotonically as curve number increases', () => {
    const rainMm = 90;
    const cns = [50, 58, 68, 78, 86, 94, 100];
    const runoffs = cns.map((cn) => computeCumulativeRunoffMm(rainMm, cn));

    for (let i = 1; i < runoffs.length; i++) {
      expect(runoffs[i]).toBeGreaterThanOrEqual(runoffs[i - 1]);
    }
    expect(runoffs[runoffs.length - 1]).toBeCloseTo(rainMm, 8);
  });

  it('conserves exact mass between incremental runoff and infiltration across substeps', () => {
    const totalRain = 110;
    const steps = 40;
    const stepRain = totalRain / steps;
    let prevRain = 0;
    let sumRunoff = 0;
    let sumInfiltrated = 0;

    for (let i = 0; i < steps; i++) {
      const nextRain = prevRain + stepRain;
      const { runoffMm, infiltratedMm } = computeIncrementalRunoffMm(prevRain, nextRain, 76);
      expect(runoffMm).toBeGreaterThanOrEqual(0);
      expect(infiltratedMm).toBeGreaterThanOrEqual(0);
      sumRunoff += runoffMm;
      sumInfiltrated += infiltratedMm;
      prevRain = nextRain;
    }

    expect(sumRunoff + sumInfiltrated).toBeCloseTo(totalRain, 9);
    expect(sumRunoff).toBeCloseTo(computeCumulativeRunoffMm(totalRain, 76), 9);
  });
});
