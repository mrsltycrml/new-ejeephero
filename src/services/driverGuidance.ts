import type { RouteData, TerminalData, VehicleData } from './offlineTransitService.ts';
import type { Point } from './locationQuality.ts';
import { meters } from './passengerJourney.ts';
import { projectOntoSegment } from '../../supabase/functions/_shared/routeProjection.ts';

export type NextStopGuidance = {
  nextStop: TerminalData;
  distanceMeters: number;
  remainingStops: number;
  approaching: boolean;
};

export type HeadwayPacing = {
  status: 'bunching' | 'on_pace' | 'gap' | 'solo';
  gapMinutes: number | null;
  aheadUnit: string | null;
};

function projectAlongRoute(coordinates: Point[], target: Point): number | null {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  let offset = 0;
  let bestDistance = Infinity;
  let bestAlong = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const a = coordinates[i - 1];
    const b = coordinates[i];
    const segLen = meters(a, b);
    const { point, fraction } = projectOntoSegment(a, b, target);
    const dist = meters(point, target);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestAlong = offset + segLen * fraction;
    }
    offset += segLen;
  }
  return Number.isFinite(bestDistance) ? bestAlong : null;
}

export function computeNextStop(
  route: RouteData | undefined | null,
  stops: TerminalData[],
  fix: Point | null,
): NextStopGuidance | null {
  if (!route || !fix) return null;
  const routeStops = stops
    .filter(s => s.route_id === route.id && s.is_active !== false && !s.deleted_at)
    .sort((a, b) => a.sequence_order - b.sequence_order);
  if (!routeStops.length) return null;

  const coords = Array.isArray(route.coordinates) && route.coordinates.length >= 2 ? route.coordinates : null;
  const ownAlong = coords ? projectAlongRoute(coords, fix) : null;

  if (coords && ownAlong !== null) {
    const aheadStops = routeStops
      .flatMap(stop => {
        const stopAlong = projectAlongRoute(coords, stop);
        if (stopAlong === null) return [];
        const delta = stopAlong - ownAlong;
        return delta > 25 ? [{ stop, along: stopAlong, delta }] : [];
      })
      .sort((a, b) => a.delta - b.delta);

    if (aheadStops.length > 0) {
      const next = aheadStops[0];
      return {
        nextStop: next.stop,
        distanceMeters: Math.round(next.delta),
        remainingStops: aheadStops.length,
        approaching: next.delta <= 150,
      };
    }
  }

  // Fallback when route polyline is unavailable or past final projected stop: pick nearest remaining stop.
  const byDistance = routeStops
    .map(stop => ({ stop, distance: Math.round(meters(fix, stop)) }))
    .sort((a, b) => a.distance - b.distance);
  const nearest = byDistance[0];
  return nearest
    ? {
        nextStop: nearest.stop,
        distanceMeters: nearest.distance,
        remainingStops: 1,
        approaching: nearest.distance <= 150,
      }
    : null;
}

export function computeHeadwayPacing(
  route: RouteData | undefined | null,
  ownVehicleId: string | null,
  ownFix: (Point & { speed?: number | null }) | null,
  peers: VehicleData[],
  now = Date.now(),
  targetHeadwayMinutes = 8,
): HeadwayPacing {
  if (!route || !ownFix || !Array.isArray(route.coordinates) || route.coordinates.length < 2) {
    return { status: 'solo', gapMinutes: null, aheadUnit: null };
  }
  const ownAlong = projectAlongRoute(route.coordinates, ownFix);
  if (ownAlong === null) return { status: 'solo', gapMinutes: null, aheadUnit: null };

  let closestAhead: { gapMeters: number; unit: string } | null = null;
  for (const peer of peers) {
    if (peer.route_id !== route.id || peer.vehicle_id === ownVehicleId) continue;
    const recordedMs = peer.recorded_at ? Date.parse(peer.recorded_at) : NaN;
    if (!Number.isFinite(recordedMs) || now - recordedMs > 60_000) continue;
    const peerAlong = projectAlongRoute(route.coordinates, peer);
    if (peerAlong === null || peerAlong <= ownAlong) continue;
    const gapMeters = peerAlong - ownAlong;
    if (!closestAhead || gapMeters < closestAhead.gapMeters) {
      closestAhead = {
        gapMeters,
        unit: peer.body_number || peer.plate_number || 'Unit ahead',
      };
    }
  }

  if (!closestAhead) return { status: 'solo', gapMinutes: null, aheadUnit: null };

  // shortcut: use 15 km/h urban corridor speed fallback when own GPS speed is unavailable or stopped.
  const kph = ownFix.speed != null && Number.isFinite(ownFix.speed) && ownFix.speed >= 5 ? ownFix.speed : 15;
  const gapMinutes = Math.max(1, Math.round(closestAhead.gapMeters / ((kph * 1000) / 60)));

  if (gapMinutes <= Math.max(2, Math.floor(targetHeadwayMinutes * 0.4))) {
    return { status: 'bunching', gapMinutes, aheadUnit: closestAhead.unit };
  }
  if (gapMinutes >= Math.ceil(targetHeadwayMinutes * 1.5)) {
    return { status: 'gap', gapMinutes, aheadUnit: closestAhead.unit };
  }
  return { status: 'on_pace', gapMinutes, aheadUnit: closestAhead.unit };
}
