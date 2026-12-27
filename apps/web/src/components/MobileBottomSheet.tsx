import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { WorkflowStep } from '@nascente/shared-types';

interface MobileBottomSheetProps {
  open: boolean;
  onToggleOpen: () => void;
  activeStep: WorkflowStep;
  steps: Array<{
    id: WorkflowStep;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
  onSelectStep: (step: WorkflowStep) => void;
  children: ReactNode;
}

export function MobileBottomSheet({
  open,
  onToggleOpen,
  activeStep,
  steps,
  onSelectStep,
  children,
}: MobileBottomSheetProps) {
  return (
    <div className="fixed inset-x-0 bottom-16 z-30 flex flex-col rounded-t-2xl border-t border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_-10px_30px_rgba(0,0,0,0.18)] lg:hidden">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
      >
        <span className="flex items-center gap-2">
          <span className="h-1 w-8 rounded-full bg-[var(--border-subtle)]" />
          Controles e Resultados
        </span>
        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
      </button>

      <div className="grid grid-cols-4 gap-1 border-y border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5">
        {steps.map((step) => {
          const Icon = step.icon;
          const active = step.id === activeStep;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => {
                onSelectStep(step.id);
                if (!open) onToggleOpen();
              }}
              className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition ${
                active
                  ? 'bg-[var(--forest-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{step.label}</span>
            </button>
          );
        })}
      </div>

      {open && (
        <div className="max-h-[55vh] space-y-4 overflow-y-auto p-4">
          {children}
        </div>
      )}
    </div>
  );
}
