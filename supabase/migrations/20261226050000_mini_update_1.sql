-- First mini update: comment replies, pinned comments, comment previews in the
-- inbox, and group chats. It only adds things, so the version of the site people
-- have open keeps working, and it is safe to run more than once.
begin;

---------------------------------------------------------------- comments

alter table public.comments add column if not exists parent_id uuid references public.comments on delete cascade;
alter table public.comments add column if not exists pinned boolean not null default false;
create index if not exists comments_parent_id_idx on public.comments (parent_id);
create unique index if not exists comments_one_pin_per_post on public.comments (post_id) where pinned;
grant insert (parent_id) on public.comments to authenticated;

alter table public.notifications add column if not exists comment_id uuid references public.comments on delete cascade;
create index if not exists notifications_comment_id_idx on public.notifications (comment_id);
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('request', 'accepted', 'prop', 'comment', 'reply', 'nudge'));

-- A comment and its notification are saved at the same instant, so older ones can be matched up.
update public.notifications n set comment_id = c.id from public.comments c
  where n.type = 'comment' and n.comment_id is null
    and c.post_id = n.post_id and c.user_id = n.actor_id and c.created_at = n.created_at;

-- Threads are one level deep: answering a reply joins the same thread.
create or replace function private.before_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare parent public.comments;
begin
  if new.parent_id is null then return new; end if;
  select * into parent from public.comments where id = new.parent_id;
  if parent.id is null or parent.post_id <> new.post_id or private.is_blocked(parent.user_id, new.user_id) then
    raise exception 'That comment is not there any more';
  end if;
  -- Kept for on_comment, which tells the person who was actually answered.
  perform set_config('kairo.answered', parent.user_id::text, true);
  new.parent_id := coalesce(parent.parent_id, parent.id);
  return new;
end $$;
create or replace trigger comment_thread before insert on public.comments
  for each row execute function private.before_comment();

create or replace function private.on_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid; answered uuid;
begin
  select user_id into owner from public.posts where id = new.post_id;
  if new.parent_id is not null then
    answered := nullif(current_setting('kairo.answered', true), '')::uuid;
    -- Someone who can no longer see the workout is not told about it.
    if answered <> new.user_id and (answered = owner or private.are_friends(answered, owner)) then
      insert into public.notifications (user_id, actor_id, type, post_id, comment_id)
        values (answered, new.user_id, 'reply', new.post_id, new.id);
    end if;
  end if;
  if owner <> new.user_id and owner is distinct from answered then
    insert into public.notifications (user_id, actor_id, type, post_id, comment_id)
      values (owner, new.user_id, 'comment', new.post_id, new.id);
  end if;
  return new;
end $$;

-- Whoever posted the workout can pin one comment on it.
create or replace function public.pin_comment(comment uuid, pin boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare post uuid;
begin
  select c.post_id into post from public.comments c join public.posts p on p.id = c.post_id
    where c.id = comment and c.parent_id is null and p.user_id = auth.uid();
  if post is null then raise exception 'You can only pin comments on your own workouts'; end if;
  update public.comments set pinned = false where post_id = post and pinned;
  if pin then update public.comments set pinned = true where id = comment; end if;
end $$;

---------------------------------------------------------------- group chats

create table if not exists public.chats (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(trim(name)) between 1 and 40),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_members (
  chat_id   uuid not null references public.chats on delete cascade,
  user_id   uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  read_at   timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index if not exists chat_members_user_id_idx on public.chat_members (user_id);

-- shared says a workout was attached, even after that workout is deleted.
create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chats on delete cascade,
  user_id    uuid not null references public.profiles on delete cascade,
  body       text not null default '' check (char_length(body) <= 1000),
  post_id    uuid references public.posts on delete set null,
  shared     boolean not null default false,
  created_at timestamptz not null default now(),
  check (shared or char_length(trim(body)) > 0)
);
create index if not exists messages_chat_id_idx on public.messages (chat_id, created_at desc);
create index if not exists messages_user_id_idx on public.messages (user_id);
create index if not exists messages_post_id_idx on public.messages (post_id);

create or replace function private.in_chat(chat uuid, who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chat_members where chat_id = chat and user_id = who)
$$;
revoke execute on all functions in schema private from public;
grant execute on function private.in_chat to authenticated;

alter table public.chats        enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages     enable row level security;

drop policy if exists "see own chats" on public.chats;
create policy "see own chats" on public.chats for select to authenticated
  using (private.in_chat(id, auth.uid()));

drop policy if exists "see chat members" on public.chat_members;
create policy "see chat members" on public.chat_members for select to authenticated
  using (private.in_chat(chat_id, auth.uid()));
drop policy if exists "leave or remove" on public.chat_members;
create policy "leave or remove" on public.chat_members for delete to authenticated
  using (user_id = auth.uid()
    or exists (select 1 from public.chats c where c.id = chat_id and c.created_by = auth.uid()));

drop policy if exists "read messages" on public.messages;
create policy "read messages" on public.messages for select to authenticated
  using (private.in_chat(chat_id, auth.uid()) and not private.is_blocked(user_id, auth.uid()));
-- The post lookup goes through "see posts", so only workouts you can see can be shared.
-- Sharing one never shows it to anyone new: it opens only for the poster's friends.
drop policy if exists "send messages" on public.messages;
create policy "send messages" on public.messages for insert to authenticated
  with check (user_id = auth.uid() and private.in_chat(chat_id, auth.uid())
    and shared = (post_id is not null)
    and (post_id is null or exists (select 1 from public.posts p where p.id = post_id)));
drop policy if exists "delete own messages" on public.messages;
create policy "delete own messages" on public.messages for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.chats, public.chat_members, public.messages from anon, authenticated;
grant select on public.chats, public.chat_members, public.messages to authenticated;
grant delete on public.chat_members, public.messages to authenticated;
grant insert (chat_id, user_id, body, post_id, shared) on public.messages to authenticated;

-- A chat goes away with its last member.
create or replace function private.on_chat_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.chats c where c.id = old.chat_id
    and not exists (select 1 from public.chat_members m where m.chat_id = c.id);
  return old;
end $$;
create or replace trigger chat_left after delete on public.chat_members
  for each row execute function private.on_chat_left();

-- You can add your own friends to a chat you are in.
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

create or replace function public.create_chat(chat_name text, people uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare chat uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into public.chats (name, created_by) values (trim(chat_name), auth.uid()) returning id into chat;
  insert into public.chat_members (chat_id, user_id) values (chat, auth.uid());
  perform public.add_to_chat(chat, people);
  return chat;
end $$;

create or replace function public.read_chat(chat uuid) returns void
language sql security definer set search_path = '' as $$
  update public.chat_members set read_at = now() where chat_id = chat and user_id = auth.uid()
$$;

-- Your chats, newest activity first. Runs with your own permissions.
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

---------------------------------------------------------------- reports

alter table public.reports add column if not exists message_id uuid references public.messages on delete cascade;
alter table public.reports drop constraint if exists reports_check;
alter table public.reports add constraint reports_check
  check (num_nonnulls(post_id, comment_id, user_id, message_id) = 1);
grant insert (message_id) on public.reports to authenticated;

---------------------------------------------------------------- version

-- The app asks for this and keeps new features hidden until the database has them.
create or replace function public.schema_version() returns int
language sql immutable set search_path = '' as $$ select 1 $$;

revoke execute on function public.pin_comment, public.add_to_chat, public.create_chat, public.read_chat,
  public.my_chats, public.schema_version from public, anon;
grant execute on function public.pin_comment, public.add_to_chat, public.create_chat, public.read_chat,
  public.my_chats, public.schema_version to authenticated;

commit;
notify pgrst, 'reload schema';
