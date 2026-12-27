import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type {
  RunComparisonResponseDto,
  SimulationRunDetailDto,
  SimulationRunDto,
} from '@nascente/shared-types';
import {
  compareSimulationOutputs,
  type FloodSimulationEngine,
  type SimulationOutput,
} from '@nascente/simulation-engine';
import { SIMULATION_QUEUE_NAME } from '../queue/simulation-queue.constants.js';
import { FLOOD_SIMULATION_ENGINE } from './engine.provider.js';
import type { SimulationJobPayload } from './simulation-store.interface.js';
import { SimulationsRepository } from './simulations.repository.js';

@Injectable()
export class SimulationsService {
  constructor(
    @InjectQueue(SIMULATION_QUEUE_NAME)
    private readonly simulationQueue: Queue<SimulationJobPayload>,
    @Inject(FLOOD_SIMULATION_ENGINE)
    private readonly engine: FloodSimulationEngine,
    private readonly repository: SimulationsRepository,
  ) {}

  async enqueueSimulation(
    projectId: string,
    input: {
      rainfallScenarioId: string;
      restorationPlanId?: string | null;
      baselineRunId?: string | null;
    },
  ): Promise<SimulationRunDto> {
    if (!input.rainfallScenarioId) {
      throw new BadRequestException('rainfallScenarioId é obrigatório.');
    }

    const queuedRun = await this.repository.createQueuedRun({
      projectId,
      rainfallScenarioId: input.rainfallScenarioId,
      restorationPlanId: input.restorationPlanId ?? null,
      baselineRunId: input.baselineRunId ?? null,
      engineId: this.engine.metadata.id,
    });

    try {
      await this.repository.loadSimulationInput(queuedRun.id);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Projeto incompleto para simulação.';
      await this.repository.markFailed(queuedRun.id, message);
      throw new BadRequestException(message);
    }

    try {
      await this.simulationQueue.add(
        'run-flood-simulation',
        { runId: queuedRun.id },
        {
          jobId: queuedRun.id,
          attempts: 1,
          removeOnComplete: 50,
          removeOnFail: 50,
        },
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Fila Redis/BullMQ indisponível.';
      await this.repository.markFailed(queuedRun.id, `Erro ao enfileirar: ${message}`);
      throw new ServiceUnavailableException(
        'Redis (BullMQ) indisponível. Verifique se o Docker Compose está rodando (npm run infra:up).',
      );
    }

    return queuedRun;
  }

  listProjectRuns(projectId: string): Promise<SimulationRunDto[]> {
    return this.repository.listByProject(projectId);
  }

  getRunDetail(runId: string, includeFrames = true): Promise<SimulationRunDetailDto> {
    return this.repository.findById(runId, includeFrames);
  }

  async compareRuns(
    baselineRunId: string,
    restoredRunId: string,
  ): Promise<RunComparisonResponseDto> {
    if (!baselineRunId || !restoredRunId) {
      throw new BadRequestException(
        'Informe baselineRunId e restoredRunId para comparação.',
      );
    }

    const [baseline, restored] = await Promise.all([
      this.repository.findById(baselineRunId, false),
      this.repository.findById(restoredRunId, false),
    ]);

    if (baseline.status !== 'completed' || !baseline.summary || !baseline.massBalance) {
      throw new BadRequestException('A simulação base ainda não foi concluída.');
    }
    if (restored.status !== 'completed' || !restored.summary || !restored.massBalance) {
      throw new BadRequestException('A simulação com reflorestamento ainda não foi concluída.');
    }

    const baselineOutput: SimulationOutput = {
      engine: this.engine.metadata,
      summary: baseline.summary,
      massBalance: baseline.massBalance,
      frames: [],
    };
    const restoredOutput: SimulationOutput = {
      engine: this.engine.metadata,
      summary: restored.summary,
      massBalance: restored.massBalance,
      frames: [],
    };

    return {
      baselineRun: baseline,
      restoredRun: restored,
      comparison: compareSimulationOutputs(baselineOutput, restoredOutput),
    };
  }
}
