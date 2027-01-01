import type { Day } from './dates';

export type Profile = { id: string; username: string; name: string; bio: string; avatar_path: string | null };

export type Member = {
  profile: Profile;
  /** Every day with a post. */
  trained: Day[];
  live: { workout: string; started_at: string } | null;
  nudged: boolean;
  /** Counted by the server in that person's time zone. Missing until the database is updated. */
  streak?: { current: number; longest: number };
  /** The app is open on their phone right now, and they let friends see that. */
  online?: boolean;
};

export type Post = {
  id: string;
  user_id: string;
  kind: 'timelapse' | 'photo';
  media_path: string;
  cover_path: string;
  /** The answer to "What's your focus?", which may be empty. */
  workout: string;
  caption: string;
  duration_s: number;
  visibility: 'friends' | 'private';
  local_date: Day;
  created_at: string;
  username: string;
  name: string;
  avatar_path: string | null;
  prop_count: number;
  comment_count: number;
  propped: boolean;
  /** A whole day in one video. There is never more than one per day. */
  daily?: boolean;
  music?: Music | null;
  /** Hidden from friends until an admin has looked at reports about it. */
  held?: boolean;
  /** Short-lived links to the files above. */
  mediaUrl: string;
  coverUrl: string;
};

/** start is in seconds, volume from 0 to 1. */
export type Music = { track: string; start: number; volume: number };

export type NewClip = {
  /** Made on the phone, so sending a clip twice stores it once. */
  id: string;
  kind: Post['kind'];
  media: Uint8Array;
  cover: Uint8Array;
  focus: string;
  duration_s: number;
  /** Text shown over this clip, and how far down it sits, from 0 to 1. */
  overlay?: string;
  overlay_y?: number;
  /** Seconds a photo stays on screen. Empty is the usual second and a half. */
  hold_s?: number | null;
  /** The day filming started, on the phone's own calendar. */
  local_date: Day;
  recorded_at: string;
};

/** What can be changed about a clip after filming it. */
export type ClipLook = Required<Pick<NewClip, 'overlay' | 'overlay_y' | 'hold_s'>>;

export type Clip = Omit<NewClip, 'media' | 'cover'> & {
  media_path: string;
  cover_path: string;
  state: 'new' | 'posted' | 'left_out';
  /** Where it is in the daily video, once it is in one. */
  place: number | null;
  /** Empty for clips from days that are over and done with. */
  coverUrl: string;
  /** Still on this phone, not uploaded yet. */
  waiting?: boolean;
};

export type DailyDraft = {
  day: Day;
  media: Uint8Array;
  cover: Uint8Array;
  use: string[];
  skip: string[];
  caption: string;
  focus: string;
  duration_s: number;
  visibility: Post['visibility'];
  music: Music | null;
  /** The day's post as this phone last saw it. */
  before: Post | null;
};

export type Settings = { time_zone: string; auto_post_from: Day | null; auto_audience: Post['visibility']; show_online: boolean };

export type Streak = {
  current: number;
  longest: number;
  /** The missed day a repair would fill, and how long the streak would be then. */
  repair: { day: Day; days: number } | null;
  repairs_left: number;
};

export type Draft = {
  kind: Post['kind'];
  media: Uint8Array;
  cover: Uint8Array;
  workout: string;
  caption: string;
  duration_s: number;
  visibility: Post['visibility'];
  local_date: Day;
};

export type Comment = {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  /** The comment this one answers. Threads are one level deep. */
  parent_id: string | null;
  pinned: boolean;
  likes: number;
  liked: boolean;
  author: Profile;
};

export type Chat = {
  id: string;
  /** Between two friends. It goes by the other person's name. */
  direct?: boolean;
  name: string;
  created_by: string | null;
  members: Profile[];
  last: { user_id: string; body: string; shared: boolean; created_at: string } | null;
  unread: number;
};

export type Message = {
  id: string;
  chat_id: string;
  user_id: string;
  body: string;
  /** A post was attached. It is null when it was deleted or you cannot see it. */
  shared: boolean;
  post: Post | null;
  created_at: string;
  author: Profile;
};

export type Notice = {
  id: number;
  type: 'request' | 'accepted' | 'prop' | 'comment' | 'reply' | 'nudge' | 'like';
  post_id: string | null;
  /** The start of the comment, and a picture of the workout, when there is one. */
  preview: string | null;
  coverUrl: string | null;
  read: boolean;
  created_at: string;
  actor: Profile;
};

/** 'unknown' when the database cannot say yet; saving still refuses a name that is taken. */
export type UsernameStatus = 'free' | 'taken' | 'reserved' | 'invalid' | 'unknown';
/** Whether an invite code would let someone in. 'wait' means too many wrong tries. */
export type InviteState = 'ok' | 'unknown' | 'used_up' | 'ended' | 'wait';
export type InviteCheck = { state: InviteState; from: string | null };

export type Access = {
  admin: boolean;
  paused: boolean;
  /** limited is false while anyone can sign up; then invites cost nothing. */
  invites: { limited: boolean; left: number; total: number; more: number };
};

export type Report = {
  id: number;
  kind: 'post' | 'comment' | 'message' | 'person';
  reason: string;
  created_at: string;
  reporter: string;
  person: Profile;
  words: string;
  held: boolean;
  cover: string | null;
  files: string[];
};

export type AdminHome = {
  invite_required: boolean;
  members: number;
  waiting: number;
  /** Let in from the waitlist but not signed up yet. */
  released: string[];
  paused: string[];
  campaigns: { code: string; label: string; max_uses: number; used: number; active: boolean }[];
  reports: Report[];
};

export type Relation = 'none' | 'requested' | 'incoming' | 'friends';
export type ReportTarget = { post_id: string } | { comment_id: string } | { user_id: string } | { message_id: string };

export type Api = {
  demo: boolean;
  /** Calls back with the user id now and on every sign in or out. */
  onSession(cb: (userId: string | null) => void): () => void;
  signUp(email: string, password: string, invite?: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  changePassword(password: string): Promise<void>;
  deleteAccount(): Promise<void>;

  /** Whether new accounts need an invite. Works before signing in, like the next two. */
  inviteOnly(): Promise<boolean>;
  checkInvite(code: string): Promise<InviteCheck>;
  joinWaitlist(email: string): Promise<'ok' | 'invalid' | 'wait'>;
  /** Spends an invite on an account that has none yet. */
  useInvite(code: string): Promise<InviteState>;

  userId(): string | null;
  /** Whether the database has replies, pins and chats yet. */
  updated(): Promise<boolean>;

  me(): Promise<{ profile: Profile | null }>;
  usernameStatus(name: string): Promise<UsernameStatus>;
  createProfile(p: { username: string; name: string }): Promise<void>;
  updateProfile(p: { username: string; name: string; bio: string }): Promise<void>;
  setAvatar(jpeg: Uint8Array): Promise<void>;
  avatarUrl(path: string | null): string | null;

  crew(): Promise<Member[]>;
  /** What friends posted, newest first. Never your own. */
  feed(before?: string): Promise<Post[]>;
  /** What you and your friends posted on one day. */
  postsOn(day: Day): Promise<Post[]>;
  postsBy(userId: string): Promise<Post[]>;
  post(id: string): Promise<Post | null>;
  createPost(d: Draft): Promise<void>;

  /** Whether the database has clips, daily videos and streaks yet. */
  hasDaily(): Promise<boolean>;
  /** Whether it has comment likes, online status and invites yet. */
  hasSocial(): Promise<boolean>;
  /** Whether it has direct messages and text on clips yet. */
  hasDirect(): Promise<boolean>;
  /** Your own clips from the last 30 days. */
  clips(): Promise<Clip[]>;
  /** Safe to call again for a clip that may already be there. */
  saveClip(c: NewClip): Promise<void>;
  setFocus(clipId: string, focus: string): Promise<void>;
  setLook(clipId: string, look: ClipLook): Promise<void>;
  deleteClip(c: Clip): Promise<void>;
  clipUrl(c: Clip): Promise<string>;
  dailyOn(day: Day): Promise<Post | null>;
  /** False when the day changed since "before", so nothing was posted. */
  postDaily(d: DailyDraft): Promise<boolean>;
  settings(): Promise<Settings>;
  saveSettings(change: Partial<Settings>): Promise<Settings>;
  streak(): Promise<Streak>;
  repairStreak(): Promise<Streak>;

  updatePost(id: string, change: { caption?: string; visibility?: Post['visibility'] }): Promise<void>;
  deletePost(p: Post): Promise<void>;
  setProp(postId: string, on: boolean): Promise<void>;
  /** Who gave props, newest first. Leaves out anyone blocked, either way round. */
  proppers(postId: string): Promise<Profile[]>;
  comments(postId: string): Promise<Comment[]>;
  addComment(postId: string, body: string, answers?: string): Promise<void>;
  pinComment(id: string, on: boolean): Promise<void>;
  deleteComment(id: string): Promise<void>;
  likeComment(id: string, on: boolean): Promise<void>;
  /** Tells friends you are filming. null stops. */
  setLive(focus: string | null): Promise<void>;
  /** Keeps you shown as online for the next two minutes, unless you turned that off. */
  hereNow(): Promise<void>;

  chats(): Promise<Chat[]>;
  /** The chat with one friend, made if there is none yet. */
  openDirect(personId: string): Promise<string>;
  createChat(name: string, people: string[]): Promise<string>;
  addToChat(chatId: string, people: string[]): Promise<void>;
  removeFromChat(chatId: string, userId: string): Promise<void>;
  /** The latest messages, newest first. */
  messages(chatId: string, limit: number): Promise<Message[]>;
  sendMessage(chatId: string, body: string, postId?: string): Promise<void>;
  deleteMessage(id: string): Promise<void>;
  readChat(chatId: string): Promise<void>;

  search(q: string): Promise<Profile[]>;
  person(id: string): Promise<Profile | null>;
  relations(): Promise<Record<string, Relation>>;
  addFriend(id: string): Promise<Relation>;
  removeFriend(id: string): Promise<void>;
  access(): Promise<Access>;
  inviteCode(): Promise<string>;
  acceptInvite(code: string): Promise<string>;
  nudge(id: string): Promise<void>;
  notices(): Promise<Notice[]>;
  markNoticesRead(): Promise<void>;
  block(id: string): Promise<void>;
  unblock(id: string): Promise<void>;
  blocked(): Promise<Profile[]>;
  report(target: ReportTarget, reason: string): Promise<void>;

  /** Refused by the server for everyone who is not an admin. */
  admin: {
    home(): Promise<AdminHome>;
    fileUrl(path: string): Promise<string>;
    handle(r: Report, what: 'keep' | 'remove' | 'pause'): Promise<void>;
    unpause(username: string): Promise<void>;
    requireInvites(on: boolean): Promise<void>;
    addCampaign(c: { code: string; label: string; uses: number; days: number }): Promise<void>;
    stopCampaign(code: string): Promise<void>;
    /** Lets in the people who waited longest, and says how many. */
    release(count: number): Promise<number>;
  };
};

export const PAGE = 10;
