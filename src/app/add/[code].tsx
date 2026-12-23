import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import { pendingInvite, useSession } from '@/lib/session';
import { Loading, toast } from '@/ui/kit';

/** Someone opened an invite link. New people sign up first; the code waits for them. */
export default function Invite() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { status } = useSession();
  useEffect(() => {
    (async () => {
      if (status !== 'ready') {
        await pendingInvite.save(code);
        toast('Finish signing up and you are in the crew.');
        router.replace(status === 'setup' ? '/setup' : '/welcome');
        return;
      }
      try {
        await api.acceptInvite(code);
        refresh('crew', 'relations', 'posts');
        toast('You are in the crew.');
      } catch (e) {
        toast(e as Error);
      }
      router.replace('/crew');
    })();
  }, [code]);
  return <Loading />;
}
