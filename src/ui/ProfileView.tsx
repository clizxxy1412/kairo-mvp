import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { summary, useMember, usePostsBy } from '@/lib/data';
import { addDays, clock, DAY_NAMES, today } from '@/lib/dates';
import { useMe } from '@/lib/session';
import { weekOf } from '@/lib/stats';
import type { Member, Profile } from '@/lib/types';
import { colorOf } from '@/lib/workouts';
import { Barbell, DayPlate } from './Barbell';
import { Avatar, Failed, Icon, Loading, T } from './kit';
import { color } from './theme';

const HISTORY = 12;

/** A person's page. Without a member (not friends) only the name part shows. */
export function ProfileView({ person, actions }: { person: Profile; actions: ReactNode }) {
  const member = useMember(person.id);
  const mine = useMe().id === person.id;
  const posts = usePostsBy(person.id, !!member);
  const stats = member && summary(member);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32, gap: 22 }}>
      <View style={{ flexDirection: 'row', gap: 16, paddingHorizontal: 16, alignItems: 'center' }}>
        <Avatar person={person} size={84} />
        <View style={{ flex: 1, gap: 2 }}>
          <T kind="title">{person.name}</T>
          <T kind="small" dim>@{person.username}</T>
          {!!person.bio && <T>{person.bio}</T>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>{actions}</View>

      {member && stats && (
        <>
          <View style={{ gap: 16, paddingHorizontal: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ marginLeft: -16 }}><Barbell week={stats.week} height={64} /></View>
              <T kind="title">{stats.week.done} of {stats.week.target}</T>
            </View>
            <Days member={member} />
          </View>
          <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}>
            <Stat value={String(stats.streak)} label="workouts in a row" />
            <Stat value={stats.consistency === null ? 'New' : `${stats.consistency}%`} label="kept in 4 weeks" />
            <Stat value={String(member.trained.length)} label="days trained" />
          </View>
          <History member={member} />
        </>
      )}

      {!member ? null : posts.isPending ? <Loading /> : posts.error && !posts.data ? <Failed error={posts.error} retry={posts.refetch} /> : (
        <View style={s.grid}>
          {posts.data!.map((p) => (
            <Pressable key={p.id} accessibilityRole="link" accessibilityLabel={`${p.workout}, ${p.local_date}`} onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })} style={s.cell}>
              <Image source={{ uri: p.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={s.cellInfo}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colorOf(p.workout) }} />
                <T kind="small">{p.kind === 'photo' ? p.workout : clock(p.duration_s)}</T>
                {p.visibility === 'private' && <Icon name="lock" size={13} />}
              </View>
            </Pressable>
          ))}
          {!posts.data!.length && <T dim style={{ padding: 16 }}>{mine ? 'Workouts you film show up here.' : 'No workouts to show yet.'}</T>}
        </View>
      )}
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T kind="title">{value}</T>
      <T kind="small" dim>{label}</T>
    </View>
  );
}

function Days({ member }: { member: Member }) {
  const day = today();
  const week = weekOf(member, day, day);
  return (
    <View style={{ flexDirection: 'row' }}>
      {week.days.map((d, i) => {
        const state = d.trained ? 'done' : !d.plan ? 'rest' : d.day < day ? 'missed' : 'planned';
        return (
          <View key={d.day} accessible accessibilityLabel={`${DAY_NAMES[i]}, ${d.plan ?? 'rest'}, ${d.trained ? 'trained' : state}`} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <T kind="small" tint={d.day === day ? color.chalk : color.steel}>{DAY_NAMES[i].slice(0, 3)}</T>
            <DayPlate tint={colorOf(d.plan ?? '')} state={state} />
            <T kind="small" numberOfLines={1} style={{ fontSize: 12 }} dim={d.day !== day}>{d.plan ?? ' '}</T>
          </View>
        );
      })}
    </View>
  );
}

/** One column per week, Monday at the top. */
function History({ member }: { member: Member }) {
  const day = today();
  const weeks = Array.from({ length: HISTORY }, (_, i) => weekOf(member, addDays(day, -7 * (HISTORY - 1 - i)), day));
  return (
    <View style={{ paddingHorizontal: 16, gap: 8 }}>
      <T kind="heading">Last {HISTORY} weeks</T>
      <View accessible accessibilityLabel={`${weeks.reduce((n, w) => n + w.done, 0)} training days in the last ${HISTORY} weeks`} style={{ flexDirection: 'row', gap: 4 }}>
        {weeks.map((w) => (
          <View key={w.days[0].day} style={{ flex: 1, gap: 4 }}>
            {w.days.map((d) => (
              <View key={d.day} style={{ height: 13, borderRadius: 2, backgroundColor: d.trained ? colorOf(d.plan ?? '') : d.plan && d.day < day ? color.knurl : color.rubber }} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  cell: { width: '33%', aspectRatio: 3 / 4, backgroundColor: color.rubber, overflow: 'hidden' },
  cellInfo: { position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: '#00000099', borderRadius: 3, paddingHorizontal: 5 },
});
