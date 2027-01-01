import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { patchPost, queries, refresh, useHasSocial, useUpdated } from '@/lib/data';
import { ago } from '@/lib/dates';
import { buzz } from '@/lib/haptics';
import { useMe } from '@/lib/session';
import { threads } from '@/lib/threads';
import type { Comment, Post } from '@/lib/types';
import { Avatar, Failed, Icon, IconButton, Loading, Sheet, T, toast } from './kit';
import { Marks } from './Marks';
import { attempt } from './PostMenu';
import { color, font, radius, space, type } from './theme';

export function Comments({ post, open, onClose }: { post: Post; open: boolean; onClose(): void }) {
  const me = useMe();
  const updated = useUpdated();
  const canLike = useHasSocial();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [body, setBody] = useState('');
  const [answering, setAnswering] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['comments', post.id], queryFn: () => api.comments(post.id), enabled: open });
  const list = threads(data ?? []);

  const change = async (work: () => Promise<void>, by: number) => {
    setBusy(true);
    try {
      await work();
      patchPost(post.id, (p) => ({ ...p, comment_count: p.comment_count + by }));
      refresh('comments');
      return true;
    } catch (e) {
      toast(e as Error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const text = body.trim();
    if (text && !busy && (await change(() => api.addComment(post.id, text, answering?.id), 1))) {
      setBody('');
      setAnswering(null);
    }
  };
  // Shows straight away, and goes back if the server says no.
  const like = async (c: Comment) => {
    const flip = (on: boolean) => queries.setQueryData<Comment[]>(['comments', post.id], (old) =>
      old?.map((x) => (x.id === c.id && x.liked !== on ? { ...x, liked: on, likes: x.likes + (on ? 1 : -1) } : x)));
    flip(!c.liked);
    if (!c.liked) buzz();
    try {
      await api.likeComment(c.id, !c.liked);
    } catch (e) {
      flip(c.liked);
      toast(e as Error);
    }
  };
  const answer = (c: Comment) => {
    setAnswering(c);
    input.current?.focus();
  };
  const pin = (c: Comment) => attempt(() => api.pinComment(c.id, !c.pinned), c.pinned ? 'Unpinned.' : 'Pinned to the top.', () => refresh('comments'));
  const report = (c: Comment) => attempt(() => api.report({ comment_id: c.id }, 'Reported comment'), 'Reported. We will take a look.');

  const row = (c: Comment, replies = 0) => (
    <View key={c.id} style={{ flexDirection: 'row', gap: space.m, marginLeft: c.parent_id ? 48 : 0 }}>
      <Avatar id={c.user_id} person={c.author} size={c.parent_id ? 28 : 36} />
      <View style={{ flex: 1 }}>
        {c.pinned && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Icon name="pin" size={13} tint={color.textSecondary} /><T kind="small" dim>Pinned by {post.user_id === me.id ? 'you' : post.name}</T>
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <T kind="small" numberOfLines={1} style={{ flexShrink: 1 }}>{c.author.name}</T><Marks id={c.user_id} size={15} /><T kind="small" dim>{ago(c.created_at)}</T>
        </View>
        <T>{c.body}</T>
        {updated && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l }}>
            {canLike && (
              <Pressable accessibilityRole="button" accessibilityState={{ selected: c.liked }} accessibilityLabel={`${c.liked ? 'Unlike' : 'Like'} ${c.author.name}'s comment, ${c.likes}`}
                onPress={() => like(c)} hitSlop={6} style={{ minHeight: 32, minWidth: 32, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                <Icon name="props" size={18} tint={c.liked ? color.accent : undefined} filled={c.liked} />
                {c.likes > 0 && <T kind="small">{c.likes}</T>}
              </Pressable>
            )}
            <Word title="Reply" label={`Reply to ${c.author.name}`} onPress={() => answer(c)} />
            {post.user_id === me.id && !c.parent_id && <Word title={c.pinned ? 'Unpin' : 'Pin'} label={c.pinned ? 'Unpin comment' : 'Pin comment'} onPress={() => pin(c)} />}
          </View>
        )}
      </View>
      {c.user_id === me.id || post.user_id === me.id ? (
        <IconButton name="trash" label="Delete comment" size={20} tint={color.textSecondary} onPress={() => change(() => api.deleteComment(c.id), -1 - replies)} />
      ) : <IconButton name="flag" label="Report comment" size={20} tint={color.textSecondary} onPress={() => report(c)} />}
    </View>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Comments">
      {isPending ? <Loading /> : error && !data ? <Failed error={error} retry={refetch} /> : (
        <ScrollView keyboardShouldPersistTaps="handled" style={{ minHeight: 260 }} contentContainerStyle={{ padding: space.l, gap: space.l }}>
          {!list.length && <T>Nothing yet. Say something they will remember on the last set.</T>}
          {list.map(({ top, replies }) => [row(top, replies.length), ...replies.map((r) => row(r))])}
        </ScrollView>
      )}
      {answering && (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, paddingRight: space.xs }}>
          <T kind="small" numberOfLines={1} style={{ flex: 1 }}>Replying to {answering.author.name}: {answering.body}</T>
          <IconButton name="close" label="Stop replying" size={18} tint={color.textSecondary} onPress={() => setAnswering(null)} />
        </View>
      )}
      <Composer ref={input} label={answering ? 'Add a reply' : 'Add a comment'} value={body} onChange={setBody} onSend={send} maxLength={500} />
    </Sheet>
  );
}

const Word = ({ title, label, onPress }: { title: string; label: string; onPress(): void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={{ minHeight: 28, justifyContent: 'center' }}>
    <T kind="small" style={{ fontFamily: font.semibold }}>{title}</T>
  </Pressable>
);

/** The text box and send button at the bottom of comments and chats. */
export function Composer({ ref, label, value, onChange, onSend, maxLength }: {
  ref?: Ref<ComponentRef<typeof TextInput>>; label: string; value: string; onChange(v: string): void; onSend(): void; maxLength: number;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingLeft: space.l, paddingRight: space.xs, paddingTop: space.s }}>
      <TextInput
        ref={ref} accessibilityLabel={label} placeholder={label} placeholderTextColor={color.textSecondary} value={value} onChangeText={onChange} maxLength={maxLength}
        onSubmitEditing={onSend} submitBehavior="submit" returnKeyType="send"
        style={{ flex: 1, minWidth: 0, minHeight: 48, borderRadius: radius.round, borderWidth: 1, borderColor: color.border, paddingHorizontal: space.l, backgroundColor: color.surface, color: color.textPrimary, ...type.body, outlineWidth: 0 }}
      />
      <IconButton name="send" label="Send" tint={value.trim() ? color.textPrimary : color.textSecondary} onPress={onSend} />
    </View>
  );
}
