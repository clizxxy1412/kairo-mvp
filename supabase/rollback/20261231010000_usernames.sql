-- Undoes supabase/migrations/20261231010000_usernames.sql. No account is changed.
-- Paste into Supabase > SQL Editor. Nothing runs this file by itself.
begin;
drop trigger if exists username_allowed on public.profiles;
drop function if exists private.before_username();
drop function if exists public.username_status(text);
drop function if exists private.username_reserved(text);
drop table if exists private.reserved_usernames;
create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 1 $$;
commit;
notify pgrst, 'reload schema';
