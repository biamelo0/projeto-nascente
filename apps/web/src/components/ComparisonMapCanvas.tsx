import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import {
  CloudRain,
  Droplets,
  GripVertical,
  Layers,
  Map as MapIcon,
  Mountain,
  Sparkles,
  Trees,
  Waves,
} from 'lucide-react';
import type {
  GeoJsonGeometry,
  ProjectDetailDto,
  SimulationFrameDto,
} from '@nascente/shared-types';
import {
  bboxToImageCoordinates,
  drawDepthDifferenceCanvas,
  drawInterpolatedFloodCanvas,
  renderLandUseDataUrl,
  renderReliefDataUrl,
  unpackFrameDepthGrid,
} from '../utils/map-rendering';
import { DepthLegend } from './DepthLegend';
import type { LayerVisibility } from './MapCanvas';

interface ComparisonMapCanvasProps {
  darkMode: boolean;
  layers: LayerVisibility;
  onToggleLayer: (layer: keyof LayerVisibility) => void;
  project: ProjectDetailDto;
  baselineFrames: SimulationFrameDto[];
  restoredFrames: SimulationFrameDto[];
  playhead: number;
  animationPhase: number;
  restorationGeometry: GeoJsonGeometry | null;
}

function buildBasemapStyle(darkMode: boolean, showBasemap: boolean): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': darkMode ? '#0f1c18' : '#e6efe9' },
      },
      {
        id: 'osm-tiles',
        type: 'raster',
        source: 'osm',
        layout: { visibility: showBasemap ? 'visible' : 'none' },
        paint: {
          'raster-opacity': darkMode ? 0.35 : 0.62,
          'raster-saturation': darkMode ? -0.6 : -0.35,
          'raster-brightness-max': darkMode ? 0.55 : 0.96,
        },
      },
    ],
  };
}

function createOffscreenCanvas(size = 280): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function applyProjectLayers(
  map: maplibregl.Map,
  project: ProjectDetailDto,
  reliefUrl: string | null,
  landUseUrl: string | null,
  floodCanvas: HTMLCanvasElement,
  diffCanvas: HTMLCanvasElement | null,
  showDiffOverlay: boolean,
  layers: LayerVisibility,
  darkMode: boolean,
  restorationGeometry: GeoJsonGeometry | null,
): void {
  if (!project.grid) return;

  const layerIds = [
    'cmp-diff',
    'cmp-flood',
    'cmp-restoration-outline',
    'cmp-restoration',
    'cmp-rivers-glow',
    'cmp-rivers',
    'cmp-boundary',
    'cmp-landuse',
    'cmp-relief',
  ];
  for (const id of layerIds) {
    if (map.getLayer(id)) map.removeLayer(id);
  }

  const sourceIds = [
    'cmp-diff',
    'cmp-flood',
    'cmp-restoration',
    'cmp-rivers',
    'cmp-boundary',
    'cmp-landuse',
    'cmp-relief',
  ];
  for (const id of sourceIds) {
    if (map.getSource(id)) map.removeSource(id);
  }

  if (map.getLayer('osm-tiles')) {
    map.setLayoutProperty('osm-tiles', 'visibility', layers.basemap ? 'visible' : 'none');
  }

  const coords = bboxToImageCoordinates(project.grid.bbox);

  if (reliefUrl) {
    map.addSource('cmp-relief', { type: 'image', url: reliefUrl, coordinates: coords });
    map.addLayer({
      id: 'cmp-relief',
      type: 'raster',
      source: 'cmp-relief',
      layout: { visibility: layers.relief ? 'visible' : 'none' },
      paint: { 'raster-opacity': 0.88, 'raster-resampling': 'linear' },
    });
  }

  if (landUseUrl) {
    map.addSource('cmp-landuse', { type: 'image', url: landUseUrl, coordinates: coords });
    map.addLayer({
      id: 'cmp-landuse',
      type: 'raster',
      source: 'cmp-landuse',
      layout: { visibility: layers.landUse ? 'visible' : 'none' },
      paint: { 'raster-opacity': 0.52, 'raster-resampling': 'linear' },
    });
  }

  if (project.boundaryGeoJson) {
    map.addSource('cmp-boundary', {
      type: 'geojson',
      data: project.boundaryGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addLayer({
      id: 'cmp-boundary',
      type: 'line',
      source: 'cmp-boundary',
      paint: {
        'line-color': darkMode ? '#6ee7b7' : '#1b5e3c',
        'line-width': 2,
        'line-dasharray': [4, 2],
      },
    });
  }

  if (project.riversGeoJson) {
    map.addSource('cmp-rivers', {
      type: 'geojson',
      data: project.riversGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addLayer({
      id: 'cmp-rivers-glow',
      type: 'line',
      source: 'cmp-rivers',
      layout: { visibility: layers.rivers ? 'visible' : 'none', 'line-cap': 'round' },
      paint: {
        'line-color': darkMode ? '#0ea5e9' : '#bae6fd',
        'line-width': 6.5,
        'line-opacity': 0.45,
      },
    });
    map.addLayer({
      id: 'cmp-rivers',
      type: 'line',
      source: 'cmp-rivers',
      layout: { visibility: layers.rivers ? 'visible' : 'none', 'line-cap': 'round' },
      paint: {
        'line-color': darkMode ? '#38bdf8' : '#0369a1',
        'line-width': 2.6,
      },
    });
  }

  if (restorationGeometry) {
    map.addSource('cmp-restoration', {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: restorationGeometry,
      } as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addLayer({
      id: 'cmp-restoration',
      type: 'fill',
      source: 'cmp-restoration',
      paint: { 'fill-color': '#16a34a', 'fill-opacity': 0.28 },
    });
    map.addLayer({
      id: 'cmp-restoration-outline',
      type: 'line',
      source: 'cmp-restoration',
      paint: { 'line-color': '#15803d', 'line-width': 2.5 },
    });
  }

  map.addSource('cmp-flood', {
    type: 'canvas',
    canvas: floodCanvas,
    coordinates: coords,
    animate: true,
  });
  map.addLayer({
    id: 'cmp-flood',
    type: 'raster',
    source: 'cmp-flood',
    layout: { visibility: layers.flood ? 'visible' : 'none' },
    paint: {
      'raster-opacity': 0.94,
      'raster-resampling': 'linear',
      'raster-fade-duration': 0,
    },
  });

  if (diffCanvas) {
    map.addSource('cmp-diff', {
      type: 'canvas',
      canvas: diffCanvas,
      coordinates: coords,
      animate: true,
    });
    map.addLayer({
      id: 'cmp-diff',
      type: 'raster',
      source: 'cmp-diff',
      layout: { visibility: showDiffOverlay ? 'visible' : 'none' },
      paint: {
        'raster-opacity': 0.9,
        'raster-resampling': 'linear',
        'raster-fade-duration': 0,
      },
    });
  }
}

function interpolateFrameMetric(
  frames: SimulationFrameDto[],
  playhead: number,
): { maxDepth: number; floodedHa: number } {
  if (frames.length === 0) return { maxDepth: 0, floodedHa: 0 };
  const maxIdx = frames.length - 1;
  const clamped = Math.max(0, Math.min(maxIdx, playhead));
  const idxA = Math.floor(clamped);
  const idxB = Math.min(maxIdx, idxA + 1);
  const frac = clamped - idxA;
  const fA = frames[idxA];
  const fB = frames[idxB];
  return {
    maxDepth: fA.maxDepthMeters + (fB.maxDepthMeters - fA.maxDepthMeters) * frac,
    floodedHa: (fA.floodedAreaM2 + (fB.floodedAreaM2 - fA.floodedAreaM2) * frac) / 10000,
  };
}

export function ComparisonMapCanvas({
  darkMode,
  layers,
  onToggleLayer,
  project,
  baselineFrames,
  restoredFrames,
  playhead,
  animationPhase,
  restorationGeometry,
}: ComparisonMapCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const leftContainerRef = useRef<HTMLDivElement | null>(null);
  const rightContainerRef = useRef<HTMLDivElement | null>(null);
  const leftFloodCanvasRef = useRef<HTMLCanvasElement>(createOffscreenCanvas(280));
  const rightFloodCanvasRef = useRef<HTMLCanvasElement>(createOffscreenCanvas(280));
  const diffCanvasRef = useRef<HTMLCanvasElement>(createOffscreenCanvas(280));
  const leftMapRef = useRef<maplibregl.Map | null>(null);
  const rightMapRef = useRef<maplibregl.Map | null>(null);
  const leftStyleReadyRef = useRef(false);
  const rightStyleReadyRef = useRef(false);
  const prevDarkModeRef = useRef(darkMode);
  const syncingRef = useRef(false);

  const [splitPercent, setSplitPercent] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [leftStyleRev, setLeftStyleRev] = useState(0);
  const [rightStyleRev, setRightStyleRev] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [showDiffOverlay, setShowDiffOverlay] = useState(false);

  const reliefUrl = useMemo(() => {
    if (!project.grid || !project.elevationMeters) return null;
    return renderReliefDataUrl(project.grid, project.elevationMeters, project.boundaryGeoJson);
  }, [project.grid, project.elevationMeters, project.boundaryGeoJson]);

  const landUseUrl = useMemo(() => {
    if (!project.grid || !project.landUseGrid) return null;
    return renderLandUseDataUrl(project.grid, project.landUseGrid, project.boundaryGeoJson);
  }, [project.grid, project.landUseGrid, project.boundaryGeoJson]);

  const unpackedBaseline = useMemo(() => {
    if (!project.grid || baselineFrames.length === 0) return [];
    const cellCount = project.grid.rows * project.grid.cols;
    return baselineFrames.map((f) => unpackFrameDepthGrid(f, cellCount));
  }, [project.grid, baselineFrames]);

  const unpackedRestored = useMemo(() => {
    if (!project.grid || restoredFrames.length === 0) return [];
    const cellCount = project.grid.rows * project.grid.cols;
    return restoredFrames.map((f) => unpackFrameDepthGrid(f, cellCount));
  }, [project.grid, restoredFrames]);

  useEffect(() => {
    if (!leftContainerRef.current || !rightContainerRef.current) return;

    const initialCenter: [number, number] = project.grid
      ? [
          (project.grid.bbox[0] + project.grid.bbox[2]) / 2,
          (project.grid.bbox[1] + project.grid.bbox[3]) / 2,
        ]
      : [-46.646, -23.5565];

    const leftMap = new maplibregl.Map({
      container: leftContainerRef.current,
      style: buildBasemapStyle(darkMode, layers.basemap),
      center: initialCenter,
      zoom: 13.8,
      attributionControl: false,
    });

    const rightMap = new maplibregl.Map({
      container: rightContainerRef.current,
      style: buildBasemapStyle(darkMode, layers.basemap),
      center: initialCenter,
      zoom: 13.8,
      attributionControl: { compact: true },
    });

    const syncMaps = (source: maplibregl.Map, target: maplibregl.Map) => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      target.jumpTo({
        center: source.getCenter(),
        zoom: source.getZoom(),
        bearing: source.getBearing(),
        pitch: source.getPitch(),
      });
      syncingRef.current = false;
    };

    leftMap.on('move', () => syncMaps(leftMap, rightMap));
    rightMap.on('move', () => syncMaps(rightMap, leftMap));

    leftMap.on('style.load', () => {
      leftStyleReadyRef.current = true;
      setLeftStyleRev((r) => r + 1);
    });
    rightMap.on('style.load', () => {
      rightStyleReadyRef.current = true;
      setRightStyleRev((r) => r + 1);
    });

    if (project.grid) {
      const bounds: [[number, number], [number, number]] = [
        [project.grid.bbox[0], project.grid.bbox[1]],
        [project.grid.bbox[2], project.grid.bbox[3]],
      ];
      leftMap.fitBounds(bounds, { padding: 48, duration: 0 });
      rightMap.fitBounds(bounds, { padding: 48, duration: 0 });
    }

    leftMapRef.current = leftMap;
    rightMapRef.current = rightMap;
    prevDarkModeRef.current = darkMode;

    return () => {
      leftStyleReadyRef.current = false;
      rightStyleReadyRef.current = false;
      leftMap.remove();
      rightMap.remove();
      leftMapRef.current = null;
      rightMapRef.current = null;
    };
  }, [project.id]);

  useEffect(() => {
    if (prevDarkModeRef.current === darkMode) return;
    prevDarkModeRef.current = darkMode;
    leftStyleReadyRef.current = false;
    rightStyleReadyRef.current = false;
    leftMapRef.current?.setStyle(buildBasemapStyle(darkMode, layers.basemap));
    rightMapRef.current?.setStyle(buildBasemapStyle(darkMode, layers.basemap));
  }, [darkMode]);

  useEffect(() => {
    if (!leftMapRef.current || !leftStyleReadyRef.current || leftStyleRev === 0) return;
    applyProjectLayers(
      leftMapRef.current,
      project,
      reliefUrl,
      landUseUrl,
      leftFloodCanvasRef.current,
      null,
      false,
      layers,
      darkMode,
      null,
    );
  }, [leftStyleRev, project, reliefUrl, landUseUrl, darkMode]);

  useEffect(() => {
    if (!rightMapRef.current || !rightStyleReadyRef.current || rightStyleRev === 0) return;
    applyProjectLayers(
      rightMapRef.current,
      project,
      reliefUrl,
      landUseUrl,
      rightFloodCanvasRef.current,
      diffCanvasRef.current,
      showDiffOverlay,
      layers,
      darkMode,
      restorationGeometry,
    );
  }, [rightStyleRev, project, reliefUrl, landUseUrl, darkMode, restorationGeometry]);

  useEffect(() => {
    if (!project.grid) return;

    const getSlice = (unpacked: Float32Array[]) => {
      if (unpacked.length === 0) return { a: null, b: null, frac: 0 };
      const maxIdx = unpacked.length - 1;
      const clamped = Math.max(0, Math.min(maxIdx, playhead));
      const idxA = Math.floor(clamped);
      const idxB = Math.min(maxIdx, idxA + 1);
      return { a: unpacked[idxA], b: unpacked[idxB], frac: clamped - idxA };
    };

    const baseSlice = getSlice(unpackedBaseline);
    const restSlice = getSlice(unpackedRestored);

    drawInterpolatedFloodCanvas(
      leftFloodCanvasRef.current,
      project.grid,
      baseSlice.a,
      baseSlice.b,
      baseSlice.frac,
      animationPhase,
    );
    drawInterpolatedFloodCanvas(
      rightFloodCanvasRef.current,
      project.grid,
      restSlice.a,
      restSlice.b,
      restSlice.frac,
      animationPhase,
    );
    drawDepthDifferenceCanvas(
      diffCanvasRef.current,
      project.grid,
      baseSlice.a,
      baseSlice.b,
      restSlice.a,
      restSlice.b,
      baseSlice.frac,
    );

    leftMapRef.current?.triggerRepaint();
    rightMapRef.current?.triggerRepaint();
  }, [
    project.grid,
    unpackedBaseline,
    unpackedRestored,
    playhead,
    animationPhase,
    leftStyleRev,
    rightStyleRev,
  ]);

  useEffect(() => {
    const updateVisibility = (
      map: maplibregl.Map | null,
      ready: boolean,
      isRight: boolean,
    ) => {
      if (!map || !ready) return;
      const setVis = (id: string, vis: boolean) => {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', vis ? 'visible' : 'none');
        }
      };
      setVis('osm-tiles', layers.basemap);
      setVis('cmp-relief', layers.relief);
      setVis('cmp-landuse', layers.landUse);
      setVis('cmp-rivers', layers.rivers);
      setVis('cmp-rivers-glow', layers.rivers);
      setVis('cmp-flood', layers.flood);
      if (isRight) {
        setVis('cmp-diff', showDiffOverlay);
      }
    };
    updateVisibility(leftMapRef.current, leftStyleReadyRef.current, false);
    updateVisibility(rightMapRef.current, rightStyleReadyRef.current, true);
  }, [layers, showDiffOverlay, leftStyleRev, rightStyleRev]);

  const updateSplitFromClientX = (clientX: number) => {
    if (!wrapperRef.current) return;
    const rect = wrapperRef.current.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPercent(Math.max(4, Math.min(96, pct)));
  };

  useEffect(() => {
    if (!dragging) return;
    const handlePointerMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const handlePointerUp = () => setDragging(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [dragging]);

  const baseLive = interpolateFrameMetric(baselineFrames, playhead);
  const restLive = interpolateFrameMetric(restoredFrames, playhead);

  const layerItems: Array<{
    key: keyof LayerVisibility;
    label: string;
    icon: typeof Mountain;
  }> = [
    { key: 'basemap', label: 'Mapa base (OSM)', icon: MapIcon },
    { key: 'rainClouds', label: 'Nuvens de Chuva', icon: CloudRain },
    { key: 'relief', label: 'Relevo (MDT)', icon: Mountain },
    { key: 'rivers', label: 'Rios', icon: Waves },
    { key: 'landUse', label: 'Uso do Solo', icon: Trees },
    { key: 'flood', label: 'Alagamento', icon: Droplets },
  ];

  return (
    <div
      ref={wrapperRef}
      className="relative h-full w-full select-none overflow-hidden bg-[var(--bg-muted)]"
    >
      <div ref={leftContainerRef} className="absolute inset-0 h-full w-full" />

      <div
        ref={rightContainerRef}
        className="absolute inset-0 h-full w-full"
        style={{ clipPath: `inset(0 0 0 ${splitPercent}%)` }}
      />

      <div
        role="slider"
        tabIndex={0}
        aria-label="Divisor de comparação antes e depois"
        aria-valuemin={4}
        aria-valuemax={96}
        aria-valuenow={Math.round(splitPercent)}
        onPointerDown={(e) => {
          e.preventDefault();
          setDragging(true);
          updateSplitFromClientX(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(4, p - 4));
          if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(96, p + 4));
        }}
        className="absolute bottom-0 top-0 z-20 -ml-3.5 flex w-7 cursor-ew-resize touch-none items-center justify-center focus:outline-none"
        style={{ left: `${splitPercent}%` }}
      >
        <div className="h-full w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.55)]" />
        <div className="absolute flex h-11 w-8 items-center justify-center rounded-full border-2 border-white bg-[var(--forest-primary)] text-white shadow-lg transition hover:scale-105">
          <GripVertical className="h-4 w-4" />
        </div>
      </div>

      <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col gap-2">
        <div className="inline-flex w-fit flex-col rounded-xl border border-slate-900/15 bg-[var(--bg-card)]/95 px-3 py-1.5 shadow-md backdrop-blur-sm">
          <span className="text-[11px] font-bold text-[var(--text-primary)]">
            ANTES • Cenário Base
          </span>
          <span className="font-mono text-[10px] text-[var(--text-secondary)]">
            Pico: {baseLive.maxDepth.toFixed(2)} m • {baseLive.floodedHa.toFixed(2)} ha
          </span>
        </div>

        <div className="pointer-events-auto flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setLayersOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] shadow-md backdrop-blur-sm"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--forest-primary)]" />
            Camadas
          </button>

          <button
            type="button"
            onClick={() => setShowDiffOverlay((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold shadow-md backdrop-blur-sm transition ${
              showDiffOverlay
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)]/95 text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Destacar redução
          </button>
        </div>

        {layersOpen && (
          <div className="pointer-events-auto w-48 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 p-2 shadow-md backdrop-blur-sm">
            {layerItems.map(({ key, label, icon: Icon }) => (
              <label
                key={key}
                className="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs hover:bg-[var(--bg-muted)]"
              >
                <span className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 text-[var(--water-primary)]" />
                  {label}
                </span>
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={() => onToggleLayer(key)}
                  className="accent-[#1b5e3c]"
                />
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="pointer-events-none absolute right-3 top-3 z-20 flex flex-col items-end gap-1.5">
        <div className="inline-flex flex-col items-end rounded-xl border border-emerald-600/35 bg-emerald-700/95 px-3 py-1.5 text-white shadow-md backdrop-blur-sm">
          <span className="text-[11px] font-bold">DEPOIS • Com Reflorestamento</span>
          <span className="font-mono text-[10px] text-emerald-100">
            Pico: {restLive.maxDepth.toFixed(2)} m • {restLive.floodedHa.toFixed(2)} ha
          </span>
        </div>

        {showDiffOverlay && (
          <div className="rounded-lg border border-emerald-500/40 bg-[var(--bg-card)]/95 px-2.5 py-1 text-[10px] text-[var(--text-primary)] shadow-sm">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Verde</span> =
            redução da lâmina d’água
          </div>
        )}
      </div>

      <div className="pointer-events-auto absolute bottom-20 left-3 z-20 lg:bottom-4">
        <DepthLegend />
      </div>
    </div>
  );
}
