export const PROJECT_BRAND = {
  name: 'Nascente',
  slogan: 'Simule hoje, recupere para o amanhã.',
} as const;

export const EDUCATIONAL_DISCLAIMER = {
  badge: 'Protótipo Educativo • Não calibrado',
  shortNotice:
    'Protótipo educativo e experimental. Modelo simplificado, não calibrado para dados reais e inadequado para alertas ou decisões de emergência.',
  fullNotice:
    'O Nascente é um protótipo educativo para explorar o efeito do uso do solo e do reflorestamento sobre o escoamento superficial em pequenas bacias. O motor inicial utiliza o método SCS-CN acoplado a um escoamento celular 2D simplificado, sem calibração hidrométrica local e sem representar drenagem urbana subterrânea, estruturas hidráulicas ou equações completas de Saint-Venant. Não utilize estes resultados para defesa civil, projetos de engenharia ou decisões de emergência.',
  fictionalDataNotice:
    'A bacia de exemplo embutida ("Microbacia Ribeirão Claro — Dados Fictícios") é inteiramente sintética e criada apenas para demonstração educativa.',
} as const;

export type WorkflowStep = 'area' | 'rain' | 'reforestation' | 'comparison' | 'engineering';

export type HydraulicStructureType = 'storm_drain' | 'bridge' | 'dam';

export type SimulationEngineId = 'saint-venant-2d-v1' | 'scs-cn-grid-v1' | 'hec-ras-2d';

export type LandUseCode =
  | 'native_forest'
  | 'riparian_restoration'
  | 'agroforestry'
  | 'pasture_good'
  | 'pasture_degraded'
  | 'cropland'
  | 'exposed_soil'
  | 'urban_impervious'
  | 'water_channel';

export interface LandUseSpec {
  code: LandUseCode;
  label: string;
  description: string;
  curveNumber: number;
  manningN: number;
  color: string;
  isRestorationOption: boolean;
}

export const LAND_USE_CATALOG: Record<LandUseCode, LandUseSpec> = {
  native_forest: {
    code: 'native_forest',
    label: 'Floresta Nativa',
    description: 'Cobertura florestal densa com serrapilheira e alta infiltração.',
    curveNumber: 55,
    manningN: 0.12,
    color: '#1b5e3c',
    isRestorationOption: true,
  },
  riparian_restoration: {
    code: 'riparian_restoration',
    label: 'Mata Ciliar (Restauração)',
    description: 'Faixa de recuperação florestal ao longo de nascentes e cursos d’água.',
    curveNumber: 58,
    manningN: 0.1,
    color: '#2e8b57',
    isRestorationOption: true,
  },
  agroforestry: {
    code: 'agroforestry',
    label: 'Sistema Agroflorestal',
    description: 'Consórcio de árvores nativas com culturas de cobertura.',
    curveNumber: 64,
    manningN: 0.08,
    color: '#4ea86d',
    isRestorationOption: true,
  },
  pasture_good: {
    code: 'pasture_good',
    label: 'Pastagem Conservada',
    description: 'Pastagem com boa cobertura vegetal e menor compactação.',
    curveNumber: 74,
    manningN: 0.045,
    color: '#a3c962',
    isRestorationOption: false,
  },
  pasture_degraded: {
    code: 'pasture_degraded',
    label: 'Pastagem Degradada',
    description: 'Solo parcialmente compactado com baixa infiltração.',
    curveNumber: 84,
    manningN: 0.035,
    color: '#d4b46a',
    isRestorationOption: false,
  },
  cropland: {
    code: 'cropland',
    label: 'Lavoura Convencional',
    description: 'Área agrícola com exposição sazonal do solo.',
    curveNumber: 80,
    manningN: 0.04,
    color: '#d99b52',
    isRestorationOption: false,
  },
  exposed_soil: {
    code: 'exposed_soil',
    label: 'Solo Exposto',
    description: 'Solo descoberto sujeito a selamento superficial e erosão.',
    curveNumber: 89,
    manningN: 0.025,
    color: '#b87a56',
    isRestorationOption: false,
  },
  urban_impervious: {
    code: 'urban_impervious',
    label: 'Área Impermeável / Urbana',
    description: 'Superfícies pavimentadas e telhados com altíssimo escoamento.',
    curveNumber: 94,
    manningN: 0.018,
    color: '#6b7280',
    isRestorationOption: false,
  },
  water_channel: {
    code: 'water_channel',
    label: 'Calha de Rio / Corpo d’Água',
    description: 'Leito do curso d’água principal.',
    curveNumber: 98,
    manningN: 0.03,
    color: '#0e7490',
    isRestorationOption: false,
  },
};

export interface DepthLegendBand {
  id: 'shallow' | 'moderate' | 'high' | 'critical';
  minMeters: number;
  maxMeters: number | null;
  rangeLabel: string;
  severityLabel: string;
  color: string;
  patternType: 'dots' | 'diagonal' | 'crosshatch' | 'solid-dense';
}

export const DEPTH_LEGEND_BANDS: DepthLegendBand[] = [
  {
    id: 'shallow',
    minMeters: 0.05,
    maxMeters: 0.25,
    rangeLabel: '0,05 – 0,25 m',
    severityLabel: 'Lâmina rasa',
    color: '#7dd3fc',
    patternType: 'dots',
  },
  {
    id: 'moderate',
    minMeters: 0.25,
    maxMeters: 0.6,
    rangeLabel: '0,25 – 0,60 m',
    severityLabel: 'Alagamento moderado',
    color: '#0284c7',
    patternType: 'diagonal',
  },
  {
    id: 'high',
    minMeters: 0.6,
    maxMeters: 1.2,
    rangeLabel: '0,60 – 1,20 m',
    severityLabel: 'Alagamento alto',
    color: '#1d4ed8',
    patternType: 'crosshatch',
  },
  {
    id: 'critical',
    minMeters: 1.2,
    maxMeters: null,
    rangeLabel: '> 1,20 m',
    severityLabel: 'Crítico',
    color: '#1e1b4b',
    patternType: 'solid-dense',
  },
];

export type RainfallDistribution = 'uniform' | 'scs_peak';

export interface GridMetadata {
  rows: number;
  cols: number;
  cellSizeMeters: number;
  bbox: [number, number, number, number];
}

export type SimulationStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface EngineMetadata {
  id: string;
  name: string;
  version: string;
  isCalibrated: boolean;
  isEducationalPrototype: boolean;
  assumptions: string[];
  limitations: string[];
}

export interface MassBalanceReport {
  rainfallVolumeM3: number;
  infiltratedVolumeM3: number;
  storedOnGridVolumeM3: number;
  outflowVolumeM3: number;
  evapotranspiredVolumeM3?: number;
  subsurfaceBaseflowVolumeM3?: number;
  drainageCapturedVolumeM3?: number;
  balanceErrorM3: number;
  relativeErrorPercent: number;
  isConserved: boolean;
}

export interface SimulationSummaryMetrics {
  floodedAreaM2: number;
  floodedAreaHectares: number;
  floodDepthThresholdMeters: number;
  maxDepthMeters: number;
  meanFloodedDepthMeters: number;
  totalRunoffVolumeM3: number;
  totalOutflowVolumeM3: number;
  peakOutflowM3PerSec: number;
  timeToPeakMinutes: number;
}

export interface ComparisonDelta {
  baseline: number;
  restored: number;
  absoluteDelta: number;
  percentChange: number;
}

export interface ScenarioComparisonMetrics {
  floodedAreaHectares: ComparisonDelta;
  maxDepthMeters: ComparisonDelta;
  meanFloodedDepthMeters: ComparisonDelta;
  totalRunoffVolumeM3: ComparisonDelta;
  totalOutflowVolumeM3: ComparisonDelta;
  peakOutflowM3PerSec: ComparisonDelta;
}

export interface ServiceDependencyStatus {
  status: 'up' | 'down';
  detail?: string;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  disclaimer: string;
  dependencies: {
    postgres: ServiceDependencyStatus & { postgisVersion?: string };
    redis: ServiceDependencyStatus;
  };
  simulationEngine: EngineMetadata;
}

export type WatershedLayerType = 'relief' | 'rivers' | 'land_use';

export interface GeoJsonGeometry {
  type: 'Point' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon' | 'GeometryCollection';
  coordinates?: unknown;
  geometries?: GeoJsonGeometry[];
}

export interface GeoJsonFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: GeoJsonGeometry;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export interface ProjectSummaryDto {
  id: string;
  name: string;
  description: string;
  isFictionalSample: boolean;
  grid: GridMetadata | null;
  createdAt: string;
  updatedAt: string;
}

export interface WatershedLayerSummaryDto {
  id: string;
  projectId: string;
  layerType: WatershedLayerType;
  sourceFilename: string;
  isFictional: boolean;
  createdAt: string;
}

export interface RainfallScenarioDto {
  id: string;
  projectId: string;
  name: string;
  totalMillimeters: number;
  durationHours: number;
  distribution: RainfallDistribution;
  createdAt: string;
}

export interface RestorationPlanDto {
  id: string;
  projectId: string;
  name: string;
  targetLandUse: LandUseCode;
  targetCurveNumber: number;
  targetManningN: number;
  areaGeoJson: GeoJsonGeometry;
  areaHectares: number;
  affectedCellCount: number;
  affectedCellIndices: number[];
  createdAt: string;
}

export interface CompactDepthCellDto {
  cellIndex: number;
  depthMm: number;
}

export interface SimulationFrameDto {
  stepIndex: number;
  elapsedMinutes: number;
  rainfallRateMmPerHour: number;
  maxDepthMeters: number;
  floodedAreaM2: number;
  outflowM3PerSec: number;
  cells: CompactDepthCellDto[];
}

export interface SimulationRunDto {
  id: string;
  projectId: string;
  rainfallScenarioId: string;
  restorationPlanId: string | null;
  baselineRunId: string | null;
  engineId: string;
  status: SimulationStatus;
  progressPercent: number;
  summary: SimulationSummaryMetrics | null;
  massBalance: MassBalanceReport | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface SimulationRunDetailDto extends SimulationRunDto {
  frames: SimulationFrameDto[];
}

export interface HydraulicStructureParams {
  capacityM3PerSec?: number;
  conveyanceFactor?: number;
  crestHeightMeters?: number;
  spillwayCoeff?: number;
}

export interface HydraulicStructureDto {
  id: string;
  projectId: string;
  structureType: HydraulicStructureType;
  name: string;
  geoJson: GeoJsonGeometry;
  params: HydraulicStructureParams;
  affectedCellIndices: number[];
  createdAt: string;
}

export interface SimulationPhysicsOptions {
  engineId?: SimulationEngineId;
  evapotranspirationMmPerDay?: number;
  enableSubsurfaceFlow?: boolean;
  subsurfaceRecessionPerHour?: number;
  applyHydraulicStructures?: boolean;
  applyCalibration?: boolean;
}

export interface CalibrationParamsDto {
  cnMultiplier: number;
  manningMultiplier: number;
  stationName: string;
  nse: number;
  rmse: number;
  pbias: number;
  isCalibrated: boolean;
  calibratedAt: string;
}

export interface ObservedHydrographPoint {
  elapsedMinutes: number;
  observedOutflowM3PerSec: number;
}

export interface CalibrationSeriesPoint {
  elapsedMinutes: number;
  observedM3PerSec: number;
  simulatedM3PerSec: number;
}

export interface CalibrationMetricsDto {
  nse: number;
  rmse: number;
  pbias: number;
  observationCount: number;
}

export interface CalibrationRecordDto {
  id: string;
  projectId: string;
  rainfallScenarioId: string;
  stationName: string;
  sourceFilename: string;
  cnMultiplier: number;
  manningMultiplier: number;
  metrics: CalibrationMetricsDto;
  baselineMetrics: CalibrationMetricsDto;
  isCalibrated: boolean;
  series: CalibrationSeriesPoint[];
  createdAt: string;
}

export interface ProjectDetailDto extends ProjectSummaryDto {
  boundaryGeoJson: GeoJsonFeatureCollection | null;
  layers: WatershedLayerSummaryDto[];
  elevationMeters: number[] | null;
  landUseGrid: LandUseCode[] | null;
  riversGeoJson: GeoJsonFeatureCollection | null;
  landUseGeoJson: GeoJsonFeatureCollection | null;
  rainfallScenarios: RainfallScenarioDto[];
  restorationPlans: RestorationPlanDto[];
  hydraulicStructures: HydraulicStructureDto[];
  calibrationParams: CalibrationParamsDto | null;
  latestCalibration: CalibrationRecordDto | null;
  simulationRuns: SimulationRunDto[];
}

export interface RunComparisonResponseDto {
  baselineRun: SimulationRunDto;
  restoredRun: SimulationRunDto;
  comparison: ScenarioComparisonMetrics;
}

export interface GeocodeResultDto {
  displayName: string;
  lat: number;
  lng: number;
}

export interface HourlyForecastPointDto {
  timeIso: string;
  precipitationMm: number;
  precipitationProbability: number;
  cloudCoverPercent: number;
  temperatureC: number;
}

export type FloodRiskLevel = 'Baixo' | 'Moderado' | 'Alto' | 'Crítico';

export interface DailyRiskForecastDto {
  date: string;
  totalPrecipitationMm: number;
  maxHourlyMm: number;
  rainyHours: number;
  probabilityPercent: number;
  riskLevel: FloodRiskLevel;
}

export interface DateWeatherReportDto {
  date: string;
  isHistorical: boolean;
  source: string;
  totalPrecipitationMm: number;
  maxHourlyMm: number;
  rainyHours: number;
  peakHourLabel: string | null;
  riskLevel: FloodRiskLevel;
  hourly: Array<{ hourLabel: string; precipitationMm: number }>;
}

export interface RadarFrameDto {
  timeIso: string;
  tileUrlTemplate: string;
}

export interface WeatherForecastResponseDto {
  lat: number;
  lng: number;
  timezone: string;
  source: string;
  fetchedAt: string;
  currentPrecipitationMm: number;
  currentCloudCoverPercent: number;
  currentTemperatureC: number;
  next24hTotalMm: number;
  next72hTotalMm: number;
  peakHourMm: number;
  peakHourIso: string | null;
  radarTileUrlTemplate: string | null;
  radarFrameTimeIso: string | null;
  radarFrames?: RadarFrameDto[];
  hourly: HourlyForecastPointDto[];
  dailyForecast: DailyRiskForecastDto[];
  highestRiskDays: DailyRiskForecastDto[];
}
