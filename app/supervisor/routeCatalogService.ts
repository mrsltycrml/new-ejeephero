import { ROUTE1_IDS, isValidHexColor } from '../core/routeVisuals.ts';
import { supabase } from '../core/supabase.ts';
import { haversineMeters } from '../core/transitMath.ts';
import type { GeoPoint, RouteRecord, StopRecord } from '../core/types.ts';

export const DEFAULT_CATALOG_SOURCE_URL =
  'https://ejeephero.carlosbusuego15.workers.dev/supervisor';

export const ROUTE_COLOR_PRESETS = [
  '#0A2540',
  '#C41E3A',
  '#0284C7',
  '#059669',
  '#D97706',
  '#7C3AED',
] as const;

const HTTPS_LOCATION_URL_RE = /^https:\/\/[^/\s?#]+[^\s]*$/;
const MAX_LINE_POINTS = 5000;
const MAX_LINE_BYTES = 380_000;

export interface RouteFormInput {
  name: string;
  description?: string | null;
  colorCode?: string | null;
  operatingHours?: string | null;
  isComingSoon?: boolean;
}

export interface StopPayloadInput {
  route: RouteRecord;
  existingStop?: StopRecord | null;
  name: string;
  latitude: number;
  longitude: number;
  sequenceOrder?: number;
  geofenceRadiusMeters?: number;
  landmarkDesc?: string | null;
  passengerUse?: 'board' | 'alight' | 'both' | null;
  locationSourceUrl?: string | null;
  stopDetailsSourceUrl?: string | null;
  passengerUseSourceUrl?: string | null;
}

export function normalizeHttpsSourceUrl(raw?: string | null): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return DEFAULT_CATALOG_SOURCE_URL;
  if (!HTTPS_LOCATION_URL_RE.test(trimmed)) {
    throw new Error('Source URL must start with https:// and contain no spaces.');
  }
  return trimmed;
}

export function buildRoutePayload(input: RouteFormInput): Record<string, unknown> {
  const name = (input.name ?? '').trim();
  if (!name) {
    throw new Error('Route name is required.');
  }
  const rawColor = (input.colorCode ?? '#0A2540').trim().toUpperCase();
  if (!isValidHexColor(rawColor)) {
    throw new Error('Route color must be a valid #RRGGBB hex code.');
  }
  const payload: Record<string, unknown> = {
    name,
    color_code: rawColor,
    description: typeof input.description === 'string' ? input.description.trim() : '',
    operating_hours: typeof input.operatingHours === 'string' ? input.operatingHours.trim() : '',
    is_coming_soon: Boolean(input.isComingSoon),
  };
  return payload;
}

export function buildStopPayload(input: StopPayloadInput): Record<string, unknown> {
  const { route, existingStop } = input;
  const name = (input.name ?? '').trim();
  if (!name) {
    throw new Error('Stop name is required.');
  }
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
    throw new Error('Latitude must be between -90 and 90.');
  }
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
    throw new Error('Longitude must be between -180 and 180.');
  }

  const lat = Number(input.latitude.toFixed(6));
  const lng = Number(input.longitude.toFixed(6));
  const isNew = !existingStop;
  const moved =
    isNew ||
    Math.abs(lat - Number(existingStop.latitude.toFixed(6))) > 1e-7 ||
    Math.abs(lng - Number(existingStop.longitude.toFixed(6))) > 1e-7;

  const payload: Record<string, unknown> = {
    name,
    latitude: lat,
    longitude: lng,
  };

  if (ROUTE1_IDS.has(route.id)) {
    payload.expected_route1_variant = route.route1_variant ?? null;
  }

  if (input.sequenceOrder !== undefined) {
    const seq = Math.round(input.sequenceOrder);
    if (!Number.isFinite(seq) || seq < 1) {
      throw new Error('Stop number must be 1 or greater.');
    }
    payload.sequence_order = seq;
  }

  if (input.geofenceRadiusMeters !== undefined) {
    const radius = Math.round(input.geofenceRadiusMeters);
    if (!Number.isFinite(radius) || radius < 5 || radius > 500) {
      throw new Error('Geofence radius must be between 5 and 500 m.');
    }
    payload.geofence_radius_meters = radius;
  }

  const trimmedLocSource = typeof input.locationSourceUrl === 'string' ? input.locationSourceUrl.trim() : '';
  const prevLocSource = existingStop?.location_source_url?.trim() ?? '';
  if (isNew || moved || (trimmedLocSource && trimmedLocSource !== prevLocSource)) {
    payload.location_source_url = normalizeHttpsSourceUrl(
      trimmedLocSource || existingStop?.location_source_url || DEFAULT_CATALOG_SOURCE_URL,
    );
  }

  if (input.landmarkDesc !== undefined) {
    const nextLandmark = (input.landmarkDesc ?? '').trim();
    const prevLandmark = (existingStop?.landmark_desc ?? '').trim();
    const changed = isNew ? nextLandmark.length > 0 : nextLandmark !== prevLandmark;
    if (changed) {
      payload.landmark_desc = nextLandmark.length > 0 ? nextLandmark : null;
      payload.stop_details_source_url = normalizeHttpsSourceUrl(input.stopDetailsSourceUrl);
    }
  }

  if (input.passengerUse !== undefined) {
    const nextUse = input.passengerUse ?? null;
    const prevUse = existingStop?.passenger_use ?? null;
    if (isNew ? nextUse !== null : nextUse !== prevUse) {
      payload.passenger_use = nextUse;
      if (nextUse !== null) {
        payload.passenger_use_source_url = normalizeHttpsSourceUrl(input.passengerUseSourceUrl);
      }
    }
  }

  return payload;
}

export function buildStopReorderPayload(
  route: RouteRecord,
  stop: StopRecord,
  targetPosition1Based: number,
): Record<string, unknown> {
  const pos = Math.round(targetPosition1Based);
  if (!Number.isFinite(pos) || pos < 1) {
    throw new Error('Stop number must be 1 or greater.');
  }
  const payload: Record<string, unknown> = {
    name: stop.name,
    sequence_order: pos,
  };
  if (ROUTE1_IDS.has(route.id)) {
    payload.expected_route1_variant = route.route1_variant ?? null;
  }
  return payload;
}

export function serializeRouteLineCoords(
  points: readonly GeoPoint[],
): Array<{ latitude: number; longitude: number }> | null {
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_LINE_POINTS) {
    return null;
  }

  const out: Array<{ latitude: number; longitude: number }> = [];
  for (const pt of points) {
    if (
      !pt ||
      !Number.isFinite(pt.latitude) ||
      !Number.isFinite(pt.longitude) ||
      pt.latitude < -90 ||
      pt.latitude > 90 ||
      pt.longitude < -180 ||
      pt.longitude > 180
    ) {
      return null;
    }
    out.push({
      latitude: Number(pt.latitude.toFixed(6)),
      longitude: Number(pt.longitude.toFixed(6)),
    });
  }

  const first = out[0];
  const hasDistinct = out.some(
    (p) => p.latitude !== first.latitude || p.longitude !== first.longitude,
  );
  if (!hasDistinct) return null;

  const byteLen = new TextEncoder().encode(JSON.stringify(out)).length;
  if (byteLen > MAX_LINE_BYTES) return null;

  return out;
}

function parseCoordinateItem(item: unknown): GeoPoint | null {
  if (Array.isArray(item) && item.length >= 2) {
    const a = Number(item[0]);
    const b = Number(item[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    // Detect [lng, lat] vs [lat, lng] cleanly (GeoJSON uses [lng, lat]; PH lng ~121).
    const isLngLat = (Math.abs(a) > 90 && Math.abs(b) <= 90) || (a >= 100 && b >= -90 && b <= 90);
    const lat = isLngLat ? b : a;
    const lng = isLngLat ? a : b;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { latitude: lat, longitude: lng };
  }
  if (item && typeof item === 'object') {
    const rec = item as Record<string, unknown>;
    const lat = Number(rec.latitude ?? rec.lat);
    const lng = Number(rec.longitude ?? rec.lng ?? rec.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { latitude: lat, longitude: lng };
  }
  return null;
}

export function parseRouteLineInput(raw: string): GeoPoint[] | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      let list: unknown[] | null = null;

      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (obj.type === 'LineString' && Array.isArray(obj.coordinates)) {
          list = obj.coordinates;
        } else if (obj.type === 'Feature' && obj.geometry && typeof obj.geometry === 'object') {
          const geom = obj.geometry as Record<string, unknown>;
          if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
            list = geom.coordinates;
          }
        } else if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
          const lineFeature = obj.features.find((f) => {
            if (!f || typeof f !== 'object') return false;
            const g = (f as Record<string, unknown>).geometry as Record<string, unknown> | undefined;
            return g?.type === 'LineString' && Array.isArray(g.coordinates);
          }) as { geometry: { coordinates: unknown[] } } | undefined;
          if (lineFeature) list = lineFeature.geometry.coordinates;
        } else if (Array.isArray(obj.coordinates)) {
          list = obj.coordinates;
        }
      }

      if (!list) return null;
      const pts = list.map(parseCoordinateItem).filter((p): p is GeoPoint => p !== null);
      return serializeRouteLineCoords(pts);
    } catch {
      return null;
    }
  }

  // Plain text lines: "lat, lng" or "lat lng"
  const pts: GeoPoint[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean) continue;
    const parts = clean.split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) return null;
    const pt = parseCoordinateItem([Number(parts[0]), Number(parts[1])]);
    if (!pt) return null;
    pts.push(pt);
  }
  return serializeRouteLineCoords(pts);
}

export function computePolylineLengthKm(points: readonly GeoPoint[]): number {
  if (points.length < 2) return 0;
  let meters = 0;
  for (let i = 1; i < points.length; i += 1) {
    meters += haversineMeters(points[i - 1], points[i]);
  }
  return Number((meters / 1000).toFixed(2));
}

export async function saveSupervisorRoute(
  routeId: string | null,
  input: RouteFormInput,
): Promise<string> {
  const payload = buildRoutePayload(input);
  const { data, error } = await supabase.rpc('supervisor_save_route', {
    p_route_id: routeId,
    p_data: payload,
  });
  if (error) throw error;
  return String(data);
}

export async function retireSupervisorRoute(routeId: string): Promise<void> {
  const { error } = await supabase.rpc('supervisor_retire_route', {
    p_route_id: routeId,
  });
  if (error) throw error;
}

export async function saveSupervisorStop(
  route: RouteRecord,
  stopId: string | null,
  input: Omit<StopPayloadInput, 'route'>,
): Promise<string> {
  const payload = buildStopPayload({ ...input, route });
  const { data, error } = await supabase.rpc('supervisor_save_stop', {
    p_route_id: route.id,
    p_stop_id: stopId,
    p_data: payload,
  });
  if (error) throw error;
  return String(data);
}

export async function reorderSupervisorStop(
  route: RouteRecord,
  stop: StopRecord,
  targetPosition1Based: number,
): Promise<string> {
  const payload = buildStopReorderPayload(route, stop, targetPosition1Based);
  const { data, error } = await supabase.rpc('supervisor_save_stop', {
    p_route_id: route.id,
    p_stop_id: stop.id,
    p_data: payload,
  });
  if (error) throw error;
  return String(data);
}

export async function retireSupervisorStop(stopId: string): Promise<void> {
  const { error } = await supabase.rpc('supervisor_retire_stop', {
    p_stop_id: stopId,
  });
  if (error) throw error;
}

export async function publishSupervisorRouteLine(
  route: RouteRecord,
  points: readonly GeoPoint[],
  options?: { sourceUrl?: string | null; activateIfComingSoon?: boolean },
): Promise<void> {
  const serialized = serializeRouteLineCoords(points);
  if (!serialized) {
    throw new Error('Draw or import 2 to 5,000 valid points with at least 2 distinct positions.');
  }
  const sourceUrl = normalizeHttpsSourceUrl(options?.sourceUrl);

  if (route.is_coming_soon && options?.activateIfComingSoon) {
    const { error: activateErr } = await supabase.rpc('supervisor_save_route', {
      p_route_id: route.id,
      p_data: { is_coming_soon: false },
    });
    if (activateErr) throw activateErr;
  }

  const { error } = await supabase.rpc('publish_esakay_route_line', {
    p_route_id: route.id,
    p_coordinates: serialized,
    p_source_url: sourceUrl,
  });
  if (error) throw error;
}
