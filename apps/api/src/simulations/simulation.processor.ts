import { Inject, Logger, Optional } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import type { FloodSimulationEngine } from '@nascente/simulation-engine';
import { SIMULATION_QUEUE_NAME } from '../queue/simulation-queue.constants.js';
import {
  FLOOD_SIMULATION_ENGINE,
  SimulationEngineRegistry,
} from './engine.provider.js';
import {
  SIMULATION_EXECUTION_STORE,
  type SimulationExecutionStore,
  type SimulationJobPayload,
} from './simulation-store.interface.js';

@Processor(SIMULATION_QUEUE_NAME)
export class SimulationProcessor extends WorkerHost {
  private readonly logger = new Logger(SimulationProcessor.name);

  constructor(
    @Inject(FLOOD_SIMULATION_ENGINE)
    private readonly defaultEngine: FloodSimulationEngine,
    @Inject(SIMULATION_EXECUTION_STORE)
    private readonly store: SimulationExecutionStore,
    @Optional()
    private readonly registry?: SimulationEngineRegistry,
  ) {
    super();
  }

  async process(job: Job<SimulationJobPayload>): Promise<void> {
    const { runId } = job.data;

    try {
      await this.store.markRunning(runId);
      const requestedEngineId = this.store.loadSimulationEngineId
        ? await this.store.loadSimulationEngineId(runId)
        : this.defaultEngine.metadata.id;
      const engine = this.registry
        ? this.registry.resolve(requestedEngineId)
        : this.defaultEngine;

      this.logger.log(`Iniciando simulação ${runId} no motor ${engine.metadata.id}`);
      const input = await this.store.loadSimulationInput(runId);

      let lastPersistedPercent = 0;
      const output = await engine.run(input, (percent) => {
        if (percent - lastPersistedPercent >= 10 || percent === 100) {
          lastPersistedPercent = percent;
          void job.updateProgress(percent);
          void this.store.updateProgress(runId, percent);
        }
      });

      await this.store.saveCompletedResult(runId, output);
      await job.updateProgress(100);
      this.logger.log(`Simulação ${runId} concluída com sucesso.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro interno na simulação.';
      this.logger.error(`Falha na simulação ${runId}: ${message}`);
      await this.store.markFailed(runId, message);
      throw error;
    }
  }
}
