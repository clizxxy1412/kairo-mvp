import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';
import { codeIn, INVITE_PROBLEM } from '@/lib/invite';
import type { InviteState } from '@/lib/types';
import { Button, Field } from './kit';
import { space } from './theme';

/** Where someone types or pastes an invite. onCode says whether it worked. */
export function InviteEntry({ title = 'Continue', onCode }: { title?: string; onCode(code: string): Promise<InviteState> }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const code = codeIn(text);

  const change = (t: string) => {
    setText(t);
    setProblem('');
  };
  const paste = async () => {
    const found = codeIn(await Clipboard.getStringAsync().catch(() => ''));
    if (found) change(found);
    else setProblem('There is no invite to paste. Copy the link your friend sent first.');
  };
  const go = async () => {
    if (!code || busy) return;
    setBusy(true);
    try {
      const state = await onCode(code);
      if (state !== 'ok') setProblem(INVITE_PROBLEM[state]);
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <View style={{ gap: space.m }}>
      <Field label="Invite link or code" value={text} onChangeText={change} problem={problem} autoCapitalize="none" autoCorrect={false} autoComplete="off" onSubmitEditing={go} returnKeyType="go" />
      <Button title={title} busy={busy} disabled={!code} onPress={go} />
      <Button title="Paste my invite" icon="paste" kind="quiet" onPress={paste} />
    </View>
  );
}
