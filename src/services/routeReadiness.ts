import type { RouteData, TerminalData } from './offlineTransitService.ts';
import {
  activeRoute,
  confirmedPassengerUse,
  permitsPassengerUse,
  verifiedRoute,
} from './routeMap.ts';
import {
  validFareMatrix,
  verifiedRideDistance,
  type FareMatrix,
  type RoadSegment,
} from '../../supabase/functions/_shared/passengerFare.ts';
import { manilaDateKey } from '../../supabase/functions/_shared/manilaDate.ts';

export type RouteReadinessKey = 'direction' | 'routeLine' | 'stopEvidence' | 'fareData';

export type RouteReadinessItem = {
  key: RouteReadinessKey;
  label: string;
  ready: boolean;
  detail: string;
};

export type RouteReadinessReport = {
  ready: boolean;
  passedCount: number;
  totalCount: 4;
  items: RouteReadinessItem[];
};

export function evaluateRouteReadiness(
  route: RouteData | null | undefined,
  stops: TerminalData[],
  fareMatrices: FareMatrix[],
  segments: RoadSegment[],
  dateKey?: string,
  now = Date.now(),
): RouteReadinessReport {
  const effectiveDateKey = dateKey ?? manilaDateKey(new Date(now));
  const routeStops = route
    ? stops
        .filter(stop => stop.route_id === route.id && stop.is_active !== false && !stop.deleted_at)
        .sort((a, b) => a.sequence_order - b.sequence_order)
    : [];

  const directionReady = Boolean(route && activeRoute(route));
  const directionDetail = !route
    ? 'Select or create a route direction.'
    : route.is_coming_soon
      ? 'Marked coming soon — switch off when ready for service.'
      : route.is_archived || route.deleted_at || route.is_active === false || route.is_published === false
        ? 'Archived or out of service.'
        : `Active direction (${route.name}).`;

  const routeLineReady = Boolean(route && verifiedRoute(route, ) && route.coordinates.length >= 2);
  const routeLineDetail = !route
    ? 'No route direction selected.'
    : routeLineReady
      ? `${route.coordinates.length} verified points published.`
      : Array.isArray(route.coordinates) && route.coordinates.length >= 2
        ? 'Route line needs verified HTTPS geometry metadata.'
        : 'Publish a verified route line with at least 2 points.';

  const confirmedStops = routeStops.filter(stop => Boolean(confirmedPassengerUse(stop, now)));
  const hasBoard = confirmedStops.some(stop => permitsPassengerUse(stop, 'board', now));
  const hasAlight = confirmedStops.some(stop => permitsPassengerUse(stop, 'alight', now));
  const stopEvidenceReady = confirmedStops.length >= 2 && hasBoard && hasAlight;
  const stopEvidenceDetail = !route
    ? 'No route direction selected.'
    : stopEvidenceReady
      ? `${confirmedStops.length} verified curb stops (boarding and alighting confirmed).`
      : confirmedStops.length === 0
        ? 'Add at least 2 verified stops with curb coordinates and passenger permissions.'
        : `Need at least 2 confirmed stops with both boarding and alighting (${confirmedStops.length} confirmed).`;

  const matrix = route ? fareMatrices.find(m => validFareMatrix(m, route.id, effectiveDateKey, now)) : undefined;
  const firstBoard = confirmedStops.find(stop => permitsPassengerUse(stop, 'board', now));
  const lastAlight = [...confirmedStops].reverse().find(stop => permitsPassengerUse(stop, 'alight', now));
  const spanMeters =
    route && firstBoard && lastAlight && firstBoard.sequence_order < lastAlight.sequence_order
      ? verifiedRideDistance(firstBoard.id, lastAlight.id, route.id, segments, routeStops, now)
      : null;

  const fareDataReady = Boolean(matrix && spanMeters !== null);
  const fareDataDetail = !route
    ? 'No route direction selected.'
    : !matrix
      ? 'Missing active sourced fare matrix for this route.'
      : spanMeters === null
        ? 'Fare matrix loaded; add sourced stop-to-stop road segment distances.'
        : `Fare matrix (${matrix.effective_from}) and ${(spanMeters / 1000).toFixed(2)} km sourced segments ready.`;

  const items: RouteReadinessItem[] = [
    { key: 'direction', label: 'Direction in service', ready: directionReady, detail: directionDetail },
    { key: 'routeLine', label: 'Verified route line', ready: routeLineReady, detail: routeLineDetail },
    { key: 'stopEvidence', label: 'Stop & curb evidence', ready: stopEvidenceReady, detail: stopEvidenceDetail },
    { key: 'fareData', label: 'Sourced fare & distances', ready: fareDataReady, detail: fareDataDetail },
  ];

  const passedCount = items.filter(item => item.ready).length;
  return {
    ready: passedCount === 4,
    passedCount,
    totalCount: 4,
    items,
  };
}
