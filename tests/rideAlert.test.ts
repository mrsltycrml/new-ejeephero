import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyOccupancy,
  evaluateRideAlert,
  findNextApproachingUnit,
  type RideAlertRoute,
  type RideAlertTarget,
  type RideAlertVehicle,
} from '../src/services/rideAlert.ts';

const NOW = Date.parse('2026-12-06T08:00:00.000Z');
const FRESH = new Date(NOW - 4000).toISOString();
const STALE = new Date(NOW - 60_000).toISOString();

// Straight north-bound verified line (~2.22 km long along longitude 121.0).
const verifiedRoute: RideAlertRoute = {
  id: 'route-1',
  coordinates: [
    { latitude: 14.55, longitude: 121.0 },
    { latitude: 14.57, longitude: 121.0 },
  ],
  geometry_verified_at: '2026-11-01T00:00:00.000Z',
  geometry_source_url: 'https://operator.example/route-1',
};

const targetStop: RideAlertTarget = {
  id: 'stop-north',
  name: 'Jupiter / Makati Ave',
  routeId: 'route-1',
  latitude: 14.568,
  longitude: 121.0,
};

function makeUnit(overrides: Partial<RideAlertVehicle> = {}): RideAlertVehicle {
  return {
    vehicle_id: 'veh-1',
    route_id: 'route-1',
    body_number: 'EJ-104',
    plate_number: 'NAA-1234',
    latitude: 14.56, // ~889 m south of stop-north
    longitude: 121.0,
    recorded_at: FRESH,
    accuracy: 8,
    speed: 20, // ~5.56 m/s -> ~156s -> 3 min
    heading: 0, // north
    passenger_count: 6,
    max_capacity: 22,
    status: null,
    ...overrides,
  };
}

test('classifyOccupancy mirrors real Maluwag / Sakto / Puno seat thresholds without inventing missing data', () => {
  assert.equal(classifyOccupancy(0, 22), 'Maluwag');
  assert.equal(classifyOccupancy(10, 22), 'Maluwag');
  assert.equal(classifyOccupancy(16, 22), 'Sakto'); // 16/22 = 72.7%
  assert.equal(classifyOccupancy(22, 22), 'Puno');
  assert.equal(classifyOccupancy(25, 22), 'Puno');
  assert.equal(classifyOccupancy(null, 22), null);
  assert.equal(classifyOccupancy(5, null), null);
  assert.equal(classifyOccupancy(null, null, 'Sakto'), 'Sakto');
});

test('evaluateRideAlert reports no_live_units honestly when fleet is empty, stale, sampled, or on another route', () => {
  const res = evaluateRideAlert({
    route: verifiedRoute,
    stop: targetStop,
    vehicles: [
      makeUnit({ vehicle_id: 'stale', recorded_at: STALE }),
      makeUnit({ vehicle_id: 'sample', is_sample: true }),
      makeUnit({ vehicle_id: 'other', route_id: 'route-2' }),
    ],
    thresholdMinutes: 3,
    alertedVehicleIds: new Set(),
    now: NOW,
  });
  assert.equal(res.status, 'no_live_units');
  assert.equal(res.liveCount, 0);
  assert.equal(res.nextUnit, null);
  assert.equal(res.triggeredUnit, null);
});

test('evaluateRideAlert triggers once when approaching unit hits 3-min or 5-min threshold with body number and seat status', () => {
  // ~889m at 20 km/h minus 4s elapsed (~22m) => ~867m / 5.56 m/s = ~156s => 3 min
  const unit = makeUnit({ body_number: 'EJ-208', passenger_count: 16, max_capacity: 22 });
  const triggered = evaluateRideAlert({
    route: verifiedRoute,
    stop: targetStop,
    vehicles: [unit],
    thresholdMinutes: 3,
    alertedVehicleIds: new Set(),
    now: NOW,
  });
  assert.equal(triggered.status, 'triggered');
  assert.equal(triggered.triggeredUnit?.unitLabel, 'EJ-208');
  assert.equal(triggered.triggeredUnit?.etaMinutes, 3);
  assert.equal(triggered.triggeredUnit?.occupancy, 'Sakto');

  // Deduplicated once the same vehicle_id has already triggered
  const repeated = evaluateRideAlert({
    route: verifiedRoute,
    stop: targetStop,
    vehicles: [unit],
    thresholdMinutes: 3,
    alertedVehicleIds: new Set([unit.vehicle_id]),
    now: NOW,
  });
  assert.equal(repeated.status, 'alerted');
  assert.equal(repeated.triggeredUnit, null);
  assert.equal(repeated.nextUnit?.unitLabel, 'EJ-208');
});

test('evaluateRideAlert distinguishes watching (> threshold) from triggered (<= threshold) and picks soonest unit', () => {
  // Farther unit (~1.67 km south -> ~5 min at 20 km/h) vs closer unit (~1.33 km south -> ~4 min at 20 km/h)
  const farUnit = makeUnit({ vehicle_id: 'far', body_number: 'EJ-01', latitude: 14.553, speed: 20, passenger_count: 22, max_capacity: 22 });
  const midUnit = makeUnit({ vehicle_id: 'mid', body_number: 'EJ-02', latitude: 14.556, speed: 20, passenger_count: 4, max_capacity: 22 });

  const watching3 = evaluateRideAlert({
    route: verifiedRoute,
    stop: targetStop,
    vehicles: [farUnit, midUnit],
    thresholdMinutes: 3,
    alertedVehicleIds: new Set(),
    now: NOW,
  });
  assert.equal(watching3.status, 'watching');
  assert.equal(watching3.nextUnit?.vehicleId, 'mid');
  assert.equal(watching3.nextUnit?.unitLabel, 'EJ-02');
  assert.equal(watching3.nextUnit?.occupancy, 'Maluwag');
  assert.equal(watching3.nextUnit?.etaMinutes, 4);

  const triggered5 = evaluateRideAlert({
    route: verifiedRoute,
    stop: targetStop,
    vehicles: [farUnit, midUnit],
    thresholdMinutes: 5,
    alertedVehicleIds: new Set(),
    now: NOW,
  });
  assert.equal(triggered5.status, 'triggered');
  assert.equal(triggered5.triggeredUnit?.vehicleId, 'mid');
});

test('evaluateRideAlert returns waiting_eta (never fabricated minutes) when live unit lacks verified geometry or moves away', () => {
  const movingAway = makeUnit({ heading: 180 });
  const resAway = evaluateRideAlert({
    route: verifiedRoute,
    stop: targetStop,
    vehicles: [movingAway],
    thresholdMinutes: 5,
    alertedVehicleIds: new Set(),
    now: NOW,
  });
  assert.equal(resAway.status, 'waiting_eta');
  assert.equal(resAway.liveCount, 1);

  const unverifiedRoute: RideAlertRoute = { ...verifiedRoute, geometry_verified_at: null };
  assert.equal(findNextApproachingUnit(unverifiedRoute, targetStop, [makeUnit()], NOW), null);
});
