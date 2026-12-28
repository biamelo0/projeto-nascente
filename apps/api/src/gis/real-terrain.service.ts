import { Injectable, Logger } from '@nestjs/common';
import type {
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  GridMetadata,
  LandUseCode,
} from '@nascente/shared-types';
import {
  buildBoundaryFeatureCollection,
  findCellsInsideGeometry,
} from './gis-parser.js';
import { conditionRealDemForHydrology } from './dem-conditioning.js';
import {
  decodePng,
  decodeTerrariumElevationMeters,
  type DecodedPng,
} from './png-decoder.js';

const METERS_PER_DEGREE_LAT = 111320;
const TERRARIUM_ZOOM = 13;
const TILE_SIZE = 256;
const USER_AGENT = 'NascenteEducationalApp/0.1 (+https://github.com/biamelo0/projeto-nascente)';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export interface RealTerrainRequest {
  name?: string;
  centerLat: number;
  centerLng: number;
  sizeMeters?: number;
  gridSize?: number;
}

export interface RealTerrainPayload {
  name: string;
  description: string;
  grid: GridMetadata;
  boundaryGeoJson: GeoJsonFeatureCollection;
  elevationMeters: number[];
  landUseGrid: LandUseCode[];
  landUseSourceLabel: string;
  riversGeoJson: GeoJsonFeatureCollection;
  landUseGeoJson: GeoJsonFeatureCollection;
  osmCoveragePercent: number;
  riverCount: number;
}

export interface GeocodeResultItem {
  displayName: string;
  lat: number;
  lng: number;
}

interface OverpassGeometryPoint {
  lat: number;
  lon: number;
}

interface OverpassElement {
  type: 'way' | 'node' | 'relation';
  id: number;
  tags?: Record<string, string>;
  geometry?: OverpassGeometryPoint[];
}

export function computeRealBbox(
  centerLat: number,
  centerLng: number,
  sizeMeters: number,
): [number, number, number, number] {
  const halfLatDeg = sizeMeters / 2 / METERS_PER_DEGREE_LAT;
  const cosLat = Math.max(0.2, Math.cos((centerLat * Math.PI) / 180));
  const halfLngDeg = sizeMeters / 2 / (METERS_PER_DEGREE_LAT * cosLat);
  return [
    Number((centerLng - halfLngDeg).toFixed(6)),
    Number((centerLat - halfLatDeg).toFixed(6)),
    Number((centerLng + halfLngDeg).toFixed(6)),
    Number((centerLat + halfLatDeg).toFixed(6)),
  ];
}

export function lngLatToTilePixel(
  lng: number,
  lat: number,
  zoom: number,
): { tileX: number; tileY: number; pixelX: number; pixelY: number } {
  const n = Math.pow(2, zoom);
  const xFloat = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const pixelX = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor((xFloat - tileX) * TILE_SIZE)));
  const pixelY = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor((yFloat - tileY) * TILE_SIZE)));

  return { tileX, tileY, pixelX, pixelY };
}

const SENTINEL2_PALETTE: Array<{
  rgb: [number, number, number];
  code: LandUseCode | null;
}> = [
  { rgb: [26, 91, 171], code: 'water_channel' },
  { rgb: [53, 130, 33], code: 'native_forest' },
  { rgb: [135, 209, 158], code: 'riparian_restoration' },
  { rgb: [255, 219, 92], code: 'cropland' },
  { rgb: [237, 2, 42], code: 'urban_impervious' },
  { rgb: [237, 233, 228], code: 'exposed_soil' },
  { rgb: [242, 250, 255], code: 'exposed_soil' },
  { rgb: [200, 200, 200], code: null },
  { rgb: [239, 207, 168], code: 'pasture_degraded' },
];

export function mapSentinel2RgbToLandUse(
  r: number,
  g: number,
  b: number,
): LandUseCode | null {
  let bestDist = Infinity;
  let bestCode: LandUseCode | null = null;
  for (const entry of SENTINEL2_PALETTE) {
    const dr = r - entry.rgb[0];
    const dg = g - entry.rgb[1];
    const db = b - entry.rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestCode = entry.code;
    }
  }
  return bestDist <= 3600 ? bestCode : null;
}

export function classifyOsmTagsToLandUse(
  tags: Record<string, string>,
): { code: LandUseCode; priority: number } | null {
  const natural = tags.natural;
  const landuse = tags.landuse;
  const leisure = tags.leisure;

  if (tags.building) {
    return { code: 'urban_impervious', priority: 50 };
  }
  if (natural === 'water' || landuse === 'reservoir' || landuse === 'basin') {
    return { code: 'water_channel', priority: 60 };
  }
  if (natural === 'wetland') {
    return { code: 'riparian_restoration', priority: 45 };
  }
  if (natural === 'wood' || landuse === 'forest' || leisure === 'nature_reserve') {
    return { code: 'native_forest', priority: 40 };
  }
  if (landuse === 'orchard' || landuse === 'vineyard') {
    return { code: 'agroforestry', priority: 35 };
  }
  if (
    natural === 'grassland' ||
    landuse === 'meadow' ||
    landuse === 'grass' ||
    landuse === 'recreation_ground' ||
    landuse === 'village_green' ||
    leisure === 'park' ||
    leisure === 'garden' ||
    leisure === 'pitch' ||
    leisure === 'golf_course'
  ) {
    return { code: 'pasture_good', priority: 30 };
  }
  if (natural === 'scrub' || natural === 'heath' || landuse === 'pasture') {
    return { code: 'pasture_degraded', priority: 25 };
  }
  if (landuse === 'farmland') {
    return { code: 'cropland', priority: 25 };
  }
  if (
    natural === 'bare_rock' ||
    natural === 'sand' ||
    natural === 'scree' ||
    landuse === 'quarry' ||
    landuse === 'construction' ||
    landuse === 'brownfield'
  ) {
    return { code: 'exposed_soil', priority: 35 };
  }
  if (
    landuse === 'residential' ||
    landuse === 'commercial' ||
    landuse === 'industrial' ||
    landuse === 'retail' ||
    landuse === 'railway'
  ) {
    return { code: 'urban_impervious', priority: 20 };
  }

  return null;
}

function rasterizeLineCells(
  coordinates: number[][],
  grid: GridMetadata,
): number[] {
  const [minLng, minLat, maxLng, maxLat] = grid.bbox;
  const spanLng = Math.max(1e-9, maxLng - minLng);
  const spanLat = Math.max(1e-9, maxLat - minLat);
  const indices = new Set<number>();

  for (let i = 0; i < coordinates.length - 1; i++) {
    const [lng1, lat1] = coordinates[i];
    const [lng2, lat2] = coordinates[i + 1];
    const samples = Math.max(
      2,
      Math.ceil(
        (Math.hypot((lng2 - lng1) / spanLng, (lat2 - lat1) / spanLat) *
          Math.max(grid.rows, grid.cols)) *
          2,
      ),
    );
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      const lng = lng1 + (lng2 - lng1) * t;
      const lat = lat1 + (lat2 - lat1) * t;
      if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;
      const c = Math.min(
        grid.cols - 1,
        Math.max(0, Math.floor(((lng - minLng) / spanLng) * grid.cols)),
      );
      const r = Math.min(
        grid.rows - 1,
        Math.max(0, Math.floor(((maxLat - lat) / spanLat) * grid.rows)),
      );
      indices.add(r * grid.cols + c);
    }
  }

  return Array.from(indices);
}

@Injectable()
export class RealTerrainService {
  private readonly logger = new Logger(RealTerrainService.name);

  async geocodeLocation(query: string): Promise<GeocodeResultItem[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];

    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '6');
    url.searchParams.set('countrycodes', 'br');
    url.searchParams.set('q', trimmed);

    const response = await fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
    });
    if (!response.ok) {
      throw new Error(`Falha ao consultar busca de local (HTTP ${response.status}).`);
    }

    const items = (await response.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
    }>;

    return items
      .map((item) => ({
        displayName: item.display_name,
        lat: Number(item.lat),
        lng: Number(item.lon),
      }))
      .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));
  }

  async fetchRealTerrain(request: RealTerrainRequest): Promise<RealTerrainPayload> {
    const centerLat = Number(request.centerLat);
    const centerLng = Number(request.centerLng);
    const sizeMeters = Math.min(3600, Math.max(600, Number(request.sizeMeters ?? 1500)));
    const gridSize = Math.min(64, Math.max(24, Math.round(Number(request.gridSize ?? 48))));

    if (
      !Number.isFinite(centerLat) ||
      !Number.isFinite(centerLng) ||
      centerLat < -85 ||
      centerLat > 85 ||
      centerLng < -180 ||
      centerLng > 180
    ) {
      throw new Error('Coordenadas de latitude/longitude inválidas.');
    }

    const bbox = computeRealBbox(centerLat, centerLng, sizeMeters);
    const cellSizeMeters = Number((sizeMeters / gridSize).toFixed(2));
    const grid: GridMetadata = {
      rows: gridSize,
      cols: gridSize,
      cellSizeMeters,
      bbox,
    };

    const [rawElevationMeters, sentinel2Grid, osmData] = await Promise.all([
      this.fetchTerrariumElevationGrid(grid),
      this.fetchSentinel2LandCoverGrid(grid),
      this.fetchOverpassFeatures(bbox),
    ]);

    const { riversGeoJson, landUseGeoJson, landUseGrid, riverCellIndices, osmCoveragePercent } =
      this.buildCombinedLandUseAndRivers(grid, sentinel2Grid, osmData);

    const elevationMeters = conditionRealDemForHydrology(
      rawElevationMeters,
      grid.rows,
      grid.cols,
      riverCellIndices,
    );

    const projectName =
      request.name?.trim() ||
      `Terreno Real (${centerLat.toFixed(4)}, ${centerLng.toFixed(4)})`;

    const hasSatellite = sentinel2Grid !== null;
    const landUseSourceLabel = hasSatellite
      ? 'sentinel2-10m-landcover+osm.tif'
      : 'openstreetmap-landcover.geojson';

    const description = hasSatellite
      ? `Terreno real obtido de dados abertos: relevo SRTM/Copernicus (AWS Terrarium DEM z${TERRARIUM_ZOOM}) condicionado hidrologicamente via Priority-Flood, cobertura do solo real por satélite Sentinel-2 10m (100% da grade) e hidrografia OpenStreetMap (${riversGeoJson.features.length} trechos de curso d’água). Parâmetros SCS-CN didáticos até calibração com estação real.`
      : `Terreno real obtido de dados abertos: relevo SRTM/Copernicus (AWS Terrarium DEM z${TERRARIUM_ZOOM}) condicionado hidrologicamente via Priority-Flood e hidrografia/uso do solo OpenStreetMap (${riversGeoJson.features.length} trechos de curso d’água, ${osmCoveragePercent.toFixed(0)}% da grade mapeada pelo OSM). Parâmetros SCS-CN didáticos até calibração com estação real.`;

    return {
      name: projectName,
      description,
      grid,
      boundaryGeoJson: buildBoundaryFeatureCollection(bbox, projectName),
      elevationMeters,
      landUseGrid,
      landUseSourceLabel,
      riversGeoJson,
      landUseGeoJson,
      osmCoveragePercent: hasSatellite ? 100 : osmCoveragePercent,
      riverCount: riversGeoJson.features.length,
    };
  }

  private async fetchSentinel2LandCoverGrid(
    grid: GridMetadata,
  ): Promise<Array<LandUseCode | null> | null> {
    const [minLng, minLat, maxLng, maxLat] = grid.bbox;
    const url = new URL(
      'https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage',
    );
    url.searchParams.set('bbox', `${minLng},${minLat},${maxLng},${maxLat}`);
    url.searchParams.set('bboxSR', '4326');
    url.searchParams.set('imageSR', '4326');
    url.searchParams.set('size', `${grid.cols},${grid.rows}`);
    url.searchParams.set('format', 'png32');
    url.searchParams.set(
      'renderingRule',
      JSON.stringify({
        rasterFunction: 'Cartographic Renderer for Visualization and Analysis',
      }),
    );
    url.searchParams.set('f', 'image');

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const response = await fetch(url.toString(), {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        this.logger.warn(`Sentinel-2 10m LandCover retornou HTTP ${response.status}.`);
        return null;
      }

      const buf = new Uint8Array(await response.arrayBuffer());
      const png = decodePng(buf);
      if (png.width !== grid.cols || png.height !== grid.rows) {
        return null;
      }

      const mapped: Array<LandUseCode | null> = new Array(grid.rows * grid.cols);
      let validPixels = 0;
      for (let i = 0; i < mapped.length; i++) {
        const off = i * png.channels;
        const alpha = png.channels === 4 ? png.data[off + 3] : 255;
        if (alpha < 128) {
          mapped[i] = null;
          continue;
        }
        const code = mapSentinel2RgbToLandUse(
          png.data[off],
          png.data[off + 1],
          png.data[off + 2],
        );
        mapped[i] = code;
        if (code !== null) validPixels++;
      }

      return validPixels > mapped.length * 0.25 ? mapped : null;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Sentinel-2 10m LandCover indisponível (${msg}).`);
      return null;
    }
  }

  private async fetchTerrariumElevationGrid(grid: GridMetadata): Promise<number[]> {
    const [minLng, minLat, maxLng, maxLat] = grid.bbox;
    const neededTiles = new Map<string, { tileX: number; tileY: number }>();
    const cellMappings: Array<{ tileKey: string; pixelX: number; pixelY: number }> = [];

    for (let r = 0; r < grid.rows; r++) {
      const lat = maxLat - ((r + 0.5) / grid.rows) * (maxLat - minLat);
      for (let c = 0; c < grid.cols; c++) {
        const lng = minLng + ((c + 0.5) / grid.cols) * (maxLng - minLng);
        const mapped = lngLatToTilePixel(lng, lat, TERRARIUM_ZOOM);
        const tileKey = `${mapped.tileX}/${mapped.tileY}`;
        if (!neededTiles.has(tileKey)) {
          neededTiles.set(tileKey, { tileX: mapped.tileX, tileY: mapped.tileY });
        }
        cellMappings.push({ tileKey, pixelX: mapped.pixelX, pixelY: mapped.pixelY });
      }
    }

    const decodedTiles = new Map<string, DecodedPng>();
    await Promise.all(
      Array.from(neededTiles.entries()).map(async ([key, { tileX, tileY }]) => {
        const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${TERRARIUM_ZOOM}/${tileX}/${tileY}.png`;
        const response = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT },
        });
        if (!response.ok) {
          throw new Error(
            `Não foi possível baixar o relevo real SRTM/Terrarium (HTTP ${response.status}).`,
          );
        }
        const arrayBuf = await response.arrayBuffer();
        decodedTiles.set(key, decodePng(new Uint8Array(arrayBuf)));
      }),
    );

    const elevations: number[] = new Array(cellMappings.length);
    for (let i = 0; i < cellMappings.length; i++) {
      const { tileKey, pixelX, pixelY } = cellMappings[i];
      const png = decodedTiles.get(tileKey);
      if (!png) {
        throw new Error(`Tile de elevação ${tileKey} ausente.`);
      }
      const pxOffset = (pixelY * png.width + pixelX) * png.channels;
      const r = png.data[pxOffset];
      const g = png.data[pxOffset + 1];
      const b = png.data[pxOffset + 2];
      const elev = decodeTerrariumElevationMeters(r, g, b);
      elevations[i] = Number(elev.toFixed(2));
    }

    return elevations;
  }

  private async fetchOverpassFeatures(
    bbox: [number, number, number, number],
  ): Promise<OverpassElement[]> {
    const [minLng, minLat, maxLng, maxLat] = bbox;
    const southWestNorthEast = `${minLat},${minLng},${maxLat},${maxLng}`;

    const query = [
      '[out:json][timeout:18];',
      '(',
      `  way["waterway"~"^(river|stream|canal|drain|brook)$"](${southWestNorthEast});`,
      `  way["natural"~"^(wood|water|grassland|scrub|heath|wetland|sand|bare_rock|scree)$"](${southWestNorthEast});`,
      `  way["landuse"~"^(forest|meadow|grass|farmland|orchard|vineyard|pasture|residential|commercial|industrial|retail|construction|quarry|brownfield|basin|reservoir|recreation_ground|village_green|railway)$"](${southWestNorthEast});`,
      `  way["leisure"~"^(park|nature_reserve|pitch|garden|golf_course)$"](${southWestNorthEast});`,
      `  way["highway"~"^(residential|tertiary|secondary|primary|living_street)$"](${southWestNorthEast});`,
      ');',
      'out geom qt 900;',
    ].join('\n');

    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 16000);
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
            'User-Agent': USER_AGENT,
          },
          body: new URLSearchParams({ data: query }),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!response.ok) {
          this.logger.warn(`Overpass ${endpoint} retornou HTTP ${response.status}.`);
          continue;
        }

        const data = (await response.json()) as { elements?: OverpassElement[] };
        return Array.isArray(data.elements) ? data.elements : [];
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Overpass ${endpoint} falhou (${msg}).`);
      }
    }

    return [];
  }

  private buildCombinedLandUseAndRivers(
    grid: GridMetadata,
    sentinel2Grid: Array<LandUseCode | null> | null,
    elements: OverpassElement[],
  ): {
    riversGeoJson: GeoJsonFeatureCollection;
    landUseGeoJson: GeoJsonFeatureCollection;
    landUseGrid: LandUseCode[];
    riverCellIndices: number[];
    osmCoveragePercent: number;
  } {
    const riverFeatures: GeoJsonFeature[] = [];
    const urbanRoadLines: number[][][] = [];
    const landUseCandidates: Array<{
      feature: GeoJsonFeature;
      code: LandUseCode;
      priority: number;
    }> = [];

    for (const el of elements) {
      if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 2) continue;
      const tags = el.tags ?? {};
      const coords = el.geometry.map((p) => [
        Number(p.lon.toFixed(6)),
        Number(p.lat.toFixed(6)),
      ]);

      if (tags.waterway) {
        riverFeatures.push({
          type: 'Feature',
          properties: {
            name: tags.name ?? tags.waterway,
            waterway: tags.waterway,
            source: 'OpenStreetMap',
          },
          geometry: {
            type: 'LineString',
            coordinates: coords,
          },
        });
        continue;
      }

      if (tags.highway) {
        urbanRoadLines.push(coords);
        continue;
      }

      const classified = classifyOsmTagsToLandUse(tags);
      if (!classified || coords.length < 4) continue;

      const first = coords[0];
      const last = coords[coords.length - 1];
      const closedRing =
        first[0] === last[0] && first[1] === last[1] ? coords : [...coords, first];

      landUseCandidates.push({
        code: classified.code,
        priority: classified.priority,
        feature: {
          type: 'Feature',
          properties: {
            landUse: classified.code,
            name: tags.name ?? tags.landuse ?? tags.natural ?? tags.leisure ?? '',
            source: 'OpenStreetMap',
          },
          geometry: {
            type: 'Polygon',
            coordinates: [closedRing],
          },
        },
      });
    }

    landUseCandidates.sort((a, b) => a.priority - b.priority);

    const cellCount = grid.rows * grid.cols;
    const landUseGrid: LandUseCode[] = new Array(cellCount).fill('pasture_good');
    const mappedCells = new Uint8Array(cellCount);

    if (sentinel2Grid) {
      for (let i = 0; i < cellCount; i++) {
        const satCode = sentinel2Grid[i];
        if (satCode) {
          landUseGrid[i] = satCode;
          mappedCells[i] = 1;
        }
      }

      for (const item of landUseCandidates) {
        if (
          item.code === 'native_forest' ||
          item.code === 'pasture_good' ||
          item.code === 'water_channel'
        ) {
          const cells = findCellsInsideGeometry(item.feature.geometry, grid);
          for (const idx of cells) {
            landUseGrid[idx] = item.code;
            mappedCells[idx] = 1;
          }
        }
      }
    } else {
      for (const roadCoords of urbanRoadLines) {
        const roadCells = rasterizeLineCells(roadCoords, grid);
        for (const idx of roadCells) {
          landUseGrid[idx] = 'urban_impervious';
          mappedCells[idx] = 1;
        }
      }

      for (const item of landUseCandidates) {
        const cells = findCellsInsideGeometry(item.feature.geometry, grid);
        for (const idx of cells) {
          landUseGrid[idx] = item.code;
          mappedCells[idx] = 1;
        }
      }
    }

    const riverCellSet = new Set<number>();
    for (const river of riverFeatures) {
      const coords = river.geometry.coordinates as number[][];
      const riverCells = rasterizeLineCells(coords, grid);
      for (const idx of riverCells) {
        landUseGrid[idx] = 'water_channel';
        mappedCells[idx] = 1;
        riverCellSet.add(idx);
      }
    }

    let mappedCount = 0;
    for (let i = 0; i < cellCount; i++) {
      if (mappedCells[i] === 1) mappedCount++;
    }

    return {
      riversGeoJson: {
        type: 'FeatureCollection',
        features: riverFeatures,
      },
      landUseGeoJson: {
        type: 'FeatureCollection',
        features: landUseCandidates.map((c) => c.feature),
      },
      landUseGrid,
      riverCellIndices: Array.from(riverCellSet),
      osmCoveragePercent: (mappedCount / cellCount) * 100,
    };
  }
}
