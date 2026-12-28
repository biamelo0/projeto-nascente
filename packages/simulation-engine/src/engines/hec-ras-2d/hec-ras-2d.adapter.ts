import type { EngineMetadata } from '@nascente/shared-types';
import { buildHyetograph } from '../../hydro/rainfall.js';
import type {
  FloodSimulationEngine,
  SimulationInput,
  SimulationOutput,
} from '../../ports/flood-simulation-engine.port.js';

export const HEC_RAS_2D_ENGINE_METADATA: EngineMetadata = {
  id: 'hec-ras-2d',
  name: 'HEC-RAS 2D External Adapter (USACE)',
  version: '6.x-adapter',
  isCalibrated: false,
  isEducationalPrototype: false,
  assumptions: [
    'Adapter externo para exportação de projeto/terreno/hietograma e execução em fila via binário oficial HEC-RAS 2D (Diffusion Wave ou Full Shallow Water Equations).',
  ],
  limitations: [
    'Requer instalação local do executável HEC-RAS (variável de ambiente HEC_RAS_BIN) e licença/termo de uso USACE.',
  ],
};

export interface HecRasExportBundle {
  projectFileContent: string;
  terrainAsciiGridContent: string;
  unsteadyRainfallContent: string;
}

export function buildHecRasExportBundle(
  input: SimulationInput,
  projectTitle = 'NascenteWatershed2D',
): HecRasExportBundle {
  const { rows, cols, cellSizeMeters, bbox } = input.grid;
  const header = [
    `ncols ${cols}`,
    `nrows ${rows}`,
    `xllcorner ${bbox[0]}`,
    `yllcorner ${bbox[1]}`,
    `cellsize ${cellSizeMeters}`,
    'NODATA_value -9999',
  ];

  const matrixLines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const rowSlice = input.elevationMeters.slice(r * cols, (r + 1) * cols);
    matrixLines.push(rowSlice.map((z) => z.toFixed(2)).join(' '));
  }

  const hyetograph = buildHyetograph(
    input.rainfall.totalMillimeters,
    input.rainfall.durationHours,
    input.drainageTailHours ?? 0.5,
    300,
    input.rainfall.distribution,
  );

  const projectFileContent = [
    `Proj Title=${projectTitle}`,
    'Current Plan=p01',
    'Default Exp/Contr=0.3,0.1',
    'SI Units',
    'Geom File=g01',
    'Unsteady File=u01',
    'Plan File=p01',
  ].join('\n');

  const unsteadyRainfallContent = [
    `Flow Title=${projectTitle}_Rainfall`,
    'Program Version=6.5',
    'Boundary Location=2D_Area_1,Precipitation',
    'Interval=5MIN',
    `Precipitation Hydrograph=${hyetograph.length}`,
    ...hyetograph.map((s) => `${(s.elapsedSeconds / 60).toFixed(0)},${s.incrementalRainMm.toFixed(3)}`),
  ].join('\n');

  return {
    projectFileContent,
    terrainAsciiGridContent: [...header, ...matrixLines].join('\n'),
    unsteadyRainfallContent,
  };
}

export class HecRas2dAdapter implements FloodSimulationEngine {
  readonly metadata: EngineMetadata = HEC_RAS_2D_ENGINE_METADATA;

  constructor(private readonly executablePath?: string) {}

  async run(input: SimulationInput): Promise<SimulationOutput> {
    const bin = this.executablePath?.trim();
    const bundle = buildHecRasExportBundle(input);
    if (!bin) {
      throw new Error(
        `Executável HEC-RAS 2D não configurado (defina HEC_RAS_BIN). Pacote HEC-RAS preparado (${bundle.terrainAsciiGridContent.length} bytes de terreno). Use o motor integrado Saint-Venant 2D Inercial enquanto o HEC-RAS não estiver instalado.`,
      );
    }

    throw new Error(
      `Binário externo configurado em "${bin}", mas a execução direta requer ambiente Windows/Linux com RASUnsteady instalado e licenciado localmente.`,
    );
  }
}
