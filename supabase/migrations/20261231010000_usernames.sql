-- Usernames: which names are reserved, and an answer to "is this one free?" as
-- someone types.
--
-- Two people have never been able to hold the same name: profiles.username has
-- been unique, and lowercase only, since the first version. So there are no
-- duplicates to find, and nobody is asked to change their name.
--
-- It only adds things, touches no existing row, and is safe to run more than
-- once. To undo it, run supabase/rollback/20261231010000_usernames.sql.
begin;

-- Add a name here in Supabase > SQL Editor:
--   insert into private.reserved_usernames values ('name');
create table if not exists private.reserved_usernames (
  name text primary key check (name ~ '^[a-z]+$')
);
insert into private.reserved_usernames (name) values
  ('repeat'), ('kairo'), ('latent'),
  ('admin'), ('administrator'), ('mod'), ('moderator'), ('moderation'), ('owner'), ('founder'), ('ceo'), ('staff'), ('team'),
  ('official'), ('verified'), ('support'), ('help'), ('helpdesk'), ('security'), ('safety'), ('trust'), ('abuse'), ('legal'), ('privacy'),
  ('billing'), ('payments'), ('refunds'), ('premium'), ('creator'), ('creators'), ('press'), ('contact'), ('info'),
  ('system'), ('root'), ('bot'), ('service'), ('server'), ('api'), ('app'), ('webmaster'), ('postmaster'), ('noreply'),
  ('everyone'), ('here'), ('all'), ('me'), ('you'), ('user'), ('username'), ('anonymous'), ('deleted'), ('unknown'), ('null'), ('undefined'), ('none')
  on conflict do nothing;

-- Sees through the usual tricks: under_scores, l3tters as numbers, numbers on
-- the end, and our own name with an official-sounding word next to it.
create or replace function private.username_reserved(wanted text) returns boolean
language sql stable security definer set search_path = '' as $$
  with bare as (select replace(lower(wanted), '_', '') as b),
  forms as (
    select b as f from bare
    union select regexp_replace(b, '[0-9]+$', '') from bare
    union select translate(b, '013457', 'oieast') from bare
    union select translate(regexp_replace(b, '[0-9]+$', ''), '013457', 'oieast') from bare
  )
  select exists (
    select 1 from forms where f in (select name from private.reserved_usernames)
      or f ~ '^(the|real|its|get|join)?(repeat|kairo)(app|gym|fitness|hq|inc|team|staff|crew|admin|mod|owner|founder|official|verified|support|help|security|billing|premium|creators?|news)+$'
      or f ~ '^(admin|mod|team|staff|official|support|help|security|billing)(at|from)?(repeat|kairo)(app)?$')
$$;

-- Runs for new names only, so whoever already has one of these keeps it.
create or replace function private.before_username() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.username is distinct from old.username) and private.username_reserved(new.username) then
    raise exception 'That username is reserved. Try another one.';
  end if;
  return new;
end $$;
create or replace trigger username_allowed before insert or update of username on public.profiles
  for each row execute function private.before_username();

-- 'free', 'taken', 'reserved' or 'invalid'. Only a hint while typing: the unique
-- rule on the column decides when two people send the same name at once.
create or replace function public.username_status(wanted text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when wanted is null or wanted !~ '^[a-z0-9_]{3,20}$' then 'invalid'
    when exists (select 1 from public.profiles where username = wanted and id = auth.uid()) then 'free'
    when exists (select 1 from public.profiles where username = wanted) then 'taken'
    when private.username_reserved(wanted) then 'reserved'
    else 'free'
  end
$$;

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 2 $$;

revoke all on private.reserved_usernames from public, anon, authenticated;
revoke execute on function private.username_reserved, private.before_username from public, anon, authenticated;
revoke execute on function public.username_status, public.schema_version from public, anon;
grant execute on function public.username_status, public.schema_version to authenticated;

commit;
notify pgrst, 'reload schema';
