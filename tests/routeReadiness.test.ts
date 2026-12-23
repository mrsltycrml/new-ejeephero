import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRouteReadiness } from '../src/services/routeReadiness.ts';
import type { RouteData, TerminalData } from '../src/services/offlineTransitService.ts';
import type { FareMatrix, RoadSegment } from '../src/services/passengerFare.ts';

const now = Date.UTC(2026, 11, 1, 12, 0, 0);
const pastIso = new Date(now - 86_400_000).toISOString();
const sourceUrl = 'https://operator.example/route1';

const baseRoute: RouteData = {
  id: 'route-1',
  name: 'Route 1: MRT Buendia -> Mandaluyong City Hall',
  description: 'Verified corridor',
  color_code: '#C41E3A',
  operating_hours: '05:00-22:00',
  base_fare: 15,
  per_km_rate: 2.2,
  is_coming_soon: false,
  is_archived: false,
  geometry_verified_at: pastIso,
  geometry_source_url: sourceUrl,
  coordinates: [
    { latitude: 14.554, longitude: 121.034 },
    { latitude: 14.579, longitude: 121.035 },
  ],
};

const baseStops: TerminalData[] = [
  {
    id: 'stop-1',
    route_id: 'route-1',
    name: 'MRT Buendia',
    latitude: 14.554,
    longitude: 121.034,
    sequence_order: 1,
    location_verified_at: pastIso,
    location_source_url: sourceUrl,
    passenger_use: 'board',
    passenger_use_verified_at: pastIso,
    passenger_use_source_url: sourceUrl,
  },
  {
    id: 'stop-2',
    route_id: 'route-1',
    name: 'Mandaluyong City Hall',
    latitude: 14.579,
    longitude: 121.035,
    sequence_order: 2,
    location_verified_at: pastIso,
    location_source_url: sourceUrl,
    passenger_use: 'alight',
    passenger_use_verified_at: pastIso,
    passenger_use_source_url: sourceUrl,
  },
];

const baseMatrices: FareMatrix[] = [
  {
    route_id: 'route-1',
    currency: 'PHP',
    source_url: sourceUrl,
    verified_at: pastIso,
    effective_from: '2026-11-01',
    effective_to: null,
    brackets: [
      { up_to_km: 4, regular: 15, discounted: 12 },
      { up_to_km: 8, regular: 19, discounted: 15.2 },
    ],
  },
];

const baseSegments: RoadSegment[] = [
  {
    route_id: 'route-1',
    from_stop_id: 'stop-1',
    to_stop_id: 'stop-2',
    distance_meters: 5200,
    source_url: sourceUrl,
    verified_at: pastIso,
  },
];

test('evaluateRouteReadiness passes 4/4 when direction, line, stops, and fares are verified', () => {
  const report = evaluateRouteReadiness(baseRoute, baseStops, baseMatrices, baseSegments, '2026-12-01', now);
  assert.equal(report.ready, true);
  assert.equal(report.passedCount, 4);
  assert.equal(report.items.every(item => item.ready), true);
});

test('evaluateRouteReadiness flags coming-soon route, unverified line, unconfirmed stops, and missing fares', () => {
  const comingSoonRoute: RouteData = {
    ...baseRoute,
    is_coming_soon: true,
    geometry_source_url: null,
    geometry_verified_at: null,
    coordinates: [],
  };
  const unconfirmedStops: TerminalData[] = baseStops.map(s => ({
    ...s,
    passenger_use: null,
    passenger_use_verified_at: null,
  }));

  const report = evaluateRouteReadiness(comingSoonRoute, unconfirmedStops, [], [], '2026-12-01', now);
  assert.equal(report.ready, false);
  assert.equal(report.passedCount, 0);
  assert.deepEqual(
    report.items.map(item => [item.key, item.ready]),
    [
      ['direction', false],
      ['routeLine', false],
      ['stopEvidence', false],
      ['fareData', false],
    ],
  );
});

test('evaluateRouteReadiness fails fareData check when matrix exists without stop-to-stop road segments', () => {
  const report = evaluateRouteReadiness(baseRoute, baseStops, baseMatrices, [], '2026-12-01', now);
  assert.equal(report.ready, false);
  assert.equal(report.passedCount, 3);
  assert.equal(report.items.find(i => i.key === 'fareData')?.ready, false);
});
