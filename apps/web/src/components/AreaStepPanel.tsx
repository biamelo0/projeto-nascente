import { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  FileUp,
  FlaskConical,
  FolderPlus,
  Globe2,
  Loader2,
  MapPin,
  Mountain,
  Search,
  Trash2,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import type { GeocodeResultDto, ProjectDetailDto } from '@nascente/shared-types';
import { nascenteApi } from '../services/api';
import { summarizeLandUseComposition } from '../utils/map-rendering';
import { computeTerrainDiagnostics } from '../utils/terrain-diagnostics';

interface AreaStepPanelProps {
  project: ProjectDetailDto | null;
  loadingProject: boolean;
  isPickingRealTerrain: boolean;
  realTerrainCenter: [number, number] | null;
  realTerrainSizeMeters: number;
  onStartPickingRealTerrain: () => void;
  onCancelPickingRealTerrain: () => void;
  onSelectRealTerrainCenter: (lngLat: [number, number], label?: string) => void;
  onChangeRealTerrainSize: (sizeMeters: number) => void;
  onLoadRealTerrain: (payload: {
    name?: string;
    centerLat: number;
    centerLng: number;
    sizeMeters: number;
  }) => Promise<void>;
  onCreateFictionalSample: () => Promise<void>;
  onCreateEmptyProject: (name: string, description: string) => Promise<void>;
  onImportRelief: (file: File) => Promise<void>;
  onImportRivers: (file: File) => Promise<void>;
  onImportLandUse: (file: File) => Promise<void>;
  onClearSelection: () => void;
  onDeleteProject: () => Promise<void>;
  onNextStep: () => void;
  onGoToReforestation: () => void;
}

const REAL_BRAZIL_PRESETS: Array<{
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
}> = [
  {
    label: 'Petrópolis (RJ)',
    subtitle: 'Vale do Rio Quitandinha',
    lat: -22.5112,
    lng: -43.1855,
  },
  {
    label: 'Blumenau (SC)',
    subtitle: 'Ribeirão Garcia',
    lat: -26.9295,
    lng: -49.0665,
  },
  {
    label: 'Serra da Cantareira (SP)',
    subtitle: 'Córrego Engordador',
    lat: -23.4385,
    lng: -46.6345,
  },
  {
    label: 'São Sebastião (SP)',
    subtitle: 'Barra do Sahy',
    lat: -23.7705,
    lng: -45.6915,
  },
];

export function AreaStepPanel({
  project,
  loadingProject,
  isPickingRealTerrain,
  realTerrainCenter,
  realTerrainSizeMeters,
  onStartPickingRealTerrain,
  onCancelPickingRealTerrain,
  onSelectRealTerrainCenter,
  onChangeRealTerrainSize,
  onLoadRealTerrain,
  onCreateFictionalSample,
  onCreateEmptyProject,
  onImportRelief,
  onImportRivers,
  onImportLandUse,
  onClearSelection,
  onDeleteProject,
  onNextStep,
  onGoToReforestation,
}: AreaStepPanelProps) {
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [showManualImport, setShowManualImport] = useState(false);
  const [realTerrainName, setRealTerrainName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResultDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reliefInputRef = useRef<HTMLInputElement | null>(null);
  const riversInputRef = useRef<HTMLInputElement | null>(null);
  const landUseInputRef = useRef<HTMLInputElement | null>(null);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusyAction(label);
    setErrorMsg(null);
    try {
      await fn();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Falha ao executar operação.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSearchPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setSearching(true);
    setErrorMsg(null);
    try {
      const results = await nascenteApi.geocodeLocation(searchQuery);
      setSearchResults(results);
      if (results.length === 0) {
        setErrorMsg('Nenhum local encontrado no Brasil para essa busca.');
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Erro na busca de endereço.');
    } finally {
      setSearching(false);
    }
  };

  const handleConfirmRealTerrain = async () => {
    if (!realTerrainCenter) {
      setErrorMsg('Clique em um ponto no mapa ou escolha um local acima.');
      return;
    }
    await runAction('real-terrain', async () => {
      await onLoadRealTerrain({
        name: realTerrainName.trim() || undefined,
        centerLng: realTerrainCenter[0],
        centerLat: realTerrainCenter[1],
        sizeMeters: realTerrainSizeMeters,
      });
      setRealTerrainName('');
      setSearchResults([]);
    });
  };

  const handleCreateProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await runAction('create', async () => {
      await onCreateEmptyProject(newName.trim(), newDesc.trim());
      setNewName('');
      setNewDesc('');
      setShowNewForm(false);
    });
  };

  if (loadingProject) {
    return (
      <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="h-5 w-40 animate-pulse rounded bg-[var(--bg-muted)]" />
        <div className="h-20 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
        <div className="h-12 animate-pulse rounded-lg bg-[var(--bg-muted)]" />
      </div>
    );
  }

  const reliefLayer = project?.layers.find((l) => l.layerType === 'relief');
  const riversLayer = project?.layers.find((l) => l.layerType === 'rivers');
  const landUseLayer = project?.layers.find((l) => l.layerType === 'land_use');
  const isReadyForRain = Boolean(project?.grid && project.elevationMeters && project.landUseGrid);
  const composition = project?.landUseGrid
    ? summarizeLandUseComposition(project.landUseGrid)
    : [];
  const diagnostics = computeTerrainDiagnostics(project);

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-900 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isPickingRealTerrain && (
        <section className="space-y-3 rounded-xl border border-sky-500/40 bg-sky-500/8 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
                Dados Abertos Reais • SRTM + OpenStreetMap
              </span>
              <h2 className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                Escolher terreno real no mapa
              </h2>
            </div>
            <button
              type="button"
              onClick={onCancelPickingRealTerrain}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label="Fechar seleção de terreno real"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Busque uma cidade/bairro ou clique diretamente em qualquer ponto do mapa para baixar o
            relevo real (SRTM/Terrarium) e os rios/uso do solo reais do OpenStreetMap.
          </p>

          <form onSubmit={handleSearchPlace} className="flex gap-1.5">
            <input
              type="text"
              placeholder="Cidade, bairro, região ou rio (ex: Rio Itajaí)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--water-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--water-primary)] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-55"
            >
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5">
              {searchResults.map((item) => (
                <button
                  key={`${item.lat}-${item.lng}-${item.displayName}`}
                  type="button"
                  onClick={() => {
                    const shortName = item.displayName.split(',').slice(0, 2).join(', ');
                    setRealTerrainName(shortName);
                    onSelectRealTerrainCenter([item.lng, item.lat], shortName);
                    setSearchResults([]);
                  }}
                  className="flex w-full items-start gap-1.5 rounded-md px-2 py-1.5 text-left text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--water-primary)]" />
                  <span className="line-clamp-2">{item.displayName}</span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-[var(--text-primary)]">
              Atalhos de terrenos reais no Brasil
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {REAL_BRAZIL_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setRealTerrainName(`${preset.label} — ${preset.subtitle}`);
                    onSelectRealTerrainCenter([preset.lng, preset.lat], preset.label);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2 text-left transition hover:border-[var(--water-primary)]"
                >
                  <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                    {preset.label}
                  </div>
                  <div className="truncate text-[10px] text-[var(--text-secondary)]">
                    {preset.subtitle}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-primary)]">Tamanho do recorte</span>
              <span className="font-mono font-bold text-[var(--water-primary)]">
                {(realTerrainSizeMeters / 1000).toFixed(1)} × {(realTerrainSizeMeters / 1000).toFixed(1)} km
              </span>
            </div>
            <input
              type="range"
              min={800}
              max={3600}
              step={200}
              value={realTerrainSizeMeters}
              onChange={(e) => onChangeRealTerrainSize(Number(e.target.value))}
              className="w-full accent-[#0e7490]"
            />
          </div>

          <input
            type="text"
            placeholder="Nome do projeto (opcional)"
            value={realTerrainName}
            onChange={(e) => setRealTerrainName(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--water-primary)] focus:outline-none"
          />

          {realTerrainCenter && (
            <div className="rounded-lg bg-[var(--bg-card)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
              Centro selecionado: {realTerrainCenter[1].toFixed(5)}, {realTerrainCenter[0].toFixed(5)}
            </div>
          )}

          <button
            type="button"
            disabled={!realTerrainCenter || busyAction !== null}
            onClick={() => void handleConfirmRealTerrain()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {busyAction === 'real-terrain' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Globe2 className="h-4 w-4" />
            )}
            {busyAction === 'real-terrain'
              ? 'Baixando relevo SRTM, OSM e simulando...'
              : 'Analisar Terreno Real e Ver Onde Alaga'}
          </button>
        </section>
      )}

      {!project ? (
        <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
            Etapa 1 • Área de Estudo
          </span>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Escolha um terreno real ou importe arquivos
          </h2>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Carregue dados reais de elevação (SRTM) e hidrografia/uso do solo (OpenStreetMap) de
            qualquer ponto do mapa, importe seus próprios arquivos GIS ou use o exemplo fictício.
          </p>

          {!isPickingRealTerrain && (
            <button
              type="button"
              onClick={onStartPickingRealTerrain}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)]"
            >
              <Globe2 className="h-4 w-4" />
              Escolher Terreno Real no Mapa (SRTM + OSM)
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowNewForm((prev) => !prev)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
          >
            <FolderPlus className="h-4 w-4 text-[var(--water-primary)]" />
            Criar projeto e importar arquivos GIS
          </button>

          {showNewForm && (
            <form onSubmit={handleCreateProjectSubmit} className="space-y-2.5 pt-1">
              <input
                type="text"
                required
                placeholder="Nome da microbacia"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--forest-primary)] focus:outline-none"
              />
              <textarea
                rows={2}
                placeholder="Descrição opcional"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--forest-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="w-full rounded-lg bg-[var(--water-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
              >
                {busyAction === 'create' ? 'Criando...' : 'Criar Projeto'}
              </button>
            </form>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction('sample', onCreateFictionalSample)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/8 px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-500/15 disabled:opacity-60 dark:text-amber-200"
          >
            {busyAction === 'sample' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FlaskConical className="h-4 w-4" />
            )}
            Carregar Microbacia Exemplo (Dados Fictícios)
          </button>
        </section>
      ) : (
        <>
          <section className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--water-primary)]">
                  Etapa 1 • Área Carregada
                </span>
                <h2 className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                  {project.name}
                </h2>
              </div>
              {project.isFictionalSample ? (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  Fictício
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Terreno Real
                </span>
              )}
            </div>

            {project.description && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {project.description}
              </p>
            )}

            {project.grid && (
              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div className="text-[10px] text-[var(--text-secondary)]">Grade</div>
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {project.grid.rows}×{project.grid.cols}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div className="text-[10px] text-[var(--text-secondary)]">Célula</div>
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {project.grid.cellSizeMeters} m
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div className="text-[10px] text-[var(--text-secondary)]">Área Total</div>
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {(
                      (project.grid.rows *
                        project.grid.cols *
                        project.grid.cellSizeMeters *
                        project.grid.cellSizeMeters) /
                      10000
                    ).toFixed(1)}{' '}
                    ha
                  </div>
                </div>
              </div>
            )}

            {!isPickingRealTerrain && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={onStartPickingRealTerrain}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-900 transition hover:bg-sky-500/18 dark:text-sky-200"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Escolher outro terreno real no mapa (SRTM + OSM)
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar seleção
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runAction('delete-project', onDeleteProject)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/35 bg-red-500/8 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 transition hover:bg-red-500/15 disabled:opacity-55 dark:text-red-300"
                  >
                    {busyAction === 'delete-project' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Excluir área
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
                Fontes de Dados Carregadas
              </h3>
              {isReadyForRain && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Pronto
                </span>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                    <Mountain className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Relevo (MDT)
                  </div>
                  <p className="truncate text-[10px] text-[var(--text-secondary)]">
                    {reliefLayer
                      ? reliefLayer.sourceFilename.includes('terrarium')
                        ? 'SRTM / Copernicus (AWS Terrarium DEM)'
                        : reliefLayer.sourceFilename
                      : 'Ainda não carregado'}
                  </p>
                </div>
                {reliefLayer ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <span className="text-[10px] font-semibold text-amber-600">Pendente</span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                    <Waves className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Hidrografia (Rios)
                  </div>
                  <p className="truncate text-[10px] text-[var(--text-secondary)]">
                    {riversLayer
                      ? riversLayer.sourceFilename.includes('openstreetmap')
                        ? 'OpenStreetMap (Overpass API)'
                        : riversLayer.sourceFilename
                      : 'Opcional / não carregado'}
                  </p>
                </div>
                {riversLayer ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <span className="text-[10px] text-[var(--text-secondary)]">Opcional</span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                    <Trees className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Uso do Solo
                  </div>
                  <p className="truncate text-[10px] text-[var(--text-secondary)]">
                    {landUseLayer
                      ? landUseLayer.sourceFilename.includes('sentinel2')
                        ? 'Satélite Sentinel-2 10m (100% real) + OSM'
                        : landUseLayer.sourceFilename.includes('openstreetmap')
                          ? 'OpenStreetMap (Overpass API)'
                          : landUseLayer.sourceFilename
                      : 'Ainda não carregado'}
                  </p>
                </div>
                {landUseLayer ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <span className="text-[10px] font-semibold text-amber-600">Pendente</span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowManualImport((prev) => !prev)}
              className="flex w-full items-center justify-between rounded-lg border border-dashed border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              <span>Avançado: substituir por arquivos GIS locais</span>
              {showManualImport || !isReadyForRain ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            <input
              ref={reliefInputRef}
              type="file"
              accept=".asc,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runAction('relief', () => onImportRelief(file));
                e.target.value = '';
              }}
            />
            <input
              ref={riversInputRef}
              type="file"
              accept=".geojson,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runAction('rivers', () => onImportRivers(file));
                e.target.value = '';
              }}
            />
            <input
              ref={landUseInputRef}
              type="file"
              accept=".geojson,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runAction('landuse', () => onImportLandUse(file));
                e.target.value = '';
              }}
            />

            {(showManualImport || !isReadyForRain) && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => reliefInputRef.current?.click()}
                  className="inline-flex flex-col items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-2 text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
                >
                  {busyAction === 'relief' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  Relevo (.asc)
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => riversInputRef.current?.click()}
                  className="inline-flex flex-col items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-2 text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
                >
                  {busyAction === 'rivers' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5 text-sky-600" />
                  )}
                  Rios (.geojson)
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null || !project.grid}
                  onClick={() => landUseInputRef.current?.click()}
                  className="inline-flex flex-col items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-2 text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busyAction === 'landuse' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  Solo (.geojson)
                </button>
              </div>
            )}
          </section>

          {composition.length > 0 && (
            <section className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
                Cobertura do Solo (CN)
              </h3>
              <div className="space-y-1.5">
                {composition.map((item) => (
                  <div key={item.code} className="space-y-0.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate text-[var(--text-primary)]">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs border border-black/15"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.label}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-secondary)]">
                        {item.percent.toFixed(0)}% • CN {item.curveNumber}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${item.percent}%`, backgroundColor: item.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {diagnostics && (
            <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Diagnóstico e Riscos da Área
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    diagnostics.susceptibilityLevel === 'Alta'
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                      : diagnostics.susceptibilityLevel === 'Moderada'
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  Suscetibilidade {diagnostics.susceptibilityLevel}
                </span>
              </div>

              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {diagnostics.susceptibilitySummary}
              </p>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
                  <div className="text-[10px] text-[var(--text-secondary)]">Altitude (SRTM)</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-[var(--text-primary)]">
                    {diagnostics.minElevationM.toFixed(0)}–{diagnostics.maxElevationM.toFixed(0)} m
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    Desnível: {diagnostics.reliefDropM.toFixed(0)} m
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
                  <div className="text-[10px] text-[var(--text-secondary)]">Declividade</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-[var(--text-primary)]">
                    Média {diagnostics.meanSlopePercent.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    Máx: {diagnostics.maxSlopePercent.toFixed(0)}%
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
                  <div className="text-[10px] text-[var(--text-secondary)]">CN Médio / Vegetação</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-[var(--text-primary)]">
                    CN {diagnostics.weightedAverageCn.toFixed(0)}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    {diagnostics.forestPercent.toFixed(0)}% mata •{' '}
                    {diagnostics.imperviousPercent.toFixed(0)}% urbano
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
                  <div className="text-[10px] text-[var(--text-secondary)]">Potencial de Restauro</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-[var(--forest-primary)]">
                    {diagnostics.restorableHectares.toFixed(1)} ha
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    {diagnostics.restorablePercent.toFixed(0)}% da área
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-[11px]">
                <div className="font-semibold text-[var(--text-primary)]">
                  Hidrografia mapeada ({diagnostics.riverFeatureCount} trechos)
                </div>
                {diagnostics.namedRivers.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {diagnostics.namedRivers.map((river) => (
                      <span
                        key={river}
                        className="rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-medium text-sky-800 dark:text-sky-300"
                      >
                        {river}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                    {diagnostics.riverFeatureCount > 0
                      ? 'Cursos d’água identificados no OpenStreetMap sem nome cadastrado.'
                      : 'Nenhum curso d’água mapeado neste recorte — o escoamento segue o relevo real (SRTM).'}
                  </p>
                )}
              </div>

              <p className="text-[10px] leading-snug text-[var(--text-secondary)]">
                Triagem educativa baseada em dados abertos (SRTM + OSM) com parâmetros SCS-CN não
                calibrados. Não substitui mapeamento oficial de risco ou defesa civil.
              </p>
            </section>
          )}

          {isReadyForRain && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={onGoToReforestation}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--forest-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--forest-hover)]"
              >
                <Trees className="h-4 w-4" />
                Próximo passo: escolher onde reflorestar
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNextStep}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
              >
                <CloudRain className="h-3.5 w-3.5 text-[var(--water-primary)]" />
                Ajustar volume e duração da chuva
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
