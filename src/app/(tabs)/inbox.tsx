import { router, useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { queries, refresh, useNotices } from '@/lib/data';
import { ago } from '@/lib/dates';
import type { Notice } from '@/lib/types';
import { Avatar, Button, Empty, Failed, Header, Loading, T } from '@/ui/kit';
import { openPerson } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { color, plate } from '@/ui/theme';

const TEXT: Record<Notice['type'], string> = {
  request: 'wants to join your crew',
  accepted: 'is in your crew now',
  prop: 'gave you props',
  comment: 'commented on your workout',
  nudge: 'says get to the gym',
};

export default function Inbox() {
  const focused = useIsFocused();
  const { data, error, isPending, refetch } = useNotices();
  const unread = data?.some((n) => !n.read);

  // Opening the inbox reads it. The dots stay until the next visit.
  useEffect(() => {
    if (focused && unread) api.markNoticesRead().catch(() => {});
    if (!focused && unread) queries.invalidateQueries({ queryKey: ['notices'] });
  }, [focused, unread]);

  const open = (n: Notice) => (n.type === 'nudge' ? router.push('/record') : n.post_id ? router.push({ pathname: '/post/[id]', params: { id: n.post_id } }) : openPerson(n.actor.id));
  const after = () => refresh('notices', 'relations', 'crew', 'posts');

  return (
    <>
      <Header title="Inbox" />
      {isPending ? <Loading /> : error && !data ? <Failed error={error} retry={refetch} /> : !data?.length ? (
        <Empty title="Nothing yet" body="Friend requests, props, comments and nudges land here." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          {data.map((n) => (
            <Pressable key={n.id} accessibilityRole="button" onPress={() => open(n)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
              <Avatar person={n.actor} size={48} />
              <View style={{ flex: 1 }}>
                <T><T kind="strong">{n.actor.name}</T> {TEXT[n.type]}</T>
                <T kind="small" dim>{ago(n.created_at)}</T>
                {n.type === 'request' && (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <Button small title="Accept" onPress={() => attempt(() => api.addFriend(n.actor.id), `${n.actor.name} is in your crew.`, after)} />
                    <Button small kind="quiet" title="Decline" onPress={() => attempt(() => api.removeFriend(n.actor.id), 'Request declined.', after)} />
                  </View>
                )}
              </View>
              {!n.read && <View style={s.dot} />}
            </Pressable>
          ))}
        </ScrollView>
      )}
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.rubber },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: plate.red },
});
