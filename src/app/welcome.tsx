import { Link } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { addDays, mondayOf, today } from '@/lib/dates';
import { weekOf } from '@/lib/stats';
import { Barbell } from '@/ui/Barbell';
import { Logo } from '@/ui/Logo';
import { Button, Field, T, toast } from '@/ui/kit';
import { space } from '@/ui/theme';

const monday = mondayOf(today());
const sample = weekOf(
  { splits: [{ from: monday, days: ['Push', 'Pull', 'Legs', null, 'Shoulders', null, null] }], trained: [0, 1, 2].map((n) => addDays(monday, n)) },
  monday,
  monday,
);

export default function Welcome() {
  const { top, bottom } = useSafeAreaInsets();
  const [mode, setMode] = useState<'up' | 'in'>('up');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const go = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast('Enter your email address.');
    if (password.length < 8) return toast('Your password needs at least 8 characters.');
    setBusy(true);
    try {
      await (mode === 'up' ? api.signUp : api.signIn)(email.trim(), password);
    } catch (e) {
      toast(e as Error);
      setBusy(false);
    }
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: top + space.xxxl, paddingBottom: bottom + space.xl, paddingHorizontal: space.xl, gap: space.xl }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.xl, minHeight: 250 }}>
        <View style={{ marginLeft: -space.xl }}>
          <Barbell week={sample} height={128} slam />
        </View>
        <Logo width={240} />
        <T style={{ maxWidth: 320 }}>Pick your training days. Film the work. Your friends see whether you showed up.</T>
      </View>
      {api.demo ? (
        <View style={{ gap: space.s }}>
          <Button title="Try the demo" onPress={() => api.signUp('', '')} />
          <T kind="small">The people in the demo are made up, and nothing you do is saved.</T>
        </View>
      ) : (
        <View style={{ gap: space.m }}>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'up' ? 'new-password' : 'current-password'} onSubmitEditing={go} hint={mode === 'up' ? 'At least 8 characters' : undefined} />
          <Button title={mode === 'up' ? 'Create account' : 'Sign in'} onPress={go} busy={busy} />
          {mode === 'up' && (
            <T kind="small" style={{ textAlign: 'center' }}>
              By creating an account you agree to the <Link href="/legal/terms" style={{ textDecorationLine: 'underline' }}>terms</Link> and <Link href="/legal/privacy" style={{ textDecorationLine: 'underline' }}>privacy policy</Link>.
            </T>
          )}
          <Button title={mode === 'up' ? 'I already have an account' : 'Create a new account'} kind="quiet" onPress={() => setMode(mode === 'up' ? 'in' : 'up')} />
        </View>
      )}
    </ScrollView>
  );
}
