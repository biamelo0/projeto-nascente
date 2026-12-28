import type {
  EngineMetadata,
  GridMetadata,
  LandUseCode,
  MassBalanceReport,
  RainfallDistribution,
  SimulationSummaryMetrics,
} from '@nascente/shared-types';

export interface RainfallInput {
  totalMillimeters: number;
  durationHours: number;
  distribution: RainfallDistribution;
}

export interface CellOverride {
  cellIndex: number;
  landUse: LandUseCode;
  curveNumber?: number;
  manningN?: number;
}

export interface StormDrainFeatureInput {
  id: string;
  name: string;
  cellIndices: number[];
  capacityM3PerSec: number;
}

export interface BridgeFeatureInput {
  id: string;
  name: string;
  cellIndices: number[];
  conveyanceFactor: number;
}

export interface DamFeatureInput {
  id: string;
  name: string;
  cellIndices: number[];
  crestHeightMeters: number;
  spillwayCoeff?: number;
}

export interface HydraulicFeaturesInput {
  stormDrains?: StormDrainFeatureInput[];
  bridges?: BridgeFeatureInput[];
  dams?: DamFeatureInput[];
}

export interface CalibrationFactorsInput {
  cnMultiplier: number;
  manningMultiplier: number;
}

export interface SimulationInput {
  grid: GridMetadata;
  elevationMeters: number[];
  landUseGrid: LandUseCode[];
  restorationOverrides?: CellOverride[];
  rainfall: RainfallInput;
  drainageTailHours?: number;
  floodDepthThresholdMeters?: number;
  outputFrameCount?: number;
  evapotranspirationMmPerDay?: number;
  enableSubsurfaceFlow?: boolean;
  subsurfaceRecessionPerHour?: number;
  hydraulicFeatures?: HydraulicFeaturesInput;
  calibrationFactors?: CalibrationFactorsInput;
}

export interface CompactDepthEntry {
  cellIndex: number;
  depthMm: number;
}

export interface SimulationFrame {
  stepIndex: number;
  elapsedMinutes: number;
  rainfallRateMmPerHour: number;
  maxDepthMeters: number;
  floodedAreaM2: number;
  outflowM3PerSec: number;
  cells: CompactDepthEntry[];
}

export interface SimulationOutput {
  engine: EngineMetadata;
  summary: SimulationSummaryMetrics;
  massBalance: MassBalanceReport;
  frames: SimulationFrame[];
}

export interface FloodSimulationEngine {
  readonly metadata: EngineMetadata;
  run(
    input: SimulationInput,
    onProgress?: (percent: number) => void,
  ): Promise<SimulationOutput>;
}
