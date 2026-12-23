import type {
  DriverScorecard,
  FareBracket,
  FareMatrixRecord,
  FareQuoteResult,
  GeofenceAlert,
  GeoPoint,
  GpsFix,
  LiveVehicle,
  PassengerCategory,
  SpeedEventRecord,
  StopRecord,
  TripViolationRecord,
  UserProfile,
  WalkSaveTip,
} from './types';

export const OPERATOR_SPEED_CAP_KPH = 20;
export const SPEED_WARN_KPH = 18;

export interface EmergencyHotline {
  id: string;
  name: string;
  label: string;
  display: string;
  number: string;
  phone: string;
  tel: string;
  href: string;
  subtitle: string;
}

export const MAKATI_HOTLINES: EmergencyHotline[] = [
  {
    id: 'makati-command',
    name: 'Makati Command Center',
    label: 'Makati Command Center',
    display: '(02) 8870-1923',
    number: '(02) 8870-1923',
    phone: '(02) 8870-1923',
    tel: '0288701923',
    href: 'tel:0288701923',
    subtitle: '24/7 Makati City Rescue & Traffic Dispatch',
  },
  {
    id: 'national-911',
    name: 'National Emergency Hotline',
    label: 'National Emergency 911',
    display: '911',
    number: '911',
    phone: '911',
    tel: '911',
    href: 'tel:911',
    subtitle: 'Philippine National Emergency Dispatch',
  },
  {
    id: 'makati-police',
    name: 'Makati Police Station',
    label: 'Makati Police',
    display: '(02) 8899-9014',
    number: '(02) 8899-9014',
    phone: '(02) 8899-9014',
    tel: '0288999014',
    href: 'tel:0288999014',
    subtitle: 'PNP Makati City Police Assistance',
  },
  {
    id: 'osmak',
    name: 'Ospital ng Makati',
    label: 'Ospital ng Makati',
    display: '(02) 8882-6316',
    number: '(02) 8882-6316',
    phone: '(02) 8882-6316',
    tel: '0288826316',
    href: 'tel:0288826316',
    subtitle: 'Emergency Medical & Trauma Care',
  },
];

export type EnrichedFareBracket = FareBracket & {
  old_regular: number;
  old_discounted: number;
  oldRegular: number;
  oldDiscounted: number;
};

// Exact Sept 28, 2026 LTFRB Modern/Electric PUJ 1-50 km fare brackets from
// supabase/migrations/20261206050000_route1_fare_matrix_2026_09_28.sql, paired
// with prior Modern PUJ rates (1-4 km: PHP 15.00 / 12.00; 5 km: 17.25 / 13.75; +2.25/km).
const RAW_SEPT_2026_RATES: ReadonlyArray<readonly [number, number, number]> = [
  [1, 17, 13.5],
  [2, 17, 13.5],
  [3, 17, 13.5],
  [4, 17, 13.5],
  [5, 19.5, 15.5],
  [6, 21.75, 17.5],
  [7, 24.25, 19.25],
  [8, 26.5, 21.25],
  [9, 29, 23.25],
  [10, 31.5, 25],
  [11, 33.75, 27],
  [12, 36.25, 29],
  [13, 38.5, 31],
  [14, 41, 32.75],
  [15, 43.5, 34.75],
  [16, 45.75, 36.75],
  [17, 48.25, 38.5],
  [18, 50.5, 40.5],
  [19, 53, 42.5],
  [20, 55.5, 44.25],
  [21, 57.75, 46.25],
  [22, 60.25, 48.25],
  [23, 62.5, 50],
  [24, 65, 52],
  [25, 67.5, 54],
  [26, 69.75, 55.75],
  [27, 72.25, 57.75],
  [28, 74.5, 59.75],
  [29, 77, 61.5],
  [30, 79.5, 63.5],
  [31, 81.75, 65.5],
  [32, 84.25, 67.25],
  [33, 86.5, 69.25],
  [34, 89, 71.25],
  [35, 91.5, 73],
  [36, 93.75, 75],
  [37, 96.25, 77],
  [38, 98.5, 79],
  [39, 101, 80.75],
  [40, 103.5, 82.75],
  [41, 105.75, 84.75],
  [42, 108.25, 86.5],
  [43, 110.5, 88.5],
  [44, 113, 90.5],
  [45, 115.5, 92.25],
  [46, 117.75, 94.25],
  [47, 120.25, 96.25],
  [48, 122.5, 98],
  [49, 125, 100],
  [50, 127.5, 102],
];

function roundQuarter(value: number): number {
  return Math.round(value * 4) / 4;
}

export const SEPT_2026_FALLBACK_BRACKETS: EnrichedFareBracket[] = RAW_SEPT_2026_RATES.map(
  ([up_to_km, regular, discounted]) => {
    const oldRegular = up_to_km <= 4 ? 15 : roundQuarter(15 + (up_to_km - 4) * 2.25);
    const oldDiscounted = up_to_km <= 4 ? 12 : roundQuarter(oldRegular * 0.8);
    return {
      up_to_km,
      regular,
      discounted,
      old_regular: oldRegular,
      old_discounted: oldDiscounted,
      oldRegular,
      oldDiscounted,
    };
  },
);

const EARTH_RADIUS_M = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;
const METERS_PER_DEG_LAT = 111_132.92;

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.latitude - a.latitude) * DEG_TO_RAD;
  const dLng = (b.longitude - a.longitude) * DEG_TO_RAD;
  const lat1 = a.latitude * DEG_TO_RAD;
  const lat2 = b.latitude * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(Math.max(0, h))));
}

interface PolylineProjection {
  alongMeters: number;
  perpMeters: number;
  totalMeters: number;
}

function projectOntoPolyline(point: GeoPoint, polyline: GeoPoint[]): PolylineProjection {
  if (polyline.length === 0) {
    return { alongMeters: 0, perpMeters: Infinity, totalMeters: 0 };
  }
  if (polyline.length === 1) {
    return {
      alongMeters: 0,
      perpMeters: haversineMeters(point, polyline[0]),
      totalMeters: 0,
    };
  }

  let bestPerp = Infinity;
  let bestAlong = 0;
  let cumulative = 0;

  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const segLen = haversineMeters(a, b);
    const midLatRad = ((a.latitude + b.latitude) / 2) * DEG_TO_RAD;
    const cosLat = Math.max(0.01, Math.cos(midLatRad));

    const ax = a.longitude * METERS_PER_DEG_LAT * cosLat;
    const ay = a.latitude * METERS_PER_DEG_LAT;
    const bx = b.longitude * METERS_PER_DEG_LAT * cosLat;
    const by = b.latitude * METERS_PER_DEG_LAT;
    const px = point.longitude * METERS_PER_DEG_LAT * cosLat;
    const py = point.latitude * METERS_PER_DEG_LAT;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;

    const projLat = a.latitude + (b.latitude - a.latitude) * t;
    const projLng = a.longitude + (b.longitude - a.longitude) * t;
    const perp = haversineMeters(point, { latitude: projLat, longitude: projLng });

    if (perp < bestPerp) {
      bestPerp = perp;
      bestAlong = cumulative + segLen * t;
    }
    cumulative += segLen;
  }

  return { alongMeters: bestAlong, perpMeters: bestPerp, totalMeters: cumulative };
}

export function distanceToPolylineMeters(point: GeoPoint, polyline: GeoPoint[]): number {
  return projectOntoPolyline(point, polyline).perpMeters;
}

export function routeDistanceBetweenPointsKm(
  origin: GeoPoint,
  destination: GeoPoint,
  polyline?: GeoPoint[],
): number {
  const straightMeters = haversineMeters(origin, destination);
  if (straightMeters < 1) return 0;

  if (polyline && polyline.length >= 2) {
    const startProj = projectOntoPolyline(origin, polyline);
    const endProj = projectOntoPolyline(destination, polyline);
    const alongDelta = Math.abs(endProj.alongMeters - startProj.alongMeters);
    // Use polyline-projected distance when both points reasonably align with the route corridor.
    if (alongDelta > 5 && startProj.perpMeters <= 1200 && endProj.perpMeters <= 1200) {
      return Number((alongDelta / 1000).toFixed(3));
    }
  }

  return Number((straightMeters / 1000).toFixed(3));
}

export function computeVehicleEtaMinutes(
  vehicle: Pick<LiveVehicle, 'latitude' | 'longitude' | 'speed'>,
  targetStop: GeoPoint,
  polyline?: GeoPoint[],
): number | null {
  let remainingMeters: number;

  if (polyline && polyline.length >= 2) {
    const vProj = projectOntoPolyline(vehicle, polyline);
    const sProj = projectOntoPolyline(targetStop, polyline);
    const onCorridor = vProj.perpMeters <= 400 && sProj.perpMeters <= 400;
    if (onCorridor) {
      const signedDelta = sProj.alongMeters - vProj.alongMeters;
      // If vehicle is already past the stop on this directional polyline, do not report a false 0 min ETA.
      if (signedDelta < -40) {
        return null;
      }
      remainingMeters = Math.max(0, signedDelta);
    } else {
      remainingMeters = haversineMeters(vehicle, targetStop);
    }
  } else {
    remainingMeters = haversineMeters(vehicle, targetStop);
  }

  if (remainingMeters <= 40) return 0;

  const liveSpeed = Number.isFinite(vehicle.speed) ? vehicle.speed : 0;
  // When stopped at an intersection (< 5 km/h), fall back to realistic Makati corridor cruising speed.
  const effectiveSpeedKph = liveSpeed >= 5 ? Math.min(liveSpeed, 35) : 14;
  const minutes = (remainingMeters / 1000 / effectiveSpeedKph) * 60;
  return Math.max(1, Math.round(minutes));
}

export function evaluateCommuterGeofence(
  fix: GpsFix | null,
  polyline: GeoPoint[],
  stops: StopRecord[],
  dwellMs = 8000,
): GeofenceAlert {
  if (!fix || polyline.length < 2) {
    return {
      inUnauthorizedCorridor: false,
      distanceToCorridorMeters: Infinity,
      nearestLegalStop: null,
      walkToLegalStopMeters: Infinity,
    };
  }

  const boardingStops = stops.filter((s) => s.passenger_use !== 'alight');
  const candidateStops = boardingStops.length > 0 ? boardingStops : stops;

  let nearestLegalStop: StopRecord | null = null;
  let nearestMeters = Infinity;
  let insideAnyBoardingStop = false;

  for (const stop of candidateStops) {
    const dist = haversineMeters(fix, stop);
    const radius = Number(stop.geofence_radius_meters) > 0 ? Number(stop.geofence_radius_meters) : 45;
    if (dist <= radius) {
      insideAnyBoardingStop = true;
    }
    if (dist < nearestMeters) {
      nearestMeters = dist;
      nearestLegalStop = stop;
    }
  }

  const distanceToCorridorMeters = Math.round(distanceToPolylineMeters(fix, polyline));
  const walkToLegalStopMeters = Number.isFinite(nearestMeters) ? Math.round(nearestMeters) : Infinity;
  const speedKph = Number.isFinite(fix.speedKph) ? fix.speedKph : 0;

  const inUnauthorizedCorridor =
    distanceToCorridorMeters <= 65 &&
    !insideAnyBoardingStop &&
    speedKph < 6 &&
    dwellMs >= 8000;

  return {
    inUnauthorizedCorridor,
    distanceToCorridorMeters,
    nearestLegalStop,
    walkToLegalStopMeters,
  };
}

export function detectCoMovingVehicle(
  fix: GpsFix | null,
  vehicles: LiveVehicle[],
  prevFixOrVehicleId?: GpsFix | string | null,
  prevMatchedVehicleId?: string | null,
): LiveVehicle | null;
export function detectCoMovingVehicle(
  fix: GpsFix | null,
  prevFix: GpsFix | null,
  vehicles: LiveVehicle[],
  prevMatchedVehicleId?: string | null,
): LiveVehicle | null;
export function detectCoMovingVehicle(
  fix: GpsFix | null,
  secondArg: LiveVehicle[] | GpsFix | null,
  thirdArg?: GpsFix | string | LiveVehicle[] | null,
  prevMatchedVehicleId?: string | null,
): LiveVehicle | null {
  let vehicles: LiveVehicle[];
  let prevFix: GpsFix | null = null;
  let priorVehicleId: string | null = prevMatchedVehicleId ?? null;

  if (Array.isArray(secondArg)) {
    vehicles = secondArg;
    if (typeof thirdArg === 'string') {
      priorVehicleId = thirdArg;
    } else if (thirdArg && !Array.isArray(thirdArg)) {
      prevFix = thirdArg;
    }
  } else {
    prevFix = secondArg;
    vehicles = Array.isArray(thirdArg) ? thirdArg : [];
  }

  if (!fix || vehicles.length === 0) return null;

  let closest: LiveVehicle | null = null;
  let closestDist = Infinity;

  for (const vehicle of vehicles) {
    const dist = haversineMeters(fix, vehicle);
    if (dist <= 45 && dist < closestDist) {
      closestDist = dist;
      closest = vehicle;
    }
  }

  if (!closest) return null;

  const commuterMoving = Number.isFinite(fix.speedKph) && fix.speedKph >= 6;
  const vehicleMoving = Number.isFinite(closest.speed) && closest.speed >= 6;
  if (commuterMoving && vehicleMoving) {
    return closest;
  }

  if (priorVehicleId && priorVehicleId === closest.id) {
    return closest;
  }

  if (
    prevFix &&
    commuterMoving &&
    fix.timestamp - prevFix.timestamp >= 2000 &&
    haversineMeters(prevFix, fix) >= 10 &&
    haversineMeters(prevFix, closest) <= 65
  ) {
    return closest;
  }

  return null;
}

export function calculateLtfrbFare(
  distanceKm: number,
  category: PassengerCategory,
  matrix?: FareMatrixRecord | null,
): FareQuoteResult {
  const sourceBrackets =
    matrix?.brackets && matrix.brackets.length > 0 ? matrix.brackets : SEPT_2026_FALLBACK_BRACKETS;

  const sorted = [...sourceBrackets].sort((a, b) => a.up_to_km - b.up_to_km);
  const safeKm = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 0;
  const targetKm = Math.max(1, Math.ceil(safeKm - 1e-6));

  const bracket = sorted.find((b) => b.up_to_km >= targetKm) ?? sorted[sorted.length - 1];
  const regular = Number(bracket.regular);
  const payable = category === 'regular' ? regular : Number(bracket.discounted);
  const discountSaved = Math.max(0, Number((regular - payable).toFixed(2)));

  return {
    payable: Number(payable.toFixed(2)),
    regular: Number(regular.toFixed(2)),
    discountSaved,
    distanceKm: Number(safeKm.toFixed(2)),
    bracketKm: bracket.up_to_km,
    category,
    effectiveFrom: matrix?.effective_from || '2026-09-28',
    sourceUrl: matrix?.source_url || 'https://ejeephero.carlosbusuego15.workers.dev/fare-matrix',
  };
}

export function findWalkAndSaveTip(
  origin: StopRecord,
  destination: StopRecord,
  stops: StopRecord[],
  polyline: GeoPoint[],
  category: PassengerCategory,
  matrix?: FareMatrixRecord | null,
  maxWalkMeters = 600,
): WalkSaveTip | null {
  if (!origin || !destination || origin.id === destination.id || stops.length < 2) {
    return null;
  }

  const currentDistanceKm = routeDistanceBetweenPointsKm(origin, destination, polyline);
  const currentQuote = calculateLtfrbFare(currentDistanceKm, category, matrix);

  let best: WalkSaveTip | null = null;

  const consider = (candidate: WalkSaveTip) => {
    if (candidate.pesoSaved <= 0) return;
    if (
      !best ||
      candidate.pesoSaved > best.pesoSaved ||
      (candidate.pesoSaved === best.pesoSaved && candidate.walkMeters < best.walkMeters)
    ) {
      best = candidate;
    }
  };

  for (const cand of stops) {
    if (cand.id === origin.id || cand.id === destination.id) continue;

    // Option A: Walk from origin to a downstream boarding stop to enter a cheaper km bracket.
    if (cand.passenger_use !== 'alight') {
      const walkMeters = Math.round(haversineMeters(origin, cand));
      if (walkMeters > 0 && walkMeters <= maxWalkMeters) {
        const newDistKm = routeDistanceBetweenPointsKm(cand, destination, polyline);
        if (newDistKm > 0 && newDistKm < currentDistanceKm) {
          const newQuote = calculateLtfrbFare(newDistKm, category, matrix);
          const pesoSaved = Number((currentQuote.payable - newQuote.payable).toFixed(2));
          consider({
            kind: 'walk_origin',
            alternateStop: cand,
            walkMeters,
            newDistanceKm: newQuote.distanceKm,
            newPayable: newQuote.payable,
            pesoSaved,
          });
        }
      }
    }

    // Option B: Alight at an earlier stop and walk to destination to enter a cheaper km bracket.
    if (cand.passenger_use !== 'board') {
      const walkMeters = Math.round(haversineMeters(cand, destination));
      if (walkMeters > 0 && walkMeters <= maxWalkMeters) {
        const newDistKm = routeDistanceBetweenPointsKm(origin, cand, polyline);
        if (newDistKm > 0 && newDistKm < currentDistanceKm) {
          const newQuote = calculateLtfrbFare(newDistKm, category, matrix);
          const pesoSaved = Number((currentQuote.payable - newQuote.payable).toFixed(2));
          consider({
            kind: 'walk_dest',
            alternateStop: cand,
            walkMeters,
            newDistanceKm: newQuote.distanceKm,
            newPayable: newQuote.payable,
            pesoSaved,
          });
        }
      }
    }
  }

  return best;
}

export function normalizePhPhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.length === 11 && digits.startsWith('09')) {
    return `+63${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('639')) {
    return `+${digits}`;
  }
  if (digits.length === 10 && digits.startsWith('9')) {
    return `+63${digits}`;
  }
  if (digits.length === 10 && digits.startsWith('02')) {
    return `+63${digits.slice(1)}`;
  }
  if (digits.length === 11 && digits.startsWith('632')) {
    return `+${digits}`;
  }
  return hasPlus ? `+${digits}` : digits;
}

export function buildCellularSmsUri(
  phones: string[],
  message: string,
  userAgent?: string,
): string {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const phone of phones) {
    const clean = normalizePhPhone(phone);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      normalized.push(clean);
    }
  }

  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const encodedBody = encodeURIComponent(message);

  if (isIos) {
    if (normalized.length > 1) {
      return `sms:/open?addresses=${normalized.join(',')}&body=${encodedBody}`;
    }
    if (normalized.length === 1) {
      return `sms:${normalized[0]}&body=${encodedBody}`;
    }
    return `sms:&body=${encodedBody}`;
  }

  return `sms:${normalized.join(',')}?body=${encodedBody}`;
}

function resolveCutoffMs(
  periodOrSince?: number | 'today' | '7d' | '30d' | 'all' | Date | null,
): number | null {
  if (!periodOrSince || periodOrSince === 'all') return null;
  if (periodOrSince instanceof Date) return periodOrSince.getTime();
  if (periodOrSince === 'today') {
    const phOffsetMs = 8 * 3_600_000;
    const phNow = Date.now() + phOffsetMs;
    return Math.floor(phNow / 86_400_000) * 86_400_000 - phOffsetMs;
  }
  if (periodOrSince === '7d') return Date.now() - 7 * 86_400_000;
  if (periodOrSince === '30d') return Date.now() - 30 * 86_400_000;
  if (typeof periodOrSince === 'number') {
    // Interpret small positive numbers as days, large numbers as epoch milliseconds.
    if (periodOrSince > 1_000_000_000_000) return periodOrSince;
    if (periodOrSince > 0) return Date.now() - periodOrSince * 86_400_000;
  }
  return null;
}

export function computeDriverScorecards(
  drivers: UserProfile[],
  speedEvents: SpeedEventRecord[],
  tripViolations: TripViolationRecord[],
  periodOrSince?: number | 'today' | '7d' | '30d' | 'all' | Date | null,
): DriverScorecard[] {
  const cutoffMs = resolveCutoffMs(periodOrSince);
  const withinCutoff = (iso: string): boolean => {
    if (cutoffMs === null) return true;
    const ts = Date.parse(iso);
    return Number.isFinite(ts) && ts >= cutoffMs;
  };

  const speedByDriver = new Map<string, { count: number; deductions: number }>();
  for (const ev of speedEvents) {
    if (!ev.driver_id || !withinCutoff(ev.created_at)) continue;
    const entry = speedByDriver.get(ev.driver_id) ?? { count: 0, deductions: 0 };
    entry.count += 1;
    const ded = Number.isFinite(Number(ev.score_deduction)) && Number(ev.score_deduction) > 0
      ? Number(ev.score_deduction)
      : 5;
    entry.deductions += ded;
    speedByDriver.set(ev.driver_id, entry);
  }

  const tripByDriver = new Map<string, { confirmed: number; pending: number }>();
  for (const tv of tripViolations) {
    if (!tv.driver_id || !withinCutoff(tv.created_at)) continue;
    const entry = tripByDriver.get(tv.driver_id) ?? { confirmed: 0, pending: 0 };
    if (tv.status === 'confirmed') {
      entry.confirmed += 1;
    } else if (tv.status === 'pending_review') {
      entry.pending += 1;
    }
    tripByDriver.set(tv.driver_id, entry);
  }

  return drivers
    .map((driver): DriverScorecard => {
      const speed = speedByDriver.get(driver.id) ?? { count: 0, deductions: 0 };
      const trip = tripByDriver.get(driver.id) ?? { confirmed: 0, pending: 0 };
      const tripCutDeductions = trip.confirmed * 15;
      const totalDeductions = speed.deductions + tripCutDeductions;
      const score = Math.max(0, Math.min(100, Math.round(100 - totalDeductions)));
      const displayName =
        (driver.full_name && driver.full_name.trim()) || driver.email || 'Unnamed Driver';

      return {
        driverId: driver.id,
        driverName: displayName,
        email: driver.email ?? null,
        status: driver.status,
        score,
        speedEventCount: speed.count,
        speedDeductions: speed.deductions,
        confirmedTripCuts: trip.confirmed,
        pendingTripCuts: trip.pending,
        tripCutDeductions,
        totalDeductions,
      };
    })
    .sort((a, b) => b.score - a.score || a.driverName.localeCompare(b.driverName));
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = String(value);
  // Neutralize spreadsheet formula injection (CWE-1236) on untrusted strings while preserving numeric values.
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): void;
export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void;
export function downloadCsv(
  filename: string,
  headersOrObjects: string[] | Array<Record<string, unknown>>,
  rows?: Array<Array<string | number | boolean | null | undefined>>,
): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;

  let lines: string[] = [];
  if (Array.isArray(rows)) {
    const headers = headersOrObjects as string[];
    lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((row) => row.map(escapeCsvCell).join(',')),
    ];
  } else {
    const objects = headersOrObjects as Array<Record<string, unknown>>;
    const keys = Array.from(
      objects.reduce((acc, obj) => {
        for (const key of Object.keys(obj)) acc.add(key);
        return acc;
      }, new Set<string>()),
    );
    lines = [
      keys.map(escapeCsvCell).join(','),
      ...objects.map((obj) => keys.map((k) => escapeCsvCell(obj[k])).join(',')),
    ];
  }

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
