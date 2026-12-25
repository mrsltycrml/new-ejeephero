import { haversineMeters } from './transitMath.ts';
import type { GeoPoint, LangCode } from './types.ts';

export interface WalkingPathResult {
  source: 'ors' | 'direct';
  points: GeoPoint[];
  distanceMeters: number;
  durationMinutes: number;
}

export function estimateWalkMinutes(meters: number): number {
  if (!Number.isFinite(meters) || meters < 30) return 0;
  return Math.max(1, Math.round(meters / 78));
}

export function formatWalkEta(meters: number, lang: LangCode = 'en'): string {
  if (!Number.isFinite(meters) || meters < 30) {
    return lang === 'fil' ? 'Dito' : 'Here';
  }
  return `~${estimateWalkMinutes(meters)}m ${lang === 'fil' ? 'lakad' : 'walk'}`;
}

export function isWithinMakatiServiceBbox(point: GeoPoint): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= 14.4 &&
    point.latitude <= 14.75 &&
    point.longitude >= 120.85 &&
    point.longitude <= 121.15
  );
}

export function buildGoogleMapsWalkUrl(dest: GeoPoint, origin?: GeoPoint | null): string {
  let url = `https://www.google.com/maps/dir/?api=1&destination=${dest.latitude.toFixed(6)},${dest.longitude.toFixed(6)}&travelmode=walking`;
  if (
    origin &&
    Number.isFinite(origin.latitude) &&
    Number.isFinite(origin.longitude)
  ) {
    url += `&origin=${origin.latitude.toFixed(6)},${origin.longitude.toFixed(6)}`;
  }
  return url;
}

function toFiniteCoord(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return Number.NaN;
}

export function parseWalkingRouteCoords(raw: unknown): GeoPoint[] {
  if (!Array.isArray(raw)) return [];
  const points: GeoPoint[] = [];

  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const lng = toFiniteCoord(item[0]);
      const lat = toFiniteCoord(item[1]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180
      ) {
        points.push({ latitude: lat, longitude: lng });
      }
      continue;
    }

    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const lat = toFiniteCoord(rec.latitude);
      const lng = toFiniteCoord(rec.longitude);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180
      ) {
        points.push({ latitude: lat, longitude: lng });
      }
    }
  }

  return points;
}

export async function fetchWalkingPath(params: {
  from: GeoPoint;
  to: GeoPoint;
  supabaseUrl?: string;
  anonKey?: string;
  accessToken?: string | null;
  signal?: AbortSignal;
}): Promise<WalkingPathResult> {
  const { from, to, supabaseUrl, anonKey, accessToken, signal } = params;
  const directMeters = Math.round(haversineMeters(from, to));
  const directFallback: WalkingPathResult = {
    source: 'direct',
    points: [from, to],
    distanceMeters: directMeters,
    durationMinutes: estimateWalkMinutes(directMeters),
  };

  if (
    !accessToken ||
    !supabaseUrl ||
    !anonKey ||
    !Number.isFinite(directMeters) ||
    directMeters < 1 ||
    directMeters > 5000 ||
    !isWithinMakatiServiceBbox(from) ||
    !isWithinMakatiServiceBbox(to)
  ) {
    return directFallback;
  }

  try {
    const timeoutSignal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(6000)
        : undefined;
    const requestSignal =
      signal && timeoutSignal && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal ?? signal;

    const baseUrl = supabaseUrl.replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/functions/v1/walking-directions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to }),
      signal: requestSignal,
    });

    if (!res.ok) return directFallback;

    const payload = (await res.json()) as {
      status?: string;
      route?: {
        coordinates?: unknown;
        distanceMeters?: unknown;
        durationSeconds?: unknown;
      };
    };

    if (payload?.status !== 'available') return directFallback;
    const points = parseWalkingRouteCoords(payload.route?.coordinates);
    if (points.length < 2) return directFallback;

    const rawDistance = Number(payload.route?.distanceMeters);
    const rawDuration = Number(payload.route?.durationSeconds);
    const distanceMeters = Math.round(
      Number.isFinite(rawDistance) && rawDistance > 0 ? rawDistance : directMeters,
    );
    const durationMinutes = Math.max(
      1,
      Math.round(
        (Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : directMeters / 1.3) / 60,
      ),
    );

    return {
      source: 'ors',
      points,
      distanceMeters,
      durationMinutes,
    };
  } catch {
    return directFallback;
  }
}
