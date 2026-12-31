import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { summary, useMember, usePostsBy } from '@/lib/data';
import { today } from '@/lib/dates';
import { useMe } from '@/lib/session';
import { Button, Icon, T } from './kit';
import { titleOf } from './PostSheets';
import { card, color, radius, space } from './theme';

const SHOWN = 3;

/** Your day so far, your streak, and the way to start filming. */
export function TodayCard() {
  const me = useMe();
  const member = useMember(me.id);
  const posts = (usePostsBy(me.id).data ?? []).filter((p) => p.local_date === today());
  const streak = member ? summary(member).streak : 0;
  return (
    <View style={[card, s.card]}>
      <View style={{ flex: 1 }}>
        <T kind="heading" accessibilityRole="header">Today</T>
        <T kind="small">{streak ? `${streak} day streak` : 'Start a streak'}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: space.xs }}>
        {posts.slice(0, SHOWN).map((p, i) => (
          <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Your ${titleOf(p)} from today`} onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })} style={s.thumb}>
            <Image source={{ uri: p.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            {i === SHOWN - 1 && posts.length > SHOWN && <View style={s.more}><T kind="tiny" tint={color.onMedia}>+{posts.length - SHOWN}</T></View>}
            {p.visibility === 'private' && !(i === SHOWN - 1 && posts.length > SHOWN) && <View style={s.more}><Icon name="lock" size={14} tint={color.onMedia} /></View>}
          </Pressable>
        ))}
      </View>
      <Button small title="Record" icon="camera" onPress={() => router.push('/record')} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space.l, padding: space.m, paddingLeft: space.l, flexDirection: 'row', alignItems: 'center', gap: space.m },
  thumb: { width: 30, height: 44, borderRadius: radius.small, overflow: 'hidden', backgroundColor: color.accentSoft },
  more: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: color.scrim },
});
