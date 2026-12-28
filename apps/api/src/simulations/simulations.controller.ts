import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type {
  RunComparisonResponseDto,
  SimulationPhysicsOptions,
  SimulationRunDetailDto,
  SimulationRunDto,
} from '@nascente/shared-types';
import { SimulationsService } from './simulations.service.js';

@Controller()
export class SimulationsController {
  constructor(private readonly simulationsService: SimulationsService) {}

  @Post('projects/:projectId/simulations')
  enqueueSimulation(
    @Param('projectId') projectId: string,
    @Body()
    body: {
      rainfallScenarioId: string;
      restorationPlanId?: string | null;
      baselineRunId?: string | null;
      physicsOptions?: SimulationPhysicsOptions;
    },
  ): Promise<SimulationRunDto> {
    return this.simulationsService.enqueueSimulation(projectId, body);
  }

  @Get('projects/:projectId/simulations')
  listProjectRuns(@Param('projectId') projectId: string): Promise<SimulationRunDto[]> {
    return this.simulationsService.listProjectRuns(projectId);
  }

  @Get('simulations/compare')
  compareRuns(
    @Query('baselineRunId') baselineRunId: string,
    @Query('restoredRunId') restoredRunId: string,
  ): Promise<RunComparisonResponseDto> {
    return this.simulationsService.compareRuns(baselineRunId, restoredRunId);
  }

  @Get('simulations/:runId')
  getRunDetail(
    @Param('runId') runId: string,
    @Query('includeFrames') includeFrames?: string,
  ): Promise<SimulationRunDetailDto> {
    return this.simulationsService.getRunDetail(runId, includeFrames !== 'false');
  }
}
