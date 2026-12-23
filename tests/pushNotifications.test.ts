import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildIncidentUpdatePush,
  buildServiceNoticePush,
  chunkPushMessages,
  isValidExpoPushToken,
} from '../src/services/pushNotificationLogic.ts';

test('isValidExpoPushToken validates Expo and Exponent tokens only', () => {
  assert.equal(isValidExpoPushToken('ExponentPushToken[abc123XYZ]'), true);
  assert.equal(isValidExpoPushToken('ExpoPushToken[device-token-1]'), true);
  assert.equal(isValidExpoPushToken('ExponentPushToken[]'), false);
  assert.equal(isValidExpoPushToken('not-a-token'), false);
  assert.equal(isValidExpoPushToken(null), false);
});

test('buildServiceNoticePush deduplicates valid tokens and formats notice payload', () => {
  const messages = buildServiceNoticePush(
    [
      'ExponentPushToken[one]',
      'ExponentPushToken[one]',
      'bad-token',
      'ExpoPushToken[two]',
    ],
    {
      noticeType: 'detour',
      title: 'Kalayaan Ave detour',
      body: 'Use J.P. Rizal westbound.',
      routeId: 'route-1',
    },
  );
  assert.equal(messages.length, 2);
  assert.equal(messages[0].title, 'DETOUR: Kalayaan Ave detour');
  assert.equal(messages[0].channelId, 'service-alerts');
  assert.deepEqual(messages[0].data, {
    kind: 'service_notice',
    noticeType: 'detour',
    routeId: 'route-1',
  });
});

test('buildIncidentUpdatePush formats report reference and status', () => {
  const messages = buildIncidentUpdatePush(['ExponentPushToken[user1]'], {
    incidentId: '12345678-aaaa-4bbb-8ccc-123456789012',
    incidentType: 'breakdown',
    status: 'dispatched',
  });
  assert.equal(messages.length, 1);
  assert.match(messages[0].body, /#12345678/);
  assert.match(messages[0].body, /dispatched/);
});

test('chunkPushMessages splits messages into Expo API batch sizes', () => {
  const chunks = chunkPushMessages(Array.from({ length: 205 }, (_, i) => i), 100);
  assert.deepEqual(chunks.map(c => c.length), [100, 100, 5]);
});

test('push tokens SQL migration defines push_tokens table and RPCs', () => {
  const sql = readFileSync(
    new URL('../supabase/migrations/20261206020000_push_tokens.sql', import.meta.url),
    'utf8',
  );
  assert.ok(sql.includes('public.push_tokens'));
  assert.ok(sql.includes('public.register_push_token'));
  assert.ok(sql.includes('public.unregister_push_token'));
});
