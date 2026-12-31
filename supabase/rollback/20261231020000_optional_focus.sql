-- Undoes supabase/migrations/20261231020000_optional_focus.sql. Posts made since
-- then keep their text; only new ones have to follow the old rule again.
begin;
alter table public.posts drop constraint if exists posts_workout_check;
alter table public.posts add constraint posts_workout_check check (char_length(workout) between 1 and 24) not valid;
alter table public.posts alter column workout drop default;
alter table public.live_sessions drop constraint if exists live_sessions_workout_check;
alter table public.live_sessions add constraint live_sessions_workout_check check (char_length(workout) between 1 and 24) not valid;
alter table public.live_sessions alter column workout drop default;
create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 2 $$;
commit;
