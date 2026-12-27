import { DEPTH_LEGEND_BANDS, type DepthLegendBand } from '@nascente/shared-types';

function PatternSwatch({ band }: { band: DepthLegendBand }) {
  const patternId = `depth-pattern-${band.id}`;
  return (
    <svg
      width="26"
      height="16"
      viewBox="0 0 26 16"
      className="shrink-0 rounded border border-slate-900/20 dark:border-white/25"
      aria-hidden="true"
    >
      <defs>
        {band.patternType === 'dots' && (
          <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.2" fill="#0c4a6e" fillOpacity="0.55" />
          </pattern>
        )}
        {band.patternType === 'diagonal' && (
          <pattern
            id={patternId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" strokeWidth="1.6" strokeOpacity="0.65" />
          </pattern>
        )}
        {band.patternType === 'crosshatch' && (
          <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
            <path
              d="M0 0L6 6M6 0L0 6"
              stroke="#e0f2fe"
              strokeWidth="1.1"
              strokeOpacity="0.7"
            />
          </pattern>
        )}
        {band.patternType === 'solid-dense' && (
          <pattern id={patternId} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="2" height="2" fill="#93c5fd" fillOpacity="0.45" />
          </pattern>
        )}
      </defs>
      <rect width="26" height="16" fill={band.color} />
      <rect width="26" height="16" fill={`url(#${patternId})`} />
    </svg>
  );
}

export function DepthLegend() {
  return (
    <section
      aria-label="Legenda de profundidade do alagamento"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 p-3 shadow-md backdrop-blur-sm"
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
          Profundidade da Água
        </h2>
        <span className="text-[10px] font-medium text-[var(--text-secondary)]">
          Cor + Padrão
        </span>
      </div>
      <ul className="space-y-1.5">
        {DEPTH_LEGEND_BANDS.map((band) => (
          <li key={band.id} className="flex items-center gap-2 text-xs">
            <PatternSwatch band={band} />
            <span className="min-w-[82px] font-mono text-[11px] font-semibold text-[var(--text-primary)]">
              {band.rangeLabel}
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">
              {band.severityLabel}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
