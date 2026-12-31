-- Splits are gone from the app, so what a post was about is now free text that
-- may be left empty: posts.workout holds the answer to "What's your focus?".
--
-- No row changes. Everyone's old splits stay in public.splits; the app no longer
-- shows them. Safe to run more than once. To undo it, run
-- supabase/rollback/20261231020000_optional_focus.sql.
begin;

alter table public.posts drop constraint if exists posts_workout_check;
alter table public.posts add constraint posts_workout_check check (char_length(workout) <= 60);
alter table public.posts alter column workout set default '';

alter table public.live_sessions drop constraint if exists live_sessions_workout_check;
alter table public.live_sessions add constraint live_sessions_workout_check check (char_length(workout) <= 60);
alter table public.live_sessions alter column workout set default '';

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 3 $$;

commit;
