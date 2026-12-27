import type { SimulationInput, SimulationOutput } from '@nascente/simulation-engine';

export interface SimulationJobPayload {
  runId: string;
}

export interface SimulationExecutionStore {
  loadSimulationInput(runId: string): Promise<SimulationInput>;
  markRunning(runId: string): Promise<void>;
  updateProgress(runId: string, progressPercent: number): Promise<void>;
  saveCompletedResult(runId: string, output: SimulationOutput): Promise<void>;
  markFailed(runId: string, errorMessage: string): Promise<void>;
}

export const SIMULATION_EXECUTION_STORE = Symbol('SIMULATION_EXECUTION_STORE');
