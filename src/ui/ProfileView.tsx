import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { summary, useMember, usePostsBy } from '@/lib/data';
import { addDays, DAY_NAMES, today } from '@/lib/dates';
import { useMe } from '@/lib/session';
import { weekOf, type Week } from '@/lib/stats';
import type { Member, Profile } from '@/lib/types';
import { colorOf } from '@/lib/workouts';
import { Barbell, DayPlate } from './Barbell';
import { Avatar, Failed, Loading, T } from './kit';
import { PostThumb } from './PostThumb';
import { card, color } from './theme';

const HISTORY = 12;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
          <View style={[card, { flexDirection: 'row', marginHorizontal: 16, paddingVertical: 12 }]}>
            <Stat value={String(stats.streak)} label="Streak" />
            <Stat value={stats.consistency === null ? 'New' : `${stats.consistency}%`} label="Last 4 weeks" line />
            <Stat value={String(member.trained.length)} label="Total days" line />
          </View>
          <History member={member} />
        </>
      )}

      {!member ? null : posts.isPending ? <Loading /> : posts.error && !posts.data ? <Failed error={posts.error} retry={posts.refetch} /> : (
        <View style={s.grid}>
          {posts.data!.map((p) => (
            <PostThumb key={p.id} post={p} onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })} />
          ))}
          {!posts.data!.length && <T dim style={{ padding: 16 }}>{mine ? 'Workouts you film show up here.' : 'No workouts to show yet.'}</T>}
        </View>
      )}
    </ScrollView>
  );
}

function Stat({ value, label, line }: { value: string; label: string; line?: boolean }) {
  return (
    <View style={[{ flex: 1, alignItems: 'center' }, line && { borderLeftWidth: 1, borderLeftColor: color.line }]}>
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

const monthOf = (w: Week) => MONTHS[Number(w.days[6].day.slice(5, 7)) - 1];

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
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {weeks.map((w, i) => {
          const month = monthOf(w);
          return <View key={month + i} style={{ flex: 1 }}>{month !== (i ? monthOf(weeks[i - 1]) : '') && <T kind="small" dim numberOfLines={1} style={{ width: 40, fontSize: 12 }}>{month}</T>}</View>;
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -1 },
});
