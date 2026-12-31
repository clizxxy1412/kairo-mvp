import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import { MIN_USERNAME } from '@/lib/username';
import { useSession } from '@/lib/session';
import { cleanDays, TEMPLATES } from '@/lib/workouts';
import { Button, Field, T, toast } from '@/ui/kit';
import { UsernameField } from '@/ui/UsernameField';
import { SplitEditor, type Days } from '@/ui/SplitEditor';
import { space } from '@/ui/theme';

export default function Setup() {
  const { me } = useSession();
  const { top, bottom } = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [days, setDays] = useState<Days>(TEMPLATES[1].days);
  const [busy, setBusy] = useState(false);
  const training = cleanDays(days).filter(Boolean).length;

  const save = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      refresh('me');
    } catch (e) {
      toast(e as Error);
      refresh('username');
    }
    setBusy(false);
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: space.l, paddingTop: top + space.xxl, paddingBottom: bottom + space.xl, gap: space.l }}>
      {!me ? (
        <>
          <T kind="display" accessibilityRole="header">Who's training?</T>
          <Field label="Name" value={name} onChangeText={setName} maxLength={40} autoComplete="name" />
          <UsernameField value={username} onChange={setUsername} />
          <Button title="Next" busy={busy} disabled={!name.trim() || username.length < MIN_USERNAME} onPress={() => save(() => api.createProfile({ name: name.trim(), username }))} />
          <Button title="Sign out" kind="quiet" onPress={api.signOut} />
        </>
      ) : (
        <>
          <T kind="display" accessibilityRole="header">Set your split</T>
          <T>This is what your crew holds you to. Type your own workouts or start from a plan. Pick what you will really do.</T>
          <SplitEditor days={days} onChange={setDays} />
          <Button title={`Commit to ${training} ${training === 1 ? 'day' : 'days'} a week`} busy={busy} disabled={!training} onPress={() => save(() => api.saveSplit(cleanDays(days)))} />
        </>
      )}
    </ScrollView>
  );
}
