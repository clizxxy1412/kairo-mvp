import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { INVITE_PROBLEM } from './invite';
import { LIBRARY_PAGE, PAGE, type Access, type Ad, type AdminCreators, type AdminHome, type AdminStats, type Api, type Chat, type Clip, type Comment, type Creator, type InviteCheck, type Mark, type Member, type Message, type Notice, type Post, type Premium, type Profile, type PurchaseResult, type Relation, type Settings, type Streak, type UsernameStatus } from './types';
import { uuid } from './uuid';

const PROFILE = 'id, username, name, bio, avatar_path';
const LINK_SECONDS = 3600;

type Failure = { message: string; code?: string };

/** Turns the errors people can actually run into into sentences they can act on. */
function explain(e: Failure): Error {
  const m = e.message ?? '';
  if (/profiles_username_key/.test(m)) return new Error('That username is taken. Try another one.');
  if (/Invalid login credentials/i.test(m)) return new Error('Wrong email or password.');
  if (/invite_/.test(m)) return new Error('You need an invite to finish signing up.');
  if (/already registered/i.test(m)) return new Error('That email already has an account. Sign in instead.');
  if (/Failed to fetch|Load failed|NetworkError|Network request failed/i.test(m))
    return new Error('No connection. Check your internet and try again.');
  return new Error(m || 'Something went wrong. Try again.');
}

function ok<R extends { data: unknown; error: Failure | null }>(r: R): Extract<R, { error: null }>['data'] {
  if (r.error) throw explain(r.error);
  return r.data;
}

export function supabaseApi(url: string, key: string): Api {
  const db = createClient(url, key, {
    auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const media = db.storage.from('media');
  const avatars = db.storage.from('avatars');

  let uid: string | null = null;
  const my = () => {
    if (!uid) throw new Error('Sign in first.');
    return uid;
  };

  // Reuse links until shortly before they expire so clips stay cached.
  const links = new Map<string, { url: string; until: number }>();
  async function sign(paths: string[]) {
    const need = [...new Set(paths)].filter((p) => (links.get(p)?.until ?? 0) < Date.now());
    if (need.length) {
      const signed = ok(await media.createSignedUrls(need, LINK_SECONDS)) ?? [];
      for (const s of signed)
        if (s.path && s.signedUrl) links.set(s.path, { url: s.signedUrl, until: Date.now() + (LINK_SECONDS - 600) * 1000 });
    }
  }
  async function withLinks(rows: Omit<Post, 'mediaUrl' | 'coverUrl'>[]): Promise<Post[]> {
    await sign(rows.flatMap((r) => [r.media_path, r.cover_path]));
    return rows.map((r) => ({
      ...r,
      mediaUrl: links.get(r.media_path)?.url ?? '',
      coverUrl: links.get(r.cover_path)?.url ?? '',
    }));
  }
  const cards = () => db.from('post_cards').select('*').order('created_at', { ascending: false });

  // The site can go live before the database is updated, so newer features ask first.
  let version = 0;
  async function has(wanted: number) {
    if (version >= wanted) return true;
    const r = await db.rpc('schema_version');
    if (r.error && r.error.code !== 'PGRST202') throw explain(r.error);
    return (version = r.data ?? 0) >= wanted;
  }

  const updated = () => has(1);
  const SETTINGS = async () => `time_zone, auto_post_from, auto_audience${(await has(5)) ? ', show_online' : ''}${(await has(7)) ? ', show_badge, look' : ''}${(await has(8)) ? ', show_discover' : ''}`;
  /** For calls people make before signing in, which the database may not have yet. */
  async function early<T>(call: PromiseLike<{ data: unknown; error: Failure | null }>, missing: T): Promise<T> {
    const r = await call;
    if (r.error?.code === 'PGRST202') return missing;
    if (r.error) throw explain(r.error);
    return r.data as T;
  }
  const inviteOnly = async () => (await early(db.rpc('app_status'), { invite_required: false })).invite_required;
  const checkInvite = (invite: string) => early<InviteCheck>(db.rpc('check_invite', { invite }), { state: 'ok', from: null });
  const CLIP = async () => `id, kind, media_path, cover_path, focus, duration_s, local_date, recorded_at, state, place${(await has(6)) ? ', overlay, overlay_y, hold_s' : ''}`;
  /** Uploads a file that may already be there from an earlier try. */
  async function upOnce(path: string, bytes: Uint8Array, type: string) {
    const r = await media.upload(path, file(bytes, type), { contentType: type, cacheControl: '31536000' });
    if (r.error && !/exists|duplicate/i.test(r.error.message)) ok(r);
  }
  /** Until version 3 a post had to say what it was about, in 24 characters. */
  const focusText = async (text: string) => ((await has(3)) ? text : text.slice(0, 24).trim() || 'Check-in');

  // A Blob on web, raw bytes in the app: what each platform's fetch handles well.
  const file = (bytes: Uint8Array, type: string) =>
    typeof document === 'undefined' ? (bytes.slice().buffer as ArrayBuffer) : new Blob([bytes as BlobPart], { type });

  async function emptyFolder(bucket: typeof media) {
    for (;;) {
      const found = ok(await bucket.list(my(), { limit: 100 })) ?? [];
      if (!found.length) return;
      const gone = ok(await bucket.remove(found.map((f) => `${my()}/${f.name}`))) ?? [];
      if (!gone.length) return;
    }
  }

  return {
    demo: false,

    onSession(cb) {
      const { data } = db.auth.onAuthStateChange((_event, session) => {
        uid = session?.user.id ?? null;
        cb(uid);
      });
      return () => data.subscription.unsubscribe();
    },
    async signUp(email, password, invite) {
      const r = await db.auth.signUp({ email, password, options: { data: invite ? { invite } : {} } });
      // The sign-in service hides why the database said no, so ask.
      if (r.error && /Database error/i.test(r.error.message) && (await inviteOnly())) {
        const { state } = invite ? await checkInvite(invite) : { state: 'ok' as const };
        throw new Error(state === 'ok' ? 'New accounts need an invite. If you are on the waitlist, your spot is not open yet.' : INVITE_PROBLEM[state]);
      }
      const d = ok(r);
      if (!d.session) throw new Error('Check your email for a confirmation link, then sign in.');
    },
    async signIn(email, password) {
      ok(await db.auth.signInWithPassword({ email, password }));
    },
    async signOut() {
      await db.auth.signOut({ scope: 'local' });
    },
    async changePassword(password) {
      ok(await db.auth.updateUser({ password }));
    },
    async deleteAccount() {
      await emptyFolder(media);
      await emptyFolder(avatars);
      ok(await db.rpc('delete_account'));
      await db.auth.signOut({ scope: 'local' });
    },

    inviteOnly,
    checkInvite,
    joinWaitlist: (address) => early(db.rpc('join_waitlist', { address }), 'ok' as const),
    async useInvite(invite) {
      return ok(await db.rpc('use_invite', { invite }));
    },

    userId: () => uid,
    updated,

    async me() {
      return { profile: ok(await db.from('profiles').select(PROFILE).eq('id', my()).maybeSingle()) as Profile | null };
    },
    async usernameStatus(wanted) {
      const r = await db.rpc('username_status', { wanted });
      // The site can go live before the database is updated.
      if (r.error?.code === 'PGRST202') return 'unknown';
      return ok(r) as UsernameStatus;
    },
    async createProfile(p) {
      ok(await db.from('profiles').insert({ id: my(), ...p }));
    },
    async updateProfile(p) {
      ok(await db.from('profiles').update(p).eq('id', my()));
    },
    async setAvatar(jpeg) {
      const old = ok(await db.from('profiles').select('avatar_path').eq('id', my()).single())?.avatar_path;
      const path = `${my()}/${uuid()}.jpg`;
      ok(await avatars.upload(path, file(jpeg, 'image/jpeg'), { contentType: 'image/jpeg', cacheControl: '31536000' }));
      ok(await db.from('profiles').update({ avatar_path: path }).eq('id', my()));
      if (old) await avatars.remove([old]);
    },
    avatarUrl: (path) => (path ? avatars.getPublicUrl(path).data.publicUrl : null),

    async crew() {
      return (ok(await db.rpc('crew')) ?? []) as Member[];
    },
    async feed(before) {
      let q = cards().eq('visibility', 'friends').neq('user_id', my()).limit(PAGE);
      if (before) q = q.lt('created_at', before);
      return withLinks(ok(await q) ?? []);
    },
    async postsOn(day) {
      return withLinks(ok(await cards().eq('visibility', 'friends').eq('local_date', day).limit(100)) ?? []);
    },
    async postsBy(userId) {
      return withLinks(ok(await cards().eq('user_id', userId).limit(120)) ?? []);
    },
    async post(id) {
      return (await withLinks(ok(await cards().eq('id', id)) ?? []))[0] ?? null;
    },
    async createPost({ media: bytes, cover, ...row }) {
      const workout = await focusText(row.workout);
      const id = uuid();
      const cover_path = `${my()}/${id}.jpg`;
      const photo = row.kind === 'photo';
      const media_path = photo ? cover_path : `${my()}/${id}.ktl`;
      const up = (path: string, b: Uint8Array, type: string) =>
        media.upload(path, file(b, type), { contentType: type, cacheControl: '31536000' });
      if (!photo) ok(await up(media_path, bytes, 'application/octet-stream'));
      ok(await up(cover_path, photo ? bytes : cover, 'image/jpeg'));
      const saved = await db.from('posts').insert({ id, user_id: my(), media_path, cover_path, ...row, workout });
      if (saved.error) await media.remove([...new Set([media_path, cover_path])]);
      ok(saved);
    },
    hasDaily: () => has(4),
    hasSocial: () => has(5),
    hasDirect: () => has(6),
    hasPremium: () => has(7),
    hasCreators: () => has(8),
    async creator() {
      return (await has(8)) ? (ok(await db.rpc('my_creator')) as Creator) : { on: false, status: 'none' };
    },
    async askCreator(about, link, adult) {
      ok(await db.rpc('apply_creator', { about, link, adult }));
    },
    async discover() {
      const ids = ok(await db.rpc('discover')) as string[];
      if (!ids.length) return [];
      const found = await withLinks(ok(await cards().in('id', ids)) ?? []);
      return ids.flatMap((id) => found.find((p) => p.id === id) ?? []);
    },
    sawDiscover(post) {
      db.rpc('saw_discover', { post }).then(() => {}, () => {});
    },
    async hideCreator(who, yes) {
      ok(await db.rpc('hide_creator', { who, yes }));
    },
    async hiddenCreators() {
      return ok(await db.rpc('hidden_creators')) as Profile[];
    },
    async premium() {
      return (await has(7)) ? (ok(await db.rpc('my_premium')) as Premium) : { on: false, active: false };
    },
    async savePurchase(store, token) {
      const r = await db.functions.invoke('purchases', { body: { store, token } });
      if (!r.error) return (r.data as { result: PurchaseResult }).result;
      const said = await (r.error.context as Response | undefined)?.json?.().catch(() => null);
      throw explain({ message: said?.error ?? r.error.message });
    },
    async marks(person) {
      return (await has(7)) ? (ok(await db.rpc('marks', person ? { person } : {})) as Record<string, Mark>) : {};
    },
    note(what, about = '') {
      if (uid) has(7).then(async (yes) => void (yes && (await db.rpc('note', { what, about })))).catch(() => {});
    },
    async feedAds() {
      return (await has(7)) ? (ok(await db.rpc('feed_ads')) as Ad[]) : [];
    },
    async reportAd(ad) {
      ok(await db.rpc('report_ad', { ad }));
    },
    async library(before) {
      let q = db.from('clips').select(await CLIP()).eq('user_id', my()).order('recorded_at', { ascending: false }).limit(LIBRARY_PAGE);
      if (before) q = q.lt('recorded_at', before);
      const rows = (ok(await q) ?? []) as unknown as Omit<Clip, 'coverUrl'>[];
      await sign(rows.map((c) => c.cover_path));
      return rows.map((c) => ({ ...c, coverUrl: links.get(c.cover_path)?.url ?? '' }));
    },
    async clips() {
      const since = new Date(Date.now() - 31 * 86400e3).toISOString();
      const rows = (ok(await db.from('clips').select(await CLIP()).gte('recorded_at', since).order('recorded_at').limit(1000)) ?? []) as unknown as Omit<Clip, 'coverUrl'>[];
      // Only days that can still be opened need pictures.
      const recent = new Date(Date.now() - 3 * 86400e3).toISOString();
      const open = new Set(rows.filter((c) => c.state === 'new' || c.recorded_at > recent).map((c) => c.local_date));
      await sign(rows.flatMap((c) => (open.has(c.local_date) ? c.cover_path : [])));
      return rows.map((c) => ({ ...c, coverUrl: links.get(c.cover_path)?.url ?? '' }));
    },
    async saveClip({ id, kind, media: bytes, cover, focus, duration_s, local_date, recorded_at, overlay, overlay_y, hold_s }) {
      if (!(await has(4))) throw new Error('Clips can be uploaded once the server is updated.');
      const cover_path = `${my()}/${id}.jpg`;
      const media_path = kind === 'photo' ? cover_path : `${my()}/${id}.ktl`;
      if (kind !== 'photo') await upOnce(media_path, bytes, 'application/octet-stream');
      await upOnce(cover_path, kind === 'photo' ? bytes : cover, 'image/jpeg');
      const look = (await has(6)) ? { overlay: overlay ?? '', overlay_y: overlay_y ?? 0.5, hold_s: hold_s ?? null } : {};
      const r = await db.from('clips').insert({ id, user_id: my(), kind, media_path, cover_path, focus, duration_s, local_date, recorded_at, ...look });
      if (r.error?.code !== '23505') ok(r);
    },
    async setFocus(id, focus) {
      ok(await db.from('clips').update({ focus }).eq('id', id));
    },
    async setLook(id, look) {
      ok(await db.from('clips').update(look).eq('id', id));
    },
    async deleteClip(c) {
      ok(await db.from('clips').delete().eq('id', c.id));
      await media.remove([...new Set([c.media_path, c.cover_path])]);
    },
    async clipUrl(c) {
      await sign([c.media_path]);
      const link = links.get(c.media_path)?.url;
      if (!link) throw new Error('A clip did not load. Try again.');
      return link;
    },
    async dailyOn(day) {
      return (await withLinks(ok(await cards().eq('user_id', my()).eq('local_date', day).eq('daily', true)) ?? []))[0] ?? null;
    },
    async postDaily(d) {
      // Nobody may see a paid post without its label, not even for a moment. A day that is
      // already posted gets the label first; a new one stays private until it has it.
      if (d.before && d.deal) ok(await db.from('posts').update(d.deal).eq('id', d.before.id));
      const label = !d.before && !!d.deal?.paid;
      const id = uuid();
      const files = [`${my()}/${id}.ktl`, `${my()}/${id}.jpg`];
      await upOnce(files[0], d.media, 'application/octet-stream');
      await upOnce(files[1], d.cover, 'image/jpeg');
      const r = await db.rpc('post_daily', {
        day: d.day, media: files[0], cover: files[1], use_clips: d.use, skip_clips: d.skip, words: d.caption, focus: d.focus,
        seconds: Math.round(d.duration_s), audience: label ? 'private' : d.visibility, sound: d.music, seen: d.before?.media_path ?? null,
      });
      if (r.error) {
        // With no answer the post may have been saved, so only clear up after a refusal.
        if (r.error.code) await media.remove(files);
        throw explain(r.error);
      }
      const unused = r.data.posted ? (d.before ? [d.before.media_path, d.before.cover_path] : []) : files;
      if (unused.length) await media.remove(unused);
      if (label && r.data.posted) {
        const shown = await db.from('posts').update({ ...d.deal, visibility: d.visibility }).eq('id', r.data.id);
        if (shown.error) throw new Error(`The video is saved, but only you can see it. ${explain(shown.error).message}`);
      }
      return r.data.posted;
    },
    async settings() {
      const row = ok(await db.from('settings').select(await SETTINGS()).eq('user_id', my()).maybeSingle());
      return { time_zone: '', auto_post_from: null, auto_audience: 'friends', show_online: true, ...(row as unknown as Settings | null) };
    },
    async saveSettings(change) {
      return ok(await db.from('settings').upsert({ user_id: my(), ...change }).select(await SETTINGS()).single()) as unknown as Settings;
    },
    async streak() {
      return ok(await db.rpc('my_streak')) as Streak;
    },
    async repairStreak() {
      return ok(await db.rpc('repair_streak')) as Streak;
    },
    async updatePost(id, change) {
      ok(await db.from('posts').update(change).eq('id', id));
    },
    async deletePost(p) {
      const clips = p.daily ? (ok(await db.from('clips').select('media_path, cover_path').eq('post_id', p.id)) ?? []) : [];
      await media.remove([...new Set([p, ...clips].flatMap((f) => [f.media_path, f.cover_path]))]);
      ok(await db.from('posts').delete().eq('id', p.id));
    },
    async setProp(post_id, on) {
      const r = on
        ? await db.from('props').insert({ post_id, user_id: my() })
        : await db.from('props').delete().eq('post_id', post_id).eq('user_id', my());
      if (r.error?.code !== '23505') ok(r);
    },
    async proppers(postId) {
      const rows = ok(await db.from('props').select(`who:profiles(${PROFILE})`).eq('post_id', postId).order('created_at', { ascending: false }).limit(500)) ?? [];
      return rows.flatMap((r) => (r.who as unknown as Profile | null) ?? []);
    },
    async comments(postId) {
      const extra = `${(await updated()) ? 'parent_id, pinned, ' : ''}${(await has(5)) ? 'fans:comment_likes(user_id), ' : ''}`;
      const rows = ok(
        await db
          .from('comments')
          .select(`id, post_id, user_id, body, created_at, ${extra}author:profiles(${PROFILE})`)
          .eq('post_id', postId)
          .order('created_at'),
      );
      return ((rows ?? []) as unknown as (Comment & { fans?: { user_id: string }[] })[]).map(({ fans = [], ...c }) => ({
        ...c, parent_id: c.parent_id ?? null, pinned: !!c.pinned, likes: fans.length, liked: fans.some((f) => f.user_id === uid),
      }));
    },
    async addComment(post_id, body, parent_id) {
      ok(await db.from('comments').insert({ post_id, user_id: my(), body, ...(parent_id && { parent_id }) }));
    },
    async pinComment(comment, pin) {
      ok(await db.rpc('pin_comment', { comment, pin }));
    },
    async deleteComment(id) {
      ok(await db.from('comments').delete().eq('id', id));
    },
    async likeComment(comment_id, on) {
      const r = on
        ? await db.from('comment_likes').insert({ comment_id, user_id: my() })
        : await db.from('comment_likes').delete().match({ comment_id, user_id: my() });
      if (r.error?.code !== '23505') ok(r);
    },
    async hereNow() {
      if (await has(5)) ok(await db.rpc('i_am_here'));
    },
    async setLive(focus) {
      ok(await db.from('live_sessions').delete().eq('user_id', my()));
      if (focus !== null) ok(await db.from('live_sessions').insert({ user_id: my(), workout: await focusText(focus) }));
    },

    async chats() {
      const chats = (await updated()) ? ((ok(await db.rpc('my_chats')) ?? []) as Chat[]) : [];
      return chats.map((c) => (c.direct ? { ...c, name: c.members.find((m) => m.id !== uid)?.name ?? c.name } : c));
    },
    async openDirect(person) {
      return ok(await db.rpc('open_direct', { person }));
    },
    async createChat(chat_name, people) {
      return ok(await db.rpc('create_chat', { chat_name, people }));
    },
    async addToChat(chat, people) {
      ok(await db.rpc('add_to_chat', { chat, people }));
    },
    async removeFromChat(chat_id, user_id) {
      ok(await db.from('chat_members').delete().match({ chat_id, user_id }));
    },
    async messages(chatId, limit) {
      const rows = (ok(
        await db
          .from('messages')
          .select(`id, chat_id, user_id, body, shared, post_id, created_at, author:profiles(${PROFILE})`)
          .eq('chat_id', chatId)
          .order('created_at', { ascending: false })
          .limit(limit),
      ) ?? []) as unknown as (Omit<Message, 'post'> & { post_id: string | null })[];
      const ids = [...new Set(rows.flatMap((m) => m.post_id ?? []))];
      const posts = ids.length ? await withLinks(ok(await cards().in('id', ids)) ?? []) : [];
      return rows.map(({ post_id, ...m }) => ({ ...m, post: posts.find((p) => p.id === post_id) ?? null }));
    },
    async sendMessage(chat_id, body, post_id) {
      ok(await db.from('messages').insert({ chat_id, user_id: my(), body, shared: !!post_id, ...(post_id && { post_id }) }));
    },
    async deleteMessage(id) {
      ok(await db.from('messages').delete().eq('id', id));
    },
    async readChat(chat) {
      ok(await db.rpc('read_chat', { chat }));
    },

    async search(q) {
      const term = q.toLowerCase().replace(/[^a-z0-9_ ]/g, '').trim();
      if (term.length < 2) return [];
      const like = `%${term.replace(/_/g, '\\_')}%`;
      return (ok(
        await db.from('profiles').select(PROFILE).or(`username.ilike."${like.replace(/\\/g, '\\\\')}",name.ilike."${like.replace(/\\/g, '\\\\')}"`).neq('id', my()).limit(20),
      ) ?? []) as Profile[];
    },
    async person(id) {
      return ok(await db.from('profiles').select(PROFILE).eq('id', id).maybeSingle()) as Profile | null;
    },
    async relations() {
      const rows = ok(await db.from('friendships').select('user_a, user_b, requested_by, accepted')) ?? [];
      return Object.fromEntries(
        rows.map((f): [string, Relation] => [
          f.user_a === uid ? f.user_b : f.user_a,
          f.accepted ? 'friends' : f.requested_by === uid ? 'requested' : 'incoming',
        ]),
      );
    },
    async addFriend(target) {
      return ok(await db.rpc('add_friend', { target }));
    },
    async removeFriend(id) {
      const [user_a, user_b] = [my(), id].sort();
      ok(await db.from('friendships').delete().match({ user_a, user_b }));
    },
    async access() {
      if (!(await has(5))) return { admin: false, paused: false, invites: { limited: false, left: 0, total: 0, more: 0 } };
      return ok(await db.rpc('my_access')) as Access;
    },
    async inviteCode() {
      return ok(await db.from('invites').select('code').eq('user_id', my()).single())!.code;
    },
    async acceptInvite(invite_code) {
      return ok(await db.rpc('accept_invite', { invite_code }));
    },
    async nudge(to_user) {
      const r = await db.from('nudges').insert({ from_user: my(), to_user });
      if (r.error?.code !== '23505') ok(r);
    },
    async notices() {
      const extra = (await updated()) ? ', comment:comments(body)' : '';
      const rows = (ok(
        await db
          .from('notifications')
          .select(`id, type, post_id, read, created_at, actor:profiles!notifications_actor_id_fkey(${PROFILE}), post:posts(cover_path)${extra}`)
          .order('created_at', { ascending: false })
          .limit(60),
      ) ?? []) as unknown as (Omit<Notice, 'preview' | 'coverUrl'> & { post: { cover_path: string } | null; comment?: { body: string } | null })[];
      const shown = rows.filter((n) => n.actor);
      await sign(shown.flatMap((n) => n.post?.cover_path ?? []));
      return shown.map(({ post, comment, ...n }) => ({
        ...n,
        preview: comment?.body ?? null,
        coverUrl: (post && links.get(post.cover_path)?.url) ?? null,
      }));
    },
    async markNoticesRead() {
      ok(await db.from('notifications').update({ read: true }).eq('read', false));
    },
    async block(blocked) {
      ok(await db.from('blocks').insert({ blocker: my(), blocked }));
    },
    async unblock(id) {
      ok(await db.from('blocks').delete().eq('blocker', my()).eq('blocked', id));
    },
    async blocked() {
      const rows = ok(await db.from('blocks').select(`who:profiles!blocks_blocked_fkey(${PROFILE})`)) ?? [];
      return rows.map((b) => b.who as unknown as Profile);
    },
    async report(target, reason) {
      ok(await db.from('reports').insert({ reporter: my(), ...target, reason }));
    },

    admin: {
      async home() {
        return ok(await db.rpc('admin_home')) as AdminHome;
      },
      async fileUrl(path) {
        await sign([path]);
        return links.get(path)?.url ?? '';
      },
      async handle(r, what) {
        // The files go first: once a report is handled, an admin can no longer reach them.
        if (what !== 'keep' && r.files.length) ok(await media.remove(r.files));
        ok(await db.rpc('admin_handle', { report: r.id, what }));
      },
      async unpause(who) {
        ok(await db.rpc('admin_unpause', { who }));
      },
      async requireInvites(yes) {
        ok(await db.rpc('admin_require_invites', { yes }));
      },
      async addCampaign(c) {
        ok(await db.rpc('admin_campaign', { new_code: c.code, new_label: c.label, uses: c.uses, days: c.days }));
      },
      async stopCampaign(old_code) {
        ok(await db.rpc('admin_stop_campaign', { old_code }));
      },
      async release(how_many) {
        return ok(await db.rpc('admin_release', { how_many })) as number;
      },
      async stats() {
        return ok(await db.rpc('admin_stats')) as AdminStats;
      },
      async turn(what, yes) {
        ok(await db.rpc('admin_switch', { what, yes }));
      },
      async creators() {
        return ok(await db.rpc('admin_creators')) as AdminCreators;
      },
      async decideCreator(who, what) {
        ok(await db.rpc('admin_creator', { who, what }));
      },
      async gift(who, days) {
        ok(await db.rpc('admin_gift', { who, days }));
      },
      async verify(who, yes) {
        ok(await db.rpc('admin_verify', { who, yes }));
      },
    },
  };
}
