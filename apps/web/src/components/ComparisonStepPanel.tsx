import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Columns2,
  Droplets,
  Gauge,
  Loader2,
  Maximize2,
  Trees,
  Waves,
} from 'lucide-react';
import type {
  ComparisonDelta,
  RestorationPlanDto,
  RunComparisonResponseDto,
  SimulationRunDto,
} from '@nascente/shared-types';

interface ComparisonStepPanelProps {
  baselineRuns: SimulationRunDto[];
  restoredRuns: SimulationRunDto[];
  restorationPlans: RestorationPlanDto[];
  selectedBaselineRunId: string | null;
  selectedRestoredRunId: string | null;
  comparisonData: RunComparisonResponseDto | null;
  loadingComparison: boolean;
  canRunAutoComparison: boolean;
  isSimulating: boolean;
  onSelectBaselineRun: (id: string) => void;
  onSelectRestoredRun: (id: string) => void;
  onRunAutoComparison: () => Promise<void>;
  onGoToRain: () => void;
  onGoToReforestation: () => void;
}

function formatNum(value: number, decimals = 2): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function ComparisonMetricCard({
  label,
  unit,
  delta,
  decimals = 2,
  icon: Icon,
}: {
  label: string;
  unit: string;
  delta: ComparisonDelta;
  decimals?: number;
  icon: typeof Droplets;
}) {
  const improved = delta.absoluteDelta < -1e-6;
  const increased = delta.absoluteDelta > 1e-6;
  const badgeClass = improved
    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    : increased
      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
      : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]';

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
          <Icon className="h-3.5 w-3.5 text-[var(--water-primary)]" />
          {label}
        </span>
        <span
          className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${badgeClass}`}
        >
          {improved && <ArrowDownRight className="h-3 w-3" />}
          {increased && <ArrowUpRight className="h-3 w-3" />}
          {delta.percentChange > 0 ? '+' : ''}
          {formatNum(delta.percentChange, 1)}%
        </span>
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2 font-mono">
        <div>
          <div className="text-[10px] uppercase text-[var(--text-secondary)]">Antes</div>
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            {formatNum(delta.baseline, decimals)} {unit}
          </div>
        </div>
        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
        <div className="text-right">
          <div className="text-[10px] uppercase text-[var(--forest-primary)]">Depois</div>
          <div className="text-sm font-bold text-[var(--text-primary)]">
            {formatNum(delta.restored, decimals)} {unit}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ComparisonStepPanel({
  baselineRuns,
  restoredRuns,
  restorationPlans,
  selectedBaselineRunId,
  selectedRestoredRunId,
  comparisonData,
  loadingComparison,
  canRunAutoComparison,
  isSimulating,
  onSelectBaselineRun,
  onSelectRestoredRun,
  onRunAutoComparison,
  onGoToRain,
  onGoToReforestation,
}: ComparisonStepPanelProps) {
  const planNameById = new Map(restorationPlans.map((p) => [p.id, p.name]));

  if (baselineRuns.length === 0 || restoredRuns.length === 0) {
    return (
      <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
          Etapa 4 • Comparação Antes × Depois
        </span>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Falta um cenário para comparar
        </h2>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Para ativar o divisor deslizante no mapa e os cartões comparativos, é preciso ter uma
          simulação <strong>base</strong> e uma simulação <strong>com reflorestamento</strong>{' '}
          neste projeto.
        </p>

        <div className="space-y-2 pt-1">
          {canRunAutoComparison && (
            <button
              type="button"
              disabled={isSimulating}
              onClick={() => void onRunAutoComparison()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)] disabled:opacity-55"
            >
              {isSimulating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Columns2 className="h-4 w-4" />
              )}
              {isSimulating
                ? 'Executando Antes e Depois...'
                : 'Executar Antes e Depois automaticamente'}
            </button>
          )}
          {baselineRuns.length === 0 && (
            <button
              type="button"
              onClick={onGoToRain}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--water-primary)] px-3 py-2 text-xs font-semibold text-white"
            >
              Executar cenário base (Chuva)
            </button>
          )}
          {restoredRuns.length === 0 && (
            <button
              type="button"
              onClick={onGoToReforestation}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              <Trees className="h-4 w-4 text-[var(--forest-primary)]" />
              Criar área de Reflorestamento
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
          <Columns2 className="h-4 w-4 text-[var(--water-primary)]" />
          Comparação Antes × Depois
        </div>

        <div className="space-y-2 text-xs">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
              Lado Esquerdo (Antes — Base)
            </label>
            <select
              value={selectedBaselineRunId ?? ''}
              onChange={(e) => onSelectBaselineRun(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              {baselineRuns.map((run, idx) => (
                <option key={run.id} value={run.id}>
                  Base #{baselineRuns.length - idx} — Pico{' '}
                  {run.summary?.maxDepthMeters.toFixed(2) ?? '0.00'} m
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[var(--forest-primary)]">
              Lado Direito (Depois — Reflorestado)
            </label>
            <select
              value={selectedRestoredRunId ?? ''}
              onChange={(e) => onSelectRestoredRun(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              {restoredRuns.map((run, idx) => (
                <option key={run.id} value={run.id}>
                  {planNameById.get(run.restorationPlanId ?? '') ??
                    `Restauração #${restoredRuns.length - idx}`}{' '}
                  — Pico {run.summary?.maxDepthMeters.toFixed(2) ?? '0.00'} m
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="text-[11px] text-[var(--text-secondary)]">
          Arraste o divisor vertical sobre o mapa e pressione <strong>Play</strong> na linha do
          tempo para comparar o avanço da água em sincronia.
        </p>
      </section>

      {loadingComparison && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-xs text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Calculando comparação...
        </div>
      )}

      {!loadingComparison && comparisonData && (
        <section className="space-y-2.5">
          <ComparisonMetricCard
            label="Área Alagada"
            unit="ha"
            delta={comparisonData.comparison.floodedAreaHectares}
            decimals={2}
            icon={Maximize2}
          />
          <ComparisonMetricCard
            label="Profundidade Máxima"
            unit="m"
            delta={comparisonData.comparison.maxDepthMeters}
            decimals={2}
            icon={Droplets}
          />
          <ComparisonMetricCard
            label="Profundidade Média Alagada"
            unit="m"
            delta={comparisonData.comparison.meanFloodedDepthMeters}
            decimals={2}
            icon={Droplets}
          />
          <ComparisonMetricCard
            label="Volume Escoado Total"
            unit="m³"
            delta={comparisonData.comparison.totalRunoffVolumeM3}
            decimals={0}
            icon={Waves}
          />
          <ComparisonMetricCard
            label="Volume Saído no Exutório"
            unit="m³"
            delta={comparisonData.comparison.totalOutflowVolumeM3}
            decimals={0}
            icon={Waves}
          />
          <ComparisonMetricCard
            label="Pico de Vazão"
            unit="m³/s"
            delta={comparisonData.comparison.peakOutflowM3PerSec}
            decimals={2}
            icon={Gauge}
          />

          <div className="rounded-xl border border-emerald-600/25 bg-emerald-500/8 p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <strong className="text-[var(--forest-primary)]">Leitura hidrológica:</strong> a
            restauração florestal reduz o <em>Curve Number</em> (elevando a infiltração) e aumenta a
            rugosidade superficial, reduzindo o volume escoado e amortecendo o pico de vazão.
          </div>
        </section>
      )}
    </div>
  );
}
