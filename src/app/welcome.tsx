import { useQuery } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { pendingInvite } from '@/lib/session';
import { InviteEntry } from '@/ui/InviteEntry';
import { Logo } from '@/ui/Logo';
import { Button, Field, Icon, T, toast } from '@/ui/kit';
import { card, space } from '@/ui/theme';

const isEmail = (s: string) => /^\S+@\S+\.\S+$/.test(s.trim());

export default function Welcome() {
  const { top, bottom } = useSafeAreaInsets();
  const [view, setView] = useState<'up' | 'in' | 'code' | 'wait' | 'listed'>('up');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<{ code: string; from: string | null } | null>(null);
  // Someone let in from the waitlist signs up without a code. The server knows their address.
  const [released, setReleased] = useState(false);
  const inviteOnly = useQuery({ queryKey: ['inviteOnly'], queryFn: api.inviteOnly }).data ?? false;

  const check = async (code: string) => {
    const { state, from } = await api.checkInvite(code);
    if (state === 'ok' || (from && !inviteOnly)) {
      await pendingInvite.save(code);
      setInvite({ code, from });
      setView('up');
      return 'ok';
    }
    return state;
  };
  // A link that was opened before signing up is already applied.
  useEffect(() => {
    pendingInvite.look().then((code) => code && check(code)).catch(() => {});
  }, []);

  const go = async () => {
    if (!isEmail(email)) return toast('Enter your email address.');
    if (password.length < 8) return toast('Your password needs at least 8 characters.');
    setBusy(true);
    try {
      if (view === 'in') await api.signIn(email.trim(), password);
      else await api.signUp(email.trim(), password, invite?.code);
    } catch (e) {
      toast(e as Error);
      setBusy(false);
    }
  };
  const list = async () => {
    setBusy(true);
    try {
      const said = await api.joinWaitlist(email);
      if (said === 'ok') setView('listed');
      else toast(said === 'wait' ? 'Too many tries. Wait an hour and try again.' : 'Enter your email address.');
    } catch (e) {
      toast(e as Error);
    }
    setBusy(false);
  };

  const gate = view === 'code' || (view === 'up' && inviteOnly && !invite && !released);
  const emailField = <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: top + space.xxxl, paddingBottom: bottom + space.xl, paddingHorizontal: space.xl, gap: space.xl }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.xl, minHeight: gate || view === 'wait' ? 120 : 250 }}>
        <Logo width={240} />
        <T style={{ maxWidth: 320 }}>Film your day. Your friends see that you showed up, and nobody else does. Do it again tomorrow.</T>
      </View>
      {api.demo ? (
        <View style={{ gap: space.s }}>
          <Button title="Try the demo" onPress={() => api.signUp('', '')} />
          <T kind="small">The people in the demo are made up, and nothing you do is saved.</T>
        </View>
      ) : gate ? (
        <View style={{ gap: space.m }}>
          <T kind="title" accessibilityRole="header">{inviteOnly ? `${APP_NAME} is invite only` : 'Enter your invite'}</T>
          <T>{inviteOnly ? 'A friend who is already here can send you a link or a code.' : 'Paste the link a friend sent you, or type the code at the end of it.'}</T>
          <InviteEntry onCode={check} />
          {inviteOnly && <Button title="Join the waitlist" kind="quiet" onPress={() => setView('wait')} />}
          {view === 'code' && !inviteOnly && <Button title="Sign up without one" kind="quiet" onPress={() => setView('up')} />}
          <Button title="I already have an account" kind="quiet" onPress={() => setView('in')} />
        </View>
      ) : view === 'wait' ? (
        <View style={{ gap: space.m }}>
          <T kind="title" accessibilityRole="header">Join the waitlist</T>
          <T>We let people in a few at a time, in the order they joined, and email you when your spot opens.</T>
          {emailField}
          <Button title="Join the waitlist" busy={busy} disabled={!isEmail(email)} onPress={list} />
          <Button title="My spot is open" kind="quiet" onPress={() => {
            setReleased(true);
            setView('up');
          }} />
          <Button title="I have an invite" kind="quiet" onPress={() => setView('up')} />
        </View>
      ) : view === 'listed' ? (
        <View style={{ gap: space.m }}>
          <T kind="title" accessibilityRole="header">You are on the list</T>
          <T>We will email {email.trim()} when your spot opens. Then come back here and sign up with that address.</T>
          <Button title="Done" onPress={() => setView('up')} />
        </View>
      ) : (
        <View style={{ gap: space.m }}>
          {view === 'up' && invite && (
            <View style={[card, { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m }]}>
              <Icon name="check" />
              <View style={{ flex: 1 }}>
                <T kind="strong">{invite.from ? `${invite.from} invited you` : 'Your code works'}</T>
                <T kind="small" selectable>Invite {invite.code}</T>
              </View>
            </View>
          )}
          {emailField}
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={view === 'up' ? 'new-password' : 'current-password'} onSubmitEditing={go} hint={view === 'up' ? 'At least 8 characters' : undefined} />
          <Button title={view === 'up' ? 'Create account' : 'Sign in'} onPress={go} busy={busy} />
          {view === 'up' && (
            <T kind="small" style={{ textAlign: 'center' }}>
              By creating an account you agree to the <Link href="/legal/terms" style={{ textDecorationLine: 'underline' }}>terms</Link> and <Link href="/legal/privacy" style={{ textDecorationLine: 'underline' }}>privacy policy</Link>.
            </T>
          )}
          <Button title={view === 'up' ? 'I already have an account' : 'Create a new account'} kind="quiet" onPress={() => setView(view === 'up' ? 'in' : 'up')} />
          {view === 'up' && !invite && <Button title="I have an invite" kind="quiet" onPress={() => {
            setReleased(false);
            setView('code');
          }} />}
        </View>
      )}
    </ScrollView>
  );
}
