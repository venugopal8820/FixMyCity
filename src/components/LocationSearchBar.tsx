import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { searchLocations, type GeocodeResult } from '../lib/geocoding';

interface LocationSearchBarProps {
  placeholder?: string;
  onSelect: (result: GeocodeResult) => void;
  onClear?: () => void;
  compact?: boolean;
}

export function LocationSearchBar({
  placeholder = 'Search street, colony, or landmark…',
  onSelect,
  onClear,
  compact = false,
}: LocationSearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const skipSearchRef = useRef(false);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Debounced Nominatim search with AbortController
  useEffect(() => {
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      setLoading(false);
      setOpen(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const items = await searchLocations(trimmed, controller.signal);
        setResults(items);
        setOpen(true);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError('Could not search right now. Check your connection.');
        setResults([]);
        setOpen(true);
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handlePick(item: GeocodeResult) {
    skipSearchRef.current = true;
    setQuery(item.shortName);
    setOpen(false);
    setResults([]);
    setError(null);
    onSelect(item);
  }

  function handleClear() {
    skipSearchRef.current = true;
    setQuery('');
    setResults([]);
    setError(null);
    setOpen(false);
    onClear?.();
  }

  return (
    <div
      ref={wrapRef}
      className={`map-search-wrap ${compact ? 'compact' : ''}`}
    >
      <div className="map-search-input-row">
        {loading ? (
          <Loader2 size={15} className="map-search-icon spin" />
        ) : (
          <Search size={15} className="map-search-icon" />
        )}
        <input
          type="text"
          className="input map-search-input"
          placeholder={placeholder}
          value={query}
          aria-label={placeholder}
          onFocus={() => {
            if (results.length > 0 || error) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (results[0]) handlePick(results[0]);
            }
          }}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query.length > 0 && (
          <button
            type="button"
            className="map-search-clear"
            aria-label="Clear location search"
            onClick={handleClear}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className="map-search-dropdown" role="listbox">
          {error ? (
            <div className="map-search-empty">{error}</div>
          ) : results.length === 0 ? (
            <div className="map-search-empty">
              {loading ? 'Searching…' : 'No matching places found.'}
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                role="option"
                className="map-search-option"
                onClick={() => handlePick(item)}
              >
                <MapPin size={14} className="map-search-option-icon" />
                <span className="map-search-option-text">
                  <strong>{item.shortName}</strong>
                  <small>{item.displayName}</small>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
