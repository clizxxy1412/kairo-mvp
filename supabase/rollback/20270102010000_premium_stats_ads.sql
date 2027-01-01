-- Goes back to the version before supabase/migrations/20270102010000_premium_stats_ads.sql.
-- Subscriptions, verified people and usage numbers stay stored, so running the
-- migration again brings Premium back for everyone who paid.
begin;
drop trigger if exists music_ok on public.posts;
drop function if exists public.record_subscription, public.my_premium, public.marks, public.note, public.feed_ads, public.report_ad,
  public.admin_stats, public.admin_switch, public.admin_gift, public.admin_verify;
create or replace function public.my_streak() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.streak_of(auth.uid()) || jsonb_build_object(
    'repair', (select jsonb_build_object('day', r.day, 'days', r.days) from private.repair_for(auth.uid()) r),
    'repairs_left', case when exists (select 1 from public.streak_repairs x where x.user_id = auth.uid() and x.source = 'free'
      and x.month = date_trunc('month', private.today_of(auth.uid()))::date) then 0 else 1 end)
$$;

-- Repairs made with Premium keep counting; they only look like ordinary ones to the app.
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

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 6 $$;
commit;
notify pgrst, 'reload schema';
