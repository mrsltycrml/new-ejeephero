set local lock_timeout = '5s';

-- Permanent self-service account data deletion for Apple App Store Guideline 5.1.1(v).
-- Caller identity is resolved strictly from the verified JWT via public.current_profile_id().

create or replace function public.delete_my_account_data() returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  uid uuid := public.current_profile_id();
  linked_clerk_id text;
begin
  if uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.clerk_id into linked_clerk_id from public.profiles p where p.id = uid;
  if not found then
    return jsonb_build_object('deleted', false, 'user_id', uid, 'clerk_id', null);
  end if;

  -- Remove user-owned rows lacking ON DELETE CASCADE or without foreign keys.
  delete from public.passenger_sos_dispatches where user_id = uid;
  delete from public.chat_request_limits where user_id = uid;
  delete from public.emergency_contacts where user_id = uid;
  delete from public.push_tokens where user_id = uid;
  delete from public.sos_events where user_id = uid;
  delete from public.vehicle_positions
    where vehicle_id in (select id from public.vehicles where driver_id = uid);
  update public.sos_events
    set vehicle_id = null
    where vehicle_id in (select id from public.vehicles where driver_id = uid);
  delete from public.vehicles where driver_id = uid;

  -- Remove profile row (cascades speed_events, trip_violations.driver_id,
  -- passenger_walking_limits, route_deviation_events, supervisor_catalog_create_requests,
  -- herobot_botpress_sessions; sets null on audit_logs, diagnostic_events, service_notices).
  delete from public.profiles where id = uid;

  return jsonb_build_object('deleted', true, 'user_id', uid, 'clerk_id', linked_clerk_id);
end $$;

revoke all on function public.delete_my_account_data() from public, anon;
grant execute on function public.delete_my_account_data() to authenticated;

notify pgrst, 'reload schema';
