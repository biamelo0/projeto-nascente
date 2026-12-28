import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Columns2,
  Database,
  Info,
  Loader2,
  Map as MapIcon,
  Moon,
  Play,
  RefreshCw,
  Server,
  Sun,
  Trees,
  Wrench,
} from 'lucide-react';
import {
  EDUCATIONAL_DISCLAIMER,
  PROJECT_BRAND,
  type HealthCheckResponse,
  type HydraulicStructureType,
  type LandUseCode,
  type ProjectDetailDto,
  type ProjectSummaryDto,
  type RainfallDistribution,
  type RunComparisonResponseDto,
  type SimulationPhysicsOptions,
  type SimulationRunDetailDto,
  type WeatherForecastResponseDto,
  type WorkflowStep,
} from '@nascente/shared-types';
import { nascenteApi } from './services/api';
import { NascenteLogo } from './components/NascenteLogo';
import { MapCanvas, type LayerVisibility } from './components/MapCanvas';
import { ComparisonMapCanvas } from './components/ComparisonMapCanvas';
import { ModelInfoModal } from './components/ModelInfoModal';
import { AreaStepPanel } from './components/AreaStepPanel';
import { RainStepPanel } from './components/RainStepPanel';
import { ReforestationStepPanel } from './components/ReforestationStepPanel';
import { ComparisonStepPanel } from './components/ComparisonStepPanel';
import { EngineeringStepPanel } from './components/EngineeringStepPanel';
import { WeatherForecastCard } from './components/WeatherForecastCard';
import { ResultsCards } from './components/ResultsCards';
import { TimelineBar } from './components/TimelineBar';
import { MobileBottomSheet } from './components/MobileBottomSheet';

const WORKFLOW_STEPS: Array<{
  id: WorkflowStep;
  label: string;
  shortDesc: string;
  icon: typeof MapIcon;
}> = [
  { id: 'area', label: 'Área', shortDesc: 'Relevo, rios e uso do solo', icon: MapIcon },
  { id: 'rain', label: 'Chuva', shortDesc: 'Volume e duração', icon: CloudRain },
  { id: 'reforestation', label: 'Reflorestamento', shortDesc: 'Selecionar áreas', icon: Trees },
  { id: 'comparison', label: 'Comparação', shortDesc: 'Antes e depois', icon: Columns2 },
  { id: 'engineering', label: 'Engenharia', shortDesc: 'Drenagem, obras e calibração', icon: Wrench },
];

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('nascente-theme') === 'dark';
  });
  const [activeStep, setActiveStep] = useState<WorkflowStep>('area');
  const [view3D, setView3D] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [layers, setLayers] = useState<LayerVisibility>({
    basemap: true,
    rainClouds: false,
    relief: true,
    rivers: true,
    landUse: true,
    flood: true,
  });
  const [modelModalOpen, setModelModalOpen] = useState(false);

  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectDetailDto | null>(null);
  const [loadingProject, setLoadingProject] = useState(false);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
  const [selectedRestorationPlanId, setSelectedRestorationPlanId] = useState<string | null>(null);

  const [isDrawingRestoration, setIsDrawingRestoration] = useState(false);
  const [draftPolygonPoints, setDraftPolygonPoints] = useState<Array<[number, number]>>([]);

  const [physicsOptions, setPhysicsOptions] = useState<SimulationPhysicsOptions>({
    engineId: 'saint-venant-2d-v1',
    evapotranspirationMmPerDay: 4.5,
    enableSubsurfaceFlow: true,
    applyHydraulicStructures: true,
    applyCalibration: true,
  });
  const [placingStructureType, setPlacingStructureType] =
    useState<HydraulicStructureType | null>(null);
  const [structureDraftParams, setStructureDraftParams] = useState({
    capacityM3PerSec: 1.8,
    conveyanceFactor: 0.4,
    crestHeightMeters: 1.5,
  });

  const [isPickingRealTerrain, setIsPickingRealTerrain] = useState(false);
  const [realTerrainCenter, setRealTerrainCenter] = useState<[number, number] | null>([
    -43.1855, -22.5112,
  ]);
  const [realTerrainLabel, setRealTerrainLabel] = useState<string | null>(null);
  const [realTerrainSizeMeters, setRealTerrainSizeMeters] = useState(1600);
  const [isLoadingRealTerrain, setIsLoadingRealTerrain] = useState(false);
  const [flyToTarget, setFlyToTarget] = useState<{
    lng: number;
    lat: number;
    zoom?: number;
    key: number;
  } | null>(null);

  const [activeRun, setActiveRun] = useState<SimulationRunDetailDto | null>(null);
  const [isSubmittingRun, setIsSubmittingRun] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [compareBaselineRunId, setCompareBaselineRunId] = useState<string | null>(null);
  const [compareRestoredRunId, setCompareRestoredRunId] = useState<string | null>(null);
  const [compareBaselineDetail, setCompareBaselineDetail] =
    useState<SimulationRunDetailDto | null>(null);
  const [compareRestoredDetail, setCompareRestoredDetail] =
    useState<SimulationRunDetailDto | null>(null);
  const [comparisonData, setComparisonData] = useState<RunComparisonResponseDto | null>(null);
  const [loadingComparison, setLoadingComparison] = useState(false);

  const [playhead, setPlayhead] = useState(0);
  const [animationPhase, setAnimationPhase] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  const [weather, setWeather] = useState<WeatherForecastResponseDto | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const pollingRef = useRef<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('nascente-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('nascente-theme', 'light');
    }
  }, [darkMode]);

  const stopPolling = useCallback(() => {
    if (pollingRef.current !== null) {
      window.clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const completedBaselineRuns = useMemo(
    () =>
      (activeProject?.simulationRuns ?? []).filter(
        (r) => r.status === 'completed' && !r.restorationPlanId,
      ),
    [activeProject?.simulationRuns],
  );

  const completedRestoredRuns = useMemo(
    () =>
      (activeProject?.simulationRuns ?? []).filter(
        (r) => r.status === 'completed' && Boolean(r.restorationPlanId),
      ),
    [activeProject?.simulationRuns],
  );

  const loadSimulationRun = useCallback(async (runId: string) => {
    const detail = await nascenteApi.getSimulationRun(runId, true);
    setActiveRun(detail);
    setPlayhead(0);
    if (detail.frames.length > 0) {
      setIsPlaying(true);
    }
  }, []);

  const loadProjectDetail = useCallback(
    async (projectId: string) => {
      setLoadingProject(true);
      setGlobalError(null);
      stopPolling();
      setIsPlaying(false);
      setIsDrawingRestoration(false);
      setDraftPolygonPoints([]);
      try {
        const detail = await nascenteApi.getProjectDetail(projectId);
        setActiveProject(detail);
        localStorage.setItem('nascente-active-project', detail.id);
        setLayers((prev) => ({ ...prev, basemap: true }));
        setSelectedScenarioId((prev) =>
          detail.rainfallScenarios.some((s) => s.id === prev)
            ? prev
            : (detail.rainfallScenarios[0]?.id ?? null),
        );
        setSelectedRestorationPlanId((prev) =>
          detail.restorationPlans.some((p) => p.id === prev)
            ? prev
            : (detail.restorationPlans[0]?.id ?? null),
        );

        const baseRuns = detail.simulationRuns.filter(
          (r) => r.status === 'completed' && !r.restorationPlanId,
        );
        const restRuns = detail.simulationRuns.filter(
          (r) => r.status === 'completed' && Boolean(r.restorationPlanId),
        );
        setCompareBaselineRunId(baseRuns[0]?.id ?? null);
        setCompareRestoredRunId(restRuns[0]?.id ?? null);

        const latestCompleted = detail.simulationRuns.find((r) => r.status === 'completed');
        if (latestCompleted) {
          await loadSimulationRun(latestCompleted.id);
        } else {
          setActiveRun(null);
          setPlayhead(0);
        }
      } catch (error) {
        setGlobalError(error instanceof Error ? error.message : 'Erro ao carregar projeto.');
      } finally {
        setLoadingProject(false);
      }
    },
    [loadSimulationRun, stopPolling],
  );

  const fetchHealthAndProjects = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const healthData = await nascenteApi.getHealth();
      setHealth(healthData);
      if (healthData.dependencies.postgres.status === 'up') {
        const list = await nascenteApi.listProjects();
        setProjects(list);
        const savedId = localStorage.getItem('nascente-active-project');
        const preferred =
          list.find((p) => p.id === savedId) ??
          list.find((p) => !p.isFictionalSample) ??
          list[0];
        if (preferred) {
          await loadProjectDetail(preferred.id);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido';
      setHealthError(`Não foi possível conectar à API (${message}).`);
      setHealth(null);
    } finally {
      setHealthLoading(false);
    }
  }, [loadProjectDetail]);

  useEffect(() => {
    void fetchHealthAndProjects();
  }, [fetchHealthAndProjects]);

  const activeWeatherCoords = useMemo((): { lat: number; lng: number } | null => {
    if (isPickingRealTerrain && realTerrainCenter) {
      return { lng: realTerrainCenter[0], lat: realTerrainCenter[1] };
    }
    if (activeProject?.grid) {
      const [minLng, minLat, maxLng, maxLat] = activeProject.grid.bbox;
      return {
        lng: (minLng + maxLng) / 2,
        lat: (minLat + maxLat) / 2,
      };
    }
    if (realTerrainCenter) {
      return { lng: realTerrainCenter[0], lat: realTerrainCenter[1] };
    }
    return null;
  }, [isPickingRealTerrain, realTerrainCenter, activeProject?.grid]);

  const fetchWeather = useCallback(async () => {
    if (!activeWeatherCoords) return;
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const data = await nascenteApi.getWeatherForecast(
        activeWeatherCoords.lat,
        activeWeatherCoords.lng,
      );
      setWeather(data);
    } catch (error) {
      setWeatherError(error instanceof Error ? error.message : 'Erro ao buscar previsão.');
    } finally {
      setWeatherLoading(false);
    }
  }, [activeWeatherCoords]);

  useEffect(() => {
    void fetchWeather();
  }, [fetchWeather]);

  const handleSimulateWithForecast = async (
    label: string,
    totalMm: number,
    durationHours: number,
  ) => {
    if (!activeProject) return;
    stopPolling();
    setIsPlaying(false);
    setIsSubmittingRun(true);
    setGlobalError(null);
    try {
      const created = await nascenteApi.createRainfallScenario(activeProject.id, {
        name: label,
        totalMillimeters: totalMm,
        durationHours,
        distribution: 'scs_peak',
      });
      const updated = await nascenteApi.getProjectDetail(activeProject.id);
      setActiveProject(updated);
      setSelectedScenarioId(created.id);
      const queued = await nascenteApi.enqueueSimulation(activeProject.id, {
        rainfallScenarioId: created.id,
        restorationPlanId: null,
        physicsOptions,
      });
      setActiveRun({ ...queued, frames: [] });
      setIsSubmittingRun(false);
      pollingRef.current = window.setInterval(() => {
        void (async () => {
          try {
            const status = await nascenteApi.getSimulationRun(queued.id, false);
            if (status.status === 'completed') {
              stopPolling();
              const full = await nascenteApi.getSimulationRun(queued.id, true);
              setActiveRun(full);
              setCompareBaselineRunId(full.id);
              setPlayhead(0);
              setIsPlaying(full.frames.length > 1);
              const refreshed = await nascenteApi.getProjectDetail(activeProject.id);
              setActiveProject(refreshed);
            } else if (status.status === 'failed') {
              stopPolling();
              setActiveRun(status);
            } else {
              setActiveRun(status);
            }
          } catch {
            stopPolling();
          }
        })();
      }, 450);
    } catch (error) {
      setIsSubmittingRun(false);
      setGlobalError(
        error instanceof Error ? error.message : 'Erro ao simular com a chuva selecionada.',
      );
    }
  };

  useEffect(() => {
    if (!compareBaselineRunId && completedBaselineRuns.length > 0) {
      setCompareBaselineRunId(completedBaselineRuns[0].id);
    }
  }, [compareBaselineRunId, completedBaselineRuns]);

  useEffect(() => {
    if (!compareRestoredRunId && completedRestoredRuns.length > 0) {
      setCompareRestoredRunId(completedRestoredRuns[0].id);
    }
  }, [compareRestoredRunId, completedRestoredRuns]);

  useEffect(() => {
    if (activeStep !== 'comparison') return;
    if (!compareBaselineRunId || !compareRestoredRunId) {
      setComparisonData(null);
      setCompareBaselineDetail(null);
      setCompareRestoredDetail(null);
      return;
    }

    let cancelled = false;
    setLoadingComparison(true);
    void (async () => {
      try {
        const [cmp, baseDetail, restDetail] = await Promise.all([
          nascenteApi.compareSimulationRuns(compareBaselineRunId, compareRestoredRunId),
          nascenteApi.getSimulationRun(compareBaselineRunId, true),
          nascenteApi.getSimulationRun(compareRestoredRunId, true),
        ]);
        if (cancelled) return;
        setComparisonData(cmp);
        setCompareBaselineDetail(baseDetail);
        setCompareRestoredDetail(restDetail);
        setPlayhead(0);
        if (baseDetail.frames.length > 1) {
          setIsPlaying(true);
        }
      } catch (error) {
        if (!cancelled) {
          setGlobalError(
            error instanceof Error ? error.message : 'Erro ao carregar comparação.',
          );
        }
      } finally {
        if (!cancelled) setLoadingComparison(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeStep, compareBaselineRunId, compareRestoredRunId]);

  const isComparisonMapActive = Boolean(
    activeStep === 'comparison' &&
      activeProject?.grid &&
      compareBaselineDetail &&
      compareRestoredDetail,
  );

  const timelineFrames = isComparisonMapActive
    ? (compareBaselineDetail?.frames ?? [])
    : (activeRun?.frames ?? []);

  useEffect(() => {
    if (!isPlaying || timelineFrames.length <= 1) return;

    const maxPlayhead = timelineFrames.length - 1;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const framesPerSecond = 2.4 * playbackSpeed;
      setPlayhead((prev) => {
        const next = prev + dtSec * framesPerSecond;
        return next > maxPlayhead ? 0 : next;
      });
      setAnimationPhase((prev) => prev + dtSec * (0.8 + playbackSpeed * 0.6));

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, timelineFrames.length, playbackSpeed]);

  const refreshProjectList = useCallback(async () => {
    const list = await nascenteApi.listProjects();
    setProjects(list);
  }, []);

  const handleClearActiveProject = () => {
    stopPolling();
    localStorage.removeItem('nascente-active-project');
    setView3D(false);
    setIsPlaying(false);
    setIsDrawingRestoration(false);
    setDraftPolygonPoints([]);
    setActiveProject(null);
    setActiveRun(null);
    setSelectedScenarioId(null);
    setSelectedRestorationPlanId(null);
    setCompareBaselineRunId(null);
    setCompareRestoredRunId(null);
    setCompareBaselineDetail(null);
    setCompareRestoredDetail(null);
    setComparisonData(null);
    setPlayhead(0);
    setLayers((prev) => ({ ...prev, basemap: true }));
    setActiveStep('area');
  };

  const handleDeleteActiveProject = async () => {
    if (!activeProject) return;
    const idToDelete = activeProject.id;
    await nascenteApi.deleteProject(idToDelete);
    const list = await nascenteApi.listProjects();
    setProjects(list);
    handleClearActiveProject();
  };

  const handleCreateFictionalSample = async () => {
    const created = await nascenteApi.createFictionalSampleProject();
    await refreshProjectList();
    setActiveProject(created);
    localStorage.setItem('nascente-active-project', created.id);
    setIsPickingRealTerrain(false);
    setLayers((prev) => ({ ...prev, basemap: true }));
    setSelectedScenarioId(created.rainfallScenarios[0]?.id ?? null);
    setSelectedRestorationPlanId(null);
    setActiveRun(null);
    setCompareBaselineRunId(null);
    setCompareRestoredRunId(null);
    setPlayhead(0);
    setIsPlaying(false);
  };

  const handleLoadRealTerrain = async (payload: {
    name?: string;
    centerLat: number;
    centerLng: number;
    sizeMeters: number;
  }) => {
    setIsLoadingRealTerrain(true);
    setGlobalError(null);
    let created: ProjectDetailDto;
    try {
      created = await nascenteApi.createRealTerrainProject(payload);
    } finally {
      setIsLoadingRealTerrain(false);
    }
    await refreshProjectList();
    setActiveProject(created);
    localStorage.setItem('nascente-active-project', created.id);
    setIsPickingRealTerrain(false);
    setRealTerrainLabel(null);
    setLayers((prev) => ({ ...prev, basemap: true }));
    const initialScenarioId = created.rainfallScenarios[0]?.id ?? null;
    setSelectedScenarioId(initialScenarioId);
    setSelectedRestorationPlanId(null);
    setActiveRun(null);
    setCompareBaselineRunId(null);
    setCompareRestoredRunId(null);
    setPlayhead(0);
    setIsPlaying(false);

    if (initialScenarioId) {
      stopPolling();
      setIsSubmittingRun(true);
      try {
        const queued = await nascenteApi.enqueueSimulation(created.id, {
          rainfallScenarioId: initialScenarioId,
          restorationPlanId: null,
          physicsOptions,
        });
        setActiveRun({ ...queued, frames: [] });
        setIsSubmittingRun(false);

        pollingRef.current = window.setInterval(() => {
          void (async () => {
            try {
              const status = await nascenteApi.getSimulationRun(queued.id, false);
              if (status.status === 'completed') {
                stopPolling();
                const full = await nascenteApi.getSimulationRun(queued.id, true);
                setActiveRun(full);
                setCompareBaselineRunId(full.id);
                setPlayhead(0);
                setIsPlaying(full.frames.length > 1);
                const refreshed = await nascenteApi.getProjectDetail(created.id);
                setActiveProject(refreshed);
              } else if (status.status === 'failed') {
                stopPolling();
                setActiveRun(status);
              } else {
                setActiveRun(status);
              }
            } catch (pollError) {
              stopPolling();
              setGlobalError(
                pollError instanceof Error
                  ? pollError.message
                  : 'Erro ao acompanhar simulação inicial.',
              );
            }
          })();
        }, 450);
      } catch (error) {
        setIsSubmittingRun(false);
        setGlobalError(
          error instanceof Error ? error.message : 'Erro ao iniciar simulação automática.',
        );
      }
    }
  };

  const handleCreateEmptyProject = async (name: string, description: string) => {
    const created = await nascenteApi.createProject(name, description);
    await refreshProjectList();
    await loadProjectDetail(created.id);
  };

  const handleImportRelief = async (file: File) => {
    if (!activeProject) return;
    const content = await file.text();
    const updated = await nascenteApi.importReliefLayer(activeProject.id, {
      filename: file.name,
      content,
    });
    setActiveProject(updated);
  };

  const handleImportRivers = async (file: File) => {
    if (!activeProject) return;
    const content = await file.text();
    const updated = await nascenteApi.importRiversLayer(activeProject.id, {
      filename: file.name,
      content,
    });
    setActiveProject(updated);
  };

  const handleImportLandUse = async (file: File) => {
    if (!activeProject) return;
    const content = await file.text();
    const updated = await nascenteApi.importLandUseLayer(activeProject.id, {
      filename: file.name,
      content,
    });
    setActiveProject(updated);
  };

  const handleCreateRainfallScenario = async (payload: {
    name?: string;
    totalMillimeters: number;
    durationHours: number;
    distribution: RainfallDistribution;
  }) => {
    if (!activeProject) return;
    const created = await nascenteApi.createRainfallScenario(activeProject.id, payload);
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
    setSelectedScenarioId(created.id);
  };

  const handleDeleteRainfallScenario = async (scenarioId: string) => {
    if (!activeProject) return;
    await nascenteApi.deleteRainfallScenario(activeProject.id, scenarioId);
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
    if (selectedScenarioId === scenarioId) {
      setSelectedScenarioId(updated.rainfallScenarios[0]?.id ?? null);
    }
  };

  const handleCreateRestorationPlan = async (payload: {
    name?: string;
    targetLandUse: LandUseCode;
    targetCurveNumber: number;
    targetManningN: number;
    areaGeoJson: unknown;
  }) => {
    if (!activeProject) return;
    const created = await nascenteApi.createRestorationPlan(activeProject.id, payload);
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
    setSelectedRestorationPlanId(created.id);
  };

  const handleDeleteRestorationPlan = async (planId: string) => {
    if (!activeProject) return;
    await nascenteApi.deleteRestorationPlan(activeProject.id, planId);
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
    if (selectedRestorationPlanId === planId) {
      setSelectedRestorationPlanId(updated.restorationPlans[0]?.id ?? null);
    }
  };

  const enqueueAndTrackSimulation = useCallback(
    async (options: {
      restorationPlanId?: string | null;
      openComparisonOnComplete?: boolean;
    }) => {
      if (!activeProject || !selectedScenarioId) return;
      stopPolling();
      setIsPlaying(false);
      setIsSubmittingRun(true);
      setGlobalError(null);

      const matchingBaselineId =
        options.restorationPlanId
          ? (completedBaselineRuns.find((r) => r.rainfallScenarioId === selectedScenarioId)?.id ??
            completedBaselineRuns[0]?.id ??
            null)
          : null;

      try {
        const queued = await nascenteApi.enqueueSimulation(activeProject.id, {
          rainfallScenarioId: selectedScenarioId,
          restorationPlanId: options.restorationPlanId ?? null,
          baselineRunId: matchingBaselineId,
          physicsOptions,
        });
        setActiveRun({ ...queued, frames: [] });
        setIsSubmittingRun(false);

        pollingRef.current = window.setInterval(() => {
          void (async () => {
            try {
              const status = await nascenteApi.getSimulationRun(queued.id, false);
              if (status.status === 'completed') {
                stopPolling();
                const full = await nascenteApi.getSimulationRun(queued.id, true);
                setActiveRun(full);
                setPlayhead(0);
                setIsPlaying(full.frames.length > 1);
                const refreshed = await nascenteApi.getProjectDetail(activeProject.id);
                setActiveProject(refreshed);

                if (options.restorationPlanId) {
                  setCompareRestoredRunId(full.id);
                  if (matchingBaselineId) {
                    setCompareBaselineRunId(matchingBaselineId);
                  }
                  if (options.openComparisonOnComplete && matchingBaselineId) {
                    setActiveStep('comparison');
                  }
                } else {
                  setCompareBaselineRunId(full.id);
                }
              } else if (status.status === 'failed') {
                stopPolling();
                setActiveRun(status);
              } else {
                setActiveRun(status);
              }
            } catch (pollError) {
              stopPolling();
              setGlobalError(
                pollError instanceof Error
                  ? pollError.message
                  : 'Erro ao acompanhar progresso da simulação.',
              );
            }
          })();
        }, 450);
      } catch (error) {
        setIsSubmittingRun(false);
        setGlobalError(
          error instanceof Error ? error.message : 'Não foi possível iniciar a simulação.',
        );
      }
    },
    [activeProject, selectedScenarioId, completedBaselineRuns, physicsOptions, stopPolling],
  );

  const waitForRunCompletion = useCallback(
    async (runId: string): Promise<SimulationRunDetailDto> => {
      for (let attempt = 0; attempt < 180; attempt++) {
        const status = await nascenteApi.getSimulationRun(runId, false);
        setActiveRun(status);
        if (status.status === 'completed') {
          return nascenteApi.getSimulationRun(runId, true);
        }
        if (status.status === 'failed') {
          throw new Error(status.errorMessage ?? 'Falha na execução da simulação.');
        }
        await new Promise((resolve) => window.setTimeout(resolve, 400));
      }
      throw new Error('Tempo limite excedido aguardando a simulação.');
    },
    [],
  );

  const runBaselineAndRestoredComparison = useCallback(
    async (planId: string) => {
      if (!activeProject || !selectedScenarioId) return;
      stopPolling();
      setIsPlaying(false);
      setIsSubmittingRun(true);
      setGlobalError(null);

      try {
        let baseRunId =
          completedBaselineRuns.find((r) => r.rainfallScenarioId === selectedScenarioId)?.id ??
          completedBaselineRuns[0]?.id ??
          null;

        if (!baseRunId) {
          const queuedBase = await nascenteApi.enqueueSimulation(activeProject.id, {
            rainfallScenarioId: selectedScenarioId,
            restorationPlanId: null,
            physicsOptions,
          });
          setActiveRun({ ...queuedBase, frames: [] });
          const baseDone = await waitForRunCompletion(queuedBase.id);
          baseRunId = baseDone.id;
        }

        const queuedRest = await nascenteApi.enqueueSimulation(activeProject.id, {
          rainfallScenarioId: selectedScenarioId,
          restorationPlanId: planId,
          baselineRunId: baseRunId,
          physicsOptions,
        });
        setActiveRun({ ...queuedRest, frames: [] });
        const restDone = await waitForRunCompletion(queuedRest.id);

        const refreshed = await nascenteApi.getProjectDetail(activeProject.id);
        setActiveProject(refreshed);
        setActiveRun(restDone);
        setCompareBaselineRunId(baseRunId);
        setCompareRestoredRunId(restDone.id);
        setActiveStep('comparison');
      } catch (error) {
        setGlobalError(
          error instanceof Error ? error.message : 'Erro ao executar comparação antes/depois.',
        );
      } finally {
        setIsSubmittingRun(false);
      }
    },
    [
      activeProject,
      selectedScenarioId,
      completedBaselineRuns,
      physicsOptions,
      stopPolling,
      waitForRunCompletion,
    ],
  );

  const handleRunPrimarySimulation = useCallback(() => {
    if (activeStep === 'reforestation' && selectedRestorationPlanId) {
      return runBaselineAndRestoredComparison(selectedRestorationPlanId);
    }
    return enqueueAndTrackSimulation({ restorationPlanId: null });
  }, [
    activeStep,
    selectedRestorationPlanId,
    runBaselineAndRestoredComparison,
    enqueueAndTrackSimulation,
  ]);

  const handlePlaceStructureAtPoint = useCallback(
    async (point: [number, number]) => {
      if (!activeProject || !placingStructureType) return;
      try {
        await nascenteApi.createHydraulicStructure(activeProject.id, {
          structureType: placingStructureType,
          geoJson: { type: 'Point', coordinates: point },
          params:
            placingStructureType === 'storm_drain'
              ? { capacityM3PerSec: structureDraftParams.capacityM3PerSec }
              : placingStructureType === 'bridge'
                ? { conveyanceFactor: structureDraftParams.conveyanceFactor }
                : { crestHeightMeters: structureDraftParams.crestHeightMeters },
        });
        const updated = await nascenteApi.getProjectDetail(activeProject.id);
        setActiveProject(updated);
      } catch (error) {
        setGlobalError(
          error instanceof Error ? error.message : 'Erro ao posicionar estrutura hidráulica.',
        );
      }
    },
    [activeProject, placingStructureType, structureDraftParams],
  );

  const handleCreateAutoUrbanDrains = async (capacityM3PerSec: number) => {
    if (!activeProject) return;
    await nascenteApi.createAutoUrbanStormDrains(activeProject.id, capacityM3PerSec);
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
  };

  const handleDeleteStructure = async (structureId: string) => {
    if (!activeProject) return;
    await nascenteApi.deleteHydraulicStructure(activeProject.id, structureId);
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
  };

  const handleCalibrateCsv = async (payload: {
    stationName: string;
    filename: string;
    csvContent: string;
  }) => {
    if (!activeProject || !selectedScenarioId) return;
    await nascenteApi.calibrateProject(activeProject.id, {
      rainfallScenarioId: selectedScenarioId,
      ...payload,
    });
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
  };

  const handleClearCalibration = async () => {
    if (!activeProject) return;
    await nascenteApi.clearProjectCalibration(activeProject.id);
    const updated = await nascenteApi.getProjectDetail(activeProject.id);
    setActiveProject(updated);
  };

  const handleExportHecRas = async () => {
    if (!activeProject) return;
    const bundle = await nascenteApi.exportHecRasPackage(
      activeProject.id,
      selectedScenarioId ?? undefined,
    );
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nascente-hec-ras-2d-${activeProject.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddDraftPoint = useCallback((point: [number, number]) => {
    setDraftPolygonPoints((prev) => [...prev, point]);
  }, []);

  const handleToggleLayer = (layer: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  const canSimulate = Boolean(
    activeProject?.grid &&
      activeProject.elevationMeters &&
      activeProject.landUseGrid &&
      selectedScenarioId,
  );
  const isSimulating =
    isSubmittingRun || activeRun?.status === 'queued' || activeRun?.status === 'running';

  const comparedRestorationGeometry = useMemo(() => {
    if (!activeProject || !compareRestoredDetail?.restorationPlanId) return null;
    const plan = activeProject.restorationPlans.find(
      (p) => p.id === compareRestoredDetail.restorationPlanId,
    );
    return plan?.areaGeoJson ?? null;
  }, [activeProject, compareRestoredDetail?.restorationPlanId]);

  const stepPanelContent = (
    <>
      {globalError && (
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
          <p className="font-semibold">Atenção</p>
          <p className="mt-0.5">{globalError}</p>
        </div>
      )}

      {(activeStep === 'area' || activeStep === 'rain') && (
        <WeatherForecastCard
          weather={weather}
          loading={weatherLoading}
          error={weatherError}
          rainCloudsEnabled={layers.rainClouds}
          canSimulateForecast={Boolean(
            activeProject?.grid && activeProject.elevationMeters && activeProject.landUseGrid,
          )}
          isSimulating={isSimulating}
          onRefresh={() => void fetchWeather()}
          onToggleRainClouds={() =>
            setLayers((prev) => ({ ...prev, rainClouds: !prev.rainClouds }))
          }
          onSimulateWithForecast={handleSimulateWithForecast}
        />
      )}

      {activeStep === 'area' && (
        <AreaStepPanel
          project={activeProject}
          loadingProject={loadingProject}
          isPickingRealTerrain={isPickingRealTerrain}
          realTerrainCenter={realTerrainCenter}
          realTerrainSizeMeters={realTerrainSizeMeters}
          onStartPickingRealTerrain={() => {
            setView3D(false);
            setIsDrawingRestoration(false);
            setIsPickingRealTerrain(true);
            setLayers((prev) => ({ ...prev, basemap: true }));
            if (realTerrainCenter) {
              setFlyToTarget({
                lng: realTerrainCenter[0],
                lat: realTerrainCenter[1],
                zoom: 13.4,
                key: Date.now(),
              });
            }
          }}
          onCancelPickingRealTerrain={() => setIsPickingRealTerrain(false)}
          onSelectRealTerrainCenter={(lngLat, label) => {
            setRealTerrainCenter(lngLat);
            setRealTerrainLabel(label ?? null);
            setFlyToTarget({
              lng: lngLat[0],
              lat: lngLat[1],
              zoom: 13.6,
              key: Date.now(),
            });
          }}
          onChangeRealTerrainSize={setRealTerrainSizeMeters}
          onLoadRealTerrain={handleLoadRealTerrain}
          onCreateFictionalSample={handleCreateFictionalSample}
          onCreateEmptyProject={handleCreateEmptyProject}
          onImportRelief={handleImportRelief}
          onImportRivers={handleImportRivers}
          onImportLandUse={handleImportLandUse}
          onClearSelection={handleClearActiveProject}
          onDeleteProject={handleDeleteActiveProject}
          onNextStep={() => {
            setIsPickingRealTerrain(false);
            setActiveStep('rain');
          }}
          onGoToReforestation={() => {
            setIsPickingRealTerrain(false);
            setActiveStep('reforestation');
          }}
        />
      )}

      {activeStep === 'rain' && (
        <RainStepPanel
          scenarios={activeProject?.rainfallScenarios ?? []}
          selectedScenarioId={selectedScenarioId}
          canSimulate={canSimulate}
          isSimulating={isSimulating}
          onSelectScenario={setSelectedScenarioId}
          onCreateScenario={handleCreateRainfallScenario}
          onDeleteScenario={handleDeleteRainfallScenario}
          onRunSimulation={() => enqueueAndTrackSimulation({ restorationPlanId: null })}
        />
      )}

      {activeStep === 'reforestation' && (
        <ReforestationStepPanel
          grid={activeProject?.grid ?? null}
          isFictionalSample={Boolean(activeProject?.isFictionalSample)}
          plans={activeProject?.restorationPlans ?? []}
          selectedPlanId={selectedRestorationPlanId}
          isDrawing={isDrawingRestoration}
          draftPoints={draftPolygonPoints}
          canSimulateRestored={canSimulate}
          isSimulating={isSimulating}
          onStartDrawing={() => {
            setDraftPolygonPoints([]);
            setIsDrawingRestoration(true);
            setMobileSheetOpen(false);
          }}
          onCancelDrawing={() => {
            setIsDrawingRestoration(false);
            setDraftPolygonPoints([]);
          }}
          onUndoPoint={() => setDraftPolygonPoints((prev) => prev.slice(0, -1))}
          onClearDraft={() => setDraftPolygonPoints([])}
          onSelectPlan={setSelectedRestorationPlanId}
          onCreatePlan={handleCreateRestorationPlan}
          onDeletePlan={handleDeleteRestorationPlan}
          onSimulateWithPlan={(planId) => runBaselineAndRestoredComparison(planId)}
        />
      )}

      {activeStep === 'comparison' && (
        <ComparisonStepPanel
          baselineRuns={completedBaselineRuns}
          restoredRuns={completedRestoredRuns}
          restorationPlans={activeProject?.restorationPlans ?? []}
          selectedBaselineRunId={compareBaselineRunId}
          selectedRestoredRunId={compareRestoredRunId}
          comparisonData={comparisonData}
          loadingComparison={loadingComparison}
          canRunAutoComparison={Boolean(
            canSimulate && (selectedRestorationPlanId ?? activeProject?.restorationPlans[0]?.id),
          )}
          isSimulating={isSimulating}
          onSelectBaselineRun={setCompareBaselineRunId}
          onSelectRestoredRun={setCompareRestoredRunId}
          onRunAutoComparison={() => {
            const planId =
              selectedRestorationPlanId ?? activeProject?.restorationPlans[0]?.id ?? '';
            return runBaselineAndRestoredComparison(planId);
          }}
          onGoToRain={() => setActiveStep('rain')}
          onGoToReforestation={() => setActiveStep('reforestation')}
        />
      )}

      {activeStep === 'engineering' && (
        <EngineeringStepPanel
          project={activeProject}
          selectedScenarioId={selectedScenarioId}
          physicsOptions={physicsOptions}
          placingStructureType={placingStructureType}
          structureDraftParams={structureDraftParams}
          isSimulating={isSimulating}
          onChangePhysicsOptions={setPhysicsOptions}
          onChangeStructureDraftParams={setStructureDraftParams}
          onStartPlacingStructure={(type) => {
            setIsDrawingRestoration(false);
            setIsPickingRealTerrain(false);
            setPlacingStructureType(type);
          }}
          onCreateAutoUrbanDrains={handleCreateAutoUrbanDrains}
          onDeleteStructure={handleDeleteStructure}
          onCalibrateCsv={handleCalibrateCsv}
          onClearCalibration={handleClearCalibration}
          onExportHecRas={handleExportHecRas}
          onRunSimulation={() => enqueueAndTrackSimulation({ restorationPlanId: null })}
        />
      )}

      {activeStep !== 'comparison' && (
        <ResultsCards
          run={activeRun}
          isSubmitting={isSubmittingRun}
          onRetry={() => void handleRunPrimarySimulation()}
          onOpenModelInfo={() => setModelModalOpen(true)}
          onGoToReforestation={() => setActiveStep('reforestation')}
        />
      )}

      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            <Server className="h-3.5 w-3.5 text-[var(--forest-primary)]" />
            Status dos Serviços
          </h3>
          <button
            type="button"
            onClick={() => void fetchHealthAndProjects()}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3 w-3 ${healthLoading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        {healthLoading && (
          <div className="space-y-2">
            <div className="h-8 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
            <div className="h-8 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
          </div>
        )}

        {!healthLoading && healthError && (
          <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
            <p className="font-semibold">API indisponível</p>
            <p className="mt-1 text-[11px]">{healthError}</p>
            <p className="mt-2 font-mono text-[10px] opacity-80">npm run dev:api</p>
          </div>
        )}

        {!healthLoading && health && (
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-[var(--bg-card)] px-3 py-2">
              <span className="flex items-center gap-2 font-medium">
                <Database className="h-3.5 w-3.5 text-[var(--water-primary)]" />
                PostgreSQL + PostGIS
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  health.dependencies.postgres.status === 'up'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {health.dependencies.postgres.status === 'up' ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-[var(--bg-card)] px-3 py-2">
              <span className="font-medium">Redis (BullMQ)</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  health.dependencies.redis.status === 'up'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {health.dependencies.redis.status === 'up' ? 'Online' : 'Offline'}
              </span>
            </div>
          </div>
        )}
      </section>
    </>
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-primary)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/12 px-4 py-1.5 text-[11px] text-amber-950 dark:text-amber-100">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{EDUCATIONAL_DISCLAIMER.shortNotice}</span>
        </div>
        <button
          type="button"
          onClick={() => setModelModalOpen(true)}
          className="inline-flex items-center gap-1 font-semibold underline decoration-amber-600/60 underline-offset-2 hover:text-amber-700 dark:hover:text-amber-300"
        >
          <Info className="h-3.5 w-3.5" />
          Premissas e limitações
        </button>
      </div>

      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4">
        <div className="flex items-center gap-3">
          <NascenteLogo className="h-9 w-9" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                {PROJECT_BRAND.name}
              </h1>
              <span className="hidden rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--forest-primary)] sm:inline-block">
                {activeProject?.calibrationParams?.isCalibrated
                  ? `Calibrado (NSE ${activeProject.calibrationParams.nse.toFixed(2)})`
                  : 'Saint-Venant 2D'}
              </span>
            </div>
            <p className="hidden text-[11px] text-[var(--text-secondary)] sm:block">
              {PROJECT_BRAND.slogan}
            </p>
          </div>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <span className="text-xs text-[var(--text-secondary)]">Projeto:</span>
          <select
            value={activeProject?.id ?? '__clear__'}
            onChange={(e) => {
              const id = e.target.value;
              if (id === '__clear__') {
                handleClearActiveProject();
              } else if (id) {
                void loadProjectDetail(id);
              }
            }}
            aria-label="Selecionar projeto"
            className="max-w-xs rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <option value="__clear__">Mapa livre (nenhuma área selecionada)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
            title={darkMode ? 'Modo claro' : 'Modo escuro'}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            disabled={!canSimulate || isSimulating}
            onClick={() => void handleRunPrimarySimulation()}
            title={
              canSimulate
                ? 'Executar simulação na fila BullMQ'
                : 'Carregue relevo, uso do solo e selecione uma chuva para simular'
            }
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--forest-primary)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSimulating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            {isSimulating ? 'Simulando...' : 'Simular'}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside
          aria-label="Etapas do fluxo"
          className="hidden w-52 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 md:flex"
        >
          <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Fluxo
          </p>
          <nav className="space-y-1.5">
            {WORKFLOW_STEPS.map((step, index) => {
              const Icon = step.icon;
              const isActive = activeStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    if (step.id !== 'reforestation') {
                      setIsDrawingRestoration(false);
                    }
                    if (step.id !== 'area') {
                      setIsPickingRealTerrain(false);
                    }
                    if (step.id !== 'engineering') {
                      setPlacingStructureType(null);
                    }
                    setActiveStep(step.id);
                  }}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                    isActive
                      ? 'bg-[var(--forest-primary)] text-white shadow-sm'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                  }`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold">
                      {index + 1}. {step.label}
                    </div>
                    <div
                      className={`text-[11px] ${
                        isActive ? 'text-emerald-100' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {step.shortDesc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          <div className="mt-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[11px] text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">Motor Desacoplado</p>
            <p className="mt-1">
              Arquitetura preparada para evoluir de SCS-CN em grade para HEC-RAS 2D.
            </p>
          </div>
        </aside>

        <main className="relative min-w-0 flex-1">
          {isComparisonMapActive && activeProject ? (
            <ComparisonMapCanvas
              darkMode={darkMode}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              project={activeProject}
              baselineFrames={compareBaselineDetail?.frames ?? []}
              restoredFrames={compareRestoredDetail?.frames ?? []}
              playhead={playhead}
              animationPhase={animationPhase}
              restorationGeometry={comparedRestorationGeometry}
            />
          ) : (
            <MapCanvas
              darkMode={darkMode}
              view3D={view3D}
              onToggleView3D={setView3D}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              project={isPickingRealTerrain ? null : activeProject}
              frames={isPickingRealTerrain ? [] : (activeRun?.frames ?? [])}
              playhead={playhead}
              animationPhase={animationPhase}
              isPlaying={isPlaying}
              selectedRestorationPlanId={selectedRestorationPlanId}
              isDrawingRestoration={isDrawingRestoration}
              draftPolygonPoints={draftPolygonPoints}
              onAddDraftPoint={handleAddDraftPoint}
              isPickingRealTerrain={isPickingRealTerrain}
              realTerrainCenter={realTerrainCenter}
              realTerrainLabel={realTerrainLabel}
              realTerrainSizeMeters={realTerrainSizeMeters}
              isLoadingRealTerrain={isLoadingRealTerrain}
              radarTileUrlTemplate={weather?.radarTileUrlTemplate ?? null}
              radarFrames={weather?.radarFrames ?? []}
              placingStructureType={placingStructureType}
              onPlaceStructureAtPoint={(pt) => void handlePlaceStructureAtPoint(pt)}
              onPickRealTerrainCenter={(point) => {
                setRealTerrainCenter(point);
                setRealTerrainLabel(`${point[1].toFixed(4)}, ${point[0].toFixed(4)}`);
              }}
              onSearchSelectLocation={({ lng, lat, label }) => {
                setView3D(false);
                setIsDrawingRestoration(false);
                setIsPickingRealTerrain(true);
                setLayers((prev) => ({ ...prev, basemap: true }));
                setRealTerrainCenter([lng, lat]);
                setRealTerrainLabel(label);
                setFlyToTarget({ lng, lat, zoom: 13.6, key: Date.now() });
                setActiveStep('area');
              }}
              onAnalyzeSelectedTerrain={async () => {
                if (!realTerrainCenter) return;
                try {
                  await handleLoadRealTerrain({
                    name: realTerrainLabel ?? undefined,
                    centerLng: realTerrainCenter[0],
                    centerLat: realTerrainCenter[1],
                    sizeMeters: realTerrainSizeMeters,
                  });
                } catch (error) {
                  setGlobalError(
                    error instanceof Error
                      ? error.message
                      : 'Não foi possível carregar o terreno real selecionado.',
                  );
                }
              }}
              onCancelPickingRealTerrain={() => {
                setIsPickingRealTerrain(false);
                setRealTerrainLabel(null);
              }}
              flyToTarget={flyToTarget}
            />
          )}
        </main>

        <aside className="hidden w-88 shrink-0 flex-col gap-4 overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 lg:flex">
          {stepPanelContent}
        </aside>
      </div>

      <MobileBottomSheet
        open={mobileSheetOpen}
        onToggleOpen={() => setMobileSheetOpen((prev) => !prev)}
        activeStep={activeStep}
        steps={WORKFLOW_STEPS}
        onSelectStep={(step) => {
          if (step !== 'reforestation') {
            setIsDrawingRestoration(false);
          }
          if (step !== 'area') {
            setIsPickingRealTerrain(false);
          }
          setActiveStep(step);
        }}
      >
        {stepPanelContent}
      </MobileBottomSheet>

      <TimelineBar
        frames={timelineFrames}
        playhead={playhead}
        isPlaying={isPlaying}
        speed={playbackSpeed}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        onSeek={(nextPlayhead) => {
          setIsPlaying(false);
          setPlayhead(nextPlayhead);
        }}
        onChangeSpeed={setPlaybackSpeed}
      />

      <ModelInfoModal
        open={modelModalOpen}
        onClose={() => setModelModalOpen(false)}
        engine={health?.simulationEngine}
      />
    </div>
  );
}
