-- Index on waypoints.user_id — every query filters by this column.
-- Covers SELECT, UPDATE, DELETE, and the count check. Composite
-- with created_at to also satisfy the common ORDER BY created_at ASC.
create index concurrently if not exists idx_waypoints_user_id_created
  on public.waypoints (user_id, created_at);
