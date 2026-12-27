import { describe, expect, it, vi } from 'vitest';
import type { Job } from 'bullmq';
import {
  ScsCnGridSimulationEngine,
  compareSimulationOutputs,
  createFictionalRibeiraoClaroFixture,
  type SimulationInput,
  type SimulationOutput,
} from '@nascente/simulation-engine';
import { SimulationProcessor } from '../simulations/simulation.processor.js';
import type {
  SimulationExecutionStore,
  SimulationJobPayload,
} from '../simulations/simulation-store.interface.js';

function createInMemoryStore(inputs: Record<string, SimulationInput>) {
  const states: Record<
    string,
    {
      status: 'queued' | 'running' | 'completed' | 'failed';
      progress: number;
      output?: SimulationOutput;
      error?: string;
    }
  > = {};

  for (const runId of Object.keys(inputs)) {
    states[runId] = { status: 'queued', progress: 0 };
  }

  const store: SimulationExecutionStore = {
    async loadSimulationInput(runId: string) {
      const input = inputs[runId];
      if (!input) throw new Error(`Run ${runId} não encontrado.`);
      return input;
    },
    async markRunning(runId: string) {
      states[runId] = { ...(states[runId] ?? { progress: 0 }), status: 'running', progress: 1 };
    },
    async updateProgress(runId: string, progressPercent: number) {
      if (states[runId]) {
        states[runId].progress = progressPercent;
      }
    },
    async saveCompletedResult(runId: string, output: SimulationOutput) {
      states[runId] = { status: 'completed', progress: 100, output };
    },
    async markFailed(runId: string, errorMessage: string) {
      states[runId] = {
        ...(states[runId] ?? { progress: 0 }),
        status: 'failed',
        error: errorMessage,
      };
    },
  };

  return { store, states };
}

describe('SimulationProcessor pipeline', () => {
  it('executes queued baseline and restored jobs through the decoupled engine and conserves volume', async () => {
    const fixture = createFictionalRibeiraoClaroFixture();
    const baseInput: SimulationInput = {
      grid: fixture.grid,
      elevationMeters: fixture.elevationMeters,
      landUseGrid: fixture.landUseGrid,
      rainfall: {
        totalMillimeters: 95,
        durationHours: 2,
        distribution: 'scs_peak',
      },
      outputFrameCount: 12,
    };

    const { store, states } = createInMemoryStore({
      'run-baseline': baseInput,
      'run-restored': {
        ...baseInput,
        restorationOverrides: fixture.sampleRestorationOverrides,
      },
    });

    const engine = new ScsCnGridSimulationEngine();
    const processor = new SimulationProcessor(engine, store);

    const progressUpdates: number[] = [];
    const makeJob = (runId: string) =>
      ({
        data: { runId },
        updateProgress: vi.fn(async (pct: number) => {
          progressUpdates.push(pct);
        }),
      }) as unknown as Job<SimulationJobPayload>;

    await processor.process(makeJob('run-baseline'));
    await processor.process(makeJob('run-restored'));

    expect(states['run-baseline'].status).toBe('completed');
    expect(states['run-baseline'].progress).toBe(100);
    expect(states['run-restored'].status).toBe('completed');
    expect(states['run-restored'].progress).toBe(100);
    expect(progressUpdates).toContain(100);

    const baseOut = states['run-baseline'].output!;
    const restOut = states['run-restored'].output!;

    expect(baseOut.massBalance.isConserved).toBe(true);
    expect(restOut.massBalance.isConserved).toBe(true);
    expect(baseOut.frames.length).toBeGreaterThanOrEqual(2);

    const comparison = compareSimulationOutputs(baseOut, restOut);
    expect(comparison.totalRunoffVolumeM3.absoluteDelta).toBeLessThan(0);
    expect(comparison.maxDepthMeters.absoluteDelta).toBeLessThan(0);
  });

  it('marks run as failed and records error message when input loading fails', async () => {
    const { store, states } = createInMemoryStore({});
    const processor = new SimulationProcessor(new ScsCnGridSimulationEngine(), store);
    const badJob = {
      data: { runId: 'missing-run' },
      updateProgress: vi.fn(async () => undefined),
    } as unknown as Job<SimulationJobPayload>;

    await expect(processor.process(badJob)).rejects.toThrow(/missing-run/);
    expect(states['missing-run'].status).toBe('failed');
    expect(states['missing-run'].error).toMatch(/missing-run/);
  });
});
