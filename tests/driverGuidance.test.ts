import assert from 'node:assert/strict';
import test from 'node:test';
import { computeHeadwayPacing, computeNextStop } from '../src/services/driverGuidance.ts';
import type { RouteData, TerminalData, VehicleData } from '../src/services/offlineTransitService.ts';

const route: RouteData = {
  id: 'route-1',
  name: 'Route 1: MRT Buendia -> Mandaluyong City Hall',
  description: '',
  color_code: '#C41E3A',
  operating_hours: '',
  base_fare: 15,
  per_km_rate: 2.2,
  coordinates: [
    { latitude: 14.554, longitude: 121.034 },
    { latitude: 14.564, longitude: 121.034 },
    { latitude: 14.574, longitude: 121.034 },
  ],
};

const stops: TerminalData[] = [
  { id: 's1', route_id: 'route-1', name: 'Buendia', latitude: 14.554, longitude: 121.034, sequence_order: 1 },
  { id: 's2', route_id: 'route-1', name: 'Jupiter', latitude: 14.564, longitude: 121.034, sequence_order: 2 },
  { id: 's3', route_id: 'route-1', name: 'City Hall', latitude: 14.574, longitude: 121.034, sequence_order: 3 },
];

test('computeNextStop identifies next downstream stop and remaining count along the route', () => {
  const guidance = computeNextStop(route, stops, { latitude: 14.5632, longitude: 121.034 });
  assert.ok(guidance);
  assert.equal(guidance.nextStop.id, 's2');
  assert.equal(guidance.remainingStops, 2);
  assert.equal(guidance.approaching, true);
  assert.ok(guidance.distanceMeters > 25 && guidance.distanceMeters <= 150);
});

test('computeHeadwayPacing detects bunching, on-pace, and solo lead unit', () => {
  const now = Date.UTC(2026, 11, 1, 9, 0, 0);
  const ownFix = { latitude: 14.555, longitude: 121.034, speed: 15 };

  // Solo when no peers ahead
  assert.equal(computeHeadwayPacing(route, 'v1', ownFix, [], now).status, 'solo');

  // Bunching when peer is ~330m ahead (~1 min at 15 kph)
  const closePeer: VehicleData = {
    id: 'v2',
    vehicle_id: 'v2',
    route_id: 'route-1',
    plate_number: 'ABC-222',
    body_number: 'EJ-02',
    latitude: 14.558,
    longitude: 121.034,
    speed: 15,
    heading: 0,
    passenger_count: 5,
    max_capacity: 22,
    is_full: false,
    status: 'Maluwag',
    recorded_at: new Date(now - 5000).toISOString(),
  };
  const bunching = computeHeadwayPacing(route, 'v1', ownFix, [closePeer], now);
  assert.equal(bunching.status, 'bunching');
  assert.equal(bunching.aheadUnit, 'EJ-02');

  // On pace when peer is ~1.7km ahead (~7 min at 15 kph)
  const spacedPeer: VehicleData = {
    ...closePeer,
    latitude: 14.57,
  };
  const onPace = computeHeadwayPacing(route, 'v1', ownFix, [spacedPeer], now);
  assert.equal(onPace.status, 'on_pace');
});
