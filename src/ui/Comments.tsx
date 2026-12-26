import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { patchPost, refresh, useUpdated } from '@/lib/data';
import { ago } from '@/lib/dates';
import { useMe } from '@/lib/session';
import { threads } from '@/lib/threads';
import type { Comment, Post } from '@/lib/types';
import { Avatar, Icon, IconButton, Loading, Sheet, T, toast } from './kit';
import { attempt } from './PostMenu';
import { color, font } from './theme';

export function Comments({ post, open, onClose }: { post: Post; open: boolean; onClose(): void }) {
  const me = useMe();
  const updated = useUpdated();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [body, setBody] = useState('');
  const [answering, setAnswering] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, isPending } = useQuery({ queryKey: ['comments', post.id], queryFn: () => api.comments(post.id), enabled: open });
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
  const answer = (c: Comment) => {
    setAnswering(c);
    input.current?.focus();
  };
  const pin = (c: Comment) => attempt(() => api.pinComment(c.id, !c.pinned), c.pinned ? 'Unpinned.' : 'Pinned to the top.', () => refresh('comments'));
  const report = (c: Comment) => attempt(() => api.report({ comment_id: c.id }, 'Reported comment'), 'Reported. We will take a look.');

  const row = (c: Comment, replies = 0) => (
    <View key={c.id} style={{ flexDirection: 'row', gap: 12, marginLeft: c.parent_id ? 48 : 0 }}>
      <Avatar person={c.author} size={c.parent_id ? 28 : 36} />
      <View style={{ flex: 1 }}>
        {c.pinned && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="pin" size={13} tint={color.steel} /><T kind="small" dim>Pinned by {post.user_id === me.id ? 'you' : post.name}</T>
          </View>
        )}
        <T kind="small" dim>{c.author.name}  {ago(c.created_at)}</T>
        <T>{c.body}</T>
        {updated && (
          <View style={{ flexDirection: 'row', gap: 18 }}>
            <Word title="Reply" label={`Reply to ${c.author.name}`} onPress={() => answer(c)} />
            {post.user_id === me.id && !c.parent_id && <Word title={c.pinned ? 'Unpin' : 'Pin'} label={c.pinned ? 'Unpin comment' : 'Pin comment'} onPress={() => pin(c)} />}
          </View>
        )}
      </View>
      {c.user_id === me.id || post.user_id === me.id ? (
        <IconButton name="trash" label="Delete comment" size={20} tint={color.steel} onPress={() => change(() => api.deleteComment(c.id), -1 - replies)} />
      ) : <IconButton name="flag" label="Report comment" size={20} tint={color.steel} onPress={() => report(c)} />}
    </View>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Comments">
      {isPending ? <Loading /> : (
        <ScrollView keyboardShouldPersistTaps="handled" style={{ minHeight: 260 }} contentContainerStyle={{ padding: 16, gap: 16 }}>
          {!list.length && <T dim>Nothing yet. Say something they will remember on the last set.</T>}
          {list.map(({ top, replies }) => [row(top, replies.length), ...replies.map((r) => row(r))])}
        </ScrollView>
      )}
      {answering && (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6 }}>
          <T kind="small" dim numberOfLines={1} style={{ flex: 1 }}>Replying to {answering.author.name}: {answering.body}</T>
          <IconButton name="close" label="Stop replying" size={18} tint={color.steel} onPress={() => setAnswering(null)} />
        </View>
      )}
      <Composer ref={input} label={answering ? 'Add a reply' : 'Add a comment'} value={body} onChange={setBody} onSend={send} maxLength={500} />
    </Sheet>
  );
}

const Word = ({ title, label, onPress }: { title: string; label: string; onPress(): void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={{ minHeight: 28, justifyContent: 'center' }}>
    <T kind="small" dim style={{ fontFamily: font.strong }}>{title}</T>
  </Pressable>
);

/** The text box and send button at the bottom of comments and chats. */
export function Composer({ ref, label, value, onChange, onSend, maxLength }: {
  ref?: Ref<ComponentRef<typeof TextInput>>; label: string; value: string; onChange(v: string): void; onSend(): void; maxLength: number;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 16, paddingRight: 6, paddingTop: 10 }}>
      <TextInput
        ref={ref} accessibilityLabel={label} placeholder={label} placeholderTextColor={color.steel} value={value} onChangeText={onChange} maxLength={maxLength}
        onSubmitEditing={onSend} submitBehavior="submit" returnKeyType="send"
        style={{ flex: 1, minWidth: 0, minHeight: 46, borderRadius: 23, paddingHorizontal: 16, backgroundColor: color.knurl, color: color.chalk, fontFamily: font.text, fontSize: 17, outlineWidth: 0 }}
      />
      <IconButton name="send" label="Send" tint={value.trim() ? color.chalk : color.steel} onPress={onSend} />
    </View>
  );
}
