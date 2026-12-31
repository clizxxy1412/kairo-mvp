import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useChats, useCrew } from '@/lib/data';
import { useMe } from '@/lib/session';
import { ChatAvatar } from './ChatAvatar';
import { Avatar, Icon, Pop, T, Tag } from './kit';
import { invite } from './invite';
import { openPerson } from './nav';
import { color, radius, space } from './theme';

const SIZE = 60;

/** Friends and groups, side by side. Whoever is filming comes first, then groups with something new. */
export function PeopleRow() {
  const me = useMe();
  const friends = (useCrew().data ?? []).filter((m) => m.profile.id !== me.id);
  const chats = useChats().data ?? [];
  const items = [
    ...friends.map((m) => ({
      id: m.profile.id, name: m.profile.name.split(' ')[0], first: m.live ? 2 : 0, tag: m.live ? 'Filming' : '', label: `${m.profile.name}${m.live ? ', filming now' : m.online ? ', online' : ''}`,
      picture: <Avatar id={m.live ? undefined : m.profile.id} person={m.profile} size={SIZE} ring={m.live ? color.accent : undefined} />, open: () => openPerson(m.profile.id),
    })),
    ...chats.map((c) => ({
      id: c.id, name: c.name, first: c.unread ? 1 : 0, tag: c.unread ? `${c.unread > 9 ? '9+' : c.unread} new` : '', label: `${c.name}, group chat${c.unread ? `, ${c.unread} new` : ''}`,
      picture: <ChatAvatar chat={c} size={SIZE} />, open: () => router.push({ pathname: '/chat/[id]', params: { id: c.id } }),
    })),
  ].sort((a, b) => b.first - a.first);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.l, gap: space.m }}>
      {items.map((x) => (
        <Pop key={x.id} accessibilityRole="link" accessibilityLabel={x.label} onPress={x.open} style={s.item}>
          {x.picture}
          {!!x.tag && <View style={s.tag}><Tag title={x.tag} /></View>}
          <T kind="tiny" numberOfLines={1} style={s.name}>{x.name}</T>
        </Pop>
      ))}
      <Pop accessibilityRole="button" accessibilityLabel="Invite friends" onPress={invite} style={s.item}>
        <View style={s.invite}><Icon name="plus" /></View>
        <T kind="tiny" numberOfLines={1} style={s.name}>Invite</T>
      </Pop>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  item: { width: 68, alignItems: 'center', gap: space.s },
  name: { maxWidth: 68, textAlign: 'center' },
  tag: { position: 'absolute', top: SIZE - 14 },
  invite: { width: SIZE, height: SIZE, borderRadius: radius.round, borderWidth: 1, borderStyle: 'dashed', borderColor: color.textSecondary, alignItems: 'center', justifyContent: 'center' },
});
