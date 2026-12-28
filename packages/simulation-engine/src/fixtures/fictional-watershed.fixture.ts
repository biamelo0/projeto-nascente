import type { GridMetadata, LandUseCode } from '@nascente/shared-types';
import type { CellOverride } from '../ports/flood-simulation-engine.port.js';

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, string | number | boolean>;
    geometry:
      | { type: 'Polygon'; coordinates: number[][][] }
      | { type: 'LineString'; coordinates: number[][] };
  }>;
}

export interface FictionalWatershedFixture {
  name: string;
  description: string;
  isFictional: true;
  grid: GridMetadata;
  elevationMeters: number[];
  landUseGrid: LandUseCode[];
  boundaryGeoJson: GeoJsonFeatureCollection;
  riversGeoJson: GeoJsonFeatureCollection;
  sampleRestorationOverrides: CellOverride[];
  sampleRestorationPolygon: {
    type: 'Polygon';
    coordinates: number[][][];
  };
}

function cellCenterToLngLat(
  row: number,
  col: number,
  grid: GridMetadata,
): [number, number] {
  const [minLng, minLat, maxLng, maxLat] = grid.bbox;
  const lng = minLng + ((col + 0.5) / grid.cols) * (maxLng - minLng);
  const lat = maxLat - ((row + 0.5) / grid.rows) * (maxLat - minLat);
  return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
}

function mainStreamColForRow(row: number, cols: number): number {
  const center = (cols - 1) * 0.5;
  return center + Math.sin(row * 0.22) * 2.8;
}

function tributaryColForRow(row: number, cols: number): number {
  const joinRow = 20;
  const joinCol = mainStreamColForRow(joinRow, cols);
  const t = row / joinRow;
  return cols * 0.82 * (1 - t) + joinCol * t;
}

export function createFictionalRibeiraoClaroFixture(): FictionalWatershedFixture {
  const rows = 40;
  const cols = 40;
  const cellSizeMeters = 30;
  const bbox: [number, number, number, number] = [-46.652, -23.562, -46.64, -23.551];
  const grid: GridMetadata = { rows, cols, cellSizeMeters, bbox };

  const elevationMeters: number[] = new Array(rows * cols);
  const landUseGrid: LandUseCode[] = new Array(rows * cols);
  const sampleRestorationOverrides: CellOverride[] = [];

  for (let r = 0; r < rows; r++) {
    const northToSouth = r / (rows - 1);
    const streamCol = mainStreamColForRow(r, cols);
    const tribCol = tributaryColForRow(r, cols);

    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const distMain = Math.abs(c - streamCol);
      const distTrib = r <= 20 ? Math.abs(c - tribCol) : 99;

      const baseSlope = 755 - northToSouth * 58;
      const floodplainFactor = r >= 27 && r <= 36 ? 0.35 : 1;
      const valleyWalls = Math.pow(distMain / (cols * 0.5), 1.45) * 34 * floodplainFactor;
      const channelCarve = Math.exp(-Math.pow(distMain / 1.5, 2)) * 4.2;
      const tribCarve =
        r <= 20 ? Math.exp(-Math.pow(distTrib / 1.2, 2)) * 2.1 : 0;
      const gentleFloodplainFlat =
        r >= 28 && r <= 35 && distMain < 6 ? -1.4 * Math.exp(-Math.pow((r - 32) / 3, 2)) : 0;

      const elevation =
        baseSlope + valleyWalls - channelCarve - tribCarve + gentleFloodplainFlat;
      elevationMeters[idx] = Number(elevation.toFixed(2));

      let landUse: LandUseCode = 'pasture_degraded';
      if (distMain <= 0.9 || (r <= 20 && distTrib <= 0.8)) {
        landUse = 'water_channel';
      } else if (r <= 6 || c <= 3 || c >= cols - 4) {
        landUse = 'native_forest';
      } else if (r >= 29 && r <= 36 && distMain <= 5.5) {
        landUse = 'urban_impervious';
      } else if (r >= 10 && r <= 22 && c < streamCol - 3) {
        landUse = 'exposed_soil';
      } else if (r >= 12 && r <= 27 && c > streamCol + 4) {
        landUse = 'cropland';
      } else if (r >= 23 && r <= 28) {
        landUse = 'pasture_good';
      }

      landUseGrid[idx] = landUse;

      const inRestorationBand =
        r >= 8 &&
        r <= 27 &&
        landUse !== 'water_channel' &&
        landUse !== 'native_forest' &&
        landUse !== 'urban_impervious' &&
        (distMain <= 7.5 || (r >= 10 && r <= 22 && c < streamCol));

      if (inRestorationBand) {
        sampleRestorationOverrides.push({
          cellIndex: idx,
          landUse: distMain <= 4 ? 'riparian_restoration' : 'native_forest',
        });
      }
    }
  }

  const [minLng, minLat, maxLng, maxLat] = bbox;
  const dLng = maxLng - minLng;
  const dLat = maxLat - minLat;
  const pt = (fx: number, fy: number): [number, number] => [
    Number((minLng + fx * dLng).toFixed(6)),
    Number((minLat + fy * dLat).toFixed(6)),
  ];

  const organicBoundaryRing: number[][] = [
    pt(0.46, 0.02),
    pt(0.62, 0.05),
    pt(0.76, 0.16),
    pt(0.88, 0.34),
    pt(0.95, 0.54),
    pt(0.96, 0.74),
    pt(0.87, 0.9),
    pt(0.7, 0.97),
    pt(0.48, 0.98),
    pt(0.26, 0.95),
    pt(0.11, 0.84),
    pt(0.05, 0.66),
    pt(0.06, 0.45),
    pt(0.15, 0.25),
    pt(0.29, 0.1),
    pt(0.46, 0.02),
  ];

  const boundaryGeoJson: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          name: 'Microbacia Ribeirão Claro (Dados Fictícios)',
          isFictional: true,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [organicBoundaryRing],
        },
      },
    ],
  };

  const mainStreamCoords: number[][] = [];
  for (let r = 0; r < rows; r++) {
    mainStreamCoords.push(cellCenterToLngLat(r, mainStreamColForRow(r, cols), grid));
  }

  const tributaryCoords: number[][] = [];
  for (let r = 0; r <= 20; r++) {
    tributaryCoords.push(cellCenterToLngLat(r, tributaryColForRow(r, cols), grid));
  }

  const riversGeoJson: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          name: 'Ribeirão Claro (Fictício)',
          order: 2,
          isFictional: true,
        },
        geometry: {
          type: 'LineString',
          coordinates: mainStreamCoords,
        },
      },
      {
        type: 'Feature',
        properties: {
          name: 'Córrego das Pedras (Fictício)',
          order: 1,
          isFictional: true,
        },
        geometry: {
          type: 'LineString',
          coordinates: tributaryCoords,
        },
      },
    ],
  };

  const sw = cellCenterToLngLat(27, 8, grid);
  const se = cellCenterToLngLat(27, 29, grid);
  const ne = cellCenterToLngLat(8, 29, grid);
  const nw = cellCenterToLngLat(8, 8, grid);

  const sampleRestorationPolygon = {
    type: 'Polygon' as const,
    coordinates: [[sw, se, ne, nw, sw]],
  };

  return {
    name: 'Microbacia Ribeirão Claro (Dados Fictícios)',
    description:
      'Microbacia sintética de 144 hectares criada exclusivamente para demonstração educativa do impacto de reflorestamento sobre cheias.',
    isFictional: true,
    grid,
    elevationMeters,
    landUseGrid,
    boundaryGeoJson,
    riversGeoJson,
    sampleRestorationOverrides,
    sampleRestorationPolygon,
  };
}
