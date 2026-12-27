import {
  LAND_USE_CATALOG,
  type EngineMetadata,
  type MassBalanceReport,
  type SimulationSummaryMetrics,
} from '@nascente/shared-types';
import { buildHyetograph } from '../../hydro/rainfall.js';
import { clampCurveNumber, computeIncrementalRunoffMm } from '../../hydro/scs-cn.js';
import type {
  CompactDepthEntry,
  FloodSimulationEngine,
  SimulationFrame,
  SimulationInput,
  SimulationOutput,
} from '../../ports/flood-simulation-engine.port.js';

export const SCS_CN_GRID_ENGINE_METADATA: EngineMetadata = {
  id: 'scs-cn-grid-v1',
  name: 'SCS-CN + Escoamento Celular 2D Simplificado',
  version: '0.1.0-educational',
  isCalibrated: false,
  isEducationalPrototype: true,
  assumptions: [
    'Infiltração estimada pelo método SCS-CN (Curve Number) em condição média de umidade antecedente (AMC II) com abstração inicial Ia = 0,2 × S.',
    'Grade regular pequena com escoamento superficial 2D simplificado guiado pela diferença de nível da superfície livre (elevação + lâmina d’água) e rugosidade de Manning.',
    'Reflorestamento altera os parâmetros da célula interceptada (redução do Curve Number e aumento da rugosidade superficial).',
    'Conservação estrita de massa entre chuva precipitada, infiltração, armazenamento na grade e saída pelas bordas/exutório.',
  ],
  limitations: [
    'Protótipo educativo NÃO calibrado com medições fluviométricas ou pluviométricas reais.',
    'NÃO deve ser utilizado para decisões de emergência, defesa civil, seguros ou projetos de engenharia.',
    'Não resolve as equações completas de Saint-Venant 2D (inércia/momento) — previsto para futura substituição por HEC-RAS 2D.',
    'Não modela drenagem urbana subterrânea (galerias, bueiros), pontes, barragens, evapotranspiração durante o evento nem fluxo subterrâneo.',
  ],
};

const DEFAULT_DT_SECONDS = 15;
const DEFAULT_FLOOD_THRESHOLD_METERS = 0.05;
const DEFAULT_OUTPUT_FRAME_COUNT = 24;
const MIN_ROUTING_DEPTH_METERS = 1e-7;
const MIN_STORED_CELL_DEPTH_MM = 1;
const MASS_CONSERVATION_TOLERANCE_PERCENT = 0.01;

function validateSimulationInput(input: SimulationInput): void {
  const { rows, cols, cellSizeMeters } = input.grid;
  if (!Number.isInteger(rows) || rows <= 0 || !Number.isInteger(cols) || cols <= 0) {
    throw new Error('As dimensões da grade (rows e cols) devem ser inteiros positivos.');
  }
  if (!Number.isFinite(cellSizeMeters) || cellSizeMeters <= 0) {
    throw new Error('O tamanho da célula (cellSizeMeters) deve ser positivo.');
  }
  const cellCount = rows * cols;
  if (input.elevationMeters.length !== cellCount) {
    throw new Error(
      `elevationMeters deve ter exatamente ${cellCount} valores (recebido ${input.elevationMeters.length}).`,
    );
  }
  if (input.landUseGrid.length !== cellCount) {
    throw new Error(
      `landUseGrid deve ter exatamente ${cellCount} valores (recebido ${input.landUseGrid.length}).`,
    );
  }
  if (!Number.isFinite(input.rainfall.totalMillimeters) || input.rainfall.totalMillimeters < 0) {
    throw new Error('O volume de chuva (totalMillimeters) deve ser não negativo.');
  }
  if (!Number.isFinite(input.rainfall.durationHours) || input.rainfall.durationHours <= 0) {
    throw new Error('A duração da chuva (durationHours) deve ser positiva.');
  }
}

function buildEffectiveSoilParameters(input: SimulationInput): {
  curveNumbers: Float64Array;
  manningN: Float64Array;
} {
  const cellCount = input.grid.rows * input.grid.cols;
  const curveNumbers = new Float64Array(cellCount);
  const manningN = new Float64Array(cellCount);

  for (let i = 0; i < cellCount; i++) {
    const spec = LAND_USE_CATALOG[input.landUseGrid[i]] ?? LAND_USE_CATALOG.pasture_degraded;
    curveNumbers[i] = clampCurveNumber(spec.curveNumber);
    manningN[i] = Math.max(0.01, spec.manningN);
  }

  if (input.restorationOverrides) {
    for (const override of input.restorationOverrides) {
      if (override.cellIndex < 0 || override.cellIndex >= cellCount) continue;
      const spec = LAND_USE_CATALOG[override.landUse] ?? LAND_USE_CATALOG.native_forest;
      curveNumbers[override.cellIndex] = clampCurveNumber(
        override.curveNumber ?? spec.curveNumber,
      );
      manningN[override.cellIndex] = Math.max(0.01, override.manningN ?? spec.manningN);
    }
  }

  return { curveNumbers, manningN };
}

function buildBoundaryOutletSlopes(
  rows: number,
  cols: number,
  cellSizeMeters: number,
  elevation: Float64Array,
): Float64Array {
  const outletSlopes = new Float64Array(rows * cols);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const isEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      if (!isEdge) continue;

      let maxInwardDrop = 0;
      if (r === 0 && rows > 1) {
        maxInwardDrop = Math.max(maxInwardDrop, elevation[(r + 1) * cols + c] - elevation[idx]);
      }
      if (r === rows - 1 && rows > 1) {
        maxInwardDrop = Math.max(maxInwardDrop, elevation[(r - 1) * cols + c] - elevation[idx]);
      }
      if (c === 0 && cols > 1) {
        maxInwardDrop = Math.max(maxInwardDrop, elevation[r * cols + (c + 1)] - elevation[idx]);
      }
      if (c === cols - 1 && cols > 1) {
        maxInwardDrop = Math.max(maxInwardDrop, elevation[r * cols + (c - 1)] - elevation[idx]);
      }

      if (maxInwardDrop > 1e-6) {
        outletSlopes[idx] = maxInwardDrop / cellSizeMeters;
      }
    }
  }

  return outletSlopes;
}

function selectSnapshotStepIndices(totalSteps: number, requestedFrames: number): Set<number> {
  const count = Math.max(2, Math.min(totalSteps, requestedFrames));
  const indices = new Set<number>();
  for (let k = 0; k < count; k++) {
    const idx = Math.round((k * (totalSteps - 1)) / (count - 1));
    indices.add(idx);
  }
  indices.add(totalSteps - 1);
  return indices;
}

function captureCompactCells(depth: Float64Array): CompactDepthEntry[] {
  const cells: CompactDepthEntry[] = [];
  for (let i = 0; i < depth.length; i++) {
    const depthMm = Math.round(depth[i] * 1000);
    if (depthMm >= MIN_STORED_CELL_DEPTH_MM) {
      cells.push({ cellIndex: i, depthMm });
    }
  }
  return cells;
}

export class ScsCnGridSimulationEngine implements FloodSimulationEngine {
  readonly metadata: EngineMetadata = SCS_CN_GRID_ENGINE_METADATA;

  async run(
    input: SimulationInput,
    onProgress?: (percent: number) => void,
  ): Promise<SimulationOutput> {
    validateSimulationInput(input);

    const { rows, cols, cellSizeMeters } = input.grid;
    const cellCount = rows * cols;
    const cellAreaM2 = cellSizeMeters * cellSizeMeters;
    const floodThresholdMeters =
      input.floodDepthThresholdMeters ?? DEFAULT_FLOOD_THRESHOLD_METERS;
    const drainageTailHours =
      input.drainageTailHours ?? Math.max(0.5, input.rainfall.durationHours * 0.5);
    const requestedFrames = input.outputFrameCount ?? DEFAULT_OUTPUT_FRAME_COUNT;

    const elevation = Float64Array.from(input.elevationMeters);
    const { curveNumbers, manningN } = buildEffectiveSoilParameters(input);
    const outletSlopes = buildBoundaryOutletSlopes(rows, cols, cellSizeMeters, elevation);

    const hyetograph = buildHyetograph(
      input.rainfall.totalMillimeters,
      input.rainfall.durationHours,
      drainageTailHours,
      DEFAULT_DT_SECONDS,
      input.rainfall.distribution,
    );
    const totalSteps = hyetograph.length;
    const snapshotSteps = selectSnapshotStepIndices(totalSteps, requestedFrames);

    let depth = new Float64Array(cellCount);
    let nextDepth = new Float64Array(cellCount);
    const peakDepthPerCell = new Float64Array(cellCount);

    let totalRainfallVolumeM3 = 0;
    let totalInfiltratedVolumeM3 = 0;
    let totalRunoffVolumeM3 = 0;
    let totalOutflowVolumeM3 = 0;
    let peakOutflowM3PerSec = 0;
    let timeToPeakMinutes = 0;
    let previousCumulativeRainMm = 0;

    const frames: SimulationFrame[] = [];
    let lastReportedProgress = -1;

    const neighborIndices = new Int32Array(4);
    const neighborFluxes = new Float64Array(4);

    for (let stepIdx = 0; stepIdx < totalSteps; stepIdx++) {
      const rainStep = hyetograph[stepIdx];
      const nextCumulativeRainMm = rainStep.cumulativeRainMm;

      if (rainStep.incrementalRainMm > 0) {
        totalRainfallVolumeM3 +=
          cellCount * cellAreaM2 * (rainStep.incrementalRainMm / 1000);

        for (let i = 0; i < cellCount; i++) {
          const { runoffMm, infiltratedMm } = computeIncrementalRunoffMm(
            previousCumulativeRainMm,
            nextCumulativeRainMm,
            curveNumbers[i],
          );
          const runoffMeters = runoffMm / 1000;
          const infiltratedMeters = infiltratedMm / 1000;

          depth[i] += runoffMeters;
          totalRunoffVolumeM3 += runoffMeters * cellAreaM2;
          totalInfiltratedVolumeM3 += infiltratedMeters * cellAreaM2;
        }
      }
      previousCumulativeRainMm = nextCumulativeRainMm;

      nextDepth.set(depth);
      let stepOutflowDepthSum = 0;

      for (let r = 0; r < rows; r++) {
        const rowOffset = r * cols;
        for (let c = 0; c < cols; c++) {
          const i = rowOffset + c;
          const hi = depth[i];
          if (hi <= MIN_ROUTING_DEPTH_METERS) continue;

          const surfaceI = elevation[i] + hi;
          const ni = manningN[i];
          let outgoingCount = 0;
          let totalOutgoingDepth = 0;

          if (r > 0) {
            const j = i - cols;
            const dH = surfaceI - (elevation[j] + depth[j]);
            if (dH > 0) {
              const slope = dH / cellSizeMeters;
              const nEff = 0.5 * (ni + manningN[j]);
              const hFlow = Math.min(hi, dH);
              const velocity = (1 / nEff) * Math.pow(hFlow, 2 / 3) * Math.sqrt(slope);
              const q = Math.min(
                0.25 * dH,
                (velocity * hi * DEFAULT_DT_SECONDS) / cellSizeMeters,
              );
              neighborIndices[outgoingCount] = j;
              neighborFluxes[outgoingCount] = q;
              outgoingCount++;
              totalOutgoingDepth += q;
            }
          }

          if (r < rows - 1) {
            const j = i + cols;
            const dH = surfaceI - (elevation[j] + depth[j]);
            if (dH > 0) {
              const slope = dH / cellSizeMeters;
              const nEff = 0.5 * (ni + manningN[j]);
              const hFlow = Math.min(hi, dH);
              const velocity = (1 / nEff) * Math.pow(hFlow, 2 / 3) * Math.sqrt(slope);
              const q = Math.min(
                0.25 * dH,
                (velocity * hi * DEFAULT_DT_SECONDS) / cellSizeMeters,
              );
              neighborIndices[outgoingCount] = j;
              neighborFluxes[outgoingCount] = q;
              outgoingCount++;
              totalOutgoingDepth += q;
            }
          }

          if (c > 0) {
            const j = i - 1;
            const dH = surfaceI - (elevation[j] + depth[j]);
            if (dH > 0) {
              const slope = dH / cellSizeMeters;
              const nEff = 0.5 * (ni + manningN[j]);
              const hFlow = Math.min(hi, dH);
              const velocity = (1 / nEff) * Math.pow(hFlow, 2 / 3) * Math.sqrt(slope);
              const q = Math.min(
                0.25 * dH,
                (velocity * hi * DEFAULT_DT_SECONDS) / cellSizeMeters,
              );
              neighborIndices[outgoingCount] = j;
              neighborFluxes[outgoingCount] = q;
              outgoingCount++;
              totalOutgoingDepth += q;
            }
          }

          if (c < cols - 1) {
            const j = i + 1;
            const dH = surfaceI - (elevation[j] + depth[j]);
            if (dH > 0) {
              const slope = dH / cellSizeMeters;
              const nEff = 0.5 * (ni + manningN[j]);
              const hFlow = Math.min(hi, dH);
              const velocity = (1 / nEff) * Math.pow(hFlow, 2 / 3) * Math.sqrt(slope);
              const q = Math.min(
                0.25 * dH,
                (velocity * hi * DEFAULT_DT_SECONDS) / cellSizeMeters,
              );
              neighborIndices[outgoingCount] = j;
              neighborFluxes[outgoingCount] = q;
              outgoingCount++;
              totalOutgoingDepth += q;
            }
          }

          let boundaryOutflow = 0;
          const exitSlope = outletSlopes[i];
          if (exitSlope > 0) {
            const exitVelocity = (1 / ni) * Math.pow(hi, 2 / 3) * Math.sqrt(exitSlope);
            boundaryOutflow = Math.min(
              0.5 * hi,
              (exitVelocity * hi * DEFAULT_DT_SECONDS) / cellSizeMeters,
            );
            totalOutgoingDepth += boundaryOutflow;
          }

          if (totalOutgoingDepth <= 0) continue;

          const maxTransferable = 0.9 * hi;
          const scale =
            totalOutgoingDepth > maxTransferable
              ? maxTransferable / totalOutgoingDepth
              : 1;

          nextDepth[i] -= totalOutgoingDepth * scale;
          for (let k = 0; k < outgoingCount; k++) {
            nextDepth[neighborIndices[k]] += neighborFluxes[k] * scale;
          }
          if (boundaryOutflow > 0) {
            stepOutflowDepthSum += boundaryOutflow * scale;
          }
        }
      }

      const swap = depth;
      depth = nextDepth;
      nextDepth = swap;

      let stepMaxDepth = 0;
      let stepFloodedCells = 0;
      for (let i = 0; i < cellCount; i++) {
        const d = depth[i];
        if (d > peakDepthPerCell[i]) {
          peakDepthPerCell[i] = d;
        }
        if (d > stepMaxDepth) {
          stepMaxDepth = d;
        }
        if (d >= floodThresholdMeters) {
          stepFloodedCells++;
        }
      }

      const stepOutflowVolumeM3 = stepOutflowDepthSum * cellAreaM2;
      totalOutflowVolumeM3 += stepOutflowVolumeM3;
      const outflowM3PerSec = stepOutflowVolumeM3 / DEFAULT_DT_SECONDS;
      const elapsedMinutes = rainStep.elapsedSeconds / 60;

      if (outflowM3PerSec > peakOutflowM3PerSec) {
        peakOutflowM3PerSec = outflowM3PerSec;
        timeToPeakMinutes = elapsedMinutes;
      }

      if (snapshotSteps.has(stepIdx)) {
        frames.push({
          stepIndex: frames.length,
          elapsedMinutes: Math.round(elapsedMinutes * 100) / 100,
          rainfallRateMmPerHour: Math.round(rainStep.intensityMmPerHour * 100) / 100,
          maxDepthMeters: Math.round(stepMaxDepth * 10000) / 10000,
          floodedAreaM2: stepFloodedCells * cellAreaM2,
          outflowM3PerSec: Math.round(outflowM3PerSec * 10000) / 10000,
          cells: captureCompactCells(depth),
        });
      }

      if (onProgress) {
        const percent = Math.round(((stepIdx + 1) / totalSteps) * 100);
        if (percent !== lastReportedProgress) {
          lastReportedProgress = percent;
          onProgress(percent);
        }
      }
    }

    let storedOnGridVolumeM3 = 0;
    let globalMaxDepthMeters = 0;
    let floodedCellCount = 0;
    let floodedPeakDepthSum = 0;

    for (let i = 0; i < cellCount; i++) {
      storedOnGridVolumeM3 += depth[i] * cellAreaM2;
      const peakD = peakDepthPerCell[i];
      if (peakD > globalMaxDepthMeters) {
        globalMaxDepthMeters = peakD;
      }
      if (peakD >= floodThresholdMeters) {
        floodedCellCount++;
        floodedPeakDepthSum += peakD;
      }
    }

    const accountedVolumeM3 =
      totalInfiltratedVolumeM3 + storedOnGridVolumeM3 + totalOutflowVolumeM3;
    const balanceErrorM3 = totalRainfallVolumeM3 - accountedVolumeM3;
    const relativeErrorPercent =
      totalRainfallVolumeM3 > 0
        ? (Math.abs(balanceErrorM3) / totalRainfallVolumeM3) * 100
        : Math.abs(balanceErrorM3) > 1e-9
          ? 100
          : 0;

    const massBalance: MassBalanceReport = {
      rainfallVolumeM3: totalRainfallVolumeM3,
      infiltratedVolumeM3: totalInfiltratedVolumeM3,
      storedOnGridVolumeM3,
      outflowVolumeM3: totalOutflowVolumeM3,
      balanceErrorM3,
      relativeErrorPercent,
      isConserved: relativeErrorPercent < MASS_CONSERVATION_TOLERANCE_PERCENT,
    };

    const floodedAreaM2 = floodedCellCount * cellAreaM2;
    const summary: SimulationSummaryMetrics = {
      floodedAreaM2,
      floodedAreaHectares: floodedAreaM2 / 10000,
      floodDepthThresholdMeters: floodThresholdMeters,
      maxDepthMeters: globalMaxDepthMeters,
      meanFloodedDepthMeters:
        floodedCellCount > 0 ? floodedPeakDepthSum / floodedCellCount : 0,
      totalRunoffVolumeM3,
      totalOutflowVolumeM3,
      peakOutflowM3PerSec,
      timeToPeakMinutes,
    };

    return {
      engine: this.metadata,
      summary,
      massBalance,
      frames,
    };
  }
}
