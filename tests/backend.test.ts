// Checks the database rules with real accounts. Needs a throwaway Supabase
// project (or a local copy) with schema.sql and the migrations applied and email confirmation off:
//   KAIRO_TEST_URL=… KAIRO_TEST_KEY=… KAIRO_TEST_SQL=… npx tsx --test tests/backend.test.ts
// KAIRO_TEST_SQL is a command that runs SQL from its input on that database, such as
// "docker exec -i supabase_db_t psql -U postgres -v ON_ERROR_STOP=1 -qtA". It makes the test admin.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import test, { before } from 'node:test';

const url = process.env.KAIRO_TEST_URL!;
const key = process.env.KAIRO_TEST_KEY!;
const tag = Date.now().toString(36);
type User = { db: SupabaseClient; id: string; name: string };
const anon = createClient(url, key, { auth: { persistSession: false } });
const day = new Date().toISOString().slice(0, 10);
const PPL = ['Push', null, 'Pull', null, 'Legs', null, null];
let ann: User, bob: User, cat: User, dan: User;
const sql = (q: string) => execSync(process.env.KAIRO_TEST_SQL!, { input: q, encoding: 'utf8' }).trim();

async function join(name: string, invite?: string): Promise<User> {
  const db = createClient(url, key, { auth: { persistSession: false, storageKey: name } });
  const { data, error } = await db.auth.signUp({ email: `${name}.${tag}@example.com`, password: 'correct-horse', options: { data: { invite } } });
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
  sql("update private.config set value = 0 where key = 'invite_required'; delete from private.attempts;");
  [ann, bob, cat, dan] = await Promise.all(['ann', 'bob', 'cat', 'dan'].map((n) => join(n)));
  sql(`select private.make_admin('dan_${tag}')`);
});

test('signed-out visitors get nothing', async () => {
  for (const t of ['profiles', 'posts', 'post_cards', 'invites', 'reports', 'chats', 'chat_members', 'messages', 'comment_likes', 'presence']) refused(await anon.from(t).select('*'));
  for (const f of ['crew', 'my_chats', 'schema_version', 'i_am_here', 'my_access', 'use_invite', 'admin_home', 'admin_release', 'open_direct', 'my_premium', 'marks', 'note', 'feed_ads', 'report_ad', 'record_subscription', 'admin_stats', 'admin_switch', 'admin_gift', 'admin_verify', 'my_creator', 'apply_creator', 'discover', 'saw_discover', 'hide_creator', 'hidden_creators', 'admin_creators', 'admin_creator']) refused(await anon.rpc(f));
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

/** Two new friends, and a stranger to both. */
async function trio(name: string) {
  const [x, y, z] = await Promise.all(['a', 'b', 'c'].map((n) => join(name + n)));
  await x.db.rpc('add_friend', { target: y.id });
  await y.db.rpc('add_friend', { target: x.id });
  return [x, y, z];
}
const admin = async (f: string, args = {}) => {
  const r = await dan.db.rpc(f, args);
  assert.ifError(r.error);
  return r.data as any;
};

test('likes on comments and the list of who liked a post respect friends and blocks', async () => {
  const [x, y, z] = await trio('like');
  await z.db.rpc('add_friend', { target: x.id });
  await x.db.rpc('add_friend', { target: z.id });
  const p = (await post(x)).row.id;
  const note = (await x.db.from('comments').insert({ post_id: p, user_id: x.id, body: 'hello' }).select('id').single()).data!.id;
  for (const u of [y, z]) {
    assert.ifError((await u.db.from('comment_likes').insert({ comment_id: note, user_id: u.id })).error);
    assert.ifError((await u.db.from('props').insert({ post_id: p, user_id: u.id })).error);
  }
  refused(await y.db.from('comment_likes').insert({ comment_id: note, user_id: y.id }));
  refused(await y.db.from('comment_likes').insert({ comment_id: note, user_id: x.id }));
  refused(await cat.db.from('comment_likes').insert({ comment_id: note, user_id: cat.id }));
  assert.equal((await cat.db.from('comment_likes').select('*')).data!.filter((l) => l.comment_id === note).length, 0);
  assert.equal((await cat.db.from('props').select('*').eq('post_id', p)).data!.length, 0);

  // The exact request older versions of the app make for comments.
  const read = await y.db.from('comments').select('id, body, parent_id, pinned, author:profiles(id, name)').eq('post_id', p);
  assert.ifError(read.error);
  assert.equal(read.data!.length, 1);
  const withLikes = (await x.db.from('comments').select('id, author:profiles(name), fans:comment_likes(user_id)').eq('post_id', p)).data as any[];
  assert.deepEqual(withLikes[0].fans.map((f: any) => f.user_id).sort(), [y.id, z.id].sort());

  const liked = async () => (await x.db.from('notifications').select('type').eq('type', 'like')).data!.length;
  assert.equal(await liked(), 2);
  await z.db.from('comment_likes').delete().match({ comment_id: note, user_id: z.id });
  assert.equal(await liked(), 1);

  const who = async (u: User) => (await u.db.from('props').select('user_id, who:profiles(name)').eq('post_id', p)).data!.map((r) => r.user_id).sort();
  assert.deepEqual(await who(y), [y.id, z.id].sort());
  await y.db.from('blocks').insert({ blocker: y.id, blocked: z.id });
  assert.deepEqual(await who(y), [y.id]);
  assert.deepEqual(await who(z), [z.id]);
  assert.equal((await cards(y)).find((c) => c.id === p).prop_count, 1);
});

test('only friends can tell who is online, and it can be turned off', async () => {
  const [x, y, z] = await trio('here');
  const online = async (u: User) => (await crew(u)).find((m) => m.profile.id === x.id)?.online;
  assert.equal(await online(y), false);
  assert.ifError((await x.db.rpc('i_am_here')).error);
  assert.equal(await online(y), true);
  assert.equal(await online(z), undefined);
  refused(await y.db.from('presence').select('*'));
  assert.ifError((await x.db.from('settings').upsert({ user_id: x.id, show_online: false })).error);
  assert.equal(await online(y), false);
  await x.db.rpc('i_am_here');
  assert.equal(await online(y), false);
  await x.db.from('settings').upsert({ user_id: x.id, show_online: true });
  await x.db.rpc('i_am_here');
  sql(`update public.presence set seen_at = now() - interval '4 minutes' where user_id = '${x.id}'`);
  assert.equal(await online(y), false);
});

test('admin tools refuse everyone else', async () => {
  for (const [f, args] of [['admin_home', {}], ['admin_release', { how_many: 5 }], ['admin_require_invites', { yes: true }], ['admin_handle', { report: 1, what: 'remove' }],
    ['admin_campaign', { new_code: 'freeforall', new_label: 'x', uses: 5, days: 0 }], ['admin_stop_campaign', { old_code: 'x' }], ['admin_unpause', { who: 'x' }]] as const) {
    refused(await bob.db.rpc(f, args));
    refused(await anon.rpc(f, args));
  }
  assert.equal((await bob.db.rpc('my_access')).data.admin, false);
  assert.equal((await dan.db.rpc('my_access')).data.admin, true);
});

test('invite-only signups: codes, limits, campaigns and the waitlist', async () => {
  const host = await join('host');
  const early = createClient(url, key, { auth: { persistSession: false, storageKey: 'early' } });
  const earlyId = (await early.auth.signUp({ email: `early.${tag}@example.com`, password: 'correct-horse' })).data.user!.id;
  const code = (await host.db.from('invites').select('code').single()).data!.code;
  const left = async () => (await host.db.rpc('my_access')).data.invites;
  const signUp = (name: string, invite?: string) =>
    createClient(url, key, { auth: { persistSession: false, storageKey: name } }).auth.signUp({ email: `${name}.${tag}@example.com`, password: 'correct-horse', options: { data: { invite } } });
  const state = async (invite: string) => (await anon.rpc('check_invite', { invite })).data;

  // While signups are open nobody needs a code, a wrong one does no harm, and a right one costs nothing.
  assert.equal((await anon.rpc('app_status')).data.invite_required, false);
  await join('open0', 'nonsense');
  await join('open1', code);
  assert.deepEqual([(await left()).left, (await left()).total], [5, 5]);

  try {
    await admin('admin_require_invites', { yes: true });
    assert.equal((await anon.rpc('app_status')).data.invite_required, true);
    refused(await signUp('none'));
    refused(await signUp('wrong', 'nonsense'));
    assert.deepEqual(await state(` ${code.toUpperCase()} `), { state: 'ok', from: 'host' });
    assert.equal((await state('nonsense')).state, 'unknown');

    // Seven people use five invites at the same moment.
    const rush = await Promise.all(Array.from({ length: 7 }, (_, i) => signUp(`rush${i}`, code)));
    assert.equal(rush.filter((r) => !r.error).length, 5);
    assert.equal((await left()).left, 0);
    assert.equal((await state(code)).state, 'used_up');
    // A 7-day streak earns more.
    sql(`insert into public.clips (id, user_id, kind, media_path, cover_path, local_date, recorded_at, counts)
      select gen_random_uuid(), '${host.id}', 'photo', '${host.id}/' || n || '.jpg', '${host.id}/' || n || '.jpg', current_date - n, now() - n * interval '1 day', true from generate_series(0, 6) n;
      update public.clips set counts = true where user_id = '${host.id}'`);
    assert.deepEqual([(await left()).left, (await left()).total], [3, 8]);

    // Someone who signed up before the switch still needs a code to finish.
    refused(await early.from('profiles').insert({ id: earlyId, name: 'early', username: `early_${tag}` }));
    assert.equal((await early.from('profiles').select('id')).data!.length, 0);
    assert.equal((await early.rpc('use_invite', { invite: 'nonsense' })).data, 'unknown');
    assert.equal((await early.rpc('use_invite', { invite: code })).data, 'ok');
    assert.equal((await early.rpc('use_invite', { invite: code })).data, 'ok');
    assert.ifError((await early.from('profiles').insert({ id: earlyId, name: 'early', username: `early_${tag}` })).error);
    assert.equal((await left()).left, 2);

    const club = `club${tag}`;
    await admin('admin_campaign', { new_code: club.toUpperCase(), new_label: 'Test club', uses: 1, days: 7 });
    refused(await dan.db.rpc('admin_campaign', { new_code: club, new_label: 'Again', uses: 1, days: 0 }));
    refused(await dan.db.rpc('admin_campaign', { new_code: 'ab', new_label: 'Short', uses: 1, days: 0 }));
    const pair = await Promise.all([signUp('club1', club), signUp('club2', club)]);
    assert.equal(pair.filter((r) => !r.error).length, 1);
    assert.equal((await admin('admin_home')).campaigns.find((c: any) => c.code === club).used, 1);
    await admin('admin_campaign', { new_code: `${club}b`, new_label: 'Stopped', uses: 9, days: 0 });
    await admin('admin_stop_campaign', { old_code: `${club}b` });
    assert.equal((await state(`${club}b`)).state, 'ended');

    // The waitlist lets in whoever has waited longest, once each.
    sql('delete from private.waitlist; delete from private.attempts;');
    const wait = async (n: string) => (await anon.rpc('join_waitlist', { address: `${n}.${tag}@example.com` })).data;
    assert.equal(await wait('Wait1'), 'ok');
    assert.equal(await wait('wait2'), 'ok');
    assert.equal(await wait('wait1'), 'ok');
    assert.equal((await anon.rpc('join_waitlist', { address: 'not an address' })).data, 'invalid');
    refused(await signUp('wait1'));
    assert.equal(await admin('admin_release', { how_many: 1 }), 1);
    assert.deepEqual((await admin('admin_home')).released, [`wait1.${tag}@example.com`]);
    assert.ifError((await signUp('wait1')).error);
    refused(await signUp('wait2'));
    assert.deepEqual((await admin('admin_home')).released, []);

    // Guessing gets slowed down, even for a code that would have worked.
    for (let i = 0; i < 10; i++) await state(`guess${i}`);
    assert.equal((await state(code)).state, 'wait');
    assert.equal((await early.rpc('use_invite', { invite: 'guess' })).data, 'wait');
    // People who are already in are not affected.
    assert.ifError((await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword({ email: `bob.${tag}@example.com`, password: 'correct-horse' })).error);
  } finally {
    sql("update private.config set value = 0 where key = 'invite_required'; delete from private.attempts;");
  }
});

test('words that are never allowed are refused, and ordinary swearing is not', async () => {
  const [x] = await trio('word');
  const own = await post(x, { caption: 'hell of a damn session, spicy' });
  assert.ifError(own.error);
  refused(await post(x, { caption: 'go kill yourself' }));
  refused(await x.db.from('posts').update({ caption: 'KYS' }).eq('id', own.row.id));
  refused(await x.db.from('comments').insert({ post_id: own.row.id, user_id: x.id, body: 'kys!' }));
  refused(await x.db.from('profiles').update({ bio: 'kys' }).eq('id', x.id));
  refused(await x.db.from('profiles').update({ username: 'kys_now' }).eq('id', x.id));
  assert.ifError((await x.db.from('profiles').update({ bio: 'monkeys and skyscrapers' }).eq('id', x.id)).error);
  // Older things people wrote can still be made private.
  assert.ifError((await x.db.from('posts').update({ visibility: 'private' }).eq('id', own.row.id)).error);
});

test('two reports hide a post until an admin decides', async () => {
  const [x, y, z] = await trio('mod');
  await z.db.rpc('add_friend', { target: x.id });
  await x.db.rpc('add_friend', { target: z.id });
  const w = await join('modd');
  await w.db.rpc('add_friend', { target: x.id });
  await x.db.rpc('add_friend', { target: w.id });
  const p = (await post(x, { caption: 'look' })).row;
  const report = (u: User) => u.db.from('reports').insert({ reporter: u.id, post_id: p.id, reason: 'test' });
  const file = async (u: User) => !(await u.db.storage.from('media').createSignedUrl(p.media_path, 60)).error;
  refused(await report(cat)); // not a friend, so there is nothing to report
  assert.equal(await file(dan), false);
  assert.ifError((await report(y)).error);
  await report(y);
  assert.equal((await cards(w)).length, 1);
  assert.ifError((await report(z)).error);
  assert.equal((await cards(w)).length, 0);
  assert.equal(await file(w), false);
  assert.equal((await cards(x)).find((c) => c.id === p.id).held, true);
  refused(await x.db.from('posts').update({ held: false }).eq('id', p.id));

  const queue = async () => (await admin('admin_home')).reports.filter((r: any) => r.person.id === x.id);
  const [first] = await queue();
  assert.deepEqual([first.kind, first.words, first.held, first.files.length], ['post', 'Legs look', true, 2]);
  assert.equal(await file(dan), true);
  await admin('admin_handle', { report: first.id, what: 'keep' });
  assert.equal((await queue()).length, 0);
  assert.equal(await file(dan), false);
  assert.equal((await cards(w)).length, 1);

  assert.ifError((await report(w)).error);
  const [again] = await queue();
  assert.equal((await dan.db.storage.from('media').remove(again.files)).data!.length, 2);
  await admin('admin_handle', { report: again.id, what: 'pause' });
  assert.equal((await cards(x)).length, 0);
  assert.deepEqual((await x.db.storage.from('media').list(x.id)).data, []);
  refused(await post(x));
  assert.equal((await x.db.rpc('my_access')).data.paused, true);
  await admin('admin_unpause', { who: `moda_${tag}` });
  assert.ifError((await post(x)).error);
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

test('direct messages: one chat for two friends, which nobody else can get into', async () => {
  const [eve, fay, gus] = await Promise.all(['dmeve', 'dmfay', 'dmgus'].map((n) => join(n)));
  const friends = async (a: User, b: User) => {
    assert.ifError((await a.db.rpc('add_friend', { target: b.id })).error);
    assert.ifError((await b.db.rpc('add_friend', { target: a.id })).error);
  };
  const open = (a: User, b: User) => a.db.rpc('open_direct', { person: b.id });
  const chats = async (u: User) => (await u.db.rpc('my_chats')).data as any[];
  const say = (u: User, chat: string, body: string) => u.db.from('messages').insert({ chat_id: chat, user_id: u.id, body });

  refused(await open(eve, fay));
  refused(await open(eve, eve));
  await friends(eve, fay);
  await friends(eve, gus);
  // Both open it at the same moment, and there is still only one.
  const made = await Promise.all([open(eve, fay), open(fay, eve), open(eve, fay)]);
  made.forEach((r) => assert.ifError(r.error));
  const chat = made[0].data as string;
  assert.equal(new Set(made.map((r) => r.data)).size, 1);
  assert.ifError((await say(eve, chat, 'hi')).error);
  const [theirs] = await chats(fay);
  assert.deepEqual([theirs.direct, theirs.unread, theirs.last.body, theirs.members.length], [true, 1, 'hi', 2]);

  refused(await eve.db.rpc('add_to_chat', { chat, people: [gus.id] }));
  refused(await gus.db.from('chat_members').insert({ chat_id: chat, user_id: gus.id }));
  refused(await say(gus, chat, 'let me in'));
  assert.equal((await gus.db.from('messages').select('*').eq('chat_id', chat)).data!.length, 0);
  // Neither can leave or throw the other out.
  for (const who of [eve, fay]) await eve.db.from('chat_members').delete().match({ chat_id: chat, user_id: who.id });
  assert.equal((await chats(eve))[0].members.length, 2);

  // No longer friends: both can read it, neither can write.
  assert.ifError((await fay.db.from('friendships').delete().match({ user_a: [eve.id, fay.id].sort()[0], user_b: [eve.id, fay.id].sort()[1] })).error);
  refused(await say(eve, chat, 'hello?'));
  refused(await open(eve, fay));
  assert.equal((await eve.db.from('messages').select('*').eq('chat_id', chat)).data!.length, 1);
  await friends(eve, fay);
  assert.ifError((await say(fay, chat, 'back')).error);

  // Blocking puts it out of sight for both.
  assert.ifError((await fay.db.from('blocks').insert({ blocker: fay.id, blocked: eve.id })).error);
  assert.equal((await chats(eve)).length + (await chats(fay)).length, 0);
  refused(await say(eve, chat, 'hello?'));

  // Deleting an account takes the chat with it.
  const other = (await open(eve, gus)).data as string;
  assert.ifError((await say(eve, other, 'bye')).error);
  assert.ifError((await eve.db.rpc('delete_account')).error);
  assert.equal(sql(`select count(*) from public.chats where id in ('${chat}', '${other}')`), '0');
  assert.equal((await chats(gus)).length, 0);
});

test('text and length on a clip: only its owner can set them, within limits', async () => {
  const clip = async (u: User, extra = {}) => {
    const id = crypto.randomUUID();
    const media_path = `${u.id}/${id}.ktl`;
    const cover_path = `${u.id}/${id}.jpg`;
    for (const p of [media_path, cover_path]) assert.ifError((await u.db.storage.from('media').upload(p, new Uint8Array([1]))).error);
    return { id, error: (await u.db.from('clips').insert({ id, user_id: u.id, kind: 'photo', media_path, cover_path, duration_s: 0, local_date: day, recorded_at: new Date().toISOString(), ...extra })).error };
  };
  const read = async (id: string) => (await bob.db.from('clips').select('overlay, overlay_y, hold_s').eq('id', id).single()).data!;
  const mine = await clip(bob, { overlay: 'Leg day', overlay_y: 0.2, hold_s: 10 });
  assert.ifError(mine.error);
  assert.deepEqual(await read(mine.id), { overlay: 'Leg day', overlay_y: 0.2, hold_s: 10 });
  const set = (u: User, look: object) => u.db.from('clips').update(look).eq('id', mine.id);
  assert.ifError((await set(bob, { overlay: 'Done', hold_s: null })).error);
  await set(cat, { overlay: 'Mine now' });
  assert.equal((await read(mine.id)).overlay, 'Done');
  for (const bad of [{ hold_s: 31 }, { hold_s: 0 }, { overlay: 'x'.repeat(81) }, { overlay_y: 2 }]) refused(await set(bob, bad));
  const word = 'badwordfortest';
  sql(`insert into private.blocked_words values ('${word}') on conflict do nothing`);
  refused(await set(bob, { overlay: word }));
  // While uploading, the clip is kept and only the text is dropped.
  const other = await clip(bob, { overlay: word });
  assert.ifError(other.error);
  assert.equal((await read(other.id)).overlay, '');
  sql(`delete from private.blocked_words where pattern = '${word}'`);
});

const store = (u: User | null, id: string, status: string, ends: string, o: { trial?: boolean; told?: string; replaces?: string; from?: string } = {}) =>
  sql(`select public.record_subscription(${u ? `'${u.id}'` : 'null'}, '${id}', '${o.from ?? 'apple'}', 'premium_monthly', '${status}', ${!!o.trial}, now() + interval '${ends}', now() + interval '${o.told ?? '0'}', false, ${o.replaces ? `'${o.replaces}'` : 'null'})`);
const premium = async (u: User) => (await u.db.rpc('my_premium')).data as { on: boolean; active: boolean; status?: string; trial?: boolean };

test('a subscription from trial to refund, believed only from the server', async () => {
  const [eli, fay] = await Promise.all(['preli', 'prfay'].map((n) => join(n)));
  const id = `apple:${tag}`;
  assert.deepEqual(await premium(eli), { on: false, active: false });
  // Nobody can give it to themselves.
  refused(await eli.db.rpc('record_subscription', { who: eli.id, sub_id: 'x', from_store: 'apple', of_product: 'premium_monthly', new_status: 'active', is_trial: false, ends: '2099-01-01', told: '2027-01-01', is_sandbox: false }));
  refused(await eli.db.rpc('admin_gift', { who: `preli_${tag}`, days: 30 }));

  // News about a purchase nobody claimed yet waits for the app to hand it in.
  assert.equal(store(null, id, 'active', '7 days', { trial: true }), 'unknown');
  assert.equal(store(eli, id, 'paid', '7 days', { trial: true }), 'ok');
  let p = await premium(eli);
  assert.deepEqual([p.active, p.status, p.trial], [true, 'active', true]);
  // The same receipt again changes nothing, and does not work on a second account.
  assert.equal(sql(`select public.record_subscription(user_id, id, store, product, 'paid', trial, expires_at, now(), sandbox) from private.subscriptions where id = '${id}'`), 'ok');
  assert.equal(store(fay, id, 'paid', '7 days', { trial: true }), 'other_account');
  assert.equal((await premium(fay)).active, false);

  assert.equal(store(null, id, 'active', '37 days', { told: '1 minute' }), 'ok');
  assert.equal((await premium(eli)).trial, false);
  // Cancelling keeps what was paid for, and restoring does not undo the cancelling.
  const ends = sql(`select expires_at from private.subscriptions where id = '${id}'`);
  const cancel = (status: string, told: string) => sql(`select public.record_subscription(null, '${id}', 'apple', 'premium_monthly', '${status}', false, '${ends}', now() + interval '${told}', false)`);
  assert.equal(cancel('cancelled', '2 minutes'), 'ok');
  assert.equal(cancel('paid', '3 minutes'), 'ok');
  p = await premium(eli);
  assert.deepEqual([p.active, p.status], [true, 'cancelled']);
  // News that arrives late, or about an earlier period, is ignored.
  assert.equal(store(null, id, 'active', '37 days', { told: '1 minute' }), 'old_news');
  assert.equal(store(null, id, 'expired', '-1 day', { told: '4 minutes' }), 'old_news');
  assert.equal(cancel('refunded', '5 minutes'), 'ok');
  p = await premium(eli);
  assert.deepEqual([p.active, p.status], [false, 'refunded']);
  assert.equal(sql(`select string_agg(event, ',' order by at) from private.subscription_log where subscription = '${id}'`), 'trial,converted,cancelled,refunded');

  // A payment that failed, and one that ran out.
  assert.equal(store(fay, `g1${tag}`, 'grace', '3 days', { from: 'google' }), 'ok');
  assert.equal((await premium(fay)).active, true);
  assert.equal(store(null, `g1${tag}`, 'hold', '-1 minute', { from: 'google', told: '1 minute' }), 'ok');
  assert.equal((await premium(fay)).active, false);
  // Changing plan on Google gives a new id, which follows the old one.
  assert.equal(store(null, `g2${tag}`, 'active', '300 days', { from: 'google', replaces: `g1${tag}`, told: '2 minutes' }), 'ok');
  assert.equal((await premium(fay)).active, true);
  sql(`update private.subscriptions set expires_at = now() - interval '2 hours' where id = 'g2${tag}'`);
  assert.equal((await premium(fay)).active, false);
});

test('badge, look, verified mark, tracks and repairs follow Premium', async () => {
  const [gil, hal, ian] = await Promise.all(['prgil', 'prhal', 'prian'].map((n) => join(n)));
  const marks = async (u: User, person?: User) => (await u.db.rpc('marks', person ? { person: person.id } : {})).data as Record<string, { premium: boolean; verified: boolean; look: string }>;
  const left = async (u: User) => (await u.db.rpc('my_streak')).data.repairs_left;
  const filmed = await clip(gil, 1, day);
  const withTrack = async (track: string) => daily(gil, [filmed.id], { sound: { track, start: 0, volume: 0.5 }, seen: (await cards(gil)).find((p) => p.daily)?.media_path ?? null });
  await gil.db.rpc('add_friend', { target: hal.id });
  await hal.db.rpc('add_friend', { target: gil.id });

  // Someone may pick a look without Premium, but it shows for nobody.
  assert.ifError((await gil.db.from('settings').upsert({ user_id: gil.id, look: 'gold' })).error);
  refused(await gil.db.from('settings').update({ look: 'neon' }).eq('user_id', gil.id));
  assert.deepEqual(await marks(hal), {});
  refused(await withTrack('night-drive'));
  assert.ifError((await withTrack('warm-up')).error);
  assert.equal(await left(gil), 1);

  assert.ifError((await dan.db.rpc('admin_gift', { who: `@prgil_${tag}`, days: 30 })).error);
  assert.deepEqual((await marks(hal))[gil.id], { premium: true, verified: false, creator: false, look: 'gold' });
  // Someone who is not a friend sees it on the profile only, and never after a block.
  assert.deepEqual(await marks(ian), {});
  assert.ok((await marks(ian, gil))[gil.id].premium);
  await gil.db.from('blocks').insert({ blocker: gil.id, blocked: ian.id });
  assert.deepEqual(await marks(ian, gil), {});
  await gil.db.from('settings').update({ show_badge: false }).eq('user_id', gil.id);
  assert.equal((await marks(hal))[gil.id].premium, false);
  assert.equal(await left(gil), 3);
  assert.ifError((await withTrack('night-drive')).error);

  // When it ends, what was made with it stays.
  assert.ifError((await dan.db.rpc('admin_gift', { who: `prgil_${tag}`, days: 0 })).error);
  assert.ifError((await withTrack('night-drive')).error);
  refused(await withTrack('sled-push'));
  assert.equal((await cards(gil))[0].music.track, 'night-drive');
  assert.deepEqual(await marks(hal), {});

  // Verified is the team's to give, and has nothing to do with paying.
  refused(await gil.db.rpc('admin_verify', { who: `prgil_${tag}`, yes: true }));
  assert.ifError((await dan.db.rpc('admin_verify', { who: `prgil_${tag}`, yes: true })).error);
  assert.deepEqual((await marks(hal))[gil.id], { premium: false, verified: true, creator: false, look: 'plain' });
  refused(await dan.db.rpc('admin_verify', { who: `nobody_${tag}`, yes: true }));
});

test('counting takes only words from a fixed list, once a day', async () => {
  const jan = await join('prjan');
  for (let i = 0; i < 2; i++) assert.ifError((await jan.db.rpc('note', { what: 'open' })).error);
  assert.ifError((await jan.db.rpc('note', { what: 'paywall', about: 'track' })).error);
  refused(await jan.db.rpc('note', { what: 'my private caption' }));
  refused(await jan.db.rpc('note', { what: 'paywall', about: 'my private caption' }));
  assert.equal(sql(`select string_agg(event || ':' || detail, ',' order by event) from private.events where user_id = '${jan.id}'`), 'open:,paywall:track');

  refused(await jan.db.rpc('admin_stats'));
  const { data, error } = await dan.db.rpc('admin_stats');
  assert.ifError(error);
  assert.deepEqual([data.premium, data.ads], [false, false]);
  assert.ok(data.active_week >= 1 && data.paywall >= 1 && data.trials >= 1 && data.converted >= 1);
  // Nothing anyone wrote or filmed is in there, only numbers and verified usernames.
  const { verified, retention, activation, invites, premium: _, ads: __, ...rest } = data;
  assert.ok([...Object.values(rest), ...Object.values(activation), ...Object.values(invites), ...retention.flatMap(Object.values)].every((v) => v === null || typeof v === 'number'));
  assert.ok(verified.every((v: string) => /^[a-z0-9_]+$/.test(v)));
  await jan.db.rpc('delete_account');
  assert.equal(sql(`select count(*) from private.events where user_id = '${jan.id}'`), '0');
});

test('ads: off by default, never in the first week or with Premium, and hidden once reported', async () => {
  const [kim, lou] = await Promise.all(['prkim', 'prlou'].map((n) => join(n)));
  const ads = async (u: User) => (await u.db.rpc('feed_ads')).data as { id: string }[];
  const ad = sql("insert into private.ads (sponsor, title, link, kind, active) values ('Chalk Co', 'Chalk', 'https://example.com', 'gear', true) returning id");
  try {
    assert.throws(() => sql("insert into private.ads (sponsor, title, link, kind) values ('x', 'x', 'https://example.com', 'weight-loss')"));
    sql(`update auth.users set created_at = now() - interval '8 days' where id in ('${kim.id}', '${lou.id}')`);
    assert.deepEqual(await ads(kim), []);
    refused(await kim.db.rpc('admin_switch', { what: 'ads', yes: true }));
    assert.ifError((await dan.db.rpc('admin_switch', { what: 'ads', yes: true })).error);
    assert.deepEqual((await ads(kim)).map((a) => a.id), [ad]);
    assert.deepEqual(await ads(ann), []);
    await dan.db.rpc('admin_gift', { who: `prlou_${tag}`, days: 5 });
    assert.deepEqual(await ads(lou), []);
    assert.ifError((await kim.db.rpc('report_ad', { ad })).error);
    assert.deepEqual(await ads(kim), []);
  } finally {
    sql(`update private.config set value = 0 where key = 'ads'; delete from private.ads where id = '${ad}'`);
  }
});

test('creators: Premium and a yes from the team, then public posts reach Discover and never the friends feed', async () => {
  const [cre, pal, str, oth] = await Promise.all(['crcre', 'crpal', 'crstr', 'croth'].map((n) => join(n)));
  // Posts from earlier runs of these tests can be in there too.
  const discover = async (u: User) => ((await u.db.rpc('discover')).data as string[]).filter((id) => id === row.id);
  const ask = (u: User, extra = {}) => u.db.rpc('apply_creator', { about: 'Powerlifting and meal prep for beginners', link: 'https://example.com/me', adult: true, ...extra });
  const decide = (u: User, what: string) => dan.db.rpc('admin_creator', { who: u.id, what });
  const gift = (name: string, days: number) => dan.db.rpc('admin_gift', { who: `${name}_${tag}`, days });
  const change = (id: string, to: object, u = cre) => u.db.from('posts').update(to).eq('id', id);
  const sees = async (u: User, id: string) => (await cards(u)).find((c) => c.id === id);
  await cre.db.rpc('add_friend', { target: pal.id });
  await pal.db.rpc('add_friend', { target: cre.id });
  const { row, error } = await post(cre);
  assert.ifError(error);
  assert.ifError((await pal.db.from('comments').insert({ post_id: row.id, user_id: pal.id, body: 'just between us' })).error);

  try {
    refused(await ask(cre));
    refused(await cre.db.rpc('admin_switch', { what: 'discover', yes: true }));
    assert.ifError((await dan.db.rpc('admin_switch', { what: 'discover', yes: true })).error);
    refused(await ask(cre));
    await gift('crcre', 30);
    refused(await ask(cre, { adult: false }));
    refused(await ask(cre, { about: 'hi' }));
    refused(await ask(cre, { link: 'javascript:alert(1)' }));
    assert.ifError((await ask(cre)).error);
    refused(await change(row.id, { visibility: 'public' }));
    refused(await cre.db.rpc('admin_creator', { who: cre.id, what: 'approved' }));
    refused(await cre.db.rpc('admin_creators'));
    assert.ifError((await decide(cre, 'approved')).error);
    refused(await decide(cre, 'approved'));
    assert.equal((await cre.db.rpc('my_creator')).data.status, 'approved');

    // Being a creator makes nothing public by itself.
    assert.deepEqual(await discover(str), []);
    assert.equal(await sees(str, row.id), undefined);
    refused(await change(row.id, { paid: true, partner: 'x'.repeat(41) }));
    assert.ifError((await change(row.id, { visibility: 'public', paid: true, partner: 'Chalk Co' })).error);
    refused(await post(oth, { visibility: 'public' }));

    assert.deepEqual(await discover(str), [row.id]);
    assert.deepEqual(await discover(cre), []);
    const seen = (await sees(str, row.id))!;
    assert.deepEqual([seen.paid, seen.partner, seen.comment_count], [true, 'Chalk Co', 0]);
    assert.ifError((await str.db.storage.from('media').createSignedUrl(row.media_path, 60)).error);
    // The friends feed asks for posts to friends, and this is not one any more.
    assert.equal((await pal.db.from('post_cards').select('id').eq('visibility', 'friends')).data!.length, 0);

    // Strangers give props, and only the number shows. Comments stay with friends.
    assert.ifError((await str.db.from('props').insert({ post_id: row.id, user_id: str.id })).error);
    assert.ifError((await pal.db.from('props').insert({ post_id: row.id, user_id: pal.id })).error);
    assert.equal((await sees(oth, row.id))!.prop_count, 2);
    const givers = async (u: User) => (await u.db.from('props').select('user_id').eq('post_id', row.id)).data!.length;
    assert.deepEqual([await givers(cre), await givers(oth), await givers(str), await givers(pal)], [2, 0, 1, 1]);
    assert.deepEqual((await cre.db.from('notifications').select('actor_id').eq('type', 'prop')).data, [{ actor_id: pal.id }]);
    refused(await str.db.from('comments').insert({ post_id: row.id, user_id: str.id, body: 'hello' }));
    assert.equal((await str.db.from('comments').select('id').eq('post_id', row.id)).data!.length, 0);
    assert.equal((await pal.db.from('comments').select('id').eq('post_id', row.id)).data!.length, 1);

    // Hide the creator, turn Discover off, block.
    await str.db.rpc('hide_creator', { who: cre.id, yes: true });
    assert.deepEqual(await discover(str), []);
    assert.deepEqual((await str.db.rpc('hidden_creators')).data.map((p: { id: string }) => p.id), [cre.id]);
    await str.db.rpc('hide_creator', { who: cre.id, yes: false });
    await str.db.from('settings').upsert({ user_id: str.id, show_discover: false });
    assert.deepEqual(await discover(str), []);
    await str.db.from('settings').update({ show_discover: true }).eq('user_id', str.id);
    assert.deepEqual(await discover(str), [row.id]);
    await cre.db.from('blocks').insert({ blocker: cre.id, blocked: oth.id });
    assert.deepEqual(await discover(oth), []);
    assert.equal(await sees(oth, row.id), undefined);

    // With the switch off it is back to friends only, at once.
    await dan.db.rpc('admin_switch', { what: 'discover', yes: false });
    assert.equal(await sees(str, row.id), undefined);
    refused(await str.db.storage.from('media').createSignedUrl(row.media_path, 60));
    assert.ok(await sees(pal, row.id));
    await dan.db.rpc('admin_switch', { what: 'discover', yes: true });

    // Without Premium nothing new goes public. Removed by the team, nothing is.
    await gift('crcre', 0);
    assert.ok(await sees(str, row.id));
    assert.ifError((await change(row.id, { visibility: 'friends' })).error);
    refused(await change(row.id, { visibility: 'public' }));
    await gift('crcre', 30);
    assert.ifError((await change(row.id, { visibility: 'public' })).error);
    assert.ifError((await decide(cre, 'removed')).error);
    assert.equal(await sees(str, row.id), undefined);
    refused(await ask(cre));
  } finally {
    sql("update private.config set value = 0 where key = 'discover'");
  }
});

test('Discover puts new, liked and related posts first, and spreads creators out', async () => {
  const [one, two, eye] = await Promise.all(['dione', 'ditwo', 'dieye'].map((n) => join(n)));
  try {
    sql(`update private.config set value = 1 where key = 'discover';
      insert into private.creators (user_id, about, status) select id, 'lifting heavy things', 'approved' from public.profiles where id in ('${one.id}', '${two.id}');
      insert into private.subscriptions (id, user_id, store, product, status, expires_at, told_at) select 'gift:' || id, id, 'gift', 'gift', 'active', now() + interval '1 day', now() from public.profiles where id in ('${one.id}', '${two.id}')`);
    const make = async (u: User, workout: string) => {
      const r = await post(u, { visibility: 'public', workout });
      assert.ifError(r.error);
      return r.row.id;
    };
    const order = async (...ids: string[]) => ((await eye.db.rpc('discover')).data as string[]).filter((id) => ids.includes(id)).map((id) => ids.indexOf(id));
    const [a, b, c] = [await make(one, 'Arms'), await make(one, 'Arms'), await make(two, 'Arms')];
    sql(`update public.posts set created_at = now() - interval '1 hour' where id in ('${a}', '${b}', '${c}')`);
    // Not three in a row from whoever posts most.
    assert.equal((await order(a, b, c))[2] === 2, false);
    // Your own focus words bring related posts up.
    await post(eye, { workout: 'Deadlift day', visibility: 'private' });
    const d = await make(two, 'Deadlift');
    assert.equal((await order(a, b, c, d))[0], 3);
    // Seen ones sink, and so do old ones.
    await eye.db.rpc('saw_discover', { post: d });
    assert.notEqual((await order(a, b, c, d))[0], 3);
    sql(`update public.posts set created_at = now() - interval '61 days' where id = '${a}'`);
    assert.ok(!(await order(a, b, c, d)).includes(0));
  } finally {
    sql("update private.config set value = 0 where key = 'discover'");
  }
});
