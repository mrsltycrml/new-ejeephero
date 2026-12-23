import {
  ROUTE1_STREET_ANCHORS,
  appendVehicleTrail,
  classifySpeedState,
  computeBearingDegrees,
  describeCorridorLocation,
  headingToCompass,
  speedGaugePercent,
} from './liveTracking.ts';
import { haversineMeters } from './transitMath.ts';
import type {
  GeoPoint,
  StopRecord,
  TrackedVehicleTelemetry,
  TrailPoint,
} from './types.ts';

const DEMO_TRAIL_POINTS = 12;
const DEMO_TRAIL_STEP_MS = 4000;

const DEFAULT_ROUTE1_COORDS: ReadonlyArray<GeoPoint> = ROUTE1_STREET_ANCHORS.map(
  ({ latitude, longitude }) => ({ latitude, longitude }),
);

interface PolylineMetrics {
  points: GeoPoint[];
  cumDist: number[];
  totalDist: number;
}

interface DemoUnitConfig {
  id: string;
  bodyNumber: string;
  plateNumber: string;
  driverId: string;
  driverName: string;
  passengerCount: number;
  maxCapacity: number;
  phaseOffset: number;
  travelMps: number;
  ageSeconds: number;
  shiftMinutesAgo: number;
  accuracyMeters: number;
  speedAt: (timeSec: number) => number;
}

const DEMO_UNITS: ReadonlyArray<DemoUnitConfig> = [
  {
    id: 'demo-ej-01',
    bodyNumber: 'DEMO-01',
    plateNumber: 'DEMO 101',
    driverId: 'demo-driver-01',
    driverName: 'Juan Dela Cruz',
    passengerCount: 11,
    maxCapacity: 22,
    phaseOffset: 0.22,
    travelMps: 4.2,
    ageSeconds: 1,
    shiftMinutesAgo: 42,
    accuracyMeters: 6,
    // Smoothly 14–16 km/h (cruising)
    speedAt: (t) => 15.0 + 1.0 * Math.sin(t / 6),
  },
  {
    id: 'demo-ej-02',
    bodyNumber: 'DEMO-02',
    plateNumber: 'DEMO 202',
    driverId: 'demo-driver-02',
    driverName: 'Maria Santos',
    passengerCount: 18,
    maxCapacity: 22,
    phaseOffset: 0.64,
    travelMps: 5.9,
    ageSeconds: 2,
    shiftMinutesAgo: 28,
    accuracyMeters: 8,
    // Smoothly oscillating 19–24 km/h (caution / overspeed)
    speedAt: (t) => 21.5 + 2.5 * Math.sin(t / 5),
  },
];

function validPoints(points: readonly GeoPoint[]): GeoPoint[] {
  return points
    .filter((pt) => Number.isFinite(pt.latitude) && Number.isFinite(pt.longitude))
    .map((pt) => ({ latitude: pt.latitude, longitude: pt.longitude }));
}

function resolveCorridorPath(
  routeCoords: readonly GeoPoint[],
  stops: readonly StopRecord[],
): GeoPoint[] {
  const fromRoute = validPoints(routeCoords);
  if (fromRoute.length >= 2) return fromRoute;

  const sortedStops = [...stops]
    .filter((s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude))
    .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0))
    .map((s) => ({ latitude: s.latitude, longitude: s.longitude }));
  if (sortedStops.length >= 2) return sortedStops;

  return DEFAULT_ROUTE1_COORDS.map((pt) => ({ ...pt }));
}

function buildPolylineMetrics(points: GeoPoint[]): PolylineMetrics {
  const cumDist: number[] = [0];
  let totalDist = 0;
  for (let i = 1; i < points.length; i++) {
    totalDist += haversineMeters(points[i - 1], points[i]);
    cumDist.push(totalDist);
  }
  return { points, cumDist, totalDist };
}

function samplePingPong(metrics: PolylineMetrics, distanceTravelled: number): GeoPoint {
  const { points, cumDist, totalDist } = metrics;
  if (points.length === 0) return { ...DEFAULT_ROUTE1_COORDS[0] };
  if (points.length === 1 || totalDist <= 0) return { ...points[0] };

  const cycle = totalDist * 2;
  const wrapped = ((distanceTravelled % cycle) + cycle) % cycle;
  const targetDist = wrapped <= totalDist ? wrapped : cycle - wrapped;

  let lo = 0;
  let hi = cumDist.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid] <= targetDist) lo = mid;
    else hi = mid;
  }

  const segStart = cumDist[lo];
  const segLen = Math.max(0.0001, cumDist[hi] - segStart);
  const ratio = Math.max(0, Math.min(1, (targetDist - segStart) / segLen));
  const a = points[lo];
  const b = points[hi];

  return {
    latitude: a.latitude + (b.latitude - a.latitude) * ratio,
    longitude: a.longitude + (b.longitude - a.longitude) * ratio,
  };
}

export function isDemoVehicleId(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith('demo-'));
}

export function buildDemoFleetVehicles(
  routeCoords: readonly GeoPoint[],
  stops: readonly StopRecord[],
  nowMs = Date.now(),
): TrackedVehicleTelemetry[] {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const path = resolveCorridorPath(routeCoords, stops);
  const metrics = buildPolylineMetrics(path);
  const routeId = stops[0]?.route_id || 'route-1';

  return DEMO_UNITS.map((unit) => {
    const baseDist = unit.phaseOffset * metrics.totalDist;
    const distanceAt = (tsMs: number) => baseDist + (tsMs / 1000) * unit.travelMps;
    const speedAtMs = (tsMs: number) => Number(unit.speedAt(tsMs / 1000).toFixed(1));

    let trail: TrailPoint[] = [];
    for (let i = DEMO_TRAIL_POINTS - 1; i >= 0; i--) {
      const sampleMs = safeNowMs - i * DEMO_TRAIL_STEP_MS;
      const point = samplePingPong(metrics, distanceAt(sampleMs));
      const lookback = samplePingPong(metrics, distanceAt(sampleMs - 3000));
      const heading = computeBearingDegrees(lookback, point);
      const speedKph = speedAtMs(sampleMs);
      const trailPoint: TrailPoint = {
        latitude: point.latitude,
        longitude: point.longitude,
        speedKph,
        heading,
        accuracy: unit.accuracyMeters,
        timestamp: sampleMs,
      };
      trail = appendVehicleTrail(trail, trailPoint, DEMO_TRAIL_POINTS);
    }

    const currentPoint = samplePingPong(metrics, distanceAt(safeNowMs));
    const prevPoint = samplePingPong(metrics, distanceAt(safeNowMs - 3000));
    const headingDeg =
      computeBearingDegrees(prevPoint, currentPoint) ??
      trail[trail.length - 1]?.heading ??
      null;
    const speed = speedAtMs(safeNowMs);
    const peakSpeedKph = Number(
      Math.max(speed, ...trail.map((pt) => pt.speedKph)).toFixed(1),
    );
    const corridor = describeCorridorLocation(currentPoint, stops);

    return {
      id: unit.id,
      route_id: routeId,
      body_number: unit.bodyNumber,
      plate_number: unit.plateNumber,
      passenger_count: unit.passengerCount,
      max_capacity: unit.maxCapacity,
      latitude: currentPoint.latitude,
      longitude: currentPoint.longitude,
      speed,
      speed_kph: speed,
      heading: headingDeg,
      accuracy: unit.accuracyMeters,
      recorded_at: new Date(safeNowMs - unit.ageSeconds * 1000).toISOString(),
      driver_id: unit.driverId,
      driver_name: unit.driverName,
      shift_started_at: new Date(safeNowMs - unit.shiftMinutesAgo * 60 * 1000).toISOString(),
      speedState: classifySpeedState(speed),
      speedGaugePct: speedGaugePercent(speed),
      peakSpeedKph,
      headingDeg,
      compassLabel: headingToCompass(headingDeg),
      nearestStop: corridor.nearestStop,
      nearestStopMeters: corridor.nearestMeters,
      corridorPlaceLabel: corridor.placeLabel,
      streetSegment: corridor.streetSegment,
      signalFreshness: 'live',
      ageSeconds: unit.ageSeconds,
      trail,
    };
  });
}
