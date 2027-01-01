-- Premium, usage numbers for the team, and one ad slot.
--
-- Everything starts switched off: private.config 'premium' and 'ads' are 0. It only
-- adds things, changes no existing row, and is safe to run more than once. To go
-- back, run supabase/rollback/20270102010000_premium_stats_ads.sql.
begin;

insert into private.config (key, value) values
  ('premium', 0),           -- 1 shows Premium to everyone
  ('ads', 0),               -- 1 shows ads to free members
  ('premium_repairs', 3)    -- streak repairs a month with Premium; everyone has 1
  on conflict do nothing;

---------------------------------------------------------------- subscriptions

-- One row per subscription at a store. Only the purchases function writes here,
-- after the store itself confirmed what it says.
create table if not exists private.subscriptions (
  id         text primary key,
  user_id    uuid not null references auth.users on delete cascade,
  store      text not null check (store in ('apple', 'google', 'gift')),
  product    text not null check (char_length(product) <= 100),
  status     text not null check (status in ('active', 'grace', 'cancelled', 'hold', 'expired', 'refunded')),
  trial      boolean not null default false,
  expires_at timestamptz not null,
  -- When the store said so. Older news that arrives late is ignored.
  told_at    timestamptz not null,
  -- Made with a store's test account, such as by app reviewers. Works, but is not counted.
  sandbox    boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_user on private.subscriptions (user_id);
create table if not exists private.subscription_log (
  subscription text not null references private.subscriptions on delete cascade,
  event        text not null check (event in ('trial', 'started', 'converted', 'renewed', 'cancelled', 'refunded')),
  at           timestamptz not null default now()
);
create index if not exists subscription_log_at on private.subscription_log (at);

-- A cancelled subscription lasts until the end of what was paid for. The extra hour
-- is for a renewal that reaches us a little late.
create or replace function private.is_premium(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.subscriptions s where s.user_id = who and s.status in ('active', 'grace', 'cancelled')
    and s.expires_at > now() - case when s.store = 'gift' then interval '0' else interval '1 hour' end)
$$;

-- What a store said about one subscription. "who" is empty for news sent by the
-- store, which then belongs to whoever claimed the subscription first.
-- "replaces" is the old id when a store gives a changed plan a new one.
create or replace function public.record_subscription(who uuid, sub_id text, from_store text, of_product text, new_status text,
  is_trial boolean, ends timestamptz, told timestamptz, is_sandbox boolean, replaces text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare old private.subscriptions; owner uuid; what text;
begin
  perform pg_advisory_xact_lock(hashtextextended(sub_id, 7));
  select * into old from private.subscriptions where id = sub_id;
  if old.id is null and replaces is not null then
    select user_id into owner from private.subscriptions where id = replaces;
  end if;
  owner := coalesce(old.user_id, owner, who);
  if owner is null then return 'unknown'; end if;
  if who is not null and owner <> who then return 'other_account'; end if;
  if old.id is not null then
    if old.told_at > told then return 'old_news'; end if;
    -- An earlier period of the same subscription, such as from restoring purchases.
    if from_store = 'apple' and ends < old.expires_at then return 'old_news'; end if;
  end if;
  -- A receipt from the phone does not say whether it will renew, so what was known stays.
  if new_status = 'paid' then
    new_status := case when old.status = 'cancelled' and ends = old.expires_at then 'cancelled' else 'active' end;
  end if;
  if old.id is null then
    insert into private.subscriptions (id, user_id, store, product, status, trial, expires_at, told_at, sandbox)
      values (sub_id, owner, from_store, of_product, new_status, is_trial, ends, told, is_sandbox);
    what := case when new_status = 'refunded' then null when is_trial then 'trial' else 'started' end;
    -- The plan it replaces has moved here.
    update private.subscriptions set status = 'expired', told_at = told where id = replaces;
  else
    update private.subscriptions set product = of_product, status = new_status, trial = is_trial, expires_at = ends, told_at = told where id = sub_id;
    what := case
      when new_status = 'refunded' then case when old.status <> 'refunded' then 'refunded' end
      when new_status = 'cancelled' then case when old.status <> 'cancelled' then 'cancelled' end
      when new_status = 'active' and old.trial and not is_trial then 'converted'
      when new_status = 'active' and ends > old.expires_at then 'renewed' end;
  end if;
  if what is not null then insert into private.subscription_log (subscription, event) values (sub_id, what); end if;
  return 'ok';
end $$;

alter table public.settings add column if not exists show_badge boolean not null default true;
-- How the top of your profile looks. Only shown while you have Premium.
alter table public.settings add column if not exists look text not null default 'plain' check (look in ('plain', 'sand', 'gold', 'stone', 'ink'));

create or replace function public.my_premium() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', private.config_of('premium') = 1, 'active', private.is_premium(auth.uid())) || coalesce((
    select jsonb_build_object('store', s.store, 'product', s.product, 'status', s.status, 'trial', s.trial, 'expires_at', s.expires_at)
    from private.subscriptions s where s.user_id = auth.uid()
    order by s.status in ('active', 'grace', 'cancelled') desc, s.expires_at desc limit 1), '{}')
$$;

---------------------------------------------------------------- marks next to a name

-- Checked by a person on the team. Premium never gives this, and it is not for sale.
create table if not exists private.verified (user_id uuid primary key references public.profiles on delete cascade, by_admin uuid, at timestamptz not null default now());

-- For you, your friends, and one more person whose page is open.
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

---------------------------------------------------------------- what Premium adds

alter table public.streak_repairs drop constraint if exists streak_repairs_source_check;
alter table public.streak_repairs add constraint streak_repairs_source_check check (source in ('free', 'premium'));
create or replace function private.repairs_left(who uuid) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, case when private.is_premium(who) then private.config_of('premium_repairs') else 1 end
    - (select count(*) from public.streak_repairs x where x.user_id = who and x.month = date_trunc('month', private.today_of(who))::date))::int
$$;
create or replace function public.my_streak() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.streak_of(auth.uid()) || jsonb_build_object(
    'repair', (select jsonb_build_object('day', r.day, 'days', r.days) from private.repair_for(auth.uid()) r),
    'repairs_left', private.repairs_left(auth.uid()))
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
  if private.repairs_left(me) < 1 then raise exception 'You already used this month''s repair'; end if;
  -- The free one goes first.
  insert into public.streak_repairs (user_id, day, month, source)
    select me, gap, m, case when exists (select 1 from public.streak_repairs x where x.user_id = me and x.month = m and x.source = 'free') then 'premium' else 'free' end
    from (select date_trunc('month', private.today_of(me))::date as m) t;
  return public.my_streak();
end $$;

create table if not exists private.premium_tracks (id text primary key);
insert into private.premium_tracks (id) values ('night-drive'), ('sled-push'), ('golden-hour'), ('final-set') on conflict do nothing;
-- Music that is already on a video stays when Premium ends.
create or replace function private.check_music() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.music is null or (tg_op = 'UPDATE' and new.music ->> 'track' is not distinct from old.music ->> 'track') then return new; end if;
  if exists (select 1 from private.premium_tracks t where t.id = new.music ->> 'track') and not private.is_premium(new.user_id) then
    raise exception 'That track is for Premium members';
  end if;
  return new;
end $$;
create or replace trigger music_ok before insert or update of music on public.posts for each row execute function private.check_music();

---------------------------------------------------------------- usage numbers

-- That something happened on a day, never what was in it. Both words come from the
-- lists below, so nobody's own words, video or messages can end up here.
create table if not exists private.events (
  user_id uuid not null references auth.users on delete cascade,
  event   text not null check (event in ('open', 'paywall', 'buy_tap', 'invite_sent', 'ad_seen', 'ad_tap')),
  detail  text not null default '' check (detail in ('', 'settings', 'track', 'export', 'first_video', 'repair', 'look', 'library', 'badge')),
  day     date not null,
  primary key (user_id, day, event, detail)
);
create index if not exists events_day on private.events (day, event);
create or replace function public.note(what text, about text default '') returns void
language sql security definer set search_path = '' as $$
  insert into private.events (user_id, event, detail, day)
    select p.id, what, coalesce(about, ''), private.today_of(p.id) from public.profiles p where p.id = auth.uid()
    on conflict do nothing
$$;

---------------------------------------------------------------- ads

-- The kinds are a list on purpose: there is no kind for diet pills, weight loss or
-- anything that shames a body. Everyone who sees ads sees the same ones.
create table if not exists private.ads (
  id      uuid primary key default gen_random_uuid(),
  sponsor text not null check (char_length(sponsor) between 1 and 40),
  title   text not null check (char_length(title) between 1 and 60),
  body    text not null default '' check (char_length(body) <= 140),
  link    text not null check (link ~ '^https://'),
  kind    text not null check (kind in ('gear', 'clothing', 'gym', 'app', 'event')),
  active  boolean not null default false
);
create table if not exists private.ad_reports (
  ad uuid not null references private.ads on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (ad, user_id)
);
create or replace function public.feed_ads() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'sponsor', a.sponsor, 'title', a.title, 'body', a.body, 'link', a.link) order by a.id), '[]')
  from private.ads a
  where a.active and private.config_of('ads') = 1 and not private.is_premium(auth.uid())
    and exists (select 1 from auth.users u where u.id = auth.uid() and u.created_at < now() - interval '7 days')
    and not exists (select 1 from private.ad_reports r where r.ad = a.id and r.user_id = auth.uid())
$$;
create or replace function public.report_ad(ad uuid) returns void
language sql security definer set search_path = '' as $$
  insert into private.ad_reports (ad, user_id) select a.id, auth.uid() from private.ads a where a.id = ad and auth.uid() is not null on conflict do nothing
$$;

---------------------------------------------------------------- for admins

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := current_date;
begin
  perform private.need_admin();
  return (
    with people as (select p.id, u.created_at from public.profiles p join auth.users u on u.id = p.id),
    -- Everyone who had the full 48 hours, and joined in the last 30 days.
    fresh as (select p.id,
        exists (select 1 from public.friendships f where f.accepted and p.id in (f.user_a, f.user_b) and f.created_at < p.created_at + interval '48 hours')
        and exists (select 1 from public.posts o where o.user_id = p.id and o.daily and o.created_at < p.created_at + interval '48 hours') as done
      from people p where p.created_at between now() - interval '32 days' and now() - interval '48 hours'),
    -- Came back on exactly that day. Only people who joined after counting began.
    back as (select n.days, count(*) as of_all, count(*) filter (where exists (select 1 from private.events e
        where e.user_id = p.id and e.event = 'open' and e.day = p.created_at::date + n.days)) as came
      from people p cross join (values (1), (7), (30)) n (days)
      where p.created_at::date + n.days < today and p.created_at::date >= (select min(day) from private.events) group by n.days),
    week as (select c.user_id, c.local_date from public.clips c where c.local_date > today - 7),
    videos as (select p.id from public.posts p where p.daily and p.local_date > today - 7),
    logs as (select l.event, count(*) as n from private.subscription_log l join private.subscriptions s on s.id = l.subscription
      where not s.sandbox and s.store <> 'gift' and l.at > now() - interval '30 days' group by l.event)
    select jsonb_build_object(
      'premium', private.config_of('premium') = 1, 'ads', private.config_of('ads') = 1,
      'ads_ready', (select count(*) from private.ads where active), 'ad_reports', (select count(*) from private.ad_reports),
      'activation', (select jsonb_build_object('people', count(*), 'done', count(*) filter (where done)) from fresh),
      'retention', (select coalesce(jsonb_agg(jsonb_build_object('day', b.days, 'people', b.of_all, 'done', b.came) order by b.days), '[]') from back b),
      'active_today', (select count(distinct user_id) from private.events where event = 'open' and day >= today - 1),
      'active_week', (select count(distinct user_id) from private.events where event = 'open' and day > today - 7),
      'invites', jsonb_build_object(
        'sent', (select count(*) from private.events where event = 'invite_sent' and day > today - 30),
        'accepted', (select count(*) from private.invite_uses i where i.source = 'member' and i.created_at > now() - interval '30 days'),
        'activated', (select count(*) from private.invite_uses i where i.source = 'member' and i.created_at > now() - interval '30 days'
          and exists (select 1 from public.posts o where o.user_id = i.user_id and o.daily))),
      'clips_per_day', (select round(count(*)::numeric / nullif(count(distinct (user_id, local_date)), 0), 1) from week),
      'videos_week', (select count(*) from videos),
      'reactions', (select round((select count(*) from public.props r where r.post_id in (select id from videos))::numeric / nullif(count(*), 0), 1) from videos),
      'streak', (select round(avg((private.streak_of(e.user_id) ->> 'current')::int), 1) from (select distinct user_id from private.events where event = 'open' and day > today - 7) e),
      'repairs', (select count(*) from public.streak_repairs where created_at > now() - interval '30 days'),
      'paywall', (select count(distinct user_id) from private.events where event = 'paywall' and day > today - 30),
      'trials', coalesce((select n from logs where event = 'trial'), 0),
      'converted', coalesce((select n from logs where event = 'converted'), 0),
      'started', coalesce((select n from logs where event = 'started'), 0),
      'renewed', coalesce((select n from logs where event = 'renewed'), 0),
      'cancelled', coalesce((select n from logs where event = 'cancelled'), 0),
      'refunded', coalesce((select n from logs where event = 'refunded'), 0),
      'members', (select count(distinct user_id) from private.subscriptions s where s.status in ('active', 'grace', 'cancelled') and s.expires_at > now() and not s.sandbox and s.store <> 'gift'),
      'gifts', (select count(*) from private.subscriptions s where s.store = 'gift' and s.expires_at > now()),
      'verified', (select coalesce(jsonb_agg(p.username order by p.username), '[]') from private.verified v join public.profiles p on p.id = v.user_id)));
end $$;
create or replace function public.admin_switch(what text, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if what not in ('premium', 'ads') then raise exception 'Unknown switch'; end if;
  update private.config set value = yes::int where key = what;
  insert into private.moderation_log (admin, action, detail) values (auth.uid(), 'switch', jsonb_build_object('what', what, 'on', yes));
end $$;
-- Premium without paying, for testers and partners. 0 days takes it back.
create or replace function public.admin_gift(who text, days int) returns void
language plpgsql security definer set search_path = '' as $$
declare them uuid := (select id from public.profiles where username = lower(trim(leading '@' from trim(who))));
begin
  perform private.need_admin();
  if them is null then raise exception 'There is nobody called %', who; end if;
  if days not between 0 and 366 then raise exception 'Choose up to 366 days'; end if;
  insert into private.subscriptions (id, user_id, store, product, status, expires_at, told_at)
    values ('gift:' || them, them, 'gift', 'gift', 'active', now() + make_interval(days => days), now())
    on conflict (id) do update set expires_at = excluded.expires_at, told_at = now();
  insert into private.moderation_log (admin, action, detail) values (auth.uid(), 'gift', jsonb_build_object('person', them, 'days', days));
end $$;
create or replace function public.admin_verify(who text, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare them uuid := (select id from public.profiles where username = lower(trim(leading '@' from trim(who))));
begin
  perform private.need_admin();
  if them is null then raise exception 'There is nobody called %', who; end if;
  if yes then insert into private.verified (user_id, by_admin) values (them, auth.uid()) on conflict do nothing;
  else delete from private.verified where user_id = them; end if;
  insert into private.moderation_log (admin, action, detail) values (auth.uid(), 'verify', jsonb_build_object('person', them, 'on', yes));
end $$;

---------------------------------------------------------------- who may call what

revoke all on private.subscriptions, private.subscription_log, private.verified, private.premium_tracks, private.events, private.ads, private.ad_reports
  from public, anon, authenticated;
revoke execute on function private.is_premium, private.repairs_left, private.check_music from public, anon, authenticated;
-- Only the purchases function, with the server's own key.
revoke execute on function public.record_subscription from public, anon, authenticated;
grant execute on function public.record_subscription to service_role;
revoke execute on function public.my_premium, public.marks, public.note, public.feed_ads, public.report_ad,
  public.admin_stats, public.admin_switch, public.admin_gift, public.admin_verify from public, anon;
grant execute on function public.my_premium, public.marks, public.note, public.feed_ads, public.report_ad,
  public.admin_stats, public.admin_switch, public.admin_gift, public.admin_verify to authenticated;

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 7 $$;

commit;
notify pgrst, 'reload schema';
