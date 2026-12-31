-- Goes back to the version before supabase/migrations/20261231030000_daily_video.sql.
-- Nothing anyone saved is removed: the clips, settings and repairs stay in their
-- tables, unused, and running the migration again picks them up.
begin;
create or replace function public.crew() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'profile', jsonb_build_object('id', p.id, 'username', p.username, 'name', p.name,
                                  'bio', p.bio, 'avatar_path', p.avatar_path),
    'splits', (select coalesce(jsonb_agg(jsonb_build_object('from', s.effective_from, 'days', to_jsonb(s.days))
                 order by s.effective_from), '[]') from public.splits s where s.user_id = p.id),
    'trained', (select coalesce(jsonb_agg(distinct o.local_date), '[]') from public.posts o
                 where o.user_id = p.id and o.local_date > current_date - 730),
    'live', (select jsonb_build_object('workout', l.workout, 'started_at', l.started_at)
               from public.live_sessions l
               where l.user_id = p.id and l.started_at > now() - interval '4 hours'),
    'nudged', exists (select 1 from public.nudges n where n.from_user = auth.uid()
               and n.to_user = p.id and n.day = (now() at time zone 'utc')::date)
  )), '[]')
  from public.profiles p
  where p.id = auth.uid() or private.are_friends(p.id, auth.uid())
$$;
drop function if exists public.post_daily, public.my_streak, public.repair_streak;
create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 3 $$;
commit;
