import { Injectable, type Provider } from '@nestjs/common';
import type { SimulationEngineId } from '@nascente/shared-types';
import {
  HecRas2dAdapter,
  SaintVenant2dSimulationEngine,
  ScsCnGridSimulationEngine,
  type FloodSimulationEngine,
} from '@nascente/simulation-engine';

export const FLOOD_SIMULATION_ENGINE = Symbol('FLOOD_SIMULATION_ENGINE');

@Injectable()
export class SimulationEngineRegistry {
  private readonly engines: Record<SimulationEngineId, FloodSimulationEngine>;

  constructor() {
    this.engines = {
      'saint-venant-2d-v1': new SaintVenant2dSimulationEngine(),
      'scs-cn-grid-v1': new ScsCnGridSimulationEngine(),
      'hec-ras-2d': new HecRas2dAdapter(process.env.HEC_RAS_BIN),
    };
  }

  getDefault(): FloodSimulationEngine {
    return this.engines['saint-venant-2d-v1'];
  }

  resolve(engineId?: string | null): FloodSimulationEngine {
    if (engineId && engineId in this.engines) {
      return this.engines[engineId as SimulationEngineId];
    }
    return this.getDefault();
  }
}

export const SimulationEngineProvider: Provider = {
  provide: FLOOD_SIMULATION_ENGINE,
  useFactory: () => new SaintVenant2dSimulationEngine(),
};
