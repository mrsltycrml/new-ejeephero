import { arrivalForRoute, type ArrivalFix } from '../../supabase/functions/herobot-chat/arrival.ts';

export type RideAlertThreshold = 3 | 5;
export type OccupancyStatus = 'Maluwag' | 'Sakto' | 'Puno';

export const RIDE_ALERT_THRESHOLDS: readonly RideAlertThreshold[] = [3, 5];

export type RideAlertRoute = {
  id: string;
  coordinates?: unknown;
  geometry_verified_at?: unknown;
  geometry_source_url?: unknown;
};

export type RideAlertTarget = {
  id: string;
  name: string;
  routeId: string;
  latitude: number;
  longitude: number;
  isLandmark?: boolean;
};

export type RideAlertVehicle = {
  vehicle_id: string;
  route_id: string;
  body_number?: string | null;
  plate_number?: string | null;
  latitude: number;
  longitude: number;
  recorded_at?: string | null;
  accuracy?: number | null;
  speed: number | null;
  heading: number | null;
  passenger_count?: number | null;
  max_capacity?: number | null;
  status?: OccupancyStatus | null;
  is_sample?: boolean;
};

export type ApproachingUnit = {
  vehicleId: string;
  unitLabel: string;
  etaMinutes: number;
  fromGpsAt: string;
  occupancy: OccupancyStatus | null;
  passengerCount: number | null;
  maxCapacity: number | null;
};

export type RideAlertEvaluation =
  | { status: 'no_live_units'; liveCount: number; nextUnit: null; triggeredUnit: null }
  | { status: 'waiting_eta'; liveCount: number; nextUnit: null; triggeredUnit: null }
  | { status: 'watching'; liveCount: number; nextUnit: ApproachingUnit; triggeredUnit: null }
  | { status: 'triggered'; liveCount: number; nextUnit: ApproachingUnit; triggeredUnit: ApproachingUnit }
  | { status: 'alerted'; liveCount: number; nextUnit: ApproachingUnit; triggeredUnit: null };

const LIVE_MAX_AGE_MS = 30_000;
const LIVE_MAX_FUTURE_MS = 5_000;

/** Uses the same real seat-count thresholds as offlineTransitService / Driver cockpit. Never fabricates status. */
export function classifyOccupancy(
  passengerCount?: number | null,
  maxCapacity?: number | null,
  fallbackStatus?: OccupancyStatus | null,
): OccupancyStatus | null {
  if (
    typeof passengerCount === 'number' &&
    Number.isFinite(passengerCount) &&
    passengerCount >= 0 &&
    typeof maxCapacity === 'number' &&
    Number.isFinite(maxCapacity) &&
    maxCapacity > 0
  ) {
    if (passengerCount >= maxCapacity) return 'Puno';
    if (passengerCount >= maxCapacity * 0.7) return 'Sakto';
    return 'Maluwag';
  }
  return fallbackStatus === 'Maluwag' || fallbackStatus === 'Sakto' || fallbackStatus === 'Puno'
    ? fallbackStatus
    : null;
}

function isFreshOnRoute(vehicle: RideAlertVehicle, routeId: string, now: number): vehicle is RideAlertVehicle & { recorded_at: string } {
  if (vehicle.is_sample || vehicle.route_id !== routeId || typeof vehicle.recorded_at !== 'string') {
    return false;
  }
  const captured = Date.parse(vehicle.recorded_at);
  return Number.isFinite(captured) && captured >= now - LIVE_MAX_AGE_MS && captured <= now + LIVE_MAX_FUTURE_MS;
}

export function formatUnitLabel(vehicle: Pick<RideAlertVehicle, 'body_number' | 'plate_number'>): string {
  const body = vehicle.body_number?.trim();
  if (body) return body;
  const plate = vehicle.plate_number?.trim();
  if (plate) return plate;
  return 'e-jeep';
}

/**
 * Finds the soonest approaching live unit using strict arrivalForRoute geometry/freshness rules.
 * Returns null whenever route geometry or live moving telemetry cannot substantiate an ETA.
 */
export function findNextApproachingUnit(
  route: RideAlertRoute | null | undefined,
  stop: Pick<RideAlertTarget, 'routeId' | 'latitude' | 'longitude'> | null | undefined,
  vehicles: readonly RideAlertVehicle[],
  now: number,
): ApproachingUnit | null {
  if (!route || !stop || route.id !== stop.routeId) return null;
  const point = { latitude: stop.latitude, longitude: stop.longitude };
  let best: ApproachingUnit | null = null;
  for (const vehicle of vehicles) {
    if (!isFreshOnRoute(vehicle, route.id, now)) continue;
    const fix: ArrivalFix = {
      latitude: vehicle.latitude,
      longitude: vehicle.longitude,
      route_id: vehicle.route_id,
      recorded_at: vehicle.recorded_at,
      accuracy: vehicle.accuracy ?? null,
      speed: vehicle.speed,
      heading: vehicle.heading,
    };
    const estimate = arrivalForRoute(route, [fix], now)(point);
    if (!estimate) continue;
    if (
      !best ||
      estimate.minutes < best.etaMinutes ||
      (estimate.minutes === best.etaMinutes && Date.parse(estimate.fromGpsAt) > Date.parse(best.fromGpsAt))
    ) {
      const passengerCount = typeof vehicle.passenger_count === 'number' && Number.isFinite(vehicle.passenger_count)
        ? vehicle.passenger_count
        : null;
      const maxCapacity = typeof vehicle.max_capacity === 'number' && Number.isFinite(vehicle.max_capacity) && vehicle.max_capacity > 0
        ? vehicle.max_capacity
        : null;
      best = {
        vehicleId: vehicle.vehicle_id,
        unitLabel: formatUnitLabel(vehicle),
        etaMinutes: estimate.minutes,
        fromGpsAt: estimate.fromGpsAt,
        occupancy: classifyOccupancy(passengerCount, maxCapacity, vehicle.status),
        passengerCount,
        maxCapacity,
      };
    }
  }
  return best;
}

/** Evaluates an active guest/signed-in Ride Alert watch without repeating alerts for the same unit. */
export function evaluateRideAlert(input: {
  route: RideAlertRoute | null | undefined;
  stop: Pick<RideAlertTarget, 'routeId' | 'latitude' | 'longitude'>;
  vehicles: readonly RideAlertVehicle[];
  thresholdMinutes: RideAlertThreshold;
  alertedVehicleIds: ReadonlySet<string>;
  now: number;
}): RideAlertEvaluation {
  const { route, stop, vehicles, thresholdMinutes, alertedVehicleIds, now } = input;
  const liveOnRoute = vehicles.filter(vehicle => isFreshOnRoute(vehicle, stop.routeId, now));
  if (!liveOnRoute.length) {
    return { status: 'no_live_units', liveCount: 0, nextUnit: null, triggeredUnit: null };
  }

  const nextUnit = findNextApproachingUnit(route, stop, liveOnRoute, now);
  if (!nextUnit) {
    return { status: 'waiting_eta', liveCount: liveOnRoute.length, nextUnit: null, triggeredUnit: null };
  }

  if (nextUnit.etaMinutes <= thresholdMinutes) {
    if (alertedVehicleIds.has(nextUnit.vehicleId)) {
      return { status: 'alerted', liveCount: liveOnRoute.length, nextUnit, triggeredUnit: null };
    }
    return { status: 'triggered', liveCount: liveOnRoute.length, nextUnit, triggeredUnit: nextUnit };
  }

  return { status: 'watching', liveCount: liveOnRoute.length, nextUnit, triggeredUnit: null };
}
