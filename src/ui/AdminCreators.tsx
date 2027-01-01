import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, StyleSheet, Switch, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import { ago } from '@/lib/dates';
import type { AdminCreators as Data } from '@/lib/types';
import { Avatar, Button, Failed, Loading, Row, Sheet, T } from './kit';
import { attempt } from './PostMenu';
import { card, color, space } from './theme';

/** The switch for Discover, and who may post to it. */
export function AdminCreators() {
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['adminCreators'], queryFn: api.admin.creators });
  const [asking, setAsking] = useState<{ what: 'switch' } | { what: 'approved' | 'declined' | 'removed'; who: Data['creators'][number] } | null>(null);
  if (isPending) return <Loading />;
  if (!data) return <Failed error={error!} retry={refetch} />;
  const close = () => {
    setAsking(null);
    refresh('adminCreators', 'creator', 'marks', 'posts');
  };
  const waiting = data.creators.filter((c) => c.status === 'pending');
  const in_ = data.creators.filter((c) => c.status === 'approved');
  const who = asking && asking.what !== 'switch' ? asking.who : null;
  const name = who?.person.name;
  const ask = asking && {
    switch: data.on
      ? { title: 'Close Discover?', body: 'It disappears for everyone, and public posts go back to being seen by friends only.', button: 'Close Discover' }
      : { title: 'Open Discover to everyone?', body: 'Everyone gets Discover on Home and can turn it off. Premium members can ask for a creator account, and posts by approved creators can be seen by everyone.', button: 'Open Discover' },
    approved: { title: `Approve ${name}?`, body: 'They can choose to show a post to everyone. Check their work first: this is your recommendation.', button: 'Approve' },
    declined: { title: `Say no to ${name}?`, body: 'They see that it is not this time, and can ask again in 30 days.', button: 'Say no' },
    removed: { title: `Close ${name}'s creator account?`, body: 'Their public posts go back to being seen by friends only, and they cannot ask again. Nothing is deleted.', button: 'Close it' },
  }[asking.what];
  const go = () => attempt(() => (who ? api.admin.decideCreator(who.person.id, asking!.what as 'approved') : api.admin.turn('discover', !data.on)), 'Done.', close);

  return (
    <>
      <T kind="heading" accessibilityRole="header" style={s.heading}>Creators and Discover</T>
      <Row icon="discover" title="Open Discover" note={data.on ? `On. ${data.public_posts} public posts, ${data.visitors_week} people looked in 7 days` : 'Off. Nobody sees Discover or creator accounts'}
        right={<Switch accessibilityLabel="Open Discover" value={data.on} onValueChange={() => setAsking({ what: 'switch' })} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />} />
      {waiting.map((c) => (
        <View key={c.person.id} style={[card, s.card]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
            <Avatar person={c.person} size={40} />
            <View style={{ flex: 1 }}><T kind="strong">{c.person.name}</T><T kind="small">@{c.person.username}, asked {ago(c.asked_at)}{c.premium ? '' : '. Premium has ended'}</T></View>
          </View>
          <T>{c.about}</T>
          {!!c.link && <Button small kind="quiet" icon="link" title={c.link.replace(/^https:\/\//, '').slice(0, 32)} onPress={() => attempt(() => Linking.openURL(c.link), '')} />}
          <View style={{ flexDirection: 'row', gap: space.s }}>
            <Button small title="Approve" onPress={() => setAsking({ what: 'approved', who: c })} />
            <Button small kind="quiet" title="Say no" onPress={() => setAsking({ what: 'declined', who: c })} />
          </View>
        </View>
      ))}
      {in_.map((c) => (
        <Row key={c.person.id} left={<Avatar person={c.person} size={40} />} title={c.person.name} note={`@${c.person.username}${c.premium ? '' : '. Premium has ended, so no new public posts'}`}
          right={<Button small kind="quiet" title="Remove" onPress={() => setAsking({ what: 'removed', who: c })} />} />
      ))}
      {!data.creators.length && <T style={s.text}>No creators and no requests yet.</T>}

      <Sheet open={!!ask} onClose={() => setAsking(null)} title={ask?.title}>
        <View style={{ padding: space.l, gap: space.m }}>
          <T>{ask?.body} This changes the live app right away.</T>
          <Button kind={asking?.what === 'removed' ? 'danger' : undefined} title={ask?.button ?? ''} onPress={go} />
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  heading: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.s },
  text: { paddingHorizontal: space.l },
  card: { marginHorizontal: space.l, marginBottom: space.m, padding: space.m, gap: space.m },
});
