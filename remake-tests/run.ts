import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCellularSmsUri,
  calculateLtfrbFare,
  computeDriverScorecards,
  computeVehicleEtaMinutes,
  detectCoMovingVehicle,
  distanceToPolylineMeters,
  escapeCsvCell,
  evaluateCommuterGeofence,
  findWalkAndSaveTip,
  haversineMeters,
  MAKATI_HOTLINES,
  normalizePhPhone,
  OPERATOR_SPEED_CAP_KPH,
  routeDistanceBetweenPointsKm,
  SEPT_2026_FALLBACK_BRACKETS,
  SPEED_WARN_KPH,
} from '../app/core/transitMath.ts';
import {
  appendVehicleTrail,
  buildAccuracyCircleGeoJson,
  buildSpeedColoredTrailGeoJson,
  buildSpeedSparklinePoints,
  classifySignalFreshness,
  classifySpeedState,
  computeBearingDegrees,
  describeCorridorLocation,
  formatLiveAge,
  headingToCompass,
  normalizeDisplayStopNumber,
  speedGaugePercent,
  speedStateColor,
  toNullableFiniteNumber,
} from '../app/core/liveTracking.ts';
import {
  buildShareableTripMessage,
  evaluateArrivalWatch,
  getUnitDeepLink,
  parseUnitQueryParam,
} from '../app/core/arrivalAlerts.ts';
import {
  buildMakatiWeatherSnapshot,
  classifyWeatherAdvisory,
} from '../app/core/weatherAdvisory.ts';
import {
  clearTelemetryQueue,
  dropTelemetryItems,
  enqueueTelemetryItem,
  getTelemetryQueueSize,
  MAX_BACKFILL_TELEMETRY_AGE_MS,
  MAX_RLS_TELEMETRY_AGE_MS,
  MAX_TELEMETRY_QUEUE_ITEMS,
  partitionQueuedTelemetryItems,
  peekTelemetryItems,
  pruneTelemetryQueue,
  removeTelemetryItemsById,
  type StorageLike,
} from '../app/driver/telemetryQueue.ts';
import {
  buildLocalHeroBotReply,
  extractRouteCoords,
  getOldLtfrbRate,
  inferHeroBotActions,
  ROUTE1_OPERATING_HOURS,
} from '../app/commuter/commuterHelpers.ts';
import {
  PH_CASH_BILLS,
  clampPassengerCount,
  computeFareCheckout,
} from '../app/commuter/fareCheckout.ts';
import {
  buildGoogleMapsWalkUrl,
  estimateWalkMinutes,
  formatWalkEta,
  isWithinMakatiServiceBbox,
  parseWalkingRouteCoords,
} from '../app/core/walkingDirections.ts';
import {
  ROUTE1_OUTBOUND_ID,
  createGeofenceCircleFeature,
  resolveRouteStrokeColor,
  shortRouteLabel,
} from '../app/core/routeVisuals.ts';
import {
  DEFAULT_CATALOG_SOURCE_URL,
  buildRoutePayload,
  buildStopPayload,
  buildStopReorderPayload,
  computePolylineLengthKm,
  parseRouteLineInput,
  serializeRouteLineCoords,
} from '../app/supervisor/routeCatalogService.ts';
import type { RouteRecord } from '../app/core/types.ts';
import { projectMomentum, rubberband } from '../app/core/appleMotion.ts';
import { detectInstallPlatform } from '../app/core/pwaPlatform.ts';
import { buildDemoFleetVehicles, isDemoVehicleId } from '../app/core/demoFleet.ts';
import {
  computeCommuterMapPadding,
  computeSupervisorMapPadding,
  LIFE360_FOLLOW_DURATION_MS,
  life360CubicEaseOut,
} from '../app/core/mapViewport.ts';
import type {
  GeoPoint,
  GpsFix,
  LiveVehicle,
  SpeedEventRecord,
  StopRecord,
  TrailPoint,
  TripViolationRecord,
  UserProfile,
} from '../app/core/types.ts';

test('constants & Sept 28, 2026 LTFRB fallback brackets match official matrix', () => {
  assert.equal(OPERATOR_SPEED_CAP_KPH, 20);
  assert.equal(SPEED_WARN_KPH, 18);
  assert.equal(SEPT_2026_FALLBACK_BRACKETS.length, 50);

  // Verify 1-4 km base & 5 km rates (New vs Old)
  const km4 = SEPT_2026_FALLBACK_BRACKETS[3];
  assert.equal(km4.up_to_km, 4);
  assert.equal(km4.regular, 17);
  assert.equal(km4.discounted, 13.5);
  assert.equal(km4.old_regular, 15);
  assert.equal(km4.old_discounted, 12);

  const km5 = SEPT_2026_FALLBACK_BRACKETS[4];
  assert.equal(km5.up_to_km, 5);
  assert.equal(km5.regular, 19.5);
  assert.equal(km5.discounted, 15.5);
  assert.equal(km5.old_regular, 17.25);
  assert.equal(km5.old_discounted, 13.75);

  const km50 = SEPT_2026_FALLBACK_BRACKETS[49];
  assert.equal(km50.up_to_km, 50);
  assert.equal(km50.regular, 127.5);
  assert.equal(km50.discounted, 102);

  // Hotlines check
  const hotlineNumbers = MAKATI_HOTLINES.map((h) => h.number);
  assert.ok(hotlineNumbers.includes('(02) 8870-1923'));
  assert.ok(hotlineNumbers.includes('911'));
  assert.ok(hotlineNumbers.includes('(02) 8899-9014'));
  assert.ok(hotlineNumbers.includes('(02) 8882-6316'));
});

test('LTFRB fare calculator quotes exact 5.0 km Regular (19.50) and Discounted (15.50)', () => {
  const reg5 = calculateLtfrbFare(5.0, 'regular');
  assert.equal(reg5.payable, 19.5);
  assert.equal(reg5.regular, 19.5);
  assert.equal(reg5.discountSaved, 0);
  assert.equal(reg5.bracketKm, 5);
  assert.equal(reg5.effectiveFrom, '2026-09-28');

  for (const cat of ['student', 'senior', 'pwd'] as const) {
    const disc5 = calculateLtfrbFare(5.0, cat);
    assert.equal(disc5.payable, 15.5);
    assert.equal(disc5.regular, 19.5);
    assert.equal(disc5.discountSaved, 4);
    assert.equal(disc5.bracketKm, 5);
    assert.equal(disc5.category, cat);
  }

  // Exact 4.00 km stays in base bracket (17.00 / 13.50)
  const reg4 = calculateLtfrbFare(4.0, 'regular');
  assert.equal(reg4.payable, 17);
  assert.equal(reg4.bracketKm, 4);

  const stu4 = calculateLtfrbFare(3.2, 'student');
  assert.equal(stu4.payable, 13.5);
  assert.equal(stu4.discountSaved, 3.5);
});

test('Walk-and-Save optimizer recommends walking <= 600 m to drop an LTFRB km bracket', () => {
  // Straight north-south corridor (~111.13 m per 0.001 deg latitude)
  // Stop A at 0.00 km, Stop B at 0.35 km (~350 m walk), Stop C at 4.25 km (~4.25 km from A, ~3.90 km from B)
  const stopA: StopRecord = {
    id: 'stop-a',
    route_id: 'r1',
    name: 'MRT Buendia / Zodiac St',
    latitude: 14.550,
    longitude: 121.030,
    sequence_order: 1,
    geofence_radius_meters: 50,
    passenger_use: 'both',
  };
  const stopB: StopRecord = {
    id: 'stop-b',
    route_id: 'r1',
    name: 'Jupiter St / Makati Ave',
    latitude: 14.55315, // ~350 m north of A
    longitude: 121.030,
    sequence_order: 2,
    geofence_radius_meters: 50,
    passenger_use: 'both',
  };
  const stopC: StopRecord = {
    id: 'stop-c',
    route_id: 'r1',
    name: 'Maysilo Circle / Mandaluyong City Hall',
    latitude: 14.58825, // ~4.25 km north of A, ~3.90 km north of B
    longitude: 121.030,
    sequence_order: 3,
    geofence_radius_meters: 60,
    passenger_use: 'both',
  };

  const polyline: GeoPoint[] = [
    { latitude: stopA.latitude, longitude: stopA.longitude },
    { latitude: stopB.latitude, longitude: stopB.longitude },
    { latitude: stopC.latitude, longitude: stopC.longitude },
  ];

  const baseDist = routeDistanceBetweenPointsKm(stopA, stopC, polyline);
  assert.ok(baseDist > 4.0 && baseDist < 4.5, `Expected ~4.25 km, got ${baseDist}`);

  const tipReg = findWalkAndSaveTip(stopA, stopC, [stopA, stopB, stopC], polyline, 'regular');
  assert.ok(tipReg, 'Expected a Walk & Save tip for Regular passenger');
  assert.equal(tipReg.kind, 'walk_origin');
  assert.equal(tipReg.alternateStop.id, 'stop-b');
  assert.ok(tipReg.walkMeters >= 300 && tipReg.walkMeters <= 400);
  assert.equal(tipReg.newPayable, 17);
  assert.equal(tipReg.pesoSaved, 2.5);

  const tipStudent = findWalkAndSaveTip(stopA, stopC, [stopA, stopB, stopC], polyline, 'student');
  assert.ok(tipStudent, 'Expected a Walk & Save tip for Student passenger');
  assert.equal(tipStudent.newPayable, 13.5);
  assert.equal(tipStudent.pesoSaved, 2);

  // If maxWalkMeters is tighter than the walk distance, no tip is returned
  const noTipTightWalk = findWalkAndSaveTip(
    stopA,
    stopC,
    [stopA, stopB, stopC],
    polyline,
    'regular',
    null,
    200,
  );
  assert.equal(noTipTightWalk, null);

  // Already within base 1-4 km bracket yields no Walk & Save tip
  const noTipBase = findWalkAndSaveTip(stopB, stopC, [stopA, stopB, stopC], polyline, 'regular');
  assert.equal(noTipBase, null);
});

test('unauthorized loading-zone corridor geofencing checks corridor, stops, speed, and dwell', () => {
  const polyline: GeoPoint[] = [
    { latitude: 14.5557, longitude: 121.0353 },
    { latitude: 14.5604, longitude: 121.0309 },
    { latitude: 14.5629, longitude: 121.0223 },
  ];

  const stops: StopRecord[] = [
    {
      id: 's1',
      route_id: 'r1',
      name: 'MRT Buendia / Zodiac St',
      latitude: 14.5557,
      longitude: 121.0353,
      sequence_order: 1,
      geofence_radius_meters: 60,
      passenger_use: 'both',
    },
    {
      id: 's2',
      route_id: 'r1',
      name: 'Jupiter St / Nicanor Garcia',
      latitude: 14.5629,
      longitude: 121.0223,
      sequence_order: 2,
      geofence_radius_meters: 50,
      passenger_use: 'both',
    },
  ];

  // Standing mid-block on the corridor (~0-10 m off line, > 500 m from stops), slow, dwell >= 8s
  const illegalFix: GpsFix = {
    latitude: 14.5604,
    longitude: 121.0309,
    accuracy: 8,
    speedKph: 1.2,
    heading: null,
    timestamp: Date.now(),
  };

  const alertTriggered = evaluateCommuterGeofence(illegalFix, polyline, stops, 9000);
  assert.equal(alertTriggered.inUnauthorizedCorridor, true);
  assert.ok(alertTriggered.distanceToCorridorMeters <= 65);
  assert.equal(alertTriggered.nearestLegalStop?.id, 's1');
  assert.ok(alertTriggered.walkToLegalStopMeters > 100);

  // Dwell < 8000 ms must NOT trigger yet
  const alertEarlyDwell = evaluateCommuterGeofence(illegalFix, polyline, stops, 4000);
  assert.equal(alertEarlyDwell.inUnauthorizedCorridor, false);

  // Moving along corridor (>= 6 km/h) must NOT trigger
  const alertMoving = evaluateCommuterGeofence(
    { ...illegalFix, speedKph: 12 },
    polyline,
    stops,
    12000,
  );
  assert.equal(alertMoving.inUnauthorizedCorridor, false);

  // Standing inside designated legal stop radius must NOT trigger
  const legalStopFix: GpsFix = {
    latitude: 14.55575,
    longitude: 121.03532,
    accuracy: 6,
    speedKph: 0,
    heading: null,
    timestamp: Date.now(),
  };
  const alertLegal = evaluateCommuterGeofence(legalStopFix, polyline, stops, 15000);
  assert.equal(alertLegal.inUnauthorizedCorridor, false);

  // Standing > 65 m away from corridor must NOT trigger
  const farFix: GpsFix = {
    latitude: 14.5620,
    longitude: 121.0335,
    accuracy: 10,
    speedKph: 0,
    heading: null,
    timestamp: Date.now(),
  };
  assert.ok(distanceToPolylineMeters(farFix, polyline) > 65);
  const alertFar = evaluateCommuterGeofence(farFix, polyline, stops, 15000);
  assert.equal(alertFar.inUnauthorizedCorridor, false);
});

test('co-moving active ride detection links commuter to nearby moving or persistent vehicle', () => {
  const now = Date.now();
  const vehicle: LiveVehicle = {
    id: 'veh-04',
    route_id: 'r1',
    body_number: 'EJEEP-04',
    plate_number: 'NBO-4821',
    passenger_count: 10,
    max_capacity: 22,
    latitude: 14.5604,
    longitude: 121.0309,
    speed: 14,
    heading: 310,
    accuracy: 8,
    recorded_at: new Date(now).toISOString(),
  };

  // Within ~15 m and moving >= 6 km/h -> instant co-moving match
  const ridingFix: GpsFix = {
    latitude: 14.56048,
    longitude: 121.03095,
    accuracy: 8,
    speedKph: 13.5,
    heading: 310,
    timestamp: now,
  };
  assert.ok(haversineMeters(ridingFix, vehicle) <= 45);
  const matchedMoving = detectCoMovingVehicle(ridingFix, [vehicle]);
  assert.equal(matchedMoving?.id, 'veh-04');

  // Stationary vehicle + stationary commuter requires 2 fixes / prior match
  const stoppedVehicle: LiveVehicle = { ...vehicle, speed: 0 };
  const stoppedFix: GpsFix = { ...ridingFix, speedKph: 0 };
  assert.equal(detectCoMovingVehicle(stoppedFix, [stoppedVehicle]), null);
  const matchedTwoFixes = detectCoMovingVehicle(stoppedFix, [stoppedVehicle], 'veh-04');
  assert.equal(matchedTwoFixes?.id, 'veh-04');

  // Alternate overload (fix, prevFix, vehicles): stationary standing must NOT auto-link; moving >=10m together matches.
  const prevStopFix: GpsFix = { ...stoppedFix, timestamp: now - 3500 };
  assert.equal(detectCoMovingVehicle(stoppedFix, prevStopFix, [stoppedVehicle]), null);
  const prevMovingFix: GpsFix = { ...ridingFix, latitude: 14.56025, longitude: 121.03095, timestamp: now - 3500 };
  assert.equal(detectCoMovingVehicle(ridingFix, prevMovingFix, [stoppedVehicle])?.id, 'veh-04');

  // Too far (> 45 m) -> null
  const farFix: GpsFix = { ...ridingFix, latitude: 14.5620, longitude: 121.0309 };
  assert.equal(detectCoMovingVehicle(farFix, [vehicle]), null);
});

test('PH phone normalization and iOS/Android cellular SMS URI formatting', () => {
  assert.equal(normalizePhPhone('0917-123-4567'), '+639171234567');
  assert.equal(normalizePhPhone('639171234567'), '+639171234567');
  assert.equal(normalizePhPhone('+63 917 123 4567'), '+639171234567');
  assert.equal(normalizePhPhone('9171234567'), '+639171234567');

  const msg = 'SOS! EjeepHero ride EJEEP-04 (NBO-4821) https://maps.google.com/?q=14.5604,121.0309';
  const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15';
  const androidUa = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36';

  const iosMulti = buildCellularSmsUri(['09171234567', '0918-987-6543'], msg, iosUa);
  assert.equal(
    iosMulti,
    `sms:/open?addresses=+639171234567,+639189876543&body=${encodeURIComponent(msg)}`,
  );

  const iosSingle = buildCellularSmsUri(['09171234567'], msg, iosUa);
  assert.equal(iosSingle, `sms:+639171234567&body=${encodeURIComponent(msg)}`);

  const androidMulti = buildCellularSmsUri(['09171234567', '+639189876543'], msg, androidUa);
  assert.equal(
    androidMulti,
    `sms:+639171234567,+639189876543?body=${encodeURIComponent(msg)}`,
  );
});

test('driver safety scorecard math deducts overspeed events and confirmed trip-cuts (-15 pts)', () => {
  const nowIso = new Date().toISOString();
  const oldIso = new Date(Date.now() - 45 * 86_400_000).toISOString();

  const drivers: UserProfile[] = [
    { id: 'd1', email: 'juan@esakay.ph', role: 'driver', status: 'approved', is_admin: false, full_name: 'Juan Cruz' },
    { id: 'd2', email: 'maria@esakay.ph', role: 'driver', status: 'approved', is_admin: false, full_name: 'Maria Santos' },
  ];

  const speedEvents: SpeedEventRecord[] = [
    { id: 'se1', driver_id: 'd1', speed_kph: 26, limit_kph: 20, score_deduction: 5, created_at: nowIso },
    { id: 'se2', driver_id: 'd1', speed_kph: 29, limit_kph: 20, score_deduction: 5, created_at: nowIso },
    { id: 'se3', driver_id: 'd2', speed_kph: 25, limit_kph: 20, score_deduction: 5, created_at: oldIso },
  ];

  const tripViolations: TripViolationRecord[] = [
    {
      id: 'tv1',
      driver_id: 'd1',
      reason: 'Ended shift before final stop.',
      missed_stops: ['Maysilo Circle'],
      status: 'confirmed',
      created_at: nowIso,
    },
    {
      id: 'tv2',
      driver_id: 'd1',
      reason: 'Sparse GPS signal.',
      missed_stops: ['Estrella Bridge'],
      status: 'pending_review',
      created_at: nowIso,
    },
    {
      id: 'tv3',
      driver_id: 'd2',
      reason: 'Dismissed false alarm.',
      missed_stops: ['Jupiter St'],
      status: 'dismissed',
      created_at: nowIso,
    },
  ];

  // Last 30 days: d2's 45-day-old speed event excluded -> d2 = 100; d1 = 100 - 10 - 15 = 75
  const cards30d = computeDriverScorecards(drivers, speedEvents, tripViolations, '30d');
  assert.equal(cards30d.length, 2);
  assert.equal(cards30d[0].driverId, 'd2');
  assert.equal(cards30d[0].score, 100);
  assert.equal(cards30d[1].driverId, 'd1');
  assert.equal(cards30d[1].score, 75);
  assert.equal(cards30d[1].speedEventCount, 2);
  assert.equal(cards30d[1].speedDeductions, 10);
  assert.equal(cards30d[1].confirmedTripCuts, 1);
  assert.equal(cards30d[1].pendingTripCuts, 1);
  assert.equal(cards30d[1].tripCutDeductions, 15);
  assert.equal(cards30d[1].totalDeductions, 25);

  // All time includes d2's 45-day-old speed event -> d2 = 95
  const cardsAll = computeDriverScorecards(drivers, speedEvents, tripViolations, 'all');
  const d2All = cardsAll.find((c) => c.driverId === 'd2');
  assert.equal(d2All?.score, 95);
});

test('vehicle ETA computes minutes along polyline and rejects vehicles past the stop', () => {
  const polyline: GeoPoint[] = [
    { latitude: 14.550, longitude: 121.030 },
    { latitude: 14.560, longitude: 121.030 }, // ~1.11 km north
    { latitude: 14.570, longitude: 121.030 }, // ~2.22 km north
  ];

  const approachingEta = computeVehicleEtaMinutes(
    { latitude: 14.550, longitude: 121.030, speed: 15 },
    { latitude: 14.560, longitude: 121.030 },
    polyline,
  );
  // 1.111 km at 15 km/h = ~4.44 min -> 4 min
  assert.equal(approachingEta, 4);

  const arrivedEta = computeVehicleEtaMinutes(
    { latitude: 14.560, longitude: 121.030, speed: 10 },
    { latitude: 14.5601, longitude: 121.030 },
    polyline,
  );
  assert.equal(arrivedEta, 0);

  const passedEta = computeVehicleEtaMinutes(
    { latitude: 14.570, longitude: 121.030, speed: 15 },
    { latitude: 14.550, longitude: 121.030 },
    polyline,
  );
  assert.equal(passedEta, null);
});

test('Life360 speed classification, gauge %, bearing, compass, and signal freshness', () => {
  assert.equal(classifySpeedState(0), 'stopped');
  assert.equal(classifySpeedState(1.2), 'stopped');
  assert.equal(classifySpeedState(1.5), 'cruising');
  assert.equal(classifySpeedState(15), 'cruising');
  assert.equal(classifySpeedState(18), 'caution');
  assert.equal(classifySpeedState(20), 'caution');
  assert.equal(classifySpeedState(20.1), 'overspeed');
  assert.equal(classifySpeedState(null), 'stopped');

  assert.equal(speedGaugePercent(0, 28), 0);
  assert.equal(speedGaugePercent(14, 28), 50);
  assert.equal(speedGaugePercent(40, 28), 100);
  assert.equal(speedGaugePercent(null, 28), 0);

  assert.equal(speedStateColor('stopped'), '#475569');
  assert.equal(speedStateColor('cruising'), '#059669');
  assert.equal(speedStateColor('caution'), '#D97706');
  assert.equal(speedStateColor('overspeed'), '#DC2626');

  // Due north bearing (~0 deg) and due east (~90 deg)
  const north = computeBearingDegrees(
    { latitude: 14.555, longitude: 121.03 },
    { latitude: 14.56, longitude: 121.03 },
  );
  assert.ok(north !== null && (north < 1 || north > 359), `Expected ~0 deg, got ${north}`);
  const east = computeBearingDegrees(
    { latitude: 14.555, longitude: 121.03 },
    { latitude: 14.555, longitude: 121.035 },
  );
  assert.ok(east !== null && east > 88 && east < 92, `Expected ~90 deg, got ${east}`);
  // Tiny stationary step returns null
  assert.equal(
    computeBearingDegrees(
      { latitude: 14.555, longitude: 121.03 },
      { latitude: 14.555005, longitude: 121.03 },
    ),
    null,
  );

  assert.equal(headingToCompass(0), 'N');
  assert.equal(headingToCompass(45), 'NE');
  assert.equal(headingToCompass(90), 'E');
  assert.equal(headingToCompass(180), 'S');
  assert.equal(headingToCompass(270), 'W');
  assert.equal(headingToCompass(359), 'N');
  assert.equal(headingToCompass(null), null);

  assert.equal(classifySignalFreshness(0), 'live');
  assert.equal(classifySignalFreshness(15), 'live');
  assert.equal(classifySignalFreshness(25), 'weak');
  assert.equal(classifySignalFreshness(60), 'stale');

  const now = 1_700_000_000_000;
  assert.equal(formatLiveAge(now - 2_000, now, 'en'), 'Live now');
  assert.equal(formatLiveAge(now - 2_000, now, 'fil'), 'Live ngayon');
  assert.equal(formatLiveAge(now - 18_000, now, 'en'), '18s ago');
  assert.equal(formatLiveAge(now - 125_000, now, 'en'), '2m ago');
  assert.equal(formatLiveAge(now - 7_200_000, now, 'fil'), '2h nakalipas');
});

test('Life360 1-based stop numbering and corridor location descriptions', () => {
  const zeroBasedStops: StopRecord[] = [
    {
      id: 'z0',
      route_id: 'r1',
      name: 'MRT BUENDIA HUB',
      latitude: 14.5545,
      longitude: 121.0308,
      sequence_order: 0,
      geofence_radius_meters: 45,
    },
    {
      id: 'z1',
      route_id: 'r1',
      name: 'SM CYBER TWO / JUPITER BAY',
      latitude: 14.5582,
      longitude: 121.0285,
      sequence_order: 1,
      geofence_radius_meters: 45,
    },
  ];
  assert.equal(normalizeDisplayStopNumber(zeroBasedStops[0], 0, zeroBasedStops), 1);
  assert.equal(normalizeDisplayStopNumber(zeroBasedStops[1], 1, zeroBasedStops), 2);

  const oneBasedStops: StopRecord[] = zeroBasedStops.map((s, i) => ({
    ...s,
    sequence_order: i + 1,
  }));
  assert.equal(normalizeDisplayStopNumber(oneBasedStops[0], 0, oneBasedStops), 1);
  assert.equal(normalizeDisplayStopNumber(oneBasedStops[1], 1, oneBasedStops), 2);

  const atStop = describeCorridorLocation(
    { latitude: 14.55455, longitude: 121.03082 },
    zeroBasedStops,
  );
  assert.equal(atStop.placeLabel, 'At MRT BUENDIA HUB');
  assert.ok(atStop.nearestMeters !== null && atStop.nearestMeters <= 45);
  assert.ok(atStop.streetSegment !== null);

  const nearStop = describeCorridorLocation(
    { latitude: 14.5565, longitude: 121.0308 },
    zeroBasedStops,
  );
  assert.ok(nearStop.placeLabel.startsWith('Near MRT BUENDIA HUB · '));
});

test('Life360 trail deduplication, teleport rejection, gap reset, and GeoJSON builders', () => {
  const baseMs = 1_700_000_000_000;
  const p1: TrailPoint = { latitude: 14.555, longitude: 121.03, speedKph: 14, heading: 0, accuracy: 8, timestamp: baseMs };
  const pTiny: TrailPoint = { ...p1, latitude: 14.555005, timestamp: baseMs + 2000 }; // < 3 m
  const pOld: TrailPoint = { ...p1, latitude: 14.556, timestamp: baseMs - 1000 };
  const pTeleport: TrailPoint = { ...p1, latitude: 14.6, timestamp: baseMs + 2000 }; // impossible jump
  const p2: TrailPoint = { latitude: 14.5555, longitude: 121.03, speedKph: 19, heading: 0, accuracy: 8, timestamp: baseMs + 10_000 };
  const p3: TrailPoint = { latitude: 14.556, longitude: 121.03, speedKph: 25, heading: 0, accuracy: 8, timestamp: baseMs + 20_000 };

  let trail = appendVehicleTrail([], p1);
  assert.equal(trail.length, 1);
  trail = appendVehicleTrail(trail, pTiny);
  assert.equal(trail.length, 1);
  trail = appendVehicleTrail(trail, pOld);
  assert.equal(trail.length, 1);
  trail = appendVehicleTrail(trail, pTeleport);
  assert.equal(trail.length, 1);
  trail = appendVehicleTrail(trail, p2);
  trail = appendVehicleTrail(trail, p3);
  assert.equal(trail.length, 3);

  const colored = buildSpeedColoredTrailGeoJson(trail);
  assert.equal(colored.type, 'FeatureCollection');
  assert.equal(colored.features.length, 2);
  assert.equal(colored.features[0].properties?.severity, 'caution');
  assert.equal(colored.features[1].properties?.severity, 'overspeed');

  // > 5 min gap resets trail cleanly
  const pAfterGap: TrailPoint = { ...p3, latitude: 14.557, timestamp: baseMs + 400_000 };
  trail = appendVehicleTrail(trail, pAfterGap);
  assert.equal(trail.length, 1);

  // Accuracy circle GeoJSON closes cleanly and clamps radius
  const circle = buildAccuracyCircleGeoJson({ latitude: 14.555, longitude: 121.03 }, 3, 24);
  assert.equal(circle.properties?.radiusMeters, 8);
  assert.equal(circle.geometry.coordinates[0].length, 25);
  assert.deepEqual(circle.geometry.coordinates[0][0], circle.geometry.coordinates[0][24]);

  const clampedMax = buildAccuracyCircleGeoJson({ latitude: 14.555, longitude: 121.03 }, 500, 16);
  assert.equal(clampedMax.properties?.radiusMeters, 120);
});

test('detectInstallPlatform classifies Android, iOS Safari/other, Windows, desktop, and installed mode', () => {
  const iosSafariUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  const iosChromeUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
  const iosFbInAppUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.0]';
  const androidChromeUa =
    'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  const windowsEdgeUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
  const macSafariUa =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

  assert.equal(detectInstallPlatform(iosSafariUa, false), 'ios-safari');
  assert.equal(detectInstallPlatform(iosChromeUa, false), 'ios-other');
  assert.equal(detectInstallPlatform(iosFbInAppUa, false), 'ios-other');
  assert.equal(detectInstallPlatform(androidChromeUa, false), 'android');
  assert.equal(detectInstallPlatform(windowsEdgeUa, false), 'windows');
  assert.equal(detectInstallPlatform(macSafariUa, false), 'desktop');
  assert.equal(detectInstallPlatform(iosSafariUa, true), 'installed');
  assert.equal(detectInstallPlatform(androidChromeUa, true), 'installed');
  assert.equal(detectInstallPlatform(windowsEdgeUa, true), 'installed');
});

test('classifyWeatherAdvisory and buildMakatiWeatherSnapshot classify storm, rain, heat, cloudy, and clear', () => {
  assert.equal(classifyWeatherAdvisory(211, 27, 29).severity, 'storm');
  assert.equal(classifyWeatherAdvisory(501, 26, 28).severity, 'rain');
  assert.equal(classifyWeatherAdvisory(300, 26, 27).severity, 'rain');
  assert.equal(classifyWeatherAdvisory(800, 34, 38).severity, 'heat');
  assert.equal(classifyWeatherAdvisory(800, 35, 35).severity, 'heat');
  assert.equal(classifyWeatherAdvisory(803, 29, 31).severity, 'cloudy');
  assert.equal(classifyWeatherAdvisory(800, 28, 29).severity, 'clear');

  const snap = buildMakatiWeatherSnapshot({
    main: { temp: 27.4, feels_like: 30.2, humidity: 82 },
    weather: [{ id: 500, main: 'Rain', description: 'light rain' }],
    wind: { speed: 4 },
  }, 1700000000000);
  assert.ok(snap);
  assert.equal(snap.severity, 'rain');
  assert.equal(snap.windKph, 14.4);
  assert.equal(snap.humidityPct, 82);
  assert.equal(snap.conditionLabel, 'Rain');
});

test('evaluateArrivalWatch triggers for board_stop <=2m and alight_stop <=250m', () => {
  const stops: StopRecord[] = [
    { id: 's1', route_id: 'r1', name: 'MRT Buendia / Zodiac Street', latitude: 14.5557, longitude: 121.0353, sequence_order: 0, geofence_radius_meters: 45 },
    { id: 's2', route_id: 'r1', name: 'Maysilo Circle / Mandaluyong City Hall', latitude: 14.5768, longitude: 121.0331, sequence_order: 1, geofence_radius_meters: 50 },
  ];
  const line: GeoPoint[] = [
    { latitude: 14.5557, longitude: 121.0353 },
    { latitude: 14.5768, longitude: 121.0331 },
  ];
  const approachingStop2: LiveVehicle = {
    id: 'v1', route_id: 'r1', body_number: 'EJEEP-04', plate_number: 'NBO-4821',
    passenger_count: 10, max_capacity: 22, latitude: 14.5760, longitude: 121.0331,
    speed: 18, heading: 0, accuracy: 8, recorded_at: new Date().toISOString(),
  };
  const farVehicle: LiveVehicle = {
    ...approachingStop2, id: 'v2', body_number: 'EJEEP-09', latitude: 14.5562, longitude: 121.0353,
  };

  const boardHit = evaluateArrivalWatch(
    { kind: 'board_stop', stopId: 's2', stopName: stops[1].name, thresholdMinutes: 2, createdAt: 1 },
    [approachingStop2], stops, line, null,
  );
  assert.equal(boardHit.triggered, true);
  assert.equal(boardHit.matchingVehicleId, 'v1');

  const boardMiss = evaluateArrivalWatch(
    { kind: 'board_stop', stopId: 's2', stopName: stops[1].name, thresholdMinutes: 2, createdAt: 1 },
    [farVehicle], stops, line, null,
  );
  assert.equal(boardMiss.triggered, false);

  const alightNear = evaluateArrivalWatch(
    { kind: 'alight_stop', stopId: 's2', stopName: stops[1].name, radiusMeters: 250, createdAt: 1 },
    [], stops, line, { latitude: 14.5762, longitude: 121.0331, accuracy: 10, speedKph: 15, heading: 0, timestamp: Date.now() },
  );
  assert.equal(alightNear.triggered, true);

  const alightFar = evaluateArrivalWatch(
    { kind: 'alight_stop', stopId: 's2', stopName: stops[1].name, radiusMeters: 250, createdAt: 1 },
    [], stops, line, { latitude: 14.5557, longitude: 121.0353, accuracy: 10, speedKph: 15, heading: 0, timestamp: Date.now() },
  );
  assert.equal(alightFar.triggered, false);
});

test('getUnitDeepLink, parseUnitQueryParam, and buildShareableTripMessage format clean links', () => {
  const link = getUnitDeepLink('ejeep 04', 'supervisor', 'https://ejeephero.carlosbusuego15.workers.dev/');
  assert.equal(link, 'https://ejeephero.carlosbusuego15.workers.dev/supervisor?unit=EJEEP%2004');
  assert.equal(parseUnitQueryParam('?foo=1&unit=test-01'), 'TEST-01');
  assert.equal(parseUnitQueryParam('?foo=1'), null);

  const msg = buildShareableTripMessage({
    bodyNumber: 'EJEEP-04',
    plateNumber: 'NBO-4821',
    speedKph: 17.6,
    exactLocation: 'Makati Ave',
    latitude: 14.5644,
    longitude: 121.0293,
    etaMinutes: 3,
    lang: 'en',
  });
  assert.ok(msg.text.includes('EJEEP-04'));
  assert.ok(msg.text.includes('17.6 km/h'));
  assert.ok(msg.text.includes('ETA ~3 min'));
  assert.ok(msg.url.endsWith('?unit=EJEEP-04'));
});

test('buildSpeedSparklinePoints generates valid SVG geometry and cap reference line', () => {
  const t0 = 1700000000000;
  assert.equal(buildSpeedSparklinePoints([]), null);
  const single: TrailPoint[] = [{ latitude: 14.555, longitude: 121.03, speedKph: 12, heading: 0, accuracy: 8, timestamp: t0 }];
  assert.equal(buildSpeedSparklinePoints(single), null);

  const pts: TrailPoint[] = [
    { latitude: 14.555, longitude: 121.03, speedKph: 0, heading: 0, accuracy: 8, timestamp: t0 },
    { latitude: 14.556, longitude: 121.03, speedKph: 14, heading: 0, accuracy: 8, timestamp: t0 + 5000 },
    { latitude: 14.557, longitude: 121.03, speedKph: 24, heading: 0, accuracy: 8, timestamp: t0 + 10000 },
  ];
  const geo = buildSpeedSparklinePoints(pts, 240, 42);
  assert.ok(geo);
  assert.equal(geo.sampleCount, 3);
  assert.equal(geo.maxSpeedKph, 24);
  assert.equal(geo.strokeColor, '#DC2626');
  assert.ok(geo.capLineY > 4 && geo.capLineY < 38);
  assert.ok(geo.areaPath.startsWith('M 0,'));
});

test('telemetryQueue enforces FIFO ordering, 60-item cap, peek, drop, and clear', () => {
  const mem = new Map<string, string>();
  const mockStore: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => { mem.set(k, v); },
    removeItem: (k) => { mem.delete(k); },
  };
  clearTelemetryQueue(mockStore);
  assert.equal(getTelemetryQueueSize(mockStore), 0);

  for (let i = 0; i < MAX_TELEMETRY_QUEUE_ITEMS + 5; i++) {
    enqueueTelemetryItem({
      vehicleId: 'v-test',
      fix: { latitude: 14.55 + i * 0.0001, longitude: 121.03, accuracy: 8, speedKph: i, heading: 0, timestamp: 1000 + i },
      capturedAtIso: new Date(1000 + i).toISOString(),
    }, mockStore);
  }
  assert.equal(getTelemetryQueueSize(mockStore), MAX_TELEMETRY_QUEUE_ITEMS);
  const peeked = peekTelemetryItems(2, mockStore);
  assert.equal(peeked.length, 2);
  // First 5 items were evicted
  assert.equal(peeked[0].fix.speedKph, 5);
  assert.equal(peeked[1].fix.speedKph, 6);
  assert.equal(dropTelemetryItems(2, mockStore), MAX_TELEMETRY_QUEUE_ITEMS - 2);
  assert.equal(peekTelemetryItems(1, mockStore)[0].fix.speedKph, 7);
  clearTelemetryQueue(mockStore);
  assert.equal(getTelemetryQueueSize(mockStore), 0);
});

test('upgraded buildLocalHeroBotReply answers stop-pair fares, live speeds/seats, weather, and SOS hotlines', () => {
  const stops: StopRecord[] = [
    { id: 's1', route_id: 'r1', name: 'MRT Buendia / Zodiac Street', latitude: 14.5557, longitude: 121.0353, sequence_order: 0, geofence_radius_meters: 45 },
    { id: 's2', route_id: 'r1', name: 'Maysilo Circle / Mandaluyong City Hall', latitude: 14.5768, longitude: 121.0331, sequence_order: 1, geofence_radius_meters: 50 },
  ];
  const line: GeoPoint[] = [
    { latitude: 14.5557, longitude: 121.0353 },
    { latitude: 14.5768, longitude: 121.0331 },
  ];
  const vehicles: LiveVehicle[] = [
    {
      id: 'v1', route_id: 'r1', body_number: 'EJEEP-04', plate_number: 'NBO-4821',
      passenger_count: 14, max_capacity: 22, latitude: 14.5644, longitude: 121.0293,
      speed: 18, heading: 90, accuracy: 8, recorded_at: new Date().toISOString(),
    },
  ];
  const weather = buildMakatiWeatherSnapshot({
    main: { temp: 26, feels_like: 28, humidity: 88 },
    weather: [{ id: 501, main: 'Rain' }],
    wind: { speed: 3 },
  });

  const fareReply = buildLocalHeroBotReply({
    question: 'Student fare Buendia to Maysilo?',
    lang: 'en', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(fareReply.includes('₱19.50'));
  assert.ok(fareReply.includes('₱15.50'));

  const liveReply = buildLocalHeroBotReply({
    question: 'Where are live e-jeeps and how many seats?',
    lang: 'en', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(liveReply.includes('EJEEP-04'));
  assert.ok(liveReply.includes('18 km/h'));
  assert.ok(liveReply.includes('8 open'));

  const weatherReply = buildLocalHeroBotReply({
    question: 'Makati weather right now?',
    lang: 'en', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(weatherReply.includes('26°C'));
  assert.ok(weatherReply.includes('Rain'));

  const sosReply = buildLocalHeroBotReply({
    question: 'emergency hotline please',
    lang: 'en', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(sosReply.includes('SOS'));
  assert.ok(sosReply.includes('911') || sosReply.includes('Makati') || sosReply.includes('Hotline'));
});

test('toNullableFiniteNumber avoids Number(null) === 0 corruption', () => {
  assert.equal(toNullableFiniteNumber(null), null);
  assert.equal(toNullableFiniteNumber(undefined), null);
  assert.equal(toNullableFiniteNumber(''), null);
  assert.equal(toNullableFiniteNumber('bad'), null);
  assert.equal(toNullableFiniteNumber(0), 0);
  assert.equal(toNullableFiniteNumber(12.5), 12.5);
  assert.equal(toNullableFiniteNumber('180'), 180);
});

test('computeVehicleEtaMinutes returns null for passed stops (-40..-150m) and uses haversine off-corridor', () => {
  const corridor: GeoPoint[] = [
    { latitude: 14.555, longitude: 121.03 },
    { latitude: 14.565, longitude: 121.03 },
  ];
  const stop: GeoPoint = { latitude: 14.558, longitude: 121.03 };
  // ~100m past stop (north of stop along northbound corridor)
  const passedVehicle = { latitude: 14.5589, longitude: 121.03, speed: 15 };
  assert.equal(computeVehicleEtaMinutes(passedVehicle, stop, corridor), null);

  // Off-corridor (>400m east) uses haversine instead of clamping negative signedDelta to 0
  const offCorridorVehicle = { latitude: 14.559, longitude: 121.036, speed: 15 };
  const offEta = computeVehicleEtaMinutes(offCorridorVehicle, stop, corridor);
  assert.ok(offEta !== null && offEta >= 1);
});

test('evaluateArrivalWatch rejects passed, stale, and mismatched-route vehicles even within 250m', () => {
  const now = Date.now();
  const stops: StopRecord[] = [
    { id: 's1', route_id: 'r1', name: 'Stop 1', latitude: 14.558, longitude: 121.03, sequence_order: 0, geofence_radius_meters: 45 },
    { id: 's2', route_id: 'r1', name: 'Stop 2', latitude: 14.565, longitude: 121.03, sequence_order: 1, geofence_radius_meters: 45 },
  ];
  const line: GeoPoint[] = [
    { latitude: 14.555, longitude: 121.03 },
    { latitude: 14.565, longitude: 121.03 },
  ];
  const watch = { kind: 'board_stop' as const, stopId: 's1', stopName: 'Stop 1', thresholdMinutes: 2, createdAt: now };

  const passedClose: LiveVehicle = {
    id: 'v-passed', route_id: 'r1', body_number: 'EJEEP-01', plate_number: 'AAA-111',
    passenger_count: 5, max_capacity: 22, latitude: 14.5592, longitude: 121.03, // ~133m past stop
    speed: 15, heading: 0, accuracy: 8, recorded_at: new Date(now - 2_000).toISOString(),
  };
  const staleClose: LiveVehicle = {
    ...passedClose, id: 'v-stale', latitude: 14.5575, recorded_at: new Date(now - 90_000).toISOString(),
  };
  const wrongRouteClose: LiveVehicle = {
    ...passedClose, id: 'v-wrong', route_id: 'r2', latitude: 14.5575,
  };

  assert.equal(evaluateArrivalWatch(watch, [passedClose, staleClose, wrongRouteClose], stops, line, null, now).triggered, false);

  const approaching: LiveVehicle = {
    ...passedClose, id: 'v-ok', latitude: 14.5565, // ~167m before stop
  };
  const hit = evaluateArrivalWatch(watch, [passedClose, staleClose, wrongRouteClose, approaching], stops, line, null, now);
  assert.equal(hit.triggered, true);
  assert.equal(hit.matchingVehicleId, 'v-ok');
});

test('detectCoMovingVehicle does not auto-link a stationary sidewalk commuter to a passing e-jeep', () => {
  const sidewalkGps: GpsFix = {
    latitude: 14.5600, longitude: 121.0300, accuracy: 8, speedKph: 0, heading: null, timestamp: 10_000,
  };
  const passingJeep: LiveVehicle = {
    id: 'v-pass', route_id: 'r1', body_number: 'EJEEP-07', plate_number: 'NBO-7777',
    passenger_count: 8, max_capacity: 22, latitude: 14.5601, longitude: 121.0301,
    speed: 14, heading: 45, accuracy: 8, recorded_at: new Date().toISOString(),
  };
  assert.equal(detectCoMovingVehicle(sidewalkGps, [passingJeep]), null);

  const ridingGps: GpsFix = { ...sidewalkGps, speedKph: 13 };
  assert.equal(detectCoMovingVehicle(ridingGps, [passingJeep])?.id, 'v-pass');
});

test('telemetryQueue ID removal and pruning remain safe under concurrent enqueue at 60-item cap', () => {
  const mem = new Map<string, string>();
  const mockStore: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => { mem.set(k, v); },
    removeItem: (k) => { mem.delete(k); },
  };
  clearTelemetryQueue(mockStore);
  for (let i = 0; i < MAX_TELEMETRY_QUEUE_ITEMS; i++) {
    enqueueTelemetryItem({
      id: `item-${i}`,
      vehicleId: i < 2 ? 'old-shift' : 'active-shift',
      fix: { latitude: 14.55, longitude: 121.03, accuracy: 8, speedKph: i, heading: 0, timestamp: 1000 + i },
      capturedAtIso: new Date(Date.now() - (i < 5 ? 90_000 : 1_000)).toISOString(),
    }, mockStore);
  }
  const peeked = peekTelemetryItems(2, mockStore);
  // Concurrent enqueue evicts oldest 2 items (item-0, item-1)
  enqueueTelemetryItem({
    id: 'item-60',
    vehicleId: 'active-shift',
    fix: { latitude: 14.56, longitude: 121.03, accuracy: 8, speedKph: 10, heading: 0, timestamp: 2000 },
    capturedAtIso: new Date().toISOString(),
  }, mockStore);
  enqueueTelemetryItem({
    id: 'item-61',
    vehicleId: 'active-shift',
    fix: { latitude: 14.56, longitude: 121.03, accuracy: 8, speedKph: 10, heading: 0, timestamp: 2001 },
    capturedAtIso: new Date().toISOString(),
  }, mockStore);
  // Removing already-evicted peeked IDs must NOT remove item-2/item-3!
  const remainingAfterIdRemove = removeTelemetryItemsById(new Set(peeked.map((p) => p.id!)), mockStore);
  assert.equal(remainingAfterIdRemove, MAX_TELEMETRY_QUEUE_ITEMS);
  assert.equal(peekTelemetryItems(1, mockStore)[0].id, 'item-2');

  const now = Date.now();
  const afterPrune = pruneTelemetryQueue(
    (item) => item.vehicleId === 'active-shift' && now - Date.parse(item.capturedAtIso) <= 55_000,
    mockStore,
  );
  assert.equal(afterPrune, MAX_TELEMETRY_QUEUE_ITEMS - 3);
  clearTelemetryQueue(mockStore);
});

test('partitionQueuedTelemetryItems splits fresh, backfill, expired, pre-shift, and wrong-shift fixes', () => {
  assert.ok(MAX_BACKFILL_TELEMETRY_AGE_MS > MAX_RLS_TELEMETRY_AGE_MS);
  const nowMs = Date.parse('2026-12-23T12:00:00.000Z');
  const shiftStartIso = new Date(nowMs - 5 * 60 * 1000).toISOString();
  const baseFix: GpsFix = {
    latitude: 14.5655,
    longitude: 121.0266,
    accuracy: 8,
    speedKph: 12,
    heading: 90,
    timestamp: nowMs,
  };
  const items = [
    { id: 'fresh-1', vehicleId: 'v-1', fix: baseFix, capturedAtIso: new Date(nowMs - 20_000).toISOString() },
    { id: 'fresh-edge', vehicleId: 'v-1', fix: baseFix, capturedAtIso: new Date(nowMs - MAX_RLS_TELEMETRY_AGE_MS).toISOString() },
    { id: 'backfill-1', vehicleId: 'v-1', fix: baseFix, capturedAtIso: new Date(nowMs - 2 * 60 * 1000).toISOString() },
    { id: 'pre-shift', vehicleId: 'v-1', fix: baseFix, capturedAtIso: new Date(nowMs - 6 * 60 * 1000).toISOString() },
    { id: 'expired-age', vehicleId: 'v-1', fix: baseFix, capturedAtIso: new Date(nowMs - MAX_BACKFILL_TELEMETRY_AGE_MS - 1_000).toISOString() },
    { id: 'wrong-shift', vehicleId: 'v-other', fix: baseFix, capturedAtIso: new Date(nowMs - 10_000).toISOString() },
  ];

  const partitioned = partitionQueuedTelemetryItems(items, 'v-1', shiftStartIso, nowMs);
  assert.deepEqual(partitioned.fresh.map((i) => i.id), ['fresh-1', 'fresh-edge']);
  assert.deepEqual(partitioned.backfill.map((i) => i.id), ['backfill-1']);
  assert.deepEqual(partitioned.expired.map((i) => i.id), ['pre-shift', 'expired-age', 'wrong-shift']);

  const noShiftStart = partitionQueuedTelemetryItems(items, 'v-1', null, nowMs);
  assert.deepEqual(noShiftStart.backfill.map((i) => i.id), ['backfill-1', 'pre-shift']);
  assert.deepEqual(noShiftStart.expired.map((i) => i.id), ['expired-age', 'wrong-shift']);
});

test('escapeCsvCell neutralizes spreadsheet formula injection while preserving numeric values', () => {
  assert.equal(escapeCsvCell('=HYPERLINK("http://evil")'), `"'=HYPERLINK(""http://evil"")"`);
  assert.equal(escapeCsvCell('+cmd|calc'), "'+cmd|calc");
  assert.equal(escapeCsvCell('-10+2'), "'-10+2");
  assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(escapeCsvCell(-5), '-5');
  assert.equal(escapeCsvCell('Juan Dela Cruz'), 'Juan Dela Cruz');
});

test('appendVehicleTrail records stationary speed drop for sparkline without zero-length map segments', () => {
  const t0 = 1700000000000;
  let trail: TrailPoint[] = [];
  trail = appendVehicleTrail(trail, { latitude: 14.555, longitude: 121.03, speedKph: 16, heading: 0, accuracy: 8, timestamp: t0 });
  trail = appendVehicleTrail(trail, { latitude: 14.5551, longitude: 121.03, speedKph: 16, heading: 0, accuracy: 8, timestamp: t0 + 3000 });
  trail = appendVehicleTrail(trail, { latitude: 14.5551, longitude: 121.03, speedKph: 0, heading: 0, accuracy: 8, timestamp: t0 + 6000 });
  assert.equal(trail.length, 3);
  assert.equal(trail[2].speedKph, 0);
  const spark = buildSpeedSparklinePoints(trail);
  assert.equal(spark?.strokeColor, '#475569');
  const geo = buildSpeedColoredTrailGeoJson(trail);
  assert.equal(geo.features.length, 1);
});

test('getOldLtfrbRate matches SEPT_2026_FALLBACK_BRACKETS across all 1-50 km entries', () => {
  for (const bracket of SEPT_2026_FALLBACK_BRACKETS) {
    const old = getOldLtfrbRate(bracket.up_to_km);
    assert.ok(old, `Missing old rate for ${bracket.up_to_km} km`);
    assert.equal(old.regular, bracket.old_regular);
    assert.equal(old.discounted, bracket.old_discounted);
  }
});

test('isDemoVehicleId and buildDemoFleetVehicles produce 2 safe live-gliding demo units', () => {
  assert.equal(isDemoVehicleId('demo-ej-01'), true);
  assert.equal(isDemoVehicleId('1234-real'), false);
  assert.equal(isDemoVehicleId(null), false);

  const fleet = buildDemoFleetVehicles([], [], Date.parse('2026-12-23T12:00:00Z'));
  assert.equal(fleet.length, 2);
  assert.deepEqual(fleet.map((v) => v.body_number), ['DEMO-01', 'DEMO-02']);

  const validStates = new Set(['stopped', 'cruising', 'caution', 'overspeed']);
  for (const v of fleet) {
    assert.equal(isDemoVehicleId(v.id), true);
    assert.equal(Number.isFinite(v.latitude), true);
    assert.equal(Number.isFinite(v.longitude), true);
    assert.equal(v.trail.length, 12);
    assert.equal(validStates.has(v.speedState), true);
    assert.equal(v.signalFreshness, 'live');
  }
});

test('computeCommuterMapPadding keeps follow pins symmetrically centered and unobstructed', () => {
  // Collapsed floating sheet on 390x844 mobile
  const collapsed = computeCommuterMapPadding({
    viewportHeight: 844,
    topOverlayHeight: 68,
    bottomSheetOcclusion: 210,
  });
  assert.equal(collapsed.left, 24);
  assert.equal(collapsed.right, 24);
  assert.equal(collapsed.top, 92);
  assert.equal(collapsed.bottom, 236);

  // Open Life360 driver card on 390x844 mobile
  const driverCard = computeCommuterMapPadding({
    viewportHeight: 844,
    topOverlayHeight: 108,
    bottomSheetOcclusion: 330,
  });
  assert.equal(driverCard.left, driverCard.right);
  assert.equal(driverCard.top, 132);
  assert.equal(driverCard.bottom, 356);
  assert.ok(844 - driverCard.top - driverCard.bottom >= 140);

  // Expanded details card clamps bottom so at least minVisibleHeight stays open
  const expanded = computeCommuterMapPadding({
    viewportHeight: 844,
    topOverlayHeight: 120,
    bottomSheetOcclusion: 700,
    minVisibleHeight: 160,
  });
  assert.equal(expanded.top, 144);
  assert.equal(expanded.bottom, 540);
  assert.equal(844 - expanded.top - expanded.bottom, 160);

  // Tiny viewport clamp guarantees finite, non-negative safe padding
  const tiny = computeCommuterMapPadding({
    viewportHeight: 280,
    topOverlayHeight: 120,
    bottomSheetOcclusion: 220,
    horizontalPadding: -5,
  });
  assert.equal(tiny.left, 0);
  assert.equal(tiny.right, 0);
  assert.equal(tiny.top, 95);
  assert.equal(tiny.bottom, 80);

  // Follow animation easing matches marker glide duration
  assert.equal(LIFE360_FOLLOW_DURATION_MS, 900);
  assert.equal(life360CubicEaseOut(-1), 0);
  assert.equal(life360CubicEaseOut(0), 0);
  assert.equal(life360CubicEaseOut(0.5), 0.875);
  assert.equal(life360CubicEaseOut(1), 1);
  assert.equal(life360CubicEaseOut(2), 1);
});

test('computeSupervisorMapPadding accounts for floating bottom-left card on desktop only', () => {
  const desktopSelected = computeSupervisorMapPadding({
    viewportWidth: 1280,
    viewportHeight: 720,
    hasSelectedCard: true,
  });
  assert.deepEqual(desktopSelected, {
    top: 72,
    bottom: 220,
    left: 240,
    right: 48,
  });

  const desktopUnselected = computeSupervisorMapPadding({
    viewportWidth: 1280,
    viewportHeight: 720,
    hasSelectedCard: false,
  });
  assert.deepEqual(desktopUnselected, {
    top: 64,
    bottom: 32,
    left: 24,
    right: 24,
  });

  const mobileSelected = computeSupervisorMapPadding({
    viewportWidth: 390,
    viewportHeight: 844,
    hasSelectedCard: true,
  });
  assert.deepEqual(mobileSelected, {
    top: 64,
    bottom: 32,
    left: 24,
    right: 24,
  });
});

test('appleMotion projectMomentum and rubberband follow Apple fluid physics formulas and bounds', () => {
  // Zero and non-finite velocities return 0 (no -0)
  assert.equal(Object.is(projectMomentum(0), 0), true);
  assert.equal(projectMomentum(Number.NaN), 0);
  assert.equal(projectMomentum(Number.POSITIVE_INFINITY), 0);
  assert.equal(projectMomentum(Number.NEGATIVE_INFINITY), 0);

  // Exact formula: (v / 1000) * d / (1 - d)
  const expectedPos = ((1000 / 1000) * 0.998) / (1 - 0.998);
  assert.ok(Math.abs(projectMomentum(1000) - expectedPos) < 1e-6);
  assert.ok(projectMomentum(500) > 0);
  assert.ok(Math.abs(projectMomentum(-1000) + expectedPos) < 1e-6);
  assert.ok(projectMomentum(-500) < 0);

  // Faster deceleration rate (0.99) projects shorter distance than normal (0.998)
  assert.ok(projectMomentum(1000, 0.99) < projectMomentum(1000, 0.998));

  // Deceleration bounds: <= 0 or non-finite returns 0; >= 1 clamps to 0.9999
  assert.equal(projectMomentum(800, 0), 0);
  assert.equal(projectMomentum(800, -0.5), 0);
  assert.equal(projectMomentum(800, Number.NaN), 0);
  const clampedHigh = ((800 / 1000) * 0.9999) / (1 - 0.9999);
  assert.ok(Math.abs(projectMomentum(800, 1) - clampedHigh) < 1e-6);
  assert.ok(Math.abs(projectMomentum(800, 1.5) - clampedHigh) < 1e-6);

  // Rubberband zero/invalid guard rails
  assert.equal(Object.is(rubberband(0, 300), 0), true);
  assert.equal(rubberband(50, 0), 0);
  assert.equal(rubberband(50, -100), 0);
  assert.equal(rubberband(50, 300, 0), 0);
  assert.equal(rubberband(Number.NaN, 300), 0);

  // Exact symmetry for positive and negative overshoot
  const r50 = rubberband(50, 200);
  const rNeg50 = rubberband(-50, 200);
  const r100 = rubberband(100, 200);
  const rHuge = rubberband(100_000, 200);
  assert.ok(r50 > 0 && r50 < 50);
  assert.ok(Math.abs(r50 + rNeg50) < 1e-9);

  // Progressive resistance: doubling overshoot yields strictly less than double displacement, bounded by dimension
  assert.ok(r100 > r50);
  assert.ok(r100 < 2 * r50);
  assert.ok(rHuge > r100 && rHuge < 200);
});

test('HeroBot local replies stay concise (<=3 lines) for operating hours and account/driver help', () => {
  const stops: StopRecord[] = [
    { id: 's1', route_id: 'r1', name: 'MRT Buendia / Zodiac Street', latitude: 14.5557, longitude: 121.0353, sequence_order: 1, geofence_radius_meters: 45 },
    { id: 's2', route_id: 'r1', name: 'Maysilo Circle / Mandaluyong City Hall', latitude: 14.5768, longitude: 121.0331, sequence_order: 2, geofence_radius_meters: 50 },
  ];
  const line: GeoPoint[] = [
    { latitude: 14.5557, longitude: 121.0353 },
    { latitude: 14.5768, longitude: 121.0331 },
  ];
  const vehicles: LiveVehicle[] = [
    {
      id: 'v1', route_id: 'r1', body_number: 'EJEEP-04', plate_number: 'NBO-4821',
      passenger_count: 14, max_capacity: 22, latitude: 14.5644, longitude: 121.0293,
      speed: 18, heading: 90, accuracy: 8, recorded_at: new Date().toISOString(),
    },
  ];
  const weather = buildMakatiWeatherSnapshot({
    main: { temp: 26, feels_like: 28, humidity: 88 },
    weather: [{ id: 501, main: 'Rain' }],
    wind: { speed: 3 },
  });

  const hoursEn = buildLocalHeroBotReply({
    question: 'What are the operating hours?',
    lang: 'en', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(hoursEn.includes(ROUTE1_OPERATING_HOURS));
  assert.ok(hoursEn.includes('1 e-jeep.'));
  assert.ok(hoursEn.split('\n').length <= 3);
  assert.deepEqual(inferHeroBotActions('What are the operating hours?'), ['map']);

  const hoursFil = buildLocalHeroBotReply({
    question: 'Anong oras bukas?',
    lang: 'fil', stops, vehicles: [], fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(hoursFil.includes(ROUTE1_OPERATING_HOURS));
  assert.ok(hoursFil.split('\n').length <= 3);

  const accountEn = buildLocalHeroBotReply({
    question: 'How do I reset my account password?',
    lang: 'en', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(accountEn.includes('/login'));
  assert.ok(accountEn.includes('/driver'));
  assert.ok(/supervisor approval/i.test(accountEn));
  assert.ok(accountEn.split('\n').length <= 3);

  const driverFil = buildLocalHeroBotReply({
    question: 'Paano mag driver portal login?',
    lang: 'fil', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
  });
  assert.ok(driverFil.includes('/login'));
  assert.ok(driverFil.includes('/driver'));
  assert.ok(driverFil.split('\n').length <= 3);

  // Confirm core reply intents stay concise too
  const coreQuestions = [
    'Student fare Buendia to Maysilo?',
    'Where are live e-jeeps and how many seats?',
    'Makati weather right now?',
    'emergency hotline please',
  ];
  for (const question of coreQuestions) {
    const reply = buildLocalHeroBotReply({
      question, lang: 'en', stops, vehicles, fareMatrix: null, routeCoords: line, gps: null, weather,
    });
    assert.ok(reply.split('\n').length <= 3, `Expected <=3 lines for "${question}", got: ${reply}`);
  }
  assert.deepEqual(inferHeroBotActions('emergency hotline please'), ['sos', 'call_911']);
  assert.deepEqual(inferHeroBotActions('Student fare Buendia to Maysilo?'), ['fare', 'map']);
});

test('routeVisuals resolves high-contrast stroke colors, short labels, and geofence polygons', () => {
  // Route 1 keeps signature Navy / Yellow unless customized to another color
  assert.equal(resolveRouteStrokeColor('#C41E3A', false, true), '#0F2D5C');
  assert.equal(resolveRouteStrokeColor('#C41E3A', true, true), '#FACC15');
  assert.equal(resolveRouteStrokeColor('#0A2540', true, true), '#FACC15');
  assert.equal(resolveRouteStrokeColor('#059669', false, true), '#059669');
  assert.equal(resolveRouteStrokeColor('#059669', true, true), '#059669');

  // Dark custom color on dark map falls back to yellow for legibility
  assert.equal(resolveRouteStrokeColor('#0A2540', false, false), '#0A2540');
  assert.equal(resolveRouteStrokeColor('#0A2540', true, false), '#FACC15');
  assert.equal(resolveRouteStrokeColor('#0284C7', true, false), '#0284C7');

  assert.equal(shortRouteLabel('Route 1: MRT Buendia - Mandaluyong City Hall'), 'Route 1');
  assert.equal(shortRouteLabel('Route 2: Coming soon'), 'Route 2');
  assert.equal(shortRouteLabel('Ayala Loop'), 'Ayala Loop');

  const circle = createGeofenceCircleFeature({ latitude: 14.5655, longitude: 121.0266 }, 60, { selected: 1 });
  assert.equal(circle.type, 'Feature');
  assert.equal(circle.geometry.type, 'Polygon');
  assert.equal(circle.geometry.coordinates[0].length, 49);
  assert.deepEqual(circle.geometry.coordinates[0][0], circle.geometry.coordinates[0][48]);
  assert.equal(circle.properties?.selected, 1);
});

test('routeCatalogService validates route/stop RPC payloads and parses/serializes line geometry', () => {
  // Route payload strict keys
  const routePayload = buildRoutePayload({
    name: '  Route 3: Ayala Loop  ',
    colorCode: '#059669',
    operatingHours: '6 AM - 9 PM',
    isComingSoon: false,
    description: 'CBD loop',
  });
  assert.deepEqual(Object.keys(routePayload).sort(), [
    'color_code',
    'description',
    'is_coming_soon',
    'name',
    'operating_hours',
  ]);
  assert.equal(routePayload.name, 'Route 3: Ayala Loop');
  assert.throws(() => buildRoutePayload({ name: '   ' }));
  assert.throws(() => buildRoutePayload({ name: 'Bad', colorCode: 'green' }));

  const route1: RouteRecord = {
    id: ROUTE1_OUTBOUND_ID,
    name: 'Route 1',
    coordinates: [],
    route1_variant: null,
  };
  const route3: RouteRecord = {
    id: '33333333-3333-3333-3333-333333333333',
    name: 'Route 3',
    coordinates: [],
  };
  const existingStop: StopRecord = {
    id: 'stop-1',
    route_id: route1.id,
    name: 'Buendia',
    latitude: 14.5545,
    longitude: 121.0308,
    sequence_order: 0,
    geofence_radius_meters: 45,
    landmark_desc: 'Near MRT',
    passenger_use: null,
    location_source_url: DEFAULT_CATALOG_SOURCE_URL,
  };

  // Route 1 MUST include expected_route1_variant; non-Route-1 MUST omit it
  const r1New = buildStopPayload({
    route: route1,
    name: 'Stop A',
    latitude: 14.555,
    longitude: 121.031,
    sequenceOrder: 1,
    geofenceRadiusMeters: 50,
  });
  assert.equal(r1New.expected_route1_variant, null);
  assert.equal(r1New.location_source_url, DEFAULT_CATALOG_SOURCE_URL);

  const r3New = buildStopPayload({
    route: route3,
    name: 'Stop B',
    latitude: 14.56,
    longitude: 121.02,
    sequenceOrder: 1,
    passengerUse: 'both',
  });
  assert.equal('expected_route1_variant' in r3New, false);
  assert.equal(r3New.passenger_use, 'both');
  assert.equal(r3New.passenger_use_source_url, DEFAULT_CATALOG_SOURCE_URL);

  // Unmoved edit omits location_source_url and unchanged details
  const unmoved = buildStopPayload({
    route: route1,
    existingStop,
    name: 'MRT Buendia Hub',
    latitude: existingStop.latitude,
    longitude: existingStop.longitude,
    landmarkDesc: 'Near MRT',
    passengerUse: null,
  });
  assert.equal('location_source_url' in unmoved, false);
  assert.equal('landmark_desc' in unmoved, false);
  assert.equal('passenger_use' in unmoved, false);
  assert.equal(unmoved.expected_route1_variant, null);

  // Reorder payload minimal contract
  assert.deepEqual(buildStopReorderPayload(route1, existingStop, 3), {
    name: 'Buendia',
    sequence_order: 3,
    expected_route1_variant: null,
  });
  assert.deepEqual(buildStopReorderPayload(route3, { ...existingStop, route_id: route3.id }, 2), {
    name: 'Buendia',
    sequence_order: 2,
  });

  // Geometry parsing & serialization
  const geoJsonFeature = JSON.stringify({
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [121.0308, 14.5545],
        [121.0342, 14.5783],
      ],
    },
  });
  const parsedFeature = parseRouteLineInput(geoJsonFeature);
  assert.ok(parsedFeature && parsedFeature.length === 2);
  assert.equal(parsedFeature[0].latitude, 14.5545);
  assert.equal(parsedFeature[0].longitude, 121.0308);

  const parsedText = parseRouteLineInput('14.5545, 121.0308\n14.5783, 121.0342');
  assert.deepEqual(parsedText, parsedFeature);

  // Degenerate single/identical points rejected
  assert.equal(serializeRouteLineCoords([{ latitude: 14.55, longitude: 121.03 }]), null);
  assert.equal(
    serializeRouteLineCoords([
      { latitude: 14.55, longitude: 121.03 },
      { latitude: 14.55, longitude: 121.03 },
    ]),
    null,
  );
  assert.ok(computePolylineLengthKm(parsedFeature) > 2);

  // extractRouteCoords never leaks Route 1 fallback onto other routes
  assert.deepEqual(extractRouteCoords(route3, []), []);
  const r3FallbackStops: StopRecord[] = [
    { ...existingStop, id: 's1', route_id: route3.id, sequence_order: 2, latitude: 14.57, longitude: 121.02 },
    { ...existingStop, id: 's2', route_id: route3.id, sequence_order: 1, latitude: 14.56, longitude: 121.01 },
  ];
  assert.deepEqual(extractRouteCoords(route3, r3FallbackStops), [
    { latitude: 14.56, longitude: 121.01 },
    { latitude: 14.57, longitude: 121.02 },
  ]);
});

test('walkingDirections estimates/formats walk ETA, checks Makati bbox, builds Google Maps URL, and parses coords', () => {
  // estimateWalkMinutes: <30m or non-finite -> 0, otherwise round(meters / 78) with min 1
  assert.equal(estimateWalkMinutes(0), 0);
  assert.equal(estimateWalkMinutes(29.9), 0);
  assert.equal(estimateWalkMinutes(-10), 0);
  assert.equal(estimateWalkMinutes(Number.NaN), 0);
  assert.equal(estimateWalkMinutes(Number.POSITIVE_INFINITY), 0);
  assert.equal(estimateWalkMinutes(30), 1);
  assert.equal(estimateWalkMinutes(78), 1);
  assert.equal(estimateWalkMinutes(156), 2);
  assert.equal(estimateWalkMinutes(390), 5);

  // formatWalkEta (EN & FIL, <30m, normal, non-finite)
  assert.equal(formatWalkEta(0, 'en'), 'Here');
  assert.equal(formatWalkEta(25, 'fil'), 'Dito');
  assert.equal(formatWalkEta(Number.NaN, 'en'), 'Here');
  assert.equal(formatWalkEta(Number.POSITIVE_INFINITY, 'fil'), 'Dito');
  assert.equal(formatWalkEta(156, 'en'), '~2m walk');
  assert.equal(formatWalkEta(156, 'fil'), '~2m lakad');
  assert.equal(formatWalkEta(30, 'en'), '~1m walk');
  assert.equal(formatWalkEta(30, 'fil'), '~1m lakad');

  // isWithinMakatiServiceBbox
  assert.equal(isWithinMakatiServiceBbox({ latitude: 14.5557, longitude: 121.0353 }), true);
  assert.equal(isWithinMakatiServiceBbox({ latitude: 14.4, longitude: 120.85 }), true);
  assert.equal(isWithinMakatiServiceBbox({ latitude: 14.75, longitude: 121.15 }), true);
  assert.equal(isWithinMakatiServiceBbox({ latitude: 14.3999, longitude: 121.03 }), false);
  assert.equal(isWithinMakatiServiceBbox({ latitude: 14.7501, longitude: 121.03 }), false);
  assert.equal(isWithinMakatiServiceBbox({ latitude: 14.55, longitude: 120.8499 }), false);
  assert.equal(isWithinMakatiServiceBbox({ latitude: 14.55, longitude: 121.1501 }), false);
  assert.equal(isWithinMakatiServiceBbox({ latitude: Number.NaN, longitude: 121.03 }), false);

  // buildGoogleMapsWalkUrl (without and with origin)
  const dest: GeoPoint = { latitude: 14.5655123, longitude: 121.0266789 };
  const origin: GeoPoint = { latitude: 14.5557, longitude: 121.0353 };
  assert.equal(
    buildGoogleMapsWalkUrl(dest),
    'https://www.google.com/maps/dir/?api=1&destination=14.565512,121.026679&travelmode=walking',
  );
  assert.equal(
    buildGoogleMapsWalkUrl(dest, null),
    'https://www.google.com/maps/dir/?api=1&destination=14.565512,121.026679&travelmode=walking',
  );
  assert.equal(
    buildGoogleMapsWalkUrl(dest, origin),
    'https://www.google.com/maps/dir/?api=1&destination=14.565512,121.026679&travelmode=walking&origin=14.555700,121.035300',
  );
  assert.equal(
    buildGoogleMapsWalkUrl(dest, { latitude: Number.NaN, longitude: 121.03 }),
    'https://www.google.com/maps/dir/?api=1&destination=14.565512,121.026679&travelmode=walking',
  );

  // parseWalkingRouteCoords ([lng, lat] & {latitude, longitude}, rejecting out-of-range/NaN)
  assert.deepEqual(parseWalkingRouteCoords(null), []);
  assert.deepEqual(parseWalkingRouteCoords('invalid'), []);
  const parsed = parseWalkingRouteCoords([
    [121.0353, 14.5557],
    ['121.0309', '14.5604'],
    { latitude: 14.5629, longitude: 121.0223 },
    { latitude: '14.5655', longitude: '121.0266' },
    [181, 14.55], // out-of-range lng
    [121.03, 91], // out-of-range lat
    [121.03, -91], // out-of-range lat
    [-181, 14.55], // out-of-range lng
    [Number.NaN, 14.55],
    [121.03, 'not-a-number'],
    ['', 14.55],
    [121.03], // too short
    { latitude: 95, longitude: 121.03 },
    { latitude: 14.55, longitude: Number.POSITIVE_INFINITY },
    { latitude: null, longitude: 121.03 },
    null,
  ]);
  assert.deepEqual(parsed, [
    { latitude: 14.5557, longitude: 121.0353 },
    { latitude: 14.5604, longitude: 121.0309 },
    { latitude: 14.5629, longitude: 121.0223 },
    { latitude: 14.5655, longitude: 121.0266 },
  ]);
});

test('fareCheckout clamps passenger counts, rounds multi-rider totals, filters bills, and clears ineligible tendered bills', () => {
  assert.deepEqual(PH_CASH_BILLS, [20, 50, 100, 200, 500]);

  assert.equal(clampPassengerCount(0), 1);
  assert.equal(clampPassengerCount(-3), 1);
  assert.equal(clampPassengerCount(1), 1);
  assert.equal(clampPassengerCount(3.6), 4);
  assert.equal(clampPassengerCount(15), 10);
  assert.equal(clampPassengerCount(Number.NaN), 1);

  // 1x regular 5 km (₱19.50) with ₱20 bill
  const oneX = computeFareCheckout(19.5, 1, 20);
  assert.deepEqual(oneX, {
    passengerCount: 1,
    unitFare: 19.5,
    totalFare: 19.5,
    eligibleBills: [20, 50, 100, 200, 500],
    tenderedBill: 20,
    changeAmount: 0.5,
  });

  // 2x regular 5 km (₱39.00) with ineligible ₱20 bill cleared
  const twoXIneligible = computeFareCheckout(19.5, 2, 20);
  assert.deepEqual(twoXIneligible, {
    passengerCount: 2,
    unitFare: 19.5,
    totalFare: 39,
    eligibleBills: [50, 100, 200, 500],
    tenderedBill: null,
    changeAmount: null,
  });

  // 3x fractional cent rounding (₱17.333 * 3 -> unit 17.33 -> total 51.99)
  const threeX = computeFareCheckout(17.333, 3, 100);
  assert.deepEqual(threeX, {
    passengerCount: 3,
    unitFare: 17.33,
    totalFare: 51.99,
    eligibleBills: [100, 200, 500],
    tenderedBill: 100,
    changeAmount: 48.01,
  });

  // 3x discounted 5 km (₱15.50 * 3 = ₱46.50) with ₱50 bill
  const threeXDisc = computeFareCheckout(15.5, 3, 50);
  assert.deepEqual(threeXDisc, {
    passengerCount: 3,
    unitFare: 15.5,
    totalFare: 46.5,
    eligibleBills: [50, 100, 200, 500],
    tenderedBill: 50,
    changeAmount: 3.5,
  });

  // Exact tender yields 0 change; huge total clears all bills
  const exact = computeFareCheckout(17, 2, 100);
  assert.equal(exact.changeAmount, 66);
  const exactBill = computeFareCheckout(25, 2, 50);
  assert.equal(exactBill.changeAmount, 0);
  const overMax = computeFareCheckout(60, 10, 500);
  assert.deepEqual(overMax.eligibleBills, []);
  assert.equal(overMax.tenderedBill, null);
  assert.equal(overMax.changeAmount, null);
});

test('buildLocalHeroBotReply supports custom multi-route metadata and stays <=3 lines / <=48 chars per line across branches', () => {
  const customRoute: RouteRecord = {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Route 2: Ayala CBD Loop',
    operating_hours: '6:00 AM – 10:00 PM',
    coordinates: [],
  };
  const customStops: StopRecord[] = [
    { id: 'r2-s1', route_id: customRoute.id, name: 'One Ayala Terminal', latitude: 14.551, longitude: 121.028, sequence_order: 1, geofence_radius_meters: 45 },
    { id: 'r2-s2', route_id: customRoute.id, name: 'Greenbelt 5 / Legazpi', latitude: 14.553, longitude: 121.02, sequence_order: 2, geofence_radius_meters: 45 },
  ];
  const line: GeoPoint[] = [
    { latitude: 14.551, longitude: 121.028 },
    { latitude: 14.553, longitude: 121.02 },
  ];
  const weather = buildMakatiWeatherSnapshot({
    main: { temp: 28, feels_like: 30, humidity: 70 },
    weather: [{ id: 800, main: 'Clear' }],
    wind: { speed: 2 },
  });

  // Custom route label & operating hours used instead of Route 1
  for (const lang of ['en', 'fil'] as const) {
    const liveZero = buildLocalHeroBotReply({
      question: lang === 'en' ? 'Any live e-jeeps?' : 'May live jeep ba?',
      lang, stops: customStops, vehicles: [], fareMatrix: null, routeCoords: line, gps: null, weather, route: customRoute,
    });
    assert.ok(liveZero.includes('Route 2'), `Expected Route 2 in live=0 (${lang}): ${liveZero}`);
    assert.ok(liveZero.includes('6:00 AM – 10:00 PM'), `Expected custom hours in live=0 (${lang}): ${liveZero}`);
    assert.ok(!liveZero.includes('Route 1'));
    assert.ok(!liveZero.includes(ROUTE1_OPERATING_HOURS));

    const hoursReply = buildLocalHeroBotReply({
      question: lang === 'en' ? 'What are the operating hours?' : 'Anong oras bukas?',
      lang, stops: customStops, vehicles: [], fareMatrix: null, routeCoords: line, gps: null, weather, route: customRoute,
    });
    assert.ok(hoursReply.includes('Route 2'));
    assert.ok(hoursReply.includes('6:00 AM – 10:00 PM'));
    assert.ok(!hoursReply.includes('Route 1'));

    const defaultReply = buildLocalHeroBotReply({
      question: lang === 'en' ? 'hello there' : 'kumusta po',
      lang, stops: customStops, vehicles: [], fareMatrix: null, routeCoords: line, gps: null, weather, route: customRoute,
    });
    assert.ok(defaultReply.includes('Route 2'));
    assert.ok(defaultReply.includes('6:00 AM – 10:00 PM'));
    assert.ok(!defaultReply.includes('Route 1'));

    const weatherReply = buildLocalHeroBotReply({
      question: lang === 'en' ? 'weather right now?' : 'panahon ngayon?',
      lang, stops: customStops, vehicles: [], fareMatrix: null, routeCoords: line, gps: null, weather, route: customRoute,
    });
    assert.ok(weatherReply.includes('Route 2'));
    assert.ok(!weatherReply.includes('Route 1'));

    const stopsReply = buildLocalHeroBotReply({
      question: lang === 'en' ? 'official stops list?' : 'mga sakayan?',
      lang, stops: customStops, vehicles: [], fareMatrix: null, routeCoords: line, gps: null, weather, route: customRoute,
    });
    assert.ok(stopsReply.includes('Route 2'));
    assert.ok(!stopsReply.includes('Route 1'));
  }

  // Conciseness contract across all common branches in EN & FIL (<= 3 lines, <= 48 chars/line)
  const cases: Array<{ label: string; qEn: string; qFil: string }> = [
    { label: 'sos', qEn: 'emergency hotline please', qFil: 'saklolo emergency' },
    { label: 'account', qEn: 'reset my account password', qFil: 'driver portal login' },
    { label: 'weather', qEn: 'weather today?', qFil: 'panahon ngayon?' },
    { label: 'live=0', qEn: 'where are live e-jeeps?', qFil: 'nasaan ang live jeep?' },
    { label: 'general fare', qEn: 'general fare matrix?', qFil: 'magkano pamasahe?' },
    { label: 'walk & save', qEn: 'how does walk & save work?', qFil: 'paano tipid lakad?' },
    { label: 'stops', qEn: 'where are official stops?', qFil: 'mga official stops?' },
    { label: 'hours', qEn: 'operating hours?', qFil: 'anong oras bukas?' },
    { label: 'default', qEn: 'hi', qFil: 'kamusta' },
  ];
  for (const c of cases) {
    for (const [lang, question] of [['en', c.qEn], ['fil', c.qFil]] as const) {
      const reply = buildLocalHeroBotReply({
        question, lang, stops: customStops, vehicles: [], fareMatrix: null, routeCoords: line, gps: null, weather, route: customRoute,
      });
      const lines = reply.split('\n');
      assert.ok(lines.length <= 3, `[${c.label}/${lang}] expected <=3 lines, got ${lines.length}: ${reply}`);
      for (const l of lines) {
        assert.ok(l.length <= 48, `[${c.label}/${lang}] line too long (${l.length} > 48): "${l}"`);
      }
    }
  }
});
