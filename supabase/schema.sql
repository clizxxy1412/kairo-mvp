-- Kairo database. Paste this whole file into Supabase > SQL Editor and press Run, once.
-- It runs as one transaction: if anything fails, nothing is changed.
begin;

create schema if not exists private;
grant usage on schema private to authenticated;

---------------------------------------------------------------- tables

create table public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  username    text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  name        text not null check (char_length(name) between 1 and 40),
  bio         text not null default '' check (char_length(bio) <= 120),
  avatar_path text check (avatar_path is null or avatar_path like id::text || '/%'),
  created_at  timestamptz not null default now()
);

-- Separate from profiles so only the owner can read their code.
create table public.invites (
  user_id uuid primary key references public.profiles on delete cascade,
  code    text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
);

-- A split is 7 workout names, Monday first; null is a rest day. Each edit adds
-- a row, so past weeks are always judged by the split that applied then.
create table public.splits (
  user_id        uuid not null references public.profiles on delete cascade,
  effective_from date not null,
  days           text[] not null check (array_length(days, 1) = 7),
  created_at     timestamptz not null default now(),
  primary key (user_id, effective_from)
);

-- One row per pair. user_a is always the smaller id.
create table public.friendships (
  user_a       uuid not null references public.profiles on delete cascade,
  user_b       uuid not null references public.profiles on delete cascade,
  requested_by uuid not null,
  accepted     boolean not null default false,
  created_at   timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);
create index on public.friendships (user_b);

create table public.blocks (
  blocker    uuid not null references public.profiles on delete cascade,
  blocked    uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index on public.blocks (blocked);

create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles on delete cascade,
  kind       text not null check (kind in ('timelapse', 'photo')),
  media_path text not null check (media_path like user_id::text || '/%'),
  cover_path text not null check (cover_path like user_id::text || '/%'),
  workout    text not null check (char_length(workout) between 1 and 24),
  caption    text not null default '' check (char_length(caption) <= 200),
  duration_s int  not null default 0 check (duration_s between 0 and 86400),
  visibility text not null default 'friends' check (visibility in ('friends', 'private')),
  local_date date not null,
  created_at timestamptz not null default now()
);
create index on public.posts (user_id, created_at desc);
create index on public.posts (created_at desc);

create table public.props (
  post_id    uuid not null references public.posts on delete cascade,
  user_id    uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts on delete cascade,
  user_id    uuid not null references public.profiles on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on public.comments (post_id, created_at);

create table public.live_sessions (
  user_id    uuid primary key references public.profiles on delete cascade,
  workout    text not null check (char_length(workout) between 1 and 24),
  started_at timestamptz not null default now()
);

create table public.nudges (
  from_user  uuid not null references public.profiles on delete cascade,
  to_user    uuid not null references public.profiles on delete cascade,
  day        date not null default (now() at time zone 'utc')::date,
  primary key (from_user, to_user, day)
);

create table public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles on delete cascade,
  actor_id   uuid not null references public.profiles on delete cascade,
  type       text not null check (type in ('request', 'accepted', 'prop', 'comment', 'nudge')),
  post_id    uuid references public.posts on delete cascade,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- Read these in Table Editor > reports.
create table public.reports (
  id         bigint generated always as identity primary key,
  reporter   uuid not null references public.profiles on delete cascade,
  post_id    uuid references public.posts on delete cascade,
  comment_id uuid references public.comments on delete cascade,
  user_id    uuid references public.profiles on delete cascade,
  reason     text not null check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, comment_id, user_id) = 1)
);
create index on public.reports (reporter);

---------------------------------------------------------------- helpers

create function private.are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships
    where user_a = least(x, y) and user_b = greatest(x, y) and accepted)
$$;

create function private.is_blocked(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks
    where (blocker = x and blocked = y) or (blocker = y and blocked = x))
$$;

revoke execute on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

---------------------------------------------------------------- row level security

alter table public.profiles      enable row level security;
alter table public.invites       enable row level security;
alter table public.splits        enable row level security;
alter table public.friendships   enable row level security;
alter table public.blocks        enable row level security;
alter table public.posts         enable row level security;
alter table public.props         enable row level security;
alter table public.comments      enable row level security;
alter table public.live_sessions enable row level security;
alter table public.nudges        enable row level security;
alter table public.notifications enable row level security;
alter table public.reports       enable row level security;

create policy "see profiles" on public.profiles for select to authenticated
  using (id = auth.uid() or not private.is_blocked(id, auth.uid())
    -- so the blocked list in Settings can show who is on it
    or exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = profiles.id));
create policy "create own profile" on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "own invite" on public.invites for select to authenticated
  using (user_id = auth.uid());

create policy "see splits" on public.splits for select to authenticated
  using (user_id = auth.uid() or private.are_friends(user_id, auth.uid()));

create policy "see own friendships" on public.friendships for select to authenticated
  using (auth.uid() in (user_a, user_b));
create policy "leave friendships" on public.friendships for delete to authenticated
  using (auth.uid() in (user_a, user_b));

create policy "see own blocks" on public.blocks for select to authenticated
  using (blocker = auth.uid());
create policy "block" on public.blocks for insert to authenticated
  with check (blocker = auth.uid());
create policy "unblock" on public.blocks for delete to authenticated
  using (blocker = auth.uid());

create policy "see posts" on public.posts for select to authenticated
  using (user_id = auth.uid()
    or (visibility = 'friends' and private.are_friends(user_id, auth.uid())));
create policy "create own posts" on public.posts for insert to authenticated
  with check (user_id = auth.uid()
    and local_date between (now() at time zone 'utc')::date - 1
                       and (now() at time zone 'utc')::date + 1);
create policy "edit own posts" on public.posts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own posts" on public.posts for delete to authenticated
  using (user_id = auth.uid());

-- The post lookups below go through the "see posts" policy.
create policy "see props" on public.props for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "give props" on public.props for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id));
create policy "take back props" on public.props for delete to authenticated
  using (user_id = auth.uid());

create policy "see comments" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id)
    and not private.is_blocked(user_id, auth.uid()));
create policy "comment" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id));
create policy "delete comments" on public.comments for delete to authenticated
  using (user_id = auth.uid()
    or exists (select 1 from public.posts p where p.id = post_id and p.user_id = auth.uid()));

create policy "see who is live" on public.live_sessions for select to authenticated
  using (user_id = auth.uid() or private.are_friends(user_id, auth.uid()));
create policy "go live" on public.live_sessions for insert to authenticated
  with check (user_id = auth.uid());
create policy "stop live" on public.live_sessions for delete to authenticated
  using (user_id = auth.uid());

create policy "see own nudges" on public.nudges for select to authenticated
  using (from_user = auth.uid());
create policy "nudge friends" on public.nudges for insert to authenticated
  with check (from_user = auth.uid() and private.are_friends(from_user, to_user));

create policy "see own notifications" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "mark own notifications" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "report" on public.reports for insert to authenticated
  with check (reporter = auth.uid());
create policy "see own reports" on public.reports for select to authenticated
  using (reporter = auth.uid());

-- Exactly the access the app needs; nothing for signed-out visitors.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant insert (id, username, name, bio, avatar_path) on public.profiles to authenticated;
grant update (username, name, bio, avatar_path) on public.profiles to authenticated;
grant insert (id, user_id, kind, media_path, cover_path, workout, caption, duration_s, visibility, local_date)
  on public.posts to authenticated;
grant update (caption, visibility, workout) on public.posts to authenticated;
grant delete on public.posts, public.friendships, public.live_sessions to authenticated;
grant insert (blocker, blocked), delete on public.blocks to authenticated;
grant insert (post_id, user_id), delete on public.props to authenticated;
grant insert (post_id, user_id, body), delete on public.comments to authenticated;
grant insert (user_id, workout) on public.live_sessions to authenticated;
grant insert (from_user, to_user) on public.nudges to authenticated;
grant update (read) on public.notifications to authenticated;
grant insert (reporter, post_id, comment_id, user_id, reason) on public.reports to authenticated;

---------------------------------------------------------------- triggers

create function private.on_profile_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.invites (user_id) values (new.id);
  return new;
end $$;
create trigger profile_created after insert on public.profiles
  for each row execute function private.on_profile_created();

create function private.on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships
    where user_a = least(new.blocker, new.blocked) and user_b = greatest(new.blocker, new.blocked);
  delete from public.notifications
    where (user_id = new.blocker and actor_id = new.blocked)
       or (user_id = new.blocked and actor_id = new.blocker);
  return new;
end $$;
create trigger blocked after insert on public.blocks
  for each row execute function private.on_block();

create function private.on_prop() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.notifications
      where type = 'prop' and post_id = old.post_id and actor_id = old.user_id;
    return old;
  end if;
  select user_id into owner from public.posts where id = new.post_id;
  if owner <> new.user_id then
    insert into public.notifications (user_id, actor_id, type, post_id)
      values (owner, new.user_id, 'prop', new.post_id);
  end if;
  return new;
end $$;
create trigger propped after insert or delete on public.props
  for each row execute function private.on_prop();

create function private.on_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select user_id into owner from public.posts where id = new.post_id;
  if owner <> new.user_id then
    insert into public.notifications (user_id, actor_id, type, post_id)
      values (owner, new.user_id, 'comment', new.post_id);
  end if;
  return new;
end $$;
create trigger commented after insert on public.comments
  for each row execute function private.on_comment();

create function private.on_nudge() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, actor_id, type)
    values (new.to_user, new.from_user, 'nudge');
  return new;
end $$;
create trigger nudged after insert on public.nudges
  for each row execute function private.on_nudge();

---------------------------------------------------------------- functions the app calls

-- Sends a request, or accepts one that is already waiting from that person.
create function public.add_friend(target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f public.friendships;
begin
  if me is null or target = me then raise exception 'You cannot add yourself'; end if;
  if private.is_blocked(me, target) or not exists (select 1 from public.profiles where id = target) then
    raise exception 'That person is not available';
  end if;
  insert into public.friendships (user_a, user_b, requested_by)
    values (least(me, target), greatest(me, target), me)
    on conflict do nothing;
  if found then
    insert into public.notifications (user_id, actor_id, type) values (target, me, 'request');
    return 'requested';
  end if;
  select * into f from public.friendships
    where user_a = least(me, target) and user_b = greatest(me, target) for update;
  if f.accepted then return 'friends'; end if;
  if f.requested_by = me then return 'requested'; end if;
  update public.friendships set accepted = true where user_a = f.user_a and user_b = f.user_b;
  delete from public.notifications where user_id = me and actor_id = target and type = 'request';
  insert into public.notifications (user_id, actor_id, type) values (target, me, 'accepted');
  return 'friends';
end $$;

-- Opening someone's invite link makes you friends straight away.
create function public.accept_invite(invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); host uuid; changed int;
begin
  select user_id into host from public.invites where code = invite_code;
  if me is null or host is null or private.is_blocked(me, host) then
    raise exception 'This invite link does not work';
  end if;
  if host = me then return host; end if;
  insert into public.friendships as f (user_a, user_b, requested_by, accepted)
    values (least(me, host), greatest(me, host), me, true)
    on conflict (user_a, user_b) do update set accepted = true where not f.accepted;
  get diagnostics changed = row_count;
  if changed > 0 then
    delete from public.notifications where type = 'request'
      and ((user_id = me and actor_id = host) or (user_id = host and actor_id = me));
    insert into public.notifications (user_id, actor_id, type) values (host, me, 'accepted');
  end if;
  return host;
end $$;

-- The first split counts from today. Later edits count from tomorrow, so nobody
-- can turn today into a rest day to save a streak. (Fixing it on day one is fine.)
create function public.save_split(new_days text[], today date) returns date
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); first_day date; start date;
begin
  if me is null or abs(today - (now() at time zone 'utc')::date) > 1 then
    raise exception 'Check the date on your phone';
  end if;
  if array_length(new_days, 1) is distinct from 7 or array_remove(new_days, null) = '{}'
     or exists (select 1 from unnest(new_days) d where char_length(d) not between 1 and 24) then
    raise exception 'Pick at least one training day';
  end if;
  select min(effective_from) into first_day from public.splits where user_id = me;
  start := case when first_day is null or first_day >= today then coalesce(first_day, today) else today + 1 end;
  delete from public.splits where user_id = me and effective_from > start;
  insert into public.splits (user_id, effective_from, days) values (me, start, new_days)
    on conflict (user_id, effective_from) do update set days = excluded.days;
  return start;
end $$;

-- Everything needed to work out consistency for you and your friends.
-- Private workouts still count as days trained; only the date is shared.
create function public.crew() returns jsonb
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

create function public.delete_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid()
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.add_friend, public.accept_invite, public.save_split,
  public.crew, public.delete_account to authenticated;

-- A post plus everything its card shows. Runs with the viewer's own permissions.
-- Posts you have reported disappear for you.
create view public.post_cards with (security_invoker = true) as
  select p.*,
    a.username, a.name, a.avatar_path,
    (select count(*) from public.props r where r.post_id = p.id)::int as prop_count,
    (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
    exists (select 1 from public.props r where r.post_id = p.id and r.user_id = auth.uid()) as propped
  from public.posts p join public.profiles a on a.id = p.user_id
  where not exists (select 1 from public.reports x where x.post_id = p.id and x.reporter = auth.uid());
revoke all on public.post_cards from anon, authenticated;
grant select on public.post_cards to authenticated;

---------------------------------------------------------------- video and photo storage

insert into storage.buckets (id, name, public, file_size_limit) values
  ('media', 'media', false, 15728640),
  ('avatars', 'avatars', true, 2097152);

create policy "upload own media" on storage.objects for insert to authenticated
  with check (bucket_id in ('media', 'avatars') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "see media of visible posts" on storage.objects for select to authenticated
  using (bucket_id in ('media', 'avatars') and ((storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.posts p where objects.name in (p.media_path, p.cover_path))));
create policy "delete own media" on storage.objects for delete to authenticated
  using (bucket_id in ('media', 'avatars') and (storage.foldername(name))[1] = auth.uid()::text);

commit;
