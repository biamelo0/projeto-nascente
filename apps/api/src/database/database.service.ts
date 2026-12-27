import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { POSTGIS_SCHEMA_STATEMENTS } from './schema.sql.js';

function formatConnectionError(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: string }).code;
    if (error.message && code) return `${code}: ${error.message}`;
    if (error.message) return error.message;
    if (code) return code;
  }
  return 'conexão recusada';
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private dataSource: DataSource;
  private schemaReady = false;

  constructor(private readonly configService: ConfigService) {
    this.dataSource = new DataSource({
      type: 'postgres',
      host: this.configService.get<string>('POSTGRES_HOST', 'localhost'),
      port: Number(this.configService.get<string>('POSTGRES_PORT', '5432')),
      username: this.configService.get<string>('POSTGRES_USER', 'nascente'),
      password: this.configService.get<string>('POSTGRES_PASSWORD', 'nascente_dev'),
      database: this.configService.get<string>('POSTGRES_DB', 'nascente'),
      synchronize: false,
      logging: false,
      connectTimeoutMS: 2500,
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureConnectedAndSchemaReady();
      this.logger.log('Conexão PostgreSQL/PostGIS estabelecida e esquema verificado.');
    } catch (error) {
      const message = formatConnectionError(error);
      this.logger.warn(
        `PostgreSQL indisponível na inicialização (${message}). Inicie os containers com "npm run infra:up".`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
    }
  }

  async ensureConnectedAndSchemaReady(): Promise<DataSource> {
    if (!this.dataSource.isInitialized) {
      await this.dataSource.initialize();
    }
    if (!this.schemaReady) {
      for (const statement of POSTGIS_SCHEMA_STATEMENTS) {
        await this.dataSource.query(statement);
      }
      this.schemaReady = true;
    }
    return this.dataSource;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const ds = await this.ensureConnectedAndSchemaReady();
    return (await ds.query(sql, params)) as T[];
  }

  async checkHealth(): Promise<{
    status: 'up' | 'down';
    postgisVersion?: string;
    detail?: string;
  }> {
    try {
      const rows = await this.query<{ version: string }>('SELECT PostGIS_Version() AS version');
      return {
        status: 'up',
        postgisVersion: rows[0]?.version ?? 'installed',
        detail: 'PostgreSQL + PostGIS conectado e esquema pronto',
      };
    } catch (error) {
      const message = formatConnectionError(error);
      return {
        status: 'down',
        detail: `PostgreSQL indisponível: ${message}`,
      };
    }
  }
}
