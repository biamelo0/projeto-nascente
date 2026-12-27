import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { SimulationFrameDto } from '@nascente/shared-types';

interface TimelineBarProps {
  frames: SimulationFrameDto[];
  playhead: number;
  isPlaying: boolean;
  speed: number;
  onTogglePlay: () => void;
  onSeek: (playhead: number) => void;
  onChangeSpeed: (speed: number) => void;
}

function formatMinutes(totalMinutes: number): string {
  const mins = Math.floor(totalMinutes);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${String(hours).padStart(2, '0')}:${String(remMins).padStart(2, '0')}`;
}

export function TimelineBar({
  frames,
  playhead,
  isPlaying,
  speed,
  onTogglePlay,
  onSeek,
  onChangeSpeed,
}: TimelineBarProps) {
  const hasFrames = frames.length > 0;
  const maxPlayhead = Math.max(0, frames.length - 1);
  const clamped = Math.max(0, Math.min(maxPlayhead, playhead));
  const idxA = Math.floor(clamped);
  const idxB = Math.min(maxPlayhead, idxA + 1);
  const frac = clamped - idxA;

  const frameA = hasFrames ? frames[idxA] : null;
  const frameB = hasFrames ? frames[idxB] : null;
  const lastFrame = hasFrames ? frames[frames.length - 1] : null;

  const elapsedMinutes =
    frameA && frameB
      ? frameA.elapsedMinutes + (frameB.elapsedMinutes - frameA.elapsedMinutes) * frac
      : 0;
  const rainfallRate =
    frameA && frameB
      ? frameA.rainfallRateMmPerHour +
        (frameB.rainfallRateMmPerHour - frameA.rainfallRateMmPerHour) * frac
      : 0;
  const maxDepth =
    frameA && frameB
      ? frameA.maxDepthMeters + (frameB.maxDepthMeters - frameA.maxDepthMeters) * frac
      : 0;
  const floodedHa =
    frameA && frameB
      ? (frameA.floodedAreaM2 + (frameB.floodedAreaM2 - frameA.floodedAreaM2) * frac) / 10000
      : 0;

  const peakAcrossAll = hasFrames
    ? Math.max(0.05, ...frames.map((f) => f.maxDepthMeters))
    : 1;

  const sparklinePath = hasFrames
    ? frames
        .map((f, i) => {
          const x = frames.length > 1 ? (i / (frames.length - 1)) * 100 : 0;
          const y = 18 - (f.maxDepthMeters / peakAcrossAll) * 15;
          return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
        })
        .join(' ')
    : '';

  const sparklineFill = hasFrames ? `${sparklinePath} L 100 18 L 0 18 Z` : '';

  return (
    <footer className="flex h-16 shrink-0 items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs text-[var(--text-secondary)] sm:px-4">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!hasFrames}
          onClick={() => onSeek(0)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45"
          aria-label="Voltar ao início"
          title="Voltar ao início"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={!hasFrames || idxA <= 0}
          onClick={() => onSeek(Math.max(0, Math.floor(clamped) - 1))}
          className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45 sm:inline-flex"
          aria-label="Quadro anterior"
        >
          <SkipBack className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={!hasFrames}
          onClick={onTogglePlay}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--water-primary)] text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
          aria-label={isPlaying ? 'Pausar animação' : 'Reproduzir animação'}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <button
          type="button"
          disabled={!hasFrames || idxA >= maxPlayhead}
          onClick={() => onSeek(Math.min(maxPlayhead, Math.floor(clamped) + 1))}
          className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45 sm:inline-flex"
          aria-label="Próximo quadro"
        >
          <SkipForward className="h-3.5 w-3.5" />
        </button>

        <select
          value={speed}
          disabled={!hasFrames}
          onChange={(e) => onChangeSpeed(Number(e.target.value))}
          aria-label="Velocidade da reprodução"
          className="ml-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] disabled:opacity-45"
        >
          <option value={0.5}>0.5x</option>
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={4}>4x</option>
        </select>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
          {hasFrames ? formatMinutes(elapsedMinutes) : '00:00'} /{' '}
          {lastFrame ? formatMinutes(lastFrame.elapsedMinutes) : '00:00'}
        </span>

        <div className="relative flex flex-1 flex-col justify-center">
          {hasFrames && (
            <svg
              viewBox="0 0 100 18"
              preserveAspectRatio="none"
              className="pointer-events-none mb-0.5 h-4 w-full"
              aria-hidden="true"
            >
              <path d={sparklineFill} className="fill-[#0ea5e9]/20 dark:fill-[#38bdf8]/20" />
              <path
                d={sparklinePath}
                fill="none"
                strokeWidth="1.2"
                vectorEffect="non-scaling-stroke"
                className="stroke-[#0284c7] dark:stroke-[#38bdf8]"
              />
            </svg>
          )}
          <input
            type="range"
            min={0}
            max={maxPlayhead}
            step={0.02}
            value={clamped}
            disabled={!hasFrames}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Linha do tempo do avanço da água"
            className="h-1.5 w-full cursor-pointer accent-[#0e7490] disabled:cursor-not-allowed disabled:opacity-45"
          />
        </div>
      </div>

      <div className="hidden items-center gap-4 md:flex">
        {hasFrames ? (
          <>
            <div className="text-right">
              <div className="text-[10px] uppercase text-[var(--text-secondary)]">Chuva</div>
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                {rainfallRate.toFixed(1)} mm/h
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase text-[var(--text-secondary)]">Pico atual</div>
              <div className="font-mono text-xs font-semibold text-[var(--water-primary)]">
                {maxDepth.toFixed(2)} m
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase text-[var(--text-secondary)]">Área alagada</div>
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                {floodedHa.toFixed(2)} ha
              </div>
            </div>
          </>
        ) : (
          <span className="text-[11px]">Execute uma simulação para reproduzir o avanço da água</span>
        )}
      </div>
    </footer>
  );
}
