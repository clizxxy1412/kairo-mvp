import { QueryClient, useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import { api } from './api';
import { toBase64 } from './bytes';
import { today } from './dates';
import { waiting, type Waiting } from './outbox';
import { unpack, type Frame } from './pack';
import { longestOf, streakOf, weekOf } from './stats';
import { LIBRARY_PAGE, PAGE, type Clip, type Mark, type Member, type Post } from './types';

export const queries = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, retry: 1, refetchOnWindowFocus: true } },
});

export const useCrew = () => useQuery({ queryKey: ['crew'], queryFn: api.crew, refetchInterval: 60_000 });
export const useMember = (id: string | undefined) => useCrew().data?.find((m) => m.profile.id === id);
export const useRelations = () => useQuery({ queryKey: ['relations'], queryFn: api.relations });
export const useNotices = () => useQuery({ queryKey: ['notices'], queryFn: api.notices, refetchInterval: 60_000 });
/** False until the database has been updated for replies, pins and chats. */
export const useUpdated = () => useQuery({ queryKey: ['updated'], queryFn: api.updated, staleTime: 300_000 }).data ?? false;
export const useChats = () => useQuery({ queryKey: ['chats'], queryFn: api.chats, refetchInterval: 30_000 });
export const usePostsToday = () => useQuery({ queryKey: ['posts', 'today', today()], queryFn: () => api.postsOn(today()) });
export const usePostsBy = (id: string, on = true) => useQuery({ queryKey: ['posts', 'by', id], queryFn: () => api.postsBy(id), enabled: on });

export const useFeed = (on = true) =>
  useInfiniteQuery({
    enabled: on,
    queryKey: ['posts', 'feed'],
    queryFn: ({ pageParam }) => api.feed(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => (page.length === PAGE ? page[page.length - 1].created_at : undefined),
  });

/** Downloads and opens a clip once; it stays in memory while it is near the screen. */
export const useClip = (post: Post, near: boolean) =>
  useQuery({
    queryKey: ['clip', post.media_path],
    enabled: near && post.kind === 'timelapse' && !!post.mediaUrl,
    staleTime: Infinity,
    gcTime: 60_000,
    queryFn: async () => {
      const r = await fetch(post.mediaUrl);
      if (!r.ok) throw new Error('This clip did not load');
      return unpack(await r.arrayBuffer());
    },
  });

export const useHasDaily = () => useQuery({ queryKey: ['hasDaily'], queryFn: api.hasDaily, staleTime: 300_000 }).data ?? false;
export const useHasSocial = () => useQuery({ queryKey: ['hasSocial'], queryFn: api.hasSocial, staleTime: 300_000 }).data ?? false;
export const useHasDirect = () => useQuery({ queryKey: ['hasDirect'], queryFn: api.hasDirect, staleTime: 300_000 }).data ?? false;
export const useHasPremium = () => useQuery({ queryKey: ['hasPremium'], queryFn: api.hasPremium, staleTime: 300_000 }).data ?? false;
export const useHasCreators = () => useQuery({ queryKey: ['hasCreators'], queryFn: api.hasCreators, staleTime: 300_000 }).data ?? false;
export const useCreator = () => useQuery({ queryKey: ['creator'], queryFn: api.creator, staleTime: 60_000 }).data;
/** Whether Discover is open, and this person did not turn it off. */
export const useDiscoverShown = () => {
  const on = useCreator()?.on;
  const settings = useSettings();
  return !!on && !!settings && settings.show_discover !== false;
};
/** Keeps its order while it is open, so posts do not move under a finger. */
export const useDiscover = (on = true) =>
  useQuery({ queryKey: ['posts', 'discover'], queryFn: api.discover, enabled: on, staleTime: 600_000, refetchOnWindowFocus: false });
/** Comments on a public post stay between a creator and their friends. Who gave it props does too. */
export const useKnows = (post: Post) => !!useMember(post.user_id) || post.visibility !== 'public';
export const usePremium = () => useQuery({ queryKey: ['premium'], queryFn: api.premium, refetchInterval: 300_000 }).data;
/** Whether anything about Premium should show: it is for sale, or this person already has it. */
export const usePremiumShown = () => {
  const p = usePremium();
  return !!p && (p.on || p.active);
};
const useMarks = (person?: string) =>
  useQuery({ queryKey: ['marks', person ?? ''], queryFn: () => api.marks(person), staleTime: 60_000, enabled: person !== '' }).data;
/** The marks next to someone's name. Say `open` on the page of a person who may not be a friend. */
export const useMark = (id: string, open?: boolean): Mark | undefined => {
  const friends = useMarks();
  const person = useMarks(open ? id : '');
  return person?.[id] ?? friends?.[id];
};
export const useAds = () => useQuery({ queryKey: ['ads'], queryFn: api.feedAds, staleTime: 600_000 }).data;
export const useLibrary = () =>
  useInfiniteQuery({
    queryKey: ['clips', 'library'],
    queryFn: ({ pageParam }) => api.library(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => (page.length === LIBRARY_PAGE ? page[page.length - 1].recorded_at : undefined),
  });
export const useAccess = () => useQuery({ queryKey: ['access'], queryFn: api.access }).data;
/** Whether a friend has the app open. Never true for anyone who is not a friend, or for yourself. */
export const useOnline = (id: string | undefined) => !!useMember(id)?.online && id !== api.userId();
export const useStreak = () => useQuery({ queryKey: ['streak'], queryFn: api.streak, enabled: useHasDaily(), refetchInterval: 60_000 }).data;
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: api.settings, enabled: useHasDaily() }).data;

const covers = new WeakMap<Uint8Array, string>();
const coverOf = (w: Waiting) => {
  if (!covers.has(w.cover)) covers.set(w.cover, `data:image/jpeg;base64,${toBase64(w.cover)}`);
  return covers.get(w.cover)!;
};
const uploaded = async () => ((await api.hasDaily()) ? api.clips() : []);
const merge = (saved: Clip[], waits: Waiting[]): Clip[] => [
  ...saved,
  ...waits
    .filter((w) => w.user_id === api.userId() && !saved.some((c) => c.id === w.id))
    .map((w): Clip => ({
      id: w.id, kind: w.kind, focus: w.focus, duration_s: w.duration_s, local_date: w.local_date, recorded_at: w.recorded_at,
      media_path: '', cover_path: '', overlay: w.overlay, overlay_y: w.overlay_y, hold_s: w.hold_s, state: 'new', place: null, coverUrl: coverOf(w), waiting: true,
    })),
];
/** Your clips: the ones on the server and the ones still on this phone. */
export function useClips() {
  const saved = useQuery({ queryKey: ['clips'], queryFn: uploaded, refetchInterval: 60_000 });
  const waits = useQuery({ queryKey: ['waiting'], queryFn: waiting, staleTime: Infinity }).data;
  return { ...saved, data: saved.data || waits?.length ? merge(saved.data ?? [], waits ?? []) : undefined };
}
export const clipsNow = async () => merge(await queries.fetchQuery({ queryKey: ['clips'], queryFn: uploaded, staleTime: 0 }), await waiting());

/** The pictures in a clip, from this phone if it has not been uploaded. */
export async function clipFrames(c: Clip): Promise<Frame[]> {
  const open = (bytes: ArrayBuffer): Frame[] => (c.kind === 'photo' ? [{ t: 0, jpeg: new Uint8Array(bytes) }] : unpack(bytes));
  const here = (await waiting()).find((w) => w.id === c.id);
  if (here) return open(here.media.slice().buffer as ArrayBuffer);
  return queries.fetchQuery({
    queryKey: ['clipFrames', c.id], staleTime: Infinity, gcTime: 300_000,
    queryFn: async () => {
      const r = await fetch(await api.clipUrl(c));
      if (!r.ok) throw new Error('A clip did not load. Check your connection and try again.');
      return open(await r.arrayBuffer());
    },
  });
}

/** Changes one post everywhere it is cached: feed, profile grids and its own page. */
export function patchPost(id: string, change: (p: Post) => Post | null) {
  const list = (posts: Post[]) => posts.flatMap((p) => (p.id === id ? (change(p) ?? []) : p));
  queries.setQueriesData<Post[] | InfiniteData<Post[]> | Post | null>({ queryKey: ['posts'] }, (old) => {
    if (!old) return old;
    if (Array.isArray(old)) return list(old);
    if ('pages' in old) return { ...old, pages: old.pages.map(list) };
    return old.id === id ? change(old) : old;
  });
}

/** Gives or takes back props, showing it straight away. */
export async function setProp(post: Post, on: boolean) {
  if (post.propped === on) return;
  const flip = (to: boolean) => patchPost(post.id, (p) => ({ ...p, propped: to, prop_count: p.prop_count + (to ? 1 : -1) }));
  flip(on);
  try {
    await api.setProp(post.id, on);
  } catch (e) {
    flip(!on);
    throw e;
  }
}

export const refresh = (...keys: string[]) => keys.forEach((k) => queries.invalidateQueries({ queryKey: [k] }));

export function summary(m: Member) {
  const day = today();
  return { week: weekOf(m, day), streak: m.streak?.current ?? streakOf(m, day), longest: m.streak?.longest ?? longestOf(m) };
}
