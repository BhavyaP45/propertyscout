alter table public.profiles
add column if not exists preference_tags text[] default '{}';
