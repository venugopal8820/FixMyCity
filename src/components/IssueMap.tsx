import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair } from 'lucide-react';
import type { IssueRow } from '../lib/database.types';
import {
  isPointInsideFocusArea,
  type FocusBoundaryGeoJson,
  type GeocodeResult,
} from '../lib/geocoding';
import {
  MEERPET_BOUNDARY_GEOJSON,
  MEERPET_MAX_BOUNDS,
} from '../lib/meerpetBoundary';
import {
  CATEGORY_MAP,
  DEFAULT_MAP_CENTER,
  FOCUS_AREA,
  STATUS_MAP,
  STATUSES,
} from './constants';
import { LocationSearchBar } from './LocationSearchBar';

function createPinIcon(color: string, insideFocus = true) {
  const ring = insideFocus ? `<div class="marker-pin-ring" style="border-color:${color}"></div>` : '';
  return L.divIcon({
    className: `custom-marker ${insideFocus ? 'marker-inside' : 'marker-outside'}`,
    html: `${ring}<div class="marker-pin" style="background:${color}"><div class="marker-pin-inner"></div></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 24],
    popupAnchor: [0, -24],
  });
}

function createSearchPinIcon() {
  return L.divIcon({
    className: 'custom-marker',
    html: `<div class="marker-search-pin"><div class="marker-pin-inner"></div></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
    popupAnchor: [0, -22],
  });
}

function escapeHtml(text: string): string {
  const el = document.createElement('div');
  el.textContent = text;
  return el.innerHTML;
}

interface IssueMapProps {
  issues: IssueRow[];
  onSelectIssue: (issue: IssueRow) => void;
}

export function IssueMap({ issues, onSelectIssue }: IssueMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const focusLayerRef = useRef<L.LayerGroup | null>(null);
  const focusBoundsRef = useRef<L.LatLngBounds | null>(null);
  const issueLayerRef = useRef<L.LayerGroup | null>(null);
  const searchLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectIssue);
  onSelectRef.current = onSelectIssue;

  const boundary: FocusBoundaryGeoJson = MEERPET_BOUNDARY_GEOJSON;
  const [focusOnly, setFocusOnly] = useState(false);

  // Split counts for issues inside vs outside Meerpet
  const { insideCount, outsideCount, displayedIssues } = useMemo(() => {
    const inside: IssueRow[] = [];
    const outside: IssueRow[] = [];
    for (const issue of issues) {
      if (isPointInsideFocusArea(issue.latitude, issue.longitude, boundary)) {
        inside.push(issue);
      } else {
        outside.push(issue);
      }
    }
    return {
      insideCount: inside.length,
      outsideCount: outside.length,
      displayedIssues: focusOnly ? inside : issues,
    };
  }, [issues, boundary, focusOnly]);

  const zoomToFocusArea = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (focusBoundsRef.current && focusBoundsRef.current.isValid()) {
      map.fitBounds(focusBoundsRef.current, { padding: [36, 36], maxZoom: 14 });
    } else {
      map.setView(FOCUS_AREA.center, 14);
    }
  }, []);

  // Initialize Leaflet map centered on Meerpet
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: FOCUS_AREA.center,
      zoom: 14,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    focusLayerRef.current = L.layerGroup().addTo(map);
    issueLayerRef.current = L.layerGroup().addTo(map);
    searchLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const timer = window.setTimeout(() => map.invalidateSize(), 100);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      focusLayerRef.current = null;
      issueLayerRef.current = null;
      searchLayerRef.current = null;
      focusBoundsRef.current = null;
    };
  }, []);

  // Draw the verified Meerpet–Jillelguda border polygon overlay
  useEffect(() => {
    const map = mapRef.current;
    const focusGroup = focusLayerRef.current;
    if (!map || !focusGroup) return;

    focusGroup.clearLayers();

    const style: L.PathOptions = {
      color: '#B84A27',
      weight: 3,
      dashArray: '8 5',
      fillColor: '#B84A27',
      fillOpacity: 0.09,
    };

    const geoLayer = L.geoJSON(boundary, { style }).addTo(focusGroup);
    geoLayer.bindTooltip(`${FOCUS_AREA.name} Border`, {
      sticky: true,
      direction: 'top',
    });
    const bounds = geoLayer.getBounds();

    // Small crisp label anchored at center of Meerpet
    L.marker([FOCUS_AREA.center[0], FOCUS_AREA.center[1]], {
      interactive: false,
      icon: L.divIcon({
        className: 'focus-zone-label-wrap',
        html: `<span class="focus-zone-label">${escapeHtml(FOCUS_AREA.name)}</span>`,
        iconSize: [0, 0],
      }),
    }).addTo(focusGroup);

    focusBoundsRef.current = bounds;
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    }
  }, [boundary]);

  // Render issue markers (vivid + pulsing ring inside Meerpet, muted outside)
  useEffect(() => {
    const map = mapRef.current;
    const group = issueLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    for (const issue of displayedIssues) {
      const status = STATUS_MAP[issue.status];
      const category = CATEGORY_MAP[issue.category];
      const inside = isPointInsideFocusArea(
        issue.latitude,
        issue.longitude,
        boundary
      );

      const marker = L.marker([issue.latitude, issue.longitude], {
        icon: createPinIcon(status.dot, inside),
        zIndexOffset: inside ? 200 : 0,
      });

      const zoneBadge = inside
        ? `<span class="popup-zone-badge inside">In ${escapeHtml(FOCUS_AREA.name)}</span>`
        : `<span class="popup-zone-badge outside">Outside ${escapeHtml(FOCUS_AREA.name)}</span>`;

      const popupEl = document.createElement('div');
      popupEl.className = 'map-popup';
      popupEl.innerHTML = `
        <div style="margin-bottom:5px">${zoneBadge}</div>
        <p class="map-popup-title">${escapeHtml(issue.title)}</p>
        <p class="map-popup-meta">
          <strong>${escapeHtml(category.shortLabel)}</strong> · ${escapeHtml(status.label)}<br/>
          ${escapeHtml(issue.address)}
        </p>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'map-popup-btn';
      btn.textContent = 'View details';
      btn.addEventListener('click', () => onSelectRef.current(issue));
      popupEl.appendChild(btn);

      marker.bindPopup(popupEl);
      marker.addTo(group);
    }
  }, [displayedIssues, boundary]);

  function handleSearchSelect(result: GeocodeResult) {
    const map = mapRef.current;
    const searchGroup = searchLayerRef.current;
    if (!map || !searchGroup) return;

    searchGroup.clearLayers();
    const marker = L.marker([result.latitude, result.longitude], {
      icon: createSearchPinIcon(),
      zIndexOffset: 500,
    }).addTo(searchGroup);

    marker
      .bindPopup(
        `<div class="map-popup">
          <p class="map-popup-title">${escapeHtml(result.shortName)}</p>
          <p class="map-popup-meta">${escapeHtml(result.displayName)}</p>
        </div>`
      )
      .openPopup();

    map.flyTo([result.latitude, result.longitude], 16, { duration: 0.9 });
  }

  function handleSearchClear() {
    searchLayerRef.current?.clearLayers();
  }

  return (
    <div className="map-shell">
      {/* Location Search & Focus Controls */}
      <div className="map-search-bar">
        <LocationSearchBar
          placeholder={`Search street, colony, or landmark in ${FOCUS_AREA.name}…`}
          onSelect={handleSearchSelect}
          onClear={handleSearchClear}
        />

        <div className="map-controls">
          <div className="status-pills" role="group" aria-label="Area filter">
            <button
              type="button"
              className={`status-pill-btn ${!focusOnly ? 'active' : ''}`}
              onClick={() => setFocusOnly(false)}
            >
              All Areas ({issues.length})
            </button>
            <button
              type="button"
              className={`status-pill-btn ${focusOnly ? 'active' : ''}`}
              onClick={() => setFocusOnly(true)}
            >
              {FOCUS_AREA.name} Only ({insideCount})
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={zoomToFocusArea}
            title={`Center map on ${FOCUS_AREA.name}`}
          >
            <Crosshair size={13} /> Focus {FOCUS_AREA.name}
          </button>
        </div>
      </div>

      {/* Status Counts & Legend */}
      <div className="map-toolbar">
        <span>
          <strong style={{ color: '#9C3B1C' }}>{insideCount}</strong> in{' '}
          {FOCUS_AREA.name}
          {outsideCount > 0 && (
            <>
              {' '}
              · <strong>{outsideCount}</strong> outside
            </>
          )}
        </span>
        <div className="map-legend">
          <span className="legend-item">
            <span className="legend-zone-swatch" />
            {FOCUS_AREA.name} zone
          </span>
          {STATUSES.map((s) => (
            <span key={s.value} className="legend-item">
              <span className="status-dot" style={{ background: s.dot }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <div
        ref={containerRef}
        className="leaflet-host"
        aria-label={`Civic issues map focused on ${FOCUS_AREA.name}`}
      />
    </div>
  );
}

interface LocationPickerMapProps {
  latitude: number;
  longitude: number;
  onChange?: (lat: number, lng: number) => void;
  interactive?: boolean;
  className?: string;
}

export function LocationPickerMap({
  latitude,
  longitude,
  onChange,
  interactive = true,
  className = 'leaflet-picker',
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [
        Number.isFinite(latitude) ? latitude : DEFAULT_MAP_CENTER[0],
        Number.isFinite(longitude) ? longitude : DEFAULT_MAP_CENTER[1],
      ],
      zoom: 15,
      minZoom: interactive ? 13 : undefined,
      maxBounds: interactive ? MEERPET_MAX_BOUNDS : undefined,
      maxBoundsViscosity: interactive ? 0.75 : undefined,
      scrollWheelZoom: interactive,
      dragging: interactive,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    // Show exact Meerpet border polygon inside the report picker too
    L.geoJSON(MEERPET_BOUNDARY_GEOJSON, {
      style: {
        color: '#B84A27',
        weight: 2,
        dashArray: '6 4',
        fillColor: '#B84A27',
        fillOpacity: 0.06,
      },
      interactive: false,
    }).addTo(map);

    const marker = L.marker([latitude, longitude], {
      icon: createPinIcon('#B84A27', true),
      draggable: interactive,
    }).addTo(map);

    if (interactive) {
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current?.(
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6))
        );
      });

      map.on('click', (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        onChangeRef.current?.(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    marker.setLatLng([latitude, longitude]);
    map.panTo([latitude, longitude], { animate: true });
  }, [latitude, longitude]);

  return <div ref={containerRef} className={className} />;
}
