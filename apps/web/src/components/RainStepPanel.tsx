import { useState } from 'react';
import {
  AlertCircle,
  CloudRain,
  Loader2,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  RainfallDistribution,
  RainfallScenarioDto,
} from '@nascente/shared-types';

interface RainStepPanelProps {
  scenarios: RainfallScenarioDto[];
  selectedScenarioId: string | null;
  canSimulate: boolean;
  isSimulating: boolean;
  onSelectScenario: (id: string) => void;
  onCreateScenario: (payload: {
    name?: string;
    totalMillimeters: number;
    durationHours: number;
    distribution: RainfallDistribution;
  }) => Promise<void>;
  onDeleteScenario: (id: string) => Promise<void>;
  onRunSimulation: () => Promise<void>;
}

const PRESETS: Array<{
  label: string;
  mm: number;
  hours: number;
  distribution: RainfallDistribution;
}> = [
  { label: 'Moderada (45 mm / 2h)', mm: 45, hours: 2, distribution: 'uniform' },
  { label: 'Intensa (95 mm / 2h)', mm: 95, hours: 2, distribution: 'scs_peak' },
  { label: 'Extrema (140 mm / 3h)', mm: 140, hours: 3, distribution: 'scs_peak' },
];

function HyetographPreview({
  distribution,
  totalMm,
  durationHours,
}: {
  distribution: RainfallDistribution;
  totalMm: number;
  durationHours: number;
}) {
  const barCount = 12;
  const rawWeights = Array.from({ length: barCount }, (_, i) => {
    const t = (i + 0.5) / barCount;
    if (distribution === 'uniform') return 1;
    return 0.12 + Math.exp(-0.5 * Math.pow((t - 0.42) / 0.22, 2));
  });
  const maxW = Math.max(...rawWeights);
  const meanRate = totalMm / Math.max(0.1, durationHours);

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
        <span>Perfil temporal (hietograma)</span>
        <span className="font-mono font-semibold text-[var(--water-primary)]">
          Média: {meanRate.toFixed(1)} mm/h
        </span>
      </div>
      <svg viewBox="0 0 120 36" className="h-9 w-full" aria-hidden="true">
        {rawWeights.map((w, idx) => {
          const height = Math.max(4, (w / maxW) * 32);
          return (
            <rect
              key={idx}
              x={idx * 10 + 1}
              y={35 - height}
              width={8}
              height={height}
              rx={1.5}
              className="fill-[#0e7490] opacity-85 dark:fill-[#38bdf8]"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function RainStepPanel({
  scenarios,
  selectedScenarioId,
  canSimulate,
  isSimulating,
  onSelectScenario,
  onCreateScenario,
  onDeleteScenario,
  onRunSimulation,
}: RainStepPanelProps) {
  const [totalMm, setTotalMm] = useState(95);
  const [durationHours, setDurationHours] = useState(2);
  const [distribution, setDistribution] = useState<RainfallDistribution>('scs_peak');
  const [customName, setCustomName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await onCreateScenario({
        name: customName.trim() || undefined,
        totalMillimeters: totalMm,
        durationHours,
        distribution,
      });
      setCustomName('');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Erro ao salvar cenário de chuva.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
          Etapa 2 • Cenário de Chuva
        </span>

        {scenarios.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-[var(--text-primary)]">
              Cenários salvos
            </p>
            {scenarios.map((scenario) => {
              const selected = scenario.id === selectedScenarioId;
              return (
                <div
                  key={scenario.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs transition ${
                    selected
                      ? 'border-[var(--water-primary)] bg-[var(--water-soft)]/50'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:bg-[var(--bg-muted)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectScenario(scenario.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate font-semibold text-[var(--text-primary)]">
                      {scenario.name}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                      {scenario.totalMillimeters} mm • {scenario.durationHours}h •{' '}
                      {scenario.distribution === 'uniform' ? 'Uniforme' : 'Pico central'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteScenario(scenario.id)}
                    className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-red-500/15 hover:text-red-600"
                    aria-label={`Excluir cenário ${scenario.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          disabled={!canSimulate || !selectedScenarioId || isSimulating}
          onClick={() => void onRunSimulation()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSimulating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
          {isSimulating ? 'Simulando...' : 'Simular Cenário Selecionado'}
        </button>
      </section>

      <form
        onSubmit={handleSaveScenario}
        className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
          <CloudRain className="h-4 w-4 text-[var(--water-primary)]" />
          Novo Cenário de Chuva
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setTotalMm(preset.mm);
                setDurationHours(preset.hours);
                setDistribution(preset.distribution);
              }}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--water-primary)] hover:text-[var(--text-primary)]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="rain-mm" className="font-medium text-[var(--text-primary)]">
              Volume total
            </label>
            <span className="font-mono font-bold text-[var(--water-primary)]">{totalMm} mm</span>
          </div>
          <input
            id="rain-mm"
            type="range"
            min={10}
            max={250}
            step={5}
            value={totalMm}
            onChange={(e) => setTotalMm(Number(e.target.value))}
            className="w-full accent-[#0e7490]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="rain-hours" className="font-medium text-[var(--text-primary)]">
              Duração do evento
            </label>
            <span className="font-mono font-bold text-[var(--water-primary)]">
              {durationHours} h
            </span>
          </div>
          <input
            id="rain-hours"
            type="range"
            min={0.5}
            max={12}
            step={0.5}
            value={durationHours}
            onChange={(e) => setDurationHours(Number(e.target.value))}
            className="w-full accent-[#0e7490]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setDistribution('scs_peak')}
            className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              distribution === 'scs_peak'
                ? 'border-[var(--water-primary)] bg-[var(--water-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
            }`}
          >
            Pico Central
          </button>
          <button
            type="button"
            onClick={() => setDistribution('uniform')}
            className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              distribution === 'uniform'
                ? 'border-[var(--water-primary)] bg-[var(--water-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
            }`}
          >
            Uniforme
          </button>
        </div>

        <HyetographPreview
          distribution={distribution}
          totalMm={totalMm}
          durationHours={durationHours}
        />

        <input
          type="text"
          placeholder="Nome opcional do cenário"
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--water-primary)] focus:outline-none"
        />

        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] disabled:opacity-55"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Salvar Cenário de Chuva
        </button>
      </form>
    </div>
  );
}
