// The same API as supabase.ts, on made-up people kept in memory. Used when no
// Supabase keys are set, to click through the app without any setup.
import { addDays, mondayOf, today, weekday } from './dates';
import { type AdminCreators, type AdminHome, type AdminStats, type Api, type Chat, type Clip, type Comment, type Creator, type Member, type Message, type Notice, type Post, type Premium, type Profile, type Relation, type Settings } from './types';
import { longestOf, streakOf } from './stats';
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
    person('nina_lifts', 'Nina Park', 'Powerlifting for people who sit all day'),
    person('coach_cole', 'Cole Bennett', 'Coach. Simple programs, done well.'),
  ];
  let mine: Profile | null = null;
  const start = addDays(mondayOf(now), -35);

  const member = (p: Profile, days: string, skip: number[]): Member => {
    const trained: string[] = [];
    let n = 0;
    for (let d = start; d <= now; d = addDays(d, 1)) if (days[weekday(d)] === 'x' && !skip.includes(n++)) trained.push(d);
    return { profile: p, trained, live: null, nudged: false };
  };
  const crew: Member[] = [
    member(people[0], 'xxxxxxx', []),
    member(people[1], 'xx-xx--', [3, 9]),
    member(people[2], 'x-x-x--', [2, 15, 16]),
  ];
  // Tyler has a post from today.
  if (!crew[2].trained.includes(now)) crew[2].trained.push(now);
  crew[0].live = { workout: 'Legs', started_at: hoursAgo(0.6) };
  crew[0].online = crew[1].online = true;
  let me: Member | null = null;
  const relations: Record<string, Relation> = {
    marcus_lifts: 'friends', deon_w: 'friends', tyler_r: 'friends', sam_ortiz: 'incoming',
  };
  const blocked = new Set<string>();

  const post = (id: string, p: Profile, workout: string, clip: string, caption: string, minutes: number, h: number, props: number): Post => ({
    id, user_id: p.id, kind: 'timelapse', media_path: `${id}.ktl`, cover_path: `${id}.jpg`, workout, caption,
    music: id === 'p1' ? { track: 'heavy-set', start: 0, volume: 0.7 } : null,
    duration_s: minutes * 60, visibility: 'friends', local_date: now, created_at: hoursAgo(h),
    username: p.username, name: p.name, avatar_path: null, prop_count: props, comment_count: 0, propped: false,
    mediaUrl: `${process.env.EXPO_BASE_URL ?? ''}/demo/${clip}.ktl`, coverUrl: `${process.env.EXPO_BASE_URL ?? ''}/demo/${clip}.jpg`,
  });
  let posts: Post[] = [
    post('p1', people[0], 'Legs', 'squat', 'Paused every rep. Walking is optional tomorrow', 74, 3, 4),
    post('p2', people[2], 'Full body', 'press', 'Almost skipped. Deon nudged me at 6am', 48, 9, 3),
    post('p3', people[1], 'Lower', 'deadlift', 'Belt stayed in the bag today', 62, 26, 3),
    // Enough to scroll through, and to reach the place where an ad would go.
    ...[['Push', 'press', 'New bar, same weight'], ['Legs', 'squat', 'Back to it'], ['Pull', 'deadlift', ''], ['Upper', 'press', 'Short one today'], ['Squats', 'squat', 'Fives'], ['Full body', 'deadlift', 'Last one of the week']]
      .map(([focus, clip, words], i) => ({ ...post(`q${i}`, people[i % 3], focus, clip, words, 40 + 7 * i, 30 + 20 * i, i % 4), local_date: addDays(now, -2 - i) })),
  ];
  posts.push(
    { ...post('d1', people[5], 'Deadlift', 'deadlift', 'Three cues that fixed my setup: feet, lats, breath', 52, 5, 48), visibility: 'public' },
    { ...post('d2', people[6], 'Press', 'press', 'The warmup I give everyone on day one', 35, 12, 31), visibility: 'public', paid: true, partner: 'Example Chalk Co' },
    { ...post('d3', people[5], 'Squats', 'squat', 'Light day. Slow on the way down', 44, 30, 22), visibility: 'public' },
  );
  let hidden: string[] = [];
  let creator: Creator['status'] = 'none';
  const creators: AdminCreators = {
    on: true, visitors_week: 4, public_posts: 3,
    creators: [
      { status: 'pending', about: 'I coach beginners and post one short lesson a week.', link: 'https://example.com/andre', asked_at: hoursAgo(20), premium: true, person: people[3] },
      { status: 'approved', about: people[5].bio, link: '', asked_at: hoursAgo(300), premium: true, person: people[5] },
      { status: 'approved', about: people[6].bio, link: '', asked_at: hoursAgo(400), premium: false, person: people[6] },
    ],
  };
  let clips: (Clip & { url: string })[] = [];
  let settings: Settings = { time_zone: 'UTC', auto_post_from: null, auto_audience: 'friends', show_online: true, show_badge: true, look: 'plain', show_discover: true };
  let premium: Premium = { on: true, active: false };
  let ads = [{ id: 'ad1', sponsor: 'Example Chalk Co', title: 'Chalk that stays on your hands', body: 'A made-up ad, to show what one looks like.', link: 'https://example.com' }];
  let comments: Comment[] = [
    { id: 'c1', post_id: 'p1', user_id: 'deon_w', body: 'depth looks good this week', created_at: hoursAgo(2), parent_id: null, pinned: false, likes: 0, liked: false, author: people[1] },
    { id: 'c2', post_id: 'p2', user_id: 'marcus_lifts', body: 'that is how you do it', created_at: hoursAgo(7), parent_id: null, pinned: true, likes: 2, liked: false, author: people[0] },
    { id: 'c3', post_id: 'p2', user_id: 'tyler_r', body: 'appreciate it. same time tomorrow', created_at: hoursAgo(6), parent_id: 'c2', pinned: false, likes: 0, liked: false, author: people[2] },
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
  let chats: Pick<Chat, 'id' | 'name' | 'created_by' | 'direct'>[] = [{ id: 'g1', name: 'Morning crew', created_by: 'marcus_lifts' }];
  const inChat: Record<string, string[]> = { g1: ['marcus_lifts', 'deon_w', 'tyler_r', ME] };
  const readAt: Record<string, string> = {};
  const admin: AdminHome = {
    invite_required: false, members: 6, waiting: 12, released: [], paused: [],
    campaigns: [{ code: 'irontemple', label: 'Iron Temple gym', max_uses: 50, used: 17, active: true }],
    reports: [
      { id: 1, kind: 'comment', reason: 'Harassment or hate', created_at: hoursAgo(5), reporter: 'andre_k', person: people[4], words: 'nobody asked you', held: false, cover: null, files: [] },
    ],
  };
  const stats: AdminStats = {
    premium: true, ads: true, ads_ready: 1, ad_reports: 0, activation: { people: 9, done: 5 },
    retention: [{ day: 1, people: 9, done: 7 }, { day: 7, people: 6, done: 4 }, { day: 30, people: 0, done: 0 }], active_today: 5, active_week: 6,
    invites: { sent: 8, accepted: 5, activated: 4 }, clips_per_day: 2.3, videos_week: 21, reactions: 2.8, streak: 6.5, repairs: 2,
    paywall: 4, trials: 2, converted: 1, started: 0, renewed: 1, cancelled: 0, refunded: 0, members: 2, gifts: 1, verified: ['marcus_lifts'],
  };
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

    inviteOnly: async () => false,
    checkInvite: async () => ({ state: 'ok', from: 'Marcus Hale' }),
    joinWaitlist: async () => 'ok',
    useInvite: async () => 'ok',

    userId: () => ME,
    updated: async () => true,

    async me() {
      return { profile: mine };
    },
    usernameStatus: async (name) => (people.some((p) => p.username === name) ? 'taken' : /^(admin|support|repeat|kairo)$/.test(name) ? 'reserved' : 'free'),
    async createProfile(p) {
      mine = { ...person(ME, p.name), username: p.username };
      me = { profile: mine, trained: [], live: null, nudged: false };
    },
    async updateProfile(p) {
      Object.assign(need().mine, p);
      posts = posts.map((x) => (x.user_id === ME ? { ...x, name: p.name, username: p.username } : x));
    },
    async setAvatar(jpeg) {
      need().mine.avatar_path = show(jpeg, 'image/jpeg');
    },
    avatarUrl: (path) => path,

    crew: async () => (me ? structuredClone([me, ...crew.filter((m) => relations[m.profile.id] === 'friends')]) : []),
    feed: async (before) => (before ? [] : view(posts.filter((p) => p.visibility === 'friends' && p.user_id !== ME))),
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
    hasDaily: async () => true,
    hasSocial: async () => true,
    hasDirect: async () => true,
    hasPremium: async () => true,
    hasCreators: async () => true,
    creator: async () => ({ on: creators.on, status: creator, again_at: creator === 'declined' ? hoursAgo(-24 * 30) : null }),
    async askCreator(about, link) {
      creator = 'pending';
      creators.creators.unshift({ status: 'pending', about, link, asked_at: new Date().toISOString(), premium: premium.active, person: need().mine });
    },
    discover: async () => view(posts.filter((p) => creators.on && settings.show_discover && p.visibility === 'public' && p.user_id !== ME && !hidden.includes(p.user_id))),
    sawDiscover() {},
    async hideCreator(id, yes) {
      hidden = yes ? [...hidden, id] : hidden.filter((x) => x !== id);
    },
    hiddenCreators: async () => people.filter((p) => hidden.includes(p.id)),
    premium: async () => ({ ...premium }),
    async savePurchase(store, product) {
      premium = { on: premium.on, active: true, store, product, status: 'active', trial: true, expires_at: hoursAgo(-24 * 7) };
      return 'ok';
    },
    marks: async () => ({
      marcus_lifts: { premium: true, verified: true, look: 'ink' }, deon_w: { premium: true, verified: false, look: 'sand' },
      ...Object.fromEntries(creators.creators.filter((c) => creators.on && c.status === 'approved').map((c) => [c.person.id, { premium: c.premium, verified: false, look: 'plain' as const, creator: true }])),
      ...(premium.active && { [ME]: { creator: creators.on && creator === 'approved', premium: !!settings.show_badge, verified: false, look: settings.look ?? 'plain' } }),
    }),
    note() {},
    feedAds: async () => (stats.ads && !premium.active ? [...ads] : []),
    async reportAd(id) {
      ads = ads.filter((a) => a.id !== id);
    },
    library: async (before) => (before ? [] : clips.map(({ url: _, ...c }) => c).reverse()),
    clips: async () => clips.map(({ url: _, ...c }) => c),
    async saveClip({ media, cover, ...c }) {
      if (clips.some((x) => x.id === c.id)) return;
      clips.push({ ...c, media_path: `${c.id}.ktl`, cover_path: `${c.id}.jpg`, state: 'new', place: null, coverUrl: show(cover, 'image/jpeg'), url: show(media, 'application/octet-stream') });
      const m = need().me;
      if (!m.trained.includes(c.local_date)) m.trained.push(c.local_date);
    },
    async setFocus(id, focus) {
      clips = clips.map((c) => (c.id === id ? { ...c, focus } : c));
    },
    async setLook(id, look) {
      clips = clips.map((c) => (c.id === id ? { ...c, ...look } : c));
    },
    async deleteClip(gone) {
      clips = clips.filter((c) => c.id !== gone.id);
      need().me.trained = [...new Set(clips.map((c) => c.local_date))];
    },
    clipUrl: async (c) => clips.find((x) => x.id === c.id)!.url,
    dailyOn: async (day) => view(posts.filter((p) => p.user_id === ME && p.daily && p.local_date === day))[0] ?? null,
    async postDaily(d) {
      const p = need().mine;
      const old = posts.find((x) => x.user_id === ME && x.daily && x.local_date === d.day);
      if ((old?.media_path ?? null) !== (d.before?.media_path ?? null)) return false;
      const id = uuid();
      const now = { media_path: `${id}.ktl`, cover_path: `${id}.jpg`, mediaUrl: show(d.media, 'application/octet-stream'), coverUrl: show(d.cover, 'image/jpeg'), workout: d.focus, caption: d.caption, duration_s: d.duration_s, visibility: d.visibility, music: d.music, ...d.deal };
      if (old) posts = posts.map((x) => (x === old ? { ...x, ...now } : x));
      else posts.push({ id, user_id: ME, kind: 'timelapse', local_date: d.day, created_at: new Date().toISOString(), username: p.username, name: p.name, avatar_path: p.avatar_path, prop_count: 0, comment_count: 0, propped: false, daily: true, ...now });
      clips = clips.map((c) => ({ ...c, state: d.use.includes(c.id) ? 'posted' : d.skip.includes(c.id) ? 'left_out' : c.state, place: d.use.includes(c.id) ? d.use.indexOf(c.id) + 1 : null }));
      return true;
    },
    settings: async () => ({ ...settings }),
    saveSettings: async (change) => (settings = { ...settings, ...change }),
    async streak() {
      const m = need().me;
      return { current: streakOf(m, today()), longest: longestOf(m), repair: null, repairs_left: 1 };
    },
    async repairStreak() {
      throw new Error('There is no streak to repair right now.');
    },
    async updatePost(id, change) {
      posts = posts.map((p) => (p.id === id ? { ...p, ...change } : p));
    },
    async deletePost(gone) {
      posts = posts.filter((p) => p.id !== gone.id);
      if (gone.daily) clips = clips.filter((c) => c.local_date !== gone.local_date || c.state !== 'posted');
      if (me) me.trained = [...new Set([...posts.filter((p) => p.user_id === ME && !p.daily), ...clips].map((p) => p.local_date))];
    },
    async setProp(id, on) {
      posts = posts.map((p) => (p.id === id && p.propped !== on ? { ...p, propped: on, prop_count: p.prop_count + (on ? 1 : -1) } : p));
    },
    async proppers(id) {
      const p = posts.find((x) => x.id === id);
      const friends = people.filter((x) => x.id !== p?.user_id && !blocked.has(x.id));
      return p ? [...(p.propped ? [need().mine] : []), ...friends.slice(0, p.prop_count - (p.propped ? 1 : 0))] : [];
    },
    comments: async (id) => comments.filter((c) => c.post_id === id),
    async addComment(post_id, body, answers) {
      const parent = comments.find((c) => c.id === answers);
      comments.push({
        id: uuid(), post_id, user_id: ME, body, created_at: new Date().toISOString(), parent_id: parent?.parent_id ?? parent?.id ?? null,
        pinned: false, likes: 0, liked: false, author: need().mine,
      });
    },
    async pinComment(id, on) {
      const post = comments.find((c) => c.id === id)?.post_id;
      comments = comments.map((c) => (c.post_id === post ? { ...c, pinned: on && c.id === id } : c));
    },
    async deleteComment(id) {
      comments = comments.filter((c) => c.id !== id && c.parent_id !== id);
    },
    async likeComment(id, on) {
      comments = comments.map((c) => (c.id === id && c.liked !== on ? { ...c, liked: on, likes: c.likes + (on ? 1 : -1) } : c));
    },
    async hereNow() {},
    async setLive(workout) {
      need().me.live = workout !== null ? { workout, started_at: new Date().toISOString() } : null;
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
    async openDirect(who) {
      const old = chats.find((c) => c.direct && inChat[c.id].includes(who));
      if (old) return old.id;
      const id = uuid();
      chats.push({ id, name: profile(who).name, created_by: ME, direct: true });
      inChat[id] = [ME, who];
      return id;
    },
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
        if (!crew.some((m) => m.profile.id === id)) crew.push(member(p, 'xx-x-x-', [5]));
      } else relations[id] ??= 'requested';
      return relations[id];
    },
    async removeFriend(id) {
      delete relations[id];
      notices = notices.filter((n) => !(n.type === 'request' && n.actor.id === id));
    },
    access: async () => ({ admin: true, paused: false, invites: { limited: false, left: 5, total: 5, more: 3 } }),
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

    admin: {
      home: async () => structuredClone(admin),
      fileUrl: async () => '',
      async handle(r, what) {
        admin.reports = admin.reports.filter((x) => x.id !== r.id);
        if (what === 'pause') admin.paused.push(r.person.username);
      },
      async unpause(who) {
        admin.paused = admin.paused.filter((p) => p !== who);
      },
      async requireInvites(on) {
        admin.invite_required = on;
      },
      async addCampaign(c) {
        admin.campaigns.unshift({ code: c.code.toLowerCase(), label: c.label, max_uses: c.uses, used: 0, active: true });
      },
      async stopCampaign(code) {
        admin.campaigns = admin.campaigns.map((c) => (c.code === code ? { ...c, active: false } : c));
      },
      stats: async () => structuredClone(stats),
      async turn(what, on) {
        if (what === 'discover') creators.on = on;
        else stats[what] = on;
        if (what === 'premium') premium.on = on;
      },
      creators: async () => structuredClone(creators),
      async decideCreator(id, what) {
        creators.creators = creators.creators.flatMap((c) => (c.person.id !== id ? c : what === 'approved' ? { ...c, status: what } : []));
        if (id === ME) creator = what;
      },
      // The demo gives it to you, whoever is typed in.
      async gift(_who, days) {
        premium = days ? { on: premium.on, active: true, store: 'gift', product: 'gift', status: 'active', trial: false, expires_at: hoursAgo(-24 * days) } : { on: premium.on, active: false };
      },
      async verify(who, on) {
        stats.verified = on ? [...new Set([...stats.verified, who])] : stats.verified.filter((v) => v !== who);
      },
      async release(count) {
        const n = Math.min(count, admin.waiting);
        admin.waiting -= n;
        admin.released.push(...Array.from({ length: n }, (_, i) => `person${i + 1}@example.com`));
        return n;
      },
    },
  };
}
