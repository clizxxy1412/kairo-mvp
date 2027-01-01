import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { clipsOn, openDays } from '@/lib/daily';
import { summary, useClips, useMember, useStreak } from '@/lib/data';
import { addDays, DAY_NAMES, type Day, today, weekday } from '@/lib/dates';
import { useMe } from '@/lib/session';
import type { Clip } from '@/lib/types';
import { Button, Icon, T } from './kit';
import { Flame } from './Flame';
import { StreakNumber } from './StreakNumber';
import { StreakSheet } from './StreakSheet';
import { card, color, radius, space } from './theme';

export const openDay = (day: Day) => router.push({ pathname: '/day/[date]', params: { date: day } });
export const nameOfDay = (day: Day) => (day === today() ? 'Today' : day === addDays(today(), -1) ? 'Yesterday' : DAY_NAMES[weekday(day)]);

/** Your day so far, your streak, and the way to start filming. */
export function TodayCard() {
  const me = useMe();
  const focused = useIsFocused();
  const member = useMember(me.id);
  const streak = useStreak();
  const all = useClips().data ?? [];
  const [open, setOpen] = useState(false);
  const clips = clipsOn(all, today());
  const fresh = clips.filter((c) => c.state === 'new').length;
  const posted = clips.some((c) => c.state === 'posted');
  const waiting = all.filter((c) => c.waiting).length;
  const current = streak?.current ?? (member ? summary(member).streak : 0);
  const broken = !!streak?.repair && streak.repairs_left > 0;
  const counting = !broken && current > 0;
  const line = broken ? 'Repair your streak' : current ? `${current} day streak` : streak?.longest ? `Longest streak ${streak.longest}` : 'Start a streak';

  return (
    <View style={{ marginHorizontal: space.l, gap: space.s }}>
      <View style={[card, { padding: space.l, gap: space.m }]}>
        <View style={s.line}>
          <View style={{ flex: 1 }}>
            <T kind="heading" accessibilityRole="header">Today</T>
            <Pressable accessibilityRole="button" accessibilityLabel={`${line}. About your streak`} disabled={!streak} hitSlop={space.s} onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 36 }}>
              {broken ? <Icon name="repair" size={20} /> : <Flame on={focused} lit={current > 0} />}
              {counting && <StreakNumber value={current} owner={me.id} on={focused} />}
              <T kind="small">{counting ? 'day streak' : line}</T>
            </Pressable>
          </View>
          <Button small title="Record" icon="camera" onPress={() => router.push('/record')} />
        </View>
        {clips.length > 0 && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s }}>
              {clips.map((c) => <ClipThumb key={c.id} clip={c} onPress={() => openDay(today())} />)}
            </ScrollView>
            <Button small kind="quiet" title={fresh && posted ? `Add ${fresh} to today's video` : posted ? 'See today\'s video' : 'Review and post'} onPress={() => openDay(today())} />
          </>
        )}
        {waiting > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
            <Icon name="cloud" size={16} />
            <T kind="small" style={{ flex: 1 }}>{waiting === 1 ? '1 clip is' : `${waiting} clips are`} saved on this phone, waiting to upload</T>
          </View>
        )}
      </View>
      {openDays(all, today()).slice(0, 3).map((day) => (
        <Pressable key={day} accessibilityRole="button" onPress={() => openDay(day)} style={[card, s.line, { padding: space.m, paddingLeft: space.l }]}>
          <View style={{ flex: 1 }}>
            <T kind="strong">{nameOfDay(day)}'s video is ready</T>
            <T kind="small">Only you can see it until you post it</T>
          </View>
          <Icon name="next" size={20} />
        </Pressable>
      ))}
      <StreakSheet open={open} onClose={() => setOpen(false)} />
    </View>
  );
}

export function ClipThumb({ clip, label, picked, faded, wide, onPress }: { clip: Clip; label?: string; picked?: boolean; faded?: boolean; wide?: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? `Clip${clip.focus ? `: ${clip.focus}` : ''}`} accessibilityState={{ selected: !!picked }} onPress={onPress} style={[s.thumb, wide && s.wide, picked && s.picked, faded && { opacity: 0.4 }]}>
      {!!clip.coverUrl && <Image source={{ uri: clip.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />}
      {clip.waiting && <View style={s.badge}><Icon name="cloud" size={12} tint={color.onMedia} /></View>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  thumb: { width: 54, height: 80, borderRadius: radius.small, overflow: 'hidden', backgroundColor: color.accentSoft },
  wide: { width: '100%', height: 120 },
  picked: { borderWidth: 3, borderColor: color.textPrimary },
  badge: { position: 'absolute', right: space.xs, bottom: space.xs, padding: space.xs, borderRadius: radius.round, backgroundColor: color.onMediaFill },
});
