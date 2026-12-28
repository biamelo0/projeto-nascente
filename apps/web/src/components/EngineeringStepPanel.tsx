import { useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Download,
  FileUp,
  Loader2,
  MapPin,
  Play,
  Sparkles,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import type {
  CalibrationSeriesPoint,
  HydraulicStructureType,
  ProjectDetailDto,
  SimulationEngineId,
  SimulationPhysicsOptions,
} from '@nascente/shared-types';

interface EngineeringStepPanelProps {
  project: ProjectDetailDto | null;
  selectedScenarioId: string | null;
  physicsOptions: SimulationPhysicsOptions;
  placingStructureType: HydraulicStructureType | null;
  structureDraftParams: {
    capacityM3PerSec: number;
    conveyanceFactor: number;
    crestHeightMeters: number;
  };
  isSimulating: boolean;
  onChangePhysicsOptions: (next: SimulationPhysicsOptions) => void;
  onChangeStructureDraftParams: (next: {
    capacityM3PerSec: number;
    conveyanceFactor: number;
    crestHeightMeters: number;
  }) => void;
  onStartPlacingStructure: (type: HydraulicStructureType | null) => void;
  onCreateAutoUrbanDrains: (capacityM3PerSec: number) => Promise<void>;
  onDeleteStructure: (structureId: string) => Promise<void>;
  onCalibrateCsv: (payload: {
    stationName: string;
    filename: string;
    csvContent: string;
  }) => Promise<void>;
  onClearCalibration: () => Promise<void>;
  onExportHecRas: () => Promise<void>;
  onRunSimulation: () => Promise<void>;
}

function CalibrationHydrographChart({ series }: { series: CalibrationSeriesPoint[] }) {
  if (series.length < 2) return null;
  const maxMin = Math.max(1, ...series.map((p) => p.elapsedMinutes));
  const maxFlow = Math.max(
    0.1,
    ...series.map((p) => Math.max(p.observedM3PerSec, p.simulatedM3PerSec)),
  );

  const toX = (m: number) => 8 + (m / maxMin) * 184;
  const toY = (q: number) => 66 - (q / maxFlow) * 56;

  const simPath = series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.elapsedMinutes).toFixed(1)} ${toY(p.simulatedM3PerSec).toFixed(1)}`)
    .join(' ');

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
      <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
        <span>Hidrograma Simulado × Observado</span>
        <span className="flex items-center gap-2">
          <span className="text-sky-600 dark:text-sky-400">― Sim</span>
          <span className="text-amber-600 dark:text-amber-400">● Obs</span>
        </span>
      </div>
      <svg viewBox="0 0 200 74" className="h-20 w-full" aria-hidden="true">
        <line x1="8" y1="66" x2="192" y2="66" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1" />
        <path
          d={simPath}
          fill="none"
          stroke="#0284c7"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {series.map((p) => (
          <circle
            key={p.elapsedMinutes}
            cx={toX(p.elapsedMinutes)}
            cy={toY(p.observedM3PerSec)}
            r="2.6"
            fill="#d97706"
            stroke="#ffffff"
            strokeWidth="0.8"
          />
        ))}
      </svg>
    </div>
  );
}

const STRUCTURE_META: Record<
  HydraulicStructureType,
  { label: string; colorClass: string; badge: string }
> = {
  storm_drain: {
    label: 'Galeria / Bueiro Urbano',
    colorClass: 'text-cyan-700 dark:text-cyan-300',
    badge: 'Drenagem',
  },
  bridge: {
    label: 'Ponte / Estrangulamento',
    colorClass: 'text-amber-700 dark:text-amber-300',
    badge: 'Ponte',
  },
  dam: {
    label: 'Barragem / Piscinão',
    colorClass: 'text-indigo-700 dark:text-indigo-300',
    badge: 'Barragem',
  },
};

export function EngineeringStepPanel({
  project,
  selectedScenarioId,
  physicsOptions,
  placingStructureType,
  structureDraftParams,
  isSimulating,
  onChangePhysicsOptions,
  onChangeStructureDraftParams,
  onStartPlacingStructure,
  onCreateAutoUrbanDrains,
  onDeleteStructure,
  onCalibrateCsv,
  onClearCalibration,
  onExportHecRas,
  onRunSimulation,
}: EngineeringStepPanelProps) {
  const [stationName, setStationName] = useState('Estação Fluviométrica Local');
  const [csvText, setCsvText] = useState('');
  const [csvFilename, setCsvFilename] = useState('estacao-observada.csv');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  if (!project?.grid) {
    return (
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-secondary)]">
        Carregue primeiro uma bacia na etapa <strong>1. Área</strong> para configurar o motor
        Saint-Venant 2D, drenagem urbana, obras hidráulicas e calibração.
      </section>
    );
  }

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusyAction(label);
    setErrorMsg(null);
    try {
      await fn();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Falha ao executar ação.');
    } finally {
      setBusyAction(null);
    }
  };

  const activeEngineId: SimulationEngineId = physicsOptions.engineId ?? 'saint-venant-2d-v1';
  const etMmDay = physicsOptions.evapotranspirationMmPerDay ?? 4.5;
  const subsurfaceEnabled = physicsOptions.enableSubsurfaceFlow !== false;
  const structuresEnabled = physicsOptions.applyHydraulicStructures !== false;

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
          <Cpu className="h-4 w-4 text-[var(--water-primary)]" />
          Motor Hidráulico e Balanço Hídrico
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-[var(--text-primary)]">
            Equacionamento Hidráulico
          </label>
          <select
            value={activeEngineId}
            onChange={(e) =>
              onChangePhysicsOptions({
                ...physicsOptions,
                engineId: e.target.value as SimulationEngineId,
              })
            }
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)]"
          >
            <option value="saint-venant-2d-v1">
              Saint-Venant 2D Inercial (Bates / Inércia + Estruturas)
            </option>
            <option value="scs-cn-grid-v1">SCS-CN + Difusivo Celular Simplificado</option>
            <option value="hec-ras-2d">HEC-RAS 2D Adapter Externo (HEC_RAS_BIN)</option>
          </select>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-primary)]">Evapotranspiração (ET)</span>
            <span className="font-mono font-bold text-[var(--water-primary)]">
              {etMmDay.toFixed(1)} mm/dia
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={0.5}
            value={etMmDay}
            onChange={(e) =>
              onChangePhysicsOptions({
                ...physicsOptions,
                evapotranspirationMmPerDay: Number(e.target.value),
              })
            }
            className="w-full accent-[#0e7490]"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs">
          <span className="font-medium text-[var(--text-primary)]">
            Fluxo subterrâneo / baseflow na calha
          </span>
          <input
            type="checkbox"
            checked={subsurfaceEnabled}
            onChange={(e) =>
              onChangePhysicsOptions({
                ...physicsOptions,
                enableSubsurfaceFlow: e.target.checked,
              })
            }
            className="accent-[#1b5e3c]"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs">
          <span className="font-medium text-[var(--text-primary)]">
            Considerar drenagem urbana e obras
          </span>
          <input
            type="checkbox"
            checked={structuresEnabled}
            onChange={(e) =>
              onChangePhysicsOptions({
                ...physicsOptions,
                applyHydraulicStructures: e.target.checked,
              })
            }
            className="accent-[#1b5e3c]"
          />
        </label>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void runAction('hec-ras', onExportHecRas)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
        >
          {busyAction === 'hec-ras' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5 text-[var(--water-primary)]" />
          )}
          Exportar pacote HEC-RAS 2D (.prj / .asc / .u01)
        </button>
      </section>

      <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
            <Waves className="h-4 w-4 text-[var(--water-primary)]" />
            Drenagem Urbana, Pontes e Barragens
          </h3>
          <span className="font-mono text-[10px] text-[var(--text-secondary)]">
            {project.hydraulicStructures.length} obras
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(['storm_drain', 'bridge', 'dam'] as HydraulicStructureType[]).map((type) => {
            const active = placingStructureType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => onStartPlacingStructure(active ? null : type)}
                className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-[10px] font-semibold transition ${
                  active
                    ? 'border-[var(--water-primary)] bg-[var(--water-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                {STRUCTURE_META[type].badge}
              </button>
            );
          })}
        </div>

        {placingStructureType === 'storm_drain' && (
          <div className="space-y-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/8 p-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Capacidade do bueiro/galeria</span>
              <span className="font-mono font-bold">
                {structureDraftParams.capacityM3PerSec.toFixed(1)} m³/s
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={8}
              step={0.1}
              value={structureDraftParams.capacityM3PerSec}
              onChange={(e) =>
                onChangeStructureDraftParams({
                  ...structureDraftParams,
                  capacityM3PerSec: Number(e.target.value),
                })
              }
              className="w-full accent-[#0891b2]"
            />
            <p className="text-[10px] text-[var(--text-secondary)]">
              Clique dentro da bacia no mapa para posicionar o ponto de captação pluvial.
            </p>
          </div>
        )}

        {placingStructureType === 'bridge' && (
          <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/8 p-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Passagem livre sob a ponte</span>
              <span className="font-mono font-bold">
                {Math.round(structureDraftParams.conveyanceFactor * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.9}
              step={0.05}
              value={structureDraftParams.conveyanceFactor}
              onChange={(e) =>
                onChangeStructureDraftParams({
                  ...structureDraftParams,
                  conveyanceFactor: Number(e.target.value),
                })
              }
              className="w-full accent-[#d97706]"
            />
            <p className="text-[10px] text-[var(--text-secondary)]">
              Clique sobre o rio no mapa para inserir a restrição de passagem (remanso a montante).
            </p>
          </div>
        )}

        {placingStructureType === 'dam' && (
          <div className="space-y-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/8 p-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Altura da crista / barramento</span>
              <span className="font-mono font-bold">
                {structureDraftParams.crestHeightMeters.toFixed(1)} m
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={4}
              step={0.1}
              value={structureDraftParams.crestHeightMeters}
              onChange={(e) =>
                onChangeStructureDraftParams({
                  ...structureDraftParams,
                  crestHeightMeters: Number(e.target.value),
                })
              }
              className="w-full accent-[#4f46e5]"
            />
            <p className="text-[10px] text-[var(--text-secondary)]">
              Clique no vale ou calha no mapa para criar um barramento/piscinão de contenção.
            </p>
          </div>
        )}

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() =>
            void runAction('auto-drains', () =>
              onCreateAutoUrbanDrains(structureDraftParams.capacityM3PerSec * 2.5),
            )
          }
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
        >
          {busyAction === 'auto-drains' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-cyan-600" />
          )}
          Gerar rede de microdrenagem na malha urbana
        </button>

        {project.hydraulicStructures.length > 0 && (
          <div className="space-y-1.5">
            {project.hydraulicStructures.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[var(--text-primary)]">{s.name}</div>
                  <div className={`text-[10px] ${STRUCTURE_META[s.structureType].colorClass}`}>
                    {STRUCTURE_META[s.structureType].label} • {s.affectedCellIndices.length} cél.
                    {s.params.capacityM3PerSec ? ` • ${s.params.capacityM3PerSec} m³/s` : ''}
                    {s.params.conveyanceFactor
                      ? ` • ${Math.round(s.params.conveyanceFactor * 100)}%`
                      : ''}
                    {s.params.crestHeightMeters ? ` • +${s.params.crestHeightMeters} m` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void runAction(`del-${s.id}`, () => onDeleteStructure(s.id))}
                  className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-red-500/15 hover:text-red-600"
                  aria-label={`Remover ${s.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
            <Activity className="h-4 w-4 text-[var(--forest-primary)]" />
            Calibração com Estação Real
          </h3>
          {project.calibrationParams?.isCalibrated && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              NSE {project.calibrationParams.nse.toFixed(2)}
            </span>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
          Envie uma série real observada de vazão no exutório (CSV padrão ANA/CEMADEN:{' '}
          <code className="font-mono">minutos,vazao_m3s</code>) para otimizar automaticamente{' '}
          <strong>CN</strong> e <strong>Manning</strong>.
        </p>

        {project.latestCalibration && (
          <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--text-primary)]">
                {project.latestCalibration.stationName}
              </span>
              <button
                type="button"
                onClick={() => void runAction('clear-cal', onClearCalibration)}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 hover:underline"
              >
                <X className="h-3 w-3" />
                Remover
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
              <div className="rounded bg-[var(--bg-card)] p-1.5">
                <div className="text-[9px] text-[var(--text-secondary)]">NSE</div>
                <div className="font-bold text-emerald-700 dark:text-emerald-300">
                  {project.latestCalibration.metrics.nse.toFixed(3)}
                </div>
              </div>
              <div className="rounded bg-[var(--bg-card)] p-1.5">
                <div className="text-[9px] text-[var(--text-secondary)]">RMSE</div>
                <div className="font-bold">{project.latestCalibration.metrics.rmse.toFixed(2)}</div>
              </div>
              <div className="rounded bg-[var(--bg-card)] p-1.5">
                <div className="text-[9px] text-[var(--text-secondary)]">PBIAS</div>
                <div className="font-bold">{project.latestCalibration.metrics.pbias.toFixed(1)}%</div>
              </div>
            </div>
            <div className="font-mono text-[10px] text-[var(--text-secondary)]">
              Fatores aplicados: CN × {project.latestCalibration.cnMultiplier} • Manning ×{' '}
              {project.latestCalibration.manningMultiplier}
            </div>
            <CalibrationHydrographChart series={project.latestCalibration.series} />
          </div>
        )}

        <input
          type="text"
          value={stationName}
          onChange={(e) => setStationName(e.target.value)}
          placeholder="Nome da estação (ex: ANA 62605000)"
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        />

        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,.txt"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setCsvFilename(file.name);
            setCsvText(await file.text());
            e.target.value = '';
          }}
        />

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
          >
            <FileUp className="h-3.5 w-3.5 text-[var(--water-primary)]" />
            Importar CSV observado
          </button>
        </div>

        <textarea
          rows={3}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={'minutos,vazao_m3s\n15,0.8\n45,4.2\n90,11.5\n150,3.1'}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2 font-mono text-[11px] text-[var(--text-primary)]"
        />

        <button
          type="button"
          disabled={!selectedScenarioId || csvText.trim().length < 5 || busyAction !== null}
          onClick={() =>
            void runAction('calibrate', () =>
              onCalibrateCsv({
                stationName,
                filename: csvFilename,
                csvContent: csvText,
              }),
            )
          }
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[var(--forest-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busyAction === 'calibrate' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Activity className="h-3.5 w-3.5" />
          )}
          {busyAction === 'calibrate'
            ? 'Otimizando CN e Manning...'
            : 'Calibrar com Medições Reais'}
        </button>
      </section>

      <button
        type="button"
        disabled={!selectedScenarioId || isSimulating}
        onClick={() => void onRunSimulation()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--water-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-55"
      >
        {isSimulating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Play className="h-3.5 w-3.5 fill-current" />
        )}
        Simular com Configurações de Engenharia
      </button>
    </div>
  );
}
