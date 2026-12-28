import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { SIMULATION_QUEUE_NAME } from '../queue/simulation-queue.constants.js';
import {
  SimulationEngineProvider,
  SimulationEngineRegistry,
} from './engine.provider.js';
import { SimulationProcessor } from './simulation.processor.js';
import { SIMULATION_EXECUTION_STORE } from './simulation-store.interface.js';
import { SimulationsController } from './simulations.controller.js';
import { SimulationsRepository } from './simulations.repository.js';
import { SimulationsService } from './simulations.service.js';

@Module({
  imports: [
    BullModule.registerQueue({
      name: SIMULATION_QUEUE_NAME,
    }),
  ],
  controllers: [SimulationsController],
  providers: [
    SimulationEngineRegistry,
    SimulationEngineProvider,
    SimulationsRepository,
    {
      provide: SIMULATION_EXECUTION_STORE,
      useExisting: SimulationsRepository,
    },
    SimulationProcessor,
    SimulationsService,
  ],
  exports: [SimulationsService, SimulationEngineProvider, SimulationEngineRegistry],
})
export class SimulationsModule {}
