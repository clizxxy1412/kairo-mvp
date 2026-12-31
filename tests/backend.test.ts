// Checks the database rules with real accounts. Needs a throwaway Supabase
// project (or a local copy) with schema.sql and the migrations applied and email confirmation off:
//   KAIRO_TEST_URL=… KAIRO_TEST_KEY=… npx tsx --test tests/backend.test.ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import test, { before } from 'node:test';

const url = process.env.KAIRO_TEST_URL!;
const key = process.env.KAIRO_TEST_KEY!;
const tag = Date.now().toString(36);
type User = { db: SupabaseClient; id: string; name: string };
const anon = createClient(url, key, { auth: { persistSession: false } });
const day = new Date().toISOString().slice(0, 10);
const PPL = ['Push', null, 'Pull', null, 'Legs', null, null];
let ann: User, bob: User, cat: User;

async function join(name: string): Promise<User> {
  const db = createClient(url, key, { auth: { persistSession: false, storageKey: name } });
  const { data, error } = await db.auth.signUp({ email: `${name}.${tag}@example.com`, password: 'correct-horse' });
  assert.ifError(error);
  const id = data.user!.id;
  assert.ifError((await db.from('profiles').insert({ id, name, username: `${name}_${tag}` })).error);
  return { db, id, name };
}
async function post(u: User, extra = {}) {
  const id = crypto.randomUUID();
  const media_path = `${u.id}/${id}.ktl`;
  const cover_path = `${u.id}/${id}.jpg`;
  for (const p of [media_path, cover_path])
    assert.ifError((await u.db.storage.from('media').upload(p, new Uint8Array([1, 2, 3]))).error);
  const row = { id, user_id: u.id, kind: 'timelapse', media_path, cover_path, workout: 'Legs', local_date: day, ...extra };
  return { row, error: (await u.db.from('posts').insert(row)).error };
}
const refused = (r: { error: unknown }) => assert.ok(r.error, 'should have been refused');
const cards = async (u: User) => (await u.db.from('post_cards').select('*')).data!;
const crew = async (u: User) => (await u.db.rpc('crew')).data as any[];

before(async () => {
  [ann, bob, cat] = await Promise.all(['ann', 'bob', 'cat'].map(join));
});

test('signed-out visitors get nothing', async () => {
  for (const t of ['profiles', 'posts', 'post_cards', 'invites', 'reports', 'chats', 'chat_members', 'messages']) refused(await anon.from(t).select('*'));
  for (const f of ['crew', 'my_chats', 'schema_version']) refused(await anon.rpc(f));
});

test('usernames are unique and well formed', async () => {
  refused(await cat.db.from('profiles').update({ username: `ann_${tag}` }).eq('id', cat.id));
  refused(await cat.db.from('profiles').update({ username: 'Has Space' }).eq('id', cat.id));
  await cat.db.from('profiles').update({ name: 'hacked' }).eq('id', ann.id);
  assert.equal((await cat.db.from('profiles').select('name').eq('id', ann.id).single()).data!.name, 'ann');
});

test('username availability, reserved names, and two people at once', async () => {
  const status = async (u: User, wanted: string) => (await u.db.rpc('username_status', { wanted })).data;
  assert.equal(await status(cat, `ann_${tag}`), 'taken');
  assert.equal(await status(ann, `ann_${tag}`), 'free');
  assert.equal(await status(cat, `free_${tag}`), 'free');
  for (const bad of ['ab', 'Ann', 'a'.repeat(21), 'has space', '']) assert.equal(await status(cat, bad), 'invalid');
  for (const no of ['admin', 'adm1n', '_ad_min_', 'support99', 'repeat', 'r3peat', 'repeat_app', 'repeat_support', 'team_repeat', 'kairo', 'verified']) assert.equal(await status(cat, no), 'reserved', no);
  for (const yes of ['repeat_reps', 'modern_lifts', 'teammate', 'adminton', 'helper_joe']) assert.equal(await status(cat, yes), 'free', yes);
  refused(await anon.rpc('username_status', { wanted: 'someone' }));

  const rename = (u: User, username: string) => u.db.from('profiles').update({ username }).eq('id', u.id);
  refused(await rename(cat, 'repeat_support'));
  refused(await cat.db.from('profiles').upsert({ id: cat.id, name: 'cat', username: 'admin' }));
  for (let i = 0; i < 5; i++) {
    const both = await Promise.all([rename(bob, `race${i}_${tag}`), rename(cat, `race${i}_${tag}`)]);
    assert.equal(both.filter((r) => r.error).length, 1);
    assert.match(both.find((r) => r.error)!.error!.message, /profiles_username_key/);
  }
  for (const u of [bob, cat]) assert.ifError((await rename(u, `${u.name}_${tag}`)).error);
});

test('split: day one can be corrected, bad splits are refused', async () => {
  assert.equal((await ann.db.rpc('save_split', { new_days: PPL, today: day })).data, day);
  assert.equal((await ann.db.rpc('save_split', { new_days: PPL, today: day })).data, day);
  refused(await ann.db.rpc('save_split', { new_days: PPL.map(() => null), today: day }));
  refused(await ann.db.rpc('save_split', { new_days: ['Push'], today: day }));
  refused(await ann.db.rpc('save_split', { new_days: PPL, today: '2020-01-01' }));
  refused(await ann.db.from('splits').insert({ user_id: ann.id, effective_from: '2020-01-01', days: PPL }));
});

test('friend requests need the other person to accept', async () => {
  assert.equal((await ann.db.rpc('add_friend', { target: bob.id })).data, 'requested');
  assert.equal((await ann.db.rpc('add_friend', { target: bob.id })).data, 'requested');
  assert.equal((await crew(bob)).length, 1);
  refused(await ann.db.from('friendships').update({ accepted: true }).eq('requested_by', ann.id));
  refused(await ann.db.rpc('add_friend', { target: ann.id }));
  assert.equal((await bob.db.from('notifications').select('type')).data![0].type, 'request');
  assert.equal((await bob.db.rpc('add_friend', { target: ann.id })).data, 'friends');
  assert.equal((await crew(bob)).length, 2);
});

test('posts and their files reach friends only', async () => {
  const { row, error } = await post(ann);
  assert.ifError(error);
  const hidden = await post(ann, { visibility: 'private' });
  assert.equal((await cards(ann)).length, 2);
  assert.deepEqual((await cards(bob)).map((c) => c.id), [row.id]);
  assert.equal((await cards(cat)).length, 0);
  const link = (u: User, path: string) => u.db.storage.from('media').createSignedUrl(path, 60);
  const signed = await link(bob, row.media_path);
  assert.ifError(signed.error);
  refused(await link(cat, row.media_path));
  refused(await link(bob, hidden.row.media_path));
  refused(await anon.storage.from('media').createSignedUrl(row.media_path, 60));
  // A private workout still counts as a day trained.
  assert.deepEqual((await crew(bob)).find((m) => m.profile.id === ann.id).trained, [day]);
});

test('nobody can post or upload as someone else, or backdate', async () => {
  refused(await cat.db.storage.from('media').upload(`${ann.id}/x.jpg`, new Uint8Array([1])));
  const id = crypto.randomUUID();
  const path = `${ann.id}/${id}.jpg`;
  refused(await cat.db.from('posts').insert({ id, user_id: ann.id, kind: 'photo', media_path: path, cover_path: path, workout: 'Legs', local_date: day }));
  refused(await post(cat, { local_date: '2026-01-01' }));
  refused(await post(cat, { user_id: cat.id, media_path: path }));
  const mine = (await cards(ann))[0];
  refused(await ann.db.from('posts').update({ local_date: '2026-01-01' }).eq('id', mine.id));
});

test('props and comments', async () => {
  const [card] = await cards(bob);
  assert.ifError((await bob.db.from('props').insert({ post_id: card.id, user_id: bob.id })).error);
  assert.ifError((await bob.db.from('comments').insert({ post_id: card.id, user_id: bob.id, body: 'strong' })).error);
  refused(await cat.db.from('props').insert({ post_id: card.id, user_id: cat.id }));
  refused(await cat.db.from('comments').insert({ post_id: card.id, user_id: cat.id, body: 'hi' }));
  const [seen] = await cards(bob);
  assert.deepEqual([seen.prop_count, seen.comment_count, seen.propped], [1, 1, true]);
  const got = (await ann.db.from('notifications').select('type, actor:profiles!notifications_actor_id_fkey(name)').order('id')).data!;
  assert.deepEqual(got.map((n) => n.type), ['accepted', 'prop', 'comment']);
  assert.equal((await cat.db.from('notifications').select('*')).data!.length, 0);
});

test('replies join one thread and tell the person who was answered', async () => {
  const [card] = await cards(bob);
  const say = async (u: User, body: string, parent_id?: string) =>
    u.db.from('comments').insert({ post_id: card.id, user_id: u.id, body, parent_id }).select('id, parent_id').single();
  const top = (await say(bob, 'how much weight?')).data!;
  const answer = (await say(ann, 'two plates', top.id)).data!;
  assert.equal(answer.parent_id, top.id);
  // Answering an answer stays in the same thread, and ann hears once, not twice.
  assert.equal((await say(bob, 'nice', answer.id)).data!.parent_id, top.id);
  const last = async (u: User) =>
    (await u.db.from('notifications').select('type, comment:comments(body), post:posts(cover_path)').order('id', { ascending: false })).data! as any[];
  assert.deepEqual([(await last(bob))[0].type, (await last(bob))[0].comment.body], ['reply', 'two plates']);
  const heard = await last(ann);
  assert.deepEqual(heard.slice(0, 2).map((n) => [n.type, n.comment.body]), [['reply', 'nice'], ['comment', 'how much weight?']]);
  assert.equal(heard[0].post.cover_path, card.cover_path);
  refused(await say(cat, 'hi', top.id));
  const other = (await post(ann)).row;
  refused(await bob.db.from('comments').insert({ post_id: other.id, user_id: bob.id, body: 'x', parent_id: top.id }));
  assert.ifError((await ann.db.from('posts').delete().eq('id', other.id)).error);
});

test('only the person who posted can pin, one comment at a time', async () => {
  const [card] = await cards(bob);
  const all = (await ann.db.from('comments').select('id, parent_id').eq('post_id', card.id).order('created_at')).data!;
  const [first, second] = all.filter((c) => !c.parent_id);
  refused(await bob.db.rpc('pin_comment', { comment: first.id, pin: true }));
  refused(await bob.db.from('comments').update({ pinned: true }).eq('id', first.id));
  refused(await bob.db.from('comments').insert({ post_id: card.id, user_id: bob.id, body: 'x', pinned: true }));
  refused(await ann.db.rpc('pin_comment', { comment: all.find((c) => c.parent_id)!.id, pin: true }));
  const pinned = async () => (await bob.db.from('comments').select('id').eq('pinned', true)).data!.map((c) => c.id);
  assert.ifError((await ann.db.rpc('pin_comment', { comment: first.id, pin: true })).error);
  assert.ifError((await ann.db.rpc('pin_comment', { comment: second.id, pin: true })).error);
  assert.deepEqual(await pinned(), [second.id]);
  assert.ifError((await ann.db.rpc('pin_comment', { comment: second.id, pin: false })).error);
  assert.deepEqual(await pinned(), []);
});

test('nudges: friends only, once a day', async () => {
  assert.ifError((await ann.db.from('nudges').insert({ from_user: ann.id, to_user: bob.id })).error);
  assert.equal((await ann.db.from('nudges').insert({ from_user: ann.id, to_user: bob.id })).error?.code, '23505');
  refused(await cat.db.from('nudges').insert({ from_user: cat.id, to_user: bob.id }));
});

test('live status shows to friends', async () => {
  assert.ifError((await ann.db.from('live_sessions').insert({ user_id: ann.id, workout: 'Push' })).error);
  assert.equal((await crew(bob)).find((m) => m.profile.id === ann.id).live.workout, 'Push');
});

test('an invite link connects two people, and codes are private', async () => {
  const code = (await ann.db.from('invites').select('code').single()).data!.code;
  assert.equal((await cat.db.from('invites').select('code').eq('user_id', ann.id)).data!.length, 0);
  refused(await cat.db.rpc('accept_invite', { invite_code: 'nope' }));
  assert.equal((await cat.db.rpc('accept_invite', { invite_code: code })).data, ann.id);
  assert.equal((await crew(cat)).length, 2);
});

test('a post and a live session may leave the focus empty', async () => {
  for (const workout of ['', 'x'.repeat(60)]) {
    const made = await post(ann, { workout });
    assert.ifError(made.error);
    await ann.db.from('posts').delete().eq('id', made.row.id);
  }
  refused(await post(ann, { workout: 'x'.repeat(61) }));
  await ann.db.from('live_sessions').delete().eq('user_id', ann.id);
  assert.ifError((await ann.db.from('live_sessions').insert({ user_id: ann.id, workout: '' })).error);
  await ann.db.from('live_sessions').delete().eq('user_id', ann.id);
});

const HOUR = 3600e3;
const dayFrom = (n: number) => new Date(Date.now() + n * 24 * HOUR).toISOString().slice(0, 10);
const dayIn = (zone: string) => new Date().toLocaleDateString('en-CA', { timeZone: zone });
/** Saves a clip filmed some hours ago, on the day the phone said it was. */
async function clip(u: User, hoursAgo: number, local_date: string, extra = {}) {
  const id = crypto.randomUUID();
  const row = {
    id, user_id: u.id, kind: 'timelapse', media_path: `${u.id}/${id}.ktl`, cover_path: `${u.id}/${id}.jpg`, focus: 'legs',
    duration_s: 60, local_date, recorded_at: new Date(Date.now() - hoursAgo * HOUR).toISOString(), ...extra,
  };
  return { id, row, error: (await u.db.from('clips').insert(row)).error };
}
const zone = (u: User, time_zone: string) => u.db.from('settings').upsert({ user_id: u.id, time_zone });
const streak = async (u: User) => (await u.db.rpc('my_streak')).data;
const daily = (u: User, use_clips: string[], extra = {}) =>
  u.db.rpc('post_daily', {
    day, media: `${u.id}/${crypto.randomUUID()}.ktl`, cover: `${u.id}/c.jpg`, use_clips, skip_clips: [], words: '', focus: 'legs', seconds: 60,
    audience: 'friends', sound: null, seen: null, ...extra,
  });

test('clips are private, belong to their owner, and carry a believable time', async () => {
  const u = await join('dee');
  const mine = await clip(u, 0, day);
  assert.ifError(mine.error);
  refused(await u.db.from('clips').insert(mine.row));
  assert.equal((await bob.db.from('clips').select('*')).data!.length, 0);
  refused(await anon.from('clips').select('*'));
  refused(await clip(bob, 0, day, { user_id: u.id }));
  refused(await clip(u, 0, dayFrom(-3)));
  refused(await clip(u, 24 * 40, dayFrom(-40)));
  refused(await clip(u, -5, day));
  refused(await u.db.from('clips').update({ local_date: dayFrom(-1) }).eq('id', mine.id));
  refused(await u.db.from('clips').update({ counts: true }).eq('id', mine.id));
  assert.ifError((await u.db.from('clips').update({ focus: 'recovery' }).eq('id', mine.id)).error);
  // Kept, but too late to count.
  const late = await clip(u, 24 * 6, dayFrom(-6));
  assert.ifError(late.error);
  assert.equal((await u.db.from('clips').select('counts').eq('id', late.id).single()).data!.counts, false);
});

test('a day has one daily video, however many times it is posted', async () => {
  const u = await join('eve');
  const [a, b, c] = [await clip(u, 1, day), await clip(u, 0.5, day), await clip(u, 0.2, day)];
  refused(await daily(bob, [a.id]));
  refused(await daily(u, []));
  refused(await u.db.from('posts').insert({ user_id: u.id, kind: 'timelapse', media_path: `${u.id}/x`, cover_path: `${u.id}/x`, local_date: day, daily: true }));
  const runs = await Promise.all([1, 2, 3, 4].map(() => daily(u, [a.id, b.id], { skip_clips: [c.id] })));
  runs.forEach((r) => assert.ifError(r.error));
  assert.equal(runs.filter((r) => r.data.posted).length, 1);
  const [post] = await cards(u);
  assert.equal((await cards(u)).length, 1);
  assert.equal(post.daily, true);
  const states = async () => (await u.db.from('clips').select('id, state, post_id')).data!.map((x) => [x.id, x.state, x.post_id]).sort();
  assert.deepEqual(await states(), [[a.id, 'posted', post.id], [b.id, 'posted', post.id], [c.id, 'left_out', null]].sort());

  // A later clip goes into the same post.
  const sound = { track: 'x', start: 3.5, volume: 0.6 };
  assert.equal((await daily(u, [c.id, a.id], { seen: post.media_path, skip_clips: [b.id], sound })).data.posted, true);
  const [again] = await cards(u);
  const places = (await u.db.from('clips').select('id, place').not('place', 'is', null).order('place')).data!;
  assert.deepEqual(places.map((x) => x.id), [c.id, a.id]);
  assert.deepEqual([again.id, again.music], [post.id, sound]);
  assert.notEqual(again.media_path, post.media_path);
  refused(await daily(u, [a.id], { seen: again.media_path, sound: { track: 'x', start: 1, volume: 9 } }));
  refused(await daily(u, [a.id], { seen: again.media_path, sound: { track: 'x' } }));

  assert.ifError((await u.db.from('posts').delete().eq('id', post.id)).error);
  assert.deepEqual(await states(), [[b.id, 'left_out', null]]);
  refused(await daily(u, [b.id], { seen: again.media_path }) .then((r) => ({ error: r.error ?? (r.data.posted ? null : 'stale') })));
});

test('streaks follow the time zone of the person', async () => {
  const u = await join('fay');
  refused(await zone(u, 'Mars/Base'));
  const [west, east] = ['Etc/GMT+12', 'Pacific/Kiritimati'];
  assert.ifError((await zone(u, west)).error);
  assert.deepEqual([(await streak(u)).current, (await streak(u)).longest], [0, 0]);
  const before = new Date(Date.parse(dayIn(west)) - 24 * HOUR).toISOString().slice(0, 10);
  assert.ifError((await clip(u, 36, before)).error);
  // Still yesterday in the west, already two days ago or more in the east.
  assert.equal((await streak(u)).current, 1);
  await zone(u, east);
  assert.equal((await streak(u)).current, 0);
  assert.equal((await streak(u)).longest, 1);
});

test('a day skipped by flying east does not end a streak', async () => {
  const u = await join('gil');
  await zone(u, 'UTC');
  assert.ifError((await clip(u, 20, dayFrom(-1))).error);
  assert.ifError((await clip(u, 0, dayFrom(1))).error);
  assert.equal((await streak(u)).current, 2);
});

test('one free streak repair a month', async () => {
  const u = await join('hal');
  await zone(u, 'UTC');
  refused(await u.db.rpc('repair_streak'));
  assert.ifError((await clip(u, 71, dayFrom(-3))).error);
  assert.ifError((await clip(u, 48, dayFrom(-2))).error);
  const s = await streak(u);
  assert.deepEqual([s.current, s.longest, s.repair, s.repairs_left], [0, 2, { day: dayFrom(-1), days: 3 }, 1]);
  refused(await u.db.from('streak_repairs').insert({ user_id: u.id, day: dayFrom(-1), month: '2026-01-01' }));
  const both = await Promise.all([u.db.rpc('repair_streak'), u.db.rpc('repair_streak')]);
  assert.equal(both.filter((r) => !r.error).length, 1);
  assert.deepEqual([(await streak(u)).current, (await streak(u)).repairs_left, (await streak(u)).repair], [3, 0, null]);
  assert.ifError((await clip(u, 0, day)).error);
  assert.equal((await streak(u)).current, 4);
  assert.equal((await crew(u))[0].streak.current, 4);
  assert.deepEqual((await crew(u))[0].trained.sort(), [dayFrom(-3), dayFrom(-2), day]);
});

test('group chats: members only, friends only, and shared workouts stay with friends', async () => {
  // bob and cat are both friends with ann, but not with each other.
  refused(await bob.db.rpc('create_chat', { chat_name: 'x', people: [cat.id] }));
  refused(await ann.db.rpc('create_chat', { chat_name: '  ', people: [bob.id] }));
  const chat = (await ann.db.rpc('create_chat', { chat_name: 'Crew', people: [bob.id] })).data as string;
  const chats = async (u: User) => (await u.db.rpc('my_chats')).data as any[];
  const read = async (u: User) => (await u.db.from('messages').select('*').eq('chat_id', chat).order('created_at')).data!;
  const send = (u: User, extra: object) => u.db.from('messages').insert({ chat_id: chat, user_id: u.id, ...extra });

  assert.equal((await chats(cat)).length, 0);
  refused(await send(cat, { body: 'let me in' }));
  refused(await cat.db.rpc('add_to_chat', { chat, people: [ann.id] }));
  refused(await cat.db.from('chat_members').insert({ chat_id: chat, user_id: cat.id }));
  refused(await ann.db.from('messages').insert({ chat_id: chat, user_id: bob.id, body: 'as bob' }));
  refused(await send(ann, { body: '' }));

  assert.ifError((await send(ann, { body: 'legs today?' })).error);
  const [card] = await cards(ann);
  assert.ifError((await send(ann, { shared: true, post_id: card.id })).error);
  assert.deepEqual((await chats(bob)).map((c) => [c.name, c.unread, c.members.length, c.last.shared]), [['Crew', 2, 2, true]]);
  assert.ifError((await bob.db.rpc('read_chat', { chat })).error);
  assert.equal((await chats(bob))[0].unread, 0);

  assert.ifError((await ann.db.rpc('add_to_chat', { chat, people: [cat.id] })).error);
  assert.equal((await read(cat)).length, 2);
  // Someone in the chat who is not the poster's friend sees the message but not the workout.
  const own = await post(bob);
  assert.ifError((await send(bob, { shared: true, post_id: own.row.id })).error);
  assert.equal((await read(cat)).length, 3);
  assert.equal((await cat.db.from('post_cards').select('id').eq('id', own.row.id)).data!.length, 0);
  refused(await send(cat, { shared: true, post_id: own.row.id }));

  // Only the sender can delete a message; anyone can leave; only the creator can remove others.
  const [first] = await read(bob);
  await bob.db.from('messages').delete().eq('id', first.id);
  assert.equal((await read(ann)).length, 3);
  assert.ifError((await bob.db.from('reports').insert({ reporter: bob.id, message_id: first.id, reason: 'test' })).error);
  await bob.db.from('chat_members').delete().match({ chat_id: chat, user_id: cat.id });
  assert.equal((await chats(cat)).length, 1);
  assert.ifError((await ann.db.from('chat_members').delete().match({ chat_id: chat, user_id: cat.id })).error);
  assert.equal((await chats(cat)).length, 0);
  assert.equal((await read(cat)).length, 0);
  assert.ifError((await bob.db.from('posts').delete().eq('id', own.row.id)).error);
  assert.deepEqual((await read(ann)).map((m) => [m.shared, m.post_id !== null]), [[false, false], [true, true], [true, false]]);

  // A chat goes away with its last member.
  const solo = (await ann.db.rpc('create_chat', { chat_name: 'Notes', people: [] })).data as string;
  assert.ifError((await ann.db.from('chat_members').delete().match({ chat_id: solo, user_id: ann.id })).error);
  assert.equal((await chats(ann)).length, 1);
});

test('reporting hides the post for the reporter only', async () => {
  const [card] = await cards(cat);
  assert.ifError((await cat.db.from('reports').insert({ reporter: cat.id, post_id: card.id, reason: 'test' })).error);
  assert.equal((await cards(cat)).length, 0);
  assert.equal((await cards(bob)).length, 1);
  assert.equal((await ann.db.from('reports').select('*')).data!.length, 0);
});

test('blocking ends the friendship and hides both people', async () => {
  assert.ifError((await ann.db.from('blocks').insert({ blocker: ann.id, blocked: bob.id })).error);
  assert.equal((await cards(bob)).length, 0);
  assert.equal((await bob.db.from('profiles').select('id').eq('id', ann.id)).data!.length, 0);
  assert.equal((await ann.db.from('profiles').select('id').eq('id', bob.id)).data!.length, 1);
  refused(await bob.db.rpc('add_friend', { target: ann.id }));
  // They may still share a chat, but no longer see each other's messages there.
  const seen = (await bob.db.from('messages').select('user_id')).data!;
  assert.ok(!seen.some((m) => m.user_id === ann.id));
});

test('deleting an account removes the person and everything they made', async () => {
  const id = ann.id;
  assert.ifError((await ann.db.rpc('delete_account')).error);
  assert.equal((await cat.db.from('profiles').select('id').eq('id', id)).data!.length, 0);
  assert.equal((await crew(cat)).length, 1);
  refused(await createClient(url, key).auth.signInWithPassword({ email: `ann.${tag}@example.com`, password: 'correct-horse' }));
});
