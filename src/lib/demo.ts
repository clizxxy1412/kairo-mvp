// The same API as supabase.ts, on made-up people kept in memory. Used when no
// Supabase keys are set, to click through the app without any setup.
import { addDays, mondayOf, today, weekday } from './dates';
import { type Api, type Chat, type Comment, type Member, type Message, type Notice, type Post, type Profile, type Relation } from './types';
import { uuid } from './uuid';

const ME = 'me';
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();

export function demoApi(): Api {
  const now = today();
  const person = (id: string, name: string, bio = ''): Profile => ({ id, username: id, name, bio, avatar_path: null });
  const people: Profile[] = [
    person('marcus_lifts', 'Marcus Hale', 'Squats first, questions later'),
    person('deon_w', 'Deon Wright', '4 days a week, no excuses'),
    person('tyler_r', 'Tyler Reyes', 'Month two. Still here.'),
    person('andre_k', 'Andre Kim'),
    person('sam_ortiz', 'Sam Ortiz', 'Morning crew'),
  ];
  let mine: Profile | null = null;
  const start = addDays(mondayOf(now), -35);

  const member = (p: Profile, days: (string | null)[], skip: number[]): Member => {
    const trained: string[] = [];
    let n = 0;
    for (let d = start; d <= now; d = addDays(d, 1)) if (days[weekday(d)] && !skip.includes(n++)) trained.push(d);
    return { profile: p, splits: [{ from: start, days }], trained, live: null, nudged: false };
  };
  const crew: Member[] = [
    member(people[0], ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs', null], []),
    member(people[1], ['Upper', 'Lower', null, 'Upper', 'Lower', null, null], [3, 9]),
    member(people[2], ['Full body', null, 'Full body', null, 'Full body', null, null], [2, 15, 16]),
  ];
  crew[0].live = { workout: 'Legs', started_at: hoursAgo(0.6) };
  let me: Member | null = null;
  const relations: Record<string, Relation> = {
    marcus_lifts: 'friends', deon_w: 'friends', tyler_r: 'friends', sam_ortiz: 'incoming',
  };
  const blocked = new Set<string>();

  const post = (id: string, p: Profile, workout: string, clip: string, caption: string, minutes: number, h: number, props: number): Post => ({
    id, user_id: p.id, kind: 'timelapse', media_path: `${id}.ktl`, cover_path: `${id}.jpg`, workout, caption,
    duration_s: minutes * 60, visibility: 'friends', local_date: now, created_at: hoursAgo(h),
    username: p.username, name: p.name, avatar_path: null, prop_count: props, comment_count: 0, propped: false,
    mediaUrl: `${process.env.EXPO_BASE_URL ?? ''}/demo/${clip}.ktl`, coverUrl: `${process.env.EXPO_BASE_URL ?? ''}/demo/${clip}.jpg`,
  });
  let posts: Post[] = [
    post('p1', people[0], 'Legs', 'squat', 'Paused every rep. Walking is optional tomorrow', 74, 3, 4),
    post('p2', people[2], 'Full body', 'press', 'Almost skipped. Deon nudged me at 6am', 48, 9, 6),
    post('p3', people[1], 'Lower', 'deadlift', 'Belt stayed in the bag today', 62, 26, 3),
  ];
  let comments: Comment[] = [
    { id: 'c1', post_id: 'p1', user_id: 'deon_w', body: 'depth looks good this week', created_at: hoursAgo(2), parent_id: null, pinned: false, author: people[1] },
    { id: 'c2', post_id: 'p2', user_id: 'marcus_lifts', body: 'that is how you do it', created_at: hoursAgo(7), parent_id: null, pinned: true, author: people[0] },
    { id: 'c3', post_id: 'p2', user_id: 'tyler_r', body: 'appreciate it. same time tomorrow', created_at: hoursAgo(6), parent_id: 'c2', pinned: false, author: people[2] },
  ];
  let notices: Notice[] = [
    { id: 1, type: 'request', post_id: null, preview: null, coverUrl: null, read: false, created_at: hoursAgo(1), actor: people[4] },
    { id: 2, type: 'nudge', post_id: null, preview: null, coverUrl: null, read: false, created_at: hoursAgo(5), actor: people[0] },
    { id: 3, type: 'reply', post_id: 'p2', preview: 'good point, trying that next week', coverUrl: posts[1].coverUrl, read: true, created_at: hoursAgo(28), actor: people[2] },
    { id: 4, type: 'accepted', post_id: null, preview: null, coverUrl: null, read: true, created_at: hoursAgo(75), actor: people[1] },
  ];
  type Sent = Omit<Message, 'post'> & { post_id: string | null };
  let messages: Sent[] = [
    { id: 'm1', chat_id: 'g1', user_id: 'deon_w', body: 'who is in for legs saturday', shared: false, post_id: null, created_at: hoursAgo(4), author: people[1] },
    { id: 'm2', chat_id: 'g1', user_id: 'marcus_lifts', body: 'already did mine', shared: true, post_id: 'p1', created_at: hoursAgo(2.9), author: people[0] },
  ];
  let chats: Pick<Chat, 'id' | 'name' | 'created_by'>[] = [{ id: 'g1', name: 'Morning crew', created_by: 'marcus_lifts' }];
  const inChat: Record<string, string[]> = { g1: ['marcus_lifts', 'deon_w', 'tyler_r', ME] };
  const readAt: Record<string, string> = {};
  const profile = (id: string) => (id === ME ? mine : people.find((p) => p.id === id))!;
  const view = (list: Post[]) =>
    list
      .filter((p) => !blocked.has(p.user_id))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((p) => ({ ...p, comment_count: comments.filter((c) => c.post_id === p.id).length }));
  const need = () => {
    if (!me || !mine) throw new Error('Finish setting up first.');
    return { me, mine };
  };
  const show = (bytes: Uint8Array, type: string) => URL.createObjectURL(new Blob([bytes as BlobPart], { type }));

  let listener: (id: string | null) => void = () => {};
  const enter = async () => listener(ME);
  const leave = async () => listener(null);

  return {
    demo: true,
    onSession(cb) {
      listener = cb;
      cb(null);
      return () => {};
    },
    signUp: enter,
    signIn: enter,
    signOut: leave,
    deleteAccount: async () => {
      mine = me = null;
      await leave();
    },
    async changePassword() {},

    updated: async () => true,

    async me() {
      return { profile: mine, hasSplit: !!me?.splits.length };
    },
    usernameStatus: async (name) => (people.some((p) => p.username === name) ? 'taken' : /^(admin|support|repeat|kairo)$/.test(name) ? 'reserved' : 'free'),
    async createProfile(p) {
      mine = { ...person(ME, p.name), username: p.username };
      me = { profile: mine, splits: [], trained: [], live: null, nudged: false };
    },
    async updateProfile(p) {
      Object.assign(need().mine, p);
      posts = posts.map((x) => (x.user_id === ME ? { ...x, name: p.name, username: p.username } : x));
    },
    async setAvatar(jpeg) {
      need().mine.avatar_path = show(jpeg, 'image/jpeg');
    },
    avatarUrl: (path) => path,
    async saveSplit(days) {
      const m = need().me;
      const from = !m.splits.length || m.splits[0].from >= today() ? today() : addDays(today(), 1);
      m.splits = [...m.splits.filter((s) => s.from < from), { from, days }];
      return from;
    },

    crew: async () => (me ? structuredClone([me, ...crew.filter((m) => relations[m.profile.id] === 'friends')]) : []),
    feed: async (before) => (before ? [] : view(posts.filter((p) => p.visibility === 'friends'))),
    postsOn: async (day) => view(posts.filter((p) => p.visibility === 'friends' && p.local_date === day)),
    postsBy: async (id) => view(posts.filter((p) => p.user_id === id)),
    post: async (id) => view(posts.filter((p) => p.id === id))[0] ?? null,
    async createPost({ media, cover, ...row }) {
      const { me: m, mine: p } = need();
      const id = uuid();
      const coverUrl = show(cover, 'image/jpeg');
      posts.push({
        id, user_id: ME, media_path: `${id}.ktl`, cover_path: `${id}.jpg`, ...row, created_at: new Date().toISOString(),
        username: p.username, name: p.name, avatar_path: p.avatar_path, prop_count: 0, comment_count: 0, propped: false,
        mediaUrl: row.kind === 'photo' ? coverUrl : show(media, 'application/octet-stream'), coverUrl,
      });
      if (!m.trained.includes(row.local_date)) m.trained.push(row.local_date);
    },
    async updatePost(id, change) {
      posts = posts.map((p) => (p.id === id ? { ...p, ...change } : p));
    },
    async deletePost(gone) {
      posts = posts.filter((p) => p.id !== gone.id);
      if (me) me.trained = posts.filter((p) => p.user_id === ME).map((p) => p.local_date);
    },
    async setProp(id, on) {
      posts = posts.map((p) => (p.id === id && p.propped !== on ? { ...p, propped: on, prop_count: p.prop_count + (on ? 1 : -1) } : p));
    },
    comments: async (id) => comments.filter((c) => c.post_id === id),
    async addComment(post_id, body, answers) {
      const parent = comments.find((c) => c.id === answers);
      comments.push({
        id: uuid(), post_id, user_id: ME, body, created_at: new Date().toISOString(), parent_id: parent?.parent_id ?? parent?.id ?? null,
        pinned: false, author: need().mine,
      });
    },
    async pinComment(id, on) {
      const post = comments.find((c) => c.id === id)?.post_id;
      comments = comments.map((c) => (c.post_id === post ? { ...c, pinned: on && c.id === id } : c));
    },
    async deleteComment(id) {
      comments = comments.filter((c) => c.id !== id && c.parent_id !== id);
    },
    async setLive(workout) {
      need().me.live = workout ? { workout, started_at: new Date().toISOString() } : null;
    },

    chats: async () =>
      chats
        .map((c) => {
          const own = messages.filter((m) => m.chat_id === c.id);
          return {
            ...c,
            members: inChat[c.id].map(profile),
            last: own[own.length - 1] ?? null,
            unread: own.filter((m) => m.user_id !== ME && m.created_at > (readAt[c.id] ?? '')).length,
          };
        })
        .sort((a, b) => (b.last?.created_at ?? '9').localeCompare(a.last?.created_at ?? '9')),
    async createChat(name, who) {
      const id = uuid();
      chats.push({ id, name, created_by: ME });
      inChat[id] = [ME, ...who];
      return id;
    },
    async addToChat(id, who) {
      inChat[id] = [...new Set([...inChat[id], ...who])];
    },
    async removeFromChat(id, who) {
      inChat[id] = inChat[id].filter((x) => x !== who);
      if (who === ME) chats = chats.filter((c) => c.id !== id);
    },
    messages: async (id, limit) =>
      messages
        .filter((m) => m.chat_id === id)
        .reverse()
        .slice(0, limit)
        .map(({ post_id, ...m }) => ({ ...m, post: view(posts.filter((p) => p.id === post_id))[0] ?? null })),
    async sendMessage(chat_id, body, post_id) {
      messages.push({ id: uuid(), chat_id, user_id: ME, body, shared: !!post_id, post_id: post_id ?? null, created_at: new Date().toISOString(), author: need().mine });
    },
    async deleteMessage(id) {
      messages = messages.filter((m) => m.id !== id);
    },
    async readChat(id) {
      readAt[id] = new Date().toISOString();
    },

    search: async (q) => people.filter((p) => q.trim().length > 1 && (p.username + p.name.toLowerCase()).includes(q.trim().toLowerCase())),
    person: async (id) => (id === ME ? mine : people.find((p) => p.id === id)) ?? null,
    relations: async () => ({ ...relations }),
    async addFriend(id) {
      if (relations[id] === 'incoming') {
        relations[id] = 'friends';
        notices = notices.filter((n) => !(n.type === 'request' && n.actor.id === id));
        const p = people.find((x) => x.id === id)!;
        if (!crew.some((m) => m.profile.id === id)) crew.push(member(p, ['Push', 'Pull', null, 'Legs', null, 'Arms', null], [5]));
      } else relations[id] ??= 'requested';
      return relations[id];
    },
    async removeFriend(id) {
      delete relations[id];
      notices = notices.filter((n) => !(n.type === 'request' && n.actor.id === id));
    },
    inviteCode: async () => 'demo',
    acceptInvite: async () => 'marcus_lifts',
    async nudge(id) {
      const m = crew.find((x) => x.profile.id === id);
      if (m) m.nudged = true;
    },
    notices: async () => structuredClone(notices),
    async markNoticesRead() {
      notices = notices.map((n) => ({ ...n, read: true }));
    },
    async block(id) {
      blocked.add(id);
      delete relations[id];
    },
    async unblock(id) {
      blocked.delete(id);
    },
    blocked: async () => people.filter((p) => blocked.has(p.id)),
    async report(target) {
      if ('post_id' in target) posts = posts.filter((p) => p.id !== target.post_id);
    },
  };
}
