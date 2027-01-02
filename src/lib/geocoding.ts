import { FOCUS_AREA } from '../components/constants';
import { MEERPET_BOUNDARY_GEOJSON } from './meerpetBoundary';

export interface GeocodeResult {
  id: string;
  displayName: string;
  shortName: string;
  latitude: number;
  longitude: number;
}

export type FocusBoundaryGeoJson =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] };

interface NominatimSearchItem {
  place_id: number;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
  geojson?: {
    type?: string;
    coordinates?: unknown;
  };
}

/**
 * Searches real places, streets, colonies, and landmarks via OpenStreetMap Nominatim
 * (free, no API key), biased toward the active focus area / Hyderabad.
 */
export async function searchLocations(
  query: string,
  signal?: AbortSignal
): Promise<GeocodeResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    q: trimmed,
    format: 'jsonv2',
    limit: '5',
    addressdetails: '1',
    countrycodes: 'in',
    viewbox: FOCUS_AREA.viewbox,
    bounded: '0',
  });

  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
    {
      signal,
      headers: {
        Accept: 'application/json',
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Location search failed (HTTP ${response.status}).`);
  }

  const items = (await response.json()) as NominatimSearchItem[];
  return items
    .map((item) => {
      const latitude = Number(item.lat);
      const longitude = Number(item.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      const parts = item.display_name.split(',').map((p) => p.trim());
      const shortName =
        item.name?.trim() || parts.slice(0, 2).join(', ') || item.display_name;
      return {
        id: String(item.place_id),
        displayName: item.display_name,
        shortName,
        latitude: Number(latitude.toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
      };
    })
    .filter((r): r is GeocodeResult => r !== null);
}

/**
 * Returns the verified Meerpet–Jillelguda municipal border polygon immediately
 * (no network delay, and avoids Nominatim matching Uppal's "Ward 4 Meerpet H.B Colony"
 * 15 km away).
 */
export async function fetchFocusBoundary(): Promise<FocusBoundaryGeoJson> {
  return MEERPET_BOUNDARY_GEOJSON;
}

/**
 * Great-circle Haversine distance in meters.
 */
export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = ring[i];
    const pj = ring[j];
    if (!pi || !pj) continue;
    const xi = pi[0] ?? 0;
    const yi = pi[1] ?? 0;
    const xj = pj[0] ?? 0;
    const yj = pj[1] ?? 0;

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lng: number, lat: number, rings: number[][][]): boolean {
  const outer = rings[0];
  if (!outer || !pointInRing(lng, lat, outer)) return false;
  // Exclude interior holes if present
  for (let i = 1; i < rings.length; i++) {
    const hole = rings[i];
    if (hole && pointInRing(lng, lat, hole)) return false;
  }
  return true;
}

/**
 * Checks whether a coordinate falls inside the focus area (using the real OSM
 * polygon when loaded, or falling back to the configured circular radius).
 */
export function isPointInsideFocusArea(
  latitude: number,
  longitude: number,
  boundary: FocusBoundaryGeoJson | null
): boolean {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;

  if (boundary?.type === 'Polygon') {
    return pointInPolygon(longitude, latitude, boundary.coordinates);
  }
  if (boundary?.type === 'MultiPolygon') {
    return boundary.coordinates.some((poly) =>
      pointInPolygon(longitude, latitude, poly)
    );
  }

  return (
    distanceMeters(
      latitude,
      longitude,
      FOCUS_AREA.center[0],
      FOCUS_AREA.center[1]
    ) <= FOCUS_AREA.radiusMeters
  );
}
