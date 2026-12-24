import { useCallback, useEffect, useRef, useState } from 'react';
import { computeBearingDegrees } from './liveTracking';
import { supabase } from './supabase';
import { haversineMeters, SEPT_2026_FALLBACK_BRACKETS } from './transitMath';
import type {
  ActiveRideLink,
  FareBracket,
  FareMatrixRecord,
  GeoPoint,
  GpsFix,
  LiveVehicle,
  RouteRecord,
  StopRecord,
  TrustedContact,
} from './types';

const CATALOG_CACHE_KEY = 'ejeephero_catalog_cache_v1';
const TRUSTED_CONTACTS_KEY = 'ejeephero_trusted_contacts_v1';
const ACTIVE_RIDE_KEY = 'ejeephero_active_ride_v1';

export interface TransitCatalog {
  routes: RouteRecord[];
  stops: StopRecord[];
  fareMatrices: FareMatrixRecord[];
  primaryRoute: RouteRecord | null;
  activeFareMatrix: FareMatrixRecord | null;
  fromCache: boolean;
}

export interface FleetSnapshot {
  catalogVersion: string | null;
  routeIds: string[];
  vehicles: LiveVehicle[];
  fetchedAt: number;
}

function normalizeCoordinates(raw: unknown): GeoPoint[] {
  if (!Array.isArray(raw)) return [];
  const points: GeoPoint[] = [];

  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const a = Number(item[0]);
      const b = Number(item[1]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      // Handle both [lat, lng] and GeoJSON [lng, lat] unambiguously for Philippines coords (~14N, ~121E).
      if (Math.abs(a) > 90 && Math.abs(b) <= 90) {
        points.push({ latitude: b, longitude: a });
      } else if (a >= 100 && b >= -90 && b <= 90) {
        points.push({ latitude: b, longitude: a });
      } else {
        points.push({ latitude: a, longitude: b });
      }
      continue;
    }

    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const lat = Number(rec.latitude ?? rec.lat);
      const lng = Number(rec.longitude ?? rec.lng ?? rec.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        points.push({ latitude: lat, longitude: lng });
      }
    }
  }

  return points;
}

function normalizeRoute(row: Record<string, unknown>): RouteRecord {
  return {
    id: String(row.id),
    name: typeof row.name === 'string' ? row.name : 'Makati Route 1',
    description: typeof row.description === 'string' ? row.description : null,
    color_code: typeof row.color_code === 'string' ? row.color_code : '#0A2540',
    operating_hours: typeof row.operating_hours === 'string' ? row.operating_hours : '4:00 AM – 12:00 MN',
    coordinates: normalizeCoordinates(row.coordinates),
    route1_variant: typeof row.route1_variant === 'string' ? row.route1_variant : null,
    route1_activated_at: typeof row.route1_activated_at === 'string' ? row.route1_activated_at : null,
    geometry_source_url: typeof row.geometry_source_url === 'string' ? row.geometry_source_url : null,
    geometry_verified_at: typeof row.geometry_verified_at === 'string' ? row.geometry_verified_at : null,
    is_archived: Boolean(row.is_archived),
    is_coming_soon: Boolean(row.is_coming_soon),
  };
}

function normalizeStop(row: Record<string, unknown>): StopRecord {
  const rawUse = row.passenger_use;
  const passenger_use: StopRecord['passenger_use'] =
    rawUse === 'board' || rawUse === 'alight' || rawUse === 'both' ? rawUse : null;

  return {
    id: String(row.id),
    route_id: String(row.route_id),
    name: typeof row.name === 'string' ? row.name : 'Designated Stop',
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    sequence_order: Number(row.sequence_order) || 0,
    geofence_radius_meters:
      Number(row.geofence_radius_meters) > 0 ? Number(row.geofence_radius_meters) : 45,
    passenger_use,
    landmark_desc: typeof row.landmark_desc === 'string' ? row.landmark_desc : null,
    boarding_side: typeof row.boarding_side === 'string' ? row.boarding_side : null,
    travel_direction: typeof row.travel_direction === 'string' ? row.travel_direction : null,
    entrance_instructions:
      typeof row.entrance_instructions === 'string' ? row.entrance_instructions : null,
    is_well_lit: Boolean(row.is_well_lit),
    cctv_monitored: Boolean(row.cctv_monitored),
    is_active: row.is_active !== false,
    location_source_url: typeof row.location_source_url === 'string' ? row.location_source_url : null,
    location_verified_at:
      typeof row.location_verified_at === 'string' ? row.location_verified_at : null,
  };
}

function normalizeFareMatrix(row: Record<string, unknown>): FareMatrixRecord {
  const rawBrackets = Array.isArray(row.brackets) ? row.brackets : [];
  const brackets: FareBracket[] = rawBrackets
    .map((b): FareBracket | null => {
      if (!b || typeof b !== 'object') return null;
      const item = b as Record<string, unknown>;
      const up_to_km = Number(item.up_to_km);
      const regular = Number(item.regular);
      const discounted = Number(item.discounted);
      if (!Number.isFinite(up_to_km) || !Number.isFinite(regular) || !Number.isFinite(discounted)) {
        return null;
      }
      const fallback = SEPT_2026_FALLBACK_BRACKETS.find((f) => f.up_to_km === up_to_km);
      return {
        up_to_km,
        regular,
        discounted,
        old_regular: fallback?.old_regular,
        old_discounted: fallback?.old_discounted,
        oldRegular: fallback?.oldRegular,
        oldDiscounted: fallback?.oldDiscounted,
      };
    })
    .filter((b): b is FareBracket => b !== null)
    .sort((a, b) => a.up_to_km - b.up_to_km);

  return {
    id: String(row.id),
    route_id: String(row.route_id),
    effective_from: typeof row.effective_from === 'string' ? row.effective_from : '2026-09-28',
    effective_to: typeof row.effective_to === 'string' ? row.effective_to : null,
    currency: typeof row.currency === 'string' ? row.currency : 'PHP',
    source_url:
      typeof row.source_url === 'string'
        ? row.source_url
        : 'https://ejeephero.carlosbusuego15.workers.dev/fare-matrix',
    verified_at: typeof row.verified_at === 'string' ? row.verified_at : new Date().toISOString(),
    brackets: brackets.length > 0 ? brackets : SEPT_2026_FALLBACK_BRACKETS,
  };
}

function readCachedCatalog(): TransitCatalog | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TransitCatalog>;
    if (!Array.isArray(parsed.routes) || !Array.isArray(parsed.stops)) return null;
    const routes = parsed.routes;
    const stops = parsed.stops;
    const fareMatrices = Array.isArray(parsed.fareMatrices) ? parsed.fareMatrices : [];
    return {
      routes,
      stops,
      fareMatrices,
      primaryRoute: routes[0] ?? null,
      activeFareMatrix: fareMatrices[0] ?? null,
      fromCache: true,
    };
  } catch {
    return null;
  }
}

function writeCachedCatalog(catalog: Omit<TransitCatalog, 'fromCache'>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(catalog));
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchTransitCatalog(options?: {
  includeComingSoon?: boolean;
}): Promise<TransitCatalog> {
  const includeComingSoon = Boolean(options?.includeComingSoon);
  try {
    let routesQuery = supabase
      .from('routes')
      .select('*')
      .eq('is_archived', false);
    if (!includeComingSoon) {
      routesQuery = routesQuery.eq('is_coming_soon', false);
    }

    const [routesRes, stopsRes, matricesRes] = await Promise.all([
      routesQuery.order('name', { ascending: true }),
      supabase
        .from('terminals')
        .select('*')
        .eq('is_active', true)
        .is('deleted_at', null)
        .order('sequence_order', { ascending: true }),
      supabase
        .from('passenger_fare_matrices')
        .select('*')
        .order('effective_from', { ascending: false }),
    ]);

    if (routesRes.error && stopsRes.error) {
      throw new Error(routesRes.error.message || stopsRes.error.message);
    }

    const routes = (routesRes.data ?? [])
      .map((r) => normalizeRoute(r as Record<string, unknown>))
      .filter((r) => !r.is_archived && (includeComingSoon || !r.is_coming_soon));

    const activeRouteIds = new Set(routes.map((r) => r.id));

    const stops = (stopsRes.data ?? [])
      .map((s) => normalizeStop(s as Record<string, unknown>))
      .filter(
        (s) =>
          Number.isFinite(s.latitude) &&
          Number.isFinite(s.longitude) &&
          (activeRouteIds.size === 0 || activeRouteIds.has(s.route_id)),
      )
      .sort((a, b) => a.sequence_order - b.sequence_order);

    const fareMatrices = (matricesRes.data ?? []).map((m) =>
      normalizeFareMatrix(m as Record<string, unknown>),
    );

    const primaryRoute =
      routes.find((r) => r.id === '550e8400-e29b-41d4-a716-446655440000') ?? routes[0] ?? null;

    const activeFareMatrix =
      fareMatrices.find((m) => !m.effective_to && (!primaryRoute || m.route_id === primaryRoute.id)) ??
      fareMatrices.find((m) => !m.effective_to) ??
      fareMatrices[0] ??
      null;

    const catalog: TransitCatalog = {
      routes,
      stops,
      fareMatrices,
      primaryRoute,
      activeFareMatrix,
      fromCache: false,
    };

    if (!includeComingSoon && (routes.length > 0 || stops.length > 0)) {
      writeCachedCatalog({
        routes,
        stops,
        fareMatrices,
        primaryRoute,
        activeFareMatrix,
      });
    }

    return catalog;
  } catch {
    const cached = readCachedCatalog();
    if (cached) return cached;
    return {
      routes: [],
      stops: [],
      fareMatrices: [],
      primaryRoute: null,
      activeFareMatrix: null,
      fromCache: true,
    };
  }
}

export async function fetchFleetSnapshot(): Promise<FleetSnapshot> {
  const { data, error } = await supabase.rpc('get_passenger_fleet_snapshot');
  if (error || !data || typeof data !== 'object') {
    return {
      catalogVersion: null,
      routeIds: [],
      vehicles: [],
      fetchedAt: Date.now(),
    };
  }

  const payload = data as {
    catalog_version?: string | null;
    route_ids?: unknown;
    vehicles?: unknown;
  };

  const rawVehicles = Array.isArray(payload.vehicles) ? payload.vehicles : [];
  const vehicles: LiveVehicle[] = rawVehicles
    .map((item): LiveVehicle | null => {
      if (!item || typeof item !== 'object') return null;
      const v = item as Record<string, unknown>;
      const latitude = Number(v.latitude);
      const longitude = Number(v.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      const speedVal = Number.isFinite(Number(v.speed)) ? Math.max(0, Number(v.speed)) : 0;
      return {
        id: String(v.id),
        route_id: String(v.route_id),
        body_number: typeof v.body_number === 'string' ? v.body_number : 'EJEEP',
        plate_number: typeof v.plate_number === 'string' ? v.plate_number : 'N/A',
        passenger_count: Number.isFinite(Number(v.passenger_count)) ? Number(v.passenger_count) : 0,
        max_capacity: Number(v.max_capacity) > 0 ? Number(v.max_capacity) : 22,
        latitude,
        longitude,
        speed: speedVal,
        speed_kph: speedVal,
        heading:
          v.heading === null || v.heading === undefined || v.heading === ''
            ? null
            : Number.isFinite(Number(v.heading))
              ? Number(v.heading)
              : null,
        accuracy:
          v.accuracy === null || v.accuracy === undefined || v.accuracy === ''
            ? null
            : Number.isFinite(Number(v.accuracy))
              ? Number(v.accuracy)
              : null,
        recorded_at: typeof v.recorded_at === 'string' ? v.recorded_at : new Date().toISOString(),
      };
    })
    .filter((v): v is LiveVehicle => v !== null);

  return {
    catalogVersion: payload.catalog_version ? String(payload.catalog_version) : null,
    routeIds: Array.isArray(payload.route_ids) ? payload.route_ids.map(String) : [],
    vehicles,
    fetchedAt: Date.now(),
  };
}

export interface BrowserGpsState {
  fix: GpsFix | null;
  error: string | null;
  status: 'prompt' | 'granted' | 'denied' | 'unsupported';
  permissionState: 'prompt' | 'granted' | 'denied' | 'unsupported';
  watching: boolean;
  requestOnce: () => void;
}

export function useBrowserGps(enabled: boolean): BrowserGpsState {
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [error, setError] = useState<string | null>(supported ? null : 'Geolocation is not supported on this device.');
  const [permissionState, setPermissionState] = useState<BrowserGpsState['permissionState']>(
    supported ? 'prompt' : 'unsupported',
  );
  const [watching, setWatching] = useState(false);
  const prevFixRef = useRef<GpsFix | null>(null);

  const handlePosition = useCallback((pos: GeolocationPosition) => {
    const { latitude, longitude, accuracy, speed, heading } = pos.coords;
    const timestamp = pos.timestamp || Date.now();
    const safeAccuracy = Number.isFinite(accuracy) ? Math.max(0, accuracy) : 50;

    let speedKph = 0;
    if (typeof speed === 'number' && Number.isFinite(speed) && speed >= 0) {
      speedKph = Number((speed * 3.6).toFixed(1));
    } else if (prevFixRef.current) {
      const dtSec = (timestamp - prevFixRef.current.timestamp) / 1000;
      if (dtSec >= 1.0 && dtSec <= 30 && safeAccuracy <= 50 && prevFixRef.current.accuracy <= 50) {
        const distM = haversineMeters(prevFixRef.current, { latitude, longitude });
        if (distM > Math.max(3, safeAccuracy * 0.4)) {
          speedKph = Math.min(120, Number(((distM / dtSec) * 3.6).toFixed(1)));
        }
      }
    }
    if (speedKph < 1.5 && safeAccuracy > 20) {
      speedKph = 0;
    }

    let resolvedHeading: number | null =
      typeof heading === 'number' && Number.isFinite(heading) ? heading : null;
    if (resolvedHeading === null && prevFixRef.current) {
      resolvedHeading = computeBearingDegrees(prevFixRef.current, { latitude, longitude });
    }

    const nextFix: GpsFix = {
      latitude,
      longitude,
      accuracy: Math.round(safeAccuracy),
      speedKph,
      heading: resolvedHeading,
      timestamp,
    };

    prevFixRef.current = nextFix;
    setFix(nextFix);
    setError(null);
    setPermissionState('granted');
  }, []);

  const handleGeoError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setPermissionState('denied');
      setError('Location permission denied. Enable GPS in your browser settings.');
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setError('GPS signal temporarily unavailable.');
    } else if (err.code === err.TIMEOUT) {
      setError('Location request timed out. Retrying...');
    } else {
      setError(err.message || 'Unable to read device GPS.');
    }
  }, []);

  const requestOnce = useCallback(() => {
    if (!supported) return;
    navigator.geolocation.getCurrentPosition(handlePosition, handleGeoError, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 1000,
    });
  }, [supported, handlePosition, handleGeoError]);

  useEffect(() => {
    if (!enabled || !supported) {
      setWatching(false);
      return;
    }

    setWatching(true);
    const watchId = navigator.geolocation.watchPosition(handlePosition, handleGeoError, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 1000,
    });

    return () => {
      navigator.geolocation.clearWatch(watchId);
      setWatching(false);
    };
  }, [enabled, supported, handlePosition, handleGeoError]);

  return { fix, error, status: permissionState, permissionState, watching, requestOnce };
}

export function loadLocalTrustedContacts(): TrustedContact[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TRUSTED_CONTACTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is TrustedContact =>
          Boolean(c && typeof c === 'object' && typeof c.contact_name === 'string' && typeof c.phone_number === 'string'),
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export function saveLocalTrustedContacts(contacts: TrustedContact[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TRUSTED_CONTACTS_KEY, JSON.stringify(contacts.slice(0, 5)));
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveRideLink(): ActiveRideLink | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_RIDE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveRideLink>;
    if (!parsed || typeof parsed.bodyNumber !== 'string' || typeof parsed.plateNumber !== 'string') {
      return null;
    }
    return {
      vehicleId: typeof parsed.vehicleId === 'string' ? parsed.vehicleId : null,
      bodyNumber: parsed.bodyNumber,
      plateNumber: parsed.plateNumber,
      autoDetected: Boolean(parsed.autoDetected),
      linkedAt:
        typeof parsed.linkedAt === 'number' || typeof parsed.linkedAt === 'string'
          ? parsed.linkedAt
          : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveActiveRideLink(link: ActiveRideLink | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!link) {
      window.localStorage.removeItem(ACTIVE_RIDE_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_RIDE_KEY, JSON.stringify(link));
    }
  } catch {
    // Ignore storage errors
  }
}

export function navigateTo(path: string): void {
  if (typeof window === 'undefined') return;
  const target = path.startsWith('/') ? path : `/${path}`;
  if (window.location.pathname !== target) {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

export function usePathname(): string {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  return pathname;
}
