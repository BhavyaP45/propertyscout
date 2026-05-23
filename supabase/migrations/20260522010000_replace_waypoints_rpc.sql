-- Atomic batch-replace for waypoints. Deletes all existing waypoints for
-- the caller then inserts the new set in a single transaction, so a failed
-- insert can't leave the user with zero waypoints.
create or replace function public.replace_waypoints(
  new_waypoints jsonb
)
returns setof public.waypoints
language plpgsql
security definer
set search_path = public
as $$
begin
  if jsonb_array_length(new_waypoints) > 10 then
    raise exception 'Maximum 10 waypoints allowed';
  end if;

  delete from public.waypoints where user_id = auth.uid();

  return query
    insert into public.waypoints (user_id, label, address, lat, lng, place_type, priority)
    select
      auth.uid(),
      (wp->>'label')::text,
      (wp->>'address')::text,
      (wp->>'lat')::numeric(10,7),
      (wp->>'lng')::numeric(10,7),
      (wp->>'place_type')::text,
      (wp->>'priority')::integer
    from jsonb_array_elements(new_waypoints) as wp
    returning *;
end;
$$;

revoke execute on function public.replace_waypoints(jsonb) from anon;
