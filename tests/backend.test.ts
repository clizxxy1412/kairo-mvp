// Checks the database rules with real accounts. Needs a throwaway Supabase
// project (or a local copy) with schema.sql applied and email confirmation off:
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
  for (const t of ['profiles', 'posts', 'post_cards', 'invites', 'reports']) refused(await anon.from(t).select('*'));
  refused(await anon.rpc('crew'));
});

test('usernames are unique and well formed', async () => {
  refused(await cat.db.from('profiles').update({ username: `ann_${tag}` }).eq('id', cat.id));
  refused(await cat.db.from('profiles').update({ username: 'Has Space' }).eq('id', cat.id));
  await cat.db.from('profiles').update({ name: 'hacked' }).eq('id', ann.id);
  assert.equal((await cat.db.from('profiles').select('name').eq('id', ann.id).single()).data!.name, 'ann');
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
});

test('deleting an account removes the person and everything they made', async () => {
  const id = ann.id;
  assert.ifError((await ann.db.rpc('delete_account')).error);
  assert.equal((await cat.db.from('profiles').select('id').eq('id', id)).data!.length, 0);
  assert.equal((await crew(cat)).length, 1);
  refused(await createClient(url, key).auth.signInWithPassword({ email: `ann.${tag}@example.com`, password: 'correct-horse' }));
});
