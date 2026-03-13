create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  onboarding_complete boolean not null default false,
  raw_preference_text text,
  processed_factors jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.waypoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null,
  address text not null,
  lat numeric(10, 7) not null,
  lng numeric(10, 7) not null,
  place_type text not null check (place_type in ('work', 'school', 'medical', 'family', 'other')),
  priority integer not null check (priority >= 1 and priority <= 5),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute procedure public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.waypoints enable row level security;

create policy "profiles_select_own"
  on public.profiles
  for select
  using (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "waypoints_select_own"
  on public.waypoints
  for select
  using (auth.uid() = user_id);

create policy "waypoints_insert_own"
  on public.waypoints
  for insert
  with check (auth.uid() = user_id);

create policy "waypoints_update_own"
  on public.waypoints
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "waypoints_delete_own"
  on public.waypoints
  for delete
  using (auth.uid() = user_id);
