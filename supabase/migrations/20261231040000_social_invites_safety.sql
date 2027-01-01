-- Likes on comments, who is online, invite-only signups with a waitlist, and
-- moderation: a word filter, posts held after two reports, and an admin queue.
--
-- Signups stay open: the invite requirement starts switched off. No existing row
-- changes. Safe to run more than once. To go back, run
-- supabase/rollback/20261231040000_social_invites_safety.sql.
--
-- To give someone the admin screen, in Supabase > SQL Editor:
--   select private.make_admin('their_username');
begin;

---------------------------------------------------------------- likes

-- user_id points at the account, not the profile, on purpose: a second path from
-- comments to profiles would make "comments with their author" ambiguous, and
-- comments would stop loading in every version of the app.
create table if not exists public.comment_likes (
  comment_id uuid not null references public.comments on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists comment_likes_user on public.comment_likes (user_id);
alter table public.comment_likes enable row level security;
-- The comment lookups go through "see comments", which goes through "see posts".
drop policy if exists "see comment likes" on public.comment_likes;
create policy "see comment likes" on public.comment_likes for select to authenticated
  using (exists (select 1 from public.comments c where c.id = comment_id) and not private.is_blocked(user_id, auth.uid()));
drop policy if exists "like comments" on public.comment_likes;
create policy "like comments" on public.comment_likes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.comments c where c.id = comment_id));
drop policy if exists "unlike comments" on public.comment_likes;
create policy "unlike comments" on public.comment_likes for delete to authenticated using (user_id = auth.uid());
revoke all on public.comment_likes from anon, authenticated;
grant select, delete, insert (comment_id, user_id) on public.comment_likes to authenticated;

-- Someone you blocked, or who blocked you, is not in the list or the count.
drop policy if exists "see props" on public.props;
create policy "see props" on public.props for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id) and not private.is_blocked(user_id, auth.uid()));

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('request', 'accepted', 'prop', 'comment', 'reply', 'nudge', 'like'));

create or replace function private.on_comment_like() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.comments; owner uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.notifications where type = 'like' and comment_id = old.comment_id and actor_id = old.user_id;
    return old;
  end if;
  select * into c from public.comments where id = new.comment_id;
  select user_id into owner from public.posts where id = c.post_id;
  -- Someone who can no longer see the post is not told about it.
  if c.user_id <> new.user_id and (c.user_id = owner or private.are_friends(c.user_id, owner)) then
    insert into public.notifications (user_id, actor_id, type, post_id, comment_id) values (c.user_id, new.user_id, 'like', c.post_id, c.id);
  end if;
  return new;
end $$;
create or replace trigger comment_liked after insert or delete on public.comment_likes
  for each row execute function private.on_comment_like();

---------------------------------------------------------------- online

alter table public.settings add column if not exists show_online boolean not null default true;

-- Nobody reads this directly: friends get a yes or no from crew().
create table if not exists public.presence (
  user_id uuid primary key references public.profiles on delete cascade,
  seen_at timestamptz not null default now()
);
alter table public.presence enable row level security;
revoke all on public.presence from anon, authenticated;

-- The app calls this once a minute while it is open.
create or replace function public.i_am_here() returns void
language sql security definer set search_path = '' as $$
  insert into public.presence (user_id)
    select p.id from public.profiles p where p.id = auth.uid()
      and coalesce((select s.show_online from public.settings s where s.user_id = p.id), true)
    on conflict (user_id) do update set seen_at = now()
$$;

create or replace function private.on_show_online() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.show_online then delete from public.presence where user_id = new.user_id; end if;
  return new;
end $$;
create or replace trigger show_online_changed after insert or update of show_online on public.settings
  for each row execute function private.on_show_online();

-- As before, plus whether each friend is online.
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
    'online', exists (select 1 from public.presence o where o.user_id = p.id and o.seen_at > now() - interval '150 seconds'),
    'live', (select jsonb_build_object('workout', l.workout, 'started_at', l.started_at)
               from public.live_sessions l
               where l.user_id = p.id and l.started_at > now() - interval '4 hours'),
    'nudged', exists (select 1 from public.nudges n where n.from_user = auth.uid()
               and n.to_user = p.id and n.day = (now() at time zone 'utc')::date)
  )), '[]')
  from public.profiles p
  where p.id = auth.uid() or private.are_friends(p.id, auth.uid())
$$;

---------------------------------------------------------------- remote settings and admins

create table if not exists private.config (key text primary key, value int not null);
insert into private.config (key, value) values
  ('invite_required', 0),      -- 1 turns invite-only on
  ('invites_per_member', 5),
  ('invites_per_streak', 3)    -- extra invites for every 7 days of longest streak, three times at most
  on conflict do nothing;
create or replace function private.config_of(k text) returns int
language sql stable security definer set search_path = '' as $$ select value from private.config where key = k $$;

create table if not exists private.admins (user_id uuid primary key references public.profiles on delete cascade);
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = auth.uid())
$$;
create or replace function private.make_admin(who text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.admins (user_id) select id from public.profiles where username = lower(who) on conflict do nothing;
  if not exists (select 1 from private.admins a join public.profiles p on p.id = a.user_id where p.username = lower(who)) then
    raise exception 'There is nobody called %', who;
  end if;
  return who || ' is an admin';
end $$;
create or replace function private.need_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Only admins can do this' using errcode = '42501'; end if;
end $$;

---------------------------------------------------------------- slowing down guessing

create table if not exists private.attempts (kind text not null, who text not null, at timestamptz not null default now());
create index if not exists attempts_who on private.attempts (kind, who, at);

-- Where a request came from, scrambled so no address is stored.
create or replace function private.caller() returns text
language sql stable security definer set search_path = '' as $$
  select md5('repeat' || coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', h ->> 'x-forwarded-for', 'unknown'))
  from (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb as h) r
$$;
create or replace function private.too_many(what text, most int, within interval) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) >= most from private.attempts a where a.kind = what and a.who = private.caller() and a.at > now() - within
$$;
create or replace function private.note_attempt(what text) returns void
language sql security definer set search_path = '' as $$
  delete from private.attempts where at < now() - interval '1 day';
  insert into private.attempts (kind, who) values (what, private.caller());
$$;

---------------------------------------------------------------- invites

-- Codes for clubs and creators.
create table if not exists private.campaigns (
  code       text primary key check (code ~ '^[a-z0-9]{6,20}$'),
  label      text not null check (char_length(label) between 1 and 60),
  max_uses   int not null check (max_uses between 1 and 100000),
  expires_at timestamptz,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists private.waitlist (
  email       text primary key check (email = lower(email) and char_length(email) <= 254),
  created_at  timestamptz not null default now(),
  released_at timestamptz
);
-- How each account got in. One row per account, so an invite is spent once per person.
create table if not exists private.invite_uses (
  user_id    uuid primary key references auth.users on delete cascade,
  source     text not null check (source in ('member', 'campaign', 'waitlist')),
  inviter    uuid references public.profiles on delete set null,
  campaign   text references private.campaigns on delete set null,
  -- Joining while signups are open costs the inviter nothing.
  counted    boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists invite_uses_inviter on private.invite_uses (inviter);
create index if not exists invite_uses_campaign on private.invite_uses (campaign);

create table if not exists private.paused (
  user_id    uuid primary key references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function private.invites_total(who uuid) returns int
language sql stable security definer set search_path = '' as $$
  select private.config_of('invites_per_member')
    + private.config_of('invites_per_streak') * least(3, (private.streak_of(who) ->> 'longest')::int / 7)
$$;
create or replace function private.invites_left(who uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from private.paused x where x.user_id = who) then 0
    else greatest(0, private.invites_total(who) - (select count(*) from private.invite_uses u where u.inviter = who and u.counted)::int) end
$$;

-- 'ok', 'unknown', 'used_up' or 'ended'. Changes nothing.
create or replace function private.invite_state(raw text) returns table (state text, host uuid, campaign text)
language plpgsql stable security definer set search_path = '' as $$
declare wanted text := lower(trim(coalesce(raw, ''))); c private.campaigns;
begin
  select i.user_id into host from public.invites i where i.code = wanted;
  if host is not null then
    state := case when private.invites_left(host) > 0 then 'ok' else 'used_up' end;
    return next; return;
  end if;
  select * into c from private.campaigns x where x.code = wanted;
  if c.code is null then state := 'unknown'; return next; return; end if;
  campaign := c.code;
  state := case
    when not c.active or c.expires_at < now() then 'ended'
    when (select count(*) from private.invite_uses u where u.campaign = c.code) >= c.max_uses then 'used_up'
    else 'ok' end;
  return next;
end $$;

-- Spends an invite for an account. The lock makes people sharing a code queue up,
-- so a code never lets in more than its limit.
create or replace function private.claim_invite(who uuid, raw text, mail text) returns text
language plpgsql security definer set search_path = '' as $$
declare s record; result text := 'unknown'; wanted text := lower(trim(coalesce(raw, ''))); counts boolean := private.config_of('invite_required') = 1;
begin
  if exists (select 1 from private.invite_uses u where u.user_id = who) then return 'ok'; end if;
  if wanted <> '' then
    perform pg_advisory_xact_lock(hashtextextended('invite' || wanted, 0));
    select * into s from private.invite_state(wanted);
    result := s.state;
    if result = 'ok' and s.host = who then
      result := 'unknown';
    elsif result = 'ok' then
      insert into private.invite_uses (user_id, source, inviter, campaign, counted)
        values (who, case when s.host is null then 'campaign' else 'member' end, s.host, s.campaign, counts);
      delete from private.waitlist w where w.email = lower(mail);
      return 'ok';
    end if;
  end if;
  delete from private.waitlist w where w.email = lower(mail) and w.released_at is not null;
  if found then
    insert into private.invite_uses (user_id, source) values (who, 'waitlist');
    return 'ok';
  end if;
  return result;
end $$;

-- Every new account passes here, whichever app or script made it. While invites
-- are not required, nothing in here may stop a signup.
create or replace function private.on_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare result text;
begin
  if private.config_of('invite_required') = 1 then
    result := private.claim_invite(new.id, new.raw_user_meta_data ->> 'invite', new.email);
    if result <> 'ok' then raise exception 'invite_%', result; end if;
  else
    begin
      perform private.claim_invite(new.id, new.raw_user_meta_data ->> 'invite', new.email);
    exception when others then
      raise warning 'Invite not recorded: %', sqlerrm;
    end;
  end if;
  return new;
end $$;
create or replace trigger check_invite after insert on auth.users
  for each row execute function private.on_signup();

-- Catches an account made while signups were open but never finished.
create or replace function private.before_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.config_of('invite_required') = 1 and not exists (select 1 from private.invite_uses u where u.user_id = new.id) then
    raise exception 'invite_needed';
  end if;
  return new;
end $$;
create or replace trigger profile_needs_invite before insert on public.profiles
  for each row execute function private.before_profile();

-- An account without a profile can no longer look people up.
create or replace function private.is_member(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.profiles where id = who) $$;
drop policy if exists "see profiles" on public.profiles;
create policy "see profiles" on public.profiles for select to authenticated
  using (id = auth.uid() or (private.is_member(auth.uid()) and (not private.is_blocked(id, auth.uid())
    -- so the blocked list in Settings can show who is on it
    or exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = profiles.id))));

-- For the screens before signing in.
create or replace function public.app_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('invite_required', private.config_of('invite_required') = 1)
$$;
create or replace function public.check_invite(invite text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  if private.too_many('invite', 10, interval '15 minutes') then return jsonb_build_object('state', 'wait'); end if;
  select * into s from private.invite_state(invite);
  if s.state = 'unknown' then perform private.note_attempt('invite'); end if;
  return jsonb_build_object('state', s.state, 'from', (select p.name from public.profiles p where p.id = s.host));
end $$;
-- Says the same thing whether or not the address was already there.
create or replace function public.join_waitlist(address text) returns text
language plpgsql security definer set search_path = '' as $$
declare mail text := lower(trim(address));
begin
  if mail is null or mail !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or char_length(mail) > 254 then return 'invalid'; end if;
  if private.too_many('waitlist', 5, interval '1 hour') then return 'wait'; end if;
  perform private.note_attempt('waitlist');
  insert into private.waitlist (email) values (mail) on conflict do nothing;
  return 'ok';
end $$;
-- For someone who has an account but no way in yet.
create or replace function public.use_invite(invite text) returns text
language plpgsql security definer set search_path = '' as $$
declare result text;
begin
  if auth.uid() is null then return 'unknown'; end if;
  if private.too_many('invite', 10, interval '15 minutes') then return 'wait'; end if;
  result := private.claim_invite(auth.uid(), invite, (select u.email from auth.users u where u.id = auth.uid()));
  if result = 'unknown' then perform private.note_attempt('invite'); end if;
  return result;
end $$;
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'admin', private.is_admin(),
    'paused', exists (select 1 from private.paused x where x.user_id = auth.uid()),
    'invites', jsonb_build_object('limited', private.config_of('invite_required') = 1,
      'left', private.invites_left(auth.uid()), 'total', private.invites_total(auth.uid()),
      'more', private.config_of('invites_per_streak')))
$$;

---------------------------------------------------------------- words that are never allowed

-- Slurs and telling someone to hurt themselves. Ordinary swearing is fine. Add one with:
--   insert into private.blocked_words values ('pattern');
create table if not exists private.blocked_words (pattern text primary key);
insert into private.blocked_words (pattern) values
  ('n[i1!]+gg+[e3]+r+s?'), ('f[a4@]+gg+[o0]+t+s?'), ('k[i1!]+k[e3]+s?'), ('ch[i1!]+nk+s?'), ('g[o0]{2}k+s?'), ('sp[i1!]+cs?'),
  ('tr[a4@]nn(y|ies)'), ('k+y+s+'), ('kill (yo)?ur ?self')
  on conflict do nothing;
create or replace function private.clean(words text) returns boolean
language sql stable security definer set search_path = '' as $$
  select words is null or not exists (select 1 from private.blocked_words w where words ~* ('(^|[^[:alnum:]])(' || w.pattern || ')($|[^[:alnum:]])'))
$$;

-- One check for everything people write: paused accounts cannot post, and the
-- words above are refused. The columns to read are named on each trigger.
create or replace function private.check_words() returns trigger
language plpgsql security definer set search_path = '' as $$
declare field text; row_now jsonb := to_jsonb(new);
begin
  if (tg_op = 'INSERT' or row_now ->> 'media_path' is distinct from to_jsonb(old) ->> 'media_path')
     and exists (select 1 from private.paused x where x.user_id = (row_now ->> 'user_id')::uuid) then
    raise exception 'Your account is paused, so you cannot post right now';
  end if;
  foreach field in array tg_argv loop
    if not private.clean(replace(row_now ->> field, '_', ' ')) then raise exception 'That has a word that is not allowed here'; end if;
  end loop;
  return new;
end $$;
create or replace trigger words_ok before insert or update of caption, workout, media_path on public.posts for each row execute function private.check_words('caption', 'workout');
create or replace trigger words_ok before insert on public.comments for each row execute function private.check_words('body');
create or replace trigger words_ok before insert on public.messages for each row execute function private.check_words('body');
create or replace trigger words_ok before insert or update of name, bio, username on public.profiles for each row execute function private.check_words('name', 'bio', 'username');
create or replace trigger words_ok before insert on public.chats for each row execute function private.check_words('name');

---------------------------------------------------------------- moderation

-- A post two people reported is hidden from everyone but its owner until an admin looks.
alter table public.posts add column if not exists held boolean not null default false;
alter table public.reports add column if not exists handled_at timestamptz;
create index if not exists reports_open on public.reports (created_at) where handled_at is null;
drop policy if exists "see posts" on public.posts;
create policy "see posts" on public.posts for select to authenticated
  using (user_id = auth.uid()
    or (visibility = 'friends' and not held and private.are_friends(user_id, auth.uid())));
create or replace view public.post_cards with (security_invoker = true) as
  select p.id, p.user_id, p.kind, p.media_path, p.cover_path, p.workout, p.caption, p.duration_s,
    p.visibility, p.local_date, p.created_at,
    a.username, a.name, a.avatar_path,
    (select count(*) from public.props r where r.post_id = p.id)::int as prop_count,
    (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
    exists (select 1 from public.props r where r.post_id = p.id and r.user_id = auth.uid()) as propped,
    p.daily, p.music, p.held
  from public.posts p join public.profiles a on a.id = p.user_id
  where not exists (select 1 from public.reports x where x.post_id = p.id and x.reporter = auth.uid());

create or replace function private.on_report() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.post_id is not null and (select count(distinct r.reporter) from public.reports r
      where r.post_id = new.post_id and r.handled_at is null) >= 2 then
    update public.posts set held = true where id = new.post_id;
  end if;
  return new;
end $$;
create or replace trigger reported after insert on public.reports for each row execute function private.on_report();

-- Only what people can see may be reported, so nobody can hold a stranger's post.
drop policy if exists "report" on public.reports;
create policy "report" on public.reports for insert to authenticated
  with check (reporter = auth.uid()
    and (post_id is null or exists (select 1 from public.posts p where p.id = post_id))
    and (comment_id is null or exists (select 1 from public.comments c where c.id = comment_id))
    and (message_id is null or exists (select 1 from public.messages m where m.id = message_id)));

create table if not exists private.moderation_log (
  id bigint generated always as identity primary key, admin uuid, action text not null, detail jsonb not null, at timestamptz not null default now()
);

create or replace function private.files_of(post uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_agg(distinct f) from (
    select unnest(array[p.media_path, p.cover_path]) as f from public.posts p where p.id = post
    union select unnest(array[c.media_path, c.cover_path]) from public.clips c where c.post_id = post) x
$$;
-- Admins can open and remove the files of a post only while a report on it is open.
create or replace function private.admin_file(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() and exists (select 1 from public.reports r
    where r.handled_at is null and r.post_id is not null and file = any (private.files_of(r.post_id)))
$$;
drop policy if exists "admins see reported media" on storage.objects;
create policy "admins see reported media" on storage.objects for select to authenticated
  using (bucket_id = 'media' and private.admin_file(name));
drop policy if exists "admins remove reported media" on storage.objects;
create policy "admins remove reported media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and private.admin_file(name));

create or replace function public.admin_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return jsonb_build_object(
    'invite_required', private.config_of('invite_required') = 1,
    'members', (select count(*) from public.profiles),
    'waiting', (select count(*) from private.waitlist where released_at is null),
    'released', (select coalesce(jsonb_agg(w.email order by w.released_at desc, w.created_at), '[]') from private.waitlist w where w.released_at is not null),
    'paused', (select coalesce(jsonb_agg(p.username order by p.username), '[]') from private.paused x join public.profiles p on p.id = x.user_id),
    'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'label', c.label, 'max_uses', c.max_uses,
        'active', c.active and coalesce(c.expires_at > now(), true),
        'used', (select count(*) from private.invite_uses u where u.campaign = c.code)) order by c.created_at desc), '[]') from private.campaigns c),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'reason', r.reason, 'created_at', r.created_at, 'reporter', a.username,
        'kind', case when r.post_id is not null then 'post' when r.comment_id is not null then 'comment' when r.message_id is not null then 'message' else 'person' end,
        'person', jsonb_build_object('id', w.id, 'username', w.username, 'name', w.name, 'bio', w.bio, 'avatar_path', w.avatar_path),
        'words', coalesce(c.body, m.body, nullif(concat_ws(' ', nullif(o.workout, ''), nullif(o.caption, '')), ''), ''),
        'held', coalesce(o.held, false), 'cover', o.cover_path, 'files', coalesce(to_jsonb(private.files_of(o.id)), '[]')
      ) order by r.created_at), '[]')
      from public.reports r
      join public.profiles a on a.id = r.reporter
      left join public.posts o on o.id = r.post_id
      left join public.comments c on c.id = r.comment_id
      left join public.messages m on m.id = r.message_id
      join public.profiles w on w.id = coalesce(o.user_id, c.user_id, m.user_id, r.user_id)
      where r.handled_at is null));
end $$;

-- What to do about a report: 'keep', 'remove' what was reported, or 'pause' the person as well.
create or replace function public.admin_handle(report bigint, what text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports; who uuid;
begin
  perform private.need_admin();
  if what not in ('keep', 'remove', 'pause') then raise exception 'Unknown action'; end if;
  select * into r from public.reports x where x.id = report;
  if r.id is null then return; end if;
  who := coalesce(r.user_id, (select p.user_id from public.posts p where p.id = r.post_id),
    (select c.user_id from public.comments c where c.id = r.comment_id), (select m.user_id from public.messages m where m.id = r.message_id));
  insert into private.moderation_log (admin, action, detail)
    values (auth.uid(), what, to_jsonb(r) || jsonb_build_object('person', who));
  update public.reports x set handled_at = now() where x.handled_at is null
    and (x.post_id = r.post_id or x.comment_id = r.comment_id or x.message_id = r.message_id or x.user_id = r.user_id);
  if what = 'keep' then
    update public.posts set held = false where id = r.post_id;
    return;
  end if;
  if what = 'pause' then insert into private.paused (user_id) values (who) on conflict do nothing; end if;
  delete from public.posts where id = r.post_id;
  delete from public.comments where id = r.comment_id;
  delete from public.messages where id = r.message_id;
end $$;
create or replace function public.admin_unpause(who text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  delete from private.paused x using public.profiles p where p.id = x.user_id and p.username = who;
end $$;
create or replace function public.admin_require_invites(yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  update private.config set value = yes::int where key = 'invite_required';
end $$;
create or replace function public.admin_campaign(new_code text, new_label text, uses int, days int) returns void
language plpgsql security definer set search_path = '' as $$
declare wanted text := lower(trim(new_code));
begin
  perform private.need_admin();
  if wanted !~ '^[a-z0-9]{6,20}$' then raise exception 'A code is 6 to 20 letters and numbers'; end if;
  if exists (select 1 from public.invites where code = wanted) or exists (select 1 from private.campaigns where code = wanted) then
    raise exception 'That code is already in use';
  end if;
  insert into private.campaigns (code, label, max_uses, expires_at)
    values (wanted, trim(new_label), uses, case when days > 0 then now() + make_interval(days => days) end);
end $$;
create or replace function public.admin_stop_campaign(old_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  update private.campaigns set active = false where code = old_code;
end $$;
-- Lets in the people who have waited longest. They then sign up with the same address.
create or replace function public.admin_release(how_many int) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform private.need_admin();
  update private.waitlist set released_at = now() where email in (
    select w.email from private.waitlist w where w.released_at is null order by w.created_at limit greatest(0, least(how_many, 500)) for update skip locked);
  get diagnostics n = row_count;
  return n;
end $$;

---------------------------------------------------------------- who may call what

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
-- The row rules above run as the person asking, so they need these.
grant execute on function private.are_friends, private.is_blocked, private.in_chat, private.is_member, private.admin_file to authenticated;

revoke execute on function public.i_am_here, public.app_status, public.check_invite, public.join_waitlist, public.use_invite, public.my_access,
  public.admin_home, public.admin_handle, public.admin_unpause, public.admin_require_invites, public.admin_campaign,
  public.admin_stop_campaign, public.admin_release from public, anon;
grant execute on function public.i_am_here, public.use_invite, public.my_access,
  public.admin_home, public.admin_handle, public.admin_unpause, public.admin_require_invites, public.admin_campaign,
  public.admin_stop_campaign, public.admin_release to authenticated;
grant execute on function public.app_status, public.check_invite, public.join_waitlist to anon, authenticated;

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 5 $$;

commit;
notify pgrst, 'reload schema';
