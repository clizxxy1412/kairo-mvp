-- Direct messages between two friends, and text and a length on single clips.
--
-- It only adds things, touches no existing row, and is safe to run more than once.
-- To go back, run supabase/rollback/20270101010000_messages_and_clip_text.sql.
begin;

---------------------------------------------------------------- direct messages

-- A direct chat is an ordinary chat with a key made of its two people, so there is
-- never more than one between them.
alter table public.chats add column if not exists direct_key text;
create unique index if not exists chats_one_direct on public.chats (direct_key);

create or replace function private.is_direct(chat uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chats where id = chat and direct_key is not null)
$$;
-- In a direct chat you can write only while you are friends.
create or replace function private.may_write(chat uuid, who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.in_chat(chat, who) and (not private.is_direct(chat)
    or exists (select 1 from public.chat_members m where m.chat_id = chat and m.user_id <> who and private.are_friends(m.user_id, who)))
$$;

-- The chat with a friend, made the first time it is opened.
create or replace function public.open_direct(person uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pair text := least(me, person) || ':' || greatest(me, person); chat uuid;
begin
  if me is null or person is null or me = person or not private.are_friends(me, person) then
    raise exception 'You can only message people in your crew';
  end if;
  -- Two people opening it at the same moment get the same chat.
  insert into public.chats (name, created_by, direct_key) values ('Direct message', me, pair) on conflict (direct_key) do nothing;
  select c.id into chat from public.chats c where c.direct_key = pair;
  insert into public.chat_members (chat_id, user_id) values (chat, me), (chat, person) on conflict do nothing;
  return chat;
end $$;

-- As before, but nobody can be added to a direct chat.
create or replace function public.add_to_chat(chat uuid, people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not private.in_chat(chat, me) then raise exception 'You are not in that chat'; end if;
  if private.is_direct(chat) then raise exception 'Start a group chat to talk with more people'; end if;
  if exists (select 1 from unnest(people) p where not private.are_friends(me, p)) then
    raise exception 'You can only add people from your crew';
  end if;
  insert into public.chat_members (chat_id, user_id) select chat, p from unnest(people) p on conflict do nothing;
  if (select count(*) from public.chat_members where chat_id = chat) > 50 then
    raise exception 'A chat can have up to 50 people';
  end if;
end $$;

-- Nobody can leave or be removed from one either. It ends when one of the two
-- deletes their account, along with its messages.
drop policy if exists "leave or remove" on public.chat_members;
create policy "leave or remove" on public.chat_members for delete to authenticated
  using (not private.is_direct(chat_id) and (user_id = auth.uid()
    or exists (select 1 from public.chats c where c.id = chat_id and c.created_by = auth.uid())));
create or replace function private.on_chat_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.chats c where c.id = old.chat_id
    and (c.direct_key is not null or not exists (select 1 from public.chat_members m where m.chat_id = c.id));
  return old;
end $$;

drop policy if exists "send messages" on public.messages;
create policy "send messages" on public.messages for insert to authenticated
  with check (user_id = auth.uid() and private.may_write(chat_id, auth.uid())
    and shared = (post_id is not null)
    and (post_id is null or exists (select 1 from public.posts p where p.id = post_id)));

-- As before, plus whether a chat is a direct one.
create or replace function public.my_chats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(r.chat order by r.at desc), '[]') from (
    select coalesce(l.created_at, c.created_at) as at, jsonb_build_object(
      'id', c.id, 'name', c.name, 'direct', c.direct_key is not null, 'created_by', c.created_by,
      'members', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'name', p.name,
                    'bio', p.bio, 'avatar_path', p.avatar_path) order by p.name), '[]')
                  from public.chat_members o join public.profiles p on p.id = o.user_id where o.chat_id = c.id),
      'last', case when l.id is null then null else jsonb_build_object(
                'user_id', l.user_id, 'body', l.body, 'shared', l.shared, 'created_at', l.created_at) end,
      'unread', (select count(*) from public.messages x
                  where x.chat_id = c.id and x.created_at > mine.read_at and x.user_id <> auth.uid())
    ) as chat
    from public.chats c
    join public.chat_members mine on mine.chat_id = c.id and mine.user_id = auth.uid()
    left join lateral (select * from public.messages x where x.chat_id = c.id order by x.created_at desc limit 1) l on true
    -- A one-to-one chat with someone you blocked, or who blocked you, is out of sight.
    where c.direct_key is null or exists (select 1 from public.chat_members o join public.profiles p on p.id = o.user_id
      where o.chat_id = c.id and o.user_id <> auth.uid() and not private.is_blocked(o.user_id, auth.uid()))
  ) r
$$;

---------------------------------------------------------------- clips

-- overlay_y is how far down the picture the text sits, from 0 to 1. hold_s is how
-- long a photo shows; null is the usual second and a half.
alter table public.clips add column if not exists overlay text not null default '' check (char_length(overlay) <= 80);
alter table public.clips add column if not exists overlay_y real not null default 0.5 check (overlay_y between 0 and 1);
alter table public.clips add column if not exists hold_s smallint check (hold_s between 1 and 30);
grant insert (overlay, overlay_y, hold_s), update (overlay, overlay_y, hold_s) on public.clips to authenticated;

-- A clip that is uploading must never get stuck on a word, so there the text is
-- dropped. Someone who is editing is told.
create or replace function private.check_overlay() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.clean(new.overlay) then
    if tg_op = 'UPDATE' then raise exception 'That has a word that is not allowed here'; end if;
    new.overlay := '';
  end if;
  return new;
end $$;
create or replace trigger overlay_ok before insert or update of overlay on public.clips
  for each row execute function private.check_overlay();

---------------------------------------------------------------- who may call what

revoke execute on function private.is_direct, private.may_write, private.check_overlay from public, anon, authenticated;
grant execute on function private.is_direct, private.may_write to authenticated;
revoke execute on function public.open_direct from public, anon;
grant execute on function public.open_direct to authenticated;

create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 6 $$;

commit;
notify pgrst, 'reload schema';
