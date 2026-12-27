import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Columns2,
  Database,
  Info,
  Map as MapIcon,
  Moon,
  Play,
  RefreshCw,
  Server,
  Sun,
  Trees,
} from 'lucide-react';
import {
  EDUCATIONAL_DISCLAIMER,
  PROJECT_BRAND,
  type HealthCheckResponse,
  type WorkflowStep,
} from '@nascente/shared-types';
import { NascenteLogo } from './components/NascenteLogo';
import { MapCanvas, type LayerVisibility } from './components/MapCanvas';
import { ModelInfoModal } from './components/ModelInfoModal';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api';

const WORKFLOW_STEPS: Array<{
  id: WorkflowStep;
  label: string;
  shortDesc: string;
  icon: typeof MapIcon;
}> = [
  { id: 'area', label: 'Área', shortDesc: 'Relevo, rios e uso do solo', icon: MapIcon },
  { id: 'rain', label: 'Chuva', shortDesc: 'Volume e duração', icon: CloudRain },
  { id: 'reforestation', label: 'Reflorestamento', shortDesc: 'Selecionar áreas', icon: Trees },
  { id: 'comparison', label: 'Comparação', shortDesc: 'Antes e depois', icon: Columns2 },
];

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('nascente-theme') === 'dark';
  });
  const [activeStep, setActiveStep] = useState<WorkflowStep>('area');
  const [layers, setLayers] = useState<LayerVisibility>({
    relief: true,
    rivers: true,
    landUse: true,
    flood: true,
  });
  const [modelModalOpen, setModelModalOpen] = useState(false);

  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('nascente-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('nascente-theme', 'light');
    }
  }, [darkMode]);

  const fetchHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/health`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as HealthCheckResponse;
      setHealth(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido';
      setHealthError(`Não foi possível conectar à API (${message}).`);
      setHealth(null);
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  const handleToggleLayer = (layer: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-primary)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/12 px-4 py-1.5 text-[11px] text-amber-950 dark:text-amber-100">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{EDUCATIONAL_DISCLAIMER.shortNotice}</span>
        </div>
        <button
          type="button"
          onClick={() => setModelModalOpen(true)}
          className="inline-flex items-center gap-1 font-semibold underline decoration-amber-600/60 underline-offset-2 hover:text-amber-700 dark:hover:text-amber-300"
        >
          <Info className="h-3.5 w-3.5" />
          Premissas e limitações
        </button>
      </div>

      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4">
        <div className="flex items-center gap-3">
          <NascenteLogo className="h-9 w-9" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                {PROJECT_BRAND.name}
              </h1>
              <span className="hidden rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--forest-primary)] sm:inline-block">
                Protótipo Educativo
              </span>
            </div>
            <p className="hidden text-[11px] text-[var(--text-secondary)] sm:block">
              {PROJECT_BRAND.slogan}
            </p>
          </div>
        </div>

        <div className="hidden items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs md:flex">
          <span className="text-[var(--text-secondary)]">Projeto:</span>
          <span className="font-semibold text-[var(--text-primary)]">
            Nenhuma bacia carregada
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
            title={darkMode ? 'Modo claro' : 'Modo escuro'}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            disabled
            title="Carregue uma bacia hidrográfica para habilitar a simulação"
            className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg bg-[var(--forest-primary)] px-4 py-2 text-xs font-semibold text-white opacity-60"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Simular
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside
          aria-label="Etapas do fluxo"
          className="hidden w-52 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 md:flex"
        >
          <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Fluxo
          </p>
          <nav className="space-y-1.5">
            {WORKFLOW_STEPS.map((step, index) => {
              const Icon = step.icon;
              const isActive = activeStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveStep(step.id)}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                    isActive
                      ? 'bg-[var(--forest-primary)] text-white shadow-sm'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                  }`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold">
                      {index + 1}. {step.label}
                    </div>
                    <div
                      className={`text-[11px] ${
                        isActive ? 'text-emerald-100' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {step.shortDesc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          <div className="mt-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[11px] text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">Motor Desacoplado</p>
            <p className="mt-1">
              Arquitetura preparada para evoluir de SCS-CN em grade para HEC-RAS 2D.
            </p>
          </div>
        </aside>

        <main className="relative min-w-0 flex-1">
          <MapCanvas
            darkMode={darkMode}
            layers={layers}
            onToggleLayer={handleToggleLayer}
          />
        </main>

        <aside className="hidden w-80 shrink-0 flex-col gap-4 overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 lg:flex">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
              Etapa Atual: {WORKFLOW_STEPS.find((s) => s.id === activeStep)?.label}
            </span>
            <h2 className="mt-1 text-sm font-bold text-[var(--text-primary)]">
              Nenhuma bacia carregada
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Importe os arquivos de relevo, hidrografia e uso do solo ou carregue uma microbacia
              de exemplo fictícia para configurar a chuva e executar a simulação.
            </p>
          </div>

          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                <Server className="h-3.5 w-3.5 text-[var(--forest-primary)]" />
                Status dos Serviços
              </h3>
              <button
                type="button"
                onClick={() => void fetchHealth()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
              >
                <RefreshCw className={`h-3 w-3 ${healthLoading ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
            </div>

            {healthLoading && (
              <div className="space-y-2">
                <div className="h-8 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
                <div className="h-8 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
              </div>
            )}

            {!healthLoading && healthError && (
              <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
                <p className="font-semibold">API indisponível</p>
                <p className="mt-1 text-[11px]">{healthError}</p>
                <p className="mt-2 font-mono text-[10px] opacity-80">npm run dev:api</p>
              </div>
            )}

            {!healthLoading && health && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-[var(--bg-card)] px-3 py-2">
                  <span className="flex items-center gap-2 font-medium">
                    <Database className="h-3.5 w-3.5 text-[var(--water-primary)]" />
                    PostgreSQL + PostGIS
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      health.dependencies.postgres.status === 'up'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {health.dependencies.postgres.status === 'up' ? 'Online' : 'Offline'}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-[var(--bg-card)] px-3 py-2">
                  <span className="font-medium">Redis (BullMQ)</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      health.dependencies.redis.status === 'up'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {health.dependencies.redis.status === 'up' ? 'Online' : 'Offline'}
                  </span>
                </div>

                {health.dependencies.postgres.postgisVersion && (
                  <p className="truncate px-1 text-[10px] text-[var(--text-secondary)]">
                    PostGIS: {health.dependencies.postgres.postgisVersion}
                  </p>
                )}

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-[11px]">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Motor: {health.simulationEngine.id}
                  </p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    Calibrado: {health.simulationEngine.isCalibrated ? 'Sim' : 'Não (Educativo)'}
                  </p>
                </div>
              </div>
            )}
          </section>
        </aside>
      </div>

      <footer className="flex h-12 shrink-0 items-center justify-between gap-4 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled
            className="inline-flex h-7 w-7 cursor-not-allowed items-center justify-center rounded-full bg-[var(--bg-muted)] opacity-60"
            aria-label="Reproduzir linha do tempo"
          >
            <Play className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono text-[11px]">00:00 / 00:00</span>
        </div>

        <div className="h-1.5 flex-1 rounded-full bg-[var(--bg-muted)]" />

        <span className="hidden text-[11px] sm:inline">
          Execute uma simulação para reproduzir o avanço da água
        </span>
      </footer>

      <ModelInfoModal
        open={modelModalOpen}
        onClose={() => setModelModalOpen(false)}
        engine={health?.simulationEngine}
      />
    </div>
  );
}
