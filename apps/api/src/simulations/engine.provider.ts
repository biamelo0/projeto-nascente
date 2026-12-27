import type { Provider } from '@nestjs/common';
import { ScsCnGridSimulationEngine } from '@nascente/simulation-engine';

export const FLOOD_SIMULATION_ENGINE = Symbol('FLOOD_SIMULATION_ENGINE');

export const SimulationEngineProvider: Provider = {
  provide: FLOOD_SIMULATION_ENGINE,
  useFactory: () => new ScsCnGridSimulationEngine(),
};
