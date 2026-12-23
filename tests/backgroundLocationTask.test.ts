import assert from 'node:assert/strict';
import test from 'node:test';
import { processBackgroundLocations } from '../src/services/backgroundLocationLogic.ts';

test('processBackgroundLocations ignores empty or missing shift state', async () => {
  const published: Array<{ vehicleId: string; lat: number }> = [];
  const sample = {
    timestamp: Date.now() - 1000,
    coords: { latitude: 14.56, longitude: 121.03, accuracy: 8, speed: 5, heading: 90 },
  };
  const noShift = await processBackgroundLocations([sample], null, async (vehicleId, fix) => {
    published.push({ vehicleId, lat: fix.latitude });
  });
  assert.equal(noShift.published, false);
  assert.equal(published.length, 0);

  const emptyBatch = await processBackgroundLocations([], { vehicleId: 'v1', routeId: 'r1' }, async (vehicleId, fix) => {
    published.push({ vehicleId, lat: fix.latitude });
  });
  assert.equal(emptyBatch.published, false);
});

test('processBackgroundLocations filters weak/stale fixes and publishes latest live reading', async () => {
  const now = Date.UTC(2026, 11, 1, 8, 0, 0);
  const published: Array<{ vehicleId: string; timestamp: number; speed: number | null }> = [];
  const result = await processBackgroundLocations(
    [
      // Stale reading (>30s old)
      { timestamp: now - 45_000, coords: { latitude: 14.55, longitude: 121.03, accuracy: 8, speed: 4, heading: 0 } },
      // Weak accuracy (>30m)
      { timestamp: now - 2_000, coords: { latitude: 14.551, longitude: 121.031, accuracy: 75, speed: 4, heading: 0 } },
      // Valid older live reading
      { timestamp: now - 5_000, coords: { latitude: 14.552, longitude: 121.032, accuracy: 10, speed: 4.5, heading: 15 } },
      // Valid latest live reading
      { timestamp: now - 1_000, coords: { latitude: 14.553, longitude: 121.033, accuracy: 6, speed: 6, heading: 20 } },
    ],
    { vehicleId: 'veh-1', routeId: 'route-1' },
    async (vehicleId, fix) => {
      published.push({ vehicleId, timestamp: fix.timestamp, speed: fix.speed });
    },
    now,
  );

  assert.equal(result.published, true);
  assert.equal(published.length, 1);
  assert.equal(published[0].vehicleId, 'veh-1');
  assert.equal(published[0].timestamp, now - 1_000);
});
