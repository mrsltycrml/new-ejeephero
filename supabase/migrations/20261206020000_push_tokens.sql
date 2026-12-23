set local lock_timeout = '5s';

create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now()
);

alter table public.push_tokens enable row level security;
revoke insert, update, delete on public.push_tokens from public, anon, authenticated;
grant select on public.push_tokens to authenticated;

drop policy if exists push_tokens_owner_read on public.push_tokens;
create policy push_tokens_owner_read on public.push_tokens
  for select to authenticated
  using (user_id = public.current_profile_id());

create index if not exists push_tokens_user_idx
  on public.push_tokens(user_id);

create or replace function public.register_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  owner_id uuid := public.current_profile_id();
  cleaned text := btrim(coalesce(p_token, ''));
begin
  if owner_id is null or public.is_approved_esakay_user() is not true then
    raise exception 'Approved account required.' using errcode = '42501';
  end if;
  if p_platform is null or p_platform not in ('ios', 'android', 'web') then
    raise exception 'Invalid device platform.' using errcode = '22023';
  end if;
  if cleaned !~ '^Expo(nent)?PushToken\[[^\]\s]+\]$' then
    raise exception 'Invalid Expo push token.' using errcode = '22023';
  end if;

  insert into public.push_tokens(user_id, expo_push_token, platform, updated_at)
  values (owner_id, cleaned, p_platform, now())
  on conflict (expo_push_token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        updated_at = now();
end $$;

create or replace function public.unregister_push_token(p_token text) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  owner_id uuid := public.current_profile_id();
begin
  if owner_id is null then return; end if;
  delete from public.push_tokens
  where user_id = owner_id and expo_push_token = btrim(coalesce(p_token, ''));
end $$;

revoke all on function
  public.register_push_token(text, text),
  public.unregister_push_token(text)
  from public, anon;

grant execute on function
  public.register_push_token(text, text),
  public.unregister_push_token(text)
  to authenticated;

notify pgrst, 'reload schema';
