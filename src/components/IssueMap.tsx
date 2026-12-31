import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { IssueRow } from '../lib/database.types';
import {
  CATEGORY_MAP,
  DEFAULT_MAP_CENTER,
  STATUS_MAP,
  STATUSES,
} from './constants';

function createPinIcon(color: string) {
  return L.divIcon({
    className: 'custom-marker',
    html: `<div class="marker-pin" style="background:${color}"><div class="marker-pin-inner"></div></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 24],
    popupAnchor: [0, -24],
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
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectIssue);
  onSelectRef.current = onSelectIssue;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_MAP_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = group;

    // Ensure proper layout after mount
    const timer = window.setTimeout(() => map.invalidateSize(), 100);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (issues.length === 0) {
      map.setView(DEFAULT_MAP_CENTER, 12);
      return;
    }

    const bounds = L.latLngBounds([]);

    for (const issue of issues) {
      const status = STATUS_MAP[issue.status];
      const category = CATEGORY_MAP[issue.category];
      const marker = L.marker([issue.latitude, issue.longitude], {
        icon: createPinIcon(status.dot),
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'map-popup';
      popupEl.innerHTML = `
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
      bounds.extend([issue.latitude, issue.longitude]);
    }

    if (bounds.isValid()) {
      if (issues.length === 1) {
        map.setView([issues[0]!.latitude, issues[0]!.longitude], 15);
      } else {
        map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
      }
    }
  }, [issues]);

  return (
    <div className="map-shell">
      <div className="map-toolbar">
        <span>
          Showing <strong>{issues.length}</strong>{' '}
          {issues.length === 1 ? 'issue' : 'issues'} on the map
        </span>
        <div className="map-legend">
          {STATUSES.map((s) => (
            <span key={s.value} className="legend-item">
              <span className="status-dot" style={{ background: s.dot }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>
      <div ref={containerRef} className="leaflet-host" aria-label="Civic issues map" />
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
      center: [latitude, longitude],
      zoom: 14,
      scrollWheelZoom: interactive,
      dragging: interactive,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([latitude, longitude], {
      icon: createPinIcon('#B84A27'),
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
