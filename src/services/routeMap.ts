import type { RouteData, TerminalData } from './offlineTransitService';
import { meters } from './passengerJourney.ts';
import { validPoint, type Point } from './locationQuality.ts';
import { verifiedStop, confirmedPassengerUse, permitsPassengerUse } from '../../supabase/functions/_shared/passengerStopUse.ts';
import { projectOntoSegment } from '../../supabase/functions/_shared/routeProjection.ts';
export { projectOntoSegment };
export { verifiedStop, confirmedPassengerUse, permitsPassengerUse };

/** Actual routing-provider geometry, never a straight-line estimate. */
export type WalkingRouteGeometry = { id: string; coordinates: Point[]; source: string; generatedAt: string };
export type JourneySelection = { selectedRouteId: string | null; boardingStop: TerminalData | null; alightingStop: TerminalData | null };
const verifiedEvidence = (date: string | null | undefined, source: string | null | undefined) => Number.isFinite(Date.parse(date || '')) && Date.parse(date || '') <= Date.now() && /^https?:\/\/\S+$/.test(source?.trim() || '');
export const activeRoute = (route: RouteData) => !route.is_sample && !route.is_archived && route.is_active !== false && route.is_published !== false && !route.deleted_at && !route.is_coming_soon && (!route.status || ['active', 'published'].includes(route.status));
export const verifiedRoute = (route: RouteData) => activeRoute(route) && verifiedEvidence(route.geometry_verified_at, route.geometry_source_url) && Array.isArray(route.coordinates) && route.coordinates.length > 1 && route.coordinates.every(validPoint);

export function passengerStopOptions(stops: TerminalData[], role: 'board' | 'alight', other: TerminalData | null) {
  return stops.filter(stop => permitsPassengerUse(stop, role) && Number.isFinite(stop.sequence_order)
    && (!other || (stop.route_id === other.route_id && (role === 'board' ? stop.sequence_order < other.sequence_order : stop.sequence_order > other.sequence_order))));
}

export function passengerUseLabel(stop: TerminalData) {
  switch (confirmedPassengerUse(stop)) {
    case 'board': return 'Boarding only';
    case 'alight': return 'Alighting only';
    case 'both': return 'Boarding and alighting';
    default: return 'Passenger use unconfirmed';
  }
}

export function selectJourneyRoute(state: JourneySelection, id: string | null, routes: RouteData[]): JourneySelection {
  const selectedRouteId = routes.some(r => r.id === id && activeRoute(r)) ? id : null;
  return { selectedRouteId, boardingStop: state.boardingStop?.route_id === selectedRouteId ? state.boardingStop : null, alightingStop: state.alightingStop?.route_id === selectedRouteId ? state.alightingStop : null };
}

export function selectJourneyStop(state: JourneySelection, value: TerminalData | null, role: 'boarding' | 'alighting', routes: RouteData[], stops: TerminalData[]): JourneySelection {
  const key = role === 'boarding' ? 'boardingStop' : 'alightingStop';
  if (!value) return { ...state, [key]: null };
  const stop = stops.find(s => s.id === value.id && permitsPassengerUse(s, role === 'boarding' ? 'board' : 'alight'));
  if (!stop || !Number.isFinite(stop.sequence_order) || !routes.some(r => r.id === stop.route_id && activeRoute(r)) || (state.selectedRouteId && state.selectedRouteId !== stop.route_id)) return state;
  const other = role === 'boarding' ? state.alightingStop : state.boardingStop;
  if (other && (other.id === stop.id || !Number.isFinite(stop.sequence_order) || !Number.isFinite(other.sequence_order) || (role === 'boarding' ? stop.sequence_order >= other.sequence_order : stop.sequence_order <= other.sequence_order))) return state;
  return { ...state, selectedRouteId: stop.route_id, [key]: stop };
}

export function reconcileJourneySelection(state: JourneySelection, routes: RouteData[], stops: TerminalData[]): JourneySelection {
  const route = selectJourneyRoute(state, state.selectedRouteId, routes);
  const empty = { ...route, boardingStop: null, alightingStop: null };
  const boarding = selectJourneyStop(empty, route.boardingStop, 'boarding', routes, stops);
  return selectJourneyStop(boarding, route.alightingStop, 'alighting', routes, stops);
}

function projectStop(coordinates: Point[], stop: Point) {
  let distanceAlong = 0;
  const candidates = coordinates.slice(1).map((b, index) => {
    const a = coordinates[index], { point, fraction } = projectOntoSegment(a, b, stop);
    const length = meters(a, b);
    const result = { point, index, distance: meters(point, stop), along: distanceAlong + length * fraction };
    distanceAlong += length;
    return result;
  }).sort((a, b) => a.distance - b.distance);
  const best = candidates[0];
  if (!best || best.distance > 30 || candidates.some(c => c.distance <= best.distance + 1 && Math.abs(c.along - best.along) > 30)) return null;
  return best;
}

export function rideLeg(route: RouteData | undefined, boarding: TerminalData | null | undefined, alighting: TerminalData | null | undefined): Point[] {
  if (!route || !verifiedRoute(route) || !boarding || !alighting || !permitsPassengerUse(boarding, 'board') || !permitsPassengerUse(alighting, 'alight') || boarding.route_id !== route.id || alighting.route_id !== route.id || !(boarding.sequence_order < alighting.sequence_order)) return [];
  const from = projectStop(route.coordinates, boarding), to = projectStop(route.coordinates, alighting);
  if (!from || !to || from.along >= to.along) return [];
  return [from.point, ...route.coordinates.slice(from.index + 1, to.index + 1), to.point].filter((p, i, points) => i === 0 || meters(p, points[i - 1]) > 0.01);
}

export function buildJourneyMap(input: { routes: RouteData[]; terminals: TerminalData[]; fleetMode?: boolean; showLocatedStops?: boolean; selectedRouteId?: string | null; boardingStop?: TerminalData | null; alightingStop?: TerminalData | null; destinationPlace?: (Point & { name: string }) | null; walkingRoutes?: WalkingRouteGeometry[] }) {
  const routes = input.routes.filter(verifiedRoute);
  const terminals = input.terminals.filter(t => (input.fleetMode || input.showLocatedStops ? verifiedStop(t) : confirmedPassengerUse(t)) && input.routes.some(r => r.id === t.route_id && activeRoute(r)));
  const route = routes.find(r => r.id === input.selectedRouteId);
  const boarding = terminals.find(t => t.id === input.boardingStop?.id && t.route_id === input.selectedRouteId && permitsPassengerUse(t, 'board'));
  const alighting = terminals.find(t => t.id === input.alightingStop?.id && t.route_id === input.selectedRouteId && permitsPassengerUse(t, 'alight'));
  const destinationPlace = input.destinationPlace && validPoint(input.destinationPlace) ? input.destinationPlace : null;
  const walkingRoutes = (input.walkingRoutes || []).filter(w => w.source?.trim() && Number.isFinite(Date.parse(w.generatedAt)) && Array.isArray(w.coordinates) && w.coordinates.length > 1 && w.coordinates.every(validPoint));
  const overviewStops = input.showLocatedStops && !boarding && !alighting && !destinationPlace && !walkingRoutes.length
    ? terminals.filter(t => !input.selectedRouteId || t.route_id === input.selectedRouteId) : [];
  const fitPoints = [...(input.selectedRouteId ? route?.coordinates || [] : routes.flatMap(r => r.coordinates)), ...overviewStops, ...[boarding, alighting, destinationPlace].filter((p): p is NonNullable<typeof p> => Boolean(p)), ...walkingRoutes.flatMap(w => w.coordinates)].map(p => ({ latitude: p.latitude, longitude: p.longitude }));
  const cameraKey = JSON.stringify([input.selectedRouteId, boarding?.id, alighting?.id, fitPoints]);
  return { routes, terminals, boarding, alighting, destinationPlace, walkingRoutes, rideCoordinates: rideLeg(route, boarding, alighting), fitPoints, cameraKey };
}


function projectNearest(coordinates: Point[], target: Point): { distance: number; along: number } | null {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  let offset = 0;
  let bestDistance = Infinity;
  let bestAlong = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const a = coordinates[i - 1];
    const b = coordinates[i];
    if (!validPoint(a) || !validPoint(b)) continue;
    const segLen = meters(a, b);
    const { point, fraction } = projectOntoSegment(a, b, target);
    const dist = meters(point, target);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestAlong = offset + segLen * fraction;
    }
    offset += segLen;
  }
  return Number.isFinite(bestDistance) ? { distance: bestDistance, along: bestAlong } : null;
}

/** Auto-calculates distance (km) between two points, preferring snapped distance along verified/reference route lines. */
export function estimatePairDistanceKm(
  from: Point | null | undefined,
  to: Point | null | undefined,
  routeLines: Point[][] = [],
  maxSnapMeters = 350,
): { km: number; basis: 'route' | 'straight' } | null {
  if (!from || !to || !validPoint(from) || !validPoint(to)) return null;
  const directMeters = meters(from, to);
  if (!Number.isFinite(directMeters) || directMeters < 5) return null;

  let bestForward: number | null = null;
  let bestReverse: number | null = null;
  for (const line of routeLines) {
    if (!Array.isArray(line) || line.length < 2) continue;
    const a = projectNearest(line, from);
    const b = projectNearest(line, to);
    if (!a || !b || a.distance > maxSnapMeters || b.distance > maxSnapMeters) continue;
    const diff = b.along - a.along;
    if (diff > 10 && (bestForward === null || diff < bestForward)) {
      bestForward = diff;
    } else if (diff < -10) {
      const span = -diff;
      if (bestReverse === null || span < bestReverse) bestReverse = span;
    }
  }

  const routeSpan = bestForward ?? bestReverse;
  if (routeSpan != null && routeSpan > 0) {
    const km = Math.round((routeSpan / 1000) * 100) / 100;
    return km > 0 ? { km, basis: 'route' } : null;
  }

  const straightKm = Math.round((directMeters / 1000) * 100) / 100;
  return straightKm > 0 ? { km: straightKm, basis: 'straight' } : null;
}
