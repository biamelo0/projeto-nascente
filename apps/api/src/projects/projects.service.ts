import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LAND_USE_CATALOG,
  type CalibrationMetricsDto,
  type CalibrationParamsDto,
  type CalibrationRecordDto,
  type CalibrationSeriesPoint,
  type GeocodeResultDto,
  type GeoJsonFeatureCollection,
  type GeoJsonGeometry,
  type GridMetadata,
  type HydraulicStructureDto,
  type HydraulicStructureParams,
  type HydraulicStructureType,
  type LandUseCode,
  type ProjectDetailDto,
  type ProjectSummaryDto,
  type RainfallDistribution,
  type RainfallScenarioDto,
  type RestorationPlanDto,
  type SimulationRunDto,
  type WatershedLayerSummaryDto,
} from '@nascente/shared-types';
import {
  SaintVenant2dSimulationEngine,
  buildHecRasExportBundle,
  calibrateSimulationParameters,
  createFictionalRibeiraoClaroFixture,
  parseObservedHydrographCsv,
  type HecRasExportBundle,
} from '@nascente/simulation-engine';
import { DatabaseService } from '../database/database.service.js';
import {
  buildGeometryCollectionFromFeatures,
  cellCenterLngLat,
  findCellsInsideGeometry,
  normalizeToMultiPolygon,
  parseLandUseImport,
  parseReliefImport,
  parseRiversGeoJson,
} from '../gis/gis-parser.js';
import { RealTerrainService } from '../gis/real-terrain.service.js';

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  is_fictional_sample: boolean;
  grid_metadata: GridMetadata | null;
  calibration_params: CalibrationParamsDto | null;
  boundary_geojson: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface StructureRow {
  id: string;
  project_id: string;
  structure_type: HydraulicStructureType;
  name: string;
  geojson_payload: GeoJsonGeometry;
  params: HydraulicStructureParams;
  affected_cell_indices: number[];
  created_at: Date | string;
}

interface CalibrationRow {
  id: string;
  project_id: string;
  rainfall_scenario_id: string;
  station_name: string;
  source_filename: string;
  cn_multiplier: number;
  manning_multiplier: number;
  metrics: CalibrationMetricsDto;
  baseline_metrics: CalibrationMetricsDto;
  is_calibrated: boolean;
  series: CalibrationSeriesPoint[];
  created_at: Date | string;
}

interface LayerRow {
  id: string;
  project_id: string;
  layer_type: 'relief' | 'rivers' | 'land_use';
  source_filename: string;
  is_fictional: boolean;
  geojson_payload: GeoJsonFeatureCollection | null;
  raster_payload: { elevationMeters?: number[]; landUseGrid?: LandUseCode[] } | null;
  created_at: Date | string;
}

interface RainfallRow {
  id: string;
  project_id: string;
  name: string;
  total_mm: number;
  duration_hours: number;
  distribution_type: RainfallDistribution;
  created_at: Date | string;
}

interface RestorationRow {
  id: string;
  project_id: string;
  name: string;
  target_land_use: LandUseCode;
  target_cn: number;
  target_manning_n: number;
  area_geojson: GeoJsonGeometry;
  area_hectares: number;
  affected_cell_indices: number[];
  created_at: Date | string;
}

interface RunRow {
  id: string;
  project_id: string;
  rainfall_scenario_id: string;
  restoration_plan_id: string | null;
  baseline_run_id: string | null;
  engine_id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress_percent: number;
  summary_metrics: SimulationRunDto['summary'];
  mass_balance: SimulationRunDto['massBalance'];
  error_message: string | null;
  created_at: Date | string;
  completed_at: Date | string | null;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapProjectSummary(row: ProjectRow): ProjectSummaryDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isFictionalSample: Boolean(row.is_fictional_sample),
    grid: row.grid_metadata ?? null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function mapRainfallRow(row: RainfallRow): RainfallScenarioDto {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    totalMillimeters: Number(row.total_mm),
    durationHours: Number(row.duration_hours),
    distribution: row.distribution_type,
    createdAt: toIsoString(row.created_at),
  };
}

function mapRestorationRow(row: RestorationRow): RestorationPlanDto {
  const indices = Array.isArray(row.affected_cell_indices)
    ? row.affected_cell_indices
    : [];
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    targetLandUse: row.target_land_use,
    targetCurveNumber: Number(row.target_cn),
    targetManningN: Number(row.target_manning_n),
    areaGeoJson: row.area_geojson,
    areaHectares: Number(row.area_hectares),
    affectedCellCount: indices.length,
    affectedCellIndices: indices,
    createdAt: toIsoString(row.created_at),
  };
}

function mapRunRow(row: RunRow): SimulationRunDto {
  return {
    id: row.id,
    projectId: row.project_id,
    rainfallScenarioId: row.rainfall_scenario_id,
    restorationPlanId: row.restoration_plan_id,
    baselineRunId: row.baseline_run_id,
    engineId: row.engine_id,
    status: row.status,
    progressPercent: Number(row.progress_percent),
    summary: row.summary_metrics ?? null,
    massBalance: row.mass_balance ?? null,
    errorMessage: row.error_message,
    createdAt: toIsoString(row.created_at),
    completedAt: row.completed_at ? toIsoString(row.completed_at) : null,
  };
}

function mapStructureRow(row: StructureRow): HydraulicStructureDto {
  return {
    id: row.id,
    projectId: row.project_id,
    structureType: row.structure_type,
    name: row.name,
    geoJson: row.geojson_payload,
    params: row.params ?? {},
    affectedCellIndices: Array.isArray(row.affected_cell_indices)
      ? row.affected_cell_indices
      : [],
    createdAt: toIsoString(row.created_at),
  };
}

function mapCalibrationRow(row: CalibrationRow): CalibrationRecordDto {
  return {
    id: row.id,
    projectId: row.project_id,
    rainfallScenarioId: row.rainfall_scenario_id,
    stationName: row.station_name,
    sourceFilename: row.source_filename,
    cnMultiplier: Number(row.cn_multiplier),
    manningMultiplier: Number(row.manning_multiplier),
    metrics: row.metrics,
    baselineMetrics: row.baseline_metrics,
    isCalibrated: Boolean(row.is_calibrated),
    series: Array.isArray(row.series) ? row.series : [],
    createdAt: toIsoString(row.created_at),
  };
}

function resolveStructureCells(geometry: GeoJsonGeometry, grid: GridMetadata): number[] {
  const [minLng, minLat, maxLng, maxLat] = grid.bbox;
  const spanLng = Math.max(1e-9, maxLng - minLng);
  const spanLat = Math.max(1e-9, maxLat - minLat);

  const lngLatToCell = (lng: number, lat: number): number | null => {
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) return null;
    const c = Math.min(grid.cols - 1, Math.max(0, Math.floor(((lng - minLng) / spanLng) * grid.cols)));
    const r = Math.min(grid.rows - 1, Math.max(0, Math.floor(((maxLat - lat) / spanLat) * grid.rows)));
    return r * grid.cols + c;
  };

  if (geometry.type === 'Point') {
    const [lng, lat] = geometry.coordinates as [number, number];
    const centerIdx = lngLatToCell(lng, lat);
    return centerIdx === null ? [] : [centerIdx];
  }

  if (geometry.type === 'LineString') {
    const coords = geometry.coordinates as number[][];
    const indices = new Set<number>();
    for (let i = 0; i < coords.length - 1; i++) {
      const [lng1, lat1] = coords[i];
      const [lng2, lat2] = coords[i + 1];
      const steps = Math.max(2, Math.ceil(Math.hypot((lng2 - lng1) / spanLng, (lat2 - lat1) / spanLat) * Math.max(grid.rows, grid.cols) * 2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const idx = lngLatToCell(lng1 + (lng2 - lng1) * t, lat1 + (lat2 - lat1) * t);
        if (idx !== null) indices.add(idx);
      }
    }
    return Array.from(indices);
  }

  if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') {
    return findCellsInsideGeometry(geometry, grid);
  }

  return [];
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly realTerrainService: RealTerrainService,
  ) {}

  async geocodeLocation(query: string): Promise<GeocodeResultDto[]> {
    try {
      return await this.realTerrainService.geocodeLocation(query);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Erro ao buscar localização.',
      );
    }
  }

  async createRealTerrainProject(input: {
    name?: string;
    centerLat: number;
    centerLng: number;
    sizeMeters?: number;
  }): Promise<ProjectDetailDto> {
    let terrain;
    try {
      terrain = await this.realTerrainService.fetchRealTerrain(input);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error
          ? error.message
          : 'Não foi possível carregar os dados abertos reais para esta região.',
      );
    }

    const boundaryPolygon = terrain.boundaryGeoJson.features[0].geometry;
    const projectRows = await this.db.query<ProjectRow>(
      `INSERT INTO projects (name, description, is_fictional_sample, boundary_geom, grid_metadata)
       VALUES ($1, $2, FALSE, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326), $4::jsonb)
       RETURNING id, name, description, is_fictional_sample, grid_metadata, created_at, updated_at`,
      [
        terrain.name,
        terrain.description,
        JSON.stringify(boundaryPolygon),
        JSON.stringify(terrain.grid),
      ],
    );
    const projectId = projectRows[0].id;

    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, raster_payload)
       VALUES ($1, 'relief', 'aws-terrarium-srtm-dem-z13.dem', FALSE, $2::jsonb)`,
      [projectId, JSON.stringify({ elevationMeters: terrain.elevationMeters })],
    );

    if (terrain.riversGeoJson.features.length > 0) {
      const riversGeom = buildGeometryCollectionFromFeatures(terrain.riversGeoJson);
      await this.db.query(
        `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, geom_collection, geojson_payload)
         VALUES ($1, 'rivers', 'openstreetmap-waterways.geojson', FALSE, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326), $3::jsonb)`,
        [projectId, JSON.stringify(riversGeom), JSON.stringify(terrain.riversGeoJson)],
      );
    } else {
      await this.db.query(
        `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, geojson_payload)
         VALUES ($1, 'rivers', 'openstreetmap-waterways.geojson', FALSE, $2::jsonb)`,
        [projectId, JSON.stringify(terrain.riversGeoJson)],
      );
    }

    const landUseGeom =
      terrain.landUseGeoJson.features.length > 0
        ? JSON.stringify(buildGeometryCollectionFromFeatures(terrain.landUseGeoJson))
        : null;

    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, geom_collection, geojson_payload, raster_payload)
       VALUES (
         $1,
         'land_use',
         $2,
         FALSE,
         CASE WHEN $3::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($3), 4326) END,
         $4::jsonb,
         $5::jsonb
       )`,
      [
        projectId,
        terrain.landUseSourceLabel,
        landUseGeom,
        JSON.stringify(terrain.landUseGeoJson),
        JSON.stringify({ landUseGrid: terrain.landUseGrid }),
      ],
    );

    await this.db.query(
      `INSERT INTO rainfall_scenarios (project_id, name, total_mm, duration_hours, distribution_type)
       VALUES ($1, $2, $3, $4, $5)`,
      [projectId, 'Chuva Intensa (90 mm / 2h)', 90, 2, 'scs_peak'],
    );

    return this.getProjectDetail(projectId);
  }

  async listProjects(): Promise<ProjectSummaryDto[]> {
    const rows = await this.db.query<ProjectRow>(
      `SELECT id, name, description, is_fictional_sample, grid_metadata, created_at, updated_at
       FROM projects
       ORDER BY updated_at DESC`,
    );
    return rows.map(mapProjectSummary);
  }

  async createProject(input: {
    name: string;
    description?: string;
  }): Promise<ProjectSummaryDto> {
    const name = input.name?.trim();
    if (!name) {
      throw new BadRequestException('O nome do projeto é obrigatório.');
    }
    const rows = await this.db.query<ProjectRow>(
      `INSERT INTO projects (name, description, is_fictional_sample)
       VALUES ($1, $2, FALSE)
       RETURNING id, name, description, is_fictional_sample, grid_metadata, created_at, updated_at`,
      [name, input.description?.trim() ?? ''],
    );
    return mapProjectSummary(rows[0]);
  }

  async createFictionalSampleProject(): Promise<ProjectDetailDto> {
    const fixture = createFictionalRibeiraoClaroFixture();
    const boundaryPolygon = fixture.boundaryGeoJson.features[0].geometry;

    const projectRows = await this.db.query<ProjectRow>(
      `INSERT INTO projects (name, description, is_fictional_sample, boundary_geom, grid_metadata)
       VALUES ($1, $2, TRUE, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326), $4::jsonb)
       RETURNING id, name, description, is_fictional_sample, grid_metadata, created_at, updated_at`,
      [
        fixture.name,
        fixture.description,
        JSON.stringify(boundaryPolygon),
        JSON.stringify(fixture.grid),
      ],
    );
    const projectId = projectRows[0].id;

    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, raster_payload)
       VALUES ($1, 'relief', 'ribeirao-claro-relevo-ficticio.json', TRUE, $2::jsonb)`,
      [projectId, JSON.stringify({ elevationMeters: fixture.elevationMeters })],
    );

    const riversGeomCollection = buildGeometryCollectionFromFeatures(
      fixture.riversGeoJson as GeoJsonFeatureCollection,
    );
    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, geom_collection, geojson_payload)
       VALUES ($1, 'rivers', 'ribeirao-claro-rios-ficticios.geojson', TRUE, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326), $3::jsonb)`,
      [
        projectId,
        JSON.stringify(riversGeomCollection),
        JSON.stringify(fixture.riversGeoJson),
      ],
    );

    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, raster_payload)
       VALUES ($1, 'land_use', 'ribeirao-claro-uso-solo-ficticio.json', TRUE, $2::jsonb)`,
      [projectId, JSON.stringify({ landUseGrid: fixture.landUseGrid })],
    );

    await this.db.query(
      `INSERT INTO rainfall_scenarios (project_id, name, total_mm, duration_hours, distribution_type)
       VALUES ($1, $2, $3, $4, $5)`,
      [projectId, 'Chuva Intensa (95 mm / 2h — Exemplo)', 95, 2, 'scs_peak'],
    );

    return this.getProjectDetail(projectId);
  }

  async getProjectDetail(projectId: string): Promise<ProjectDetailDto> {
    const projectRows = await this.db.query<ProjectRow>(
      `SELECT
         id, name, description, is_fictional_sample, grid_metadata, calibration_params,
         ST_AsGeoJSON(boundary_geom) AS boundary_geojson,
         created_at, updated_at
       FROM projects
       WHERE id = $1`,
      [projectId],
    );

    if (projectRows.length === 0) {
      throw new NotFoundException('Projeto não encontrado.');
    }

    const projectRow = projectRows[0];
    const [layers, rainRows, restorationRows, structureRows, calibrationRows, runRows] =
      await Promise.all([
        this.db.query<LayerRow>(
          `SELECT id, project_id, layer_type, source_filename, is_fictional, geojson_payload, raster_payload, created_at
           FROM watershed_layers
           WHERE project_id = $1`,
          [projectId],
        ),
        this.db.query<RainfallRow>(
          `SELECT id, project_id, name, total_mm, duration_hours, distribution_type, created_at
           FROM rainfall_scenarios
           WHERE project_id = $1
           ORDER BY created_at DESC`,
          [projectId],
        ),
        this.db.query<RestorationRow>(
          `SELECT id, project_id, name, target_land_use, target_cn, target_manning_n, area_geojson, area_hectares, affected_cell_indices, created_at
           FROM restoration_plans
           WHERE project_id = $1
           ORDER BY created_at DESC`,
          [projectId],
        ),
        this.db.query<StructureRow>(
          `SELECT id, project_id, structure_type, name, geojson_payload, params, affected_cell_indices, created_at
           FROM hydraulic_structures
           WHERE project_id = $1
           ORDER BY created_at DESC`,
          [projectId],
        ),
        this.db.query<CalibrationRow>(
          `SELECT id, project_id, rainfall_scenario_id, station_name, source_filename, cn_multiplier, manning_multiplier, metrics, baseline_metrics, is_calibrated, series, created_at
           FROM calibration_records
           WHERE project_id = $1
           ORDER BY created_at DESC
           LIMIT 1`,
          [projectId],
        ),
        this.db.query<RunRow>(
          `SELECT id, project_id, rainfall_scenario_id, restoration_plan_id, baseline_run_id, engine_id, status, progress_percent, summary_metrics, mass_balance, error_message, created_at, completed_at
           FROM simulation_runs
           WHERE project_id = $1
           ORDER BY created_at DESC
           LIMIT 20`,
          [projectId],
        ),
      ]);

    const reliefLayer = layers.find((l) => l.layer_type === 'relief');
    const riversLayer = layers.find((l) => l.layer_type === 'rivers');
    const landUseLayer = layers.find((l) => l.layer_type === 'land_use');

    const boundaryGeoJson: GeoJsonFeatureCollection | null = projectRow.boundary_geojson
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {
                name: projectRow.name,
                isFictional: projectRow.is_fictional_sample,
              },
              geometry: JSON.parse(projectRow.boundary_geojson) as GeoJsonGeometry,
            },
          ],
        }
      : null;

    const layerSummaries: WatershedLayerSummaryDto[] = layers.map((l) => ({
      id: l.id,
      projectId: l.project_id,
      layerType: l.layer_type,
      sourceFilename: l.source_filename,
      isFictional: Boolean(l.is_fictional),
      createdAt: toIsoString(l.created_at),
    }));

    return {
      ...mapProjectSummary(projectRow),
      boundaryGeoJson,
      layers: layerSummaries,
      elevationMeters: reliefLayer?.raster_payload?.elevationMeters ?? null,
      landUseGrid: landUseLayer?.raster_payload?.landUseGrid ?? null,
      riversGeoJson: riversLayer?.geojson_payload ?? null,
      landUseGeoJson: landUseLayer?.geojson_payload ?? null,
      rainfallScenarios: rainRows.map(mapRainfallRow),
      restorationPlans: restorationRows.map(mapRestorationRow),
      hydraulicStructures: structureRows.map(mapStructureRow),
      calibrationParams: projectRow.calibration_params ?? null,
      latestCalibration: calibrationRows[0] ? mapCalibrationRow(calibrationRows[0]) : null,
      simulationRuns: runRows.map(mapRunRow),
    };
  }

  async deleteProject(projectId: string): Promise<{ deleted: true }> {
    const rows = await this.db.query<{ id: string }>(
      `DELETE FROM projects WHERE id = $1 RETURNING id`,
      [projectId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Projeto não encontrado.');
    }
    return { deleted: true };
  }

  async importReliefLayer(
    projectId: string,
    input: { filename: string; content: string; format?: 'asc' | 'json' },
  ): Promise<ProjectDetailDto> {
    await this.assertProjectExists(projectId);
    if (!input.content || typeof input.content !== 'string') {
      throw new BadRequestException('O conteúdo do arquivo de relevo é obrigatório.');
    }

    let parsed;
    try {
      parsed = parseReliefImport(
        input.content,
        input.filename || 'relevo.json',
        input.format,
      );
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Arquivo de relevo inválido.',
      );
    }

    const boundaryPolygon = parsed.boundaryGeoJson.features[0].geometry;
    await this.db.query(
      `UPDATE projects
       SET grid_metadata = $2::jsonb,
           boundary_geom = ST_SetSRID(ST_GeomFromGeoJSON($3), 4326),
           updated_at = NOW()
       WHERE id = $1`,
      [projectId, JSON.stringify(parsed.grid), JSON.stringify(boundaryPolygon)],
    );

    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, raster_payload)
       VALUES ($1, 'relief', $2, FALSE, $3::jsonb)
       ON CONFLICT (project_id, layer_type)
       DO UPDATE SET source_filename = EXCLUDED.source_filename,
                     is_fictional = FALSE,
                     raster_payload = EXCLUDED.raster_payload,
                     created_at = NOW()`,
      [
        projectId,
        input.filename || 'relevo.json',
        JSON.stringify({ elevationMeters: parsed.elevationMeters }),
      ],
    );

    return this.getProjectDetail(projectId);
  }

  async importRiversLayer(
    projectId: string,
    input: { filename: string; content: string },
  ): Promise<ProjectDetailDto> {
    await this.assertProjectExists(projectId);
    if (!input.content || typeof input.content !== 'string') {
      throw new BadRequestException('O conteúdo do GeoJSON de rios é obrigatório.');
    }

    let riversGeoJson: GeoJsonFeatureCollection;
    try {
      riversGeoJson = parseRiversGeoJson(input.content);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'GeoJSON de rios inválido.',
      );
    }

    const geomCollection = buildGeometryCollectionFromFeatures(riversGeoJson);
    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, geom_collection, geojson_payload)
       VALUES ($1, 'rivers', $2, FALSE, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326), $4::jsonb)
       ON CONFLICT (project_id, layer_type)
       DO UPDATE SET source_filename = EXCLUDED.source_filename,
                     is_fictional = FALSE,
                     geom_collection = EXCLUDED.geom_collection,
                     geojson_payload = EXCLUDED.geojson_payload,
                     created_at = NOW()`,
      [
        projectId,
        input.filename || 'rios.geojson',
        JSON.stringify(geomCollection),
        JSON.stringify(riversGeoJson),
      ],
    );

    await this.db.query(`UPDATE projects SET updated_at = NOW() WHERE id = $1`, [projectId]);
    return this.getProjectDetail(projectId);
  }

  async importLandUseLayer(
    projectId: string,
    input: { filename: string; content: string },
  ): Promise<ProjectDetailDto> {
    const project = await this.assertProjectExists(projectId);
    if (!project.grid_metadata) {
      throw new BadRequestException(
        'Importe primeiro a camada de relevo (MDT) para definir a grade da bacia.',
      );
    }
    if (!input.content || typeof input.content !== 'string') {
      throw new BadRequestException('O conteúdo do arquivo de uso do solo é obrigatório.');
    }

    let parsed;
    try {
      parsed = parseLandUseImport(input.content, project.grid_metadata);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Arquivo de uso do solo inválido.',
      );
    }

    const geomCollection = parsed.landUseGeoJson
      ? JSON.stringify(buildGeometryCollectionFromFeatures(parsed.landUseGeoJson))
      : null;

    await this.db.query(
      `INSERT INTO watershed_layers (project_id, layer_type, source_filename, is_fictional, geom_collection, geojson_payload, raster_payload)
       VALUES (
         $1,
         'land_use',
         $2,
         FALSE,
         CASE WHEN $3::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($3), 4326) END,
         $4::jsonb,
         $5::jsonb
       )
       ON CONFLICT (project_id, layer_type)
       DO UPDATE SET source_filename = EXCLUDED.source_filename,
                     is_fictional = FALSE,
                     geom_collection = EXCLUDED.geom_collection,
                     geojson_payload = EXCLUDED.geojson_payload,
                     raster_payload = EXCLUDED.raster_payload,
                     created_at = NOW()`,
      [
        projectId,
        input.filename || 'uso-solo.geojson',
        geomCollection,
        parsed.landUseGeoJson ? JSON.stringify(parsed.landUseGeoJson) : null,
        JSON.stringify({ landUseGrid: parsed.landUseGrid }),
      ],
    );

    await this.db.query(`UPDATE projects SET updated_at = NOW() WHERE id = $1`, [projectId]);
    return this.getProjectDetail(projectId);
  }

  async listRainfallScenarios(projectId: string): Promise<RainfallScenarioDto[]> {
    await this.assertProjectExists(projectId);
    const rows = await this.db.query<RainfallRow>(
      `SELECT id, project_id, name, total_mm, duration_hours, distribution_type, created_at
       FROM rainfall_scenarios
       WHERE project_id = $1
       ORDER BY created_at DESC`,
      [projectId],
    );
    return rows.map(mapRainfallRow);
  }

  async createRainfallScenario(
    projectId: string,
    input: {
      name?: string;
      totalMillimeters: number;
      durationHours: number;
      distribution?: RainfallDistribution;
    },
  ): Promise<RainfallScenarioDto> {
    await this.assertProjectExists(projectId);

    const totalMm = Number(input.totalMillimeters);
    const durationHours = Number(input.durationHours);
    const distribution: RainfallDistribution =
      input.distribution === 'uniform' ? 'uniform' : 'scs_peak';

    if (!Number.isFinite(totalMm) || totalMm < 0 || totalMm > 1000) {
      throw new BadRequestException('Volume de chuva deve estar entre 0 e 1000 mm.');
    }
    if (!Number.isFinite(durationHours) || durationHours <= 0 || durationHours > 72) {
      throw new BadRequestException('Duração da chuva deve estar entre 0,1 e 72 horas.');
    }

    const name =
      input.name?.trim() ||
      `Chuva ${totalMm} mm em ${durationHours}h (${distribution === 'uniform' ? 'Uniforme' : 'Pico Central'})`;

    const rows = await this.db.query<RainfallRow>(
      `INSERT INTO rainfall_scenarios (project_id, name, total_mm, duration_hours, distribution_type)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, project_id, name, total_mm, duration_hours, distribution_type, created_at`,
      [projectId, name, totalMm, durationHours, distribution],
    );

    return mapRainfallRow(rows[0]);
  }

  async deleteRainfallScenario(
    projectId: string,
    scenarioId: string,
  ): Promise<{ deleted: true }> {
    const rows = await this.db.query<{ id: string }>(
      `DELETE FROM rainfall_scenarios WHERE id = $1 AND project_id = $2 RETURNING id`,
      [scenarioId, projectId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Cenário de chuva não encontrado.');
    }
    return { deleted: true };
  }

  async listRestorationPlans(projectId: string): Promise<RestorationPlanDto[]> {
    await this.assertProjectExists(projectId);
    const rows = await this.db.query<RestorationRow>(
      `SELECT id, project_id, name, target_land_use, target_cn, target_manning_n, area_geojson, area_hectares, affected_cell_indices, created_at
       FROM restoration_plans
       WHERE project_id = $1
       ORDER BY created_at DESC`,
      [projectId],
    );
    return rows.map(mapRestorationRow);
  }

  async createRestorationPlan(
    projectId: string,
    input: {
      name?: string;
      targetLandUse: LandUseCode;
      targetCurveNumber?: number;
      targetManningN?: number;
      areaGeoJson: unknown;
    },
  ): Promise<RestorationPlanDto> {
    const project = await this.assertProjectExists(projectId);
    if (!project.grid_metadata) {
      throw new BadRequestException(
        'O projeto precisa ter uma grade de relevo carregada antes de criar áreas de reflorestamento.',
      );
    }

    const spec = LAND_USE_CATALOG[input.targetLandUse];
    if (!spec) {
      throw new BadRequestException('Classe de restauração inválida.');
    }

    let normalizedGeometry: GeoJsonGeometry;
    try {
      normalizedGeometry = normalizeToMultiPolygon(input.areaGeoJson);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Geometria de reflorestamento inválida.',
      );
    }

    const affectedCellIndices = findCellsInsideGeometry(
      normalizedGeometry,
      project.grid_metadata,
    );
    if (affectedCellIndices.length === 0) {
      throw new BadRequestException(
        'A área desenhada não intercepta nenhuma célula da grade da bacia.',
      );
    }

    const targetCn = Number(input.targetCurveNumber ?? spec.curveNumber);
    const targetManningN = Number(input.targetManningN ?? spec.manningN);
    if (!Number.isFinite(targetCn) || targetCn < 30 || targetCn > 98) {
      throw new BadRequestException('Curve Number alvo deve estar entre 30 e 98.');
    }
    if (!Number.isFinite(targetManningN) || targetManningN < 0.01 || targetManningN > 0.3) {
      throw new BadRequestException('Rugosidade de Manning deve estar entre 0,01 e 0,30.');
    }

    const geoJsonStr = JSON.stringify(normalizedGeometry);
    const name = input.name?.trim() || `Restauração (${spec.label})`;

    const rows = await this.db.query<RestorationRow>(
      `INSERT INTO restoration_plans (
         project_id,
         name,
         target_land_use,
         target_cn,
         target_manning_n,
         area_geom,
         area_geojson,
         area_hectares,
         affected_cell_indices
       )
       VALUES (
         $1,
         $2,
         $3,
         $4,
         $5,
         ST_SetSRID(ST_GeomFromGeoJSON($6), 4326),
         $6::jsonb,
         ROUND((ST_Area(ST_SetSRID(ST_GeomFromGeoJSON($6), 4326)::geography) / 10000.0)::numeric, 4),
         $7::jsonb
       )
       RETURNING id, project_id, name, target_land_use, target_cn, target_manning_n, area_geojson, area_hectares, affected_cell_indices, created_at`,
      [
        projectId,
        name,
        input.targetLandUse,
        targetCn,
        targetManningN,
        geoJsonStr,
        JSON.stringify(affectedCellIndices),
      ],
    );

    return mapRestorationRow(rows[0]);
  }

  async deleteRestorationPlan(
    projectId: string,
    planId: string,
  ): Promise<{ deleted: true }> {
    const rows = await this.db.query<{ id: string }>(
      `DELETE FROM restoration_plans WHERE id = $1 AND project_id = $2 RETURNING id`,
      [planId, projectId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Plano de reflorestamento não encontrado.');
    }
    return { deleted: true };
  }

  async createHydraulicStructure(
    projectId: string,
    input: {
      structureType: HydraulicStructureType;
      name?: string;
      geoJson: GeoJsonGeometry;
      params?: HydraulicStructureParams;
    },
  ): Promise<HydraulicStructureDto> {
    const project = await this.assertProjectExists(projectId);
    if (!project.grid_metadata) {
      throw new BadRequestException('O projeto precisa ter grade de relevo carregada.');
    }
    if (!['storm_drain', 'bridge', 'dam'].includes(input.structureType)) {
      throw new BadRequestException('Tipo de estrutura hidráulica inválido.');
    }

    const affectedCells = resolveStructureCells(input.geoJson, project.grid_metadata);
    if (affectedCells.length === 0) {
      throw new BadRequestException(
        'A estrutura hidráulica precisa estar posicionada dentro da área da bacia.',
      );
    }

    const defaultNames: Record<HydraulicStructureType, string> = {
      storm_drain: 'Galeria / Bueiro Urbano',
      bridge: 'Ponte / Estrangulamento',
      dam: 'Barragem / Piscinão de Detenção',
    };
    const name = input.name?.trim() || defaultNames[input.structureType];
    const params: HydraulicStructureParams =
      input.structureType === 'storm_drain'
        ? { capacityM3PerSec: Math.max(0.1, Number(input.params?.capacityM3PerSec ?? 1.8)) }
        : input.structureType === 'bridge'
          ? {
              conveyanceFactor: Math.min(
                0.95,
                Math.max(0.1, Number(input.params?.conveyanceFactor ?? 0.4)),
              ),
            }
          : {
              crestHeightMeters: Math.max(0.2, Number(input.params?.crestHeightMeters ?? 1.5)),
              spillwayCoeff: Number(input.params?.spillwayCoeff ?? 1.7),
            };

    const geoStr = JSON.stringify(input.geoJson);
    const rows = await this.db.query<StructureRow>(
      `INSERT INTO hydraulic_structures (
         project_id, structure_type, name, geom, geojson_payload, params, affected_cell_indices
       )
       VALUES (
         $1, $2, $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), $4::jsonb, $5::jsonb, $6::jsonb
       )
       RETURNING id, project_id, structure_type, name, geojson_payload, params, affected_cell_indices, created_at`,
      [
        projectId,
        input.structureType,
        name,
        geoStr,
        JSON.stringify(params),
        JSON.stringify(affectedCells),
      ],
    );

    return mapStructureRow(rows[0]);
  }

  async createAutoUrbanStormDrains(
    projectId: string,
    capacityM3PerSec = 4.5,
  ): Promise<HydraulicStructureDto> {
    const detail = await this.getProjectDetail(projectId);
    if (!detail.grid || !detail.landUseGrid) {
      throw new BadRequestException('O projeto precisa ter relevo e uso do solo carregados.');
    }

    const urbanCells: number[] = [];
    for (let i = 0; i < detail.landUseGrid.length; i++) {
      if (detail.landUseGrid[i] === 'urban_impervious') {
        urbanCells.push(i);
      }
    }

    if (urbanCells.length === 0) {
      throw new BadRequestException(
        'Nenhuma célula urbana impermeável mapeada nesta bacia para gerar rede de bueiros automática.',
      );
    }

    const stride = Math.max(1, Math.floor(urbanCells.length / 40));
    const sampledCells = urbanCells.filter((_, idx) => idx % stride === 0);
    const sampleCoords = sampledCells.map((idx) => {
      const r = Math.floor(idx / detail.grid!.cols);
      const c = idx % detail.grid!.cols;
      return cellCenterLngLat(r, c, detail.grid!);
    });

    const multiPoint: GeoJsonGeometry = {
      type: 'GeometryCollection',
      geometries: sampleCoords.map((pt) => ({ type: 'Point', coordinates: pt })),
    };

    const rows = await this.db.query<StructureRow>(
      `INSERT INTO hydraulic_structures (
         project_id, structure_type, name, geom, geojson_payload, params, affected_cell_indices
       )
       VALUES (
         $1, 'storm_drain', $2, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326), $3::jsonb, $4::jsonb, $5::jsonb
       )
       RETURNING id, project_id, structure_type, name, geojson_payload, params, affected_cell_indices, created_at`,
      [
        projectId,
        `Rede de Microdrenagem Urbana (${urbanCells.length} células)`,
        JSON.stringify(multiPoint),
        JSON.stringify({ capacityM3PerSec: Math.max(0.5, Number(capacityM3PerSec)) }),
        JSON.stringify(urbanCells),
      ],
    );

    return mapStructureRow(rows[0]);
  }

  async deleteHydraulicStructure(
    projectId: string,
    structureId: string,
  ): Promise<{ deleted: true }> {
    const rows = await this.db.query<{ id: string }>(
      `DELETE FROM hydraulic_structures WHERE id = $1 AND project_id = $2 RETURNING id`,
      [structureId, projectId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Estrutura hidráulica não encontrada.');
    }
    return { deleted: true };
  }

  async calibrateProject(
    projectId: string,
    input: {
      rainfallScenarioId: string;
      stationName: string;
      filename?: string;
      csvContent: string;
    },
  ): Promise<CalibrationRecordDto> {
    const detail = await this.getProjectDetail(projectId);
    if (!detail.grid || !detail.elevationMeters || !detail.landUseGrid) {
      throw new BadRequestException('O projeto precisa ter relevo e uso do solo carregados.');
    }

    const scenario = detail.rainfallScenarios.find((s) => s.id === input.rainfallScenarioId);
    if (!scenario) {
      throw new BadRequestException('Cenário de chuva não encontrado para calibração.');
    }

    let observedSeries;
    try {
      observedSeries = parseObservedHydrographCsv(input.csvContent);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Arquivo CSV de calibração inválido.',
      );
    }

    const engine = new SaintVenant2dSimulationEngine();
    const result = await calibrateSimulationParameters(
      engine,
      {
        grid: detail.grid,
        elevationMeters: detail.elevationMeters,
        landUseGrid: detail.landUseGrid,
        rainfall: {
          totalMillimeters: scenario.totalMillimeters,
          durationHours: scenario.durationHours,
          distribution: scenario.distribution,
        },
        evapotranspirationMmPerDay: 4.5,
        enableSubsurfaceFlow: true,
        outputFrameCount: 24,
      },
      observedSeries,
    );

    const stationName = input.stationName?.trim() || 'Estação Hidrométrica Observada';
    const filename = input.filename?.trim() || 'observacoes.csv';

    const rows = await this.db.query<CalibrationRow>(
      `INSERT INTO calibration_records (
         project_id,
         rainfall_scenario_id,
         station_name,
         source_filename,
         cn_multiplier,
         manning_multiplier,
         metrics,
         baseline_metrics,
         is_calibrated,
         series
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10::jsonb)
       RETURNING id, project_id, rainfall_scenario_id, station_name, source_filename, cn_multiplier, manning_multiplier, metrics, baseline_metrics, is_calibrated, series, created_at`,
      [
        projectId,
        scenario.id,
        stationName,
        filename,
        result.cnMultiplier,
        result.manningMultiplier,
        JSON.stringify(result.metrics),
        JSON.stringify(result.baselineMetrics),
        result.isCalibrated,
        JSON.stringify(result.series),
      ],
    );

    const calParams: CalibrationParamsDto = {
      cnMultiplier: result.cnMultiplier,
      manningMultiplier: result.manningMultiplier,
      stationName,
      nse: result.metrics.nse,
      rmse: result.metrics.rmse,
      pbias: result.metrics.pbias,
      isCalibrated: result.isCalibrated,
      calibratedAt: new Date().toISOString(),
    };

    await this.db.query(
      `UPDATE projects SET calibration_params = $2::jsonb, updated_at = NOW() WHERE id = $1`,
      [projectId, JSON.stringify(calParams)],
    );

    return mapCalibrationRow(rows[0]);
  }

  async clearProjectCalibration(projectId: string): Promise<{ cleared: true }> {
    await this.assertProjectExists(projectId);
    await this.db.query(
      `UPDATE projects SET calibration_params = NULL, updated_at = NOW() WHERE id = $1`,
      [projectId],
    );
    return { cleared: true };
  }

  async exportHecRasPackage(
    projectId: string,
    rainfallScenarioId?: string,
  ): Promise<HecRasExportBundle> {
    const detail = await this.getProjectDetail(projectId);
    if (!detail.grid || !detail.elevationMeters || !detail.landUseGrid) {
      throw new BadRequestException('O projeto precisa ter relevo e uso do solo carregados.');
    }

    const scenario =
      detail.rainfallScenarios.find((s) => s.id === rainfallScenarioId) ??
      detail.rainfallScenarios[0];
    if (!scenario) {
      throw new BadRequestException('Crie um cenário de chuva antes de exportar para HEC-RAS 2D.');
    }

    return buildHecRasExportBundle(
      {
        grid: detail.grid,
        elevationMeters: detail.elevationMeters,
        landUseGrid: detail.landUseGrid,
        rainfall: {
          totalMillimeters: scenario.totalMillimeters,
          durationHours: scenario.durationHours,
          distribution: scenario.distribution,
        },
      },
      detail.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'Nascente2D',
    );
  }

  private async assertProjectExists(projectId: string): Promise<ProjectRow> {
    const rows = await this.db.query<ProjectRow>(
      `SELECT id, name, description, is_fictional_sample, grid_metadata, created_at, updated_at
       FROM projects
       WHERE id = $1`,
      [projectId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Projeto não encontrado.');
    }
    return rows[0];
  }
}
