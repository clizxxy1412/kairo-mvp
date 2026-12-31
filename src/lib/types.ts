import type { Day } from './dates';

export type Profile = { id: string; username: string; name: string; bio: string; avatar_path: string | null };

export type Member = {
  profile: Profile;
  /** Every day with a post. */
  trained: Day[];
  live: { workout: string; started_at: string } | null;
  nudged: boolean;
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
  /** Short-lived links to the files above. */
  mediaUrl: string;
  coverUrl: string;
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
  author: Profile;
};

export type Chat = {
  id: string;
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
  type: 'request' | 'accepted' | 'prop' | 'comment' | 'reply' | 'nudge';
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
export type Relation = 'none' | 'requested' | 'incoming' | 'friends';
export type ReportTarget = { post_id: string } | { comment_id: string } | { user_id: string } | { message_id: string };

export type Api = {
  demo: boolean;
  /** Calls back with the user id now and on every sign in or out. */
  onSession(cb: (userId: string | null) => void): () => void;
  signUp(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  changePassword(password: string): Promise<void>;
  deleteAccount(): Promise<void>;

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
  updatePost(id: string, change: { caption?: string; visibility?: Post['visibility'] }): Promise<void>;
  deletePost(p: Post): Promise<void>;
  setProp(postId: string, on: boolean): Promise<void>;
  comments(postId: string): Promise<Comment[]>;
  addComment(postId: string, body: string, answers?: string): Promise<void>;
  pinComment(id: string, on: boolean): Promise<void>;
  deleteComment(id: string): Promise<void>;
  /** Tells friends you are filming. null stops. */
  setLive(focus: string | null): Promise<void>;

  chats(): Promise<Chat[]>;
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
  inviteCode(): Promise<string>;
  acceptInvite(code: string): Promise<string>;
  nudge(id: string): Promise<void>;
  notices(): Promise<Notice[]>;
  markNoticesRead(): Promise<void>;
  block(id: string): Promise<void>;
  unblock(id: string): Promise<void>;
  blocked(): Promise<Profile[]>;
  report(target: ReportTarget, reason: string): Promise<void>;
};

export const PAGE = 10;
