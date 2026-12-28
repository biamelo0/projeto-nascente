import { LAND_USE_CATALOG, type ProjectDetailDto } from '@nascente/shared-types';

export interface TerrainDiagnostics {
  minElevationM: number;
  maxElevationM: number;
  reliefDropM: number;
  meanSlopePercent: number;
  maxSlopePercent: number;
  weightedAverageCn: number;
  forestPercent: number;
  imperviousPercent: number;
  restorablePercent: number;
  restorableHectares: number;
  riverFeatureCount: number;
  namedRivers: string[];
  susceptibilityLevel: 'Baixa' | 'Moderada' | 'Alta';
  susceptibilitySummary: string;
}

const GENERIC_WATERWAY_LABELS = new Set([
  'river',
  'stream',
  'canal',
  'drain',
  'brook',
  'ditch',
]);

export function computeTerrainDiagnostics(
  project: ProjectDetailDto | null,
): TerrainDiagnostics | null {
  if (!project?.grid || !project.elevationMeters || !project.landUseGrid) {
    return null;
  }

  const { rows, cols, cellSizeMeters } = project.grid;
  const elevations = project.elevationMeters;
  const landUse = project.landUseGrid;
  const cellCount = rows * cols;
  const cellAreaHa = (cellSizeMeters * cellSizeMeters) / 10000;

  let minElevationM = Infinity;
  let maxElevationM = -Infinity;
  for (let i = 0; i < elevations.length; i++) {
    const z = elevations[i];
    if (z < minElevationM) minElevationM = z;
    if (z > maxElevationM) maxElevationM = z;
  }

  let slopeSum = 0;
  let maxSlopePercent = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const zL = elevations[r * cols + Math.max(0, c - 1)];
      const zR = elevations[r * cols + Math.min(cols - 1, c + 1)];
      const zU = elevations[Math.max(0, r - 1) * cols + c];
      const zD = elevations[Math.min(rows - 1, r + 1) * cols + c];
      const dx = (c === 0 || c === cols - 1 ? 1 : 2) * cellSizeMeters;
      const dy = (r === 0 || r === rows - 1 ? 1 : 2) * cellSizeMeters;
      const grad = Math.hypot((zR - zL) / dx, (zD - zU) / dy) * 100;
      slopeSum += grad;
      if (grad > maxSlopePercent) maxSlopePercent = grad;
    }
  }

  let cnSum = 0;
  let forestCells = 0;
  let imperviousCells = 0;
  let restorableCells = 0;

  for (let i = 0; i < landUse.length; i++) {
    const code = landUse[i];
    const spec = LAND_USE_CATALOG[code] ?? LAND_USE_CATALOG.pasture_degraded;
    cnSum += spec.curveNumber;

    if (
      code === 'native_forest' ||
      code === 'riparian_restoration' ||
      code === 'agroforestry'
    ) {
      forestCells++;
    } else if (code === 'urban_impervious') {
      imperviousCells++;
    } else if (
      code === 'pasture_degraded' ||
      code === 'pasture_good' ||
      code === 'exposed_soil' ||
      code === 'cropland'
    ) {
      restorableCells++;
    }
  }

  const meanSlopePercent = slopeSum / Math.max(1, cellCount);
  const weightedAverageCn = cnSum / Math.max(1, cellCount);
  const forestPercent = (forestCells / Math.max(1, cellCount)) * 100;
  const imperviousPercent = (imperviousCells / Math.max(1, cellCount)) * 100;
  const restorablePercent = (restorableCells / Math.max(1, cellCount)) * 100;
  const restorableHectares = restorableCells * cellAreaHa;

  const riverFeatures = project.riversGeoJson?.features ?? [];
  const riverNameSet = new Set<string>();
  for (const feature of riverFeatures) {
    const rawName = feature.properties?.name;
    if (typeof rawName === 'string') {
      const cleaned = rawName.trim();
      if (cleaned.length > 0 && !GENERIC_WATERWAY_LABELS.has(cleaned.toLowerCase())) {
        riverNameSet.add(cleaned);
      }
    }
  }

  const riskScore =
    (weightedAverageCn - 55) * 1.1 + meanSlopePercent * 1.4 + imperviousPercent * 0.6;

  let susceptibilityLevel: 'Baixa' | 'Moderada' | 'Alta' = 'Baixa';
  let susceptibilitySummary =
    'Boa cobertura vegetal ou terreno suave favorece infiltração no modelo simplificado.';

  if (riskScore >= 42) {
    susceptibilityLevel = 'Alta';
    susceptibilitySummary =
      'Combinação de declividade acentuada e/ou alta impermeabilização/CN acelera o escoamento superficial.';
  } else if (riskScore >= 24) {
    susceptibilityLevel = 'Moderada';
    susceptibilitySummary =
      'Escoamento moderado; restaurar áreas abertas ou faixas ciliares tende a amortecer picos de cheia.';
  }

  return {
    minElevationM,
    maxElevationM,
    reliefDropM: maxElevationM - minElevationM,
    meanSlopePercent,
    maxSlopePercent,
    weightedAverageCn,
    forestPercent,
    imperviousPercent,
    restorablePercent,
    restorableHectares,
    riverFeatureCount: riverFeatures.length,
    namedRivers: Array.from(riverNameSet).slice(0, 5),
    susceptibilityLevel,
    susceptibilitySummary,
  };
}
