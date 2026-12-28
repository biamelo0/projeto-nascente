import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { GripVertical, Layers, Mountain, Waves, Trees, Droplets, Map as MapIcon } from 'lucide-react';
import type {
  GeoJsonGeometry,
  ProjectDetailDto,
  SimulationFrameDto,
} from '@nascente/shared-types';
import {
  bboxToImageCoordinates,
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

function buildBasemapStyle(darkMode: boolean): maplibregl.StyleSpecification {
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
        paint: {
          'raster-opacity': darkMode ? 0.35 : 0.62,
          'raster-saturation': darkMode ? -0.6 : -0.35,
          'raster-brightness-max': darkMode ? 0.55 : 0.96,
        },
      },
    ],
  };
}

function applyProjectLayers(
  map: maplibregl.Map,
  project: ProjectDetailDto,
  reliefUrl: string | null,
  landUseUrl: string | null,
  floodCanvas: HTMLCanvasElement,
  layers: LayerVisibility,
  darkMode: boolean,
  restorationGeometry: GeoJsonGeometry | null,
): void {
  if (!map.isStyleLoaded() || !project.grid) return;

  const layerIds = [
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
      paint: { 'fill-color': '#16a34a', 'fill-opacity': 0.3 },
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
  const leftFloodCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightFloodCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const leftMapRef = useRef<maplibregl.Map | null>(null);
  const rightMapRef = useRef<maplibregl.Map | null>(null);
  const syncingRef = useRef(false);

  const [splitPercent, setSplitPercent] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [styleRevision, setStyleRevision] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);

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
      style: buildBasemapStyle(darkMode),
      center: initialCenter,
      zoom: 13.8,
      attributionControl: false,
    });

    const rightMap = new maplibregl.Map({
      container: rightContainerRef.current,
      style: buildBasemapStyle(darkMode),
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

    const bumpStyle = () => setStyleRevision((r) => r + 1);
    leftMap.on('style.load', bumpStyle);
    rightMap.on('style.load', bumpStyle);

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

    return () => {
      leftMap.remove();
      rightMap.remove();
      leftMapRef.current = null;
      rightMapRef.current = null;
    };
  }, [project.id]);

  useEffect(() => {
    leftMapRef.current?.setStyle(buildBasemapStyle(darkMode));
    rightMapRef.current?.setStyle(buildBasemapStyle(darkMode));
  }, [darkMode]);

  useEffect(() => {
    if (leftMapRef.current && leftFloodCanvasRef.current) {
      applyProjectLayers(
        leftMapRef.current,
        project,
        reliefUrl,
        landUseUrl,
        leftFloodCanvasRef.current,
        layers,
        darkMode,
        null,
      );
    }
    if (rightMapRef.current && rightFloodCanvasRef.current) {
      applyProjectLayers(
        rightMapRef.current,
        project,
        reliefUrl,
        landUseUrl,
        rightFloodCanvasRef.current,
        layers,
        darkMode,
        restorationGeometry,
      );
    }
  }, [styleRevision, project, reliefUrl, landUseUrl, darkMode, restorationGeometry]);

  useEffect(() => {
    if (!project.grid) return;

    const renderToCanvas = (
      canvas: HTMLCanvasElement | null,
      unpacked: Float32Array[],
    ) => {
      if (!canvas) return;
      if (unpacked.length === 0) {
        drawInterpolatedFloodCanvas(canvas, project.grid!, null, null, 0, 0);
        return;
      }
      const maxIdx = unpacked.length - 1;
      const clamped = Math.max(0, Math.min(maxIdx, playhead));
      const idxA = Math.floor(clamped);
      const idxB = Math.min(maxIdx, idxA + 1);
      const frac = clamped - idxA;
      drawInterpolatedFloodCanvas(
        canvas,
        project.grid!,
        unpacked[idxA],
        unpacked[idxB],
        frac,
        animationPhase,
      );
    };

    renderToCanvas(leftFloodCanvasRef.current, unpackedBaseline);
    renderToCanvas(rightFloodCanvasRef.current, unpackedRestored);
    leftMapRef.current?.triggerRepaint();
    rightMapRef.current?.triggerRepaint();
  }, [project.grid, unpackedBaseline, unpackedRestored, playhead, animationPhase, styleRevision]);

  useEffect(() => {
    const updateVisibility = (map: maplibregl.Map | null) => {
      if (!map || !map.isStyleLoaded()) return;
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
    };
    updateVisibility(leftMapRef.current);
    updateVisibility(rightMapRef.current);
  }, [layers, styleRevision]);

  useEffect(() => {
    if (!dragging) return;
    const handlePointerMove = (e: PointerEvent) => {
      if (!wrapperRef.current) return;
      const rect = wrapperRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.max(5, Math.min(95, pct)));
    };
    const handlePointerUp = () => setDragging(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [dragging]);

  const layerItems: Array<{
    key: keyof LayerVisibility;
    label: string;
    icon: typeof Mountain;
  }> = [
    { key: 'basemap', label: 'Mapa base (OSM)', icon: MapIcon },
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
      <canvas ref={leftFloodCanvasRef} width={280} height={280} className="hidden" />
      <canvas ref={rightFloodCanvasRef} width={280} height={280} className="hidden" />

      <div ref={leftContainerRef} className="absolute inset-0 h-full w-full" />

      <div
        ref={rightContainerRef}
        className="absolute inset-0 h-full w-full"
        style={{ clipPath: `inset(0 0 0 ${splitPercent}%)` }}
      />

      <div
        className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.45)]"
        style={{ left: `${splitPercent}%` }}
      >
        <button
          type="button"
          role="slider"
          aria-label="Divisor de comparação antes e depois"
          aria-valuemin={5}
          aria-valuemax={95}
          aria-valuenow={Math.round(splitPercent)}
          onPointerDown={() => setDragging(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(5, p - 4));
            if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(95, p + 4));
          }}
          className="pointer-events-auto absolute left-1/2 top-1/2 flex h-11 w-8 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-[var(--forest-primary)] text-white shadow-lg transition hover:scale-105"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </div>

      <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col gap-2">
        <span className="inline-flex w-fit items-center rounded-full border border-slate-900/15 bg-[var(--bg-card)]/95 px-3 py-1 text-[11px] font-bold text-[var(--text-primary)] shadow-md backdrop-blur-sm">
          ANTES • Cenário Base
        </span>

        <div className="pointer-events-auto">
          <button
            type="button"
            onClick={() => setLayersOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] shadow-md backdrop-blur-sm"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--forest-primary)]" />
            Camadas
          </button>

          {layersOpen && (
            <div className="mt-1.5 w-44 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 p-2 shadow-md backdrop-blur-sm">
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
      </div>

      <div className="pointer-events-none absolute right-3 top-3 z-20">
        <span className="inline-flex items-center rounded-full border border-emerald-600/35 bg-emerald-700/95 px-3 py-1 text-[11px] font-bold text-white shadow-md backdrop-blur-sm">
          DEPOIS • Com Reflorestamento
        </span>
      </div>

      <div className="pointer-events-auto absolute bottom-20 left-3 z-20 lg:bottom-4">
        <DepthLegend />
      </div>
    </div>
  );
}
