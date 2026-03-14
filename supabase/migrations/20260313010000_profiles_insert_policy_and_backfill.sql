drop policy if exists "profiles_insert_own" on public.profiles;

create policy "profiles_insert_own"
  on public.profiles
  for insert
  with check (auth.uid() = id);

insert into public.profiles (id, email, full_name, avatar_url, onboarding_complete)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'),
  coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
  false
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null;
