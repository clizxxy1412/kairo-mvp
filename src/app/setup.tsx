import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import { cleanUsername } from '@/lib/username';
import { useSession } from '@/lib/session';
import { cleanDays, TEMPLATES } from '@/lib/workouts';
import { Button, Field, T, toast } from '@/ui/kit';
import { SplitEditor, type Days } from '@/ui/SplitEditor';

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
    }
    setBusy(false);
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: 20, paddingTop: top + 32, paddingBottom: bottom + 24, gap: 20 }}>
      {!me ? (
        <>
          <T kind="display" accessibilityRole="header">Who's training?</T>
          <Field label="Name" value={name} onChangeText={setName} maxLength={40} autoComplete="name" />
          <Field label="Username" value={username} onChangeText={(v) => setUsername(cleanUsername(v))} autoCapitalize="none" autoCorrect={false} hint="Friends use this to find you. Letters, numbers and _" />
          <Button title="Next" busy={busy} disabled={!name.trim() || username.length < 3} onPress={() => save(() => api.createProfile({ name: name.trim(), username }))} />
          <Button title="Sign out" kind="quiet" onPress={api.signOut} />
        </>
      ) : (
        <>
          <T kind="display" accessibilityRole="header">Set your split</T>
          <T dim>This is what your crew holds you to. Type your own workouts or start from a plan. Pick what you will really do.</T>
          <SplitEditor days={days} onChange={setDays} />
          <Button title={`Commit to ${training} ${training === 1 ? 'day' : 'days'} a week`} busy={busy} disabled={!training} onPress={() => save(() => api.saveSplit(cleanDays(days)))} />
        </>
      )}
    </ScrollView>
  );
}
