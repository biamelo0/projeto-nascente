import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  Gauge,
  Info,
  Loader2,
  Maximize2,
  RefreshCw,
  Trees,
  Waves,
} from 'lucide-react';
import type { SimulationRunDetailDto } from '@nascente/shared-types';

interface ResultsCardsProps {
  run: SimulationRunDetailDto | null;
  isSubmitting: boolean;
  onRetry: () => void;
  onOpenModelInfo: () => void;
  onGoToReforestation: () => void;
}

function formatNumber(value: number, decimals = 2): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function ResultsCards({
  run,
  isSubmitting,
  onRetry,
  onOpenModelInfo,
  onGoToReforestation,
}: ResultsCardsProps) {
  if (isSubmitting || (run && (run.status === 'queued' || run.status === 'running'))) {
    const progress = run?.progressPercent ?? 5;
    const statusLabel =
      run?.status === 'running'
        ? 'Calculando infiltração SCS-CN e escoamento 2D...'
        : 'Aguardando processamento na fila BullMQ...';

    return (
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--water-primary)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Simulação em andamento ({progress}%)
        </div>
        <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{statusLabel}</p>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
          <div
            className="h-full rounded-full bg-[var(--water-primary)] transition-all duration-300"
            style={{ width: `${Math.max(6, progress)}%` }}
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="h-14 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
          <div className="h-14 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
        </div>
      </section>
    );
  }

  if (run && run.status === 'failed') {
    return (
      <section className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-950 dark:text-red-100">
        <div className="flex items-center gap-2 font-semibold">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          Falha na execução da simulação
        </div>
        <p className="mt-1.5 leading-relaxed opacity-90">
          {run.errorMessage ?? 'Ocorreu um erro inesperado durante o cálculo hidrológico.'}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Tentar novamente
        </button>
      </section>
    );
  }

  if (!run || !run.summary || !run.massBalance) {
    return null;
  }

  const { summary, massBalance } = run;

  return (
    <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
          Resultados da Simulação
        </h3>
        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
          {run.restorationPlanId ? 'Com Reflorestamento' : 'Cenário Base'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <Maximize2 className="h-3.5 w-3.5 text-[var(--water-primary)]" />
            Área Alagada
          </div>
          <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)]">
            {formatNumber(summary.floodedAreaHectares, 2)} ha
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            {formatNumber(summary.floodedAreaM2, 0)} m² (≥ {(summary.floodDepthThresholdMeters * 100).toFixed(0)} cm)
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <Droplets className="h-3.5 w-3.5 text-[var(--water-primary)]" />
            Profundidade Máx.
          </div>
          <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)]">
            {formatNumber(summary.maxDepthMeters, 2)} m
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            Média alagada: {formatNumber(summary.meanFloodedDepthMeters, 2)} m
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <Waves className="h-3.5 w-3.5 text-[var(--water-primary)]" />
            Volume Escoado
          </div>
          <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)]">
            {formatNumber(summary.totalRunoffVolumeM3, 0)} m³
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            Saída exutório: {formatNumber(summary.totalOutflowVolumeM3, 0)} m³
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <Gauge className="h-3.5 w-3.5 text-[var(--water-primary)]" />
            Pico de Vazão
          </div>
          <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)]">
            {formatNumber(summary.peakOutflowM3PerSec, 2)} m³/s
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            Aos {formatNumber(summary.timeToPeakMinutes, 0)} min
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-emerald-600/25 bg-emerald-500/8 p-3 text-[11px]">
        <div className="flex items-center justify-between font-semibold text-emerald-800 dark:text-emerald-300">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Conservação de Volume
          </span>
          <span>{massBalance.isConserved ? 'OK (100%)' : 'Atenção'}</span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] text-[var(--text-secondary)]">
          <span>Chuva: {formatNumber(massBalance.rainfallVolumeM3, 0)} m³</span>
          <span>Solo/Subt.: {formatNumber(massBalance.infiltratedVolumeM3, 0)} m³</span>
          <span>Na grade: {formatNumber(massBalance.storedOnGridVolumeM3, 0)} m³</span>
          <span>Exutório: {formatNumber(massBalance.outflowVolumeM3, 0)} m³</span>
          {Boolean(massBalance.drainageCapturedVolumeM3) && (
            <span>Drenagem: {formatNumber(massBalance.drainageCapturedVolumeM3 ?? 0, 0)} m³</span>
          )}
          {Boolean(massBalance.evapotranspiredVolumeM3) && (
            <span>Evapotransp.: {formatNumber(massBalance.evapotranspiredVolumeM3 ?? 0, 0)} m³</span>
          )}
          {Boolean(massBalance.subsurfaceBaseflowVolumeM3) && (
            <span>Baseflow: {formatNumber(massBalance.subsurfaceBaseflowVolumeM3 ?? 0, 0)} m³</span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={onGoToReforestation}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[var(--forest-hover)]"
        >
          <Trees className="h-4 w-4" />
          Escolher áreas para reflorestar
        </button>
        <button
          type="button"
          onClick={onOpenModelInfo}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
        >
          <Info className="h-3.5 w-3.5" />
          Ver premissas e limitações do modelo
        </button>
      </div>
    </section>
  );
}
