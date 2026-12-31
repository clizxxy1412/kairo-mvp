import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import { useMe } from '@/lib/session';
import { Button, Field, Header, IconButton, Row, Sheet, T } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { space } from '@/ui/theme';

export default function Settings() {
  const me = useMe();
  const [sheet, setSheet] = useState<'password' | 'blocked' | 'delete' | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const blocked = useQuery({ queryKey: ['blocked'], queryFn: api.blocked, enabled: sheet === 'blocked' });
  const open = (s: typeof sheet) => {
    setText('');
    setSheet(s);
  };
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
        <Row icon="calendar" title="Your split" onPress={() => router.push('/split')} />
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
      <Sheet open={sheet === 'delete'} onClose={() => setSheet(null)} title="Delete your account?">
        <View style={{ padding: space.l, gap: space.m }}>
          <T>Your profile, videos, comments, messages and streak are erased for good. There is no way to get them back.</T>
          <Field label={`Type ${me.username} to confirm`} value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} />
          <Button kind="danger" title="Delete account" busy={busy} disabled={text !== me.username} onPress={() => act(api.deleteAccount, 'Account deleted.')} />
        </View>
      </Sheet>
    </>
  );
}
