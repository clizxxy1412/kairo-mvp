import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { Fragment, useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { queries, refresh, useNotices } from '@/lib/data';
import { ago, dayGroup } from '@/lib/dates';
import type { Notice } from '@/lib/types';
import type { IconName } from '@/ui/icons';
import { Avatar, Button, Empty, Failed, Header, Icon, Loading, T } from '@/ui/kit';
import { openPerson } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { color, plate } from '@/ui/theme';

const TEXT: Record<Notice['type'], string> = {
  request: 'wants to join your crew',
  accepted: 'is in your crew now',
  prop: 'gave you props',
  comment: 'commented on your workout',
  reply: 'replied to your comment',
  nudge: 'says get to the gym',
};

const BADGE: Record<Notice['type'], { icon: IconName; tint: string }> = {
  request: { icon: 'plus', tint: plate.blue },
  accepted: { icon: 'crew', tint: plate.blue },
  prop: { icon: 'props', tint: '#A87A00' },
  comment: { icon: 'comment', tint: plate.green },
  reply: { icon: 'reply', tint: plate.green },
  nudge: { icon: 'nudge', tint: plate.red },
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
          {data.map((n, i) => (
            <Fragment key={n.id}>
              {dayGroup(n.created_at) !== (i ? dayGroup(data[i - 1].created_at) : '') && <T kind="heading" accessibilityRole="header" style={s.group}>{dayGroup(n.created_at)}</T>}
              <Pressable accessibilityRole="button" onPress={() => open(n)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
                <View>
                  <Avatar person={n.actor} size={48} />
                  <View style={[s.badge, { backgroundColor: BADGE[n.type].tint }]}><Icon name={BADGE[n.type].icon} size={12} /></View>
                </View>
                <View style={{ flex: 1 }}>
                  <T><T kind="strong">{n.actor.name}</T> {TEXT[n.type]}</T>
                  {!!n.preview && <T dim numberOfLines={1}>{n.preview}</T>}
                  <T kind="small" dim>{ago(n.created_at)}</T>
                  {n.type === 'request' && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <Button small title="Accept" onPress={() => attempt(() => api.addFriend(n.actor.id), `${n.actor.name} is in your crew.`, after)} />
                      <Button small kind="quiet" title="Decline" onPress={() => attempt(() => api.removeFriend(n.actor.id), 'Request declined.', after)} />
                    </View>
                  )}
                </View>
                {!n.read && <View style={s.dot} />}
                {!!n.coverUrl && <Image source={{ uri: n.coverUrl }} style={s.thumb} contentFit="cover" />}
              </Pressable>
            </Fragment>
          ))}
        </ScrollView>
      )}
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  group: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  badge: { position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color.black, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 46, height: 58, borderRadius: 8, backgroundColor: color.rubber },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: plate.red },
});
