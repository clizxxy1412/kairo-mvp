import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { patchPost, refresh } from '@/lib/data';
import { ago } from '@/lib/dates';
import { useMe } from '@/lib/session';
import type { Comment, Post } from '@/lib/types';
import { Avatar, IconButton, Loading, Sheet, T, toast } from './kit';
import { color, font } from './theme';

export function Comments({ post, open, onClose }: { post: Post; open: boolean; onClose(): void }) {
  const me = useMe();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, isPending } = useQuery({ queryKey: ['comments', post.id], queryFn: () => api.comments(post.id), enabled: open });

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
    if (text && !busy && (await change(() => api.addComment(post.id, text), 1))) setBody('');
  };
  const report = async (c: Comment) => {
    try {
      await api.report({ comment_id: c.id }, 'Reported comment');
      toast('Reported. We will take a look.');
    } catch (e) {
      toast(e as Error);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Comments">
      {isPending ? <Loading /> : (
        <ScrollView style={{ minHeight: 260 }} contentContainerStyle={{ padding: 16, gap: 18 }}>
          {!data?.length && <T dim>Nothing yet. Say something they will remember on the last set.</T>}
          {data?.map((c) => (
            <View key={c.id} style={{ flexDirection: 'row', gap: 12 }}>
              <Avatar person={c.author} size={36} />
              <View style={{ flex: 1 }}>
                <T kind="small" dim>{c.author.name}  {ago(c.created_at)}</T>
                <T>{c.body}</T>
              </View>
              {c.user_id === me.id || post.user_id === me.id ? (
                <IconButton name="trash" label="Delete comment" size={20} tint={color.steel} onPress={() => change(() => api.deleteComment(c.id), -1)} />
              ) : <IconButton name="flag" label="Report comment" size={20} tint={color.steel} onPress={() => report(c)} />}
            </View>
          ))}
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 16, paddingRight: 6, paddingTop: 10 }}>
        <TextInput
          accessibilityLabel="Add a comment" placeholder="Add a comment" placeholderTextColor={color.steel} value={body} onChangeText={setBody} maxLength={500}
          onSubmitEditing={send} submitBehavior="submit" returnKeyType="send"
          style={{ flex: 1, minHeight: 46, borderRadius: 6, paddingHorizontal: 14, backgroundColor: color.knurl, color: color.chalk, fontFamily: font.text, fontSize: 17, outlineWidth: 0 }}
        />
        <IconButton name="send" label="Send" tint={body.trim() ? color.chalk : color.steel} onPress={send} />
      </View>
    </Sheet>
  );
}
