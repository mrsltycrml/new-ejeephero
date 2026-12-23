set local lock_timeout = '5s';

-- =============================================================================
-- 1. Auth Signup & Confirmation: Passengers auto-approve immediately;
--    Drivers remain 'pending' (is_approved = false) until supervisor approval.
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requested_role text := case
    when new.raw_user_meta_data->>'role' = 'driver' then 'driver'
    else 'passenger'
  end;
begin
  insert into public.profiles (
    id,
    email,
    role,
    status,
    is_approved,
    is_admin,
    full_name
  )
  values (
    new.id,
    new.email,
    requested_role,
    case when requested_role = 'passenger' then 'approved' else 'pending' end,
    (requested_role = 'passenger'),
    false,
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120)
  )
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function public.handle_ejeephero_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requested_role text := case
    when new.raw_user_meta_data->>'role' = 'driver' then 'driver'
    else 'passenger'
  end;
begin
  insert into public.profiles (
    id,
    email,
    role,
    status,
    is_approved,
    is_admin,
    full_name
  )
  values (
    new.id,
    new.email,
    requested_role,
    case when requested_role = 'passenger' then 'approved' else 'pending' end,
    (requested_role = 'passenger'),
    false,
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120)
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created_ejeephero on auth.users;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.activate_verified_legacy_account()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    -- Passengers auto-approve; drivers stay pending until supervisor review.
    update public.profiles
    set status = 'approved',
        is_approved = true
    where id = new.id
      and status = 'pending'
      and role = 'passenger';
  end if;
  return new;
end $$;

drop trigger if exists on_auth_email_verified on auth.users;
create trigger on_auth_email_verified
  after update of email_confirmed_at on auth.users
  for each row execute function public.activate_verified_legacy_account();

-- Auto-approve any existing passenger accounts stuck in 'pending' while leaving pending drivers queued.
update public.profiles
set status = 'approved',
    is_approved = true
where role = 'passenger'
  and status = 'pending';

-- =============================================================================
-- 2. Supervisor Driver Approval & QA Lab / Shift Operational Permissions
-- =============================================================================

create or replace function public.enforce_profile_immutability()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- Trusted backend / definer roles may maintain profile state freely.
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    if new.status is distinct from old.status then
      new.is_approved := (new.status = 'approved');
    elsif new.is_approved is distinct from old.is_approved then
      new.status := case when new.is_approved then 'approved' else 'suspended' end;
    end if;
    return new;
  end if;

  -- Approved supervisors/admins may approve, reject, or suspend driver accounts.
  if public.is_ejeephero_admin()
     and old.role = 'driver'
     and new.role = 'driver'
     and new.id is not distinct from old.id
     and new.clerk_id is not distinct from old.clerk_id
     and new.email is not distinct from old.email
     and new.is_admin is not distinct from old.is_admin
  then
    if new.status is distinct from old.status then
      new.is_approved := (new.status = 'approved');
    elsif new.is_approved is distinct from old.is_approved then
      new.status := case when new.is_approved then 'approved' else 'suspended' end;
    end if;
    return new;
  end if;

  -- Regular users may only update full_name (and supervisor_hidden via definer RPC).
  if new.id is distinct from old.id
     or new.clerk_id is distinct from old.clerk_id
     or new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.status is distinct from old.status
     or new.is_admin is distinct from old.is_admin
     or new.is_approved is distinct from old.is_approved
  then
    raise exception 'Account identity and permissions can only be changed by an approved supervisor.'
      using errcode = '42501';
  end if;

  return new;
end $$;

grant update(full_name, status, is_approved) on public.profiles to authenticated;

drop policy if exists profiles_admin_driver_review on public.profiles;
create policy profiles_admin_driver_review on public.profiles
  for update to authenticated
  using (public.is_ejeephero_admin() and role = 'driver')
  with check (public.is_ejeephero_admin() and role = 'driver');

-- Allow supervisors to test driver shifts & QA Lab [TEST-01] unit cleanly,
-- and support manual unit entry if fleet_registry_units is currently empty.
create or replace function public.guard_active_shift()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not coalesce(new.is_active, false) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.driver_id::text, 3));
  perform pg_advisory_xact_lock(hashtextextended(upper(btrim(coalesce(new.body_number, ''))), 4));

  if exists (
    select 1 from public.vehicles v
    where v.id <> new.id
      and v.is_active
      and (
        v.driver_id = new.driver_id
        or upper(btrim(coalesce(v.body_number, ''))) = upper(btrim(coalesce(new.body_number, '')))
      )
  ) then
    raise exception 'This driver or unit already has an active shift.';
  end if;

  -- Allow QA Defense Lab unit TEST-01 for admins, or manual unit when registry has no active units.
  if upper(btrim(coalesce(new.body_number, ''))) = 'TEST-01' and public.is_ejeephero_admin() then
    return new;
  end if;

  if exists (select 1 from public.fleet_registry_units u where u.deleted_at is null)
     and not exists (
       select 1 from public.fleet_registry_units u
       where u.deleted_at is null
         and upper(btrim(u.body_number)) = upper(btrim(coalesce(new.body_number, '')))
         and (
           u.plate_number is null
           or upper(btrim(u.plate_number)) = upper(btrim(coalesce(new.plate_number, '')))
         )
     )
  then
    raise exception 'Choose an active registered unit.';
  end if;

  return new;
end $$;

drop policy if exists vehicles_driver_insert on public.vehicles;
create policy vehicles_driver_insert on public.vehicles
  for insert to authenticated
  with check (
    (public.is_esakay_driver() or public.is_ejeephero_admin())
    and driver_id = public.current_profile_id()
    and exists (
      select 1 from public.routes r
      where r.id = route_id
        and not r.is_coming_soon
        and not r.is_archived
    )
  );

drop policy if exists positions_driver_insert on public.vehicle_positions;
create policy positions_driver_insert on public.vehicle_positions
  for insert to authenticated
  with check (
    (public.is_esakay_driver() or public.is_ejeephero_admin())
    and latitude between -90 and 90
    and longitude between -180 and 180
    and (accuracy is null or accuracy between 0 and 5000)
    and (speed is null or speed between 0 and 130)
    and timestamp between now() - interval '60 seconds' and now() + interval '15 seconds'
    and (captured_at is null or captured_at between now() - interval '60 seconds' and now() + interval '15 seconds')
    and exists (
      select 1 from public.vehicles v
      where v.id = vehicle_id
        and v.is_active
        and (
          v.driver_id = public.current_profile_id()
          or (public.is_ejeephero_admin() and upper(btrim(coalesce(v.body_number, ''))) = 'TEST-01')
        )
    )
  );

-- Allow debounced driver cockpit & QA Lab speed_events inserts with safe column backfills.
alter table public.speed_events alter column latitude drop not null;
alter table public.speed_events alter column longitude drop not null;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'speed_events' and column_name = 'speed_limit_kph'
  ) then
    execute 'alter table public.speed_events alter column speed_limit_kph drop not null';
  end if;
end $$;

create or replace function public.normalize_speed_event_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pos record;
  v_route uuid;
begin
  if new.latitude is null or new.longitude is null then
    select p.latitude, p.longitude into pos
    from public.vehicle_positions p
    where p.vehicle_id = new.vehicle_id
    order by p.timestamp desc
    limit 1;
    new.latitude := coalesce(new.latitude, pos.latitude, 14.5547);
    new.longitude := coalesce(new.longitude, pos.longitude, 121.0244);
  end if;

  if to_jsonb(new) ? 'route_id' and (to_jsonb(new)->>'route_id') is null then
    select v.route_id into v_route from public.vehicles v where v.id = new.vehicle_id;
    if v_route is not null then
      new := jsonb_populate_record(new, jsonb_build_object('route_id', v_route));
    end if;
  end if;

  if to_jsonb(new) ? 'speed_limit_kph' and (to_jsonb(new)->>'speed_limit_kph') is null then
    new := jsonb_populate_record(new, jsonb_build_object('speed_limit_kph', coalesce(new.limit_kph, 20)));
  end if;

  new.limit_kph := coalesce(new.limit_kph, 20);
  new.score_deduction := coalesce(new.score_deduction, 5);
  return new;
end $$;

drop trigger if exists speed_events_normalize_insert on public.speed_events;
create trigger speed_events_normalize_insert
  before insert on public.speed_events
  for each row execute function public.normalize_speed_event_insert();

grant insert on public.speed_events to authenticated;
drop policy if exists speed_driver_or_ops_insert on public.speed_events;
create policy speed_driver_or_ops_insert on public.speed_events
  for insert to authenticated
  with check (
    (public.is_esakay_driver() and driver_id = public.current_profile_id())
    or public.is_ejeephero_admin()
  );

-- Allow supervisors to insert/update/delete service_notices directly or via RPC.
grant insert, update, delete on public.service_notices to authenticated;
drop policy if exists service_notices_admin_write on public.service_notices;
create policy service_notices_admin_write on public.service_notices
  for all to authenticated
  using (public.is_ejeephero_admin())
  with check (public.is_ejeephero_admin());

-- =============================================================================
-- 3. Commuter & Fleet SOS Events: notes column, passenger_sos type, guest support
-- =============================================================================

alter table public.sos_events
  add column if not exists notes text;

alter table public.sos_events
  alter column user_id drop not null;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.sos_events'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%incident_type%'
  loop
    execute format('alter table public.sos_events drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.sos_events
  add constraint sos_events_incident_type_check
  check (incident_type is null or incident_type in ('accident', 'breakdown', 'passenger_sos'));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'sos_events'
    ) then
      alter publication supabase_realtime add table public.sos_events;
    end if;
  end if;
end $$;

create or replace function public.report_commuter_sos(
  p_request_id uuid,
  p_incident_type text,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy double precision default null,
  p_vehicle_body text default null,
  p_vehicle_plate text default null,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  reporter uuid := public.current_profile_id();
  req_id uuid := coalesce(p_request_id, gen_random_uuid());
  cleaned_body text := nullif(left(btrim(coalesce(p_vehicle_body, '')), 120), '');
  cleaned_plate text := nullif(left(btrim(coalesce(p_vehicle_plate, '')), 120), '');
  cleaned_notes text := nullif(left(btrim(coalesce(p_notes, '')), 300), '');
  matched_vehicle_id uuid;
  matched_plate text;
  existing_row public.sos_events%rowtype;
  created_row public.sos_events%rowtype;
begin
  if p_incident_type is null or p_incident_type not in ('passenger_sos', 'accident', 'breakdown') then
    raise exception 'Choose a valid incident type (passenger_sos, accident, or breakdown).'
      using errcode = '22023';
  end if;

  if p_latitude is null or p_longitude is null
     or p_latitude = 'NaN'::double precision or p_longitude = 'NaN'::double precision
     or p_latitude not between -90 and 90
     or p_longitude not between -180 and 180
  then
    raise exception 'Valid GPS coordinates are required.'
      using errcode = '22023';
  end if;

  if p_accuracy is not null and (
     p_accuracy = 'NaN'::double precision
     or p_accuracy < 0
     or p_accuracy > 100000
  ) then
    raise exception 'GPS accuracy is out of range.'
      using errcode = '22023';
  end if;

  if char_length(coalesce(p_vehicle_body, '')) > 1000
     or char_length(coalesce(p_vehicle_plate, '')) > 1000
     or char_length(coalesce(p_notes, '')) > 2000
  then
    raise exception 'Incident text fields exceed maximum allowed length.'
      using errcode = '22023';
  end if;

  -- Guard against orphaned JWT sub missing from public.profiles during emergencies.
  if reporter is not null and not exists (select 1 from public.profiles where id = reporter) then
    reporter := null;
  end if;

  -- Serialize checks per user or global anon bucket.
  perform pg_advisory_xact_lock(hashtextextended(coalesce(reporter::text, 'anon_commuter_sos'), 512));

  if p_request_id is not null then
    select * into existing_row from public.sos_events where id = p_request_id;
    if found then
      if existing_row.user_id is not distinct from reporter
         and existing_row.incident_type = p_incident_type
      then
        return jsonb_build_object('id', existing_row.id, 'status', existing_row.status);
      end if;
      raise exception 'Duplicate incident request ID.' using errcode = '22023';
    end if;
  end if;

  if reporter is null then
    if (
      select count(*)
      from public.sos_events e
      where e.user_id is null
        and e.created_at >= now() - interval '1 minute'
    ) >= 8 then
      raise exception 'Too many recent emergency reports. Call 911 or Makati Command Center (02) 8870-1923 directly.'
        using errcode = '54000';
    end if;
  else
    if (
      select count(*)
      from public.sos_events e
      where e.user_id = reporter
        and e.created_at >= now() - interval '1 minute'
    ) >= 5 then
      raise exception 'Too many recent emergency reports. Call 911 or Makati Command Center (02) 8870-1923 directly.'
        using errcode = '54000';
    end if;
  end if;

  if cleaned_body is not null then
    select v.id, v.plate_number
      into matched_vehicle_id, matched_plate
    from public.vehicles v
    where v.is_active
      and v.ended_at is null
      and upper(btrim(coalesce(v.body_number, ''))) = upper(cleaned_body)
    order by v.created_at desc
    limit 1;
  end if;

  insert into public.sos_events (
    id,
    user_id,
    incident_type,
    status,
    captured_at,
    status_updated_at,
    latitude,
    longitude,
    gps_accuracy_meters,
    vehicle_id,
    vehicle_body_number,
    vehicle_plate,
    notes
  )
  values (
    req_id,
    reporter,
    p_incident_type,
    'open',
    now(),
    now(),
    p_latitude,
    p_longitude,
    p_accuracy,
    matched_vehicle_id,
    cleaned_body,
    coalesce(cleaned_plate, matched_plate),
    cleaned_notes
  )
  returning * into created_row;

  return jsonb_build_object('id', created_row.id, 'status', created_row.status);
end $$;

revoke all on function public.report_commuter_sos(uuid, text, double precision, double precision, double precision, text, text, text) from public;
grant execute on function public.report_commuter_sos(uuid, text, double precision, double precision, double precision, text, text, text) to anon, authenticated;

-- =============================================================================
-- 4. Supervisor Fleet Incidents Inbox & Workflow Transitions
-- =============================================================================

create or replace function public.get_fleet_incidents()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;

  return (
    with recent_resolved as (
      select id
      from public.sos_events
      where incident_type in ('accident', 'breakdown', 'passenger_sos')
        and status = 'resolved'
      order by status_updated_at desc, id
      limit 15
    ),
    inbox as (
      select
        id,
        user_id,
        incident_type,
        status,
        notes,
        created_at,
        captured_at,
        status_updated_at,
        acknowledged_at,
        dispatched_at,
        resolved_at,
        latitude,
        longitude,
        gps_accuracy_meters,
        vehicle_id,
        vehicle_body_number,
        vehicle_plate
      from public.sos_events
      where incident_type in ('accident', 'breakdown', 'passenger_sos')
        and (status <> 'resolved' or id in (select id from recent_resolved))
    )
    select coalesce(
      jsonb_agg(inbox order by (status = 'resolved'), created_at desc, id),
      '[]'::jsonb
    )
    from inbox
  );
end $$;

create or replace function public.advance_fleet_incident(p_id uuid, p_next_status text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  actor uuid := public.current_profile_id();
  previous text := case p_next_status
    when 'acknowledged' then 'open'
    when 'dispatched' then 'acknowledged'
    when 'resolved' then 'dispatched'
  end;
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;
  if previous is null then
    raise exception 'Choose a valid incident action.' using errcode = '22023';
  end if;

  update public.sos_events
  set status = p_next_status,
      status_updated_at = now(),
      status_updated_by = actor,
      acknowledged_at = case when p_next_status = 'acknowledged' then coalesce(acknowledged_at, now()) else acknowledged_at end,
      dispatched_at = case when p_next_status = 'dispatched' then coalesce(dispatched_at, now()) else dispatched_at end,
      resolved_at = case when p_next_status = 'resolved' then coalesce(resolved_at, now()) else resolved_at end
  where id = p_id
    and incident_type in ('accident', 'breakdown', 'passenger_sos')
    and status = previous;

  if not found and not exists (
    select 1
    from public.sos_events
    where id = p_id
      and incident_type in ('accident', 'breakdown', 'passenger_sos')
      and status = p_next_status
  ) then
    raise exception 'The incident changed. Refresh and try again.' using errcode = '40001';
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values (
    actor,
    'advance_fleet_incident',
    'fleet_incident',
    p_id::text,
    jsonb_build_object('status', p_next_status)
  );
end $$;

create or replace function public.get_my_fleet_incidents()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  reporter uuid := public.current_profile_id();
begin
  if reporter is null then
    raise exception 'Sign in required.' using errcode = '42501';
  end if;

  return (
    with mine as (
      select
        id,
        incident_type,
        status,
        notes,
        created_at,
        captured_at,
        status_updated_at,
        acknowledged_at,
        dispatched_at,
        resolved_at,
        latitude,
        longitude,
        gps_accuracy_meters,
        vehicle_id,
        vehicle_body_number,
        vehicle_plate
      from public.sos_events
      where user_id = reporter
        and incident_type in ('accident', 'breakdown', 'passenger_sos')
      order by created_at desc, id
      limit 10
    )
    select coalesce(jsonb_agg(mine order by created_at desc, id), '[]'::jsonb)
    from mine
  );
end $$;

revoke all on function public.get_fleet_incidents(), public.advance_fleet_incident(uuid, text), public.get_my_fleet_incidents() from public, anon;
grant execute on function public.get_fleet_incidents(), public.advance_fleet_incident(uuid, text), public.get_my_fleet_incidents() to authenticated;

-- =============================================================================
-- 5. QA & Defense Lab Cleanup: Purge TEST-01 Data
-- =============================================================================

create or replace function public.purge_qa_test_data()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  test_vehicle_ids uuid[];
  deleted_speed integer := 0;
  deleted_violations integer := 0;
  deleted_positions integer := 0;
  deleted_sos integer := 0;
  deleted_vehicles integer := 0;
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;

  select coalesce(array_agg(id), '{}'::uuid[])
    into test_vehicle_ids
  from public.vehicles
  where upper(btrim(coalesce(body_number, ''))) = 'TEST-01';

  delete from public.speed_events
  where upper(btrim(coalesce(body_number, ''))) = 'TEST-01'
     or vehicle_id = any(test_vehicle_ids);
  get diagnostics deleted_speed = row_count;

  delete from public.trip_violations
  where upper(btrim(coalesce(body_number, ''))) = 'TEST-01'
     or vehicle_id = any(test_vehicle_ids);
  get diagnostics deleted_violations = row_count;

  delete from public.vehicle_positions
  where vehicle_id = any(test_vehicle_ids);
  get diagnostics deleted_positions = row_count;

  delete from public.sos_events
  where upper(btrim(coalesce(vehicle_body_number, ''))) = 'TEST-01'
     or vehicle_id = any(test_vehicle_ids);
  get diagnostics deleted_sos = row_count;

  if to_regclass('public.route_deviation_events') is not null then
    delete from public.route_deviation_events
    where vehicle_id = any(test_vehicle_ids);
  end if;

  delete from public.vehicles
  where id = any(test_vehicle_ids)
     or upper(btrim(coalesce(body_number, ''))) = 'TEST-01';
  get diagnostics deleted_vehicles = row_count;

  return jsonb_build_object(
    'speed_events', deleted_speed,
    'trip_violations', deleted_violations,
    'vehicle_positions', deleted_positions,
    'sos_events', deleted_sos,
    'vehicles', deleted_vehicles
  );
end $$;

revoke all on function public.purge_qa_test_data() from public, anon;
grant execute on function public.purge_qa_test_data() to authenticated;

-- =============================================================================
-- 6. Diagnostic Event Hardening (4096-byte payload cap + 30 anon calls/min)
-- =============================================================================

create or replace function public.log_diagnostic_event(
  p_category text,
  p_code text,
  p_detail jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  actor uuid := public.current_profile_id();
  cleaned_code text := left(btrim(coalesce(p_code, 'unknown')), 80);
  safe_detail jsonb;
begin
  if p_category is null or p_category not in ('failed_sign_in', 'missing_gps', 'failed_message_delivery') then
    raise exception 'Invalid diagnostic category.' using errcode = '22023';
  end if;

  if actor is null and p_category <> 'failed_sign_in' then
    raise exception 'Sign in required for this diagnostic event.' using errcode = '42501';
  end if;

  if octet_length(coalesce(p_code, '')) > 256
     or octet_length(coalesce(p_detail::text, '{}')) > 4096
  then
    raise exception 'Diagnostic payload exceeds 4096-byte limit.' using errcode = '22023';
  end if;

  safe_detail := case
    when p_detail is not null and jsonb_typeof(p_detail) = 'object' then p_detail
    else '{}'::jsonb
  end;

  perform pg_advisory_xact_lock(hashtextextended(coalesce(actor::text, 'anon_diagnostic'), 513));

  if actor is null then
    if (
      select count(*)
      from public.diagnostic_events d
      where d.user_id is null
        and d.created_at >= now() - interval '1 minute'
    ) >= 30 then
      raise exception 'Diagnostic rate limit exceeded.' using errcode = '54000';
    end if;
  else
    if (
      select count(*)
      from public.diagnostic_events d
      where d.user_id = actor
        and d.created_at >= now() - interval '1 minute'
    ) >= 60 then
      raise exception 'Diagnostic rate limit exceeded.' using errcode = '54000';
    end if;
  end if;

  if char_length(cleaned_code) = 0 then
    cleaned_code := 'unknown';
  end if;

  insert into public.diagnostic_events (user_id, category, code, detail)
  values (actor, p_category, cleaned_code, safe_detail);
end $$;

revoke all on function public.log_diagnostic_event(text, text, jsonb) from public;
grant execute on function public.log_diagnostic_event(text, text, jsonb) to anon, authenticated;

-- =============================================================================
-- 7. HeroBot Per-IP / Per-User DB Rate Limiter (15 req/min for guests & users)
-- =============================================================================

create table if not exists public.herobot_rate_limits (
  scope_key text not null check (char_length(scope_key) between 1 and 160),
  minute_bucket timestamptz not null,
  request_count integer not null default 1,
  primary key (scope_key, minute_bucket)
);

alter table public.herobot_rate_limits enable row level security;
revoke all on public.herobot_rate_limits from public, anon, authenticated;

create or replace function public.claim_herobot_request(
  p_scope_key text,
  p_max_per_minute integer default 15
) returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  cleaned_key text := left(btrim(coalesce(p_scope_key, 'anon')), 160);
  bucket timestamptz := date_trunc('minute', now());
  requests integer;
begin
  if char_length(cleaned_key) = 0 then
    cleaned_key := 'anon';
  end if;

  delete from public.herobot_rate_limits
  where minute_bucket < now() - interval '10 minutes';

  insert into public.herobot_rate_limits (scope_key, minute_bucket, request_count)
  values (cleaned_key, bucket, 1)
  on conflict (scope_key, minute_bucket)
  do update set request_count = public.herobot_rate_limits.request_count + 1
  returning request_count into requests;

  return requests <= greatest(coalesce(p_max_per_minute, 15), 1);
end $$;

revoke all on function public.claim_herobot_request(text, integer) from public, anon, authenticated;
grant execute on function public.claim_herobot_request(text, integer) to service_role;

-- Ensure trigger functions are never exposed as direct PostgREST RPCs.
revoke execute on function
  public.handle_new_user(),
  public.handle_ejeephero_new_user(),
  public.activate_verified_legacy_account(),
  public.enforce_profile_immutability(),
  public.guard_active_shift(),
  public.normalize_speed_event_insert()
from public, anon, authenticated;

notify pgrst, 'reload schema';
