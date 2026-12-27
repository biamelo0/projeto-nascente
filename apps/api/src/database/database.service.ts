import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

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
      if (!this.dataSource.isInitialized) {
        await this.dataSource.initialize();
        this.logger.log('Conexão PostgreSQL/PostGIS estabelecida.');
      }
    } catch (error) {
      const message = formatConnectionError(error);
      this.logger.warn(
        `PostgreSQL indisponível na inicialização (${message}). Inicie os containers com "docker compose up -d".`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
    }
  }

  async getDataSource(): Promise<DataSource> {
    if (!this.dataSource.isInitialized) {
      await this.dataSource.initialize();
    }
    return this.dataSource;
  }

  async checkHealth(): Promise<{
    status: 'up' | 'down';
    postgisVersion?: string;
    detail?: string;
  }> {
    try {
      const ds = await this.getDataSource();
      const rows = (await ds.query('SELECT PostGIS_Version() AS version')) as Array<{
        version: string;
      }>;
      return {
        status: 'up',
        postgisVersion: rows[0]?.version ?? 'installed',
        detail: 'PostgreSQL + PostGIS conectado',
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
