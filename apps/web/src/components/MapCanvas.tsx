import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Layers, Mountain, Waves, Trees, Droplets } from 'lucide-react';
import { DepthLegend } from './DepthLegend';

export interface LayerVisibility {
  relief: boolean;
  rivers: boolean;
  landUse: boolean;
  flood: boolean;
}

interface MapCanvasProps {
  darkMode: boolean;
  layers: LayerVisibility;
  onToggleLayer: (layer: keyof LayerVisibility) => void;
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
        paint: {
          'background-color': darkMode ? '#0f1c18' : '#e6efe9',
        },
      },
      {
        id: 'osm-tiles',
        type: 'raster',
        source: 'osm',
        paint: {
          'raster-opacity': darkMode ? 0.52 : 0.85,
          'raster-saturation': darkMode ? -0.45 : -0.15,
          'raster-brightness-max': darkMode ? 0.65 : 1,
        },
      },
    ],
  };
}

export function MapCanvas({ darkMode, layers, onToggleLayer }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [layersOpen, setLayersOpen] = useState(true);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildBasemapStyle(darkMode),
      center: [-46.6333, -23.5505],
      zoom: 12,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right');

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setStyle(buildBasemapStyle(darkMode));
  }, [darkMode]);

  const layerItems: Array<{
    key: keyof LayerVisibility;
    label: string;
    icon: typeof Mountain;
    accent: string;
  }> = [
    { key: 'relief', label: 'Relevo (MDT)', icon: Mountain, accent: 'text-amber-700 dark:text-amber-400' },
    { key: 'rivers', label: 'Rios', icon: Waves, accent: 'text-sky-700 dark:text-sky-400' },
    { key: 'landUse', label: 'Uso do Solo', icon: Trees, accent: 'text-emerald-700 dark:text-emerald-400' },
    { key: 'flood', label: 'Alagamento', icon: Droplets, accent: 'text-blue-700 dark:text-blue-400' },
  ];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--bg-muted)]">
      <div ref={containerRef} className="h-full w-full" aria-label="Mapa interativo da bacia hidrográfica" />

      <div className="absolute left-3 top-3 z-10 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setLayersOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-3 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-md backdrop-blur-sm transition hover:bg-[var(--bg-muted)]"
        >
          <Layers className="h-4 w-4 text-[var(--forest-primary)]" />
          Camadas
        </button>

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
          </div>
        )}
      </div>

      <div className="pointer-events-auto absolute bottom-4 left-3 z-10">
        <DepthLegend />
      </div>
    </div>
  );
}
