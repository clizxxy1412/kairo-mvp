import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useHasCreators, useHasPremium } from '@/lib/data';
import { ago } from '@/lib/dates';
import { unpack } from '@/lib/pack';
import type { Report } from '@/lib/types';
import { AdminCreators } from '@/ui/AdminCreators';
import { AdminPremium } from '@/ui/AdminPremium';
import { Flipbook } from '@/ui/Flipbook';
import { Avatar, Button, Failed, Field, Header, Icon, IconButton, Loading, OnMedia, Row, Sheet, T, Tag } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { card, color, radius, space } from '@/ui/theme';

const KIND: Record<Report['kind'], string> = { post: 'Post', comment: 'Comment', message: 'Chat message', person: 'Person' };
const again = () => refresh('admin', 'inviteOnly', 'posts', 'comments');

/** Reports, invites and the waitlist. The server refuses all of this to anyone who is not an admin. */
export default function Admin() {
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['admin'], queryFn: api.admin.home });
  const [sheet, setSheet] = useState<'campaign' | 'release' | 'switch' | null>(null);
  const [asking, setAsking] = useState<{ report: Report; what: 'remove' | 'pause' } | null>(null);
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [uses, setUses] = useState('50');
  const [days, setDays] = useState('30');
  const [count, setCount] = useState('10');
  const hasCreators = useHasCreators();
  const hasPremium = useHasPremium();
  const close = () => {
    setSheet(null);
    setAsking(null);
    again();
  };
  const handle = (r: Report, what: 'keep' | 'remove' | 'pause') =>
    attempt(() => api.admin.handle(r, what), { keep: 'Kept. The report is closed.', remove: 'Removed.', pause: `@${r.person.username} is paused.` }[what], close);

  return (
    <>
      <Header title="Admin" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      {isPending ? <Loading /> : !data ? <Failed error={error!} retry={refetch} /> : (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
          <T kind="heading" accessibilityRole="header" style={s.heading}>Reports</T>
          {!data.reports.length && <T style={s.text}>Nothing to look at.</T>}
          {data.reports.map((r) => (
            <View key={r.id} style={[card, s.report]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                <Avatar person={r.person} size={40} />
                <View style={{ flex: 1 }}>
                  <T kind="strong">{KIND[r.kind]} by @{r.person.username}</T>
                  <T kind="small">{r.reason}. Reported by @{r.reporter}, {ago(r.created_at)}</T>
                </View>
                {r.held && <Tag title="Hidden" />}
              </View>
              {!!r.words && <T>{r.words}</T>}
              {r.kind === 'person' && !!r.person.bio && <T>Bio: {r.person.bio}</T>}
              {!!r.cover && <Evidence report={r} />}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
                <Button small kind="quiet" title={r.kind === 'person' ? 'No action' : 'Keep'} onPress={() => handle(r, 'keep')} />
                {r.kind !== 'person' && <Button small kind="danger" title="Remove" onPress={() => setAsking({ report: r, what: 'remove' })} />}
                <Button small kind="danger" title={r.kind === 'person' ? 'Pause person' : 'Remove and pause'} onPress={() => setAsking({ report: r, what: 'pause' })} />
              </View>
            </View>
          ))}

          <T kind="heading" accessibilityRole="header" style={s.heading}>Invites</T>
          <Row icon="lock" title="Require an invite" note={data.invite_required ? 'New accounts need a code. Nobody already in is affected' : 'Off. Anyone can sign up'}
            right={<Switch accessibilityLabel="Require an invite" value={data.invite_required} onValueChange={() => setSheet('switch')} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />} />
          <Row icon="crew" title={`${data.waiting} on the waitlist`} note={`${data.members} members so far`} right={<Button small title="Let some in" disabled={!data.waiting} onPress={() => setSheet('release')} />} />
          {data.released.length > 0 && (
            <Row icon="inbox" title={`${data.released.length} let in, not signed up yet`} note="Email them yourself: the app does not send emails"
              right={<Button small kind="quiet" title="Copy" onPress={() => attempt(() => Clipboard.setStringAsync(data.released.join(', ')), 'Addresses copied.')} />} />
          )}
          <Row icon="plus" title="New club or creator code" onPress={() => setSheet('campaign')} />
          {data.campaigns.map((c) => (
            <Row key={c.code} icon="link" title={c.code} note={`${c.label}, ${c.used} of ${c.max_uses} used${c.active ? '' : ', ended'}`}
              right={c.active ? <Button small kind="quiet" title="End" onPress={() => attempt(() => api.admin.stopCampaign(c.code), 'That code no longer works.', again)} /> : undefined} />
          ))}

          {data.paused.length > 0 && <T kind="heading" accessibilityRole="header" style={s.heading}>Paused people</T>}
          {data.paused.map((p) => (
            <Row key={p} icon="block" title={`@${p}`} note="Can look, but not post, comment or chat" right={<Button small kind="quiet" title="Undo" onPress={() => attempt(() => api.admin.unpause(p), `@${p} can post again.`, again)} />} />
          ))}

          {hasCreators && <AdminCreators />}
          {hasPremium && <AdminPremium />}
        </ScrollView>
      )}

      <Sheet open={!!asking} onClose={() => setAsking(null)} title={asking?.what === 'pause' ? `Pause @${asking.report.person.username}?` : 'Remove this for good?'}>
        <View style={{ padding: space.l, gap: space.m }}>
          <T>{asking?.report.kind !== 'person' && 'What was reported is deleted for good. '}{asking?.what === 'pause' && 'They can still look around, but cannot post, comment, chat or invite people until you undo it.'}</T>
          <Button kind="danger" title={asking?.what === 'pause' ? 'Pause' : 'Remove'} onPress={() => asking && handle(asking.report, asking.what)} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'switch'} onClose={() => setSheet(null)} title={data?.invite_required ? 'Open signups to everyone?' : 'Require an invite?'}>
        <View style={{ padding: space.l, gap: space.m }}>
          <T>{data?.invite_required ? 'Anyone with the link to the app can make an account.' : 'New people need a code from a member or from you. Everyone else sees the waitlist.'} This changes the live app right away.</T>
          <Button title={data?.invite_required ? 'Open signups' : 'Require invites'} onPress={() => attempt(() => api.admin.requireInvites(!data?.invite_required), 'Changed.', close)} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'release'} onClose={() => setSheet(null)} title="Let people in">
        <View style={{ padding: space.l, gap: space.m }}>
          <Field label="How many" value={count} onChangeText={setCount} inputMode="numeric" hint="Whoever has waited longest goes first. Email them to say their spot is open." />
          <Button title="Let them in" disabled={!(Number(count) > 0)} onPress={() => attempt(() => api.admin.release(Math.round(Number(count))), 'Done. Their addresses are ready to copy.', close)} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'campaign'} onClose={() => setSheet(null)} title="New code">
        <View style={{ padding: space.l, gap: space.m }}>
          <Field label="Code" value={code} onChangeText={(t) => setCode(t.toLowerCase().replace(/[^a-z0-9]/g, ''))} autoCapitalize="none" autoCorrect={false} maxLength={20} hint="6 to 20 letters and numbers. Longer is harder to guess." />
          <Field label="Who it is for" value={label} onChangeText={setLabel} maxLength={60} />
          <View style={{ flexDirection: 'row', gap: space.m }}>
            <View style={{ flex: 1 }}><Field label="People" value={uses} onChangeText={setUses} inputMode="numeric" /></View>
            <View style={{ flex: 1 }}><Field label="Days, 0 for no end" value={days} onChangeText={setDays} inputMode="numeric" /></View>
          </View>
          <Button title="Create code" disabled={code.length < 6 || !label.trim() || !(Number(uses) > 0)} onPress={() => attempt(() => api.admin.addCampaign({ code, label: label.trim(), uses: Math.round(Number(uses)), days: Math.round(Number(days) || 0) }), 'Code created.', () => {
            setCode('');
            setLabel('');
            close();
          })} />
        </View>
      </Sheet>
    </>
  );
}

/** The reported picture. Tapping plays the video, if there is one. */
function Evidence({ report }: { report: Report }) {
  const [playing, setPlaying] = useState(false);
  const cover = useQuery({ queryKey: ['adminFile', report.cover], queryFn: () => api.admin.fileUrl(report.cover!) }).data;
  const film = report.files.find((f) => f === report.cover!.replace(/\.jpg$/, '.ktl'));
  const frames = useQuery({
    queryKey: ['adminFilm', film], enabled: playing && !!film, staleTime: Infinity, gcTime: 60_000,
    queryFn: async () => {
      const r = await fetch(await api.admin.fileUrl(film!));
      if (!r.ok) throw new Error('This video did not load');
      return unpack(await r.arrayBuffer());
    },
  });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Play the reported video" disabled={!film} onPress={() => setPlaying(!playing)} style={s.evidence}>
      {!!cover && <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="contain" />}
      {playing && frames.data && <Flipbook frames={frames.data} playing fit="contain" />}
      {film && !playing && <OnMedia><Icon name="play" size={40} filled /></OnMedia>}
      {frames.error && <OnMedia><T>{frames.error.message}</T></OnMedia>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  heading: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.s },
  text: { paddingHorizontal: space.l },
  report: { marginHorizontal: space.l, marginBottom: space.m, padding: space.m, gap: space.m },
  evidence: { height: 280, borderRadius: radius.button, overflow: 'hidden', backgroundColor: color.media, alignItems: 'center', justifyContent: 'center' },
});
