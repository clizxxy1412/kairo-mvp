-- Undoes supabase/migrations/20270102020000_creators_discover.sql. Run by hand in the SQL Editor.
-- Deletes nothing. Posts that were public are then seen by their owner only, until they
-- choose friends again. Creator requests and the new columns stay, unused.
begin;
update private.config set value = 0 where key = 'discover';
drop policy if exists "see posts" on public.posts;
create policy "see posts" on public.posts for select to authenticated
  using (user_id = auth.uid()
    or (visibility = 'friends' and not held and private.are_friends(user_id, auth.uid())));
drop policy if exists "see props" on public.props;
create policy "see props" on public.props for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id) and not private.is_blocked(user_id, auth.uid()));
drop policy if exists "see comments" on public.comments;
create policy "see comments" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id)
    and not private.is_blocked(user_id, auth.uid()));
drop policy if exists "comment" on public.comments;
create policy "comment" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id));
drop function if exists public.my_creator, public.apply_creator, public.discover, public.saw_discover, public.hide_creator, public.hidden_creators,
  public.admin_creators, public.admin_creator;

create or replace function public.marks(person uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('premium', x.premium and x.show_badge, 'verified', x.verified,
      'look', case when x.premium then x.look else 'plain' end)), '{}')
  from (select p.id, private.is_premium(p.id) as premium, coalesce(s.show_badge, true) as show_badge, coalesce(s.look, 'plain') as look,
      exists (select 1 from private.verified v where v.user_id = p.id) as verified
    from public.profiles p left join public.settings s on s.user_id = p.id
    where p.id = auth.uid() or private.are_friends(p.id, auth.uid())
      or (p.id = person and private.is_member(auth.uid()) and not private.is_blocked(p.id, auth.uid()))) x
  where x.premium or x.verified
$$;

create or replace function public.admin_switch(what text, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if what not in ('premium', 'ads') then raise exception 'Unknown switch'; end if;
  update private.config set value = yes::int where key = what;
  insert into private.moderation_log (admin, action, detail) values (auth.uid(), 'switch', jsonb_build_object('what', what, 'on', yes));
end $$;

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 7 $$;
commit;
notify pgrst, 'reload schema';
