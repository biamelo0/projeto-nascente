import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CalibrationParamsDto,
  GridMetadata,
  HydraulicStructureParams,
  HydraulicStructureType,
  LandUseCode,
  RainfallDistribution,
  SimulationFrameDto,
  SimulationPhysicsOptions,
  SimulationRunDetailDto,
  SimulationRunDto,
} from '@nascente/shared-types';
import type {
  BridgeFeatureInput,
  CellOverride,
  DamFeatureInput,
  HydraulicFeaturesInput,
  SimulationInput,
  SimulationOutput,
  StormDrainFeatureInput,
} from '@nascente/simulation-engine';
import { DatabaseService } from '../database/database.service.js';
import type { SimulationExecutionStore } from './simulation-store.interface.js';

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

interface FrameRow {
  step_index: number;
  elapsed_minutes: number;
  rainfall_rate_mm_h: number;
  max_depth_m: number;
  flooded_area_m2: number;
  outflow_m3_s: number;
  depth_cells: Array<{ cellIndex: number; depthMm: number }>;
}

interface StructureRow {
  id: string;
  structure_type: HydraulicStructureType;
  name: string;
  params: HydraulicStructureParams;
  affected_cell_indices: number[];
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapSimulationRunRow(row: RunRow): SimulationRunDto {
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

@Injectable()
export class SimulationsRepository implements SimulationExecutionStore {
  constructor(private readonly db: DatabaseService) {}

  async createQueuedRun(input: {
    projectId: string;
    rainfallScenarioId: string;
    restorationPlanId: string | null;
    baselineRunId: string | null;
    engineId: string;
    physicsOptions?: SimulationPhysicsOptions;
  }): Promise<SimulationRunDto> {
    const rows = await this.db.query<RunRow>(
      `INSERT INTO simulation_runs (
         project_id,
         rainfall_scenario_id,
         restoration_plan_id,
         baseline_run_id,
         engine_id,
         physics_options,
         status,
         progress_percent
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'queued', 0)
       RETURNING id, project_id, rainfall_scenario_id, restoration_plan_id, baseline_run_id, engine_id, status, progress_percent, summary_metrics, mass_balance, error_message, created_at, completed_at`,
      [
        input.projectId,
        input.rainfallScenarioId,
        input.restorationPlanId,
        input.baselineRunId,
        input.engineId,
        JSON.stringify(input.physicsOptions ?? {}),
      ],
    );
    return mapSimulationRunRow(rows[0]);
  }

  async listByProject(projectId: string): Promise<SimulationRunDto[]> {
    const rows = await this.db.query<RunRow>(
      `SELECT id, project_id, rainfall_scenario_id, restoration_plan_id, baseline_run_id, engine_id, status, progress_percent, summary_metrics, mass_balance, error_message, created_at, completed_at
       FROM simulation_runs
       WHERE project_id = $1
       ORDER BY created_at DESC`,
      [projectId],
    );
    return rows.map(mapSimulationRunRow);
  }

  async findById(runId: string, includeFrames: boolean): Promise<SimulationRunDetailDto> {
    const rows = await this.db.query<RunRow>(
      `SELECT id, project_id, rainfall_scenario_id, restoration_plan_id, baseline_run_id, engine_id, status, progress_percent, summary_metrics, mass_balance, error_message, created_at, completed_at
       FROM simulation_runs
       WHERE id = $1`,
      [runId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Execução de simulação não encontrada.');
    }

    const base = mapSimulationRunRow(rows[0]);
    if (!includeFrames) {
      return { ...base, frames: [] };
    }

    const frameRows = await this.db.query<FrameRow>(
      `SELECT step_index, elapsed_minutes, rainfall_rate_mm_h, max_depth_m, flooded_area_m2, outflow_m3_s, depth_cells
       FROM simulation_frames
       WHERE run_id = $1
       ORDER BY step_index ASC`,
      [runId],
    );

    const frames: SimulationFrameDto[] = frameRows.map((row) => ({
      stepIndex: Number(row.step_index),
      elapsedMinutes: Number(row.elapsed_minutes),
      rainfallRateMmPerHour: Number(row.rainfall_rate_mm_h),
      maxDepthMeters: Number(row.max_depth_m),
      floodedAreaM2: Number(row.flooded_area_m2),
      outflowM3PerSec: Number(row.outflow_m3_s),
      cells: Array.isArray(row.depth_cells) ? row.depth_cells : [],
    }));

    return { ...base, frames };
  }

  async loadSimulationEngineId(runId: string): Promise<string> {
    const rows = await this.db.query<{ engine_id: string }>(
      `SELECT engine_id FROM simulation_runs WHERE id = $1`,
      [runId],
    );
    return rows[0]?.engine_id ?? 'saint-venant-2d-v1';
  }

  async loadSimulationInput(runId: string): Promise<SimulationInput> {
    const runRows = await this.db.query<{
      project_id: string;
      rainfall_scenario_id: string;
      restoration_plan_id: string | null;
      physics_options: SimulationPhysicsOptions | null;
    }>(
      `SELECT project_id, rainfall_scenario_id, restoration_plan_id, physics_options
       FROM simulation_runs
       WHERE id = $1`,
      [runId],
    );
    if (runRows.length === 0) {
      throw new Error(`Simulação ${runId} não encontrada.`);
    }

    const run = runRows[0];
    const physics = run.physics_options ?? {};
    const applyStructures = physics.applyHydraulicStructures !== false;
    const applyCalibration = physics.applyCalibration !== false;

    const [projectRows, layerRows, rainRows, restorationRows, structureRows] = await Promise.all([
      this.db.query<{
        grid_metadata: GridMetadata | null;
        calibration_params: CalibrationParamsDto | null;
      }>(`SELECT grid_metadata, calibration_params FROM projects WHERE id = $1`, [
        run.project_id,
      ]),
      this.db.query<{
        layer_type: string;
        raster_payload: { elevationMeters?: number[]; landUseGrid?: LandUseCode[] } | null;
      }>(
        `SELECT layer_type, raster_payload
         FROM watershed_layers
         WHERE project_id = $1 AND layer_type IN ('relief', 'land_use')`,
        [run.project_id],
      ),
      this.db.query<{
        total_mm: number;
        duration_hours: number;
        distribution_type: RainfallDistribution;
      }>(
        `SELECT total_mm, duration_hours, distribution_type
         FROM rainfall_scenarios
         WHERE id = $1`,
        [run.rainfall_scenario_id],
      ),
      run.restoration_plan_id
        ? this.db.query<{
            target_land_use: LandUseCode;
            target_cn: number;
            target_manning_n: number;
            affected_cell_indices: number[];
          }>(
            `SELECT target_land_use, target_cn, target_manning_n, affected_cell_indices
             FROM restoration_plans
             WHERE id = $1`,
            [run.restoration_plan_id],
          )
        : Promise.resolve([]),
      applyStructures
        ? this.db.query<StructureRow>(
            `SELECT id, structure_type, name, params, affected_cell_indices
             FROM hydraulic_structures
             WHERE project_id = $1`,
            [run.project_id],
          )
        : Promise.resolve([]),
    ]);

    const grid = projectRows[0]?.grid_metadata;
    if (!grid) {
      throw new Error('O projeto não possui grade de relevo configurada.');
    }

    const relief = layerRows.find((l) => l.layer_type === 'relief')?.raster_payload?.elevationMeters;
    const landUse = layerRows.find((l) => l.layer_type === 'land_use')?.raster_payload?.landUseGrid;
    const rain = rainRows[0];

    if (!relief || relief.length !== grid.rows * grid.cols) {
      throw new Error('Camada de relevo (MDT) ausente ou inconsistente.');
    }
    if (!landUse || landUse.length !== grid.rows * grid.cols) {
      throw new Error('Camada de uso do solo ausente ou inconsistente.');
    }
    if (!rain) {
      throw new Error('Cenário de chuva não encontrado.');
    }

    let restorationOverrides: CellOverride[] | undefined;
    if (restorationRows.length > 0) {
      const plan = restorationRows[0];
      const indices = Array.isArray(plan.affected_cell_indices)
        ? plan.affected_cell_indices
        : [];
      restorationOverrides = indices.map((cellIndex) => ({
        cellIndex,
        landUse: plan.target_land_use,
        curveNumber: Number(plan.target_cn),
        manningN: Number(plan.target_manning_n),
      }));
    }

    let hydraulicFeatures: HydraulicFeaturesInput | undefined;
    if (structureRows.length > 0) {
      const stormDrains: StormDrainFeatureInput[] = [];
      const bridges: BridgeFeatureInput[] = [];
      const dams: DamFeatureInput[] = [];

      for (const s of structureRows) {
        const indices = Array.isArray(s.affected_cell_indices) ? s.affected_cell_indices : [];
        if (indices.length === 0) continue;
        if (s.structure_type === 'storm_drain') {
          stormDrains.push({
            id: s.id,
            name: s.name,
            cellIndices: indices,
            capacityM3PerSec: Number(s.params?.capacityM3PerSec ?? 1.5),
          });
        } else if (s.structure_type === 'bridge') {
          bridges.push({
            id: s.id,
            name: s.name,
            cellIndices: indices,
            conveyanceFactor: Number(s.params?.conveyanceFactor ?? 0.45),
          });
        } else if (s.structure_type === 'dam') {
          dams.push({
            id: s.id,
            name: s.name,
            cellIndices: indices,
            crestHeightMeters: Number(s.params?.crestHeightMeters ?? 1.5),
            spillwayCoeff: Number(s.params?.spillwayCoeff ?? 1.7),
          });
        }
      }

      if (stormDrains.length > 0 || bridges.length > 0 || dams.length > 0) {
        hydraulicFeatures = { stormDrains, bridges, dams };
      }
    }

    const cal = projectRows[0]?.calibration_params;
    const calibrationFactors =
      applyCalibration && cal
        ? {
            cnMultiplier: Number(cal.cnMultiplier),
            manningMultiplier: Number(cal.manningMultiplier),
          }
        : undefined;

    return {
      grid,
      elevationMeters: relief,
      landUseGrid: landUse,
      restorationOverrides,
      rainfall: {
        totalMillimeters: Number(rain.total_mm),
        durationHours: Number(rain.duration_hours),
        distribution: rain.distribution_type,
      },
      evapotranspirationMmPerDay: Number(physics.evapotranspirationMmPerDay ?? 4.5),
      enableSubsurfaceFlow: physics.enableSubsurfaceFlow !== false,
      subsurfaceRecessionPerHour: Number(physics.subsurfaceRecessionPerHour ?? 0.04),
      hydraulicFeatures,
      calibrationFactors,
      outputFrameCount: 24,
    };
  }

  async markRunning(runId: string): Promise<void> {
    await this.db.query(
      `UPDATE simulation_runs
       SET status = 'running', progress_percent = 1, error_message = NULL
       WHERE id = $1`,
      [runId],
    );
  }

  async updateProgress(runId: string, progressPercent: number): Promise<void> {
    const clamped = Math.max(0, Math.min(99, Math.round(progressPercent)));
    await this.db.query(
      `UPDATE simulation_runs
       SET progress_percent = $2
       WHERE id = $1`,
      [runId, clamped],
    );
  }

  async saveCompletedResult(runId: string, output: SimulationOutput): Promise<void> {
    await this.db.query(`DELETE FROM simulation_frames WHERE run_id = $1`, [runId]);

    for (const frame of output.frames) {
      await this.db.query(
        `INSERT INTO simulation_frames (
           run_id,
           step_index,
           elapsed_minutes,
           rainfall_rate_mm_h,
           max_depth_m,
           flooded_area_m2,
           outflow_m3_s,
           depth_cells
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          runId,
          frame.stepIndex,
          frame.elapsedMinutes,
          frame.rainfallRateMmPerHour,
          frame.maxDepthMeters,
          frame.floodedAreaM2,
          frame.outflowM3PerSec,
          JSON.stringify(frame.cells),
        ],
      );
    }

    await this.db.query(
      `UPDATE simulation_runs
       SET status = 'completed',
           progress_percent = 100,
           summary_metrics = $2::jsonb,
           mass_balance = $3::jsonb,
           error_message = NULL,
           completed_at = NOW()
       WHERE id = $1`,
      [runId, JSON.stringify(output.summary), JSON.stringify(output.massBalance)],
    );
  }

  async markFailed(runId: string, errorMessage: string): Promise<void> {
    await this.db.query(
      `UPDATE simulation_runs
       SET status = 'failed',
           error_message = $2,
           completed_at = NOW()
       WHERE id = $1`,
      [runId, errorMessage],
    );
  }
}
