import test from 'node:test';
import assert from 'node:assert/strict';
import english from '../src/locales/en.json' with { type: 'json' };
import filipino from '../src/locales/fil.json' with { type: 'json' };
import {
  appendLiveTrail,
  formatRelativeAge,
  movementKind,
  nearestPlaceLabel,
  speedGaugeRatio,
  speedPinColor,
  speedSeverity,
  updatePeakSpeed,
} from '../src/services/life360Telemetry.ts';
import type { MeasuredFix } from '../src/services/locationQuality.ts';

test('speedSeverity classifies real speeds against the 20 km/h operator cap', () => {
  assert.equal(speedSeverity(null), 'unknown');
  assert.equal(speedSeverity(-2), 'unknown');
  assert.equal(speedSeverity(0), 'stopped');
  assert.equal(speedSeverity(1.4), 'stopped');
  assert.equal(speedSeverity(12), 'normal');
  assert.equal(speedSeverity(17), 'caution');
  assert.equal(speedSeverity(20), 'caution');
  assert.equal(speedSeverity(20.5), 'over');
  assert.equal(speedPinColor('normal'), '#067652');
  assert.equal(speedPinColor('caution'), '#D97706');
  assert.equal(speedPinColor('over'), '#D92D20');
  assert.equal(speedGaugeRatio(0, 20), 0);
  assert.equal(speedGaugeRatio(20, 20), 0.8);
  assert.equal(speedGaugeRatio(40, 20), 1);
});

test('movementKind distinguishes stationary, walking, and riding/driving passenger speeds', () => {
  assert.equal(movementKind(null), 'unknown');
  assert.equal(movementKind(0.5), 'stationary');
  assert.equal(movementKind(4.2), 'walking');
  assert.equal(movementKind(18), 'driving');
});

test('nearestPlaceLabel finds closest verified place within radius and ignores far points', () => {
  const places = [
    { name: 'Jupiter St', latitude: 14.562, longitude: 121.028 },
    { name: 'City Hall', latitude: 14.577, longitude: 121.034 },
  ];
  const near = nearestPlaceLabel({ latitude: 14.5625, longitude: 121.028 }, places);
  assert.equal(near?.name, 'Jupiter St');
  assert.ok(near && near.meters < 100);
  assert.equal(nearestPlaceLabel({ latitude: 14.9, longitude: 121.5 }, places), null);
});

test('appendLiveTrail filters jitter/impossible jumps and updatePeakSpeed keeps real max', () => {
  const now = 1_700_000_000_000;
  const f1: MeasuredFix = { latitude: 14.56, longitude: 121.02, timestamp: now - 10_000, accuracy: 5, speed: 12, heading: 45 };
  const jitter: MeasuredFix = { ...f1, timestamp: now - 8_000, latitude: 14.56001 };
  const f2: MeasuredFix = { latitude: 14.5604, longitude: 121.0202, timestamp: now - 5_000, accuracy: 5, speed: 18, heading: 45 };
  const teleport: MeasuredFix = { latitude: 15.2, longitude: 121.9, timestamp: now - 3_000, accuracy: 5, speed: 20, heading: 45 };

  let trail = appendLiveTrail([], f1, now);
  assert.equal(trail.length, 1);
  trail = appendLiveTrail(trail, jitter, now);
  assert.equal(trail.length, 1, 'sub-4m GPS jitter ignored');
  trail = appendLiveTrail(trail, f2, now);
  assert.equal(trail.length, 2);
  trail = appendLiveTrail(trail, teleport, now);
  assert.equal(trail.length, 2, 'impossible speed jump rejected');

  assert.equal(updatePeakSpeed(null, 12), 12);
  assert.equal(updatePeakSpeed(12, 18), 18);
  assert.equal(updatePeakSpeed(18, 9), 18);
  assert.equal(formatRelativeAge(now - 2_000, now), 'now');
  assert.equal(formatRelativeAge(now - 14_000, now), '14s');
  assert.equal(formatRelativeAge(now - 130_000, now), '2m');
  assert.equal(formatRelativeAge(now + 20_000, now), null);
});

test('EN and FIL passenger.life360 localization keys match exactly', () => {
  const enKeys = Object.keys((english as any).passenger.life360).sort();
  const filKeys = Object.keys((filipino as any).passenger.life360).sort();
  assert.deepEqual(enKeys, filKeys);
  assert.ok(enKeys.length >= 25);
});
