import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseSavedPlaces,
  recordRecentDestination,
  toggleFavoriteStop,
} from '../src/services/savedPlacesLogic.ts';

test('toggleFavoriteStop enforces single Home/Work slot, toggles off on repeat, and caps list', () => {
  let list = toggleFavoriteStop([], { id: 's1', route_id: 'r1', name: 'MRT Buendia' }, 'home');
  assert.equal(list.length, 1);
  assert.equal(list[0].label, 'home');

  // Assigning a new Home stop replaces the previous Home label
  list = toggleFavoriteStop(list, { id: 's2', route_id: 'r1', name: 'Jupiter St' }, 'home');
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 's2');

  // Tapping Home again on the same stop removes it
  list = toggleFavoriteStop(list, { id: 's2', route_id: 'r1', name: 'Jupiter St' }, 'home');
  assert.equal(list.length, 0);

  // Saved stops are capped at 6
  for (let i = 1; i <= 8; i++) {
    list = toggleFavoriteStop(list, { id: `stop-${i}`, route_id: 'r1', name: `Stop ${i}` }, 'saved');
  }
  assert.equal(list.length, 6);
  assert.equal(list[0].id, 'stop-8');
});

test('recordRecentDestination deduplicates, moves latest first, and caps at 5', () => {
  let recents = recordRecentDestination([], {
    id: 'p1',
    name: 'Makati City Hall',
    address: 'J.P. Rizal St',
    latitude: 14.57,
    longitude: 121.03,
  }, 1000);
  for (let i = 2; i <= 6; i++) {
    recents = recordRecentDestination(recents, {
      id: `p${i}`,
      name: `Place ${i}`,
      address: 'Makati',
      latitude: 14.56 + i * 0.001,
      longitude: 121.03,
    }, 1000 + i);
  }
  assert.equal(recents.length, 5);
  assert.equal(recents[0].id, 'p6');

  // Re-selecting p2 promotes it to index 0 without duplicate
  recents = recordRecentDestination(recents, {
    id: 'p2',
    name: 'Place 2',
    address: 'Makati',
    latitude: 14.562,
    longitude: 121.03,
  }, 2000);
  assert.equal(recents.length, 5);
  assert.equal(recents[0].id, 'p2');
});

test('parseSavedPlaces safely recovers empty state from malformed storage', () => {
  assert.deepEqual(parseSavedPlaces('not-json'), { favorites: [], recents: [] });
  assert.deepEqual(parseSavedPlaces(null), { favorites: [], recents: [] });
});
