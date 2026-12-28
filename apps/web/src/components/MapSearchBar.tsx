import { useEffect, useRef, useState } from 'react';
import { Globe2, Loader2, MapPin, Search, X } from 'lucide-react';
import type { GeocodeResultDto } from '@nascente/shared-types';
import { nascenteApi } from '../services/api';

interface MapSearchBarProps {
  onSelectLocation: (location: { lng: number; lat: number; label: string }) => void;
  selectedLabel: string | null;
  isPickingRealTerrain: boolean;
  isLoadingTerrain: boolean;
  onAnalyzeSelectedTerrain: () => Promise<void>;
  onClearSelection: () => void;
}

export function MapSearchBar({
  onSelectLocation,
  selectedLabel,
  isPickingRealTerrain,
  isLoadingTerrain,
  onAnalyzeSelectedTerrain,
  onClearSelection,
}: MapSearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResultDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    setSearching(true);
    setSearchError(null);
    setDropdownOpen(true);
    try {
      const items = await nascenteApi.geocodeLocation(trimmed);
      setResults(items);
      if (items.length === 0) {
        setSearchError('Nenhum local encontrado. Tente incluir cidade ou estado.');
      } else if (items.length === 1) {
        const only = items[0];
        const shortLabel = only.displayName.split(',').slice(0, 2).join(', ');
        onSelectLocation({ lng: only.lng, lat: only.lat, label: shortLabel });
        setQuery(shortLabel);
        setDropdownOpen(false);
      }
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Erro ao pesquisar local.');
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (item: GeocodeResultDto) => {
    const shortLabel = item.displayName.split(',').slice(0, 2).join(', ');
    setQuery(shortLabel);
    setDropdownOpen(false);
    setSearchError(null);
    onSelectLocation({ lng: item.lng, lat: item.lat, label: shortLabel });
  };

  return (
    <div
      ref={containerRef}
      className="pointer-events-auto absolute left-1/2 top-3 z-20 flex w-[min(92%,26rem)] -translate-x-1/2 flex-col items-center gap-1.5"
    >
      <form
        onSubmit={handleSubmit}
        className="flex w-full items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/96 px-3 py-1.5 shadow-lg backdrop-blur-md"
      >
        <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (searchError) setSearchError(null);
          }}
          onFocus={() => {
            if (results.length > 0) setDropdownOpen(true);
          }}
          placeholder="Pesquisar cidade, bairro, região ou rio..."
          aria-label="Pesquisar cidade ou local no mapa"
          className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setSearchError(null);
              setDropdownOpen(false);
            }}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            aria-label="Limpar busca"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="submit"
          disabled={searching || query.trim().length < 2}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--water-primary)] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
        >
          {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Ir'}
        </button>
      </form>

      {dropdownOpen && (results.length > 0 || searchError) && (
        <div className="w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/98 shadow-xl backdrop-blur-md">
          {searchError ? (
            <div className="px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {searchError}
            </div>
          ) : (
            <ul className="max-h-52 divide-y divide-[var(--border-subtle)] overflow-y-auto">
              {results.map((item) => (
                <li key={`${item.lat}-${item.lng}-${item.displayName}`}>
                  <button
                    type="button"
                    onClick={() => handlePickResult(item)}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--water-primary)]" />
                    <span className="line-clamp-2">{item.displayName}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {isPickingRealTerrain && (
        <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-[var(--bg-card)]/96 px-3 py-2 text-[11px] shadow-lg backdrop-blur-md">
          <span className="truncate font-semibold text-[var(--text-primary)]">
            {selectedLabel ? `Local: ${selectedLabel}` : 'Clique no mapa para ajustar o recorte'}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isLoadingTerrain}
              onClick={() => void onAnalyzeSelectedTerrain()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--forest-primary)] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[var(--forest-hover)] disabled:opacity-55"
            >
              {isLoadingTerrain ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Globe2 className="h-3.5 w-3.5" />
              )}
              {isLoadingTerrain ? 'Carregando...' : 'Analisar este terreno'}
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="rounded-lg border border-[var(--border-subtle)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label="Cancelar seleção"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
