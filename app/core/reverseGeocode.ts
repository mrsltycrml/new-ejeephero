import { useEffect, useMemo, useState } from 'react';
import { describeCorridorLocation } from './liveTracking';
import type { GeoPoint, StopRecord } from './types';

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  footway?: string;
  neighbourhood?: string;
  quarter?: string;
  suburb?: string;
  village?: string;
  city_district?: string;
  city?: string;
  town?: string;
  municipality?: string;
}

interface NominatimResponse {
  display_name?: string;
  address?: NominatimAddress;
}

const MAX_CACHE_ENTRIES = 200;
const THROTTLE_MS = 1500;
const addressCache = new Map<string, string>();
let lastRequestAtMs = 0;

function cacheKey(point: GeoPoint): string {
  return `${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`;
}

function setCachedAddress(key: string, value: string): void {
  if (addressCache.has(key)) {
    addressCache.delete(key);
  } else if (addressCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = addressCache.keys().next().value;
    if (oldest !== undefined) addressCache.delete(oldest);
  }
  addressCache.set(key, value);
}

function formatNominatimAddress(data: NominatimResponse): string | null {
  const addr = data.address;
  if (addr) {
    const road = addr.road || addr.pedestrian || addr.footway;
    const area = addr.neighbourhood || addr.quarter || addr.suburb || addr.village || addr.city_district;
    const city = addr.city || addr.town || addr.municipality;
    const parts = [road, area, city].filter((p): p is string => Boolean(p && p.trim()));
    if (parts.length > 0) {
      const deduped: string[] = [];
      for (const part of parts) {
        if (!deduped.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
          deduped.push(part);
        }
      }
      return deduped.slice(0, 3).join(', ');
    }
  }
  if (typeof data.display_name === 'string' && data.display_name.trim()) {
    return data.display_name
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(', ');
  }
  return null;
}

async function resolveReverseAddress(
  point: GeoPoint,
): Promise<{ status: 'ok'; address: string } | { status: 'throttled'; retryInMs: number } | { status: 'miss' }> {
  const key = cacheKey(point);
  const cached = addressCache.get(key);
  if (cached) return { status: 'ok', address: cached };

  const now = Date.now();
  const elapsed = now - lastRequestAtMs;
  if (elapsed < THROTTLE_MS) {
    return { status: 'throttled', retryInMs: THROTTLE_MS - elapsed + 50 };
  }
  lastRequestAtMs = now;

  try {
    const url = `/api/reverse-geocode?lat=${encodeURIComponent(point.latitude.toFixed(6))}&lon=${encodeURIComponent(point.longitude.toFixed(6))}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return { status: 'miss' };
    const json = (await res.json()) as NominatimResponse;
    const formatted = formatNominatimAddress(json);
    if (formatted) {
      setCachedAddress(key, formatted);
      return { status: 'ok', address: formatted };
    }
    return { status: 'miss' };
  } catch {
    return { status: 'miss' };
  }
}

export interface ExactLocationLabel {
  primaryAddress: string;
  secondaryStop: string | null;
  isStreetResolved: boolean;
}

export function useExactLocationLabel(
  point: GeoPoint | null,
  stops: readonly StopRecord[],
): ExactLocationLabel {
  const key = point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    ? cacheKey(point)
    : null;

  const corridor = useMemo(() => {
    if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
      return null;
    }
    return describeCorridorLocation(point, stops);
  }, [point?.latitude, point?.longitude, stops]);

  const [resolvedMap, setResolvedMap] = useState<{ key: string; address: string } | null>(() => {
    if (key && addressCache.has(key)) {
      return { key, address: addressCache.get(key)! };
    }
    return null;
  });

  useEffect(() => {
    if (!point || !key) return;
    const cached = addressCache.get(key);
    if (cached) {
      setResolvedMap({ key, address: cached });
      return;
    }

    let alive = true;
    let timer: number | undefined;

    const runLookup = (delayMs: number, retriesLeft: number) => {
      timer = window.setTimeout(() => {
        void resolveReverseAddress(point).then((result) => {
          if (!alive) return;
          if (result.status === 'ok') {
            setResolvedMap({ key, address: result.address });
          } else if (result.status === 'throttled' && retriesLeft > 0) {
            runLookup(result.retryInMs, retriesLeft - 1);
          }
        });
      }, delayMs);
    };

    runLookup(350, 3);

    return () => {
      alive = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [key, point?.latitude, point?.longitude]);

  if (!point || !corridor) {
    return {
      primaryAddress: 'Waiting for GPS location…',
      secondaryStop: null,
      isStreetResolved: false,
    };
  }

  const streetAddress = resolvedMap && resolvedMap.key === key ? resolvedMap.address : null;
  if (streetAddress) {
    return {
      primaryAddress: streetAddress,
      secondaryStop: corridor.placeLabel,
      isStreetResolved: true,
    };
  }

  return {
    primaryAddress: corridor.streetSegment || corridor.placeLabel,
    secondaryStop: corridor.streetSegment && corridor.streetSegment !== corridor.placeLabel
      ? corridor.placeLabel
      : null,
    isStreetResolved: false,
  };
}
