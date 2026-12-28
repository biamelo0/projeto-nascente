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

export const SAINT_VENANT_2D_ENGINE_METADATA: EngineMetadata = {
  id: 'saint-venant-2d-v1',
  name: 'Saint-Venant 2D Inercial (Bates) + Drenagem, Estruturas e Subterrâneo',
  version: '0.2.0-engineering-beta',
  isCalibrated: false,
  isEducationalPrototype: true,
  assumptions: [
    'Propagação hidráulica 2D pela formulação inercial das equações de águas rasas de Saint-Venant (Bates et al., 2010 / LISFLOOD-FP) com inércia local, gradiente de superfície livre, atrito semi-implícito de Manning e passo de tempo adaptativo CFL.',
    'Infiltração via SCS-CN acoplada a reservatório subsuperficial com fluxo de base (exfiltração na calha dos rios) e evapotranspiração superficial configurável.',
    'Representação opcional de microdrenagem urbana (capacidade nominal de bueiros/galerias em m³/s), restrição de seção em pontes e retenção com vertedouro em barragens/piscinões.',
    'Suporte a fatores multiplicativos calibrados de CN e Manning a partir de medições observadas (NSE/RMSE/PBIAS), mantendo conservação estrita de massa.',
  ],
  limitations: [
    'Só deve ser considerado calibrado em projetos que executaram validação contra medições pluviométricas e fluviométricas reais (NSE >= 0,50).',
    'Resultados sobre relevo SRTM (~30 m) não substituem levantamento topobatimétrico LiDAR/drone nem responsabilidade técnica (ART) para defesa civil, seguros ou projetos executivos.',
    'A formulação inercial negligencia termos advectivos convectivos (adequada a escoamentos subcríticos de planície/vale); para escoamentos supercríticos complexos, conecte o adapter externo HEC-RAS 2D.',
  ],
};

const GRAVITY = 9.81;
const MACRO_DT_SECONDS = 15;
const MIN_SUB_DT_SECONDS = 0.5;
const CFL_ALPHA = 0.55;
const MIN_FLOW_DEPTH_METERS = 1e-5;
const DEFAULT_FLOOD_THRESHOLD_METERS = 0.05;
const DEFAULT_OUTPUT_FRAME_COUNT = 24;
const MIN_STORED_CELL_DEPTH_MM = 1;
const MASS_CONSERVATION_TOLERANCE_PERCENT = 0.02;

function validateInput(input: SimulationInput): void {
  const { rows, cols, cellSizeMeters } = input.grid;
  if (!Number.isInteger(rows) || rows <= 0 || !Number.isInteger(cols) || cols <= 0) {
    throw new Error('As dimensões da grade (rows e cols) devem ser inteiros positivos.');
  }
  if (!Number.isFinite(cellSizeMeters) || cellSizeMeters <= 0) {
    throw new Error('O tamanho da célula (cellSizeMeters) deve ser positivo.');
  }
  const cellCount = rows * cols;
  if (input.elevationMeters.length !== cellCount) {
    throw new Error(`elevationMeters deve conter exatamente ${cellCount} valores.`);
  }
  if (input.landUseGrid.length !== cellCount) {
    throw new Error(`landUseGrid deve conter exatamente ${cellCount} valores.`);
  }
  if (!Number.isFinite(input.rainfall.totalMillimeters) || input.rainfall.totalMillimeters < 0) {
    throw new Error('O volume de chuva (totalMillimeters) deve ser não negativo.');
  }
  if (!Number.isFinite(input.rainfall.durationHours) || input.rainfall.durationHours <= 0) {
    throw new Error('A duração da chuva (durationHours) deve ser positiva.');
  }
}

function selectSnapshotSteps(totalSteps: number, requestedFrames: number): Set<number> {
  const count = Math.max(2, Math.min(totalSteps, requestedFrames));
  const indices = new Set<number>();
  for (let k = 0; k < count; k++) {
    indices.add(Math.round((k * (totalSteps - 1)) / (count - 1)));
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

      let maxDrop = 0;
      if (r === 0 && rows > 1) {
        maxDrop = Math.max(maxDrop, elevation[(r + 1) * cols + c] - elevation[idx]);
      }
      if (r === rows - 1 && rows > 1) {
        maxDrop = Math.max(maxDrop, elevation[(r - 1) * cols + c] - elevation[idx]);
      }
      if (c === 0 && cols > 1) {
        maxDrop = Math.max(maxDrop, elevation[r * cols + (c + 1)] - elevation[idx]);
      }
      if (c === cols - 1 && cols > 1) {
        maxDrop = Math.max(maxDrop, elevation[r * cols + (c - 1)] - elevation[idx]);
      }
      if (maxDrop > 1e-6) {
        outletSlopes[idx] = maxDrop / cellSizeMeters;
      }
    }
  }
  return outletSlopes;
}

export class SaintVenant2dSimulationEngine implements FloodSimulationEngine {
  readonly metadata: EngineMetadata = SAINT_VENANT_2D_ENGINE_METADATA;

  async run(
    input: SimulationInput,
    onProgress?: (percent: number) => void,
  ): Promise<SimulationOutput> {
    validateInput(input);

    const { rows, cols, cellSizeMeters } = input.grid;
    const cellCount = rows * cols;
    const cellAreaM2 = cellSizeMeters * cellSizeMeters;
    const floodThresholdMeters =
      input.floodDepthThresholdMeters ?? DEFAULT_FLOOD_THRESHOLD_METERS;
    const drainageTailHours =
      input.drainageTailHours ?? Math.max(0.5, input.rainfall.durationHours * 0.5);
    const requestedFrames = input.outputFrameCount ?? DEFAULT_OUTPUT_FRAME_COUNT;

    const etMmPerDay = Math.max(0, input.evapotranspirationMmPerDay ?? 0);
    const etMetersPerSec = etMmPerDay / 1000 / 86400;
    const enableSubsurface = Boolean(input.enableSubsurfaceFlow);
    const subsurfaceRatePerSec = Math.max(0, input.subsurfaceRecessionPerHour ?? 0.04) / 3600;

    const cnMult = input.calibrationFactors?.cnMultiplier ?? 1;
    const manningMult = input.calibrationFactors?.manningMultiplier ?? 1;

    const elevation = Float64Array.from(input.elevationMeters);
    const curveNumbers = new Float64Array(cellCount);
    const manningN = new Float64Array(cellCount);
    const isChannelCell = new Uint8Array(cellCount);

    for (let i = 0; i < cellCount; i++) {
      const code = input.landUseGrid[i];
      const spec = LAND_USE_CATALOG[code] ?? LAND_USE_CATALOG.pasture_degraded;
      curveNumbers[i] = clampCurveNumber(spec.curveNumber * cnMult);
      manningN[i] = Math.min(0.28, Math.max(0.012, spec.manningN * manningMult));
      if (code === 'water_channel') {
        isChannelCell[i] = 1;
      }
    }

    if (input.restorationOverrides) {
      for (const ov of input.restorationOverrides) {
        if (ov.cellIndex < 0 || ov.cellIndex >= cellCount) continue;
        const spec = LAND_USE_CATALOG[ov.landUse] ?? LAND_USE_CATALOG.native_forest;
        curveNumbers[ov.cellIndex] = clampCurveNumber(
          (ov.curveNumber ?? spec.curveNumber) * cnMult,
        );
        manningN[ov.cellIndex] = Math.min(
          0.28,
          Math.max(0.012, (ov.manningN ?? spec.manningN) * manningMult),
        );
      }
    }

    const drainCapM3PerSec = new Float64Array(cellCount);
    const bridgeFactor = new Float64Array(cellCount).fill(1);
    const damCrestHeight = new Float64Array(cellCount);

    const features = input.hydraulicFeatures;
    if (features?.stormDrains) {
      for (const drain of features.stormDrains) {
        if (!drain.cellIndices.length || drain.capacityM3PerSec <= 0) continue;
        const perCellCap = drain.capacityM3PerSec / drain.cellIndices.length;
        for (const idx of drain.cellIndices) {
          if (idx >= 0 && idx < cellCount) {
            drainCapM3PerSec[idx] += perCellCap;
          }
        }
      }
    }
    if (features?.bridges) {
      for (const bridge of features.bridges) {
        const factor = Math.min(0.95, Math.max(0.1, bridge.conveyanceFactor));
        for (const idx of bridge.cellIndices) {
          if (idx >= 0 && idx < cellCount) {
            bridgeFactor[idx] = Math.min(bridgeFactor[idx], factor);
          }
        }
      }
    }
    if (features?.dams) {
      for (const dam of features.dams) {
        const crest = Math.max(0, dam.crestHeightMeters);
        for (const idx of dam.cellIndices) {
          if (idx >= 0 && idx < cellCount) {
            damCrestHeight[idx] = Math.max(damCrestHeight[idx], crest);
          }
        }
      }
    }

    const effectiveBed = new Float64Array(cellCount);
    for (let i = 0; i < cellCount; i++) {
      effectiveBed[i] = elevation[i] + damCrestHeight[i];
    }

    const outletSlopes = buildBoundaryOutletSlopes(rows, cols, cellSizeMeters, effectiveBed);
    const hyetograph = buildHyetograph(
      input.rainfall.totalMillimeters,
      input.rainfall.durationHours,
      drainageTailHours,
      MACRO_DT_SECONDS,
      input.rainfall.distribution,
    );
    const totalMacroSteps = hyetograph.length;
    const snapshotSteps = selectSnapshotSteps(totalMacroSteps, requestedFrames);

    const depth = new Float64Array(cellCount);
    const subsurfaceStorageMeters = new Float64Array(cellCount);
    const peakDepthPerCell = new Float64Array(cellCount);

    const qx = new Float64Array(rows * Math.max(0, cols - 1));
    const qy = new Float64Array(Math.max(0, rows - 1) * cols);
    const outDemand = new Float64Array(cellCount);
    const boundaryOutDepth = new Float64Array(cellCount);
    const cellScale = new Float64Array(cellCount);

    let totalRainfallVolumeM3 = 0;
    let totalRunoffVolumeM3 = 0;
    let totalEtVolumeM3 = 0;
    let totalBaseflowVolumeM3 = 0;
    let totalDrainageCapturedVolumeM3 = 0;
    let totalOutflowVolumeM3 = 0;
    let peakOutflowM3PerSec = 0;
    let timeToPeakMinutes = 0;
    let previousCumulativeRainMm = 0;

    const frames: SimulationFrame[] = [];
    let lastReportedProgress = -1;

    for (let macroIdx = 0; macroIdx < totalMacroSteps; macroIdx++) {
      const rainStep = hyetograph[macroIdx];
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
          subsurfaceStorageMeters[i] += infiltratedMeters;
          totalRunoffVolumeM3 += runoffMeters * cellAreaM2;
        }
      }
      previousCumulativeRainMm = nextCumulativeRainMm;

      if (enableSubsurface && subsurfaceRatePerSec > 0) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const gStore = subsurfaceStorageMeters[idx];
            if (gStore <= 1e-8) continue;

            const permeabilityFactor = Math.max(0.15, (100 - curveNumbers[idx]) / 50);
            const nearChannel =
              isChannelCell[idx] === 1 ||
              (r > 0 && isChannelCell[idx - cols] === 1) ||
              (r < rows - 1 && isChannelCell[idx + cols] === 1) ||
              (c > 0 && isChannelCell[idx - 1] === 1) ||
              (c < cols - 1 && isChannelCell[idx + 1] === 1);

            if (!nearChannel) continue;

            const exfilFrac = Math.min(
              0.25,
              subsurfaceRatePerSec * MACRO_DT_SECONDS * permeabilityFactor,
            );
            const exfilMeters = gStore * exfilFrac;
            subsurfaceStorageMeters[idx] -= exfilMeters;
            depth[idx] += exfilMeters;
            totalBaseflowVolumeM3 += exfilMeters * cellAreaM2;
          }
        }
      }

      let remainingSec = MACRO_DT_SECONDS;
      let macroOutflowDepthSum = 0;

      while (remainingSec > 1e-6) {
        let maxDepthNow = 0;
        for (let i = 0; i < cellCount; i++) {
          if (depth[i] > maxDepthNow) maxDepthNow = depth[i];
        }

        const cflDt =
          maxDepthNow > 1e-4
            ? (CFL_ALPHA * cellSizeMeters) / Math.sqrt(GRAVITY * maxDepthNow)
            : remainingSec;
        const dt = Math.min(remainingSec, Math.max(MIN_SUB_DT_SECONDS, cflDt));
        remainingSec -= dt;

        if (etMetersPerSec > 0) {
          const maxEt = etMetersPerSec * dt;
          for (let i = 0; i < cellCount; i++) {
            if (depth[i] <= 0) continue;
            const removed = Math.min(depth[i], maxEt);
            depth[i] -= removed;
            totalEtVolumeM3 += removed * cellAreaM2;
          }
        }

        for (let i = 0; i < cellCount; i++) {
          const cap = drainCapM3PerSec[i];
          if (cap <= 0 || depth[i] <= 0) continue;
          const maxCaptureDepth = (cap * dt) / cellAreaM2;
          const captured = Math.min(depth[i], maxCaptureDepth);
          depth[i] -= captured;
          totalDrainageCapturedVolumeM3 += captured * cellAreaM2;
        }

        outDemand.fill(0);
        boundaryOutDepth.fill(0);

        for (let r = 0; r < rows; r++) {
          const rowOff = r * cols;
          const qxRowOff = r * (cols - 1);
          for (let c = 0; c < cols - 1; c++) {
            const i = rowOff + c;
            const j = i + 1;
            const fIdx = qxRowOff + c;

            const zi = effectiveBed[i];
            const zj = effectiveBed[j];
            const wseI = zi + depth[i];
            const wseJ = zj + depth[j];
            const hFlow = Math.max(wseI, wseJ) - Math.max(zi, zj);

            if (hFlow <= MIN_FLOW_DEPTH_METERS) {
              qx[fIdx] = 0;
              continue;
            }

            const slope = (wseI - wseJ) / cellSizeMeters;
            const nEff = 0.5 * (manningN[i] + manningN[j]);
            const qPrev = qx[fIdx];
            const denom =
              1 +
              (GRAVITY * hFlow * dt * nEff * nEff * Math.abs(qPrev)) /
                Math.pow(hFlow, 10 / 3);
            let qNext = (qPrev + GRAVITY * hFlow * dt * slope) / denom;

            const constrict = Math.min(bridgeFactor[i], bridgeFactor[j]);
            qNext *= constrict;

            const maxVelocity = Math.sqrt(GRAVITY * hFlow);
            const maxQ = maxVelocity * hFlow;
            if (qNext > maxQ) qNext = maxQ;
            if (qNext < -maxQ) qNext = -maxQ;

            qx[fIdx] = qNext;
            const transferDepth = (Math.abs(qNext) * dt) / cellSizeMeters;
            if (qNext > 0) {
              outDemand[i] += transferDepth;
            } else if (qNext < 0) {
              outDemand[j] += transferDepth;
            }
          }
        }

        for (let r = 0; r < rows - 1; r++) {
          const rowOff = r * cols;
          for (let c = 0; c < cols; c++) {
            const i = rowOff + c;
            const j = i + cols;
            const fIdx = i;

            const zi = effectiveBed[i];
            const zj = effectiveBed[j];
            const wseI = zi + depth[i];
            const wseJ = zj + depth[j];
            const hFlow = Math.max(wseI, wseJ) - Math.max(zi, zj);

            if (hFlow <= MIN_FLOW_DEPTH_METERS) {
              qy[fIdx] = 0;
              continue;
            }

            const slope = (wseI - wseJ) / cellSizeMeters;
            const nEff = 0.5 * (manningN[i] + manningN[j]);
            const qPrev = qy[fIdx];
            const denom =
              1 +
              (GRAVITY * hFlow * dt * nEff * nEff * Math.abs(qPrev)) /
                Math.pow(hFlow, 10 / 3);
            let qNext = (qPrev + GRAVITY * hFlow * dt * slope) / denom;

            const constrict = Math.min(bridgeFactor[i], bridgeFactor[j]);
            qNext *= constrict;

            const maxVelocity = Math.sqrt(GRAVITY * hFlow);
            const maxQ = maxVelocity * hFlow;
            if (qNext > maxQ) qNext = maxQ;
            if (qNext < -maxQ) qNext = -maxQ;

            qy[fIdx] = qNext;
            const transferDepth = (Math.abs(qNext) * dt) / cellSizeMeters;
            if (qNext > 0) {
              outDemand[i] += transferDepth;
            } else if (qNext < 0) {
              outDemand[j] += transferDepth;
            }
          }
        }

        for (let i = 0; i < cellCount; i++) {
          const slopeOut = outletSlopes[i];
          if (slopeOut <= 0 || depth[i] <= MIN_FLOW_DEPTH_METERS) continue;
          const vOut = (1 / manningN[i]) * Math.pow(depth[i], 2 / 3) * Math.sqrt(slopeOut);
          const qOut = Math.min(0.5 * depth[i], (vOut * depth[i] * dt) / cellSizeMeters);
          boundaryOutDepth[i] = qOut;
          outDemand[i] += qOut;
        }

        for (let i = 0; i < cellCount; i++) {
          const maxAvail = 0.9 * depth[i];
          const demand = outDemand[i];
          cellScale[i] = demand > maxAvail && demand > 0 ? maxAvail / demand : 1;
        }

        for (let r = 0; r < rows; r++) {
          const rowOff = r * cols;
          const qxRowOff = r * (cols - 1);
          for (let c = 0; c < cols - 1; c++) {
            const i = rowOff + c;
            const j = i + 1;
            const fIdx = qxRowOff + c;
            const qVal = qx[fIdx];
            if (qVal === 0) continue;

            if (qVal > 0) {
              const s = cellScale[i];
              const dDepth = ((qVal * dt) / cellSizeMeters) * s;
              depth[i] -= dDepth;
              depth[j] += dDepth;
              qx[fIdx] = qVal * s;
            } else {
              const s = cellScale[j];
              const dDepth = ((-qVal * dt) / cellSizeMeters) * s;
              depth[j] -= dDepth;
              depth[i] += dDepth;
              qx[fIdx] = qVal * s;
            }
          }
        }

        for (let r = 0; r < rows - 1; r++) {
          const rowOff = r * cols;
          for (let c = 0; c < cols; c++) {
            const i = rowOff + c;
            const j = i + cols;
            const fIdx = i;
            const qVal = qy[fIdx];
            if (qVal === 0) continue;

            if (qVal > 0) {
              const s = cellScale[i];
              const dDepth = ((qVal * dt) / cellSizeMeters) * s;
              depth[i] -= dDepth;
              depth[j] += dDepth;
              qy[fIdx] = qVal * s;
            } else {
              const s = cellScale[j];
              const dDepth = ((-qVal * dt) / cellSizeMeters) * s;
              depth[j] -= dDepth;
              depth[i] += dDepth;
              qy[fIdx] = qVal * s;
            }
          }
        }

        for (let i = 0; i < cellCount; i++) {
          const bOut = boundaryOutDepth[i];
          if (bOut <= 0) continue;
          const actualOut = bOut * cellScale[i];
          depth[i] -= actualOut;
          macroOutflowDepthSum += actualOut;
        }
      }

      let stepMaxDepth = 0;
      let stepFloodedCells = 0;
      for (let i = 0; i < cellCount; i++) {
        const d = depth[i];
        if (d > peakDepthPerCell[i]) peakDepthPerCell[i] = d;
        if (d > stepMaxDepth) stepMaxDepth = d;
        if (d >= floodThresholdMeters) stepFloodedCells++;
      }

      const stepOutflowVolumeM3 = macroOutflowDepthSum * cellAreaM2;
      totalOutflowVolumeM3 += stepOutflowVolumeM3;
      const outflowM3PerSec = stepOutflowVolumeM3 / MACRO_DT_SECONDS;
      const elapsedMinutes = rainStep.elapsedSeconds / 60;

      if (outflowM3PerSec > peakOutflowM3PerSec) {
        peakOutflowM3PerSec = outflowM3PerSec;
        timeToPeakMinutes = elapsedMinutes;
      }

      if (snapshotSteps.has(macroIdx)) {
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
        const percent = Math.round(((macroIdx + 1) / totalMacroSteps) * 100);
        if (percent !== lastReportedProgress) {
          lastReportedProgress = percent;
          onProgress(percent);
        }
      }
    }

    let storedOnGridVolumeM3 = 0;
    let remainingSubsurfaceVolumeM3 = 0;
    let globalMaxDepthMeters = 0;
    let floodedCellCount = 0;
    let floodedPeakDepthSum = 0;

    for (let i = 0; i < cellCount; i++) {
      storedOnGridVolumeM3 += depth[i] * cellAreaM2;
      remainingSubsurfaceVolumeM3 += subsurfaceStorageMeters[i] * cellAreaM2;
      const peakD = peakDepthPerCell[i];
      if (peakD > globalMaxDepthMeters) globalMaxDepthMeters = peakD;
      if (peakD >= floodThresholdMeters) {
        floodedCellCount++;
        floodedPeakDepthSum += peakD;
      }
    }

    const accountedVolumeM3 =
      remainingSubsurfaceVolumeM3 +
      totalEtVolumeM3 +
      totalDrainageCapturedVolumeM3 +
      storedOnGridVolumeM3 +
      totalOutflowVolumeM3;
    const balanceErrorM3 = totalRainfallVolumeM3 - accountedVolumeM3;
    const relativeErrorPercent =
      totalRainfallVolumeM3 > 0
        ? (Math.abs(balanceErrorM3) / totalRainfallVolumeM3) * 100
        : Math.abs(balanceErrorM3) > 1e-9
          ? 100
          : 0;

    const massBalance: MassBalanceReport = {
      rainfallVolumeM3: totalRainfallVolumeM3,
      infiltratedVolumeM3: remainingSubsurfaceVolumeM3,
      storedOnGridVolumeM3,
      outflowVolumeM3: totalOutflowVolumeM3,
      evapotranspiredVolumeM3: totalEtVolumeM3,
      subsurfaceBaseflowVolumeM3: totalBaseflowVolumeM3,
      drainageCapturedVolumeM3: totalDrainageCapturedVolumeM3,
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
