// Makes the account that app store reviewers sign in with, and three sample friends
// who have posts, comments and a group chat. Run it again before each review: it
// signs in to the same accounts and adds today's posts if there are none.
//
//   KAIRO_URL=… KAIRO_KEY=… REVIEWER_EMAIL=… REVIEWER_PASSWORD=… node scripts/reviewer.mjs
//
// While signups need an invite, add REVIEWER_INVITE=<a code for 4 people from the Admin screen>.
// The friends get addresses like name+marcus@…, so use a mailbox the team can read.
// "--remove" deletes all four accounts and everything in them.
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

const { KAIRO_URL, KAIRO_KEY, REVIEWER_EMAIL, REVIEWER_PASSWORD, REVIEWER_INVITE } = process.env;
if (!KAIRO_URL || !KAIRO_KEY || !REVIEWER_EMAIL?.includes('@') || (REVIEWER_PASSWORD ?? '').length < 8) throw Error('Set the four values at the top of this file first.');
const remove = process.argv.includes('--remove');
const day = new Date().toISOString().slice(0, 10);
const ok = ({ data, error }) => {
  if (error) throw Error(error.message);
  return data;
};

const PEOPLE = [
  { key: '', username: 'store_reviewer', name: 'Store Reviewer' },
  { key: '+marcus', username: 'sample_marcus', name: 'Marcus Sample', post: ['squat', 'Legs', 'Paused every rep', 4440] },
  { key: '+deon', username: 'sample_deon', name: 'Deon Sample', post: ['deadlift', 'Lower', 'Belt stayed in the bag today', 3720] },
  { key: '+tyler', username: 'sample_tyler', name: 'Tyler Sample', post: ['press', 'Full body', 'Almost skipped. Glad I did not', 2880] },
];

async function enter(p) {
  const db = createClient(KAIRO_URL, KAIRO_KEY, { auth: { persistSession: false, storageKey: p.username } });
  const email = REVIEWER_EMAIL.replace('@', `${p.key}@`);
  let r = await db.auth.signInWithPassword({ email, password: REVIEWER_PASSWORD });
  if (r.error && remove) return null;
  if (r.error) r = await db.auth.signUp({ email, password: REVIEWER_PASSWORD, options: { data: { invite: REVIEWER_INVITE } } });
  if (!ok(r).session) throw Error(`${email} has to confirm its address first.`);
  const id = r.data.user.id;
  if (!remove && !ok(await db.from('profiles').select('id').eq('id', id).maybeSingle()))
    ok(await db.from('profiles').insert({ id, username: p.username, name: p.name, bio: 'Sample account for app store review' }));
  return { ...p, db, id };
}

async function post(u) {
  const [clip, workout, caption, duration_s] = u.post;
  const old = ok(await u.db.from('posts').select('id').eq('user_id', u.id).eq('local_date', day).limit(1));
  if (old.length) return old[0].id;
  const id = crypto.randomUUID();
  const [media_path, cover_path] = [`${u.id}/${id}.ktl`, `${u.id}/${id}.jpg`];
  const up = async (path, file, contentType) => ok(await u.db.storage.from('media').upload(path, fs.readFileSync(file), { contentType }));
  await up(media_path, `public/demo/${clip}.ktl`, 'application/octet-stream');
  await up(cover_path, `public/demo/${clip}.jpg`, 'image/jpeg');
  ok(await u.db.from('posts').insert({ id, user_id: u.id, kind: 'timelapse', media_path, cover_path, workout, caption, duration_s, local_date: day }));
  return id;
}

const people = [];
for (const p of PEOPLE) people.push(await enter(p));

if (remove) {
  for (const u of people.filter(Boolean)) {
    const files = ok(await u.db.storage.from('media').list(u.id, { limit: 1000 }));
    if (files.length) ok(await u.db.storage.from('media').remove(files.map((f) => `${u.id}/${f.name}`)));
    ok(await u.db.rpc('delete_account'));
    console.log(`Deleted ${u.username}`);
  }
} else {
  for (const a of people) for (const b of people) if (a !== b) ok(await a.db.rpc('add_friend', { target: b.id }));
  const [me, marcus, deon, tyler] = people;
  const posts = [];
  for (const u of [marcus, deon, tyler]) posts.push(await post(u));
  if (!ok(await me.db.from('comments').select('id').eq('post_id', posts[0])).length) {
    ok(await deon.db.from('comments').insert({ post_id: posts[0], user_id: deon.id, body: 'depth looks good this week' }));
    for (const u of [deon, tyler]) ok(await u.db.from('props').insert({ post_id: posts[0], user_id: u.id }));
  }
  if (!ok(await me.db.rpc('my_chats')).length) {
    const chat = ok(await marcus.db.rpc('create_chat', { chat_name: 'Morning crew', people: [me.id, deon.id, tyler.id] }));
    ok(await tyler.db.from('messages').insert({ chat_id: chat, user_id: tyler.id, body: 'who is in for legs saturday' }));
  }
  console.log(`Ready. Reviewers sign in with ${REVIEWER_EMAIL} and the password you set.`);
}
