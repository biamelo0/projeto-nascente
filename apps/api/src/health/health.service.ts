import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EDUCATIONAL_DISCLAIMER,
  type HealthCheckResponse,
} from '@nascente/shared-types';
import { SAINT_VENANT_2D_ENGINE_METADATA } from '@nascente/simulation-engine';
import { Redis } from 'ioredis';
import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class HealthService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
  ) {}

  private async checkRedis(): Promise<{ status: 'up' | 'down'; detail?: string }> {
    const host = this.configService.get<string>('REDIS_HOST', 'localhost');
    const port = Number(this.configService.get<string>('REDIS_PORT', '6379'));

    const client = new Redis({
      host,
      port,
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    client.on('error', () => undefined);

    try {
      await client.connect();
      const pong = await client.ping();
      return {
        status: pong === 'PONG' ? 'up' : 'down',
        detail: pong === 'PONG' ? `Redis pronto em ${host}:${port} (BullMQ)` : `Resposta inesperada: ${pong}`,
      };
    } catch (error) {
      const err = error as { message?: string; code?: string };
      const message =
        err?.message && err?.code
          ? `${err.code}: ${err.message}`
          : err?.message || err?.code || 'conexão recusada';
      return {
        status: 'down',
        detail: `Redis indisponível: ${message}`,
      };
    } finally {
      client.disconnect();
    }
  }

  async getHealth(): Promise<HealthCheckResponse> {
    const [postgres, redis] = await Promise.all([
      this.databaseService.checkHealth(),
      this.checkRedis(),
    ]);

    const allUp = postgres.status === 'up' && redis.status === 'up';

    return {
      status: allUp ? 'ok' : 'degraded',
      service: 'nascente-api',
      timestamp: new Date().toISOString(),
      disclaimer: EDUCATIONAL_DISCLAIMER.shortNotice,
      dependencies: {
        postgres,
        redis,
      },
      simulationEngine: SAINT_VENANT_2D_ENGINE_METADATA,
    };
  }
}
