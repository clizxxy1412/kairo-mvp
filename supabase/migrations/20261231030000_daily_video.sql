-- Clips saved through the day, one daily video per person per day, music on a
-- post, and streaks counted here in each person's own time zone.
--
-- Only adds things. No existing row changes. Safe to run more than once. To go
-- back, run supabase/rollback/20261231030000_daily_video.sql.
begin;

---------------------------------------------------------------- settings

create table if not exists public.settings (
  user_id        uuid primary key references public.profiles on delete cascade,
  time_zone      text not null default 'UTC',
  -- Days from this one on are posted without asking. Empty means always ask.
  auto_post_from date,
  auto_audience  text not null default 'friends' check (auto_audience in ('friends', 'private'))
);
alter table public.settings enable row level security;
drop policy if exists "own settings" on public.settings;
create policy "own settings" on public.settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.settings from anon, authenticated;
grant select, insert, update on public.settings to authenticated;

create or replace function private.check_time_zone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.time_zone) then
    raise exception 'Unknown time zone';
  end if;
  return new;
end $$;
drop trigger if exists check_time_zone on public.settings;
create trigger check_time_zone before insert or update of time_zone on public.settings
  for each row execute function private.check_time_zone();

---------------------------------------------------------------- posts

alter table public.posts add column if not exists daily boolean not null default false;
alter table public.posts add column if not exists music jsonb;
alter table public.posts drop constraint if exists posts_music_check;
alter table public.posts add constraint posts_music_check check (music is null or coalesce(
  jsonb_typeof(music) = 'object' and pg_column_size(music) < 300
  and jsonb_typeof(music -> 'track') = 'string'
  and jsonb_typeof(music -> 'start') = 'number' and (music ->> 'start')::numeric between 0 and 3600
  and jsonb_typeof(music -> 'volume') = 'number' and (music ->> 'volume')::numeric between 0 and 1, false));
-- The guarantee against duplicates: a second daily video for a day cannot be stored.
create unique index if not exists posts_one_daily on public.posts (user_id, local_date) where daily;

create or replace view public.post_cards with (security_invoker = true) as
  select p.id, p.user_id, p.kind, p.media_path, p.cover_path, p.workout, p.caption, p.duration_s,
    p.visibility, p.local_date, p.created_at,
    a.username, a.name, a.avatar_path,
    (select count(*) from public.props r where r.post_id = p.id)::int as prop_count,
    (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
    exists (select 1 from public.props r where r.post_id = p.id and r.user_id = auth.uid()) as propped,
    p.daily, p.music
  from public.posts p join public.profiles a on a.id = p.user_id
  where not exists (select 1 from public.reports x where x.post_id = p.id and x.reporter = auth.uid());

---------------------------------------------------------------- clips

create table if not exists public.clips (
  -- Made on the phone, so sending the same clip twice stores it once.
  id          uuid primary key,
  user_id     uuid not null references public.profiles on delete cascade,
  kind        text not null check (kind in ('timelapse', 'photo')),
  media_path  text not null check (media_path like user_id::text || '/%'),
  cover_path  text not null check (cover_path like user_id::text || '/%'),
  focus       text not null default '' check (char_length(focus) <= 60),
  duration_s  int  not null default 0 check (duration_s between 0 and 86400),
  -- The day filming started, on the phone's own calendar at that moment.
  local_date  date not null,
  recorded_at timestamptz not null,
  created_at  timestamptz not null default now(),
  -- False for a clip that arrived too late to count toward a streak.
  counts      boolean not null default true,
  state       text not null default 'new' check (state in ('new', 'posted', 'left_out')),
  -- Deleting a daily video deletes the clips in it.
  post_id     uuid references public.posts on delete cascade,
  -- Its place in the daily video, in the order the person chose.
  place       int
);
create index if not exists clips_by_day on public.clips (user_id, local_date);
create index if not exists clips_by_post on public.clips (post_id);
alter table public.clips enable row level security;
drop policy if exists "see own clips" on public.clips;
create policy "see own clips" on public.clips for select to authenticated using (user_id = auth.uid());
drop policy if exists "save own clips" on public.clips;
create policy "save own clips" on public.clips for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "edit own clips" on public.clips;
create policy "edit own clips" on public.clips for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "delete own clips" on public.clips;
create policy "delete own clips" on public.clips for delete to authenticated using (user_id = auth.uid());
revoke all on public.clips from anon, authenticated;
grant select, delete on public.clips to authenticated;
grant insert (id, user_id, kind, media_path, cover_path, focus, duration_s, local_date, recorded_at) on public.clips to authenticated;
grant update (focus) on public.clips to authenticated;

create or replace function private.check_clip() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.recorded_at > now() + interval '10 minutes' or new.recorded_at < now() - interval '30 days' then
    raise exception 'This clip is too old to save, or the clock on this phone is wrong';
  end if;
  -- Everywhere on Earth is within a day of UTC.
  if abs(new.local_date - (new.recorded_at at time zone 'utc')::date) > 1 then
    raise exception 'The day does not match the time of the clip';
  end if;
  -- A few days are allowed for a phone that was offline.
  new.counts := new.recorded_at > now() - interval '3 days';
  return new;
end $$;
drop trigger if exists check_clip on public.clips;
create trigger check_clip before insert on public.clips for each row execute function private.check_clip();

/*
 * Posts a day, or replaces its video. "seen" is the media_path the phone last
 * saw for that day, or null for none. When it is out of date, another run got
 * there first: nothing changes and "posted" is false.
 */
create or replace function public.post_daily(
  day date, media text, cover text, use_clips uuid[], skip_clips uuid[],
  words text, focus text, seconds int, audience text, sound jsonb, seen text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  old public.posts;
  post uuid;
begin
  if me is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || day::text, 0));
  if coalesce(cardinality(use_clips), 0) = 0
     or (select count(*) from public.clips c where c.id = any (use_clips) and c.user_id = me and c.local_date = day) <> cardinality(use_clips) then
    raise exception 'The clips for this day changed. Open it again.';
  end if;

  select * into old from public.posts p where p.user_id = me and p.local_date = day and p.daily;
  if old.media_path is distinct from seen then
    return jsonb_build_object('posted', false, 'id', old.id);
  end if;
  if old.id is null then
    insert into public.posts (user_id, kind, media_path, cover_path, workout, caption, duration_s, visibility, local_date, daily, music)
      values (me, 'timelapse', media, cover, focus, words, seconds, audience, day, true, sound)
      returning id into post;
  else
    post := old.id;
    update public.posts p set media_path = media, cover_path = cover, workout = focus, caption = words,
      duration_s = seconds, visibility = audience, music = sound where p.id = post;
  end if;
  update public.clips c set state = 'posted', post_id = post, place = array_position(use_clips, c.id) where c.id = any (use_clips);
  update public.clips c set state = 'left_out', post_id = null, place = null
    where c.id = any (skip_clips) and not c.id = any (use_clips) and c.user_id = me and c.local_date = day;
  return jsonb_build_object('posted', true, 'id', post);
end $$;

---------------------------------------------------------------- streaks

create table if not exists public.streak_repairs (
  user_id    uuid not null references public.profiles on delete cascade,
  day        date not null,
  month      date not null,
  source     text not null default 'free' check (source in ('free')),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
create unique index if not exists one_free_repair on public.streak_repairs (user_id, month) where source = 'free';
alter table public.streak_repairs enable row level security;
drop policy if exists "see own repairs" on public.streak_repairs;
create policy "see own repairs" on public.streak_repairs for select to authenticated using (user_id = auth.uid());
revoke all on public.streak_repairs from anon, authenticated;
grant select on public.streak_repairs to authenticated;

create or replace function private.today_of(who uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select s.time_zone from public.settings s where s.user_id = who), 'UTC'))::date
$$;

-- Runs of days in a row. A day the calendar skipped while flying east is not a
-- missed day: two clips less than 24 hours apart always belong together.
create or replace function private.runs_of(who uuid)
returns table (first_day date, last_day date, days int, last_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with marks as (
    select c.local_date as day, c.recorded_at as at from public.clips c where c.user_id = who and c.counts
    union all select p.local_date, p.created_at from public.posts p where p.user_id = who and not p.daily
    union all select r.day, null from public.streak_repairs r where r.user_id = who
  ), d as (
    select day, min(at) as starts, max(at) as ends from marks group by day
  ), e as (
    select d.*, lag(day) over (order by day) as before, lag(ends) over (order by day) as before_end from d
  ), f as (
    select e.*, count(*) filter (where not coalesce(day - before = 1 or (day - before = 2 and starts - before_end < interval '24 hours'), false))
      over (order by day) as run from e
  )
  select min(day), max(day), count(*)::int, max(ends) from f group by run
$$;

create or replace function private.streak_of(who uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as (select * from private.runs_of(who)), t as (select private.today_of(who) as today)
  select jsonb_build_object(
    'current', coalesce((select r.days from r, t where r.last_day >= t.today - 1
      or (r.last_day = t.today - 2 and r.last_at > now() - interval '24 hours') order by r.last_day desc limit 1), 0),
    'longest', coalesce((select max(r.days) from r), 0))
$$;

-- The one missed day that a repair would fill, and the streak it would give back.
create or replace function private.repair_for(who uuid) returns table (day date, days int)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := private.today_of(who);
  now_days int := (private.streak_of(who) ->> 'current')::int;
  newest record;
  old record;
begin
  select * into newest from private.runs_of(who) r order by r.last_day desc limit 1;
  if newest is null then return; end if;
  if now_days > 0 then
    day := newest.first_day - 1;
    select * into old from private.runs_of(who) r where r.last_day = day - 1;
  else
    day := today - 1;
    if newest.last_day = day - 1 then old := newest; end if;
  end if;
  -- Not worth a repair for a single day, and not for something long past.
  if old is null or old.days < 2 or day < today - 7 then return; end if;
  days := old.days + 1 + now_days;
  return next;
end $$;

create or replace function public.my_streak() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.streak_of(auth.uid()) || jsonb_build_object(
    'repair', (select jsonb_build_object('day', r.day, 'days', r.days) from private.repair_for(auth.uid()) r),
    'repairs_left', case when exists (select 1 from public.streak_repairs x where x.user_id = auth.uid() and x.source = 'free'
      and x.month = date_trunc('month', private.today_of(auth.uid()))::date) then 0 else 1 end)
$$;

create or replace function public.repair_streak() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  gap date;
begin
  if me is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || 'repair', 0));
  select r.day into gap from private.repair_for(me) r;
  if gap is null then raise exception 'There is no streak to repair right now'; end if;
  begin
    insert into public.streak_repairs (user_id, day, month) values (me, gap, date_trunc('month', private.today_of(me))::date);
  exception when unique_violation then
    raise exception 'You already used this month''s repair';
  end;
  return public.my_streak();
end $$;

-- As before, plus each person's streak. A day counts once it has a clip.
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

revoke execute on function private.check_time_zone, private.check_clip, private.today_of, private.runs_of,
  private.streak_of, private.repair_for from public, anon, authenticated;
revoke execute on function public.post_daily, public.my_streak, public.repair_streak from public, anon;
grant execute on function public.post_daily, public.my_streak, public.repair_streak to authenticated;

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 4 $$;

commit;
