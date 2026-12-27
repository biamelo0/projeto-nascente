import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  FlaskConical,
  FolderPlus,
  Loader2,
  Mountain,
  Trees,
  Waves,
} from 'lucide-react';
import type { ProjectDetailDto } from '@nascente/shared-types';
import { summarizeLandUseComposition } from '../utils/map-rendering';

interface AreaStepPanelProps {
  project: ProjectDetailDto | null;
  loadingProject: boolean;
  onCreateFictionalSample: () => Promise<void>;
  onCreateEmptyProject: (name: string, description: string) => Promise<void>;
  onImportRelief: (file: File) => Promise<void>;
  onImportRivers: (file: File) => Promise<void>;
  onImportLandUse: (file: File) => Promise<void>;
  onNextStep: () => void;
}

export function AreaStepPanel({
  project,
  loadingProject,
  onCreateFictionalSample,
  onCreateEmptyProject,
  onImportRelief,
  onImportRivers,
  onImportLandUse,
  onNextStep,
}: AreaStepPanelProps) {
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reliefInputRef = useRef<HTMLInputElement | null>(null);
  const riversInputRef = useRef<HTMLInputElement | null>(null);
  const landUseInputRef = useRef<HTMLInputElement | null>(null);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusyAction(label);
    setErrorMsg(null);
    try {
      await fn();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Falha ao executar operação.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await runAction('create', async () => {
      await onCreateEmptyProject(newName.trim(), newDesc.trim());
      setNewName('');
      setNewDesc('');
      setShowNewForm(false);
    });
  };

  if (loadingProject) {
    return (
      <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="h-5 w-40 animate-pulse rounded bg-[var(--bg-muted)]" />
        <div className="h-20 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
        <div className="h-12 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
      </div>
    );
  }

  const reliefLayer = project?.layers.find((l) => l.layerType === 'relief');
  const riversLayer = project?.layers.find((l) => l.layerType === 'rivers');
  const landUseLayer = project?.layers.find((l) => l.layerType === 'land_use');
  const isReadyForRain = Boolean(project?.grid && project.elevationMeters && project.landUseGrid);
  const composition = project?.landUseGrid
    ? summarizeLandUseComposition(project.landUseGrid)
    : [];

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!project ? (
        <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
            Etapa 1 • Área de Estudo
          </span>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Comece carregando uma microbacia
          </h2>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Importe arquivos próprios de relevo, rios e uso do solo ou explore imediatamente a
            microbacia sintética de exemplo (dados fictícios).
          </p>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction('sample', onCreateFictionalSample)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)] disabled:opacity-60"
          >
            {busyAction === 'sample' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FlaskConical className="h-4 w-4" />
            )}
            Carregar Microbacia Exemplo (Dados Fictícios)
          </button>

          <button
            type="button"
            onClick={() => setShowNewForm((prev) => !prev)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
          >
            <FolderPlus className="h-4 w-4 text-[var(--water-primary)]" />
            Criar projeto e importar arquivos
          </button>

          {showNewForm && (
            <form onSubmit={handleCreateProjectSubmit} className="space-y-2.5 pt-1">
              <input
                type="text"
                required
                placeholder="Nome da microbacia"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--forest-primary)] focus:outline-none"
              />
              <textarea
                rows={2}
                placeholder="Descrição opcional"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--forest-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="w-full rounded-lg bg-[var(--water-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
              >
                {busyAction === 'create' ? 'Criando...' : 'Criar Projeto'}
              </button>
            </form>
          )}
        </section>
      ) : (
        <>
          <section className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
                  Etapa 1 • Área Carregada
                </span>
                <h2 className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                  {project.name}
                </h2>
              </div>
              {project.isFictionalSample && (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  Fictício
                </span>
              )}
            </div>

            {project.description && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {project.description}
              </p>
            )}

            {project.grid && (
              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div className="text-[10px] text-[var(--text-secondary)]">Grade</div>
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {project.grid.rows}×{project.grid.cols}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div className="text-[10px] text-[var(--text-secondary)]">Célula</div>
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {project.grid.cellSizeMeters} m
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div className="text-[10px] text-[var(--text-secondary)]">Área Total</div>
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {(
                      (project.grid.rows *
                        project.grid.cols *
                        project.grid.cellSizeMeters *
                        project.grid.cellSizeMeters) /
                      10000
                    ).toFixed(1)}{' '}
                    ha
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
              Arquivos da Bacia
            </h3>

            <input
              ref={reliefInputRef}
              type="file"
              accept=".asc,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runAction('relief', () => onImportRelief(file));
                e.target.value = '';
              }}
            />
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Mountain className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Relevo (MDT)
                  {reliefLayer && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                </div>
                <p className="truncate text-[10px] text-[var(--text-secondary)]">
                  {reliefLayer ? reliefLayer.sourceFilename : 'Aceita .asc ou .json'}
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => reliefInputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
              >
                {busyAction === 'relief' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <FileUp className="h-3 w-3" />
                )}
                Importar
              </button>
            </div>

            <input
              ref={riversInputRef}
              type="file"
              accept=".geojson,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runAction('rivers', () => onImportRivers(file));
                e.target.value = '';
              }}
            />
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Waves className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Rios (GeoJSON)
                  {riversLayer && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                </div>
                <p className="truncate text-[10px] text-[var(--text-secondary)]">
                  {riversLayer ? riversLayer.sourceFilename : 'Aceita .geojson'}
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => riversInputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
              >
                {busyAction === 'rivers' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <FileUp className="h-3 w-3" />
                )}
                Importar
              </button>
            </div>

            <input
              ref={landUseInputRef}
              type="file"
              accept=".geojson,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runAction('landuse', () => onImportLandUse(file));
                e.target.value = '';
              }}
            />
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Trees className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Uso do Solo
                  {landUseLayer && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                </div>
                <p className="truncate text-[10px] text-[var(--text-secondary)]">
                  {landUseLayer ? landUseLayer.sourceFilename : 'Importe o relevo primeiro'}
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction !== null || !project.grid}
                onClick={() => landUseInputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyAction === 'landuse' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <FileUp className="h-3 w-3" />
                )}
                Importar
              </button>
            </div>
          </section>

          {composition.length > 0 && (
            <section className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
                Cobertura do Solo (CN)
              </h3>
              <div className="space-y-1.5">
                {composition.map((item) => (
                  <div key={item.code} className="space-y-0.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate text-[var(--text-primary)]">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs border border-black/15"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.label}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-secondary)]">
                        {item.percent.toFixed(0)}% • CN {item.curveNumber}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${item.percent}%`, backgroundColor: item.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {isReadyForRain && (
            <button
              type="button"
              onClick={onNextStep}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--forest-hover)]"
            >
              Configurar Chuva
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
