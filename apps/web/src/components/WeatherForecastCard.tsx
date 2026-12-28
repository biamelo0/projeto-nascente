import {
  Cloud,
  CloudRain,
  Droplets,
  Loader2,
  Play,
  Radar,
  RefreshCw,
  Thermometer,
} from 'lucide-react';
import type { WeatherForecastResponseDto } from '@nascente/shared-types';

interface WeatherForecastCardProps {
  weather: WeatherForecastResponseDto | null;
  loading: boolean;
  error: string | null;
  rainCloudsEnabled: boolean;
  canSimulateForecast: boolean;
  isSimulating: boolean;
  onRefresh: () => void;
  onToggleRainClouds: () => void;
  onSimulateWithForecast: (totalMm: number, durationHours: number) => Promise<void>;
}

function formatHourLabel(iso: string): string {
  const idx = iso.indexOf('T');
  if (idx === -1) return iso;
  return iso.slice(idx + 1, idx + 6);
}

export function WeatherForecastCard({
  weather,
  loading,
  error,
  rainCloudsEnabled,
  canSimulateForecast,
  isSimulating,
  onRefresh,
  onToggleRainClouds,
  onSimulateWithForecast,
}: WeatherForecastCardProps) {
  if (loading && !weather) {
    return (
      <section className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--water-primary)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Consultando previsão de chuva e radar...
        </div>
        <div className="h-14 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
      </section>
    );
  }

  if (error && !weather) {
    return (
      <section className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
        <div className="flex items-center justify-between">
          <span className="font-semibold">Previsão temporariamente indisponível</span>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1 underline"
          >
            <RefreshCw className="h-3 w-3" />
            Tentar
          </button>
        </div>
        <p className="mt-1 text-[11px] opacity-85">{error}</p>
      </section>
    );
  }

  if (!weather) return null;

  const hourly = weather.hourly.slice(0, 24);
  const maxHourlyMm = Math.max(2, ...hourly.map((h) => h.precipitationMm));
  const forecastVolumeForSim =
    weather.next24hTotalMm >= 1 ? Math.round(weather.next24hTotalMm) : Math.round(weather.next72hTotalMm);
  const forecastDurationHours = weather.next24hTotalMm >= 1 ? 6 : 12;

  return (
    <section className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/6 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
          <CloudRain className="h-4 w-4 text-[var(--water-primary)]" />
          Previsão de Precipitação Real
        </h3>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          aria-label="Atualizar previsão meteorológica"
          title="Atualizar previsão"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
          <div className="flex items-center justify-center gap-1 text-[10px] text-[var(--text-secondary)]">
            <Droplets className="h-3 w-3 text-[var(--water-primary)]" />
            Próx. 24h
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-[var(--text-primary)]">
            {weather.next24hTotalMm.toFixed(1)} mm
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
          <div className="flex items-center justify-center gap-1 text-[10px] text-[var(--text-secondary)]">
            <Cloud className="h-3 w-3 text-slate-500" />
            Nuvens
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-[var(--text-primary)]">
            {weather.currentCloudCoverPercent}%
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
          <div className="flex items-center justify-center gap-1 text-[10px] text-[var(--text-secondary)]">
            <Thermometer className="h-3 w-3 text-amber-600" />
            Agora
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold text-[var(--text-primary)]">
            {weather.currentTemperatureC.toFixed(0)} °C
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
          <span>Chuva horária (24h)</span>
          <span className="font-mono font-semibold text-[var(--water-primary)]">
            Pico: {weather.peakHourMm.toFixed(1)} mm/h
            {weather.peakHourIso ? ` (${formatHourLabel(weather.peakHourIso)})` : ''}
          </span>
        </div>

        <svg viewBox="0 0 240 44" className="h-11 w-full" aria-hidden="true">
          <line
            x1="0"
            y1="42"
            x2="240"
            y2="42"
            stroke="currentColor"
            strokeOpacity="0.18"
            strokeWidth="1"
          />
          {hourly.map((point, idx) => {
            const barHeight =
              point.precipitationMm > 0
                ? Math.max(3, (point.precipitationMm / maxHourlyMm) * 38)
                : 1.5;
            return (
              <rect
                key={point.timeIso}
                x={idx * 10 + 1}
                y={42 - barHeight}
                width={8}
                height={barHeight}
                rx={1.5}
                className={
                  point.precipitationMm > 0
                    ? 'fill-[#0284c7] dark:fill-[#38bdf8]'
                    : 'fill-slate-300/60 dark:fill-slate-700/60'
                }
              >
                <title>
                  {formatHourLabel(point.timeIso)}: {point.precipitationMm} mm/h ({point.precipitationProbability}% prob., {point.cloudCoverPercent}% nuvens)
                </title>
              </rect>
            );
          })}
        </svg>

        <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
          <span>Próx. 72h: {weather.next72hTotalMm.toFixed(1)} mm</span>
          <span>Fonte: Open-Meteo</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={onToggleRainClouds}
          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
            rainCloudsEnabled
              ? 'border-sky-500 bg-sky-600 text-white'
              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
          }`}
        >
          <Radar className="h-3.5 w-3.5" />
          {rainCloudsEnabled
            ? 'Nuvens de chuva (Radar) ativas no mapa'
            : 'Mostrar nuvens de chuva (Radar ao vivo)'}
        </button>

        {canSimulateForecast && forecastVolumeForSim > 0 && (
          <button
            type="button"
            disabled={isSimulating}
            onClick={() => void onSimulateWithForecast(forecastVolumeForSim, forecastDurationHours)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--water-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-55"
          >
            <Play className="h-3 w-3 fill-current" />
            Simular com a chuva prevista ({forecastVolumeForSim} mm)
          </button>
        )}
      </div>
    </section>
  );
}
