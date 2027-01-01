import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { Fragment, useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { queries, refresh, useChats, useNotices, useUpdated } from '@/lib/data';
import { ago, dayGroup } from '@/lib/dates';
import type { Notice } from '@/lib/types';
import type { IconName } from '@/ui/icons';
import { Avatar, Button, Empty, Failed, Header, Icon, IconButton, Loading, T, Tag } from '@/ui/kit';
import { openPerson } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { color, radius, space } from '@/ui/theme';

const TEXT: Record<Notice['type'], string> = {
  request: 'wants to join your crew',
  accepted: 'is in your crew now',
  prop: 'gave you props',
  comment: 'commented on your workout',
  reply: 'replied to your comment',
  nudge: 'says get to the gym',
  like: 'liked your comment',
};

const BADGE: Record<Notice['type'], IconName> = {
  request: 'plus',
  accepted: 'crew',
  prop: 'props',
  comment: 'comment',
  reply: 'reply',
  nudge: 'nudge',
  like: 'props',
};

export default function Inbox() {
  const focused = useIsFocused();
  const { data, error, isPending, refetch } = useNotices();
  const unread = data?.some((n) => !n.read);
  const chats = useUpdated();
  const unreadChats = (useChats().data ?? []).reduce((n, c) => n + c.unread, 0);

  // Opening the inbox reads it. The dots stay until the next visit.
  useEffect(() => {
    if (focused && unread) api.markNoticesRead().catch(() => {});
    if (!focused && unread) queries.invalidateQueries({ queryKey: ['notices'] });
  }, [focused, unread]);

  const open = (n: Notice) => (n.type === 'nudge' ? router.push('/record') : n.post_id ? router.push({ pathname: '/post/[id]', params: { id: n.post_id } }) : openPerson(n.actor.id));
  const after = () => refresh('notices', 'relations', 'crew', 'posts');

  return (
    <>
      <Header title="Inbox" right={chats && (
        <View>
          <IconButton name="chat" label={unreadChats ? `Messages, ${unreadChats} new` : 'Messages'} onPress={() => router.push('/chats')} />
          {unreadChats > 0 && <View pointerEvents="none" style={s.count}><Tag title={unreadChats > 99 ? '99+' : String(unreadChats)} /></View>}
        </View>
      )} />
      {isPending ? <Loading /> : error && !data ? <Failed error={error} retry={refetch} /> : !data?.length ? (
        <Empty title="Nothing yet" body="Friend requests, props, comments and nudges land here." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
          {data.map((n, i) => (
            <Fragment key={n.id}>
              {dayGroup(n.created_at) !== (i ? dayGroup(data[i - 1].created_at) : '') && <T kind="heading" accessibilityRole="header" style={s.group}>{dayGroup(n.created_at)}</T>}
              <Pressable accessibilityRole="button" onPress={() => open(n)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
                <View>
                  <Avatar id={n.actor.id} person={n.actor} size={48} />
                  <View style={s.badge}><Icon name={BADGE[n.type]} size={12} /></View>
                </View>
                <View style={{ flex: 1 }}>
                  <T><T kind="strong">{n.actor.name}</T> {TEXT[n.type]}</T>
                  {!!n.preview && <T numberOfLines={1}>{n.preview}</T>}
                  <T kind="small" dim>{ago(n.created_at)}</T>
                  {n.type === 'request' && (
                    <View style={{ flexDirection: 'row', gap: space.s, marginTop: space.s }}>
                      <Button small title="Accept" onPress={() => attempt(() => api.addFriend(n.actor.id), `${n.actor.name} is in your crew.`, after)} />
                      <Button small kind="quiet" title="Decline" onPress={() => attempt(() => api.removeFriend(n.actor.id), 'Request declined.', after)} />
                    </View>
                  )}
                </View>
                {!n.read && <Tag title="New" />}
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
  count: { position: 'absolute', right: 0, top: 0 },
  row: { flexDirection: 'row', gap: space.m, alignItems: 'center', paddingHorizontal: space.l, paddingVertical: space.s },
  group: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xs },
  badge: { position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: radius.round, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 46, height: 58, borderRadius: radius.small, backgroundColor: color.accentSoft },
});
