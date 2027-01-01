import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import { pendingInvite } from '@/lib/session';
import { MIN_USERNAME } from '@/lib/username';
import { Button, Field, T, toast } from '@/ui/kit';
import { InviteEntry } from '@/ui/InviteEntry';
import { UsernameField } from '@/ui/UsernameField';
import { space } from '@/ui/theme';

export default function Setup() {
  const { top, bottom } = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await api.createProfile({ name: name.trim(), username });
      refresh('me');
    } catch (e) {
      toast(e as Error);
      refresh('username');
      setStopped(/invite/.test((e as Error).message));
    }
    setBusy(false);
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: space.l, paddingTop: top + space.xxl, paddingBottom: bottom + space.xl, gap: space.l }}>
      <T kind="display" accessibilityRole="header">What do friends call you?</T>
      <Field label="Name" value={name} onChangeText={setName} maxLength={40} autoComplete="name" />
      <UsernameField value={username} onChange={setUsername} />
      {stopped ? (
        <InviteEntry title="Use invite and start" onCode={async (code) => {
          const state = await api.useInvite(code);
          if (state === 'ok') {
            await pendingInvite.save(code);
            await save();
          }
          return state;
        }} />
      ) : <Button title="Start" busy={busy} disabled={!name.trim() || username.length < MIN_USERNAME} onPress={save} />}
      <Button title="Sign out" kind="quiet" onPress={api.signOut} />
    </ScrollView>
  );
}
