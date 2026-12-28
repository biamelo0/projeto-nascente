import { Injectable, Logger } from '@nestjs/common';
import type {
  DailyRiskForecastDto,
  DateWeatherReportDto,
  FloodRiskLevel,
  HourlyForecastPointDto,
  RadarFrameDto,
  WeatherForecastResponseDto,
} from '@nascente/shared-types';

const USER_AGENT = 'NascenteEducationalApp/0.1 (+https://github.com/biamelo0/projeto-nascente)';
const CACHE_TTL_MS = 120_000;

interface CachedWeather {
  expiresAt: number;
  data: WeatherForecastResponseDto;
}

function classifyDailyRisk(totalMm: number, maxHourlyMm: number): FloodRiskLevel {
  if (totalMm >= 60 || maxHourlyMm >= 25) return 'Crítico';
  if (totalMm >= 30 || maxHourlyMm >= 12) return 'Alto';
  if (totalMm >= 10 || maxHourlyMm >= 4) return 'Moderado';
  return 'Baixo';
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

@Injectable()
export class WeatherService {
  private readonly logger = new Logger(WeatherService.name);
  private readonly cache = new Map<string, CachedWeather>();

  async getWeatherAndRadar(lat: number, lng: number): Promise<WeatherForecastResponseDto> {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -85 ||
      lat > 85 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new Error('Coordenadas inválidas para consulta meteorológica.');
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const [forecast, radar] = await Promise.all([
      this.fetchOpenMeteoForecast(lat, lng),
      this.fetchRainViewerRadar(),
    ]);

    const result: WeatherForecastResponseDto = {
      ...forecast,
      radarTileUrlTemplate: radar.tileUrlTemplate,
      radarFrameTimeIso: radar.frameTimeIso,
      radarFrames: radar.frames,
    };

    this.cache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: result,
    });

    return result;
  }

  async getWeatherForDate(
    lat: number,
    lng: number,
    date: string,
  ): Promise<DateWeatherReportDto> {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -85 ||
      lat > 85 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new Error('Coordenadas inválidas.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('Data inválida. Use o formato AAAA-MM-DD.');
    }

    const todayStr = formatUtcDate(new Date());
    const maxFutureDate = new Date();
    maxFutureDate.setUTCDate(maxFutureDate.getUTCDate() + 14);
    const maxFutureStr = formatUtcDate(maxFutureDate);

    if (date < '1950-01-01' || date > maxFutureStr) {
      throw new Error(
        `A data deve estar entre 1950-01-01 e ${maxFutureStr} (limite da previsão de 14 dias).`,
      );
    }

    const isHistorical = date < todayStr;
    const baseUrl = isHistorical
      ? 'https://archive-api.open-meteo.com/v1/archive'
      : 'https://api.open-meteo.com/v1/forecast';

    const url = new URL(baseUrl);
    url.searchParams.set('latitude', lat.toFixed(4));
    url.searchParams.set('longitude', lng.toFixed(4));
    url.searchParams.set('start_date', date);
    url.searchParams.set('end_date', date);
    url.searchParams.set('hourly', 'precipitation');
    url.searchParams.set('timezone', 'auto');

    const response = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    });
    if (!response.ok) {
      throw new Error(
        `Não foi possível consultar a chuva real para ${date} (HTTP ${response.status}).`,
      );
    }

    const payload = (await response.json()) as {
      hourly?: { time?: string[]; precipitation?: Array<number | null> };
    };

    const times = payload.hourly?.time ?? [];
    const precips = payload.hourly?.precipitation ?? [];

    let totalPrecipitationMm = 0;
    let maxHourlyMm = 0;
    let peakHourLabel: string | null = null;
    let rainyHours = 0;

    const hourly: Array<{ hourLabel: string; precipitationMm: number }> = [];
    for (let i = 0; i < times.length; i++) {
      const mm = Number((precips[i] ?? 0).toFixed(2));
      const tIdx = times[i].indexOf('T');
      const hourLabel = tIdx >= 0 ? times[i].slice(tIdx + 1, tIdx + 6) : `${String(i).padStart(2, '0')}:00`;
      hourly.push({ hourLabel, precipitationMm: mm });
      totalPrecipitationMm += mm;
      if (mm >= 0.2) rainyHours++;
      if (mm > maxHourlyMm) {
        maxHourlyMm = mm;
        peakHourLabel = hourLabel;
      }
    }

    const totalRounded = Number(totalPrecipitationMm.toFixed(1));
    const maxRounded = Number(maxHourlyMm.toFixed(1));

    return {
      date,
      isHistorical,
      source: isHistorical
        ? 'Histórico Real (Open-Meteo ERA5 Archive)'
        : 'Previsão Real (Open-Meteo Forecast)',
      totalPrecipitationMm: totalRounded,
      maxHourlyMm: maxRounded,
      rainyHours,
      peakHourLabel,
      riskLevel: classifyDailyRisk(totalRounded, maxRounded),
      hourly,
    };
  }

  private async fetchOpenMeteoForecast(lat: number, lng: number) {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', lat.toFixed(4));
    url.searchParams.set('longitude', lng.toFixed(4));
    url.searchParams.set(
      'hourly',
      'precipitation,precipitation_probability,cloud_cover,temperature_2m',
    );
    url.searchParams.set('daily', 'precipitation_sum,precipitation_probability_max');
    url.searchParams.set('forecast_days', '14');
    url.searchParams.set('timezone', 'auto');

    const response = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    });
    if (!response.ok) {
      throw new Error(`Falha ao consultar previsão Open-Meteo (HTTP ${response.status}).`);
    }

    const payload = (await response.json()) as {
      timezone?: string;
      hourly?: {
        time?: string[];
        precipitation?: number[];
        precipitation_probability?: number[];
        cloud_cover?: number[];
        temperature_2m?: number[];
      };
      daily?: {
        time?: string[];
        precipitation_sum?: number[];
        precipitation_probability_max?: number[];
      };
    };

    const times = payload.hourly?.time ?? [];
    const precips = payload.hourly?.precipitation ?? [];
    const probs = payload.hourly?.precipitation_probability ?? [];
    const clouds = payload.hourly?.cloud_cover ?? [];
    const temps = payload.hourly?.temperature_2m ?? [];

    const hourlyByDay = new Map<string, { maxHourly: number; rainyHours: number }>();
    for (let i = 0; i < times.length; i++) {
      const dayKey = times[i].slice(0, 10);
      const mm = precips[i] ?? 0;
      const entry = hourlyByDay.get(dayKey) ?? { maxHourly: 0, rainyHours: 0 };
      if (mm > entry.maxHourly) entry.maxHourly = mm;
      if (mm >= 0.2) entry.rainyHours++;
      hourlyByDay.set(dayKey, entry);
    }

    const dailyTimes = payload.daily?.time ?? [];
    const dailySums = payload.daily?.precipitation_sum ?? [];
    const dailyProbs = payload.daily?.precipitation_probability_max ?? [];

    const dailyForecast: DailyRiskForecastDto[] = dailyTimes.map((dateStr, idx) => {
      const totalMm = Number((dailySums[idx] ?? 0).toFixed(1));
      const dayStats = hourlyByDay.get(dateStr) ?? { maxHourly: 0, rainyHours: 0 };
      const maxHourlyMm = Number(dayStats.maxHourly.toFixed(1));
      return {
        date: dateStr,
        totalPrecipitationMm: totalMm,
        maxHourlyMm,
        rainyHours: dayStats.rainyHours,
        probabilityPercent: Math.round(dailyProbs[idx] ?? 0),
        riskLevel: classifyDailyRisk(totalMm, maxHourlyMm),
      };
    });

    const highestRiskDays = [...dailyForecast]
      .sort((a, b) => b.totalPrecipitationMm - a.totalPrecipitationMm || b.maxHourlyMm - a.maxHourlyMm)
      .slice(0, 4);

    const nowMs = Date.now();
    let startIdx = 0;
    for (let i = 0; i < times.length; i++) {
      const tMs = Date.parse(times[i]);
      if (Number.isFinite(tMs) && tMs >= nowMs - 3600_000) {
        startIdx = i;
        break;
      }
    }

    const hourlyAll: HourlyForecastPointDto[] = [];
    for (let i = startIdx; i < Math.min(times.length, startIdx + 72); i++) {
      hourlyAll.push({
        timeIso: times[i],
        precipitationMm: Number((precips[i] ?? 0).toFixed(2)),
        precipitationProbability: Math.round(probs[i] ?? 0),
        cloudCoverPercent: Math.round(clouds[i] ?? 0),
        temperatureC: Number((temps[i] ?? 0).toFixed(1)),
      });
    }

    const next24 = hourlyAll.slice(0, 24);
    const next24hTotalMm = Number(
      next24.reduce((acc, h) => acc + h.precipitationMm, 0).toFixed(1),
    );
    const next72hTotalMm = Number(
      hourlyAll.reduce((acc, h) => acc + h.precipitationMm, 0).toFixed(1),
    );

    let peakHourMm = 0;
    let peakHourIso: string | null = null;
    for (const h of next24) {
      if (h.precipitationMm > peakHourMm) {
        peakHourMm = h.precipitationMm;
        peakHourIso = h.timeIso;
      }
    }

    const current = hourlyAll[0];
    return {
      lat,
      lng,
      timezone: payload.timezone ?? 'auto',
      source: 'Open-Meteo + RainViewer',
      fetchedAt: new Date().toISOString(),
      currentPrecipitationMm: current?.precipitationMm ?? 0,
      currentCloudCoverPercent: current?.cloudCoverPercent ?? 0,
      currentTemperatureC: current?.temperatureC ?? 0,
      next24hTotalMm,
      next72hTotalMm,
      peakHourMm,
      peakHourIso,
      hourly: next24,
      dailyForecast,
      highestRiskDays,
    };
  }

  private async fetchRainViewerRadar(): Promise<{
    tileUrlTemplate: string | null;
    frameTimeIso: string | null;
    frames: RadarFrameDto[];
  }> {
    try {
      const response = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      });
      if (!response.ok) {
        return { tileUrlTemplate: null, frameTimeIso: null, frames: [] };
      }

      const payload = (await response.json()) as {
        host?: string;
        radar?: {
          past?: Array<{ time: number; path: string }>;
        };
      };

      const host = payload.host ?? 'https://tilecache.rainviewer.com';
      const past = payload.radar?.past ?? [];
      const recent = past.slice(-6).filter((item) => Boolean(item?.path));
      const frames: RadarFrameDto[] = recent.map((item) => ({
        timeIso: new Date(item.time * 1000).toISOString(),
        tileUrlTemplate: `${host}${item.path}/256/{z}/{x}/{y}/2/1_1.png`,
      }));
      const latest = frames[frames.length - 1];
      if (!latest) {
        return { tileUrlTemplate: null, frameTimeIso: null, frames: [] };
      }

      return {
        tileUrlTemplate: latest.tileUrlTemplate,
        frameTimeIso: latest.timeIso,
        frames,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`RainViewer indisponível (${msg}).`);
      return { tileUrlTemplate: null, frameTimeIso: null, frames: [] };
    }
  }
}
