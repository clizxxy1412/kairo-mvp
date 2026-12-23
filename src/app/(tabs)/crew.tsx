import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, summary, useCrew } from '@/lib/data';
import { addDays, DAY_NAMES, today, weekday } from '@/lib/dates';
import { useMe } from '@/lib/session';
import { planFor } from '@/lib/stats';
import type { Member } from '@/lib/types';
import { Barbell } from '@/ui/Barbell';
import { Avatar, Button, Empty, Failed, Header, IconButton, Loading, T } from '@/ui/kit';
import { invite } from '@/ui/invite';
import { openPerson } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { color, plate } from '@/ui/theme';

const status = (m: Member) => {
  const day = today();
  if (m.trained.includes(day)) return 'Trained today';
  const plan = planFor(m.splits, day);
  if (plan) return `${plan} today`;
  const yesterday = addDays(day, -1);
  return m.trained.includes(yesterday) ? `Resting. Trained ${DAY_NAMES[weekday(yesterday)]}` : 'Rest day';
};

export default function Crew() {
  const me = useMe();
  const crew = useCrew();
  const rows = (crew.data ?? [])
    .map((m) => ({ m, ...summary(m) }))
    .sort((a, b) => b.week.percent - a.week.percent || b.streak - a.streak || a.m.profile.name.localeCompare(b.m.profile.name));
  const live = rows.filter((r) => r.m.live && r.m.profile.id !== me.id);

  return (
    <>
      <Header title="This week" right={<IconButton name="addFriend" label="Add friends" onPress={() => router.push('/friends')} />} />
      {crew.isPending ? <Loading /> : crew.error && !rows.length ? <Failed error={crew.error} retry={crew.refetch} /> : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          {live.map(({ m }) => (
            <Pressable key={m.profile.id} accessibilityRole="link" onPress={() => openPerson(m.profile.id)} style={s.live}>
              <Avatar person={m.profile} size={44} ring={plate.red} />
              <View style={{ flex: 1 }}>
                <T kind="strong">{m.profile.name} is training now</T>
                <T kind="small" dim>{m.live!.workout}, {Math.max(1, Math.round((Date.now() - Date.parse(m.live!.started_at)) / 60000))} min in</T>
              </View>
            </Pressable>
          ))}
          {rows.map(({ m, week, streak }) => {
            const mine = m.profile.id === me.id;
            const canNudge = !mine && !m.live && !m.trained.includes(today()) && !!planFor(m.splits, today());
            return (
              <Pressable key={m.profile.id} accessibilityRole="link" onPress={() => (mine ? router.navigate('/me') : openPerson(m.profile.id))} style={s.row}>
                <View style={s.line}>
                  <Avatar person={m.profile} size={44} />
                  <View style={{ flex: 1 }}>
                    <T kind="heading">{mine ? 'You' : m.profile.name}</T>
                    <T kind="small" dim>{status(m)}</T>
                  </View>
                  {canNudge && (
                    <Button small kind="quiet" icon="nudge" title={m.nudged ? 'Nudged' : 'Nudge'} disabled={m.nudged}
                      onPress={() => attempt(() => api.nudge(m.profile.id), `Nudged ${m.profile.name}.`, () => refresh('crew'))} />
                  )}
                </View>
                <View style={s.line}>
                  <Barbell week={week} height={48} />
                  <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    <T kind="title">{week.target ? `${week.percent}%` : 'Resting'}</T>
                    <T kind="small" dim>{week.done} of {week.target}{streak > 1 ? `, ${streak} in a row` : ''}</T>
                  </View>
                </View>
              </Pressable>
            );
          })}
          {rows.length < 2 && (
            <Empty title="Nobody to answer to" body="Kairo works when friends can see your week. Send them your link and you are connected as soon as they join.">
              <Button title="Invite friends" icon="link" onPress={invite} />
            </Empty>
          )}
        </ScrollView>
      )}
    </>
  );
}

const s = StyleSheet.create({
  live: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 6, backgroundColor: color.rubber },
  row: { gap: 12, paddingVertical: 16, marginHorizontal: 16, borderBottomWidth: 1, borderBottomColor: color.rubber },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
