import { acceptFix, locationQuality, nullableMeasurement, type MeasuredFix, type Point } from './locationQuality.ts';
import { distanceMeters } from './passengerSafety.ts';
export { ESAKAY_OPERATIONS } from '../constants/esakayOperations.ts';

export type SpeedSeverity = 'unknown' | 'stopped' | 'normal' | 'caution' | 'over';
export type MovementKind = 'unknown' | 'stationary' | 'walking' | 'driving';

export const STOPPED_THRESHOLD_KPH = 1.5;
export const WALKING_THRESHOLD_KPH = 7;
export const MAX_TRAIL_POINTS = 60;
export const MIN_TRAIL_STEP_METERS = 4;
export const MAX_NEAREST_PLACE_METERS = 2500;

/** Classifies a real measured km/h speed against the operator speed cap (default 20 km/h). */
export function speedSeverity(kph: number | null | undefined, capKph = 20): SpeedSeverity {
  const valid = nullableMeasurement(kph, 130);
  if (valid == null) return 'unknown';
  if (valid < STOPPED_THRESHOLD_KPH) return 'stopped';
  if (valid > capKph) return 'over';
  if (valid >= Math.max(STOPPED_THRESHOLD_KPH, capKph * 0.85)) return 'caution';
  return 'normal';
}

/** Classifies personal passenger GPS motion from a real measured speed. */
export function movementKind(kph: number | null | undefined): MovementKind {
  const valid = nullableMeasurement(kph, 130);
  if (valid == null) return 'unknown';
  if (valid < STOPPED_THRESHOLD_KPH) return 'stationary';
  if (valid < WALKING_THRESHOLD_KPH) return 'walking';
  return 'driving';
}

/** Returns clamped 0..1 progress along the speed limit gauge bar. */
export function speedGaugeRatio(kph: number | null | undefined, capKph = 20): number {
  const valid = nullableMeasurement(kph, 130);
  if (valid == null || capKph <= 0) return 0;
  return Math.max(0, Math.min(1, valid / (capKph * 1.25)));
}

/** Finds the closest verified stop or reference landmark within 2.5 km using straight-line distance. */
export function nearestPlaceLabel(
  point: Point | null | undefined,
  places: readonly { name: string; latitude: number; longitude: number }[],
  maxMeters = MAX_NEAREST_PLACE_METERS,
): { name: string; meters: number } | null {
  if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return null;
  let best: { name: string; meters: number } | null = null;
  for (const place of places) {
    if (!place?.name || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) continue;
    const d = distanceMeters(point, place);
    if (d <= maxMeters && (!best || d < best.meters)) {
      best = { name: place.name, meters: Math.round(d) };
    }
  }
  return best;
}

/** Formats elapsed seconds since a GPS capture timestamp (Life360 "now" / "12s" / "2m"). */
export function formatRelativeAge(timestampMs: number | null | undefined, now = Date.now()): string | null {
  if (typeof timestampMs !== 'number' || !Number.isFinite(timestampMs)) return null;
  const diffSec = Math.floor((now - timestampMs) / 1000);
  if (diffSec < -5) return null;
  if (diffSec <= 4) return 'now';
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h`;
}

/** Tracks the highest real measured km/h observed in the current viewing session. */
export function updatePeakSpeed(previousPeak: number | null | undefined, currentKph: number | null | undefined): number | null {
  const prev = nullableMeasurement(previousPeak, 130);
  const curr = nullableMeasurement(currentKph, 130);
  if (curr == null) return prev;
  if (prev == null) return curr;
  return Math.max(prev, curr);
}

/** Appends a real verified GPS fix to an in-memory session breadcrumb trail without impossible jumps. */
export function appendLiveTrail(
  existing: readonly MeasuredFix[],
  next: MeasuredFix | null,
  now = Date.now(),
  maxPoints = MAX_TRAIL_POINTS,
): MeasuredFix[] {
  if (!next || !['live', 'weak'].includes(locationQuality(next, now))) return [...existing];
  const prev = existing.length ? existing[existing.length - 1] : null;
  if (prev) {
    if (next.timestamp <= prev.timestamp) return [...existing];
    if (!acceptFix(prev, next, now)) return [...existing];
    if (next.timestamp - prev.timestamp > 120_000) return [next];
    if (distanceMeters(prev, next) < MIN_TRAIL_STEP_METERS) return [...existing];
  }
  const appended = [...existing, next];
  return appended.length > maxPoints ? appended.slice(appended.length - maxPoints) : appended;
}

/** Color hex palette for Life360 map pins across normal/caution/over/stopped states. */
export function speedPinColor(severity: SpeedSeverity): string {
  if (severity === 'over') return '#D92D20';
  if (severity === 'caution') return '#D97706';
  if (severity === 'normal') return '#067652';
  return '#48484A';
}
