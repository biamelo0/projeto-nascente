import { X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { EDUCATIONAL_DISCLAIMER, type EngineMetadata } from '@nascente/shared-types';

interface ModelInfoModalProps {
  open: boolean;
  onClose: () => void;
  engine?: EngineMetadata;
}

const FALLBACK_ASSUMPTIONS = [
  'Infiltração estimada pelo método SCS-CN (Curve Number) em condição média de umidade (AMC II).',
  'Escoamento superficial simplificado em grade regular 2D guiado pelo gradiente da superfície livre e rugosidade de Manning.',
  'Reflorestamento reduz o Curve Number (mais infiltração) e aumenta a rugosidade superficial (menor velocidade).',
  'Conservação de volume de água verificada em testes automatizados.',
];

const FALLBACK_LIMITATIONS = [
  'Protótipo educativo NÃO calibrado com medições reais de campo.',
  'NÃO deve ser utilizado para alertas, defesa civil ou decisões de emergência.',
  'Não resolve equações completas de águas rasas 2D (Saint-Venant) — motor separado para futura troca por HEC-RAS 2D.',
  'Dados de exemplo fornecidos na plataforma são explicitamente FICTÍCIOS.',
];

export function ModelInfoModal({ open, onClose, engine }: ModelInfoModalProps) {
  if (!open) return null;

  const assumptions = engine?.assumptions ?? FALLBACK_ASSUMPTIONS;
  const limitations = engine?.limitations ?? FALLBACK_LIMITATIONS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="model-info-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="model-info-title" className="text-lg font-bold text-[var(--text-primary)]">
              Sobre o Modelo Hidrológico — Premissas e Limitações
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Motor ativo: {engine?.name ?? 'SCS-CN + Escoamento Celular 2D Simplificado'} (
              {engine?.id ?? 'scs-cn-grid-v1'})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            aria-label="Fechar janela"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-950 dark:text-amber-100">
          <div className="mb-1.5 flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            Aviso Educativo Importante
          </div>
          <p>{EDUCATIONAL_DISCLAIMER.fullNotice}</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--forest-primary)]">
              <CheckCircle2 className="h-4 w-4" />
              Premissas do Modelo
            </h3>
            <ul className="space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {assumptions.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--forest-primary)]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              <Info className="h-4 w-4" />
              Limitações Conhecidas
            </h3>
            <ul className="space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {limitations.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600 dark:bg-amber-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
          <p className="text-[11px] text-[var(--text-secondary)]">
            Arquitetura desacoplada preparada para futura integração com HEC-RAS 2D.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--forest-primary)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--forest-hover)]"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}
