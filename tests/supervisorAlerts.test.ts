import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSupervisorAlerts,
  PROLONGED_SIGNAL_LOSS_MS,
} from '../src/utils/supervisorAlerts.ts';

test('buildSupervisorAlerts flags prolonged signal loss, live/recorded speeding, and open incidents', () => {
  const now = Date.UTC(2026, 11, 1, 9, 0, 0);
  const summary = buildSupervisorAlerts({
    now,
    speedCapKph: 20,
    liveUnits: [
      {
        shift: { id: 'v1', body_number: 'EJ-01', plate_number: 'ABC-123', created_at: new Date(now - 600_000).toISOString() },
        quality: 'stale',
        speed: null,
        lastSeen: new Date(now - PROLONGED_SIGNAL_LOSS_MS - 10_000).toISOString(),
        isSpeeding: false,
      },
      {
        shift: { id: 'v2', body_number: 'EJ-02', plate_number: 'XYZ-999', created_at: new Date(now - 600_000).toISOString() },
        quality: 'live',
        speed: 32,
        lastSeen: new Date(now - 3_000).toISOString(),
        isSpeeding: true,
      },
    ],
    speedEvents: [
      {
        id: 'se-1',
        vehicle_id: 'v2',
        body_number: 'EJ-02',
        plate_number: 'XYZ-999',
        speed_kph: 34,
        limit_kph: 20,
        created_at: new Date(now - 120_000).toISOString(),
      },
      // Older than 30 min window should be excluded
      {
        id: 'se-old',
        vehicle_id: 'v2',
        body_number: 'EJ-02',
        plate_number: 'XYZ-999',
        speed_kph: 29,
        limit_kph: 20,
        created_at: new Date(now - 45 * 60_000).toISOString(),
      },
    ],
    incidents: [
      {
        id: 'inc-open',
        incident_type: 'breakdown',
        status: 'open',
        vehicle_body_number: 'EJ-01',
        vehicle_plate: 'ABC-123',
        captured_at: new Date(now - 60_000).toISOString(),
      },
      {
        id: 'inc-ack',
        incident_type: 'accident',
        status: 'acknowledged',
        vehicle_body_number: 'EJ-02',
        vehicle_plate: 'XYZ-999',
        captured_at: new Date(now - 60_000).toISOString(),
      },
    ],
  });

  assert.equal(summary.signalLossCount, 1);
  assert.equal(summary.speedingCount, 2);
  assert.equal(summary.unacknowledgedIncidentCount, 1);
  assert.equal(summary.total, 4);
});

test('buildSupervisorAlerts returns zero alerts when units are healthy and incidents acknowledged', () => {
  const now = Date.UTC(2026, 11, 1, 9, 0, 0);
  const summary = buildSupervisorAlerts({
    now,
    liveUnits: [
      {
        shift: { id: 'v1', body_number: 'EJ-01', plate_number: 'ABC-123', created_at: new Date(now - 60_000).toISOString() },
        quality: 'live',
        speed: 14,
        lastSeen: new Date(now - 4_000).toISOString(),
        isSpeeding: false,
      },
    ],
    speedEvents: [],
    incidents: [
      {
        id: 'inc-dispatched',
        incident_type: 'breakdown',
        status: 'dispatched',
        vehicle_body_number: 'EJ-01',
        vehicle_plate: 'ABC-123',
        captured_at: new Date(now - 60_000).toISOString(),
      },
    ],
  });

  assert.equal(summary.total, 0);
  assert.deepEqual(summary.alerts, []);
});
