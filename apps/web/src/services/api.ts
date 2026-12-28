import type {
  CalibrationRecordDto,
  DateWeatherReportDto,
  GeocodeResultDto,
  GeoJsonGeometry,
  HealthCheckResponse,
  HydraulicStructureDto,
  HydraulicStructureParams,
  HydraulicStructureType,
  LandUseCode,
  ProjectDetailDto,
  ProjectSummaryDto,
  RainfallDistribution,
  RainfallScenarioDto,
  RestorationPlanDto,
  RunComparisonResponseDto,
  SimulationPhysicsOptions,
  SimulationRunDetailDto,
  SimulationRunDto,
  WeatherForecastResponseDto,
} from '@nascente/shared-types';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Erro HTTP ${response.status}`;
    let parsedJsonMessage = false;
    try {
      const payload = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(payload.message)) {
        message = payload.message.join(', ');
        parsedJsonMessage = true;
      } else if (payload.message) {
        message = payload.message;
        parsedJsonMessage = true;
      }
    } catch {
      message = response.statusText || message;
    }
    if (!parsedJsonMessage && response.status >= 500) {
      message = 'API indisponível na porta 3001. Inicie ou reinicie o backend com "npm run dev:api".';
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const nascenteApi = {
  getHealth(): Promise<HealthCheckResponse> {
    return request<HealthCheckResponse>('/health');
  },

  listProjects(): Promise<ProjectSummaryDto[]> {
    return request<ProjectSummaryDto[]>('/projects');
  },

  createProject(name: string, description = ''): Promise<ProjectSummaryDto> {
    return request<ProjectSummaryDto>('/projects', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
  },

  geocodeLocation(query: string): Promise<GeocodeResultDto[]> {
    const params = new URLSearchParams({ q: query });
    return request<GeocodeResultDto[]>(`/projects/geocode?${params.toString()}`);
  },

  getWeatherForecast(lat: number, lng: number): Promise<WeatherForecastResponseDto> {
    const params = new URLSearchParams({
      lat: lat.toFixed(4),
      lng: lng.toFixed(4),
    });
    return request<WeatherForecastResponseDto>(`/projects/weather?${params.toString()}`);
  },

  getWeatherForDate(lat: number, lng: number, date: string): Promise<DateWeatherReportDto> {
    const params = new URLSearchParams({
      lat: lat.toFixed(4),
      lng: lng.toFixed(4),
      date,
    });
    return request<DateWeatherReportDto>(`/projects/weather/date?${params.toString()}`);
  },

  createRealTerrainProject(payload: {
    name?: string;
    centerLat: number;
    centerLng: number;
    sizeMeters?: number;
  }): Promise<ProjectDetailDto> {
    return request<ProjectDetailDto>('/projects/real-terrain', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createFictionalSampleProject(): Promise<ProjectDetailDto> {
    return request<ProjectDetailDto>('/projects/sample-fictional', {
      method: 'POST',
    });
  },

  getProjectDetail(projectId: string): Promise<ProjectDetailDto> {
    return request<ProjectDetailDto>(`/projects/${projectId}`);
  },

  deleteProject(projectId: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(`/projects/${projectId}`, {
      method: 'DELETE',
    });
  },

  importReliefLayer(
    projectId: string,
    payload: { filename: string; content: string; format?: 'asc' | 'json' },
  ): Promise<ProjectDetailDto> {
    return request<ProjectDetailDto>(`/projects/${projectId}/layers/relief`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  importRiversLayer(
    projectId: string,
    payload: { filename: string; content: string },
  ): Promise<ProjectDetailDto> {
    return request<ProjectDetailDto>(`/projects/${projectId}/layers/rivers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  importLandUseLayer(
    projectId: string,
    payload: { filename: string; content: string },
  ): Promise<ProjectDetailDto> {
    return request<ProjectDetailDto>(`/projects/${projectId}/layers/land-use`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createRainfallScenario(
    projectId: string,
    payload: {
      name?: string;
      totalMillimeters: number;
      durationHours: number;
      distribution: RainfallDistribution;
    },
  ): Promise<RainfallScenarioDto> {
    return request<RainfallScenarioDto>(`/projects/${projectId}/rainfall-scenarios`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteRainfallScenario(projectId: string, scenarioId: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(
      `/projects/${projectId}/rainfall-scenarios/${scenarioId}`,
      { method: 'DELETE' },
    );
  },

  createRestorationPlan(
    projectId: string,
    payload: {
      name?: string;
      targetLandUse: LandUseCode;
      targetCurveNumber?: number;
      targetManningN?: number;
      areaGeoJson: unknown;
    },
  ): Promise<RestorationPlanDto> {
    return request<RestorationPlanDto>(`/projects/${projectId}/restoration-plans`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteRestorationPlan(projectId: string, planId: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(
      `/projects/${projectId}/restoration-plans/${planId}`,
      { method: 'DELETE' },
    );
  },

  enqueueSimulation(
    projectId: string,
    payload: {
      rainfallScenarioId: string;
      restorationPlanId?: string | null;
      baselineRunId?: string | null;
      physicsOptions?: SimulationPhysicsOptions;
    },
  ): Promise<SimulationRunDto> {
    return request<SimulationRunDto>(`/projects/${projectId}/simulations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createHydraulicStructure(
    projectId: string,
    payload: {
      structureType: HydraulicStructureType;
      name?: string;
      geoJson: GeoJsonGeometry;
      params?: HydraulicStructureParams;
    },
  ): Promise<HydraulicStructureDto> {
    return request<HydraulicStructureDto>(`/projects/${projectId}/structures`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createAutoUrbanStormDrains(
    projectId: string,
    capacityM3PerSec = 4.5,
  ): Promise<HydraulicStructureDto> {
    return request<HydraulicStructureDto>(`/projects/${projectId}/structures/auto-urban-drains`, {
      method: 'POST',
      body: JSON.stringify({ capacityM3PerSec }),
    });
  },

  deleteHydraulicStructure(
    projectId: string,
    structureId: string,
  ): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(`/projects/${projectId}/structures/${structureId}`, {
      method: 'DELETE',
    });
  },

  calibrateProject(
    projectId: string,
    payload: {
      rainfallScenarioId: string;
      stationName: string;
      filename?: string;
      csvContent: string;
    },
  ): Promise<CalibrationRecordDto> {
    return request<CalibrationRecordDto>(`/projects/${projectId}/calibrate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  clearProjectCalibration(projectId: string): Promise<{ cleared: true }> {
    return request<{ cleared: true }>(`/projects/${projectId}/calibration`, {
      method: 'DELETE',
    });
  },

  exportHecRasPackage(
    projectId: string,
    rainfallScenarioId?: string,
  ): Promise<{
    projectFileContent: string;
    terrainAsciiGridContent: string;
    unsteadyRainfallContent: string;
  }> {
    const query = rainfallScenarioId
      ? `?rainfallScenarioId=${encodeURIComponent(rainfallScenarioId)}`
      : '';
    return request(`/projects/${projectId}/hec-ras-export${query}`);
  },

  getSimulationRun(runId: string, includeFrames = true): Promise<SimulationRunDetailDto> {
    const query = includeFrames ? '' : '?includeFrames=false';
    return request<SimulationRunDetailDto>(`/simulations/${runId}${query}`);
  },

  compareSimulationRuns(
    baselineRunId: string,
    restoredRunId: string,
  ): Promise<RunComparisonResponseDto> {
    const params = new URLSearchParams({ baselineRunId, restoredRunId });
    return request<RunComparisonResponseDto>(`/simulations/compare?${params.toString()}`);
  },
};
