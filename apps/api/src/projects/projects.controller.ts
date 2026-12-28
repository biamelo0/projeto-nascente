import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import type {
  CalibrationRecordDto,
  DateWeatherReportDto,
  GeocodeResultDto,
  GeoJsonGeometry,
  HydraulicStructureDto,
  HydraulicStructureParams,
  HydraulicStructureType,
  LandUseCode,
  ProjectDetailDto,
  ProjectSummaryDto,
  RainfallDistribution,
  RainfallScenarioDto,
  RestorationPlanDto,
  WeatherForecastResponseDto,
} from '@nascente/shared-types';
import type { HecRasExportBundle } from '@nascente/simulation-engine';
import { WeatherService } from '../gis/weather.service.js';
import { ProjectsService } from './projects.service.js';

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly weatherService: WeatherService,
  ) {}

  @Get('weather')
  async getWeatherForecast(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
  ): Promise<WeatherForecastResponseDto> {
    try {
      return await this.weatherService.getWeatherAndRadar(Number(lat), Number(lng));
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Erro ao consultar previsão meteorológica.',
      );
    }
  }

  @Get('weather/date')
  async getWeatherForDate(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
    @Query('date') date: string,
  ): Promise<DateWeatherReportDto> {
    try {
      return await this.weatherService.getWeatherForDate(Number(lat), Number(lng), date ?? '');
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Erro ao consultar chuva da data selecionada.',
      );
    }
  }

  @Get()
  listProjects(): Promise<ProjectSummaryDto[]> {
    return this.projectsService.listProjects();
  }

  @Post()
  createProject(
    @Body() body: { name: string; description?: string },
  ): Promise<ProjectSummaryDto> {
    return this.projectsService.createProject(body);
  }

  @Get('geocode')
  geocodeLocation(@Query('q') q: string): Promise<GeocodeResultDto[]> {
    return this.projectsService.geocodeLocation(q ?? '');
  }

  @Post('real-terrain')
  createRealTerrainProject(
    @Body()
    body: {
      name?: string;
      centerLat: number;
      centerLng: number;
      sizeMeters?: number;
    },
  ): Promise<ProjectDetailDto> {
    return this.projectsService.createRealTerrainProject(body);
  }

  @Post('sample-fictional')
  createFictionalSampleProject(): Promise<ProjectDetailDto> {
    return this.projectsService.createFictionalSampleProject();
  }

  @Get(':projectId')
  getProjectDetail(@Param('projectId') projectId: string): Promise<ProjectDetailDto> {
    return this.projectsService.getProjectDetail(projectId);
  }

  @Delete(':projectId')
  deleteProject(@Param('projectId') projectId: string): Promise<{ deleted: true }> {
    return this.projectsService.deleteProject(projectId);
  }

  @Post(':projectId/layers/relief')
  importReliefLayer(
    @Param('projectId') projectId: string,
    @Body() body: { filename: string; content: string; format?: 'asc' | 'json' },
  ): Promise<ProjectDetailDto> {
    return this.projectsService.importReliefLayer(projectId, body);
  }

  @Post(':projectId/layers/rivers')
  importRiversLayer(
    @Param('projectId') projectId: string,
    @Body() body: { filename: string; content: string },
  ): Promise<ProjectDetailDto> {
    return this.projectsService.importRiversLayer(projectId, body);
  }

  @Post(':projectId/layers/land-use')
  importLandUseLayer(
    @Param('projectId') projectId: string,
    @Body() body: { filename: string; content: string },
  ): Promise<ProjectDetailDto> {
    return this.projectsService.importLandUseLayer(projectId, body);
  }

  @Get(':projectId/rainfall-scenarios')
  listRainfallScenarios(
    @Param('projectId') projectId: string,
  ): Promise<RainfallScenarioDto[]> {
    return this.projectsService.listRainfallScenarios(projectId);
  }

  @Post(':projectId/rainfall-scenarios')
  createRainfallScenario(
    @Param('projectId') projectId: string,
    @Body()
    body: {
      name?: string;
      totalMillimeters: number;
      durationHours: number;
      distribution?: RainfallDistribution;
    },
  ): Promise<RainfallScenarioDto> {
    return this.projectsService.createRainfallScenario(projectId, body);
  }

  @Delete(':projectId/rainfall-scenarios/:scenarioId')
  deleteRainfallScenario(
    @Param('projectId') projectId: string,
    @Param('scenarioId') scenarioId: string,
  ): Promise<{ deleted: true }> {
    return this.projectsService.deleteRainfallScenario(projectId, scenarioId);
  }

  @Get(':projectId/restoration-plans')
  listRestorationPlans(
    @Param('projectId') projectId: string,
  ): Promise<RestorationPlanDto[]> {
    return this.projectsService.listRestorationPlans(projectId);
  }

  @Post(':projectId/restoration-plans')
  createRestorationPlan(
    @Param('projectId') projectId: string,
    @Body()
    body: {
      name?: string;
      targetLandUse: LandUseCode;
      targetCurveNumber?: number;
      targetManningN?: number;
      areaGeoJson: unknown;
    },
  ): Promise<RestorationPlanDto> {
    return this.projectsService.createRestorationPlan(projectId, body);
  }

  @Delete(':projectId/restoration-plans/:planId')
  deleteRestorationPlan(
    @Param('projectId') projectId: string,
    @Param('planId') planId: string,
  ): Promise<{ deleted: true }> {
    return this.projectsService.deleteRestorationPlan(projectId, planId);
  }

  @Post(':projectId/structures')
  createHydraulicStructure(
    @Param('projectId') projectId: string,
    @Body()
    body: {
      structureType: HydraulicStructureType;
      name?: string;
      geoJson: GeoJsonGeometry;
      params?: HydraulicStructureParams;
    },
  ): Promise<HydraulicStructureDto> {
    return this.projectsService.createHydraulicStructure(projectId, body);
  }

  @Post(':projectId/structures/auto-urban-drains')
  createAutoUrbanStormDrains(
    @Param('projectId') projectId: string,
    @Body() body: { capacityM3PerSec?: number },
  ): Promise<HydraulicStructureDto> {
    return this.projectsService.createAutoUrbanStormDrains(projectId, body.capacityM3PerSec);
  }

  @Delete(':projectId/structures/:structureId')
  deleteHydraulicStructure(
    @Param('projectId') projectId: string,
    @Param('structureId') structureId: string,
  ): Promise<{ deleted: true }> {
    return this.projectsService.deleteHydraulicStructure(projectId, structureId);
  }

  @Post(':projectId/calibrate')
  calibrateProject(
    @Param('projectId') projectId: string,
    @Body()
    body: {
      rainfallScenarioId: string;
      stationName: string;
      filename?: string;
      csvContent: string;
    },
  ): Promise<CalibrationRecordDto> {
    return this.projectsService.calibrateProject(projectId, body);
  }

  @Delete(':projectId/calibration')
  clearProjectCalibration(@Param('projectId') projectId: string): Promise<{ cleared: true }> {
    return this.projectsService.clearProjectCalibration(projectId);
  }

  @Get(':projectId/hec-ras-export')
  exportHecRasPackage(
    @Param('projectId') projectId: string,
    @Query('rainfallScenarioId') rainfallScenarioId?: string,
  ): Promise<HecRasExportBundle> {
    return this.projectsService.exportHecRasPackage(projectId, rainfallScenarioId);
  }
}
