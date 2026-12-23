import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import english from '../src/locales/en.json' with { type: 'json' };
import filipino from '../src/locales/fil.json' with { type: 'json' };
import { passengerSections } from '../src/locales/passengerSections.ts';

test('pilot readiness SQL migration defines notices, audit logs, diagnostics, and incident history RPCs', () => {
  const sql = readFileSync(
    new URL('../supabase/migrations/20261206010000_pilot_readiness_notices_audit_incidents.sql', import.meta.url),
    'utf8',
  );
  for (const symbol of [
    'public.service_notices',
    'public.audit_logs',
    'public.diagnostic_events',
    'public.supervisor_publish_service_notice',
    'public.supervisor_cancel_service_notice',
    'public.get_my_fleet_incidents',
    'public.advance_fleet_incident',
    'public.log_diagnostic_event',
    'public.get_supervisor_audit_logs',
    'public.get_supervisor_diagnostic_events',
    'acknowledged_at',
    'dispatched_at',
    'resolved_at',
  ]) {
    assert.ok(sql.includes(symbol), `Expected migration to define ${symbol}`);
  }
});

test('EN and FIL localization files contain matching keys for notices, trip curb/direction, incident ack, and active sharing', () => {
  for (const key of ['boardingCurb', 'tripDirection', 'serviceNoticeLabel', 'noticeUntil', 'etaMinutes', 'etaUnavailable', 'etaApproaching', 'savedHome', 'savedWork', 'saveStop', 'savedStop', 'homeTag', 'workTag'] as const) {
    assert.ok(key in english.passenger.home, `en passenger.home.${key}`);
    assert.ok(key in filipino.passenger.home, `fil passenger.home.${key}`);
  }
  for (const key of ['serviceTitle', 'noServiceNotices', 'until', 'delay', 'detour', 'closure'] as const) {
    assert.ok(key in english.passenger.notice, `en passenger.notice.${key}`);
    assert.ok(key in filipino.passenger.notice, `fil passenger.notice.${key}`);
  }
  for (const key of ['reportedAt', 'myReportsTitle', 'myReportsEmpty', 'myReportsRef', 'submittedAck'] as const) {
    assert.ok(key in english.passenger.incident, `en passenger.incident.${key}`);
    assert.ok(key in filipino.passenger.incident, `fil passenger.incident.${key}`);
  }
  for (const key of ['activeSharingTitle', 'sharingBackground', 'sharingForegroundOnly', 'nextStopLabel', 'approachingStop', 'stopsRemaining', 'paceSolo', 'paceBunching', 'paceOnPace', 'paceGap'] as const) {
    assert.ok(key in passengerSections.en.driverSpeed, `en driverSpeed.${key}`);
    assert.ok(key in passengerSections.fil.driverSpeed, `fil driverSpeed.${key}`);
  }
});

test('guest passenger read access migration enables non-PII anon snapshot and active notices only', () => {
  const sql = readFileSync(
    new URL('../supabase/migrations/20261206030000_guest_passenger_read_access.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /create or replace function public\.get_passenger_fleet_snapshot\(\)[\s\S]*security definer/i);
  assert.match(sql, /grant execute on function public\.get_passenger_fleet_snapshot\(\) to anon/i);
  assert.ok(!sql.includes('driver_id'), 'anon fleet snapshot must never expose driver_id');
  assert.ok(sql.includes('service_notices_public_active'));
  assert.ok(sql.includes('cancelled_at is null and expires_at > now()'));
});


test('iOS App Store config declares export compliance, privacy manifest, legal pages, and EN/FIL legal keys', () => {
  const appConfig = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  assert.equal(appConfig.expo.ios.infoPlist.ITSAppUsesNonExemptEncryption, false);
  assert.equal(appConfig.expo.ios.privacyManifests.NSPrivacyTracking, false);
  assert.ok(appConfig.expo.ios.privacyManifests.NSPrivacyAccessedAPITypes.length >= 4);
  assert.ok(readFileSync(new URL('../public/privacy.html', import.meta.url), 'utf8').includes('DeepSeek'));
  assert.ok(readFileSync(new URL('../public/support.html', import.meta.url), 'utf8').includes('911'));
  assert.deepEqual(Object.keys(passengerSections.en.legal).sort(), Object.keys(passengerSections.fil.legal).sort());
  assert.ok('sosDisclaimer' in passengerSections.en.safety);
  assert.ok('sosDisclaimer' in passengerSections.fil.safety);
});


test('account deletion migration and Edge Function verify identity, block anon, and clear non-cascading tables', () => {
  const sql = readFileSync(
    new URL('../supabase/migrations/20261206040000_account_deletion.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /create or replace function public\.delete_my_account_data\(\)[\s\S]*security definer/i);
  assert.match(sql, /revoke all on function public\.delete_my_account_data\(\) from public, anon/i);
  assert.match(sql, /grant execute on function public\.delete_my_account_data\(\) to authenticated/i);
  for (const tbl of ['passenger_sos_dispatches', 'chat_request_limits', 'emergency_contacts', 'push_tokens', 'vehicles', 'profiles']) {
    assert.ok(sql.includes(`delete from public.${tbl}`), `Expected delete from public.${tbl}`);
  }
  const fn = readFileSync(new URL('../supabase/functions/delete-account/index.ts', import.meta.url), 'utf8');
  assert.ok(fn.includes('current_profile_id'));
  assert.ok(fn.includes('delete_my_account_data'));
  assert.ok(fn.includes('auth.admin.deleteUser'));
  assert.ok(fn.includes('api.clerk.com/v1/users/'));
});
