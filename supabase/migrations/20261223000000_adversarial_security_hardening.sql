set local lock_timeout = '5s';

-- =============================================================================
-- Adversarial Security & Reliability Hardening Migration (2026-12-23)
-- 1. Guard suspend_after_confirmed_trip_violations against admins & TEST-* units
-- 2. Replace global anon SOS rate limit with per-IP hashed rate limiting
-- 3. Restrict direct speed_events INSERT to supervisors (trigger is sole driver writer)
-- 4. Parameterized get_driver_safety_report_cards(p_period) aligned to -15 pts
-- 5. Shift-bounded ingest_buffered_positions RPC for offline telemetry backfill
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Admin Self-Lockout DB Guard (P0-4)
-- -----------------------------------------------------------------------------
create or replace function public.suspend_after_confirmed_trip_violations()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if new.status <> 'confirmed' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'confirmed' then
    return new;
  end if;
  if upper(btrim(coalesce(new.body_number, ''))) like 'TEST-%' then
    return new;
  end if;

  if (
    select count(*)
    from public.trip_violations tv
    where tv.driver_id = new.driver_id
      and tv.status = 'confirmed'
      and upper(btrim(coalesce(tv.body_number, ''))) not like 'TEST-%'
  ) >= 3 then
    update public.profiles
    set status = 'suspended', is_approved = false
    where id = new.driver_id
      and status = 'approved'
      and role = 'driver'
      and coalesce(is_admin, false) = false;
  end if;

  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Per-IP Anonymous Guest SOS Rate Limiting (P0-7)
-- -----------------------------------------------------------------------------
alter table public.sos_events
  add column if not exists client_ip_hash text;

create index if not exists sos_events_client_ip_hash_created_idx
  on public.sos_events (client_ip_hash, created_at desc)
  where client_ip_hash is not null;

create or replace function public.report_commuter_sos(
  p_request_id uuid,
  p_incident_type text,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy double precision default null,
  p_vehicle_body text default null,
  p_vehicle_plate text default null,
  p_notes text default null
)
returns jsonb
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
  hdrs jsonb := null;
  raw_ip text := null;
  caller_ip_hash text := null;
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

  -- Derive a non-reversible caller IP hash from PostgREST request headers for per-IP guest throttling.
  begin
    hdrs := nullif(current_setting('request.headers', true), '')::jsonb;
    raw_ip := nullif(btrim(coalesce(hdrs->>'cf-connecting-ip', '')), '');
    if raw_ip is null then
      raw_ip := nullif(btrim(split_part(coalesce(hdrs->>'x-forwarded-for', ''), ',', 1)), '');
    end if;
    if raw_ip is not null then
      caller_ip_hash := md5('ejeephero-sos-v1:' || raw_ip);
    end if;
  exception when others then
    caller_ip_hash := null;
  end;

  -- Serialize checks per authenticated user or per anonymous caller IP hash.
  perform pg_advisory_xact_lock(
    hashtextextended(coalesce(reporter::text, 'anon_ip:' || coalesce(caller_ip_hash, 'unknown')), 512)
  );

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
    if caller_ip_hash is not null then
      if (
        select count(*)
        from public.sos_events e
        where e.user_id is null
          and e.client_ip_hash = caller_ip_hash
          and e.created_at >= now() - interval '1 minute'
      ) >= 5 then
        raise exception 'Too many recent emergency reports from this device. Call 911 or Makati Command Center (02) 8870-1923 directly.'
          using errcode = '54000';
      end if;
    else
      if (
        select count(*)
        from public.sos_events e
        where e.user_id is null
          and e.client_ip_hash is null
          and e.created_at >= now() - interval '1 minute'
      ) >= 15 then
        raise exception 'Too many recent emergency reports. Call 911 or Makati Command Center (02) 8870-1923 directly.'
          using errcode = '54000';
      end if;
    end if;

    -- High global safety ceiling to protect supervisor inbox from distributed floods without breaking normal guest use.
    if (
      select count(*)
      from public.sos_events e
      where e.user_id is null
        and e.created_at >= now() - interval '1 minute'
    ) >= 60 then
      raise exception 'Emergency inbox is experiencing unusually high volume. Call 911 or Makati Command Center (02) 8870-1923 directly.'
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
    notes,
    client_ip_hash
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
    cleaned_notes,
    case when reporter is null then caller_ip_hash else null end
  )
  returning * into created_row;

  return jsonb_build_object('id', created_row.id, 'status', created_row.status);
end $$;

revoke all on function public.report_commuter_sos(uuid, text, double precision, double precision, double precision, text, text, text) from public;
grant execute on function public.report_commuter_sos(uuid, text, double precision, double precision, double precision, text, text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Authoritative Overspeed Policy (P0-6)
-- Postgres detect_speeding_position() trigger is the sole writer for driver speed_events.
-- Admins retain INSERT permission for the Supervisor QA Test Lab (TEST-01).
-- -----------------------------------------------------------------------------
drop policy if exists speed_driver_or_ops_insert on public.speed_events;
drop policy if exists speed_ops_insert_only on public.speed_events;
create policy speed_ops_insert_only on public.speed_events
  for insert to authenticated
  with check (public.is_ejeephero_admin());

-- -----------------------------------------------------------------------------
-- 4. Parameterized Server Safety Scorecards RPC (P1-5, aligned to -15 pts & Asia/Manila)
-- -----------------------------------------------------------------------------
create or replace function public.get_driver_safety_report_cards(p_period text)
returns table (
  driver_id uuid,
  driver_name text,
  email text,
  driver_status text,
  speed_event_count bigint,
  speed_deductions integer,
  confirmed_trip_cuts bigint,
  pending_trip_cuts bigint,
  trip_cut_deductions integer,
  total_deductions integer,
  score integer
)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  with bounds as (
    select case lower(coalesce(p_period, '30d'))
      when 'today' then date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
      when '7d' then now() - interval '7 days'
      when '30d' then now() - interval '30 days'
      when 'all' then null::timestamptz
      else now() - interval '30 days'
    end as since_ts
  )
  select
    p.id as driver_id,
    coalesce(nullif(trim(p.full_name), ''), p.email, 'Unnamed Driver') as driver_name,
    p.email,
    p.status as driver_status,
    coalesce(s.event_count, 0)::bigint as speed_event_count,
    coalesce(s.deductions, 0)::integer as speed_deductions,
    coalesce(t.confirmed_count, 0)::bigint as confirmed_trip_cuts,
    coalesce(t.pending_count, 0)::bigint as pending_trip_cuts,
    (coalesce(t.confirmed_count, 0) * 15)::integer as trip_cut_deductions,
    (coalesce(s.deductions, 0) + coalesce(t.confirmed_count, 0) * 15)::integer as total_deductions,
    greatest(0, least(100, round(100 - coalesce(s.deductions, 0) - coalesce(t.confirmed_count, 0) * 15)))::integer as score
  from public.profiles p
  cross join bounds b
  left join lateral (
    select
      count(*) as event_count,
      coalesce(sum(case when coalesce(e.score_deduction, 0) > 0 then e.score_deduction else 5 end), 0) as deductions
    from public.speed_events e
    where e.driver_id = p.id
      and upper(btrim(coalesce(e.body_number, ''))) not like 'TEST-%'
      and (b.since_ts is null or e.created_at >= b.since_ts)
  ) s on true
  left join lateral (
    select
      count(*) filter (where v.status = 'confirmed') as confirmed_count,
      count(*) filter (where v.status = 'pending_review') as pending_count
    from public.trip_violations v
    where v.driver_id = p.id
      and upper(btrim(coalesce(v.body_number, ''))) not like 'TEST-%'
      and (b.since_ts is null or v.created_at >= b.since_ts)
  ) t on true
  where p.role = 'driver'
    and public.is_ejeephero_admin()
  order by score desc, driver_name asc;
$$;

revoke all on function public.get_driver_safety_report_cards(text) from public, anon;
grant execute on function public.get_driver_safety_report_cards(text) to authenticated;

-- Keep legacy 0-arg RPC aligned on -15 pts and TEST-% exclusion.
create or replace function public.get_driver_safety_report_cards()
returns table (
  driver_id uuid,
  driver_name text,
  driver_status text,
  speed_events_30d bigint,
  confirmed_route_cuts_30d bigint,
  confirmed_route_cuts_total bigint,
  score integer
)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  select
    p.id,
    coalesce(nullif(trim(p.full_name), ''), p.email, 'Driver') as driver_name,
    p.status,
    coalesce(s.event_count, 0),
    coalesce(t.recent_count, 0),
    coalesce(t.total_count, 0),
    greatest(0, least(100, round(100 - coalesce(s.deductions, 0) - coalesce(t.recent_count, 0) * 15)))::integer as score
  from public.profiles p
  left join lateral (
    select
      count(*) as event_count,
      coalesce(sum(case when coalesce(e.score_deduction, 0) > 0 then e.score_deduction else 5 end), 0) as deductions
    from public.speed_events e
    where e.driver_id = p.id
      and upper(btrim(coalesce(e.body_number, ''))) not like 'TEST-%'
      and e.created_at >= now() - interval '30 days'
  ) s on true
  left join lateral (
    select
      count(*) filter (where v.status = 'confirmed' and v.created_at >= now() - interval '30 days') as recent_count,
      count(*) filter (where v.status = 'confirmed') as total_count
    from public.trip_violations v
    where v.driver_id = p.id
      and upper(btrim(coalesce(v.body_number, ''))) not like 'TEST-%'
  ) t on true
  where p.role = 'driver'
    and public.is_ejeephero_admin()
  order by score asc, driver_name asc;
$$;

revoke all on function public.get_driver_safety_report_cards() from public, anon;
grant execute on function public.get_driver_safety_report_cards() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Shift-Bounded Offline Buffered Position Backfill RPC (P0-1)
-- -----------------------------------------------------------------------------
create or replace function public.ingest_buffered_positions(
  p_vehicle_id uuid,
  p_points jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_row public.vehicles%rowtype;
  pt jsonb;
  v_lat double precision;
  v_lng double precision;
  v_speed double precision;
  v_heading double precision;
  v_accuracy double precision;
  v_captured timestamptz;
  v_earliest timestamptz;
  v_latest timestamptz := now() + interval '15 seconds';
  v_inserted integer := 0;
begin
  if not (public.is_esakay_driver() or public.is_ejeephero_admin()) then
    raise exception 'Approved driver or supervisor access required.' using errcode = '42501';
  end if;

  if p_vehicle_id is null or p_points is null or jsonb_typeof(p_points) <> 'array' then
    raise exception 'Valid vehicle ID and JSON array of points are required.' using errcode = '22023';
  end if;

  select * into v_row
  from public.vehicles
  where id = p_vehicle_id
    and is_active = true
    and ended_at is null
    and (
      driver_id = public.current_profile_id()
      or (public.is_ejeephero_admin() and upper(btrim(coalesce(body_number, ''))) = 'TEST-01')
    );

  if v_row.id is null then
    raise exception 'Active shift not found or not owned by caller.' using errcode = '42501';
  end if;

  v_earliest := greatest(v_row.created_at, now() - interval '15 minutes');

  for pt in
    select value from jsonb_array_elements(p_points) limit 60
  loop
    begin
      v_lat := (pt->>'latitude')::double precision;
      v_lng := (pt->>'longitude')::double precision;
      v_speed := case
        when pt ? 'speed' and nullif(btrim(coalesce(pt->>'speed', '')), '') is not null
             and (pt->>'speed')::double precision <> 'NaN'::double precision
             and (pt->>'speed')::double precision <> 'Infinity'::double precision
             and (pt->>'speed')::double precision <> '-Infinity'::double precision
          then greatest(0, least(130, (pt->>'speed')::double precision))
        else 0
      end;
      v_heading := case
        when pt ? 'heading' and nullif(btrim(coalesce(pt->>'heading', '')), '') is not null
             and (pt->>'heading')::double precision <> 'NaN'::double precision
             and (pt->>'heading')::double precision <> 'Infinity'::double precision
             and (pt->>'heading')::double precision <> '-Infinity'::double precision
          then ((((pt->>'heading')::numeric % 360) + 360) % 360)::double precision
        else null
      end;
      v_accuracy := case
        when pt ? 'accuracy' and nullif(btrim(coalesce(pt->>'accuracy', '')), '') is not null
          then (pt->>'accuracy')::double precision
        else null
      end;
      v_captured := coalesce((pt->>'captured_at')::timestamptz, (pt->>'timestamp')::timestamptz);

      if v_accuracy is not null and (v_accuracy < 0 or v_accuracy > 5000 or v_accuracy = 'NaN'::double precision) then
        v_accuracy := null;
      end if;

      if v_lat is not null and v_lng is not null
         and v_lat between -90 and 90
         and v_lng between -180 and 180
         and v_lat <> 'NaN'::double precision
         and v_lng <> 'NaN'::double precision
         and v_captured is not null
         and v_captured between v_earliest and v_latest
      then
        insert into public.vehicle_positions (
          vehicle_id, latitude, longitude, speed, heading, accuracy, timestamp, captured_at
        )
        values (
          v_row.id, v_lat, v_lng, v_speed, v_heading, v_accuracy, v_captured, v_captured
        );
        v_inserted := v_inserted + 1;
      end if;
    exception when others then
      -- Skip malformed individual entries while continuing valid batch backfill.
      continue;
    end;
  end loop;

  return v_inserted;
end $$;

revoke all on function public.ingest_buffered_positions(uuid, jsonb) from public, anon;
grant execute on function public.ingest_buffered_positions(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
