import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { api } from '@/lib/api';
import { queries, refresh, useAccess, useCreator, useHasPremium, useHasSocial, usePremium, useSettings } from '@/lib/data';
import { today } from '@/lib/dates';
import { useMe } from '@/lib/session';
import { Button, Field, Header, IconButton, Row, Sheet, T } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { openPremium } from '@/ui/premium';
import { color, space } from '@/ui/theme';

export default function Settings() {
  const me = useMe();
  const settings = useSettings();
  const hasSocial = useHasSocial();
  const access = useAccess();
  const premium = usePremium();
  const hasPremium = useHasPremium();
  const creator = useCreator();
  const [sheet, setSheet] = useState<'password' | 'blocked' | 'hidden' | 'delete' | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const blocked = useQuery({ queryKey: ['blocked'], queryFn: api.blocked, enabled: sheet === 'blocked' });
  const hidden = useQuery({ queryKey: ['hiddenCreators'], queryFn: api.hiddenCreators, enabled: sheet === 'hidden' });
  const open = (s: typeof sheet) => {
    setText('');
    setSheet(s);
  };
  // Only days from today on: older ones were filmed when nothing posted by itself.
  const auto = (on: boolean) =>
    attempt(async () => {
      queries.setQueryData(['settings'], await api.saveSettings({ auto_post_from: on ? today() : null }));
    }, on ? 'Finished days will post by themselves.' : 'You will review every video first.');
  const online = (on: boolean) =>
    attempt(async () => {
      queries.setQueryData(['settings'], await api.saveSettings({ show_online: on }));
      if (on) await api.hereNow();
    }, on ? 'Your friends can see when you are online.' : 'Nobody can see when you are online.');
  const discover = (on: boolean) =>
    attempt(async () => {
      queries.setQueryData(['settings'], await api.saveSettings({ show_discover: on }));
      queries.removeQueries({ queryKey: ['posts', 'discover'] });
    }, on ? 'Discover is at the top of Home.' : 'Discover is gone from Home.');
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    await attempt(work, done, () => setSheet(null));
    setBusy(false);
  };

  return (
    <>
      <Header title="Settings" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      <ScrollView>
        <Row icon="edit" title="Edit profile" onPress={() => router.push('/edit-profile')} />
        {premium && (premium.on || premium.active) && (
          <Row icon="crown" title={premium.active ? 'Your Premium' : 'Premium'} note={premium.active ? 'See it, change it or cancel it' : 'Sharper videos, every track and more'} onPress={() => (premium.active ? router.push('/premium') : openPremium('settings'))} />
        )}
        {hasPremium && <Row icon="film" title="Clip library" note="The clips you filmed, just as you filmed them" onPress={() => router.push('/library')} />}
        {settings && (
          <Row icon="calendar" title="Post finished days for me" note={settings.auto_post_from ? 'When a day is over, its video posts to your friends the next time you open the app' : 'Off. You review every video before it posts'}
            right={<Switch accessibilityLabel="Post finished days for me" value={!!settings.auto_post_from} onValueChange={auto} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />} />
        )}
        {settings && hasSocial && (
          <Row icon="crew" title="Show when I am online" note={settings.show_online ? 'Only your friends can see it' : 'Off. Nobody can see it'}
            right={<Switch accessibilityLabel="Show when I am online" value={settings.show_online} onValueChange={online} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />} />
        )}
        {settings && creator?.on && (
          <>
            <Row icon="discover" title="Show Discover" note={settings.show_discover !== false ? 'Public posts from creators, apart from your friends\' feed' : 'Off. You only see your friends'}
              right={<Switch accessibilityLabel="Show Discover" value={settings.show_discover !== false} onValueChange={discover} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />} />
            {settings.show_discover !== false && <Row icon="hide" title="Hidden creators" onPress={() => open('hidden')} />}
            <Row icon="ad" title="Creator account" note={{ none: 'Post to Discover, for people who teach or coach', pending: 'The team is looking at your request', approved: 'You can post to Discover', declined: 'Not this time', removed: 'Closed by the team' }[creator.status]} onPress={() => router.push('/creator')} />
          </>
        )}
        {access?.admin && <Row icon="shield" title="Admin" note="Reports, invites and the waitlist" onPress={() => router.push('/admin')} />}
        <Row icon="block" title="Blocked people" onPress={() => open('blocked')} />
        <Row icon="lock" title="Change password" onPress={() => open('password')} />
        <Row icon="document" title="Privacy policy" onPress={() => router.push('/legal/privacy')} />
        <Row icon="document" title="Terms" onPress={() => router.push('/legal/terms')} />
        <Row icon="leave" title="Sign out" onPress={api.signOut} />
        <Row icon="trash" danger title="Delete account" onPress={() => open('delete')} />
      </ScrollView>

      <Sheet open={sheet === 'password'} onClose={() => setSheet(null)} title="Change password">
        <View style={{ padding: space.l, gap: space.m }}>
          <Field label="New password" value={text} onChangeText={setText} secureTextEntry autoComplete="new-password" hint="At least 8 characters" />
          <Button title="Change password" busy={busy} disabled={text.length < 8} onPress={() => act(() => api.changePassword(text), 'Password changed.')} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'blocked'} onClose={() => setSheet(null)} title="Blocked people">
        {blocked.data?.map((p) => (
          <Row key={p.id} title={p.name} note={`@${p.username}`} right={<Button small kind="quiet" title="Unblock" onPress={() => attempt(() => api.unblock(p.id), `${p.name} is unblocked.`, () => refresh('blocked', 'person'))} />} />
        ))}
        {!blocked.data?.length && <T style={{ padding: space.l }}>{blocked.isPending ? 'Loading' : 'You have not blocked anyone.'}</T>}
      </Sheet>
      <Sheet open={sheet === 'hidden'} onClose={() => setSheet(null)} title="Hidden creators">
        {hidden.data?.map((p) => (
          <Row key={p.id} title={p.name} note={`@${p.username}`} right={<Button small kind="quiet" title="Show again" onPress={() => attempt(() => api.hideCreator(p.id, false), `${p.name} can show up in Discover again.`, () => refresh('hiddenCreators', 'posts'))} />} />
        ))}
        {!hidden.data?.length && <T style={{ padding: space.l }}>{hidden.isPending ? 'Loading' : hidden.error ? hidden.error.message : 'You have not hidden anyone. Use the three dots on a post in Discover.'}</T>}
      </Sheet>
      <Sheet open={sheet === 'delete'} onClose={() => setSheet(null)} title="Delete your account?">
        <View style={{ padding: space.l, gap: space.m }}>
          <T>Your profile, videos, comments, messages and streak are erased for good. There is no way to get them back.</T>
          {premium?.active && premium.store !== 'gift' && <T kind="strong">This does not stop your Premium payments. Cancel it in the store first.</T>}
          <Field label={`Type ${me.username} to confirm`} value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} />
          <Button kind="danger" title="Delete account" busy={busy} disabled={text !== me.username} onPress={() => act(api.deleteAccount, 'Account deleted.')} />
        </View>
      </Sheet>
    </>
  );
}
