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

const addressCache = new Map<string, string>();
let lastRequestAtMs = 0;

function cacheKey(point: GeoPoint): string {
  return `${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`;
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

async function resolveReverseAddress(point: GeoPoint): Promise<string | null> {
  const key = cacheKey(point);
  const cached = addressCache.get(key);
  if (cached) return cached;

  const now = Date.now();
  if (now - lastRequestAtMs < 1500) {
    return null;
  }
  lastRequestAtMs = now;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${encodeURIComponent(
      point.latitude.toFixed(6),
    )}&lon=${encodeURIComponent(point.longitude.toFixed(6))}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as NominatimResponse;
    const formatted = formatNominatimAddress(json);
    if (formatted) {
      addressCache.set(key, formatted);
      return formatted;
    }
    return null;
  } catch {
    return null;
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
    const timer = window.setTimeout(() => {
      void resolveReverseAddress(point).then((addr) => {
        if (alive && addr) {
          setResolvedMap({ key, address: addr });
        }
      });
    }, 350);

    return () => {
      alive = false;
      window.clearTimeout(timer);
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
