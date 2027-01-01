import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import type { AdminStats } from '@/lib/types';
import { Button, Failed, Field, Loading, Row, Sheet, T } from './kit';
import { attempt } from './PostMenu';
import { card, color, space } from './theme';

const share = (x: { people: number; done: number } | undefined) => (x?.people ? `${Math.round((100 * x.done) / x.people)}%` : 'Too early');
const of = (x: { people: number; done: number } | undefined) => (x?.people ? `${x.done} of ${x.people} people` : 'No one has been here long enough yet');
const num = (n: number | null) => (n === null ? '0' : String(n));

/** Switches for Premium and ads, and how the app is doing. Counts only: nobody's videos, captions or messages are in here. */
export function AdminPremium() {
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['adminStats'], queryFn: api.admin.stats });
  const [sheet, setSheet] = useState<'premium' | 'ads' | 'gift' | 'verify' | null>(null);
  const [who, setWho] = useState('');
  const [days, setDays] = useState('30');
  if (isPending) return <Loading />;
  if (!data) return <Failed error={error!} retry={refetch} />;
  const close = () => {
    setSheet(null);
    setWho('');
    refresh('adminStats', 'premium', 'ads', 'marks');
  };
  const toggle = (what: 'premium' | 'ads') => (
    <Switch accessibilityLabel={what === 'premium' ? 'Show Premium' : 'Show ads'} value={data[what]} onValueChange={() => setSheet(what)} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />
  );
  const name = who.trim().replace(/^@/, '');
  const turning = sheet === 'premium' || sheet === 'ads' ? sheet : null;
  const on = !!turning && data[turning];
  return (
    <>
      <T kind="heading" accessibilityRole="header" style={s.heading}>Premium and ads</T>
      <Row icon="crown" title="Show Premium" note={data.premium ? 'On. Everyone can see what Premium is' : 'Off. Nobody sees anything about Premium'} right={toggle('premium')} />
      <Row icon="ad" title="Show ads" note={data.ads ? `On. ${data.ads_ready} ready, ${data.ad_reports} reports` : 'Off. There are no ads'} right={toggle('ads')} />
      <Row icon="gift" title="Give Premium to someone" note="For testers and partners. Nobody pays" onPress={() => setSheet('gift')} />
      <Row icon="verified" title="Verified people" note={data.verified.length ? data.verified.map((v) => `@${v}`).join(', ') : 'Nobody yet. Only after you checked who they are'} onPress={() => setSheet('verify')} />

      <T kind="heading" accessibilityRole="header" style={s.heading}>How it is going</T>
      <Numbers data={data} />

      <Sheet open={!!turning} onClose={() => setSheet(null)} title={turning === 'ads' ? (on ? 'Turn ads off?' : 'Turn ads on?') : on ? 'Hide Premium?' : 'Show Premium to everyone?'}>
        <View style={{ padding: space.l, gap: space.m }}>
          <T>
            {turning === 'ads' ? (on ? 'Ads disappear for everyone.' : 'People without Premium see one ad after every 8 posts, and none in their first 7 days.')
              : on ? 'New people can no longer get it. Members keep what they paid for.' : 'Everyone sees Premium in Settings and next to what it unlocks. Do this only once it can be bought in the store.'} This changes the live app right away.
          </T>
          <Button title={on ? 'Turn off' : 'Turn on'} onPress={() => attempt(() => api.admin.turn(turning!, !on), 'Changed.', close)} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'gift'} onClose={() => setSheet(null)} title="Give Premium">
        <View style={{ padding: space.l, gap: space.m }}>
          <Field label="Username" value={who} onChangeText={setWho} autoCapitalize="none" autoCorrect={false} />
          <Field label="Days" value={days} onChangeText={setDays} inputMode="numeric" hint="Starts now. 0 takes a gift back, and leaves anything they pay for alone." />
          <Button title={Number(days) > 0 ? 'Give Premium' : 'Take it back'} disabled={!name || !/^\d+$/.test(days)} onPress={() => attempt(() => api.admin.gift(name, Number(days)), 'Done.', close)} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'verify'} onClose={() => setSheet(null)} title="Verified people">
        <View style={{ padding: space.l, gap: space.m }}>
          <T>For well known people, once you have checked that the account is really theirs. It is separate from Premium and never for sale.</T>
          <Field label="Username" value={who} onChangeText={setWho} autoCapitalize="none" autoCorrect={false} />
          <Button title={data.verified.includes(name) ? 'Remove the mark' : 'Verify'} disabled={!name} onPress={() => attempt(() => api.admin.verify(name, !data.verified.includes(name)), 'Done.', close)} />
        </View>
      </Sheet>
    </>
  );
}

function Numbers({ data: d }: { data: AdminStats }) {
  const back = (day: number) => d.retention.find((r) => r.day === day);
  const ended = d.trials ? { people: d.trials, done: d.converted } : undefined;
  const groups: [string, [string, string, string?][]][] = [
    ['Getting started', [['Added a friend and posted within 48 hours', share(d.activation), of(d.activation)]]],
    ['Coming back', [1, 7, 30].map((n) => [`${n} ${n === 1 ? 'day' : 'days'} after joining`, share(back(n)), of(back(n))])],
    ['Using it', [
      ['Here today or yesterday', num(d.active_today)], ['Here in the last 7 days', num(d.active_week)], ['Clips per person per day', num(d.clips_per_day)],
      ['Daily videos in 7 days', num(d.videos_week)], ['Props per daily video', num(d.reactions)], ['Average streak in days', num(d.streak)], ['Streak repairs in 30 days', num(d.repairs)],
    ]],
    ['Invites in 30 days', [['People who sent one, counted once a day', num(d.invites.sent)], ['Accepted', num(d.invites.accepted)], ['Accepted and posted', num(d.invites.activated)]]],
    ['Premium in 30 days', [
      ['Members now', num(d.members), d.gifts ? `And ${d.gifts} by gift` : undefined], ['People who saw the Premium page', num(d.paywall)], ['Free trials started', num(d.trials)],
      ['Trials that became paid', share(ended), ended && `${ended.done} became paid, ${ended.people} started`], ['Paid without a trial', num(d.started)], ['Renewed', num(d.renewed)], ['Cancelled', num(d.cancelled)], ['Refunded', num(d.refunded)],
    ]],
  ];
  return (
    <View style={{ gap: space.m }}>
      {groups.map(([title, lines]) => (
        <View key={title} style={[card, s.group]}>
          <T kind="strong" accessibilityRole="header">{title}</T>
          {lines.map(([label, value, note]) => (
            <View key={label} accessible accessibilityLabel={`${label}: ${value}${note ? `. ${note}` : ''}`} style={{ flexDirection: 'row', gap: space.m }}>
              <View style={{ flex: 1 }}><T kind="small">{label}</T>{note && <T kind="tiny" dim>{note}</T>}</View>
              <T kind="strong">{value}</T>
            </View>
          ))}
        </View>
      ))}
      <T kind="small" style={{ paddingHorizontal: space.l }}>Money earned is in App Store Connect and Google Play Console, after the stores' share and taxes. Divide it by the members above for the amount per person.</T>
    </View>
  );
}

const s = StyleSheet.create({
  heading: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.s },
  group: { marginHorizontal: space.l, padding: space.l, gap: space.m },
});
