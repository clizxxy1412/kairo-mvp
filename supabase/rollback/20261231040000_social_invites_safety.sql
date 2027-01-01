-- Goes back to the version before supabase/migrations/20261231040000_social_invites_safety.sql.
-- Signups open again and the checks stop. Likes, invites, the waitlist, reports and
-- the log stay in their tables, unused, and running the migration again picks them up.
begin;
drop trigger if exists check_invite on auth.users;
drop trigger if exists profile_needs_invite on public.profiles;
drop trigger if exists reported on public.reports;
drop trigger if exists words_ok on public.posts;
drop trigger if exists words_ok on public.comments;
drop trigger if exists words_ok on public.messages;
drop trigger if exists words_ok on public.profiles;
drop trigger if exists words_ok on public.chats;
-- A post that was hidden while someone looked at it stays hidden: only its owner may see it.
update public.posts set visibility = 'private' where held;
drop policy if exists "see posts" on public.posts;
create policy "see posts" on public.posts for select to authenticated
  using (user_id = auth.uid()
    or (visibility = 'friends' and private.are_friends(user_id, auth.uid())));
drop policy if exists "report" on public.reports;
create policy "report" on public.reports for insert to authenticated with check (reporter = auth.uid());
drop policy if exists "admins see reported media" on storage.objects;
drop policy if exists "admins remove reported media" on storage.objects;
create or replace function public.crew() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'profile', jsonb_build_object('id', p.id, 'username', p.username, 'name', p.name,
                                  'bio', p.bio, 'avatar_path', p.avatar_path),
    'splits', (select coalesce(jsonb_agg(jsonb_build_object('from', s.effective_from, 'days', to_jsonb(s.days))
                 order by s.effective_from), '[]') from public.splits s where s.user_id = p.id),
    'trained', (select coalesce(jsonb_agg(distinct d.day), '[]') from (
                  select o.local_date as day from public.posts o where o.user_id = p.id and not o.daily
                  union select c.local_date from public.clips c where c.user_id = p.id and c.counts) d
                 where d.day > current_date - 730),
    'streak', private.streak_of(p.id),
    'live', (select jsonb_build_object('workout', l.workout, 'started_at', l.started_at)
               from public.live_sessions l
               where l.user_id = p.id and l.started_at > now() - interval '4 hours'),
    'nudged', exists (select 1 from public.nudges n where n.from_user = auth.uid()
               and n.to_user = p.id and n.day = (now() at time zone 'utc')::date)
  )), '[]')
  from public.profiles p
  where p.id = auth.uid() or private.are_friends(p.id, auth.uid())
$$;
drop function if exists public.i_am_here, public.app_status, public.check_invite, public.join_waitlist, public.use_invite, public.my_access,
  public.admin_home, public.admin_handle, public.admin_unpause, public.admin_require_invites, public.admin_campaign,
  public.admin_stop_campaign, public.admin_release;
create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 4 $$;
commit;
notify pgrst, 'reload schema';
