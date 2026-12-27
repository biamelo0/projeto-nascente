import {
  LAND_USE_CATALOG,
  type GeoJsonFeature,
  type GeoJsonFeatureCollection,
  type GeoJsonGeometry,
  type GridMetadata,
  type LandUseCode,
} from '@nascente/shared-types';

const MAX_GRID_DIMENSION = 120;
const METERS_PER_DEGREE_LAT = 111320;

export interface ParsedReliefResult {
  grid: GridMetadata;
  elevationMeters: number[];
  boundaryGeoJson: GeoJsonFeatureCollection;
}

export interface ParsedLandUseResult {
  landUseGrid: LandUseCode[];
  landUseGeoJson: GeoJsonFeatureCollection | null;
}

function isValidLandUseCode(value: unknown): value is LandUseCode {
  return typeof value === 'string' && value in LAND_USE_CATALOG;
}

export function buildBoundaryFeatureCollection(
  bbox: [number, number, number, number],
  name = 'Limite da Bacia',
): GeoJsonFeatureCollection {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [minLng, minLat],
              [maxLng, minLat],
              [maxLng, maxLat],
              [minLng, maxLat],
              [minLng, minLat],
            ],
          ],
        },
      },
    ],
  };
}

export function parseEsriAsciiGrid(content: string): ParsedReliefResult {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const header: Record<string, number> = {};
  let dataStartIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/\s+/);
    const key = parts[0].toLowerCase();
    if (
      key === 'ncols' ||
      key === 'nrows' ||
      key === 'xllcorner' ||
      key === 'yllcorner' ||
      key === 'xllcenter' ||
      key === 'yllcenter' ||
      key === 'cellsize' ||
      key === 'nodata_value'
    ) {
      const value = Number(parts[1]);
      if (!Number.isFinite(value)) {
        throw new Error(`Cabeçalho inválido no arquivo ASC: "${lines[i]}".`);
      }
      header[key] = value;
      dataStartIndex = i + 1;
    } else {
      break;
    }
  }

  const cols = header.ncols;
  const rows = header.nrows;
  const rawCellSize = header.cellsize;
  const noData = header.nodata_value ?? -9999;

  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 1 || rows <= 1) {
    throw new Error('O arquivo ASC deve definir ncols e nrows inteiros maiores que 1.');
  }
  if (cols > MAX_GRID_DIMENSION || rows > MAX_GRID_DIMENSION) {
    throw new Error(
      `Grade muito grande (${cols}x${rows}). O limite desta versão educativa é ${MAX_GRID_DIMENSION}x${MAX_GRID_DIMENSION}.`,
    );
  }
  if (!Number.isFinite(rawCellSize) || rawCellSize <= 0) {
    throw new Error('O arquivo ASC deve definir um cellsize positivo.');
  }

  const values: number[] = [];
  for (let i = dataStartIndex; i < lines.length; i++) {
    const tokens = lines[i].split(/\s+/);
    for (const token of tokens) {
      const num = Number(token);
      if (!Number.isFinite(num)) {
        throw new Error(`Valor de elevação inválido no arquivo ASC: "${token}".`);
      }
      values.push(num);
    }
  }

  const expectedCount = rows * cols;
  if (values.length !== expectedCount) {
    throw new Error(
      `Quantidade de elevações (${values.length}) incompatível com a grade ${rows}x${cols} (${expectedCount}).`,
    );
  }

  const validValues = values.filter((v) => v !== noData);
  const fallbackElevation =
    validValues.length > 0
      ? validValues.reduce((acc, v) => acc + v, 0) / validValues.length
      : 0;
  const elevationMeters = values.map((v) => (v === noData ? fallbackElevation : v));

  const xll = header.xllcorner ?? header.xllcenter ?? -46.65;
  const yll = header.yllcorner ?? header.yllcenter ?? -23.56;
  const isGeographic =
    Math.abs(xll) <= 180 && Math.abs(yll) <= 90 && rawCellSize < 0.05;

  let cellSizeMeters: number;
  let bbox: [number, number, number, number];

  if (isGeographic) {
    const minLng = xll;
    const minLat = yll;
    const maxLng = minLng + cols * rawCellSize;
    const maxLat = minLat + rows * rawCellSize;
    const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
    cellSizeMeters = Number(
      (rawCellSize * METERS_PER_DEGREE_LAT * Math.max(0.2, Math.cos(midLatRad))).toFixed(2),
    );
    bbox = [minLng, minLat, maxLng, maxLat];
  } else {
    cellSizeMeters = rawCellSize;
    const baseLng = -46.65;
    const baseLat = -23.56;
    const degLat = (rows * cellSizeMeters) / METERS_PER_DEGREE_LAT;
    const degLng =
      (cols * cellSizeMeters) /
      (METERS_PER_DEGREE_LAT * Math.cos((baseLat * Math.PI) / 180));
    bbox = [baseLng, baseLat, baseLng + degLng, baseLat + degLat];
  }

  const grid: GridMetadata = { rows, cols, cellSizeMeters, bbox };
  return {
    grid,
    elevationMeters,
    boundaryGeoJson: buildBoundaryFeatureCollection(bbox),
  };
}

export function parseReliefImport(
  content: string,
  filename: string,
  explicitFormat?: 'asc' | 'json',
): ParsedReliefResult {
  const format =
    explicitFormat ?? (filename.toLowerCase().endsWith('.asc') ? 'asc' : 'json');

  if (format === 'asc') {
    return parseEsriAsciiGrid(content);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('JSON de relevo inválido. Verifique a sintaxe do arquivo.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estrutura de relevo JSON inválida.');
  }

  const record = parsed as {
    grid?: Partial<GridMetadata>;
    elevationMeters?: unknown;
  };
  const grid = record.grid;
  const elevationMeters = record.elevationMeters;

  if (
    !grid ||
    !Number.isInteger(grid.rows) ||
    !Number.isInteger(grid.cols) ||
    !Number.isFinite(grid.cellSizeMeters) ||
    !Array.isArray(grid.bbox) ||
    grid.bbox.length !== 4
  ) {
    throw new Error(
      'O JSON de relevo deve conter "grid" com rows, cols, cellSizeMeters e bbox [minLng, minLat, maxLng, maxLat].',
    );
  }

  const rows = grid.rows as number;
  const cols = grid.cols as number;
  const cellSizeMeters = grid.cellSizeMeters as number;
  const bbox = grid.bbox.map(Number) as [number, number, number, number];

  if (rows <= 1 || cols <= 1 || rows > MAX_GRID_DIMENSION || cols > MAX_GRID_DIMENSION) {
    throw new Error(
      `Dimensões da grade fora do intervalo permitido (2..${MAX_GRID_DIMENSION}).`,
    );
  }
  if (cellSizeMeters <= 0 || bbox.some((v) => !Number.isFinite(v))) {
    throw new Error('cellSizeMeters e bbox devem conter valores numéricos válidos.');
  }
  if (!Array.isArray(elevationMeters) || elevationMeters.length !== rows * cols) {
    throw new Error(`elevationMeters deve conter exatamente ${rows * cols} números.`);
  }

  const normalizedElevations = elevationMeters.map((v) => {
    const num = Number(v);
    if (!Number.isFinite(num)) {
      throw new Error('Todos os valores de elevationMeters devem ser números finitos.');
    }
    return num;
  });

  const normalizedGrid: GridMetadata = { rows, cols, cellSizeMeters, bbox };
  return {
    grid: normalizedGrid,
    elevationMeters: normalizedElevations,
    boundaryGeoJson: buildBoundaryFeatureCollection(bbox),
  };
}

export function parseRiversGeoJson(content: string): GeoJsonFeatureCollection {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('Arquivo GeoJSON de rios inválido.');
  }

  const collection = parsed as Partial<GeoJsonFeatureCollection>;
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new Error('O arquivo de rios deve ser um GeoJSON FeatureCollection.');
  }

  const validFeatures: GeoJsonFeature[] = [];
  for (const feature of collection.features) {
    if (
      feature?.type === 'Feature' &&
      feature.geometry &&
      (feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString')
    ) {
      validFeatures.push(feature);
    }
  }

  if (validFeatures.length === 0) {
    throw new Error(
      'Nenhuma geometria LineString ou MultiLineString encontrada no GeoJSON de rios.',
    );
  }

  return {
    type: 'FeatureCollection',
    features: validFeatures,
  };
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygonRings(lng: number, lat: number, rings: number[][][]): boolean {
  if (rings.length === 0) return false;
  if (!pointInRing(lng, lat, rings[0])) return false;
  for (let h = 1; h < rings.length; h++) {
    if (pointInRing(lng, lat, rings[h])) return false;
  }
  return true;
}

export function pointInGeometry(
  lng: number,
  lat: number,
  geometry: GeoJsonGeometry,
): boolean {
  if (geometry.type === 'Polygon') {
    return pointInPolygonRings(lng, lat, geometry.coordinates as number[][][]);
  }
  if (geometry.type === 'MultiPolygon') {
    const polygons = geometry.coordinates as number[][][][];
    return polygons.some((rings) => pointInPolygonRings(lng, lat, rings));
  }
  if (geometry.type === 'GeometryCollection' && Array.isArray(geometry.geometries)) {
    return geometry.geometries.some((g) => pointInGeometry(lng, lat, g));
  }
  return false;
}

export function cellCenterLngLat(
  row: number,
  col: number,
  grid: GridMetadata,
): [number, number] {
  const [minLng, minLat, maxLng, maxLat] = grid.bbox;
  const lng = minLng + ((col + 0.5) / grid.cols) * (maxLng - minLng);
  const lat = maxLat - ((row + 0.5) / grid.rows) * (maxLat - minLat);
  return [lng, lat];
}

export function findCellsInsideGeometry(
  geometry: GeoJsonGeometry,
  grid: GridMetadata,
): number[] {
  const indices: number[] = [];
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const [lng, lat] = cellCenterLngLat(r, c, grid);
      if (pointInGeometry(lng, lat, geometry)) {
        indices.push(r * grid.cols + c);
      }
    }
  }
  return indices;
}

export function parseLandUseImport(
  content: string,
  grid: GridMetadata,
): ParsedLandUseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('Arquivo de uso do solo inválido (JSON malformado).');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estrutura de uso do solo inválida.');
  }

  const cellCount = grid.rows * grid.cols;
  const asGridObj = parsed as { landUseGrid?: unknown };

  if (Array.isArray(asGridObj.landUseGrid)) {
    if (asGridObj.landUseGrid.length !== cellCount) {
      throw new Error(`landUseGrid deve conter exatamente ${cellCount} classes.`);
    }
    const landUseGrid: LandUseCode[] = asGridObj.landUseGrid.map((code) => {
      if (!isValidLandUseCode(code)) {
        throw new Error(`Classe de uso do solo desconhecida: "${String(code)}".`);
      }
      return code;
    });
    return { landUseGrid, landUseGeoJson: null };
  }

  const collection = parsed as Partial<GeoJsonFeatureCollection>;
  if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new Error(
      'Uso do solo deve ser um GeoJSON FeatureCollection de polígonos ou JSON com "landUseGrid".',
    );
  }

  const polygonFeatures = collection.features.filter(
    (f): f is GeoJsonFeature =>
      f?.type === 'Feature' &&
      Boolean(f.geometry) &&
      (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'),
  );

  if (polygonFeatures.length === 0) {
    throw new Error('Nenhum polígono encontrado no GeoJSON de uso do solo.');
  }

  const landUseGrid: LandUseCode[] = new Array(cellCount).fill('pasture_degraded');

  for (const feature of polygonFeatures) {
    const props = feature.properties ?? {};
    const rawCode = props.landUse ?? props.land_use ?? props.class ?? props.tipo;
    if (!isValidLandUseCode(rawCode)) {
      throw new Error(
        `Propriedade de classe inválida ("${String(rawCode)}"). Classes válidas: ${Object.keys(LAND_USE_CATALOG).join(', ')}.`,
      );
    }
    const cells = findCellsInsideGeometry(feature.geometry, grid);
    for (const idx of cells) {
      landUseGrid[idx] = rawCode;
    }
  }

  return {
    landUseGrid,
    landUseGeoJson: {
      type: 'FeatureCollection',
      features: polygonFeatures,
    },
  };
}

export function normalizeToMultiPolygon(input: unknown): GeoJsonGeometry {
  if (!input || typeof input !== 'object') {
    throw new Error('Geometria da área de reflorestamento inválida.');
  }

  const obj = input as {
    type?: string;
    geometry?: GeoJsonGeometry;
    features?: GeoJsonFeature[];
    coordinates?: unknown;
  };

  if (obj.type === 'Polygon' && Array.isArray(obj.coordinates)) {
    return {
      type: 'MultiPolygon',
      coordinates: [obj.coordinates],
    };
  }

  if (obj.type === 'MultiPolygon' && Array.isArray(obj.coordinates)) {
    return {
      type: 'MultiPolygon',
      coordinates: obj.coordinates,
    };
  }

  if (obj.type === 'Feature' && obj.geometry) {
    return normalizeToMultiPolygon(obj.geometry);
  }

  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    const polygons: unknown[] = [];
    for (const feature of obj.features) {
      if (feature.geometry?.type === 'Polygon') {
        polygons.push(feature.geometry.coordinates);
      } else if (feature.geometry?.type === 'MultiPolygon') {
        polygons.push(...(feature.geometry.coordinates as unknown[]));
      }
    }
    if (polygons.length === 0) {
      throw new Error('Nenhum polígono válido encontrado para reflorestamento.');
    }
    return {
      type: 'MultiPolygon',
      coordinates: polygons,
    };
  }

  throw new Error('A área de reflorestamento deve ser um GeoJSON Polygon ou MultiPolygon.');
}

function ringAreaM2(ring: number[][]): number {
  if (ring.length < 3) return 0;
  const meanLat = ring.reduce((acc, p) => acc + p[1], 0) / ring.length;
  const metersPerDegLng =
    METERS_PER_DEGREE_LAT * Math.max(0.1, Math.cos((meanLat * Math.PI) / 180));
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lng1, lat1] = ring[i];
    const [lng2, lat2] = ring[(i + 1) % ring.length];
    const x1 = lng1 * metersPerDegLng;
    const y1 = lat1 * METERS_PER_DEGREE_LAT;
    const x2 = lng2 * metersPerDegLng;
    const y2 = lat2 * METERS_PER_DEGREE_LAT;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

export function estimateGeodesicAreaHectares(geometry: GeoJsonGeometry): number {
  const multi = normalizeToMultiPolygon(geometry);
  const polygons = multi.coordinates as number[][][][];
  let totalM2 = 0;

  for (const rings of polygons) {
    if (rings.length === 0) continue;
    let polyArea = ringAreaM2(rings[0]);
    for (let h = 1; h < rings.length; h++) {
      polyArea -= ringAreaM2(rings[h]);
    }
    totalM2 += Math.max(0, polyArea);
  }

  return Number((totalM2 / 10000).toFixed(4));
}

export function buildGeometryCollectionFromFeatures(
  collection: GeoJsonFeatureCollection,
): GeoJsonGeometry {
  return {
    type: 'GeometryCollection',
    geometries: collection.features.map((f) => f.geometry),
  };
}
