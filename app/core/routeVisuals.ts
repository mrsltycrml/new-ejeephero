import type { GeoPoint } from './types.ts';

export const ROUTE1_OUTBOUND_ID = '550e8400-e29b-41d4-a716-446655440000';
export const ROUTE1_INBOUND_ID = '550e8400-e29b-41d4-a716-446655440100';
export const ROUTE1_IDS = new Set([ROUTE1_OUTBOUND_ID, ROUTE1_INBOUND_ID]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const EARTH_RADIUS_M = 6371000;

export function isValidHexColor(hex: string | null | undefined): boolean {
  return typeof hex === 'string' && HEX_COLOR_RE.test(hex.trim());
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function resolveRouteStrokeColor(
  colorCode: string | null | undefined,
  isDark: boolean,
  isRoute1 = false,
): string {
  const normalized = typeof colorCode === 'string' ? colorCode.trim().toUpperCase() : '';

  if (
    isRoute1 &&
    (!normalized ||
      normalized === '#C41E3A' ||
      normalized === '#0A2540' ||
      normalized === '#0F2D5C')
  ) {
    return isDark ? '#FACC15' : '#0F2D5C';
  }

  if (!isValidHexColor(normalized)) {
    return isDark ? '#FACC15' : '#0F2D5C';
  }

  if (isDark && relativeLuminance(normalized) < 0.22) {
    return '#FACC15';
  }

  return normalized;
}

export function shortRouteLabel(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return 'Route';
  const match = /^route\s*(\d+)/i.exec(clean);
  if (match && clean.length > 18) {
    return `Route ${match[1]}`;
  }
  return clean.length > 22 ? `${clean.slice(0, 21).trimEnd()}…` : clean;
}

export function createGeofenceCircleFeature(
  center: GeoPoint,
  radiusMeters: number,
  properties: Record<string, unknown> = {},
): GeoJSON.Feature<GeoJSON.Polygon> {
  const steps = 48;
  const safeRadius = Number.isFinite(radiusMeters) && radiusMeters > 0 ? radiusMeters : 45;
  const latRad = (center.latitude * Math.PI) / 180;
  const cosLat = Math.max(0.01, Math.cos(latRad));
  const ring: [number, number][] = [];

  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const dLat = (safeRadius * Math.sin(angle)) / EARTH_RADIUS_M;
    const dLng = (safeRadius * Math.cos(angle)) / (EARTH_RADIUS_M * cosLat);
    ring.push([
      center.longitude + (dLng * 180) / Math.PI,
      center.latitude + (dLat * 180) / Math.PI,
    ]);
  }

  return {
    type: 'Feature',
    properties,
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}
