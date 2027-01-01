-- Goes back to the version before supabase/migrations/20270101010000_messages_and_clip_text.sql.
-- No message is lost: direct chats stay, shown as a group of two called "Direct message".
begin;
drop trigger if exists overlay_ok on public.clips;
drop function if exists public.open_direct;
create or replace function public.add_to_chat(chat uuid, people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not private.in_chat(chat, me) then raise exception 'You are not in that chat'; end if;
  if exists (select 1 from unnest(people) p where not private.are_friends(me, p)) then
    raise exception 'You can only add people from your crew';
  end if;
  insert into public.chat_members (chat_id, user_id) select chat, p from unnest(people) p on conflict do nothing;
  if (select count(*) from public.chat_members where chat_id = chat) > 50 then
    raise exception 'A chat can have up to 50 people';
  end if;
end $$;

create or replace function private.on_chat_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.chats c where c.id = old.chat_id
    and not exists (select 1 from public.chat_members m where m.chat_id = c.id);
  return old;
end $$;

create or replace function public.my_chats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(r.chat order by r.at desc), '[]') from (
    select coalesce(l.created_at, c.created_at) as at, jsonb_build_object(
      'id', c.id, 'name', c.name, 'created_by', c.created_by,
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
  ) r
$$;

drop policy if exists "leave or remove" on public.chat_members;
create policy "leave or remove" on public.chat_members for delete to authenticated
  using (user_id = auth.uid()
    or exists (select 1 from public.chats c where c.id = chat_id and c.created_by = auth.uid()));
drop policy if exists "send messages" on public.messages;
create policy "send messages" on public.messages for insert to authenticated
  with check (user_id = auth.uid() and private.in_chat(chat_id, auth.uid())
    and shared = (post_id is not null)
    and (post_id is null or exists (select 1 from public.posts p where p.id = post_id)));
create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 5 $$;
commit;
notify pgrst, 'reload schema';
