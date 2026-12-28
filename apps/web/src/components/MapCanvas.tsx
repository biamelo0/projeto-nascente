import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import {
  Box,
  Building2,
  CloudRain,
  Droplets,
  Layers,
  LocateFixed,
  Map as MapIcon,
  Mountain,
  Radar,
  Trees,
  Waves,
  ZoomOut,
} from 'lucide-react';
import {
  LAND_USE_CATALOG,
  type HydraulicStructureType,
  type ProjectDetailDto,
  type RadarFrameDto,
  type SimulationFrameDto,
} from '@nascente/shared-types';
import {
  bboxToImageCoordinates,
  drawInterpolatedFloodCanvas,
  getDepthBand,
  locateCellAtLngLat,
  renderLandUseDataUrl,
  renderReliefDataUrl,
  unpackFrameDepthGrid,
} from '../utils/map-rendering';
import { DepthLegend } from './DepthLegend';
import { MapSearchBar } from './MapSearchBar';

export interface LayerVisibility {
  basemap: boolean;
  rainClouds: boolean;
  relief: boolean;
  rivers: boolean;
  landUse: boolean;
  flood: boolean;
}

interface MapCanvasProps {
  darkMode: boolean;
  view3D: boolean;
  onToggleView3D: (enabled: boolean) => void;
  layers: LayerVisibility;
  onToggleLayer: (layer: keyof LayerVisibility) => void;
  project: ProjectDetailDto | null;
  frames: SimulationFrameDto[];
  playhead: number;
  animationPhase: number;
  isPlaying: boolean;
  selectedRestorationPlanId: string | null;
  isDrawingRestoration: boolean;
  draftPolygonPoints: Array<[number, number]>;
  onAddDraftPoint: (point: [number, number]) => void;
  isPickingRealTerrain: boolean;
  realTerrainCenter: [number, number] | null;
  realTerrainLabel: string | null;
  realTerrainSizeMeters: number;
  isLoadingRealTerrain: boolean;
  radarTileUrlTemplate: string | null;
  radarFrames: RadarFrameDto[];
  placingStructureType: HydraulicStructureType | null;
  onPlaceStructureAtPoint: (point: [number, number]) => void;
  onPickRealTerrainCenter: (point: [number, number]) => void;
  onSearchSelectLocation: (location: { lng: number; lat: number; label: string }) => void;
  onAnalyzeSelectedTerrain: () => Promise<void>;
  onCancelPickingRealTerrain: () => void;
  flyToTarget: { lng: number; lat: number; zoom?: number; key: number } | null;
}

interface CellInspection {
  elevationMeters: number;
  landUseLabel: string;
  curveNumber: number;
  depthMeters: number;
  severityLabel: string | null;
}

function buildBasemapStyle(
  darkMode: boolean,
  showBasemap: boolean,
  view3D: boolean,
): maplibregl.StyleSpecification {
  return {
    version: 8,
    light: {
      anchor: 'map',
      position: [1.5, 315, 38],
      color: darkMode ? '#cbd5e1' : '#fff8e7',
      intensity: 0.48,
    },
    sky: view3D
      ? {
          'sky-color': darkMode ? '#0f172a' : '#3b82f6',
          'horizon-color': darkMode ? '#1e293b' : '#e0f2fe',
          'fog-color': darkMode ? '#0f172a' : '#dbeafe',
          'sky-horizon-blend': 0.58,
          'horizon-fog-blend': 0.78,
          'fog-ground-blend': 0.52,
        }
      : undefined,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
      },
      satellite: {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Esri World Imagery',
      },
      'nascente-terrain-3d': {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 14,
      },
      'nascente-hillshade-dem': {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 14,
      },
      openfreemap: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': darkMode ? '#0f1c18' : '#e6efe9',
        },
      },
      {
        id: 'osm-tiles',
        type: 'raster',
        source: 'osm',
        layout: { visibility: !view3D && showBasemap ? 'visible' : 'none' },
        paint: {
          'raster-opacity': darkMode ? 0.38 : 0.68,
          'raster-saturation': darkMode ? -0.55 : -0.25,
          'raster-brightness-max': darkMode ? 0.55 : 0.96,
        },
      },
      {
        id: 'satellite-tiles',
        type: 'raster',
        source: 'satellite',
        layout: { visibility: view3D ? 'visible' : 'none' },
        paint: {
          'raster-opacity': 1,
          'raster-contrast': 0.08,
          'raster-saturation': 0.08,
        },
      },
      {
        id: 'nascente-hillshade-layer',
        type: 'hillshade',
        source: 'nascente-hillshade-dem',
        layout: { visibility: 'visible' },
        paint: {
          'hillshade-exaggeration': view3D ? 0.85 : 0.52,
          'hillshade-illumination-direction': 315,
          'hillshade-illumination-anchor': 'map',
          'hillshade-shadow-color': '#0b192c',
          'hillshade-highlight-color': '#fff8e1',
          'hillshade-accent-color': '#1e3a5f',
        },
      },
      {
        id: 'nascente-buildings-3d',
        type: 'fill-extrusion',
        source: 'openfreemap',
        'source-layer': 'building',
        minzoom: 13,
        layout: { visibility: view3D ? 'visible' : 'none' },
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'render_height'], 6],
            0,
            '#e2d9cb',
            12,
            '#cbd5e1',
            35,
            '#94a3b8',
          ],
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6.5],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.78,
          'fill-extrusion-vertical-gradient': true,
        },
      },
    ],
  };
}

function buildRealTerrainPreviewGeoJson(
  center: [number, number] | null,
  sizeMeters: number,
) {
  if (!center) {
    return { type: 'FeatureCollection' as const, features: [] };
  }
  const [lng, lat] = center;
  const halfLat = sizeMeters / 2 / 111320;
  const halfLng = sizeMeters / 2 / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: { kind: 'box' },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [
            [
              [lng - halfLng, lat - halfLat],
              [lng + halfLng, lat - halfLat],
              [lng + halfLng, lat + halfLat],
              [lng - halfLng, lat + halfLat],
              [lng - halfLng, lat - halfLat],
            ],
          ],
        },
      },
      {
        type: 'Feature' as const,
        properties: { kind: 'center' },
        geometry: {
          type: 'Point' as const,
          coordinates: [lng, lat],
        },
      },
    ],
  };
}

export function MapCanvas({
  darkMode,
  view3D,
  onToggleView3D,
  layers,
  onToggleLayer,
  project,
  frames,
  playhead,
  animationPhase,
  isPlaying,
  selectedRestorationPlanId,
  isDrawingRestoration,
  draftPolygonPoints,
  onAddDraftPoint,
  isPickingRealTerrain,
  realTerrainCenter,
  realTerrainLabel,
  realTerrainSizeMeters,
  isLoadingRealTerrain,
  radarTileUrlTemplate,
  radarFrames,
  placingStructureType,
  onPlaceStructureAtPoint,
  onPickRealTerrainCenter,
  onSearchSelectLocation,
  onAnalyzeSelectedTerrain,
  onCancelPickingRealTerrain,
  flyToTarget,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const floodCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const prevDarkModeRef = useRef(darkMode);
  const prevView3DRef = useRef(view3D);
  const prevRainCloudsRef = useRef(layers.rainClouds);
  const pending3DCenterRef = useRef<[number, number] | null>(null);
  const [styleRevision, setStyleRevision] = useState(0);
  const [radarFrameIndex, setRadarFrameIndex] = useState(0);
  const [terrainExaggeration, setTerrainExaggeration] = useState(2.6);
  const [showBuildings3D, setShowBuildings3D] = useState(true);
  const [layersOpen, setLayersOpen] = useState(true);
  const [inspection, setInspection] = useState<CellInspection | null>(null);
  const [outsideDrawWarning, setOutsideDrawWarning] = useState(false);

  const effectiveRadarFrames = useMemo<RadarFrameDto[]>(() => {
    if (radarFrames.length > 0) return radarFrames.slice(-6);
    if (radarTileUrlTemplate) {
      return [{ timeIso: '', tileUrlTemplate: radarTileUrlTemplate }];
    }
    return [];
  }, [radarFrames, radarTileUrlTemplate]);

  const currentRainfallMmPerHour = useMemo(() => {
    if (frames.length === 0) return 0;
    const idx = Math.max(0, Math.min(frames.length - 1, Math.round(playhead)));
    return frames[idx]?.rainfallRateMmPerHour ?? 0;
  }, [frames, playhead]);

  const reliefUrl = useMemo(() => {
    if (!project?.grid || !project.elevationMeters) return null;
    return renderReliefDataUrl(project.grid, project.elevationMeters, project.boundaryGeoJson);
  }, [project?.grid, project?.elevationMeters, project?.boundaryGeoJson]);

  const landUseUrl = useMemo(() => {
    if (!project?.grid || !project.landUseGrid) return null;
    return renderLandUseDataUrl(project.grid, project.landUseGrid, project.boundaryGeoJson);
  }, [project?.grid, project?.landUseGrid, project?.boundaryGeoJson]);

  const unpackedFrames = useMemo(() => {
    if (!project?.grid || frames.length === 0) return [];
    const cellCount = project.grid.rows * project.grid.cols;
    return frames.map((frame) => unpackFrameDepthGrid(frame, cellCount));
  }, [project?.grid, frames]);

  const restorationPlansGeoJson = useMemo(() => {
    const plans = project?.restorationPlans ?? [];
    return {
      type: 'FeatureCollection' as const,
      features: plans.map((plan) => ({
        type: 'Feature' as const,
        properties: {
          id: plan.id,
          name: plan.name,
          isSelected: plan.id === selectedRestorationPlanId,
        },
        geometry: plan.areaGeoJson,
      })),
    };
  }, [project?.restorationPlans, selectedRestorationPlanId]);

  const draftGeoJson = useMemo(() => {
    const features: Array<Record<string, unknown>> = [];
    for (let i = 0; i < draftPolygonPoints.length; i++) {
      features.push({
        type: 'Feature',
        properties: { kind: 'vertex', index: i },
        geometry: { type: 'Point', coordinates: draftPolygonPoints[i] },
      });
    }
    if (draftPolygonPoints.length >= 2) {
      features.push({
        type: 'Feature',
        properties: { kind: 'line' },
        geometry: {
          type: 'LineString',
          coordinates:
            draftPolygonPoints.length >= 3
              ? [...draftPolygonPoints, draftPolygonPoints[0]]
              : draftPolygonPoints,
        },
      });
    }
    if (draftPolygonPoints.length >= 3) {
      features.push({
        type: 'Feature',
        properties: { kind: 'polygon' },
        geometry: {
          type: 'Polygon',
          coordinates: [[...draftPolygonPoints, draftPolygonPoints[0]]],
        },
      });
    }
    return { type: 'FeatureCollection' as const, features };
  }, [draftPolygonPoints]);

  const structuresGeoJson = useMemo(() => {
    const features: Array<Record<string, unknown>> = [];
    for (const s of project?.hydraulicStructures ?? []) {
      if (s.geoJson.type === 'Point') {
        features.push({
          type: 'Feature',
          properties: { structureType: s.structureType, name: s.name },
          geometry: s.geoJson,
        });
      } else if (s.geoJson.type === 'GeometryCollection' && Array.isArray(s.geoJson.geometries)) {
        for (const g of s.geoJson.geometries) {
          if (g.type === 'Point') {
            features.push({
              type: 'Feature',
              properties: { structureType: s.structureType, name: s.name },
              geometry: g,
            });
          }
        }
      }
    }
    return { type: 'FeatureCollection' as const, features };
  }, [project?.hydraulicStructures]);

  const realTerrainPreviewGeoJson = useMemo(
    () =>
      isPickingRealTerrain
        ? buildRealTerrainPreviewGeoJson(realTerrainCenter, realTerrainSizeMeters)
        : { type: 'FeatureCollection' as const, features: [] },
    [isPickingRealTerrain, realTerrainCenter, realTerrainSizeMeters],
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? 13.5,
      duration: 900,
    });
  }, [flyToTarget]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildBasemapStyle(darkMode, layers.basemap, view3D),
      center: [-46.646, -23.5565],
      zoom: 13.5,
      maxPitch: 75,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right');

    map.on('style.load', () => {
      styleReadyRef.current = true;
      setStyleRevision((rev) => rev + 1);
    });

    mapRef.current = map;
    prevDarkModeRef.current = darkMode;

    return () => {
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (prevDarkModeRef.current === darkMode) return;
    prevDarkModeRef.current = darkMode;
    const map = mapRef.current;
    if (!map) return;
    styleReadyRef.current = false;
    map.setStyle(buildBasemapStyle(darkMode, layers.basemap, view3D));
  }, [darkMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !project?.grid) return;
    const [minLng, minLat, maxLng, maxLat] = project.grid.bbox;
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 52, duration: 700 },
    );
  }, [project?.id, project?.grid]);

  useEffect(() => {
    const map = mapRef.current;
    const floodCanvas = floodCanvasRef.current;
    if (!map || !styleReadyRef.current || !floodCanvas) return;

    const layerIds = [
      'nascente-radar-0',
      'nascente-radar-1',
      'nascente-radar-2',
      'nascente-radar-3',
      'nascente-radar-4',
      'nascente-radar-5',
      'nascente-radar-clouds',
      'nascente-structures',
      'nascente-pick-center',
      'nascente-pick-outline',
      'nascente-pick-fill',
      'nascente-draft-points',
      'nascente-draft-line',
      'nascente-draft-fill',
      'nascente-restoration-outline',
      'nascente-restoration-fill',
      'nascente-flood',
      'nascente-rivers-glow',
      'nascente-rivers',
      'nascente-boundary',
      'nascente-landuse',
      'nascente-relief',
    ];
    for (const id of layerIds) {
      if (map.getLayer(id)) map.removeLayer(id);
    }

    const sourceIds = [
      'nascente-radar-0',
      'nascente-radar-1',
      'nascente-radar-2',
      'nascente-radar-3',
      'nascente-radar-4',
      'nascente-radar-5',
      'nascente-radar-clouds',
      'nascente-structures',
      'nascente-pick',
      'nascente-draft',
      'nascente-restoration',
      'nascente-flood',
      'nascente-rivers',
      'nascente-boundary',
      'nascente-landuse',
      'nascente-relief',
    ];
    for (const id of sourceIds) {
      if (map.getSource(id)) map.removeSource(id);
    }

    const addPickerLayers = () => {
      map.addSource('nascente-pick', {
        type: 'geojson',
        data: realTerrainPreviewGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
      });
      map.addLayer({
        id: 'nascente-pick-fill',
        type: 'fill',
        source: 'nascente-pick',
        filter: ['==', ['get', 'kind'], 'box'],
        paint: { 'fill-color': '#0284c7', 'fill-opacity': 0.16 },
      });
      map.addLayer({
        id: 'nascente-pick-outline',
        type: 'line',
        source: 'nascente-pick',
        filter: ['==', ['get', 'kind'], 'box'],
        paint: { 'line-color': '#0369a1', 'line-width': 2.5, 'line-dasharray': [4, 2] },
      });
      map.addLayer({
        id: 'nascente-pick-center',
        type: 'circle',
        source: 'nascente-pick',
        filter: ['==', ['get', 'kind'], 'center'],
        paint: {
          'circle-radius': 6,
          'circle-color': '#0284c7',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });
    };

    const addRadarLayer = () => {
      if (effectiveRadarFrames.length === 0) return;
      effectiveRadarFrames.forEach((frame, idx) => {
        const id = `nascente-radar-${idx}`;
        map.addSource(id, {
          type: 'raster',
          tiles: [frame.tileUrlTemplate],
          tileSize: 256,
          maxzoom: 7,
        });
        map.addLayer({
          id,
          type: 'raster',
          source: id,
          layout: { visibility: layers.rainClouds ? 'visible' : 'none' },
          paint: {
            'raster-opacity': idx === effectiveRadarFrames.length - 1 ? 0.72 : 0,
            'raster-resampling': 'linear',
            'raster-fade-duration': 0,
          },
        });
      });
    };

    if (!project?.grid) {
      addPickerLayers();
      addRadarLayer();
      return;
    }
    const coords = bboxToImageCoordinates(project.grid.bbox);

    if (reliefUrl) {
      map.addSource('nascente-relief', {
        type: 'image',
        url: reliefUrl,
        coordinates: coords,
      });
      map.addLayer({
        id: 'nascente-relief',
        type: 'raster',
        source: 'nascente-relief',
        layout: { visibility: layers.relief ? 'visible' : 'none' },
        paint: { 'raster-opacity': 0.88, 'raster-resampling': 'linear' },
      });
    }

    if (landUseUrl) {
      map.addSource('nascente-landuse', {
        type: 'image',
        url: landUseUrl,
        coordinates: coords,
      });
      map.addLayer({
        id: 'nascente-landuse',
        type: 'raster',
        source: 'nascente-landuse',
        layout: { visibility: layers.landUse ? 'visible' : 'none' },
        paint: { 'raster-opacity': 0.52, 'raster-resampling': 'linear' },
      });
    }

    if (project.boundaryGeoJson) {
      map.addSource('nascente-boundary', {
        type: 'geojson',
        data: project.boundaryGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
      });
      map.addLayer({
        id: 'nascente-boundary',
        type: 'line',
        source: 'nascente-boundary',
        paint: {
          'line-color': darkMode ? '#6ee7b7' : '#1b5e3c',
          'line-width': 2,
          'line-dasharray': [4, 2],
        },
      });
    }

    if (project.riversGeoJson) {
      map.addSource('nascente-rivers', {
        type: 'geojson',
        data: project.riversGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
      });
      map.addLayer({
        id: 'nascente-rivers-glow',
        type: 'line',
        source: 'nascente-rivers',
        layout: {
          visibility: layers.rivers ? 'visible' : 'none',
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': darkMode ? '#0ea5e9' : '#bae6fd',
          'line-width': 6.5,
          'line-opacity': 0.45,
        },
      });
      map.addLayer({
        id: 'nascente-rivers',
        type: 'line',
        source: 'nascente-rivers',
        layout: {
          visibility: layers.rivers ? 'visible' : 'none',
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': darkMode ? '#38bdf8' : '#0369a1',
          'line-width': 2.6,
          'line-opacity': 0.95,
        },
      });
    }

    map.addSource('nascente-flood', {
      type: 'canvas',
      canvas: floodCanvas,
      coordinates: coords,
      animate: true,
    });
    map.addLayer({
      id: 'nascente-flood',
      type: 'raster',
      source: 'nascente-flood',
      layout: { visibility: layers.flood ? 'visible' : 'none' },
      paint: {
        'raster-opacity': 0.94,
        'raster-resampling': 'linear',
        'raster-fade-duration': 0,
      },
    });

    map.addSource('nascente-restoration', {
      type: 'geojson',
      data: restorationPlansGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addLayer({
      id: 'nascente-restoration-fill',
      type: 'fill',
      source: 'nascente-restoration',
      paint: {
        'fill-color': '#16a34a',
        'fill-opacity': ['case', ['boolean', ['get', 'isSelected'], false], 0.34, 0.18],
      },
    });
    map.addLayer({
      id: 'nascente-restoration-outline',
      type: 'line',
      source: 'nascente-restoration',
      paint: {
        'line-color': ['case', ['boolean', ['get', 'isSelected'], false], '#14532d', '#15803d'],
        'line-width': ['case', ['boolean', ['get', 'isSelected'], false], 3, 1.8],
      },
    });

    map.addSource('nascente-draft', {
      type: 'geojson',
      data: draftGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addLayer({
      id: 'nascente-draft-fill',
      type: 'fill',
      source: 'nascente-draft',
      filter: ['==', ['get', 'kind'], 'polygon'],
      paint: { 'fill-color': '#22c55e', 'fill-opacity': 0.35 },
    });
    map.addLayer({
      id: 'nascente-draft-line',
      type: 'line',
      source: 'nascente-draft',
      filter: ['==', ['get', 'kind'], 'line'],
      paint: { 'line-color': '#15803d', 'line-width': 2.5, 'line-dasharray': [2, 2] },
    });
    map.addLayer({
      id: 'nascente-draft-points',
      type: 'circle',
      source: 'nascente-draft',
      filter: ['==', ['get', 'kind'], 'vertex'],
      paint: {
        'circle-radius': 5,
        'circle-color': '#ffffff',
        'circle-stroke-color': '#15803d',
        'circle-stroke-width': 2.5,
      },
    });

    map.addSource('nascente-structures', {
      type: 'geojson',
      data: structuresGeoJson as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addLayer({
      id: 'nascente-structures',
      type: 'circle',
      source: 'nascente-structures',
      paint: {
        'circle-radius': 6,
        'circle-color': [
          'match',
          ['get', 'structureType'],
          'storm_drain',
          '#06b6d4',
          'bridge',
          '#f59e0b',
          'dam',
          '#4f46e5',
          '#0284c7',
        ],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });

    addPickerLayers();
    addRadarLayer();
  }, [
    styleRevision,
    project?.id,
    project?.grid,
    project?.boundaryGeoJson,
    project?.riversGeoJson,
    reliefUrl,
    landUseUrl,
    effectiveRadarFrames,
    darkMode,
  ]);

  useEffect(() => {
    const canvas = floodCanvasRef.current;
    if (!canvas || !project?.grid) return;

    if (unpackedFrames.length === 0) {
      drawInterpolatedFloodCanvas(canvas, project.grid, null, null, 0, 0);
    } else {
      const maxIdx = unpackedFrames.length - 1;
      const clamped = Math.max(0, Math.min(maxIdx, playhead));
      const idxA = Math.floor(clamped);
      const idxB = Math.min(maxIdx, idxA + 1);
      const frac = clamped - idxA;
      drawInterpolatedFloodCanvas(
        canvas,
        project.grid,
        unpackedFrames[idxA],
        unpackedFrames[idxB],
        frac,
        animationPhase,
      );
    }

    mapRef.current?.triggerRepaint();
  }, [project?.grid, unpackedFrames, playhead, animationPhase, styleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const restorationSource = map.getSource('nascente-restoration') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (restorationSource) {
      restorationSource.setData(
        restorationPlansGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
      );
    }
  }, [restorationPlansGeoJson, styleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const draftSource = map.getSource('nascente-draft') as maplibregl.GeoJSONSource | undefined;
    if (draftSource) {
      draftSource.setData(
        draftGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
      );
    }
  }, [draftGeoJson, styleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const setVis = (layerId: string, visible: boolean) => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
      }
    };
    setVis('osm-tiles', !view3D && layers.basemap);
    setVis('satellite-tiles', view3D);
    setVis('nascente-hillshade-layer', view3D || layers.relief);
    setVis('nascente-buildings-3d', view3D && showBuildings3D);
    for (let i = 0; i < 6; i++) {
      setVis(`nascente-radar-${i}`, layers.rainClouds);
    }
    setVis('nascente-relief', !view3D && layers.relief);
    setVis('nascente-landuse', layers.landUse);
    setVis('nascente-rivers', layers.rivers);
    setVis('nascente-rivers-glow', layers.rivers);
    setVis('nascente-flood', layers.flood);

    if (map.getLayer('nascente-hillshade-layer')) {
      map.setPaintProperty('nascente-hillshade-layer', 'hillshade-exaggeration', view3D ? 0.85 : 0.52);
    }
    if (map.getLayer('nascente-relief')) {
      map.setPaintProperty('nascente-relief', 'raster-opacity', view3D ? 0 : 0.62);
    }
    if (map.getLayer('nascente-landuse')) {
      map.setPaintProperty('nascente-landuse', 'raster-opacity', view3D ? 0.12 : 0.38);
    }

    if (view3D && map.getSource('nascente-terrain-3d')) {
      map.setTerrain({ source: 'nascente-terrain-3d', exaggeration: terrainExaggeration });
      map.setSky({
        'sky-color': darkMode ? '#0f172a' : '#3b82f6',
        'horizon-color': darkMode ? '#1e293b' : '#e0f2fe',
        'fog-color': darkMode ? '#0f172a' : '#dbeafe',
        'sky-horizon-blend': 0.58,
        'horizon-fog-blend': 0.78,
        'fog-ground-blend': 0.52,
      });
    } else {
      map.setTerrain(null);
      map.setSky({});
    }
  }, [layers, view3D, terrainExaggeration, showBuildings3D, darkMode, styleRevision]);

  useEffect(() => {
    const wasEnabled = prevRainCloudsRef.current;
    prevRainCloudsRef.current = layers.rainClouds;
    const map = mapRef.current;
    if (!map || wasEnabled || !layers.rainClouds) return;
    if (map.getZoom() > 10) {
      map.easeTo({ zoom: 7.4, pitch: 0, bearing: 0, duration: 900 });
    }
  }, [layers.rainClouds]);

  useEffect(() => {
    if (!layers.rainClouds || effectiveRadarFrames.length <= 1) {
      setRadarFrameIndex(Math.max(0, effectiveRadarFrames.length - 1));
      return;
    }
    const timer = window.setInterval(() => {
      setRadarFrameIndex((prev) => (prev + 1) % effectiveRadarFrames.length);
    }, 700);
    return () => window.clearInterval(timer);
  }, [layers.rainClouds, effectiveRadarFrames.length]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || effectiveRadarFrames.length === 0) return;
    const activeIdx = radarFrameIndex % effectiveRadarFrames.length;
    for (let i = 0; i < effectiveRadarFrames.length; i++) {
      const layerId = `nascente-radar-${i}`;
      if (map.getLayer(layerId)) {
        map.setPaintProperty(
          layerId,
          'raster-opacity',
          layers.rainClouds && i === activeIdx ? 0.72 : 0,
        );
      }
    }
  }, [radarFrameIndex, layers.rainClouds, effectiveRadarFrames.length, styleRevision]);

  useEffect(() => {
    const canvas = rainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const shouldRenderRain = isPlaying && currentRainfallMmPerHour > 0.2;
    if (!shouldRenderRain) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const parent = canvas.parentElement;
    const w = parent ? parent.clientWidth : 800;
    const h = parent ? parent.clientHeight : 600;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const intensity = Math.min(1, currentRainfallMmPerHour / 45);
    const dropCount = Math.round(35 + intensity * 120);
    const drops = Array.from({ length: dropCount }, (_, i) => ({
      x: ((i * 73.13) % 1) * w,
      y: ((i * 37.91) % 1) * h,
      len: 10 + (i % 4) * 5 + intensity * 10,
      speed: 420 + (i % 5) * 90 + intensity * 260,
    }));

    let rafId = 0;
    let lastTs = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = darkMode
        ? `rgba(186, 230, 253, ${0.18 + intensity * 0.26})`
        : `rgba(2, 132, 199, ${0.16 + intensity * 0.24})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const drop of drops) {
        drop.x -= drop.speed * 0.16 * dt;
        drop.y += drop.speed * dt;
        if (drop.y > h) {
          drop.y = -drop.len;
          drop.x = Math.random() * (w + 120);
        }
        if (drop.x < -20) {
          drop.x = w + 20;
        }
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - drop.len * 0.16, drop.y + drop.len);
      }
      ctx.stroke();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [isPlaying, currentRainfallMmPerHour, darkMode]);

  useEffect(() => {
    if (prevView3DRef.current === view3D) return;
    prevView3DRef.current = view3D;
    const map = mapRef.current;
    if (!map) return;

    if (view3D) {
      let targetCenter: [number, number] | undefined;
      if (pending3DCenterRef.current) {
        targetCenter = pending3DCenterRef.current;
        pending3DCenterRef.current = null;
      } else if (project?.grid) {
        const [minLng, minLat, maxLng, maxLat] = project.grid.bbox;
        targetCenter = [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
      }
      map.easeTo({
        ...(targetCenter ? { center: targetCenter } : {}),
        pitch: 62,
        bearing: -26,
        zoom: Math.max(map.getZoom(), 14.5),
        duration: 950,
      });
    } else {
      map.easeTo({
        pitch: 0,
        bearing: 0,
        duration: 700,
      });
    }
  }, [view3D, project?.grid]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const pickSource = map.getSource('nascente-pick') as maplibregl.GeoJSONSource | undefined;
    if (pickSource) {
      pickSource.setData(
        realTerrainPreviewGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
      );
    }
  }, [realTerrainPreviewGeoJson, styleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const structSource = map.getSource('nascente-structures') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (structSource) {
      structSource.setData(
        structuresGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
      );
    }
  }, [structuresGeoJson, styleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    map.getCanvas().style.cursor =
      isDrawingRestoration || isPickingRealTerrain || Boolean(placingStructureType)
        ? 'crosshair'
        : '';
    if (!isDrawingRestoration && !placingStructureType) {
      setOutsideDrawWarning(false);
    }

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      if (isPickingRealTerrain) {
        onPickRealTerrainCenter([
          Number(e.lngLat.lng.toFixed(6)),
          Number(e.lngLat.lat.toFixed(6)),
        ]);
        return;
      }
      if (placingStructureType && project?.grid) {
        const cellIdx = locateCellAtLngLat(e.lngLat.lng, e.lngLat.lat, project.grid);
        if (cellIdx === null) {
          setOutsideDrawWarning(true);
          return;
        }
        setOutsideDrawWarning(false);
        onPlaceStructureAtPoint([
          Number(e.lngLat.lng.toFixed(6)),
          Number(e.lngLat.lat.toFixed(6)),
        ]);
        return;
      }
      if (!isDrawingRestoration) {
        if (project?.grid && !view3D) {
          const cellIdx = locateCellAtLngLat(e.lngLat.lng, e.lngLat.lat, project.grid);
          if (cellIdx !== null) {
            pending3DCenterRef.current = [e.lngLat.lng, e.lngLat.lat];
            onToggleView3D(true);
          }
        }
        return;
      }
      if (!project?.grid) return;
      const cellIdx = locateCellAtLngLat(e.lngLat.lng, e.lngLat.lat, project.grid);
      if (cellIdx === null) {
        setOutsideDrawWarning(true);
        return;
      }
      setOutsideDrawWarning(false);
      onAddDraftPoint([
        Number(e.lngLat.lng.toFixed(6)),
        Number(e.lngLat.lat.toFixed(6)),
      ]);
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
      if (map.getCanvas()) {
        map.getCanvas().style.cursor = '';
      }
    };
  }, [
    isDrawingRestoration,
    isPickingRealTerrain,
    placingStructureType,
    project?.grid,
    view3D,
    onToggleView3D,
    onAddDraftPoint,
    onPlaceStructureAtPoint,
    onPickRealTerrainCenter,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleMouseMove = (e: maplibregl.MapMouseEvent) => {
      if (!project?.grid || !project.elevationMeters || !project.landUseGrid) {
        setInspection(null);
        return;
      }
      const cellIdx = locateCellAtLngLat(e.lngLat.lng, e.lngLat.lat, project.grid);
      if (cellIdx === null) {
        setInspection(null);
        return;
      }
      const elev = project.elevationMeters[cellIdx];
      const landUseCode = project.landUseGrid[cellIdx];
      const spec = LAND_USE_CATALOG[landUseCode] ?? LAND_USE_CATALOG.pasture_degraded;

      let depthMeters = 0;
      if (unpackedFrames.length > 0) {
        const maxIdx = unpackedFrames.length - 1;
        const clamped = Math.max(0, Math.min(maxIdx, playhead));
        const idxA = Math.floor(clamped);
        const idxB = Math.min(maxIdx, idxA + 1);
        const frac = clamped - idxA;
        const dA = unpackedFrames[idxA][cellIdx];
        const dB = unpackedFrames[idxB][cellIdx];
        depthMeters = dA + (dB - dA) * frac;
      }

      const band = getDepthBand(depthMeters);
      setInspection({
        elevationMeters: elev,
        landUseLabel: spec.label,
        curveNumber: spec.curveNumber,
        depthMeters,
        severityLabel: band?.severityLabel ?? null,
      });
    };

    const handleMouseLeave = () => setInspection(null);

    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseLeave);

    return () => {
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseLeave);
    };
  }, [project?.grid, project?.elevationMeters, project?.landUseGrid, unpackedFrames, playhead]);

  const layerItems: Array<{
    key: keyof LayerVisibility;
    label: string;
    icon: typeof Mountain;
    accent: string;
  }> = [
    { key: 'basemap', label: 'Mapa base (OSM)', icon: MapIcon, accent: 'text-slate-600 dark:text-slate-300' },
    { key: 'rainClouds', label: 'Nuvens de Chuva (Radar)', icon: CloudRain, accent: 'text-sky-600 dark:text-sky-300' },
    { key: 'relief', label: 'Relevo (MDT)', icon: Mountain, accent: 'text-amber-700 dark:text-amber-400' },
    { key: 'rivers', label: 'Rios', icon: Waves, accent: 'text-sky-700 dark:text-sky-400' },
    { key: 'landUse', label: 'Uso do Solo', icon: Trees, accent: 'text-emerald-700 dark:text-emerald-400' },
    { key: 'flood', label: 'Alagamento', icon: Droplets, accent: 'text-blue-700 dark:text-blue-400' },
  ];

  const landUseLegendItems = [
    LAND_USE_CATALOG.native_forest,
    LAND_USE_CATALOG.pasture_good,
    LAND_USE_CATALOG.pasture_degraded,
    LAND_USE_CATALOG.exposed_soil,
    LAND_USE_CATALOG.urban_impervious,
  ];

  const activeRadarFrame =
    effectiveRadarFrames.length > 0
      ? effectiveRadarFrames[radarFrameIndex % effectiveRadarFrames.length]
      : null;

  const activeRadarTimeLabel = useMemo(() => {
    if (!activeRadarFrame?.timeIso) return '';
    const dt = new Date(activeRadarFrame.timeIso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }, [activeRadarFrame?.timeIso]);

  const handleZoomOutForRadar = () => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: 7.2, pitch: 0, bearing: 0, duration: 850 });
  };

  const handleZoomBackToProject = () => {
    const map = mapRef.current;
    if (!map || !project?.grid) return;
    const [minLng, minLat, maxLng, maxLat] = project.grid.bbox;
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 52, duration: 750 },
    );
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--bg-muted)]">
      <canvas ref={floodCanvasRef} width={280} height={280} className="hidden" />
      <div ref={containerRef} className="h-full w-full" aria-label="Mapa interativo da bacia hidrográfica" />
      <canvas
        ref={rainCanvasRef}
        className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
        aria-hidden="true"
      />

      <div className="absolute left-3 top-3 z-10 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLayersOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-3 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-md backdrop-blur-sm transition hover:bg-[var(--bg-muted)]"
          >
            <Layers className="h-4 w-4 text-[var(--forest-primary)]" />
            Camadas
          </button>

          <button
            type="button"
            onClick={() => onToggleView3D(!view3D)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold shadow-md backdrop-blur-sm transition ${
              view3D
                ? 'border-sky-500 bg-sky-600 text-white hover:bg-sky-700'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)]/95 text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
            }`}
            title={
              view3D
                ? 'Voltar para o mapa plano 2D'
                : 'Abrir visualização 3D real com satélite e relevo SRTM'
            }
          >
            <Box className="h-4 w-4" />
            {view3D ? 'Sair do 3D' : 'Visão 3D Real'}
          </button>
        </div>

        {layersOpen && (
          <div className="w-48 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 p-2.5 shadow-md backdrop-blur-sm">
            <p className="mb-2 text-[11px] font-medium text-[var(--text-secondary)]">
              Ligar / desligar camadas
            </p>
            <div className="space-y-1.5">
              {layerItems.map(({ key, label, icon: Icon, accent }) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs transition hover:bg-[var(--bg-muted)]"
                >
                  <span className="flex items-center gap-2 text-[var(--text-primary)]">
                    <Icon className={`h-3.5 w-3.5 ${accent}`} />
                    {label}
                  </span>
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={() => onToggleLayer(key)}
                    className="h-3.5 w-3.5 accent-[#1b5e3c]"
                  />
                </label>
              ))}
            </div>
            {layers.landUse && (
              <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Cores do Uso do Solo
                </p>
                <div className="space-y-1">
                  {landUseLegendItems.map((spec) => (
                    <div key={spec.code} className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="flex items-center gap-1.5 truncate text-[var(--text-primary)]">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs border border-black/15"
                          style={{ backgroundColor: spec.color }}
                        />
                        {spec.label}
                      </span>
                      <span className="font-mono text-[9px] text-[var(--text-secondary)]">
                        CN {spec.curveNumber}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <MapSearchBar
        onSelectLocation={onSearchSelectLocation}
        selectedLabel={realTerrainLabel}
        isPickingRealTerrain={isPickingRealTerrain}
        isLoadingTerrain={isLoadingRealTerrain}
        onAnalyzeSelectedTerrain={onAnalyzeSelectedTerrain}
        onClearSelection={onCancelPickingRealTerrain}
      />

      {!isPickingRealTerrain && placingStructureType && (
        <div
          className={`pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg ${
            outsideDrawWarning
              ? 'border-amber-400 bg-amber-600'
              : 'border-sky-500/60 bg-sky-700'
          }`}
        >
          {outsideDrawWarning
            ? 'Clique DENTRO da área da bacia para posicionar a estrutura'
            : placingStructureType === 'storm_drain'
              ? 'Clique dentro da bacia para posicionar um Bueiro / Galeria'
              : placingStructureType === 'bridge'
                ? 'Clique sobre a calha/rio para posicionar uma Ponte'
                : 'Clique no vale para posicionar uma Barragem / Piscinão'}
        </div>
      )}

      {!isPickingRealTerrain && !placingStructureType && isDrawingRestoration && (
        <div
          className={`pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg ${
            outsideDrawWarning
              ? 'border-amber-400 bg-amber-600'
              : 'border-emerald-600/50 bg-emerald-700'
          }`}
        >
          {outsideDrawWarning
            ? 'Clique DENTRO da área delimitada da bacia para marcar o reflorestamento'
            : `Clique dentro da bacia para marcar os vértices (${draftPolygonPoints.length} pontos)`}
        </div>
      )}

      {!isPickingRealTerrain && !isDrawingRestoration && !placingStructureType && view3D && (
        <div className="absolute left-1/2 top-16 z-10 flex -translate-x-1/2 flex-wrap items-center gap-2.5 rounded-full border border-sky-400/50 bg-slate-900/90 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-sm">
          <span className="flex items-center gap-1.5">
            <Mountain className="h-3.5 w-3.5 text-sky-300" />
            Relevo {terrainExaggeration.toFixed(1)}x
          </span>
          <input
            type="range"
            min={1}
            max={4.5}
            step={0.2}
            value={terrainExaggeration}
            onChange={(e) => setTerrainExaggeration(Number(e.target.value))}
            aria-label="Intensidade do relevo 3D"
            className="h-1.5 w-20 cursor-pointer accent-sky-400"
          />
          <button
            type="button"
            onClick={() => setShowBuildings3D((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
              showBuildings3D
                ? 'bg-sky-500 text-white'
                : 'bg-white/15 text-slate-200 hover:bg-white/25'
            }`}
          >
            <Building2 className="h-3 w-3" />
            Prédios 3D
          </button>
          <span className="hidden text-[10px] font-normal text-sky-200/85 md:inline">
            • Botão direito gira
          </span>
        </div>
      )}

      {!isPickingRealTerrain && !isDrawingRestoration && !placingStructureType && !view3D && project?.isFictionalSample && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full border border-amber-500/40 bg-[var(--bg-card)]/95 px-3 py-1 text-[11px] font-semibold text-amber-800 shadow-sm backdrop-blur-sm dark:text-amber-300">
          Dados Fictícios • Clique na área para abrir 3D
        </div>
      )}

      {!isPickingRealTerrain && !isDrawingRestoration && !placingStructureType && !view3D && project && !project.isFictionalSample && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full border border-emerald-500/40 bg-[var(--bg-card)]/95 px-3 py-1 text-[11px] font-semibold text-emerald-800 shadow-sm backdrop-blur-sm dark:text-emerald-300">
          Terreno Real (Sentinel-2 + SRTM) • Clique na área para abrir 3D Real
        </div>
      )}

      {inspection && (
        <div className="pointer-events-none absolute bottom-4 right-14 z-10 hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-3 py-2 text-[11px] shadow-md backdrop-blur-sm sm:block">
          <div className="font-semibold text-[var(--text-primary)]">
            {inspection.landUseLabel}{' '}
            <span className="font-mono text-[10px] text-[var(--text-secondary)]">
              (CN {inspection.curveNumber})
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-3 font-mono text-[11px] text-[var(--text-secondary)]">
            <span>Cota: {inspection.elevationMeters.toFixed(1)} m</span>
            <span className="font-semibold text-[var(--water-primary)]">
              Água: {inspection.depthMeters.toFixed(2)} m
              {inspection.severityLabel ? ` (${inspection.severityLabel})` : ''}
            </span>
          </div>
        </div>
      )}

      {layers.rainClouds && (
        <div className="absolute bottom-20 left-1/2 z-10 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-sky-500/45 bg-[var(--bg-card)]/95 px-3 py-2 text-[11px] shadow-lg backdrop-blur-sm lg:bottom-4">
          <span className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
            <Radar className="h-3.5 w-3.5 animate-pulse" />
            Ondas de Chuva (Radar)
            {activeRadarTimeLabel && (
              <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                {activeRadarTimeLabel}
              </span>
            )}
          </span>

          <div className="hidden items-center gap-1 text-[10px] text-[var(--text-secondary)] sm:flex">
            <span className="h-2.5 w-2.5 rounded-full bg-[#88d8f7]" title="Chuva fraca" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" title="Moderada" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#facc15]" title="Forte" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]" title="Tempestade" />
          </div>

          <button
            type="button"
            onClick={handleZoomOutForRadar}
            className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-sky-700"
            title="Afastar zoom para visualizar frentes de chuva na região"
          >
            <ZoomOut className="h-3 w-3" />
            Ver frente
          </button>

          {project?.grid && (
            <button
              type="button"
              onClick={handleZoomBackToProject}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
              title="Centralizar novamente na área simulada"
            >
              <LocateFixed className="h-3 w-3" />
              Área
            </button>
          )}
        </div>
      )}

      <div className="pointer-events-auto absolute bottom-20 left-3 z-10 lg:bottom-4">
        <DepthLegend />
      </div>
    </div>
  );
}
