import {
  OPERATOR_SPEED_CAP_KPH,
  SPEED_WARN_KPH,
  haversineMeters,
} from './transitMath.ts';
import type {
  GeoPoint,
  LangCode,
  SignalFreshness,
  SpeedState,
  StopRecord,
  TrailPoint,
} from './types.ts';

export const STOPPED_SPEED_KPH = 1.5;
export const SPEED_GAUGE_MAX_KPH = 28;
export const MAX_TRAIL_POINTS = 80;
export const MIN_TRAIL_STEP_METERS = 3;
export const LIVE_FRESH_SECONDS = 15;
export const WEAK_SIGNAL_SECONDS = 45;
const TRAIL_RESET_GAP_MS = 5 * 60 * 1000;
const MAX_PLAUSIBLE_TELEPORT_KPH = 140;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_M = 6_371_000;

export interface StreetAnchor extends GeoPoint {
  label: string;
}

export const ROUTE1_STREET_ANCHORS: ReadonlyArray<StreetAnchor> = [
  { label: 'Sen. Gil J. Puyat Ave / Zodiac St', latitude: 14.555717, longitude: 121.035331 },
  { label: 'Sen. Gil J. Puyat Ave / Makati Ave', latitude: 14.560437, longitude: 121.030936 },
  { label: 'Jupiter St / Nicanor Garcia', latitude: 14.562866, longitude: 121.022287 },
  { label: 'J.P. Rizal Ave / Makati Ave', latitude: 14.565532, longitude: 121.026584 },
  { label: 'Estrella St / Rockwell', latitude: 14.5653, longitude: 121.0369 },
  { label: 'Estrella–Pantaleon Bridge', latitude: 14.569797, longitude: 121.032134 },
  { label: 'Barangka Dr / Pantaleon St', latitude: 14.572198, longitude: 121.031239 },
  { label: 'Boni Ave / Maysilo Circle', latitude: 14.576794, longitude: 121.033137 },
  { label: 'Mandaluyong City Hall', latitude: 14.578322, longitude: 121.034201 },
];

export function toNullableFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function classifySpeedState(
  speedKph: number | null | undefined,
  capKph = OPERATOR_SPEED_CAP_KPH,
  warnKph = SPEED_WARN_KPH,
): SpeedState {
  const safe = typeof speedKph === 'number' && Number.isFinite(speedKph) ? Math.max(0, speedKph) : 0;
  if (safe < STOPPED_SPEED_KPH) return 'stopped';
  if (safe > capKph) return 'overspeed';
  if (safe >= warnKph) return 'caution';
  return 'cruising';
}

export function speedGaugePercent(
  speedKph: number | null | undefined,
  maxKph = SPEED_GAUGE_MAX_KPH,
): number {
  if (typeof speedKph !== 'number' || !Number.isFinite(speedKph) || maxKph <= 0) return 0;
  const clamped = Math.max(0, Math.min(maxKph, speedKph));
  return Math.round((clamped / maxKph) * 100);
}

export function computeBearingDegrees(from: GeoPoint, to: GeoPoint): number | null {
  if (
    !Number.isFinite(from.latitude) ||
    !Number.isFinite(from.longitude) ||
    !Number.isFinite(to.latitude) ||
    !Number.isFinite(to.longitude)
  ) {
    return null;
  }
  if (haversineMeters(from, to) < 3) return null;

  const lat1 = from.latitude * DEG_TO_RAD;
  const lat2 = to.latitude * DEG_TO_RAD;
  const dLng = (to.longitude - from.longitude) * DEG_TO_RAD;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const deg = (Math.atan2(y, x) * RAD_TO_DEG + 360) % 360;
  return Number.isFinite(deg) ? Number(deg.toFixed(1)) : null;
}

const COMPASS_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function headingToCompass(heading: number | null | undefined): string | null {
  if (typeof heading !== 'number' || !Number.isFinite(heading)) return null;
  const normalized = ((heading % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return COMPASS_LABELS[idx];
}

export function classifySignalFreshness(ageSeconds: number): SignalFreshness {
  if (!Number.isFinite(ageSeconds) || ageSeconds < 0) return 'live';
  if (ageSeconds <= LIVE_FRESH_SECONDS) return 'live';
  if (ageSeconds <= WEAK_SIGNAL_SECONDS) return 'weak';
  return 'stale';
}

export function formatLiveAge(
  recordedAt: string | number | null | undefined,
  nowMs = Date.now(),
  lang: LangCode = 'en',
): string {
  if (recordedAt === null || recordedAt === undefined) return '—';
  const ts = typeof recordedAt === 'number' ? recordedAt : Date.parse(recordedAt);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec <= 4) return lang === 'fil' ? 'Live ngayon' : 'Live now';
  if (diffSec < 60) return lang === 'fil' ? `${diffSec}s nakalipas` : `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return lang === 'fil' ? `${mins}m nakalipas` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return lang === 'fil' ? `${hrs}h nakalipas` : `${hrs}h ago`;
}

export function normalizeDisplayStopNumber(
  stop: Pick<StopRecord, 'sequence_order'>,
  index: number,
  allStops: readonly Pick<StopRecord, 'sequence_order'>[],
): number {
  const hasZeroBased = allStops.some(
    (s) => Number.isFinite(s.sequence_order) && s.sequence_order === 0,
  );
  if (Number.isFinite(stop.sequence_order)) {
    if (hasZeroBased && stop.sequence_order >= 0) return stop.sequence_order + 1;
    if (stop.sequence_order > 0) return stop.sequence_order;
  }
  return index + 1;
}

export interface CorridorLocationDescription {
  placeLabel: string;
  nearestStop: StopRecord | null;
  nearestMeters: number | null;
  streetSegment: string | null;
}

export function describeCorridorLocation(
  point: GeoPoint,
  stops: readonly StopRecord[],
): CorridorLocationDescription {
  let nearestStop: StopRecord | null = null;
  let nearestMeters = Infinity;

  for (const stop of stops) {
    if (!Number.isFinite(stop.latitude) || !Number.isFinite(stop.longitude)) continue;
    const dist = haversineMeters(point, stop);
    if (dist < nearestMeters) {
      nearestMeters = dist;
      nearestStop = stop;
    }
  }

  let streetSegment: string | null = null;
  let nearestAnchorDist = Infinity;
  for (const anchor of ROUTE1_STREET_ANCHORS) {
    const dist = haversineMeters(point, anchor);
    if (dist < nearestAnchorDist) {
      nearestAnchorDist = dist;
      if (dist <= 1500) streetSegment = anchor.label;
    }
  }

  const resolvedMeters = Number.isFinite(nearestMeters) ? Math.round(nearestMeters) : null;
  let placeLabel: string;

  if (nearestStop && resolvedMeters !== null) {
    const radius =
      Number.isFinite(nearestStop.geofence_radius_meters) && nearestStop.geofence_radius_meters > 0
        ? nearestStop.geofence_radius_meters
        : 45;
    if (resolvedMeters <= radius) {
      placeLabel = `At ${nearestStop.name}`;
    } else if (resolvedMeters < 1000) {
      placeLabel = `Near ${nearestStop.name} · ${resolvedMeters} m`;
    } else {
      placeLabel = `Near ${nearestStop.name} · ${(resolvedMeters / 1000).toFixed(1)} km`;
    }
  } else if (streetSegment) {
    placeLabel = streetSegment;
  } else {
    placeLabel = `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
  }

  return {
    placeLabel,
    nearestStop,
    nearestMeters: resolvedMeters,
    streetSegment,
  };
}

export function appendVehicleTrail(
  existing: readonly TrailPoint[],
  next: TrailPoint,
  maxPoints = MAX_TRAIL_POINTS,
): TrailPoint[] {
  if (
    !Number.isFinite(next.latitude) ||
    !Number.isFinite(next.longitude) ||
    !Number.isFinite(next.timestamp)
  ) {
    return [...existing];
  }

  if (existing.length > 0) {
    const prev = existing[existing.length - 1];
    if (next.timestamp <= prev.timestamp) return [...existing];

    const dtMs = next.timestamp - prev.timestamp;
    if (dtMs > TRAIL_RESET_GAP_MS) return [next];

    const dist = haversineMeters(prev, next);
    const impliedKph = (dist / Math.max(dtMs / 1000, 0.25)) * 3.6;
    if (impliedKph > MAX_PLAUSIBLE_TELEPORT_KPH) return [...existing];
    const speedChanged = Math.abs(next.speedKph - prev.speedKph) >= 3;
    if (dist < MIN_TRAIL_STEP_METERS && !speedChanged && dtMs < 15_000) return [...existing];
  }

  const nextList = [...existing, next];
  return nextList.length > maxPoints ? nextList.slice(nextList.length - maxPoints) : nextList;
}

export function buildAccuracyCircleGeoJson(
  center: GeoPoint,
  accuracyMeters: number | null | undefined,
  steps = 32,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const safeSteps = Math.max(12, Math.round(steps));
  const rawAcc =
    typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) && accuracyMeters > 0
      ? accuracyMeters
      : 15;
  const radiusM = Math.max(8, Math.min(120, rawAcc));

  const latRad = center.latitude * DEG_TO_RAD;
  const angularRadius = radiusM / EARTH_RADIUS_M;
  const ring: GeoJSON.Position[] = [];

  for (let i = 0; i <= safeSteps; i++) {
    const bearing = (i / safeSteps) * 2 * Math.PI;
    const sinLat =
      Math.sin(latRad) * Math.cos(angularRadius) +
      Math.cos(latRad) * Math.sin(angularRadius) * Math.cos(bearing);
    const destLat = Math.asin(Math.max(-1, Math.min(1, sinLat)));
    const destLng =
      center.longitude * DEG_TO_RAD +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularRadius) * Math.cos(latRad),
        Math.cos(angularRadius) - Math.sin(latRad) * Math.sin(destLat),
      );
    ring.push([destLng * RAD_TO_DEG, destLat * RAD_TO_DEG]);
  }

  return {
    type: 'Feature',
    properties: { radiusMeters: Math.round(radiusM) },
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}

export function buildSpeedColoredTrailGeoJson(
  trail: readonly TrailPoint[],
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  for (let i = 0; i < trail.length - 1; i++) {
    const a = trail[i];
    const b = trail[i + 1];
    if (a.latitude === b.latitude && a.longitude === b.longitude) continue;
    features.push({
      type: 'Feature',
      properties: {
        severity: classifySpeedState(b.speedKph),
        speed: Number(b.speedKph.toFixed(1)),
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [a.longitude, a.latitude],
          [b.longitude, b.latitude],
        ],
      },
    });
  }
  return {
    type: 'FeatureCollection',
    features,
  };
}

export function speedStateColor(state: SpeedState): string {
  switch (state) {
    case 'overspeed':
      return '#DC2626';
    case 'caution':
      return '#D97706';
    case 'cruising':
      return '#059669';
    default:
      return '#475569';
  }
}

export interface SpeedSparklineGeometry {
  polylinePoints: string;
  areaPath: string;
  capLineY: number;
  maxSpeedKph: number;
  lastX: number;
  lastY: number;
  strokeColor: string;
  sampleCount: number;
}

/**
 * Computes normalized SVG sparkline coordinates for a vehicle's recent speed trail
 * with a reference horizontal line at the 20 km/h operator speed cap.
 */
export function buildSpeedSparklinePoints(
  trail: readonly TrailPoint[],
  width = 240,
  height = 42,
): SpeedSparklineGeometry | null {
  if (!Array.isArray(trail) || trail.length < 2) return null;
  const safeW = Math.max(40, width);
  const safeH = Math.max(20, height);
  const padY = 4;
  const usableH = safeH - padY * 2;

  const speeds = trail.map((pt) => (Number.isFinite(pt.speedKph) ? Math.max(0, pt.speedKph) : 0));
  const peak = Math.max(...speeds, 0);
  const scaleMax = Math.max(OPERATOR_SPEED_CAP_KPH + 8, Math.ceil(peak / 5) * 5 + 2);

  const toY = (kph: number) => safeH - padY - Math.min(1, kph / scaleMax) * usableH;
  const stepX = safeW / (speeds.length - 1);

  const coords = speeds.map((s, idx) => ({
    x: Number((idx * stepX).toFixed(1)),
    y: Number(toY(s).toFixed(1)),
  }));

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const last = coords[coords.length - 1];
  const areaPath = `M 0,${safeH - padY} L ${coords.map((c) => `${c.x},${c.y}`).join(' L ')} L ${last.x},${safeH - padY} Z`;
  const capLineY = Number(toY(OPERATOR_SPEED_CAP_KPH).toFixed(1));
  const latestSpeed = speeds[speeds.length - 1];

  return {
    polylinePoints,
    areaPath,
    capLineY,
    maxSpeedKph: Number(peak.toFixed(1)),
    lastX: last.x,
    lastY: last.y,
    strokeColor: speedStateColor(classifySpeedState(latestSpeed)),
    sampleCount: speeds.length,
  };
}

