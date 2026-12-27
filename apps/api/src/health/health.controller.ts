import { Controller, Get } from '@nestjs/common';
import type { HealthCheckResponse } from '@nascente/shared-types';
import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  getHealth(): Promise<HealthCheckResponse> {
    return this.healthService.getHealth();
  }
}
