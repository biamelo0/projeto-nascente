import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  PenTool,
  Play,
  Sparkles,
  Trash2,
  Trees,
  Undo2,
  X,
} from 'lucide-react';
import {
  LAND_USE_CATALOG,
  type GridMetadata,
  type LandUseCode,
  type RestorationPlanDto,
} from '@nascente/shared-types';

interface ReforestationStepPanelProps {
  grid: GridMetadata | null;
  isFictionalSample: boolean;
  plans: RestorationPlanDto[];
  selectedPlanId: string | null;
  isDrawing: boolean;
  draftPoints: Array<[number, number]>;
  canSimulateRestored: boolean;
  isSimulating: boolean;
  onStartDrawing: () => void;
  onCancelDrawing: () => void;
  onUndoPoint: () => void;
  onClearDraft: () => void;
  onSelectPlan: (planId: string) => void;
  onCreatePlan: (payload: {
    name?: string;
    targetLandUse: LandUseCode;
    targetCurveNumber: number;
    targetManningN: number;
    areaGeoJson: unknown;
  }) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onSimulateWithPlan: (planId: string) => Promise<void>;
}

const RESTORATION_OPTIONS: LandUseCode[] = [
  'riparian_restoration',
  'native_forest',
  'agroforestry',
];

function buildSuggestedRiparianPolygon(grid: GridMetadata) {
  const [minLng, minLat, maxLng, maxLat] = grid.bbox;
  const dLng = maxLng - minLng;
  const dLat = maxLat - minLat;
  const west = minLng + dLng * 0.2;
  const east = minLng + dLng * 0.75;
  const south = minLat + dLat * 0.3;
  const north = minLat + dLat * 0.8;

  return {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  };
}

export function ReforestationStepPanel({
  grid,
  isFictionalSample,
  plans,
  selectedPlanId,
  isDrawing,
  draftPoints,
  canSimulateRestored,
  isSimulating,
  onStartDrawing,
  onCancelDrawing,
  onUndoPoint,
  onClearDraft,
  onSelectPlan,
  onCreatePlan,
  onDeletePlan,
  onSimulateWithPlan,
}: ReforestationStepPanelProps) {
  const [targetLandUse, setTargetLandUse] = useState<LandUseCode>('riparian_restoration');
  const [targetCn, setTargetCn] = useState(LAND_USE_CATALOG.riparian_restoration.curveNumber);
  const [targetManningN, setTargetManningN] = useState(
    LAND_USE_CATALOG.riparian_restoration.manningN,
  );
  const [planName, setPlanName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLandUseChange = (code: LandUseCode) => {
    setTargetLandUse(code);
    const spec = LAND_USE_CATALOG[code];
    setTargetCn(spec.curveNumber);
    setTargetManningN(spec.manningN);
  };

  const handleSaveDrawnPolygon = async () => {
    if (draftPoints.length < 3) {
      setErrorMsg('Clique em pelo menos 3 pontos no mapa para formar uma área.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const closedRing = [...draftPoints, draftPoints[0]];
      await onCreatePlan({
        name: planName.trim() || undefined,
        targetLandUse,
        targetCurveNumber: targetCn,
        targetManningN,
        areaGeoJson: {
          type: 'Polygon',
          coordinates: [closedRing],
        },
      });
      setPlanName('');
      onCancelDrawing();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Erro ao salvar área.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSuggestedRiparian = async () => {
    if (!grid) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onCreatePlan({
        name: 'Corredor de Mata Ciliar (Sugestão Fictícia)',
        targetLandUse,
        targetCurveNumber: targetCn,
        targetManningN,
        areaGeoJson: buildSuggestedRiparianPolygon(grid),
      });
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Erro ao criar área sugerida.');
    } finally {
      setSaving(false);
    }
  };

  if (!grid) {
    return (
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-secondary)]">
        Carregue primeiro uma bacia hidrográfica na etapa <strong>Área</strong> para selecionar
        zonas de reflorestamento.
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--forest-primary)]">
            Etapa 3 • Reflorestamento e Restauração
          </span>
          <h2 className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
            Definir área para recuperar
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Desenhe um polígono sobre a bacia para alterar o Curve Number (mais infiltração) e a
            rugosidade do solo (escoamento mais lento).
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-[var(--text-primary)]">
            Tipo de cobertura restaurada
          </label>
          <div className="space-y-1.5">
            {RESTORATION_OPTIONS.map((code) => {
              const spec = LAND_USE_CATALOG[code];
              const active = targetLandUse === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLandUseChange(code)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? 'border-[var(--forest-primary)] bg-emerald-500/10'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:bg-[var(--bg-muted)]'
                  }`}
                >
                  <span className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                    <span
                      className="h-3 w-3 shrink-0 rounded-xs"
                      style={{ backgroundColor: spec.color }}
                    />
                    {spec.label}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    CN {spec.curveNumber} • n {spec.manningN.toFixed(2)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">CN alvo</span>
              <span className="font-mono font-bold text-[var(--forest-primary)]">{targetCn}</span>
            </div>
            <input
              type="range"
              min={45}
              max={75}
              step={1}
              value={targetCn}
              onChange={(e) => setTargetCn(Number(e.target.value))}
              className="mt-1 w-full accent-[#1b5e3c]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">Manning n</span>
              <span className="font-mono font-bold text-[var(--forest-primary)]">
                {targetManningN.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.16}
              step={0.01}
              value={targetManningN}
              onChange={(e) => setTargetManningN(Number(e.target.value))}
              className="mt-1 w-full accent-[#1b5e3c]"
            />
          </div>
        </div>

        <input
          type="text"
          placeholder="Nome opcional do plano (ex: Mata ciliar norte)"
          value={planName}
          onChange={(e) => setPlanName(e.target.value)}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--forest-primary)] focus:outline-none"
        />

        {!isDrawing ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={onStartDrawing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)]"
            >
              <PenTool className="h-3.5 w-3.5" />
              Desenhar área no mapa
            </button>

            {isFictionalSample && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleCreateSuggestedRiparian()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] disabled:opacity-55"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[var(--forest-primary)]" />
                )}
                Aplicar faixa de restauração sugerida
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-emerald-600/40 bg-emerald-500/10 p-3">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              <span>Modo desenho ativo</span>
              <span className="font-mono">{draftPoints.length} pontos</span>
            </div>
            <p className="text-[11px] text-emerald-900/85 dark:text-emerald-100/85">
              Clique diretamente no mapa para marcar os vértices do polígono de reflorestamento
              (mínimo 3 pontos).
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={draftPoints.length === 0}
                onClick={onUndoPoint}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] disabled:opacity-45"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Desfazer
              </button>
              <button
                type="button"
                disabled={draftPoints.length === 0}
                onClick={onClearDraft}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] disabled:opacity-45"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={onCancelDrawing}
                className="inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 text-[var(--text-secondary)] hover:text-red-600"
                aria-label="Cancelar desenho"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              disabled={draftPoints.length < 3 || saving}
              onClick={() => void handleSaveDrawnPolygon()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--forest-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[var(--forest-hover)] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Salvar área de reflorestamento
            </button>
          </div>
        )}
      </section>

      <section className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
            <Trees className="h-4 w-4 text-[var(--forest-primary)]" />
            Planos Salvos ({plans.length})
          </h3>
        </div>

        {plans.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Nenhuma área de reflorestamento criada ainda.
          </p>
        ) : (
          <div className="space-y-2">
            {plans.map((plan) => {
              const selected = plan.id === selectedPlanId;
              const spec = LAND_USE_CATALOG[plan.targetLandUse];
              return (
                <div
                  key={plan.id}
                  className={`rounded-lg border p-2.5 text-xs transition ${
                    selected
                      ? 'border-[var(--forest-primary)] bg-emerald-500/10'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectPlan(plan.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-semibold text-[var(--text-primary)]">
                        {plan.name}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                        {spec?.label ?? plan.targetLandUse} •{' '}
                        <strong>{plan.areaHectares.toFixed(2)} ha</strong> ({plan.affectedCellCount}{' '}
                        células)
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--forest-primary)]">
                        CN {plan.targetCurveNumber} • Manning {plan.targetManningN.toFixed(2)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeletePlan(plan.id)}
                      className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-red-500/15 hover:text-red-600"
                      aria-label={`Remover plano ${plan.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {selectedPlanId && (
              <button
                type="button"
                disabled={!canSimulateRestored || isSimulating}
                onClick={() => void onSimulateWithPlan(selectedPlanId)}
                className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--water-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSimulating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                {isSimulating ? 'Simulando cenário reflorestado...' : 'Simular com Reflorestamento e Comparar'}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
