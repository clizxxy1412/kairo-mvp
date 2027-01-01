import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { summary, useMark, useMember, usePostsBy } from '@/lib/data';
import { addDays, today } from '@/lib/dates';
import { useMe } from '@/lib/session';
import { weekOf, type Week } from '@/lib/stats';
import type { Look, Member, Profile } from '@/lib/types';
import { Avatar, Failed, Loading, OnMedia, T, Tag } from './kit';
import { Marks } from './Marks';
import { WeekDots } from './WeekDots';
import { PostThumb } from './PostThumb';
import { card, color, looks, radius, space } from './theme';

const HISTORY = 12;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A person's page. Without a member (not friends) only the name part shows. */
export function ProfileView({ person, actions }: { person: Profile; actions: ReactNode }) {
  const member = useMember(person.id);
  const mine = useMe().id === person.id;
  const mark = useMark(person.id, true);
  // What a creator made public is there for everyone. The server sends nothing else to people who are not friends.
  const shown = !!member || !!mark?.creator;
  const posts = usePostsBy(person.id, shown);
  const look = mark?.look ?? 'plain';
  const styled = look !== 'plain';
  const stats = member && summary(member);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: space.xxl, gap: space.xl }}>
      <LookInk look={look}>
        <View style={[s.top, styled && [s.styled, { backgroundColor: looks[look] }]]}>
          <Avatar id={person.id} person={person} size={84} ring={styled ? color.surface : undefined} />
          <View style={{ flex: 1, gap: space.hair }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}><T kind="title" style={{ flexShrink: 1 }}>{person.name}</T><Marks id={person.id} open size={22} /></View>
            <T kind="small" dim={!styled}>@{person.username}</T>
            {mark?.creator && <View style={{ alignSelf: 'flex-start' }}><Tag title="Creator" /></View>}
            {member?.online && !mine && <T kind="small">Online now</T>}
            {!!person.bio && <T>{person.bio}</T>}
          </View>
        </View>
      </LookInk>
      <View style={{ flexDirection: 'row', gap: space.s, paddingHorizontal: space.l }}>{actions}</View>

      {member && stats && (
        <>
          <View style={{ paddingHorizontal: space.l }}><WeekDots week={stats.week} size={36} /></View>
          <View style={[card, { flexDirection: 'row', marginHorizontal: space.l, paddingVertical: space.m }]}>
            <Stat value={String(stats.streak)} label="Streak" />
            <Stat value={String(stats.longest)} label="Longest" line />
            <Stat value={String(member.trained.length)} label="Total days" line />
          </View>
          <History member={member} />
        </>
      )}

      {!shown ? null : posts.isPending ? <Loading /> : posts.error && !posts.data ? <Failed error={posts.error} retry={posts.refetch} /> : (
        <View style={s.grid}>
          {posts.data!.map((p) => (
            <PostThumb key={p.id} post={p} onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id, from: person.id } })} />
          ))}
          {!posts.data!.length && <T style={{ padding: space.l }}>{mine ? 'What you film shows up here.' : 'Nothing to show yet.'}</T>}
        </View>
      )}
    </ScrollView>
  );
}

/** White text and icons on the dark look. */
const LookInk = ({ look, children }: { look: Look; children: ReactNode }) => (look === 'ink' ? <OnMedia>{children}</OnMedia> : children);

function Stat({ value, label, line }: { value: string; label: string; line?: boolean }) {
  return (
    <View style={[{ flex: 1, alignItems: 'center' }, line && { borderLeftWidth: 1, borderLeftColor: color.border }]}>
      <T kind="title">{value}</T>
      <T kind="small">{label}</T>
    </View>
  );
}

const monthOf = (w: Week) => MONTHS[Number(w.days[6].day.slice(5, 7)) - 1];

/** One column per week, Monday at the top. */
function History({ member }: { member: Member }) {
  const day = today();
  const weeks = Array.from({ length: HISTORY }, (_, i) => weekOf(member, addDays(day, -7 * (HISTORY - 1 - i))));
  return (
    <View style={{ paddingHorizontal: space.l, gap: space.s }}>
      <T kind="heading">Last {HISTORY} weeks</T>
      <View accessible accessibilityLabel={`${weeks.reduce((n, w) => n + w.done, 0)} active days in the last ${HISTORY} weeks`} style={{ flexDirection: 'row', gap: space.xs }}>
        {weeks.map((w) => (
          <View key={w.days[0].day} style={{ flex: 1, gap: space.xs }}>
            {w.days.map((d) => (
              <View key={d.day} style={{ height: 13, borderRadius: space.xs, backgroundColor: d.active ? color.textPrimary : color.accentSoft }} />
            ))}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: space.xs }}>
        {weeks.map((w, i) => {
          const month = monthOf(w);
          return <View key={month + i} style={{ flex: 1 }}>{month !== (i ? monthOf(weeks[i - 1]) : '') && <T kind="tiny" dim numberOfLines={1} style={{ width: 40 }}>{month}</T>}</View>;
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', gap: space.l, paddingHorizontal: space.l, alignItems: 'center' },
  styled: { marginHorizontal: space.l, padding: space.l, borderRadius: radius.card },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.hair },
});
