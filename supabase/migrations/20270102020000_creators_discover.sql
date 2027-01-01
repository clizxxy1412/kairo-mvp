-- Creators, and Discover: the one place where a post can reach people who are not friends.
--
-- Starts switched off: private.config 'discover' is 0, and while it is 0 a public post
-- is seen by nobody new. It only adds things, changes no existing row, and is safe to
-- run more than once. To go back, run supabase/rollback/20270102020000_creators_discover.sql.
begin;

insert into private.config (key, value) values ('discover', 0) on conflict do nothing;

---------------------------------------------------------------- creators

create table if not exists private.creators (
  user_id    uuid primary key references public.profiles on delete cascade,
  about      text not null check (char_length(about) between 10 and 300),
  link       text not null default '' check (link = '' or (link ~ '^https://' and char_length(link) <= 200)),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'removed')),
  asked_at   timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);

create or replace function private.is_creator(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.config_of('discover') = 1 and exists (select 1 from private.creators c where c.user_id = who and c.status = 'approved')
    and not exists (select 1 from private.paused x where x.user_id = who)
$$;
-- Whether someone who is not a friend may open what this creator made public.
create or replace function private.on_discover(creator uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_creator(creator) and private.is_member(viewer) and not private.is_blocked(creator, viewer)
$$;

create or replace function public.my_creator() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', private.config_of('discover') = 1, 'status', coalesce(c.status, 'none'),
      'again_at', case when c.status = 'declined' then c.decided_at + interval '30 days' end)
  from (select 1) one left join private.creators c on c.user_id = auth.uid()
$$;
create or replace function public.apply_creator(about text, link text, adult boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); old private.creators;
begin
  if not private.is_member(me) then raise exception 'Finish setting up first'; end if;
  if private.config_of('discover') <> 1 then raise exception 'Creator accounts are not open yet'; end if;
  if not private.is_premium(me) then raise exception 'Creator accounts come with Premium'; end if;
  if adult is not true then raise exception 'Creators need to be 18 or older'; end if;
  if char_length(trim(about)) not between 10 and 300 then raise exception 'Tell us a little more, in up to 300 characters'; end if;
  if trim(link) <> '' and (trim(link) !~ '^https://' or char_length(trim(link)) > 200) then raise exception 'The link has to start with https://'; end if;
  select * into old from private.creators c where c.user_id = me for update;
  if old.status in ('approved', 'removed') or (old.status = 'declined' and old.decided_at > now() - interval '30 days') then
    raise exception 'You cannot ask again right now';
  end if;
  insert into private.creators as c (user_id, about, link) values (me, trim(apply_creator.about), trim(apply_creator.link))
    on conflict (user_id) do update set about = excluded.about, link = excluded.link, status = 'pending', asked_at = now(), decided_at = null, decided_by = null;
end $$;

---------------------------------------------------------------- public posts

alter table public.posts drop constraint if exists posts_visibility_check;
alter table public.posts add constraint posts_visibility_check check (visibility in ('friends', 'private', 'public'));
-- Someone paid for it, or gave something for it. Shown wherever the post is.
alter table public.posts add column if not exists paid boolean not null default false;
alter table public.posts add column if not exists partner text not null default '' check (char_length(partner) <= 40);
grant update (paid, partner) on public.posts to authenticated;

-- Going public is for approved creators with Premium. A post that is already public
-- stays so when Premium ends, and comes back down when the creator account is removed.
create or replace function private.check_public() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.paid then new.partner := ''; end if;
  new.partner := trim(new.partner);
  if new.visibility = 'public' and (tg_op = 'INSERT' or old.visibility <> 'public')
     and not (private.is_creator(new.user_id) and private.is_premium(new.user_id)) then
    raise exception 'Only approved creators with Premium can post to Discover';
  end if;
  return new;
end $$;
create or replace trigger public_ok before insert or update of visibility, paid, partner on public.posts for each row execute function private.check_public();
create or replace trigger words_ok before insert or update of caption, workout, media_path, partner on public.posts for each row execute function private.check_words('caption', 'workout', 'partner');

drop policy if exists "see posts" on public.posts;
create policy "see posts" on public.posts for select to authenticated
  using (user_id = auth.uid() or (not held and (
    (visibility in ('friends', 'public') and private.are_friends(user_id, auth.uid()))
    or (visibility = 'public' and private.on_discover(user_id, auth.uid())))));

-- Strangers see a public post and how many props it has. Who gave them is shown only to
-- the creator and to friends of whoever gave it, and comments stay between the creator
-- and their own friends, also the ones written before the post went public.
create or replace function private.may_see_prop(post uuid, giver uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = post
    and (p.visibility <> 'public' or auth.uid() in (p.user_id, giver) or private.are_friends(giver, auth.uid())))
$$;
create or replace function private.may_talk(post uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = post and (p.user_id = auth.uid() or private.are_friends(p.user_id, auth.uid())))
$$;
create or replace function private.props_on(post uuid) returns int
language sql stable security definer set search_path = '' as $$ select count(*)::int from public.props r where r.post_id = post $$;
drop policy if exists "see props" on public.props;
create policy "see props" on public.props for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id) and not private.is_blocked(user_id, auth.uid()) and private.may_see_prop(post_id, user_id));
drop policy if exists "see comments" on public.comments;
create policy "see comments" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id) and not private.is_blocked(user_id, auth.uid()) and private.may_talk(post_id));
drop policy if exists "comment" on public.comments;
create policy "comment" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id) and private.may_talk(post_id));

create or replace view public.post_cards with (security_invoker = true) as
  select p.id, p.user_id, p.kind, p.media_path, p.cover_path, p.workout, p.caption, p.duration_s,
    p.visibility, p.local_date, p.created_at,
    a.username, a.name, a.avatar_path,
    case when p.visibility = 'public' then private.props_on(p.id) else (select count(*) from public.props r where r.post_id = p.id)::int end as prop_count,
    (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
    exists (select 1 from public.props r where r.post_id = p.id and r.user_id = auth.uid()) as propped,
    p.daily, p.music, p.held, p.paid, p.partner
  from public.posts p join public.profiles a on a.id = p.user_id
  where not exists (select 1 from public.reports x where x.post_id = p.id and x.reporter = auth.uid());

-- The creator's inbox only hears about props from friends. The rest is a number on the post.
create or replace function private.on_prop() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  if tg_op = 'DELETE' then
    delete from public.notifications
      where type = 'prop' and post_id = old.post_id and actor_id = old.user_id;
    return old;
  end if;
  select * into p from public.posts where id = new.post_id;
  if p.user_id <> new.user_id and (p.visibility <> 'public' or private.are_friends(p.user_id, new.user_id)) then
    insert into public.notifications (user_id, actor_id, type, post_id)
      values (p.user_id, new.user_id, 'prop', new.post_id);
  end if;
  return new;
end $$;

---------------------------------------------------------------- Discover

alter table public.settings add column if not exists show_discover boolean not null default true;
create table if not exists private.hidden_creators (
  user_id uuid not null references auth.users on delete cascade,
  creator uuid not null references auth.users on delete cascade,
  primary key (user_id, creator)
);
-- Which public posts someone was shown, so new ones come first and props can be compared fairly.
create table if not exists private.discover_seen (
  post_id uuid not null references public.posts on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (post_id, user_id)
);
create or replace function private.words_in(said text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct w), '{}') from regexp_split_to_table(lower(coalesce(said, '')), '[^[:alnum:]]+') w where char_length(w) > 2
$$;

-- The order of Discover. Nothing about anyone's body, weight or looks is known here or used.
--   fresh      halves about every five days
--   quality    props per person who was shown it, careful with small numbers
--   relevance  the same focus words you used lately, or a creator you gave props before
--   premium    a small plus, never enough to beat a better post on its own
--   and less for what you already saw, and for the second and third post by one creator
create or replace function public.discover() returns uuid[]
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as id, private.words_in((select string_agg(o.workout, ' ') from public.posts o
      where o.user_id = auth.uid() and o.created_at > now() - interval '30 days')) as words),
  found as (
    select p.id, p.user_id, p.created_at,
      exp(-extract(epoch from now() - p.created_at) / 604800)
      * (0.3 + least(1, (private.props_on(p.id) + 1)::numeric / ((select count(*) from private.discover_seen s where s.post_id = p.id) + 6)))
      * (1 + case when private.words_in(p.workout || ' ' || c.about) && me.words then 0.5 else 0 end
           + case when exists (select 1 from public.props r join public.posts q on q.id = r.post_id where r.user_id = me.id and q.user_id = p.user_id and q.id <> p.id) then 0.3 else 0 end)
      * case when private.is_premium(p.user_id) then 1.1 else 1 end
      * case when exists (select 1 from private.discover_seen s where s.post_id = p.id and s.user_id = me.id) then 0.4 else 1 end as score
    from me join public.posts p on p.visibility = 'public' and not p.held and p.user_id <> me.id and p.created_at > now() - interval '60 days'
      join private.creators c on c.user_id = p.user_id
    where private.on_discover(p.user_id, me.id)
      and not exists (select 1 from public.settings s where s.user_id = me.id and not s.show_discover)
      and not exists (select 1 from private.hidden_creators h where h.user_id = me.id and h.creator = p.user_id)
      and not exists (select 1 from public.reports x where x.post_id = p.id and x.reporter = me.id)),
  spread as (select id, created_at, score * power(0.6, row_number() over (partition by user_id order by score desc, created_at desc) - 1) as score from found)
  select coalesce(array_agg(id order by score desc, created_at desc), '{}') from (select * from spread order by score desc, created_at desc limit 50) x
$$;
create or replace function public.saw_discover(post uuid) returns void
language sql security definer set search_path = '' as $$
  insert into private.discover_seen (post_id, user_id) select p.id, auth.uid() from public.posts p
    where p.id = post and p.visibility = 'public' and p.user_id <> auth.uid() and private.on_discover(p.user_id, auth.uid()) on conflict do nothing
$$;
create or replace function public.hide_creator(who uuid, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if yes then insert into private.hidden_creators (user_id, creator) select auth.uid(), p.id from public.profiles p where p.id = who on conflict do nothing;
  else delete from private.hidden_creators h where h.user_id = auth.uid() and h.creator = who; end if;
end $$;
create or replace function public.hidden_creators() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'name', p.name, 'bio', p.bio, 'avatar_path', p.avatar_path) order by p.name), '[]')
  from private.hidden_creators h join public.profiles p on p.id = h.creator where h.user_id = auth.uid()
$$;

-- As before, and whether someone is a creator, so their page can show what they made public.
create or replace function public.marks(person uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('premium', x.premium and x.show_badge, 'verified', x.verified, 'creator', x.creator,
      'look', case when x.premium then x.look else 'plain' end)), '{}')
  from (select p.id, private.is_premium(p.id) as premium, private.is_creator(p.id) as creator, coalesce(s.show_badge, true) as show_badge, coalesce(s.look, 'plain') as look,
      exists (select 1 from private.verified v where v.user_id = p.id) as verified
    from public.profiles p left join public.settings s on s.user_id = p.id
    where p.id = auth.uid() or private.are_friends(p.id, auth.uid())
      or (p.id = person and private.is_member(auth.uid()) and not private.is_blocked(p.id, auth.uid()))) x
  where x.premium or x.verified or x.creator
$$;

alter table private.events drop constraint if exists events_event_check;
alter table private.events add constraint events_event_check check (event in ('open', 'paywall', 'buy_tap', 'invite_sent', 'ad_seen', 'ad_tap', 'discover'));
alter table private.events drop constraint if exists events_detail_check;
alter table private.events add constraint events_detail_check check (detail in ('', 'settings', 'track', 'export', 'first_video', 'repair', 'look', 'library', 'badge', 'creator'));

---------------------------------------------------------------- for admins

create or replace function public.admin_creators() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return jsonb_build_object('on', private.config_of('discover') = 1,
    'visitors_week', (select count(distinct e.user_id) from private.events e where e.event = 'discover' and e.day > current_date - 7),
    'public_posts', (select count(*) from public.posts p where p.visibility = 'public'),
    'creators', (select coalesce(jsonb_agg(jsonb_build_object('status', c.status, 'about', c.about, 'link', c.link, 'asked_at', c.asked_at, 'premium', private.is_premium(c.user_id),
        'person', jsonb_build_object('id', p.id, 'username', p.username, 'name', p.name, 'bio', p.bio, 'avatar_path', p.avatar_path)) order by c.asked_at), '[]')
      from private.creators c join public.profiles p on p.id = c.user_id where c.status in ('pending', 'approved')));
end $$;
create or replace function public.admin_creator(who uuid, what text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if what not in ('approved', 'declined', 'removed') then raise exception 'Unknown choice'; end if;
  update private.creators set status = what, decided_at = now(), decided_by = auth.uid()
    where user_id = who and status = case when what = 'removed' then 'approved' else 'pending' end;
  if not found then raise exception 'Someone else already decided this'; end if;
  insert into private.moderation_log (admin, action, detail) values (auth.uid(), 'creator', jsonb_build_object('person', who, 'what', what));
end $$;
create or replace function public.admin_switch(what text, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if what not in ('premium', 'ads', 'discover') then raise exception 'Unknown switch'; end if;
  update private.config set value = yes::int where key = what;
  insert into private.moderation_log (admin, action, detail) values (auth.uid(), 'switch', jsonb_build_object('what', what, 'on', yes));
end $$;

---------------------------------------------------------------- who may call what

revoke all on private.creators, private.hidden_creators, private.discover_seen from public, anon, authenticated;
revoke execute on function private.is_creator, private.check_public, private.words_in from public, anon, authenticated;
-- The rules on posts, props and comments call these.
revoke execute on function private.on_discover, private.may_see_prop, private.may_talk, private.props_on from public, anon;
grant execute on function private.on_discover, private.may_see_prop, private.may_talk, private.props_on to authenticated;
revoke execute on function public.my_creator, public.apply_creator, public.discover, public.saw_discover, public.hide_creator, public.hidden_creators,
  public.admin_creators, public.admin_creator from public, anon;
grant execute on function public.my_creator, public.apply_creator, public.discover, public.saw_discover, public.hide_creator, public.hidden_creators,
  public.admin_creators, public.admin_creator to authenticated;

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 8 $$;

commit;
notify pgrst, 'reload schema';
