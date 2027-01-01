import { View } from 'react-native';
import { useMe } from '@/lib/session';
import type { Chat } from '@/lib/types';
import { Avatar } from './kit';
import { color } from './theme';

/** Two of the people in a group, overlapping. */
export function ChatAvatar({ chat, size = 52 }: { chat: Chat; size?: number }) {
  const me = useMe();
  const people = chat.members.filter((m) => m.id !== me.id).slice(0, 2);
  const each = Math.round(size * (people.length > 1 ? 0.68 : 1));
  return (
    <View style={{ width: size, height: size }}>
      {people.map((m, i) => (
        <View key={m.id} style={{ position: 'absolute', left: i * (size - each), top: i * (size - each) }}><Avatar id={chat.direct ? m.id : undefined} person={m} size={each} ring={i ? color.background : undefined} /></View>
      ))}
    </View>
  );
}
