set local lock_timeout = '5s';

-- 1. Time-limited supervisor service notices (delays, detours, closures)
create table if not exists public.service_notices (
  id uuid primary key default gen_random_uuid(),
  route_id uuid references public.routes(id) on delete set null,
  notice_type text not null check (notice_type in ('delay', 'detour', 'closure')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  cancelled_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint service_notices_window_check check (expires_at > starts_at)
);

alter table public.service_notices enable row level security;
revoke insert, update, delete on public.service_notices from public, anon, authenticated;
grant select on public.service_notices to authenticated;

drop policy if exists service_notices_read on public.service_notices;
create policy service_notices_read on public.service_notices
  for select to authenticated
  using (
    public.is_ejeephero_admin()
    or (
      public.is_approved_esakay_user()
      and cancelled_at is null
      and expires_at > now()
    )
  );

create index if not exists service_notices_active_idx
  on public.service_notices(expires_at desc)
  where cancelled_at is null;

-- 2. Audit logs for supervisor changes and status transitions
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (char_length(btrim(action)) between 1 and 80),
  target_type text not null check (char_length(btrim(target_type)) between 1 and 60),
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.audit_logs enable row level security;
revoke insert, update, delete on public.audit_logs from public, anon, authenticated;
grant select on public.audit_logs to authenticated;

drop policy if exists audit_logs_admin_read on public.audit_logs;
create policy audit_logs_admin_read on public.audit_logs
  for select to authenticated
  using (public.is_ejeephero_admin());

create index if not exists audit_logs_created_idx
  on public.audit_logs(created_at desc);

-- 3. Diagnostic events for failed sign-in, missing GPS, and failed message delivery
create table if not exists public.diagnostic_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  category text not null check (category in ('failed_sign_in', 'missing_gps', 'failed_message_delivery')),
  code text not null check (char_length(btrim(code)) between 1 and 80),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.diagnostic_events enable row level security;
revoke insert, update, delete on public.diagnostic_events from public, anon, authenticated;
grant select on public.diagnostic_events to authenticated;

drop policy if exists diagnostic_events_admin_read on public.diagnostic_events;
create policy diagnostic_events_admin_read on public.diagnostic_events
  for select to authenticated
  using (public.is_ejeephero_admin());

create index if not exists diagnostic_events_created_idx
  on public.diagnostic_events(created_at desc);

-- 4. Incident acknowledgment and resolution timestamps on sos_events
alter table public.sos_events
  add column if not exists acknowledged_at timestamptz,
  add column if not exists dispatched_at timestamptz,
  add column if not exists resolved_at timestamptz;

create or replace function public.supervisor_publish_service_notice(
  p_route_id uuid,
  p_notice_type text,
  p_title text,
  p_body text,
  p_duration_minutes integer
) returns public.service_notices
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := public.current_profile_id();
  cleaned_title text := btrim(coalesce(p_title, ''));
  cleaned_body text := btrim(coalesce(p_body, ''));
  created_row public.service_notices%rowtype;
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;
  if p_notice_type is null or p_notice_type not in ('delay', 'detour', 'closure') then
    raise exception 'Choose delay, detour, or closure.' using errcode = '22023';
  end if;
  if char_length(cleaned_title) = 0 or char_length(cleaned_title) > 120 then
    raise exception 'Enter a short notice title (1 to 120 characters).' using errcode = '22023';
  end if;
  if char_length(cleaned_body) = 0 or char_length(cleaned_body) > 500 then
    raise exception 'Enter notice details (1 to 500 characters).' using errcode = '22023';
  end if;
  if p_duration_minutes is null or p_duration_minutes < 5 or p_duration_minutes > 10080 then
    raise exception 'Duration must be between 5 minutes and 7 days.' using errcode = '22023';
  end if;
  if p_route_id is not null and not exists (select 1 from public.routes r where r.id = p_route_id and r.deleted_at is null) then
    raise exception 'Selected route was not found.' using errcode = '22023';
  end if;

  insert into public.service_notices(route_id, notice_type, title, body, starts_at, expires_at, created_by)
  values (
    p_route_id,
    p_notice_type,
    cleaned_title,
    cleaned_body,
    now(),
    now() + make_interval(mins => p_duration_minutes),
    actor
  )
  returning * into created_row;

  insert into public.audit_logs(actor_id, action, target_type, target_id, details)
  values (
    actor,
    'publish_service_notice',
    'service_notice',
    created_row.id::text,
    jsonb_build_object(
      'notice_type', created_row.notice_type,
      'route_id', created_row.route_id,
      'duration_minutes', p_duration_minutes,
      'title', created_row.title
    )
  );

  return created_row;
end $$;

create or replace function public.supervisor_cancel_service_notice(p_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := public.current_profile_id();
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;
  update public.service_notices
  set cancelled_at = now()
  where id = p_id and cancelled_at is null;

  if found then
    insert into public.audit_logs(actor_id, action, target_type, target_id, details)
    values (actor, 'cancel_service_notice', 'service_notice', p_id::text, '{}'::jsonb);
  end if;
end $$;

create or replace function public.get_fleet_incidents() returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;
  return (
    with recent_resolved as (
      select id from public.sos_events where incident_type is not null and status = 'resolved'
      order by status_updated_at desc, id limit 10
    ), inbox as (
      select id, incident_type, status, created_at, captured_at, status_updated_at,
        acknowledged_at, dispatched_at, resolved_at,
        latitude, longitude, gps_accuracy_meters, vehicle_id, vehicle_body_number, vehicle_plate
      from public.sos_events where incident_type is not null
        and (status <> 'resolved' or id in (select id from recent_resolved))
    )
    select coalesce(jsonb_agg(inbox order by (status = 'resolved'), created_at, id), '[]'::jsonb) from inbox
  );
end $$;

create or replace function public.advance_fleet_incident(p_id uuid, p_next_status text) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := public.current_profile_id();
  previous text := case p_next_status when 'acknowledged' then 'open' when 'dispatched' then 'acknowledged'
    when 'resolved' then 'dispatched' end;
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;
  if previous is null then raise exception 'Choose a valid incident action.' using errcode = '22023'; end if;
  update public.sos_events
  set status = p_next_status,
      status_updated_at = now(),
      status_updated_by = actor,
      acknowledged_at = case when p_next_status = 'acknowledged' then coalesce(acknowledged_at, now()) else acknowledged_at end,
      dispatched_at = case when p_next_status = 'dispatched' then coalesce(dispatched_at, now()) else dispatched_at end,
      resolved_at = case when p_next_status = 'resolved' then coalesce(resolved_at, now()) else resolved_at end
  where id = p_id and incident_type is not null and status = previous;
  if not found and not exists (select 1 from public.sos_events where id = p_id and incident_type is not null and status = p_next_status) then
    raise exception 'The incident changed. Refresh and try again.' using errcode = '40001';
  end if;

  insert into public.audit_logs(actor_id, action, target_type, target_id, details)
  values (actor, 'advance_fleet_incident', 'fleet_incident', p_id::text, jsonb_build_object('status', p_next_status));
end $$;

create or replace function public.get_my_fleet_incidents() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  reporter uuid := public.current_profile_id();
begin
  if reporter is null then
    raise exception 'Sign in required.' using errcode = '42501';
  end if;
  return (
    with mine as (
      select id, incident_type, status, created_at, captured_at, status_updated_at,
        acknowledged_at, dispatched_at, resolved_at,
        latitude, longitude, gps_accuracy_meters, vehicle_id, vehicle_body_number, vehicle_plate
      from public.sos_events
      where user_id = reporter and incident_type is not null
      order by created_at desc, id
      limit 10
    )
    select coalesce(jsonb_agg(mine order by created_at desc, id), '[]'::jsonb) from mine
  );
end $$;

create or replace function public.log_diagnostic_event(
  p_category text,
  p_code text,
  p_detail jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := public.current_profile_id();
  cleaned_code text := left(btrim(coalesce(p_code, 'unknown')), 80);
  safe_detail jsonb := case when jsonb_typeof(p_detail) = 'object' then p_detail else '{}'::jsonb end;
begin
  if p_category is null or p_category not in ('failed_sign_in', 'missing_gps', 'failed_message_delivery') then
    raise exception 'Invalid diagnostic category.' using errcode = '22023';
  end if;
  if actor is null and p_category <> 'failed_sign_in' then
    raise exception 'Sign in required for this diagnostic event.' using errcode = '42501';
  end if;
  if char_length(cleaned_code) = 0 then
    cleaned_code := 'unknown';
  end if;

  insert into public.diagnostic_events(user_id, category, code, detail)
  values (actor, p_category, cleaned_code, safe_detail);
end $$;

create or replace function public.get_supervisor_audit_logs(p_limit integer default 50) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;
  return (
    with recent as (
      select a.id, a.actor_id, p.full_name as actor_name, a.action, a.target_type, a.target_id, a.details, a.created_at
      from public.audit_logs a
      left join public.profiles p on p.id = a.actor_id
      order by a.created_at desc, a.id
      limit lim
    )
    select coalesce(jsonb_agg(recent order by created_at desc, id), '[]'::jsonb) from recent
  );
end $$;

create or replace function public.get_supervisor_diagnostic_events(p_limit integer default 50) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  if public.is_ejeephero_admin() is not true then
    raise exception 'Approved supervisor access required.' using errcode = '42501';
  end if;
  return (
    with recent as (
      select d.id, d.user_id, d.category, d.code, d.detail, d.created_at
      from public.diagnostic_events d
      order by d.created_at desc, d.id
      limit lim
    )
    select coalesce(jsonb_agg(recent order by created_at desc, id), '[]'::jsonb) from recent
  );
end $$;

revoke all on function
  public.supervisor_publish_service_notice(uuid, text, text, text, integer),
  public.supervisor_cancel_service_notice(uuid),
  public.get_my_fleet_incidents(),
  public.log_diagnostic_event(text, text, jsonb),
  public.get_supervisor_audit_logs(integer),
  public.get_supervisor_diagnostic_events(integer)
  from public, anon;

grant execute on function
  public.supervisor_publish_service_notice(uuid, text, text, text, integer),
  public.supervisor_cancel_service_notice(uuid),
  public.get_my_fleet_incidents(),
  public.get_supervisor_audit_logs(integer),
  public.get_supervisor_diagnostic_events(integer)
  to authenticated;

grant execute on function public.log_diagnostic_event(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
