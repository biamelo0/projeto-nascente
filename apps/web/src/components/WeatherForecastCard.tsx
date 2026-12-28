import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudRain,
  Droplets,
  History,
  Loader2,
  Play,
  Radar,
  RefreshCw,
  Search,
  Thermometer,
} from 'lucide-react';
import type {
  DateWeatherReportDto,
  FloodRiskLevel,
  WeatherForecastResponseDto,
} from '@nascente/shared-types';
import { nascenteApi } from '../services/api';

interface WeatherForecastCardProps {
  weather: WeatherForecastResponseDto | null;
  loading: boolean;
  error: string | null;
  rainCloudsEnabled: boolean;
  canSimulateForecast: boolean;
  isSimulating: boolean;
  onRefresh: () => void;
  onToggleRainClouds: () => void;
  onSimulateWithForecast: (
    label: string,
    totalMm: number,
    durationHours: number,
  ) => Promise<void>;
}

function formatHourLabel(iso: string): string {
  const idx = iso.indexOf('T');
  if (idx === -1) return iso;
  return iso.slice(idx + 1, idx + 6);
}

function formatShortBrDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatFullBrDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getRiskBadgeStyle(risk: FloodRiskLevel): string {
  switch (risk) {
    case 'Crítico':
      return 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300';
    case 'Alto':
      return 'border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-300';
    case 'Moderado':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200';
    default:
      return 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
  }
}

function computeMaxForecastDateStr(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 13);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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
  const [selectedDate, setSelectedDate] = useState<string>(() => computeTodayDateStr());
  const [dateReport, setDateReport] = useState<DateWeatherReportDto | null>(null);
  const [dateLoading, setDateLoading] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [showAllDays, setShowAllDays] = useState(false);

  const weatherCoordKey = weather ? `${weather.lat.toFixed(3)},${weather.lng.toFixed(3)}` : '';

  useEffect(() => {
    setDateReport(null);
    setDateError(null);
  }, [weatherCoordKey]);

  const handleQueryDate = async (targetDate: string) => {
    if (!weather || !targetDate) return;
    setSelectedDate(targetDate);
    setDateLoading(true);
    setDateError(null);
    try {
      const report = await nascenteApi.getWeatherForDate(weather.lat, weather.lng, targetDate);
      setDateReport(report);
    } catch (err) {
      setDateReport(null);
      setDateError(err instanceof Error ? err.message : 'Erro ao consultar chuva nesta data.');
    } finally {
      setDateLoading(false);
    }
  };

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
    weather.next24hTotalMm >= 1
      ? Math.round(weather.next24hTotalMm)
      : Math.round(weather.next72hTotalMm);
  const forecastDurationHours = weather.next24hTotalMm >= 1 ? 6 : 12;
  const highestRiskDays = weather.highestRiskDays ?? [];
  const dailyForecast = weather.dailyForecast ?? [];
  const maxDateStr = computeMaxForecastDateStr();

  const dateReportMaxHourly = dateReport
    ? Math.max(2, ...dateReport.hourly.map((h) => h.precipitationMm))
    : 2;

  return (
    <section className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/6 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
          <CloudRain className="h-4 w-4 text-[var(--water-primary)]" />
          Chuva Real, Risco e Histórico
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

      {highestRiskDays.length > 0 && (
        <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--text-primary)]">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              Dias com Mais Risco (14 dias)
            </span>
            {dailyForecast.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllDays((prev) => !prev)}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[var(--water-primary)] hover:underline"
              >
                {showAllDays ? 'Ocultar' : 'Ver 14 dias'}
                {showAllDays ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {highestRiskDays.map((day) => {
              const duration = Math.max(2, Math.min(24, day.rainyHours || 6));
              const totalRounded = Math.max(1, Math.round(day.totalPrecipitationMm));
              return (
                <div
                  key={day.date}
                  className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => void handleQueryDate(day.date)}
                    className="min-w-0 flex-1 text-left"
                    title="Ver detalhes horários deste dia"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]">
                        {formatShortBrDate(day.date)}
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-0.2 text-[9px] font-bold ${getRiskBadgeStyle(day.riskLevel)}`}
                      >
                        {day.riskLevel}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                      {day.totalPrecipitationMm.toFixed(1)} mm • pico {day.maxHourlyMm.toFixed(1)} mm/h
                    </div>
                  </button>

                  {canSimulateForecast && day.totalPrecipitationMm >= 1 ? (
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() =>
                        void onSimulateWithForecast(
                          `Previsão ${formatShortBrDate(day.date)} (${totalRounded} mm / ${duration}h)`,
                          totalRounded,
                          duration,
                        )
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--water-primary)] px-2 py-1 text-[10px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                      title={`Simular alagamento para ${formatFullBrDate(day.date)}`}
                    >
                      <Play className="h-2.5 w-2.5 fill-current" />
                      Simular
                    </button>
                  ) : (
                    <span className="shrink-0 text-[10px] text-[var(--text-secondary)]">
                      {day.totalPrecipitationMm < 1 ? 'Seco' : `${day.probabilityPercent}%`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {showAllDays && dailyForecast.length > 0 && (
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto border-t border-[var(--border-subtle)] pt-2">
              {dailyForecast.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => void handleQueryDate(day.date)}
                  className="flex w-full items-center justify-between rounded px-2 py-1 text-[10px] transition hover:bg-[var(--bg-muted)]"
                >
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {formatFullBrDate(day.date)}
                  </span>
                  <span className="font-mono text-[var(--text-secondary)]">
                    {day.totalPrecipitationMm.toFixed(1)} mm
                  </span>
                  <span
                    className={`rounded-full border px-1.5 py-0.2 text-[9px] font-semibold ${getRiskBadgeStyle(day.riskLevel)}`}
                  >
                    {day.riskLevel}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)]">
          <History className="h-3.5 w-3.5 text-[var(--forest-primary)]" />
          Pesquisar Dia (Previsão ou Histórico)
        </div>
        <p className="text-[10px] text-[var(--text-secondary)]">
          Escolha qualquer data passada (desde 1950) ou nos próximos 14 dias para ver a chuva real e simular alagamentos.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleQueryDate(selectedDate);
          }}
          className="flex items-center gap-1.5"
        >
          <div className="relative flex-1">
            <Calendar className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input
              type="date"
              min="1950-01-01"
              max={maxDateStr}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Selecionar data para consulta de chuva"
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-7 pr-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={dateLoading || !selectedDate}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--forest-primary)] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--forest-hover)] disabled:opacity-55"
          >
            {dateLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            Ver
          </button>
        </form>

        {dateError && (
          <p className="rounded-md bg-red-500/10 px-2 py-1.5 text-[10px] text-red-700 dark:text-red-300">
            {dateError}
          </p>
        )}

        {dateReport && (
          <div className="space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
            <div className="flex items-center justify-between gap-1">
              <div>
                <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                  {formatFullBrDate(dateReport.date)}
                </div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  {dateReport.isHistorical ? 'Histórico Real (ERA5)' : 'Previsão Real'}
                </div>
              </div>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getRiskBadgeStyle(dateReport.riskLevel)}`}
              >
                Risco {dateReport.riskLevel}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
              <div className="rounded bg-[var(--bg-card)] p-1.5">
                <div className="text-[9px] text-[var(--text-secondary)]">Total</div>
                <div className="font-bold text-[var(--text-primary)]">
                  {dateReport.totalPrecipitationMm.toFixed(1)} mm
                </div>
              </div>
              <div className="rounded bg-[var(--bg-card)] p-1.5">
                <div className="text-[9px] text-[var(--text-secondary)]">Pico</div>
                <div className="font-bold text-[var(--water-primary)]">
                  {dateReport.maxHourlyMm.toFixed(1)} mm/h
                </div>
              </div>
              <div className="rounded bg-[var(--bg-card)] p-1.5">
                <div className="text-[9px] text-[var(--text-secondary)]">Duração</div>
                <div className="font-bold text-[var(--text-primary)]">
                  {dateReport.rainyHours}h
                </div>
              </div>
            </div>

            {dateReport.hourly.length > 0 && (
              <svg viewBox="0 0 240 36" className="h-9 w-full" aria-hidden="true">
                <line
                  x1="0"
                  y1="34"
                  x2="240"
                  y2="34"
                  stroke="currentColor"
                  strokeOpacity="0.18"
                  strokeWidth="1"
                />
                {dateReport.hourly.slice(0, 24).map((pt, idx) => {
                  const h =
                    pt.precipitationMm > 0
                      ? Math.max(3, (pt.precipitationMm / dateReportMaxHourly) * 30)
                      : 1.5;
                  return (
                    <rect
                      key={`${dateReport.date}-${pt.hourLabel}-${idx}`}
                      x={idx * 10 + 1}
                      y={34 - h}
                      width={8}
                      height={h}
                      rx={1.5}
                      className={
                        pt.precipitationMm > 0
                          ? 'fill-[#1b5e3c] dark:fill-[#34d399]'
                          : 'fill-slate-300/60 dark:fill-slate-700/60'
                      }
                    >
                      <title>
                        {pt.hourLabel}: {pt.precipitationMm} mm/h
                      </title>
                    </rect>
                  );
                })}
              </svg>
            )}

            {canSimulateForecast && dateReport.totalPrecipitationMm >= 1 ? (
              <button
                type="button"
                disabled={isSimulating}
                onClick={() => {
                  const totalRounded = Math.max(1, Math.round(dateReport.totalPrecipitationMm));
                  const duration = Math.max(2, Math.min(24, dateReport.rainyHours || 6));
                  const prefix = dateReport.isHistorical ? 'Histórico' : 'Previsão';
                  void onSimulateWithForecast(
                    `${prefix} ${formatFullBrDate(dateReport.date)} (${totalRounded} mm / ${duration}h)`,
                    totalRounded,
                    duration,
                  );
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--water-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:brightness-110 disabled:opacity-55"
              >
                <Play className="h-3 w-3 fill-current" />
                Simular este dia no mapa ({Math.round(dateReport.totalPrecipitationMm)} mm)
              </button>
            ) : (
              <p className="text-[10px] text-[var(--text-secondary)]">
                {dateReport.totalPrecipitationMm < 1
                  ? 'Dia seco ou chuva fraca (< 1 mm) — sem risco relevante de alagamento.'
                  : 'Carregue uma área no mapa para simular esta data.'}
              </p>
            )}
          </div>
        )}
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
            onClick={() =>
              void onSimulateWithForecast(
                `Previsão 24h (${forecastVolumeForSim} mm / ${forecastDurationHours}h)`,
                forecastVolumeForSim,
                forecastDurationHours,
              )
            }
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--water-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-55"
          >
            <Play className="h-3 w-3 fill-current" />
            Simular chuva prevista ({forecastVolumeForSim} mm)
          </button>
        )}
      </div>
    </section>
  );
}
