-- Function: auto-create profile on new user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url, onboarding_complete)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url',
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Trigger: fire after insert on auth.users
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Backfill users who authenticated before trigger was fixed
insert into public.profiles (id, email, full_name, avatar_url, onboarding_complete)
select
  id,
  email,
  raw_user_meta_data->>'full_name',
  raw_user_meta_data->>'avatar_url',
  false
from auth.users
where id not in (select id from public.profiles)
on conflict (id) do nothing;

-- ── PROFILES ──────────────────────────────────────────────────────
alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Service role can insert profiles" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;

create policy "Users can view own profile"
  on public.profiles
  for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles
  for update
  using (auth.uid() = id);

-- ── WAYPOINTS ─────────────────────────────────────────────────────
alter table public.waypoints enable row level security;

drop policy if exists "Users can view own waypoints" on public.waypoints;
drop policy if exists "Users can insert own waypoints" on public.waypoints;
drop policy if exists "Users can update own waypoints" on public.waypoints;
drop policy if exists "Users can delete own waypoints" on public.waypoints;
drop policy if exists "waypoints_select_own" on public.waypoints;
drop policy if exists "waypoints_insert_own" on public.waypoints;
drop policy if exists "waypoints_update_own" on public.waypoints;
drop policy if exists "waypoints_delete_own" on public.waypoints;

create policy "Users can view own waypoints"
  on public.waypoints
  for select
  using (auth.uid() = user_id);

create policy "Users can insert own waypoints"
  on public.waypoints
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update own waypoints"
  on public.waypoints
  for update
  using (auth.uid() = user_id);

create policy "Users can delete own waypoints"
  on public.waypoints
  for delete
  using (auth.uid() = user_id);
