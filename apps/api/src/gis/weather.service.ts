import { Injectable, Logger } from '@nestjs/common';
import type {
  HourlyForecastPointDto,
  WeatherForecastResponseDto,
} from '@nascente/shared-types';

const USER_AGENT = 'NascenteEducationalApp/0.1 (+https://github.com/biamelo0/projeto-nascente)';
const CACHE_TTL_MS = 120_000;

interface CachedWeather {
  expiresAt: number;
  data: WeatherForecastResponseDto;
}

@Injectable()
export class WeatherService {
  private readonly logger = new Logger(WeatherService.name);
  private readonly cache = new Map<string, CachedWeather>();

  async getWeatherAndRadar(lat: number, lng: number): Promise<WeatherForecastResponseDto> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -85 || lat > 85 || lng < -180 || lng > 180) {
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
    };

    this.cache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: result,
    });

    return result;
  }

  private async fetchOpenMeteoForecast(lat: number, lng: number) {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', lat.toFixed(4));
    url.searchParams.set('longitude', lng.toFixed(4));
    url.searchParams.set(
      'hourly',
      'precipitation,precipitation_probability,cloud_cover,temperature_2m',
    );
    url.searchParams.set('forecast_days', '3');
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
    };

    const times = payload.hourly?.time ?? [];
    const precips = payload.hourly?.precipitation ?? [];
    const probs = payload.hourly?.precipitation_probability ?? [];
    const clouds = payload.hourly?.cloud_cover ?? [];
    const temps = payload.hourly?.temperature_2m ?? [];

    const nowMs = Date.now();
    let startIdx = 0;
    for (let i = 0; i < times.length; i++) {
      const tMs = Date.parse(times[i]);
      if (Number.isFinite(tMs) && tMs >= nowMs - 3600_000) {
        startIdx = i;
        break;
      }
    }

    const hourly: HourlyForecastPointDto[] = [];
    for (let i = startIdx; i < Math.min(times.length, startIdx + 72); i++) {
      hourly.push({
        timeIso: times[i],
        precipitationMm: Number((precips[i] ?? 0).toFixed(2)),
        precipitationProbability: Math.round(probs[i] ?? 0),
        cloudCoverPercent: Math.round(clouds[i] ?? 0),
        temperatureC: Number((temps[i] ?? 0).toFixed(1)),
      });
    }

    const next24 = hourly.slice(0, 24);
    const next24hTotalMm = Number(
      next24.reduce((acc, h) => acc + h.precipitationMm, 0).toFixed(1),
    );
    const next72hTotalMm = Number(
      hourly.reduce((acc, h) => acc + h.precipitationMm, 0).toFixed(1),
    );

    let peakHourMm = 0;
    let peakHourIso: string | null = null;
    for (const h of next24) {
      if (h.precipitationMm > peakHourMm) {
        peakHourMm = h.precipitationMm;
        peakHourIso = h.timeIso;
      }
    }

    const current = hourly[0];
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
    };
  }

  private async fetchRainViewerRadar(): Promise<{
    tileUrlTemplate: string | null;
    frameTimeIso: string | null;
  }> {
    try {
      const response = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      });
      if (!response.ok) {
        return { tileUrlTemplate: null, frameTimeIso: null };
      }

      const payload = (await response.json()) as {
        host?: string;
        radar?: {
          past?: Array<{ time: number; path: string }>;
          nowcast?: Array<{ time: number; path: string }>;
        };
      };

      const host = payload.host ?? 'https://tilecache.rainviewer.com';
      const past = payload.radar?.past ?? [];
      const latest = past[past.length - 1];
      if (!latest?.path) {
        return { tileUrlTemplate: null, frameTimeIso: null };
      }

      return {
        tileUrlTemplate: `${host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`,
        frameTimeIso: new Date(latest.time * 1000).toISOString(),
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`RainViewer indisponível (${msg}).`);
      return { tileUrlTemplate: null, frameTimeIso: null };
    }
  }
}
