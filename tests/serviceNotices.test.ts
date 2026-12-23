import assert from 'node:assert/strict';
import test from 'node:test';
import { activeServiceNotices, type ServiceNotice } from '../src/services/serviceNoticesLogic.ts';

const now = Date.UTC(2026, 11, 1, 10, 0, 0);

const notices: ServiceNotice[] = [
  {
    id: 'n-all',
    route_id: null,
    notice_type: 'delay',
    title: 'Traffic along Buendia',
    body: 'Expect 10 minute delays.',
    starts_at: new Date(now - 600_000).toISOString(),
    expires_at: new Date(now + 1_800_000).toISOString(),
    cancelled_at: null,
    created_at: new Date(now - 600_000).toISOString(),
  },
  {
    id: 'n-r1',
    route_id: 'route-1',
    notice_type: 'detour',
    title: 'Kalayaan detour',
    body: 'Using J.P. Rizal westbound.',
    starts_at: new Date(now - 300_000).toISOString(),
    expires_at: new Date(now + 3_600_000).toISOString(),
    cancelled_at: null,
    created_at: new Date(now - 300_000).toISOString(),
  },
  {
    id: 'n-r2',
    route_id: 'route-2',
    notice_type: 'closure',
    title: 'Other route closure',
    body: 'Route 2 stop closed.',
    starts_at: new Date(now - 300_000).toISOString(),
    expires_at: new Date(now + 3_600_000).toISOString(),
    cancelled_at: null,
    created_at: new Date(now - 300_000).toISOString(),
  },
  {
    id: 'n-expired',
    route_id: null,
    notice_type: 'delay',
    title: 'Expired notice',
    body: 'Old notice.',
    starts_at: new Date(now - 7_200_000).toISOString(),
    expires_at: new Date(now - 60_000).toISOString(),
    cancelled_at: null,
    created_at: new Date(now - 7_200_000).toISOString(),
  },
  {
    id: 'n-cancelled',
    route_id: null,
    notice_type: 'closure',
    title: 'Cancelled notice',
    body: 'Ended early.',
    starts_at: new Date(now - 1_200_000).toISOString(),
    expires_at: new Date(now + 3_600_000).toISOString(),
    cancelled_at: new Date(now - 60_000).toISOString(),
    created_at: new Date(now - 1_200_000).toISOString(),
  },
];

test('activeServiceNotices excludes expired, cancelled, and unrelated route notices and sorts newest first', () => {
  const route1 = activeServiceNotices(notices, now, 'route-1');
  assert.deepEqual(route1.map(n => n.id), ['n-r1', 'n-all']);

  const unfiltered = activeServiceNotices(notices, now);
  assert.deepEqual(unfiltered.map(n => n.id), ['n-r1', 'n-r2', 'n-all']);
});
