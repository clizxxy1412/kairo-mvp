import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { refresh, setProp, useChats, useCrew, usePostsToday, useUpdated } from '@/lib/data';
import { addDays, DAY_NAMES, today, weekday } from '@/lib/dates';
import { buzz } from '@/lib/haptics';
import { useMe } from '@/lib/session';
import { rank, type Placed } from '@/lib/stats';
import type { Member } from '@/lib/types';
import { Avatar, Button, Empty, Failed, Header, Icon, IconButton, Loading, Pop, T, Tag, toast } from '@/ui/kit';
import { invite } from '@/ui/invite';
import { Marks } from '@/ui/Marks';
import { openPerson } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { WeekDots } from '@/ui/WeekDots';
import { card, color, space } from '@/ui/theme';

const status = (m: Member) => {
  const day = today();
  if (m.trained.includes(day)) return 'Active today';
  const last = [...m.trained].sort().pop();
  if (!last) return 'No posts yet';
  return last === addDays(day, -1) ? 'Active yesterday' : last > addDays(day, -7) ? `Active ${DAY_NAMES[weekday(last)]}` : 'Quiet this week';
};

const ringOf = (m: Member) => (m.trained.includes(today()) ? color.accent : color.border);

const days = (n: number) => `${n} active ${n === 1 ? 'day' : 'days'}`;

/** "Ann", "Ann and Bob", "Ann, Bob and 2 more" */
const names = (list: string[]) =>
  list.length < 3 ? list.join(' and ') : `${list.slice(0, 2).join(', ')} and ${list.length - 2} more`;

export default function Crew() {
  const me = useMe();
  const crew = useCrew();
  const day = today();
  const rows = rank(crew.data ?? [], day, day);
  const total = rows.reduce((n, r) => n + r.week.done, 0);
  const winners = rank(crew.data ?? [], addDays(day, -7), day).filter((r) => r.place === 1);
  const live = rows.filter((r) => r.m.live && r.m.profile.id !== me.id);

  return (
    <>
      <Header title="This week" right={<IconButton name="addFriend" label="Add friends" onPress={() => router.push('/friends')} />} />
      {crew.isPending ? <Loading /> : crew.error && !rows.length ? <Failed error={crew.error} retry={crew.refetch} /> : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.l, paddingBottom: space.xxl, gap: space.s }}>
          {rows.length > 1 && total > 0 && (
            <View style={[card, s.total]}>
              <View style={[s.line, { justifyContent: 'space-between' }]}>
                <T kind="strong">Crew total</T>
                <T kind="heading">{days(total)}</T>
              </View>
              {winners.length > 0 && (
                <View style={[s.line, { gap: space.xs }]}>
                  <Icon name="trophy" size={16} />
                  <T kind="small" style={{ flex: 1 }}>First last week: {names(winners.map((w) => (w.m.profile.id === me.id ? 'You' : w.m.profile.name)))}, {days(winners[0].week.done)}</T>
                </View>
              )}
            </View>
          )}
          <Chats />
          {live.map(({ m }) => (
            <Pressable key={m.profile.id} accessibilityRole="link" onPress={() => openPerson(m.profile.id)} style={[card, s.line, { padding: space.m }]}>
              <Avatar id={m.profile.id} person={m.profile} size={44} ring={color.accent} />
              <View style={{ flex: 1 }}>
                <T kind="strong">{m.profile.name} is filming now</T>
                <T kind="small">{m.live!.workout ? `${m.live!.workout}, ` : ''}{Math.max(1, Math.round((Date.now() - Date.parse(m.live!.started_at)) / 60000))} min in</T>
              </View>
            </Pressable>
          ))}
          {rows.map((r) => <Person key={r.m.profile.id} row={r} mine={r.m.profile.id === me.id} />)}
          {rows.length > 1 && <T kind="small">Ranked by days with a post this week. Several posts in one day count once.</T>}
          {rows.length < 2 && (
            <Empty title="Nobody to answer to" body={`${APP_NAME} works when friends can see your week. Send them your link and you are connected as soon as they join.`}>
              <Button title="Invite friends" icon="link" onPress={invite} />
            </Empty>
          )}
        </ScrollView>
      )}
    </>
  );
}

function Chats() {
  const chats = useChats().data ?? [];
  const unread = chats.reduce((n, c) => n + c.unread, 0);
  if (!useUpdated()) return null;
  return (
    <Pop accessibilityRole="link" onPress={() => router.push('/chats')} style={[card, s.line, { padding: space.m }]}>
      <Icon name="chat" />
      <View style={{ flex: 1 }}>
        <T kind="strong">Messages</T>
        <T kind="small" numberOfLines={1}>{unread ? `${unread} new ${unread === 1 ? 'message' : 'messages'}` : chats.length ? names(chats.map((c) => c.name)) : 'Message a friend or start a group'}</T>
      </View>
      {unread > 0 && <Tag title="New" />}
      <Icon name="next" size={20} tint={color.textSecondary} />
    </Pop>
  );
}

function Person({ row: { m, week, streak, place }, mine }: { row: Placed<Member>; mine: boolean }) {
  const trained = m.trained.includes(today());
  const canNudge = !mine && !m.live && !trained;
  // Their newest post from today, unless they kept it private.
  const post = usePostsToday().data?.find((p) => p.user_id === m.profile.id);
  return (
    <Pressable accessibilityRole="link" onPress={() => (mine ? router.navigate('/me') : openPerson(m.profile.id))} style={[card, s.person]}>
      <View style={s.line}>
        <T kind="title" accessibilityLabel={place ? `Place ${place}` : 'No place yet'} tint={place ? undefined : color.textSecondary} style={{ minWidth: 20, textAlign: 'center' }}>{place ?? '-'}</T>
        <Avatar id={m.profile.id} person={m.profile} size={46} ring={ringOf(m)} />
        <View style={{ flex: 1 }}>
          <View style={[s.line, { gap: space.s }]}><T kind="heading" numberOfLines={1} style={{ flexShrink: 1 }}>{mine ? 'You' : m.profile.name}</T><Marks id={m.profile.id} /></View>
          <T kind="small">{status(m)}</T>
        </View>
        {canNudge && (
          <Button small kind="quiet" icon="nudge" title={m.nudged ? 'Nudged' : 'Nudge'} disabled={m.nudged}
            onPress={() => attempt(() => api.nudge(m.profile.id), `Nudged ${m.profile.name}.`, () => refresh('crew'))} />
        )}
        {!mine && trained && post && (
          <Button small kind={post.propped ? 'main' : 'quiet'} icon={post.propped ? 'check' : 'props'} title="Props"
            onPress={() => {
              if (!post.propped) buzz();
              setProp(post, !post.propped).catch(toast);
            }} />
        )}
      </View>
      <WeekDots week={week} />
      <T kind="small">{days(week.done)} this week{streak > 1 ? `, ${streak} day streak` : ''}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  total: { padding: space.m, gap: space.s },
  person: { gap: space.m, padding: space.m, overflow: 'hidden' },
});
