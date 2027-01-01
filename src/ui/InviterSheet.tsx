import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import { pendingInvite } from '@/lib/session';
import { Button, Sheet, T, toast } from './kit';
import { attempt } from './PostMenu';
import { space } from './theme';

/** After signing up with a friend's invite: that friend is the first person to add. */
export function InviterSheet() {
  const [from, setFrom] = useState<{ code: string; name: string } | null>(null);
  const [open, setOpen] = useState(false);
  const accept = (code: string, name: string) => attempt(() => api.acceptInvite(code), `${name} is in your crew.`, () => {
    refresh('crew', 'relations', 'posts');
    setOpen(false);
  });

  useEffect(() => {
    (async () => {
      const code = await pendingInvite.take();
      if (!code) return;
      if (!(await api.hasSocial())) return accept(code, 'Your friend');
      const invite = await api.checkInvite(code);
      // A club's or creator's code has nobody behind it to add.
      if (!invite.from && invite.state !== 'wait') return;
      setFrom({ code, name: invite.from ?? 'Your friend' });
      setOpen(true);
    })().catch(toast);
  }, []);

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={`${from?.name} invited you`}>
      <View style={{ padding: space.l, gap: space.m }}>
        <T>Add each other and you both see when the other one shows up.</T>
        <Button title={`Add ${from?.name.split(' ')[0]}`} icon="addFriend" onPress={() => from && accept(from.code, from.name)} />
        <Button title="Not now" kind="quiet" onPress={() => setOpen(false)} />
      </View>
    </Sheet>
  );
}
